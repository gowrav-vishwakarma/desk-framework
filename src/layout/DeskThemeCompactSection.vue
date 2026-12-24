<template>
  <button
    type="button"
    class="desk-theme-compact"
    role="menuitemcheckbox"
    data-desk-field="desk-compact"
    :aria-checked="deskCompact"
    title="Tables with tight rows and small initials, as in a spreadsheet. Your saved layouts do not change."
    @click="applyDeskCompact(!deskCompact)"
  >
    <span class="name">Compact rows</span>
    <small>Dense tables</small>
    <span class="tick">{{ deskCompact ? '✓' : '' }}</span>
  </button>
</template>

<script setup lang="ts">
import { applyDeskCompact, deskCompact } from '../theme/deskCompact';
</script>

<style scoped>
.desk-theme-compact {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 8px;
  min-height: 26px;
  margin-top: 2px;
  padding: 4px 10px;
  box-sizing: border-box;
  border: 0;
  border-top: 1px solid var(--desk-grid-line, lightgray);
  background: transparent;
  text-align: left;
  font-size: 0.88rem;
  cursor: pointer;
  color: inherit;
}
.desk-theme-compact:hover {
  background: var(--desk-hover-bg, #e9ecef);
}
.desk-theme-compact small {
  color: var(--desk-muted, #6c757d);
}
.name {
  flex: 1;
}
.tick {
  width: 1em;
}
</style>
