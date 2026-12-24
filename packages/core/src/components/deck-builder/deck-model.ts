import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';

const text = limitedText().max(512).regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]*$/);

export const deckSchema = z.object({
  title: text.min(1).refine(value => value.trim().length > 0),
  slides: z.array(z.object({ heading: text, lines: z.array(text).max(32) }).strict()).min(1).max(64),
}).strict();

export type DeckDraft = z.infer<typeof deckSchema>;
export type DeckSlide = DeckDraft['slides'][number];

export function validDeck(value: unknown): DeckDraft | undefined {
  const parsed = deckSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const d = parsed.data;
  if (JSON.stringify(d).length > 1048576) return undefined;
  return d;
}

export const SAMPLE_DECK: DeckDraft = deckSchema.parse({
  title: 'Quarterly business review',
  slides: [
    { heading: 'Executive summary', lines: ['The team delivered the agreed milestones.', 'Illustrative content for the deck preview.'] },
    { heading: 'Results', lines: ['Revenue grew across every region.'] },
    { heading: 'Next steps', lines: ['Confirm priorities with each workstream owner.'] },
  ],
});
