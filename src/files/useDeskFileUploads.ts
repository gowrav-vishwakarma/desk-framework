import { computed, onBeforeUnmount, ref } from 'vue';
import { deskFileHost, rememberDeskFileCopy } from './fileHost';
import { deskFileRefusal, type DeskFile, type DeskFileRules } from './fileValue';

/** A file on its way to the server. */
export interface DeskFileUpload {
  id: number;
  name: string;
  /** 0..1 */
  progress: number;
}

let nextId = 1;

/**
 * Uploads picked files the moment they are picked (each on its own, in parallel) and answers the stored files in
 * pick order. Refused picks (kind, size, count) and failed uploads come back as `refusals` and are not stored.
 * Removing the field (unmount) aborts what is still on its way.
 */
export function useDeskFileUploads() {
  const pending = ref<DeskFileUpload[]>([]);
  const refusals = ref<string[]>([]);
  const aborts = new Map<number, AbortController>();

  async function uploadOne(file: File): Promise<DeskFile | null> {
    const id = nextId++;
    const abort = new AbortController();
    aborts.set(id, abort);
    pending.value = [...pending.value, { id, name: file.name, progress: 0 }];
    const setProgress = (fraction: number) => {
      pending.value = pending.value.map((item) => (item.id === id ? { ...item, progress: Math.max(0, Math.min(1, fraction)) } : item));
    };
    try {
      const stored = await deskFileHost().upload(file, { onProgress: setProgress, signal: abort.signal });
      rememberDeskFileCopy(stored.path, file);
      return { name: file.name, size: file.size, type: file.type, ...stored };
    } catch (error) {
      if (!abort.signal.aborted) refusals.value = [...refusals.value, `${file.name}: ${error instanceof Error ? error.message : 'the upload failed'}.`];
      return null;
    } finally {
      aborts.delete(id);
      pending.value = pending.value.filter((item) => item.id !== id);
    }
  }

  /** Checks and uploads `files`; `kept` is how many the field holds already. */
  async function upload(files: readonly File[], rules: DeskFileRules, kept = 0): Promise<DeskFile[]> {
    refusals.value = [];
    const taken: File[] = [];
    for (const file of files) {
      const refusal = deskFileRefusal(file, rules, kept + taken.length);
      if (refusal) refusals.value = [...refusals.value, refusal];
      else taken.push(file);
    }
    const stored = await Promise.all(taken.map(uploadOne));
    return stored.filter((file): file is DeskFile => file !== null);
  }

  function abortAll(): void {
    for (const abort of aborts.values()) abort.abort();
  }

  onBeforeUnmount(abortAll);

  return { upload, pending, refusals, busy: computed(() => pending.value.length > 0), abortAll };
}
