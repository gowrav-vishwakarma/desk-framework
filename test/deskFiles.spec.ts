import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import DeskFileBox from '../src/files/DeskFileBox.vue';
import { deskFileUrl, forgetDeskFileLinks } from '../src/files/fileHost';
import {
  deskFileAccepted,
  deskFileKind,
  deskFileName,
  deskFileRefusal,
  deskFileSize,
  deskFilePath,
  deskFilesOf,
  deskFileValue,
} from '../src/files/fileValue';
import DeskSettingsGrid from '../src/grid/DeskSettingsGrid.vue';
import { sectionRows } from '../src/grid/settings';
import { configureDesk } from '../src/host';
import type { DeskFileHost } from '../src/files/fileHost';

const plainHost = { presets: {}, presetLabels: [], defaultPreset: '', label: (id: string) => id };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Whether each picker's input was in the page when it asked for the picker. */
const inPageAtPick: boolean[] = [];

/** The system picker answers `files` when an input asks for it (the person picked them). */
function pickerAnswers(files: File[]) {
  return vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
    if (this.type !== 'file') return;
    inPageAtPick.push(this.isConnected);
    Object.defineProperty(this, 'files', { value: files, configurable: true });
    this.dispatchEvent(new Event('change'));
  });
}

function uploadHost(): DeskFileHost & { upload: ReturnType<typeof vi.fn> } {
  return {
    upload: vi.fn(async (file: File) => ({ path: `tenants/t1/temp/${file.name}` })),
    urlOf: (file) => `https://cdn.test/${file.path}`,
  };
}

beforeEach(() => configureDesk(plainHost));
afterEach(() => {
  vi.restoreAllMocks();
  inPageAtPick.length = 0;
  forgetDeskFileLinks();
});

describe('a stored file value', () => {
  it('reads a path, a full URL, an object, a list and a comma-joined list alike; blanks and "null" are no file', () => {
    expect(deskFilesOf('tenants/t1/product/a.png')).toEqual([{ path: 'tenants/t1/product/a.png' }]);
    expect(deskFilesOf({ url: 'https://b.s3/x.pdf', name: 'Bill.pdf' })).toEqual([{ path: 'https://b.s3/x.pdf', name: 'Bill.pdf' }]);
    expect(deskFilesOf('a.png,b.pdf').map((file) => file.path)).toEqual(['a.png', 'b.pdf']);
    expect(deskFilesOf([{ path: 'a.png' }, '', null])).toEqual([{ path: 'a.png' }]);
    expect(deskFilesOf('')).toEqual([]);
    expect(deskFilesOf('null')).toEqual([]);
    expect(deskFilesOf(null)).toEqual([]);
    expect(deskFileValue([{ path: 'a' }, { path: 'b' }], false)).toEqual({ path: 'a' });
    expect(deskFileValue([], false)).toBeNull();
    expect(deskFileValue([{ path: 'a' }], true)).toEqual([{ path: 'a' }]);
  });

  it('answers the path a body sends: the first file of a value, null for none', () => {
    expect(deskFilePath({ path: 'tenants/t1/a.png', name: 'a.png' })).toBe('tenants/t1/a.png');
    expect(deskFilePath(' /static/x.pdf ')).toBe('/static/x.pdf');
    expect(deskFilePath([{ path: 'b.png' }, { path: 'c.png' }])).toBe('b.png');
    expect(deskFilePath(null)).toBeNull();
    expect(deskFilePath('null')).toBeNull();
  });

  it("shows a stored file by its human name: folders and the upload's company-time prefix dropped", () => {
    expect(deskFileName({ path: 'tenants/t1/product/12-1733312345678-front%20view.png' })).toBe('front view.png');
    expect(deskFileName({ path: 'https://b.s3/tenants/t1/si/si-4f2a.pdf?X-Amz=1' })).toBe('si-4f2a.pdf');
    expect(deskFileName({ path: 'x', name: 'Mine.pdf' })).toBe('Mine.pdf');
  });

  it('knows an image from a PDF by type, else by extension; sizes read as people say them', () => {
    expect(deskFileKind({ path: 'a.JPG' })).toBe('image');
    expect(deskFileKind({ path: 'x', type: 'application/pdf' })).toBe('pdf');
    expect(deskFileKind({ path: 'a.xlsx' })).toBe('other');
    expect(deskFileSize(830 * 1024)).toBe('830 KB');
    expect(deskFileSize(2.4 * 1024 * 1024)).toBe('2.4 MB');
    expect(deskFileSize(undefined)).toBe('');
  });

  it('checks a pick against accept (types, families, endings), the size and the count', () => {
    const png = { name: 'a.png', type: 'image/png', size: 2_000 };
    expect(deskFileAccepted(png, 'image/*')).toBe(true);
    expect(deskFileAccepted(png, '.pdf,.png')).toBe(true);
    expect(deskFileAccepted(png, 'application/pdf')).toBe(false);
    expect(deskFileRefusal(png, { accept: '.pdf' })).toMatch(/not taken here/);
    expect(deskFileRefusal(png, { maxSize: 1_000 })).toBe('a.png is 2 KB; the largest taken is 1000 B.');
    expect(deskFileRefusal(png, { maxFiles: 2 }, 2)).toMatch(/At most 2 files/);
    expect(deskFileRefusal(png, { accept: 'image/*', maxSize: 5_000 })).toBeNull();
  });

  it("asks the host for a link once in its lifetime, and shows a file picked here from the browser's own copy", async () => {
    const urlOf = vi.fn(async (file: { path: string }) => `signed:${file.path}`);
    configureDesk({ ...plainHost, files: { upload: vi.fn(), urlOf } });
    expect(await deskFileUrl({ path: 'private/k.pdf' })).toBe('signed:private/k.pdf');
    expect(await deskFileUrl({ path: 'private/k.pdf' })).toBe('signed:private/k.pdf');
    expect(urlOf).toHaveBeenCalledTimes(1);
  });
});

describe('a file setting in the settings grid', () => {
  const rows = sectionRows('s', 'Import', [{ key: 'file', label: 'File', editor: 'file', file: { accept: '.xlsx' } }]);

  async function openCell(wrapper: ReturnType<typeof mount>) {
    const cell = wrapper.get('[data-setting="file"]');
    // A mousedown alone opens nothing (browsers refuse a picker from it); the click opens it, the first one.
    await cell.trigger('mousedown', { button: 0 });
    expect(HTMLInputElement.prototype.click).not.toHaveBeenCalled();
    await cell.trigger('click', { button: 0 });
    await flush();
  }

  it('opens the picker from the click itself and hands over the picked File (the editor sat in a v-for, so its ref was a list and click() never ran)', async () => {
    const sheet = new File(['x'], 'items.xlsx');
    const click = pickerAnswers([sheet]);
    const wrapper = mount(DeskSettingsGrid, { attachTo: document.body, props: { rows, read: () => null } });
    await openCell(wrapper);
    expect(click).toHaveBeenCalledTimes(1);
    expect(wrapper.emitted('change')).toEqual([['file', sheet]]);
    expect(wrapper.find('input[type="file"]').exists()).toBe(false);
    // The picker's input was in the page while it was open (Safari opens none outside it), and is gone after.
    expect(inPageAtPick).toEqual([true]);
    expect(document.querySelector('.desk-file-picker')).toBeNull();
    wrapper.unmount();
  });

  it('uploads on pick when the host stores files, and stores the file the host answered', async () => {
    const files = uploadHost();
    configureDesk({ ...plainHost, files });
    pickerAnswers([new File(['x'], 'logo.png', { type: 'image/png' })]);
    const wrapper = mount(DeskSettingsGrid, {
      attachTo: document.body,
      props: { rows: sectionRows('s', 'Company', [{ key: 'logo', label: 'Logo', editor: 'file', file: { accept: 'image/*' } }]), read: () => null },
    });
    await wrapper.get('[data-setting="logo"]').trigger('click', { button: 0 });
    await flush();
    await flush();
    expect(files.upload).toHaveBeenCalledTimes(1);
    expect(wrapper.emitted('change')).toEqual([['logo', { name: 'logo.png', size: 1, type: 'image/png', path: 'tenants/t1/temp/logo.png' }]]);
    wrapper.unmount();
  });

  it('refuses a pick of the wrong kind under the cell and stores nothing', async () => {
    configureDesk({ ...plainHost, files: uploadHost() });
    pickerAnswers([new File(['x'], 'notes.txt', { type: 'text/plain' })]);
    const wrapper = mount(DeskSettingsGrid, {
      attachTo: document.body,
      props: { rows: sectionRows('s', 'Company', [{ key: 'logo', label: 'Logo', editor: 'file', file: { accept: 'image/*' } }]), read: () => null },
    });
    await wrapper.get('[data-setting="logo"]').trigger('click', { button: 0 });
    await flush();
    await flush();
    expect(wrapper.emitted('change')).toBeUndefined();
    expect(wrapper.get('[data-setting="logo"]').text()).toMatch(/notes\.txt: this kind of file is not taken here/);
    wrapper.unmount();
  });
});

describe('the file field', () => {
  it('uploads a pick and stores it; Delete takes it out and claims the key, so the page does not delete its record', async () => {
    configureDesk({ ...plainHost, files: uploadHost() });
    pickerAnswers([new File(['x'], 'bill.pdf', { type: 'application/pdf' })]);
    const wrapper = mount(DeskFileBox, {
      attachTo: document.body,
      props: { modelValue: null, fieldId: 'bill', 'onUpdate:modelValue': (value: unknown) => wrapper.setProps({ modelValue: value as never }) },
    });
    await wrapper.get('[data-desk-field="bill"]').trigger('keydown', { key: 'Enter', ctrlKey: true });
    await flush();
    await flush();
    expect(wrapper.props('modelValue')).toMatchObject({ path: 'tenants/t1/temp/bill.pdf', name: 'bill.pdf' });
    const del = new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true });
    wrapper.get('[data-desk-field="bill"]').element.dispatchEvent(del);
    await nextTick();
    expect(del.defaultPrevented).toBe(true);
    expect(wrapper.props('modelValue')).toBeNull();
    wrapper.unmount();
  });

  it('keeps several files on a multiple field and stops at its most', async () => {
    configureDesk({ ...plainHost, files: uploadHost() });
    pickerAnswers([new File(['a'], 'a.png', { type: 'image/png' }), new File(['b'], 'b.png', { type: 'image/png' })]);
    const wrapper = mount(DeskFileBox, {
      attachTo: document.body,
      props: { modelValue: [{ path: 'old.png' }], fieldId: 'gallery', multiple: true, maxFiles: 2, 'onUpdate:modelValue': (value: unknown) => wrapper.setProps({ modelValue: value as never }) },
    });
    (wrapper.vm as unknown as { pick: () => void }).pick();
    await flush();
    await flush();
    expect(deskFilesOf(wrapper.props('modelValue')).map((file) => file.path)).toEqual(['old.png', 'tenants/t1/temp/a.png']);
    expect(wrapper.text()).toMatch(/At most 2 files/);
    expect(wrapper.find('[data-desk-action="gallery-file-add"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('a gallery orders its files: Alt+Left / Alt+Right move the current one (keys claimed), the first carries its label', async () => {
    const wrapper = mount(DeskFileBox, {
      attachTo: document.body,
      props: {
        modelValue: [{ path: 'a.png' }, { path: 'b.png' }, { path: 'c.png' }],
        fieldId: 'images',
        multiple: true,
        layout: 'gallery' as const,
        reorder: true,
        firstLabel: 'Cover',
        'onUpdate:modelValue': (value: unknown) => wrapper.setProps({ modelValue: value as never }),
      },
    });
    const box = wrapper.get('[data-desk-field="images"]');
    expect(box.classes()).toContain('is-gallery');
    const paths = () => deskFilesOf(wrapper.props('modelValue')).map((file) => file.path);
    await box.trigger('keydown', { key: 'ArrowRight' });
    await box.trigger('keydown', { key: 'ArrowRight' });
    const back = new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true, cancelable: true });
    box.element.dispatchEvent(back);
    await nextTick();
    expect(back.defaultPrevented).toBe(true);
    expect(paths()).toEqual(['a.png', 'c.png', 'b.png']);
    box.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true, cancelable: true }));
    await nextTick();
    expect(paths()).toEqual(['c.png', 'a.png', 'b.png']);
    // At the front it stays; the current tile is the moved one, and only the first tile carries the label.
    box.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true, cancelable: true }));
    await nextTick();
    expect(paths()).toEqual(['c.png', 'a.png', 'b.png']);
    expect(wrapper.findAll('.desk-file-box-item')[0]!.classes()).toContain('is-current');
    expect(wrapper.findAll('.desk-file-box-first').map((badge) => badge.text())).toEqual(['Cover']);
    wrapper.unmount();
  });

  it('a field without reorder leaves Alt+Left to the page', async () => {
    const wrapper = mount(DeskFileBox, { attachTo: document.body, props: { modelValue: [{ path: 'a.png' }, { path: 'b.png' }], fieldId: 'docs', multiple: true } });
    const back = new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true, cancelable: true });
    wrapper.get('[data-desk-field="docs"]').element.dispatchEvent(back);
    expect(back.defaultPrevented).toBe(false);
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    wrapper.unmount();
  });

  it('a read-only field shows its files and takes no pick, paste or Delete', async () => {
    const click = pickerAnswers([]);
    const wrapper = mount(DeskFileBox, { attachTo: document.body, props: { modelValue: { path: 'a.pdf' }, fieldId: 'doc', readonly: true } });
    await wrapper.get('[data-desk-field="doc"]').trigger('keydown', { key: 'Enter', ctrlKey: true });
    await wrapper.get('[data-desk-field="doc"]').trigger('keydown', { key: 'Delete' });
    expect(click).not.toHaveBeenCalled();
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    expect(wrapper.text()).toContain('a.pdf');
    wrapper.unmount();
  });
});
