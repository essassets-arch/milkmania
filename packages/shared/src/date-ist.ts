export const IST_TIMEZONE = 'Asia/Kolkata';
export const IST_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const istDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: IST_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export interface IstDateParts {
  year: number;
  month: number;
  day: number;
}

export function parseIstDateParts(ymd: string): IstDateParts {
  if (!IST_DATE_REGEX.test(ymd)) {
    throw new Error(`Invalid IST date format: "${ymd}". Expected YYYY-MM-DD.`);
  }
  const [yStr, mStr, dStr] = ymd.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);

  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    throw new Error(`Invalid IST date numbers in "${ymd}".`);
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error(`Out-of-range calendar date: "${ymd}".`);
  }

  const utcCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    utcCheck.getUTCFullYear() !== year ||
    utcCheck.getUTCMonth() !== month - 1 ||
    utcCheck.getUTCDate() !== day
  ) {
    throw new Error(`Non-existent calendar date: "${ymd}".`);
  }

  return { year, month, day };
}

export function isValidIstDateString(ymd: string): boolean {
  try {
    parseIstDateParts(ymd);
    return true;
  } catch {
    return false;
  }
}

export function formatIstDate(date: Date): string {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new Error('Invalid Date passed to formatIstDate.');
  }
  return istDateFormatter.format(date);
}

export function getTodayIst(now: Date = new Date()): string {
  return formatIstDate(now);
}

export function addDaysIst(ymd: string, days: number): string {
  if (!Number.isInteger(days)) {
    throw new Error('days must be an integer.');
  }
  const { year, month, day } = parseIstDateParts(ymd);
  const dt = new Date(Date.UTC(year, month - 1, day + days));
  return dt.toISOString().slice(0, 10);
}

export function getTomorrowIst(now: Date = new Date()): string {
  return addDaysIst(getTodayIst(now), 1);
}

export function compareIstDates(a: string, b: string): -1 | 0 | 1 {
  parseIstDateParts(a);
  parseIstDateParts(b);
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function isDateInRangeIst(target: string, start: string, end: string): boolean {
  if (compareIstDates(start, end) > 0) {
    throw new Error(`Invalid date range: startDate (${start}) is after endDate (${end}).`);
  }
  return compareIstDates(target, start) >= 0 && compareIstDates(target, end) <= 0;
}

export function enumerateIstDateRange(
  start: string,
  end: string,
  maxDays = 366,
): string[] {
  if (compareIstDates(start, end) > 0) {
    throw new Error(`Invalid date range: startDate (${start}) is after endDate (${end}).`);
  }
  const result: string[] = [];
  let cursor = start;
  while (compareIstDates(cursor, end) <= 0) {
    if (result.length >= maxDays) {
      throw new Error(`Date range exceeds maximum allowed span of ${maxDays} days.`);
    }
    result.push(cursor);
    cursor = addDaysIst(cursor, 1);
  }
  return result;
}

export function getIstMonthBounds(
  year: number,
  month: number,
): { startDate: string; endDate: string; daysInMonth: number } {
  if (!Number.isInteger(year) || year < 1970 || year > 2100) {
    throw new Error(`Invalid year: ${year}`);
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error(`Invalid month: ${month}`);
  }
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const ym = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
  return {
    startDate: `${ym}-01`,
    endDate: `${ym}-${String(daysInMonth).padStart(2, '0')}`,
    daysInMonth,
  };
}

export function istDateToDbDate(ymd: string): Date {
  parseIstDateParts(ymd);
  return new Date(`${ymd}T00:00:00.000Z`);
}

export function dbDateToIstString(date: Date): string {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new Error('Invalid Date passed to dbDateToIstString.');
  }
  return date.toISOString().slice(0, 10);
}

const istTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: IST_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export interface IstDateTimeParts {
  dateYmd: string;
  hour: number;
  minute: number;
}

export function getIstDateTimeParts(now: Date = new Date()): IstDateTimeParts {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new Error('Invalid Date passed to getIstDateTimeParts.');
  }
  const parts = istTimeFormatter.formatToParts(now);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }
  const rawHour = Number(map.hour ?? '0');
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(map.minute ?? '0');
  return {
    dateYmd: `${map.year}-${map.month}-${map.day}`,
    hour,
    minute,
  };
}

/**
 * Enforces the daily cutoff rule (default 7:00 PM IST / 19:00):
 * - Today or past dates are never editable.
 * - Tomorrow is editable strictly BEFORE cutoffHourIst:cutoffMinuteIst today.
 * - Day+2 and further future dates are always editable.
 */
export function isBeforeCutoffForDeliveryDate(
  targetDateYmd: string,
  cutoffHourIst = 19,
  cutoffMinuteIst = 0,
  now: Date = new Date(),
): boolean {
  parseIstDateParts(targetDateYmd);
  const { dateYmd: todayIst, hour, minute } = getIstDateTimeParts(now);
  const tomorrowIst = addDaysIst(todayIst, 1);

  if (compareIstDates(targetDateYmd, todayIst) <= 0) {
    return false;
  }
  if (compareIstDates(targetDateYmd, tomorrowIst) === 0) {
    return (
      hour < cutoffHourIst ||
      (hour === cutoffHourIst && minute < cutoffMinuteIst)
    );
  }
  return true;
}
