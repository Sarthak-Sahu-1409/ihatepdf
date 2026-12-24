import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { barHeight } from '../../lib/bar';

const EDGE = 72; // px from the edge of the screen where dragging starts to scroll
const SLACK = 6; // px a press may wander before it counts as a drag

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where each item is within the list, as currently drawn, including any animation or drag. */
function measure(list) {
  const origin = list.getBoundingClientRect();
  return [...list.children]
    .filter((el) => el.dataset.id)
    .map((el) => {
      const box = el.getBoundingClientRect();
      return { el, id: el.dataset.id, x: box.left - origin.left, y: box.top - origin.top, w: box.width, h: box.height };
    });
}

/** What scrolls when the drag reaches an edge: the mat itself on wide screens, the page on phones. */
function scrollArea(list) {
  const stage = list.closest('.tool-stage');
  if (stage && getComputedStyle(stage).overflowY === 'auto') {
    const box = stage.getBoundingClientRect();
    return { target: stage, top: box.top, bottom: box.bottom };
  }
  const covered = document.querySelector('.tool-action')?.offsetHeight ?? 0;
  return { target: document.scrollingElement, top: barHeight(), bottom: window.innerHeight - covered };
}

/**
 * Drag to reorder for a list that may wrap, with mouse, pen or touch. `list` is a ref to the <ol>.
 *
 *   <li data-id={id} style={reorder.styleOf(index)}>
 *   <span {...reorder.grip(id)}>     the part that starts a drag. Give it `touch-action: none` if fingers may use it
 *
 * onDrop(from, to) should reorder the state. Call glide() just before any other change of order or length,
 * and the items slide to their new places instead of jumping.
 */
export function useReorder(list, onDrop) {
  const session = useRef(null);
  const before = useRef(null);
  const justDragged = useRef(false);
  const [drag, setDrag] = useState(null); // { id, from, to, slots }

  const glide = useCallback(() => {
    if (list.current && !still()) before.current = new Map(measure(list.current).map((m) => [m.id, m]));
  }, [list]);

  useLayoutEffect(() => {
    const was = before.current;
    before.current = null;
    if (!was || !list.current) return;
    for (const { el } of measure(list.current)) for (const running of el.getAnimations()) running.cancel();
    for (const { el, id, x, y } of measure(list.current)) {
      const old = was.get(id);
      if (!old || Math.abs(old.x - x) + Math.abs(old.y - y) < 1) continue;
      el.animate([{ translate: `${old.x - x}px ${old.y - y}px` }, { translate: '0 0' }], { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    }
  });

  const follow = useCallback(() => {
    const s = session.current;
    const origin = list.current.getBoundingClientRect();
    const home = s.slots[s.from];
    // Kept inside the list, or the sheet would stretch the page and scroll it for ever.
    const keep = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high));
    const dx = keep(s.x - origin.left - s.startX, -home.x, origin.width - home.x - home.w);
    const dy = keep(s.y - origin.top - s.startY, -home.y, origin.height - home.y - home.h);
    home.el.style.translate = `${dx}px ${dy}px`;

    const far = s.slots.map((slot) => Math.hypot(home.x + home.w / 2 + dx - slot.x - slot.w / 2, home.y + home.h / 2 + dy - slot.y - slot.h / 2));
    const to = far.indexOf(Math.min(...far));
    if (to !== s.to) {
      s.to = to;
      setDrag((d) => ({ ...d, to }));
    }
  }, [list]);

  const finish = useCallback(
    (commit) => {
      const s = session.current;
      session.current = null;
      if (!s?.slots) return;
      cancelAnimationFrame(s.frame);
      window.removeEventListener('keydown', s.onKey);
      glide();
      s.slots[s.from].el.style.translate = '';
      // The browser still sends a click for this press. It must not open the file.
      justDragged.current = true;
      setTimeout(() => (justDragged.current = false));
      setDrag(null);
      if (commit && s.to !== s.from) onDrop(s.from, s.to);
    },
    [glide, onDrop],
  );

  const begin = useCallback(() => {
    const s = session.current;
    const origin = list.current.getBoundingClientRect();
    s.slots = measure(list.current);
    s.from = s.to = s.slots.findIndex((slot) => slot.id === s.id);
    s.startX -= origin.left;
    s.startY -= origin.top;
    setDrag({ id: s.id, from: s.from, to: s.to, slots: s.slots });

    s.onKey = (e) => e.key === 'Escape' && finish(false);
    window.addEventListener('keydown', s.onKey);

    const area = scrollArea(list.current);
    const tick = () => {
      if (session.current !== s) return;
      const over = Math.max(0, s.y - (area.bottom - EDGE)) - Math.max(0, area.top + EDGE - s.y);
      if (over) {
        area.target.scrollBy({ top: Math.min(18, Math.max(-18, over / 4)), behavior: 'instant' });
        follow();
      }
      s.frame = requestAnimationFrame(tick);
    };
    s.frame = requestAnimationFrame(tick);
  }, [finish, follow, list]);

  useEffect(
    () => () => {
      const s = session.current;
      session.current = null;
      if (!s?.slots) return;
      cancelAnimationFrame(s.frame);
      window.removeEventListener('keydown', s.onKey);
    },
    [],
  );

  const grip = (id, { touch = true } = {}) => ({
    onPointerDown: (e) => {
      if (e.button !== 0 || !e.isPrimary || session.current || (!touch && e.pointerType === 'touch')) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      session.current = { id, pointer: e.pointerId, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY };
    },
    onPointerMove: (e) => {
      const s = session.current;
      if (s?.pointer !== e.pointerId) return;
      s.x = e.clientX;
      s.y = e.clientY;
      if (!s.slots) {
        if (Math.hypot(s.x - s.startX, s.y - s.startY) < SLACK) return;
        begin();
      }
      follow();
    },
    onPointerUp: (e) => session.current?.pointer === e.pointerId && finish(true),
    onPointerCancel: (e) => session.current?.pointer === e.pointerId && finish(false),
  });

  /** Where an item would end up if you let go now. Without a drag, that is where it is. */
  const placeOf = (index) => {
    if (!drag) return index;
    if (index === drag.from) return drag.to;
    if (index > drag.from && index <= drag.to) return index - 1;
    if (index < drag.from && index >= drag.to) return index + 1;
    return index;
  };

  /** Items between the old and the new place step aside. The dragged one is moved directly, without a render. */
  const styleOf = (index) => {
    if (!drag || index === drag.from) return undefined;
    const here = drag.slots[index];
    const there = drag.slots[placeOf(index)];
    return { translate: `${there.x - here.x}px ${there.y - here.y}px`, transition: 'translate 220ms var(--ease-out)' };
  };

  const wasDrag = useCallback(() => justDragged.current, []);

  return { grip, styleOf, placeOf, glide, wasDrag, dragId: drag?.id ?? null };
}
