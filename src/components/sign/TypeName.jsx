import { useDeferredValue, useEffect, useId, useState } from 'react';
import { Field } from '../kit';
import { nameToCanvas, styleFor, stylesFor } from './lettering';

/** A name written in ink. The samples are made the same way as the signature itself, so what you see is what gets placed. */
export function TypeName({ name, onName, styleId, onStyle, color }) {
  const group = useId();
  const text = useDeferredValue(name).trim();
  const [samples, setSamples] = useState([]); // [{ id, name, url }]

  useEffect(() => {
    let gone = false;
    const styles = text ? stylesFor(text) : [];
    Promise.all(
      styles.map(async (style) => {
        const canvas = await nameToCanvas(text, style, color, 640);
        return { id: style.id, name: style.name, url: canvas?.toDataURL() };
      }),
    ).then((list) => !gone && setSamples(list.filter((s) => s.url)));
    return () => {
      gone = true;
    };
  }, [text, color]);

  const chosen = styleFor(text, styleId).id;
  return (
    <div className="flex flex-col gap-4">
      <Field label="Your name">
        {(ids) => (
          <input {...ids} type="text" dir="auto" autoComplete="name" autoCapitalize="words" spellCheck={false} className="input" value={name} onChange={(e) => onName(e.target.value)} />
        )}
      </Field>
      {samples.length === 1 && <img src={samples[0].url} alt={`${text}, handwritten`} className="mx-auto block max-h-16 max-w-full" />}
      {samples.length > 1 && (
        <fieldset className="options">
          <legend>Handwriting</legend>
          {samples.map((s) => (
            <label key={s.id} className="option">
              <input type="radio" name={group} checked={s.id === chosen} onChange={() => onStyle(s.id)} />
              <span className="flex h-11 min-w-0 flex-1 items-center">
                <img src={s.url} alt={s.name} className="block max-h-full max-w-full" />
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}
