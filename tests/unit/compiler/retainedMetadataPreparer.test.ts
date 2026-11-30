import test from 'node:test';
import assert from 'node:assert/strict';
import { createRetainedMetadataPreparer } from '../../../src/compiler/retained/retainedMetadataPreparer.ts';
import { driver } from './reconstructionFixtures.ts';
import type { SourceDigest } from '../../../src/compiler/normalization/types';

const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const digest: SourceDigest = { async sha256() { return 'a'.repeat(64); } };
const source = { sourceId: driver.parser.rulesSourceId, recordSet: 'classes.features', parentIds: ['guardian'], localId: 'guardian-unstoppable' };
const target = { collection: 'classFeatures', parentIds: [], localId: 'guardian-unstoppable' };
const action = {
  id: 'unstoppable', activationLabel: 'Activate Unstoppable', sourceText: 'Literal source.',
  selectionCount: 1, effectExpiration: { kind: 'manual' },
  options: [{ id: 'one', label: 'First', sourceText: 'Literal source.', enhancements: [] }],
};
function fixture() {
  const fields = [
    ['activationLabel', 'name'], ['sourceText', 'text'],
    ['options[id=one].label', 'description'], ['options[id=one].sourceText', 'text'],
  ];
  const plan = { schemaVersion: 1, owners: [{ target, source: { ...source, parentIds: [...source.parentIds] }, fingerprintRecipe: 'canonical',
    sourceBindings: fields.map(([path, part]) => ({ destination: 'runtimeActions[id=unstoppable].' + path, source: { ...source, part } })),
  }] };
  const input = {
    runtimeActionsBytes: bytes({ schemaVersion: 1, records: [{ collection: 'classFeatures', recordId: target.localId, sourceFingerprint: 'sha256:' + 'a'.repeat(64), runtimeActions: [action] }] }),
    advancedFormsBytes: bytes({ schemaVersion: 1, sections: [] }), driverBytes: bytes(driver), displayPlanBytes: bytes(plan),
    reconstruction: { records: [{collection:'classFeatures',record:{id:'guardian-unstoppable',classId:'guardian',name:'Unstoppable',text:'Literal source.'}}, {collection:'classes',record:{id:'guardian',name:'Guardian'}}], sourceParts: new Map([[JSON.stringify(source), { name: 'Activate Unstoppable', text: 'Literal source.', description: 'First' }]]) },
  };
  return { input, plan };
}

test('preparer factory rejects malformed trusted implementation digests', () => {
  for (const hash of ['bad', 'A'.repeat(64)]) {
    assert.throws(() => createRetainedMetadataPreparer(driver, digest, hash), /implementation/i);
  }
});

test('preparer deterministically strips declared displays, preserves optional absence and all inputs', async () => {
  const { input } = fixture();
  const before = structuredClone(input);
  const preparer = createRetainedMetadataPreparer(driver, digest, 'b'.repeat(64));
  const result = await preparer.prepare(input);
  assert.equal(result.metadata.owners.length, 1);
  const supplied = result.metadata.owners[0].data.runtimeActions[0];
  assert.deepEqual(supplied, {
    id: 'unstoppable', selectionCount: 1, effectExpiration: { kind: 'manual' },
    options: [{ id: 'one', enhancements: [] }],
  });
  assert.equal(JSON.stringify(result).includes('Literal source.'), false);
  assert.deepEqual(input, before);
  assert.deepEqual(await preparer.prepare(input), result);
  const { reconstruction: _, ...tracked } = input;
  await preparer.check({ ...tracked,
    preparedMetadataBytes: new TextEncoder().encode(JSON.stringify(result.metadata, null, 2) + '\n'),
    releaseInventoryBytes: new TextEncoder().encode(JSON.stringify(result.inventory, null, 2) + '\n'),
  });
});

test('prepare rejects one missing source, bad fingerprint or incomplete display plan atomically', async () => {
  const preparer = createRetainedMetadataPreparer(driver, digest, 'b'.repeat(64));
  const { input, plan } = fixture();
  await assert.rejects(preparer.prepare({ ...input, reconstruction: { ...input.reconstruction, sourceParts: new Map() } }));
  const changed = JSON.parse(new TextDecoder().decode(input.runtimeActionsBytes));
  changed.records[0].sourceFingerprint = 'sha256:' + 'c'.repeat(64);
  await assert.rejects(preparer.prepare({ ...input, runtimeActionsBytes: bytes(changed) }), /fingerprint/i);
  plan.owners[0].sourceBindings.pop();
  await assert.rejects(preparer.prepare({ ...input, displayPlanBytes: bytes(plan) }), /binding|display/i);
});

test('source-free check detects stale tracked bytes and artifact bytes without requiring source data', async () => {
  const preparer = createRetainedMetadataPreparer(driver, digest, 'b'.repeat(64));
  const { input } = fixture();
  const result = await preparer.prepare(input);
  const { reconstruction: _, ...tracked } = input;
  const candidate = { ...tracked,
    preparedMetadataBytes: new TextEncoder().encode(JSON.stringify(result.metadata, null, 2) + '\n'),
    releaseInventoryBytes: new TextEncoder().encode(JSON.stringify(result.inventory, null, 2) + '\n'),
  };
  await preparer.check(candidate);
  await assert.rejects(preparer.check({ ...candidate, preparedMetadataBytes: bytes(result.metadata) }), /stale/i);
  const changed = JSON.parse(new TextDecoder().decode(input.runtimeActionsBytes));
  changed.records[0].runtimeActions[0].selectionCount = 2;
  await assert.rejects(preparer.check({ ...candidate, runtimeActionsBytes: bytes(changed) }));
  const changedDriver = structuredClone(driver);
  changedDriver.rulesVersion = 'changed';
  await assert.rejects(preparer.check({ ...candidate, driverBytes: bytes(changedDriver) }), /driver/i);
});

test('unknown fields, duplicate owners, unused/prototype bindings and literal tuple deviations reject', async () => {
  const preparer = createRetainedMetadataPreparer(driver, digest, 'b'.repeat(64));
  for (const change of [
    (plan: ReturnType<typeof fixture>['plan']) => { plan.owners.push(plan.owners[0]); },
    (plan: ReturnType<typeof fixture>['plan']) => { plan.owners[0].sourceBindings[0].destination = '__proto__.name'; },
    (plan: ReturnType<typeof fixture>['plan']) => { Object.assign(plan.owners[0], { extra: true }); },
    (plan: ReturnType<typeof fixture>['plan']) => {
      plan.owners[0].sourceBindings[0] = { destination: 'runtimeActions[id=unstoppable].activationLabel',
        reviewedLiteral: { value: 'Wrong', basis: 'retained-runtime-action-activation-label' } } as never;
    },
  ]) {
    const { input, plan } = fixture();
    change(plan);
    await assert.rejects(preparer.prepare({ ...input, displayPlanBytes: bytes(plan) }));
  }
});

test('owner association rejects a matching pin attached to a different canonical class', async () => {
  const preparer = createRetainedMetadataPreparer(driver, digest, 'b'.repeat(64));
  const { input } = fixture();
  const changed = structuredClone(input);
  changed.reconstruction.records[0].record.classId = 'other';
  changed.reconstruction.records.push({ collection: 'classes', record: { id: 'other', name: 'Other' } });
  await assert.rejects(preparer.prepare(changed), /association/i);
});

test('original circle recipe accepts only recorded prefix display differences and rejects changed body words', async () => {
  const preparer = createRetainedMetadataPreparer(driver, digest, 'b'.repeat(64));
  const { input, plan } = fixture();
  plan.owners[0].fingerprintRecipe = 'original-circle-list-prefixes';
  const raw = JSON.parse(new TextDecoder().decode(input.runtimeActionsBytes));
  raw.records[0].runtimeActions[0].sourceText = 'Literal ◦ original.';
  const changed = { ...input, runtimeActionsBytes: bytes(raw), displayPlanBytes: bytes(plan) };
  changed.reconstruction.sourceParts.get(JSON.stringify(source))!.text = 'Literal • original.';
  Object.assign(changed.reconstruction.sourceParts.get(JSON.stringify(source))!, { unorderedListPrefixOffsets: [8] });
  raw.records[0].runtimeActions[0].options[0].sourceText = 'Literal • original.';
  changed.runtimeActionsBytes = bytes(raw);
  await preparer.prepare(changed);
  raw.records[0].runtimeActions[0].sourceText = 'Literal ◦ changed.';
  await assert.rejects(preparer.prepare({ ...changed, runtimeActionsBytes: bytes(raw) }), /display/i);
  for (const offsets of [undefined, [], [8, 8], [1], [-1], [1.5], [99]]) {
    Object.assign(changed.reconstruction.sourceParts.get(JSON.stringify(source))!, { unorderedListPrefixOffsets: offsets });
    await assert.rejects(preparer.prepare(changed), /prefix|offset/i);
  }
});

test('known-but-wrong driver source or route cannot attach a coinciding source body and digest', async () => {
  const preparer = createRetainedMetadataPreparer(driver, digest, 'b'.repeat(64));
  for (const kind of ['source', 'route']) {
    const { input, plan } = fixture();
    const owner = plan.owners[0];
    if (kind === 'source') {
      owner.source.sourceId = driver.sources.find(entry => entry.role === 'characterSheets')!.id;
      owner.sourceBindings.forEach(binding => { binding.source.sourceId = owner.source.sourceId; });
    } else {
      owner.source.recordSet = 'weapons';
      owner.source.parentIds = [];
      owner.sourceBindings.forEach(binding => { binding.source.recordSet = 'weapons'; binding.source.parentIds = []; });
    }
    input.reconstruction.sourceParts.set(JSON.stringify(owner.source), { name: 'Activate Unstoppable', text: 'Literal source.', description: 'First' });
    await assert.rejects(preparer.prepare({ ...input, displayPlanBytes: bytes(plan) }), /source|route|emits/i);
  }
});

function advancedFixture(kind: 'optionCatalog' | 'subsystemSheet') {
  const sectionId = kind === 'optionCatalog' ? 'new-forms' : 'new-companion';
  const rootSource = { ...source, recordSet: 'classes.externalSections', localId: sectionId };
  const rootTarget = { collection: 'externalRulesSections', parentIds: [], localId: sectionId };
  const parts = new Map();
  const plan = { schemaVersion: 1, owners: [] as object[] };
  function owner(target: object, selector: object) {
    const captured = { name: 'Source owner', text: '' };
    const bindings: object[] = [];
    parts.set(JSON.stringify(selector), captured);
    plan.owners.push({ target, source: selector, fingerprintRecipe: 'canonical', sourceBindings: bindings });
    return (destination: string, value: string) => {
      const start = captured.text.length;
      captured.text += value + ' ';
      bindings.push({ destination, source: { ...selector, part: 'text', slice: { start, end: start + value.length } } });
    };
  }
  const rootBind = owner(rootTarget, rootSource);
  const template = {
    id: 'trait-bonus', name: 'Trait bonus', sourceText: 'A source bonus.',
    duration: { kind: 'persistent' }, profile: { scope: 'primary' },
    effects: [{ type: 'modifier', target: { kind: 'selected_target' }, operation: 'add', amount: { kind: 'fixed', value: 1 } }],
  };
  const root: Record<string, unknown> = { sectionId, sourceFingerprint: 'sha256:' + 'a'.repeat(64), optionAugmentations: [] };
  let option;
  if (kind === 'optionCatalog') {
    Object.assign(root, { actionLabel: 'New Form', activationModes: [{ id: 'standard', label: 'Mark Stress',
      source: { sourceKind: 'classFeature', sourceId: 'guardian-unstoppable' },
      costs: [{ resource: 'stress', operation: 'mark', amount: 1 }],
      input: { id: 'trait', kind: 'singleton_scalar', label: 'Choose trait', category: 'trait', required: true, enhancements: [template] },
    }], runtimeCapabilities: [{ id: 'combat.attack_roll', state: 'unavailable' }],
      runtimeReminders: [{ id: 'reminder', runtimeModeKind: 'alternateForm', sourceKind: 'classFeature', sourceId: 'guardian-unstoppable' }] });
    for (const [path, value] of [
      ['actionLabel', 'New Form'], ['activationModes[id=standard].label', 'Mark Stress'],
      ['activationModes[id=standard].input.label', 'Choose trait'],
      ['activationModes[id=standard].input.enhancements[id=trait-bonus].name', 'Trait bonus'],
      ['activationModes[id=standard].input.enhancements[id=trait-bonus].sourceText', 'A source bonus.'],
    ]) rootBind(path, value);
    option = { optionId: sectionId + ':owl', sourceFingerprint: 'sha256:' + 'a'.repeat(64),
      composition: { kind: 'evolved', eligibleSourceTiers: [1], sourceOptionCount: 1, retainsSourceOption: true, damageBonus: 2, sourceTraitBonus: 1, evasionBonus: 1 } };
  } else {
    Object.assign(root, {
      profileBaseValues: { 'combat.evasion': 10 },
      capabilityRuleSectionIds: { experiences: ['rules-experience'], attack: ['rules-attack'] },
      valueCatalogs: [{ id: 'die', values: [{ value: 6, label: 'd6' }, { value: 8, label: 'd8' }] }],
      counterPolicies: [{ id: 'stress', stateField: 'markedStress', maximumKey: 'resource.max_stress', recoveries: [{ trigger: 'long_rest_start', amount: { kind: 'fixed', value: 1 } }] }],
    });
    rootBind('valueCatalogs[id=die].values[sourceOrder=1].label', 'd6');
    rootBind('valueCatalogs[id=die].values[sourceOrder=2].label', 'd8');
    option = { optionId: sectionId + ':training', sourceFingerprint: 'sha256:' + 'a'.repeat(64), maxSelections: 3,
      choice: { input: { kind: 'choice', label: 'Increase', required: true }, options: [{ id: 'damage', label: 'Damage die', resolution: { kind: 'scalar_step', target: 'combat.damage_die_size', catalogId: 'die', direction: 1 } }] },
      runtimeActions: [{ ...action, id: 'training', activationLabel: 'Training', sourceText: 'Training rule.', options: [{ id: 'one', label: 'First', sourceText: 'Training rule.', enhancements: [], outcomes: [] }] }],
    };
  }
  const collection = kind === 'optionCatalog' ? 'externalRulesSections.options' : 'externalRulesSections.levelUpOptions';
  const route = kind === 'optionCatalog' ? 'classes.externalSections.options' : 'classes.externalSections.levelUpOptions';
  const optionBind = owner({ collection, parentIds: [sectionId], localId: option.optionId },
    { ...rootSource, recordSet: route, parentIds: ['guardian', sectionId], localId: option.optionId });
  if (kind === 'subsystemSheet') {
    for (const [path, value] of [
      ['choice.input.label', 'Increase'], ['choice.options[id=damage].label', 'Damage die'],
      ['runtimeActions[id=training].activationLabel', 'Training'], ['runtimeActions[id=training].sourceText', 'Training rule.'],
      ['runtimeActions[id=training].options[id=one].label', 'First'], ['runtimeActions[id=training].options[id=one].sourceText', 'Training rule.'],
    ]) optionBind(path, value);
  }
  const raw = { schemaVersion: 1, sections: [{ ...root, optionAugmentations: [option] }] };
  const { input } = fixture();
  input.reconstruction.records[0].record.text += ' Take the sheet';
  const section = { id: sectionId, kind, sourceLink: { sourceKind: 'classFeature', sourceId: 'guardian-unstoppable', externalSectionId: sectionId, referenceText: 'Take the sheet' },
    sections: [{ id: 'rules-experience' }, { id: 'rules-attack' }], options: kind === 'optionCatalog' ? [{ id: option.optionId, features: [] }] : undefined,
    levelUpOptions: kind === 'subsystemSheet' ? [{ id: option.optionId }] : undefined,
  };
  return { raw, plan, input: { ...input, runtimeActionsBytes: bytes({ schemaVersion: 1, records: [] }), advancedFormsBytes: bytes(raw), displayPlanBytes: bytes(plan),
    reconstruction: { ...input.reconstruction, sourceParts: parts, records: [...input.reconstruction.records, { collection: 'externalRulesSections', record: section }] },
  } };
}

for (const kind of ['optionCatalog', 'subsystemSheet'] as const) {
  test('preparer preserves complete ' + kind + ' structural semantics with a new source-owned name', async () => {
    const { input } = advancedFixture(kind);
    const result = await createRetainedMetadataPreparer(driver, digest, 'b'.repeat(64)).prepare(input);
    assert.equal(result.metadata.owners.length, 2);
    assert.equal(result.metadata.owners[0].data.kind, kind);
    assert.ok(!JSON.stringify(result.metadata).includes('A source bonus.'));
    assert.deepEqual(structuredClone(result), result);
  });
}

test('retained source children and catalog references must exist uniquely in their actual section', async () => {
  const preparer = createRetainedMetadataPreparer(driver, digest, 'b'.repeat(64));
  const missingChild = advancedFixture('optionCatalog');
  missingChild.input.reconstruction.records.at(-1)!.record.options = [];
  await assert.rejects(preparer.prepare(missingChild.input), /option|target/i);
  const badCatalog = advancedFixture('subsystemSheet');
  badCatalog.raw.sections[0].optionAugmentations[0].choice.options[0].resolution.catalogId = 'missing';
  await assert.rejects(preparer.prepare({ ...badCatalog.input, advancedFormsBytes: bytes(badCatalog.raw) }), /catalog/i);
});

test('retained named-feature augmentation preserves persistent semantics and rejects missing feature owner', async () => {
  const preparer = createRetainedMetadataPreparer(driver, digest, 'b'.repeat(64));
  const { input, raw, plan } = advancedFixture('optionCatalog');
  const option = raw.sections[0].optionAugmentations[0];
  delete option.composition;
  option.featureEnhancements = [{ featureId: 'shell', enhancements: [{
    id: 'shell-threshold', name: 'Shell', sourceText: 'Shell rule.', duration: { kind: 'persistent' }, profile: { scope: 'primary' },
    effects: [{ type: 'modifier', target: 'combat.major_damage_threshold', operation: 'add', amount: { kind: 'fixed', value: 2 } }],
  }] }];
  const owner = plan.owners[1];
  const selector = owner.source;
  input.reconstruction.sourceParts.get(JSON.stringify(selector))!.text = 'Shell Shell rule.';
  owner.sourceBindings = [
    { destination: 'features[id=shell].enhancements[id=shell-threshold].name', source: { ...selector, part: 'text', slice: { start: 0, end: 5 } } },
    { destination: 'features[id=shell].enhancements[id=shell-threshold].sourceText', source: { ...selector, part: 'text', slice: { start: 6, end: 17 } } },
  ];
  input.reconstruction.records.at(-1)!.record.options[0].features = [{ id: 'shell', name: 'Shell', text: 'Shell rule.' }];
  const changed = { ...input, advancedFormsBytes: bytes(raw), displayPlanBytes: bytes(plan) };
  const result = await preparer.prepare(changed);
  assert.equal(result.metadata.owners[1].data.features[0].enhancements[0].duration.kind, 'persistent');
  input.reconstruction.records.at(-1)!.record.options[0].features = [];
  await assert.rejects(preparer.prepare(changed), /feature/i);
});

test('source-free freshness distinguishes exact byte formatting and trusted implementation changes', async () => {
  const { input } = fixture();
  const altered = new Set<string>();
  const fake: SourceDigest = { async sha256(value) {
    return altered.has(new TextDecoder().decode(value)) ? 'c'.repeat(64) : 'a'.repeat(64);
  } };
  const preparer = createRetainedMetadataPreparer(driver, fake, 'b'.repeat(64));
  const result = await preparer.prepare(input);
  const { reconstruction: _, ...tracked } = input;
  const candidate = { ...tracked,
    preparedMetadataBytes: new TextEncoder().encode(JSON.stringify(result.metadata, null, 2) + '\n'),
    releaseInventoryBytes: new TextEncoder().encode(JSON.stringify(result.inventory, null, 2) + '\n'),
  };
  for (const field of ['runtimeActionsBytes', 'advancedFormsBytes', 'driverBytes', 'displayPlanBytes'] as const) {
    const sameSemantics = JSON.stringify(JSON.parse(new TextDecoder().decode(candidate[field])), null, 2) + '\n';
    altered.add(sameSemantics);
    await assert.rejects(preparer.check({ ...candidate, [field]: new TextEncoder().encode(sameSemantics) }), /stale/i);
  }
  await assert.rejects(createRetainedMetadataPreparer(driver, fake, 'd'.repeat(64)).check(candidate), /stale/i);
});

test('retained digest failures and malformed primitive results reject without producing artifacts', async () => {
  const { input } = fixture();
  for (const fake of [
    { async sha256() { return new String('a'.repeat(64)) as never; } },
    { async sha256() { throw Error('digest unavailable'); } },
    { async sha256(value: Uint8Array) {
      return new TextDecoder().decode(value) === 'Literal source.' ? 'BAD' : 'a'.repeat(64);
    } },
  ]) {
    await assert.rejects(createRetainedMetadataPreparer(driver, fake, 'b'.repeat(64)).prepare(input), /digest/i);
  }
});
