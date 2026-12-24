import { html, nothing, render, type TemplateResult } from 'lit';
import { ref } from 'lit/directives/ref.js';
import { flattenComposition, validateComposition, type CompositionCatalogEntry, type CompositionIssue, type CompositionNode } from '@ahling_dev/agent-ui-core/recipes';
import type { ExportFormat } from '../draft/export-format.js';
import type { DraftOperation } from '../draft/operations.js';
import { findNode, findParent } from '../draft/tree.js';
import { ask, askHint, type AskStatus } from './ask.js';
import { CanvasView, suspendTopLayer } from './canvas-view.js';
import { copyText } from './clipboard.js';
import { duplicate, insertAt, moveTo, nudge, placeForNew, type Place } from './commands.js';
import { installDrag, type DragSource, type DropArea } from './drag.js';
import type { DropTarget } from './drop-target.js';
import { DraftStore, type BuilderState } from './draft-store.js';
import { onEnter } from './enter-key.js';
import { fieldsOf, type Field } from './fields.js';
import { callHostTool, type BuilderHost } from './host.js';
import { START_EXPORT, exportPath, exportSheet, readCode, writeExport, type ExportState } from './export-view.js';
import { icon } from './icons.js';
import { nodeTitle, outlineView, outlineZones } from './outline-view.js';
import { groupParts, partLabel, searchParts, starterProps, suggestParts, type PartEntry, type PartGroup } from './parts.js';
import { fieldList } from './settings-view.js';
import { detailsFields, openSheet, saveSheet, type RecipeSummary } from './sheets.js';
import { Thumbnails } from './thumbnail.js';

export type BuilderEntry = PartEntry & CompositionCatalogEntry & { readonly props: Parameters<typeof fieldsOf>[0] };

export type BuilderOptions = {
  readonly host: BuilderHost;
  readonly entries: readonly BuilderEntry[];
  readonly groups: readonly PartGroup[];
};

type Panel = 'parts' | 'outline' | 'settings';
type Drag = { readonly source: DragSource; readonly x: number; readonly y: number; readonly target: DropTarget | undefined };

type Ui = {
  /** What the left panel shows. Without room for a second panel it also takes the settings. */
  readonly panel: Panel;
  readonly wide: boolean;
  readonly query: string;
  readonly sheet: 'open' | 'save' | 'export' | undefined;
  readonly trying: boolean;
  readonly expanded: boolean;
  readonly request: string;
  readonly askStatus: AskStatus;
  readonly recipes: readonly RecipeSummary[] | undefined;
  readonly saving: boolean;
  readonly saveMessage: string | undefined;
  /** The folder exported files go into, as the server names it. */
  readonly project: string | undefined;
  readonly export: ExportState;
  readonly drag: Drag | undefined;
  readonly spoken: string;
  readonly allSettings: boolean;
};

const START: Ui = {
  panel: 'parts', wide: false, query: '', sheet: undefined, trying: false, expanded: false, request: '', askStatus: { kind: 'idle' }, recipes: undefined,
  saving: false, saveMessage: undefined, project: undefined, export: START_EXPORT, drag: undefined, spoken: '', allSettings: false,
};

/** From this width the settings get their own panel. Below it the recipe would be squeezed to a strip. */
const WIDE = 900;
const OPEN_SETTINGS = 6;
const REFRESH_MS = 1500;
const QUIET_REFRESH_MS = 5000;
const QUIET_AFTER_MS = 60_000;
const CONTEXT_DELAY_MS = 1200;
/** The state every component shares. The recipe is always shown ready. */
const HIDDEN_FIELDS: ReadonlySet<string> = new Set(['state']);

type Fields = Readonly<Record<string, unknown>>;

function records(value: unknown): readonly Fields[] {
  return Array.isArray(value) ? value.filter((item): item is Fields => typeof item === 'object' && item !== null) : [];
}

function strings(value: unknown): readonly string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

export class RecipeBuilder {
  readonly #host: BuilderHost;
  readonly #entries: ReadonlyMap<string, BuilderEntry>;
  readonly #groups: readonly PartGroup[];
  readonly #root: HTMLElement;
  readonly #thumbnails: Thumbnails;
  readonly #fields = new Map<string, readonly Field[]>();
  readonly #store: DraftStore;
  #canvas: CanvasView | undefined;
  #ui: Ui = START;
  #frame = 0;
  #restoreTopLayer: (() => void) | undefined;
  #hovered: string | undefined;
  #lastActivity = Date.now();
  #contextTimer = 0;

  constructor(root: HTMLElement, { host, entries, groups }: BuilderOptions) {
    this.#root = root;
    this.#host = host;
    this.#entries = new Map(entries.map((entry) => [entry.name, entry]));
    this.#groups = groups;
    this.#thumbnails = new Thumbnails(host.signal);
    this.#store = new DraftStore({
      host,
      validate: (tree) => validateComposition(tree, entries),
      onChange: (state) => this.#onDraft(state),
    });
    this.#restoreTopLayer = suspendTopLayer();
    host.signal.addEventListener('abort', () => this.#close(), { once: true });
    this.#paint();
    this.#installInput();
    this.#refreshLater();
  }

  /** Shows the draft a tool result describes. */
  open(payload: unknown): boolean {
    const opened = this.#store.open(payload);
    if (opened && this.#ui.recipes === undefined) void this.#loadRecipes();
    return opened;
  }

  setExpanded(expanded: boolean): void {
    if (expanded !== this.#ui.expanded) this.#set({ expanded });
  }

  // --- State -------------------------------------------------------------

  #set(patch: Partial<Ui>): void {
    this.#ui = { ...this.#ui, ...patch };
    this.#schedule();
  }

  #onDraft(state: BuilderState): void {
    this.#lastActivity = Date.now();
    const { askStatus } = this.#ui;
    const answered = askStatus.kind === 'waiting' && (state.assistantChange?.revision ?? 0) > askStatus.since;
    if (answered) this.#ui = { ...this.#ui, askStatus: { kind: 'idle' }, spoken: state.assistantChange!.summary };
    this.#schedule();
    this.#shareLater();
  }

  #schedule(): void {
    if (this.#frame) return;
    this.#frame = requestAnimationFrame(() => {
      this.#frame = 0;
      this.#paint();
    });
  }

  #close(): void {
    cancelAnimationFrame(this.#frame);
    window.clearTimeout(this.#contextTimer);
    this.#restoreTopLayer?.();
    this.#root.replaceChildren();
  }

  #refreshLater(): void {
    const quiet = Date.now() - this.#lastActivity > QUIET_AFTER_MS && this.#ui.askStatus.kind !== 'waiting';
    const timer = window.setTimeout(async () => {
      if (document.visibilityState === 'visible') await this.#store.refresh();
      if (!this.#host.signal.aborted) this.#refreshLater();
    }, quiet ? QUIET_REFRESH_MS : REFRESH_MS);
    this.#host.signal.addEventListener('abort', () => window.clearTimeout(timer), { once: true });
  }

  /** Lets the assistant know what is on screen, so a request typed in the chat itself also works. */
  #shareLater(): void {
    window.clearTimeout(this.#contextTimer);
    this.#contextTimer = window.setTimeout(() => {
      const { draftId, draft, selectedId } = this.#store.state;
      if (!draftId || !this.#host.canShareContext()) return;
      const names = flattenComposition(draft.root).map((node) => `${node.component}#${node.id}`).join(', ');
      const text = `The recipe builder is open on draft ${draftId}${draft.title ? ` ("${draft.title}")` : ''}. Parts: ${names}.${selectedId ? ` Selected: ${selectedId}.` : ''}`;
      this.#host.shareContext(text.slice(0, 4000)).catch(() => undefined);
    }, CONTEXT_DELAY_MS);
  }

  // --- Edits -------------------------------------------------------------

  #run(operation: DraftOperation | undefined, spoken: string, select?: string): void {
    if (!operation) return;
    if (this.#store.edit([operation], select === undefined ? {} : { select })) this.#set({ spoken });
  }

  #slotsOf = (id: string): readonly string[] => this.#canvas?.slotsOf(id) ?? [];

  #add(component: string, place?: Place): void {
    const entry = this.#entries.get(component);
    if (!entry) return;
    const { draft, selectedId } = this.#store.state;
    const before = new Set(flattenComposition(draft.root).map((node) => node.id));
    const operation = insertAt({ component, props: starterProps(entry) }, place ?? placeForNew(draft.root, selectedId, this.#slotsOf));
    if (!this.#store.edit([operation])) return;
    this.#store.select(flattenComposition(this.#store.state.draft.root).find((node) => !before.has(node.id))?.id);
    this.#set({ spoken: `Added ${partLabel(component).toLowerCase()}.` });
  }

  #nudge(id: string, by: -1 | 1): void {
    this.#run(nudge(this.#store.state.draft.root, id, by), by < 0 ? 'Moved up.' : 'Moved down.');
  }

  #duplicate(id: string): void {
    this.#run(duplicate(this.#store.state.draft.root, id), 'Duplicated.');
  }

  #remove(id: string): void {
    if (id !== 'root') this.#run({ op: 'remove', id }, 'Removed. Undo brings it back.');
  }

  #select(id: string | undefined): void {
    this.#store.select(id);
    // Without their own panel the settings share the left one, so show them.
    if (id && !this.#ui.wide && this.#ui.panel === 'parts') this.#set({ panel: 'settings' });
  }

  #changeSetting(node: CompositionNode, name: string, value: unknown): void {
    const operation: DraftOperation = value === undefined
      ? { op: 'set-props', id: node.id, unset: [name] }
      : { op: 'set-props', id: node.id, props: { [name]: value } };
    this.#store.edit([operation], { group: `${node.id}.${name}` });
  }

  // --- Server ------------------------------------------------------------

  async #loadRecipes(): Promise<void> {
    const [all, saved] = await Promise.all([callHostTool(this.#host, 'list_recipes', {}), callHostTool(this.#host, 'list_saved_recipes', {})]);
    const own = saved.ok ? records(saved.value['recipes']) : [];
    if (saved.ok && typeof saved.value['project'] === 'string') this.#set({ project: saved.value['project'] });
    if (!all.ok) return;
    const byTag = new Map([...this.#entries.values()].map((entry) => [entry.tagName, entry.name]));
    const listed = records(all.value['recipes']);
    const ownNames = new Set(own.map((recipe) => recipe['name']));
    const summary = (recipe: Fields) => ({
      name: String(recipe['name']), title: String(recipe['title']), summary: String(recipe['summary']), saved: ownNames.has(recipe['name']),
      problems: Number(recipe['problems'] ?? 0), uses: strings(recipe['uses']).map((tag) => byTag.get(tag) ?? tag),
    });
    // A saved recipe that no longer fits the catalog is only in the second list, and still has to be found to be fixed.
    const saves = own.map((recipe) => summary({ ...listed.find(({ name }) => name === recipe['name']), ...recipe }));
    this.#set({ recipes: [...saves, ...listed.filter(({ name }) => !ownNames.has(name)).map(summary)] });
  }

  async #openRecipe(name: string | undefined): Promise<void> {
    await this.#store.flush();
    const answer = await callHostTool(this.#host, 'open_recipe_builder', name ? { recipe: name } : {});
    if (answer.ok && this.open(answer.value)) this.#set({ sheet: undefined, panel: 'parts', spoken: 'Opened.' });
    else if (!answer.ok) this.#set({ spoken: answer.message });
  }

  async #save(): Promise<void> {
    this.#set({ saving: true, saveMessage: undefined });
    await this.#store.flush();
    const { draftId, sync } = this.#store.state;
    const answer = sync === 'offline'
      ? { ok: false as const, message: 'The recipe server did not answer. Your work is still here; try again.' }
      : await callHostTool(this.#host, 'save_recipe', { draftId });
    if (!answer.ok) {
      this.#set({ saving: false, sheet: 'save', saveMessage: answer.message });
      return;
    }
    this.#store.markSaved({ name: String(answer.value['name']), revision: String(answer.value['revision']) });
    this.#set({ saving: false, sheet: undefined, spoken: `Saved as ${String(answer.value['path'])}.` });
    void this.#loadRecipes();
  }

  #setExport(change: Partial<ExportState>): void {
    this.#set({ export: { ...this.#ui.export, ...change } });
  }

  async #showExport(format: ExportFormat): Promise<void> {
    this.#set({ sheet: 'export' });
    this.#setExport({ format, file: format === this.#ui.export.format ? this.#ui.export.file : undefined, code: undefined, problem: undefined, copied: false, status: { kind: 'idle' } });
    const read = await readCode(this.#host, this.#store.state.draft.root, format);
    if (this.#ui.export.format === format) this.#setExport(read);
  }

  async #copyCode(): Promise<void> {
    const { code } = this.#ui.export;
    if (code !== undefined) this.#setExport({ copied: await copyText(code) });
  }

  async #export(replace: boolean): Promise<void> {
    this.#setExport({ status: { kind: 'writing' } });
    await this.#store.flush();
    const { draft, draftId, sync } = this.#store.state;
    const { format } = this.#ui.export;
    const file = exportPath(this.#ui.export, draft.name).trim();
    this.#setExport({
      status: sync === 'offline'
        ? { kind: 'failed', message: 'The recipe server did not answer. Your work is still here; try again.' }
        : await writeExport(this.#host, draftId, format, file, replace),
    });
  }

  async #ask(): Promise<void> {
    const { request, askStatus: { kind } } = this.#ui;
    if (!request.trim() || kind === 'sending') return;
    this.#set({ askStatus: { kind: 'sending' } });
    await this.#store.flush();
    const { draftId, draft, selectedId, revision } = this.#store.state;
    const selected = selectedId ? findNode(draft.root, selectedId) : undefined;
    const about = { draftId, title: draft.title, selected: selected && { id: selected.id, label: partLabel(selected.component) } };
    const askStatus = await ask(this.#host, request, about, () => revision);
    this.#set({ askStatus, ...(askStatus.kind === 'failed' ? {} : { request: '' }) });
  }

  async #toggleSize(): Promise<void> {
    const mode = await this.#host.requestDisplayMode(this.#ui.expanded ? 'inline' : 'fullscreen').catch(() => undefined);
    if (mode) this.#set({ expanded: mode === 'fullscreen' });
  }

  #toggleTry(): void {
    const trying = !this.#ui.trying;
    this.#restoreTopLayer?.();
    this.#restoreTopLayer = trying ? undefined : suspendTopLayer();
    // Built again so each component picks up the other way of opening overlays.
    this.#canvas?.clear();
    this.#set({ trying, sheet: undefined });
  }

  // --- Input -------------------------------------------------------------

  #installInput(): void {
    const { signal } = this.#host;
    installDrag(this.#root, {
      signal,
      sourceFor: (event) => this.#dragSource(event),
      areaAt: (x, y) => this.#dropArea(x, y),
      onStart: (source, x, y) => {
        if (source.kind === 'existing') this.#store.select(source.id);
        this.#set({ drag: { source, x, y, target: undefined } });
      },
      onMove: (x, y, target) => { if (this.#ui.drag) this.#set({ drag: { ...this.#ui.drag, x, y, target } }); },
      onEnd: (source, target) => this.#drop(source, target),
    });
    this.#root.addEventListener('keydown', (event) => this.#onKey(event), { signal });
    const sized = new ResizeObserver(() => this.#onResize());
    sized.observe(this.#root);
    signal.addEventListener('abort', () => sized.disconnect(), { once: true });
  }

  #onResize(): void {
    const wide = this.#root.clientWidth >= WIDE;
    if (wide !== this.#ui.wide) this.#set({ wide, ...(wide && this.#ui.panel === 'settings' ? { panel: 'parts' } : {}) });
    this.#placeBoxes();
  }

  #dragSource(event: PointerEvent): DragSource | undefined {
    const target = event.target as Element;
    const part = target.closest<HTMLElement>('[data-part]')?.dataset['part'];
    if (part) return { kind: 'new', component: part, label: partLabel(part) };
    const overCanvas = target.closest('.canvas-hit') !== null;
    const id = target.closest<HTMLElement>('[data-move]')?.dataset['move'] ?? (overCanvas ? this.#canvas?.idAt(event.clientX, event.clientY) : undefined);
    const node = id && id !== 'root' ? findNode(this.#store.state.draft.root, id) : undefined;
    return node && { kind: 'existing', id: node.id, label: nodeTitle(node) };
  }

  #dropArea(x: number, y: number): DropArea | undefined {
    const dragged = (source: DragSource) => (source.kind === 'existing' ? source.id : undefined);
    for (const selector of ['.canvas', '.outline'] as const) {
      const scroller = this.#root.querySelector<HTMLElement>(selector);
      const box = scroller?.getBoundingClientRect();
      if (!scroller || !box || x < box.left || x > box.right || y < box.top || y > box.bottom) continue;
      return {
        scroller,
        zones: (source) => (selector === '.canvas'
          ? this.#canvas?.zones(dragged(source)) ?? []
          : outlineZones(scroller, this.#store.state.draft.root, dragged(source), this.#slotsOf)),
      };
    }
    return undefined;
  }

  #drop(source: DragSource, target: DropTarget | undefined): void {
    this.#set({ drag: undefined });
    if (!target) return;
    if (source.kind === 'new') this.#add(source.component, target);
    else this.#run(moveTo(this.#store.state.draft.root, source.id, target), `Moved ${source.label}.`, source.id);
  }

  #onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.#ui.sheet) return this.#set({ sheet: undefined });
    const target = event.target as Element;
    if (target.closest('input, textarea, select')) return;
    const command = event.metaKey || event.ctrlKey;
    if (command && this.#onCommandKey(event)) return event.preventDefault();
    if (command || !target.closest('.canvas, .outline')) return;
    if (this.#onPartKey(event)) event.preventDefault();
  }

  #onCommandKey(event: KeyboardEvent): boolean {
    const key = event.key.toLowerCase();
    const { selectedId } = this.#store.state;
    if (key === 'z') return event.shiftKey ? this.#store.redo() : this.#store.undo(), true;
    if (key === 'y') return this.#store.redo(), true;
    if (key === 'd' && selectedId) return this.#duplicate(selectedId), true;
    return false;
  }

  #onPartKey(event: KeyboardEvent): boolean {
    const { selectedId, draft } = this.#store.state;
    const step = ({ ArrowUp: -1, ArrowDown: 1 } as const)[event.key as 'ArrowUp' | 'ArrowDown'];
    if (step && event.altKey && selectedId) return this.#nudge(selectedId, step), true;
    if (step) return this.#step(step), true;
    if (!selectedId) return false;
    if (event.key === 'Delete' || event.key === 'Backspace') return this.#remove(selectedId), true;
    if (event.key === 'Escape') return this.#select(findParent(draft.root, selectedId)?.id), true;
    return false;
  }

  /** Walks the parts in reading order, and keeps the focus on the outline row when it started there. */
  #step(by: -1 | 1): void {
    const order = flattenComposition(this.#store.state.draft.root).map((node) => node.id);
    const at = order.indexOf(this.#store.state.selectedId ?? '');
    const next = order[Math.min(order.length - 1, Math.max(0, at + by))];
    this.#store.select(next);
    if (!document.activeElement?.closest('.outline')) return;
    requestAnimationFrame(() => this.#root.querySelector<HTMLElement>(`[data-outline="${next}"]`)?.focus());
  }

  // --- View --------------------------------------------------------------

  #paint(): void {
    render(this.#view(), this.#root);
    if (!this.#canvas) {
      const stage = this.#root.querySelector<HTMLElement>('.stage')!;
      this.#canvas = new CanvasView(stage, this.#entries);
      new ResizeObserver(() => this.#placeBoxes()).observe(stage);
    }
    this.#canvas.render(this.#store.state.draft.root);
    void this.#canvas.settled().then(() => this.#placeBoxes());
  }

  /** The outlines around the selected and hovered parts follow the real components, whatever size those take. */
  #placeBoxes(): void {
    const page = this.#root.querySelector<HTMLElement>('.canvas-page')?.getBoundingClientRect();
    if (!page) return;
    this.#placeBox('.selection', this.#store.state.selectedId, page);
    this.#placeBox('.hover', this.#hovered === this.#store.state.selectedId ? undefined : this.#hovered, page);
  }

  #placeBox(selector: string, id: string | undefined, page: DOMRect): void {
    const box = this.#root.querySelector<HTMLElement>(selector);
    if (!box) return;
    const rect = id ? this.#canvas?.rectOf(id) : undefined;
    box.hidden = !rect;
    if (!rect) return;
    Object.assign(box.style, {
      left: `${rect.left - page.left}px`, top: `${rect.top - page.top}px`, width: `${rect.right - rect.left}px`, height: `${rect.bottom - rect.top}px`,
    });
  }

  #view(): TemplateResult {
    const { wide, trying, drag, spoken } = this.#ui;
    return html`<div class="builder" ?data-wide=${wide} ?data-trying=${trying} ?data-dragging=${drag !== undefined}>
      ${this.#topBar()}
      <div class="bench">
        ${this.#leftPanel()}
        ${this.#center()}
        ${wide ? html`<aside class="settings-panel" aria-label="Settings" ?inert=${trying}>${this.#settings()}</aside>` : nothing}
      </div>
      ${this.#sheet()}
      ${this.#dragLayer()}
      <p class="visually-hidden" role="status">${spoken}</p>
    </div>`;
  }

  #topBar(): TemplateResult {
    const { draft, canUndo, canRedo } = this.#store.state;
    const { sheet, trying, expanded, saving } = this.#ui;
    const toggle = (name: Ui['sheet']) => this.#set({ sheet: sheet === name ? undefined : name, saveMessage: undefined });
    const canResize = this.#host.canShow(expanded ? 'inline' : 'fullscreen');
    return html`<header class="top-bar">
      <button class="recipe-title" type="button" aria-expanded=${sheet === 'open'} @click=${() => toggle('open')}><strong>${draft.title || 'Untitled recipe'}</strong>${icon('open')}</button>
      <span class="save-state">${this.#saveState()}</span>
      <span class="spring"></span>
      <button class="icon-button" type="button" aria-label="Undo" title="Undo" ?disabled=${!canUndo || trying} @click=${() => this.#store.undo()}>${icon('undo')}</button>
      <button class="icon-button" type="button" aria-label="Redo" title="Redo" ?disabled=${!canRedo || trying} @click=${() => this.#store.redo()}>${icon('redo')}</button>
      ${canResize ? html`<button class="icon-button" type="button" aria-label=${expanded ? 'Smaller' : 'Full screen'} title=${expanded ? 'Smaller' : 'Full screen'} @click=${() => this.#toggleSize()}>${icon(expanded ? 'collapse' : 'expand')}</button>` : nothing}
      <button class="button" type="button" aria-pressed=${trying} @click=${() => this.#toggleTry()}>${trying ? 'Keep editing' : 'Try it'}</button>
      <button class="button" type="button" aria-expanded=${sheet === 'export'} @click=${() => (sheet === 'export' ? toggle('export') : this.#showExport(this.#ui.export.format))}>Export</button>
      <button class="button primary" type="button" aria-expanded=${sheet === 'save'} ?disabled=${saving} @click=${() => (this.#canSaveAgain() ? this.#save() : toggle('save'))}>${saving && sheet !== 'save' ? 'Saving…' : 'Save recipe'}</button>
    </header>`;
  }

  /** A recipe that already has its file saves straight to it. */
  #canSaveAgain(): boolean {
    const { saved, issues } = this.#store.state;
    return saved !== undefined && this.#ui.sheet !== 'save' && !issues.some((issue) => issue.severity === 'error');
  }

  #saveState(): string {
    const { sync, saved, unsaved } = this.#store.state;
    if (sync === 'offline') return 'Can’t reach the recipe server. Your edits are kept here.';
    if (saved && !unsaved) return 'Saved';
    return unsaved ? 'Not saved yet' : '';
  }

  #leftPanel(): TemplateResult {
    const { panel, wide, trying } = this.#ui;
    const tab = (name: Panel, label: string) => html`<button type="button" role="tab" data-tab=${name} aria-selected=${panel === name} @click=${() => this.#set({ panel: name })}>${label}</button>`;
    return html`<aside class="left-panel" aria-label="Parts and outline" ?inert=${trying}>
      <div class="tabs" role="tablist">${tab('parts', 'Parts')}${tab('outline', 'Outline')}${wide ? nothing : tab('settings', 'Settings')}</div>
      <div class="panel-body parts" ?hidden=${panel !== 'parts'}>${this.#parts()}</div>
      ${panel === 'outline' ? html`<div class="panel-body">${this.#outline()}</div>` : nothing}
      ${panel === 'settings' && !wide ? html`<div class="panel-body">${this.#settings()}</div>` : nothing}
    </aside>`;
  }

  #outline(): TemplateResult {
    const { draft, selectedId, issues } = this.#store.state;
    return outlineView({ root: draft.root, selectedId, issues, select: (id) => this.#store.select(id) });
  }

  #parts(): TemplateResult {
    const { query, recipes } = this.#ui;
    const entries = [...this.#entries.values()];
    const inUse = new Set(flattenComposition(this.#store.state.draft.root).map((node) => node.component));
    const found = query.trim() ? searchParts(entries, query) : undefined;
    const suggested = suggestParts(entries, (recipes ?? []).map((recipe) => recipe.uses), inUse);
    return html`<label class="find">${icon('search')}<input type="search" placeholder="Find a part" aria-label="Find a part" .value=${query} @input=${(event: Event) => this.#set({ query: (event.target as HTMLInputElement).value })}></label>
      <div class="parts-scroll">
        ${found
          ? this.#partGroup(found.length === 1 ? '1 match' : `${found.length} matches`, found)
          : html`${suggested.length > 0 ? this.#partGroup('Goes well with this', suggested) : nothing}
            ${groupParts(entries, this.#groups).map(({ group, parts }) => this.#partGroup(group.label, parts))}`}
        ${found?.length === 0 ? html`<p class="quiet">Nothing matches. Try the job it should do, such as “approve” or “compare”.</p>` : nothing}
      </div>`;
  }

  #partGroup(label: string, parts: readonly PartEntry[]): TemplateResult {
    return html`<section class="part-group"><h3>${label}</h3><div class="part-tiles">
      ${parts.map((part) => html`<button class="part" type="button" data-part=${part.name} title=${part.description} @click=${() => this.#add(part.name)}>
        <span class="thumb" inert ${ref(this.#thumbnails.attach(part))}></span><span>${partLabel(part.name)}</span>
      </button>`)}
    </div></section>`;
  }

  #center(): TemplateResult {
    const { trying } = this.#ui;
    const { draft, selectedId } = this.#store.state;
    const selected = selectedId ? findNode(draft.root, selectedId) : undefined;
    const empty = !draft.root.children?.length && draft.root.component === 'Stack';
    return html`<section class="center" aria-label="Recipe">
      <div class="canvas" ?data-empty=${empty} tabindex=${trying ? -1 : 0} aria-label="Recipe canvas. Arrow keys move between parts." @scroll=${() => this.#placeBoxes()}>
        <div class="canvas-page">
          <div class="stage" ?inert=${!trying}></div>
          <div class="canvas-hit" ?hidden=${trying} @click=${(event: MouseEvent) => this.#select(this.#canvas?.idAt(event.clientX, event.clientY))}
            @pointermove=${(event: PointerEvent) => this.#hover(this.#canvas?.idAt(event.clientX, event.clientY))} @pointerleave=${() => this.#hover(undefined)}></div>
          <div class="hover" hidden></div>
          ${empty && !trying ? html`<p class="canvas-hint">Drag a part here, or ask for what you need below.<br><button class="link" type="button" @click=${() => this.#set({ sheet: 'open' })}>Start from a recipe</button></p>` : nothing}
          <div class="selection" hidden>${selected && selected.id !== 'root' ? html`<span class="name-tag" data-move=${selected.id}><i class="grip"></i>${partLabel(selected.component)}</span>` : nothing}</div>
        </div>
      </div>
      ${this.#notice()}
      ${this.#askBox()}
    </section>`;
  }

  #hover(id: string | undefined): void {
    if (id === this.#hovered) return;
    this.#hovered = id;
    this.#placeBoxes();
  }

  #notice(): TemplateResult | typeof nothing {
    const { notice } = this.#store.state;
    return notice ? html`<p class="notice" role="alert">${notice}<button class="icon-button" type="button" aria-label="Dismiss" @click=${() => this.#store.dismissNotice()}>${icon('close')}</button></p>` : nothing;
  }

  #askBox(): TemplateResult {
    const { request, askStatus, trying } = this.#ui;
    const { assistantChange } = this.#store.state;
    const hint = askHint(askStatus) ?? (assistantChange?.summary ? `Assistant: ${assistantChange.summary}` : undefined);
    const send = () => void this.#ask();
    return html`<div class="ask" ?hidden=${trying}>
      ${hint ? html`<p class="ask-hint" role="status">${hint}${askStatus.kind === 'idle' ? html`<button class="link" type="button" @click=${() => this.#store.undo()}>Undo</button>` : nothing}</p>` : nothing}
      <div class="ask-row"><input placeholder="Ask for a change" aria-label="Ask for a change" .value=${request} @keydown=${onEnter(send)} @input=${(event: Event) => this.#set({ request: (event.target as HTMLInputElement).value })}>
      <button class="send" type="button" aria-label="Send" ?disabled=${!request.trim() || askStatus.kind === 'sending'} @click=${send}>${icon('send')}</button></div>
    </div>`;
  }

  #fieldsFor(component: string): readonly Field[] {
    const known = this.#fields.get(component);
    if (known) return known;
    const entry = this.#entries.get(component);
    const fields = entry ? fieldsOf(entry.props).filter((field) => !HIDDEN_FIELDS.has(field.name)) : [];
    this.#fields.set(component, fields);
    return fields;
  }

  #settings(): TemplateResult {
    const { draft, selectedId, issues } = this.#store.state;
    const node = selectedId ? findNode(draft.root, selectedId) : undefined;
    if (!node) return this.#about();
    const own = issues.filter((issue) => issue.nodeId === node.id);
    const fields = this.#fieldsFor(node.component);
    // Only what this part already uses is open, so a part never starts as one long form.
    const main = fields.filter((field) => field.required || (node.props[field.name] !== undefined && node.props[field.name] !== false)).slice(0, OPEN_SETTINGS);
    const rest = fields.filter((field) => !main.includes(field));
    const list = (shown: readonly Field[]) => fieldList({ idPrefix: `set-${node.id}`, fields: shown, values: node.props, issues: own, change: (name, value) => this.#changeSetting(node, name, value) });
    return html`<header class="settings-head"><h2>${partLabel(node.component)}</h2>${node.id === 'root' ? nothing : this.#partActions(node.id)}</header>
      <div class="settings-scroll">
        ${this.#generalIssues(own)}
        ${list(main)}
        ${rest.length > 0 ? html`<details class="more-settings" ?open=${this.#ui.allSettings} @toggle=${(event: Event) => { this.#ui = { ...this.#ui, allSettings: (event.target as HTMLDetailsElement).open }; }}>
          <summary>${rest.length === 1 ? '1 more setting' : `${rest.length} more settings`}</summary>${list(rest)}</details>` : nothing}
      </div>`;
  }

  /** With no part selected, the settings are the recipe's own. */
  #about(): TemplateResult {
    const { draft, saved } = this.#store.state;
    return html`<header class="settings-head"><h2>About this recipe</h2></header>
      <div class="settings-scroll">${detailsFields('about', { draft, savedName: saved?.name, change: this.#changeDetails })}
        <p class="quiet">Select a part to change it.</p></div>`;
  }

  #changeDetails = (details: Omit<Extract<DraftOperation, { op: 'set-details' }>, 'op'>): void => {
    this.#store.edit([{ op: 'set-details', ...details }], { group: `details.${Object.keys(details)[0]}` });
  };

  #generalIssues(issues: readonly CompositionIssue[]): TemplateResult | typeof nothing {
    const general = issues.filter((issue) => !issue.path || issue.path === '<root>');
    return general.length > 0 ? html`${general.map((issue) => html`<p class="field-issue" role="alert">${icon('attention')}${issue.message}</p>`)}` : nothing;
  }

  #partActions(id: string): TemplateResult {
    const { root } = this.#store.state.draft;
    const action = (name: Parameters<typeof icon>[0], label: string, run: () => void, disabled = false) => html`<button class="icon-button" type="button" aria-label=${label} title=${label} ?disabled=${disabled} @click=${run}>${icon(name)}</button>`;
    return html`<span class="part-actions">
      ${action('up', 'Move up', () => this.#nudge(id, -1), !nudge(root, id, -1))}
      ${action('down', 'Move down', () => this.#nudge(id, 1), !nudge(root, id, 1))}
      ${action('duplicate', 'Duplicate', () => this.#duplicate(id))}
      ${action('remove', 'Remove', () => this.#remove(id))}
    </span>`;
  }

  #sheet(): TemplateResult | typeof nothing {
    const { sheet, recipes, saving, saveMessage, project } = this.#ui;
    const { draft, unsaved, saved, issues } = this.#store.state;
    const close = () => this.#set({ sheet: undefined });
    if (sheet === 'open') return openSheet({ recipes, unsaved, close, open: (name) => void this.#openRecipe(name) });
    if (sheet === 'export') {
      return exportSheet({
        state: this.#ui.export, recipeName: draft.name, project, empty: !draft.root.children?.length, close,
        pick: (format) => void this.#showExport(format),
        rename: (file) => this.#setExport({ file, status: { kind: 'idle' } }),
        copy: () => void this.#copyCode(),
        write: (replace) => void this.#export(replace),
      });
    }
    if (sheet !== 'save') return nothing;
    const errors = new Set(issues.filter((issue) => issue.severity === 'error').map((issue) => issue.nodeId)).size;
    return saveSheet({
      draft, savedName: saved?.name, errors, saving, message: saveMessage, close,
      change: this.#changeDetails,
      save: () => void this.#save(),
    });
  }

  #dragLayer(): TemplateResult | typeof nothing {
    const { drag } = this.#ui;
    if (!drag) return nothing;
    const origin = this.#root.getBoundingClientRect();
    const { target } = drag;
    const marker = target && {
      left: target.marker.left - origin.left, top: target.marker.top - origin.top,
      width: target.marker.right - target.marker.left, height: target.marker.bottom - target.marker.top,
    };
    return html`<div class="drag-layer">
      ${target && marker ? html`<div class="drop-marker" data-shape=${target.shape} style="left:${marker.left}px;top:${marker.top}px;width:${marker.width}px;height:${marker.height}px"></div>` : nothing}
      <div class="ghost" style="left:${drag.x - origin.left}px;top:${drag.y - origin.top}px"><i class="grip"></i>${drag.source.label}</div>
    </div>`;
  }
}
