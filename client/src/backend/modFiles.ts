import type { Paths } from '../types';

/** Mod archive layout helpers shared by the local (browser) storage backend. */

export const normalizeEntryName = (name: string) => name.replace(/\\/g, '/').replace(/^\.\//, '');

export function isIgnoredPath(rel: string): boolean {
  const parts = rel.split('/');
  return (
    rel.includes('\u0000') ||
    parts.some((p) => p === '__MACOSX' || p === '.DS_Store' || p === 'Thumbs.db') ||
    rel.startsWith('/') ||
    /^[a-zA-Z]:\//.test(rel)
  );
}

/** Find the mod root: folder containing mod.json (shallowest wins). */
export function detectModRoot(paths: string[]): string | null {
  const candidates = paths
    .filter((p) => p === 'mod.json' || p.endsWith('/mod.json'))
    .map((p) => p.slice(0, Math.max(0, p.length - 'mod.json'.length)).replace(/\/$/, ''))
    .sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  return candidates[0] ?? null;
}

export const joinRel = (root: string, file: string) => (root ? `${root}/${file}` : file);

export function resolvePaths(
  root: string,
  mod: any,
  exists: (path: string) => boolean,
): Paths {
  const normalizeRef = (value: string) => normalizeEntryName(value.trim()).replace(/^\.\//, '');
  const pick = (candidate: unknown, fallback: string | null) => {
    if (typeof candidate === 'string' && candidate.trim()) {
      const rel = joinRel(root, normalizeRef(candidate));
      if (exists(rel)) return rel;
    }
    return fallback;
  };
  const fallback = (name: string) => {
    const rel = joinRel(root, name);
    return exists(rel) ? rel : null;
  };
  return {
    mod: joinRel(root, 'mod.json'),
    roster: pick(mod?.roster, fallback('roster.json')),
    schedule: pick(mod?.schedule, fallback('schedule.json')),
    uniforms: pick(mod?.uniforms, fallback('uniforms.json')),
  };
}

export function prettifyName(mod: any, sourceName?: string | null): string {
  if (mod && typeof mod.name === 'string' && mod.name.trim()) return mod.name.trim();
  return String(sourceName || 'Новый мод').replace(/\.zip$/i, '');
}

export function rosterStats(roster: any): { teams: number; players: number } {
  const teams = Array.isArray(roster?.teams) ? roster.teams : [];
  let players = 0;
  for (const team of teams) players += Array.isArray(team?.players) ? team.players.length : 0;
  return { teams: teams.length, players };
}

/** Pick a cover image for the project card. */
export function pickCover(paths: string[], root: string, roster: any): string | null {
  const teams = Array.isArray(roster?.teams) ? roster.teams : [];
  const exists = new Set(paths);
  const logos = (teams as any[])
    .map((team: any) => (typeof team?.logo === 'string' ? normalizeEntryName(team.logo).replace(/^\.\//, '') : null))
    .filter(Boolean)
    .map((logo) => joinRel(root, logo as string))
    .filter((logo) => exists.has(logo));
  const imageFallback = paths.find((p) => /\.(png|svg|jpe?g|webp)$/i.test(p));
  return logos[0] ?? imageFallback ?? null;
}

export function mimeFromPath(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    avif: 'image/avif',
    bmp: 'image/bmp',
    ico: 'image/x-icon',
    json: 'application/json',
    txt: 'text/plain;charset=utf-8',
    md: 'text/markdown;charset=utf-8',
    csv: 'text/csv;charset=utf-8',
    html: 'text/html;charset=utf-8',
    css: 'text/css;charset=utf-8',
    js: 'text/javascript;charset=utf-8',
    ts: 'text/plain;charset=utf-8',
  };
  return map[ext] || 'application/octet-stream';
}

export const isImagePath = (path: string) => /\.(png|jpe?g|webp|gif|svg|bmp|avif|ico)$/i.test(path);

export function randomId(length = 12): string {
  const bytes = new Uint8Array(length / 2);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
