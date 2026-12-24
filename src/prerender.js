import { createElement, StrictMode } from 'react';
import { prerender } from 'react-dom/static';
import { createStaticHandler, createStaticRouter, StaticRouterProvider } from 'react-router-dom';
import { routes } from './routes';

/** The HTML of a page as it looks before anything has been done on it. Runs while the site is built, never in a browser. */
export async function render(path) {
  const { query, dataRoutes } = createStaticHandler(routes);
  const context = await query(new Request(new URL(path, 'http://localhost')));
  const router = createStaticRouter(dataRoutes, context);
  const failed = [];
  const { prelude } = await prerender(createElement(StrictMode, null, createElement(StaticRouterProvider, { router, context, hydrate: false })), {
    progressiveChunkSize: Infinity, // everything in its place, not moved there by a script afterwards
    onError: (error) => void failed.push(error),
  });
  if (failed.length) throw failed[0]; // React would leave a gap for the browser to fill
  return new Response(prelude).text();
}
