import * as z from 'zod';

export const RECIPE_PLACEMENTS = ['inline', 'pane', 'full-width'] as const;

const placementSchema = z.enum(RECIPE_PLACEMENTS);
const widthSchema = z.number().finite().positive();

export const recipeFitSchema = z.object({
  placements: z.array(placementSchema).min(1).refine(
    (placements) => new Set(placements).size === placements.length,
    'Placements must be unique.',
  ),
  minWidthPx: widthSchema.optional(),
}).strict();

export type RecipeFit = z.infer<typeof recipeFitSchema>;

export const surfaceContextSchema = z.object({
  placement: placementSchema,
  widthPx: widthSchema.optional(),
}).strict();

export type SurfaceContext = z.infer<typeof surfaceContextSchema>;
