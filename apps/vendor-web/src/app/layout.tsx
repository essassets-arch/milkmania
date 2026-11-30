import type { Metadata } from 'next';
import { AuthProvider } from '@/lib/auth-context';
import './globals.css';

export const metadata: Metadata = {
  title: 'Organic HILLS™ — Milk Vendor Portal',
  description: 'Daily bulk milk import, delivery partner dispatch, and 0-0 pouch reconciliation.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-hills-canvas text-hills-text antialiased">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
