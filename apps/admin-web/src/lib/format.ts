import {
  addDaysIst,
  compareIstDates,
  formatInrFromMinor,
  getIstMonthBounds,
  getTodayIst,
  isValidIstDateString,
  rupeesToPaise,
} from '@milkmania/shared';
import { env } from './env';

export {
  addDaysIst,
  compareIstDates,
  formatInrFromMinor,
  getIstMonthBounds,
  getTodayIst,
  isValidIstDateString,
  rupeesToPaise,
};

export function formatLitresFromMl(volumeMl: number): string {
  if (!Number.isFinite(volumeMl) || volumeMl === 0) {
    return '0 L';
  }
  const litres = volumeMl / 1000;
  const fixed = Number.isInteger(litres)
    ? String(litres)
    : litres.toFixed(2).replace(/\.?0+$/, '');
  return `${fixed} L`;
}

export function paiseToRupeeInput(minor: number): string {
  if (!Number.isFinite(minor)) {
    return '0';
  }
  const rupees = minor / 100;
  return Number.isInteger(rupees) ? String(rupees) : rupees.toFixed(2);
}

const istDateTimeFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

const istDateOnlyFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

export function formatIstDateTime(
  input: string | Date | null | undefined,
): string {
  if (!input) return '—';
  const dt = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dt.getTime())) return '—';
  return istDateTimeFormatter.format(dt);
}

export function formatIstDateLabel(ymd: string | null | undefined): string {
  if (!ymd || !isValidIstDateString(ymd)) return '—';
  const dt = new Date(`${ymd}T06:00:00+05:30`);
  if (Number.isNaN(dt.getTime())) return ymd;
  return istDateOnlyFormatter.format(dt);
}

export function istDateBoundsToIso(
  fromYmd?: string,
  toYmd?: string,
): { fromDate?: string; toDate?: string } {
  return {
    fromDate:
      fromYmd && isValidIstDateString(fromYmd)
        ? `${fromYmd}T00:00:00+05:30`
        : undefined,
    toDate:
      toYmd && isValidIstDateString(toYmd)
        ? `${toYmd}T23:59:59.999+05:30`
        : undefined,
  };
}

export function formatBalanceLabel(balanceMinor: number): {
  label: string;
  tone: 'due' | 'credit' | 'settled';
} {
  if (balanceMinor < 0) {
    return {
      label: `Due ${formatInrFromMinor(Math.abs(balanceMinor))}`,
      tone: 'due',
    };
  }
  if (balanceMinor > 0) {
    return {
      label: `Advance ${formatInrFromMinor(balanceMinor)}`,
      tone: 'credit',
    };
  }
  return { label: 'Settled', tone: 'settled' };
}

export function sanitizeNextPath(
  nextParam: string | null | undefined,
  basePath: string = env.basePath,
): string {
  if (!nextParam) return '/';
  let trimmed = nextParam.trim();
  const cleanBase = basePath.replace(/\/+$/, '');
  if (cleanBase) {
    if (trimmed === cleanBase || trimmed === `${cleanBase}/`) {
      trimmed = '/';
    } else if (trimmed.startsWith(`${cleanBase}/`)) {
      trimmed = trimmed.slice(cleanBase.length);
    }
  }
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    trimmed === '/login' ||
    trimmed.startsWith('/login?') ||
    trimmed.startsWith('/login/')
  ) {
    return '/';
  }
  return trimmed;
}
