import {
  APPROVAL_STATUS_LABELS,
  BANNED_UI_TERMS,
  DELIVERY_STATUS_LABELS,
  LEDGER_TYPE_LABELS,
  ORDER_STATUS_LABELS,
  P2P_STATUS_LABELS,
  ROLE_LABELS,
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
  AUTH_REGISTER: 'Customer signed up',
  AUTH_LOGOUT: 'Signed out',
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
  ADDON_ORDER_STATUS_UPDATED: 'Extra order status updated',
};

export const ENTITY_TYPE_LABELS: Record<string, string> = {
  User: 'Account',
  DeliveryBoyProfile: 'Delivery partner',
  DeliveryZone: 'Delivery area',
  CustomerProfile: 'Customer',
  CustomerLeaveRange: 'Away dates',
  MilkPouch: 'Milk size',
  IncomingMilkSupply: 'Milk supply',
  P2pPaymentSubmission: 'Payment check',
  AddonProduct: 'Extra product',
  PromoBanner: 'Promo banner',
  AddonOrder: 'Extra order',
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

export function formatAuditDetailValue(value: unknown): string {
  if (value === null || value === undefined) {
    return '—';
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '—';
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
      (ORDER_STATUS_LABELS as Record<string, string>)[trimmed];
    if (mapped) return mapped;
    return sanitizePlainText(trimmed) || '—';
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
