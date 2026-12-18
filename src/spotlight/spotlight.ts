import { ref } from 'vue';
import { readDeskPref, writeDeskPref } from '../storage/deskPrefs';
import type { DeskSpotlightEntry, DeskSpotlightHit, DeskSpotlightRanker } from './types';

/** The spotlight on screen (Ctrl+Space, or a host's button). */
export const deskSpotlightOpen = ref(false);

export function openDeskSpotlight(): void {
  deskSpotlightOpen.value = true;
}

/** Starred entries and the ones opened lately (newest first), kept with the user's UI settings. */
export interface DeskSpotlightSaved {
  stars: string[];
  recent: string[];
}

const PREF_KEY = 'desk-spotlight';
const MAX_RECENT = 12;
/** Shown with nothing typed. */
const SHOWN_RECENT = 8;

export const deskSpotlightSaved = ref<DeskSpotlightSaved>({ stars: [], recent: [] });
let loaded: Promise<void> | null = null;

export function loadDeskSpotlightSaved(): Promise<void> {
  loaded ??= readDeskPref<DeskSpotlightSaved>(PREF_KEY).then((saved) => {
    if (saved) deskSpotlightSaved.value = { stars: [...(saved.stars ?? [])], recent: [...(saved.recent ?? [])] };
  });
  return loaded;
}

function save(next: DeskSpotlightSaved): void {
  deskSpotlightSaved.value = next;
  void writeDeskPref(PREF_KEY, next);
}

export function toggleDeskSpotlightStar(id: string): void {
  const { stars, recent } = deskSpotlightSaved.value;
  save({ stars: stars.includes(id) ? stars.filter((item) => item !== id) : [...stars, id], recent });
}

export function noteDeskSpotlightOpened(id: string): void {
  const { stars, recent } = deskSpotlightSaved.value;
  save({ stars, recent: [id, ...recent.filter((item) => item !== id)].slice(0, MAX_RECENT) });
}

/** Starred entries rank higher, then the ones opened lately (the newest most). */
export function deskSpotlightBoost(saved: DeskSpotlightSaved, id: string): number {
  const star = saved.stars.includes(id) ? 1.5 : 0;
  const at = saved.recent.indexOf(id);
  return star + (at < 0 ? 0 : 0.8 * (1 - at / MAX_RECENT));
}

export interface DeskSpotlightGroup {
  label: string;
  hits: DeskSpotlightHit[];
}

/** An entry with the group (its source's label) it shows under. */
export interface DeskSpotlightItem {
  group: string;
  entry: DeskSpotlightEntry;
}

const RELATED_FROM = 3;
const MAX_RELATED = 5;

/**
 * What the spotlight lists. Nothing typed: the starred entries, then the ones opened lately. Typed: the ranker's hits,
 * grouped by source in the order of each group's best hit, then entries the top hits name as related that did not match
 * themselves (the branch page under "warehouse").
 */
export function deskSpotlightGroups(query: string, items: readonly DeskSpotlightItem[], ranker: DeskSpotlightRanker, saved: DeskSpotlightSaved, limit = 30): DeskSpotlightGroup[] {
  const byId = new Map(items.map((item) => [item.entry.id, item]));
  const hitOf = (entry: DeskSpotlightEntry): DeskSpotlightHit => ({ entry, score: 0, marks: [] });
  if (!query.trim()) {
    const pick = (ids: readonly string[]) => ids.map((id) => byId.get(id)?.entry).filter((entry): entry is DeskSpotlightEntry => !!entry).map(hitOf);
    return [
      { label: 'Starred', hits: pick(saved.stars) },
      { label: 'Recent', hits: pick(saved.recent.filter((id) => !saved.stars.includes(id))).slice(0, SHOWN_RECENT) },
    ].filter((group) => group.hits.length > 0);
  }
  const hits = ranker.rank(query, limit);
  const groups = new Map<string, DeskSpotlightHit[]>();
  for (const hit of hits) {
    const group = byId.get(hit.entry.id)?.group ?? '';
    const list = groups.get(group) ?? [];
    list.push(hit);
    groups.set(group, list);
  }
  const shown = new Set(hits.map((hit) => hit.entry.id));
  const related: DeskSpotlightHit[] = [];
  for (const hit of hits.slice(0, RELATED_FROM)) {
    for (const id of hit.entry.related ?? []) {
      const entry = byId.get(id)?.entry;
      if (!entry || shown.has(id) || related.length >= MAX_RELATED) continue;
      shown.add(id);
      related.push(hitOf(entry));
    }
  }
  const out = [...groups].map(([label, list]) => ({ label, hits: list }));
  if (related.length > 0) out.push({ label: 'Related', hits: related });
  return out;
}
