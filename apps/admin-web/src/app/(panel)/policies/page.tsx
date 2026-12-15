'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FileText, HelpCircle, Pencil, Save } from 'lucide-react';
import { policiesApi, v3AdminApi, type PolicyDocumentDto } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { formatIstDateTime } from '@/lib/format';
import { FaqManagerPanel } from '@/components/cms/FaqManagerPanel';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';
import { useAuthority } from '@/lib/use-authority';

const POLICY_TABS = [
  { key: 'TERMS_AND_CONDITIONS', defaultTitle: 'Terms & Conditions' },
  { key: 'DELIVERY_RULES', defaultTitle: 'Daily Milk & Produce Delivery Rules' },
  { key: 'REFUND_POLICY', defaultTitle: 'Freshness & Replacement Policy' },
  { key: 'PRIVACY_POLICY', defaultTitle: 'Privacy Policy, Cookies & Permissions' },
];

interface PolicyTableRow {
  key: string;
  title: string;
  version: number | null;
  updatedAt: string | null;
  contentMarkdown: string;
  isCustomized: boolean;
}

export default function PoliciesPage() {
  const { showToast } = useToast();
  const { canEdit } = useAuthority();
  const canEditPolicy = canEdit('admin_policies');
  const [section, setSection] = useState<'POLICIES' | 'FAQS'>('POLICIES');
  const [docs, setDocs] = useState<PolicyDocumentDto[]>([]);
  const [faqCount, setFaqCount] = useState<number | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadDocs = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [polRes, faqRes] = await Promise.all([
        policiesApi.list(signal),
        v3AdminApi.listFaqs().catch(() => null),
      ]);
      setDocs(polRes.items);
      if (faqRes) setFaqCount(faqRes.items.length);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorMsg(
        err instanceof ApiClientError ? err.userMessage : 'Could not load policy documents.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const c = new AbortController();
    void loadDocs(c.signal);
    return () => c.abort();
  }, [loadDocs]);

  const policyRows: PolicyTableRow[] = useMemo(
    () =>
      POLICY_TABS.map((t) => {
        const found = docs.find((d) => d.key === t.key);
        return {
          key: t.key,
          title: found?.title ?? t.defaultTitle,
          version: found?.version ?? null,
          updatedAt: found?.updatedAt ?? null,
          contentMarkdown: found?.contentMarkdown ?? '',
          isCustomized: Boolean(found),
        };
      }),
    [docs],
  );

  const openEditor = (row: PolicyTableRow) => {
    setEditingKey(row.key);
    setTitle(row.title);
    setContent(row.contentMarkdown);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingKey || saving) return;
    setSaving(true);
    try {
      await policiesApi.save(editingKey, {
        title: title.trim(),
        contentMarkdown: content.trim(),
      });
      showToast('Policy saved and published to Website & Mobile App.');
      setEditingKey(null);
      await loadDocs();
    } catch (err) {
      showToast(err instanceof ApiClientError ? err.userMessage : 'Could not save policy.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const policyColumns: TableColumn<PolicyTableRow>[] = [
    {
      key: 'title',
      header: 'Policy Document',
      sortValue: (row) => row.title,
      render: (row) => (
        <div className="flex items-center gap-2.5">
          <FileText className="h-4 w-4 shrink-0 text-hills-green" />
          <div>
            <p className="font-semibold text-hills-text">{row.title}</p>
            {row.contentMarkdown ? (
              <p className="line-clamp-1 max-w-md text-xs text-hills-muted">
                {row.contentMarkdown}
              </p>
            ) : null}
          </div>
        </div>
      ),
    },
    {
      key: 'version',
      header: 'Version',
      align: 'right',
      sortValue: (row) => row.version ?? 0,
      render: (row) => (
        <span className="tabular-nums text-xs font-medium text-hills-secondary">
          {row.version !== null ? `v${row.version}` : 'Default'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (row) => (row.isCustomized ? 1 : 0),
      render: (row) => (
        <StatusBadge
          label={row.isCustomized ? 'Customized & Live' : 'Default Copy'}
          tone={row.isCustomized ? 'green' : 'neutral'}
        />
      ),
    },
    {
      key: 'updated',
      header: 'Last Updated',
      sortValue: (row) => (row.updatedAt ? new Date(row.updatedAt).getTime() : null),
      render: (row) => (
        <span className="text-xs text-hills-muted whitespace-nowrap">
          {row.updatedAt ? formatIstDateTime(row.updatedAt) : 'Not customized yet'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) =>
        canEditPolicy ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openEditor(row);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit Policy
          </button>
        ) : (
          <span className="text-xs text-hills-muted">View only</span>
        ),
    },
  ];

  const editingDoc = editingKey ? docs.find((d) => d.key === editingKey) : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Terms, Rules &amp; Help FAQs
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Manage legal policies and Customer Help Center FAQs — synced live to your Storefront and
            Mobile App
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSection('POLICIES')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              section === 'POLICIES'
                ? 'bg-hills-green text-white'
                : 'border border-hills-border bg-white text-hills-secondary hover:bg-hills-subtle'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Legal Policies ({POLICY_TABS.length})
          </button>
          <button
            type="button"
            onClick={() => setSection('FAQS')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              section === 'FAQS'
                ? 'bg-hills-green text-white'
                : 'border border-hills-border bg-white text-hills-secondary hover:bg-hills-subtle'
            }`}
          >
            <HelpCircle className="h-3.5 w-3.5" />
            Help Center FAQs{faqCount !== null ? ` (${faqCount})` : ''}
          </button>
        </div>
      </div>

      {section === 'FAQS' ? (
        <FaqManagerPanel
          idPrefix="policies-faq"
          defaultCategory="Daily Milk"
          onCountChange={setFaqCount}
        />
      ) : (
        <div className="space-y-5">
          {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadDocs()} /> : null}

          {loading ? (
            <TableSkeleton rows={4} cols={5} />
          ) : (
            <DataTable
              columns={policyColumns}
              rows={policyRows}
              rowKey={(row) => row.key}
              onRowClick={canEditPolicy ? openEditor : undefined}
            />
          )}
        </div>
      )}

      <SlideOverDrawer
        open={Boolean(editingKey)}
        onClose={() => setEditingKey(null)}
        title={title ? `Edit Policy — ${title}` : 'Edit Legal Policy'}
        subtitle={
          editingDoc
            ? `Version ${editingDoc.version} · Last updated ${formatIstDateTime(editingDoc.updatedAt)}`
            : 'Not customized yet — storefront shows default copy until saved'
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label
              htmlFor="pol-title"
              className="block text-xs font-medium text-hills-secondary"
            >
              Document Title
            </label>
            <input
              id="pol-title"
              name="policyTitle"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="pol-body"
              className="block text-xs font-medium text-hills-secondary"
            >
              Policy Text (shown to customers on Website &amp; Mobile App)
            </label>
            <textarea
              id="pol-body"
              name="policyContent"
              rows={14}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border bg-white p-3 text-sm leading-relaxed"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-hills-green px-5 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Publishing...' : 'Save & Publish Policy'}
            </button>
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
