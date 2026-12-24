import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';

const safeText = (limit: number) => limitedText().max(limit).regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]*$/);

export const RENDERED_PAGE_LIMITS = Object.freeze({
  pages: 128,
  id: 128,
  label: 512,
  description: 2_048,
  imageUrl: 2_048,
  revision: 128,
});

export const renderedPageSchema = z.object({
  id: safeText(RENDERED_PAGE_LIMITS.id).min(1).describe('Stable host-owned id for this rendered item.'),
  kind: z.enum(['page', 'slide', 'image']).describe('Whether this render represents a document page, presentation slide, or image.'),
  label: safeText(RENDERED_PAGE_LIMITS.label).min(1).describe('Plain-text accessible label for this rendered item.'),
  description: safeText(RENDERED_PAGE_LIMITS.description).optional().describe('Optional plain-text description of the rendered content.'),
  imageUrl: safeText(RENDERED_PAGE_LIMITS.imageUrl).optional().describe('Optional relative or host-approved credential-free HTTPS image location.'),
}).strict();

export const renderedPagesSchema = z.array(renderedPageSchema).max(RENDERED_PAGE_LIMITS.pages).superRefine((pages, context) => {
  const ids = new Set<string>();
  pages.forEach((page, index) => {
    if (ids.has(page.id)) {
      context.addIssue({ code: 'custom', path: [index, 'id'], message: 'Page ids must be unique.' });
    }
    ids.add(page.id);
  });
});

export type RenderedPage = z.infer<typeof renderedPageSchema>;

export function validRenderedPages(value: unknown): readonly RenderedPage[] | undefined {
  const parsed = renderedPagesSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}
