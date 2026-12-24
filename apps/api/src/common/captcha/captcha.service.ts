import { BadRequestException, Injectable } from '@nestjs/common';
import { getEnv } from '../config/env';

interface CaptchaVerifyResponse {
  success?: boolean;
  score?: number;
  'error-codes'?: string[];
}

@Injectable()
export class CaptchaService {
  getPublicConfig() {
    const env = getEnv();
    const provider = env.CAPTCHA_PROVIDER;
    const enabled = provider !== 'none' && Boolean(env.CAPTCHA_SECRET_KEY);
    return {
      enabled,
      provider: enabled ? provider : 'none',
      siteKey: enabled ? (env.CAPTCHA_SITE_KEY ?? null) : null,
    };
  }

  async verifyOrThrow(token: string | undefined, remoteIp?: string): Promise<void> {
    const env = getEnv();
    const provider = env.CAPTCHA_PROVIDER;
    const secret = env.CAPTCHA_SECRET_KEY;

    if (provider === 'none' || !secret) {
      return;
    }

    const trimmed = token?.trim();
    if (!trimmed) {
      throw new BadRequestException({
        code: 'CAPTCHA_REQUIRED',
        message: 'Please complete the security verification check and try again.',
        userMessage: 'Please complete the security verification check and try again.',
      });
    }

    const endpoint =
      provider === 'turnstile'
        ? 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
        : 'https://www.google.com/recaptcha/api/siteverify';

    const params = new URLSearchParams();
    params.set('secret', secret);
    params.set('response', trimmed);
    if (remoteIp) {
      params.set('remoteip', remoteIp);
    }

    let data: CaptchaVerifyResponse | null = null;
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      });
      if (response.ok) {
        data = (await response.json()) as CaptchaVerifyResponse;
      }
    } catch {
      data = null;
    }

    if (!data?.success) {
      throw new BadRequestException({
        code: 'CAPTCHA_FAILED',
        message: 'Security verification failed. Please refresh and try again.',
        userMessage: 'Security verification failed. Please refresh and try again.',
      });
    }

    if (
      provider === 'recaptcha' &&
      typeof data.score === 'number' &&
      data.score < env.CAPTCHA_MIN_SCORE
    ) {
      throw new BadRequestException({
        code: 'CAPTCHA_FAILED',
        message: 'Security verification score too low. Please try again.',
        userMessage: 'Security verification failed. Please try again.',
      });
    }
  }
}
