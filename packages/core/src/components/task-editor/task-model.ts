import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';

export const BUSINESS_TASK_STATUSES = ['notStarted', 'inProgress', 'blocked', 'completed'] as const;
export type BusinessTaskStatus = (typeof BUSINESS_TASK_STATUSES)[number];

const text = limitedText().max(512).regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]*$/);
const identity = limitedText().trim().min(1).max(200);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year!, month! - 1, day!));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month! - 1 && parsed.getUTCDate() === day;
}, 'Use a valid calendar date.');

export const businessTaskSchema = z.object({
  id: identity.describe('Stable business-task identity.'),
  title: text.trim().min(1).describe('Short outcome a person can recognize.'),
  status: z.enum(BUSINESS_TASK_STATUSES).describe('Business workflow status.'),
  ownerId: identity.nullable().default(null).describe('Selected owner identity, or null when unassigned.'),
  dueDate: date.nullable().default(null).describe('Due date as YYYY-MM-DD, or null when none is set.'),
  checklist: z.array(z.object({
    id: identity.describe('Stable checklist-item identity.'),
    label: text.trim().min(1).describe('Checklist step.'),
    completed: z.boolean().describe('Whether the checklist step is complete.'),
  }).strict()).max(64).default([]).describe('Bounded checklist in display order.'),
}).strict();

export const taskBoardSchema = z.object({
  label: text.trim().min(1).describe('Accessible name for this set of business tasks.'),
  tasks: z.array(businessTaskSchema).min(1).max(100).describe('Business tasks in host-owned display order.'),
}).strict();

export const taskOwnerSchema = z.object({
  id: identity.describe('Stable owner identity.'),
  label: text.trim().min(1).describe('Human-readable owner name.'),
}).strict();

export type BusinessTask = z.infer<typeof businessTaskSchema>;
export type TaskBoard = z.infer<typeof taskBoardSchema>;
export type TaskOwner = z.infer<typeof taskOwnerSchema>;

function unique(values: readonly string[]): boolean { return new Set(values).size === values.length; }

export function validTaskBoard(value: unknown): TaskBoard | undefined {
  const parsed = taskBoardSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const board = parsed.data;
  if (!unique(board.tasks.map(task => task.id))
    || board.tasks.some(task => !unique(task.checklist.map(item => item.id)))
    || JSON.stringify(board).length > 1_048_576) return undefined;
  return board;
}

export function validTaskOwners(value: unknown): TaskOwner[] | undefined {
  const parsed = z.array(taskOwnerSchema).max(100).safeParse(value);
  if (!parsed.success || !unique(parsed.data.map(owner => owner.id))) return undefined;
  return parsed.data;
}

export const SAMPLE_TASK_BOARD: TaskBoard = taskBoardSchema.parse({
  label: 'Quarterly launch',
  tasks: [
    { id: 'brief', title: 'Review launch brief', status: 'completed', ownerId: 'maya', dueDate: '2026-09-08', checklist: [{ id: 'legal', label: 'Legal review', completed: true }] },
    { id: 'campaign', title: 'Prepare customer campaign', status: 'inProgress', ownerId: 'sam', dueDate: '2026-09-15', checklist: [{ id: 'copy', label: 'Approve copy', completed: true }, { id: 'audience', label: 'Confirm audience', completed: false }] },
    { id: 'handoff', title: 'Complete sales handoff', status: 'notStarted', ownerId: null, dueDate: null, checklist: [] },
  ],
});

export const SAMPLE_TASK_OWNERS: TaskOwner[] = [
  { id: 'maya', label: 'Maya Chen' },
  { id: 'sam', label: 'Sam Rivera' },
];
