import { localBackend } from './local';
import { remoteBackend } from './remote';
import type { Backend, BackendMode } from './types';

const STORAGE_KEY = 'hms:storage-mode';
const PROBE_TIMEOUT = 2500;

let active: Backend = remoteBackend;
let resolved = false;

function readOverride(): BackendMode | null {
  if (typeof window === 'undefined') return null;
  const candidates: (string | null)[] = [];
  try {
    candidates.push(window.location.search);
    const hash = window.location.hash;
    const queryIndex = hash.indexOf('?');
    if (queryIndex >= 0) candidates.push(hash.slice(queryIndex));
  } catch {
    /* ignore */
  }
  for (const search of candidates) {
    if (!search) continue;
    const value = (new URLSearchParams(search).get('mode') || new URLSearchParams(search).get('storage') || '')
      .toLowerCase();
    if (value === 'local' || value === 'browser' || value === 'static') return 'local';
    if (value === 'remote' || value === 'server' || value === 'api') return 'remote';
  }
  const env = (import.meta as any)?.env?.VITE_STORAGE;
  if (typeof env === 'string') {
    const value = env.toLowerCase();
    if (value === 'local' || value === 'browser' || value === 'static') return 'local';
    if (value === 'remote' || value === 'server' || value === 'api') return 'remote';
  }
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'local' || stored === 'remote') return stored;
  } catch {
    /* private mode */
  }
  return null;
}

async function probeApi(): Promise<boolean> {
  if (typeof fetch === 'undefined' || typeof document === 'undefined') return false;
  let controller: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const url = new URL('api/health', document.baseURI).href;
    controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (controller) timer = setTimeout(() => controller!.abort(), PROBE_TIMEOUT);
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: controller?.signal,
    });
    if (!response.ok) return false;
    const type = response.headers.get('content-type') || '';
    if (!type.includes('application/json')) return false;
    const data = await response.json();
    return data?.ok === true;
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Resolve the storage backend once, before the app renders. */
export async function resolveBackend(): Promise<Backend> {
  if (resolved) return active;
  const override = readOverride();
  if (override === 'remote') {
    active = remoteBackend;
  } else if (override === 'local') {
    active = localBackend;
  } else {
    active = (await probeApi()) ? remoteBackend : localBackend;
  }
  resolved = true;
  return active;
}

/** Active backend. Call `resolveBackend()` (or bootstrap) before use. */
export const getBackend = (): Backend => active;

/** True for the server-less build where projects live in IndexedDB. */
export const isLocalMode = (): boolean => active.mode === 'local';

export function setBackendMode(mode: BackendMode): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    /* ignore */
  }
  active = mode === 'local' ? localBackend : remoteBackend;
  resolved = true;
}

export type { Backend, BackendMode };
