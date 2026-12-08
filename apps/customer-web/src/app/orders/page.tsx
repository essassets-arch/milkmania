'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  Gift,
  MapPin,
  Package,
  Receipt,
  RefreshCw,
  RotateCcw,
  Star,
  Upload,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { formatInrFromMinor } from '@milkmania/shared';
import {
  storeApi,
  type CustomerBalanceSummary,
  type CustomerLedgerEntry,
  type CustomerOrder,
  type CustomerP2pPayment,
} from '@/lib/store-api';
import { useStore } from '@/components/StoreContext';
import { StoreShell } from '@/components/StoreChrome';

type TabKey = 'ORDERS' | 'PAYMENTS' | 'LEDGER';

const ORDER_STEPS: Array<{
  key: 'PLACED' | 'CONFIRMED' | 'OUT_FOR_DELIVERY' | 'DELIVERED';
  label: string;
}> = [
  { key: 'PLACED', label: 'Order Placed' },
  { key: 'CONFIRMED', label: 'Packing at Farm' },
  { key: 'OUT_FOR_DELIVERY', label: 'Out for Delivery' },
  { key: 'DELIVERED', label: 'Delivered' },
];

function getStepIndex(status: CustomerOrder['status']): number {
  if (status === 'PLACED') return 0;
  if (status === 'CONFIRMED') return 1;
  if (status === 'OUT_FOR_DELIVERY') return 2;
  if (status === 'DELIVERED') return 3;
  return -1;
}

function parseRupeesToMinor(raw: string): number | null {
  const cleaned = raw.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [wholeStr = '0', fracStr = ''] = cleaned.split('.');
  const whole = Number.parseInt(wholeStr, 10);
  const paise = Number.parseInt(fracStr.padEnd(2, '0'), 10);
  if (!Number.isFinite(whole) || !Number.isFinite(paise)) return null;
  const total = whole * 100 + paise;
  return total > 0 && total <= 100_000_000 ? total : null;
}

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Kolkata',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16);
  }
}

export default function OrdersAndWalletPage() {
  const {
    user,
    userLoading,
    catalog,
    setUser,
    refreshUser,
    openAuthModal,
    adjustCart,
    openCart,
  } = useStore();
  const userId = user?.id ?? null;

  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('ORDERS');

  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [reviewedOrderIds, setReviewedOrderIds] = useState<string[]>([]);
  const [payments, setPayments] = useState<CustomerP2pPayment[]>([]);
  const [ledger, setLedger] = useState<CustomerLedgerEntry[]>([]);
  const [balanceSummary, setBalanceSummary] = useState<CustomerBalanceSummary | null>(null);

  const [amountRupees, setAmountRupees] = useState('');
  const [referenceNote, setReferenceNote] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [voucherCodeInput, setVoucherCodeInput] = useState('');
  const [redeemingVoucher, setRedeemingVoucher] = useState(false);
  const [voucherMsg, setVoucherMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [viewingReceiptUrl, setViewingReceiptUrl] = useState<string | null>(null);
  const [viewingReceiptCaption, setViewingReceiptCaption] = useState<string>('');
  const [loadingReceiptId, setLoadingReceiptId] = useState<string | null>(null);
  const [downloadingInvoiceId, setDownloadingInvoiceId] = useState<string | null>(null);
  const [orderErr, setOrderErr] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [uploadErr, setUploadErr] = useState<string | null>(null);
  const uploadLockRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const closeReceiptModal = useCallback(() => {
    setViewingReceiptUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!viewingReceiptUrl) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeReceiptModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewingReceiptUrl, closeReceiptModal]);

  const lastAutoRefreshRef = useRef(0);

  const loadAll = useCallback(async () => {
    if (!userId) {
      setOrders([]);
      setReviewedOrderIds([]);
      setPayments([]);
      setLedger([]);
      setBalanceSummary(null);
      return;
    }
    setLoading(true);
    try {
      const [ordersRes, p2pRes, ledgerRes, reviewsRes] = await Promise.all([
        storeApi.getMyOrders(1, 25).catch(() => ({ items: [] })),
        storeApi.getMyP2pPayments(1, 25).catch(() => null),
        storeApi.getMyLedger(1, 30).catch(() => null),
        storeApi.getMyReviews().catch(() => null),
      ]);

      setOrders(ordersRes.items);
      if (reviewsRes) {
        setReviewedOrderIds(
          reviewsRes.items
            .map((r) => r.addonOrderId)
            .filter((id): id is string => Boolean(id)),
        );
      }
      const latestSummary = p2pRes?.balanceSummary ?? ledgerRes?.balanceSummary ?? null;
      if (p2pRes) {
        setPayments(p2pRes.items);
      }
      if (ledgerRes) {
        setLedger(ledgerRes.items);
      }
      if (latestSummary) {
        setBalanceSummary(latestSummary);
        setUser((prev) => {
          if (
            !prev?.customerProfile ||
            prev.customerProfile.balanceMinor === latestSummary.balanceMinor
          ) {
            return prev;
          }
          return {
            ...prev,
            customerProfile: {
              ...prev.customerProfile,
              balanceMinor: latestSummary.balanceMinor,
            },
          };
        });
      }
      lastAutoRefreshRef.current = Date.now();
    } finally {
      setLoading(false);
    }
  }, [userId, setUser]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Auto-refresh receipts & wallet balance when customer switches back to this tab
  useEffect(() => {
    if (!userId) return;
    const maybeReload = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (Date.now() - lastAutoRefreshRef.current < 5_000) return;
      void loadAll();
    };
    window.addEventListener('focus', maybeReload);
    document.addEventListener('visibilitychange', maybeReload);
    return () => {
      window.removeEventListener('focus', maybeReload);
      document.removeEventListener('visibilitychange', maybeReload);
    };
  }, [userId, loadAll]);

  useEffect(() => {
    return () => {
      if (receiptPreview) URL.revokeObjectURL(receiptPreview);
    };
  }, [receiptPreview]);

  const handleViewReceipt = async (p: CustomerP2pPayment) => {
    if (loadingReceiptId) return;
    setLoadingReceiptId(p.id);
    setUploadErr(null);
    try {
      const blob = await storeApi.getP2pScreenshotBlob(p.id);
      const objUrl = URL.createObjectURL(blob);
      setViewingReceiptUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return objUrl;
      });
      setViewingReceiptCaption(`${p.amountFormatted} · ${p.statusLabel}`);
    } catch (err) {
      setUploadErr(err instanceof Error ? err.message : 'Could not load receipt screenshot.');
    } finally {
      setLoadingReceiptId(null);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadErr(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setReceiptFile(null);
      if (receiptPreview) URL.revokeObjectURL(receiptPreview);
      setReceiptPreview(null);
      return;
    }
    if (!file.type.startsWith('image/')) {
      setUploadErr('Please choose a PNG, JPG, or WebP payment screenshot.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadErr('Screenshot must be 5 MB or smaller.');
      return;
    }
    if (receiptPreview) URL.revokeObjectURL(receiptPreview);
    setReceiptFile(file);
    setReceiptPreview(URL.createObjectURL(file));
  };

  const handleUploadPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadLockRef.current || uploading) return;
    setUploadErr(null);
    setUploadMsg(null);

    const amountMinor = parseRupeesToMinor(amountRupees);
    if (!amountMinor) {
      setUploadErr('Please enter a valid payment amount in Rupees (for example, 500 or 1250.50).');
      return;
    }
    if (!receiptFile) {
      setUploadErr('Please attach your UPI or bank transfer screenshot.');
      return;
    }

    uploadLockRef.current = true;
    setUploading(true);
    try {
      await storeApi.submitP2pPayment({
        amountMinor,
        referenceNote: referenceNote.trim() || undefined,
        screenshot: receiptFile,
      });
      setAmountRupees('');
      setReferenceNote('');
      setReceiptFile(null);
      if (receiptPreview) URL.revokeObjectURL(receiptPreview);
      setReceiptPreview(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setUploadMsg(
        'Payment screenshot submitted! Our accounts team will verify and credit your wallet shortly.',
      );
      await loadAll();
    } catch (err) {
      setUploadErr(
        err instanceof Error
          ? err.message
          : 'Could not upload your payment screenshot right now.',
      );
    } finally {
      uploadLockRef.current = false;
      setUploading(false);
    }
  };

  const handleReorder = (order: CustomerOrder) => {
    const activeById = new Map((catalog?.products ?? []).map((p) => [p.id, p]));
    let added = 0;
    for (const item of order.items) {
      const liveProd = activeById.get(item.addonProductId);
      if (liveProd && liveProd.stockQty > 0) {
        adjustCart(liveProd.id, item.quantity, liveProd.minOrderQty);
        added += 1;
      }
    }
    if (added > 0) {
      openCart();
    } else {
      setOrderErr('Items from this past order are currently out of stock.');
    }
  };

  const currentBalanceMinor =
    balanceSummary?.balanceMinor ?? user?.customerProfile?.balanceMinor ?? 0;

  return (
    <StoreShell mainClassName="mx-auto w-full max-w-5xl flex-1 px-3 py-5 sm:px-4 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-hills-cream px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-hills-brown">
            Personal Account Hub
          </span>
          <h1 className="mt-2 font-display text-2xl font-bold text-hills-text sm:text-3xl">
            My Orders &amp; Wallet
          </h1>
          <p className="mt-1 text-xs text-hills-secondary sm:text-sm">
            Track farm orders, download GST invoices, redeem vouchers, and review your billing
            passbook.
          </p>
        </div>
        {user ? (
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-hills-border bg-white px-4 py-2 text-xs font-bold text-hills-text shadow-soft transition hover:bg-hills-subtle disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-hills-green ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        ) : null}
      </div>

      {userLoading || (user && loading && orders.length === 0 && payments.length === 0) ? (
        <div className="space-y-4">
          <div className="h-32 animate-pulse rounded-4xl bg-hills-subtle" />
          <div className="h-52 animate-pulse rounded-4xl bg-hills-subtle" />
        </div>
      ) : !user ? (
        <section className="rounded-4xl border border-hills-border bg-white p-8 text-center shadow-soft sm:p-12 space-y-5">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-hills-green-soft text-hills-green">
            <Package className="h-8 w-8" />
          </div>
          <div className="mx-auto max-w-md space-y-2">
            <h2 className="font-display text-2xl font-bold text-hills-text">
              Sign in to view your orders &amp; wallet
            </h2>
            <p className="text-sm leading-relaxed text-hills-secondary">
              Verify your mobile number right here to track live deliveries, download GST invoices,
              redeem vouchers, and manage your milk wallet.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => openAuthModal({ step: 'PHONE' })}
              className="rounded-2xl bg-hills-green px-6 py-3 text-sm font-bold text-white shadow-soft transition hover:bg-hills-green-hover"
            >
              Sign In with Mobile OTP
            </button>
            <Link
              href="/"
              className="rounded-2xl border border-hills-border bg-hills-canvas px-6 py-3 text-sm font-bold text-hills-brown transition hover:bg-hills-subtle"
            >
              Browse Farm Store
            </Link>
          </div>
        </section>
      ) : (
        <>
          {/* Rich Forest Wallet Balance Card */}
          <section className="relative overflow-hidden rounded-4xl bg-gradient-to-br from-hills-forest via-emerald-950 to-hills-brown p-6 text-white shadow-elevated sm:p-8">
            <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-200">
                  <Wallet className="h-3.5 w-3.5" />
                  <span>
                    {currentBalanceMinor > 0
                      ? 'Available Advance Credit'
                      : currentBalanceMinor < 0
                        ? 'Current Balance Due'
                        : 'Account Settled'}
                  </span>
                </div>
                <p className="font-display text-4xl font-bold tabular-nums">
                  {formatInrFromMinor(Math.abs(currentBalanceMinor))}
                </p>
                <p className="text-xs text-emerald-100/85">
                  {user.fullName} · {user.phone}
                  {user.customerProfile?.pincode ? ` · Pincode ${user.customerProfile.pincode}` : ''}
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('PAYMENTS')}
                  className="inline-flex items-center gap-2 rounded-2xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-hills-brown shadow-soft transition hover:bg-amber-300 sm:text-sm"
                >
                  <Upload className="h-4 w-4" />
                  Upload UPI Receipt
                </button>
                <Link
                  href="/milk-plan"
                  className="inline-flex items-center gap-2 rounded-2xl border border-white/25 bg-white/10 px-5 py-2.5 text-xs font-bold text-white backdrop-blur-sm transition hover:bg-white/20 sm:text-sm"
                >
                  Daily Milk Calendar
                </Link>
              </div>
            </div>
          </section>

          {/* Complete Delivery Profile Banner (shown when address or name is still missing) */}
          {user.fullName === 'Organic HILLS Customer' ||
          !user.customerProfile?.addressLine?.trim() ||
          !user.customerProfile?.pincode ? (
            <section className="flex flex-col items-start justify-between gap-3 rounded-3xl border border-emerald-200 bg-hills-green-soft/75 p-4 shadow-soft sm:flex-row sm:items-center sm:px-5">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-white text-hills-green shadow-sm">
                  <MapPin className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-bold text-hills-forest">
                    Complete Your Delivery Address &amp; Location
                  </p>
                  <p className="mt-0.5 text-xs text-hills-secondary">
                    Add your full name, doorstep address, and pincode/GPS pin so our nearest
                    morning delivery partner is assigned to your home.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openAuthModal({ step: 'PROFILE' })}
                className="shrink-0 rounded-2xl bg-hills-green px-4 py-2 text-xs font-bold text-white shadow-soft transition hover:bg-hills-green-hover"
              >
                Set Delivery Details
              </button>
            </section>
          ) : null}

          {/* Redeem Customer Voucher Card */}
          <section className="rounded-3xl border border-amber-200 bg-hills-gold-soft/80 p-5 shadow-soft space-y-2.5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="inline-flex items-center gap-2 font-display text-base font-bold text-hills-text">
                  <Gift className="h-4 w-4 text-hills-accent" />
                  Have a Bill Voucher Code?
                </p>
                <p className="mt-0.5 text-xs text-hills-secondary">
                  Apply your Organic HILLS™ flat ₹ voucher code directly to your milk billing wallet.
                </p>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const trimmed = voucherCodeInput.trim().toUpperCase();
                  if (!trimmed || redeemingVoucher) return;
                  setRedeemingVoucher(true);
                  setVoucherMsg(null);
                  try {
                    const res = await storeApi.redeemVoucherToWallet(trimmed);
                    setVoucherMsg({ type: 'ok', text: res.message });
                    setVoucherCodeInput('');
                    await Promise.all([loadAll(), refreshUser()]);
                  } catch (err) {
                    setVoucherMsg({
                      type: 'err',
                      text:
                        err instanceof Error
                          ? err.message
                          : 'Could not redeem voucher code right now.',
                    });
                  } finally {
                    setRedeemingVoucher(false);
                  }
                }}
                className="flex w-full gap-2 sm:w-auto"
              >
                <input
                  type="text"
                  value={voucherCodeInput}
                  onChange={(e) => setVoucherCodeInput(e.target.value.toUpperCase())}
                  placeholder="e.g. OH-VCH-8K4P2M"
                  className="flex-1 rounded-2xl border border-hills-border bg-white px-3.5 py-2 text-xs font-bold uppercase tracking-wider sm:w-52 focus:border-hills-green focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={redeemingVoucher || !voucherCodeInput.trim()}
                  className="shrink-0 rounded-2xl bg-hills-green px-4 py-2 text-xs font-bold text-white shadow-soft hover:bg-hills-green-hover disabled:opacity-50"
                >
                  {redeemingVoucher ? 'Applying...' : 'Apply'}
                </button>
              </form>
            </div>
            {voucherMsg ? (
              <p
                className={`text-xs font-bold ${
                  voucherMsg.type === 'ok' ? 'text-hills-green' : 'text-hills-danger'
                }`}
              >
                {voucherMsg.text}
              </p>
            ) : null}
          </section>

          {/* Segmented Tabs */}
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'ORDERS', label: `My Orders (${orders.length})`, icon: Package },
                { id: 'PAYMENTS', label: `Payments & Receipts (${payments.length})`, icon: Receipt },
                { id: 'LEDGER', label: `Wallet Passbook (${ledger.length})`, icon: FileText },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold transition sm:text-sm ${
                    active
                      ? 'bg-hills-forest text-white shadow-soft'
                      : 'border border-hills-border bg-white text-hills-secondary hover:border-hills-green/40 hover:text-hills-text'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* TAB 1: ORDERS */}
          {activeTab === 'ORDERS' ? (
            orders.length === 0 ? (
              <div className="rounded-4xl border border-hills-border bg-white p-10 text-center shadow-soft space-y-3">
                <p className="font-display text-lg font-bold text-hills-text">
                  No farm store orders yet
                </p>
                <p className="text-xs text-hills-secondary">
                  Explore fresh A2 desi ghee, organic vegetables, and seasonal fruits on our
                  storefront.
                </p>
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-hills-green px-5 py-2.5 text-xs font-bold text-white hover:bg-hills-green-hover"
                >
                  Explore Farm Store
                </Link>
              </div>
            ) : (
              <div className="space-y-4">
                {orderErr ? (
                  <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-hills-danger">
                    {orderErr}
                  </div>
                ) : null}
                {orders.map((order) => {
                  const stepIdx = getStepIndex(order.status);
                  const isCancelled = order.status === 'CANCELLED';
                  const hasReviewedOrder = reviewedOrderIds.includes(order.id);
                  const firstProductId = order.items[0]?.addonProductId ?? '';
                  const reviewHref = firstProductId
                    ? `/reviews?orderId=${encodeURIComponent(order.id)}&productId=${encodeURIComponent(firstProductId)}&compose=1`
                    : `/reviews?orderId=${encodeURIComponent(order.id)}&compose=1`;
                  return (
                    <article
                      key={order.id}
                      className="rounded-3xl border border-hills-border bg-white p-5 shadow-soft sm:p-6 space-y-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-display text-lg font-bold text-hills-text">
                              Order #{order.orderNumber}
                            </h2>
                            <span
                              className={`rounded-full px-3 py-0.5 text-[11px] font-bold ${
                                isCancelled
                                  ? 'border border-red-200 bg-red-50 text-hills-danger'
                                  : order.status === 'DELIVERED'
                                    ? 'border border-emerald-200 bg-hills-green-soft text-hills-forest'
                                    : 'border border-amber-200 bg-amber-50 text-amber-800'
                              }`}
                            >
                              {order.statusLabel}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-hills-muted">
                            Placed {formatDateTime(order.createdAt)} · {order.paymentMethodLabel}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-lg font-black text-hills-brown tabular-nums">
                            {order.totalAmountFormatted}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleReorder(order)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-green/40 bg-hills-green-soft px-3 py-1.5 text-xs font-bold text-hills-forest transition hover:bg-hills-green hover:text-white"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Reorder
                          </button>
                          {!isCancelled ? (
                            hasReviewedOrder ? (
                              <Link
                                href="/reviews?tab=my"
                                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-hills-forest hover:bg-emerald-100"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5 text-hills-green" />
                                Reviewed
                              </Link>
                            ) : (
                              <Link
                                href={reviewHref}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 transition hover:bg-amber-100"
                              >
                                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                                Rate &amp; Review
                              </Link>
                            )
                          ) : null}
                          <button
                            type="button"
                            disabled={downloadingInvoiceId === order.id}
                            onClick={() => {
                              setOrderErr(null);
                              setDownloadingInvoiceId(order.id);
                              void storeApi
                                .downloadOrderInvoicePdf(order.id, order.orderNumber)
                                .catch((err) => {
                                  setOrderErr(
                                    err instanceof Error
                                      ? err.message
                                      : 'Could not download order invoice right now.',
                                  );
                                })
                                .finally(() => {
                                  setDownloadingInvoiceId(null);
                                });
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-hills-canvas px-3 py-1.5 text-xs font-bold text-hills-text hover:bg-hills-subtle disabled:opacity-50"
                          >
                            <Download className="h-3.5 w-3.5 text-hills-green" />
                            {downloadingInvoiceId === order.id ? 'Opening...' : 'Invoice PDF'}
                          </button>
                        </div>
                      </div>

                      {/* 4-Step Delivery Progress */}
                      {!isCancelled ? (
                        <div className="grid grid-cols-4 gap-2 pt-1">
                          {ORDER_STEPS.map((step, idx) => {
                            const done = idx <= stepIdx;
                            return (
                              <div key={step.key} className="space-y-1.5">
                                <div
                                  className={`h-2 rounded-full transition ${
                                    done ? 'bg-hills-green' : 'bg-hills-subtle'
                                  }`}
                                />
                                <p
                                  className={`text-[10px] font-bold sm:text-xs ${
                                    done ? 'text-hills-forest' : 'text-hills-muted'
                                  }`}
                                >
                                  {step.label}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      ) : null}

                      {/* Items Breakdown */}
                      <div className="divide-y divide-hills-border/70 rounded-2xl border border-hills-border/80 bg-hills-canvas/50 px-4">
                        {order.items.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between py-2.5 text-xs sm:text-sm"
                          >
                            <div>
                              <p className="font-bold text-hills-text">
                                {item.productNameSnapshot}
                              </p>
                              <p className="text-[11px] text-hills-muted">
                                {item.unitLabelSnapshot} × {item.quantity} ({item.unitPriceFormatted}{' '}
                                each)
                              </p>
                            </div>
                            <span className="font-extrabold text-hills-brown tabular-nums">
                              {item.lineTotalFormatted}
                            </span>
                          </div>
                        ))}
                      </div>

                      <p className="text-xs text-hills-secondary">
                        <strong className="text-hills-text">Deliver to:</strong>{' '}
                        {order.deliveryAddress}
                      </p>
                    </article>
                  );
                })}
              </div>
            )
          ) : null}

          {/* TAB 2: PAYMENTS & RECEIPTS */}
          {activeTab === 'PAYMENTS' ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <form
                onSubmit={handleUploadPayment}
                className="rounded-3xl border border-hills-border bg-white p-5 shadow-soft sm:p-6 space-y-4 lg:col-span-5"
              >
                <div>
                  <h2 className="font-display text-lg font-bold text-hills-text">
                    Upload Payment Receipt
                  </h2>
                  <p className="mt-0.5 text-xs text-hills-secondary">
                    Paid via UPI or bank transfer? Upload your screenshot to credit your milk wallet.
                  </p>
                </div>

                {uploadMsg ? (
                  <div className="rounded-2xl border border-emerald-200 bg-hills-green-soft px-3.5 py-2.5 text-xs font-bold text-hills-forest">
                    {uploadMsg}
                  </div>
                ) : null}
                {uploadErr ? (
                  <div className="rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-hills-danger">
                    {uploadErr}
                  </div>
                ) : null}

                <div>
                  <label htmlFor="p2p-amount" className="block text-xs font-bold text-hills-text">
                    Amount Paid (₹) <span className="text-hills-danger">*</span>
                  </label>
                  <input
                    id="p2p-amount"
                    type="text"
                    inputMode="decimal"
                    required
                    value={amountRupees}
                    onChange={(e) => setAmountRupees(e.target.value)}
                    placeholder="e.g. 1500"
                    className="mt-1 w-full rounded-2xl border border-hills-border bg-hills-canvas/40 px-3.5 py-2.5 text-sm font-semibold tabular-nums focus:border-hills-green focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="p2p-ref" className="block text-xs font-bold text-hills-text">
                    UPI / UTR Reference Note (optional)
                  </label>
                  <input
                    id="p2p-ref"
                    type="text"
                    maxLength={300}
                    value={referenceNote}
                    onChange={(e) => setReferenceNote(e.target.value)}
                    placeholder="e.g. GPay UTR 412345678901"
                    className="mt-1 w-full rounded-2xl border border-hills-border bg-hills-canvas/40 px-3.5 py-2.5 text-sm focus:border-hills-green focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="p2p-file" className="block text-xs font-bold text-hills-text">
                    Payment Screenshot (PNG/JPG/WebP, max 5 MB){' '}
                    <span className="text-hills-danger">*</span>
                  </label>
                  <input
                    ref={fileInputRef}
                    id="p2p-file"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleFileChange}
                    className="mt-1.5 block w-full text-xs text-hills-secondary file:mr-3 file:rounded-xl file:border-0 file:bg-hills-green-soft file:px-3.5 py-2 file:text-xs file:font-bold file:text-hills-forest hover:file:bg-emerald-100"
                  />
                  {receiptPreview ? (
                    <img
                      src={receiptPreview}
                      alt="Receipt preview"
                      className="mt-3 max-h-40 rounded-2xl border border-hills-border object-contain"
                    />
                  ) : null}
                </div>

                <button
                  type="submit"
                  disabled={uploading}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-hills-green py-3 text-sm font-bold text-white shadow-soft hover:bg-hills-green-hover disabled:opacity-60"
                >
                  <Upload className="h-4 w-4" />
                  {uploading ? 'Uploading Receipt...' : 'Submit Payment for Verification'}
                </button>
              </form>

              <div className="space-y-3 lg:col-span-7">
                <h2 className="font-display text-lg font-bold text-hills-text">
                  Submitted Receipts ({payments.length})
                </h2>
                {payments.length === 0 ? (
                  <div className="rounded-3xl border border-hills-border bg-white p-10 text-center text-xs text-hills-muted shadow-soft">
                    No payment screenshots submitted yet.
                  </div>
                ) : (
                  payments.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-hills-border bg-white p-4 shadow-soft"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-black text-hills-brown tabular-nums">
                            {p.amountFormatted}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              p.status === 'APPROVED'
                                ? 'bg-hills-green-soft text-hills-forest'
                                : p.status === 'REJECTED'
                                  ? 'bg-red-50 text-hills-danger'
                                  : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {p.status === 'APPROVED' ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : p.status === 'REJECTED' ? (
                              <XCircle className="h-3 w-3" />
                            ) : (
                              <Clock className="h-3 w-3" />
                            )}
                            {p.statusLabel}
                          </span>
                        </div>
                        {p.referenceNote ? (
                          <p className="text-xs text-hills-secondary">Ref: {p.referenceNote}</p>
                        ) : null}
                        {p.reviewReason ? (
                          <p
                            className={`text-xs ${
                              p.status === 'REJECTED' ? 'text-hills-danger' : 'text-hills-forest'
                            }`}
                          >
                            Note: {p.reviewReason}
                          </p>
                        ) : null}
                        {p.overrideReason ? (
                          <p className="text-xs font-semibold text-amber-900">
                            Update: {p.overrideReason}
                          </p>
                        ) : null}
                        <p className="text-[11px] text-hills-muted">
                          Submitted {formatDateTime(p.createdAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={loadingReceiptId === p.id}
                        onClick={() => void handleViewReceipt(p)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-hills-canvas px-3.5 py-2 text-xs font-bold text-hills-text hover:bg-hills-subtle disabled:opacity-50"
                      >
                        <Eye className="h-3.5 w-3.5 text-hills-green" />
                        {loadingReceiptId === p.id ? 'Loading...' : 'View Receipt'}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}

          {/* TAB 3: WALLET PASSBOOK */}
          {activeTab === 'LEDGER' ? (
            ledger.length === 0 ? (
              <div className="rounded-3xl border border-hills-border bg-white p-10 text-center text-sm text-hills-muted shadow-soft">
                No wallet transactions recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-hills-border rounded-3xl border border-hills-border bg-white shadow-soft overflow-hidden">
                {ledger.map((entry) => {
                  const isCredit = entry.direction === 'CREDIT';
                  return (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-3 px-5 py-4 transition hover:bg-hills-canvas/40"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
                            isCredit
                              ? 'bg-hills-green-soft text-hills-green'
                              : 'bg-hills-cream text-hills-brown'
                          }`}
                        >
                          {isCredit ? (
                            <ArrowDownLeft className="h-4 w-4" />
                          ) : (
                            <ArrowUpRight className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-hills-text">
                            {entry.description}
                          </p>
                          <p className="text-[11px] text-hills-muted">
                            {formatDateTime(entry.createdAt)}
                          </p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <p
                          className={`text-sm font-black tabular-nums ${
                            isCredit ? 'text-hills-green' : 'text-hills-brown'
                          }`}
                        >
                          {isCredit ? '+' : '−'}
                          {entry.amountFormatted}
                        </p>
                        <p className="text-[11px] text-hills-muted tabular-nums">
                          Bal: {entry.balanceAfterFormatted}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : null}
        </>
      )}

      {viewingReceiptUrl ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={closeReceiptModal}
        >
          <div
            className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-3xl bg-white p-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-3 py-2">
              <p className="text-xs font-bold text-hills-text">{viewingReceiptCaption}</p>
              <button
                type="button"
                aria-label="Close receipt preview"
                onClick={closeReceiptModal}
                className="rounded-xl p-1.5 text-hills-muted hover:bg-hills-subtle hover:text-hills-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={viewingReceiptUrl}
              alt="Payment receipt"
              className="max-h-[78vh] w-auto rounded-2xl object-contain"
            />
          </div>
        </div>
      ) : null}
    </StoreShell>
  );
}
