import { useEffect, useRef, useState } from 'react';
import { PageImage } from '../kit';
import { PlacedSignature } from './PlacedSignature';

/** One page, as large as the space allows, with its signatures on top. `view` is { page, width, height } in points. */
export function SigningPage({ doc, view, placements, signatures, selectedId, focusId, onFocused, onSelect, onChange, onRemove, sheetRef }) {
  const [drawn, setDrawn] = useState(0);
  const image = useRef(null);

  // Redraw in steps, so dragging the edge of the window does not redraw the page for every pixel.
  useEffect(() => {
    const watcher = new ResizeObserver(([entry]) => setDrawn(Math.ceil(entry.contentRect.width / 100) * 100));
    watcher.observe(image.current);
    return () => watcher.disconnect();
  }, []);

  return (
    <div className="sign-area">
      <div ref={sheetRef} tabIndex={-1} className="sheet sign-sheet" style={{ '--ratio': view.width / view.height }}>
        <div ref={image} className="absolute inset-0 overflow-hidden">
          {drawn > 0 && <PageImage key={view.page} doc={doc} pageNumber={view.page} width={drawn} alt={`Page ${view.page}`} />}
        </div>
        <div className="absolute inset-0" onClick={(e) => e.target === e.currentTarget && onSelect(null)}>
          {placements.map((p, i) => (
            <PlacedSignature
              key={p.id}
              box={p}
              page={view}
              url={signatures[p.signature].url}
              opacity={p.opacity}
              label={`Signature${placements.length > 1 ? ` ${i + 1} of ${placements.length}` : ''} on page ${view.page}. Arrow keys move it, plus and minus resize it, Delete removes it.`}
              selected={p.id === selectedId}
              takeFocus={p.id === focusId}
              onFocused={onFocused}
              onSelect={() => onSelect(p.id)}
              onChange={(box) => onChange(p.id, box)}
              onRemove={() => onRemove(p.id)}
              onLeave={() => onSelect(null)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
