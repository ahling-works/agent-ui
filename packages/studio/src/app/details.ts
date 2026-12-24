import type { RecipeDraft } from '../draft/draft.js';
import type { DraftOperation } from '../draft/operations.js';
import type { Field } from './fields.js';
import type { Writable } from './writer.js';

/** What a recipe is called and when to reach for it, as settings like any other. */

export type DetailsEdit = Omit<Extract<DraftOperation, { op: 'set-details' }>, 'op'>;

const words = (name: string, label: string, help: string, maxLength: number, long: boolean): Field => ({ name, label, help, required: true, nullable: false, control: { kind: 'text', long, maxLength } });

export const DETAILS_FIELDS: readonly Field[] = [
  words('title', 'Name', 'Two to four words', 120, false),
  words('summary', 'What it shows', 'One sentence', 300, true),
  words('whenToUse', 'When to use it', 'One or two sentences that help someone choose this recipe over another', 500, true),
];

/** "Storage request!" is saved as storage-request.recipe.json. */
export function fileName(title: string): string {
  const name = title.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+|-+$/g, '');
  return name.slice(0, 64).replace(/-+$/, '');
}

/** Whether everything people choose a recipe by is filled in. */
export function isDescribed({ title, name, summary, whenToUse }: RecipeDraft): boolean {
  return title.trim() !== '' && name !== '' && summary.trim() !== '' && whenToUse.some((use) => use.trim() !== '');
}

export function detailsValues({ title, summary, whenToUse }: RecipeDraft): Readonly<Record<string, unknown>> {
  return { title, summary, whenToUse: whenToUse[0] ?? '' };
}

/** The name is the file, so renaming a saved recipe keeps the file it already has. */
export function detailsEdit(values: Readonly<Record<string, unknown>>, draft: RecipeDraft, savedName: string | undefined): DetailsEdit {
  const text = (name: string) => (typeof values[name] === 'string' ? values[name] : undefined);
  const [title, summary, use] = [text('title'), text('summary'), text('whenToUse')];
  return {
    ...(title === undefined ? {} : { title, ...(savedName ? {} : { name: fileName(title) }) }),
    ...(summary === undefined ? {} : { summary }),
    ...(use === undefined ? {} : { whenToUse: [use, ...draft.whenToUse.slice(1)] }),
  };
}

export function writableDetails(read: () => { readonly draft: RecipeDraft; readonly savedName: string | undefined }): Writable {
  return {
    key: 'details',
    about: 'the recipe itself, as it is listed for other people to choose from',
    fields: DETAILS_FIELDS,
    values: () => detailsValues(read().draft),
    accepts: (_name, value) => typeof value === 'string' && value !== '',
    toOperation: (values) => ({ op: 'set-details', ...detailsEdit(values, read().draft, read().savedName) }),
  };
}
