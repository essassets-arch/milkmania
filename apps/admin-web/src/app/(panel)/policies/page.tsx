'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { FileText, Save } from 'lucide-react';
import { policiesApi, type PolicyDocumentDto } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { formatIstDateTime } from '@/lib/format';
import { useToast } from '@/components/ui/ToastProvider';
import { ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

const POLICY_TABS = [
  { key: 'TERMS_AND_CONDITIONS', defaultTitle: 'Terms & Conditions' },
  { key: 'DELIVERY_RULES', defaultTitle: 'Daily Milk & Produce Delivery Rules' },
  { key: 'REFUND_POLICY', defaultTitle: 'Freshness & Replacement Policy' },
  { key: 'PRIVACY_POLICY', defaultTitle: 'Privacy Policy, Cookies & Permissions' },
];

export default function PoliciesPage() {
  const { showToast } = useToast();
  const [docs, setDocs] = useState<PolicyDocumentDto[]>([]);
  const [activeKey, setActiveKey] = useState(POLICY_TABS[0]!.key);
  const [title, setTitle] = useState(POLICY_TABS[0]!.defaultTitle);
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadDocs = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await policiesApi.list(signal);
      setDocs(res.items);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorMsg(err instanceof ApiClientError ? err.userMessage : 'Could not load policy documents.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const c = new AbortController();
    void loadDocs(c.signal);
    return () => c.abort();
  }, [loadDocs]);

  useEffect(() => {
    const found = docs.find((d) => d.key === activeKey);
    const fallback = POLICY_TABS.find((t) => t.key === activeKey);
    setTitle(found?.title ?? fallback?.defaultTitle ?? activeKey);
    setContent(found?.contentMarkdown ?? '');
  }, [activeKey, docs]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await policiesApi.save(activeKey, {
        title: title.trim(),
        contentMarkdown: content.trim(),
      });
      showToast('Policy saved and published to Website & Mobile App.');
      await loadDocs();
    } catch (err) {
      showToast(err instanceof ApiClientError ? err.userMessage : 'Could not save policy.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-hills-text">
          Terms, Conditions &amp; Rules Manager
        </h1>
        <p className="mt-0.5 text-sm text-hills-secondary">
          Edit your Terms &amp; Conditions, Delivery Rules, Refund Policy, and Privacy Policy — synced live to customers
        </p>
      </div>

      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadDocs()} /> : null}

      <div className="flex flex-wrap gap-2">
        {POLICY_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setActiveKey(t.key)}
            className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
              activeKey === t.key
                ? 'bg-hills-green text-white'
                : 'border border-hills-border bg-white text-hills-secondary hover:bg-hills-subtle'
            }`}
          >
            {t.defaultTitle}
          </button>
        ))}
      </div>

      {loading ? (
        <TableSkeleton rows={4} cols={2} />
      ) : (
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-hills-border bg-hills-surface p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-hills-text">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-hills-green" />
              <span>Editing: {title}</span>
            </div>
            {(() => {
              const current = docs.find((d) => d.key === activeKey);
              return current ? (
                <span className="text-xs font-normal text-hills-muted">
                  Version {current.version} · Updated {formatIstDateTime(current.updatedAt)}
                </span>
              ) : (
                <span className="text-xs font-normal text-hills-muted">
                  Not customized yet — storefront shows default copy until saved
                </span>
              );
            })()}
          </div>
          <div>
            <label htmlFor="pol-title" className="block text-xs font-medium text-hills-secondary">
              Document Title
            </label>
            <input
              id="pol-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="pol-body" className="block text-xs font-medium text-hills-secondary">
              Policy Text (shown to customers on Website &amp; Mobile App)
            </label>
            <textarea
              id="pol-body"
              rows={10}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border bg-white p-3 text-sm leading-relaxed"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-hills-green px-5 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Publishing...' : 'Save & Publish Policy'}
          </button>
        </form>
      )}
    </div>
  );
}
