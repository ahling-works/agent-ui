import { html, nothing, type TemplateResult } from 'lit';
import { guard } from 'lit/directives/guard.js';
import { ref } from 'lit/directives/ref.js';
import { groupParts, partLabel, searchParts, suggestParts, type PartEntry, type PartGroup } from './parts.js';
import { icon } from './icons.js';
import { Thumbnails } from './thumbnail.js';

/** Every part, drawn as itself, with the ones that suit this recipe first. */

export type PartsPanelOptions = {
  readonly entries: readonly PartEntry[];
  readonly groups: readonly PartGroup[];
  readonly signal: AbortSignal;
  readonly add: (component: string) => void;
  readonly search: (query: string) => void;
};

export type PartsPanelProps = {
  readonly query: string;
  /** The components each known recipe uses, or undefined until they are loaded. */
  readonly recipes: readonly (readonly string[])[] | undefined;
  readonly inUse: ReadonlySet<string>;
};

export class PartsPanel {
  readonly #options: PartsPanelOptions;
  readonly #thumbnails: Thumbnails;
  readonly #grouped: ReturnType<typeof groupParts>;
  #suggested: readonly PartEntry[] = [];
  #suggestedFor = '';
  #held = false;

  constructor(options: PartsPanelOptions) {
    this.#options = options;
    this.#thumbnails = new Thumbnails(options.signal);
    this.#grouped = groupParts(options.entries, options.groups);
  }

  /** Suggestions may change again. Call when the panel is put away or another recipe opens. */
  release(): void {
    this.#held = false;
  }

  view({ query, recipes, inUse }: PartsPanelProps): TemplateResult {
    this.#suggest(recipes ?? [], inUse);
    // The catalog is large, and most redraws have nothing to do with it.
    return html`<div class="panel-body parts" @pointerenter=${() => { this.#held = true; }} @pointerleave=${this.#leave}>
      ${guard([query, this.#suggested], () => this.#content(query))}
    </div>`;
  }

  #leave = (event: PointerEvent): void => {
    // A finger leaves after every tap, so there it stays held until the panel closes.
    if (event.pointerType === 'mouse') this.#held = false;
  };

  /** New suggestions wait while someone is choosing, so the tiles never move under the pointer. */
  #suggest(recipes: readonly (readonly string[])[], inUse: ReadonlySet<string>): void {
    const wanted = `${recipes.length}:${[...inUse].sort().join()}`;
    if (wanted === this.#suggestedFor || (this.#held && this.#suggested.length > 0)) return;
    this.#suggestedFor = wanted;
    this.#suggested = suggestParts(this.#options.entries, recipes, inUse);
  }

  #content(query: string): TemplateResult {
    const { entries, search } = this.#options;
    const found = query.trim() ? searchParts(entries, query) : undefined;
    return html`<label class="find">${icon('search')}<input type="search" placeholder="Find a part" aria-label="Find a part" .value=${query} @input=${(event: Event) => search((event.target as HTMLInputElement).value)}></label>
      <div class="parts-scroll">${found ? this.#found(found) : this.#all()}</div>`;
  }

  #found(found: readonly PartEntry[]): TemplateResult {
    if (found.length === 0) return html`<p class="quiet">Nothing matches. Try the job it should do, such as “approve” or “compare”.</p>`;
    return this.#group(found.length === 1 ? '1 match' : `${found.length} matches`, found);
  }

  #all(): TemplateResult {
    return html`${this.#suggested.length > 0 ? this.#group('Goes well with this', this.#suggested) : nothing}
      ${this.#grouped.map(({ group, parts }) => this.#group(group.label, parts))}`;
  }

  #group(label: string, parts: readonly PartEntry[]): TemplateResult {
    return html`<section class="part-group"><h3>${label}</h3><div class="part-tiles">
      ${parts.map((part) => html`<button class="part" type="button" data-part=${part.name} title=${part.description} @click=${() => this.#options.add(part.name)}>
        <span class="thumb" inert ${ref(this.#thumbnails.attach(part))}></span><span class="part-name">${partLabel(part.name)}</span>
      </button>`)}
    </div></section>`;
  }
}
