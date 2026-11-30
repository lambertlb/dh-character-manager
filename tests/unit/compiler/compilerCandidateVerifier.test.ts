import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { modelClassFeature, modelExternal, modelCard } from "../../../src/compiler/runtime/modelRecordDecoder";
import { createCompilerCandidateVerifier as createVerifier, encodeCompilerModel } from '../../../src/compiler/runtime/compilerCandidateVerifier';
import type { PackModel } from '../../../src/compiler/contracts/model';

const candidate: PackModel = {
  meta:{id:'test',name:'Test',version:'1',description:'',compatibility:{minAppVersion:'1'}},
  traits:[],classes:[],classFeatures:[],subclasses:[],externalRulesSections:[],ancestries:[],
  communities:[],domains:[],cards:[],weapons:[],armors:[],conditions:[],items:[],transformations:[],advancement:{tiers:[]},
};
const text = JSON.stringify(candidate);
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const authority = () => ({schemaVersion:3 as const,policy:{schemaVersion:1 as const,sha256:'a'.repeat(64)}});
const digest = {async sha256(bytes:Uint8Array) { return createHash('sha256').update(bytes).digest('hex'); }};
function createCompilerCandidateVerifier(input:any) {
  return createVerifier({...input,replay:input.replay??{async replay(run:any){return {model:structuredClone(candidate),documents:run.documents};}}});
}

// C4A: cache imports use full canonical decoding, independently of the old fresh-release oracle.
test('offline decode admits complete unfamiliar canonical data without expected-model hashing', async () => {
  let calls = 0;
  const verifier = createCompilerCandidateVerifier({
    release: authority(), digest: { async sha256() { calls++; throw Error('offline decode must not hash'); } },
  });
  const model = structuredClone(candidate);
  model.meta.name = 'Unfamiliar complete model';
  model.items.push({ id: 'new-item', name: ' New item ', text: ' Exact prose\r\n😀 ', itemType: 'loot' });
  const result = await verifier.decode(JSON.stringify(model));
  assert.equal(result.kind, 'verified');
  if (result.kind !== 'verified') return;
  assert.deepEqual(result.model, model);
  assert.ok(Object.isFrozen(result.model.items[0]));
  assert.equal(calls, 0);
});

test('offline decode rejects closed root, record and variant violations even if the claimed release matches', async () => {
  const verifier = createCompilerCandidateVerifier({ digest, release: authority() });
  const mutations = [
    (m: any) => { delete m.advancement; },
    (m: any) => { m.extra = true; },
    (m: any) => { m.meta.compatibility.extra = 1; },
    (m: any) => { m.items = [{ id: 'i', name: 'I', text: 'Text', itemType: 'unknown' }]; },
    (m: any) => { m.traits = [{ id: 'agility', name: 'Agility', description: '', quickUse: '', extra: 1 }]; },
    (m: any) => { m.weapons = [{ id: 'w', name: 'W', slot: 'primary', range: 'Melee', attackTrait: { kind: 'any', traitId: 'agility' }, damage: { terms: [], modifier: 0, type: 'physical' }, features: [] }]; },
    (m: any) => { m.externalRulesSections = [{ id: 'r', name: 'R', text: '', kind: 'rulesReference', sourceLink: { sourceKind: 'classFeature', sourceId: 'missing', referenceText: 'R', externalSectionId: 'r' }, options: [] }]; },
  ];
  for (const mutate of mutations) {
    const model = structuredClone(candidate); mutate(model);
    assert.deepEqual(await verifier.decode(JSON.stringify(model)), { kind: 'rejected', reason: 'malformed' });
  }
});

test('offline decode preserves strict action and inspected enhancement text without app normalization', async () => {
  const model = structuredClone(candidate);
  model.items.push({ id: 'i', name: 'Item', text: ' Item text ', itemType: 'loot',
    enhancements: [{ id: 'e', name: ' Name ', sourceText: ' Source\r\n ', duration: { kind: 'persistent' },
      effects: [{ type: 'modifier', target: 'combat.evasion', operation: 'add', amount: { kind: 'fixed', value: -1 } }] }],
    runtimeActions: [{ id: 'a', activationLabel: ' Act ', sourceText: ' Action\n ', selectionCount: 1,
      effectExpiration: { kind: 'manual' }, options: [{ id: 'o', label: ' Option ', sourceText: ' Option text ',
        enhancements: [{ id: 'ae', name: ' Effect ', sourceText: ' Effect text ', effects: [{ type: 'modifier',
          target: 'combat.evasion', operation: 'add', amount: { kind: 'fixed', value: 0 } }] }] }] }],
  });
  const result = await createCompilerCandidateVerifier({ digest, release: authority() }).decode(JSON.stringify(model));
  assert.equal(result.kind, 'verified');
  if (result.kind === 'verified') assert.deepEqual(result.model, model);
});

test('saved snapshot methods distinguish checksum, policy and strict model failures without trusting claimed hashes', async () => {
  const release = { ...authority(), policy: { schemaVersion: 1 as const, sha256: 'c'.repeat(64) } };
  const verifier = createCompilerCandidateVerifier({ digest, release });
  const origin = { kind: 'legacy' as const, priorIdentity: null };
  const encoded = await verifier.encodeSnapshot(candidate, origin);
  assert.equal(encoded.kind, 'encoded');
  if (encoded.kind !== 'encoded') return;
  const verified = await verifier.decodeSnapshot(encoded.snapshot);
  assert.equal(verified.kind, 'verified');
  if (verified.kind === 'verified') { assert.deepEqual(verified.origin, origin); assert.deepEqual(verified.model, candidate); }
  assert.deepEqual(await verifier.decodeSnapshot({ ...encoded.snapshot, policy: { schemaVersion: 1, sha256: 'd'.repeat(64) } }), { kind: 'rejected', reason: 'policy' });
  assert.deepEqual(await verifier.decodeSnapshot({ ...encoded.snapshot, modelJson: '{}' }), { kind: 'rejected', reason: 'integrity' });
  assert.deepEqual(await verifier.decodeSnapshot({ ...encoded.snapshot, modelJson: '{}', modelSha256: hash('{}') }), { kind: 'rejected', reason: 'malformed' });
  assert.deepEqual(await verifier.decodeSnapshot({ ...encoded.snapshot, extra: 1 }), { kind: 'rejected', reason: 'malformed' });
});

function richModel(): PackModel {
  const model = structuredClone(candidate);
  model.traits.push({ id: 'agility', name: 'Agility', description: ' Desc ', quickUse: ' Use ' });
  model.classes.push({ id: 'c', name: 'Class', domainIds: ['d'], startingEvasion: 10, startingHpSlots: 6, classFeatureIds: ['f'], subclassIds: ['s'], overviewText: ' Overview ',
    hopeFeature: { name: 'Hope', text: ' Hope ' }, description: ' Description ', suggestedTraits: { agility: 2 }, suggestedLoadout: { primaryWeaponId: 'w', armorId: 'armor' },
    startingStressSlots: 6, startingHope: 2, startingInventory: { guidance: [' Exact guidance '], take: [{ kind: 'item', itemId: 'i', quantity: 1 }, { kind: 'gold', handfuls: 1 }],
      choices: [{ id: 'pick', choose: 1, options: [{ kind: 'item', itemId: 'i', quantity: 1 }], label: ' Pick ' }] },
    classItemChoices: ['i'], backgroundQuestionPrompts: [{ id: 'b', text: ' Background ' }], connectionQuestionPrompts: [{ id: 'q', text: ' Connection ' }] });
  model.domains.push({ id: 'd', name: 'Domain', description: '', classIds: ['c'] });
  model.classFeatures.push({ id: 'f', classId: 'c', name: 'Feature', text: 'Reference / Catalog / Companion', equipmentGrants: [{ id: 'grant', kind: 'weapon', equipmentId: 'w', condition: { kind: 'no_active_weapons' }, effectiveSlot: 'primary' }] });
  model.subclasses.push({ id: 's', name: 'Subclass', classId: 'c', foundationCardId: 'sc', upgradeCardIds: [], description: '', foundationFeatureText: ' Foundation ', spellcastTraitId: 'agility' });
  model.cards.push({ id: 'sc', name: 'Foundation', text: 'Text', cardType: 'subclass', subclassId: 's' },
    { id: 'dc', name: 'Domain card', text: 'Body', cardType: 'domain', domainId: 'd', level: 1, cardKind: 'ability', recallCost: 0,
      contentBlocks: [{ kind: 'text', text: ' Body ' }, { kind: 'options', leadIn: ' Lead ', items: [{ text: ' Option ', name: ' Name ' }] }] });
  model.ancestries.push({ id: 'a', name: 'Ancestry', description: '', features: [{ id: 'af', name: 'Feature', text: ' Text ' }] });
  model.communities.push({ id: 'community', name: 'Community', description: '', feature: { id: 'cf', name: 'Feature', text: '' } });
  model.weapons.push({ id: 'w', name: 'Weapon', slot: 'primary', attackTrait: { kind: 'fixed', traitId: 'agility' }, range: 'Melee', damage: { terms: [{ die: 'd6', dicePerProficiency: 1 }], modifier: 0, type: 'physical' }, features: [{ name: 'Unnamed', text: ' Feature ' }], tier: 1, burden: 'One-Handed' });
  model.armors.push({ id: 'armor', name: 'Armor', tier: 1, baseThresholds: { minor: 0, major: 5, severe: 10 }, armorScore: 2, armorSlots: 2, features: [] });
  model.conditions.push({ id: 'condition', name: 'Condition', text: ' Condition ' });
  model.items.push({ id: 'i', name: 'Item', text: ' Item ', itemType: 'class-item', classIds: ['c'], starter: true, carriesSpells: false, maxStack: 2 });
  model.transformations.push({ id: 't', name: 'Transformation', text: ' Text ', features: [{ id: 'tf', name: 'Feature', text: '' }], questions: [{ id: 'tq', prompt: ' Prompt ' }] });
  model.externalRulesSections.push({ id: 'reference', name: 'Reference', text: ' Rules ', kind: 'rulesReference', sourceLink: { sourceKind: 'classFeature', sourceId: 'f', referenceText: 'Reference', externalSectionId: 'reference' } });
  model.advancement.tiers.push({ tier: 2, levelRange: [2, 4], fixedBenefits: { benefits: [' Benefit '] }, choice: { caption: ' Choose ', chooseCount: 1, allowPreviousTierOptions: false,
    options: [{ id: 'trait-bonus', text: ' Trait ', kind: 'trait-bonus' }] } });
  return model;
}

test('strict offline decoder preserves every root family, optional absence and all nested source strings', async () => {
  const model = richModel();
  const verifier = createCompilerCandidateVerifier({ digest, release: authority() });
  const result = await verifier.decode(JSON.stringify(model));
  assert.equal(result.kind, 'verified');
  if (result.kind !== 'verified') return;
  assert.deepEqual(result.model, model);
  assert.deepEqual(JSON.parse(result.modelJson), model);
  assert.deepEqual(structuredClone(result.model), model);
  assert.equal(Object.isFrozen(model.classes[0].startingInventory), false);
});

test('strict offline decoder rejects independently invalid nested identities, roles and all root-family primitives', async () => {
  const verifier = createCompilerCandidateVerifier({ digest, release: authority() });
  const mutations = [
    (m: any) => { m.classes[0].domainIds = ['missing']; },
    (m: any) => { m.domains[0].classIds = []; },
    (m: any) => { m.classFeatures[0].classId = 'missing'; },
    (m: any) => { m.subclasses[0].foundationCardId = 'dc'; },
    (m: any) => { m.classes[0].hopeFeature.id = 1; },
    (m: any) => { m.classes[0].startingInventory.take[0].quantity = 0; },
    (m: any) => { m.classes[0].startingInventory.take[1].itemId = 'i'; },
    (m: any) => { m.classes[0].startingInventory.choices[0].choose = 2; },
    (m: any) => { m.classes[0].backgroundQuestionPrompts.push(m.classes[0].backgroundQuestionPrompts[0]); },
    (m: any) => { m.classes[0].suggestedLoadout.secondaryWeaponId = 'w'; },
    (m: any) => { m.classes[0].suggestedTraits.extra = 1; },
    (m: any) => { m.cards[1].cardKind = 'unknown'; },
    (m: any) => { m.cards[1].contentBlocks[1].items[0].extra = true; },
    (m: any) => { m.cards[0].domainId = 'd'; },
    (m: any) => { m.weapons[0].damage.terms[0].die = 'bad'; },
    (m: any) => { m.weapons[0].doesNotOccupyWeaponSlot = false; },
    (m: any) => { m.armors[0].baseThresholds.major = null; },
    (m: any) => { m.ancestries[0].features[0].id = ''; },
    (m: any) => { m.communities[0].feature.extra = 1; },
    (m: any) => { m.items[0].classIds = ['missing']; },
    (m: any) => { m.conditions[0].text = false; },
    (m: any) => { m.transformations[0].questions[0].prompt = null; },
    (m: any) => { m.advancement.tiers[0].levelRange = [4, 2]; },
    (m: any) => { m.advancement.tiers[0].choice.options[0].kind = 'unknown'; },
    (m: any) => { m.externalRulesSections[0].sourceLink.sourceId = 'missing'; },
  ];
  for (const mutate of mutations) {
    const model = structuredClone(richModel()); mutate(model);
    assert.deepEqual(await verifier.decode(JSON.stringify(model)), { kind: 'rejected', reason: 'malformed' });
  }
});

test('snapshot boundaries privately snapshot inputs, preserve cancellation and reject malformed typed origins', async () => {
  const release=authority();
  const origin={kind:'web' as const,sources:[{id:'1'.repeat(32),url:'https://example.test/rules.pdf',finalUrl:'https://cdn.example.test/rules.pdf',
    format:'daggerheart-rules-v2' as const,pdfSha256:'e'.repeat(64),markdownSha256:'f'.repeat(64)}]};
  let resolve!:(hash:string)=>void;
  const verifier=createCompilerCandidateVerifier({release,digest:{sha256(){return new Promise(done=>{resolve=done;});}}});
  const model=structuredClone(candidate),expected=structuredClone(origin);
  const encoding=verifier.encodeSnapshot(model,origin);model.meta.name='mutated';origin.sources[0].url='https://wrong.test/';
  resolve(hash(text));const encoded=await encoding;
  assert.equal(encoded.kind,'encoded');if(encoded.kind!=='encoded')return;
  assert.deepEqual(encoded.snapshot.origin,expected);assert.equal(JSON.parse(encoded.snapshot.modelJson).meta.name,'Test');
  assert.equal(Object.isFrozen(model.meta),false);assert.equal(Object.isFrozen(origin.sources[0]),false);
  const plain=createCompilerCandidateVerifier({release,digest});
  for(const value of [null,[],{}, {kind:'legacy'}, {kind:'unknown'}, {kind:'legacy',priorIdentity:null,extra:1},
    {kind:'legacy',priorIdentity:{schemaVersion:2,sha256:'a'.repeat(64)}},
    {kind:'web',sources:[]}, {kind:'web',sources:[expected.sources[0],expected.sources[0]]},
    {kind:'web',sources:[{...expected.sources[0],id:'wrong'}]}, {kind:'web',sources:[{...expected.sources[0],url:'file:///rules.pdf'}]},
    {kind:'web',sources:[{...expected.sources[0],format:'unsupported'}]}, {kind:'web',sources:[{...expected.sources[0],pdfSha256:'bad'}]},
  ])await assert.rejects(plain.encodeSnapshot(candidate,value as typeof expected));
  const abort=new AbortController();abort.abort();
  assert.deepEqual(await plain.encodeSnapshot(candidate,expected,abort.signal),{kind:'cancelled'});
  assert.deepEqual(await plain.decodeSnapshot(encoded.snapshot,abort.signal),{kind:'cancelled'});
  const during=new AbortController();const delayed=createCompilerCandidateVerifier({release,digest:{async sha256(){during.abort();return hash(text);}}});
  assert.deepEqual(await delayed.encodeSnapshot(candidate,expected,during.signal),{kind:'cancelled'});
});

test('strict typed encoding rejects sparse model arrays and cancellation before verified snapshot publication',async()=>{
  const model=richModel();model.weapons[0].features=new Array(1);
  const verifier=createCompilerCandidateVerifier({release:authority(),digest});
  await assert.rejects(verifier.encodeSnapshot(model,{kind:'legacy',priorIdentity:null}));
});

test('cancellation after snapshot decoding but before publication never returns a verified result',async()=>{
  const verifier=createCompilerCandidateVerifier({release:authority(),digest});
  const encoded=await verifier.encodeSnapshot(candidate,{kind:'legacy',priorIdentity:null});
  assert.equal(encoded.kind,'encoded');if(encoded.kind!=='encoded')return;
  const abort=new AbortController();
  const delayed=createCompilerCandidateVerifier({release:authority(),digest:{sha256(bytes){
    queueMicrotask(()=>queueMicrotask(()=>abort.abort()));
    return Promise.resolve(createHash('sha256').update(bytes).digest('hex'));
  }}});
  assert.deepEqual(await delayed.decodeSnapshot(encoded.snapshot,abort.signal),{kind:'cancelled'});
});

function moduleModel(): PackModel {
  const model = richModel();
  const template = { id: 'module-effect', name: ' Effect ', sourceText: ' Effect source ', duration: { kind: 'persistent' as const },
    profile: { scope: 'primary' as const }, effects: [{ type: 'modifier' as const, target: 'combat.evasion' as const,
      operation: 'add' as const, amount: { kind: 'fixed' as const, value: 1 } }] };
  const fixed = { id: 'fixed', name: 'Form', text: ' Form text ', kind: 'fixed' as const, tier: 1, examples: [' Example '], advantages: [' Advantage '],
    traitBonus: { trait: 'agility', value: 1 }, evasionBonus: 1, attack: { range: 'Melee', trait: 'Agility', damage: 'd6', damageType: 'physical' },
    features: [{ id: 'form-feature', name: 'Form feature', text: ' Feature ', enhancements: [template] }], enhancements: [template] };
  const base = { tier: 2, examples: [' Example '], features: [], advantages: [] };
  model.externalRulesSections.push({ id: 'catalog', name: 'Catalog', text: ' Catalog ', kind: 'optionCatalog',
    sourceLink: { sourceKind: 'classFeature', sourceId: 'f', referenceText: 'Catalog', externalSectionId: 'catalog' },
    runtimeMode: { kind: 'alternateForm', defaultLabel: ' Form ' }, actionLabel: ' Become ', choiceGuidance: { advantages: ' Pick advantages ' },
    activationModes: [{ id: 'activate', label: ' Activate ', source: { sourceKind: 'classFeature', sourceId: 'f' }, costs: [{ resource: 'hope', operation: 'spend', amount: 1 }],
      input: { id: 'mode-choice', kind: 'singleton_scalar', label: ' Pick ', category: 'trait', required: true, enhancements: [template] } }],
    runtimeCapabilities: [{ id: 'capability', state: 'unavailable' }], runtimeReminders: [{ id: 'reminder', runtimeModeKind: 'alternateForm', sourceKind: 'classHopeFeature', sourceId: 'c' }],
    options: [fixed, { ...base, id: 'evolved', name: 'Evolved', text: ' Evolved ', kind: 'evolved', composition: { kind: 'evolved', eligibleSourceTiers: [1], sourceOptionCount: 1,
      retainsSourceOption: true, damageBonus: 1, sourceTraitBonus: 1, evasionBonus: 0, damageDieSteps: 1 } },
    { ...fixed, ...base, id: 'hybrid', name: 'Hybrid', kind: 'hybrid', composition: { kind: 'hybrid', eligibleSourceTiers: [1], sourceOptionCount: 2,
      advantageCount: 1, featureCount: 1, additionalActivationCosts: [{ resource: 'stress', operation: 'mark', amount: 1 }] } }] });
  model.externalRulesSections.push({ id: 'companion', name: 'Companion', text: ' Companion ', kind: 'subsystemSheet',
    sourceLink: { sourceKind: 'classFeature', sourceId: 'f', referenceText: 'Companion', externalSectionId: 'companion' },
    createsRuntimeProfile: { profileKind: 'companion', defaultLabel: ' Companion ', baseValues: { 'combat.evasion': 10 } },
    sections: [{ id: 'rules', name: 'Rules', text: ' Rules ', kind: 'rules' }, { id: 'setup', name: 'Setup', text: ' Setup ', kind: 'setupStep', step: 1 }],
    setupFields: [{ id: 'name', label: ' Name ', helpText: ' Help ', required: true, inputKind: 'text', semanticRole: 'identityName' },
      { id: 'attack:description', label: ' Description ', helpText: '', required: true, inputKind: 'textarea' },
      { id: 'attack:damageType', label: ' Damage ', helpText: '', required: true, inputKind: 'select', options: ['physical', 'magic'] }],
    setupGuidance: { text: ' Setup guidance ' }, experiences: { text: ' Experiences ', startingCount: 2, startingModifier: 1, newExperienceModifier: 2, examples: [' Example '], ruleSectionIds: ['rules'] },
    attack: { text: ' Attack ', damage: 'd6', range: 'Melee', damageTypes: ['physical', 'magic'], descriptionFieldId: 'attack:description', damageTypeFieldId: 'attack:damageType', ruleSectionIds: ['rules'] },
    stress: { text: ' Stress ', rules: [' Rule '], recoveryRules: [' Recovery '], damageHandling: 'markStress' },
    trainingAllowance: { startingLevel: 2, picksPerLevel: 1, bonuses: [{ sourceKind: 'subclassCard', sourceId: 'sc', count: 1 }] },
    valueCatalogs: [{ id: 'values', values: [{ value: 1, label: ' One ' }, { value: 2, label: ' Two ' }] }],
    counterPolicies: [{ id: 'stress', stateField: 'markedStress', maximumKey: 'resource.max_stress', markOnDamage: 0.5, unavailableWhenFull: false,
      recoveries: [{ trigger: 'long_rest_start', amount: { kind: 'matching_amount' } }, { trigger: 'primary_downtime_stress_cleared', amount: { kind: 'fixed', value: 1 } }] }],
    levelUpOptions: [{ id: 'training', name: 'Training', text: ' Training ', maxSelections: 1, enhancements: [template], runtimeActions: [],
      enhancementRequestTemplates: [{ id: 'request', name: ' Request ', sourceText: ' Source ', prompt: ' Prompt ', input: { kind: 'experience', label: ' Experience ', required: true }, enhancement: { ...template, profile: { scope: 'sourceProfile' } } }],
      choice: { input: { kind: 'choice', label: ' Pick ', required: true }, options: [{ id: 'step', label: ' Step ', resolution: { kind: 'scalar_step', target: 'combat.proficiency', catalogId: 'values', direction: 1 } }] } }] });
  model.classes[0].baseValues = { 'class.combo_die_size': 6 };
  model.classes[0].valueCatalogs = [{ id: 'class-values', values: [{ value: 1, label: ' One ' }] }];
  model.classes[0].advancementOptions = [{ id: 'class-training', tier: 2, name: 'Training', text: ' Training ', maxSelections: 1,
    choice: { input: { kind: 'choice', label: ' Pick ', required: true }, options: [{ id: 'step', label: ' Step ', resolution: { kind: 'scalar_step', target: 'combat.proficiency', catalogId: 'class-values', direction: 1 } }] } }];
  return model;
}

test('strict offline decoder preserves all complete module/profile/catalog/composition variants with exact text',async()=>{
  const model=moduleModel();
  const result=await createCompilerCandidateVerifier({release:authority(),digest}).decode(JSON.stringify(model));
  assert.equal(result.kind,'verified');if(result.kind==='verified')assert.deepEqual(result.model,model);
});

test('module completeness and references reject wrong-kind fields, missing suppliers, roles and malformed leaves',async()=>{
  const mutations=[
    (m:any)=>{m.externalRulesSections[1].options[0].composition={kind:'evolved'};},
    (m:any)=>{m.externalRulesSections[1].options[1].attack={};},
    (m:any)=>{m.externalRulesSections[1].options[2].composition.kind='evolved';},
    (m:any)=>{m.externalRulesSections[1].options[1].composition.eligibleSourceTiers=[99];},
    (m:any)=>{m.externalRulesSections[1].runtimeMode.kind='unknown';},
    (m:any)=>{m.externalRulesSections[1].activationModes[0].source.sourceId='missing';},
    (m:any)=>{m.externalRulesSections[1].activationModes[0].waivesModeId='missing';},
    (m:any)=>{m.externalRulesSections[1].runtimeReminders[0].sourceId='missing';},
    (m:any)=>{m.externalRulesSections[1].runtimeCapabilities[0].state='unknown';},
    (m:any)=>{m.externalRulesSections[1].createsRuntimeProfile={};},
    (m:any)=>{delete m.externalRulesSections[2].createsRuntimeProfile.baseValues;},
    (m:any)=>{m.externalRulesSections[2].sections[0].step=1;},
    (m:any)=>{delete m.externalRulesSections[2].sections[1].step;},
    (m:any)=>{m.externalRulesSections[2].setupFields[1].inputKind='select';},
    (m:any)=>{m.externalRulesSections[2].setupFields[2].inputKind='text';},
    (m:any)=>{m.externalRulesSections[2].attack.ruleSectionIds=['missing'];},
    (m:any)=>{m.externalRulesSections[2].experiences.ruleSectionIds=['missing'];},
    (m:any)=>{m.externalRulesSections[2].trainingAllowance.bonuses[0].sourceId='dc';},
    (m:any)=>{m.externalRulesSections[2].counterPolicies[0].maximumKey='unknown';},
    (m:any)=>{m.externalRulesSections[2].levelUpOptions[0].choice.options[0].resolution.catalogId='missing';},
    (m:any)=>{m.externalRulesSections[2].valueCatalogs[0].values[0].value=null;},
    (m:any)=>{m.externalRulesSections[2].levelUpOptions[0].enhancementRequestTemplates[0].enhancement.profile.scope='unknown';},
    (m:any)=>{m.classes[0].baseValues={'combat.evasion':2};},
    (m:any)=>{m.classes[0].advancementOptions[0].tier=1;},
    (m:any)=>{m.classes[0].advancementOptions[0].choice.input.extra=true;},
  ];
  const verifier=createCompilerCandidateVerifier({release:authority(),digest});
  for(const mutate of mutations){const model=moduleModel();mutate(model);assert.deepEqual(await verifier.decode(JSON.stringify(model)),{kind:'rejected',reason:'malformed'});}
});


test('verifier captures its digest collaborator and rejects missing or malformed policy configuration clearly',async()=>{
 const release=authority();
 for(const policy of [undefined,{schemaVersion:2,sha256:'a'.repeat(64)},{schemaVersion:1,sha256:'bad'}]){
  assert.throws(()=>createCompilerCandidateVerifier({digest,release:{...release,policy} as typeof release}),/release/i);
 }
});

test('verifier retains the injected digest port rather than a caller-owned options slot',async()=>{
 const options={release:authority(),digest};const verifier=createCompilerCandidateVerifier(options);
 options.digest={async sha256(){throw Error('redirected collaborator');}};
 const encoded=await verifier.encodeSnapshot(candidate,{kind:'legacy',priorIdentity:null});
 assert.equal(encoded.kind,'encoded');
});

test('root advancement cannot attach a local-catalog choice without an adopted owning catalogue scope',async()=>{
 const model=moduleModel();
 model.advancement.tiers[0].choice.options[0].choice=model.classes[0].advancementOptions![0].choice;
 const result=await createCompilerCandidateVerifier({release:authority(),digest}).decode(JSON.stringify(model));
 assert.deepEqual(result,{kind:'rejected',reason:'malformed'});
});


test('offline decoder preserves both build choice variants and optional weapon and advancement fields', async () => {
  const model = richModel();
  model.cards[1].buildChoices = [
    { id: 'pick-mode', kind: 'single_select', label: ' Choose ', sourceText: ' Exact choice\r\n ', required: true,
      options: [{ id: 'first-mode', label: ' First ', value: ' First value ' }] },
    { id: 'pick-count', kind: 'number', label: ' Count ', sourceText: ' Exact count ', required: false, min: -2, max: 4, step: 2 },
  ];
  model.weapons[0].doesNotOccupyWeaponSlot = true;
  model.advancement.tiers[0].choice!.options.push({ id: 'domain-card', text: ' Card ', kind: 'domain-card', maxCardLevel: 4 });
  const result = await createCompilerCandidateVerifier({ release: authority(), digest }).decode(JSON.stringify(model));
  assert.equal(result.kind, 'verified');
  if (result.kind === 'verified') assert.deepEqual(result.model, model);
});

test('offline decoder rejects malformed build choice options, numeric bounds and mixed variants', async () => {
  const verifier = createCompilerCandidateVerifier({ release: authority(), digest });
  const select = { id: 'pick-mode', kind: 'single_select', label: 'Choose', sourceText: 'Source', required: true,
    options: [{ id: 'first-mode', label: 'First', value: 'value' }] };
  const number = { id: 'pick-count', kind: 'number', label: 'Count', sourceText: 'Source', required: false, min: 0, max: 4, step: 1 };
  const invalid = [
    { ...select, options: [] }, { ...select, options: [select.options[0], select.options[0]] },
    { ...select, options: [{ ...select.options[0], id: 'Bad ID' }] },
    { ...select, options: [{ ...select.options[0], extra: true }] }, { ...select, min: 0 },
    { ...number, min: 0.5 }, { ...number, min: 5 }, { ...number, step: 0 },
    { ...number, step: 1.5 }, { ...number, options: [] }, { ...number, extra: true },
  ];
  for (const choice of invalid) {
    const model = richModel();
    const raw = JSON.parse(JSON.stringify(model));
    raw.cards[1].buildChoices = [choice];
    assert.deepEqual(await verifier.decode(JSON.stringify(raw)), { kind: 'rejected', reason: 'malformed' });
  }
});


function freshInput() {
  const source={id:'1'.repeat(32),url:'https://example.test/rules.pdf'};
  return {candidate:structuredClone(candidate),selection:{schemaVersion:1 as const,sources:[source]},
    documents:[{source:{...source},finalUrl:'https://cdn.example.test/rules.pdf',format:'daggerheart-rules-v2' as const,pdfSha256:'f'.repeat(64),markdown:'Exact rules\r\n😀'}]};
}

test('fresh verification independently replays sources and returns only privately derived model, web origin and rules references',async()=>{
  const value=freshInput(),derived=structuredClone(candidate);let calls=0;
  const verifier=createCompilerCandidateVerifier({release:authority(),digest,replay:{async replay(run:any){
    calls++;assert.deepEqual(run.documents,value.documents);assert.notEqual(run.documents,value.documents);
    assert.ok(Object.isFrozen(run.documents[0].source));return {model:derived,documents:run.documents};
  }}});
  const result=await verifier.verify(value);
  assert.equal(result.kind,'verified');if(result.kind!=='verified')return;
  assert.deepEqual(result.model,derived);assert.notEqual(result.model,value.candidate);
  assert.equal(result.modelJson,encodeCompilerModel(derived));
  assert.deepEqual(result.origin,{kind:'web',sources:[{...value.documents[0].source,finalUrl:value.documents[0].finalUrl,format:value.documents[0].format,
    pdfSha256:value.documents[0].pdfSha256,markdownSha256:hash(value.documents[0].markdown)}]});
  assert.deepEqual(result.references,[{sourceId:value.documents[0].source.id,markdown:value.documents[0].markdown}]);
  assert.equal(calls,1);assert.equal(Object.isFrozen(value.documents[0]),false);
});

test('fresh boundary rejects untrusted envelope or selection/document mismatch and candidate tampering without source hash authority',async()=>{
  let calls=0;const verifier=createCompilerCandidateVerifier({release:authority(),digest,replay:{async replay(run:any){calls++;return {model:candidate,documents:run.documents};}}});
  const mutations=[
    (v:any)=>{v.extra=true;},(v:any)=>{v.selection={...v.selection,extra:true};},
    (v:any)=>{v.documents=[];},(v:any)=>{v.documents.push(v.documents[0]);},
    (v:any)=>{v.documents[0].source.id='2'.repeat(32);},(v:any)=>{v.documents[0].source.url='https://different.test/rules.pdf';},
    (v:any)=>{v.documents[0].extra=true;},(v:any)=>{v.documents[0].format='unknown';},
    (v:any)=>{v.documents[0].finalUrl='https://EXAMPLE.test/rules.pdf';},
    (v:any)=>{v.documents[0].source=Object.assign(Object.create({inherited:true}),v.documents[0].source);},
  ];
  for(const mutate of mutations){const value=freshInput();mutate(value);assert.equal((await verifier.verify(value)).kind,'rejected');}
  assert.equal(calls,0);
  const tampered=freshInput();tampered.candidate.meta.name='Forged';
  const rejected=await verifier.verify(tampered);assert.equal(rejected.kind,'rejected');assert.equal(calls,1);
  const altered=freshInput();altered.documents[0].markdown+='changed';
  const ownerFailure=Object.assign(Error('changed mechanics'),{code:'unsupported-mechanics',stage:'interpreted',sourceId:altered.documents[0].source.id});
  const guarded=createCompilerCandidateVerifier({release:authority(),digest,replay:{async replay(){throw ownerFailure;}}});
  const failure=await guarded.verify(altered);assert.equal(failure.kind,'rejected');if(failure.kind==='rejected'){assert.equal(failure.reason,'unsupported-mechanics');assert.deepEqual(failure.error,{code:'unsupported-mechanics',stage:'interpreted',sourceId:altered.documents[0].source.id,message:'changed mechanics'});}
});

test('fresh boundary snapshots all received inputs before replay awaits, and cancellation cannot publish a derived result',async()=>{
  let release!:()=>void;const value=freshInput(),expected=structuredClone(value);
  const verifier=createCompilerCandidateVerifier({release:authority(),digest,replay:{async replay(run:any){
    await new Promise<void>(done=>{release=done;});assert.deepEqual(run.documents,expected.documents);return {model:candidate,documents:run.documents};
  }}});
  const work=verifier.verify(value);value.candidate.meta.name='mutated';value.selection.sources[0].url='https://mutated.test/';value.documents[0].markdown='mutated';release();
  assert.equal((await work).kind,'verified');assert.equal(Object.isFrozen(value.candidate.meta),false);
  const abort=new AbortController();
  const cancelled=createCompilerCandidateVerifier({release:authority(),digest,replay:{async replay(run:any){abort.abort({cancel:'owned'});return {model:candidate,documents:run.documents};}}});
  assert.deepEqual(await cancelled.verify(freshInput(),abort.signal),{kind:'cancelled'});
});

test('canonical model encoding ignores object key order while preserving meaningful array order',async()=>{
  const value=freshInput();value.candidate.meta={compatibility:{minAppVersion:'1'},description:'',version:'1',name:'Test',id:'test'};
  const verifier=createCompilerCandidateVerifier({release:authority(),digest});
  assert.equal((await verifier.verify(value)).kind,'verified');
  const ordered=freshInput();ordered.candidate.items=[{id:'one',name:'One',text:'',itemType:'loot'},{id:'two',name:'Two',text:'',itemType:'loot'}];
  const reversed=structuredClone(ordered.candidate);reversed.items.reverse();
  const other=createCompilerCandidateVerifier({release:authority(),digest,replay:{async replay(run:any){return {model:reversed,documents:run.documents};}}});
  assert.equal((await other.verify(ordered)).kind,'rejected');
});

test('canonical saved-model encoding uses UTF16 key order for valid classFeatures and classes fields',()=>{
  const encoded=encodeCompilerModel(candidate);
  const keys=Object.keys(JSON.parse(encoded));
  assert.deepEqual(keys,Object.keys(candidate).sort());
  assert.ok(keys.indexOf('classFeatures')<keys.indexOf('classes'));
});

test('strict decode rejects blank required class prompts and extra fields while preserving authored spacing', async () => {
  const verifier = createCompilerCandidateVerifier({ digest, release: authority() });
  const authored = richModel();
  const valid = await verifier.decode(JSON.stringify(authored));
  assert.equal(valid.kind, 'verified');
  if (valid.kind === 'verified') {
    assert.equal(valid.model.classes[0].connectionQuestionPrompts[0].text, ' Connection ');
  }
  for (const blank of ['', '   ']) {
    const invalid = richModel();
    invalid.classes[0].connectionQuestionPrompts[0].text = blank;
    assert.deepEqual(await verifier.decode(JSON.stringify(invalid)), { kind: 'rejected', reason: 'malformed' });
  }
  const open = richModel();
  Object.assign(open.classes[0].backgroundQuestionPrompts[0], { kind: 'background' });
  assert.deepEqual(await verifier.decode(JSON.stringify(open)), { kind: 'rejected', reason: 'malformed' });
});

for (const invalidInput of [undefined, 'unknown', 'experience']) {
  test('strict decode rejects selected-target action with ' + (invalidInput ?? 'missing input'), async () => {
    const verifier = createCompilerCandidateVerifier({ digest, release: authority() });
    const model = structuredClone(candidate);
    const action = {
      id: 'a', activationLabel: 'Activate', sourceText: 'Choose a trait.', selectionCount: 1,
      effectExpiration: { kind: 'manual' },
      options: [{
        id: 'o', label: 'Choose', sourceText: 'A trait.',
        targetInput: { kind: 'singleton_scalar', label: 'Trait', category: 'trait', required: true },
        enhancements: [{ id: 'e', effects: [{ type: 'modifier', target: { kind: 'selected_target' }, operation: 'add', amount: { kind: 'fixed', value: 1 } }] }],
      }],
    };
    model.items.push({ id: 'i', name: 'Item', text: 'Item text', itemType: 'loot', runtimeActions: [action] });
    assert.equal((await verifier.decode(JSON.stringify(model))).kind, 'verified');
    if (invalidInput === undefined) delete (action.options[0] as Partial<typeof action.options[number]>).targetInput;
    else action.options[0].targetInput.category = invalidInput;
    assert.deepEqual(await verifier.decode(JSON.stringify(model)), { kind: 'rejected', reason: 'malformed' });
  });
}

test('strict external reference decoding preserves older records and verifies new stance text', () => {
  const sourceLink = {
    sourceKind: 'subclassFoundation', sourceId: 'artist', externalSectionId: 'stances',
    referenceText: 'Take the Stances sheet',
  };
  const tierRows = ['One', 'Two', 'Three', 'Four'].map((suffix, index) => ({
    heading: 'TIER ' + (index + 1),
    stances: ['Quick', 'Slow', 'Hard', 'Soft'].map(prefix => ({
      id: 'stances:' + prefix.toLowerCase() + '-' + suffix.toLowerCase(), name: prefix + ' ' + suffix,
      tier: index + 1, text: 'Exact text for ' + prefix + '.',
    })),
  }));
  const text = ['STANCE FEATURES', ...tierRows.flatMap(tier => [
    tier.heading, ...tier.stances.flatMap(stance => [stance.name + ':', stance.text]),
  ])].join('\n');
  const reference = { id: 'stances', name: 'Stances', kind: 'rulesReference', sourceLink, text };
  const stances = tierRows.flatMap(tier => tier.stances);
  assert.deepEqual(modelExternal(reference), reference);
  assert.deepEqual(modelExternal({ ...reference, stances }), { ...reference, stances });
  assert.throws(() => modelExternal({
    ...reference, stances: [{ ...stances[0], text: 'Different text.' }, ...stances.slice(1)],
  }), /agree with their linked rules reference/);
});

test('Favor capability decoding rejects a foreign rule and supports older omitted metadata', () => {
  const feature = { id: 'favor', name: 'Favor', classId: 'warlock', text: 'Flavored feature.' };
  assert.deepEqual(modelClassFeature(feature), feature);
  assert.throws(() => modelClassFeature({ ...feature, playResource: 'favor' }), /authored rule/iu);
  assert.throws(() => modelClassFeature({ ...feature, playResource: 'focus' }), /authored rule/iu);
});
