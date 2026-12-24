import { expect, it } from 'vitest';
import { DocumentBuilder, DocumentBuilderEntry } from '../../document-builder/document-builder.js';
import { SAMPLE_DOCUMENT } from '../../document-builder/document-model.js';
import { mountArtifactDraft } from './artifact-draft.js';
import { widgetConnections } from './widget-connection.js';

it('preserves a session edit when a new host result changes whether it can be edited', async () => {
  const shell = document.createElement('aui-surface-shell');
  shell.setAttribute('state', 'ready');
  const connection = new AbortController();
  widgetConnections.set(shell, {
    signal: connection.signal,
    canCallTools: () => false,
    callTool: () => Promise.resolve({}),
    canSendMessages: () => false,
    sendMessage: () => Promise.resolve(false),
    canShareContext: () => false,
    shareContext: () => Promise.resolve(),
    canComplete: () => false,
    complete: () => Promise.resolve(''),
    canOpenLinks: () => false,
    openLink: () => Promise.resolve(false),
    canShow: () => false,
    requestDisplayMode: (mode) => Promise.resolve(mode),
  });
  document.body.append(shell);

  try {
    const { tagName, props, events } = DocumentBuilderEntry;
    mountArtifactDraft({ id: 'document-draft', tagName, property: 'document', props, event: events.ChangeRequested });
    const editor = shell.querySelector(tagName);
    if (!(editor instanceof DocumentBuilder)) throw new Error('The document draft editor was not mounted.');

    const offer = (title: string, disabled?: boolean) => {
      const draft = { ...SAMPLE_DOCUMENT, design: { ...SAMPLE_DOCUMENT.design, title } };
      shell.dispatchEvent(new CustomEvent('aui-tool-result', {
        detail: { result: { structuredContent: { document: draft, state: 'ready', disabled } } },
      }));
    };
    offer('Original host draft');
    await editor.updateComplete;

    const edited = { ...SAMPLE_DOCUMENT, design: { ...SAMPLE_DOCUMENT.design, title: 'My session draft' } };
    editor.dispatchEvent(new CustomEvent(events.ChangeRequested.browserName, {
      detail: { document: edited, artifactContext: editor.artifactContext },
    }));
    await editor.updateComplete;

    offer('New host draft', true);
    await editor.updateComplete;
    expect(editor.document).toEqual(edited);
    expect(editor.disabled).toBe(true);
    expect(shell.querySelector('aui-button[label="Save session draft"]')?.hasAttribute('disabled')).toBe(true);

    offer('Newer host draft');
    await editor.updateComplete;
    expect(editor.document).toEqual(edited);
    expect(editor.disabled).toBe(false);
    expect(shell.querySelector('aui-button[label="Save session draft"]')?.hasAttribute('disabled')).toBe(false);
  } finally {
    connection.abort();
    shell.remove();
  }
});
