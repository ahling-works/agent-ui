import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { registerAppResource, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createUiResource, supportsMcpApps, withUiToolMetadata } from '@ahling_dev/agent-ui-mcp-apps/server';
import { callTool, readCatalogSource } from '@ahling_dev/agent-ui-core/mcp-server';
import { z } from 'zod';
import { chatWidgets } from './chat-fixtures.mjs';

const source = readCatalogSource();
const { catalog } = source;
const badgeName = 'Badge';

async function catalogTool(tool, args = {}) {
  const result = await callTool(source, tool, { name: badgeName, ...args });
  if (!result.ok) throw new Error(result.message);
  return result.payload;
}

const exampleSchema = z.object({
  presentation: z.array(z.object({ name: z.string() })).nonempty(),
  examples: z.array(z.object({ props: z.record(z.string(), z.unknown()) })).nonempty(),
});
const badgeEntry = catalog.components.find(component => component.name === badgeName);
function badgeChoices(field) {
  const choices = badgeEntry?.properties.find(property => property.name === field)?.choices;
  return z.array(z.string()).nonempty().parse(choices);
}
const presentationNames = exampleSchema.parse(await catalogTool('get_component_examples')).presentation
  .map(option => option.name);

async function badgeResult({ label, presentation, tone, variant }) {
  const base = presentation === undefined ? { tone: 'neutral', variant: 'subtle', state: 'ready' }
    : exampleSchema.parse(await catalogTool('get_component_examples', { presentation })).examples[0].props;
  const structuredContent = { ...base, label, state: 'ready' };
  if (tone !== undefined) structuredContent.tone = tone;
  if (variant !== undefined) structuredContent.variant = variant;
  const validation = await catalogTool('validate_props', { props: structuredContent });
  if (!validation.valid) {
    return { isError: true, content: [{ type: 'text', text: 'The selected Badge presentation does not accept those props.' }] };
  }
  return { content: [{ type: 'text', text: label }], structuredContent };
}

async function readManifest(directory) {
  return z.object({
    catalogId: z.literal(catalog.catalogId),
    packageVersion: z.literal(catalog.packageVersion),
    widgets: z.array(z.object({
      component: z.string(),
      file: z.string().regex(/^[a-z0-9-]+\.html$/u),
      resource: z.object({
        uri: z.string(), name: z.string(), description: z.string().optional(), mimeType: z.literal(RESOURCE_MIME_TYPE),
        _meta: z.object({ ui: z.object({ prefersBorder: z.boolean().optional() }) }).optional(),
      }),
    })),
  }).parse(JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8')));
}

// Borderless chat frames already supply the edge, so a Data Grid drops its own outline.
const gridFrameReset = '<style data-aui-chat-demo>\naui-data-grid::part(root) { border: 0; border-radius: 0; box-shadow: none; }\n</style>\n';
const withoutGridFrame = html => html.replace('</head>', `${gridFrameReset}</head>`);

async function loadWidget(directory, manifest, component, borderless) {
  const widget = manifest.widgets.find(entry => entry.component === component);
  if (!widget) throw new Error(`The artifact directory has no ${component} widget. Run pnpm build:widgets.`);
  return createUiResource({
    uri: widget.resource.uri,
    name: widget.resource.name,
    description: widget.resource.description,
    text: borderless ? withoutGridFrame(await readFile(join(directory, widget.file), 'utf8')) : await readFile(join(directory, widget.file), 'utf8'),
    prefersBorder: borderless ? false : widget.resource._meta?.ui.prefersBorder,
  });
}

const directory = process.argv[2];
if (!directory) throw new Error('Pass the Agent UI Kit artifacts/widgets directory.');
const publishUi = process.argv.slice(3).includes('--publish-ui');
const chatDemo = process.argv.slice(3).includes('--chat-demo');
const manifest = await readManifest(directory);
const server = new McpServer({ name: 'agent-ui-kit-badge', version: catalog.packageVersion });
const readOnly = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };

async function registerWidget(component, name, definition, run) {
  const { resource, content } = await loadWidget(directory, manifest, component, chatDemo);
  const view = registerAppResource(server, resource.name, resource.uri, resource, async () => ({ contents: [content] }));
  view.disable();
  const tool = server.registerTool(name, { ...definition, annotations: readOnly }, run);
  return () => {
    view.enable();
    tool.update({ _meta: withUiToolMetadata({}, resource.uri, ['model'])._meta });
  };
}

const publishBadge = await registerWidget(badgeName, 'show_status_badge', {
  description: 'Show a short status. Select a named Badge presentation or specify its visual style directly.',
  inputSchema: z.strictObject({
    label: z.string().trim().min(1).max(40),
    presentation: z.enum(presentationNames).optional(),
    tone: z.enum(badgeChoices('tone')).optional(),
    variant: z.enum(badgeChoices('variant')).optional(),
  }),
}, badgeResult);

const publishFixtures = chatDemo ? await Promise.all(chatWidgets.map(async fixture => {
  const { component, name, description, text, props } = fixture;
  const validation = await callTool(source, 'validate_props', { name: component, props });
  if (!validation.ok || !validation.payload.valid) throw new Error(`Invalid chat fixture for ${component}.`);
  return registerWidget(component, name, { description, inputSchema: z.strictObject({}) }, async () => ({
    content: [{ type: 'text', text }],
    structuredContent: props,
  }));
})) : [];

server.server.oninitialized = () => {
  if (!publishUi && !supportsMcpApps(server.server.getClientCapabilities())) return;
  publishBadge();
  for (const publish of publishFixtures) publish();
};

await server.connect(new StdioServerTransport());
