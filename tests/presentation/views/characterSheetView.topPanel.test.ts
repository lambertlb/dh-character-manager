import {
  test,
  assert,
  createAppManagers,
  createPackFile,
  readRuntimePack,
  installFakeDocument,
  findFakeElement,
  findFakeElements,
} from '../../support/testSupport.ts';
import { createCharacterSheetMessage } from '../../../src/app/views/characterSheetView.ts';
import type { AppView } from '../../../src/app/types.ts';

const RUNTIME_VIEW: AppView = {
  id: 'summary-sheet',
  label: 'Summary / Sheet',
  title: 'Summary / Sheet',
  description: 'Show the assembled character sheet and play-focused summary.',
};

async function createLoadedRuntimeManagers() {
  const managers = createAppManagers();

  await managers.packManager.loadPackFromFile(createPackFile(JSON.stringify(readRuntimePack())));
  managers.settingsManager.createNewCharacter('Vesper Vale');

  managers.classManager.setPrimaryClass('bard');
  managers.classManager.setPrimarySubclass('wordsmith');
  managers.heritageManager.setPrimaryAncestry('elf');
  managers.heritageManager.setCommunity('highborne');
  managers.levelingManager.setLevel(2, managers.packManager.getLevelingPackReadModel().tiers);
  managers.traitsManager.setBaseTrait('agility', 2);
  managers.traitsManager.setBaseTrait('strength', -1);
  managers.traitsManager.setBaseTrait('finesse', 1);
  managers.traitsManager.setBaseTrait('instinct', 0);
  managers.traitsManager.setBaseTrait('presence', 2);
  managers.traitsManager.setBaseTrait('knowledge', 1);
  managers.classFeatureManager.updateProfileCounter('primary', 'markedHitPoints', 2);
  managers.classFeatureManager.updateProfileCounter('primary', 'markedStress', 1);
  managers.classFeatureManager.updateProfileCounter('primary', 'hope', 3);
  managers.equipmentManager.addArmorToAvailable('chainmail-armor');
  managers.equipmentManager.setEquippedArmor('chainmail-armor');

  return managers;
}

async function createIncompleteRuntimeManagers() {
  const managers = createAppManagers();

  await managers.packManager.loadPackFromFile(createPackFile(JSON.stringify(readRuntimePack())));
  managers.settingsManager.createNewCharacter('Unfinished Sheet');

  return managers;
}

function createRuntimeElement(managers: Awaited<ReturnType<typeof createLoadedRuntimeManagers>>) {
  return createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
}

function childTextByClass(root: {
  children: Array<{ className: string; textContent: string }>;
}, className: string): string[] {
  return root.children
    .filter((entry) => entry.className.split(/\s+/).includes(className))
    .map((entry) => entry.textContent);
}

function findRequiredElement(root: never, className: string) {
  const element = findFakeElement(root, (entry) => entry.className.split(/\s+/).includes(className));
  assert.notEqual(element, null, `Expected ${className} to render`);
  return element;
}

test('runtime top panel renders fixed read-only identity, defense, and trait rows without extra band labels', async () => {
  const managers = await createLoadedRuntimeManagers();
  const model = managers.characterSheetManager.getReadModel();
  const { restore } = installFakeDocument();

  try {
    const element = createRuntimeElement(managers);
    const topPanel = findRequiredElement(element, 'runtime-sheet-top-panel');
    const header = findRequiredElement(topPanel as never, 'runtime-sheet-header');
    const identityRow = findRequiredElement(topPanel as never, 'runtime-sheet-identity-row');
    const defenseRow = findRequiredElement(topPanel as never, 'runtime-sheet-defense-row');
    const traitRow = findRequiredElement(topPanel as never, 'runtime-sheet-trait-row');
    const bandTitles = findFakeElements(topPanel as never, (entry) => (
      entry.className.split(/\s+/).includes('runtime-sheet-band-title')
    ));

    assert.match(header.textContent, /Bard/);
    assert.match(header.textContent, /Character Sheet/);
    assert.deepEqual(bandTitles.map((entry) => entry.textContent), []);
    assert.deepEqual(childTextByClass(identityRow, 'runtime-sheet-field'), [
      'NameVesper Vale',
      'HeritageElf / Highborne',
      'Class / SubclassBard / Wordsmith',
      'Level2',
    ]);
    assert.deepEqual(childTextByClass(defenseRow, 'runtime-sheet-field'), [
      `Evasion${model.defenses.evasion.value}`,
      `Armor Score${model.defenses.armorScore.value}`,
    ]);
    assert.deepEqual(childTextByClass(traitRow, 'runtime-sheet-field'), [
      ...model.traits.map((entry) => `${entry.label}${entry.effectiveValue}`),
      `Proficiency${model.proficiency.value}`,
    ]);

    const editableControls = findFakeElements(topPanel as never, (entry) => (
      entry.tagName === 'input'
        || entry.tagName === 'textarea'
        || entry.tagName === 'select'
        || entry.tagName === 'button'
        || entry.attributes.get('contenteditable') === 'true'
    ));

    assert.equal(editableControls.length, 0);
    assert.equal(findFakeElement(topPanel as never, (entry) => entry.dataset.field === 'characterName'), null);
    assert.doesNotMatch(topPanel.textContent, /pronouns?/i);
  } finally {
    restore();
  }
});

test('runtime top panel keeps compact empty states while stable lower tabs render', async () => {
  const managers = await createIncompleteRuntimeManagers();
  const model = managers.characterSheetManager.getReadModel();
  const { restore } = installFakeDocument();

  try {
    const element = createRuntimeElement(managers);
    const topPanel = findRequiredElement(element, 'runtime-sheet-top-panel');
    const lowerPanel = findRequiredElement(element, 'runtime-sheet-lower-panel');
    const tabButtons = findFakeElements(lowerPanel as never, (entry) => entry.attributes.get('role') === 'tab');

    assert.match(topPanel.textContent, /NameUnfinished Sheet/);
    assert.match(topPanel.textContent, /HeritageNot selected/);
    assert.match(topPanel.textContent, /Class \/ SubclassNot selected \/ Not selected/);
    assert.equal(model.proficiency.value, 1);
    assert.match(topPanel.textContent, /Proficiency1/);
    assert.doesNotMatch(topPanel.textContent, /HP|Stress|Hope|Armor Slots/);
    assert.equal(topPanel.attributes.get('aria-label'), 'Fixed runtime summary');
    assert.equal(tabButtons.length, 5);
    assert.equal(tabButtons[0]?.textContent, 'Sheet');
    assert.equal(tabButtons[0]?.attributes.get('aria-selected'), 'true');
    assert.equal(tabButtons[1]?.attributes.get('aria-selected'), 'false');
    assert.equal(tabButtons[2]?.attributes.get('aria-selected'), 'false');
    assert.equal(tabButtons[3]?.attributes.get('aria-selected'), 'false');
    assert.equal(tabButtons[4]?.attributes.get('aria-selected'), 'false');
    assert.deepEqual(tabButtons.map((entry) => entry.textContent), ['Sheet', 'Cards', 'Character Info', 'Effects', 'Rest']);
  } finally {
    restore();
  }
});
