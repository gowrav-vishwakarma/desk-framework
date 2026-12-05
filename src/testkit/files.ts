import type { DeskLocator } from './types';

/** The file chooser a page opens; a Playwright `FileChooser` fits. */
export interface DeskFileChooser {
  setFiles(files: string | string[] | { name: string; mimeType: string; buffer: unknown } | Array<{ name: string; mimeType: string; buffer: unknown }>): Promise<void>;
}

/** A page that reports file choosers; a Playwright `Page` fits. */
export interface DeskFileChooserPage {
  waitForEvent(event: 'filechooser', options?: { timeout?: number }): Promise<DeskFileChooser>;
}

/**
 * Picks files as a person does: runs `open` (a key press or a click that opens the picker, such as
 * `field.press('Control+Enter')`, Enter on a settings cell, or a click on the field's Choose file), answers the
 * browser's chooser with `files` (paths, or `{ name, mimeType, buffer }`), and waits until the field's uploads end.
 * The framework opens the picker from a detached input, so there is no input in the page to fill.
 */
export async function deskPickFile(
  page: DeskFileChooserPage,
  open: () => Promise<void>,
  files: Parameters<DeskFileChooser['setFiles']>[0],
  field?: DeskLocator,
): Promise<void> {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), open()]);
  await chooser.setFiles(files);
  if (field) await field.locator('.is-uploading').first().waitFor({ state: 'detached' });
}
