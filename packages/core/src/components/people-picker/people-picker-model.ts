import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';

export const PEOPLE_QUERY_LIMIT = 256;
export const MAX_PEOPLE = 50;

export const requestIdSchema = wholeNumber().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const maxPeopleSchema = wholeNumber().min(1).max(MAX_PEOPLE);

const person = {
  id: limitedText().min(1).max(256).refine((value) => value.trim().length > 0).describe('Opaque directory key for this person. Never shown.'),
  name: limitedText().trim().min(1).max(160).describe('Full name. Shown, read out, and reduced to the avatar initials.'),
  detail: limitedText().trim().max(200).optional().describe('One short line under the name, such as an email address or a role.'),
  imageUrl: limitedText().max(2048).optional().describe('Optional picture; remote pictures follow aui-avatar host approval.'),
};
const personSchema = z.object(person);
const resultSchema = z.object({
  ...person,
  disabledReason: limitedText().trim().min(1).max(160).optional().describe('Why this person cannot be added, e.g. "Already on the project". Shown in the row; the row cannot be chosen.'),
});

const uniqueIds = (people: readonly { id: string }[]) => new Set(people.map(({ id }) => id)).size === people.length;

export const selectedSchema = z.array(personSchema).max(MAX_PEOPLE)
  .refine(uniqueIds, { message: 'Selected ids must be unique.' });
export const resultsSchema = z.array(resultSchema).max(MAX_PEOPLE)
  .refine(uniqueIds, { message: 'Result ids must be unique within one answer.' });

export type PeoplePickerPerson = z.infer<typeof personSchema>;
export type PeoplePickerResult = z.infer<typeof resultSchema>;

/** The next result a person can be moved to, skipping the ones in `blocked`; stops at each end. */
export function nextResult(
  results: readonly PeoplePickerResult[],
  blocked: (result: PeoplePickerResult) => boolean,
  activeId: string | undefined,
  step: -1 | 1,
): string | undefined {
  const open = results.filter((result) => !blocked(result));
  const index = open.findIndex((result) => result.id === activeId);
  if (index === -1) return (step === 1 ? open[0] : open.at(-1))?.id;
  return open.at(Math.max(0, Math.min(index + step, open.length - 1)))?.id;
}
