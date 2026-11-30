import {beforeEach,afterEach} from 'node:test';
import {installWindow as installFixtureWindow} from '../../support/sourceTestSupport.ts';
let restoreFixtureWindow:()=>void;beforeEach(()=>{restoreFixtureWindow=installFixtureWindow().restore;});afterEach(()=>restoreFixtureWindow());
import {createFixtureManagers,acceptFixturePack} from '../../support/sourceCompiledPackFixture.ts';
import test from 'node:test';
import assert from 'node:assert/strict';

import { createAppShell } from '../../../src/app/createAppShell.ts';
import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import { createCharacterSheetMessage } from '../../../src/app/views/characterSheetView.ts';
import { createSettingsMessage } from '../../../src/app/views/settingsView.ts';
import type {
  AlternateFormOptionReadModel,
  AlternateFormTemplateCloneInput,
  AppManagers,
  AppView,
  CharacterAlternateFormFeatureSelection,
} from '../../../src/app/types.ts';
import {
  FakeDomElement,
  findFakeElement,
  findFakeElements,
  installFakeDocument,
} from '../../support/fakeDom.ts';
import {
  cloneRuntimePack,
  createCharacterFile,
  createPackFile,
  createRuntimePackFile,
  installWindow,
} from '../../support/sourceTestSupport.ts';

const RUNTIME_VIEW: AppView = {
  id: 'summary-sheet',
  label: 'Summary / Sheet',
  title: 'Summary / Sheet',
  description: 'Show the assembled character sheet and play-focused summary.',
};

const SETTINGS_VIEW: AppView = {
  id: 'settings',
  label: 'Settings',
  title: 'Settings',
  description: 'Manage local pack and character files.',
};

function createArmorSlotIntegrationPackFile(): File {
  const pack = cloneRuntimePack();
  const items = Array.isArray(pack.items) ? pack.items : [];
  pack.items = [
    ...items,
    {
      id: 'fixed-armor-repair-kit',
      name: 'Fixed Armor Repair Kit',
      itemType: 'consumable',
      text: 'Clear 2 Armor Slots.',
      enhancements: [{
        id: 'fixed-armor-repair-kit-effect',
        name: 'Repair',
        sourceText: 'Clear 2 Armor Slots.',
        effects: [{
          type: 'resource_change',
          target: 'resource.current_armor_slots',
          operation: 'subtract',
          amount: { kind: 'fixed', value: 2 },
        }],
      }],
    },
    {
      id: 'dice-armor-repair-kit',
      name: 'Dice Armor Repair Kit',
      itemType: 'consumable',
      text: 'Clear 1d4 Armor Slots.',
      enhancements: [{
        id: 'dice-armor-repair-kit-effect',
        name: 'Repair',
        sourceText: 'Clear 1d4 Armor Slots.',
        effects: [{
          type: 'resource_change',
          target: 'resource.current_armor_slots',
          operation: 'subtract',
          amount: { kind: 'dice', count: 1, dieSize: 4 },
        }],
      }],
    },
  ];
  return createPackFile(JSON.stringify(pack));
}

function createSecondaryReplacementPackFile(): File {
  const pack = cloneRuntimePack() as Record<string, unknown>;
  const cards = Array.isArray(pack.cards) ? pack.cards : [];
  const foundation = cards.find((entry) => (
    typeof entry === 'object'
    && entry !== null
    && 'id' in entry
    && entry.id === 'subclass-warden-of-the-elements-foundation-elemental-incarnation'
  ));
  assert.ok(foundation && typeof foundation === 'object');
  Object.assign(foundation, {
    buildChoices: [{
      id: 'attunement',
      label: 'Choose an attunement',
      kind: 'single_select',
      sourceText: 'Choose an attunement.',
      required: true,
      options: [
        { id: 'grove', label: 'Grove', value: 'grove' },
        { id: 'storm', label: 'Storm', value: 'storm' },
      ],
    }],
  });
  const runtimeActions = 'runtimeActions' in foundation && Array.isArray(foundation.runtimeActions)
    ? foundation.runtimeActions
    : [];
  const runtimeAction = runtimeActions[0];
  assert.ok(runtimeAction && typeof runtimeAction === 'object');
  Object.assign(runtimeAction, {
    usageLimit: { count: 1 },
    recharge: { kind: 'long_rest' },
  });
  return createPackFile(JSON.stringify(pack));
}

const RELEASE_BEASTFORM_OPTIONS = [
  ['beastform-options:agile-scout', 'fixed', 1],
  ['beastform-options:household-friend', 'fixed', 1],
  ['beastform-options:nimble-grazer', 'fixed', 1],
  ['beastform-options:pack-predator', 'fixed', 1],
  ['beastform-options:aquatic-scout', 'fixed', 1],
  ['beastform-options:stalking-arachnid', 'fixed', 1],
  ['beastform-options:armored-sentry', 'fixed', 2],
  ['beastform-options:powerful-beast', 'fixed', 2],
  ['beastform-options:mighty-strider', 'fixed', 2],
  ['beastform-options:striking-serpent', 'fixed', 2],
  ['beastform-options:pouncing-predator', 'fixed', 2],
  ['beastform-options:winged-beast', 'fixed', 2],
  ['beastform-options:great-predator', 'fixed', 3],
  ['beastform-options:mighty-lizard', 'fixed', 3],
  ['beastform-options:great-winged-beast', 'fixed', 3],
  ['beastform-options:aquatic-predator', 'fixed', 3],
  ['beastform-options:legendary-beast', 'evolved', 3],
  ['beastform-options:legendary-hybrid', 'hybrid', 3],
  ['beastform-options:massive-behemoth', 'fixed', 4],
  ['beastform-options:terrible-lizard', 'fixed', 4],
  ['beastform-options:mythic-aerial-hunter', 'fixed', 4],
  ['beastform-options:epic-aquatic-beast', 'fixed', 4],
  ['beastform-options:mythic-beast', 'evolved', 4],
  ['beastform-options:mythic-hybrid', 'hybrid', 4],
] as const;

function findComponentSelection(
  option: AlternateFormOptionReadModel,
): NonNullable<AlternateFormOptionReadModel['composition']>['componentOptions'] {
  const composition = option.composition;
  assert.ok(composition);
  const candidates = composition.componentOptions.filter((entry) => entry.available);
  const chooseCount = composition.componentOptionCount;
  let selected: typeof candidates = [];

  const visit = (start: number, entries: typeof candidates): boolean => {
    if (entries.length === chooseCount) {
      const advantages = new Set(entries.flatMap((entry) => entry.advantages.map((choice) => choice.value)));
      const featureCount = entries.reduce((total, entry) => total + entry.features.length, 0);
      if (advantages.size >= composition.advantageCount && featureCount >= composition.featureCount) {
        selected = entries;
        return true;
      }
      return false;
    }
    for (let index = start; index < candidates.length; index += 1) {
      if (visit(index + 1, [...entries, candidates[index]!])) return true;
    }
    return false;
  };

  assert.equal(visit(0, []), true, `${option.name} must have a satisfiable release composition`);
  return selected;
}

function buildReleaseCompositionInput(option: AlternateFormOptionReadModel): AlternateFormTemplateCloneInput {
  const composition = option.composition;
  if (!composition) return { templateId: option.id };

  const components = findComponentSelection(option);
  if (composition.advantageCount === 0 && composition.featureCount === 0) {
    return { templateId: option.id, componentTemplateIds: components.map((entry) => entry.id) };
  }

  const advantageIds = Array.from(new Set(
    components.flatMap((entry) => entry.advantages.map((choice) => choice.value)),
  )).slice(0, composition.advantageCount);
  const allFeatures = components.flatMap((entry) => entry.features);
  const repeatedFeatureIds = new Set(allFeatures.flatMap((entry, index) => (
    allFeatures.some((candidate, candidateIndex) => (
      candidateIndex !== index && candidate.featureId === entry.featureId
    )) ? [entry.featureId] : []
  )));
  const orderedFeatures = [
    ...allFeatures.filter((entry) => repeatedFeatureIds.has(entry.featureId)),
    ...allFeatures.filter((entry) => !repeatedFeatureIds.has(entry.featureId)),
  ];
  const featureSelections: CharacterAlternateFormFeatureSelection[] = orderedFeatures
    .slice(0, composition.featureCount)
    .map((entry) => ({
      componentTemplateId: entry.componentTemplateId,
      featureId: entry.featureId,
    }));

  return {
    templateId: option.id,
    componentTemplateIds: components.map((entry) => entry.id),
    advantageIds,
    featureSelections,
  };
}

function transformReleaseForm(
  managers: AppManagers,
  option: AlternateFormOptionReadModel,
  input = buildReleaseCompositionInput(option),
) {
  const form = managers.classFeatureManager.cloneAlternateFormTemplate('beastform-options', input);
  assert.ok(form, `${option.name} must clone through the runtime-module owner`);
  return managers.classFeatureManager.saveAndTransformAlternateForm({
    moduleId: 'beastform-options',
    form,
    activationModeId: 'standard',
  });
}

test('pack, character, class, traits, and derived owners compose a playable base profile', async () => {
  const { restore } = installWindow();

  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    managers.settingsManager.createNewCharacter('Current Workflow');
    managers.classManager.setPrimaryClass('bard');
    managers.classManager.setPrimarySubclass('troubadour');

    const suggestions = managers.traitsManager.applyClassSuggestions();
    const presence = managers.derivedDataManager.getScalarBreakdown(
      CharacterScalarDefinition.TRAIT_PRESENCE.key,
    );
    const sheet = managers.characterSheetManager.getReadModel();

    assert.equal(suggestions.presence, 2);
    assert.equal(presence.baseValue, 2);
    assert.equal(presence.effectiveValue, 2);
    assert.equal(sheet.identity.className, 'Bard');
    assert.equal(sheet.identity.subclassName, 'Troubadour');
  } finally {
    restore();
  }
});

test('release Beastform Save & Transform materializes through the real enhancement owner', async () => {
  const managers = (await createFixtureManagers());
  await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
  managers.settingsManager.createNewCharacter('Beastform Workflow');
  managers.classManager.setPrimaryClass('druid');
  const workflow = managers.classFeatureManager.getAlternateFormReadModels()[0];
  assert.ok(workflow);
  const templateId = workflow.options.find((option) => option.kind === 'fixed' && option.available)?.id;
  assert.ok(templateId);
  const form = managers.classFeatureManager.cloneAlternateFormTemplate(workflow.moduleId, {
    templateId,
  });
  assert.ok(form);

  const transformed = managers.classFeatureManager.saveAndTransformAlternateForm({
    moduleId: workflow.moduleId,
    form,
    activationModeId: 'standard',
  });

  assert.ok(transformed.active);
  assert.equal(
    managers.classFeatureManager.getAlternateForms(workflow.moduleId).forms
      .find((entry) => entry.id === transformed.active?.formId)?.templateId,
    templateId,
  );
  assert.equal(
    managers.derivedDataManager.getDerivedScalarValue(
      CharacterScalarDefinition.TRAIT_AGILITY.key,
      'primary',
    ),
    1,
  );

  managers.restManager.completeRest({ restKind: 'short' });
  assert.ok(managers.classFeatureManager.getAlternateFormReadModels()[0]?.active);
  managers.restManager.completeRest({ restKind: 'long' });
  assert.ok(managers.classFeatureManager.getAlternateFormReadModels()[0]?.active);
});

test('new Druid Beastform export/import restores the active primary form and exact End cleanup', async () => {
  const managers = (await createFixtureManagers());
  await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
  managers.settingsManager.createNewCharacter('Persistent Beastform');
  managers.classManager.setPrimaryClass('druid');
  const normalEvasion = managers.characterSheetManager.getPrimaryReadModel().defenses.evasion.value;
  const workflow = managers.classFeatureManager.getAlternateFormReadModels()[0];
  const option = workflow?.options.find((entry) => entry.kind === 'fixed' && entry.available);
  assert.ok(workflow);
  assert.ok(option);
  const transformed = transformReleaseForm(managers, option);
  const activeEvasion = managers.characterSheetManager.getReadModel().defenses.evasion.value;
  assert.ok(transformed.active);
  assert.ok(activeEvasion > normalEvasion);
  assert.deepEqual(
    managers.characterManager.getPlayState().profiles.map((profile) => profile.id),
    ['primary'],
    'Beastform remains a mode of the primary profile',
  );
  assert.equal(
    managers.derivedDataManager.getContributionsBySource('runtime-mode', 'alternateForm')
      .every((entry) => entry.profileId === 'primary'),
    true,
  );

  const exported = managers.settingsManager.exportCurrentCharacter();
  const imported = (await createFixtureManagers());
  await acceptFixturePack(imported.packManager, JSON.parse(await (createRuntimePackFile()).text()));
  await imported.settingsManager.importCharacterFromFile(createCharacterFile(exported.content));

  const restoredWorkflow = imported.classFeatureManager.getAlternateFormReadModels()[0];
  assert.ok(restoredWorkflow);
  assert.equal(restoredWorkflow.active?.formId, transformed.active.formId);
  assert.equal(imported.characterSheetManager.getReadModel().defenses.evasion.value, activeEvasion);
  assert.deepEqual(
    imported.characterManager.getPlayState().profiles.map((profile) => profile.id),
    ['primary'],
  );
  assert.equal(
    imported.derivedDataManager.getContributionsBySource('runtime-mode', 'alternateForm')
      .every((entry) => entry.profileId === 'primary'),
    true,
  );

  imported.classFeatureManager.endAlternateForm(restoredWorkflow.moduleId);
  assert.equal(imported.classFeatureManager.getAlternateFormReadModels()[0]?.active, null);
  assert.equal(imported.characterSheetManager.getReadModel().defenses.evasion.value, normalEvasion);
  assert.deepEqual(imported.derivedDataManager.getContributionsBySource('runtime-mode', 'alternateForm'), []);
});

test('all 24 release Beastforms obey tier gating and complete their owner-backed workflows', async () => {
  const managers = (await createFixtureManagers());
  await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
  managers.settingsManager.createNewCharacter('Release Beastform Catalog');
  managers.classManager.setPrimaryClass('druid');
  const tiers = managers.packManager.getLevelingPackReadModel().tiers;

  for (const [level, expectedTier] of [[1, 1], [2, 2], [5, 3], [8, 4]] as const) {
    managers.levelingManager.setLevel(level, tiers);
    const workflow = managers.classFeatureManager.getAlternateFormReadModels()[0];
    assert.ok(workflow);
    assert.deepEqual(
      workflow.options.map((entry) => [entry.id, entry.kind, entry.tier]),
      RELEASE_BEASTFORM_OPTIONS,
    );
    for (const option of workflow.options) {
      assert.equal(option.available, option.tier <= expectedTier, `${option.name} availability at level ${level}`);
    }
  }

  managers.levelingManager.setLevel(10, tiers);
  const workflow = managers.classFeatureManager.getAlternateFormReadModels()[0];
  assert.ok(workflow);
  let sourceQualifiedDuplicateCovered = false;
  for (const option of workflow.options) {
    managers.classFeatureManager.updateProfileCounter('primary', 'markedStress', 0);
    const input = buildReleaseCompositionInput(option);
    if (option.composition) {
      const configuration = managers.classFeatureManager.getAlternateFormConfigurationReadModel(
        workflow.moduleId,
        input,
      );
      assert.equal(configuration?.canApply, true, `${option.name} configuration must be complete`);
      const advantageGroup = configuration?.groups.find((entry) => entry.kind === 'advantage');
      if (advantageGroup) {
        assert.equal(
          new Set(advantageGroup.choices.map((entry) => entry.value)).size,
          advantageGroup.choices.length,
          `${option.name} advantages must be a distinct union`,
        );
      }
      const featureSelections = input.featureSelections ?? [];
      const duplicateLocalIds = featureSelections.filter((entry, index) => (
        featureSelections.some((candidate, candidateIndex) => (
          candidateIndex !== index && candidate.featureId === entry.featureId
        ))
      ));
      sourceQualifiedDuplicateCovered ||= duplicateLocalIds.length > 0;
      for (const selection of duplicateLocalIds) {
        assert.equal(
          configuration?.groups.find((entry) => entry.kind === 'feature')?.choices.some((entry) => (
            entry.featureSelection?.componentTemplateId === selection.componentTemplateId
            && entry.featureSelection.featureId === selection.featureId
          )),
          true,
          `${option.name} must preserve source-qualified duplicate feature ${selection.featureId}`,
        );
      }
    }

    const transformed = transformReleaseForm(managers, option, input);
    assert.equal(transformed.active?.detail?.title, option.name, option.name);
    const sourceBatch = managers.derivedDataManager.getContributionsBySource(
      'runtime-mode',
      'alternateForm',
    );
    assert.ok(sourceBatch.length > 0, `${option.name} must materialize its scalar source batch`);
    assert.equal(
      sourceBatch.every((entry) => entry.profileId === 'primary'),
      true,
      `${option.name} must target the acting character`,
    );
    managers.classFeatureManager.endAlternateForm(workflow.moduleId);
    assert.deepEqual(
      managers.derivedDataManager.getContributionsBySource('runtime-mode', 'alternateForm'),
      [],
      `${option.name} End must remove its exact source batch`,
    );
  }
  assert.equal(sourceQualifiedDuplicateCovered, true);
});

test('release Beastform derives exact traits, defenses, armor, Proficiency, and Evolved attack values', async () => {
  const managers = (await createFixtureManagers());
  await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
  managers.settingsManager.createNewCharacter('Beastform Exact Values');
  managers.classManager.setPrimaryClass('druid');
  managers.levelingManager.setLevel(8, managers.packManager.getLevelingPackReadModel().tiers);
  managers.traitsManager.setBaseTrait('agility', -1);
  managers.traitsManager.setBaseTrait('strength', 0);
  managers.traitsManager.setBaseTrait('finesse', 2);
  managers.effectsManager.applyManualEffect({
    target: CharacterScalarDefinition.TRAIT_KNOWLEDGE.key,
    operation: 'add',
    amount: { kind: 'fixed', value: 1 },
    duration: 'permanent',
  });
  managers.equipmentManager.addArmorToAvailable('gambeson-armor');
  managers.equipmentManager.setEquippedArmor('gambeson-armor');
  managers.equipmentManager.markEquippedArmorSlot();
  managers.equipmentManager.markEquippedArmorSlot();

  const workflow = managers.classFeatureManager.getAlternateFormReadModels()[0];
  assert.ok(workflow);
  const option = (id: string) => {
    const result = managers.classFeatureManager.getAlternateFormReadModels()[0]?.options
      .find((entry) => entry.id === id);
    assert.ok(result, id);
    return result;
  };
  const normal = managers.characterSheetManager.getPrimaryReadModel();
  const normalTrait = (id: string) => normal.traits.find((entry) => entry.id === id)?.effectiveValue;

  transformReleaseForm(managers, option('beastform-options:agile-scout'));
  let active = managers.characterSheetManager.getReadModel();
  assert.equal(active.traits.find((entry) => entry.id === 'agility')?.effectiveValue, 0);
  assert.equal(active.traits.find((entry) => entry.id === 'strength')?.effectiveValue, 0);
  assert.equal(active.traits.find((entry) => entry.id === 'finesse')?.effectiveValue, 2);
  assert.equal(active.traits.find((entry) => entry.id === 'knowledge')?.effectiveValue, normalTrait('knowledge'));
  assert.equal(active.defenses.evasion.value, normal.defenses.evasion.value + 2);
  assert.equal(active.defenses.majorDamageThreshold.value, normal.defenses.majorDamageThreshold.value);
  assert.equal(active.defenses.severeDamageThreshold.value, normal.defenses.severeDamageThreshold.value);
  assert.equal(active.proficiency.value, normal.proficiency.value);
  assert.equal(active.resources.armorSlots.marked, 2);
  assert.equal(active.resources.armorSlots.maximum, normal.resources.armorSlots.maximum);
  assert.equal(active.defenses.armorScore.value, normal.defenses.armorScore.value);
  assert.equal(active.equipment.activeArmor, null);
  assert.equal(active.equipment.activeWeapons.length, 1);
  assert.equal(active.equipment.activeWeapons[0]?.damageDisplay, `${normal.proficiency.value}d4 physical`);
  managers.classFeatureManager.endAlternateForm(workflow.moduleId);

  transformReleaseForm(managers, option('beastform-options:powerful-beast'));
  active = managers.characterSheetManager.getReadModel();
  assert.equal(active.defenses.majorDamageThreshold.value, normal.defenses.majorDamageThreshold.value + 2);
  assert.equal(active.defenses.severeDamageThreshold.value, normal.defenses.severeDamageThreshold.value + 2);
  managers.classFeatureManager.endAlternateForm(workflow.moduleId);

  transformReleaseForm(managers, option('beastform-options:winged-beast'));
  active = managers.characterSheetManager.getReadModel();
  assert.equal(active.defenses.majorDamageThreshold.value, normal.defenses.majorDamageThreshold.value - 2);
  assert.equal(active.defenses.severeDamageThreshold.value, normal.defenses.severeDamageThreshold.value - 2);
  managers.classFeatureManager.endAlternateForm(workflow.moduleId);

  const evolved = option('beastform-options:mythic-beast');
  transformReleaseForm(managers, evolved, {
    templateId: evolved.id,
    componentTemplateIds: ['beastform-options:powerful-beast'],
  });
  active = managers.characterSheetManager.getReadModel();
  assert.equal(active.traits.find((entry) => entry.id === 'strength')?.effectiveValue, 5);
  assert.equal(active.defenses.evasion.value, normal.defenses.evasion.value + 4);
  assert.equal(active.equipment.activeWeapons[0]?.damageDisplay, `${normal.proficiency.value}d12+13 physical`);
  assert.equal(active.proficiency.value, normal.proficiency.value);
  assert.equal(active.resources.armorSlots.marked, 2);
  managers.classFeatureManager.endAlternateForm(workflow.moduleId);
  assert.equal(managers.characterSheetManager.getReadModel().traits.find(
    (entry) => entry.id === 'knowledge',
  )?.effectiveValue, normalTrait('knowledge'));
});

test('release Hybrid feature mechanics reach the ledger, derived values, Active Effects, and exact End cleanup', async () => {
  const managers = (await createFixtureManagers());
  await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
  managers.settingsManager.createNewCharacter('E2 Hybrid');
  managers.classManager.setPrimaryClass('druid');
  managers.characterManager.replaceAdvancementState({
    ...managers.characterManager.getAdvancementState(),
    level: 8,
  });

  const release = cloneRuntimePack();
  const section = (release.externalRulesSections as Array<Record<string, unknown>>)
    .find((entry) => entry.id === 'beastform-options')!;
  const options = section.options as Array<Record<string, unknown>>;
  const componentIds = [
    'beastform-options:powerful-beast',
    'beastform-options:great-predator',
    'beastform-options:great-winged-beast',
  ];
  const components = componentIds.map((id) => options.find((entry) => entry.id === id)!);
  const advantageIds = Array.from(new Set(components.flatMap((entry) => entry.advantages as string[]))).slice(0, 5);
  const form = managers.classFeatureManager.cloneAlternateFormTemplate('beastform-options', {
    templateId: 'beastform-options:mythic-hybrid',
    componentTemplateIds: componentIds,
    advantageIds,
    featureSelections: [
      { componentTemplateId: componentIds[0]!, featureId: 'rampage' },
      { componentTemplateId: componentIds[0]!, featureId: 'thick-hide' },
      { componentTemplateId: componentIds[2]!, featureId: 'bird-s-eye-view' },
    ],
  });
  assert.ok(form);
  const baseMajor = managers.derivedDataManager.getDerivedScalarValue(
    CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key,
  );
  managers.classFeatureManager.saveAndTransformAlternateForm({
    moduleId: 'beastform-options', form, activationModeId: 'standard',
  });

  const featureRows = managers.derivedDataManager.getContributionsBySource('runtime-mode', 'alternateForm')
    .filter((entry) => 'target' in entry && entry.featureId === 'thick-hide');
  assert.equal(featureRows.length, 2);
  assert.equal(featureRows.every((entry) => entry.optionId === componentIds[0]), true);
  assert.equal(managers.derivedDataManager.getDerivedScalarValue(
    CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key,
  ), baseMajor + 2);
  assert.deepEqual(
    managers.effectsManager.getActiveEffectsSummaryReadModel().rows
      .filter((entry) => featureRows.some((feature) => feature.id === entry.id))
      .map((entry) => [entry.name, entry.source]),
    [
      ['Thick Hide', 'Powerful Beast — Thick Hide'],
      ['Thick Hide', 'Powerful Beast — Thick Hide'],
    ],
  );

  managers.classFeatureManager.endAlternateForm('beastform-options');
  assert.equal(managers.derivedDataManager.getContributionsBySource('runtime-mode', 'alternateForm').length, 0);
  assert.equal(managers.derivedDataManager.getDerivedScalarValue(
    CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key,
  ), baseMajor);
});

test('release Beastform notes do not repeat the owning class feature', async () => {
  const { restore } = installFakeDocument();

  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    managers.settingsManager.createNewCharacter('Distinct Beastform Notes');
    managers.classManager.setPrimaryClass('druid');
    const workflow = managers.classFeatureManager.getAlternateFormReadModels()[0];
    assert.ok(workflow);
    const templateId = workflow.options.find((option) => option.kind === 'fixed' && option.available)?.id;
    assert.ok(templateId);
    const form = managers.classFeatureManager.cloneAlternateFormTemplate(workflow.moduleId, { templateId });
    assert.ok(form);
    managers.classFeatureManager.saveAndTransformAlternateForm({
      moduleId: workflow.moduleId,
      form,
      activationModeId: 'standard',
    });

    const model = managers.characterSheetManager.getActiveAlternateFormReadModel();
    assert.ok(model);
    assert.deepEqual(model.alternateForm?.notes, []);

    const sheet = createCharacterSheetMessage(RUNTIME_VIEW, managers) as unknown as FakeDomElement;
    assert.ok(findFakeElement(sheet, (entry) => entry.dataset.featureId === 'druid-beastform'));
    assert.equal(
      findFakeElements(sheet, (entry) => entry.className === 'runtime-alternate-form-reminders').length,
      0,
    );
  } finally {
    restore();
  }
});

test('release Beast Form action renders in its owning feature row for primary and enabled-secondary Druid', async () => {
  const { restore } = installFakeDocument();

  try {
    const primary = (await createFixtureManagers());
    await acceptFixturePack(primary.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    primary.settingsManager.createNewCharacter('Primary Druid');
    primary.classManager.setPrimaryClass('druid');

    const primarySheet = createCharacterSheetMessage(RUNTIME_VIEW, primary) as unknown as FakeDomElement;
    assert.equal(
      primary.classFeatureManager.getAlternateFormReadModels()[0]?.activationModes
        .some((entry) => entry.id === 'evolution'),
      true,
    );
    const primaryFeature = findFakeElement(
      primarySheet,
      (entry) => entry.dataset.featureId === 'druid-beastform',
    );
    assert.ok(primaryFeature);
    assert.ok(findFakeElement(primaryFeature, (entry) => (
      entry.className === 'runtime-feature-action-button'
      && entry.textContent === 'Beast Form'
    )));

    const secondary = (await createFixtureManagers());
    await acceptFixturePack(secondary.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    secondary.settingsManager.createNewCharacter('Secondary Druid');
    secondary.classManager.setPrimaryClass('bard');
    const tiers = secondary.packManager.getLevelingPackReadModel().tiers;
    const tierThree = tiers.find((tier) => tier.tier === 3);
    const multiclass = tierThree?.options.find((option) => option.kind === 'multiclass');
    assert.ok(tierThree);
    assert.ok(multiclass);
    secondary.levelingManager.setLevel(5, tiers);
    secondary.levelingManager.setOptionBoxSelected(
      tiers,
      tierThree,
      multiclass,
      'tier-3:multiclass:1',
      true,
    );
    secondary.classManager.setSecondaryClass('druid');

    const secondarySheet = createCharacterSheetMessage(RUNTIME_VIEW, secondary) as unknown as FakeDomElement;
    const secondaryWorkflow = secondary.classFeatureManager.getAlternateFormReadModels()[0];
    assert.ok(secondaryWorkflow);
    assert.deepEqual(secondaryWorkflow.activationModes.map((entry) => entry.id), ['standard']);
    const secondaryFeature = findFakeElement(
      secondarySheet,
      (entry) => entry.dataset.featureId === 'druid-beastform',
    );
    assert.ok(secondaryFeature);
    assert.ok(findFakeElement(secondaryFeature, (entry) => (
      entry.className === 'runtime-feature-action-button'
      && entry.textContent === 'Beast Form'
    )));

    const secondaryOption = secondaryWorkflow.options.find((entry) => entry.kind === 'fixed' && entry.available);
    assert.ok(secondaryOption);
    transformReleaseForm(secondary, secondaryOption);
    assert.equal(
      secondary.derivedDataManager.getContributionsBySource('runtime-mode', 'alternateForm')
        .every((entry) => entry.profileId === 'primary'),
      true,
    );
  } finally {
    restore();
  }
});

test('active primary Beastform and secondary Beastbound Companion coexist through app-shell resolution, persistence, and PDF', async () => {
  const { restore, body } = installFakeDocument();
  const previousWindow = Reflect.get(globalThis, 'window');
  const previousPrint = Reflect.get(globalThis, 'print');
  const previousHtmlInputElement = Reflect.get(globalThis, 'HTMLInputElement');
  let printCalls = 0;
  Reflect.set(globalThis, 'window', {
    localStorage:(previousWindow as {localStorage:Storage}).localStorage,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    setTimeout: () => 1,
    clearTimeout: () => undefined,
  });
  Reflect.set(globalThis, 'print', () => { printCalls += 1; });
  Reflect.set(globalThis, 'HTMLInputElement', FakeDomElement);

  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    managers.settingsManager.createNewCharacter('Coexisting Forms');
    managers.classManager.setPrimaryClass('druid');
    managers.classManager.setPrimarySubclass('warden-of-renewal');
    managers.heritageManager.setPrimaryAncestry('giant');
    managers.heritageManager.setCommunity('highborne');
    managers.traitsManager.applyClassSuggestions();
    managers.equipmentManager.addArmorToAvailable('gambeson-armor');
    managers.equipmentManager.setEquippedArmor('gambeson-armor');
    managers.equipmentManager.addItemToAvailable('minor-health-potion', 2);
    managers.notesManager.setDescription('primary', 'Primary history must survive multiclass construction.');
    managers.effectsManager.applyManualEffect({
      target: CharacterScalarDefinition.TRAIT_KNOWLEDGE.key,
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
      duration: 'until_removed',
    });

    const tiers = managers.packManager.getLevelingPackReadModel().tiers;
    managers.levelingManager.setLevel(5, tiers);
    const beastform = managers.classFeatureManager.getAlternateFormReadModels()[0];
    const beastformOption = beastform?.options.find((entry) => entry.kind === 'fixed' && entry.available);
    assert.ok(beastform);
    assert.ok(beastformOption);
    transformReleaseForm(managers, beastformOption);
    const tierThree = tiers.find((tier) => tier.tier === 3);
    const multiclass = tierThree?.options.find((option) => option.kind === 'multiclass');
    assert.ok(tierThree);
    assert.ok(multiclass);
    managers.levelingManager.setOptionBoxSelected(
      tiers,
      tierThree,
      multiclass,
      'tier-3:multiclass:1',
      true,
    );

    const before = managers.characterManager.getSnapshot().document;
    const primaryProfileBefore = structuredClone(before.runtime.profiles.find((profile) => profile.id === 'primary'));
    const beastformContributionsBefore = managers.derivedDataManager
      .getContributionsBySource('runtime-mode', 'alternateForm');
    const root = document.createElement('div') as unknown as FakeDomElement;
    createAppShell(root as unknown as HTMLElement, { managers });

    managers.classManager.setSecondaryClass('ranger');
    managers.classManager.setSecondarySubclass('beastbound');
    assert.equal(findFakeElement(root, element => element.dataset.viewId === 'class-features')?.textContent, 'Companion');

    const afterResolution = managers.characterManager.getSnapshot().document;
    assert.deepEqual(afterResolution.build.classState.primary, before.build.classState.primary);
    assert.deepEqual(afterResolution.build.heritage, before.build.heritage);
    assert.deepEqual(afterResolution.build.equipment, before.build.equipment);
    assert.equal(before.build.cards.owned.every((cardId) => afterResolution.build.cards.owned.includes(cardId)), true);
    assert.equal(before.build.cards.ownedCardRecords?.every((record) => (
      afterResolution.build.cards.ownedCardRecords?.some((candidate) => (
        candidate.cardId === record.cardId
        && candidate.sourceKind === record.sourceKind
        && candidate.sourceId === record.sourceId
      ))
    )), true);
    assert.equal(afterResolution.build.cards.owned.length, before.build.cards.owned.length + 1);
    assert.equal(afterResolution.build.cards.ownedCardRecords?.filter((record) => (
      record.sourceKind === 'multiclass'
    )).length, 1);
    assert.deepEqual(afterResolution.build.experiences, before.build.experiences);
    assert.deepEqual(afterResolution.build.featureBuildChoices, before.build.featureBuildChoices);
    assert.deepEqual(afterResolution.build.customContent, before.build.customContent);
    assert.deepEqual(afterResolution.advancement, before.advancement);
    assert.deepEqual(afterResolution.notes, before.notes);
    assert.deepEqual(
      afterResolution.runtime.profiles.find((profile) => profile.id === 'primary'),
      primaryProfileBefore,
    );
    assert.deepEqual(afterResolution.runtime.moduleStates, before.runtime.moduleStates);
    assert.deepEqual(afterResolution.runtime.activeModes, before.runtime.activeModes);
    assert.deepEqual(
      managers.derivedDataManager.getContributionsBySource('runtime-mode', 'alternateForm'),
      beastformContributionsBefore,
    );
    assert.deepEqual(managers.classManager.getSnapshot().secondary, {
      slot: 'secondary',
      source: 'multiclass',
      enabled: true,
      classId: 'ranger',
      subclassId: 'beastbound',
      contributionId: 'contrib:request:tier-3:multiclass:1',
    });

    const companionId = 'ranger-companion';
    const profiles = managers.characterManager.getPlayState().profiles;
    assert.deepEqual(profiles.map((profile) => profile.id), ['primary', companionId]);
    assert.equal(new Set(profiles.map((profile) => profile.id)).size, profiles.length);
    assert.ok(managers.classFeatureManager.getAlternateFormReadModels()[0]?.active);
    assert.equal(managers.classFeatureManager.getStandaloneModuleReadModel().modules.some((module) => (
      module.id === companionId
    )), true);
    assert.equal(managers.characterManager.getPlayState().activeModes[0]?.moduleId, beastform.moduleId);
    assert.notEqual(beastform.moduleId, companionId);

    const setup = managers.classFeatureManager.getSetupState(companionId);
    assert.ok(setup);
    managers.classFeatureManager.saveProfileSetupDraft({
      profileId: companionId,
      setupValues: Object.fromEntries(setup.setupFields.filter((field) => !field.readOnly).map((field) => [
        field.id,
        field.semanticRole === 'identityName' ? 'Moss' : field.options[0] ?? `Configured ${field.label}`,
      ])),
      scalarStepChoices: [],
    });
    managers.levelingManager.setCompanionTrainingBoxSelected(
      'ranger-companion:aware',
      'companion-training:ranger-companion:aware:1',
      true,
    );
    managers.levelingManager.setCompanionTrainingBoxSelected(
      'ranger-companion:creature-comfort',
      'companion-training:ranger-companion:creature-comfort:1',
      true,
    );
    assert.equal(
      managers.derivedDataManager.getDerivedScalarValue(CharacterScalarDefinition.COMBAT_EVASION.key, companionId),
      12,
    );
    assert.deepEqual(
      managers.derivedDataManager.getContributionsBySource('runtime-mode', 'alternateForm')
        .map((entry) => entry.profileId),
      beastformContributionsBefore.map(() => 'primary'),
    );

    managers.classFeatureManager.updateProfileCounter(companionId, 'markedStress', 1);
    const primaryStress = managers.classFeatureManager.getPrimaryProfilePlayState().markedStress;
    const companionAction = managers.effectsManager.getFeatureActionsReadModel(companionId).actions.find((entry) => (
      entry.actionId === 'creature-comfort'
    ));
    assert.ok(companionAction);
    managers.effectsManager.activateFeatureAction({
      sourceKind: companionAction.sourceKind,
      sourceId: companionAction.sourceId,
      actionId: companionAction.actionId,
      profileId: companionAction.profileId,
      selections: [{ optionId: 'clear-stress' }],
    });
    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().markedStress, Math.max(0, primaryStress - 1));
    assert.equal(
      managers.classFeatureManager.getAttachedProfileReadModels()
        .find((profile) => profile.profileId === companionId)?.counters[0]?.value,
      0,
    );
    assert.ok(managers.classFeatureManager.getAlternateFormReadModels()[0]?.active);
    assert.ok(managers.derivedDataManager.getContributionsBySource('runtime-mode', 'alternateForm').length > 0);

    const companionTab = findFakeElement(root, (entry) => entry.dataset.viewId === 'class-features');
    const sheetTab = findFakeElement(root, (entry) => entry.dataset.viewId === 'summary-sheet');
    assert.ok(companionTab);
    assert.ok(sheetTab);
    companionTab.click();
    assert.match(root.textContent, /Companion Stress.*Active Weapon/su);
    sheetTab.click();
    assert.ok(findFakeElement(root, (entry) => entry.dataset.action === 'end-alternate-form'));

    const exported = managers.settingsManager.exportCurrentCharacter();
    const imported = (await createFixtureManagers());
    await acceptFixturePack(imported.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    await imported.settingsManager.importCharacterFromFile(createCharacterFile(exported.content));
    assert.ok(imported.classFeatureManager.getAlternateFormReadModels()[0]?.active);
    assert.equal(imported.classFeatureManager.getSetupState(companionId)?.setupComplete, true);
    assert.deepEqual(imported.characterManager.getPlayState().profiles.map((profile) => profile.id), ['primary', companionId]);
    assert.equal(imported.effectsManager.getFeatureActionsReadModel(companionId).actions.find((entry) => (
      entry.actionId === companionAction.actionId
    ))?.remainingUses, 0);
    assert.equal(
      imported.derivedDataManager.getDerivedScalarValue(CharacterScalarDefinition.COMBAT_EVASION.key, companionId),
      12,
    );
    assert.ok(imported.derivedDataManager.getContributionsBySource('runtime-mode', 'alternateForm').length > 0);

    const beforePdf = imported.characterManager.getSnapshot().document;
    const settings = createSettingsMessage(SETTINGS_VIEW, imported, '', () => undefined) as unknown as FakeDomElement;
    const pdf = findFakeElement(settings, (entry) => (
      entry.tagName === 'button' && entry.textContent === 'Export Character Sheet PDF'
    ));
    assert.ok(pdf);
    pdf.click();
    const printTarget = findFakeElement(body, (entry) => (
      entry.attributes.get('aria-label') === 'Printable character sheet'
    ));
    assert.ok(printTarget);
    assert.deepEqual(printTarget.children.slice(0, 3).map((entry) => entry.className), [
      'runtime-sheet-print-playable-page',
      'runtime-sheet-print-feature-reference',
      'runtime-character-info-print-reference',
    ]);
    assert.match(printTarget.children[3]?.className ?? '', /runtime-alternate-form-print-target/u);
    assert.equal(printTarget.children.at(-1)?.className, 'runtime-attached-profile-print-page');
    assert.equal(printCalls, 1);
    assert.deepEqual(imported.characterManager.getSnapshot().document, beforePdf);
  } finally {
    restore();
    typeof previousWindow === 'undefined' ? Reflect.deleteProperty(globalThis, 'window') : Reflect.set(globalThis, 'window', previousWindow);
    typeof previousPrint === 'undefined' ? Reflect.deleteProperty(globalThis, 'print') : Reflect.set(globalThis, 'print', previousPrint);
    typeof previousHtmlInputElement === 'undefined'
      ? Reflect.deleteProperty(globalThis, 'HTMLInputElement')
      : Reflect.set(globalThis, 'HTMLInputElement', previousHtmlInputElement);
  }
});

test('saved release forms remain pack-authoritative across tier and pack changes', async () => {
  const managers = (await createFixtureManagers());
  await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
  managers.settingsManager.createNewCharacter('Pack Authority');
  managers.classManager.setPrimaryClass('druid');
  const tiers = managers.packManager.getLevelingPackReadModel().tiers;
  managers.levelingManager.setLevel(8, tiers);
  const workflow = managers.classFeatureManager.getAlternateFormReadModels()[0];
  const agile = workflow?.options.find((entry) => entry.id === 'beastform-options:agile-scout');
  const massive = workflow?.options.find((entry) => entry.id === 'beastform-options:massive-behemoth');
  assert.ok(workflow);
  assert.ok(agile);
  assert.ok(massive);
  const agileInput = managers.classFeatureManager.cloneAlternateFormTemplate(workflow.moduleId, {
    templateId: agile.id,
  });
  const massiveInput = managers.classFeatureManager.cloneAlternateFormTemplate(workflow.moduleId, {
    templateId: massive.id,
  });
  assert.ok(agileInput);
  assert.ok(massiveInput);
  const savedAgile = managers.classFeatureManager.createAlternateForm(workflow.moduleId, agileInput);
  const savedMassive = managers.classFeatureManager.createAlternateForm(workflow.moduleId, massiveInput);
  assert.ok(savedAgile);
  assert.ok(savedMassive);

  managers.levelingManager.setLevel(1, tiers);
  const tierRestricted = managers.classFeatureManager.getAlternateForms(workflow.moduleId).forms
    .find((entry) => entry.id === savedMassive.id);
  assert.equal(tierRestricted?.available, false);
  assert.match(tierRestricted?.unavailableReason ?? '', /tier 4/i);

  managers.levelingManager.setLevel(8, tiers);
  const changedPack = cloneRuntimePack();
  const changedSection = (changedPack.externalRulesSections as Array<Record<string, unknown>>)
    .find((entry) => entry.id === workflow.moduleId);
  assert.ok(changedSection);
  const changedAgile = (changedSection.options as Array<Record<string, unknown>>)
    .find((entry) => entry.id === agile.id);
  assert.ok(changedAgile);
  changedAgile.evasionBonus = 5;
  const evasionEnhancement = (changedAgile.enhancements as Array<Record<string, unknown>>)
    .find((entry) => entry.id === 'beastform-options-agile-scout-evasion');
  assert.ok(evasionEnhancement);
  const evasionEffect = (evasionEnhancement.effects as Array<Record<string, unknown>>)[0];
  assert.ok(evasionEffect);
  evasionEffect.amount = { kind: 'fixed', value: 5 };
  await acceptFixturePack(managers.packManager, JSON.parse(await (createPackFile(JSON.stringify(changedPack))).text()));

  const updatedSaved = managers.classFeatureManager.getAlternateForms(workflow.moduleId).forms
    .find((entry) => entry.id === savedAgile.id);
  assert.equal(
    updatedSaved?.detail?.facts.find((entry) => entry.label === 'Evasion bonus')?.value,
    '+5',
  );
  const baseEvasion = managers.characterSheetManager.getPrimaryReadModel().defenses.evasion.value;
  managers.classFeatureManager.activateAlternateForm({
    moduleId: workflow.moduleId,
    formId: savedAgile.id,
    activationModeId: 'standard',
  });
  assert.equal(managers.characterSheetManager.getReadModel().defenses.evasion.value, baseEvasion + 5);
  managers.classFeatureManager.endAlternateForm(workflow.moduleId);

  changedSection.options = (changedSection.options as Array<Record<string, unknown>>)
    .filter((entry) => entry.id !== agile.id);
  await acceptFixturePack(managers.packManager, JSON.parse(await (createPackFile(JSON.stringify(changedPack))).text()));
  const missingTemplate = managers.classFeatureManager.getAlternateForms(workflow.moduleId).forms
    .find((entry) => entry.id === savedAgile.id);
  assert.equal(missingTemplate?.available, false);
  assert.match(missingTemplate?.unavailableReason ?? '', /missing/i);
});

test('release Beastform keeps documented situational rules player-managed and preserves unrelated effects', async () => {
  const managers = (await createFixtureManagers());
  await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
  managers.settingsManager.createNewCharacter('Player Managed Beastform');
  managers.classManager.setPrimaryClass('druid');
  managers.classManager.setPrimarySubclass('warden-of-the-elements');
  managers.effectsManager.applyManualEffect({
    target: CharacterScalarDefinition.COMBAT_EVASION.key,
    operation: 'add',
    amount: { kind: 'fixed', value: 1 },
    duration: 'until_removed',
  });
  const preexistingEvasion = managers.characterSheetManager.getPrimaryReadModel().defenses.evasion.value;
  const workflow = managers.classFeatureManager.getAlternateFormReadModels()[0];
  const agile = workflow?.options.find((entry) => entry.id === 'beastform-options:agile-scout');
  assert.ok(workflow);
  assert.ok(agile);
  transformReleaseForm(managers, agile);

  const elementalAction = managers.effectsManager.getFeatureActionsReadModel().actions
    .find((entry) => entry.actionId === 'elemental-incarnation');
  const earth = elementalAction?.options.find((entry) => entry.id === 'earth');
  assert.ok(elementalAction);
  assert.ok(earth);
  managers.effectsManager.activateFeatureAction({
    sourceKind: elementalAction.sourceKind,
    sourceId: elementalAction.sourceId,
    actionId: elementalAction.actionId,
    profileId: elementalAction.profileId,
    selections: [{ optionId: earth.id }],
  });

  let active = managers.characterSheetManager.getReadModel();
  assert.equal(active.alternateForm?.capabilities.weaponAttacksAvailable, false);
  assert.equal(active.alternateForm?.capabilities.domainCardSpellActionsAvailable, false);
  assert.equal(active.equipment.activeWeapons.length, 1);
  assert.equal(active.equipment.activeWeapons[0]?.equipmentDetail, null);
  assert.equal(active.defenses.evasion.value, preexistingEvasion + 2);
  assert.equal(
    managers.derivedDataManager.getContributionsBySource('subclass', elementalAction.sourceId)
      .every((entry) => entry.profileId === 'primary'),
    true,
  );
  assert.equal(
    managers.derivedDataManager.getContributionsBySource('runtime-mode', 'alternateForm')
      .some((entry) => entry.featureId === 'fragile'),
    false,
  );
  assert.ok(managers.effectsManager.getFeatureActionsReadModel().actions
    .find((entry) => entry.actionId === elementalAction.actionId)?.activeSelections.length);
  assert.match(active.alternateForm?.workflow.active?.features.map((entry) => entry.text).join('\n') ?? '', /Major or greater damage/i);
  assert.ok((active.alternateForm?.advantages.length ?? 0) > 0);

  managers.classFeatureManager.updateProfileCounter(
    'primary',
    'markedHitPoints',
    active.resources.hitPoints.maximum,
  );
  assert.ok(managers.classFeatureManager.getAlternateFormReadModels()[0]?.active);
  managers.restManager.completeRest({ restKind: 'short' });
  assert.ok(managers.classFeatureManager.getAlternateFormReadModels()[0]?.active);
  managers.restManager.completeRest({ restKind: 'long' });
  assert.ok(managers.classFeatureManager.getAlternateFormReadModels()[0]?.active);

  assert.deepEqual(managers.settingsManager.getPdfExportReadiness(), {
    characterSheet: { available: true },
    activeAlternateForm: { available: true },
  });
  assert.equal(managers.characterSheetManager.getPrimaryReadModel().defenses.evasion.value, preexistingEvasion);
  assert.equal(
    managers.characterSheetManager.getActiveAlternateFormReadModel()?.defenses.evasion.value,
    preexistingEvasion + 2,
  );
  managers.classFeatureManager.endAlternateForm(workflow.moduleId);
  active = managers.characterSheetManager.getReadModel();
  assert.equal(active.defenses.evasion.value, preexistingEvasion);
  assert.equal(
    managers.effectsManager.getActiveEffectsSummaryReadModel().rows.some((entry) => (
      entry.source === 'Manual'
    )),
    true,
  );
});

test('release Evolution dialog uses unmarked Hope slots as available Hope', async () => {
  const { restore } = installFakeDocument();

  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    managers.settingsManager.createNewCharacter('Evolution Hope Workflow');
    managers.classManager.setPrimaryClass('druid');
    const workflow = managers.classFeatureManager.getAlternateFormReadModels()[0];
    const templateId = workflow?.options.find((option) => option.kind === 'fixed' && option.available)?.id;
    assert.ok(workflow);
    assert.ok(templateId);
    const draft = managers.classFeatureManager.cloneAlternateFormTemplate(workflow.moduleId, { templateId });
    assert.ok(draft);
    const saved = managers.classFeatureManager.createAlternateForm(workflow.moduleId, draft);
    assert.ok(saved);

    const readTransform = (markedHope: number): FakeDomElement => {
      managers.classFeatureManager.updateProfileCounter('primary', 'hope', markedHope);
      const root = createCharacterSheetMessage(RUNTIME_VIEW, managers) as unknown as FakeDomElement;
      const action = findFakeElement(root, (entry) => entry.dataset.alternateFormAction === workflow.moduleId);
      assert.ok(action);
      action.click();
      const selector = findFakeElement(root, (entry) => entry.attributes.get('aria-label') === 'Form selection');
      assert.ok(selector);
      selector.value = `saved:${saved.id}`;
      selector.dispatchEvent('change');
      const mode = findFakeElement(root, (entry) => entry.attributes.get('aria-label') === 'Activation method');
      assert.ok(mode);
      mode.value = 'evolution';
      mode.dispatchEvent('change');
      const trait = findFakeElement(root, (entry) => entry.attributes.get('aria-label') === 'Character trait');
      assert.ok(trait);
      trait.value = CharacterScalarDefinition.TRAIT_STRENGTH.key;
      trait.dispatchEvent('change');
      const transform = findFakeElement(root, (entry) => (
        entry.dataset.action === 'confirm-alternate-form-activation'
      ));
      assert.ok(transform);
      return transform;
    };

    assert.equal(readTransform(0).disabled, false, 'empty slots leave all Hope available');
    assert.equal(readTransform(2).disabled, false, 'two marked slots leave four Hope available');
    const blocked = readTransform(4);
    assert.equal(blocked.disabled, true, 'four marked slots leave fewer than three Hope available');
    assert.match(blocked.parentElement?.textContent ?? '', /need 3 available Hope/i);
  } finally {
    restore();
  }
});

test('release Legendary Hybrid applies a complete selected-source configuration and resumes the main form dialog', async () => {
  const { restore } = installFakeDocument();

  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    managers.settingsManager.createNewCharacter('Legendary Hybrid Workflow');
    managers.classManager.setPrimaryClass('druid');
    managers.levelingManager.setLevel(5, managers.packManager.getLevelingPackReadModel().tiers);
    const workflow = managers.classFeatureManager.getAlternateFormReadModels()[0];
    const legendary = workflow?.options.find((option) => option.name === 'Legendary Hybrid');
    assert.ok(workflow);
    assert.ok(legendary?.composition);

    const root = createCharacterSheetMessage(RUNTIME_VIEW, managers) as unknown as FakeDomElement;
    const action = findFakeElement(root, (entry) => entry.dataset.alternateFormAction === workflow.moduleId);
    assert.ok(action);
    action.click();
    const selector = findFakeElement(root, (entry) => entry.attributes.get('aria-label') === 'Form selection');
    assert.ok(selector);
    selector.value = `template:${legendary.id}`;
    selector.dispatchEvent('change');

    const selectedComponents = legendary.composition.componentOptions.filter((entry) => entry.available).slice(-2);
    assert.equal(selectedComponents.length, 2);

    const choose = (identity: string): void => {
      const input = findFakeElement(root, (entry) => entry.dataset.alternateFormChoice === identity);
      assert.ok(input, identity);
      input.checked = true;
      input.dispatchEvent('change');
    };
    selectedComponents.forEach((entry) => choose(`component:${entry.id}`));
    const chooseFirstAvailable = (kind: 'advantage' | 'feature', count: number): void => {
      for (let index = 0; index < count; index += 1) {
        const input = findFakeElements(root, (entry) => (
          entry.dataset.alternateFormChoice?.startsWith(`${kind}:`)
          && !entry.disabled
          && !entry.checked
        ))[0];
        assert.ok(input, `${kind} ${index + 1}`);
        input.checked = true;
        input.dispatchEvent('change');
      }
    };
    chooseFirstAvailable('advantage', 4);
    chooseFirstAvailable('feature', 2);

    const apply = findFakeElement(root, (entry) => entry.textContent === 'Apply Configuration');
    assert.ok(apply);
    assert.equal(apply.disabled, false);
    apply.click();

    assert.equal(findFakeElements(root, (entry) => entry.attributes.get('aria-label') === 'Configure Form').length, 0);
    assert.ok(findFakeElement(root, (entry) => entry.textContent === 'Change Configuration'));
    assert.ok(findFakeElement(root, (entry) => entry.dataset.action === 'save-alternate-form'));
  } finally {
    restore();
  }
});

test('active release Hybrid reopens persisted composition and saves mechanical edits only through Save & Transform', async () => {
  const { restore } = installFakeDocument();

  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    managers.settingsManager.createNewCharacter('Editable Hybrid Workflow');
    managers.classManager.setPrimaryClass('druid');
    managers.levelingManager.setLevel(5, managers.packManager.getLevelingPackReadModel().tiers);
    const workflow = managers.classFeatureManager.getAlternateFormReadModels()[0];
    const template = workflow?.options.find((option) => option.name === 'Legendary Hybrid');
    assert.ok(workflow);
    assert.ok(template?.composition);

    const root = createCharacterSheetMessage(RUNTIME_VIEW, managers) as unknown as FakeDomElement;
    findFakeElement(root, (entry) => entry.dataset.alternateFormAction === workflow.moduleId)?.click();
    const selector = findFakeElement(root, (entry) => entry.attributes.get('aria-label') === 'Form selection');
    assert.ok(selector);
    selector.value = `template:${template.id}`;
    selector.dispatchEvent('change');
    const chooseAvailable = (kind: 'component' | 'advantage' | 'feature', count: number): void => {
      for (let index = 0; index < count; index += 1) {
        const choice = findFakeElements(root, (entry) => (
          entry.dataset.alternateFormChoice?.startsWith(`${kind}:`)
          && !entry.disabled
          && !entry.checked
        ))[0];
        assert.ok(choice, `${kind} ${index + 1}`);
        choice.checked = true;
        choice.dispatchEvent('change');
      }
    };
    chooseAvailable('component', template.composition.componentOptionCount);
    chooseAvailable('advantage', template.composition.advantageCount);
    chooseAvailable('feature', template.composition.featureCount);
    findFakeElement(root, (entry) => entry.textContent === 'Apply Configuration')?.click();
    const initialTransform = findFakeElement(root, (entry) => entry.textContent === 'Save & Transform');
    assert.ok(initialTransform);
    initialTransform.click();

    const activeWorkflow = managers.classFeatureManager.getAlternateFormReadModels()[0];
    const activeForm = activeWorkflow?.forms.find((entry) => entry.id === activeWorkflow.active?.formId);
    assert.ok(activeWorkflow);
    assert.ok(activeForm?.composition);
    const originalComponents = [...activeForm.composition.componentTemplateIds];
    findFakeElement(root, (entry) => entry.textContent === 'Change')?.click();
    const configure = findFakeElement(root, (entry) => entry.textContent === 'Change Configuration');
    assert.ok(configure);
    configure.click();
    assert.deepEqual(
      findFakeElements(root, (entry) => entry.dataset.alternateFormChoice?.startsWith('component:') && entry.checked)
        .map((entry) => entry.dataset.alternateFormChoice?.slice('component:'.length)),
      originalComponents,
    );

    const selectedComponent = findFakeElements(root, (entry) => (
      entry.dataset.alternateFormChoice?.startsWith('component:') && entry.checked
    ))[0];
    assert.ok(selectedComponent);
    const replacedComponentId = selectedComponent.dataset.alternateFormChoice?.slice('component:'.length);
    selectedComponent.checked = false;
    selectedComponent.dispatchEvent('change');
    const replacementComponent = findFakeElements(root, (entry) => (
      entry.dataset.alternateFormChoice?.startsWith('component:')
      && entry.dataset.alternateFormChoice.slice('component:'.length) !== replacedComponentId
      && !entry.disabled
      && !entry.checked
    ))[0];
    assert.ok(replacementComponent);
    replacementComponent.checked = true;
    replacementComponent.dispatchEvent('change');
    chooseAvailable('advantage', Math.max(0, template.composition.advantageCount - findFakeElements(root, (entry) => (
      entry.dataset.alternateFormChoice?.startsWith('advantage:') && entry.checked
    )).length));
    chooseAvailable('feature', Math.max(0, template.composition.featureCount - findFakeElements(root, (entry) => (
      entry.dataset.alternateFormChoice?.startsWith('feature:') && entry.checked
    )).length));
    const apply = findFakeElement(root, (entry) => entry.textContent === 'Apply Configuration');
    assert.ok(apply);
    assert.equal(apply.disabled, false);
    apply.click();

    const plainSave = findFakeElement(root, (entry) => entry.dataset.action === 'save-alternate-form');
    assert.ok(plainSave);
    assert.equal(plainSave.disabled, true);
    const saveAndTransform = findFakeElement(root, (entry) => entry.textContent === 'Save & Transform');
    assert.ok(saveAndTransform);
    saveAndTransform.click();
    const changedWorkflow = managers.classFeatureManager.getAlternateFormReadModels()[0];
    const changedForm = changedWorkflow?.forms.find((entry) => entry.id === changedWorkflow.active?.formId);
    assert.notDeepEqual(changedForm?.composition?.componentTemplateIds, originalComponents);
  } finally {
    restore();
  }
});

test('release Beast Form End control removes only its exact scalar source batch', async () => {
  const { restore } = installFakeDocument();

  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    managers.settingsManager.createNewCharacter('Ending Beastform');
    managers.classManager.setPrimaryClass('druid');
    managers.effectsManager.applyManualEffect({
      target: CharacterScalarDefinition.COMBAT_EVASION.key,
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
      duration: 'until_removed',
    });
    const normalEvasion = managers.derivedDataManager.getDerivedScalarValue(
      CharacterScalarDefinition.COMBAT_EVASION.key,
      'primary',
    );
    const workflow = managers.classFeatureManager.getAlternateFormReadModels()[0];
    assert.ok(workflow);
    const templateId = workflow.options.find((option) => (
      option.kind === 'fixed' && option.available
    ))?.id;
    assert.ok(templateId);
    const form = managers.classFeatureManager.cloneAlternateFormTemplate(workflow.moduleId, { templateId });
    assert.ok(form);
    managers.classFeatureManager.saveAndTransformAlternateForm({
      moduleId: workflow.moduleId,
      form,
      activationModeId: 'standard',
    });
    assert.ok(managers.derivedDataManager.getDerivedScalarValue(
      CharacterScalarDefinition.COMBAT_EVASION.key,
      'primary',
    ) > normalEvasion);

    const activeSheet = createCharacterSheetMessage(RUNTIME_VIEW, managers) as unknown as FakeDomElement;
    const end = findFakeElement(activeSheet, (entry) => entry.dataset.action === 'end-alternate-form');
    assert.ok(end);
    end.click();

    assert.equal(managers.classFeatureManager.getAlternateFormReadModels()[0]?.active, null);
    assert.equal(
      managers.derivedDataManager.getDerivedScalarValue(
        CharacterScalarDefinition.COMBAT_EVASION.key,
        'primary',
      ),
      normalEvasion,
    );
    assert.equal(managers.derivedDataManager.getContributionsBySource(
      'runtime-mode',
      'alternateForm',
    ).length, 0);
    assert.equal(managers.derivedDataManager.getSnapshot().contributions.some((entry) => (
      entry.sourceKind === 'manual'
    )), true);
  } finally {
    restore();
  }
});

test('app shell refreshes restored Beastform scalar values after the End owner transaction completes', async () => {
  const { restore } = installFakeDocument();
  const previousHtmlInputElement = Reflect.get(globalThis, 'HTMLInputElement');
  Reflect.set(globalThis, 'HTMLInputElement', FakeDomElement);

  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    managers.settingsManager.createNewCharacter('Visible Beastform End');
    managers.classManager.setPrimaryClass('druid');
    managers.classManager.setPrimarySubclass('warden-of-renewal');
    const normalEvasion = managers.derivedDataManager.getDerivedScalarValue(
      CharacterScalarDefinition.COMBAT_EVASION.key,
      'primary',
    );
    const workflow = managers.classFeatureManager.getAlternateFormReadModels()[0];
    const templateId = workflow?.options.find((option) => option.kind === 'fixed' && option.available)?.id;
    assert.ok(workflow);
    assert.ok(templateId);
    const form = managers.classFeatureManager.cloneAlternateFormTemplate(workflow.moduleId, { templateId });
    assert.ok(form);
    managers.classFeatureManager.saveAndTransformAlternateForm({
      moduleId: workflow.moduleId,
      form,
      activationModeId: 'standard',
    });

    const root = document.createElement('div') as unknown as FakeDomElement;
    createAppShell(root as unknown as HTMLElement, { managers });
    const sheetTab = findFakeElement(root, (entry) => entry.dataset.viewId === 'summary-sheet');
    assert.ok(sheetTab);
    sheetTab.dispatchEvent('click');
    const end = findFakeElement(root, (entry) => entry.dataset.action === 'end-alternate-form');
    assert.ok(end);
    end.click();

    const defenses = findFakeElement(root, (entry) => entry.className.includes('runtime-sheet-defense-row'));
    assert.ok(defenses);
    assert.match(defenses.textContent, new RegExp(`Evasion${normalEvasion}(?:\\D|$)`));
  } finally {
    if (typeof previousHtmlInputElement === 'undefined') {
      Reflect.deleteProperty(globalThis, 'HTMLInputElement');
    } else {
      Reflect.set(globalThis, 'HTMLInputElement', previousHtmlInputElement);
    }
    restore();
  }
});

test('notes persist through settings export and a fresh application composition import', async () => {
  const { restore } = installWindow();

  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    managers.settingsManager.createNewCharacter('Persistent Notes');
    managers.notesManager.setDescription('primary', 'A traveling chronicler.');
    managers.notesManager.addSessionNote('primary', 'Met the glass dragon.');

    const exported = managers.characterManager.exportCurrentCharacter();
    const imported = (await createFixtureManagers());
    await acceptFixturePack(imported.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    await imported.settingsManager.importCharacterFromFile(createCharacterFile(exported.content));

    assert.equal(imported.notesManager.getNotes('primary').description, 'A traveling chronicler.');
    assert.equal(imported.notesManager.getNotes('primary').sessionNotes[0]?.text, 'Met the glass dragon.');
    assert.equal(imported.characterManager.getSnapshot().document.metadata.name, 'Persistent Notes');
  } finally {
    restore();
  }
});

test('runtime effects update derived data and the rest owner clears the scoped contribution', async () => {
  const { restore } = installWindow();

  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    managers.settingsManager.createNewCharacter('Resting Hero');
    managers.classManager.setPrimaryClass('bard');

    const target = CharacterScalarDefinition.COMBAT_EVASION.key;
    const before = managers.derivedDataManager.getDerivedScalarValue(target);
    const priorEffects = managers.effectsManager.getActiveEffectsSummaryReadModel().rows;
    managers.effectsManager.applyManualEffect({
      target,
      operation: 'add',
      amount: { kind: 'fixed', value: 2 },
      duration: 'until_short_rest',
    });

    assert.equal(managers.derivedDataManager.getDerivedScalarValue(target), before + 2);
    assert.equal(managers.effectsManager.getActiveEffectsSummaryReadModel().rows.filter(row => row.target === target).length, 1);

    managers.restManager.completeRest({ restKind: 'short' });

    assert.equal(managers.derivedDataManager.getDerivedScalarValue(target), before);
    assert.deepEqual(managers.effectsManager.getActiveEffectsSummaryReadModel().rows, priorEffects);
  } finally {
    restore();
  }
});

test('secondary-class replacement uses the complete reset and promotes the new class to fresh primary', async () => {
  const { restore } = installWindow();

  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createSecondaryReplacementPackFile()).text()));
    managers.settingsManager.createNewCharacter('Secondary Replacement Hero');
    managers.classManager.setPrimaryClass('wizard');
    managers.classManager.setPrimarySubclass('school-of-knowledge');
    managers.classManager.setFeatureBuildChoice({
      sourceKind: 'class', sourceId: 'wizard', featureId: 'wizard-strange-patterns',
      buildChoiceId: 'pattern-number', value: 7,
    });
    managers.notesManager.setDescription('primary', 'Preserve this unrelated state.');
    managers.effectsManager.applyManualEffect({
      target: CharacterScalarDefinition.COMBAT_EVASION.key,
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
      duration: 'until_removed',
    });

    const tiers = managers.packManager.getLevelingPackReadModel().tiers;
    const tierThree = tiers.find((tier) => tier.tier === 3);
    const multiclass = tierThree?.options.find((option) => option.kind === 'multiclass');
    assert.ok(tierThree);
    assert.ok(multiclass);
    managers.levelingManager.setLevel(5, tiers);
    managers.levelingManager.setOptionBoxSelected(
      tiers,
      tierThree,
      multiclass,
      'tier-3:multiclass:1',
      true,
    );
    managers.classManager.setSecondaryClass('druid');
    managers.classManager.setSecondarySubclass('warden-of-the-elements');
    managers.classManager.setFeatureBuildChoice({
      sourceKind: 'subclass', sourceId: 'warden-of-the-elements',
      featureId: 'subclass-warden-of-the-elements-foundation-elemental-incarnation',
      buildChoiceId: 'attunement', value: 'grove',
    });
    assert.ok(managers.classManager.getSnapshot().secondary.contributionId);

    const action = managers.effectsManager.getFeatureActionsReadModel().actions.find((entry) => (
      entry.actionId === 'elemental-incarnation'
    ));
    assert.ok(action);
    managers.effectsManager.activateFeatureAction({
      sourceKind: action.sourceKind,
      sourceId: action.sourceId,
      actionId: action.actionId,
      profileId: action.profileId,
      selections: [{ optionId: 'earth' }],
    });
    assert.equal(managers.characterManager.getPlayState().featureActionActivations.length, 1);
    assert.equal(managers.characterManager.getPlayState().featureActionUses.length, 1);
    assert.equal(managers.characterManager.getSnapshot().document.enhancements.contributions.some((entry) => (
      entry.sourceKind === 'runtime-feature-action'
    )), true);

    managers.classManager.setSecondaryClass('bard');

    assert.deepEqual(managers.classManager.getSnapshot(), {
      primary: { slot: 'primary', source: 'base', classId: 'bard' },
      secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
    });
    assert.deepEqual(managers.classManager.getFeatureBuildChoices(), []);
    assert.equal(managers.notesManager.getNotes('primary').description, '');
    const targets = [CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key,
      CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD.key];
    assert.deepEqual(managers.effectsManager.getActiveEffectsSummaryReadModel().rows.map(row => ({
      type: row.type, target: row.target, operation: row.operation, amount: row.amount,
      targetProfileId: row.targetProfileId, duration: row.duration, canRemove: row.canRemove,
    })), targets.map(target => ({ type: 'source_owned', target, operation: 'add',
      amount: { kind: 'fixed', value: 1 }, targetProfileId: 'primary', duration: 'permanent', canRemove: false })));
    const enhancements = managers.characterManager.getSnapshot().document.enhancements;
    assert.deepEqual(enhancements.requests, []);
    assert.deepEqual(enhancements.contributions.map(entry => ({
      sourceKind: entry.sourceKind, sourceId: entry.sourceId, profileId: entry.profileId,
      target: 'target' in entry ? entry.target : undefined, operation: 'operation' in entry ? entry.operation : undefined,
      amount: 'amount' in entry ? entry.amount : undefined, duration: entry.duration, appliedAtLevel: entry.appliedAtLevel,
    })), targets.map(target => ({ sourceKind: 'leveling', sourceId: 'level:1:damage-threshold:+1',
      profileId: 'primary', target, operation: 'add', amount: { kind: 'fixed', value: 1 }, duration: 'permanent', appliedAtLevel: 1 })));
    assert.deepEqual(managers.characterManager.getEquipmentState().availableWeaponIds, []);
    assert.deepEqual(managers.characterManager.getExperienceState(), []);
    assert.deepEqual(
      managers.characterManager.getPlayState().profiles.map((profile) => profile.id),
      ['primary'],
    );
    assert.equal(managers.domainCardsManager.getCardState().owned.includes(
      'subclass-warden-of-the-elements-foundation-elemental-incarnation',
    ), false);
    assert.equal(managers.domainCardsManager.getActiveSubclassCardDetails().some((card) => (
      card.subclassId === 'warden-of-the-elements'
    )), false);
    assert.deepEqual(managers.characterManager.getPlayState().featureActionActivations, []);
    assert.deepEqual(managers.characterManager.getPlayState().featureActionUses, []);
    assert.equal(managers.characterManager.getSnapshot().document.enhancements.contributions.some((entry) => (
      entry.sourceKind === 'runtime-feature-action'
    )), false);
  } finally {
    restore();
  }
});

test('subclass runtime actions preserve derived, rest, persistence, ending, and rollback contracts', async () => {
  const { restore } = installWindow();

  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    managers.settingsManager.createNewCharacter('Runtime Action Hero');
    managers.classManager.setPrimaryClass('sorcerer');
    managers.classManager.setPrimarySubclass('elemental-origin');

    const tiers = managers.packManager.getLevelingPackReadModel().tiers;
    const tierThree = tiers.find((tier) => tier.tier === 3);
    const tierFour = tiers.find((tier) => tier.tier === 4);
    const tierThreeUpgrade = tierThree?.options.find((option) => option.kind === 'subclass-upgrade');
    const tierFourUpgrade = tierFour?.options.find((option) => option.kind === 'subclass-upgrade');
    assert.ok(tierThree);
    assert.ok(tierFour);
    assert.ok(tierThreeUpgrade);
    assert.ok(tierFourUpgrade);

    managers.levelingManager.setLevel(8, tiers);
    managers.levelingManager.setOptionBoxSelected(
      tiers,
      tierThree,
      tierThreeUpgrade,
      'tier-3:subclass-upgrade:1',
      true,
    );
    managers.levelingManager.setOptionBoxSelected(
      tiers,
      tierFour,
      tierFourUpgrade,
      'tier-4:subclass-upgrade:1',
      true,
    );

    const action = managers.effectsManager.getFeatureActionsReadModel().actions.find((entry) => (
      entry.actionId === 'transcendence'
    ));
    assert.ok(action);
    const identity = {
      sourceKind: action.sourceKind,
      sourceId: action.sourceId,
      actionId: action.actionId,
      profileId: action.profileId,
    };
    const selections = [{ optionId: 'severe-threshold' }, { optionId: 'proficiency' }];
    const before = managers.characterSheetManager.getReadModel();

    managers.effectsManager.activateFeatureAction({ ...identity, selections });

    const activeSheet = managers.characterSheetManager.getReadModel();
    assert.equal(
      activeSheet.defenses.severeDamageThreshold.value,
      before.defenses.severeDamageThreshold.value + 4,
    );
    assert.equal(activeSheet.proficiency.value, before.proficiency.value + 1);
    assert.deepEqual(
      managers.effectsManager.getFeatureActionsReadModel().actions
        .find((entry) => entry.actionId === action.actionId)?.activeSelections,
      [{ optionId: 'severe-threshold' }, { optionId: 'proficiency' }],
    );
    const summary = managers.effectsManager.getActiveEffectsSummaryReadModel().rows.filter((row) => (
      row.source === 'Subclass: Elemental Origin'
    ));
    assert.deepEqual(summary.map((row) => ({
      name: row.name,
      target: row.target,
      amount: row.amount,
      duration: row.duration,
      source: row.source,
    })), [{
      name: 'Activate Transcendence — +1 bonus to your Proficiency',
      target: CharacterScalarDefinition.COMBAT_PROFICIENCY.key,
      amount: { kind: 'fixed', value: 1 },
      duration: 'until_short_rest',
      source: 'Subclass: Elemental Origin',
    }, {
      name: 'Activate Transcendence — +4 bonus to your Severe threshold',
      target: CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD.key,
      amount: { kind: 'fixed', value: 4 },
      duration: 'until_short_rest',
      source: 'Subclass: Elemental Origin',
    }]);

    const exported = managers.characterManager.exportCurrentCharacter();
    const imported = (await createFixtureManagers());
    await acceptFixturePack(imported.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    await imported.settingsManager.importCharacterFromFile(createCharacterFile(exported.content));
    const importedAction = imported.effectsManager.getFeatureActionsReadModel().actions.find((entry) => (
      entry.actionId === 'transcendence'
    ));
    assert.deepEqual(importedAction?.activeSelections, [
      { optionId: 'severe-threshold' },
      { optionId: 'proficiency' },
    ]);
    assert.equal(importedAction?.spentUses, 1);
    assert.equal(imported.characterSheetManager.getReadModel().proficiency.value, activeSheet.proficiency.value);

    managers.restManager.completeRest({ restKind: 'short' });
    let restingAction = managers.effectsManager.getFeatureActionsReadModel().actions.find((entry) => (
      entry.actionId === 'transcendence'
    ));
    assert.deepEqual(restingAction?.activeSelections, []);
    assert.equal(restingAction?.spentUses, 1);
    assert.equal(managers.characterSheetManager.getReadModel().proficiency.value, before.proficiency.value);

    managers.restManager.completeRest({ restKind: 'long' });
    restingAction = managers.effectsManager.getFeatureActionsReadModel().actions.find((entry) => (
      entry.actionId === 'transcendence'
    ));
    assert.equal(restingAction?.spentUses, 0);

    managers.effectsManager.activateFeatureAction({ ...identity, selections });
    managers.effectsManager.endFeatureAction(identity);
    let endedAction = managers.effectsManager.getFeatureActionsReadModel().actions.find((entry) => (
      entry.actionId === 'transcendence'
    ));
    assert.deepEqual(endedAction?.activeSelections, []);
    assert.equal(endedAction?.spentUses, 1);
    assert.equal(managers.characterSheetManager.getReadModel().proficiency.value, before.proficiency.value);

    managers.restManager.completeRest({ restKind: 'long' });
    managers.effectsManager.activateFeatureAction({ ...identity, selections });
    managers.effectsManager.applyManualEffect({
      target: CharacterScalarDefinition.COMBAT_EVASION.key,
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
      duration: 'until_removed',
    });
    managers.levelingManager.setOptionBoxSelected(
      tiers,
      tierFour,
      tierFourUpgrade,
      'tier-4:subclass-upgrade:1',
      false,
    );

    assert.equal(managers.effectsManager.getFeatureActionsReadModel().actions.some((entry) => (
      entry.actionId === 'transcendence'
    )), false);
    assert.deepEqual(managers.characterManager.getPlayState().featureActionActivations, []);
    assert.deepEqual(managers.characterManager.getPlayState().featureActionUses, []);
    const remainingEffects = managers.effectsManager.getActiveEffectsSummaryReadModel().rows;
    assert.equal(remainingEffects.some((row) => row.source === 'Subclass: Elemental Origin'), false);
    assert.equal(remainingEffects.filter((row) => row.source === 'Manual').length, 1);
    assert.equal(remainingEffects.some((row) => row.source === 'Level 8'), true);
  } finally {
    restore();
  }
});

test('additional subclass modes share fixed lookup mechanics and display-only activation lifecycle', async () => {
  const { restore } = installWindow();

  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    managers.settingsManager.createNewCharacter('Elemental Mode Hero');
    managers.classManager.setPrimaryClass('druid');
    managers.classManager.setPrimarySubclass('warden-of-the-elements');

    const action = managers.effectsManager.getFeatureActionsReadModel().actions.find((entry) => (
      entry.actionId === 'elemental-incarnation'
    ));
    assert.ok(action);
    assert.deepEqual(action.options.map((option) => option.id), ['fire', 'earth', 'water', 'air']);
    const identity = {
      sourceKind: action.sourceKind,
      sourceId: action.sourceId,
      actionId: action.actionId,
      profileId: action.profileId,
    };
    const before = managers.characterSheetManager.getReadModel();

    managers.effectsManager.activateFeatureAction({
      ...identity,
      selections: [{ optionId: 'earth' }],
    });

    const earthSheet = managers.characterSheetManager.getReadModel();
    assert.equal(
      earthSheet.defenses.majorDamageThreshold.value,
      before.defenses.majorDamageThreshold.value + before.proficiency.value,
    );
    assert.equal(
      earthSheet.defenses.severeDamageThreshold.value,
      before.defenses.severeDamageThreshold.value + before.proficiency.value,
    );
    const earthEffects = managers.effectsManager.getActiveEffectsSummaryReadModel().rows.filter((row) => (
      row.source === 'Subclass: Warden Of The Elements'
    ));
    assert.equal(earthEffects.length, 2);
    assert.equal(earthEffects.every((row) => (
      row.amount.kind === 'fixed' && row.amount.value === before.proficiency.value
    )), true);

    managers.effectsManager.endFeatureAction(identity);
    managers.effectsManager.activateFeatureAction({
      ...identity,
      selections: [{ optionId: 'air' }],
    });

    assert.deepEqual(
      managers.effectsManager.getFeatureActionsReadModel().actions
        .find((entry) => entry.actionId === action.actionId)?.activeSelections,
      [{ optionId: 'air' }],
    );
    assert.equal(managers.effectsManager.getActiveEffectsSummaryReadModel().rows.some((row) => (
      row.source === 'Subclass: Warden Of The Elements'
    )), false);
    assert.equal(
      managers.characterSheetManager.getReadModel().defenses.majorDamageThreshold.value,
      before.defenses.majorDamageThreshold.value,
    );

    managers.restManager.completeRest({ restKind: 'short' });
    assert.deepEqual(
      managers.effectsManager.getFeatureActionsReadModel().actions
        .find((entry) => entry.actionId === action.actionId)?.activeSelections,
      [],
    );
  } finally {
    restore();
  }
});

test('release rest lifecycles clear stale limited-action markers and permit reuse', async () => {
  const { restore } = installWindow();

  try {
    const guardian = (await createFixtureManagers());
    await acceptFixturePack(guardian.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    guardian.settingsManager.createNewCharacter('Resting Guardian');
    guardian.classManager.setPrimaryClass('guardian');
    const unstoppable = guardian.effectsManager.getFeatureActionsReadModel().actions.find((entry) => (
      entry.actionId === 'unstoppable'
    ));
    assert.ok(unstoppable);
    const unstoppableInput = {
      sourceKind: unstoppable.sourceKind,
      sourceId: unstoppable.sourceId,
      actionId: unstoppable.actionId,
      profileId: unstoppable.profileId,
      selections: [{ optionId: 'unstoppable' }],
    };
    guardian.effectsManager.activateFeatureAction(unstoppableInput);
    guardian.restManager.completeRest({ restKind: 'short' });
    let reloadedUnstoppable = guardian.effectsManager.getFeatureActionsReadModel().actions.find((entry) => (
      entry.actionId === 'unstoppable'
    ));
    assert.deepEqual(reloadedUnstoppable?.activeSelections, []);
    assert.equal(reloadedUnstoppable?.spentUses, 1);
    guardian.restManager.completeRest({ restKind: 'long' });
    assert.doesNotThrow(() => guardian.effectsManager.activateFeatureAction(unstoppableInput));

    const druid = (await createFixtureManagers());
    await acceptFixturePack(druid.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    druid.settingsManager.createNewCharacter('Resting Druid');
    druid.classManager.setPrimaryClass('druid');
    druid.classManager.setPrimarySubclass('warden-of-the-elements');
    const tiers = druid.packManager.getLevelingPackReadModel().tiers;
    const tierThree = tiers.find((tier) => tier.tier === 3);
    const specializationUpgrade = tierThree?.options.find((option) => option.kind === 'subclass-upgrade');
    assert.ok(tierThree);
    assert.ok(specializationUpgrade);
    druid.levelingManager.setLevel(5, tiers);
    druid.levelingManager.setOptionBoxSelected(
      tiers,
      tierThree,
      specializationUpgrade,
      'tier-3:subclass-upgrade:1',
      true,
    );
    const aura = druid.effectsManager.getFeatureActionsReadModel().actions.find((entry) => (
      entry.actionId === 'elemental-aura'
    ));
    assert.ok(aura);
    const auraInput = {
      sourceKind: aura.sourceKind,
      sourceId: aura.sourceId,
      actionId: aura.actionId,
      profileId: aura.profileId,
      selections: [{ optionId: 'earth' }],
    };
    druid.effectsManager.activateFeatureAction(auraInput);
    const activeExport = druid.characterManager.exportCurrentCharacter();
    const reloaded = (await createFixtureManagers());
    await acceptFixturePack(reloaded.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    await reloaded.settingsManager.importCharacterFromFile(createCharacterFile(activeExport.content));
    reloaded.restManager.completeRest({ restKind: 'long' });
    const restedAura = reloaded.effectsManager.getFeatureActionsReadModel().actions.find((entry) => (
      entry.actionId === 'elemental-aura'
    ));
    assert.deepEqual(restedAura?.activeSelections, []);
    assert.equal(restedAura?.spentUses, 0);

    const restedExport = reloaded.characterManager.exportCurrentCharacter();
    const secondReload = (await createFixtureManagers());
    await acceptFixturePack(secondReload.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    await secondReload.settingsManager.importCharacterFromFile(createCharacterFile(restedExport.content));
    const reloadedAura = secondReload.effectsManager.getFeatureActionsReadModel().actions.find((entry) => (
      entry.actionId === 'elemental-aura'
    ));
    assert.deepEqual(reloadedAura?.activeSelections, []);
    assert.equal(reloadedAura?.spentUses, 0);
    assert.doesNotThrow(() => secondReload.effectsManager.activateFeatureAction(auraInput));
  } finally {
    restore();
  }
});

test('rest expiration removes only runtime-action contributions through the enhancement owner', async () => {
  const { restore } = installWindow();

  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    managers.settingsManager.createNewCharacter('Resting Rogue');
    managers.classManager.setPrimaryClass('rogue');
    managers.effectsManager.applyManualEffect({
      target: CharacterScalarDefinition.COMBAT_EVASION.key,
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
      duration: 'permanent',
    });
    const dodge = managers.effectsManager.getFeatureActionsReadModel().actions.find((entry) => (
      entry.actionId === 'rogue-s-dodge'
    ));
    assert.ok(dodge);
    managers.effectsManager.activateFeatureAction({
      sourceKind: dodge.sourceKind,
      sourceId: dodge.sourceId,
      actionId: dodge.actionId,
      profileId: dodge.profileId,
      selections: [{ optionId: 'evasion' }],
    });
    assert.equal(managers.characterManager.getSnapshot().document.enhancements.contributions.some((entry) => (
      entry.sourceKind === 'runtime-feature-action'
    )), true);

    managers.restManager.completeRest({ restKind: 'short' });

    const contributions = managers.characterManager.getSnapshot().document.enhancements.contributions;
    assert.equal(contributions.some((entry) => entry.sourceKind === 'runtime-feature-action'), false);
    assert.equal(contributions.some((entry) => entry.sourceKind === 'manual'), true);
    assert.deepEqual(
      managers.effectsManager.getFeatureActionsReadModel().actions.find((entry) => (
        entry.actionId === 'rogue-s-dodge'
      ))?.activeSelections,
      [],
    );
  } finally {
    restore();
  }
});

test('release Elemental Incarnation and Elemental Aura dialogs render one source clause beside each labeled control', async () => {
  const { restore } = installFakeDocument();

  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    managers.settingsManager.createNewCharacter('Elemental Dialog Hero');
    managers.classManager.setPrimaryClass('druid');
    managers.classManager.setPrimarySubclass('warden-of-the-elements');
    const tiers = managers.packManager.getLevelingPackReadModel().tiers;
    managers.levelingManager.setLevel(5, tiers);
    const tierThree = tiers.find((tier) => tier.tier === 3);
    const specializationUpgrade = tierThree?.options.find((option) => option.kind === 'subclass-upgrade');
    assert.ok(tierThree);
    assert.ok(specializationUpgrade);
    managers.levelingManager.setOptionBoxSelected(
      tiers,
      tierThree,
      specializationUpgrade,
      'tier-3:subclass-upgrade:1',
      true,
    );

    const actions = managers.effectsManager.getFeatureActionsReadModel().actions.filter((entry) => (
      entry.actionId === 'elemental-incarnation' || entry.actionId === 'elemental-aura'
    ));
    assert.deepEqual(actions.map((entry) => entry.actionId).sort(), ['elemental-aura', 'elemental-incarnation']);

    for (const action of actions) {
      const root = createCharacterSheetMessage(RUNTIME_VIEW, managers) as unknown as FakeDomElement;
      const trigger = findFakeElement(root, (entry) => entry.dataset.featureActionId === action.actionId);
      assert.ok(trigger);
      trigger.click();
      const dialog = findFakeElement(root, (entry) => entry.attributes.get('role') === 'dialog');
      assert.ok(dialog);

      for (const option of action.options) {
        const control = findFakeElement(
          dialog,
          (entry) => entry.dataset.featureActionOptionId === option.id,
        );
        assert.ok(control);
        assert.equal(control.attributes.get('aria-label'), option.label);
        assert.equal(control.parentElement?.textContent, option.sourceText);
        assert.equal(findFakeElements(
          control.parentElement as FakeDomElement,
          (entry) => entry.className === 'runtime-feature-action-option-source',
        ).length, 1);
        assert.equal(findFakeElements(
          control.parentElement as FakeDomElement,
          (entry) => entry.className === 'runtime-feature-action-option-label',
        ).length, 0);
      }
    }
  } finally {
    restore();
  }
});

test('equipped Armor Slot workflows preserve per-armor state, owner isolation, and persistence', async () => {
  const { restore } = installWindow();

  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createArmorSlotIntegrationPackFile()).text()));
    managers.settingsManager.createNewCharacter('Armor Workflow');
    managers.classManager.setPrimaryClass('bard');
    managers.equipmentManager.addArmorToAvailable('gambeson-armor');
    managers.equipmentManager.addArmorToAvailable('chainmail-armor');
    managers.equipmentManager.addItemToAvailable('fixed-armor-repair-kit', 1);
    managers.equipmentManager.addItemToAvailable('dice-armor-repair-kit', 1);
    managers.classFeatureManager.updateProfileCounter('primary', 'markedHitPoints', 2);
    managers.classFeatureManager.updateProfileCounter('primary', 'markedStress', 1);
    managers.classFeatureManager.updateProfileCounter('primary', 'hope', 4);
    managers.classFeatureManager.updateProfileGoldHandfuls('primary', 23);
    managers.effectsManager.applyManualEffect({
      target: CharacterScalarDefinition.RESOURCE_MAX_STRESS.key,
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
      duration: 'permanent',
    });

    managers.equipmentManager.setEquippedArmor('gambeson-armor');
    managers.equipmentManager.markEquippedArmorSlot();
    managers.equipmentManager.markEquippedArmorSlot();
    managers.equipmentManager.setEquippedArmor('chainmail-armor');
    managers.equipmentManager.markEquippedArmorSlot();
    managers.equipmentManager.markEquippedArmorSlot();
    managers.equipmentManager.markEquippedArmorSlot();
    managers.equipmentManager.setEquippedArmor('gambeson-armor');
    assert.equal(managers.equipmentManager.getEquippedArmorSlotReadModel()?.markedSlots, 2);
    managers.equipmentManager.setEquippedArmor('chainmail-armor');
    assert.equal(managers.equipmentManager.getEquippedArmorSlotReadModel()?.markedSlots, 3);

    const profileStateBeforeArmorWorkflow = managers.characterManager.getPlayState();
    const maxArmorTarget = CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key;
    managers.effectsManager.applyManualEffect({
      target: maxArmorTarget,
      operation: 'add',
      amount: { kind: 'fixed', value: 2 },
      duration: 'permanent',
    });
    let sheet = managers.characterSheetManager.getReadModel();
    assert.equal(sheet.resources.armorSlots.maximum, 6);
    assert.match(sheet.resources.armorSlots.maximumDetails.breakdownLines.join('\n'), /\+2 from Manual/u);
    managers.equipmentManager.markEquippedArmorSlot();
    managers.equipmentManager.markEquippedArmorSlot();
    managers.equipmentManager.markEquippedArmorSlot();
    assert.equal(managers.equipmentManager.getEquippedArmorSlotReadModel()?.markedSlots, 6);

    managers.effectsManager.removeManualEffect(maxArmorTarget);
    sheet = managers.characterSheetManager.getReadModel();
    assert.equal(sheet.resources.armorSlots.maximum, 4);
    assert.equal(sheet.resources.armorSlots.marked, 6);
    assert.equal(sheet.resources.armorSlots.maximumDetails.value, 4);
    const stateBeforeRejectedMark = managers.equipmentManager.getEquipmentState();
    managers.equipmentManager.markEquippedArmorSlot();
    assert.deepEqual(managers.equipmentManager.getEquipmentState(), stateBeforeRejectedMark);

    managers.equipmentManager.unequipArmorInPlay();
    const stateWithoutArmor = managers.equipmentManager.getEquipmentState();
    assert.equal(managers.characterSheetManager.getReadModel().resources.armorSlots.maximum, 0);
    managers.equipmentManager.markEquippedArmorSlot();
    managers.equipmentManager.repairEquippedArmorSlots(2);
    managers.equipmentManager.repairAllEquippedArmorSlots();
    assert.deepEqual(managers.equipmentManager.getEquipmentState(), stateWithoutArmor);
    managers.equipmentManager.equipArmorInPlay('chainmail-armor');

    managers.equipmentManager.useItemInPlay('fixed-armor-repair-kit');
    assert.equal(managers.equipmentManager.getEquippedArmorSlotReadModel()?.markedSlots, 4);
    assert.equal(managers.equipmentManager.getEquipmentState().availableArmors[0]?.markedSlots, 2);
    managers.equipmentManager.useItemInPlay('dice-armor-repair-kit');
    const itemRequest = managers.diceResolutionManager.getPendingDiceResultRequest();
    assert.equal(itemRequest?.sourceId, 'dice-armor-repair-kit');
    managers.equipmentManager.completeItemUseDiceResult(itemRequest?.id ?? '', 1);
    assert.equal(managers.equipmentManager.getEquippedArmorSlotReadModel()?.markedSlots, 3);
    assert.equal(managers.equipmentManager.getEquipmentState().availableArmors[0]?.markedSlots, 2);

    const shortRest = managers.restManager.applyRestMove({
      restKind: 'short',
      moveId: 'repair-armor',
    });
    managers.restManager.completeRestDiceResult(shortRest.diceResultRequest?.id ?? '', 1);
    managers.restManager.completeRest({ restKind: 'short' });
    assert.equal(managers.equipmentManager.getEquippedArmorSlotReadModel()?.markedSlots, 1);
    assert.equal(managers.equipmentManager.getEquipmentState().availableArmors[0]?.markedSlots, 2);

    managers.equipmentManager.markEquippedArmorSlot();
    managers.equipmentManager.markEquippedArmorSlot();
    managers.restManager.applyRestMove({ restKind: 'long', moveId: 'repair-all-armor' });
    managers.restManager.completeRest({ restKind: 'long' });
    assert.equal(managers.equipmentManager.getEquippedArmorSlotReadModel()?.markedSlots, 0);
    assert.equal(managers.equipmentManager.getEquipmentState().availableArmors[0]?.markedSlots, 2);
    managers.equipmentManager.markEquippedArmorSlot();
    managers.equipmentManager.markEquippedArmorSlot();

    assert.deepEqual(managers.characterManager.getPlayState(), profileStateBeforeArmorWorkflow);
    assert.equal(
      managers.effectsManager.getActiveEffectsSummaryReadModel().rows.some((row) => (
        row.type === 'manual_modifier'
        && row.target === CharacterScalarDefinition.RESOURCE_MAX_STRESS.key
      )),
      true,
    );
    const evasionBeforeExport = managers.derivedDataManager.getScalarBreakdown(
      CharacterScalarDefinition.COMBAT_EVASION.key,
    );
    assert.equal(
      evasionBeforeExport.contributions.some((entry) => entry.sourceId === 'chainmail-armor'),
      true,
    );

    const exported = managers.settingsManager.exportCurrentCharacter();
    const imported = (await createFixtureManagers());
    await acceptFixturePack(imported.packManager, JSON.parse(await (createArmorSlotIntegrationPackFile()).text()));
    await imported.settingsManager.importCharacterFromFile(createCharacterFile(exported.content));

    assert.deepEqual(imported.equipmentManager.getEquipmentState().availableArmors, [
      { armorId: 'gambeson-armor', markedSlots: 2 },
      { armorId: 'chainmail-armor', markedSlots: 2 },
    ]);
    assert.equal(imported.equipmentManager.getEquipmentState().equipped.armorId, 'chainmail-armor');
    assert.deepEqual(imported.characterManager.getPlayState(), profileStateBeforeArmorWorkflow);
    assert.equal(
      imported.effectsManager.getActiveEffectsSummaryReadModel().rows.some((row) => (
        row.type === 'manual_modifier'
        && row.target === CharacterScalarDefinition.RESOURCE_MAX_STRESS.key
      )),
      true,
    );
    assert.equal(
      imported.derivedDataManager.getDerivedScalarValue(CharacterScalarDefinition.RESOURCE_MAX_STRESS.key),
      managers.derivedDataManager.getDerivedScalarValue(CharacterScalarDefinition.RESOURCE_MAX_STRESS.key),
    );
    assert.equal(
      imported.derivedDataManager.getScalarBreakdown(CharacterScalarDefinition.COMBAT_EVASION.key)
        .contributions.some((entry) => entry.sourceId === 'chainmail-armor'),
      true,
    );
    const importedArmorSlots = imported.characterSheetManager.getReadModel().resources.armorSlots;
    assert.equal(importedArmorSlots.marked, 2);
    assert.equal(importedArmorSlots.maximum, 4);
    assert.equal(importedArmorSlots.maximumDetails.value, 4);
    assert.equal(importedArmorSlots.readOnly, false);
  } finally {
    restore();
  }
});

test('new Ranger Companion setup, isolated play state, persistence, and character PDF compose through real owners', async () => {
  const { restore, body } = installFakeDocument();
  const previousWindow = Reflect.get(globalThis, 'window');
  const previousPrint = Reflect.get(globalThis, 'print');
  let printCalls = 0;
  Reflect.set(globalThis, 'window', {
    localStorage:(previousWindow as {localStorage:Storage}).localStorage,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    setTimeout: () => 1,
    clearTimeout: () => undefined,
  });
  Reflect.set(globalThis, 'print', () => { printCalls += 1; });

  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    managers.settingsManager.createNewCharacter('Persistent Ranger');
    managers.classManager.setPrimaryClass('ranger');
    managers.classManager.setPrimarySubclass('beastbound');
    const companionId = 'ranger-companion';
    const setup = managers.classFeatureManager.getSetupState(companionId);
    assert.ok(setup);
    const setupValues = Object.fromEntries(setup.setupFields.filter((field) => !field.readOnly).map((field) => [
      field.id,
      field.semanticRole === 'identityName'
        ? 'Ash'
        : field.options[0] ?? `Release ${field.label}`,
    ]));
    const completed = managers.classFeatureManager.saveProfileSetupDraft({
      profileId: companionId,
      setupValues,
      scalarStepChoices: [],
    });
    assert.equal(completed.setupComplete, true);
    managers.notesManager.setDescription(companionId, 'A watchful release companion.');

    const primaryStress = managers.classFeatureManager.getPrimaryProfilePlayState().markedStress;
    managers.classFeatureManager.updateProfileCounter(companionId, 'markedStress', 1);
    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().markedStress, primaryStress);
    assert.equal(
      managers.classFeatureManager.getAttachedProfileReadModels()
        .find((profile) => profile.profileId === companionId)?.counters[0]?.value,
      1,
    );

    managers.levelingManager.setLevel(2, managers.packManager.getLevelingPackReadModel().tiers);
    managers.levelingManager.setCompanionTrainingBoxSelected(
      'ranger-companion:creature-comfort',
      'companion-training:ranger-companion:creature-comfort:1',
      true,
    );
    const action = managers.effectsManager.getFeatureActionsReadModel(companionId).actions.find((entry) => (
      entry.actionId === 'creature-comfort'
    ));
    assert.ok(action);
    managers.effectsManager.activateFeatureAction({
      sourceKind: action.sourceKind,
      sourceId: action.sourceId,
      actionId: action.actionId,
      profileId: action.profileId,
      selections: [{ optionId: 'clear-stress' }],
    });
    assert.equal(
      managers.classFeatureManager.getAttachedProfileReadModels()
        .find((profile) => profile.profileId === companionId)?.counters[0]?.value,
      0,
    );
    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().markedStress, primaryStress);

    const exported = managers.settingsManager.exportCurrentCharacter();
    const imported = (await createFixtureManagers());
    await acceptFixturePack(imported.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    await imported.settingsManager.importCharacterFromFile(createCharacterFile(exported.content));
    assert.equal(imported.classFeatureManager.getSetupState(companionId)?.setupComplete, true);
    assert.equal(imported.notesManager.getNotes(companionId).description, 'A watchful release companion.');
    assert.equal(imported.classFeatureManager.getPrimaryProfilePlayState().markedStress, primaryStress);
    assert.equal(
      imported.classFeatureManager.getAttachedProfileReadModels()
        .find((profile) => profile.profileId === companionId)?.counters[0]?.value,
      0,
    );
    assert.equal(
      imported.effectsManager.getFeatureActionsReadModel(companionId).actions
        .find((entry) => entry.actionId === action.actionId)?.remainingUses,
      0,
    );

    const settings = createSettingsMessage(
      SETTINGS_VIEW,
      imported,
      '',
      () => undefined,
    ) as unknown as FakeDomElement;
    const pdfButton = findFakeElement(settings, (entry) => (
      entry.tagName === 'button' && entry.textContent === 'Export Character Sheet PDF'
    ));
    assert.ok(pdfButton);
    assert.equal(findFakeElement(settings, (entry) => /Export Companion PDF/u.test(entry.textContent)), null);
    pdfButton.click();
    const printTarget = findFakeElement(
      body,
      (entry) => entry.attributes.get('aria-label') === 'Printable character sheet',
    );
    assert.ok(printTarget);
    assert.equal(printTarget.children.at(-1)?.className, 'runtime-attached-profile-print-page');
    assert.match(printTarget.children.at(-1)?.textContent ?? '', /Ranger Companion.*Ash.*Companion Stress.*Active Weapon/su);
    assert.equal(printCalls, 1);
  } finally {
    restore();
    if (typeof previousWindow === 'undefined') Reflect.deleteProperty(globalThis, 'window');
    else Reflect.set(globalThis, 'window', previousWindow);
    if (typeof previousPrint === 'undefined') Reflect.deleteProperty(globalThis, 'print');
    else Reflect.set(globalThis, 'print', previousPrint);
  }
});

test('Intelligent moves pending indication from Leveling to exact-profile Experiences until resolution', async () => {
  const managers = (await createFixtureManagers());
  await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
  managers.settingsManager.createNewCharacter('Companion Indicators');
  managers.characterManager.replaceClassState({
    primary: { slot: 'primary', source: 'base', classId: 'ranger', subclassId: 'beastbound' },
    secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
  });
  managers.experiencesManager.createExperience({ profileId: 'primary', name: 'Navigator' });
  managers.experiencesManager.createExperience({ profileId: 'primary', name: 'Scholar' });
  const first = managers.experiencesManager.createExperience({ profileId: 'ranger-companion', name: 'Scout' });
  managers.experiencesManager.createExperience({ profileId: 'ranger-companion', name: 'Guardian' });
  managers.levelingManager.setLevel(2, managers.packManager.getLevelingPackReadModel().tiers);
  const primaryRequest = managers.experiencesManager.getPendingNewExperienceRequests('primary')[0]!;
  managers.experiencesManager.resolveNewExperienceRequest(primaryRequest.id, {
    profileId: 'primary',
    name: 'Veteran',
  });
  const companionGrant = managers.experiencesManager.getPendingNewExperienceRequests('ranger-companion')[0]!;
  managers.experiencesManager.resolveNewExperienceRequest(companionGrant.id, {
    profileId: 'ranger-companion',
    name: 'Seasoned Scout',
  });
  assert.equal(managers.levelingManager.missingRequirementIds.includes('leveling.companion-training'), true, 'training starts pending');
  assert.equal(managers.experiencesManager.missingRequirementIds.includes('experiences.pending-grants'), false, 'Experiences starts complete');

  managers.levelingManager.setCompanionTrainingBoxSelected(
    'ranger-companion:intelligent',
    'companion-training:ranger-companion:intelligent:1',
    true,
  );
  assert.equal(managers.levelingManager.missingRequirementIds.includes('leveling.companion-training'), false, 'training completes');
  assert.equal(managers.experiencesManager.missingRequirementIds.includes('experiences.pending-grants'), true, 'Intelligent creates pending Experience work');
  const request = managers.experiencesManager.getPendingExperienceBonusRequests('ranger-companion')[0]!;
  managers.experiencesManager.toggleExperienceBonusSelection('ranger-companion', request.request.id, first.id);
  managers.experiencesManager.resolveExperienceBonusRequest('ranger-companion', request.request.id);
  assert.equal(managers.experiencesManager.missingRequirementIds.includes('experiences.pending-grants'), false);
  assert.equal(managers.levelingManager.missingRequirementIds.includes('leveling.companion-training'), false);
  const intelligentRow = managers.effectsManager.getActiveEffectsSummaryReadModel().rows.find((row) => (
    row.id.includes(request.request.id)
  ));
  assert.equal(intelligentRow?.targetProfileId, 'ranger-companion');
  assert.equal(intelligentRow?.targetLabel, 'Scout');
  assert.equal(intelligentRow?.name, 'Intelligent');

  managers.levelingManager.setCompanionTrainingBoxSelected(
    'ranger-companion:intelligent',
    'companion-training:ranger-companion:intelligent:1',
    false,
  );
  assert.equal(managers.levelingManager.missingRequirementIds.includes('leveling.companion-training'), true);
  assert.equal(managers.experiencesManager.missingRequirementIds.includes('experiences.pending-grants'), false);
  assert.equal(managers.derivedDataManager.getSnapshot().contributions.some((entry) => (
    entry.requestId === request.request.id
  )), false, 'unchecking Intelligent removes its resolved exact-source contribution');
  assert.equal(managers.effectsManager.getActiveEffectsSummaryReadModel().rows.some((row) => (
    row.id === intelligentRow?.id
  )), false, 'unchecking Intelligent removes only its active summary row');
});

test('Vicious replays one exact Companion scalar batch across repeated choices, import, and rollback', async () => {
  const managers = (await createFixtureManagers());
  await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
  managers.settingsManager.createNewCharacter('Companion Scalar Steps');
  managers.characterManager.replaceClassState({
    primary: { slot: 'primary', source: 'base', classId: 'ranger', subclassId: 'beastbound' },
    secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
  });
  managers.levelingManager.setLevel(7, managers.packManager.getLevelingPackReadModel().tiers);

  const companionId = 'ranger-companion';
  const selectTraining = (optionId: string, boxNumber = 1) => {
    managers.levelingManager.setCompanionTrainingBoxSelected(
      `ranger-companion:${optionId}`,
      `companion-training:ranger-companion:${optionId}:${boxNumber}`,
      true,
    );
  };
  selectTraining('vicious', 1);
  selectTraining('vicious', 2);
  selectTraining('vicious', 3);
  selectTraining('resilient');
  selectTraining('aware');
  selectTraining('light-in-the-dark');

  const initialRows = managers.classFeatureManager.getSetupState(companionId)?.scalarStepRequests ?? [];
  assert.equal(initialRows.length, 3);
  assert.deepEqual(initialRows.map((row) => row.status), ['pending', 'pending', 'pending']);
  const saveCompanionDraft = (scalarStepChoices: Array<{ requestId: string; choiceId: string }>) => {
    const state = managers.classFeatureManager.getSetupState(companionId)!;
    managers.classFeatureManager.saveProfileSetupDraft({
      profileId: companionId,
      setupValues: Object.fromEntries(state.setupFields.filter((field) => !field.readOnly).map((field) => [
        field.id,
        field.value || field.options[0] || `Completed ${field.label}`,
      ])),
      scalarStepChoices,
    });
  };
  const firstChoices = [
    { requestId: initialRows[0]!.requestId, choiceId: 'damage-die' },
    { requestId: initialRows[1]!.requestId, choiceId: 'damage-die' },
    { requestId: initialRows[2]!.requestId, choiceId: 'range' },
  ];
  saveCompanionDraft(firstChoices);
  const repeatedEvents: string[] = [];
  managers.eventBus.on('character:changed', () => repeatedEvents.push('character'));
  managers.eventBus.on('derived-data:requests-changed', () => repeatedEvents.push('requests'));
  managers.eventBus.on('derived-data:contributions-changed', () => repeatedEvents.push('contributions'));
  managers.eventBus.on('derived-data:values-changed', () => repeatedEvents.push('values'));
  saveCompanionDraft(firstChoices);
  assert.deepEqual(repeatedEvents, [], 'an identical full owner save emits no feedback-loop events');

  assert.equal(managers.derivedDataManager.getDerivedScalarValue(
    CharacterScalarDefinition.COMBAT_DAMAGE_DIE_SIZE.key,
    companionId,
  ), 10);
  assert.equal(managers.derivedDataManager.getDerivedScalarValue(
    CharacterScalarDefinition.COMBAT_ATTACK_RANGE_STEP.key,
    companionId,
  ), 1);
  assert.equal(managers.derivedDataManager.getDerivedScalarValue(
    CharacterScalarDefinition.RESOURCE_MAX_STRESS.key,
    companionId,
  ), 4, 'Resilient is Companion-scoped');
  assert.equal(managers.derivedDataManager.getDerivedScalarValue(
    CharacterScalarDefinition.COMBAT_EVASION.key,
    companionId,
  ), 12, 'Aware is Companion-scoped');
  assert.equal(managers.derivedDataManager.getDerivedScalarValue(
    CharacterScalarDefinition.RESOURCE_MAX_HOPE.key,
  ), 7, 'Light in the Dark is primary-scoped');

  const trainingSummary = managers.effectsManager.getActiveEffectsSummaryReadModel().rows.filter((row) => (
    row.name === 'Vicious' || row.name === 'Resilient' || row.name === 'Aware' || row.name === 'Light in the Dark'
  ));
  assert.deepEqual(trainingSummary.map((row) => [row.name, row.targetProfileId]).sort(), [
    ['Aware', companionId],
    ['Light in the Dark', 'primary'],
    ['Resilient', companionId],
    ['Vicious', companionId],
    ['Vicious', companionId],
  ]);

  const scalarBatch = managers.derivedDataManager.getSnapshot().contributions.filter((entry) => (
    entry.profileId === companionId
    && entry.sourceSystem === 'class-feature'
    && entry.requestKind === 'scalar-step'
  ));
  assert.deepEqual(
    scalarBatch.map((entry) => [entry.target, entry.operation, entry.amount]).sort(),
    [
      [CharacterScalarDefinition.COMBAT_ATTACK_RANGE_STEP.key, 'set', { kind: 'fixed', value: 1 }],
      [CharacterScalarDefinition.COMBAT_DAMAGE_DIE_SIZE.key, 'set', { kind: 'fixed', value: 10 }],
    ],
  );

  saveCompanionDraft([
    { requestId: initialRows[0]!.requestId, choiceId: 'range' },
    { requestId: initialRows[1]!.requestId, choiceId: 'damage-die' },
    { requestId: initialRows[2]!.requestId, choiceId: 'range' },
  ]);
  assert.equal(managers.derivedDataManager.getDerivedScalarValue(
    CharacterScalarDefinition.COMBAT_DAMAGE_DIE_SIZE.key,
    companionId,
  ), 8, 'changing an earlier choice replays the whole batch');
  assert.equal(managers.derivedDataManager.getDerivedScalarValue(
    CharacterScalarDefinition.COMBAT_ATTACK_RANGE_STEP.key,
    companionId,
  ), 2);

  const exported = managers.settingsManager.exportCurrentCharacter();
  const imported = (await createFixtureManagers());
  await acceptFixturePack(imported.packManager, JSON.parse(await (createRuntimePackFile()).text()));
  await imported.settingsManager.importCharacterFromFile(createCharacterFile(exported.content));
  assert.deepEqual(
    imported.classFeatureManager.getSetupState(companionId)?.scalarStepRequests.map((row) => row.selectedChoiceId),
    ['range', 'damage-die', 'range'],
    'only closed choice identities survive import and reconstruct from the active pack',
  );
  assert.equal(imported.derivedDataManager.getDerivedScalarValue(
    CharacterScalarDefinition.COMBAT_DAMAGE_DIE_SIZE.key,
    companionId,
  ), 8);
  assert.equal(imported.derivedDataManager.getDerivedScalarValue(
    CharacterScalarDefinition.COMBAT_ATTACK_RANGE_STEP.key,
    companionId,
  ), 2);
  assert.deepEqual(imported.effectsManager.getActiveEffectsSummaryReadModel().rows.filter((row) => (
    row.name === 'Vicious'
  )).map((row) => row.targetProfileId), [companionId, companionId]);

  imported.levelingManager.setLevel(1, imported.packManager.getLevelingPackReadModel().tiers);
  assert.equal(imported.classFeatureManager.getSetupState(companionId)?.scalarStepRequests.length, 0);
  assert.equal(imported.derivedDataManager.getDerivedScalarValue(
    CharacterScalarDefinition.COMBAT_DAMAGE_DIE_SIZE.key,
    companionId,
  ), 6);
  assert.equal(imported.derivedDataManager.getDerivedScalarValue(
    CharacterScalarDefinition.COMBAT_ATTACK_RANGE_STEP.key,
    companionId,
  ), 0);
  assert.equal(imported.derivedDataManager.getSnapshot().contributions.some((entry) => (
    entry.sourceSystem === 'class-feature' && entry.requestKind === 'scalar-step'
  )), false);
  assert.equal(imported.effectsManager.getActiveEffectsSummaryReadModel().rows.some((row) => (
    row.name === 'Vicious'
  )), false);
});

test('Creature Comfort follows selected-source use, import, rest, deselection, and level rollback lifecycle', async () => {
  const managers = (await createFixtureManagers());
  await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
  managers.settingsManager.createNewCharacter('Creature Comfort Lifecycle');
  managers.characterManager.replaceClassState({
    primary: { slot: 'primary', source: 'base', classId: 'ranger', subclassId: 'beastbound' },
    secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
  });
  const tiers = managers.packManager.getLevelingPackReadModel().tiers;
  managers.levelingManager.setLevel(2, tiers);
  const optionId = 'ranger-companion:creature-comfort';
  const boxId = 'companion-training:ranger-companion:creature-comfort:1';
  managers.levelingManager.setCompanionTrainingBoxSelected(optionId, boxId, true);
  const action = managers.effectsManager.getFeatureActionsReadModel('ranger-companion').actions.find((entry) => (
    entry.actionId === 'creature-comfort'
  ));
  assert.ok(action);
  assert.equal(action.recharge, 'next_rest');
  const hopeBefore = managers.classFeatureManager.getPrimaryProfilePlayState().hope;
  managers.effectsManager.activateFeatureAction({
    sourceKind: action.sourceKind, sourceId: action.sourceId, actionId: action.actionId,
    profileId: action.profileId, selections: [{ optionId: 'gain-hope' }],
  });
  assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().hope, hopeBefore + 1);
  assert.equal(managers.effectsManager.getFeatureActionsReadModel('ranger-companion').actions.find((entry) => (
    entry.actionId === action.actionId
  ))?.remainingUses, 0);
  managers.effectsManager.endFeatureAction({
    sourceKind: action.sourceKind, sourceId: action.sourceId, actionId: action.actionId, profileId: action.profileId,
  });
  managers.restManager.completeRest({ restKind: 'short' });
  assert.equal(managers.effectsManager.getFeatureActionsReadModel('ranger-companion').actions.find((entry) => (
    entry.actionId === action.actionId
  ))?.remainingUses, 1);
  managers.effectsManager.activateFeatureAction({
    sourceKind: action.sourceKind, sourceId: action.sourceId, actionId: action.actionId,
    profileId: action.profileId, selections: [{ optionId: 'gain-hope' }],
  });

  const exported = managers.settingsManager.exportCurrentCharacter();
  const imported = (await createFixtureManagers());
  await acceptFixturePack(imported.packManager, JSON.parse(await (createRuntimePackFile()).text()));
  await imported.settingsManager.importCharacterFromFile(createCharacterFile(exported.content));
  const restored = imported.effectsManager.getFeatureActionsReadModel('ranger-companion').actions.find((entry) => (
    entry.actionId === action.actionId
  ));
  assert.equal(restored?.remainingUses, 0);

  imported.levelingManager.setCompanionTrainingBoxSelected(optionId, boxId, false);
  assert.equal(imported.effectsManager.getFeatureActionsReadModel('ranger-companion').actions.some((entry) => (
    entry.actionId === action.actionId
  )), false);
  imported.levelingManager.setCompanionTrainingBoxSelected(optionId, boxId, true);
  assert.equal(imported.effectsManager.getFeatureActionsReadModel('ranger-companion').actions.some((entry) => (
    entry.actionId === action.actionId
  )), true);
  imported.levelingManager.setLevel(1, tiers);
  assert.equal(imported.effectsManager.getFeatureActionsReadModel('ranger-companion').actions.some((entry) => (
    entry.actionId === action.actionId
  )), false);
});

test('tier achievement immediately grants independent Character and Companion Experience work', async () => {
  const managers = (await createFixtureManagers());
  await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
  managers.settingsManager.createNewCharacter('Companion Experience Grants');
  managers.characterManager.replaceClassState({
    primary: { slot: 'primary', source: 'base', classId: 'ranger', subclassId: 'beastbound' },
    secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
  });
  managers.experiencesManager.createExperience({ profileId: 'primary', name: 'Scout' });
  managers.experiencesManager.createExperience({ profileId: 'primary', name: 'Navigator' });

  managers.levelingManager.setLevel(2, managers.packManager.getLevelingPackReadModel().tiers);
  assert.equal(managers.experiencesManager.getCounters('primary').pendingRequests, 1);
  assert.equal(managers.experiencesManager.getCounters('ranger-companion').pendingRequests, 1);

  const primaryRequest = managers.experiencesManager.getPendingNewExperienceRequests('primary')[0];
  assert.ok(primaryRequest);
  managers.experiencesManager.resolveNewExperienceRequest(primaryRequest.id, {
    profileId: 'primary', name: 'Pathfinder',
  });
  assert.equal(managers.experiencesManager.getCounters('primary').pendingRequests, 0);
  assert.equal(managers.experiencesManager.getCounters('ranger-companion').pendingRequests, 1);

  const requestIdentities = managers.derivedDataManager.getSnapshot().requests
    .filter((request) => request.requestKind === 'new-experience' && request.appliedAtLevel === 2)
    .map((request) => ({ id: request.id, sourceId: request.sourceId, profileId: request.profileId, status: request.status }))
    .sort((left, right) => left.profileId.localeCompare(right.profileId));
  assert.equal(requestIdentities.find((request) => request.profileId === 'primary')?.status, 'resolved');
  assert.equal(requestIdentities.find((request) => request.profileId === 'ranger-companion')?.status, 'pending');

  const exported = managers.settingsManager.exportCurrentCharacter();
  const imported = (await createFixtureManagers());
  await acceptFixturePack(imported.packManager, JSON.parse(await (createRuntimePackFile()).text()));
  await imported.settingsManager.importCharacterFromFile(createCharacterFile(exported.content));
  assert.deepEqual(imported.derivedDataManager.getSnapshot().requests
    .filter((request) => request.requestKind === 'new-experience' && request.appliedAtLevel === 2)
    .map((request) => ({ id: request.id, sourceId: request.sourceId, profileId: request.profileId, status: request.status }))
    .sort((left, right) => left.profileId.localeCompare(right.profileId)), requestIdentities);
  assert.equal(imported.experiencesManager.getCounters('primary').pendingRequests, 0);
  assert.equal(imported.experiencesManager.getCounters('ranger-companion').pendingRequests, 1);

  imported.levelingManager.setLevel(3, imported.packManager.getLevelingPackReadModel().tiers);
  assert.deepEqual(imported.derivedDataManager.getSnapshot().requests
    .filter((request) => request.requestKind === 'new-experience' && request.appliedAtLevel === 2)
    .map((request) => ({ id: request.id, sourceId: request.sourceId, profileId: request.profileId, status: request.status }))
    .sort((left, right) => left.profileId.localeCompare(right.profileId)), requestIdentities);
});

test('Companion training checkbox rerender preserves focused selection and section scroll', async () => {
  const { restore } = installFakeDocument();
  const previousHtmlInputElement = Reflect.get(globalThis, 'HTMLInputElement');
  Reflect.set(globalThis, 'HTMLInputElement', FakeDomElement);

  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    managers.settingsManager.createNewCharacter('Companion Training Focus');
    managers.classManager.setPrimaryClass('ranger');
    managers.classManager.setPrimarySubclass('beastbound');
    managers.levelingManager.setLevel(2, managers.packManager.getLevelingPackReadModel().tiers);

    const root = document.createElement('div') as unknown as FakeDomElement;
    createAppShell(root as unknown as HTMLElement, { managers });
    const levelingTab = findFakeElement(root, (entry) => entry.dataset.viewId === 'leveling');
    assert.ok(levelingTab);
    levelingTab.click();

    const card = findFakeElement(root, (entry) => entry.className.split(/\s+/u).includes('companion-training-card'));
    const row = card && findFakeElement(card, (entry) => entry.dataset.optionId === 'ranger-companion:intelligent');
    const input = row && findFakeElement(row, (entry) => entry.tagName === 'input');
    assert.ok(card);
    assert.ok(input);
    card.scrollTop = 73;
    input.focus();
    input.checked = true;
    input.dispatchEvent('change');

    const rerenderedCard = findFakeElement(root, (entry) => entry.className.split(/\s+/u).includes('companion-training-card'));
    const rerenderedRow = rerenderedCard && findFakeElement(
      rerenderedCard,
      (entry) => entry.dataset.optionId === 'ranger-companion:intelligent',
    );
    const rerenderedInput = rerenderedRow && findFakeElement(rerenderedRow, (entry) => entry.tagName === 'input');
    assert.ok(rerenderedCard);
    assert.ok(rerenderedInput);
    assert.notEqual(rerenderedInput, input, 'character change replaces the rendered checkbox');
    assert.equal(rerenderedInput.checked, true);
    assert.equal(rerenderedCard.scrollTop, 73);
    assert.equal(Reflect.get(document, 'activeElement'), rerenderedInput);
  } finally {
    if (typeof previousHtmlInputElement === 'undefined') {
      Reflect.deleteProperty(globalThis, 'HTMLInputElement');
    } else {
      Reflect.set(globalThis, 'HTMLInputElement', previousHtmlInputElement);
    }
    restore();
  }
});

test('attached module navigation renders direct sheets, follows active sources, and preserves selection focus and scroll through owner refresh', async () => {
  const { restore, body } = installFakeDocument();
  Reflect.set(document, 'scrollingElement', body);
  const previousHtmlInputElement = Reflect.get(globalThis, 'HTMLInputElement');
  Reflect.set(globalThis, 'HTMLInputElement', FakeDomElement);
  try {
    const pack = cloneRuntimePack();
    assert.ok(Array.isArray(pack.externalRulesSections));
    const linkedSubclass=(pack.subclasses as Array<{id:string;foundationFeatureText:string}>).find(row=>row.id==='beastbound')!;linkedSubclass.foundationFeatureText+=' Field rules';
    for (const id of ['field-reference-a', 'field-reference-b']) {
      pack.externalRulesSections.push({ id, kind: 'rulesReference', name: `Field rules ${id}`, text: `Rules for ${id}.`,
        sourceLink: { sourceKind: 'subclassFoundation', sourceId: 'beastbound', referenceText: 'Field rules', externalSectionId: id },
      });
    }
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createPackFile(JSON.stringify(pack))).text()));
    managers.settingsManager.createNewCharacter('Attached shell');
    managers.classManager.setPrimaryClass('ranger');
    managers.classManager.setPrimarySubclass('beastbound');
    const root = document.createElement('div') as unknown as FakeDomElement;
    createAppShell(root as unknown as HTMLElement, { managers });
    const tab = findFakeElement(root, (element) => element.dataset.viewId === 'class-features');
    assert.ok(tab);
    assert.equal(tab.textContent, 'Companion');
    tab.click();
    let selector = findFakeElement(root, (element) => element.dataset.role === 'class-feature-module-selector');
    const content = findFakeElement(root, (element) => element.className === 'content-panel');
    assert.ok(selector);
    assert.ok(content);
    assert.doesNotMatch(content.textContent, /STEP\s+\d/u);
    const companionTabs = findFakeElements(root, (element) => element.attributes.get('role') === 'tab'
      && ['Sheet', 'Companion Info'].includes(element.textContent));
    assert.deepEqual(companionTabs, []);
    assert.ok(findFakeElement(root, (element) => element.className.includes('runtime-sheet-card')));
    assert.match(content.textContent, /Companion Stress.*Active Weapon/s);
    managers.classFeatureManager.updateProfileCounter('ranger-companion', 'markedStress', 1);
    assert.deepEqual(findFakeElements(root, (element) => element.attributes.get('role') === 'tab'
      && ['Sheet', 'Companion Info'].includes(element.textContent)), []);
    assert.match(content.textContent, /Companion Stress.*Active Weapon/s);
    selector = findFakeElement(root, (element) => element.dataset.role === 'class-feature-module-selector');
    assert.ok(selector);
    const before = managers.characterManager.getSnapshot();
    selector.value = 'field-reference-b';
    selector.dispatchEvent('change');
    assert.deepEqual(managers.characterManager.getSnapshot(), before, 'selection is presentation-only');
    selector.focus();
    selector.scrollTop = 45;
    selector.scrollLeft = 12;
    body.scrollTop = 280;
    body.scrollLeft = 17;
    managers.classFeatureManager.updateProfileCounter('ranger-companion', 'markedStress', 2);
    const refreshed = findFakeElement(root, (element) => element.dataset.role === 'class-feature-module-selector');
    assert.ok(refreshed);
    assert.notEqual(refreshed, selector);
    assert.equal(refreshed.value, 'field-reference-b');
    assert.equal(document.activeElement, refreshed);
    assert.equal(refreshed.scrollTop, 45);
    assert.equal(refreshed.scrollLeft, 12);
    assert.equal(body.scrollTop, 280);
    assert.equal(body.scrollLeft, 17);
    assert.match(content.textContent, /Rules for field-reference-b/);
    managers.classManager.setPrimaryClass('druid');
    managers.classManager.setPrimarySubclass('warden-of-renewal');
    assert.equal(findFakeElement(root, (element) => element.dataset.viewId === 'class-features'), null);
    assert.equal(findFakeElement(root, (element) => element.className === 'class-feature-view'), null);
    assert.equal(managers.classFeatureManager.getStandaloneModuleReadModel().modules.length, 0);
    assert.ok(managers.classFeatureManager.getAlternateFormReadModels().length > 0);
  } finally {
    if (typeof previousHtmlInputElement === 'undefined') Reflect.deleteProperty(globalThis, 'HTMLInputElement');
    else Reflect.set(globalThis, 'HTMLInputElement', previousHtmlInputElement);
    restore();
  }
});

test('fresh SRD2 owner integration saves and restores Transformation, primary advancement and effective granted equipment', async () => {
  const { restore } = installWindow();
  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (Object.assign(createRuntimePackFile(), { size: 895933, lastModified: 1 })).text()));
    managers.settingsManager.createNewCharacter('Phase11');
    managers.classManager.setPrimaryClass('brawler');
    managers.classManager.setPrimarySubclass('juggernaut');
    managers.heritageManager.setTransformation('ghost');
    const question = managers.packManager.getHeritagePackReadModel().transformations.find((row) => row.id === 'ghost')!.questions[0];
    managers.notesManager.upsertBackgroundAnswer('primary', { id: question.id, prompt: question.text, answer: 'Remembered history' });
    const scalar = CharacterScalarDefinition.CLASS_COMBO_DIE_SIZE.key;
    assert.equal(managers.derivedDataManager.getDerivedScalarValue(scalar), 4);
    const tiers = managers.packManager.getLevelingPackReadModel().tiers;
    const selectStep = (owner: AppManagers, tierNumber: number, selected: boolean) => {
      const tier = owner.levelingManager.getLevelingViewModel().tiers.find((row) => row.tier === tierNumber)!;
      const option = tier.options.find((row) => row.choice)!;
      owner.levelingManager.setOptionBoxSelected(tiers, tier, option, option.bundles[0].boxes[0].id, selected);
    };
    managers.levelingManager.setLevel(2, tiers);
    selectStep(managers, 2, true);
    managers.levelingManager.setLevel(5, tiers);
    selectStep(managers, 3, true);
    assert.equal(managers.derivedDataManager.getDerivedScalarValue(scalar), 8);
    assert.equal(managers.equipmentManager.getSelectedEquipmentSummary().primaryWeapon?.id, 'brawlers-strike');
    assert.deepEqual(managers.equipmentManager.getEquipmentState().availableWeaponIds, []);
    const saved = managers.settingsManager.exportCurrentCharacter();
    const restored = (await createFixtureManagers());
    assert.equal(restored.heritageManager.getSelectedTransformationId(), 'ghost');
    assert.equal(restored.derivedDataManager.getDerivedScalarValue(scalar), 8);
    assert.equal(restored.equipmentManager.getSelectedEquipmentSummary().primaryWeapon?.id, 'brawlers-strike');
    assert.equal(restored.notesManager.getNotes('primary').backgroundAnswers[0].answer, 'Remembered history');
    await restored.settingsManager.importCharacterFromFile(createCharacterFile(saved.content));
    assert.equal(restored.derivedDataManager.getDerivedScalarValue(scalar), 8);
    selectStep(restored, 2, false);
    assert.equal(restored.derivedDataManager.getDerivedScalarValue(scalar), 6);
    restored.levelingManager.setLevel(2, tiers);
    assert.equal(restored.derivedDataManager.getDerivedScalarValue(scalar), 4);
    restored.equipmentManager.addWeaponToAvailable('broadsword');
    restored.equipmentManager.equipWeaponInPlay('broadsword');
    assert.equal(restored.equipmentManager.getSelectedEquipmentSummary().primaryWeapon?.id, 'broadsword');
    assert.equal(restored.derivedDataManager.getSnapshot().contributions.some((row) => row.sourceId === 'brawlers-strike'), false);
    restored.equipmentManager.unequipWeaponInPlay('broadsword');
    assert.equal(restored.derivedDataManager.getSnapshot().contributions.filter((row) => row.sourceId === 'brawlers-strike').length, 1);
    const strike = restored.characterSheetManager.getReadModel().equipment.activeWeapons[0];
    assert.equal(strike.damageDisplay, '2d8+2d6 Physical');
    assert.equal(restored.characterSheetManager.getReadModel().features.heritageFeatures.some((row) => row.sourceKind === 'transformation'), true);
    restored.heritageManager.setTransformation(null);
    assert.equal(restored.notesManager.getNotes('primary').backgroundAnswers[0].answer, 'Remembered history');
  } finally { restore(); }
});
test('C7 old profile ingestion and safe inspection compose with existing consumable dice ownership',async()=>{
 const {restore}=installWindow();try{
 const managers=(await createFixtureManagers());await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));managers.settingsManager.createNewCharacter('Compatibility workflow');managers.classManager.setPrimaryClass('guardian');
 const old=JSON.parse(managers.settingsManager.exportCurrentCharacter().content);for(const p of old.runtime.profiles){delete p.baseValues['combat.action_roll'];delete p.baseValues['combat.reaction_roll'];}
 await managers.settingsManager.importCharacterFromFile(createCharacterFile(JSON.stringify(old)));
 assert.equal(managers.characterManager.getBaseScalarValue('combat.action_roll'),0);assert.equal(managers.characterManager.getBaseScalarValue('combat.reaction_roll'),0);
 const before=managers.characterManager.getSnapshot().document;
 const plan=managers.enhancementManager.inspectEnhancementTemplateRecords([{id:'scoped',duration:{kind:'while_equipped'},effects:[{type:'modifier',target:'combat.damage',operation:'add',amount:{kind:'fixed',value:1},scope:'primary_weapon_attack'}]}]);
 assert.deepEqual(plan.scalarRecords,[]);assert.equal(plan.inspectionOnlyRecords.length,1);assert.deepEqual(managers.characterManager.getSnapshot().document,before);
 managers.equipmentManager.addItemToAvailable('minor-health-potion',1);managers.classFeatureManager.updateProfileCounter('primary','markedHitPoints',4);managers.equipmentManager.useItemInPlay('minor-health-potion');const request=managers.diceResolutionManager.getPendingDiceResultRequest();assert.ok(request);managers.equipmentManager.completeItemUseDiceResult(request.id,2);assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().markedHitPoints,2);assert.equal(managers.equipmentManager.getEquipmentState().availableItems.find(x=>x.itemId==='minor-health-potion')?.quantity,0);
 }finally{restore();}
});

test('C8E isolated candidate owners preserve chosen Spellcast trait through saved identity and vault cleanup', async () => {
  const { CharacterManager } = await import('../../../src/app/managers/CharacterManager.ts');
  const { DerivedDataManager } = await import('../../../src/app/managers/DerivedDataManager.ts');
  const { ClassManager } = await import('../../../src/app/managers/ClassManager.ts');
  const { DomainCardsManager } = await import('../../../src/app/managers/DomainCardsManager.ts');
  const { EffectsManager } = await import('../../../src/app/managers/EffectsManager.ts');
  const { createAppEventBus } = await import('../../../src/app/events/createAppEventBus.ts');
  const { readClassPackReadModel } = await import('../../../src/app/packReadModels.ts');
  const { restore } = installWindow();
  try {
    const eventBus = createAppEventBus();
    const character = new CharacterManager({ eventBus });
    character.createNewCharacter('Isolated candidate', { id: 'candidate', name: 'Candidate', version: '1',
      description: '', source: { kind: 'file', label: 'candidate' }, counts: {} });
    const action = { id: 'aura', activationLabel: 'Activate', sourceText: 'Manual conditions remain manual.',
      effectExpiration: { kind: 'next_long_rest' }, selectionCount: 1, options: [{ id: 'presence',
        label: 'Presence', sourceText: 'Use the chosen trait.', enhancements: [{ id: 'presence-set',
          effects: [{ type: 'modifier', target: 'trait.presence', operation: 'set', amount: { kind: 'spellcast_trait' } }] }],
      }] };
    const pack = { classes: [{ id: 'one', name: 'One', subclassIds: ['first'] },
      { id: 'two', name: 'Two', subclassIds: ['second'] }],
      subclasses: [{ id: 'first', name: 'First', classId: 'one', spellcastTraitId: 'instinct' },
        { id: 'second', name: 'Second', classId: 'two', spellcastTraitId: 'knowledge' }],
      cards: [{ id: 'candidate-card', name: 'Candidate Card', cardType: 'domain', domainId: 'test',
        level: 1, recallCost: 0, text: 'Source rule.', runtimeActions: [action] }],
      domains: [{ id: 'test', name: 'Test' }] };
    const derived = new DerivedDataManager({ eventBus, characterManager: character, baseScalarSource: character });
    const packOwner = { isPackLoaded: () => true, getClassPackReadModel: () => readClassPackReadModel(pack),
      getEffectsPackReadModel: () => ({ conditions: [] }), getEnhancementProvenanceReadModel: () => null };
    const classes = new ClassManager({ characterManager: character, enhancementManager: derived, packManager: packOwner });
    const cards = new DomainCardsManager({ eventBus, characterManager: character, enhancementManager: derived,
      resolveActivePackData: () => pack });
    character.replaceClassState({ primary: { slot: 'primary', source: 'base', classId: 'one', subclassId: 'first' },
      secondary: { slot: 'secondary', source: 'multiclass', enabled: true, classId: 'two', subclassId: 'second' } });
    character.replaceCardState({ owned: ['candidate-card'], loadout: ['candidate-card'], vault: [] });
    character.setBaseScalarValues('primary', [{ key: CharacterScalarDefinition.TRAIT_INSTINCT.key, value: 2 },
      { key: CharacterScalarDefinition.TRAIT_KNOWLEDGE.key, value: 4 }]);
    const effects = new EffectsManager({ eventBus, packManager: packOwner, customContentManager: { getCustomEffects: () => [] },
      characterManager: character, domainCardsManager: cards, derivedDataManager: derived, enhancementManager: derived,
      domainActionSource: cards, spellcastTraitSource: classes });
    const qualified = 'spellcast_trait:["presence","knowledge"]';
    const choices = effects.getFeatureActionsReadModel('primary').actions[0];
    assert.equal(choices.options.length, 2);
    effects.activateFeatureAction({ sourceKind: 'domain-card', sourceId: 'candidate-card', actionId: 'aura',
      profileId: 'primary', selections: [{ optionId: qualified }] });
    assert.equal(derived.getDerivedScalarValue(CharacterScalarDefinition.TRAIT_PRESENCE.key), 4);
    const exported = character.exportCurrentCharacter();
    await character.importCharacterFromFile(createCharacterFile(exported.content));
    assert.equal(effects.getFeatureActionsReadModel('primary').actions[0].activeSelections[0].optionId, qualified);
    cards.moveCardToVault('candidate-card');
    effects.getFeatureActionsReadModel('primary');
    assert.deepEqual(character.getPlayState().featureActionActivations, []);
    assert.equal(derived.getDerivedScalarValue(CharacterScalarDefinition.TRAIT_PRESENCE.key), 0);
  } finally { restore(); }
});

test('saved Beastform portraits follow the active form and persist independently of the character portrait', async () => {
  const managers = await createFixtureManagers();
  await acceptFixturePack(managers.packManager, JSON.parse(await createRuntimePackFile().text()));
  managers.settingsManager.createNewCharacter('Portrait Keeper');
  managers.classManager.setPrimaryClass('druid');
  const workflow = managers.classFeatureManager.getAlternateFormReadModels()[0]!;
  const template = workflow.options.find(entry => entry.kind === 'fixed' && entry.available)!;
  const form = managers.classFeatureManager.cloneAlternateFormTemplate(workflow.moduleId, { templateId: template.id })!;
  const a = managers.classFeatureManager.createAlternateForm(workflow.moduleId, form)!;
  const b = managers.classFeatureManager.createAlternateForm(workflow.moduleId, form)!;
  const portrait = (data: string) => ({
    mimeType: 'image/webp', dataUrl: 'data:image/webp;base64,' + data, updatedAt: '2026-11-12T00:00:00.000Z',
  });
  const first = portrait('YQ=='), second = portrait('Yg=='), regular = portrait('Yw==');
  managers.notesManager.setPortrait('primary', regular);
  const input = { moduleId: workflow.moduleId, activationModeId: 'standard' };
  const activePortrait = (app: AppManagers) => app.characterSheetManager
    .getActiveAlternateFormReadModel()?.alternateForm?.workflow.active?.portrait;
  assert.equal(managers.classFeatureManager.setAlternateFormPortrait(workflow.moduleId, a.id, first), true);
  assert.equal(managers.classFeatureManager.setAlternateFormPortrait(workflow.moduleId, b.id, second), true);
  managers.classFeatureManager.activateAlternateForm({ ...input, formId: a.id });
  assert.deepEqual(activePortrait(managers), first);
  managers.classFeatureManager.changeAlternateForm({ ...input, formId: b.id });
  assert.deepEqual(activePortrait(managers), second);
  const marks = managers.classFeatureManager.getPrimaryProfilePlayState().markedStress;
  assert.equal(managers.classFeatureManager.setAlternateFormPortrait(workflow.moduleId, b.id, null), true);
  assert.equal(activePortrait(managers), undefined);
  assert.equal(managers.classFeatureManager.setAlternateFormPortrait(workflow.moduleId, b.id, first), true);
  assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().markedStress, marks);
  const exported = managers.settingsManager.exportCurrentCharacter();

  const reopened = await createFixtureManagers();
  assert.deepEqual(activePortrait(reopened), first);
  assert.deepEqual(reopened.notesManager.getNotes('primary').portrait, regular);
  reopened.settingsManager.createNewCharacter('Replacement');
  await reopened.settingsManager.importCharacterFromFile(createCharacterFile(exported.content));
  assert.deepEqual(activePortrait(reopened), first);
  assert.deepEqual(reopened.notesManager.getNotes('primary').portrait, regular);
  assert.equal(reopened.classFeatureManager.getPrimaryProfilePlayState().markedStress, marks);
});
