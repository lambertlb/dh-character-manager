import {createSyntheticPack} from '../../support/syntheticPack.ts';
import { readFileSync } from 'node:fs';

import {
  test,
  assert,
  createAppManagers,
  createPackFile,
  readRuntimePack,
  readEquipmentViewCatalog,
  installFakeDocument,
  findFakeElement,
  findFakeElements,
  FakeDomElement,
} from '../../support/testSupport.ts';
import { createAppShell } from '../../../src/app/createAppShell.ts';
import { createEquipmentMessage } from '../../../src/app/views/equipmentView.ts';
import { createCharacterSheetMessage } from '../../../src/app/views/characterSheetView.ts';
import type { AppView } from '../../../src/app/types.ts';

const RUNTIME_VIEW: AppView = {
  id: 'summary-sheet',
  label: 'Summary / Sheet',
  title: 'Summary / Sheet',
  description: 'Show the assembled character sheet and play-focused summary.',
};

async function createRuntimeManagers() {
  const managers = createAppManagers();

  await managers.packManager.loadPackFromFile(createPackFile(JSON.stringify(readRuntimePack())));
  managers.settingsManager.createNewCharacter('Vesper Vale');
  managers.classManager.setPrimaryClass('bard');
  managers.classManager.setPrimarySubclass('wordsmith');

  return managers;
}

async function createRuntimeManagersWithEquipment() {
  const managers = await createRuntimeManagers();

  managers.equipmentManager.addWeaponToAvailable('broadsword');
  managers.equipmentManager.addWeaponToAvailable('battleaxe');
  managers.equipmentManager.addWeaponToAvailable('shortsword');
  managers.equipmentManager.addArmorToAvailable('gambeson-armor');
  managers.equipmentManager.addArmorToAvailable('chainmail-armor');
  managers.equipmentManager.addItemToAvailable('minor-health-potion', 2);
  managers.equipmentManager.addItemToAvailable('torch', 1);

  return managers;
}

function hasClass(element: { className: string }, className: string): boolean {
  return element.className.split(/\s+/).includes(className);
}

function findRequiredElement(root: never, className: string) {
  const element = findFakeElement(root, (entry) => hasClass(entry, className));
  assert.notEqual(element, null, `Expected ${className} to render`);
  return element;
}

function findRuntimeTab(root: never, label: string) {
  return findFakeElement(root, (entry) => (
    hasClass(entry, 'runtime-sheet-tab')
      && entry.attributes.get('role') === 'tab'
      && entry.textContent === label
  ));
}

function findAppViewTab(root: never, viewId: string) {
  const tab = findFakeElement(root, (entry) => (
    hasClass(entry, 'app-tab')
      && entry.dataset.viewId === viewId
  ));
  assert.notEqual(tab, null, `Expected ${viewId} app tab to render`);
  return tab;
}

function openEquipmentTab(root: never) {
  const equipmentTab = findRuntimeTab(root, 'Equipment');
  assert.notEqual(equipmentTab, null, 'Expected Equipment tab to render');
  equipmentTab.dispatchEvent('click');
}

function runtimeTabs(root: never) {
  return findFakeElements(root, (entry) => (
    hasClass(entry, 'runtime-sheet-tab')
      && entry.attributes.get('role') === 'tab'
  ));
}

function assertSelectedRuntimeTab(root: never, label: string) {
  const selectedTabs = runtimeTabs(root).filter((entry) => entry.attributes.get('aria-selected') === 'true');

  assert.deepEqual(selectedTabs.map((entry) => entry.textContent), [label]);
}

function rowForAction(root: never, action: string) {
  const control = findFakeElement(root, (entry) => entry.dataset.action === action);
  assert.notEqual(control, null, `Expected ${action} control to render`);
  return control;
}

function findAction(root: never, action: string) {
  const control = findFakeElement(root, (entry) => entry.dataset.action === action);
  assert.notEqual(control, null, `Expected ${action} action to render`);
  return control;
}

function controlForLabel(root: never, label: string) {
  const control = findFakeElement(root, (entry) => entry.attributes.get('aria-label') === label);
  assert.notEqual(control, null, `Expected ${label} control to render`);
  return control;
}

function quantityInputForItem(root: never, itemId: string) {
  const input = findFakeElement(root, (entry) => entry.dataset.field === `item-quantity:${itemId}`);
  assert.notEqual(input, null, `Expected ${itemId} quantity input to render`);
  return input;
}

function runtimeItemsScrollContainer(root: never) {
  const itemTable = findRequiredElement(root, 'runtime-equipment-item-table');
  const container = itemTable.parentElement;
  assert.notEqual(container, null, 'Expected Runtime Equipment items table scroll container to render');
  assert.ok(hasClass(container, 'runtime-equipment-table-wrap'));
  return container;
}

function createEquipmentCatalogTestMessage(
  managers: Awaited<ReturnType<typeof createRuntimeManagersWithEquipment>>,
  category: 'weapons' | 'armor' | 'items',
): never {
  return createEquipmentMessage(
    {
      id: 'equipment',
      label: 'Equipment',
      title: 'Equipment',
      description: 'Review equipment.',
    },
    managers,
    {
      category,
      search: '',
      filters: {
        weapons: { search: '' },
        armor: { search: '' },
        items: { search: '' },
      },
      sort: {},
      selectedEntryIds: {},
      amount: 1,
      startingItemSelections: {},
    } as Parameters<typeof createEquipmentMessage>[2],
    () => undefined,
    () => undefined,
    () => undefined,
    () => undefined,
    () => undefined,
    () => undefined,
    () => undefined,
    () => undefined,
    () => undefined,
    () => undefined,
  ) as never;
}

function fixedAmount(value: number): { kind: 'fixed'; value: number } {
  return { kind: 'fixed', value };
}

function fixedModifier(target: string, value: number) {
  return {
    type: 'modifier' as const,
    target,
    operation: 'add' as const,
    amount: fixedAmount(value),
  };
}

function findTableRowByCellText(root: never, text: string) {
  const row = findFakeElements(root, (entry) => (
    entry.tagName === 'tr'
      && entry.className.includes('equipment-table-row')
      && entry.children.some((child) => child.textContent === text)
  ))[0];
  assert.notEqual(row, undefined, `Expected ${text} row to render`);
  return row;
}

function openFirstEquipmentInfoPopup(row: never, body: never): string {
  const infoControl = findFakeElement(row, (entry) => (
    entry.className.includes('equipment-enhancement-info-control')
      || entry.className.includes('runtime-equipment-info-control')
  ));
  assert.notEqual(infoControl, null, 'Expected equipment info control to render');
  infoControl.dispatchEvent('click', { stopPropagation() {} });

  const popup = findFakeElement(body, (entry) => entry.className === 'app-info-panel-overlay');
  assert.notEqual(popup, null, 'Expected equipment info popup to open');
  const text = popup.textContent;
  findFakeElement(popup as never, (entry) => entry.className === 'app-info-panel-close')?.dispatchEvent('click');
  return text;
}

function equipmentPopupTextFromBuildTime(
  managers: Awaited<ReturnType<typeof createRuntimeManagersWithEquipment>>,
  category: 'weapons' | 'armor' | 'items',
  rowLabel: string,
  body: never,
): string {
  const element = createEquipmentCatalogTestMessage(managers, category);
  return openFirstEquipmentInfoPopup(findTableRowByCellText(element, rowLabel) as never, body);
}

function countOccurrences(text: string, search: string): number {
  return text.split(search).length - 1;
}

function equipmentPopupTextFromRuntime(
  managers: Awaited<ReturnType<typeof createRuntimeManagersWithEquipment>>,
  rowLabel: string,
  body: never,
): string {
  const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
  openEquipmentTab(element);
  return openFirstEquipmentInfoPopup(findTableRowByCellText(element, rowLabel) as never, body);
}

test('runtime Equipment tab appears only when acquired gear has useful content and keeps Sheet selected by default', async () => {
  const emptyManagers = await createRuntimeManagers();
  const loadedManagers = await createRuntimeManagersWithEquipment();
  const { restore } = installFakeDocument();

  try {
    const emptyElement = createCharacterSheetMessage(RUNTIME_VIEW, emptyManagers) as never;
    const loadedElement = createCharacterSheetMessage(RUNTIME_VIEW, loadedManagers) as never;

    assert.deepEqual(
      findFakeElements(emptyElement, (entry) => entry.attributes.get('role') === 'tab')
        .map((entry) => entry.textContent),
      ['Sheet', 'Cards', 'Character Info', 'Effects', 'Rest'],
    );
    assert.equal(findRuntimeTab(emptyElement, 'Equipment'), null);

    const tabs = findFakeElements(loadedElement, (entry) => entry.attributes.get('role') === 'tab');
    assert.deepEqual(
      tabs.map((entry) => entry.textContent),
      ['Sheet', 'Cards', 'Character Info', 'Equipment', 'Effects', 'Rest'],
    );
    assert.equal(tabs[0]?.attributes.get('aria-selected'), 'true');
    assert.equal(tabs[1]?.attributes.get('aria-selected'), 'false');
    assert.equal(tabs[2]?.attributes.get('aria-selected'), 'false');
    assert.equal(tabs[3]?.attributes.get('aria-selected'), 'false');
    assert.equal(tabs[4]?.attributes.get('aria-selected'), 'false');
    assert.notEqual(findRequiredElement(loadedElement, 'runtime-sheet-panel-grid'), null);
  } finally {
    restore();
  }
});

test('runtime Equipment tab renders acquired weapons, armor, and items without catalog actions', async () => {
  const managers = await createRuntimeManagersWithEquipment();
  managers.equipmentManager.equipWeaponInPlay('battleaxe');
  managers.equipmentManager.equipArmorInPlay('gambeson-armor');
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    openEquipmentTab(element);

    const weaponTable = findRequiredElement(element, 'runtime-equipment-weapon-table');
    const armorTable = findRequiredElement(element, 'runtime-equipment-armor-table');
    const itemTable = findRequiredElement(element, 'runtime-equipment-item-table');

    assert.ok(weaponTable.textContent.includes('Battleaxe'));
    assert.ok(weaponTable.textContent.includes('Shortsword'));
    assert.ok(armorTable.textContent.includes('Gambeson Armor'));
    assert.ok(itemTable.textContent.includes('Minor Health Potion'));
    assert.equal(findFakeElements(itemTable as never, (entry) => entry.type === 'checkbox').length, 0);
    assert.equal(
      findFakeElements(findRequiredElement(element, 'runtime-equipment-panel') as never, (entry) => (
        (entry.tagName === 'button' || entry.tagName === 'input')
          && /catalog|search|browse|add|roll|dice/i.test(`${entry.textContent} ${entry.value}`)
      )).length,
      0,
    );
  } finally {
    restore();
  }
});

test('runtime Equipment controls call EquipmentManager commands and rerender current acquired gear', async () => {
  const managers = await createRuntimeManagersWithEquipment();
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    openEquipmentTab(element);
    assertSelectedRuntimeTab(element, 'Equipment');

    rowForAction(element, 'activate-weapon:broadsword').dispatchEvent('change');
    assert.equal(managers.equipmentManager.getEquipmentState().equipped.primaryWeaponId, 'broadsword');
    assertSelectedRuntimeTab(element, 'Equipment');
    assert.equal(rowForAction(element, 'activate-weapon:broadsword').checked, true);
    assert.equal(rowForAction(element, 'remove-weapon:broadsword').disabled, true);

    rowForAction(element, 'activate-weapon:broadsword').dispatchEvent('change');
    assert.equal(managers.equipmentManager.getEquipmentState().equipped.primaryWeaponId, undefined);
    assertSelectedRuntimeTab(element, 'Equipment');
    rowForAction(element, 'remove-weapon:broadsword').dispatchEvent('click');
    assert.deepEqual(managers.equipmentManager.getEquipmentState().availableWeaponIds, ['battleaxe', 'shortsword']);
    assertSelectedRuntimeTab(element, 'Equipment');

    rowForAction(element, 'activate-armor:chainmail-armor').dispatchEvent('change');
    assert.equal(managers.equipmentManager.getEquipmentState().equipped.armorId, 'chainmail-armor');
    assertSelectedRuntimeTab(element, 'Equipment');
    assert.equal(rowForAction(element, 'remove-armor:chainmail-armor').disabled, true);

    rowForAction(element, 'use-item:minor-health-potion').dispatchEvent('click');
    const modal = findRequiredElement(element, 'runtime-dice-result-modal');
    findAction(modal as never, 'dice-result-apply').dispatchEvent('click');
    assert.deepEqual(managers.equipmentManager.getEquipmentState().availableItems.find((item) => item.itemId === 'minor-health-potion'), {
      itemId: 'minor-health-potion',
      quantity: 1,
    });
    assertSelectedRuntimeTab(element, 'Equipment');
    rowForAction(element, 'remove-item:torch').dispatchEvent('click');
    assert.equal(managers.equipmentManager.getEquipmentState().availableItems.some((item) => item.itemId === 'torch'), false);
    assertSelectedRuntimeTab(element, 'Equipment');
  } finally {
    restore();
  }
});

test('runtime Equipment item quantity controls use the shared stepper and owner quantity commands', async () => {
  const managers = await createRuntimeManagersWithEquipment();
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    openEquipmentTab(element);

    const itemTable = findRequiredElement(element, 'runtime-equipment-item-table');
    assert.equal(findFakeElements(itemTable as never, (entry) => entry.tagName === 'input' && entry.type === 'number').length, 0);
    assert.equal(quantityInputForItem(itemTable as never, 'minor-health-potion').type, 'text');

    controlForLabel(itemTable as never, 'Increase Minor Health Potion quantity').dispatchEvent('click');
    assert.deepEqual(managers.equipmentManager.getEquipmentState().availableItems.find((item) => item.itemId === 'minor-health-potion'), {
      itemId: 'minor-health-potion',
      quantity: 3,
    });
    assert.equal(quantityInputForItem(element, 'minor-health-potion').value, '3');
    assertSelectedRuntimeTab(element, 'Equipment');

    controlForLabel(element, 'Decrease Minor Health Potion quantity').dispatchEvent('click');
    assert.deepEqual(managers.equipmentManager.getEquipmentState().availableItems.find((item) => item.itemId === 'minor-health-potion'), {
      itemId: 'minor-health-potion',
      quantity: 2,
    });
    assert.equal(quantityInputForItem(element, 'minor-health-potion').value, '2');
  } finally {
    restore();
  }
});

test('runtime Equipment tab selection survives app-shell rerender after item quantity controls', async () => {
  const managers = await createRuntimeManagersWithEquipment();
  const { restore } = installFakeDocument();
  const previousHtmlInputElement = Reflect.get(globalThis, 'HTMLInputElement');
  Reflect.set(globalThis, 'HTMLInputElement', FakeDomElement);

  try {
    const root = document.createElement('div') as never;
    createAppShell(root, { managers });

    findAppViewTab(root, 'summary-sheet').dispatchEvent('click');
    openEquipmentTab(root);
    assertSelectedRuntimeTab(root, 'Equipment');

    controlForLabel(root, 'Increase Minor Health Potion quantity').dispatchEvent('click');

    assert.deepEqual(managers.equipmentManager.getEquipmentState().availableItems.find((item) => item.itemId === 'minor-health-potion'), {
      itemId: 'minor-health-potion',
      quantity: 3,
    });
    assertSelectedRuntimeTab(root, 'Equipment');
    assert.equal(quantityInputForItem(root, 'minor-health-potion').value, '3');
  } finally {
    if (typeof previousHtmlInputElement === 'undefined') {
      Reflect.deleteProperty(globalThis, 'HTMLInputElement');
    } else {
      Reflect.set(globalThis, 'HTMLInputElement', previousHtmlInputElement);
    }
    restore();
  }
});

test('runtime Equipment preserves item scroll position after Use dice-result rerenders', async () => {
  const managers = await createRuntimeManagersWithEquipment();
  const { restore } = installFakeDocument();
  const previousHtmlInputElement = Reflect.get(globalThis, 'HTMLInputElement');
  Reflect.set(globalThis, 'HTMLInputElement', FakeDomElement);

  try {
    const root = document.createElement('div') as never;
    createAppShell(root, { managers });

    findAppViewTab(root, 'summary-sheet').dispatchEvent('click');
    openEquipmentTab(root);
    runtimeItemsScrollContainer(root).scrollTop = 128;

    rowForAction(root, 'use-item:minor-health-potion').dispatchEvent('click');

    assert.equal(runtimeItemsScrollContainer(root).scrollTop, 128);
    findAction(findRequiredElement(root, 'runtime-dice-result-modal') as never, 'dice-result-cancel').dispatchEvent('click');

    assert.equal(runtimeItemsScrollContainer(root).scrollTop, 128);
    assert.equal(quantityInputForItem(root, 'minor-health-potion').value, '2');

    rowForAction(root, 'use-item:minor-health-potion').dispatchEvent('click');
    assert.equal(runtimeItemsScrollContainer(root).scrollTop, 128);
    findAction(findRequiredElement(root, 'runtime-dice-result-modal') as never, 'dice-result-apply').dispatchEvent('click');

    assert.equal(runtimeItemsScrollContainer(root).scrollTop, 128);
    assert.equal(quantityInputForItem(root, 'minor-health-potion').value, '1');

    runtimeItemsScrollContainer(root).scrollTop = 96;
    controlForLabel(root, 'Increase Minor Health Potion quantity').dispatchEvent('click');

    assert.equal(runtimeItemsScrollContainer(root).scrollTop, 96);
    assert.equal(quantityInputForItem(root, 'minor-health-potion').value, '2');
  } finally {
    if (typeof previousHtmlInputElement === 'undefined') {
      Reflect.deleteProperty(globalThis, 'HTMLInputElement');
    } else {
      Reflect.set(globalThis, 'HTMLInputElement', previousHtmlInputElement);
    }
    restore();
  }
});

test('runtime Equipment keeps quantity 0 items visible, disables supported use, and hides unsupported use', async () => {
  const managers = await createRuntimeManagersWithEquipment();
  managers.equipmentManager.decrementItemQuantityInPlay('minor-health-potion');
  managers.equipmentManager.decrementItemQuantityInPlay('minor-health-potion');
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    openEquipmentTab(element);

    const itemTable = findRequiredElement(element, 'runtime-equipment-item-table');
    assert.ok(itemTable.textContent.includes('Minor Health Potion'));
    assert.equal(quantityInputForItem(itemTable as never, 'minor-health-potion').value, '0');
    assert.equal(controlForLabel(itemTable as never, 'Decrease Minor Health Potion quantity').disabled, true);
    assert.equal(controlForLabel(itemTable as never, 'Increase Minor Health Potion quantity').disabled, false);
    assert.equal(rowForAction(itemTable as never, 'use-item:minor-health-potion').disabled, true);
    assert.equal(findFakeElement(itemTable as never, (entry) => entry.dataset.action === 'use-item:torch'), null);

    controlForLabel(itemTable as never, 'Decrease Minor Health Potion quantity').dispatchEvent('click');
    assert.deepEqual(managers.equipmentManager.getEquipmentState().availableItems.find((item) => item.itemId === 'minor-health-potion'), {
      itemId: 'minor-health-potion',
      quantity: 0,
    });
    assert.ok(findRequiredElement(element, 'runtime-equipment-item-table').textContent.includes('Minor Health Potion'));
  } finally {
    restore();
  }
});

test('runtime Equipment item Use stays separate from quantity adjustment and Remove deletes any quantity', async () => {
  const managers = await createRuntimeManagersWithEquipment();
  managers.equipmentManager.addItemToAvailable('minor-health-potion', 1000000);
  const originalUseItemAtRuntime = managers.equipmentManager.useItemInPlay.bind(managers.equipmentManager);
  let useCalls = 0;
  managers.equipmentManager.useItemInPlay = (input) => {
    useCalls += 1;
    return originalUseItemAtRuntime(input);
  };
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    openEquipmentTab(element);

    assert.equal(quantityInputForItem(element, 'minor-health-potion').value, '1000002');
    controlForLabel(element, 'Decrease Minor Health Potion quantity').dispatchEvent('click');
    assert.equal(useCalls, 0);
    assert.equal(quantityInputForItem(element, 'minor-health-potion').value, '1000001');

    rowForAction(element, 'use-item:minor-health-potion').dispatchEvent('click');
    const modal = findRequiredElement(element, 'runtime-dice-result-modal');
    assert.ok(modal.textContent.includes('Use Minor Health Potion'));
    assert.ok(modal.textContent.includes('1d4'));
    findAction(modal as never, 'dice-result-apply').dispatchEvent('click');
    assert.equal(useCalls, 1);
    assert.equal(quantityInputForItem(element, 'minor-health-potion').value, '1000000');

    rowForAction(element, 'remove-item:minor-health-potion').dispatchEvent('click');
    assert.equal(managers.equipmentManager.getEquipmentState().availableItems.some((item) => item.itemId === 'minor-health-potion'), false);
    assert.equal(findRequiredElement(element, 'runtime-equipment-item-table').textContent.includes('Minor Health Potion'), false);
  } finally {
    restore();
  }
});

test('runtime Equipment armor activation refreshes the Sheet Armor Score through owner-backed derived data', async () => {
  const managers = await createRuntimeManagersWithEquipment();
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;

    assert.equal(managers.characterSheetManager.getReadModel().defenses.armorScore.value, 0);
    openEquipmentTab(element);
    rowForAction(element, 'activate-armor:chainmail-armor').dispatchEvent('change');

    assert.equal(managers.characterSheetManager.getReadModel().defenses.armorScore.value, 4);
    assert.match(findRequiredElement(element, 'runtime-sheet-defense-row').textContent, /Armor Score4/);
    assertSelectedRuntimeTab(element, 'Equipment');
  } finally {
    restore();
  }
});

test('runtime Equipment detail data matches build-time Equipment catalog details for acquired rows', async () => {
  const managers = await createRuntimeManagersWithEquipment();
  const model = managers.equipmentManager.getEquipmentPlayReadModel();
  const catalogs = [
    ...managers.equipmentManager.getPrimaryWeaponCatalog(),
    ...managers.equipmentManager.getSecondaryWeaponCatalog(),
    ...managers.equipmentManager.getArmorCatalog(),
    ...managers.equipmentManager.getItemCatalog(),
  ];
  const byId = new Map(catalogs.map((entry) => [entry.id, entry]));

  for (const entry of [
    ...model.weapons.map((row) => ({ row, id: row.weaponId })),
    ...model.armors.map((row) => ({ row, id: row.armorId })),
    ...model.items.map((row) => ({ row, id: row.itemId })),
  ]) {
    const catalogEntry = byId.get(entry.id);

    assert.ok(catalogEntry, `Expected build-time catalog entry for ${entry.id}`);
    assert.equal(entry.row.subtitle, catalogEntry.subtitle);
    assert.equal(entry.row.summary, catalogEntry.summary);
    assert.deepEqual(entry.row.detailLines, catalogEntry.detailLines);
    assert.deepEqual(entry.row.featureLines, catalogEntry.featureLines);
    assert.deepEqual(entry.row.enhancementLines, catalogEntry.enhancementLines ?? []);
    assert.deepEqual(entry.row.enhancementDetailLines, catalogEntry.enhancementDetailLines ?? []);
  }
});

test('runtime Equipment and build-time Equipment keep weapon damage as base catalog damage', async () => {
  const managers = await createRuntimeManagersWithEquipment();

  managers.derivedDataManager.addContribution({
    id: 'test:proficiency:+2',
    sourceKind: 'test',
    sourceId: 'runtime-equipment-base-damage-guard',
    profileId: 'primary',
    target: 'combat.proficiency',
    operation: 'add',
    amount: { kind: 'fixed', value: 2 },
    duration: 'permanent',
  });

  const runtimeWeapon = managers.equipmentManager.getEquipmentPlayReadModel()
    .weapons.find((entry) => entry.weaponId === 'broadsword');
  const buildTimeWeapon = readEquipmentViewCatalog(readRuntimePack(), 'guardian').byId.get('battleaxe');

  assert.equal(runtimeWeapon?.damage, 'd8 Physical');
  assert.equal(buildTimeWeapon?.tableMeta.damage, 'd10+3 Physical');
});

test('runtime Equipment detail popups reuse build-time Equipment popup content for weapons, armor, and items', async () => {
  const managers = await createRuntimeManagersWithEquipment();
  managers.equipmentManager.addWeaponToAvailable('greatsword');
  managers.equipmentManager.addItemToAvailable('attune-potion', 1);
  const { restore } = installFakeDocument();

  try {
    const fakeDocument = Reflect.get(globalThis, 'document') as { body: never };
    const cases: Array<{ category: 'weapons' | 'armor' | 'items'; rowLabel: string }> = [
      { category: 'weapons', rowLabel: 'Greatsword' },
      { category: 'armor', rowLabel: 'Chainmail Armor' },
      { category: 'items', rowLabel: 'Attune Potion' },
    ];

    for (const testCase of cases) {
      assert.equal(
        equipmentPopupTextFromRuntime(managers, testCase.rowLabel, fakeDocument.body),
        equipmentPopupTextFromBuildTime(managers, testCase.category, testCase.rowLabel, fakeDocument.body),
        `Expected Runtime Equipment ${testCase.rowLabel} popup to match build-time Equipment`,
      );
    }
  } finally {
    restore();
  }
});

test('runtime Equipment shared detail popups put item descriptions first and avoid duplicate enhancements', async () => {
  const managers = await createRuntimeManagersWithEquipment();
  const description = 'A pocket lens etched with bright silver markings.';
  const enhancementText = 'Add +1 to Hope while carried.';
  const item = managers.customContentManager.createCustomItem({
    name: 'Silver Lens',
    itemType: 'miscellaneous',
    description,
    enhancements: [{
      id: 'silver-lens-hope',
      name: 'Bright Markings',
      sourceText: enhancementText,
      duration: { kind: 'while_carried' },
      effects: [fixedModifier('resource.max_hope', 1)],
    }],
  });
  managers.equipmentManager.addItemToAvailable(item.id, 1);
  const { restore } = installFakeDocument();

  try {
    const fakeDocument = Reflect.get(globalThis, 'document') as { body: never };
    const popupText = equipmentPopupTextFromRuntime(managers, 'Silver Lens', fakeDocument.body);

    assert.ok(popupText.indexOf(description) < popupText.indexOf(enhancementText));
    assert.equal(countOccurrences(popupText, enhancementText), 1);
  } finally {
    restore();
  }
});

test('runtime Equipment shared detail popups show feature-only weapons without duplicate description text', async () => {
  const managers = await createRuntimeManagersWithEquipment();
  managers.equipmentManager.addWeaponToAvailable('rapier');
  const featureText = createSyntheticPack().weapons.find(row=>row.id==='rapier')!.features[0].text;
  const { restore } = installFakeDocument();

  try {
    const fakeDocument = Reflect.get(globalThis, 'document') as { body: never };
    const popupText = equipmentPopupTextFromRuntime(managers, 'Rapier', fakeDocument.body);

    assert.equal(countOccurrences(popupText, featureText), 1);
    assert.equal(countOccurrences(popupText, `Quick: ${featureText}`), 1);
  } finally {
    restore();
  }
});

test('runtime Equipment and Sheet equipment details use the shared equipment detail manager', () => {
  const characterSheetSource = readFileSync(
    new URL('../src/app/views/characterSheetView.ts', import.meta.url),
    'utf8',
  );
  const equipmentViewSource = readFileSync(
    new URL('../src/app/views/equipmentView.ts', import.meta.url),
    'utf8',
  );

  assert.match(characterSheetSource, /buildEquipmentDetailModel/);
  assert.match(equipmentViewSource, /buildEquipmentDetailModel/);
  assert.doesNotMatch(characterSheetSource, /createEquipmentInfoPanelContent/);
  assert.doesNotMatch(characterSheetSource, /function\s+hasEquipmentDetails/);
  assert.doesNotMatch(characterSheetSource, /function\s+createEquipmentInfoControl/);
  assert.doesNotMatch(characterSheetSource, /getEquipmentDetailInfoDisplay/);
  assert.doesNotMatch(characterSheetSource, /createEquipmentDetailInfoControl/);
});

test('runtime Equipment disables secondary activation while a two-handed primary is active without visible explanation text', async () => {
  const managers = await createRuntimeManagersWithEquipment();
  managers.equipmentManager.equipWeaponInPlay('battleaxe');
  const disabledReason = managers.equipmentManager.getEquipmentPlayReadModel()
    .weapons.find((weapon) => weapon.weaponId === 'shortsword')?.activationDisabledReason;
  assert.ok(disabledReason);
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    openEquipmentTab(element);

    const shortswordCheckbox = rowForAction(element, 'activate-weapon:shortsword');

    assert.equal(shortswordCheckbox.disabled, true);
    assert.equal(findRequiredElement(element, 'runtime-equipment-panel').textContent.includes(disabledReason), false);
  } finally {
    restore();
  }
});
