import { summarize, type JsonObject, type ToolOutcome } from '@ahling_dev/agent-ui-core/mcp-server';
import {
  CUSTOM_RECIPE_SCHEMA_VERSION,
  hasErrors,
  type CompositionNode,
  type CustomRecipe,
  type RecipeTheme,
} from '@ahling_dev/agent-ui-core/recipes';
import { EMPTY_DRAFT, named, type RecipeDraft } from '../draft/draft.js';
import { EXPORT_FORMATS, exportEnding, exportFileName, type ExportFormat } from '../draft/export-format.js';
import { applyOperations, parseOperations } from '../draft/operations.js';
import { activities, filterWorkflows, industries, workflowDraft, workflows } from '../draft/workflows.js';
import { outline } from '../draft/tree.js';
import { COMMUNITY_NOTICE } from './community.js';
import { codeFor, cookbookGuide, cookbookIndex } from './cookbook.js';
import type { DraftOrigin, DraftSession, DraftSessions, SessionResult } from './draft-sessions.js';
import type { RecipeLibrary } from './library.js';
import { recipePage, type PageParts } from './page.js';
import type { ProjectFiles } from './project-files.js';
import type { RecipeStore } from './recipe-store.js';
import type { RecipeSharer } from './share.js';
import { COOKBOOK_LANGUAGES, type CookbookLanguage } from './tool-definitions.js';

export type StudioContext = {
  readonly library: RecipeLibrary;
  readonly store: RecipeStore;
  readonly sessions: DraftSessions;
  readonly project: ProjectFiles;
  readonly pageParts: () => PageParts;
  readonly share: RecipeSharer;
};

type Handler = (context: StudioContext, args: JsonObject) => ToolOutcome | Promise<ToolOutcome>;

function ok(payload: JsonObject): ToolOutcome {
  return { ok: true, payload };
}

function refuse(message: string): ToolOutcome {
  return { ok: false, invalidParams: false, message };
}

function invalid(message: string): ToolOutcome {
  return { ok: false, invalidParams: true, message };
}

function text(args: JsonObject, key: string): string | undefined {
  const value = args[key];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

function language(args: JsonObject): CookbookLanguage | undefined {
  const value = args['language'];
  return COOKBOOK_LANGUAGES.find((candidate) => candidate === value);
}

function describeDraft(context: StudioContext, session: DraftSession): JsonObject {
  const issues = context.library.validate(session.draft.root);
  return {
    draftId: session.id,
    revision: session.revision,
    recipe: session.draft,
    outline: outline(session.draft.root),
    issues,
    ready: !hasErrors(issues),
    ...(session.community ? { community: session.community } : {}),
    ...(session.saved ? { saved: session.saved } : {}),
    ...(session.lastChange ? { lastChange: session.lastChange } : {}),
  };
}

function sessionOutcome(context: StudioContext, result: SessionResult): ToolOutcome {
  return result.ok ? ok(describeDraft(context, result.session)) : refuse(result.message);
}

/** Reads a tree written by a model: ids may be missing, and the top one is always "root". */
function readRoot(value: unknown): { readonly ok: true; readonly root: CompositionNode } | { readonly ok: false; readonly message: string } {
  const parsed = parseOperations([{ op: 'replace', id: 'root', node: value }]);
  if (!parsed.ok) return parsed;
  const result = applyOperations(EMPTY_DRAFT, parsed.operations);
  return result.ok ? { ok: true, root: result.draft.root } : result;
}

function readTheme(value: unknown): { readonly ok: true; readonly theme: RecipeTheme | undefined } | { readonly ok: false; readonly message: string } {
  if (value === undefined) return { ok: true, theme: undefined };
  const parsed = parseOperations([{ ...(value as object), op: 'set-theme' }]);
  if (!parsed.ok) return parsed;
  const result = applyOperations(EMPTY_DRAFT, parsed.operations);
  return result.ok ? { ok: true, theme: result.draft.theme } : result;
}

const cookbook: Handler = ({ library }, args) => {
  const name = text(args, 'recipe');
  const source = library.source();
  const recipes = source.recipes?.recipes ?? [];
  if (!name) {
    const community = library.community();
    const contributed = new Set(community.map(({ recipe }) => recipe.name));
    return ok({ guide: cookbookIndex(recipes.filter((recipe) => !contributed.has(recipe.name)), community) });
  }
  const record = recipes.find((recipe) => recipe.name === name);
  if (!record) return refuse(`No recipe is named "${name}". Call cookbook without arguments to see them all.`);
  const variantName = text(args, 'variant');
  const variant = variantName ? record.variants.find((entry) => entry.name === variantName) : record.variants[0];
  if (!variant) return refuse(`"${name}" has no variant "${variantName}". It has: ${record.variants.map((entry) => entry.name).join(', ')}.`);
  const opened = library.open(record.name, variant.name);
  if (!opened.ok) return refuse(opened.message);
  const { root, theme } = opened.draft;
  const guide = cookbookGuide({
    record,
    root,
    projection: library.project(root, record.name),
    theme,
    language: language(args) ?? 'typescript',
    community: opened.community,
    summaryOf(tag) {
      const component = source.catalog.components.find((entry) => entry.tagName === tag);
      return component && { name: component.name, whenToUse: component.whenToUse ?? summarize(component.description) };
    },
  });
  return ok({ guide, recipe: record.name, variant: variant.name });
};

function startingDraft({ library }: StudioContext, args: JsonObject):
  | { readonly ok: true; readonly draft: RecipeDraft; readonly origin?: DraftOrigin }
  | { readonly ok: false; readonly message: string } {
  const title = text(args, 'title');
  const titled = (draft: RecipeDraft): RecipeDraft => (title ? named({ ...draft, title }) : draft);
  const name = text(args, 'recipe');
  if (name) {
    const opened = library.open(name, text(args, 'variant'));
    if (!opened.ok) return opened;
    const { saved, community } = opened;
    const origin = {
      ...(saved ? { saved: { name: saved.recipe.name, revision: saved.revision } } : {}),
      ...(community ? { community } : {}),
    };
    return { ok: true, draft: titled(opened.draft), origin };
  }
  if (args['root'] === undefined) return { ok: true, draft: titled(EMPTY_DRAFT) };
  const root = readRoot(args['root']);
  return root.ok ? { ok: true, draft: titled({ ...EMPTY_DRAFT, root: root.root }) } : root;
}

const searchWorkflows: Handler = (_, args) => {
  const offset = args['offset'] ?? 0;
  const query = args['query'] ?? '';
  const industry = args['industry'] ?? '';
  const kind = args['kind'] ?? '';
  if (typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0) return invalid('Invalid offset.');
  if (typeof query !== 'string' || query.length > 160 || typeof industry !== 'string' || industry.length > 80 ||
    typeof kind !== 'string' || (kind && !Object.hasOwn(activities, kind))) return invalid('Invalid workflow filters.');
  const matches = filterWorkflows({ query, industry, kind });
  const hits = matches.slice(offset, offset + 12).map(({ id, name, industry, role, kind, task }) =>
    ({ id, name, industry, role, kind, task }));
  const next = offset + hits.length;
  return ok({ hits, total: matches.length, nextOffset: next < matches.length ? next : null, industries, activities });
};

const openBuilder: Handler = (context, args) => {
  if (args['workflow'] !== undefined) {
    if (['root', 'recipe', 'variant', 'draftId'].some(key => args[key] !== undefined)) {
      return refuse('Choose a workflow or another starting point, not both.');
    }
    const example = workflows.find(w => w.id === args['workflow']);
    if (!example) return refuse('Unknown workflow. Use search_workflows to find an example.');
    const draft = workflowDraft(example);
    if (hasErrors(context.library.validate(draft.root))) return refuse('This example needs an updated catalog.');
    const title = text(args, 'title');
    return ok(describeDraft(context, context.sessions.open(title ? named({ ...draft, title, name: '' }) : draft)));
  }
  const draftId = text(args, 'draftId');
  if (draftId) return sessionOutcome(context, context.sessions.read(draftId));
  const start = startingDraft(context, args);
  if (!start.ok) return refuse(start.message);
  return ok(describeDraft(context, context.sessions.open(start.draft, start.origin)));
};

const editDraft: Handler = (context, args) => {
  const draftId = text(args, 'draftId');
  if (!draftId) return invalid('"draftId" is required.');
  const parsed = parseOperations(args['operations']);
  if (!parsed.ok) return refuse(parsed.message);
  const summary = text(args, 'summary')?.slice(0, 200);
  return sessionOutcome(context, context.sessions.apply(draftId, parsed.operations, { by: 'agent', summary }));
};

const readDraft: Handler = (context, args) => {
  const draftId = text(args, 'draftId');
  return draftId ? sessionOutcome(context, context.sessions.read(draftId)) : invalid('"draftId" is required.');
};

const syncDraft: Handler = (context, args) => {
  const draftId = text(args, 'draftId');
  const known = args['knownRevision'];
  if (!draftId || typeof known !== 'number') return invalid('"draftId" and "knownRevision" are required.');
  if (args['operations'] === undefined) {
    const current = context.sessions.read(draftId);
    if (!current.ok) return refuse(current.message);
    if (current.session.revision === known) return ok({ changed: false, revision: known });
    return ok({ changed: true, ...describeDraft(context, current.session) });
  }
  const parsed = parseOperations(args['operations']);
  if (!parsed.ok) return refuse(parsed.message);
  const result = context.sessions.apply(draftId, parsed.operations, { by: 'person', expectedRevision: known });
  // A stale or refused edit answers with the current draft, so the builder can
  // show what is true now and offer the edit again.
  if (!result.ok && result.session) {
    return ok({ changed: true, rejected: result.reason, message: result.message, ...describeDraft(context, result.session) });
  }
  if (!result.ok) return refuse(result.message);
  return ok({ changed: true, ...describeDraft(context, result.session) });
};

const checkComposition: Handler = ({ library }, args) => {
  const root = readRoot(args['root']);
  if (!root.ok) return refuse(root.message);
  const issues = library.validate(root.root);
  const ready = !hasErrors(issues);
  const wanted = language(args);
  const surfaceId = text(args, 'surfaceId') ?? 'surface';
  const theme = readTheme(args['theme']);
  if (!theme.ok) return refuse(theme.message);
  return ok({
    ready,
    issues,
    root: root.root,
    ...(ready && wanted ? { language: wanted, code: codeFor(wanted, root.root, library.project(root.root, surfaceId), surfaceId, theme.theme) } : {}),
  });
};

/** What still has to be filled in before a draft can become a recipe, in the words the builder uses. */
function missingDetails(draft: RecipeDraft): readonly string[] {
  return [
    ...(draft.title.trim() ? [] : ['a title']),
    ...(draft.name.trim() ? [] : ['a name']),
    ...(draft.summary.trim() ? [] : ['a summary']),
    ...(draft.whenToUse.some((entry) => entry.trim()) ? [] : ['when to use it']),
  ];
}

/** A draft as a recipe that is complete and renders, or what to fix first. */
function finishedRecipe(library: RecipeLibrary, draft: RecipeDraft, purpose: 'saving' | 'sharing'):
  | { readonly ok: true; readonly recipe: CustomRecipe }
  | { readonly ok: false; readonly message: string } {
  const missing = missingDetails(draft);
  if (missing.length > 0) return { ok: false, message: `Add ${new Intl.ListFormat('en').format(missing)} before ${purpose}.` };
  if (library.isShipped(draft.name)) return { ok: false, message: `"${draft.name}" is the name of a recipe that ships with the kit. Pick another name.` };
  const errors = library.validate(draft.root).filter((issue) => issue.severity === 'error');
  if (errors.length > 0) return { ok: false, message: `Fix ${errors.length === 1 ? 'this problem' : `these ${errors.length} problems`} before ${purpose}: ${errors.map((issue) => issue.message).join(' ')}` };
  return { ok: true, recipe: {
    schemaVersion: CUSTOM_RECIPE_SCHEMA_VERSION, ...draft, whenToUse: draft.whenToUse.filter((entry) => entry.trim()),
  } };
}

const saveRecipe: Handler = ({ library, store, sessions }, args) => {
  const draftId = text(args, 'draftId');
  if (!draftId) return invalid('"draftId" is required.');
  const found = sessions.read(draftId);
  if (!found.ok) return refuse(found.message);
  const { draft, saved } = found.session;
  const finished = finishedRecipe(library, draft, 'saving');
  if (!finished.ok) return refuse(finished.message);
  const result = store.save(finished.recipe, saved?.name === draft.name ? saved.revision : undefined);
  if (!result.ok) return refuse(result.message);
  const { path, revision } = result.value;
  sessions.markSaved(draftId, { name: draft.name, revision });
  return ok({ name: draft.name, path, revision });
};

const shareRecipe: Handler = async ({ library, sessions, share }, args) => {
  const draftId = text(args, 'draftId');
  if (!draftId) return invalid('"draftId" is required.');
  const found = sessions.read(draftId);
  if (!found.ok) return refuse(found.message);
  const finished = finishedRecipe(library, found.session.draft, 'sharing');
  if (!finished.ok) return refuse(finished.message);
  const result = await share(finished.recipe, text(args, 'confirm'));
  return result.ok ? ok(result.answer) : refuse(result.message);
};

/** A draft that is open, or any recipe by name. */
function recipeToExport({ library, sessions }: StudioContext, args: JsonObject):
  | { readonly ok: true; readonly draft: RecipeDraft }
  | { readonly ok: false; readonly message: string } {
  const draftId = text(args, 'draftId');
  if (draftId) {
    const found = sessions.read(draftId);
    return found.ok ? { ok: true, draft: found.session.draft } : found;
  }
  const name = text(args, 'recipe');
  if (!name) return { ok: false, message: 'Pass "draftId" for the open recipe, or "recipe" for one by name.' };
  const opened = library.open(name);
  // A shipped recipe opens as a copy with its own name, but it is exported under the name that was asked for.
  return opened.ok ? { ok: true, draft: { ...opened.draft, name } } : opened;
}

function exportText({ library, pageParts }: StudioContext, format: ExportFormat, { root, title, summary, name, theme, page }: RecipeDraft): string {
  const surfaceId = name || 'recipe';
  const projection = library.project(root, surfaceId);
  if (format === 'page') return recipePage({ description: summary, ...page, title: page?.title ?? (title || 'Untitled recipe'), theme }, projection, pageParts());
  return `${codeFor(format, root, projection, surfaceId, theme)}\n`;
}

const exportRecipe: Handler = (context, args) => {
  const format = EXPORT_FORMATS.find((candidate) => candidate === args['as']);
  if (!format) return invalid(`"as" has to be one of: ${EXPORT_FORMATS.join(', ')}.`);
  const found = recipeToExport(context, args);
  if (!found.ok) return refuse(found.message);
  const { draft } = found;
  const errors = context.library.validate(draft.root).filter((issue) => issue.severity === 'error');
  if (errors.length > 0) return refuse(`Fix this first: ${errors.map((issue) => issue.message).join(' ')}`);
  const file = text(args, 'file') ?? exportFileName(draft.name, format);
  const result = context.project.write(file, exportEnding(format), exportText(context, format, draft), args['replace'] === true);
  if (result.ok) return ok({ written: true, file, path: result.path, change: result.change });
  return result.reason === 'exists' ? ok({ written: false, file, message: result.message }) : refuse(result.message);
};

const listSaved: Handler = ({ store, library, project }) => {
  const { recipes, unreadable } = store.list();
  return ok({
    project: project.directory,
    directory: store.directory,
    recipes: recipes.map(({ recipe, revision, path }) => ({
      name: recipe.name, title: recipe.title, summary: recipe.summary, category: recipe.category, revision, path,
      problems: library.validate(recipe.root).filter((issue) => issue.severity === 'error').length,
    })),
    unreadable,
  });
};

const listCommunity: Handler = ({ library }) => ok({
  notice: COMMUNITY_NOTICE,
  recipes: library.community().map(({ author, recipe: { name, title, summary } }) => ({ name, title, summary, author })),
});

const deleteSaved: Handler = ({ store }, args) => {
  const name = text(args, 'name');
  const revision = text(args, 'revision');
  if (!name || !revision) return invalid('"name" and "revision" are required.');
  const result = store.remove(name, revision);
  return result.ok ? ok({ name, deleted: true }) : refuse(result.message);
};

const HANDLERS: Readonly<Record<string, Handler>> = {
  cookbook,
  search_workflows: searchWorkflows,
  open_recipe_builder: openBuilder,
  edit_recipe_draft: editDraft,
  get_recipe_draft: readDraft,
  sync_recipe_draft: syncDraft,
  check_composition: checkComposition,
  save_recipe: saveRecipe,
  export_recipe: exportRecipe,
  list_saved_recipes: listSaved,
  delete_saved_recipe: deleteSaved,
  list_community_recipes: listCommunity,
  share_recipe: shareRecipe,
};

export function callStudioTool(context: StudioContext, name: string, args: JsonObject): ToolOutcome | Promise<ToolOutcome> {
  const handler = HANDLERS[name];
  return handler ? handler(context, args) : invalid(`Unknown tool "${name}".`);
}
