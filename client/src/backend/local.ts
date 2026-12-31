import { unzipSync, zipSync } from 'fflate';
import type { Bundle, FileEntry, Paths, ProjectMeta } from '../types';
import type { Backend, SaveDocsPayload, SaveDocsResult } from './types';
import {
  detectModRoot,
  isIgnoredPath,
  isImagePath,
  joinRel,
  mimeFromPath,
  normalizeEntryName,
  pickCover,
  prettifyName,
  randomId,
  resolvePaths,
  rosterStats,
} from './modFiles';

/* ------------------------------------------------------------------ */
/* IndexedDB plumbing                                                  */
/* ------------------------------------------------------------------ */

const DB_NAME = 'hockey-mod-studio';
const DB_VERSION = 1;
const PROJECTS = 'projects';
const FILES = 'files';
const ARCHIVES = 'archives';

interface FileRecord {
  projectId: string;
  path: string;
  blob: Blob;
  size: number;
  mtime: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

export function openLocalDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(
        new Error(
          'Браузер не поддерживает локальное хранилище (IndexedDB). Включите его или используйте версию с сервером.',
        ),
      );
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PROJECTS)) db.createObjectStore(PROJECTS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(FILES)) {
        const store = db.createObjectStore(FILES, { keyPath: ['projectId', 'path'] });
        store.createIndex('projectId', 'projectId');
      }
      if (!db.objectStoreNames.contains(ARCHIVES)) {
        db.createObjectStore(ARCHIVES, { keyPath: 'projectId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Не удалось открыть локальное хранилище'));
    request.onblocked = () => reject(new Error('Хранилище занято другой вкладкой — закройте её и повторите'));
  });
  return dbPromise;
}

const db = () => openLocalDb();

function requestAsPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Транзакция хранилища прервана'));
  });
}

async function getOne<T>(store: string, key: IDBValidKey): Promise<T | undefined> {
  const database = await db();
  return requestAsPromise<T | undefined>(database.transaction(store, 'readonly').objectStore(store).get(key));
}

async function allOf<T>(store: string): Promise<T[]> {
  const database = await db();
  return requestAsPromise<T[]>(database.transaction(store, 'readonly').objectStore(store).getAll());
}

async function allFiles(projectId: string): Promise<FileRecord[]> {
  const database = await db();
  const index = database.transaction(FILES, 'readonly').objectStore(FILES).index('projectId');
  return requestAsPromise<FileRecord[]>(index.getAll(projectId));
}

async function putRecords(records: FileRecord[]): Promise<void> {
  if (!records.length) return;
  const database = await db();
  const tx = database.transaction(FILES, 'readwrite');
  const store = tx.objectStore(FILES);
  for (const record of records) store.put(record);
  await txDone(tx);
}

async function deleteKeys(storeName: string, keys: IDBValidKey[]): Promise<void> {
  if (!keys.length) return;
  const database = await db();
  const tx = database.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  for (const key of keys) store.delete(key);
  await txDone(tx);
}

async function putMeta(meta: ProjectMeta): Promise<void> {
  const database = await db();
  const tx = database.transaction(PROJECTS, 'readwrite');
  tx.objectStore(PROJECTS).put(meta);
  await txDone(tx);
}

async function writeProject(meta: ProjectMeta, records: FileRecord[], archive?: Blob): Promise<void> {
  const database = await db();
  const stores = archive ? [PROJECTS, FILES, ARCHIVES] : [PROJECTS, FILES];
  const tx = database.transaction(stores, 'readwrite');
  tx.objectStore(PROJECTS).put(meta);
  const fileStore = tx.objectStore(FILES);
  for (const record of records) fileStore.put(record);
  if (archive) tx.objectStore(ARCHIVES).put({ projectId: meta.id, blob: archive });
  await txDone(tx);
}

/* ------------------------------------------------------------------ */
/* JSON / meta helpers                                                 */
/* ------------------------------------------------------------------ */

const stripBom = (value: string) => (value.charCodeAt(0) === 0xfeff ? value.slice(1) : value);

function parseJson(text: string): any {
  try {
    return JSON.parse(stripBom(text));
  } catch {
    return null;
  }
}

async function readJson(records: Map<string, FileRecord>, path: string | null): Promise<any> {
  if (!path) return null;
  const record = records.get(path);
  if (!record) return null;
  return parseJson(await record.blob.text());
}

function sortedEntries(records: FileRecord[]): FileEntry[] {
  return records
    .map((record) => ({ path: record.path, size: record.size, mtime: record.mtime }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

function pathExists(records: Map<string, FileRecord>) {
  return (path: string) => records.has(path);
}

async function buildMeta(
  id: string,
  records: FileRecord[],
  root: string,
  options: { sourceName?: string | null; name?: string; customName?: boolean; createdAt?: string } = {},
): Promise<ProjectMeta> {
  const map = new Map(records.map((record) => [record.path, record]));
  const mod = await readJson(map, joinRel(root, 'mod.json'));
  const paths = resolvePaths(root, mod, pathExists(map));
  const roster = await readJson(map, paths.roster);
  const stats = rosterStats(roster);
  const cover = pickCover(records.map((record) => record.path), root, roster);
  const firstTeam = Array.isArray(roster?.teams) ? roster.teams[0] : null;
  const now = new Date().toISOString();
  const bytes = records.reduce((sum, record) => sum + record.size, 0);
  return {
    id,
    name: options.name ?? prettifyName(mod, options.sourceName),
    root,
    sourceName: options.sourceName ?? null,
    createdAt: options.createdAt ?? now,
    updatedAt: now,
    ...stats,
    cover,
    accent: typeof firstTeam?.primaryColor === 'string' ? firstTeam.primaryColor : '#56d8ff',
    paths,
    files: records.length,
    bytes,
    original: true,
    ...(options.customName ? { customName: true } : {}),
  } as ProjectMeta;
}

async function requireMeta(id: string): Promise<ProjectMeta> {
  const meta = await getOne<ProjectMeta>(PROJECTS, id);
  if (!meta) throw new Error('Проект не найден в локальном хранилище');
  return meta;
}

function mergeMeta(previous: ProjectMeta, next: ProjectMeta): ProjectMeta {
  return {
    ...next,
    id: previous.id,
    name: previous.customName ? previous.name : next.name,
    customName: previous.customName,
    createdAt: previous.createdAt,
    sourceName: previous.sourceName,
    updatedAt: next.updatedAt,
  } as ProjectMeta;
}

/* ------------------------------------------------------------------ */
/* Asset URLs (blob)                                                   */
/* ------------------------------------------------------------------ */

interface CachedAsset {
  url: string;
  signature: string;
}

const assetCache = new Map<string, CachedAsset>();
const rootByProject = new Map<string, string>();
const assetKey = (projectId: string, path: string) => `${projectId}\u0000${normalizePath(path)}`;

function normalizePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

function createObjectUrl(blob: Blob): string | null {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return null;
  try {
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

function registerAsset(projectId: string, path: string, blob: Blob, signature: string): void {
  if (!isImagePath(path)) return;
  const normalized = normalizePath(path);
  const keys = new Set([normalized]);
  const root = rootByProject.get(projectId) || '';
  if (root && normalized.startsWith(`${root}/`)) keys.add(normalized.slice(root.length + 1));
  for (const key of keys) {
    const existing = assetCache.get(assetKey(projectId, key));
    if (existing && existing.signature === signature) continue;
    if (existing) URL.revokeObjectURL(existing.url);
    const url = createObjectUrl(blob);
    if (!url) continue;
    assetCache.set(assetKey(projectId, key), { url, signature });
  }
}

function registerRecords(projectId: string, records: FileRecord[]): void {
  for (const record of records) {
    registerAsset(projectId, record.path, record.blob, `${record.size}:${record.mtime}`);
  }
}

function revokeAsset(projectId: string, path: string): void {
  const normalized = normalizePath(path);
  const root = rootByProject.get(projectId) || '';
  const keys = new Set([normalized]);
  if (root && normalized.startsWith(`${root}/`)) keys.add(normalized.slice(root.length + 1));
  for (const key of keys) {
    const cacheKey = assetKey(projectId, key);
    const existing = assetCache.get(cacheKey);
    if (existing) {
      URL.revokeObjectURL(existing.url);
      assetCache.delete(cacheKey);
    }
  }
}

function revokeProject(projectId: string): void {
  const prefix = `${projectId}\u0000`;
  for (const [key, value] of [...assetCache.entries()]) {
    if (!key.startsWith(prefix)) continue;
    URL.revokeObjectURL(value.url);
    assetCache.delete(key);
  }
  rootByProject.delete(projectId);
}

/* ------------------------------------------------------------------ */
/* Import / save                                                       */
/* ------------------------------------------------------------------ */

const nowIso = () => new Date().toISOString();

async function unzipToRecords(buffer: ArrayBuffer, projectId: string): Promise<FileRecord[]> {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(new Uint8Array(buffer));
  } catch {
    throw new Error('Не удалось прочитать ZIP-архив. Проверьте, что файл не повреждён.');
  }
  const records: FileRecord[] = [];
  const mtime = nowIso();
  for (const [rawName, data] of Object.entries(entries)) {
    const name = normalizeEntryName(rawName);
    if (!name || isIgnoredPath(name) || name.endsWith('/')) continue;
    const blob = new Blob([data as unknown as BlobPart], { type: mimeFromPath(name) });
    records.push({ projectId, path: name, blob, size: data.byteLength, mtime });
  }
  return records;
}

async function importZip(buffer: ArrayBuffer, sourceName: string): Promise<ProjectMeta> {
  const id = randomId(12);
  const records = await unzipToRecords(buffer, id);
  if (!records.length) throw new Error('Архив пуст или не содержит файлов.');
  const root = detectModRoot(records.map((record) => record.path));
  if (root === null) {
    throw new Error('В архиве не найден mod.json. Мод должен содержать mod.json — в корне архива или внутри папки мода.');
  }
  const meta = await buildMeta(id, records, root, { sourceName });
  rootByProject.set(id, root);
  await writeProject(meta, records, new Blob([buffer], { type: 'application/zip' }));
  registerRecords(id, records);
  return meta;
}

function asDocument(value: any, label: string): any {
  if (value && typeof value === 'object' && typeof value.content === 'string') {
    const parsed = parseJson(value.content);
    if (parsed === null) throw new Error(`Некорректный JSON в ${value.path || label}`);
    return parsed;
  }
  return value;
}

async function saveDocs(id: string, body: SaveDocsPayload): Promise<SaveDocsResult> {
  const previous = await requireMeta(id);
  const records = await allFiles(id);
  const map = new Map(records.map((record) => [record.path, record]));
  let mod = await readJson(map, joinRel(previous.root, 'mod.json'));
  let paths = resolvePaths(previous.root, mod, pathExists(map));
  const mtime = nowIso();

  const writeJson = async (path: string | null, value: any, label: string) => {
    if (!path) throw new Error(`В моде нет ${label}`);
    const doc = asDocument(value, label);
    const text = `${JSON.stringify(doc, null, 2)}\n`;
    const blob = new Blob([text], { type: 'application/json' });
    const record: FileRecord = { projectId: id, path, blob, size: blob.size, mtime };
    const existing = map.get(path);
    if (existing) Object.assign(existing, record);
    else {
      records.push(record);
      map.set(path, record);
    }
    await putRecords([record]);
    return doc;
  };

  const rosterDoc = body.roster && typeof body.roster === 'object' ? asDocument(body.roster, 'roster.json') : null;

  if (body.mod && typeof body.mod === 'object') {
    mod = await writeJson(paths.mod, body.mod, 'mod.json');
    paths = resolvePaths(previous.root, mod, pathExists(map));
  }
  if (body.roster && typeof body.roster === 'object') {
    await writeJson(paths.roster, body.roster, 'roster.json');
  }
  if (body.schedule && typeof body.schedule === 'object') {
    await writeJson(paths.schedule, body.schedule, 'schedule.json');
  }
  if (body.uniforms !== undefined && body.uniforms !== null) {
    const uniformPath = paths.uniforms || joinRel(previous.root, 'uniforms.json');
    await writeJson(uniformPath, body.uniforms, 'uniforms.json');
    paths.uniforms = uniformPath;
    if (mod && typeof mod === 'object' && typeof mod.uniforms !== 'string') {
      mod = { ...mod, uniforms: previous.root ? uniformPath.slice(previous.root.length + 1) : uniformPath };
      await writeJson(paths.mod, mod, 'mod.json');
    }
  }
  if (body.deleteUniforms && paths.uniforms) {
    await deleteKeys(FILES, [[id, paths.uniforms]]);
    const record = map.get(paths.uniforms);
    if (record) {
      records.splice(records.indexOf(record), 1);
      map.delete(paths.uniforms);
    }
    revokeAsset(id, paths.uniforms);
    paths = { ...paths, uniforms: null };
    if (mod && typeof mod === 'object' && 'uniforms' in mod) {
      const nextMod = { ...mod };
      delete nextMod.uniforms;
      mod = await writeJson(paths.mod, nextMod, 'mod.json');
    }
  }

  // Fast path: the meta is derived from the documents we already have in memory,
  // instead of re-reading and re-parsing every JSON file on each autosave.
  const fresh = await allFiles(id);
  const firstTeam = rosterDoc && Array.isArray(rosterDoc.teams) ? rosterDoc.teams[0] : null;
  const stats = rosterDoc ? rosterStats(rosterDoc) : { teams: previous.teams, players: previous.players };
  const nextMeta: ProjectMeta = {
    ...previous,
    name:
      previous.customName || !body.mod
        ? previous.name
        : prettifyName(mod, previous.sourceName),
    paths,
    ...stats,
    cover: rosterDoc ? pickCover(fresh.map((record) => record.path), previous.root, rosterDoc) : previous.cover,
    accent:
      rosterDoc && typeof firstTeam?.primaryColor === 'string' ? firstTeam.primaryColor : previous.accent,
    files: fresh.length,
    bytes: fresh.reduce((sum, record) => sum + record.size, 0),
    updatedAt: mtime,
  };
  await putMeta(nextMeta);
  return {
    meta: nextMeta,
    paths,
    files: sortedEntries(fresh),
    mod,
    updatedAt: mtime,
  };
}

async function getProject(id: string): Promise<Bundle> {
  const meta = await requireMeta(id);
  rootByProject.set(id, meta.root);
  const records = await allFiles(id);
  const map = new Map(records.map((record) => [record.path, record]));
  const mod = await readJson(map, joinRel(meta.root, 'mod.json'));
  const paths = resolvePaths(meta.root, mod, pathExists(map));
  const roster = await readJson(map, paths.roster);
  const schedule = await readJson(map, paths.schedule);
  const uniforms = await readJson(map, paths.uniforms);
  const parseErrors: string[] = [];
  for (const [value, path] of [
    [mod, paths.mod],
    [roster, paths.roster],
    [schedule, paths.schedule],
    [uniforms, paths.uniforms],
  ] as const) {
    if (path && value === null) parseErrors.push(path);
  }
  registerRecords(id, records);
  const nextMeta = { ...meta, paths };
  return {
    meta: nextMeta,
    mod,
    roster,
    schedule,
    uniforms,
    files: sortedEntries(records),
    paths,
    parseErrors,
  };
}

/* ------------------------------------------------------------------ */
/* File-level operations                                               */
/* ------------------------------------------------------------------ */

async function getFileRecord(id: string, path: string): Promise<FileRecord> {
  const record = await getOne<FileRecord>(FILES, [id, normalizePath(path)]);
  if (!record) throw new Error('Файл не найден');
  return record;
}

async function putFile(id: string, path: string, content: string): Promise<{ ok: boolean }> {
  const meta = await requireMeta(id);
  const target = normalizePath(path);
  const blob = new Blob([content], { type: mimeFromPath(target) });
  const mtime = nowIso();
  await putRecords([{ projectId: id, path: target, blob, size: blob.size, mtime }]);
  meta.updatedAt = mtime;
  await putMeta(meta);
  registerAsset(id, target, blob, `${blob.size}:${mtime}`);
  return { ok: true };
}

async function deleteFile(id: string, path: string): Promise<{ ok: boolean }> {
  const target = normalizePath(path);
  await deleteKeys(FILES, [[id, target]]);
  revokeAsset(id, target);
  return { ok: true };
}

async function upload(id: string, file: File | Blob, path: string): Promise<{ ok: boolean; path: string; size: number }> {
  const meta = await requireMeta(id);
  const target = normalizePath(path);
  const type = file.type || mimeFromPath(target);
  const blob = file.type === type ? file : new Blob([file], { type });
  const mtime = nowIso();
  await putRecords([{ projectId: id, path: target, blob, size: blob.size, mtime }]);
  const records = await allFiles(id);
  meta.files = records.length;
  meta.bytes = records.reduce((sum, record) => sum + record.size, 0);
  meta.updatedAt = mtime;
  await putMeta(meta);
  registerAsset(id, target, blob, `${blob.size}:${mtime}`);
  return { ok: true, path: target, size: blob.size };
}

async function getFile(id: string, path: string): Promise<{ path: string; content: string; size: number }> {
  const record = await getFileRecord(id, path);
  return { path: record.path, content: await record.blob.text(), size: record.size };
}

/* ------------------------------------------------------------------ */
/* Project-level operations                                            */
/* ------------------------------------------------------------------ */

async function listProjects(): Promise<{ projects: ProjectMeta[] }> {
  const projects = await allOf<ProjectMeta>(PROJECTS);
  for (const project of projects) {
    rootByProject.set(project.id, project.root);
    if (project.cover) {
      const record = await getOne<FileRecord>(FILES, [project.id, project.cover]);
      if (record) registerAsset(project.id, record.path, record.blob, `${record.size}:${record.mtime}`);
    }
  }
  projects.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return { projects };
}

async function duplicate(id: string): Promise<{ meta: ProjectMeta }> {
  const meta = await requireMeta(id);
  const records = await allFiles(id);
  const copyId = randomId(12);
  const mtime = nowIso();
  const copies = records.map((record) => ({ ...record, projectId: copyId, mtime }));
  const copyMeta: ProjectMeta = {
    ...meta,
    id: copyId,
    name: `${meta.name} (копия)`,
    customName: true,
    createdAt: mtime,
    updatedAt: mtime,
  } as ProjectMeta;
  const archive = await getOne<{ projectId: string; blob: Blob }>(ARCHIVES, id);
  await writeProject(copyMeta, copies, archive?.blob);
  rootByProject.set(copyId, copyMeta.root);
  registerRecords(copyId, copies);
  return { meta: copyMeta };
}

async function reset(id: string): Promise<{ meta: ProjectMeta }> {
  const previous = await requireMeta(id);
  const archive = await getOne<{ projectId: string; blob: Blob }>(ARCHIVES, id);
  if (!archive?.blob) throw new Error('Исходный архив не сохранён — восстановление недоступно.');
  const buffer = await archive.blob.arrayBuffer();
  const records = await unzipToRecords(buffer, id);
  const root = detectModRoot(records.map((record) => record.path)) ?? previous.root;
  const meta = mergeMeta(previous, await buildMeta(id, records, root, {
    sourceName: previous.sourceName,
    name: previous.name,
    customName: previous.customName,
    createdAt: previous.createdAt,
  }));
  const old = await allFiles(id);
  await deleteKeys(FILES, old.map((record) => [id, record.path]));
  rootByProject.set(id, root);
  revokeProject(id);
  await writeProject(meta, records, archive.blob);
  registerRecords(id, records);
  return { meta };
}

async function remove(id: string): Promise<{ ok: boolean }> {
  const records = await allFiles(id);
  await deleteKeys(FILES, records.map((record) => [id, record.path]));
  await deleteKeys(PROJECTS, [id]);
  await deleteKeys(ARCHIVES, [id]);
  revokeProject(id);
  return { ok: true };
}

async function rename(id: string, name: string): Promise<{ meta: ProjectMeta }> {
  const meta = await requireMeta(id);
  const next: ProjectMeta = {
    ...meta,
    name: name.trim().slice(0, 160),
    customName: true,
    updatedAt: nowIso(),
  } as ProjectMeta;
  await putMeta(next);
  return { meta: next };
}

async function getFiles(id: string): Promise<{ files: FileEntry[]; meta: ProjectMeta; paths: Paths }> {
  const meta = await requireMeta(id);
  const records = await allFiles(id);
  const mod = await readJson(new Map(records.map((record) => [record.path, record])), joinRel(meta.root, 'mod.json'));
  const paths = resolvePaths(meta.root, mod, (path) => records.some((record) => record.path === path));
  return { files: sortedEntries(records), meta: { ...meta, paths }, paths };
}

/* ------------------------------------------------------------------ */
/* Examples & downloads                                                */
/* ------------------------------------------------------------------ */

function baseUrl(): string {
  if (typeof document !== 'undefined' && document.baseURI) return document.baseURI;
  if (typeof location !== 'undefined') return location.href;
  return 'http://localhost/';
}

function exampleUrl(name: string): string {
  const encoded = name.split('/').map((part) => encodeURIComponent(part)).join('/');
  return new URL(`examples/${encoded}`, baseUrl()).href;
}

async function examples(): Promise<{ examples: { name: string; size: number }[] }> {
  try {
    const response = await fetch(new URL('examples/index.json', baseUrl()).href, { cache: 'no-store' });
    if (!response.ok) return { examples: [] };
    const data = await response.json();
    return { examples: Array.isArray(data?.examples) ? data.examples : [] };
  } catch {
    return { examples: [] };
  }
}

async function importExample(name: string): Promise<{ meta: ProjectMeta }> {
  const response = await fetch(exampleUrl(name), { cache: 'no-store' });
  if (!response.ok) throw new Error('Демо-архив не найден рядом с приложением.');
  const buffer = await response.arrayBuffer();
  const meta = await importZip(buffer, name);
  return { meta };
}

async function importProject(file: File): Promise<{ meta: ProjectMeta }> {
  if (!/\.zip$/i.test(file.name)) throw new Error('Поддерживаются только ZIP-архивы модов.');
  const buffer = await file.arrayBuffer();
  const meta = await importZip(buffer, file.name);
  return { meta };
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function downloadExport(id: string): Promise<void> {
  const meta = await requireMeta(id);
  const records = await allFiles(id);
  const zipped: Record<string, Uint8Array> = {};
  for (const record of records) {
    zipped[record.path] = new Uint8Array(await record.blob.arrayBuffer());
  }
  const data = zipSync(zipped, { level: 6 });
  const blob = new Blob([data as unknown as BlobPart], { type: 'application/zip' });
  const safeName = String(meta.name || 'mod').replace(/[\\/:*?"<>|]+/g, '_').trim().slice(0, 80) || 'mod';
  triggerDownload(blob, `${safeName}.zip`);
}

async function downloadFile(id: string, path: string): Promise<void> {
  const record = await getFileRecord(id, path);
  triggerDownload(record.blob, record.path.split('/').pop() || 'file');
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

export const localBackend: Backend = {
  mode: 'local',
  listProjects,
  examples,
  importProject,
  importExample,
  getProject,
  getFiles,
  saveDocs,
  rename,
  remove,
  duplicate,
  reset,
  getFile,
  putFile,
  deleteFile,
  upload,
  assetUrl: (id: string, path: string) => {
    const cached = assetCache.get(assetKey(id, path));
    return cached?.url ?? null;
  },
  downloadExport,
  downloadFile,
};
