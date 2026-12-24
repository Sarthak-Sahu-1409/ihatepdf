import { useState } from 'react';
import { X } from 'lucide-react';
import { Slider } from '../kit';

const SHORT = 6;

/** Everything placed so far, by page. Choosing one goes to it. */
export function PlacementList({ placements, signatures, selected, onGo, onRemove, onOpacity }) {
  const [all, setAll] = useState(false);
  if (!placements.length) return null;

  const sorted = [...placements].sort((a, b) => a.page - b.page || a.order - b.order);
  const shown = all ? sorted : sorted.slice(0, SHORT);
  return (
    <section>
      <h2 className="m-0 text-[15px] leading-6" style={{ fontStretch: '100%' }}>
        On this PDF
      </h2>
      <ul className="m-0 mt-2 list-none p-0">
        {shown.map((p) => (
          <li key={p.id} className={`flex items-center border-t border-line last:border-b ${p.id === selected?.id ? 'bg-desk' : ''}`}>
            <button type="button" className="flex min-h-12 min-w-0 flex-1 items-center gap-3 px-2 text-left hover:underline hover:underline-offset-4" aria-current={p.id === selected?.id || undefined} onClick={() => onGo(p)}>
              <span className="w-20 flex-none tabular-nums">Page {p.page}</span>
              <img src={signatures[p.signature].url} alt="" className="block max-h-8 max-w-[120px]" style={{ opacity: p.opacity }} />
            </button>
            <button type="button" className="btn btn-quiet btn-icon" aria-label={`Remove signature from page ${p.page}`} onClick={() => onRemove(p.id)}>
              <X size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {sorted.length > SHORT && (
        <button type="button" className="btn btn-quiet -ml-4 mt-1" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${sorted.length}`}
        </button>
      )}
      {selected && (
        <div className="mt-4">
          <Slider label="Opacity of this signature" min={20} max={100} step={5} value={Math.round(selected.opacity * 100)} format={(v) => `${v}%`} onChange={(v) => onOpacity(v / 100)} />
        </div>
      )}
    </section>
  );
}
