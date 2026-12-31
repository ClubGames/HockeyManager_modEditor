#!/usr/bin/env node
/**
 * End-to-end smoke test for the browser (IndexedDB) storage backend.
 *
 * Runs the real `client/src/backend/local.ts` (bundled with esbuild) inside Node
 * with fake-indexeddb, imports both demo archives, edits documents, uploads and
 * exports a ZIP, then verifies the archive contents.
 *
 *   npm run smoke:local
 */
import 'fake-indexeddb/auto';
import { build } from 'esbuild';
import { readFile, mkdir, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { unzipSync, strFromU8 } from 'fflate';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const tmp = join(root, '.tmp');
const bundlePath = join(tmp, 'local-backend.mjs');

const checks = [];
function check(name, condition, detail = '') {
  checks.push({ name, ok: Boolean(condition), detail });
  console.log(`${condition ? '  ✓' : '  ✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}

const downloads = [];

function installDomStubs() {
  globalThis.document = {
    baseURI: 'http://localhost/',
    body: { appendChild() {}, removeChild() {} },
    createElement() {
      return {
        href: '',
        download: '',
        click() {
          if (this.href) downloads.push({ href: this.href, download: this.download });
        },
        remove() {},
      };
    },
  };
  const created = [];
  const realCreate = URL.createObjectURL;
  URL.createObjectURL = (blob) => {
    const url = `blob:mock-${created.length + 1}`;
    created.push({ url, blob });
    return url;
  };
  URL.revokeObjectURL = () => {};
  globalThis.__mockBlobs = created;
  void realCreate;
}

async function bundle() {
  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp, { recursive: true });
  await build({
    entryPoints: [join(root, 'client/src/backend/local.ts')],
    outfile: bundlePath,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    logLevel: 'warning',
  });
  return import(`${pathToFileURL(bundlePath).href}?t=${Date.now()}`);
}

const sampleFiles = [
  'KHL2627_mod (3).zip',
  'KHL_2627_Community_Edition 26-12.zip',
];

async function run() {
  installDomStubs();
  const { localBackend: backend } = await bundle();
  const { File } = globalThis;

  const api = backend;
  check('backend mode is local', api.mode === 'local');

  const metas = [];
  for (const name of sampleFiles) {
    const buffer = await readFile(join(root, 'examples', name));
    const file = new File([buffer], name, { type: 'application/zip' });
    const { meta } = await api.importProject(file);
    metas.push(meta);
    check(`импорт «${name}»`, meta.id && meta.files > 0, `файлов ${meta.files}, команд ${meta.teams}, игроков ${meta.players}`);
    check(`корень мода найден: ${meta.root || '(корень архива)'}`, meta.paths.roster !== null);
  }

  const list = await api.listProjects();
  check('список проектов', list.projects.length === 2, `проектов ${list.projects.length}`);
  check('обложки проектов зарегистрированы', list.projects.every((p) => !p.cover || api.assetUrl(p.id, p.cover)));

  const target = metas[0];
  const bundle0 = await api.getProject(target.id);
  check('чтение проекта', Array.isArray(bundle0.roster?.teams) && bundle0.parseErrors.length === 0);
  check('файлы проекта', bundle0.files.length === target.files);
  check('логотип отдаётся как blob-URL', Boolean(api.assetUrl(target.id, target.cover)));

  // Edit roster: raise the first player's salary, then verify it persisted.
  const roster = JSON.parse(JSON.stringify(bundle0.roster));
  const player = roster.teams[0].players[0];
  const beforeSalary = player.contract.salary;
  player.contract.salary = beforeSalary + 1_000_000;
  player.name = `${player.name} ✓`;
  const saved = await api.saveDocs(target.id, { roster });
  check('сохранение roster.json', saved.meta.updatedAt >= target.updatedAt);
  const reloaded = await api.getProject(target.id);
  check(
    'правки читаются из IndexedDB',
    reloaded.roster.teams[0].players[0].contract.salary === beforeSalary + 1_000_000,
  );

  // Uniforms creation (file does not exist in the archive → created on demand).
  const uniformsDoc = { teams: { [reloaded.roster.teams[0].id]: { home: { jersey: '#101820', trim: '#56d8ff', helmet: '#101820' }, away: { jersey: '#ffffff', trim: '#101820', helmet: '#ffffff' }, alternates: [] } } };
  const savedUniforms = await api.saveDocs(target.id, { uniforms: uniformsDoc });
  check('создание uniforms.json', Boolean(savedUniforms.paths.uniforms));
  check('uniforms в mod.json', (await api.getProject(target.id)).mod?.uniforms !== undefined);
  const removedUniforms = await api.saveDocs(target.id, { deleteUniforms: true });
  check('удаление uniforms.json', removedUniforms.paths.uniforms === null);

  // Raw file API.
  const filePath = `${target.root ? `${target.root}/` : ''}notes/test.txt`;
  await api.putFile(target.id, filePath, 'привет');
  const raw = await api.getFile(target.id, filePath);
  check('putFile/getFile', raw.content === 'привет');
  await api.deleteFile(target.id, filePath);
  let missing = false;
  try {
    await api.getFile(target.id, filePath);
  } catch {
    missing = true;
  }
  check('deleteFile', missing);

  // Image upload → asset URL + meta counters.
  const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const uploadPath = `${target.root ? `${target.root}/` : ''}logo-test.png`;
  const uploaded = await api.upload(target.id, new Blob([png], { type: 'image/png' }), uploadPath);
  check('upload файла', uploaded.size === png.byteLength && Boolean(api.assetUrl(target.id, uploadPath)));

  // Duplicate + rename + delete.
  const copy = await api.duplicate(target.id);
  check('дублирование', copy.meta.id !== target.id && copy.meta.name.includes('копия'));
  const renamed = await api.rename(copy.meta.id, 'Тестовый мод');
  check('переименование', renamed.meta.name === 'Тестовый мод');
  await api.remove(copy.meta.id);
  check('удаление проекта', (await api.listProjects()).projects.length === 2);

  // Export the modified project and inspect the produced ZIP.
  const projectBeforeExport = await api.getProject(target.id);
  await api.downloadExport(target.id);
  const zipDownload = downloads[downloads.length - 1];
  const zipBlob = globalThis.__mockBlobs.find((item) => item.url === zipDownload?.href)?.blob;
  check('экспорт вернул ZIP', Boolean(zipBlob) && zipBlob.type === 'application/zip');
  if (zipBlob) {
    const entries = unzipSync(new Uint8Array(await zipBlob.arrayBuffer()));
    const names = Object.keys(entries).sort();
    check('ZIP содержит все файлы проекта', names.length === projectBeforeExport.files.length, `файлов ${names.length}`);
    const rosterEntry = projectBeforeExport.paths.roster;
    const exportedRoster = rosterEntry ? JSON.parse(strFromU8(entries[rosterEntry])) : null;
    check(
      'ZIP содержит сохранённые правки',
      exportedRoster?.teams?.[0]?.players?.[0]?.contract?.salary === beforeSalary + 1_000_000,
    );
  }

  // Reset restores the pristine archive.
  const reset = await api.reset(target.id);
  const afterReset = await api.getProject(target.id);
  check(
    'reset возвращает исходные данные',
    afterReset.roster.teams[0].players[0].contract.salary === beforeSalary,
    `имя проекта «${reset.meta.name}» сохранено`,
  );

  // Example manifest (no HTTP in Node → graceful empty list).
  const examples = await api.examples();
  check('examples() не падает без сети', Array.isArray(examples.examples));

  await rm(tmp, { recursive: true, force: true });
  const failed = checks.filter((item) => !item.ok);
  console.log(`\n${checks.length - failed.length}/${checks.length} проверок пройдено`);
  if (failed.length) process.exitCode = 1;
}

run().catch(async (error) => {
  console.error('SMOKE FAILED:', error);
  await rm(tmp, { recursive: true, force: true }).catch(() => {});
  process.exitCode = 1;
});
