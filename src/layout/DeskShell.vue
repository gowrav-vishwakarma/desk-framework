<template>
  <q-layout view="hHh lpR fFf" class="desk-shell" :data-desk-tint="tint || undefined">
    <q-header class="desk-top" elevated>
      <slot name="header" />
    </q-header>
    <q-page-container>
      <slot name="bar" />
      <div class="desk-body">
        <slot />
      </div>
      <slot name="status" />
    </q-page-container>
    <slot name="overlay" />
  </q-layout>
</template>

<script setup lang="ts">
import '../theme/desk-tokens.css';
import '../theme/desk-grid.css';
import '../theme/desk-form-layout.css';
import '../theme/themes';
import '../theme/deskFontSize';
import { useDeskShellLayer } from './useDeskShellLayer';

defineProps<{
  /**
   * A subtle tint naming which app part this shell is (an admin panel, a partner panel), so a user always knows
   * where they are. The app gives each tint its colours: `--desk-tint-accent` (a line under the top bar) and
   * `--desk-tint-wash` (a faint wash over the page), under `.desk-shell[data-desk-tint='<name>']`. No tint: as before.
   */
  tint?: string;
}>();

// The shell owns the field-move and section-jump keys, so any host that mounts it gets them.
useDeskShellLayer();
</script>

<style scoped>
.desk-shell {
  background: var(--desk-canvas-bg, var(--desk-row-bg, #fff));
  color: var(--desk-text, #212529);
  /* Stay one viewport tall. The header is fixed, so the page container's padding
     already clears it. A fixed subtraction (header 32, bar 33, status 25) was
     short of the real chrome and left a window scrollbar on an empty page. */
  height: 100vh;
  max-height: 100vh;
  overflow: hidden;
}
.desk-top {
  background: var(--desk-chrome-bg, var(--desk-header-bg, #e9ecef));
  color: var(--desk-chrome-text, var(--desk-text, #212529));
  overflow: visible;
  border-bottom: var(--desk-chrome-border, 0);
  box-shadow: var(--desk-chrome-shadow, none);
}
/* The bar's blur is a layer behind its content, never the bar itself: an element with a backdrop
   filter is a backdrop root, and the menus that open inside the bar could then blur only the bar. */
.desk-top::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  backdrop-filter: blur(var(--desk-chrome-blur, 0px));
}
.desk-shell :deep(.q-page-container) {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-sizing: border-box;
}
.desk-shell[data-desk-tint] {
  background-image: linear-gradient(var(--desk-tint-wash, transparent), var(--desk-tint-wash, transparent));
}
.desk-shell[data-desk-tint] .desk-top {
  box-shadow: inset 0 -3px 0 var(--desk-tint-accent, transparent);
}
.desk-body {
  flex: 1 1 0;
  min-height: 0;
  overflow: auto;
}
</style>
