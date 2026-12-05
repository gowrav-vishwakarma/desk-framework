import { ref } from 'vue';
import { pickDeskFiles } from './filePicker';
import { deskFilesOf, deskFileValue, type DeskFile, type DeskFileRules } from './fileValue';
import { useDeskFileUploads } from './useDeskFileUploads';

/** How a file cell (settings grid, grid column) treats its value. */
export interface DeskFileCellOptions extends DeskFileRules {
  /** Several files on one cell; its value is then a list. */
  multiple?: boolean;
  /**
   * Upload on pick (the default) and store the file (`{ path, … }`); false keeps the picked `File` itself, for a
   * page that reads the file in the browser (an import sheet) and never stores it.
   */
  upload?: boolean;
}

/**
 * A file value in a cell that is not a field of its own: picks (straight from the key or click), uploads, answers
 * the new value through `done`, and opens the viewer on the files a value holds. One per grid; `refusal` names the
 * cell whose pick was refused and why.
 */
export function useDeskFileCell() {
  const uploads = useDeskFileUploads();
  const viewer = ref<{ files: DeskFile[]; index: number } | null>(null);
  const refusal = ref<{ key: string; text: string } | null>(null);

  function pick(key: string, options: DeskFileCellOptions, current: unknown, done: (value: unknown) => void): void {
    refusal.value = null;
    const multiple = options.multiple === true;
    void pickDeskFiles({ multiple, ...(options.accept ? { accept: options.accept } : {}) }).then(async (picked) => {
      if (picked.length === 0) return;
      if (options.upload === false) {
        done(multiple ? picked : picked[0]);
        return;
      }
      const kept = multiple ? deskFilesOf(current) : [];
      const stored = await uploads.upload(multiple ? picked : picked.slice(0, 1), { ...options, maxFiles: multiple ? options.maxFiles ?? Number.POSITIVE_INFINITY : 1 }, kept.length);
      if (uploads.refusals.value.length > 0) refusal.value = { key, text: uploads.refusals.value.join(' ') };
      if (stored.length > 0) done(deskFileValue([...kept, ...stored], multiple));
    });
  }

  /** Opens the viewer on a value's files; false when it holds none it can show (nothing stored yet, or a picked `File`). */
  function view(current: unknown, index = 0): boolean {
    const files = deskFilesOf(current);
    if (files.length === 0) return false;
    viewer.value = { files, index: Math.min(index, files.length - 1) };
    return true;
  }

  return { pick, view, viewer, refusal, uploads };
}
