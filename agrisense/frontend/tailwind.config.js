/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          950: '#0a241a',
          900: '#0f2e22',
          800: '#173f30',
          700: '#225844',
          600: '#2f6b4f',
          500: '#3f8363',
          100: '#dcebe1',
        },
        cream: '#f7f3e9',
        parchment: '#fffdf7',
        amber: {
          500: '#d79b32',
          400: '#e8b45c',
          100: '#f8ecd3',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'system-ui', 'sans-serif'],
        display: ['Georgia', 'Cambria', 'serif'],
      },
      boxShadow: {
        card: '0 8px 30px -18px rgba(15, 46, 34, 0.45)',
      },
    },
  },
  plugins: [],
};
