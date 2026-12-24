import type { DeskSpotlightEntry, DeskSpotlightHit, DeskSpotlightRanker } from './types';

/**
 * The spotlight's default ranker: plain fuzzy matching, no library, built for a slow PC. `prepare` lowercases and splits
 * every entry once; `rank` then only compares short words (a few hundred entries: well under a millisecond a key).
 *
 * Each word typed must match a word of the entry: whole (or its plural), its start, inside it (3+ letters), with one typo (5+ letters),
 * or as its letters in order from the first one ("whs" for warehouse). A match counts most in the label, then the
 * keywords, the menu path, the description. A word with a synonym (godown: warehouse) matches either. With too few
 * results, entries missing one of several words follow, lower.
 *
 * An entry's short codes (SI, PO) lead once the code is a finished word: a space after it, or other words beside it
 * ("si ", "new si", "si new"). Before that "po" may still become "pos", so it ranks as any other word. A finished code of
 * the host's (`codes`) that no entry carries (a voucher this user's menu does not have) matches only as a whole word:
 * a near miss there would open another voucher.
 */

export interface DeskSpotlightFuzzyOptions {
  /** Words that mean the same; each group matches both ways ({ godown: ['warehouse'] }). */
  synonyms?: Readonly<Record<string, readonly string[]>>;
  /**
   * Kinds listed after every other match (settings: many, alike, changed rarely), unless one's label is exactly the
   * words typed, or the query names the kind. Default: settings.
   */
  quietKinds?: readonly DeskSpotlightEntry['kind'][];
  /** Words that name a kind; typed beside other words, that kind leads ("warehouse setting"). Default: setting(s). */
  kindWords?: Partial<Record<DeskSpotlightEntry['kind'], readonly string[]>>;
  /** Every short code the host uses, also those whose page this user does not have. */
  codes?: readonly string[];
  /** Extra score for an entry by id (starred, opened lately). */
  boost?: (id: string) => number;
}

interface Word {
  text: string;
  /** Where it starts in the lowercased label; -1 outside the label. */
  at: number;
}

interface Prepared {
  entry: DeskSpotlightEntry;
  label: string;
  /** The label's words, plural-free and sorted: "is it exactly what was typed". */
  exact: string;
  /** The label without spaces or marks, so "salesman" finds "Sales Man". */
  joined: string;
  codes: ReadonlySet<string>;
  fields: readonly { words: readonly Word[]; weight: number }[];
}

const WEIGHT = { label: 4, codes: 4, keywords: 3, path: 2, about: 1 } as const;
/** Of two equal matches, a page (where a thing is made) before an action, before a setting (many, and alike). */
const KIND_LEAD: Partial<Record<DeskSpotlightEntry['kind'], number>> = { page: 0.05, action: 0.03 };
/** By a code, the page (the list) before its "New …" however long their names: the lead outweighs a label's length. */
const CODE_LEAD_FACTOR = 10;
/** Larger than any match: a named kind or a finished code goes above, a quiet kind below, everything else. */
const KIND_SHIFT = 100;
const DEFAULT_KIND_WORDS: Partial<Record<DeskSpotlightEntry['kind'], readonly string[]>> = { setting: ['setting', 'settings'] };
/** Fewer full matches than this and entries missing one word fill in. */
const ENOUGH = 5;

function wordsOf(text: string, inLabel: boolean): Word[] {
  const out: Word[] = [];
  for (const found of text.toLowerCase().matchAll(/[\p{L}\p{N}]+/gu)) out.push({ text: found[0], at: inLabel ? (found.index ?? -1) : -1 });
  return out;
}

/** Whether a and b differ by at most one letter added, dropped or changed, or two neighbours swapped ("ledgre"). */
export function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    const at = [...a].findIndex((letter, index) => letter !== b[index]);
    if (at >= 0 && a[at] === b[at + 1] && a[at + 1] === b[at] && a.slice(at + 2) === b.slice(at + 2)) return true;
  }
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < short.length && j < long.length) {
    if (short[i] === long[j]) {
      i += 1;
      j += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) return false;
    if (short.length === long.length) i += 1;
    j += 1;
  }
  return edits + (long.length - j) + (short.length - i) <= 1;
}

/** Words without a plural ending (a last s, then a last e: warehouse(s), batch(es), box(es)), sorted and joined:
 * equal for "Manage Batch" and "batches manage". */
function exactKey(words: readonly string[]): string {
  return words
    .map((word) => (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word).replace(/(?<=..)e$/, ''))
    .sort()
    .join(' ');
}

function isSubsequence(token: string, word: string): boolean {
  let at = 0;
  for (const letter of word) if (letter === token[at]) at += 1;
  return at === token.length;
}

/** The same word, or one of them its plural (s / es): "warehouses" is "warehouse". */
function sameWord(token: string, word: string): boolean {
  const [short, long] = token.length <= word.length ? [token, word] : [word, token];
  return long === short || long === `${short}s` || long === `${short}es`;
}

/** How well one typed word matches one word of an entry, 0 to 1. */
export function wordScore(token: string, word: string): number {
  if (sameWord(token, word)) return 1;
  if (word.startsWith(token)) return 0.9;
  if (token.length >= 3 && word.includes(token)) return 0.6;
  if (token.length >= 5 && withinOneEdit(token, word)) return 0.55;
  // Typing on with a typo: the start of the word within one letter ("warehos" for warehouse).
  if (token.length >= 4 && word.length > token.length && (withinOneEdit(token, word.slice(0, token.length)) || withinOneEdit(token, word.slice(0, token.length + 1)))) return 0.5;
  if (token.length >= 3 && token[0] === word[0] && isSubsequence(token, word)) return 0.35;
  return 0;
}

function synonymMap(groups: Readonly<Record<string, readonly string[]>> = {}): Map<string, string[]> {
  const map = new Map<string, Set<string>>();
  for (const [word, others] of Object.entries(groups)) {
    const all = [word, ...others].map((item) => item.toLowerCase());
    for (const item of all) {
      const set = map.get(item) ?? new Set<string>();
      for (const other of all) if (other !== item) set.add(other);
      map.set(item, set);
    }
  }
  return new Map([...map].map(([word, set]) => [word, [...set]]));
}

function mergeMarks(marks: [number, number][]): [number, number][] {
  const sorted = marks.sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const mark of sorted) {
    const last = out[out.length - 1];
    if (last && mark[0] <= last[1]) last[1] = Math.max(last[1], mark[1]);
    else out.push([mark[0], mark[1]]);
  }
  return out;
}

export function createFuzzySpotlightRanker(options: DeskSpotlightFuzzyOptions = {}): DeskSpotlightRanker {
  const synonyms = synonymMap(options.synonyms);
  const quiet = new Set(options.quietKinds ?? ['setting']);
  const kindOf = new Map<string, DeskSpotlightEntry['kind']>();
  for (const [kind, words] of Object.entries(options.kindWords ?? DEFAULT_KIND_WORDS)) for (const word of words ?? []) kindOf.set(word.toLowerCase(), kind as DeskSpotlightEntry['kind']);
  const hostCodes = new Set((options.codes ?? []).map((code) => code.toLowerCase()));
  let prepared: Prepared[] = [];
  /** The host's codes no entry carries now. */
  let absent = new Set<string>();

  function prepare(entries: readonly DeskSpotlightEntry[]): void {
    prepared = entries.map((entry) => {
      const label = entry.label.toLowerCase();
      const labelWords = wordsOf(entry.label, true);
      const codes = (entry.codes ?? []).flatMap((code) => wordsOf(code, false));
      return {
        entry,
        label,
        exact: exactKey(labelWords.map((word) => word.text)),
        joined: label.replace(/[^\p{L}\p{N}]+/gu, ''),
        codes: new Set(codes.map((code) => code.text)),
        fields: [
          { words: labelWords, weight: WEIGHT.label },
          { words: codes, weight: WEIGHT.codes },
          { words: (entry.keywords ?? []).flatMap((word) => wordsOf(word, false)), weight: WEIGHT.keywords },
          { words: wordsOf(`${entry.trail ?? ''} ${entry.path ?? ''}`, false), weight: WEIGHT.path },
          { words: wordsOf(entry.about ?? '', false), weight: WEIGHT.about },
        ],
      };
    });
    const present = new Set(prepared.flatMap((item) => [...item.codes]));
    absent = new Set([...hostCodes].filter((code) => !present.has(code)));
  }

  /** The best match of one typed word (or a synonym, a little lower) in an entry, and where it is in the label. */
  function tokenMatch(item: Prepared, token: string): { score: number; inLabel: boolean; marks: [number, number][] } {
    let score = 0;
    let inLabel = false;
    const marks: [number, number][] = [];
    const alternatives: [string, number][] = [[token, 1], ...(synonyms.get(token) ?? []).map((word): [string, number] => [word, 0.9])];
    for (const [wanted, factor] of alternatives) {
      for (const field of item.fields) {
        for (const word of field.words) {
          const found = wordScore(wanted, word.text) * field.weight * factor;
          if (found <= 0) continue;
          if (found > score) score = found;
          if (word.at >= 0) {
            inLabel = true;
            const inside = word.text.indexOf(wanted);
            marks.push(inside >= 0 ? [word.at + inside, word.at + inside + wanted.length] : [word.at, word.at + word.text.length]);
          }
        }
      }
      // Across the label's words ("salesman" in "Sales Man").
      if (wanted.length >= 3 && item.joined.includes(wanted)) {
        const found = 0.6 * WEIGHT.label * factor;
        if (found > score) score = found;
        inLabel = true;
      }
    }
    return { score, inLabel, marks };
  }

  function rank(query: string, limit: number): DeskSpotlightHit[] {
    const typed = wordsOf(query, false).map((word) => word.text);
    // "warehouse setting": the kind word picks the kind, the rest is matched. Typed alone it is matched as a word.
    const named = new Set(typed.flatMap((word) => (kindOf.has(word) ? [kindOf.get(word)!] : [])));
    const rest = typed.filter((word) => !kindOf.has(word));
    const tokens = rest.length > 0 ? rest : typed;
    if (rest.length === 0) named.clear();
    if (tokens.length === 0) return [];
    const exact = exactKey(tokens);
    // One word still being typed is not a code yet ("po" on its way to "pos"); a space or another word finishes it.
    const finished = typed.length > 1 || /[^\p{L}\p{N}]$/u.test(query);
    const gone = finished ? tokens.filter((token) => absent.has(token)) : [];
    let coded = false;
    const full: DeskSpotlightHit[] = [];
    const partial: DeskSpotlightHit[] = [];
    for (const item of prepared) {
      if (gone.some((code) => !item.fields.some((field) => field.words.some((word) => word.text === code)))) continue;
      let score = 0;
      let missing = 0;
      let allInLabel = true;
      const marks: [number, number][] = [];
      for (const token of tokens) {
        const match = tokenMatch(item, token);
        if (match.score === 0) missing += 1;
        score += match.score;
        allInLabel &&= match.inLabel;
        marks.push(...match.marks);
      }
      if (missing > 1 || (missing === 1 && tokens.length < 2)) continue;
      if (allInLabel) score += 2;
      if (tokens[0] && item.label.startsWith(tokens[0])) score += 1;
      // Of two equal matches the shorter label is the nearer one; a page leads a setting.
      const byCode = finished && missing === 0 && named.size === 0 && tokens.some((token) => item.codes.has(token));
      score += (options.boost?.(item.entry.id) ?? 0) + (KIND_LEAD[item.entry.kind] ?? 0) * (byCode ? CODE_LEAD_FACTOR : 1) - item.label.length * 0.01;
      coded ||= byCode;
      if (byCode || named.has(item.entry.kind)) score += KIND_SHIFT;
      else if (quiet.has(item.entry.kind) && named.size === 0 && item.exact !== exact) score -= KIND_SHIFT;
      const hit: DeskSpotlightHit = { entry: item.entry, score, marks: mergeMarks(marks) };
      (missing === 0 ? full : partial).push(hit);
    }
    const byScore = (a: DeskSpotlightHit, b: DeskSpotlightHit): number => b.score - a.score;
    full.sort(byScore);
    // A code says exactly what is wanted: no near misses beside it, nor in place of a page the user does not have.
    if (!coded && gone.length === 0 && full.length < ENOUGH) full.push(...partial.sort(byScore).slice(0, ENOUGH - full.length));
    return full.slice(0, limit);
  }

  return { prepare, rank };
}
