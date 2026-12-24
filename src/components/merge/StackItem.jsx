import { ArrowLeft, ArrowRight, GripVertical, Lock, X } from 'lucide-react';
import { FileName, PageImage, PasswordForm, RestrictedNotice } from '../kit';
import { plural } from '../../lib/files';

const icon = { size: 18, strokeWidth: 1.75, 'aria-hidden': true };

const WAITING = {
  waiting: 'Waiting',
  reading: 'Reading…',
  password: 'Locked',
  restricted: 'Editing limits',
};

function countLine({ status, pageCount, out }) {
  if (status !== 'ready') return WAITING[status];
  if (out.size === pageCount) return 'No pages picked, so it is skipped';
  return out.size ? `${pageCount - out.size} of ${plural(pageCount, 'page')}` : plural(pageCount, 'page');
}

/** One file on the mat: its number in the order, a stack showing the first page that goes in, and what can be done with it. */
export function StackItem({ item, index, count, asking, reorder, busy, onStep, onOpen, onRemove, onUnlock, onAccept }) {
  const { id, name, status, doc, pageCount, out } = item;
  const shell = { 'data-id': id, style: reorder.styleOf(index) };
  const number = <span className="stack-number">{reorder.placeOf(index) + 1}</span>;

  if (asking) {
    return (
      <li {...shell} className="stack stack-asking">
        {number}
        {status === 'password' ? (
          <PasswordForm fileName={name} error={item.error} onSubmit={(password) => onUnlock(item, password)} onCancel={() => onRemove(item, index)} cancelLabel="Leave it out" />
        ) : (
          <RestrictedNotice fileName={name} onContinue={() => onAccept(item)} onCancel={() => onRemove(item, index)} cancelLabel="Leave it out" />
        )}
      </li>
    );
  }

  const ready = status === 'ready';
  const canOpen = ready && pageCount > 1 && !busy;
  const kept = pageCount - out.size;
  const under = ready ? Math.min(2, (kept || pageCount) - 1) : 0;
  let first = 1;
  while (kept && out.has(first)) first++;
  const dragging = reorder.dragId === id;
  const canDrag = count > 1 && !busy;

  return (
    <li {...shell} className="stack" data-dragging={dragging}>
      {number}
      {canDrag && (
        <span className="stack-grip" aria-hidden="true" {...reorder.grip(id)}>
          <GripVertical {...icon} />
        </span>
      )}
      {/* Pressing the stack is a shortcut for the Pages button, which is the one keyboards and screen readers get. */}
      <div
        className="stack-pile"
        style={{ cursor: canDrag ? undefined : canOpen ? 'pointer' : 'default' }}
        onClick={() => canOpen && !reorder.wasDrag() && onOpen(id)}
        {...(canDrag ? reorder.grip(id, { touch: false }) : {})}
      >
        {under > 1 && <span className="stack-under" style={{ transform: 'translate(8px, 8px)' }} />}
        {under > 0 && <span className="stack-under" style={{ transform: 'translate(4px, 4px)' }} />}
        <span className="sheet" data-dimmed={(ready && !kept) || undefined} data-lifted={dragging || undefined}>
          {ready ? (
            <PageImage doc={doc} pageNumber={first} />
          ) : (
            <span className="grid aspect-[1/1.414] place-items-center text-[13px] text-ink-3">{status === 'password' ? <Lock {...icon} /> : null}</span>
          )}
        </span>
      </div>
      <div className="stack-text">
        <p className="m-0 line-clamp-2 break-words font-medium leading-5" title={name}>
          <FileName>{name}</FileName>
        </p>
        <p className="m-0 mt-0.5 text-[13px] leading-5 tabular-nums text-mat-text">{countLine(item)}</p>
      </div>
      <div className="stack-tools">
        {count > 1 && (
          <>
            <button
              type="button"
              className="btn btn-icon"
              data-do="earlier"
              aria-label={`Move ${name} earlier`}
              aria-disabled={index === 0 || busy}
              onClick={() => onStep(item, index, -1)}
            >
              <ArrowLeft {...icon} className="stack-arrow" />
            </button>
            <button
              type="button"
              className="btn btn-icon"
              data-do="later"
              aria-label={`Move ${name} later`}
              aria-disabled={index === count - 1 || busy}
              onClick={() => onStep(item, index, 1)}
            >
              <ArrowRight {...icon} className="stack-arrow" />
            </button>
          </>
        )}
        {ready && pageCount > 1 && (
          <button type="button" className="btn px-3" data-do="pages" aria-label={`Choose pages of ${name}`} disabled={busy} onClick={() => onOpen(id)}>
            Pages
          </button>
        )}
        <button type="button" className="btn btn-icon" data-do="remove" aria-label={`Remove ${name}`} disabled={busy} onClick={() => onRemove(item, index)}>
          <X {...icon} />
        </button>
      </div>
    </li>
  );
}
