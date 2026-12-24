import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const escape = (text) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Every file that has to be there before this part of the app can start: the part itself and all it imports. */
function needs(bundle, chunk, found = { scripts: new Set(), styles: new Set() }) {
  if (found.scripts.has(chunk.fileName)) return found;
  found.scripts.add(chunk.fileName);
  chunk.viteMetadata?.importedCss.forEach((file) => found.styles.add(file));
  chunk.imports.forEach((file) => bundle[file]?.type === 'chunk' && needs(bundle, bundle[file], found));
  return found;
}

function headTags({ title, description, url }, { SITE, NAME }) {
  const tags = [
    ['name', 'description', description],
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', NAME],
    ['property', 'og:title', title.replace(` | ${NAME}`, '')],
    ['property', 'og:description', description],
    ['property', 'og:image', `${SITE}/share.png`],
    ['property', 'og:image:width', '1200'],
    ['property', 'og:image:height', '630'],
    ['property', 'og:image:alt', 'IHatePDF: eight PDF tools on a green cutting mat. Your files are never uploaded.'],
    ['name', 'twitter:card', 'summary_large_image'],
  ].map(([kind, name, content]) => `<meta ${kind}="${name}" content="${escape(content)}" />`);
  if (url) tags.push(`<link rel="canonical" href="${url}" />`, `<meta property="og:url" content="${url}" />`);
  else tags.push('<meta name="robots" content="noindex" />');
  return [`<title>${escape(title)}</title>`, ...tags];
}

/**
 * Makes one HTML file per page, with its own title, description and text. So search engines and link previews see
 * what is on it without running the app, and people see the page before the app has loaded.
 * Also writes sitemap.xml, robots.txt and 404.html.
 */
export function pages() {
  let production = false;
  return {
    name: 'pages',
    apply: 'build',
    configResolved(config) {
      production = !config.build.ssr;
    },
    generateBundle: {
      order: 'post', // after Vite has written index.html
      async handler(_, bundle) {
        if (!production) return;
        const server = await createServer({
          configFile: false,
          logLevel: 'error',
          appType: 'custom',
          server: { middlewareMode: true, hmr: false, ws: false, watch: null },
          optimizeDeps: { noDiscovery: true, include: [] },
          plugins: [
            react(),
            {
              name: 'no-service-worker-here',
              resolveId: (id) => (id === 'virtual:pwa-register/react' ? '\0no-service-worker' : null),
              load: (id) => (id === '\0no-service-worker' ? 'export const useRegisterSW = () => ({ needRefresh: [false] })' : null),
            },
          ],
        });
        try {
          const app = {};
          for (const file of ['/src/prerender.js', '/src/lib/site.js', '/src/lib/tools.js']) Object.assign(app, await server.ssrLoadModule(file));
          const template = bundle['index.html'].source;
          const chunks = Object.values(bundle).filter((file) => file.type === 'chunk');
          const started = needs(bundle, chunks.find((chunk) => chunk.isEntry));

          const make = async (path, name) => {
            const tags = headTags(app.headOf(path), app);
            const tool = app.TOOLS.find((t) => t.path === path);
            if (tool) {
              // merge → MergePDF.jsx, pdf-to-jpg → PDFtoJPG.jsx
              const names = [`${tool.id}pdf.jsx`, `${tool.id.replaceAll('-', '')}.jsx`];
              const own = needs(bundle, chunks.find((chunk) => names.includes(chunk.facadeModuleId?.split('/').pop().toLowerCase())));
              for (const file of own.scripts) if (!started.scripts.has(file)) tags.push(`<link rel="modulepreload" crossorigin href="/${file}" />`);
              for (const file of own.styles) if (!started.styles.has(file)) tags.push(`<link rel="stylesheet" crossorigin href="/${file}" />`);
            }
            const html = template
              .replace(/<title>.*?<\/title>\s*<meta name="description"[^>]*>/s, () => tags.join('\n    '))
              .replace('<html ', '<html data-asleep ');
            const body = await app.render(path);
            const page = html.replace('<div id="root"></div>', () => `<div id="root" data-path="${name === '404' ? '*' : path}">${body}</div>`);
            if (!page.includes(body) || !page.includes(tags[0])) this.error(`${name}.html: index.html has no place for this page`);
            return page;
          };

          for (const { path } of app.TOOLS) this.emitFile({ type: 'asset', fileName: `${path.slice(1)}.html`, source: await make(path, path.slice(1)) });
          this.emitFile({ type: 'asset', fileName: '404.html', source: await make('/404', '404') });
          bundle['index.html'].source = await make('/', 'index');

          const urls = app.PATHS.map((path) => `  <url><loc>${app.SITE}${path}</loc></url>`).join('\n');
          this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n` });
          this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nAllow: /\n\nSitemap: ${app.SITE}/sitemap.xml\n` });
        } finally {
          await server.close();
        }
      },
    },
  };
}
