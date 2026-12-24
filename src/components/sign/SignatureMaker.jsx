import { useId } from 'react';
import { Undo2 } from 'lucide-react';
import { Segments } from '../kit';
import { DrawPad } from './DrawPad';
import { PhotoInk } from './PhotoInk';
import { TypeName } from './TypeName';
import { INKS } from './useDraft';

const MODES = [
  { value: 'draw', name: 'Draw' },
  { value: 'type', name: 'Type' },
  { value: 'photo', name: 'Photo' },
];

function InkChoice({ value, onChange }) {
  const group = useId();
  return (
    <fieldset className="ink-choice">
      <legend className="sr-only">Ink colour</legend>
      {INKS.map((ink) => (
        <label key={ink.value} title={ink.name}>
          <input type="radio" name={group} aria-label={ink.name} checked={value === ink.value} onChange={() => onChange(ink.value)} />
          <span aria-hidden="true" style={{ background: ink.value }} />
        </label>
      ))}
    </fieldset>
  );
}

/** Make a signature and put it on the page. `earlier` are signatures already used that differ from the one being made. */
export function SignatureMaker({ draft, page, earlier, onPlace, first, headingRef }) {
  return (
    <section>
      <h2 ref={headingRef} tabIndex={-1} className="m-0 scroll-mt-4 text-[15px] leading-6 outline-none" style={{ fontStretch: '100%', boxShadow: 'none' }}>
        Your signature
      </h2>
      <div className="mt-2 flex flex-col gap-3">
        <Segments legend="How to make it" hideLegend value={draft.mode} onChange={draft.setMode} options={MODES} />

        {draft.mode === 'draw' && <DrawPad strokes={draft.strokes} color={draft.color} onStroke={draft.addStroke} />}
        {draft.mode === 'type' && <TypeName name={draft.name} onName={draft.setName} styleId={draft.styleId} onStyle={draft.setStyleId} color={draft.color} />}
        {draft.mode === 'photo' && <PhotoInk photo={draft.photo} error={draft.photoError} reading={draft.reading} onChoose={draft.choosePhoto} onLift={draft.setLift} />}

        {draft.mode !== 'photo' && (
          <div className="flex items-center justify-between">
            <InkChoice value={draft.color} onChange={draft.setColor} />
            {draft.mode === 'draw' && (
              <div className="-mr-3 flex">
                <button type="button" className="btn btn-quiet px-3" onClick={draft.undo} disabled={!draft.canUndo}>
                  <Undo2 size={18} strokeWidth={1.75} aria-hidden="true" />
                  Undo
                </button>
                <button type="button" className="btn btn-quiet px-3" onClick={draft.clear} disabled={draft.strokes.length === 0}>
                  Clear
                </button>
              </div>
            )}
          </div>
        )}

        {/* Until one is placed, the main button of the page does this. */}
        {!first && (
          <button type="button" className="btn btn-plain w-full" onClick={() => onPlace()} disabled={!draft.ready}>
            Put it on page {page}
          </button>
        )}
      </div>

      {earlier.length > 0 && (
        <div className="mt-4">
          <p className="m-0 mb-2 font-medium">Made earlier</p>
          <div className="flex flex-wrap gap-2">
            {earlier.map((s, i) => (
              <button key={s.id} type="button" className="btn btn-plain h-14 px-3" aria-label={`Put earlier signature ${i + 1} on page ${page}`} onClick={() => onPlace(s)}>
                <img src={s.url} alt="" className="block max-h-10 max-w-[120px]" />
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="field-hint mt-4">This adds a picture of your signature, not a certificate-based digital signature.</p>
    </section>
  );
}
