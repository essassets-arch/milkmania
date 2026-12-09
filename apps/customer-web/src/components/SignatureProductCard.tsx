'use client';

import React from 'react';
import { Eye, Heart, Minus, Plus, ShoppingBag, Star } from 'lucide-react';
import { formatInrFromMinor } from '@milkmania/shared';
import type { PublicCatalogProduct } from '@/lib/store-api';
import { resolveProductDisplayImage } from '@/lib/storefront-helpers';

export function SignatureProductCard({
  product,
  qty,
  isSaved,
  onOpenDetail,
  onToggleWishlist,
  onAdd,
  onAdjust,
  className = '',
}: {
  product: PublicCatalogProduct;
  qty: number;
  isSaved: boolean;
  onOpenDetail: (product: PublicCatalogProduct) => void;
  onToggleWishlist: (productId: string) => void;
  onAdd: (product: PublicCatalogProduct) => void;
  onAdjust: (productId: string, delta: number) => void;
  className?: string;
}) {
  const imgSrc = resolveProductDisplayImage(product);
  const savingsMinor =
    product.mrpMinor && product.mrpMinor > product.priceMinor
      ? product.mrpMinor - product.priceMinor
      : 0;
  const hasDiscount = savingsMinor > 0 && Boolean(product.discountPercent && product.discountPercent > 0);

  return (
    <article
      className={`group flex flex-col justify-between overflow-hidden rounded-2xl border border-[#E8D9C6] bg-white shadow-[0_6px_24px_rgba(16,16,16,0.05)] transition duration-300 hover:-translate-y-1.5 hover:border-[#A03315]/60 hover:shadow-[0_18px_40px_rgba(160,51,21,0.12)] ${className}`}
    >
      <div>
        {/* Rich Studio Product Frame */}
        <div className="relative aspect-[4/3.6] w-full overflow-hidden bg-[#EFE3D4]">
          <button
            type="button"
            onClick={() => onOpenDetail(product)}
            className="block h-full w-full text-left"
          >
            <img
              src={imgSrc}
              alt={product.name}
              className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent opacity-60 transition group-hover:opacity-80" />
          </button>

          {/* Top-left Discount / Purity Badge */}
          {hasDiscount ? (
            <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-[#00422B]/95 px-2.5 py-1 text-[10px] font-extrabold tracking-wide text-white shadow-md backdrop-blur-sm">
              {product.discountPercent}% OFF
            </span>
          ) : (
            <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-bold tracking-wide text-[#056340] shadow-sm backdrop-blur-sm">
              {product.categoryLabel}
            </span>
          )}

          {/* Sold-out pill */}
          {product.stockQty <= 0 ? (
            <span className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-[#4A3525]/95 px-2.5 py-1 text-[10px] font-bold text-amber-100 backdrop-blur-sm">
              Restocking Soon
            </span>
          ) : (
            <button
              type="button"
              onClick={() => onOpenDetail(product)}
              className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-bold text-[#00422B] opacity-0 shadow-sm backdrop-blur-sm transition duration-200 group-hover:opacity-100 hover:bg-white"
            >
              <Eye className="h-3 w-3" />
              Quick View
            </button>
          )}

          {/* Wishlist Heart */}
          <button
            type="button"
            onClick={() => onToggleWishlist(product.id)}
            aria-label={
              isSaved
                ? `Remove ${product.name} from saved items`
                : `Save ${product.name} to wishlist`
            }
            className={`absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full shadow-md backdrop-blur-sm transition ${
              isSaved
                ? 'bg-red-50 text-red-600 ring-1 ring-red-200'
                : 'bg-white/95 text-hills-muted hover:bg-white hover:text-[#A03315]'
            }`}
          >
            <Heart className={`h-4 w-4 ${isSaved ? 'fill-current' : ''}`} />
          </button>
        </div>

        {/* Product Details */}
        <div className="space-y-2.5 px-4 pb-3 pt-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#A03315]">
              {product.categoryLabel}
            </span>
            {(product.reviewCount ?? 0) > 0 ? (
              <button
                type="button"
                onClick={() => onOpenDetail(product)}
                className="inline-flex items-center gap-1 rounded-full bg-[#FFFFF0] px-2 py-0.5 text-[11px] font-bold text-[#101010] ring-1 ring-[#E8D9C6]"
              >
                <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                <span className="tabular-nums">{(product.averageRating ?? 0).toFixed(1)}</span>
                <span className="font-medium text-hills-muted tabular-nums">
                  ({product.reviewCount})
                </span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#056340]">
                <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                Farm Pure
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenDetail(product)}
            className="block w-full text-left"
          >
            <h3 className="oh-editorial-heading line-clamp-1 text-[19px] leading-snug group-hover:text-[#A03315]">
              {product.name}
            </h3>
            <p className="mt-1 line-clamp-2 min-h-[32px] text-xs leading-relaxed text-[#5C5855]">
              {product.description ||
                `Pure farm-fresh ${product.categoryLabel.toLowerCase()} crafted directly at Organic HILLS™.`}
            </p>
          </button>

          {/* Pack Chip + Savings Tag */}
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <span className="inline-flex items-center rounded-full border border-[#056340]/35 bg-[#FFFFF0] px-2.5 py-0.5 text-[11px] font-semibold text-[#00422B]">
              {product.unitLabel}
            </span>
            {savingsMinor > 0 ? (
              <span className="inline-flex items-center rounded-full bg-[#E7F4EE] px-2 py-0.5 text-[10px] font-bold text-[#056340]">
                Save {formatInrFromMinor(savingsMinor)}
              </span>
            ) : null}
          </div>

          {product.minOrderQty > 1 || product.minOrderAmountMinor > 0 ? (
            <p className="text-[11px] font-semibold text-amber-800">
              {product.minOrderQty > 1 ? `Min ${product.minOrderQty} packs` : ''}
              {product.minOrderQty > 1 && product.minOrderAmountMinor > 0 ? ' · ' : ''}
              {product.minOrderAmountMinor > 0
                ? `Min order ${formatInrFromMinor(product.minOrderAmountMinor)}`
                : ''}
            </p>
          ) : null}

          {/* Price Row */}
          <div className="flex items-baseline gap-2 border-t border-[#E8D9C6]/70 pt-2.5">
            <span className="text-xl font-black tabular-nums text-[#101010]">
              {product.priceFormatted}
            </span>
            {product.mrpMinor && product.mrpMinor > product.priceMinor ? (
              <span className="text-xs font-semibold tabular-nums text-[#727373] line-through">
                {product.mrpFormatted}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Full-Width Terracotta CTA Pinned at Card Bottom */}
      <div className="px-4 pb-4 pt-1">
        {qty === 0 ? (
          <button
            type="button"
            disabled={product.stockQty <= 0}
            onClick={() => onAdd(product)}
            className="btn-terra inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold tracking-wide shadow-sm disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            {product.stockQty > 0 ? 'Add To Cart' : 'Out of Stock'}
          </button>
        ) : (
          <div className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-[#056340] bg-[#E7F4EE] px-2">
            <button
              type="button"
              onClick={() => onAdjust(product.id, -1)}
              aria-label={`Decrease quantity of ${product.name}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[#056340] shadow-sm hover:bg-[#056340] hover:text-white"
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
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#056340] text-white shadow-sm hover:bg-[#00422B]"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
