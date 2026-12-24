import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DeskGrid from '../src/grid/DeskGrid.vue';
import type { DeskColumn } from '../src/grid/types';

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

afterEach(() => vi.unstubAllGlobals());

describe('grid draw count', () => {
  it('a cursor move draws each row once, and moving the cursor box does not draw the rows again', async () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
    let drawn = 0;
    let measured = 0;
    const columns: DeskColumn[] = [
      {
        id: 'name',
        header: 'Name',
        width: 120,
        blocks: (row) => {
          drawn += 1;
          return [{ kind: 'text', text: String(row.name) }];
        },
        lineCount: () => {
          measured += 1;
          return 1;
        },
      },
    ];
    const rows = Array.from({ length: 40 }, (_, i) => ({ id: i + 1, name: `Row ${i}` }));
    const wrapper = mount(DeskGrid, { props: { mode: 'list', rows, columns }, attachTo: document.body });
    await flushPromises();
    expect(drawn).toBe(rows.length);
    drawn = 0;
    measured = 0;
    const moves = 5;
    for (let i = 0; i < moves; i += 1) {
      await wrapper.get('.table-content').trigger('keydown', { key: 'ArrowDown' });
      await flushPromises();
    }
    // One draw of the rows per move; the gate reads the cursor's own cell once more.
    expect(drawn).toBeLessThanOrEqual(moves * (rows.length + 1));
    expect(measured).toBe(0);
    expect(wrapper.get('.input-square').attributes('style')).toBeDefined();
    wrapper.unmount();
  });
});
