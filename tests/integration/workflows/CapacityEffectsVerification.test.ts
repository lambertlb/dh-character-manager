import {createFixtureManagers,acceptFixturePack} from '../../support/sourceCompiledPackFixture.ts';
import test from 'node:test';
import assert from 'node:assert/strict';

import { createSubsystemTrainingSourceId } from '../../../src/app/featureActionIdentity.ts';
import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import { createCharacterSheetMessage } from '../../../src/app/views/characterSheetView.ts';
import type { AppManagers, AppView } from '../../../src/app/types.ts';
import {
  FakeDomElement,
  findFakeElement,
  installFakeDocument,
} from '../../support/fakeDom.ts';
import {
  createRuntimePackFile,
  installWindow,
} from '../../support/sourceTestSupport.ts';

const RUNTIME_VIEW: AppView = {
  id: 'summary-sheet',
  label: 'Summary / Sheet',
  title: 'Summary / Sheet',
  description: 'Show the assembled character sheet and play-focused summary.',
};

async function createManagers(name: string, classId = 'guardian', subclassId = 'stalwart'): Promise<AppManagers> {
  const managers = (await createFixtureManagers());
  await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
  managers.settingsManager.createNewCharacter(name);
  managers.classManager.setPrimaryClass(classId);
  managers.classManager.setPrimarySubclass(subclassId);
  return managers;
}

function hasClass(element: FakeDomElement, className: string): boolean {
  return element.className.split(/\s+/u).includes(className);
}

function findRequiredElement(root: FakeDomElement, predicate: (entry: FakeDomElement) => boolean): FakeDomElement {
  const element = findFakeElement(root, predicate);
  assert.ok(element);
  return element;
}

function openEffectsTab(root: FakeDomElement): void {
  findRequiredElement(root, (entry) => (
    hasClass(entry, 'runtime-sheet-tab')
      && entry.attributes.get('role') === 'tab'
      && entry.textContent === 'Effects'
  )).dispatchEvent('click');
}

function effectField(root: FakeDomElement, rowId: string, field: string): FakeDomElement {
  return findRequiredElement(root, (entry) => entry.dataset.field === `effect:${rowId}:${field}`);
}

function effectsScrollContainer(root: FakeDomElement): FakeDomElement {
  const table = findRequiredElement(root, (entry) => hasClass(entry, 'runtime-effects-available-table'));
  assert.ok(table.parentElement);
  return table.parentElement;
}

function effectsActiveFilter(root: FakeDomElement): FakeDomElement {
  return findRequiredElement(root, (entry) => entry.dataset.field === 'effects-active-filter');
}

function sortEffects(root: FakeDomElement, key: string): void {
  findRequiredElement(root, (entry) => entry.attributes.get('aria-label') === `Sort by ${key}`).dispatchEvent('click');
}

test('Max Hope UI lifecycle changes only the effective capacity and preserves Effects table state', async () => {
  const { restore: restoreWindow } = installWindow();
  const { restore: restoreDocument } = installFakeDocument();
  try {
    const managers = await createManagers('Hope Capacity Verification');
    managers.classFeatureManager.updateProfileCounter('primary', 'hope', 4);
    const initialSheet = managers.characterSheetManager.getReadModel();
    const initialPlayState = managers.classFeatureManager.getPrimaryProfilePlayState();
    assert.equal(initialSheet.resources.hope.maximum, 6);
    assert.equal(initialSheet.resources.hope.current, 4);

    const root = createCharacterSheetMessage(RUNTIME_VIEW, managers) as unknown as FakeDomElement;
    openEffectsTab(root);
    const hopeRowId = `manual:${CharacterScalarDefinition.RESOURCE_MAX_HOPE.key}`;
    const armorRowId = `manual:${CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key}`;
    const targetRows = managers.effectsManager.getAvailableEffectsReadModel().rows;
    assert.equal(targetRows.some((row) => row.id === hopeRowId), true);
    assert.equal(targetRows.some((row) => row.id === armorRowId), true);

    const scroll = effectsScrollContainer(root);
    scroll.scrollTop = 83;
    effectField(root, armorRowId, 'operation').value = 'subtract';
    effectField(root, armorRowId, 'operation').dispatchEvent('change');
    findRequiredElement(root, (entry) => entry.attributes.get('aria-label') === 'Increase Max Armor Slots amount')
      .dispatchEvent('click');

    effectField(root, hopeRowId, 'operation').value = 'subtract';
    effectField(root, hopeRowId, 'operation').dispatchEvent('change');
    effectField(root, hopeRowId, 'duration').value = 'permanent';
    effectField(root, hopeRowId, 'duration').dispatchEvent('change');
    effectField(root, hopeRowId, 'active').checked = true;
    effectField(root, hopeRowId, 'active').dispatchEvent('change');

    let sheet = managers.characterSheetManager.getReadModel();
    assert.equal(sheet.resources.hope.maximum, 5);
    assert.equal(sheet.resources.hope.current, 4);
    assert.deepEqual(managers.classFeatureManager.getPrimaryProfilePlayState(), initialPlayState);
    assert.equal(effectsScrollContainer(root).scrollTop, 83);

    findRequiredElement(root, (entry) => entry.attributes.get('aria-label') === 'Increase Max Hope Slots amount')
      .dispatchEvent('click');
    findRequiredElement(root, (entry) => entry.attributes.get('aria-label') === 'Decrease Max Hope Slots amount')
      .dispatchEvent('click');
    sortEffects(root, 'Name');
    effectsActiveFilter(root).value = 'active';
    effectsActiveFilter(root).dispatchEvent('change');
    effectsActiveFilter(root).value = 'all';
    effectsActiveFilter(root).dispatchEvent('change');

    assert.equal(effectsScrollContainer(root).scrollTop, 83);
    assert.equal(effectField(root, hopeRowId, 'operation').value, 'subtract');
    assert.equal(effectField(root, hopeRowId, 'amount').value, '1');
    assert.equal(effectField(root, hopeRowId, 'duration').value, 'permanent');
    assert.equal(effectField(root, hopeRowId, 'active').checked, true);
    assert.equal(effectField(root, armorRowId, 'operation').value, 'subtract');
    assert.equal(effectField(root, armorRowId, 'amount').value, '2');

    effectField(root, hopeRowId, 'active').checked = false;
    effectField(root, hopeRowId, 'active').dispatchEvent('change');
    sheet = managers.characterSheetManager.getReadModel();
    assert.equal(sheet.resources.hope.maximum, 6);
    assert.equal(sheet.resources.hope.current, 4);
    assert.deepEqual(managers.classFeatureManager.getPrimaryProfilePlayState(), initialPlayState);
    assert.equal(effectsScrollContainer(root).scrollTop, 83);
  } finally {
    restoreDocument();
    restoreWindow();
  }
});

test('Max Armor add and subtract follow equipped armor bases and remain canonical without armor', async () => {
  const { restore: restoreWindow } = installWindow();
  const { restore: restoreDocument } = installFakeDocument();
  try {
    const managers = await createManagers('Armor Capacity Verification');
    managers.equipmentManager.addArmorToAvailable('chainmail-armor');
    managers.equipmentManager.addArmorToAvailable('gambeson-armor');
    managers.equipmentManager.setEquippedArmor('chainmail-armor');
    managers.equipmentManager.markEquippedArmorSlot();
    managers.equipmentManager.markEquippedArmorSlot();
    const chainmailBase = managers.characterSheetManager.getReadModel().resources.armorSlots.maximum;
    managers.equipmentManager.setEquippedArmor('gambeson-armor');
    const gambesonBase = managers.characterSheetManager.getReadModel().resources.armorSlots.maximum;
    managers.equipmentManager.setEquippedArmor('chainmail-armor');
    assert.equal(managers.equipmentManager.getEquippedArmorSlotReadModel()?.markedSlots, 2);

    const root = createCharacterSheetMessage(RUNTIME_VIEW, managers) as unknown as FakeDomElement;
    openEffectsTab(root);
    const rowId = `manual:${CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key}`;
    effectField(root, rowId, 'duration').value = 'permanent';
    effectField(root, rowId, 'duration').dispatchEvent('change');
    effectField(root, rowId, 'active').checked = true;
    effectField(root, rowId, 'active').dispatchEvent('change');
    assert.equal(managers.characterSheetManager.getReadModel().resources.armorSlots.maximum, chainmailBase + 1);
    assert.equal(managers.characterSheetManager.getReadModel().resources.armorSlots.marked, 2);

    effectField(root, rowId, 'operation').value = 'subtract';
    effectField(root, rowId, 'operation').dispatchEvent('change');
    assert.equal(managers.characterSheetManager.getReadModel().resources.armorSlots.maximum, chainmailBase - 1);
    assert.equal(managers.characterSheetManager.getReadModel().resources.armorSlots.marked, 2);

    managers.equipmentManager.setEquippedArmor('gambeson-armor');
    assert.equal(managers.characterSheetManager.getReadModel().resources.armorSlots.maximum, gambesonBase - 1);
    assert.equal(managers.equipmentManager.getEquippedArmorSlotReadModel()?.markedSlots, 0);
    managers.equipmentManager.unequipArmorInPlay();
    assert.equal(managers.characterSheetManager.getReadModel().resources.armorSlots.maximum, 0);
    assert.equal(managers.derivedDataManager.getContributionsBySource('manual', rowId).length, 1);
    assert.deepEqual(managers.derivedDataManager.getContributionsBySource('manual', rowId)[0], {
      id: rowId,
      sourceKind: 'manual',
      sourceId: rowId,
      profileId: 'primary',
      target: CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key,
      operation: 'subtract',
      amount: { kind: 'fixed', value: 1 },
      duration: 'permanent',
    });

    managers.equipmentManager.equipArmorInPlay('chainmail-armor');
    assert.equal(managers.characterSheetManager.getReadModel().resources.armorSlots.maximum, chainmailBase - 1);
    assert.equal(managers.equipmentManager.getEquippedArmorSlotReadModel()?.markedSlots, 2);
    effectField(root, rowId, 'active').checked = false;
    effectField(root, rowId, 'active').dispatchEvent('change');
    assert.equal(managers.characterSheetManager.getReadModel().resources.armorSlots.maximum, chainmailBase);
    assert.equal(managers.equipmentManager.getEquippedArmorSlotReadModel()?.markedSlots, 2);
  } finally {
    restoreDocument();
    restoreWindow();
  }
});

test('Light in the Dark applies and rolls back only its source-linked primary Hope capacity', async () => {
  const { restore } = installWindow();
  try {
    const managers = await createManagers('Light in the Dark Verification', 'ranger', 'beastbound');
    managers.equipmentManager.addArmorToAvailable('gambeson-armor');
    managers.equipmentManager.setEquippedArmor('gambeson-armor');
    managers.equipmentManager.markEquippedArmorSlot();
    managers.classFeatureManager.updateProfileCounter('primary', 'markedHitPoints', 2);
    managers.classFeatureManager.updateProfileCounter('primary', 'markedStress', 1);
    managers.classFeatureManager.updateProfileCounter('primary', 'hope', 4);
    const tiers = managers.packManager.getLevelingPackReadModel().tiers;
    managers.levelingManager.setLevel(2, tiers);
    const training = managers.levelingManager.getProfileTrainingSummary('ranger-companion');
    const light = training.options.find((option) => option.name === 'Light in the Dark');
    assert.ok(light);
    const box = light.boxes[0];
    assert.ok(box);
    const lightSelectionSourceId = createSubsystemTrainingSourceId({
      profileId: training.sectionId ?? '', moduleId: training.sectionId ?? '',
      optionId: light.id, boxId: box.id,
    });

    const scalarKeys = [
      CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key,
      CharacterScalarDefinition.RESOURCE_MAX_STRESS.key,
      CharacterScalarDefinition.COMBAT_ARMOR_SCORE.key,
    ] as const;
    const unrelatedBefore = scalarKeys.map((key) => managers.derivedDataManager.getDerivedScalarValue(key));
    const playStateBefore = managers.classFeatureManager.getPrimaryProfilePlayState();
    const equipmentBefore = managers.equipmentManager.getEquipmentState();
    const baseHope = managers.characterSheetManager.getReadModel().resources.hope.maximum;

    managers.levelingManager.setCompanionTrainingBoxSelected(light.id, box.id, true);

    assert.deepEqual(
      managers.characterManager.getAdvancementState().companionTraining.selections,
      [{ moduleId: 'ranger-companion', optionId: light.id, boxId: box.id }],
    );
    const enhancementState = managers.enhancementManager.getSnapshot();
    assert.equal(
      enhancementState.contributions.some((entry) => (
        entry.profileId === 'primary'
          && entry.target === CharacterScalarDefinition.RESOURCE_MAX_HOPE.key
      )),
      true,
      JSON.stringify({
        contributions: enhancementState.contributions,
        profiles: managers.characterManager.getPlayState().profiles,
      }),
    );
    assert.equal(managers.characterSheetManager.getReadModel().resources.hope.maximum, baseHope + 1);
    assert.deepEqual(managers.classFeatureManager.getPrimaryProfilePlayState(), playStateBefore);
    assert.deepEqual(managers.equipmentManager.getEquipmentState(), equipmentBefore);
    assert.deepEqual(
      scalarKeys.map((key) => managers.derivedDataManager.getDerivedScalarValue(key)),
      unrelatedBefore,
    );
    assert.deepEqual(
      managers.enhancementManager.getContributionsBySource(
        'companion-training',
        lightSelectionSourceId,
      ).map((entry) => ({
        sourceKind: entry.sourceKind,
        sourceId: entry.sourceId,
        profileId: entry.profileId,
        target: entry.target,
        operation: entry.operation,
        amount: entry.amount,
        duration: entry.duration,
      })),
      [{
        sourceKind: 'companion-training',
        sourceId: lightSelectionSourceId,
        profileId: 'primary',
        target: CharacterScalarDefinition.RESOURCE_MAX_HOPE.key,
        operation: 'add',
        amount: { kind: 'fixed', value: 1 },
        duration: 'permanent',
      }],
    );

    managers.effectsManager.applyManualEffect({
      target: CharacterScalarDefinition.COMBAT_EVASION.key,
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
      duration: 'until_short_rest',
    });
    managers.restManager.completeRest({ restKind: 'short' });
    assert.deepEqual(
      managers.enhancementManager.getContributionsBySource(
        'manual',
        `manual:${CharacterScalarDefinition.COMBAT_EVASION.key}`,
      ),
      [],
    );
    assert.equal(managers.characterSheetManager.getReadModel().resources.hope.maximum, baseHope + 1);
    assert.deepEqual(managers.classFeatureManager.getPrimaryProfilePlayState(), playStateBefore);
    assert.deepEqual(managers.equipmentManager.getEquipmentState(), equipmentBefore);

    managers.levelingManager.setCompanionTrainingBoxSelected(light.id, box.id, false);
    assert.equal(managers.characterSheetManager.getReadModel().resources.hope.maximum, baseHope);
    assert.deepEqual(
      managers.enhancementManager.getContributionsBySource('companion-training', lightSelectionSourceId),
      [],
    );
    assert.deepEqual(managers.classFeatureManager.getPrimaryProfilePlayState(), playStateBefore);
    assert.deepEqual(managers.equipmentManager.getEquipmentState(), equipmentBefore);
  } finally {
    restore();
  }
});
