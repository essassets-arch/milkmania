import {
  addDaysIst,
  compareIstDates,
  formatInrFromMinor,
  getIstMonthBounds,
  getTodayIst,
  getTomorrowIst,
  isValidIstDateString,
  rupeesToPaise,
} from '@milkmania/shared';

export {
  addDaysIst,
  compareIstDates,
  formatInrFromMinor,
  getIstMonthBounds,
  getTodayIst,
  getTomorrowIst,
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

const istDateOnlyFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const istDateTimeFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

const istMonthYearFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  month: 'long',
  year: 'numeric',
});

export function formatIstDateLabel(ymd: string | null | undefined): string {
  if (!ymd || !isValidIstDateString(ymd)) return '—';
  const dt = new Date(`${ymd}T06:00:00+05:30`);
  if (Number.isNaN(dt.getTime())) return ymd;
  return istDateOnlyFormatter.format(dt);
}

export function formatIstDateTime(
  input: string | Date | null | undefined,
): string {
  if (!input) return '—';
  const dt = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dt.getTime())) return '—';
  return istDateTimeFormatter.format(dt);
}

export function getIstMonthLabel(year: number, month: number): string {
  const ym = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-15T06:00:00+05:30`;
  const dt = new Date(ym);
  if (Number.isNaN(dt.getTime())) return `${month}/${year}`;
  return istMonthYearFormatter.format(dt);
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
