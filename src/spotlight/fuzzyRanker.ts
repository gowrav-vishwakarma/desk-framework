import type { DeskSpotlightEntry, DeskSpotlightHit, DeskSpotlightRanker } from './types';

/**
 * The spotlight's default ranker: plain fuzzy matching, no library, built for a slow PC. `prepare` lowercases and splits
 * every entry once; `rank` then only compares short words (a few hundred entries: well under a millisecond a key).
 *
 * Each word typed must match a word of the entry: whole (or its plural), its start, inside it (3+ letters), with one typo (5+ letters),
 * or as its letters in order from the first one ("whs" for warehouse). A match counts most in the label, then the
 * keywords, the menu path, the description. A word with a synonym (godown: warehouse) matches either. With too few
 * results, entries missing one of several words follow, lower.
 */

export interface DeskSpotlightFuzzyOptions {
  /** Words that mean the same; each group matches both ways ({ godown: ['warehouse'] }). */
  synonyms?: Readonly<Record<string, readonly string[]>>;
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
  /** The label without spaces or marks, so "salesman" finds "Sales Man". */
  joined: string;
  fields: readonly { words: readonly Word[]; weight: number }[];
}

const WEIGHT = { label: 4, keywords: 3, path: 2, about: 1 } as const;
/** Of two equal matches, a page (where a thing is made) before an action, before a setting (many, and alike). */
const KIND_LEAD: Partial<Record<DeskSpotlightEntry['kind'], number>> = { page: 0.05, action: 0.03 };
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
  let prepared: Prepared[] = [];

  function prepare(entries: readonly DeskSpotlightEntry[]): void {
    prepared = entries.map((entry) => {
      const label = entry.label.toLowerCase();
      return {
        entry,
        label,
        joined: label.replace(/[^\p{L}\p{N}]+/gu, ''),
        fields: [
          { words: wordsOf(entry.label, true), weight: WEIGHT.label },
          { words: (entry.keywords ?? []).flatMap((word) => wordsOf(word, false)), weight: WEIGHT.keywords },
          { words: wordsOf(entry.path ?? '', false), weight: WEIGHT.path },
          { words: wordsOf(entry.about ?? '', false), weight: WEIGHT.about },
        ],
      };
    });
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
    const tokens = wordsOf(query, false).map((word) => word.text);
    if (tokens.length === 0) return [];
    const full: DeskSpotlightHit[] = [];
    const partial: DeskSpotlightHit[] = [];
    for (const item of prepared) {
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
      score += (options.boost?.(item.entry.id) ?? 0) + (KIND_LEAD[item.entry.kind] ?? 0) - item.label.length * 0.01;
      const hit: DeskSpotlightHit = { entry: item.entry, score, marks: mergeMarks(marks) };
      (missing === 0 ? full : partial).push(hit);
    }
    const byScore = (a: DeskSpotlightHit, b: DeskSpotlightHit): number => b.score - a.score;
    full.sort(byScore);
    if (full.length < ENOUGH) full.push(...partial.sort(byScore).slice(0, ENOUGH - full.length));
    return full.slice(0, limit);
  }

  return { prepare, rank };
}
