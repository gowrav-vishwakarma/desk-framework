<template>
  <div v-show="square.visible && shown" class="input-square" :class="{ editing, idle: !editing }" :style="square.style">
    <slot />
  </div>
</template>

<script setup lang="ts">
/**
 * The cursor box over the active cell. Its own component, so moving it redraws only the box:
 * the grid's template never reads the box's place, and a cursor move draws the rows once.
 */
defineProps<{
  square: { visible: boolean; style: Record<string, string> };
  /** The grid shows a cursor box at all (active, not on a row action, not display-only). */
  shown: boolean;
  editing: boolean;
}>();
</script>
