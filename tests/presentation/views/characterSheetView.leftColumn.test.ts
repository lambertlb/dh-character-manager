import {
  test,
  assert,
  createAppManagers,
  createCharacterFile,
  createPackFile,
  findFakeElement,
  findFakeElements,
  installFakeDocument,
  readRuntimePack,
} from '../../support/testSupport.ts';
import { createCharacterSheetMessage } from '../../../src/app/views/characterSheetView.ts';
import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import type { AppView } from '../../../src/app/types.ts';

const RUNTIME_VIEW: AppView = {
  id: 'summary-sheet',
  label: 'Summary / Sheet',
  title: 'Summary / Sheet',
  description: 'Show the assembled character sheet and play-focused summary.',
};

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

async function createLoadedRuntimeManagers() {
  const managers = createAppManagers();

  await managers.packManager.loadPackFromFile(createPackFile(JSON.stringify(readRuntimePack())));
  managers.settingsManager.createNewCharacter('Vesper Vale');
  managers.classManager.setPrimaryClass('bard');
  managers.classManager.setPrimarySubclass('wordsmith');
  managers.equipmentManager.addArmorToAvailable('chainmail-armor');
  managers.equipmentManager.setEquippedArmor('chainmail-armor');
  managers.experiencesManager.createExperience({ name: 'Court Musician' });
  managers.classFeatureManager.updateProfileCounter('primary', 'markedHitPoints', 2);
  managers.classFeatureManager.updateProfileCounter('primary', 'markedStress', 1);
  managers.classFeatureManager.updateProfileCounter('primary', 'hope', 3);
  managers.classFeatureManager.replacePrimaryStartingGold(0, 9);

  return managers;
}

test('character profile owner bounds resource counters and stores one canonical gold total', async () => {
  const managers = await createLoadedRuntimeManagers();
  const hitPointMaximum = managers.derivedDataManager
    .getDerivedScalarValue(CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key);

  managers.classFeatureManager.updateProfileCounter(
    'primary',
    'markedHitPoints',
    hitPointMaximum + 5,
  );
  managers.classFeatureManager.updateProfileCounter('primary', 'hope', 8);
  managers.classFeatureManager.updateProfileGoldHandfuls('primary', 249);

  assert.equal(
    managers.classFeatureManager.getPrimaryProfilePlayState().markedHitPoints,
    hitPointMaximum,
  );
  assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().hope, 6);
  assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().goldHandfuls, 249);

  managers.classFeatureManager.updateProfileGoldHandfuls('primary', -1);
  assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().goldHandfuls, 0);
  managers.classFeatureManager.updateProfileGoldHandfuls('primary', 1009);
  assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().goldHandfuls, 1009);
});

test('runtime sheet read model exposes interactive resources and canonical gold', async () => {
  const managers = await createLoadedRuntimeManagers();
  const model = managers.characterSheetManager.getReadModel();

  assert.equal(model.resources.hitPoints.readOnly, false);
  assert.equal(model.resources.stress.readOnly, false);
  assert.equal(model.resources.armorSlots.readOnly, false);
  assert.equal(model.resources.hope.readOnly, false);
  assert.equal(model.resources.hitPoints.maximum, 5);
  assert.equal(model.resources.stress.maximum, 6);
  assert.equal(model.resources.hope.maximum, 6);
  assert.deepEqual(model.resources.gold, {
    goldHandfuls: 9,
    handfuls: 9,
    bags: 0,
    chest: 0,
  });
});

test('runtime sheet displays owner-initialized current resources when maximums become known', async () => {
  const managers = createAppManagers();

  await managers.packManager.loadPackFromFile(createPackFile(JSON.stringify(readRuntimePack())));
  managers.settingsManager.createNewCharacter('Ready Vesper');
  managers.classManager.setPrimaryClass('bard');
  managers.equipmentManager.setEquippedArmor('chainmail-armor');

  const playState = managers.classFeatureManager.getPrimaryProfilePlayState();
  const model = managers.characterSheetManager.getReadModel();

  assert.equal(playState.markedHitPoints, 0);
  assert.equal(playState.markedStress, 0);
  assert.equal(playState.hope, 2);
  assert.equal(playState.goldHandfuls, 0);
  assert.deepEqual(model.resources.hitPoints, {
    marked: 0,
    maximum: 5,
    readOnly: false,
  });
  assert.deepEqual(model.resources.stress, {
    marked: 0,
    maximum: 6,
    readOnly: false,
  });
  assert.deepEqual(model.resources.armorSlots, {
    marked: 0,
    maximum: 4,
    readOnly: false,
  });
  assert.deepEqual(model.resources.hope, {
    current: 2,
    maximum: 6,
    readOnly: false,
  });
});

test('runtime sheet resource marks are passive and side buttons update owner-backed values', async () => {
  const managers = await createLoadedRuntimeManagers();
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const hpTrack = findRequiredElement(element, 'runtime-sheet-hit-points-track');
    const hpMarksGroup = findRequiredElement(hpTrack as never, 'runtime-sheet-track-marks');
    const hpMarks = findFakeElements(hpMarksGroup as never, (entry) => (
      hasClass(entry, 'runtime-sheet-mark')
    ));
    const hpMarkButtons = findFakeElements(hpMarksGroup as never, (entry) => entry.tagName === 'button');
    const hpButtons = findFakeElements(hpTrack as never, (entry) => entry.tagName === 'button');

    assert.equal(
      hpMarks.length,
      managers.characterSheetManager.getReadModel().resources.hitPoints.maximum,
    );
    assert.equal(hpMarkButtons.length, 0);
    assert.equal(hpMarksGroup.attributes.get('aria-readonly'), 'true');
    assert.equal(hpMarks[1]?.tagName, 'span');
    assert.ok(hasClass(hpMarks[1] ?? { className: '' }, 'runtime-sheet-mark-filled'));
    assert.equal(hasClass(hpMarks[2] ?? { className: '' }, 'runtime-sheet-mark-filled'), false);

    hpMarks[2]?.click();
    assert.equal(
      managers.classFeatureManager.getPrimaryProfilePlayState().markedHitPoints,
      2,
    );

    assert.equal(hpButtons.length, 2);
    assert.match(hpButtons[0]?.attributes.get('aria-label') ?? '', /Decrease HP/i);
    assert.match(hpButtons[1]?.attributes.get('aria-label') ?? '', /Increase HP/i);
    hpButtons[1]?.click();

    assert.equal(
      managers.classFeatureManager.getPrimaryProfilePlayState().markedHitPoints,
      3,
    );
    const refreshedHpTrack = findRequiredElement(element, 'runtime-sheet-hit-points-track');
    const refreshedHpMarks = findFakeElements(
      refreshedHpTrack as never,
      (entry) => hasClass(entry, 'runtime-sheet-mark'),
    );
    assert.ok(hasClass(refreshedHpMarks[2] ?? { className: '' }, 'runtime-sheet-mark-filled'));
  } finally {
    restore();
  }
});

test('runtime sheet Gold renders shared numeric steppers with denomination bounds', async () => {
  const managers = await createLoadedRuntimeManagers();
  managers.classFeatureManager.updateProfileGoldHandfuls('primary', 249);
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const goldLine = findRequiredElement(element, 'runtime-sheet-gold-line');
    const denominationRow = findRequiredElement(goldLine as never, 'runtime-sheet-gold-denomination-row');
    const fields = denominationRow.children.filter((entry: { className: string }) => (
      hasClass(entry, 'runtime-sheet-gold-field')
    ));

    assert.deepEqual(fields.map((field) => field.children[0]?.textContent), [
      'Handful',
      'Bags',
      'Chest',
    ]);
    assert.equal(fields.length, 3);

    const [handfulField, bagsField, chestField] = fields;
    const handfulInput = findFakeElement(handfulField as never, (entry) => entry.tagName === 'input');
    const bagsInput = findFakeElement(bagsField as never, (entry) => entry.tagName === 'input');
    const chestInput = findFakeElement(chestField as never, (entry) => entry.tagName === 'input');
    const handfulButtons = findFakeElements(handfulField as never, (entry) => entry.tagName === 'button');
    const bagsButtons = findFakeElements(bagsField as never, (entry) => entry.tagName === 'button');
    const chestButtons = findFakeElements(chestField as never, (entry) => entry.tagName === 'button');
    const goldMarks = findFakeElements(goldLine as never, (entry) => hasClass(entry, 'runtime-sheet-mark'));

    assert.equal(handfulInput?.type, 'text');
    assert.equal(bagsInput?.type, 'text');
    assert.equal(chestInput?.type, 'text');
    assert.notEqual(handfulInput?.type, 'number');
    assert.equal(handfulInput?.attributes.get('inputmode'), 'numeric');
    assert.equal(handfulInput?.attributes.get('min'), '0');
    assert.equal(handfulInput?.attributes.get('max'), '9');
    assert.equal(bagsInput?.attributes.get('min'), '0');
    assert.equal(bagsInput?.attributes.get('max'), '9');
    assert.equal(chestInput?.attributes.get('min'), '0');
    assert.equal(chestInput?.attributes.has('max'), false);
    assert.deepEqual([handfulInput?.value, bagsInput?.value, chestInput?.value], ['9', '4', '2']);
    assert.deepEqual(handfulButtons.map((button) => button.textContent), ['-', '+']);
    assert.deepEqual(bagsButtons.map((button) => button.textContent), ['-', '+']);
    assert.deepEqual(chestButtons.map((button) => button.textContent), ['-', '+']);
    assert.equal(handfulButtons[1]?.disabled, false);
    assert.equal(bagsButtons[1]?.disabled, false);
    assert.equal(chestButtons[1]?.disabled, false);
    assert.equal(goldMarks.length, 0);
  } finally {
    restore();
  }
});

test('runtime sheet resource step buttons disable at bounds exposed by the read model', async () => {
  const managers = await createLoadedRuntimeManagers();
  managers.classFeatureManager.updateProfileCounter('primary', 'markedHitPoints', 0);
  managers.classFeatureManager.updateProfileCounter('primary', 'markedStress', 6);
  managers.classFeatureManager.updateProfileCounter('primary', 'hope', 6);
  for (let slot = 0; slot < 4; slot += 1) {
    managers.equipmentManager.markEquippedArmorSlot();
  }
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const hpTrack = findRequiredElement(element, 'runtime-sheet-hit-points-track');
    const stressTrack = findRequiredElement(element, 'runtime-sheet-stress-track');
    const armorTrack = findRequiredElement(element, 'runtime-sheet-armor-slots-track');
    const hopeTrack = findRequiredElement(element, 'runtime-sheet-hope-track');
    const hpButtons = findFakeElements(hpTrack as never, (entry) => entry.tagName === 'button');
    const stressButtons = findFakeElements(stressTrack as never, (entry) => entry.tagName === 'button');
    const armorButtons = findFakeElements(armorTrack as never, (entry) => entry.tagName === 'button');
    const hopeButtons = findFakeElements(hopeTrack as never, (entry) => entry.tagName === 'button');

    assert.equal(hpButtons[0]?.disabled, true);
    assert.equal(hpButtons[1]?.disabled, false);
    assert.equal(stressButtons[0]?.disabled, false);
    assert.equal(stressButtons[1]?.disabled, true);
    assert.equal(armorButtons[1]?.disabled, true);
    assert.equal(hopeButtons[1]?.disabled, true);
  } finally {
    restore();
  }
});

test('runtime sheet gold steppers update owner-backed canonical total without browser number inputs', async () => {
  const managers = await createLoadedRuntimeManagers();
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const handfulField = findRequiredElement(element, 'runtime-sheet-gold-handfuls');
    const bagField = findRequiredElement(element, 'runtime-sheet-gold-bags');
    const chestField = findRequiredElement(element, 'runtime-sheet-gold-chest');
    const handfulInput = findFakeElement(handfulField as never, (entry) => entry.tagName === 'input');
    const bagInput = findFakeElement(bagField as never, (entry) => entry.tagName === 'input');
    const chestInput = findFakeElement(chestField as never, (entry) => entry.tagName === 'input');
    const handfulButtons = findFakeElements(handfulField as never, (entry) => entry.tagName === 'button');
    const chestButtons = findFakeElements(chestField as never, (entry) => entry.tagName === 'button');

    assert.equal(handfulInput?.type, 'text');
    assert.equal(bagInput?.type, 'text');
    assert.equal(chestInput?.type, 'text');
    handfulButtons[1]?.click();
    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().goldHandfuls, 10);

    chestButtons[1]?.click();
    chestButtons[1]?.click();
    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().goldHandfuls, 210);

    const refreshedBagField = findRequiredElement(element, 'runtime-sheet-gold-bags');
    const refreshedBagInput = findFakeElement(refreshedBagField as never, (entry) => entry.tagName === 'input');
    refreshedBagInput!.value = '10';
    refreshedBagInput!.dispatchEvent('input');
    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().goldHandfuls, 210);
  } finally {
    restore();
  }
});

test('runtime sheet manual gold edits use row-local draft with Save and Revert controls', async () => {
  const managers = await createLoadedRuntimeManagers();
  managers.classFeatureManager.updateProfileGoldHandfuls('primary', 249);
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const goldLine = findRequiredElement(element, 'runtime-sheet-gold-line');
    const handfulField = findRequiredElement(element, 'runtime-sheet-gold-handfuls');
    const bagField = findRequiredElement(element, 'runtime-sheet-gold-bags');
    const chestField = findRequiredElement(element, 'runtime-sheet-gold-chest');
    const handfulInput = findFakeElement(handfulField as never, (entry) => entry.tagName === 'input');
    const bagInput = findFakeElement(bagField as never, (entry) => entry.tagName === 'input');
    const chestInput = findFakeElement(chestField as never, (entry) => entry.tagName === 'input');
    const handfulButtons = findFakeElements(handfulField as never, (entry) => entry.tagName === 'button');

    assert.equal(findFakeElements(goldLine as never, (entry) => hasClass(entry, 'runtime-sheet-gold-draft-button')).length, 0);

    bagInput!.value = '7';
    bagInput!.dispatchEvent('input');
    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().goldHandfuls, 249);

    let draftButtons = findFakeElements(goldLine as never, (entry) => hasClass(entry, 'runtime-sheet-gold-draft-button'));
    assert.deepEqual(draftButtons.map((button) => button.textContent), ['Save', 'Revert']);
    assert.equal(handfulButtons[0]?.disabled, true);
    assert.equal(handfulButtons[1]?.disabled, true);

    bagInput!.value = '14';
    bagInput!.dispatchEvent('input');
    assert.equal(bagInput?.value, '9');
    chestInput!.value = '3';
    chestInput!.dispatchEvent('input');
    handfulInput!.value = '5';
    handfulInput!.dispatchEvent('input');
    draftButtons[0]?.click();

    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().goldHandfuls, 395);
    assert.equal(findFakeElements(element, (entry) => hasClass(entry, 'runtime-sheet-gold-draft-button')).length, 0);
    const savedInputs = findFakeElements(element, (entry) => hasClass(entry, 'runtime-sheet-gold-input'));
    assert.deepEqual(savedInputs.map((input) => input.value), ['5', '9', '3']);

    const savedBagInput = savedInputs[1];
    savedBagInput!.value = '8';
    savedBagInput!.dispatchEvent('input');
    findFakeElements(element, (entry) => hasClass(entry, 'runtime-sheet-gold-draft-button'))[1]?.click();

    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().goldHandfuls, 395);
    assert.equal(findFakeElements(element, (entry) => hasClass(entry, 'runtime-sheet-gold-draft-button')).length, 0);
    assert.deepEqual(
      findFakeElements(element, (entry) => hasClass(entry, 'runtime-sheet-gold-input')).map((input) => input.value),
      ['5', '9', '3'],
    );
  } finally {
    restore();
  }
});

test('runtime sheet left column omits duplicate detail icons when feature text is already visible', async () => {
  const managers = await createLoadedRuntimeManagers();
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const leftPanel = findRequiredElement(element, 'runtime-sheet-left-panel');
    const duplicateFeatureInfoControls = findFakeElements(leftPanel as never, (entry) => (
      entry.tagName === 'button'
        && hasClass(entry, 'runtime-sheet-feature-info-control')
    ));

    assert.match(leftPanel.textContent, /Thresholds/i);
    assert.match(leftPanel.textContent, /Court Musician\+2/i);
    assert.match(leftPanel.textContent, /Make a Scene/i);
    assert.doesNotMatch(leftPanel.textContent, /Beastform|Companion/i);
    assert.equal(duplicateFeatureInfoControls.length, 0);
  } finally {
    restore();
  }
});

test('runtime sheet exposes compact layout hooks for bounded feature sections', async () => {
  const managers = await createLoadedRuntimeManagers();
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const summaryPanel = findRequiredElement(element, 'runtime-sheet-summary-panel');
    const classFeatureSection = findSection(element, 'Class Feature');
    const classFeatureList = findRequiredElement(classFeatureSection as never, 'runtime-sheet-class-feature-list');

    assert.ok(hasClass(summaryPanel, 'runtime-sheet-paper-panel'));
    assert.ok(hasClass(classFeatureSection, 'runtime-sheet-feature-section'));
    assert.ok(hasClass(classFeatureSection, 'runtime-sheet-class-feature-section'));
    assert.ok(hasClass(classFeatureList, 'runtime-sheet-list'));
  } finally {
    restore();
  }
});

test('runtime play resources survive export and import', async () => {
  const managers = await createLoadedRuntimeManagers();

  managers.classFeatureManager.updateProfileCounter('primary', 'markedHitPoints', 3);
  managers.classFeatureManager.updateProfileCounter('primary', 'markedStress', 2);
  managers.classFeatureManager.updateProfileCounter('primary', 'hope', 5);
  managers.classFeatureManager.updateProfileGoldHandfuls('primary', 134);
  managers.equipmentManager.markEquippedArmorSlot();
  managers.equipmentManager.markEquippedArmorSlot();

  const exported = managers.characterManager.exportCurrentCharacter();
  const importedManagers = createAppManagers();
  await importedManagers.characterManager.importCharacterFromFile(createCharacterFile(exported.content));

  assert.deepEqual(importedManagers.classFeatureManager.getPrimaryProfilePlayState(), {
    markedHitPoints: 3,
    markedStress: 2,
    hope: 5,
    goldHandfuls: 134,
  });
  assert.equal(importedManagers.equipmentManager.getEquippedArmorSlotReadModel()?.markedSlots, 2);
});
