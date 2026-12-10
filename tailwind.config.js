import defaultTheme from 'tailwindcss/defaultTheme';
import plugin from 'tailwindcss/plugin';
import typographyPlugin from '@tailwindcss/typography';

/**
 * CSS 変数の色に不透明度の修飾（bg-beam/10 など）を効かせる。
 * var(--x) を color-mix に包み、Tailwind が <alpha-value> に不透明度を入れる（指定なしは 1）。
 */
const withAlpha = (value) => {
  if (typeof value === 'string') {
    return /^var\(--[\w-]+\)$/.test(value)
      ? `color-mix(in srgb, ${value} calc(<alpha-value> * 100%), transparent)`
      : value;
  }
  return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, withAlpha(v)]));
};

export default {
  content: ['./src/**/*.{astro,html,js,jsx,json,md,mdx,svelte,ts,tsx,vue}'],
  theme: {
    extend: {
      colors: withAlpha({
        primary: 'var(--aw-color-primary)',
        secondary: 'var(--aw-color-secondary)',
        accent: 'var(--aw-color-accent)',
        default: 'var(--aw-color-text-default)',
        muted: 'var(--aw-color-text-muted)',
        brand: {
          600: 'var(--brand-600)',
          800: 'var(--brand-800)',
        },
        porcelain: 'var(--porcelain)',
        mist: { DEFAULT: 'var(--mist)', deep: 'var(--mist-deep)' },
        ink: {
          DEFAULT: 'var(--ink)',
          2: 'var(--ink-2)',
          soft: 'var(--ink-soft)',
          mute: 'var(--ink-mute)',
          muted: 'var(--ink-mute)',
        },
        beam: { DEFAULT: 'var(--beam)', deep: 'var(--beam-deep)', glow: 'var(--beam-glow)', tint: 'var(--beam-tint)' },
        mint: { bg: 'var(--mint-bg)', ink: 'var(--mint-ink)' },
        amber: { bg: 'var(--amber-bg)', ink: 'var(--amber-ink)' },
        'line-strong': 'var(--line-strong)',
        cream: 'var(--cream)',
        ivory: 'var(--ivory)',
        blush: 'var(--blush)',
        rose: {
          DEFAULT: 'var(--rose)',
          deep: 'var(--rose-deep)',
        },
        plum: {
          DEFAULT: 'var(--plum)',
          soft: 'var(--plum-soft)',
        },
        sage: 'var(--sage)',
        gold: 'var(--gold)',
        line: 'var(--line)',
        danger: 'var(--danger)',
        success: 'var(--color-success)',
        warning: 'var(--color-warning)',
        warningBg: 'var(--color-warning-bg)',
        dangerDeep: 'var(--color-danger)',
        dangerBg: 'var(--color-danger-bg)',
        lineBrand: 'var(--color-line-brand)',
        dot: 'var(--dot)',
        'accent-market': 'var(--accent-600)',
        sell: 'var(--color-sell)',
        buy: 'var(--color-buy)',
        done: 'var(--color-done)',
        sellTag: {
          bg: 'var(--color-sell-bg)',
          text: 'var(--color-sell-text)',
        },
        buyTag: {
          bg: 'var(--color-buy-bg)',
          text: 'var(--color-buy-text)',
        },
        doneTag: {
          bg: 'var(--color-done-bg)',
          text: 'var(--color-done-text)',
        },
        surface: {
          DEFAULT: 'var(--color-surface)',
          muted: 'var(--color-surface-muted)',
        },
        border: 'var(--color-border)',
        text: {
          DEFAULT: 'var(--color-text)',
          muted: 'var(--color-text-muted)',
        },
      }),
      boxShadow: {
        soft: 'var(--shadow-soft)',
        lift: 'var(--shadow-lift)',
        float: 'var(--shadow-float)',
        card: 'var(--shadow-card)',
      },
      borderRadius: {
        pill: '999px',
        card: 'var(--radius-md)',
        input: 'var(--radius-sm)',
      },
      maxWidth: {
        content: 'var(--max-content)',
      },
      fontFamily: {
        sans: ['var(--aw-font-sans, ui-sans-serif)', ...defaultTheme.fontFamily.sans],
        serif: ['var(--aw-font-serif, ui-serif)', ...defaultTheme.fontFamily.serif],
        heading: ['var(--aw-font-heading, ui-sans-serif)', ...defaultTheme.fontFamily.sans],
        num: ['var(--font-num)', ...defaultTheme.fontFamily.sans],
      },

      animation: {
        fade: 'fadeInUp 0.9s cubic-bezier(0.22, 1, 0.36, 1) both',
      },
      transitionTimingFunction: {
        'out-expo': 'cubic-bezier(0.22, 1, 0.36, 1)',
      },

      keyframes: {
        fadeInUp: {
          '0%': { opacity: 0, transform: 'translateY(12px)' },
          '100%': { opacity: 1, transform: 'translateY(0)' },
        },
      },
    },
  },
  plugins: [
    typographyPlugin,
    plugin(({ addVariant }) => {
      addVariant('intersect', '&:not([no-intersect])');
    }),
  ],
  darkMode: 'class',
};
