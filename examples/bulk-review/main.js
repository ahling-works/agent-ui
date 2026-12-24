import '@ahling_dev/agent-ui-core/components/data-grid';

const documents = [
  { key: 'handoff', name: 'Service handoff' },
  { key: 'close', name: 'Monthly close' },
  { key: 'inventory', name: 'Inventory summary' },
  { key: 'access', name: 'Access checklist' },
];
const pageSize = 2;
const pageCount = Math.ceil(documents.length / pageSize);
const grid = document.querySelector('aui-data-grid');
const selectionCount = document.querySelector('#selection-count');
const pageStatus = document.querySelector('#page-status');
const selectPage = document.querySelector('#select-page');
const clear = document.querySelector('#clear');
const review = document.querySelector('#review');
const previous = document.querySelector('#previous');
const next = document.querySelector('#next');
const result = document.querySelector('#result');
const outcome = document.querySelector('#outcome');
const reviewStatus = document.querySelector('#review-status');
const retry = document.querySelector('#retry');

let page = 0;
let selected = new Set();
let failed = new Set();
const reviewed = new Set();
let inventoryUnavailable = true;

grid.columns = [
  { key: 'name', label: 'Document', kind: 'text', sortable: false },
  { key: 'status', label: 'Status', kind: 'badge', sortable: false },
];

function currentPage() {
  const start = page * pageSize;
  return documents.slice(start, start + pageSize);
}

function status(key) {
  if (reviewed.has(key)) return { value: 'Reviewed', tone: 'success' };
  if (failed.has(key)) return { value: 'Needs retry', tone: 'warning' };
  return { value: 'Pending' };
}

function renderPage() {
  grid.rows = currentPage().map((item) => ({ ...item, status: status(item.key) }));
  previous.setAttribute('aria-disabled', String(page === 0));
  next.setAttribute('aria-disabled', String(page === pageCount - 1));
  pageStatus.textContent = `Page ${page + 1} of ${pageCount}`;
  renderSelection();
}

function retryableSelection() {
  return [...failed].filter((key) => selected.has(key));
}

function renderSelection() {
  const visible = currentPage().filter(({ key }) => selected.has(key)).length;
  const elsewhere = selected.size - visible;
  const summary = `${selected.size} selected${elsewhere ? ` · ${elsewhere} on other pages` : ''}`;
  if (selectionCount.textContent !== summary) selectionCount.textContent = summary;
  grid.selectedKeys = [...selected];
  selectPage.setAttribute('aria-disabled', String(currentPage().every(({ key }) => reviewed.has(key) || selected.has(key))));
  for (const button of [clear, review]) button.setAttribute('aria-disabled', String(selected.size === 0));
  retry.hidden = retryableSelection().length === 0;
}

function changePage(step) {
  const nextPage = page + step;
  if (nextPage < 0 || nextPage >= pageCount) return;
  page = nextPage;
  renderPage();
}

function reviewDocuments(keys) {
  const succeeded = [];
  const rejected = [];
  for (const key of keys) {
    if (key === 'inventory' && inventoryUnavailable) {
      rejected.push(key);
      inventoryUnavailable = false;
    } else {
      succeeded.push(key);
    }
  }
  return { succeeded, rejected };
}

function showOutcome(message) {
  result.hidden = false;
  outcome.textContent = message;
  reviewStatus.textContent = message;
}

function submit(keys) {
  if (keys.length === 0) return;
  const { succeeded, rejected } = reviewDocuments(keys);
  for (const key of succeeded) {
    reviewed.add(key);
    selected.delete(key);
    failed.delete(key);
  }
  for (const key of rejected) failed.add(key);
  const stillPending = documents.filter(({ key }) => rejected.includes(key)).map(({ name }) => name);
  showOutcome(stillPending.length
    ? `${succeeded.length} marked reviewed. Could not review ${stillPending.join(', ')}.`
    : `${succeeded.length} marked reviewed.`);
  renderPage();
}

function onAvailableClick(button, action) {
  button.addEventListener('click', () => {
    if (button.hidden || button.getAttribute('aria-disabled') === 'true') return;
    action();
  });
}

grid.addEventListener('aui-selection-change', ({ detail }) => {
  const rejected = detail.keys.find((key) => reviewed.has(key));
  selected = new Set(detail.keys.filter((key) => !reviewed.has(key)));
  if (rejected) {
    const item = documents.find(({ key }) => key === rejected);
    showOutcome(`${item.name} is already reviewed.`);
  }
  renderSelection();
});
onAvailableClick(selectPage, () => {
  for (const { key } of currentPage()) {
    if (!reviewed.has(key)) selected.add(key);
  }
  renderSelection();
});
onAvailableClick(clear, () => {
  selected.clear();
  renderSelection();
});
onAvailableClick(review, () => submit([...selected]));
onAvailableClick(retry, () => {
  submit(retryableSelection());
  if (retry.hidden) outcome.focus();
});
onAvailableClick(previous, () => changePage(-1));
onAvailableClick(next, () => changePage(1));
renderPage();
