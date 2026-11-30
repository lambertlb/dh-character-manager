import test from 'node:test';
import assert from 'node:assert/strict';

import { TraitsManager } from '../../../src/app/managers/TraitsManager.ts';
import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import type {
  CharacterAdvancementState,
  CharacterScalarKey,
  CharacterState,
  CharacterTraitId,
  CharacterTraitState,
  DerivedDataProfileSnapshot,
  DerivedDataRequest,
  DerivedDataState,
  DerivedScalarBreakdown,
  EnhancementEntry,
  ICharacterStorageManager,
  IDerivedDataManager,
  IEnhancementManager,
  ITraitsManager,
  PersistedEnhancementContribution,
} from '../../../src/app/types.ts';

const TRAIT_KEYS = {
  agility: CharacterScalarDefinition.TRAIT_AGILITY.key,
  strength: CharacterScalarDefinition.TRAIT_STRENGTH.key,
  finesse: CharacterScalarDefinition.TRAIT_FINESSE.key,
  instinct: CharacterScalarDefinition.TRAIT_INSTINCT.key,
  presence: CharacterScalarDefinition.TRAIT_PRESENCE.key,
  knowledge: CharacterScalarDefinition.TRAIT_KNOWLEDGE.key,
} satisfies Record<CharacterTraitId, CharacterScalarKey>;

const ZERO_TRAITS: CharacterTraitState = {
  agility: 0,
  strength: 0,
  finesse: 0,
  instinct: 0,
  presence: 0,
  knowledge: 0,
};

const LEGAL_TRAITS: CharacterTraitState = {
  agility: 2,
  strength: -1,
  finesse: 1,
  instinct: 0,
  presence: 1,
  knowledge: 0,
};

function createAdvancementState(level = 1): CharacterAdvancementState {
  return {
    level,
    tierStates: {
      2: { tier: 2, unlocked: level >= 2, optionStates: {} },
      3: { tier: 3, unlocked: level >= 5, optionStates: {} },
      4: { tier: 4, unlocked: level >= 8, optionStates: {} },
    },
    companionTraining: { selections: [] },
    history: [],
    multiclass: { availableSlots: 0, claimedSlots: 0, claims: [] },
  };
}

function request(overrides: Partial<DerivedDataRequest> = {}): DerivedDataRequest {
  return {
    id: 'request:traits:1',
    sourceKind: 'advancement',
    sourceId: 'tier-2:trait-bonus',
    profileId: 'primary',
    appliedAtLevel: 2,
    requestKind: 'trait-bonus',
    status: 'pending',
    targetDomain: 'trait',
    resolution: null,
    ...overrides,
  };
}

function contribution(
  traitId: CharacterTraitId,
  overrides: Partial<PersistedEnhancementContribution> = {},
): PersistedEnhancementContribution {
  return {
    id: `contrib:${traitId}`,
    sourceKind: 'equipment',
    sourceId: 'boots:swift',
    profileId: 'primary',
    target: TRAIT_KEYS[traitId],
    operation: 'add',
    amount: { kind: 'fixed', value: 1 },
    duration: 'until_removed',
    ...overrides,
  };
}

class FakeCharacterManager {
  readonly values = new Map<CharacterScalarKey, number>(
    Object.entries(TRAIT_KEYS).map(([traitId, key]) => [key, ZERO_TRAITS[traitId as CharacterTraitId]]),
  );
  advancement = createAdvancementState();
  classId: string | undefined = 'guardian';
  setCalls: Array<{
    profileId: string;
    values: Array<{ key: CharacterScalarKey; value: number }>;
  }> = [];

  getSnapshot(): CharacterState {
    return {
      document: {
        runtime: {
          profiles: [{
            id: 'primary',
            kind: 'character',
            label: 'Primary',
            baseValues: Object.fromEntries(this.values),
          }],
        },
      },
    } as unknown as CharacterState;
  }

  getBaseScalarValue(key: CharacterScalarKey, profileId = 'primary'): number {
    assert.equal(typeof profileId, 'string');
    const value = this.values.get(key);
    if (value === undefined) throw new Error(`Unknown key ${key}`);
    return value;
  }

  setBaseScalarValues(
    profileId: string,
    values: readonly { key: CharacterScalarKey; value: number }[],
  ): CharacterState {
    this.setCalls.push({ profileId, values: structuredClone(values) });
    for (const entry of values) this.values.set(entry.key, entry.value);
    return this.getSnapshot();
  }

  getAdvancementState(): CharacterAdvancementState {
    return structuredClone(this.advancement);
  }

  getClassState() {
    return {
      primary: { slot: 'primary' as const, source: 'base' as const, classId: this.classId },
      secondary: { slot: 'secondary' as const, source: 'multiclass' as const, enabled: false },
    };
  }
}

test('TraitsManager exposes every ITraitsManager member', () => {
  const { manager } = createHarness();
  const members: Array<keyof ITraitsManager> = [
    'getBaseTraits',
    'getTraitBreakdown',
    'getBaseTraitValidation',
    'getClassSuggestedTraits',
    'getPendingTraitBonusRequests',
    'getActiveTraitBonusRequest',
    'getActiveTraitBonusSelections',
    'isTraitBonusTraitEligible',
    'setBaseTrait',
    'applyClassSuggestions',
    'toggleTraitBonusSelection',
    'applyPendingTraitBonusRequest',
  ];

  assert.deepEqual(members.map((member) => typeof manager[member]), members.map(() => 'function'));
});

class FakeEnhancementManager {
  requests: DerivedDataRequest[] = [];
  contributions: EnhancementEntry[] = [];
  resolveCalls: Array<{ requestId: string; contributions: PersistedEnhancementContribution[] }> = [];
  resolveError: Error | null = null;

  getSnapshot(): DerivedDataState {
    return structuredClone({ requests: this.requests, contributions: this.contributions });
  }

  getPendingRequests(): DerivedDataRequest[] {
    return structuredClone(this.requests.filter((entry) => entry.status === 'pending'));
  }

  getContribution(id: string): EnhancementEntry | null {
    return structuredClone(this.contributions.find((entry) => entry.id === id) ?? null);
  }

  resolveRequestWithSelections(
    requestId: string,
    selections: readonly { selectionId: string; target: CharacterScalarKey }[],
  ): DerivedDataState {
    const request = this.requests.find((entry) => entry.id === requestId);
    const contributions: PersistedEnhancementContribution[] = request ? selections.map((selection) => ({
      id: `resolved:${requestId}:${selection.selectionId}`,
      sourceKind: request.sourceKind,
      sourceId: requestId,
      profileId: request.profileId,
      appliedAtLevel: request.appliedAtLevel,
      target: selection.target,
      operation: request.operation ?? 'add',
      amount: request.amount?.kind === 'fixed' ? request.amount : { kind: 'fixed', value: 1 },
      duration: request.duration ?? 'permanent',
      requestId,
    })) : [];
    this.resolveCalls.push({ requestId, contributions: structuredClone(contributions) });
    if (this.resolveError) throw this.resolveError;
    if (!request) return this.getSnapshot();
    this.requests = this.requests.filter((entry) => entry.id !== requestId);
    const ids = new Set(contributions.map((entry) => entry.id));
    this.contributions = [
      ...this.contributions.filter((entry) => !ids.has(entry.id)),
      ...structuredClone(contributions),
    ];
    return this.getSnapshot();
  }
}

class FakeDerivedDataManager implements IDerivedDataManager {
  readonly #character: FakeCharacterManager;
  readonly #enhancements: FakeEnhancementManager;

  constructor(
    character: FakeCharacterManager,
    enhancements: FakeEnhancementManager,
  ) {
    this.#character = character;
    this.#enhancements = enhancements;
  }

  getSnapshot(profileId: string): DerivedDataProfileSnapshot {
    return { profileId, profileKind: 'character', values: new Map() };
  }

  getSnapshots(): DerivedDataProfileSnapshot[] {
    return [this.getSnapshot('primary')];
  }

  getDerivedScalarValue(key: CharacterScalarKey, profileId = 'primary'): number {
    return this.getScalarBreakdown(key, profileId).effectiveValue;
  }

  getScalarBreakdown(key: CharacterScalarKey, profileId = 'primary'): DerivedScalarBreakdown {
    const baseValue = this.#character.getBaseScalarValue(key, profileId);
    const contributions = this.#enhancements.contributions.filter((entry): entry is PersistedEnhancementContribution => (
      'target' in entry && entry.target === key && entry.profileId === profileId
    ));
    const set = contributions.find((entry) => entry.operation === 'set');
    const effectiveValue = contributions.reduce((value, entry) => {
      if (entry.operation === 'set') return value;
      return value + (entry.operation === 'subtract' ? -entry.amount.value : entry.amount.value);
    }, set?.amount.value ?? baseValue);
    return {
      key,
      profileId,
      baseValue,
      effectiveValue,
      contributions: contributions.map((entry) => ({
        contributionId: entry.id,
        sourceKind: entry.sourceKind,
        sourceId: entry.sourceId,
        operation: entry.operation,
        amount: structuredClone(entry.amount),
      })),
    };
  }
}

function createHarness(options: {
  suggestions?: Partial<CharacterTraitState> | null;
  pack?: Record<string, unknown> | null;
} = {}): {
  manager: ITraitsManager;
  character: FakeCharacterManager;
  enhancements: FakeEnhancementManager;
} {
  const character = new FakeCharacterManager();
  const enhancements = new FakeEnhancementManager();
  const derived = new FakeDerivedDataManager(character, enhancements);
  const manager: ITraitsManager = new TraitsManager({
    characterManager: character as unknown as ICharacterStorageManager,
    derivedDataManager: derived,
    enhancementManager: enhancements as unknown as IEnhancementManager,
    levelingManager: {
      getCurrentTier: () => character.advancement.level >= 8
        ? 4
        : character.advancement.level >= 5
          ? 3
          : character.advancement.level >= 2 ? 2 : 1,
    },
    resolveActivePackData: () => options.pack ?? null,
    ...(Object.hasOwn(options, 'suggestions')
      ? { resolveSuggestedTraits: () => options.suggestions ?? null }
      : {}),
  });
  return { manager, character, enhancements };
}

test('base reads use every generated trait key and return a fresh typed state', () => {
  const { manager, character } = createHarness();
  character.values.set(TRAIT_KEYS.agility, 2);
  character.values.set(TRAIT_KEYS.knowledge, -1);
  const first = manager.getBaseTraits();
  assert.deepEqual(first, { ...ZERO_TRAITS, agility: 2, knowledge: -1 });
  first.agility = 99;
  assert.equal(manager.getBaseTraits().agility, 2);
  assert.equal(character.setCalls.length, 0);
});

test('completion follows the trait owner legal-spread transition in both directions', () => {
  const { manager } = createHarness();
  assert.deepEqual(manager.missingRequirementIds, ['traits.starting-spread']);
  assert.equal(manager.hasMissingInformation, true);

  for (const [traitId, value] of Object.entries(LEGAL_TRAITS)) {
    manager.setBaseTrait(traitId as CharacterTraitId, value);
  }
  assert.deepEqual(manager.missingRequirementIds, []);
  assert.equal(manager.hasMissingInformation, false);

  manager.setBaseTrait('agility', 1);
  assert.deepEqual(manager.missingRequirementIds, ['traits.starting-spread']);
});

test('completion stays with Traits until every canonical pending trait grant is resolved', () => {
  const { manager, character, enhancements } = createHarness();
  character.advancement = createAdvancementState(8);
  for (const [traitId, value] of Object.entries(LEGAL_TRAITS)) {
    character.values.set(TRAIT_KEYS[traitId as CharacterTraitId], value);
  }
  enhancements.requests = [2, 5, 8].map((level) => request({
    id: `request:tier-${level}:trait-bonus:1`,
    sourceId: `tier-${level}:trait-bonus`,
    appliedAtLevel: level,
  }));

  assert.deepEqual(manager.missingRequirementIds, ['traits.pending-grants']);
  assert.equal(manager.hasMissingInformation, true);

  for (const remainingRequestCount of [2, 1, 0]) {
    manager.toggleTraitBonusSelection('agility');
    manager.toggleTraitBonusSelection('strength');
    manager.applyPendingTraitBonusRequest();
    assert.equal(manager.getPendingTraitBonusRequests().length, remainingRequestCount);
    assert.deepEqual(
      manager.missingRequirementIds,
      remainingRequestCount > 0 ? ['traits.pending-grants'] : [],
    );
  }

  assert.equal(manager.hasMissingInformation, false);
  character.values.set(TRAIT_KEYS.agility, 1);
  assert.deepEqual(manager.missingRequirementIds, ['traits.starting-spread']);
});

test('direct edits normalize values and issue one exact-primary generated-key batch without spread locking', () => {
  const { manager, character } = createHarness();
  const updated = manager.setBaseTrait('agility', 2.9);
  assert.equal(updated.agility, 2);
  assert.equal(character.setCalls.length, 1);
  assert.equal(character.setCalls[0].profileId, 'primary');
  assert.deepEqual(character.setCalls[0].values.map((entry) => entry.key), Object.values(TRAIT_KEYS));
  manager.setBaseTrait('agility', 2);
  assert.equal(manager.setBaseTrait('strength', Number.NaN).strength, 0);
  assert.equal(character.setCalls.length, 1);
});

test('spread validation reports both legal and temporarily invalid assignments without changing either', () => {
  const { manager, character } = createHarness();
  for (const [traitId, value] of Object.entries(LEGAL_TRAITS)) {
    character.values.set(TRAIT_KEYS[traitId as CharacterTraitId], value);
  }
  assert.deepEqual(manager.getBaseTraitValidation(), {
    isValid: true,
    currentValues: [-1, 0, 0, 1, 1, 2],
    expectedValues: [-1, 0, 0, 1, 1, 2],
    message: 'Base spread is valid.',
  });
  character.values.set(TRAIT_KEYS.strength, 2);
  assert.deepEqual(manager.getBaseTraitValidation(), {
    isValid: false,
    currentValues: [0, 0, 1, 1, 2, 2],
    expectedValues: [-1, 0, 0, 1, 1, 2],
    message: 'Base spread must sort to -1, 0, 0, 1, 1, 2. Current values sort to 0, 0, 1, 1, 2, 2. You can keep editing until the spread is corrected.',
  });
  assert.equal(character.setCalls.length, 0);
});

test('complete class suggestions normalize and atomically overwrite all base traits', () => {
  const { manager, character } = createHarness({
    suggestions: { agility: 2.8, strength: -1, finesse: 1, instinct: 0, presence: 1, knowledge: 0 },
  });
  assert.deepEqual(manager.getClassSuggestedTraits(), LEGAL_TRAITS);
  assert.deepEqual(manager.applyClassSuggestions(), LEGAL_TRAITS);
  assert.equal(character.setCalls.length, 1);
  assert.deepEqual(character.setCalls[0].values.map((entry) => entry.value), [2, -1, 1, 0, 1, 0]);
});

test('missing or incomplete class suggestions are optional no-ops', () => {
  const absent = createHarness({ suggestions: null });
  assert.equal(absent.manager.getClassSuggestedTraits(), null);
  assert.deepEqual(absent.manager.applyClassSuggestions(), ZERO_TRAITS);
  assert.equal(absent.character.setCalls.length, 0);

  const incomplete = createHarness({ suggestions: { agility: 2, presence: 1 } });
  assert.equal(incomplete.manager.getClassSuggestedTraits(), null);
  assert.deepEqual(incomplete.manager.applyClassSuggestions(), ZERO_TRAITS);
  assert.equal(incomplete.character.setCalls.length, 0);
});

test('default suggestion translation reads only the selected class and requires all six finite pack values', () => {
  const complete = createHarness({
    pack: {
      classes: [{
        id: 'guardian',
        suggestedTraits: { agility: 2, strength: -1, finesse: 1, instinct: 0, presence: 1, knowledge: 0 },
      }],
    },
  });
  assert.deepEqual(complete.manager.getClassSuggestedTraits(), LEGAL_TRAITS);

  const malformed = createHarness({
    pack: {
      classes: [{
        id: 'guardian',
        suggestedTraits: { agility: Number.NaN, strength: -1, finesse: 1, instinct: 0, presence: 1, knowledge: 0 },
      }],
    },
  });
  assert.equal(malformed.manager.getClassSuggestedTraits(), null);
});

test('trait breakdown uses canonical derived totals and partitions complete owner contributions', () => {
  const { manager, character, enhancements } = createHarness();
  character.values.set(TRAIT_KEYS.agility, 2);
  const scalarContributions = [
    contribution('agility', {
      id: 'leveling:agility',
      sourceKind: 'advancement',
      sourceId: 'request:tier-2:trait-bonus:1',
      amount: { kind: 'fixed', value: 1 },
      duration: 'permanent',
    }),
    contribution('agility', {
      id: 'equipment:agility',
      amount: { kind: 'fixed', value: 2 },
    }),
  ];
  enhancements.contributions = [
    ...scalarContributions,
    {
      id: 'multiclass',
      sourceKind: 'leveling',
      sourceId: 'multiclass',
      profileId: 'primary',
      kind: 'multiclass-slot',
      value: 1,
      duration: 'until_removed',
    },
  ];
  assert.deepEqual(manager.getTraitBreakdown('agility'), {
    traitId: 'agility',
    base: 2,
    leveling: 1,
    external: 2,
    total: 5,
    contributions: scalarContributions,
    levelingContributions: [scalarContributions[0]],
    externalContributions: [scalarContributions[1]],
  });
});

test('set/subtract effects retain the canonical effective total rather than local trait arithmetic', () => {
  const { manager, character, enhancements } = createHarness();
  character.values.set(TRAIT_KEYS.presence, 2);
  enhancements.contributions = [
    contribution('presence', { id: 'set', operation: 'set', amount: { kind: 'fixed', value: 8 } }),
    contribution('presence', { id: 'penalty', operation: 'subtract', amount: { kind: 'fixed', value: 3 } }),
  ];
  const breakdown = manager.getTraitBreakdown('presence');
  assert.equal(breakdown.base, 2);
  assert.equal(breakdown.leveling, 0);
  assert.equal(breakdown.external, 3);
  assert.equal(breakdown.total, 5);
});

test('pending queries filter canonical trait requests, keep source order, and return defensive selections', () => {
  const { manager, character, enhancements } = createHarness();
  character.advancement = createAdvancementState(2);
  enhancements.requests = [
    request({ id: 'wrong-kind', requestKind: 'experience-bonus' }),
    request({ id: 'first' }),
    request({ id: 'wrong-domain', targetDomain: 'experiences' }),
    request({ id: 'second' }),
  ];
  assert.deepEqual(manager.getPendingTraitBonusRequests().map((entry) => entry.id), ['first', 'second']);
  assert.equal(manager.getActiveTraitBonusRequest()?.id, 'first');
  assert.deepEqual(manager.toggleTraitBonusSelection('agility'), ['agility']);
  const selections = manager.getActiveTraitBonusSelections();
  selections.push('presence');
  assert.deepEqual(manager.getActiveTraitBonusSelections(), ['agility']);
});

test('selection commands are no-ops without an active request and support select/unselect with a two-trait cap', () => {
  const { manager, character, enhancements } = createHarness();
  assert.deepEqual(manager.getActiveTraitBonusSelections(), []);
  assert.deepEqual(manager.toggleTraitBonusSelection('agility'), []);
  assert.equal(manager.isTraitBonusTraitEligible('agility'), false);

  character.advancement = createAdvancementState(2);
  enhancements.requests = [request()];
  enhancements.requests[0].profileId = 'primary';
  assert.deepEqual(manager.toggleTraitBonusSelection('agility'), ['agility']);
  assert.deepEqual(manager.toggleTraitBonusSelection('presence'), ['agility', 'presence']);
  assert.deepEqual(manager.toggleTraitBonusSelection('knowledge'), ['agility', 'presence']);
  assert.deepEqual(manager.toggleTraitBonusSelection('agility'), ['presence']);
});

test('eligibility uses resolved request contributions in the active exact profile and level allowance', () => {
  const { manager, character, enhancements } = createHarness();
  character.advancement = createAdvancementState(5);
  enhancements.requests = [request({ profileId: 'secondary' })];
  enhancements.contributions = [
    contribution('agility', {
      id: 'first',
      sourceKind: 'advancement',
      sourceId: 'request:first',
      profileId: 'secondary',
    }),
    contribution('agility', {
      id: 'primary-only',
      sourceKind: 'advancement',
      sourceId: 'request:primary',
      profileId: 'primary',
    }),
  ];
  assert.equal(manager.isTraitBonusTraitEligible('agility'), true);
  enhancements.contributions.push(contribution('agility', {
    id: 'second',
    sourceKind: 'advancement',
    sourceId: 'request:second',
    profileId: 'secondary',
  }));
  assert.equal(manager.isTraitBonusTraitEligible('agility'), false);
  assert.deepEqual(manager.toggleTraitBonusSelection('agility'), []);
});

test('level allowances permit one, two, and three resolved bonuses at levels 2, 5, and 8', () => {
  for (const [level, resolvedCount, expected] of [[2, 1, false], [5, 1, true], [5, 2, false], [8, 2, true], [8, 3, false]] as const) {
    const { manager, character, enhancements } = createHarness();
    character.advancement = createAdvancementState(level);
    enhancements.requests = [request()];
    enhancements.contributions = Array.from({ length: resolvedCount }, (_, index) => contribution('strength', {
      id: `resolved:${index}`,
      sourceKind: 'advancement',
      sourceId: `request:${index}`,
    }));
    assert.equal(manager.isTraitBonusTraitEligible('strength'), expected, `level ${level}, count ${resolvedCount}`);
  }
});

test('applying with no request or fewer than two valid selections performs no ledger mutation', () => {
  const { manager, enhancements } = createHarness();
  assert.deepEqual(manager.applyPendingTraitBonusRequest(), { requests: [], contributions: [] });
  assert.equal(enhancements.resolveCalls.length, 0);
  enhancements.requests = [request()];
  manager.toggleTraitBonusSelection('agility');
  assert.deepEqual(manager.applyPendingTraitBonusRequest(), enhancements.getSnapshot());
  assert.equal(enhancements.resolveCalls.length, 0);
});

test('one pending request resolves atomically to two canonical fixed contributions with exact profile metadata', () => {
  const { manager, character, enhancements } = createHarness();
  character.advancement = createAdvancementState(2);
  enhancements.requests = [request({ profileId: 'secondary' }), request({ id: 'request:traits:2', profileId: 'primary' })];
  manager.toggleTraitBonusSelection('agility');
  manager.toggleTraitBonusSelection('presence');
  const before = manager.getBaseTraits();
  const result = manager.applyPendingTraitBonusRequest();
  assert.deepEqual(manager.getBaseTraits(), before);
  assert.equal(enhancements.resolveCalls.length, 1);
  assert.equal(enhancements.resolveCalls[0].requestId, 'request:traits:1');
  assert.deepEqual(enhancements.resolveCalls[0].contributions, [
    {
      id: 'resolved:request:traits:1:agility',
      sourceKind: 'advancement',
      sourceId: 'request:traits:1',
      profileId: 'secondary',
      appliedAtLevel: 2,
      target: TRAIT_KEYS.agility,
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
      duration: 'permanent',
      requestId: 'request:traits:1',
    },
    {
      id: 'resolved:request:traits:1:presence',
      sourceKind: 'advancement',
      sourceId: 'request:traits:1',
      profileId: 'secondary',
      appliedAtLevel: 2,
      target: TRAIT_KEYS.presence,
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
      duration: 'permanent',
      requestId: 'request:traits:1',
    },
  ]);
  assert.deepEqual(result.requests.map((entry) => entry.id), ['request:traits:2']);
  assert.equal(manager.getActiveTraitBonusRequest()?.id, 'request:traits:2');
  assert.deepEqual(manager.getActiveTraitBonusSelections(), []);
});

test('a rejected atomic resolution preserves the active request and its pending selections', () => {
  const { manager, character, enhancements } = createHarness();
  character.advancement = createAdvancementState(2);
  enhancements.requests = [request()];
  manager.toggleTraitBonusSelection('agility');
  manager.toggleTraitBonusSelection('presence');
  enhancements.resolveError = new Error('Rejected contribution batch');

  assert.throws(() => manager.applyPendingTraitBonusRequest(), /rejected/i);
  assert.equal(manager.getActiveTraitBonusRequest()?.id, 'request:traits:1');
  assert.deepEqual(manager.getActiveTraitBonusSelections(), ['agility', 'presence']);
  assert.deepEqual(enhancements.getSnapshot().contributions, []);
});

test('request-provided fixed operation, amount, and duration remain canonical during resolution', () => {
  const { manager, character, enhancements } = createHarness();
  character.advancement = createAdvancementState(2);
  enhancements.requests = [request({
    operation: 'subtract',
    amount: { kind: 'fixed', value: 2 },
    duration: 'conditional',
  })];
  manager.toggleTraitBonusSelection('finesse');
  manager.toggleTraitBonusSelection('knowledge');
  manager.applyPendingTraitBonusRequest();
  assert.deepEqual(
    enhancements.resolveCalls[0].contributions.map(({ operation, amount, duration }) => ({ operation, amount, duration })),
    [
      { operation: 'subtract', amount: { kind: 'fixed', value: 2 }, duration: 'conditional' },
      { operation: 'subtract', amount: { kind: 'fixed', value: 2 }, duration: 'conditional' },
    ],
  );
});
