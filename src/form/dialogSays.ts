/**
 * What a question dialog says, for anyone reading the screen: a test, an external agent (`testkit/mcp.ts`) or the
 * in-app Support AI. A person sees the title, the message, its lines and the buttons; a reader gets the same, plus why
 * the question was asked (`reasons`: the server's codes) and what each answer does: whether it commits for the user
 * (an AI agent's press is refused there, `automation/agent/gate.ts`) or only reads, backs out or closes.
 */

/** Why the question was asked: one server warning (a 409 "needs confirm"), its code and its words. */
export interface DeskDialogReason {
  code: string;
  message: string;
}

/** A value the question asks for, with what is typed in it now. */
export interface DeskDialogAskedField {
  id: string;
  label: string;
  kind: string;
  required: boolean;
  value: string | number | null;
  options?: readonly { value: unknown; label: string }[];
}

/** What a dialog's owner tells the reader beyond its buttons. */
export interface DeskDialogSays {
  message?: string;
  details?: readonly string[];
  reasons?: readonly DeskDialogReason[];
  fields?: readonly DeskDialogAskedField[];
  /** The buttons (`data-desk-field` ids) that commit for the user: an AI agent may never press them. */
  commits?: readonly string[];
}

/** One answer a reader can give: the button a person clicks, the `answer` choices that press it, what it does. */
export interface DeskDialogAnswer {
  id: string;
  text: string;
  enabled: boolean;
  /** `client.act(path, 'answer', { choice })` choices that press this button. */
  choices: string[];
  /** It commits for the user (a save, a confirm's Yes): only the user, or a test, may press it. */
  commits: boolean;
  /** An AI agent may press it (it reads, backs out, closes or keeps editing). */
  agentMay: boolean;
}

/** The button of each `answer` choice, first found wins (`DeskDialog`'s ANSWERS). */
export const DESK_DIALOG_ANSWERS: Readonly<Record<string, readonly string[]>> = {
  ok: ['confirm-yes', 'notice-ok'],
  yes: ['confirm-yes'],
  cancel: ['confirm-no', 'sheet-cancel'],
  no: ['confirm-no'],
  save: ['leave-save', 'sheet-save'],
  keep: ['leave-keep'],
  lose: ['leave-lose'],
};

/** The dialog's buttons as answers: each with the choices that press it and whether it commits. */
export function deskDialogAnswers(buttons: readonly { id: string; text: string; enabled: boolean }[], commits: readonly string[] = []): DeskDialogAnswer[] {
  const present = new Set(buttons.map((b) => b.id));
  const choicesOf = (id: string) =>
    Object.entries(DESK_DIALOG_ANSWERS)
      .filter(([, ids]) => ids.find((candidate) => present.has(candidate)) === id)
      .map(([choice]) => choice);
  return buttons
    .filter((b) => b.id)
    .map((b) => {
      const commitsHere = commits.includes(b.id);
      return { id: b.id, text: b.text, enabled: b.enabled, choices: choicesOf(b.id), commits: commitsHere, agentMay: !commitsHere };
    });
}

/** The read of what a dialog says, without its `commits` list (that shows on each answer). */
export function deskDialogSaid(says: DeskDialogSays | undefined): Omit<DeskDialogSays, 'commits'> {
  if (!says) return {};
  const { commits: _commits, ...said } = says;
  return said;
}

/** The question on screen, as the driver's `dialog()` call gives it: the topmost open dialog, or null. */
export interface DeskDialogView extends Omit<DeskDialogSays, 'commits'> {
  /** Its node path: `client.act(path, 'answer', { choice })` or `act(path, 'press', { id })` answers it. */
  path: string;
  name: string;
  title: string;
  answers: DeskDialogAnswer[];
}
