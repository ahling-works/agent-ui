import type { RecipeA2UIPayload } from '@ahling_dev/agent-ui-core/recipes';

// The one SDK file that names A2UI messages. tools/guards/protocol-isolation.ts
// permits this path only, so wire vocabulary stays out of the rest of the package.

export type A2UIMessage = Readonly<Record<string, unknown>>;

/** The two messages that show a surface, in the order to send them. */
export type A2UIMessages = readonly [createSurface: A2UIMessage, updateComponents: A2UIMessage];

export function a2uiMessages({ createSurface, updateComponents }: RecipeA2UIPayload): A2UIMessages {
  return [createSurface, updateComponents];
}
