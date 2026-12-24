import { useCallback, useEffect, useRef, useState } from 'react';
import { isImage } from '../../lib/files';
import { isHeic, readImage } from './images';

let lastId = 0;

function reason(file, error) {
  if (error.code === 'TOO_BIG') return 'It is too big for this device.';
  if (isHeic(file)) return 'This browser cannot open HEIC photos. Export it as a JPG and add that.';
  if (error.code === 'IMAGE_UNSUPPORTED') return 'This browser cannot open this kind of image. Save it as a JPG and add that.';
  if (!isImage(file)) return 'It is not an image.';
  return 'It could not be opened. It may be damaged.';
}

/**
 * The images on the mat. Files are opened one at a time as they arrive, so a big batch does not fill the memory
 * and one bad file does not stop the rest.
 *
 * items: [{ id, file, type, width, height, thumb, turn }]   skipped: [{ id, name, why }]
 * waiting: how many files are still to be checked
 */
export function useImages() {
  const [items, setItems] = useState([]);
  const [skipped, setSkipped] = useState([]);
  const [waiting, setWaiting] = useState(0);
  const queue = useRef([]);
  const busy = useRef(false);
  const round = useRef(0); // goes up when the mat is cleared, so a file still being opened is not added afterwards
  const onPage = useRef(true);
  const urls = useRef(new Set());

  const freeAll = useCallback(() => {
    urls.current.forEach((url) => URL.revokeObjectURL(url));
    urls.current.clear();
  }, []);

  useEffect(() => {
    onPage.current = true;
    return () => {
      onPage.current = false;
      freeAll();
    };
  }, [freeAll]);

  const add = useCallback(async (files) => {
    queue.current.push(...files);
    setWaiting((n) => n + files.length);
    if (busy.current) return;
    busy.current = true;
    while (queue.current.length && onPage.current) {
      const file = queue.current.shift();
      const mine = round.current;
      const id = ++lastId;
      try {
        const image = await readImage(file);
        if (mine !== round.current || !onPage.current) {
          URL.revokeObjectURL(image.thumb);
          continue;
        }
        urls.current.add(image.thumb);
        setItems((list) => [...list, { id, file, turn: 0, ...image }]);
      } catch (error) {
        if (mine !== round.current) continue;
        setSkipped((list) => [...list, { id, name: file.name, why: reason(file, error) }]);
      }
      setWaiting((n) => n - 1);
    }
    busy.current = false;
  }, []);

  const remove = useCallback((item) => {
    URL.revokeObjectURL(item.thumb);
    urls.current.delete(item.thumb);
    setItems((list) => list.filter((i) => i.id !== item.id));
  }, []);

  const turn = useCallback((id, by) => {
    setItems((list) => list.map((i) => (i.id === id ? { ...i, turn: i.turn + by } : i)));
  }, []);

  const move = useCallback((from, to) => {
    setItems((list) => {
      const next = [...list];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });
  }, []);

  const clearSkipped = useCallback(() => setSkipped([]), []);

  const clear = useCallback(() => {
    round.current++;
    queue.current = [];
    freeAll();
    setItems([]);
    setSkipped([]);
    setWaiting(0);
  }, [freeAll]);

  return { items, skipped, waiting, add, remove, turn, move, clear, clearSkipped };
}
