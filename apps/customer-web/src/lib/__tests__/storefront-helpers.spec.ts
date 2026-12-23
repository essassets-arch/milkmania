import { describe, expect, it } from 'vitest';
import type { PublicCatalogProduct } from '../store-api';
import {
  buildImpactProofStats,
  computeBundleSummary,
  computeFreeDeliveryProgress,
  filterAndSortProducts,
  formatCompactInrFromMinor,
  formatCutoffTime12h,
  formatHumanDateIst,
  pickCrossSellProducts,
  resolveAuthModalStepOnOpen,
  resolveProductDisplayImage,
} from '../storefront-helpers';

function makeProduct(overrides: Partial<PublicCatalogProduct> & { id: string }): PublicCatalogProduct {
  return {
    id: overrides.id,
    name: overrides.name ?? `Product ${overrides.id}`,
    category: overrides.category ?? 'DAIRY',
    categoryLabel: overrides.categoryLabel ?? 'Dairy & Ghee',
    unitLabel: overrides.unitLabel ?? '500 ml',
    description: overrides.description ?? 'Fresh farm produce',
    priceMinor: overrides.priceMinor ?? 50000,
    priceFormatted: overrides.priceFormatted ?? '₹500.00',
    mrpMinor: overrides.mrpMinor,
    mrpFormatted: overrides.mrpFormatted,
    discountPercent: overrides.discountPercent,
    stockQty: overrides.stockQty ?? 10,
    allowCod: overrides.allowCod ?? true,
    allowPartialCod: overrides.allowPartialCod ?? false,
    partialCodBps: overrides.partialCodBps ?? 0,
    minOrderQty: overrides.minOrderQty ?? 1,
    minOrderAmountMinor: overrides.minOrderAmountMinor ?? 0,
    imageUrl: overrides.imageUrl ?? null,
    averageRating: overrides.averageRating,
    reviewCount: overrides.reviewCount,
  };
}

describe('storefront-helpers', () => {
  it('computes integer-paise bundle summary and savings accurately', () => {
    const ghee = makeProduct({ id: 'ghee', priceMinor: 149900, mrpMinor: 169900 });
    const honey = makeProduct({ id: 'honey', priceMinor: 45000, mrpMinor: 50000 });

    const partial = computeBundleSummary([ghee, honey, null], 3);
    expect(partial.itemCount).toBe(2);
    expect(partial.totalMinor).toBe(194900);
    expect(partial.totalMrpMinor).toBe(219900);
    expect(partial.savingsMinor).toBe(25000);
    expect(partial.isComplete).toBe(false);
    expect(partial.fillPercent).toBe(67);

    const full = computeBundleSummary([ghee, honey, honey], 3);
    expect(full.isComplete).toBe(true);
    expect(full.fillPercent).toBe(100);
    expect(full.totalMinor).toBe(239900);
  });

  it('filters by category, saved wishlist, stock, price ceiling, search, and sorts cleanly', () => {
    const products: PublicCatalogProduct[] = [
      makeProduct({
        id: 'a',
        name: 'A2 Gir Cow Bilona Ghee',
        category: 'DAIRY',
        priceMinor: 149900,
        discountPercent: 12,
        averageRating: 4.9,
        reviewCount: 40,
      }),
      makeProduct({
        id: 'b',
        name: 'Organic Farm Tomatoes',
        category: 'VEGETABLES',
        priceMinor: 8500,
        discountPercent: 20,
        averageRating: 4.5,
        reviewCount: 12,
      }),
      makeProduct({
        id: 'c',
        name: 'Kesar Gir Mangoes',
        category: 'FRUITS',
        priceMinor: 95000,
        stockQty: 0,
        discountPercent: 5,
        averageRating: 5.0,
        reviewCount: 3,
      }),
    ];

    expect(
      filterAndSortProducts(products, {
        category: 'ALL',
        inStockOnly: true,
        maxPriceMinor: 50000,
      }).map((p) => p.id),
    ).toEqual(['b']);

    expect(
      filterAndSortProducts(products, {
        category: 'SAVED',
        wishlistIds: ['a', 'c'],
        sortBy: 'PRICE_ASC',
      }).map((p) => p.id),
    ).toEqual(['c', 'a']);

    expect(
      filterAndSortProducts(products, {
        category: 'ALL',
        searchQuery: 'bilona',
      }).map((p) => p.id),
    ).toEqual(['a']);

    expect(
      filterAndSortProducts(products, {
        category: 'ALL',
        sortBy: 'RATING',
      }).map((p) => p.id),
    ).toEqual(['c', 'a', 'b']);
  });

  it('picks in-stock cross-sell products excluding items already in the cart', () => {
    const products = [
      makeProduct({ id: 'in-cart', category: 'DAIRY', stockQty: 5, averageRating: 5 }),
      makeProduct({ id: 'sold-out', category: 'DAIRY', stockQty: 0, averageRating: 5 }),
      makeProduct({ id: 'veg', category: 'VEGETABLES', stockQty: 8, averageRating: 4.8 }),
      makeProduct({ id: 'ghee-2', category: 'DAIRY', stockQty: 4, averageRating: 4.7 }),
    ];

    const recs = pickCrossSellProducts(products, { 'in-cart': 2 }, 3);
    expect(recs.map((p) => p.id)).toEqual(['ghee-2', 'veg']);
  });

  it('calculates free-delivery progress strictly in integer paise', () => {
    expect(computeFreeDeliveryProgress(25000, 50000)).toEqual({
      unlocked: false,
      remainingMinor: 25000,
      percent: 50,
    });

    expect(computeFreeDeliveryProgress(50000, 50000)).toEqual({
      unlocked: true,
      remainingMinor: 0,
      percent: 100,
    });

    expect(computeFreeDeliveryProgress(0, 0)).toEqual({
      unlocked: true,
      remainingMinor: 0,
      percent: 100,
    });
  });

  it('resolves smart studio fallback imagery when a product has no uploaded imageUrl', () => {
    expect(
      resolveProductDisplayImage({ name: 'Pure A2 Gir Cow Ghee', category: 'DAIRY', imageUrl: null }),
    ).toContain('/images/product-a2-ghee.jpg');
    expect(
      resolveProductDisplayImage({ name: 'Organic Tomatoes', category: 'VEGETABLES', imageUrl: null }),
    ).toContain('/images/cat-vegetables.jpg');
    expect(
      resolveProductDisplayImage({ name: 'Kesar Mango', category: 'FRUITS', imageUrl: null }),
    ).toContain('/images/cat-fruits.jpg');
    expect(
      resolveProductDisplayImage({
        name: 'Custom Item',
        category: 'DAIRY',
        imageUrl: 'https://cdn.example.com/custom.jpg',
      }),
    ).toBe('https://cdn.example.com/custom.jpg');
  });

  it('formats 24-hour operational cutoff times into 12-hour customer-friendly labels', () => {
    expect(formatCutoffTime12h({ cutoffHourIst: 19, cutoffMinuteIst: 0 })).toBe('7:00 PM');
    expect(formatCutoffTime12h({ cutoffHourIst: 19, cutoffMinuteIst: 0 }, true)).toBe('7:00 PM IST');
    expect(formatCutoffTime12h({ cutoffHourIst: 18, cutoffMinuteIst: 30 })).toBe('6:30 PM');
    expect(formatCutoffTime12h({ cutoffLabel: '19:00 IST' })).toBe('7:00 PM');
    expect(formatCutoffTime12h({ cutoffHourIst: 0, cutoffMinuteIst: 0 })).toBe('12:00 AM');
    expect(formatCutoffTime12h({ cutoffHourIst: 12, cutoffMinuteIst: 15 })).toBe('12:15 PM');
  });

  it('builds strictly 6 impact proof stats with unique IDs and unique labels in loading, zero, and live states', () => {
    const scenarios = [
      { cutoffLabel: '19:00 IST', liveStats: null },
      {
        cutoffLabel: '19:00 IST',
        liveStats: {
          activeHouseholds: 0,
          serviceableAreas: 0,
          serviceablePincodes: 0,
          activeProducts: 0,
          milkPouchCount: 0,
          addonProductCount: 0,
          completedDeliveries: 0,
          activeDeliveryPartners: 0,
          approvedReviewsCount: 0,
          averageRating: 0,
        },
      },
      {
        cutoffLabel: '19:00 IST',
        cutoffHourIst: 19,
        cutoffMinuteIst: 0,
        liveStats: {
          activeHouseholds: 6,
          serviceableAreas: 4,
          serviceablePincodes: 6,
          activeProducts: 4,
          milkPouchCount: 3,
          addonProductCount: 1,
          completedDeliveries: 2,
          activeDeliveryPartners: 5,
          approvedReviewsCount: 1,
          averageRating: 5,
        },
      },
    ];

    for (const scenario of scenarios) {
      const stats = buildImpactProofStats(scenario);
      expect(stats).toHaveLength(6);
      expect(new Set(stats.map((s) => s.id)).size).toBe(6);
      expect(new Set(stats.map((s) => s.label)).size).toBe(6);
    }

    const live = buildImpactProofStats(scenarios[2]!);
    expect(live.map((s) => s.value)).toEqual(['6', '4', '6', '4', '2', '7:00 PM']);
  });

  it('formats integer paise into clean INR strings without noisy .00 decimals on whole rupees', () => {
    expect(formatCompactInrFromMinor(420000)).toBe('₹4,200');
    expect(formatCompactInrFromMinor(450000)).toBe('₹4,500');
    expect(formatCompactInrFromMinor(85000)).toBe('₹850');
    expect(formatCompactInrFromMinor(14000)).toBe('₹140');
    expect(formatCompactInrFromMinor(14333)).toBe('₹143.33');
    expect(formatCompactInrFromMinor(9905)).toBe('₹99.05');
    expect(formatCompactInrFromMinor(0)).toBe('₹0');
    expect(formatCompactInrFromMinor(-5000)).toBe('-₹50');
  });

  it('formats YYYY-MM-DD calendar strings into deterministic human-readable IST dates', () => {
    expect(formatHumanDateIst('2026-12-24')).toBe('Thu, 24 Dec 2026');
    expect(formatHumanDateIst('2026-01-01')).toBe('Thu, 1 Jan 2026');
    expect(formatHumanDateIst('2026-02-30')).toBe('2026-02-30');
    expect(formatHumanDateIst('invalid')).toBe('invalid');
  });

  it('prevents signed-in consumers from re-opening Step 1 sign-in modal while allowing profile setup', () => {
    expect(resolveAuthModalStepOnOpen({ requestedStep: 'PHONE', isSignedInConsumer: false })).toBe(
      'PHONE',
    );
    expect(resolveAuthModalStepOnOpen({ requestedStep: 'PHONE', isSignedInConsumer: true })).toBe(
      null,
    );
    expect(resolveAuthModalStepOnOpen({ isSignedInConsumer: true })).toBe(null);
    expect(
      resolveAuthModalStepOnOpen({ requestedStep: 'PROFILE', isSignedInConsumer: true }),
    ).toBe('PROFILE');
  });
});
