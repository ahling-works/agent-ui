import { describe, expect, it } from 'vitest';
import { groupParts, type PartEntry } from './parts.js';

const entry = (name: string): PartEntry => ({ name, tagName: `aui-${name.toLowerCase()}`, description: name, acceptsChildren: false });
const GROUPS = [{ id: 'basics', label: 'Basics', members: ['Badge', 'Retired'] }, { id: 'empty', label: 'Empty', members: ['Retired'] }];

describe('groupParts', () => {
  it('lists a component that has no group yet, so a new one is never missing', () => {
    const shown = groupParts([entry('Badge'), entry('BrandNew')], GROUPS).map(({ group, parts }) => [group.label, parts.map(({ name }) => name)]);
    expect(shown).toEqual([['Basics', ['Badge']], ['More parts', ['BrandNew']]]);
  });

  it('leaves out surfaces and groups with nothing in them', () => {
    expect(groupParts([entry('Badge'), entry('SurfaceShell')], GROUPS).map(({ group }) => group.id)).toEqual(['basics']);
  });
});
