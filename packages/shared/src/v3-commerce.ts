/**
 * v3.0 Shared Pure Math, Subscription Frequency Engine & EN/GU/HI Dictionary
 * Zero floating-point currency math — all money strictly in integer paise (*Minor).
 */

export type SubscriptionFrequency =
  | 'DAILY'
  | 'ALTERNATE_DAYS'
  | 'WEEKDAYS'
  | 'CUSTOM_DATES'
  | 'EVERY_N_DAYS';

export type HomeSectionKey = 'DAILY_ESSENTIALS' | 'BEST_SELLERS' | 'OFFERS' | 'NONE';

export type RiderAccountStatus = 'ACTIVE' | 'INACTIVE' | 'ON_LEAVE' | 'SUSPENDED';

export type PayPlanType = 'PER_DELIVERY' | 'SALARIED';

export type RefundDestination = 'WALLET' | 'ORIGINAL_SOURCE';

export type ComplaintReason = 'DAMAGED' | 'MISSING' | 'QUALITY' | 'WEIGHT' | 'LATE';

export type StoreLocale = 'en' | 'gu' | 'hi';

export interface PrepaidPackCalcInput {
  litresIncluded: number;
  unitPriceMinor: number;
  offerPriceMinor: number;
}

export interface PrepaidPackCalcResult {
  litresIncluded: number;
  unitPriceMinor: number;
  regularPriceMinor: number;
  offerPriceMinor: number;
  savingsMinor: number;
  discountPercent: number;
  effectiveUnitPriceMinor: number;
}

/**
 * Calculates exact prepaid milk saver pack economics in integer paise.
 * Example: 30L @ ₹150 (15000p) = ₹4,500 (450000p); Offer ₹4,200 (420000p) => Save ₹300 (30000p), ₹140/L effective.
 */
export function computePrepaidPackMetrics(input: PrepaidPackCalcInput): PrepaidPackCalcResult {
  const litres = Math.max(1, Math.trunc(input.litresIncluded));
  const unitMinor = Math.max(0, Math.trunc(input.unitPriceMinor));
  const regularPriceMinor = litres * unitMinor;
  const offerPriceMinor = Math.min(regularPriceMinor, Math.max(0, Math.trunc(input.offerPriceMinor)));
  const savingsMinor = Math.max(0, regularPriceMinor - offerPriceMinor);
  const discountPercent =
    regularPriceMinor > 0 ? Math.round((savingsMinor * 100) / regularPriceMinor) : 0;
  const effectiveUnitPriceMinor = Math.round(offerPriceMinor / litres);

  return {
    litresIncluded: litres,
    unitPriceMinor: unitMinor,
    regularPriceMinor,
    offerPriceMinor,
    savingsMinor,
    discountPercent,
    effectiveUnitPriceMinor,
  };
}

export interface FrequencyConfig {
  weekdays?: number[]; // 0=Sun..6=Sat
  datesOfMonth?: number[]; // 1..31
  intervalDays?: number; // >= 2 for EVERY_N_DAYS
  anchorDate?: string; // YYYY-MM-DD for ALTERNATE_DAYS / EVERY_N_DAYS
}

/**
 * Pure IST calendar matcher for subscription delivery frequencies.
 */
export function isDeliveryScheduledByFrequency(
  dateYmd: string,
  frequency: SubscriptionFrequency,
  config?: FrequencyConfig | null,
): boolean {
  if (frequency === 'DAILY') return true;

  const [yStr, mStr, dStr] = dateYmd.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const utcMs = Date.UTC(y, m - 1, d);
  const weekday = new Date(utcMs).getUTCDay();

  if (frequency === 'WEEKDAYS') {
    const allowed = config?.weekdays?.length ? config.weekdays : [1, 2, 3, 4, 5];
    return allowed.includes(weekday);
  }

  if (frequency === 'CUSTOM_DATES') {
    const allowed = config?.datesOfMonth ?? [];
    return allowed.includes(d);
  }

  const anchor = config?.anchorDate ?? '2026-01-01';
  const anchorParts = anchor.split('-');
  const ay = Number(anchorParts[0] ?? 2026);
  const am = Number(anchorParts[1] ?? 1);
  const ad = Number(anchorParts[2] ?? 1);
  const anchorMs = Date.UTC(ay, am - 1, ad);
  const diffDays = Math.round((utcMs - anchorMs) / 86_400_000);

  if (frequency === 'ALTERNATE_DAYS') {
    return ((diffDays % 2) + 2) % 2 === 0;
  }

  if (frequency === 'EVERY_N_DAYS') {
    const interval = Math.max(2, Math.trunc(config?.intervalDays ?? 3));
    return ((diffDays % interval) + interval) % interval === 0;
  }

  return true;
}

export interface SalariedPayrollInput {
  baseSalaryMinor: number;
  payableDays: number;
  workingDays: number;
  bonusMinor?: number;
  advanceRecoveryMinor?: number;
  shortageDeductionMinor?: number;
}

/**
 * Salaried rider formula:
 * round(base * payableDays / workingDays) + bonus - advanceRecovery - shortageDeduction
 */
export function computeSalariedPayrollMinor(input: SalariedPayrollInput): number {
  const base = Math.max(0, Math.trunc(input.baseSalaryMinor));
  const working = Math.max(1, Math.trunc(input.workingDays));
  const payable = Math.max(0, Math.min(working, Math.trunc(input.payableDays)));
  const gross = Math.round((base * payable) / working);
  const bonus = Math.max(0, Math.trunc(input.bonusMinor ?? 0));
  const advance = Math.max(0, Math.trunc(input.advanceRecoveryMinor ?? 0));
  const shortage = Math.max(0, Math.trunc(input.shortageDeductionMinor ?? 0));
  return Math.max(0, gross + bonus - advance - shortage);
}

export function computeDiscountPercent(mrpMinor: number, sellingMinor: number): number {
  if (mrpMinor <= 0 || sellingMinor >= mrpMinor) return 0;
  return Math.round(((mrpMinor - sellingMinor) * 100) / mrpMinor);
}

export const STORE_TRANSLATIONS: Record<
  StoreLocale,
  {
    farmStore: string;
    milkCalendar: string;
    billsHelp: string;
    signIn: string;
    cart: string;
    prepaidPacksTitle: string;
    prepaidPacksSub: string;
    saveLabel: string;
    buyPack: string;
    checkPincode: string;
    serviceableMsg: string;
    notServiceableMsg: string;
    notifyMe: string;
    dailyMilkPouches: string;
    setMilkPlan: string;
    browseSpecials: string;
    dailyCutoff: string;
    addToCart: string;
    outOfStock: string;
    grandTotal: string;
    deliveryFee: string;
    freeLabel: string;
    gstLabel: string;
    walletBalance: string;
  }
> = {
  en: {
    farmStore: 'Farm Store',
    milkCalendar: 'Milk Calendar',
    billsHelp: 'Bills & Help',
    signIn: 'Sign In',
    cart: 'Cart',
    prepaidPacksTitle: 'Prepaid Milk Saver Packs',
    prepaidPacksSub: 'Pre-book your monthly litres and unlock instant wallet savings',
    saveLabel: 'YOU SAVE',
    buyPack: 'Buy Saver Pack',
    checkPincode: 'Check Delivery Pincode',
    serviceableMsg: 'Fresh morning delivery available in your area!',
    notServiceableMsg: 'Not available in this pincode yet — join waitlist!',
    notifyMe: 'Notify Me',
    dailyMilkPouches: 'Daily Milk Pouches',
    setMilkPlan: 'Set Daily Milk Plan',
    browseSpecials: 'Browse Farm Specials',
    dailyCutoff: 'Daily Milk Cutoff',
    addToCart: '+ Add',
    outOfStock: 'Out of Stock',
    grandTotal: 'Grand Total',
    deliveryFee: 'Delivery Charge',
    freeLabel: 'FREE',
    gstLabel: 'GST',
    walletBalance: 'Wallet',
  },
  gu: {
    farmStore: 'ફાર્મ સ્ટોર',
    milkCalendar: 'દૂધ કેલેન્ડર',
    billsHelp: 'બિલ અને મદદ',
    signIn: 'લૉગ ઇન',
    cart: 'કાર્ટ',
    prepaidPacksTitle: 'પ્રીપેઇડ દૂધ બચત પેક',
    prepaidPacksSub: 'માસિક દૂધ અગાઉથી બુક કરો અને સીધી બચત મેળવો',
    saveLabel: 'તમારી બચત',
    buyPack: 'સેવર પેક ખરીદો',
    checkPincode: 'પિનકોડ ચકાસો',
    serviceableMsg: 'તમારા વિસ્તારમાં સવારની તાજી ડિલિવરી ઉપલબ્ધ છે!',
    notServiceableMsg: 'આ પિનકોડમાં હજુ સેવા ઉપલબ્ધ નથી — અમને જણાવો!',
    notifyMe: 'મને જાણ કરો',
    dailyMilkPouches: 'દૈનિક દૂધ પાઉચ',
    setMilkPlan: 'દૈનિક દૂધ પ્લાન સેટ કરો',
    browseSpecials: 'ફાર્મ પ્રોડક્ટ્સ જુઓ',
    dailyCutoff: 'દૈનિક સમયમર્યાદા',
    addToCart: '+ ઉમેરો',
    outOfStock: 'સ્ટોક પૂરો',
    grandTotal: 'કુલ રકમ',
    deliveryFee: 'ડિલિવરી ચાર્જ',
    freeLabel: 'ફ્રી',
    gstLabel: 'GST',
    walletBalance: 'વૉલેટ',
  },
  hi: {
    farmStore: 'फार्म स्टोर',
    milkCalendar: 'दूध कैलेंडर',
    billsHelp: 'बिल और मदद',
    signIn: 'लॉग इन',
    cart: 'कार्ट',
    prepaidPacksTitle: 'प्रीपेड दूध सेवर पैक',
    prepaidPacksSub: 'मासिक दूध पहले बुक करें और सीधी बचत पाएं',
    saveLabel: 'आपकी बचत',
    buyPack: 'सेवर पैक खरीदें',
    checkPincode: 'पिनकोड जांचें',
    serviceableMsg: 'आपके क्षेत्र में सुबह की ताज़ा डिलीवरी उपलब्ध है!',
    notServiceableMsg: 'इस पिनकोड में अभी सेवा उपलब्ध नहीं है — सूचित करें!',
    notifyMe: 'मुझे बताएं',
    dailyMilkPouches: 'दैनिक दूध पाउच',
    setMilkPlan: 'दैनिक दूध प्लान सेट करें',
    browseSpecials: 'फार्म प्रोडक्ट्स देखें',
    dailyCutoff: 'दैनिक कटऑफ समय',
    addToCart: '+ जोड़ें',
    outOfStock: 'स्टॉक समाप्त',
    grandTotal: 'कुल राशि',
    deliveryFee: 'डिलीवरी शुल्क',
    freeLabel: 'मुफ़्त',
    gstLabel: 'GST',
    walletBalance: 'वॉलेट',
  },
};
