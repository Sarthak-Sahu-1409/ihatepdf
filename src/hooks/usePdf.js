import { useCallback, useEffect, useRef, useState } from 'react';
import { openForViewing } from '../lib/pdfjs';
import { isPdf } from '../lib/files';
import { AppError, explain } from '../lib/messages';

const EMPTY = { status: 'empty', file: null, read: null, doc: null, pageCount: 0, password: undefined, error: null };

/**
 * One open PDF.
 *
 * status: 'empty' | 'loading' | 'password' | 'restricted' | 'ready' | 'error'
 *   password   → show <PasswordForm onSubmit={pdf.unlock} error={pdf.error} />
 *   restricted → show <RestrictedNotice onContinue={pdf.accept} />
 *   ready      → use pdf.doc (pdf.js, for viewing), pdf.read() + pdf.password (for the engine), pdf.pageCount
 *
 * read() gives the bytes. It is a function because React's development build walks through whatever is in props, byte by byte.
 */
export function usePdf() {
  const [state, setState] = useState(EMPTY);
  const [others, setOthers] = useState(0); // files dropped along with this one, which stay unopened
  const ticket = useRef(0); // a newer open() wins over a slower, older one
  const docRef = useRef(null);

  const release = () => {
    docRef.current?.loadingTask?.destroy();
    docRef.current = null;
  };

  useEffect(() => release, []);

  const load = useCallback(async (file, password) => {
    const mine = ++ticket.current;
    setState((s) => ({ ...s, status: 'loading', file, error: null }));
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { doc, restricted } = await openForViewing(bytes, password);
      if (mine !== ticket.current) {
        doc.loadingTask.destroy();
        return;
      }
      release();
      docRef.current = doc;
      setState({
        status: restricted ? 'restricted' : 'ready',
        file,
        read: () => bytes,
        doc,
        pageCount: doc.numPages,
        password,
        error: null,
      });
    } catch (error) {
      if (mine !== ticket.current) return;
      const wrong = error.code === 'PASSWORD_WRONG';
      if (wrong || error.code === 'PASSWORD_REQUIRED') {
        setState({ ...EMPTY, status: 'password', file, error: wrong ? explain(error) : null });
      } else {
        setState({ ...EMPTY, status: 'error', file, error: explain(error) });
      }
    }
  }, []);

  const open = useCallback(
    (files) => {
      const file = files.find(isPdf) ?? files[0];
      setOthers(files.length - 1);
      if (!isPdf(file)) {
        setState((s) => ({ ...(s.status === 'ready' ? s : EMPTY), status: s.status === 'ready' ? 'ready' : 'error', error: explain(new AppError('NOT_PDF', file.name)) }));
        return Promise.resolve();
      }
      return load(file, undefined);
    },
    [load],
  );

  const unlock = useCallback((password) => load(state.file, password), [load, state.file]);
  const accept = useCallback(() => setState((s) => ({ ...s, status: 'ready' })), []);
  const close = useCallback(() => {
    ticket.current++;
    release();
    setState(EMPTY);
  }, []);

  return { ...state, others, open, unlock, accept, close };
}
