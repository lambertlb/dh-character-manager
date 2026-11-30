import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { createRetainedMetadataResolver } from '../../../src/compiler/retained/retainedMetadataResolver.ts';
import { driver, sourceId } from './reconstructionFixtures.ts';
import type { RetainedReleaseInventory } from '../../../src/compiler/contracts/retained';

const provenance = {
  preparationVersion: 1, driverSchemaVersion: 2, normalizationRulesVersion: 5,
  runtimeActionsSha256: 'a'.repeat(64), advancedFormsSha256: 'b'.repeat(64),
  driverSha256: 'c'.repeat(64), displayPlanSha256: 'd'.repeat(64), implementationSha256: 'e'.repeat(64),
} as const;
const source = { sourceId, recordSet: 'classes.features', parentIds: ['owner'], localId: 'owner-gift' };
const target = { collection: 'classFeatures', parentIds: [], localId: 'owner-gift' };
function fixture() {
  const bindings = [
    ['activationLabel', 'name'], ['sourceText', 'text'], ['options[id=one].label', 'name'], ['options[id=one].sourceText', 'text'],
  ].map(([path, part]) => ({ destination: 'runtimeActions[id=new-action].' + path, source: { ...source, part } }));
  const inventory: RetainedReleaseInventory = {
    schemaVersion: 1, rulesVersion: driver.rulesVersion, preparation: { ...provenance },
    owners: [{ target: structuredClone(target), source: structuredClone(source), fingerprintRecipe: 'canonical' }],
  };
  const metadata = { schemaVersion: 1, preparation: { ...provenance }, owners: [{
    target: structuredClone(target), source: structuredClone(source), sourceFingerprint: 'sha256:' + 'a'.repeat(64), sourceBindings: bindings,
    data: { runtimeActions: [{ id: 'new-action', selectionCount: 1, effectExpiration: { kind: 'manual' },
      options: [{ id: 'one', enhancements: [] }] }] },
  }] };
  const reconstruction = {
    requestedRoutes: ['classes', 'classes.features'], advancement: { tiers: [] },
    records: [
      { collection: 'classes', record: { id: 'owner', name: 'Owner' } },
      { collection: 'classFeatures', record: { id: 'owner-gift', classId: 'owner', name: 'Gift', text: 'Source rule.', enhancements: [{ id: 'unchanged' }] } },
    ],
    sourceParts: new Map([[JSON.stringify(source), { name: 'Gift', text: 'Source rule.' }]]),
  };
  const calls: string[] = [];
  const digest = { async sha256(bytes: Uint8Array) { calls.push(new TextDecoder().decode(bytes)); return 'a'.repeat(64); } };
  return { inventory, metadata, reconstruction, calls, digest };
}

const snapshot = (fixture: ReturnType<typeof fixture>) => structuredClone({ metadata: fixture.metadata, records: fixture.reconstruction.records, parts: fixture.reconstruction.sourceParts });

test('resolver validates independent inventory and snapshots caller-owned trust at factory construction', async () => {
  const f = fixture();
  const resolver = createRetainedMetadataResolver(driver, f.digest, f.inventory);
  const before = snapshot(f);
  f.inventory.owners.length = 0;
  const result = await resolver.resolve({ reconstruction: f.reconstruction, metadata: f.metadata });
  assert.equal(result.records[1].record.runtimeActions[0].activationLabel, 'Gift');
  assert.deepEqual(snapshot(f), before);
});

test('resolver materializes canonical actions and preserves existing fields, optional absence and structured clone', async () => {
  const f = fixture();
  const before = snapshot(f);
  const resolver = createRetainedMetadataResolver(driver, f.digest, f.inventory);
  const result = await resolver.resolve({ reconstruction: f.reconstruction, metadata: f.metadata });
  const action = result.records[1].record.runtimeActions[0];
  assert.deepEqual(action, { id: 'new-action', activationLabel: 'Gift', sourceText: 'Source rule.', selectionCount: 1,
    effectExpiration: { kind: 'manual' }, options: [{ id: 'one', label: 'Gift', sourceText: 'Source rule.', enhancements: [] }] });
  assert.equal(Object.hasOwn(action.options[0], 'outcomes'), false);
  assert.deepEqual(result.records[1].record.enhancements, f.reconstruction.records[1].record.enhancements);
  assert.deepEqual(structuredClone(result.records), result.records);
  assert.deepEqual(structuredClone(result.advancement), result.advancement);
  assert.deepEqual(snapshot(f), before);
  assert.equal(result.sourceParts, f.reconstruction.sourceParts);
  assert.deepEqual(f.calls, ['Source rule.']);
  await resolver.resolve({ reconstruction: f.reconstruction, metadata: f.metadata });
  assert.deepEqual(f.calls, ['Source rule.', 'Source rule.']);
});

for (const mutation of ['missing', 'extra', 'duplicate', 'schema', 'provenance']) {
  test('resolver rejects candidate ' + mutation + ' instead of trusting its owner list', async () => {
    const f = fixture();
    const resolver = createRetainedMetadataResolver(driver, f.digest, f.inventory);
    if (mutation === 'missing') f.metadata.owners = [];
    if (mutation === 'extra') f.metadata.owners.push({ ...f.metadata.owners[0], target: { ...target, localId: 'extra' } });
    if (mutation === 'duplicate') f.metadata.owners.push(f.metadata.owners[0]);
    if (mutation === 'schema') f.metadata.schemaVersion = 2;
    if (mutation === 'provenance') f.metadata.preparation.implementationSha256 = 'f'.repeat(64);
    const before = snapshot(f);
    await assert.rejects(resolver.resolve({ reconstruction: f.reconstruction, metadata: f.metadata }));
    assert.deepEqual(snapshot(f), before);
  });
}

for (const mutation of ['display', 'unknown', 'span', 'unused', 'source', 'route', 'parents']) {
  test('resolver rejects prepared ' + mutation + ' with no input mutation', async () => {
    const f = fixture();
    const resolver = createRetainedMetadataResolver(driver, f.digest, f.inventory);
    const owner = f.metadata.owners[0];
    if (mutation === 'display') Object.assign(owner.data.runtimeActions[0], { sourceText: 'Must not be overwritten' });
    if (mutation === 'unknown') Object.assign(owner.data.runtimeActions[0], { extra: true });
    if (mutation === 'span') Object.assign(owner.sourceBindings[0].source, { slice: { start: 0, end: 999 } });
    if (mutation === 'unused') owner.sourceBindings.push({ destination: 'constructor.prototype.name', source: { ...source, part: 'name' } });
    if (mutation === 'source') owner.source.sourceId = 'unknown';
    if (mutation === 'route') f.reconstruction.requestedRoutes = [];
    if (mutation === 'parents') f.reconstruction.records[1].record.classId = 'missing';
    const before = snapshot(f);
    await assert.rejects(resolver.resolve({ reconstruction: f.reconstruction, metadata: f.metadata }));
    assert.deepEqual(snapshot(f), before);
  });
}

test('bad original pin or rejected digest is atomic and cannot produce a partially supplied result', async () => {
  for (const reject of [false, true]) {
    const f = fixture();
    const resolver = createRetainedMetadataResolver(driver, { async sha256() {
      if (reject) throw Error('digest unavailable');
      return 'f'.repeat(64);
    } }, f.inventory);
    const before = snapshot(f);
    await assert.rejects(resolver.resolve({ reconstruction: f.reconstruction, metadata: f.metadata }), /digest|fingerprint/i);
    assert.deepEqual(snapshot(f), before);
  }
});

test('disjoint actions append but equal repeated IDs and re-resolution reject collisions', async () => {
  const f = fixture();
  Object.assign(f.reconstruction.records[1].record, { runtimeActions: [{ id: 'existing', sourceText: 'Existing unchanged.' }] });
  const resolver = createRetainedMetadataResolver(driver, f.digest, f.inventory);
  const first = await resolver.resolve({ reconstruction: f.reconstruction, metadata: f.metadata });
  assert.deepEqual(first.records[1].record.runtimeActions.map(action => action.id), ['existing', 'new-action']);
  await assert.rejects(resolver.resolve({ reconstruction: first, metadata: f.metadata }), /claim|collision|duplicate/i);
});

function catalogFixture() {
  const f = fixture();
  const sectionSource = { sourceId, recordSet: 'classes.externalSections', parentIds: ['owner'], localId: 'forms' };
  const sectionTarget = { collection: 'externalRulesSections', parentIds: [], localId: 'forms' };
  f.inventory.owners = [{ target: sectionTarget, source: sectionSource, fingerprintRecipe: 'canonical' }];
  f.metadata.owners = [{ target: sectionTarget, source: sectionSource, sourceFingerprint: 'sha256:' + 'a'.repeat(64),
    sourceBindings: ['actionLabel', 'activationModes[id=normal].label'].map(destination => ({
      destination, source: { ...sectionSource, part: 'name' },
    })),
    data: { kind: 'optionCatalog', activationModes: [{ id: 'normal', source: { sourceKind: 'classFeature', sourceId: 'owner-gift' }, costs: [{ resource: 'stress', operation: 'mark', amount: 1 }] }],
      runtimeCapabilities: [{ id: 'speech', state: 'retained' }],
      runtimeReminders: [{ id: 'drop', runtimeModeKind: 'alternateForm', sourceKind: 'classHopeFeature', sourceId: 'owner' }] },
  }];
  f.reconstruction.requestedRoutes.push('classes.externalSections');
  Object.assign(f.reconstruction.records[0].record, { hopeFeature: { name: 'Hope', text: 'Hope rule.' } });
  f.reconstruction.records.push({ collection: 'externalRulesSections', record: {
    id: 'forms', name: 'Forms', text: 'Source rule.', kind: 'optionCatalog', runtimeMode: { kind: 'alternateForm', defaultLabel: 'Forms' },
    sourceLink: { sourceKind: 'classFeature', sourceId: 'owner-gift', referenceText: 'Source rule.', externalSectionId: 'forms' },
  } });
  f.reconstruction.sourceParts.set(JSON.stringify(sectionSource), { name: 'Forms', text: 'Source rule.' });
  return f;
}

test('catalog suppliers preserve source mode and resolve class feature, Hope and subclass card references', async () => {
  const f = catalogFixture();
  f.reconstruction.records.push({ collection: 'subclasses', record: { id: 'defender', classId: 'owner' } },
    { collection: 'cards', record: { id: 'defender-card', cardType: 'subclass', subclassId: 'defender' } });
  f.metadata.owners[0].data.runtimeReminders.push({ id: 'defend', runtimeModeKind: 'alternateForm', sourceKind: 'subclassCard', sourceId: 'defender-card' });
  const result = await createRetainedMetadataResolver(driver, f.digest, f.inventory).resolve({ reconstruction: f.reconstruction, metadata: f.metadata });
  const section = result.records.find(entry => entry.collection === 'externalRulesSections').record;
  assert.deepEqual(section.runtimeMode, f.reconstruction.records[2].record.runtimeMode);
  assert.equal(section.activationModes[0].source.sourceId, 'owner-gift');
  assert.equal(section.runtimeReminders.length, 2);
});

for (const mutation of ['missingFeature', 'wrongClass', 'missingHope', 'missingCard', 'ambiguousCard']) {
  test('catalog rejects actual canonical source reference ' + mutation + ' atomically', async () => {
    const f = catalogFixture();
    if (mutation === 'missingFeature') f.metadata.owners[0].data.activationModes[0].source.sourceId = 'missing';
    if (mutation === 'wrongClass') {
      f.reconstruction.records.push({ collection: 'classes', record: { id: 'other', name: 'Other' } });
      f.reconstruction.records.push({ collection: 'classFeatures', record: { id: 'other-gift', classId: 'other', name: 'Other', text: 'Other.' } });
      f.metadata.owners[0].data.activationModes[0].source.sourceId = 'other-gift';
    }
    if (mutation === 'missingHope') delete f.reconstruction.records[0].record.hopeFeature;
    if (mutation === 'missingCard' || mutation === 'ambiguousCard') {
      Object.assign(f.metadata.owners[0].data.runtimeReminders[0], { sourceKind: 'subclassCard', sourceId: 'card' });
      if (mutation === 'ambiguousCard') {
        f.reconstruction.records.push({ collection: 'cards', record: { id: 'card', cardType: 'subclass', subclassId: 'defender' } },
          { collection: 'cards', record: { id: 'card', cardType: 'subclass', subclassId: 'defender' } });
      }
    }
    const before = snapshot(f);
    await assert.rejects(createRetainedMetadataResolver(driver, f.digest, f.inventory).resolve({ reconstruction: f.reconstruction, metadata: f.metadata }), /source|class|owner|reference/i);
    assert.deepEqual(snapshot(f), before);
  });
}

function familyFixture(kind: 'companion' | 'composition' | 'feature' | 'training') {
  const f = catalogFixture();
  const owner = f.metadata.owners[0];
  owner.sourceBindings = [];
  const section = f.reconstruction.records[2].record;
  if (kind === 'companion') {
    section.kind = 'subsystemSheet';
    delete section.runtimeMode;
    Object.assign(section, { createsRuntimeProfile: { profileKind: 'companion', defaultLabel: 'Companion' },
      experiences: { maximum: 2, text: 'Existing experience.' }, attack: { text: 'Existing attack.' },
      sections: [{ id: 'experience-rules' }, { id: 'attack-rules' }] });
    owner.data = { kind: 'subsystemSheet', createsRuntimeProfile: { baseValues: { 'combat.evasion': 10 } },
      experiences: { ruleSectionIds: ['experience-rules'] }, attack: { ruleSectionIds: ['attack-rules'] },
      valueCatalogs: [{ id: 'die', values: [{ value: 6 }] }],
      counterPolicies: [{ id: 'stress', maximumKey: 'resource.max_stress', stateField: 'markedStress',
        recoveries: [{ trigger: 'long_rest_start', amount: { kind: 'fixed', value: 1 } }] }] };
    owner.sourceBindings.push({ destination: 'valueCatalogs[id=die].values[sourceOrder=1].label', source: { ...owner.source, part: 'name' } });
    return f;
  }
  const route = kind === 'training' ? 'classes.externalSections.levelUpOptions' : 'classes.externalSections.options';
  const collection = kind === 'training' ? 'externalRulesSections.levelUpOptions' : 'externalRulesSections.options';
  owner.source = { ...owner.source, recordSet: route, parentIds: ['owner', 'forms'], localId: 'forms:entry' };
  owner.target = { collection, parentIds: ['forms'], localId: 'forms:entry' };
  f.inventory.owners[0] = { target: structuredClone(owner.target), source: structuredClone(owner.source), fingerprintRecipe: 'canonical' };
  f.reconstruction.requestedRoutes.push(route);
  f.reconstruction.sourceParts.set(JSON.stringify(owner.source), { name: 'Entry', text: 'Source rule.' });
  if (kind === 'training') {
    section.levelUpOptions = [{ id: 'forms:entry', enhancementRequestTemplates: [{ id: 'preserved-request' }] }];
    owner.data = { maxSelections: 3, runtimeActions: structuredClone(fixture().metadata.owners[0].data.runtimeActions) };
    owner.sourceBindings = fixture().metadata.owners[0].sourceBindings.map(binding => ({ ...binding, source: { ...owner.source, part: binding.source.part } }));
  } else if (kind === 'composition') {
    section.options = [{ id: 'forms:entry', kind: 'evolved', enhancements: [{ id: 'primary-stat' }] }];
    owner.data = { composition: { kind: 'evolved', eligibleSourceTiers: [1], sourceOptionCount: 1,
      retainsSourceOption: true, damageBonus: 6, sourceTraitBonus: 1, evasionBonus: 2 } };
  } else {
    section.options = [{ id: 'forms:entry', kind: 'fixed', enhancements: [{ id: 'primary-stat' }], features: [{ id: 'hide', enhancements: [] }] }];
    owner.data = { features: [{ id: 'hide', enhancements: [{ id: 'hide-bonus', duration: { kind: 'persistent' },
      profile: { scope: 'primary' }, effects: [{ type: 'modifier', target: 'combat.evasion', operation: 'add', amount: { kind: 'fixed', value: 2 } }] }] }] };
    owner.sourceBindings = ['name', 'sourceText'].map(field => ({ destination: 'features[id=hide].enhancements[id=hide-bonus].' + field,
      source: { ...owner.source, part: field === 'name' ? 'name' : 'text' } }));
  }
  return f;
}

for (const kind of ['companion', 'composition', 'feature', 'training'] as const) {
  test('resolver supplies ' + kind + ' without erasing interpreted siblings and rejects a second claim', async () => {
    const f = familyFixture(kind);
    const before = snapshot(f);
    const resolver = createRetainedMetadataResolver(driver, f.digest, f.inventory);
    const result = await resolver.resolve({ reconstruction: f.reconstruction, metadata: f.metadata });
    const section = result.records[2].record;
    if (kind === 'companion') {
      assert.equal(section.createsRuntimeProfile.profileKind, 'companion');
      assert.equal(section.createsRuntimeProfile.defaultLabel, 'Companion');
      assert.equal(section.experiences.text, 'Existing experience.');
      assert.equal(section.createsRuntimeProfile.baseValues['combat.evasion'], 10);
      assert.deepEqual(section.attack.ruleSectionIds, ['attack-rules']);
    } else if (kind === 'training') {
      assert.equal(section.levelUpOptions[0].maxSelections, 3);
      assert.deepEqual(section.levelUpOptions[0].enhancementRequestTemplates, [{ id: 'preserved-request' }]);
    } else {
      assert.deepEqual(section.options[0].enhancements, [{ id: 'primary-stat' }]);
      if (kind === 'feature') assert.equal(section.options[0].features[0].enhancements[0].duration.kind, 'persistent');
      else assert.equal(section.options[0].composition.damageBonus, 6);
    }
    assert.deepEqual(snapshot(f), before);
    await assert.rejects(resolver.resolve({ reconstruction: result, metadata: f.metadata }), /claim|duplicate/i);
  });
}

for (const mutation of ['missingRule', 'claimedBase', 'duplicateCatalog', 'unknownCatalogField']) {
  test('companion rejects ' + mutation + ' before changing any profile', async () => {
    const f = familyFixture('companion');
    if (mutation === 'missingRule') f.metadata.owners[0].data.attack.ruleSectionIds = ['absent'];
    if (mutation === 'claimedBase') f.reconstruction.records[2].record.createsRuntimeProfile.baseValues = { 'combat.evasion': 10 };
    if (mutation === 'duplicateCatalog') f.metadata.owners[0].data.valueCatalogs.push(f.metadata.owners[0].data.valueCatalogs[0]);
    if (mutation === 'unknownCatalogField') f.metadata.owners[0].data.valueCatalogs[0].values[0].extra = true;
    const before = snapshot(f);
    await assert.rejects(createRetainedMetadataResolver(driver, f.digest, f.inventory).resolve({ reconstruction: f.reconstruction, metadata: f.metadata }));
    assert.deepEqual(snapshot(f), before);
  });
}

test('action source cards preserve selected-target input, optional descriptions and outcomes', async () => {
  const f = fixture(), owner = f.metadata.owners[0];
  owner.target = { collection: 'cards', parentIds: [], localId: 'card' };
  owner.source = { sourceId, recordSet: 'classes.subclasses.stageCards', parentIds: ['owner', 'sub'], localId: 'card' };
  owner.sourceBindings = owner.sourceBindings.map(binding => ({ ...binding, source: { ...owner.source, part: binding.source.part } }));
  f.inventory.owners[0] = { target: owner.target, source: owner.source, fingerprintRecipe: 'canonical' };
  f.reconstruction.requestedRoutes.push(owner.source.recordSet);
  f.reconstruction.sourceParts.set(JSON.stringify(owner.source), { name: 'Gift', text: 'Source rule.' });
  f.reconstruction.records.push({ collection: 'subclasses', record: { id: 'sub', classId: 'owner' } },
    { collection: 'cards', record: { id: 'card', cardType: 'subclass', subclassId: 'sub' } });
  const option = owner.data.runtimeActions[0].options[0];
  option.targetInput = { kind: 'singleton_scalar', category: 'trait', required: true };
  option.enhancements = [{ id: 'chosen', effects: [{ type: 'modifier', target: { kind: 'selected_target' }, operation: 'set', amount: { kind: 'scalar_lookup', target: 'combat.proficiency' } }] }];
  option.outcomes = [{ kind: 'adjust_primary_resource', resource: 'hope', operation: 'add', amount: 1 }];
  for (const [path, part] of [['targetInput.label', 'name'], ['enhancements[id=chosen].name', 'name'], ['enhancements[id=chosen].sourceText', 'text']]) {
    owner.sourceBindings.push({ destination: 'runtimeActions[id=new-action].options[id=one].' + path, source: { ...owner.source, part } });
  }
  const result = await createRetainedMetadataResolver(driver, f.digest, f.inventory).resolve({ reconstruction: f.reconstruction, metadata: f.metadata });
  const action = result.records.find(entry => entry.collection === 'cards').record.runtimeActions[0];
  assert.equal(action.options[0].targetInput.label, 'Gift');
  assert.equal(action.options[0].enhancements[0].effects[0].operation, 'set');
  assert.equal(action.options[0].enhancements[0].name, 'Gift');
  assert.deepEqual(action.options[0].outcomes, option.outcomes);
});

test('mode inputs keep persistent selected-target templates without duration coercion', async () => {
  const f = catalogFixture(), owner = f.metadata.owners[0];
  owner.data.activationModes[0].input = { id: 'bonus', kind: 'singleton_scalar', category: 'trait', required: true,
    enhancements: [{ id: 'bonus', duration: { kind: 'persistent' }, profile: { scope: 'primary' },
      effects: [{ type: 'modifier', target: { kind: 'selected_target' }, operation: 'add', amount: { kind: 'fixed', value: 1 } }] }] };
  for (const path of ['input.label', 'input.enhancements[id=bonus].name', 'input.enhancements[id=bonus].sourceText']) {
    owner.sourceBindings.push({ destination: 'activationModes[id=normal].' + path, source: { ...owner.source, part: 'text' } });
  }
  const result = await createRetainedMetadataResolver(driver, f.digest, f.inventory).resolve({ reconstruction: f.reconstruction, metadata: f.metadata });
  assert.equal(result.records[2].record.activationModes[0].input.enhancements[0].duration.kind, 'persistent');
});

test('training choices join only the supplied owning catalog, preserving request templates', async () => {
  const f = familyFixture('companion'), training = familyFixture('training').metadata.owners[0];
  training.data = { maxSelections: 3, choice: { input: { kind: 'choice', required: true },
    options: [{ id: 'die', resolution: { kind: 'scalar_step', target: 'combat.damage_die_size', catalogId: 'die', direction: 1 } }] } };
  training.sourceBindings = ['choice.input.label', 'choice.options[id=die].label'].map(destination => ({ destination, source: { ...training.source, part: 'name' } }));
  f.metadata.owners.push(training);
  f.inventory.owners.push({ source: training.source, target: training.target, fingerprintRecipe: 'canonical' });
  f.reconstruction.records[2].record.levelUpOptions = [{ id: 'forms:entry', enhancementRequestTemplates: [{ id: 'preserved' }] }];
  f.reconstruction.requestedRoutes.push(training.source.recordSet);
  f.reconstruction.sourceParts.set(JSON.stringify(training.source), { name: 'Entry', text: 'Source rule.' });
  const resolver = createRetainedMetadataResolver(driver, f.digest, f.inventory);
  const result = await resolver.resolve({ reconstruction: f.reconstruction, metadata: f.metadata });
  assert.equal(result.records[2].record.levelUpOptions[0].choice.options[0].resolution.catalogId, 'die');
  f.reconstruction.records[2].record.levelUpOptions[0].choice = structuredClone(result.records[2].record.levelUpOptions[0].choice);
  await assert.rejects(resolver.resolve({ reconstruction: f.reconstruction, metadata: f.metadata }), /choice/);
  delete f.reconstruction.records[2].record.levelUpOptions[0].choice;
  training.data.choice.options[0].resolution.catalogId = 'absent';
  await assert.rejects(resolver.resolve({ reconstruction: f.reconstruction, metadata: f.metadata }), /catalog/i);
});

for (const mutation of ['digest', 'version', 'collection', 'recipe', 'duplicate']) {
  test('factory rejects malformed independent inventory ' + mutation, () => {
    const f = fixture();
    if (mutation === 'digest') f.inventory.preparation.driverSha256 = 'invalid';
    if (mutation === 'version') f.inventory.preparation.normalizationRulesVersion = 4;
    if (mutation === 'collection') f.inventory.owners[0].target.collection = 'items';
    if (mutation === 'recipe') f.inventory.owners[0].fingerprintRecipe = 'replace-inline';
    if (mutation === 'duplicate') f.inventory.owners.push(structuredClone(f.inventory.owners[0]));
    assert.throws(() => createRetainedMetadataResolver(driver, f.digest, f.inventory));
  });
}

for (const field of ['activationModes', 'runtimeCapabilities', 'runtimeReminders']) {
  test('catalog independently rejects claimed ' + field + ' with action label still absent', async () => {
    const f = catalogFixture();
    f.reconstruction.records[2].record[field] = structuredClone(f.metadata.owners[0].data[field]);
    await assert.rejects(createRetainedMetadataResolver(driver, f.digest, f.inventory).resolve({ reconstruction: f.reconstruction, metadata: f.metadata }), new RegExp(field));
  });
}
for (const field of ['attack', 'valueCatalogs', 'counterPolicies']) {
  test('companion independently rejects claimed ' + field + ' with prior slots absent', async () => {
    const f = familyFixture('companion');
    if (field === 'attack') f.reconstruction.records[2].record.attack.ruleSectionIds = ['attack-rules'];
    else f.reconstruction.records[2].record[field] = structuredClone(f.metadata.owners[0].data[field]);
    await assert.rejects(createRetainedMetadataResolver(driver, f.digest, f.inventory).resolve({ reconstruction: f.reconstruction, metadata: f.metadata }), new RegExp(field));
  });
}

test('feature supplier appends disjoint IDs but rejects equal duplicates without losing prior templates', async () => {
  const f = familyFixture('feature'), prior = { ...structuredClone(f.metadata.owners[0].data.features[0].enhancements[0]), id: 'earlier' };
  f.reconstruction.records[2].record.options[0].features[0].enhancements = [prior];
  const resolver = createRetainedMetadataResolver(driver, f.digest, f.inventory);
  const result = await resolver.resolve({ reconstruction: f.reconstruction, metadata: f.metadata });
  const effects = result.records[2].record.options[0].features[0].enhancements;
  assert.deepEqual(effects.map(effect => effect.id), ['earlier', 'hide-bonus']);
  assert.deepEqual(effects[0], prior);
  f.reconstruction.records[2].record.options[0].features[0].enhancements = [effects[1]];
  await assert.rejects(resolver.resolve({ reconstruction: f.reconstruction, metadata: f.metadata }), /duplicate/i);
});

test('composition kind must equal its interpreted source option kind', async () => {
  const f = familyFixture('composition');
  f.reconstruction.records[2].record.options[0].kind = 'hybrid';
  await assert.rejects(createRetainedMetadataResolver(driver, f.digest, f.inventory).resolve({ reconstruction: f.reconstruction, metadata: f.metadata }), /kind conflict/);
});

test('candidate duplicates with equal inventory count still reject missing trusted owners', async () => {
  const f = fixture();
  const next = structuredClone(f.inventory.owners[0]);
  next.target.localId = 'owner-other'; next.source.localId = 'owner-other';
  f.inventory.owners.push(next);
  f.reconstruction.records.push({ collection: 'classFeatures', record: { id: 'owner-other', classId: 'owner', name: 'Other', text: 'Other.' } });
  f.reconstruction.sourceParts.set(JSON.stringify(next.source), { name: 'Other', text: 'Other.' });
  f.metadata.owners.push(structuredClone(f.metadata.owners[0]));
  await assert.rejects(createRetainedMetadataResolver(driver, f.digest, f.inventory).resolve({ reconstruction: f.reconstruction, metadata: f.metadata }), /duplicate/i);
});

function originalPrefixFixture() {
  const f = fixture(), owner = f.metadata.owners[0];
  owner.target.localId = 'guardian-unstoppable'; owner.source.localId = 'guardian-unstoppable';
  f.reconstruction.records[1].record.id = 'guardian-unstoppable';
  owner.sourceBindings = owner.sourceBindings.map(binding => ({ ...binding, source: { ...owner.source, part: binding.source.part } }));
  f.inventory.owners[0] = { target: structuredClone(owner.target), source: structuredClone(owner.source), fingerprintRecipe: 'original-circle-list-prefixes' };
  const text = '😀 inline ◦ retained. • First • Second';
  f.reconstruction.sourceParts = new Map([[JSON.stringify(owner.source), {
    name: 'Gift', text, unorderedListPrefixOffsets: [text.indexOf('• First'), text.indexOf('• Second')],
  }]]);
  return f;
}

test('original pin recipe restores only recorded UTF16 structural prefixes while display stays unchanged', async () => {
  const f = originalPrefixFixture();
  const result = await createRetainedMetadataResolver(driver, f.digest, f.inventory).resolve({ reconstruction: f.reconstruction, metadata: f.metadata });
  assert.deepEqual(f.calls, ['😀 inline ◦ retained. ◦ First ◦ Second']);
  assert.equal(result.records[1].record.runtimeActions[0].sourceText, '😀 inline ◦ retained. • First • Second');
});
for (const offsets of [undefined, [], [0], [999], [22, 22]]) {
  test('resolver rejects malformed original prefix facts ' + JSON.stringify(offsets), async () => {
    const f = originalPrefixFixture();
    f.reconstruction.sourceParts.values().next().value.unorderedListPrefixOffsets = offsets;
    await assert.rejects(createRetainedMetadataResolver(driver, f.digest, f.inventory).resolve({ reconstruction: f.reconstruction, metadata: f.metadata }), /prefix/);
  });
}

test('resolver materializes one exact reviewed literal tuple and rejects value or owner deviations', async () => {
  const f = originalPrefixFixture();
  const owner = f.metadata.owners[0];
  owner.data.runtimeActions[0].id = 'unstoppable';
  owner.sourceBindings = owner.sourceBindings.map(binding => ({ ...binding, destination: binding.destination.replace('new-action', 'unstoppable') }));
  owner.sourceBindings[0] = { destination: 'runtimeActions[id=unstoppable].activationLabel',
    reviewedLiteral: { value: 'Activate Unstoppable', basis: 'retained-runtime-action-activation-label' } };
  const resolver = createRetainedMetadataResolver(driver, f.digest, f.inventory);
  const result = await resolver.resolve({ reconstruction: f.reconstruction, metadata: f.metadata });
  assert.equal(result.records[1].record.runtimeActions[0].activationLabel, 'Activate Unstoppable');
  owner.sourceBindings[0].reviewedLiteral.value = 'Other label';
  await assert.rejects(resolver.resolve({ reconstruction: f.reconstruction, metadata: f.metadata }), /literal/i);
});

function compatibleFixture() {
  const f = fixture();
  const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
  const hash = value => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(canonical(value))).digest('hex');
  const digest = { async sha256(bytes: Uint8Array) { return createHash('sha256').update(bytes).digest('hex'); } };
  const profiles = JSON.parse(readFileSync('docs/compiler-format-profiles.json', 'utf8'));
  const format = 'daggerheart-rules-v2';
  const runtime = 'runtime-reference';
  const root = { sourceId: runtime, recordSet: 'classes', parentIds: [], localId: 'owner' };
  const gift = { ...source, sourceId: runtime };
  const relative = ({ sourceId: _, ...selector }) => ({ format, ...selector });
  f.reconstruction.sourceParts = new Map([
    [JSON.stringify(root), { name: 'Owner', text: 'Class description.' }],
    [JSON.stringify(gift), { name: 'Gift', text: 'Source rule.' }],
  ]);
  const { sourceFingerprint: _, ...prepared } = f.metadata.owners[0];
  const retained = { ...prepared, source: relative(gift), sourceBindings: prepared.sourceBindings.map(binding => ({
    ...binding, source: relative(binding.source),
  })) };
  const makePolicy = (target, selector, suppliers) => ({
    target, source: relative(selector), disposition: suppliers.length ? 'supported' : 'reviewed-manual',
    definitionSha256: hash(f.reconstruction.records.find(entry => entry.record.id === target.localId).record),
    parts: [{ source: { ...relative(selector), part: 'text' }, recipe: 'canonical', sha256: hash(f.reconstruction.sourceParts.get(JSON.stringify(selector)).text) }],
    dependencies: [], suppliers,
    evidence: { reviewRecordSha256: 'a'.repeat(64), sourceEvidenceSha256: 'b'.repeat(64) },
  });
  const catalog = {
    schemaVersion: 1, driverSchemaVersion: 3, normalizationRulesVersion: 5, rulesVersion: profiles.rulesVersion,
    projectionVersion: 1, sheetTemplates: [], worksheetRules: [], interpreted: [], retained: [retained],
    owners: [
      makePolicy({ collection: 'classes', parentIds: [], localId: 'owner' }, root, []),
      makePolicy(target, gift, [{ kind: 'retained', target, semanticSha256: hash(retained) }]),
    ],
    preparation: { preparationVersion: 1, reviewSha256: 'a'.repeat(64), interpretedSha256: 'a'.repeat(64),
      retainedPreparedSha256: 'a'.repeat(64), formatPolicySha256: 'a'.repeat(64), implementationSha256: 'a'.repeat(64) },
  };
  const input = {
    sourceReconstruction: f.reconstruction, reconstruction: f.reconstruction,
    bindings: [{ sourceId: runtime, format, pdfSha256: 'a'.repeat(64) }],
    contributors: [
      { target: { collection: 'classes', parentIds: [], localId: 'owner' }, sources: [root] },
      { target, sources: [gift] },
    ],
  };
  return { ...f, profiles, catalog, input, digest, hash };
}

test('source-free retained resolver authenticates context and preserves prior interpreted fields', async () => {
  const f = compatibleFixture();
  const before = structuredClone(f.reconstruction.records);
  const owner = createRetainedMetadataResolver(f.profiles, { catalog: f.catalog, digest: f.digest });
  const result = await owner.resolve(f.input);
  assert.equal(result.records[1].record.runtimeActions[0].activationLabel, 'Gift');
  assert.deepEqual(result.records[1].record.enhancements, before[1].record.enhancements);
  assert.deepEqual(f.reconstruction.records, before);
  assert.equal(Object.isFrozen(f.reconstruction.records[1].record), false);
});

test('source-free retained resolver decodes every applicable supplier before atomic application', async () => {
  const f = compatibleFixture();
  f.catalog.retained[0].data.runtimeActions[0].unexpected = true;
  f.catalog.owners[1].suppliers[0].semanticSha256 = f.hash(f.catalog.retained[0]);
  const before = structuredClone(f.reconstruction.records);
  await assert.rejects(async () => createRetainedMetadataResolver(f.profiles, { catalog: f.catalog, digest: f.digest }).resolve(f.input));
  assert.deepEqual(f.reconstruction.records, before);
});

for (const change of ['definition', 'body', 'missing-index']) {
  test('source-free retained resolver rejects changed ' + change + ' before supplying actions', async () => {
    const f = compatibleFixture();
    if (change === 'definition') f.reconstruction.records[1].record.name = 'Changed gift';
    if (change === 'body') f.reconstruction.sourceParts.get(JSON.stringify({ ...source, sourceId: 'runtime-reference' })).text = 'Different mechanic.';
    if (change === 'missing-index') f.input.contributors.pop();
    await assert.rejects(async () => createRetainedMetadataResolver(f.profiles, { catalog: f.catalog, digest: f.digest }).resolve(f.input));
    assert.equal(f.reconstruction.records[1].record.runtimeActions, undefined);
  });
}

test('source-free retained resolver ignores unreachable retained suppliers', async () => {
  const f = compatibleFixture();
  f.catalog.owners[1].suppliers = [];
  f.catalog.owners[1].disposition = 'reviewed-manual';
  const result = await createRetainedMetadataResolver(f.profiles, { catalog: f.catalog, digest: f.digest }).resolve(f.input);
  assert.equal(result.records[1].record.runtimeActions, undefined);
});

test('source-free retained resolver snapshots caller context and honors custom cancellation', async () => {
  const f = compatibleFixture();
  let release;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let first = true;
  const digest = { async sha256(bytes: Uint8Array) {
    if (first) { first = false; await gate; }
    return f.digest.sha256(bytes);
  } };
  const resolver = createRetainedMetadataResolver(f.profiles, { catalog: f.catalog, digest });
  const pending = resolver.resolve(f.input);
  f.reconstruction.records[1].record.name = 'Caller mutation';
  release();
  assert.equal((await pending).records[1].record.name, 'Gift');
  const abort = new AbortController();
  const reason = { cancelled: 'retained' };
  abort.abort(reason);
  await assert.rejects(resolver.resolve({ ...f.input, signal: abort.signal }), error => error === reason);
});

function compatibleFamilyFixture(kind: 'catalog' | 'companion' | 'composition' | 'feature' | 'training') {
  const f = kind === 'catalog' ? catalogFixture() : familyFixture(kind);
  const basis = compatibleFixture();
  const format = 'daggerheart-rules-v2';
  const runtime = 'family-source';
  const relative = ({ sourceId: _, ...selector }) => ({ format, ...selector });
  const { sourceFingerprint: _, ...owner } = f.metadata.owners[0];
  const supplier = { ...owner, source: relative(owner.source), sourceBindings: owner.sourceBindings.map(binding => ({
    ...binding, ...(binding.source ? { source: relative(binding.source) } : {}),
  })) };
  const selectors = [
    { sourceId, recordSet: 'classes', parentIds: [], localId: 'owner' }, source,
    { sourceId, recordSet: 'classes.externalSections', parentIds: ['owner'], localId: 'forms' }, owner.source,
  ];
  const entries = new Map();
  for (const selector of selectors) {
    const nested = selector.recordSet.endsWith('.options') || selector.recordSet.endsWith('.levelUpOptions');
    const target = nested ? owner.target : { collection: selector.recordSet === 'classes' ? 'classes'
      : selector.recordSet === 'classes.features' ? 'classFeatures' : 'externalRulesSections', parentIds: [], localId: selector.localId };
    const record = nested ? f.reconstruction.records[2].record[selector.recordSet.endsWith('.options') ? 'options' : 'levelUpOptions'][0]
      : f.reconstruction.records.find(entry => entry.collection === target.collection && entry.record.id === target.localId).record;
    const captured = f.reconstruction.sourceParts.get(JSON.stringify(selector)) ?? { name: record.name, text: 'Reviewed class source.' };
    entries.set(JSON.stringify(selector), { source: { ...selector, sourceId: runtime }, target, record, captured });
  }
  f.reconstruction.sourceParts = new Map([...entries.values()].map(entry => [JSON.stringify(entry.source), entry.captured]));
  const owners = [...entries.values()].map(entry => ({ target: entry.target, source: relative(entry.source),
    disposition: JSON.stringify(entry.target) === JSON.stringify(owner.target) ? 'supported' : 'reviewed-manual',
    definitionSha256: basis.hash(entry.record),
    parts: [{ source: { ...relative(entry.source), part: 'text' }, recipe: 'canonical', sha256: basis.hash(entry.captured.text) }],
    dependencies: [], suppliers: JSON.stringify(entry.target) === JSON.stringify(owner.target)
      ? [{ kind: 'retained', target: owner.target, semanticSha256: basis.hash(supplier) }] : [],
    evidence: { reviewRecordSha256: 'a'.repeat(64), sourceEvidenceSha256: 'b'.repeat(64) } }));
  basis.catalog.owners = owners;
  basis.catalog.retained = [supplier];
  const input = { reconstruction: f.reconstruction, sourceReconstruction: f.reconstruction,
    bindings: [{ sourceId: runtime, format, pdfSha256: 'a'.repeat(64) }],
    contributors: [...entries.values()].map(entry => ({ target: entry.target, sources: [entry.source] })) };
  return { ...basis, input };
}

for (const family of ['catalog', 'companion', 'composition', 'feature', 'training'] as const) {
  test('source-free retained port binds and applies ' + family + ' through canonical module leaves', async () => {
    const f = compatibleFamilyFixture(family);
    const before = structuredClone(f.input.reconstruction.records);
    const result = await createRetainedMetadataResolver(f.profiles, { catalog: f.catalog, digest: f.digest }).resolve(f.input);
    const section = result.records.find(entry => entry.collection === 'externalRulesSections').record;
    if (family === 'catalog') assert.equal(section.activationModes[0].label, 'Forms');
    if (family === 'companion') assert.equal(section.createsRuntimeProfile.baseValues['combat.evasion'], 10);
    if (family === 'composition') assert.equal(section.options[0].composition.damageBonus, 6);
    if (family === 'feature') assert.equal(section.options[0].features[0].enhancements.length, 1);
    if (family === 'training') assert.equal(section.levelUpOptions[0].maxSelections, 3);
    assert.deepEqual(f.input.reconstruction.records, before);
  });
}
