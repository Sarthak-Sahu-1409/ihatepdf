import { createReadStream, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { pages } from './scripts/pages.js';

/**
 * pdf.js needs these at run time: character maps for Chinese, Japanese and Korean text, stand-ins for fonts a PDF
 * does not include, and decoders for JPEG 2000 scans. Without them such pages come out blank.
 * Served from /pdfjs/ in development and copied into the build.
 */
function pdfjsAssets() {
  const root = fileURLToPath(new URL('./node_modules/pdfjs-dist/', import.meta.url));
  const folders = ['cmaps', 'standard_fonts', 'wasm'];
  return {
    name: 'pdfjs-assets',
    configureServer(server) {
      server.middlewares.use('/pdfjs/', (req, res, next) => {
        const path = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^[\\/]+/, '');
        const file = join(root, path);
        if (!folders.includes(path.split(/[\\/]/)[0]) || !existsSync(file)) return next();
        if (file.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm');
        createReadStream(file).pipe(res);
      });
    },
    generateBundle() {
      for (const folder of folders) {
        for (const name of readdirSync(join(root, folder))) {
          if (name.startsWith('quickjs')) continue; // runs scripts inside a PDF, which this app never does
          this.emitFile({ type: 'asset', fileName: `pdfjs/${folder}/${name}`, source: readFileSync(join(root, folder, name)) });
        }
      }
    },
  };
}

/** /version.txt says which commit is online, so the pipeline can tell that a release has arrived. */
function versionFile() {
  const source = process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GITHUB_SHA ?? 'local';
  return { name: 'version-file', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.txt', source }); } };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    pdfjsAssets(),
    versionFile(),
    pages(),
    VitePWA({
      // 'prompt': a new version waits until the person agrees, so a deploy never reloads the page mid-task.
      registerType: 'prompt',
      injectRegister: false, // registered in src/components/UpdatePrompt.jsx
      workbox: {
        // Everything any tool may need, because the landing page tells people to switch their Wi-Fi off and try.
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2,wasm}', 'pdfjs/{standard_fonts,cmaps}/*'],
        globIgnores: ['pdfjs/wasm/*.js', '**/LICENSE*', '404.html', 'share.png'],
        // Kept under the address people visit: merge.html is /merge.
        manifestTransforms: [(entries) => ({ manifest: entries.map((entry) => ({ ...entry, url: entry.url === 'index.html' ? '/' : entry.url.replace(/^([\w-]+)\.html$/, '$1') })) })],
        navigateFallback: '/',
        navigateFallbackDenylist: [/\.\w+$/], // robots.txt and the like are files, not pages
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
      manifest: {
        name: 'IHatePDF',
        short_name: 'IHatePDF',
        description: 'Merge, split, compress, rotate, sign, watermark and convert PDFs on your own device. Nothing is uploaded.',
        start_url: '/',
        display: 'standalone',
        background_color: '#eceeeb',
        theme_color: '#1f5a4b',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
    }),
  ],

  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'pdfjs', test: /node_modules[\\/]pdfjs-dist/ },
            { name: 'vendor', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
    chunkSizeWarningLimit: 1200,
  },

  worker: { format: 'es' },
  // What only the workers use is found late, once a PDF is open. Packaging it at that moment reloads the page or leaves it
  // waiting for a worker that never starts. So it is packaged when the server starts, or not at all.
  optimizeDeps: {
    include: ['@cantoo/pdf-lib', 'fflate'],
    exclude: ['@jsquash/jpeg', 'pdfjs-dist/legacy/build/pdf.worker.min.mjs'],
  },
});
