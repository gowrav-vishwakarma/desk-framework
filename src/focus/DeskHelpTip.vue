<template>
  <Teleport to="body">
    <div class="desk-help-tip" role="tooltip" :style="{ left: `${left}px`, top: `${top}px` }">
      <strong v-if="title">{{ title }}</strong>
      <span>{{ text }}</span>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';

/**
 * A field's or column's help, shown under it by the help key (`field-help`, `?` as the first key: `questionKeys.ts`).
 * Rendered only while open and loaded on first use, so a page carries nothing for it. Focus stays where it was: the
 * next key, a click or a scroll closes it; Escape only closes it, any other key goes on to the field.
 */
const props = defineProps<{ anchor: HTMLElement; text: string; title?: string | undefined }>();
const emit = defineEmits<{ close: [] }>();

const left = ref(0);
const top = ref(0);

function place(): void {
  const box = props.anchor.getBoundingClientRect();
  left.value = Math.max(8, Math.min(box.left, window.innerWidth - 328));
  top.value = box.bottom + 4;
}

function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
  }
  emit('close');
}

const close = (): void => emit('close');

onMounted(() => {
  place();
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('mousedown', close, true);
  window.addEventListener('scroll', close, true);
});

onUnmounted(() => {
  window.removeEventListener('keydown', onKey, true);
  window.removeEventListener('mousedown', close, true);
  window.removeEventListener('scroll', close, true);
});
</script>

<style scoped>
.desk-help-tip {
  position: fixed;
  z-index: 9000;
  max-width: 320px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 8px;
  border: 1px solid var(--desk-border, #9aa4b2);
  background: var(--desk-panel, #fffef2);
  color: var(--desk-text, #1f2933);
  font-size: 12px;
  line-height: 1.35;
  box-shadow: 0 2px 6px rgb(0 0 0 / 18%);
  white-space: pre-line;
}
</style>
