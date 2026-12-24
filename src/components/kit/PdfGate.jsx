import { useEffect } from 'react';
import { DropStage } from './DropStage';
import { ErrorNotice, PasswordForm, RestrictedNotice } from './Notices';
import { plural } from '../../lib/files';
import { takeHandOff } from '../../lib/handoff';

/**
 * Everything that can happen on the mat before a single PDF is ready: empty, loading, locked, restricted, unreadable.
 * Renders `children` once pdf.status is 'ready'. `pdf` comes from usePdf().
 */
export function PdfGate({ pdf, children }) {
  const { open } = pdf;

  // A file passed on from the landing page or from another tool's result.
  useEffect(() => {
    const files = takeHandOff();
    if (files?.length) open(files);
  }, [open]);

  return (
    <>
      <p className="sr-only" role="status">
        {pdf.status === 'ready' ? `The PDF is open, ${plural(pdf.pageCount, 'page')}` : ''}
      </p>
      <Stage pdf={pdf}>{children}</Stage>
    </>
  );
}

function Stage({ pdf, children }) {
  if (pdf.status === 'ready') return children;
  if (pdf.status === 'password') {
    return (
      <div className="grid min-h-full place-items-center">
        <PasswordForm fileName={pdf.file.name} error={pdf.error} onSubmit={pdf.unlock} onCancel={pdf.close} />
      </div>
    );
  }
  if (pdf.status === 'restricted') {
    return (
      <div className="grid min-h-full place-items-center">
        <RestrictedNotice fileName={pdf.file.name} onContinue={pdf.accept} onCancel={pdf.close} />
      </div>
    );
  }
  return (
    <DropStage onFiles={pdf.open} busy={pdf.status === 'loading'}>
      {pdf.status === 'error' && <ErrorNotice error={pdf.error} />}
    </DropStage>
  );
}
