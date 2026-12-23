'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CalendarCheck2,
  Check,
  CheckCircle2,
  HeartHandshake,
  ReceiptText,
  ShieldCheck,
  Sprout,
} from 'lucide-react';
import { resolvePublicAsset } from '@/lib/env';
import { formatCutoffTime12h } from '@/lib/storefront-helpers';
import { useStore } from '@/components/StoreContext';
import { StoreShell } from '@/components/StoreChrome';
import { ImpactProofNumbersStrip } from '@/components/HomeSections';
import { AboutHeroVideo, FarmToDoorstepTimeline } from '@/components/AboutStoryClient';

const ORIGIN_COMPARISON = [
  {
    factor: 'Farm-to-Home Time',
    organicHills: 'Under 3 hours from 4:30 AM dawn milking to your doorstep',
    conventional: '36 to 72 hours across collection centres, tankers, and depots',
  },
  {
    factor: 'Herd & Milk Source',
    organicHills: '100% single-origin indigenous Gir cows on open green pastures',
    conventional: 'Mixed milk pooled from hundreds of untraceable commercial farms',
  },
  {
    factor: 'Chilling & Purity',
    organicHills: 'Rapid 4°C farm chilling with zero preservatives or milk powder',
    conventional: 'Repeated high-heat processing to extend retail shelf life',
  },
  {
    factor: 'Transparency & Billing',
    organicHills: 'Live delivery calendar, 1-tap travel pause, and itemized monthly bill',
    conventional: 'No batch origin visibility or flexible daily doorstep control',
  },
];

const FAMILY_COMMITMENTS = [
  {
    icon: Sprout,
    title: 'Ethical Gir Herd Care',
    body: 'Open sunlit pastures, clean drinking water, chemical-free fodder, and calf-first milking every morning.',
  },
  {
    icon: HeartHandshake,
    title: 'Zero Middlemen',
    body: 'Direct relationship between our Gir farm and your kitchen — never routed through brokers or milk tankers.',
  },
  {
    icon: CalendarCheck2,
    title: 'Effortless Pause Calendar',
    body: 'Hosting guests or travelling? Add extra litres or pause tomorrow’s drop in seconds with zero charges on paused days.',
  },
  {
    icon: ReceiptText,
    title: 'Honest Monthly Passbook',
    body: 'Every morning pouch, wallet top-up, and prepaid saver pack appears transparently in your synced statement.',
  },
];

export default function AboutUsPage() {
  const { catalog, catalogLoading } = useStore();
  const cutoffShort = formatCutoffTime12h(catalog?.operationalRules, false);
  const cutoffWithIst = formatCutoffTime12h(catalog?.operationalRules, true);

  return (
    <StoreShell mainClassName="w-full flex-1 bg-white">
      {/* Chapter 1: Full-Width Lightweight Sunrise Farm Video Hero + 4-Metric Standard Bar */}
      <AboutHeroVideo cutoffShort={cutoffShort} />

      {/* Chapter 2: Interactive 6-Stage Dawn-to-Doorstep Milk Journey Storyline */}
      <FarmToDoorstepTimeline />

      {/* Chapter 3: Single-Origin Farm vs. Typical Multi-Middleman Dairy */}
      <section className="w-full border-y border-[#EAE0D3] bg-[#FAF7F1] py-14 sm:py-20">
        <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="oh-editorial-heading text-3xl sm:text-4xl">
              Why Single-Origin Farm Milk Tastes Unmistakably Different
            </h2>
            <p className="mt-2.5 text-xs leading-relaxed text-[#52463D] sm:text-sm">
              When milk travels straight from one cared-for herd to your home before breakfast,
              nothing needs to be stripped out or added back in.
            </p>
          </div>

          <div className="mt-10 overflow-hidden rounded-3xl border border-[#E5D9C8] bg-white shadow-[0_14px_40px_-24px_rgba(35,26,19,0.14)]">
            <div className="hidden grid-cols-12 border-b border-[#EAE0D3] bg-[#003B26] px-6 py-3.5 text-[11px] font-bold uppercase tracking-wider text-white sm:grid">
              <div className="col-span-3">What Matters</div>
              <div className="col-span-5 text-[#E8C478]">Organic HILLS™ Gir Farm</div>
              <div className="col-span-4 text-emerald-100/70">Typical Commercial Dairy</div>
            </div>

            <div className="divide-y divide-[#EFE7DC]">
              {ORIGIN_COMPARISON.map((row) => (
                <div
                  key={row.factor}
                  className="grid grid-cols-1 gap-y-2.5 px-4 py-4 text-xs sm:grid-cols-12 sm:items-start sm:gap-x-4 sm:px-6 sm:py-5 sm:text-[13px]"
                >
                  <div className="font-extrabold text-[#161514] sm:col-span-3">
                    {row.factor}
                  </div>
                  <div className="space-y-1 sm:col-span-5">
                    <span className="inline-block rounded-full bg-[#E7F4EE] px-2.5 py-0.5 text-[10px] font-bold text-[#00422B] sm:hidden">
                      Organic HILLS™ Gir Farm
                    </span>
                    <div className="flex items-start gap-2 font-semibold text-[#00422B]">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#056340]" />
                      <span className="leading-snug">{row.organicHills}</span>
                    </div>
                  </div>
                  <div className="space-y-1 sm:col-span-4">
                    <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-[#7A7066] sm:hidden">
                      Typical Commercial Dairy
                    </span>
                    <p className="leading-snug text-[#6D6358]">{row.conventional}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Chapter 4: Heritage Craft — Traditional Vedic Wooden Bilona A2 Ghee */}
      <section className="w-full bg-white py-14 sm:py-20">
        <div className="mx-auto grid max-w-[1380px] grid-cols-1 items-center gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:gap-12">
          <div className="relative lg:col-span-6">
            <div className="overflow-hidden rounded-3xl border border-[#E5D9C8] bg-[#FAF7F1] shadow-[0_18px_46px_-24px_rgba(35,26,19,0.2)]">
              <img
                src={resolvePublicAsset('/images/bilona-story-illustration.jpg')}
                alt="Traditional wooden bilona churning whole Gir cow curd at dawn"
                className="aspect-[4/3] w-full object-cover"
              />
            </div>

            {/* Subtle Studio Ghee Jar Inset */}
            <div className="mt-4 flex items-center gap-3.5 rounded-2xl border border-[#E5D9C8] bg-[#FAF7F1] p-3 shadow-sm sm:absolute sm:-bottom-5 sm:right-5 sm:mt-0 sm:max-w-xs sm:bg-white/95 sm:backdrop-blur-md">
              <img
                src={resolvePublicAsset('/images/product-a2-ghee.jpg')}
                alt="Pure A2 Gir Cow Bilona Ghee 500 ml glass jar"
                className="h-14 w-16 shrink-0 rounded-xl object-cover"
              />
              <div className="min-w-0">
                <p className="font-display text-sm font-medium italic text-[#00422B]">
                  Pure A2 Bilona Ghee
                </p>
                <p className="text-[11px] font-medium text-[#5A4E44]">
                  ~30L Gir milk hand-churned per 1L jar
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-5 lg:col-span-6">
            <h2 className="oh-editorial-heading text-3xl sm:text-4xl">
              The Timeless Discipline of Vedic Bilona
            </h2>
            <p className="text-sm leading-relaxed text-[#4A4038]">
              Unlike industrial cream-separated ghee, every jar of Organic HILLS™ A2 Ghee begins
              with whole Gir cow milk set naturally overnight into clay-pot curd. At dawn, the curd
              is churned slowly with a wooden bilona to release cultured white butter (makkhan),
              then gently simmered until rich, granular golden ghee emerges.
            </p>

            <ul className="space-y-2.5 border-y border-[#EAE0D3] py-4 text-[13px] font-medium text-[#1E352B]">
              {[
                'Whole A2 milk cultured naturally overnight — never raw cream separation',
                'Slow bi-directional wooden bilona churning in small morning batches',
                'Zero artificial colour, synthetic aroma, or vegetable fat',
                'Sealed fresh in glass jars for lasting roasted aroma and purity',
              ].map((pt) => (
                <li key={pt} className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#056340]" />
                  <span className="leading-snug">{pt}</span>
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/a2-ghee"
                className="btn-terra inline-flex min-h-[46px] items-center gap-2 rounded-full px-6 py-2.5 text-xs font-bold shadow-sm sm:text-sm"
              >
                Explore Pure A2 Bilona Ghee
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/shop"
                className="inline-flex min-h-[46px] items-center gap-1.5 rounded-full border border-[#056340]/45 bg-white px-5 py-2.5 text-xs font-bold text-[#056340] transition hover:border-[#056340] hover:bg-[#056340] hover:text-white sm:text-sm"
              >
                Browse Farm Store
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Chapter 5: Live Platform Proof Numbers Strip */}
      <ImpactProofNumbersStrip
        cutoffLabel={cutoffWithIst}
        cutoffHourIst={catalog?.operationalRules.cutoffHourIst}
        cutoffMinuteIst={catalog?.operationalRules.cutoffMinuteIst}
        liveStats={catalog?.liveStats}
        fallbackProductCount={
          (catalog?.products.length ?? 0) + (catalog?.milkPouches.length ?? 0)
        }
        loading={catalogLoading}
      />

      {/* Chapter 6: 4 Honest Family Commitments + Closing Invitation */}
      <section className="w-full bg-[#FAF7F1] py-14 sm:py-20">
        <div className="mx-auto max-w-[1380px] space-y-12 px-4 sm:px-6">
          <div className="space-y-8">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="oh-editorial-heading text-3xl sm:text-4xl">
                Our Four Commitments to Every Household
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {FAMILY_COMMITMENTS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-2xl border border-[#EAE0D3] bg-white p-6 transition duration-300 hover:-translate-y-0.5 hover:border-[#C9B39B] hover:shadow-soft"
                  >
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#E7F4EE] text-[#056340]">
                      <Icon className="h-5 w-5" />
                    </span>
                    <h3 className="mt-4 font-display text-lg font-medium text-[#00422B]">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#52463D]">{item.body}</p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sculpted Deep-Forest Closing Invitation */}
          <div className="relative overflow-hidden rounded-3xl border border-[#0D5239] bg-gradient-to-br from-[#003F29] via-[#013422] to-[#002618] p-8 text-white shadow-[0_22px_50px_-24px_rgba(0,45,28,0.58)] sm:p-12">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-[#E8C478]/12 blur-3xl"
            />
            <div className="relative z-10 flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
              <div className="max-w-2xl space-y-2.5">
                <h2 className="font-display text-2xl font-medium italic text-white sm:text-4xl">
                  Bring Pure Farm Mornings to Your Home
                </h2>
                <p className="text-xs leading-relaxed text-emerald-100/85 sm:text-sm">
                  Check whether our 5:30 AM – 7:30 AM chilled route already serves your society,
                  configure your daily A2 milk calendar, or read stories from neighbourhood
                  families.
                </p>
              </div>
              <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                <Link
                  href="/delivery-areas"
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#F7E8C8] px-6 py-2.5 text-xs font-extrabold text-[#003321] shadow-sm transition hover:bg-white sm:w-auto sm:text-sm"
                >
                  Check Delivery Area
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/milk-plan"
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-5 py-2.5 text-xs font-bold text-white backdrop-blur-sm transition hover:bg-white/20 sm:w-auto sm:text-sm"
                >
                  Daily Milk Calendar
                </Link>
                <Link
                  href="/reviews"
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-1.5 rounded-full border border-white/25 bg-transparent px-5 py-2.5 text-xs font-bold text-emerald-100 transition hover:bg-white/15 hover:text-white sm:w-auto sm:text-sm"
                >
                  <ShieldCheck className="h-4 w-4 text-[#E8C478]" />
                  Family Reviews
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </StoreShell>
  );
}
