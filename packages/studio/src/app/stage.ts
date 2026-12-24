import type { CompositionNode, RecipePage, RecipeTheme } from '@ahling_dev/agent-ui-core/recipes';
import { CanvasView, type CanvasEntry } from './canvas-view.js';
import type { DropTarget, DropZone, Rect } from './drop-target.js';
import { Glide, Parting, structureOf } from './motion.js';
import { reveal } from './reveal.js';
import { tokensOf, withDerived, type Token } from './theme-tokens.js';

/** The canvas in motion: draws the recipe, moves parts to their new places and keeps the outlines on them. */

export type StageState = {
  readonly root: CompositionNode;
  readonly theme: RecipeTheme | undefined;
  readonly page: RecipePage | undefined;
  readonly selectedId: string | undefined;
  readonly trying: boolean;
  /** Changes whenever the space around the recipe does, so the recipe glides then too. */
  readonly layout: string;
};

export class Stage {
  /** Holds the recipe. The builder's template decides where it goes. */
  readonly element = document.createElement('div');
  readonly #builder: HTMLElement;
  readonly #tokens: readonly Token[];
  readonly #canvas: CanvasView;
  readonly #glide: Glide;
  readonly #parting = new Parting();
  #theme: RecipeTheme | undefined;
  #structure = '';
  #selectedId: string | undefined;
  #hovered: string | undefined;
  #dragged: HTMLElement | undefined;
  #revealNext = false;

  constructor(builder: HTMLElement, entries: ReadonlyMap<string, CanvasEntry>, tokens: readonly Token[], signal: AbortSignal) {
    this.#builder = builder;
    this.#tokens = tokens;
    this.element.className = 'stage';
    this.#canvas = new CanvasView(this.element, entries);
    this.#glide = new Glide(this.#canvas, () => this.placeBoxes());
    const sized = new ResizeObserver(() => this.placeBoxes());
    sized.observe(this.element);
    signal.addEventListener('abort', () => { sized.disconnect(); this.#glide.stop(); }, { once: true });
  }

  /** Runs `paint` between measuring the old layout and the new one. */
  draw({ root, theme, page, selectedId, trying, layout }: StageState, paint: () => void): void {
    const structure = `${layout}|${structureOf(root)}`;
    const previous = this.#canvas.root;
    const before = previous && structure !== this.#structure ? this.#glide.capture(previous) : undefined;
    if (before) this.#parting.reset();
    this.#structure = structure;
    this.#selectedId = selectedId;
    this.element.inert = !trying;
    this.element.lang = page?.language ?? '';
    this.element.dir = page?.direction ?? '';
    this.#dress(theme);
    paint();
    this.#makeRoom();
    if (root !== previous) this.#canvas.render(root);
    void this.#canvas.settled().then(() => this.#settle(root, before));
  }

  /** Puts the recipe in its own colours and sizes. The builder around it keeps the app's. */
  #dress(theme: RecipeTheme | undefined): void {
    if (theme === this.#theme) return;
    this.#theme = theme;
    const { element } = this;
    element.removeAttribute('style');
    element.toggleAttribute('data-dressed', theme !== undefined);
    if (theme?.base) element.dataset['theme'] = theme.base;
    else delete element.dataset['theme'];
    // A built-in theme declares every token again right here. Without one, the app's are declared further out.
    const tokens = theme?.base ? tokensOf(theme) : withDerived(tokensOf(theme), this.#tokens);
    for (const [name, value] of Object.entries(tokens)) element.style.setProperty(name, value);
  }

  slotsOf = (id: string): readonly string[] => this.#canvas.slotsOf(id);

  idAt(x: number, y: number): string | undefined {
    return this.#canvas.idAt(x, y);
  }

  zones(draggedId: string | undefined): readonly DropZone[] {
    this.#parting.reset();
    return this.#canvas.zones(draggedId);
  }

  /** Marks the part being dragged, or clears the mark. */
  lift(id: string | undefined): void {
    this.#dragged?.removeAttribute('data-lifted');
    this.#dragged = id === undefined ? undefined : this.#canvas.elementOf(id);
    this.#dragged?.setAttribute('data-lifted', '');
    if (id === undefined) this.#parting.close();
  }

  openFor(target: DropTarget | undefined, draggedId: string | undefined): void {
    if (target) this.#parting.show(this.#canvas.openingAt(target, draggedId));
    else this.#parting.close();
  }

  hover(id: string | undefined): void {
    if (id === this.#hovered) return;
    this.#hovered = id;
    this.placeBoxes();
  }

  /** Brings the selected part into view at the next draw. */
  revealSelected(): void {
    this.#revealNext = true;
  }

  /** Builds every component again, so each picks up how overlays open now. */
  rebuild(): void {
    this.#canvas.clear();
  }

  /** The outlines around the selected and hovered parts follow the real components, whatever size those take. */
  placeBoxes(): void {
    const page = this.#find('.canvas-page')?.getBoundingClientRect();
    if (!page) return;
    this.#placeBox('.selection', this.#selectedId, page);
    this.#placeBox('.hover', this.#hovered === this.#selectedId ? undefined : this.#hovered, page);
  }

  #find(selector: string): HTMLElement | null {
    return this.#builder.querySelector<HTMLElement>(selector);
  }

  #placeBox(selector: string, id: string | undefined, page: DOMRect): void {
    const box = this.#find(selector);
    if (!box) return;
    const rect = id ? this.#canvas.rectOf(id) : undefined;
    box.hidden = !rect;
    if (!rect) return;
    Object.assign(box.style, {
      left: `${rect.left - page.left}px`, top: `${rect.top - page.top}px`, width: `${rect.right - rect.left}px`, height: `${rect.bottom - rect.top}px`,
    });
  }

  /** How much of the canvas an open drawer covers. Measured by offset, because the drawer may still be sliding. */
  #covered(): number {
    const drawer = this.#find('[data-drawer] .left-panel');
    const bench = this.#find('.bench');
    const canvas = this.#find('.canvas');
    if (!drawer || !bench || !canvas) return 0;
    return Math.max(0, canvas.getBoundingClientRect().bottom - bench.getBoundingClientRect().top - drawer.offsetTop);
  }

  #makeRoom(): void {
    this.#find('.canvas')?.style.setProperty('--covered', `${this.#covered()}px`);
  }

  #settle(root: CompositionNode, before: ReadonlyMap<string, Rect> | undefined): void {
    if (root !== this.#canvas.root) return;
    if (before) this.#glide.stop();
    if (this.#revealNext) this.#reveal();
    if (before) this.#glide.play(root, before);
    this.placeBoxes();
  }

  #reveal(): void {
    this.#revealNext = false;
    const canvas = this.#find('.canvas');
    const rect = this.#selectedId ? this.#canvas.rectOf(this.#selectedId) : undefined;
    if (canvas && rect) reveal(canvas, rect, this.#covered());
  }
}
