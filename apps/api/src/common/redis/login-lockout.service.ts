import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { AppLoggerService } from '../logger/app-logger.service';
import { RedisService } from './redis.service';

export type LockoutScope = 'password' | 'otp';

export interface LockoutFailureResult {
  locked: boolean;
  attemptsRemaining: number;
  maxAttempts: number;
  nextLockMinutes: number;
  lockoutTier: number;
  retryAfterSeconds: number;
  lockedUntil: string | null;
  lockDurationMinutes: number;
}

interface StoredLockoutState {
  failuresInCycle: number;
  tier: number;
  lockedUntilMs: number;
  expiresAtMs: number;
}

const INITIAL_CYCLE_ATTEMPTS = 5;
const ESCALATED_CYCLE_ATTEMPTS = 4;
const LOCKOUT_DURATIONS_MINUTES = [5, 15, 30, 60] as const;
const STATE_TTL_SECONDS = 24 * 60 * 60; // 24 hours auto-decay

@Injectable()
export class LoginLockoutService {
  private readonly memoryStore = new Map<string, StoredLockoutState>();

  constructor(
    private readonly redis: RedisService,
    private readonly logger: AppLoggerService,
  ) {}

  private buildKey(scope: LockoutScope, ip: string, identifier: string): string {
    return `rl:lockout:${scope}:${ip}|${identifier.toLowerCase()}`;
  }

  private getMaxAttemptsForTier(tier: number): number {
    return tier === 0 ? INITIAL_CYCLE_ATTEMPTS : ESCALATED_CYCLE_ATTEMPTS;
  }

  private getLockMinutesForNextTier(currentTier: number): number {
    const idx = Math.min(currentTier, LOCKOUT_DURATIONS_MINUTES.length - 1);
    return LOCKOUT_DURATIONS_MINUTES[idx] ?? 60;
  }

  private async readState(
    key: string,
    nowMs: number,
  ): Promise<StoredLockoutState | null> {
    try {
      if (this.redis.client.status === 'ready') {
        const raw = await this.redis.client.get(key);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as StoredLockoutState;
        if (parsed.expiresAtMs <= nowMs) return null;
        return parsed;
      }
    } catch (err) {
      this.logger.warn(
        `LoginLockout Redis read fallback: ${(err as Error).message}`,
        'LoginLockoutService',
      );
    }

    const mem = this.memoryStore.get(key);
    if (!mem || mem.expiresAtMs <= nowMs) {
      this.memoryStore.delete(key);
      return null;
    }
    return mem;
  }

  private async writeState(
    key: string,
    state: StoredLockoutState,
  ): Promise<void> {
    // Keep memory store bounded
    if (this.memoryStore.size > 5000) {
      const oldestKey = this.memoryStore.keys().next().value;
      if (oldestKey) this.memoryStore.delete(oldestKey);
    }
    this.memoryStore.set(key, state);

    try {
      if (this.redis.client.status === 'ready') {
        await this.redis.client.set(
          key,
          JSON.stringify(state),
          'EX',
          STATE_TTL_SECONDS,
        );
      }
    } catch (err) {
      this.logger.warn(
        `LoginLockout Redis write fallback: ${(err as Error).message}`,
        'LoginLockoutService',
      );
    }
  }

  async reset(
    scope: LockoutScope,
    ip: string,
    identifier: string,
  ): Promise<void> {
    const key = this.buildKey(scope, ip, identifier);
    this.memoryStore.delete(key);
    try {
      if (this.redis.client.status === 'ready') {
        await this.redis.client.del(key);
      }
    } catch {
      // Non-fatal
    }
  }

  formatLockDuration(retryAfterSeconds: number): string {
    if (retryAfterSeconds < 60) {
      return `${retryAfterSeconds} second${retryAfterSeconds === 1 ? '' : 's'}`;
    }
    const mins = Math.ceil(retryAfterSeconds / 60);
    return `${mins} minute${mins === 1 ? '' : 's'}`;
  }

  formatLockedMessage(retryAfterSeconds: number): string {
    return `Too many incorrect attempts. Login is paused for ${this.formatLockDuration(retryAfterSeconds)}. Please try again when the timer ends.`;
  }

  formatRemainingWarning(
    scope: LockoutScope,
    attemptsRemaining: number,
    nextLockMinutes: number,
  ): string {
    const prefix =
      scope === 'otp'
        ? 'Incorrect verification code.'
        : 'Incorrect email/phone or password.';
    const attemptWord = attemptsRemaining === 1 ? 'attempt' : 'attempts';
    return `${prefix} You have ${attemptsRemaining} ${attemptWord} remaining before login is paused for ${nextLockMinutes} minutes.`;
  }

  async assertNotLocked(
    scope: LockoutScope,
    ip: string,
    identifier: string,
    nowMs = Date.now(),
  ): Promise<void> {
    const key = this.buildKey(scope, ip, identifier);
    const state = await this.readState(key, nowMs);
    if (state && state.lockedUntilMs > nowMs) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((state.lockedUntilMs - nowMs) / 1000),
      );
      const userMessage = this.formatLockedMessage(retryAfterSeconds);
      throw new HttpException(
        {
          code: 'LOGIN_LOCKED',
          message: userMessage,
          userMessage,
          retryAfterSeconds,
          lockedUntil: new Date(state.lockedUntilMs).toISOString(),
          lockoutTier: state.tier,
          attemptsRemaining: 0,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async recordFailure(
    scope: LockoutScope,
    ip: string,
    identifier: string,
    nowMs = Date.now(),
  ): Promise<LockoutFailureResult> {
    const key = this.buildKey(scope, ip, identifier);
    const existing = await this.readState(key, nowMs);

    let tier = existing?.tier ?? 0;
    let failuresInCycle = existing?.failuresInCycle ?? 0;

    // If a previous lock has expired, start a fresh failure count for the escalated cycle
    if (existing && existing.lockedUntilMs > 0 && existing.lockedUntilMs <= nowMs) {
      failuresInCycle = 0;
    }

    const maxAttempts = this.getMaxAttemptsForTier(tier);
    failuresInCycle += 1;

    if (failuresInCycle >= maxAttempts) {
      const lockDurationMinutes = this.getLockMinutesForNextTier(tier);
      const retryAfterSeconds = lockDurationMinutes * 60;
      const lockedUntilMs = nowMs + retryAfterSeconds * 1000;
      const nextTier = tier + 1;

      await this.writeState(key, {
        failuresInCycle: 0,
        tier: nextTier,
        lockedUntilMs,
        expiresAtMs: nowMs + STATE_TTL_SECONDS * 1000,
      });

      return {
        locked: true,
        attemptsRemaining: 0,
        maxAttempts,
        nextLockMinutes: this.getLockMinutesForNextTier(nextTier),
        lockoutTier: nextTier,
        retryAfterSeconds,
        lockedUntil: new Date(lockedUntilMs).toISOString(),
        lockDurationMinutes,
      };
    }

    const attemptsRemaining = Math.max(0, maxAttempts - failuresInCycle);
    const nextLockMinutes = this.getLockMinutesForNextTier(tier);

    await this.writeState(key, {
      failuresInCycle,
      tier,
      lockedUntilMs: 0,
      expiresAtMs: nowMs + STATE_TTL_SECONDS * 1000,
    });

    return {
      locked: false,
      attemptsRemaining,
      maxAttempts,
      nextLockMinutes,
      lockoutTier: tier,
      retryAfterSeconds: 0,
      lockedUntil: null,
      lockDurationMinutes: 0,
    };
  }
}
