import { parseIstDateParts } from '@milkmania/shared';

export function istDateStartUtc(ymd: string): Date {
  parseIstDateParts(ymd);
  return new Date(`${ymd}T00:00:00.000+05:30`);
}

export function istDateEndUtc(ymd: string): Date {
  parseIstDateParts(ymd);
  return new Date(`${ymd}T23:59:59.999+05:30`);
}
