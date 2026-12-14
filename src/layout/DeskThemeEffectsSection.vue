<template>
  <div class="desk-theme-effects" data-desk-field="desk-effects">
    <div class="desk-theme-effects-heading" role="presentation">
      Effects
      <small :title="suggestion.reasons.join('\n')">suggested: {{ labelOf(suggestion.level) }}</small>
    </div>
    <button
      type="button"
      class="desk-theme-effects-row"
      data-desk-field="desk-effects-auto"
      :title="suggestion.reasons.join('\n')"
      @click="applyDeskEffects('auto')"
    >
      <span class="name">Auto</span>
      <small>{{ labelOf(suggestion.level) }}</small>
      <span v-if="deskEffectsChoice === 'auto'" class="tick">✓</span>
    </button>
    <button
      v-for="level in DESK_EFFECTS_LEVELS"
      :key="level.id"
      type="button"
      class="desk-theme-effects-row"
      :data-desk-field="`desk-effects-${level.id}`"
      @click="applyDeskEffects(level.id)"
    >
      <span class="name">{{ level.label }}</span>
      <small>{{ level.id === suggestion.level ? 'Suggested' : level.hint }}</small>
      <span v-if="deskEffectsChoice === level.id" class="tick">✓</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { DESK_EFFECTS_LEVELS, applyDeskEffects, deskEffectsChoice, deskEffectsSuggestion as suggestion } from '../theme/deskEffects';
import type { DeskEffectsLevel } from '../theme/deskEffects';

function labelOf(level: DeskEffectsLevel): string {
  return DESK_EFFECTS_LEVELS.find((item) => item.id === level)?.label ?? level;
}
</script>

<style scoped>
.desk-theme-effects-heading {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px 2px;
  font-size: 0.75rem;
  color: var(--desk-muted, #6c757d);
  border-top: 1px solid var(--desk-grid-line, lightgray);
  margin-top: 2px;
}
.desk-theme-effects-row {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 8px;
  min-height: 26px;
  padding: 4px 10px;
  box-sizing: border-box;
  border: 0;
  background: transparent;
  text-align: left;
  font-size: 0.88rem;
  cursor: pointer;
  color: inherit;
}
.desk-theme-effects-row:hover {
  background: var(--desk-hover-bg, #e9ecef);
}
.desk-theme-effects-row small {
  color: var(--desk-muted, #6c757d);
}
.name {
  flex: 1;
}
.tick {
  width: 1em;
}
</style>
