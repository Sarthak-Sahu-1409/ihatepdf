import { useEffect, useRef } from 'react';

// One for the whole app: a press can land on a button of the page that replaced the one it was meant for.
let last = null;
const seen = new WeakMap(); // button → { says, at }: since when it has been there with these words

/**
 * The buttons at the bottom of a tool change under the pointer: "Merge" becomes "Cancel", then "Merge others".
 * So the second half of a double click does not count, and neither does a press on something that has only just
 * appeared there: an impatient second press that arrives together with the result.
 */
export function useSinglePress() {
  const area = useRef(null);

  useEffect(() => {
    for (const button of area.current?.querySelectorAll('button') ?? []) {
      const says = button.textContent;
      if (seen.get(button)?.says !== says) seen.set(button, { says, at: performance.now() });
    }
  });

  return {
    ref: area,
    onClickCapture: (e) => {
      const button = e.target.closest('button');
      if (!button || e.detail === 0) return; // 0: from the keyboard, where the focus does not follow the pointer
      const press = { at: e.timeStamp, x: e.clientX, y: e.clientY, says: button.textContent };
      const samePlace = last && Math.hypot(press.x - last.x, press.y - last.y) < 40;
      const tooSoon = last && (press.at - last.at < 700 || press.at - (seen.get(button)?.at ?? 0) < 350);
      // A slower browser may not have changed the words yet when the second half of a double click arrives.
      if (samePlace && tooSoon && (press.says !== last.says || e.detail > 1)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      last = press;
    },
  };
}
