import { useEffect, useState } from 'react';
import { renderPage } from '../../lib/pdfjs';

const WIDEST = 900; // CSS pixels a page can take up on the mat

/**
 * One page of the PDF, drawn for the mat. Returns null until the first page is there, then keeps the previous page until
 * the next one is complete, so picture, size and number always belong together.
 * { doc, number, url, width, height, base }: width and height in points as displayed, base is page 1's shorter side.
 */
export function useShownPage(doc, number) {
  const [shown, setShown] = useState(null);

  useEffect(() => {
    if (!doc) return undefined;
    let gone = false;
    let url = null;
    const load = async () => {
      const [page, first] = await Promise.all([doc.getPage(number), doc.getPage(1)]);
      const { width, height } = page.getViewport({ scale: 1 });
      const start = first.getViewport({ scale: 1 });
      const next = { doc, number, url: null, width, height, base: Math.min(start.width, start.height) };
      try {
        const canvas = await renderPage(doc, number, { width: Math.min(WIDEST, window.innerWidth) });
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
        canvas.width = 0;
        if (blob && !gone) url = URL.createObjectURL(blob);
      } catch {
        // The size is known, so the mark can still be shown in its place on a blank sheet.
      }
      if (!gone) setShown({ ...next, url });
    };
    // A page this damaged has no known size. Show a blank A4 sheet; if the file cannot be stamped, saving will say why.
    load().catch(() => !gone && setShown({ doc, number, url: null, width: 595, height: 842, base: 595 }));
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [doc, number]);

  return shown?.doc === doc ? shown : null;
}
