import { defineRecipe } from '../define.js';

/**
 * Dashboard — Headline numbers, a trend, and the records behind them.
 */
export const recipe = defineRecipe({
  name: "dashboard",
  title: "Dashboard",
  summary: "Headline numbers, a trend, and the records behind them.",
  group: "application",
  category: "data",
  uses: [
    "aui-chart",
    "aui-data-grid",
    "aui-grid",
    "aui-heading",
    "aui-section",
    "aui-stack",
    "aui-stat-tile"
  ],
  variants: [
    {
      name: 'default',
      fit: { placements: ['pane', 'full-width'], minWidthPx: 560 },
      html: `
<aui-stack id="root">
  <aui-heading id="title"></aui-heading>
  <aui-grid id="tiles">
    <aui-stat-tile id="active"></aui-stat-tile>
    <aui-stat-tile id="churn"></aui-stat-tile>
  </aui-grid>
  <aui-section id="activity">
    <aui-stack id="activity-content">
      <aui-heading id="activity-title"></aui-heading>
      <aui-chart id="trend"></aui-chart>
      <aui-data-grid id="accounts"></aui-data-grid>
    </aui-stack>
  </aui-section>
</aui-stack>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "direction": "column",
        "gap": "4"
      },
      "title": { "text": "Account overview", "headingLevel": "h2", "rank": "page", "state": "ready" },
      "activity": { "label": "Activity and accounts", "state": "ready" },
      "activity-content": { "gap": "3", "state": "ready" },
      "activity-title": { "text": "Activity and accounts", "headingLevel": "h3", "rank": "section", "state": "ready" },
      "tiles": {
        "state": "ready",
        "columns": "2",
        "gap": "3"
      },
      "active": {
        "label": "Active accounts",
        "value": "1,204",
        "delta": 3.2,
        "polarity": "up-is-good",
        "caption": "vs last week",
        "state": "ready"
      },
      "churn": {
        "label": "Churn",
        "value": "1.1%",
        "delta": -0.3,
        "polarity": "up-is-bad",
        "caption": "vs last week",
        "state": "ready"
      },
      "trend": {
        "kind": "line",
        "label": "Weekly sessions",
        "categories": [
          "Mon",
          "Tue",
          "Wed",
          "Thu",
          "Fri"
        ],
        "series": [
          {
            "name": "Sessions",
            "values": [
              120,
              132,
              101,
              134,
              190
            ]
          }
        ],
        "state": "ready"
      },
      "accounts": {
        "columns": [
          {
            "key": "name",
            "label": "Account"
          },
          {
            "key": "status",
            "label": "Status",
            "kind": "badge"
          }
        ],
        "rows": [
          {
            "name": "Acme Corp",
            "status": "Active"
          },
          {
            "name": "Globex",
            "status": "Trial"
          }
        ],
        "label": "Accounts",
        "state": "ready"
      },
      },
    },
    {
      name: 'chat-summary',
      fit: { placements: ['inline'] },
      html: `<aui-stack id="root">
  <aui-heading id="title"></aui-heading>
  <aui-stat-tile id="active"></aui-stat-tile>
  <aui-stat-tile id="churn"></aui-stat-tile>
</aui-stack>`,
      data: {
        root: { state: 'ready', direction: 'column', gap: '3' },
        title: { text: 'Account summary', headingLevel: 'h2', rank: 'subsection', state: 'ready' },
        active: { label: 'Active accounts', value: '1,204', delta: 3.2, polarity: 'up-is-good', caption: 'Sample data · vs last week', state: 'ready' },
        churn: { label: 'Churn', value: '1.1%', delta: -0.3, polarity: 'up-is-bad', caption: 'Sample data · vs last week', state: 'ready' },
      },
    },
  ],
  states: [
    "ready",
    "loading"
  ],
  whenToUse: [
    "Use for a landing overview combining headline numbers, a trend and the records behind them.",
    "Use chat-summary for a narrow inline result, including the Agent Workbench recipe gallery."
  ],
});
