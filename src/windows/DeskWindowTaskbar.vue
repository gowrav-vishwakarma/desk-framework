<template>
  <div v-if="deskWindowsOn && deskWindows.length" ref="rootEl" class="desk-taskbar" role="tablist" aria-label="Open windows" data-desk-field="desk-taskbar">
    <span
      v-for="(win, index) in deskWindows"
      :key="win.id"
      class="desk-taskbar-item"
      :class="{ 'is-active': win.id === deskActiveWindowId, 'is-minimized': win.minimized, 'is-dirty': dirty(win.id) }"
    >
      <button
        type="button"
        role="tab"
        :aria-selected="win.id === deskActiveWindowId"
        :data-desk-field="`desk-window-${win.id}`"
        :title="tip(win.title, index)"
        @click="pick(win.id)"
        @auxclick.prevent="onAux($event, win.id)"
      >
        <span v-if="index < 9" class="desk-taskbar-no" aria-hidden="true">{{ index + 1 }}</span>
        <span class="desk-taskbar-title">{{ win.title }}</span>
      </button>
      <button
        v-if="win.loadedAt"
        type="button"
        class="desk-taskbar-age"
        :class="`is-${ageState(win)}`"
        :data-desk-field="`desk-window-reload-${win.id}`"
        :title="`Loaded ${ageLabel(win)}${ageLabel(win) === 'just now' ? '' : ' ago'}: reload (${deskKeyLabel('desk-window-refresh')})`"
        @click.stop="reload(win.id)"
      >
        <span class="desk-taskbar-age-icon" aria-hidden="true">⟳</span>{{ ageLabel(win) }}
      </button>
      <button
        type="button"
        class="desk-taskbar-close"
        :data-desk-field="`desk-window-close-${win.id}`"
        :aria-label="`Close ${win.title}`"
        :title="`Close (${deskKeyLabel('desk-window-close')})`"
        @click.stop="closeDeskWindow(win.id)"
      >
        ×
      </button>
    </span>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import { deskKeyLabel } from '../keys/deskKeymap';
import { useDeskLayer } from '../keys/useDeskLayer';
import { deskWindowDirty } from '../form/leaveGuard';
import { useDeskAutomationNode } from '../automation/registry';
import {
  activateDeskWindow,
  closeDeskWindow,
  deskActiveWindowId,
  deskWindows,
  deskAgeLabel,
  deskAgeState,
  deskWindowsOn,
  minimizeDeskWindow,
  refreshDeskWindow,
  nthDeskWindow,
  stepDeskWindow,
} from './deskWindows';

/**
 * The footer's list of open windows: a click brings one up (or minimizes the one on screen), × closes it. Each shows
 * how old its data is, "(5 min)": switching windows never reloads, so this is how a user knows; a click on it reloads
 * that window. The age turns orange, then red, at the times its page set (`useDeskFreshness`).
 *
 * Newest on the left (deskWindows.ts keeps the order); the first nine carry the number of their key (Ctrl+1..9). When
 * the row runs out of width the first three tabs and the one on screen stay whole and the rest squeeze, all in CSS: a
 * squeezed tab keeps its number and its age colour, and shows whole under the pointer.
 */

const rootEl = ref<HTMLElement | null>(null);

// Its buttons sit in a node, as every shell control does (the audit's `outside-node`); the windows themselves are
// read and driven through `__desk.windows`.
useDeskAutomationNode({
  kind: 'toolbar',
  name: () => 'windows',
  el: () => rootEl.value,
  open: () => deskWindowsOn.value && deskWindows.value.length > 0,
  read: () => ({ windows: deskWindows.value.map((win) => ({ id: win.id, title: win.title, active: win.id === deskActiveWindowId.value, minimized: win.minimized, dirty: deskWindowDirty(win.id) })) }),
  brief: () => ({ active: deskActiveWindowId.value, windows: deskWindows.value.map((win) => win.id) }),
});

// One clock for every entry, ticking slowly: the label changes by the minute.
const now = ref(Date.now());
const clock = setInterval(() => {
  now.value = Date.now();
}, 15_000);
onBeforeUnmount(() => clearInterval(clock));

type Win = (typeof deskWindows.value)[number];

function ageLabel(win: Win): string {
  return deskAgeLabel(Math.max(0, now.value - win.loadedAt));
}

function ageState(win: Win): string {
  return deskAgeState(Math.max(0, now.value - win.loadedAt), win.freshness);
}

function dirty(id: string): boolean {
  return deskWindowDirty(id);
}

function tip(title: string, index: number): string {
  if (index >= 9) return title;
  const key = deskKeyLabel(`desk-window-${index + 1}`);
  return `${title} (${key}; ${key} twice: close)`;
}

function reload(id: string): void {
  void refreshDeskWindow(id).then(() => {
    now.value = Date.now();
  });
}

function pick(id: string): void {
  if (id === deskActiveWindowId.value) void minimizeDeskWindow(id);
  else void activateDeskWindow(id);
}

function onAux(event: MouseEvent, id: string): void {
  if (event.button === 1) void closeDeskWindow(id);
}

const on = () => deskWindowsOn.value;
useDeskLayer({
  handlers: {
    'desk-window-next': { when: on, run: () => void stepDeskWindow(1) },
    'desk-window-prev': { when: on, run: () => void stepDeskWindow(-1) },
    'desk-window-minimize': { when: on, run: () => void minimizeDeskWindow() },
    'desk-window-close': { when: on, run: () => void closeDeskWindow() },
    'desk-window-refresh': {
      when: on,
      run: () => {
        void refreshDeskWindow().then(() => {
          now.value = Date.now();
        });
      },
    },
    ...Object.fromEntries(
      Array.from({ length: 9 }, (_, index) => [`desk-window-${index + 1}`, { when: on, run: () => void nthDeskWindow(index + 1) }]),
    ),
  },
});
</script>

<style scoped>
.desk-taskbar {
  display: flex;
  align-items: stretch;
  gap: 2px;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
}
.desk-taskbar-item {
  display: inline-flex;
  flex: 0 1 auto;
  align-items: center;
  max-width: 16rem;
  /* Squeezed: the number and a few letters of the title; the rest is clipped, never laid over the next tab. */
  min-width: 4.5em;
  overflow: hidden;
  border-radius: var(--desk-tab-radius, 4px);
}
/* The newest three and the one on screen (four at most) keep their width; the rest give way, and open up under the pointer. */
.desk-taskbar-item:is(:nth-child(-n + 3), .is-active, :hover, :focus-within) {
  flex-shrink: 0;
}
.desk-taskbar-item > button:first-child {
  display: inline-flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 5px;
  min-width: 4.5em;
  height: 100%;
  padding: 0 4px 0 6px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.desk-taskbar-no {
  flex: none;
  min-width: 1.4em;
  padding: 0 3px;
  border: 1px solid var(--desk-grid-line, lightgray);
  border-radius: 3px;
  background: var(--desk-header-bg, #f1f3f5);
  color: var(--desk-muted, dimgray);
  font-size: 0.8em;
  font-variant-numeric: tabular-nums;
  line-height: 1.35;
  text-align: center;
}
.desk-taskbar-item.is-active .desk-taskbar-no {
  border-color: var(--desk-cursor, #6c8f6c);
  background: var(--desk-cursor, #6c8f6c);
  color: var(--desk-row-bg, #fff);
}
.desk-taskbar-title {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.desk-taskbar-item.is-active {
  background: var(--desk-tab-active-bg, var(--desk-hover-bg, #e9ecef));
  box-shadow: var(--desk-tab-active-mark, inset 0 -2px 0 var(--desk-cursor, #6c8f6c));
  color: var(--desk-tab-active-text, inherit);
}
.desk-taskbar-item.is-minimized {
  opacity: 0.6;
}
.desk-taskbar-item.is-dirty .desk-taskbar-title::after {
  content: ' •';
  color: var(--desk-hint, #8a5a00);
}
.desk-taskbar-item:hover {
  background: var(--desk-tab-hover-bg, var(--desk-hover-bg, #e9ecef));
}
/* The reload: a pill of its own, apart from the tab, so a tab click never reads as a reload. */
.desk-taskbar-age {
  display: inline-flex;
  /* Gives way before the title: a squeezed tab keeps only the icon, in its age colour. */
  flex: 0 8 auto;
  align-items: center;
  min-width: 1.9em;
  overflow: hidden;
  gap: 3px;
  margin: 0 2px;
  padding: 0 6px;
  height: 1.5em;
  border: 1px solid var(--desk-grid-line, lightgray);
  border-radius: 999px;
  background: var(--desk-row-bg, #fff);
  color: var(--desk-muted, dimgray);
  font: inherit;
  font-size: 0.85em;
  white-space: nowrap;
  cursor: pointer;
}
.desk-taskbar-age-icon {
  font-size: 1.05em;
  line-height: 1;
}
.desk-taskbar-age.is-warn {
  color: var(--desk-tone-alert, #b45309);
  border-color: color-mix(in srgb, var(--desk-tone-alert, #b45309) 45%, transparent);
  background: color-mix(in srgb, var(--desk-tone-alert, #b45309) 10%, var(--desk-row-bg, #fff));
}
.desk-taskbar-age.is-stale {
  color: var(--desk-tone-danger, #c0392b);
  border-color: color-mix(in srgb, var(--desk-tone-danger, #c0392b) 45%, transparent);
  background: color-mix(in srgb, var(--desk-tone-danger, #c0392b) 10%, var(--desk-row-bg, #fff));
}
.desk-taskbar-age:hover {
  border-color: currentColor;
}
.desk-taskbar-close {
  flex: none;
  width: 1.4em;
  height: 1.4em;
  margin-right: 4px;
  padding: 0;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--desk-muted, dimgray);
  cursor: pointer;
  line-height: 1;
  visibility: hidden;
}
.desk-taskbar-item:is(:hover, .is-active) .desk-taskbar-close {
  visibility: visible;
}
.desk-taskbar-close:hover {
  background: var(--desk-invalid-bg, #fdecea);
  color: var(--desk-danger, #c0392b);
}
</style>
