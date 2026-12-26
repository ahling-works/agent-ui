import type { CompositionNode } from '@ahling_dev/agent-ui-core/recipes';
import type { RecipeDraft } from './draft.js';
import { workflows } from './workflow-cases.js';

export { workflows };
export const activities = {
  reconcile: 'Compare records',
  inspect: 'Check completeness',
  plan: 'Plan work',
  analyze: 'Analyze trends',
  organize: 'Organize information',
  brief: 'Draft a handoff',
} as const;

export type Workflow = {
  readonly id: string;
  readonly kind: keyof typeof activities;
  readonly industry: string;
  readonly role: string;
  readonly name: string;
  readonly task: string;
  readonly output: string;
  readonly review: string;
  readonly keywords: string;
  readonly sample: string;
  readonly sources: readonly { readonly label: string; readonly value: string }[];
  readonly finding: string;
};

export type WorkflowFilters = { readonly query?: string; readonly industry?: string; readonly kind?: string };
export const industries = [...new Set(workflows.map(w => w.industry))].sort();

const aliases: Record<string, string> = {
  Healthcare: 'health care hospital medical', Logistics: 'warehousing distribution supply chain',
  Accounting: 'finance bookkeeping CPA', Construction: 'general contractor builder',
  Engineering: 'civil geotech CMT', Agriculture: 'farming farms',
  'Field services': 'skilled trades', 'Legal services': 'law lawyer',
  'Human resources': 'HR people operations', Technology: 'software tech',
  Education: 'school university teaching', 'Financial services': 'banking finance',
  Government: 'public sector municipal', 'Real estate': 'property management',
  Manufacturing: 'factory production', Hospitality: 'hotel lodging',
};

function normalize(text: string): string {
  return text.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

const index = workflows.map(w => ({
  w,
  text: normalize([w.industry, aliases[w.industry], w.role, w.name, w.kind, activities[w.kind], w.task,
    w.output, w.keywords, ...w.sources.map(s => s.label)].join(' ')),
}));

/** Match every search term across fields. Never loosen a filter silently. */
export function filterWorkflows({ query = '', industry = '', kind = '' }: WorkflowFilters): Workflow[] {
  const words = normalize(query).split(' ').filter(Boolean);
  if (query.trim() && !words.length) return [];
  return index.filter(({ w, text }) =>
    (!industry || w.industry.toLowerCase() === industry.toLowerCase()) &&
    (!kind || w.kind === kind) &&
    words.every(word => word.length < 3 ? text.split(' ').includes(word) : text.includes(word)),
  ).map(({ w }) => w);
}

const part = (id: string, component: string, props: CompositionNode['props'], children?: CompositionNode[]): CompositionNode =>
  ({ id, component, props: { state: 'ready', ...props }, ...(children ? { children } : {}) });

/** Studio and the gallery compose the same tree. No host action or permission is embedded in a sample. */
export function workflowDraft(w: Workflow, options: { missing?: number; finding?: string } = {}): RecipeDraft {
  const missing = options.missing === undefined ? undefined : w.sources[options.missing];
  const sources = w.sources.map(({ label, value }, i) => ({ label, value: i === options.missing ? 'Unavailable' : value }));
  const header = part('case', 'RecordHeader', {
    title: w.sample, meta: w.role, label: 'Sample case', headingLevel: '3',
  });
  const facts = part('facts', 'FactGrid', {
    label: 'Source details', facts: sources.map(({ label, value }, i) => ({ id: 'source-' + i, term: label, value })),
  });
  const table = part('records', 'DataGrid', {
    label: w.kind === 'organize' ? 'Source index' : 'Source comparison',
    columns: [{ key: 'source', label: 'Source' }, { key: 'value', label: 'Record' }],
    rows: sources.map(({ label, value }) => ({ source: label, value })),
  });
  const finding = part('finding', 'Text', { text: options.finding || w.finding });
  const note = (title: string) => part('proposal', 'Callout', { title, tone: 'agent' }, [finding]);
  const review = part('review', 'Text', { text: 'For review · ' + w.review, tone: 'muted' });
  function body(): CompositionNode[] {
    if (missing) {
      return [facts, part('blocked', 'Callout', { title: 'Source unavailable', tone: 'caution' }, [
        part('reason', 'Text', { text: 'Restore “' + missing.label + '” before reviewing this draft.' }),
      ])];
    }
    switch (w.kind) {
      case 'reconcile': return [table, note('Difference to review'), review];
      case 'plan': return [part('plan', 'Card', { heading: 'Proposed plan', variant: 'soft' }, [finding]), facts, review];
      case 'brief': return [part('draft', 'Card', { heading: 'Draft handoff', variant: 'outline' }, [finding]),
        part('context', 'Section', { label: 'Background' }, [facts]), review];
      case 'analyze': return [note('Observation'), table, review];
      case 'organize': return [table, part('index', 'Card', { heading: 'Suggested grouping' }, [finding]), review];
      case 'inspect': return [part('evidence', 'Card', { heading: 'Intake checklist', variant: 'outline' }, [facts]),
        note('Completeness check'), review];
    }
  }
  return {
    name: w.id, title: w.name, category: w.kind, summary: w.task,
    whenToUse: [w.industry + ' · ' + w.role + ' · ' + w.output, w.review],
    root: part('root', 'Stack', { direction: 'column', gap: '4' }, [header, ...body()]),
  };
}
