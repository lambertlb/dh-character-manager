import {
  assert,
  readClassViewCatalog,
  readRuntimePack,
  test,
} from '../../support/testSupport.ts';
import {
  createEquipmentModeContextKey,
  getEquipmentModeOptions,
  readCardsPackReadModel,
  readClassPackReadModel,
  readCustomContentPackReadModel,
  readEquipmentPackReadModel,
  readEquipmentViewCatalog,
  readEnhancementProvenancePackReadModel,
  readExperiencesPackReadModel,
  readHeritagePackReadModel,
  readLevelingPackReadModel,
  readEffectsPackReadModel,
  readClassFeatureProfileSetupPackReadModel,
  readStartingItemsPackReadModel,
  readTraitsPackReadModel,
  resolveEquipmentMode,
  resolveEquipmentModeForContextChange,
  shouldShowStartingItemsMode,
} from '../../../src/app/packReadModels.ts';

test('enhancement provenance resolves exact source-qualified option features and generic pack owners', () => {
  const pack = {
    externalRulesSections: [{
      id: 'forms', options: [{
        id: 'forms:powerful', name: 'Powerful Beast', features: [{
          id: 'thick-hide', name: 'Thick Hide', enhancements: [{ id: 'thick-hide-thresholds', name: 'Thick Hide' }],
        }],
      }, {
        id: 'forms:winged', name: 'Winged Beast', features: [{
          id: 'thick-hide', name: 'Other Thick Hide', enhancements: [{ id: 'other-thresholds', name: 'Other' }],
        }],
      }],
    }],
    items: [{ id: 'major-potion', name: 'Major Agility Potion', enhancements: [{ id: 'major-agility', name: 'Major Agility' }] }],
  } as Record<string, unknown>;
  assert.deepEqual(readEnhancementProvenancePackReadModel(pack, {
    id: 'mode:1', sourceKind: 'runtime-mode', sourceId: 'alternateForm', profileId: 'primary',
    target: 'combat.major_damage_threshold', operation: 'add', amount: { kind: 'fixed', value: 2 },
    duration: 'until_removed', optionId: 'forms:powerful', featureId: 'thick-hide', templateId: 'thick-hide-thresholds',
  }), { name: 'Thick Hide', source: 'Powerful Beast — Thick Hide' });
  assert.deepEqual(readEnhancementProvenancePackReadModel(pack, {
    id: 'item:1', sourceKind: 'equipment:item', sourceId: 'major-potion', profileId: 'primary',
    target: 'trait.agility', operation: 'add', amount: { kind: 'fixed', value: 1 },
    duration: 'until_short_rest', equipmentId: 'major-potion', templateId: 'major-agility',
  }), { name: 'Major Agility', source: 'Major Agility Potion' });
});

test('class prompt read model skips malformed pack prompt records without leaking raw shapes', () => {
  const pack = {
    classes: [{
      id: 'bard',
      name: 'Bard',
      backgroundQuestionPrompts: [
        { id: 'valid-background', text: 'What do you keep hidden?' },
        { id: 'missing-text' },
        { text: 'Missing id' },
        { id: 'wrong-text', text: 12 },
      ],
      connectionQuestionPrompts: [
        { id: 'valid-connection', text: 'Why do you trust me?' },
        'not a prompt record',
        { id: 'second-valid-connection', text: 'Why did you stay?' },
      ],
    }],
  };

  const parsedCatalog = readClassViewCatalog(pack);
  const parsedBard = parsedCatalog.classes.find((entry) => entry.id === 'bard');

  assert.ok(parsedBard);
  assert.deepEqual(parsedBard.backgroundQuestionPrompts, [
    { id: 'valid-background', text: 'What do you keep hidden?' },
  ]);
  assert.deepEqual(parsedBard.connectionQuestionPrompts, [
    { id: 'valid-connection', text: 'Why do you trust me?' },
    { id: 'second-valid-connection', text: 'Why did you stay?' },
  ]);
});

test('starting-item and equipment-mode models cover unavailable, pending, changed, and completed contexts', () => {
  const pack = readRuntimePack();
  assert.equal(readStartingItemsPackReadModel(null, 'bard').isAvailable, false);
  assert.equal(readStartingItemsPackReadModel(pack, undefined).isAvailable, false);
  const pending = readStartingItemsPackReadModel(pack, 'bard');
  assert.equal(pending.isAvailable, true);
  assert.equal(pending.canAdd, true);
  assert.equal(shouldShowStartingItemsMode(pack, 'bard'), true);
  assert.equal(resolveEquipmentMode('startingItems', null, 'bard'), 'weapons');
  assert.deepEqual(getEquipmentModeOptions(pack, 'bard').map((entry) => entry.value), [
    'startingItems', 'weapons', 'armor', 'items',
  ]);

  const completed = {
    availableWeaponIds: [], availableArmorIds: [], availableItems: [],
    equipped: { activeNonSlotWeaponIds: [] },
    startingItemSets: [{ setKey: 'primaryClass:bard:startingItems', classId: 'bard', addedAt: 'now' }],
  } as never;
  assert.equal(readStartingItemsPackReadModel(pack, 'bard', {}, completed).alreadyAdded, true);
  assert.equal(shouldShowStartingItemsMode(pack, 'bard', {}, completed), false);
  assert.deepEqual(getEquipmentModeOptions(pack, 'bard', {}, completed).map((entry) => entry.value), [
    'weapons', 'armor', 'items',
  ]);

  const state = {
    source: { kind: 'new', label: 'Vesper' },
    document: { metadata: { createdAt: 'today', packId: 'core', name: 'Vesper' } },
  } as never;
  const previousKey = createEquipmentModeContextKey(null, undefined);
  const nextKey = createEquipmentModeContextKey(state, 'bard');
  assert.notEqual(previousKey, nextKey);
  assert.equal(resolveEquipmentModeForContextChange('items', previousKey, nextKey, pack, 'bard'), 'startingItems');
  assert.equal(resolveEquipmentModeForContextChange('armor', nextKey, nextKey, pack, 'bard'), 'armor');
});

test('pack read models safely reject malformed top-level and nested values', () => {
  assert.deepEqual(readClassViewCatalog(null), { classes: [] });
  assert.equal(readHeritagePackReadModel(null).ancestries.length, 0);
  assert.equal(readLevelingPackReadModel({ advancement: { tiers: ['bad', { tier: 2 }] } }).tiers.length, 0);
  assert.equal(readEquipmentViewCatalog(null).byId.size, 0);
  assert.deepEqual(readEffectsPackReadModel({ conditions: ['bad', { id: 'x' }] }), { conditions: [] });
  assert.equal(readTraitsPackReadModel({ traits: ['bad'] }).traits.length, 6);
});

test('pack read models normalize partial records and fallback labels without leaking malformed entries', () => {
  const partial = {
    classFeatures: [null, {
      id: 'feature', name: 'Feature', text: 'Text',
      buildChoices: [null, { id: 'missing-label' }, {
        id: 'single', label: 'Pick', kind: 'single_select', options: null,
      }, {
        id: 'number', label: 'Count', kind: 'number', min: 'bad', max: Number.NaN, step: 0,
      }],
    }],
    subclassCards: [null, { id: 'foundation', name: 'Foundation', text: 'Base' }],
    subclasses: [null, { id: 'bad' }, {
      id: 'sub', classId: 'class', name: 'Subclass', foundationCardId: 'missing-card',
      upgradeCardIds: ['missing-upgrade'],
    }],
    classes: [null, { id: 'missing-name' }, {
      id: 'class', name: 'Class', subclassIds: ['sub', 'missing-subclass'],
      classFeatureIds: ['feature', 'missing-feature'],
      startingInventory: {
        take: [null, { kind: 'gold', handfuls: 0 }, { kind: 'gold', handfuls: 2 }, { quantity: 2 }, { itemId: 'unknown-item', quantity: 2 }],
        choices: [null, { options: [] }, { options: [{ itemId: 'unknown-item' }] }],
      },
    }],
    ancestries: [null, { id: 'bad' }, { id: 'elf', name: 'Elf', features: [null, { id: 'bad' }] }],
    communities: [null, { id: 'bad' }, { id: 'wild', name: 'Wild', feature: null }],
    traits: [null, { id: 'bad' }, { id: 'agility', name: 'Agility' }],
    advancement: { tiers: [null, { tier: 2 }, {
      tier: 2, levelRange: [2, 4], choice: { caption: 'Choose', chooseCount: 1, options: [null, { id: 'x' }, { id: 'old', kind: 'level-update-and-domain-card', text: 'skip' }, { id: 'multi', kind: 'multiclass', text: 'skip' }] },
    }] },
    weapons: null,
    armor: [null, { id: 'bad' }],
    items: [{ id: 'item', name: 'Item', features: [null, { name: 'Named' }, { text: 'Text' }] }],
    conditions: [null, { id: 'one', name: 'One' }],
  } as unknown as Record<string, unknown>;

  const classes = readClassViewCatalog(partial).classes;
  assert.equal(classes.length, 1);
  assert.equal(classes[0]?.subclasses.length, 2);
  assert.match(classes[0]?.startingInventory.take.join(' ') ?? '', /Handfuls of Gold/);
  assert.match(classes[0]?.startingInventory.take.join(' ') ?? '', /Unknown Item x2/);
  assert.equal(readHeritagePackReadModel(partial).ancestries.length, 1);
  assert.equal(readTraitsPackReadModel(partial).traits.length, 1);
  assert.equal(readLevelingPackReadModel(partial).tiers.length, 1);
  assert.equal(readEquipmentViewCatalog(partial, 'missing').items.length, 1);
  assert.equal(readEffectsPackReadModel(partial).conditions[0]?.text, '');

  const absentStarting = readStartingItemsPackReadModel(partial, 'class');
  assert.equal(absentStarting.hasEntries, true);
  assert.equal(absentStarting.canAdd, false);
  assert.match(absentStarting.message, /Resolve each required choice/);
  assert.equal(readEquipmentViewCatalog({ classes: 'bad' }, 'class').suggested.length, 0);
});

test('class pack read model exposes typed generic runtime actions and fails closed for malformed actions', () => {
  const pack = {
    classFeatures: [{
      id: 'feature',
      name: 'Feature',
      text: 'Feature text.',
      runtimeActions: [{
        id: 'valid-action',
        activationLabel: 'Activate Feature',
        sourceText: 'Gain Evasion until your next rest.',
        effectExpiration: { kind: 'next_rest' },
        selectionCount: 1,
        options: [{
          id: 'evasion',
          label: 'Gain Evasion.',
          sourceText: 'Gain Evasion.',
          enhancements: [{
            id: 'evasion-bonus',
            effects: [{
              type: 'modifier',
              target: 'combat.evasion',
              operation: 'add',
              amount: { kind: 'fixed', value: 2 },
            }],
          }],
        }],
      }, {
        id: 'malformed-action',
        activationLabel: 'Malformed',
        effectExpiration: { kind: 'unknown' },
        options: [],
      }],
    }],
    classes: [{ id: 'class', name: 'Class', classFeatureIds: ['feature'], subclassIds: [] }],
    subclasses: [],
    cards: [],
  };

  const feature = readClassViewCatalog(pack).classes[0].features[0];
  assert.deepEqual(feature.runtimeActions.map((action) => action.id), ['valid-action']);
  assert.equal(feature.runtimeActions[0].options[0].enhancements[0].effects[0].target, 'combat.evasion');
});

test('class pack read model accepts the closed next-rest runtime-action recharge', () => {
  const pack = {
    classFeatures: [{
      id: 'feature',
      name: 'Feature',
      text: 'Feature text.',
      runtimeActions: [{
        id: 'next-rest-action',
        activationLabel: 'Activate Feature',
        sourceText: 'Once per rest, enter a sustained state.',
        usageLimit: { count: 1 },
        recharge: { kind: 'next_rest' },
        effectExpiration: { kind: 'manual' },
        selectionCount: 1,
        options: [{
          id: 'state',
          label: 'Sustained state',
          sourceText: 'Enter a sustained state.',
          enhancements: [],
        }],
      }],
    }],
    classes: [{ id: 'class', name: 'Class', classFeatureIds: ['feature'], subclassIds: [] }],
    subclasses: [],
    cards: [],
  };

  const action = readClassViewCatalog(pack).classes[0].features[0].runtimeActions[0];

  assert.equal(action.recharge?.kind, 'next_rest');
});

test('class pack read model accepts only the closed runtime-action expiration lifecycle', () => {
  const action = (id: string, expiration: string) => ({
    id,
    activationLabel: `Activate ${id}`,
    sourceText: `${id} source.`,
    effectExpiration: { kind: expiration },
    selectionCount: 1,
    options: [{ id: 'state', label: 'State', sourceText: 'State.', enhancements: [] }],
  });
  const pack = {
    classFeatures: [{
      id: 'feature',
      name: 'Feature',
      text: 'Feature text.',
      runtimeActions: [
        action('manual', 'manual'),
        action('scene', 'scene'),
        action('next-rest', 'next_rest'),
        action('next-long-rest', 'next_long_rest'),
        action('obsolete-short-rest', 'short_rest'),
        action('obsolete-long-rest', 'long_rest'),
        action('unknown', 'session'),
      ],
    }],
    classes: [{ id: 'class', name: 'Class', classFeatureIds: ['feature'], subclassIds: [] }],
    subclasses: [],
    cards: [],
  };

  const actions = readClassViewCatalog(pack).classes[0].features[0].runtimeActions;

  assert.deepEqual(
    actions.map(({ id, effectExpiration }) => [id, effectExpiration.kind]),
    [
      ['manual', 'manual'],
      ['scene', 'scene'],
      ['next-rest', 'next_rest'],
      ['next-long-rest', 'next_long_rest'],
    ],
  );
});

test('heritage boundary exposes Transformation prose and prompts without mechanical fields', () => {
  const catalog = readHeritagePackReadModel({ transformations: [{ id: 'ghost', name: 'Ghost', text: 'Unfinished life.',
    features: [{ id: 'ghost-body', name: 'Body', text: 'Pass through.', enhancements: [{}], runtimeActions: [{}] }],
    questions: [{ id: 'ghost-question', prompt: 'What remains?' }] }] });
  assert.deepEqual(catalog.transformations, [{ id: 'ghost', name: 'Ghost', text: 'Unfinished life.',
    features: [{ id: 'ghost-body', name: 'Body', text: 'Pass through.' }], questions: [{ id: 'ghost-question', text: 'What remains?' }] }]);
  assert.deepEqual(readHeritagePackReadModel(null).transformations, []);
});


test('class base routing retains finite registered class-category data only', () => {
  const catalog = readClassPackReadModel({ classes: [{ id: 'sentinel', name: 'Sentinel',
    baseValues: { 'class.combo_die_size': 4, 'combat.evasion': 99, 'invented.scalar': 8 },
  }] });
  assert.deepEqual(catalog.classes[0].baseValues, { 'class.combo_die_size': 4 });
  assert.equal(readClassPackReadModel({ classes: [{ id: 'ordinary', name: 'Ordinary' }] })
    .classes[0].baseValues, undefined);
  assert.deepEqual(readClassPackReadModel({ classes: [{ id: 'bad', name: 'Bad',
    baseValues: { 'class.combo_die_size': NaN },
  }] }).classes[0].baseValues, {});
});

test('class feature pack boundary exposes only canonical equipment grants', () => {
  const grant = { id: 'grant', kind: 'weapon', equipmentId: 'weapon', condition: { kind: 'no_active_weapons' }, effectiveSlot: 'primary' };
  const catalog = readClassPackReadModel({ classes: [{ id: 'sentinel', name: 'Sentinel', classFeatureIds: ['feature'] }],
    classFeatures: [{ id: 'feature', name: 'Feature', text: 'Source', equipmentGrants: [grant, null,
      { ...grant, condition: { kind: 'invented' } }, { ...grant, effectiveSlot: 'secondary' }] }] });
  assert.deepEqual(catalog.classes[0].features[0].equipmentGrants, [grant]);
});

test('equipment catalog translation retains canonical compound damage and attack kinds', () => {
  const weapon = { id: 'compound', name: 'Compound', slot: 'primary', attackTrait: { kind: 'any' },
    damage: { terms: [{ die: 'd8', dicePerProficiency: 1 }, { die: 'd6', dicePerProficiency: 2 }], modifier: 1, type: 'physical' } };
  const catalog = readEquipmentViewCatalog({ weapons: [weapon] });
  assert.deepEqual(catalog.primaryWeapons[0].attackTrait, weapon.attackTrait);
  assert.deepEqual(catalog.primaryWeapons[0].damage, weapon.damage);
  assert.equal(catalog.primaryWeapons[0].tableMeta.damageAmount, 'd8+2d6+1');
  assert.equal(catalog.primaryWeapons[0].tableMeta.trait, 'Any');
});

test('class-local advancement retains existing choice/catalog contracts and rejects malformed rows', () => {
  const choice = { input: { kind: 'choice', label: 'Increase', required: true }, options: [{ id: 'step', label: 'Step',
    resolution: { kind: 'scalar_step', target: 'class.combo_die_size', catalogId: 'size', direction: 1 } }] };
  const option = { id: 'sentinel-tier-2', tier: 2, name: 'Increase', text: 'Source row', maxSelections: 1, choice };
  const catalog = { id: 'size', values: [{ value: 4, label: 'd4' }, { value: 6, label: 'd6' }] };
  const result = readClassPackReadModel({ classes: [{ id: 'sentinel', name: 'Sentinel', valueCatalogs: [catalog],
    advancementOptions: [option, { ...option, tier: 9 }, { ...option, maxSelections: 2 }, { ...option, choice: {} }] }] });
  assert.deepEqual(result.classes[0].valueCatalogs, [catalog]);
  assert.deepEqual(result.classes[0].advancementOptions, [option]);
});
function c8Action(){return {id:'raw',activationLabel:' Activate ',sourceText:' Source ',effectExpiration:{kind:'manual'},selectionCount:1,options:[{id:'option',label:' Option ',sourceText:' Rule ',enhancements:[{id:'lookup',effects:[{type:'modifier',target:'trait.presence',operation:'set',amount:{kind:'scalar_lookup',target:'combat.spellcast'}}]}]}]};}
test('C8A action adapter preserves tolerance at each level without losing invalid nested mechanics',async()=>{const {readFeatureActions}=await import('../../../src/app/packReadModels.ts');const valid:any=c8Action();for(const target of [valid,valid.effectExpiration,valid.options[0],valid.options[0].enhancements[0],valid.options[0].enhancements[0].effects[0],valid.options[0].enhancements[0].effects[0].amount])target.ignored=true;const out=readFeatureActions([{},valid]);assert.equal(out.length,1);assert.equal(out[0].activationLabel,'Activate');assert.deepEqual(out[0].options[0].outcomes,[]);assert.equal(out[0].options[0].enhancements[0].effects[0].amount.kind,'scalar_lookup');for(const edit of [(x:any)=>x.options.push({}),(x:any)=>x.options[0].enhancements[0].effects.push({type:'modifier'}),(x:any)=>x.options[0].outcomes=[{kind:'invalid'}]]){const bad=c8Action();edit(bad);assert.deepEqual(readFeatureActions([bad,c8Action()]).map(x=>x.id),['raw']);}for(const usage of [{usageLimit:{count:0},recharge:{}},{usageLimit:'bad',recharge:null}]){const action=readFeatureActions([{...c8Action(),...usage}])[0];assert.ok(action);assert.equal(action.usageLimit,undefined);}assert.deepEqual(readFeatureActions(null),[]);});
test('C8A strict raw action codec preserves absent outcomes and rejects unknown nested fields',async()=>{const {readPackFeatureActionRecord}=await import('../../../src/app/enhancements/featureActionCodec.ts');const raw=c8Action();const decoded=readPackFeatureActionRecord(raw);assert.equal(Object.hasOwn(decoded.options[0],'outcomes'),false);assert.equal(decoded.options[0].enhancements[0].effects[0].operation,'set');assert.equal(decoded.activationLabel,'Activate');for(const edit of [(x:any)=>x.extra=true,(x:any)=>x.options[0].extra=true,(x:any)=>x.options[0].enhancements[0].effects[0].extra=true,(x:any)=>x.options[0].outcomes=[{kind:'adjust_primary_resource',resource:'hope',operation:'add',amount:0}]]){const bad=c8Action();edit(bad);assert.throws(()=>readPackFeatureActionRecord(bad));}});
test('C8A action amount preserves existing positive-integer counts beyond safe-integer range',async()=>{const {readFeatureActions}=await import('../../../src/app/packReadModels.ts');const raw:any=c8Action();raw.options[0].enhancements[0].effects[0].amount={kind:'dice',count:Number.MAX_SAFE_INTEGER+1,dieSize:6};assert.equal(readFeatureActions([raw])[0].options[0].enhancements[0].effects[0].amount.count,Number.MAX_SAFE_INTEGER+1);});
test('C8A app adapter preserves exact selected-target keys and untrimmed operation/resource tokens',async()=>{const {readFeatureActions}=await import('../../../src/app/packReadModels.ts');for(const edit of [(x:any)=>x.options[0].enhancements[0].effects[0].target={kind:'selected_target',extra:true},(x:any)=>x.options[0].enhancements[0].effects[0].operation=' add ',(x:any)=>x.options[0].outcomes=[{kind:'adjust_primary_resource',resource:' hope ',operation:'add',amount:1}],(x:any)=>x.options[0].outcomes=[{kind:'adjust_profile_counter',stateField:'markedStress',operation:' subtract ',amount:1}]]){const raw=c8Action();edit(raw);assert.deepEqual(readFeatureActions([raw]),[]);}const raw:any=c8Action();raw.options[0].outcomes=[{kind:'adjust_primary_resource',resource:'hope',operation:'add',amount:1,ignored:true,stateField:'ignored'}];assert.equal(readFeatureActions([raw])[0].options[0].outcomes.length,1);});
test('C8A app amount projection ignores other-variant keys while strict raw codec rejects them',async()=>{const {readFeatureActions}=await import('../../../src/app/packReadModels.ts');const {readPackFeatureActionRecord}=await import('../../../src/app/enhancements/featureActionCodec.ts');for(const amount of [{kind:'fixed',value:2,count:3},{kind:'dice',count:1,dieSize:6,value:3},{kind:'scalar_lookup',target:'combat.spellcast',value:3}]){const raw:any=c8Action();raw.options[0].enhancements[0].effects[0].amount=amount;assert.equal(readFeatureActions([raw]).length,1);assert.throws(()=>readPackFeatureActionRecord(raw));}});

test('C8E action-only Spellcast context accepts only the adopted static set form', async () => {
  const { readPackFeatureActionRecord } = await import('../../../src/app/enhancements/featureActionCodec.ts');
  const { readFeatureActions } = await import('../../../src/app/packReadModels.ts');
  const raw: any = c8Action();
  raw.options[0].enhancements[0].effects[0].amount = { kind: 'spellcast_trait' };
  const decoded = readPackFeatureActionRecord(raw);
  assert.deepEqual(decoded.options[0].enhancements[0].effects[0].amount, { kind: 'spellcast_trait' });
  assert.equal(readFeatureActions([raw]).length, 1);
  const mutations = [
    (x: any) => x.options.push(structuredClone(x.options[0])),
    (x: any) => x.options[0].targetInput = { kind: 'singleton_scalar', label: 'Target', category: 'trait', required: true },
    (x: any) => x.options[0].enhancements.push(structuredClone(x.options[0].enhancements[0])),
    (x: any) => x.options[0].enhancements[0].effects[0].operation = 'add',
    (x: any) => x.options[0].enhancements[0].effects[0].target = { kind: 'selected_target' },
    (x: any) => x.options[0].enhancements[0].effects.push(structuredClone(x.options[0].enhancements[0].effects[0])),
    (x: any) => x.options[0].outcomes = [{ kind: 'adjust_primary_resource', resource: 'hope', operation: 'subtract', amount: 1 }],
    (x: any) => x.options[0].enhancements[0].effects[0].amount.extra = true,
  ];
  for (const mutate of mutations) {
    const invalid = structuredClone(raw);
    mutate(invalid);
    assert.throws(() => readPackFeatureActionRecord(invalid));
    if (!invalid.options[0].enhancements[0].effects[0].amount.extra) {
      assert.deepEqual(readFeatureActions([invalid]), []);
    }
  }
  raw.options[0].outcomes = [];
  assert.ok(readPackFeatureActionRecord(raw));
});

test('C8E contextual amount never enters the general feature or inspected scalar amount grammar', async () => {
  const { readFeatureEnhancementAmount, readEnhancementTemplateAmount } =
    await import('../../../src/app/enhancements/enhancementTemplateCodec.ts');
  assert.throws(() => readFeatureEnhancementAmount({ kind: 'spellcast_trait' }));
  assert.throws(() => readEnhancementTemplateAmount({ kind: 'spellcast_trait' }));
});

test('C9 optional manual inventory guidance survives both owner projections without creating grants', async () => {
  const { readStartingItemsPackReadModel } = await import('../../../src/app/packReadModels.ts');
  const pack = { classes: [{ id: 'bard', name: 'Bard', startingInventory: { take: [], choices: [] } }] };
  const beforeClass = readClassPackReadModel(pack).classes[0].startingInventory;
  const beforeItems = readStartingItemsPackReadModel(pack, 'bard');
  assert.equal(Object.hasOwn(beforeClass, 'guidance'), false);
  assert.equal(Object.hasOwn(beforeItems, 'guidance'), false);
  Object.assign(pack.classes[0].startingInventory, { guidance: ['If applicable, choose your spell carrier.'] });
  const summary = readClassPackReadModel(pack).classes[0].startingInventory;
  const items = readStartingItemsPackReadModel(pack, 'bard');
  assert.deepEqual(summary.guidance, ['If applicable, choose your spell carrier.']);
  assert.deepEqual(items.guidance, summary.guidance);
  const { guidance: ignoredSummary, ...oldSummary } = summary;
  const { guidance: ignoredItems, ...oldItems } = items;
  assert.deepEqual(oldSummary, beforeClass);
  assert.deepEqual(oldItems, beforeItems);
});

test('C9 manual guidance preserves exact valid strings and existing optional display tolerance', async () => {
  const { readStartingItemsPackReadModel } = await import('../../../src/app/packReadModels.ts');
  const pack = { classes: [{ id: 'class', name: 'Class', startingInventory: {
    take: [], choices: [], guidance: [' Exact source spacing. ', '', '   ', null, 1, 'Other guidance.'],
  } }] };
  const expected = [' Exact source spacing. ', 'Other guidance.'];
  assert.deepEqual(readClassPackReadModel(pack).classes[0].startingInventory.guidance, expected);
  assert.deepEqual(readStartingItemsPackReadModel(pack, 'class').guidance, expected);
  Object.assign(pack.classes[0].startingInventory, { guidance: 'invalid' });
  assert.equal(Object.hasOwn(readClassPackReadModel(pack).classes[0].startingInventory, 'guidance'), false);
});

test('strict action verbatim mode preserves source/display text while default app normalization is unchanged',async()=>{
  const {readPackFeatureActionRecord}=await import('../../../src/app/enhancements/featureActionCodec.ts');
  const raw=c8Action();raw.activationLabel=' Activate ';raw.sourceText=' Source\r\n ';
  raw.options[0].label=' Option ';raw.options[0].sourceText=' Option text ';
  assert.equal(readPackFeatureActionRecord(raw).activationLabel,'Activate');
  assert.deepEqual(readPackFeatureActionRecord(raw,'verbatim'),raw);
  const bad=structuredClone(raw);bad.options[0].enhancements[0].effects[0].extra=true;
  assert.throws(()=>readPackFeatureActionRecord(bad,'verbatim'));
  assert.equal(raw.sourceText,' Source\r\n ');
});

test('strict action codec requires an eligible singleton input for selected-target effects', async () => {
  const { readPackFeatureActionRecord } = await import('../../../src/app/enhancements/featureActionCodec.ts');
  const valid = c8Action();
  const option = valid.options[0];
  option.targetInput = { kind: 'singleton_scalar', label: 'Trait', category: 'trait', required: true };
  option.enhancements[0].effects[0].target = { kind: 'selected_target' };
  assert.deepEqual(readPackFeatureActionRecord(valid, 'verbatim'), valid);
  for (const category of [undefined, 'unknown', 'experience']) {
    const invalid = structuredClone(valid);
    if (category === undefined) delete invalid.options[0].targetInput;
    else invalid.options[0].targetInput.category = category;
    assert.throws(() => readPackFeatureActionRecord(invalid, 'verbatim'), /selected target|singleton category/i);
    assert.ok(readPackFeatureActionRecord(invalid));
  }
});

test('strict action codec validates independent usage, expiry, selection and target input fields', async () => {
  const { readPackFeatureActionRecord } = await import('../../../src/app/enhancements/featureActionCodec.ts');
  const action = {
    ...c8Action(), usageLimit: { count: 1 }, recharge: { kind: 'next_rest' },
    options: [{
      ...c8Action().options[0],
      targetInput: { kind: 'singleton_scalar', label: 'Trait', category: 'trait', required: true },
    }],
  };
  for (const kind of ['manual', 'scene', 'next_rest', 'next_long_rest']) {
    const valid = { ...action, effectExpiration: { kind } };
    assert.deepEqual(readPackFeatureActionRecord(valid, 'verbatim'), valid);
  }
  for (const invalid of [
    { ...action, usageLimit: undefined },
    { ...action, recharge: undefined },
    { ...action, effectExpiration: undefined },
    { ...action, usageLimit: { count: 0 } },
    { ...action, recharge: { kind: 'session' } },
    { ...action, effectExpiration: { kind: 'short_rest' } },
    { ...action, effectExpiration: { kind: 'long_rest' } },
    { ...action, selectionCount: 0 },
    { ...action, selectionCount: 2 },
    { ...action, appPolicy: {} },
    { ...action, options: [{ ...action.options[0], sourceText: undefined }] },
    { ...action, options: [{ ...action.options[0], displayHint: 'selected' }] },
    { ...action, options: [{ ...action.options[0], targetInput: { ...action.options[0].targetInput, required: false } }] },
    { ...action, options: [{ ...action.options[0], targetInput: { ...action.options[0].targetInput, uiControl: 'dropdown' } }] },
  ]) assert.throws(() => readPackFeatureActionRecord(invalid, 'verbatim'));
  const displayOnly = { ...action, options: [{ ...action.options[0], enhancements: [] }] };
  assert.deepEqual(readPackFeatureActionRecord(displayOnly, 'verbatim'), displayOnly);
});

test('linked stance training adds exactly two required foundation selectors with Tier 1 choices', () => {
  const stances = [
    { id: 'stance:low', name: 'Low', tier: 1, text: 'Stay low.' },
    { id: 'stance:high', name: 'High', tier: 2, text: 'Stay high.' },
  ];
  const result = readClassPackReadModel({
    classes: [{ id: 'brawler', name: 'Brawler', subclassIds: ['artist'] }],
    subclasses: [{ id: 'artist', name: 'Artist', classId: 'brawler', foundationCardId: 'foundation' }],
    externalRulesSections: [{ id: 'stance', kind: 'rulesReference',
      sourceLink: { sourceKind: 'subclassFoundation', sourceId: 'artist' }, stances }],
  });
  const subclass = result.classes[0]!.subclasses[0]!;
  assert.deepEqual(subclass.stanceCatalog, { moduleId: 'stance', stances });
  const picks = subclass.features[0]!.buildChoices;
  assert.equal(picks.length, 2);
  assert.ok(picks.every(pick => pick.kind === 'single_select' && pick.required && pick.options.length === 1 && pick.options[0]?.value === 'stance:low'));
});

test('class resource capabilities pass only exact typed values without raw coercion', () => {
  const pack = { classes: [{ id: 'seraph', name: 'Seraph', classFeatureIds: ['prayer', 'array'] }], classFeatures: [
    { id: 'prayer', name: 'Any', text: 'Rule', classId: 'seraph', playResource: 'prayer-dice' },
    { id: 'array', name: 'Any', text: 'Rule', classId: 'seraph', playResource: ['favor'] },
  ] };
  const features = readClassPackReadModel(pack).classes[0]!.features;
  assert.equal(features.find(row => row.id === 'prayer')?.playResource, 'prayer-dice');
  assert.equal(features.find(row => row.id === 'array')?.playResource, undefined);
});

test('Slayer Dice capability belongs only to exact subclass-card metadata', () => {
  const pack = { classes: [{ id: 'warrior', name: 'Any', subclassIds: ['sub'] }],
    subclasses: [{ id: 'sub', name: 'Any', classId: 'warrior', foundationCardId: 'slayer', upgradeCardIds: ['domain-decoy'] }],
    cards: [
      { id: 'slayer', name: 'Any', text: 'Rule', cardType: 'subclass', subclassId: 'sub', playResource: 'slayer-dice' },
      { id: 'domain-decoy', name: 'Slayer', text: 'Rule', cardType: 'domain', playResource: 'slayer-dice' },
    ] };
  const features = readClassPackReadModel(pack).classes[0]!.subclasses[0]!.features;
  assert.equal(features[0]?.playResource, 'slayer-dice');
  assert.equal(features[1]?.playResource, undefined);
});

test('original action catalog projects target choices, resource outcomes, typed dice and contextual values', () => {
 const make=(id:string,option:unknown)=>({id,activationLabel:'Use original fixture',sourceText:'An invented fixture action.',selectionCount:1,effectExpiration:{kind:'next_rest'},usageLimit:{count:2},recharge:{kind:'short_rest'},options:[option]});
 const option=(id:string,amount:unknown,target:unknown='combat.damage',operation='add')=>({id,label:'Original option',sourceText:'An original fixture option.',enhancements:[{id:id+'-bonus',name:'Original bonus',sourceText:'An invented fixture reminder.',effects:[{type:'modifier',target,operation,amount}]}]});
 const actions=[
  make('selected',{...option('selection',{kind:'fixed',value:1},{kind:'selected_target'}),targetInput:{kind:'singleton_scalar',label:'Select a trait',category:'trait',required:true},outcomes:[{kind:'adjust_primary_resource',resource:'hope',operation:'add',amount:1},{kind:'adjust_profile_counter',stateField:'markedStress',operation:'subtract',amount:1}]}),
  make('dice',option('dice',{kind:'dice',count:2,dieSize:6})),
  make('context',option('context',{kind:'spellcast_trait'},'combat.damage','set')),
  {...make('manual-die',{id:'display',label:'Original display',sourceText:'An original die reminder.',enhancements:[]}),advancingDie:{target:'combat.damage',dieSizesByLevel:[{level:1,dieSize:4},{level:4,dieSize:8}]}},
 ];
 const catalog=readClassViewCatalog({classes:[{id:'fixture-class',name:'Fixture',classFeatureIds:['fixture-feature'],subclassIds:[]}],classFeatures:[{id:'fixture-feature',name:'Fixture feature',text:'An original catalog entry.',runtimeActions:actions}],subclasses:[],cards:[]});
 const projected=catalog.classes[0].features[0].runtimeActions;
 assert.deepEqual(projected.map(row=>row.id),['selected','dice','context','manual-die']);
 assert.equal(projected[0].usageLimit?.count,2);
 assert.equal(projected[0].options[0].targetInput?.category,'trait');
 assert.deepEqual(projected[0].options[0].outcomes,[{kind:'adjust_primary_resource',resource:'hope',operation:'add',amount:1},{kind:'adjust_profile_counter',stateField:'markedStress',operation:'subtract',amount:1}]);
 assert.deepEqual(projected[1].options[0].enhancements[0].effects[0].amount,{kind:'dice',count:2,dieSize:6});
 assert.deepEqual(projected[2].options[0].enhancements[0].effects[0].amount,{kind:'spellcast_trait'});
 assert.deepEqual(projected[3].advancingDie?.dieSizesByLevel,[{level:1,dieSize:4},{level:4,dieSize:8}]);
});

test('original fixture covers catalog facets and their empty-provider contracts', () => {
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
});

 test('no-pack trait help uses original fallback wording and imported help stays authoritative', () => {
 const fallback = readTraitsPackReadModel(null);
 assert.deepEqual(fallback.traits.map(trait => [trait.id, trait.description]), [
 ['agility', 'Speed, balance, and quick reactions.'], ['strength', 'Physical power and endurance.'],
 ['finesse', 'Precision, careful movement, and delicate work.'], ['instinct', 'Awareness, intuition, and reading your surroundings.'],
 ['presence', 'Personal influence and social expression.'], ['knowledge', 'Learning, memory, and reasoning.'],
 ]);
 assert.equal(readTraitsPackReadModel({traits:[{id:'agility',name:'Agility',description:'Imported description.'}]}).traits[0].description, 'Imported description.');
 });
