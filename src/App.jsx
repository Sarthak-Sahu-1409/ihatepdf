import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createBrowserRouter, Link, Route, RouterProvider, Routes, useLocation, useNavigate } from 'react-router-dom';
import { KeptResult, TopBar } from './components/kit';
import { UpdatePrompt } from './components/UpdatePrompt';
import Home from './pages/Home';
import { keptResult } from './lib/keptResults';
import { TOOLS } from './lib/tools';

const PAGES = {
  merge: lazy(() => import('./pages/MergePDF')),
  split: lazy(() => import('./pages/SplitPDF')),
  compress: lazy(() => import('./pages/CompressPDF')),
  rotate: lazy(() => import('./pages/RotatePDF')),
  sign: lazy(() => import('./pages/SignPDF')),
  watermark: lazy(() => import('./pages/WatermarkPDF')),
  'pdf-to-jpg': lazy(() => import('./pages/PDFtoJPG')),
  'jpg-to-pdf': lazy(() => import('./pages/JPGtoPDF')),
};

/**
 * A tool, or the result it passed on to the next tool when Back leads there again.
 * After a reload that result is gone, so its step in the history is skipped.
 */
function ToolPage({ tool }) {
  const { state, key } = useLocation();
  const navigate = useNavigate();
  const [step] = useState(state?.result); // set when the page was opened on a result, not when it makes one
  const skipped = useRef(null);
  const onStep = Boolean(step) && state?.result === step;
  const file = onStep ? keptResult(step) : null;
  const gone = onStep && !file;

  useEffect(() => {
    if (!gone || skipped.current === key) return; // StrictMode runs this twice
    skipped.current = key;
    navigate(-1);
  }, [gone, key, navigate]);

  if (file) return <KeptResult tool={tool} file={file} onReset={() => navigate(-1)} />;
  const Page = PAGES[tool];
  return <Page />;
}

/** A new page starts at the top, a link such as /#privacy at that part of the page. */
function ScrollToPlace() {
  const { pathname, hash, key } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0); // returns a promise in newer browsers, so it must not be the effect’s return value
  }, [pathname]);
  useEffect(() => {
    if (hash.length > 1) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, key]);
  return null;
}

function Loading() {
  return <main id="main" className="mat min-h-[calc(100dvh-57px)]" aria-busy="true" aria-label="Loading" />;
}

function NotFound() {
  useEffect(() => {
    document.title = 'Page not found | IHatePDF';
  }, []);
  return (
    <main id="main" className="mat grid min-h-[calc(100dvh-57px)] place-items-center p-6">
      <div className="sheet drop-sheet max-w-[340px]">
        <h1 className="m-0 text-[26px] leading-8">This page is missing</h1>
        <p className="mb-5 mt-2 text-ink-2">The address may be mistyped, or the page has moved.</p>
        <Link to="/" className="btn btn-main w-full">
          See all tools
        </Link>
      </div>
    </main>
  );
}

function Shell() {
  return (
    <>
      <ScrollToPlace />
      {/* Outside the routes, so it stays put, open menu included, while a page loads. */}
      <TopBar />
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Home />} />
          {TOOLS.map(({ id, path }) => (
            <Route key={id} path={path} element={<ToolPage key={id} tool={id} />} />
          ))}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
      <UpdatePrompt />
    </>
  );
}

/** Shown when the app itself breaks, or when a part of it could not be loaded. */
function Broken() {
  return (
    <main id="main" className="mat grid min-h-dvh place-items-center p-6">
      <div className="sheet drop-sheet max-w-[340px]">
        <h1 className="m-0 text-[26px] leading-8">Something broke here</h1>
        <p className="mb-5 mt-2 text-ink-2">Your original files have not been changed. Reload the page to start again.</p>
        <button type="button" className="btn btn-main w-full" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    </main>
  );
}

// One route for everything: <Routes> above picks the page. This kind of router can hold a move back until someone has been asked.
const router = createBrowserRouter([{ path: '*', element: <Shell />, errorElement: <Broken /> }]);

export default function App() {
  return <RouterProvider router={router} />;
}
