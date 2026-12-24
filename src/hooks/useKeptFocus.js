import { useEffect } from 'react';

// { el, part }: what has the focus, and which part of the page it is in. One for the whole app, so it survives a change of page.
let last = null;

const usable = (el) => el.isConnected && !el.matches(':disabled') && !el.closest('[inert]');

/**
 * A control that disappears or switches off takes the focus with it, and Tab would start again at the top of the page.
 * This moves the focus to what took its place, unless something on the page has already claimed it.
 * Spread the result on the page's <main ref={root} tabIndex={-1}>.
 */
export function useKeptFocus(root) {
  useEffect(() => {
    const lost = last;
    if (!lost || usable(lost.el)) return;
    // Pages have their own ideas about focus, in effects that run after this one.
    queueMicrotask(() => {
      const main = root.current;
      const active = document.activeElement;
      if (!main || last !== lost || (active && active !== document.body && active !== lost.el)) return;
      last = null;
      const target =
        main.querySelector('[data-working]') ??
        (lost.part === 'action' ? main.querySelector('.tool-action .btn-main:enabled') : null) ??
        main.querySelector('[data-choose]:enabled') ??
        (lost.part === 'panel' ? main.querySelector('.tool-body') : null) ??
        main;
      target.focus({ preventScroll: true });
    });
  });

  return {
    onFocusCapture: ({ target: el }) => {
      last = { el, part: el.closest('.tool-action') ? 'action' : el.closest('.tool-body') ? 'panel' : null };
    },
    onBlurCapture: ({ target: el }) => {
      if (usable(el)) last = null;
    },
  };
}
