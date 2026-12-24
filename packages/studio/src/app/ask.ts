import type { BuilderHost } from './host.js';
import { copyText } from './clipboard.js';

/** Passing a request to the assistant in the chat around the builder. */

export type AskStatus =
  | { readonly kind: 'idle' }
  | { readonly kind: 'sending' }
  | { readonly kind: 'waiting'; readonly since: number }
  | { readonly kind: 'copied' }
  | { readonly kind: 'failed' };

export type AskAbout = {
  readonly draftId: string;
  readonly title: string;
  readonly selected?: { readonly id: string; readonly label: string } | undefined;
};

/** The request first, because it appears in the chat as the person's own message. */
export function askMessage(request: string, { draftId, title, selected }: AskAbout): string {
  const recipe = title.trim() ? `the open recipe "${title.trim()}"` : 'the open recipe';
  const part = selected ? `, about its ${selected.label.toLowerCase()} (${selected.id})` : '';
  return `${request.trim()}\n\nThis is for ${recipe}${part}. Change it with edit_recipe_draft, draft ${draftId}.`;
}

export async function ask(host: BuilderHost, request: string, about: AskAbout, now: () => number): Promise<AskStatus> {
  const message = askMessage(request, about);
  if (host.canSendMessages()) {
    const sent = await host.sendMessage(message).catch(() => false);
    if (sent) return { kind: 'waiting', since: now() };
  }
  return (await copyText(message)) ? { kind: 'copied' } : { kind: 'failed' };
}

export function askHint(status: AskStatus): string | undefined {
  switch (status.kind) {
    case 'sending': return 'Sending to the chat…';
    case 'waiting': return 'Sent to the chat. The change will show up here.';
    case 'copied': return 'This app can’t send to the chat, so your request was copied. Paste it there.';
    case 'failed': return 'This app can’t send to the chat. Ask there instead, and the change will show up here.';
    case 'idle': return undefined;
  }
}
