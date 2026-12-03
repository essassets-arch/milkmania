'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Download, FileText, HelpCircle, LifeBuoy, Search, Send } from 'lucide-react';
import { getTodayIst } from '@milkmania/shared';
import { storeApi, type FaqItemPublic, type StoreUser } from '@/lib/store-api';
import { MobileBottomNav, StoreHeader } from '@/components/StoreChrome';

export default function SupportAndPoliciesPage() {
  const [user, setUser] = useState<StoreUser | null>(null);
  const [policies, setPolicies] = useState<
    Array<{ id: string; key: string; title: string; contentMarkdown: string }>
  >([]);
  const [tickets, setTickets] = useState<
    Array<{
      id: string;
      ticketNumber: string;
      subject: string;
      description: string;
      statusLabel: string;
      messages: Array<{ id: string; message: string; senderUser: { fullName: string } }>;
    }>
  >([]);
  const [faqs, setFaqs] = useState<FaqItemPublic[]>([]);
  const [faqQuery, setFaqQuery] = useState('');
  const [month, setMonth] = useState(() => getTodayIst().slice(0, 7));
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = async () => {
    const [polRes, faqRes, meRes] = await Promise.all([
      storeApi.getPublicPolicies().catch(() => ({ items: [] })),
      storeApi.getPublicFaqs().catch(() => ({ items: [] })),
      storeApi.getMe().catch(() => null),
    ]);
    setPolicies(polRes.items);
    setFaqs(faqRes.items);
    if (meRes?.user?.role === 'CONSUMER') {
      setUser(meRes.user);
      const tRes = await storeApi.getMyTickets().catch(() => ({ items: [] }));
      setTickets(tRes.items);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleRaiseTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await storeApi.createTicket({
        subject: subject.trim(),
        description: description.trim(),
      });
      setSubject('');
      setDescription('');
      setNotice('Support ticket submitted! Our team will respond shortly.');
      await loadData();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not submit ticket.');
    } finally {
      setBusy(false);
    }
  };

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
        <div>
          <h1 className="text-xl font-bold text-hills-text sm:text-2xl">
            Help Desk, Monthly PDF Bills &amp; Rules
          </h1>
          <p className="mt-0.5 text-xs text-hills-secondary sm:text-sm">
            Download your monthly milk statement PDF, raise support tickets, or review delivery rules
          </p>
        </div>

      {/* Downloadable Monthly Milk Statement PDF */}
      <section className="rounded-2xl border border-hills-border bg-white p-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-bold text-hills-text">
            Download Monthly Milk Statement (PDF)
          </h2>
          <p className="text-xs text-hills-secondary">
            Includes delivered days, excluded leave days, total litres, and account balance
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-xl border border-hills-border px-3 py-2 text-sm"
          />
          {user ? (
            <a
              href={storeApi.getMonthlyInvoicePdfUrl(month)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2 text-sm font-semibold text-white hover:bg-hills-green-hover"
            >
              <Download className="h-4 w-4" />
              Download PDF
            </a>
          ) : (
            <Link
              href="/"
              className="rounded-xl border border-hills-border px-4 py-2 text-xs font-semibold text-hills-green"
            >
              Sign In to Download
            </Link>
          )}
        </div>
      </section>

      {/* Support Tickets */}
      <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <form
          onSubmit={handleRaiseTicket}
          className="rounded-2xl border border-hills-border bg-white p-5 space-y-3"
        >
          <div className="flex items-center gap-2">
            <LifeBuoy className="h-5 w-5 text-hills-green" />
            <h2 className="text-base font-bold text-hills-text">Raise a Support Ticket</h2>
          </div>
          {notice ? (
            <div className="rounded-xl bg-hills-green-soft px-3 py-2 text-xs font-semibold text-hills-green">
              {notice}
            </div>
          ) : null}
          {!user ? (
            <p className="text-xs text-hills-secondary">
              Please sign in with your mobile OTP on the storefront to submit or track support tickets.
            </p>
          ) : (
            <>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Subject (e.g. Leaked pouch / delivery timing)"
                className="w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
              <textarea
                required
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tell us what happened so we can help immediately..."
                className="w-full rounded-xl border border-hills-border p-3 text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
              >
                <Send className="h-4 w-4" />
                {busy ? 'Submitting...' : 'Submit Ticket'}
              </button>
            </>
          )}
        </form>

        <div className="rounded-2xl border border-hills-border bg-white p-5 space-y-3">
          <h2 className="text-base font-bold text-hills-text">
            Your Recent Tickets ({tickets.length})
          </h2>
          {tickets.length === 0 ? (
            <p className="text-xs text-hills-muted">No support tickets raised yet.</p>
          ) : (
            <div className="space-y-3">
              {tickets.map((t) => (
                <div key={t.id} className="rounded-xl border border-hills-border bg-hills-canvas/50 p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-hills-text">{t.ticketNumber}</span>
                    <span className="rounded-full bg-hills-green-soft px-2 py-0.5 font-semibold text-hills-green">
                      {t.statusLabel}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-hills-text">{t.subject}</p>
                  <p className="text-xs text-hills-secondary">{t.description}</p>
                  {t.messages.map((m) => (
                    <p key={m.id} className="rounded bg-white px-2 py-1 text-xs text-hills-green">
                      <strong>{m.senderUser.fullName}:</strong> {m.message}
                    </p>
                  ))}
                </div>
              ))}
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
        <div className="grid grid-cols-1 gap-3">
          {faqs
            .filter((f) => {
              const q = faqQuery.trim().toLowerCase();
              if (!q) return true;
              return (
                f.question.toLowerCase().includes(q) ||
                f.answer.toLowerCase().includes(q) ||
                f.category.toLowerCase().includes(q)
              );
            })
            .map((faq) => (
              <div
                key={faq.id}
                className="rounded-2xl border border-hills-border bg-white p-4 space-y-1.5"
              >
                <span className="inline-block rounded-full bg-hills-green-soft px-2 py-0.5 text-[10px] font-bold text-hills-green">
                  {faq.category}
                </span>
                <h3 className="text-sm font-bold text-hills-text">{faq.question}</h3>
                <p className="text-xs leading-relaxed text-hills-secondary">{faq.answer}</p>
              </div>
            ))}
        </div>
      </section>

      {/* Dynamic Terms & Rules CMS */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <FileText className="h-5 w-5 text-hills-brown" />
          <h2 className="text-lg font-bold text-hills-text">
            Terms, Conditions &amp; Delivery Rules
          </h2>
        </div>
        <div className="grid grid-cols-1 gap-4">
          {policies.map((pol) => (
            <div key={pol.id} className="rounded-2xl border border-hills-border bg-white p-5 space-y-2">
              <h3 className="text-base font-bold text-hills-text">{pol.title}</h3>
              <p className="whitespace-pre-line text-sm leading-relaxed text-hills-secondary">
                {pol.contentMarkdown}
              </p>
            </div>
          ))}
        </div>
      </section>
      </main>
      <MobileBottomNav />
    </div>
  );
}
