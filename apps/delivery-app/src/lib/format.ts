import {
  addDaysIst,
  compareIstDates,
  formatInrFromMinor,
  getTodayIst,
  getTomorrowIst,
  isValidIstDateString,
} from '@milkmania/shared';

export {
  addDaysIst,
  compareIstDates,
  formatInrFromMinor,
  getTodayIst,
  getTomorrowIst,
  isValidIstDateString,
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
