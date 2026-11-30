import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createEquipmentMessage,
  filterEquipmentCatalogEntries,
  getEquipmentModeOptions,
  readSelectedStartingItemEntries,
  resolveEquipmentMode,
  resolveEquipmentModeForContextChange,
  sortEquipmentCatalogEntries,
  updateStartingItemChoiceSelection,
  updateStartingSuggestedGearSelection,
} from '../../../src/app/views/equipmentView.ts';
import type { AppManagers, AppView, EquipmentCatalogEntry, StartingItemsPackReadModel } from '../../../src/app/types.ts';
import { FakeDomElement, findFakeElement, findFakeElements, installFakeDocument } from '../../support/fakeDom.ts';

const VIEW: AppView = { id: 'equipment', label: 'Equipment', title: 'Equipment', description: 'Browse.' };
const entries: EquipmentCatalogEntry[] = [
  { id: 'blade', kind: 'weapon', source: 'pack', slot: 'primary', title: 'Blade', subtitle: 'Primary weapon', summary: 'Sharp', detailLines: ['Tier 1'], featureLines: ['Keen'], enhancementLines: [], enhancementDetailLines: [], tableMeta: { source: 'Pack', tier: 'T1', trait: 'Agility', range: 'Melee', damageType: 'Physical', burden: 'One-Handed', damageAmount: 'd8', feature: 'Keen' } },
  { id: 'dagger', kind: 'weapon', source: 'custom', slot: 'secondary', title: 'Dagger', subtitle: 'Secondary weapon', summary: 'Quick', detailLines: [], featureLines: [], enhancementLines: ['+1 Attack'], enhancementDetailLines: ['+1 Attack'], tableMeta: { source: 'Custom', tier: 'T2', trait: 'Finesse', range: 'Very Close', damageType: 'Physical', hands: 'One', damageAmount: 'd6', feature: '' } },
  { id: 'armor', kind: 'armor', source: 'pack', title: 'Armor', subtitle: 'Armor', summary: 'Guard', detailLines: [], featureLines: [], enhancementLines: [], enhancementDetailLines: [], tableMeta: { source: 'Pack', tier: 'T1', armorScore: '3', armorSlots: '2', thresholds: '5 / 10', feature: '' } },
  { id: 'rope', kind: 'item', source: 'pack', title: 'Rope', subtitle: 'Item', summary: 'Useful cord', detailLines: [], featureLines: [], enhancementLines: [], enhancementDetailLines: [], tableMeta: { source: 'Pack', type: 'Utility', description: 'Useful cord', feature: '' } },
] as EquipmentCatalogEntry[];
const STARTING: StartingItemsPackReadModel = {
  classId: 'bard', startingSetKey: 'primaryClass:bard:startingItems', className: 'Bard', isAvailable: true, hasEntries: true, canAdd: true, alreadyAdded: false,
  message: 'Ready', addButtonTitle: 'Add',
  suggestedGear: [{ kind: 'weapon', equipmentId: 'blade', selectionKey: 'gear:blade', quantity: 1, label: 'Blade', selected: true }],
  take: [{ grant: { kind: 'gold', handfuls: 1 }, selectionId: 'gold:1', label: 'Gold', selected: true }, { grant: { kind: 'item', itemId: 'rope', quantity: 2 }, selectionId: 'rope', label: 'Rope x2', selected: true }],
  choices: [{ id: 'potion', label: 'Potion', choose: 1, selectedCount: 1, isValid: true, message: 'Select one.', options: [
    { grant: { kind: 'item', itemId: 'health', quantity: 1 }, selectionId: 'health', label: 'Health', selected: true },
    { grant: { kind: 'item', itemId: 'stress', quantity: 1 }, selectionId: 'stress', label: 'Stress', selected: false },
  ] }],
};

function state(category: 'startingItems' | 'weapons' | 'armor' | 'items') {
  return { category, contextKey: 'ctx', search: '', filters: { weapons: { search: '' }, armor: { search: '' }, items: { search: '' } }, sort: {}, selectedEntryIds: {}, amount: 2, startingItemSelections: {} } as never;
}

function managers(active = true, starting = STARTING, calls: string[] = [], canAdd = true): AppManagers {
  return {
    packManager: { getSnapshot: () => ({ activePack: active ? { name: 'Core' } : null }) },
    characterManager: { hasPrimaryClassSelected: () => true },
    equipmentManager: {
      getPrimaryWeaponCatalog: () => [entries[0]], getSecondaryWeaponCatalog: () => [entries[1]], getArmorCatalog: () => [entries[2]], getItemCatalog: () => [entries[3]], getSuggestedEquipment: () => [entries[0], entries[2]],
      getSelectedEquipmentSummary: () => ({ primaryWeapon: null, secondaryWeapon: null, activeNonSlotWeapons: [], armor: null, items: [] }),
      getStartingItemsPackReadModel: () => starting,
      getEquipmentActionInfo: () => ({ canAdd, canAddAndEquip: false, ...(canAdd ? {} : { note: 'Tier unavailable.' }) }),
      addWeaponToAvailable: (id: string, intent?: string) => calls.push(`weapon:${id}:${intent}`), addArmorToAvailable: (id: string, intent?: string) => calls.push(`armor:${id}:${intent}`), addItemToAvailable: (id: string, amount: number) => calls.push(`item:${id}:${amount}`),
    },
  } as unknown as AppManagers;
}

test('equipment catalog Add action uses EquipmentManager eligibility state', () => {
  const { restore } = installFakeDocument();
  const calls: string[] = [];
  try {
    const sessionState = state('weapons');
    sessionState.selectedEntryIds.weapons = 'blade';
    const root = createEquipmentMessage(
      VIEW,
      managers(true, STARTING, calls, false),
      sessionState,
      () => undefined,
      () => undefined,
      () => undefined,
      () => undefined,
      () => undefined,
      () => undefined,
      () => calls.push('action'),
      () => undefined,
      () => undefined,
      () => undefined,
    ) as unknown as FakeDomElement;
    const addButton = findFakeElement(root, (entry) => entry.tagName === 'button' && entry.textContent === 'Add');
    assert.equal(addButton?.disabled, true);
    assert.match(root.textContent, /Tier unavailable/u);
    addButton?.click();
    assert.deepEqual(calls, []);
  } finally { restore(); }
});

test('equipment pure helpers cover mode, starting selections, filtering, sorting, and selected grants', () => {
  assert.equal(resolveEquipmentMode('startingItems', STARTING), 'startingItems');
  assert.equal(resolveEquipmentMode('startingItems', { ...STARTING, alreadyAdded: true }), 'weapons');
  assert.equal(resolveEquipmentModeForContextChange('items', 'a', 'b', STARTING), 'startingItems');
  assert.equal(resolveEquipmentModeForContextChange('armor', 'a', 'a', STARTING), 'armor');
  assert.equal(getEquipmentModeOptions(STARTING)[0]?.value, 'startingItems');
  assert.deepEqual(updateStartingSuggestedGearSelection({}, STARTING, 'missing', 'x', true), {});
  assert.deepEqual(updateStartingSuggestedGearSelection({}, STARTING, 'gear:blade', 'blade', false), { 'gear:blade': [] });
  assert.deepEqual(updateStartingItemChoiceSelection({}, STARTING, 'missing', 'x', true), {});
  assert.deepEqual(updateStartingItemChoiceSelection({}, STARTING, 'potion', 'stress', true), { potion: ['stress'] });
  assert.deepEqual(readSelectedStartingItemEntries(STARTING), [{ kind: 'weapon', equipmentId: 'blade', quantity: 1 }, { kind: 'item', equipmentId: 'rope', quantity: 2 }, { kind: 'item', equipmentId: 'health', quantity: 1 }]);
  const viewEntries = entries.map((entry, index) => ({ ...entry, section: ['primary', 'secondary', 'armor', 'items'][index] })) as never;
  assert.equal(filterEquipmentCatalogEntries('weapons', viewEntries, { search: 'blade', source: 'Pack', tier: 'T1', trait: 'Agility', range: 'Melee', damageType: 'Physical', burden: 'One-Handed' }).length, 1);
  assert.equal(filterEquipmentCatalogEntries('armor', [viewEntries[2]], { search: '', source: 'Pack', tier: 'T1' }).length, 1);
  assert.equal(filterEquipmentCatalogEntries('items', viewEntries, { search: 'cord', itemType: 'Utility' }).length, 1);
  assert.deepEqual(sortEquipmentCatalogEntries('weapons', viewEntries, undefined), viewEntries);
  assert.equal(sortEquipmentCatalogEntries('weapons', viewEntries, { key: 'title', direction: 'desc' })[0]?.title, 'Rope');
  for (const key of ['category', 'tier', 'damageAmount', 'damageType', 'range', 'hands', 'trait', 'armorScore', 'armorSlots', 'thresholds', 'type', 'description', 'feature'] as const) {
    assert.equal(sortEquipmentCatalogEntries('weapons', viewEntries, { key, direction: 'asc' }).length, 4);
  }
});

test('equipment catalog categories route search, filters, selection, sorting, amount, and add commands', () => {
  const { restore } = installFakeDocument(); const calls: string[] = [];
  Object.assign(document, { addEventListener: () => undefined, removeEventListener: () => undefined });
  try {
    for (const category of ['weapons', 'armor', 'items'] as const) {
      const root = createEquipmentMessage(VIEW, managers(true, STARTING, calls), state(category),
        (value) => calls.push(`mode:${value}`), (value) => calls.push(`search:${value}`), (kind) => calls.push(`filter:${kind}`), (kind) => calls.push(`sort:${kind}`), (kind, id) => calls.push(`select:${kind}:${id}`), (amount) => calls.push(`amount:${amount}`), () => calls.push('action'), () => undefined, () => undefined, () => undefined) as unknown as FakeDomElement;
      assert.match(root.textContent, new RegExp(category === 'weapons' ? 'Blade' : category === 'armor' ? 'Armor' : 'Rope'));
      findFakeElement(root, (entry) => entry.tagName === 'button' && entry.textContent === 'Add')?.click();
      if (category === 'weapons') {
        findFakeElement(root, (entry) => entry.className.includes('app-info-control'))?.dispatchEvent('click', { stopPropagation: () => undefined });
      }
      const row = findFakeElement(root, (entry) => entry.dataset.entryId === (category === 'weapons' ? 'blade' : category === 'armor' ? 'armor' : 'rope'))!;
      row.click();
      row.dispatchEvent('keydown', { key: 'Escape' });
      row.dispatchEvent('keydown', { key: 'Enter', preventDefault: () => undefined });
      const search = findFakeElement(root, (entry) => entry.tagName === 'input' && entry.type === 'search');
      if (search) { search.value = 'x'; search.dispatchEvent('input'); }
      for (const select of findFakeElements(root, (entry) => entry.tagName === 'select' && entry.attributes.get('aria-label') !== 'Equipment Mode')) {
        select.value = ''; select.dispatchEvent('change');
      }
      findFakeElement(root, (entry) => entry.className.includes('equipment-sort-button'))?.click();
      const tableWrap = findFakeElement(root, (entry) => entry.className === 'equipment-table-wrap');
      if (tableWrap) { tableWrap.scrollTop = 12; tableWrap.dispatchEvent('scroll'); }
      findFakeElement(root, (entry) => entry.attributes.get('aria-label') === 'Increase amount')?.click();
      const add = findFakeElement(root, (entry) => entry.tagName === 'button' && entry.textContent.startsWith('Add'));
      add?.click();
    }
    assert.ok(calls.some((entry) => entry === 'weapon:blade:equip-if-empty'));
    assert.ok(calls.some((entry) => entry === 'armor:armor:equip-if-empty'));
    assert.ok(calls.some((entry) => entry === 'item:rope:2'));
  } finally { restore(); }
});

test('equipment starting-items mode routes suggested, choice, add, and mode changes and shows unavailable state', () => {
  const { restore } = installFakeDocument(); const calls: string[] = [];
  try {
    const root = createEquipmentMessage(VIEW, managers(true, STARTING, calls), state('startingItems'), (value) => calls.push(`mode:${value}`), () => undefined, () => undefined, () => undefined, () => undefined, () => undefined, () => undefined,
      (key, id, checked) => calls.push(`suggested:${key}:${id}:${checked}`), (choice, id, checked) => calls.push(`choice:${choice}:${id}:${checked}`), () => calls.push('starting:add')) as unknown as FakeDomElement;
    const completionTargets = findFakeElements(root, (entry) => Boolean(entry.dataset.buildCompletionRequirementIds));
    assert.deepEqual(completionTargets.map((entry) => entry.dataset.buildCompletionRequirementIds), ['equipment.starting-items']);
    assert.equal(findFakeElement(root, (entry) => entry.className.includes('equipment-mode-toolbar'))?.dataset.buildCompletionRequirementIds, undefined);
    const checkboxes = findFakeElements(root, (entry) => entry.tagName === 'input' && entry.type === 'checkbox');
    checkboxes[0]!.checked = false; checkboxes[0]!.dispatchEvent('change');
    checkboxes.at(-1)!.checked = true; checkboxes.at(-1)!.dispatchEvent('change');
    findFakeElement(root, (entry) => entry.textContent === 'Add Starting Items')?.click();
    const mode = findFakeElement(root, (entry) => entry.attributes.get('aria-label') === 'Equipment Mode')!; mode.value = 'items'; mode.dispatchEvent('change');
    assert.deepEqual(calls, ['suggested:gear:blade:blade:false', 'choice:potion:stress:true', 'starting:add', 'mode:items']);
    const unavailable = { ...STARTING, isAvailable: false, hasEntries: false, canAdd: false, message: 'Unavailable' };
    assert.match((createEquipmentMessage(VIEW, managers(false, unavailable), state('startingItems'), () => undefined, () => undefined, () => undefined, () => undefined, () => undefined, () => undefined, () => undefined, () => undefined, () => undefined, () => undefined) as unknown as FakeDomElement).textContent, /Load a pack/);
    const empty = { ...STARTING, suggestedGear: [], take: [], choices: [], canAdd: false };
    assert.match((createEquipmentMessage(VIEW, managers(true, empty), state('startingItems'), () => undefined, () => undefined, () => undefined, () => undefined, () => undefined, () => undefined, () => undefined, () => undefined, () => undefined, () => undefined) as unknown as FakeDomElement).textContent, /no starting item entries/);
  } finally { restore(); }
});


test('effective source-granted equipment rows are identified without inventory mutation controls', () => {
  const { restore } = installFakeDocument(); const calls: string[] = [];
  try {
    const owners = managers(true, STARTING, calls);
    Object.assign(owners.equipmentManager, { getSelectedEquipmentSummary: () => ({ primaryWeapon: { ...entries[0], tableMeta: { slot: 'Primary' }, sourceGranted: true }, secondaryWeapon: null, activeNonSlotWeapons: [], armor: null, items: [] }) });
    const noop = () => undefined;
    const root = createEquipmentMessage(VIEW, owners, state('weapons'), noop, noop, noop, noop, noop, noop, noop, noop, noop, noop) as unknown as FakeDomElement;
    const grants = findFakeElement(root, (entry) => entry.attributes.get('aria-label') === 'Source-granted weapons')!;
    assert.ok(grants);
    assert.match(grants.textContent, /Source-granted.*Blade/s);
    const cells = findFakeElements(grants, (entry) => entry.tagName === 'td');
    assert.equal(cells[5].textContent, '-');
    assert.equal(findFakeElements(grants, (entry) => entry.tagName === 'button' && /Add|Remove|Unequip/.test(entry.textContent)).length, 0);
    assert.deepEqual(calls, []);
  } finally { restore(); }
});
