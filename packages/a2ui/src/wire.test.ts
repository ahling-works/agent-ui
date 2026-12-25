import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { validateA2UICatalog } from './wire.js';

const good = {
  props: z.object({ label: z.string().describe('What it says.') }),
  acceptsChildren: false,
  description: 'Use Widget inside a Surface.',
  render: () => null,
};

describe('validateA2UICatalog', () => {
  it('accepts a well-formed catalog', () => {
    expect(validateA2UICatalog({ Widget: good })).toEqual([]);
  });

  it.each([
    ['Zod 4', { type: 'object' }],
    ['a host still on Zod 3', { typeName: 'ZodObject' }],
  ])('accepts a trusted object contract from another module identity: %s', (_from, definition) => {
    const foreignProps = {
      _def: definition,
      shape: good.props.shape,
      safeParse: good.props.safeParse.bind(good.props),
    };
    expect(validateA2UICatalog({ Widget: { ...good, props: foreignProps } })).toEqual([]);
  });

  it('accepts an empty catalog — that is a different problem, not an invalid shape', () => {
    expect(validateA2UICatalog({})).toEqual([]);
  });

  it('rejects a definition with no renderer — createA2UICatalog throws on this', () => {
    const problems = validateA2UICatalog({ Widget: { ...good, render: undefined } });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('Widget');
  });

  it('rejects a definition with an empty description — it is prompt surface', () => {
    const problems = validateA2UICatalog({ Widget: { ...good, description: '   ' } });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('Widget');
  });

  it('rejects a props value that is not a Zod object schema', () => {
    const problems = validateA2UICatalog({ Widget: { ...good, props: { label: 'string' } } });
    expect(problems).toHaveLength(1);
  });

  it('rejects a non-object catalog rather than throwing', () => {
    expect(validateA2UICatalog(null)).toHaveLength(1);
    expect(validateA2UICatalog('nope')).toHaveLength(1);
  });

  it('reports every bad entry, not just the first', () => {
    const problems = validateA2UICatalog({
      A: { ...good, render: undefined },
      B: { ...good, description: '' },
    });
    expect(problems).toHaveLength(2);
  });
});
