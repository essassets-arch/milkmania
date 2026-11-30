import {
  APPROVAL_STATUS_LABELS,
  BANNED_UI_TERMS,
  LEDGER_TYPE_LABELS,
  ORDER_STATUS_LABELS,
  P2P_STATUS_LABELS,
  ROLE_LABELS,
  getPlainErrorMessage,
  type AddonOrderStatus,
  type CustomerApprovalStatus,
  type LedgerEntryType,
  type P2pPaymentStatus,
} from '@milkmania/shared';

export {
  APPROVAL_STATUS_LABELS,
  BANNED_UI_TERMS,
  LEDGER_TYPE_LABELS,
  ORDER_STATUS_LABELS,
  P2P_STATUS_LABELS,
  ROLE_LABELS,
  getPlainErrorMessage,
};

const HTTP_STATUS_TERMS = new Set([401, 403, 500].map(String));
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
  out = out.replace(/\bP2P\b/gi, 'Online');
  out = out.replace(
    /(\b(?:HTTP|status|error|code)\s*[:#-]?\s*)(?:401|403|500)\b/gi,
    '$1',
  );
  return out.replace(/\s{2,}/g, ' ').trim();
}

export function getApprovalStatusLabel(status: CustomerApprovalStatus): string {
  return APPROVAL_STATUS_LABELS[status] ?? 'Waiting for approval';
}

export function getPaymentStatusLabel(status: P2pPaymentStatus): string {
  return P2P_STATUS_LABELS[status] ?? 'Waiting for check';
}

export function getOrderStatusLabel(status: AddonOrderStatus): string {
  return ORDER_STATUS_LABELS[status] ?? 'Order placed';
}

export function getLedgerTypeLabel(type: LedgerEntryType): string {
  return sanitizePlainText(LEDGER_TYPE_LABELS[type] ?? 'Account entry');
}

export const CONSUMER_COPY = {
  brandName: 'Organic HILLS™',
  appSubtitle: 'Pure Farm Milk & Dairy',
  motto: '|| सर्वे संतु निरामया ||',
  wrongRoleMessage:
    'This app is for Organic HILLS customers. Please sign in with your customer account.',
  networkErrorMessage:
    'Could not reach the server. Please check your connection and try again.',
  sessionCheckErrorMessage:
    'Could not check your session right now. Please try again.',
  pendingApprovalNotice:
    'Your account is waiting for office approval. Once approved, your daily milk schedule will begin.',
  rejectedNotice:
    'Your account request was not approved yet. Please contact support for help.',
  awayRuleNotice:
    'No milk is delivered or billed on away days.',
  paymentScreenTitle: 'Online Payment',
  paymentScreenSubtitle:
    'Upload your payment screenshot for our finance team to check and credit your account.',
} as const;
