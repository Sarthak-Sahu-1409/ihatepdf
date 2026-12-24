import { useEffect, useRef, useState } from 'react';
import { Field } from './Controls';

/** kind: 'error' | 'warn' | 'info'. Errors interrupt a screen reader, the rest wait their turn. */
export function Notice({ kind = 'info', title, children }) {
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`notice pr-3 ${kind === 'error' ? 'notice-error' : kind === 'warn' ? 'notice-warn' : 'bg-desk'}`}>
      <div className="min-w-0 break-words">
        <p className="m-0 font-medium">{title}</p>
        {children && <div className="mt-1 text-[14px] leading-5 text-ink-2">{children}</div>}
      </div>
    </div>
  );
}

/** Shows what explain(error) returned. */
export function ErrorNotice({ error }) {
  if (!error) return null;
  return (
    <Notice kind="error" title={error.title}>
      {error.detail ? `${error.detail}. ` : ''}
      {error.fix}
    </Notice>
  );
}

/** Asks for the password of a locked PDF. onSubmit(password) */
export function PasswordForm({ fileName, error, onSubmit, onCancel, cancelLabel = 'Cancel' }) {
  const [value, setValue] = useState('');
  return (
    <form
      className="sheet mx-auto w-full max-w-[340px] p-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (value) onSubmit(value);
      }}
    >
      <h2 className="m-0 text-[19px] leading-6">This PDF is locked</h2>
      <p className="mb-5 mt-1 break-words text-[14px] text-ink-2">{fileName} needs its password to open. The password stays on this device, and the file you make will not need one.</p>
      <Field label="Password" error={error ? `${error.title}. ${error.fix}` : undefined}>
        {(ids) => <input {...ids} type="password" autoComplete="off" autoFocus className="input" value={value} onChange={(e) => setValue(e.target.value)} />}
      </Field>
      <div className="mt-5 flex gap-2">
        <button type="submit" className="btn btn-main flex-1" disabled={!value}>
          Unlock
        </button>
        {onCancel && (
          <button type="button" className="btn btn-quiet" onClick={onCancel}>
            {cancelLabel}
          </button>
        )}
      </div>
    </form>
  );
}

/** For PDFs whose author limited editing, with or without a password to open them. */
export function RestrictedNotice({ fileName, onContinue, onCancel, cancelLabel = 'Choose another file' }) {
  const box = useRef(null);
  useEffect(() => box.current.focus(), []); // also brings it into view

  return (
    <div ref={box} tabIndex={-1} className="sheet mx-auto w-full max-w-[340px] p-6" role="alertdialog" aria-label="This PDF has editing limits">
      <h2 className="m-0 text-[19px] leading-6">The author limited editing</h2>
      <p className="mb-5 mt-2 break-words text-[14px] leading-5 text-ink-2">
        {fileName} is marked as not for editing. Carry on only if it is yours or you have permission. The file you make will not have these limits.
      </p>
      <div className="flex flex-col gap-2">
        <button type="button" className="btn btn-main" onClick={onContinue}>
          I have permission
        </button>
        <button type="button" className="btn btn-quiet" onClick={onCancel}>
          {cancelLabel}
        </button>
      </div>
    </div>
  );
}
