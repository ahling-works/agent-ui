import { html, nothing, type TemplateResult } from 'lit';
import { toTokenOverrides, type FontFamilyPreference, type RadiusPreference } from '@ahling_dev/agent-ui-tokens';
import type { RecipeThemeBase } from '@ahling_dev/agent-ui-core/recipes';
import type { DraftOperation } from '../draft/operations.js';
import { ColorReader, contrastProblems, type ContrastProblem } from './contrast.js';
import type { DraftStore } from './draft-store.js';
import { icon } from './icons.js';
import { acceptsToken, keptAcrossThemes, presetInUse, searchTokens, tokenLabel, tokensOf, type Preset, type ThemeSource, type Token, type TokenValues } from './theme-tokens.js';

/** The recipe's look: a theme to start from, a few settings that change many tokens, and every token on its own. */

export type ThemePanelOptions = {
  readonly source: ThemeSource;
  readonly store: DraftStore;
  /** Where the recipe is drawn. Colours are read from there. */
  readonly stage: HTMLElement;
  readonly onChange: () => void;
};

type SetTheme = Omit<Extract<DraftOperation, { op: 'set-theme' }>, 'op'>;

const BASES: readonly { readonly base: RecipeThemeBase; readonly label: string }[] = [
  { base: 'light', label: 'Light' }, { base: 'dark', label: 'Dark' }, { base: 'truedark', label: 'Black' }, { base: 'system', label: 'Light or dark' },
];
const CORNERS: readonly { readonly radius: RadiusPreference; readonly label: string }[] = [
  { radius: 'none', label: 'Square' }, { radius: 'small', label: 'Small' }, { radius: 'default', label: 'Normal' }, { radius: 'large', label: 'Round' },
];
const FONTS: readonly { readonly font: FontFamilyPreference; readonly label: string }[] = [
  { font: 'system', label: 'Standard' }, { font: 'humanist', label: 'Humanist' }, { font: 'geometric', label: 'Geometric' }, { font: 'serif', label: 'Serif' }, { font: 'mono', label: 'Monospace' },
];
const CORNER_TOKENS = ['--aui-radius-sm', '--aui-radius-md', '--aui-radius-lg'] as const;
const FONT_TOKENS = ['--aui-font-sans', '--aui-font-display'] as const;

const typed = (event: Event) => (event.target as HTMLInputElement).value;
const cleared = (names: readonly string[]) => Object.fromEntries(names.map((name) => [name, null]));

export class ThemePanel {
  readonly #options: ThemePanelOptions;
  readonly #colors = new ColorReader();
  readonly #defaults: ReadonlyMap<string, string>;
  #problems: readonly ContrastProblem[] = [];
  #checkedFor: unknown;
  #query = '';
  #allOpen = false;
  #openGroup: string | undefined;
  /** The token whose typed value cannot be used yet. */
  #unusable: string | undefined;

  constructor(options: ThemePanelOptions) {
    this.#options = options;
    this.#defaults = new Map(options.source.groups.flatMap(({ tokens }) => tokens.map(({ name, value }) => [name, value])));
  }

  /** Measures again after the recipe is drawn in its new colours. */
  check(): void {
    const { theme } = this.#options.store.state.draft;
    if (theme === this.#checkedFor) return;
    this.#checkedFor = theme;
    this.#problems = theme ? contrastProblems(this.#options.stage, this.#colors) : [];
    this.#options.onChange();
  }

  view(): TemplateResult {
    const { theme } = this.#options.store.state.draft;
    return html`<header class="settings-head"><h2>Start from</h2>${theme ? html`<button class="link" type="button" @click=${() => this.#set({ replace: true })}>Reset</button>` : nothing}</header>
      <div class="settings-scroll">
        ${this.#themes()}
        ${this.#problems.map((problem) => this.#problem(problem))}
        ${this.#quick()}
        ${this.#all()}
      </div>`;
  }

  #set(change: SetTheme, group?: string): void {
    this.#options.store.edit([{ op: 'set-theme', ...change }], group ? { group: `theme.${group}` } : {});
  }

  // --- Themes -------------------------------------------------------------

  #themes(): TemplateResult {
    const { source, store } = this.#options;
    const { theme } = store.state.draft;
    const preset = presetInUse(theme, source.presets);
    const kept = keptAcrossThemes(theme, source.groups);
    const colours = Object.keys(tokensOf(theme)).length > Object.keys(kept).length;
    const plain = (base: RecipeThemeBase | undefined) => theme?.base === base && !colours;
    return html`<div class="theme-list" role="group" aria-label="Start from">
      ${this.#theme('Match app', undefined, plain(undefined), undefined, () => this.#set({ replace: true, tokens: { ...kept } }))}
      ${BASES.map(({ base, label }) => this.#theme(label, base, plain(base), undefined, () => this.#set({ replace: true, base, tokens: { ...kept } })))}
      ${source.presets.map((entry) => this.#theme(entry.name, entry.scheme, entry === preset, entry, () => this.#set({ replace: true, base: entry.scheme, tokens: { ...kept, ...entry.tokens } })))}
    </div>`;
  }

  /** Each swatch wears its own theme, so what is shown is what is applied. */
  #theme(label: string, base: RecipeThemeBase | undefined, chosen: boolean, preset: Preset | undefined, choose: () => void): TemplateResult {
    const style = Object.entries(preset?.tokens ?? {}).map(([name, value]) => `${name}:${value}`).join(';');
    return html`<button class="theme" type="button" aria-pressed=${chosen} @click=${choose}>
      <span class="theme-swatch" data-theme=${base ?? nothing} style=${style || nothing} aria-hidden="true"><b>Aa</b><i></i></span><span>${label}</span>
    </button>`;
  }

  #problem({ token, message, fix }: ContrastProblem): TemplateResult {
    return html`<p class="field-issue" role="status">${icon('attention')}<span>${message}</span><button class="link" type="button" @click=${() => this.#set({ tokens: { [token]: fix } })}>Fix</button></p>`;
  }

  // --- Settings that change many tokens -------------------------------------

  #quick(): TemplateResult {
    const tokens = tokensOf(this.#options.store.state.draft.theme);
    const corners = CORNERS.find(({ radius }) => this.#uses(tokens, toTokenOverrides({ radius }))) ?? CORNERS.find(({ radius }) => radius === 'default' && CORNER_TOKENS.every((name) => !(name in tokens)));
    const font = FONTS.find((entry) => (tokens['--aui-font-sans'] ?? this.#defaults.get('--aui-font-sans')) === toTokenOverrides({ fontFamily: entry.font })['--aui-font-sans']);
    return html`<div class="fields">
      <div class="field inline"><label for="theme-accent">Accent color</label>
        <input class="colour" type="color" id="theme-accent" .value=${this.#hex('--aui-color-primary')} @input=${(event: Event) => this.#set({ tokens: { ...toTokenOverrides({ accent: typed(event) }) } }, 'accent')}></div>
      ${this.#slider('Text size', '--aui-text-scale', 0.85, 1.4)}
      ${this.#slider('Spacing', '--aui-density', 0.7, 1.4)}
      <div class="field"><span class="field-head"><label id="theme-corners">Corners</label></span>
        <div class="segments" role="radiogroup" aria-labelledby="theme-corners">${CORNERS.map(({ radius, label }) => html`<label>
          <input type="radio" name="theme-corners" .checked=${corners?.radius === radius} @change=${() => this.#set({ tokens: { ...cleared(CORNER_TOKENS), ...toTokenOverrides({ radius }) } })}><span>${label}</span></label>`)}</div></div>
      <div class="field"><label for="theme-font">Font</label>
        <select class="input" id="theme-font" @change=${(event: Event) => this.#setFont(typed(event) as FontFamilyPreference)}>
          ${font ? nothing : html`<option value="" selected disabled>Custom</option>`}
          ${FONTS.map((entry) => html`<option value=${entry.font} .selected=${entry === font}>${entry.label}</option>`)}
        </select></div>
    </div>`;
  }

  #uses(tokens: TokenValues, wanted: Readonly<Record<string, string | undefined>>): boolean {
    const entries = Object.entries(wanted);
    return entries.length > 0 && entries.every(([name, value]) => tokens[name] === value);
  }

  #setFont(font: FontFamilyPreference): void {
    this.#set({ tokens: font === 'system' ? cleared(FONT_TOKENS) : { ...toTokenOverrides({ fontFamily: font }) } });
  }

  #slider(label: string, token: string, min: number, max: number): TemplateResult {
    const value = Number(tokensOf(this.#options.store.state.draft.theme)[token] ?? this.#defaults.get(token)) || 1;
    const change = (event: Event) => this.#set({ tokens: { [token]: Number(typed(event)) === 1 ? null : typed(event) } }, token);
    return html`<div class="field"><span class="field-head"><label for="theme${token}">${label}</label><output>${Math.round(value * 100)}%</output></span>
      <input class="slider" type="range" id="theme${token}" min=${min} max=${max} step="0.05" .value=${String(value)} @input=${change}></div>`;
  }

  // --- Every token ----------------------------------------------------------

  #all(): TemplateResult {
    const { groups } = this.#options.source;
    const count = groups.reduce((sum, group) => sum + group.tokens.length, 0);
    const toggle = (event: Event) => {
      this.#allOpen = (event.target as HTMLDetailsElement).open;
      this.#options.onChange();
    };
    return html`<details class="more-settings" ?open=${this.#allOpen} @toggle=${toggle}><summary>All ${count} tokens</summary>
      ${this.#allOpen ? this.#browse() : nothing}</details>`;
  }

  #browse(): TemplateResult {
    const { groups } = this.#options.source;
    const search = (event: Event) => {
      this.#query = typed(event);
      this.#options.onChange();
    };
    const found = this.#query.trim() ? searchTokens(groups, this.#query) : undefined;
    return html`<label class="find">${icon('search')}<input type="search" placeholder="Find a token" aria-label="Find a token" .value=${this.#query} @input=${search}></label>
      ${found ? html`<div class="fields">${found.map((token) => this.#token(token))}</div>${found.length === 0 ? html`<p class="quiet">No token has that name.</p>` : nothing}`
        : html`<div class="rows">${groups.map((group) => this.#group(group.title, group.tokens))}</div>`}`;
  }

  #group(title: string, tokens: readonly Token[]): TemplateResult {
    const own = tokensOf(this.#options.store.state.draft.theme);
    const changed = tokens.filter(({ name }) => name in own).length;
    const open = this.#openGroup === title;
    const toggle = (event: Event) => {
      if ((event.target as HTMLDetailsElement).open === open) return;
      this.#openGroup = open ? undefined : title;
      this.#options.onChange();
    };
    return html`<details class="row" ?open=${open} @toggle=${toggle}><summary><span>${title}</span>${changed > 0 ? html`<span class="quiet">${changed} changed</span>` : nothing}</summary>
      ${open ? html`<div class="fields">${tokens.map((token) => this.#token(token))}</div>` : nothing}</details>`;
  }

  #token(token: Token): TemplateResult {
    const { name, kind } = token;
    const own = tokensOf(this.#options.store.state.draft.theme)[name];
    const id = `token${name}`;
    const change = (event: Event) => {
      const value = typed(event).trim();
      this.#unusable = acceptsToken(token, value) ? undefined : name;
      if (this.#unusable) this.#options.onChange();
      else this.#set({ tokens: { [name]: value } }, name);
    };
    const reset = () => {
      this.#unusable = undefined;
      this.#set({ tokens: { [name]: null } });
    };
    // Leaving the field with nothing usable in it puts back what is in effect.
    const leave = (event: Event) => {
      if (this.#unusable !== name) return;
      this.#unusable = undefined;
      (event.target as HTMLInputElement).value = own ?? this.#current(name);
      this.#options.onChange();
    };
    return html`<div class="field">
      <span class="field-head"><label for=${id} title=${name}>${tokenLabel(name)}</label>${own === undefined ? nothing : html`<button class="link" type="button" aria-label="Reset ${tokenLabel(name)}" @click=${reset}>Reset</button>`}</span>
      <span class="token-value">${kind === 'color' ? html`<input class="colour" type="color" aria-label="Pick ${tokenLabel(name).toLowerCase()}" .value=${this.#hex(name)} @input=${change}>` : nothing}
        <input class="input code" id=${id} spellcheck="false" autocomplete="off" .value=${own ?? this.#current(name)} aria-invalid=${this.#unusable === name} @input=${change} @change=${leave}></span>
    </div>`;
  }

  #hex(name: string): string {
    return this.#colors.token(this.#options.stage, name)?.hex ?? '#000000';
  }

  #current(name: string): string {
    return getComputedStyle(this.#options.stage).getPropertyValue(name).trim() || (this.#defaults.get(name) ?? '');
  }
}
