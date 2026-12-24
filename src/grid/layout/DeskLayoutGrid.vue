<template>
  <DeskGridLayoutTabs :layouts="layouts.layouts.value" :active="layouts.active.value" :live="layouts.live.value" @select="layouts.select" @pin="layouts.togglePin" />
  <DeskGridLayoutNote :note="layouts.note.value" />
  <DeskGrid
    :key="layouts.gridStorageKey.value"
    :ref="bindGrid"
    v-model:rows="rows"
    mode="list"
    show-filter
    :storage-key="layouts.gridStorageKey.value"
    :columns="pickColumn ? [pickColumn, ...layouts.columns.value] : layouts.columns.value"
    v-bind="gridBind"
    :sort-column="layouts.sortColumn.value"
    :sort-descending="layouts.sortDescending.value"
    :filter-values="layouts.filterValues.value"
    :row-actions="layouts.hideActions.value ? undefined : rowActions"
    :layout-designer="layouts.menu.value"
    @open="emit('open', $event)"
    @edit-record="emit('editRecord', $event)"
    @filter="onFilter"
    @sort="layouts.onSort"
    @action="emit('action', $event)"
    @update:hidden="layouts.onHidden"
    @update:picked="picked = $event"
    @layout="designer.onCommand"
  />
  <DeskGridDesigner
    v-if="designer.open.value"
    :open="designer.open.value"
    :layout="designer.draft.value"
    :catalog="layouts.catalog.value"
    :formatters="layouts.formatters.value"
    :samples="rows.slice(0, 3)"
    :list-key="layouts.storageKey"
    :all-layouts="layouts.layouts.value"
    :is-new="designer.isNew.value"
    @update:open="designer.setOpen"
    @save="designer.onSave"
    @delete="designer.onDelete"
    @import-all="designer.onImportAll"
  />
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import DeskGrid from '../DeskGrid.vue';
import DeskGridDesigner from './DeskGridDesigner.vue';
import DeskGridLayoutTabs from './DeskGridLayoutTabs.vue';
import DeskGridLayoutNote from './DeskGridLayoutNote.vue';
import type { useDeskGridDesigner } from './useDeskGridDesigner';
import type { DeskGridLayoutsApi } from './useDeskGridLayouts';
import type { DeskColumn, DeskGridApi, DeskGridRow, DeskRowAction } from '../types';
import type { DeskGridPagingBind } from '../pageSize';

const props = defineProps<{
  layouts: DeskGridLayoutsApi;
  designer: ReturnType<typeof useDeskGridDesigner>;
  gridPaging: DeskGridPagingBind;
  rowActions: (row: DeskGridRow) => DeskRowAction[];
  /** A pick column (`pick: true`) drawn before the layout's columns: the list's rows can be picked for an action. */
  pickColumn?: DeskColumn | null;
}>();

const rows = defineModel<DeskGridRow[]>('rows', { required: true });
/** Picked row ids, as `DeskGrid`'s `v-model:picked` (kept across pages); left unbound, the grid keeps no picks list. */
const picked = defineModel<Array<string | number>>('picked');

const emit = defineEmits<{
  open: [row: DeskGridRow];
  editRecord: [row: DeskGridRow];
  action: [payload: { name: string; row: DeskGridRow }];
  /** A column filter typed, after the layout took it: the list shows other rows (a page may clear its picks). */
  filter: [values: Record<string, string>];
}>();

function onFilter(values: Record<string, string>): void {
  props.layouts.onFilter(values);
  emit('filter', values);
}

/** Paging, the picks list when bound, and the layout's row looks when it has any. */
const gridBind = computed(() => {
  const look = props.layouts.rowLook.value;
  const spacing = props.layouts.spacing.value;
  return {
    ...props.gridPaging,
    ...(spacing ? { spacing } : {}),
    ...(picked.value === undefined ? {} : { picked: picked.value }),
    ...(look ? { rowClass: look.rowClass, rowStyle: look.rowStyle } : {}),
  };
});

// Bars scale to the page on screen: once per loaded page or layout switch, not per cell.
watch([rows, () => props.layouts.barKeys.value], () => props.layouts.measureBars(rows.value), { immediate: true });

const grid = ref<DeskGridApi | null>(null);

function bindGrid(el: unknown): void {
  grid.value = (el as DeskGridApi | null) ?? null;
}

defineExpose({ currentRow: (): DeskGridRow | null => grid.value?.currentRow() ?? null });
</script>
