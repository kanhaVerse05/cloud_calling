import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        charcoal: {
          950: '#070a0e',
          900: '#0b0f14',
          800: '#111820',
          700: '#1a232e',
          600: '#24303f',
        },
        emerald: {
          500: '#10b981',
          600: '#059669',
        },
      },
    },
  },
  plugins: [],
};

export default config;
