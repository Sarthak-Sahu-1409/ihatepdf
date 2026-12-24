import { useEffect, useState } from 'react';
import { openForViewing } from '../../lib/pdfjs';

/** Opens a finished PDF for looking at, and closes it again when it is no longer on screen. */
export function useCopy(blob) {
  const [state, setState] = useState({ doc: null, failed: false });
  useEffect(() => {
    let doc = null;
    let gone = false;
    (async () => {
      try {
        const opened = await openForViewing(new Uint8Array(await blob.arrayBuffer()));
        if (gone) {
          opened.doc.loadingTask.destroy();
          return;
        }
        doc = opened.doc;
        setState({ doc, failed: false });
      } catch {
        if (!gone) setState({ doc: null, failed: true });
      }
    })();
    return () => {
      gone = true;
      doc?.loadingTask.destroy();
    };
  }, [blob]);
  return state;
}
