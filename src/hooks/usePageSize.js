import { useEffect, useState } from 'react';

/** Size of a page as displayed, in points. null until it is known. */
export function usePageSize(doc, pageNumber = 1) {
  const [size, setSize] = useState(null);
  useEffect(() => {
    if (!doc) return undefined;
    let gone = false;
    doc.getPage(pageNumber).then(
      (page) => {
        const { width, height } = page.getViewport({ scale: 1 });
        if (!gone) setSize({ width, height });
      },
      () => {}, // an unreadable page shows its own message where it is drawn
    );
    return () => {
      gone = true;
    };
  }, [doc, pageNumber]);
  return size;
}
