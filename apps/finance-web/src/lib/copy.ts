import {
  APPROVAL_STATUS_LABELS,
  BANNED_UI_TERMS,
  DELIVERY_STATUS_LABELS,
  LEDGER_TYPE_LABELS,
  ORDER_STATUS_LABELS,
  P2P_STATUS_LABELS,
  ROLE_LABELS,
  getPlainErrorMessage,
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

export const LEDGER_DIRECTION_LABELS: Record<LedgerDirection, string> = {
  CREDIT: 'Credit (+)',
  DEBIT: 'Charge (-)',
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  AUTH_LOGIN: 'Signed in',
  AUTH_REGISTER: 'Customer signed up',
  AUTH_LOGOUT: 'Signed out',
  P2P_PAYMENT_SUBMITTED: 'Payment screenshot uploaded',
  P2P_PAYMENT_APPROVED: 'Payment approved',
  P2P_PAYMENT_REJECTED: 'Payment not approved',
  P2P_PAYMENT_OVERRIDDEN: 'Payment decision updated by Admin',
  CUSTOMER_APPROVED: 'Customer approved',
  CUSTOMER_REJECTED: 'Customer not approved',
  SUPPLY_CREATED: 'Incoming milk supply logged',
  SUPPLY_UPDATED: 'Incoming milk supply updated',
  SUPPLY_DELETED: 'Incoming milk supply removed',
  ADDON_ORDER_PLACED: 'Extra product ordered',
  ADDON_ORDER_STATUS_UPDATED: 'Extra order status updated',
};

export const ENTITY_TYPE_LABELS: Record<string, string> = {
  P2pPaymentSubmission: 'Payment check',
  CustomerProfile: 'Customer',
  IncomingMilkSupply: 'Milk supply',
  AddonOrder: 'Extra order',
  CustomerLeaveRange: 'Away dates',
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
