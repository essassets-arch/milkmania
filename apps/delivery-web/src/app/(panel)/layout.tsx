import React from 'react';
import { DeliveryShell } from '@/components/layout/DeliveryShell';

export default function PanelLayout({ children }: { children: React.ReactNode }) {
  return <DeliveryShell>{children}</DeliveryShell>;
}
