'use client';

import type { StoreLocale } from '@milkmania/shared';

const CART_KEY = 'oh_store_cart_v1';
const PINCODE_KEY = 'oh_store_pincode_v1';
const LOCALE_KEY = 'oh_store_locale_v1';
export const CART_UPDATED_EVENT = 'oh-store-cart-updated';
export const PINCODE_UPDATED_EVENT = 'oh-store-pincode-updated';
export const LOCALE_UPDATED_EVENT = 'oh-store-locale-updated';

export interface SavedPincodeInfo {
  pincode: string;
  serviceable: boolean;
  city: string | null;
  areaName: string | null;
  zoneName?: string | null;
}

export function loadStoredCart(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CART_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof k === 'string' && typeof v === 'number' && Number.isInteger(v) && v > 0) {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveStoredCart(cart: Record<string, number>): void {
  if (typeof window === 'undefined') return;
  try {
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(cart)) {
      if (Number.isInteger(v) && v > 0) clean[k] = v;
    }
    if (Object.keys(clean).length === 0) {
      window.localStorage.removeItem(CART_KEY);
    } else {
      window.localStorage.setItem(CART_KEY, JSON.stringify(clean));
    }
    window.dispatchEvent(new Event(CART_UPDATED_EVENT));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function getStoredCartCount(): number {
  const cart = loadStoredCart();
  return Object.values(cart).reduce((sum, qty) => sum + qty, 0);
}

export function loadSavedPincode(): SavedPincodeInfo | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PINCODE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedPincodeInfo>;
    if (!parsed.pincode || !/^\d{6}$/.test(parsed.pincode)) return null;
    return {
      pincode: parsed.pincode,
      serviceable: Boolean(parsed.serviceable),
      city: parsed.city ?? null,
      areaName: parsed.areaName ?? null,
      zoneName: parsed.zoneName ?? null,
    };
  } catch {
    return null;
  }
}

export function saveCheckedPincode(info: SavedPincodeInfo): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PINCODE_KEY, JSON.stringify(info));
    window.dispatchEvent(new Event(PINCODE_UPDATED_EVENT));
  } catch {
    // Ignore storage errors
  }
}

export function loadStoredLocale(): StoreLocale {
  if (typeof window === 'undefined') return 'en';
  try {
    const raw = window.localStorage.getItem(LOCALE_KEY);
    if (raw === 'gu' || raw === 'hi' || raw === 'en') return raw;
    return 'en';
  } catch {
    return 'en';
  }
}

export function saveStoredLocale(locale: StoreLocale): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCALE_KEY, locale);
    window.dispatchEvent(new Event(LOCALE_UPDATED_EVENT));
  } catch {
    // Ignore storage errors
  }
}
