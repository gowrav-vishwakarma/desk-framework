import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import DeskLookupBox from '../src/form/DeskLookupBox.vue';
import { configureDesk } from '../src/host';

/**
 * The box shows its model. A page that asks before it takes a pick ("Change party?") and is answered Cancel keeps the
 * old value: the box showed the picked label while the saved value stayed old (Ankpal auto-tester c3/*-8, -19, -23).
 */
const rows = [{ id: 1, name: 'Alpha Traders' }, { id: 2, name: 'Beta Supplies' }];

function box(takes: boolean) {
  configureDesk({ presets: {}, presetLabels: [], defaultPreset: '', label: (id) => id, searchLookup: async () => rows });
  const wrapper = mount(DeskLookupBox, {
    props: {
      modelValue: 'Alpha Traders',
      variant: 'grid',
      lookup: { labelKey: 'name', valueKey: 'id', columns: [{ id: 'name', header: 'Party', field: 'name' }], minChars: 0 },
      // A bound v-model (as every page has): the page takes the update, or hears it and keeps its value.
      'onUpdate:modelValue': (value: string) => (takes ? void wrapper.setProps({ modelValue: value }) : undefined),
    },
    attachTo: document.body,
  });
  return wrapper;
}

const shown = (wrapper: ReturnType<typeof box>) => (wrapper.get('input').element as HTMLInputElement).value;
const pick = (wrapper: ReturnType<typeof box>, row: Record<string, unknown>) =>
  (wrapper.vm as unknown as { automationPick: (hit: Record<string, unknown>) => void }).automationPick(row);

afterEach(() => configureDesk({ presets: {}, presetLabels: [], defaultPreset: '', label: (id) => id }));

describe('a pick the page does not take', () => {
  it('the box goes back to its model (the old value), the pick still reported', async () => {
    const wrapper = box(false);
    pick(wrapper, rows[1]!);
    await flushPromises();
    expect(shown(wrapper)).toBe('Alpha Traders');
    expect(wrapper.emitted('pick')?.[0]).toEqual([rows[1]]);
    wrapper.unmount();
  });

  it('taken, the new value shows; taken later (after a confirm), it shows then', async () => {
    const taking = box(true);
    pick(taking, rows[1]!);
    await flushPromises();
    expect(shown(taking)).toBe('Beta Supplies');
    taking.unmount();

    const later = box(false);
    pick(later, rows[1]!);
    await flushPromises();
    expect(shown(later)).toBe('Alpha Traders');
    await later.setProps({ modelValue: 'Beta Supplies' });
    await flushPromises();
    expect(shown(later)).toBe('Beta Supplies');
    later.unmount();
  });
});
