/**
 * Everything the generated pages do in the browser.
 *
 * The pages are static HTML: their prose, props tables, event tables and
 * token tables are all already rendered by `docs-site/build.mts` and are
 * readable with scripting off. This module adds the four things that have to
 * be live, and nothing else:
 *
 * 1. The EXAMPLES. Every `<div class="example">` is mounted with the real
 *    built components, through each catalog entry's own `render()`, exactly
 *    as `tools/visual/page.ts` mounts them for the visual gate -- state
 *    applied last, one `aui-surface-shell` wrapper around every entry but
 *    SurfaceShell itself, and `updateComplete` awaited before anything reads
 *    the result. A docs example that mounted components a different way
 *    would be documenting a rendering path nothing else uses.
 *
 * 2. The THEME and PALETTE switchers. `[data-theme]` on the document element
 *    and `[data-palette]` on an example's preview box are real library
 *    features -- both are plain attributes the token stylesheet keys off --
 *    so the docs demonstrate them by using them rather than describing them.
 *
 * 3. The RESOLVED token values. Half the token set is `color-mix()`,
 *    `light-dark()` or `calc()`: only a real engine knows what they come out
 *    as, and the answer changes with the theme. The tables print the declared
 *    default from `TOKEN_DEFAULTS` statically and fill the resolved column
 *    from `getComputedStyle` here.
 *
 * 4. Navigation affordances -- search, scroll-spy, the Preview/Code toggle.
 */

import { html, render, ReactiveElement } from 'lit';
import { renderHtmlSnippet } from '../lib/html-snippet.mts';
import { initPalette } from './palette.ts';
import { controlField, finiteJsonNumber } from './prop-fields.ts';
import { mountRecipe } from './recipe-preview.ts';
import { initSearch } from './catalog-filter.ts';
import { initShowcase, wireShowcaseLauncher } from './showcase.ts';
import { initConversation, initialConversation, type ResolveComponent, type Target } from './conversation.ts';
import { characterId, sceneFor, type CharacterId } from '../lib/conversation-scenes.mts';
import { wireShowcaseControls, wireSceneActions } from './showcase-controls.ts';
import { esc } from '../lib/html.mts';
import { type CatalogEntry, checkValue, getCatalog } from '../../packages/core/dist/index.js';
import type { Button } from '../../packages/core/dist/components/button/button.js';
import type { SplitShell } from '../../packages/core/dist/components/split-shell/split-shell.js';
import { toTokenOverrides } from '../../packages/tokens/dist/index.js';
import type { UserPreferences } from '../../packages/tokens/src/personalization.js';
import { initThemeEditor } from './theme-editor.ts';
import { bindReviewQueue } from '../../examples/first-component/review-queue.mjs';

declare const AUI_DOCS_CONVERSATION: boolean;

const THEMES = ['system', 'light', 'dark', 'truedark'];
const STAGE_THEMES = ['light', 'dark', 'truedark'];
const THEME_KEY = 'aui-docs-theme';

/* ------------------------------------------------------------------ *
 * Small helpers
 * ------------------------------------------------------------------ */

const all = <T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document) => [...root.querySelectorAll<T>(selector)];

/**
 * localStorage, but never fatal.
 *
 * These pages are meant to open straight off disk as well as off a server,
 * and a `file://` document has an opaque origin where reading storage throws
 * a SecurityError in some browsers. A theme preference is not worth taking
 * the page down for.
 */
const store = {
  get(key) {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      globalThis.localStorage?.setItem(key, value);
    } catch {
      /* opaque origin -- the choice just does not persist */
    }
  },
};

/* ------------------------------------------------------------------ *
 * Theme
 * ------------------------------------------------------------------ */

/**
 * root.css now redeclares the light token set under `[data-theme='system']`
 * inside `@media (prefers-color-scheme: light)` (backlog U-162), so a fresh
 * stylesheet resolves "system" correctly on its own — no script needed.
 *
 * This page still resolves it itself, for stylesheets published before that
 * fix landed (older `@ahling_dev/agent-ui-tokens` versions a consumer may still
 * be pinned to) and because this docs site's own theme switch wants an
 * explicit "system" | "light" | "dark" | "truedark" value to reflect in its
 * UI and in storage — the CSS-only fix has no JS-observable state to read
 * back. The choice stays "system" for the switch and storage; the attribute
 * carries what the OS currently asks for, and an OS change re-resolves it
 * live, same as before.
 */
const systemQuery = globalThis.matchMedia ? matchMedia('(prefers-color-scheme: light)') : null;

export function resolveTheme(theme) {
  if (theme !== 'system') return theme;
  return systemQuery?.matches ? 'light' : 'dark';
}

let chosenTheme = 'system';
let themeEditor: ReturnType<typeof initThemeEditor>;

/**
 * The theme BUTTONS, and nothing else.
 *
 * `applyTheme` records the current choice on `<html>` as `data-theme-choice`,
 * which is the same attribute the toggle buttons are marked up with
 * (`lib/layout.mts`). A bare `[data-theme-choice]` selector therefore matched
 * `document.documentElement` too, and the loop below stamped `aria-pressed`
 * onto `<html>` — an attribute allowed only on the `role=button` family, so
 * every page on the site carried an `aria-allowed-attr` violation (WCAG 4.1.2)
 * in every theme. The state lives on `<html>`; the control lives on a
 * `<button>`; this selector is the split between them.
 */
const themeButtons = () => all('button[data-theme-choice]');

function applyTheme(theme) {
  chosenTheme = theme;
  const resolved = themeEditor?.appearance ?? resolveTheme(theme);
  document.documentElement.setAttribute('data-theme', resolved);
  document.documentElement.dataset.themeChoice = theme;
  for (const button of themeButtons()) {
    button.setAttribute('aria-pressed', String(button.dataset.themeChoice === theme));
  }
  for (const select of document.querySelectorAll<HTMLSelectElement>('[data-theme-select]')) select.value = theme;
  themeEditor?.apply();
  // Resolved token readouts are theme-dependent by definition.
  refreshResolvedTokens();
  document.dispatchEvent(new CustomEvent('aui-theme-change', { detail: { theme, resolved } }));
}

systemQuery?.addEventListener?.('change', () => {
  if (chosenTheme === 'system') applyTheme('system');
  for (const node of all('[data-example][data-stage-deck]')) applyStageSettings(node, node.querySelector('[data-example-stage]'));
});

function initTheme() {
  const key = document.body.hasAttribute('data-component-showcase') ? 'aui-showcase-theme' : THEME_KEY;
  const stored = store.get(key);
  const initial = THEMES.includes(stored) ? stored : document.documentElement.getAttribute('data-theme') || 'system';
  themeEditor = initThemeEditor({ refresh: () => applyTheme(chosenTheme), read: store.get, save: store.set });
  applyTheme(initial);

  const chooseBuiltIn = (theme: string) => {
    themeEditor?.clearPreset();
    store.set(key, theme);
    applyTheme(theme);
  };

  for (const button of themeButtons()) {
    button.addEventListener('click', () => {
      const theme = button.dataset.themeChoice;
      chooseBuiltIn(theme);
    });
  }
  for (const select of document.querySelectorAll<HTMLSelectElement>('[data-theme-select]')) {
    select.addEventListener('change', () => {
      chooseBuiltIn(select.value);
    });
  }
}

/* ------------------------------------------------------------------ *
 * Live examples
 * ------------------------------------------------------------------ */

function catalogByName() {
  const map = new Map();
  for (const entry of getCatalog()) map.set(entry.name, entry);
  return map;
}

/**
 * Mounts one example.
 *
 * The mounting rules are `tools/visual/page.ts`'s, not new ones:
 *
 * - `state` is applied LAST, over whatever the preview payload carried, so
 *   the state a page says it is showing is the state that renders.
 * - Every entry except SurfaceShell is wrapped in a `aui-surface-shell`,
 *   because SurfaceShell's own contract forbids nesting one Surface inside
 *   another and every other component is designed to sit inside one.
 * - `updateComplete` is awaited on both elements. Lit populates a shadow
 *   root on the first update, which it schedules as a microtask; without the
 *   await, anything that reads the result immediately sees an empty root.
 */
/**
 * A composed surface: several catalog entries inside ONE `aui-surface-shell`.
 *
 * `mountExample` gives every entry its own shell, which is right for a
 * specimen and wrong for a scene. An agent surface is not one component; it is
 * a transcript with a tool call inside it and an approval waiting at the
 * bottom, all sharing one shell's theme, display mode and brand strength. The
 * landing hero is that scene, and it renders through the same `entry.render()`
 * every other example on the site uses -- there is no second copy of any
 * component here, and no hand-written markup standing in for one.
 *
 * Props come from `data-compose-props`, which the generator fills from each
 * entry's own catalog `previewProps`. A name the catalog does not have is
 * reported in place rather than silently skipped, because a hero that quietly
 * renders two of three components looks exactly like a hero that rendered
 * three.
 */
async function mountComposed(node, entries) {
  const stage = node.querySelector('[data-example-stage]');
  if (!stage) return;
  const names = (node.dataset.compose ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
  const payload = readJson(node, 'script[data-compose-props]') ?? {};

  stage.replaceChildren();
  const shell = document.createElement('aui-surface-shell');
  shell.setAttribute('display-mode', node.dataset.displayMode || 'inline');
  shell.setAttribute('brand-strength', node.dataset.brandStrength || 'inherit-host');
  shell.setAttribute('state', 'ready');
  // One slotted wrapper, not N: the shell lays its slotted children out its own
  // way, and a scene needs the cells to relate to each other. Everything the
  // scene arranges therefore goes inside a single projected element.
  const grid = document.createElement('div');
  grid.className = 'composed-grid';
  grid.dataset.composedCount = String(names.length);
  shell.append(grid);
  stage.append(shell);

  for (const name of names) {
    const entry = entries.get(name);
    const cell = document.createElement('div');
    cell.className = 'composed-cell';
    cell.dataset.composedEntry = name;
    grid.append(cell);

    if (!entry) {
      cell.textContent = `No registered component named "${name}".`;
      continue;
    }

    render(
      entry.render({
        props: { ...(payload[name] ?? {}), state: node.dataset.state || 'ready' },
        children: (slotId) => slotDemo(entry, slotId),
        dispatch: () => undefined,
      }),
      cell,
    );

    const mounted = cell.lastElementChild;
    if (!mounted) continue;
    if (mounted instanceof ReactiveElement) await mounted.updateComplete;
    fillUnassignedSlots(mounted, entry);
    if (mounted instanceof ReactiveElement) await mounted.updateComplete;
    // After the render, so the cleanup reads the slots this state actually has.
    dropOrphanedSlotDemos(mounted);
    // Each entry appears once in the scene, so each keeps its own accessible
    // name; the suffix machinery is for a page that mounts one entry ten times.
    labelRepeatedLandmarks(mounted, node.dataset.mountLabel);
    keepOffTopLayer(mounted, node, cell);
  }

  if (shell instanceof ReactiveElement) await shell.updateComplete;
}

async function mountExample(node, entries) {
  if (node.dataset.recipe) return mountRecipe(node, (mounted, stage, previousFocus) => keepOffTopLayer(mounted, node, stage, previousFocus));
  if (node.dataset.compose) return mountComposed(node, entries);
  const entry = entries.get(node.dataset.entry);
  const stage = node.querySelector('[data-example-stage]');
  if (!entry || !stage) {
    if (stage) stage.textContent = `No registered component named "${node.dataset.entry}".`;
    return;
  }

  const values = node._props ?? readJson(node, 'script[data-example-props]') ?? {};
  const props = { ...values, state: node.dataset.state || values.state || 'ready' };
  applyStageSettings(node, stage);
  const settings = node._stage ?? {};
  stage.classList.remove('stage-contains-layer');
  stage.style.removeProperty('min-block-size');
  node.querySelector('[data-stage-note="top-layer"]')?.remove();
  stage.replaceChildren();
  if (settings.compare || settings.gallery) {
    await mountComparison({ entry, node, stage, props, compareThemes: Boolean(settings.compare) });
  } else {
    await mountOne(entry, props, stage, node, undefined);
  }
  node.dataset.mounted = 'true';
}

function mountComparison({ entry, node, stage, props, compareThemes }) {
  const grid = document.createElement('div');
  grid.className = compareThemes ? 'stage-grid stage-grid-themes' : 'stage-grid stage-grid-states';
  stage.append(grid);
  const values = compareThemes ? STAGE_THEMES : ['loading', 'streaming', 'empty', 'error', 'offline', 'ready'];
  return Promise.all(values.map((value) => {
    const card = document.createElement('section');
    card.className = 'stage-cell';
    if (compareThemes) card.setAttribute('data-theme', value);
    const caption = document.createElement('h3');
    const label = `${compareThemes ? 'data-theme' : 'state'}="${value}"`;
    caption.textContent = label;
    const body = document.createElement('div');
    body.className = 'stage-cell-body';
    card.append(caption, body);
    grid.append(card);
    return mountOne(entry, compareThemes ? props : { ...props, state: value }, body, node, label);
  }));
}

/* ------------------------------------------------------------------ *
 * Projected children
 * ------------------------------------------------------------------ */

/**
 * What a host would project, per named slot.
 *
 * Every entry used to receive one fixed string -- `Sample surface content` --
 * for every slot it asked for, which had two consequences on the docs:
 *
 * 1. A component with only NAMED slots got nothing at all. ApprovalCard
 *    renders `<slot name="evidence">` and `<slot name="actions">` and no
 *    default slot, so a span carrying no `slot` attribute matched neither and
 *    vanished. The page documented an approval surface with no approve
 *    control anywhere on it.
 * 2. Where it did land, it stood in for exactly the thing a reader came to
 *    see -- the real, host-owned controls.
 *
 * These are deliberately real light-DOM controls, because that IS the
 * documented pattern. `docs/components/consent-boundary.md`: a consent control
 * inside a shadow root disappears with the custom element, so for any product
 * safety control the confirm and decline buttons are projected through the
 * host's own `actions` slot and stay light DOM the host owns. Rendering that
 * as an inert placeholder taught the opposite of the rule the catalog enforces.
 * `ToolCallCard` is the single allowlisted exception and owns its controls in
 * shadow DOM already, so nothing here is projected into it.
 *
 * They perform no action: this page is not the host, and inventing a decision
 * event would document a contract the catalog does not have.
 */
/**
 * Whether this entry's `actions` slot is a consent gate.
 *
 * Read off the entry's own catalog prose, which is where the rule is already
 * written down -- ActionCard: "put ... the confirm/decline controls in its
 * 'actions' slot"; ApprovalCard: "Put controls in the 'actions' slot so they
 * remain host-owned light DOM". Dialog and PageHeader describe ordinary host
 * controls and match none of these words. Derived, not a hand-kept list of
 * component names that would go stale the first time a fifth entry shipped an
 * actions slot.
 */
const CONSENT_SLOT_PROSE = /consent|confirm and decline|confirm\/decline|approve|decline/i;

function isConsentGate(entry) {
  return CONSENT_SLOT_PROSE.test(
    [entry.description, entry.whenToUse, entry.doNotUse].filter(Boolean).join(' '),
  );
}

/**
 * How many demo cells each layout primitive needs to SHOW what it does.
 *
 * A layout component is the one kind of entry whose whole behaviour is what it
 * does to its children — so a page that projects one sentence into it draws a
 * sentence and proves nothing. Measured on the built site before this existed:
 * of 82 component pages, 26 rendered the docs' own placeholder prose and 12 of
 * those rendered NOTHING ELSE, because the component has no chrome of its own.
 * `aui-resize-handle` painted zero boxes larger than 4x4.
 *
 * The counts are per component, not one number for all of them: a Center with
 * six cells is not centring anything visible, and a Wrap with two never wraps.
 * `null` means "one wide cell" — the primitive is about the box, not the run.
 */
const LAYOUT_DEMO_CELLS = {
  Box: 1,
  Center: 1,
  Container: 1,
  AspectRatio: 1,
  Flex: 4,
  Grid: 6,
  SimpleGrid: 6,
  Stack: 3,
  Wrap: 9,
};

/** The labelled tinted cell every layout demo is built from. */
function demoCell(label, index) {
  const cell = document.createElement('div');
  cell.className = 'demo-cell';
  cell.dataset.demoCell = String(index);
  cell.textContent = label;
  return cell;
}

/**
 * The demo payload for one entry's default slot, when a sentence will not do.
 *
 * Returns `null` for everything else, which leaves the generic placeholder in
 * place — a Card, a Dialog or a Callout draws its own chrome around whatever it
 * is given, so a sentence there is honest about what the host owns.
 */
function layoutDemo(entry) {
  const count = LAYOUT_DEMO_CELLS[entry.name];
  if (count === undefined) return null;

  const fragment = document.createDocumentFragment();
  if (count === 1) {
    // One cell, but a cell with real height: Box, Center, Container and
    // AspectRatio are all about the SHAPE they impose, and a shape is only
    // visible against content that fills it.
    const only = demoCell(`Content ${entry.name} lays out`, 1);
    only.classList.add('demo-cell-wide');
    fragment.append(only);
    return fragment;
  }
  for (let index = 1; index <= count; index += 1) fragment.append(demoCell(String(index), index));
  return fragment;
}

/**
 * Build a titled pane of host-projected content.
 *
 * Every component below is a CONTAINER: its whole job is to frame something a
 * host supplies, so with nothing supplied its own page rendered the docs'
 * fallback sentence and the reader saw the sentence rather than the component.
 * These give each one a specimen of the thing it is built to hold.
 */
function demoPane(title, body, className = 'demo-pane') {
  const pane = document.createElement('div');
  pane.className = className;
  if (title) {
    const heading = document.createElement('p');
    heading.className = 'demo-pane-title';
    heading.textContent = title;
    pane.append(heading);
  }
  for (const paragraph of [].concat(body)) {
    const line = document.createElement('p');
    line.className = 'demo-pane-body';
    line.textContent = paragraph;
    pane.append(line);
  }
  return pane;
}

/** One host-owned form control, labelled the way a host would label it. */
function demoField(label, value, { type = 'text', placeholder = '' } = {}) {
  const wrap = document.createElement('label');
  wrap.className = 'demo-field';
  const caption = document.createElement('span');
  caption.className = 'demo-field-label';
  caption.textContent = label;
  const control = document.createElement('input');
  control.type = type;
  control.value = value ?? '';
  if (placeholder) control.placeholder = placeholder;
  wrap.append(caption, control);
  return wrap;
}

/**
 * Named-slot demos. Keyed by entry name and slot, so nothing here can change
 * what a different component renders.
 *
 * Measured, not guessed: 14 component pages rendered the literal string
 * "Content the host projects into the default slot." as their entire specimen,
 * and three more rendered only a named-slot placeholder. Those are exactly the
 * components whose contract is to hold host content, which is why the generic
 * fallback lands on them and on nothing else.
 */
const NAMED_SLOT_DEMOS = {
  Toolbar: {
    children: () => {
      const actions = document.createDocumentFragment();
      for (const label of ['Bold', 'Italic', 'Underline']) {
        const button = document.createElement('aui-button') as Button;
        button.setAttribute('label', label);
        button.setAttribute('variant', 'outline');
        button.setAttribute('state', 'ready');
        button.pressed = false;
        button.addEventListener('aui-button-activated', () => {
          button.pressed = !button.pressed;
        });
        actions.append(button);
      }
      return actions;
    },
  },
  Disclosure: {
    children: () => demoPane('Example draft', 'Review the delivery window with Operations.'),
  },
  ActionCard: {
    children: () =>
      demoPane(null, [
        'Delete the archived "Q3 pricing" workspace and the 214 documents in it. This cannot be undone, and the documents are not recoverable from the trash afterwards.',
      ]),
  },
  AgentForm: {
    // AgentForm's contract is "wrap HOST-OWNED fields in a native form
    // landmark", so its specimen has to be fields. A sentence in the default
    // slot documents a form with nothing to fill in.
    children: () => {
      const fields = document.createElement('div');
      fields.className = 'demo-form-fields';
      fields.append(
        demoField('Workspace name', 'Q4 pricing review'),
        demoField('Owner', 'markus@markus41.io', { type: 'email' }),
      );
      return fields;
    },
  },
  AnswerCard: {
    body: () => null,
    trailer: () => null,
  },
  AppHost: {
    summary: () =>
      demoPane('Expense summary', [
        '3 receipts awaiting review.',
        'Last submitted by the Finance workspace.',
      ]),
  },
  ApprovalCard: {
    edits: () =>
      demoPane('Changed before approval', [
        'Owner: alec@markus41.io (was markus@markus41.io). Scope narrowed to the Q4 folder.',
      ]),
    recovery: () =>
      demoPane(null, [
        'If this was not what you meant, decline and the run stops here. Nothing has been written yet.',
      ]),
  },
  ArtifactPreview: {
    preview: () =>
      demoPane('quarterly-summary.md', [
        '# Q3 in one page',
        'Revenue held; churn moved 0.4 points the right way.',
      ], 'demo-pane demo-artifact'),
  },
  Callout: {
    children: () =>
      demoPane(null, [
        'I used the September export because the October one is still being written. If that is the wrong cut, say so and I will re-run against October.',
      ]),
  },
  Card: {
    children: () =>
      demoPane('Acme Corp', [
        'Enterprise plan, 41 seats, renews in March. Two open support threads.',
      ]),
    footer: () => {
      const foot = document.createElement('span');
      foot.className = 'demo-affix';
      foot.textContent = 'Last touched 3 days ago by Alec';
      return foot;
    },
  },
  Canvas: {
    toolbar: () => demoField('Reporting period', 'April–June'),
    children: () => demoPane(null, ['April · $118,400', 'May · $124,800', 'June · $131,200']),
  },
  DecisionCard: {
    headline: () => null,
    notice: () => demoPane(null, 'The meeting stays on the calendar until you approve this change.'),
    fields: () => null,
    preview: () => demoPane('Weekly sync', ['Thursday, 10:00–10:30', '8 invited attendees']),
    details: () => demoPane(null, 'Cancel Thursday’s occurrence and notify its attendees. The rest of the series stays scheduled.'),
    recovery: () => null,
  },
  Dialog: {
    children: () => demoField('Workspace name', 'April dispatch review'),
  },
  Drawer: {
    children: () => demoField('Customer', '', { placeholder: 'All customers' }),
  },
  Field: {
    children: (props: ExampleProps) => {
      const field = document.createElement('input');
      field.type = 'email';
      field.value = props.error ? 'alex.example.com' : '';
      field.setAttribute('aria-label', 'Work email');
      field.className = 'demo-field-input';
      return field;
    },
  },
  Flow: {
    children: () =>
      demoPane('Connect your workspace', [
        'The content of the step a person is on. Flow supplies the order, the progress and the controls around it; the host supplies this.',
      ]),
  },
  Popover: {
    children: () => demoField('Owner', '', { placeholder: 'Everyone' }),
  },
  PromptComposer: {
    toolbar: () => {
      const bar = document.createElement('div');
      bar.className = 'demo-toolbar';
      for (const label of ['Attach', 'Model']) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.setAttribute('aria-label', `${label} — PromptComposer example, host-owned control`);
        bar.append(button);
      }
      return bar;
    },
    attachments: () => {
      const chip = document.createElement('span');
      chip.className = 'demo-chip';
      chip.textContent = 'pricing-2026.xlsx';
      return chip;
    },
    // The slot is named for a GLYPH, so the specimen has to be one. Drawn
    // rather than typed: a Unicode arrow here would document the very habit
    // audit finding 5 exists to end, on the page a reader copies from.
    'send-glyph': () => {
      const glyph = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      glyph.setAttribute('viewBox', '0 0 16 16');
      glyph.setAttribute('width', '16');
      glyph.setAttribute('height', '16');
      glyph.setAttribute('fill', 'none');
      glyph.setAttribute('stroke', 'currentColor');
      glyph.setAttribute('stroke-width', '1.6');
      glyph.setAttribute('stroke-linecap', 'round');
      glyph.setAttribute('stroke-linejoin', 'round');
      glyph.setAttribute('aria-hidden', 'true');
      glyph.setAttribute('focusable', 'false');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', 'M2.5 8h10M8.5 3.5 13 8l-4.5 4.5');
      glyph.append(path);
      return glyph;
    },
  },
  Tabs: {
    children: () =>
      demoPane(null, [
        'The panel for the selected tab. Tabs keeps the other views alive so switching back does not lose what a person had typed.',
      ]),
  },
  TextInput: {
    // TextInput's leading and trailing slots are adornments, not controls: a
    // button there would document an affordance the component does not own.
    leading: () => {
      const affix = document.createElement('span');
      affix.className = 'demo-affix';
      affix.textContent = 'https://';
      return affix;
    },
    trailing: () => {
      const affix = document.createElement('span');
      affix.className = 'demo-affix';
      affix.textContent = '.aui.app';
      return affix;
    },
  },
  SplitShell: {
    primary: () => {
      const pane = document.createElement('div');
      pane.className = 'demo-pane';
      pane.innerHTML =
        '<p class="demo-pane-title">Primary pane</p><p class="demo-pane-body">The wider side. Drag the handle between the panes to resize them.</p>';
      return pane;
    },
    secondary: () => {
      const pane = document.createElement('div');
      pane.className = 'demo-pane';
      pane.innerHTML =
        '<p class="demo-pane-title">Secondary pane</p><p class="demo-pane-body">The narrower side, which keeps its minimum width.</p>';
      return pane;
    },
  },
  Tooltip: {
    // Tooltip's default slot IS the trigger, and its own contract says the
    // trigger is "the glyph, the label it is attached to — and not a control
    // of its own". A sentence there is a legal trigger and a useless specimen:
    // the reader cannot tell what to point at. A bordered inline anchor reads
    // as the thing a tooltip attaches to.
    children: () => {
      const anchor = document.createElement('span');
      anchor.className = 'demo-tooltip-anchor';
      anchor.textContent = 'Private workspace';
      return anchor;
    },
  },
  SurfaceShell: {
    // SurfaceShell is the frame every other example is mounted inside, so its
    // own page projected the placeholder into the one component whose job is
    // to hold a real surface. Give it one.
    children: () => {
      const surface = document.createElement('div');
      surface.className = 'demo-surface';
      surface.innerHTML =
        '<p class="demo-pane-title">Whatever the host renders</p>' +
        '<p class="demo-pane-body">A transcript, a form, a widget from another protocol. SurfaceShell supplies the theme, the display mode and the brand strength around it, and stays out of the way.</p>';
      return surface;
    },
  },
};

/**
 * Put the seam back between two panes.
 *
 * ResizeHandle painted ZERO boxes larger than 4x4 on its own documentation
 * page, and its stylesheet says why: `:host` is `inline-size: 5px` with
 * `align-self: stretch` (`resize-handle.css:19-24`). It is a grip that exists
 * BETWEEN two things, so alone in a container it stretches to nothing and is
 * 5px wide. It accepts no children, so no slot demo can reach it — the fix has
 * to be the frame around it, which is the docs' to supply.
 *
 * The handle itself is untouched: it is the real element, at its real size,
 * doing its real job between two real panes.
 */
function frameSeamDemo(mounted, entry) {
  if (!mounted || entry.name !== 'ResizeHandle') return;
  const parent = mounted.parentElement;
  if (!parent || parent.classList.contains('demo-resize-rig')) return;

  const rig = document.createElement('div');
  rig.className = 'demo-resize-rig';
  const pane = (side, title) => {
    const box = document.createElement('div');
    box.className = `demo-pane demo-pane-${side}`;
    const heading = document.createElement('p');
    heading.className = 'demo-pane-title';
    heading.textContent = title;
    box.append(heading);
    return box;
  };

  mounted.replaceWith(rig);
  rig.append(pane('left', 'Left pane'), mounted, pane('right', 'Right pane'));
}

function frameSplitShellDemo(split: SplitShell, node: Element) {
  if (!node.closest('[data-playground-host], main:has(> .breadcrumbs)')) return;
  split.setAttribute('data-split-demo', '');
  const primaryCopy = split.querySelector('[slot="primary"] .demo-pane-body');
  const secondaryCopy = split.querySelector('[slot="secondary"] .demo-pane-body');
  if (primaryCopy) primaryCopy.textContent = 'Drag the divider to resize this pane.';
  if (secondaryCopy) secondaryCopy.textContent = 'Fills the remaining space.';
  if (typeof ResizeObserver !== 'function') return;

  const { primaryWidth, min, max } = split;
  if (!Number.isFinite(max) || max <= 0 || min > max) return;

  const observer = new ResizeObserver(([{ contentRect }]) => {
    if (!split.isConnected) {
      observer.disconnect();
      return;
    }

    const width = Math.floor(contentRect.width);
    if (width <= 5) return;
    const seam = split.shadowRoot?.querySelector('[part=handle]')?.getBoundingClientRect().width ?? 32;
    const secondary = Math.min(144, Math.floor((width - seam) / 2));
    const scale = Math.min(1, Math.max(1, width - seam - secondary) / max);
    const fit = (value: number) => scale === 1 ? value : Math.round(value * scale);
    split.primaryWidth = fit(primaryWidth);
    split.min = fit(min);
    split.max = fit(max);
  });
  observer.observe(split);
}

function frameIndicatorDemo(mounted: Element, entry: CatalogEntry) {
  const labels = { Spacer: ['Pick items', 'Review order'], UnreadDot: ['Inbox'] }[entry.name];
  if (!labels || !mounted.closest('[data-component-showcase]')) return;
  const frame = document.createElement('div');
  frame.className = `showcase-demo-${entry.tagName.slice(4)}`;
  const before = document.createElement('span');
  before.textContent = labels[0];
  mounted.replaceWith(frame);
  frame.append(before, mounted);
  if (labels.length < 2) return;
  const after = document.createElement('span');
  after.textContent = labels[1];
  frame.append(after);
}

function slotDemo(entry, slotId, props: ExampleProps = {}) {
  const fragment = document.createDocumentFragment();
  const named = slotId && slotId !== 'children';

  const add = (element, text?: string) => {
    if (named) element.setAttribute('slot', slotId);
    element.dataset.docsSlotDemo = slotId || 'children';
    if (text !== undefined) element.textContent = text;
    fragment.append(element);
    return element;
  };

  /* Entry-specific demos first. These are keyed by the entry's catalog NAME, so
     a component not named here renders exactly what it rendered before. */
  const namedDemo = NAMED_SLOT_DEMOS[entry.name]?.[slotId || 'children'];
  if (namedDemo) {
    const specimen = namedDemo(props);
    if (specimen instanceof DocumentFragment) {
      for (const child of Array.from(specimen.children)) add(child);
    } else if (specimen) {
      add(specimen);
    }
    return fragment;
  }

  if (!named) {
    const layout = layoutDemo(entry);
    if (layout) {
      // The cells are projected as ONE wrapper only where the primitive lays
      // out its own children; Flex, Grid and friends must receive the cells
      // themselves or they would be laying out a single div and demonstrating
      // nothing.
      for (const cell of [...layout.children]) {
        if (cell instanceof HTMLElement) cell.dataset.docsSlotDemo = 'children';
        fragment.append(cell);
      }
      return fragment;
    }
  }

  defaultSlotDemo(entry, slotId, add);
  return fragment;
}

function defaultSlotDemo(entry, slotId, add) {
  if (slotId === 'actions') {
    // Four entries expose an `actions` slot and only two of them are consent
    // gates, so the labels come from the entry's own prose rather than from
    // the slot name. ActionCard and ApprovalCard both say outright that this
    // slot holds the confirm/decline controls; Dialog and PageHeader describe
    // ordinary host controls, and stamping "Approve"/"Decline" on a page
    // header would document a decision it never asks for.
    const labels = isConsentGate(entry)
      ? ['Approve', 'Decline']
      : ['Primary action', 'Secondary action'];
    for (const label of labels) {
      const button = add(document.createElement('button'), label);
      button.type = 'button';
      button.setAttribute('aria-label', `${label} — ${entry.name} example, host-owned control`);
    }
    return;
  }

  if (slotId === 'free-text') {
    const field = add(document.createElement('textarea'));
    field.rows = 2;
    field.setAttribute('aria-label', `Add a note — ${entry.name} example, host-owned input`);
    field.setAttribute('placeholder', 'Add a note for the requester');
    return;
  }

  if (slotId === 'evidence') {
    const evidence = add(document.createElement('p'), 'Evidence the host projects: the diff, the record, or the citation this decision rests on.');
    evidence.className = 'example-slotted';
    return;
  }

  const body = add(
    document.createElement('span'),
    slotId && slotId !== 'children'
      ? `Host content for the "${slotId}" slot.`
      : 'Content the host projects into the default slot.',
  );
  body.className = 'example-slotted';
}

/**
 * Fill named slots the entry's own renderer never asked for.
 *
 * `children(id)` only reaches the slots an entry threads through its render
 * function. ActionCard threads `children('children')` alone, so its
 * `<slot name="actions">` -- the one the consent boundary exists for, and the
 * one its own dev warning fires about when it is empty -- was unreachable from
 * the docs. Read the slots off the rendered shadow root and fill only the ones
 * nothing was assigned to, so this can never overwrite content the entry
 * placed itself.
 */
function fillUnassignedSlots(mounted, entry) {
  const root = mounted?.shadowRoot;
  if (!root) return;
  for (const slot of root.querySelectorAll('slot[name]')) {
    const name = slot.getAttribute('name');
    if (!name) continue;
    let assigned = [];
    try {
      assigned = slot.assignedNodes();
    } catch {
      continue;
    }
    if (assigned.length > 0) continue;
    mounted.append(slotDemo(entry, name));
  }
}

/**
 * Take back demo content the component had nowhere to put.
 *
 * The docs project a default-slot specimen into every entry whose render
 * threads `children('children')`, but four components -- AppHost,
 * ArtifactPreview, PageHeader, TextInput -- declare no default `<slot>` at all.
 * Their copy of the sentence went in, was never assigned, and so was never
 * rendered: a full-DOM sweep of all 82 pages found it on five pages, 10 or 20
 * times each (one per mount), invisible on every one.
 *
 * Invisible is not harmless. It is docs prose sitting in the light DOM of a
 * shipped example, one `display` rule away from being visible, and it is what a
 * reader copying the example's markup would copy.
 *
 * Decided on the shadow root's DECLARED SLOTS, never on `assignedSlot`. The
 * latter is null both for a node the component has nowhere to put AND for every
 * node while the first render is still pending -- so a timing change would turn
 * this from a cleanup into a deletion of the whole specimen. A shadow root with
 * no `<slot>` element at all is treated as not-yet-rendered and left alone.
 * Only nodes the docs added (`data-docs-slot-demo`) are ever removed.
 */
function dropOrphanedSlotDemos(mounted) {
  const root = mounted?.shadowRoot;
  if (!root) return;
  // "Has this rendered yet" is asked of the shadow root's CONTENT, not of its
  // slots. Keyed on slots, a state that legitimately renders no slot at all --
  // several components drop theirs while loading -- reads as not-yet-rendered
  // and keeps its orphan forever: measured, that left 2 to 4 copies per page on
  // four pages after the first version of this cleanup.
  if (root.childElementCount === 0) return;
  const declared = new Set(
    [...root.querySelectorAll('slot')].map((slot) => slot.getAttribute('name') || 'children'),
  );
  for (const node of [...mounted.children]) {
    const demoOf = node.dataset?.docsSlotDemo;
    if (demoOf === undefined) continue;
    if (!declared.has(demoOf)) node.remove();
  }
}

/**
 * Give a repeated mount an accessible name that says what it demonstrates.
 *
 * A component page mounts one entry up to ten times: the primary example, six
 * state cards, three theme swatches. When that component's shadow root carries
 * a named landmark, the page ends up with that many landmarks resolving to the
 * identical name -- measured on the Transcript page: eight, all
 * "Renewal planning conversation" -- and a screen-reader user navigating by
 * landmark cannot tell one from another (axe `landmark-unique`, WCAG 1.3.1).
 *
 * The primary example passes no suffix, so it keeps the component's own name
 * and stays the canonical one. `aria-labelledby` has to be removed rather than
 * merely supplemented: it wins over `aria-label`, so setting the label without
 * clearing it changes nothing.
 */
function labelRepeatedLandmarks(mounted, suffix) {
  if (!suffix) return;
  const root = mounted?.shadowRoot;
  if (!root) return;
  const byId = new Map([...root.querySelectorAll('[id]')].map((node) => [node.id, node]));
  for (const landmark of root.querySelectorAll('section, [role="region"]')) {
    const labelledBy = landmark.getAttribute('aria-labelledby');
    const current = labelledBy
      ? labelledBy
          .split(/\s+/)
          .map((id) => byId.get(id)?.textContent?.trim() ?? '')
          .filter(Boolean)
          .join(' ')
      : (landmark.getAttribute('aria-label') ?? '').trim();
    // A <section> with no accessible name is not a landmark and needs none.
    if (!current) continue;
    landmark.removeAttribute('aria-labelledby');
    landmark.setAttribute('aria-label', `${current} — ${suffix}`);
  }
}

const modalPreviews = new Set(['Canvas', 'CommandPalette', 'Dialog', 'Drawer']);

function miniatureModal(entry, props, node): boolean {
  return node.hasAttribute('data-mini') && props.open === true
    && props.variant !== 'anchored' && modalPreviews.has(entry.name);
}

function paintInertDialog(mounted: Element, container: Element): void {
  const dialog = mounted.shadowRoot?.querySelector('dialog');
  if (!dialog) return;
  // The enclosing thumbnail is inert. Set the rendering state without
  // invoking modal focus behavior or changing the live component.
  dialog.setAttribute('open', '');
  container.classList.add('stage-contains-layer');
}

async function mountOne(entry, props, container, node, mountLabel) {
  const standaloneShell = entry.name === 'SurfaceShell';
  const inertDialog = miniatureModal(entry, props, node);
  const previousFocus = document.activeElement;
  const wrapper = standaloneShell ? null : document.createElement('aui-surface-shell');
  // Lit owns the render marker in this target. A fresh target is required
  // each time the example stage replaces its children.
  const target = wrapper ?? document.createElement('div');
  container.append(target);

  render(
    entry.render({
      props: inertDialog ? { ...props, open: false } : props,
      children: (slotId) => slotDemo(entry, slotId, props),
      dispatch: () => undefined,
    }),
    target,
  );

  const mounted = target.lastElementChild;
  if (!mounted) return;

  const shell = standaloneShell ? mounted : wrapper;
  if (wrapper || node.dataset.displayMode) shell.setAttribute('display-mode', node.dataset.displayMode || 'inline');
  if (wrapper || node.dataset.brandStrength) shell.setAttribute('brand-strength', node.dataset.brandStrength || 'inherit-host');
  if (wrapper) wrapper.setAttribute('state', 'ready');

  await Promise.all(
    [mounted, wrapper].filter((element) => element instanceof ReactiveElement).map((element) => element.updateComplete),
  );
  // After the first update: the shadow root has to exist before its slots can
  // be read, and an unassigned slot is only knowable once it is rendered.
  fillUnassignedSlots(mounted, entry);
  if (mounted instanceof ReactiveElement) await mounted.updateComplete;
  dropOrphanedSlotDemos(mounted);
  labelRepeatedLandmarks(mounted, mountLabel ?? node.dataset.mountLabel);
  finishMount(mounted, entry, container, node, { inertDialog, previousFocus });
}

function finishMount(mounted, entry, container, node, { inertDialog, previousFocus }) {
  const showcase = node.closest('[data-component-showcase]');
  if (inertDialog) paintInertDialog(mounted, container);
  else if (!wireShowcaseLauncher(node, mounted)) keepOffTopLayer(mounted, node, container, previousFocus);
  frameSeamDemo(mounted, entry);
  if (entry.name === 'SplitShell') frameSplitShellDemo(mounted, node);
  if (showcase) {
    frameIndicatorDemo(mounted, entry);
    wireShowcaseControls(node, mounted);
    wireSceneActions(node, mounted);
    return;
  }
  if (entry.name !== 'Tooltip') fitAnchoredOverlay(mounted, container);
}

/**
 * Popover, Menu, Tooltip and friends position their panel out of flow, so a
 * stage sized by its in-flow content clips the panel. Measure every box in
 * the mounted tree (through shadow roots) and grow the stage to fit what
 * hangs below it. Sideways overflow scrolls instead: the stage is a
 * horizontal scroll container, which keeps a wide table off the page width.
 */
function fitAnchoredOverlay(mounted, container) {
  if (!mounted || !container || container.classList.contains('stage-contains-layer')) return;
  requestAnimationFrame(() => {
    const stage = container.getBoundingClientRect();
    if (!stage.height) return;
    let bottom = stage.bottom;
    const walk = (root) => {
      for (const el of root.querySelectorAll('*')) {
        const box = el.getBoundingClientRect();
        if (box.width > 0 && box.height > 0) bottom = Math.max(bottom, box.bottom);
        if (el.shadowRoot) walk(el.shadowRoot);
      }
    };
    walk(container);
    const extra = Math.ceil(bottom - stage.bottom);
    if (extra > 2) container.style.minBlockSize = `${Math.ceil(stage.height + extra + 8)}px`;
  });
}

/**
 * Dialog and Drawer open with showModal(), which puts them in the top layer
 * and makes everything else inert -- correct in a host, unusable on a docs
 * page where the state gallery mounts six of them at once. Re-open the native
 * element non-modally in place: the component's own `open` stays true, its
 * updated() only calls showModal() when the native dialog is closed, so the
 * example keeps rendering exactly as the component draws it, minus the
 * backdrop and the inert page.
 */
function keepOffTopLayer(mounted, node, container, previousFocus?: Element | null) {
  const dialog = mounted?.shadowRoot?.querySelector?.('dialog');
  if (!dialog || !dialog.open) return;
  let modal = false;
  try { modal = dialog.matches(':modal'); } catch { modal = false; }
  if (!modal) return;
  dialog.close();
  dialog.show();
  if (previousFocus instanceof HTMLElement && previousFocus !== document.body && previousFocus.isConnected) {
    previousFocus.focus({ preventScroll: true });
  } else {
    mounted.shadowRoot.activeElement?.blur?.();
  }
  // The component paints a position: fixed layer (its own backdrop and
  // panel). `contain: paint` on the mount container makes that container the
  // layer's containing block, so the example fills its stage, not the page.
  container?.classList?.add('stage-contains-layer');
  if (node?.querySelector('[data-example-controls-panel]') && !node.querySelector('[data-stage-note="top-layer"]')) {
    const note = document.createElement('p');
    note.className = 'stage-note';
    note.dataset.stageNote = 'top-layer';
    note.textContent = 'Shown in place here so the page stays usable; in a host this element opens modally in the top layer with a backdrop.';
    node.querySelector('[data-example-stage]')?.insertAdjacentElement('afterend', note);
  }
}

/**
 * The stage settings: theme, brand strength, display mode, palette, density,
 * text scale and tenant accent. Theme goes on the stage element itself,
 * because root.css redeclares the whole token set on any [data-theme]
 * ancestor; the personalization axes go through the library's own
 * toTokenOverrides(), so a played accent gets the same AA-derived text and
 * focus colours a real tenant would.
 */
function applyStageSettings(node, stage) {
  const settings = node._stage;
  if (!settings) return;
  if (settings.theme && settings.theme !== 'inherit') stage.setAttribute('data-theme', resolveTheme(settings.theme));
  else stage.removeAttribute('data-theme');
  if (settings.palette) stage.setAttribute('data-palette', settings.palette);
  else stage.removeAttribute('data-palette');
  node.dataset.brandStrength = settings.brand || 'inherit-host';
  node.dataset.displayMode = settings.display || 'inline';

  const styles = Array.from({ length: stage.style.length }, (_, index) => stage.style.item(index));
  for (const name of styles) {
    if (name.startsWith('--aui-')) stage.style.removeProperty(name);
  }
  for (const [token, value] of Object.entries(stageTokenOverrides(settings))) stage.style.setProperty(token, value);
}

function stageTokenOverrides(settings: Pick<UserPreferences, 'accent'> & {
  density?: UserPreferences['density'] | '';
  textScale?: string;
  motion?: UserPreferences['motion'];
}) {
  const prefs: UserPreferences = {};
  if (settings.accent) prefs.accent = settings.accent;
  if (settings.density) prefs.density = settings.density;
  if (settings.textScale && Number(settings.textScale) !== 1) prefs.textScale = Number(settings.textScale);
  if (settings.motion && settings.motion !== 'full') prefs.motion = settings.motion;
  try {
    return toTokenOverrides(prefs);
  } catch {
    return {};
  }
}

/**
 * Logs the component's real composed events into the page.
 *
 * The events table lists what the catalog says a component emits; this makes
 * that checkable by pressing the thing. The listener is bound to the example
 * root and reads `event.detail` as it arrives -- nothing about the payload is
 * described here, so a detail field added to the catalog shows up in the log
 * without this file changing.
 */
function wireEventLog(node) {
  const log = node.querySelector('[data-event-log]');
  if (!log) return;
  const names = (node.dataset.eventNames || '').split(',').filter(Boolean);
  if (names.length === 0) return;

  const emptyLine = log.querySelector('[data-event-empty]');
  for (const name of names) {
    node.addEventListener(name, (event) => {
      emptyLine?.remove();
      const row = document.createElement('li');
      const label = document.createElement('code');
      label.textContent = name;
      const detail = document.createElement('span');
      detail.textContent = JSON.stringify(event.detail ?? null);
      row.append(label, detail);
      log.prepend(row);
      while (log.children.length > 6) log.lastElementChild.remove();
    });
  }
}

/** The Preview / Code segmented control on every example. */
function wireViewToggle(node) {
  const buttons = all('[data-example-view]', node);
  if (buttons.length === 0) return;
  const setView = (view) => {
    node.dataset.view = view;
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(button.dataset.exampleView === view));
    }
  };
  for (const button of buttons) {
    button.addEventListener('click', () => setView(button.dataset.exampleView));
  }
  setView(node.dataset.view || 'preview');
}

/** The `[data-palette]` switcher, applied to the example's preview box. */
function wirePaletteSwitch(node) {
  const select = node.querySelector('[data-palette-switch]');
  const stage = node.querySelector('[data-example-stage]');
  if (!select || !stage) return;
  select.addEventListener('change', () => {
    if (select.value) stage.setAttribute('data-palette', select.value);
    else stage.removeAttribute('data-palette');
  });
}

/** Copy buttons on code blocks. Degrades to selecting the text. */
function wireCopyButtons() {
  document.addEventListener('click', async (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('[data-copy-target]');
    const source = document.getElementById(button?.dataset.copyTarget ?? '');
    const status = button?.parentElement?.querySelector('[data-copy-status]');
    if (!source || !status) return;
    const text = source.textContent ?? '';
    status.textContent = '';
    try {
      await navigator.clipboard.writeText(text);
      if (source.textContent === text) status.textContent = 'Copied.';
    } catch {
      if (source.textContent !== text) return;
      const range = document.createRange();
      range.selectNodeContents(source);
      const selection = getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      status.textContent = 'Code selected. Copy it manually.';
    }
  });
}

function updateLiveSnippet(node: HTMLElement, codeNode: Element | null, snippet: string) {
  if (!codeNode || codeNode.textContent === snippet) return;
  const status = node.querySelector('[data-copy-status]');
  if (status) status.textContent = '';
  codeNode.textContent = snippet;
}

/* ------------------------------------------------------------------ *
 * Resolved token values
 * ------------------------------------------------------------------ */

/**
 * Fills every `[data-token-live]` with what its token actually resolves to.
 *
 * Two rules, both learned from getting it wrong:
 *
 * 1. Read the PROBE, not the custom property. A custom property is resolved
 *    where it is USED, not where it is declared, so reading
 *    `--aui-space-4` off any element returns
 *    `calc(16px * var(--aui-density, 1))` and reading a palette role
 *    returns `color-mix(in srgb, #e8823f 18%, transparent)`. Each specimen
 *    declares `data-token-probe` naming the one CSS property it applied the
 *    token to; reading THAT gives `16px` and `rgba(232, 130, 63, 0.18)`.
 *    Tokens with no specimen (a bare number, a cursor keyword) fall back to
 *    the property value, which for those is already literal.
 *
 * 2. Read from inside the wrapper, never from `:root`. A palette swatch sits
 *    inside a `[data-palette]` element and a theme swatch inside a
 *    `[data-theme]` one. Reading the root would report the page's own value
 *    for every cell -- which is exactly the drift these tables exist to make
 *    visible.
 */
function refreshResolvedTokens() {
  for (const node of all('[data-token-live]')) {
    const token = node.dataset.tokenLive;
    // The token name goes into a QUOTED attribute value, so it needs no
    // identifier escaping -- and `CSS.escape` would be actively wrong here,
    // since it escapes for an identifier position, not a string one. Token
    // names are `--aui-[a-z0-9-]+` by contract, so there is nothing to
    // escape either way.
    const scope = node.closest('tr, .palette-row, .theme-body') ?? document;
    const probe = scope.querySelector<HTMLElement>(`[data-token-probe][data-token-name="${token}"]`);

    let value = '';
    if (probe) {
      value = getComputedStyle(probe).getPropertyValue(probe.dataset.tokenProbe).trim();
    }
    if (!value) {
      value = getComputedStyle(node).getPropertyValue(token).trim();
    }

    node.textContent = value || '(unset)';
    node.title = `${token}: ${value}`;
  }
}

/**
 * On a phone the preview comes first and the panels around it (stage deck,
 * prop controls, the description) start collapsed; on wider screens they
 * start open. Only the initial state is decided here; a person's toggles
 * stand. Called again wherever a deck is injected, so a fresh one gets the
 * same treatment.
 */
function collapseOnPhones(root = document) {
  const phone = matchMedia('(max-width: 640px)').matches;
  for (const details of all<HTMLDetailsElement>('[data-collapse-mobile]', root)) {
    if (details.dataset.collapseApplied) continue;
    details.dataset.collapseApplied = 'true';
    details.open = !phone;
  }
}

/* ------------------------------------------------------------------ *
 * Table of contents scroll-spy
 * ------------------------------------------------------------------ */

function initScrollSpy() {
  const links = all('[data-toc-link]');
  if (links.length === 0) return;

  const byId = new Map(links.map((link) => [link.dataset.tocLink, link]));
  const headings = [...byId.keys()]
    .map((id) => document.getElementById(id))
    .filter(Boolean);
  if (headings.length === 0) return;

  const visible = new Set();
  const mark = () => {
    // The topmost heading currently on screen wins. Falling back to the last
    // heading scrolled PAST keeps a section highlighted while the reader is
    // in the middle of a long block with no heading in view -- otherwise the
    // rail blanks out exactly where it is most useful.
    let active = null;
    if (visible.size > 0) {
      active = headings.filter((heading) => visible.has(heading.id))[0]?.id ?? null;
    } else {
      for (const heading of headings) {
        if (heading.getBoundingClientRect().top <= 96) active = heading.id;
      }
    }
    for (const [id, link] of byId) {
      link.classList.toggle('is-active', id === active);
      if (id === active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  };

  const observer = new IntersectionObserver(
    (records) => {
      for (const record of records) {
        if (record.isIntersecting) visible.add(record.target.id);
        else visible.delete(record.target.id);
      }
      mark();
    },
    { rootMargin: '-88px 0px -70% 0px', threshold: 0 },
  );
  for (const heading of headings) observer.observe(heading);
  addEventListener('scroll', mark, { passive: true });
  mark();
}

/* ------------------------------------------------------------------ *
 * Sidebar
 * ------------------------------------------------------------------ */

function initSidebar() {
  const toggle = document.querySelector<HTMLButtonElement>('[data-sidebar-toggle]');
  const sidebar = document.getElementById('docs-sidebar');
  if (!toggle || !sidebar) return;
  const isOpen = () => sidebar.classList.contains('is-open');
  const setOpen = (open: boolean) => {
    sidebar.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
  };
  toggle.addEventListener('click', () => {
    const open = !isOpen();
    setOpen(open);
    if (open) sidebar.focus({ preventScroll: true });
  });
  sidebar.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !isOpen()) return;
    setOpen(false);
    toggle.focus();
  });
  sidebar.addEventListener('focusout', ({ relatedTarget }) => {
    if (!isOpen() || !(relatedTarget instanceof Node)) return;
    if (relatedTarget !== toggle && !sidebar.contains(relatedTarget)) setOpen(false);
  });
  sidebar.addEventListener('click', ({ target }) => {
    if (!isOpen() || !(target instanceof Element)) return;
    const fragment = target.closest('a[href^="#"]')?.getAttribute('href');
    if (!fragment) return;
    setOpen(false);
    const heading = document.getElementById(fragment.slice(1));
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  });
}

function initScrollOffset() {
  const header = document.querySelector('.masthead');
  if (!header) return;
  const measure = () => {
    const height = header.getBoundingClientRect().height;
    if (height > 0) document.documentElement.style.setProperty('--doc-rendered-header-h', `${height}px`);
  };
  measure();
  if (typeof ResizeObserver === 'function') new ResizeObserver(measure).observe(header);
}


/* ------------------------------------------------------------------ *
 * Play with the props
 * ------------------------------------------------------------------ */

function readJson(node, selector) {
  const script = node.querySelector(selector);
  if (!script) return null;
  try {
    return JSON.parse(script.textContent);
  } catch {
    return null;
  }
}

function encodeState(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value, finiteJsonNumber));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeState(text) {
  try {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes), finiteJsonNumber);
  } catch {
    return null;
  }
}

function sharedState(): unknown {
  const play = new URLSearchParams(location.hash.slice(1)).get('play');
  return play === null ? undefined : decodeState(play);
}

function exampleLinkState(node: Element, entry?: CatalogEntry) {
  const shared = sharedState();
  const cast = (node as HTMLElement).dataset.sceneCast;
  if (cast && cast !== characterId(new URLSearchParams(location.search).get('cast'))) return undefined;
  if (node.closest('[data-component-showcase]') && isRecord(shared) && shared.entry !== entry?.name) {
    return undefined;
  }
  return shared;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function restoreProps(original: Record<string, unknown>, values: Record<string, unknown>, unset: unknown) {
  const props = { ...original, ...values };
  if (!Array.isArray(unset)) return props;
  for (const key of unset) {
    if (typeof key === 'string' && Object.hasOwn(original, key)) delete props[key];
  }
  return props;
}

function validSharedProps(entry: CatalogEntry, props: Record<string, unknown>) {
  const shape = { ...entry.props.shape, ...entry.personalization?.shape };
  if (!Object.keys(props).every(key => Object.hasOwn(shape, key))) return false;
  if (!entry.props.safeParse(props).success) return false;
  return entry.personalization?.partial().safeParse(props).success ?? true;
}

function sharedExample(original: Record<string, unknown>, shared: unknown, entry: CatalogEntry | undefined) {
  if (shared === undefined) return { props: original };
  if (!isRecord(shared) || !entry || shared.entry !== entry.name || !isRecord(shared.props)) {
    return { props: original, invalid: true };
  }
  const props = restoreProps(original, shared.props, shared.unset);
  if (!validSharedProps(entry, props)) return { props: original, invalid: true };
  if (shared.stage === undefined) return { props };
  if (!validSharedStage(shared.stage)) return { props: original, invalid: true };
  return { props, stage: shared.stage };
}

function validSharedStage(value: unknown): value is Record<string, string | boolean> {
  if (!isRecord(value)) return false;
  return Object.entries(STAGE_DEFAULTS).every(([key, fallback]) =>
    !Object.hasOwn(value, key) || typeof value[key] === typeof fallback,
  );
}

function encodeSharedExample(entry: CatalogEntry | undefined, original: Record<string, unknown>, props: Record<string, unknown>, stage: unknown) {
  if (!entry) return null;
  const unset = Object.keys(original).filter(key => !Object.hasOwn(props, key));
  try {
    const encoded = encodeState({ entry: entry.name, props, unset, stage });
    return sharedExample(original, decodeState(encoded), entry).invalid ? null : encoded;
  } catch {
    return null;
  }
}

function propIssue(schema: CatalogEntry['props']['shape'][string] | undefined, value: unknown) {
  const result = schema && checkValue(schema, value);
  if (result?.success !== false) return;
  return result.issues[0];
}

function sameExampleProps(left: Record<string, unknown>, right: Record<string, unknown>) {
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) =>
    Object.hasOwn(right, key) && JSON.stringify(left[key]) === JSON.stringify(right[key]),
  );
}

type ExampleProps = Record<string, unknown>;

function wirePresentationPicker(node: HTMLElement, original: ExampleProps, apply: (props: ExampleProps) => void, preferences: ReadonlySet<string>) {
  const picker = node.querySelector<HTMLSelectElement>('[data-example-variant]');
  const description = node.querySelector('[data-variant-description]');
  if (!picker || !description) return;
  const options: { name: string; description?: string; props: Record<string, unknown> }[] = [
    { name: 'preview', props: original },
    ...(readJson(node, 'script[data-variant-options]') ?? []),
  ];

  picker.disabled = false;
  picker.addEventListener('change', () => {
    const selected = options.find(({ name }) => name === picker.value);
    if (selected) apply(selected.props);
  });

  return (props: Record<string, unknown>) => {
    const componentProps = Object.fromEntries(Object.entries(props).filter(([key]) => !preferences.has(key)));
    const selected = options.find((option) => sameExampleProps(componentProps, option.props));
    picker.value = selected?.name ?? 'custom';
    const copy = selected?.description ?? '';
    if (description.textContent !== copy) description.textContent = copy;
  };
}

function wireSamplePayloads(node: HTMLElement, apply: (showPayloads: boolean) => void) {
  const toggle = node.querySelector<HTMLInputElement>('[data-example-payloads]');
  if (!toggle) return;
  toggle.disabled = false;
  toggle.addEventListener('change', () => apply(toggle.checked));
  return (props: ExampleProps) => { toggle.checked = props.showPayloads === true; };
}

/**
 * Wires the play-with-it panel of one example. Every change re-mounts the
 * real element through the catalog renderer with the new props (state last,
 * as everywhere), and rewrites the HTML snippet so what is shown and what is
 * copied cannot disagree.
 */
function wireControls(node, entries) {
  collapseOnPhones(node);
  const panel = node.querySelector('[data-example-controls-panel]');
  const spec = readJson(node, 'script[data-example-controls]');
  const form = node.querySelector('[data-controls-form]');
  if (!panel || !spec || !form) return;

  const original = readJson(node, 'script[data-example-props]') ?? {};
  const entry = entries.get(node.dataset.entry);
  const preview = sharedExample(original, exampleLinkState(node, entry), entry);
  node._props = preview.props;
  if (preview.stage) node._stage = { ...STAGE_DEFAULTS, ...preview.stage };
  if (typeof preview.props.state === 'string') node.dataset.state = preview.props.state;

  const notice = node.querySelector('[data-example-notice]');
  if (notice && preview.invalid) notice.textContent = 'Could not restore the shared preview. Showing the default props.';

  const status = node.querySelector('[data-controls-status]');
  const codeNode = node.querySelector('.example-code code');
  const refresh = () => {
    syncPresentation?.(node._props);
    syncPayloads?.(node._props);
    updateLiveSnippet(node, codeNode, renderHtmlSnippet(spec, node._props));
    return mountExample(node, entries);
  };

  const build = () => {
    form.replaceChildren();
    for (const control of spec.controls) {
      const fields = control.source === 'personalization' ? entry?.personalization?.shape : entry?.props.shape;
      const schema = fields?.[control.name];
      form.append(
        controlField(control, node._props[control.name], (value) => {
          if (notice) notice.textContent = '';
          if (status) status.textContent = '';
          const next = { ...node._props };
          if (value === undefined) delete next[control.name];
          else next[control.name] = value;
          node._props = next;
          if (control.name === 'state') node.dataset.state = value || 'ready';
          refresh();
        }, (value: unknown) => propIssue(schema, value), form.id || 'playground'),
      );
    }
  };
  const apply = (props: Record<string, unknown>) => {
    if (notice) notice.textContent = '';
    if (status) status.textContent = '';
    node._props = { ...props };
    node.dataset.state = typeof props.state === 'string' ? props.state : 'ready';
    build();
    refresh();
  };

  const preferences = new Set(Object.keys(entry?.personalization?.shape ?? {}));
  const syncPresentation = wirePresentationPicker(node, original, (props) => {
    const kept = Object.fromEntries(Object.entries(node._props).filter(([key]) => preferences.has(key)));
    apply({ ...props, ...kept });
  }, preferences);
  const syncPayloads = wireSamplePayloads(node, (showPayloads) => apply({ ...node._props, showPayloads }));
  build();
  syncPresentation?.(node._props);
  syncPayloads?.(node._props);
  if (node.closest('[data-component-showcase]')) node._syncShowcaseProps = () => {
    build();
    updateLiveSnippet(node, codeNode, renderHtmlSnippet(spec, node._props));
  };
  if (codeNode) codeNode.textContent = renderHtmlSnippet(spec, node._props);

  node.querySelector('[data-controls-reset]')?.addEventListener('click', () => {
    apply(original);
    if (status) status.textContent = 'Reset to the shipped preview.';
  });
  wireExampleShare(node, form, entry, original);
}

function wireExampleShare(node, form, entry: CatalogEntry | undefined, original: Record<string, unknown>) {
  const status = node.querySelector('[data-controls-status]');
  const notice = node.querySelector('[data-example-notice]');
  node.querySelector('[data-controls-share]')?.addEventListener('click', async () => {
    const invalid = form.querySelector('[aria-invalid="true"]');
    if (invalid) {
      if (status) status.textContent = `Fix ${invalid.getAttribute('name')} before copying a link.`;
      invalid.focus();
      return;
    }
    const payload = encodeSharedExample(entry, original, node._props, node._stage);
    if (!payload) {
      if (status) status.textContent = 'These props cannot be shared. Check the prop values or reset the preview.';
      return;
    }
    if (notice) notice.textContent = '';
    const url = new URL(location.href);
    if (node.dataset.sceneCast) url.searchParams.set('cast', node.dataset.sceneCast);
    url.hash = `play=${payload}`;
    history.replaceState(null, '', url);
    try {
      await navigator.clipboard.writeText(url.href);
      if (status) status.textContent = 'Link copied.';
    } catch {
      if (status) status.textContent = 'Link is in the address bar.';
    }
  });
}


/* ------------------------------------------------------------------ *
 * Stage deck: theme, brand, display mode, palette, personalization
 * ------------------------------------------------------------------ */

const STAGE_DEFAULTS = { theme: 'inherit', brand: 'inherit-host', display: 'inline', palette: '', density: '', textScale: '1', accent: '', motion: 'full', compare: false, gallery: false };

function stageDeckMarkup(palettes) {
  const options = (values, labels = {}) => values.map((v) => `<option value="${v}">${labels[v] ?? (v || 'inherit')}</option>`).join('');
  return `
<details class="stage-deck-details" data-collapse-mobile open>
<summary>Stage <span class="nav-tag">theme, brand, display, palette, density, text, accent, motion</span></summary>
<div class="stage-deck" data-stage-deck>
  <label>Theme <select data-stage="theme">${options(['inherit', 'system', 'light', 'dark', 'truedark'], { inherit: 'page theme' })}</select></label>
  <label>Brand strength <select data-stage="brand">${options(['inherit-host', 'blend', 'brand-forward'])}</select></label>
  <label>Display mode <select data-stage="display">${options(['inline', 'fullscreen', 'pip'])}</select></label>
  <label>Stage palette <select data-stage="palette" aria-description="Colors the stage and previews that inherit its palette.">${options(['', ...palettes], { '': 'default' })}</select></label>
  <label>Density <select data-stage="density">${options(['', 'compact', 'comfortable', 'spacious'], { '': 'default' })}</select></label>
  <label>Text scale <input type="range" data-stage="textScale" min="0.85" max="1.6" step="0.05" value="1"> <output data-stage-output="textScale">1</output></label>
  <label>Accent <input type="color" data-stage="accent" value="#3b82f6" data-unset="true"> <button type="button" data-stage-clear="accent">Clear</button></label>
  <label>Motion <select data-stage="motion">${options(['full', 'reduced', 'none'])}</select></label>
  <label class="stage-toggle"><input type="checkbox" data-stage="compare"> Compare themes</label>
  <label class="stage-toggle"><input type="checkbox" data-stage="gallery"> All six states</label>
</div>
</details>`;
}

function wireStageDeck(node, entries) {
  const deck = node.querySelector('[data-stage-deck]');
  if (!deck) return;
  collapseOnPhones(node);
  node._stage = { ...STAGE_DEFAULTS, ...(node._stage ?? {}) };
  const inputs = all<HTMLInputElement>('[data-stage]', deck);
  const sync = () => {
    for (const input of inputs) {
      const key = input.dataset.stage;
      const value = node._stage[key];
      if (input.type === 'checkbox') input.checked = Boolean(value);
      else if (input.type === 'color') {
        input.value = value || '#3b82f6';
        input.dataset.unset = value ? 'false' : 'true';
      } else input.value = value ?? '';
      const output = deck.querySelector(`[data-stage-output="${key}"]`);
      if (output) output.textContent = String(value ?? '');
    }
  };
  sync();
  for (const input of inputs) {
    input.addEventListener(input.type === 'range' || input.type === 'color' ? 'input' : 'change', () => {
      const key = input.dataset.stage;
      node._stage[key] = input.type === 'checkbox' ? input.checked : input.value;
      if (key === 'compare' && input.checked) node._stage.gallery = false;
      if (key === 'gallery' && input.checked) node._stage.compare = false;
      sync();
      mountExample(node, entries);
    });
  }
  deck.querySelector('[data-stage-clear="accent"]')?.addEventListener('click', () => {
    node._stage.accent = '';
    sync();
    mountExample(node, entries);
  });
}

/* ------------------------------------------------------------------ *
 * Playground: one page, every component
 * ------------------------------------------------------------------ */

function buildExampleNode(entry, palettes) {
  const node = document.createElement('div');
  node.className = 'example';
  node.dataset.example = '';
  node.dataset.entry = entry.name;
  node.dataset.state = entry.previewProps?.state || 'ready';
  node.dataset.view = 'preview';
  if (entry.sceneCast) node.dataset.sceneCast = entry.sceneCast;
  if (entry.events.length > 0) node.dataset.eventNames = entry.events.join(',');
  const bar = `
<div class="example-bar">
  <span class="example-title">${entry.tagName}</span>
  ${entry.variants?.picker ?? ''}
  <div class="segmented" role="group" aria-label="Example view">
    <button type="button" data-example-view="preview" aria-pressed="true">Preview</button>
    <button type="button" data-example-view="code" aria-pressed="false">Code</button>
  </div>
</div>`;
  const controls = `
<details class="example-controls" data-example-controls-panel${entry.compact ? '' : ' data-collapse-mobile open'}>
  <summary>${entry.compact ? 'Props' : `Play with the props <span class="nav-tag">${entry.controls.length} controls</span>`}</summary>
  <form class="controls-form" data-controls-form aria-label="${entry.name} props"></form>
  <div class="controls-actions">
    <button type="button" data-controls-reset>Reset</button>
    <button type="button" data-controls-share>Copy link to this state</button>
    <span class="controls-status" data-controls-status aria-live="polite"></span>
  </div>
</details>
<div class="example-code"><div class="code-head">HTML <button type="button" data-copy-target="playground-html">Copy HTML</button><span data-copy-status role="status"></span></div><pre tabindex="0"><code id="playground-html"></code></pre></div>
${entry.events.length > 0 ? '<ul class="event-log" data-event-log aria-live="polite" aria-label="Emitted events"><li data-event-empty><span>Interact with the example above to see its events.</span></li></ul>' : ''}`;
  node.innerHTML = `
${entry.compact ? '' : bar + stageDeckMarkup(palettes)}
${entry.variants?.description ?? ''}
<p class="example-notice" data-example-notice role="status"></p>
${entry.launcher ? `<button class="showcase-launcher" type="button" data-showcase-launcher aria-controls="playground-stage" aria-expanded="false">${esc(entry.launcher)}</button>` : ''}
<div class="example-stage" id="playground-stage" data-example-stage></div>
${entry.compact ? `<details class="conversation-inspector"><summary>Inspect component</summary>${bar}${controls}</details>` : controls}`;
  const propsScript = document.createElement('script');
  propsScript.type = 'application/json';
  propsScript.dataset.exampleProps = '';
  propsScript.textContent = JSON.stringify(entry.previewProps ?? {});
  const controlsScript = document.createElement('script');
  controlsScript.type = 'application/json';
  controlsScript.dataset.exampleControls = '';
  controlsScript.textContent = JSON.stringify({
    tagName: entry.tagName, componentImport: entry.componentImport,
    acceptsChildren: entry.acceptsChildren, attributes: entry.attributes, controls: entry.controls,
  });
  node.append(propsScript, controlsScript);
  if (entry.variants) {
    const options = document.createElement('script');
    options.type = 'application/json';
    options.dataset.variantOptions = '';
    options.textContent = JSON.stringify(entry.variants.options);
    node.append(options);
  }
  return node;
}

function conversationComponents({ model, entries, loadEntry, host, picker, mount }): ResolveComponent {
  const selections = new Map<string, ReturnType<ResolveComponent>>();

  async function resolve({ name, cast }: Target) {
    const entry = model.find(item => item.name === name);
    if (!entry) throw new Error('This component is unavailable.');
    await loadEntry(name);
    const registered = catalogByName().get(name);
    if (!registered) throw new Error('Could not load the component.');
    entries.set(name, registered);
    const scene = sceneFor(cast, name);
    const props = { ...entry.previewProps, ...scene?.props };
    if (!validSharedProps(registered, props)) throw new Error('This component has invalid example props.');
    const selected = { ...entry, sceneCast: cast, previewProps: props };
    return {
      props,
      async stage(isCurrent: () => boolean, refresh: boolean) {
        if (!isCurrent()) return;
        const active = host.querySelector('[data-example][data-mounted="true"]');
        if (!refresh && active instanceof HTMLElement && active.dataset.entry === name && active.dataset.sceneCast === cast) {
          picker.value = name;
          return;
        }
        await mount(selected);
      },
      async inline(container: HTMLElement) {
        const node = document.createElement('div');
        node.dataset.mini = '';
        node.className = 'conversation-mini';
        container.append(node);
        await mountOne(registered, { ...props, state: props.state || 'ready' }, node, node, name);
      },
    };
  }

  return target => {
    const key = `${target.cast}:${target.name}`;
    const current = selections.get(key);
    if (current) return current;
    const selection = resolve(target).catch(error => {
      selections.delete(key);
      throw error;
    });
    selections.set(key, selection);
    return selection;
  };
}

async function initPlayground(entries, loadEntry?: (name: string) => Promise<void>) {
  const host = document.querySelector<HTMLElement>('[data-playground-host]');
  const picker = document.querySelector<HTMLSelectElement>('[data-playground-entry]');
  const model = readJson(document, 'script[data-playground-model]');
  if (!host || !picker || !model) return;
  const palettes = (host.dataset.palettes || '').split(',').filter(Boolean);
  const description = document.querySelector('[data-playground-description]');
  const docLink = document.querySelector<HTMLAnchorElement>('[data-playground-doc-link]');

  const mount = async (entry) => {
    picker.value = entry.name;
    if (description) description.textContent = entry.description;
    if (docLink) docLink.href = entry.href;
    const node = buildExampleNode(entry, palettes);
    host.replaceChildren(node);
    wireViewToggle(node);
    wirePaletteSwitch(node);
    wireEventLog(node);
    wireControls(node, entries);
    wireStageDeck(node, entries);
    await mountExample(node, entries);
    return node;
  };

  if (AUI_DOCS_CONVERSATION && loadEntry && document.body.hasAttribute('data-conversation')) {
    const resolve = conversationComponents({ model, entries, loadEntry, host, picker, mount });
    const shared = sharedState();
    const requested = isRecord(shared) ? shared.entry : new URLSearchParams(location.hash.slice(1)).get('entry');
    const initial = initialConversation(typeof requested === 'string' ? requested : undefined, Boolean(requested));
    if (!model.some(item => item.name === initial.name)) initial.name = picker.value;
    picker.value = initial.name;
    await initConversation(picker, model, resolve, initial);
    return;
  }

  const show = async (name) => {
    const entry = model.find((item) => item.name === name) ?? model[0];
    if (!entry) return;
    await mount(entry);
    const url = new URL(location.href);
    if (!/play=/.test(url.hash)) {
      url.hash = `entry=${encodeURIComponent(entry.name)}`;
      history.replaceState(null, '', url);
    }
  };

  const shared = sharedState();
  const fromHash = new URLSearchParams(location.hash.slice(1)).get('entry');
  const sharedEntry = isRecord(shared) && typeof shared.entry === 'string' ? shared.entry : undefined;
  const startWith = sharedEntry || fromHash || picker.value;
  picker.addEventListener('change', () => {
    const url = new URL(location.href);
    url.hash = '';
    history.replaceState(null, '', url);
    show(picker.value);
  });
  await show(startWith);
}

/* ------------------------------------------------------------------ *
 * Entry point
 * ------------------------------------------------------------------ */

export async function start(loadEntry?: (name: string) => Promise<void>) {
  initTheme();
  initScrollOffset();
  initSidebar();
  initSearch();
  initPalette();
  collapseOnPhones();
  initScrollSpy();
  wireCopyButtons();

  const queue = document.querySelector('[data-review-queue]');
  if (queue) bindReviewQueue({
    team: queue.querySelector('aui-select'),
    metric: queue.querySelector('aui-stat-tile'),
    status: queue.querySelector('[data-review-status]'),
  });

  const examples = all('[data-example]');
  if (examples.length > 0) {
    const entries = catalogByName();
    // Two populations. An EXAMPLE is the thing the page is about and mounts
    // now; a MINIATURE is one of 82 pictures on the catalog index and mounts
    // when it is scrolled to. Mounting all 82 up front would make the index
    // pay for every component in the library to show the six above the fold.
    const eager = examples.filter((node) => node.dataset.mini === undefined);
    const lazy = examples.filter((node) => node.dataset.mini !== undefined);

    for (const node of eager) {
      wireViewToggle(node);
      wirePaletteSwitch(node);
      wireEventLog(node);
      wireControls(node, entries);
    }
    await Promise.all(eager.map((node) => mountExample(node, entries)));
    mountWhenSeen(lazy, entries);
  }

  await initPlayground(catalogByName(), loadEntry);
  initShowcase();

  refreshResolvedTokens();

  // Load-bearing for anything driving these pages (a screenshot pass, a
  // check that every example mounted): a signal that every example finished
  // its first render, rather than a timer someone has to guess at.
  //
  // What it now means, stated because it narrowed: every EAGER example. The
  // catalog index's lazy miniatures are deliberately outside it — a signal
  // that waited for 82 mounts a reader will never scroll to would never fire.
  // `data-miniatures` is the separate count for anything that needs them.
  document.body.dataset.ready = 'true';
}

/**
 * Mount the miniatures: soon if they are looked at, eventually regardless.
 *
 * Intersection alone is not enough, and the measurement that showed it is the
 * reason this is two mechanisms rather than one. Driving the page with a
 * scripted scroll (0.8 viewport per step) left **16 of 82** mounted with zero
 * errors: IntersectionObserver reports the state it finds at DELIVERY time,
 * not every transition, so a card that enters and leaves the expanded root
 * between two deliveries is never reported. A reader flicking down the page
 * fast does the same thing, and would be left with blank frames that never
 * fill in — a defect that looks exactly like a slow network.
 *
 * So: the observer decides the ORDER (what you are looking at mounts first),
 * and an idle backfill decides the OUTCOME (everything mounts, in small
 * batches, whenever the browser has nothing better to do). The page therefore
 * always ends complete, and still does not pay for 82 components up front.
 */
function mountWhenSeen(nodes, entries) {
  if (nodes.length === 0) return;
  const total = nodes.length;
  let mounted = 0;
  document.body.dataset.miniatures = `0/${total}`;

  const pending = new Set(nodes);
  const claim = (node) => {
    if (!pending.has(node)) return null;
    pending.delete(node);
    return mountExample(node, entries).then(
      () => {
        mounted += 1;
        document.body.dataset.miniatures = `${mounted}/${total}`;
      },
      (error) => {
        // A miniature that cannot mount must not stall the counter: the count
        // is a progress signal, not a success claim, and a stuck one reads to
        // a screenshot pass as "still working" forever.
        console.warn('docs-site: miniature failed to mount', node.dataset.entry, error);
        mounted += 1;
        document.body.dataset.miniatures = `${mounted}/${total}`;
      },
    );
  };

  if (typeof IntersectionObserver === 'function') {
    const observer = new IntersectionObserver(
      (records) => {
        for (const record of records) {
          if (!record.isIntersecting) continue;
          observer.unobserve(record.target);
          void claim(record.target);
        }
      },
      { rootMargin: '100% 0px' },
    );
    for (const node of nodes) observer.observe(node);
  }

  /* The backfill. Small batches so a long task never blocks a scroll, and
     `requestIdleCallback` where it exists so it yields to anything real.
     `setTimeout` is the fallback -- Safari shipped rIC only recently, and a
     browser without it must still finish the page. */
  const BATCH = 4;
  const schedule =
    typeof requestIdleCallback === 'function'
      ? (fn) => requestIdleCallback(fn, { timeout: 500 })
      : (fn) => setTimeout(fn, 16);

  const backfill = () => {
    if (pending.size === 0) return;
    const batch = [...pending].slice(0, BATCH);
    void Promise.all(batch.map(claim)).then(() => schedule(backfill));
  };
  schedule(backfill);
}
