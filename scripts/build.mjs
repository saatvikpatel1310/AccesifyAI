#!/usr/bin/env node
/**
 * Build pipeline for the Accesify extension.
 *
 *   node scripts/build.mjs           one-off production build into dist/
 *   node scripts/build.mjs --watch   rebuild on change (load dist/ unpacked)
 *   node scripts/build.mjs --zip     build, then pack release/accesify-<version>.zip
 *
 * Every extension context gets its own self-contained IIFE bundle: content
 * scripts cannot be ES modules, and keeping all three contexts the same shape
 * makes the output predictable.
 */
import { build, context } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zip } from './zip.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const args = new Set(process.argv.slice(2));
const watch = args.has('--watch');
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));

/** Font files copied out of node_modules: [package, file, output name]. */
const FONTS = [
  ['@fontsource-variable/atkinson-hyperlegible-next', 'atkinson-hyperlegible-next-latin-wght-normal.woff2', 'atkinson-next.woff2'],
  ['@fontsource-variable/atkinson-hyperlegible-next', 'atkinson-hyperlegible-next-latin-wght-italic.woff2', 'atkinson-next-italic.woff2'],
  ['@fontsource/atkinson-hyperlegible-mono', 'atkinson-hyperlegible-mono-latin-400-normal.woff2', 'atkinson-mono-400.woff2'],
  ['@fontsource/atkinson-hyperlegible-mono', 'atkinson-hyperlegible-mono-latin-600-normal.woff2', 'atkinson-mono-600.woff2'],
  ['@fontsource-variable/lexend', 'lexend-latin-wght-normal.woff2', 'lexend.woff2'],
  ['@fontsource/opendyslexic', 'opendyslexic-latin-400-normal.woff2', 'opendyslexic-400.woff2'],
  ['@fontsource/opendyslexic', 'opendyslexic-latin-700-normal.woff2', 'opendyslexic-700.woff2'],
];

/** @type {import('esbuild').BuildOptions} */
const shared = {
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  jsx: 'automatic',
  jsxImportSource: 'preact',
  legalComments: 'none',
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  logLevel: 'info',
  define: {
    __VERSION__: JSON.stringify(pkg.version),
    __DEV__: JSON.stringify(watch),
  },
  loader: { '.css': 'text' },
};

const entries = [
  { entryPoints: { background: 'src/background/index.ts' } },
  { entryPoints: { content: 'src/content/index.ts' } },
  { entryPoints: { 'panel/panel': 'src/panel/main.tsx' } },
];

async function copyStatic() {
  await mkdir(join(dist, 'fonts'), { recursive: true });
  await mkdir(join(dist, 'panel'), { recursive: true });

  const manifest = JSON.parse(await readFile(join(root, 'src/manifest.json'), 'utf8'));
  manifest.version = pkg.version;
  await writeFile(join(dist, 'manifest.json'), JSON.stringify(manifest, null, 2));

  await cp(join(root, 'src/panel/index.html'), join(dist, 'panel/index.html'));
  await cp(join(root, 'src/panel/styles.css'), join(dist, 'panel/styles.css'));
  await cp(join(root, 'public'), dist, { recursive: true });
  await cp(join(root, 'LICENSE'), join(dist, 'LICENSE'));
  await cp(join(root, 'NOTICE'), join(dist, 'NOTICE'));

  for (const [pkgName, file, out] of FONTS) {
    await cp(join(root, 'node_modules', pkgName, 'files', file), join(dist, 'fonts', out));
  }
}

async function listFiles(dir) {
  const out = [];
  for (const name of await readdir(dir)) {
    const full = join(dir, name);
    if ((await stat(full)).isDirectory()) out.push(...(await listFiles(full)));
    else out.push(full);
  }
  return out;
}

async function packZip() {
  const files = await listFiles(dist);
  const entriesForZip = await Promise.all(
    files.map(async (file) => ({
      name: relative(dist, file).split('\\').join('/'),
      data: await readFile(file),
    })),
  );
  await mkdir(join(root, 'release'), { recursive: true });
  const target = join(root, 'release', `accesify-${pkg.version}.zip`);
  await writeFile(target, zip(entriesForZip));
  console.log(`packed ${relative(root, target)} (${entriesForZip.length} files)`);
}

if (existsSync(dist)) await rm(dist, { recursive: true, force: true });
await copyStatic();

if (watch) {
  for (const entry of entries) {
    const ctx = await context({ ...shared, ...entry, outdir: dist });
    await ctx.watch();
  }
  console.log('watching for changes. Load dist/ as an unpacked extension.');
} else {
  await Promise.all(entries.map((entry) => build({ ...shared, ...entry, outdir: dist })));
  if (args.has('--zip')) await packZip();
}
