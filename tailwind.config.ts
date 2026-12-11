import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        charcoal: {
          950: '#0B0D10',
          900: '#14171D',
          850: '#171B22',
          800: '#1B1F27',
          700: '#232833',
          600: '#2E3542',
        },
        ember: {
          50: '#FFF4EB',
          200: '#FED7AA',
          300: '#FDBA74',
          400: '#FB923C',
          500: '#F97316',
          600: '#EA580C',
          700: '#C2410C',
        },
        steel: '#8A93A3',
        // 퀘스트 테마 5색 (v1.3.12) — src/lib/questIcon.ts 의 THEME_COLOR 와 같은 값입니다.
        // 테마는 DB 값에 따라 달라지므로 화면에서는 questIcon.ts 의 style 값으로 칠하고,
        // 여기 토큰은 고정 색이 필요한 곳(text-theme-peak 등)에 씁니다.
        theme: {
          peak: '#60A5FA',
          bowl: '#FB7185',
          coffee: '#FBBF24',
          temple: '#34D399',
          moto: '#F97316',
        },
      },
      fontFamily: {
        sans: [
          'Pretendard',
          '-apple-system',
          'BlinkMacSystemFont',
          'system-ui',
          'Roboto',
          '"Helvetica Neue"',
          '"Segoe UI"',
          '"Apple SD Gothic Neo"',
          '"Malgun Gothic"',
          'sans-serif',
        ],
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(249,115,22,0.25), 0 12px 40px -12px rgba(249,115,22,0.45)',
        card: '0 18px 40px -24px rgba(0,0,0,0.9)',
      },
      backgroundImage: {
        'grid-fade':
          'radial-gradient(circle at 50% 0%, rgba(249,115,22,0.12), transparent 60%)',
        'ember-line': 'linear-gradient(90deg, #F97316 0%, #FB923C 50%, #F97316 100%)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'pulse-ring': {
          '0%': { boxShadow: '0 0 0 0 rgba(249,115,22,0.45)' },
          '70%': { boxShadow: '0 0 0 12px rgba(249,115,22,0)' },
          '100%': { boxShadow: '0 0 0 0 rgba(249,115,22,0)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-400px 0' },
          '100%': { backgroundPosition: '400px 0' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.45s ease-out both',
        'pulse-ring': 'pulse-ring 2.2s infinite',
        shimmer: 'shimmer 1.6s linear infinite',
      },
    },
  },
  plugins: [],
};

export default config;
