'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowRight,
  CheckCircle2,
  Clock,
  Droplets,
  Leaf,
  Pause,
  Play,
  ShieldCheck,
  Sprout,
  Sunrise,
  ThermometerSnowflake,
  Truck,
} from 'lucide-react';
import { resolvePublicAsset } from '@/lib/env';

interface JourneyStage {
  step: string;
  time: string;
  title: string;
  shortTitle: string;
  summary: string;
  detail: string;
  highlights: string[];
  image: string;
  imageAlt: string;
  icon: React.ComponentType<{ className?: string }>;
}

const FARM_JOURNEY_STAGES: JourneyStage[] = [
  {
    step: '01',
    time: 'Open Pastures',
    title: 'Free-Grazing Indigenous Gir Herd',
    shortTitle: 'Open Gir Pastures',
    summary: 'Calm, open-air farm life nourished on natural green fodder and seasonal grains.',
    detail:
      'Pure milk starts with a stress-free herd. Our indigenous Gir cows graze openly in sunlit pastures, drink clean groundwater, and are cared for naturally without hormonal boosters or overcrowded factory sheds — always feeding their calves first.',
    highlights: [
      '100% indigenous single-origin Gir herd',
      'Chemical-free green fodder and natural grazing',
      'Calf-first ethical milking with zero hormone injections',
    ],
    image: '/images/hero-farm-morning.jpg',
    imageAlt: 'Indigenous Gir cows grazing peacefully on green pastures at sunrise',
    icon: Sprout,
  },
  {
    step: '02',
    time: '4:30 AM',
    title: 'Hygienic Dawn Hand-Milking',
    shortTitle: '4:30 AM Dawn Milking',
    summary: 'Fresh morning A2 milk collected gently at sunrise in sanitized stainless steel.',
    detail:
      'Before the city wakes, our farm caretakers clean the milking pavilion and draw fresh raw A2 milk gently into food-grade brushed stainless-steel vessels. No plastic buckets, no stale evening leftovers mixed in — strictly this morning’s fresh harvest.',
    highlights: [
      'Drawn fresh every dawn before sunrise',
      'Sanitized food-grade stainless-steel vessels only',
      'Never mixed with stored or pooled outside milk',
    ],
    image: '/images/farm-dawn-milking.jpg',
    imageAlt: 'Indigenous Gir cow beside clean stainless milk cans and fresh frothy A2 milk at dawn',
    icon: Sunrise,
  },
  {
    step: '03',
    time: '5:00 AM',
    title: 'Every-Morning Batch Purity Check',
    shortTitle: '5:00 AM Purity Check',
    summary: 'Checked every single morning for natural richness, clean aroma, and zero adulterants.',
    detail:
      'Before a single pouch is sealed, our farm team checks the fresh batch for natural creamy fat richness, sweet raw aroma, and zero water dilution or chemical stabilizers. If a batch does not meet our family standard, it never leaves the farm.',
    highlights: [
      'Verified daily for natural creamy malai richness',
      'Zero water dilution, milk powder, or whitening agents',
      '100% single-farm traceability on every morning drop',
    ],
    image: '/images/farm-rapid-chilling.jpg',
    imageAlt: 'Sunlit dairy room with chilled milk bottles and stainless-steel purity check ladle',
    icon: ShieldCheck,
  },
  {
    step: '04',
    time: '5:15 AM',
    title: 'Rapid 4°C Farm-Side Chilling',
    shortTitle: '5:15 AM 4°C Chilling',
    summary: 'Cooled immediately at the farm to preserve natural nutrition and sweet freshness.',
    detail:
      'Instead of boiling away nutrients or adding preservatives to survive long highway transit, we chill our freshly drawn milk rapidly to 4°C right at the farm. Rapid chilling naturally locks in fresh taste, creamy malai, and raw A2 goodness.',
    highlights: [
      'Rapid 4°C chilling within minutes of milking',
      'Zero chemical preservatives or shelf-life extenders',
      'Locks in natural enzymes, aroma, and thick malai',
    ],
    image: '/images/hero-milk-banner.jpg',
    imageAlt: 'Chilled farm-fresh A2 milk poured cleanly in morning sunlight',
    icon: ThermometerSnowflake,
  },
  {
    step: '05',
    time: '5:30 AM',
    title: 'Tamper-Evident Sealing at the Farm Gate',
    shortTitle: '5:30 AM Farm Sealing',
    summary: 'Packed straight into chilled pouches — skipping brokers, tankers, and warehouses.',
    detail:
      'Once chilled to 4°C, the milk is hygienically sealed right at our farm into clean 500 ml, 1 Litre, and 5 Litre pouches. There are zero collection brokers, zero bulk tankers, and zero middlemen touching your family’s milk along the way.',
    highlights: [
      'Hygienically sealed directly at the farm',
      'Available in 500 ml, 1 Litre, and 5 Litre family packs',
      'Zero middlemen or multi-day warehouse storage',
    ],
    image: '/images/farm-purity-story.jpg',
    imageAlt: 'Fresh farm-sealed A2 milk and bilona ghee ready for morning routes',
    icon: Droplets,
  },
  {
    step: '06',
    time: '5:30 AM – 7:30 AM',
    title: 'Quiet Morning Doorstep Delivery',
    shortTitle: '5:30–7:30 AM Drop',
    summary: 'Placed silently at your doorstep before breakfast by your neighbourhood partner.',
    detail:
      'Our dedicated local delivery partners follow chilled early-morning routes straight to your society and home between 5:30 AM and 7:30 AM. Every drop updates your online calendar and transparent monthly passbook automatically.',
    highlights: [
      'Delivered silently between 5:30 AM and 7:30 AM daily',
      'Pause travel days or add guest litres anytime before cutoff',
      'Transparent monthly passbook synced after every drop',
    ],
    image: '/images/milk-doorstep-delivery.jpg',
    imageAlt: 'Fresh chilled Organic HILLS A2 milk delivered quietly on a sunlit doorstep',
    icon: Truck,
  },
];

export function AboutHeroVideo({ cutoffShort }: { cutoffShort: string }) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const userPausedRef = useRef(false);

  const [allowMotion, setAllowMotion] = useState(true);
  const [videoFailed, setVideoFailed] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  const posterSrc = resolvePublicAsset('/images/about-farm-hero-poster.jpg');
  const webmSrc = resolvePublicAsset('/videos/about-farm-hero.webm');
  const mp4Src = resolvePublicAsset('/videos/about-farm-hero.mp4');

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const navConn =
      typeof navigator !== 'undefined'
        ? (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
        : undefined;
    if (prefersReduced || Boolean(navConn?.saveData)) {
      setAllowMotion(false);
    }
  }, []);

  useEffect(() => {
    if (!allowMotion) return;
    const video = videoRef.current;
    const container = sectionRef.current;
    if (!video || !container) return;

    if (!userPausedRef.current) {
      video
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting);
        if (!videoRef.current) return;
        if (visible) {
          if (!userPausedRef.current) {
            videoRef.current
              .play()
              .then(() => setIsPlaying(true))
              .catch(() => setIsPlaying(false));
          }
        } else {
          videoRef.current.pause();
          setIsPlaying(false);
        }
      },
      { threshold: 0.15 },
    );

    observer.observe(container);
    return () => observer.disconnect();
  }, [allowMotion]);

  const handleTogglePlayback = () => {
    if (!allowMotion) {
      userPausedRef.current = false;
      setAllowMotion(true);
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      userPausedRef.current = false;
      video
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      userPausedRef.current = true;
      video.pause();
      setIsPlaying(false);
    }
  };

  return (
    <section
      ref={sectionRef}
      className="relative w-full overflow-hidden border-b border-[#EAE0D3] bg-[#002618]"
    >
      {/* Full-Bleed Lightweight Ambient Video Layer (Instant Poster Fallback) */}
      <div className="relative min-h-[520px] w-full sm:min-h-[560px] lg:min-h-[600px]">
        <img
          src={posterSrc}
          alt="Organic HILLS Gir cow pastures at golden sunrise"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
        />

        {allowMotion && !videoFailed ? (
          <video
            ref={videoRef}
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            poster={posterSrc}
            onPlaying={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onError={() => setVideoFailed(true)}
            aria-label="Ambient sunrise scene of our organic Gir cow dairy farm"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
          >
            <source src={mp4Src} type="video/mp4" />
            <source src={webmSrc} type="video/webm" />
          </video>
        ) : null}

        {/* Editorial Forest Scrim — Ensures Crisp >= 7:1 Text Legibility */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#002114]/92 via-[#002D1C]/72 to-[#002114]/35"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#001D12]/80 to-transparent"
        />

        {/* Hero Foreground Content */}
        <div className="relative z-10 mx-auto flex min-h-[520px] max-w-[1380px] flex-col justify-between px-4 py-12 sm:min-h-[560px] sm:px-6 sm:py-16 lg:min-h-[600px] lg:py-20">
          <div className="my-auto max-w-2xl space-y-5">
            <h1 className="font-display text-3xl font-medium italic leading-[1.12] text-white sm:text-5xl lg:text-[54px]">
              Milked at 4:30 AM on Our Gir Pastures. At Your Doorstep Before Breakfast.
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-emerald-50/90 sm:text-base">
              Organic HILLS™ began with one family conviction: children deserve pure, unhurried A2
              milk and wooden-bilona ghee straight from open pastures — never pooled from factory
              tankers or held in warehouses.
            </p>

            <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
              <Link
                href="/milk-plan"
                className="btn-terra inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-bold shadow-elevated sm:w-auto"
              >
                Start Daily A2 Milk Plan
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#farm-journey"
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full border border-white/35 bg-white/10 px-6 py-3 text-sm font-bold text-white backdrop-blur-md transition hover:bg-white hover:text-[#003321] sm:w-auto"
              >
                Trace Our Morning Journey
                <ArrowDown className="h-4 w-4" />
              </a>
            </div>

            <p className="text-xs font-medium text-[#E8C478]">
              Free morning doorstep drop · Pause or adjust anytime before {cutoffShort} · Zero
              preservatives
            </p>
          </div>

          {/* Subtle Accessible Video Play / Pause Control */}
          {!videoFailed ? (
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={handleTogglePlayback}
                aria-label={isPlaying ? 'Pause background farm video' : 'Play background farm video'}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-black/40 px-3.5 py-1.5 text-[11px] font-bold text-white backdrop-blur-md transition hover:bg-black/65"
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{isPlaying ? 'Pause Film' : 'Play Film'}</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {/* Anchored 4-Column Hairline Farm Standard Strip */}
      <div className="w-full bg-[#FAF7F1]">
        <div className="mx-auto grid max-w-[1380px] grid-cols-2 px-4 sm:grid-cols-4 sm:px-6">
          {[
            { icon: Sunrise, value: '4:30 AM', label: 'Dawn Hand-Milking' },
            { icon: ThermometerSnowflake, value: '4°C Cold', label: 'Rapid Farm Chilling' },
            { icon: Clock, value: '< 3 Hours', label: 'Farm to Doorstep' },
            { icon: Leaf, value: '0% Added', label: 'Zero Preservatives' },
          ].map((stat, idx) => {
            const Icon = stat.icon;
            return (
              <div
                key={stat.label}
                className={`flex items-center gap-2.5 border-[#E4D8C7] py-4 sm:gap-3 sm:px-5 sm:py-5 ${
                  idx >= 2 ? 'border-t sm:border-t-0' : ''
                } ${idx % 2 === 1 ? 'border-l pl-3 sm:pl-5' : 'pr-3'} ${
                  idx > 0 ? 'sm:border-l' : 'sm:pl-0'
                }`}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E7F4EE] text-[#056340] sm:h-9 sm:w-9">
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[13px] font-extrabold tabular-nums text-[#00422B] sm:text-base">
                    {stat.value}
                  </p>
                  <p className="truncate text-[10px] font-medium text-[#5A4E44] sm:text-[11px]">
                    {stat.label}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function FarmToDoorstepTimeline() {
  const [activeIdx, setActiveIdx] = useState(0);
  const stageRefs = useRef<Array<HTMLDivElement | null>>([]);
  const manualLockUntilRef = useRef(0);

  useEffect(() => {
    let rafId = 0;

    const updateActiveStageOnScroll = () => {
      rafId = 0;
      if (Date.now() < manualLockUntilRef.current) return;

      const viewportH = window.innerHeight || 800;
      const focalY = viewportH * 0.42;

      let bestIdx = -1;
      let bestDist = Number.POSITIVE_INFINITY;

      stageRefs.current.forEach((el, idx) => {
        if (!el) return;
        const rect = el.getBoundingClientRect();
        if (rect.bottom < 0 || rect.top > viewportH) return;
        const centerY = rect.top + rect.height * 0.45;
        const dist = Math.abs(centerY - focalY);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = idx;
        }
      });

      if (bestIdx !== -1) {
        setActiveIdx((prev) => (prev === bestIdx ? prev : bestIdx));
      }
    };

    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(updateActiveStageOnScroll);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    updateActiveStageOnScroll();

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const selectStage = (idx: number, shouldScroll = false) => {
    const safeIdx = Math.max(0, Math.min(FARM_JOURNEY_STAGES.length - 1, idx));
    manualLockUntilRef.current = Date.now() + 750;
    setActiveIdx(safeIdx);
    if (shouldScroll) {
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      stageRefs.current[safeIdx]?.scrollIntoView({
        behavior: prefersReduced ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  };

  const current = FARM_JOURNEY_STAGES[activeIdx] ?? FARM_JOURNEY_STAGES[0]!;
  const ActiveIcon = current.icon;
  const progressPercent = Math.round(((activeIdx + 1) / FARM_JOURNEY_STAGES.length) * 100);

  return (
    <section id="farm-journey" className="w-full scroll-mt-20 bg-white py-14 sm:py-20">
      <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="oh-editorial-heading text-3xl sm:text-4xl">
            How Your Milk Travels From Our Farm to Your Table
          </h2>
          <p className="mt-2.5 text-xs leading-relaxed text-[#52463D] sm:text-sm">
            Scroll down to follow every stage one by one — from 4:30 AM dawn milking on open Gir
            pastures to quiet doorstep delivery before breakfast.
          </p>
        </div>

        {/* Scroll-Driven 12-Column Storyline: Left Auto-Opening Chapters + Right Sticky Crossfade Stage */}
        <div className="mt-10 grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Left: Vertical Progress Spine + 6 Auto-Expanding Scroll Chapters */}
          <div className="relative lg:col-span-5 lg:py-4">
            {/* Subtle Vertical Progress Line (Desktop) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-10 left-[21px] top-10 hidden w-0.5 bg-[#EAE0D3] sm:block"
            >
              <div
                className="w-full rounded-full bg-[#056340] transition-all duration-500 ease-out"
                style={{ height: `${progressPercent}%` }}
              />
            </div>

            <div className="space-y-4 lg:space-y-7">
              {FARM_JOURNEY_STAGES.map((stage, idx) => {
                const Icon = stage.icon;
                const isSelected = idx === activeIdx;
                const isPassed = idx < activeIdx;

                return (
                  <div
                    key={stage.step}
                    ref={(el) => {
                      stageRefs.current[idx] = el;
                    }}
                    className="relative sm:pl-12"
                  >
                    {/* Timeline Node Dot */}
                    <span
                      aria-hidden="true"
                      className={`absolute left-[11px] top-6 z-10 hidden h-[22px] w-[22px] items-center justify-center rounded-full border-2 transition-all duration-300 sm:flex ${
                        isSelected
                          ? 'scale-110 border-[#00422B] bg-[#00422B] text-[#E8C478] shadow-sm'
                          : isPassed
                            ? 'border-[#056340] bg-[#056340] text-white'
                            : 'border-[#D9CCB9] bg-white text-[#7A7066]'
                      }`}
                    >
                      {isPassed ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <span className="h-2 w-2 rounded-full bg-current" />
                      )}
                    </span>

                    <div
                      className={`overflow-hidden rounded-2xl border transition-all duration-300 ${
                        isSelected
                          ? 'border-[#00422B] bg-[#00422B] text-white shadow-[0_18px_42px_-20px_rgba(0,66,43,0.55)]'
                          : 'border-[#EAE0D3] bg-[#FAF7F1] text-[#161514] hover:border-[#056340]/45 hover:bg-white'
                      }`}
                    >
                      <button
                        type="button"
                        aria-expanded={isSelected}
                        onClick={() => selectStage(idx, true)}
                        className="flex w-full items-start gap-3.5 p-4 text-left sm:p-5"
                      >
                        <span
                          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition ${
                            isSelected
                              ? 'bg-[#E8C478] text-[#003321]'
                              : isPassed
                                ? 'bg-[#E7F4EE] text-[#056340]'
                                : 'bg-white text-[#056340] ring-1 ring-[#E5D9C8]'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-[11px] font-bold tracking-wide tabular-nums ${
                                isSelected ? 'text-[#E8C478]' : 'text-[#A03315]'
                              }`}
                            >
                              {stage.step} · {stage.time}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                isSelected
                                  ? 'bg-white/15 text-[#F7E8C8]'
                                  : isPassed
                                    ? 'bg-[#E7F4EE] text-[#056340]'
                                    : 'bg-white/80 text-[#6D6358]'
                              }`}
                            >
                              {isSelected ? 'Active' : isPassed ? 'Done' : `Step ${idx + 1}`}
                            </span>
                          </div>
                          <h3
                            className={`mt-0.5 font-display text-lg font-medium leading-snug sm:text-[19px] ${
                              isSelected ? 'text-white' : 'text-[#00422B]'
                            }`}
                          >
                            {stage.title}
                          </h3>
                          <p
                            className={`mt-1 text-xs leading-relaxed ${
                              isSelected ? 'text-emerald-100/90' : 'text-[#5A4E44]'
                            }`}
                          >
                            {stage.summary}
                          </p>
                        </div>
                      </button>

                      {/* Smooth One-by-One Auto-Opening Drawer Content */}
                      <div
                        className={`grid transition-[grid-template-rows,opacity] duration-500 ease-out ${
                          isSelected ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                        }`}
                      >
                        <div className="overflow-hidden">
                          <div className="space-y-3.5 border-t border-white/15 px-4 pb-5 pt-4 sm:px-5">
                            {/* Mobile Inline Photo (Desktop shows sticky cinema card on right) */}
                            <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-[#002819] lg:hidden">
                              <img
                                src={resolvePublicAsset(stage.image)}
                                alt={stage.imageAlt}
                                className="h-full w-full object-cover"
                              />
                            </div>

                            <p className="text-xs leading-relaxed text-emerald-50/90">
                              {stage.detail}
                            </p>

                            <ul className="space-y-1.5 text-xs font-medium text-[#F7E8C8]">
                              {stage.highlights.map((item) => (
                                <li key={item} className="flex items-start gap-2">
                                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E8C478]" />
                                  <span className="leading-snug text-emerald-50/95">{item}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Desktop Sticky Cinema Stage with Smooth Pre-Loaded Crossfade */}
          <div className="hidden lg:sticky lg:top-24 lg:col-span-7 lg:block">
            <article className="overflow-hidden rounded-3xl border border-[#E5D9C8] bg-[#FAF7F1] shadow-[0_20px_50px_-26px_rgba(35,26,19,0.22)]">
              {/* Pre-Mounted Crossfade Image Stack (Zero Flash Between Stages) */}
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#182921]">
                {FARM_JOURNEY_STAGES.map((stage, idx) => (
                  <img
                    key={stage.step}
                    src={resolvePublicAsset(stage.image)}
                    alt={stage.imageAlt}
                    className={`absolute inset-0 h-full w-full object-cover object-center transition-all duration-700 ease-out ${
                      idx === activeIdx
                        ? 'scale-100 opacity-100'
                        : 'pointer-events-none scale-[1.03] opacity-0'
                    }`}
                  />
                ))}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#161514]/85 via-[#161514]/30 to-transparent"
                />
                <div className="absolute bottom-4 left-5 right-5 flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-black/45 px-3.5 py-1.5 text-xs font-bold text-[#E8C478] backdrop-blur-md">
                    <ActiveIcon className="h-3.5 w-3.5" />
                    Stage {current.step} · {current.time}
                  </span>
                  <span className="rounded-full bg-white/95 px-3 py-1 text-[11px] font-bold tabular-nums text-[#00422B] backdrop-blur-sm">
                    {activeIdx + 1} of {FARM_JOURNEY_STAGES.length}
                  </span>
                </div>
              </div>

              {/* Smooth Stage Progress Bar */}
              <div className="h-1 w-full bg-[#EAE0D3]">
                <div
                  className="h-full bg-[#056340] transition-all duration-500 ease-out"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              <div className="space-y-4 p-7 xl:p-8">
                <h3 className="oh-editorial-heading text-3xl leading-tight">{current.title}</h3>
                <p className="text-sm leading-relaxed text-[#4A4038]">{current.detail}</p>

                <ul className="grid grid-cols-1 gap-2 border-y border-[#E2D4C1] py-4 text-[13px] font-medium text-[#1E352B]">
                  {current.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#056340]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={activeIdx === 0}
                      onClick={() => selectStage(activeIdx - 1, true)}
                      className="rounded-full border border-[#D8C8B4] bg-white px-4 py-2 text-xs font-bold text-[#00422B] transition hover:border-[#056340] hover:bg-[#056340] hover:text-white disabled:opacity-40"
                    >
                      Previous Stage
                    </button>
                    <button
                      type="button"
                      disabled={activeIdx === FARM_JOURNEY_STAGES.length - 1}
                      onClick={() => selectStage(activeIdx + 1, true)}
                      className="rounded-full bg-[#00422B] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#056340] disabled:opacity-40"
                    >
                      Next Stage
                    </button>
                  </div>

                  <Link
                    href="/milk-plan"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#A03315] hover:text-[#056340]"
                  >
                    Start Morning Delivery
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </article>
          </div>
        </div>
      </div>
    </section>
  );
}
