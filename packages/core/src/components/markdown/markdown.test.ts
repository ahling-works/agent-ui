import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';
import './markdown.js';
import { MARKDOWN_TEXT_LIMIT, MarkdownEntry, type Markdown } from './markdown.js';
import styles from './markdown.css?inline';

afterEach(() => clearLocaleContext(document));

async function mount(props: Partial<Markdown> = {}): Promise<Markdown> {
  const el = document.createElement('aui-markdown') as Markdown;
  Object.assign(el, { text: 'The first finding.', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const content = (el: Markdown) => el.shadowRoot!.querySelector<HTMLElement>('.content')!;
const announcement = (el: Markdown) => el.shadowRoot!.querySelector('.announcement')!.textContent;
const stateTitle = (el: Markdown) => el.shadowRoot!.querySelector('.state-title')?.textContent?.trim();

describe('Markdown element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('draws block and inline formatting as native elements', async () => {
    const el = await mount({
      text: '# Title\n\nSome **bold**, _italic_, ~~gone~~ and `code`.\n\n> quoted\n\n---\n\n1. one\n2. two\n   - nested',
    });
    const root = content(el);
    expect(root.querySelector('h2')?.textContent).toBe('Title');
    expect(root.querySelector('strong')?.textContent).toBe('bold');
    expect(root.querySelector('em')?.textContent).toBe('italic');
    expect(root.querySelector('del')?.textContent).toBe('gone');
    expect(root.querySelector('p code')?.textContent).toBe('code');
    expect(root.querySelector('blockquote p')?.textContent).toBe('quoted');
    expect(root.querySelector('hr')).not.toBeNull();
    expect(root.querySelectorAll('ol > li')).toHaveLength(2);
    expect(root.querySelector('ol > li > ul > li')?.textContent?.trim()).toBe('nested');
  });

  it('shows raw HTML as the characters it is and creates none of its elements', async () => {
    const hostile = '<img src=x onerror=alert(1)>\n\n<script>alert(1)</script> <a href="javascript:alert(1)">x</a>\n\n<iframe srcdoc="x"></iframe>';
    const el = await mount({ text: hostile });
    expect(content(el).querySelector('img, script, a, iframe')).toBeNull();
    expect(content(el).textContent).toContain('<img src=x onerror=alert(1)>');
    expect(content(el).textContent).toContain('<script>alert(1)</script>');
  });

  it('opens web and mail links outside the surface and says so', async () => {
    const el = await mount({ text: '[notes](https://example.invalid/notes) and <me@example.invalid>' });
    const links = [...content(el).querySelectorAll('a')];
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://example.invalid/notes',
      'mailto:me@example.invalid',
    ]);
    for (const link of links) {
      expect(link.target).toBe('_blank');
      expect(link.rel).toBe('noopener noreferrer');
      expect(link.getAttribute('referrerpolicy')).toBe('no-referrer');
      const note = el.shadowRoot!.getElementById(link.getAttribute('aria-describedby')!);
      expect(note?.textContent).toBe('Opens in your browser');
    }
  });

  it.each([
    '[x](javascript:alert(1))',
    '[x](JAVASCRIPT:alert(1))',
    '[x](data:text/html,<script>alert(1)</script>)',
    '[x](vbscript:msgbox)',
    '[x](file:///etc/passwd)',
    '[x](//example.invalid/path)',
    '[x](/relative)',
    '[x](https://user:secret@example.invalid/)',
    '<javascript:alert(1)>',
  ])('leaves only the words of a link whose target is unsafe: %s', async (text) => {
    const el = await mount({ text });
    expect(content(el).querySelector('a')).toBeNull();
    expect(content(el).textContent).toContain(text.startsWith('[x]') ? 'x' : '<javascript:alert(1)>');
  });

  it('never loads an image: it becomes a link carrying the alt text', async () => {
    const el = await mount({
      text: '![Revenue chart](https://example.invalid/chart.png) ![](https://example.invalid/b.png) ![local](data:image/png;base64,AAAA) ![mail](mailto:a@example.invalid)',
    });
    expect(el.shadowRoot!.querySelector('img, picture, object, embed')).toBeNull();
    const links = [...content(el).querySelectorAll('a')];
    expect(links.map((link) => link.textContent)).toEqual(['Image: Revenue chart', 'Image']);
    expect(links[0]!.getAttribute('href')).toBe('https://example.invalid/chart.png');
    expect(content(el).textContent).toBe('Image: Revenue chart Image Image: local Image: mail');
  });

  it('draws an image inside a link as the words of that one link', async () => {
    const el = await mount({ text: '[**![build](https://example.invalid/badge.svg)**](https://example.invalid/ci)' });
    const links = [...content(el).querySelectorAll('a')];
    expect(links.map((link) => [link.getAttribute('href'), link.textContent])).toEqual([
      ['https://example.invalid/ci', 'Image: build'],
    ]);
  });

  it('labels a code block with its language and keeps its content literal', async () => {
    const el = await mount({ text: '```ts\nconst a = "<b>**x**</b>";\n```\n\n    indented' });
    const blocks = [...content(el).querySelectorAll('.code')];
    expect(blocks).toHaveLength(2);
    expect(blocks[0]!.querySelector('.code-language')?.textContent).toBe('ts');
    expect(blocks[0]!.querySelector('pre code')?.textContent).toBe('const a = "<b>**x**</b>";');
    expect(blocks[0]!.querySelector('b, strong')).toBeNull();
    expect(blocks[1]!.querySelector('.code-language')).toBeNull();
    expect(blocks[1]!.querySelector('pre')?.hasAttribute('tabindex')).toBe(false);
  });

  it('draws a table with column headers, alignment and a named, focusable scroll region', async () => {
    const el = await mount({ text: '| Account | Seats | Risk |\n| :-- | --: | :-: |\n| Northwind | 420 | High |' });
    const region = content(el).querySelector<HTMLElement>('.table-scroll')!;
    expect(region.getAttribute('role')).toBe('region');
    expect(region.getAttribute('aria-label')).toBe('Table: Account, Seats, Risk');
    expect(region.tabIndex).toBe(0);
    const headers = [...region.querySelectorAll('th')];
    expect(headers.map((cell) => cell.getAttribute('scope'))).toEqual(['col', 'col', 'col']);
    expect(headers.map((cell) => cell.className)).toEqual(['align-start', 'align-end', 'align-center']);
    expect([...region.querySelectorAll('tbody td')].map((cell) => cell.textContent)).toEqual(['Northwind', '420', 'High']);
  });

  it('states a task item in words and draws no input', async () => {
    const el = await mount({ text: '- [x] Shipped\n- [ ] Pending' });
    expect(el.shadowRoot!.querySelector('input')).toBeNull();
    const items = [...content(el).querySelectorAll('li.task')];
    expect(items.map((item) => item.querySelector('.task-status')?.textContent?.trim())).toEqual(['Done:', 'To do:']);
    expect(items.map((item) => item.querySelector('.task-box')?.getAttribute('aria-hidden'))).toEqual(['true', 'true']);
    expect(items.map((item) => item.hasAttribute('data-checked'))).toEqual([true, false]);
  });

  it('renders a "#" heading at headingLevel and deeper ones below it, never past h6', async () => {
    const text = '# a\n## b\n### c\n#### d\n##### e\n###### f';
    const tags = (el: Markdown) => [...content(el).querySelectorAll('.heading')].map((node) => node.localName);
    const levels = (el: Markdown) => [...content(el).querySelectorAll('.heading')].map((node) => node.getAttribute('data-level'));

    const byDefault = await mount({ text });
    expect(tags(byDefault)).toEqual(['h2', 'h3', 'h4', 'h5', 'h6', 'h6']);

    const top = await mount({ text, headingLevel: 'h1' });
    expect(tags(top)).toEqual(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

    const nested = await mount({ text, headingLevel: 'h4' });
    expect(tags(nested)).toEqual(['h4', 'h5', 'h6', 'h6', 'h6', 'h6']);
    expect(levels(nested)).toEqual(['1', '2', '3', '4', '5', '6']);

    const invalid = await mount({ text: '# a', headingLevel: 'h9' as never });
    expect(tags(invalid)).toEqual(['h2']);
  });

  it('reads the heading level from its attribute', async () => {
    document.body.innerHTML = '<aui-markdown heading-level="h3"></aui-markdown>';
    const el = document.querySelector('aui-markdown') as Markdown;
    el.text = '# Title';
    await el.updateComplete;
    expect(content(el).querySelector('h3')?.textContent).toBe('Title');
  });

  it('shows the empty state for blank text when ready', async () => {
    const el = await mount({ text: ' \n\n ' });
    expect(el.shadowRoot!.querySelector('.content')).toBeNull();
    expect(stateTitle(el)).toBe('Nothing written here yet');
  });

  it('shows the error state for text that is not a string or is over the limit', async () => {
    const tooLong = await mount({ text: 'a'.repeat(MARKDOWN_TEXT_LIMIT + 1) });
    expect(tooLong.shadowRoot!.querySelector('.content')).toBeNull();
    expect(stateTitle(tooLong)).toBe('Could not show this content');

    const notText = await mount({ text: { toString: () => '<b>x</b>' } as never });
    expect(stateTitle(notText)).toBe('Could not show this content');

    const atLimit = await mount({ text: 'a'.repeat(MARKDOWN_TEXT_LIMIT) });
    expect(content(atLimit).textContent).toHaveLength(MARKDOWN_TEXT_LIMIT);
  });

  it('keeps partial content on screen while streaming, an unclosed fence as code so far', async () => {
    const el = await mount({ text: 'Run this:\n\n```sh\npnpm install', state: 'streaming' });
    expect(content(el).querySelector('.code pre code')?.textContent).toBe('pnpm install');
    expect(content(el).querySelector('.code-language')?.textContent).toBe('sh');
    expect(el.shadowRoot!.querySelector('.root')?.getAttribute('aria-busy')).toBe('true');
    expect(stateTitle(el)).toBe('Content in progress');

    el.text = 'Run this:\n\n```sh\npnpm install\npnpm build\n```\n\nDone.';
    el.state = 'ready';
    await el.updateComplete;
    expect(content(el).querySelector('.code pre code')?.textContent).toBe('pnpm install\npnpm build');
    expect(content(el).querySelector('.code + p')?.textContent).toBe('Done.');
    expect(el.shadowRoot!.querySelector('.root')?.hasAttribute('aria-busy')).toBe(false);
  });

  it('shows the designed block while loading or streaming with nothing received', async () => {
    const loading = await mount({ text: '', state: 'loading' });
    expect(loading.shadowRoot!.querySelector('.content')).toBeNull();
    expect(loading.shadowRoot!.querySelector('.state-skeleton .sk-line')).not.toBeNull();

    const streaming = await mount({ text: '', state: 'streaming' });
    expect(streaming.shadowRoot!.querySelector('.content')).toBeNull();
    expect(stateTitle(streaming)).toBe('Content in progress');
  });

  it('keeps the content received so far when the connection drops', async () => {
    const el = await mount({ text: 'Half of **the answer**', state: 'offline' });
    expect(content(el).querySelector('strong')?.textContent).toBe('the answer');
    expect(stateTitle(el)).toBe('Showing the content received so far');
  });

  describe('announcements', () => {
    it('does not announce content already present at mount', async () => {
      const el = await mount({ state: 'streaming' });
      expect(announcement(el)).toBe('');
    });

    it('coalesces appended words until a sentence boundary, as rendered words', async () => {
      const el = await mount({ text: 'Risk', state: 'streaming' });
      el.text = 'Risk is **concen';
      await el.updateComplete;
      expect(announcement(el)).toBe('');

      el.text = 'Risk is **concentrated**.';
      await el.updateComplete;
      expect(announcement(el)).toBe('is concentrated.');
    });

    it('flushes the unannounced tail when streaming completes', async () => {
      const el = await mount({ text: 'Risk', state: 'streaming' });
      el.text = 'Risk remains _concentrated_';
      await el.updateComplete;
      el.state = 'ready';
      await el.updateComplete;
      expect(announcement(el)).toBe('remains concentrated Content complete.');
    });

    it('announces completion alone when nothing is pending', async () => {
      const el = await mount({ text: 'Done.', state: 'streaming' });
      el.state = 'ready';
      await el.updateComplete;
      expect(announcement(el)).toBe('Content complete.');
    });

    it('does not announce text appended before streaming began', async () => {
      const el = await mount({ text: 'Risk' });
      el.text = 'Risk from the existing response';
      await el.updateComplete;
      el.state = 'streaming';
      await el.updateComplete;
      expect(announcement(el)).toBe('');
      el.text = 'Risk from the existing response. More.';
      await el.updateComplete;
      expect(announcement(el)).toBe('. More.');
    });

    it('says a large update arrived instead of reading it all', async () => {
      const el = await mount({ text: 'Start.', state: 'streaming' });
      el.text = `Start. ${'word '.repeat(80)}`;
      await el.updateComplete;
      expect(announcement(el)).toBe('A large update arrived. Read it in the content.');
    });

    it('says the content was revised when the text is replaced, not appended', async () => {
      const el = await mount({ text: 'First draft.', state: 'streaming' });
      el.text = 'Second draft.';
      await el.updateComplete;
      expect(announcement(el)).toBe('The content was revised.');
    });

    it('uses the locale context for its own words', async () => {
      setLocaleContext(document, {
        messages: ({ id, defaultMessage }) => (id === 'markdown.announcement.complete' ? 'Fertig.' : defaultMessage),
      });
      const el = await mount({ text: 'Done.', state: 'streaming' });
      el.state = 'ready';
      await el.updateComplete;
      expect(announcement(el)).toBe('Fertig.');
    });
  });

  it('stays responsive on pathological text at the limit', async () => {
    const started = performance.now();
    const el = await mount({ text: `${'> '.repeat(5000)}${'*'.repeat(40_000)}${'['.repeat(40_000)}` });
    expect(performance.now() - started).toBeLessThan(3000);
    expect(content(el).querySelectorAll('blockquote').length).toBeLessThanOrEqual(8);
  });
});

describe('Markdown catalog entry', () => {
  it('declares every required state with real copy', () => {
    for (const state of REQUIRED_STATES) expect(MarkdownEntry.states[state].title.length).toBeGreaterThan(0);
  });

  it('bounds the text it accepts', () => {
    const props = MarkdownEntry.props;
    expect(props.safeParse({ text: 'ok', state: 'ready' }).success).toBe(true);
    expect(props.safeParse({ text: 'a'.repeat(MARKDOWN_TEXT_LIMIT + 1), state: 'ready' }).success).toBe(false);
    expect(props.safeParse({ text: 'ok', headingLevel: 'h7', state: 'ready' }).success).toBe(false);
    expect(props.safeParse(MarkdownEntry.preview!.props).success).toBe(true);
  });

  it('forwards every prop to the element', () => {
    expect(MarkdownEntry.elementProperties?.map((property) => property.name)).toEqual(
      expect.arrayContaining(Object.keys(MarkdownEntry.props.shape)),
    );
  });

  it('never parses a prop as HTML', () => {
    const source = readFileSync(join(import.meta.dirname, 'markdown.ts'), 'utf8');
    expect(source).not.toMatch(/innerHTML|unsafeHTML|insertAdjacentHTML|document\.write|unsafeStatic/);
  });

  it('styles from tokens with logical properties', () => {
    expect(styles).not.toMatch(/\b(?:margin|padding|border)-(?:left|right)\b|text-align:\s*(?:left|right)/);
    expect(styles).toContain(':focus-visible');
  });
});
