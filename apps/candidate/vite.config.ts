import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const apiTarget = process.env.API_PROXY_TARGET ?? 'http://localhost:3000';

/**
 * Writes the hashed names of the hero sky and island into index.html (<meta name="ea-hero">), so theme-init.js can
 * start downloading the right pictures for the visitor's theme before any JavaScript bundle has arrived.
 */
function heroPreload(): Plugin {
  return {
    name: 'ea-hero-preload',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const assets = Object.values(ctx.bundle ?? {});
        const url = (name: string) => {
          const a = assets.find(
            (x) =>
              x.type === 'asset' &&
              ((x as { names?: string[] }).names ?? [(x as { name?: string }).name]).includes(name),
          );
          if (!a) throw new Error(`hero preload: ${name} is not in the build`);
          return '/' + a.fileName;
        };
        const set = (t: 'light' | 'dark') =>
          `${t}:${[
            `${t}-sky-1200.webp`,
            `${t}-sky.webp`,
            `${t}-island-1200.webp`,
            `${t}-island.webp`,
          ]
            .map(url)
            .join(',')}`;
        // the landing page's own code and styles are fetched together with the main bundle, not after it
        const page = assets.find((x) => x.type === 'chunk' && x.name === 'landing-page');
        if (!page || page.type !== 'chunk') throw new Error('hero preload: no landing-page chunk');
        const css = [...(page.viteMetadata?.importedCss ?? [])].map((f) => '/' + f);
        const pageSet = `page:${['/' + page.fileName, ...css].join(',')}`;
        return [
          {
            tag: 'meta',
            attrs: { name: 'ea-hero', content: `${set('light')};${set('dark')};${pageSet}` },
            injectTo: 'head-prepend',
          },
        ];
      },
    },
  };
}

export default defineConfig({
  plugins: [react(), heroPreload()],
  server: {
    port: 5174,
    strictPort: true,
    proxy: {
      '/api': { target: apiTarget, changeOrigin: false },
      // One domain in dev too: the admin section (its own Vite server) is reached under /admin.
      '/admin': { target: process.env.ADMIN_DEV_TARGET ?? 'http://localhost:5173', ws: true },
    },
  },
  preview: { port: 4174, proxy: { '/api': { target: apiTarget } } },
  build: {
    target: 'es2020',
    sourcemap: false,
    // Fonts are emitted as files (never inlined from a CDN).
    assetsInlineLimit: 0,
  },
});
