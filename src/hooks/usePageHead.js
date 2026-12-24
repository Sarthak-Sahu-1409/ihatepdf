import { useEffect } from 'react';
import { headOf } from '../lib/site';

/** Each page arrives with its own title and description. This keeps them right when someone moves on inside the app. */
export function usePageHead(path) {
  useEffect(() => {
    const { title, description, url } = headOf(path);
    document.title = title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', description);
    // Phones share this address instead of the one in the bar.
    const canonical = document.querySelector('link[rel="canonical"]');
    if (url) canonical?.setAttribute('href', url);
    else canonical?.remove();
  }, [path]);
}
