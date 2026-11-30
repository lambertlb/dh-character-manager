import test from 'node:test';
import assert from 'node:assert/strict';

import {
  compareEquipmentValues,
  createAppInfoControl,
  createAppInfoPanel,
  createAppInfoPanelContentFromDetailModel,
  createDirtyStateController,
  createEquipmentDetailInfoControl,
  createEquipmentTableCell,
  createFilterControl,
  createInfoRow,
  createNumberStepper,
  createSelectionController,
  createSharedInput,
  createSharedRowHeaderCell,
  createSharedTable,
  createSharedTableCell,
  createSharedTableHeaderCell,
  createSharedTableRow,
  findElementsByClassName,
  getEquipmentDetailInfoDisplay,
  openAppInfoPanel,
  setEquipmentTableRowSelected,
  setAppInfoControlIconVisibility,
} from '../../../src/app/views/shared.ts';
import { FakeDomElement, findFakeElement, findFakeElements, installFakeDocument } from '../../support/fakeDom.ts';

test('shared info surfaces render, open, and close through all public entry points', () => {
  const { restore, body } = installFakeDocument();
  const listeners = new Map<string, Array<(event: never) => void>>();
  Object.assign(document, {
    addEventListener: (name: string, handler: (event: never) => void) => listeners.set(name, [...(listeners.get(name) ?? []), handler]),
    removeEventListener: (name: string, handler: (event: never) => void) => listeners.set(name, (listeners.get(name) ?? []).filter((entry) => entry !== handler)),
  });
  try {
    const content = { title: 'Details', subtitle: 'Blade', body: 'Body', lines: ['Line'] };
    let closed = 0;
    const panel = createAppInfoPanel(content, () => { closed += 1; }) as unknown as FakeDomElement;
    assert.match(panel.textContent, /DetailsBladeCloseBodyLine/);
    findFakeElement(panel, (entry) => entry.className === 'app-info-panel-close')?.click();
    assert.equal(closed, 1);

    const control = createAppInfoControl(content) as unknown as FakeDomElement;
    control.click();
    assert.equal(body.children.length, 1);
    listeners.get('keydown')?.[0]?.({ key: 'Tab' } as never);
    listeners.get('keydown')?.[0]?.({ key: 'Escape', preventDefault: () => undefined } as never);
    assert.equal(body.children.length, 0);
    const close = openAppInfoPanel({ title: 'Direct' });
    assert.equal(body.children.length, 1);
    close();
    close();
    assert.equal(body.children.length, 0);
    const sparse = createAppInfoPanel({ title: 'Sparse', lines: [] }, () => undefined) as unknown as FakeDomElement;
    assert.equal(sparse.textContent, 'SparseClose');

    assert.deepEqual(createAppInfoPanelContentFromDetailModel(content), content);
    const equipment = { title: 'Rope', subtitle: 'Item', summary: 'Useful', detailLines: [], featureLines: [], enhancementLines: [], enhancementDetailLines: [] };
    assert.equal(getEquipmentDetailInfoDisplay(equipment), null);
    assert.equal(createEquipmentDetailInfoControl(equipment), null);
    const one = { ...equipment, enhancementLines: ['+1 Hope'] };
    assert.deepEqual(getEquipmentDetailInfoDisplay(one), { text: '+1 Hope', lines: ['+1 Hope'] });
    assert.match((createEquipmentDetailInfoControl(one, ['extra']) as unknown as FakeDomElement).className, /extra/);
    assert.deepEqual(getEquipmentDetailInfoDisplay({ ...equipment, enhancementLines: ['One', 'Two'], enhancementDetailLines: ['Detail'] }), { text: '2 enhancements', lines: ['Detail'] });
  } finally { restore(); }
});

test('shared info controls make the associated value mouse and keyboard activatable when icons are hidden', () => {
  const { restore, body } = installFakeDocument();
  const content = { title: 'Evasion', lines: ['Base: 10', 'Effective: 12'] };
  Object.assign(document, {
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });

  try {
    setAppInfoControlIconVisibility(false);
    const value = document.createElement('span') as unknown as FakeDomElement;
    value.textContent = '12';
    const control = createAppInfoControl(content, value as never) as unknown as FakeDomElement;
    const unassociatedControl = createAppInfoControl(content) as unknown as FakeDomElement;

    assert.equal(control.hidden, true);
    assert.equal(unassociatedControl.hidden, true);
    assert.equal(control.attributes.get('aria-hidden'), 'true');
    assert.equal(value.tabIndex, 0);
    assert.equal(value.attributes.get('role'), 'button');
    assert.equal(value.attributes.get('aria-haspopup'), 'dialog');
    assert.match(value.attributes.get('aria-label') ?? '', /Evasion/);

    value.click();
    assert.equal(body.children.length, 1);
    body.children[0]?.children[0]?.click();
    assert.equal(body.children.length, 0);

    let prevented = 0;
    value.dispatchEvent('keydown', { key: 'Enter', preventDefault: () => { prevented += 1; } });
    assert.equal(prevented, 1);
    assert.equal(body.children.length, 1);
    body.children[0]?.children[0]?.click();

    value.dispatchEvent('keydown', { key: ' ', preventDefault: () => { prevented += 1; } });
    assert.equal(prevented, 2);
    assert.equal(body.children.length, 1);
  } finally {
    setAppInfoControlIconVisibility(true);
    restore();
  }
});

test('shared table primitives and sorting render current state and callbacks', () => {
  const { restore } = installFakeDocument();
  try {
    const input = createSharedInput() as unknown as FakeDomElement;
    assert.equal(input.tagName, 'input');
    const row = createSharedTableRow('row') as unknown as FakeDomElement;
    const cell = createSharedTableCell('Text', 'cell') as unknown as FakeDomElement;
    const header = createSharedTableHeaderCell('Head', 'head') as unknown as FakeDomElement;
    const rowHeader = createSharedRowHeaderCell('row-head') as unknown as FakeDomElement;
    assert.deepEqual([row.className, cell.textContent, header.textContent, rowHeader.className], ['row', 'Text', 'Head', 'row-head']);

    const sorts: unknown[] = [];
    const table = createSharedTable({
      className: 'table', columns: [{ label: 'Name', sortKey: 'name' }, { label: 'Kind' }],
      entries: [{ name: 'Alpha' }], emptyMessage: 'Empty', sortState: { key: 'name', direction: 'asc' },
      onSortChange: (state) => sorts.push(state),
      createRow: (entry) => createSharedTableRow(entry.name),
    }) as unknown as FakeDomElement;
    findFakeElement(table, (entry) => entry.tagName === 'button')?.click();
    assert.deepEqual(sorts, [{ key: 'name', direction: 'desc' }]);
    const empty = createSharedTable({ columns: [{ label: 'Only' }], entries: [], emptyMessage: 'Empty', createRow: () => document.createElement('tr') }) as unknown as FakeDomElement;
    assert.match(empty.textContent, /Empty/);
  } finally { restore(); }
});

test('shared selection, filters, number stepper, and dirty state preserve local interaction semantics', () => {
  const { restore } = installFakeDocument();
  try {
    const selected: string[] = [];
    const row = document.createElement('tr') as unknown as FakeDomElement;
    const selection = createSelectionController({ baseClassName: 'row', selectedClassName: 'chosen' });
    selection.bindRow({ row: row as never, id: 'one', selected: false, onSelect: (id) => selected.push(id) });
    row.click();
    row.dispatchEvent('keydown', { key: ' ', preventDefault: () => selected.push('prevented') });
    row.dispatchEvent('keydown', { key: 'Escape' });
    selection.setSelected(row as never, true);
    assert.deepEqual(selected, ['one', 'prevented', 'one']);
    assert.match(row.className, /chosen/);
    const defaultSelection = createSelectionController({ interactiveSelector: 'button' });
    assert.equal(defaultSelection.shouldActivate(null), true);
    assert.equal(defaultSelection.shouldActivate({ closest: () => ({}) } as never), false);
    const defaultRow = document.createElement('tr') as unknown as FakeDomElement;
    defaultSelection.setSelected(defaultRow as never, false);

    const changes: string[] = [];
    const search = createFilterControl({ kind: 'search', label: 'Search', value: '', onChange: (value) => changes.push(value) }) as unknown as FakeDomElement;
    const searchInput = findFakeElement(search, (entry) => entry.tagName === 'input')!;
    searchInput.value = 'blade'; searchInput.dispatchEvent('input');
    const select = createFilterControl({ kind: 'select', label: 'Tier', value: undefined, options: [{ value: 'one', label: 'One' }], onChange: (value) => changes.push(value ?? 'all') }) as unknown as FakeDomElement;
    const selectInput = findFakeElement(select, (entry) => entry.tagName === 'select')!;
    selectInput.value = ''; selectInput.dispatchEvent('change');
    assert.deepEqual(changes, ['blade', 'all']);
    createFilterControl({ kind: 'text', label: 'Text', value: 'x', placeholder: 'hint', datasetRole: 'query', onChange: () => undefined });

    const numbers: Array<[string, string]> = [];
    const stepper = createNumberStepper({ value: '2', min: 1, max: 3, allowEmpty: true, onChange: (value, source) => numbers.push([value, source]) });
    const buttons = findFakeElements(stepper.element as unknown as FakeDomElement, (entry) => entry.tagName === 'button');
    buttons[1]?.click(); buttons[0]?.click();
    const numberInput = stepper.input as unknown as FakeDomElement;
    numberInput.value = ''; numberInput.dispatchEvent('input');
    stepper.setValue('9');
    assert.equal((stepper.input as unknown as FakeDomElement).value, '3');
    assert.deepEqual(numbers.slice(0, 3), [['3', 'step'], ['2', 'step'], ['', 'input']]);
    createNumberStepper({ value: 'bad', disabled: true, step: 2, min: 0, ariaLabel: 'Amount', datasetField: 'amount', onChange: () => undefined });

    let dirty = false;
    const save = document.createElement('button') as unknown as FakeDomElement;
    const warning = document.createElement('p') as unknown as FakeDomElement;
    const dirtyState = createDirtyStateController(save as never, { dirtyClassName: 'is-dirty', isDirty: () => dirty, isDisabled: () => dirty, warningElement: warning as never, getWarningText: () => 'Unsaved' });
    dirtyState.update(); dirty = true; dirtyState.update();
    assert.match(save.className, /is-dirty/);
    assert.equal(save.disabled, true);
    assert.equal(warning.textContent, 'Unsaved');
  } finally { restore(); }
});

test('shared equipment and lookup helpers handle readable numeric and text values', () => {
  const { restore } = installFakeDocument();
  try {
    assert.equal(compareEquipmentValues('10', '2'), 8);
    assert.equal(compareEquipmentValues('2', '2'), 0);
    assert.ok(compareEquipmentValues('Alpha', 'beta') < 0);
    const info = createInfoRow('Level', '2') as unknown as FakeDomElement;
    assert.match(info.textContent, /Level2/);
    const cell = createEquipmentTableCell('Blade', 'special') as unknown as FakeDomElement;
    assert.match(cell.className, /special/);
    const row = document.createElement('tr') as unknown as FakeDomElement;
    setEquipmentTableRowSelected(row as never, true);
    assert.equal(row.dataset.selected, 'true');
    const root = document.createElement('div') as unknown as FakeDomElement;
    const child = document.createElement('span') as unknown as FakeDomElement;
    child.className = 'target'; root.append(child as never);
    assert.deepEqual(findElementsByClassName(root as never, 'target'), [child]);
    assert.deepEqual(findElementsByClassName(null, 'target'), []);
    assert.deepEqual(findElementsByClassName({ className: 'target', children: { 0: child, length: 1 } }, 'target').length, 2);
  } finally { restore(); }
});
