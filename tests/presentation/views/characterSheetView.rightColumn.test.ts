import {createSyntheticPack} from '../../support/syntheticPack.ts';
import { readFileSync } from 'node:fs';

import {
  test,
  assert,
  createAppManagers,
  createPackFile,
  findFakeElement,
  findFakeElements,
  installFakeDocument,
  readRuntimePack,
} from '../../support/testSupport.ts';
import { createCharacterSheetMessage } from '../../../src/app/views/characterSheetView.ts';
import type { AppView } from '../../../src/app/types.ts';

const RUNTIME_VIEW: AppView = {
  id: 'summary-sheet',
  label: 'Summary / Sheet',
  title: 'Summary / Sheet',
  description: 'Show the assembled character sheet and play-focused summary.',
};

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

function hasClass(element: { className: string }, className: string): boolean {
  return element.className.split(/\s+/).includes(className);
}

function findRequiredElement(root: never, className: string) {
  const element = findFakeElement(root, (entry) => hasClass(entry, className));
  assert.notEqual(element, null, `Expected ${className} to render`);
  return element;
}

function findSection(root: never, title: string) {
  const section = findFakeElement(root, (entry) => (
    hasClass(entry, 'runtime-sheet-section')
    && entry.children.some((child) => (
      hasClass(child, 'runtime-sheet-section-title')
      && child.textContent === title
    ))
  ));
  assert.notEqual(section, null, `Expected ${title} section to render`);
  return section;
}

function countOccurrences(text: string, search: string): number {
  return text.split(search).length - 1;
}

async function createLoadedRuntimeManagers() {
  const managers = createAppManagers();

  await managers.packManager.loadPackFromFile(createPackFile(JSON.stringify(readRuntimePack())));
  managers.settingsManager.createNewCharacter('Vesper Vale');
  managers.classManager.setPrimaryClass('bard');
  managers.classManager.setPrimarySubclass('wordsmith');
  managers.heritageManager.setPrimaryAncestry('elf');
  managers.heritageManager.setCommunity('highborne');
  managers.equipmentManager.addWeaponToAvailable('broadsword');
  managers.equipmentManager.addWeaponToAvailable('shortsword');
  managers.equipmentManager.addArmorToAvailable('chainmail-armor');
  managers.equipmentManager.setEquippedPrimaryWeapon('broadsword');
  managers.equipmentManager.setEquippedSecondaryWeapon('shortsword');
  managers.equipmentManager.setEquippedArmor('chainmail-armor');
  managers.equipmentManager.addItemToAvailable('torch', 2);
  const enhancedItem = managers.customContentManager.createCustomItem({
    name: 'Hope Charm',
    itemType: 'miscellaneous',
    description: 'A warm charm on a silver chain.',
    enhancements: [{
      id: 'hope-charm',
      name: 'Warm Light',
      sourceText: 'A warm charm on a silver chain.',
      duration: { kind: 'while_carried' },
      effects: [fixedModifier('resource.max_hope', 1)],
    }],
  });
  managers.equipmentManager.addItemToAvailable(enhancedItem.id, 1);
  managers.domainCardsManager.acquireCard('domain-codex-book-of-ava');
  managers.domainCardsManager.acquireCard('domain-grace-inspirational-words');
  managers.domainCardsManager.moveCardToVault('domain-grace-inspirational-words');

  return managers;
}

test('runtime sheet right column keeps active equipment, inventory, and heritage feature summaries', async () => {
  const managers = await createLoadedRuntimeManagers();
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const rightPanel = findRequiredElement(element, 'runtime-sheet-right-panel');
    const sectionTitles = rightPanel.children
      .filter((child: { className: string }) => hasClass(child, 'runtime-sheet-section'))
      .map((section: { children: Array<{ className: string; textContent: string }> }) => (
        section.children.find((child) => hasClass(child, 'runtime-sheet-section-title'))?.textContent
      ));

    assert.deepEqual(sectionTitles, [
      'Active Weapons',
      'Active Armor',
      'Inventory',
      'Heritage Features',
    ]);
    const heritageFeaturesSection = findSection(element, 'Heritage Features');
    assert.ok(hasClass(heritageFeaturesSection, 'runtime-sheet-feature-section'));
    assert.ok(hasClass(heritageFeaturesSection, 'runtime-sheet-heritage-feature-section'));

    assert.match(rightPanel.textContent, /Broadsword/);
    assert.match(rightPanel.textContent, /Chainmail Armor/);
    assert.match(rightPanel.textContent, /Torch/);
    assert.match(rightPanel.textContent, /Quick Reactions/);
    assert.match(rightPanel.textContent, /Celestial Trance/);
    assert.match(rightPanel.textContent, /Privilege/);
    assert.doesNotMatch(rightPanel.textContent, /Heritage Reference/);
    assert.doesNotMatch(rightPanel.textContent, /Class \/ Subclass Reference/);
    assert.doesNotMatch(rightPanel.textContent, /Domain Card Reference/);
  } finally {
    restore();
  }
});

test('runtime sheet places class reminders and heritage reminders in separate sections', async () => {
  const managers = await createLoadedRuntimeManagers();
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const sheetText = (element as { textContent: string }).textContent;
    const classFeatureSection = findSection(element, 'Class Feature');

    const editableControls = findFakeElements(classFeatureSection as never, (entry) => (
      (entry.tagName === 'input' || entry.tagName === 'select' || entry.tagName === 'textarea')
        && !hasClass(entry, 'runtime-sheet-gold-input')
    ));
    const actionButtons = findFakeElements(classFeatureSection as never, (entry) => (
      entry.tagName === 'button'
        && !hasClass(entry, 'app-info-control')
        && /edit|change|save|remove|delete|acquire|vault|loadout|equip|unequip/i.test(entry.textContent)
    ));

    assert.equal(editableControls.length, 0);
    assert.deepEqual(actionButtons, []);
    assert.match(classFeatureSection.textContent, /Rally/);
    assert.match(classFeatureSection.textContent, /Rousing Speech & Heart of a Poet/);
    assert.doesNotMatch(classFeatureSection.textContent, /Quick Reactions/);
    assert.doesNotMatch(classFeatureSection.textContent, /Celestial Trance/);
    assert.doesNotMatch(classFeatureSection.textContent, /Privilege/);

    const heritageFeaturesSection = findSection(element, 'Heritage Features');

    assert.match(heritageFeaturesSection.textContent, /Quick Reactions/);
    assert.match(heritageFeaturesSection.textContent, /Celestial Trance/);
    assert.match(heritageFeaturesSection.textContent, /Privilege/);
    assert.doesNotMatch(sheetText, /masters of captivation/i);
    assert.doesNotMatch(sheetText, /social mastery/i);
    assert.doesNotMatch(sheetText, /Book Of Ava/);
    assert.doesNotMatch(sheetText, /Inspirational Words/);
  } finally {
    restore();
  }
});

test('runtime sheet labels primary and multiclass active subclass features from the shared owner model', async () => {
  const managers = await createLoadedRuntimeManagers();
  managers.derivedDataManager.addRequest({
    id: 'request:runtime-sheet-multiclass-source',
    sourceKind: 'advancement',
    sourceId: 'tier-3:runtime-sheet-multiclass-source',
    profileId: 'primary',
    appliedAtLevel: 5,
    requestKind: 'multiclass',
    status: 'pending',
    targetDomain: 'class',
    resolution: null,
  });
  managers.classManager.setSecondaryClass('seraph');
  managers.classManager.setSecondarySubclass('winged-sentinel');
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const classFeatureSection = findSection(element, 'Class Feature');

    assert.match(classFeatureSection.textContent, /Primary · Wordsmith/);
    assert.match(classFeatureSection.textContent, /Rousing Speech & Heart of a Poet/);
    assert.match(classFeatureSection.textContent, /Multiclass · Winged Sentinel/);
    assert.match(classFeatureSection.textContent, /Wings of Light/);
    assert.doesNotMatch(classFeatureSection.textContent, /Eloquent/);
    assert.doesNotMatch(classFeatureSection.textContent, /Ethereal Visage/);
  } finally {
    restore();
  }
});

test('runtime sheet renders selected gameplay feature reminders once', async () => {
  const managers = await createLoadedRuntimeManagers();
  const { restore } = installFakeDocument();
  const classFeaturePhrase = 'Once per session, describe how you rally the party';
  const subclassFeaturePhrase = 'Once per long rest, you can give a heartfelt, inspiring speech';

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const classFeatureSection = findSection(element, 'Class Feature');

    assert.match(classFeatureSection.textContent, new RegExp(classFeaturePhrase));
    assert.match(classFeatureSection.textContent, new RegExp(subclassFeaturePhrase));
    assert.equal(countOccurrences((element as { textContent: string }).textContent, classFeaturePhrase), 1);
    assert.equal(countOccurrences((element as { textContent: string }).textContent, subclassFeaturePhrase), 1);
  } finally {
    restore();
  }
});

test('runtime sheet right column renders compact active weapon rows with shared detail controls', async () => {
  const managers = await createLoadedRuntimeManagers();
  managers.equipmentManager.addWeaponToAvailable('improved-shortsword');
  managers.equipmentManager.setEquippedSecondaryWeapon('improved-shortsword');
  managers.derivedDataManager.addContribution({
    id: 'test:proficiency:+2',
    sourceKind: 'test',
    sourceId: 'runtime-sheet-active-weapon-render',
    profileId: 'primary',
    target: 'combat.proficiency',
    operation: 'add',
    amount: { kind: 'fixed', value: 2 },
    duration: 'permanent',
  });
  const { restore } = installFakeDocument();

  try {
    const fakeDocument = Reflect.get(globalThis, 'document') as { body: { children: Array<{ className: string }>; textContent: string } };
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const weaponsSection = findSection(element, 'Active Weapons');
    const weaponRows = findFakeElements(weaponsSection as never, (entry) => (
      hasClass(entry, 'runtime-sheet-equipment-row')
      && hasClass(entry, 'runtime-sheet-weapon-row')
    ));

    assert.equal(weaponRows.length, 2);
    assert.equal(weaponRows[0]?.textContent.includes('Primary'), true);
    assert.equal(weaponRows[0]?.textContent.includes('Broadsword'), true);
    assert.equal(weaponRows[1]?.textContent.includes('Secondary'), true);
    assert.equal(weaponRows[1]?.textContent.includes('Improved Shortsword'), true);
    assert.match(weaponRows[0]?.textContent ?? '', /Agility|Strength|Finesse|Instinct|Presence|Knowledge/);
    assert.match(weaponRows[0]?.textContent ?? '', /3d8 Physical/);
    assert.match(weaponRows[1]?.textContent ?? '', /3d8\+2 Physical/);

    const infoControls = findFakeElements(weaponsSection as never, (entry) => (
      hasClass(entry, 'runtime-sheet-equipment-info-control')
      && hasClass(entry, 'app-info-control')
    ));
    assert.equal(infoControls.length, 2);

    infoControls[0]?.dispatchEvent('click');
    assert.equal(fakeDocument.body.children[0]?.className, 'app-info-panel-overlay');
    assert.match(fakeDocument.body.textContent, /Broadsword/);
    assert.match(fakeDocument.body.textContent, /Damage: d8 Physical/);
    assert.match(fakeDocument.body.textContent, /Feature|Damage|Range|Trait|Reliable/i);
  } finally {
    restore();
  }
});

test('runtime sheet right column renders active non-slot weapons with shared detail controls', async () => {
  const managers = await createLoadedRuntimeManagers();

  managers.equipmentManager.addWeaponToAvailable('light-frame-wheelchair');
  managers.equipmentManager.equipWeaponInPlay('light-frame-wheelchair');

  const { restore } = installFakeDocument();

  try {
    const fakeDocument = Reflect.get(globalThis, 'document') as { body: { children: Array<{ className: string }>; textContent: string } };
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const weaponsSection = findSection(element, 'Active Weapons');
    const weaponRows = findFakeElements(weaponsSection as never, (entry) => (
      hasClass(entry, 'runtime-sheet-equipment-row')
      && hasClass(entry, 'runtime-sheet-weapon-row')
    ));
    const wheelchairRow = weaponRows.find((row) => row.textContent.includes('Light-Frame Wheelchair'));

    assert.equal(weaponRows.length, 3);
    assert.ok(wheelchairRow);
    assert.equal(wheelchairRow.textContent.includes('No slot'), true);
    assert.equal(wheelchairRow.textContent.includes('Primary'), false);
    assert.equal(wheelchairRow.textContent.includes('Secondary'), false);

    const infoControl = findRequiredElement(wheelchairRow as never, 'runtime-sheet-equipment-info-control');
    assert.ok(hasClass(infoControl, 'app-info-control'));
    infoControl.dispatchEvent('click');
    assert.equal(fakeDocument.body.children[0]?.className, 'app-info-panel-overlay');
    assert.match(fakeDocument.body.textContent, /Light-Frame Wheelchair/);
    assert.match(fakeDocument.body.textContent, /Quick|Damage|Range|Trait/i);
  } finally {
    restore();
  }
});

test('runtime sheet right column renders active armor without duplicate armor slot controls', async () => {
  const managers = await createLoadedRuntimeManagers();
  const { restore } = installFakeDocument();

  try {
    const fakeDocument = Reflect.get(globalThis, 'document') as { body: { children: Array<{ className: string }>; textContent: string } };
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const armorSection = findSection(element, 'Active Armor');
    const armorRow = findRequiredElement(armorSection as never, 'runtime-sheet-armor-row');

    assert.match(armorRow.textContent, /Chainmail Armor/);
    assert.match(armorRow.textContent, /Threshold|Major|Severe|\d+/i);
    assert.match(armorRow.textContent, /Score|Armor/i);
    assert.equal(findFakeElement(armorSection as never, (entry) => (
      hasClass(entry, 'runtime-sheet-armor-slots-track')
    )), null);

    const infoControl = findRequiredElement(armorSection as never, 'runtime-sheet-equipment-info-control');
    assert.ok(hasClass(infoControl, 'app-info-control'));
    infoControl.dispatchEvent('click');
    assert.equal(fakeDocument.body.children[0]?.className, 'app-info-panel-overlay');
    assert.match(fakeDocument.body.textContent, /Chainmail Armor/);
    assert.match(fakeDocument.body.textContent, /Threshold|Armor Score|Heavy/i);
  } finally {
    restore();
  }
});

test('runtime sheet right column shows shared item details for inventory rows with reusable details', async () => {
  const managers = await createLoadedRuntimeManagers();
  const { restore } = installFakeDocument();

  try {
    const fakeDocument = Reflect.get(globalThis, 'document') as { body: { children: Array<{ className: string }>; textContent: string } };
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const inventorySection = findSection(element, 'Inventory');
    const inventoryRows = findFakeElements(inventorySection as never, (entry) => (
      hasClass(entry, 'runtime-sheet-inventory-row')
    ));
    const plainInventoryRow = inventoryRows.find((row) => row.textContent.includes('Torch'));
    const enhancedInventoryRow = inventoryRows.find((row) => row.textContent.includes('Hope Charm'));

    assert.ok(plainInventoryRow);
    assert.match(plainInventoryRow.textContent, /x2/);
    assert.ok(findFakeElement(plainInventoryRow as never, (entry) => hasClass(entry, 'runtime-sheet-equipment-info-control')));
    assert.ok(enhancedInventoryRow);
    assert.match(enhancedInventoryRow.textContent, /x1/);

    const blockedControls = findFakeElements(inventorySection as never, (entry) => (
      entry.tagName === 'button'
      && !hasClass(entry, 'app-info-control')
      && /equip|unequip|consume|decrement|remove|use|attack|damage/i.test(entry.textContent)
    ));
    assert.deepEqual(blockedControls, []);

    const infoControl = findRequiredElement(enhancedInventoryRow as never, 'runtime-sheet-equipment-info-control');
    assert.ok(hasClass(infoControl, 'app-info-control'));
    infoControl.dispatchEvent('click');
    assert.equal(fakeDocument.body.children[0]?.className, 'app-info-panel-overlay');
    assert.match(fakeDocument.body.textContent, /Hope Charm/);
    assert.match(fakeDocument.body.textContent, /warm charm/i);
  } finally {
    restore();
  }
});

test('runtime sheet inventory rows render inside a constrained scroll container with visible scrollbar affordance', async () => {
  const managers = await createLoadedRuntimeManagers();
  for (let index = 0; index < 12; index += 1) {
    const item = managers.customContentManager.createCustomItem({
      name: `Packed Item ${index + 1}`,
      itemType: 'miscellaneous',
      description: 'A carried inventory item for layout coverage.',
    });
    managers.equipmentManager.addItemToAvailable(item.id, 1);
  }
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const inventorySection = findSection(element, 'Inventory');
    const inventoryList = findRequiredElement(inventorySection as never, 'runtime-sheet-inventory-list');
    const sectionTitle = inventorySection.children.find((child: { className: string }) => (
      hasClass(child, 'runtime-sheet-section-title')
    ));
    const inventoryRows = findFakeElements(inventorySection as never, (entry) => (
      hasClass(entry, 'runtime-sheet-inventory-row')
    ));
    const directInventoryRows = inventorySection.children.filter((child: { className: string }) => (
      hasClass(child, 'runtime-sheet-inventory-row')
    ));
    const listInventoryRows = findFakeElements(inventoryList as never, (entry) => (
      hasClass(entry, 'runtime-sheet-inventory-row')
    ));
    const css = readFileSync(new URL('../src/styles/app.css', import.meta.url), 'utf8');

    assert.ok(sectionTitle);
    assert.notEqual(sectionTitle, inventoryList);
    assert.equal(inventoryRows.length, 14);
    assert.deepEqual(directInventoryRows, []);
    assert.equal(listInventoryRows.length, inventoryRows.length);
    assert.match(css, /\.runtime-sheet-inventory-list\s*{[^}]*max-height:\s*[^;]+;/s);
    assert.match(css, /\.runtime-sheet-inventory-list\s*{[^}]*overflow-y:\s*scroll/s);
    assert.match(css, /\.runtime-sheet-inventory-list\s*{[^}]*scrollbar-gutter:\s*stable/s);
    assert.match(css, /\.runtime-sheet-inventory-list\s*{[^}]*min-height:\s*0/s);
  } finally {
    restore();
  }
});

test('runtime sheet equipment row content uses normal text weight while labels stay emphasized', () => {
  const css = readFileSync(new URL('../src/styles/app.css', import.meta.url), 'utf8');

  assert.match(css, /\.runtime-sheet-equipment-slot\s*{[^}]*font-weight:\s*950/s);
  assert.match(css, /\.runtime-sheet-equipment-name,\s*\.runtime-sheet-equipment-value\s*{[^}]*font-weight:\s*400/s);
});

test('runtime sheet item detail popup puts descriptions first and avoids duplicate enhancement lines', async () => {
  const managers = await createLoadedRuntimeManagers();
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
    const fakeDocument = Reflect.get(globalThis, 'document') as { body: { children: Array<{ className: string }>; textContent: string } };
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const inventorySection = findSection(element, 'Inventory');
    const inventoryRows = findFakeElements(inventorySection as never, (entry) => (
      hasClass(entry, 'runtime-sheet-inventory-row')
    ));
    const itemRow = inventoryRows.find((row) => row.textContent.includes('Silver Lens'));
    assert.ok(itemRow);

    findRequiredElement(itemRow as never, 'runtime-sheet-equipment-info-control').dispatchEvent('click');

    const popupText = fakeDocument.body.textContent;
    assert.equal(fakeDocument.body.children[0]?.className, 'app-info-panel-overlay');
    assert.ok(popupText.indexOf(description) < popupText.indexOf(enhancementText));
    assert.equal(countOccurrences(popupText, enhancementText), 1);
  } finally {
    restore();
  }
});

test('runtime sheet weapon detail popup shows feature-only weapons without duplicate description text', async () => {
  const managers = await createLoadedRuntimeManagers();
  managers.equipmentManager.addWeaponToAvailable('rapier');
  managers.equipmentManager.setEquippedPrimaryWeapon('rapier');
  const featureText = createSyntheticPack().weapons.find(row=>row.id==='rapier')!.features[0].text;
  const { restore } = installFakeDocument();

  try {
    const fakeDocument = Reflect.get(globalThis, 'document') as { body: { children: Array<{ className: string }>; textContent: string } };
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const weaponsSection = findSection(element, 'Active Weapons');
    const weaponRows = findFakeElements(weaponsSection as never, (entry) => (
      hasClass(entry, 'runtime-sheet-equipment-row')
      && hasClass(entry, 'runtime-sheet-weapon-row')
    ));
    const weaponRow = weaponRows.find((row) => row.textContent.includes('Rapier'));
    assert.ok(weaponRow);

    findRequiredElement(weaponRow as never, 'runtime-sheet-equipment-info-control').dispatchEvent('click');

    const popupText = fakeDocument.body.textContent;
    assert.equal(fakeDocument.body.children[0]?.className, 'app-info-panel-overlay');
    assert.equal(countOccurrences(popupText, featureText), 1);
    assert.equal(countOccurrences(popupText, `Quick: ${featureText}`), 1);
  } finally {
    restore();
  }
});

test('runtime sheet right column shows concise empty equipment states without action buttons', async () => {
  const managers = createAppManagers();
  const { restore } = installFakeDocument();

  await managers.packManager.loadPackFromFile(createPackFile(JSON.stringify(readRuntimePack())));
  managers.settingsManager.createNewCharacter('Empty Right Column');
  managers.classManager.setPrimaryClass('bard');
  managers.classManager.setPrimarySubclass('wordsmith');

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const rightPanel = findRequiredElement(element, 'runtime-sheet-right-panel');
    const buttons = findFakeElements(rightPanel as never, (entry) => (
      entry.tagName === 'button'
        && !hasClass(entry, 'app-info-control')
    ));

    assert.match(findSection(element, 'Active Weapons')?.textContent ?? '', /No active weapons equipped/);
    assert.match(findSection(element, 'Active Armor')?.textContent ?? '', /No armor equipped/);
    assert.match(findSection(element, 'Inventory')?.textContent ?? '', /No carried equipment/);
    assert.deepEqual(buttons, []);
  } finally {
    restore();
  }
});
