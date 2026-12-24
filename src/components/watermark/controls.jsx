import { useId } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { Field, FilePicker, Segments, Slider } from '../kit';
import { COLORS } from './stamp';

const SUGGESTIONS = ['Draft', 'Copy', 'Confidential'];
const degrees = (v) => `${v}°`;
const percent = (v) => `${v}%`;

/** Which pages. Sits at the top of the panel, because people used to miss it and stamp every page. */
export function PageChoice({ which, onWhich, range, onRange, problem, note, disabled }) {
  return (
    <div>
      <Segments
        legend="Pages to stamp"
        value={which}
        onChange={onWhich}
        disabled={disabled}
        options={[
          { value: 'all', name: 'All' },
          { value: 'odd', name: 'Odd' },
          { value: 'even', name: 'Even' },
          { value: 'range', name: 'Range' },
        ]}
      />
      {which === 'range' && (
        <div className="mt-3">
          <Field label="Page range" error={problem} hint={note}>
            {(ids) => <input {...ids} type="text" inputMode="text" autoComplete="off" className="input" placeholder="1-3, 8" value={range} disabled={disabled} onChange={(e) => onRange(e.target.value)} />}
          </Field>
        </div>
      )}
      {which !== 'range' && (
        <p className="field-hint" role="status" style={problem ? { color: 'var(--color-pen)' } : undefined}>
          {problem ?? (which !== 'all' && note)}
        </p>
      )}
    </div>
  );
}

function ColorChoice({ value, onChange, disabled }) {
  const name = useId();
  return (
    <fieldset className="options flex items-center justify-between" disabled={disabled}>
      <legend className="sr-only">Colour</legend>
      <span aria-hidden="true" className="font-medium">
        Colour
      </span>
      <div className="flex">
        {COLORS.map((c) => (
          <label key={c.value} title={c.name} className="relative grid h-11 w-11 cursor-pointer place-items-center">
            <input
              type="radio"
              name={name}
              aria-label={c.name}
              className="peer absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0"
              checked={value === c.value}
              onChange={() => onChange(c.value)}
            />
            <span
              aria-hidden="true"
              className="h-7 w-7 rounded-[2px] outline-offset-2 outline-ink peer-checked:outline-2 peer-focus-visible:outline-4"
              style={{ background: c.value }}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function TextControls({ text, onChange, size, maxSize, sizeNote, disabled }) {
  const set = (change) => onChange((t) => ({ ...t, ...change }));
  return (
    <>
      <div>
        <Field label="What it says">
          {(ids) => <input {...ids} type="text" autoComplete="off" className="input" value={text.value} disabled={disabled} onChange={(e) => set({ value: e.target.value })} />}
        </Field>
        <div className="mt-2 flex gap-2">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" className="btn btn-plain px-3 text-[14px]" disabled={disabled} onClick={() => set({ value: s })}>
              {s}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-col">
        <ColorChoice value={text.color} onChange={(color) => set({ color })} disabled={disabled} />
        <Slider label="Size" value={size} min={8} max={maxSize} step={2} format={(v) => `${v} pt`} onChange={(v) => set({ size: v })} disabled={disabled} />
        {sizeNote && <p className="m-0 text-[13px] leading-5 text-ink-2">{sizeNote}</p>}
        <Slider label="Strength" value={text.strength} min={5} max={100} step={5} format={percent} onChange={(v) => set({ strength: v })} disabled={disabled} />
        <Slider label="Angle" value={text.angle} min={-90} max={90} step={5} format={degrees} onChange={(v) => set({ angle: v })} disabled={disabled} />
      </div>
    </>
  );
}

export function ImageControls({ image, onChange, onPick, onRemove, sizeNote, disabled }) {
  const { picture, reading, problem } = image;
  const set = (change) => onChange((i) => ({ ...i, ...change }));
  return (
    <>
      <div>
        {picture ? (
          <div className="flex items-center gap-3">
            <img src={picture.url} alt="" className="h-11 w-11 flex-none bg-desk object-contain" />
            <span className="min-w-0 flex-1 truncate font-medium" title={picture.name}>
              {picture.name}
            </span>
            <button type="button" className="btn btn-quiet btn-icon" aria-label={`Remove ${picture.name}`} onClick={onRemove} disabled={disabled}>
              <X size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <FilePicker takes="image" onFiles={(files) => onPick(files[0])} className="btn btn-plain w-full" disabled={disabled || reading}>
            <ImagePlus size={18} strokeWidth={1.75} aria-hidden="true" />
            {reading ? 'Opening…' : 'Choose an image'}
          </FilePicker>
        )}
        <p className="field-hint" role={problem ? 'alert' : undefined} style={problem ? { color: 'var(--color-pen)' } : undefined}>
          {problem ? `${problem.detail}: ${problem.title.toLowerCase()}. ${problem.fix}` : !picture && 'PNG, JPG or WebP. A PNG with a clear background works best.'}
        </p>
      </div>
      {picture && (
        <div className="flex flex-col">
          <Slider label="Size" value={image.scale} min={5} max={100} step={5} format={percent} spoken={(v) => `${v}% of page width`} onChange={(v) => set({ scale: v })} disabled={disabled} />
          {sizeNote && <p className="m-0 text-[13px] leading-5 text-ink-2">{sizeNote}</p>}
          <Slider label="Strength" value={image.strength} min={5} max={100} step={5} format={percent} onChange={(v) => set({ strength: v })} disabled={disabled} />
          <Slider label="Angle" value={image.angle} min={-90} max={90} step={5} format={degrees} onChange={(v) => set({ angle: v })} disabled={disabled} />
        </div>
      )}
    </>
  );
}
