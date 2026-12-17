/**
 * The controlled run's rules (`automation/control/`), kept pure so they are tested alone: what is a commit, when the
 * controller holds, how long a move is paced. Nothing here touches the page.
 */

/** How the run goes on: one step at a time, until the next commit (or page change), or straight through. */
export type DeskControlMode = 'step' | 'commit' | 'play';

/** What a tool is about to do. `type` is typing (never paced); the rest are moves (paced by the speed). */
export type DeskControlKind = 'act' | 'click' | 'key' | 'type' | 'goto';

export interface DeskControlStep {
  kind: DeskControlKind;
  /** In words, for the bar: "press Save (sheet-save)", "key Enter", "type 'Cash'". */
  what: string;
  /** It saves, confirms, deletes, cancels or closes a dialog: held in `commit` mode. */
  commits?: boolean;
}

/** Why the controller holds before a step, or null to let it run. */
export type DeskControlHold = 'step' | 'commit' | 'page' | null;

/** The speeds offered on the bar: the pause before each move (a click, moving between cells, a key, a page load). */
export const DESK_CONTROL_SPEEDS = [
  { id: 'normal', label: 'Normal', ms: 0 },
  { id: 'slow', label: 'Slow', ms: 400 },
  { id: 'slower', label: 'Slower', ms: 900 },
  { id: 'slowest', label: 'Slowest', ms: 1600 },
] as const;

export type DeskControlSpeed = (typeof DESK_CONTROL_SPEEDS)[number]['id'];

/** Last words of a button id that end something: the step is a commit (`sheet-save`, `confirm-yes`, `leave-lose`). */
export const DESK_COMMIT_WORDS: readonly string[] = ['save', 'cancel', 'close', 'delete', 'confirm', 'yes', 'no', 'ok', 'submit', 'post', 'approve', 'discard', 'lose', 'send'];
const COMMIT_WORDS = new Set(DESK_COMMIT_WORDS);

/** Whether a button id names a commit by its last word (ids are `<thing>-<action>`, `automation/audit.ts`). */
export function idCommits(id: string | null | undefined): boolean {
  if (!id) return false;
  const last = id.toLowerCase().split(/[-_:]/).filter(Boolean).at(-1) ?? '';
  return COMMIT_WORDS.has(last);
}

/** Ops that end a dialog or commit whatever their node says: an answer, a close, a save. */
const COMMIT_OPS = new Set(['answer', 'close', 'save', 'submit', 'delete', 'confirm']);

export function opCommits(op: string, declared: boolean): boolean {
  return declared || COMMIT_OPS.has(op);
}

/**
 * Hold before this step? A page that changed since the last step holds first (the new page is shown before anything
 * runs on it), in every mode but `play`; a commit holds in `step` and `commit`; any step holds in `step`.
 */
export function holdFor(mode: DeskControlMode, step: DeskControlStep, pageChanged: boolean): DeskControlHold {
  // Loading an address is the tool's own setup (`open`): the page it loads is held at the next step instead.
  if (mode === 'play' || step.kind === 'goto') return null;
  if (pageChanged) return 'page';
  if (step.commits) return 'commit';
  return mode === 'step' ? 'step' : null;
}

/** The pause before a step: typing runs at its own speed, every move waits the chosen speed. */
export function paceFor(speed: DeskControlSpeed, step: DeskControlStep): number {
  if (step.kind === 'type') return 0;
  return DESK_CONTROL_SPEEDS.find((s) => s.id === speed)?.ms ?? 0;
}
