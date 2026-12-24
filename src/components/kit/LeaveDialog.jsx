import { useEffect, useRef } from 'react';

/** The question of useLeaveGuard: title "Your signatures are not saved yet", children "If you go on, they are lost.", go "Go on without them" */
export function LeaveDialog({ guard, title, go, children }) {
  const dialog = useRef(null);

  useEffect(() => {
    if (guard.asking && !dialog.current.open) dialog.current.showModal();
    if (!guard.asking && dialog.current.open) dialog.current.close();
  }, [guard.asking]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="leave-title"
      className="m-auto w-[min(92vw,400px)] border-0 bg-paper p-6 text-ink shadow-[0_24px_48px_rgb(6_26_20/0.35)] backdrop:bg-[rgb(6_26_20/0.55)]"
      onClose={() => guard.asking && guard.stay()}
    >
      <h2 id="leave-title" className="m-0 text-[21px] leading-7">
        {title}
      </h2>
      <p className="m-0 mt-2 text-ink-2">{children}</p>
      <div className="mt-6 flex flex-col gap-2">
        <button type="button" className="btn btn-main" onClick={guard.stay}>
          Stay here
        </button>
        <button type="button" className="btn btn-quiet" onClick={guard.leave}>
          {go}
        </button>
      </div>
    </dialog>
  );
}
