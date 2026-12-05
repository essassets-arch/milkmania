'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Tag,
  Truck,
  X,
} from 'lucide-react';
import {
  formatInrFromMinor,
  STORE_TRANSLATIONS,
  type CheckoutQuoteResult,
  type PaymentMethod,
} from '@milkmania/shared';
import { resolveStoreMediaUrl } from '@/lib/env';
import { storeApi } from '@/lib/store-api';
import { useStore } from '@/components/StoreContext';

export function CartCheckoutDrawer() {
  const {
    catalog,
    user,
    locale,
    cartItems,
    cartSubtotalMinor,
    adjustCart,
    clearCart,
    cartOpen,
    closeCart,
    openAuthModal,
  } = useStore();

  const t = STORE_TRANSLATIONS[locale];

  const [couponCode, setCouponCode] = useState('');
  const [deliveryNote, setDeliveryNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASHFREE_ONLINE');
  const [quote, setQuote] = useState<CheckoutQuoteResult | null>(null);
  const [quoteErr, setQuoteErr] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState<{
    orderNumber: string;
    totalAmountFormatted: string;
    paymentMethodLabel: string;
    hasOnlineSession: boolean;
  } | null>(null);

  useEffect(() => {
    if (!cartOpen) return;
    if (cartItems.length === 0) {
      setQuote(null);
      setQuoteErr(null);
      return;
    }
    const timer = setTimeout(() => {
      storeApi
        .getCheckoutQuote({
          items: cartItems,
          paymentMethod,
          couponCode: couponCode.trim() || undefined,
        })
        .then((res) => {
          setQuote(res);
          setQuoteErr(null);
        })
        .catch((err) => {
          setQuoteErr(err instanceof Error ? err.message : 'Could not calculate order total.');
        });
    }, 220);
    return () => clearTimeout(timer);
  }, [cartOpen, cartItems, paymentMethod, couponCode]);

  if (!cartOpen) return null;

  const freeThresholdMinor = catalog?.businessProfile?.freeDeliveryThresholdMinor ?? 50000;
  const effectiveSubtotalMinor = quote?.subtotalMinor ?? cartSubtotalMinor;
  const remainingForFreeMinor = Math.max(0, freeThresholdMinor - effectiveSubtotalMinor);
  const freeProgressPct =
    freeThresholdMinor > 0
      ? Math.min(100, Math.round((effectiveSubtotalMinor / freeThresholdMinor) * 100))
      : 100;
  const freeDeliveryUnlocked = freeThresholdMinor <= 0 || remainingForFreeMinor === 0;

  const handlePlaceOrder = async () => {
    if (cartItems.length === 0 || placing) return;
    if (!user) {
      openAuthModal({ step: 'PHONE' });
      return;
    }
    if (!user.customerProfile?.addressLine) {
      openAuthModal({ step: 'PROFILE' });
      return;
    }
    setPlacing(true);
    setQuoteErr(null);
    try {
      const created = await storeApi.placeOrder({
        items: cartItems,
        paymentMethod,
        couponCode: couponCode.trim() || undefined,
        deliveryAddress: user.customerProfile.addressLine,
        deliveryNote: deliveryNote.trim() || undefined,
      });
      setOrderSuccess({
        orderNumber: created.orderNumber,
        totalAmountFormatted: created.totalAmountFormatted,
        paymentMethodLabel: created.paymentMethodLabel,
        hasOnlineSession: Boolean(created.gatewayPaymentSessionId),
      });
      setDeliveryNote('');
      setCouponCode('');
      clearCart();
    } catch (err) {
      setQuoteErr(err instanceof Error ? err.message : 'Could not place order right now.');
    } finally {
      setPlacing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Your Farm Basket"
      onClick={closeCart}
    >
      <div
        className="flex h-full w-full max-w-md flex-col bg-hills-canvas shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-hills-border bg-white px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-hills-green-soft text-hills-green">
              <ShoppingBag className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-hills-text">Your Farm Basket</h2>
              <p className="text-[11px] text-hills-muted">
                Fresh harvest packed directly at our farm
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeCart}
            aria-label="Close basket"
            className="rounded-xl p-1.5 text-hills-muted hover:bg-hills-subtle"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Dynamic Free-Delivery Progress Bar */}
        {cartItems.length > 0 && !orderSuccess && freeThresholdMinor > 0 ? (
          <div className="border-b border-hills-border bg-white px-5 py-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-hills-text">
                {freeDeliveryUnlocked ? (
                  <>
                    <Sparkles className="h-3.5 w-3.5 text-hills-green" />
                    <span className="text-hills-green">
                      You unlocked FREE doorstep delivery!
                    </span>
                  </>
                ) : (
                  <>
                    <Truck className="h-3.5 w-3.5 text-hills-accent" />
                    <span>
                      Add{' '}
                      <strong className="text-hills-brown tabular-nums">
                        {formatInrFromMinor(remainingForFreeMinor)}
                      </strong>{' '}
                      more for FREE delivery
                    </span>
                  </>
                )}
              </span>
              <span className="text-[11px] font-bold text-hills-green tabular-nums">
                {freeProgressPct}%
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-hills-subtle">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  freeDeliveryUnlocked ? 'bg-hills-green' : 'bg-hills-accent'
                }`}
                style={{ width: `${freeProgressPct}%` }}
              />
            </div>
          </div>
        ) : null}

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {orderSuccess ? (
            <div className="rounded-3xl border border-emerald-200 bg-white p-6 text-center shadow-soft space-y-3">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-hills-green-soft text-hills-green">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h3 className="font-display text-xl font-bold text-hills-text">
                Order Confirmed!
              </h3>
              <p className="inline-block rounded-full bg-hills-cream px-3 py-1 text-xs font-bold text-hills-brown">
                Order #{orderSuccess.orderNumber}
              </p>
              <p className="text-sm text-hills-secondary">
                Total: <strong className="text-hills-text">{orderSuccess.totalAmountFormatted}</strong>{' '}
                · {orderSuccess.paymentMethodLabel}
              </p>
              {orderSuccess.hasOnlineSession ? (
                <p className="rounded-xl bg-hills-green-soft px-3 py-2 text-xs font-semibold text-hills-green">
                  Your secure online payment session is ready on the Orders page.
                </p>
              ) : null}
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                <Link
                  href="/orders"
                  onClick={() => {
                    setOrderSuccess(null);
                    closeCart();
                  }}
                  className="rounded-2xl bg-hills-green px-5 py-2.5 text-xs font-bold text-white shadow-soft hover:bg-hills-green-hover"
                >
                  Track My Order →
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setOrderSuccess(null);
                    closeCart();
                  }}
                  className="rounded-2xl border border-hills-border bg-white px-4 py-2.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
                >
                  Continue Shopping
                </button>
              </div>
            </div>
          ) : cartItems.length === 0 ? (
            <div className="rounded-3xl border border-hills-border bg-white px-6 py-12 text-center shadow-soft space-y-3">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-hills-cream text-hills-brown">
                <ShoppingBag className="h-6 w-6" />
              </div>
              <p className="font-display text-lg font-bold text-hills-text">
                Your basket is empty
              </p>
              <p className="text-xs leading-relaxed text-hills-muted">
                Add A2 Bilona Ghee, fresh organic vegetables, or seasonal farm fruits to enjoy
                early-morning delivery.
              </p>
              <button
                type="button"
                onClick={closeCart}
                className="inline-flex items-center justify-center rounded-2xl bg-hills-green px-5 py-2.5 text-xs font-bold text-white hover:bg-hills-green-hover"
              >
                Explore Farm Store
              </button>
            </div>
          ) : (
            <>
              {/* Basket Items */}
              <div className="space-y-2.5">
                {cartItems.map((ci) => {
                  const prod = catalog?.products.find((p) => p.id === ci.addonProductId);
                  if (!prod) return null;
                  const imgSrc = resolveStoreMediaUrl(prod.imageUrl);
                  return (
                    <div
                      key={ci.addonProductId}
                      className="flex items-center gap-3 rounded-2xl border border-hills-border bg-white p-3 shadow-soft"
                    >
                      {imgSrc ? (
                        <img
                          src={imgSrc}
                          alt={prod.name}
                          className="h-14 w-14 shrink-0 rounded-xl border border-hills-border/70 object-cover"
                        />
                      ) : (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-hills-cream text-xs font-bold text-hills-brown">
                          {prod.categoryLabel.slice(0, 3)}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-hills-text">{prod.name}</p>
                        <p className="text-[11px] text-hills-muted">
                          {prod.unitLabel} · {prod.priceFormatted}
                        </p>
                        <p className="mt-0.5 text-xs font-extrabold text-hills-brown tabular-nums">
                          {formatInrFromMinor(prod.priceMinor * ci.quantity)}
                        </p>
                      </div>
                      <div className="inline-flex items-center gap-1.5 rounded-xl border border-hills-green/40 bg-hills-green-soft px-1.5 py-1">
                        <button
                          type="button"
                          onClick={() => adjustCart(prod.id, -1)}
                          aria-label={`Remove one ${prod.name}`}
                          className="rounded-lg p-1 text-hills-green hover:bg-white"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-[20px] text-center text-xs font-extrabold text-hills-forest tabular-nums">
                          {ci.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => adjustCart(prod.id, 1)}
                          aria-label={`Add one ${prod.name}`}
                          className="rounded-lg p-1 text-hills-green hover:bg-white"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Coupon / Voucher */}
              <div className="rounded-2xl border border-hills-border bg-white p-3.5 space-y-2 shadow-soft">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="drawer-coupon-input"
                    className="flex items-center gap-1.5 text-xs font-bold text-hills-text"
                  >
                    <Tag className="h-3.5 w-3.5 text-hills-green" />
                    Have a Coupon or Voucher Code?
                  </label>
                  {couponCode.trim() ? (
                    <button
                      type="button"
                      onClick={() => setCouponCode('')}
                      className="text-[11px] font-semibold text-hills-muted hover:text-hills-danger"
                    >
                      Clear
                    </button>
                  ) : null}
                </div>
                <input
                  id="drawer-coupon-input"
                  type="text"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  placeholder="Enter code (e.g. FRESH10)"
                  className="w-full rounded-xl border border-hills-border bg-hills-canvas/50 px-3 py-2 text-xs font-bold uppercase tracking-wider text-hills-text focus:border-hills-green focus:bg-white focus:outline-none"
                />
                {quote && quote.discountMinor > 0 && quote.appliedCouponCode ? (
                  <p className="text-xs font-bold text-hills-green">
                    ✓ {quote.appliedCouponCode} applied — saving{' '}
                    {formatInrFromMinor(quote.discountMinor)}!
                  </p>
                ) : null}
              </div>

              {/* Optional Delivery Note */}
              <div className="rounded-2xl border border-hills-border bg-white p-3.5 space-y-1.5 shadow-soft">
                <label
                  htmlFor="drawer-delivery-note"
                  className="text-xs font-bold text-hills-text"
                >
                  Delivery Instruction (Optional)
                </label>
                <input
                  id="drawer-delivery-note"
                  type="text"
                  maxLength={140}
                  value={deliveryNote}
                  onChange={(e) => setDeliveryNote(e.target.value)}
                  placeholder="e.g. Hang bag on main gate, do not ring bell"
                  className="w-full rounded-xl border border-hills-border bg-hills-canvas/50 px-3 py-2 text-xs text-hills-text focus:border-hills-green focus:bg-white focus:outline-none"
                />
              </div>

              {/* Payment Method */}
              <div className="rounded-2xl border border-hills-border bg-white p-3.5 space-y-2 shadow-soft">
                <p className="text-xs font-bold text-hills-text">Choose Payment Option</p>
                {(['CASHFREE_ONLINE', 'PARTIAL_COD', 'COD'] as PaymentMethod[]).map((method) => {
                  const disabled =
                    (method === 'COD' && quote !== null && !quote.allowCod) ||
                    (method === 'PARTIAL_COD' && quote !== null && !quote.allowPartialCod);
                  const title =
                    method === 'CASHFREE_ONLINE'
                      ? 'Pay Online (UPI / Card / NetBanking)'
                      : method === 'PARTIAL_COD'
                        ? 'Part Online + Cash at Doorstep'
                        : 'Cash on Delivery';
                  const sub =
                    method === 'CASHFREE_ONLINE'
                      ? 'Instant confirmation · Zero doorstep hassle'
                      : method === 'PARTIAL_COD'
                        ? 'Small advance online, balance in cash on delivery'
                        : 'Pay directly when your order arrives';
                  return (
                    <button
                      key={method}
                      type="button"
                      disabled={disabled}
                      onClick={() => setPaymentMethod(method)}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition ${
                        paymentMethod === method
                          ? 'border-hills-green bg-hills-green-soft/80 text-hills-forest'
                          : 'border-hills-border bg-hills-canvas/40 text-hills-text hover:bg-hills-subtle/60'
                      } disabled:cursor-not-allowed disabled:opacity-40`}
                    >
                      <div>
                        <p className="text-xs font-bold">{title}</p>
                        <p className="text-[11px] text-hills-muted">{sub}</p>
                      </div>
                      {disabled ? (
                        <span className="shrink-0 rounded-full bg-hills-subtle px-2 py-0.5 text-[10px] font-semibold text-hills-muted">
                          Unavailable
                        </span>
                      ) : paymentMethod === method ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-hills-green" />
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {/* Itemized Bill Summary */}
              {quote ? (
                <div className="rounded-2xl border border-hills-border bg-white p-4 text-xs shadow-soft space-y-2">
                  <div className="flex justify-between text-hills-secondary">
                    <span>Items Subtotal</span>
                    <span className="font-semibold text-hills-text tabular-nums">
                      {formatInrFromMinor(quote.subtotalMinor)}
                    </span>
                  </div>
                  {quote.discountMinor > 0 ? (
                    <div className="flex justify-between font-bold text-hills-green">
                      <span>Coupon Savings ({quote.appliedCouponCode})</span>
                      <span className="tabular-nums">− {formatInrFromMinor(quote.discountMinor)}</span>
                    </div>
                  ) : null}
                  {quote.gstMinor > 0 ? (
                    <div className="flex justify-between text-hills-secondary">
                      <span>{t.gstLabel}</span>
                      <span className="tabular-nums">+ {formatInrFromMinor(quote.gstMinor)}</span>
                    </div>
                  ) : null}
                  <div className="flex justify-between text-hills-secondary">
                    <span>{t.deliveryFee}</span>
                    <span
                      className={
                        quote.deliveryFeeMinor === 0
                          ? 'font-extrabold text-hills-green'
                          : 'font-semibold text-hills-text tabular-nums'
                      }
                    >
                      {quote.deliveryFeeMinor === 0
                        ? t.freeLabel
                        : `+ ${formatInrFromMinor(quote.deliveryFeeMinor)}`}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-hills-border pt-2.5 text-sm font-extrabold text-hills-text">
                    <span>{t.grandTotal}</span>
                    <span className="tabular-nums">
                      {formatInrFromMinor(quote.totalAmountMinor)}
                    </span>
                  </div>
                  {quote.onlinePayableMinor > 0 && quote.codPayableMinor > 0 ? (
                    <p className="rounded-xl bg-hills-cream px-3 py-2 text-[11px] font-medium text-hills-brown">
                      Pay <strong>{formatInrFromMinor(quote.onlinePayableMinor)}</strong> online now
                      + <strong>{formatInrFromMinor(quote.codPayableMinor)}</strong> cash at
                      doorstep.
                    </p>
                  ) : null}
                  {quote.violations.length > 0 ? (
                    <p className="rounded-xl bg-red-50 px-3 py-2 font-semibold text-hills-danger">
                      {quote.violations[0]?.message}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {quoteErr ? (
                <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-hills-danger">
                  {quoteErr}
                </p>
              ) : null}
            </>
          )}
        </div>

        {/* Sticky Checkout CTA */}
        {cartItems.length > 0 && !orderSuccess ? (
          <div className="border-t border-hills-border bg-white p-4 space-y-2">
            <button
              type="button"
              disabled={placing || (quote?.violations.length ?? 0) > 0}
              onClick={() => void handlePlaceOrder()}
              className="w-full rounded-2xl bg-hills-green py-3.5 text-sm font-bold text-white shadow-soft transition hover:bg-hills-green-hover disabled:opacity-50"
            >
              {placing
                ? 'Confirming Your Order...'
                : user
                  ? `Place Order · ${formatInrFromMinor(quote?.totalAmountMinor ?? cartSubtotalMinor)}`
                  : 'Verify Mobile & Place Order'}
            </button>
            <p className="flex items-center justify-center gap-1.5 text-[11px] text-hills-muted">
              <ShieldCheck className="h-3.5 w-3.5 text-hills-green" />
              100% Farm Freshness Promise · Easy Replacement via Help Desk
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
