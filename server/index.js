import express from 'express';
import multer from 'multer';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const PROJECTS_DIR = path.join(DATA_DIR, 'projects');
const PORT = Number(process.env.PORT || 8787);
const MAX_UPLOAD = 200 * 1024 * 1024;

fs.mkdirSync(PROJECTS_DIR, { recursive: true });

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '80mb' }));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD } });

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const newId = () => crypto.randomBytes(6).toString('hex');

const projectDir = (id) => path.join(PROJECTS_DIR, id);
const srcDir = (id) => path.join(projectDir(id), 'src');

function assertId(id) {
  if (!/^[a-f0-9]{6,32}$/.test(String(id || ''))) throw new HttpError(404, 'Проект не найден');
  return id;
}

/** Resolve a relative path inside base, blocking traversal. */
function safeJoin(base, rel) {
  const cleaned = String(rel || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  if (!cleaned) throw new HttpError(400, 'Путь не указан');
  const target = path.resolve(base, cleaned);
  const rootWithSep = path.resolve(base) + path.sep;
  if (target !== path.resolve(base) && !target.startsWith(rootWithSep)) {
    throw new HttpError(400, 'Недопустимый путь');
  }
  return target;
}

const stripBom = (s) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);

async function readJsonFile(abs) {
  try {
    const raw = await fsp.readFile(abs, 'utf8');
    return JSON.parse(stripBom(raw));
  } catch {
    return null;
  }
}

async function writeJsonFile(abs, data) {
  await fsp.mkdir(path.dirname(abs), { recursive: true });
  const tmp = `${abs}.${process.pid}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  await fsp.rename(tmp, abs);
}

function isIgnoredPath(rel) {
  const parts = rel.split('/');
  return (
    rel.includes('\u0000') ||
    parts.some((p) => p === '__MACOSX' || p === '.DS_Store' || p === 'Thumbs.db') ||
    rel.startsWith('/') ||
    /^[a-zA-Z]:\//.test(rel)
  );
}

function normalizeEntryName(name) {
  return name.replace(/\\/g, '/').replace(/^\.\//, '');
}

/** Walk the extracted source tree. */
async function listFiles(dir, prefix = '') {
  const out = [];
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name === '.DS_Store' || entry.name === '__MACOSX') continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      out.push(...(await listFiles(path.join(dir, entry.name), rel)));
    } else if (entry.isFile()) {
      const st = await fsp.stat(path.join(dir, entry.name));
      out.push({ path: rel, size: st.size, mtime: st.mtime.toISOString() });
    }
  }
  out.sort((a, b) => a.path.localeCompare(b.path));
  return out;
}

/** Find the mod root: folder containing mod.json (shallowest wins). */
function detectModRoot(fileList) {
  const candidates = fileList
    .filter((f) => f.path === 'mod.json' || f.path.endsWith('/mod.json'))
    .map((f) => f.path.slice(0, Math.max(0, f.path.length - 'mod.json'.length)).replace(/\/$/, ''))
    .sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  return candidates[0] ?? null;
}

const joinRel = (root, file) => (root ? `${root}/${file}` : file);

function resolvePaths(root, mod, files) {
  const has = (p) => files.some((f) => f.path.toLowerCase() === p.toLowerCase());
  const pick = (candidate, fallback) => {
    if (typeof candidate === 'string' && candidate.trim()) {
      const norm = normalizeEntryName(candidate.trim()).replace(/^\.\//, '');
      const rel = joinRel(root, norm);
      if (has(rel)) return rel;
    }
    return fallback;
  };
  const fallback = (name) => {
    const rel = joinRel(root, name);
    return has(rel) ? rel : null;
  };
  return {
    mod: joinRel(root, 'mod.json'),
    roster: pick(mod?.roster, fallback('roster.json')),
    schedule: pick(mod?.schedule, fallback('schedule.json')),
    uniforms: pick(mod?.uniforms, fallback('uniforms.json')),
  };
}

function prettifyName(mod, sourceName) {
  if (mod && typeof mod.name === 'string' && mod.name.trim()) return mod.name.trim();
  return String(sourceName || 'Новый мод').replace(/\.zip$/i, '');
}

function pickCover(files, root, roster) {
  const teams = Array.isArray(roster?.teams) ? roster.teams : [];
  const logos = teams
    .map((t) => (typeof t?.logo === 'string' ? normalizeEntryName(t.logo).replace(/^\.\//, '') : null))
    .filter(Boolean)
    .map((p) => joinRel(root, p))
    .filter((p) => files.some((f) => f.path === p));
  const imageFallback = files.find((f) => /\.(png|svg|jpe?g|webp)$/i.test(f.path));
  return logos[0] ?? imageFallback?.path ?? null;
}

function rosterStats(roster) {
  const teams = Array.isArray(roster?.teams) ? roster.teams : [];
  let players = 0;
  for (const team of teams) players += Array.isArray(team?.players) ? team.players.length : 0;
  return { teams: teams.length, players };
}

async function buildMeta(id, { name, root, sourceName, createdAt, original }) {
  const dir = srcDir(id);
  const files = await listFiles(dir);
  const paths = resolvePaths(root, await readJsonFile(safeJoin(dir, joinRel(root, 'mod.json'))), files);
  const mod = paths.mod ? await readJsonFile(safeJoin(dir, paths.mod)) : null;
  const roster = paths.roster ? await readJsonFile(safeJoin(dir, paths.roster)) : null;
  const stats = rosterStats(roster);
  const cover = pickCover(files, root, roster);
  const firstTeam = Array.isArray(roster?.teams) ? roster.teams[0] : null;
  return {
    id,
    name: name ?? prettifyName(mod, sourceName),
    root,
    sourceName: sourceName || null,
    createdAt: createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...stats,
    cover,
    accent: typeof firstTeam?.primaryColor === 'string' ? firstTeam.primaryColor : '#5cc8ff',
    paths,
    bytes: files.reduce((sum, f) => sum + f.size, 0),
    original: original !== false,
    files: files.length,
  };
}

async function readMeta(id) {
  return readJsonFile(path.join(projectDir(id), 'meta.json'));
}

async function saveMeta(meta) {
  await writeJsonFile(path.join(projectDir(meta.id), 'meta.json'), meta);
}

async function loadProjectBundle(id) {
  assertId(id);
  const meta = await readMeta(id);
  if (!meta) throw new HttpError(404, 'Проект не найден');
  const dir = srcDir(id);
  const files = await listFiles(dir);
  const paths = resolvePaths(meta.root, await readJsonFile(safeJoin(dir, joinRel(meta.root, 'mod.json'))), files);
  const mod = paths.mod ? await readJsonFile(safeJoin(dir, paths.mod)) : null;
  const roster = paths.roster ? await readJsonFile(safeJoin(dir, paths.roster)) : null;
  const schedule = paths.schedule ? await readJsonFile(safeJoin(dir, paths.schedule)) : null;
  const uniforms = paths.uniforms ? await readJsonFile(safeJoin(dir, paths.uniforms)) : null;
  const parseErrors = [];
  for (const [key, value, rel] of [
    ['mod.json', mod, paths.mod],
    ['roster.json', roster, paths.roster],
    ['schedule.json', schedule, paths.schedule],
    ['uniforms.json', uniforms, paths.uniforms],
  ]) {
    if (rel && value === null) parseErrors.push(rel);
  }
  return { meta: { ...meta, paths }, mod, roster, schedule, uniforms, files, paths, parseErrors };
}

/* ------------------------------------------------------------------ */
/* import                                                              */
/* ------------------------------------------------------------------ */

async function extractZip(buffer, id) {
  let entries;
  try {
    entries = unzipSync(new Uint8Array(buffer));
  } catch {
    throw new HttpError(400, 'Не удалось прочитать ZIP-архив. Проверьте, что файл не повреждён.');
  }
  const dir = srcDir(id);
  await fsp.mkdir(dir, { recursive: true });
  let written = 0;
  for (const [rawName, data] of Object.entries(entries)) {
    const name = normalizeEntryName(rawName);
    if (!name || isIgnoredPath(name)) continue;
    if (name.endsWith('/')) {
      await fsp.mkdir(safeJoin(dir, name), { recursive: true });
      continue;
    }
    const target = safeJoin(dir, name);
    await fsp.mkdir(path.dirname(target), { recursive: true });
    await fsp.writeFile(target, Buffer.from(data));
    written += 1;
  }
  if (written === 0) throw new HttpError(400, 'Архив пуст или не содержит файлов.');
}

async function importFromBuffer(buffer, sourceName) {
  const id = newId();
  await extractZip(buffer, id);
  const files = await listFiles(srcDir(id));
  const root = detectModRoot(files);
  if (root === null) {
    await fsp.rm(projectDir(id), { recursive: true, force: true });
    throw new HttpError(400, 'В архиве не найден mod.json. Мод должен содержать файл mod.json (можно внутри папки).');
  }
  const meta = await buildMeta(id, { root, sourceName });
  await saveMeta(meta);
  return meta;
}

async function restoreOriginal(id) {
  const archive = path.join(projectDir(id), 'original.zip');
  if (!fs.existsSync(archive)) throw new HttpError(400, 'Исходный архив не сохранён для этого проекта.');
  const meta = await readMeta(id);
  if (!meta) throw new HttpError(404, 'Проект не найден');
  await fsp.rm(srcDir(id), { recursive: true, force: true });
  const buffer = await fsp.readFile(archive);
  await extractZip(buffer, id);
  const files = await listFiles(srcDir(id));
  const root = detectModRoot(files);
  const next = await buildMeta(id, {
    name: meta.name,
    root: root ?? meta.root,
    sourceName: meta.sourceName,
    createdAt: meta.createdAt,
    original: meta.original,
  });
  await saveMeta(next);
  return next;
}

/* ------------------------------------------------------------------ */
/* API                                                                 */
/* ------------------------------------------------------------------ */

const api = express.Router();
api.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use('/api', api);

api.get('/health', (_req, res) => res.json({ ok: true, version: 1 }));

api.get('/examples', async (_req, res) => {
  const dirs = [ROOT, path.join(ROOT, 'examples')];
  const out = [];
  for (const dir of dirs) {
    let entries = [];
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (!e.isFile() || !/\.zip$/i.test(e.name)) continue;
      const st = await fsp.stat(path.join(dir, e.name));
      out.push({ name: e.name, size: st.size });
    }
  }
  res.json({ examples: out });
});

api.get('/projects', async (_req, res, next) => {
  try {
    const entries = await fsp.readdir(PROJECTS_DIR, { withFileTypes: true });
    const projects = [];
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const meta = await readMeta(e.name);
      if (meta) projects.push(meta);
    }
    projects.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    res.json({ projects });
  } catch (err) {
    next(err);
  }
});

api.post('/projects', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) throw new HttpError(400, 'Файл не получен');
    if (!/\.zip$/i.test(req.file.originalname || '')) {
      throw new HttpError(400, 'Поддерживаются только ZIP-архивы модов.');
    }
    const original = req.file.buffer;
    const id = newId();
    await extractZip(original, id);
    const files = await listFiles(srcDir(id));
    const root = detectModRoot(files);
    if (root === null) {
      await fsp.rm(projectDir(id), { recursive: true, force: true });
      throw new HttpError(
        400,
        'В архиве не найден mod.json. Мод должен содержать mod.json — в корне архива или внутри папки мода.',
      );
    }
    await fsp.writeFile(path.join(projectDir(id), 'original.zip'), original);
    const meta = await buildMeta(id, { root, sourceName: req.body?.name || req.file.originalname });
    await saveMeta(meta);
    res.status(201).json({ meta });
  } catch (err) {
    next(err);
  }
});

api.post('/projects/examples/:name', async (req, res, next) => {
  try {
    const safeName = path.basename(req.params.name);
    if (!/\.zip$/i.test(safeName)) throw new HttpError(400, 'Некорректное имя демо-мода');
    const candidates = [path.join(ROOT, safeName), path.join(ROOT, 'examples', safeName)];
    const found = candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
    if (!found) throw new HttpError(404, 'Демо-мод не найден на сервере');
    const buffer = await fsp.readFile(found);
    const meta = await importFromBuffer(buffer, safeName);
    await fsp.writeFile(path.join(projectDir(meta.id), 'original.zip'), buffer);
    res.status(201).json({ meta });
  } catch (err) {
    next(err);
  }
});

api.get('/projects/:id', async (req, res, next) => {
  try {
    res.json(await loadProjectBundle(req.params.id));
  } catch (err) {
    next(err);
  }
});

api.patch('/projects/:id', async (req, res, next) => {
  try {
    const id = assertId(req.params.id);
    const meta = await readMeta(id);
    if (!meta) throw new HttpError(404, 'Проект не найден');
    const { name } = req.body || {};
    if (typeof name === 'string' && name.trim()) {
      meta.name = name.trim().slice(0, 160);
      meta.customName = true;
    }
    meta.updatedAt = new Date().toISOString();
    await saveMeta(meta);
    res.json({ meta });
  } catch (err) {
    next(err);
  }
});

api.delete('/projects/:id', async (req, res, next) => {
  try {
    const id = assertId(req.params.id);
    if (!(await readMeta(id))) throw new HttpError(404, 'Проект не найден');
    await fsp.rm(projectDir(id), { recursive: true, force: true });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

api.post('/projects/:id/duplicate', async (req, res, next) => {
  try {
    const id = assertId(req.params.id);
    const meta = await readMeta(id);
    if (!meta) throw new HttpError(404, 'Проект не найден');
    const copyId = newId();
    await fsp.cp(projectDir(id), projectDir(copyId), { recursive: true });
    const copyMeta = {
      ...meta,
      id: copyId,
      name: `${meta.name} (копия)`,
      customName: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await saveMeta(copyMeta);
    res.json({ meta: copyMeta });
  } catch (err) {
    next(err);
  }
});

api.post('/projects/:id/reset', async (req, res, next) => {
  try {
    res.json({ meta: await restoreOriginal(assertId(req.params.id)) });
  } catch (err) {
    next(err);
  }
});

/** Save edited JSON documents. */
api.put('/projects/:id/docs', async (req, res, next) => {
  try {
    const id = assertId(req.params.id);
    const meta = await readMeta(id);
    if (!meta) throw new HttpError(404, 'Проект не найден');
    const body = req.body || {};
    const dir = srcDir(id);
    const files = await listFiles(dir);
    let mod = await readJsonFile(safeJoin(dir, joinRel(meta.root, 'mod.json')));
    const paths = resolvePaths(meta.root, mod, files);

    const asDocument = (value) => {
      if (value && typeof value === 'object' && 'content' in value && typeof value.content === 'string') {
        try {
          return JSON.parse(value.content);
        } catch {
          throw new HttpError(400, `Некорректный JSON в ${value.path || 'документе'}`);
        }
      }
      return value;
    };

    if (body.mod && typeof body.mod === 'object') {
      mod = asDocument(body.mod);
      await writeJsonFile(safeJoin(dir, paths.mod), mod);
      Object.assign(paths, resolvePaths(meta.root, mod, files));
    }
    if (body.roster && typeof body.roster === 'object') {
      if (!paths.roster) throw new HttpError(400, 'В моде нет roster.json');
      await writeJsonFile(safeJoin(dir, paths.roster), asDocument(body.roster));
    }
    if (body.schedule && typeof body.schedule === 'object') {
      if (!paths.schedule) throw new HttpError(400, 'В моде нет schedule.json');
      await writeJsonFile(safeJoin(dir, paths.schedule), asDocument(body.schedule));
    }
    if (body.uniforms !== undefined && body.uniforms !== null) {
      const uniformPath = paths.uniforms || joinRel(meta.root, 'uniforms.json');
      await writeJsonFile(safeJoin(dir, uniformPath), asDocument(body.uniforms));
      paths.uniforms = uniformPath;
      if (mod && typeof mod === 'object' && typeof mod.uniforms !== 'string') {
        mod = { ...mod, uniforms: path.posix.relative(meta.root || '.', uniformPath) || 'uniforms.json' };
        await writeJsonFile(safeJoin(dir, paths.mod), mod);
      }
    }
    if (body.deleteUniforms) {
      if (paths.uniforms) await fsp.rm(safeJoin(dir, paths.uniforms), { force: true });
      paths.uniforms = null;
      if (mod && typeof mod === 'object' && 'uniforms' in mod) {
        delete mod.uniforms;
        await writeJsonFile(safeJoin(dir, paths.mod), mod);
      }
    }

    const roster = paths.roster ? await readJsonFile(safeJoin(dir, paths.roster)) : null;
    const refreshFiles = await listFiles(dir);
    const cover = pickCover(refreshFiles, meta.root, roster);
    Object.assign(meta, {
      name: meta.customName ? meta.name : prettifyName(mod, meta.sourceName),
      updatedAt: new Date().toISOString(),
      ...rosterStats(roster),
      cover,
      paths,
      files: refreshFiles.length,
      bytes: refreshFiles.reduce((sum, f) => sum + f.size, 0),
    });
    await saveMeta(meta);
    res.json({ meta, paths, files: refreshFiles, mod, updatedAt: meta.updatedAt });
  } catch (err) {
    next(err);
  }
});

/** Read a single text file. */
api.get('/projects/:id/file', async (req, res, next) => {
  try {
    const id = assertId(req.params.id);
    if (!(await readMeta(id))) throw new HttpError(404, 'Проект не найден');
    const abs = safeJoin(srcDir(id), String(req.query.path || ''));
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw new HttpError(404, 'Файл не найден');
    const stat = fs.statSync(abs);
    if (stat.size > 30 * 1024 * 1024) throw new HttpError(413, 'Файл слишком большой для редактирования');
    const buffer = await fsp.readFile(abs);
    res.json({ path: String(req.query.path), content: buffer.toString('utf8'), size: stat.size });
  } catch (err) {
    next(err);
  }
});

/** Write a single text file (raw editor). */
api.put('/projects/:id/file', async (req, res, next) => {
  try {
    const id = assertId(req.params.id);
    const meta = await readMeta(id);
    if (!meta) throw new HttpError(404, 'Проект не найден');
    const rel = String(req.body?.path || '');
    const content = req.body?.content;
    if (typeof content !== 'string') throw new HttpError(400, 'Нет содержимого файла');
    const abs = safeJoin(srcDir(id), rel);
    await fsp.mkdir(path.dirname(abs), { recursive: true });
    await fsp.writeFile(abs, content, 'utf8');
    meta.updatedAt = new Date().toISOString();
    await saveMeta(meta);
    res.json({ ok: true, updatedAt: meta.updatedAt });
  } catch (err) {
    next(err);
  }
});

api.delete('/projects/:id/file', async (req, res, next) => {
  try {
    const id = assertId(req.params.id);
    if (!(await readMeta(id))) throw new HttpError(404, 'Проект не найден');
    const abs = safeJoin(srcDir(id), String(req.query.path || ''));
    await fsp.rm(abs, { recursive: true, force: true });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

/** Upload binary asset (logo, portrait, any file). */
api.post('/projects/:id/upload', upload.single('file'), async (req, res, next) => {
  try {
    const id = assertId(req.params.id);
    const meta = await readMeta(id);
    if (!meta) throw new HttpError(404, 'Проект не найден');
    if (!req.file) throw new HttpError(400, 'Файл не получен');
    const target = String(req.body?.path || req.file.originalname || 'upload.bin');
    const abs = safeJoin(srcDir(id), target);
    await fsp.mkdir(path.dirname(abs), { recursive: true });
    await fsp.writeFile(abs, req.file.buffer);
    meta.updatedAt = new Date().toISOString();
    await saveMeta(meta);
    res.json({ ok: true, path: target, size: req.file.size });
  } catch (err) {
    next(err);
  }
});

api.get('/projects/:id/files', async (req, res, next) => {
  try {
    const id = assertId(req.params.id);
    const meta = await readMeta(id);
    if (!meta) throw new HttpError(404, 'Проект не найден');
    const files = await listFiles(srcDir(id));
    const paths = resolvePaths(meta.root, await readJsonFile(safeJoin(srcDir(id), joinRel(meta.root, 'mod.json'))), files);
    res.json({ files, meta: { ...meta, paths }, paths });
  } catch (err) {
    next(err);
  }
});

/** Serve project files (images and other assets). */
api.get('/projects/:id/asset', async (req, res, next) => {
  try {
    const id = assertId(req.params.id);
    if (!(await readMeta(id))) throw new HttpError(404, 'Проект не найден');
    let abs = safeJoin(srcDir(id), String(req.query.path || ''));
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      // Mods reference assets relative to the mod folder (e.g. "logos/ska.png"),
      // so fall back to the detected mod root before giving up.
      const meta = await readMeta(id);
      const rel = String(req.query.path || '').replace(/^\/+/, '');
      if (meta?.root) {
        const alt = safeJoin(srcDir(id), `${meta.root}/${rel}`);
        if (fs.existsSync(alt) && fs.statSync(alt).isFile()) abs = alt;
      }
    }
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw new HttpError(404, 'Файл не найден');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(abs);
  } catch (err) {
    next(err);
  }
});

/** Export the project back to ZIP. */
api.get('/projects/:id/export', async (req, res, next) => {
  try {
    const id = assertId(req.params.id);
    const meta = await readMeta(id);
    if (!meta) throw new HttpError(404, 'Проект не найден');
    const files = await listFiles(srcDir(id));
    const zipped = {};
    for (const file of files) {
      zipped[file.path] = new Uint8Array(await fsp.readFile(safeJoin(srcDir(id), file.path)));
    }
    const buffer = Buffer.from(zipSync(zipped, { level: 6 }));
    const safeBase =
      String(meta.name || 'mod')
        .replace(/[\\/:*?"<>|]+/g, '_')
        .trim()
        .slice(0, 80) || 'mod';
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="mod.zip"; filename*=UTF-8''${encodeURIComponent(safeBase + '.zip')}`,
    );
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});

/* ------------------------------------------------------------------ */
/* static client + errors                                              */
/* ------------------------------------------------------------------ */

const distDir = path.join(ROOT, 'dist');
if (fs.existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      index: false,
      maxAge: '1h',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
}

app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE' ? 'Файл больше 200 МБ — увеличьте лимит или загрузите мод меньше.' : err.message;
    return res.status(413).json({ error: message });
  }
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: err.message || 'Внутренняя ошибка сервера' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Hockey Manager mod editor API on http://0.0.0.0:${PORT}`);
  console.log(`Data directory: ${DATA_DIR}`);
});
