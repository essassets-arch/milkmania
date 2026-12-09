'use client';

import dynamic from 'next/dynamic';

export const ZoneMapWrapper = dynamic(
  () => import('./ZoneMapEditor').then((mod) => mod.ZoneMapEditor),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[440px] w-full items-center justify-center rounded-xl border border-hills-border bg-hills-subtle/50 text-sm text-hills-secondary lg:h-[620px]">
        Loading interactive delivery map...
      </div>
    ),
  },
);
