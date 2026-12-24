import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';

const DESCRIPTION = 'Optional artifact and revision identity. The host must validate authorization and reject stale edits.';

/** Opaque host handles only: never provider IDs, URLs, credentials or content. */
export const artifactContextSchema = z.object({
  artifactId: limitedText().min(1).max(256).describe('Opaque host-owned artifact handle, independent of its display title.'),
  baseVersion: limitedText().min(1).max(256).describe('Opaque revision the proposed edit is based on. A draft revision does not imply a saved file.'),
  selectionId: limitedText().min(1).max(256).optional().describe('Optional host-owned selection anchor within this exact revision.'),
}).strict().describe(DESCRIPTION);

/** The `artifactContext` prop, described once for every entry that carries it. An optional schema does not take over the description of the one inside it. */
export const artifactContextProp = artifactContextSchema.optional().describe(DESCRIPTION);

export type ArtifactContext = z.infer<typeof artifactContextSchema>;

/** An invalid supplied context must never silently fall back to a legacy edit. */
export function validArtifactContext(value: unknown): value is ArtifactContext | undefined {
  return value === undefined || artifactContextSchema.safeParse(value).success;
}

export function artifactContextDetail(context: ArtifactContext | undefined): { artifactContext?: ArtifactContext } {
  return context === undefined ? {} : { artifactContext: { ...context } };
}
