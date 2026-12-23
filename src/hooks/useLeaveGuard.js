import { useCallback, useEffect, useState } from 'react';
import { useBlocker } from 'react-router-dom';

/**
 * While `active`, asks before the work on this page is lost: when the tab closes, when a link or the Back button leads to
 * another page, and for whatever is passed to confirm(). Give the result to <LeaveDialog guard={…}>.
 * A result that goes along to the next tool is not lost, so NextTools marks that with `handedOn`.
 */
export function useLeaveGuard(active) {
  const [waiting, setWaiting] = useState(null); // what to do once the person agrees
  const blocker = useBlocker(
    useCallback(({ currentLocation, nextLocation }) => active && nextLocation.pathname !== currentLocation.pathname && !nextLocation.state?.handedOn, [active]),
  );
  const blocked = blocker.state === 'blocked';

  useEffect(() => {
    if (!active) return undefined;
    const ask = (e) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [active]);

  return {
    asking: blocked || waiting !== null,
    confirm: (then) => (active ? setWaiting(() => then) : then()),
    stay: () => {
      if (blocked) blocker.reset();
      setWaiting(null);
    },
    leave: () => {
      if (blocked) blocker.proceed();
      waiting?.();
      setWaiting(null);
    },
  };
}
