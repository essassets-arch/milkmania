import type { Request } from 'express';

export function normalizeIp(rawIp: string | undefined): string {
  if (!rawIp) return '127.0.0.1';
  const trimmed = rawIp.trim();
  if (trimmed.startsWith('::ffff:')) {
    return trimmed.slice(7);
  }
  if (trimmed === '::1') {
    return '127.0.0.1';
  }
  return trimmed;
}

export function getTrustedClientIp(req: Request): string {
  return normalizeIp(req.ip || req.socket?.remoteAddress);
}

export function getIpv4Subnet24(ip: string): string {
  const normalized = normalizeIp(ip);
  const parts = normalized.split('.');
  if (parts.length === 4) {
    return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  }
  return normalized.split(':').slice(0, 4).join(':') || normalized;
}
