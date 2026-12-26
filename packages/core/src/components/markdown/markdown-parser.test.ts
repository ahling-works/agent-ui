import { describe, expect, it } from 'vitest';
import {
  MARKDOWN_MAX_CELLS,
  MARKDOWN_MAX_DEPTH,
  MARKDOWN_TEXT_LIMIT,
  inlinePlainText,
  markdownPlainText,
  parseInline,
  parseMarkdown,
  safeLinkTarget,
  type MarkdownBlock,
} from './markdown-parser.js';

const text = (value: string) => ({ type: 'text', value });

function depthOf(blocks: readonly MarkdownBlock[]): number {
  let deepest = 0;
  for (const block of blocks) {
    if (block.type === 'quote') deepest = Math.max(deepest, 1 + depthOf(block.children));
    if (block.type === 'list') {
      for (const item of block.items) deepest = Math.max(deepest, 1 + depthOf(item.children));
    }
  }
  return deepest;
}

/** Parse, and fail if it took longer than a linear pass plausibly could. */
function parseWithin(source: string, budgetMs = 1500): MarkdownBlock[] {
  const started = performance.now();
  const blocks = parseMarkdown(source);
  expect(performance.now() - started, 'parse time in ms').toBeLessThan(budgetMs);
  return blocks;
}

describe('parseInline', () => {
  it('reads bold, italic and strikethrough, nested', () => {
    expect(parseInline('a **b *c* d** ~~e~~ _f_')).toEqual([
      text('a '),
      { type: 'strong', children: [text('b '), { type: 'em', children: [text('c')] }, text(' d')] },
      text(' '),
      { type: 'strike', children: [text('e')] },
      text(' '),
      { type: 'em', children: [text('f')] },
    ]);
  });

  it('reads a triple run as bold inside italic', () => {
    expect(parseInline('***both***')).toEqual([
      { type: 'em', children: [{ type: 'strong', children: [text('both')] }] },
    ]);
  });

  it('leaves an underscore inside a word alone', () => {
    expect(parseInline('snake_case_name and 2*3*4')).toEqual([
      text('snake_case_name and 2'),
      { type: 'em', children: [text('3')] },
      text('4'),
    ]);
  });

  it('leaves unclosed and space-flanked markers as the characters they are', () => {
    expect(parseInline('**open and 2 * 3 and a single ~tilde~')).toEqual([
      text('**open and 2 * 3 and a single ~tilde~'),
    ]);
  });

  it('reads code spans literally, whatever is inside', () => {
    expect(parseInline('use `**not bold** <b>` and `` a ` b ``')).toEqual([
      text('use '),
      { type: 'code', value: '**not bold** <b>' },
      text(' and '),
      { type: 'code', value: 'a ` b' },
    ]);
  });

  it('keeps an unclosed backtick as text', () => {
    expect(parseInline('a ` b')).toEqual([text('a ` b')]);
  });

  it('reads links, with balanced parentheses in the target and a title read past', () => {
    expect(parseInline('[a *b*](https://example.invalid/x_(y) "t") [c]( https://example.invalid/c )')).toEqual([
      { type: 'link', href: 'https://example.invalid/x_(y)', children: [text('a '), { type: 'em', children: [text('b')] }] },
      text(' '),
      { type: 'link', href: 'https://example.invalid/c', children: [text('c')] },
    ]);
  });

  it('keeps brackets that are not a link as text', () => {
    expect(parseInline('items[0] and [note] and [x](unclosed')).toEqual([
      text('items[0] and [note] and [x](unclosed'),
    ]);
  });

  it('reads an image as its alt text and source, never as markup', () => {
    expect(parseInline('![A **bold** chart](https://example.invalid/c.png)')).toEqual([
      { type: 'image', src: 'https://example.invalid/c.png', alt: 'A bold chart' },
    ]);
  });

  it('reads autolinks in angle brackets and bare, trimming sentence punctuation', () => {
    expect(parseInline('<https://example.invalid/a> <me@example.invalid> see https://example.invalid/b_(c)).')).toEqual([
      { type: 'link', href: 'https://example.invalid/a', children: [text('https://example.invalid/a')] },
      text(' '),
      { type: 'link', href: 'mailto:me@example.invalid', children: [text('me@example.invalid')] },
      text(' see '),
      { type: 'link', href: 'https://example.invalid/b_(c)', children: [text('https://example.invalid/b_(c)')] },
      text(').'),
    ]);
  });

  it('decodes an escaped ampersand in every kind of web address', () => {
    const href = 'https://example.invalid/?a=1&b=2';
    for (const source of ['[x](https://example.invalid/?a=1&amp;b=2)', 'https://example.invalid/?a=1&amp;b=2', '<https://example.invalid/?a=1&amp;b=2>']) {
      expect(parseInline(source)[0]).toMatchObject({ type: 'link', href });
    }
  });

  it('does not nest a link inside a link', () => {
    expect(parseInline('[https://example.invalid/a](https://example.invalid/b)')).toEqual([
      { type: 'link', href: 'https://example.invalid/b', children: [text('https://example.invalid/a')] },
    ]);
  });

  it('keeps raw HTML as literal text', () => {
    expect(parseInline('<img src=x onerror=alert(1)> <script>x</script> <b>bold</b>')).toEqual([
      text('<img src=x onerror=alert(1)> <script>x</script> <b>bold</b>'),
    ]);
  });

  it('reads hard breaks from two spaces or a backslash, and soft breaks as a newline', () => {
    expect(parseInline('a  \nb\\\nc \nd')).toEqual([
      text('a'),
      { type: 'break' },
      text('b'),
      { type: 'break' },
      text('c\nd'),
    ]);
  });

  it('reads backslash escapes and the common entities', () => {
    expect(parseInline('\\*not em\\* \\a &amp; &lt;b&gt; &unknown;')).toEqual([
      text('*not em* \\a & <b> &unknown;'),
    ]);
  });
});

describe('parseMarkdown blocks', () => {
  it('reads ATX headings, closing hashes included, and refuses a seventh level', () => {
    expect(parseMarkdown('# One\n### Three ###\n####### Seven\n#tag')).toEqual([
      { type: 'heading', level: 1, children: [text('One')] },
      { type: 'heading', level: 3, children: [text('Three')] },
      { type: 'paragraph', children: [text('####### Seven\n#tag')] },
    ]);
  });

  it('separates paragraphs on blank lines and joins wrapped lines', () => {
    expect(parseMarkdown('one\ntwo\n\n\nthree\r\nfour')).toEqual([
      { type: 'paragraph', children: [text('one\ntwo')] },
      { type: 'paragraph', children: [text('three\nfour')] },
    ]);
  });

  it('reads a fenced block with its language, leaving the content alone', () => {
    expect(parseMarkdown('```ts title="x"\nconst a = `**`;\n\n<b>\n```\nafter')).toEqual([
      { type: 'code', language: 'ts', value: 'const a = `**`;\n\n<b>' },
      { type: 'paragraph', children: [text('after')] },
    ]);
  });

  it('reads an unclosed fence as code so far', () => {
    expect(parseMarkdown('before\n~~~py\nprint(1)\n# not a heading')).toEqual([
      { type: 'paragraph', children: [text('before')] },
      { type: 'code', language: 'py', value: 'print(1)\n# not a heading' },
    ]);
  });

  it('reads an indented block as code, tabs included', () => {
    expect(parseMarkdown('para\n\n    a\n\n\tb\nend')).toEqual([
      { type: 'paragraph', children: [text('para')] },
      { type: 'code', language: '', value: 'a\n\nb' },
      { type: 'paragraph', children: [text('end')] },
    ]);
  });

  it('reads block quotes, nested', () => {
    expect(parseMarkdown('> a\n> > b\n\nc')).toEqual([
      {
        type: 'quote',
        children: [
          { type: 'paragraph', children: [text('a')] },
          { type: 'quote', children: [{ type: 'paragraph', children: [text('b')] }] },
        ],
      },
      { type: 'paragraph', children: [text('c')] },
    ]);
  });

  it('reads unordered and ordered lists with nesting and a start number', () => {
    expect(parseMarkdown('- a\n  - b\n  - c\n- d\n\n3. e\n4. f\n   more')).toEqual([
      {
        type: 'list',
        ordered: false,
        start: 1,
        items: [
          {
            checked: null,
            children: [
              { type: 'paragraph', children: [text('a')] },
              {
                type: 'list',
                ordered: false,
                start: 1,
                items: [
                  { checked: null, children: [{ type: 'paragraph', children: [text('b')] }] },
                  { checked: null, children: [{ type: 'paragraph', children: [text('c')] }] },
                ],
              },
            ],
          },
          { checked: null, children: [{ type: 'paragraph', children: [text('d')] }] },
        ],
      },
      {
        type: 'list',
        ordered: true,
        start: 3,
        items: [
          { checked: null, children: [{ type: 'paragraph', children: [text('e')] }] },
          { checked: null, children: [{ type: 'paragraph', children: [text('f\nmore')] }] },
        ],
      },
    ]);
  });

  it('keeps a fenced block inside the list item it is indented under', () => {
    const [list] = parseMarkdown('1. run\n\n   ```sh\n   pnpm test\n   ```\n2. read');
    expect(list).toMatchObject({
      type: 'list',
      items: [
        { children: [{ type: 'paragraph' }, { type: 'code', language: 'sh', value: 'pnpm test' }] },
        { children: [{ type: 'paragraph', children: [text('read')] }] },
      ],
    });
  });

  it('reads task items as a state, and only at the start of an item', () => {
    const [list] = parseMarkdown('- [x] done\n- [ ] open\n- [y] not a task\n- text [x]');
    expect(list).toMatchObject({
      items: [
        { checked: true, children: [{ children: [text('done')] }] },
        { checked: false, children: [{ children: [text('open')] }] },
        { checked: null, children: [{ children: [text('[y] not a task')] }] },
        { checked: null, children: [{ children: [text('text [x]')] }] },
      ],
    });
  });

  it('reads thematic breaks, and does not mistake one for a list', () => {
    expect(parseMarkdown('---\n* * *\n___\n--')).toEqual([
      { type: 'rule' },
      { type: 'rule' },
      { type: 'rule' },
      { type: 'paragraph', children: [text('--')] },
    ]);
  });

  it('reads a GFM table with alignment, escaped pipes and ragged rows', () => {
    expect(parseMarkdown('| a | b | c |\n|:--|:-:|--:|\n| 1 | x \\| y |\n| 2 | 3 | 4 | 5 |\n\nafter')).toEqual([
      {
        type: 'table',
        align: ['start', 'center', 'end'],
        head: [[text('a')], [text('b')], [text('c')]],
        rows: [
          [[text('1')], [text('x | y')], []],
          [[text('2')], [text('3')], [text('4')]],
        ],
      },
      { type: 'paragraph', children: [text('after')] },
    ]);
  });

  it('lets a table end the paragraph above it, and reads a header alone', () => {
    expect(parseMarkdown('Totals:\na | b\n--- | ---')).toEqual([
      { type: 'paragraph', children: [text('Totals:')] },
      { type: 'table', align: [null, null], head: [[text('a')], [text('b')]], rows: [] },
    ]);
  });

  it('does not read a pipe in prose, or a mismatched delimiter row, as a table', () => {
    expect(parseMarkdown('a | b\nc | d')[0]).toMatchObject({ type: 'paragraph' });
    expect(parseMarkdown('a | b\n---')[0]).toMatchObject({ type: 'paragraph' });
  });

  it('keeps an HTML block as paragraph text', () => {
    expect(parseMarkdown('<div onclick="x()">\n<script>alert(1)</script>\n</div>')).toEqual([
      { type: 'paragraph', children: [text('<div onclick="x()">\n<script>alert(1)</script>\n</div>')] },
    ]);
  });

  it('returns nothing for blank input', () => {
    expect(parseMarkdown('')).toEqual([]);
    expect(parseMarkdown(' \n\t\n')).toEqual([]);
  });
});

describe('plain text', () => {
  it('drops the formatting and keeps the words', () => {
    expect(inlinePlainText(parseInline('**a** [b](https://example.invalid) `c`'))).toBe('a b c');
    expect(markdownPlainText(parseMarkdown('# T\n\n- one\n- two\n\n| h |\n|---|\n| c |'))).toBe('T\none\ntwo\nh\nc');
  });
});

describe('safeLinkTarget', () => {
  it('accepts absolute web and mail targets', () => {
    expect(safeLinkTarget('https://example.invalid/a?b=c#d')).toBe('https://example.invalid/a?b=c#d');
    expect(safeLinkTarget('HTTP://example.invalid')).toBe('http://example.invalid/');
    expect(safeLinkTarget('mailto:me@example.invalid')).toBe('mailto:me@example.invalid');
  });

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'java\nscript:alert(1)',
    ' javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:x',
    'file:///etc/passwd',
    'blob:https://example.invalid/x',
    '//example.invalid/x',
    '/relative',
    '#fragment',
    'https://user:secret@example.invalid/',
    'https://exa mple.invalid/',
    'https:\\\\example.invalid',
    'mailto:',
    '',
  ])('refuses %j', (target) => {
    expect(safeLinkTarget(target)).toBeNull();
  });
});

describe('bounds', () => {
  it('stops nesting containers at the depth cap and keeps the rest as text', () => {
    const quotes = parseWithin(`${'> '.repeat(2000)}deep`);
    expect(depthOf(quotes)).toBe(MARKDOWN_MAX_DEPTH);
    expect(markdownPlainText(quotes)).toContain('deep');

    const lists = parseWithin(Array.from({ length: 400 }, (_, level) => `${'  '.repeat(level)}- item ${level}`).join('\n'));
    expect(depthOf(lists)).toBeLessThanOrEqual(MARKDOWN_MAX_DEPTH);
  });

  it('caps inline nesting, so the tree stays shallow enough to render', () => {
    const nodes = parseInline(`${'*a '.repeat(5000)}${'*'.repeat(5000)}`);
    let depth = 0;
    let level = nodes;
    while (level.some((node) => 'children' in node)) {
      level = level.flatMap((node) => ('children' in node ? node.children : []));
      depth += 1;
    }
    expect(depth).toBeLessThanOrEqual(32);
  });

  it.each([
    ['one run of asterisks', '*'.repeat(MARKDOWN_TEXT_LIMIT)],
    ['alternating openers', '*a'.repeat(MARKDOWN_TEXT_LIMIT / 2)],
    ['openers that never close', '**a _b '.repeat(MARKDOWN_TEXT_LIMIT / 7)],
    ['unmatched closers', 'a* b_ '.repeat(MARKDOWN_TEXT_LIMIT / 6)],
    ['open brackets', '['.repeat(MARKDOWN_TEXT_LIMIT)],
    ['nested brackets closed at once', `${'['.repeat(50_000)}${']'.repeat(50_000)}`],
    ['links that never close', '[a]('.repeat(MARKDOWN_TEXT_LIMIT / 4)],
    ['link targets with open parentheses', `[a](${'('.repeat(MARKDOWN_TEXT_LIMIT - 4)}`],
    ['backtick runs of every length', Array.from({ length: 440 }, (_, n) => '`'.repeat(n + 1)).join(' ')],
    ['unclosed backticks', '`a '.repeat(MARKDOWN_TEXT_LIMIT / 3)],
    ['angle brackets', '<'.repeat(MARKDOWN_TEXT_LIMIT)],
    ['unclosed angle autolinks', '<https://example.invalid/'.repeat(4000)],
    ['spaces before a line break', `${' '.repeat(MARKDOWN_TEXT_LIMIT - 2)}\na`],
    ['a heading of spaces', `# ${' '.repeat(MARKDOWN_TEXT_LIMIT - 4)}#`],
    ['one-character lines', 'a\n'.repeat(MARKDOWN_TEXT_LIMIT / 2)],
    ['blank lines', '\n'.repeat(MARKDOWN_TEXT_LIMIT)],
    ['empty list items', '-\n'.repeat(MARKDOWN_TEXT_LIMIT / 2)],
    ['table pipes', '|'.repeat(MARKDOWN_TEXT_LIMIT)],
    ['delimiter rows', '|-|\n'.repeat(MARKDOWN_TEXT_LIMIT / 4)],
    ['web addresses in brackets', '[https://a]'.repeat(MARKDOWN_TEXT_LIMIT / 11)],
    ['empty web addresses in brackets', '[https://]'.repeat(MARKDOWN_TEXT_LIMIT / 10)],
    ['an unclosed fence', `\`\`\`\n${'x\n'.repeat(MARKDOWN_TEXT_LIMIT / 2 - 2)}`],
    ['quote markers on every line', '> > > > > > > > > > a\n'.repeat(MARKDOWN_TEXT_LIMIT / 22)],
    ['entities', '&amp'.repeat(MARKDOWN_TEXT_LIMIT / 4)],
    ['backslashes', '\\'.repeat(MARKDOWN_TEXT_LIMIT)],
  ])('parses %s at the length limit in linear time', (_name, source) => {
    expect(source.length).toBeLessThanOrEqual(MARKDOWN_TEXT_LIMIT);
    const blocks = parseWithin(source);
    expect(Array.isArray(blocks)).toBe(true);
  });

  it('stops at the cell cap across tables, and keeps the rows past it as text', () => {
    const wide = `${'|a'.repeat(64)}|\n${'|-'.repeat(64)}|\n`;
    const blocks = parseWithin(`${`${wide}${'|\n'.repeat(100)}\n`.repeat(3)}${'|x\n'.repeat(10)}`);
    let cells = 0;
    for (const block of blocks) if (block.type === 'table') cells += (block.rows.length + 1) * block.align.length;
    expect(cells).toBeGreaterThan(MARKDOWN_MAX_CELLS - 64);
    expect(cells).toBeLessThanOrEqual(MARKDOWN_MAX_CELLS);
    expect(blocks.at(-1)).toMatchObject({ type: 'paragraph' });
    expect(markdownPlainText(blocks)).toContain('|x\n|x');
    expect(parseMarkdown('| a |\n|---|\n| b |')[0], 'the next document starts afresh').toMatchObject({ type: 'table' });
  });

  it('keeps every character of pathological text in the output', () => {
    const source = '*'.repeat(1000);
    expect(markdownPlainText(parseMarkdown(`a ${source} b`))).toBe(`a ${source} b`);
    expect(markdownPlainText(parseMarkdown(`${'['.repeat(100)}x${']'.repeat(100)}`))).toBe(
      `${'['.repeat(100)}x${']'.repeat(100)}`,
    );
  });
});
