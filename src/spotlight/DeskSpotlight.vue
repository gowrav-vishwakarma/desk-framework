<template>
  <DeskDialog v-model:open="deskSpotlightOpen" panel-class="desk-spotlight" initial-focus="desk-spotlight-input" name="spotlight">
    <div class="desk-spotlight-bar">
      <span class="desk-spotlight-icon" aria-hidden="true">⌕</span>
      <input
        v-model="query"
        class="desk-spotlight-input"
        data-desk-field="desk-spotlight-input"
        placeholder="Search pages, settings, actions…"
        aria-label="Search pages, settings and actions"
        autocomplete="off"
        spellcheck="false"
        @keydown="onKey"
      />
    </div>
    <div ref="listEl" class="desk-spotlight-list">
      <table class="desk-suggest-table">
        <colgroup>
          <col class="desk-spotlight-col-kind" />
          <col />
          <col class="desk-spotlight-col-path" />
          <col class="desk-spotlight-col-key" />
        </colgroup>
        <tbody>
          <tr v-if="nothing" class="hit head">
            <td colspan="4" class="desk-spotlight-empty">{{ query.trim() ? 'Nothing matches' : 'Type to search pages, settings and actions' }}</td>
          </tr>
          <template v-for="group in shown" :key="group.label">
            <tr class="hit head desk-spotlight-group">
              <td colspan="4">{{ group.label }}</td>
            </tr>
            <tr
              v-for="row in group.rows"
              :key="row.hit.entry.id"
              class="hit"
              :class="{ active: row.index === active, 'is-refused': row.hit.entry.refused }"
              :data-desk-spotlight="row.hit.entry.id"
              :title="row.hit.entry.hint"
              @mousemove="active = row.index"
              @click="pick(row.hit.entry)"
            >
              <td class="desk-spotlight-kind" aria-hidden="true">{{ starred(row.hit.entry.id) ? '★' : KIND_MARK[row.hit.entry.kind] }}</td>
              <td class="desk-spotlight-name">
                <span v-if="row.hit.entry.trail" class="desk-spotlight-trail">{{ row.hit.entry.trail }} › </span>
                <span v-for="(part, at) in segments(row.hit)" :key="at" :class="{ 'desk-spotlight-mark': part.mark }">{{ part.text }}</span>
                <span v-if="row.hit.entry.about" class="desk-spotlight-about" :title="row.hit.entry.about">{{ row.hit.entry.about }}</span>
              </td>
              <td class="desk-spotlight-path" :title="row.hit.entry.path">{{ row.hit.entry.path }}</td>
              <td class="desk-spotlight-key"><kbd v-if="row.hit.entry.key">{{ row.hit.entry.key }}</kbd></td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
    <div class="desk-spotlight-foot">
      <span><kbd>↑</kbd><kbd>↓</kbd> move</span>
      <span><kbd>Enter</kbd> open</span>
      <span><kbd>Tab</kbd> next group</span>
      <span><kbd>Ctrl+D</kbd> star</span>
      <span><kbd>Esc</kbd> close</span>
      <span class="desk-spotlight-anywhere"><kbd>{{ deskKeyLabel('desk-spotlight') }}</kbd> anywhere</span>
    </div>
  </DeskDialog>
</template>

<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, shallowRef, watch } from 'vue';
import DeskDialog from '../form/DeskDialog.vue';
import { deskKeyLabel } from '../keys/deskKeymap';
import { useDeskLayer } from '../keys/useDeskLayer';
import { createFuzzySpotlightRanker } from './fuzzyRanker';
import {
  deskSpotlightBoost,
  deskSpotlightGroups,
  deskSpotlightOpen,
  deskSpotlightSaved,
  loadDeskSpotlightSaved,
  noteDeskSpotlightOpened,
  toggleDeskSpotlightStar,
  type DeskSpotlightGroup,
  type DeskSpotlightItem,
} from './spotlight';
import type { DeskSpotlightEntry, DeskSpotlightHit, DeskSpotlightRanker, DeskSpotlightSource } from './types';

/**
 * The spotlight (Ctrl+Space): a search box over the host's sources, in the lookup's look (the suggest table and theme
 * tokens). Entries are read when it opens and ranked as the user types; a source with `search` (records, later) is asked
 * after a pause, and its answer joins the list; `tail` rows (Ask Support AI) close it. Enter opens a row as a menu pick
 * would; the entry is then remembered as recent.
 */
const props = withDefaults(
  defineProps<{
    sources: readonly DeskSpotlightSource[];
    /** Words that mean the same for the default ranker ({ godown: ['warehouse'] }). */
    synonyms?: Readonly<Record<string, readonly string[]>>;
    /** Every short code in use (`SI`), also of pages this user does not have: such a code finds nothing, not a near miss. */
    codes?: readonly string[];
    /** Replaces the default fuzzy ranker (an embeddings one, later). */
    ranker?: DeskSpotlightRanker;
    limit?: number;
  }>(),
  { synonyms: () => ({}), codes: () => [], limit: 30 },
);

const KIND_MARK = { page: '▤', setting: '⚙', action: '＋', record: '◇', ask: '?' } as const;
const SEARCH_PAUSE_MS = 250;

const query = ref('');
const active = ref(0);
const listEl = ref<HTMLElement | null>(null);
const items = shallowRef<DeskSpotlightItem[]>([]);
const found = shallowRef<DeskSpotlightGroup[]>([]);
const ranker = computed(() => props.ranker ?? createFuzzySpotlightRanker({ synonyms: props.synonyms, codes: props.codes, boost: (id) => deskSpotlightBoost(deskSpotlightSaved.value, id) }));

// Entries are read at each opening: the menu, rights and settings may have changed since.
watch(deskSpotlightOpen, (open) => {
  if (!open) {
    abortSearch();
    return;
  }
  void loadDeskSpotlightSaved();
  query.value = '';
  active.value = 0;
  found.value = [];
  opening += 1;
  const mine = opening;
  items.value = [];
  for (const source of props.sources) {
    const entries = source.entries?.() ?? [];
    if (Array.isArray(entries)) add(source.label, entries);
    else void (entries as Promise<readonly DeskSpotlightEntry[]>).then((late) => mine === opening && add(source.label, late), () => undefined);
  }
});

/** The spotlight's opening a late source belongs to: an answer for an earlier one is dropped. */
let opening = 0;
function add(group: string, entries: readonly DeskSpotlightEntry[]): void {
  items.value = [...items.value, ...entries.map((entry) => ({ group, entry }))];
  ranker.value.prepare(items.value.map((item) => item.entry));
}

const groups = computed(() => {
  const local = deskSpotlightGroups(query.value, items.value, ranker.value, deskSpotlightSaved.value, props.limit);
  const tails = query.value.trim()
    ? props.sources.map((source) => source.tail?.(query.value.trim()) ?? null).filter((entry): entry is DeskSpotlightEntry => !!entry)
    : [];
  return [...local, ...found.value, ...(tails.length ? [{ label: 'Ask', hits: tails.map((entry) => ({ entry, score: 0, marks: [] })) }] : [])];
});

interface Row {
  hit: DeskSpotlightHit;
  index: number;
}
const shown = computed(() => {
  let index = 0;
  return groups.value.map((group) => ({ label: group.label, rows: group.hits.map((hit): Row => ({ hit, index: index++ })) }));
});
const rows = computed(() => shown.value.flatMap((group) => group.rows));
/** No match of its own: the ask rows are offered for any words. */
const nothing = computed(() => rows.value.every((row) => row.hit.entry.kind === 'ask'));

// Remote sources (records, later): asked after a pause, the last question only.
let searchTimer = 0;
let controller: AbortController | null = null;
function abortSearch(): void {
  clearTimeout(searchTimer);
  controller?.abort();
  controller = null;
}
watch(query, (text) => {
  active.value = 0;
  abortSearch();
  found.value = [];
  const remote = props.sources.filter((source) => source.search);
  if (!text.trim() || remote.length === 0) return;
  searchTimer = window.setTimeout(() => {
    const mine = new AbortController();
    controller = mine;
    const ask = (source: DeskSpotlightSource): Promise<DeskSpotlightGroup | null> =>
      source.search!(text.trim(), mine.signal).then(
        (entries): DeskSpotlightGroup => ({ label: source.label, hits: entries.map((entry): DeskSpotlightHit => ({ entry, score: 0, marks: [] })) }),
        () => null,
      );
    void Promise.all(remote.map(ask)).then((answers) => {
      if (mine.signal.aborted) return;
      found.value = answers.filter((group): group is DeskSpotlightGroup => group !== null && group.hits.length > 0);
    });
  }, SEARCH_PAUSE_MS);
});
onUnmounted(abortSearch);

watch(active, () => {
  void nextTick(() => listEl.value?.querySelector('tr.hit.active')?.scrollIntoView({ block: 'nearest' }));
});

function starred(id: string): boolean {
  return deskSpotlightSaved.value.stars.includes(id);
}

function segments(hit: DeskSpotlightHit): { text: string; mark: boolean }[] {
  const label = hit.entry.label;
  const parts: { text: string; mark: boolean }[] = [];
  let at = 0;
  for (const [start, end] of hit.marks) {
    if (start > at) parts.push({ text: label.slice(at, start), mark: false });
    parts.push({ text: label.slice(start, end), mark: true });
    at = end;
  }
  if (at < label.length) parts.push({ text: label.slice(at), mark: false });
  return parts;
}

function pick(entry: DeskSpotlightEntry): void {
  deskSpotlightOpen.value = false;
  if (entry.kind !== 'ask') noteDeskSpotlightOpened(entry.id);
  void entry.open();
}

/** The first row of the next (or previous) group. */
function groupStep(delta: 1 | -1): number {
  const starts = shown.value.map((group) => group.rows[0]?.index ?? -1).filter((index) => index >= 0);
  const current = starts.filter((start) => start <= active.value).length - 1;
  return starts[(current + delta + starts.length) % starts.length] ?? 0;
}

function onKey(event: KeyboardEvent): void {
  const count = rows.value.length;
  let handled = true;
  if (event.key === 'ArrowDown' && count) active.value = (active.value + 1) % count;
  else if (event.key === 'ArrowUp' && count) active.value = (active.value - 1 + count) % count;
  else if (event.key === 'Enter' && !event.shiftKey && !event.altKey) {
    const row = rows.value[active.value];
    if (row) pick(row.hit.entry);
  } else if (event.key === 'Tab' && count) active.value = groupStep(event.shiftKey ? -1 : 1);
  else if (event.ctrlKey && event.key.toLowerCase() === 'd') {
    const row = rows.value[active.value];
    if (row && row.hit.entry.kind !== 'ask') toggleDeskSpotlightStar(row.hit.entry.id);
  } else handled = false;
  if (!handled) return;
  event.preventDefault();
  event.stopPropagation();
}

useDeskLayer({ handlers: { 'desk-spotlight': () => (deskSpotlightOpen.value = !deskSpotlightOpen.value) } });
</script>

<style>
/* Near the top, as a search bar, over the page's dimmed backdrop (DeskDialog's). */
.desk-dialog:has(> .desk-dialog-panel.desk-spotlight) {
  align-items: flex-start;
  padding-top: 12vh;
}
.desk-dialog-panel.desk-spotlight {
  display: flex;
  flex-direction: column;
  width: min(760px, calc(100vw - 32px));
  max-width: none;
  max-height: 72vh;
  padding: 0;
  overflow: hidden;
  background: var(--desk-suggest-bg, var(--desk-row-bg));
}
.desk-spotlight-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--desk-grid-line);
  background: var(--desk-row-bg);
}
.desk-spotlight-icon {
  color: var(--desk-muted);
}
.desk-spotlight-input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--desk-text);
  font: inherit;
  font-size: 1.25em;
}
.desk-spotlight-list {
  flex: 1;
  min-height: 0;
  overflow: auto;
}
.desk-spotlight-list .desk-suggest-table {
  width: 100%;
  /* Fixed columns (the colgroup): a long description or path is cut, never widens the list or wraps the row. */
  table-layout: fixed;
}
.desk-spotlight-col-kind {
  width: 2em;
}
.desk-spotlight-col-path {
  width: 34%;
}
.desk-spotlight-col-key {
  width: 7em;
}
.desk-spotlight-list .desk-suggest-table td {
  padding: 4px 8px;
}
.desk-spotlight-list .desk-spotlight-group td {
  background: var(--desk-header-bg);
  color: var(--desk-muted);
  font-size: 0.85em;
  font-weight: 600;
}
.desk-spotlight-list .hit.active td {
  background: var(--desk-suggest-active);
}
.desk-spotlight-kind {
  color: var(--desk-muted);
  text-align: center;
}
/* One line each: the name, its description (whole on hover), the menu path. */
.desk-spotlight-name,
.desk-spotlight-about,
.desk-spotlight-path {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.desk-spotlight-mark {
  color: var(--desk-link);
  font-weight: 700;
}
.desk-spotlight-about {
  display: block;
  color: var(--desk-muted);
  font-size: 0.85em;
}
.desk-spotlight-path {
  color: var(--desk-muted);
}
.desk-spotlight-key {
  text-align: right;
}
.desk-spotlight-list .is-refused .desk-spotlight-name {
  color: var(--desk-denied, var(--desk-muted));
}
.desk-spotlight-empty {
  color: var(--desk-muted);
}
.desk-spotlight :is(.desk-spotlight-key, .desk-spotlight-foot) kbd {
  padding: 0 4px;
  border: 1px solid var(--desk-grid-line);
  border-radius: 3px;
  background: var(--desk-header-bg);
  font: inherit;
  font-size: 0.85em;
}
.desk-spotlight-foot {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  padding: 5px 10px;
  border-top: 1px solid var(--desk-grid-line);
  background: var(--desk-header-bg);
  color: var(--desk-muted);
  font-size: 0.85em;
}
.desk-spotlight-anywhere {
  margin-left: auto;
}
</style>
