export function assertSafeIntegerMinor(value: number, fieldName = 'amount'): number {
  if (!Number.isInteger(value) || !Number.isSafeInteger(value)) {
    throw new Error(`${fieldName} must be a safe integer in minor units (paise).`);
  }
  return value;
}

export function assertNonNegativeMinor(value: number, fieldName = 'amount'): number {
  assertSafeIntegerMinor(value, fieldName);
  if (value < 0) {
    throw new Error(`${fieldName} cannot be negative.`);
  }
  return value;
}

export function assertPositiveMinor(value: number, fieldName = 'amount'): number {
  assertSafeIntegerMinor(value, fieldName);
  if (value <= 0) {
    throw new Error(`${fieldName} must be greater than zero.`);
  }
  return value;
}

export function multiplyMinorByQty(unitPriceMinor: number, quantity: number): number {
  assertNonNegativeMinor(unitPriceMinor, 'unitPriceMinor');
  assertSafeIntegerMinor(quantity, 'quantity');
  if (quantity < 0) {
    throw new Error('quantity cannot be negative.');
  }
  const product = unitPriceMinor * quantity;
  if (!Number.isSafeInteger(product)) {
    throw new Error('Line total exceeds safe integer range.');
  }
  return product;
}

export function sumMinor(values: readonly number[]): number {
  let total = 0;
  for (const val of values) {
    assertSafeIntegerMinor(val, 'value');
    total += val;
    if (!Number.isSafeInteger(total)) {
      throw new Error('Sum exceeds safe integer range.');
    }
  }
  return total;
}

export interface FormatInrOptions {
  showPlus?: boolean;
  zeroLabel?: string;
  omitZeroPaise?: boolean;
}

export function formatInrFromMinor(
  amountMinor: number,
  opts: FormatInrOptions = {},
): string {
  assertSafeIntegerMinor(amountMinor, 'amountMinor');
  if (amountMinor === 0 && opts.zeroLabel !== undefined) {
    return opts.zeroLabel;
  }

  const isNegative = amountMinor < 0;
  const abs = Math.abs(amountMinor);
  const whole = Math.trunc(abs / 100);
  const paise = abs % 100;

  const formattedWhole = new Intl.NumberFormat('en-IN').format(whole);
  const amountText =
    opts.omitZeroPaise && paise === 0
      ? `₹${formattedWhole}`
      : `₹${formattedWhole}.${String(paise).padStart(2, '0')}`;

  if (isNegative) {
    return `-${amountText}`;
  }
  if (opts.showPlus && amountMinor > 0) {
    return `+${amountText}`;
  }
  return amountText;
}

export function rupeesToPaise(input: string | number): number {
  const raw = typeof input === 'number' ? String(input) : input.trim();
  if (!raw) {
    throw new Error('Amount is required.');
  }

  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    throw new Error(
      'Amount must be a non-negative number with at most 2 decimal places.',
    );
  }

  const [wholePart, fracPart = ''] = raw.split('.');
  const rupees = Number.parseInt(wholePart!, 10);
  const paise = Number.parseInt(fracPart.padEnd(2, '0'), 10);

  if (!Number.isSafeInteger(rupees) || !Number.isSafeInteger(paise)) {
    throw new Error('Amount is out of safe range.');
  }

  const total = rupees * 100 + paise;
  if (!Number.isSafeInteger(total)) {
    throw new Error('Amount is out of safe range.');
  }

  return total;
}

export function formatPaiseToInr(paise: number): string {
  return formatInrFromMinor(paise);
}
