'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CalendarCheck2,
  ChevronDown,
  Clock,
  Droplets,
  HelpCircle,
  Leaf,
  ReceiptText,
  ShieldCheck,
  Sparkles,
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
      'Our farm milk is milked at dawn, chilled immediately, and delivered quietly to your doorstep between 5:30 AM and 7:30 AM every morning.',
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
      'You are billed only for the milk actually delivered to your home. View every delivery in your monthly calendar and download an itemized PDF statement anytime from Help & Bills.',
  },
  {
    id: 'faq-default-4',
    category: 'Quality',
    question: 'Is your milk and desi ghee free from preservatives and adulteration?',
    answer:
      '100% pure, single-origin Gir farm milk and traditional bilona A2 ghee — zero preservatives, zero powdered milk, and zero middlemen from our farm straight to your family.',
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
    <section className="rounded-4xl border border-hills-border bg-white p-6 shadow-soft sm:p-8 lg:p-10">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div className="max-w-xl">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-hills-green-soft px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-hills-forest">
            <Sparkles className="h-3.5 w-3.5 text-hills-green" />
            Effortless Morning Ritual
          </span>
          <h2 className="mt-2 font-display text-2xl font-bold text-hills-text sm:text-3xl">
            How Your Daily Farm Milk Works
          </h2>
          <p className="mt-1.5 text-sm text-hills-secondary">
            Flexible like an app, pure like owning your own family dairy farm.
          </p>
        </div>
        <Link
          href="/milk-plan"
          className="inline-flex shrink-0 items-center gap-2 self-start rounded-2xl bg-hills-forest px-5 py-2.5 text-xs font-bold text-white shadow-soft transition hover:bg-hills-green md:self-auto sm:text-sm"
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
              className="group relative rounded-3xl border border-hills-border/90 bg-hills-canvas/60 p-5 transition duration-300 hover:-translate-y-0.5 hover:border-hills-green/40 hover:bg-white hover:shadow-soft"
            >
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-hills-green-soft text-hills-green transition group-hover:bg-hills-green group-hover:text-white">
                  <Icon className="h-5 w-5" />
                </div>
                <span className="font-display text-2xl font-bold text-hills-border group-hover:text-hills-green/35">
                  {step.num}
                </span>
              </div>
              <h3 className="mt-4 font-display text-lg font-bold text-hills-text">{step.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-hills-secondary sm:text-sm">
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
    <section className="overflow-hidden rounded-4xl border border-hills-border bg-gradient-to-br from-hills-cream via-white to-hills-green-soft/40 shadow-soft">
      <div className="grid grid-cols-1 items-center lg:grid-cols-12">
        {/* Editorial Photography Column */}
        <div className="relative h-72 sm:h-96 lg:col-span-5 lg:h-full">
          <img
            src={resolvePublicAsset('/images/farm-purity-story.jpg')}
            alt="Golden desi bilona ghee, fresh farm milk, and organic vegetables"
            className="h-full w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-hills-forest/70 via-transparent to-transparent lg:bg-gradient-to-r lg:from-transparent lg:via-transparent lg:to-black/10" />
          <div className="absolute bottom-4 left-4 right-4 rounded-2xl border border-white/25 bg-hills-forest/85 p-3.5 text-white backdrop-blur-md">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>|| सर्वे संतु निरामया ||</span>
            </div>
            <p className="mt-1 text-xs leading-snug text-emerald-50/90">
              &ldquo;May every family enjoy pure health.&rdquo; — Our founding promise on every
              morning bottle, ghee jar, and harvest basket.
            </p>
          </div>
        </div>

        {/* Pillars Column */}
        <div className="p-6 sm:p-8 lg:col-span-7 lg:p-10">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-hills-gold-soft px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-hills-brown">
            <Leaf className="h-3.5 w-3.5 text-hills-accent" />
            Our Farm Purity Promise
          </span>
          <h2 className="mt-2 font-display text-2xl font-bold text-hills-text sm:text-3xl">
            From Open Pastures to Your Kitchen Table
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-hills-secondary">
            Every drop of milk and jar of bilona ghee follows a strict cold chain with complete
            transparency — so what reaches your children is as pure as nature intended.
          </p>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {pillars.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.title}
                  className="rounded-2xl border border-hills-border/80 bg-white/90 p-4 shadow-soft"
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-hills-green-soft text-hills-green">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="mt-3 text-sm font-extrabold text-hills-text">{pillar.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-hills-secondary">{pillar.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

export function HomeFaqAccordion({ faqs }: { faqs: FaqItemPublic[] }) {
  const items = faqs.length > 0 ? faqs : FALLBACK_FAQS;
  const [openId, setOpenId] = useState<string | null>(items[0]?.id ?? null);

  return (
    <section id="faqs" className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-hills-cream px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-hills-brown">
            <HelpCircle className="h-3.5 w-3.5 text-hills-green" />
            Common Questions
          </span>
          <h2 className="mt-2 font-display text-2xl font-bold text-hills-text sm:text-3xl">
            Everything You&apos;d Like to Know
          </h2>
        </div>
        <Link
          href="/support"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-hills-green hover:underline sm:text-sm"
        >
          Visit Full Help Desk &amp; Policies
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {items.slice(0, 8).map((faq) => {
          const isOpen = openId === faq.id;
          return (
            <div
              key={faq.id}
              className={`rounded-2xl border transition ${
                isOpen
                  ? 'border-hills-green/40 bg-white shadow-soft'
                  : 'border-hills-border bg-white/80 hover:border-hills-green/30'
              }`}
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenId(isOpen ? null : faq.id)}
                className="flex w-full items-start justify-between gap-3 px-5 py-4 text-left"
              >
                <div>
                  {faq.category ? (
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-hills-green">
                      {faq.category}
                    </span>
                  ) : null}
                  <p className="mt-0.5 text-sm font-bold text-hills-text">{faq.question}</p>
                </div>
                <ChevronDown
                  className={`mt-1 h-4 w-4 shrink-0 text-hills-muted transition-transform duration-200 ${
                    isOpen ? 'rotate-180 text-hills-green' : ''
                  }`}
                />
              </button>
              {isOpen ? (
                <div className="border-t border-hills-border/70 px-5 pb-4 pt-3 text-xs leading-relaxed text-hills-secondary sm:text-sm">
                  {faq.answer}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
