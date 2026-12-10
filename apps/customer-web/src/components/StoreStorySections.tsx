'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CalendarCheck2,
  Clock,
  Droplets,
  HelpCircle,
  Leaf,
  Minus,
  Plus,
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
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F4EE] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#056340]">
            <Sparkles className="h-3.5 w-3.5 text-[#056340]" />
            Effortless Morning Ritual
          </span>
          <h2 className="oh-editorial-heading mt-2 text-2xl sm:text-3xl">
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
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#A03315] shadow-sm">
            <Leaf className="h-3.5 w-3.5 text-[#056340]" />
            Our Farm Purity Promise
          </span>
          <h2 className="oh-editorial-heading mt-2.5 text-2xl sm:text-4xl">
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

export function HomeFaqAccordion({ faqs }: { faqs: FaqItemPublic[] }) {
  const items = faqs.length > 0 ? faqs : FALLBACK_FAQS;
  const [openId, setOpenId] = useState<string | null>(items[0]?.id ?? null);

  return (
    <section id="faqs" className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-12">
      {/* Left 4-Column Sticky Editorial Title + Concierge Card */}
      <div className="space-y-5 lg:sticky lg:top-24 lg:col-span-4">
        <div className="space-y-2.5">
          <span className="oh-eyebrow">
            <HelpCircle className="h-3.5 w-3.5" />
            Common Questions
          </span>
          <h2 className="oh-editorial-heading text-3xl leading-[1.15] sm:text-[40px]">
            Frequently Asked Questions
          </h2>
          <p className="text-xs leading-relaxed text-[#3F3A35] sm:text-sm">
            Everything you need to know about sunrise milk deliveries, pausing your calendar, A2
            bilona ghee batches, and monthly billing.
          </p>
        </div>

        <div className="rounded-2xl border border-[#EAE0D3] bg-[#FAF7F1] p-5 shadow-soft">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#00422B]">
            Farm Support Concierge
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-[#3F3A35]">
            Need help setting up your daily delivery calendar or checking pincode availability? Our
            team responds promptly every day.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Link
              href="/support"
              className="btn-terra inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-bold shadow-sm"
            >
              Contact Help Desk
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/delivery-areas"
              className="inline-flex items-center gap-1 text-xs font-bold text-[#056340] underline decoration-[#056340]/40 underline-offset-4 transition hover:text-[#A03315]"
            >
              Check Areas
            </Link>
          </div>
        </div>
      </div>

      {/* Right 8-Column Architectural Hairline Accordion */}
      <div className="overflow-hidden rounded-3xl border border-[#EAE0D3] bg-white shadow-soft lg:col-span-8">
        <div className="divide-y divide-[#EFE7DC]">
          {items.slice(0, 8).map((faq, idx) => {
            const isOpen = openId === faq.id;
            return (
              <div
                key={faq.id}
                className={`transition-colors ${isOpen ? 'bg-[#FAF7F1]/80' : 'bg-white hover:bg-[#FAF7F1]/40'}`}
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenId(isOpen ? null : faq.id)}
                  className="flex w-full items-start justify-between gap-4 px-5 py-5 text-left sm:px-7"
                >
                  <div className="flex items-start gap-3.5">
                    <span className="mt-0.5 hidden font-display text-sm font-medium italic text-[#BFA992] sm:inline">
                      0{idx + 1}
                    </span>
                    <div>
                      {faq.category ? (
                        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#A03315]">
                          {faq.category}
                        </span>
                      ) : null}
                      <p className="mt-0.5 font-display text-base font-medium leading-snug text-[#00422B] sm:text-lg">
                        {faq.question}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition ${
                      isOpen
                        ? 'bg-[#00422B] text-white'
                        : 'border border-[#E6DDD2] bg-[#FAF7F1] text-[#00422B]'
                    }`}
                  >
                    {isOpen ? <Minus className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  </span>
                </button>
                {isOpen ? (
                  <div className="px-5 pb-5 pt-0 text-xs leading-relaxed text-[#3F3A35] sm:pl-[62px] sm:pr-7 sm:text-sm">
                    {faq.answer}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
