/** What the builder needs from the app it is shown in. The build wires the real one in. */

export type ToolAnswer = { readonly isError?: boolean; readonly structuredContent?: unknown; readonly content?: readonly unknown[] };

export type DisplayMode = 'inline' | 'fullscreen' | 'pip';

export type BuilderHost = {
  readonly callTool: (name: string, args: Readonly<Record<string, unknown>>) => Promise<ToolAnswer>;
  readonly canCallTools: () => boolean;
  readonly sendMessage: (text: string) => Promise<boolean>;
  readonly canSendMessages: () => boolean;
  readonly shareContext: (text: string) => Promise<void>;
  readonly canShareContext: () => boolean;
  readonly requestDisplayMode: (mode: DisplayMode) => Promise<DisplayMode>;
  readonly canShow: (mode: DisplayMode) => boolean;
  readonly signal: AbortSignal;
};

export type ToolResult =
  | { readonly ok: true; readonly value: Readonly<Record<string, unknown>> }
  | { readonly ok: false; readonly reason: 'unreachable' | 'refused'; readonly message: string };

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function firstText(content: readonly unknown[] | undefined): string {
  const block = content?.find((entry) => isRecord(entry) && typeof entry['text'] === 'string');
  return isRecord(block) ? String(block['text']) : 'The server could not do that.';
}

/** Tells "the server said no" apart from "the server did not answer", because only one is worth retrying. */
export async function callHostTool(host: BuilderHost, name: string, args: Readonly<Record<string, unknown>>): Promise<ToolResult> {
  if (!host.canCallTools()) return { ok: false, reason: 'unreachable', message: 'This app cannot reach the recipe server.' };
  try {
    const answer = await host.callTool(name, args);
    if (answer.isError) return { ok: false, reason: 'refused', message: firstText(answer.content) };
    return { ok: true, value: isRecord(answer.structuredContent) ? answer.structuredContent : {} };
  } catch {
    return { ok: false, reason: 'unreachable', message: 'The recipe server did not answer.' };
  }
}
