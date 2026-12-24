import { useEffect, useRef, useState } from 'react';
import { drawStrokes, PAD_RATIO } from './ink';

/** Draw with a finger, pen or mouse. Finished strokes live in the parent; the one being drawn lives here. */
export function DrawPad({ strokes, color, onStroke }) {
  const canvas = useRef(null);
  const live = useRef(null); // { pointer, type, points } while a stroke is being drawn
  const paint = useRef(() => {});
  const frame = useRef(0);
  const [drawing, setDrawing] = useState(false);

  useEffect(() => {
    const el = canvas.current;
    paint.current = () => {
      const { width, height } = el.getBoundingClientRect();
      const density = window.devicePixelRatio || 1;
      const w = Math.max(1, Math.round(width * density));
      const h = Math.max(1, Math.round(height * density));
      if (el.width !== w || el.height !== h) {
        el.width = w;
        el.height = h;
      }
      const ctx = el.getContext('2d');
      ctx.clearRect(0, 0, w, h);
      drawStrokes(ctx, live.current ? [...strokes, live.current.points] : strokes, w, color);
    };
    paint.current();
  }, [strokes, color]);

  useEffect(() => {
    const repaint = () => paint.current();
    const watcher = new ResizeObserver(repaint);
    watcher.observe(canvas.current);
    window.addEventListener('resize', repaint); // zooming changes the pixel density without changing the size
    return () => {
      watcher.disconnect();
      window.removeEventListener('resize', repaint);
      cancelAnimationFrame(frame.current);
    };
  }, []);

  const add = (event) => {
    const rect = canvas.current.getBoundingClientRect();
    const { points } = live.current;
    const point = [(event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.width];
    const last = points.at(-1);
    if (!last || Math.hypot(point[0] - last[0], point[1] - last[1]) > 0.0015) points.push(point);
  };

  const start = (e) => {
    // One finger draws, and a palm that rests on the pad is ignored. If the palm came first, the pen takes over.
    const overPalm = e.pointerType === 'pen' && live.current?.type === 'touch';
    if ((live.current && !overPalm) || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    live.current = { pointer: e.pointerId, type: e.pointerType, points: [] };
    add(e);
    setDrawing(true);
    paint.current();
  };

  const move = (e) => {
    if (live.current?.pointer !== e.pointerId) return;
    const between = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const event of between.length ? between : [e]) add(event);
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => paint.current());
  };

  const end = (e) => {
    if (live.current?.pointer !== e.pointerId) return;
    const { points } = live.current;
    live.current = null;
    setDrawing(false);
    onStroke(points);
  };

  const empty = strokes.length === 0 && !drawing;
  return (
    <div className="sign-pad relative select-none border border-[#8b9690] bg-paper">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-[6%] top-[74%] border-t border-line" />
      {empty && (
        <p aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[46%] m-0 -translate-y-1/2 text-center text-ink-3">
          Sign here with a finger or mouse
        </p>
      )}
      <canvas
        ref={canvas}
        role="img"
        aria-label={empty ? 'Drawing pad, empty. To sign with the keyboard, choose Type.' : `Drawing pad with ${strokes.length} ${strokes.length === 1 ? 'stroke' : 'strokes'}`}
        className="relative block w-full cursor-crosshair touch-none select-none"
        style={{ aspectRatio: PAD_RATIO }}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      />
    </div>
  );
}
