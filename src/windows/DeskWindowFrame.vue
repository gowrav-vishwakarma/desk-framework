<template>
  <div ref="root" class="desk-window" :data-desk-window="windowId" :class="{ 'is-active': active }">
    <slot />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { DESK_WINDOW_ID, deskActiveWindowId } from './windowContext';
import { markDeskWindowLoaded, setDeskWindowTitle } from './deskWindows';
import { provideDeskWindowRoute } from './windowRoute';

/** One desk window: its own route, its id for the pages in it, and its title from the page's heading. */
const props = defineProps<{ windowId: string }>();
const root = ref<HTMLElement | null>(null);
const active = computed(() => deskActiveWindowId.value === props.windowId);
provide(DESK_WINDOW_ID, props.windowId);
provideDeskWindowRoute(active);
const route = useRoute();

const HEADING = '.desk-page-header__title, h1';

function readTitle(): void {
  const text = root.value?.querySelector(HEADING)?.textContent?.replace(/\s+/g, ' ').trim();
  if (text) setDeskWindowTitle(props.windowId, text);
}

// The heading appears once the page has loaded; watch the window's own subtree, cheaply (text changes only).
let observer: MutationObserver | null = null;
onMounted(() => {
  markDeskWindowLoaded(props.windowId);
  readTitle();
  if (typeof MutationObserver === 'undefined' || !root.value) return;
  let queued = false;
  observer = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      readTitle();
    });
  });
  observer.observe(root.value, { childList: true, subtree: true, characterData: true });
});
onActivated(() => void nextTick(readTitle));
watch(() => route.fullPath, () => {
  markDeskWindowLoaded(props.windowId);
  void nextTick(readTitle);
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<style scoped>
.desk-window {
  display: contents;
}
</style>
