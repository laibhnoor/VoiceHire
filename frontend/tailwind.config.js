/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        cream: '#F5F4F0',
        sand: '#ECEAE4',
        terra: { DEFAULT: '#C9684F', dark: '#A94F3B', light: '#F3E3DD' },
        ink: { DEFAULT: '#171717', soft: '#77736E', muted: '#A19B94' },
        line: { DEFAULT: '#E5E1DA', strong: '#D6D0C7' },
        ok: { DEFAULT: '#648574', light: '#E3ECE6' },
        warn: { DEFAULT: '#C69A54', light: '#F6EBD6' },
        bad: { DEFAULT: '#BC6258', light: '#F6E1DE' },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'Segoe UI', 'sans-serif'],
        display: ['"DM Sans"', 'Inter', 'system-ui', 'sans-serif'],
        serif: ['"DM Serif Display"', 'Georgia', 'serif'],
      },
      boxShadow: {
        soft: '0 1px 2px rgba(23,23,23,0.04)',
        lift: '0 8px 24px -10px rgba(23,23,23,0.16)',
      },
      borderRadius: { md: '6px', lg: '10px', xl: '14px' },
      keyframes: {
        wave: { '0%,100%': { transform: 'scaleY(0.2)' }, '50%': { transform: 'scaleY(1)' } },
        ring: { '0%': { transform: 'scale(1)', opacity: 0.45 }, '100%': { transform: 'scale(1.7)', opacity: 0 } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        dots: { '0%,80%,100%': { opacity: 0.25 }, '40%': { opacity: 1 } },
      },
      animation: {
        wave: 'wave 1.1s ease-in-out infinite',
        ring: 'ring 1.6s ease-out infinite',
        shimmer: 'shimmer 1.4s infinite',
        dots: 'dots 1.2s infinite',
      },
    },
  },
  plugins: [],
}
