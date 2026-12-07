'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { FileText, HelpCircle, Save } from 'lucide-react';
import { policiesApi, v3AdminApi, type PolicyDocumentDto } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { formatIstDateTime } from '@/lib/format';
import { FaqManagerPanel } from '@/components/cms/FaqManagerPanel';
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
  const [section, setSection] = useState<'POLICIES' | 'FAQS'>('POLICIES');
  const [docs, setDocs] = useState<PolicyDocumentDto[]>([]);
  const [faqCount, setFaqCount] = useState<number | null>(null);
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
    <div className="mx-auto max-w-5xl space-y-6">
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
        <div className="max-w-3xl space-y-5">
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
      )}
    </div>
  );
}
