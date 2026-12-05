import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/app/**/*.{ts,tsx}',
    './src/components/**/*.{ts,tsx}',
    './src/lib/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        hills: {
          canvas: '#FAF8F4',
          surface: '#FFFFFF',
          subtle: '#F2EFE9',
          cream: '#F5EFE6',
          forest: '#0A3D22',
          green: '#0E7A3E',
          'green-hover': '#095E2F',
          'green-soft': '#E8F5ED',
          brown: '#4A3525',
          'brown-soft': '#F4ECE6',
          accent: '#C88A2B',
          'gold-soft': '#FDF6E7',
          text: '#231A13',
          secondary: '#5C4A3B',
          muted: '#7A6859',
          border: '#E4DDD3',
          warning: '#B45309',
          danger: '#B91C1C',
          info: '#1D4ED8',
        },
      },
      fontFamily: {
        display: ['var(--font-display)', 'Georgia', 'Cambria', 'serif'],
        sans: ['var(--font-sans)', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 2px 12px -2px rgba(35, 26, 19, 0.06), 0 1px 4px -1px rgba(35, 26, 19, 0.04)',
        elevated: '0 14px 36px -10px rgba(35, 26, 19, 0.14), 0 4px 12px -4px rgba(35, 26, 19, 0.06)',
        glass: '0 8px 32px -4px rgba(10, 61, 34, 0.18)',
      },
      borderRadius: {
        '4xl': '2rem',
      },
    },
  },
  plugins: [],
};

export default config;
