/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        pixel: ['"Pixelify Sans"', 'monospace'],
        sans: ['Inter', '"Segoe UI"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'Consolas', 'Menlo', 'monospace'],
      },
      colors: {
        ink: { DEFAULT: '#e8efec', soft: '#a3b1ab', mute: '#6b7a74' },
        brand: { DEFAULT: '#3ddc84', deep: '#16a34a', glow: '#22c55e' },
      },
      keyframes: {
        orb: {
          '0%,100%': { transform: 'scale(1)', filter: 'brightness(1)' },
          '50%': { transform: 'scale(1.06)', filter: 'brightness(1.25)' },
        },
        rise: { from: { opacity: '0', transform: 'translateY(6px)' }, to: { opacity: '1', transform: 'none' } },
      },
      animation: { orb: 'orb 2.4s ease-in-out infinite', rise: 'rise .35s ease-out both' },
    },
  },
  plugins: [],
}
