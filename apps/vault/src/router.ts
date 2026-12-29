import { useEffect, useState } from 'preact/hooks';

export type Route = { page: 'list' } | { page: 'settings' } | { page: 'doc'; id: string };

export function parseHash(hash: string): Route {
  const [page, id] = hash.replace(/^#\/?/, '').split('/');
  if (page === 'settings') return { page };
  if (page === 'doc' && id) return { page, id };
  return { page: 'list' };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const on = () => {
      const next = parseHash(location.hash);
      setRoute(next);
      // A document opens over the list, which keeps its place for the way back.
      if (next.page === 'settings') window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
