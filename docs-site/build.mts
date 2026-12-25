#!/usr/bin/env node
/**
 * Generates the component-library documentation site into docs-site/dist/.
 *
 *     node docs-site/build.mts          # or: pnpm docs:build
 *
 * Offline, deterministic, idempotent: no network at build time and none at
 * runtime, the same inputs produce byte-identical output, and running it
 * twice leaves the same tree. `dist/` is emptied first so a component removed
 * from the catalog cannot leave a stale page behind -- a docs site that keeps
 * serving a page for a component that no longer exists is worse than one that
 * never had it.
 *
 * The whole design is one rule: the pages are a projection of the library's
 * build outputs, never a parallel description of them. See lib/catalog.mjs
 * for exactly which output answers which question, and the "Where this page
 * comes from" table at the foot of every component page for the same thing
 * stated to the reader.
 */

import { cp, mkdir, rm, writeFile, readFile, readdir, stat } from 'node:fs/promises';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { componentSearchKeywords, loadDocsModel } from './lib/catalog.mts';
import { loadTokenModel } from './lib/tokens.mts';
import { buildClientScript } from './lib/bundle.mts';
import { renderPage, baseFor } from './lib/layout.mts';
import { componentPage, tokensPage, indexPage, playgroundPage, accessibilityPage } from './lib/pages.mts';
import { conversationPage, showcasePage } from './lib/showcase.mts';
import { componentMarkdown, catalogIndexMarkdown, tokensMarkdown } from './lib/markdown-out.mts';
import { categorize } from './lib/categories.mts';
import { communityPage, readCommunityRecipes } from './lib/community.mts';
import { SITE_URL } from './lib/site-url.mts';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { buildExample } from '../examples/first-component/build.mjs';
import { buildEvidenceReview } from './evidence-review/build.mts';
import { buildAssemblyReview } from './assembly-review/build.mts';
import { buildCitedQuestions } from './cited-questions/build.mts';
import { buildShowcaseRecipes } from './showcase-recipes/build.mts';
import { buildOperations } from './operations/build.mts';
import { buildMcpLibrary } from './mcp-library/build.mts';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..');
const outDir = join(here, 'dist');

/** `components/aui-toggle.html` -- the tag name, so the URL is the element. */
const hrefFor = (component) => `components/${component.tagName}.html`;

async function emitStarter() {
  const core = join(repoRoot, 'packages/core/dist');
  await buildExample(join(outDir, 'starter'), {
    alias: {
      '@ahling_dev/agent-ui-core/components/select': join(core, 'components/select/select.js'),
      '@ahling_dev/agent-ui-core/components/stat-tile': join(core, 'components/stat-tile/stat-tile.js'),
      '@ahling_dev/agent-ui-core/prop-schemas': join(core, 'prop-schemas.js'),
      '@ahling_dev/agent-ui-core': join(core, 'index.js'),
      '@ahling_dev/agent-ui-tokens/root.css': join(repoRoot, 'packages/tokens/dist/root.css'),
    },
    nodePaths: [join(repoRoot, 'packages/core/node_modules')],
    minify: true,
  });
  const starter = await readFile(join(outDir, 'starter/index.html'), 'utf8');
  await emit('starter/index.html', starter.replace('<!-- documentation-links -->', `<nav class="documentation-links" aria-label="Documentation">
      <a href="../index.html">Component catalog</a>
      <a href="../../docs/components/using-components.html">Installation guide</a>
    </nav>`));
}

async function directorySize(dir) {
  let total = 0;
  let files = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = await directorySize(path);
      total += nested.bytes;
      files += nested.files;
    } else {
      total += (await stat(path)).size;
      files += 1;
    }
  }
  return { bytes: total, files };
}

async function emit(relativePath, contents) {
  const path = join(outDir, relativePath);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, contents, 'utf8');
  return path;
}

async function emitClientScripts(showcase: boolean) {
  const scripts = await buildClientScript(repoRoot, showcase);
  await Promise.all(scripts.map(([asset, script]) => emit(asset, script)));
}

async function main() {
  const model = { ...await loadDocsModel(repoRoot), categories: [] };
  const tokenModel = await loadTokenModel(repoRoot);

  if (!model.runtimeAvailable) {
    process.stderr.write(
      `docs-site: the registered catalog could not be loaded, so descriptions, parts, state copy\n` +
        `           and live example payloads are unavailable. Pages are generated from catalog.json\n` +
        `           alone and say so in place.\n           reason: ${model.runtimeError}\n\n`,
    );
  }

  const site = {
    packageVersion: model.packageVersion,
    schemaVersion: String(model.schemaVersion),
    catalogId: model.catalogId,
  };

  const categories = categorize(model.components);
  model.categories = categories;

  const searchIndex = model.components.map((component) => ({
    name: component.name,
    tagName: component.tagName,
    description: component.description,
    keywords: componentSearchKeywords(component),
    category: categories.find((c) => c.id === component.category)?.label ?? '',
    href: hrefFor(component),
  }));

  const nav = [
    {
      title: 'Overview',
      alwaysOpen: true,
      items: [
        { href: 'index.html', label: 'Introduction' },
        { href: 'tokens.html', label: 'Design tokens' },
        { href: 'accessibility.html', label: 'Accessibility status' },
        { href: 'playground.html', label: 'Playground' },
        { href: 'community.html', label: 'Community recipes' },
      ],
    },
    ...categories.map((category) => ({
      // The nav group's own id, distinct from the index page's section id:
      // both exist on the landing page at once and an id has to be unique.
      // It is what lets the sidebar's counter be recomputed against the rows
      // in THIS group, on every page, including the 82 that have no sections.
      id: `nav-group-${category.id}`,
      title: category.label,
      count: category.components.length,
      searchable: true,
      items: category.components.map((component) => ({
        href: hrefFor(component),
        label: component.name,
        tag: component.tagName,
        search: component.name,
      })),
    })),
  ];

  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  /* Assets. root.css is copied verbatim from the shipped package rather than
     re-authored, so the docs are dressed by the exact stylesheet a consumer
     gets -- if a token changes there, this page changes with it. */
  const rootCssPath = join(repoRoot, 'packages/tokens/dist/root.css');
  if (!existsSync(rootCssPath)) {
    throw new Error(`docs-site: ${rootCssPath} is missing. Run \`node ./scripts/build-packages.mts\`.`);
  }
  await emit('assets/root.css', await readFile(rootCssPath, 'utf8'));
  await emit('assets/docs.css', await readFile(join(here, 'styles/docs.css'), 'utf8'));
  const showcase = process.argv.includes('--showcase');
  await emitClientScripts(showcase);
  await emitStarter();
  if (showcase) {
    await emit('assets/showcase.css', await readFile(join(here, 'styles/showcase.css'), 'utf8'));
    await emit('assets/conversation.css', await readFile(join(here, 'styles/conversation.css'), 'utf8'));
    await cp(join(here, 'assets'), join(outDir, 'assets'), { recursive: true });
    await emit('showcase.html', showcasePage(model));
    await emit('generative-ui.html', conversationPage(model));
    await emit('chat-catalog.json', JSON.stringify(model.components.map(({ name, description }) => ({
      name, description: description.split(/(?<=[.!?])\s/)[0].slice(0, 140),
    }))));
    for (const category of model.categories) {
      await emit(`showcase-${category.id}.html`, showcasePage(model, category));
    }
  }

  /* llms.txt is generated once, from catalog.json, by build-packages.mts;
     the docs site republishes the same bytes at its own root rather than
     regenerating them, so the two never drift. */
  const llmsTxtPath = join(repoRoot, 'packages/core/dist/llms.txt');
  if (!existsSync(llmsTxtPath)) {
    throw new Error(`docs-site: ${llmsTxtPath} is missing. Run \`node ./scripts/build-packages.mts\`.`);
  }
  await emit('llms.txt', await readFile(llmsTxtPath, 'utf8'));

  /* Machine surfaces: every artifact the core build derives from the manifest
     for tools and agents, republished byte for byte under machine/ with an
     index carrying sizes and sha256 so a consumer can verify what it read. */
  const coreDist = join(repoRoot, 'packages/core/dist');
  const machineFiles = [
    ['catalog.json', 'application/json', 'The protocol-neutral catalog: every entry with JSON schema props, events, parts, states, selection metadata'],
    ['custom-elements.json', 'application/json', 'Custom Elements Manifest for editors and tooling'],
    ['html-custom-data.json', 'application/json', 'VS Code HTML custom data: tags, attributes, values'],
    ['css-custom-data.json', 'application/json', 'VS Code CSS custom data: the --aui-* tokens'],
    ['llms.txt', 'text/plain', 'One line per component with whenToUse, doNotUse and alternatives'],
    ['AGENTS.fragment.md', 'text/markdown', 'A fragment to paste into a consuming repository\'s AGENTS.md'],
    ['skills/agent-ui/SKILL.md', 'text/markdown', 'The agent skill for building with the catalog'],
    ['recipes.json', 'application/json', 'Authored compositions of catalog entries (present once recipes ship)'],
  ];
  const machineIndex = [];
  for (const [name, type, description] of machineFiles) {
    const source = join(coreDist, name);
    if (!existsSync(source)) continue;
    const bytes = await readFile(source);
    await emit(`machine/${name}`, bytes);
    machineIndex.push({ path: `machine/${name}`, type, description, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
  }
  await emit('machine/index.json', JSON.stringify({ packageVersion: model.packageVersion, catalogId: model.catalogId, schemaVersion: model.schemaVersion, files: machineIndex }, null, 2) + '\n');

  /* Every component's own preview picture (Avatar's, UserCard's) is a
     same-origin relative URL baked into its preview payload -- see
     tools/visual/page.ts's PREVIEW_ASSETS_DIR for the shared source and why
     it stays flat. A relative URL resolves against the PAGE, so the files have
     to sit beside every directory that mounts a preview, and each new mounting
     surface is a new place they are needed. There are two:

       components/<tag>.html  -> components/<name>
       index.html             -> <name>            (the catalog miniatures)

     tools/visual/page.ts:47-58 warns about exactly this -- "miss a caller and
     its <img>" breaks -- and the catalog index became a caller when its cards
     started rendering the components instead of describing them. Measured
     before this line existed: two `404 /avatar-preview.png` on the index. */
  const previewAssetsDir = join(repoRoot, 'tools/preview-assets');
  const previewAssetDirs = ['components', ''];
  const copiedPreviewAssets = [];
  for (const name of readdirSync(previewAssetsDir)) {
    const assetPath = join(previewAssetsDir, name);
    if (!statSync(assetPath).isFile()) continue;
    const bytes = await readFile(assetPath);
    for (const dir of previewAssetDirs) {
      copiedPreviewAssets.push(await emit(dir ? `${dir}/${name}` : name, bytes));
    }
  }

  // #100 closing assertion: a preview asset copied above but missing from
  // dist is exactly Avatar's original defect (its picture 404ing wherever
  // this site got deployed), so this build fails loudly instead of shipping
  // a page whose <img> silently falls back to initials.
  //
  // The assertion ranges over every destination, which is the half that was
  // missing: it checked only `components/` and so stayed green while the
  // index 404'd. A guard over one of two callers is a guard over neither.
  for (const path of copiedPreviewAssets) {
    if (!existsSync(path)) {
      throw new Error(`docs-site: preview asset failed to land in dist at ${relative(repoRoot, path)}`);
    }
  }

  const written = [];

  await emit('categories.json', JSON.stringify(categories.map((c) => ({ id: c.id, label: c.label, blurb: c.blurb, components: c.components.map((x) => x.name) })), null, 2) + '\n');
  await emit('index.md', catalogIndexMarkdown(model, hrefFor));
  const tokensModule = await import(pathToFileURL(join(repoRoot, 'packages/tokens/dist/index.js')).href);
  await emit('tokens.md', tokensMarkdown(tokensModule.TOKEN_DEFAULTS, model));
  const index = indexPage(model, hrefFor);
  written.push(
    await emit(
      'index.html',
      renderPage({
        title: 'Components for agent surfaces',
        summary: `The ${model.components.length}-component Agent UI Kit catalog, generated from catalog.json.`,
        href: 'index.html',
        siteRoot: '../',
        section: 'catalog',
        markdownHref: 'index.md',
        body: index.body,
        toc: index.toc,
        nav,
        searchIndex,
        site,
      }),
    ),
  );

  const playground = playgroundPage(model, tokenModel.palettes);
  written.push(
    await emit(
      'playground.html',
      renderPage({
        title: 'Playground',
        summary: `Play with every one of the ${model.components.length} components, mounted from the built library.`,
        href: 'playground.html',
        siteRoot: '../',
        section: 'playground',
        body: playground.body,
        toc: playground.toc,
        nav,
        searchIndex,
        site,
      }),
    ),
  );

  const community = communityPage(await readCommunityRecipes(repoRoot), model);
  written.push(
    await emit(
      'community.html',
      renderPage({
        title: 'Community recipes',
        summary: 'Recipes people made in Agent UI Studio and shared with everyone.',
        href: 'community.html',
        siteRoot: '../',
        section: 'community',
        body: community.body,
        toc: community.toc,
        nav,
        searchIndex,
        site,
      }),
    ),
  );

  /* The site-wide accessibility summary, from the committed guard artifact.
     It sits beside the catalog index rather than under docs/ because it is
     generated per component from a build output, exactly like every other
     page in this tree. */
  const accessibility = accessibilityPage(model, hrefFor);
  written.push(
    await emit(
      'accessibility.html',
      renderPage({
        title: 'Accessibility status',
        summary: `What the accessibility guards proved for each of the ${model.components.length} components, and where each rule was proven.`,
        href: 'accessibility.html',
        siteRoot: '../',
        section: 'catalog',
        body: accessibility.body,
        toc: accessibility.toc,
        nav,
        searchIndex,
        site,
      }),
    ),
  );

  const tokens = tokensPage(tokenModel);
  written.push(
    await emit(
      'tokens.html',
      renderPage({
        title: 'Design tokens',
        summary: `${tokenModel.names.length} semantic --aui-* tokens, three themes, ${tokenModel.palettes.length} palettes.`,
        href: 'tokens.html',
        siteRoot: '../',
        section: 'catalog',
        markdownHref: 'tokens.md',
        body: tokens.body,
        toc: tokens.toc,
        nav,
        searchIndex,
        site,
      }),
    ),
  );

  for (const component of model.components) {
    const page = componentPage(component, model, tokenModel.palettes);
    await emit(
      hrefFor(component).replace(/\.html$/, '.md'),
      componentMarkdown(component, model, {
        html: `${SITE_URL}/catalog/${hrefFor(component)}`,
        playground: `${SITE_URL}/catalog/playground.html#${encodeURIComponent(component.name)}`,
        catalogJson: `${SITE_URL}/catalog/machine/catalog.json`,
        customElements: `${SITE_URL}/catalog/machine/custom-elements.json`,
      }),
    );
    written.push(
      await emit(
        hrefFor(component),
        renderPage({
          title: component.name,
          summary: component.description ?? `${component.name} (${component.tagName})`,
          href: hrefFor(component),
          siteRoot: baseFor(hrefFor(component)) + '../',
          section: 'catalog',
          markdownHref: `${component.tagName}.md`,
          body: page.body,
          toc: page.toc,
          nav,
          searchIndex,
          site,
        }),
      ),
    );
  }

  const size = await directorySize(outDir);

  process.stdout.write(
    [
      `docs-site: ${written.length} pages -> ${relative(repoRoot, outDir)}`,
      `  catalog        ${model.catalogId} schema ${model.schemaVersion}, package ${model.packageVersion}`,
      `  components     ${model.components.length}`,
      `  tokens         ${tokenModel.names.length} in ${tokenModel.groups.length} groups, ${tokenModel.palettes.length} palettes`,
      `  registered     ${model.runtimeAvailable ? 'loaded (descriptions, parts, states, previews)' : 'UNAVAILABLE'}`,
      `  output         ${size.files} files, ${(size.bytes / 1024).toFixed(0)} KB`,
      '',
    ].join('\n'),
  );

  if (model.contractGaps.length > 0) {
    process.stdout.write(
      [
        '  catalog.json omits, for EVERY component:',
        `    ${model.contractGaps.join(', ')}`,
        '    These pages recover them from the registered catalog, but the protocol-neutral',
        '    machine contract still omits them for A2UI, MCP Apps, AG-UI and other consumers.',
        '',
      ].join('\n'),
    );
  }

  if (model.gaps.length > 0) {
    const byKind = new Map();
    for (const gap of model.gaps) {
      const key = gap.kind;
      if (!byKind.has(key)) byKind.set(key, []);
      byKind.get(key).push(`${gap.component}${gap.detail ? `:${gap.detail}` : ''}`);
    }
    process.stdout.write('  catalog gaps (each one a fact a page wanted and could not get):\n');
    for (const [kind, entries] of byKind) {
      process.stdout.write(`    ${kind} (${entries.length}): ${entries.join(', ')}\n`);
    }
    process.stdout.write('\n');
  } else {
    process.stdout.write('  catalog gaps   none\n\n');
  }

  assertCuratedPreviews(model.gaps);
}

function assertCuratedPreviews(gaps) {
  const previewGaps = gaps.filter((gap) => gap.kind === 'preview').map((gap) => gap.component);
  if (previewGaps.length === 0) return;
  throw new Error(`docs-site: add a curated preview for ${previewGaps.join(', ')}.`);
}


await main();
if (process.argv.includes('--showcase')) {
  await buildEvidenceReview(join(outDir, 'evidence-review'));
  await buildAssemblyReview(join(outDir, 'assembly-review'));
  await buildCitedQuestions(join(outDir, 'cited-questions'));
  await buildShowcaseRecipes(outDir);
  await buildOperations(outDir);
  await buildMcpLibrary(outDir);
}
