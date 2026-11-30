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
          green: '#0E7A3E',
          'green-hover': '#095E2F',
          'green-soft': '#E8F5ED',
          brown: '#4A3525',
          'brown-soft': '#F4ECE6',
          accent: '#C88A2B',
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
        sans: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
