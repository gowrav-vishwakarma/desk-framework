import { deskHost } from '../../host';
import { deskEvent } from '../events';

/**
 * The commit gate: an AI agent never commits for the user (no save, post, cancel, confirm, delete or approve), even
 * when asked to. While an agent's call runs (`runAsAgent`), every place that commits asks `agentCommitRefusal` first
 * and stops when refused, whatever the agent used to get there: an op, a click, a key press, a confirm's OK. Read,
 * navigate and fill are free; the user presses the button.
 */

let depth = 0;

/** Whether an agent's call is running now. */
export function agentActing(): boolean {
  return depth > 0;
}

/** Runs an agent's call: every commit it reaches is refused while it runs (awaits included). */
export async function runAsAgent<T>(work: () => Promise<T> | T): Promise<T> {
  depth += 1;
  try {
    return await work();
  } finally {
    depth -= 1;
  }
}

/** What a refused commit answers the agent. */
export interface AgentRefusal {
  ok: false;
  error: string;
  reason: 'agent-commit';
}

/**
 * `null` when the user commits; a refusal (and an `agent-refused` event) while an agent acts. `what` names the commit
 * for the agent ("Save", "the confirm's OK", "action-delete").
 */
export function agentCommitRefusal(what: string): AgentRefusal | null {
  if (!agentActing()) return null;
  deskEvent('agent-refused', what);
  return { ok: false, error: `An AI assistant cannot ${what}: the user must do it. Fill the page, then tell the user what to press.`, reason: 'agent-commit' };
}

/** Key actions that commit (the Save keys, delete): the framework's, and the host's own (`automation.commitActions`). */
const FRAMEWORK_COMMIT_ACTIONS = ['action-save', 'action-form-save', 'action-save-close', 'action-delete'];

export function isCommitAction(actionId: string): boolean {
  return FRAMEWORK_COMMIT_ACTIONS.includes(actionId) || (deskHost().automation?.commitActions ?? []).includes(actionId);
}

/**
 * The last line, at the request: while an agent acts, a write (any method but GET, HEAD or OPTIONS, unless `isRead`
 * says the POST only reads: a report, a lookup) is refused, whatever UI path led to it. A host's HTTP client calls it
 * before sending (an interceptor) and rejects with the refusal.
 */
export function agentWriteRefusal(method: string | undefined, url: string, isRead: (url: string) => boolean = () => false): AgentRefusal | null {
  if (!agentActing()) return null;
  const verb = String(method ?? 'get').toUpperCase();
  if (verb === 'GET' || verb === 'HEAD' || verb === 'OPTIONS' || isRead(url)) return null;
  return agentCommitRefusal(`write ${verb} ${url.split('?')[0]}`);
}
