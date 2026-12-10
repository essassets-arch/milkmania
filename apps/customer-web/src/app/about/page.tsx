'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Leaf, ShieldCheck, Sparkles } from 'lucide-react';
import { resolvePublicAsset } from '@/lib/env';
import { formatCutoffTime12h } from '@/lib/storefront-helpers';
import { useStore } from '@/components/StoreContext';
import { StoreShell } from '@/components/StoreChrome';
import {
  BrandPromiseMarqueeRibbon,
  ImpactProofNumbersStrip,
  WhyChoosePillarsSection,
} from '@/components/HomeSections';
import { FarmPurityPromiseSection } from '@/components/StoreStorySections';

export default function AboutUsPage() {
  const { catalog, catalogLoading } = useStore();
  const cutoffLabel = formatCutoffTime12h(catalog?.operationalRules, true);

  return (
    <StoreShell mainClassName="w-full flex-1 bg-white">
      {/* Editorial Farm Story Hero */}
      <section className="relative w-full overflow-hidden bg-[#FAF7F1]">
        <div className="mx-auto grid max-w-[1380px] grid-cols-1 items-center gap-8 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-12 lg:gap-12">
          <div className="space-y-5 lg:col-span-6">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#056340]/20 bg-white px-3.5 py-1 text-xs font-bold text-[#056340]">
              <Leaf className="h-3.5 w-3.5" />
              || सर्वे संतु निरामया || · Our Farm Story
            </span>
            <h1 className="oh-editorial-heading text-3xl leading-[1.15] sm:text-5xl">
              Pure Indian Dairy, Born on Open Pastures — Never a Factory
            </h1>
            <p className="text-sm leading-relaxed text-[#4E4C4A] sm:text-base">
              Organic HILLS™ began with a simple family conviction: children deserve milk and ghee
              that taste and nourish the way nature intended. By caring directly for our indigenous
              Gir herd and maintaining a rapid farm-to-doorstep cold chain, we remove middlemen and
              deliver complete purity every single morning.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/milk-plan"
                className="btn-terra inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-bold shadow-soft"
              >
                Start Daily Milk Plan
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/shop"
                className="inline-flex items-center gap-2 rounded-full border border-[#056340] bg-white px-6 py-3 text-sm font-bold text-[#056340] transition hover:bg-[#056340] hover:text-white"
              >
                Explore Farm Store
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-3xl border border-[#A03315]/35 bg-white shadow-elevated">
              <img
                src={resolvePublicAsset('/images/hero-farm-morning.jpg')}
                alt="Organic HILLS Gir cow farm at golden sunrise"
                className="aspect-[16/10] w-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 4 Core Pillars */}
      <WhyChoosePillarsSection />

      {/* Vedic Bilona Story Split on Soft Warm Sand */}
      <section className="w-full bg-[#F6EDE4] py-14 sm:py-20">
        <div className="mx-auto grid max-w-[1380px] grid-cols-1 items-center gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:gap-12">
          <div className="order-2 lg:order-1 lg:col-span-6">
            <div className="overflow-hidden rounded-3xl border border-[#A03315]/35 bg-white shadow-elevated">
              <img
                src={resolvePublicAsset('/images/bilona-story-illustration.jpg')}
                alt="Hand-churning cultured A2 curd with wooden bilona"
                className="aspect-[4/3] w-full object-cover"
              />
            </div>
          </div>

          <div className="order-1 space-y-5 lg:order-2 lg:col-span-6">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#A03315] shadow-sm">
              <Sparkles className="h-3.5 w-3.5" />
              Traditional Craftsmanship
            </span>
            <h2 className="oh-editorial-heading text-3xl sm:text-4xl">
              The Timeless Discipline of Vedic Bilona
            </h2>
            <p className="text-sm leading-relaxed text-[#4E4C4A]">
              Unlike industrial cream-separated ghee, every jar of Organic HILLS™ A2 Ghee starts
              with whole Gir cow milk set naturally into curd. At dawn, the curd is churned slowly
              with a traditional wooden bilona to release cultured white butter (makkhan), which is
              then gently simmered until rich, granular golden ghee appears.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[
                'Whole A2 milk cultured naturally overnight',
                'Slow wooden bilona churning in small batches',
                'Zero artificial colour, essence, or vegetable fat',
                'Packed in food-safe jars with batch traceability',
              ].map((pt) => (
                <div
                  key={pt}
                  className="flex items-start gap-2 rounded-2xl border border-[#A03315]/20 bg-white/85 px-3.5 py-3 text-xs font-semibold text-[#101010]"
                >
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#056340]" />
                  <span>{pt}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Full-Bleed Green Marquee */}
      <BrandPromiseMarqueeRibbon cutoffLabel={cutoffLabel} />

      {/* Farm Purity Cold-Chain Story */}
      <section className="mx-auto max-w-[1380px] px-4 py-14 sm:px-6 sm:py-20">
        <FarmPurityPromiseSection />
      </section>

      {/* Live Platform Metrics Strip */}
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

      {/* Final Invitation */}
      <section className="w-full border-t border-[#EFE7DC] bg-[#FAF7F1] py-14 sm:py-16">
        <div className="mx-auto max-w-3xl space-y-4 px-4 text-center sm:px-6">
          <h2 className="oh-editorial-heading text-3xl sm:text-4xl">
            Bring Pure Farm Mornings to Your Home
          </h2>
          <p className="text-sm text-[#727373]">
            Check whether our early-morning route already serves your neighbourhood or start your
            customized daily milk calendar today.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link
              href="/delivery-areas"
              className="btn-terra inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-bold shadow-soft"
            >
              Check Your Pincode
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/reviews"
              className="inline-flex items-center gap-2 rounded-full border border-[#056340] bg-white px-6 py-3 text-sm font-bold text-[#056340] transition hover:bg-[#056340] hover:text-white"
            >
              Read Customer Reviews
            </Link>
          </div>
        </div>
      </section>
    </StoreShell>
  );
}
