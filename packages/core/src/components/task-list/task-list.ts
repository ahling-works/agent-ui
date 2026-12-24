import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { stateMark, SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { StateCopy, SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext, type LocaleContext } from '../../localization.js';
import styles from './task-list.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading agent tasks' },
  streaming: { title: 'Agent tasks are updating', detail: 'New task progress will be announced.' },
  empty: { title: 'No agent tasks yet', detail: 'There is no planned work to show.', action: 'Create a plan' },
  error: { title: 'Could not show agent tasks', detail: 'The task data is incomplete or inconsistent.', action: 'Retry' },
  offline: { title: 'Showing the last task update', detail: 'The connection dropped, so this plan may be out of date.', action: 'Reconnect' },
  ready: { title: 'Agent tasks' },
} as const satisfies SurfaceStateCopy;

export const TASK_STATUSES = ['pending', 'current', 'completed', 'blocked'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export type AgentTask = {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly status?: TaskStatus;
  readonly assignee?: string;
  /** Known completion from 0 through 100. Omit it when progress is unknown. */
  readonly progress?: number;
};

const STATUS_WORD: Record<TaskStatus, string> = {
  pending: 'Pending',
  current: 'In progress',
  completed: 'Completed',
  blocked: 'Blocked',
};

const TASK_RENDER_LIMIT = 100;
const ANNOUNCEMENT_LIMIT = 3;

export const TASK_TEXT_LIMITS = Object.freeze({
  title: 512,
  description: 4_096,
  assignee: 256,
});

function boundedText(value: string, limit: number): string {
  if (value.length <= limit) return value;
  let end = limit - 1;
  const previous = value.charCodeAt(end - 1);
  const current = value.charCodeAt(end);
  if (previous >= 0xd800 && previous <= 0xdbff && current >= 0xdc00 && current <= 0xdfff) end -= 1;
  return `${value.slice(0, end)}…`;
}

type TaskWindow = {
  readonly tasks: readonly AgentTask[];
  readonly before: number;
  readonly after: number;
};

function visibleTaskWindow(
  tasks: readonly AgentTask[],
  current: string,
): TaskWindow {
  if (tasks.length <= TASK_RENDER_LIMIT) return { tasks, before: 0, after: 0 };

  const activeIndex = current
    ? tasks.findIndex((task) => task.id === current)
    : tasks.findIndex((task) => task.status === 'current');
  const centeredStart = activeIndex < 0 ? 0 : activeIndex - Math.floor(TASK_RENDER_LIMIT / 2);
  const before = Math.min(
    Math.max(centeredStart, 0),
    tasks.length - TASK_RENDER_LIMIT,
  );
  const after = tasks.length - before - TASK_RENDER_LIMIT;
  return {
    tasks: tasks.slice(before, before + TASK_RENDER_LIMIT),
    before,
    after,
  };
}

function stateMessage(target: Node, kind: SurfaceState): StateCopy {
  const context = getLocaleContext(target);
  const copy = STATE_COPY[kind];
  return {
    title: formatMessage(context, `taskList.state.${kind}.title`, copy.title),
    ...('detail' in copy
      ? { detail: formatMessage(context, `taskList.state.${kind}.detail`, copy.detail) }
      : {}),
    ...('action' in copy
      ? { action: formatMessage(context, `taskList.state.${kind}.action`, copy.action) }
      : {}),
  };
}

function statusMessage(context: LocaleContext, status: TaskStatus): string {
  return formatMessage(context, `taskList.status.${status}`, STATUS_WORD[status]);
}

function isTask(task: unknown): task is AgentTask {
  return (
    task !== null &&
    typeof task === 'object' &&
    'id' in task &&
    typeof task.id === 'string' &&
    task.id.trim() !== '' &&
    'title' in task &&
    typeof task.title === 'string' &&
    task.title.trim() !== '' &&
    (!('description' in task) || task.description === undefined || typeof task.description === 'string') &&
    (!('assignee' in task) || task.assignee === undefined ||
      (typeof task.assignee === 'string' && task.assignee.trim() !== '')) &&
    (!('status' in task) || task.status === undefined ||
      (typeof task.status === 'string' && TASK_STATUSES.includes(task.status as TaskStatus))) &&
    (!('progress' in task) || task.progress === undefined ||
      (typeof task.progress === 'number' && Number.isFinite(task.progress) && task.progress >= 0 && task.progress <= 100))
  );
}

/**
 * A read-only, host-controlled plan for agent work. It presents task identity,
 * ownership, state, and known completion without acquiring work, starting an
 * agent, changing status, or exposing a transport/protocol object.
 */
@customElement('aui-task-list')
export class TaskList extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Accessible name for this set of work. */
  @property({ type: String }) accessor label = '';

  /** Tasks in the host's intended reading order. */
  @property({ type: Array }) accessor tasks: readonly AgentTask[] = [];

  /** Stable id of the one active task. It wins over task-level status values. */
  @property({ type: String }) accessor current = '';

  @state() private accessor announcement = '';

  private initialized = false;
  private snapshots = new Map<string, string>();
  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (
      typeof this.label !== 'string' ||
      this.label.trim() === '' ||
      !Array.isArray(this.tasks) ||
      typeof this.current !== 'string'
    ) return 'error';

    const ids = new Set<string>();
    for (const task of this.tasks) {
      if (!isTask(task) || ids.has(task.id)) return 'error';
      ids.add(task.id);
    }
    if (this.current && !ids.has(this.current)) return 'error';
    if (!this.current && this.tasks.filter((task) => task.status === 'current').length > 1) return 'error';
    if (supplied === 'ready' && this.tasks.length === 0) return 'empty';
    return supplied;
  }

  private statusOf(task: AgentTask): TaskStatus {
    if (this.current) return task.id === this.current ? 'current' : task.status === 'current' ? 'pending' : (task.status ?? 'pending');
    return task.status ?? 'pending';
  }

  private snapshotOf(task: AgentTask): string {
    return JSON.stringify([
      boundedText(task.title, TASK_TEXT_LIMITS.title),
      boundedText(task.description ?? '', TASK_TEXT_LIMITS.description),
      this.statusOf(task),
      boundedText(task.assignee ?? '', TASK_TEXT_LIMITS.assignee),
      task.progress ?? null,
    ]);
  }

  protected override firstUpdated(): void {
    const tasks = Array.isArray(this.tasks) ? this.tasks.filter(isTask) : [];
    this.snapshots = new Map(tasks.map((task) => [task.id, this.snapshotOf(task)]));
    this.initialized = true;
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (!this.initialized) return;
    if (changed.has('state') && this.stateKind !== 'streaming') this.announcement = '';
    if (!changed.has('tasks') && !changed.has('current')) return;

    const tasks = Array.isArray(this.tasks) ? this.tasks.filter(isTask) : [];
    const next = new Map(tasks.map((task) => [task.id, this.snapshotOf(task)]));
    const updates = tasks.filter((task) => this.snapshots.get(task.id) !== next.get(task.id));
    this.snapshots = next;

    // Snapshots advance in every surface state. Entering streaming later can
    // therefore never replay an old ready/offline update as fresh work.
    const context = getLocaleContext(this);
    const spokenUpdates = updates.slice(0, ANNOUNCEMENT_LIMIT).map((task) => {
      const title = boundedText(task.title, TASK_TEXT_LIMITS.title);
      const assignee = boundedText(task.assignee ?? '', TASK_TEXT_LIMITS.assignee);
      const values = {
        title,
        status: statusMessage(context, this.statusOf(task)),
        ...(assignee.trim() ? { assignee } : {}),
        ...(task.progress !== undefined ? { progress: task.progress } : {}),
      };
      if (assignee.trim() && task.progress !== undefined) {
        return formatMessage(
          context,
          'taskList.announcement.updateWithAssigneeAndProgress',
          'Task update: {title}, {status}, assigned to {assignee}, {progress}% complete.',
          values,
        );
      }
      if (assignee.trim()) {
        return formatMessage(
          context,
          'taskList.announcement.updateWithAssignee',
          'Task update: {title}, {status}, assigned to {assignee}.',
          values,
        );
      }
      if (task.progress !== undefined) {
        return formatMessage(
          context,
          'taskList.announcement.updateWithProgress',
          'Task update: {title}, {status}, {progress}% complete.',
          values,
        );
      }
      return formatMessage(
        context,
        'taskList.announcement.update',
        'Task update: {title}, {status}.',
        values,
      );
    });
    const omittedUpdates = updates.length - spokenUpdates.length;
    if (omittedUpdates > 0) {
      spokenUpdates.push(
        omittedUpdates === 1
          ? '1 more task update was received.'
          : `${omittedUpdates} more task updates were received.`,
      );
    }
    this.announcement = this.stateKind === 'streaming' ? spokenUpdates.join(' ') : '';
  }

  private renderTask(task: AgentTask): TemplateResult {
    const status = this.statusOf(task);
    const title = boundedText(task.title, TASK_TEXT_LIMITS.title);
    const description = boundedText(task.description ?? '', TASK_TEXT_LIMITS.description);
    const assignee = boundedText(task.assignee ?? '', TASK_TEXT_LIMITS.assignee);
    const context = getLocaleContext(this);
    return html`
      <li class="task" part="task" data-status=${status} aria-current=${status === 'current' ? 'step' : nothing}>
        <span class="marker" part="marker" aria-hidden="true">${status === 'completed' ? '✓' : status === 'blocked' ? '!' : status === 'current' ? '▶' : '•'}</span>
        <div class="content" part="content">
          <div class="heading">
            <span class="title" part="title">${title}</span>
            <span class="status" part="status">${statusMessage(context, status)}</span>
          </div>
          ${description ? html`<span class="description" part="description">${description}</span>` : nothing}
          <div class="metadata">
            ${assignee.trim()
              ? html`<span class="assignee" part="assignee">${formatMessage(
                  context,
                  'taskList.assignedTo',
                  'Assigned to {assignee}',
                  { assignee },
                )}</span>`
              : nothing}
            ${task.progress !== undefined ? html`
              <span class="progress-wrap" part="progress">
                <span class="progress-label">${formatMessage(
                  context,
                  'taskList.progressComplete',
                  '{progress}% complete',
                  { progress: task.progress },
                )}</span>
                <span class="track" role="progressbar" aria-label=${formatMessage(
                  context,
                  'taskList.progressLabel',
                  '{title} progress',
                  { title },
                )} aria-valuemin="0" aria-valuemax="100" aria-valuenow=${String(task.progress)}>
                  <span class="fill" style=${`inline-size: ${task.progress}%`}></span>
                </span>
              </span>
            ` : nothing}
          </div>
        </div>
      </li>
    `;
  }

  private renderOmission(position: 'before' | 'after', count: number): TemplateResult {
    const noun = count === 1 ? 'task' : 'tasks';
    const verb = count === 1 ? 'is' : 'are';
    return html`
      <p
        class=${`omission omission-${position}`}
        id=${`task-list-omission-${position}`}
        part="omission"
        ?hidden=${count === 0}
      >
        ${count > 0 ? `${count} ${noun} ${position} this view ${verb} not shown.` : nothing}
      </p>
    `;
  }

  private renderTasks(kind: SurfaceState = 'ready'): TemplateResult {
    const copy = stateMessage(this, kind);
    const notice = kind === 'loading' || kind === 'streaming' || kind === 'offline';
    const window = visibleTaskWindow(this.tasks, this.current);
    const describedBy = [
      window.before > 0 ? 'task-list-omission-before' : '',
      window.after > 0 ? 'task-list-omission-after' : '',
    ].filter(Boolean).join(' ');
    return html`
      <section class="root" part="root" aria-label=${this.label}>
        <div class="label" part="label">
          <span>${this.label}</span>
          ${notice ? html`<span class="state-notice" part="state" data-kind=${kind}>${stateMark(kind)}${copy.title}</span>` : nothing}
        </div>
        ${this.renderOmission('before', window.before)}
        <ol
          class="tasks"
          part="tasks"
          aria-describedby=${describedBy || nothing}
        >
          ${repeat(window.tasks, (task) => task.id, (task) => this.renderTask(task))}
        </ol>
        ${this.renderOmission('after', window.after)}
        <span class="announcement" role="status" aria-live="polite" aria-atomic="true">${this.announcement}</span>
      </section>
    `;
  }

  /**
   * The list label, then three tasks behind their markers.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span><span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span><span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span>`;
  }

  protected override renderReady(): TemplateResult { return this.renderTasks(); }

  protected override renderStateBlock(kind: SurfaceState = this.stateKind): TemplateResult {
    const copy = stateMessage(this, kind);
    return html`
      <div class="state" part="state" data-kind=${kind}>
        ${this.renderStateBody(
          kind,
          copy.title,
          copy.detail !== undefined ? copy.detail : undefined,
          copy.action !== undefined ? copy.action : undefined,
        )}
      </div>
    `;
  }

  override render(): TemplateResult {
    const kind = this.stateKind;
    if (Array.isArray(this.tasks) && this.tasks.length > 0 && ['ready', 'loading', 'streaming', 'offline'].includes(kind)) return this.renderSurface(this.renderTasks(kind));
    return this.renderSurface(this.renderStateBlock(kind));
  }
}

const itemSchema = z.object({
  id: z.string().trim().min(1).describe('Stable task identity used to reconcile updates.'),
  title: z.string().trim().min(1).describe('Short, human-readable outcome of the task.'),
  description: z.string().optional().describe('Optional supporting detail about the work.'),
  status: z.enum(TASK_STATUSES).optional().describe('Task state: pending, current, completed, or blocked. Defaults to pending.'),
  assignee: z.string().trim().min(1).optional().describe('Human-readable agent or person responsible for this task.'),
  progress: z.number().min(0).max(100).optional().describe('Known percentage complete from 0 through 100. Omit when unknown.'),
});

/** One entry of the `tasks` prop. */
export type TaskListItem = z.infer<typeof itemSchema>;

export const TaskListEntry = defineComponent({
  name: 'TaskList',
  tagName: 'aui-task-list',
  description: 'Show a host-controlled, read-only list of agent tasks with stable identity, ownership, status, and optional known progress. Set current to the single active task id; it wins over stale task-level current statuses. Large plans retain the host array and order while rendering a bounded window around the active task, with omitted context named. Streaming announces fresh changes after mount, including changes outside that window, in bounded batches. This component never starts work or emits actions.',
  props: z.object({
    label: z.string().trim().min(1).describe('Accessible name for this set of agent work.'),
    tasks: z.array(itemSchema).describe('Tasks in the exact order the host wants them read. ids must be unique.'),
    current: z.string().describe('Stable id of the one active task. Wins over task-level current statuses.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Designed surface state. Streaming retains tasks and announces only fresh changes.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' }, { name: 'tasks', kind: 'json' },
    { name: 'current', kind: 'string' }, { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'label', 'tasks', 'task', 'marker', 'content', 'title', 'description', 'status', 'assignee', 'progress', 'omission', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: {
    label: 'Launch preparation', current: 'validate', state: 'ready',
    tasks: [
      { id: 'inventory', title: 'Inventory deployment inputs', description: 'Confirm the governed package set.', status: 'completed', assignee: 'Planner', progress: 100 },
      { id: 'validate', title: 'Validate release evidence', description: 'Check the exact candidate head and gates.', status: 'current', assignee: 'Reviewer', progress: 60 },
      { id: 'publish', title: 'Publish approved artifacts', status: 'pending', assignee: 'Release agent' },
      { id: 'notify', title: 'Send completion notice', status: 'blocked', assignee: 'Coordinator' },
    ],
  } },
  render: ({ props }) => html`<aui-task-list label=${String(props.label ?? '')} .tasks=${(props.tasks as AgentTask[]) ?? []} current=${String(props.current ?? '')} state=${String(props.state ?? 'ready')}></aui-task-list>`,
});

registerComponent(TaskListEntry);
