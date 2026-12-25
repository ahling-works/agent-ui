import { css, html, nothing, unsafeCSS, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { stateStyles } from '../../state-styles.js';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import type { SurfaceState } from '../../states.js';
import '@ahling_dev/agent-ui-core/components/button';
import '@ahling_dev/agent-ui-core/components/select';
import { BUSINESS_TASK_STATUSES, SAMPLE_TASK_BOARD, SAMPLE_TASK_OWNERS, businessTaskSchema, taskBoardSchema, taskOwnerSchema, validTaskBoard, validTaskOwners, type BusinessTask, type BusinessTaskStatus, type TaskBoard, type TaskOwner } from './task-model.js';
import styles from './task-editor.css?inline';
export { BUSINESS_TASK_STATUSES, businessTaskSchema, taskBoardSchema, taskOwnerSchema } from './task-model.js';
export type { BusinessTask, BusinessTaskStatus, TaskBoard, TaskOwner } from './task-model.js';

const STATE_COPY = {
  loading: { title: 'Preparing business tasks' },
  streaming: { title: 'Receiving task updates' },
  empty: { title: 'No business tasks', detail: 'Add a task to begin.', action: 'Add task' },
  error: { title: 'Could not read these tasks', detail: 'Check task identities, dates, owners and checklist values.' },
  offline: { title: 'Task editing is paused', detail: 'Reconnect to continue.' },
  ready: { title: 'Business task editor' },
} as const satisfies SurfaceStateCopy;

const STATUS_LABEL: Record<BusinessTaskStatus, string> = {
  notStarted: 'Not started', inProgress: 'In progress', blocked: 'Blocked', completed: 'Completed',
};
const STATUS_OPTIONS = BUSINESS_TASK_STATUSES.map(value => ({ value, label: STATUS_LABEL[value] }));
const CHECKLIST_PAGE_SIZE = 4;

@customElement('aui-task-editor')
export class TaskEditor extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
  protected override get reservesReadyBox() { return true; }

  @property({ attribute: false }) accessor board: TaskBoard | undefined;
  @property({ attribute: false }) accessor owners: readonly TaskOwner[] = [];
  @property({ type: String, attribute: 'selected-task-id' }) accessor selectedTaskId = '';
  @property({ type: Boolean }) accessor disabled = false;
  @state() private accessor checklistPage = 0;
  @state() private accessor awaitingHost = false;
  private confirmed: TaskBoard | undefined;
  private confirmedOwners: TaskOwner[] = [];

  private get blocked() { return this.disabled || this.state !== 'ready' || this.awaitingHost; }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('board')) {
      this.confirmed = validTaskBoard(this.board);
      this.awaitingHost = false;
    }
    if (changed.has('owners')) this.confirmedOwners = validTaskOwners(this.owners) ?? [];
    if (changed.has('selectedTaskId')) this.checklistPage = 0;
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied !== 'ready') return supplied;
    if (this.board === undefined) return 'empty';
    if (!this.confirmed || !validTaskOwners(this.owners)) return 'error';
    if (this.selectedTaskId && !this.confirmed.tasks.some(task => task.id === this.selectedTaskId)) return 'error';
    return supplied;
  }

  private selected(board: TaskBoard): BusinessTask { return board.tasks.find(task => task.id === this.selectedTaskId) ?? board.tasks[0]!; }

  private requestSelection(taskId: string): void {
    if (this.blocked || taskId === this.selected(this.confirmed!).id) return;
    this.dispatchEvent(new CustomEvent('aui-task-editor-selection-requested', { detail: { taskId }, bubbles: true, composed: true }));
  }

  private change(edit: (task: BusinessTask) => void): void {
    if (this.blocked || !this.confirmed) return;
    const board = structuredClone(this.confirmed);
    const task = this.selected(board);
    edit(task);
    const valid = validTaskBoard(board);
    if (!valid) return;
    this.awaitingHost = true;
    this.dispatchEvent(new CustomEvent('aui-task-editor-change-requested', { detail: { board: valid, task: valid.tasks.find(item => item.id === task.id)! }, bubbles: true, composed: true }));
  }

  private select(label: string, value: string, options: { value: string; label: string }[], choose: (value: string) => void) {
    return html`<label>${label}<aui-select label=${label} .value=${live(value)} .options=${options} ?disabled=${this.blocked} state="ready" @aui-select-changed=${(event: CustomEvent<{value:string}>) => { event.stopPropagation(); choose(event.detail.value); }}></aui-select></label>`;
  }

  private button(label: string, click: () => void, disabled = false) {
    return html`<aui-button label=${label} variant="outline" tone="neutral" size="sm" ?disabled=${disabled || this.blocked} @click=${(event: Event) => { event.stopPropagation(); if (!disabled && !this.blocked) click(); }}>${label}</aui-button>`;
  }

  protected override renderReady() {
    const board = this.confirmed;
    if (!board) return html`<div class="root placeholder" part="root"></div>`;
    const task = this.selected(board);
    const owner = this.confirmedOwners.find(item => item.id === task.ownerId)?.label ?? (task.ownerId || 'Unassigned');
    const completed = task.checklist.filter(item => item.completed).length;
    const pageCount = Math.max(1, Math.ceil(task.checklist.length / CHECKLIST_PAGE_SIZE));
    const page = Math.min(this.checklistPage, pageCount - 1);
    const first = page * CHECKLIST_PAGE_SIZE;
    const ownerOptions = [{ value: '', label: 'Unassigned' }, ...this.confirmedOwners.map(item => ({ value: item.id, label: item.label }))];
    if (task.ownerId && !this.confirmedOwners.some(item => item.id === task.ownerId)) ownerOptions.push({ value: task.ownerId, label: owner });
    return html`<section class="root" part="root" aria-label=${board.label}>
      <header><div><span class="board-label">${board.label}</span><strong class="task-title" title=${task.title}>${task.title}</strong></div><span class="count">${board.tasks.length} ${board.tasks.length === 1 ? 'task' : 'tasks'}</span></header>
      <div class="body" part="canvas">
        <div class="summary" aria-live="polite"><div class="summary-main"><strong class="summary-title">${task.title}</strong><span class="summary-meta">${STATUS_LABEL[task.status]} · ${owner}${task.dueDate ? ` · Due ${task.dueDate}` : ''}</span></div><span>${completed}/${task.checklist.length}</span></div>
        <div class="workspace">
          <nav class="task-nav" aria-label="Choose a business task">${BUSINESS_TASK_STATUSES.map(status => {
            const tasks = board.tasks.filter(item => item.status === status);
            return tasks.length ? html`<div class="group"><span class="group-label">${STATUS_LABEL[status]} (${tasks.length})</span>${tasks.map(item => html`<button type="button" class="task-button" aria-current=${item.id === task.id ? 'true' : 'false'} title=${item.title} ?disabled=${this.blocked} @click=${() => this.requestSelection(item.id)}>${item.title}</button>`)}</div>` : nothing;
          })}</nav>
          <div class="editor">
            <div class="fields">
              ${this.select('Status', task.status, STATUS_OPTIONS, value => this.change(item => { item.status = value as BusinessTaskStatus; }))}
              ${this.select('Owner', task.ownerId ?? '', ownerOptions, value => this.change(item => { item.ownerId = value || null; }))}
            </div>
            <label>Due date<input type="date" .value=${live(task.dueDate ?? '')} ?disabled=${this.blocked} @change=${(event: Event) => this.change(item => { item.dueDate = (event.target as HTMLInputElement).value || null; })}/></label>
            <fieldset class="checklist"><legend>Checklist</legend>
              ${task.checklist.length ? task.checklist.slice(first, first + CHECKLIST_PAGE_SIZE).map((item, offset) => html`<label class="check-item"><input type="checkbox" .checked=${live(item.completed)} ?disabled=${this.blocked} @change=${(event: Event) => this.change(target => { target.checklist[first + offset]!.completed = (event.target as HTMLInputElement).checked; })}/><span title=${item.label}>${item.label}</span></label>`) : html`<span class="summary-meta">No checklist items</span>`}
            </fieldset>
            ${pageCount > 1 ? html`<div class="pager">${this.button('Previous', () => { this.checklistPage = page - 1; }, page === 0)}<span>${page + 1}/${pageCount}</span>${this.button('Next', () => { this.checklistPage = page + 1; }, page + 1 >= pageCount)}</div>` : nothing}
          </div>
        </div>
      </div>
    </section>`;
  }
}

export const TaskEditorEntry = defineComponent({
  name: 'TaskEditor', tagName: 'aui-task-editor',
  description: 'Edit host-controlled business tasks before a provider mutation. Keep the selected task visible while adjusting its workflow status, owner, due date and checklist. A compact status-grouped task board supports pointer and keyboard selection without drag-and-drop. This is a business record editor; use TaskList for read-only agent execution plans. The host validates every request and owns all provider calls, saving and confirmation.',
  props: z.object({
    board: taskBoardSchema.describe('Bounded business task board. Task and checklist ids must be unique.'),
    owners: z.array(taskOwnerSchema).max(100).describe('Available owners. Owner ids must be unique.'),
    selectedTaskId: limitedText().max(200).describe('Host-selected task id. Empty selects the first task for display.'),
    disabled: z.boolean().optional().describe('Prevent editing while the host is saving or after confirmation.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [{ name: 'board', kind: 'json' }, { name: 'owners', kind: 'json' }, { name: 'selectedTaskId', kind: 'string' }, { name: 'disabled', kind: 'boolean' }, { name: 'state', kind: 'string' }],
  events: {
    ChangeRequested: { browserName: 'aui-task-editor-change-requested', description: 'Propose a complete updated board and identify the changed task. This event never calls a task provider.', detail: z.object({ board: taskBoardSchema.describe('Complete proposed board for host validation.'), task: businessTaskSchema.describe('The task changed by this interaction.') }) },
    SelectionRequested: { browserName: 'aui-task-editor-selection-requested', description: 'Ask the host to return a different selectedTaskId. This event never changes a provider record.', detail: z.object({ taskId: limitedText().trim().min(1).max(200).describe('Task identity requested for selection.') }) },
  },
  acceptsChildren: false, personalization: null, states: STATE_COPY, parts: ['root', 'canvas', 'state', 'state-glyph', 'state-action'],
  preview: { props: { board: SAMPLE_TASK_BOARD, owners: SAMPLE_TASK_OWNERS, selectedTaskId: 'campaign', state: 'ready' } },
  render: ({ props, dispatch }) => html`<aui-task-editor .board=${props.board} .owners=${props.owners ?? []} selected-task-id=${String(props.selectedTaskId ?? '')} ?disabled=${props.disabled === true} state=${String(props.state ?? 'ready')} @aui-task-editor-change-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)} @aui-task-editor-selection-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}></aui-task-editor>`,
});
registerComponent(TaskEditorEntry);
