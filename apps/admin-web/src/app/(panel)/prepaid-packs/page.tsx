'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { HelpCircle, MapPin, Plus, Sparkles, Trash2, Wallet } from 'lucide-react';
import { computePrepaidPackMetrics, formatInrFromMinor } from '@milkmania/shared';
import {
  v3AdminApi,
  type AdminPrepaidPackDto,
  type FaqAdminDto,
  type ServiceablePincodeDto,
} from '@/lib/admin-api';
import { useToast } from '@/components/ui/ToastProvider';

export default function PrepaidPacksAndPincodesPage() {
  const { showToast } = useToast();
  const pushToast = useCallback(
    (tone: 'success' | 'error' | 'info', msg: string) => showToast(msg, tone),
    [showToast],
  );
  const [tab, setTab] = useState<'PACKS' | 'PINCODES' | 'FAQS'>('PACKS');
  const [packs, setPacks] = useState<AdminPrepaidPackDto[]>([]);
  const [pincodes, setPincodes] = useState<ServiceablePincodeDto[]>([]);
  const [waitlistCount, setWaitlistCount] = useState(0);
  const [faqs, setFaqs] = useState<FaqAdminDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Prepaid pack form
  const [title, setTitle] = useState('30 Litre Monthly Saver Pack');
  const [subtitle, setSubtitle] = useState('Pre-book 30 Litres of fresh farm milk and save instantly');
  const [badgeText, setBadgeText] = useState('Most Popular');
  const [litres, setLitres] = useState('30');
  const [unitRs, setUnitRs] = useState('150');
  const [offerRs, setOfferRs] = useState('4200');
  const [validityDays, setValidityDays] = useState('45');

  // Pincode form
  const [pinInput, setPinInput] = useState('');
  const [cityInput, setCityInput] = useState('Ahmedabad');
  const [areaInput, setAreaInput] = useState('');

  // FAQ form
  const [faqCat, setFaqCat] = useState('Prepaid Packs');
  const [faqQ, setFaqQ] = useState('');
  const [faqA, setFaqA] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, pinRes, faqRes] = await Promise.all([
        v3AdminApi.listPrepaidPacks(),
        v3AdminApi.listPincodes(),
        v3AdminApi.listFaqs(),
      ]);
      setPacks(pRes.items);
      setPincodes(pinRes.items);
      setWaitlistCount(pinRes.waitlistCount);
      setFaqs(faqRes.items);
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'Could not load prepaid packs and pincode settings.',
      );
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const preview = useMemo(() => {
    const l = Math.max(1, Number(litres) || 1);
    const u = Math.max(0, Math.round((Number(unitRs) || 0) * 100));
    const o = Math.max(0, Math.round((Number(offerRs) || 0) * 100));
    return computePrepaidPackMetrics({ litresIncluded: l, unitPriceMinor: u, offerPriceMinor: o });
  }, [litres, unitRs, offerRs]);

  const handleCreatePack = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await v3AdminApi.createPrepaidPack({
        title: title.trim(),
        subtitle: subtitle.trim() || undefined,
        badgeText: badgeText.trim() || undefined,
        litresIncluded: Math.max(1, Number(litres) || 30),
        unitPriceMinor: Math.round((Number(unitRs) || 150) * 100),
        offerPriceMinor: Math.round((Number(offerRs) || 4200) * 100),
        validityDays: Math.max(1, Number(validityDays) || 45),
      });
      pushToast('success', 'Prepaid Saver Pack created and live on Customer Storefront!');
      await loadAll();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not create pack.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddPincode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await v3AdminApi.upsertPincode({
        pincode: pinInput,
        city: cityInput,
        areaName: areaInput.trim() || undefined,
      });
      setPinInput('');
      setAreaInput('');
      pushToast('success', 'Serviceable pincode saved.');
      await loadAll();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not save pincode.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await v3AdminApi.createFaq({ category: faqCat, question: faqQ, answer: faqA });
      setFaqQ('');
      setFaqA('');
      pushToast('success', 'FAQ published to Customer Help Center.');
      await loadAll();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not add FAQ.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-hills-text sm:text-2xl">
            Prepaid Saver Packs, Pincodes &amp; Help FAQs
          </h1>
          <p className="text-xs text-hills-secondary sm:text-sm">
            Launch prepaid milk savings offers (e.g., 30L ₹4,500 → ₹4,200 · Save ₹300), manage
            serviceable pincodes, and edit customer FAQs
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(['PACKS', 'PINCODES', 'FAQS'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                tab === k
                  ? 'bg-hills-green text-white'
                  : 'border border-hills-border bg-white text-hills-secondary hover:bg-hills-subtle'
              }`}
            >
              {k === 'PACKS'
                ? `Prepaid Packs (${packs.length})`
                : k === 'PINCODES'
                  ? `Pincodes (${pincodes.length})`
                  : `FAQs (${faqs.length})`}
            </button>
          ))}
        </div>
      </div>

      {tab === 'PACKS' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Create Prepaid Offer Form with Live Savings Preview */}
          <form
            onSubmit={handleCreatePack}
            className="lg:col-span-5 rounded-2xl border border-hills-border bg-white p-5 space-y-3.5"
          >
            <div className="flex items-center gap-2">
              <Wallet className="h-5 w-5 text-hills-green" />
              <h2 className="text-base font-bold text-hills-text">Launch Prepaid Saver Offer</h2>
            </div>

            <div>
              <label className="block text-xs font-semibold text-hills-secondary">Offer Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-hills-secondary">Badge</label>
                <input
                  type="text"
                  value={badgeText}
                  onChange={(e) => setBadgeText(e.target.value)}
                  placeholder="Most Popular"
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-hills-secondary">
                  Validity (Days)
                </label>
                <input
                  type="number"
                  min={1}
                  value={validityDays}
                  onChange={(e) => setValidityDays(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-hills-secondary">Litres</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={litres}
                  onChange={(e) => setLitres(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-hills-secondary">₹ / Litre</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={unitRs}
                  onChange={(e) => setUnitRs(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-hills-secondary">
                  Offer Price (₹)
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={offerRs}
                  onChange={(e) => setOfferRs(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-hills-secondary">Subtitle</label>
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>

            {/* Live Economics Preview */}
            <div className="rounded-xl border border-emerald-200 bg-hills-green-soft p-3.5 text-xs space-y-1">
              <p className="flex items-center gap-1 font-bold text-hills-green">
                <Sparkles className="h-3.5 w-3.5" />
                Live Customer Savings Preview
              </p>
              <p className="text-hills-text">
                Regular Value: <strong>{formatInrFromMinor(preview.regularPriceMinor)}</strong> →
                Customer Pays: <strong>{formatInrFromMinor(preview.offerPriceMinor)}</strong>
              </p>
              <p className="font-extrabold text-emerald-800">
                Customer Saves {formatInrFromMinor(preview.savingsMinor)} (
                {formatInrFromMinor(preview.effectiveUnitPriceMinor)}/L effective ·{' '}
                {preview.discountPercent}% OFF)
              </p>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              {busy ? 'Creating...' : 'Publish Prepaid Saver Pack'}
            </button>
          </form>

          {/* Existing Prepaid Packs List */}
          <div className="lg:col-span-7 space-y-3">
            {loading ? (
              <div className="rounded-2xl border border-hills-border bg-white p-8 text-center text-sm text-hills-muted">
                Loading prepaid packs...
              </div>
            ) : packs.length === 0 ? (
              <div className="rounded-2xl border border-hills-border bg-white p-8 text-center text-sm text-hills-muted">
                No prepaid packs yet. Create your first 30L Saver Pack on the left!
              </div>
            ) : (
              packs.map((pack) => (
                <div
                  key={pack.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-hills-border bg-white p-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-hills-text">{pack.title}</h3>
                      {pack.badgeText ? (
                        <span className="rounded-full bg-hills-green-soft px-2 py-0.5 text-[10px] font-bold text-hills-green">
                          {pack.badgeText}
                        </span>
                      ) : null}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          pack.isActive
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-stone-200 text-stone-600'
                        }`}
                      >
                        {pack.isActive ? 'Live on Store' : 'Paused'}
                      </span>
                    </div>
                    <p className="text-xs text-hills-secondary">
                      <strong>{pack.litresIncluded}L</strong> · Regular{' '}
                      <span className="line-through">{pack.regularPriceFormatted}</span> → Offer{' '}
                      <strong className="text-hills-brown">{pack.offerPriceFormatted}</strong> ·{' '}
                      <span className="font-bold text-hills-green">
                        Save {pack.savingsFormatted} ({pack.effectiveUnitPriceFormatted}/L)
                      </span>
                    </p>
                    <p className="text-[11px] text-hills-muted">
                      Purchased {pack.purchaseCount} times · Valid {pack.validityDays} days
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await v3AdminApi.updatePrepaidPack(pack.id, { isActive: !pack.isActive });
                        pushToast('success', pack.isActive ? 'Pack paused.' : 'Pack published live.');
                        await loadAll();
                      }}
                      className="rounded-xl border border-hills-border px-3 py-1.5 text-xs font-semibold hover:bg-hills-subtle"
                    >
                      {pack.isActive ? 'Turn Off' : 'Turn On'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await v3AdminApi.deletePrepaidPack(pack.id);
                        pushToast('success', 'Prepaid pack removed.');
                        await loadAll();
                      }}
                      className="rounded-xl border border-red-200 p-1.5 text-hills-danger hover:bg-red-50"
                      aria-label="Delete pack"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}

      {tab === 'PINCODES' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleAddPincode}
            className="lg:col-span-4 rounded-2xl border border-hills-border bg-white p-5 space-y-3"
          >
            <div className="flex items-center gap-2">
              <MapPin className="h-5 w-5 text-hills-green" />
              <h2 className="text-base font-bold text-hills-text">Add Serviceable Pincode</h2>
            </div>
            <input
              type="text"
              required
              maxLength={6}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="6-digit Pincode (e.g. 380015)"
              className="w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              value={cityInput}
              onChange={(e) => setCityInput(e.target.value)}
              placeholder="City (e.g. Ahmedabad)"
              className="w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={areaInput}
              onChange={(e) => setAreaInput(e.target.value)}
              placeholder="Area / Locality (optional)"
              className="w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-hills-green py-2.5 text-sm font-semibold text-white"
            >
              Save Pincode
            </button>
            <p className="text-xs text-hills-muted">
              Waitlist requests collected from unserviceable areas: <strong>{waitlistCount}</strong>
            </p>
          </form>

          <div className="lg:col-span-8 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {pincodes.map((pc) => (
              <div
                key={pc.id}
                className="flex items-center justify-between rounded-2xl border border-hills-border bg-white p-3.5"
              >
                <div>
                  <p className="font-extrabold text-hills-text tabular-nums">{pc.pincode}</p>
                  <p className="text-xs text-hills-secondary">
                    {pc.areaName ? `${pc.areaName}, ` : ''}
                    {pc.city}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await v3AdminApi.deletePincode(pc.id);
                    pushToast('success', `Removed pincode ${pc.pincode}.`);
                    await loadAll();
                  }}
                  className="rounded-lg border border-red-200 p-1.5 text-hills-danger hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {tab === 'FAQS' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleAddFaq}
            className="lg:col-span-5 rounded-2xl border border-hills-border bg-white p-5 space-y-3"
          >
            <div className="flex items-center gap-2">
              <HelpCircle className="h-5 w-5 text-hills-green" />
              <h2 className="text-base font-bold text-hills-text">Add Help Center FAQ</h2>
            </div>
            <input
              type="text"
              value={faqCat}
              onChange={(e) => setFaqCat(e.target.value)}
              placeholder="Category (e.g. Prepaid Packs, Daily Milk)"
              className="w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              value={faqQ}
              onChange={(e) => setFaqQ(e.target.value)}
              placeholder="Question"
              className="w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
            <textarea
              required
              rows={3}
              value={faqA}
              onChange={(e) => setFaqA(e.target.value)}
              placeholder="Clear plain-language answer"
              className="w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-hills-green py-2.5 text-sm font-semibold text-white"
            >
              Publish FAQ
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {faqs.map((faq) => (
              <div
                key={faq.id}
                className="flex items-start justify-between gap-3 rounded-2xl border border-hills-border bg-white p-4"
              >
                <div className="space-y-1">
                  <span className="rounded-full bg-hills-green-soft px-2 py-0.5 text-[10px] font-bold text-hills-green">
                    {faq.category}
                  </span>
                  <p className="text-sm font-bold text-hills-text">{faq.question}</p>
                  <p className="text-xs text-hills-secondary">{faq.answer}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await v3AdminApi.deleteFaq(faq.id);
                    pushToast('success', 'FAQ deleted.');
                    await loadAll();
                  }}
                  className="rounded-lg border border-red-200 p-1.5 text-hills-danger hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
