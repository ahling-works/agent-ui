# Bulk review across pages

The [bulk review example](../../examples/bulk-review/main.js) lets you select
records across pages and retry the ones that could not be marked reviewed.
The example uses local sample data. No network request or persistence runs.

Build it after installing the workspace dependencies.

```sh
pnpm build:packages
node examples/bulk-review/build.mjs
```

Open `examples/bulk-review/dist/index.html`. Select the first page, move to
the second page, and select **Inventory summary**. The count shows three
selected, with two on another page. Choose **Mark selected reviewed**. The
example marks the two first-page documents reviewed and leaves Inventory
summary selected. **Retry failed items** handles only Inventory summary.

`DataGrid` receives a page in `rows`, a stable key field in `rowKey`, and all
selected keys in `selectedKeys`. In `aui-selection-change`, use `detail.keys`
for cross-page selection. `detail.indexes` describes only the visible page.
The host can use the grid's continuation API when it needs to fetch pages.

Keep page-scoped selection and global clearing distinct. When a batch
partially succeeds, remove completed keys and keep failed keys available for
retry. Describe the scope and outcome in text, including which records still
need attention. Hosts retain responsibility for validation, authorization, and
deduplicating requests. Use the [consent boundary](consent-boundary.md) when an
action requires product consent.
