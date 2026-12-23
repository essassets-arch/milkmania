'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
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
import { storeApi, type FaqItemPublic } from '@/lib/store-api';
import { useStore } from '@/components/StoreContext';
import { StoreShell } from '@/components/StoreChrome';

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
  const { user, openAuthModal } = useStore();

  const [loading, setLoading] = useState(true);
  const [policies, setPolicies] = useState<
    Array<{ id: string; key: string; title: string; contentMarkdown: string }>
  >([]);
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [faqs, setFaqs] = useState<FaqItemPublic[]>([]);
  const [faqQuery, setFaqQuery] = useState('');
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);
  const faqHoverTimerRef = useRef<number | null>(null);

  const clearFaqHoverTimer = () => {
    if (faqHoverTimerRef.current !== null) {
      window.clearTimeout(faqHoverTimerRef.current);
      faqHoverTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearFaqHoverTimer();
  }, []);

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
      const [polRes, faqRes] = await Promise.all([
        storeApi.getPublicPolicies().catch(() => ({ items: [] })),
        storeApi.getPublicFaqs().catch(() => ({ items: [] })),
      ]);
      setPolicies(polRes.items);
      setFaqs(faqRes.items);
      if (user) {
        const tRes = await storeApi.getMyTickets().catch(() => ({ items: [] }));
        setTickets(tRes.items);
      } else {
        setTickets([]);
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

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
      setTicketSuccess('Support ticket submitted! Our care team will respond shortly.');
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
    <StoreShell mainClassName="mx-auto w-full max-w-[1380px] flex-1 px-4 py-6 sm:px-6 sm:py-8 space-y-7 sm:space-y-9">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-hills-text sm:text-3xl">
            Help Desk, Monthly Bills &amp; Rules
          </h1>
          <p className="mt-1 text-xs text-hills-secondary sm:text-sm">
            Download itemized monthly milk statements, message our farm care desk, or browse common
            answers.
          </p>
        </div>
        {user ? (
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-hills-border bg-white px-4 py-2 text-xs font-bold text-hills-text shadow-soft hover:bg-hills-subtle disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-hills-green ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        ) : null}
      </div>

      {/* Highlighted Monthly Milk Statement PDF Card */}
      <section className="rounded-4xl bg-gradient-to-br from-hills-forest via-emerald-950 to-hills-brown p-6 text-white shadow-elevated sm:p-7 space-y-3">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
              Itemized Billing
            </p>
            <h2 className="font-display text-xl font-bold sm:text-2xl">
              Download Monthly Milk Statement (PDF)
            </h2>
            <p className="text-xs text-emerald-100/85">
              Shows every delivered day, paused vacation leave, total litres, and closing balance.
            </p>
          </div>
          <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              aria-label="Select billing month"
              className="w-full rounded-2xl border border-white/25 bg-white/15 px-3.5 py-2.5 text-sm font-semibold text-white backdrop-blur-sm focus:border-amber-300 focus:outline-none [color-scheme:dark] sm:w-auto"
            />
            {user ? (
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={() => void handleDownloadPdf()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-hills-brown shadow-soft transition hover:bg-amber-300 disabled:opacity-60 sm:w-auto sm:text-sm"
              >
                <Download className="h-4 w-4" />
                {downloadingPdf ? 'Preparing PDF...' : 'Download PDF'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal({ step: 'PHONE' })}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-hills-brown shadow-soft transition hover:bg-amber-300 sm:w-auto sm:text-sm"
              >
                Sign In to Download
              </button>
            )}
          </div>
        </div>
        {pdfError ? (
          <div className="rounded-2xl border border-red-300/40 bg-red-950/60 px-4 py-2.5 text-xs font-semibold text-red-100">
            {pdfError}
          </div>
        ) : null}
      </section>

      {/* Support Tickets Two-Column Area */}
      <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <form
          onSubmit={handleRaiseTicket}
          className="rounded-3xl border border-hills-border bg-white p-5 shadow-soft sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-hills-green-soft text-hills-green">
              <LifeBuoy className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-hills-text">
                Raise a Support Ticket
              </h2>
              <p className="text-[11px] text-hills-muted">
                Direct farm care desk — fast help on delivery, quality, or billing
              </p>
            </div>
          </div>

          {ticketSuccess ? (
            <div className="rounded-2xl border border-emerald-200 bg-hills-green-soft px-3.5 py-2.5 text-xs font-bold text-hills-forest">
              {ticketSuccess}
            </div>
          ) : null}
          {ticketError ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-hills-danger">
              {ticketError}
            </div>
          ) : null}

          {!user ? (
            <div className="rounded-2xl border border-hills-border bg-hills-canvas/60 p-4 space-y-3">
              <p className="text-xs leading-relaxed text-hills-secondary">
                Sign in with your mobile number right here to report a delivery concern, request a
                replacement, or read replies from our care team.
              </p>
              <button
                type="button"
                onClick={() => openAuthModal({ step: 'PHONE' })}
                className="rounded-2xl bg-hills-green px-5 py-2.5 text-xs font-bold text-white shadow-soft hover:bg-hills-green-hover"
              >
                Sign In with Mobile OTP
              </button>
            </div>
          ) : (
            <>
              <div>
                <label htmlFor="ticket-cat" className="block text-xs font-bold text-hills-text">
                  Issue Category
                </label>
                <select
                  id="ticket-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="mt-1 w-full rounded-2xl border border-hills-border bg-hills-canvas/40 px-3.5 py-2.5 text-sm focus:border-hills-green focus:bg-white focus:outline-none"
                >
                  {TICKET_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ticket-sub" className="block text-xs font-bold text-hills-text">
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
                  placeholder="e.g. Leaked pouch / morning delivery timing"
                  className="mt-1 w-full rounded-2xl border border-hills-border bg-hills-canvas/40 px-3.5 py-2.5 text-sm focus:border-hills-green focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="ticket-desc" className="block text-xs font-bold text-hills-text">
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
                  placeholder="Tell us what happened so we can resolve it promptly..."
                  className="mt-1 w-full rounded-2xl border border-hills-border bg-hills-canvas/40 p-3.5 text-sm focus:border-hills-green focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-hills-green px-4 py-3 text-sm font-bold text-white shadow-soft hover:bg-hills-green-hover disabled:opacity-60"
              >
                <Send className="h-4 w-4" />
                {busy ? 'Submitting Ticket...' : 'Submit Support Ticket'}
              </button>
            </>
          )}
        </form>

        <div className="rounded-3xl border border-hills-border bg-white p-5 shadow-soft sm:p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-hills-text">
            Your Recent Tickets ({tickets.length})
          </h2>
          {!user ? (
            <p className="text-xs text-hills-muted">
              Sign in to view your submitted support tickets and replies.
            </p>
          ) : tickets.length === 0 ? (
            <div className="rounded-2xl border border-hills-border bg-hills-canvas/50 p-6 text-center text-xs text-hills-muted">
              No support tickets raised yet — we&apos;re always here if you need anything.
            </div>
          ) : (
            <div className="max-h-[460px] space-y-3 overflow-y-auto pr-1">
              {tickets.map((t) => {
                const canReply = t.status !== 'CLOSED' && t.status !== 'RESOLVED';
                return (
                  <div
                    key={t.id}
                    className="rounded-2xl border border-hills-border bg-hills-canvas/50 p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-extrabold text-hills-brown">{t.ticketNumber}</span>
                      <span className="rounded-full bg-hills-green-soft px-2.5 py-0.5 font-bold text-hills-forest">
                        {t.statusLabel}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-hills-text">{t.subject}</p>
                    <p className="text-xs leading-relaxed text-hills-secondary">{t.description}</p>
                    {t.messages.length > 0 ? (
                      <div className="space-y-1.5 pt-1">
                        {t.messages.map((m) => (
                          <p
                            key={m.id}
                            className="rounded-xl border border-emerald-100 bg-white px-3 py-2 text-xs text-hills-text"
                          >
                            <strong className="text-hills-green">{m.senderUser.fullName}:</strong>{' '}
                            {m.message}
                          </p>
                        ))}
                      </div>
                    ) : null}
                    {canReply ? (
                      <div className="flex items-center gap-2 pt-1">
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
                          className="flex-1 rounded-xl border border-hills-border bg-white px-3 py-2 text-xs focus:border-hills-green focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={replyingId === t.id || !(replyDrafts[t.id] ?? '').trim()}
                          onClick={() => void handleReplyTicket(t.id)}
                          className="inline-flex items-center gap-1 rounded-xl bg-hills-green px-3 py-2 text-xs font-bold text-white hover:bg-hills-green-hover disabled:opacity-50"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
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

      {/* Searchable Help Center / Accordion FAQs */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <HelpCircle className="h-5 w-5 text-hills-green" />
            <h2 className="font-display text-xl font-bold text-hills-text sm:text-2xl">
              Searchable Help Center &amp; FAQs
            </h2>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-hills-muted" />
            <input
              id="support-faq-search"
              name="faqSearch"
              type="search"
              value={faqQuery}
              onChange={(e) => setFaqQuery(e.target.value)}
              placeholder="Search FAQs (cutoff, prepaid, bills...)"
              className="w-full rounded-2xl border border-hills-border bg-white py-2.5 pl-10 pr-3 text-xs shadow-soft focus:border-hills-green focus:outline-none"
            />
          </div>
        </div>
        {filteredFaqs.length === 0 ? (
          <div className="rounded-3xl border border-hills-border bg-white p-8 text-center text-xs text-hills-muted shadow-soft">
            {faqs.length === 0
              ? 'Help articles will appear here once published.'
              : `No matching help articles found for "${faqQuery}".`}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {filteredFaqs.map((faq) => {
              const isOpen = openFaqId === faq.id;
              return (
                <div
                  key={faq.id}
                  onPointerEnter={(e) => {
                    if (e.pointerType !== 'mouse') return;
                    clearFaqHoverTimer();
                    faqHoverTimerRef.current = window.setTimeout(() => {
                      setOpenFaqId(faq.id);
                    }, 75);
                  }}
                  onPointerLeave={clearFaqHoverTimer}
                  className={`overflow-hidden rounded-2xl border shadow-soft transition-all duration-300 ease-out motion-reduce:transition-none ${
                    isOpen
                      ? 'border-[#056340]/40 border-l-[3.5px] border-l-[#056340] bg-[#FAF7F1]'
                      : 'border-hills-border bg-white hover:border-[#056340]/35'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => {
                      clearFaqHoverTimer();
                      setOpenFaqId(isOpen ? null : faq.id);
                    }}
                    className="flex w-full cursor-pointer items-start justify-between gap-3 px-5 py-4 text-left"
                  >
                    <div>
                      <span className="inline-block rounded-full bg-hills-green-soft px-2 py-0.5 text-[10px] font-extrabold text-hills-forest">
                        {faq.category}
                      </span>
                      <h3 className="mt-1 text-sm font-bold text-hills-text">{faq.question}</h3>
                    </div>
                    <ChevronDown
                      className={`mt-1 h-4 w-4 shrink-0 text-hills-muted transition-transform duration-300 ${
                        isOpen ? 'rotate-180 text-hills-green' : ''
                      }`}
                    />
                  </button>
                  <div
                    className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${
                      isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="border-t border-hills-border/70 px-5 pb-4 pt-3 text-xs leading-relaxed text-hills-secondary">
                        {faq.answer}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Dynamic Terms & Rules CMS */}
      <section className="space-y-4">
        <div className="flex items-center gap-2.5">
          <FileText className="h-5 w-5 text-hills-brown" />
          <h2 className="font-display text-xl font-bold text-hills-text sm:text-2xl">
            Terms, Conditions &amp; Delivery Rules
          </h2>
        </div>
        {policies.length === 0 ? (
          <div className="rounded-3xl border border-hills-border bg-white p-8 text-center text-xs text-hills-muted shadow-soft">
            Delivery rules and policies will appear here once published.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {policies.map((pol) => (
              <div
                key={pol.id}
                className="rounded-3xl border border-hills-border bg-white p-6 shadow-soft space-y-2.5"
              >
                <h3 className="font-display text-lg font-bold text-hills-text">{pol.title}</h3>
                <div className="space-y-1.5 text-sm leading-relaxed text-hills-secondary">
                  {pol.contentMarkdown
                    .split(/\r?\n/)
                    .map((l) => l.trim())
                    .filter((l) => l.length > 0)
                    .map((l, idx) =>
                      l.startsWith('#') ? (
                        <p key={idx} className="pt-2 font-bold text-hills-text">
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
    </StoreShell>
  );
}
