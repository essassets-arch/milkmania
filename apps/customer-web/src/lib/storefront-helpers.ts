import { resolvePublicAsset, resolveStoreMediaUrl } from './env';
import type { PublicCatalogProduct, PublicStoreLiveStats } from './store-api';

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
    return resolvePublicAsset('/images/product-a2-ghee.jpg');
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
    return resolvePublicAsset('/images/product-a2-ghee.jpg');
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

/**
 * Formats integer paise into clean customer-facing INR without trailing `.00`
 * on whole-rupee amounts (e.g. 420000 -> "₹4,200", 14333 -> "₹143.33").
 * Uses strictly integer paise arithmetic — zero floating-point currency math.
 */
export function formatCompactInrFromMinor(amountMinor: number): string {
  const safeMinor = Number.isFinite(amountMinor) ? Math.round(amountMinor) : 0;
  const sign = safeMinor < 0 ? '-' : '';
  const absMinor = Math.abs(safeMinor);
  const rupees = Math.floor(absMinor / 100);
  const paise = absMinor % 100;
  const rupeesFormatted = rupees.toLocaleString('en-IN');
  return paise === 0
    ? `${sign}₹${rupeesFormatted}`
    : `${sign}₹${rupeesFormatted}.${String(paise).padStart(2, '0')}`;
}

const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/**
 * Formats an IST calendar date string ("YYYY-MM-DD") into a clean customer-friendly
 * label such as "Thu, 24 Dec 2026" deterministically using UTC date math.
 */
export function formatHumanDateIst(ymd: string): string {
  const match = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return ymd;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return ymd;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return ymd;
  }
  const weekday = SHORT_WEEKDAYS[dt.getUTCDay()];
  const monthLabel = SHORT_MONTHS[month - 1];
  return `${weekday}, ${day} ${monthLabel} ${year}`;
}

export type AuthModalFlowStep = 'PHONE' | 'OTP' | 'PROFILE';

/**
 * Determines whether the storefront sign-in modal should open and on which step.
 * Signed-in consumers requesting the default 'PHONE' step must never see Step 1 again
 * (returns null to keep/close the modal), while explicit 'PROFILE' setup remains allowed.
 */
export function resolveAuthModalStepOnOpen(input: {
  requestedStep?: 'PHONE' | 'PROFILE';
  isSignedInConsumer: boolean;
}): 'PHONE' | 'PROFILE' | null {
  const step = input.requestedStep ?? 'PHONE';
  if (input.isSignedInConsumer && step === 'PHONE') {
    return null;
  }
  return step;
}

/**
 * Formats operational cutoff hour/minute (or 24h strings like "19:00 IST")
 * into crisp 12-hour customer-friendly time such as "7:00 PM" or "7:00 PM IST".
 */
export function formatCutoffTime12h(
  input?: {
    cutoffHourIst?: number;
    cutoffMinuteIst?: number;
    cutoffLabel?: string;
  } | null,
  includeIst = false,
): string {
  let hour: number | null =
    typeof input?.cutoffHourIst === 'number' && Number.isFinite(input.cutoffHourIst)
      ? input.cutoffHourIst
      : null;
  let minute: number =
    typeof input?.cutoffMinuteIst === 'number' && Number.isFinite(input.cutoffMinuteIst)
      ? input.cutoffMinuteIst
      : 0;

  if (hour === null && input?.cutoffLabel) {
    const match24 = input.cutoffLabel.match(/^(\d{1,2}):(\d{2})/);
    if (match24) {
      hour = Number(match24[1]);
      minute = Number(match24[2]);
    } else {
      const cleaned = input.cutoffLabel.trim();
      return includeIst ? cleaned : cleaned.replace(/\s*IST$/i, '');
    }
  }

  if (hour === null || hour < 0 || hour > 23) {
    return includeIst ? '7:00 PM IST' : '7:00 PM';
  }

  const safeMinute = Math.min(59, Math.max(0, Math.floor(minute)));
  const period = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  const formatted = `${hour12}:${String(safeMinute).padStart(2, '0')} ${period}`;
  return includeIst ? `${formatted} IST` : formatted;
}

export type ImpactStatIconKey = 'users' | 'mapPin' | 'compass' | 'leaf' | 'truck' | 'star' | 'clock';

export interface ImpactProofStatItem {
  id: 'households' | 'areas' | 'pincodes' | 'products' | 'deliveries' | 'cutoff';
  icon: ImpactStatIconKey;
  value: string;
  label: string;
  isStatic?: boolean;
}

/**
 * Builds the 6-column live proof metrics strip with permanent unique slot IDs
 * and guaranteed-unique labels in every loading/empty/live state (prevents React
 * hydration duplicate-key orphan DOM nodes).
 */
export function buildImpactProofStats(input: {
  cutoffLabel: string;
  cutoffHourIst?: number;
  cutoffMinuteIst?: number;
  liveStats?: PublicStoreLiveStats | null;
  fallbackProductCount?: number;
}): ImpactProofStatItem[] {
  const { cutoffLabel, cutoffHourIst, cutoffMinuteIst, liveStats, fallbackProductCount = 0 } = input;
  const formattedCutoff = formatCutoffTime12h(
    { cutoffHourIst, cutoffMinuteIst, cutoffLabel },
    false,
  );
  const fmtInt = (val: number) => val.toLocaleString('en-IN');

  const households = liveStats ? liveStats.activeHouseholds : null;
  const deliveryZones = liveStats ? liveStats.serviceableAreas : null;
  const pincodes = liveStats ? liveStats.serviceablePincodes : null;
  const activeProducts = liveStats ? liveStats.activeProducts : fallbackProductCount;
  const completedDeliveries = liveStats ? liveStats.completedDeliveries : null;
  const partners = liveStats ? liveStats.activeDeliveryPartners : null;
  const reviewsCount = liveStats ? liveStats.approvedReviewsCount : 0;
  const avgRating = liveStats ? liveStats.averageRating : 0;

  const usePartnersInThirdSlot = liveStats !== null && liveStats !== undefined && (pincodes ?? 0) <= 0;

  const thirdMetric: ImpactProofStatItem = usePartnersInThirdSlot
    ? {
        id: 'pincodes',
        icon: 'truck',
        value: partners !== null ? fmtInt(partners) : '—',
        label: partners === 1 ? 'Delivery Partner' : 'Delivery Partners',
      }
    : {
        id: 'pincodes',
        icon: 'compass',
        value: pincodes !== null ? fmtInt(pincodes) : '—',
        label: pincodes === 1 ? 'Serviceable Pincode' : 'Serviceable Pincodes',
      };

  const fifthMetric: ImpactProofStatItem =
    !liveStats || (completedDeliveries !== null && completedDeliveries > 0)
      ? {
          id: 'deliveries',
          icon: 'truck',
          value: completedDeliveries !== null ? fmtInt(completedDeliveries) : '—',
          label: completedDeliveries === 1 ? 'Delivery Completed' : 'Deliveries Completed',
        }
      : reviewsCount > 0
        ? {
            id: 'deliveries',
            icon: 'star',
            value: `${avgRating.toFixed(1)} ★`,
            label: `${fmtInt(reviewsCount)} Verified ${reviewsCount === 1 ? 'Review' : 'Reviews'}`,
          }
        : !usePartnersInThirdSlot && partners !== null && partners > 0
          ? {
              id: 'deliveries',
              icon: 'truck',
              value: fmtInt(partners),
              label: partners === 1 ? 'Delivery Partner' : 'Delivery Partners',
            }
          : {
              id: 'deliveries',
              icon: 'star',
              value: '100%',
              label: 'Pure A2 Gir Farm',
            };

  return [
    {
      id: 'households',
      icon: 'users',
      value: households !== null ? fmtInt(households) : '—',
      label: households === 1 ? 'Active Household' : 'Active Households',
    },
    {
      id: 'areas',
      icon: 'mapPin',
      value: deliveryZones !== null ? fmtInt(deliveryZones) : '—',
      label: deliveryZones === 1 ? 'Delivery Area' : 'Delivery Areas',
    },
    thirdMetric,
    {
      id: 'products',
      icon: 'leaf',
      value: fmtInt(activeProducts),
      label: activeProducts === 1 ? 'Fresh Farm Product' : 'Fresh Farm Products',
    },
    fifthMetric,
    {
      id: 'cutoff',
      icon: 'clock',
      value: formattedCutoff,
      label: 'Daily Edit Cutoff',
      isStatic: true,
    },
  ];
}
