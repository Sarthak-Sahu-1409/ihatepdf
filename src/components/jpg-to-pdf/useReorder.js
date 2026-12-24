import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { barHeight } from '../../lib/bar';

const START = 4; // px a mouse or a finger on the grip moves before the sheet lifts
const HOLD = 320; // ms a finger rests on the picture itself; anything quicker is a scroll
const EDGE = 64; // px from the top or bottom where the mat starts to scroll

function scrollerOf(element) {
  for (let el = element.parentElement; el; el = el.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight) return el;
  }
  return document.scrollingElement;
}

/** Which gap between the cells the pointer is closest to: { cell, side }. */
function gapAt(cells, x, y) {
  let best = null;
  cells.forEach((cell, index) => {
    const box = cell.getBoundingClientRect();
    const dx = x - (box.left + box.width / 2);
    const dy = y - (box.top + box.height / 2);
    const distance = Math.hypot(dx, dy);
    if (!best || distance < best.distance) best = { cell: index, side: dx < 0 ? 'before' : 'after', distance };
  });
  return best;
}

/**
 * Reorder sheets by dragging with a mouse, pen or finger. A mouse can pull the picture straight away; a finger uses the
 * grip, or rests on the picture for a moment, so a quick swipe still scrolls.
 *
 * Put `listRef` on the element around the cells, `data-cell={id}` on each cell and `data-carry` on the part that follows the
 * pointer. Call `grab(event, index)` on pointer down, with `data-grip` on the grip.
 * drag: null | { from, cell, side } says where a drop would land. `ids` is the current order; any change of order slides.
 */
export function useReorder({ ids, onMove, disabled }) {
  const list = useRef(null);
  const [drag, setDrag] = useState(null);
  const stop = useRef(null); // ends the drag in progress
  const before = useRef(new Map()); // id → where its sheet was on screen before the order changed

  const carriers = () => [...(list.current?.querySelectorAll('[data-carry]') ?? [])];

  const remember = useCallback(() => {
    before.current = new Map(carriers().map((el) => [el.closest('[data-cell]').dataset.cell, el.getBoundingClientRect()]));
  }, []);

  const order = ids.join();
  useLayoutEffect(() => {
    const was = before.current;
    before.current = new Map();
    if (!was.size || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const el of carriers()) {
      const old = was.get(el.closest('[data-cell]').dataset.cell);
      const now = el.getBoundingClientRect();
      if (!old || (Math.abs(old.x - now.x) < 1 && Math.abs(old.y - now.y) < 1)) continue;
      el.animate([{ transform: `translate(${old.x - now.x}px, ${old.y - now.y}px)` }, { transform: 'none' }], {
        duration: 240,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      });
    }
  }, [order]);

  useEffect(() => () => stop.current?.(), []);

  // The browser decides early on whether a touch scrolls, so this listener must be there from the start and not passive.
  const listRef = useCallback((el) => {
    list.current = el;
    const hold = (e) => stop.current?.lifted && e.cancelable && e.preventDefault();
    el.addEventListener('touchmove', hold, { passive: false });
    return () => {
      el.removeEventListener('touchmove', hold);
      list.current = null;
    };
  }, []);

  const grab = (e, from) => {
    if (disabled || e.button !== 0 || !e.isPrimary || ids.length < 2) return;
    stop.current?.();

    const cells = [...list.current.querySelectorAll('[data-cell]')];
    const carry = cells[from].querySelector('[data-carry]');
    const scroller = scrollerOf(list.current);
    const start = { x: e.clientX, y: e.clientY, scroll: scroller.scrollTop };
    const id = e.pointerId;
    const byGrip = Boolean(e.target.closest('[data-grip]'));
    const mustHold = e.pointerType === 'touch' && !byGrip;
    let at = { x: start.x, y: start.y };
    let gap = null;
    let frame = 0;

    const follow = () => {
      const isPage = scroller === document.scrollingElement;
      const box = isPage ? { top: barHeight(), bottom: innerHeight - 80 } : scroller.getBoundingClientRect(); // 80: the pinned action bar
      const pull = Math.max(0, box.top + EDGE - at.y) - Math.max(0, at.y - (box.bottom - EDGE));
      if (pull) scroller.scrollTop -= Math.max(-14, Math.min(14, pull / 4));
      carry.style.transform = `translate(${at.x - start.x}px, ${at.y - start.y + scroller.scrollTop - start.scroll}px)`;
      const next = gapAt(cells, at.x, at.y);
      if (next.cell !== gap?.cell || next.side !== gap?.side) {
        gap = next;
        setDrag({ from, cell: gap.cell, side: gap.side });
      }
      frame = requestAnimationFrame(follow);
    };

    const lift = () => {
      if (end.lifted) return;
      end.lifted = true;
      follow();
    };
    const timer = mustHold ? setTimeout(lift, HOLD) : 0;

    const onMovePointer = (ev) => {
      if (ev.pointerId !== id) return;
      at = { x: ev.clientX, y: ev.clientY };
      if (end.lifted) return;
      const far = Math.hypot(at.x - start.x, at.y - start.y);
      if (mustHold ? far > 10 : far > START) (mustHold ? end : lift)();
    };
    const onUp = (ev) => {
      if (ev.pointerId !== id) return;
      at = { x: ev.clientX, y: ev.clientY };
      if (end.lifted) gap = gapAt(cells, at.x, at.y); // the last frame can be older than a quick drop
      end(true);
    };
    const onCancel = (ev) => ev.pointerId === id && end();
    const onKey = (ev) => ev.key === 'Escape' && end();
    const noMenu = (ev) => ev.preventDefault(); // a long press would open the browser's own menu

    function end(drop = false) {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMovePointer);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('contextmenu', noMenu);
      stop.current = null;
      if (!end.lifted) return;
      const place = gap.side === 'after' ? gap.cell + 1 : gap.cell;
      const to = drop === true ? (place > from ? place - 1 : place) : from;
      if (to !== from) remember();
      carry.style.transform = '';
      setDrag(null);
      if (to !== from) onMove(from, to);
    }

    window.addEventListener('pointermove', onMovePointer);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
    if (e.pointerType === 'touch') window.addEventListener('contextmenu', noMenu);
    stop.current = end;
  };

  return { listRef, drag, grab, remember };
}
