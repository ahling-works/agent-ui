import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';

export const COMBOBOX_QUERY_LIMIT = 256;

export const requestIdSchema = wholeNumber().nonnegative().max(Number.MAX_SAFE_INTEGER);
const optionSchema = z.object({
  value: limitedText().min(1).max(256).refine((value) => value.trim().length > 0).describe('Opaque choice key.'),
  label: limitedText().trim().min(1).max(256).describe('Visible and accessible option name.'),
  disabled: z.boolean().optional().describe('Whether this option is unavailable.'),
});
const querySchema = limitedText().max(COMBOBOX_QUERY_LIMIT);
const request = { requestId: requestIdSchema, query: querySchema };

const optionsSchema = z.array(optionSchema).max(50)
  .refine((options) => new Set(options.map(({ value }) => value)).size === options.length, {
    message: 'Option values must be unique within a result.',
  });

export const resultSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('loading'), ...request }),
  z.object({ kind: z.literal('error'), ...request }),
  z.object({ kind: z.literal('ready'), ...request, options: optionsSchema }),
]);

export type ComboboxOption = z.infer<typeof optionSchema>;
export type ComboboxResult = z.infer<typeof resultSchema>;

export function nextOption(
  options: readonly ComboboxOption[],
  activeValue: string | undefined,
  step: -1 | 1,
): string | undefined {
  const enabled = options.filter((option) => !option.disabled);
  const index = enabled.findIndex((option) => option.value === activeValue);
  if (index === -1) return (step === 1 ? enabled[0] : enabled.at(-1))?.value;
  const target = Math.max(0, Math.min(index + step, enabled.length - 1));
  return enabled.at(target)?.value;
}
