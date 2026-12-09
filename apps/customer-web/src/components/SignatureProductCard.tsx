'use client';

import React from 'react';
import { Heart, Leaf, Minus, Plus, Star } from 'lucide-react';
import { formatInrFromMinor } from '@milkmania/shared';
import { resolveStoreMediaUrl } from '@/lib/env';
import type { PublicCatalogProduct } from '@/lib/store-api';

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
  const imgSrc = resolveStoreMediaUrl(product.imageUrl);
  const hasDiscount =
    Boolean(product.mrpMinor && product.mrpMinor > product.priceMinor) &&
    Boolean(product.discountPercent && product.discountPercent > 0);

  return (
    <article
      className={`group flex flex-col justify-between overflow-hidden rounded-2xl border border-[#A03315]/75 bg-white shadow-soft transition duration-300 hover:-translate-y-1 hover:shadow-elevated ${className}`}
    >
      <div>
        {/* Square Studio Product Frame */}
        <div className="relative aspect-square w-full overflow-hidden bg-gradient-to-b from-[#EFE3D4] to-[#E5D3BD]">
          <button
            type="button"
            onClick={() => onOpenDetail(product)}
            className="block h-full w-full text-left"
          >
            {imgSrc ? (
              <img
                src={imgSrc}
                alt={product.name}
                className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-6 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white/80 text-[#056340] shadow-sm">
                  <Leaf className="h-7 w-7" />
                </div>
                <span className="font-display text-sm font-medium italic text-[#056340]">
                  {product.categoryLabel}
                </span>
              </div>
            )}
          </button>

          {/* Subtle curved bottom studio wave */}
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-3 rounded-t-[100%] bg-white"
            aria-hidden="true"
          />

          {/* Discount pill */}
          {hasDiscount ? (
            <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-[#056340] px-2.5 py-1 text-[10px] font-extrabold tracking-wide text-white shadow-sm">
              {product.discountPercent}% OFF
            </span>
          ) : null}

          {/* Sold-out pill */}
          {product.stockQty <= 0 ? (
            <span className="pointer-events-none absolute bottom-5 left-3 rounded-full bg-[#4A3525]/90 px-2.5 py-1 text-[10px] font-bold text-amber-100 backdrop-blur-sm">
              Restocking Soon
            </span>
          ) : null}

          {/* Wishlist Heart */}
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
                ? 'bg-red-50 text-red-600 ring-1 ring-red-200'
                : 'bg-white/90 text-hills-muted hover:bg-white hover:text-[#A03315]'
            }`}
          >
            <Heart className={`h-4 w-4 ${isSaved ? 'fill-current' : ''}`} />
          </button>
        </div>

        {/* Product Details */}
        <div className="space-y-2.5 px-4 pb-3 pt-2">
          <button
            type="button"
            onClick={() => onOpenDetail(product)}
            className="block w-full text-left"
          >
            <h3 className="oh-editorial-heading line-clamp-1 text-[18px] leading-snug group-hover:text-[#A03315]">
              {product.name}
            </h3>
            <p className="mt-1 line-clamp-1 text-xs text-hills-secondary">
              {product.description || `Pure farm-fresh ${product.categoryLabel.toLowerCase()} from Organic HILLS™`}
            </p>
          </button>

          {/* Inline Pack/Variant Chip + Rating */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="inline-flex items-center rounded-full border border-[#056340] bg-[#FFFFF0] px-2.5 py-0.5 text-[11px] font-semibold text-[#056340]">
              {product.unitLabel}
            </span>
            {(product.reviewCount ?? 0) > 0 ? (
              <button
                type="button"
                onClick={() => onOpenDetail(product)}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#101010]"
              >
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                <span className="tabular-nums">{(product.averageRating ?? 0).toFixed(1)}</span>
                <span className="font-medium text-hills-muted tabular-nums">
                  ({product.reviewCount})
                </span>
              </button>
            ) : (
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#A03315]/80">
                {product.categoryLabel}
              </span>
            )}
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
          <div className="flex items-baseline gap-2 pt-0.5">
            <span className="text-lg font-extrabold tabular-nums text-[#101010]">
              {product.priceFormatted}
            </span>
            {product.mrpMinor && product.mrpMinor > product.priceMinor ? (
              <span className="text-xs font-medium tabular-nums text-[#727373] line-through">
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
            className="btn-terra min-h-[42px] w-full rounded-lg px-4 py-2 text-xs font-bold tracking-wide disabled:cursor-not-allowed disabled:opacity-45"
          >
            {product.stockQty > 0 ? 'Add To Cart' : 'Out of Stock'}
          </button>
        ) : (
          <div className="flex min-h-[42px] w-full items-center justify-between rounded-lg border border-[#056340] bg-[#E7F4EE] px-2">
            <button
              type="button"
              onClick={() => onAdjust(product.id, -1)}
              aria-label={`Decrease quantity of ${product.name}`}
              className="flex h-8 w-8 items-center justify-center rounded-md bg-white text-[#056340] shadow-sm hover:bg-[#056340] hover:text-white"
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
              className="flex h-8 w-8 items-center justify-center rounded-md bg-[#056340] text-white shadow-sm hover:bg-[#00422B]"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
