'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Leaf,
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
import { computeFreeDeliveryProgress, pickCrossSellProducts } from '@/lib/storefront-helpers';
import { useStore } from '@/components/StoreContext';

export function CartCheckoutDrawer() {
  const {
    catalog,
    user,
    locale,
    cart,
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

  const crossSellProducts = useMemo(
    () => pickCrossSellProducts(catalog?.products ?? [], cart, 3),
    [catalog?.products, cart],
  );

  if (!cartOpen) return null;

  const freeThresholdMinor = catalog?.businessProfile?.freeDeliveryThresholdMinor ?? 50000;
  const effectiveSubtotalMinor = quote?.subtotalMinor ?? cartSubtotalMinor;
  const freeProgress = computeFreeDeliveryProgress(effectiveSubtotalMinor, freeThresholdMinor);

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
        className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Clean White Header */}
        <div className="flex items-center justify-between border-b border-[#E8D9C6] bg-white px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#E7F4EE] text-[#056340]">
              <ShoppingBag className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="oh-editorial-heading text-xl">Your Farm Basket</h2>
              <p className="text-[11px] text-[#727373]">
                Fresh harvest packed directly at our farm
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeCart}
            aria-label="Close basket"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E8D9C6] text-[#101010] hover:bg-[#FFFFF0]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Dynamic Free-Delivery Progress Bar */}
        {cartItems.length > 0 && !orderSuccess && freeThresholdMinor > 0 ? (
          <div className="border-b border-[#E8D9C6] bg-[#FFFFF0] px-5 py-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#101010]">
                {freeProgress.unlocked ? (
                  <>
                    <Sparkles className="h-3.5 w-3.5 text-[#056340]" />
                    <span className="text-[#056340]">
                      You unlocked FREE doorstep delivery!
                    </span>
                  </>
                ) : (
                  <>
                    <Truck className="h-3.5 w-3.5 text-[#A03315]" />
                    <span>
                      Add{' '}
                      <strong className="tabular-nums text-[#A03315]">
                        {formatInrFromMinor(freeProgress.remainingMinor)}
                      </strong>{' '}
                      more for FREE delivery
                    </span>
                  </>
                )}
              </span>
              <span className="text-[11px] font-bold tabular-nums text-[#056340]">
                {freeProgress.percent}%
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#E8D9C6]">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  freeProgress.unlocked ? 'bg-[#056340]' : 'bg-[#A03315]'
                }`}
                style={{ width: `${freeProgress.percent}%` }}
              />
            </div>
          </div>
        ) : null}

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {orderSuccess ? (
            <div className="space-y-3 rounded-3xl border border-[#056340]/30 bg-[#FFFFF0] p-6 text-center shadow-soft">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#E7F4EE] text-[#056340]">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h3 className="oh-editorial-heading text-2xl">Order Confirmed!</h3>
              <p className="inline-block rounded-full bg-white px-3.5 py-1 text-xs font-bold text-[#056340] ring-1 ring-[#056340]/20">
                Order #{orderSuccess.orderNumber}
              </p>
              <p className="text-sm text-[#4E4C4A]">
                Total:{' '}
                <strong className="text-[#101010]">{orderSuccess.totalAmountFormatted}</strong> ·{' '}
                {orderSuccess.paymentMethodLabel}
              </p>
              {orderSuccess.hasOnlineSession ? (
                <p className="rounded-xl bg-[#E7F4EE] px-3 py-2 text-xs font-semibold text-[#056340]">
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
                  className="rounded-full bg-[#056340] px-5 py-2.5 text-xs font-bold text-white shadow-soft hover:bg-[#00422B]"
                >
                  Track My Order →
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setOrderSuccess(null);
                    closeCart();
                  }}
                  className="rounded-full border border-[#E8D9C6] bg-white px-4 py-2.5 text-xs font-semibold text-[#101010] hover:bg-[#FFFFF0]"
                >
                  Continue Shopping
                </button>
              </div>
            </div>
          ) : cartItems.length === 0 ? (
            <div className="space-y-3 rounded-3xl border border-[#E8D9C6] bg-[#FFFFF0] px-6 py-10 text-center shadow-soft">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#FFF0E0] text-[#A03315]">
                <ShoppingBag className="h-6 w-6" />
              </div>
              <p className="oh-editorial-heading text-xl">Your basket is empty</p>
              <p className="text-xs leading-relaxed text-[#727373]">
                Add A2 Bilona Ghee, fresh organic vegetables, or seasonal farm fruits to enjoy
                early-morning delivery.
              </p>
              <Link
                href="/shop"
                onClick={closeCart}
                className="btn-terra inline-flex items-center justify-center rounded-full px-6 py-2.5 text-xs font-bold"
              >
                Explore Farm Store
              </Link>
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
                      className="flex items-center gap-3 rounded-2xl border border-[#A03315]/35 bg-white p-3 shadow-soft"
                    >
                      {imgSrc ? (
                        <img
                          src={imgSrc}
                          alt={prod.name}
                          className="h-15 w-15 shrink-0 rounded-xl border border-[#E8D9C6] object-cover"
                        />
                      ) : (
                        <div className="flex h-15 w-15 shrink-0 items-center justify-center rounded-xl bg-[#FFF0E0] text-[#056340]">
                          <Leaf className="h-5 w-5" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-sm font-semibold italic text-[#056340]">
                          {prod.name}
                        </p>
                        <p className="text-[11px] text-[#727373]">
                          {prod.unitLabel} · {prod.priceFormatted}
                        </p>
                        <p className="mt-0.5 text-xs font-extrabold tabular-nums text-[#101010]">
                          {formatInrFromMinor(prod.priceMinor * ci.quantity)}
                        </p>
                      </div>
                      <div className="inline-flex items-center gap-1 rounded-full border border-[#056340] bg-[#E7F4EE] px-1.5 py-1">
                        <button
                          type="button"
                          onClick={() => adjustCart(prod.id, -1)}
                          aria-label={`Remove one ${prod.name}`}
                          className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-[#056340] hover:bg-[#056340] hover:text-white"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="min-w-[20px] text-center text-xs font-extrabold tabular-nums text-[#00422B]">
                          {ci.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => adjustCart(prod.id, 1)}
                          aria-label={`Add one ${prod.name}`}
                          className="flex h-6 w-6 items-center justify-center rounded-full bg-[#056340] text-white hover:bg-[#00422B]"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Coupon / Voucher */}
              <div className="space-y-2 rounded-2xl border border-[#E8D9C6] bg-[#FFFFF0]/60 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="drawer-coupon-input"
                    className="flex items-center gap-1.5 text-xs font-bold text-[#101010]"
                  >
                    <Tag className="h-3.5 w-3.5 text-[#A03315]" />
                    Have a Coupon or Voucher Code?
                  </label>
                  {couponCode.trim() ? (
                    <button
                      type="button"
                      onClick={() => setCouponCode('')}
                      className="text-[11px] font-semibold text-[#727373] hover:text-hills-danger"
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
                  className="w-full rounded-xl border border-[#E8D9C6] bg-white px-3 py-2 text-xs font-bold uppercase tracking-wider text-[#101010] focus:border-[#056340] focus:outline-none"
                />
                {quote && quote.discountMinor > 0 && quote.appliedCouponCode ? (
                  <p className="text-xs font-bold text-[#056340]">
                    ✓ {quote.appliedCouponCode} applied — saving{' '}
                    {formatInrFromMinor(quote.discountMinor)}!
                  </p>
                ) : null}
              </div>

              {/* Optional Delivery Note */}
              <div className="space-y-1.5 rounded-2xl border border-[#E8D9C6] bg-white p-3.5">
                <label
                  htmlFor="drawer-delivery-note"
                  className="text-xs font-bold text-[#101010]"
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
                  className="w-full rounded-xl border border-[#E8D9C6] bg-[#FFFFF0]/50 px-3 py-2 text-xs text-[#101010] focus:border-[#056340] focus:bg-white focus:outline-none"
                />
              </div>

              {/* Payment Method */}
              <div className="space-y-2 rounded-2xl border border-[#E8D9C6] bg-white p-3.5">
                <p className="text-xs font-bold text-[#101010]">Choose Payment Option</p>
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
                          ? 'border-[#056340] bg-[#E7F4EE] text-[#00422B]'
                          : 'border-[#E8D9C6] bg-[#FFFFF0]/40 text-[#101010] hover:bg-[#FFFFF0]'
                      } disabled:cursor-not-allowed disabled:opacity-40`}
                    >
                      <div>
                        <p className="text-xs font-bold">{title}</p>
                        <p className="text-[11px] text-[#727373]">{sub}</p>
                      </div>
                      {disabled ? (
                        <span className="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-semibold text-[#727373]">
                          Unavailable
                        </span>
                      ) : paymentMethod === method ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#056340]" />
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {/* Itemized Bill Summary */}
              {quote ? (
                <div className="space-y-2 rounded-2xl border border-[#E8D9C6] bg-[#FFFFF0] p-4 text-xs">
                  <div className="flex justify-between text-[#4E4C4A]">
                    <span>Items Subtotal</span>
                    <span className="font-semibold tabular-nums text-[#101010]">
                      {formatInrFromMinor(quote.subtotalMinor)}
                    </span>
                  </div>
                  {quote.discountMinor > 0 ? (
                    <div className="flex justify-between font-bold text-[#056340]">
                      <span>Coupon Savings ({quote.appliedCouponCode})</span>
                      <span className="tabular-nums">− {formatInrFromMinor(quote.discountMinor)}</span>
                    </div>
                  ) : null}
                  {quote.gstMinor > 0 ? (
                    <div className="flex justify-between text-[#4E4C4A]">
                      <span>{t.gstLabel}</span>
                      <span className="tabular-nums">+ {formatInrFromMinor(quote.gstMinor)}</span>
                    </div>
                  ) : null}
                  <div className="flex justify-between text-[#4E4C4A]">
                    <span>{t.deliveryFee}</span>
                    <span
                      className={
                        quote.deliveryFeeMinor === 0
                          ? 'font-extrabold text-[#056340]'
                          : 'font-semibold tabular-nums text-[#101010]'
                      }
                    >
                      {quote.deliveryFeeMinor === 0
                        ? t.freeLabel
                        : `+ ${formatInrFromMinor(quote.deliveryFeeMinor)}`}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-[#E8D9C6] pt-2.5 text-sm font-extrabold text-[#101010]">
                    <span>{t.grandTotal}</span>
                    <span className="tabular-nums">
                      {formatInrFromMinor(quote.totalAmountMinor)}
                    </span>
                  </div>
                  {quote.onlinePayableMinor > 0 && quote.codPayableMinor > 0 ? (
                    <p className="rounded-xl bg-[#FFF0E0] px-3 py-2 text-[11px] font-medium text-[#A03315]">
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

          {/* GauNeeti-Inspired "You May Also Like!" Cross-Sell Strip */}
          {!orderSuccess && crossSellProducts.length > 0 ? (
            <div className="space-y-2.5 border-t border-[#E8D9C6] pt-4">
              <p className="oh-editorial-heading text-base">You May Also Like!</p>
              <div className="space-y-2">
                {crossSellProducts.map((rec) => {
                  const recImg = resolveStoreMediaUrl(rec.imageUrl);
                  return (
                    <div
                      key={rec.id}
                      className="flex items-center gap-3 rounded-xl border border-[#E8D9C6] bg-[#FFFFF0]/60 p-2.5"
                    >
                      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-[#EFE3D4]">
                        {recImg ? (
                          <img src={recImg} alt={rec.name} className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[#056340]">
                            <Leaf className="h-4 w-4" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-[#101010]">{rec.name}</p>
                        <p className="text-[11px] text-[#727373]">
                          {rec.unitLabel} ·{' '}
                          <strong className="tabular-nums text-[#056340]">
                            {rec.priceFormatted}
                          </strong>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => adjustCart(rec.id, rec.minOrderQty, rec.minOrderQty)}
                        className="btn-terra shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold"
                      >
                        + Add
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>

        {/* Sticky Checkout CTA */}
        {cartItems.length > 0 && !orderSuccess ? (
          <div className="space-y-2.5 border-t border-[#E8D9C6] bg-white p-4">
            <button
              type="button"
              disabled={placing || (quote?.violations.length ?? 0) > 0}
              onClick={() => void handlePlaceOrder()}
              className="w-full rounded-full bg-[#056340] py-3.5 text-sm font-bold text-white shadow-soft transition hover:bg-[#00422B] disabled:opacity-50"
            >
              {placing
                ? 'Confirming Your Order...'
                : user
                  ? `Checkout Now · ${formatInrFromMinor(quote?.totalAmountMinor ?? cartSubtotalMinor)}`
                  : 'Verify Mobile & Checkout'}
            </button>
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px] font-semibold text-[#727373]">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3 w-3 text-[#056340]" />
                Freshness Guaranteed
              </span>
              <span>·</span>
              <span>Honest Billing</span>
              <span>·</span>
              <span>Secure Payments</span>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
