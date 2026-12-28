import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { getCatalog, resetCatalog } from '@ahling_dev/agent-ui-core';
import { rankRecipes } from '../../packages/core/src/mcp-server/search.js';
import { getRecipes, type Recipe } from '../../packages/core/src/recipes/index.js';
import { loadRealCatalog } from './load-real-components.js';

/**
 * Lists for one line of work that ship as recipes over RecordList.
 *
 * They differ in their words, not in how they look or behave, so none of them
 * is a component. A name that comes back as one fails here.
 */
const LISTS = [
  'AccessReview', 'AutomationRun', 'BudgetVariance', 'CarePlan', 'ClauseReview', 'DataQualityReport',
  'DecisionLogPanel', 'DeliveryProof', 'DocumentReview', 'EvidenceList', 'FormBuilder', 'HandoffBrief',
  'IntegrationHealth', 'InvoiceReview', 'JobsiteDailyLog', 'KnowledgeSearch', 'MatterOverview', 'MedicationList',
  'MeetingAgenda', 'NotificationPreferences', 'OrgDirectory', 'PatientSummary', 'PolicyAcknowledgment',
  'PortfolioOverview', 'ProjectStatus', 'PunchList', 'ResearchBrief', 'RoutePlan', 'SafetyChecklist',
  'ShipmentTracker', 'VitalsPanel', 'WorkOrderCard',
] as const;

const wordsOf = (name: string): string => name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
const kebab = (name: string): string => wordsOf(name).replaceAll(' ', '-');
const snake = (name: string): string => wordsOf(name).replaceAll(' ', '_');

/** What gets built, documented and published: the build list, the exports, the contracts, the Python SDK and the catalog records. */
const PUBLIC_FILES = [
  'scripts/package-config.mts',
  'docs-site/lib/categories.mts',
  'packages/core/package.json',
  'packages/core/src/index.ts',
  'packages/sdk/package.json',
  'packages/sdk/src/generated/components.ts',
  'contracts/typescript-public-api.json',
  'python/src/agent_ui/__init__.py',
  'python/src/agent_ui/components/__init__.py',
  'python/src/agent_ui/data/sdk-contract.json',
  'tools/guards/a11y-report.json',
  'tools/guards/catalog-snapshot.json',
];

/** Catches the class, its entry and props types, the folder name, the tag, the import path and the Python module. */
function mentions(text: string, name: string): boolean {
  return new RegExp(`\\b${name}(?![a-z])|['"]${kebab(name)}['"]|aui-${kebab(name)}(?![\\w-])|components/${kebab(name)}(?![\\w-])|\\b${snake(name)}\\b`).test(text);
}

describe('lists that ship as recipes', () => {
  let recipes: readonly Recipe[] = [];

  beforeAll(async () => {
    resetCatalog();
    await loadRealCatalog();
    recipes = await getRecipes();
  }, 30_000);

  it('are 32 different lists', () => {
    expect(new Set(LISTS).size).toBe(32);
  });

  it('are not components in the catalog or the source', () => {
    const inCatalog = getCatalog().flatMap(({ name, tagName }) => [name, tagName]);
    const inSource = readdirSync('packages/core/src/components');
    const inPython = readdirSync('python/src/agent_ui/components');
    expect(inCatalog.length).toBeGreaterThan(0);
    const taken = new Set([...inCatalog, ...inSource, ...inPython]);
    const back = LISTS.filter((name) => [name, `aui-${kebab(name)}`, kebab(name), `${snake(name)}.py`].some((form) => taken.has(form)));
    expect(back, 'ship these as recipes over RecordList, not as components').toEqual([]);
  });

  it.each(PUBLIC_FILES)('are not named in %s', (file) => {
    const text = readFileSync(file, 'utf8');
    expect(LISTS.filter((name) => mentions(text, name))).toEqual([]);
  });

  it.each(LISTS)('%s is the first recipe found by its plain name and is built on RecordList', (name) => {
    expect(rankRecipes(recipes, wordsOf(name))[0]?.name).toBe(kebab(name));
    expect(recipes.find((recipe) => recipe.name === kebab(name))?.uses).toContain('aui-record-list');
  });

  it('would notice every form a name can be published in', () => {
    const forms = ['class PunchList {', "'punch-list'", 'PunchListEntry', 'PunchListProps', '"aui-punch-list"', './components/punch-list', 'from .punch_list import'];
    expect(forms.filter((form) => !mentions(form, 'PunchList'))).toEqual([]);
    expect(mentions('EvidenceListing', 'EvidenceList')).toBe(false);
  });
});
