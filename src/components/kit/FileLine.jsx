import { X } from 'lucide-react';
import { formatBytes, plural } from '../../lib/files';

/** Top of the panel once a file is open: what it is, and a way to swap it. */
export function FileLine({ file, pageCount, others = 0, onRemove, disabled }) {
  return (
    <div className="flex items-center gap-3 border-y border-line py-2">
      <div className="min-w-0 flex-1">
        <p className="m-0 truncate font-medium" title={file.name}>
          {file.name}
        </p>
        <p className="m-0 text-[13px] leading-5 tabular-nums text-ink-3">
          {pageCount ? `${plural(pageCount, 'page')}, ` : ''}
          {formatBytes(file.size)}
        </p>
        {others > 0 && <p className="m-0 mt-1 text-[13px] leading-5 text-ink-2">Only this one was opened. This tool takes one PDF at a time.</p>}
      </div>
      <button type="button" className="btn btn-quiet btn-icon" aria-label={`Remove ${file.name}`} onClick={onRemove} disabled={disabled}>
        <X size={18} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}
