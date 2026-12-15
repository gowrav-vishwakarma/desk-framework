import type { DeskClient } from './client';
import type { DeskDialogView } from '../form/dialogSays';

/**
 * The question on screen, or null: its title, message, lines, why it was asked (`reasons`, the server's codes),
 * the values it asks for and its answers. A test asserts what the user is asked, then answers as a person
 * (`deskLocators.field(answer.id)`) or with `client.act(view.path, 'answer', { choice })`.
 */
export async function deskDialog(client: DeskClient): Promise<DeskDialogView | null> {
  return client.dialog();
}

/** The reason codes of the question on screen (empty when it gave none or none is open). */
export async function deskDialogReasons(client: DeskClient): Promise<string[]> {
  return ((await client.dialog())?.reasons ?? []).map((reason) => reason.code);
}
