import { cp, copyFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'esbuild';

export const recipes = [
  { route: 'industries', name: 'industries' },
  { route: 'workspace-review', name: 'workspace' },
  { route: 'agent-run-workspace', name: 'agent-run' },
  { route: 'agent-run-setup', name: 'agent-setup' },
  { route: 'service-health', name: 'service-health' },
  { route: 'usage-review', name: 'usage-review' },
  { route: 'plan-review', name: 'plan-review' },
  { route: 'device-dashboard', name: 'device-dashboard' },
  { route: 'discovery-intake', name: 'discovery' },
  { route: 'discovery-live', name: 'discovery-live' },
  { route: 'discovery-meetings', name: 'discovery-meetings' },
  { route: 'dispatch-workday', name: 'workday' },
  { route: 'dispatch-work', name: 'workday-board' },
  { route: 'dispatch-agreements', name: 'workday-agreements' },
  { route: 'dispatch-agenda', name: 'workday-agenda' },
  { route: 'dispatch-date-duration', name: 'workday-range' },
  { route: 'artifact-workbench', name: 'artifact-workbench' },
  { route: 'editorial-queue', name: 'editorial' },
  { route: 'dispatch-filing', name: 'workday-filing' },
  { route: 'conversation-handoff', name: 'conversation' },
  { route: 'conversation-review', name: 'conversation-review' },
  { route: 'decision-inbox', name: 'decision-inbox' },
  { route: 'conversation-media', name: 'conversation-media' },
  { route: 'demo-exhibits', name: 'exhibits' },
  { route: 'review-queue-hosts', name: 'hosts' },
];

export async function buildShowcaseRecipes(root: string) {
  const source = import.meta.dirname;
  const rootDir = join(source, '../..');
  const library = join(root, 'recipes');
  await mkdir(library, { recursive: true });
  await Promise.all([
    copyFile(join(source, 'library.html'), join(library, 'index.html')),
    copyFile(join(source, 'recipes.css'), join(library, 'recipes.css')),
    copyFile(join(source, 'theme.js'), join(root, 'assets/example-theme.js')),
  ]);
  await Promise.all(recipes.map(async ({ route, name }) => {
    const outdir = join(root, route);
    await mkdir(outdir, { recursive: true });
    await Promise.all([
      copyFile(join(source, `${name}.html`), join(outdir, 'index.html')),
      copyFile(join(source, 'recipes.css'), join(outdir, 'recipes.css')),
      build({
        entryPoints: {
          recipe: name === 'hosts'
            ? join(rootDir, 'examples/review-queue-hosts/main.mjs')
            : join(source, `../client/showcase-recipes/${name}.ts`),
        },
        outdir,
        bundle: true,
        minify: true,
        target: 'es2022',
        format: 'esm',
        splitting: name === 'hosts' || name === 'discovery-live',
        tsconfigRaw: { compilerOptions: {} },
        nodePaths: [join(rootDir, 'tools/node_modules'), join(rootDir, 'packages/core/node_modules')],
        define: { 'process.env.NODE_ENV': '"production"' },
      }),
    ]);
  }));
  await copyFile(join(source, 'industries.css'), join(root, 'industries/industries.css'));
  await copyFile(join(source, 'west-dock-note.mp3'), join(root, 'conversation-media/west-dock-note.mp3'));
  await copyFile(join(source, 'workspace-commands.json'), join(root, 'workspace-review/workspace-commands.json'));
  await cp(join(source, 'artifact-media'), join(root, 'artifact-workbench'), { recursive: true });
  await cp(join(source, 'media'), join(root, 'demo-exhibits/media'), { recursive: true });
}
