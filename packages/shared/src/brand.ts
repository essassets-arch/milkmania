export const brandAssets = {
  logo: 'assets/organic-hills-logo.jpg',
  source: 'assets/brand/organic-hills-source.jpg',
  sourceJpg: 'assets/brand/organic-hills-source.jpg',
  fullPng: 'assets/brand/organic-hills-full.png',
  fullWebp: 'assets/brand/organic-hills-full.webp',
  emblemSquare1024: 'assets/brand/organic-hills-emblem-square-1024.png',
  emblemSquare512: 'assets/brand/organic-hills-emblem-square-512.png',
  banner: 'assets/brand/organic-hills-banner.png',
  bannerPng: 'assets/brand/organic-hills-banner.png',
  horizon: 'assets/brand/organic-hills-horizon.png',
  horizonPng: 'assets/brand/organic-hills-horizon.png',
} as const;

export const ORGANIC_HILLS_BRAND_ASSETS = brandAssets;

export const ORGANIC_HILLS_BRAND = {
  brandName: 'Organic HILLS™',
  appName: 'Milk Mania',
  motto: '|| सर्वे संतु निरामया ||',
  tagline: 'Pure farm milk delivered to your doorstep',
  logoRelativePath: brandAssets.logo,
  brandAssets,
  palette: {
    canvas: '#FAF8F4',
    surface: '#FFFFFF',
    subtle: '#F2EFE9',
    primary: '#0E7A3E',
    primaryHover: '#095E2F',
    primarySoft: '#E8F5ED',
    brown: '#4A3525',
    brownSoft: '#F4ECE6',
    accent: '#C88A2B',
    textPrimary: '#231A13',
    textSecondary: '#5C4A3B',
    textMuted: '#7A6859',
    border: '#E4DDD3',
    success: '#0E7A3E',
    warning: '#B45309',
    danger: '#B91C1C',
    info: '#1D4ED8',
  },
} as const;

export const BRAND_META = {
  brandName: ORGANIC_HILLS_BRAND.brandName,
  appName: ORGANIC_HILLS_BRAND.appName,
  motto: ORGANIC_HILLS_BRAND.motto,
  tagline: ORGANIC_HILLS_BRAND.tagline,
} as const;

export const ORGANIC_HILLS_TOKENS = {
  colors: {
    ...ORGANIC_HILLS_BRAND.palette,
    earth: ORGANIC_HILLS_BRAND.palette.brown,
    earthSoft: ORGANIC_HILLS_BRAND.palette.brownSoft,
    accentWarm: ORGANIC_HILLS_BRAND.palette.accent,
    successSoft: '#DCFCE7',
    warningSoft: '#FEF3C7',
    dangerSoft: '#FEE2E2',
    infoSoft: '#DBEAFE',
  },
  radii: {
    sm: 8,
    md: 12,
    lg: 16,
    pill: 9999,
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
  },
} as const;

export type OrganicHillsBrand = typeof ORGANIC_HILLS_BRAND;
