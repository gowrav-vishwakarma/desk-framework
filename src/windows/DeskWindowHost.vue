<template>
  <router-view v-slot="{ Component, route }">
    <template v-if="deskWindowsOn">
      <KeepAlive :include="deskKeptWindowNames">
        <component :is="frameOf(deskActiveWindowId)" v-if="Component && deskActiveWindowId" :key="deskActiveWindowId" :window-id="deskActiveWindowId">
          <!-- The slot runs again in a kept window too: it may read only what that window hands it, never the active window. -->
          <template #default="{ generation }">
            <DeskPageLayer :key="`${deskPageKey(route.fullPath)}#${generation}`" v-bind="nameOf(route.path)">
              <component :is="Component" />
            </DeskPageLayer>
          </template>
        </component>
      </KeepAlive>
      <DeskPageLayer v-if="Component && !deskActiveWindowId" :key="deskPageKey(route.fullPath)" v-bind="nameOf(route.path)">
        <component :is="Component" />
      </DeskPageLayer>
    </template>
    <DeskPageLayer v-else :key="deskPageKey(route.fullPath)" v-bind="nameOf(route.path)">
      <component :is="Component" />
    </DeskPageLayer>
  </router-view>
</template>

<script setup lang="ts">
import { defineComponent, h, type Component as VueComponent } from 'vue';
import DeskPageLayer from '../layout/DeskPageLayer.vue';
import DeskWindowFrame from './DeskWindowFrame.vue';
import { deskActiveWindowId, deskKeptWindowNames, deskWindowComponentName, deskPageKey, deskWindowsOn } from './deskWindows';

/**
 * The routed page area with desk windows: each window is kept alive under its own name, so closing one (or
 * trimming the oldest) drops exactly that window. With windows off it is the plain page area, as before.
 */
const props = defineProps<{ pageName?: (path: string) => string }>();

function nameOf(path: string): { name?: string } {
  return props.pageName ? { name: props.pageName(path) } : {};
}

const frames = new Map<string, VueComponent>();

/** A component per window: KeepAlive keeps and drops cached parts by component name. */
function frameOf(id: string | null): VueComponent | undefined {
  if (!id) return undefined;
  let frame = frames.get(id);
  if (!frame) {
    frame = defineComponent({
      name: deskWindowComponentName(id),
      props: { windowId: { type: String, required: true } },
      setup: (props, { slots }) => () => h(DeskWindowFrame, { windowId: props.windowId }, slots),
    });
    frames.set(id, frame);
  }
  return frame;
}
</script>
