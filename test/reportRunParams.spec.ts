import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, reactive } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { fakeReportsHost } from './reportsHost';

fakeReportsHost();

const route = reactive<{ params: Record<string, string>; query: Record<string, string> }>({ params: { name: 'sales.route' }, query: {} });
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../src/reports/studioApi', () => ({
  findReport: (name: string) => Promise.resolve({ name, title: 'Route Register', origin: 'system', definition: {} }),
}));
// The view as mounted: each mount records the parameters it opened with.
const opened: Array<Record<string, unknown> | null> = [];
vi.mock('../src/reports/ReportView.vue', () => ({
  default: defineComponent({
    props: { report: Object, initial: Object },
    setup(props) {
      opened.push(props.initial ?? null);
      return () => h('div');
    },
  }),
}));

describe('a studio report run opened with ?p= (a drill-down)', () => {
  it('opens with the parameters passed; the same report opened again with others runs with those, not the last ones', async () => {
    const { default: ReportRunPage } = await import('../src/reports/ReportRunPage.vue');
    route.query = { p: JSON.stringify({ keys: [1] }) };
    const wrapper = mount(ReportRunPage);
    await flushPromises();
    route.query = { p: JSON.stringify({ keys: [3] }) };
    await flushPromises();
    // Decoy: navigating without new parameters (the same ones) does not open it again.
    route.query = { p: JSON.stringify({ keys: [3] }) };
    await flushPromises();
    expect(opened).toEqual([{ keys: [1] }, { keys: [3] }]);
    wrapper.unmount();
  });
});
