import test from 'node:test';
import assert from 'node:assert/strict';

import { EffectsManager } from '../../../src/app/managers/EffectsManager.ts';
import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';

import type {
  AppEventBus,
  CharacterTraitId,
  DomainCardActionSource,
  FeatureActionDefinition,
  AppEvents,
  CharacterPlayState,
  DerivedDataEnhancementTemplateSource,
  EnhancementContributionRequest,
  EnhancementEntry,
  PersistedEnhancementContribution,
  FeatureActionActivationInput,
} from '../../../src/app/types.ts';

const PRIMARY = 'primary';
const EVASION = CharacterScalarDefinition.COMBAT_EVASION.key;
const PROFICIENCY = CharacterScalarDefinition.COMBAT_PROFICIENCY.key;
const SEVERE = CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD.key;
const STRENGTH = CharacterScalarDefinition.TRAIT_STRENGTH.key;

function runtimeState(): CharacterPlayState {
  return {
    profiles: [{
      id: PRIMARY,
      kind: 'character',
      baseValues: {} as never,
      playState: { markedHitPoints: 0, markedStress: 0, hope: 0, goldHandfuls: 0 },
      progression: { selectedOptionIds: [], resolvedRequestIds: [], contributionIds: [] },
    }],
    featureActionActivations: [],
    featureActionUses: [],
  };
}

function fixedAction() {
  return {
    id: 'focused-state',
    activationLabel: 'Activate Focused State',
    sourceText: 'Gain Evasion until your next rest.',
    usageLimit: { count: 1 },
    recharge: { kind: 'long_rest' as const },
    effectExpiration: { kind: 'next_rest' as const },
    selectionCount: 1,
    options: [{
      id: 'evasion',
      label: 'Gain Evasion.',
      sourceText: 'Gain Evasion.',
      enhancements: [{
        id: 'focused-evasion',
        effects: [{
          type: 'modifier' as const,
          target: EVASION,
          operation: 'add' as const,
          amount: { kind: 'fixed' as const, value: 2 },
        }],
      }],
      outcomes: [],
    }],
  };
}

function lookupAction() {
  return {
    ...fixedAction(),
    id: 'earth-state',
    usageLimit: undefined,
    recharge: undefined,
    options: [{
      id: 'threshold',
      label: 'Gain a threshold bonus.',
      sourceText: 'Gain a threshold bonus.',
      enhancements: [{
        id: 'earth-threshold',
        effects: [{
          type: 'modifier' as const,
          target: SEVERE,
          operation: 'add' as const,
          amount: { kind: 'scalar_lookup' as const, target: PROFICIENCY },
        }],
      }],
      outcomes: [],
    }],
  };
}

function transcendenceAction() {
  return {
    ...fixedAction(),
    id: 'transcendence',
    activationLabel: 'Activate Transcendence',
    selectionCount: 2,
    options: [{
      id: 'severe-threshold',
      label: 'Gain Severe threshold.',
      sourceText: 'Gain Severe threshold.',
      enhancements: [{
        id: 'transcendence-severe',
        effects: [{
          type: 'modifier' as const,
          target: SEVERE,
          operation: 'add' as const,
          amount: { kind: 'fixed' as const, value: 4 },
        }],
      }],
      outcomes: [],
    }, {
      id: 'character-trait',
      label: 'Gain a trait bonus.',
      sourceText: 'Gain a trait bonus.',
      targetInput: {
        kind: 'singleton_scalar' as const,
        label: 'Character trait',
        category: 'trait',
        required: true as const,
      },
      enhancements: [{
        id: 'transcendence-trait',
        effects: [{
          type: 'modifier' as const,
          target: { kind: 'selected_target' as const },
          operation: 'add' as const,
          amount: { kind: 'fixed' as const, value: 1 },
        }],
      }],
      outcomes: [],
    }],
  };
}

function diceAction() {
  return {
    ...fixedAction(),
    id: 'dice-state',
    options: [{
      id: 'dice',
      label: 'Roll for Evasion.',
      sourceText: 'Roll for Evasion.',
      enhancements: [{
        id: 'dice-evasion',
        effects: [{
          type: 'modifier' as const,
          target: EVASION,
          operation: 'add' as const,
          amount: { kind: 'dice' as const, count: 1, dieSize: 6 as const },
        }],
      }],
      outcomes: [],
    }],
  };
}

function displayOnlyAction() {
  return {
    ...fixedAction(),
    id: 'mode-state',
    usageLimit: undefined,
    recharge: undefined,
    effectExpiration: { kind: 'manual' as const },
    options: [{
      id: 'air',
      label: 'Air: You can hover.',
      sourceText: 'Air: You can hover.',
      enhancements: [],
      outcomes: [],
    }],
  };
}

function nextRestRechargeAction() {
  return {
    ...displayOnlyAction(),
    id: 'next-rest-state',
    usageLimit: { count: 1 },
    recharge: { kind: 'next_rest' as const },
    effectExpiration: { kind: 'next_rest' as const },
  };
}

function sceneRechargeAction() {
  return {
    ...displayOnlyAction(),
    id: 'scene-state',
    usageLimit: { count: 1 },
    recharge: { kind: 'long_rest' as const },
    effectExpiration: { kind: 'scene' as const },
  };
}

function nextLongRestAction() {
  return {
    ...displayOnlyAction(),
    id: 'next-long-rest-state',
    effectExpiration: { kind: 'next_long_rest' as const },
  };
}

function manualRechargeAction() {
  return {
    ...displayOnlyAction(),
    id: 'manual-recharge-state',
    usageLimit: { count: 1 },
    recharge: { kind: 'next_rest' as const },
    effectExpiration: { kind: 'manual' as const },
  };
}

class FakeEventBus implements AppEventBus {
  readonly handlers = new Map<keyof AppEvents, Set<(event: never) => void>>();

  on<Key extends keyof AppEvents>(type: Key, handler: (event: AppEvents[Key]) => void): void {
    const handlers = this.handlers.get(type) ?? new Set();
    handlers.add(handler as (event: never) => void);
    this.handlers.set(type, handlers);
  }

  off<Key extends keyof AppEvents>(type: Key, handler: (event: AppEvents[Key]) => void): void {
    this.handlers.get(type)?.delete(handler as (event: never) => void);
  }

  #publish<Key extends keyof AppEvents>(type: Key, event: AppEvents[Key]): void {
    this.handlers.get(type)?.forEach((handler) => handler(event as never));
  }

  publishPackChanged(event: AppEvents['pack:changed']): void { this.#publish('pack:changed', event); }
  publishCharacterChanged(event: AppEvents['character:changed']): void { this.#publish('character:changed', event); }
  publishDerivedDataRequestsChanged(event: AppEvents['derived-data:requests-changed']): void { this.#publish('derived-data:requests-changed', event); }
  publishDerivedDataContributionsChanged(event: AppEvents['derived-data:contributions-changed']): void { this.#publish('derived-data:contributions-changed', event); }
  publishDerivedScalarValuesChanged(event: AppEvents['derived-data:values-changed']): void { this.#publish('derived-data:values-changed', event); }
  publishLevelingSelectionChanged(event: AppEvents['leveling:selection-changed']): void { this.#publish('leveling:selection-changed', event); }
  publishRestCompleted(event: AppEvents['runtime-rest:completed']): void { this.#publish('runtime-rest:completed', event); }
}

class FakePackOwner {
  loaded = true;
  isPackLoaded() { return this.loaded; }
  classActions = [fixedAction()];
  subclassActions = [
    lookupAction(),
    transcendenceAction(),
    diceAction(),
    displayOnlyAction(),
    nextRestRechargeAction(),
    sceneRechargeAction(),
    nextLongRestAction(),
    manualRechargeAction(),
  ];

  getEffectsPackReadModel() { return { conditions: [] }; }
  getEnhancementProvenanceReadModel() { return null; }

  getClassPackReadModel() {
    return {
      classes: [{
        id: 'sorcerer',
        name: 'Sorcerer',
        features: [{
          id: 'sorcerer:hope',
          name: 'Sorcerer Hope',
          text: 'Hope feature.',
          kind: 'hope',
          buildChoices: [],
          runtimeActions: structuredClone(this.classActions),
        }],
        subclasses: [{
          id: 'elemental-origin',
          classId: 'sorcerer',
          name: 'Elemental Origin',
          features: [{
            id: 'elemental-mastery',
            name: 'Elemental Mastery',
            text: 'Mastery feature.',
            kind: 'upgrade',
            buildChoices: [],
            runtimeActions: structuredClone(this.subclassActions),
          }],
        }],
      }],
    };
  }
}

class FakeCharacterOwner {
  level = 1;
  getAdvancementState() { return { level: this.level }; }
  state = runtimeState();
  classState = {
    primary: {
      slot: 'primary' as const,
      source: 'base' as const,
      classId: 'sorcerer',
      subclassId: 'elemental-origin',
    },
    secondary: { slot: 'secondary' as const, source: 'multiclass' as const, enabled: false },
  };
  writes = 0;
  replaceError: Error | null = null;

  getPlayState() { return structuredClone(this.state); }
  getClassState() { return structuredClone(this.classState); }
  replacePlayState(state: CharacterPlayState) {
    if (this.replaceError) throw this.replaceError;
    this.state = structuredClone(state);
    this.writes += 1;
    return {} as never;
  }
}

class FakeSubsystemActionOwner {
  sources: unknown[] = [];
  getSelectedSubsystemRuntimeActionSources() { return structuredClone(this.sources); }
}

class FakeProfileCounterOwner {
  primary = { markedHitPoints: 0, markedStress: 2, hope: 1, goldHandfuls: 0 };
  companionStress = 2;
  calls: Array<{ profileId: string; counter: string; value: number }> = [];
  failAtCall = 0;
  failAtCalls = new Set<number>();

  getPrimaryProfilePlayState() { return structuredClone(this.primary); }
  getAttachedProfileReadModels() {
    return [{ profileId: 'companion', counters: [{ stateField: 'markedStress', value: this.companionStress }] }];
  }
  updateProfileCounter(profileId: string, counter: keyof typeof this.primary, value: number) {
    this.calls.push({ profileId, counter, value });
    if (this.failAtCall === this.calls.length || this.failAtCalls.has(this.calls.length)) {
      throw new Error('counter owner failed');
    }
    if (profileId === PRIMARY) this.primary[counter] = value;
    else this.companionStress = value;
    return {} as never;
  }
}

class FakeDomainCardsOwner {
  active = [{
    id: 'elemental-mastery',
    classId: 'sorcerer',
    subclassId: 'elemental-origin',
    subclassSource: 'primary',
  }];

  getActiveSubclassCardDetails() { return structuredClone(this.active) as never; }
}

class FakeDerivedOwner {
  reads = 0;
  values = new Map([[PROFICIENCY, 3], [EVASION, 10], [SEVERE, 12], [STRENGTH, 1]]);

  getSnapshot(profileId: string) {
    this.reads += 1;
    return { profileId, profileKind: 'character', values: new Map(this.values) } as never;
  }
}

class FakeEnhancementOwner {
  state: { requests: never[]; contributions: EnhancementEntry[] } = { requests: [], contributions: [] };
  translations: Array<{ records: unknown; source: DerivedDataEnhancementTemplateSource }> = [];
  reconciles: EnhancementContributionRequest[] = [];
  removals: Array<{ sourceKind: string; sourceIds: string | readonly string[] }> = [];
  duplicateTranslationIds = false;
  reconcileError: Error | null = null;

  getSnapshot() { return structuredClone(this.state); }

  getContributionsBySource(sourceKind: string, sourceId: string): EnhancementEntry[] {
    return structuredClone(this.state.contributions.filter((entry) => (
      entry.sourceKind === sourceKind && entry.sourceId === sourceId
    )));
  }

  createContributionsFromEnhancementRecords(records: unknown, source: DerivedDataEnhancementTemplateSource) {
    this.translations.push({ records: structuredClone(records), source: structuredClone(source) });
    const templates = records as Array<{
      id: string;
      duration: { kind: PersistedEnhancementContribution['duration'] };
      effects: Array<{
        target: PersistedEnhancementContribution['target'];
        operation: PersistedEnhancementContribution['operation'];
        amount: PersistedEnhancementContribution['amount'];
      }>;
    }>;
    const contributions = templates.flatMap((template) => template.effects.map((effect, index) => ({
      id: `runtime:${template.id}:${index + 1}`,
      sourceKind: source.sourceKind,
      sourceId: source.sourceId,
      profileId: source.profileId,
      target: effect.target,
      operation: effect.operation,
      amount: effect.amount,
      duration: template.duration.kind,
      optionId: source.optionId,
      featureId: source.featureId,
      templateId: template.id,
    })));
    return this.duplicateTranslationIds && contributions[0]
      ? [...contributions, structuredClone(contributions[0])]
      : contributions;
  }

  reconcileSourceContributions(request: EnhancementContributionRequest) {
    this.reconciles.push(structuredClone(request));
    if (this.reconcileError) throw this.reconcileError;
    this.state.contributions = [
      ...this.state.contributions.filter((entry) => (
        entry.sourceKind !== request.sourceKind || entry.sourceId !== request.sourceId
      )),
      ...structuredClone(request.contributions),
    ];
    return this.getSnapshot();
  }

  removeRequestsAndContributionsBySource(sourceKind: string, sourceIds: string | readonly string[]) {
    this.removals.push({ sourceKind, sourceIds: structuredClone(sourceIds) });
    const ids = new Set(typeof sourceIds === 'string' ? [sourceIds] : sourceIds);
    this.state.contributions = this.state.contributions.filter((entry) => (
      entry.sourceKind !== sourceKind || !ids.has(entry.sourceId)
    ));
    return this.getSnapshot();
  }
}

function createHarness(capabilities: {
  domainSources?: () => readonly DomainCardActionSource[];
  traits?: () => readonly CharacterTraitId[];
} = {}) {
  const eventBus = new FakeEventBus();
  const pack = new FakePackOwner();
  const character = new FakeCharacterOwner();
  const cards = new FakeDomainCardsOwner();
  const derived = new FakeDerivedOwner();
  const enhancements = new FakeEnhancementOwner();
  const leveling = new FakeSubsystemActionOwner();
  const counters = new FakeProfileCounterOwner();
  const manager = new EffectsManager({
    eventBus,
    packManager: pack as never,
    customContentManager: { getCustomEffects: () => [] },
    characterManager: character as never,
    domainCardsManager: cards as never,
    ...(capabilities.domainSources ? { domainActionSource: { getActiveDomainActionSources: capabilities.domainSources } } : {}),
    ...(capabilities.traits ? { spellcastTraitSource: { getSelectedSpellcastTraits: capabilities.traits } } : {}),
    derivedDataManager: derived as never,
    enhancementManager: enhancements as never,
    levelingManager: leveling as never,
    classFeatureManager: counters as never,
  });
  return { eventBus, pack, character, cards, derived, enhancements, leveling, counters, manager };
}

function subclassActivation(actionId: string, selections: FeatureActionActivationInput['selections']) {
  return {
    sourceKind: 'subclass' as const,
    sourceId: 'elemental-origin',
    actionId,
    profileId: PRIMARY,
    selections,
  };
}

function subsystemAction(outcomes: unknown[], actionId = 'creature-comfort') {
  return {
    sourceKind: 'subsystem_training', sourceId: 'selection:companion:module:comfort:box-1',
    profileId: 'companion', moduleId: 'module', optionId: 'comfort', boxId: 'box-1',
    action: {
      id: actionId, activationLabel: 'Creature Comfort', sourceText: 'Comfort.',
      usageLimit: { count: 1 }, recharge: { kind: 'next_rest' },
      effectExpiration: { kind: 'manual' }, selectionCount: 1,
      options: [{ id: 'choice', label: 'Choice', sourceText: 'Choice.', enhancements: [], outcomes }],
    },
  };
}

function subsystemActivation(actionId = 'creature-comfort') {
  return {
    sourceKind: 'subsystem_training' as const,
    sourceId: 'selection:companion:module:comfort:box-1', actionId, profileId: 'companion',
    selections: [{ optionId: 'choice' }],
  };
}

test('selected subsystem actions are exact-profile gated and persist only canonical identity', () => {
  const { manager, leveling, character } = createHarness();
  character.state.profiles.push({
    id: 'companion', kind: 'companion', baseValues: {} as never,
    playState: { markedHitPoints: 0, markedStress: 2, hope: 0, goldHandfuls: 0 },
    progression: { selectedOptionIds: [], resolvedRequestIds: [], contributionIds: [] },
  });
  character.state.profiles.push({
    id: 'other', kind: 'companion', baseValues: {} as never,
    playState: { markedHitPoints: 0, markedStress: 0, hope: 0, goldHandfuls: 0 },
    progression: { selectedOptionIds: [], resolvedRequestIds: [], contributionIds: [] },
  });
  leveling.sources = [subsystemAction([])];
  assert.equal(manager.getFeatureActionsReadModel('other').actions.some((entry) => (
    entry.sourceKind === 'subsystem_training'
  )), false);
  manager.activateFeatureAction(subsystemActivation());
  assert.deepEqual(character.state.featureActionUses[0], {
    sourceKind: 'subsystem_training', sourceId: 'selection:companion:module:comfort:box-1',
    actionId: 'creature-comfort', profileId: 'companion', spentUses: 1,
  });
  leveling.sources = [];
  assert.throws(() => manager.activateFeatureAction(subsystemActivation()), /owned|available/i);
});

test('Creature Comfort applies either generic outcome and commits use last', () => {
  const cases = [
    [{ kind: 'adjust_primary_resource', resource: 'hope', operation: 'add', amount: 1 }],
    [
      { kind: 'adjust_primary_resource', resource: 'stress', operation: 'subtract', amount: 1 },
      { kind: 'adjust_profile_counter', stateField: 'markedStress', operation: 'subtract', amount: 1 },
    ],
  ];
  for (const outcomes of cases) {
    const { manager, leveling, character, counters, enhancements } = createHarness();
    character.state.profiles.push({ id: 'companion', kind: 'companion', baseValues: {} as never,
      playState: { markedHitPoints: 0, markedStress: 2, hope: 0, goldHandfuls: 0 },
      progression: { selectedOptionIds: [], resolvedRequestIds: [], contributionIds: [] } });
    leveling.sources = [subsystemAction(outcomes)];
    manager.activateFeatureAction(subsystemActivation());
    assert.equal(character.state.featureActionUses[0]?.spentUses, 1);
    assert.equal(enhancements.reconciles.length, 0);
    if (outcomes.length === 1) assert.equal(counters.primary.hope, 2);
    else assert.deepEqual([counters.primary.markedStress, counters.companionStress], [1, 1]);
  }
});

test('Creature Comfort compensates every completed outcome and preserves the original failure', () => {
  const { manager, leveling, character, counters } = createHarness();
  character.state.profiles.push({ id: 'companion', kind: 'companion', baseValues: {} as never,
    playState: { markedHitPoints: 0, markedStress: 2, hope: 0, goldHandfuls: 0 },
    progression: { selectedOptionIds: [], resolvedRequestIds: [], contributionIds: [] } });
  leveling.sources = [subsystemAction([
    { kind: 'adjust_primary_resource', resource: 'stress', operation: 'subtract', amount: 1 },
    { kind: 'adjust_profile_counter', stateField: 'markedStress', operation: 'subtract', amount: 1 },
  ])];
  counters.failAtCall = 2;
  assert.throws(() => manager.activateFeatureAction(subsystemActivation()), /counter owner failed/);
  assert.deepEqual([counters.primary.markedStress, counters.companionStress], [2, 2]);
  assert.deepEqual(character.state.featureActionUses, []);
});

test('Creature Comfort first-owner failure commits no outcome or use state', () => {
  const { manager, leveling, character, counters } = createHarness();
  character.state.profiles.push({ id: 'companion', kind: 'companion', baseValues: {} as never,
    playState: { markedHitPoints: 0, markedStress: 2, hope: 0, goldHandfuls: 0 },
    progression: { selectedOptionIds: [], resolvedRequestIds: [], contributionIds: [] } });
  leveling.sources = [subsystemAction([
    { kind: 'adjust_primary_resource', resource: 'stress', operation: 'subtract', amount: 1 },
    { kind: 'adjust_profile_counter', stateField: 'markedStress', operation: 'subtract', amount: 1 },
  ])];
  counters.failAtCall = 1;
  assert.throws(() => manager.activateFeatureAction(subsystemActivation()), /counter owner failed/);
  assert.deepEqual([counters.primary.markedStress, counters.companionStress], [2, 2]);
  assert.deepEqual(character.state.featureActionUses, []);
});

test('Creature Comfort attempts remaining compensation and preserves the original workflow error', () => {
  const { manager, leveling, character, counters } = createHarness();
  character.state.profiles.push({ id: 'companion', kind: 'companion', baseValues: {} as never,
    playState: { markedHitPoints: 0, markedStress: 2, hope: 0, goldHandfuls: 0 },
    progression: { selectedOptionIds: [], resolvedRequestIds: [], contributionIds: [] } });
  leveling.sources = [subsystemAction([
    { kind: 'adjust_primary_resource', resource: 'stress', operation: 'subtract', amount: 1 },
    { kind: 'adjust_profile_counter', stateField: 'markedStress', operation: 'subtract', amount: 1 },
  ])];
  character.replaceError = new Error('original use persistence failure');
  counters.failAtCalls.add(3);
  assert.throws(() => manager.activateFeatureAction(subsystemActivation()), /original use persistence failure/);
  assert.deepEqual(counters.calls.map(({ profileId, value }) => [profileId, value]), [
    ['primary', 1], ['companion', 1], ['companion', 2], ['primary', 2],
  ]);
  assert.equal(counters.companionStress, 1, 'failed compensation is not hidden');
  assert.equal(counters.primary.markedStress, 2, 'later compensation still runs');
  assert.deepEqual(character.state.featureActionUses, []);
});

test('Creature Comfort compensates both owners when committing use state fails', () => {
  const { manager, leveling, character, counters } = createHarness();
  character.state.profiles.push({ id: 'companion', kind: 'companion', baseValues: {} as never,
    playState: { markedHitPoints: 0, markedStress: 2, hope: 0, goldHandfuls: 0 },
    progression: { selectedOptionIds: [], resolvedRequestIds: [], contributionIds: [] } });
  leveling.sources = [subsystemAction([
    { kind: 'adjust_primary_resource', resource: 'stress', operation: 'subtract', amount: 1 },
    { kind: 'adjust_profile_counter', stateField: 'markedStress', operation: 'subtract', amount: 1 },
  ])];
  character.replaceError = new Error('use persistence failed');
  assert.throws(() => manager.activateFeatureAction(subsystemActivation()), /use persistence failed/);
  assert.deepEqual([counters.primary.markedStress, counters.companionStress], [2, 2]);
  assert.deepEqual(character.state.featureActionUses, []);
});

test('owned supported actions expose source text and read selected identity from activation state with targets from ledger provenance', () => {
  const { manager, enhancements } = createHarness();
  const initial = manager.getFeatureActionsReadModel(PRIMARY);

  assert.deepEqual(initial.actions.map((action) => action.actionId), [
    'earth-state',
    'focused-state',
    'manual-recharge-state',
    'mode-state',
    'next-long-rest-state',
    'next-rest-state',
    'scene-state',
    'transcendence',
  ]);
  manager.activateFeatureAction(subclassActivation('transcendence', [
    { optionId: 'severe-threshold' },
    { optionId: 'character-trait', target: STRENGTH },
  ]));

  const active = manager.getFeatureActionsReadModel(PRIMARY).actions.find((action) => (
    action.actionId === 'transcendence'
  ));
  assert.deepEqual(active?.activeSelections, [
    { optionId: 'severe-threshold' },
    { optionId: 'character-trait', target: STRENGTH },
  ]);
  assert.equal(active?.options[0]?.sourceText, 'Gain Severe threshold.');
  assert.equal(enhancements.state.contributions.length, 2);
});

test('owner read models enumerate typed eligible targets from the canonical scalar catalog', () => {
  const { manager } = createHarness();
  const action = manager.getFeatureActionsReadModel(PRIMARY).actions.find((entry) => (
    entry.actionId === 'transcendence'
  ));

  assert.deepEqual(
    action?.options.find((option) => option.id === 'character-trait')?.eligibleTargets,
    [
      { target: CharacterScalarDefinition.TRAIT_AGILITY.key, label: 'Agility' },
      { target: CharacterScalarDefinition.TRAIT_STRENGTH.key, label: 'Strength' },
      { target: CharacterScalarDefinition.TRAIT_FINESSE.key, label: 'Finesse' },
      { target: CharacterScalarDefinition.TRAIT_INSTINCT.key, label: 'Instinct' },
      { target: CharacterScalarDefinition.TRAIT_PRESENCE.key, label: 'Presence' },
      { target: CharacterScalarDefinition.TRAIT_KNOWLEDGE.key, label: 'Knowledge' },
    ],
  );
  assert.deepEqual(
    action?.options.find((option) => option.id === 'severe-threshold')?.eligibleTargets,
    [],
  );
});

test('activation validates selections, resolves one pre-activation snapshot, batches fixed contributions, and stores only positive use accounting', () => {
  const { manager, character, derived, enhancements } = createHarness();
  const input = subclassActivation('transcendence', [
    { optionId: 'severe-threshold' },
    { optionId: 'character-trait', target: STRENGTH },
  ]);

  manager.activateFeatureAction(input);

  assert.equal(derived.reads, 1);
  assert.equal(enhancements.reconciles.length, 1);
  assert.equal(enhancements.translations.every(({ records }) => (
    (records as Array<{ effects: Array<{ amount: { kind: string } }> }>).every((record) => (
      record.effects.every((effect) => effect.amount.kind === 'fixed')
    ))
  )), true);
  assert.equal(enhancements.reconciles[0].contributions.every((entry) => (
    entry.sourceKind === 'runtime-feature-action'
      && entry.profileId === PRIMARY
      && Boolean(entry.optionId)
      && entry.featureId === 'elemental-mastery'
  )), true);
  assert.deepEqual(character.state.featureActionUses, [{
    sourceKind: 'subclass',
    sourceId: 'elemental-origin',
    actionId: 'transcendence',
    profileId: PRIMARY,
    spentUses: 1,
  }]);
  assert.deepEqual(character.state.featureActionActivations, [{
    sourceKind: 'subclass',
    sourceId: 'elemental-origin',
    actionId: 'transcendence',
    profileId: PRIMARY,
    selectedOptionIds: ['severe-threshold', 'character-trait'],
  }]);

  const persistedKeys = Object.keys(character.state.featureActionUses[0]).sort();
  assert.deepEqual(persistedKeys, ['actionId', 'profileId', 'sourceId', 'sourceKind', 'spentUses']);
  assert.deepEqual(
    Object.keys(character.state.featureActionActivations[0]).sort(),
    ['actionId', 'profileId', 'selectedOptionIds', 'sourceId', 'sourceKind'],
  );
});

test('display-only options persist active identity without creating mechanical contributions or use records', () => {
  const { manager, character, enhancements } = createHarness();

  manager.activateFeatureAction(subclassActivation('mode-state', [{ optionId: 'air' }]));

  assert.deepEqual(character.state.featureActionActivations[0]?.selectedOptionIds, ['air']);
  assert.deepEqual(character.state.featureActionUses, []);
  assert.equal(enhancements.reconciles.length, 0);
  assert.deepEqual(enhancements.state.contributions, []);
  assert.deepEqual(
    manager.getFeatureActionsReadModel(PRIMARY).actions.find((action) => action.actionId === 'mode-state')?.activeSelections,
    [{ optionId: 'air' }],
  );
});

test('lookup amounts materialize once as fixed values and unlimited actions do not create use records', () => {
  const { manager, character, derived, enhancements } = createHarness();
  manager.activateFeatureAction(subclassActivation('earth-state', [{ optionId: 'threshold' }]));

  const translated = enhancements.translations[0].records as Array<{
    effects: Array<{ amount: unknown }>;
  }>;
  assert.deepEqual(translated[0].effects[0].amount, { kind: 'fixed', value: 3 });
  assert.equal(derived.reads, 1);
  assert.deepEqual(character.state.featureActionUses, []);
  assert.equal(character.state.featureActionActivations.length, 1);
});

test('invalid selections, targets, duplicate activation, exhausted use, and duplicate contribution ids fail before partial commits', () => {
  const { manager, character, enhancements } = createHarness();
  assert.throws(() => manager.activateFeatureAction(subclassActivation('transcendence', [])), /exactly 2/i);
  assert.throws(() => manager.activateFeatureAction(subclassActivation('transcendence', [
    { optionId: 'severe-threshold' }, { optionId: 'severe-threshold' },
  ])), /duplicate/i);
  assert.throws(() => manager.activateFeatureAction(subclassActivation('transcendence', [
    { optionId: 'severe-threshold' }, { optionId: 'character-trait' },
  ])), /target/i);
  assert.throws(() => manager.activateFeatureAction(subclassActivation('transcendence', [
    { optionId: 'severe-threshold' }, { optionId: 'character-trait', target: EVASION },
  ])), /eligible|category/i);
  assert.equal(character.writes, 0);
  assert.equal(enhancements.reconciles.length, 0);

  manager.activateFeatureAction(subclassActivation('transcendence', [
    { optionId: 'severe-threshold' }, { optionId: 'character-trait', target: STRENGTH },
  ]));
  assert.throws(() => manager.activateFeatureAction(subclassActivation('transcendence', [
    { optionId: 'severe-threshold' }, { optionId: 'character-trait', target: STRENGTH },
  ])), /active|remaining use/i);

  const duplicateHarness = createHarness();
  duplicateHarness.enhancements.duplicateTranslationIds = true;
  assert.throws(() => duplicateHarness.manager.activateFeatureAction(
    subclassActivation('earth-state', [{ optionId: 'threshold' }]),
  ), /unique/i);
  assert.equal(duplicateHarness.enhancements.reconciles.length, 0);
  assert.deepEqual(duplicateHarness.character.state.featureActionUses, []);
  assert.deepEqual(duplicateHarness.character.state.featureActionActivations, []);

  const failedHarness = createHarness();
  failedHarness.enhancements.reconcileError = new Error('Contribution write failed.');
  assert.throws(() => failedHarness.manager.activateFeatureAction(
    subclassActivation('earth-state', [{ optionId: 'threshold' }]),
  ), /write failed/i);
  assert.deepEqual(failedHarness.character.state.featureActionActivations, []);
  assert.deepEqual(failedHarness.character.state.featureActionUses, []);
});

test('unsupported dice activation fails before spending a use or writing any contribution', () => {
  const { manager, character, enhancements } = createHarness();
  assert.throws(() => manager.activateFeatureAction(
    subclassActivation('dice-state', [{ optionId: 'dice' }]),
  ), /dice|unsupported/i);
  assert.deepEqual(character.state.featureActionUses, []);
  assert.deepEqual(character.state.featureActionActivations, []);
  assert.equal(enhancements.translations.length, 0);
  assert.equal(enhancements.reconciles.length, 0);
});

test('manual ending removes the exact action source and never restores a spent use', () => {
  const { manager, character, enhancements } = createHarness();
  const input = subclassActivation('transcendence', [
    { optionId: 'severe-threshold' }, { optionId: 'character-trait', target: STRENGTH },
  ]);
  manager.endFeatureAction(input);
  assert.equal(enhancements.removals.length, 0);
  manager.activateFeatureAction(input);
  enhancements.state.contributions.push({
    id: 'unrelated',
    sourceKind: 'equipment',
    sourceId: 'armor',
    profileId: PRIMARY,
    target: EVASION,
    operation: 'add',
    amount: { kind: 'fixed', value: 1 },
    duration: 'conditional',
  });

  manager.endFeatureAction(input);

  assert.deepEqual(enhancements.state.contributions.map((entry) => entry.id), ['unrelated']);
  assert.equal(character.state.featureActionUses[0].spentUses, 1);
  assert.deepEqual(character.state.featureActionActivations, []);
});

test('ownership loss removes obsolete uses and action contributions while preserving unrelated ledger entries', () => {
  const { manager, eventBus, character, cards, enhancements } = createHarness();
  manager.activateFeatureAction(subclassActivation('transcendence', [
    { optionId: 'severe-threshold' }, { optionId: 'character-trait', target: STRENGTH },
  ]));
  enhancements.state.contributions.push({
    id: 'unrelated',
    sourceKind: 'manual',
    sourceId: 'manual:test',
    profileId: PRIMARY,
    target: EVASION,
    operation: 'add',
    amount: { kind: 'fixed', value: 1 },
    duration: 'until_removed',
  });
  cards.active = [];

  eventBus.publishCharacterChanged({ document: { runtime: character.state } } as never);

  assert.deepEqual(character.state.featureActionUses, []);
  assert.deepEqual(character.state.featureActionActivations, []);
  assert.deepEqual(enhancements.state.contributions.map((entry) => entry.id), ['unrelated']);
});

test('subclass actions reject stale card ownership after the selected subclass changes', () => {
  const { manager, eventBus, character, enhancements } = createHarness();
  character.classState.primary.subclassId = 'primal-origin';

  eventBus.publishCharacterChanged({ document: { runtime: character.state } } as never);

  assert.deepEqual(manager.getFeatureActionsReadModel(PRIMARY).actions.map((entry) => entry.actionId), [
    'focused-state',
  ]);
  assert.throws(() => manager.activateFeatureAction(subclassActivation(
    'transcendence',
    [{ optionId: 'severe-threshold' }, { optionId: 'character-trait', target: STRENGTH }],
  )), /owned|available/i);
  assert.deepEqual(character.state.featureActionActivations, []);
  assert.deepEqual(character.state.featureActionUses, []);
  assert.equal(enhancements.reconciles.length, 0);
});

test('active summary identifies each runtime action option and its canonical source provenance', () => {
  const { manager } = createHarness();
  manager.activateFeatureAction(subclassActivation('transcendence', [
    { optionId: 'severe-threshold' },
    { optionId: 'character-trait', target: STRENGTH },
  ]));

  const rows = manager.getActiveEffectsSummaryReadModel().rows;

  assert.deepEqual(rows.map((row) => ({
    name: row.name,
    target: row.target,
    operation: row.operation,
    amount: row.amount,
    duration: row.duration,
    source: row.source,
    clearingBehavior: row.clearingBehavior,
  })), [{
    name: 'Activate Transcendence — Gain a trait bonus.',
    target: STRENGTH,
    operation: 'add',
    amount: { kind: 'fixed', value: 1 },
    duration: 'until_short_rest',
    source: 'Subclass: Elemental Origin',
    clearingBehavior: 'End through feature action',
  }, {
    name: 'Activate Transcendence — Gain Severe threshold.',
    target: SEVERE,
    operation: 'add',
    amount: { kind: 'fixed', value: 4 },
    duration: 'until_short_rest',
    source: 'Subclass: Elemental Origin',
    clearingBehavior: 'End through feature action',
  }]);
});

test('activation rejects a class feature after its class is no longer selected without partial owner writes', () => {
  const { manager, character, enhancements } = createHarness();
  character.classState.primary = {
    slot: 'primary',
    source: 'base',
    classId: 'guardian',
    subclassId: 'stalwart',
  };

  assert.throws(() => manager.activateFeatureAction({
    sourceKind: 'class',
    sourceId: 'sorcerer',
    actionId: 'focused-state',
    profileId: PRIMARY,
    selections: [{ optionId: 'evasion' }],
  }), /owned|available/i);
  assert.deepEqual(character.state.featureActionUses, []);
  assert.deepEqual(character.state.featureActionActivations, []);
  assert.equal(enhancements.reconciles.length, 0);
});

test('rest completion applies the declared recharge boundary character-wide', () => {
  const { manager, eventBus, character } = createHarness();
  manager.activateFeatureAction(subclassActivation('transcendence', [
    { optionId: 'severe-threshold' }, { optionId: 'character-trait', target: STRENGTH },
  ]));

  eventBus.publishRestCompleted({ profileId: 'companion', kind: 'long' });
  assert.deepEqual(character.state.featureActionUses, []);
  assert.deepEqual(character.state.featureActionActivations, []);
  eventBus.publishRestCompleted({ profileId: PRIMARY, kind: 'short' });
  assert.deepEqual(character.state.featureActionUses, []);
});

test('rest expiration and recharge follow independent typed lifecycle matrices', () => {
  const cases = [
    { actionId: 'mode-state', restKind: 'short' as const, active: true, spentUses: 0 },
    { actionId: 'mode-state', restKind: 'long' as const, active: true, spentUses: 0 },
    { actionId: 'scene-state', restKind: 'short' as const, active: false, spentUses: 1 },
    { actionId: 'scene-state', restKind: 'long' as const, active: false, spentUses: 0 },
    { actionId: 'next-rest-state', restKind: 'short' as const, active: false, spentUses: 0 },
    { actionId: 'next-rest-state', restKind: 'long' as const, active: false, spentUses: 0 },
    { actionId: 'next-long-rest-state', restKind: 'short' as const, active: true, spentUses: 0 },
    { actionId: 'next-long-rest-state', restKind: 'long' as const, active: false, spentUses: 0 },
    { actionId: 'manual-recharge-state', restKind: 'short' as const, active: true, spentUses: 0 },
    { actionId: 'manual-recharge-state', restKind: 'long' as const, active: true, spentUses: 0 },
  ];

  for (const requirement of cases) {
    const { manager, eventBus } = createHarness();
    manager.activateFeatureAction(subclassActivation(requirement.actionId, [{ optionId: 'air' }]));

    eventBus.publishRestCompleted({ profileId: PRIMARY, kind: requirement.restKind });

    const action = manager.getFeatureActionsReadModel(PRIMARY).actions.find((entry) => (
      entry.actionId === requirement.actionId
    ));
    assert.equal(Boolean(action?.activeSelections.length), requirement.active, JSON.stringify(requirement));
    assert.equal(action?.spentUses ?? null, requirement.spentUses, JSON.stringify(requirement));
  }
});

test('completed rests remove stale expiring markers so recharged actions can activate again', () => {
  const cases = [
    { actionId: 'scene-state', restKind: 'long' as const },
    { actionId: 'next-rest-state', restKind: 'short' as const },
    { actionId: 'next-rest-state', restKind: 'long' as const },
  ];

  for (const requirement of cases) {
    const { manager, eventBus } = createHarness();
    const input = subclassActivation(requirement.actionId, [{ optionId: 'air' }]);
    manager.activateFeatureAction(input);
    eventBus.publishRestCompleted({ profileId: PRIMARY, kind: requirement.restKind });

    assert.doesNotThrow(() => manager.activateFeatureAction(input), JSON.stringify(requirement));
    const action = manager.getFeatureActionsReadModel(PRIMARY).actions.find((entry) => (
      entry.actionId === requirement.actionId
    ));
    assert.equal(action?.spentUses, 1);
    assert.deepEqual(action?.activeSelections, [{ optionId: 'air' }]);
  }
});

test('repeated completed-rest notifications are no-ops after the exact lifecycle changes are applied', () => {
  const { manager, eventBus, character } = createHarness();
  manager.activateFeatureAction(subclassActivation('next-rest-state', [{ optionId: 'air' }]));

  eventBus.publishRestCompleted({ profileId: PRIMARY, kind: 'short' });
  const writesAfterFirstRest = character.writes;
  eventBus.publishRestCompleted({ profileId: PRIMARY, kind: 'short' });

  assert.equal(character.writes, writesAfterFirstRest);
  assert.deepEqual(character.state.featureActionActivations, []);
  assert.deepEqual(character.state.featureActionUses, []);
});

test('runtime-action expiration maps to canonical enhancement durations without copying lifecycle into state', () => {
  const cases = [
    { expiration: 'manual' as const, duration: 'until_removed' },
    { expiration: 'scene' as const, duration: 'until_short_rest' },
    { expiration: 'next_rest' as const, duration: 'until_short_rest' },
    { expiration: 'next_long_rest' as const, duration: 'until_long_rest' },
  ];

  for (const requirement of cases) {
    const { manager, pack, enhancements, character } = createHarness();
    const actionId = `${requirement.expiration}-mechanical`;
    pack.subclassActions = [{
      ...fixedAction(),
      id: actionId,
      usageLimit: undefined,
      recharge: undefined,
      effectExpiration: { kind: requirement.expiration },
    }];

    manager.activateFeatureAction(subclassActivation(actionId, [{ optionId: 'evasion' }]));

    const records = enhancements.translations[0]?.records as Array<{ duration: { kind: string } }>;
    assert.equal(records[0]?.duration.kind, requirement.duration);
    assert.deepEqual(
      Object.keys(character.state.featureActionActivations[0]).sort(),
      ['actionId', 'profileId', 'selectedOptionIds', 'sourceId', 'sourceKind'],
    );
  }
});


function contextualAction(): FeatureActionDefinition {
  return {
    id: 'contextual-aura', activationLabel: 'Activate aura', sourceText: 'Manual activation conditions.',
    effectExpiration: { kind: 'next_long_rest' }, selectionCount: 1,
    options: [{ id: 'presence', label: 'Presence', sourceText: 'Use the chosen Spellcast trait.', outcomes: [],
      enhancements: [{ id: 'aura-presence', effects: [{ type: 'modifier',
        target: CharacterScalarDefinition.TRAIT_PRESENCE.key, operation: 'set', amount: { kind: 'spellcast_trait' } }] }],
    }],
  };
}

function domainSource(action = contextualAction()): DomainCardActionSource {
  return { sourceKind: 'domain-card', sourceId: 'test-domain-card', action };
}

function domainActivation(optionId: string): FeatureActionActivationInput {
  return { sourceKind: 'domain-card', sourceId: 'test-domain-card', actionId: 'contextual-aura',
    profileId: PRIMARY, selections: [{ optionId }] };
}

test('C8E domain capability is explicit and contextual action needs primary profile and eligible traits', () => {
  const dormant = createHarness();
  Object.assign(dormant.cards, { getActiveDomainActionSources: () => [domainSource()] });
  assert.equal(dormant.manager.getFeatureActionsReadModel(PRIMARY).actions.some((a) => a.sourceKind === 'domain-card'), false);
  const noTraits = createHarness({ domainSources: () => [domainSource()] });
  assert.equal(noTraits.manager.getFeatureActionsReadModel(PRIMARY).actions.some((a) => a.sourceKind === 'domain-card'), false);
  const active = createHarness({ domainSources: () => [domainSource()], traits: () => ['instinct', 'knowledge'] });
  const action = active.manager.getFeatureActionsReadModel(PRIMARY).actions.find((a) => a.sourceKind === 'domain-card')!;
  assert.deepEqual(action.options.map((o) => o.id), [
    'spellcast_trait:["presence","instinct"]', 'spellcast_trait:["presence","knowledge"]',
  ]);
  active.character.state.profiles.push({ ...structuredClone(active.character.state.profiles[0]), id: 'companion' });
  assert.equal(active.manager.getFeatureActionsReadModel('companion').actions.some((a) => a.sourceKind === 'domain-card'), false);
});

test('C8E contextual activation snapshots chosen zero/negative trait, preserves choice and removes lost ownership', () => {
  for (const value of [0, -2, 3]) {
    let sources = [domainSource()];
    let traits: CharacterTraitId[] = ['instinct', 'knowledge'];
    const h = createHarness({ domainSources: () => sources, traits: () => traits });
    h.derived.values.set(CharacterScalarDefinition.TRAIT_INSTINCT.key, value);
    const id = 'spellcast_trait:["presence","instinct"]';
    h.manager.activateFeatureAction(domainActivation(id));
    assert.deepEqual(h.character.state.featureActionActivations[0].selectedOptionIds, [id]);
    assert.deepEqual(h.enhancements.state.contributions[0].amount, { kind: 'fixed', value });
    h.derived.values.set(CharacterScalarDefinition.TRAIT_INSTINCT.key, 99);
    h.manager.getFeatureActionsReadModel(PRIMARY);
    assert.deepEqual(h.enhancements.state.contributions[0].amount, { kind: 'fixed', value });
    if (value === 0) sources = [];
    else traits = ['knowledge'];
    h.manager.getFeatureActionsReadModel(PRIMARY);
    assert.deepEqual(h.character.state.featureActionActivations, []);
    assert.deepEqual(h.enhancements.state.contributions, []);
  }
});

test('C8E contextual missing/nonfinite snapshot rejects before activation writes', () => {
  for (const value of [undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
    const h = createHarness({ domainSources: () => [domainSource()], traits: () => ['instinct'] });
    if (value === undefined) h.derived.values.delete(CharacterScalarDefinition.TRAIT_INSTINCT.key);
    else h.derived.values.set(CharacterScalarDefinition.TRAIT_INSTINCT.key, value);
    assert.ok(h.manager.getFeatureActionsReadModel(PRIMARY).actions.some((action) => action.sourceKind === 'domain-card'));
    const before = structuredClone({ state: h.character.state, contributions: h.enhancements.state });
    assert.throws(() => h.manager.activateFeatureAction(domainActivation('spellcast_trait:["presence","instinct"]')));
    assert.deepEqual({ state: h.character.state, contributions: h.enhancements.state }, before);
  }
});


test('C8E contextual injection rejects invalid or duplicate traits and malformed whole actions', () => {
  for (const traits of [['instinct', 'instinct'], ['not-a-trait']]) {
    const h = createHarness({ domainSources: () => [domainSource()], traits: () => traits as CharacterTraitId[] });
    assert.throws(() => h.manager.getFeatureActionsReadModel(PRIMARY), /trait/u);
    assert.equal(h.character.writes, 0);
  }
  const action = contextualAction();
  action.options[0].enhancements[0].effects[0].operation = 'add';
  const h = createHarness({ domainSources: () => [domainSource(action)], traits: () => ['instinct'] });
  assert.throws(() => h.manager.getFeatureActionsReadModel(PRIMARY), /set/u);
  assert.equal(h.character.writes, 0);
  const duplicate = createHarness({ domainSources: () => [domainSource(), domainSource()], traits: () => ['instinct'] });
  assert.throws(() => duplicate.manager.getFeatureActionsReadModel(PRIMARY), /Ambiguous/u);
});

test('C8E existing Hope actions remain selected-class owned for primary and attached profiles', () => {
  const h = createHarness();
  h.character.state.profiles.push({ ...structuredClone(h.character.state.profiles[0]), id: 'attached' });
  for (const profile of [PRIMARY, 'attached']) {
    assert.ok(h.manager.getFeatureActionsReadModel(profile).actions.some((a) => a.sourceKind === 'class'));
  }
  h.character.classState.primary.classId = 'unselected';
  assert.equal(h.manager.getFeatureActionsReadModel(PRIMARY).actions.some((a) => a.sourceKind === 'class'), false);
  Object.assign(h.character.classState.secondary, { enabled: true, classId: 'sorcerer' });
  assert.ok(h.manager.getFeatureActionsReadModel(PRIMARY).actions.some((a) => a.sourceKind === 'class'));
});

function advancingAction(): FeatureActionDefinition {
  return { ...displayOnlyAction(), id: 'manual-die', activationLabel: 'Activate Unstoppable',
    usageLimit: { count: 1 }, recharge: { kind: 'long_rest' }, effectExpiration: { kind: 'scene' },
    advancingDie: { target: 'combat.damage', dieSizesByLevel: [{ level: 1, dieSize: 4 }, { level: 5, dieSize: 6 }] } };
}
function dieInput() { return subclassActivation('manual-die', [{ optionId: displayOnlyAction().options[0]!.id }]); }

test('advancing action die starts at one, advances one source and ends beyond its level maximum without refund', () => {
  const { manager, pack, character, enhancements } = createHarness();
  pack.subclassActions = [advancingAction()];
  const read = () => manager.getFeatureActionsReadModel().actions.find(row => row.actionId === 'manual-die')!;
  assert.equal(read().activeDie, undefined);
  assert.throws(() => manager.advanceFeatureActionDie(dieInput()), /active/iu);
  manager.activateFeatureAction(dieInput());
  assert.deepEqual(read().activeDie, { face: 1, maximum: 4 });
  assert.equal(character.state.featureActionActivations[0]?.dieFace, 1);
  assert.equal(enhancements.state.contributions[0]?.target, 'combat.damage');
  assert.deepEqual(enhancements.state.contributions[0]?.amount, { kind: 'fixed', value: 1 });
  for (let face = 2; face <= 4; face++) {
    manager.advanceFeatureActionDie(dieInput());
    assert.deepEqual(read().activeDie, { face, maximum: 4 });
    assert.equal(enhancements.state.contributions.length, 1);
    assert.deepEqual(enhancements.state.contributions[0]?.amount, { kind: 'fixed', value: face });
  }
  manager.advanceFeatureActionDie(dieInput());
  assert.equal(read().activeDie, undefined);
  assert.equal(read().spentUses, 1);
  assert.equal(enhancements.state.contributions.length, 0);
  assert.throws(() => manager.activateFeatureAction(dieInput()), /use/iu);
});

test('advancing die uses total level, migrates old active rows, preserves absent rules, and compensates failure', () => {
  const { manager, pack, character, enhancements, eventBus } = createHarness();
  pack.subclassActions = [advancingAction()];
  character.level = 5;
  manager.activateFeatureAction(dieInput());
  for (let n = 0; n < 4; n++) manager.advanceFeatureActionDie(dieInput());
  assert.equal(character.state.featureActionActivations[0]?.dieFace, 5);
  const before = structuredClone(character.state);
  enhancements.reconcileError = new Error('Cannot persist die bonus');
  assert.throws(() => manager.advanceFeatureActionDie(dieInput()), /Cannot persist/);
  assert.deepEqual(character.state, before);
  assert.deepEqual(enhancements.state.contributions[0]?.amount, { kind: 'fixed', value: 5 });
  enhancements.reconcileError = null;
  pack.loaded = false;
  eventBus.publishPackChanged({} as never);
  assert.deepEqual(character.state, before);
  pack.loaded = true;
  character.level = 4;
  eventBus.publishCharacterChanged({} as never);
  assert.equal(character.state.featureActionActivations.length, 0);
  assert.equal(enhancements.state.contributions.length, 0);
  eventBus.publishRestCompleted({ profileId: PRIMARY, kind: 'long' });
  manager.activateFeatureAction(dieInput());
  delete character.state.featureActionActivations[0]!.dieFace;
  enhancements.state.contributions = [];
  assert.deepEqual(manager.getFeatureActionsReadModel().actions.find(row => row.actionId === 'manual-die')?.activeDie, { face: 1, maximum: 4 });
  assert.equal(character.state.featureActionActivations[0]?.dieFace, 1);
  assert.equal(enhancements.state.contributions.length, 1);
  eventBus.publishRestCompleted({ profileId: PRIMARY, kind: 'short' });
  assert.equal(character.state.featureActionActivations.length, 0);
  assert.equal(enhancements.state.contributions.length, 0);
  assert.equal(character.state.featureActionUses[0]?.spentUses, 1);
});

test('advancing action d6 overflow and source updates stay isolated to the exact active profile', () => {
  const { manager, pack, character, enhancements } = createHarness();
  pack.subclassActions = [advancingAction()]; character.level = 5;
  character.state.profiles.push({ ...structuredClone(character.state.profiles[0]!), id: 'other' });
  const primary = dieInput(), other = { ...primary, profileId: 'other' };
  manager.activateFeatureAction(primary); manager.activateFeatureAction(other);
  const originalOther = structuredClone(enhancements.state.contributions.find(row => row.profileId === 'other'));
  for (let n = 0; n < 5; n++) manager.advanceFeatureActionDie(primary);
  assert.deepEqual(manager.getFeatureActionsReadModel().actions.find(row => row.actionId === 'manual-die')?.activeDie, { face: 6, maximum: 6 });
  assert.deepEqual(enhancements.state.contributions.find(row => row.profileId === 'other'), originalOther);
  manager.advanceFeatureActionDie(primary);
  assert.equal(character.state.featureActionActivations.length, 1);
  assert.equal(character.state.featureActionActivations[0]?.profileId, 'other');
  assert.equal(enhancements.state.contributions.length, 1);
  manager.endFeatureAction(other);
  assert.equal(enhancements.state.contributions.length, 0);
  pack.subclassActions.push(lookupAction());
  assert.throws(() => manager.advanceFeatureActionDie(subclassActivation('earth-state', [])), /not available/iu);
});

test('failed short or long rest keeps advancing die, spent use and exact bonus, then retry clears atomically', () => {
  for (const kind of ['short', 'long'] as const) {
    const { manager, pack, character, enhancements, eventBus } = createHarness();
    pack.subclassActions = [advancingAction()]; manager.activateFeatureAction(dieInput()); manager.advanceFeatureActionDie(dieInput());
    const previous = structuredClone(character.state), sources = structuredClone(enhancements.state);
    enhancements.state.contributions = enhancements.state.contributions.filter(row => row.duration !== 'until_short_rest');
    const replace = character.replacePlayState.bind(character); let fault = true;
    character.replacePlayState = state => {
      if (fault && !state.featureActionActivations.length) { fault = false; throw new Error('Rest save failed'); }
      return replace(state);
    };
    assert.throws(() => eventBus.publishRestCompleted({ profileId: PRIMARY, kind }), /Rest save failed/);
    assert.deepEqual(character.state, previous);
    assert.deepEqual(enhancements.state, sources);
    eventBus.publishRestCompleted({ profileId: PRIMARY, kind });
    assert.equal(character.state.featureActionActivations.length, 0);
    assert.equal(enhancements.state.contributions.length, 0);
    assert.equal(character.state.featureActionUses.length, kind === 'long' ? 0 : 1);
  }
});

test('active advancing die repairs old expiry and missing bonus exactly once without changing unrelated sources', () => {
  const { manager, pack, character, enhancements } = createHarness();
  pack.subclassActions = [advancingAction()]; manager.activateFeatureAction(dieInput()); manager.advanceFeatureActionDie(dieInput());
  enhancements.state.contributions[0]!.duration = 'until_short_rest';
  enhancements.state.contributions.push({ ...structuredClone(enhancements.state.contributions[0]!), id: 'unrelated', sourceId: 'unrelated', sourceKind: 'manual' });
  const unrelated = structuredClone(enhancements.state.contributions[1]);
  manager.getFeatureActionsReadModel();
  assert.equal(enhancements.state.contributions.find(row => row.sourceKind === 'runtime-feature-action')?.duration, 'until_removed');
  assert.deepEqual(enhancements.state.contributions.find(row => row.id === 'unrelated'), unrelated);
  const calls = enhancements.reconciles.length, writes = character.writes;
  manager.getFeatureActionsReadModel(); manager.getFeatureActionsReadModel();
  assert.equal(enhancements.reconciles.length, calls); assert.equal(character.writes, writes);
  enhancements.state.contributions = enhancements.state.contributions.filter(row => row.id === 'unrelated');
  manager.getFeatureActionsReadModel();
  assert.equal(enhancements.state.contributions.length, 2);
  assert.equal(manager.getActiveEffectsSummaryReadModel().rows.find(row => row.type === 'source_owned')?.duration, 'until_short_rest');
});

test('rest cleanup batches exact die sources and preserves unlimited actions when ledger cleanup fails', () => {
  const { manager, pack, character, enhancements, eventBus } = createHarness();
  pack.subclassActions = [advancingAction(), displayOnlyAction()];
  character.state.profiles.push({ ...structuredClone(character.state.profiles[0]!), id: 'other' });
  manager.activateFeatureAction(dieInput()); manager.activateFeatureAction({ ...dieInput(), profileId: 'other' });
  manager.activateFeatureAction(subclassActivation('mode-state', [{ optionId: 'air' }]));
  enhancements.state.contributions.push({ ...structuredClone(enhancements.state.contributions[0]!), id: 'unrelated', sourceKind: 'manual', sourceId: 'unrelated', duration: 'permanent' });
  const previous = structuredClone(character.state), sources = structuredClone(enhancements.state);
  const remove = enhancements.removeRequestsAndContributionsBySource.bind(enhancements); let fault = true;
  enhancements.removeRequestsAndContributionsBySource = (kind, ids) => {
    if (fault) { fault = false; throw new Error('Ledger save failed'); }
    return remove(kind, ids);
  };
  assert.throws(() => eventBus.publishRestCompleted({ profileId: PRIMARY, kind: 'long' }), /Ledger save failed/);
  assert.deepEqual(character.state, previous); assert.deepEqual(enhancements.state, sources);
  const writes = character.writes;
  eventBus.publishRestCompleted({ profileId: PRIMARY, kind: 'long' });
  assert.equal(character.writes, writes + 1);
  assert.equal(character.state.featureActionActivations[0]?.actionId, 'mode-state');
  assert.equal(character.state.featureActionActivations.length, 1);
  assert.equal(character.state.featureActionUses.length, 0);
  assert.deepEqual(enhancements.state.contributions, sources.contributions.filter(row => row.id === 'unrelated'));
  assert.equal((enhancements.removals.at(-1)?.sourceIds as readonly string[]).length, 2);
});

test('action compensation preserves the original error even when a mutating owner also throws during restore', () => {
  const { manager, pack, character, enhancements, eventBus } = createHarness();
  pack.subclassActions = [advancingAction()]; manager.activateFeatureAction(dieInput());
  const previous = structuredClone(character.state), sources = structuredClone(enhancements.state);
  character.replacePlayState = state => {
    character.state = structuredClone(state);
    throw new Error(state.featureActionActivations.length ? 'Rollback write error' : 'Original rest error');
  };
  assert.throws(() => eventBus.publishRestCompleted({ profileId: PRIMARY, kind: 'short' }), /Original rest error/);
  assert.deepEqual(character.state, previous); assert.deepEqual(enhancements.state, sources);
});
