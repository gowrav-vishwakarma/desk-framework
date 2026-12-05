/**
 * Opens the system file picker and answers the files chosen (an empty list when the person cancels).
 *
 * Call it straight from a `click` or key handler: browsers show a picker only while the person's own click or key
 * press is being handled (Firefox takes no other event, a `mousedown` included). The input is made for this one
 * pick, hidden in the page while the picker is open (Safari opens none for an input outside the page) and removed
 * after; no editor has to stay open meanwhile, so a blur that closes an editor cannot lose the pick.
 */
export function pickDeskFiles(options: { accept?: string; multiple?: boolean } = {}): Promise<File[]> {
  endOpenPick();
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.className = 'desk-file-picker';
    input.tabIndex = -1;
    input.setAttribute('aria-hidden', 'true');
    if (options.accept) input.accept = options.accept;
    input.multiple = options.multiple === true;
    const finish = (files: File[]) => {
      if (open !== pick) return;
      open = null;
      input.remove();
      resolve(files);
    };
    const pick = { end: () => finish([]) };
    open = pick;
    input.addEventListener('change', () => finish(Array.from(input.files ?? [])), { once: true });
    input.addEventListener('cancel', () => finish([]), { once: true });
    document.body.appendChild(input);
    input.click();
  });
}

/** The pick whose picker is open. A browser that sends no `cancel` leaves it open until the next pick ends it. */
let open: { end: () => void } | null = null;

function endOpenPick(): void {
  open?.end();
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
