import { useEffect, useRef, useState } from 'react';
import { stampLine } from '../../engine/stampLine';
import { explain } from '../../lib/messages';
import { toPng } from './canvas';
import { strokesToCanvas } from './ink';
import { nameToCanvas, styleFor } from './lettering';
import { openPhoto, photoToCanvas } from './photo';

export const INKS = [
  { name: 'Black', value: '#111111' },
  { name: 'Blue', value: '#1b3fa0' },
  { name: 'Red', value: '#b3201a' },
];

const NO_INK = {
  title: 'No ink found in this photo',
  fix: 'Use a sharper photo with darker ink, or keep the background.',
};

/**
 * The signature being made. Each way of making one keeps its own work, so switching between them loses nothing,
 * and neither does placing it.
 */
export function useDraft() {
  const [mode, setMode] = useState('draw');
  const [color, setColor] = useState(INKS[0].value);
  const [strokes, setStrokes] = useState([]);
  const [cleared, setCleared] = useState([]);
  const [name, setName] = useState('');
  const [styleId, setStyleId] = useState('relaxed');
  const [photo, setPhoto] = useState(null); // { fileName, source, lift, blob, url } once read
  const [photoError, setPhotoError] = useState(null);
  const [reading, setReading] = useState(false);
  const ticket = useRef(0);

  const url = photo?.url;
  useEffect(() => () => url && URL.revokeObjectURL(url), [url]);

  const develop = async (load, lift) => {
    const mine = ++ticket.current;
    setReading(true);
    setPhotoError(null);
    try {
      const { fileName, source } = await load();
      await new Promise((resolve) => setTimeout(resolve, 30)); // let "Reading" show before the heavy part
      const remove = lift ?? !source.seeThrough;
      const canvas = photoToCanvas(source, remove);
      const png = canvas && (await toPng(canvas));
      if (mine !== ticket.current) return;
      setPhoto({ fileName, source, lift: remove, ratio: canvas && canvas.width / canvas.height, png, url: png && URL.createObjectURL(png.blob) });
      if (!png) setPhotoError(NO_INK);
    } catch (error) {
      if (mine === ticket.current) setPhotoError(explain(error));
    } finally {
      if (mine === ticket.current) setReading(false);
    }
  };

  const ready = { draw: strokes.length > 0, type: stampLine(name) !== '', photo: Boolean(photo?.png) && !reading }[mode];
  const from = { draw: ['draw', strokes, color], type: ['type', name.trim(), styleFor(name, styleId).id, color], photo: ['photo', photo?.png] }[mode];

  /** → { from, blob, bytes, ratio, spread } or null */
  const make = async () => {
    if (!ready) return null;
    if (mode === 'photo') return { from, ...photo.png, ratio: photo.ratio };
    const { canvas, spread } = mode === 'draw' ? strokesToCanvas(strokes, color) : { canvas: await nameToCanvas(name, styleFor(name, styleId), color) };
    return canvas && { from, ...(await toPng(canvas)), ratio: canvas.width / canvas.height, spread };
  };

  return {
    mode,
    setMode,
    color,
    setColor,
    strokes,
    addStroke: (points) => setStrokes((list) => [...list, points]),
    clear: () => {
      setCleared(strokes);
      setStrokes([]);
    },
    canUndo: strokes.length > 0 || cleared.length > 0,
    // Undo right after Clear brings the drawing back.
    undo: () => {
      setStrokes(strokes.length ? strokes.slice(0, -1) : cleared);
      setCleared([]);
    },
    name,
    setName,
    styleId,
    setStyleId,
    photo,
    photoError,
    reading,
    choosePhoto: (file) => develop(async () => ({ fileName: file.name, source: await openPhoto(file) })),
    setLift: (lift) => {
      setPhoto({ ...photo, lift }); // the tick shows at once, the picture follows
      develop(async () => photo, lift);
    },
    ready,
    /** True when `signature` was made from exactly what is in the draft now. */
    matches: (signature) => signature.from.length === from.length && signature.from.every((part, i) => Object.is(part, from[i])),
    make,
  };
}
