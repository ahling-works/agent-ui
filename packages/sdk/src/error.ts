import type { CompositionIssue } from '@ahling_dev/agent-ui-core/recipes';

/** Thrown when a surface or document cannot be used as asked. `issues` says why. */
export class AgentUiError extends Error {
  override readonly name = 'AgentUiError';
  readonly issues: readonly CompositionIssue[];

  constructor(message: string, issues: readonly CompositionIssue[]) {
    super([message, ...issues.map((issue) => `- ${issue.message}`)].join('\n'));
    this.issues = issues;
  }
}
