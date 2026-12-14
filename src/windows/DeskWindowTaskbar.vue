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
import { deskKeyLabel } from '../keys/deskKeymap';
import { useDeskLayer } from '../keys/useDeskLayer';
import { deskWindowDirty } from '../form/leaveGuard';
import {
  activateDeskWindow,
  closeDeskWindow,
  deskActiveWindowId,
  deskWindows,
  deskWindowsOn,
  minimizeDeskWindow,
  nthDeskWindow,
  stepDeskWindow,
} from './deskWindows';

/** The footer's list of open windows: a click brings one up (or minimizes the one on screen), × closes it. */

function dirty(id: string): boolean {
  return deskWindowDirty(id);
}

function tip(title: string, index: number): string {
  return index < 9 ? `${title} (${deskKeyLabel(`desk-window-${index + 1}`)})` : title;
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
.desk-taskbar-item:is(:hover, .is-active) .desk-taskbar-close {
  visibility: visible;
}
.desk-taskbar-close:hover {
  background: var(--desk-invalid-bg, #fdecea);
  color: var(--desk-danger, #c0392b);
}
</style>
