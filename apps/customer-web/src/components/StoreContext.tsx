'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { StoreLocale } from '@milkmania/shared';
import {
  proactiveStoreRefresh,
  registerStoreUnauthorizedHandler,
  storeApi,
  type PublicCatalogResponse,
  type StoreUser,
} from '@/lib/store-api';
import {
  loadSavedPincode,
  loadStoredCart,
  loadStoredLocale,
  saveCheckedPincode,
  saveStoredCart,
  saveStoredLocale,
  type SavedPincodeInfo,
} from '@/lib/store-storage';
import { resolveAuthModalStepOnOpen } from '@/lib/storefront-helpers';

export interface AuthModalOptions {
  step?: 'PHONE' | 'PROFILE';
  onSuccess?: (user: StoreUser) => void;
}

interface StoreContextValue {
  catalog: PublicCatalogResponse | null;
  catalogLoading: boolean;
  catalogError: string | null;
  refreshCatalog: () => Promise<void>;

  user: StoreUser | null;
  userLoading: boolean;
  setUser: React.Dispatch<React.SetStateAction<StoreUser | null>>;
  refreshUser: () => Promise<StoreUser | null>;
  signOut: () => Promise<void>;

  locale: StoreLocale;
  setLocale: (next: StoreLocale) => void;

  checkedPincode: SavedPincodeInfo | null;
  setCheckedPincode: (info: SavedPincodeInfo) => void;

  cart: Record<string, number>;
  cartItems: Array<{ addonProductId: string; quantity: number }>;
  totalCartCount: number;
  cartSubtotalMinor: number;
  adjustCart: (productId: string, delta: number, minQty?: number) => void;
  clearCart: () => void;

  wishlistIds: string[];
  toggleWishlist: (productId: string) => Promise<void>;

  authModalOpen: boolean;
  authInitialStep: 'PHONE' | 'PROFILE';
  openAuthModal: (opts?: AuthModalOptions) => void;
  closeAuthModal: () => void;
  notifyAuthSuccess: (authedUser: StoreUser) => void;

  cartOpen: boolean;
  openCart: () => void;
  closeCart: () => void;

  pincodeModalOpen: boolean;
  openPincodeModal: () => void;
  closePincodeModal: () => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [catalog, setCatalog] = useState<PublicCatalogResponse | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [user, setUser] = useState<StoreUser | null>(null);
  const userRef = useRef<StoreUser | null>(null);
  userRef.current = user;
  const [userLoading, setUserLoading] = useState(true);

  const [locale, setLocaleState] = useState<StoreLocale>('en');
  const [checkedPincode, setCheckedPincodeState] = useState<SavedPincodeInfo | null>(null);

  const [cart, setCart] = useState<Record<string, number>>({});
  const [cartHydrated, setCartHydrated] = useState(false);

  const [wishlistIds, setWishlistIds] = useState<string[]>([]);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialStep, setAuthInitialStep] = useState<'PHONE' | 'PROFILE'>('PHONE');
  const authSuccessCallbackRef = useRef<((u: StoreUser) => void) | null>(null);

  const [cartOpen, setCartOpen] = useState(false);
  const [pincodeModalOpen, setPincodeModalOpen] = useState(false);

  const setLocale = useCallback((next: StoreLocale) => {
    setLocaleState(next);
    saveStoredLocale(next);
  }, []);

  const setCheckedPincode = useCallback((info: SavedPincodeInfo) => {
    setCheckedPincodeState(info);
    saveCheckedPincode(info);
  }, []);

  const refreshCatalog = useCallback(async () => {
    try {
      const cat = await storeApi.getCatalog();
      setCatalog(cat);
      setCatalogError(null);
      const validIds = new Set(cat.products.map((p) => p.id));
      setCart((prev) => {
        const pruned: Record<string, number> = {};
        let changed = false;
        for (const [id, qty] of Object.entries(prev)) {
          if (validIds.has(id) && qty > 0) {
            pruned[id] = qty;
          } else {
            changed = true;
          }
        }
        if (changed) saveStoredCart(pruned);
        return changed ? pruned : prev;
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setCatalogError(
        !msg || /failed to fetch|networkerror|load failed/i.test(msg)
          ? 'Could not reach our farm store right now. Please check your connection and refresh.'
          : msg,
      );
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  const refreshUser = useCallback(async (): Promise<StoreUser | null> => {
    try {
      const res = await storeApi.getMe();
      const consumer = res?.user?.role === 'CONSUMER' ? res.user : null;
      setUser(consumer);
      return consumer;
    } catch {
      setUser(null);
      return null;
    } finally {
      setUserLoading(false);
    }
  }, []);

  // Initial client hydration
  useEffect(() => {
    setCart(loadStoredCart());
    setCartHydrated(true);

    const savedPin = loadSavedPincode();
    if (savedPin) setCheckedPincodeState(savedPin);

    const savedLoc = loadStoredLocale();
    let wantsSignInFromUrl = false;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlLang = params.get('lang');
      if (urlLang === 'en' || urlLang === 'gu' || urlLang === 'hi') {
        setLocaleState(urlLang);
        saveStoredLocale(urlLang);
      } else {
        setLocaleState(savedLoc);
      }
      if (params.get('openCart') === '1') {
        setCartOpen(true);
      } else if (params.get('signIn') === '1') {
        wantsSignInFromUrl = true;
        params.delete('signIn');
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
        window.history.replaceState(null, '', nextUrl);
      }
    } else {
      setLocaleState(savedLoc);
    }

    void refreshCatalog();
    void refreshUser().then((consumer) => {
      if (wantsSignInFromUrl && !consumer) {
        setAuthInitialStep('PHONE');
        setAuthModalOpen(true);
      }
    });

    registerStoreUnauthorizedHandler(() => {
      setUser(null);
      setWishlistIds([]);
    });

    return () => {
      registerStoreUnauthorizedHandler(null);
    };
  }, [refreshCatalog, refreshUser]);

  // Proactive silent JWT refresh every ~11 min while signed in (15-min token TTL)
  useEffect(() => {
    if (!user) return;

    const PROACTIVE_AGE_MS = 11 * 60 * 1000;
    const maybeRefresh = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void proactiveStoreRefresh(PROACTIVE_AGE_MS).then((refreshed) => {
        if (refreshed && refreshed.role === 'CONSUMER') {
          setUser((prev) =>
            prev &&
            prev.id === refreshed.id &&
            prev.fullName === refreshed.fullName &&
            prev.customerProfile?.balanceMinor === refreshed.customerProfile?.balanceMinor &&
            prev.customerProfile?.addressLine === refreshed.customerProfile?.addressLine
              ? prev
              : refreshed,
          );
        }
      });
    };

    const interval = window.setInterval(maybeRefresh, 60_000);
    window.addEventListener('focus', maybeRefresh);
    document.addEventListener('visibilitychange', maybeRefresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', maybeRefresh);
      document.removeEventListener('visibilitychange', maybeRefresh);
    };
  }, [user]);

  // Persist cart changes
  useEffect(() => {
    if (!cartHydrated) return;
    saveStoredCart(cart);
  }, [cart, cartHydrated]);

  // Sync verified pincode between signed-in customer profile and local storefront state
  const syncedPincodeKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!user || user.role !== 'CONSUMER' || !user.customerProfile) return;
    const profilePin = user.customerProfile.pincode?.trim() || null;

    if (!profilePin && checkedPincode?.serviceable && /^\d{6}$/.test(checkedPincode.pincode)) {
      const syncKey = `${user.id}:${checkedPincode.pincode}`;
      if (syncedPincodeKeyRef.current === syncKey) return;
      syncedPincodeKeyRef.current = syncKey;
      storeApi
        .updateMyLocation({ pincode: checkedPincode.pincode })
        .then((res) => {
          if (res.customerProfile) {
            setUser((prev) =>
              prev && prev.id === user.id
                ? {
                    ...prev,
                    customerProfile: {
                      ...(prev.customerProfile ?? res.customerProfile!),
                      ...res.customerProfile!,
                    },
                  }
                : prev,
            );
          }
        })
        .catch(() => {
          syncedPincodeKeyRef.current = null;
        });
      return;
    }

    if (profilePin && !checkedPincode) {
      const hydrateKey = `hydrate:${user.id}:${profilePin}`;
      if (syncedPincodeKeyRef.current === hydrateKey) return;
      syncedPincodeKeyRef.current = hydrateKey;
      storeApi
        .checkPincode(profilePin)
        .then((res) => {
          setCheckedPincode({
            pincode: res.pincode,
            serviceable: res.serviceable,
            city: res.city,
            areaName: res.areaName,
            zoneName: res.zoneName ?? null,
          });
        })
        .catch(() => {
          syncedPincodeKeyRef.current = null;
        });
    }
  }, [user, checkedPincode, setCheckedPincode]);

  // Hydrate wishlist whenever signed in as a consumer
  useEffect(() => {
    if (!user) {
      setWishlistIds([]);
      return;
    }
    let cancelled = false;
    storeApi
      .getMyWishlist()
      .then((res) => {
        if (!cancelled) {
          setWishlistIds(Array.isArray(res.productIds) ? res.productIds : []);
        }
      })
      .catch(() => {
        // Non-blocking wishlist fetch
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  // Live catalog sync when returning to the tab
  useEffect(() => {
    let lastRefreshMs = Date.now();
    const handleFocus = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastRefreshMs < 5000) return;
      lastRefreshMs = now;
      storeApi
        .getCatalog()
        .then((cat) => setCatalog(cat))
        .catch(() => undefined);
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleFocus);
    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
    };
  }, []);

  const signOut = useCallback(async () => {
    try {
      await storeApi.logout();
    } catch {
      // Ignore network/already-logged-out errors
    } finally {
      setUser(null);
      setWishlistIds([]);
    }
  }, []);

  const adjustCart = useCallback((productId: string, delta: number, minQty = 1) => {
    setCart((prev) => {
      const curr = prev[productId] ?? 0;
      const next =
        curr === 0 && delta > 0 ? Math.max(minQty, delta) : Math.max(0, curr + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      }
      return { ...prev, [productId]: next };
    });
  }, []);

  const clearCart = useCallback(() => {
    setCart({});
  }, []);

  const openAuthModal = useCallback((opts?: AuthModalOptions) => {
    const activeUser = userRef.current;
    const nextStep = resolveAuthModalStepOnOpen({
      requestedStep: opts?.step,
      isSignedInConsumer: activeUser?.role === 'CONSUMER',
    });
    if (nextStep === null) {
      setAuthModalOpen(false);
      if (activeUser) opts?.onSuccess?.(activeUser);
      return;
    }
    setAuthInitialStep(nextStep);
    authSuccessCallbackRef.current = opts?.onSuccess ?? null;
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
    authSuccessCallbackRef.current = null;
  }, []);

  const notifyAuthSuccess = useCallback((authedUser: StoreUser) => {
    setUser(authedUser);
    const cb = authSuccessCallbackRef.current;
    authSuccessCallbackRef.current = null;
    setAuthModalOpen(false);
    cb?.(authedUser);
  }, []);

  const toggleWishlist = useCallback(
    async (productId: string) => {
      if (!user) {
        openAuthModal({ step: 'PHONE' });
        return;
      }
      const alreadySaved = wishlistIds.includes(productId);
      setWishlistIds((prev) =>
        alreadySaved ? prev.filter((id) => id !== productId) : Array.from(new Set([...prev, productId])),
      );
      try {
        const res = await storeApi.toggleWishlist(productId);
        setWishlistIds((prev) =>
          res.wishlisted
            ? Array.from(new Set([...prev, productId]))
            : prev.filter((id) => id !== productId),
        );
      } catch {
        // Revert optimistic update on failure
        setWishlistIds((prev) =>
          alreadySaved
            ? Array.from(new Set([...prev, productId]))
            : prev.filter((id) => id !== productId),
        );
      }
    },
    [user, wishlistIds, openAuthModal],
  );

  const cartItems = useMemo(
    () =>
      Object.entries(cart)
        .filter(([, qty]) => qty > 0)
        .map(([addonProductId, quantity]) => ({ addonProductId, quantity })),
    [cart],
  );

  const totalCartCount = useMemo(
    () => cartItems.reduce((sum, i) => sum + i.quantity, 0),
    [cartItems],
  );

  const cartSubtotalMinor = useMemo(() => {
    if (!catalog) return 0;
    const byId = new Map(catalog.products.map((p) => [p.id, p]));
    return cartItems.reduce((sum, item) => {
      const prod = byId.get(item.addonProductId);
      return sum + (prod ? prod.priceMinor * item.quantity : 0);
    }, 0);
  }, [catalog, cartItems]);

  const value = useMemo<StoreContextValue>(
    () => ({
      catalog,
      catalogLoading,
      catalogError,
      refreshCatalog,
      user,
      userLoading,
      setUser,
      refreshUser,
      signOut,
      locale,
      setLocale,
      checkedPincode,
      setCheckedPincode,
      cart,
      cartItems,
      totalCartCount,
      cartSubtotalMinor,
      adjustCart,
      clearCart,
      wishlistIds,
      toggleWishlist,
      authModalOpen,
      authInitialStep,
      openAuthModal,
      closeAuthModal,
      notifyAuthSuccess,
      cartOpen,
      openCart: () => setCartOpen(true),
      closeCart: () => setCartOpen(false),
      pincodeModalOpen,
      openPincodeModal: () => setPincodeModalOpen(true),
      closePincodeModal: () => setPincodeModalOpen(false),
    }),
    [
      catalog,
      catalogLoading,
      catalogError,
      refreshCatalog,
      user,
      userLoading,
      refreshUser,
      signOut,
      locale,
      setLocale,
      checkedPincode,
      setCheckedPincode,
      cart,
      cartItems,
      totalCartCount,
      cartSubtotalMinor,
      adjustCart,
      clearCart,
      wishlistIds,
      toggleWishlist,
      authModalOpen,
      authInitialStep,
      openAuthModal,
      closeAuthModal,
      notifyAuthSuccess,
      cartOpen,
      pincodeModalOpen,
    ],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error('useStore must be used inside StoreProvider');
  }
  return ctx;
}
