import { useEffect, useState } from 'react';

const MOST = 300; // looking up every page of a book would hold up the work

/** The sizes of a PDF's first pages as displayed, in points: [{ number, width, height }]. Empty until they are known. */
export function usePageSizes(doc) {
  const [found, setFound] = useState(null); // { doc, sizes }

  useEffect(() => {
    if (!doc) return undefined;
    let gone = false;
    (async () => {
      const sizes = [];
      for (let number = 1; number <= Math.min(doc.numPages, MOST) && !gone; number++) {
        try {
          const { width, height } = (await doc.getPage(number)).getViewport({ scale: 1 });
          sizes.push({ number, width, height });
        } catch {
          // An unreadable page shows its own message where it is drawn.
        }
      }
      if (!gone) setFound({ doc, sizes });
    })();
    return () => {
      gone = true;
    };
  }, [doc]);

  return found?.doc === doc ? found.sizes : [];
}
