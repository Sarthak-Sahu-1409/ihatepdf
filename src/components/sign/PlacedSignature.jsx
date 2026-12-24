import { useEffect, useRef, useState } from 'react';
import { inside, moved, scaled, stretched } from './geometry';

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const STEP = 2; // points
const BIG_STEP = 20;
const SLOP = 3; // pixels a tap may wobble before it counts as a drag

/** One signature lying on the page. `box` is in fractions of the page, `page` its size in points. */
export function PlacedSignature({ box, page, url, opacity, label, selected, takeFocus, onFocused, onSelect, onChange, onRemove, onLeave }) {
  const root = useRef(null);
  const button = useRef(null);
  const grip = useRef(null); // the drag in progress
  const [live, setLive] = useState(null); // where it is during a drag; the parent hears about it at the end
  const shown = live ?? box;

  useEffect(() => {
    if (!takeFocus) return;
    button.current.focus({ preventScroll: true });
    onFocused();
  }, [takeFocus, onFocused]);

  const grab = (e) => {
    if (e.button !== 0 || grip.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const sheet = root.current.parentElement.getBoundingClientRect();
    grip.current = { kind: e.currentTarget.dataset.grip, pointer: e.pointerId, x: (e.clientX - sheet.left) / sheet.width, y: (e.clientY - sheet.top) / sheet.height, moving: false, box };
    onSelect();
  };

  const drag = (e) => {
    const g = grip.current;
    if (g?.pointer !== e.pointerId) return;
    // Measured afresh each time, so scrolling or resizing halfway does not throw it off.
    const sheet = root.current.parentElement.getBoundingClientRect();
    const dx = (e.clientX - sheet.left) / sheet.width - g.x;
    const dy = (e.clientY - sheet.top) / sheet.height - g.y;
    if (!g.moving && Math.hypot(dx * sheet.width, dy * sheet.height) < SLOP) return;
    g.moving = true;
    if (g.kind === 'move') {
      g.latest = inside({ ...box, x: box.x + dx, y: box.y + dy });
    } else {
      const width = box.w * sheet.width;
      const height = box.h * sheet.height;
      g.latest = stretched(box, 1 + (dx * sheet.width * width + dy * sheet.height * height) / (width * width + height * height));
    }
    setLive(g.latest);
  };

  const drop = (e) => {
    const g = grip.current;
    if (g?.pointer !== e.pointerId) return;
    grip.current = null;
    setLive(null);
    if (g.latest) onChange(g.latest);
  };

  const onKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const arrow = ARROWS[e.key];
    const step = e.shiftKey ? BIG_STEP : STEP;
    if (arrow) onChange(moved(box, page, arrow[0] * step, arrow[1] * step));
    else if (e.key === '+' || e.key === '=') onChange(scaled(box, 1.1));
    else if (e.key === '-' || e.key === '_') onChange(scaled(box, 1 / 1.1));
    else if (e.key === 'Delete' || e.key === 'Backspace') onRemove();
    else if (e.key === 'Escape') onLeave();
    else return;
    e.preventDefault();
  };

  const pointer = { onPointerDown: grab, onPointerMove: drag, onPointerUp: drop, onPointerCancel: drop, onLostPointerCapture: drop };

  return (
    <div
      ref={root}
      className="placed"
      data-selected={selected || undefined}
      style={{ left: `${shown.x * 100}%`, top: `${shown.y * 100}%`, width: `${shown.w * 100}%`, height: `${shown.h * 100}%` }}
    >
      <img src={url} alt="" draggable="false" style={{ opacity }} />
      <button
        ref={button}
        type="button"
        className="placed-grab"
        data-grip="move"
        aria-label={label}
        aria-pressed={selected}
        aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight + - Delete"
        onFocus={onSelect}
        onClick={onSelect}
        onKeyDown={onKeyDown}
        {...pointer}
      />
      {selected && <span aria-hidden="true" className="placed-corner" data-grip="stretch" {...pointer} />}
    </div>
  );
}
