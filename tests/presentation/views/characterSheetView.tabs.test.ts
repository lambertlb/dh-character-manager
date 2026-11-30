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
  managers.equipmentManager.addWeaponToAvailable('broadsword');
  managers.equipmentManager.addWeaponToAvailable('shortsword');
  managers.equipmentManager.addArmorToAvailable('chainmail-armor');
  managers.equipmentManager.setEquippedPrimaryWeapon('broadsword');
  managers.equipmentManager.setEquippedSecondaryWeapon('shortsword');
  managers.equipmentManager.setEquippedArmor('chainmail-armor');
  managers.equipmentManager.addItemToAvailable('stride-potion', 2);
  managers.experiencesManager.createExperience({ name: 'Court Musician' });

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

test('runtime sheet header uses the selected class name as the large sheet title', async () => {
  const managers = await createLoadedRuntimeManagers();
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const header = findRequiredElement(element, 'runtime-sheet-header');
    const headerTitle = findRequiredElement(header as never, 'runtime-sheet-header-title');

    assert.equal(headerTitle.textContent, 'Bard');
    assert.notEqual(headerTitle.textContent, RUNTIME_VIEW.title);
  } finally {
    restore();
  }
});

test('runtime top panel omits play resource tracks that belong in the lower Sheet tab', async () => {
  const managers = await createLoadedRuntimeManagers();
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const model = managers.characterSheetManager.getReadModel();
    const topPanel = findRequiredElement(element, 'runtime-sheet-top-panel');
    const defenseRow = findRequiredElement(topPanel as never, 'runtime-sheet-defense-row');
    const topPanelFields = findFakeElements(topPanel as never, (entry) => hasClass(entry, 'runtime-sheet-field'));

    assert.deepEqual(
      defenseRow.children.map((entry: { textContent: string }) => entry.textContent),
      [
        `Evasion${model.defenses.evasion.value}`,
        `Armor Score${model.defenses.armorScore.value}`,
      ],
    );
    assert.equal(findFakeElement(topPanel as never, (entry) => hasClass(entry, 'runtime-sheet-slot-track')), null);
    assert.equal(findFakeElement(topPanel as never, (entry) => hasClass(entry, 'runtime-sheet-token-track')), null);
    assert.equal(findFakeElement(topPanel as never, (entry) => hasClass(entry, 'runtime-sheet-shield-track')), null);
    assert.ok(topPanelFields.every((entry) => !/^(HP|Stress|Hope|Armor Slots)/.test(entry.textContent)));
  } finally {
    restore();
  }
});

test('runtime Class Feature bullet text renders an introduction and semantic list without changing canonical text', async () => {
  const managers = await createLoadedRuntimeManagers();
  const tiers = managers.packManager.getLevelingPackReadModel().tiers;
  const tierThree = tiers.find((tier) => tier.tier === 3);
  const subclassUpgrade = tierThree?.options.find((option) => option.kind === 'subclass-upgrade');
  assert.ok(tierThree);
  assert.ok(subclassUpgrade);
  managers.levelingManager.setLevel(5, tiers);
  managers.levelingManager.setOptionBoxSelected(
    tiers,
    tierThree,
    subclassUpgrade,
    'tier-3:subclass-upgrade:1',
    true,
  );
  const model = managers.characterSheetManager.getReadModel();
  const bulletFeature = [...model.features.classFeatures, ...model.features.subclassFeatures]
    .find((feature) => feature.text.includes('•'));
  assert.ok(bulletFeature, 'Expected a runtime feature with canonical bullet markers');
  const canonicalText = bulletFeature.text;
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const featureRow = findFakeElement(element, (entry) => (
      hasClass(entry, 'runtime-sheet-feature-row')
        && entry.textContent.includes(bulletFeature.name)
    ));
    assert.notEqual(featureRow, null, 'Expected bullet feature row to render');

    const featureBody = findRequiredElement(featureRow as never, 'runtime-sheet-feature-body');
    const introduction = findRequiredElement(featureBody as never, 'runtime-sheet-feature-introduction');
    const bulletList = findRequiredElement(featureBody as never, 'runtime-sheet-feature-bullets');
    const bulletItems = findFakeElements(bulletList as never, (entry) => entry.tagName === 'li');
    const expectedSegments = canonicalText.split('•').map((segment) => segment.trim()).filter(Boolean);

    assert.equal(introduction.tagName, 'p');
    assert.equal(introduction.textContent, expectedSegments[0]);
    assert.equal(bulletList.tagName, 'ul');
    assert.deepEqual(bulletItems.map((entry) => entry.textContent), expectedSegments.slice(1));
    assert.equal(bulletFeature.text, canonicalText);
  } finally {
    restore();
  }
});

test('runtime Class Feature text without bullets keeps the plain description presentation', async () => {
  const managers = await createLoadedRuntimeManagers();
  const model = managers.characterSheetManager.getReadModel();
  const plainFeature = [...model.features.classFeatures, ...model.features.subclassFeatures]
    .find((feature) => !feature.text.includes('•'));
  assert.ok(plainFeature, 'Expected a runtime feature without bullet markers');
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const featureRow = findFakeElement(element, (entry) => (
      hasClass(entry, 'runtime-sheet-feature-row')
        && entry.textContent.includes(plainFeature.name)
    ));
    assert.notEqual(featureRow, null, 'Expected plain feature row to render');

    const featureBody = findRequiredElement(featureRow as never, 'runtime-sheet-feature-body');

    assert.equal(featureBody.tagName, 'span');
    assert.equal(featureBody.textContent, plainFeature.text);
    assert.equal(findFakeElement(featureBody as never, (entry) => entry.tagName === 'ul'), null);
  } finally {
    restore();
  }
});
