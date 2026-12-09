import { resolvePublicAsset, resolveStoreMediaUrl } from './env';
import type { PublicCatalogProduct } from './store-api';

/**
 * Resolves a product's uploaded image or falls back to curated studio farm photography
 * matched by product name & category so storefront cards never look like blank placeholders.
 */
export function resolveProductDisplayImage(
  product: Pick<PublicCatalogProduct, 'name' | 'category' | 'imageUrl'>,
): string {
  const uploaded = resolveStoreMediaUrl(product.imageUrl);
  if (uploaded) return uploaded;

  const lowerName = product.name.toLowerCase();
  if (/ghee|bilona|makkhan|butter/.test(lowerName)) {
    return resolvePublicAsset('/images/hero-ghee-banner.jpg');
  }
  if (/milk|doodh|pouch|can/.test(lowerName)) {
    return resolvePublicAsset('/images/milk-doorstep-delivery.jpg');
  }
  if (product.category === 'VEGETABLES') {
    return resolvePublicAsset('/images/cat-vegetables.jpg');
  }
  if (product.category === 'FRUITS') {
    return resolvePublicAsset('/images/cat-fruits.jpg');
  }
  if (product.category === 'DAIRY') {
    return resolvePublicAsset('/images/hero-ghee-banner.jpg');
  }
  return resolvePublicAsset('/images/farm-purity-story.jpg');
}

export interface BundleSummary {
  itemCount: number;
  maxSlots: number;
  totalMinor: number;
  totalMrpMinor: number;
  savingsMinor: number;
  isComplete: boolean;
  fillPercent: number;
}

export function computeBundleSummary(
  slots: Array<PublicCatalogProduct | null>,
  maxSlots = 3,
): BundleSummary {
  const safeMax = Math.max(1, maxSlots);
  const filled = slots.filter((item): item is PublicCatalogProduct => item !== null).slice(0, safeMax);
  const totalMinor = filled.reduce((sum, item) => sum + Math.max(0, item.priceMinor), 0);
  const totalMrpMinor = filled.reduce(
    (sum, item) => sum + Math.max(item.priceMinor, item.mrpMinor ?? item.priceMinor),
    0,
  );
  const savingsMinor = Math.max(0, totalMrpMinor - totalMinor);
  const itemCount = filled.length;
  const fillPercent = Math.min(100, Math.round((itemCount / safeMax) * 100));

  return {
    itemCount,
    maxSlots: safeMax,
    totalMinor,
    totalMrpMinor,
    savingsMinor,
    isComplete: itemCount >= safeMax,
    fillPercent,
  };
}

export type ShopSortMode = 'DEFAULT' | 'PRICE_ASC' | 'PRICE_DESC' | 'DISCOUNT' | 'RATING';

export interface ShopFilterOptions {
  category: string;
  wishlistIds?: string[];
  searchQuery?: string;
  inStockOnly?: boolean;
  maxPriceMinor?: number | null;
  sortBy?: ShopSortMode;
}

export function filterAndSortProducts(
  products: PublicCatalogProduct[],
  opts: ShopFilterOptions,
): PublicCatalogProduct[] {
  let list = [...products];
  const wishlistSet = new Set(opts.wishlistIds ?? []);

  if (opts.category === 'SAVED') {
    list = list.filter((p) => wishlistSet.has(p.id));
  } else if (opts.category && opts.category !== 'ALL') {
    list = list.filter((p) => p.category === opts.category);
  }

  if (opts.inStockOnly) {
    list = list.filter((p) => p.stockQty > 0);
  }

  if (typeof opts.maxPriceMinor === 'number' && opts.maxPriceMinor > 0) {
    list = list.filter((p) => p.priceMinor <= opts.maxPriceMinor!);
  }

  const q = (opts.searchQuery ?? '').trim().toLowerCase();
  if (q) {
    list = list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.categoryLabel.toLowerCase().includes(q) ||
        p.unitLabel.toLowerCase().includes(q) ||
        (p.description ?? '').toLowerCase().includes(q),
    );
  }

  switch (opts.sortBy) {
    case 'PRICE_ASC':
      return list.sort((a, b) => a.priceMinor - b.priceMinor);
    case 'PRICE_DESC':
      return list.sort((a, b) => b.priceMinor - a.priceMinor);
    case 'DISCOUNT':
      return list.sort((a, b) => (b.discountPercent ?? 0) - (a.discountPercent ?? 0));
    case 'RATING':
      return list.sort((a, b) => {
        const diff = (b.averageRating ?? 0) - (a.averageRating ?? 0);
        if (diff !== 0) return diff;
        return (b.reviewCount ?? 0) - (a.reviewCount ?? 0);
      });
    default:
      return list;
  }
}

export function pickCrossSellProducts(
  products: PublicCatalogProduct[],
  cart: Record<string, number>,
  limit = 3,
): PublicCatalogProduct[] {
  const candidates = products.filter((p) => p.stockQty > 0 && (cart[p.id] ?? 0) <= 0);
  return candidates
    .sort((a, b) => {
      const aDairy = a.category === 'DAIRY' ? 1 : 0;
      const bDairy = b.category === 'DAIRY' ? 1 : 0;
      if (bDairy !== aDairy) return bDairy - aDairy;
      const ratingDiff = (b.averageRating ?? 0) - (a.averageRating ?? 0);
      if (ratingDiff !== 0) return ratingDiff;
      return (b.discountPercent ?? 0) - (a.discountPercent ?? 0);
    })
    .slice(0, Math.max(0, limit));
}

export interface FreeDeliveryProgress {
  unlocked: boolean;
  remainingMinor: number;
  percent: number;
}

export function computeFreeDeliveryProgress(
  subtotalMinor: number,
  thresholdMinor: number,
): FreeDeliveryProgress {
  const safeSubtotal = Math.max(0, Math.round(subtotalMinor));
  const safeThreshold = Math.max(0, Math.round(thresholdMinor));
  if (safeThreshold <= 0 || safeSubtotal >= safeThreshold) {
    return {
      unlocked: true,
      remainingMinor: 0,
      percent: 100,
    };
  }
  return {
    unlocked: false,
    remainingMinor: safeThreshold - safeSubtotal,
    percent: Math.min(99, Math.round((safeSubtotal / safeThreshold) * 100)),
  };
}
