'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Banknote, Info } from 'lucide-react';
import {
  formatInrFromMinor,
  getTodayIst,
  rupeesToPaise,
} from '@milkmania/shared';
import { salaryApi } from '@/lib/admin-api';
import { ApiClientError, generateIdempotencyKey } from '@/lib/api-client';
import type { PartnerCashEntryType, PartnerCashPaymentMode } from '@/lib/types';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { useToast } from '@/components/ui/ToastProvider';

type ManualEntryType = Exclude<PartnerCashEntryType, 'SALARY_DEDUCTION'>;
type ManualPaymentMode = Exclude<PartnerCashPaymentMode, 'SALARY_DEDUCTION'>;

export interface CashDrawerPartnerOption {
  id: string;
  fullName: string;
  phone: string;
  outstandingAdvanceMinor?: number;
}

const ENTRY_TYPE_OPTIONS: Array<{
  value: ManualEntryType;
  label: string;
  hint: string;
  recoverable: boolean;
}> = [
  {
    value: 'ADVANCE',
    label: 'Salary Advance',
    hint: 'Adds to partner’s outstanding advance (recoverable from salary or cash repayment).',
    recoverable: true,
  },
  {
    value: 'CHANGE_FLOAT',
    label: 'Change Float',
    hint: 'Small notes float given for customer change (recoverable when returned).',
    recoverable: true,
  },
  {
    value: 'EXPENSE_ALLOWANCE',
    label: 'Fuel / Expense Cash',
    hint: 'Company operating expense (petrol, repair, etc.) — NOT deducted from salary.',
    recoverable: false,
  },
  {
    value: 'BONUS_HANDOUT',
    label: 'Bonus Handout',
    hint: 'Spot incentive or festival cash — NOT deducted from salary.',
    recoverable: false,
  },
  {
    value: 'REPAYMENT',
    label: 'Advance Repaid',
    hint: 'Cash returned by partner to office — reduces outstanding advance.',
    recoverable: false,
  },
];

const PAYMENT_MODE_OPTIONS: Array<{ value: ManualPaymentMode; label: string }> = [
  { value: 'CASH', label: 'Cash' },
  { value: 'UPI', label: 'UPI' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
];

export function PartnerCashDrawer({
  open,
  onClose,
  partners,
  defaultPartnerId,
  defaultEntryType = 'ADVANCE',
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  partners: CashDrawerPartnerOption[];
  defaultPartnerId?: string;
  defaultEntryType?: ManualEntryType;
  onSaved: () => Promise<void> | void;
}) {
  const { showToast } = useToast();
  const [deliveryBoyId, setDeliveryBoyId] = useState(defaultPartnerId ?? '');
  const [entryType, setEntryType] = useState<ManualEntryType>(defaultEntryType);
  const [paymentMode, setPaymentMode] = useState<ManualPaymentMode>('CASH');
  const [amountRs, setAmountRs] = useState('');
  const [entryDate, setEntryDate] = useState(() => getTodayIst());
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const submittingRef = useRef(false);
  const idempotencyKeyRef = useRef(generateIdempotencyKey('adm_pcash'));

  useEffect(() => {
    if (!open) return;
    setDeliveryBoyId(defaultPartnerId || partners[0]?.id || '');
    setEntryType(defaultEntryType);
    setPaymentMode('CASH');
    setAmountRs('');
    setEntryDate(getTodayIst());
    setReferenceNo('');
    setNotes('');
    idempotencyKeyRef.current = generateIdempotencyKey('adm_pcash');
  }, [open, defaultPartnerId, defaultEntryType, partners]);

  const selectedPartner = useMemo(
    () => partners.find((p) => p.id === deliveryBoyId) ?? null,
    [partners, deliveryBoyId],
  );
  const currentOutstanding = selectedPartner?.outstandingAdvanceMinor ?? 0;

  const parsedAmountMinor = useMemo(() => {
    if (!amountRs.trim()) return 0;
    try {
      const minor = rupeesToPaise(amountRs.trim());
      return minor > 0 ? minor : 0;
    } catch {
      return 0;
    }
  }, [amountRs]);

  const projectedOutstanding = useMemo(() => {
    if (entryType === 'ADVANCE' || entryType === 'CHANGE_FLOAT') {
      return currentOutstanding + parsedAmountMinor;
    }
    if (entryType === 'REPAYMENT') {
      return Math.max(0, currentOutstanding - parsedAmountMinor);
    }
    return currentOutstanding;
  }, [currentOutstanding, entryType, parsedAmountMinor]);

  const activeOption = ENTRY_TYPE_OPTIONS.find((o) => o.value === entryType)!;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || saving) return;

    if (!deliveryBoyId) {
      showToast('Please select a delivery partner.', 'error');
      return;
    }
    let amountMinor = 0;
    try {
      amountMinor = rupeesToPaise(amountRs.trim());
    } catch {
      showToast('Please enter a valid amount in rupees.', 'error');
      return;
    }
    if (amountMinor <= 0) {
      showToast('Amount must be greater than ₹0.', 'error');
      return;
    }
    const cleanNotes = notes.trim();
    if (cleanNotes.length < 2) {
      showToast('Please add a clear note explaining why this amount was given or returned.', 'error');
      return;
    }
    if (entryType === 'REPAYMENT' && amountMinor > currentOutstanding) {
      showToast(
        `Repayment cannot exceed current outstanding advance (${formatInrFromMinor(currentOutstanding)}).`,
        'error',
      );
      return;
    }

    submittingRef.current = true;
    setSaving(true);
    try {
      const res = await salaryApi.createCashEntry(
        {
          deliveryBoyId,
          entryType,
          paymentMode,
          amountMinor,
          entryDate,
          referenceNo: referenceNo.trim() || undefined,
          notes: cleanNotes,
        },
        idempotencyKeyRef.current,
      );
      idempotencyKeyRef.current = generateIdempotencyKey('adm_pcash');
      showToast(
        entryType === 'REPAYMENT'
          ? `Recorded repayment of ${formatInrFromMinor(amountMinor)} from ${selectedPartner?.fullName ?? 'partner'}.`
          : `Recorded ${activeOption.label.toLowerCase()} of ${formatInrFromMinor(amountMinor)} for ${selectedPartner?.fullName ?? 'partner'} (Advance balance: ${res.outstandingAdvanceFormatted}).`,
      );
      onClose();
      await onSaved();
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 409) {
        idempotencyKeyRef.current = generateIdempotencyKey('adm_pcash');
      }
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not save partner cash note.',
        'error',
      );
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      title={
        entryType === 'REPAYMENT'
          ? 'Record Partner Advance Repayment'
          : 'Give Cash / Add Partner Note'
      }
      subtitle="Log cash, advances, fuel/expense handouts, or repayments with clear notes and audit history"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="pcash-partner" className="block text-sm font-medium text-hills-text">
            Delivery Partner <span className="text-hills-danger">*</span>
          </label>
          <select
            id="pcash-partner"
            required
            value={deliveryBoyId}
            onChange={(e) => {
              setDeliveryBoyId(e.target.value);
              idempotencyKeyRef.current = generateIdempotencyKey('adm_pcash');
            }}
            className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
          >
            <option value="">Select delivery partner...</option>
            {partners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName} ({p.phone})
                {(p.outstandingAdvanceMinor ?? 0) > 0
                  ? ` — Advance due: ${formatInrFromMinor(p.outstandingAdvanceMinor ?? 0)}`
                  : ''}
              </option>
            ))}
          </select>
        </div>

        <div>
          <span className="block text-sm font-medium text-hills-text">
            Entry Type <span className="text-hills-danger">*</span>
          </span>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {ENTRY_TYPE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setEntryType(opt.value);
                  idempotencyKeyRef.current = generateIdempotencyKey('adm_pcash');
                }}
                className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                  entryType === opt.value
                    ? opt.value === 'REPAYMENT'
                      ? 'border-emerald-400 bg-emerald-50 text-emerald-900 shadow-sm'
                      : 'border-hills-green bg-hills-green text-white shadow-sm'
                    : 'border-hills-border bg-white text-hills-text hover:bg-hills-subtle'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 flex items-start gap-1.5 text-xs text-hills-secondary">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-hills-green" />
            <span>{activeOption.hint}</span>
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="pcash-amount" className="block text-sm font-medium text-hills-text">
              Amount (₹) <span className="text-hills-danger">*</span>
            </label>
            <div className="mt-1 flex items-center gap-2">
              <input
                id="pcash-amount"
                type="text"
                inputMode="decimal"
                required
                value={amountRs}
                onChange={(e) => {
                  setAmountRs(e.target.value);
                  idempotencyKeyRef.current = generateIdempotencyKey('adm_pcash');
                }}
                placeholder="e.g. 1500"
                className="w-full rounded-xl border border-hills-border px-3 py-2 text-sm font-semibold tabular-nums"
              />
              {entryType === 'REPAYMENT' && currentOutstanding > 0 ? (
                <button
                  type="button"
                  onClick={() =>
                    setAmountRs((currentOutstanding / 100).toFixed(2).replace(/\.00$/, ''))
                  }
                  className="shrink-0 rounded-lg border border-hills-border bg-hills-canvas px-2.5 py-2 text-xs font-semibold text-hills-green hover:bg-hills-subtle"
                >
                  Full
                </button>
              ) : null}
            </div>
          </div>
          <div>
            <label htmlFor="pcash-date" className="block text-sm font-medium text-hills-text">
              Date <span className="text-hills-danger">*</span>
            </label>
            <input
              id="pcash-date"
              type="date"
              required
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="pcash-mode" className="block text-sm font-medium text-hills-text">
              Payment Mode
            </label>
            <select
              id="pcash-mode"
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value as ManualPaymentMode)}
              className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
            >
              {PAYMENT_MODE_OPTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="pcash-ref" className="block text-sm font-medium text-hills-text">
              Voucher / UPI Ref (optional)
            </label>
            <input
              id="pcash-ref"
              type="text"
              maxLength={100}
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              placeholder="e.g. Cash slip #14 / UTR"
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label htmlFor="pcash-notes" className="block text-sm font-medium text-hills-text">
            Detailed Notes <span className="text-hills-danger">*</span>
          </label>
          <textarea
            id="pcash-notes"
            required
            minLength={2}
            maxLength={500}
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={
              entryType === 'REPAYMENT'
                ? 'e.g. Returned ₹1,000 cash at morning office check-in'
                : entryType === 'EXPENSE_ALLOWANCE'
                  ? 'e.g. Petrol & tyre puncture cash for morning route'
                  : 'e.g. Mid-month advance for home rent — recover from this month salary'
            }
            className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
          />
          <p className="mt-1 text-[11px] text-hills-muted">
            {notes.trim().length} / 500 characters · Saved with timestamp and visible in audit history.
          </p>
        </div>

        {/* Live Advance Balance Preview */}
        {selectedPartner ? (
          <div className="rounded-xl border border-hills-border bg-hills-canvas/60 p-3.5 text-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-hills-secondary">
                {selectedPartner.fullName}&apos;s Current Outstanding Advance
              </span>
              <span className="font-bold tabular-nums text-hills-text">
                {formatInrFromMinor(currentOutstanding)}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-hills-border/70 pt-1.5">
              <span className="font-semibold text-hills-text">After Saving This Entry</span>
              <span
                className={`font-bold tabular-nums ${
                  projectedOutstanding > currentOutstanding
                    ? 'text-amber-800'
                    : projectedOutstanding < currentOutstanding
                      ? 'text-hills-green'
                      : 'text-hills-text'
                }`}
              >
                {formatInrFromMinor(projectedOutstanding)}
              </span>
            </div>
          </div>
        ) : null}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
        >
          <Banknote className="h-4 w-4" />
          {saving
            ? 'Saving...'
            : entryType === 'REPAYMENT'
              ? 'Save Advance Repayment'
              : 'Save Cash Payout & Note'}
        </button>
      </form>
    </SlideOverDrawer>
  );
}
