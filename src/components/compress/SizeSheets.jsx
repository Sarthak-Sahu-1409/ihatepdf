import { PageImage } from '../kit';
import { usePageSize } from '../../hooks/usePageSize';

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

/** The new sheet starts at the old size and shrinks to its own, once. */
function shrinkFrom(scale) {
  return (sheet) => {
    if (!sheet || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const motion = sheet.animate([{ transform: `scale(${1 / scale})` }, { transform: 'none' }], { duration: 300, easing: EASE });
    return () => motion.cancel();
  };
}

/**
 * Sheets whose area matches the file size, standing on one line.
 * sizes: [{ label, text, bytes, doc }], the largest first
 */
export function SizeSheets({ sizes }) {
  const page = usePageSize(sizes[0].doc);
  const ratio = page ? page.width / page.height : 1 / 1.414;
  const width = Math.min(Math.sqrt(26_000 * ratio), 240 * ratio);

  return (
    <ul className="m-0 flex list-none items-end gap-6 p-0">
      {sizes.map(({ label, text, bytes, doc }, i) => {
        const scale = Math.sqrt(bytes / sizes[0].bytes);
        return (
          <li key={label} className="min-w-0 flex-none" style={{ width: `min(${width}px, 44%)` }}>
            <div className="origin-bottom-left" ref={i ? shrinkFrom(scale) : undefined} style={{ width: `${scale * 100}%` }}>
              <span className="sheet">
                <PageImage doc={doc} pageNumber={1} width={Math.ceil(width)} />
              </span>
            </div>
            <p className="m-0 mt-3 text-[13px] leading-5 text-mat-text">
              {label}
              <span className="block text-[17px] font-medium leading-6 tabular-nums text-white">{text}</span>
            </p>
          </li>
        );
      })}
    </ul>
  );
}
