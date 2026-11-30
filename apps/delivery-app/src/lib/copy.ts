import {
  APPROVAL_STATUS_LABELS,
  BANNED_UI_TERMS,
  DELIVERY_STATUS_LABELS,
  ROLE_LABELS,
  getPlainErrorMessage,
  type CustomerApprovalStatus,
} from '@milkmania/shared';

export {
  APPROVAL_STATUS_LABELS,
  BANNED_UI_TERMS,
  DELIVERY_STATUS_LABELS,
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

export const DELIVERY_COPY = {
  brandName: 'Organic HILLS™',
  appSubtitle: 'Delivery Partner App',
  motto: '|| सर्वे संतु निरामया ||',
  wrongRoleMessage:
    'This app is only for Delivery Partners. Please sign in with your delivery partner account.',
  networkErrorMessage:
    'Could not reach the server. Please check your connection and try again.',
  sessionCheckErrorMessage:
    'Could not check your session right now. Please try again.',
  submissionPendingNotice:
    'Your request has been sent to the office team. Once approved, this customer will appear on your daily route.',
} as const;
