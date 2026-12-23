import { useId } from 'react';
import { useFileDrop } from '../../hooks/useFileDrop';
import { ACCEPT } from '../../lib/files';

/** A button-shaped file picker. The input itself takes focus, so it works from the keyboard. */
export function FilePicker({ takes = 'pdf', many = false, onFiles, className = 'btn btn-plain', children, ...rest }) {
  const id = useId();
  return (
    <span className="relative inline-flex">
      <input
        {...rest}
        id={id}
        type="file"
        accept={ACCEPT[takes].attr}
        multiple={many}
        className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = ''; // so choosing the same file again still counts
          if (files.length) onFiles(files);
        }}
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
      <div className="w-full max-w-[300px]">
        {children && <div className="mb-6">{children}</div>}
        <div className="sheet mx-auto flex aspect-[1/1.3] w-full max-w-[272px] flex-col justify-end p-6" data-lifted={over || undefined}>
          <div aria-hidden="true" className="absolute inset-3 border border-dashed border-[#a9b2ad]" />
          <p className="relative m-0 text-[22px] font-semibold leading-7" style={{ fontStretch: '112%' }} aria-live="polite">
            {busy ? 'Reading your file…' : over ? 'Let go' : `Drop ${things} here`}
          </p>
          <div className="relative mt-4">
            <FilePicker takes={takes} many={many} onFiles={onFiles} className="btn btn-main" disabled={busy} data-choose>
              Choose {many ? `${noun}s` : noun}
            </FilePicker>
          </div>
          <p className="relative m-0 mt-4 text-[13px] leading-5 text-ink-3">Opens on this device. Nothing is uploaded.</p>
        </div>
      </div>
    </div>
  );
}
