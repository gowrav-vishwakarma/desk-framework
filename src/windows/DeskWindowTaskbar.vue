<template>
  <div v-if="deskWindowsOn && deskWindows.length" class="desk-taskbar" role="tablist" aria-label="Open windows" data-desk-field="desk-taskbar">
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
 */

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
  return index < 9 ? `${title} (${deskKeyLabel(`desk-window-${index + 1}`)})` : title;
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
  align-items: center;
  max-width: 14rem;
  min-width: 0;
  border-radius: 4px;
}
.desk-taskbar-item > button:first-child {
  min-width: 0;
  height: 100%;
  padding: 0 4px 0 10px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.desk-taskbar-title {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.desk-taskbar-item.is-active {
  background: var(--desk-hover-bg, #e9ecef);
  box-shadow: inset 0 -2px 0 var(--desk-cursor, #6c8f6c);
}
.desk-taskbar-item.is-minimized {
  opacity: 0.6;
}
.desk-taskbar-item.is-dirty .desk-taskbar-title::after {
  content: ' •';
  color: var(--desk-hint, #8a5a00);
}
.desk-taskbar-item:hover {
  background: var(--desk-hover-bg, #e9ecef);
}
.desk-taskbar-age {
  display: inline-flex;
  align-items: center;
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
.desk-taskbar-age:hover {
  background: var(--desk-hover-bg, #e9ecef);
  color: var(--desk-text, #212529);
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
.desk-taskbar-close {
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
.desk-taskbar-item:is(:hover, .is-active) .desk-taskbar-age {
  display: inline-flex;
  align-items: center;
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
.desk-taskbar-age:hover {
  background: var(--desk-hover-bg, #e9ecef);
  color: var(--desk-text, #212529);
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
.desk-taskbar-close {
  visibility: visible;
}
.desk-taskbar-close:hover {
  background: var(--desk-invalid-bg, #fdecea);
  color: var(--desk-danger, #c0392b);
}
</style>
