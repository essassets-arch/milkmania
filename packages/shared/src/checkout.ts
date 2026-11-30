import type { CouponType, PaymentMethod } from './enums';

export interface CheckoutProductRule {
  productId: string;
  productName: string;
  unitPriceMinor: number;
  quantity: number;
  allowCod: boolean;
  allowPartialCod: boolean;
  partialCodBps: number; // e.g. 2000 = 20% online advance
  minOrderQty: number;
  minOrderAmountMinor: number;
}

export interface CheckoutCouponRule {
  code: string;
  type: CouponType;
  value: number; // percentage (1..100) or flat paise
  minOrderMinor: number;
  maxDiscountMinor: number | null;
  usageLimit: number | null;
  usedCount: number;
  startsAt: Date | null;
  endsAt: Date | null;
  isActive: boolean;
}

export interface CheckoutQuoteResult {
  subtotalMinor: number;
  discountMinor: number;
  totalAmountMinor: number;
  allowCod: boolean;
  allowPartialCod: boolean;
  effectivePartialCodBps: number;
  onlinePayableMinor: number;
  codPayableMinor: number;
  appliedCouponCode: string | null;
  violations: Array<{ code: string; message: string; productId?: string }>;
}

/**
 * Pure integer-paise checkout & coupon calculator shared across API, Web, and Mobile.
 * Enforces per-product minimum quantity, minimum order amount, COD / Partial COD rules,
 * and coupon constraints with zero floating-point currency math.
 */
export function computeCheckoutQuote(input: {
  items: CheckoutProductRule[];
  paymentMethod: PaymentMethod;
  coupon?: CheckoutCouponRule | null;
  now?: Date;
}): CheckoutQuoteResult {
  const now = input.now ?? new Date();
  const violations: Array<{ code: string; message: string; productId?: string }> = [];

  let subtotalMinor = 0;
  let allowCod = input.items.length > 0;
  let allowPartialCod = input.items.length > 0;
  let maxPartialCodBps = 0;

  for (const item of input.items) {
    const qty = Math.max(0, Math.floor(item.quantity));
    const lineMinor = item.unitPriceMinor * qty;
    subtotalMinor += lineMinor;

    if (qty < item.minOrderQty) {
      violations.push({
        code: 'MIN_ORDER_QTY_NOT_MET',
        productId: item.productId,
        message: `${item.productName} requires a minimum quantity of ${item.minOrderQty}.`,
      });
    }

    if (!item.allowCod) {
      allowCod = false;
    }
    if (!item.allowPartialCod) {
      allowPartialCod = false;
    } else if (item.partialCodBps > maxPartialCodBps) {
      maxPartialCodBps = item.partialCodBps;
    }
  }

  for (const item of input.items) {
    if (item.minOrderAmountMinor > 0 && subtotalMinor < item.minOrderAmountMinor) {
      const minRs = (item.minOrderAmountMinor / 100).toFixed(0);
      violations.push({
        code: 'MIN_ORDER_AMOUNT_NOT_MET',
        productId: item.productId,
        message: `${item.productName} requires a minimum order total of ₹${minRs}.`,
      });
    }
  }

  let discountMinor = 0;
  let appliedCouponCode: string | null = null;

  if (input.coupon) {
    const c = input.coupon;
    if (!c.isActive) {
      violations.push({
        code: 'COUPON_INVALID',
        message: 'This coupon code is not active.',
      });
    } else if ((c.startsAt && now < c.startsAt) || (c.endsAt && now > c.endsAt)) {
      violations.push({
        code: 'COUPON_EXPIRED',
        message: 'This coupon code is outside its valid dates.',
      });
    } else if (c.usageLimit !== null && c.usedCount >= c.usageLimit) {
      violations.push({
        code: 'COUPON_LIMIT_REACHED',
        message: 'This coupon has reached its maximum usage limit.',
      });
    } else if (subtotalMinor < c.minOrderMinor) {
      const minRs = (c.minOrderMinor / 100).toFixed(0);
      violations.push({
        code: 'COUPON_MIN_NOT_MET',
        message: `Add items worth at least ₹${minRs} to use ${c.code}.`,
      });
    } else {
      let rawDiscount =
        c.type === 'PERCENTAGE'
          ? Math.round((subtotalMinor * c.value) / 100)
          : c.value;
      if (c.maxDiscountMinor !== null && rawDiscount > c.maxDiscountMinor) {
        rawDiscount = c.maxDiscountMinor;
      }
      discountMinor = Math.min(subtotalMinor, Math.max(0, rawDiscount));
      appliedCouponCode = c.code;
    }
  }

  const totalAmountMinor = Math.max(0, subtotalMinor - discountMinor);

  if (input.paymentMethod === 'COD' && !allowCod) {
    violations.push({
      code: 'COD_NOT_ALLOWED',
      message: 'Cash on Delivery is not allowed for one or more items in your cart.',
    });
  }
  if (input.paymentMethod === 'PARTIAL_COD' && !allowPartialCod) {
    violations.push({
      code: 'PARTIAL_COD_NOT_ALLOWED',
      message: 'Partial Cash on Delivery is not enabled for one or more items in your cart.',
    });
  }

  const effectivePartialCodBps = allowPartialCod
    ? Math.min(9000, Math.max(100, maxPartialCodBps || 2000))
    : 0;

  let onlinePayableMinor = 0;
  let codPayableMinor = 0;

  if (input.paymentMethod === 'CASHFREE_ONLINE') {
    onlinePayableMinor = totalAmountMinor;
    codPayableMinor = 0;
  } else if (input.paymentMethod === 'COD') {
    onlinePayableMinor = 0;
    codPayableMinor = totalAmountMinor;
  } else {
    onlinePayableMinor = Math.round((totalAmountMinor * effectivePartialCodBps) / 10000);
    codPayableMinor = totalAmountMinor - onlinePayableMinor;
  }

  return {
    subtotalMinor,
    discountMinor,
    totalAmountMinor,
    allowCod,
    allowPartialCod,
    effectivePartialCodBps,
    onlinePayableMinor,
    codPayableMinor,
    appliedCouponCode,
    violations,
  };
}
