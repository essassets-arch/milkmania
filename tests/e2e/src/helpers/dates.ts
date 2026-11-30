const IST_OFFSET_MS = 330 * 60 * 1000;

export function toIstDateString(input: Date): string {
  const shifted = new Date(input.getTime() + IST_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysToDateString(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = Date.UTC(y!, m! - 1, d! + deltaDays);
  const shifted = new Date(utc);
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(
    shifted.getUTCDate(),
  ).padStart(2, '0')}`;
}

export function todayIst(now = new Date()): string {
  return toIstDateString(now);
}

export function tomorrowIst(now = new Date()): string {
  return addDaysToDateString(todayIst(now), 1);
}

export function buildLeaveRange3rdTo7th(year: number, month: number): {
  beforeDate: string;
  startDate: string;
  midDate: string;
  endDate: string;
  afterDate: string;
} {
  const mm = String(month).padStart(2, '0');
  const yyyy = String(year);
  return {
    beforeDate: `${yyyy}-${mm}-02`,
    startDate: `${yyyy}-${mm}-03`,
    midDate: `${yyyy}-${mm}-05`,
    endDate: `${yyyy}-${mm}-07`,
    afterDate: `${yyyy}-${mm}-08`,
  };
}

export function nextMonthYearAndMonth(now = new Date()): { year: number; month: number } {
  const istToday = todayIst(now);
  const [y, m] = istToday.split('-').map(Number);
  if (m === 12) {
    return { year: y! + 1, month: 1 };
  }
  return { year: y!, month: m! + 1 };
}

export function isDateInRangeInclusive(dateStr: string, startDate: string, endDate: string): boolean {
  return dateStr >= startDate && dateStr <= endDate;
}

export function listDatesInRange(startDate: string, endDate: string): string[] {
  if (startDate > endDate) {
    return [];
  }
  const dates: string[] = [];
  let cursor = startDate;
  while (cursor <= endDate && dates.length < 400) {
    dates.push(cursor);
    cursor = addDaysToDateString(cursor, 1);
  }
  return dates;
}
