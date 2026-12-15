import { ref, type Ref } from 'vue';
import type { DeskActionTone } from '../grid/types';
import type { DeskSelectOption } from '../grid/types';
import { agentCommitRefusal } from '../automation/agent/gate';
import type { DeskDialogReason } from './dialogSays';

/** A value the question asks for (an action's input: a cancellation reason, a date, a choice), drawn by `DeskField`. */
export interface DeskConfirmField {
  id: string;
  label: string;
  kind?: 'text' | 'textarea' | 'date' | 'number' | 'select';
  /** A select's choices (Yes / No, a status, …). */
  options?: readonly DeskSelectOption[];
  required?: boolean;
}

export type DeskConfirmValues = Record<string, string | number | null>;

/** The question on screen, if any. `DeskConfirmHost` shows it and calls `answerDeskConfirm`. */
export interface DeskConfirmRequest {
  title: string;
  message: string;
  details: readonly string[];
  okLabel: string;
  cancelLabel: string;
  tone?: DeskActionTone;
  /** Values asked with the question, typed into `values` (`askDeskInput`). */
  fields?: readonly DeskConfirmField[];
  values?: DeskConfirmValues;
  /** Why it is asked: the server's warnings (code + words), read by tests and agents (`dialogSays.ts`). */
  reasons?: readonly DeskDialogReason[];
}

export const deskConfirmAsked: Ref<DeskConfirmRequest | null> = ref(null);
let pending: ((ok: boolean) => void) | null = null;

/**
 * Ask a yes/no question. Resolves `true` for OK and `false` for Cancel, Escape, or a second ask
 * while one is already open. A host mounts `DeskConfirmHost` once so the question has a place to show.
 */
export function askDeskConfirm(request: {
  title: string;
  message: string;
  details?: readonly string[];
  okLabel?: string;
  cancelLabel?: string;
  tone?: DeskActionTone;
  reasons?: readonly DeskDialogReason[];
}): Promise<boolean> {
  if (pending) return Promise.resolve(false);
  return new Promise((resolve) => {
    pending = resolve;
    deskConfirmAsked.value = {
      title: request.title,
      message: request.message,
      details: request.details ?? [],
      okLabel: request.okLabel ?? 'OK',
      cancelLabel: request.cancelLabel ?? 'Cancel',
      ...(request.tone ? { tone: request.tone } : {}),
      ...(request.reasons?.length ? { reasons: request.reasons } : {}),
    };
  });
}

/** The dialog's answer. `true` is OK, `false` is Cancel or Escape. */
export function answerDeskConfirm(ok: boolean): void {
  // An AI agent may say no (Cancel), never yes: confirming is the user's (`automation/agent/gate.ts`).
  if (ok && agentCommitRefusal("confirm the question")) return;
  const resolve = pending;
  pending = null;
  deskConfirmAsked.value = null;
  resolve?.(ok);
}

/**
 * Ask for values with the question (an action's inputs): resolves the values typed on OK (a required one left empty
 * keeps the dialog open), `null` on Cancel or Escape.
 */
export async function askDeskInput(request: {
  title: string;
  message: string;
  fields: readonly DeskConfirmField[];
  okLabel?: string;
  cancelLabel?: string;
  tone?: DeskActionTone;
}): Promise<DeskConfirmValues | null> {
  const values: DeskConfirmValues = Object.fromEntries(request.fields.map((field) => [field.id, null]));
  const asked = askDeskConfirm(request);
  if (deskConfirmAsked.value) deskConfirmAsked.value = { ...deskConfirmAsked.value, fields: request.fields, values };
  const ok = await asked;
  return ok ? { ...values } : null;
}
