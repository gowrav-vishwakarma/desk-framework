import { deskHost } from '../host';
import type { DeskFile } from './fileValue';

/** How the host stores files and shows them. Given to `configureDesk` as `files`. */
export interface DeskFileHost {
  /**
   * Sends one picked file to the server and answers what to store (its `path`, usually a temporary one that the
   * record's save keeps). `onProgress` takes 0..1; `signal` aborts the upload when the person removes the file.
   */
  upload: (file: File, options: { onProgress?: (fraction: number) => void; signal?: AbortSignal }) => Promise<DeskFile>;
  /**
   * A link the browser can open for a stored file: the public address of a public file, or a short-lived signed
   * link for a private one (it may ask the server, so it can be a promise).
   */
  urlOf: (file: DeskFile) => string | Promise<string>;
  /** How long a link from `urlOf` is reused, in ms (a signed link must be asked again before it ends). 60 s when left out. */
  linkLifetime?: number;
}

export function deskFileHost(): DeskFileHost {
  const files = deskHost().files;
  if (!files) throw new Error('No file host: pass `files` to configureDesk to upload or show files.');
  return files;
}

/** Picked this session: the browser's own copy shows at once, without asking the server for a link. */
const local = new Map<string, string>();
const LOCAL_CAP = 200;
const links = new Map<string, { url: Promise<string>; until: number }>();

/** Remembers the browser's copy of a file just uploaded under `path`. */
export function rememberDeskFileCopy(path: string, file: Blob): void {
  if (typeof URL.createObjectURL !== 'function') return;
  if (local.size >= LOCAL_CAP) {
    const [oldest] = local.entries().next().value ?? [];
    if (oldest !== undefined) {
      URL.revokeObjectURL(local.get(oldest) ?? '');
      local.delete(oldest);
    }
  }
  local.set(path, URL.createObjectURL(file));
}

/** A link to show a file: the session's own copy when it was picked here, else the host's (kept for its lifetime). */
export function deskFileUrl(file: DeskFile): Promise<string> {
  const own = local.get(file.path);
  if (own) return Promise.resolve(own);
  if (/^(data|blob):/i.test(file.path)) return Promise.resolve(file.path);
  const now = Date.now();
  const kept = links.get(file.path);
  if (kept && kept.until > now) return kept.url;
  const host = deskFileHost();
  const url = Promise.resolve(host.urlOf(file));
  links.set(file.path, { url, until: now + (host.linkLifetime ?? 60_000) });
  url.catch(() => links.delete(file.path));
  return url;
}

/** Forgets every link and copy (tests; a host after sign-out). */
export function forgetDeskFileLinks(): void {
  for (const url of local.values()) URL.revokeObjectURL(url);
  local.clear();
  links.clear();
}
