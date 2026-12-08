import {
  APPROVAL_STATUS_LABELS,
  BANNED_UI_TERMS,
  DELIVERY_STATUS_LABELS,
  LEDGER_TYPE_LABELS,
  ORDER_STATUS_LABELS,
  P2P_STATUS_LABELS,
  ROLE_LABELS,
  formatInrFromMinor,
  getPlainErrorMessage,
  type CustomerSubmissionSource,
  type LedgerDirection,
} from '@milkmania/shared';

export {
  APPROVAL_STATUS_LABELS,
  BANNED_UI_TERMS,
  DELIVERY_STATUS_LABELS,
  LEDGER_TYPE_LABELS,
  ORDER_STATUS_LABELS,
  P2P_STATUS_LABELS,
  ROLE_LABELS,
  getPlainErrorMessage,
};

export const SUBMISSION_SOURCE_LABELS: Record<CustomerSubmissionSource, string> = {
  SELF_REGISTERED: 'Customer sign-up',
  DELIVERY_BOY: 'Added by delivery partner',
  SUPER_ADMIN: 'Added by Super Admin',
};

export const LEDGER_DIRECTION_LABELS: Record<LedgerDirection, string> = {
  CREDIT: 'Credit (+)',
  DEBIT: 'Charge (-)',
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  AUTH_LOGIN: 'Signed in',
  AUTH_LOGIN_SUCCESS: 'Signed in',
  AUTH_OTP_LOGIN_SUCCESS: 'Signed in (OTP)',
  AUTH_REGISTER: 'Customer signed up',
  AUTH_LOGOUT: 'Signed out',
  AUTH_PASSWORD_CHANGED: 'Password changed',
  AUTH_REFRESH_REUSE_DETECTED: 'Session safety lock',
  DELIVERY_BOY_CREATED: 'Delivery partner added',
  DELIVERY_BOY_UPDATED: 'Delivery partner updated',
  DELIVERY_BOY_DEACTIVATED: 'Delivery partner deactivated',
  ZONE_CREATED: 'Delivery area created',
  ZONE_UPDATED: 'Delivery area updated',
  ZONE_DELETED: 'Delivery area removed',
  CUSTOMER_CREATED: 'Customer added',
  CUSTOMER_SUBMITTED: 'Customer submitted for approval',
  CUSTOMER_APPROVED: 'Customer approved',
  CUSTOMER_REJECTED: 'Customer not approved',
  CUSTOMER_UPDATED: 'Customer details updated',
  CUSTOMER_DELETED: 'Customer deactivated',
  CUSTOMER_MILK_PLAN_UPDATED: 'Daily milk plan updated',
  MILK_CALENDAR_OVERRIDE_UPDATED: 'Day milk quantity changed',
  CUSTOMER_LEAVE_CREATED: 'Away dates added',
  CUSTOMER_LEAVE_CANCELLED: 'Away dates cancelled',
  MILK_POUCH_CREATED: 'Milk size added',
  MILK_POUCH_UPDATED: 'Milk size updated',
  MILK_POUCH_DELETED: 'Milk size removed',
  SUPPLY_CREATED: 'Incoming milk supply logged',
  SUPPLY_UPDATED: 'Incoming milk supply updated',
  SUPPLY_DELETED: 'Incoming milk supply removed',
  P2P_PAYMENT_SUBMITTED: 'Payment screenshot uploaded',
  P2P_PAYMENT_APPROVED: 'Payment approved',
  P2P_PAYMENT_REJECTED: 'Payment not approved',
  P2P_PAYMENT_OVERRIDDEN: 'Payment decision updated by Admin',
  ADDON_PRODUCT_CREATED: 'Extra product added',
  ADDON_PRODUCT_UPDATED: 'Extra product updated',
  ADDON_PRODUCT_DELETED: 'Extra product removed',
  PROMO_BANNER_CREATED: 'Promo banner added',
  PROMO_BANNER_UPDATED: 'Promo banner updated',
  PROMO_BANNER_DELETED: 'Promo banner removed',
  ADDON_ORDER_PLACED: 'Extra product ordered',
  ADDON_ORDER_CREATED_BY_ADMIN: 'Phone/WhatsApp order created',
  ADDON_ORDER_STATUS_UPDATED: 'Extra order status updated',
  OPERATIONAL_RULES_UPDATED: 'Store settings updated',
  POLICY_DOCUMENT_UPDATED: 'Store policy updated',
  STAFF_ROLE_CREATED: 'Staff role created',
  STAFF_ROLE_UPDATED: 'Staff role updated',
  STAFF_ROLE_DELETED: 'Staff role removed',
  STAFF_USER_CREATED: 'Team member added',
  STAFF_USER_UPDATED: 'Team member updated',
  STAFF_USER_DELETED: 'Team member removed',
  COUPON_CREATED: 'Coupon or voucher created',
  COUPON_UPDATED: 'Coupon or voucher updated',
  COUPON_DELETED: 'Coupon or voucher removed',
  COUPON_SHARED: 'Voucher marked shared',
  VENDOR_CREATED: 'Milk vendor added',
  VENDOR_UPDATED: 'Milk vendor updated',
  VENDOR_DELETED: 'Milk vendor removed',
  VENDOR_BATCH_DISPATCHED: 'Daily milk batch dispatched',
  LEAKAGE_CLAIM_SUBMITTED: 'Leakage proof submitted',
  LEAKAGE_CLAIM_REVIEWED: 'Leakage proof reviewed',
  COD_COLLECTION_RECORDED: 'COD cash collected',
  COD_HANDOVER_CONFIRMED: 'COD cash handover confirmed',
  LEAVE_SUBSTITUTION_CREATED: 'Leave route cover assigned',
  LEAVE_SUBSTITUTION_CANCELLED: 'Leave route cover cancelled',
  SALARY_STATEMENTS_GENERATED: 'Monthly salary statements locked',
  SALARY_STATEMENT_ADJUSTED: 'Salary statement adjusted',
  SALARY_STATEMENT_PAID: 'Partner salary marked paid',
  PARTNER_CASH_ENTRY_CREATED: 'Partner cash payout or note recorded',
  PARTNER_CASH_ENTRY_NOTE_UPDATED: 'Partner cash note updated',
  PARTNER_CASH_ENTRY_VOIDED: 'Partner cash entry cancelled',
  FINANCE_ADJUSTMENT_CREATED: 'Customer bill adjusted',
  FINANCE_WALLET_ADJUSTED: 'Customer wallet adjusted',
  FINANCE_REFUND_PROCESSED: 'Customer refund issued',
  PREPAID_PACK_CREATED: 'Prepaid saver pack added',
  PREPAID_PACK_UPDATED: 'Prepaid saver pack updated',
  PREPAID_PACK_DELETED: 'Prepaid saver pack removed',
  PREPAID_PACK_PURCHASED: 'Prepaid saver pack purchased',
  SUPPORT_TICKET_CREATED: 'Support ticket opened',
  SUPPORT_TICKET_UPDATED: 'Support ticket updated',
  REVIEW_SUBMITTED: 'Customer review submitted',
  REVIEW_MODERATED: 'Customer review visibility updated',
  REVIEW_REPLIED: 'Official reply posted on review',
  REVIEW_APPROVED: 'Customer review approved',
  REVIEW_DELETED: 'Customer review removed',
  DELIVERY_MARKED_DELIVERED: 'Doorstep delivery marked complete',
};

export const ENTITY_TYPE_LABELS: Record<string, string> = {
  User: 'Account & Team',
  DeliveryPartnerCashEntry: 'Partner Cash & Notes',
  StaffRole: 'Team role',
  DeliveryBoyProfile: 'Delivery partner',
  DeliveryZone: 'Delivery area',
  CustomerProfile: 'Customer',
  CustomerLeaveRange: 'Away dates',
  MilkPouch: 'Milk size',
  IncomingMilkSupply: 'Milk supply',
  VendorProfile: 'Milk vendor',
  VendorDailyBatch: 'Vendor milk batch',
  LeakageClaim: 'Leakage proof',
  CodCashCollection: 'COD cash collection',
  CodCashHandover: 'COD cash handover',
  DeliverySalaryStatement: 'Partner salary',
  DeliveryBoyLeaveSubstitution: 'Leave route cover',
  P2pPaymentSubmission: 'Payment check',
  LedgerEntry: 'Billing & ledger',
  RefundRecord: 'Customer refund',
  AddonProduct: 'Extra product',
  PromoBanner: 'Promo banner',
  AddonOrder: 'Extra order',
  Coupon: 'Coupon & voucher',
  PrepaidPackOffer: 'Prepaid saver pack',
  CustomerPrepaidPurchase: 'Prepaid pack purchase',
  ServiceablePincode: 'Serviceable pincode',
  SupportTicket: 'Support ticket',
  CustomerReview: 'Customer review',
  PolicyDocument: 'Store policy',
  FaqItem: 'Store FAQ',
  OperationalRule: 'Store settings',
};

const HTTP_STATUS_TERMS = new Set(['401', '403', '500']);
const TEXT_BANNED_TERMS = BANNED_UI_TERMS.filter(
  (term) => !HTTP_STATUS_TERMS.has(term),
);

export function sanitizePlainText(input: string): string {
  let out = input;
  for (const term of TEXT_BANNED_TERMS) {
    if (out.includes(term)) {
      out = out.split(term).join('');
    }
  }
  out = out.replace(
    /(\b(?:HTTP|status|error|code)\s*[:#-]?\s*)(?:401|403|500)\b/gi,
    '$1',
  );
  return out.replace(/\s{2,}/g, ' ').trim();
}

export function formatAuditFieldLabel(fieldKey: string): string {
  const stripped = fieldKey
    .replace(/Minor$/i, '')
    .replace(/Bps$/i, ' (%)')
    .replace(/Ml$/i, ' (Litres)');
  const spaced = stripped.replace(/([a-z])([A-Z])/g, '$1 $2');
  const titled = spaced.charAt(0).toUpperCase() + spaced.slice(1);
  return sanitizePlainText(titled) || 'Detail';
}

export function formatAuditDetailValue(value: unknown, fieldKey?: string): string {
  if (value === null || value === undefined) {
    return '—';
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '—';
    if (fieldKey && /minor$/i.test(fieldKey)) {
      return formatInrFromMinor(value);
    }
    if (fieldKey && /bps$/i.test(fieldKey)) {
      return `${(value / 100).toFixed(2).replace(/\.00$/, '')}%`;
    }
    if (fieldKey && /(volume|litres)ml$/i.test(fieldKey)) {
      return `${(value / 1000).toFixed(2).replace(/\.00$/, '')} L`;
    }
    return String(value);
  }
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return '—';
    const mapped =
      (APPROVAL_STATUS_LABELS as Record<string, string>)[trimmed] ??
      (P2P_STATUS_LABELS as Record<string, string>)[trimmed] ??
      (ORDER_STATUS_LABELS as Record<string, string>)[trimmed] ??
      (DELIVERY_STATUS_LABELS as Record<string, string>)[trimmed] ??
      (LEDGER_TYPE_LABELS as Record<string, string>)[trimmed] ??
      (ROLE_LABELS as Record<string, string>)[trimmed];
    if (mapped) return mapped;
    return sanitizePlainText(trimmed) || '—';
  }
  if (Array.isArray(value)) {
    return sanitizePlainText(value.map((v) => formatAuditDetailValue(v)).join(', ')) || '—';
  }
  return sanitizePlainText(JSON.stringify(value)) || '—';
}

export function formatAuditAction(action: string): string {
  if (AUDIT_ACTION_LABELS[action]) {
    return AUDIT_ACTION_LABELS[action]!;
  }
  const readable = action
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((w, idx) => (idx === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');
  return sanitizePlainText(readable) || 'Account activity';
}

export function formatEntityType(entityType: string): string {
  if (ENTITY_TYPE_LABELS[entityType]) {
    return ENTITY_TYPE_LABELS[entityType]!;
  }
  const readable = entityType.replace(/([a-z])([A-Z])/g, '$1 $2');
  return sanitizePlainText(readable) || 'Record';
}

export function formatSubmissionSource(source: CustomerSubmissionSource): string {
  return SUBMISSION_SOURCE_LABELS[source] ?? 'Added manually';
}

export function pluralize(
  count: number,
  singular: string,
  plural = `${singular}s`,
): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
