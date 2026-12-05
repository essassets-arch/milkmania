'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  HelpCircle,
  MapPin,
  MessageCircle,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import {
  computePrepaidPackMetrics,
  formatInrFromMinor,
  rupeesToPaise,
} from '@milkmania/shared';
import {
  v3AdminApi,
  type AdminPrepaidPackDto,
  type FaqAdminDto,
  type PincodeWaitlistDto,
  type ServiceablePincodeDto,
} from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { formatIstDateTime } from '@/lib/format';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { useToast } from '@/components/ui/ToastProvider';

function toWhatsAppDigits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length === 10 ? `91${digits}` : digits;
}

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

  // Create Prepaid pack form
  const [title, setTitle] = useState('30 Litre Monthly Saver Pack');
  const [subtitle, setSubtitle] = useState('Pre-book 30 Litres of fresh farm milk and save instantly');
  const [badgeText, setBadgeText] = useState('Most Popular');
  const [litres, setLitres] = useState('30');
  const [unitRs, setUnitRs] = useState('150');
  const [offerRs, setOfferRs] = useState('4200');
  const [validityDays, setValidityDays] = useState('45');

  // Edit Prepaid Pack drawer
  const [editingPack, setEditingPack] = useState<AdminPrepaidPackDto | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSubtitle, setEditSubtitle] = useState('');
  const [editBadgeText, setEditBadgeText] = useState('');
  const [editLitres, setEditLitres] = useState('30');
  const [editUnitRs, setEditUnitRs] = useState('150');
  const [editOfferRs, setEditOfferRs] = useState('4200');
  const [editValidityDays, setEditValidityDays] = useState('45');
  const [editSortOrder, setEditSortOrder] = useState('0');
  const [editActive, setEditActive] = useState(true);

  // Waitlist Leads drawer
  const [waitlistOpen, setWaitlistOpen] = useState(false);
  const [waitlistRows, setWaitlistRows] = useState<PincodeWaitlistDto[]>([]);
  const [loadingWaitlist, setLoadingWaitlist] = useState(false);

  // Confirm delete targets
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'PACK'; id: string; label: string }
    | { kind: 'PINCODE'; id: string; label: string }
    | { kind: 'FAQ'; id: string; label: string }
    | null
  >(null);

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
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not load prepaid packs and pincode settings.',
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
    let u = 0;
    let o = 0;
    try {
      u = Math.max(0, rupeesToPaise(unitRs.trim() || '0'));
      o = Math.max(0, rupeesToPaise(offerRs.trim() || '0'));
    } catch {
      // Keep zero on intermediate typing
    }
    return computePrepaidPackMetrics({ litresIncluded: l, unitPriceMinor: u, offerPriceMinor: o });
  }, [litres, unitRs, offerRs]);

  const editPreview = useMemo(() => {
    const l = Math.max(1, Number(editLitres) || 1);
    let u = 0;
    let o = 0;
    try {
      u = Math.max(0, rupeesToPaise(editUnitRs.trim() || '0'));
      o = Math.max(0, rupeesToPaise(editOfferRs.trim() || '0'));
    } catch {
      // Keep zero
    }
    return computePrepaidPackMetrics({ litresIncluded: l, unitPriceMinor: u, offerPriceMinor: o });
  }, [editLitres, editUnitRs, editOfferRs]);

  const openEditPack = (pack: AdminPrepaidPackDto) => {
    setEditingPack(pack);
    setEditTitle(pack.title);
    setEditSubtitle(pack.subtitle ?? '');
    setEditBadgeText(pack.badgeText ?? '');
    setEditLitres(String(pack.litresIncluded));
    setEditUnitRs((pack.unitPriceMinor / 100).toFixed(2).replace(/\.00$/, ''));
    setEditOfferRs((pack.offerPriceMinor / 100).toFixed(2).replace(/\.00$/, ''));
    setEditValidityDays(String(pack.validityDays));
    setEditSortOrder(String(pack.sortOrder));
    setEditActive(pack.isActive);
  };

  const openWaitlistDrawer = async () => {
    setWaitlistOpen(true);
    setLoadingWaitlist(true);
    try {
      const res = await v3AdminApi.listWaitlist();
      setWaitlistRows(res.items);
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiClientError ? err.userMessage : 'Could not load waitlist leads.',
      );
    } finally {
      setLoadingWaitlist(false);
    }
  };

  const handleCreatePack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    let unitPriceMinor: number;
    let offerPriceMinor: number;
    try {
      unitPriceMinor = rupeesToPaise(unitRs);
      offerPriceMinor = rupeesToPaise(offerRs);
    } catch {
      pushToast('error', 'Please enter valid rupee prices.');
      return;
    }
    setBusy(true);
    try {
      await v3AdminApi.createPrepaidPack({
        title: title.trim(),
        subtitle: subtitle.trim() || undefined,
        badgeText: badgeText.trim() || undefined,
        litresIncluded: Math.max(1, Number.parseInt(litres, 10) || 30),
        unitPriceMinor,
        offerPriceMinor,
        validityDays: Math.max(1, Number.parseInt(validityDays, 10) || 45),
      });
      pushToast('success', 'Prepaid Saver Pack created and live on Customer Storefront!');
      await loadAll();
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiClientError ? err.userMessage : 'Could not create pack.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEditPack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPack || busy) return;
    let unitPriceMinor: number;
    let offerPriceMinor: number;
    try {
      unitPriceMinor = rupeesToPaise(editUnitRs);
      offerPriceMinor = rupeesToPaise(editOfferRs);
    } catch {
      pushToast('error', 'Please enter valid rupee prices.');
      return;
    }
    setBusy(true);
    try {
      await v3AdminApi.updatePrepaidPack(editingPack.id, {
        title: editTitle.trim(),
        subtitle: editSubtitle.trim() || null,
        badgeText: editBadgeText.trim() || null,
        litresIncluded: Math.max(1, Number.parseInt(editLitres, 10) || 1),
        unitPriceMinor,
        offerPriceMinor,
        validityDays: Math.max(1, Number.parseInt(editValidityDays, 10) || 45),
        sortOrder: Math.max(0, Number.parseInt(editSortOrder, 10) || 0),
        isActive: editActive,
      });
      pushToast('success', `Updated "${editTitle.trim()}".`);
      setEditingPack(null);
      await loadAll();
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiClientError ? err.userMessage : 'Could not update prepaid pack.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePack = async (pack: AdminPrepaidPackDto) => {
    if (busy) return;
    setBusy(true);
    try {
      await v3AdminApi.updatePrepaidPack(pack.id, { isActive: !pack.isActive });
      pushToast('success', pack.isActive ? 'Pack paused.' : 'Pack published live.');
      await loadAll();
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiClientError ? err.userMessage : 'Could not update pack status.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || busy) return;
    setBusy(true);
    try {
      if (deleteTarget.kind === 'PACK') {
        await v3AdminApi.deletePrepaidPack(deleteTarget.id);
        pushToast('success', 'Prepaid pack removed.');
      } else if (deleteTarget.kind === 'PINCODE') {
        await v3AdminApi.deletePincode(deleteTarget.id);
        pushToast('success', `Removed pincode ${deleteTarget.label}.`);
      } else {
        await v3AdminApi.deleteFaq(deleteTarget.id);
        pushToast('success', 'FAQ deleted.');
      }
      setDeleteTarget(null);
      await loadAll();
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiClientError ? err.userMessage : 'Could not complete removal.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAddPincode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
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
      pushToast(
        'error',
        err instanceof ApiClientError ? err.userMessage : 'Could not save pincode.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAddFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await v3AdminApi.createFaq({ category: faqCat, question: faqQ, answer: faqA });
      setFaqQ('');
      setFaqA('');
      pushToast('success', 'FAQ published to Customer Help Center.');
      await loadAll();
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiClientError ? err.userMessage : 'Could not add FAQ.',
      );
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
            Launch and edit prepaid milk savings offers, manage serviceable pincodes and waitlist leads, and maintain FAQs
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
                  step="0.01"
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
                  step="0.01"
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

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openEditPack(pack)}
                      className="inline-flex items-center gap-1 rounded-xl border border-hills-border px-2.5 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleTogglePack(pack)}
                      className="rounded-xl border border-hills-border px-3 py-1.5 text-xs font-semibold hover:bg-hills-subtle"
                    >
                      {pack.isActive ? 'Turn Off' : 'Turn On'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setDeleteTarget({ kind: 'PACK', id: pack.id, label: pack.title })
                      }
                      className="rounded-xl border border-red-200 p-1.5 text-hills-danger hover:bg-red-50"
                      aria-label={`Delete ${pack.title}`}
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
              className="w-full rounded-xl bg-hills-green py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
            >
              Save Pincode
            </button>

            <div className="rounded-xl border border-hills-border bg-hills-canvas/60 p-3 space-y-2">
              <p className="text-xs text-hills-secondary">
                Waitlist requests from outside serviceable areas:{' '}
                <strong className="text-hills-text">{waitlistCount}</strong>
              </p>
              <button
                type="button"
                onClick={() => void openWaitlistDrawer()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-hills-green bg-white px-3 py-1.5 text-xs font-semibold text-hills-green hover:bg-hills-green-soft"
              >
                <Users className="h-3.5 w-3.5" />
                View Waitlist Leads ({waitlistCount})
              </button>
            </div>
          </form>

          <div className="lg:col-span-8 grid grid-cols-1 gap-2.5 sm:grid-cols-2 content-start">
            {pincodes.map((pc) => (
              <div
                key={pc.id}
                className="flex items-center justify-between gap-2 rounded-2xl border border-hills-border bg-white p-3.5"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-extrabold text-hills-text tabular-nums">{pc.pincode}</p>
                    {pc.zone ? (
                      <span
                        className="inline-flex items-center gap-1 rounded-full border border-hills-border bg-hills-canvas px-2 py-0.5 text-[10px] font-semibold text-hills-text"
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: pc.zone.color }}
                        />
                        {pc.zone.name}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-hills-secondary">
                    {pc.areaName ? `${pc.areaName}, ` : ''}
                    {pc.city}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    setDeleteTarget({ kind: 'PINCODE', id: pc.id, label: pc.pincode })
                  }
                  aria-label={`Remove pincode ${pc.pincode}`}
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
              className="w-full rounded-xl bg-hills-green py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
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
                  disabled={busy}
                  onClick={() =>
                    setDeleteTarget({ kind: 'FAQ', id: faq.id, label: faq.question })
                  }
                  aria-label="Delete FAQ"
                  className="rounded-lg border border-red-200 p-1.5 text-hills-danger hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Edit Prepaid Pack Drawer */}
      <SlideOverDrawer
        open={Boolean(editingPack)}
        onClose={() => setEditingPack(null)}
        title={editingPack ? `Edit — ${editingPack.title}` : 'Edit Prepaid Pack'}
        subtitle="Changes immediately update pricing and savings shown on the Customer Storefront"
      >
        <form onSubmit={handleSaveEditPack} className="space-y-4">
          <div>
            <label htmlFor="ep-title" className="block text-xs font-semibold text-hills-secondary">
              Offer Title *
            </label>
            <input
              id="ep-title"
              type="text"
              required
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ep-badge" className="block text-xs font-semibold text-hills-secondary">
                Badge Text
              </label>
              <input
                id="ep-badge"
                type="text"
                value={editBadgeText}
                onChange={(e) => setEditBadgeText(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="ep-validity" className="block text-xs font-semibold text-hills-secondary">
                Validity (Days)
              </label>
              <input
                id="ep-validity"
                type="number"
                min={1}
                value={editValidityDays}
                onChange={(e) => setEditValidityDays(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label htmlFor="ep-litres" className="block text-xs font-semibold text-hills-secondary">
                Litres *
              </label>
              <input
                id="ep-litres"
                type="number"
                min={1}
                required
                value={editLitres}
                onChange={(e) => setEditLitres(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="ep-unit" className="block text-xs font-semibold text-hills-secondary">
                ₹ / Litre *
              </label>
              <input
                id="ep-unit"
                type="number"
                min={1}
                step="0.01"
                required
                value={editUnitRs}
                onChange={(e) => setEditUnitRs(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="ep-offer" className="block text-xs font-semibold text-hills-secondary">
                Offer Price (₹) *
              </label>
              <input
                id="ep-offer"
                type="number"
                min={1}
                step="0.01"
                required
                value={editOfferRs}
                onChange={(e) => setEditOfferRs(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ep-sub" className="block text-xs font-semibold text-hills-secondary">
              Subtitle
            </label>
            <input
              id="ep-sub"
              type="text"
              value={editSubtitle}
              onChange={(e) => setEditSubtitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 items-center">
            <div>
              <label htmlFor="ep-sort" className="block text-xs font-semibold text-hills-secondary">
                Display Order
              </label>
              <input
                id="ep-sort"
                type="number"
                min={0}
                value={editSortOrder}
                onChange={(e) => setEditSortOrder(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <label className="mt-5 inline-flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={editActive}
                onChange={(e) => setEditActive(e.target.checked)}
                className="h-4 w-4 rounded border-hills-border text-hills-green"
              />
              Live on Customer Store
            </label>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-hills-green-soft p-3.5 text-xs space-y-1">
            <p className="font-bold text-hills-green">Updated Savings Preview</p>
            <p className="text-hills-text">
              Regular: <strong>{formatInrFromMinor(editPreview.regularPriceMinor)}</strong> →
              Offer: <strong>{formatInrFromMinor(editPreview.offerPriceMinor)}</strong>
            </p>
            <p className="font-extrabold text-emerald-800">
              Saves {formatInrFromMinor(editPreview.savingsMinor)} (
              {formatInrFromMinor(editPreview.effectiveUnitPriceMinor)}/L ·{' '}
              {editPreview.discountPercent}% OFF)
            </p>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-hills-green py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
          >
            {busy ? 'Saving...' : 'Save Pack Changes'}
          </button>
        </form>
      </SlideOverDrawer>

      {/* Waitlist Leads Drawer */}
      <SlideOverDrawer
        open={waitlistOpen}
        onClose={() => setWaitlistOpen(false)}
        title={`Pincode Waitlist Leads (${waitlistRows.length})`}
        subtitle="Customers who checked an unserviceable pincode and requested delivery expansion"
      >
        {loadingWaitlist ? (
          <div className="space-y-2">
            <div className="h-14 animate-pulse rounded-xl bg-hills-subtle" />
            <div className="h-14 animate-pulse rounded-xl bg-hills-subtle" />
          </div>
        ) : waitlistRows.length === 0 ? (
          <p className="py-8 text-center text-sm text-hills-muted">
            No waitlist requests yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {waitlistRows.map((w) => {
              const digits = toWhatsAppDigits(w.phone);
              const msg = `Hi ${w.fullName || 'there'}, thank you for your interest in Organic HILLS™ fresh farm milk for pincode ${w.pincode}! We're expanding our morning delivery route and will notify you as soon as your area opens.`;
              return (
                <div
                  key={w.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-hills-border bg-hills-canvas/50 p-3.5"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-hills-green-soft px-2 py-0.5 text-xs font-extrabold tabular-nums text-hills-green">
                        {w.pincode}
                      </span>
                      <p className="text-sm font-semibold text-hills-text">
                        {w.fullName || 'Interested Customer'}
                      </p>
                    </div>
                    <p className="mt-0.5 text-xs text-hills-secondary">
                      {w.phone} · {formatIstDateTime(w.createdAt)}
                    </p>
                  </div>
                  <a
                    href={`https://wa.me/${digits}?text=${encodeURIComponent(msg)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-hills-green hover:bg-emerald-100"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    WhatsApp
                  </a>
                </div>
              );
            })}
          </div>
        )}
      </SlideOverDrawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
        isSubmitting={busy}
        title={
          deleteTarget
            ? deleteTarget.kind === 'PACK'
              ? `Remove "${deleteTarget.label}"?`
              : deleteTarget.kind === 'PINCODE'
                ? `Remove Pincode ${deleteTarget.label}?`
                : 'Delete FAQ?'
            : ''
        }
        description={
          deleteTarget
            ? deleteTarget.kind === 'PACK'
              ? 'This prepaid pack will be hidden from the customer storefront while past customer purchases remain intact.'
              : deleteTarget.kind === 'PINCODE'
                ? 'New customers in this pincode will no longer see it as serviceable during availability checks.'
                : `Remove "${deleteTarget.label}" from the Customer Help Center?`
            : ''
        }
        confirmLabel="Remove"
        tone="danger"
      />
    </div>
  );
}
