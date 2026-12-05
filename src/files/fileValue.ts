/**
 * A stored file as the desk sees it: the server's `path` (a key, a `/static/…` path or a full URL, as the backend
 * keeps it), and what is known about it. Name, size and type come from the pick; a value loaded from a record may
 * carry the path alone, and the name is then read from the path.
 */
export interface DeskFile {
  path: string;
  name?: string;
  size?: number;
  type?: string;
}

/** What a file field holds: one file or none, or a list when the field takes several. */
export type DeskFileValue = DeskFile | DeskFile[] | null;

export type DeskFileKind = 'image' | 'pdf' | 'other';

/** The rules a pick is checked against before it is uploaded. The server checks again; these only spare a round trip. */
export interface DeskFileRules {
  /** The `accept` list of a file input: `image/*`, `.pdf`, `image/png,.webp` … Empty takes anything. */
  accept?: string;
  /** Largest file in bytes. */
  maxSize?: number;
  /** Most files the field keeps (several-file fields). */
  maxFiles?: number;
}

const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'apng', 'avif', 'bmp', 'svg']);

function extOf(text: string): string {
  const clean = text.split(/[?#]/)[0] ?? '';
  const dot = clean.lastIndexOf('.');
  return dot < 0 ? '' : clean.slice(dot + 1).toLowerCase();
}

/** One stored value (a path string or an object with `path` / `url`) as a file, or null when it holds none. */
function oneFile(raw: unknown): DeskFile | null {
  if (typeof raw === 'string') return raw.trim() ? { path: raw.trim() } : null;
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const path = typeof record.path === 'string' ? record.path : typeof record.url === 'string' ? record.url : '';
  if (!path.trim()) return null;
  const file: DeskFile = { path: path.trim() };
  if (typeof record.name === 'string' && record.name) file.name = record.name;
  if (typeof record.size === 'number') file.size = record.size;
  if (typeof record.type === 'string' && record.type) file.type = record.type;
  return file;
}

/**
 * Every file a stored value holds, in order: a path, a file object, a list of either, or a comma-joined list of
 * paths (older records keep several files that way). Blanks and the text `null` are no file.
 */
export function deskFilesOf(raw: unknown): DeskFile[] {
  if (raw === null || raw === undefined || raw === 'null') return [];
  if (Array.isArray(raw)) return raw.map(oneFile).filter((file): file is DeskFile => file !== null);
  if (typeof raw === 'string' && raw.includes(',') && !/^data:/i.test(raw)) return deskFilesOf(raw.split(','));
  const file = oneFile(raw);
  return file ? [file] : [];
}

/** The path of a one-file value (what a record keeps and a body sends), or null when it holds none. */
export function deskFilePath(raw: unknown): string | null {
  return deskFilesOf(raw)[0]?.path ?? null;
}

/** The value to store for a field: the first file or null on a one-file field, the list on a several-file one. */
export function deskFileValue(files: readonly DeskFile[], multiple: boolean): DeskFileValue {
  if (multiple) return [...files];
  return files[0] ?? null;
}

/**
 * The name to show. A picked file keeps its own; a stored path drops its folders and the upload's prefixes
 * (`12-1733312345678-bill.pdf`, `si-<uuid>.pdf` keep `bill.pdf` / the whole name when nothing human is left).
 */
export function deskFileName(file: DeskFile): string {
  if (file.name) return file.name;
  const last = decodeURIComponent((file.path.split(/[?#]/)[0] ?? '').split('/').pop() ?? '');
  const human = last.replace(/^\d+-\d{10,}-/, '');
  return human || last || file.path;
}

/** Image, PDF or anything else, from the type when known, else from the path's extension. */
export function deskFileKind(file: DeskFile): DeskFileKind {
  const type = file.type?.toLowerCase() ?? '';
  if (type.startsWith('image/')) return 'image';
  if (type === 'application/pdf') return 'pdf';
  if (/^data:image\//i.test(file.path)) return 'image';
  const ext = extOf(file.name ?? '') || extOf(file.path);
  if (IMAGE_EXT.has(ext)) return 'image';
  if (ext === 'pdf') return 'pdf';
  return 'other';
}

/** `2.4 MB`, `830 KB`, `120 B`. */
export function deskFileSize(bytes: number | undefined): string {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')} MB`;
}

/** Whether a picked file fits an `accept` list (MIME types, `type/*` families and `.ext` endings). */
export function deskFileAccepted(file: { name: string; type: string }, accept: string | undefined): boolean {
  const rules = (accept ?? '').split(',').map((rule) => rule.trim().toLowerCase()).filter(Boolean);
  if (rules.length === 0) return true;
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  return rules.some((rule) => {
    if (rule.startsWith('.')) return name.endsWith(rule);
    if (rule.endsWith('/*')) return type.startsWith(rule.slice(0, -1));
    return type === rule;
  });
}

/**
 * Why a pick is refused, or null when it may be uploaded. `kept` is how many files the field already holds.
 * Messages name the file, so several refusals read on their own.
 */
export function deskFileRefusal(file: { name: string; type: string; size: number }, rules: DeskFileRules, kept = 0): string | null {
  if (!deskFileAccepted(file, rules.accept)) return `${file.name}: this kind of file is not taken here (${rules.accept}).`;
  if (rules.maxSize !== undefined && file.size > rules.maxSize) {
    return `${file.name} is ${deskFileSize(file.size)}; the largest taken is ${deskFileSize(rules.maxSize)}.`;
  }
  if (rules.maxFiles !== undefined && kept >= rules.maxFiles) return `At most ${rules.maxFiles} files are kept here.`;
  return null;
}
