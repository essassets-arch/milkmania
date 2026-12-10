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
          canvas: '#FFFFFF',
          surface: '#FFFFFF',
          subtle: '#F6F3EC',
          cream: '#F5EFE6',
          ivory: '#FAF7F1',
          peach: '#F6EDE4',
          sand: '#E6DDD2',
          sky: '#A2C4ED',
          forest: '#00422B',
          green: '#056340',
          'green-hover': '#044E32',
          'green-soft': '#E7F4EE',
          terra: '#A03315',
          'terra-hover': '#86280E',
          'terra-soft': '#FDF2EE',
          brown: '#4A3525',
          'brown-soft': '#F4ECE6',
          accent: '#C88A2B',
          'gold-soft': '#FDF6E7',
          text: '#161514',
          secondary: '#3F3A35',
          muted: '#4A443E',
          border: '#E6DDD2',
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
        soft: '0 2px 14px rgba(80, 40, 10, 0.07)',
        elevated: '0 14px 36px -10px rgba(35, 26, 19, 0.14), 0 4px 12px -4px rgba(35, 26, 19, 0.06)',
        glass: '0 8px 32px -4px rgba(0, 66, 43, 0.18)',
      },
      borderRadius: {
        '4xl': '2rem',
      },
    },
  },
  plugins: [],
};

export default config;
