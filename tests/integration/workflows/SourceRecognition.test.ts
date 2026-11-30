import { createInterpretedMetadataMerger } from '../../../src/compiler/merging/metadataMerger.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {nativeTestModelPath} from '../../nativeSourceInputs.mjs';
import {sourceDriver as driver} from '../../unit/compiler/reconstructionFixtures.ts';
import {createPackModelAssembler} from '../../../src/compiler/assembly/packModelAssembler.ts';
import type {PackModelAssemblyInput} from '../../../src/compiler/contracts/model.ts';
import {readStanceReference,readStanceFlowStateCardId} from '../../../src/compiler/reconstruction/stanceReference.ts';
import {modelClassFeature,modelCard} from '../../../src/compiler/runtime/modelRecordDecoder.ts';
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

function reviewedStanceFixture() {
  const model = JSON.parse(readFileSync(nativeTestModelPath(), 'utf8'));
  const section = model.externalRulesSections.find((row: any) => row.id === 'martial-stances');
  const subclass = model.subclasses.find((row: any) => row.id === 'martial-artist');
  const rows = [{ collection: 'subclasses', record: subclass }, ...model.cards
    .filter((row: any) => row.subclassId === subclass.id).map((record: any) => ({ collection: 'cards', record }))];
  return { section, rows };
}

function canonicalRuntimeFeature(id: string) {
  return JSON.parse(readFileSync(nativeTestModelPath(), 'utf8')).classFeatures.find((row: any) => row.id === id);
}

test('Favor runtime support comes from the authored resource rule on its owning class feature', () => {
  const input = withClass();
  input.reconstruction.records[0]!.record.classFeatureIds = ['warlock-favor', 'same-name'];
  const records = input.reconstruction.records as PackModelAssemblyInput['reconstruction']['records'];
  const favorText = canonicalRuntimeFeature('warlock-favor').text;
  const rewritten = { ...input, reconstruction: { ...input.reconstruction, records: [...records,
    { collection: 'classFeatures' as const, record: { id: 'warlock-favor', classId: 'test-class', name: 'Test', text: favorText } },
    { collection: 'classFeatures' as const, record: { id: 'same-name', classId: 'test-class', name: 'Favor', text: 'Flavor text.' } },
  ] } };
  const rows = createPackModelAssembler(driver).assemble(rewritten).classFeatures;
  assert.equal(rows[0]?.playResource, 'favor');
  assert.equal(rows[1]?.playResource, undefined);
});

test('Patron Die progression is source-owned typed metadata', () => {
  const input = withClass();
  input.reconstruction.records[0]!.record.classFeatureIds = ['warlock-patron-s-pact'];
  const rewritten = { ...input, reconstruction: { ...input.reconstruction, records: [...input.reconstruction.records,
    { collection: 'classFeatures' as const, record: { id: 'warlock-patron-s-pact', classId: 'test-class', name: 'Test',
      text: canonicalRuntimeFeature('warlock-patron-s-pact').text } },
  ] } };
  const record = createPackModelAssembler(driver).assemble(rewritten).classFeatures[0];
  assert.deepEqual(record?.patronDieByLevel, [{ level: 1, dieSize: 6 }, { level: 5, dieSize: 8 }]);
});

test('Prayer Dice capability is derived from its authored class resource rule, not feature names', () => {
  const input = withClass();
  const text = canonicalRuntimeFeature('seraph-prayer-dice').text;
  input.reconstruction.records[0]!.record.classFeatureIds = ['seraph-prayer-dice', 'decoy'];
  const records = input.reconstruction.records as PackModelAssemblyInput['reconstruction']['records'];
  const rows = createPackModelAssembler(driver).assemble({ ...input, reconstruction: { ...input.reconstruction, records: [...records,
    { collection: 'classFeatures' as const, record: { id: 'seraph-prayer-dice', classId: 'test-class', name: 'Any', text } },
    { collection: 'classFeatures' as const, record: { id: 'decoy', classId: 'test-class', name: 'Prayer Dice', text: 'Flavor.' } },
  ] } }).classFeatures;
  assert.equal(rows.find(row => row.id === 'seraph-prayer-dice')?.playResource, 'prayer-dice');
  assert.equal(rows.find(row => row.id === 'decoy')?.playResource, undefined);
});

test('Slayer Dice capability comes from subclass card source rules rather than names', () => {
  const input = withClass();
  const text = JSON.parse(readFileSync(nativeTestModelPath(), 'utf8')).cards.find((row: any) => row.playResource === 'slayer-dice').text;
  input.reconstruction.records[0]!.record.subclassIds = ['sub'];
  input.reconstruction.records.push(
    { collection: 'subclasses', record: { id: 'sub', name: 'Any', classId: 'test-class', description: 'Rule', foundationFeatureText: text, foundationCardId: 'subclass-call-of-the-slayer-foundation-slayer', upgradeCardIds: [] } },
    { collection: 'cards', record: { id: 'subclass-call-of-the-slayer-foundation-slayer', name: 'Any', text, subclassId: 'sub', cardType: 'subclass' } },
  );
  const card = createPackModelAssembler(driver).assemble(input).cards.find(row => row.id === 'subclass-call-of-the-slayer-foundation-slayer');
  assert.equal(card?.cardType === 'subclass' ? card.playResource : undefined, 'slayer-dice');
});

test('advancing damage die metadata is source-backed and independent of action or feature name', () => {
  const input = withClass();
  const text = canonicalRuntimeFeature('guardian-unstoppable').text;
  input.reconstruction.records[0]!.record.classFeatureIds = ['guardian-unstoppable'];
  input.reconstruction.records.push({ collection: 'classFeatures', record: { id: 'guardian-unstoppable', classId: 'test-class', name: 'Any', text,
    runtimeActions: [{ id: 'unstoppable', activationLabel: 'Activate Any', sourceText: text, effectExpiration: { kind: 'scene' }, selectionCount: 1,
      options: [{ id: 'unstoppable', label: 'Any', sourceText: text, enhancements: [] }] }] } });
  const action = createPackModelAssembler(driver).assemble(input).classFeatures[0]!.runtimeActions![0]!;
  assert.deepEqual(action.advancingDie, { target: 'combat.damage', dieSizesByLevel: [{ level: 1, dieSize: 4 }, { level: 5, dieSize: 6 }] });
});

test('advancing die extraction rejects incomplete or mismatched authored lifecycle clauses', async () => {
  const { readAdvancingActionDie } = await import('../../../src/compiler/reconstruction/advancingActionDie');
  const source = JSON.parse(readFileSync(nativeTestModelPath(), 'utf8')).classFeatures.find((entry: { id: string }) => entry.id === 'guardian-unstoppable').text as string;
  assert.ok(readAdvancingActionDie(source, 'guardian-unstoppable:unstoppable'));
  for (const invalid of [source.replace('At level 1,', 'At level 2,'), source.replace(/At level 5,/g, 'At level 0,'),
    source.replace('At level 5, your Unstoppable Die', 'At level 5, your Different Die'),
    source.replace('starting with the 1 value facing up.', 'starting with another face.'),
    source.replace(/After[^.]*\./u, 'An invented changed trigger.'),
    source.replace(/increase the[^.]*\./u, 'An invented changed increment.'),
    source.replace(/When the die[^.]*\./u, 'An invented changed expiration.'),
    source.replace(/add the current[^.]*\./u, 'An invented changed bonus.')]) {
    assert.notEqual(invalid, source);
    assert.throws(() => readAdvancingActionDie(invalid, 'guardian-unstoppable:unstoppable'), /fingerprint/);
  }
});

test('reviewed stance recognition binds exact rules to scoped identities and preserves imported display', () => {
  const { section } = reviewedStanceFixture();
  assert.deepEqual(readStanceReference(section.id, section.text), section.stances);
  const spaced = section.text.replaceAll('Gain a ', 'Gain  a ');
  assert.equal(readStanceReference(section.id, spaced)?.[0]?.text, section.stances[0].text.replace('Gain a ', 'Gain  a '));
  assert.throws(() => readStanceReference(section.id, section.text.replace('bonus to damage', 'penalty to damage')), /martial-stances.*fingerprint/i);
  assert.throws(() => readStanceReference(section.id, section.text.replace('Favored:', 'Unreviewed:')), /martial-stances.*fingerprint/i);
  assert.throws(() => readStanceReference(section.id, section.text.replace('STANCE FEATURES', 'OTHER FEATURES')), /martial-stances/i);
  assert.equal(readStanceReference('unreviewed-reference', section.text)?.some(row => row.runtime), false);
});

test('Flow State requires linked reviewed card identity and exact contextual rules', () => {
  const { rows, section } = reviewedStanceFixture();
  assert.equal(readStanceFlowStateCardId('martial-artist', rows), section.flowStateCardId);
  const changed = structuredClone(rows);
  const card = changed.find(row => row.record.id === section.flowStateCardId)!;
  card.record.text = card.record.text.replace('mark a Stress', 'clear a Stress');
  assert.throws(() => readStanceFlowStateCardId('martial-artist', changed), /martial-artist.*fingerprint/i);
  assert.throws(() => readStanceFlowStateCardId('martial-artist', rows.filter(row => row.record.id !== section.flowStateCardId)), /martial-artist.*missing/i);
  assert.throws(() => readStanceFlowStateCardId('martial-artist', [...rows, rows.find(row => row.record.id === section.flowStateCardId)!]), /martial-artist.*ambiguous/i);
  const unlinked = structuredClone(rows);
  unlinked[0].record.upgradeCardIds = [];
  assert.throws(() => readStanceFlowStateCardId('martial-artist', unlinked), /martial-artist.*missing/i);
  assert.equal(readStanceFlowStateCardId('other', rows), undefined);
  assert.equal(readStanceFlowStateCardId('martial-artist', []), undefined);
  const spaced = structuredClone(rows);
  spaced.find(row => row.record.id === section.flowStateCardId)!.record.text += '  \n';
  assert.equal(readStanceFlowStateCardId('martial-artist', spaced), section.flowStateCardId);
});

test('known resource and advancing-die rules reject changed operative text instead of losing automation', async () => {
  const { completeClassFeature, completeCard } = await import('../../../src/compiler/assembly/packModelCompleteness.ts');
  const model = JSON.parse(readFileSync(nativeTestModelPath(), 'utf8'));
  for (const feature of model.classFeatures.filter((row: any) => row.playResource || row.patronDieByLevel || row.runtimeActions?.some((action: any) => action.advancingDie))) {
    const input = structuredClone(feature);
    delete input.playResource; delete input.patronDieByLevel;
    input.runtimeActions?.forEach((action: any) => { delete action.advancingDie; });
    assert.deepEqual(completeClassFeature(input), feature);
    const changed = structuredClone(input);
    if (changed.runtimeActions) changed.runtimeActions[0].sourceText += ' Changed requirement.';
    else changed.text += ' Changed requirement.';
    assert.throws(() => completeClassFeature(changed), /fingerprint/i);
    const decoy = { ...input, id: 'unreviewed-feature', runtimeActions: undefined };
    assert.equal(completeClassFeature(decoy).playResource, undefined);
    assert.equal(completeClassFeature(decoy).patronDieByLevel, undefined);
  }
  const card = model.cards.find((row: any) => row.playResource === 'slayer-dice');
  const { playResource: _, ...source } = card;
  assert.deepEqual(completeCard(source), card);
  assert.throws(() => completeCard({ ...source, text: source.text + ' Changed requirement.' }), /fingerprint/i);
  assert.equal((completeCard({ ...source, id: 'unreviewed-card' }) as any).playResource, undefined);
});

test('Patron Die progression is a closed source-matched ordered level and die schedule', () => {
  const feature = JSON.parse(readFileSync(nativeTestModelPath(), 'utf8')).classFeatures.find((row: any) => row.id === 'warlock-patron-s-pact');
  const schedule = [{ level: 1, dieSize: 6 }, { level: 5, dieSize: 8 }];
  assert.deepEqual(modelClassFeature({ ...feature, patronDieByLevel: schedule }).patronDieByLevel, schedule);
  for (const invalid of [
    [...schedule].reverse(), [{ level: 1, dieSize: 20 }, schedule[1]], [{ level: 0, dieSize: 6 }],
    [{ level: 1, dieSize: 6 }, { level: 11, dieSize: 8 }], [{ level: 1, dieSize: 7 }],
    [{ ...schedule[0], extra: true }, schedule[1]],
  ]) assert.throws(() => modelClassFeature({ ...feature, patronDieByLevel: invalid }));
});

test('Prayer Dice marker decoding remains source-matched and supports older omitted capability', () => {
  const feature = { id: 'prayer', name: 'Prayer Dice', classId: 'seraph', text: 'Unrelated rule.' };
  assert.deepEqual(modelClassFeature(feature), feature);
  assert.throws(() => modelClassFeature({ ...feature, playResource: 'prayer-dice' }), /authored rule/iu);
  const reviewed = JSON.parse(readFileSync(nativeTestModelPath(), 'utf8')).classFeatures.find((row: any) => row.id === 'seraph-prayer-dice');
  assert.equal(modelClassFeature(reviewed).playResource, 'prayer-dice');

});

test('Slayer Dice marker is subclass-only, source-matched and optional for legacy cards', () => {
  const card = { id: 'slayer', name: 'Slayer', text: 'Flavor.', cardType: 'subclass' as const, subclassId: 'any' };
  assert.deepEqual(modelCard(card), card);
  assert.throws(() => modelCard({ ...card, playResource: 'slayer-dice' }), /authored rule/iu);
  const reviewed = JSON.parse(readFileSync(nativeTestModelPath(), 'utf8')).cards.find((row: any) => row.playResource === 'slayer-dice');
  const text = reviewed.text;
  const decoded = modelCard(reviewed);
  assert.equal(decoded.cardType === 'subclass' ? decoded.playResource : undefined, 'slayer-dice');
  assert.throws(() => modelCard({ ...reviewed, playResource: ['slayer-dice'] }));
  assert.throws(() => modelCard({ id: 'domain', name: 'Any', text, cardType: 'domain', domainId: 'x', level: 1, cardKind: 'ability', recallCost: 0, playResource: 'slayer-dice' }));
});

test('advancing die strict admission requires source evidence and ordered closed level metadata', async () => {
  const { readFileSync } = await import('node:fs');
  const fixture = JSON.parse(readFileSync(nativeTestModelPath(), 'utf8'));
  const feature = fixture.classFeatures.find((entry: { id: string }) => entry.id === 'guardian-unstoppable');
  assert.equal(modelClassFeature(feature).runtimeActions?.[0]?.advancingDie?.dieSizesByLevel[1]?.dieSize, 6);
  for (const metadata of [
    { target: 'combat.evasion', dieSizesByLevel: [{ level: 1, dieSize: 4 }] },
    { target: 'combat.damage', dieSizesByLevel: [] },
    { target: 'combat.damage', dieSizesByLevel: [{ level: 1, dieSize: 5 }] },
    { target: 'combat.damage', dieSizesByLevel: [{ level: 1, dieSize: 4 }, { level: 1, dieSize: 6 }] },
    { target: 'combat.damage', dieSizesByLevel: [{ level: 1, dieSize: 6 }, { level: 5, dieSize: 4 }] },
    { target: 'combat.damage', dieSizesByLevel: [{ level: 1, dieSize: 4 }, { level: 11, dieSize: 6 }] },
    { target: 'combat.damage', dieSizesByLevel: [{ level: 1, dieSize: 4 }], extra: true },
  ]) {
    const invalid = structuredClone(feature); invalid.runtimeActions[0].advancingDie = metadata;
    assert.throws(() => modelClassFeature(invalid));
  }
  const foreign = structuredClone(feature); foreign.runtimeActions[0].sourceText = 'Flavor text.';
  assert.throws(() => modelClassFeature(foreign), /authored rule|fingerprint/iu);
  const mixed = structuredClone(feature); mixed.runtimeActions[0].options[0].enhancements = [{ id: 'extra', effects: [{ type: 'modifier', target: 'combat.damage', operation: 'add', amount: { kind: 'fixed', value: 1 } }] }];
  assert.throws(() => modelClassFeature(mixed), /single display-only/iu);
  for (const change of [(action: any) => action.options.push(structuredClone(action.options[0])),
    (action: any) => action.options[0].outcomes = [{ kind: 'adjust_primary_resource', resource: 'hope', operation: 'add', amount: 1 }],
    (action: any) => action.options[0].targetInput = { kind: 'singleton_scalar', label: 'Trait', category: 'trait', required: true }]) {
    const invalid = structuredClone(feature); change(invalid.runtimeActions[0]);
    assert.throws(() => modelClassFeature(invalid), /single display-only/iu);
  }
});

test('legacy advancement captions retain exact source display, policy and atomic rejection', () => {
 const model = JSON.parse(readFileSync(nativeTestModelPath(), 'utf8'));
 const sourceId = driver.sources.find(source => source.role === 'characterSheets')!.id;
 const merger = createInterpretedMetadataMerger(driver);
 for (const actual of model.advancement.tiers) {
  const tier = structuredClone(actual);
  delete tier.choice.chooseCount; delete tier.choice.allowPreviousTierOptions;
  const selector = {sourceId,recordSet:'sharedAdvancement',parentIds:[],localId:'tier:'+tier.tier};
  const reconstruction = {requestedRoutes:['sharedAdvancement'],records:[],sourceParts:new Map([[JSON.stringify(selector),{name:'Tier '+tier.tier,text:actual.choice.caption}]]),advancement:{tiers:[tier]}};
  const metadata = {schemaVersion:2,driverSchemaVersion:2,rulesVersion:'2.0',records:[{sourceId,recordSet:'sharedAdvancement',recordId:'tier:'+tier.tier,target:{collection:'advancement.tiers',parentIds:[],localId:'tier:'+tier.tier},data:{choice:{chooseCount:2,allowPreviousTierOptions:actual.choice.allowPreviousTierOptions}},sourceBindings:[]}]};
  const result = merger.merge({reconstruction,metadata});
  assert.equal(result.advancement!.tiers[0].choice.caption,actual.choice.caption);
  assert.equal(result.advancement!.tiers[0].choice.chooseCount,2);
  assert.equal(result.advancement!.tiers[0].choice.allowPreviousTierOptions,actual.choice.allowPreviousTierOptions);
  assert.deepEqual(merger.merge({reconstruction:result,metadata}).advancement,result.advancement);
  for (const caption of [actual.choice.caption.toUpperCase(), ' '+actual.choice.caption, actual.choice.caption.replace(' ','  '), actual.choice.caption+' Original amendment.']) {
   assert.notEqual(caption,actual.choice.caption);
   const changed = structuredClone(reconstruction); changed.advancement.tiers[0].choice.caption=caption;
   assert.throws(()=>merger.merge({reconstruction:changed,metadata}),/Tier caption\/choice conflict/);
   assert.equal(changed.advancement.tiers[0].choice.chooseCount,undefined);
  }
  const wrong = structuredClone(metadata);wrong.records[0].data.choice.allowPreviousTierOptions=!actual.choice.allowPreviousTierOptions;
  assert.throws(()=>merger.merge({reconstruction,metadata:wrong}),/Tier caption\/choice conflict/);
  assert.equal(tier.choice.chooseCount,undefined);
 }
});
