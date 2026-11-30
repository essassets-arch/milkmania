export const env = {
  apiUrl: (
    process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1'
  ).replace(/\/+$/, ''),
} as const;
