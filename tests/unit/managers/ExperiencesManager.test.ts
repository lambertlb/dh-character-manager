import test from 'node:test';
import assert from 'node:assert/strict';

import { ExperiencesManager } from '../../../src/app/managers/ExperiencesManager.ts';
import { createCharacterScalarKeyFactory } from '../../../src/app/scalars/CharacterScalarKey.ts';
import type {
  AppEventBus,
  AppEventHandler,
  AppEvents,
  ICharacterExperience,
  CharacterExperienceState,
  CharacterScalarKey,
  CharacterState,
  DerivedDataProfileSnapshot,
  DerivedDataRequest,
  DerivedDataState,
  EnhancementEntry,
  ICharacterStorageManager,
  IDerivedDataManager,
  IEnhancementManager,
  ExperienceInput,
  IExperiencesManager,
  PersistedEnhancementContribution,
} from '../../../src/app/types.ts';

const UUIDS = [
  '550e8400-e29b-41d4-a716-446655440001',
  '550e8400-e29b-41d4-a716-446655440002',
  '550e8400-e29b-41d4-a716-446655440003',
  '550e8400-e29b-41d4-a716-446655440004',
];

function request(overrides: Partial<DerivedDataRequest> = {}): DerivedDataRequest {
  return {
    id: 'request:experience',
    sourceKind: 'leveling',
    sourceId: 'leveling:tier-2',
    profileId: 'primary',
    requestKind: 'new-experience',
    status: 'pending',
    targetDomain: 'experiences',
    resolution: null,
    ...overrides,
  };
}

class FakeCharacterStorage {
  experiences: CharacterExperienceState = [];
  advancement = {
    level: 1,
    tierStates: {
      2: { tier: 2, unlocked: false, optionStates: {} },
      3: { tier: 3, unlocked: false, optionStates: {} },
      4: { tier: 4, unlocked: false, optionStates: {} },
    },
    companionTraining: { selections: [] },
    history: [],
    multiclass: { availableSlots: 0, claimedSlots: 0, claims: [] },
  };
  replaceCount = 0;
  onReplace: ((state: CharacterState) => void) | null = null;
  runtime = {
    profiles: [{ id: 'primary', kind: 'character', label: 'Hero' }, {
      id: 'companion-sheet', kind: 'companion', label: 'Juniper',
    }],
  };

  getSnapshot(): CharacterState {
    return {
      document: {
        build: { experiences: structuredClone(this.experiences) },
      },
    } as unknown as CharacterState;
  }

  getExperienceState(): CharacterExperienceState {
    return structuredClone(this.experiences);
  }

  getAdvancementState() {
    return structuredClone(this.advancement);
  }

  getPlayState() {
    return structuredClone(this.runtime);
  }

  replaceExperienceState(experiences: CharacterExperienceState): CharacterState {
    this.replaceCount += 1;
    this.experiences = structuredClone(experiences);
    const snapshot = this.getSnapshot();
    this.onReplace?.(snapshot);
    return snapshot;
  }
}

class FakeEventBus {
  readonly handlers = new Map<keyof AppEvents, AppEventHandler<AppEvents[keyof AppEvents]>[]>();

  on<Key extends keyof AppEvents>(type: Key, handler: AppEventHandler<AppEvents[Key]>): void {
    const handlers = this.handlers.get(type) ?? [];
    handlers.push(handler as AppEventHandler<AppEvents[keyof AppEvents]>);
    this.handlers.set(type, handlers);
  }

  off(): void {}
  publishPackChanged(): void {}
  publishCharacterChanged(event: CharacterState): void {
    for (const handler of this.handlers.get('character:changed') ?? []) handler(event);
  }
  publishDerivedDataRequestsChanged(): void {}
  publishDerivedDataContributionsChanged(): void {}
  publishDerivedScalarValuesChanged(): void {}
  publishLevelingSelectionChanged(): void {}
  publishRestCompleted(): void {}
  publishExperienceCreated(event: AppEvents['experiences:created']): void {
    for (const handler of this.handlers.get('experiences:created') ?? []) handler(event);
  }
}

class FakeDerivedAndEnhancementManager {
  requests: DerivedDataRequest[] = [];
  contributions: PersistedEnhancementContribution[] = [];
  nonScalarContributions: EnhancementEntry[] = [];
  resolved: Array<{ id: string; contributions: readonly PersistedEnhancementContribution[] }> = [];
  failNextRequestWrite = false;
  requestWriteCount = 0;

  getSnapshot(): DerivedDataState {
    return structuredClone({
      requests: this.requests,
      contributions: [...this.contributions, ...this.nonScalarContributions],
    });
  }

  getSnapshots(): DerivedDataProfileSnapshot[] {
    return [];
  }

  getPendingRequests(): DerivedDataRequest[] {
    return structuredClone(this.requests.filter((entry) => entry.status === 'pending'));
  }

  getDerivedScalarValue(key: ICharacterExperience['modifierKey']): number {
    return this.getScalarBreakdown(key).effectiveValue;
  }

  getScalarBreakdown(key: ICharacterExperience['modifierKey']) {
    const experience = this.experienceBases.get(key);
    if (experience === undefined) {
      throw new Error('Unknown Experience key.');
    }
    const contributions = this.contributions.filter((entry) => entry.target === key);
    const bonus = contributions.reduce((total, entry) => (
      total + (entry.operation === 'subtract' ? -entry.amount.value : entry.amount.value)
    ), 0);
    return {
      key,
      profileId: 'primary',
      baseValue: experience,
      effectiveValue: experience + bonus,
      contributions: contributions.map((entry) => ({
        contributionId: entry.id,
        sourceKind: entry.sourceKind,
        sourceId: entry.sourceId,
        operation: entry.operation,
        amount: entry.amount,
      })),
    };
  }

  readonly experienceBases = new Map<ICharacterExperience['modifierKey'], number>();

  resolveRequestWithSelections(
    id: string,
    selections: readonly { selectionId: string; target: CharacterScalarKey; selectedExperienceIds?: string[] }[],
  ): DerivedDataState {
    const pendingRequest = this.requests.find((entry) => entry.id === id);
    if (!pendingRequest) {
      throw new Error('Contribution ownership does not match its request.');
    }
    const request = this.requests.find((entry) => entry.id === id)!;
    const contributions: PersistedEnhancementContribution[] = selections.map((selection) => ({
      id: `resolved:${id}:${selection.selectionId}`,
      sourceKind: request.sourceKind,
      sourceId: id,
      profileId: request.profileId,
      target: selection.target,
      operation: request.operation ?? 'add',
      amount: request.amount?.kind === 'fixed' ? request.amount : { kind: 'fixed', value: request.bonusAmount ?? 1 },
      duration: request.duration ?? 'permanent',
      requestId: id,
      requestKind: request.requestKind,
      targetDomain: request.targetDomain,
      ...(selection.selectedExperienceIds ? { selectedExperienceIds: [...selection.selectedExperienceIds] } : {}),
    }));
    this.resolved.push({ id, contributions: structuredClone(contributions) });
    this.contributions.push(...contributions);
    this.requests = this.requests.filter((entry) => entry.id !== id);
    this.contributions.push(...structuredClone(contributions));
    return this.getSnapshot();
  }

  removeRequest(id: string): DerivedDataState {
    this.requests = this.requests.filter((entry) => entry.id !== id);
    return this.getSnapshot();
  }

  addRequest(nextRequest: DerivedDataRequest): DerivedDataState {
    if (this.failNextRequestWrite) {
      this.failNextRequestWrite = false;
      throw new Error('Request write failed.');
    }
    this.requestWriteCount += 1;
    this.requests = [
      ...this.requests.filter((entry) => entry.id !== nextRequest.id),
      structuredClone(nextRequest),
    ];
    return this.getSnapshot();
  }

}

function createManager(withEvents = false) {
  const characterManager = new FakeCharacterStorage();
  const derivedDataManager = new FakeDerivedAndEnhancementManager();
  const eventBus = new FakeEventBus();
  let uuidIndex = 0;
  const scalarKeyFactory = createCharacterScalarKeyFactory(() => UUIDS[uuidIndex++] as string);
  const manager: IExperiencesManager = new ExperiencesManager({
    characterManager: characterManager as unknown as ICharacterStorageManager,
    derivedDataManager: derivedDataManager as unknown as IDerivedDataManager & IEnhancementManager,
    enhancementManager: derivedDataManager as unknown as IEnhancementManager,
    scalarKeyFactory,
    eventBus: withEvents ? eventBus as unknown as AppEventBus : undefined,
  });
  return { manager, characterManager, derivedDataManager, eventBus };
}

test('create and enumeration own the canonical Experience record and generated-key lifecycle', () => {
  const { manager, characterManager } = createManager();

  const created = manager.createExperience({
    profileId: 'primary',
    name: '  Bodyguard  ',
    description: '  Protect people.  ',
  });

  assert.deepEqual(created, {
    id: 'bodyguard',
    profileId: 'primary',
    modifierKey: `experience-modifier:${UUIDS[0]}`,
    name: 'Bodyguard',
    baseModifier: 2,
    description: 'Protect people.',
    sourceKind: 'starting',
    sourceId: 'starting:experience:1',
  });
  assert.equal(characterManager.replaceCount, 1);

  const listed = manager.listExperiences('primary');
  listed[0].name = 'mutated';
  assert.equal(manager.listExperiences('primary')[0].name, 'Bodyguard');
});

test('completion follows two starting Experiences and every unresolved Experience grant', () => {
  const { manager, derivedDataManager } = createManager();
  assert.deepEqual(manager.missingRequirementIds, ['experiences.starting-experiences']);
  manager.createExperience({ profileId: 'primary', name: 'Bodyguard' });
  manager.createExperience({ profileId: 'primary', name: 'Navigator' });
  assert.deepEqual(manager.missingRequirementIds, ['experiences.starting-experiences']);
  manager.createExperience({ profileId: 'companion-sheet', name: 'Lookout' });
  manager.createExperience({ profileId: 'companion-sheet', name: 'Tracker' });
  assert.deepEqual(manager.missingRequirementIds, []);
  assert.equal(manager.hasMissingInformation, false);

  derivedDataManager.requests = [request()];
  assert.deepEqual(manager.missingRequirementIds, ['experiences.pending-grants']);
  derivedDataManager.requests = [];
  assert.deepEqual(manager.missingRequirementIds, []);

  assert.equal(manager.deleteExperience('primary', 'bodyguard'), true);
  assert.deepEqual(manager.missingRequirementIds, ['experiences.starting-experiences']);
  assert.equal(manager.hasMissingInformation, true);
});

test('validation rejects blank, duplicate, and over-capacity entries without mutating state', () => {
  const { manager, characterManager } = createManager();
  manager.createExperience({ profileId: 'primary', name: 'Bodyguard' });
  manager.createExperience({ profileId: 'primary', name: 'Navigator' });
  const before = manager.listExperiences('primary');

  assert.equal(manager.validateExperienceName('primary', '  ').reason, 'blank-name');
  assert.equal(manager.validateExperienceName('primary', ' bodyGUARD ').reason, 'duplicate-name');
  assert.equal(manager.validateExperienceInput({ profileId: 'primary', name: 'Scout' }).reason, 'capacity-complete');
  assert.throws(() => manager.createExperience({ profileId: 'primary', name: 'Scout' }), /allowed Experiences/i);
  assert.deepEqual(manager.listExperiences('primary'), before);
  assert.equal(characterManager.replaceCount, 2);
});

test('update preserves id, modifierKey, baseModifier, and provenance unless editable fields are supplied', () => {
  const { manager } = createManager();
  const created = manager.createExperience({ profileId: 'primary', name: 'Bodyguard', description: 'Old' });
  const updated = manager.updateExperience(created.id, {
    profileId: 'primary',
    name: 'Guardian',
    description: 'New',
  });

  assert.deepEqual(updated, {
    ...created,
    name: 'Guardian',
    description: 'New',
  });
  assert.equal(manager.updateExperience('missing', { profileId: 'primary', name: 'Nope' }), null);
});

test('new-experience requests are enumerated, resolved with linkage, counted, and reconciled', () => {
  const { manager, characterManager, derivedDataManager } = createManager();
  derivedDataManager.requests = [
    request({ id: 'request:new:2', appliedAtLevel: 3 }),
    request({ id: 'request:new:1', appliedAtLevel: 2 }),
  ];

  assert.deepEqual(
    manager.getPendingNewExperienceRequests('primary').map((entry) => entry.id),
    ['request:new:1', 'request:new:2'],
  );
  assert.deepEqual(manager.getCounters('primary'), {
    addedCount: 0,
    allowedCount: 4,
    remainingAllowed: 4,
    pendingRequests: 2,
    startingRequired: 2,
    startingRemaining: 2,
    outstandingCount: 4,
  });

  const created = manager.resolveNewExperienceRequest('request:new:1', { profileId: 'primary', name: 'Scout' });
  assert.equal(created?.requestId, 'request:new:1');
  assert.equal(created?.sourceKind, 'leveling');
  assert.equal(created?.appliedAtLevel, 2);
  assert.deepEqual(derivedDataManager.requests.find((entry) => entry.id === 'request:new:1'), {
    ...request({ id: 'request:new:1', appliedAtLevel: 2 }),
    status: 'resolved',
    resolution: { experienceId: created?.id },
  });
  assert.equal(manager.resolveNewExperienceRequest('missing', { profileId: 'primary', name: 'Nope' }), null);

  characterManager.advancement.level = 1;
  derivedDataManager.requests = [];
  assert.deepEqual(manager.reconcileNewExperienceRequests('primary'), []);
});

test('automatic Experience grants retain their exact resolved request and roll back Experience creation if resolution fails', () => {
  const { manager, characterManager, derivedDataManager } = createManager();
  manager.createExperience({ profileId: 'primary', name: 'Bodyguard' });
  manager.createExperience({ profileId: 'primary', name: 'Navigator' });
  derivedDataManager.requests = [request({ id: 'leveling-fixed:level:2:tier-achievement:new-experience:1', sourceId: 'level:2:tier-achievement:new-experience:1', appliedAtLevel: 2 })];

  const granted = manager.createExperience({ profileId: 'primary', name: 'Scout' });

  assert.equal(granted.requestId, 'leveling-fixed:level:2:tier-achievement:new-experience:1');
  assert.deepEqual(derivedDataManager.requests[0], {
    ...request({ id: granted.requestId, sourceId: 'level:2:tier-achievement:new-experience:1', appliedAtLevel: 2 }),
    status: 'resolved',
    resolution: { experienceId: granted.id },
  });
  assert.deepEqual(manager.getCounters('primary'), {
    addedCount: 3,
    allowedCount: 3,
    remainingAllowed: 0,
    pendingRequests: 0,
    startingRequired: 2,
    startingRemaining: 0,
    outstandingCount: 0,
  });

  derivedDataManager.requests = [request({ id: 'request:next', appliedAtLevel: 5 })];
  derivedDataManager.failNextRequestWrite = true;
  assert.throws(() => manager.createExperience({ profileId: 'primary', name: 'Scholar' }), /Request write failed/);
  assert.deepEqual(manager.listExperiences('primary').map((entry) => entry.id), ['bodyguard', 'navigator', 'scout']);
  assert.equal(characterManager.replaceCount, 5);
});

test('automatic grant resolution remains one request write under synchronous character events', () => {
  const { manager, characterManager, derivedDataManager, eventBus } = createManager(true);
  characterManager.advancement.level = 2;
  manager.createExperience({ profileId: 'primary', name: 'Bodyguard' });
  manager.createExperience({ profileId: 'primary', name: 'Navigator' });
  derivedDataManager.requests = [request({ id: 'request:level-two', sourceId: 'level:2:new-experience', appliedAtLevel: 2 })];
  characterManager.onReplace = (state) => eventBus.publishCharacterChanged(state);

  manager.createExperience({ profileId: 'primary', name: 'Scout' });

  assert.equal(derivedDataManager.requestWriteCount, 1);
  assert.equal(derivedDataManager.requests[0]?.status, 'resolved');
});

test('reconciliation repairs only one canonically linked resurrected request and leaves ambiguous linkage pending', () => {
  const { manager, characterManager, derivedDataManager } = createManager();
  characterManager.advancement.level = 2;
  manager.createExperience({ profileId: 'primary', name: 'Bodyguard' });
  manager.createExperience({ profileId: 'primary', name: 'Navigator' });
  derivedDataManager.requests = [request({ id: 'request:level-two', sourceId: 'level:2:new-experience', appliedAtLevel: 2 })];
  const granted = manager.createExperience({ profileId: 'primary', name: 'Scout' });

  derivedDataManager.requests = [request({ id: granted.requestId, sourceId: granted.sourceId, appliedAtLevel: granted.appliedAtLevel })];
  manager.reconcileNewExperienceRequests('primary');
  assert.equal(derivedDataManager.requests[0]?.status, 'resolved');
  assert.deepEqual(derivedDataManager.requests[0]?.resolution, { experienceId: granted.id });

  characterManager.experiences.push({ ...granted, id: 'duplicate-scout', modifierKey: `experience-modifier:${UUIDS[3]}` });
  derivedDataManager.requests = [request({ id: granted.requestId, sourceId: granted.sourceId, appliedAtLevel: granted.appliedAtLevel })];
  manager.reconcileNewExperienceRequests('primary');
  assert.equal(derivedDataManager.requests[0]?.status, 'pending');
  assert.equal(derivedDataManager.requests[0]?.resolution, null);
});

test('deleting a granted Experience reopens its retained request and rolls deletion back if reopening fails', () => {
  const { manager, characterManager, derivedDataManager } = createManager();
  characterManager.advancement.level = 2;
  manager.createExperience({ profileId: 'primary', name: 'Bodyguard' });
  manager.createExperience({ profileId: 'primary', name: 'Navigator' });
  derivedDataManager.requests = [request({ id: 'request:level-two', sourceId: 'level:2:new-experience', appliedAtLevel: 2 })];
  const granted = manager.createExperience({ profileId: 'primary', name: 'Scout' });

  assert.equal(manager.deleteExperience('primary', granted.id), true);
  assert.deepEqual(derivedDataManager.requests[0], {
    ...request({ id: granted.requestId, sourceId: granted.sourceId, appliedAtLevel: granted.appliedAtLevel }),
    status: 'pending',
    resolution: null,
  });
  assert.equal(manager.getCounters('primary').remainingAllowed, 1);

  const replacement = manager.createExperience({ profileId: 'primary', name: 'Scholar' });
  derivedDataManager.failNextRequestWrite = true;
  assert.throws(() => manager.deleteExperience('primary', replacement.id), /Request write failed/);
  assert.equal(manager.listExperiences('primary').some((entry) => entry.id === replacement.id), true);
  assert.equal(derivedDataManager.requests[0]?.status, 'resolved');
});

test('experience-bonus selection resolves stable ids to independent generated-key contributions atomically', () => {
  const { manager, derivedDataManager } = createManager();
  const first = manager.createExperience({ profileId: 'primary', name: 'Bodyguard' });
  const second = manager.createExperience({ profileId: 'primary', name: 'Navigator' });
  derivedDataManager.requests = [request({
    id: 'request:bonus',
    requestKind: 'experience-bonus',
    chooseCount: 2,
    bonusAmount: 1,
  })];

  assert.equal(manager.toggleExperienceBonusSelection('primary', 'request:bonus', 'missing')?.selectedCount, 0);
  assert.equal(manager.toggleExperienceBonusSelection('primary', 'request:bonus', first.id)?.selectedCount, 1);
  assert.equal(manager.toggleExperienceBonusSelection('primary', 'request:bonus', second.id)?.canApply, true);

  const resolved = manager.resolveExperienceBonusRequest('primary', 'request:bonus');
  assert.equal(resolved?.target, first.modifierKey);
  assert.equal(derivedDataManager.resolved.length, 1);
  assert.deepEqual(
    derivedDataManager.resolved[0].contributions.map((entry) => ({
      target: entry.target,
      sourceId: entry.sourceId,
      requestId: entry.requestId,
      selectedExperienceIds: entry.selectedExperienceIds,
    })),
    [{
      target: first.modifierKey,
      sourceId: 'request:bonus',
      requestId: 'request:bonus',
      selectedExperienceIds: [first.id],
    }, {
      target: second.modifierKey,
      sourceId: 'request:bonus',
      requestId: 'request:bonus',
      selectedExperienceIds: [second.id],
    }],
  );
  assert.equal(manager.resolveExperienceBonusRequest('primary', 'request:bonus'), null);
  assert.equal(manager.toggleExperienceBonusSelection('primary', 'missing', first.id), null);
});

test('exact-profile Experience bonus work survives import and clears safely when canceled or source-removed', () => {
  const { manager, derivedDataManager } = createManager();
  const primary = manager.createExperience({ profileId: 'primary', name: 'Primary Guard' });
  manager.createExperience({ profileId: 'primary', name: 'Primary Scout' });
  const companion = manager.createExperience({ profileId: 'companion-sheet', name: 'Companion Guard' });
  manager.createExperience({ profileId: 'companion-sheet', name: 'Companion Scout' });
  derivedDataManager.requests = [request({
    id: 'request:intelligent', sourceKind: 'companion-training', sourceId: 'selection:intelligent:1',
    profileId: 'companion-sheet', requestKind: 'experience-bonus', chooseCount: 1, bonusAmount: 1,
  })];

  assert.deepEqual(manager.getPendingExperienceBonusRequests('companion-sheet').map((entry) => entry.request.id), [
    'request:intelligent',
  ]);
  assert.equal(manager.getPendingExperienceBonusRequests('primary').length, 0);
  assert.equal(manager.toggleExperienceBonusSelection('primary', 'request:intelligent', primary.id), null);
  assert.equal(manager.toggleExperienceBonusSelection('companion-sheet', 'request:intelligent', primary.id)?.selectedCount, 0);
  assert.equal(manager.toggleExperienceBonusSelection('companion-sheet', 'request:intelligent', companion.id)?.canApply, true);

  derivedDataManager.requests = [];
  assert.equal(manager.resolveExperienceBonusRequest('companion-sheet', 'request:intelligent'), null);
  assert.equal(manager.getCounters('companion-sheet').pendingRequests, 0);

  derivedDataManager.requests = [request({
    id: 'request:intelligent', sourceKind: 'companion-training', sourceId: 'selection:intelligent:1',
    profileId: 'companion-sheet', requestKind: 'experience-bonus', chooseCount: 1, bonusAmount: 1,
  })];
  assert.equal(manager.getPendingExperienceBonusRequests('companion-sheet')[0]?.selectedCount, 0);
  manager.toggleExperienceBonusSelection('companion-sheet', 'request:intelligent', companion.id);
  manager.resolveExperienceBonusRequest('companion-sheet', 'request:intelligent');
  assert.equal(derivedDataManager.resolved[0]?.contributions[0]?.profileId, 'companion-sheet');
  assert.equal(derivedDataManager.resolved[0]?.contributions[0]?.target, companion.modifierKey);
  assert.notEqual(derivedDataManager.resolved[0]?.contributions[0]?.target, primary.modifierKey);
});

test('modifier breakdown is record-specific and delegates effective arithmetic to DerivedDataManager', () => {
  const { manager, derivedDataManager } = createManager();
  const first = manager.createExperience({ profileId: 'primary', name: 'Bodyguard' });
  const second = manager.createExperience({ profileId: 'primary', name: 'Navigator' });
  derivedDataManager.experienceBases.set(first.modifierKey, first.baseModifier);
  derivedDataManager.experienceBases.set(second.modifierKey, second.baseModifier);
  derivedDataManager.contributions = [{
    id: 'bonus:first',
    sourceKind: 'leveling',
    sourceId: 'tier-2',
    profileId: 'primary',
    target: first.modifierKey,
    operation: 'add',
    amount: { kind: 'fixed', value: 1 },
    duration: 'permanent',
  }];
  derivedDataManager.nonScalarContributions = [{
    id: 'multiclass',
    sourceKind: 'leveling',
    sourceId: 'multiclass',
    profileId: 'primary',
    kind: 'multiclass-slot',
    value: 1,
    duration: 'until_removed',
  }];

  assert.deepEqual(manager.getExperienceModifierBreakdown('primary', first.id), {
    base: 2,
    bonus: 1,
    total: 3,
    contributions: derivedDataManager.contributions,
  });
  assert.deepEqual(manager.getExperienceModifierBreakdown('primary', second.id), {
    base: 2,
    bonus: 0,
    total: 2,
    contributions: [],
  });
  assert.throws(() => manager.getExperienceModifierBreakdown('primary', ''), /Experience id/i);
  assert.throws(() => manager.getExperienceModifierBreakdown('primary', 'missing'), /not found/i);
});

test('delete rejects records with linked modifier contributions and otherwise removes exactly one record', () => {
  const { manager, derivedDataManager } = createManager();
  const first = manager.createExperience({ profileId: 'primary', name: 'Bodyguard' });
  const second = manager.createExperience({ profileId: 'primary', name: 'Navigator' });
  derivedDataManager.contributions = [{
    id: 'bonus:first',
    sourceKind: 'leveling',
    sourceId: 'tier-2',
    profileId: 'primary',
    target: first.modifierKey,
    operation: 'add',
    amount: { kind: 'fixed', value: 1 },
    duration: 'permanent',
  }];

  assert.throws(() => manager.deleteExperience('primary', first.id), /linked modifier contributions/i);
  assert.equal(manager.deleteExperience('primary', second.id), true);
  assert.equal(manager.deleteExperience('primary', 'missing'), false);
  assert.deepEqual(manager.listExperiences('primary').map((entry) => entry.id), [first.id]);
});

test('pending bonus requests are sorted, report selection state, and ignore unrelated requests', () => {
  const { manager, derivedDataManager } = createManager();
  manager.createExperience({ profileId: 'primary', name: 'Bodyguard' });
  derivedDataManager.requests = [
    request({ id: 'request:other', targetDomain: 'class' }),
    request({ id: 'request:bonus:2', requestKind: 'experience-bonus', appliedAtLevel: 3 }),
    request({ id: 'request:bonus:1', requestKind: 'experience-bonus', appliedAtLevel: 2, chooseCount: 1 }),
  ];

  assert.deepEqual(
    manager.getPendingExperienceBonusRequests('primary').map((entry) => ({
      id: entry.request.id,
      requiredCount: entry.requiredCount,
      canApply: entry.canApply,
    })),
    [
      { id: 'request:bonus:1', requiredCount: 1, canApply: false },
      { id: 'request:bonus:2', requiredCount: 2, canApply: false },
    ],
  );
});

test('creation covers explicit provenance, generated id collisions, and automatic request capacity consumption', () => {
  const { manager, derivedDataManager } = createManager();
  const first = manager.createExperience({
    profileId: 'primary',
    name: 'A+B',
    sourceKind: 'custom',
    sourceId: 'custom:one',
    appliedAtLevel: Number.NaN,
  });
  const second = manager.createExperience({ profileId: 'primary', name: 'A B' });
  derivedDataManager.requests = [request({ id: 'request:auto', appliedAtLevel: 2 })];
  const third = manager.createExperience({ profileId: 'primary', name: 'Scout' });

  assert.equal(first.id, 'a-b');
  assert.equal(first.sourceKind, 'custom');
  assert.equal(first.appliedAtLevel, undefined);
  assert.equal(second.id, 'a-b-2');
  assert.equal(third.requestId, 'request:auto');
  assert.equal(third.appliedAtLevel, 2);
  assert.deepEqual(derivedDataManager.requests, [{
    ...request({ id: 'request:auto', appliedAtLevel: 2 }),
    status: 'resolved',
    resolution: { experienceId: third.id },
  }]);
  assert.equal(manager.getCounters('primary').remainingAllowed, 0);
});

test('editing can clear optional fields and reject a duplicate name without changing generated identity', () => {
  const { manager } = createManager();
  const first = manager.createExperience({
    profileId: 'primary',
    name: 'Bodyguard',
    description: 'Old',
    requestId: 'request:old',
    appliedAtLevel: 2,
  });
  manager.createExperience({ profileId: 'primary', name: 'Navigator' });

  assert.throws(() => manager.updateExperience(first.id, { profileId: 'primary', name: 'navigator' }), /unique/i);
  const updated = manager.updateExperience(first.id, {
    profileId: 'primary',
    name: 'Guardian',
    description: null,
    sourceKind: 'leveling',
    sourceId: 'tier:three',
    requestId: null,
    appliedAtLevel: null,
  });
  assert.deepEqual(updated, {
    id: first.id,
    profileId: 'primary',
    modifierKey: first.modifierKey,
    name: 'Guardian',
    baseModifier: 2,
    sourceKind: 'leveling',
    sourceId: 'tier:three',
  });
});

test('bonus selection supports deselection, maximum selection, fallbacks, and incomplete resolution', () => {
  const { manager, derivedDataManager } = createManager();
  const first = manager.createExperience({ profileId: 'primary', name: 'Bodyguard' });
  const second = manager.createExperience({ profileId: 'primary', name: 'Navigator' });
  derivedDataManager.requests = [request({
    id: 'request:bonus',
    requestKind: 'experience-bonus',
    chooseCount: 0,
    bonusAmount: Number.NaN,
  })];

  assert.equal(manager.resolveExperienceBonusRequest('primary', 'request:bonus'), null);
  assert.equal(manager.toggleExperienceBonusSelection('primary', 'request:bonus', first.id)?.selectedCount, 1);
  assert.equal(manager.toggleExperienceBonusSelection('primary', 'request:bonus', first.id)?.selectedCount, 0);
  manager.toggleExperienceBonusSelection('primary', 'request:bonus', first.id);
  manager.toggleExperienceBonusSelection('primary', 'request:bonus', second.id);
  assert.equal(manager.toggleExperienceBonusSelection('primary', 'request:bonus', 'missing')?.selectedCount, 2);
});

test('source reconciliation preserves valid links and removes invalid leveling and advancement links', () => {
  const { manager, characterManager, derivedDataManager, eventBus } = createManager(true);
  const unlinked = manager.createExperience({ profileId: 'primary', name: 'Unlinked' });
  const pending = manager.createExperience({
    profileId: 'primary',
    name: 'Pending',
    requestId: 'request:pending',
    sourceKind: 'leveling',
    appliedAtLevel: 2,
  });
  derivedDataManager.requests = [request({ id: 'request:pending' })];
  assert.deepEqual(manager.reconcileNewExperienceRequests('primary').map((entry) => entry.id), [unlinked.id, pending.id]);

  characterManager.experiences.push({
    id: 'advancement-active',
    profileId: 'primary',
    modifierKey: createCharacterScalarKeyFactory(
      () => '550e8400-e29b-41d4-a716-446655440099',
    ).createExperienceModifierKey(),
    name: 'Active Advancement',
    baseModifier: 2,
    sourceKind: 'advancement',
    sourceId: 'advancement:tier-2',
    requestId: 'request:box-active',
  }, {
    id: 'other-source',
    profileId: 'primary',
    modifierKey: createCharacterScalarKeyFactory(
      () => '550e8400-e29b-41d4-a716-446655440098',
    ).createExperienceModifierKey(),
    name: 'Other Source',
    baseModifier: 2,
    sourceKind: 'custom',
    sourceId: 'custom:source',
    requestId: 'request:gone',
  });
  characterManager.advancement.tierStates[2].optionStates = {
    option: { selectedBoxIds: ['box-active'] },
  };
  derivedDataManager.requests = [];
  eventBus.publishCharacterChanged(characterManager.getSnapshot());

  assert.deepEqual(
    manager.listExperiences('primary').map((entry) => entry.id),
    [unlinked.id, 'advancement-active', 'other-source'],
  );
});

test('exact profileId is the only Experience behavior distinction', () => {
  const { manager, derivedDataManager } = createManager();
  const owner: IExperiencesManager = manager;
  const primary = owner.createExperience({ profileId: 'primary', name: 'Lookout' });
  const companion = owner.createExperience({ profileId: 'companion-sheet', name: 'Lookout' });

  assert.equal(primary.profileId, 'primary');
  assert.equal(companion.profileId, 'companion-sheet');
  assert.notEqual(primary.modifierKey, companion.modifierKey);
  assert.deepEqual(owner.listExperiences('primary').map((entry) => entry.id), [primary.id]);
  assert.deepEqual(owner.listExperiences('companion-sheet').map((entry) => entry.id), [companion.id]);
  assert.equal(owner.getCounters('primary').addedCount, 1);
  assert.equal(owner.getCounters('companion-sheet').addedCount, 1);

  derivedDataManager.experienceBases.set(primary.modifierKey, 2);
  derivedDataManager.experienceBases.set(companion.modifierKey, 2);
  assert.equal(owner.getExperienceModifierBreakdown('companion-sheet', companion.id).total, 2);
  assert.throws(() => owner.getExperienceModifierBreakdown('primary', companion.id), /not found/i);
  assert.throws(() => owner.createExperience({ profileId: 'missing', name: 'Scout' }), /profile/i);
});

test('primary and Companion starting requirements remain independent without pending requests', () => {
  const { manager } = createManager();
  const owner: IExperiencesManager = manager;

  assert.deepEqual(owner.getCounters('primary'), {
    addedCount: 0, allowedCount: 2, remainingAllowed: 2, pendingRequests: 0,
    startingRequired: 2, startingRemaining: 2, outstandingCount: 2,
  });
  assert.deepEqual(owner.getCounters('companion-sheet'), {
    addedCount: 0, allowedCount: 2, remainingAllowed: 2, pendingRequests: 0,
    startingRequired: 2, startingRemaining: 2, outstandingCount: 2,
  });

  owner.createExperience({ profileId: 'primary', name: 'Lookout' });

  assert.equal(owner.getCounters('primary').startingRemaining, 1);
  assert.equal(owner.getCounters('primary').pendingRequests, 0);
  assert.equal(owner.getCounters('companion-sheet').startingRemaining, 2);
  assert.equal(owner.getCounters('companion-sheet').pendingRequests, 0);
});

test('profile-scoped validation, capacity, requests, editing, and deletion preserve unrelated profiles', () => {
  const { manager, derivedDataManager } = createManager();
  const owner: IExperiencesManager = manager;
  const primary = owner.createExperience({ profileId: 'primary', name: 'Lookout' });
  const companion = owner.createExperience({ profileId: 'companion-sheet', name: 'Lookout' });
  derivedDataManager.requests = [
    request({ id: 'primary:new', profileId: 'primary' }),
    request({ id: 'companion:new', profileId: 'companion-sheet' }),
    request({ id: 'companion:bonus', profileId: 'companion-sheet', requestKind: 'experience-bonus' }),
  ];

  assert.equal(owner.validateExperienceInput({ profileId: 'primary', name: 'lookout' }).reason, 'duplicate-name');
  assert.equal(owner.validateExperienceInput({ profileId: 'companion-sheet', name: 'lookout' }).reason, 'duplicate-name');
  assert.deepEqual(owner.getPendingNewExperienceRequests('primary').map((entry) => entry.id), ['primary:new']);
  assert.deepEqual(owner.getPendingNewExperienceRequests('companion-sheet').map((entry) => entry.id), ['companion:new']);
  assert.deepEqual(owner.getPendingExperienceBonusRequests('companion-sheet').map((entry) => entry.request.id), ['companion:bonus']);
  assert.equal(owner.updateExperience(primary.id, { profileId: 'companion-sheet', name: 'Wrong' }), null);
  assert.equal(owner.deleteExperience('companion-sheet', primary.id), false);
  assert.equal(owner.updateExperience(companion.id, { profileId: 'companion-sheet', name: 'Guardian' })?.name, 'Guardian');
  assert.deepEqual(owner.listExperiences('primary').map((entry) => entry.name), ['Lookout']);
});

test('successful create emits one typed event while edit, delete, reload, and failed create emit none', () => {
  const { manager, eventBus } = createManager(true);
  const owner: IExperiencesManager = manager;
  const events: AppEvents['experiences:created'][] = [];
  eventBus.on('experiences:created', (event) => events.push(event));

  const created = owner.createExperience({ profileId: 'primary', name: 'Lookout' });
  assert.deepEqual(events, [{
    profileId: 'primary', experienceId: created.id,
    sourceKind: 'starting', sourceId: 'starting:experience:1',
  }]);
  owner.updateExperience(created.id, { profileId: 'primary', name: 'Guardian' });
  owner.deleteExperience('primary', created.id);
  eventBus.publishCharacterChanged({} as CharacterState);
  assert.equal(events.length, 1);
  assert.throws(() => owner.createExperience({ profileId: 'missing', name: 'Nope' }), /profile/i);
  assert.equal(events.length, 1);
});
