import { humanize } from './fields.js';

/** The catalog as a person browses it: named in words, grouped by job, found by what it does. */

export type PartEntry = {
  readonly name: string;
  readonly tagName: string;
  readonly description: string;
  readonly whenToUse?: string;
  readonly acceptsChildren: boolean;
  readonly preview?: { readonly props: Readonly<Record<string, unknown>> };
};

export type PartGroup = { readonly id: string; readonly label: string; readonly members: readonly string[] };

export const partLabel = humanize;

/** Surfaces a person builds inside of, not parts they add. */
const NOT_PARTS: ReadonlySet<string> = new Set(['SurfaceShell', 'AppHost']);
const MAX_SUGGESTIONS = 6;

export function starterProps(entry: PartEntry): Readonly<Record<string, unknown>> {
  return { ...entry.preview?.props, state: 'ready' };
}

function score(entry: PartEntry, words: readonly string[]): number {
  const name = partLabel(entry.name).toLowerCase();
  const text = `${entry.description} ${entry.whenToUse ?? ''}`.toLowerCase();
  const points = words.map((word) => (name.startsWith(word) ? 4 : name.includes(word) ? 3 : text.includes(word) ? 1 : 0));
  return points.includes(0) ? 0 : points.reduce<number>((sum, value) => sum + value, 0);
}

/** Best match first. Every word has to match somewhere, so more words narrow the list. */
export function searchParts(entries: readonly PartEntry[], query: string): readonly PartEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return entries
    .filter((entry) => !NOT_PARTS.has(entry.name))
    .map((entry) => ({ entry, points: score(entry, words) }))
    .filter(({ points }) => points > 0)
    .sort((left, right) => right.points - left.points)
    .map(({ entry }) => entry);
}

export function groupParts(entries: readonly PartEntry[], groups: readonly PartGroup[]): readonly { readonly group: PartGroup; readonly parts: readonly PartEntry[] }[] {
  const byName = new Map(entries.map((entry) => [entry.name, entry]));
  const grouped = new Set(groups.flatMap((group) => group.members));
  // A component that was just added may not have a group yet. It is still a part.
  const rest = { id: 'more', label: 'More parts', members: entries.map((entry) => entry.name).filter((name) => !grouped.has(name)) };
  return [...groups, rest]
    .map((group) => ({ group, parts: group.members.flatMap((name) => (NOT_PARTS.has(name) ? [] : byName.get(name) ?? [])) }))
    .filter(({ parts }) => parts.length > 0);
}

/** The parts that shipped recipes most often use together with what is already here. */
export function suggestParts(entries: readonly PartEntry[], recipes: readonly (readonly string[])[], inUse: ReadonlySet<string>): readonly PartEntry[] {
  const counts = new Map<string, number>();
  for (const recipe of recipes) {
    const shared = recipe.filter((name) => inUse.has(name)).length;
    const weight = inUse.size === 0 ? 1 : shared;
    for (const name of recipe) if (!inUse.has(name)) counts.set(name, (counts.get(name) ?? 0) + weight);
  }
  return entries
    .filter((entry) => !NOT_PARTS.has(entry.name) && (counts.get(entry.name) ?? 0) > 0)
    .sort((left, right) => counts.get(right.name)! - counts.get(left.name)!)
    .slice(0, MAX_SUGGESTIONS);
}
