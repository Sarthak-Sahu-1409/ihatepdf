import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

let count = 0;

/**
 * Gives a result its own place in the browser history, so Back leads to the workspace instead of out of the tool.
 * The buttons on the page go through the same history step, which keeps the two from drifting apart.
 */
export function useResultStep({ onBack, onReset }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const id = useRef(null);
  const arrived = useRef(false);
  const leave = useRef(onBack);

  useEffect(() => {
    if (id.current) return; // StrictMode runs this twice
    if (state?.result) {
      // Another go from an earlier result, such as another level: it takes over that step.
      id.current = state.result;
      arrived.current = true;
      return;
    }
    id.current = `${Date.now()}-${++count}`;
    navigate('.', { state: { result: id.current } });
  }, [navigate, state]);

  useEffect(() => {
    if (state?.result === id.current) arrived.current = true;
    else if (arrived.current) {
      arrived.current = false;
      leave.current?.();
    }
  }, [state]);

  const go = (then) => () => {
    if (!arrived.current) return then();
    leave.current = then;
    navigate(-1);
  };
  return { back: go(onBack), reset: go(onReset) };
}
