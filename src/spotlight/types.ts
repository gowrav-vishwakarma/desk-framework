import type { DeskMenuRefusal } from '../menu/deskMenu';

/**
 * Desk spotlight (Ctrl+Space): one search box over everything a user can go to. The host hands it sources (pages,
 * settings, actions; later records); a ranker orders what matches. Both are plain interfaces, so a later ranker (an
 * embeddings one) or source (records searched on the server) plugs in without touching the overlay.
 */

/** What an entry is: its group and its mark. `record` is for a later server source (an account, a voucher). */
export type DeskSpotlightKind = 'page' | 'setting' | 'action' | 'record' | 'ask';

export interface DeskSpotlightEntry {
  /** Stable across loads (a route, a setting key): stars and recent keep it. */
  id: string;
  kind: DeskSpotlightKind;
  label: string;
  /** Where inside its page, shown muted before the label ("Master Setup › Inventory Setup" › Manage Batch); searched
   * as the path. */
  trail?: string;
  /** Where it sits, as the menu says it ("Masters / Account", "Settings"). */
  path?: string;
  /** One short line on what it does, in the user's words (a few words, not a help text); searched too. */
  about?: string;
  /** Other words people use for it (godown for warehouse); searched, never shown. */
  keywords?: readonly string[];
  /** Short codes people know it by (`SI`, `PO`). Typed as a finished word ("si ", "new si", "si new") a code leads
   * every other match; searched, never shown. */
  codes?: readonly string[];
  /** Ids of entries worth showing beside it (the branch page beside the warehouse one). */
  related?: readonly string[];
  /** The key that opens it, shown at the row's end ("Alt+1"). */
  key?: string;
  /** Shown but refused, as in the menu (the page says why when opened). */
  refused?: DeskMenuRefusal;
  hint?: string;
  /** Go there: the host navigates (a menu pick) or runs the action. */
  open: () => void | Promise<void>;
}

export interface DeskSpotlightSource {
  /** The group title its entries show under ("Pages", "Settings", "Actions"). */
  label: string;
  /**
   * Everything it offers, read when the spotlight opens. A promise is fine (an index loaded on first use, out of the
   * main bundle): its entries join the list when it resolves.
   */
  entries?: () => readonly DeskSpotlightEntry[] | Promise<readonly DeskSpotlightEntry[]>;
  /**
   * Entries found elsewhere for the query (records on the server, later): called after a pause in typing, aborted when
   * the query changes. Shown under the source's label, after the local groups.
   */
  search?: (query: string, signal: AbortSignal) => Promise<readonly DeskSpotlightEntry[]>;
  /** A last row for any query (Ask Support AI: "<query>"); null to add none. */
  tail?: (query: string) => DeskSpotlightEntry | null;
}

/** One entry the ranker kept: its score and the label's matched ranges (start, end), for bold. */
export interface DeskSpotlightHit {
  entry: DeskSpotlightEntry;
  score: number;
  marks: readonly (readonly [number, number])[];
}

/** Orders entries for a query. The default is `fuzzySpotlightRanker`; an embeddings one can replace or wrap it. */
export interface DeskSpotlightRanker {
  /** Called when the entries change (the spotlight opens on new data): build whatever makes `rank` fast. */
  prepare(entries: readonly DeskSpotlightEntry[]): void;
  rank(query: string, limit: number): DeskSpotlightHit[];
}
