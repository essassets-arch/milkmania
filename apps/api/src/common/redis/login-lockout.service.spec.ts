import { HttpException, HttpStatus } from '@nestjs/common';
import { LoginLockoutService } from './login-lockout.service';
import type { RedisService } from './redis.service';
import type { AppLoggerService } from '../logger/app-logger.service';

describe('LoginLockoutService', () => {
  let service: LoginLockoutService;

  beforeEach(() => {
    const mockRedis = {
      client: { status: 'wait' },
    } as unknown as RedisService;
    const mockLogger = {
      warn: jest.fn(),
    } as unknown as AppLoggerService;
    service = new LoginLockoutService(mockRedis, mockLogger);
  });

  it('warns on attempts 1..4 and pauses 5 minutes on the 5th failure', async () => {
    const t0 = 1_700_000_000_000;
    const r1 = await service.recordFailure('password', '1.2.3.4', 'admin@test.com', t0);
    expect(r1.locked).toBe(false);
    expect(r1.attemptsRemaining).toBe(4);
    expect(r1.nextLockMinutes).toBe(5);

    const r2 = await service.recordFailure('password', '1.2.3.4', 'admin@test.com', t0);
    expect(r2.attemptsRemaining).toBe(3);

    const r3 = await service.recordFailure('password', '1.2.3.4', 'admin@test.com', t0);
    expect(r3.attemptsRemaining).toBe(2);

    const r4 = await service.recordFailure('password', '1.2.3.4', 'admin@test.com', t0);
    expect(r4.attemptsRemaining).toBe(1);

    const r5 = await service.recordFailure('password', '1.2.3.4', 'admin@test.com', t0);
    expect(r5.locked).toBe(true);
    expect(r5.retryAfterSeconds).toBe(300);
    expect(r5.lockDurationMinutes).toBe(5);
    expect(r5.lockoutTier).toBe(1);

    await expect(
      service.assertNotLocked('password', '1.2.3.4', 'admin@test.com', t0 + 10_000),
    ).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
  });

  it('escalates lock duration (5m -> 15m -> 30m -> 60m) after every 4 subsequent failures', async () => {
    let now = 1_700_000_000_000;
    // Cycle 1: 5 failures -> 5 min
    for (let i = 0; i < 5; i++) {
      await service.recordFailure('password', '1.2.3.4', 'u@test.com', now);
    }

    // Advance past 5 min lock
    now += 301_000;
    await expect(
      service.assertNotLocked('password', '1.2.3.4', 'u@test.com', now),
    ).resolves.toBeUndefined();

    // Cycle 2: 4 failures -> 15 min
    for (let i = 0; i < 3; i++) {
      const r = await service.recordFailure('password', '1.2.3.4', 'u@test.com', now);
      expect(r.locked).toBe(false);
      expect(r.attemptsRemaining).toBe(3 - i);
    }
    const c2Lock = await service.recordFailure('password', '1.2.3.4', 'u@test.com', now);
    expect(c2Lock.locked).toBe(true);
    expect(c2Lock.lockDurationMinutes).toBe(15);
    expect(c2Lock.retryAfterSeconds).toBe(900);

    // Cycle 3: advance past 15 min, 4 failures -> 30 min
    now += 901_000;
    for (let i = 0; i < 3; i++) {
      await service.recordFailure('password', '1.2.3.4', 'u@test.com', now);
    }
    const c3Lock = await service.recordFailure('password', '1.2.3.4', 'u@test.com', now);
    expect(c3Lock.locked).toBe(true);
    expect(c3Lock.lockDurationMinutes).toBe(30);

    // Cycle 4: advance past 30 min, 4 failures -> 60 min
    now += 1801_000;
    for (let i = 0; i < 3; i++) {
      await service.recordFailure('password', '1.2.3.4', 'u@test.com', now);
    }
    const c4Lock = await service.recordFailure('password', '1.2.3.4', 'u@test.com', now);
    expect(c4Lock.locked).toBe(true);
    expect(c4Lock.lockDurationMinutes).toBe(60);

    // Reset clears tier back to initial 5-attempt cycle
    await service.reset('password', '1.2.3.4', 'u@test.com');
    const afterReset = await service.recordFailure('password', '1.2.3.4', 'u@test.com', now);
    expect(afterReset.locked).toBe(false);
    expect(afterReset.attemptsRemaining).toBe(4);
    expect(afterReset.nextLockMinutes).toBe(5);
  });

  it('throws HttpException with structured lockout payload when locked', async () => {
    const t0 = 1_700_000_000_000;
    for (let i = 0; i < 5; i++) {
      await service.recordFailure('otp', '9.9.9.9', '+919999999999', t0);
    }
    try {
      await service.assertNotLocked('otp', '9.9.9.9', '+919999999999', t0 + 5_000);
      fail('Expected HttpException');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpException);
      const body = (err as HttpException).getResponse() as Record<string, unknown>;
      expect(body.code).toBe('LOGIN_LOCKED');
      expect(body.retryAfterSeconds).toBe(295);
      expect(body.attemptsRemaining).toBe(0);
    }
  });
});
