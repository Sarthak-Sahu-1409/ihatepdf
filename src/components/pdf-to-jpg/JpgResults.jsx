import { useState } from 'react';
import { Download } from 'lucide-react';
import { Notice, SheetGrid } from '../kit';
import { formatBytes, plural, saveBlob } from '../../lib/files';
import { formatPages } from '../../lib/pageRanges';
import { JpgViewer } from './JpgViewer';

function MadeSmaller({ images, dpi }) {
  const reduced = images.filter((image) => image.reduced);
  if (!reduced.length) return null;
  const lowest = Math.min(...reduced.map((image) => image.dpi));
  const numbers = formatPages(reduced.map((image) => image.page));
  return (
    <div className="mb-6">
      <Notice kind="warn" title={`${plural(reduced.length, 'page')} had to be made smaller`}>
        {reduced.length === 1
          ? `At ${dpi} dpi, page ${numbers} is larger than this browser can draw. It was drawn at ${lowest} dpi instead.`
          : `At ${dpi} dpi, pages ${numbers} are larger than this browser can draw. The largest was drawn at ${lowest} dpi instead.`}
      </Notice>
    </div>
  );
}

/** The finished JPGs lying on the mat. Each one opens large and has its own download. */
export function JpgResults({ images, dpi }) {
  const [viewing, setViewing] = useState(null);
  const single = images.length === 1;

  const cards = images.map((image, i) => (
    <li key={image.page} className={single ? 'mx-auto w-full max-w-[360px]' : undefined}>
      <button type="button" className="block w-full rounded-[1px]" aria-label={`Open ${image.name}`} onClick={() => setViewing(i)}>
        <img src={image.previewUrl} alt="" width={image.width} height={image.height} loading="lazy" className="sheet h-auto w-full" />
      </button>
      {!single && (
        <div className="mt-1 flex items-center justify-between gap-1 text-[13px] leading-5 tabular-nums text-mat-text">
          <span>
            Page {image.page}
            <span className="block text-[12px] leading-4">{formatBytes(image.blob.size)}</span>
          </span>
          <button type="button" className="btn btn-icon hover:bg-mat-deep" aria-label={`Download ${image.name}`} onClick={() => saveBlob(image.blob, image.name)}>
            <Download size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      )}
    </li>
  ));

  return (
    <>
      <MadeSmaller images={images} dpi={dpi} />
      {single ? <ul className="m-0 list-none p-0">{cards}</ul> : <SheetGrid label="Finished JPGs">{cards}</SheetGrid>}
      {viewing !== null && <JpgViewer images={images} index={viewing} onMove={setViewing} onClose={() => setViewing(null)} />}
    </>
  );
}
