import React from 'react';
import { AuthGuard } from '@/components/layout/AuthGuard';
import { AdminShell } from '@/components/layout/AdminShell';

export default function PanelLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <AdminShell>{children}</AdminShell>
    </AuthGuard>
  );
}
