/**
 * Carries files from one page to the next inside the app (landing → tool, or one tool's result → another tool).
 * Memory only: nothing is stored, and a reload clears it.
 */
let pending = null;

/** `path` is the page they are for. */
export function handOff(files, path) {
  pending = { files: Array.from(files), path };
}

// Going Back before that page has loaded calls it off. Otherwise the files would turn up in the next tool that opens.
if (!import.meta.env.SSR) {
  window.addEventListener('popstate', () => {
    pending = null;
  });
}

/** Returns the files waiting for this page once, then forgets them. */
export function takeHandOff() {
  const sent = pending;
  pending = null;
  return sent?.path === window.location.pathname ? sent.files : null;
}
