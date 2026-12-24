import Link from 'next/link';
import { resolveAdminAsset } from '@/lib/env';

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-hills-canvas p-6">
      <div className="w-full max-w-md rounded-2xl border border-hills-border bg-hills-surface p-6 text-center shadow-sm">
        <img
          src={resolveAdminAsset('/brand/organic-hills-emblem-square-512.png')}
          alt="Organic HILLS"
          className="mx-auto h-14 w-14 rounded-xl object-contain"
        />
        <h1 className="mt-4 text-lg font-semibold text-hills-text">
          Page not found
        </h1>
        <p className="mt-1 text-sm text-hills-secondary">
          We could not find that page in the Super Admin portal.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex rounded-lg bg-hills-green px-4 py-2 text-sm font-medium text-white hover:bg-hills-green-hover"
        >
          Go to Overview
        </Link>
      </div>
    </div>
  );
}
