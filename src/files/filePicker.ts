/**
 * Opens the system file picker and answers the files chosen (an empty list when the person cancels).
 *
 * The input is made for this one pick and never placed in the page, so no editor has to stay open while the picker
 * has focus (an editor closed on blur would lose the pick) and no template ref is involved. Call it straight from
 * the key or click handler: browsers open a picker only while the person's own action is being handled.
 */
export function pickDeskFiles(options: { accept?: string; multiple?: boolean } = {}): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    if (options.accept) input.accept = options.accept;
    input.multiple = options.multiple === true;
    let done = false;
    const finish = (files: File[]) => {
      if (done) return;
      done = true;
      resolve(files);
    };
    input.addEventListener('change', () => finish(Array.from(input.files ?? [])), { once: true });
    input.addEventListener('cancel', () => finish([]), { once: true });
    input.click();
  });
}

/** The files a paste carries (a screenshot copied to the clipboard, files copied in the file manager). */
export function deskFilesFromClipboard(event: ClipboardEvent): File[] {
  const items = Array.from(event.clipboardData?.items ?? []);
  return items.filter((item) => item.kind === 'file').map((item) => item.getAsFile()).filter((file): file is File => file !== null);
}

/** The files a drop carries. */
export function deskFilesFromDrop(event: DragEvent): File[] {
  return Array.from(event.dataTransfer?.files ?? []);
}
