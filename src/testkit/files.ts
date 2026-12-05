import type { DeskLocator } from './types';

/** The file chooser a page opens; a Playwright `FileChooser` fits. */
export interface DeskFileChooser {
  setFiles(files: string | readonly string[] | { name: string; mimeType: string; buffer: unknown } | ReadonlyArray<{ name: string; mimeType: string; buffer: unknown }>): Promise<void>;
}

/**
 * Picks files as a person does. `chooser` is the page's wait for its file chooser, made before the picker opens
 * (`page.waitForEvent('filechooser')`); `open` is the key press or click that opens it (Enter or a click on a settings
 * file cell, `field.press('Control+Enter')`, the field's Choose file); the chooser then takes `files` (paths, or
 * `{ name, mimeType, buffer }`). Given the `field`, it waits until the field's uploads end.
 * The framework opens the picker from a detached input, so there is no input in the page to fill.
 */
export async function deskPickFile(
  chooser: Promise<DeskFileChooser>,
  open: () => Promise<void>,
  files: Parameters<DeskFileChooser['setFiles']>[0],
  field?: DeskLocator,
): Promise<void> {
  const [shown] = await Promise.all([chooser, open()]);
  await shown.setFiles(files);
  if (field) await field.locator('.is-uploading').first().waitFor({ state: 'detached' });
}
