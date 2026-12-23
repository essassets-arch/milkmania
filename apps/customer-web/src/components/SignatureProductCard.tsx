'use client';

import React from 'react';
import { Eye, Heart, Minus, Plus, ShoppingBag, Star } from 'lucide-react';
import type { PublicCatalogProduct } from '@/lib/store-api';
import { formatCompactInrFromMinor, resolveProductDisplayImage } from '@/lib/storefront-helpers';

export function SignatureProductCard({
  product,
  qty,
  isSaved,
  onOpenDetail,
  onToggleWishlist,
  onAdd,
  onAdjust,
  className = '',
  imageAspectClass = 'aspect-[4/3.4]',
}: {
  product: PublicCatalogProduct;
  qty: number;
  isSaved: boolean;
  onOpenDetail: (product: PublicCatalogProduct) => void;
  onToggleWishlist: (productId: string) => void;
  onAdd: (product: PublicCatalogProduct) => void;
  onAdjust: (productId: string, delta: number) => void;
  className?: string;
  imageAspectClass?: string;
}) {
  const imgSrc = resolveProductDisplayImage(product);
  const savingsMinor =
    product.mrpMinor && product.mrpMinor > product.priceMinor
      ? product.mrpMinor - product.priceMinor
      : 0;
  const hasDiscount = savingsMinor > 0 && Boolean(product.discountPercent && product.discountPercent > 0);

  return (
    <article
      className={`group flex flex-col justify-between overflow-hidden rounded-2xl border border-[#EAE0D3] bg-white shadow-[0_2px_16px_rgba(35,26,19,0.04)] transition-all duration-300 hover:-translate-y-1 hover:border-[#C9B39B] hover:shadow-[0_18px_40px_-14px_rgba(35,26,19,0.14)] ${className}`}
    >
      <div>
        {/* Clean Editorial Studio Product Frame */}
        <div className={`relative ${imageAspectClass} w-full overflow-hidden bg-[#F2EBE1]`}>
          <button
            type="button"
            onClick={() => onOpenDetail(product)}
            className="block h-full w-full text-left"
          >
            <img
              src={imgSrc}
              alt={product.name}
              className="h-full w-full object-cover transition duration-700 ease-out group-hover:scale-[1.06]"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent opacity-40 transition duration-300 group-hover:opacity-70" />
          </button>

          {/* Show top-left pill ONLY for genuine discounts (eliminates duplicate category clutter) */}
          {hasDiscount ? (
            <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-[#00422B]/95 px-2.5 py-1 text-[10px] font-bold tracking-wider text-white shadow-sm backdrop-blur-sm">
              {product.discountPercent}% OFF
            </span>
          ) : null}

          {/* Sold-out badge or Hover Quick View */}
          {product.stockQty <= 0 ? (
            <span className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-[#2C211A]/90 px-3 py-1 text-[10px] font-bold tracking-wide text-[#F6EDE4] backdrop-blur-sm">
              Restocking Soon
            </span>
          ) : (
            <button
              type="button"
              onClick={() => onOpenDetail(product)}
              className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-[#00422B] opacity-0 shadow-sm backdrop-blur-sm transition-all duration-200 translate-y-1 group-hover:translate-y-0 group-hover:opacity-100 hover:bg-white"
            >
              <Eye className="h-3.5 w-3.5" />
              Quick View
            </button>
          )}

          {/* Minimal Wishlist Button */}
          <button
            type="button"
            onClick={() => onToggleWishlist(product.id)}
            aria-label={
              isSaved
                ? `Remove ${product.name} from saved items`
                : `Save ${product.name} to wishlist`
            }
            className={`absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full shadow-sm backdrop-blur-sm transition ${
              isSaved
                ? 'bg-white text-red-600 ring-1 ring-red-200'
                : 'bg-white/90 text-[#4A443E] hover:bg-white hover:text-[#A03315]'
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${isSaved ? 'fill-current' : ''}`} />
          </button>
        </div>

        {/* Refined Product Typography & Meta */}
        <div className="space-y-2 px-4 pb-3 pt-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#A03315]">
              {product.categoryLabel}
            </span>
            {(product.reviewCount ?? 0) > 0 ? (
              <button
                type="button"
                onClick={() => onOpenDetail(product)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#161514] hover:text-[#056340]"
              >
                <Star className="h-3 w-3 fill-[#D49A2A] text-[#D49A2A]" />
                <span className="tabular-nums">{(product.averageRating ?? 0).toFixed(1)}</span>
                <span className="text-[#4A443E] tabular-nums">({product.reviewCount})</span>
              </button>
            ) : (
              <span className="text-[10px] font-semibold text-[#056340]/85">{product.unitLabel}</span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenDetail(product)}
            className="block w-full text-left"
          >
            <h3 className="font-display line-clamp-1 text-[18px] font-medium leading-snug text-[#00422B] transition group-hover:text-[#A03315]">
              {product.name}
            </h3>
            <p className="mt-1 line-clamp-2 min-h-[34px] text-xs leading-relaxed text-[#3F3A35]">
              {product.description ||
                `Pure farm-fresh ${product.categoryLabel.toLowerCase()} crafted directly at Organic HILLS™.`}
            </p>
          </button>

          {/* Clean Price + Pack Size Line */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EFE7DC] pt-2.5">
            <div className="flex items-baseline gap-1.5">
              <span className="text-lg font-extrabold tabular-nums text-[#161514]">
                {formatCompactInrFromMinor(product.priceMinor)}
              </span>
              {product.mrpMinor && product.mrpMinor > product.priceMinor ? (
                <span className="text-xs font-medium tabular-nums text-[#4A443E] line-through">
                  {formatCompactInrFromMinor(product.mrpMinor)}
                </span>
              ) : null}
            </div>
            {(product.reviewCount ?? 0) > 0 ? (
              <span className="rounded-md bg-[#FAF7F1] px-2 py-0.5 text-[11px] font-semibold text-[#52463D] ring-1 ring-[#EAE0D3]">
                {product.unitLabel}
              </span>
            ) : savingsMinor > 0 ? (
              <span className="rounded-md bg-[#E7F4EE] px-2 py-0.5 text-[10px] font-bold text-[#056340]">
                Save {formatCompactInrFromMinor(savingsMinor)}
              </span>
            ) : null}
          </div>

          {product.minOrderQty > 1 || product.minOrderAmountMinor > 0 ? (
            <p className="text-[11px] font-medium text-amber-800">
              {product.minOrderQty > 1 ? `Min ${product.minOrderQty} packs` : ''}
              {product.minOrderQty > 1 && product.minOrderAmountMinor > 0 ? ' · ' : ''}
              {product.minOrderAmountMinor > 0
                ? `Min order ${formatCompactInrFromMinor(product.minOrderAmountMinor)}`
                : ''}
            </p>
          ) : null}
        </div>
      </div>

      {/* Crisp Full-Width Action Bar */}
      <div className="px-4 pb-4 pt-1">
        {qty === 0 ? (
          <button
            type="button"
            disabled={product.stockQty <= 0}
            onClick={() => onAdd(product)}
            className="btn-terra inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold tracking-wide shadow-sm disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            {product.stockQty > 0 ? 'Add To Cart' : 'Out of Stock'}
          </button>
        ) : (
          <div className="flex min-h-[42px] w-full items-center justify-between rounded-xl border border-[#056340] bg-[#E7F4EE] px-1.5">
            <button
              type="button"
              onClick={() => onAdjust(product.id, -1)}
              aria-label={`Decrease quantity of ${product.name}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[#056340] shadow-sm transition hover:bg-[#056340] hover:text-white"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="text-xs font-extrabold tabular-nums text-[#00422B]">
              {qty} in Cart
            </span>
            <button
              type="button"
              onClick={() => onAdjust(product.id, 1)}
              aria-label={`Increase quantity of ${product.name}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#056340] text-white shadow-sm transition hover:bg-[#00422B]"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
