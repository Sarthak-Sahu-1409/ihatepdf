import { ArrowLeft, ArrowRight, GripVertical, RotateCcw, RotateCw, X } from 'lucide-react';
import { pageFor } from './paper';

const icon = { size: 18, strokeWidth: 1.75, 'aria-hidden': true };
const button = 'btn btn-icon hover:bg-mat-deep aria-disabled:opacity-40 aria-disabled:hover:bg-transparent';

/** One image as the page it will become, with its controls underneath. `drop` marks where a dragged sheet would land. */
export function ImageSheet({ item, index, count, page, margin, lifted, drop, disabled, onGrab, onMove, onTurn, onRemove }) {
  const { file, width, height, thumb, turn } = item;
  const { ratio, edgeX, edgeY } = pageFor(item, page, margin);
  // Turning a picture turns its page with it. Only a square picture leaves an A4 or Letter page standing.
  const pageTurns = page === 'fit' || width !== height;
  const spin = turn ? `rotate(${turn}deg)` : undefined;
  const first = index === 0;
  const last = index === count - 1;

  return (
    <li data-cell={item.id} className="relative select-none" style={{ zIndex: lifted ? 5 : undefined, WebkitTouchCallout: 'none' }}>
      {drop && <span aria-hidden="true" className={`absolute inset-y-0 w-1 bg-knife ${drop === 'before' ? '-left-[14px]' : '-right-[14px]'}`} />}
      <div data-carry="" className={`grid aspect-square place-items-center ${count > 1 && !disabled ? 'cursor-grab' : ''}`} onPointerDown={(e) => onGrab(e, index)}>
        <span
          className="sheet pointer-events-none"
          data-lifted={lifted || undefined}
          style={{ width: `${Math.min(1, ratio) * 100}%`, aspectRatio: ratio, transform: pageTurns ? spin : undefined }}
        >
          <span className="absolute" style={{ inset: `${edgeY * 100}% ${edgeX * 100}%` }}>
            <img
              src={thumb}
              alt={file.name}
              draggable="false"
              className="block h-full w-full object-contain transition-transform duration-200"
              style={{ transform: pageTurns ? undefined : spin }}
            />
          </span>
        </span>
      </div>

      <div className="mx-auto mt-2 w-full max-w-[176px] text-[13px] tabular-nums text-mat-text">
        <div className="flex items-center justify-between">
          <button type="button" className={button} data-move={`${item.id}-earlier`} aria-label={`Move ${file.name} earlier`} aria-disabled={first || disabled} onClick={() => !first && !disabled && onMove(index, index - 1, 'earlier')}>
            <ArrowLeft {...icon} />
          </button>
          {count > 1 ? (
            <span data-grip="" aria-hidden="true" className="flex h-11 flex-1 cursor-grab touch-none items-center justify-center" onPointerDown={(e) => onGrab(e, index)}>
              <GripVertical {...icon} size={16} />
              {index + 1}
            </span>
          ) : (
            <span>1</span>
          )}
          <button type="button" className={button} data-move={`${item.id}-later`} aria-label={`Move ${file.name} later`} aria-disabled={last || disabled} onClick={() => !last && !disabled && onMove(index, index + 1, 'later')}>
            <ArrowRight {...icon} />
          </button>
        </div>
        <div className="flex justify-between">
          <button type="button" className={button} aria-label={`Turn ${file.name} left`} disabled={disabled} onClick={() => onTurn(-90)}>
            <RotateCcw {...icon} />
          </button>
          <button type="button" className={button} aria-label={`Turn ${file.name} right`} disabled={disabled} onClick={() => onTurn(90)}>
            <RotateCw {...icon} />
          </button>
          <button type="button" className={button} data-remove={item.id} aria-label={`Remove ${file.name}`} disabled={disabled} onClick={onRemove}>
            <X {...icon} />
          </button>
        </div>
      </div>
    </li>
  );
}
