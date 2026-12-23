import { useEffect, useState } from 'react';
import { Field } from '../kit';

/** Typed page numbers. A complaint waits for a pause, because "1-" is only wrong once you stop there. */
export function RangeField({ label, hint, value, onChange, error, disabled }) {
  const [settled, setSettled] = useState(error);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(error), 700);
    return () => clearTimeout(timer);
  }, [error]);
  const shown = error && settled === error ? `${error}.` : null;

  return (
    <div>
      <Field label={label} hint={hint} error={shown ?? undefined}>
        {(ids) => (
          <input
            {...ids}
            type="text"
            className="input tabular-nums"
            autoComplete="off"
            spellCheck="false"
            value={value}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            onBlur={() => setSettled(error)}
          />
        )}
      </Field>
    </div>
  );
}
