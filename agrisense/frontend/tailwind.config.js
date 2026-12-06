/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          950: '#08291d',
          900: '#0d3527',
          800: '#134633',
          700: '#1d6047',
          600: '#2c7a5b',
          500: '#4a9775',
          200: '#b9d5c3',
          100: '#dfece1',
          50: '#f0f6f0',
        },
        cream: '#f4f0e6',
        parchment: '#fffdf8',
        clay: {
          700: '#915c18',
          600: '#ad761f',
          500: '#c68a2e',
          200: '#efd9af',
          100: '#f8edd7',
        },
      },
      fontFamily: {
        sans: ['DM Sans', 'Inter', 'Segoe UI', 'system-ui', 'sans-serif'],
        display: ['Fraunces', 'Georgia', 'Cambria', 'serif'],
      },
      boxShadow: {
        card: '0 14px 40px -28px rgba(8, 41, 29, 0.55)',
      },
    },
  },
  plugins: [],
};
