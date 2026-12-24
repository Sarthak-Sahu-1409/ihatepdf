import { useRegisterSW } from 'virtual:pwa-register/react';

/** Makes the app work offline, and asks before switching to a new version so nobody loses work in progress. */
export function UpdatePrompt() {
  const {
    needRefresh: [ready, setReady],
    updateServiceWorker,
  } = useRegisterSW();

  if (!ready) return null;
  return (
    <div role="status" className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-[420px] flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-ink p-4 text-white shadow-[0_16px_32px_rgb(6_26_20/0.3)]">
      <p className="m-0 min-w-0 flex-1 basis-48">A new version is ready. Reloading closes any file you have open.</p>
      <div className="flex gap-2">
        <button type="button" className="btn text-white underline underline-offset-4" onClick={() => setReady(false)}>
          Later
        </button>
        <button type="button" className="btn btn-plain" onClick={() => updateServiceWorker(true)}>
          Reload
        </button>
      </div>
    </div>
  );
}
