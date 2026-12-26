import { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, Kanban, PromptComposer, StatTile, Tabs, type KanbanProps } from '@ahling_dev/agent-ui-react';
import { addCard, moveCard, START, type Column } from './board.js';

const VIEWS = [
  { id: 'all', label: 'All work' },
  { id: 'open', label: 'Not done' },
];

function Workboard() {
  const [columns, setColumns] = useState<readonly Column[]>(START);
  const [view, setView] = useState('all');
  const [draft, setDraft] = useState('');
  const shown = useMemo(() => (view === 'open' ? columns.filter((column) => column.id !== 'done') : columns), [columns, view]);
  const count = (id: string) => columns.find((column) => column.id === id)?.cards.length ?? 0;
  const move: NonNullable<KanbanProps['onCardMove']> = ({ detail }) => setColumns((current) => moveCard(current, detail));

  return (
    <main>
      <header>
        <h1>Launch workboard</h1>
        <Button label="Reset board" variant="outline" tone="neutral" onActivated={() => setColumns(START)} />
      </header>
      <div className="tiles">
        <StatTile label="To do" value={count('todo')} caption="Waiting to start" />
        <StatTile label="In progress" value={count('doing')} caption="Being worked on" />
        <StatTile label="Done" value={count('done')} caption="Finished this week" />
      </div>
      <Tabs tabs={VIEWS} current={view} variant="pill" onTabSelected={({ detail }) => setView(detail.id)}>
        <Kanban label="Launch plan" columns={shown} onCardMove={move} />
      </Tabs>
      <PromptComposer
        value={draft}
        label="New task"
        placeholder="Name a task to add to To do"
        sendLabel="Add task"
        onInputChanged={({ detail }) => setDraft(detail.value)}
        onSubmitted={({ detail }) => {
          setColumns((current) => addCard(current, detail.value));
          setDraft('');
        }}
      />
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Workboard />);
