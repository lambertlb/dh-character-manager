import test from 'node:test';
import assert from 'node:assert/strict';

import { DerivedDataManager } from '../../../src/app/managers/DerivedDataManager.ts';
import { createCharacterScalarKeyFactory } from '../../../src/app/scalars/CharacterScalarKey.ts';
import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import type {
  AppEventBus,
  AppEventHandler,
  AppEvents,
  CharacterBaseScalarProfileSnapshot,
  CharacterBaseScalarProfilesSnapshot,
  CharacterChangedEvent,
  CharacterScalarKey,
  CharacterState,
  DerivedDataRequest,
  DerivedDataState,
  DerivedScalarValuesChangedEvent,
  EnhancementEntry,
  ICharacterBaseScalarSource,
  ICharacterStorageManager,
  IDerivedDataManager,
  IDerivedDataStorageManager,
  IEnhancementManager,
} from '../../../src/app/types.ts';

type DerivedDataCharacterStorage = Pick<
  ICharacterStorageManager,
  | 'getDerivedDataRequests'
  | 'getDerivedDataContributions'
  | 'replaceDerivedDataRequests'
  | 'replaceDerivedDataContributions'
  | 'replaceDerivedDataState'
>;

const PRIMARY = 'primary';
const SECONDARY = 'companion';
const ALTERNATE_ONE = 'alternate-one';
const ALTERNATE_TWO = 'alternate-two';
const STRENGTH = CharacterScalarDefinition.TRAIT_STRENGTH.key;
const AGILITY = CharacterScalarDefinition.TRAIT_AGILITY.key;
const EVASION = CharacterScalarDefinition.COMBAT_EVASION.key;
const PROFICIENCY = CharacterScalarDefinition.COMBAT_PROFICIENCY.key;
const RECORD_KEY = createCharacterScalarKeyFactory(
  () => '550e8400-e29b-41d4-a716-446655440000',
).createExperienceModifierKey();

function fixed(value: number): { readonly kind: 'fixed'; readonly value: number } {
  return { kind: 'fixed', value };
}

function contribution(overrides: Partial<EnhancementEntry> = {}): EnhancementEntry {
  return {
    id: 'contribution-1',
    sourceKind: 'test',
    sourceId: 'source-1',
    profileId: PRIMARY,
    target: STRENGTH,
    operation: 'add',
    amount: fixed(1),
    duration: 'permanent',
    ...overrides,
  };
}

function request(overrides: Partial<DerivedDataRequest> = {}): DerivedDataRequest {
  return {
    id: 'request-1',
    sourceKind: 'test',
    sourceId: 'source-1',
    profileId: PRIMARY,
    requestKind: 'modifier',
    status: 'pending',
    targetDomain: 'scalars',
    resolution: null,
    ...overrides,
  };
}

class FakeCharacterStorage implements DerivedDataCharacterStorage {
  requests: DerivedDataRequest[] = [];
  contributions: EnhancementEntry[] = [];
  replaceCount = 0;
  onReplace: (() => void) | null = null;

  getDerivedDataRequests(): DerivedDataRequest[] {
    return structuredClone(this.requests);
  }

  getDerivedDataContributions(): EnhancementEntry[] {
    return structuredClone(this.contributions);
  }

  replaceDerivedDataRequests(requests: DerivedDataRequest[]): CharacterState {
    return this.replaceDerivedDataState(requests, this.contributions);
  }

  replaceDerivedDataContributions(contributions: EnhancementEntry[]): CharacterState {
    return this.replaceDerivedDataState(this.requests, contributions);
  }

  replaceDerivedDataState(requests: DerivedDataRequest[], contributions: EnhancementEntry[]): CharacterState {
    this.replaceCount += 1;
    this.requests = structuredClone(requests);
    this.contributions = structuredClone(contributions);
    this.onReplace?.();
    return { document: { enhancements: { requests, contributions } } } as CharacterState;
  }
}

class FakeBaseScalarSource implements ICharacterBaseScalarSource {
  profiles: CharacterBaseScalarProfileSnapshot[];
  readCount = 0;
  onRead: (() => void) | null = null;

  constructor(profiles: CharacterBaseScalarProfileSnapshot[] = createBaseProfiles()) {
    this.profiles = profiles;
  }

  getBaseScalarProfilesSnapshot(): CharacterBaseScalarProfilesSnapshot {
    this.readCount += 1;
    this.onRead?.();
    const snapshot = {
      profiles: this.profiles.map((profile) => ({
        profileId: profile.profileId,
        profileKind: profile.profileKind,
        values: new Map(profile.values),
      })),
    };
    return snapshot;
  }
}

class FakeEventBus implements AppEventBus {
  readonly requestsEvents: DerivedDataState[] = [];
  readonly contributionsEvents: DerivedDataState[] = [];
  readonly valuesEvents: DerivedScalarValuesChangedEvent[] = [];
  readonly #handlers = new Map<keyof AppEvents, Set<AppEventHandler<AppEvents[keyof AppEvents]>>>();

  on<Key extends keyof AppEvents>(type: Key, handler: AppEventHandler<AppEvents[Key]>): void {
    const handlers = this.#handlers.get(type) ?? new Set();
    handlers.add(handler as AppEventHandler<AppEvents[keyof AppEvents]>);
    this.#handlers.set(type, handlers);
  }

  off<Key extends keyof AppEvents>(type: Key, handler: AppEventHandler<AppEvents[Key]>): void {
    this.#handlers.get(type)?.delete(handler as AppEventHandler<AppEvents[keyof AppEvents]>);
  }

  emitCharacter(event: CharacterChangedEvent): void {
    for (const handler of this.#handlers.get('character:changed') ?? []) {
      handler(event);
    }
  }

  publishPackChanged(): void {}
  publishCharacterChanged(): void {}
  publishLevelingSelectionChanged(): void {}
  publishDerivedDataRequestsChanged(event: DerivedDataState): void {
    this.requestsEvents.push(structuredClone(event));
  }
  publishDerivedDataContributionsChanged(event: DerivedDataState): void {
    this.contributionsEvents.push(structuredClone(event));
  }
  publishDerivedScalarValuesChanged(event: DerivedScalarValuesChangedEvent): void {
    this.valuesEvents.push({ ...event, changedKeys: [...event.changedKeys] });
  }
  publishRestCompleted(): void {}
  publishExperienceCreated(): void {}
}

function createBaseProfiles(): CharacterBaseScalarProfileSnapshot[] {
  return [
    {
      profileId: PRIMARY,
      profileKind: 'character',
      values: new Map<CharacterScalarKey, number>([
        [STRENGTH, 2],
        [AGILITY, 1],
        [EVASION, 8],
        [PROFICIENCY, 1],
        [RECORD_KEY, 2],
      ]),
    },
    {
      profileId: SECONDARY,
      profileKind: 'companion',
      values: new Map<CharacterScalarKey, number>([
        [STRENGTH, 4],
        [AGILITY, 3],
        [EVASION, 10],
        [PROFICIENCY, 1],
      ]),
    },
  ];
}

function createHarness(): {
  derived: IDerivedDataManager;
  enhancements: IEnhancementManager;
  storage: IDerivedDataStorageManager;
  character: FakeCharacterStorage;
  bases: FakeBaseScalarSource;
  events: FakeEventBus;
} {
  const character = new FakeCharacterStorage();
  const bases = new FakeBaseScalarSource();
  const events = new FakeEventBus();
  const instance = new DerivedDataManager({
    eventBus: events,
    characterManager: character,
    baseScalarSource: bases,
  });
  const derived: IDerivedDataManager = instance;
  const enhancements: IEnhancementManager = instance;
  const storage: IDerivedDataStorageManager = instance;
  return { derived, enhancements, storage, character, bases, events };
}

function characterEvent(character: FakeCharacterStorage): CharacterChangedEvent {
  return {
    document: { enhancements: {
      requests: structuredClone(character.requests),
      contributions: structuredClone(character.contributions),
    } },
    status: 'ready',
    source: { kind: 'new', label: 'test' },
    error: null,
    message: null,
  } as CharacterChangedEvent;
}

test('initial projection mirrors every owner-enumerated profile/key and exposes defensive generic reads', () => {
  const { derived, enhancements, character, bases, events } = createHarness();

  assert.deepEqual(derived.getSnapshots().map((snapshot) => snapshot.profileId), [PRIMARY, SECONDARY]);
  assert.deepEqual([...derived.getSnapshot(PRIMARY).values.keys()], [STRENGTH, AGILITY, EVASION, PROFICIENCY, RECORD_KEY]);
  assert.equal(derived.getDerivedScalarValue(STRENGTH), 2);
  assert.equal(derived.getDerivedScalarValue(STRENGTH, SECONDARY), 4);
  assert.deepEqual(derived.getScalarBreakdown(RECORD_KEY), {
    key: RECORD_KEY,
    profileId: PRIMARY,
    baseValue: 2,
    effectiveValue: 2,
    contributions: [],
  });

  const snapshot = derived.getSnapshot(PRIMARY);
  (snapshot.values as Map<CharacterScalarKey, number>).clear();
  assert.equal(derived.getSnapshot(PRIMARY).values.size, 5);
  assert.deepEqual(enhancements.getPendingRequests(), []);
  assert.equal(character.replaceCount, 0);
  assert.equal(bases.readCount, 1);
  assert.deepEqual(events.valuesEvents, []);
  assert.throws(() => derived.getDerivedScalarValue(STRENGTH, 'missing'), /profile/i);
  assert.throws(() => derived.getScalarBreakdown(createCharacterScalarKeyFactory(
    () => '550e8400-e29b-41d4-a716-446655440001',
  ).createExperienceModifierKey()), /scalar key/i);
});

test('fixed add, subtract, and one set derive generically with exact profile routing and provenance', () => {
  const { derived, storage, events } = createHarness();
  storage.replaceAllContributions([
    contribution({ id: 'add', amount: fixed(3) }),
    contribution({ id: 'subtract', operation: 'subtract', amount: fixed(1) }),
    contribution({ id: 'set', operation: 'set', amount: fixed(10) }),
    contribution({ id: 'secondary', profileId: SECONDARY, amount: fixed(5) }),
    contribution({ id: 'record', target: RECORD_KEY, amount: fixed(2) }),
  ]);

  assert.equal(derived.getDerivedScalarValue(STRENGTH), 12);
  assert.equal(derived.getDerivedScalarValue(STRENGTH, SECONDARY), 9);
  assert.equal(derived.getDerivedScalarValue(RECORD_KEY), 4);
  assert.deepEqual(
    derived.getScalarBreakdown(STRENGTH).contributions.map((entry) => [entry.contributionId, entry.operation, entry.amount.value]),
    [['add', 'add', 3], ['subtract', 'subtract', 1], ['set', 'set', 10]],
  );
  assert.deepEqual(events.valuesEvents, [{ revision: 1, changedKeys: [STRENGTH, RECORD_KEY] }]);
});

test('source-excluding scalar reads project the same primary base without one exact source batch', () => {
  const { derived, storage } = createHarness();
  storage.replaceAllContributions([
    contribution({ id: 'mode-add', sourceKind: 'runtime-mode', sourceId: 'alternateForm', amount: fixed(3) }),
    contribution({ id: 'other-add', sourceKind: 'feature', sourceId: 'durable', amount: fixed(2) }),
  ]);

  assert.equal(derived.getDerivedScalarValue(STRENGTH), 7);
  assert.deepEqual(
    derived.getScalarBreakdownExcludingSource(
      STRENGTH,
      { sourceKind: 'runtime-mode', sourceId: 'alternateForm' },
    ),
    {
      key: STRENGTH,
      profileId: PRIMARY,
      baseValue: 2,
      effectiveValue: 4,
      contributions: [{
        contributionId: 'other-add',
        sourceKind: 'feature',
        sourceId: 'durable',
        operation: 'add',
        amount: fixed(2),
      }],
    },
  );
});

test('maximum Hope and Armor Slot contributions normalize, persist, reload, expire, and remove through the generic ledger', () => {
  const maxHope = CharacterScalarDefinition.RESOURCE_MAX_HOPE.key;
  const maxArmorSlots = CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key;
  const character = new FakeCharacterStorage();
  const bases = new FakeBaseScalarSource([{
    profileId: PRIMARY,
    profileKind: 'character',
    values: new Map<CharacterScalarKey, number>([
      [maxHope, 6],
      [maxArmorSlots, 3],
    ]),
  }]);
  const create = () => new DerivedDataManager({
    eventBus: new FakeEventBus(),
    characterManager: character,
    baseScalarSource: bases,
  });
  const first = create();

  const templates = first.normalizeEnhancementTemplateRecords([{
    id: 'capacity-template',
    duration: { kind: 'until_short_rest' },
    effects: [
      { type: 'modifier', target: maxHope, operation: 'add', amount: fixed(1) },
      { type: 'modifier', target: maxArmorSlots, operation: 'subtract', amount: fixed(2) },
    ],
  }]);
  assert.deepEqual(templates?.[0].effects.map((effect) => effect.target), [maxHope, maxArmorSlots]);

  first.reconcileSourceContributions({
    sourceKind: 'feature',
    sourceId: 'capacity-feature',
    contributions: first.createContributionsFromEnhancementRecords(templates, {
      sourceKind: 'feature',
      sourceId: 'capacity-feature',
      profileId: PRIMARY,
    }).filter((entry): entry is PersistedEnhancementContribution => 'target' in entry),
  });
  assert.equal(first.getDerivedScalarValue(maxHope), 7);
  assert.equal(first.getDerivedScalarValue(maxArmorSlots), 1);
  assert.deepEqual(character.contributions.map((entry) => ({
    target: 'target' in entry ? entry.target : null,
    operation: 'operation' in entry ? entry.operation : null,
    amount: 'amount' in entry ? entry.amount : null,
    duration: entry.duration,
    sourceKind: entry.sourceKind,
    sourceId: entry.sourceId,
  })), [
    {
      target: maxHope,
      operation: 'add',
      amount: fixed(1),
      duration: 'until_short_rest',
      sourceKind: 'feature',
      sourceId: 'capacity-feature',
    },
    {
      target: maxArmorSlots,
      operation: 'subtract',
      amount: fixed(2),
      duration: 'until_short_rest',
      sourceKind: 'feature',
      sourceId: 'capacity-feature',
    },
  ]);

  const reloaded = create();
  assert.equal(reloaded.getDerivedScalarValue(maxHope), 7);
  assert.equal(reloaded.getDerivedScalarValue(maxArmorSlots), 1);
  reloaded.expireContributionsByDuration(['until_short_rest']);
  assert.equal(reloaded.getDerivedScalarValue(maxHope), 6);
  assert.equal(reloaded.getDerivedScalarValue(maxArmorSlots), 3);
  assert.deepEqual(character.contributions, []);

  reloaded.addContribution(contribution({
    id: 'removable-capacity',
    sourceKind: 'feature',
    sourceId: 'removable-capacity',
    target: maxHope,
    duration: 'until_removed',
  }));
  reloaded.removeContributionsBySource('feature', 'removable-capacity');
  assert.equal(reloaded.getDerivedScalarValue(maxHope), 6);
});

test('validation rejects missing profiles, unavailable keys, non-finite amounts, duplicate ids, and simultaneous sets', () => {
  const { storage, character, events } = createHarness();
  const invalidEntries: EnhancementEntry[][] = [
    [contribution({ profileId: 'missing' })],
    [contribution({ target: createCharacterScalarKeyFactory(
      () => '550e8400-e29b-41d4-a716-446655440002',
    ).createExperienceModifierKey() })],
    [contribution({ amount: fixed(Number.NaN) })],
    [contribution({ id: 'duplicate' }), contribution({ id: 'duplicate', target: AGILITY })],
    [contribution({ id: 'set-1', operation: 'set' }), contribution({ id: 'set-2', operation: 'set' })],
    [{ ...contribution(), managerSpecific: true } as EnhancementEntry],
    [{ ...contribution(), amount: { kind: 'fixed', value: 1, legacyValue: 1 } } as EnhancementEntry],
  ];

  for (const entries of invalidEntries) {
    assert.throws(() => storage.replaceAllContributions(entries));
  }
  assert.equal(character.replaceCount, 0);
  assert.deepEqual(events.contributionsEvents, []);
  assert.deepEqual(events.valuesEvents, []);
});

test('request commands are defensive, source-scoped, persisted once, and silent on no-op', () => {
  const { enhancements, character, events } = createHarness();
  const first = request();
  enhancements.addRequest(first);
  first.status = 'mutated';
  assert.equal(enhancements.getPendingRequests()[0].status, 'pending');
  assert.equal(character.replaceCount, 1);
  assert.equal(events.requestsEvents.length, 1);

  enhancements.addRequest(request());
  enhancements.removeRequest('missing');
  assert.equal(character.replaceCount, 1);
  assert.equal(events.requestsEvents.length, 1);

  enhancements.reconcileSourceRequests({
    sourceKind: 'test',
    sourceId: 'source-1',
    requests: [request({ id: 'request-2' }), request({ id: 'request-3' })],
  });
  assert.deepEqual(enhancements.getPendingRequests().map((entry) => entry.id), ['request-2', 'request-3']);
  assert.equal(character.replaceCount, 2);
  assert.equal(events.requestsEvents.length, 2);
  enhancements.removeRequest('request-2');
  assert.deepEqual(enhancements.getPendingRequests().map((entry) => entry.id), ['request-3']);
});

test('privileged hydration replaces complete ledgers while enhancement source commands remain public and atomic', () => {
  const { storage, enhancements, character, events } = createHarness();
  const requests = [request(), request({ id: 'resolved-request', status: 'resolved' })];

  storage.replaceAllRequests(requests);
  requests[0].status = 'mutated';
  assert.deepEqual(enhancements.getPendingRequests().map((entry) => entry.id), ['request-1']);
  assert.equal(character.replaceCount, 1);
  storage.replaceAllRequests([
    request(),
    request({ id: 'resolved-request', status: 'resolved' }),
  ]);
  assert.equal(character.replaceCount, 1);

  enhancements.addContribution(contribution({ sourceKind: 'condition', sourceId: 'marked' }));
  enhancements.addContribution(contribution({
    sourceKind: 'condition',
    sourceId: 'marked',
    target: AGILITY,
    amount: fixed(2),
  }));
  assert.equal(enhancements.getContribution('contribution-1')?.target, AGILITY);
  enhancements.removeContributionsBySource('condition', 'marked');
  assert.deepEqual(enhancements.getSnapshot().contributions, []);
  assert.equal(events.requestsEvents.length, 1);
  assert.equal(events.contributionsEvents.length, 3);
});

test('request resolution atomically removes the request and adds one fixed exact-profile contribution', () => {
  const { enhancements, character, events } = createHarness();
  enhancements.addRequest(request());
  character.replaceCount = 0;
  events.requestsEvents.length = 0;

  const resolved = enhancements.resolveRequest('request-1', {
    target: STRENGTH,
    operation: 'add',
    amount: fixed(1),
    duration: 'permanent',
  });

  assert.deepEqual(resolved.requests, []);
  assert.deepEqual(resolved.contributions, [contribution({
    id: 'resolved:request-1',
    sourceId: 'request-1',
    requestId: 'request-1',
  })]);
  assert.equal(character.replaceCount, 1);
  assert.equal(events.requestsEvents.length, 1);
  assert.equal(events.contributionsEvents.length, 1);
  assert.deepEqual(events.valuesEvents, [{ revision: 1, changedKeys: [STRENGTH] }]);

  enhancements.resolveRequest('missing', {});
  assert.equal(character.replaceCount, 1);
});

test('one request resolves to multiple fixed contributions in one exact-profile ledger transaction', () => {
  const { enhancements, character, events } = createHarness();
  enhancements.addRequest(request({ sourceKind: 'advancement' }));
  character.replaceCount = 0;
  events.requestsEvents.length = 0;
  events.contributionsEvents.length = 0;
  const selections = [
    { selectionId: 'strength', target: STRENGTH, operation: 'add' as const, amount: fixed(1), duration: 'permanent' as const },
    { selectionId: 'agility', target: AGILITY, operation: 'add' as const, amount: fixed(1), duration: 'permanent' as const },
  ];

  const resolved = enhancements.resolveRequestWithSelections('request-1', selections);
  selections[0].selectionId = 'mutated';

  assert.deepEqual(resolved.requests, []);
  assert.deepEqual(resolved.contributions.map((entry) => entry.id), [
    'resolved:request-1:strength', 'resolved:request-1:agility',
  ]);
  assert.equal(enhancements.getContribution('resolved:request-1:strength')?.amount.value, 1);
  assert.equal(character.replaceCount, 1);
  assert.equal(events.requestsEvents.length, 1);
  assert.equal(events.contributionsEvents.length, 1);
  assert.deepEqual(events.valuesEvents, [{ revision: 1, changedKeys: [STRENGTH, AGILITY] }]);

  enhancements.resolveRequestWithSelections('missing', []);
  assert.equal(character.replaceCount, 1);
});

test('scalar-step requests preview and replay repeated choices as one deterministic exact-profile batch', () => {
  const { derived, enhancements, character, events } = createHarness();
  const requestOne = request({
    id: 'step:one', sourceKind: 'companion-training', sourceId: 'selection:one',
    profileId: SECONDARY, requestKind: 'scalar-step', targetDomain: 'scalars',
    boxId: 'box:one', optionId: 'training:attack',
  });
  const requestTwo = request({
    id: 'step:two', sourceKind: 'companion-training', sourceId: 'selection:two',
    profileId: SECONDARY, requestKind: 'scalar-step', targetDomain: 'scalars',
    boxId: 'box:two', optionId: 'training:attack',
  });
  enhancements.addRequest(requestTwo);
  enhancements.addRequest(requestOne);
  enhancements.addContribution(contribution({
    id: 'unrelated-primary', sourceKind: 'feature', sourceId: 'other',
    profileId: PRIMARY, target: STRENGTH, amount: fixed(3),
  }));
  enhancements.addContribution(contribution({
    id: 'unrelated-companion', sourceKind: 'feature', sourceId: 'other',
    profileId: SECONDARY, target: EVASION, amount: fixed(2),
  }));
  const definition = {
    source: { sourceKind: 'subclassFoundation' as const, sourceId: 'feature:training' },
    profileId: SECONDARY,
    optionId: 'training:attack',
    requestIds: ['step:two', 'step:one'],
    choices: [{
      id: 'damage', label: 'Damage die', target: STRENGTH,
      catalogId: 'damage', direction: 1 as const,
      catalogValues: [{ value: 4, label: 'd4' }, { value: 6, label: 'd6' }, { value: 8, label: 'd8' }],
    }, {
      id: 'range', label: 'Range', target: AGILITY,
      catalogId: 'range', direction: 1 as const,
      catalogValues: [{ value: 3, label: 'Melee' }, { value: 4, label: 'Very Close' }],
    }],
  };

  assert.deepEqual(enhancements.getScalarStepRequestPreview(definition, 'step:one'), {
    requestId: 'step:one', status: 'pending', selectedChoiceId: null,
    choices: [{
      id: 'damage', label: 'Damage die', currentValue: 4, currentLabel: 'd4',
      resultValue: 6, resultLabel: 'd6', canApply: true,
    }, {
      id: 'range', label: 'Range', currentValue: 3, currentLabel: 'Melee',
      resultValue: 4, resultLabel: 'Very Close', canApply: true,
    }],
  });

  enhancements.resolveScalarStepRequestBatches([{ ...definition, selections: [
    { requestId: 'step:two', choiceId: 'damage' },
    { requestId: 'step:one', choiceId: 'damage' },
  ] }]);
  const writesBeforeSecondResolution = character.replaceCount;
  events.requestsEvents.length = 0;
  events.contributionsEvents.length = 0;
  enhancements.resolveScalarStepRequestBatches([{ ...definition, selections: [
    { requestId: 'step:two', choiceId: 'damage' },
    { requestId: 'step:one', choiceId: 'damage' },
  ] }]);

  assert.equal(character.replaceCount, writesBeforeSecondResolution);
  assert.equal(events.requestsEvents.length, 0);
  assert.equal(events.contributionsEvents.length, 0);
  assert.equal(derived.getDerivedScalarValue(STRENGTH, SECONDARY), 8);
  assert.equal(derived.getDerivedScalarValue(STRENGTH, PRIMARY), 5);
  assert.equal(derived.getDerivedScalarValue(EVASION, SECONDARY), 12);
  assert.deepEqual(enhancements.getSnapshot().requests.filter((entry) => entry.requestKind === 'scalar-step').map((entry) => ({
    id: entry.id, status: entry.status, resolution: entry.resolution,
  })), [{
    id: 'step:two', status: 'resolved', resolution: { kind: 'scalar_step', choiceId: 'damage' },
  }, {
    id: 'step:one', status: 'resolved', resolution: { kind: 'scalar_step', choiceId: 'damage' },
  }]);
  assert.deepEqual(enhancements.getSnapshot().contributions.filter((entry) => (
    'requestKind' in entry && entry.requestKind === 'scalar-step'
  )).map((entry) => ({
    profileId: entry.profileId, target: 'target' in entry ? entry.target : null,
    operation: 'operation' in entry ? entry.operation : null,
    amount: 'amount' in entry ? entry.amount : null,
  })), [{ profileId: SECONDARY, target: STRENGTH, operation: 'set', amount: fixed(8) }]);

  const resolvedFirstPreview = enhancements.getScalarStepRequestPreview(definition, 'step:one', [
    { requestId: 'step:one', choiceId: 'range' },
    { requestId: 'step:two', choiceId: 'damage' },
  ]);
  assert.deepEqual(resolvedFirstPreview?.choices.find((choice) => choice.id === 'range'), {
    id: 'range', label: 'Range', currentValue: 3, currentLabel: 'Melee',
    resultValue: 4, resultLabel: 'Very Close', canApply: true,
  }, 'a resolved row previews from the prefix before itself, excluding its own persisted choice');
  enhancements.resolveScalarStepRequestBatches([{ ...definition, selections: [
    { requestId: 'step:two', choiceId: 'damage' },
    { requestId: 'step:one', choiceId: 'range' },
  ] }]);
  assert.equal(derived.getDerivedScalarValue(STRENGTH, SECONDARY), 6);
  assert.equal(derived.getDerivedScalarValue(AGILITY, SECONDARY), 4);
  assert.equal(enhancements.getSnapshot().contributions.filter((entry) => (
    'requestKind' in entry && entry.requestKind === 'scalar-step'
  )).length, 2);
});

test('scalar-step batch reconciliation is stable across import order, rollback, and source removal', () => {
  const { derived, enhancements, storage, character, events } = createHarness();
  const definition = {
    source: { sourceKind: 'subclassFoundation' as const, sourceId: 'feature:training' },
    profileId: SECONDARY,
    optionId: 'training:attack',
    requestIds: ['step:one', 'step:two'],
    choices: [{
      id: 'damage', label: 'Damage die', target: STRENGTH,
      catalogId: 'damage', direction: 1 as const,
      catalogValues: [{ value: 4, label: 'd4' }, { value: 6, label: 'd6' }, { value: 8, label: 'd8' }],
    }],
  };
  const resolved = (id: string, sourceId: string, boxId: string): DerivedDataRequest => request({
    id, sourceKind: 'companion-training', sourceId, profileId: SECONDARY,
    requestKind: 'scalar-step', targetDomain: 'scalars', status: 'resolved',
    resolution: { kind: 'scalar_step', choiceId: 'damage' }, boxId, optionId: 'training:attack',
  });
  storage.replaceAllRequests([
    resolved('step:two', 'selection:two', 'box:two'),
    resolved('step:one', 'selection:one', 'box:one'),
  ]);

  enhancements.reconcileScalarStepRequestBatches([definition]);
  assert.equal(derived.getDerivedScalarValue(STRENGTH, SECONDARY), 8);
  const firstBatch = enhancements.getSnapshot().contributions.filter((entry) => (
    'requestKind' in entry && entry.requestKind === 'scalar-step'
  ));
  const writes = character.replaceCount;
  events.requestsEvents.length = 0;
  events.contributionsEvents.length = 0;
  events.valuesEvents.length = 0;
  enhancements.reconcileScalarStepRequestBatches([definition]);
  assert.equal(character.replaceCount, writes, 'identical reconciliation performs no persistence write');
  assert.deepEqual(events.requestsEvents, []);
  assert.deepEqual(events.contributionsEvents, []);
  assert.deepEqual(events.valuesEvents, []);
  storage.replaceAllContributions([]);
  storage.replaceAllRequests([...enhancements.getSnapshot().requests].reverse());
  enhancements.reconcileScalarStepRequestBatches([{ ...definition, requestIds: [...definition.requestIds].reverse() }]);
  assert.deepEqual(enhancements.getSnapshot().contributions.filter((entry) => (
    'requestKind' in entry && entry.requestKind === 'scalar-step'
  )), firstBatch);

  enhancements.removeRequestsAndContributionsBySource('companion-training', 'selection:two');
  enhancements.reconcileScalarStepRequestBatches([{ ...definition, requestIds: ['step:one'] }]);
  assert.equal(derived.getDerivedScalarValue(STRENGTH, SECONDARY), 6);
  assert.equal(enhancements.getSnapshot().requests.some((entry) => entry.id === 'step:two'), false);

  enhancements.removeRequestsAndContributionsBySource('companion-training', 'selection:one');
  enhancements.reconcileScalarStepRequestBatches([]);
  assert.equal(derived.getDerivedScalarValue(STRENGTH, SECONDARY), 4);
  assert.equal(enhancements.getSnapshot().contributions.some((entry) => (
    'requestKind' in entry && entry.requestKind === 'scalar-step'
  )), false);
});

test('scalar-step draft previews advance in stable row order and reopen with the same self-excluding sequence', () => {
  const { enhancements } = createHarness();
  const requests = ['three', 'one', 'two'].map((suffix) => request({
    id: `step:${suffix}`, sourceKind: 'companion-training', sourceId: `selection:${suffix}`,
    profileId: SECONDARY, requestKind: 'scalar-step', targetDomain: 'scalars',
    boxId: `box:${suffix === 'one' ? '1' : suffix === 'two' ? '2' : '3'}`,
    optionId: 'training:range',
  }));
  requests.forEach((entry) => enhancements.addRequest(entry));
  const definition = {
    source: { sourceKind: 'subclassFoundation' as const, sourceId: 'feature:training' },
    profileId: SECONDARY, optionId: 'training:range',
    requestIds: requests.map((entry) => entry.id),
    choices: [{
      id: 'range', label: 'Range', target: AGILITY, catalogId: 'range', direction: 1 as const,
      catalogValues: [
        { value: 3, label: 'Melee' }, { value: 4, label: 'Very Close' },
        { value: 5, label: 'Close' }, { value: 6, label: 'Far' },
      ],
    }],
  };
  const selections = requests.map((entry) => ({ requestId: entry.id, choiceId: 'range' }));
  const sequence = () => [...requests].sort((left, right) => (
    (left.boxId ?? left.id).localeCompare(right.boxId ?? right.id)
  )).map((entry) => enhancements.getScalarStepRequestPreview(definition, entry.id, selections)
    ?.choices[0]).map((choice) => [choice?.currentLabel, choice?.resultLabel]);
  assert.deepEqual(sequence(), [
    ['Melee', 'Very Close'], ['Very Close', 'Close'], ['Close', 'Far'],
  ]);
  enhancements.resolveScalarStepRequestBatches([{ ...definition, selections }]);
  assert.deepEqual(sequence(), [
    ['Melee', 'Very Close'], ['Very Close', 'Close'], ['Close', 'Far'],
  ]);
});

test('scalar-step resolution rejects every open kind, source, profile, target, direction, catalog, request, and choice input atomically', () => {
  const { enhancements, character, storage } = createHarness();
  enhancements.addRequest(request({
    id: 'step:one', sourceKind: 'companion-training', sourceId: 'selection:one',
    profileId: SECONDARY, requestKind: 'scalar-step', targetDomain: 'scalars',
    boxId: 'box:one', optionId: 'training:attack',
  }));
  const definition = {
    source: { sourceKind: 'subclassFoundation' as const, sourceId: 'feature:training' },
    profileId: SECONDARY, optionId: 'training:attack', requestIds: ['step:one'],
    choices: [{
      id: 'damage', label: 'Damage die', target: STRENGTH,
      catalogId: 'damage', direction: 1 as const, catalogValues: [{ value: 4, label: 'd4' }],
    }],
  };
  const before = enhancements.getSnapshot();
  const writes = character.replaceCount;

  const resolve = (input: unknown) => enhancements.resolveScalarStepRequestBatches([input as never]);
  const selection = { selections: [{ requestId: 'step:one', choiceId: 'damage' }] };
  const invalid = [
    { ...definition, ...selection, profileId: PRIMARY },
    { ...definition, ...selection, source: { sourceKind: 'open-kind', sourceId: 'feature:training' } },
    { ...definition, ...selection, source: { ...definition.source, sourceId: '' } },
    { ...definition, ...selection, requestIds: ['missing'] },
    { ...definition, selections: [{ requestId: 'step:one', choiceId: 'missing' }] },
    { ...definition, ...selection, choices: [{ ...definition.choices[0], direction: 0 }] },
    { ...definition, ...selection, choices: [{ ...definition.choices[0], target: createCharacterScalarKeyFactory(
      () => '550e8400-e29b-41d4-a716-446655440001',
    ).createExperienceModifierKey() }] },
    { ...definition, ...selection, choices: [{ ...definition.choices[0], catalogValues: [] }] },
    { ...definition, ...selection, choices: [{ ...definition.choices[0], catalogValues: [
      { value: 4, label: 'd4' }, { value: 4, label: 'duplicate' },
    ] }] },
    { ...definition, ...selection, choices: [{ ...definition.choices[0], id: '' }] },
    { ...definition, ...selection, extra: true },
  ];
  for (const input of invalid) assert.throws(() => resolve(input));
  assert.throws(
    () => storage.replaceAllRequests([request({
      id: 'invalid-kind', sourceKind: 'companion-training', sourceId: 'selection:invalid',
      profileId: SECONDARY, requestKind: 'scalar-step', targetDomain: 'scalars', status: 'resolved',
      resolution: { kind: 'open_kind', choiceId: 'damage' },
    })]),
    /scalar-step request invalid-kind resolution kind is invalid/iu,
  );
  assert.deepEqual(enhancements.getSnapshot(), before);
  assert.equal(character.replaceCount, writes);
});

test('multi-contribution request resolution validates selections and fixed request mechanics before writing', () => {
  const invalidSelections: Array<Array<{ selectionId: string; target: CharacterScalarKey }>> = [
    [],
    [{ selectionId: 'duplicate', target: STRENGTH }, { selectionId: 'duplicate', target: AGILITY }],
    [{ selectionId: '', target: STRENGTH }],
  ];

  for (const selections of invalidSelections) {
    const { enhancements, character, events } = createHarness();
    enhancements.addRequest(request({ sourceKind: 'advancement' }));
    character.replaceCount = 0;
    events.requestsEvents.length = 0;
    events.contributionsEvents.length = 0;
    assert.throws(() => enhancements.resolveRequestWithSelections('request-1', selections));
    assert.deepEqual(enhancements.getPendingRequests().map((entry) => entry.id), ['request-1']);
    assert.deepEqual(enhancements.getSnapshot().contributions, []);
    assert.equal(character.replaceCount, 0);
    assert.equal(events.requestsEvents.length, 0);
    assert.equal(events.contributionsEvents.length, 0);
  }
});

test('multiclass requests resolve to non-scalar rollback markers without affecting scalar derivation', () => {
  const { derived, enhancements, character, events } = createHarness();
  enhancements.addRequest(request({
    id: 'request:multiclass',
    sourceKind: 'advancement',
    sourceId: 'tier-3:multiclass',
    appliedAtLevel: 5,
    requestKind: 'multiclass',
    targetDomain: 'class',
  }));
  character.replaceCount = 0;
  events.requestsEvents.length = 0;
  events.contributionsEvents.length = 0;
  events.valuesEvents.length = 0;

  const marker = enhancements.resolveMulticlassRequest('request:multiclass');

  assert.deepEqual(marker, {
    id: 'contrib:request:multiclass',
    sourceKind: 'advancement',
    sourceId: 'tier-3:multiclass',
    profileId: PRIMARY,
    appliedAtLevel: 5,
    kind: 'multiclass-slot',
    value: 1,
    duration: 'until_removed',
  });
  assert.deepEqual(enhancements.getPendingMulticlassRequests(), []);
  assert.equal(enhancements.hasActiveMulticlassContribution(), true);
  assert.deepEqual(enhancements.getActiveMulticlassContributions(), [marker]);
  assert.equal(derived.getDerivedScalarValue(STRENGTH), 2);
  assert.deepEqual(derived.getScalarBreakdown(STRENGTH).contributions, []);
  assert.equal(character.replaceCount, 1);
  assert.equal(events.requestsEvents.length, 1);
  assert.equal(events.contributionsEvents.length, 1);
  assert.deepEqual(events.valuesEvents, []);

  assert.equal(enhancements.resolveMulticlassRequest('missing'), null);
  enhancements.removeContributionsBySource('advancement', 'tier-3:multiclass');
  assert.equal(enhancements.hasActiveMulticlassContribution(), false);
});

test('multiclass ledger queries distinguish pending and active capability records defensively', () => {
  const { enhancements, storage } = createHarness();
  storage.replaceAllRequests([
    request({ id: 'ordinary' }),
    request({ id: 'resolved-multiclass', requestKind: 'multiclass', targetDomain: 'class', status: 'resolved' }),
    request({ id: 'pending-multiclass', requestKind: 'multiclass', targetDomain: 'class' }),
  ]);

  const pending = enhancements.getPendingMulticlassRequests();
  assert.deepEqual(pending.map((entry) => entry.id), ['pending-multiclass']);
  assert.equal(enhancements.hasPendingMulticlassRequest(), true);
  pending[0].status = 'mutated';
  assert.equal(enhancements.getPendingMulticlassRequests()[0].status, 'pending');
  assert.deepEqual(enhancements.getActiveMulticlassContributions(), []);
  assert.equal(enhancements.hasActiveMulticlassContribution(), false);
});

test('multiclass capability markers reject scalar fields, unknown profiles, and malformed marker values', () => {
  const { storage, character } = createHarness();
  const validMarker = {
    id: 'contrib:multiclass',
    sourceKind: 'advancement',
    sourceId: 'tier-3:multiclass',
    profileId: PRIMARY,
    kind: 'multiclass-slot',
    value: 1,
    duration: 'until_removed',
  } as EnhancementEntry;
  const invalid = [
    { ...validMarker, profileId: 'missing' },
    { ...validMarker, value: 2 },
    { ...validMarker, duration: 'permanent' },
    { ...validMarker, target: STRENGTH },
    { ...validMarker, appliedAtLevel: Number.NaN },
  ] as EnhancementEntry[];

  for (const entry of invalid) {
    assert.throws(() => storage.replaceAllContributions([entry]));
  }
  assert.equal(character.replaceCount, 0);
});

test('fully materialized requests resolve immediately through the enhancement boundary in one atomic commit', () => {
  const { enhancements, character, events } = createHarness();
  enhancements.addRequest(request({
    id: 'immediate',
    target: STRENGTH,
    operation: 'add',
    amount: fixed(2),
    duration: 'permanent',
  }));

  assert.deepEqual(enhancements.getPendingRequests(), []);
  assert.deepEqual(enhancements.getContribution('request:immediate'), contribution({
    id: 'request:immediate',
    requestId: 'immediate',
    amount: fixed(2),
  }));
  assert.equal(character.replaceCount, 1);
  assert.equal(events.requestsEvents.length, 1);
  assert.equal(events.contributionsEvents.length, 1);
  assert.equal(events.valuesEvents.length, 1);
});

test('contribution source reconciliation and combined source removal are atomic and coalesce changed keys', () => {
  const { enhancements, character, events } = createHarness();
  enhancements.reconcileSourceContributions({
    sourceKind: 'equipment',
    sourceId: 'armor-1',
    contributions: [
      contribution({ id: 'armor-strength', sourceKind: 'equipment', sourceId: 'armor-1' }),
      contribution({ id: 'armor-agility', sourceKind: 'equipment', sourceId: 'armor-1', target: AGILITY }),
    ],
  });
  assert.equal(character.replaceCount, 1);
  assert.equal(events.contributionsEvents.length, 1);
  assert.deepEqual(events.valuesEvents, [{ revision: 1, changedKeys: [STRENGTH, AGILITY] }]);
  assert.deepEqual(enhancements.getContributionsBySource('equipment', 'armor-1').map((entry) => entry.id), [
    'armor-strength',
    'armor-agility',
  ]);
  assert.equal(enhancements.getContribution('armor-strength')?.id, 'armor-strength');

  enhancements.addRequest(request({ sourceKind: 'equipment', sourceId: 'armor-1' }));
  character.replaceCount = 0;
  events.requestsEvents.length = 0;
  events.contributionsEvents.length = 0;
  events.valuesEvents.length = 0;
  enhancements.removeRequestsAndContributionsBySource('equipment', ['armor-1']);
  assert.equal(character.replaceCount, 1);
  assert.equal(events.requestsEvents.length, 1);
  assert.equal(events.contributionsEvents.length, 1);
  assert.deepEqual(events.valuesEvents, [{ revision: 2, changedKeys: [STRENGTH, AGILITY] }]);
});

test('individual removal, source removal, duration expiration, and replacement suppress structural no-ops', () => {
  const { enhancements, storage, character, events } = createHarness();
  const entries = [
    contribution({ id: 'permanent' }),
    contribution({ id: 'short', target: AGILITY, duration: 'until_short_rest' }),
    contribution({ id: 'long', target: EVASION, duration: 'until_long_rest' }),
  ];
  storage.replaceAllContributions(entries);
  storage.replaceAllContributions(entries);
  assert.equal(character.replaceCount, 1);

  enhancements.expireContributionsByDuration(['until_short_rest', 'until_long_rest']);
  assert.deepEqual(enhancements.getSnapshot().contributions.map((entry) => entry.id), ['permanent']);
  enhancements.removeContribution('missing');
  enhancements.removeContributionsBySource('missing', 'missing');
  assert.equal(character.replaceCount, 2);
  enhancements.removeContribution('permanent');
  assert.deepEqual(enhancements.getSnapshot().contributions, []);
  assert.equal(events.contributionsEvents.length, 3);
});

test('character events perform one complete rebuild and publish only changed base/effective/breakdown keys', () => {
  const { derived, character, bases, events } = createHarness();
  bases.readCount = 0;
  bases.profiles = createBaseProfiles().map((profile) => profile.profileId === PRIMARY
    ? { ...profile, values: new Map(profile.values).set(STRENGTH, 7) }
    : profile);

  events.emitCharacter(characterEvent(character));

  assert.equal(bases.readCount, 1);
  assert.equal(derived.getDerivedScalarValue(STRENGTH), 7);
  assert.deepEqual(events.valuesEvents, [{ revision: 1, changedKeys: [STRENGTH] }]);
  events.emitCharacter(characterEvent(character));
  assert.equal(bases.readCount, 2);
  assert.equal(events.valuesEvents.length, 1);
});

test('external load restores exact-profile ledgers after discovering newly owner-enumerated profiles', () => {
  const { derived, enhancements, character, bases, events } = createHarness();
  const newProfileId = 'beastform';
  bases.profiles = [
    ...createBaseProfiles(),
    {
      profileId: newProfileId,
      profileKind: 'beastform',
      values: new Map<CharacterScalarKey, number>([[STRENGTH, 6]]),
    },
  ];
  character.requests = [request({ id: 'beast-request', profileId: newProfileId })];
  character.contributions = [contribution({
    id: 'beast-contribution',
    profileId: newProfileId,
    amount: fixed(2),
  })];

  events.emitCharacter(characterEvent(character));

  assert.deepEqual(derived.getSnapshots().map((snapshot) => snapshot.profileId), [PRIMARY, SECONDARY, newProfileId]);
  assert.equal(derived.getDerivedScalarValue(STRENGTH, newProfileId), 8);
  assert.deepEqual(enhancements.getPendingRequests().map((entry) => entry.id), ['beast-request']);
  assert.equal(enhancements.getContribution('beast-contribution')?.profileId, newProfileId);
  assert.equal(events.requestsEvents.length, 1);
  assert.equal(events.contributionsEvents.length, 1);
  assert.equal(events.valuesEvents.length, 1);
});

test('own ledger persistence cannot feed back through character events into another rebuild', () => {
  const { enhancements, character, bases, events } = createHarness();
  bases.readCount = 0;
  character.onReplace = () => events.emitCharacter(characterEvent(character));

  enhancements.addContribution(contribution());

  assert.equal(bases.readCount, 0);
  assert.equal(events.contributionsEvents.length, 1);
  assert.equal(events.valuesEvents.length, 1);
});

test('ledger persistence exposes the fully validated staged state to reentrant public reads', () => {
  const { enhancements, character } = createHarness();
  let observed: DerivedDataState | null = null;
  character.onReplace = () => {
    observed = enhancements.getSnapshot();
  };

  enhancements.addContribution(contribution());

  assert.deepEqual(observed, {
    requests: [],
    contributions: [contribution()],
  });
});

test('reentrant source reconciliation cannot resurrect a duration-expired contribution', () => {
  const { enhancements, storage, character } = createHarness();
  const sourceContribution = contribution({
    id: 'source-linked',
    sourceKind: 'companion-training',
    sourceId: 'training-box',
  });
  const expiringContribution = contribution({
    id: 'expiring',
    sourceKind: 'manual',
    sourceId: 'manual:evasion',
    target: EVASION,
    duration: 'until_short_rest',
  });
  storage.replaceAllContributions([sourceContribution, expiringContribution]);
  character.onReplace = () => {
    character.onReplace = null;
    enhancements.reconcileSourceContributions({
      sourceKind: sourceContribution.sourceKind,
      sourceId: sourceContribution.sourceId,
      contributions: [sourceContribution],
    });
  };

  enhancements.expireContributionsByDuration('until_short_rest');

  assert.deepEqual(enhancements.getSnapshot().contributions, [sourceContribution]);
  assert.deepEqual(character.contributions, [sourceContribution]);
});

test('persistence failure restores the prior staged ledger when no newer commit exists', () => {
  const { enhancements, character, events } = createHarness();
  let observed: DerivedDataState | null = null;
  character.onReplace = () => {
    observed = enhancements.getSnapshot();
    throw new Error('persistence failed');
  };

  assert.throws(() => enhancements.addContribution(contribution()), /persistence failed/);
  assert.deepEqual(observed?.contributions, [contribution()]);
  assert.deepEqual(enhancements.getSnapshot(), { requests: [], contributions: [] });
  assert.deepEqual(events.contributionsEvents, []);
  assert.deepEqual(events.valuesEvents, []);
});

test('outer persistence failure does not overwrite a newer successful nested commit', () => {
  const { enhancements, character } = createHarness();
  const outer = contribution({ id: 'outer' });
  const nested = contribution({ id: 'nested', target: AGILITY });
  character.onReplace = () => {
    character.onReplace = null;
    enhancements.addContribution(nested);
    throw new Error('outer persistence failed');
  };

  assert.throws(() => enhancements.addContribution(outer), /outer persistence failed/);
  assert.deepEqual(enhancements.getSnapshot().contributions, [outer, nested]);
  assert.deepEqual(character.contributions, [outer, nested]);
});

test('changes arriving during recomputation schedule at most one follow-up pass and one consolidated event', () => {
  const { derived, character, bases, events } = createHarness();
  bases.readCount = 0;
  let nestedChangeCount = 0;
  bases.onRead = () => {
    if (nestedChangeCount < 2) {
      nestedChangeCount += 1;
      bases.profiles = createBaseProfiles().map((profile) => profile.profileId === PRIMARY
        ? { ...profile, values: new Map(profile.values).set(STRENGTH, 2 + nestedChangeCount) }
        : profile);
      events.emitCharacter(characterEvent(character));
    }
  };

  events.emitCharacter(characterEvent(character));

  assert.equal(bases.readCount, 2);
  assert.equal(derived.getDerivedScalarValue(STRENGTH), 4);
  assert.equal(events.valuesEvents.length, 1);
  assert.deepEqual(events.valuesEvents[0], { revision: 1, changedKeys: [STRENGTH] });
});

test('enhancement translation materializes fixed and snapshot lookup amounts and rejects unresolved dice/sourceProfile', () => {
  const { enhancements } = createHarness();
  const records = [{
    id: 'template-1',
    duration: { kind: 'permanent' },
    effects: [
      { type: 'modifier', target: STRENGTH, operation: 'add', amount: fixed(2) },
      { type: 'modifier', target: AGILITY, operation: 'add', amount: { kind: 'scalar_lookup', target: PROFICIENCY } },
    ],
  }];

  const translated = enhancements.createContributionsFromEnhancementRecords(records, {
    sourceKind: 'feature',
    sourceId: 'feature-1',
    profileId: PRIMARY,
    optionKind: 'trait-bonus',
  });
  assert.deepEqual(translated.map((entry) => [entry.profileId, entry.target, entry.amount.value]), [
    [PRIMARY, STRENGTH, 2],
    [PRIMARY, AGILITY, 1],
  ]);
  assert.deepEqual(translated.map((entry) => 'kind' in entry ? undefined : entry.optionKind), [
    'trait-bonus', 'trait-bonus',
  ]);
  assert.throws(() => enhancements.createContributionsFromEnhancementRecords([{
    ...records[0],
    effects: [{ type: 'modifier', target: STRENGTH, operation: 'add', amount: { kind: 'dice', count: 1, dieSize: 6 } }],
  }], { sourceKind: 'feature', sourceId: 'feature-1', profileId: PRIMARY }), /dice|fixed/i);
  assert.throws(() => enhancements.createContributionsFromEnhancementRecords([{
    ...records[0],
    profile: { scope: 'sourceProfile' },
  }], { sourceKind: 'feature', sourceId: 'feature-1', profileId: PRIMARY }), /sourceProfile|profileId/i);
});

test('request definition construction owns canonical pending state, timestamp, and provenance', () => {
  const { enhancements, character } = createHarness();
  const created = enhancements.createRequestFromDefinition({
    id: 'request:trait:1',
    sourceKind: 'advancement',
    sourceId: 'tier:2:trait',
    profileId: PRIMARY,
    requestKind: 'trait-bonus',
    targetDomain: 'trait',
    appliedAtLevel: 2,
    operation: 'add',
    amount: fixed(1),
    duration: 'permanent',
    boxId: 'box-1',
    optionId: 'trait-bonus',
    tier: 2,
  });

  assert.deepEqual(created, {
    id: 'request:trait:1', sourceKind: 'advancement', sourceId: 'tier:2:trait', profileId: PRIMARY,
    requestKind: 'trait-bonus', status: 'pending', targetDomain: 'trait', resolution: null,
    appliedAtLevel: 2, operation: 'add', amount: fixed(1), duration: 'permanent',
    boxId: 'box-1', optionId: 'trait-bonus', tier: 2, createdAt: created.createdAt,
  });
  assert.match(created.createdAt ?? '', /^\d{4}-\d{2}-\d{2}T/u);
  assert.equal(character.replaceCount, 0);
  assert.throws(() => enhancements.createRequestFromDefinition({ ...created, profileId: 'missing' }), /profile/i);
});

test('enhancement applicability normalization is closed and exact profiles preserve materialization behavior', () => {
  const { enhancements } = createHarness();
  const base = {
    id: 'durable-bonus', duration: { kind: 'permanent' },
    effects: [{ type: 'modifier', target: STRENGTH, operation: 'add', amount: fixed(1) }],
  };

  for (const profile of [
    { scope: 'acting-character' },
    { scope: 'primary', profileKind: 'alternateForm' },
    { scope: 'primary-character' },
    { scope: 'profileKind' },
  ]) {
    assert.throws(() => enhancements.normalizeEnhancementTemplateRecords([{ ...base, profile }]));
  }
  const exact = enhancements.createContributionsFromEnhancementRecords([base], {
    sourceKind: 'feature', sourceId: 'exact-feature', profileId: SECONDARY,
  });
  assert.deepEqual(exact.map((entry) => entry.profileId), [SECONDARY]);
});

test('enhancement template capabilities expose generic immutable validation metadata', () => {
  const { enhancements } = createHarness();

  const capabilities = enhancements.getEnhancementTemplateCapabilities();

  assert.deepEqual(capabilities, {
    operations: ['add', 'subtract', 'set'],
    amountKinds: ['fixed', 'dice', 'scalar_lookup'],
    dieSizes: [4, 6, 8, 10, 12, 20],
    contributionDurations: [
      'permanent',
      'until_short_rest',
      'until_long_rest',
      'until_removed',
      'conditional',
    ],
  });
  assert.equal(Object.isFrozen(capabilities), true);
  assert.equal(Object.isFrozen(capabilities.operations), true);
  assert.equal(Object.isFrozen(capabilities.amountKinds), true);
  assert.equal(Object.isFrozen(capabilities.dieSizes), true);
  assert.equal(Object.isFrozen(capabilities.contributionDurations), true);
});

test('enhancement template normalization returns strict defensive canonical records and explicit empty no-ops', () => {
  const { enhancements, character } = createHarness();
  const input = [{
    id: 'template-1',
    name: 'Template',
    sourceText: 'Gain a bonus.',
    duration: { kind: 'while_equipped' },
    effects: [
      { type: 'modifier', target: STRENGTH, operation: 'add', amount: fixed(2) },
      { type: 'modifier', target: AGILITY, operation: 'subtract', amount: { kind: 'dice', count: 1, dieSize: 6 } },
      { type: 'modifier', target: EVASION, operation: 'set', amount: fixed(12) },
    ],
  }];

  const normalized = enhancements.normalizeEnhancementTemplateRecords(input);

  assert.deepEqual(normalized, input);
  input[0].effects[0].amount.value = 99;
  assert.equal(normalized?.[0]?.effects[0]?.amount.kind, 'fixed');
  assert.equal(normalized?.[0]?.effects[0]?.amount.kind === 'fixed'
    ? normalized[0].effects[0].amount.value
    : null, 2);
  assert.equal(enhancements.normalizeEnhancementTemplateRecords(undefined), undefined);
  assert.equal(enhancements.normalizeEnhancementTemplateRecords(null), undefined);
  assert.equal(enhancements.normalizeEnhancementTemplateRecords([]), undefined);
  assert.equal(character.replaceCount, 0);
});

test('enhancement inspection centrally classifies modifiers, resources, allowances, durations, triggers, and profiles', () => {
  const { enhancements, character } = createHarness();
  const records = [{
    id: 'use-potion',
    name: 'Use Potion',
    sourceText: 'Apply the potion effects.',
    trigger: { timing: 'on_use', event: 'item_use' },
    duration: { kind: 'until_next_rest' },
    profile: { scope: 'primary' },
    effects: [
      { type: 'modifier', target: STRENGTH, operation: 'add', amount: fixed(2) },
      { type: 'resource_change', target: 'resource.hope', operation: 'add', amount: fixed(1) },
      { type: 'resource_change', target: 'resource.current_hit_points', operation: 'add', amount: { kind: 'dice', count: 1, dieSize: 6 } },
      { type: 'allowance', capability: 'domain_card_selection', count: 1 },
      { type: 'capability', capability: 'weapon_attacks', availability: 'disabled' },
      { type: 'roll_rule', rule: 'add_damage_die_discard_lowest', handling: 'player_managed' },
    ],
  }];

  const plan = enhancements.inspectEnhancementTemplateRecords(records);

  assert.deepEqual(plan.records, records);
  assert.equal(plan.scalarRecords.length, 0);
  assert.deepEqual(plan.inspectionOnlyRecords,records);
  assert.deepEqual(plan.itemUseRecords,[]);
  assert.deepEqual(plan.scalarRecords,[]);
  assert.deepEqual(plan.resourceChanges,[]);
  assert.deepEqual(plan.allowances,[]);
  assert.deepEqual(plan.capabilities.map((entry) => entry.effect), [records[0].effects[4]]);
  assert.deepEqual(plan.playerManagedRules.map((entry) => entry.effect), [records[0].effects[5]]);
  assert.deepEqual(plan.capabilities[0].trigger, { timing: 'on_use', event: 'item_use' });
  assert.deepEqual(plan.capabilities[0].profile, { scope: 'primary' });
  records[0].effects[1].amount.value = 99;
  assert.deepEqual(plan.records[0].effects[1].amount, fixed(1));
  assert.equal(character.replaceCount, 0);
});

test('enhancement inspection accepts immediate and player-managed records without inventing a duration', () => {
  const { enhancements } = createHarness();
  const plan = enhancements.inspectEnhancementTemplateRecords([{
    id: 'immediate-resource',
    effects: [{
      type: 'resource_change',
      target: 'resource.hope',
      operation: 'add',
      amount: fixed(1),
    }],
  }, {
    id: 'next-roll',
    trigger: { timing: 'on_next', event: 'trait_roll' },
    effects: [{ type: 'modifier', target: STRENGTH, operation: 'add', amount: fixed(1) }],
  }]);

  assert.equal(plan.resourceChanges[0]?.duration, undefined);
  assert.equal(plan.scalarRecords.length, 0);
  assert.equal(plan.records[1]?.duration, undefined);
});

test('enhancement inspection preserves persistent allowance lifetime without inventing a scalar contribution', () => {
  const { enhancements } = createHarness();

  const plan = enhancements.inspectEnhancementTemplateRecords([{
    id: 'persistent-allowance',
    duration: { kind: 'persistent' },
    effects: [{ type: 'allowance', capability: 'domain_card_selection', count: 1 }],
  }]);

  assert.deepEqual(plan.records[0]?.duration, { kind: 'persistent' });
  assert.deepEqual(plan.allowances[0]?.duration, { kind: 'persistent' });
});

test('enhancement inspection fails closed for malformed or unsupported mixed effects', () => {
  const { enhancements } = createHarness();
  const base = {
    id: 'mixed',
    duration: { kind: 'permanent' },
    effects: [{ type: 'allowance', capability: 'domain_card_selection', count: 1 }],
  };
  const invalid = [
    { ...base, trigger: { timing: 'on_use' } },
    { ...base, profile: { scope: 'profileKind' } },
    { ...base, effects: [{ type: 'allowance', capability: '', count: 1 }] },
    { ...base, effects: [{ type: 'allowance', capability: 'domain_card_selection', count: 0 }] },
    { ...base, effects: [{ type: 'resource_change', target: 'resource.unknown', operation: 'add', amount: fixed(1) }] },
    { ...base, effects: [{ type: 'resource_change', target: 'resource.hope', operation: 'set', amount: fixed(1) }] },
    { ...base, effects: [{ type: 'capability', capability: 'weapon_attacks', availability: 'maybe' }] },
    { ...base, effects: [{ type: 'roll_rule', rule: '', handling: 'player_managed' }] },
    { ...base, effects: [{ type: 'unknown' }] },
  ];
  for (const record of invalid) {
    assert.throws(() => enhancements.inspectEnhancementTemplateRecords([record]));
  }
});

test('enhancement template normalization accepts every canonical duration, target form, and amount form', () => {
  const { enhancements, character } = createHarness();
  const durationKinds = [
    'permanent',
    'until_short_rest',
    'until_long_rest',
    'until_removed',
    'conditional',
    'while_equipped',
    'while_carried',
  ] as const;
  const records = durationKinds.map((duration, index) => ({
    id: ` template-${String(index + 1)} `,
    name: ' Named template ',
    sourceText: ' Source text ',
    duration: { kind: duration },
    effects: [
      {
        type: 'modifier',
        target: index === 0
          ? { kind: 'selected_target' as const }
          : index === 1
            ? CharacterScalarDefinition.EXPERIENCE_MODIFIER.key
            : STRENGTH,
        operation: index === 2 ? 'set' as const : 'add' as const,
        amount: index === 3
          ? { kind: 'dice' as const, count: 2, dieSize: 20 as const }
          : index === 4
            ? { kind: 'scalar_lookup' as const, target: PROFICIENCY }
            : fixed(index + 1),
      },
    ],
  }));

  const normalized = enhancements.normalizeEnhancementTemplateRecords(records);

  assert.deepEqual(normalized?.map((record) => record.duration.kind), durationKinds);
  assert.deepEqual(normalized?.map((record) => record.id), durationKinds.map((_, index) => `template-${String(index + 1)}`));
  assert.equal(normalized?.[0].name, 'Named template');
  assert.equal(normalized?.[0].sourceText, 'Source text');
  assert.deepEqual(normalized?.[0].effects[0].target, { kind: 'selected_target' });
  assert.equal(normalized?.[1].effects[0].target, CharacterScalarDefinition.EXPERIENCE_MODIFIER.key);
  assert.deepEqual(normalized?.[3].effects[0].amount, { kind: 'dice', count: 2, dieSize: 20 });
  assert.deepEqual(normalized?.[4].effects[0].amount, { kind: 'scalar_lookup', target: PROFICIENCY });
  assert.equal(character.replaceCount, 0);
});

test('enhancement template normalization rejects invalid containers, records, metadata, durations, and effects', () => {
  const { enhancements, character } = createHarness();
  const record = {
    id: 'template-1',
    duration: { kind: 'permanent' },
    effects: [{ type: 'modifier', target: STRENGTH, operation: 'add', amount: fixed(1) }],
  };
  const invalidContainers: unknown[] = [{}, 'templates', 1, true];
  const invalidRecords: unknown[] = [
    null,
    [],
    'template',
    {},
    { ...record, id: '' },
    { ...record, id: '   ' },
    { ...record, id: 1 },
    { ...record, name: '' },
    { ...record, name: 1 },
    { ...record, sourceText: '   ' },
    { ...record, sourceText: false },
    { ...record, extra: true },
    { ...record, duration: undefined },
    { ...record, duration: null },
    { ...record, duration: 'permanent' },
    { ...record, duration: { kind: 'sometimes' } },
    { ...record, duration: { kind: null } },
    { ...record, duration: { kind: 'permanent', extra: true } },
    { ...record, effects: undefined },
    { ...record, effects: null },
    { ...record, effects: [] },
    { ...record, effects: [null] },
    { ...record, effects: [[]] },
    { ...record, effects: [{}] },
    { ...record, effects: [{ ...record.effects[0], type: 'resource_change' }] },
    { ...record, effects: [{ ...record.effects[0], target: 'missing.scalar' }] },
    { ...record, effects: [{ ...record.effects[0], target: { kind: 'selected_target', extra: true } }] },
    { ...record, effects: [{ ...record.effects[0], target: null }] },
    { ...record, effects: [{ ...record.effects[0], operation: 'multiply' }] },
    { ...record, effects: [{ ...record.effects[0], operation: null }] },
    { ...record, effects: [{ ...record.effects[0], extra: true }] },
    { ...record, effects: [{ ...record.effects[0], amount: null }] },
    { ...record, effects: [{ ...record.effects[0], amount: {} }] },
    { ...record, effects: [{ ...record.effects[0], amount: { kind: 1 } }] },
    { ...record, effects: [{ ...record.effects[0], amount: { kind: 'unknown' } }] },
    { ...record, effects: [{ ...record.effects[0], amount: { kind: 'fixed', value: Number.NaN } }] },
    { ...record, effects: [{ ...record.effects[0], amount: { kind: 'fixed', value: 1, extra: true } }] },
    { ...record, effects: [{ ...record.effects[0], amount: { kind: 'dice', count: 0, dieSize: 6 } }] },
    { ...record, effects: [{ ...record.effects[0], amount: { kind: 'dice', count: 1.5, dieSize: 6 } }] },
    { ...record, effects: [{ ...record.effects[0], amount: { kind: 'dice', count: Number.POSITIVE_INFINITY, dieSize: 6 } }] },
    { ...record, effects: [{ ...record.effects[0], amount: { kind: 'dice', count: 1, dieSize: 5 } }] },
    { ...record, effects: [{ ...record.effects[0], amount: { kind: 'dice', count: 1, dieSize: '6' } }] },
    { ...record, effects: [{ ...record.effects[0], amount: { kind: 'dice', count: 1, dieSize: 6, extra: true } }] },
    { ...record, effects: [{ ...record.effects[0], operation: 'set', amount: { kind: 'dice', count: 1, dieSize: 6 } }] },
    { ...record, effects: [{ ...record.effects[0], operation: 'set', amount: { kind: 'scalar_lookup', target: PROFICIENCY } }] },
    { ...record, effects: [{ ...record.effects[0], amount: { kind: 'scalar_lookup', target: 'missing.scalar' } }] },
    { ...record, effects: [{ ...record.effects[0], amount: { kind: 'scalar_lookup', target: CharacterScalarDefinition.EXPERIENCE_MODIFIER.key } }] },
    { ...record, effects: [{ ...record.effects[0], amount: { kind: 'scalar_lookup' } }] },
    { ...record, effects: [{ ...record.effects[0], amount: { kind: 'scalar_lookup', target: PROFICIENCY, extra: true } }] },
  ];

  for (const invalid of invalidContainers) {
    assert.throws(() => enhancements.normalizeEnhancementTemplateRecords(invalid));
  }
  for (const invalid of invalidRecords) {
    assert.throws(() => enhancements.normalizeEnhancementTemplateRecords([invalid]));
  }
  assert.throws(() => enhancements.normalizeEnhancementTemplateRecords([record, record]), /duplicate/i);
  assert.equal(character.replaceCount, 0);
});

test('request-template translation creates strict exact-profile requests and rejects unsupported input', () => {
  const { enhancements } = createHarness();
  const requests = enhancements.createRequestsFromEnhancementRequestTemplates([{
    id: 'experience-template',
    prompt: 'Choose an Experience',
    input: { kind: 'experience', required: true },
    enhancement: {
      duration: { kind: 'permanent' },
      effects: [{ type: 'modifier', target: CharacterScalarDefinition.EXPERIENCE_MODIFIER.key, operation: 'add', amount: fixed(1) }],
    },
  }], { sourceKind: 'feature', sourceId: 'feature-1', profileId: PRIMARY });

  assert.equal(requests.length, 1);
  assert.equal(requests[0].profileId, PRIMARY);
  assert.equal(requests[0].requestKind, 'experience-bonus');
  assert.deepEqual(enhancements.createRequestsFromEnhancementRequestTemplates({}, {
    sourceKind: 'feature', sourceId: 'feature-1', profileId: PRIMARY,
  }), []);
});

test('enhancement boundary strictly validates request variants and unresolved resolution input', () => {
  const { enhancements, storage, character } = createHarness();
  const invalidRequests: DerivedDataRequest[][] = [
    [request({ id: '' })],
    [request({ profileId: 'missing' })],
    [request({ id: 'duplicate' }), request({ id: 'duplicate' })],
    [request({ operation: 'multiply' as DerivedDataRequest['operation'] })],
    [request({ duration: 'sometimes' as DerivedDataRequest['duration'] })],
    [request({ amount: { kind: 'unknown' } as DerivedDataRequest['amount'] })],
    [request({ target: 'missing.scalar' as CharacterScalarKey })],
    [request({ resolution: 'resolved' as unknown as Record<string, unknown> })],
    [request({ operation: 'set', amount: { kind: 'dice', count: 1, dieSize: 6 } })],
    [request({ target: undefined, amount: { kind: 'dice', count: 0, dieSize: 6 } })],
    [request({ target: undefined, amount: { kind: 'dice', count: 1, dieSize: 5 as 6 } })],
    [{ ...request(), managerSpecific: true } as DerivedDataRequest],
  ];
  for (const requests of invalidRequests) {
    assert.throws(() => storage.replaceAllRequests(requests));
  }
  assert.equal(character.replaceCount, 0);

  storage.replaceAllRequests([
    request({ id: 'dice', target: undefined, amount: { kind: 'dice', count: 1, dieSize: 6 } }),
    request({
      id: 'lookup',
      target: undefined,
      amount: { kind: 'scalar_lookup', target: PROFICIENCY },
    }),
  ]);
  assert.deepEqual(enhancements.getPendingRequests().map((entry) => entry.id), ['dice', 'lookup']);
  enhancements.addRequest(request({
    id: 'incomplete',
    target: undefined,
    operation: undefined,
    amount: undefined,
    duration: undefined,
  }));
  assert.throws(() => enhancements.resolveRequest('incomplete', {}), /cannot be resolved/i);
});

test('template translation rejects malformed structures and accepts non-modifier filtering and persistent aliases', () => {
  const { enhancements } = createHarness();
  const source = { sourceKind: 'feature', sourceId: 'feature-1', profileId: PRIMARY };
  const malformedRecords: unknown[] = [
    [null],
    [{ id: 'missing-duration', effects: [] }],
    [{ id: 'missing-effects', duration: 'permanent' }],
    [{ id: 'bad-operation', duration: 'permanent', effects: [{
      type: 'modifier', target: STRENGTH, operation: 'multiply', amount: fixed(1),
    }] }],
    [{ id: 'missing-amount', duration: 'permanent', effects: [{
      type: 'modifier', target: STRENGTH, operation: 'add',
    }] }],
    [{ id: 'set-lookup', duration: 'permanent', effects: [{
      type: 'modifier', target: STRENGTH, operation: 'set', amount: { kind: 'scalar_lookup', target: PROFICIENCY },
    }] }],
  ];
  for (const records of malformedRecords) {
    assert.throws(() => enhancements.createContributionsFromEnhancementRecords(records, source));
  }

  assert.deepEqual(enhancements.createContributionsFromEnhancementRecords([{
    id: 'filtered',
    duration: { kind: 'persistent' },
    effects: [{ type: 'resource_change' }],
  }], source), []);

  const malformedRequests: unknown[] = [
    [null],
    [{ id: 'source-profile', profile: { scope: 'sourceProfile' } }],
    [{ id: 'unsupported', input: { kind: 'text' }, enhancement: {} }],
    [{ id: 'missing-enhancement', input: { kind: 'experience' } }],
  ];
  for (const templates of malformedRequests) {
    assert.throws(() => enhancements.createRequestsFromEnhancementRequestTemplates(templates, source));
  }
  const defaulted = enhancements.createRequestsFromEnhancementRequestTemplates([{
    id: 'defaulted',
    input: { kind: 'experience' },
    enhancement: { duration: 'until_removed' },
  }], source);
  assert.equal(defaulted[0].bonusAmount, 1);
  assert.equal(defaulted[0].prompt, undefined);
});

test('constructor rejects malformed owner snapshots before registering event behavior', () => {
  const create = (profiles: CharacterBaseScalarProfileSnapshot[]) => new DerivedDataManager({
    eventBus: new FakeEventBus(),
    characterManager: new FakeCharacterStorage(),
    baseScalarSource: new FakeBaseScalarSource(profiles),
  });
  assert.throws(() => create([
    ...createBaseProfiles(),
    { ...createBaseProfiles()[0] },
  ]), /duplicate.*profile/i);
  assert.throws(() => create([{
    profileId: PRIMARY,
    profileKind: '',
    values: new Map([[STRENGTH, 1]]),
  }]), /kind.*required/i);
  assert.throws(() => create([{
    profileId: PRIMARY,
    profileKind: 'character',
    values: new Map([[STRENGTH, Number.POSITIVE_INFINITY]]),
  }]), /finite/i);
});

test('primary leveling scalar-step replay is ordered, scoped, atomic and rolls back without erasing other owners', () => {
  const { enhancements, storage, derived, character, events } = createHarness();
  const definition = { source: { sourceKind: 'leveling' as const, sourceId: 'class:sentinel' }, profileId: PRIMARY,
    optionId: 'momentum', requestIds: ['step:z', 'step:a'], choices: [{ id: 'step', label: 'Step', target: STRENGTH,
      catalogId: 'momentum', direction: 1 as const, catalogValues: [{ value: 2, label: 'd2' }, { value: 4, label: 'd4' }, { value: 6, label: 'd6' }] }] };
  storage.replaceAllRequests([request({ id: 'step:a', sourceKind: 'leveling', sourceId: 'later', profileId: PRIMARY,
    requestKind: 'scalar-step', targetDomain: 'scalars', status: 'resolved', resolution: { kind: 'scalar_step', choiceId: 'step' }, optionId: 'momentum', appliedAtLevel: 5 }),
    request({ id: 'step:z', sourceKind: 'leveling', sourceId: 'earlier', profileId: PRIMARY,
      requestKind: 'scalar-step', targetDomain: 'scalars', status: 'resolved', resolution: { kind: 'scalar_step', choiceId: 'step' }, optionId: 'momentum', appliedAtLevel: 2 })]);
  const companion = { ...contribution({ id: 'companion-step', profileId: SECONDARY }), sourceKind: 'subclassFoundation', requestKind: 'scalar-step', sourceSystem: 'class-feature' };
  const ordinary = { ...contribution({ id: 'ordinary-level', target: EVASION }), sourceKind: 'leveling' };
  storage.replaceAllContributions([companion, ordinary]);
  enhancements.reconcileScalarStepRequestBatches([definition], ['leveling']);
  assert.equal(derived.getDerivedScalarValue(STRENGTH, PRIMARY), 6);
  const scalar = enhancements.getSnapshot().contributions.find((entry) => 'requestKind' in entry && entry.sourceKind === 'leveling');
  assert.equal(scalar?.appliedAtLevel, 5);
  const before = enhancements.getSnapshot();
  for (const scopes of [[], ['unknown'], undefined]) {
    assert.throws(() => enhancements.reconcileScalarStepRequestBatches([definition], scopes as never));
    assert.deepEqual(enhancements.getSnapshot(), before);
  }
  const writes = character.replaceCount;
  enhancements.reconcileScalarStepRequestBatches([definition], ['leveling']);
  assert.equal(character.replaceCount, writes);
  enhancements.reconcileScalarStepRequestBatches([], ['subclassCard']);
  assert.equal(derived.getDerivedScalarValue(STRENGTH), 6);
  enhancements.reconcileScalarStepRequestBatches([{ ...definition, requestIds: ['step:z'] }], ['leveling']);
  assert.equal(derived.getDerivedScalarValue(STRENGTH), 4);
  assert.equal(enhancements.getSnapshot().contributions.find((entry) => entry.sourceKind === 'leveling' && 'requestKind' in entry)?.appliedAtLevel, 2);
  enhancements.reconcileScalarStepRequestBatches([], ['leveling']);
  assert.equal(derived.getDerivedScalarValue(STRENGTH), 2);
  assert.deepEqual(enhancements.getSnapshot().contributions, [companion, ordinary]);
  enhancements.reconcileScalarStepRequestBatches([]);
  assert.deepEqual(enhancements.getSnapshot().contributions, [ordinary]);
});

test('scoped contribution batches validate atomically, preserve requests/other owners and publish one commit', () => {
  const { enhancements, storage, character } = createHarness();
  const scope = { sourceKind: 'equipment', sourceSystem: 'equipment-passive' };
  const pending = request({ sourceKind: 'equipment', sourceId: 'blade' });
  storage.replaceAllRequests([pending]);
  const unrelated = contribution({ id: 'ordinary', sourceKind: 'equipment', sourceSystem: 'action' });
  const old = contribution({ id: 'old', ...scope });
  storage.replaceAllContributions([unrelated, old]);
  const next = { ...contribution({ id: 'next', sourceId: 'blade', ...scope }), target: EVASION };
  const batch = { sourceKind: scope.sourceKind, sourceId: 'blade', contributions: [next] };
  const writes = character.replaceCount;
  enhancements.reconcileSourceContributionBatches(scope, [batch]);
  assert.equal(character.replaceCount, writes + 1);
  assert.deepEqual(enhancements.getSnapshot().requests, [pending]);
  assert.deepEqual(enhancements.getSnapshot().contributions, [unrelated, next]);
  enhancements.reconcileSourceContributionBatches(scope, [batch]);
  assert.equal(character.replaceCount, writes + 1);
  const before = enhancements.getSnapshot();
  for (const bad of [
    [batch, batch],
    [{ ...batch, sourceKind: 'other' }],
    [{ ...batch, contributions: [{ ...next, sourceId: 'other' }] }],
    [{ ...batch, contributions: [{ ...next, sourceSystem: 'other' }] }],
    [{ ...batch, contributions: [{ ...next, profileId: 'missing' }] }],
    [{ ...batch, contributions: [{ ...next, target: 'invented' }] }],
  ]) {
    assert.throws(() => enhancements.reconcileSourceContributionBatches(scope, bad as never));
    assert.deepEqual(enhancements.getSnapshot(), before);
  }
  assert.throws(() => enhancements.reconcileSourceContributionBatches({ ...scope, sourceSystem: '' }, []));
  enhancements.reconcileSourceContributionBatches(scope, []);
  assert.deepEqual(enhancements.getSnapshot().contributions, [unrelated]);
  assert.deepEqual(enhancements.getSnapshot().requests, [pending]);
});
test('C7 safe inspection preserves scoped/legacy fields without creating unconditional or partial execution',()=>{const {enhancements,character}=createHarness();const records=[{id:'scoped',duration:{kind:'while_equipped'},target:{scope:'target',range:'Melee'},effects:[{type:'modifier',target:'combat.damage',scope:'primary_weapon_attack',operation:'add',amount:fixed(2)}]},{id:'compound',duration:{kind:'until_next_rest'},effects:[{type:'resource_change',target:'resource.hope',operation:'add',amount:fixed(1)},{type:'roll_rule',rule:'upgrade_success_to_critical'}]}];const plan=enhancements.inspectEnhancementTemplateRecords(records);assert.deepEqual(plan.records,records);assert.deepEqual(plan.inspectionOnlyRecords,records);assert.deepEqual(plan.scalarRecords,[]);assert.deepEqual(plan.resourceChanges,[]);assert.deepEqual(plan.itemUseRecords,[]);assert.equal(character.replaceCount,0);});
test('C7 alternate physical override and absent inherited type survive typed inspection alongside exact movement pairs',()=>{const {enhancements}=createHarness();const records=[{id:'weapon',effects:[{type:'alternate_profile',traitId:'agility',range:'Melee',damage:{die:'d8+6',type:'physical'}},{type:'resource_cost',resource:'stress',amount:1},{type:'extra_target',count:1,scope:'within_weapon_range'},{type:'move',subject:'target',toRange:'Melee',forced:true}]},{id:'inherit',effects:[{type:'alternate_profile',traitId:'instinct',range:'Far',damage:{die:'d6+3'}},{type:'move',subject:'targets',toRange:'Close',forced:true}]}];const plan=enhancements.inspectEnhancementTemplateRecords(records);assert.deepEqual(plan.records,records);assert.equal(Reflect.has(plan.records[1].effects[0].damage,'type'),false);for(const [subject,toRange]of [['target','Close'],['targets','Melee']])assert.throws(()=>enhancements.inspectEnhancementTemplateRecords([{id:'bad',effects:[{type:'move',subject,toRange,forced:true}]}]));});
test('C7 persistent owned allowance stays distinct from manual persistent scalar and direct item resources',()=>{const {enhancements}=createHarness();const plan=enhancements.inspectEnhancementTemplateRecords([{id:'owned',duration:{kind:'persistent'},effects:[{type:'allowance',capability:'domain_card_selection',count:1}]},{id:'condition',duration:{kind:'persistent'},target:{scope:'self'},effects:[{type:'modifier',target:EVASION,operation:'subtract',amount:fixed(1)}]},{id:'direct',effects:[{type:'resource_change',target:'resource.current_stress',operation:'subtract',amount:fixed(1)}]}]);assert.equal(plan.allowances[0].duration.kind,'persistent');assert.equal(plan.records[0].duration.kind,'persistent');assert.deepEqual(plan.scalarRecords,[]);assert.equal(plan.inspectionOnlyRecords.length,1);assert.equal(plan.resourceChanges.length,1);assert.equal(plan.itemUseRecords.length,1);});
test('C7 unresolved scalar templates and unsupported allowance applicability remain whole manual until an owner resolves them',()=>{const {enhancements}=createHarness();const records=[{id:'selection',duration:{kind:'permanent'},effects:[{type:'modifier',target:{kind:'selected_target'},operation:'add',amount:fixed(1)}]},{id:'record-definition',duration:{kind:'until_next_rest'},effects:[{type:'modifier',target:'experience.modifier',operation:'add',amount:fixed(1)}]},{id:'companion-allowance',duration:{kind:'persistent'},profile:{scope:'profileKind',profileKind:'companion'},effects:[{type:'allowance',capability:'domain_card_selection',count:1}]}];const plan=enhancements.inspectEnhancementTemplateRecords(records);assert.deepEqual(plan.scalarRecords,[]);assert.deepEqual(plan.itemUseRecords,[]);assert.deepEqual(plan.allowances,[]);assert.deepEqual(plan.inspectionOnlyRecords,records);assert.ok(enhancements.normalizeEnhancementTemplateRecords(records.slice(0,2)));});
test('C7 inspection rejects malformed manual declarations atomically and preserves eligible other-owner profile applicability',()=>{
 const {enhancements,character}=createHarness();const valid={id:'valid',duration:{kind:'while_equipped'},profile:{scope:'sourceProfile'},effects:[{type:'modifier',target:EVASION,operation:'add',amount:fixed(1)}]};
 assert.deepEqual(enhancements.inspectEnhancementTemplateRecords([valid]).scalarRecords,[valid]);
 const invalid=[
 {type:'alternate_profile',traitId:'agility',range:'Melee',damage:{die:'0d6'}},
 {type:'alternate_profile',traitId:'agility',range:'Melee',damage:{die:'d6',type:'unknown'}},
 {type:'alternate_profile',traitId:'agility',range:'unknown',damage:{die:'d6'}},
 {type:'resource_cost',resource:'hope',amount:1}, {type:'resource_cost',resource:'stress',amount:0},
 {type:'extra_target',count:1,scope:'target_radius'}, {type:'extra_target',count:0,scope:'within_weapon_range'},
 {type:'move',subject:'target',toRange:'Melee',forced:false},
 {type:'modifier',target:EVASION,scope:'primary_weapon_attack',operation:'add',amount:fixed(1)},
 {type:'resource_change',target:'resource.hope',operation:'add',amount:{kind:'scalar_lookup',target:EVASION}},
 {type:'roll_rule',rule:'unknown'}, {type:'roll_rule',rule:'upgrade_success_to_critical',handling:'automatic'},
 ];
 for(const effect of invalid){const rows=[valid,{id:'invalid',effects:[effect]}],before=structuredClone(rows);assert.throws(()=>enhancements.inspectEnhancementTemplateRecords(rows));assert.deepEqual(rows,before);}
 assert.throws(()=>enhancements.inspectEnhancementTemplateRecords([valid,valid]),/duplicate/i);
 for(const trigger of [{timing:'on_next',event:'trait_roll'},{timing:'on_use',event:'attack'},{timing:'activated',event:'attack'}]){const plan=enhancements.inspectEnhancementTemplateRecords([{...valid,trigger}]);assert.deepEqual(plan.scalarRecords,[]);assert.deepEqual(plan.itemUseRecords,[]);assert.equal(plan.inspectionOnlyRecords.length,1);}
 assert.equal(character.replaceCount,0);
});
test('C8A shared feature amount grammar does not widen the strict C7 dice count contract',()=>{const {enhancements}=createHarness();const amount={kind:'dice',count:Number.MAX_SAFE_INTEGER+1,dieSize:6};assert.throws(()=>enhancements.inspectEnhancementTemplateRecords([{id:'unsafe',effects:[{type:'resource_change',target:'resource.hope',operation:'add',amount}]}]),/safe|count/i);});

test('inspected template verbatim codec preserves exact source metadata and strict failures with legacy defaults unchanged',async()=>{
  const {normalizeInspectedEnhancementTemplateRecords:read}=await import('../../../src/app/enhancements/enhancementTemplateCodec.ts');
  const raw={id:'e',name:' Name ',sourceText:' Source\r\n ',duration:{kind:'persistent'},effects:[{type:'modifier',target:'combat.evasion',operation:'add',amount:{kind:'fixed',value:0}}]};
  assert.equal(read([raw])[0].sourceText,'Source');
  assert.deepEqual(read([raw],'verbatim'),[raw]);
  assert.throws(()=>read([{...raw,effects:[{...raw.effects[0],amount:{kind:'fixed',value:0,extra:1}}]}],'verbatim'));
});

test('canonical modifier boundary accepts every shared singleton and supported die size and rejects legacy mixtures', () => {
  const { enhancements, character } = createHarness();
  const normalize = (effect: unknown) => enhancements.normalizeEnhancementTemplateRecords([
    { id: 'modifier', duration: { kind: 'permanent' }, effects: [effect] },
  ]);
  for (const definition of CharacterScalarDefinition.singletonDefinitions) {
    for (const operation of ['add', 'subtract', 'set']) {
      const effect = { type: 'modifier', target: definition.key, operation, amount: { kind: 'fixed', value: 2 } };
      assert.deepEqual(normalize(effect)?.[0].effects[0], effect);
    }
  }
  for (const dieSize of [4, 6, 8, 10, 12, 20]) {
    const effect = { type: 'modifier', target: STRENGTH, operation: 'subtract', amount: { kind: 'dice', count: 2, dieSize } };
    assert.deepEqual(normalize(effect)?.[0].effects[0], effect);
  }
  const fixedEffect = { type: 'modifier', target: STRENGTH, operation: 'add', amount: { kind: 'fixed', value: 2 } };
  for (const invalid of [
    { type: 'modifier', stat: 'damage', value: 2 },
    { ...fixedEffect, stat: 'damage', value: 2 },
    { type: 'modifier', stat: 'damage' },
    { type: 'modifier', value: 2 },
    { type: 'modifier', target: STRENGTH, operation: 'add' },
    { type: 'modifier', target: STRENGTH, amount: fixedEffect.amount },
    { ...fixedEffect, amount: { kind: 'dice', count: -1, dieSize: 6 } },
  ]) assert.throws(() => normalize(invalid));
  assert.equal(character.replaceCount, 0);
});
