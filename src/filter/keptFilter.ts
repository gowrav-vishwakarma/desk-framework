import { watch, type Ref } from 'vue';
import { useDeskKept } from '../page/kept';
import { freezeDeskFilter, sameDeskFilter, thawDeskFilter } from './saved';
import type { DeskFilterSpec, DeskFilterValues } from './types';

export interface DeskKeptFilter<V extends DeskFilterValues> {
  /**
   * Sets `values` to the filter the page last showed, or to the spec's defaults, and keeps each filter applied from now
   * on. Call it before the first load, once the spec stands (after a read, when the spec waits for one).
   */
  open: (spec: DeskFilterSpec<V>, values: Ref<V> | Ref<V | null>) => void;
}

/**
 * Keeps a `DeskFilterPanel` page's applied filter while its window is open (`page/kept.ts`). Call it in setup. A page
 * with `useDeskFilterLayouts` has this already.
 */
export function useDeskKeptFilter<V extends DeskFilterValues>(name: string): DeskKeptFilter<V> {
  const kept = useDeskKept<Record<string, unknown>>(`panel:${name}`);
  return {
    open(spec, target) {
      const values = target as Ref<V>;
      values.value = thawDeskFilter(spec, kept.read());
      watch(values, (next) => kept.write(sameDeskFilter(spec, next, spec.defaults()) ? null : freezeDeskFilter(spec, next)), { deep: true });
    },
  };
}
