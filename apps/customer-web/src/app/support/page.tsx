'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Download,
  FileText,
  HelpCircle,
  LifeBuoy,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
} from 'lucide-react';
import { getTodayIst } from '@milkmania/shared';
import { storeApi, type FaqItemPublic, type StoreUser } from '@/lib/store-api';
import { MobileBottomNav, StoreHeader } from '@/components/StoreChrome';

interface SupportTicketItem {
  id: string;
  ticketNumber: string;
  subject: string;
  description: string;
  status: string;
  statusLabel: string;
  createdAt: string;
  messages: Array<{ id: string; message: string; senderUser: { fullName: string } }>;
}

const TICKET_CATEGORIES = [
  { value: 'DELIVERY', label: 'Delivery Timing / Missed Delivery' },
  { value: 'QUALITY', label: 'Milk Quality / Pouch Leakage' },
  { value: 'BILLING', label: 'Billing, Wallet & Payments' },
  { value: 'GENERAL', label: 'General Question' },
];

export default function SupportAndPoliciesPage() {
  const [user, setUser] = useState<StoreUser | null>(null);
  const [staffSessionNotice, setStaffSessionNotice] = useState(false);
  const [loading, setLoading] = useState(true);
  const [policies, setPolicies] = useState<
    Array<{ id: string; key: string; title: string; contentMarkdown: string }>
  >([]);
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [faqs, setFaqs] = useState<FaqItemPublic[]>([]);
  const [faqQuery, setFaqQuery] = useState('');

  // Monthly PDF download state
  const [month, setMonth] = useState(() => getTodayIst().slice(0, 7));
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  // Create ticket state
  const [category, setCategory] = useState('DELIVERY');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [ticketSuccess, setTicketSuccess] = useState<string | null>(null);
  const [ticketError, setTicketError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submitLockRef = useRef(false);

  // Inline ticket reply state
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyingId, setReplyingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [polRes, faqRes, meRes] = await Promise.all([
        storeApi.getPublicPolicies().catch(() => ({ items: [] })),
        storeApi.getPublicFaqs().catch(() => ({ items: [] })),
        storeApi.getMe().catch(() => null),
      ]);
      setPolicies(polRes.items);
      setFaqs(faqRes.items);
      const rawUser = meRes?.user ?? null;
      const isConsumer = rawUser?.role === 'CONSUMER';
      setStaffSessionNotice(Boolean(rawUser && !isConsumer));
      if (isConsumer && rawUser) {
        setUser(rawUser);
        const tRes = await storeApi.getMyTickets().catch(() => ({ items: [] }));
        setTickets(tRes.items);
      } else {
        setUser(null);
        setTickets([]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    setPdfError(null);
    setDownloadingPdf(true);
    try {
      await storeApi.downloadMonthlyInvoicePdf(month);
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? err.message
          : 'Could not download your monthly bill PDF right now.',
      );
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleRaiseTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || busy) return;
    setTicketSuccess(null);
    setTicketError(null);

    const trimmedSubject = subject.trim();
    const trimmedDesc = description.trim();
    if (trimmedSubject.length < 3) {
      setTicketError('Please enter a short subject (at least 3 characters).');
      return;
    }
    if (trimmedDesc.length < 5) {
      setTicketError('Please describe your issue (at least 5 characters) so our team can help.');
      return;
    }

    submitLockRef.current = true;
    setBusy(true);
    try {
      await storeApi.createTicket({
        subject: trimmedSubject,
        description: trimmedDesc,
        category,
      });
      setSubject('');
      setDescription('');
      setTicketSuccess('Support ticket submitted! Our team will respond shortly.');
      await loadData();
    } catch (err) {
      setTicketError(
        err instanceof Error ? err.message : 'Could not submit your ticket right now.',
      );
    } finally {
      submitLockRef.current = false;
      setBusy(false);
    }
  };

  const handleReplyTicket = async (ticketId: string) => {
    const msg = (replyDrafts[ticketId] ?? '').trim();
    if (!msg || replyingId) return;
    setReplyingId(ticketId);
    setTicketError(null);
    try {
      await storeApi.replyToTicket(ticketId, msg);
      setReplyDrafts((prev) => ({ ...prev, [ticketId]: '' }));
      await loadData();
    } catch (err) {
      setTicketError(err instanceof Error ? err.message : 'Could not send reply.');
    } finally {
      setReplyingId(null);
    }
  };

  const filteredFaqs = faqs.filter((f) => {
    const q = faqQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      f.question.toLowerCase().includes(q) ||
      f.answer.toLowerCase().includes(q) ||
      f.category.toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-screen flex flex-col pb-20 md:pb-0">
      <StoreHeader
        user={user}
        onSignedOut={() => {
          setUser(null);
          setTickets([]);
        }}
      />
      <main className="mx-auto w-full max-w-4xl flex-1 px-3 py-5 sm:px-4 sm:py-8 space-y-6 sm:space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-hills-text sm:text-2xl">
              Help Desk, Monthly PDF Bills &amp; Rules
            </h1>
            <p className="mt-0.5 text-xs text-hills-secondary sm:text-sm">
              Download your monthly milk statement PDF, raise support tickets, or review delivery rules
            </p>
          </div>
          {user ? (
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-hills-green ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          ) : null}
        </div>

        {staffSessionNotice ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900">
            <span>
              You are currently signed in with a staff/admin account in this browser. Sign in with a customer phone number (or use an incognito window) to download personal bills or submit customer tickets.
            </span>
            <Link
              href="/?signIn=1"
              className="shrink-0 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              Sign In as Customer
            </Link>
          </div>
        ) : null}

        {/* Downloadable Monthly Milk Statement PDF */}
        <section className="rounded-2xl border border-hills-border bg-white p-5 space-y-3 shadow-sm">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-bold text-hills-text">
                Download Monthly Milk Statement (PDF)
              </h2>
              <p className="text-xs text-hills-secondary">
                Includes delivered days, excluded leave days, total litres, and account balance
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                aria-label="Select billing month"
                className="rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
              {user ? (
                <button
                  type="button"
                  disabled={downloadingPdf}
                  onClick={() => void handleDownloadPdf()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
                >
                  <Download className="h-4 w-4" />
                  {downloadingPdf ? 'Preparing PDF...' : 'Download PDF'}
                </button>
              ) : (
                <Link
                  href="/?signIn=1"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover sm:text-sm"
                >
                  Sign In to Download
                </Link>
              )}
            </div>
          </div>
          {pdfError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-hills-danger">
              {pdfError}
            </div>
          ) : null}
        </section>

        {/* Support Tickets */}
        <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <form
            onSubmit={handleRaiseTicket}
            className="rounded-2xl border border-hills-border bg-white p-5 space-y-3 shadow-sm"
          >
            <div className="flex items-center gap-2">
              <LifeBuoy className="h-5 w-5 text-hills-green" />
              <h2 className="text-base font-bold text-hills-text">Raise a Support Ticket</h2>
            </div>

            {ticketSuccess ? (
              <div className="rounded-xl border border-emerald-200 bg-hills-green-soft px-3 py-2 text-xs font-semibold text-hills-green">
                {ticketSuccess}
              </div>
            ) : null}
            {ticketError ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-hills-danger">
                {ticketError}
              </div>
            ) : null}

            {!user ? (
              <div className="space-y-3 pt-1">
                <p className="text-xs leading-relaxed text-hills-secondary">
                  Sign in with your mobile OTP to submit a support ticket, report a delivery issue, or track replies from our team.
                </p>
                <Link
                  href="/?signIn=1"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover"
                >
                  Sign In with Mobile OTP
                </Link>
              </div>
            ) : (
              <>
                <div>
                  <label htmlFor="ticket-cat" className="block text-xs font-semibold text-hills-text">
                    Issue Category
                  </label>
                  <select
                    id="ticket-cat"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm focus:border-hills-green focus:outline-none"
                  >
                    {TICKET_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="ticket-sub" className="block text-xs font-semibold text-hills-text">
                    Subject <span className="text-hills-danger">*</span>
                  </label>
                  <input
                    id="ticket-sub"
                    type="text"
                    required
                    minLength={3}
                    maxLength={140}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g. Leaked pouch / delivery timing"
                    className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm focus:border-hills-green focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="ticket-desc" className="block text-xs font-semibold text-hills-text">
                    Details <span className="text-hills-danger">*</span>
                  </label>
                  <textarea
                    id="ticket-desc"
                    required
                    minLength={5}
                    maxLength={2000}
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Tell us what happened so we can help immediately..."
                    className="mt-1 w-full rounded-xl border border-hills-border p-3 text-sm focus:border-hills-green focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
                >
                  <Send className="h-4 w-4" />
                  {busy ? 'Submitting...' : 'Submit Ticket'}
                </button>
              </>
            )}
          </form>

          <div className="rounded-2xl border border-hills-border bg-white p-5 space-y-3 shadow-sm">
            <h2 className="text-base font-bold text-hills-text">
              Your Recent Tickets ({tickets.length})
            </h2>
            {!user ? (
              <p className="text-xs text-hills-muted">
                Sign in to view your submitted support tickets and replies.
              </p>
            ) : tickets.length === 0 ? (
              <p className="text-xs text-hills-muted">No support tickets raised yet.</p>
            ) : (
              <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
                {tickets.map((t) => {
                  const canReply = t.status !== 'CLOSED' && t.status !== 'RESOLVED';
                  return (
                    <div
                      key={t.id}
                      className="rounded-xl border border-hills-border bg-hills-canvas/50 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-hills-text">{t.ticketNumber}</span>
                        <span className="rounded-full bg-hills-green-soft px-2.5 py-0.5 font-semibold text-hills-green">
                          {t.statusLabel}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-hills-text">{t.subject}</p>
                      <p className="text-xs text-hills-secondary">{t.description}</p>
                      {t.messages.length > 0 ? (
                        <div className="space-y-1.5 pt-1">
                          {t.messages.map((m) => (
                            <p
                              key={m.id}
                              className="rounded-lg border border-emerald-100 bg-white px-2.5 py-1.5 text-xs text-hills-text"
                            >
                              <strong className="text-hills-green">
                                {m.senderUser.fullName}:
                              </strong>{' '}
                              {m.message}
                            </p>
                          ))}
                        </div>
                      ) : null}
                      {canReply ? (
                        <div className="flex items-center gap-1.5 pt-1">
                          <input
                            type="text"
                            value={replyDrafts[t.id] ?? ''}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({
                                ...prev,
                                [t.id]: e.target.value,
                              }))
                            }
                            placeholder="Write a follow-up reply..."
                            className="flex-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs focus:border-hills-green focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={
                              replyingId === t.id ||
                              !(replyDrafts[t.id] ?? '').trim()
                            }
                            onClick={() => void handleReplyTicket(t.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-hills-green px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-50"
                          >
                            <MessageSquare className="h-3 w-3" />
                            Reply
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Searchable Help Center / FAQs */}
        <section className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <HelpCircle className="h-5 w-5 text-hills-green" />
              <h2 className="text-lg font-bold text-hills-text">Searchable Help Center &amp; FAQs</h2>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-hills-muted" />
              <input
                type="text"
                value={faqQuery}
                onChange={(e) => setFaqQuery(e.target.value)}
                placeholder="Search FAQs (cutoff, prepaid...)"
                className="w-full rounded-xl border border-hills-border bg-white py-2 pl-9 pr-3 text-xs"
              />
            </div>
          </div>
          {filteredFaqs.length === 0 ? (
            <div className="rounded-2xl border border-hills-border bg-white p-6 text-center text-xs text-hills-muted">
              No matching help articles found for &ldquo;{faqQuery}&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {filteredFaqs.map((faq) => (
                <div
                  key={faq.id}
                  className="rounded-2xl border border-hills-border bg-white p-4 space-y-1.5 shadow-sm"
                >
                  <span className="inline-block rounded-full bg-hills-green-soft px-2 py-0.5 text-[10px] font-bold text-hills-green">
                    {faq.category}
                  </span>
                  <h3 className="text-sm font-bold text-hills-text">{faq.question}</h3>
                  <p className="text-xs leading-relaxed text-hills-secondary">{faq.answer}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Dynamic Terms & Rules CMS */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-hills-brown" />
            <h2 className="text-lg font-bold text-hills-text">
              Terms, Conditions &amp; Delivery Rules
            </h2>
          </div>
          {policies.length === 0 ? (
            <div className="rounded-2xl border border-hills-border bg-white p-6 text-center text-xs text-hills-muted">
              Delivery rules and policies will appear here once published.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {policies.map((pol) => (
                <div
                  key={pol.id}
                  className="rounded-2xl border border-hills-border bg-white p-5 space-y-2 shadow-sm"
                >
                  <h3 className="text-base font-bold text-hills-text">{pol.title}</h3>
                  <div className="space-y-1.5 text-sm leading-relaxed text-hills-secondary">
                    {pol.contentMarkdown
                      .split(/\r?\n/)
                      .map((l) => l.trim())
                      .filter((l) => l.length > 0)
                      .map((l, idx) =>
                        l.startsWith('#') ? (
                          <p key={idx} className="pt-1 font-bold text-hills-text">
                            {l.replace(/^#+\s*/, '').replace(/\*\*/g, '')}
                          </p>
                        ) : l.startsWith('- ') || l.startsWith('* ') ? (
                          <p key={idx} className="pl-3">
                            • {l.slice(2).replace(/\*\*/g, '')}
                          </p>
                        ) : (
                          <p key={idx}>{l.replace(/\*\*/g, '')}</p>
                        ),
                      )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
      <MobileBottomNav />
    </div>
  );
}
