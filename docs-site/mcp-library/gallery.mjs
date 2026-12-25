import { createMcpAppHostPlan, MCP_APPS_PROTOCOL_VERSION } from '@ahling_dev/agent-ui-mcp-apps';
import { reviewQueueView, views } from '../../examples/mcp-workspace/views.mjs';
import { teams } from '../../examples/mcp-workspace/reviews.mjs';
import { embeddedWorkdayView, workdayPanes, workdayPaneTool, workdayResponse } from '../../examples/mcp-workspace/embedded-workday.mjs';

const stage = document.getElementById('mcp-app-stage');
const theme = document.getElementById('mcp-theme');
const grants = document.getElementById('mcp-access');
const status = document.getElementById('mcp-status');
const chooser = document.getElementById('mcp-app');
const filter = document.getElementById('mcp-app-filter');
const appCount = document.getElementById('mcp-app-count');
const appHeading = document.getElementById('mcp-selected-app');
const search = document.getElementById('mcp-search');
const query = document.getElementById('mcp-query');
const queryError = document.getElementById('mcp-query-error');
const description = document.getElementById('mcp-app-description');
const details = document.getElementById('mcp-app-details');
const resource = document.getElementById('mcp-resource');
const fallback = document.getElementById('mcp-text');
const fallbackAnswer = document.getElementById('mcp-answer');
const workdayLink = document.getElementById('mcp-workday-link');
const workdayRoute = document.getElementById('mcp-workday-route');
const searchView = views.find(view => view.name === 'find_review_documents');
let selected;
let mounted;
const recentAnswers = new Map();

function answer(text, props) {
  return { content: [{ type: 'text', text }], structuredContent: props };
}

function hostContext() {
  const computed = getComputedStyle(stage);
  const colors = Object.fromEntries([
    ['background-primary', '--aui-surface-base'], ['background-secondary', '--aui-surface-raised'],
    ['text-primary', '--aui-text'], ['text-secondary', '--aui-text-soft'], ['text-tertiary', '--aui-text-soft'],
    ['border-primary', '--aui-line-subtle'], ['border-secondary', '--aui-line-strong'],
  ].map(([key, token]) => [`--color-${key}`, computed.getPropertyValue(token).trim()]));
  return { theme: theme.value, displayMode: 'inline', styles: { variables: colors } };
}

function isInteractive(app) {
  return app.name === reviewQueueView.name || app.name === embeddedWorkdayView.name;
}

function approvedRead(app, message, mayRead) {
  if (!mayRead) return;
  const { name, arguments: args } = message.params ?? {};
  if (app.name === reviewQueueView.name && name === 'get_review_queue_count') {
    const team = args?.team;
    if (typeof team === 'string' && Object.hasOwn(teams, team)) return reviewQueueView.answer({ team });
  }
  if (app.name === embeddedWorkdayView.name && name === workdayPaneTool && typeof args?.pane === 'string') {
    return workdayResponse({ pane: args.pane });
  }
}

function showAnswer(app, result) {
  fallbackAnswer.textContent = result.content[0].text;
  const pane = app.name === embeddedWorkdayView.name
    ? workdayPanes.find(entry => entry.id === result.structuredContent.id)
    : undefined;
  workdayRoute.hidden = !pane;
  if (!pane) return;
  workdayLink.href = pane.website;
  workdayLink.textContent = 'Open the ' + pane.label + ' workflow example';
}

function showTextFallback() {
  stage.replaceChildren();
  announce('The app could not open. Read the text answer below.', true);
  fallback.open = true;
}

function announce(message, visible = false) {
  status.classList.toggle('sr-only', !visible);
  status.textContent = message;
}

function resultAnnouncement(app, mayRead) {
  if (app.name === reviewQueueView.name && !mayRead) return 'Team switching is off.';
  if (app.name === embeddedWorkdayView.name && !mayRead) return 'Workday view switching is off.';
  if (app.name !== searchView.name) return `${app.title} loaded.`;
  const count = app.props.results.length;
  return count === 0
    ? `No documents matched ${app.props.query}.`
    : `${count} matching ${count === 1 ? 'document' : 'documents'}.`;
}

function bootFrame(frame, app, plan, controller) {
  const send = data => frame.contentWindow?.postMessage({ jsonrpc: '2.0', ...data }, '*');
  const mayRead = isInteractive(app) && grants.checked;
  let ready = false;
  const deadline = setTimeout(showTextFallback, 5000);

  function initialize(id) {
    send({ id, result: {
      protocolVersion: MCP_APPS_PROTOCOL_VERSION,
      hostInfo: { name: 'Agent UI Kit browser preview', version: '0.14.0' },
      hostCapabilities: mayRead ? { serverTools: {} } : {},
      hostContext: hostContext(),
    } });
  }

  function showResult() {
    ready = true;
    clearTimeout(deadline);
    const initial = recentAnswers.get(app.name) ?? answer(app.text, app.props);
    send({ method: 'ui/notifications/tool-result', params: initial });
    announce(resultAnnouncement(app, mayRead));
  }

  function callAppTool(message) {
    const data = approvedRead(app, message, mayRead);
    if (!data) {
      send({ id: message.id, error: { code: -32601, message: 'This host did not grant that app action.' } });
      return;
    }
    const result = answer(data.text, data.props);
    recentAnswers.set(app.name, result);
    showAnswer(app, result);
    send({ id: message.id, result });
  }

  function receive(event) {
    if (event.source !== frame.contentWindow || event.origin !== 'null' || event.data?.jsonrpc !== '2.0') return;
    const { id, method, params } = event.data;
    const request = typeof id === 'string' || Number.isSafeInteger(id);
    switch (method) {
      case 'ui/initialize':
        if (request) initialize(id);
        break;
      case 'ui/notifications/initialized':
        showResult();
        break;
      case 'tools/call':
        if (ready && request) callAppTool(event.data);
        break;
      case 'ui/notifications/size-changed':
        if (ready && Number.isFinite(params?.height)) frame.style.height = `${Math.max(64, Math.min(720, params.height))}px`;
        break;
    }
  }

  window.addEventListener('message', receive, { signal: controller.signal });
  theme.addEventListener('change', () => {
    if (ready) send({ method: 'ui/notifications/host-context-changed', params: hostContext() });
  }, { signal: controller.signal });
  controller.signal.addEventListener('abort', () => {
    clearTimeout(deadline);
    if (ready) send({ id: 'gallery-teardown', method: 'ui/resource-teardown', params: {} });
  }, { once: true });
  frame.srcdoc = plan.document;
  stage.replaceChildren(frame);
}

async function mount(app) {
  mounted?.abort();
  const controller = new AbortController();
  mounted = controller;
  stage.hidden = false;
  stage.replaceChildren();
  announce(`Opening ${app.title}…`, true);
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]);
  try {
    const response = await fetch(`./${app.file}`, { signal });
    if (!response.ok) throw new Error('Missing app resource');
    const text = await response.text();
    if (controller.signal.aborted) return;
    const { uri, mimeType } = app.widget;
    const plan = createMcpAppHostPlan({ descriptor: app.widget, content: { uri, mimeType, text } });
    const frame = document.createElement('iframe');
    frame.title = app.title;
    frame.setAttribute('sandbox', plan.sandbox);
    frame.setAttribute('allow', plan.allow);
    bootFrame(frame, app, plan, controller);
  } catch {
    if (!controller.signal.aborted) showTextFallback();
  }
}

function clearQueryError() {
  query.removeAttribute('aria-invalid');
  query.setCustomValidity('');
  queryError.textContent = '';
}

function open(app) {
  selected = app;
  appHeading.textContent = app.title;
  appHeading.hidden = false;
  clearQueryError();
  search.hidden = app.name !== searchView.name;
  if (!search.hidden) query.value = app.query ?? searchView.sample.query;
  description.textContent = app.description;
  resource.textContent = app.widget.uri;
  details.hidden = false;
  grants.closest('label').hidden = !isInteractive(app);
  fallback.hidden = false;
  showAnswer(app, recentAnswers.get(app.name) ?? answer(app.text, app.props));
  void mount(app);
}

function submitSearch(event) {
  event.preventDefault();
  if (selected?.name !== searchView.name) return;
  const term = query.value.trim();
  if (!term) {
    const message = 'Enter a document name or ID.';
    query.setCustomValidity(message);
    query.setAttribute('aria-invalid', 'true');
    queryError.textContent = message;
    query.focus();
    return;
  }
  const { props, text } = searchView.answer({ query: term });
  open({ ...selected, query: term, props, text });
}

function showChoices(apps) {
  const term = filter.value.trim().toLowerCase();
  const groups = new Map();
  let count = 0;
  for (const app of apps) {
    const index = `${app.title} ${app.component ?? ''} ${app.name} ${app.description}`.toLowerCase();
    if (!index.includes(term)) continue;
    if (!groups.has(app.group)) {
      const group = document.createElement('optgroup');
      group.label = app.group;
      groups.set(app.group, group);
    }
    groups.get(app.group).append(new Option(app.title, app.name));
    count++;
  }
  const prompt = new Option(count ? 'Choose an app' : 'No apps match', '');
  prompt.disabled = true;
  chooser.replaceChildren(prompt, ...groups.values());
  chooser.value = selected?.name ?? '';
  if (chooser.selectedIndex < 0) chooser.selectedIndex = 0;
  chooser.disabled = count === 0;
  appCount.textContent = count === 0 ? 'No apps match.' : `${count} ${count === 1 ? 'app' : 'apps'}`;
}

async function start() {
  const response = await fetch('./apps.json');
  if (!response.ok) throw new Error('Missing app list');
  const apps = await response.json();
  if (!apps.length) throw new Error('No MCP apps were built');
  filter.addEventListener('input', () => showChoices(apps));
  chooser.addEventListener('change', () => {
    const app = apps.find(item => item.name === chooser.value);
    if (app) open(app);
  });
  grants.addEventListener('change', () => { if (selected) void mount(selected); });
  query.addEventListener('input', clearQueryError);
  search.addEventListener('submit', submitSearch);
  const pageTheme = getComputedStyle(document.documentElement).colorScheme;
  theme.value = pageTheme === 'dark' || pageTheme === 'light dark' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  stage.dataset.theme = theme.value;
  theme.addEventListener('change', () => { stage.dataset.theme = theme.value; });
  window.addEventListener('pagehide', event => { if (!event.persisted) mounted?.abort(); });
  filter.disabled = false;
  const requestedApp = new URLSearchParams(window.location.search).get('app');
  open(apps.find(app => app.name === requestedApp) ?? apps[0]);
  showChoices(apps);
}

void start().catch(() => { announce('The app list could not load. Reload the page to retry.', true); });
