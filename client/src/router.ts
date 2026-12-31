import { useEffect, useState } from 'react';

export function parseRoute(hash: string): string[] {
  return hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
}

export function navigate(path: string) {
  const target = path.startsWith('#') ? path : `#${path.startsWith('/') ? '' : '/'}${path}`;
  if (window.location.hash === target) return;
  window.location.hash = target;
}

export function useHashRoute(): string[] {
  const [segments, setSegments] = useState<string[]>(() => parseRoute(window.location.hash));
  useEffect(() => {
    const handler = () => {
      setSegments(parseRoute(window.location.hash));
      const main = document.querySelector('.app-main') as HTMLElement | null;
      if (main && typeof main.scrollTo === 'function') main.scrollTo({ top: 0 });
      if (typeof window.scrollTo === 'function') window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', handler);
    return () => window.removeEventListener('hashchange', handler);
  }, []);
  return segments;
}

export const projectPath = (id: string, page = 'overview', param?: string) =>
  `/p/${id}/${page}${param ? `/${param}` : ''}`;

export const goProject = (id: string, page = 'overview', param?: string) => navigate(projectPath(id, page, param));
export const goHome = () => navigate('/');
