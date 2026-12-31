#!/usr/bin/env node
/**
 * Copies the demo archives from /examples into client/public/examples so that the
 * static (server-less) build can offer them on the dashboard, and writes the
 * index.json manifest used by the local backend.
 *
 * Runs automatically before `npm run dev` and `npm run build`.
 */
import { copyFile, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const source = join(root, 'examples');
const target = join(root, 'client', 'public', 'examples');

async function main() {
  let entries = [];
  try {
    entries = await readdir(source, { withFileTypes: true });
  } catch {
    console.warn('[examples] папка examples не найдена — демо-архивы не будут доступны');
    return;
  }
  const zips = entries
    .filter((entry) => entry.isFile() && /\.zip$/i.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  await rm(target, { recursive: true, force: true });
  await mkdir(target, { recursive: true });

  const manifest = [];
  for (const name of zips) {
    const info = await stat(join(source, name));
    await copyFile(join(source, name), join(target, name));
    manifest.push({ name, size: info.size });
  }
  await writeFile(join(target, 'index.json'), `${JSON.stringify({ examples: manifest }, null, 2)}\n`, 'utf8');
  console.log(`[examples] скопировано архивов: ${manifest.length} → client/public/examples`);
}

await main();
