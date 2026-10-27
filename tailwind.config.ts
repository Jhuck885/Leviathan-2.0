import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        
        mci: {
          red: '#C41230',
          'red-dark': '#9E0E26',
          'red-light': '#FAE8EC',
          'red-mid': '#F5C0C9',
          charcoal: '#1C1C1C',
          grey: '#4A4A4A',
          border: '#E0E0E0',
          white: '#FFFFFF',
        },
        
        // Success (save overlay rev1): #1B7A43, 5.4:1 on white.
        success: '#1B7A43',
        flowtronex: {
          blue: '#003366', 
        },
        wet: {
          blue: '#00A3E0',
          'blue-dark': '#0077A8',
        },
      },
      fontFamily: {
        mono: ['"Courier New"', 'Courier', 'monospace'],
        sans: ['-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
