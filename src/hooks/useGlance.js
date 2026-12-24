import { useEffect, useState } from 'react';
import { explain } from '../lib/messages';
import { openForViewing } from '../lib/pdfjs';

/** A quick look into a PDF, for a picture of it: { doc, locked, error }. All empty until it has been read. */
export function useGlance(blob) {
  const [seen, setSeen] = useState({});

  useEffect(() => {
    let opened = null;
    let gone = false;
    (async () => {
      try {
        const { doc } = await openForViewing(new Uint8Array(await blob.arrayBuffer()));
        if (gone) return doc.loadingTask.destroy();
        opened = doc;
        setSeen({ blob, doc });
      } catch (error) {
        if (!gone) setSeen(error.code === 'PASSWORD_REQUIRED' ? { blob, locked: true } : { blob, error: explain(error) });
      }
    })();
    return () => {
      gone = true;
      opened?.loadingTask.destroy();
    };
  }, [blob]);

  const { doc = null, locked = false, error = null } = seen.blob === blob ? seen : {};
  return { doc, locked, error };
}
