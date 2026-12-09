import {
  APPROVAL_STATUS_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  type CustomerSubmissionSource,
} from '@milkmania/shared';

export { APPROVAL_STATUS_LABELS, ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS };

export const SUBMISSION_SOURCE_LABELS: Record<CustomerSubmissionSource, string> = {
  SELF_REGISTERED: 'Customer sign-up',
  DELIVERY_BOY: 'Added by delivery partner',
  SUPER_ADMIN: 'Added by team',
};

export function formatSubmissionSource(source: string | null | undefined): string {
  if (!source) return 'Customer sign-up';
  return (
    SUBMISSION_SOURCE_LABELS[source as CustomerSubmissionSource] ?? 'Added by team'
  );
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : (plural ?? `${singular}s`)}`;
}
