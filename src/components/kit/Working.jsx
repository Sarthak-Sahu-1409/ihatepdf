/** Goes in ToolShell's `action` while the engine runs. label: "Merging 3 PDFs" */
export function Working({ label, progress = 0, onCancel }) {
  const value = Math.round(Math.min(100, Math.max(0, progress)));
  return (
    <div data-working tabIndex={-1} className="outline-none">
      <div className="flex min-h-6 items-baseline justify-between gap-4">
        <p className="m-0 font-medium" role="status">
          {label}
        </p>
        <span className="tabular-nums text-ink-2">{value}%</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden bg-desk" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
        <div className="h-full w-full origin-left bg-mat transition-transform duration-200" style={{ transform: `scaleX(${value / 100})` }} />
      </div>
      {onCancel && (
        <button type="button" className="btn btn-quiet mt-2 w-full" onClick={onCancel}>
          Cancel
        </button>
      )}
    </div>
  );
}
