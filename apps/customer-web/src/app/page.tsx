'use client';

import React, { useEffect, useState } from 'react';
import { storeApi, type PublicCatalogProduct, type PublicReviewItem } from '@/lib/store-api';
import { formatCutoffTime12h } from '@/lib/storefront-helpers';
import { useStore } from '@/components/StoreContext';
import { StoreShell } from '@/components/StoreChrome';
import {
  A2GheeEditorialSplitSection,
  BrandPromiseMarqueeRibbon,
  DualPromoSpotlightCards,
  EssentialsCarouselSection,
  HeroBannerCarousel,
  ImpactProofNumbersStrip,
  InteractiveFarmBasketBuilder,
  MilkSubscriptionSpotlightSection,
  VoicesCustomerStoryCarousel,
  WayOfLifeCategoryGrid,
  WherePurityMeetsCareSection,
  WhyChoosePillarsSection,
} from '@/components/HomeSections';
import {
  CustomerReviewsSection,
  PrepaidSaverPacksSection,
  ProductDetailModal,
} from '@/components/StoreV3Widgets';
import { HomeFaqAccordion } from '@/components/StoreStorySections';

export default function CustomerStorefrontPage() {
  const {
    catalog,
    catalogLoading,
    catalogError,
    user,
    setUser,
    locale,
    checkedPincode,
    cart,
    adjustCart,
    wishlistIds,
    toggleWishlist,
    openAuthModal,
    openPincodeModal,
    openCart,
  } = useStore();

  const [detailProduct, setDetailProduct] = useState<PublicCatalogProduct | null>(null);
  const [packNotice, setPackNotice] = useState<string | null>(null);
  const [publicReviews, setPublicReviews] = useState<PublicReviewItem[]>([]);

  const cutoffLabel = formatCutoffTime12h(catalog?.operationalRules, true);

  useEffect(() => {
    let cancelled = false;
    storeApi
      .getPublicReviews({ limit: 8 })
      .then((res) => {
        if (!cancelled && Array.isArray(res.items)) {
          setPublicReviews(res.items);
        }
      })
      .catch(() => {
        // Non-blocking review spotlight hydration
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleAddToCart = (product: PublicCatalogProduct) => {
    adjustCart(product.id, product.minOrderQty, product.minOrderQty);
  };

  const handleAddBundleToCart = (items: PublicCatalogProduct[]) => {
    for (const item of items) {
      adjustCart(item.id, item.minOrderQty, item.minOrderQty);
    }
    openCart();
  };

  return (
    <StoreShell mainClassName="w-full flex-1 bg-white">
      {/* Maintenance Notice Banner */}
      {catalog?.businessProfile?.maintenanceMode ? (
        <div className="w-full border-b border-amber-300 bg-amber-50">
          <div className="mx-auto max-w-[1380px] px-4 py-3 text-xs font-semibold text-amber-950 sm:px-6 sm:text-sm">
            Scheduled Maintenance in Progress — You can browse our farm catalog right now. New
            orders and milk plan edits will reopen shortly, while scheduled morning milk deliveries
            continue as normal.
          </div>
        </div>
      ) : null}

      {/* 1. Full-Bleed Edge-to-Edge Hero Carousel */}
      <HeroBannerCarousel
        banners={catalog?.banners ?? []}
        cutoffLabel={cutoffLabel}
        checkedPincode={checkedPincode}
        onOpenPincodeModal={openPincodeModal}
        onSelectTargetProduct={(productId) => {
          const target = catalog?.products.find((p) => p.id === productId);
          if (target) setDetailProduct(target);
        }}
      />

      {/* Non-blocking System / Pack Notices */}
      {packNotice ? (
        <div className="mx-auto max-w-[1380px] px-4 pt-6 sm:px-6">
          <div className="rounded-2xl border border-[#056340]/30 bg-[#E7F4EE] px-5 py-3.5 text-sm font-bold text-[#00422B] shadow-soft">
            {packNotice}
          </div>
        </div>
      ) : null}

      {catalogError ? (
        <div className="mx-auto max-w-[1380px] px-4 pt-6 sm:px-6">
          <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-3.5 text-sm font-medium text-hills-danger">
            {catalogError}
          </div>
        </div>
      ) : null}

      {/* 2. Our Farm's Finest Essentials Carousel (#FFFFFF) */}
      <EssentialsCarouselSection
        products={catalog?.products ?? []}
        milkPouches={catalog?.milkPouches ?? []}
        loading={catalogLoading}
        cart={cart}
        wishlistIds={wishlistIds}
        onOpenDetail={setDetailProduct}
        onToggleWishlist={(id) => void toggleWishlist(id)}
        onAddToCart={handleAddToCart}
        onAdjustCart={(id, delta) => adjustCart(id, delta)}
      />

      {/* 3. Explore the Organic HILLS™ Way of Life — Warm Ivory (#FFFFF0) */}
      <WayOfLifeCategoryGrid milkPouches={catalog?.milkPouches ?? []} />

      {/* 4. Where Purity Meets Daily Care — Tabbed Carousel (#FFFFFF) */}
      <WherePurityMeetsCareSection
        products={catalog?.products ?? []}
        cart={cart}
        wishlistIds={wishlistIds}
        userSignedIn={Boolean(user)}
        onRequireAuth={() => openAuthModal({ step: 'PHONE' })}
        onOpenDetail={setDetailProduct}
        onToggleWishlist={(id) => void toggleWishlist(id)}
        onAddToCart={handleAddToCart}
        onAdjustCart={(id, delta) => adjustCart(id, delta)}
      />

      {/* 5. Why Choose Organic HILLS™? — 4 Terracotta Pillars */}
      <WhyChoosePillarsSection />

      {/* 6. A2 Ghee & Dairy Collection Editorial Split — Soft Apricot Peach (#FFF0E0) */}
      <A2GheeEditorialSplitSection
        products={catalog?.products ?? []}
        cart={cart}
        onOpenDetail={setDetailProduct}
        onAddToCart={handleAddToCart}
      />

      {/* 7. Full-Bleed Forest Green Marquee Ribbon (#056340) */}
      <BrandPromiseMarqueeRibbon cutoffLabel={cutoffLabel} />

      {/* 8. Daily A2 Milk Subscription Spotlight Card */}
      <MilkSubscriptionSpotlightSection
        milkPouches={catalog?.milkPouches ?? []}
        cutoffLabel={cutoffLabel}
      />

      {/* 9. Live Platform Metrics Strip */}
      <ImpactProofNumbersStrip
        cutoffLabel={cutoffLabel}
        cutoffHourIst={catalog?.operationalRules.cutoffHourIst}
        cutoffMinuteIst={catalog?.operationalRules.cutoffMinuteIst}
        liveStats={catalog?.liveStats}
        fallbackProductCount={
          (catalog?.products.length ?? 0) + (catalog?.milkPouches.length ?? 0)
        }
        loading={catalogLoading}
      />

      {/* 10. Dual Promotional Spotlight Cards */}
      <DualPromoSpotlightCards />

      {/* 10b. Live Prepaid Milk Saver Packs (when configured by Super Admin) */}
      {catalog?.prepaidPacks && catalog.prepaidPacks.length > 0 ? (
        <section className="w-full border-y border-[#EFE7DC] bg-[#FAF7F1] py-14 sm:py-20">
          <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
            <PrepaidSaverPacksSection
              packs={catalog.prepaidPacks}
              user={user}
              locale={locale}
              onRequireAuth={() => openAuthModal({ step: 'PHONE' })}
              onPurchased={(msg, newBalanceMinor) => {
                setPackNotice(msg);
                setUser((prev) =>
                  prev && prev.customerProfile
                    ? {
                        ...prev,
                        customerProfile: {
                          ...prev.customerProfile,
                          balanceMinor: newBalanceMinor,
                        },
                      }
                    : prev,
                );
              }}
            />
          </div>
        </section>
      ) : null}

      {/* 11. Interactive "Create Your Own Farm Basket" Bundle Builder */}
      <InteractiveFarmBasketBuilder
        products={catalog?.products ?? []}
        onAddBundleToCart={handleAddBundleToCart}
      />

      {/* 12. The Voices of Organic HILLS™ Story Carousel */}
      <VoicesCustomerStoryCarousel reviews={publicReviews} />

      {/* 13. Verified Customer Reviews Grid & Write Review */}
      <section className="w-full bg-white py-14 sm:py-20">
        <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
          <CustomerReviewsSection
            user={user}
            products={catalog?.products ?? []}
            onSelectProduct={(productId) => {
              const found = catalog?.products.find((p) => p.id === productId);
              if (found) setDetailProduct(found);
            }}
            onRequireAuth={() => openAuthModal({ step: 'PHONE' })}
          />
        </div>
      </section>

      {/* 14. Asymmetric 2-Column Frequently Asked Questions */}
      <section className="w-full border-t border-[#EFE7DC] bg-[#FAF7F1] py-14 sm:py-20">
        <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
          <HomeFaqAccordion faqs={catalog?.faqs ?? []} />
        </div>
      </section>

      {/* Editorial Product Detail Modal */}
      <ProductDetailModal
        product={detailProduct}
        wishlisted={detailProduct ? wishlistIds.includes(detailProduct.id) : false}
        cartQty={detailProduct ? cart[detailProduct.id] ?? 0 : 0}
        freeDeliveryThresholdMinor={catalog?.businessProfile?.freeDeliveryThresholdMinor ?? 50000}
        onToggleWishlist={(id) => void toggleWishlist(id)}
        onAddToCart={handleAddToCart}
        onAdjustCart={(id, delta) => adjustCart(id, delta)}
        onClose={() => setDetailProduct(null)}
      />
    </StoreShell>
  );
}
