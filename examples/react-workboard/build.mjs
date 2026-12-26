import { copyFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';

const source = import.meta.dirname;

export async function buildExample(outdir = join(source, 'dist'), resolution = {}) {
  await build({
    entryPoints: [join(source, 'main.tsx'), join(source, 'workboard.css')],
    outdir,
    bundle: true,
    target: 'es2022',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    tsconfigRaw: { compilerOptions: {} },
    ...resolution,
  });
  await copyFile(join(source, 'index.html'), join(outdir, 'index.html'));
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) await buildExample();
