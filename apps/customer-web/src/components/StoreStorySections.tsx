'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CalendarCheck2,
  ChevronDown,
  Clock,
  Droplets,
  Leaf,
  MapPin,
  ReceiptText,
  ShieldCheck,
  Sunrise,
  ThermometerSnowflake,
} from 'lucide-react';
import { resolvePublicAsset } from '@/lib/env';
import type { FaqItemPublic } from '@/lib/store-api';

const FALLBACK_FAQS: Array<{ id: string; category: string; question: string; answer: string }> = [
  {
    id: 'faq-default-1',
    category: 'Daily Milk',
    question: 'What time does Organic HILLS™ deliver morning milk?',
    answer:
      'Our Gir cow A2 milk is milked at dawn, chilled within 2 hours, and delivered quietly to your doorstep between 5:30 AM and 7:30 AM every morning.',
  },
  {
    id: 'faq-default-2',
    category: 'Calendar & Pause',
    question: 'Can I pause deliveries or change litres when guests visit?',
    answer:
      'Yes! Open your Daily Milk Calendar anytime before the evening cutoff to add extra pouches, reduce quantity, or mark vacation leave days with zero penalty.',
  },
  {
    id: 'faq-default-3',
    category: 'Billing',
    question: 'How does monthly postpaid milk billing work?',
    answer:
      'You are billed only for the milk actually delivered to your home. View every delivery on your calendar and download an itemized PDF statement anytime from Help & Bills.',
  },
  {
    id: 'faq-default-4',
    category: 'Purity & Bilona',
    question: 'Is your A2 milk and desi bilona ghee free from preservatives?',
    answer:
      '100% pure, single-origin Gir farm milk and traditional wooden-bilona A2 ghee — zero preservatives, zero milk powder, and zero middlemen from our farm straight to your family.',
  },
  {
    id: 'faq-default-5',
    category: 'Delivery Coverage',
    question: 'How do I check if Organic HILLS™ delivers to my society or pincode?',
    answer:
      'Tap the Pincode pill in the header or visit our Delivery Areas page to check instant morning route availability by 6-digit pincode or live GPS.',
  },
];

export function HowDailyMilkWorksSection({ cutoffLabel }: { cutoffLabel: string }) {
  const steps = [
    {
      num: '01',
      icon: CalendarCheck2,
      title: 'Set Your Daily Plan',
      desc: 'Pick your preferred 1L, 2L, or 5L farm milk pouches and set a default morning quantity in seconds.',
    },
    {
      num: '02',
      icon: Clock,
      title: `Edit Before ${cutoffLabel}`,
      desc: 'Hosting guests or travelling out of town? Adjust tomorrow’s litres or mark leave days with one tap.',
    },
    {
      num: '03',
      icon: Sunrise,
      title: 'Chilled Sunrise Drop',
      desc: 'Wake up to pure, chilled farm milk at your doorstep by 7:30 AM — billed transparently once a month.',
    },
  ];

  return (
    <section className="rounded-3xl border border-[#E8D9C6] bg-white p-6 shadow-soft sm:p-8 lg:p-10">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div className="max-w-xl">
          <h2 className="oh-editorial-heading text-2xl sm:text-3xl">
            How Your Daily Farm Milk Works
          </h2>
          <p className="mt-1.5 text-sm text-[#727373]">
            Flexible like an app, pure like owning your own family dairy farm.
          </p>
        </div>
        <Link
          href="/milk-plan"
          className="btn-terra inline-flex shrink-0 items-center gap-2 self-start rounded-full px-5 py-2.5 text-xs font-bold shadow-soft md:self-auto sm:text-sm"
        >
          Open Milk Calendar
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="mt-7 grid grid-cols-1 gap-4 md:grid-cols-3">
        {steps.map((step) => {
          const Icon = step.icon;
          return (
            <div
              key={step.num}
              className="group relative rounded-2xl border border-[#EAE0D3] bg-[#FAF7F1] p-5 transition duration-300 hover:-translate-y-0.5 hover:border-[#A03315]/50 hover:bg-white hover:shadow-soft"
            >
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#FDF2EE] text-[#A03315] transition group-hover:bg-[#A03315] group-hover:text-white">
                  <Icon className="h-5 w-5" />
                </div>
                <span className="font-display text-2xl font-bold italic text-[#E8D9C6] group-hover:text-[#056340]/40">
                  {step.num}
                </span>
              </div>
              <h3 className="mt-4 font-display text-lg font-bold text-[#101010]">{step.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#4E4C4A] sm:text-sm">
                {step.desc}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function FarmPurityPromiseSection() {
  const pillars = [
    {
      icon: Droplets,
      title: 'Single-Origin Gir Farm Milk',
      desc: 'Sourced directly from our nurtured herd fed on natural green fodder — never pooled from anonymous brokers.',
    },
    {
      icon: ThermometerSnowflake,
      title: 'Chilled Within 2 Hours',
      desc: 'Rapid farm-side chilling locks in natural nutrition, creamy malai, and raw farm freshness without boiling away goodness.',
    },
    {
      icon: Leaf,
      title: 'Zero Preservatives or Additives',
      desc: 'No chemical stabilizers, no water dilution, and no artificial whitening — just honest, wholesome farm produce.',
    },
    {
      icon: ReceiptText,
      title: 'Honest Postpaid & Wallet Billing',
      desc: 'Track every delivered pouch, prepaid saver credit, and GST invoice clearly in one synced account.',
    },
  ];

  return (
    <section className="overflow-hidden rounded-3xl border border-[#EAE0D3] bg-[#F6EDE4]/70 shadow-soft">
      <div className="grid grid-cols-1 items-center lg:grid-cols-12">
        <div className="relative h-72 sm:h-96 lg:col-span-5 lg:h-full">
          <img
            src={resolvePublicAsset('/images/farm-purity-story.jpg')}
            alt="Golden desi bilona ghee, fresh farm milk, and organic vegetables"
            className="h-full w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#00422B]/80 via-transparent to-transparent" />
          <div className="absolute bottom-4 left-4 right-4 rounded-2xl border border-white/25 bg-[#00422B]/90 p-3.5 text-white backdrop-blur-md">
            <div className="flex items-center gap-2 text-xs font-bold text-[#E8C478]">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>|| सर्वे संतु निरामया ||</span>
            </div>
            <p className="mt-1 text-xs leading-snug text-emerald-50/90">
              &ldquo;May every family enjoy pure health.&rdquo; — Our founding promise on every
              morning bottle, ghee jar, and harvest basket.
            </p>
          </div>
        </div>

        <div className="p-6 sm:p-8 lg:col-span-7 lg:p-10">
          <h2 className="oh-editorial-heading text-2xl sm:text-4xl">
            From Open Pastures to Your Kitchen Table
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#4E4C4A]">
            Every drop of milk and jar of bilona ghee follows a strict cold chain with complete
            transparency — so what reaches your children is as pure as nature intended.
          </p>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {pillars.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.title}
                  className="rounded-2xl border border-[#E8D9C6] bg-white p-4 shadow-soft"
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#FDF2EE] text-[#A03315]">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="mt-3 text-sm font-extrabold text-[#101010]">{pillar.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#727373]">{pillar.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

export function HomeFaqAccordion({
  faqs,
  cutoffLabel = '7:00 PM',
}: {
  faqs: FaqItemPublic[];
  cutoffLabel?: string;
}) {
  const items = useMemo(() => (faqs.length > 0 ? faqs : FALLBACK_FAQS), [faqs]);
  const categories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const item of items) {
      const cat = (item.category ?? '').trim();
      if (cat && !seen.has(cat)) {
        seen.add(cat);
        list.push(cat);
      }
    }
    return list;
  }, [items]);

  const [activeCategory, setActiveCategory] = useState<string>('ALL');
  const visibleItems = useMemo(() => {
    const filtered =
      activeCategory === 'ALL'
        ? items
        : items.filter((item) => (item.category ?? '').trim() === activeCategory);
    return filtered.slice(0, 8);
  }, [items, activeCategory]);

  const [openId, setOpenId] = useState<string | null>(items[0]?.id ?? null);
  const hoverTimerRef = useRef<number | null>(null);

  const clearHoverTimer = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearHoverTimer();
  }, []);

  const handleCardPointerEnter = (
    e: React.PointerEvent<HTMLDivElement>,
    faqId: string,
  ) => {
    if (e.pointerType !== 'mouse') return;
    clearHoverTimer();
    hoverTimerRef.current = window.setTimeout(() => {
      setOpenId(faqId);
    }, 75);
  };

  // Sync open item when real catalog FAQs hydrate or category changes
  useEffect(() => {
    if (visibleItems.length === 0) return;
    setOpenId((prev) => {
      if (prev && visibleItems.some((item) => item.id === prev)) return prev;
      return visibleItems[0]?.id ?? null;
    });
  }, [visibleItems]);

  const shortCutoff = cutoffLabel.replace(/\s*IST$/i, '');

  const quickFacts = [
    {
      icon: Sunrise,
      title: '5:30 AM – 7:30 AM',
      subtitle: 'Quiet Morning Doorstep Window',
    },
    {
      icon: Clock,
      title: `Edit Before ${shortCutoff}`,
      subtitle: 'Pause Travel or Add Litres in 1 Tap',
    },
    {
      icon: ShieldCheck,
      title: 'Instant Resolution',
      subtitle: 'Damaged Pouch or Missing Item Care',
    },
  ];

  return (
    <section id="faqs" className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
      {/* Left 5-Column Deep Heritage Forest Concierge Card */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#003321] via-[#02442D] to-[#00291B] p-7 text-white shadow-elevated sm:p-9 lg:sticky lg:top-24 lg:col-span-5">
        <div
          className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[#E8C478]/[0.08] blur-3xl"
          aria-hidden="true"
        />

        <div className="relative space-y-6">
          <div>
            <h2 className="font-display text-3xl font-medium italic leading-[1.12] tracking-tight text-white sm:text-4xl">
              Frequently Asked Questions
            </h2>
          </div>

          {/* 3 Structured Quick-Reference Facts */}
          <div className="divide-y divide-white/10 rounded-2xl border border-white/12 bg-white/[0.06] backdrop-blur-sm">
            {quickFacts.map((fact) => {
              const Icon = fact.icon;
              return (
                <div key={fact.title} className="flex items-center gap-3.5 px-4 py-3.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E8C478]/35 bg-[#E8C478]/12 text-[#E8C478]">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 leading-tight">
                    <p className="text-sm font-bold text-white">{fact.title}</p>
                    <p className="mt-0.5 text-xs text-emerald-100/85">{fact.subtitle}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Direct Support Actions */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/support"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#E8C478] px-6 py-2.5 text-xs font-bold text-[#003321] shadow-md transition hover:bg-white sm:text-sm"
            >
              Contact Help Desk
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/delivery-areas"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/25 bg-white/[0.06] px-5 py-2.5 text-xs font-bold text-white backdrop-blur-sm transition hover:border-white/60 hover:bg-white/15 sm:text-sm"
            >
              <MapPin className="h-3.5 w-3.5 text-[#E8C478]" />
              Check Areas
            </Link>
          </div>
        </div>
      </div>

      {/* Right 7-Column Interactive Category Filter + Elevated Accordion Cards */}
      <div className="space-y-4 lg:col-span-7">
        {categories.length > 1 ? (
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setActiveCategory('ALL')}
              className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${
                activeCategory === 'ALL'
                  ? 'bg-[#00422B] text-white shadow-sm'
                  : 'border border-[#E5D9CA] bg-[#FAF7F1] text-[#3F3A35] hover:border-[#056340] hover:text-[#056340]'
              }`}
            >
              All ({items.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${
                  activeCategory === cat
                    ? 'bg-[#00422B] text-white shadow-sm'
                    : 'border border-[#E5D9CA] bg-[#FAF7F1] text-[#3F3A35] hover:border-[#056340] hover:text-[#056340]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        ) : null}

        <div className="space-y-3">
          {visibleItems.map((faq, idx) => {
            const isOpen = openId === faq.id;
            return (
              <div
                key={faq.id}
                onPointerEnter={(e) => handleCardPointerEnter(e, faq.id)}
                onPointerLeave={clearHoverTimer}
                className={`overflow-hidden rounded-2xl border transition-all duration-300 ease-out motion-reduce:transition-none ${
                  isOpen
                    ? 'border-[#056340]/40 border-l-[3.5px] border-l-[#056340] bg-[#FAF7F1] shadow-[0_8px_24px_-12px_rgba(0,66,43,0.16)]'
                    : 'border-[#E6DDD2] bg-white shadow-[0_2px_10px_rgba(35,26,19,0.03)] hover:border-[#056340]/35 hover:bg-[#FAF7F1]/60'
                }`}
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => {
                    clearHoverTimer();
                    setOpenId(isOpen ? null : faq.id);
                  }}
                  className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left sm:px-6 sm:py-5"
                >
                  <div className="flex items-start gap-3.5">
                    <span
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-display text-xs font-semibold italic transition-colors duration-200 ${
                        isOpen
                          ? 'bg-[#00422B] text-[#E8C478]'
                          : 'bg-[#F6EDE4] text-[#A03315]'
                      }`}
                    >
                      0{idx + 1}
                    </span>
                    <div>
                      {faq.category ? (
                        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#A03315]">
                          {faq.category}
                        </span>
                      ) : null}
                      <p className="mt-0.5 font-display text-base font-semibold leading-snug text-[#00422B] sm:text-lg">
                        {faq.question}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all duration-300 ease-out motion-reduce:transition-none ${
                      isOpen
                        ? 'rotate-180 bg-[#00422B] text-white'
                        : 'border border-[#E5D9CA] bg-[#FAF7F1] text-[#00422B]'
                    }`}
                  >
                    <ChevronDown className="h-4 w-4" />
                  </span>
                </button>
                <div
                  className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${
                    isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="border-t border-[#E6DDD2]/80 px-5 pb-5 pt-3.5 text-[13px] font-medium leading-relaxed text-[#2F2B27] sm:pl-[62px] sm:pr-6 sm:text-sm">
                      {faq.answer}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
