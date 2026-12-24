import { copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'esbuild';

const source = import.meta.dirname;
const outdir = process.argv[2] ?? join(source, 'dist');
await build({
  entryPoints: [join(source, 'main.js'), join(source, 'workspace.css')],
  outdir,
  bundle: true,
  target: 'es2022',
  nodePaths: [join(source, '../../tools/node_modules')],
  tsconfigRaw: { compilerOptions: {} },
});
await copyFile(join(source, 'index.html'), join(outdir, 'index.html'));
