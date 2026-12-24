import { Minus, Plus, Trash2 } from 'lucide-react';

const icon = { size: 18, strokeWidth: 1.75, 'aria-hidden': true };

/**
 * Under the page: buttons for the selected signature, or the next thing to do when none is selected.
 * `copies` counts what "Put on every page" added, `lacking` the pages that do not have this signature yet.
 */
export function PlacementTools({ selected, page, copies, lacking, copying, canPlace, first, offerLast, onResize, onEveryPage, onUndoEveryPage, onRemove, onPlace, onMake, onLast }) {
  if (!selected) {
    return (
      <div className="sign-tools">
        {/* On wide screens the panel has this button. Placing the first one is the main button's job. */}
        {!(first && canPlace) && (
          <button type="button" className="btn btn-onmat min-[900px]:hidden" onClick={canPlace ? onPlace : onMake}>
            {canPlace ? `Put it on page ${page}` : 'Make a signature'}
          </button>
        )}
        {offerLast && (
          <button type="button" className="btn btn-onmat" onClick={onLast}>
            Go to last page
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="sign-tools" role="group" aria-label="Selected signature">
      <button type="button" className="btn btn-onmat btn-icon" aria-label="Smaller" title="Smaller" onClick={() => onResize(1 / 1.1)}>
        <Minus {...icon} />
      </button>
      <button type="button" className="btn btn-onmat btn-icon" aria-label="Larger" title="Larger" onClick={() => onResize(1.1)}>
        <Plus {...icon} />
      </button>
      {(copies > 0 || lacking > 0) && (
        <button type="button" className="btn btn-onmat" onClick={copying ? undefined : copies ? onUndoEveryPage : onEveryPage} aria-disabled={copying}>
          {copies ? 'Undo every page' : 'Put on every page'}
        </button>
      )}
      <button type="button" className="btn btn-onmat btn-icon" aria-label={`Remove from page ${page}`} title="Remove" onClick={onRemove}>
        <Trash2 {...icon} />
      </button>
    </div>
  );
}
