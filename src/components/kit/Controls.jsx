import { useId } from 'react';

/** Label, control and hint tied together. The child is a function that receives the ids to spread on the control. */
export function Field({ label, hint, error, children }) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      {children({ id, 'aria-describedby': note ? noteId : undefined, 'aria-invalid': error ? true : undefined })}
      {note && (
        <p key={error ? 'error' : 'hint'} id={noteId} role={error ? 'alert' : undefined} className="field-hint" style={error ? { color: 'var(--color-pen)' } : undefined}>
          {note}
        </p>
      )}
    </div>
  );
}

/**
 * A slider that shows its value in words. `format` turns the number into text, for example (v) => `${v}%`.
 * `spoken` is a longer version of it for screen readers.
 */
export function Slider({ label, value, onChange, min, max, step = 1, format = String, spoken = format, disabled }) {
  const id = useId();
  return (
    <div className="grid grid-cols-[72px_minmax(0,1fr)_56px] items-center gap-x-3">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <input
        id={id}
        type="range"
        className="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={spoken(value)}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <output htmlFor={id} className="text-right tabular-nums text-ink-2">
        {format(value)}
      </output>
    </div>
  );
}

/** One choice from a short list, with room for a note. options: [{ value, name, note? }] */
export function Options({ legend, value, onChange, options, disabled }) {
  const name = useId();
  return (
    <fieldset className="options" disabled={disabled}>
      <legend>{legend}</legend>
      {options.map((o) => (
        <label key={o.value} className="option">
          <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} />
          <span>
            <span className="option-name">{o.name}</span>
            {o.note && <span className="option-note">{o.note}</span>}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** Two or three one-word choices side by side. options: [{ value, name }] */
export function Segments({ legend, value, onChange, options, hideLegend = false, disabled }) {
  const name = useId();
  return (
    <fieldset className="options" disabled={disabled}>
      <legend className={hideLegend ? 'sr-only' : undefined}>{legend}</legend>
      <div className="segments">
        {options.map((o) => (
          <label key={o.value} className="segment">
            <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} />
            {o.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
