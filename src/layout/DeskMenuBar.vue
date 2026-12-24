<template>
  <div ref="root" class="desk-menu" :class="{ armed }" @focusin="onMenuFocus" @focusout="onMenuBlur">
    <div v-for="(item, index) in nodes" :key="item.label" class="desk-menu-item">
      <button
        :ref="(el) => rememberTop(index, el)"
        type="button"
        :data-desk-action="`menu-${menuSlug(item.label)}`"
        :class="{ on: topOn(index), [`desk-menu-refused-${item.refused}`]: Boolean(item.refused) }"
        :title="item.hint ?? ''"
        @click="onTop(item, index)"
      >
        <template v-for="(part, partIndex) in splitAccessLabel(item.label, item.letter)" :key="partIndex">
          <u v-if="part.mark">{{ part.text }}</u>
          <template v-else>{{ part.text }}</template>
        </template>
      </button>
      <DeskMenuFlyout
        v-if="item.children?.length && openPath[0] === index"
        :items="item.children"
        :path="openPath.slice(1)"
        :up="up === true"
        @path="(next) => (openPath = [index, ...next])"
        @pick="pick"
        @value="choose"
      />
    </div>
    <span class="spacer" />
    <slot />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { disarmDeskMenu } from '../keys/dispatcher';
import { useDeskAutomationNode } from '../automation/registry';
import {
  applyDeskMenuKey,
  applyDeskMenuLetter,
  deskMenuTopIndex,
  moveDeskMenuTop,
  splitAccessLabel,
  type DeskMenuNavKey,
  type DeskMenuNode,
} from '../menu/deskMenu';
import DeskMenuFlyout from './DeskMenuFlyout.vue';

/** A top menu button's id names the menu bar and the menu (`menu-masters`): one word would name no thing. */
const menuSlug = (label: string): string => label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';

const props = withDefaults(
  defineProps<{
    items: DeskMenuNode[];
    armed: boolean;
    currentPath: string;
    /** Open menus above the bar, for a menu that sits in the footer. */
    up?: boolean;
  }>(),
  { up: false },
);

const emit = defineEmits<{
  go: [path: string];
  /** A row with a value, not a route. */
  pick: [value: string];
}>();

const root = ref<HTMLElement | null>(null);
const openPath = ref<number[]>([]);
/** Highlighted top menu while Alt is held as a menu focus, before or without a dropdown. */
const menuFocus = ref(-1);
const topButtons: HTMLButtonElement[] = [];
/** Page element that had focus before Alt moved it onto the menu bar. */
let returnFocus: HTMLElement | null = null;
const nodes = computed(() => props.items);

watch(
  () => props.armed,
  (isArmed) => {
    if (isArmed) {
      if (openPath.value.length > 0) return;
      menuFocus.value = deskMenuTopIndex(nodes.value, props.currentPath);
      focusTop(menuFocus.value);
      return;
    }
    // An arrow used to turn the Alt tap off and wipe the menu. An open dropdown stays.
    if (openPath.value.length > 0) return;
    menuFocus.value = -1;
  },
);

function rememberTop(index: number, el: unknown): void {
  if (el instanceof HTMLButtonElement) topButtons[index] = el;
}

function focusTop(index: number): void {
  const button = topButtons[index];
  if (!button) return;
  const active = document.activeElement;
  if (active instanceof HTMLElement && !root.value?.contains(active)) returnFocus = active;
  button.focus();
}

function restoreFocus(): void {
  const back = returnFocus;
  returnFocus = null;
  if (back?.isConnected) back.focus();
}

function closeMenu(restore: boolean): void {
  openPath.value = [];
  menuFocus.value = -1;
  disarmDeskMenu();
  if (restore) restoreFocus();
}

function isCurrent(item: DeskMenuNode | undefined): boolean {
  if (!item?.route || !props.currentPath) return false;
  return props.currentPath === item.route || props.currentPath.startsWith(`${item.route}/`);
}

function topOn(index: number): boolean {
  if (openPath.value.length > 0) return openPath.value[0] === index;
  if (menuFocus.value >= 0) return menuFocus.value === index;
  return isCurrent(nodes.value[index]);
}

function onTop(item: DeskMenuNode, index: number): void {
  menuFocus.value = index;
  if (item.route) {
    pick(item.route);
    return;
  }
  openPath.value = openPath.value[0] === index ? [] : [index];
  focusTop(index);
}

function pick(path: string): void {
  closeMenu(true);
  emit('go', path);
}

function choose(value: string): void {
  closeMenu(true);
  emit('pick', value);
}

/** Open one top menu. A shortcut in the footer uses this. */
function open(index: number): void {
  const item = nodes.value[index];
  if (!item) return;
  menuFocus.value = index;
  openPath.value = item.children?.length ? [index] : [];
  focusTop(index);
}

function onDocClick(event: MouseEvent): void {
  if (root.value?.contains(event.target as Node)) return;
  if (openPath.value.length === 0 && menuFocus.value < 0) return;
  closeMenu(false);
}

function onMenuFocus(event: FocusEvent): void {
  const prev = event.relatedTarget;
  if (prev instanceof HTMLElement && root.value && !root.value.contains(prev)) returnFocus = prev;
}

function onMenuBlur(event: FocusEvent): void {
  const next = event.relatedTarget;
  if (next instanceof Node && root.value?.contains(next)) return;
  if (openPath.value.length === 0 && menuFocus.value < 0) return;
  returnFocus = null;
  closeMenu(false);
}

function takeKey(event: KeyboardEvent): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}

function openFocusedTop(): void {
  const index = menuFocus.value;
  const item = nodes.value[index];
  if (!item) return;
  if (item.children?.length) {
    openPath.value = [index];
    focusTop(index);
    return;
  }
  if (item.route) pick(item.route);
}

function applyNav(key: DeskMenuNavKey): void {
  const result = applyDeskMenuKey(nodes.value, openPath.value, key);
  if (!result) return;
  openPath.value = result.openPath;
  const top = result.openPath[0];
  if (top !== undefined) {
    menuFocus.value = top;
    focusTop(top);
  }
  if (result.pick) choose(result.pick);
  else if (result.navigate) pick(result.navigate);
}

function onMenuKey(event: KeyboardEvent): void {
  if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
  if (openPath.value.length === 0 && menuFocus.value < 0) return;
  const key = event.key;
  if (key === 'Escape') {
    takeKey(event);
    closeMenu(true);
    return;
  }
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    takeKey(event);
    if (openPath.value.length <= 1) {
      const delta = key === 'ArrowRight' ? 1 : -1;
      const current = openPath.value[0] ?? menuFocus.value;
      menuFocus.value = moveDeskMenuTop(nodes.value.length, current, delta);
      openPath.value = openPath.value.length === 1 ? [menuFocus.value] : [];
      focusTop(menuFocus.value);
      return;
    }
    applyNav(key);
    return;
  }
  if (key === 'ArrowDown' || key === 'Enter') {
    takeKey(event);
    if (openPath.value.length === 0) {
      openFocusedTop();
      return;
    }
    applyNav(key);
    return;
  }
  if (key === 'ArrowUp') {
    takeKey(event);
    if (openPath.value.length === 0) return;
    applyNav(key);
    return;
  }
  if (key.length === 1 && /^[a-z0-9]$/i.test(key)) {
    takeKey(event);
    letter(key);
  }
}

function letter(key: string): boolean | 'stay' {
  const result = applyDeskMenuLetter(nodes.value, openPath.value, key);
  openPath.value = result.openPath;
  const top = result.openPath[0];
  if (top !== undefined) {
    menuFocus.value = top;
    focusTop(top);
  }
  if (result.pick) {
    choose(result.pick);
    return true;
  }
  if (result.navigate) {
    pick(result.navigate);
    return true;
  }
  return result.stayArmed ? 'stay' : false;
}

onMounted(() => {
  document.addEventListener('click', onDocClick);
  window.addEventListener('keydown', onMenuKey, true);
});
onUnmounted(() => {
  document.removeEventListener('click', onDocClick);
  window.removeEventListener('keydown', onMenuKey, true);
});

defineExpose({ letter, open });
interface MenuRow {
  label: string;
  route?: string;
  value?: string;
  path: string;
  children?: MenuRow[];
}

function menuRows(items: DeskMenuNode[], prefix: string): MenuRow[] {
  return items
    .filter((item) => !item.separator)
    .map((item) => ({
      label: item.label,
      ...(item.route ? { route: item.route } : {}),
      ...(item.value ? { value: item.value } : {}),
      path: prefix ? `${prefix} > ${item.label}` : item.label,
      ...(item.children?.length ? { children: menuRows(item.children, prefix ? `${prefix} > ${item.label}` : item.label) } : {}),
    }));
}

function findMenu(items: DeskMenuNode[], path: string): DeskMenuNode | null {
  let level = items;
  let found: DeskMenuNode | null = null;
  for (const part of path.split('>').map((text) => text.trim().toLowerCase()).filter(Boolean)) {
    found = level.find((item) => item.label.trim().toLowerCase() === part) ?? null;
    if (!found) return null;
    level = found.children ?? [];
  }
  return found;
}

useDeskAutomationNode({
  kind: 'menu',
  name: () => 'menu-bar',
  el: () => root.value,
  read: () => ({ items: menuRows(nodes.value, ''), open: [...openPath.value], current: props.currentPath }),
  brief: () => ({ current: props.currentPath, open: [...openPath.value] }),
  ops: () => ({
    open: {
      description: 'Choose a menu entry by its path, such as "Masters > Accounts > Account groups". A route entry navigates, a value entry is picked.',
      args: { path: { type: 'string' } },
      run: (args) => {
        const node = findMenu(nodes.value, String(args.path));
        if (!node) return { ok: false, error: `no menu entry ${String(args.path)}`, reason: `top: ${nodes.value.map((item) => item.label).join(' | ')}` };
        if (node.children?.length) return { ok: false, error: `${node.label} is a submenu`, reason: `entries: ${node.children.map((item) => item.label).join(' | ')}` };
        if (node.route) emit('go', node.route);
        else if (node.value) emit('pick', node.value);
        else return { ok: false, error: `${node.label} does nothing` };
        return { ok: true, route: node.route ?? null };
      },
    },
  }),
});
</script>

<style scoped>
.desk-menu {
  display: flex;
  gap: var(--desk-menu-gap, 2px);
  align-items: center;
  min-height: var(--desk-menu-bar-height, 32px);
  padding: 0 var(--desk-menu-bar-pad-x, 6px);
  overflow: visible;
}
.desk-menu-item {
  position: relative;
}
.desk-menu u {
  text-decoration: none;
}
.desk-menu.armed u {
  text-decoration: underline;
  font-weight: 600;
}
.desk-menu-item > button {
  height: var(--desk-menu-item-height, 26px);
  border: 0;
  background: transparent;
  font-size: 0.88rem;
  cursor: pointer;
  color: inherit;
  padding: 0 var(--desk-menu-item-pad-x, 8px);
  white-space: nowrap;
  border-radius: var(--desk-menu-item-radius, 0);
  font-weight: var(--desk-menu-item-weight, normal);
}
.desk-menu-item > button.on {
  background: var(--desk-menu-active-bg, var(--desk-menu-on-bg, #fff));
  color: var(--desk-menu-active-text, inherit);
  border: 1px solid var(--desk-menu-active-line, var(--desk-grid-line, lightgray));
}
/* Hover by theme tokens (unset: no change); :where() keeps it under the open item's look. */
.desk-menu-item > button:where(:hover),
.desk-menu :slotted(button:where(:hover)) {
  background: var(--desk-menu-hover-bg, transparent);
  color: var(--desk-menu-hover-text, inherit);
}
.desk-menu-item > button.desk-menu-refused-permission {
  color: var(--desk-denied, #6b4fa0);
}
.desk-menu-item > button.desk-menu-refused-unavailable {
  color: var(--desk-muted, #6c757d);
}
.desk-menu :slotted(button) {
  height: var(--desk-menu-item-height, 26px);
  border: 0;
  background: transparent;
  font-size: 0.88rem;
  cursor: pointer;
  color: inherit;
  padding: 0 var(--desk-menu-item-pad-x, 8px);
  border-radius: var(--desk-menu-item-radius, 0);
  font-weight: var(--desk-menu-item-weight, normal);
}
.spacer {
  flex: 1;
}
</style>
