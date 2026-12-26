export interface Card {
  readonly id: string;
  readonly title: string;
  readonly label?: string;
}

export interface Column {
  readonly id: string;
  readonly title: string;
  readonly cards: readonly Card[];
}

export interface Move {
  readonly cardId: string;
  readonly fromColumn: string;
  readonly toColumn: string;
  readonly index: number;
}

export const START: readonly Column[] = [
  {
    id: 'todo',
    title: 'To do',
    cards: [
      { id: 't1', title: 'Draft the launch brief', label: 'Task' },
      { id: 't2', title: 'Book the review', label: 'Task' },
    ],
  },
  { id: 'doing', title: 'In progress', cards: [{ id: 't3', title: 'Settle the rollout order', label: 'Task' }] },
  { id: 'done', title: 'Done', cards: [{ id: 't4', title: 'Update the pricing page', label: 'Task' }] },
];

/** The board after a reported move; unchanged when the card or a column is unknown. */
export function moveCard(columns: readonly Column[], move: Move): readonly Column[] {
  const card = columns.find((column) => column.id === move.fromColumn)?.cards.find((entry) => entry.id === move.cardId);
  if (!card || !columns.some((column) => column.id === move.toColumn)) return columns;
  return columns.map((column) => {
    const rest = column.cards.filter((entry) => entry.id !== move.cardId);
    if (column.id !== move.toColumn) return { ...column, cards: rest };
    return { ...column, cards: [...rest.slice(0, move.index), card, ...rest.slice(move.index)] };
  });
}

export function addCard(columns: readonly Column[], title: string): readonly Column[] {
  const text = title.trim();
  if (text === '') return columns;
  const id = `t${columns.reduce((total, column) => total + column.cards.length, 0) + 1}-${text.length}`;
  return columns.map((column) => (column.id === 'todo' ? { ...column, cards: [...column.cards, { id, title: text, label: 'Task' }] } : column));
}
