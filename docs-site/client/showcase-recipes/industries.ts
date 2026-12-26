import '../../../packages/core/dist/components/stack/stack.js';
import '../../../packages/core/dist/components/record-header/record-header.js';
import '../../../packages/core/dist/components/fact-grid/fact-grid.js';
import '../../../packages/core/dist/components/data-grid/data-grid.js';
import '../../../packages/core/dist/components/card/card.js';
import '../../../packages/core/dist/components/callout/callout.js';
import '../../../packages/core/dist/components/section/section.js';
import '../../../packages/core/dist/components/text/text.js';
import { getCatalog } from '../../../packages/core/dist/index.js';
import { CUSTOM_RECIPE_SCHEMA_VERSION, type CompositionNode } from '../../../packages/core/dist/recipes/composition.js';
import { activities, filterWorkflows, industries, workflowDraft, type Workflow } from '../../../packages/studio/dist/draft/workflows.js';

const tags = new Map(getCatalog().map(entry => [entry.name, entry.tagName]));
function mount(node: CompositionNode): HTMLElement {
  const tag = tags.get(node.component);
  if (!tag) throw new Error('Unregistered component ' + node.component);
  const element = document.createElement(tag);
  Object.assign(element, node.props);
  for (const child of node.children ?? []) element.append(mount(child));
  return element;
}

const paths = {
  reconcile: 'M3 7h17m-5-5 5 5-5 5M21 17H4m5-5-5 5 5 5',
  analyze: 'M4 19V9m6 10V5m6 14v-7m5 7H2',
  plan: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 15h3',
  inspect: 'M4 4h16v16H4zM8 12l3 3 6-6',
  organize: 'M3 6h7l2 3h9v11H3zM3 12h18',
  brief: 'M4 3h11l5 5v13H4zM14 3v6h6M8 13h8m-8 4h5',
};
function icon(kind: Workflow['kind']) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [key, value] of Object.entries({ viewBox: '0 0 24 24', width: '36', height: '36',
    'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linejoin': 'round' })) {
    svg.setAttribute(key, value);
  }
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', paths[kind]);
  svg.append(path);
  return svg;
}

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const theme = el<HTMLSelectElement>('theme');
theme.value = document.documentElement.dataset.theme || 'system';
theme.onchange = () => { document.documentElement.dataset.theme = theme.value; };
const query = el<HTMLInputElement>('query');
const industry = el<HTMLSelectElement>('industry');
const kind = el<HTMLSelectElement>('kind');
const source = el<HTMLSelectElement>('source');
const detail = document.querySelector<HTMLElement>('.detail')!;
const explorer = document.querySelector<HTMLElement>('.explorer')!;
const results = el('results');
const editor = el<HTMLFormElement>('editor');
const finding = el<HTMLTextAreaElement>('finding');
const code = el<HTMLTextAreaElement>('code');
const edits = new Map<string, string>();
let current: Workflow | undefined;
let data = '';
let matches: Workflow[] = [];
el('coverage').textContent = industries.length + ' industries · ' + filterWorkflows({}).length + ' workflows';
for (const name of industries) industry.add(new Option(name, name));
for (const [id, title] of Object.entries(activities)) kind.add(new Option(title, id));

function edit(show: boolean) {
  el('edit').setAttribute('aria-expanded', String(show));
  editor.hidden = !show;
  if (show && current) {
    finding.value = edits.get(current.id) ?? current.finding;
    finding.setCustomValidity('');
    finding.focus();
  }
}

function preview() {
  if (!current) return;
  edit(false);
  const blocked = source.value !== '';
  const draft = workflowDraft(current, blocked ? { missing: Number(source.value) } : { finding: edits.get(current.id) ?? current.finding });
  el('stage').replaceChildren(mount(draft.root));
  el<HTMLButtonElement>('edit').disabled = blocked;
  el('output').textContent = blocked ? 'Waiting for the missing source' : current.output;
  el('message').textContent = blocked ? 'The finding is withheld until all sources are available.' : '';
  data = JSON.stringify({ schemaVersion: CUSTOM_RECIPE_SCHEMA_VERSION, ...draft }, null, 2);
  code.value = JSON.stringify({ title: draft.title, root: draft.root }, null, 2);
}

function select(w: Workflow, open: boolean) {
  current = w;
  explorer.toggleAttribute('data-detail', open);
  detail.hidden = false;
  for (const row of results.querySelectorAll('button')) row.setAttribute('aria-current', String(row.value === w.id));
  el('name').textContent = w.name;
  el('context').textContent = w.industry + ' · ' + activities[w.kind];
  el('task').textContent = w.task;
  source.replaceChildren(new Option('All sources available', ''), ...w.sources.map((s, i) => new Option('Missing · ' + s.label, String(i))));
  el<HTMLDetailsElement>('inspect').open = false;
  preview();
}

function browse(id = '', open = false) {
  matches = filterWorkflows({ query: query.value, industry: industry.value, kind: kind.value });
  el('count').textContent = matches.length === 1 ? '1 workflow' : matches.length + ' workflows';
  el('no-results').hidden = !!matches.length;
  results.replaceChildren(...matches.map(w => {
    const row = document.createElement('button');
    const text = document.createElement('span');
    const name = document.createElement('strong');
    const role = document.createElement('small');
    name.textContent = w.name;
    role.textContent = w.industry + ' · ' + w.role;
    text.append(name, role);
    row.append(icon(w.kind), text);
    row.type = 'button';
    row.value = w.id;
    row.onclick = () => {
      if (location.hash !== '#' + w.id) history.pushState(null, '', '#' + w.id);
      select(w, true);
      if (matchMedia('(max-width: 49rem)').matches) el('name').focus();
    };
    return row;
  }));
  results.scrollTop = 0;
  const target = matches.find(w => w.id === id);
  current = target ?? matches[0];
  if (current) select(current, !!target && open);
  else {
    detail.hidden = true;
    explorer.removeAttribute('data-detail');
    el('stage').replaceChildren();
    code.value = data = '';
  }
}

function clearHash() {
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
}
function filter() {
  clearHash();
  browse();
}
query.oninput = industry.onchange = kind.onchange = filter;
el('clear').onclick = () => { query.value = industry.value = kind.value = ''; filter(); query.focus(); };
el('back').onclick = () => {
  clearHash();
  explorer.removeAttribute('data-detail');
  results.querySelector<HTMLButtonElement>('[aria-current=true]')?.focus();
};
source.onchange = preview;
el('edit').onclick = () => edit(editor.hidden);
el('cancel').onclick = () => { edit(false); el('edit').focus(); };
el('reset').onclick = () => {
  if (current) edits.delete(current.id);
  preview();
  el('edit').focus();
};
finding.oninput = () => finding.setCustomValidity('');
editor.onsubmit = e => {
  e.preventDefault();
  if (!current || source.value) return;
  const value = finding.value.trim();
  if (!value) { finding.setCustomValidity('Write a finding first.'); finding.reportValidity(); return; }
  edits.set(current.id, value);
  preview();
  el('message').textContent = 'Updated for this visit. Download the recipe to keep your edit.';
  el('edit').focus();
};
el('download').onclick = () => {
  if (!current) return;
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = current.id + '.recipe.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
el('copy').onclick = async () => {
  const value = code.value;
  try {
    await navigator.clipboard.writeText(value);
    if (code.value === value) el('message').textContent = 'Copied the current layout for open_recipe_builder.';
  } catch {
    if (code.value !== value) return;
    el<HTMLDetailsElement>('inspect').open = true;
    code.select();
    el('message').textContent = 'Select Copy to copy the highlighted Studio input.';
  }
};
function restore() {
  const id = location.hash.slice(1);
  if (id && !matches.some(w => w.id === id)) query.value = industry.value = kind.value = '';
  browse(id, true);
  const selected = results.querySelector<HTMLElement>('[aria-current=true]');
  if (selected && id) results.scrollTop = selected.offsetTop - results.offsetTop;
}
window.addEventListener('hashchange', restore);
restore();
