'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { HelpCircle, Plus, Trash2 } from 'lucide-react';
import { v3AdminApi, type FaqAdminDto } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, TableSkeleton } from '@/components/ui/UiStates';
import { useAuthority } from '@/lib/use-authority';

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
  const { canWrite, canDelete } = useAuthority();
  const canCreateFaq = canWrite('admin_policies');
  const canDeleteFaq = canDelete('admin_policies');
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
        {canCreateFaq ? (
          <form
            onSubmit={handleAddFaq}
            className="lg:col-span-4 rounded-2xl border border-hills-border bg-white p-5 space-y-3.5 self-start"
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
        ) : null}

        <div className={`${canCreateFaq ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-3`}>
          {loading ? (
            <TableSkeleton rows={4} cols={4} />
          ) : faqs.length === 0 ? (
            <EmptyState
              title="No FAQs published yet"
              description="Add your first common customer question using the form on the left."
            />
          ) : (
            <DataTable<FaqAdminDto>
              columns={((): TableColumn<FaqAdminDto>[] => [
                {
                  key: 'category',
                  header: 'Category',
                  sortValue: (faq) => faq.category,
                  render: (faq) => (
                    <span className="inline-block rounded-full bg-hills-green-soft px-2.5 py-0.5 text-[11px] font-bold text-hills-green whitespace-nowrap">
                      {faq.category}
                    </span>
                  ),
                },
                {
                  key: 'question',
                  header: 'Question & Answer',
                  sortValue: (faq) => faq.question,
                  render: (faq) => (
                    <div className="max-w-lg space-y-0.5">
                      <p className="font-semibold text-hills-text">{faq.question}</p>
                      <p className="text-xs leading-relaxed text-hills-secondary">
                        {faq.answer}
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'order',
                  header: 'Order',
                  align: 'right',
                  sortValue: (faq) => faq.sortOrder,
                  render: (faq) => (
                    <span className="text-xs tabular-nums text-hills-muted">
                      {faq.sortOrder}
                    </span>
                  ),
                },
                {
                  key: 'actions',
                  header: 'Actions',
                  align: 'right',
                  render: (faq) =>
                    canDeleteFaq ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setDeleteTarget(faq)}
                        aria-label={`Delete FAQ: ${faq.question}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-hills-danger hover:bg-red-100 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    ) : (
                      <span className="text-xs text-hills-muted">View only</span>
                    ),
                },
              ])()}
              rows={faqs}
              rowKey={(faq) => faq.id}
              clientPagination
              defaultPageSize={10}
            />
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
