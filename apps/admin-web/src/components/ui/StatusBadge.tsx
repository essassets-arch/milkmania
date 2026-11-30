import React from 'react';

export type BadgeTone = 'green' | 'amber' | 'red' | 'blue' | 'neutral' | 'brown';

const TONE_CLASSES: Record<BadgeTone, { pill: string; dot: string }> = {
  green: {
    pill: 'bg-hills-green-soft text-hills-green border-emerald-200',
    dot: 'bg-hills-green',
  },
  amber: {
    pill: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: 'bg-amber-600',
  },
  red: {
    pill: 'bg-red-50 text-red-800 border-red-200',
    dot: 'bg-red-600',
  },
  blue: {
    pill: 'bg-blue-50 text-blue-800 border-blue-200',
    dot: 'bg-blue-600',
  },
  brown: {
    pill: 'bg-hills-brown-soft text-hills-brown border-amber-200/70',
    dot: 'bg-hills-brown',
  },
  neutral: {
    pill: 'bg-hills-subtle text-hills-secondary border-hills-border',
    dot: 'bg-hills-muted',
  },
};

export function StatusBadge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: BadgeTone;
}) {
  const cls = TONE_CLASSES[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${cls.pill}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cls.dot}`} aria-hidden="true" />
      {label}
    </span>
  );
}

export function approvalTone(status: string): BadgeTone {
  if (status === 'APPROVED') return 'green';
  if (status === 'PENDING_APPROVAL') return 'amber';
  if (status === 'REJECTED') return 'red';
  return 'neutral';
}

export function p2pTone(status: string): BadgeTone {
  if (status === 'APPROVED') return 'green';
  if (status === 'PENDING_REVIEW') return 'amber';
  if (status === 'REJECTED') return 'red';
  return 'neutral';
}

export function orderTone(status: string): BadgeTone {
  if (status === 'DELIVERED') return 'green';
  if (status === 'OUT_FOR_DELIVERY') return 'blue';
  if (status === 'CONFIRMED') return 'brown';
  if (status === 'PLACED') return 'amber';
  if (status === 'CANCELLED') return 'red';
  return 'neutral';
}
