import test from 'node:test';
import assert from 'node:assert/strict';
import { createPackStateForAccessTests } from '../../support/testSupport.ts';

import { createAppEventBus } from '../../../src/app/events/createAppEventBus.ts';
import { LevelingManager } from '../../../src/app/managers/LevelingManager.ts';
import { createSubsystemTrainingSourceId } from '../../../src/app/featureActionIdentity.ts';
import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import type {
  ClassPackReadModel,
  ScalarStepBatchDefinition,
  ScalarStepBatchResolutionInput,
  ScalarStepSourceKind,
  CharacterAdvancementState,
  CharacterFeatureBuildChoice,
  CharacterClassState,
  ClassFeatureModulePackReadModel,
  CharacterState,
  DerivedDataRequest,
  DerivedDataRequestSubmission,
  EnhancementContributionRequest,
  EnhancementEntry,
  ICharacterStorageManager,
  IEnhancementManager,
  ILevelingManager,
  LevelingSelectionChangedEvent,
  LevelingTierDefinition,
} from '../../../src/app/types.ts';

const STRESS_OPTION = { id: 'stress-slots', kind: 'stress-slot', text: 'Gain Stress slots.' };
const TRAIT_OPTION = { id: 'trait-bonuses', kind: 'trait-bonus', text: 'Improve a trait.' };
const EXPERIENCE_OPTION = { id: 'experience-bonus', kind: 'experience-bonus', text: 'Improve Experiences.' };
const MULTICLASS_OPTION = { id: 'multiclass', kind: 'multiclass', text: 'Multiclass.' };
const trainingSourceId = (optionId: string, boxId: string) => createSubsystemTrainingSourceId({
  profileId: 'companion-section', moduleId: 'companion-section', optionId, boxId,
});
const SUBCLASS_OPTION = { id: 'subclass-upgrade', kind: 'subclass-upgrade', text: 'Upgrade subclass.' };
const TIER_TWO: LevelingTierDefinition = {
  tier: 2,
  levelRange: [2, 4],
  choiceCaption: 'Choose advancements.',
  chooseCount: 6,
  allowPreviousTierOptions: false,
  options: [STRESS_OPTION, TRAIT_OPTION, EXPERIENCE_OPTION],
};
const TIER_THREE: LevelingTierDefinition = {
  tier: 3,
  levelRange: [5, 7],
  choiceCaption: 'Choose advancements.',
  chooseCount: 6,
  allowPreviousTierOptions: true,
  options: [MULTICLASS_OPTION, SUBCLASS_OPTION],
};
const TIER_FOUR: LevelingTierDefinition = {
  tier: 4,
  levelRange: [8, 10],
  choiceCaption: 'Choose advancements.',
  chooseCount: 6,
  allowPreviousTierOptions: true,
  options: [SUBCLASS_OPTION],
};
const TIERS = [TIER_TWO, TIER_THREE, TIER_FOUR];
const COMPANION_PACK = { externalRulesSections: [{
  id: 'companion-section',
  sourceLink: { sourceKind: 'subclassFoundation', sourceId: 'beastbound' },
  createsRuntimeProfile: { profileKind: 'companion' },
  experiences: { startingCount: 2, startingModifier: 2 },
  levelUpOptions: [],
}] };

function emptyAdvancement(level = 1): CharacterAdvancementState {
  return {
    level,
    tierStates: {},
    companionTraining: { selections: [] },
    history: [],
    multiclass: { availableSlots: 0, claimedSlots: 0, claims: [] },
  };
}

class FakeCharacterManager {
  loaded = true;
  isCharacterLoaded() { return this.loaded; }
  advancement = emptyAdvancement();
  name = 'Test Hero';
  subclassId: string | undefined;
  classId: string | undefined;
  secondary: CharacterClassState['secondary'] = { slot: 'secondary', source: 'multiclass', enabled: false };
  cardIds: string[] = [];
  runtimeProfiles: Array<Record<string, unknown>> = [{
    id: 'primary',
    kind: 'character',
    baseValues: {},
    playState: {},
    progression: {},
  }];
  replaceCount = 0;

  getAdvancementState(): CharacterAdvancementState { return structuredClone(this.advancement); }
  featureChoices: CharacterFeatureBuildChoice[] = [];
  getFeatureBuildChoices() { return structuredClone(this.featureChoices); }
  replaceAdvancementState(value: CharacterAdvancementState): CharacterState {
    if (JSON.stringify(value) !== JSON.stringify(this.advancement)) this.replaceCount += 1;
    this.advancement = structuredClone(value);
    return this.getSnapshot();
  }
  getSnapshot(): CharacterState {
    return {
      document: {
        metadata: { name: this.name },
        advancement: structuredClone(this.advancement),
      },
    } as CharacterState;
  }
  getClassState() {
    return {
      primary: { slot: 'primary', source: 'base', classId: this.classId, subclassId: this.subclassId },
      secondary: structuredClone(this.secondary),
    };
  }
  getCardState() {
    return { owned: [...this.cardIds], loadout: [], vault: [], startingCardIds: [], ownedCardRecords: [] };
  }
  getPlayState() { return { profiles: structuredClone(this.runtimeProfiles) }; }
}

class FakeEnhancementManager {
  requests: DerivedDataRequest[] = [];
  scalarBatches: ScalarStepBatchDefinition[] = [];
  scalarScopes: readonly ScalarStepSourceKind[] = [];
  scalarResolutions: ScalarStepBatchResolutionInput[] = [];
  reconcileScalarStepRequestBatches(batches: readonly ScalarStepBatchDefinition[], scopes: readonly ScalarStepSourceKind[]) {
    this.scalarBatches = structuredClone([...batches]);
    this.scalarScopes = [...scopes];
    return this.getSnapshot();
  }
  resolveScalarStepRequestBatches(inputs: readonly ScalarStepBatchResolutionInput[]) {
    this.scalarResolutions = structuredClone([...inputs]);
    for (const input of inputs) for (const selection of input.selections) {
      const request = this.requests.find((row) => row.id === selection.requestId);
      if (request) { request.status = 'resolved'; request.resolution = { kind: 'scalar_step', choiceId: selection.choiceId }; }
    }
    return this.getSnapshot();
  }
  contributions: EnhancementEntry[] = [];
  requestSubmissions: DerivedDataRequestSubmission[] = [];
  contributionSubmissions: EnhancementContributionRequest[] = [];
  contributionTranslations: Array<{
    records: unknown;
    source: {
      sourceKind: string;
      sourceId: string;
      profileId: string;
      appliedAtLevel?: number;
      boxId?: string;
      optionId?: string;
      optionKind?: string;
    };
  }> = [];
  removals: Array<{ sourceKind: string; sourceIds: string[] }> = [];

  getSnapshot() { return { requests: structuredClone(this.requests), contributions: structuredClone(this.contributions) }; }
  getPendingRequests() { return structuredClone(this.requests.filter((entry) => entry.status === 'pending')); }
  getPendingMulticlassRequests() {
    return this.getPendingRequests().filter((entry) => entry.requestKind === 'multiclass');
  }
  hasPendingMulticlassRequest() { return this.getPendingMulticlassRequests().length > 0; }
  getContribution(id: string) { return structuredClone(this.contributions.find((entry) => entry.id === id) ?? null); }
  getActiveMulticlassContributions() {
    return structuredClone(this.contributions.filter((entry) => 'kind' in entry && entry.kind === 'multiclass-slot'));
  }
  hasActiveMulticlassContribution() { return this.getActiveMulticlassContributions().length > 0; }
  getContributionsBySource(sourceKind: string, sourceId: string) {
    return structuredClone(this.contributions.filter((entry) => entry.sourceKind === sourceKind && entry.sourceId === sourceId));
  }
  reconcileSourceRequests(input: DerivedDataRequestSubmission) {
    this.requestSubmissions.push(structuredClone(input));
    this.requests = [
      ...this.requests.filter((entry) => entry.sourceKind !== input.sourceKind || entry.sourceId !== input.sourceId),
      ...structuredClone(input.requests),
    ];
    return this.getSnapshot();
  }
  reconcileSourceContributions(input: EnhancementContributionRequest) {
    this.contributionSubmissions.push(structuredClone(input));
    this.contributions = [
      ...this.contributions.filter((entry) => entry.sourceKind !== input.sourceKind || entry.sourceId !== input.sourceId),
      ...structuredClone(input.contributions),
    ];
    return this.getSnapshot();
  }
  removeRequestsAndContributionsBySource(sourceKind: string, sourceIds: string | readonly string[]) {
    const ids = typeof sourceIds === 'string' ? [sourceIds] : [...sourceIds];
    this.removals.push({ sourceKind, sourceIds: ids });
    const selected = new Set(ids);
    this.requests = this.requests.filter((entry) => entry.sourceKind !== sourceKind || !selected.has(entry.sourceId));
    this.contributions = this.contributions.filter((entry) => entry.sourceKind !== sourceKind || !selected.has(entry.sourceId));
    return this.getSnapshot();
  }
  createContributionsFromEnhancementRecords(records: unknown, source: {
    sourceKind: string; sourceId: string; profileId: string; appliedAtLevel?: number; boxId?: string; optionId?: string; optionKind?: string;
  }) {
    this.contributionTranslations.push(structuredClone({ records, source }));
    if (!Array.isArray(records)) return [];
    return records.flatMap((record, recordIndex) => {
      if (!record || typeof record !== 'object') {
        return [];
      }
      const recordId = typeof (record as { id?: unknown }).id === 'string'
        ? (record as { id: string }).id
        : `${source.sourceKind}:${source.sourceId}:record:${recordIndex + 1}`;
      const effects = Array.isArray((record as { effects?: unknown }).effects)
        ? (record as { effects: Array<Record<string, unknown>> }).effects
        : [{
          target: CharacterScalarDefinition.RESOURCE_MAX_STRESS.key,
          operation: 'add',
          amount: { kind: 'fixed', value: 1 },
        }];
      return effects.map((effect, effectIndex) => ({
        id: effects.length === 1 ? recordId : `${recordId}:effect:${effectIndex + 1}`,
        sourceKind: source.sourceKind,
        sourceId: source.sourceId,
        profileId: source.profileId,
        appliedAtLevel: source.appliedAtLevel,
        target: effect.target,
        operation: effect.operation,
        amount: effect.amount,
        duration: 'permanent' as const,
        boxId: source.boxId,
        optionId: source.optionId,
        optionKind: source.optionKind,
      }));
    });
  }
  createRequestsFromEnhancementRequestTemplates(templates: unknown, source: {
    sourceKind: string; sourceId: string; profileId: string; appliedAtLevel?: number; boxId?: string; optionId?: string;
  }) {
    if (!Array.isArray(templates)) return [];
    return templates.map((_, index) => ({
      id: `${source.sourceKind}:${source.sourceId}:request:${index + 1}`,
      sourceKind: source.sourceKind,
      sourceId: source.sourceId,
      profileId: source.profileId,
      appliedAtLevel: source.appliedAtLevel,
      requestKind: 'experience-bonus',
      status: 'pending',
      targetDomain: 'experiences',
      resolution: null,
      boxId: source.boxId,
      optionId: source.optionId,
    }));
  }
  createRequestFromDefinition(input: Omit<DerivedDataRequest, 'status' | 'resolution' | 'createdAt'>) {
    return {
      ...structuredClone(input),
      status: 'pending',
      resolution: null,
      createdAt: new Date().toISOString(),
    };
  }
}

function createHarness(pack: Record<string, unknown> | null = null, loaded = true, packLoaded = true) {
  const character = new FakeCharacterManager();
  character.loaded = loaded;
  const enhancements = new FakeEnhancementManager();
  const eventBus = createAppEventBus();
  const selections: LevelingSelectionChangedEvent[] = [];
  eventBus.on('leveling:selection-changed', (event) => selections.push(structuredClone(event)));
  const packManager = {
    isPackLoaded: () => packLoaded,
    getClassPackReadModel: () => ({ classes: Array.isArray(pack?.classes) ? structuredClone(pack.classes) : [] }) as ClassPackReadModel,
    getClassFeatureModulePackReadModel: (): ClassFeatureModulePackReadModel => ({
      modules: Array.isArray(pack?.externalRulesSections)
        ? pack.externalRulesSections.flatMap((value): ClassFeatureModulePackReadModel['modules'] => {
          if (!value || typeof value !== 'object') return [];
          const section = value as Record<string, unknown>;
          const sourceLink = section.sourceLink as { sourceId?: string } | undefined;
          if (sourceLink?.sourceId !== character.subclassId || !Array.isArray(section.levelUpOptions)) return [];
          const allowance = section.trainingAllowance as {
            startingLevel: number;
            picksPerLevel: number;
            bonuses: Array<{ sourceKind: 'subclassCard'; sourceId: string; count: number }>;
          } | undefined;
          return [{
            id: String(section.id), kind: 'subsystemSheet', name: String(section.name ?? section.id), text: '',
            sourceOwnership: 'primary',
            sourceLink: {
              sourceKind: 'subclassFoundation', sourceId: sourceLink.sourceId,
              referenceText: 'take the sheet', externalSectionId: String(section.id),
            },
            profile: { profileKind: 'companion', defaultLabel: 'Companion', baseValues: {} }, runtimeMode: null,
            sections: [], setupFields: [], setupGuidance: null,
            experiences: (section.experiences ?? null) as never, attack: null, stress: null,
            levelUpOptions: (section.levelUpOptions as Array<Record<string, unknown>>).map((option) => ({
              id: String(option.id), name: String(option.name ?? option.id), text: String(option.text ?? ''),
              maxSelections: Number(option.maxSelections ?? 1), enhancements: (option.enhancements ?? []) as never[],
              enhancementRequestTemplates: (option.enhancementRequestTemplates ?? []) as never[],
              choice: (option.choice ?? null) as never, runtimeActions: (option.runtimeActions ?? []) as never[],
            })),
            trainingAllowance: allowance ? {
              ...allowance,
              bonuses: allowance.bonuses.filter((bonus) => character.cardIds.includes(bonus.sourceId)),
            } : { startingLevel: 2, picksPerLevel: 1, bonuses: [] },
            valueCatalogs: [], counterPolicies: [],
          }];
        })
        : [],
    }),
  };
  const manager: ILevelingManager = new LevelingManager({
    eventBus,
    characterManager: character as unknown as ICharacterStorageManager,
    enhancementManager: enhancements as unknown as IEnhancementManager,
    packManager,
    resolveLevelingTiers: () => TIERS,
  });
  return { manager, character, enhancements, selections, eventBus, packManager };
}

test('all public members are available through ILevelingManager', () => {
  const { manager } = createHarness();
  assert.deepEqual(
    ['getSnapshot', 'getLevelingViewModel', 'getProfileTrainingSummary', 'setLevel',
      'setCompanionTrainingBoxSelected', 'setOptionBoxSelected', 'isOptionBoxDisabled',
      'getSelectedSubsystemRuntimeActionSources']
      .map((name) => typeof manager[name as keyof ILevelingManager]),
    Array(8).fill('function'),
  );
});

test('snapshot and leveling read model are defensive, complete, and side-effect free', () => {
  const { manager, character, enhancements } = createHarness();
  manager.setLevel(2, TIERS);
  const beforeWrites = character.replaceCount;
  const snapshot = manager.getSnapshot();
  snapshot.level = 10;
  const model = manager.getLevelingViewModel(TIERS);
  assert.equal(manager.getSnapshot().level, 2);
  assert.equal(model.characterName, 'Test Hero');
  assert.deepEqual({ budget: model.totalBudget, selected: model.totalSelected, remaining: model.totalRemaining }, {
    budget: 2, selected: 0, remaining: 2,
  });
  assert.equal(model.tierSelections['2']?.unlocked, true);
  assert.equal(model.tierSelections['3']?.unlocked, false);
  assert.equal(character.replaceCount, beforeWrites);
  assert.equal(enhancements.requestSubmissions.length > 0, true);
});

test('completion follows only remaining advancement budget while destination requests stay with their owners', () => {
  const { manager, enhancements } = createHarness();
  assert.deepEqual(manager.missingRequirementIds, []);
  manager.setLevel(2, TIERS);
  assert.deepEqual(manager.missingRequirementIds, ['leveling.advancement-budget']);

  manager.setOptionBoxSelected(TIERS, TIER_TWO, STRESS_OPTION, 'tier-2:stress-slots:1', true);
  manager.setOptionBoxSelected(TIERS, TIER_TWO, STRESS_OPTION, 'tier-2:stress-slots:2', true);
  assert.deepEqual(manager.missingRequirementIds, []);
  assert.equal(manager.hasMissingInformation, false);
  assert.equal(enhancements.requests.some((request) => request.status === 'pending'), true);

  enhancements.requests = [{
    id: 'request:tier-2:destination', sourceKind: 'advancement', sourceId: 'tier-2:destination',
    profileId: 'primary', requestKind: 'trait-bonus', status: 'pending', targetDomain: 'trait', resolution: null,
  }];
  assert.deepEqual(manager.missingRequirementIds, []);
  enhancements.requests = [];
  manager.setOptionBoxSelected(TIERS, TIER_TWO, STRESS_OPTION, 'tier-2:stress-slots:2', false);
  assert.deepEqual(manager.missingRequirementIds, ['leveling.advancement-budget']);
});

test('completion follows required companion-training picks without moving the rule', () => {
  const pack = {
    externalRulesSections: [{
      id: 'companion-section',
      sourceLink: { sourceKind: 'subclassFoundation', sourceId: 'beastbound' },
      createsRuntimeProfile: { profileKind: 'companion' },
      levelUpOptions: [{ id: 'clever', name: 'Clever', maxSelections: 2 }],
    }],
  };
  const { manager, character, enhancements } = createHarness(pack);
  character.subclassId = 'beastbound';
  character.runtimeProfiles.push({
    id: 'companion-section', kind: 'companion',
    baseValues: {}, playState: {}, progression: {},
  });
  manager.setLevel(2, TIERS);
  manager.setOptionBoxSelected(TIERS, TIER_TWO, STRESS_OPTION, 'tier-2:stress-slots:1', true);
  manager.setOptionBoxSelected(TIERS, TIER_TWO, STRESS_OPTION, 'tier-2:stress-slots:2', true);
  enhancements.requests = [];
  assert.deepEqual(manager.missingRequirementIds, ['leveling.companion-training']);
  manager.setCompanionTrainingBoxSelected('clever', 'companion-training:clever:1', true);
  assert.deepEqual(manager.getSnapshot().companionTraining.selections, [{
    moduleId: 'companion-section',
    optionId: 'clever',
    boxId: 'companion-training:clever:1',
  }]);
  assert.deepEqual(Object.keys(manager.getSnapshot().companionTraining.selections[0]!).sort(), ['boxId', 'moduleId', 'optionId']);
  assert.deepEqual(manager.missingRequirementIds, []);
  manager.setCompanionTrainingBoxSelected('clever', 'companion-training:clever:1', false);
  assert.deepEqual(manager.missingRequirementIds, ['leveling.companion-training']);
});

test('setLevel clamps, unlocks tiers, reconciles fixed generated-key effects, and repeats as a no-op', () => {
  const { manager, character, enhancements } = createHarness();
  assert.equal(manager.setLevel(99, TIERS).level, 10);
  assert.equal(character.advancement.tierStates['4']?.unlocked, true);
  const fixed = enhancements.contributionSubmissions.flatMap((entry) => entry.contributions);
  assert.equal(fixed.some((entry) => 'target' in entry
    && entry.target === CharacterScalarDefinition.COMBAT_PROFICIENCY.key), true);
  assert.equal(fixed.some((entry) => 'target' in entry
    && entry.target === CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key), true);
  assert.equal(fixed.some((entry) => 'target' in entry
    && entry.target === CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD.key), true);
  const fixedTranslations = enhancements.contributionTranslations.filter((entry) => (
    entry.source.sourceKind === 'leveling' && entry.source.sourceId.startsWith('level:')
  ));
  assert.equal(fixedTranslations.length > 0, true);
  assert.equal(fixedTranslations.every((entry) => (
    Array.isArray(entry.records)
    && entry.records.every((record) => (
      record && typeof record === 'object'
      && (record as { profile?: { scope?: string } }).profile?.scope === 'primary'
    ))
  )), true);
  const writes = character.replaceCount;
  const submissions = enhancements.requestSubmissions.length + enhancements.contributionSubmissions.length;
  manager.setLevel(10, TIERS);
  assert.equal(character.replaceCount, writes);
  assert.equal(enhancements.requestSubmissions.length + enhancements.contributionSubmissions.length, submissions);
});

test('immediate advancement selection creates and removes a canonical source batch', () => {
  const { manager, enhancements, selections } = createHarness();
  manager.setLevel(2, TIERS);
  manager.setOptionBoxSelected(TIERS, TIER_TWO, STRESS_OPTION, 'tier-2:stress-slots:1', true);
  const submission = enhancements.contributionSubmissions.findLast((entry) => entry.sourceId === 'tier-2:stress-slots');
  assert.deepEqual(submission?.contributions.map((entry) => ({
    id: entry.id,
    profileId: entry.profileId,
    target: 'target' in entry ? entry.target : null,
    appliedAtLevel: entry.appliedAtLevel,
  })), [{
    id: 'advancement:tier-2:stress-slots:1',
    profileId: 'primary',
    target: CharacterScalarDefinition.RESOURCE_MAX_STRESS.key,
    appliedAtLevel: 2,
  }]);
  assert.equal(
    (enhancements.contributionTranslations.findLast((entry) => (
      entry.source.sourceId === 'tier-2:stress-slots'
    ))?.records as Array<{ profile?: { scope?: string } }> | undefined)?.[0]?.profile?.scope,
    'primary',
  );
  assert.equal(selections.at(-1)?.selectedBoxes.length, 1);
  manager.setOptionBoxSelected(TIERS, TIER_TWO, STRESS_OPTION, 'tier-2:stress-slots:1', false);
  assert.deepEqual(enhancements.contributionSubmissions.at(-1), {
    sourceKind: 'advancement',
    sourceId: 'tier-2:stress-slots',
    contributions: [],
  });
});

test('workflow options create typed requests without guessed Experience scalar keys and preserve createdAt', () => {
  const { manager, enhancements } = createHarness();
  manager.setLevel(2, TIERS);
  manager.setOptionBoxSelected(TIERS, TIER_TWO, EXPERIENCE_OPTION, 'tier-2:experience-bonus:1', true);
  const first = enhancements.requests.find((entry) => entry.sourceId === 'tier-2:experience-bonus');
  assert.deepEqual({
    requestKind: first?.requestKind,
    targetDomain: first?.targetDomain,
    profileId: first?.profileId,
    chooseCount: first?.chooseCount,
    bonusAmount: first?.bonusAmount,
    target: first?.target,
  }, {
    requestKind: 'experience-bonus',
    targetDomain: 'experiences',
    profileId: 'primary',
    chooseCount: 2,
    bonusAmount: 1,
    target: undefined,
  });
  const createdAt = first?.createdAt;
  manager.setOptionBoxSelected(TIERS, TIER_TWO, EXPERIENCE_OPTION, 'tier-2:experience-bonus:1', false);
  manager.setOptionBoxSelected(TIERS, TIER_TWO, EXPERIENCE_OPTION, 'tier-2:experience-bonus:1', true);
  assert.notEqual(enhancements.requests[0]?.createdAt, undefined);
  assert.notEqual(createdAt, undefined);
});

test('invalid, locked, over-budget, and repeated option operations are no-ops', () => {
  const { manager, character, enhancements } = createHarness();
  const original = manager.getSnapshot();
  assert.deepEqual(manager.setOptionBoxSelected(TIERS, TIER_TWO, STRESS_OPTION, 'bad', true), original);
  assert.deepEqual(manager.setOptionBoxSelected(TIERS, TIER_THREE, MULTICLASS_OPTION, 'tier-3:multiclass:1', true), original);
  manager.setLevel(2, TIERS);
  manager.setOptionBoxSelected(TIERS, TIER_TWO, STRESS_OPTION, 'tier-2:stress-slots:1', true);
  manager.setOptionBoxSelected(TIERS, TIER_TWO, STRESS_OPTION, 'tier-2:stress-slots:2', true);
  const writes = character.replaceCount;
  const batches = enhancements.contributionSubmissions.length;
  manager.setOptionBoxSelected(TIERS, TIER_TWO, STRESS_OPTION, 'tier-2:stress-slots:3', true);
  manager.setOptionBoxSelected(TIERS, TIER_TWO, STRESS_OPTION, 'tier-2:stress-slots:2', true);
  assert.equal(character.replaceCount, writes);
  assert.equal(enhancements.contributionSubmissions.length, batches);
});

test('level rollback prunes later selections and their request/contribution sources', () => {
  const { manager, enhancements } = createHarness();
  manager.setLevel(2, TIERS);
  manager.setOptionBoxSelected(TIERS, TIER_TWO, STRESS_OPTION, 'tier-2:stress-slots:1', true);
  manager.setLevel(3, TIERS);
  manager.setOptionBoxSelected(TIERS, TIER_TWO, TRAIT_OPTION, 'tier-2:trait-bonuses:1', true);
  manager.setLevel(2, TIERS);
  assert.deepEqual(manager.getSnapshot().tierStates['2']?.optionStates['trait-bonuses']?.selectedBoxIds, []);
  assert.equal(enhancements.removals.some((entry) => entry.sourceIds.includes('request:tier-2:trait-bonuses:1')), true);
  assert.equal(manager.getSnapshot().history.every((entry) => (entry.appliedAtLevel ?? 0) <= 2), true);
});

test('multiclass and subclass opportunities are mutually exclusive but selected multiclass remains removable', () => {
  const { manager, enhancements } = createHarness();
  manager.setLevel(5, TIERS);
  manager.setOptionBoxSelected(TIERS, TIER_THREE, MULTICLASS_OPTION, 'tier-3:multiclass:1', true);
  assert.equal(manager.isOptionBoxDisabled(TIERS, TIER_THREE, MULTICLASS_OPTION, 'tier-3:multiclass:1'), false);
  assert.equal(manager.isOptionBoxDisabled(TIERS, TIER_THREE, SUBCLASS_OPTION, 'tier-3:subclass-upgrade:1'), true);
  assert.equal(enhancements.requests.some((entry) => entry.requestKind === 'multiclass'), true);
  manager.setOptionBoxSelected(TIERS, TIER_THREE, MULTICLASS_OPTION, 'tier-3:multiclass:1', false);
  assert.equal(enhancements.removals.some((entry) => entry.sourceIds.includes('tier-3:multiclass')), true);
  assert.equal(manager.isOptionBoxDisabled(TIERS, TIER_THREE, SUBCLASS_OPTION, 'tier-3:subclass-upgrade:1'), false);
});

test('companion model is inactive without an exact active source', () => {
  const { manager } = createHarness({ externalRulesSections: [] });
  assert.deepEqual(manager.getProfileTrainingSummary('missing-profile'), {
    profileId: 'missing-profile',
    active: false,
    sectionId: null,
    sectionName: null,
    allowance: 0,
    selectedCount: 0,
    remainingPicks: 0,
    options: [],
  });
});

test('companion selections use exact profile ids, pack templates, allowance, and rollback', () => {
  const pack = {
    externalRulesSections: [{
      id: 'companion-section',
      name: 'Companion Training',
      sourceLink: { sourceKind: 'subclassFoundation', sourceId: 'beastbound' },
      createsRuntimeProfile: { profileKind: 'companion' },
      levelUpOptions: [{
        id: 'clever',
        name: 'Clever',
        text: 'Train.',
        maxSelections: 3,
        enhancements: [{ id: 'stress', profile: { scope: 'sourceProfile' } }],
        enhancementRequestTemplates: [{
          id: 'experience',
          enhancement: { profile: { scope: 'sourceProfile' } },
        }],
      }, {
        id: 'light',
        name: 'Light in the Dark',
        enhancements: [{
          id: 'light-in-the-dark-hope-slot',
          name: 'Light in the Dark',
          sourceText: 'Use this as an additional Hope slot your character can mark.',
          duration: { kind: 'persistent' },
          profile: { scope: 'primary' },
          effects: [{
            type: 'modifier',
            target: CharacterScalarDefinition.RESOURCE_MAX_HOPE.key,
            operation: 'add',
            amount: { kind: 'fixed', value: 1 },
          }],
        }],
      }],
    }],
    cards: [],
  };
  const { manager, character, enhancements } = createHarness(pack);
  character.subclassId = 'beastbound';
  character.runtimeProfiles.push({
    id: 'companion-section',
    kind: 'companion',
    baseValues: {},
    playState: {},
    progression: {},
  });
  manager.setLevel(3, []);
  const model = manager.getProfileTrainingSummary('companion-section');
  assert.deepEqual({ active: model.active, allowance: model.allowance, boxes: model.options[0]?.boxes.length }, {
    active: true, allowance: 2, boxes: 3,
  });
  assert.deepEqual(manager.getProfileTrainingSummary('other-profile'), {
    profileId: 'other-profile', active: false, sectionId: null, sectionName: null,
    allowance: 0, selectedCount: 0, remainingPicks: 0, options: [],
  });
  manager.setCompanionTrainingBoxSelected('clever', 'companion-training:clever:1', true);
  assert.equal(enhancements.contributionSubmissions.at(-1)?.contributions[0]?.profileId, 'companion-section');
  assert.equal(enhancements.requestSubmissions.at(-1)?.requests[0]?.profileId, 'companion-section');
  manager.setCompanionTrainingBoxSelected('light', 'companion-training:light:1', true);
  assert.equal(enhancements.contributionSubmissions.at(-1)?.contributions[0]?.profileId, 'primary');
  assert.deepEqual(enhancements.contributionTranslations.at(-1), {
    records: [{
      id: 'light-in-the-dark-hope-slot',
      name: 'Light in the Dark',
      sourceText: 'Use this as an additional Hope slot your character can mark.',
      duration: { kind: 'persistent' },
      effects: [{
        type: 'modifier',
        target: CharacterScalarDefinition.RESOURCE_MAX_HOPE.key,
        operation: 'add',
        amount: { kind: 'fixed', value: 1 },
      }],
    }],
    source: {
      sourceKind: 'companion-training',
      sourceId: trainingSourceId('light', 'companion-training:light:1'),
      profileId: 'primary',
      appliedAtLevel: 3,
      boxId: 'companion-training:light:1',
      optionId: 'light',
    },
  });
  manager.setCompanionTrainingBoxSelected('light', 'companion-training:light:1', false);
  assert.equal(enhancements.removals.at(-1)?.sourceIds.includes(
    trainingSourceId('light', 'companion-training:light:1'),
  ), true);
  manager.setCompanionTrainingBoxSelected('light', 'companion-training:light:1', true);
  manager.setLevel(1, []);
  assert.equal(manager.getProfileTrainingSummary('companion-section').selectedCount, 0);
  assert.equal(enhancements.removals.some((entry) => entry.sourceIds.includes(
    trainingSourceId('clever', 'companion-training:clever:1'),
  )), true);
});

test('companion selection rejects unknown options, boxes, excess allowance, and repeated writes', () => {
  const pack = {
    externalRulesSections: [{
      id: 'companion-section',
      sourceLink: { sourceKind: 'subclassFoundation', sourceId: 'beastbound' },
      createsRuntimeProfile: { profileKind: 'companion' },
      levelUpOptions: [{ id: 'clever', maxSelections: 2 }],
    }],
  };
  const { manager, character } = createHarness(pack);
  character.subclassId = 'beastbound';
  character.runtimeProfiles.push({
    id: 'companion-section', kind: 'companion',
    baseValues: {}, playState: {}, progression: {},
  });
  manager.setLevel(2, []);
  const before = character.replaceCount;
  manager.setCompanionTrainingBoxSelected('missing', 'companion-training:missing:1', true);
  manager.setCompanionTrainingBoxSelected('clever', 'bad', true);
  assert.equal(character.replaceCount, before);
  manager.setCompanionTrainingBoxSelected('clever', 'companion-training:clever:1', true);
  const after = character.replaceCount;
  manager.setCompanionTrainingBoxSelected('clever', 'companion-training:clever:2', true);
  manager.setCompanionTrainingBoxSelected('clever', 'companion-training:clever:1', true);
  assert.equal(character.replaceCount, after);
});

test('selected subsystem runtime actions expose only exact selected profile/module/option/box sources', () => {
  const action = {
    id: 'comfort', activationLabel: 'Use Comfort', sourceText: 'Comfort.',
    usageLimit: { count: 1 }, recharge: { kind: 'next_rest' as const },
    effectExpiration: { kind: 'manual' as const }, selectionCount: 1,
    options: [{ id: 'hope', label: 'Gain Hope', sourceText: 'Gain Hope.', enhancements: [], outcomes: [] }],
  };
  const pack = { externalRulesSections: [{
    id: 'companion-section', sourceLink: { sourceKind: 'subclassFoundation', sourceId: 'beastbound' },
    createsRuntimeProfile: { profileKind: 'companion' },
    levelUpOptions: [{ id: 'comfort', maxSelections: 1, runtimeActions: [action] },
      { id: 'unselected', maxSelections: 1, runtimeActions: [{ ...action, id: 'hidden' }] }],
  }] };
  const { manager, character } = createHarness(pack);
  character.subclassId = 'beastbound';
  character.runtimeProfiles.push({ id: 'companion-section', kind: 'companion', baseValues: {}, playState: {}, progression: {} });
  manager.setLevel(2, []);
  const boxId = 'companion-training:comfort:1';
  manager.setCompanionTrainingBoxSelected('comfort', boxId, true);

  const sources = manager.getSelectedSubsystemRuntimeActionSources();
  assert.deepEqual(sources, [{
    sourceKind: 'subsystem_training',
    sourceId: trainingSourceId('comfort', boxId),
    profileId: 'companion-section', moduleId: 'companion-section', optionId: 'comfort', boxId,
    action,
  }]);
  sources[0].action.activationLabel = 'mutated';
  assert.equal(manager.getSelectedSubsystemRuntimeActionSources()[0].action.activationLabel, 'Use Comfort');
  manager.setCompanionTrainingBoxSelected('comfort', boxId, false);
  assert.deepEqual(manager.getSelectedSubsystemRuntimeActionSources(), []);
});

test('Intelligent and Vicious create unresolved exact-profile requests without storing downstream choices', () => {
  const pack = { externalRulesSections: [{
    id: 'companion-section', sourceLink: { sourceKind: 'subclassFoundation', sourceId: 'beastbound' },
    createsRuntimeProfile: { profileKind: 'companion' },
    levelUpOptions: [{
      id: 'intelligent', maxSelections: 1,
      enhancementRequestTemplates: [{ id: 'experience', enhancement: { profile: { scope: 'sourceProfile' } } }],
    }, {
      id: 'vicious', maxSelections: 1,
      choice: { input: { kind: 'choice', label: 'Increase', required: true }, options: [{
        id: 'damage', label: 'Damage', resolution: { kind: 'scalar_step', target: CharacterScalarDefinition.COMBAT_DAMAGE_DIE_SIZE.key, catalogId: 'damage', direction: 1 },
      }] },
    }],
  }] };
  const { manager, character, enhancements } = createHarness(pack);
  character.subclassId = 'beastbound';
  character.runtimeProfiles.push({ id: 'companion-section', kind: 'companion', baseValues: {}, playState: {}, progression: {} });
  manager.setLevel(3, []);
  manager.setCompanionTrainingBoxSelected('intelligent', 'companion-training:intelligent:1', true);
  manager.setCompanionTrainingBoxSelected('vicious', 'companion-training:vicious:1', true);

  assert.deepEqual(enhancements.requests.filter((request) => request.sourceKind === 'companion-training').map((request) => ({
    profileId: request.profileId, requestKind: request.requestKind, targetDomain: request.targetDomain, resolution: request.resolution,
  })), [{
    profileId: 'companion-section', requestKind: 'experience-bonus', targetDomain: 'experiences', resolution: null,
  }, {
    profileId: 'companion-section', requestKind: 'scalar-step', targetDomain: 'scalars', resolution: null,
  }]);
  assert.deepEqual(manager.getSnapshot().companionTraining.selections.map((selection) => Object.keys(selection).sort()), [
    ['boxId', 'moduleId', 'optionId'], ['boxId', 'moduleId', 'optionId'],
  ]);
  assert.equal(manager.missingRequirementIds.includes('leveling.companion-training'), false);
  manager.setCompanionTrainingBoxSelected('vicious', 'companion-training:vicious:1', false);
  assert.equal(enhancements.requests.some((request) => request.requestKind === 'scalar-step'), false);
  assert.equal(manager.missingRequirementIds.includes('leveling.companion-training'), true);
});

test('repeated Intelligent and Vicious rows keep distinct full selection identities during rollback', () => {
  const pack = { externalRulesSections: [{
    id: 'companion-section', sourceLink: { sourceKind: 'subclassFoundation', sourceId: 'beastbound' },
    createsRuntimeProfile: { profileKind: 'companion' },
    levelUpOptions: [{
      id: 'intelligent', maxSelections: 2,
      enhancementRequestTemplates: [{ id: 'experience', enhancement: { profile: { scope: 'sourceProfile' } } }],
    }, {
      id: 'vicious', maxSelections: 2,
      choice: { input: { kind: 'choice', label: 'Increase', required: true }, options: [{
        id: 'damage', label: 'Damage', resolution: {
          kind: 'scalar_step', target: CharacterScalarDefinition.COMBAT_DAMAGE_DIE_SIZE.key,
          catalogId: 'damage', direction: 1,
        },
      }] },
    }],
  }] };
  const { manager, character, enhancements, eventBus } = createHarness(pack);
  character.subclassId = 'beastbound';
  character.runtimeProfiles.push({
    id: 'companion-section', kind: 'companion', baseValues: {}, playState: {}, progression: {},
  });
  manager.setLevel(5, []);

  const selections = [
    ['intelligent', 'companion-training:intelligent:1'],
    ['intelligent', 'companion-training:intelligent:2'],
    ['vicious', 'companion-training:vicious:1'],
    ['vicious', 'companion-training:vicious:2'],
  ] as const;
  selections.forEach(([optionId, boxId]) => {
    manager.setCompanionTrainingBoxSelected(optionId, boxId, true);
  });

  const sourceId = trainingSourceId;
  assert.deepEqual(
    enhancements.requests
      .filter((request) => request.sourceKind === 'companion-training')
      .map((request) => request.sourceId)
      .sort(),
    selections.map(([optionId, boxId]) => sourceId(optionId, boxId)).sort(),
  );

  const resolvedVicious = enhancements.requests.find((request) => (
    request.boxId === 'companion-training:vicious:1'
  ));
  assert.ok(resolvedVicious);
  resolvedVicious.status = 'resolved';
  resolvedVicious.resolution = { kind: 'scalar_step', choiceId: 'damage' };
  eventBus.publishCharacterChanged(character.getSnapshot());
  assert.deepEqual(
    enhancements.requests.find((request) => request.id === resolvedVicious.id)?.resolution,
    { kind: 'scalar_step', choiceId: 'damage' },
  );

  manager.setCompanionTrainingBoxSelected('intelligent', 'companion-training:intelligent:1', false);

  assert.deepEqual(
    manager.getSnapshot().companionTraining.selections.map((selection) => selection.boxId).sort(),
    selections.slice(1).map(([, boxId]) => boxId).sort(),
  );
  assert.deepEqual(
    enhancements.requests
      .filter((request) => request.sourceKind === 'companion-training')
      .map((request) => request.sourceId)
      .sort(),
    selections.slice(1).map(([optionId, boxId]) => sourceId(optionId, boxId)).sort(),
  );
});

test('companion request cleanup uses complete selection identity and removes resolved results only for that selection', () => {
  const pack = { externalRulesSections: [{
    id: 'companion-section', sourceLink: { sourceKind: 'subclassFoundation', sourceId: 'beastbound' },
    createsRuntimeProfile: { profileKind: 'companion' },
    levelUpOptions: [{
      id: 'intelligent', maxSelections: 1,
      enhancementRequestTemplates: [{ id: 'experience', enhancement: { profile: { scope: 'sourceProfile' } } }],
    }],
  }] };
  const { manager, character, enhancements } = createHarness(pack);
  character.subclassId = 'beastbound';
  character.runtimeProfiles.push({
    id: 'companion-section', kind: 'companion', baseValues: {}, playState: {}, progression: {},
  });
  manager.setLevel(2, []);

  const boxId = 'companion-training:intelligent:1';
  manager.setCompanionTrainingBoxSelected('intelligent', boxId, true);
  const request = enhancements.requests.find((entry) => entry.requestKind === 'experience-bonus');
  assert.ok(request);
  const expectedSelectionSource = trainingSourceId('intelligent', boxId);
  assert.equal(request.sourceId, expectedSelectionSource);

  const unrelatedSource = 'companion-training:selection:other-module:intelligent:companion-training%3Aintelligent%3A1:request:1';
  enhancements.requests = [];
  enhancements.contributions = [{
    id: `resolved:${request.id}`,
    sourceKind: 'companion-training',
    sourceId: request.id,
    profileId: 'companion-section',
    target: CharacterScalarDefinition.RESOURCE_MAX_STRESS.key,
    operation: 'add',
    amount: { kind: 'fixed', value: 1 },
    duration: 'permanent',
    requestId: request.id,
    boxId,
    optionId: 'intelligent',
  }, {
    id: 'unrelated-resolved',
    sourceKind: 'companion-training',
    sourceId: unrelatedSource,
    profileId: 'companion-section',
    target: CharacterScalarDefinition.RESOURCE_MAX_STRESS.key,
    operation: 'add',
    amount: { kind: 'fixed', value: 1 },
    duration: 'permanent',
    requestId: unrelatedSource,
    boxId,
    optionId: 'intelligent',
  }];

  manager.setCompanionTrainingBoxSelected('intelligent', boxId, false);

  assert.equal(enhancements.contributions.some((entry) => entry.sourceId === request.id), false);
  assert.equal(enhancements.contributions.some((entry) => entry.sourceId === unrelatedSource), true);
  assert.equal(enhancements.removals.at(-1)?.sourceIds.includes(request.id), true);
});

test('typed companion training allowances, deselection, and character cleanup stay source-scoped', () => {
  const pack = {
    externalRulesSections: [{
      id: 'companion-section',
      name: 'Training',
      sourceLink: { sourceKind: 'subclassFoundation', sourceId: 'beastbound' },
      createsRuntimeProfile: { profileKind: 'companion' },
      levelUpOptions: [{ id: 'clever', name: 'Clever' }],
      trainingAllowance: {
        startingLevel: 2,
        picksPerLevel: 1,
        bonuses: [
          { sourceKind: 'subclassCard', sourceId: 'expert', count: 1 },
          { sourceKind: 'subclassCard', sourceId: 'advanced', count: 2 },
        ],
      },
    }],
  };
  const { manager, character, enhancements, eventBus } = createHarness(pack);
  character.subclassId = 'beastbound';
  character.cardIds = ['expert', 'advanced', 'other'];
  character.runtimeProfiles.push({
    id: 'companion-section', kind: 'companion',
    baseValues: {}, playState: {}, progression: {},
  });
  manager.setLevel(2, []);
  assert.equal(manager.getProfileTrainingSummary('companion-section').allowance, 4);
  manager.setCompanionTrainingBoxSelected('clever', 'companion-training:clever:1', true);
  manager.setCompanionTrainingBoxSelected('clever', 'companion-training:clever:1', false);
  assert.equal(manager.getProfileTrainingSummary('companion-section').selectedCount, 0);

  manager.setCompanionTrainingBoxSelected('clever', 'companion-training:clever:1', true);
  character.subclassId = undefined;
  character.runtimeProfiles = character.runtimeProfiles.filter((profile) => profile.id === 'primary');
  eventBus.publishCharacterChanged(character.getSnapshot());
  assert.deepEqual(manager.getSnapshot().companionTraining.selections, []);
  assert.equal(enhancements.removals.length > 0, true);
});

test('derived request events synchronize subclass workflow resolution without duplicating selections', () => {
  const { manager, enhancements, eventBus, character } = createHarness();
  manager.setLevel(5, TIERS);
  manager.setOptionBoxSelected(
    TIERS,
    TIER_THREE,
    SUBCLASS_OPTION,
    'tier-3:subclass-upgrade:1',
    true,
  );
  const request = enhancements.requests.find((entry) => entry.requestKind === 'subclass-upgrade');
  assert.ok(request);
  request.status = 'resolved';
  request.resolution = { cardId: 'specialization' };
  eventBus.publishDerivedDataRequestsChanged(enhancements.getSnapshot());
  assert.deepEqual(character.advancement.tierStates['3']?.optionStates['subclass-upgrade'], {
    optionId: 'subclass-upgrade',
    selectedBoxIds: ['tier-3:subclass-upgrade:1'],
    selectedCount: 1,
    workflowState: 'resolved',
    resolution: { cardId: 'specialization' },
    contributionIds: [],
  });
  const writes = character.replaceCount;
  eventBus.publishDerivedDataRequestsChanged(enhancements.getSnapshot());
  assert.equal(character.replaceCount, writes);
});

test('fixed level Experience grants preserve resolved request identity until rollback and recreate only after re-advance', () => {
  const { manager, enhancements } = createHarness();
  manager.setLevel(2, TIERS);
  const grant = enhancements.requests.find((entry) => entry.requestKind === 'new-experience');
  assert.ok(grant);
  grant.status = 'resolved';
  grant.resolution = { experienceId: 'scout' };

  manager.setLevel(3, TIERS);
  assert.deepEqual(
    enhancements.requests.find((entry) => entry.id === grant.id),
    grant,
  );

  manager.setLevel(1, TIERS);
  assert.equal(enhancements.requests.some((entry) => entry.id === grant.id), false);
  manager.setLevel(2, TIERS);
  const recreated = enhancements.requests.find((entry) => entry.id === grant.id);
  assert.deepEqual(
    recreated && { ...recreated, createdAt: undefined },
    { ...grant, status: 'pending', resolution: null, createdAt: undefined },
  );
});

test('fixed tier Experience grants create independent exact-profile requests for every active eligible profile', () => {
  for (const level of [2, 5, 8]) {
    const { manager, character, enhancements } = createHarness(COMPANION_PACK);
    character.subclassId = 'beastbound';
    character.runtimeProfiles.push({
      id: 'companion-section', kind: 'companion', baseValues: {}, playState: {}, progression: {},
    });

    manager.setLevel(level, TIERS);
    const requests = enhancements.requests.filter((entry) => (
      entry.requestKind === 'new-experience' && entry.appliedAtLevel === level
    ));
    assert.deepEqual(requests.map((entry) => entry.profileId).sort(), ['companion-section', 'primary']);
    assert.equal(new Set(requests.map((entry) => entry.id)).size, 2);
    assert.equal(new Set(requests.map((entry) => entry.sourceId)).size, 2);
  }

  const pack = structuredClone(COMPANION_PACK);
  pack.externalRulesSections.push({
    ...structuredClone(COMPANION_PACK.externalRulesSections[0]), id: 'second-companion-section',
  });
  const { manager, character, enhancements } = createHarness(pack);
  character.subclassId = 'beastbound';
  character.runtimeProfiles.push(
    { id: 'companion-section', kind: 'companion', baseValues: {}, playState: {}, progression: {} },
    { id: 'second-companion-section', kind: 'companion', baseValues: {}, playState: {}, progression: {} },
  );
  manager.setLevel(2, TIERS);
  assert.deepEqual(enhancements.requests.filter((entry) => (
    entry.requestKind === 'new-experience' && entry.appliedAtLevel === 2
  )).map((entry) => entry.profileId).sort(), ['companion-section', 'primary', 'second-companion-section']);
});

test('fixed tier Experience requests exclude non-grant levels and remain independent through resolution, reload, and rollback', () => {
  const { manager, character, enhancements } = createHarness(COMPANION_PACK);
  character.subclassId = 'beastbound';
  character.runtimeProfiles.push({
    id: 'companion-section', kind: 'companion', baseValues: {}, playState: {}, progression: {},
  });
  manager.setLevel(8, TIERS);
  const grants = enhancements.requests.filter((entry) => entry.requestKind === 'new-experience');
  assert.deepEqual(Array.from(new Set(grants.map((entry) => entry.appliedAtLevel))).sort(), [2, 5, 8]);
  assert.equal(grants.length, 6);

  const primary = grants.find((entry) => entry.profileId === 'primary' && entry.appliedAtLevel === 2);
  const companion = grants.find((entry) => entry.profileId === 'companion-section' && entry.appliedAtLevel === 2);
  assert.ok(primary);
  assert.ok(companion);
  primary.status = 'resolved';
  primary.resolution = { experienceId: 'primary-grant' };
  manager.setLevel(9, TIERS);
  assert.equal(enhancements.requests.find((entry) => entry.id === primary.id)?.status, 'resolved');
  assert.equal(enhancements.requests.find((entry) => entry.id === companion.id)?.status, 'pending');
  assert.equal(enhancements.requests.filter((entry) => entry.requestKind === 'new-experience').length, 6);

  const reloaded = createHarness(COMPANION_PACK);
  reloaded.character.subclassId = 'beastbound';
  reloaded.character.advancement = structuredClone(character.advancement);
  reloaded.character.runtimeProfiles = structuredClone(character.runtimeProfiles);
  reloaded.enhancements.requests = structuredClone(enhancements.requests);
  assert.equal(reloaded.enhancements.requests.filter((entry) => entry.requestKind === 'new-experience').length, 6);
  reloaded.manager.setLevel(1, TIERS);
  assert.equal(reloaded.enhancements.requests.some((entry) => entry.requestKind === 'new-experience'), false);
});

test('resolved workflow contribution suppresses request recreation and deselection removes its exact source', () => {
  const { manager, enhancements } = createHarness();
  manager.setLevel(2, TIERS);
  enhancements.contributions.push({
    id: 'resolved:request:tier-2:trait-bonuses:1',
    sourceKind: 'advancement',
    sourceId: 'request:tier-2:trait-bonuses:1',
    profileId: 'primary',
    target: CharacterScalarDefinition.TRAIT_AGILITY.key,
    operation: 'add',
    amount: { kind: 'fixed', value: 1 },
    duration: 'permanent',
  });
  manager.setOptionBoxSelected(TIERS, TIER_TWO, TRAIT_OPTION, 'tier-2:trait-bonuses:1', true);
  assert.equal(enhancements.requests.some((entry) => entry.id === 'request:tier-2:trait-bonuses:1'), false);
  manager.setOptionBoxSelected(TIERS, TIER_TWO, TRAIT_OPTION, 'tier-2:trait-bonuses:1', false);
  assert.equal(enhancements.contributions.some((entry) => entry.sourceId === 'request:tier-2:trait-bonuses:1'), false);
});

test('persisted multiclass state and both conceptual tiers enforce opportunity conflicts', () => {
  const { manager, enhancements } = createHarness();
  manager.setLevel(8, TIERS);
  manager.setOptionBoxSelected(
    TIERS,
    TIER_FOUR,
    SUBCLASS_OPTION,
    'tier-4:subclass-upgrade:1',
    true,
  );
  manager.setOptionBoxSelected(
    TIERS,
    TIER_THREE,
    MULTICLASS_OPTION,
    'tier-3:multiclass:1',
    true,
  );
  assert.equal(
    manager.isOptionBoxDisabled(TIERS, TIER_THREE, SUBCLASS_OPTION, 'tier-3:subclass-upgrade:1'),
    true,
  );

  const second = createHarness();
  second.manager.setLevel(5, TIERS);
  second.enhancements.requests.push({
    id: 'external-multiclass',
    sourceKind: 'advancement',
    sourceId: 'tier-3:multiclass',
    profileId: 'primary',
    requestKind: 'multiclass',
    status: 'pending',
    targetDomain: 'class',
    resolution: null,
  });
  assert.equal(
    second.manager.isOptionBoxDisabled(TIERS, TIER_THREE, SUBCLASS_OPTION, 'tier-3:subclass-upgrade:1'),
    true,
  );
});

test('unknown advancement kinds remain stateful player intent but create no enhancement records', () => {
  const option = { id: 'text-only', kind: 'text-only', text: 'Remember this.' };
  const tier = { ...TIER_TWO, options: [option] };
  const { manager, enhancements, selections } = createHarness();
  manager.setLevel(2, [tier]);
  const before = enhancements.requestSubmissions.length + enhancements.contributionSubmissions.length;
  manager.setOptionBoxSelected([tier], tier, option, 'tier-2:text-only:1', true);
  assert.deepEqual(manager.getSnapshot().tierStates['2']?.optionStates['text-only']?.selectedBoxIds, ['tier-2:text-only:1']);
  assert.equal(enhancements.requestSubmissions.length + enhancements.contributionSubmissions.length, before);
  assert.equal(selections.at(-1)?.optionKind, 'text-only');
});


test('class-local metadata wires primary scalar-step requests into the existing scoped owner API', () => {
  const choice = { input: { kind: 'choice', label: 'Increase', required: true }, options: [{ id: 'advance', label: 'Advance',
    resolution: { kind: 'scalar_step', target: CharacterScalarDefinition.CLASS_COMBO_DIE_SIZE.key, catalogId: 'size', direction: 1 } }] };
  const options = [2, 3, 4].map((tier) => ({ id: `synthetic-tier-${tier}`, tier, name: 'Increase', text: `Source tier ${tier}`,
    maxSelections: 1, choice }));
  const { manager, character, enhancements } = createHarness({ classes: [{ id: 'synthetic', subclasses: [], advancementOptions: options,
    valueCatalogs: [{ id: 'size', values: [4, 6, 8, 10].map((value) => ({ value, label: `d${value}` })) }] }] });
  character.classId = 'synthetic';
  manager.setLevel(2, TIERS);
  const view = manager.getLevelingViewModel();
  const tier2 = view.tiers.find((row) => row.tier === 2)!;
  const row2 = tier2.options.find((row) => row.id === 'synthetic-tier-2')!;
  assert.equal(row2.text, 'Source tier 2');
  manager.setOptionBoxSelected(TIERS, TIER_TWO, row2, row2.bundles[0].boxes[0].id, true);
  const step = enhancements.requests.find((row) => row.requestKind === 'scalar-step')!;
  assert.equal(step.profileId, 'primary');
  assert.equal(step.sourceKind, 'leveling');
  assert.deepEqual(enhancements.scalarScopes, ['leveling']);
  assert.equal(enhancements.scalarBatches[0].requestIds.length, 1);
  manager.setLevel(5, TIERS);
  const tier3 = manager.getLevelingViewModel().tiers.find((row) => row.tier === 3)!;
  const row3 = tier3.options.find((row) => row.id === 'synthetic-tier-3')!;
  manager.setOptionBoxSelected(TIERS, TIER_THREE, row3, row3.bundles[0].boxes[0].id, true);
  assert.equal(enhancements.scalarBatches.length, 1);
  assert.deepEqual(enhancements.scalarBatches[0].requestIds, [step.id, `request:${row3.bundles[0].boxes[0].id}`]);
  manager.setOptionBoxSelected(TIERS, TIER_TWO, row2, row2.bundles[0].boxes[0].id, false);
  assert.equal(enhancements.scalarBatches[0].requestIds.length, 1);
  manager.setOptionBoxSelected(TIERS, TIER_THREE, row3, row3.bundles[0].boxes[0].id, false);
  assert.deepEqual(enhancements.scalarBatches, []);
  assert.deepEqual(enhancements.scalarScopes, ['leveling']);
  character.classId = 'ordinary';
  assert.equal(manager.getLevelingViewModel().tiers.flatMap((tier) => tier.options).some((row) => row.choice), false);
});


test('Martial Stances advancement exposes earned slots, rejects duplicates and prunes picks on level loss', () => {
  const stances = [
    { id: 'martial:quick', name: 'Quick', text: 'Quick rule.', tier: 1 },
    { id: 'martial:reliable', name: 'Reliable', text: 'Reliable rule.', tier: 1 },
    { id: 'martial:aggressive', name: 'Aggressive', text: 'Aggressive rule.', tier: 2 },
    { id: 'martial:anchored', name: 'Anchored', text: 'Anchored rule.', tier: 2 },
    { id: 'martial:scary', name: 'Scary', text: 'Scary rule.', tier: 3 },
  ];
  const { manager, character } = createHarness({
    classes: [{ id: 'brawler', subclasses: [{ id: 'artist', stanceCatalog: { moduleId: 'martial', stances }, features: [{ id: 'foundation', kind: 'foundation' }] }] }],
  });
  character.classId = 'brawler';
  character.subclassId = 'artist';
  assert.deepEqual(manager.getLevelingViewModel().stancePicks, []);
  manager.setLevel(5, TIERS);
  assert.deepEqual(manager.getLevelingViewModel().stancePicks?.map(pick => pick.level), [2, 3, 4, 5]);
  assert.deepEqual(manager.setStancePick(2, 'martial:quick').stanceSelections, undefined);
  assert.equal(manager.getLevelingViewModel().stancePicksAvailable, false);
  character.featureChoices = ['quick', 'reliable'].map((stance, index) => {
    const buildChoiceId = 'learn-stance-' + (index + 1);
    return {
      id: 'subclass:artist:foundation:' + buildChoiceId,
      sourceKind: 'subclass', sourceId: 'artist', featureId: 'foundation', buildChoiceId,
      value: 'martial:' + stance,
    };
  });
  assert.equal(manager.getLevelingViewModel().stancePicksAvailable, true);
  assert.deepEqual(manager.setStancePick(2, 'martial:quick').stanceSelections, undefined);
  assert.deepEqual(manager.setStancePick(2, 'martial:scary').stanceSelections, undefined);
  assert.deepEqual(manager.setStancePick(2, 'martial:aggressive').stanceSelections, [
    { moduleId: 'martial', level: 2, stanceId: 'martial:aggressive' },
  ]);
  assert.equal(manager.setStancePick(3, 'martial:aggressive').stanceSelections?.length, 1);
  assert.equal(manager.setStancePick(5, 'martial:scary').stanceSelections?.length, 2);
  const releasedFoundationPick = character.featureChoices.pop()!;
  assert.equal(manager.getLevelingViewModel().stancePicksAvailable, false);
  assert.equal(manager.getSnapshot().stanceSelections?.length, 2);
  manager.setLevel(2, TIERS);
  assert.deepEqual(manager.getSnapshot().stanceSelections, [{ moduleId: 'martial', level: 2, stanceId: 'martial:aggressive' }]);
  character.featureChoices.push(releasedFoundationPick);
  assert.deepEqual(manager.setStancePick(2, 'martial:anchored').stanceSelections, [
    { moduleId: 'martial', level: 2, stanceId: 'martial:anchored' },
  ]);
  const writes = character.replaceCount;
  manager.setStancePick(2, 'martial:anchored');
  assert.equal(character.replaceCount, writes);
  assert.deepEqual(manager.setStancePick(2, null).stanceSelections, []);
});


test('secondary Martial Stances begin after the established multiclass grant, and disappear if the subclass is lost', () => {
  const { manager, character, enhancements } = createHarness({
    classes: [{ id: 'brawler', subclasses: [{ id: 'artist',
      stanceCatalog: { moduleId: 'martial', stances: [{ id: 'martial:quick', name: 'Quick', tier: 1, text: 'Quick rule.' }] },
      features: [{ id: 'foundation', kind: 'foundation' }],
    }] }],
  });
  character.advancement.level = 7;
  character.secondary = { slot: 'secondary', source: 'multiclass', enabled: true, classId: 'brawler',
    subclassId: 'artist', contributionId: 'grant' };
  enhancements.contributions.push({
    id: 'grant', sourceId: 'tier-3:multiclass', appliedAtLevel: 5, kind: 'multiclass-slot',
  } as EnhancementEntry);
  assert.deepEqual(manager.getLevelingViewModel().stancePicks?.map(pick => pick.level), [6, 7]);
  assert.equal(manager.setStancePick(5, 'martial:quick').stanceSelections, undefined);
  character.secondary.enabled = false;
  assert.equal(manager.getLevelingViewModel().stancePicks, undefined);
  assert.equal(manager.setStancePick(6, 'martial:quick').stanceSelections, undefined);
});

test('Martial Stance runtime distinguishes an older catalog from confirmed ineligibility and exposes learned reference-only stances', () => {
  const stance = { id: 'martial:quick', name: 'Quick', tier: 1, text: 'Quick rule.' };
  const catalog: { moduleId: string; stances: typeof stance[]; flowStateCardId?: string } = { moduleId: 'martial', stances: [stance] };
  const { manager, character } = createHarness({
    classes: [{ id: 'brawler', subclasses: [{ id: 'artist',
      stanceCatalog: catalog, features: [{ id: 'foundation', kind: 'foundation' }],
    }] }],
  });
  character.classId = 'brawler';
  character.subclassId = 'artist';
  character.featureChoices = [{
    id: 'subclass:artist:foundation:learn-stance-1', sourceKind: 'subclass', sourceId: 'artist',
    featureId: 'foundation', buildChoiceId: 'learn-stance-1', value: stance.id,
  }];
  assert.equal(manager.getMartialStanceLearning(), undefined);
  catalog.flowStateCardId = 'mastery';
  assert.deepEqual(manager.getMartialStanceLearning(), {
    moduleId: 'martial', subclassId: 'artist', foundationFeatureId: 'foundation',
    flowStateCardId: 'mastery', known: [stance],
  });
  character.subclassId = undefined;
  assert.equal(manager.getMartialStanceLearning(), null);
});

test('subclass and multiclass opportunities preserve both tier boundaries and restore availability on rollback', () => {
  const early = createHarness().manager;
  early.setLevel(5, TIERS);
  early.setOptionBoxSelected(TIERS, TIER_THREE, SUBCLASS_OPTION, 'tier-3:subclass-upgrade:1', true);
  assert.equal(early.isOptionBoxDisabled(TIERS, TIER_THREE, MULTICLASS_OPTION, 'tier-3:multiclass:1'), true);
  early.setOptionBoxSelected(TIERS, TIER_THREE, SUBCLASS_OPTION, 'tier-3:subclass-upgrade:1', false);
  assert.equal(early.isOptionBoxDisabled(TIERS, TIER_THREE, MULTICLASS_OPTION, 'tier-3:multiclass:1'), false);

  const late = createHarness().manager;
  late.setLevel(8, TIERS);
  assert.equal(late.isOptionBoxDisabled(TIERS, TIER_THREE, MULTICLASS_OPTION, 'tier-3:multiclass:1'), false);
  late.setOptionBoxSelected(TIERS, TIER_THREE, SUBCLASS_OPTION, 'tier-3:subclass-upgrade:1', true);
  late.setOptionBoxSelected(TIERS, TIER_FOUR, SUBCLASS_OPTION, 'tier-4:subclass-upgrade:1', true);
  assert.equal(late.isOptionBoxDisabled(TIERS, TIER_THREE, MULTICLASS_OPTION, 'tier-3:multiclass:1'), true);
  late.setOptionBoxSelected(TIERS, TIER_THREE, SUBCLASS_OPTION, 'tier-3:subclass-upgrade:1', false);
  assert.equal(late.isOptionBoxDisabled(TIERS, TIER_THREE, MULTICLASS_OPTION, 'tier-3:multiclass:1'), false);
  late.setOptionBoxSelected(TIERS, TIER_THREE, MULTICLASS_OPTION, 'tier-3:multiclass:1', true);
  assert.equal(late.isOptionBoxDisabled(TIERS, TIER_THREE, SUBCLASS_OPTION, 'tier-3:subclass-upgrade:1'), true);
  assert.equal(late.isOptionBoxDisabled(TIERS, TIER_THREE, MULTICLASS_OPTION, 'tier-3:multiclass:1'), false);
  late.setOptionBoxSelected(TIERS, TIER_THREE, MULTICLASS_OPTION, 'tier-3:multiclass:1', false);
  assert.equal(late.isOptionBoxDisabled(TIERS, TIER_THREE, SUBCLASS_OPTION, 'tier-3:subclass-upgrade:1'), false);
});


test('level one supplies exactly one source-owned threshold point and repairs loaded legacy ledgers', () => {
  const { manager, enhancements, character, eventBus } = createHarness();
  const initial = () => enhancements.contributions.filter(entry => entry.sourceKind === 'leveling' && entry.sourceId === 'level:1:damage-threshold:+1');
  assert.deepEqual(initial().map(entry => 'target' in entry && [entry.target, entry.amount.value]), [
    [CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key, 1],
    [CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD.key, 1],
  ]);
  assert.deepEqual(enhancements.requests, []);
  manager.setLevel(2, TIERS);
  const later = enhancements.contributions.filter(entry => entry.sourceId === 'level:2:damage-threshold:+1');
  assert.equal(later.length, 2);
  enhancements.contributions = enhancements.contributions.filter(entry => entry.sourceId !== 'level:1:damage-threshold:+1');
  eventBus.publishCharacterChanged(character.getSnapshot());
  assert.equal(initial().length, 2);
  assert.deepEqual(enhancements.contributions.filter(entry => entry.sourceId === 'level:2:damage-threshold:+1'), later);
  eventBus.publishCharacterChanged(character.getSnapshot());
  assert.equal(initial().length, 2);
  manager.setLevel(1, TIERS);
  assert.equal(initial().length, 2);
  assert.equal(enhancements.contributions.some(entry => entry.sourceId === 'level:2:damage-threshold:+1'), false);
});

test('initial threshold reconciliation waits for a loaded character and cannot leak to another profile', () => {
  const { character, eventBus, enhancements } = createHarness(null, false);
  assert.deepEqual(enhancements.contributions, []);
  eventBus.publishCharacterChanged(character.getSnapshot());
  assert.deepEqual(enhancements.contributions, []);
  character.loaded = true;
  eventBus.publishCharacterChanged(character.getSnapshot());
  assert.equal(enhancements.contributions.length, 2);
  assert.equal(enhancements.contributions.every(entry => entry.profileId === 'primary'), true);
});


test('missing rules preserve the saved threshold ledger until pack availability confirms reconciliation', () => {
  const { character, eventBus, enhancements, packManager } = createHarness(null, true, false);
  assert.deepEqual(enhancements.contributions, []);
  eventBus.publishCharacterChanged(character.getSnapshot());
  assert.deepEqual(enhancements.contributionSubmissions, []);
  packManager.isPackLoaded = () => true;
  eventBus.publishPackChanged(createPackStateForAccessTests());
  assert.equal(enhancements.contributions.filter(entry => entry.sourceId === 'level:1:damage-threshold:+1').length, 2);
});

test('initial threshold reconciliation rejects reentrant work and can retry after an owner failure', () => {
  const { character, eventBus, enhancements } = createHarness(null, false);
  const original = enhancements.reconcileSourceContributions.bind(enhancements);
  let attempts = 0;
  enhancements.reconcileSourceContributions = input => {
    attempts += 1;
    if (attempts === 1) throw new Error('Threshold storage failed');
    eventBus.publishCharacterChanged(character.getSnapshot());
    return original(input);
  };
  character.loaded = true;
  assert.throws(() => eventBus.publishCharacterChanged(character.getSnapshot()), /Threshold storage failed/);
  assert.deepEqual(enhancements.contributions, []);
  eventBus.publishCharacterChanged(character.getSnapshot());
  assert.equal(attempts, 2);
  assert.equal(enhancements.contributions.length, 2);
});
