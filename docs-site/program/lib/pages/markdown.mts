/** Markdown twins of the generated pages, and the site-wide llms.txt files. */

import { SITE_URL, DOC_SECTIONS } from '../site-map.mts';

const oneLine = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

export function landingMarkdown(site, pages) {
  const lines = ['# Agent UI Kit', ''];
  lines.push(`> One Lit web-component catalog (${site.componentCount} components, v${site.packageVersion}, catalog \`${site.catalogId}\`) and one \`--aui-*\` token cascade serving controlled, declarative (A2UI) and embedded (MCP Apps) delivery, with AG-UI runs reduced into component state.`, '');
  lines.push('## Where to go', '');
  lines.push(`- [For coding agents](${SITE_URL}/docs/agents/index.md): what to fetch and how to use it`);
  lines.push(`- [Component catalog](${SITE_URL}/catalog/index.md): every component as Markdown`);
  lines.push(`- [Design tokens](${SITE_URL}/catalog/tokens.md)`);
  lines.push(`- [Documentation](${SITE_URL}/docs/index.md)`);
  lines.push(`- [Machine surfaces](${SITE_URL}/catalog/machine/index.json)`);
  lines.push(`- [llms.txt](${SITE_URL}/llms.txt) · [llms-full.txt](${SITE_URL}/llms-full.txt)`, '');
  return lines.join('\n');
}

/** The site-wide llms.txt (llmstxt.org shape): one index of every Markdown twin and machine surface. */
export function llmsTxt(site, pages, components, machine) {
  const md = (href) => `${SITE_URL}/${href.replace(/\.html$/, '.md')}`;
  const lines = ['# Agent UI Kit', ''];
  lines.push(`> ${site.componentCount} Lit web components for agent surfaces, one \`--aui-*\` token cascade, three delivery modes (controlled, A2UI, MCP Apps) and an AG-UI reducer, at coordinated version ${site.packageVersion} (catalog \`${site.catalogId}\`). Every page on this site has a Markdown twin at the same path with \`.md\` in place of \`.html\`.`, '');
  lines.push('Rules: import `@ahling_dev/agent-ui-tokens/root.css` once before any component; choose components by their `whenToUse` / `doNotUse` / `alternatives`; set one of the six designed states rather than inventing one; JSON props have exported types and JSON schemas in catalog.json.', '');
  lines.push('## Start here', '');
  lines.push(`- [For coding agents](${SITE_URL}/docs/agents/index.md): what to fetch, in which form, and the working rules`);
  lines.push(`- [Component catalog index](${SITE_URL}/catalog/index.md): all ${components.length} components with a summary each`);
  lines.push(`- [Design tokens](${SITE_URL}/catalog/tokens.md): every \`--aui-*\` token and its default`, '');
  const line = (c) => `- [${c.name}](${SITE_URL}/catalog/components/${c.tagName}.md): \`${c.tagName}\`. ${oneLine(c.whenToUse ?? c.description).split(/(?<=\.)\s/)[0]}`;
  const groups = machine.categories ?? [];
  if (groups.length) {
    const byName = new Map(components.map((c) => [c.name, c]));
    for (const g of groups) {
      lines.push(`## Components: ${g.label} (${g.components.length})`, '');
      for (const name of g.components) if (byName.has(name)) lines.push(line(byName.get(name)));
      lines.push('');
    }
  } else {
    lines.push(`## Components (${components.length})`, '');
    for (const c of components) lines.push(line(c));
    lines.push('');
  }
  for (const section of DOC_SECTIONS) {
    const items = pages.filter((p) => p.href.startsWith(`docs/${section.dir}/`));
    if (!items.length) continue;
    lines.push(`## Docs: ${section.label}`, '');
    for (const p of items) lines.push(`- [${oneLine(p.title)}](${md(p.href)})`);
    lines.push('');
  }
  lines.push('## Reference', '');
  for (const p of pages.filter((x) => x.href.startsWith('reference/'))) lines.push(`- [${oneLine(p.title)}](${md(p.href)})`);
  lines.push('');
  lines.push('## Machine surfaces', '');
  for (const f of machine.files) lines.push(`- [${f.path.replace(/^machine\//, '')}](${SITE_URL}/catalog/${f.path}): ${f.description} (${f.bytes} bytes, sha256 ${f.sha256.slice(0, 12)}…)`);
  lines.push('');
  const listed = new Set([...lines.join('\n').matchAll(/\]\((https?:[^)]+)\)/g)].map((m) => m[1]));
  const rest = pages.filter((p) => !listed.has(md(p.href)));
  if (rest.length) {
    lines.push('## Other pages', '');
    for (const p of rest) lines.push(`- [${oneLine(p.title)}](${md(p.href)})`);
    lines.push('');
  }
  lines.push('## Optional', '');
  lines.push(`- [llms-full.txt](${SITE_URL}/llms-full.txt): every Markdown twin above, concatenated`);
  lines.push(`- [Playground](${SITE_URL}/catalog/playground.html): every component with prop controls, a theme deck and a share link (HTML only)`);
  lines.push(`- [Repository](https://github.com/ahling-works/agent-ui)`);
  lines.push('');
  return lines.join('\n');
}
