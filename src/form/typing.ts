/**
 * Typing filters: what an input keeps of what is typed or pasted, run on every keystroke (a grid cell, a form field).
 * Each input kind has a default here, so every number box of every product behaves the same; a field or a column may
 * bring its own filter, or `null` to keep everything typed.
 */
export type DeskTyping = (text: string) => string;

/**
 * Numbers only: digits, one decimal point and a leading minus. Letters and other marks (a pasted "1,234.50",
 * "₹ 50") are dropped as they come, so a number box never holds text.
 */
export function numericTyping(text: string): string {
  const sign = text.trimStart().startsWith('-') ? '-' : '';
  const [whole = '', ...rest] = text.replace(/[^\d.]/g, '').split('.');
  return sign + (rest.length ? `${whole}.${rest.join('')}` : whole);
}

const DEFAULT_TYPING: Readonly<Record<string, DeskTyping>> = {
  number: numericTyping,
  currency: numericTyping,
};

/** The filter an input of `kind` runs: its own when given (`null`: none), else the kind's default (none for text). */
export function typingFor(kind: string | undefined, own?: DeskTyping | null): DeskTyping | null {
  if (own === null) return null;
  return own ?? (kind ? DEFAULT_TYPING[kind] ?? null : null);
}

/** `text` through the filter of `kind` (see `typingFor`). */
export function typed(kind: string | undefined, text: string, own?: DeskTyping | null): string {
  const filter = typingFor(kind, own);
  return filter ? filter(text) : text;
}
