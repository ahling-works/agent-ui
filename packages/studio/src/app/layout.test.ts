import { describe, expect, it } from 'vitest';
import type { CompositionNode } from '@ahling_dev/agent-ui-core/recipes';
import { structureOf } from './motion.js';
import { sizeFor } from './size.js';

describe('builder layout', () => {
  it('gives panels their own column only when the recipe keeps enough room', () => {
    expect([320, 619, 620, 899, 900, 1920].map(sizeFor)).toEqual(['narrow', 'narrow', 'medium', 'medium', 'wide', 'wide']);
  });

  it('moves parts when their order or place changes, and not when a setting does', () => {
    const part = (id: string, text = '', slot?: string): CompositionNode => ({ id, component: 'Heading', props: { text }, ...(slot ? { slot: slot as 'actions' } : {}) });
    const recipe = (...children: CompositionNode[]): CompositionNode => ({ id: 'root', component: 'Stack', props: {}, children });
    const before = structureOf(recipe(part('a'), part('b')));
    expect(structureOf(recipe(part('a', 'New words'), part('b')))).toBe(before);
    expect(structureOf(recipe(part('b'), part('a')))).not.toBe(before);
    expect(structureOf(recipe(part('a'), part('b', '', 'actions')))).not.toBe(before);
  });
});
