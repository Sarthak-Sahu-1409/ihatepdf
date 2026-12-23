import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Download, X } from 'lucide-react';
import { formatBytes, saveBlob } from '../../lib/files';

/** One finished JPG, filling the screen. It has its own step in the history, so Back closes it and leaves the result alone. */
export function JpgViewer({ images, index, onMove, onClose }) {
  const dialog = useRef(null);
  const image = images[index];
  const navigate = useNavigate();
  const { state } = useLocation();
  const step = useRef('none'); // 'none' → 'asked' → 'there'

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  useEffect(() => {
    if (state?.viewing) step.current = 'there';
    else if (step.current === 'none') {
      step.current = 'asked';
      navigate('.', { state: { ...state, viewing: true } });
    } else if (step.current === 'there') {
      if (dialog.current.open) dialog.current.close(); // Back was pressed
      else onClose();
    }
  }, [state, navigate, onClose]);

  const move = (by) => {
    if (images[index + by]) onMove(index + by);
  };

  return (
    <dialog
      ref={dialog}
      aria-label={`Page ${image.page} as a JPG`}
      className="mat fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 p-0 open:flex open:flex-col"
      onClose={() => (state?.viewing ? navigate(-1) : onClose())}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') move(-1);
        if (e.key === 'ArrowRight') move(1);
      }}
    >
      <div className="flex items-center gap-2 bg-mat-deep py-2 pl-4 pr-2">
        <p className="m-0 min-w-0 flex-1" role="status">
          <span className="block font-medium tabular-nums">
            Page {image.page}, {formatBytes(image.blob.size)}
          </span>
          <span className="block text-[13px] leading-5 tabular-nums text-mat-text">
            {image.width.toLocaleString()} × {image.height.toLocaleString()} px
          </span>
        </p>
        {images.length > 1 && (
          <>
            <button type="button" className="btn btn-icon hover:bg-mat" aria-label="Previous image" aria-disabled={index === 0} onClick={() => move(-1)}>
              <ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" opacity={index === 0 ? 0.4 : 1} />
            </button>
            <button type="button" className="btn btn-icon hover:bg-mat" aria-label="Next image" aria-disabled={index === images.length - 1} onClick={() => move(1)}>
              <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" opacity={index === images.length - 1 ? 0.4 : 1} />
            </button>
          </>
        )}
        <button type="button" className="btn btn-icon hover:bg-mat" aria-label={`Download ${image.name}`} onClick={() => saveBlob(image.blob, image.name)}>
          <Download size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <button type="button" className="btn btn-icon hover:bg-mat" aria-label="Close" onClick={() => dialog.current.close()}>
          <X size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
      <div className="grid min-h-0 flex-1 place-items-center p-4 sm:p-6">
        <img src={image.url} alt={`Page ${image.page}`} className="sheet max-h-full min-h-0 max-w-full object-contain" />
      </div>
    </dialog>
  );
}
