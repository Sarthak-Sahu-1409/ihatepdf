import { Notice } from '../kit';
import { explain } from '../../lib/messages';
import { plural } from '../../lib/files';

const WHY = {
  NOT_PDF: 'not a PDF',
  CORRUPT: 'damaged or incomplete',
  TOO_BIG: 'too big for this device',
};

/** Names the files that could not be added, so nobody thinks they are in the merged PDF. */
export function Refused({ files, onDismiss }) {
  if (!files.length) return null;
  const one = files.length === 1;
  return (
    <Notice kind="error" title={one ? `${files[0].name} was not added` : `${plural(files.length, 'file')} were not added`}>
      {one ? (
        <>
          {files[0].code === 'NOT_PDF' && 'It is not a PDF. '}
          {explain(files[0]).fix}
        </>
      ) : (
        <ul className="m-0 list-none p-0">
          {files.map((file, i) => (
            <li key={i}>
              {file.name}: {WHY[file.code] ?? 'could not be opened'}
            </li>
          ))}
        </ul>
      )}
      {onDismiss && (
        <div>
          <button type="button" className="btn btn-quiet -mb-2 -ml-4" onClick={onDismiss}>
            Dismiss
          </button>
        </div>
      )}
    </Notice>
  );
}
