import { useEffect, useState } from 'react';

export type Route =
  | { name: 'library' }
  | { name: 'new' }
  | { name: 'threads' }
  | { name: 'pattern'; id: string }
  /** A saved pattern (or draft) back in the converter. */
  | { name: 'edit'; id: string };

export function parseHash(hash: string): Route {
  const h = hash.replace(/^#\/?/, '');
  if (h === 'new') return { name: 'new' };
  if (h === 'threads') return { name: 'threads' };
  const m = /^p\/([\w-]+)$/.exec(h);
  if (m) return { name: 'pattern', id: m[1] };
  const e = /^edit\/([\w-]+)$/.exec(h);
  if (e) return { name: 'edit', id: e[1] };
  return { name: 'library' };
}

export function navigate(route: Route, replace = false) {
  const hash =
    route.name === 'pattern'
      ? `#/p/${route.id}`
      : route.name === 'edit'
        ? `#/edit/${route.id}`
        : route.name === 'library'
          ? '#/'
          : `#/${route.name}`;
  if (replace) history.replaceState(null, '', hash);
  else location.hash = hash;
  if (replace) window.dispatchEvent(new HashChangeEvent('hashchange'));
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const on = () => setRoute(parseHash(location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
