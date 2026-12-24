/**
 * `@ahling_dev/agent-ui-core/mcp-server` — the Agent UI MCP server: read-only
 * catalog lookup, authored recipes, scaffolding, schema and A2UI-payload
 * validation, theming, and MCP Apps embed metadata.
 *
 * Node-only, and deliberately NOT re-exported from the package root: the root
 * is imported by every browser consumer, and this module reads the
 * filesystem. Nothing here imports a component, Lit, or the DOM AT MODULE
 * LOAD TIME — `runtime-catalog.ts` imports built component modules, but only
 * lazily, from inside `validate_props` and `generate_usage`.
 *
 * Run it as a process with the `agent-ui-kit-mcp` bin (alias:
 * `agent-ui-kit-catalog-mcp`); import it here to embed the same server in a
 * host that already owns its transport.
 */
export type {
  CatalogComponentRecord,
  CatalogDeprecationRecord,
  CatalogDocument,
  CatalogEventRecord,
  CatalogPreviewRecord,
  CatalogPropertyRecord,
  CatalogStateCopyRecord,
  TokenRecord,
} from './catalog-document.js';
export { importSpecifier, summarize } from './catalog-document.js';
export type { RecipeA2ui, RecipeGroup, RecipeRecord, RecipeVariant, RecipesDocument } from './recipes-document.js';
export { parseRecipesDocument, recipesDocumentSchema } from './recipes-document.js';
export {
  packageDistDir,
  readCatalogSource,
  readDocResources,
  readRecipes,
  parseTokenDescription,
  readTokenRecords,
  type CatalogSource,
  type DocResource,
} from './source.js';
export {
  DEFAULT_SEARCH_LIMIT,
  SEARCH_WEIGHTS,
  rankRecipes,
  scoreComponent,
  searchComponents,
  tokenize,
  type RecipeSearchHit,
  type SearchHit,
  type SearchableComponent,
  type SearchableRecipe,
} from './search.js';
export {
  CATALOG_TOOLS,
  callTool,
  findComponent,
  htmlSnippet,
  propsJsonSchema,
  type JsonObject,
  type ToolDefinition,
  type ToolOutcome,
} from './tools.js';
export { litSnippet, effectSnippet } from './snippets.js';
export {
  loadRuntimeCatalog,
  resetRuntimeCatalogCache,
  type RuntimeCatalogEntry,
  type RuntimePropsSchema,
} from './runtime-catalog.js';
export {
  defaultA2uiLoader,
  validateA2uiPayload,
  type A2uiLoader,
  type A2uiRuntimeModule,
} from './validation.js';
export {
  CATALOG_RESOURCE_URI,
  LLMS_RESOURCE_URI,
  SKILL_RESOURCE_URI,
  componentResourceUri,
  docResourceUri,
  listResources,
  readResource,
  type ResourceContents,
  type ResourceDescriptor,
} from './resources.js';
export {
  MCP_PROMPTS,
  renderPrompt,
  type PromptArgument,
  type PromptDefinition,
  type PromptMessage,
} from './prompts.js';
export {
  CATALOG_MCP_PROTOCOL_VERSION,
  CATALOG_MCP_SERVER_NAME,
  JSON_RPC_ERROR,
  SUPPORTED_MCP_PROTOCOL_VERSIONS,
  createCatalogMcpServer,
  type CatalogMcpExtension,
  type CatalogMcpServer,
  type JsonRpcId,
  type JsonRpcResponse,
} from './server.js';
export {
  createLineReader,
  serveStdio,
  type StdioInput,
  type StdioOutput,
} from './stdio.js';
export { startHttpServer, type HttpServerHandle } from './http.js';
