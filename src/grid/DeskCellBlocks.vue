<template>
  <template v-for="(block, blockIndex) in blocks" :key="blockIndex">
    <span v-if="block.kind === 'text'" class="desk-cell-value">{{ block.text }}</span>
    <span v-else-if="block.kind === 'line'" class="desk-cell-line desk-cell-value" :class="{ 'has-place': block.spans.some((span) => span.place === 'right') }">
      <span v-for="(span, spanIndex) in block.spans" :key="spanIndex" :class="spanClass(span)" :style="spanStyle(span)"
        ><span v-if="span.icon" class="desk-cell-icon" :class="`is-${span.icon}`" aria-hidden="true" /><span v-if="span.avatar" class="desk-cell-avatar" :class="span.avatar.size ? `is-${span.avatar.size}` : undefined" :style="{ '--desk-avatar-hue': String(span.avatar.hue) }" aria-hidden="true">{{ span.avatar.initials }}</span
        ><span v-if="span.avatar" class="desk-cell-avatar-text">{{ span.shown ?? span.text }}</span><template v-else>{{ span.shown ?? span.text }}</template><span v-if="span.bar !== undefined" class="desk-cell-bar" :class="{ 'is-negative': span.bar < 0 }" aria-hidden="true"
          ><i :style="{ width: `${Math.abs(span.bar) * 100}%` }" /></span></span
      >
    </span>
    <table v-else class="desk-cell-table">
      <thead><tr><th v-for="(head, headIndex) in block.headers" :key="headIndex">{{ head }}</th></tr></thead>
      <tbody>
        <tr v-for="(cells, rowIndex) in block.rows" :key="rowIndex"><td v-for="(cell, cellIndex) in cells" :key="cellIndex">{{ cell }}</td></tr>
      </tbody>
      <caption v-if="block.more > 0">+{{ block.more }} more</caption>
    </table>
  </template>
</template>

<script setup lang="ts">
import { spanClass, spanStyle } from './layout/compile';
import type { DeskCellBlock } from './types';

/** The lines of a layout cell: plain text, styled spans, or a small table. */
defineProps<{ blocks: readonly DeskCellBlock[] }>();
</script>
