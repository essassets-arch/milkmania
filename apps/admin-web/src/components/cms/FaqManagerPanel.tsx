'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { HelpCircle, Plus, Trash2 } from 'lucide-react';
import { v3AdminApi, type FaqAdminDto } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useToast } from '@/components/ui/ToastProvider';

export function FaqManagerPanel({
  onCountChange,
  defaultCategory = 'Daily Milk',
  idPrefix = 'faq',
}: {
  onCountChange?: (count: number) => void;
  defaultCategory?: string;
  idPrefix?: string;
}) {
  const { showToast } = useToast();
  const [faqs, setFaqs] = useState<FaqAdminDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [faqCat, setFaqCat] = useState(defaultCategory);
  const [faqQ, setFaqQ] = useState('');
  const [faqA, setFaqA] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<FaqAdminDto | null>(null);

  const loadFaqs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await v3AdminApi.listFaqs();
      setFaqs(res.items);
      onCountChange?.(res.items.length);
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not load Help Center FAQs.',
        'error',
      );
    } finally {
      setLoading(false);
    }
  }, [onCountChange, showToast]);

  useEffect(() => {
    void loadFaqs();
  }, [loadFaqs]);

  const handleAddFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await v3AdminApi.createFaq({
        category: faqCat.trim() || 'General',
        question: faqQ.trim(),
        answer: faqA.trim(),
      });
      setFaqQ('');
      setFaqA('');
      showToast('FAQ published to Customer Storefront & Help Center.');
      await loadFaqs();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not publish FAQ right now.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteFaq = async () => {
    if (!deleteTarget || busy) return;
    setBusy(true);
    try {
      await v3AdminApi.deleteFaq(deleteTarget.id);
      setDeleteTarget(null);
      showToast('FAQ removed from Customer Help Center.');
      await loadFaqs();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not remove FAQ.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleAddFaq}
          className="lg:col-span-5 rounded-2xl border border-hills-border bg-white p-5 space-y-3.5"
        >
          <div className="flex items-center gap-2">
            <HelpCircle className="h-5 w-5 text-hills-green" />
            <h2 className="text-base font-bold text-hills-text">Add Help Center FAQ</h2>
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-category`}
              className="block text-xs font-semibold text-hills-secondary"
            >
              Category
            </label>
            <input
              id={`${idPrefix}-category`}
              name="faqCategory"
              type="text"
              value={faqCat}
              onChange={(e) => setFaqCat(e.target.value)}
              placeholder="e.g. Daily Milk, Prepaid Packs, Billing"
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-question`}
              className="block text-xs font-semibold text-hills-secondary"
            >
              Question *
            </label>
            <input
              id={`${idPrefix}-question`}
              name="faqQuestion"
              type="text"
              required
              value={faqQ}
              onChange={(e) => setFaqQ(e.target.value)}
              placeholder="What do customers frequently ask?"
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-answer`}
              className="block text-xs font-semibold text-hills-secondary"
            >
              Answer *
            </label>
            <textarea
              id={`${idPrefix}-answer`}
              name="faqAnswer"
              required
              rows={4}
              value={faqA}
              onChange={(e) => setFaqA(e.target.value)}
              placeholder="Clear plain-language answer shown on the storefront"
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-hills-green py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            {busy ? 'Publishing...' : 'Publish FAQ'}
          </button>
        </form>

        <div className="lg:col-span-7 space-y-3">
          {loading ? (
            <div className="rounded-2xl border border-hills-border bg-white p-8 text-center text-sm text-hills-muted">
              Loading Help Center FAQs...
            </div>
          ) : faqs.length === 0 ? (
            <div className="rounded-2xl border border-hills-border bg-white p-8 text-center text-sm text-hills-muted">
              No FAQs published yet. Add your first common customer question on the left.
            </div>
          ) : (
            faqs.map((faq) => (
              <div
                key={faq.id}
                className="flex items-start justify-between gap-3 rounded-2xl border border-hills-border bg-white p-4"
              >
                <div className="space-y-1">
                  <span className="inline-block rounded-full bg-hills-green-soft px-2 py-0.5 text-[10px] font-bold text-hills-green">
                    {faq.category}
                  </span>
                  <p className="text-sm font-bold text-hills-text">{faq.question}</p>
                  <p className="text-xs leading-relaxed text-hills-secondary">{faq.answer}</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setDeleteTarget(faq)}
                  aria-label={`Delete FAQ: ${faq.question}`}
                  className="shrink-0 rounded-lg border border-red-200 p-1.5 text-hills-danger hover:bg-red-50 disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove this FAQ?"
        description={
          deleteTarget
            ? `"${deleteTarget.question}" will be removed from the Customer Storefront and Help Center.`
            : ''
        }
        confirmLabel="Remove FAQ"
        tone="danger"
        isSubmitting={busy}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteFaq()}
      />
    </>
  );
}
