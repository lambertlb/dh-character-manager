import test from 'node:test';
import assert from 'node:assert/strict';
import { RestManager } from '../../../src/app/managers/RestManager.ts';

import type {
  AppEventPublisher,
  CharacterProfilePlayState,
  ContributionDuration,
  DerivedDataState,
  IEnhancementManager,
  IEquipmentManager,
  ILevelingManager,
  IClassFeatureManager,
  IDiceResolutionManager,
  IRestManager,
  DiceResultCompletion,
  FavorBalanceSnapshot,
  DiceResultReadModel,
  DiceResultRequestInput,
  CharacterProfileCounterKey,
} from '../../../src/app/types.ts';

class FakeLevelingManager {
  tier = 2;

  getCurrentTier() {
    return this.tier;
  }
}

class FakeClassFeatureManager {
  favor: { current: number; maximum: number; tributeGain: number | null } | null = null;
  favorWrites: number[] = [];
  favorStored = false;
  getFavorBalanceSnapshot(): FavorBalanceSnapshot | null {
    if (!this.favor) return null;
    return this.favorStored
      ? { kind: 'saved', ownerFeatureId: 'favor', state: { featureId: 'favor', balance: this.favor.current } }
      : { kind: 'absent', ownerFeatureId: 'favor' };
  }
  restoreFavorBalance(snapshot: FavorBalanceSnapshot) {
    this.favorStored = snapshot.kind === 'saved';
    if (this.favor) this.favor.current = snapshot.kind === 'saved' ? snapshot.state.balance : 3;
  }
  getFavorReadModel() { return this.favor ? { ...this.favor } : null; }
  setFavor(value: number) {
    this.favorWrites.push(value);
    if (this.favor) { this.favor.current = Math.min(value, this.favor.maximum); this.favorStored = true; }
    return this.getFavorReadModel();
  }

  state: CharacterProfilePlayState = {
    markedHitPoints: 0,
    markedStress: 0,
    hope: 0,
    goldHandfuls: 0,
  };

  updates: Array<{ profileId: string; counter: CharacterProfileCounterKey; value: number }> = [];
  recoveries: Array<{ trigger: string; amount?: number }> = [];
  recoveryError: Error | null = null;
  attachedStress: number | null = null;
  extraAttachedStress: number | null = null;
  updateErrorProfiles = new Set<string>();
  recoveryHook: (() => void) | null = null;

  getPrimaryProfilePlayState(): CharacterProfilePlayState {
    return structuredClone(this.state);
  }

  updateProfileCounter(profileId: string, counter: CharacterProfileCounterKey, value: number) {
    this.updates.push({ profileId, counter, value });
    if (this.updateErrorProfiles.has(profileId)) throw new Error(`restore failed: ${profileId}`);
    if (profileId === 'attached' && counter === 'markedStress') {
      this.attachedStress = Math.max(0, Math.floor(value));
      return null;
    }
    if (profileId === 'attached-2' && counter === 'markedStress') {
      this.extraAttachedStress = Math.max(0, Math.floor(value));
      return null;
    }
    this.state[counter] = Math.max(0, Math.floor(value));
    return null;
  }

  recoverAttachedProfileCounters(trigger: string, amount?: number): [] {
    this.recoveryHook?.();
    if (this.recoveryError) throw this.recoveryError;
    this.recoveries.push({ trigger, ...(amount === undefined ? {} : { amount }) });
    if (this.attachedStress !== null) {
      this.attachedStress = Math.max(0, this.attachedStress - (amount ?? 1));
    }
    return [];
  }

  getAttachedProfileReadModels() {
    const profiles = this.attachedStress === null ? [] : [{
      profileId: 'attached', counters: [{ stateField: 'markedStress', value: this.attachedStress }],
    }];
    if (this.extraAttachedStress !== null) profiles.push({
      profileId: 'attached-2', counters: [{ stateField: 'markedStress', value: this.extraAttachedStress }],
    });
    return profiles as never;
  }
}

class FakeEquipmentManager {
  repaired: number[] = [];
  repairAllCount = 0;
  markedSlots = 3;
  markAttempts = 0;
  failMarkAttempts = new Set<number>();

  getEquippedArmorSlotReadModel() { return { markedSlots: this.markedSlots, maximumSlots: 6 } as never; }
  markEquippedArmorSlot() {
    this.markAttempts += 1;
    if (this.failMarkAttempts.has(this.markAttempts)) throw new Error('armor restore failed');
    this.markedSlots += 1;
    return {} as never;
  }
  unmarkEquippedArmorSlot() { this.markedSlots = Math.max(0, this.markedSlots - 1); return {} as never; }

  repairEquippedArmorSlots(amount: number) {
    this.repaired.push(amount);
    this.markedSlots = Math.max(0, this.markedSlots - amount);
    return {} as never;
  }

  repairAllEquippedArmorSlots() {
    this.repairAllCount += 1;
    return {} as never;
  }
}

class FakeDiceResolutionManager {
  next = 1;
  pending: DiceResultReadModel | null = null;
  created: DiceResultRequestInput[] = [];
  completionResult = 0;
  completionError: Error | null = null;

  getPendingDiceResultRequest(): DiceResultReadModel | null {
    return this.pending ? structuredClone(this.pending) : null;
  }

  createDiceResultRequest(input: DiceResultRequestInput): DiceResultReadModel {
    this.created.push(structuredClone(input));
    this.pending = {
      id: `request:${this.next}`,
      ...structuredClone(input),
      status: 'pending',
      displayText: input.displayText ?? input.actionLabel,
    };
    this.next += 1;
    return structuredClone(this.pending);
  }

  cancelDiceResultRequest(): DiceResultReadModel | null {
    const request = this.pending;
    this.pending = null;
    return request;
  }

  completeDiceResultRequest(requestId: string, result: number): DiceResultCompletion {
    if (this.completionError) throw this.completionError;
    if (!this.pending || this.pending.id !== requestId) {
      throw new Error('No matching pending dice-result request exists.');
    }
    const request = this.pending;
    this.pending = null;
    this.completionResult = result;
    return { request, result };
  }

  validateDiceResultCompletion(requestId: string, result: number): DiceResultCompletion {
    if (!this.pending || this.pending.id !== requestId) {
      throw new Error('No matching pending dice-result request exists.');
    }
    return { request: structuredClone(this.pending), result };
  }
}

class FakeEnhancementManager {
  expirations: Array<ContributionDuration | readonly ContributionDuration[]> = [];
  error: Error | null = null;

  expireContributionsByDuration(durations: ContributionDuration | readonly ContributionDuration[]): DerivedDataState {
    if (this.error) throw this.error;
    this.expirations.push(Array.isArray(durations) ? [...durations] : durations);
    return { requests: [], contributions: [] };
  }
}

class FakeEventPublisher implements Pick<AppEventPublisher, 'publishRestCompleted'> {
  events: Array<{ profileId: string; kind: 'short' | 'long' }> = [];

  publishRestCompleted(event: { profileId: string; kind: 'short' | 'long' }): void {
    this.events.push(structuredClone(event));
  }
}

function createHarness() {
  const leveling = new FakeLevelingManager();
  const profiles = new FakeClassFeatureManager();
  const equipment = new FakeEquipmentManager();
  const resolution = new FakeDiceResolutionManager();
  const enhancements = new FakeEnhancementManager();
  const events = new FakeEventPublisher();
  const manager: IRestManager = new RestManager({
    eventBus: events,
    levelingManager: leveling as unknown as Pick<ILevelingManager, 'getCurrentTier'>,
    classFeatureManager: profiles as unknown as Pick<
      IClassFeatureManager,
      'getPrimaryProfilePlayState' | 'getAttachedProfileReadModels' | 'updateProfileCounter' | 'recoverAttachedProfileCounters'
    >,
    equipmentManager: equipment as unknown as Pick<
      IEquipmentManager,
      'getEquippedArmorSlotReadModel' | 'markEquippedArmorSlot' | 'unmarkEquippedArmorSlot'
      | 'repairEquippedArmorSlots' | 'repairAllEquippedArmorSlots'
    >,
    diceResolutionManager: resolution as unknown as IDiceResolutionManager,
    enhancementManager: enhancements as unknown as Pick<IEnhancementManager, 'expireContributionsByDuration'>,
  });

  return { manager, leveling, profiles, equipment, resolution, enhancements, events };
}

test('all public IRestManager members are available', () => {
  const { manager } = createHarness();
  const members: Array<keyof IRestManager> = [
    'getReadModel',
    'applyRestMove',
    'completeRestDiceResult',
    'completeRest',
  ];

  assert.deepEqual(members.map((member) => typeof manager[member]), members.map(() => 'function'));
});

test('getReadModel composes owner tier, rest options, repeatable slots, moves, and reminders', () => {
  const { manager } = createHarness();
  const model = manager.getReadModel();

  assert.equal(model.characterTier, 2);
  assert.deepEqual(model.restOptions.map((option) => option.id), ['short', 'long']);
  assert.deepEqual(model.downtimeMoveSlots.map((slot) => [slot.id, slot.allowDuplicateMoves]), [
    ['slot-1', true],
    ['slot-2', true],
  ]);
  assert.deepEqual(model.moves.short.map((move) => move.id), [
    'tend-to-wounds',
    'clear-stress',
    'repair-armor',
    'prepare',
  ]);
  assert.deepEqual(model.moves.long.map((move) => move.id), [
    'tend-to-all-wounds',
    'clear-all-stress',
    'repair-all-armor',
    'prepare',
    'work-on-a-project',
  ]);
  assert.equal(model.moves.short.find((move) => move.id === 'tend-to-wounds')?.fixedModifier, 2);
  assert.equal(model.moves.short.find((move) => move.id === 'repair-armor')?.target, 'resource.current_armor_slots');
  assert.deepEqual(model.moves.short.find((move) => move.id === 'prepare')?.prepareOptions?.map((entry) => entry.id), [
    'solo',
    'party',
  ]);
  assert.deepEqual(model.reminders.map((reminder) => reminder.id), ['gm-fear']);

  model.moves.short[0].label = 'changed';
  assert.equal(manager.getReadModel().moves.short[0].label, 'Tend to Wounds');
});

test('getReadModel derives tier from the latest owner snapshots', () => {
  const { manager, leveling } = createHarness();
  leveling.tier = 1;
  assert.equal(manager.getReadModel().characterTier, 1);
  leveling.tier = 3;
  assert.equal(manager.getReadModel().characterTier, 3);
});

test('short-rest dice moves create the shared request without changing owner state', () => {
  const { manager, profiles, equipment, resolution } = createHarness();
  profiles.state.markedHitPoints = 6;

  const result = manager.applyRestMove({ restKind: 'short', moveId: 'tend-to-wounds' });

  assert.equal(result.status, 'dice_result_requested');
  assert.deepEqual(resolution.created, [{
    sourceKind: 'rest',
    sourceId: 'short:tend-to-wounds',
    actionLabel: 'Tend to Wounds',
    target: 'resource.current_hit_points',
    operation: 'subtract',
    diceAmount: { kind: 'dice', count: 1, dieSize: 4 },
    fixedModifier: 2,
    displayText: 'Tend to Wounds: roll 1d4 + Tier, then enter the d4 result.',
  }]);
  assert.equal(profiles.state.markedHitPoints, 6);
  assert.deepEqual(equipment.repaired, []);
});

test('completeRestDiceResult routes HP and Stress recovery to the exact profile counters', () => {
  const { manager, profiles } = createHarness();
  profiles.state.markedHitPoints = 6;
  const hp = manager.applyRestMove({ restKind: 'short', moveId: 'tend-to-wounds' });
  manager.completeRestDiceResult(hp.diceResultRequest?.id ?? '', 3);
  assert.deepEqual(profiles.updates.at(-1), {
    profileId: 'primary',
    counter: 'markedHitPoints',
    value: 1,
  });

  profiles.state.markedStress = 2;
  const stress = manager.applyRestMove({ restKind: 'short', moveId: 'clear-stress' });
  manager.completeRestDiceResult(stress.diceResultRequest?.id ?? '', 4);
  assert.deepEqual(profiles.updates.at(-1), {
    profileId: 'primary',
    counter: 'markedStress',
    value: 0,
  });
});

test('completeRestDiceResult routes Armor Slot recovery only to EquipmentManager', () => {
  const { manager, profiles, equipment } = createHarness();
  const result = manager.applyRestMove({ restKind: 'short', moveId: 'repair-armor' });

  manager.completeRestDiceResult(result.diceResultRequest?.id ?? '', 3);

  assert.deepEqual(equipment.repaired, [5]);
  assert.deepEqual(profiles.updates, []);
});

test('Armor repair is compensated and its dice request remains pending when completion fails', () => {
  const { manager, equipment, resolution } = createHarness();
  manager.applyRestMove({ restKind: 'short', moveId: 'repair-armor' });
  resolution.completionError = new Error('completion failed');
  assert.throws(() => manager.completeRestDiceResult(resolution.pending!.id, 2), /completion failed/u);
  assert.equal(equipment.markedSlots, 3);
  assert.ok(resolution.pending);
});

test('Armor compensation attempts every remaining slot and preserves the workflow error', () => {
  const { manager, equipment, resolution } = createHarness();
  manager.applyRestMove({ restKind: 'short', moveId: 'repair-armor' });
  resolution.completionError = new Error('completion failed');
  equipment.failMarkAttempts.add(1);
  assert.throws(() => manager.completeRestDiceResult(resolution.pending!.id, 2), /completion failed/u);
  assert.equal(equipment.markAttempts, 3);
  assert.equal(equipment.markedSlots, 2);
  assert.ok(resolution.pending);
});

test('completeRestDiceResult rejects requests that are not owned by a Rest dice move', () => {
  const { manager, resolution } = createHarness();
  resolution.pending = {
    id: 'request:other',
    sourceKind: 'equipment',
    sourceId: 'item:potion',
    actionLabel: 'Potion',
    target: 'resource.current_hit_points',
    operation: 'add',
    diceAmount: { kind: 'dice', count: 1, dieSize: 4 },
    status: 'pending',
    displayText: 'Potion',
  };

  assert.throws(
    () => manager.completeRestDiceResult('request:other', 2),
    /not owned by Rest/i,
  );
});

test('long-rest recovery routes profile counters and Armor Slots to their distinct owners', () => {
  const { manager, profiles, equipment } = createHarness();
  profiles.state.markedHitPoints = 4;
  profiles.state.markedStress = 3;

  manager.applyRestMove({ restKind: 'long', moveId: 'tend-to-all-wounds' });
  manager.applyRestMove({ restKind: 'long', moveId: 'clear-all-stress' });
  manager.applyRestMove({ restKind: 'long', moveId: 'repair-all-armor' });

  assert.deepEqual(profiles.updates, [
    { profileId: 'primary', counter: 'markedHitPoints', value: 0 },
    { profileId: 'primary', counter: 'markedStress', value: 0 },
  ]);
  assert.equal(equipment.repairAllCount, 1);
});

test('Prepare validates its option and delegates Hope capacity enforcement to ClassFeatureManager', () => {
  const { manager, profiles } = createHarness();
  profiles.state.hope = 5;

  manager.applyRestMove({ restKind: 'short', moveId: 'prepare', prepareMode: 'party' });
  manager.applyRestMove({ restKind: 'short', moveId: 'prepare', prepareMode: 'solo' });

  assert.deepEqual(profiles.updates, [
    { profileId: 'primary', counter: 'hope', value: 7 },
    { profileId: 'primary', counter: 'hope', value: 8 },
  ]);
  assert.throws(
    () => manager.applyRestMove({ restKind: 'short', moveId: 'prepare' }),
    /prepare mode/i,
  );
});

test('reminder moves return reminder-only results without owner mutations', () => {
  const { manager, profiles, equipment, resolution } = createHarness();
  const result = manager.applyRestMove({ restKind: 'long', moveId: 'work-on-a-project' });

  assert.equal(result.status, 'reminder_only');
  assert.equal(result.reminder?.id, 'work-on-a-project');
  assert.deepEqual(profiles.updates, []);
  assert.equal(equipment.repairAllCount, 0);
  assert.equal(resolution.pending, null);
});

test('rest commands reject invalid rest kinds and moves without owner mutations', () => {
  const { manager, profiles, equipment } = createHarness();

  assert.throws(
    () => manager.applyRestMove({ restKind: 'short', moveId: 'tend-to-all-wounds' }),
    /not available/i,
  );
  assert.throws(
    () => manager.applyRestMove({ restKind: 'invalid' as never, moveId: 'prepare', prepareMode: 'solo' }),
    /rest kind/i,
  );
  assert.deepEqual(profiles.updates, []);
  assert.equal(equipment.repairAllCount, 0);
});

test('completeRest expires exact durations before publishing typed successful rest completion', () => {
  const { manager, enhancements, events, profiles } = createHarness();

  manager.completeRest({ restKind: 'short' });
  manager.completeRest({ restKind: 'long' });

  assert.deepEqual(enhancements.expirations, [
    ['until_short_rest'],
    ['until_short_rest', 'until_long_rest'],
  ]);
  assert.deepEqual(events.events, [
    { profileId: 'primary', kind: 'short' },
    { profileId: 'primary', kind: 'long' },
  ]);
  assert.deepEqual(profiles.recoveries, [{ trigger: 'long_rest_start' }]);
  assert.throws(
    () => manager.completeRest({ restKind: 'invalid' as never }),
    /rest kind/i,
  );

  enhancements.error = new Error('ledger failed');
  assert.throws(() => manager.completeRest({ restKind: 'short' }), /ledger failed/);
  assert.equal(events.events.length, 2);
});

test('Stress downtime recovery mirrors only the exact committed primary delta through counter policy', () => {
  const { manager, profiles, resolution } = createHarness();
  profiles.state.markedStress = 2;
  manager.applyRestMove({ restKind: 'short', moveId: 'clear-stress' });
  assert.ok(resolution.pending);
  manager.completeRestDiceResult(resolution.pending!.id, 4);
  assert.deepEqual(profiles.recoveries, [{
    trigger: 'primary_downtime_stress_cleared', amount: 2,
  }]);
});

test('zero actual Stress recovery performs no attached-profile counter-policy command', () => {
  const { manager, profiles, resolution } = createHarness();
  profiles.state.markedStress = 0;
  manager.applyRestMove({ restKind: 'short', moveId: 'clear-stress' });
  manager.completeRestDiceResult(resolution.pending!.id, 4);
  assert.deepEqual(profiles.recoveries, []);
});

test('failed attached-profile Stress recovery compensates the committed primary counter', () => {
  const { manager, profiles, resolution } = createHarness();
  profiles.state.markedStress = 3;
  profiles.recoveryError = new Error('profile recovery failed');
  manager.applyRestMove({ restKind: 'short', moveId: 'clear-stress' });
  assert.throws(
    () => manager.completeRestDiceResult(resolution.pending!.id, 2),
    /profile recovery failed/u,
  );
  assert.equal(profiles.state.markedStress, 3);
  assert.ok(resolution.pending);
});

test('clear-all Stress attempts every restoration and preserves the attached recovery error', () => {
  const { manager, profiles } = createHarness();
  profiles.state.markedStress = 3;
  profiles.attachedStress = 4;
  profiles.extraAttachedStress = 5;
  profiles.recoveryHook = () => {
    profiles.attachedStress = 0;
    profiles.extraAttachedStress = 0;
  };
  profiles.recoveryError = new Error('profile recovery failed');
  profiles.updateErrorProfiles.add('attached');

  assert.throws(
    () => manager.applyRestMove({ restKind: 'long', moveId: 'clear-all-stress' }),
    /profile recovery failed/u,
  );
  assert.equal(profiles.state.markedStress, 3);
  assert.equal(profiles.extraAttachedStress, 5);
  assert.ok(profiles.updates.some((entry) => entry.profileId === 'attached'));
  assert.ok(profiles.updates.some((entry) => entry.profileId === 'attached-2'));
  assert.ok(profiles.updates.some((entry) => entry.profileId === 'primary' && entry.value === 3));
});

test('failed long-rest enhancement expiration restores attached counters and publishes no event', () => {
  const { manager, profiles, enhancements, events } = createHarness();
  profiles.attachedStress = 3;
  enhancements.error = new Error('ledger failed');
  assert.throws(() => manager.completeRest({ restKind: 'long' }), /ledger failed/u);
  assert.equal(profiles.attachedStress, 3);
  assert.deepEqual(events.events, []);
});

test('tribute uses normal slots, defers until completion, caps twice and compensates failed completion', () => {
  const { manager, profiles, enhancements } = createHarness();
  const tribute = { restKind: 'short', moveId: 'pay-tribute' } as const;
  assert.throws(() => manager.applyRestMove(tribute));
  profiles.favor = { current: 1, maximum: 6, tributeGain: 1 };
  for (const kind of ['short', 'long'] as const) {
    assert.ok(manager.getReadModel().moves[kind].some(move => move.id === 'pay-tribute'));
  }
  assert.equal(manager.applyRestMove(tribute).status, 'deferred');
  assert.deepEqual(profiles.favorWrites, []);
  manager.completeRest({ restKind: 'short' });
  assert.equal(profiles.favor.current, 1);
  profiles.favor.tributeGain = 3;
  manager.completeRest({ restKind: 'short', completedMoves: [tribute, tribute] });
  assert.equal(profiles.favor.current, 6);
  assert.deepEqual(profiles.favorWrites, [7]);
  profiles.favor.current = 3;
  profiles.favorStored = false;
  enhancements.error = new Error('expiry failed');
  assert.throws(() => manager.completeRest({ restKind: 'short', completedMoves: [tribute] }), /expiry failed/iu);
  assert.equal(profiles.favor.current, 3);
  assert.equal(profiles.favorStored, false);
});

test('tribute completion rejects invalid or pending plans before mutating and zero gain stores nothing', () => {
  const { manager, profiles, resolution } = createHarness();
  profiles.favor = { current: 3, maximum: 6, tributeGain: 0 };
  const tribute = { restKind: 'short', moveId: 'pay-tribute' } as const;
  manager.completeRest({ restKind: 'short', completedMoves: [tribute] });
  assert.deepEqual(profiles.favorWrites, []);
  assert.equal(profiles.favorStored, false);
  profiles.favor.tributeGain = 2;
  for (const completedMoves of [
    [tribute, tribute, tribute],
    [{ ...tribute, restKind: 'long' as const }],
    [{ ...tribute, moveId: 'unknown' as never }],
  ]) assert.throws(() => manager.completeRest({ restKind: 'short', completedMoves }));
  resolution.pending = {} as DiceResultReadModel;
  assert.throws(() => manager.completeRest({ restKind: 'short', completedMoves: [tribute] }), /pending roll/iu);
  assert.deepEqual(profiles.favorWrites, []);
  assert.equal(profiles.favorStored, false);
});
