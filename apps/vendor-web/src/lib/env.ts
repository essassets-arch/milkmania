export const env = {
  apiUrl: (
    process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1'
  ).replace(/\/+$/, ''),
  mapTileUrl:
    process.env.NEXT_PUBLIC_MAP_TILE_URL ??
    'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
} as const;
