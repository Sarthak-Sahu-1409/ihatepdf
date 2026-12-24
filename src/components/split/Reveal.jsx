import { useEffect, useRef } from 'react';

/** Brings a new message into view. On phones the action button is always on screen, the panel often is not. */
export function Reveal({ children }) {
  const box = useRef(null);
  useEffect(() => {
    box.current.scrollIntoView({ block: 'nearest' }); // returns a promise in newer browsers, so it must not be the effect's return value
  }, []);
  return (
    <div ref={box} className="scroll-my-28">
      {children}
    </div>
  );
}
