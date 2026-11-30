import {readFileSync} from 'node:fs';
import {sourcePartKey} from '../../../src/compiler/reconstruction/recordIdentity.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readStanceReference, readStanceFlowStateCardId } from '../../../src/compiler/reconstruction/stanceReference.ts';
import { createPackModelAssembler } from '../../../src/compiler/assembly/packModelAssembler.ts';
import type { PackModelAssemblyInput } from '../../../src/compiler/contracts/model.ts';
import { driver } from './reconstructionFixtures.ts';

function fixture(): PackModelAssemblyInput {
  return {
    reconstruction: {
      requestedRoutes: driver.parser.recordSets.map((route) => route.key), records: [],
      sourceParts: new Map(), advancement: { tiers: [] },
    },
    sheetFacts: { classGuides: [], associations: [], sectionChecks: [], classAdvancementRows: [],
      deferredEquipment: [], conditionalCarriers: [], tierContributors: [] },
    meta: { id: 'test', name: 'Test', version: '1', description: '', compatibility: { minAppVersion: '1' } },
  };
}

function withClass() {
  const input = fixture();
  const span = { sourceId: driver.sources.find((source) => source.role === 'characterSheets')!.id,
    heading: 'TEST GUIDE', startLine: 1, endLineExclusive: 5 };
  const record = { id: 'test-class', name: 'Test', domainIds: [], startingEvasion: 10, startingHpSlots: 6,
    classFeatureIds: [], subclassIds: [], overviewText: 'Overview', hopeFeature: { name: 'Hope', text: 'Hope rule.' },
    startingStressSlots: 6, startingHope: 2, startingInventory: { take: [], choices: [] }, classItemChoices: [],
    backgroundQuestionPrompts: [], connectionQuestionPrompts: [], description: 'Description',
    suggestedTraits: {}, suggestedLoadout: {} };
  return {
    ...input,
    reconstruction: { ...input.reconstruction, records: [{ collection: 'classes' as const, record }] },
    sheetFacts: { ...input.sheetFacts, classGuides: [{ classId: record.id, span, description: record.description }],
      associations: [{ role: 'classGuide' as const, classId: record.id, span },
        { role: 'classSheet' as const, classId: record.id, span }] },
  };
}

test('assembly returns an exact private immutable transport root, with explicit empty description', () => {
  const input = fixture();
  const assembler = createPackModelAssembler(driver);
  const result = assembler.assemble(input);
  assert.deepEqual(Object.keys(result), ['meta', 'traits', 'classes', 'classFeatures', 'subclasses',
    'externalRulesSections', 'ancestries', 'communities', 'domains', 'cards', 'weapons', 'armors',
    'conditions', 'items', 'transformations', 'advancement']);
  assert.equal(result.meta.description, '');
  assert.deepEqual(structuredClone(result), result);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.meta.compatibility), true);
  assert.equal(Object.isFrozen(input.meta), false);
  assert.equal(Object.isFrozen(input.reconstruction.sourceParts), false);
  assert.equal(Object.isFrozen(input.reconstruction.advancement), false);
  assert.equal(Object.isFrozen(input.sheetFacts.associations), false);
  assert.notEqual(assembler.assemble(input), result);
});

test('assembly requires exact configured route scope and private driver configuration', () => {
  const config = structuredClone(driver);
  const assembler = createPackModelAssembler(config);
  config.parser.recordSets.pop();
  assert.ok(assembler.assemble(fixture()));
  for (const mutate of [
    (input: any) => input.reconstruction.requestedRoutes.pop(),
    (input: any) => input.reconstruction.requestedRoutes.push('unknown'),
    (input: any) => input.reconstruction.requestedRoutes.push(input.reconstruction.requestedRoutes[0]),
  ]) {
    const input = fixture(); mutate(input);
    const before = structuredClone(input);
    assert.throws(() => assembler.assemble(input), /route/i);
    assert.deepEqual(input, before);
  }
  const duplicate = structuredClone(driver);
  duplicate.parser.recordSets.push(duplicate.parser.recordSets[0]);
  assert.throws(() => createPackModelAssembler(duplicate), /route/i);
});

test('complete class fields and guide associations cannot be replaced by defaults', () => {
  const assembler = createPackModelAssembler(driver);
  assert.equal(assembler.assemble(withClass()).classes[0].startingHope, 2);
  for (const field of ['description', 'suggestedTraits', 'suggestedLoadout', 'startingStressSlots',
    'startingHope', 'startingInventory', 'classItemChoices', 'backgroundQuestionPrompts', 'connectionQuestionPrompts']) {
    const input = withClass();
    Reflect.deleteProperty(input.reconstruction.records[0].record, field);
    assert.throws(() => assembler.assemble(input), new RegExp(field));
  }
  const missingGuide = withClass();
  missingGuide.sheetFacts.classGuides = [];
  assert.throws(() => assembler.assemble(missingGuide), /guide/i);
  const deferred = withClass();
  deferred.sheetFacts.deferredEquipment = [{ classId: 'test-class', slot: 'primaryWeaponId', sourceName: 'Pending',
    reason: 'pendingCanonicalWeapon', span: deferred.sheetFacts.classGuides[0].span }];
  assert.throws(() => assembler.assemble(deferred), /deferred/i);
});

test('item completeness and collection-scoped identity checks preserve caller data on late failure', () => {
  const input = fixture();
  const records: any[] = [{ collection: 'items', record: { id: 'one', name: 'One', text: 'Item rule.', itemType: 'loot' } },
    { collection: 'conditions', record: { id: 'one', name: 'Condition', text: 'Condition rule.' } }];
  const assembler = createPackModelAssembler(driver);
  const valid = { ...input, reconstruction: { ...input.reconstruction, records } };
  const prior = assembler.assemble(valid);
  assert.equal(prior.items[0].id, prior.conditions[0].id);
  records.push(structuredClone(records[0]));
  assert.throws(() => assembler.assemble(valid), /duplicate/i);
  records.pop();
  for (const field of ['text', 'itemType']) {
    const bad = structuredClone(valid);
    Reflect.deleteProperty(bad.reconstruction.records[0].record, field);
    assert.throws(() => assembler.assemble(bad), new RegExp(field));
  }
  assert.equal(prior.items.length, 1);
  assert.equal(Object.isFrozen(records[0].record), false);
});

test('assembly never freezes or aliases nonempty caller advancement children', () => {
  const base = fixture();
  const input = { ...base, reconstruction: { ...base.reconstruction, advancement: { tiers: [{
    tier: 2, levelRange: [2, 4] as const,
    choice: { caption: 'Choose', chooseCount: 2, allowPreviousTierOptions: false,
      options: [{ id: 'trait', text: 'Increase a trait.', kind: 'trait-bonus' as const }] },
    fixedBenefits: { benefits: ['Gain one benefit.'] },
  }] } } };
  const result = createPackModelAssembler(driver).assemble(input);
  assert.equal(Object.isFrozen(input.reconstruction.advancement.tiers[0].levelRange), false);
  assert.equal(Object.isFrozen(input.reconstruction.advancement.tiers[0].fixedBenefits.benefits), false);
  input.reconstruction.advancement.tiers[0].fixedBenefits.benefits.push('Caller edit.');
  assert.deepEqual(result.advancement.tiers[0].fixedBenefits.benefits, ['Gain one benefit.']);
});

function weapon(id = 'weapon', slot: 'primary' | 'secondary' = 'primary') {
  return { id, name: 'Weapon', slot, tier: 1, attackTrait: { kind: 'fixed', traitId: 'agility' }, range: 'melee',
    burden: 'one-handed', damage: { terms: [{ die: 'd6', dicePerProficiency: 1 }], modifier: 0, type: 'physical' }, features: [] };
}

test('loadout references reject the wrong ordinary weapon slot while preserving independent-slot primary gear', () => {
  for (const slot of ['primary', 'secondary'] as const) {
    const input: any = withClass();
    input.reconstruction.records.push({ collection: 'weapons', record: weapon('weapon', slot) });
    input.reconstruction.records[0].record.suggestedLoadout = slot === 'primary'
      ? { secondaryWeaponId: 'weapon' } : { primaryWeaponId: 'weapon' };
    assert.throws(() => createPackModelAssembler(driver).assemble(input), /slot/i);
  }
  const input: any = withClass();
  input.reconstruction.records.push({ collection: 'weapons', record: { ...weapon(), doesNotOccupyWeaponSlot: true } });
  input.reconstruction.records[0].record.suggestedLoadout = { primaryWeaponId: 'weapon' };
  assert.equal(createPackModelAssembler(driver).assemble(input).weapons[0].doesNotOccupyWeaponSlot, true);
});

function modifier(id = 'enhancement') {
  return { id, effects: [{ type: 'modifier', target: 'combat.evasion', operation: 'add', amount: { kind: 'fixed', value: 1 } }] };
}
function buildChoice(id = 'choice') {
  return { id, label: 'Choice', kind: 'single_select', sourceText: 'Choose.', required: true,
    options: [{ id: 'option', label: 'Option', value: 'option' }] };
}

test('named nested arrays reject duplicate canonical IDs without imposing a global enhancement namespace', () => {
  const mutations = [
    (r: any) => r.hopeFeature.enhancements = [modifier(), modifier()],
    (r: any) => r.hopeFeature.buildChoices = [buildChoice(), buildChoice()],
    (r: any) => { r.hopeFeature.buildChoices = [buildChoice()]; r.hopeFeature.buildChoices[0].options.push(r.hopeFeature.buildChoices[0].options[0]); },
    (r: any) => r.advancementOptions = [{ id: 'step', choice: undefined }, { id: 'step', choice: undefined }],
  ];
  for (const mutate of mutations) {
    const input: any = withClass(); mutate(input.reconstruction.records[0].record);
    assert.throws(() => createPackModelAssembler(driver).assemble(input), /duplicate/i);
  }
  const input: any = withClass();
  input.reconstruction.records[0].record.hopeFeature.enhancements = [modifier()];
  input.reconstruction.records.push({ collection: 'conditions', record: { id: 'condition', name: 'Condition', text: 'Rule', enhancements: [modifier()] } });
  assert.ok(createPackModelAssembler(driver).assemble(input));
});

function externalFixture(kind: 'rulesReference' | 'optionCatalog' | 'subsystemSheet'): any {
  const input: any = withClass();
  input.reconstruction.records[0].record.classFeatureIds = ['feature'];
  input.reconstruction.records.push({ collection: 'classFeatures', record: { id: 'feature', name: 'Feature',
    text: 'Take the rules sheet.', classId: 'test-class' } });
  const section: any = { id: 'module', name: 'Module', text: 'Complete rules.', kind,
    sourceLink: { sourceKind: 'classFeature', sourceId: 'feature', referenceText: 'Take the rules sheet.', externalSectionId: 'module' } };
  if (kind === 'optionCatalog') Object.assign(section, { runtimeMode: { kind: 'alternateForm', defaultLabel: 'Mode' },
    actionLabel: 'Choose', options: [], activationModes: [], runtimeCapabilities: [], runtimeReminders: [] });
  if (kind === 'subsystemSheet') Object.assign(section, {
    createsRuntimeProfile: { profileKind: 'companion', defaultLabel: 'Companion', baseValues: {} },
    setupGuidance: { text: 'Set up.' }, sections: [], levelUpOptions: [],
    setupFields: [{ id: 'attack:description', label: 'Attack', helpText: 'Describe.', required: true, inputKind: 'text' },
      { id: 'attack:damageType', label: 'Damage', helpText: 'Choose.', required: true, inputKind: 'select', options: ['physical', 'magic'] }],
    experiences: { text: 'Experiences.', startingCount: 2, startingModifier: 2, newExperienceModifier: 2, examples: [] },
    attack: { text: 'Attack.', damage: 'd6', range: 'Melee', damageTypes: ['physical', 'magic'],
      descriptionFieldId: 'attack:description', damageTypeFieldId: 'attack:damageType' },
    stress: { text: 'Stress.', rules: [], recoveryRules: [], damageHandling: 'stress' },
    trainingAllowance: { startingLevel: 1, picksPerLevel: 1, bonuses: [] }, valueCatalogs: [], counterPolicies: [],
  });
  input.reconstruction.records.push({ collection: 'externalRulesSections', record: section });
  input.sheetFacts.associations.push({ role: 'externalSection', sectionId: 'module', span: input.sheetFacts.classGuides[0].span });
  return { input, section };
}

function moduleModifier(scope: 'primary' | 'sourceProfile' = 'primary') {
  return { ...modifier(), duration: { kind: 'persistent' }, profile: { scope } };
}
function fixedOption() {
  return { id: 'form', name: 'Form', text: 'Form rule.', kind: 'fixed', tier: 1, examples: [], features: [],
    traitBonus: { trait: 'Agility', value: 1 }, evasionBonus: 0,
    attack: { trait: 'Agility', range: 'Melee', damage: 'd6', damageType: 'physical' }, enhancements: [moduleModifier()] };
}

test('Companion attack references validate field input types, not just matching IDs', () => {
  const assembler = createPackModelAssembler(driver);
  assert.ok(assembler.assemble(externalFixture('subsystemSheet').input));
  for (const [id, kind] of [['attack:description', 'select'], ['attack:damageType', 'text']]) {
    const { input, section } = externalFixture('subsystemSheet');
    const field = section.setupFields.find((entry: any) => entry.id === id);
    field.inputKind = kind; field.options = ['physical'];
    assert.throws(() => assembler.assemble(input), /input|type|role/i);
  }
});

test('section source-profile templates require a declared profile while common manual gear stays valid', () => {
  const { input, section } = externalFixture('optionCatalog');
  const option = fixedOption();
  option.enhancements = [moduleModifier('sourceProfile')];
  section.options.push(option);
  assert.throws(() => createPackModelAssembler(driver).assemble(input), /profile/i);
  const companion = externalFixture('subsystemSheet');
  companion.section.levelUpOptions.push({ id: 'training', name: 'Training', text: 'Train.', maxSelections: 1,
    enhancements: [moduleModifier('sourceProfile')] });
  assert.ok(createPackModelAssembler(driver).assemble(companion.input));
  const gear: any = fixture();
  gear.reconstruction.records.push({ collection: 'weapons', record: { ...weapon(), enhancements: [{
    ...modifier(), profile: { scope: 'sourceProfile' },
  }] } });
  assert.ok(createPackModelAssembler(driver).assemble(gear));
});

test('inline equipment features keep unnamed source order and validate only supplied local IDs', () => {
  const input: any = fixture();
  const item = weapon();
  Object.assign(item, { features: [{ name: 'Repeated', text: 'First.', enhancements: [modifier()] },
    { name: 'Repeated', text: 'Second.', enhancements: [modifier()] }] });
  input.reconstruction.records.push({ collection: 'weapons', record: item });
  const assembler = createPackModelAssembler(driver);
  assert.equal(assembler.assemble(input).weapons[0].features.length, 2);
  Object.assign(item.features[0], { id: 'named' }); Object.assign(item.features[1], { id: 'named' });
  assert.throws(() => assembler.assemble(input), /duplicate/i);
  Reflect.deleteProperty(item.features[1], 'id');
  item.features[0].enhancements.push(modifier());
  assert.throws(() => assembler.assemble(input), /duplicate/i);
});

function carrierFixture(): any {
  const input: any = withClass();
  const text = 'Choose a spell carrier.';
  const selector = { sourceId: driver.parser.rulesSourceId, recordSet: 'characterCreationStartingEquipment',
    parentIds: [], localId: 'rules::step-5', part: 'text', slice: { start: 6, end: 6 + text.length } };
  input.reconstruction.sourceParts.set(JSON.stringify({ sourceId: selector.sourceId, recordSet: selector.recordSet,
    parentIds: [], localId: selector.localId }), { name: 'Step 5', text: 'Rule: ' + text });
  input.reconstruction.records.push({ collection: 'items', record: { id: 'focus', name: 'Focus examples', text: 'Carry spells.',
    itemType: 'spellcasting-focus', carriesSpells: true, classIds: ['test-class'] } });
  input.sheetFacts.conditionalCarriers = [{ classId: 'test-class', itemId: 'focus', text,
    selection: 'playerChoice', disposition: 'manual', conditionSource: selector, span: input.sheetFacts.classGuides[0].span }];
  return input;
}

test('manual carrier guidance preserves exact source text, deduplicates and never changes grants', () => {
  const input = carrierFixture();
  const before = structuredClone(input);
  input.sheetFacts.conditionalCarriers.push(structuredClone(input.sheetFacts.conditionalCarriers[0]));
  const model = createPackModelAssembler(driver).assemble(input);
  assert.deepEqual(model.classes[0].startingInventory.guidance, ['Choose a spell carrier.']);
  assert.deepEqual(model.classes[0].startingInventory.take, before.reconstruction.records[0].record.startingInventory.take);
  assert.equal(model.items.length, 1);
  assert.equal(Object.isFrozen(input.sheetFacts.conditionalCarriers[0].conditionSource), false);
  input.reconstruction.records[0].record.startingInventory.guidance = ['Choose a spell carrier.'];
  assert.deepEqual(createPackModelAssembler(driver).assemble(input), model);
});

test('manual carrier ownership/source/conflicts reject atomically at the complete-model boundary', () => {
  const mutations = [
    (x: any) => x.sheetFacts.conditionalCarriers[0].selection = 'automatic',
    (x: any) => x.sheetFacts.conditionalCarriers[0].conditionSource.sourceId = driver.sources.find(s => s.id !== driver.parser.rulesSourceId)!.id,
    (x: any) => x.sheetFacts.conditionalCarriers[0].conditionSource.recordSet = 'classes',
    (x: any) => x.sheetFacts.conditionalCarriers[0].conditionSource.localId = 'wrong',
    (x: any) => x.sheetFacts.conditionalCarriers[0].conditionSource.parentIds = ['wrong'],
    (x: any) => x.sheetFacts.conditionalCarriers[0].text = 'Unbound guidance.',
    (x: any) => x.sheetFacts.conditionalCarriers[0].classId = 'wrong',
    (x: any) => x.sheetFacts.conditionalCarriers[0].itemId = 'wrong',
    (x: any) => x.sheetFacts.conditionalCarriers[0].span = { ...x.sheetFacts.conditionalCarriers[0].span, sourceId: 'wrong' },
    (x: any) => x.reconstruction.records[1].record.carriesSpells = false,
    (x: any) => x.reconstruction.records[1].record.classIds = ['wrong'],
    (x: any) => x.sheetFacts.conditionalCarriers = [],
    (x: any) => x.reconstruction.records[0].record.startingInventory.guidance = ['Conflict.'],
  ];
  for (const mutate of mutations) {
    const input = carrierFixture(); mutate(input);
    const before = structuredClone(input);
    assert.throws(() => createPackModelAssembler(driver).assemble(input));
    assert.deepEqual(input, before);
  }
});

function relatedFixture(kind: 'optionCatalog' | 'subsystemSheet' = 'optionCatalog'): any {
  const { input, section } = externalFixture(kind);
  const owner = input.reconstruction.records[0].record;
  Object.assign(owner, { domainIds: ['domain'], subclassIds: ['sub'], classItemChoices: ['class-item'],
    startingInventory: { take: [{ kind: 'item', itemId: 'class-item', quantity: 1 }], choices: [] },
    suggestedLoadout: { primaryWeaponId: 'weapon', secondaryWeaponId: 'secondary', armorId: 'armor' },
    valueCatalogs: [{ id: 'catalog', values: [{ value: 4, label: 'd4' }, { value: 6, label: 'd6' }] }],
    advancementOptions: [{ id: 'advance', tier: 2, name: 'Advance', text: 'Advance rule.', maxSelections: 1,
      choice: { input: { kind: 'choice', label: 'Step', required: true }, options: [{ id: 'step', label: 'Step',
        resolution: { kind: 'scalar_step', target: 'combat.evasion', catalogId: 'catalog', direction: 1 } }] } }],
  });
  input.reconstruction.records.push(
    { collection: 'traits', record: { id: 'agility', name: 'Agility', description: 'Trait.', quickUse: 'Move.' } },
    { collection: 'domains', record: { id: 'domain', name: 'Domain', description: 'Domain.', classIds: ['test-class'] } },
    { collection: 'subclasses', record: { id: 'sub', name: 'Subclass', classId: 'test-class', description: 'Subclass.',
      foundationFeatureText: 'Foundation rule.', foundationCardId: 'foundation', upgradeCardIds: ['upgrade'], spellcastTraitId: 'agility' } },
    { collection: 'cards', record: { id: 'foundation', name: 'Foundation', text: 'Foundation rule.', subclassId: 'sub', cardType: 'subclass' } },
    { collection: 'cards', record: { id: 'upgrade', name: 'Upgrade', text: 'Upgrade rule.', subclassId: 'sub', cardType: 'subclass' } },
    { collection: 'cards', record: { id: 'domain-card', name: 'Domain Card', text: 'Card rule.', cardType: 'domain',
      domainId: 'domain', level: 1, cardKind: 'ability', recallCost: 0 } },
    { collection: 'items', record: { id: 'class-item', name: 'Item', text: 'Item rule.', itemType: 'class-item', classIds: ['test-class'] } },
    { collection: 'weapons', record: weapon() }, { collection: 'weapons', record: weapon('secondary', 'secondary') },
    { collection: 'armors', record: { id: 'armor', name: 'Armor', tier: 1, baseThresholds: { minor: 0, major: 5, severe: 10 },
      armorScore: 1, armorSlots: 1, features: [] } },
  );
  if (kind === 'optionCatalog') {
    const fixed = fixedOption();
    fixed.features = [{ id: 'feature', name: 'Feature', text: 'Feature.', enhancements: [moduleModifier()] }];
    section.options = [fixed, { id: 'evolved', name: 'Evolved', text: 'Evolve.', tier: 2, examples: [], features: [], kind: 'evolved',
      composition: { kind: 'evolved', eligibleSourceTiers: [1], sourceOptionCount: 1, retainsSourceOption: true,
        damageBonus: 1, sourceTraitBonus: 1, evasionBonus: 1 } },
      { ...fixedOption(), id: 'hybrid', kind: 'hybrid', tier: 3, composition: { kind: 'hybrid', eligibleSourceTiers: [1],
        sourceOptionCount: 2, advantageCount: 1, featureCount: 1, additionalActivationCosts: [] } }];
    section.activationModes = [{ id: 'normal', label: 'Activate', source: { sourceKind: 'classFeature', sourceId: 'feature' }, costs: [],
      input: { id: 'trait', kind: 'singleton_scalar', label: 'Trait', category: 'trait', required: true, enhancements: [moduleModifier()] } },
      { id: 'free', label: 'Free', source: { sourceKind: 'classHopeFeature', sourceId: 'test-class' }, costs: [], waivesModeId: 'normal' }];
    section.runtimeCapabilities = [{ id: 'capability', state: 'retained' }];
    section.runtimeReminders = [{ id: 'reminder', runtimeModeKind: 'alternateForm', sourceKind: 'subclassCard', sourceId: 'foundation' }];
  } else {
    section.sections = [{ id: 'rules', name: 'Rules', text: 'Rules.', kind: 'rules' },
      { id: 'step', name: 'Step', text: 'Step.', kind: 'setupStep', step: 1 }];
    section.attack.ruleSectionIds = ['rules']; section.experiences.ruleSectionIds = ['rules'];
    section.trainingAllowance.bonuses = [{ sourceKind: 'subclassCard', sourceId: 'foundation', count: 1 }];
    section.valueCatalogs = owner.valueCatalogs;
    section.counterPolicies = [{ id: 'stress', stateField: 'markedStress', maximumKey: 'resource.max_stress', recoveries: [] }];
    section.levelUpOptions = [{ id: 'training', name: 'Training', text: 'Train.', maxSelections: 1,
      enhancements: [moduleModifier('sourceProfile')], choice: owner.advancementOptions[0].choice,
      enhancementRequestTemplates: [{ id: 'request', prompt: 'Choose experience.', input: { kind: 'experience', label: 'Experience', required: true },
        enhancement: moduleModifier('sourceProfile') }] }];
  }
  return { input, section, owner };
}

test('complete related records preserve subclass, catalogs, composition and Companion source contracts', () => {
  const assembler = createPackModelAssembler(driver);
  const catalog = assembler.assemble(relatedFixture().input);
  assert.equal(catalog.subclasses[0].spellcastTraitId, 'agility');
  assert.equal(catalog.externalRulesSections[0].kind, 'optionCatalog');
  const companion = assembler.assemble(relatedFixture('subsystemSheet').input);
  assert.equal(companion.externalRulesSections[0].kind, 'subsystemSheet');
});

test('complete model rejects dangling and nonreciprocal canonical relationships', () => {
  const mutations = [
    (c: any) => c.owner.domainIds = ['missing'],
    (c: any) => c.input.reconstruction.records.find((r: any) => r.collection === 'domains').record.classIds = [],
    (c: any) => c.input.reconstruction.records.find((r: any) => r.collection === 'domains').record.classIds = ['missing'],
    (c: any) => c.input.reconstruction.records.find((r: any) => r.collection === 'classFeatures').record.classId = 'missing',
    (c: any) => c.owner.classFeatureIds = [],
    (c: any) => c.owner.subclassIds = [],
    (c: any) => c.input.reconstruction.records.find((r: any) => r.collection === 'subclasses').record.classId = 'missing',
    (c: any) => c.input.reconstruction.records.find((r: any) => r.collection === 'subclasses').record.foundationCardId = 'domain-card',
    (c: any) => c.input.reconstruction.records.find((r: any) => r.collection === 'subclasses').record.spellcastTraitId = 'missing',
    (c: any) => c.input.reconstruction.records.find((r: any) => r.record.id === 'foundation').record.subclassId = 'missing',
    (c: any) => c.input.reconstruction.records.find((r: any) => r.record.id === 'upgrade').record.subclassId = 'wrong',
    (c: any) => c.input.reconstruction.records.find((r: any) => r.record.id === 'domain-card').record.domainId = 'missing',
    (c: any) => c.owner.classItemChoices = ['missing'],
    (c: any) => c.input.reconstruction.records.find((r: any) => r.collection === 'items').record.classIds = ['missing'],
    (c: any) => c.owner.startingInventory.take[0].itemId = 'missing',
    (c: any) => c.owner.suggestedLoadout.armorId = 'missing',
    (c: any) => c.owner.advancementOptions[0].choice.options[0].resolution.catalogId = 'missing',
    (c: any) => c.owner.advancementOptions[0].choice.options[0].resolution.target = 'missing',
    (c: any) => c.section.sourceLink.externalSectionId = 'wrong',
    (c: any) => c.section.sourceLink.sourceId = 'missing',
    (c: any) => c.section.activationModes[1].waivesModeId = 'missing',
    (c: any) => c.section.runtimeReminders[0].sourceId = 'domain-card',
    (c: any) => c.section.options[1].composition.eligibleSourceTiers = [9],
  ];
  for (const mutate of mutations) {
    const c = relatedFixture(); mutate(c);
    const before = structuredClone(c.input);
    assert.throws(() => createPackModelAssembler(driver).assemble(c.input));
    assert.deepEqual(c.input, before);
  }
});

test('complete external variants require every applicable source-owned enrichment', () => {
  const fields = {
    optionCatalog: ['runtimeMode', 'actionLabel', 'options', 'activationModes', 'runtimeCapabilities', 'runtimeReminders'],
    subsystemSheet: ['createsRuntimeProfile', 'sections', 'setupFields', 'levelUpOptions', 'setupGuidance', 'experiences',
      'attack', 'stress', 'trainingAllowance', 'valueCatalogs', 'counterPolicies'],
  } as const;
  const assembler = createPackModelAssembler(driver);
  for (const kind of ['optionCatalog', 'subsystemSheet'] as const) {
    for (const field of fields[kind]) {
      const c = externalFixture(kind); delete c.section[field];
      assert.throws(() => assembler.assemble(c.input), new RegExp(field));
    }
  }
  for (const change of [
    (s: any) => delete s.kind,
    (s: any) => s.runtimeMode = { kind: 'alternateForm', defaultLabel: 'Invalid' },
  ]) {
    const c = externalFixture('rulesReference'); change(c.section);
    assert.throws(() => assembler.assemble(c.input));
  }
  const profile = externalFixture('subsystemSheet'); delete profile.section.createsRuntimeProfile.baseValues;
  assert.throws(() => assembler.assemble(profile.input), /baseValues/);
  const subclass = relatedFixture();
  delete subclass.input.reconstruction.records.find((r: any) => r.collection === 'subclasses').record.foundationFeatureText;
  assert.throws(() => assembler.assemble(subclass.input), /foundationFeatureText/);
});

test('option, subsection, setup and advancement completeness reject unresolved source variants', () => {
  const changes = [
    (s: any) => delete s.options[0].tier,
    (s: any) => delete s.options[0].examples,
    (s: any) => delete s.options[0].features,
    (s: any) => delete s.options[0].traitBonus,
    (s: any) => delete s.options[0].evasionBonus,
    (s: any) => delete s.options[0].attack,
    (s: any) => delete s.options[0].enhancements,
    (s: any) => s.options[0].composition = s.options[1].composition,
    (s: any) => s.options[1].traitBonus = { trait: 'Agility', value: 1 },
    (s: any) => s.options[1].composition.kind = 'hybrid',
    (s: any) => delete s.options[2].composition,
    (s: any) => s.options[2].composition.kind = 'evolved',
    (s: any) => delete s.options[2].kind,
  ];
  const assembler = createPackModelAssembler(driver);
  for (const change of changes) {
    const c = relatedFixture(); change(c.section);
    assert.throws(() => assembler.assemble(c.input));
  }
  for (const change of [
    (s: any) => delete s.sections[0].kind,
    (s: any) => s.sections[0].step = 1,
    (s: any) => delete s.sections[1].step,
    (s: any) => delete s.setupFields[0].label,
    (s: any) => delete s.setupFields[0].helpText,
    (s: any) => delete s.setupFields[0].required,
    (s: any) => delete s.setupFields[0].inputKind,
    (s: any) => delete s.setupFields[1].options,
    (s: any) => delete s.levelUpOptions[0].maxSelections,
    (s: any) => s.attack.ruleSectionIds = ['missing'],
    (s: any) => s.trainingAllowance.bonuses[0].sourceId = 'domain-card',
    (s: any) => s.counterPolicies[0].maximumKey = 'missing',
  ]) {
    const c = relatedFixture('subsystemSheet'); change(c.section);
    assert.throws(() => assembler.assemble(c.input));
  }
  for (const change of [
    (r: any) => delete r.advancement,
    (r: any) => delete r.advancement.tiers[0].choice.chooseCount,
    (r: any) => delete r.advancement.tiers[0].choice.allowPreviousTierOptions,
    (r: any) => delete r.advancement.tiers[0].choice.options[0].kind,
  ]) {
    const c: any = fixture();
    c.reconstruction.advancement = { tiers: [{ tier: 2, levelRange: [2, 4], fixedBenefits: { benefits: [] },
      choice: { caption: 'Choose', chooseCount: 2, allowPreviousTierOptions: false,
        options: [{ id: 'one', text: 'One', kind: 'trait-bonus' }] } }] };
    change(c.reconstruction); assert.throws(() => assembler.assemble(c));
  }
});

test('explicit meta and inventory choice labels are required while valid empty description and zero values survive', () => {
  const assembler = createPackModelAssembler(driver);
  for (const field of ['id', 'name', 'version']) {
    const input: any = fixture(); input.meta[field] = '';
    assert.throws(() => assembler.assemble(input), /meta/);
  }
  const incompatible: any = fixture(); incompatible.meta.compatibility.minAppVersion = '';
  assert.throws(() => assembler.assemble(incompatible), /meta/);
  const missingDescription: any = fixture(); delete missingDescription.meta.description;
  assert.throws(() => assembler.assemble(missingDescription), /description/);
  const c = relatedFixture();
  c.owner.startingHope = 0;
  c.owner.startingInventory.choices = [{ id: 'choose', label: 'Manual choice', choose: 1,
    options: [{ kind: 'item', itemId: 'class-item', quantity: 1 }] }];
  assert.equal(assembler.assemble(c.input).classes[0].startingHope, 0);
  delete c.owner.startingInventory.choices[0].label;
  assert.throws(() => assembler.assemble(c.input), /choice label/);
});

function testAction(id = 'action') {
  return { id, activationLabel: 'Activate', sourceText: 'Action source.', effectExpiration: { kind: 'manual' }, selectionCount: 1,
    options: [{ id: 'option', label: 'Option', sourceText: 'Option source.', enhancements: [modifier()] }] };
}

test('runtime and module owned identities reject duplicate contributions but allow separate source namespaces', () => {
  for (const mutate of [
    (c: any) => {
      c.owner.hopeFeature.runtimeActions = [testAction()];
      c.input.reconstruction.records.find((r: any) => r.collection === 'classFeatures').record.runtimeActions = [testAction()];
    },
    (c: any) => {
      for (const id of ['foundation', 'upgrade']) c.input.reconstruction.records.find((r: any) => r.record.id === id).record.runtimeActions = [testAction()];
    },
    (c: any) => {
      const grant = { id: 'grant', kind: 'weapon', equipmentId: 'weapon', condition: { kind: 'no_active_weapons' }, effectiveSlot: 'primary' };
      c.input.reconstruction.records.find((r: any) => r.collection === 'classFeatures').record.equipmentGrants = [grant, grant];
    },
    (c: any) => c.section.options[0].features[0].enhancements.push(moduleModifier()),
  ]) {
    const c = relatedFixture(); mutate(c);
    assert.throws(() => createPackModelAssembler(driver).assemble(c.input), /duplicate/i);
  }
  const c = relatedFixture();
  c.owner.hopeFeature.runtimeActions = [testAction()];
  c.input.reconstruction.records.find((r: any) => r.record.id === 'domain-card').record.runtimeActions = [testAction()];
  assert.ok(createPackModelAssembler(driver).assemble(c.input));
  const request = relatedFixture('subsystemSheet');
  request.section.levelUpOptions[0].enhancementRequestTemplates.push(request.section.levelUpOptions[0].enhancementRequestTemplates[0]);
  assert.throws(() => createPackModelAssembler(driver).assemble(request.input), /duplicate/i);
});

test('external source links and runtime references resolve exact known owners in the same class', () => {
  for (const sourceKind of ['subclassFoundation', 'subclassCard']) {
    const c = relatedFixture();
    c.section.sourceLink.sourceKind = sourceKind;
    c.section.sourceLink.sourceId = sourceKind === 'subclassFoundation' ? 'sub' : 'foundation';
    c.section.sourceLink.referenceText = sourceKind === 'subclassFoundation' ? 'Foundation rule.' : 'Foundation rule.';
    c.section.activationModes[0].source = { sourceKind: 'subclassFoundation', sourceId: 'sub' };
    assert.ok(createPackModelAssembler(driver).assemble(c.input));
  }
  const c = relatedFixture();
  const extra = withClass();
  const owner = { ...extra.reconstruction.records[0].record, id: 'other' };
  c.input.reconstruction.records.push({ collection: 'classes', record: owner });
  c.input.sheetFacts.classGuides.push({ ...extra.sheetFacts.classGuides[0], classId: 'other' });
  c.input.sheetFacts.associations.push(...extra.sheetFacts.associations.map((fact) => ({ ...fact, classId: 'other' })));
  c.section.activationModes[1].source.sourceId = 'other';
  assert.throws(() => createPackModelAssembler(driver).assemble(c.input), /foreign/i);
});

test('assembly rejects unsupported root advancement choice scope while preserving local subsystem choices',()=>{
 const input=fixture();
 input.reconstruction.advancement={tiers:[{tier:2,levelRange:[2,4],fixedBenefits:{benefits:[]},choice:{caption:'Choose',chooseCount:1,allowPreviousTierOptions:false,
  options:[{id:'trait-bonus',text:'Trait',kind:'trait-bonus',choice:{input:{kind:'choice',label:'Pick',required:true},options:[{id:'step',label:'Step',resolution:{kind:'scalar_step',target:'combat.proficiency',catalogId:'unowned',direction:1}}]}}]}}]};
 assert.throws(()=>createPackModelAssembler(driver).assemble(input),/advancement.*choice|catalogue scope/i);
});


function sourceCarrierFixture() {
  const input=carrierFixture();
  const rulesId='1'.repeat(32),otherRules='2'.repeat(32),sheetId='3'.repeat(32);
  input.reconstruction.sourceParts=new Map();
  const source={sourceId:rulesId,recordSet:'characterCreationStartingEquipment',parentIds:[],localId:'rules::step-5'};
  const duplicate={...source,sourceId:otherRules};
  const text='Rule: Choose a spell carrier.';
  for(const selector of [source,duplicate])input.reconstruction.sourceParts.set(sourcePartKey(selector),{name:'Step 5',text});
  input.sheetFacts.conditionalCarriers[0].conditionSource={...source,part:'text',slice:{start:6,end:text.length}};
  for(const fact of [...input.sheetFacts.classGuides,...input.sheetFacts.associations,...input.sheetFacts.conditionalCarriers])fact.span={...fact.span,sourceId:sheetId};
  input.bindings=[{sourceId:rulesId,format:'daggerheart-rules-v2',pdfSha256:'a'.repeat(64)},{sourceId:otherRules,format:'daggerheart-rules-v2',pdfSha256:'b'.repeat(64)},{sourceId:sheetId,format:'daggerheart-character-sheets-v2',pdfSha256:'c'.repeat(64)}];
  input.contributors=[{target:{collection:'classes',parentIds:[],localId:'test-class'},sources:[source,duplicate]}];
  return input;
}

test('source-bound assembly uses actual class contributors and runtime bindings for manual carrier guidance',()=>{
  const format=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
  const input=sourceCarrierFixture();const before=structuredClone(input);
  const model=(createPackModelAssembler as any)(format).assemble(input);
  assert.deepEqual(model.classes[0].startingInventory.guidance,['Choose a spell carrier.']);
  assert.deepEqual(input,before);assert.equal(Object.isFrozen(input.bindings[0]),false);
});

test('source-bound assembly rejects foreign or missing Step5 origins and validates every coalesced source',()=>{
  const format=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
  const mutations=[
    (x:any)=>{x.contributors=[];},
    (x:any)=>{x.contributors[0].target.localId='foreign-class';},
    (x:any)=>{x.bindings[0].format='daggerheart-character-sheets-v2';},
    (x:any)=>{x.bindings=x.bindings.slice(1);},
    (x:any)=>{const source=x.contributors[0].sources[1];x.reconstruction.sourceParts.set(sourcePartKey(source),{name:'Step 5',text:'Changed conditional source'});},
    (x:any)=>{x.reconstruction.sourceParts.delete(sourcePartKey(x.contributors[0].sources[1]));},
    (x:any)=>{x.contributors[0].sources[1].localId='unrelated';},
  ];
  for(const mutate of mutations){const input=sourceCarrierFixture();mutate(input);assert.throws(()=>(createPackModelAssembler as any)(format).assemble(input));}
});

test('linked stance rules compile four tiers of stable options and retain full reference', () => {
  const c = externalFixture('rulesReference');
  c.input.reconstruction.records[0].record.subclassIds = ['artist'];
  c.input.reconstruction.records.push(
    { collection: 'subclasses', record: { id: 'artist', name: 'Artist', classId: 'test-class',
      description: 'Artist.', foundationFeatureText: 'Take the rules sheet.', foundationCardId: 'foundation', upgradeCardIds: ['flow'] } },
    { collection: 'cards', record: { id: 'foundation', name: 'Foundation', text: 'Take the rules sheet.',
      subclassId: 'artist', cardType: 'subclass' } },
    { collection: 'cards', record: { id: 'flow', name: 'Mastery', subclassId: 'artist', cardType: 'subclass',
      text: "An original unreviewed fixture action." } },
  );
  c.section.sourceLink.sourceKind = 'subclassFoundation';
  c.section.sourceLink.sourceId = 'artist';
  c.section.text = 'TRAINING REFERENCE\nSTANCE FEATURES\n' + [1, 2, 3, 4].map(tier => (
    'TIER ' + tier + '\n' + ['A', 'B', 'C', 'D'].map(name =>
      name + [' One', ' Two', ' Three', ' Four'][tier - 1] + ':\n' + 'Exact rule ' + tier + name + '.',
    ).join('\n')
  )).join('\n');
  c.section.text = c.section.text.replace('Exact rule 1B.', 'Gain a +1 bonus to your attack rolls.');
  const model = createPackModelAssembler(driver).assemble(c.input);
  const section = model.externalRulesSections[0];
  assert.equal(section.kind, 'rulesReference');
  assert.equal(section.text, c.section.text);
  assert.equal(section.stances?.length, 16);
  assert.deepEqual(section.stances?.[0], { id: section.id + ':a-one', name: 'A One', tier: 1, text: 'Exact rule 1A.' });
  assert.equal(section.flowStateCardId, undefined);
  assert.equal(section.stances?.[1]?.runtime, undefined);
  const original = c.section.text;
  for (const [invalid, error] of [
    [original.replace('TIER 2', 'TIER 4'), /Invalid stance tier order/],
    [original.replace('Exact rule 1A.\n', ''), /Missing stance rule text/],
    [original.replace('B One:', 'A One:'), /Expected 16 unique stances/],
  ] as const) {
    c.section.text = invalid;
    assert.throws(() => createPackModelAssembler(driver).assemble(c.input), error);
  }
});
