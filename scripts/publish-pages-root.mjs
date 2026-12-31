#!/usr/bin/env node
/**
 * Publishes the static build to the repository root.
 *
 * GitHub Pages in this repository is configured as "Deploy from a branch: main / (root)".
 * With these files committed, https://<owner>.github.io/<repo>/ serves the editor itself
 * (IndexedDB storage, bundled demo archives) without touching the Pages settings.
 *
 *   npm run publish:root
 *
 * Files generated (all build output, safe to delete and regenerate):
 *   index.html        – built entry point with base "/<repo>/"
 *   assets/*          – hashed JS/CSS/fonts
 *   examples/index.json – demo archive manifest (the ZIPs live in examples/)
 *   .nojekyll         – serve files as-is instead of running Jekyll
 */
import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const repoName = process.env.PAGES_BASE_NAME || root.split('/').filter(Boolean).pop() || 'mod-studio';
const base = process.env.VITE_BASE || `/${repoName}/`;
const dist = join(root, 'dist');

console.log(`[pages] сборка с base=${base}`);
const build = spawnSync('npx', ['vite', 'build'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, VITE_BASE: base },
});
if (build.status !== 0) {
  console.error('[pages] сборка не удалась');
  process.exit(build.status ?? 1);
}

// index.html
await cp(join(dist, 'index.html'), join(root, 'index.html'));

// hashed assets
await rm(join(root, 'assets'), { recursive: true, force: true });
await cp(join(dist, 'assets'), join(root, 'assets'), { recursive: true });

// demo archive manifest next to the archives that are already tracked in examples/
const examplesDir = join(dist, 'examples');
const entries = await readdir(examplesDir);
if (!entries.includes('index.json')) throw new Error('dist/examples/index.json не создан');
await cp(join(examplesDir, 'index.json'), join(root, 'examples', 'index.json'));
for (const entry of entries) {
  if (!entry.endsWith('.zip')) continue;
  const present = await readdir(join(root, 'examples'));
  if (!present.includes(entry)) throw new Error(`демо-архив ${entry} отсутствует в examples/`);
}

await writeFile(join(root, '.nojekyll'), '');
await mkdir(join(root, 'assets'), { recursive: true });

const files = await readdir(join(root, 'assets'));
console.log(`[pages] готово: index.html + assets (${files.length} файлов) + examples/index.json`);
