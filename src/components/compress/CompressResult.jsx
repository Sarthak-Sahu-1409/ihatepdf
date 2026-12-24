import { Notice, ResultStage } from '../kit';
import { formatBytes, plural } from '../../lib/files';
import { ComparePages } from './ComparePages';
import { SizeSheets } from './SizeSheets';
import { useCopy } from './useCopy';

const share = (percent) => (percent < 1 ? 'less than 1%' : `${percent}%`);

const bothSizes = (pdf, result, copy) => [
  { label: 'Original', text: formatBytes(result.before), bytes: result.before, doc: pdf.doc },
  { label: 'Compressed', text: formatBytes(result.after), bytes: result.after, doc: copy },
];

/** A smaller copy was made: how much smaller, drawn to scale, and a page to judge it by. */
export function SmallerResult({ pdf, result, levelName }) {
  const { doc, failed } = useCopy(result.blob);
  const pictures = result.imagesShrunk > 0;
  const [before, after] = [formatBytes(result.before), formatBytes(result.after)];

  return (
    <ResultStage
      title={before === after ? 'A little smaller' : `${before} is now ${after}`}
      detail={`${result.percent}% smaller at ${levelName}${pictures ? `, ${plural(result.imagesShrunk, 'picture')} shrunk` : ''}`}
    >
      <SizeSheets sizes={bothSizes(pdf, result, doc)} />
      <p className="m-0 mt-3 text-[13px] leading-5 text-mat-text">
        Drawn to scale: half the file size is half the paper.
        {!pictures && ' No pictures were shrunk. The saving comes from packing the file more tightly.'}
        {pictures && result.imagesSkipped > 0 && ` ${plural(result.imagesSkipped, 'picture')} stayed as ${result.imagesSkipped === 1 ? 'it was' : 'they were'}, saved in a way this tool cannot shrink.`}
      </p>

      <h3 className="mb-3 mt-10 text-[19px] leading-6">See if you mind the difference</h3>
      {failed ? (
        <Notice kind="error" title="The smaller copy could not be shown here">
          It may be damaged. Try another level, and keep your original.
        </Notice>
      ) : (
        <ComparePages original={pdf.doc} copy={doc} pageCount={pdf.pageCount} />
      )}
    </ResultStage>
  );
}

function reason({ imagesFound, imagesShrunk, imagesSkipped, percent, blob }) {
  if (imagesShrunk) return `Shrinking its pictures saves only ${share(percent)}.`;
  const packing = blob ? ` Packing the file more tightly saves ${share(percent)}.` : '';
  if (!imagesFound) return `Compressing works on the pictures in a PDF, and there are none here to shrink.${packing}`;
  if (imagesSkipped === imagesFound) return `${imagesFound === 1 ? 'The picture in it is' : `The ${imagesFound} pictures in it are`} saved in a way this tool cannot shrink, such as the colours used for printing.${packing}`;
  return imagesFound === 1
    ? `The picture in it could not be made smaller at this level. It may be compact already, or saved in a way this tool cannot shrink.${packing}`
    : `The ${imagesFound} pictures in it could not be made smaller at this level. They may be compact already, or saved in a way this tool cannot shrink.${packing}`;
}

/** Little or nothing was gained. Says why, and does not dress it up as a finished job. */
export function NotSmaller({ pdf, result, levelName }) {
  const title = result.imagesFound === 0 ? 'No pictures to shrink' : result.blob ? `${levelName} hardly helps` : `${levelName} does not help`;
  return (
    <ResultStage title={title} detail={reason(result)}>
      <SizeSheets sizes={result.blob ? bothSizes(pdf, result, pdf.doc) : [{ label: 'Unchanged', text: formatBytes(result.before), bytes: result.before, doc: pdf.doc }]} />
    </ResultStage>
  );
}
