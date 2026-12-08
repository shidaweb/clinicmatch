import path from 'path';
import { fileURLToPath } from 'url';

import { defineConfig } from 'astro/config';

import cloudflare from '@astrojs/cloudflare';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwind from '@astrojs/tailwind';
import mdx from '@astrojs/mdx';
import partytown from '@astrojs/partytown';
import icon from 'astro-icon';
import compress from 'astro-compress';
import type { AstroIntegration } from 'astro';

import astrowind from './vendor/integration';

import { readingTimeRemarkPlugin, responsiveTablesRehypePlugin, lazyImagesRehypePlugin } from './src/utils/frontmatter';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const hasExternalScripts = false;
const whenExternalScripts = (items: (() => AstroIntegration) | (() => AstroIntegration)[] = []) =>
  hasExternalScripts ? (Array.isArray(items) ? items.map((item) => item()) : [items()]) : [];

export default defineConfig({
  site: 'https://clinicmatch.org',
  output: 'server',
  // 静的ページを /about/index.html ではなく /about.html で出力する。
  // ディレクトリ形式だと Cloudflare が /about → /about/ にリダイレクトし、
  // canonical・sitemap（末尾スラッシュなし）と食い違うため。
  build: {
    format: 'file',
  },
  adapter: cloudflare(),

  integrations: [
    react(),
    tailwind({
      applyBaseStyles: false,
    }),
    sitemap({
      // 会員・運営画面、送信完了ページ、タグ一覧（noindex）は検索・AIクローラーに渡さない
      filter: (page) => {
        const { pathname } = new URL(page);
        if (/^\/(admin|account|auth|api)(\/|$)/.test(pathname)) return false;
        if (/^\/tag\//.test(pathname)) return false;
        if (/\/thanks\/?$/.test(pathname)) return false;
        // 別のページへリダイレクトするだけのURL
        if (/^\/(market|consult)\/?$/.test(pathname)) return false;
        return true;
      },
      i18n: {
        defaultLocale: 'ja',
        locales: {
          ja: 'ja-JP',
        },
      },
    }),
    mdx(),
    icon({
      include: {
        tabler: ['*'],
      },
    }),

    ...whenExternalScripts(() =>
      partytown({
        config: { forward: ['dataLayer.push'] },
      })
    ),

    compress({
      CSS: true,
      HTML: {
        'html-minifier-terser': {
          removeAttributeQuotes: false,
        },
      },
      Image: false,
      JavaScript: true,
      SVG: false,
      Logger: 1,
    }),

    astrowind({
      config: './src/config.yaml',
    }),
  ],

  image: {
    domains: ['cdn.pixabay.com', 'cdn.sanity.io'],
  },

  markdown: {
    remarkPlugins: [readingTimeRemarkPlugin],
    rehypePlugins: [responsiveTablesRehypePlugin, lazyImagesRehypePlugin],
  },

  vite: {
    resolve: {
      alias: {
        '~': path.resolve(__dirname, './src'),
      },
    },
  },
});
