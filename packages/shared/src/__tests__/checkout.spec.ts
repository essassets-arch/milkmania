import { describe, expect, it } from 'vitest';
import { computeCheckoutQuote } from '../checkout';

describe('computeCheckoutQuote', () => {
  it('computes percentage coupon with maxDiscountMinor cap and Partial COD split in integer paise', () => {
    const res = computeCheckoutQuote({
      items: [
        {
          productId: 'p_ghee',
          productName: 'Desi Gir Ghee',
          unitPriceMinor: 89000,
          quantity: 1,
          allowCod: true,
          allowPartialCod: true,
          partialCodBps: 2000, // 20%
          minOrderQty: 1,
          minOrderAmountMinor: 50000,
        },
      ],
      paymentMethod: 'PARTIAL_COD',
      coupon: {
        code: 'FRESH10',
        type: 'PERCENTAGE',
        value: 10,
        minOrderMinor: 50000,
        maxDiscountMinor: 5000, // cap ₹50
        usageLimit: 100,
        usedCount: 5,
        startsAt: null,
        endsAt: null,
        isActive: true,
      },
    });

    expect(res.violations).toEqual([]);
    expect(res.subtotalMinor).toBe(89000);
    expect(res.discountMinor).toBe(5000);
    expect(res.totalAmountMinor).toBe(84000);
    expect(res.onlinePayableMinor).toBe(16800); // 20% of 84000
    expect(res.codPayableMinor).toBe(67200);
    expect(res.onlinePayableMinor + res.codPayableMinor).toBe(res.totalAmountMinor);
  });

  it('rejects COD when any item disallows COD and flags minimum threshold violations', () => {
    const res = computeCheckoutQuote({
      items: [
        {
          productId: 'p_mango',
          productName: 'Kesar Mango Box',
          unitPriceMinor: 30000,
          quantity: 1,
          allowCod: false,
          allowPartialCod: false,
          partialCodBps: 0,
          minOrderQty: 2,
          minOrderAmountMinor: 50000,
        },
      ],
      paymentMethod: 'COD',
    });

    const codes = res.violations.map((v) => v.code);
    expect(codes).toContain('MIN_ORDER_QTY_NOT_MET');
    expect(codes).toContain('MIN_ORDER_AMOUNT_NOT_MET');
    expect(codes).toContain('COD_NOT_ALLOWED');
    expect(res.allowCod).toBe(false);
  });
});
