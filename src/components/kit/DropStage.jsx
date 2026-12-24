import { useEffect, useId, useRef } from 'react';
import { FilePlus2 } from 'lucide-react';
import { useFileDrop } from '../../hooks/useFileDrop';
import { ACCEPT } from '../../lib/files';

/** A button-shaped file picker. The input itself takes focus, so it works from the keyboard. */
export function FilePicker({ takes = 'pdf', many = false, onFiles, className = 'btn btn-plain', children, ...rest }) {
  const id = useId();
  const input = useRef(null);
  const take = () => {
    const files = Array.from(input.current.files ?? []);
    input.current.value = ''; // so choosing the same file again still counts
    if (files.length) onFiles(files);
  };

  // The page is there before the app has loaded, and this button works from the start. So files may be waiting already.
  const takeWaiting = useRef(take);
  useEffect(() => takeWaiting.current(), []);

  return (
    <span className="relative inline-flex">
      <input
        {...rest}
        ref={input}
        id={id}
        type="file"
        accept={ACCEPT[takes].attr}
        multiple={many}
        className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0"
        onChange={take}
      />
      <label
        htmlFor={id}
        className={`${className} pointer-events-none w-full peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-current`}
      >
        {children}
      </label>
    </span>
  );
}

/**
 * The empty mat: one blank sheet that says what to put there. The whole mat accepts the drop.
 * `onFiles` always receives an array. `children` is for a notice (wrong file, unreadable file).
 */
export function DropStage({ takes = 'pdf', many = false, onFiles, busy = false, children }) {
  const { over, dropProps } = useFileDrop(onFiles);
  const noun = ACCEPT[takes].noun;
  const things = many ? `${noun}s` : `a ${noun}`.replace('a image', 'an image');

  return (
    <div {...dropProps} className="absolute inset-0 grid place-items-center overflow-auto p-6">
      <div className="w-full max-w-[340px]">
        {children && <div className="mb-6">{children}</div>}
        <div className="sheet drop-sheet" data-lifted={over || undefined} data-selected={over || undefined}>
          <FilePlus2 size={36} strokeWidth={1.25} aria-hidden="true" className="text-mat" />
          <p className="m-0 mt-3 text-[22px] font-semibold leading-7" style={{ fontStretch: '112%' }} aria-live="polite">
            {busy ? 'Reading your file…' : over ? 'Let go' : `Drop ${things} here`}
          </p>
          <div className="mt-5 grid w-full">
            <FilePicker takes={takes} many={many} onFiles={onFiles} className="btn btn-main" disabled={busy} data-choose>
              Choose {many ? `${noun}s` : noun}
            </FilePicker>
          </div>
          <p className="m-0 mt-4 text-[13px] leading-5 text-ink-3">Opens on this device. Nothing is uploaded.</p>
        </div>
      </div>
    </div>
  );
}
