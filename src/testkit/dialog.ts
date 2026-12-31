import type { DeskClient } from './client';
import type { DeskDialogView } from '../form/dialogSays';
import { deskLimit } from './timing';
import { expectOk } from './user';

/**
 * The question on screen, or null: its title, message, lines, why it was asked (`reasons`, the server's codes),
 * the values it asks for and its answers. A test asserts what the user is asked, then answers as a person
 * (`deskLocators.field(answer.id)`) or with `deskAnswer(client, choice)`.
 */
export async function deskDialog(client: DeskClient): Promise<DeskDialogView | null> {
  return client.dialog();
}

/** The reason codes of the question on screen (empty when it gave none or none is open). */
export async function deskDialogReasons(client: DeskClient): Promise<string[]> {
  return ((await client.dialog())?.reasons ?? []).map((reason) => reason.code);
}

/**
 * Wait until a dialog is on top (a question opens a moment after the click that asks it) and return what it says;
 * null when none opened within the limit (times the time factor).
 */
export async function deskUntilDialog(client: DeskClient, timeoutMs = 10_000): Promise<DeskDialogView | null> {
  const deadline = Date.now() + deskLimit(timeoutMs);
  for (;;) {
    if ((await client.describe('top')).kind === 'dialog') return client.dialog();
    if (Date.now() >= deadline) return null;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/**
 * Answer the question on top once it is open, as a person does: the dialog's `answer` op is a real click on its button
 * (`ok`, `yes`, `no`, `cancel`, `keep`, `save`, `lose`: `DESK_DIALOG_ANSWERS`). Waits until the page is idle after,
 * and returns what was asked so the test can assert it. Fails when no question opens or the answer is refused.
 */
export async function deskAnswer(client: DeskClient, choice: string, timeoutMs = 10_000): Promise<DeskDialogView> {
  const asked = await deskUntilDialog(client, timeoutMs);
  if (!asked) throw new Error(`no question on screen to answer ${choice}`);
  expectOk(await client.act('top', 'answer', { choice }), `answer ${choice} to ${asked.title || asked.path}`);
  await client.waitIdle();
  return asked;
}
