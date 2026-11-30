import { readFileSync } from 'node:fs';

import { assert, PROJECT_ROOT, readRuntimePack, test } from '../../support/testSupport.ts';
import { readClassFeatureModulePackReadModel } from '../../../src/app/classFeatureModulePackReadModel.ts';
import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import type { CharacterClassState, DomainCardsOwnershipReadModel } from '../../../src/app/types.ts';

const ACTIVE_CLASSES: CharacterClassState = {
  primary: { slot: 'primary', source: 'base', classId: 'class-alpha', subclassId: 'subclass-alpha' },
  secondary: {
    slot: 'secondary',
    source: 'multiclass',
    enabled: true,
    classId: 'class-beta',
    subclassId: 'subclass-beta',
  },
};

const OWNED_CARDS: DomainCardsOwnershipReadModel = {
  ownedDomainCardIds: [],
  ownedSubclassCardIds: ['card-owned'],
};

function fixedEnhancement(id: string, scope: 'primary' | 'sourceProfile' = 'sourceProfile') {
  return {
    id,
    name: 'Typed bonus',
    sourceText: 'Gain a +2 bonus.',
    duration: { kind: 'persistent' },
    effects: [{
      type: 'modifier',
      target: 'combat.evasion',
      operation: 'add',
      amount: { kind: 'fixed', value: 2 },
    }],
    profile: { scope },
  };
}

function createPack(): Record<string, unknown> {
  return {
    classes: [
      { id: 'class-alpha', classFeatureIds: ['feature-alpha'] },
      { id: 'class-beta', classFeatureIds: ['feature-beta'] },
    ],
    classFeatures: [
      { id: 'feature-alpha', classId: 'class-alpha' },
      { id: 'feature-beta', classId: 'class-beta' },
    ],
    subclasses: [
      { id: 'subclass-alpha', classId: 'class-alpha' },
      { id: 'subclass-beta', classId: 'class-beta' },
    ],
    cards: [{ id: 'card-owned', cardType: 'subclass', subclassId: 'subclass-alpha' }],
    externalRulesSections: [
      {
        id: 'forms-alpha',
        kind: 'optionCatalog',
        name: 'Alpha Forms',
        text: 'Choose an available form.',
        sourceLink: {
          sourceKind: 'classFeature',
          sourceId: 'feature-alpha',
          referenceText: 'from the Alpha list',
          externalSectionId: 'forms-alpha',
        },
        runtimeMode: { kind: 'alternateForm', defaultLabel: 'Alpha Form' },
        actionLabel: 'Shift Form',
        choiceGuidance: {
          advantages: 'Gain advantage on action or reaction rolls related to the listed verb.',
        },
        activationModes: [{
          id: 'standard',
          label: 'Mark 1 Stress',
          source: { sourceKind: 'classFeature', sourceId: 'feature-alpha' },
          costs: [{ resource: 'stress', operation: 'mark', amount: 1 }],
        }],
        runtimeCapabilities: [{ id: 'weapon-attacks', state: 'unavailable' }],
        runtimeReminders: [{
          id: 'alpha-reminder',
          runtimeModeKind: 'alternateForm',
          sourceKind: 'classFeature',
          sourceId: 'feature-alpha',
        }],
        options: [{
          id: 'forms-alpha:swift',
          kind: 'fixed',
          name: 'Swift Form',
          text: 'A swift form.',
          tier: 2,
          examples: ['Falcon'],
          traitBonus: { trait: 'Agility', value: 1 },
          evasionBonus: 2,
          attack: { range: 'Melee', trait: 'Agility', damage: 'd6', damageType: 'physical' },
          advantages: ['sprint'],
          features: [{
            id: 'swift', name: 'Swift', text: 'Move quickly.',
            enhancements: [fixedEnhancement('swift-feature-evasion')],
          }],
          enhancements: [fixedEnhancement('swift-evasion')],
        }],
      },
      {
        id: 'sheet-beta',
        kind: 'subsystemSheet',
        name: 'Beta Sheet',
        text: 'Track the attached profile.',
        sourceLink: {
          sourceKind: 'subclassFoundation',
          sourceId: 'subclass-beta',
          referenceText: 'take the Beta sheet',
          externalSectionId: 'sheet-beta',
        },
        createsRuntimeProfile: {
          profileKind: 'companion', defaultLabel: 'Beta Companion',
          baseValues: { 'combat.evasion': 10, 'resource.max_stress': 3, 'combat.damage_die_size': 6, 'combat.attack_range_step': 0 },
        },
        valueCatalogs: [{ id: 'damage', values: [{ value: 6, label: 'd6' }, { value: 8, label: 'd8' }] }],
        counterPolicies: [{
          id: 'stress', stateField: 'markedStress', maximumKey: 'resource.max_stress', markOnDamage: 1,
          unavailableWhenFull: true,
          recoveries: [{ trigger: 'long_rest_start', amount: { kind: 'fixed', value: 1 } }],
        }],
        sections: [
          { id: 'setup', kind: 'setupStep', step: 1, name: 'Setup', text: 'Set it up.' },
          { id: 'experience-rule', kind: 'rules', name: 'Experience rules', text: 'Use the Experience.' },
          { id: 'attack-rule', kind: 'rules', name: 'Attack rules', text: 'Use the attack.' },
        ],
        setupFields: [
          { id: 'setup:name', label: 'Name', inputKind: 'text', required: true,
            helpText: 'Choose a name.', options: [] },
          { id: 'setup:damageType', label: 'Damage type', inputKind: 'select', required: true,
            helpText: 'Choose a type.', options: ['physical', 'magic'] },
        ],
        setupGuidance: { text: 'Choose a name.' },
        experiences: {
          text: 'Choose two Experiences.',
          startingCount: 2,
          startingModifier: 2,
          newExperienceModifier: 2,
          examples: ['Scout'],
          ruleSectionIds: ['experience-rule'],
        },
        attack: { text: 'Choose an attack.', damage: 'd6', range: 'Melee', damageTypes: ['physical', 'magic'],
          descriptionFieldId: 'setup:name', damageTypeFieldId: 'setup:damageType', ruleSectionIds: ['attack-rule'] },
        stress: { text: 'Mark Stress.', rules: ['Mark Stress.'], recoveryRules: [], damageHandling: 'markStress' },
        levelUpOptions: [{
          id: 'sheet-beta:aware',
          name: 'Aware',
          text: 'Gain Evasion.',
          maxSelections: 3,
          enhancements: [fixedEnhancement('aware-evasion')],
          enhancementRequestTemplates: [{
            id: 'choose-experience',
            name: 'Choose Experience',
            sourceText: 'Choose one Experience.',
            prompt: 'Choose one.',
            input: { kind: 'experience', label: 'Experience', required: true },
            enhancement: fixedEnhancement('experience-bonus'),
          }],
          runtimeActions: [],
        }],
        trainingAllowance: {
          startingLevel: 2,
          picksPerLevel: 1,
          bonuses: [{ sourceKind: 'subclassCard', sourceId: 'card-owned', count: 2 }],
        },
      },
      {
        id: 'owned-reference',
        kind: 'rulesReference',
        name: 'Owned Card Reference',
        text: 'Display this source text only.',
        sourceLink: {
          sourceKind: 'subclassCard',
          sourceId: 'card-owned',
          referenceText: 'see the linked rules',
          externalSectionId: 'owned-reference',
        },
      },
    ],
  };
}

function sectionsOf(pack: Record<string, unknown>): Array<Record<string, unknown>> {
  return pack.externalRulesSections as Array<Record<string, unknown>>;
}

function catalogOption(section: Record<string, unknown>): Record<string, unknown> {
  return (section.options as Array<Record<string, unknown>>)[0]!;
}

function expectCatalogFallback(mutator: (section: Record<string, unknown>) => void): void {
  const pack = createPack();
  const section = sectionsOf(pack)[0]!;
  mutator(section);
  assert.equal(readClassFeatureModulePackReadModel(pack, ACTIVE_CLASSES, OWNED_CARDS).modules[0]?.kind, 'reference');
}

function expectSubsystemFallback(mutator: (section: Record<string, unknown>) => void): void {
  const pack = createPack();
  const section = sectionsOf(pack)[1]!;
  mutator(section);
  assert.equal(readClassFeatureModulePackReadModel(pack, ACTIVE_CLASSES, OWNED_CARDS).modules[1]?.kind, 'reference');
}

test('runtime module pack boundary translates supported external section kinds into strict typed models', () => {
  const model = readClassFeatureModulePackReadModel(createPack(), ACTIVE_CLASSES, OWNED_CARDS);

  assert.deepEqual(model.modules.map((module) => module.kind), [
    'optionCatalog',
    'subsystemSheet',
    'reference',
  ]);
  const optionCatalog = model.modules[0];
  assert.equal(optionCatalog?.kind, 'optionCatalog');
  if (optionCatalog?.kind === 'optionCatalog') {
    assert.equal(optionCatalog.sourceOwnership, 'primary');
    assert.deepEqual(optionCatalog.runtimeMode, {
      kind: 'alternateForm',
      defaultLabel: 'Alpha Form',
    });
    assert.equal(optionCatalog.actionLabel, 'Shift Form');
    assert.deepEqual(optionCatalog.choiceGuidance, {
      advantages: 'Gain advantage on action or reaction rolls related to the listed verb.',
    });
    assert.equal(optionCatalog.options[0]?.tier, 2);
    assert.equal(optionCatalog.options[0]?.enhancements[0]?.profile.scope, 'sourceProfile');
    assert.equal(optionCatalog.options[0]?.features[0]?.enhancements[0]?.id, 'swift-feature-evasion');
    assert.deepEqual(optionCatalog.activationModes[0]?.costs, [
      { resource: 'stress', operation: 'mark', amount: 1 },
    ]);
    assert.deepEqual(optionCatalog.runtimeCapabilities, [
      { id: 'weapon-attacks', state: 'unavailable' },
    ]);
  }
  const subsystem = model.modules[1];
  assert.equal(subsystem?.kind, 'subsystemSheet');
  if (subsystem?.kind === 'subsystemSheet') {
    assert.equal(subsystem.sourceOwnership, 'secondary');
    assert.equal(subsystem.sections[0]?.step, 1);
    assert.equal(subsystem.setupFields[0]?.id, 'setup:name');
    assert.equal(subsystem.attack?.descriptionFieldId, 'setup:name');
    assert.equal(subsystem.attack?.damageTypeFieldId, 'setup:damageType');
    assert.deepEqual(subsystem.trainingAllowance, {
      startingLevel: 2,
      picksPerLevel: 1,
      bonuses: [{ sourceKind: 'subclassCard', sourceId: 'card-owned', count: 2 }],
    });
    assert.equal(subsystem.levelUpOptions[0]?.enhancementRequestTemplates[0]?.input.kind, 'experience');
    assert.equal(subsystem.levelUpOptions[0]?.enhancements[0]?.profile.scope, 'sourceProfile');
    assert.equal(subsystem.profile.baseValues['combat.evasion'], 10);
    assert.deepEqual(subsystem.valueCatalogs[0]?.values, [{ value: 6, label: 'd6' }, { value: 8, label: 'd8' }]);
    assert.equal(subsystem.counterPolicies[0]?.unavailableWhenFull, true);
  }
  assert.deepEqual(model.modules[2], {
    id: 'owned-reference',
    kind: 'reference',
    name: 'Owned Card Reference',
    text: 'Display this source text only.',
    sourceOwnership: 'acquiredSubclassCard',
    sourceLink: {
      sourceKind: 'subclassCard',
      sourceId: 'card-owned',
      referenceText: 'see the linked rules',
      externalSectionId: 'owned-reference',
    },
    profile: null,
    runtimeMode: null,
  });
});

test('runtime module pack boundary rejects invalid links and falls back to display-only references', () => {
  const pack = createPack();
  const sections = pack.externalRulesSections as Array<Record<string, unknown>>;
  sections.push(
    {
      id: 'invalid-link', kind: 'rulesReference', name: 'Invalid', text: 'Do not expose.',
      sourceLink: {
        sourceKind: 'classFeature', sourceId: 'feature-alpha', referenceText: 'bad', externalSectionId: 'other-id',
      },
    },
    {
      id: 'malformed-catalog', kind: 'optionCatalog', name: 'Malformed Catalog', text: 'Display safely.',
      sourceLink: {
        sourceKind: 'classFeature', sourceId: 'feature-beta', referenceText: 'fallback', externalSectionId: 'malformed-catalog',
      },
      runtimeMode: { kind: 'alternateForm', defaultLabel: 'Malformed' },
      options: [{ id: 'missing-name', text: 'Incomplete option.' }],
    },
    {
      id: 'future-section', kind: 'futureStructuredKind', name: 'Future Rules', text: 'Future display text.',
      sourceLink: {
        sourceKind: 'classFeature', sourceId: 'feature-beta', referenceText: 'future', externalSectionId: 'future-section',
      },
    },
  );

  const model = readClassFeatureModulePackReadModel(pack, ACTIVE_CLASSES, OWNED_CARDS);
  assert.equal(model.modules.some((module) => module.id === 'invalid-link'), false);
  assert.deepEqual(
    model.modules.filter((module) => ['malformed-catalog', 'future-section'].includes(module.id)),
    [
      {
        id: 'malformed-catalog', kind: 'reference', name: 'Malformed Catalog', text: 'Display safely.',
        sourceOwnership: 'secondary',
        sourceLink: {
          sourceKind: 'classFeature', sourceId: 'feature-beta', referenceText: 'fallback', externalSectionId: 'malformed-catalog',
        },
        profile: null,
        runtimeMode: { kind: 'alternateForm', defaultLabel: 'Malformed' },
      },
      {
        id: 'future-section', kind: 'reference', name: 'Future Rules', text: 'Future display text.',
        sourceOwnership: 'secondary',
        sourceLink: {
          sourceKind: 'classFeature', sourceId: 'feature-beta', referenceText: 'future', externalSectionId: 'future-section',
        },
        profile: null,
        runtimeMode: null,
      },
    ],
  );
});

test('runtime module pack boundary translates all supported activation, profile, and enhancement variants', () => {
  const pack = createPack();
  const catalog = sectionsOf(pack)[0]!;
  const option = catalogOption(catalog);
  option.enhancements = [
    {
      id: 'dice', duration: { kind: 'persistent' }, profile: { scope: 'all' },
      effects: [{
        type: 'modifier', target: 'combat.evasion', operation: 'subtract', scope: 'temporary',
        amount: { kind: 'dice', count: 2, dieSize: 6 },
      }],
    },
    {
      id: 'lookup', duration: { kind: 'persistent' }, profile: { scope: 'primary' },
      effects: [{
        type: 'modifier', target: 'combat.evasion', operation: 'add',
        amount: { kind: 'scalar_lookup', target: 'combat.proficiency' },
      }],
    },
    {
      id: 'selected', duration: { kind: 'persistent' }, profile: { scope: 'primary' },
      effects: [{
        type: 'modifier', target: { kind: 'selected_target' }, operation: 'set',
        amount: { kind: 'fixed', value: 3 },
      }],
    },
  ];
  option.enhancementRequestTemplates = [{
    id: 'scalar-request', prompt: 'Choose a trait.',
    input: { kind: 'singleton_scalar', label: 'Trait', category: 'trait', required: true },
    enhancement: fixedEnhancement('requested'),
  }];
  (catalog.options as unknown[]).push({ id: 'minimal', name: 'Minimal', text: 'No optional data.' });
  catalog.activationModes = [{
    id: 'hope', label: 'Spend Hope', waivesModeId: 'standard',
    source: { sourceKind: 'classHopeFeature', sourceId: 'hope-feature' },
    costs: [{ resource: 'hope', operation: 'spend', amount: 2 }],
    input: {
      id: 'target', kind: 'singleton_scalar', label: 'Trait', category: 'trait', required: true,
      enhancements: [fixedEnhancement('activation')],
    },
  }];
  catalog.runtimeCapabilities = [
    { id: 'hidden', state: 'hidden' },
    { id: 'retained', state: 'retained' },
  ];
  catalog.runtimeReminders = [{
    id: 'hope-reminder', runtimeModeKind: 'alternateForm', sourceKind: 'classHopeFeature', sourceId: 'hope-feature',
  }];

  const module = readClassFeatureModulePackReadModel(pack, ACTIVE_CLASSES, OWNED_CARDS).modules[0];
  assert.equal(module?.kind, 'optionCatalog');
  if (module?.kind !== 'optionCatalog') return;
  assert.deepEqual(module.options[0]?.enhancements.map((entry) => entry.effects[0]?.amount.kind), [
    'dice', 'scalar_lookup', 'fixed',
  ]);
  assert.equal(module.options[1]?.kind, 'fixed');
  assert.equal(module.activationModes[0]?.input?.enhancements[0]?.id, 'activation');
  assert.equal(module.activationModes[0]?.waivesModeId, 'standard');
});

test('runtime module pack boundary fails closed for malformed option catalog fields', () => {
  const sectionMutators: Array<(section: Record<string, unknown>) => void> = [
    (section) => { delete section.runtimeMode; },
    (section) => { section.runtimeMode = { kind: 'unknown', defaultLabel: 'Bad' }; },
    (section) => { section.runtimeMode = { kind: 'alternateForm' }; },
    (section) => { section.options = 'bad'; },
    (section) => { section.options = []; },
    (section) => { section.actionLabel = ' '; },
    (section) => { section.choiceGuidance = 'bad'; },
    (section) => { section.choiceGuidance = { advantages: ' ' }; },
    (section) => { section.choiceGuidance = { advantages: 'Valid.', futureGuidance: 'bad' }; },
    (section) => { section.activationModes = 'bad'; },
    (section) => { section.runtimeCapabilities = [{ id: 'bad', state: 'unknown' }]; },
    (section) => { section.runtimeReminders = [{ id: 'bad' }]; },
  ];
  for (const mutate of sectionMutators) expectCatalogFallback(mutate);

  const optionMutators: Array<(option: Record<string, unknown>) => void> = [
    (option) => { delete option.id; },
    (option) => { option.kind = 'unknown'; },
    (option) => { delete option.name; },
    (option) => { delete option.text; },
    (option) => { option.tier = 0; },
    (option) => { option.examples = ['valid', 2]; },
    (option) => { option.advantages = 'bad'; },
    (option) => { option.advantages = ['sprint', 'sprint']; },
    (option) => { option.advantages = ['Not Canonical']; },
    (option) => { option.features = [{ id: 'bad', name: 'Bad' }]; },
    (option) => { option.features = [
      { id: 'repeated', name: 'First', text: 'First.' },
      { id: 'repeated', name: 'Second', text: 'Second.' },
    ]; },
    (option) => { option.features = [{ id: 'Not Canonical', name: 'Bad', text: 'Bad.' }]; },
    (option) => { option.features = [{ id: 'bad', name: 'Bad', text: 'Bad.', futureField: true }]; },
    (option) => { option.features = [{ id: 'bad', name: 'Bad', text: 'Bad.', enhancements: [{}] }]; },
    (option) => { option.traitBonus = { trait: 'Agility' }; },
    (option) => { option.evasionBonus = Number.NaN; },
    (option) => { option.attack = { range: 'Melee', trait: 'Agility', damage: 'd6' }; },
    (option) => { option.composition = { kind: 'unknown', eligibleSourceTiers: [1], sourceOptionCount: 1 }; },
  ];
  for (const mutate of optionMutators) {
    expectCatalogFallback((section) => mutate(catalogOption(section)));
  }
});

test('runtime module pack boundary preserves repeated local feature ids with source-option ownership', () => {
  const pack = createPack();
  const section = sectionsOf(pack)[0]!;
  const first = catalogOption(section);
  first.features = [{ id: 'shared-feature', name: 'Shared', text: 'First owner.' }];
  (section.options as Array<Record<string, unknown>>).push({
    ...structuredClone(first),
    id: 'forms-alpha:second',
    name: 'Second Form',
    features: [{ id: 'shared-feature', name: 'Shared', text: 'Second owner.' }],
  });

  const module = readClassFeatureModulePackReadModel(pack, ACTIVE_CLASSES, OWNED_CARDS).modules[0];
  assert.equal(module?.kind, 'optionCatalog');
  if (module?.kind !== 'optionCatalog') return;
  assert.deepEqual(
    module.options.flatMap((option) => option.features.map((feature) => ({
      componentTemplateId: option.id,
      featureId: feature.id,
    }))),
    [
      { componentTemplateId: 'forms-alpha:swift', featureId: 'shared-feature' },
      { componentTemplateId: 'forms-alpha:second', featureId: 'shared-feature' },
    ],
  );
});

test('runtime module pack boundary fails closed for malformed activation and enhancement fields', () => {
  const activationMutators: Array<(mode: Record<string, unknown>) => void> = [
    (mode) => { delete mode.id; },
    (mode) => { delete mode.label; },
    (mode) => { mode.source = 'bad'; },
    (mode) => { mode.source = { sourceKind: 'unknown', sourceId: 'feature-alpha' }; },
    (mode) => { mode.source = { sourceKind: 'classFeature' }; },
    (mode) => { mode.costs = []; },
    (mode) => { mode.costs = [{ resource: 'stress', operation: 'mark', amount: 0 }]; },
    (mode) => { mode.costs = [{ resource: 'hope', operation: 'mark', amount: 1 }]; },
    (mode) => { mode.input = { kind: 'bad' }; },
    (mode) => { mode.input = { kind: 'singleton_scalar', required: true }; },
  ];
  for (const mutate of activationMutators) {
    expectCatalogFallback((section) => mutate((section.activationModes as Array<Record<string, unknown>>)[0]!));
  }

  const enhancementMutators: Array<(enhancement: Record<string, unknown>) => void> = [
    (enhancement) => { delete enhancement.id; },
    (enhancement) => { enhancement.duration = { kind: 'rest' }; },
    (enhancement) => { enhancement.effects = []; },
    (enhancement) => { enhancement.profile = { scope: 'unknown' }; },
    (enhancement) => { enhancement.profile = { scope: 'profileKind', profileKind: 'unknown' }; },
  ];
  for (const mutate of enhancementMutators) {
    expectCatalogFallback((section) => {
      const enhancement = (catalogOption(section).enhancements as Array<Record<string, unknown>>)[0]!;
      mutate(enhancement);
    });
  }

  const effectMutators: Array<(effect: Record<string, unknown>) => void> = [
    (effect) => { effect.type = 'unknown'; },
    (effect) => { effect.target = 'unknown.scalar'; },
    (effect) => { effect.operation = 'multiply'; },
    (effect) => { effect.amount = { kind: 'fixed', value: Number.NaN }; },
    (effect) => { effect.amount = { kind: 'dice', count: 0, dieSize: 6 }; },
    (effect) => { effect.amount = { kind: 'dice', count: 1, dieSize: 7 }; },
    (effect) => { effect.amount = { kind: 'scalar_lookup', target: 'unknown.scalar' }; },
    (effect) => { effect.operation = 'set'; effect.amount = { kind: 'dice', count: 1, dieSize: 6 }; },
  ];
  for (const mutate of effectMutators) {
    expectCatalogFallback((section) => {
      const enhancement = (catalogOption(section).enhancements as Array<Record<string, unknown>>)[0]!;
      mutate((enhancement.effects as Array<Record<string, unknown>>)[0]!);
    });
  }
});

test('runtime module pack boundary fails closed for malformed subsystem fields', () => {
  const mutators: Array<(section: Record<string, unknown>) => void> = [
    (section) => { delete section.createsRuntimeProfile; },
    (section) => { (section.createsRuntimeProfile as Record<string, unknown>).baseValues = 'bad'; },
    (section) => { (section.createsRuntimeProfile as Record<string, unknown>).baseValues = { 'unknown.scalar': 1 }; },
    (section) => { (section.createsRuntimeProfile as Record<string, unknown>).baseValues = { 'combat.evasion': Number.NaN }; },
    (section) => { section.sections = 'bad'; },
    (section) => { section.sections = [{ id: 'bad', kind: 'setupStep', name: 'Bad' }]; },
    (section) => { section.levelUpOptions = [{ id: 'bad', name: 'Bad', text: 'Bad', maxSelections: 0 }]; },
    (section) => { (section.levelUpOptions as Array<Record<string, unknown>>)[0]!.runtimeActions = {}; },
    (section) => { section.setupGuidance = {}; },
    (section) => { section.experiences = { text: 'Bad', startingCount: 0 }; },
    (section) => { section.attack = { text: 'Bad', damage: 'd6', range: 'Melee', damageTypes: [] }; },
    (section) => { section.stress = { text: 'Bad', rules: [], recoveryRules: [] }; },
    (section) => { section.valueCatalogs = 'bad'; },
    (section) => { section.valueCatalogs = [{ id: 'bad', values: [null] }]; },
    (section) => { section.valueCatalogs = [{ id: 'bad', values: [{ value: 'd6', label: 'd6' }] }]; },
    (section) => { section.counterPolicies = 'bad'; },
    (section) => { section.counterPolicies = [{ id: 'bad', stateField: 'bad', maximumKey: 'resource.max_stress', recoveries: [] }]; },
    (section) => { section.counterPolicies = [{ id: 'bad', stateField: 'markedStress', maximumKey: 'bad', recoveries: [] }]; },
    (section) => { section.counterPolicies = [{ id: 'bad', stateField: 'markedStress', maximumKey: 'resource.max_stress', recoveries: [null] }]; },
    (section) => { section.counterPolicies = [{ id: 'bad', stateField: 'markedStress', maximumKey: 'resource.max_stress', recoveries: [{ trigger: 'bad', amount: { kind: 'fixed', value: 1 } }] }]; },
  ];
  for (const mutate of mutators) expectSubsystemFallback(mutate);
});

test('runtime module pack boundary fails closed for missing, dangling, or incompatible attack setup references', () => {
  const mutators: Array<(section: Record<string, unknown>) => void> = [
    (section) => { delete (section.attack as Record<string, unknown>).descriptionFieldId; },
    (section) => { (section.attack as Record<string, unknown>).damageTypeFieldId = 'missing'; },
    (section) => { ((section.setupFields as Array<Record<string, unknown>>)[0]!).inputKind = 'select'; },
    (section) => { ((section.setupFields as Array<Record<string, unknown>>)[1]!).options = ['other']; },
  ];
  for (const mutate of mutators) expectSubsystemFallback(mutate);
});

test('runtime module pack boundary preserves ordered capability rule associations and rejects invalid links', () => {
  const model = readClassFeatureModulePackReadModel(createPack(), ACTIVE_CLASSES, OWNED_CARDS);
  const subsystem = model.modules.find((module) => module.kind === 'subsystemSheet');
  assert.deepEqual(subsystem?.kind === 'subsystemSheet' ? subsystem.experiences?.ruleSectionIds : null, ['experience-rule']);
  assert.deepEqual(subsystem?.kind === 'subsystemSheet' ? subsystem.attack?.ruleSectionIds : null, ['attack-rule']);

  const mutators: Array<(section: Record<string, unknown>) => void> = [
    (section) => { delete (section.experiences as Record<string, unknown>).ruleSectionIds; },
    (section) => { (section.attack as Record<string, unknown>).ruleSectionIds = ['missing']; },
    (section) => { (section.attack as Record<string, unknown>).ruleSectionIds = ['setup']; },
    (section) => { (section.experiences as Record<string, unknown>).ruleSectionIds = ['experience-rule', 'experience-rule']; },
    (section) => { (section.attack as Record<string, unknown>).ruleSectionIds = ['experience-rule']; },
  ];
  for (const mutate of mutators) expectSubsystemFallback(mutate);
});

test('runtime module pack boundary fails closed for malformed scalar-step choices', () => {
  const choice = (section: Record<string, unknown>) => {
    const option = (section.levelUpOptions as Array<Record<string, unknown>>)[0]!;
    option.choice = {
      input: { kind: 'choice', label: 'Increase', required: true },
      options: [{
        id: 'die', label: 'Damage die',
        resolution: { kind: 'scalar_step', target: 'combat.damage_die_size', catalogId: 'damage', direction: 1 },
      }],
    };
    return option.choice as Record<string, unknown>;
  };
  const mutators: Array<(section: Record<string, unknown>) => void> = [
    (section) => { (section.levelUpOptions as Array<Record<string, unknown>>)[0]!.choice = []; },
    (section) => { choice(section).input = { kind: 'bad', label: 'Increase', required: true }; },
    (section) => { choice(section).input = { kind: 'choice', label: '', required: true }; },
    (section) => { choice(section).options = [null]; },
    (section) => { choice(section).options = [{ id: 'die', label: 'Damage die', resolution: { kind: 'bad' } }]; },
    (section) => { choice(section).options = [{ id: '', label: 'Damage die', resolution: { kind: 'scalar_step', target: 'combat.damage_die_size', catalogId: 'damage', direction: 1 } }]; },
    (section) => { choice(section).options = [{ id: 'die', label: '', resolution: { kind: 'scalar_step', target: 'combat.damage_die_size', catalogId: 'damage', direction: 1 } }]; },
    (section) => { choice(section).options = [{ id: 'die', label: 'Damage die', resolution: { kind: 'scalar_step', target: 'bad', catalogId: 'damage', direction: 1 } }]; },
    (section) => { choice(section).options = [{ id: 'die', label: 'Damage die', resolution: { kind: 'scalar_step', target: 'combat.damage_die_size', catalogId: '', direction: 1 } }]; },
    (section) => { choice(section).options = [{ id: 'die', label: 'Damage die', resolution: { kind: 'scalar_step', target: 'combat.damage_die_size', catalogId: 'damage', direction: 0 } }]; },
  ];
  for (const mutate of mutators) expectSubsystemFallback(mutate);
});

test('runtime module discovery recomputes from current ownership without stale modules', () => {
  const pack = createPack();
  const primaryOnly: CharacterClassState = {
    primary: ACTIVE_CLASSES.primary,
    secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
  };

  assert.deepEqual(
    readClassFeatureModulePackReadModel(pack, primaryOnly, OWNED_CARDS).modules.map((module) => module.id),
    ['forms-alpha', 'owned-reference'],
  );
  assert.deepEqual(
    readClassFeatureModulePackReadModel(
      pack,
      {
        primary: { slot: 'primary', source: 'base', classId: 'replacement' },
        secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
      },
      { ownedDomainCardIds: [], ownedSubclassCardIds: [] },
    ),
    { modules: [] },
  );
});

test('runtime module production discovery contains no known entity dispatch', () => {
  const source = readFileSync(
    `${PROJECT_ROOT}/src/app/classFeatureModulePackReadModel.ts`,
    'utf8',
  ).toLowerCase();

  for (const forbidden of ['druid-beastform', 'beastform-options', 'ranger-companion', 'beastbound']) {
    assert.equal(source.includes(forbidden), false, forbidden);
  }
});

test('typed translation rejects missing, empty, or numbered-step setup guidance', () => {
  for (const helpText of [undefined, '', 'STEP 2: Choose an attack.']) {
    const pack = createPack();
    const section = (pack.externalRulesSections as Array<Record<string, unknown>>)[1]!;
    const field = (section.setupFields as Array<Record<string, unknown>>)[0]!;
    if (helpText === undefined) delete field.helpText;
    else field.helpText = helpText;

    assert.equal(
      readClassFeatureModulePackReadModel(pack, ACTIVE_CLASSES, OWNED_CARDS).modules.some((module) => module.kind === 'subsystemSheet'),
      false,
    );
  }
});
test('C8A canonical module request preserves persistent primary selected-experience semantics without executable conversion',async()=>{const {readModuleEnhancementRequest}=await import('../../../src/app/enhancements/moduleEnhancementCodec.ts');const input={id:'request',name:'Name',sourceText:'Rule',prompt:'Choose',input:{kind:'experience',label:'Experience',required:true},enhancement:{id:'effect',duration:{kind:'persistent'},profile:{scope:'primary'},effects:[{type:'modifier',target:'experience.modifier',scope:'selected_experience',operation:'add',amount:{kind:'fixed',value:1}}]}};assert.deepEqual(readModuleEnhancementRequest(input),input);for(const edit of [(x:any)=>x.enhancement.duration.kind='permanent',(x:any)=>x.input.required=false,(x:any)=>x.enhancement.extra=true]){const bad=structuredClone(input);edit(bad);assert.throws(()=>readModuleEnhancementRequest(bad));}});
test('C8A module amount preserves existing positive-integer feature dice counts',async()=>{const {readModuleEnhancement}=await import('../../../src/app/enhancements/moduleEnhancementCodec.ts');const raw={id:'large',duration:{kind:'persistent'},profile:{scope:'primary'},effects:[{type:'modifier',target:'combat.evasion',operation:'add',amount:{kind:'dice',count:Number.MAX_SAFE_INTEGER+1,dieSize:6}}]};assert.deepEqual(readModuleEnhancement(raw),raw);});
test('C8A module application adapter retains optional trimming, ignored fields and whole-option failure',()=>{const pack=createPack(),option=catalogOption(sectionsOf(pack)[0]);const raw:any=fixedEnhancement('preserved');raw.ignored=true;raw.duration.ignored=true;raw.profile.ignored=true;raw.effects[0].operation=' add ';raw.effects[0].scope=42;raw.effects[0].ignored=true;raw.effects[0].target={kind:'selected_target',ignored:true};option.enhancements=[raw];let model=readClassFeatureModulePackReadModel(pack,ACTIVE_CLASSES,OWNED_CARDS);assert.equal(model.modules[0].kind,'optionCatalog');if(model.modules[0].kind==='optionCatalog'){const e=model.modules[0].options[0].enhancements[0];assert.equal(e.effects[0].operation,'add');assert.equal(e.effects[0].scope,undefined);assert.deepEqual(e.effects[0].target,{kind:'selected_target'});}raw.effects.push({type:'unknown'});model=readClassFeatureModulePackReadModel(pack,ACTIVE_CLASSES,OWNED_CARDS);assert.equal(model.modules[0].kind,'reference');});
test('C8A module app projection preserves input/profileKind trims and amount variant tolerance',()=>{const pack=createPack(),option=catalogOption(sectionsOf(pack)[0]);const e:any=fixedEnhancement('trimmed');e.profile={scope:'profileKind',profileKind:' companion '};e.effects[0].amount={kind:'fixed',value:2,count:3};option.enhancementRequestTemplates=[{id:'request',prompt:'Choose',input:{kind:' experience ',label:'Experience',required:true},enhancement:e}];const module=readClassFeatureModulePackReadModel(pack,ACTIVE_CLASSES,OWNED_CARDS).modules[0];assert.equal(module.kind,'optionCatalog');if(module.kind==='optionCatalog'){assert.equal(module.options[0].enhancementRequestTemplates[0].input.kind,'experience');assert.equal(module.options[0].enhancementRequestTemplates[0].enhancement.profile.profileKind,'companion');}});
const c0codec = () => import('../../../src/app/enhancements/moduleStructureCodec.ts');

function c0Leaves() {
  const p = createPack();
  const forms = p.externalRulesSections[0];
  const sheet = p.externalRulesSections[1];
  return {
    p, forms, sheet,
    mode: forms.activationModes[0],
    capability: forms.runtimeCapabilities[0],
    reminder: forms.runtimeReminders[0],
    counter: sheet.counterPolicies[0],
    composition: {
      kind: 'hybrid', eligibleSourceTiers: [1, 2], sourceOptionCount: 2,
      advantageCount: 4, featureCount: 2, additionalActivationCosts: [],
    },
  };
}

test('C8C0 strict canonical structural readers preserve valid leaves and reject closed-field violations', async () => {
  const c = await c0codec();
  const v = c0Leaves();
  const cases = [
    [c.readModuleProfileBaseValues, v.sheet.createsRuntimeProfile.baseValues],
    [c.readModuleActivationMode, v.mode],
    [c.readModuleCapability, v.capability],
    [c.readModuleReminder, v.reminder],
    [c.readModuleComposition, v.composition],
    [c.readModuleCounterPolicy, v.counter],
  ];
  for (const [read, value] of cases) {
    const before = structuredClone(value);
    assert.deepEqual(read(value), value);
    assert.deepEqual(value, before);
    assert.throws(() => read({ ...value, unknown: true }));
  }
  assert.throws(() => c.readModuleProfileBaseValues(undefined));
  assert.throws(() => c.readModuleProfileBaseValues({ 'combat.unknown': 1 }));
});

test('C8C0 projectors preserve app trimming and unknown-field tolerance while strict enums stay exact', async () => {
  const c = await c0codec();
  const v = c0Leaves();
  const cases = [
    [c.readModuleActivationMode, c.projectModuleActivationMode, v.mode, 'label'],
    [c.readModuleCapability, c.projectModuleCapability, v.capability, 'state'],
    [c.readModuleReminder, c.projectModuleReminder, v.reminder, 'sourceKind'],
  ];
  for (const [read, project, value, field] of cases) {
    const input = { ...value, [field]: ' ' + value[field] + ' ', ignored: 1 };
    const before = structuredClone(input);
    assert.deepEqual(read(project(input)), value);
    assert.deepEqual(input, before);
    assert.throws(() => read(input));
  }
  const hybrid = { ...v.composition, additionalActivationCosts: undefined, extra: true };
  assert.deepEqual(c.readModuleComposition(c.projectModuleComposition(hybrid)), v.composition);
  assert.throws(() => c.readModuleComposition(hybrid));
  assert.throws(() => c.readModuleComposition(c.projectModuleComposition({
    ...hybrid, additionalActivationCosts: null,
  })));
});

test('C8C0 strict counts retain large positive integers and signed finite bonuses without C7 tightening', async () => {
  const c = await c0codec();
  const v = c0Leaves();
  const large = Number.MAX_SAFE_INTEGER + 1;
  v.mode.costs[0].amount = large;
  assert.equal(c.readModuleActivationMode(v.mode).costs[0].amount, large);
  const evolved = {
    kind: 'evolved', eligibleSourceTiers: [large], sourceOptionCount: 1,
    retainsSourceOption: true, damageBonus: -1.5, sourceTraitBonus: 0,
    evasionBonus: -2, damageDieSteps: large,
  };
  assert.deepEqual(c.readModuleComposition(evolved), evolved);
  for (const amount of [0, -1, 1.5, NaN]) {
    assert.throws(() => c.readModuleActivationMode({
      ...v.mode, costs: [{ resource: 'stress', operation: 'mark', amount }],
    }));
  }
});

test('C8C0 strict counter requires primitive enums, preserves positive fractions and adapter omits only legacy optional invalids', async () => {
  const c = await c0codec();
  const v = c0Leaves();
  const raw = { ...v.counter, markOnDamage: 0, unavailableWhenFull: 'yes', extra: true };
  const before = structuredClone(raw);
  const projected = c.readModuleCounterPolicy(c.projectModuleCounterPolicy(raw));
  assert.deepEqual(raw, before);
  assert.equal(Object.hasOwn(projected, 'markOnDamage'), false);
  assert.equal(Object.hasOwn(projected, 'unavailableWhenFull'), false);
  assert.throws(() => c.readModuleCounterPolicy(raw));
  const fractional = {
    ...v.counter, markOnDamage: 0.5,
    recoveries: [{ trigger: 'long_rest_start', amount: { kind: 'fixed', value: 0.5 } }],
  };
  assert.deepEqual(c.readModuleCounterPolicy(fractional), fractional);
  assert.throws(() => c.readModuleCounterPolicy({ ...v.counter, stateField: new String('markedStress') }));
  assert.throws(() => c.readModuleCounterPolicy({
    ...v.counter,
    recoveries: [{ trigger: new String('long_rest_start'), amount: { kind: 'matching_amount' } }],
  }));
});

test('C8C0 app counter preserves raw String-equivalent enum values and legacy throw/guard order', () => {
  const { p, sheet } = c0Leaves();
  const state = new String('markedStress');
  const trigger = { toString: () => 'long_rest_start' };
  sheet.counterPolicies[0].stateField = state;
  sheet.counterPolicies[0].recoveries[0].trigger = trigger;
  const result = readClassFeatureModulePackReadModel(p, ACTIVE_CLASSES, OWNED_CARDS)
    .modules.find(module => module.id === 'sheet-beta');
  assert.equal(result.kind, 'subsystemSheet');
  if (result.kind === 'subsystemSheet') {
    assert.equal(result.counterPolicies[0].stateField, state);
    assert.equal(result.counterPolicies[0].recoveries[0].trigger, trigger);
  }
  const bad = c0Leaves();
  bad.counter.stateField = { toString() { throw new Error('coercion thrown'); } };
  assert.throws(() => readClassFeatureModulePackReadModel(bad.p, ACTIVE_CLASSES, OWNED_CARDS), /coercion thrown/);
  bad.counter.id = '';
  assert.doesNotThrow(() => readClassFeatureModulePackReadModel(bad.p, ACTIVE_CLASSES, OWNED_CARDS));

  const recovery = c0Leaves();
  recovery.counter.recoveries[0].trigger = { toString() { throw new Error('trigger thrown'); } };
  assert.throws(() => readClassFeatureModulePackReadModel(recovery.p, ACTIVE_CLASSES, OWNED_CARDS), /trigger thrown/);
  recovery.counter.recoveries[0].amount = null;
  assert.doesNotThrow(() => readClassFeatureModulePackReadModel(recovery.p, ACTIVE_CLASSES, OWNED_CARDS));
});

test('C8C0 app structural absence/default and malformed nested leaf preserve reference fallback and siblings', () => {
  const { p, forms, sheet } = c0Leaves();
  delete sheet.createsRuntimeProfile.baseValues;
  forms.options[0].composition = {
    kind: 'hybrid', eligibleSourceTiers: [1], sourceOptionCount: 2,
    advantageCount: 2, featureCount: 1,
  };
  forms.activationModes[0].waivesModeId = 4;
  const out = readClassFeatureModulePackReadModel(p, ACTIVE_CLASSES, OWNED_CARDS);
  assert.equal(out.modules[0].kind, 'optionCatalog');
  if (out.modules[0].kind === 'optionCatalog') {
    assert.deepEqual(out.modules[0].options[0].composition.additionalActivationCosts, []);
    assert.equal(Object.hasOwn(out.modules[0].activationModes[0], 'waivesModeId'), false);
  }
  assert.deepEqual(out.modules[1].profile.baseValues, {});
  forms.activationModes[0].input = null;
  const bad = readClassFeatureModulePackReadModel(p, ACTIVE_CLASSES, OWNED_CARDS);
  assert.equal(bad.modules[0].kind, 'reference');
  assert.equal(bad.modules[1].kind, 'subsystemSheet');
});

test('C8C0 app legacy empty-array profile bases stay empty while the strict map rejects arrays', async () => {
  const codec = await c0codec();
  const { p, sheet } = c0Leaves();
  sheet.createsRuntimeProfile.baseValues = [];
  const module = readClassFeatureModulePackReadModel(p, ACTIVE_CLASSES, OWNED_CARDS)
    .modules.find(entry => entry.id === 'sheet-beta');
  assert.equal(module.kind, 'subsystemSheet');
  if (module.kind === 'subsystemSheet') assert.deepEqual(module.profile.baseValues, {});
  assert.throws(() => codec.readModuleProfileBaseValues([]));
  sheet.createsRuntimeProfile.baseValues = [1];
  assert.equal(readClassFeatureModulePackReadModel(p, ACTIVE_CLASSES, OWNED_CARDS)
    .modules.find(entry => entry.id === 'sheet-beta').kind, 'reference');
});

test('C8D shared strict catalog and subsystem choice preserve canonical leaves and reject unknown or duplicate entries', async () => {
  const { readModuleValueCatalog, readModuleSubsystemChoice } = await import('../../../src/app/enhancements/moduleStructureCodec');
  const catalog = { id: 'die', values: [{ value: 4, label: 'd4' }, { value: 6, label: 'd6' }] };
  assert.deepEqual(readModuleValueCatalog(catalog), catalog);
  assert.throws(() => readModuleValueCatalog({ ...catalog, values: [...catalog.values, catalog.values[0]] }));
  assert.throws(() => readModuleValueCatalog({ ...catalog, extra: true }));
  const choice = { input: { kind: 'choice', label: 'Increase', required: true }, options: [{ id: 'die', label: 'Die', resolution: { kind: 'scalar_step', target: 'class.combo_die_size', catalogId: 'die', direction: 1 } }] };
  assert.deepEqual(readModuleSubsystemChoice(choice), choice);
  assert.throws(() => readModuleSubsystemChoice({ ...choice, options: [...choice.options, choice.options[0]] }));
  assert.throws(() => readModuleSubsystemChoice({ ...choice, input: { ...choice.input, extra: true } }));
});

test('module strict verbatim readers preserve labels and nested request text without changing app defaults',async()=>{
  const structure=await c0codec();
  const {readModuleEnhancement,readModuleEnhancementRequest}=await import('../../../src/app/enhancements/moduleEnhancementCodec.ts');
  const enhancement={id:'e',name:' Name ',sourceText:' Source\r\n ',duration:{kind:'persistent'},profile:{scope:'primary'},
    effects:[{type:'modifier',target:'combat.evasion',operation:'add',amount:{kind:'fixed',value:-1}}]};
  assert.equal(readModuleEnhancement(enhancement).name,'Name');
  assert.deepEqual(readModuleEnhancement(enhancement,'verbatim'),enhancement);
  const request={id:'r',name:' Request ',sourceText:' Request source ',prompt:' Prompt ',input:{kind:'experience',label:' Label ',required:true},enhancement};
  assert.deepEqual(readModuleEnhancementRequest(request,'verbatim'),request);
  assert.equal(readModuleEnhancementRequest(request).prompt,'Prompt');
  const mode=structuredClone(c0Leaves().mode);mode.label=' Mode ';mode.source.sourceId='feature';
  assert.equal(structure.readModuleActivationMode(mode,'verbatim').label,' Mode ');
  assert.equal(structure.readModuleActivationMode(mode).label,'Mode');
  const catalog={id:'catalog',values:[{value:0,label:' Zero '},{value:1,label:' One '}]};
  assert.deepEqual(structure.readModuleValueCatalog(catalog,'verbatim'),catalog);
  assert.equal(structure.readModuleValueCatalog(catalog).values[0].label,'Zero');
  for(const bad of [{...catalog,values:[...catalog.values,{value:2,label:4}]},{...catalog,values:[{value:0,label:'Zero',extra:1}]}])assert.throws(()=>structure.readModuleValueCatalog(bad,'verbatim'));
  const choice={input:{kind:'choice',label:' Pick ',required:true},options:[{id:'step',label:' Step ',resolution:{kind:'scalar_step',target:'combat.proficiency',catalogId:'catalog',direction:1}}]};
  assert.deepEqual(structure.readModuleSubsystemChoice(choice,'verbatim'),choice);
  assert.equal(structure.readModuleSubsystemChoice(choice).input.label,'Pick');
  assert.throws(()=>structure.readModuleSubsystemChoice({...choice,options:[...choice.options,{...choice.options[0],id:'bad',resolution:{...choice.options[0].resolution,direction:0}}]},'verbatim'));
});
