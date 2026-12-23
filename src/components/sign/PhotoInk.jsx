import { ErrorNotice, FilePicker } from '../kit';

/** A photo or scan of a signature, with the paper taken out. */
export function PhotoInk({ photo, error, reading, onChoose, onLift }) {
  return (
    <div className="flex flex-col gap-3">
      {photo?.url && (
        <div className="grid h-36 place-items-center border border-line bg-desk p-3" aria-busy={reading}>
          <img src={photo.url} alt={`Signature from ${photo.fileName}`} className={`block max-h-[118px] max-w-full ${reading ? 'opacity-50' : ''}`} />
        </div>
      )}
      <ErrorNotice error={error} />
      {photo && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <input type="checkbox" className="m-0 h-5 w-5 flex-none" style={{ accentColor: 'var(--color-mat)' }} checked={photo.lift} disabled={reading} onChange={(e) => onLift(e.target.checked)} />
          Remove the white background
        </label>
      )}
      <div className="grid">
        <FilePicker takes="image" onFiles={(files) => onChoose(files[0])} disabled={reading}>
          {reading ? 'Reading the photo…' : photo ? 'Choose another photo' : 'Choose a photo'}
        </FilePicker>
      </div>
      {!photo && <p className="field-hint mt-0">PNG, JPG or WebP. It works best when the photo shows only paper and ink.</p>}
    </div>
  );
}
