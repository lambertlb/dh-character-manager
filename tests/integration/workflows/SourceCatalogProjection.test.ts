import {CharacterScalarDefinition} from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import {readSourcePack} from '../../support/sourceTestSupport.ts';
import test from "node:test";
import assert from "node:assert/strict";
import { readRuntimePack } from "../../support/sourceTestSupport.ts";
import { readClassPackReadModel as readClassViewCatalog, readHeritagePackReadModel, readTraitsPackReadModel, readLevelingPackReadModel, readEquipmentViewCatalog, readEquipmentPackReadModel, readCustomContentPackReadModel, readCardsPackReadModel, readClassFeatureProfileSetupPackReadModel, readExperiencesPackReadModel, readEffectsPackReadModel } from "../../../src/app/packReadModels.ts";
import { readClassFeatureModulePackReadModel } from "../../../src/app/classFeatureModulePackReadModel.ts";

test('pack read models expose every current catalog from valid canonical pack data', () => {
  const pack = readRuntimePack();
  const classCatalog = readClassViewCatalog(pack);
  const equipment = readEquipmentViewCatalog(pack, ['bard', 'guardian']);
  assert.ok(classCatalog.classes.length > 0);
  assert.ok(readHeritagePackReadModel(pack).ancestries.length > 0);
  assert.ok(readHeritagePackReadModel(pack).communities.length > 0);
  assert.equal(readTraitsPackReadModel(pack).traits.length, 6);
  assert.ok(readLevelingPackReadModel(pack).tiers.length > 0);
  assert.ok(equipment.primaryWeapons.length > 0);
  assert.ok(equipment.secondaryWeapons.length > 0);
  assert.ok(equipment.armors.length > 0);
  assert.ok(equipment.items.length > 0);
  assert.ok(equipment.suggested.length > 0);
  assert.equal(equipment.byId.size > 0, true);

  const passthrough = readEquipmentPackReadModel(null, equipment);
  assert.equal(passthrough.primaryWeapons, equipment.primaryWeapons);
  assert.deepEqual(readCustomContentPackReadModel(passthrough), { equipment: passthrough });
  assert.deepEqual(readCardsPackReadModel(), { availableCards: [] });
  assert.deepEqual(readClassFeatureProfileSetupPackReadModel(), { setupStates: [] });
  assert.deepEqual(readExperiencesPackReadModel(), { modifierOptions: [] });
  assert.ok(readEffectsPackReadModel(pack).conditions.length > 0);
  const runtimeActionIds = classCatalog.classes.flatMap((entry) => [
    ...entry.features.flatMap((feature) => feature.runtimeActions.map((action) => action.id)),
    ...entry.subclasses.flatMap((subclass) => (
      subclass.features.flatMap((feature) => feature.runtimeActions.map((action) => action.id))
    )),
  ]);
  assert.equal(runtimeActionIds.includes('transcendence'), true);
  assert.equal(runtimeActionIds.includes('elemental-incarnation'), true);
});

test('canonical fixture exposes the multiclass advancement only in Tier 3', () => {
  const tiers = readLevelingPackReadModel(readRuntimePack()).tiers;
  assert.deepEqual(tiers.flatMap(tier => tier.options.filter(option => option.kind === 'multiclass').map(() => tier.tier)), [3]);
});

test('runtime module pack boundary translates the release option catalog and subsystem sheet', () => {
  const pack = readRuntimePack();
  const noCards = { ownedDomainCardIds: [], ownedSubclassCardIds: [] };
  const forms = readClassFeatureModulePackReadModel(
    pack,
    {
      primary: { slot: 'primary', source: 'base', classId: 'druid', subclassId: 'warden-of-renewal' },
      secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
    },
    noCards,
  );
  const companion = readClassFeatureModulePackReadModel(
    pack,
    {
      primary: { slot: 'primary', source: 'base', classId: 'ranger', subclassId: 'beastbound' },
      secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
    },
    noCards,
  );

  assert.equal(forms.modules[0]?.kind, 'optionCatalog');
  if (forms.modules[0]?.kind === 'optionCatalog') {
    assert.equal(forms.modules[0].options.length > 10, true);
    assert.equal(forms.modules[0].activationModes.length, 2);
    assert.equal(
      forms.modules[0].choiceGuidance?.advantages,
      (readSourcePack().externalRulesSections.find(section=>section.id==='beastform-options') as {choiceGuidance?:{advantages?:string}}).choiceGuidance?.advantages,
    );
    assert.deepEqual(forms.modules[0].runtimeMode, {
      kind: 'alternateForm',
      defaultLabel: 'Beastform Options',
    });
  }
  assert.equal(companion.modules[0]?.kind, 'subsystemSheet');
  if (companion.modules[0]?.kind === 'subsystemSheet') {
    assert.equal(companion.modules[0].sections.length, 8);
    assert.deepEqual(companion.modules[0].experiences?.ruleSectionIds, [
      'rules-using-spellcast-rolls-hope-and-experiences',
    ]);
    assert.deepEqual(companion.modules[0].attack?.ruleSectionIds, [
      'rules-attacking-with-your-companion',
    ]);
    assert.deepEqual(
      companion.modules[0].sections.filter((section) => section.kind === 'rules').map((section) => section.name),
      [
        'Working With Your Companion',
        'Using Spellcast Rolls, Hope, And Experiences',
        'Attacking With Your Companion',
        'Taking Damage As Stress',
      ],
    );
    assert.deepEqual(companion.modules[0].setupFields.map((field) => field.id), [
      'step-1:type', 'step-1:value', 'attack:description', 'attack:damageType',
    ]);
    assert.equal(companion.modules[0].setupFields[1]?.semanticRole, 'identityName');
    assert.equal(companion.modules[0].setupFields.every((field) => Boolean(field.helpText) && !/STEP\s+\d/iu.test(field.helpText!)), true);
    assert.equal(companion.modules[0].levelUpOptions.length, 8);
    assert.deepEqual(companion.modules[0].profile.baseValues, {
      'combat.evasion': 10,
      'resource.max_stress': 3,
      'combat.damage_die_size': 6,
      'combat.attack_range_step': 0,
    });
    assert.deepEqual(companion.modules[0].valueCatalogs[1]?.values.map((entry) => entry.label), [
      'Melee', 'Very Close', 'Close', 'Far', 'Very Far',
    ]);
    assert.deepEqual(
      companion.modules[0].levelUpOptions.find((option) => option.name === 'Vicious')?.choice?.options
        .map((option) => option.resolution.target),
      [CharacterScalarDefinition.COMBAT_DAMAGE_DIE_SIZE.key, CharacterScalarDefinition.COMBAT_ATTACK_RANGE_STEP.key],
    );
    assert.deepEqual(
      companion.modules[0].levelUpOptions.find((option) => option.name === 'Creature Comfort')
        ?.runtimeActions[0]?.options[1]?.outcomes,
      [{
        kind: 'adjust_primary_resource', resource: 'stress', operation: 'subtract', amount: 1,
      }, {
        kind: 'adjust_profile_counter', stateField: 'markedStress', operation: 'subtract', amount: 1,
      }],
    );
    assert.equal(companion.modules[0].counterPolicies[0]?.recoveries[1]?.amount.kind, 'matching_amount');
    assert.deepEqual(companion.modules[0].trainingAllowance, {
      startingLevel: 2,
      picksPerLevel: 1,
      bonuses: [],
    });
  }
});

test('structured stance catalogs use their own surfaces while generic and attached modules retain navigation eligibility', () => {
  const pack = readRuntimePack();
  const primary = { slot: 'primary' as const, source: 'base' as const, classId: 'brawler', subclassId: 'martial-artist' };
  const disabled = { slot: 'secondary' as const, source: 'multiclass' as const, enabled: false };
  const enabled = { ...disabled, enabled: true, classId: 'ranger', subclassId: 'beastbound' };
  const owned = { ownedDomainCardIds: [], ownedSubclassCardIds: [] };
  assert.deepEqual(readClassFeatureModulePackReadModel(pack, { primary, secondary: disabled }, owned).modules, []);
  const multiclass = readClassFeatureModulePackReadModel(pack, { primary, secondary: enabled }, owned);
  assert.deepEqual(multiclass.modules.map(module => [module.id, module.sourceOwnership]), [['ranger-companion', 'secondary']]);
  const sections = pack.externalRulesSections as Array<{ id: string; stances?: unknown; flowStateCardId?: string }>;
  const legacy = sections.find(section => Array.isArray(section.stances))!;
  delete legacy.stances;
  delete legacy.flowStateCardId;
  assert.deepEqual(readClassFeatureModulePackReadModel(pack, { primary, secondary: disabled }, owned)
    .modules.map(module => module.kind), ['reference']);
});

test('fresh companion identity metadata retains its existing name label', () => {
 const pack=readRuntimePack() as {externalRulesSections:Array<{id:string;setupFields?:Array<{label:string;semanticRole?:string}>}>};
 const companion=pack.externalRulesSections.find(section=>section.id==='ranger-companion')!;
 assert.equal(companion.setupFields?.find(field=>field.semanticRole==='identityName')?.label,'Name Your Companion');
});
