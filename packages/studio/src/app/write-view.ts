import { html, nothing, type TemplateResult } from 'lit';
import type { Field } from './fields.js';
import { icon } from './icons.js';
import { canWrite, fieldsToWrite } from './write-prompt.js';
import type { Writable, Writer } from './writer.js';

/** The buttons that write settings: one for the whole panel, and one beside each field. */

export type FieldWriting = {
  readonly can: (field: Field) => boolean;
  readonly busy: (name: string) => boolean;
  readonly run: (name: string) => void;
};

export function fieldWriting(writer: Writer, target: Writable): FieldWriting {
  const state = writer.stateFor(target.key);
  return {
    can: canWrite,
    busy: (name) => state.kind === 'writing' && state.names.has(name),
    run: (name) => void writer.write(target, name),
  };
}

export function writeBar(writer: Writer, target: Writable, undo: () => void): TemplateResult | typeof nothing {
  if (fieldsToWrite(target.fields, target.values() ?? {}).length === 0) return nothing;
  const state = writer.stateFor(target.key);
  const writing = state.kind === 'writing';
  return html`<div class="write-bar">
    ${writing
      ? html`<button class="text-button" type="button" @click=${() => writer.stop()}>${icon('stop')}Stop</button><span class="quiet" role="status">Writing…</span>`
      : html`<button class="text-button" type="button" @click=${() => void writer.write(target)}>${icon('write')}Write with AI</button>`}
    ${'message' in state && (state.kind === 'told' || writer.canUndo) ? html`<span class="quiet" role="status">${state.message}</span>` : nothing}
    ${writer.canUndo && state.kind === 'written' ? html`<button class="link" type="button" @click=${undo}>Undo</button>` : nothing}
  </div>`;
}
