import type { DisplayMode } from '../host-protocol.js';

type ToolAnswer = {
  readonly isError?: boolean;
  readonly structuredContent?: unknown;
  readonly content?: readonly unknown[];
};

export type CompletionRequest = {
  readonly system: string;
  readonly text: string;
  readonly maxTokens: number;
  readonly signal: AbortSignal;
};

type WidgetTools = {
  readonly callTool: (name: string, args: Readonly<Record<string, unknown>>) => Promise<ToolAnswer>;
  readonly canCallTools: () => boolean;
  /** Posts into the conversation as the person. Resolves to whether the host took it. */
  readonly sendMessage: (text: string) => Promise<boolean>;
  readonly canSendMessages: () => boolean;
  /** Tells the model what is on screen without posting a message. */
  readonly shareContext: (text: string) => Promise<void>;
  readonly canShareContext: () => boolean;
  /** One answer from the app's own model, without a message in the conversation. */
  readonly complete: (request: CompletionRequest) => Promise<string>;
  readonly canComplete: () => boolean;
  /** Opens a page outside the app. Resolves to whether the host did. */
  readonly openLink: (url: string) => Promise<boolean>;
  readonly canOpenLinks: () => boolean;
  readonly requestDisplayMode: (mode: DisplayMode) => Promise<DisplayMode>;
  readonly canShow: (mode: DisplayMode) => boolean;
};

/** Makes negotiated host access available without adding to HostBridge's public API. */
export const widgetTools = new WeakMap<object, WidgetTools>();

export type WidgetConnection = WidgetTools & { readonly signal: AbortSignal };

/** The existing widget connection, available to compositions built into the document. */
export const widgetConnections = new WeakMap<HTMLElement, WidgetConnection>();
