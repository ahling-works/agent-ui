import { html, nothing, render, type TemplateResult } from 'lit';
import { flattenComposition, validateComposition, type CompositionCatalogEntry, type CompositionNode } from '@ahling_dev/agent-ui-core/recipes';
import type { DraftOperation } from '../draft/operations.js';
import { findNode, findParent } from '../draft/tree.js';
import type { WorkflowFilters } from '../draft/workflows.js';
import { askBox } from './ask-box.js';
import { ask, type AskStatus } from './ask.js';
import { suspendTopLayer } from './canvas-view.js';
import { duplicate, insertAt, moveTo, nudge, placeForNew, type Place } from './commands.js';
import { writableDetails, type DetailsEdit } from './details.js';
import { DragLayer } from './drag-layer.js';
import { installDrag, type DragSource, type DropArea } from './drag.js';
import { installDrawer } from './drawer.js';
import type { DropTarget } from './drop-target.js';
import { DraftStore, type BuilderState } from './draft-store.js';
import { elementSettings } from './element-settings.js';
import { fieldsOf, type Field } from './fields.js';
import { callHostTool, type BuilderHost } from './host.js';
import { Exporter } from './export-view.js';
import { icon } from './icons.js';
import { nodeTitle, outlineView, outlineZones } from './outline-view.js';
import { pageSettings, writablePage, type PageEdit } from './page-settings.js';
import { bottomBar, panelTabs, type Panel } from './panels.js';
import { openFields, partSettings, type PartAction } from './part-settings.js';
import { PartsPanel } from './parts-panel.js';
import { loadRecipes } from './recipe-list.js';
import { partLabel, starterProps, type PartEntry, type PartGroup } from './parts.js';
import { Sharer } from './share-view.js';
import { detailsFields, openSheet, saveSheet, type RecipeSummary } from './sheets.js';
import { shortcutFor, type Shortcut } from './shortcuts.js';
import { sizeFor, type Size } from './size.js';
import { Stage } from './stage.js';
import { ThemePanel } from './theme-panel.js';
import type { ThemeSource } from './theme-tokens.js';
import { topBar } from './top-bar.js';
import { fieldWriting, writeBar, type FieldWriting } from './write-view.js';
import { Writer, type Writable } from './writer.js';

export type BuilderEntry = PartEntry & CompositionCatalogEntry & { readonly props: Parameters<typeof fieldsOf>[0] };

export type BuilderOptions = {
  readonly host: BuilderHost;
  readonly entries: readonly BuilderEntry[];
  readonly groups: readonly PartGroup[];
  readonly themes: ThemeSource;
};

/** Where a drag began. One from the outline keeps the outline in view, because that is where it will end. */
type DragOrigin = 'parts' | 'outline' | 'canvas';

type Ui = {
  /** What the left panel shows. Without room for a second panel it also takes the settings. */
  readonly panel: Panel;
  readonly size: Size;
  /** Whether the panel is slid up over the recipe. Only the narrow layout has a drawer. */
  readonly drawer: boolean;
  readonly query: string;
  readonly workflowFilters: WorkflowFilters | undefined;
  readonly sheet: 'open' | 'save' | 'export' | 'share' | undefined;
  readonly trying: boolean;
  readonly expanded: boolean;
  readonly request: string;
  readonly askStatus: AskStatus;
  readonly recipes: readonly RecipeSummary[] | undefined;
  readonly saving: boolean;
  readonly saveMessage: string | undefined;
  /** The folder exported files go into, as the server names it. */
  readonly project: string | undefined;
  readonly dragging: DragOrigin | undefined;
  readonly spoken: string;
  readonly allSettings: boolean;
};

type Commands = Partial<Record<Shortcut, () => void>>;

const START: Ui = {
  panel: 'parts', size: 'narrow', drawer: false, query: '', workflowFilters: undefined, sheet: undefined, trying: false, expanded: false, request: '', askStatus: { kind: 'idle' }, recipes: undefined,
  saving: false, saveMessage: undefined, project: undefined, dragging: undefined, spoken: '', allSettings: false,
};

const REFRESH_MS = 1500;
const QUIET_REFRESH_MS = 5000;
const QUIET_AFTER_MS = 60_000;
const CONTEXT_DELAY_MS = 1200;
/** The setting every component shares. It is about the part, not its content, so it has its own place. */
const STATE_FIELD = 'state';
const PANELS: Readonly<Record<Size, readonly Panel[]>> = {
  narrow: ['parts', 'outline', 'settings', 'theme'],
  medium: ['parts', 'outline', 'settings', 'theme'],
  wide: ['parts', 'outline', 'theme'],
};

export class RecipeBuilder {
  readonly #host: BuilderHost;
  readonly #entries: ReadonlyMap<string, BuilderEntry>;
  readonly #root: HTMLElement;
  readonly #parts: PartsPanel;
  readonly #stage: Stage;
  readonly #dragLayer = new DragLayer();
  readonly #exporter: Exporter;
  readonly #sharer: Sharer;
  readonly #writer: Writer;
  readonly #theme: ThemePanel;
  readonly #fields = new Map<string, readonly Field[]>();
  readonly #store: DraftStore;
  #ui: Ui = START;
  #frame = 0;
  #restoreTopLayer: (() => void) | undefined;
  /** The part being dragged, and the place its neighbours are open for. */
  #dragged: string | undefined;
  #dropPlace: string | undefined;
  #lastActivity = Date.now();
  #contextTimer = 0;

  constructor(root: HTMLElement, { host, entries, groups, themes }: BuilderOptions) {
    this.#root = root;
    this.#host = host;
    this.#entries = new Map(entries.map((entry) => [entry.name, entry]));
    this.#stage = new Stage(root, this.#entries, themes.groups.flatMap((group) => group.tokens), host.signal);
    this.#parts = new PartsPanel({ entries, groups, signal: host.signal, add: (component) => this.#add(component), search: (query) => this.#set({ query }) });
    this.#store = new DraftStore({
      host,
      validate: (tree) => validateComposition(tree, entries),
      onChange: (state) => this.#onDraft(state),
    });
    this.#writer = new Writer({ host, store: this.#store, onChange: () => this.#schedule(), askInChat: (request) => this.#askInChat(request) });
    this.#exporter = new Exporter({ host, store: this.#store, onChange: () => this.#schedule() });
    this.#sharer = new Sharer({ host, store: this.#store, onChange: () => this.#schedule() });
    this.#theme = new ThemePanel({ source: themes, store: this.#store, stage: this.#stage.element, onChange: () => this.#schedule() });
    this.#restoreTopLayer = suspendTopLayer();
    this.#ui = { ...START, size: sizeFor(root.clientWidth) };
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

  #add(component: string, place?: Place): void {
    const entry = this.#entries.get(component);
    if (!entry) return;
    const { draft, selectedId } = this.#store.state;
    const before = new Set(flattenComposition(draft.root).map((node) => node.id));
    const operation = insertAt({ component, props: starterProps(entry) }, place ?? placeForNew(draft.root, selectedId, this.#stage.slotsOf));
    if (!this.#store.edit([operation])) return;
    this.#stage.revealSelected();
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

  /** Selecting in the canvas also shows the settings, wherever this layout keeps them. */
  #select(id: string | undefined): void {
    const { size, panel } = this.#ui;
    this.#stage.revealSelected();
    this.#store.select(id);
    if (size === 'narrow') {
      this.#set(id ? { panel: 'settings', drawer: true } : { drawer: false });
    } else if (id && size === 'medium' && panel !== 'outline') this.#set({ panel: 'settings' });
  }

  #showPanel(panel: Panel): void {
    const { size, drawer, panel: current } = this.#ui;
    if (panel !== 'parts' || drawer) this.#parts.release();
    if (panel === 'settings') this.#stage.revealSelected();
    this.#set({ panel, drawer: size === 'narrow' && !(drawer && panel === current) });
  }

  #closeDrawer(): void {
    this.#parts.release();
    this.#set({ drawer: false });
  }

  #changeSetting(node: CompositionNode, name: string, value: unknown): void {
    const operation: DraftOperation = value === undefined
      ? { op: 'set-props', id: node.id, unset: [name] }
      : { op: 'set-props', id: node.id, props: { [name]: value } };
    this.#store.edit([operation], { group: `${node.id}.${name}` });
  }

  // --- Server ------------------------------------------------------------

  async #loadRecipes(): Promise<void> {
    const list = await loadRecipes(this.#host, [...this.#entries.values()]);
    if (list) this.#set(list);
  }

  async #openRecipe(start: { recipe: string } | { workflow: string } | Record<string, never>): Promise<void> {
    await this.#store.flush();
    const answer = await callHostTool(this.#host, 'open_recipe_builder', start);
    if (answer.ok && this.open(answer.value)) {
      this.#parts.release();
      this.#set({ sheet: undefined, workflowFilters: undefined, panel: 'parts', drawer: false, spoken: 'Opened.' });
    }
    if (!answer.ok) this.#set({ spoken: answer.message });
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

  async #ask(): Promise<void> {
    const { request, askStatus: { kind } } = this.#ui;
    if (!request.trim() || kind === 'sending') return;
    const askStatus = await this.#askInChat(request);
    if (askStatus.kind !== 'failed') this.#set({ request: '' });
  }

  async #askInChat(request: string): Promise<AskStatus> {
    this.#set({ askStatus: { kind: 'sending' } });
    await this.#store.flush();
    const { draftId, draft, selectedId, revision } = this.#store.state;
    const selected = selectedId ? findNode(draft.root, selectedId) : undefined;
    const about = { draftId, title: draft.title, selected: selected && { id: selected.id, label: partLabel(selected.component) } };
    const askStatus = await ask(this.#host, request, about, () => revision);
    this.#set({ askStatus });
    return askStatus;
  }

  #share(): void {
    this.#set({ sheet: 'share' });
    void this.#sharer.review();
  }

  async #toggleSize(): Promise<void> {
    const mode = await this.#host.requestDisplayMode(this.#ui.expanded ? 'inline' : 'fullscreen').catch(() => undefined);
    if (mode) this.#set({ expanded: mode === 'fullscreen' });
  }

  #toggleTry(): void {
    const trying = !this.#ui.trying;
    this.#restoreTopLayer?.();
    this.#restoreTopLayer = trying ? undefined : suspendTopLayer();
    this.#stage.rebuild();
    this.#set({ trying, sheet: undefined, drawer: false });
  }

  // --- Input -------------------------------------------------------------

  #installInput(): void {
    const { signal } = this.#host;
    installDrag(this.#root, {
      signal,
      sourceFor: (event) => this.#dragSource(event),
      areaAt: (x, y) => this.#dropArea(x, y),
      onStart: (source, x, y) => this.#startDrag(source, x, y),
      onMove: (x, y, target) => {
        this.#dragLayer.move(x, y, target);
        this.#partFor(target);
      },
      onEnd: (source, target) => this.#endDrag(source, target),
    });
    installDrawer(this.#root, { signal, drawer: () => this.#root.querySelector<HTMLElement>('.left-panel'), close: () => this.#closeDrawer() });
    this.#root.addEventListener('keydown', (event) => this.#onKey(event), { signal });
    const sized = new ResizeObserver(() => this.#onResize());
    sized.observe(this.#root);
    signal.addEventListener('abort', () => sized.disconnect(), { once: true });
  }

  #onResize(): void {
    const size = sizeFor(this.#root.clientWidth);
    if (size === this.#ui.size) return this.#stage.placeBoxes();
    this.#set({ size, drawer: false, ...(size === 'wide' && this.#ui.panel === 'settings' ? { panel: 'parts' } : {}) });
  }

  #dragSource(event: PointerEvent): DragSource | undefined {
    const target = event.target as Element;
    const part = target.closest<HTMLElement>('[data-part]')?.dataset['part'];
    if (part) return { kind: 'new', component: part, label: partLabel(part) };
    const overCanvas = target.closest('.canvas-hit') !== null;
    const id = target.closest<HTMLElement>('[data-move]')?.dataset['move'] ?? (overCanvas ? this.#stage.idAt(event.clientX, event.clientY) : undefined);
    const node = id && id !== 'root' ? findNode(this.#store.state.draft.root, id) : undefined;
    return node && { kind: 'existing', id: node.id, label: nodeTitle(node) };
  }

  #dropArea(x: number, y: number): DropArea | undefined {
    const dragged = (source: DragSource) => (source.kind === 'existing' ? source.id : undefined);
    // The outline first: in the narrow layout it lies over the canvas.
    for (const selector of ['.outline', '.canvas'] as const) {
      const scroller = this.#root.querySelector<HTMLElement>(selector);
      const box = scroller?.getBoundingClientRect();
      if (!scroller || !box || x < box.left || x > box.right || y < box.top || y > box.bottom) continue;
      return {
        scroller,
        zones: (source) => (selector === '.canvas'
          ? this.#stage.zones(dragged(source))
          : outlineZones(scroller, this.#store.state.draft.root, dragged(source), this.#stage.slotsOf)),
      };
    }
    return undefined;
  }

  #startDrag(source: DragSource, x: number, y: number): void {
    const outline = this.#root.querySelector('.outline')?.getBoundingClientRect();
    const inOutline = outline !== undefined && y >= outline.top && x >= outline.left && x <= outline.right && y <= outline.bottom;
    if (source.kind === 'existing') {
      this.#dragged = source.id;
      this.#store.select(source.id);
      this.#stage.lift(source.id);
    }
    this.#stage.hover(undefined);
    this.#dragLayer.start(source.label, x, y);
    this.#set({ dragging: source.kind === 'new' ? 'parts' : inOutline ? 'outline' : 'canvas' });
  }

  /** Neighbours step aside once per place, not once per frame. */
  #partFor(target: DropTarget | undefined): void {
    const place = target && `${target.parentId}/${target.slot ?? ''}/${target.index}`;
    if (place === this.#dropPlace) return;
    this.#dropPlace = place;
    this.#stage.openFor(target, this.#dragged);
  }

  #endDrag(source: DragSource, target: DropTarget | undefined): void {
    const { dragging, drawer } = this.#ui;
    this.#dragLayer.end();
    this.#dragged = undefined;
    this.#dropPlace = undefined;
    if (target && source.kind === 'new') this.#add(source.component, target);
    else if (target && source.kind === 'existing') this.#run(moveTo(this.#store.state.draft.root, source.id, target), `Moved ${source.label}.`, source.id);
    this.#stage.lift(undefined);
    // After a drop on the recipe, the recipe is what there is to see.
    this.#set({ dragging: undefined, drawer: drawer && (dragging === 'outline' || !target) });
  }

  #onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.#ui.sheet) return this.#set({ sheet: undefined });
    if (event.key === 'Escape' && this.#ui.drawer) return this.#closeDrawer();
    const run = this.#commandFor(event);
    if (!run) return;
    event.preventDefault();
    run();
  }

  #commandFor(event: KeyboardEvent): (() => void) | undefined {
    const shortcut = shortcutFor(event);
    if (!shortcut) return undefined;
    const { selectedId } = this.#store.state;
    return { ...this.#recipeCommands(), ...(selectedId ? this.#partCommands(selectedId) : {}) }[shortcut];
  }

  #recipeCommands(): Commands {
    return {
      undo: () => this.#store.undo(),
      redo: () => this.#store.redo(),
      next: () => this.#step(1),
      previous: () => this.#step(-1),
    };
  }

  #partCommands(id: string): Commands {
    return {
      duplicate: () => this.#duplicate(id),
      'move-up': () => this.#nudge(id, -1),
      'move-down': () => this.#nudge(id, 1),
      remove: () => this.#remove(id),
      'select-parent': () => this.#select(findParent(this.#store.state.draft.root, id)?.id),
    };
  }

  /** Walks the parts in reading order, and keeps the focus on the outline row when it started there. */
  #step(by: -1 | 1): void {
    const order = flattenComposition(this.#store.state.draft.root).map((node) => node.id);
    const at = order.indexOf(this.#store.state.selectedId ?? '');
    const next = order[Math.min(order.length - 1, Math.max(0, at + by))];
    this.#stage.revealSelected();
    this.#store.select(next);
    if (!document.activeElement?.closest('.outline')) return;
    requestAnimationFrame(() => this.#root.querySelector<HTMLElement>(`[data-outline="${next}"]`)?.focus());
  }

  // --- View --------------------------------------------------------------

  #paint(): void {
    const { draft, selectedId } = this.#store.state;
    const { size, drawer, trying } = this.#ui;
    const { root, theme, page } = draft;
    this.#stage.draw({ root, theme, page, selectedId, trying, layout: `${size}${drawer}` }, () => render(this.#view(), this.#root));
    this.#theme.check();
  }

  #view(): TemplateResult {
    const { size, drawer, trying, dragging, spoken } = this.#ui;
    return html`<div class="builder" data-size=${size} ?data-drawer=${drawer} ?data-trying=${trying} data-dragging=${dragging ?? nothing}>
      ${this.#topBar()}
      ${this.#offline()}
      <div class="bench">
        ${this.#leftPanel()}
        ${this.#center()}
        ${size === 'wide' ? html`<aside class="settings-panel" aria-label="Settings" ?inert=${trying}><div class="panel-body">${this.#settings()}</div></aside>` : nothing}
      </div>
      ${size === 'narrow' ? this.#bottomBar() : nothing}
      ${this.#sheet()}
      ${this.#dragLayer.element}
      <p class="visually-hidden" role="status">${spoken}</p>
    </div>`;
  }

  #topBar(): TemplateResult {
    const { draft, canUndo, canRedo } = this.#store.state;
    const { size, sheet, trying, expanded, saving } = this.#ui;
    const toggle = (name: Ui['sheet']) => this.#set({ sheet: sheet === name ? undefined : name, saveMessage: undefined });
    return topBar({
      title: draft.title, saveState: this.#saveState(), narrow: size === 'narrow', sheet: sheet === 'share' ? 'export' : sheet, trying, saving, canUndo, canRedo,
      resize: this.#host.canShow(expanded ? 'inline' : 'fullscreen') ? { expanded, toggle: () => void this.#toggleSize() } : undefined,
      openRecipes: () => toggle('open'),
      undo: () => this.#store.undo(),
      redo: () => this.#store.redo(),
      toggleTry: () => this.#toggleTry(),
      showExport: () => {
        toggle('export');
        if (sheet !== 'export') this.#exporter.show();
      },
      save: () => (this.#canSaveAgain() ? void this.#save() : toggle('save')),
    });
  }

  #offline(): TemplateResult | typeof nothing {
    return this.#store.state.sync === 'offline'
      ? html`<p class="strip" role="status">Can’t reach the recipe server. Your edits are kept here.</p>`
      : nothing;
  }

  /** A recipe that already has its file saves straight to it. */
  #canSaveAgain(): boolean {
    const { saved, issues } = this.#store.state;
    return saved !== undefined && this.#ui.sheet !== 'save' && !issues.some((issue) => issue.severity === 'error');
  }

  #saveState(): string {
    const { saved, unsaved } = this.#store.state;
    if (saved && !unsaved) return 'Saved';
    return unsaved ? 'Not saved yet' : '';
  }

  #leftPanel(): TemplateResult {
    const { panel, size, drawer, trying } = this.#ui;
    const narrow = size === 'narrow';
    const shown = { parts: () => this.#partsView(), outline: () => html`<div class="panel-body">${this.#outline()}</div>`, settings: () => html`<div class="panel-body">${this.#settings()}</div>`, theme: () => html`<div class="panel-body">${this.#theme.view()}</div>` };
    return html`<aside class="left-panel" aria-label=${narrow ? 'Tools' : 'Parts and outline'} ?inert=${trying || (narrow && !drawer)}>
      ${narrow
        ? html`<button class="drawer-handle" type="button" aria-label="Close" @click=${() => this.#closeDrawer()}></button>`
        : panelTabs({ panels: PANELS[size], current: panel, pick: (next) => this.#showPanel(next) })}
      <div class="panel-keep" ?hidden=${panel !== 'parts'}>${shown.parts()}</div>
      ${panel === 'parts' ? nothing : shown[panel]()}
    </aside>`;
  }

  #bottomBar(): TemplateResult {
    const { panel, drawer, trying } = this.#ui;
    return bottomBar({ panels: PANELS.narrow, open: drawer ? panel : undefined, trying, toggle: (next) => this.#showPanel(next), toggleTry: () => this.#toggleTry() });
  }

  #partsView(): TemplateResult {
    const inUse = new Set(flattenComposition(this.#store.state.draft.root).map((node) => node.component));
    return this.#parts.view({ query: this.#ui.query, recipes: this.#ui.recipes?.map((recipe) => recipe.uses), inUse });
  }

  #outline(): TemplateResult {
    const { draft, selectedId, issues } = this.#store.state;
    return outlineView({ root: draft.root, selectedId, issues, select: (id) => { this.#stage.revealSelected(); this.#store.select(id); } });
  }

  #center(): TemplateResult {
    const { trying } = this.#ui;
    const { draft, draftId, selectedId } = this.#store.state;
    const opening = draftId === '';
    const selected = selectedId ? findNode(draft.root, selectedId) : undefined;
    const empty = !opening && !draft.root.children?.length && draft.root.component === 'Stack';
    return html`<section class="center" aria-label="Recipe">
      <div class="canvas" ?data-empty=${empty} tabindex=${trying ? -1 : 0} aria-label="Recipe canvas. Arrow keys move between parts." >
        <div class="canvas-page">
          ${this.#stage.element}
          <div class="canvas-hit" ?hidden=${trying} @click=${(event: MouseEvent) => this.#select(this.#stage.idAt(event.clientX, event.clientY))}
            @pointermove=${this.#hover} @pointerleave=${() => this.#stage.hover(undefined)}></div>
          <div class="hover" hidden></div>
          ${empty && !trying ? this.#emptyHint() : nothing}
          ${opening ? html`<div class="opening" role="status"><i></i><i></i><span>Opening the recipe…</span></div>` : nothing}
          <div class="selection" hidden>${selected && selected.id !== 'root' ? html`<span class="name-tag" data-move=${selected.id}><i class="grip"></i>${partLabel(selected.component)}</span>` : nothing}</div>
        </div>
      </div>
      ${this.#notice()}
      ${this.#askBox()}
    </section>`;
  }

  #emptyHint(): TemplateResult {
    const narrow = this.#ui.size === 'narrow';
    return html`<div class="canvas-hint"><p>${narrow ? 'Add a part, or ask for what you need below.' : 'Drag a part here, or ask for what you need below.'}</p>
      <span>${narrow ? html`<button class="button" type="button" @click=${() => this.#showPanel('parts')}>Add a part</button>` : nothing}
      <button class="button" type="button" @click=${() => this.#set({ sheet: 'open' })}>Start from a recipe</button></span></div>`;
  }

  #hover = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && !this.#ui.dragging) this.#stage.hover(this.#stage.idAt(event.clientX, event.clientY));
  };

  #notice(): TemplateResult | typeof nothing {
    const { notice } = this.#store.state;
    return notice ? html`<p class="notice" role="alert">${notice}<button class="icon-button" type="button" aria-label="Dismiss" @click=${() => this.#store.dismissNotice()}>${icon('close')}</button></p>` : nothing;
  }

  #askBox(): TemplateResult {
    const { request, askStatus, trying } = this.#ui;
    return askBox({
      request, status: askStatus, hidden: trying, change: this.#store.state.assistantChange?.summary,
      type: (text) => this.#set({ request: text }),
      send: () => void this.#ask(),
      undo: () => this.#store.undo(),
    });
  }

  #fieldsFor(component: string): readonly Field[] {
    const known = this.#fields.get(component);
    if (known) return known;
    const entry = this.#entries.get(component);
    const fields = entry ? fieldsOf(entry.props) : [];
    this.#fields.set(component, fields);
    return fields;
  }

  #settings(): TemplateResult {
    const { draft, selectedId, issues } = this.#store.state;
    const node = selectedId ? findNode(draft.root, selectedId) : undefined;
    if (!node) return this.#about();
    const all = this.#fieldsFor(node.component);
    const fields = all.filter((field) => field.name !== STATE_FIELD);
    return partSettings({
      node, fields, element: this.#elementSettings(node, all.find((field) => field.name === STATE_FIELD)), ...this.#writingFor(this.#writablePart(node, fields)), issues: issues.filter((issue) => issue.nodeId === node.id),
      actions: node.id === 'root' ? [] : this.#partActions(node.id),
      showAll: this.#ui.allSettings,
      // Remembered without a redraw: the browser has already opened it.
      toggleAll: (allSettings) => { this.#ui = { ...this.#ui, allSettings }; },
      change: (name, value) => this.#changeSetting(node, name, value),
    });
  }

  #elementSettings(node: CompositionNode, state: Field | undefined): ReturnType<typeof elementSettings> {
    const { root } = this.#store.state.draft;
    const parent = findParent(root, node.id);
    return elementSettings({
      node, state, slots: parent ? this.#stage.slotsOf(parent.id) : [],
      rename: (to) => this.#store.edit([{ op: 'rename', id: node.id, to }], { select: to }),
      place: (slot) => this.#run(parent && { op: 'move', id: node.id, parentId: parent.id, index: parent.children!.indexOf(node), slot }, 'Moved.'),
      change: (name, value) => this.#changeSetting(node, name, value),
    });
  }

  /** With no part selected, the settings are the recipe's own. */
  #about(): TemplateResult {
    const { draft, saved } = this.#store.state;
    return html`<header class="settings-head"><h2>About this recipe</h2></header>
      <div class="settings-scroll">${detailsFields('about', { draft, savedName: saved?.name, change: this.#changeDetails, ...this.#writingFor(this.#writableDetails) })}
        ${pageSettings({ page: draft.page, change: this.#changePage, ...this.#writingFor(this.#writablePage) })}
        <p class="quiet">Select a part to change it.</p></div>`;
  }

  readonly #writableDetails = writableDetails(() => ({ draft: this.#store.state.draft, savedName: this.#store.state.saved?.name }));

  readonly #writablePage = writablePage(() => this.#store.state.draft.page);

  #changePage = (edit: PageEdit): void => {
    this.#store.edit([{ op: 'set-page', ...edit }], { group: `page.${Object.keys(edit)[0]}` });
  };

  #writablePart(node: CompositionNode, fields: readonly Field[]): Writable {
    const { id, component } = node;
    const entry = this.#entries.get(component);
    const values = () => findNode(this.#store.state.draft.root, id)?.props;
    return {
      key: id,
      about: `its ${partLabel(component).toLowerCase()}`,
      purpose: entry?.description,
      fields: openFields(node, fields),
      values,
      // The component's own rules decide, in the company of its other settings.
      accepts: (name, value) => {
        const checked = entry?.props.safeParse({ ...values(), [name]: value });
        return checked !== undefined && (checked.success || !checked.error.issues.some((issue) => issue.path[0] === name));
      },
      toOperation: (props) => ({ op: 'set-props', id, props: { ...props } }),
    };
  }

  #writingFor(target: Writable): { readonly writing: FieldWriting; readonly writeBar: ReturnType<typeof writeBar> } {
    return { writing: fieldWriting(this.#writer, target), writeBar: writeBar(this.#writer, target, () => this.#store.undo()) };
  }

  #changeDetails = (details: DetailsEdit): void => {
    this.#store.edit([{ op: 'set-details', ...details }], { group: `details.${Object.keys(details)[0]}` });
  };

  #partActions(id: string): readonly PartAction[] {
    const { root } = this.#store.state.draft;
    return [
      { icon: 'up', label: 'Move up', run: () => this.#nudge(id, -1), disabled: !nudge(root, id, -1) },
      { icon: 'down', label: 'Move down', run: () => this.#nudge(id, 1), disabled: !nudge(root, id, 1) },
      { icon: 'duplicate', label: 'Duplicate', run: () => this.#duplicate(id) },
      { icon: 'remove', label: 'Remove', run: () => this.#remove(id) },
    ];
  }

  #sheet(): TemplateResult | typeof nothing {
    const { sheet, recipes, saving, saveMessage, project } = this.#ui;
    const { draft, unsaved, saved, issues } = this.#store.state;
    const close = () => this.#set({ sheet: undefined });
    if (sheet === 'open') return openSheet({
      recipes, unsaved, close, filters: this.#ui.workflowFilters,
      change: (workflowFilters) => this.#set({ workflowFilters }),
      start: (workflow) => void this.#openRecipe({ workflow }),
      open: (name) => void this.#openRecipe(name ? { recipe: name } : {}),
    });
    if (sheet === 'export') return this.#exporter.sheet(project, close, () => this.#share());
    if (sheet === 'share') return this.#sharer.sheet(close, () => this.#set({ sheet: 'save' }));
    if (sheet !== 'save') return nothing;
    const errors = new Set(issues.filter((issue) => issue.severity === 'error').map((issue) => issue.nodeId)).size;
    return saveSheet({
      draft, savedName: saved?.name, errors, saving, message: saveMessage, close,
      change: this.#changeDetails, ...this.#writingFor(this.#writableDetails),
      save: () => void this.#save(),
    });
  }
}
