import { computed, ref, watch, type Ref } from 'vue';
import { readDeskPrefOrLocal, writeDeskPref } from '../storage/deskPrefs';
import {
  DESK_COLUMN_MIN_WIDTH,
  columnPin,
  defaultTextLayoutForColumn,
  definedOrderChanged,
  effectiveColumnWidth,
  mergeColumnWidths,
  mergeMiddleOrder,
  mergeTextLayouts,
  middleColumnIds,
  moveMiddleColumnOrder,
  partitionColumnLayout,
  type DeskColumnPin,
} from './deskColumnLayout';
import type { DeskColumn, DeskColumnTextLayout } from './types';

function prefWidthsKey(storageKey: string): string {
  return `grid-widths:${storageKey}`;
}

function prefOrderKey(storageKey: string): string {
  return `grid-order:${storageKey}`;
}

function prefTextLayoutKey(storageKey: string): string {
  return `grid-text-layout:${storageKey}`;
}

/** The order the user dragged, and the page's own order it was made on: once the page (or the layout designer) reorders its columns, it no longer applies. */
interface SavedOrder {
  order: string[];
  defined: string[];
}

const isIds = (value: unknown): value is string[] => Array.isArray(value) && value.every((id) => typeof id === 'string');

/** A saved order; a bare list of ids is one from before the page's order was kept with it. */
function readSavedOrder(value: unknown): SavedOrder | null {
  if (isIds(value)) return value.length ? { order: value, defined: [] } : null;
  const saved = value as Partial<SavedOrder> | null | undefined;
  return saved && isIds(saved.order) && isIds(saved.defined) ? { order: saved.order, defined: saved.defined } : null;
}

export function useDeskColumnLayout(options: {
  columns: Ref<DeskColumn[]>;
  storageKey: Ref<string>;
}) {
  const widths = ref<Record<string, number>>({});
  const savedOrder = ref<SavedOrder | null>(null);
  const definedOrder = computed(() => middleColumnIds(options.columns.value));
  const middleOrder = computed(() => {
    const saved = savedOrder.value;
    return mergeMiddleOrder(options.columns.value, saved && !definedOrderChanged(saved.defined, definedOrder.value) ? saved.order : []);
  });
  const textLayouts = ref<Record<string, DeskColumnTextLayout>>(mergeTextLayouts(options.columns.value, {}));

  const layoutColumns = computed(() => partitionColumnLayout(options.columns.value, middleOrder.value));

  watch(
    () => options.columns.value,
    (columns) => {
      widths.value = mergeColumnWidths(columns, widths.value);
      textLayouts.value = mergeTextLayouts(columns, textLayouts.value);
    },
    { deep: true },
  );

  function effectiveWidth(id: string): number {
    const column = options.columns.value.find((item) => item.id === id)
      ?? layoutColumns.value.find((item) => item.id === id);
    return effectiveColumnWidth(column, widths.value);
  }

  function setWidth(id: string, px: number): void {
    const width = Math.max(DESK_COLUMN_MIN_WIDTH, Math.round(px));
    widths.value = { ...widths.value, [id]: width };
    const key = options.storageKey.value.trim();
    if (key) void writeDeskPref(prefWidthsKey(key), widths.value);
  }

  function effectiveTextLayout(id: string): DeskColumnTextLayout {
    const saved = textLayouts.value[id];
    if (saved) return saved;
    const column = options.columns.value.find((item) => item.id === id);
    if (column?.textLayoutMenu) return defaultTextLayoutForColumn(column);
    return 'ellipsis-end';
  }

  function setTextLayout(id: string, layout: DeskColumnTextLayout): void {
    const column = options.columns.value.find((item) => item.id === id);
    if (!column?.textLayoutMenu) return;
    textLayouts.value = { ...textLayouts.value, [id]: layout };
    const key = options.storageKey.value.trim();
    if (key) void writeDeskPref(prefTextLayoutKey(key), textLayouts.value);
  }

  function moveColumn(dragId: string, beforeId: string | null): boolean {
    const next = moveMiddleColumnOrder(options.columns.value, middleOrder.value, dragId, beforeId);
    if (!next) return false;
    saveOrder({ order: next, defined: definedOrder.value });
    return true;
  }

  function saveOrder(order: SavedOrder | null): void {
    savedOrder.value = order;
    const key = options.storageKey.value.trim();
    if (key) void writeDeskPref(prefOrderKey(key), order);
  }

  /** The user moved, resized or restyled a column. */
  const changed = computed(
    () =>
      Object.keys(widths.value).length > 0 ||
      definedOrder.value.some((id, index) => id !== middleOrder.value[index]) ||
      options.columns.value.some((column) => column.textLayoutMenu && textLayouts.value[column.id] !== defaultTextLayoutForColumn(column)),
  );

  /** Order, widths and text layouts as the page (or its layout) defines them. */
  function reset(): void {
    saveOrder(null);
    widths.value = {};
    textLayouts.value = mergeTextLayouts(options.columns.value, {});
    const key = options.storageKey.value.trim();
    if (!key) return;
    void writeDeskPref(prefWidthsKey(key), {});
    void writeDeskPref(prefTextLayoutKey(key), {});
  }

  function pinOf(id: string): DeskColumnPin | undefined {
    const column = options.columns.value.find((item) => item.id === id);
    return column ? columnPin(column) : undefined;
  }

  async function loadPrefs(): Promise<void> {
    const key = options.storageKey.value.trim();
    if (!key) return;
    const [savedWidths, order, savedTextLayouts] = await Promise.all([
      readDeskPrefOrLocal<Record<string, number>>(prefWidthsKey(key), key),
      readDeskPrefOrLocal<unknown>(prefOrderKey(key), `${key}-order`),
      readDeskPrefOrLocal<Record<string, DeskColumnTextLayout>>(prefTextLayoutKey(key), `${key}-text-layout`),
    ]);
    widths.value = mergeColumnWidths(options.columns.value, savedWidths);
    savedOrder.value = readSavedOrder(order);
    textLayouts.value = mergeTextLayouts(options.columns.value, savedTextLayouts);
  }

  return {
    layoutColumns,
    widths,
    middleOrder,
    textLayouts,
    effectiveWidth,
    effectiveTextLayout,
    setWidth,
    setTextLayout,
    moveColumn,
    changed,
    reset,
    pinOf,
    loadPrefs,
  };
}
