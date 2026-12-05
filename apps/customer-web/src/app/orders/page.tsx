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
  Package,
  Receipt,
  RefreshCw,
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
  type StoreUser,
} from '@/lib/store-api';
import { MobileBottomNav, StoreHeader } from '@/components/StoreChrome';

type TabKey = 'ORDERS' | 'PAYMENTS' | 'LEDGER';

const ORDER_STEPS: Array<{
  key: 'PLACED' | 'CONFIRMED' | 'OUT_FOR_DELIVERY' | 'DELIVERED';
  label: string;
}> = [
  { key: 'PLACED', label: 'Order Placed' },
  { key: 'CONFIRMED', label: 'Confirmed' },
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
  const [user, setUser] = useState<StoreUser | null>(null);
  const [staffSessionNotice, setStaffSessionNotice] = useState(false);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>('ORDERS');

  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [payments, setPayments] = useState<CustomerP2pPayment[]>([]);
  const [ledger, setLedger] = useState<CustomerLedgerEntry[]>([]);
  const [balanceSummary, setBalanceSummary] = useState<CustomerBalanceSummary | null>(null);

  // Payment screenshot upload form state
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
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [uploadErr, setUploadErr] = useState<string | null>(null);
  const uploadLockRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const meRes = await storeApi.getMe().catch(() => null);
      const rawUser = meRes?.user ?? null;
      const isConsumer = rawUser?.role === 'CONSUMER';
      setStaffSessionNotice(Boolean(rawUser && !isConsumer));
      const activeUser = isConsumer ? rawUser : null;
      setUser(activeUser);

      if (!activeUser) {
        setOrders([]);
        setPayments([]);
        setLedger([]);
        setBalanceSummary(null);
        return;
      }

      const [ordersRes, p2pRes, ledgerRes] = await Promise.all([
        storeApi.getMyOrders(1, 25).catch(() => ({ items: [] })),
        storeApi.getMyP2pPayments(1, 25).catch(() => null),
        storeApi.getMyLedger(1, 30).catch(() => null),
      ]);

      setOrders(ordersRes.items);
      if (p2pRes) {
        setPayments(p2pRes.items);
        setBalanceSummary(p2pRes.balanceSummary);
      }
      if (ledgerRes) {
        setLedger(ledgerRes.items);
        if (!p2pRes) setBalanceSummary(ledgerRes.balanceSummary);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    return () => {
      if (receiptPreview) URL.revokeObjectURL(receiptPreview);
    };
  }, [receiptPreview]);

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

  const currentBalanceMinor =
    balanceSummary?.balanceMinor ?? user?.customerProfile?.balanceMinor ?? 0;

  return (
    <div className="min-h-screen flex flex-col pb-20 md:pb-0">
      <StoreHeader
        user={user}
        onSignedOut={() => {
          setUser(null);
          setOrders([]);
          setPayments([]);
          setLedger([]);
          setBalanceSummary(null);
        }}
      />

      <main className="mx-auto w-full max-w-4xl flex-1 px-3 py-5 sm:px-4 sm:py-8 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-hills-text sm:text-2xl">
              My Orders &amp; Wallet
            </h1>
            <p className="mt-0.5 text-xs text-hills-secondary sm:text-sm">
              Track your farm orders, download GST invoices, upload UPI payment screenshots, and review your wallet statement
            </p>
          </div>
          {user ? (
            <button
              type="button"
              onClick={() => void loadAll()}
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
              You are signed in with a staff/admin account in this browser. Sign in with a customer phone number (or open an incognito window) to view personal orders and wallet details.
            </span>
            <Link
              href="/?signIn=1"
              className="shrink-0 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              Go to Storefront
            </Link>
          </div>
        ) : null}

        {loading ? (
          <div className="space-y-3">
            <div className="h-24 animate-pulse rounded-2xl bg-hills-subtle" />
            <div className="h-44 animate-pulse rounded-2xl bg-hills-subtle" />
          </div>
        ) : !user ? (
          <section className="rounded-3xl border border-hills-border bg-white p-8 text-center shadow-sm space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-hills-green-soft text-hills-green">
              <Package className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-hills-text">
                Sign in to view your orders &amp; wallet
              </h2>
              <p className="mt-1 text-sm text-hills-secondary">
                Verify your mobile number with a quick OTP on the Farm Store to track orders, download invoices, and manage your milk wallet.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              <Link
                href="/?signIn=1"
                className="inline-flex items-center gap-2 rounded-xl bg-hills-green px-5 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover"
              >
                Sign In with Mobile OTP
              </Link>
              <Link
                href="/"
                className="inline-flex items-center gap-2 rounded-xl border border-hills-border bg-white px-5 py-2.5 text-sm font-semibold text-hills-text hover:bg-hills-subtle"
              >
                Browse Farm Store
              </Link>
            </div>
          </section>
        ) : (
          <>
            {/* Wallet Balance Summary Card */}
            <section className="rounded-3xl border border-emerald-200 bg-gradient-to-r from-hills-green to-emerald-800 p-5 text-white shadow-sm sm:p-6">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-100">
                    <Wallet className="h-4 w-4" />
                    <span>
                      {currentBalanceMinor > 0
                        ? 'Available Advance Credit'
                        : currentBalanceMinor < 0
                          ? 'Current Amount Due'
                          : 'Account Settled'}
                    </span>
                  </div>
                  <p className="mt-1 text-3xl font-black tabular-nums">
                    {formatInrFromMinor(Math.abs(currentBalanceMinor))}
                  </p>
                  <p className="mt-1 text-xs text-emerald-100/90">
                    {user.fullName} · {user.phone}
                    {user.customerProfile?.pincode
                      ? ` · Pincode ${user.customerProfile.pincode}`
                      : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('PAYMENTS')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-bold text-hills-green hover:bg-emerald-50"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Upload Payment Receipt
                  </button>
                  <Link
                    href="/milk-plan"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-4 py-2 text-xs font-semibold text-white hover:bg-white/25"
                  >
                    Daily Milk Plan
                  </Link>
                </div>
              </div>
            </section>

            {/* Redeem Customer Voucher to Billing Wallet */}
            <section className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 space-y-2.5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="inline-flex items-center gap-1.5 text-sm font-bold text-hills-text">
                    <Gift className="h-4 w-4 text-amber-700" />
                    Have a Bill Voucher Code?
                  </p>
                  <p className="text-xs text-hills-secondary">
                    Enter your Organic HILLS™ flat ₹ voucher code to apply the discount directly to your milk billing wallet.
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
                      await loadAll();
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
                    className="flex-1 rounded-xl border border-hills-border bg-white px-3 py-2 text-xs font-semibold uppercase sm:w-48"
                  />
                  <button
                    type="submit"
                    disabled={redeemingVoucher || !voucherCodeInput.trim()}
                    className="shrink-0 rounded-xl bg-hills-green px-4 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-50"
                  >
                    {redeemingVoucher ? 'Applying...' : 'Apply Voucher'}
                  </button>
                </form>
              </div>
              {voucherMsg ? (
                <p
                  className={`text-xs font-semibold ${
                    voucherMsg.type === 'ok' ? 'text-hills-green' : 'text-hills-danger'
                  }`}
                >
                  {voucherMsg.text}
                </p>
              ) : null}
            </section>

            {/* Section Tabs */}
            <div className="flex flex-wrap gap-2 border-b border-hills-border pb-3">
              {(
                [
                  { id: 'ORDERS', label: `My Orders (${orders.length})`, icon: Package },
                  { id: 'PAYMENTS', label: `Payments & Receipts (${payments.length})`, icon: Receipt },
                  { id: 'LEDGER', label: `Wallet Statement (${ledger.length})`, icon: FileText },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                      active
                        ? 'bg-hills-green text-white shadow-sm'
                        : 'border border-hills-border bg-white text-hills-secondary hover:bg-hills-subtle'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* TAB 1: MY ORDERS */}
            {activeTab === 'ORDERS' ? (
              orders.length === 0 ? (
                <div className="rounded-2xl border border-hills-border bg-white p-10 text-center space-y-3">
                  <p className="text-sm font-semibold text-hills-text">
                    You haven&apos;t placed any farm store orders yet.
                  </p>
                  <p className="text-xs text-hills-secondary">
                    Explore fresh A2 desi ghee, seasonal vegetables, and farm produce on the storefront.
                  </p>
                  <Link
                    href="/"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover"
                  >
                    Shop Farm Store
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  {orderErr ? (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-hills-danger">
                      {orderErr}
                    </div>
                  ) : null}
                  {orders.map((order) => {
                    const stepIdx = getStepIndex(order.status);
                    const isCancelled = order.status === 'CANCELLED';
                    return (
                      <article
                        key={order.id}
                        className="rounded-2xl border border-hills-border bg-white p-5 shadow-sm space-y-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="text-base font-bold text-hills-text">
                                Order #{order.orderNumber}
                              </h2>
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                  isCancelled
                                    ? 'bg-red-50 text-hills-danger border border-red-200'
                                    : order.status === 'DELIVERED'
                                      ? 'bg-hills-green-soft text-hills-green border border-emerald-200'
                                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                                }`}
                              >
                                {order.statusLabel}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-hills-muted">
                              Placed on {formatDateTime(order.createdAt)} · {order.paymentMethodLabel}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="text-lg font-extrabold text-hills-brown tabular-nums">
                              {order.totalAmountFormatted}
                            </span>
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
                              className="inline-flex items-center gap-1 rounded-xl border border-hills-border bg-hills-canvas px-3 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle disabled:opacity-50"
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
                                <div key={step.key} className="space-y-1">
                                  <div
                                    className={`h-1.5 rounded-full ${
                                      done ? 'bg-hills-green' : 'bg-hills-subtle'
                                    }`}
                                  />
                                  <p
                                    className={`text-[10px] font-semibold sm:text-xs ${
                                      done ? 'text-hills-green' : 'text-hills-muted'
                                    }`}
                                  >
                                    {step.label}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        ) : null}

                        {/* Order Items */}
                        <div className="divide-y divide-hills-border/70 rounded-xl border border-hills-border/80 bg-hills-canvas/40 px-3.5">
                          {order.items.map((item) => (
                            <div
                              key={item.id}
                              className="flex items-center justify-between py-2.5 text-xs sm:text-sm"
                            >
                              <div>
                                <p className="font-semibold text-hills-text">
                                  {item.productNameSnapshot}
                                </p>
                                <p className="text-[11px] text-hills-muted">
                                  {item.unitLabelSnapshot} × {item.quantity} ({item.unitPriceFormatted} each)
                                </p>
                              </div>
                              <span className="font-bold text-hills-text tabular-nums">
                                {item.lineTotalFormatted}
                              </span>
                            </div>
                          ))}
                        </div>

                        <p className="text-xs text-hills-secondary">
                          <strong>Deliver to:</strong> {order.deliveryAddress}
                        </p>
                      </article>
                    );
                  })}
                </div>
              )
            ) : null}

            {/* TAB 2: WALLET & P2P PAYMENT SCREENSHOTS */}
            {activeTab === 'PAYMENTS' ? (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <form
                  onSubmit={handleUploadPayment}
                  className="rounded-2xl border border-hills-border bg-white p-5 shadow-sm space-y-4 lg:col-span-5"
                >
                  <div>
                    <h2 className="text-base font-bold text-hills-text">
                      Upload Payment Screenshot
                    </h2>
                    <p className="mt-0.5 text-xs text-hills-secondary">
                      Paid via UPI or bank transfer? Upload your receipt here to credit your milk wallet.
                    </p>
                  </div>

                  {uploadMsg ? (
                    <div className="rounded-xl border border-emerald-200 bg-hills-green-soft px-3 py-2 text-xs font-semibold text-hills-green">
                      {uploadMsg}
                    </div>
                  ) : null}
                  {uploadErr ? (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-hills-danger">
                      {uploadErr}
                    </div>
                  ) : null}

                  <div>
                    <label htmlFor="p2p-amount" className="block text-xs font-semibold text-hills-text">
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
                      className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm tabular-nums focus:border-hills-green focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="p2p-ref" className="block text-xs font-semibold text-hills-text">
                      UPI / UTR Reference Note (optional)
                    </label>
                    <input
                      id="p2p-ref"
                      type="text"
                      maxLength={300}
                      value={referenceNote}
                      onChange={(e) => setReferenceNote(e.target.value)}
                      placeholder="e.g. GPay UTR 412345678901"
                      className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm focus:border-hills-green focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="p2p-file" className="block text-xs font-semibold text-hills-text">
                      Payment Screenshot (PNG/JPG/WebP, max 5 MB) <span className="text-hills-danger">*</span>
                    </label>
                    <input
                      ref={fileInputRef}
                      id="p2p-file"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleFileChange}
                      className="mt-1 block w-full text-xs text-hills-secondary file:mr-3 file:rounded-lg file:border-0 file:bg-hills-green-soft file:px-3 file:py-2 file:text-xs file:font-semibold file:text-hills-green hover:file:bg-emerald-100"
                    />
                    {receiptPreview ? (
                      <img
                        src={receiptPreview}
                        alt="Receipt preview"
                        className="mt-2.5 max-h-40 rounded-xl border border-hills-border object-contain"
                      />
                    ) : null}
                  </div>

                  <button
                    type="submit"
                    disabled={uploading}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-hills-green py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
                  >
                    <Upload className="h-4 w-4" />
                    {uploading ? 'Uploading...' : 'Submit Payment for Check'}
                  </button>
                </form>

                <div className="space-y-3 lg:col-span-7">
                  <h2 className="text-base font-bold text-hills-text">
                    Submitted Receipts ({payments.length})
                  </h2>
                  {payments.length === 0 ? (
                    <div className="rounded-2xl border border-hills-border bg-white p-8 text-center text-xs text-hills-muted">
                      No payment screenshots submitted yet.
                    </div>
                  ) : (
                    payments.map((p) => (
                      <div
                        key={p.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hills-border bg-white p-4 shadow-sm"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="text-base font-extrabold text-hills-brown tabular-nums">
                              {p.amountFormatted}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                p.status === 'APPROVED'
                                  ? 'bg-hills-green-soft text-hills-green'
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
                            {p.isOverridden ? (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                Updated by Super Admin
                              </span>
                            ) : null}
                          </div>
                          {p.referenceNote ? (
                            <p className="text-xs text-hills-secondary">
                              Ref: {p.referenceNote}
                            </p>
                          ) : null}
                          {p.reviewReason ? (
                            <p className="text-xs text-hills-danger">
                              Finance Note: {p.reviewReason}
                            </p>
                          ) : null}
                          {p.overrideReason ? (
                            <p className="text-xs font-medium text-amber-900">
                              Admin Note: {p.overrideReason}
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
                          className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-hills-canvas px-3 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle disabled:opacity-50"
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

            {/* TAB 3: WALLET STATEMENT (LEDGER) */}
            {activeTab === 'LEDGER' ? (
              ledger.length === 0 ? (
                <div className="rounded-2xl border border-hills-border bg-white p-10 text-center text-sm text-hills-muted">
                  No wallet transactions recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-hills-border rounded-2xl border border-hills-border bg-white shadow-sm">
                  {ledger.map((entry) => {
                    const isCredit = entry.direction === 'CREDIT';
                    return (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between gap-3 p-4"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                              isCredit
                                ? 'bg-hills-green-soft text-hills-green'
                                : 'bg-amber-50 text-hills-brown'
                            }`}
                          >
                            {isCredit ? (
                              <ArrowDownLeft className="h-4 w-4" />
                            ) : (
                              <ArrowUpRight className="h-4 w-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-hills-text">
                              {entry.description}
                            </p>
                            <p className="text-[11px] text-hills-muted">
                              {formatDateTime(entry.createdAt)}
                            </p>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <p
                            className={`text-sm font-extrabold tabular-nums ${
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
      </main>

      {viewingReceiptUrl ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          onClick={closeReceiptModal}
        >
          <div
            className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-2xl bg-white p-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-3 py-2">
              <p className="text-xs font-bold text-hills-text">{viewingReceiptCaption}</p>
              <button
                type="button"
                aria-label="Close receipt preview"
                onClick={closeReceiptModal}
                className="rounded-lg p-1 text-hills-muted hover:bg-hills-subtle hover:text-hills-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={viewingReceiptUrl}
              alt="Payment receipt"
              className="max-h-[78vh] w-auto rounded-xl object-contain"
            />
          </div>
        </div>
      ) : null}

      <MobileBottomNav />
    </div>
  );
}
