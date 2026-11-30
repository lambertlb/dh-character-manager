import test from 'node:test';
import assert from 'node:assert/strict';

import { ClassFeatureManager } from '../../../src/app/managers/ClassFeatureManager.ts';
import {
  CharacterScalarDefinition,
  CHARACTER_SINGLETON_SCALAR_DEFINITIONS,
} from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import type {
  AppEventBus,
  AppEventHandler,
  AppEvents,
  CharacterClassState,
  CharacterAlternateFormFeatureSelection,
  ClassFeatureModuleDescriptor,
  CharacterProfile,
  CharacterPlayState,
  CharacterScalarKey,
  CharacterSingletonBaseValues,
  DerivedDataEnhancementTemplateSource,
  EnhancementEntry,
  EnhancementContributionRequest,
  DerivedDataRequestSubmission,
  EnhancementRequestDefinitionInput,
  CharacterState,
  DiceResultReadModel,
  IDiceResolutionManager,
  MartialStanceLearningReadModel,
  ICharacterStorageManager,
  IDerivedDataManager,
  IEnhancementManager,
  IClassFeatureManager,
  CharacterProfileCounterKey,
  ClassFeatureProfileSetupDraftInput,
} from '../../../src/app/types.ts';

const PACK = {
  advancement: {
    tiers: [
      { tier: 1, levelRange: [1, 1] },
      { tier: 2, levelRange: [2, 4] },
      { tier: 3, levelRange: [5, 7] },
      { tier: 4, levelRange: [8, 10] },
    ],
  },
  classFeatures: [{ id: 'feature-form', classId: 'druid' }],
  subclassCards: [],
  externalRulesSections: [{
    id: 'beast-options',
    kind: 'optionCatalog',
    name: 'Animal Forms',
    sourceLink: { sourceKind: 'classFeature', sourceId: 'feature-form' },
    runtimeMode: { kind: 'alternateForm' },
    options: [
      {
        id: 'form:scout', kind: 'fixed', name: 'Scout', text: 'Scout form.', tier: 1,
        traitBonus: { trait: 'Agility', value: 1 }, evasionBonus: 2,
        attack: { range: 'Melee', trait: 'Agility', damage: 'd4', damageType: 'physical' },
        advantages: ['quick', 'keen'], features: [{ id: 'scout-feature', name: 'Scout', text: 'Scout.', enhancements: [] }],
      },
      {
        id: 'form:brute', kind: 'fixed', name: 'Brute', text: 'Brute form.', tier: 2,
        traitBonus: { trait: 'Strength', value: 2 }, evasionBonus: 1,
        attack: { range: 'Melee', trait: 'Strength', damage: 'd8+2', damageType: 'physical' },
        advantages: ['strong'], features: [{ id: 'brute-feature', name: 'Brute', text: 'Brute.', enhancements: [] }],
      },
      {
        id: 'form:evolved', kind: 'evolved', name: 'Evolved', text: 'Evolved form.', tier: 3,
        composition: {
          kind: 'evolved', eligibleSourceTiers: [1, 2], sourceOptionCount: 1,
          retainsSourceOption: true, damageBonus: 1, sourceTraitBonus: 1, evasionBonus: 1,
        },
      },
      {
        id: 'form:hybrid', kind: 'hybrid', name: 'Hybrid', text: 'Hybrid form.', tier: 4,
        traitBonus: { trait: 'Strength', value: 3 }, evasionBonus: 2,
        attack: { range: 'Melee', trait: 'Strength', damage: 'd12+10', damageType: 'physical' },
        composition: {
          kind: 'hybrid', eligibleSourceTiers: [1, 2], sourceOptionCount: 2,
          advantageCount: 2, featureCount: 1, additionalActivationCosts: [],
        },
      },
    ],
  }, {
    id: 'companion-sheet',
    kind: 'subsystemSheet',
    name: 'Companion',
    sourceLink: { sourceKind: 'subclassFoundation', sourceId: 'beastbound' },
    createsRuntimeProfile: { profileKind: 'companion', defaultLabel: 'Companion' },
    sections: [
      { id: 'step-type', name: 'Companion Type', text: 'Choose a companion type.' },
      { id: 'step-name', name: 'Name Your Companion', text: 'Name your companion.' },
    ],
    setupFields: [
      { id: 'step-type:type', label: 'Companion type', inputKind: 'text', required: true, helpText: 'Describe the companion type.', options: [] },
      { id: 'step-name:value', label: 'Name Your Companion', semanticRole: 'identityName', inputKind: 'text', required: true, helpText: 'Enter the companion name.', options: [] },
      { id: 'attack:description', label: 'Attack description', inputKind: 'text', required: true, helpText: 'Describe the attack.', options: [] },
      { id: 'attack:damageType', label: 'Damage type', inputKind: 'select', required: true, helpText: 'Choose the damage type.', options: ['physical', 'magic'] },
    ],
    experiences: { startingCount: 2, examples: ['Scout', 'Guardian'] },
    attack: {
      range: 'Melee',
      damage: 'd6',
      damageTypes: ['physical', 'magic'],
      descriptionFieldId: 'attack:description',
      damageTypeFieldId: 'attack:damageType',
    },
    levelUpOptions: [{ id: 'training:aware', name: 'Aware', tier: 1 }],
  }],
};

const MODULES: ClassFeatureModuleDescriptor[] = [
  {
    id: 'beast-options', kind: 'optionCatalog', name: 'Animal Forms', text: 'Choose a form.',
    sourceOwnership: 'primary',
    sourceLink: {
      sourceKind: 'classFeature', sourceId: 'feature-form', referenceText: 'Animal Forms',
      externalSectionId: 'beast-options',
    },
    profile: null,
    runtimeMode: { kind: 'alternateForm', defaultLabel: 'Animal Form' },
    actionLabel: 'Shift Form',
    choiceGuidance: {
      advantages: 'Gain advantage on action or reaction rolls related to the listed verb.',
    },
    activationModes: [{
      id: 'standard', label: 'Mark 1 Stress',
      source: { sourceKind: 'classFeature', sourceId: 'feature-form' },
      costs: [{ resource: 'stress', operation: 'mark', amount: 1 }],
    }, {
      id: 'evolution', label: 'Spend 3 Hope',
      source: { sourceKind: 'classHopeFeature', sourceId: 'druid' },
      costs: [{ resource: 'hope', operation: 'spend', amount: 3 }],
      waivesModeId: 'standard',
      input: {
        id: 'trait-bonus', kind: 'singleton_scalar', label: 'Character trait', category: 'trait', required: true,
        enhancements: [{
          id: 'evolution-trait-bonus', duration: { kind: 'persistent' }, profile: { scope: 'primary' },
          effects: [{
            type: 'modifier', target: { kind: 'selected_target' }, operation: 'add',
            amount: { kind: 'fixed', value: 1 },
          }],
        }],
      },
    }],
    runtimeCapabilities: [{ id: 'weapon-attacks', state: 'unavailable' }],
    runtimeReminders: [{
      id: 'base-form-rules', runtimeModeKind: 'alternateForm',
      sourceKind: 'classFeature', sourceId: 'feature-form',
    }],
    options: (PACK.externalRulesSections[0].options ?? []).map((option) => ({
      ...option,
      kind: option.kind as 'fixed' | 'evolved' | 'hybrid',
      text: option.text,
      examples: [],
      advantages: option.advantages ?? [],
      features: option.features ?? [],
      enhancements: option.id === 'form:scout' ? [{
        id: 'scout-agility', duration: { kind: 'persistent' }, profile: { scope: 'primary' },
        effects: [{
          type: 'modifier', target: CharacterScalarDefinition.TRAIT_AGILITY.key,
          operation: 'add', amount: { kind: 'fixed', value: 1 },
        }],
      }, {
        id: 'scout-evasion', duration: { kind: 'persistent' }, profile: { scope: 'primary' },
        effects: [{
          type: 'modifier', target: CharacterScalarDefinition.COMBAT_EVASION.key,
          operation: 'add', amount: { kind: 'fixed', value: 2 },
        }],
      }] : option.id === 'form:brute' ? [{
        id: 'brute-strength', duration: { kind: 'persistent' }, profile: { scope: 'primary' },
        effects: [{
          type: 'modifier', target: CharacterScalarDefinition.TRAIT_STRENGTH.key,
          operation: 'add', amount: { kind: 'scalar_lookup', target: CharacterScalarDefinition.COMBAT_PROFICIENCY.key },
        }],
      }] : [],
      enhancementRequestTemplates: [],
      ...(option.composition ? {
        composition: option.id === 'form:hybrid'
          ? { ...(option.composition as never), additionalActivationCosts: [{ resource: 'stress', operation: 'mark', amount: 2 }] }
          : option.composition as never,
      } : {}),
    })),
  },
  {
    id: 'companion-sheet', kind: 'subsystemSheet', name: 'Companion', text: 'Companion setup.',
    sourceOwnership: 'primary',
    sourceLink: {
      sourceKind: 'subclassFoundation', sourceId: 'beastbound', referenceText: 'Companion',
      externalSectionId: 'companion-sheet',
    },
    profile: {
      profileKind: 'companion', defaultLabel: 'Companion',
      baseValues: {
        [CharacterScalarDefinition.COMBAT_EVASION.key]: 10,
        [CharacterScalarDefinition.RESOURCE_MAX_STRESS.key]: 3,
        [CharacterScalarDefinition.COMBAT_DAMAGE_DIE_SIZE.key]: 6,
        [CharacterScalarDefinition.COMBAT_ATTACK_RANGE_STEP.key]: 0,
      },
    },
    runtimeMode: null,
    sections: [
      { id: 'step-type', kind: 'setupStep', name: 'Companion Type', text: 'Choose a companion type.' },
      { id: 'step-name', kind: 'setupStep', name: 'Name Your Companion', text: 'Name your companion.' },
      { id: 'experience-rule', kind: 'rules', name: 'Experience Rules', text: 'Use an Experience.' },
      { id: 'attack-rule', kind: 'rules', name: 'Attack Rules', text: 'Use the attack.' },
    ],
    setupFields: [
      { id: 'step-type:type', label: 'Companion type', inputKind: 'text', required: true, helpText: 'Describe the companion type.', options: [] },
      { id: 'step-name:value', label: 'Name Your Companion', semanticRole: 'identityName', inputKind: 'text', required: true, helpText: 'Enter the companion name.', options: [] },
      { id: 'attack:description', label: 'Attack description', inputKind: 'text', required: true, helpText: 'Describe the attack.', options: [] },
      { id: 'attack:damageType', label: 'Damage type', inputKind: 'select', required: true, helpText: 'Choose the damage type.', options: ['physical', 'magic'] },
    ],
    setupGuidance: null,
    experiences: {
      text: 'Choose experiences.', startingCount: 2, startingModifier: 2, newExperienceModifier: 2,
      examples: ['Scout', 'Guardian'], ruleSectionIds: ['experience-rule'],
    },
    attack: {
      text: 'Choose an attack.', range: 'Melee', damage: 'd6', damageTypes: ['physical', 'magic'],
      descriptionFieldId: 'attack:description', damageTypeFieldId: 'attack:damageType', ruleSectionIds: ['attack-rule'],
    },
    stress: {
      text: 'Mark Stress.', rules: ['Mark Stress.'], recoveryRules: ['Clear Stress.'], damageHandling: 'markStress',
    },
    valueCatalogs: [{
      id: 'damage-die-size', values: [{ value: 6, label: 'd6' }, { value: 8, label: 'd8' }],
    }, {
      id: 'attack-range-step', values: [{ value: 0, label: 'Melee' }, { value: 1, label: 'Very Close' }],
    }], counterPolicies: [{
      id: 'profile-stress', stateField: 'markedStress',
      maximumKey: CharacterScalarDefinition.RESOURCE_MAX_STRESS.key,
      unavailableWhenFull: true,
      recoveries: [
        { trigger: 'long_rest_start', amount: { kind: 'fixed', value: 1 } },
        { trigger: 'primary_downtime_stress_cleared', amount: { kind: 'matching_amount' } },
      ],
    }],
    levelUpOptions: [{
      id: 'training:aware', name: 'Aware', text: 'Become aware.', maxSelections: 1,
      enhancements: [], enhancementRequestTemplates: [], choice: null, runtimeActions: [],
    }, {
      id: 'training:vicious', name: 'Vicious', text: 'Improve the attack.', maxSelections: 3,
      enhancements: [], enhancementRequestTemplates: [], runtimeActions: [],
      choice: {
        input: { kind: 'choice', label: 'Increase', required: true },
        options: [{
          id: 'damage-die', label: 'Damage die',
          resolution: {
            kind: 'scalar_step', target: CharacterScalarDefinition.COMBAT_DAMAGE_DIE_SIZE.key,
            catalogId: 'damage-die-size', direction: 1,
          },
        }, {
          id: 'range', label: 'Range',
          resolution: {
            kind: 'scalar_step', target: CharacterScalarDefinition.COMBAT_ATTACK_RANGE_STEP.key,
            catalogId: 'attack-range-step', direction: 1,
          },
        }],
      },
    }],
    trainingAllowance: { startingLevel: 2, picksPerLevel: 1, bonuses: [] },
  },
];

function baseValues(offset = 0): CharacterSingletonBaseValues {
  return Object.freeze(Object.fromEntries(
    CHARACTER_SINGLETON_SCALAR_DEFINITIONS.map((definition, index) => [
      definition.key,
      offset + index,
    ]),
  )) as CharacterSingletonBaseValues;
}

function primaryProfile(overrides: Partial<CharacterProfile> = {}): CharacterProfile {
  return {
    id: 'primary',
    kind: 'character',
    label: 'Normal',
    baseValues: baseValues(),
    playState: {
      markedHitPoints: 0,
      markedStress: 0,
      hope: 0,
      goldHandfuls: 0,
    },
    progression: {
      selectedOptionIds: [],
      resolvedRequestIds: [],
      contributionIds: [],
    },
    ...overrides,
  };
}

class FakeCharacterStorage {
  runtime: CharacterPlayState = {
    profiles: [primaryProfile()], moduleStates: [], activeModes: [],
    featureActionActivations: [], featureActionUses: [],
  };
  classState: CharacterClassState = {
    primary: { slot: 'primary', source: 'base', classId: 'druid', subclassId: 'beastbound' },
    secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
  };
  level = 1;
  createdAt = 'first-character';
  experiences = [{ id: 'one' }, { id: 'two' }];
  replaceCount = 0;
  failRuntimePersistence = false;
  failRuntimePersistenceAt = new Set<number>();
  baseReads: Array<{ key: CharacterScalarKey; profileId: string }> = [];
  onReplace: ((state: CharacterState) => void) | null = null;

  getPlayState(): CharacterPlayState {
    return structuredClone(this.runtime);
  }

  getSnapshot(): CharacterState {
    return {
      document: {
        metadata: { createdAt: this.createdAt },
        runtime: structuredClone(this.runtime),
      },
    } as CharacterState;
  }

  replacePlayState(runtime: CharacterPlayState): CharacterState {
    this.replaceCount += 1;
    if (this.failRuntimePersistence || this.failRuntimePersistenceAt.has(this.replaceCount)) {
      throw new Error('Runtime persistence failed.');
    }
    this.runtime = structuredClone(runtime);
    const snapshot = this.getSnapshot();
    this.onReplace?.(snapshot);
    return snapshot;
  }

  getClassState(): CharacterClassState {
    return structuredClone(this.classState);
  }

  getAdvancementState() {
    return { level: this.level, tierStates: {} };
  }

  getExperienceState() {
    return structuredClone(this.experiences);
  }

  getBaseScalarValue(key: CharacterScalarKey, profileId = 'primary'): number {
    this.baseReads.push({ key, profileId });
    const profile = this.runtime.profiles.find((entry) => entry.id === profileId);
    if (!profile) {
      throw new Error(`Missing profile ${profileId}.`);
    }
    return profile.baseValues[key as keyof CharacterSingletonBaseValues];
  }
}

class FakeDerivedDataManager {
  values = new Map<string, number>();
  reads: Array<{ key: CharacterScalarKey; profileId: string }> = [];
  contributionSource: () => EnhancementEntry[] = () => [];

  constructor() {
    for (const profileId of ['primary', 'beast-options', 'companion-sheet']) {
      this.values.set(`${profileId}:${CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key}`, 6);
      this.values.set(`${profileId}:${CharacterScalarDefinition.RESOURCE_MAX_STRESS.key}`, 6);
      this.values.set(`${profileId}:${CharacterScalarDefinition.RESOURCE_MAX_HOPE.key}`, 6);
      this.values.set(`${profileId}:${CharacterScalarDefinition.COMBAT_EVASION.key}`, 8);
      this.values.set(`${profileId}:${CharacterScalarDefinition.COMBAT_PROFICIENCY.key}`, 2);
      for (const definition of CHARACTER_SINGLETON_SCALAR_DEFINITIONS.filter((entry) => entry.category === 'trait')) {
        this.values.set(`${profileId}:${definition.key}`, 0);
      }
    }
  }

  getDerivedScalarValue(key: CharacterScalarKey, profileId = 'primary'): number {
    this.reads.push({ key, profileId });
    const base = this.values.get(`${profileId}:${key}`) ?? 0;
    return this.contributionSource().reduce((value, entry) => {
      if (!('target' in entry) || entry.profileId !== profileId || entry.target !== key) return value;
      if (entry.operation === 'set') return entry.amount.value;
      return value + (entry.operation === 'subtract' ? -entry.amount.value : entry.amount.value);
    }, base);
  }

  getSnapshot(profileId: string) {
    return {
      profileId,
      profileKind: profileId === 'primary' ? 'character' : 'alternateForm',
      values: new Map(CHARACTER_SINGLETON_SCALAR_DEFINITIONS.map((definition) => [
        definition.key,
        this.getDerivedScalarValue(definition.key, profileId),
      ])),
    };
  }
}

class FakeEnhancementManager {
  readonly derived: FakeDerivedDataManager;
  requests: Array<{ id: string; profileId: string }> = [];
  contributions: EnhancementEntry[] = [];
  removedRequestIds: string[] = [];
  removedContributionIds: string[] = [];
  reconciliations: EnhancementContributionRequest[] = [];
  materializations: Array<{ records: unknown; source: DerivedDataEnhancementTemplateSource }> = [];
  failReconciliation = false;
  failSourceRemoval = false;
  contributionTransform: ((entries: EnhancementEntry[]) => EnhancementEntry[]) | null = null;
  requestReconciliations: DerivedDataRequestSubmission[] = [];
  scalarStepResolutions: unknown[][] = [];
  scalarStepBatchReconciliations: unknown[][] = [];
  failScalarStepResolution = false;

  constructor(derived: FakeDerivedDataManager) {
    this.derived = derived;
  }

  getPendingRequests() { return structuredClone(this.requests); }
  getSnapshot() { return { requests: structuredClone(this.requests), contributions: structuredClone(this.contributions) }; }
  getEnhancementTemplateCapabilities() {
    return {
      operations: ['add', 'subtract', 'set'], amountKinds: ['fixed', 'dice', 'scalar_lookup'],
      dieSizes: [4, 6, 8, 10, 12, 20], contributionDurations: ['until_removed'],
    };
  }
  createContributionsFromEnhancementRecords(records: unknown, source: DerivedDataEnhancementTemplateSource) {
    this.materializations.push({ records: structuredClone(records), source: structuredClone(source) });
    if (!Array.isArray(records)) return [];
    const entries = records.flatMap((record, recordIndex) => {
      if (!record || typeof record !== 'object' || !('id' in record) || !Array.isArray(record.effects)) {
        throw new Error(`Malformed enhancement ${recordIndex + 1}.`);
      }
      return record.effects.map((effect, effectIndex) => {
        if (!effect || typeof effect !== 'object' || typeof effect.target !== 'string') {
          throw new Error('Selected enhancement target was not materialized.');
        }
        const amount = effect.amount && typeof effect.amount === 'object' && effect.amount.kind === 'scalar_lookup'
          ? { kind: 'fixed' as const, value: this.derived.getDerivedScalarValue(effect.amount.target as CharacterScalarKey, source.profileId) }
          : structuredClone(effect.amount);
        return {
          id: `${source.sourceKind}:${source.sourceId}:${String(record.id)}:${effectIndex + 1}`,
          sourceKind: source.sourceKind,
          sourceId: source.sourceId,
          profileId: source.profileId,
          target: effect.target as CharacterScalarKey,
          operation: effect.operation,
          amount,
          duration: 'until_removed' as const,
          optionId: source.optionId,
          featureId: source.featureId,
          templateId: String(record.id),
        } as EnhancementEntry;
      });
    });
    return this.contributionTransform ? this.contributionTransform(entries) : entries;
  }
  reconcileSourceContributions(request: EnhancementContributionRequest) {
    if (this.failReconciliation) throw new Error('Enhancement reconciliation failed.');
    this.reconciliations.push(structuredClone(request));
    this.contributions = [
      ...this.contributions.filter((entry) => entry.sourceKind !== request.sourceKind || entry.sourceId !== request.sourceId),
      ...structuredClone(request.contributions),
    ];
    return this.getSnapshot();
  }
  getContributionsBySource(sourceKind: string, sourceId: string) {
    return structuredClone(this.contributions.filter((entry) => entry.sourceKind === sourceKind && entry.sourceId === sourceId));
  }
  removeRequestsAndContributionsBySource(sourceKind: string, sourceIds: string | readonly string[]) {
    if (this.failSourceRemoval) throw new Error('Source removal failed.');
    const ids = new Set(typeof sourceIds === 'string' ? [sourceIds] : sourceIds);
    this.requests = this.requests.filter((entry) => !ids.has(entry.id));
    this.contributions = this.contributions.filter((entry) => entry.sourceKind !== sourceKind || !ids.has(entry.sourceId));
    return this.getSnapshot();
  }
  removeRequest(id: string) {
    this.removedRequestIds.push(id);
    this.requests = this.requests.filter((entry) => entry.id !== id);
    return this.getSnapshot();
  }
  removeContribution(id: string) {
    this.removedContributionIds.push(id);
    this.contributions = this.contributions.filter((entry) => entry.id !== id);
    return this.getSnapshot();
  }
  createRequestFromDefinition(input: EnhancementRequestDefinitionInput) {
    return {
      ...structuredClone(input), status: 'pending', resolution: null,
    };
  }
  reconcileSourceRequests(submission: DerivedDataRequestSubmission) {
    this.requestReconciliations.push(structuredClone(submission));
    this.requests = [
      ...this.requests.filter((entry) => (
        entry.id !== submission.sourceId
      )),
      ...structuredClone(submission.requests),
    ];
    return this.getSnapshot();
  }
  getScalarStepRequestPreview(definition: {
    requestIds: string[];
    choices: Array<{ id: string; label: string; target: string; catalogValues: Array<{ value: number; label: string }> }>;
  }, requestId: string, draftSelections: Array<{ requestId: string; choiceId: string }> = []) {
    const request = this.requests.find((entry) => entry.id === requestId) as {
      id: string; status?: string; resolution?: { choiceId?: string } | null;
    } | undefined;
    if (!request || !definition.requestIds.includes(requestId)) return null;
    const draftById = new Map(draftSelections.map((entry) => [entry.requestId, entry.choiceId]));
    const ordered = definition.requestIds.map((id) => this.requests.find((entry) => entry.id === id)!).sort((left, right) => (
      (left.boxId ?? left.id).localeCompare(right.boxId ?? right.id)
    ));
    const requestIndex = ordered.findIndex((entry) => entry.id === requestId);
    return {
      requestId,
      status: request.status === 'resolved' ? 'resolved' as const : 'pending' as const,
      selectedChoiceId: draftById.get(requestId) ?? request.resolution?.choiceId ?? null,
      choices: definition.choices.map((choice) => ({
        id: choice.id, label: choice.label, ...(() => {
          const appliedBefore = ordered.slice(0, requestIndex).filter((entry) => {
            const selected = draftById.get(entry.id)
              ?? (entry.resolution && typeof entry.resolution === 'object' && 'choiceId' in entry.resolution
                ? entry.resolution.choiceId : null);
            return selected === choice.id;
          }).length;
          const current = choice.catalogValues[appliedBefore]!;
          const result = choice.catalogValues[appliedBefore + 1];
          return {
            currentValue: current.value, currentLabel: current.label,
            resultValue: result?.value ?? null, resultLabel: result?.label ?? 'Unavailable',
            canApply: Boolean(result),
          };
        })(),
      })),
    };
  }
  resolveScalarStepRequestBatches(inputs: Array<{
    selections: Array<{ requestId: string; choiceId: string }>;
  }>) {
    if (this.failScalarStepResolution) throw new Error('Scalar-step resolution failed.');
    this.scalarStepResolutions.push(structuredClone(inputs));
    const choices = new Map(inputs.flatMap((input) => input.selections.map((entry) => [entry.requestId, entry.choiceId])));
    this.requests = this.requests.map((request) => choices.has(request.id) ? {
      ...request, status: 'resolved', resolution: { kind: 'scalar_step', choiceId: choices.get(request.id)! },
    } : request);
    return this.getSnapshot();
  }
  reconcileScalarStepRequestBatches(definitions: unknown[]) {
    this.scalarStepBatchReconciliations.push(structuredClone(definitions));
    return this.getSnapshot();
  }
}

class FakeEventBus implements AppEventBus {
  readonly #handlers = new Map<keyof AppEvents, Set<AppEventHandler<AppEvents[keyof AppEvents]>>>();
  characterChangedCount = 0;
  readonly emittedTypes: Array<keyof AppEvents> = [];

  on<Key extends keyof AppEvents>(type: Key, handler: AppEventHandler<AppEvents[Key]>): void {
    const handlers = this.#handlers.get(type) ?? new Set();
    handlers.add(handler as AppEventHandler<AppEvents[keyof AppEvents]>);
    this.#handlers.set(type, handlers);
  }

  off<Key extends keyof AppEvents>(type: Key, handler: AppEventHandler<AppEvents[Key]>): void {
    this.#handlers.get(type)?.delete(handler as AppEventHandler<AppEvents[keyof AppEvents]>);
  }

  emit<Key extends keyof AppEvents>(type: Key, event: AppEvents[Key] = {} as AppEvents[Key]): void {
    this.emittedTypes.push(type);
    for (const handler of this.#handlers.get(type) ?? []) {
      handler(event);
    }
  }

  publishPackChanged(): void { this.emittedTypes.push('pack:changed'); }
  publishCharacterChanged(event: AppEvents['character:changed']): void {
    this.characterChangedCount += 1;
    this.emit('character:changed', event);
  }
  publishDerivedDataRequestsChanged(): void { this.emittedTypes.push('derived-data:requests-changed'); }
  publishDerivedDataContributionsChanged(): void { this.emittedTypes.push('derived-data:contributions-changed'); }
  publishDerivedScalarValuesChanged(): void { this.emittedTypes.push('derived-data:values-changed'); }
  publishLevelingSelectionChanged(): void { this.emittedTypes.push('leveling:selection-changed'); }
  publishRestCompleted(): void { this.emittedTypes.push('runtime-rest:completed'); }
  publishExperienceCreated(event: AppEvents['experiences:created']): void {
    this.emit('experiences:created', event);
  }
}

function createHarness(
  modules: readonly ClassFeatureModuleDescriptor[] = MODULES,
  extra: Partial<ConstructorParameters<typeof ClassFeatureManager>[0]> = {},
) {
  const character = new FakeCharacterStorage();
  const derived = new FakeDerivedDataManager();
  const enhancements = new FakeEnhancementManager(derived);
  derived.contributionSource = () => enhancements.contributions;
  const events = new FakeEventBus();
  const moduleState = { modules: structuredClone([...modules]) };
  const owner: IClassFeatureManager = new ClassFeatureManager({
    eventBus: events,
    characterManager: character as unknown as ICharacterStorageManager,
    derivedDataManager: derived as unknown as IDerivedDataManager,
    enhancementManager: enhancements as unknown as IEnhancementManager,
    levelingManager: {
      getCurrentTier: () => PACK.advancement.tiers.reduce((tier, entry) => (
        character.level >= entry.levelRange[0] ? Math.max(tier, entry.tier) : tier
      ), 1),
    },
    resolveClassFeatureModules: () => moduleState.modules,
    ...extra,
  });
  const manager = createReferenceFixtureAdapter(owner);
  return { manager, character, derived, enhancements, events, moduleState };
}

function createReferenceFixtureAdapter(owner: IClassFeatureManager): IClassFeatureManager {
  const cloneInput = (profileId: string, input: Record<string, unknown>) => {
    const allowed = ['label', 'description', 'notes', 'optionId', 'componentOptionIds', 'advantageIds', 'featureSelections'];
    if (Object.keys(input).some((key) => !allowed.includes(key))) return null;
    const draft = owner.cloneAlternateFormTemplate(profileId, {
      templateId: String(input.optionId ?? ''),
      componentTemplateIds: input.componentOptionIds as string[] ?? [],
      advantageIds: input.advantageIds as string[] ?? [],
      featureSelections: input.featureSelections as CharacterAlternateFormFeatureSelection[] ?? [],
    });
    return draft ? {
      ...draft,
      customization: {
        name: String(input.label ?? ''),
        ...(input.description ? { appearance: String(input.description) } : {}),
        ...(input.notes ? { notes: String(input.notes) } : {}),
      },
    } : null;
  };
  return new Proxy(owner, {
    get(target, property, receiver) {
      if (property === 'createAlternateFormPreset') return (profileId: string, input: Record<string, unknown>) => {
        const draft = cloneInput(profileId, input);
        const created = draft ? target.createAlternateForm(profileId, draft) : null;
        return created ? {
          ...created,
          label: created.customization.name ?? created.categoryLabel,
          ...(created.customization.appearance ? { description: created.customization.appearance } : {}),
          ...(created.customization.notes ? { notes: created.customization.notes } : {}),
        } : null;
      };
      if (property === 'updateAlternateFormPreset') return (profileId: string, formId: string, input: Record<string, unknown>) => {
        const draft = cloneInput(profileId, input);
        return draft ? target.updateAlternateForm(profileId, formId, draft) : null;
      };
      if (property === 'deleteAlternateFormPreset') return target.deleteAlternateForm.bind(target);
      if (property === 'getAlternateFormPresets') return (profileId: string) => {
        const read = target.getAlternateForms(profileId);
        return {
          profileId,
          activePresetId: read.activeFormId,
          presets: read.forms.map((form) => ({
            ...form,
            label: form.customization.name ?? form.categoryLabel,
            ...(form.customization.appearance ? { description: form.customization.appearance } : {}),
            ...(form.customization.notes ? { notes: form.customization.notes } : {}),
          })),
        };
      };
      if (property === 'activateAlternateForm' || property === 'changeAlternateForm') {
        return (input: Record<string, unknown>) => {
          const { presetId, ...command } = input;
          return Reflect.get(target, property).call(target, {
            ...command,
            formId: input.formId ?? presetId,
          });
        };
      }
      if (property === 'getAlternateFormReadModel') return (profileId: string) => {
        const read = target.getAlternateFormReadModel(profileId);
        return read?.active ? { ...read, active: { ...read.active, presetId: read.active.formId } } : read;
      };
      const value = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

interface Phase4RuntimeProfileContract {
  getAlternateFormReadModel(profileId: string): {
    profileId: string;
    actionLabel: string;
    options: Array<{
      id: string;
      available: boolean;
      activationSupported: boolean;
      composition: null | {
        componentOptionCount: number;
        advantageCount: number;
        featureCount: number;
        componentOptions: Array<{ id: string; name: string; available: boolean }>;
      };
    }>;
    active: null | {
      presetId: string;
      traits: Array<{ key: CharacterScalarKey; value: number }>;
      evasion: number;
      attack: { damage: string } | null;
      advantages: string[];
      features: Array<{ id: string }>;
      examples: string[];
    };
  } | null;
  activateAlternateForm(input: {
    moduleId: string;
    presetId: string;
    activationModeId: string;
    selectedScalarKey?: CharacterScalarKey;
  }): unknown;
  changeAlternateForm(input: {
    moduleId: string;
    presetId: string;
    activationModeId: string;
    selectedScalarKey?: CharacterScalarKey;
  }): unknown;
  endAlternateForm(moduleId: string): unknown;
}

function phase4(manager: IClassFeatureManager): Phase4RuntimeProfileContract {
  return manager as unknown as Phase4RuntimeProfileContract;
}

interface Phase5BCustomFormInput {
  templateId: string;
  composition: null | {
    componentTemplateIds: string[];
    advantageIds: string[];
    featureSelections: CharacterAlternateFormFeatureSelection[];
  };
  customization: {
    name?: string;
    appearance?: string;
    notes?: string;
    attackDescription?: string;
  };
}

interface Phase5BCustomFormReadModel extends Phase5BCustomFormInput {
  id: string;
  categoryLabel: string;
  tier: number | null;
  detail: unknown;
  attack: unknown;
  available: boolean;
  unavailableReason?: string;
}

interface Phase5BCustomFormContract {
  cloneAlternateFormTemplate(
    moduleId: string,
    input: {
      templateId: string;
      componentTemplateIds?: string[];
      advantageIds?: string[];
      featureSelections?: CharacterAlternateFormFeatureSelection[];
    },
  ): Phase5BCustomFormInput | null;
  getAlternateForms(moduleId: string): {
    moduleId: string;
    activeFormId: string | null;
    forms: Phase5BCustomFormReadModel[];
  };
  createAlternateForm(moduleId: string, input: Phase5BCustomFormInput): Phase5BCustomFormReadModel | null;
  updateAlternateForm(
    moduleId: string,
    formId: string,
    input: Phase5BCustomFormInput,
  ): Phase5BCustomFormReadModel | null;
  saveAndTransformAlternateForm(input: {
    moduleId: string;
    formId?: string;
    form: Phase5BCustomFormInput;
    activationModeId: string;
    selectedScalarKey?: CharacterScalarKey;
  }): unknown;
  getAlternateFormReadModel(moduleId: string): null | {
    active: null | {
      formId: string;
      label: string;
      attack: { damage: string } | null;
      examples: string[];
    };
  };
}

interface Phase5G1AffordabilityContract {
  getAlternateFormDraftReadModel(
    moduleId: string,
    form: Phase5BCustomFormInput,
    activation: {
      activationModeId: string;
      selectedScalarKey?: CharacterScalarKey;
    },
  ): (Phase5BCustomFormInput & {
    canTransform: boolean;
    transformUnavailableReason?: string;
  }) | null;
}

function phase5b(manager: IClassFeatureManager): Phase5BCustomFormContract {
  return manager as unknown as Phase5BCustomFormContract;
}

function phase5g1(manager: IClassFeatureManager): Phase5G1AffordabilityContract {
  return manager as unknown as Phase5G1AffordabilityContract;
}

test('all public IClassFeatureManager members are available without a bypassing active-preset setter', () => {
  const { manager } = createHarness();
  const members = [
    'getPrimaryProfilePlayState',
    'replacePrimaryStartingGold',
    'reconcileClassFeatureState',
    'getStandaloneModuleReadModel',
    'getSetupStates',
    'getSetupState',
    'getAttachedProfileReadModels',
    'recoverAttachedProfileCounters',
    'previewProfileScalarStepRequests',
    'saveProfileSetupDraft',
    'updateProfileCounter',
    'updateProfileGold',
    'adjustProfileGold',
    'updateProfileGoldHandfuls',
    'cloneAlternateFormTemplate',
    'getAlternateFormConfigurationReadModel',
    'getAlternateFormDraftReadModel',
    'getAlternateForms',
    'createAlternateForm',
    'updateAlternateForm',
    'saveAndTransformAlternateForm',
    'deleteAlternateForm',
    'getAlternateFormReadModel',
    'getAlternateFormReadModels',
    'activateAlternateForm',
    'changeAlternateForm',
    'endAlternateForm',
  ];
  const surface = manager as unknown as Record<string, unknown>;
  assert.deepEqual(members.map((name) => typeof surface[name]), Array(members.length).fill('function'));
  const prototype = ClassFeatureManager.prototype as unknown as Record<string, unknown>;
  assert.equal(prototype.setActiveAlternateFormPreset, undefined);
  assert.equal(prototype.createAlternateFormPreset, undefined);
});

function setupDraft(manager: IClassFeatureManager): ClassFeatureProfileSetupDraftInput {
  const state = manager.getSetupState('companion-sheet');
  assert.ok(state);
  return {
    profileId: state.profileId,
    setupValues: Object.fromEntries(state.setupFields.filter((field) => !field.readOnly).map((field) => [
      field.id, field.options[0] ?? `Completed ${field.label}`,
    ])),
    scalarStepChoices: state.scalarStepRequests.flatMap((request) => request.selectedChoiceId ? [{
      requestId: request.requestId, choiceId: request.selectedChoiceId,
    }] : []),
  };
}

test('setup draft saves complete state atomically, preserves unrelated profiles, and returns the authoritative read model', () => {
  const { manager, character } = createHarness();
  manager.reconcileClassFeatureState();
  const primary = structuredClone(character.runtime.profiles[0]);
  const writes = character.replaceCount;
  const result = manager.saveProfileSetupDraft(setupDraft(manager));
  assert.equal(result.setupComplete, true);
  assert.equal(character.replaceCount, writes + 1);
  assert.deepEqual(character.runtime.profiles[0], primary);
  assert.deepEqual(result, manager.getSetupState('companion-sheet'));
});

test('identical complete setup draft is an owner no-op', () => {
  const { manager, character } = createHarness();
  manager.reconcileClassFeatureState();
  const draft = setupDraft(manager);
  manager.saveProfileSetupDraft(draft);
  const writes = character.replaceCount;
  assert.deepEqual(manager.saveProfileSetupDraft(draft), manager.getSetupState('companion-sheet'));
  assert.equal(character.replaceCount, writes);
});

test('setup draft rejects stale profiles, incomplete or foreign fields, read-only values, and invalid selects before mutation', () => {
  const { manager, character } = createHarness();
  manager.reconcileClassFeatureState();
  const valid = setupDraft(manager);
  const invalid: ClassFeatureProfileSetupDraftInput[] = [
    { ...valid, profileId: 'missing' },
    { ...valid, setupValues: { ...valid.setupValues, unknown: 'x' } },
    { ...valid, setupValues: { ...valid.setupValues, 'fixed:combat.evasion': '99' } },
    { ...valid, setupValues: Object.fromEntries(Object.entries(valid.setupValues).slice(1)) },
    { ...valid, setupValues: { ...valid.setupValues, 'step-name:value': ' ' } },
    { ...valid, setupValues: { ...valid.setupValues, 'attack:damageType': 'invalid' } },
  ];
  const writes = character.replaceCount;
  for (const draft of invalid) assert.throws(() => manager.saveProfileSetupDraft(draft));
  assert.equal(character.replaceCount, writes);
});

test('setup draft rejects open, missing, and malformed top-level command shapes at the real interface boundary', () => {
  const { manager, character } = createHarness();
  manager.reconcileClassFeatureState();
  const valid = setupDraft(manager);
  const invoke = (input: unknown) => manager.saveProfileSetupDraft(input as ClassFeatureProfileSetupDraftInput);
  const invalid: unknown[] = [
    { ...valid, extra: true },
    { profileId: valid.profileId },
    { profileId: valid.profileId, setupValues: valid.setupValues },
    { ...valid, profileId: 7 },
    { ...valid, setupValues: [] },
    { ...valid, scalarStepChoices: {} },
    { ...valid, scalarStepChoices: [{ requestId: 'request', choiceId: 'choice', extra: true }] },
    { ...valid, scalarStepChoices: [{ requestId: '', choiceId: 'choice' }] },
    { ...valid, scalarStepChoices: [{ requestId: 'request', choiceId: '' }] },
    null,
  ];
  const writes = character.replaceCount;
  for (const input of invalid) assert.throws(() => invoke(input), /setup draft command is invalid/iu);
  assert.equal(character.replaceCount, writes);
});

test('setup draft publishes exactly one owner event only for a successful changed save', () => {
  const { manager, character, events } = createHarness();
  manager.reconcileClassFeatureState();
  character.onReplace = (state) => events.publishCharacterChanged(state);
  const draft = setupDraft(manager);
  manager.saveProfileSetupDraft(draft);
  assert.equal(events.characterChangedCount, 1);
  manager.saveProfileSetupDraft(draft);
  assert.equal(events.characterChangedCount, 1);
  assert.throws(() => manager.saveProfileSetupDraft({ ...draft, setupValues: {} }));
  assert.equal(events.characterChangedCount, 1);
  character.failRuntimePersistence = true;
  assert.throws(() => manager.saveProfileSetupDraft({
    ...draft,
    setupValues: { ...draft.setupValues, 'step-type:type': 'Changed' },
  }));
  assert.equal(events.characterChangedCount, 1);
});

test('setup draft persistence failure preserves the prior owner state', () => {
  const { manager, character } = createHarness();
  manager.reconcileClassFeatureState();
  const before = manager.getSetupState('companion-sheet');
  character.failRuntimePersistence = true;
  assert.throws(() => manager.saveProfileSetupDraft(setupDraft(manager)), /persistence failed/iu);
  character.failRuntimePersistence = false;
  assert.deepEqual(manager.getSetupState('companion-sheet'), before);
});

test('setup draft rejects a profile after its owning source is removed', () => {
  const { manager, character, moduleState } = createHarness();
  manager.reconcileClassFeatureState();
  const draft = setupDraft(manager);
  moduleState.modules = [];
  manager.reconcileClassFeatureState();
  const writes = character.replaceCount;
  assert.throws(() => manager.saveProfileSetupDraft(draft), /unavailable/iu);
  assert.equal(character.replaceCount, writes);
});

test('alternate-form configuration read model owns membership, counts, disabled states, and validity', () => {
  const { manager, character } = createHarness();
  character.level = 8;
  manager.reconcileClassFeatureState();
  const query = manager as IClassFeatureManager;

  const partial = query.getAlternateFormConfigurationReadModel('beast-options', {
    templateId: 'form:hybrid',
    componentTemplateIds: ['form:scout'],
    advantageIds: ['quick'],
    featureSelections: [],
  });
  assert.ok(partial);
  assert.equal(partial.canApply, false);
  assert.match(partial.validationGuidance, /1 source template.*1 advantage.*1 feature/i);
  assert.deepEqual(partial.groups.map((group) => ({ kind: group.kind, remaining: group.remaining })), [
    { kind: 'component', remaining: 1 },
    { kind: 'advantage', remaining: 1 },
    { kind: 'feature', remaining: 1 },
  ]);
  assert.equal(partial.groups[0]?.choices.find((choice) => choice.value === 'form:brute')?.disabled, false);
  assert.equal(partial.groups[1]?.choices.find((choice) => choice.value === 'quick')?.selected, true);
  assert.equal(partial.groups[1]?.choices.some((choice) => choice.value === 'strong'), false);

  const stale = query.getAlternateFormConfigurationReadModel('beast-options', {
    templateId: 'form:hybrid',
    componentTemplateIds: ['form:scout', 'missing-component'],
    advantageIds: ['quick', 'missing-advantage'],
    featureSelections: [{ componentTemplateId: 'missing-component', featureId: 'missing-feature' }],
  });
  assert.deepEqual(stale?.groups.map((group) => ({ kind: group.kind, remaining: group.remaining })), [
    { kind: 'component', remaining: 1 },
    { kind: 'advantage', remaining: 1 },
    { kind: 'feature', remaining: 1 },
  ]);
  assert.equal(stale?.canApply, false);

  const complete = query.getAlternateFormConfigurationReadModel('beast-options', {
    templateId: 'form:hybrid',
    componentTemplateIds: ['form:scout', 'form:brute'],
    advantageIds: ['quick', 'strong'],
    featureSelections: [{ componentTemplateId: 'form:scout', featureId: 'scout-feature' }],
  });
  assert.equal(complete?.canApply, true);
  assert.equal(complete?.validationGuidance, 'Configuration complete.');
  assert.equal(complete?.groups[1]?.choices.find((choice) => choice.value === 'keen')?.disabled, true);
  complete?.groups[0]?.choices.splice(0);
  assert.equal(query.getAlternateFormConfigurationReadModel('beast-options', {
    templateId: 'form:hybrid', componentTemplateIds: [], advantageIds: [], featureSelections: [],
  })?.groups[0]?.choices.length, 2);
  assert.equal(query.getAlternateFormConfigurationReadModel('missing', {
    templateId: 'form:hybrid', componentTemplateIds: [], advantageIds: [], featureSelections: [],
  }), null);
});

test('primary play-state reads are defensive and side-effect free', () => {
  const { manager, character, derived } = createHarness();
  character.runtime.profiles[0].playState = {
    markedHitPoints: 2,
    markedStress: 3,
    hope: 4,
    goldHandfuls: 5,
  };
  const playState = manager.getPrimaryProfilePlayState();
  playState.hope = 99;
  assert.equal(manager.getPrimaryProfilePlayState().hope, 4);
  assert.equal(character.replaceCount, 0);
  assert.deepEqual(derived.reads, []);
});

test('reconcile creates complete pack-identified profiles in one commit and repeats as a no-op', () => {
  const { manager, character } = createHarness();
  const runtime = manager.reconcileClassFeatureState();
  assert.deepEqual(runtime.profiles.map(({ id, kind, label }) => ({ id, kind, label })), [
    { id: 'primary', kind: 'character', label: 'Normal' },
    { id: 'companion-sheet', kind: 'companion', label: 'Companion' },
  ]);
  assert.deepEqual(runtime.moduleStates, [{
    id: 'beast-options', kind: 'alternateForm', sourceSectionId: 'beast-options', savedAlternateForms: [],
  }]);
  assert.deepEqual(runtime.activeModes, []);
  const companion = runtime.profiles[1]!;
  assert.equal(Object.keys(companion.baseValues).length, CHARACTER_SINGLETON_SCALAR_DEFINITIONS.length);
  assert.equal(companion.baseValues[CharacterScalarDefinition.COMBAT_EVASION.key], 10);
  assert.equal(companion.baseValues[CharacterScalarDefinition.RESOURCE_MAX_STRESS.key], 3);
  assert.equal(companion.baseValues[CharacterScalarDefinition.COMBAT_DAMAGE_DIE_SIZE.key], 6);
  assert.equal(companion.baseValues[CharacterScalarDefinition.COMBAT_ATTACK_RANGE_STEP.key], 0);
  assert.equal(companion.baseValues[CharacterScalarDefinition.TRAIT_STRENGTH.key], 0);
  assert.equal(character.baseReads.length, 0);
  assert.equal(character.replaceCount, 1);
  manager.reconcileClassFeatureState();
  assert.equal(character.replaceCount, 1);
});

test('reconcile preserves profile-owned state and removes inactive secondary profiles atomically', () => {
  const { manager, character, moduleState } = createHarness();
  manager.reconcileClassFeatureState();
  character.runtime.profiles[1].playState.markedStress = 2;
  character.runtime.profiles[1].progression.selectedOptionIds = ['form:scout'];
  const beforeBases = structuredClone(character.runtime.profiles[1].baseValues);
  manager.reconcileClassFeatureState();
  assert.equal(character.runtime.profiles[1].playState.markedStress, 2);
  assert.deepEqual(character.runtime.profiles[1].progression.selectedOptionIds, ['form:scout']);
  assert.deepEqual(character.runtime.profiles[1].baseValues, beforeBases);

  character.classState.primary.classId = 'other';
  character.classState.primary.subclassId = undefined;
  moduleState.modules = [];
  const writes = character.replaceCount;
  const runtime = manager.reconcileClassFeatureState();
  assert.deepEqual(runtime.profiles.map((profile) => profile.id), ['primary']);
  assert.equal(character.replaceCount, writes + 1);
});

test('reconcile creates no alternate-form base map or profile while preserving attached-profile state', () => {
  const { manager, character } = createHarness();
  manager.reconcileClassFeatureState();
  const companion = character.runtime.profiles.find((profile) => profile.id === 'companion-sheet') as CharacterProfile;
  companion.baseValues = { ...companion.baseValues, [CharacterScalarDefinition.TRAIT_STRENGTH.key]: 9 };
  character.runtime.profiles[0].baseValues = {
    ...character.runtime.profiles[0].baseValues,
    [CharacterScalarDefinition.TRAIT_STRENGTH.key]: -2,
    [CharacterScalarDefinition.COMBAT_EVASION.key]: 12,
    [CharacterScalarDefinition.COMBAT_PROFICIENCY.key]: 3,
  };
  const writes = character.replaceCount;

  const runtime = manager.reconcileClassFeatureState();
  const refreshedCompanion = runtime.profiles.find((profile) => profile.id === 'companion-sheet') as CharacterProfile;

  assert.equal(runtime.profiles.some((profile) => profile.kind === 'alternateForm'), false);
  assert.equal(refreshedCompanion.baseValues[CharacterScalarDefinition.TRAIT_STRENGTH.key], 9);
  assert.equal(character.replaceCount, writes);
  manager.reconcileClassFeatureState();
  assert.equal(character.replaceCount, writes);
});

test('attached-profile removal clears runtime actions without performing surgical cross-owner cleanup', () => {
  const { manager, character, enhancements, moduleState } = createHarness();
  manager.reconcileClassFeatureState();
  character.runtime.featureActionActivations = [
    { sourceKind: 'classFeature', sourceId: 'feature-form', actionId: 'form', profileId: 'companion-sheet', selectedOptionIds: ['x'] },
    { sourceKind: 'classFeature', sourceId: 'other', actionId: 'keep', profileId: 'primary', selectedOptionIds: ['y'] },
  ];
  character.runtime.featureActionUses = [
    { sourceKind: 'classFeature', sourceId: 'feature-form', actionId: 'form', profileId: 'companion-sheet', spentUses: 1 },
    { sourceKind: 'classFeature', sourceId: 'other', actionId: 'keep', profileId: 'primary', spentUses: 1 },
  ];
  enhancements.requests = [
    { id: 'request:form', profileId: 'companion-sheet' },
    { id: 'request:keep', profileId: 'primary' },
  ];
  enhancements.contributions = [
    {
      id: 'contribution:form', sourceKind: 'test', sourceId: 'form', profileId: 'companion-sheet',
      target: CharacterScalarDefinition.TRAIT_AGILITY.key, operation: 'add',
      amount: { kind: 'fixed', value: 1 }, duration: 'until_removed',
    },
    {
      id: 'contribution:keep', sourceKind: 'test', sourceId: 'keep', profileId: 'primary',
      target: CharacterScalarDefinition.TRAIT_AGILITY.key, operation: 'add',
      amount: { kind: 'fixed', value: 1 }, duration: 'until_removed',
    },
  ];
  character.classState.primary.classId = 'other';
  character.classState.primary.subclassId = undefined;
  moduleState.modules = [];

  const runtime = manager.reconcileClassFeatureState();

  assert.deepEqual(runtime.featureActionActivations.map((entry) => entry.actionId), ['keep']);
  assert.deepEqual(runtime.featureActionUses.map((entry) => entry.actionId), ['keep']);
  assert.deepEqual(enhancements.removedRequestIds, []);
  assert.deepEqual(enhancements.removedContributionIds, []);
  assert.deepEqual(enhancements.requests.map((entry) => entry.id), ['request:form', 'request:keep']);
  assert.deepEqual(enhancements.contributions.map((entry) => entry.id), ['contribution:form', 'contribution:keep']);
});

test('setup reads are pack-driven, tier-aware, defensive, and side-effect free', () => {
  const { manager, character } = createHarness();
  manager.reconcileClassFeatureState();
  const writes = character.replaceCount;
  const states = manager.getSetupStates();
  const companion = manager.getSetupState('companion-sheet');
  assert.equal(states.some((state) => state.profileKind === 'alternateForm'), false);
  assert.deepEqual(companion?.setupFields.map((field) => field.id), [
    'step-type:type',
    'step-name:value',
    'attack:description',
    'attack:damageType',
    'fixed:combat.evasion',
    'fixed:resource.max_stress',
    'fixed:combat.damage_die_size',
    'fixed:combat.attack_range_step',
  ]);
  assert.deepEqual(companion?.setupFields.filter((field) => field.readOnly).map((field) => ({
    label: field.label, value: field.value,
  })), [
    { label: 'Evasion', value: '10' },
    { label: 'Max Stress', value: '3' },
    { label: 'Damage Die Size', value: 'd6' },
    { label: 'Attack Range Step', value: 'Melee' },
  ]);
  assert.equal(companion?.setupComplete, false);
  assert.equal(character.replaceCount, writes);
});

test('attached-profile scalar-step rows and resolution are materialized only from exact active pack definitions', () => {
  const { manager, enhancements } = createHarness();
  manager.reconcileClassFeatureState();
  enhancements.requests = [{
    id: 'step:two', sourceKind: 'companion-training', sourceId: 'selection:two',
    profileId: 'companion-sheet', requestKind: 'scalar-step', targetDomain: 'scalars',
    status: 'resolved', resolution: { kind: 'scalar_step', choiceId: 'range' },
    boxId: 'box:two', optionId: 'training:vicious',
  }, {
    id: 'step:one', sourceKind: 'companion-training', sourceId: 'selection:one',
    profileId: 'companion-sheet', requestKind: 'scalar-step', targetDomain: 'scalars',
    status: 'pending', resolution: null, boxId: 'box:one', optionId: 'training:vicious',
  }, {
    id: 'other-profile', sourceKind: 'companion-training', sourceId: 'selection:other',
    profileId: 'primary', requestKind: 'scalar-step', targetDomain: 'scalars',
    status: 'pending', resolution: null, boxId: 'box:other', optionId: 'training:vicious',
  }, {
    id: 'intelligent', sourceKind: 'companion-training', sourceId: 'selection:intelligent',
    profileId: 'companion-sheet', requestKind: 'experience-bonus', targetDomain: 'experiences',
    status: 'pending', resolution: null, boxId: 'box:intelligent', optionId: 'training:intelligent',
  }];

  const rows = manager.getSetupState('companion-sheet')?.scalarStepRequests ?? [];
  assert.deepEqual(rows.map((row) => ({
    requestId: row.requestId, status: row.status, selectedChoiceId: row.selectedChoiceId,
    choiceIds: row.choices.map((choice) => choice.id),
  })), [{
    requestId: 'step:one', status: 'pending', selectedChoiceId: null,
    choiceIds: ['damage-die', 'range'],
  }, {
    requestId: 'step:two', status: 'resolved', selectedChoiceId: 'range',
    choiceIds: ['damage-die', 'range'],
  }]);
  assert.deepEqual(rows[0]?.choices.map((choice) => ({
    label: choice.label, currentLabel: choice.currentLabel, resultLabel: choice.resultLabel,
  })), [{ label: 'Damage die', currentLabel: 'd6', resultLabel: 'd8' }, {
    label: 'Range', currentLabel: 'Melee', resultLabel: 'Very Close',
  }]);

  assert.equal(manager.previewProfileScalarStepRequests('primary', []).length, 0);
  assert.throws(() => manager.previewProfileScalarStepRequests('companion-sheet', [
    { requestId: 'missing', choiceId: 'damage-die' },
  ]));
  const preview = manager.previewProfileScalarStepRequests('companion-sheet', [
    { requestId: 'step:one', choiceId: 'damage-die' },
    { requestId: 'step:two', choiceId: 'range' },
  ]);
  assert.equal(preview.find((row) => row.requestId === 'step:one')?.selectedChoiceId, 'damage-die');
  const draft = setupDraft(manager);
  draft.scalarStepChoices = [
    { requestId: 'step:one', choiceId: 'damage-die' },
    { requestId: 'step:two', choiceId: 'range' },
  ];
  const resolved = manager.saveProfileSetupDraft(draft);
  assert.equal(resolved.scalarStepRequests.find((row) => row.requestId === 'step:one')?.selectedChoiceId, 'damage-die');
  assert.equal(enhancements.scalarStepResolutions.length, 1);
  assert.deepEqual(enhancements.scalarStepResolutions[0], [{
    selections: [
      { requestId: 'step:one', choiceId: 'damage-die' },
      { requestId: 'step:two', choiceId: 'range' },
    ],
    source: { sourceKind: 'subclassFoundation', sourceId: 'beastbound' },
    profileId: 'companion-sheet', optionId: 'training:vicious',
    requestIds: ['step:one', 'step:two'],
    choices: [{
      id: 'damage-die', label: 'Damage die',
      target: CharacterScalarDefinition.COMBAT_DAMAGE_DIE_SIZE.key,
      catalogId: 'damage-die-size', direction: 1,
      catalogValues: [{ value: 6, label: 'd6' }, { value: 8, label: 'd8' }],
    }, {
      id: 'range', label: 'Range',
      target: CharacterScalarDefinition.COMBAT_ATTACK_RANGE_STEP.key,
      catalogId: 'attack-range-step', direction: 1,
      catalogValues: [{ value: 0, label: 'Melee' }, { value: 1, label: 'Very Close' }],
    }],
  }]);
});

test('profile setup and every scalar-step choice save as one compensated full draft', () => {
  const { manager, enhancements, character } = createHarness();
  manager.reconcileClassFeatureState();
  enhancements.requests = [{
    id: 'step:one', sourceKind: 'companion-training', sourceId: 'selection:one',
    profileId: 'companion-sheet', requestKind: 'scalar-step', targetDomain: 'scalars',
    status: 'pending', resolution: null, boxId: 'box:one', optionId: 'training:vicious',
  }];
  const before = manager.getSetupState('companion-sheet');
  const draft = setupDraft(manager);
  draft.scalarStepChoices = [{ requestId: 'step:one', choiceId: 'range' }];
  draft.setupValues['step-type:type'] = 'Draft Wolf';

  enhancements.failScalarStepResolution = true;
  assert.throws(() => manager.saveProfileSetupDraft(draft), /scalar-step resolution failed/iu);
  assert.deepEqual(manager.getSetupState('companion-sheet'), before);
  assert.equal(enhancements.scalarStepResolutions.length, 0);
  enhancements.failScalarStepResolution = false;
  const result = manager.saveProfileSetupDraft(draft);
  assert.equal(result.setupValues['step-type:type'], 'Draft Wolf');
  assert.equal(result.scalarStepRequests[0]?.selectedChoiceId, 'range');
  assert.equal(enhancements.scalarStepResolutions.length, 1);
});

test('class-feature events reconcile imported, rolled-back, and source-removed scalar-step batches without storms', () => {
  const { manager, enhancements, events, moduleState } = createHarness();
  manager.reconcileClassFeatureState();
  enhancements.requests = [{
    id: 'step:one', sourceKind: 'companion-training', sourceId: 'selection:one',
    profileId: 'companion-sheet', requestKind: 'scalar-step', targetDomain: 'scalars',
    status: 'resolved', resolution: { kind: 'scalar_step', choiceId: 'damage-die' },
    boxId: 'box:one', optionId: 'training:vicious',
  }];

  events.emit('derived-data:requests-changed', enhancements.getSnapshot());
  assert.equal(enhancements.scalarStepBatchReconciliations.length, 1);
  assert.equal((enhancements.scalarStepBatchReconciliations[0] ?? []).length, 1);

  enhancements.requests = [];
  events.emit('derived-data:requests-changed', enhancements.getSnapshot());
  assert.equal(enhancements.scalarStepBatchReconciliations.length, 2);
  assert.equal((enhancements.scalarStepBatchReconciliations[1] ?? []).length, 0);

  moduleState.modules = [];
  events.emit('pack:changed', {} as AppEvents['pack:changed']);
  assert.equal(enhancements.scalarStepBatchReconciliations.length, 3);
  assert.deepEqual(enhancements.scalarStepBatchReconciliations[2], []);
});

test('setup does not infer or copy Companion Experience fields from primary Experience counts', () => {
  const { manager, character } = createHarness();
  character.experiences.push({ id: 'three' });
  manager.reconcileClassFeatureState();

  const setup = manager.getSetupState('companion-sheet');
  assert.deepEqual(setup?.setupFields.filter((field) => field.id.startsWith('experiences:')), []);
  assert.deepEqual(manager.missingRequirementIds, ['runtime-profile.primary-class-setup']);
});

test('Companion Experiences are not copied into runtime-module setup fields', () => {
  const { manager } = createHarness();
  manager.reconcileClassFeatureState();

  assert.deepEqual(
    manager.getSetupState('companion-sheet')?.setupFields
      .filter((field) => field.id.startsWith('experiences:')),
    [],
  );
  assert.equal(manager.getSetupState('companion-sheet')?.setupComplete, false);
});

test('completion follows required class-profile setup while ignoring runtime option catalogs', () => {
  const { manager } = createHarness();
  manager.reconcileClassFeatureState();
  assert.deepEqual(manager.missingRequirementIds, ['runtime-profile.primary-class-setup']);
  assert.equal(manager.hasMissingInformation, true);

  manager.saveProfileSetupDraft(setupDraft(manager));
  const completedState = manager.getSetupState('companion-sheet');
  assert.equal(completedState?.setupComplete, true);
  assert.deepEqual(manager.missingRequirementIds, []);
  assert.equal(manager.hasMissingInformation, false);

});

test('completion maps incomplete attached-profile setup to its exact owning class slot', () => {
  const module = structuredClone(MODULES[1]) as Extract<ClassFeatureModuleDescriptor, { kind: 'subsystemSheet' }>;
  module.sourceOwnership = 'secondary';
  const { manager, character } = createHarness([module]);
  character.classState.secondary = {
    slot: 'secondary', source: 'multiclass', enabled: true, classId: 'ranger', subclassId: 'beastbound',
  };

  manager.reconcileClassFeatureState();

  assert.equal(manager.getSetupState('companion-sheet')?.sourceOwnership, 'secondary');
  assert.deepEqual(manager.missingRequirementIds, ['runtime-profile.secondary-class-setup']);
});

test('read-only pack facts cannot be persisted through the setup mutation boundary', () => {
  const { manager, character } = createHarness();
  manager.reconcileClassFeatureState();
  const writes = character.replaceCount;

  assert.throws(() => manager.saveProfileSetupDraft({
    ...setupDraft(manager),
    setupValues: { ...setupDraft(manager).setupValues, 'fixed:combat.evasion': '99' },
  }));
  assert.equal(character.replaceCount, writes);
  assert.equal(manager.getSetupState('companion-sheet')?.setupValues['fixed:combat.evasion'], undefined);
});

test('setup-state lookup returns null for a missing profile without persistence', () => {
  const { manager, character } = createHarness();
  assert.equal(manager.getSetupState('missing'), null);
  assert.equal(character.replaceCount, 0);
});

test('runtime mode modules are not exposed through attached-profile setup commands', () => {
  const { manager, character } = createHarness();
  manager.reconcileClassFeatureState();
  assert.throws(() => manager.saveProfileSetupDraft({ profileId: 'beast-options', setupValues: {} }));
  const writes = character.replaceCount;
  assert.throws(() => manager.saveProfileSetupDraft({ profileId: 'beast-options', setupValues: {} }));
  assert.equal(character.replaceCount, writes);
  assert.throws(() => manager.saveProfileSetupDraft({ profileId: 'missing', setupValues: {} }));
});

test('companion setup draft normalizes and persists canonical complete values', () => {
  const { manager, character } = createHarness();
  manager.reconcileClassFeatureState();
  const draft = setupDraft(manager);
  draft.setupValues['step-type:type'] = ' Wolf ';
  manager.saveProfileSetupDraft(draft);
  assert.equal(manager.getSetupState('companion-sheet')?.setupValues['step-type:type'], 'Wolf');
  const writes = character.replaceCount;
  manager.saveProfileSetupDraft({ ...draft, setupValues: { ...draft.setupValues, 'step-type:type': 'Wolf' } });
  assert.equal(character.replaceCount, writes);
});

test('explicit counter commands use exact attached-profile derived capacities and do not react to later capacity changes', () => {
  const { manager, character, derived } = createHarness();
  manager.reconcileClassFeatureState();
  const profile = manager.updateProfileCounter('companion-sheet', 'hope', 9);
  assert.equal(profile?.playState.hope, 6);
  assert.deepEqual(derived.reads.at(-1), {
    key: CharacterScalarDefinition.RESOURCE_MAX_HOPE.key,
    profileId: 'companion-sheet',
  });
  derived.values.set(
    `companion-sheet:${CharacterScalarDefinition.RESOURCE_MAX_HOPE.key}`,
    2,
  );
  const writes = character.replaceCount;
  manager.reconcileClassFeatureState();
  assert.equal(character.replaceCount, writes);
  assert.equal(character.runtime.profiles.find((entry) => entry.id === 'companion-sheet')?.playState.hope, 6);
  manager.updateProfileCounter('companion-sheet', 'hope', 1);
  assert.equal(character.runtime.profiles.find((entry) => entry.id === 'companion-sheet')?.playState.hope, 1);
});

test('each counter uses its generated capacity key while invalid and repeated commands are no-ops', () => {
  const { manager, character, derived } = createHarness();
  manager.reconcileClassFeatureState();
  const cases: Array<[CharacterProfileCounterKey, CharacterScalarKey]> = [
    ['markedHitPoints', CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key],
    ['markedStress', CharacterScalarDefinition.RESOURCE_MAX_STRESS.key],
    ['hope', CharacterScalarDefinition.RESOURCE_MAX_HOPE.key],
  ];
  for (const [counter, key] of cases) {
    manager.updateProfileCounter('primary', counter, 3);
    assert.deepEqual(derived.reads.at(-1), { key, profileId: 'primary' });
  }
  const writes = character.replaceCount;
  manager.updateProfileCounter('primary', 'hope', 3);
  assert.equal(character.replaceCount, writes);
  assert.equal(manager.updateProfileCounter('missing', 'hope', 1), null);
  assert.equal(manager.updateProfileCounter('primary', 'hope', Number.NaN), null);
  assert.equal(character.replaceCount, writes);
});

test('attached-profile owner reads preserve pack-backed capability rule associations and structured Stress', () => {
  const { manager, character } = createHarness();
  manager.reconcileClassFeatureState();
  manager.updateProfileCounter('companion-sheet', 'markedStress', 6);
  const models = manager.getAttachedProfileReadModels();
  assert.equal(models.length, 1);
  assert.deepEqual(models[0]?.counters.map((counter) => ({
    id: counter.id, value: counter.value, maximum: counter.maximum, unavailable: counter.unavailable,
  })), [{ id: 'profile-stress', value: 6, maximum: 6, unavailable: true }]);
  assert.equal(models[0]?.available, false);
  assert.equal(models[0]?.attack?.damage, 'd6');
  assert.deepEqual(models[0]?.attack?.ruleSectionIds, ['attack-rule']);
  assert.deepEqual(models[0]?.experiences?.ruleSectionIds, ['experience-rule']);
  assert.deepEqual(models[0]?.stress?.recoveryRules, ['Clear Stress.']);
  assert.deepEqual(models[0]?.rules.map((rule) => rule.id), ['step-type', 'step-name', 'experience-rule', 'attack-rule']);
  models[0]!.setupValues['step-type:type'] = 'mutated';
  assert.notEqual(character.runtime.profiles[1]?.progression.setupValues?.['step-type:type'], 'mutated');
});

test('attached-profile counter recovery is pack-driven, bounded, atomic, and silent for ineligible triggers', () => {
  const { manager, character, events, moduleState } = createHarness();
  manager.reconcileClassFeatureState();
  manager.updateProfileCounter('companion-sheet', 'markedStress', 6);
  character.onReplace = (state) => events.publishCharacterChanged(state);
  const recoveryWrites = character.replaceCount;
  manager.recoverAttachedProfileCounters('long_rest_start');
  assert.equal(character.runtime.profiles[1]?.playState.markedStress, 5);
  assert.equal(character.replaceCount, recoveryWrites + 1);
  assert.equal(events.characterChangedCount, 1);
  const writes = character.replaceCount;
  manager.recoverAttachedProfileCounters('long_rest_start');
  assert.equal(character.replaceCount, writes);
  assert.equal(events.characterChangedCount, 1);
  manager.recoverAttachedProfileCounters('primary_downtime_stress_cleared', 3);
  assert.equal(character.runtime.profiles[1]?.playState.markedStress, 2);
  assert.throws(() => manager.recoverAttachedProfileCounters('open' as never), /trigger is invalid/iu);
  assert.throws(() => manager.recoverAttachedProfileCounters('primary_downtime_stress_cleared', -1), /amount is invalid/iu);
  moduleState.modules = [];
  const missingWrites = character.replaceCount;
  assert.deepEqual(manager.recoverAttachedProfileCounters('primary_downtime_stress_cleared', 1), []);
  assert.equal(character.replaceCount, missingWrites);
});

test('multi-profile recovery rolls back earlier profiles after a later write failure without event storms', () => {
  const first = structuredClone(MODULES[1]) as Extract<ClassFeatureModuleDescriptor, { kind: 'subsystemSheet' }>;
  const second = structuredClone(first);
  second.id = 'companion-sheet-2';
  second.sourceOwnership = 'secondary';
  const { manager, character, derived, events } = createHarness([first, second]);
  derived.values.set(`companion-sheet-2:${CharacterScalarDefinition.RESOURCE_MAX_STRESS.key}`, 6);
  character.classState.secondary = {
    slot: 'secondary', source: 'multiclass', enabled: true, classId: 'ranger', subclassId: 'beastbound',
  };
  manager.reconcileClassFeatureState();
  manager.updateProfileCounter('companion-sheet', 'markedStress', 6);
  manager.updateProfileCounter('companion-sheet-2', 'markedStress', 6);
  character.onReplace = (state) => events.publishCharacterChanged(state);
  const before = character.replaceCount;
  character.failRuntimePersistenceAt.add(before + 2);

  assert.throws(() => manager.recoverAttachedProfileCounters('long_rest_start'), /persistence failed/iu);
  assert.equal(character.runtime.profiles.find((profile) => profile.id === 'companion-sheet')?.playState.markedStress, 6);
  assert.equal(character.runtime.profiles.find((profile) => profile.id === 'companion-sheet-2')?.playState.markedStress, 6);
  assert.equal(character.replaceCount, before + 3);
  assert.equal(events.characterChangedCount, 2);
});

test('attached-profile recovery persistence failure preserves the exact prior counter state', () => {
  const { manager, character } = createHarness();
  manager.reconcileClassFeatureState();
  manager.updateProfileCounter('companion-sheet', 'markedStress', 6);
  character.failRuntimePersistence = true;
  assert.throws(() => manager.recoverAttachedProfileCounters('long_rest_start'), /persistence failed/iu);
  assert.equal(character.runtime.profiles[1]?.playState.markedStress, 6);
});

test('gold commands normalize values, preserve no-ops, and never query derived capacities', () => {
  const { manager, character, derived } = createHarness();
  manager.updateProfileGold('primary', 4.9);
  assert.equal(manager.getPrimaryProfilePlayState().goldHandfuls, 4);
  manager.adjustProfileGold('primary', -2);
  assert.equal(manager.getPrimaryProfilePlayState().goldHandfuls, 2);
  manager.replacePrimaryStartingGold(1, 3);
  assert.equal(manager.getPrimaryProfilePlayState().goldHandfuls, 4);
  const writes = character.replaceCount;
  manager.updateProfileGoldHandfuls('primary', 4);
  assert.equal(character.replaceCount, writes);
  assert.equal(manager.updateProfileGold('missing', 1), null);
  assert.deepEqual(derived.reads, []);
});

test('unchanged starting-gold replacement suppresses persistence and owner event work', () => {
  const { manager, character } = createHarness();
  let ownerEventCount = 0;
  character.onReplace = () => {
    ownerEventCount += 1;
  };

  const profile = manager.replacePrimaryStartingGold(2, 2);
  assert.equal(profile?.playState.goldHandfuls, 0);
  assert.equal(character.replaceCount, 0);
  assert.equal(ownerEventCount, 0);
});

test('zero gold adjustment suppresses persistence and owner event work', () => {
  const { manager, character } = createHarness();
  let ownerEventCount = 0;
  character.onReplace = () => {
    ownerEventCount += 1;
  };

  const profile = manager.adjustProfileGold('primary', 0);
  assert.equal(profile?.playState.goldHandfuls, 0);
  assert.equal(character.replaceCount, 0);
  assert.equal(ownerEventCount, 0);
});

test('character and pack events reconcile once without feedback storms', () => {
  const { manager, character, events } = createHarness();
  character.onReplace = () => events.emit('character:changed');
  events.emit('pack:changed');
  assert.equal(character.replaceCount, 1);
  events.emit('character:changed');
  assert.equal(character.replaceCount, 1);
  assert.equal(manager.reconcileClassFeatureState().profiles.length, 2);
});

test('missing primary or module data is rejected or cleaned without fallback profiles', () => {
  const { manager, character } = createHarness([]);
  assert.deepEqual(manager.reconcileClassFeatureState().profiles.map((profile) => profile.id), ['primary']);
  character.runtime.profiles = [];
  assert.throws(() => manager.getPrimaryProfilePlayState(), /primary character profile/i);
  assert.throws(() => manager.reconcileClassFeatureState(), /primary character profile/i);
});

test('invalid gold commands are rejected without writes', () => {
  const { manager, character } = createHarness();
  assert.equal(manager.replacePrimaryStartingGold(Number.NaN, 1), null);
  assert.equal(manager.replacePrimaryStartingGold(1, Number.NaN), null);
  assert.equal(manager.adjustProfileGold('primary', Number.POSITIVE_INFINITY), null);
  assert.equal(manager.updateProfileGoldHandfuls('primary', Number.NaN), null);
  assert.equal(character.replaceCount, 0);
});

test('typed module descriptors preserve primary, secondary, and acquired source ownership', () => {
  const reference = (
    id: string,
    sourceOwnership: 'primary' | 'secondary' | 'acquiredSubclassCard',
    sourceKind: 'classFeature' | 'subclassFoundation' | 'subclassCard',
  ): ClassFeatureModuleDescriptor => ({
    id, kind: 'reference', name: id, text: 'Reference.', sourceOwnership,
    sourceLink: { sourceKind, sourceId: `${id}:source`, referenceText: id, externalSectionId: id },
    profile: { profileKind: 'reference', defaultLabel: id, baseValues: {} },
  });
  const { manager, character } = createHarness([
    reference('primary-module', 'primary', 'classFeature'),
    reference('secondary-module', 'secondary', 'subclassFoundation'),
    reference('card-module', 'acquiredSubclassCard', 'subclassCard'),
  ]);
  character.classState.secondary = {
    slot: 'secondary', source: 'multiclass', enabled: true, classId: 'wizard', subclassId: 'school',
  };

  const runtime = manager.reconcileClassFeatureState();
  assert.deepEqual(runtime.profiles.map((profile) => profile.id), [
    'primary', 'primary-module', 'secondary-module', 'card-module',
  ]);
  assert.equal(manager.getSetupState('primary-module')?.sourceKind, 'class');
  assert.equal(manager.getSetupState('secondary-module')?.sourceKind, 'subclass');
  assert.equal(manager.getSetupState('card-module')?.sourceKind, 'subclassCard');

  character.classState.primary = { slot: 'primary', source: 'base', classId: 'druid' };
  const fallbackHarness = createHarness([
    reference('fallback-module', 'primary', 'subclassFoundation'),
  ]);
  fallbackHarness.character.classState = structuredClone(character.classState);
  fallbackHarness.manager.reconcileClassFeatureState();
  assert.equal(fallbackHarness.manager.getSetupState('fallback-module')?.sourceKind, 'subclassFoundation');

  fallbackHarness.character.runtime.profiles[1].kind = 'companion';
  fallbackHarness.manager.reconcileClassFeatureState();
  assert.equal(fallbackHarness.character.runtime.profiles[1].kind, 'reference');
  assert.deepEqual(fallbackHarness.character.runtime.profiles[1].progression, {
    selectedOptionIds: [], resolvedRequestIds: [], contributionIds: [],
  });
});

test('sparse subsystem metadata remains generic without synthesizing setup fields from prose', () => {
  const module: ClassFeatureModuleDescriptor = {
    id: 'sparse-sheet', kind: 'subsystemSheet', name: 'Sparse Sheet', text: 'Record the remaining setup.',
    sourceOwnership: 'primary',
    sourceLink: {
      sourceKind: 'classFeature', sourceId: 'feature', referenceText: 'Sparse', externalSectionId: 'sparse-sheet',
    },
    profile: { profileKind: 'companion', defaultLabel: 'Sparse Sheet', baseValues: {} },
    sections: [{ id: 'unrelated', kind: 'overview', name: 'Overview', text: 'Read this.' }],
    setupFields: [],
    setupGuidance: null, experiences: null, attack: null, stress: null,
    levelUpOptions: [{
      id: 'untiered', name: 'Untiered', text: 'Untiered.', maxSelections: 1,
      enhancements: [], enhancementRequestTemplates: [], choice: null, runtimeActions: [],
    }],
    trainingAllowance: null, valueCatalogs: [], counterPolicies: [],
  };
  const { manager, character } = createHarness([module]);
  character.level = 8;
  manager.reconcileClassFeatureState();

  const setup = manager.getSetupState('sparse-sheet');
  assert.equal(setup?.label, 'Sparse Sheet');
  assert.deepEqual(setup?.setupFields, []);
});

test('generic subsystem setup fields use typed pack labels without parsing wording', () => {
  const module = (id: string, label: string): ClassFeatureModuleDescriptor => ({
    id, kind: 'subsystemSheet', name: id, text: 'Setup.', sourceOwnership: 'primary',
    sourceLink: { sourceKind: 'classFeature', sourceId: 'feature', referenceText: id, externalSectionId: id },
    profile: { profileKind: 'companion', defaultLabel: id, baseValues: {} },
    sections: [{ id, kind: 'setupStep', name: label, text: label }],
    setupFields: [{ id: `${id}:type`, label, inputKind: 'text', required: true, options: [] }],
    setupGuidance: null, experiences: null, attack: null, stress: null, levelUpOptions: [], trainingAllowance: null,
    valueCatalogs: [], counterPolicies: [],
  });
  const { manager } = createHarness([
    module('creature-sheet', 'Creature Type'),
    module('animal-sheet', 'What kind of animal?'),
  ]);
  manager.reconcileClassFeatureState();

  assert.equal(manager.getSetupState('creature-sheet')?.setupFields[0].label, 'Creature Type');
  assert.equal(manager.getSetupState('animal-sheet')?.setupFields[0].label, 'What kind of animal?');
});

test('custom-form template cloning stores only pack references, composition, and cosmetics', () => {
  const module = structuredClone(MODULES[0]) as Extract<ClassFeatureModuleDescriptor, { kind: 'optionCatalog' }>;
  const scout = module.options.find((option) => option.id === 'form:scout');
  assert.ok(scout);
  scout.examples = ['Wolf'];
  const { manager, character } = createHarness([module]);
  character.level = 8;
  manager.reconcileClassFeatureState();

  assert.equal(manager.cloneAlternateFormTemplate('missing', { templateId: 'form:scout' }), null);
  assert.equal(manager.cloneAlternateFormTemplate('beast-options', null as never), null);
  assert.equal(manager.cloneAlternateFormTemplate('beast-options', {
    templateId: 'form:scout', extra: true,
  } as never), null);
  assert.equal(manager.cloneAlternateFormTemplate('beast-options', {
    templateId: 'form:evolved', componentTemplateIds: ['form:scout', 'form:scout'],
  }), null);

  const fixed = manager.cloneAlternateFormTemplate('beast-options', { templateId: 'form:scout' });
  assert.deepEqual(fixed, { templateId: 'form:scout', composition: null, customization: {} });
  const evolved = phase5b(manager).cloneAlternateFormTemplate('beast-options', {
    templateId: 'form:evolved', componentTemplateIds: ['form:scout'],
  });
  assert.deepEqual(evolved, {
    templateId: 'form:evolved',
    composition: { componentTemplateIds: ['form:scout'], advantageIds: [], featureSelections: [] },
    customization: {},
  });

  const hybrid = phase5b(manager).cloneAlternateFormTemplate('beast-options', {
    templateId: 'form:hybrid', componentTemplateIds: ['form:scout', 'form:brute'],
    advantageIds: ['quick', 'strong'],
    featureSelections: [{ componentTemplateId: 'form:scout', featureId: 'scout-feature' }],
  });
  assert.deepEqual(hybrid?.composition, {
    componentTemplateIds: ['form:scout', 'form:brute'],
    advantageIds: ['quick', 'strong'],
    featureSelections: [{ componentTemplateId: 'form:scout', featureId: 'scout-feature' }],
  });
});

test('hybrid feature selections are source-qualified and resolved without ambiguous local ids', () => {
  const module = structuredClone(MODULES[0]) as Extract<ClassFeatureModuleDescriptor, { kind: 'optionCatalog' }>;
  const brute = module.options.find((option) => option.id === 'form:brute');
  assert.ok(brute);
  brute.features = [{ id: 'scout-feature', name: 'Brute Feature', text: 'Only the brute source.', enhancements: [] }];
  const { manager, character } = createHarness([module]);
  character.level = 8;
  manager.reconcileClassFeatureState();

  const draft = manager.cloneAlternateFormTemplate('beast-options', {
    templateId: 'form:hybrid',
    componentTemplateIds: ['form:scout', 'form:brute'],
    advantageIds: ['quick', 'strong'],
    featureSelections: [{ componentTemplateId: 'form:brute', featureId: 'scout-feature' }],
  });
  assert.ok(draft);
  const saved = manager.createAlternateForm('beast-options', draft);
  assert.ok(saved);
  manager.activateAlternateForm({
    moduleId: 'beast-options', formId: saved.id, activationModeId: 'standard',
  });
  assert.deepEqual(
    manager.getAlternateFormReadModel('beast-options')?.active?.features.map((feature) => feature.name),
    ['Brute Feature'],
  );
});

test('Evolved active mechanics omit configuration prose and meta examples', () => {
  const module = structuredClone(MODULES[0]) as Extract<ClassFeatureModuleDescriptor, { kind: 'optionCatalog' }>;
  const evolved = module.options.find((option) => option.id === 'form:evolved');
  const scout = module.options.find((option) => option.id === 'form:scout');
  assert.ok(evolved && scout);
  evolved.examples = ['Upgraded Tier 1 Options'];
  evolved.features = [{ id: 'evolved', name: 'Evolved', text: 'Pick an eligible source option.', enhancements: [] }];
  scout.examples = ['Wolf'];
  const { manager, character } = createHarness([module]);
  character.level = 8;
  manager.reconcileClassFeatureState();
  const draft = manager.cloneAlternateFormTemplate('beast-options', {
    templateId: 'form:evolved', componentTemplateIds: ['form:scout'],
  });
  assert.ok(draft);
  const saved = manager.createAlternateForm('beast-options', draft);
  assert.ok(saved);
  manager.activateAlternateForm({ moduleId: 'beast-options', formId: saved.id, activationModeId: 'standard' });
  const active = manager.getAlternateFormReadModel('beast-options')?.active;
  assert.deepEqual(active?.examples, ['Wolf']);
  assert.equal(active?.features.some((feature) => feature.id === 'evolved'), false);
});

test('class Hope activation modes require primary-class ownership', () => {
  const { manager, character } = createHarness();
  character.classState = {
    primary: { slot: 'primary', source: 'base', classId: 'warrior' },
    secondary: { slot: 'secondary', source: 'multiclass', enabled: true, classId: 'druid' },
  };
  manager.reconcileClassFeatureState();

  assert.deepEqual(
    manager.getAlternateFormReadModel('beast-options')?.activationModes.map((mode) => mode.id),
    ['standard'],
  );
});

test('draft read models resolve pack mechanics without persistence, events, costs, or enhancement writes', () => {
  const { manager, character, enhancements } = createHarness();
  manager.reconcileClassFeatureState();
  const input = manager.cloneAlternateFormTemplate('beast-options', { templateId: 'form:scout' });
  assert.ok(input);
  const writes = character.replaceCount;
  const reconciliations = enhancements.reconciliations.length;

  const valid = manager.getAlternateFormDraftReadModel('beast-options', {
    ...input,
    customization: { name: 'Shadow Wolf', appearance: 'Silver markings' },
  });
  assert.equal(valid?.detail?.title, 'Shadow Wolf');
  assert.equal(valid?.attack?.damage, 'd4');
  valid!.customization.name = 'Mutated caller';
  assert.equal(character.replaceCount, writes);
  assert.equal(enhancements.reconciliations.length, reconciliations);
  assert.equal(manager.getAlternateFormDraftReadModel('missing', input), null);
  assert.equal(manager.getAlternateFormDraftReadModel('beast-options', {
    ...input, extra: true,
  } as never), null);
  const unavailable = manager.getAlternateFormDraftReadModel('beast-options', {
    templateId: 'form:brute', composition: null, customization: {},
  });
  assert.equal(unavailable?.available, false);
  assert.match(unavailable?.unavailableReason ?? '', /Tier 2/i);
  const missing = manager.getAlternateFormDraftReadModel('beast-options', {
    templateId: 'form:missing', composition: null, customization: {},
  });
  assert.equal(missing?.available, false);
  assert.match(missing?.unavailableReason ?? '', /missing/i);
});

test('custom-form saves are strict, defensive, tier-aware, and pack-authoritative', () => {
  const { manager, character, moduleState } = createHarness();
  manager.reconcileClassFeatureState();
  const draft = manager.cloneAlternateFormTemplate('beast-options', { templateId: 'form:scout' });
  assert.ok(draft);
  draft.customization = {
    name: 'Shadow Wolf', appearance: 'Silver markings', notes: 'Protect the pack.',
    attackDescription: 'A silver-fanged bite.',
  };
  const created = manager.createAlternateForm('beast-options', draft);
  assert.ok(created);
  assert.match(created.id, /^alternate-form:/);
  draft.customization.name = 'Mutated caller';
  assert.equal(manager.getAlternateForms('beast-options').forms[0]?.customization.name, 'Shadow Wolf');

  const canonicalInput = { templateId: created.templateId, composition: created.composition, customization: created.customization };
  const invalidInputs: unknown[] = [
    { ...canonicalInput, templateId: '' },
    { ...canonicalInput, customization: { ...canonicalInput.customization, name: 4 } },
    { ...canonicalInput, composition: { componentTemplateIds: ['form:scout'], advantageIds: [], featureSelections: [] } },
    { ...canonicalInput, trait: { key: 'trait.unknown', bonus: 1 } },
    { ...canonicalInput, evasionBonus: 9 },
    { ...canonicalInput, attack: {} },
    { ...canonicalInput, features: [] },
    { ...canonicalInput, additionalActivationCosts: [{ resource: 'hope', operation: 'mark', amount: 1 }] },
    { ...canonicalInput, enhancements: [] },
    { ...canonicalInput, extra: true },
  ];
  const writes = character.replaceCount;
  for (const input of invalidInputs) {
    assert.equal(manager.createAlternateForm('beast-options', input as Phase5BCustomFormInput), null);
  }
  assert.equal(character.replaceCount, writes);

  const runtimeModule = moduleState.modules[0] as Extract<ClassFeatureModuleDescriptor, { kind: 'optionCatalog' }>;
  const scout = runtimeModule.options.find((option) => option.id === 'form:scout');
  assert.ok(scout?.attack);
  scout.attack.damage = 'd10+3';
  phase4(manager).activateAlternateForm({
    moduleId: 'beast-options', presetId: created.id, activationModeId: 'standard',
  });
  assert.equal(manager.getAlternateFormReadModel('beast-options')?.active?.label, 'Shadow Wolf');
  assert.equal(
    manager.getAlternateFormReadModel('beast-options')?.active?.attackDescription,
    'A silver-fanged bite.',
  );
  assert.equal(manager.getAlternateFormReadModel('beast-options')?.active?.attack?.damage, 'd10+3');
  runtimeModule.options = [];
  manager.reconcileClassFeatureState();
  const missing = manager.getAlternateForms('beast-options').forms[0];
  assert.equal(missing?.available, false);
  assert.match(missing?.unavailableReason ?? '', /missing/i);
});

test('custom-form inactive edit/delete and new Save & Transform use only the canonical public lifecycle', () => {
  const { manager } = createHarness();
  manager.reconcileClassFeatureState();
  const draft = manager.cloneAlternateFormTemplate('beast-options', { templateId: 'form:scout' });
  assert.ok(draft);
  const created = manager.createAlternateForm('beast-options', draft);
  assert.ok(created);
  const updated = manager.updateAlternateForm('beast-options', created.id, {
    ...draft, customization: { name: 'Grey Wolf' },
  });
  assert.equal(updated?.customization.name, 'Grey Wolf');
  assert.equal(manager.deleteAlternateForm('beast-options', created.id), true);
  assert.equal(manager.getAlternateForms('beast-options').forms.length, 0);
  const transformed = manager.saveAndTransformAlternateForm({
    moduleId: 'beast-options', form: draft, activationModeId: 'standard',
  });
  assert.match(transformed.active?.formId ?? '', /^alternate-form:/);
  assert.throws(() => manager.saveAndTransformAlternateForm({
    moduleId: 'beast-options', form: draft, activationModeId: 'standard', extra: true,
  } as never), /unsupported fields/i);
});

test('Save & Transform atomically saves cosmetics, charges pack costs, and compensates failure', () => {
  const { manager, character, enhancements, derived } = createHarness();
  manager.reconcileClassFeatureState();
  const draft = phase5b(manager).cloneAlternateFormTemplate('beast-options', { templateId: 'form:scout' });
  assert.ok(draft);
  const created = phase5b(manager).createAlternateForm('beast-options', draft);
  assert.ok(created);
  phase4(manager).activateAlternateForm({
    moduleId: 'beast-options', presetId: created.id, activationModeId: 'standard',
  });
  const edited = { ...structuredClone(draft), customization: { name: 'Greater Wolf' } };
  const writes = character.replaceCount;
  const reconciliations = enhancements.reconciliations.length;

  phase5b(manager).saveAndTransformAlternateForm({
    moduleId: 'beast-options', formId: created.id, form: edited, activationModeId: 'standard',
  });
  assert.equal(character.replaceCount, writes + 1);
  assert.equal(enhancements.reconciliations.length, reconciliations + 1);
  assert.equal(character.runtime.profiles[0].playState.markedStress, 2);
  assert.equal(manager.getAlternateForms('beast-options').forms[0]?.customization.name, 'Greater Wolf');
  assert.equal(
    enhancements.getContributionsBySource('runtime-mode', 'alternateForm')
      .filter((entry) => 'target' in entry && entry.target === CharacterScalarDefinition.TRAIT_AGILITY.key)
      .reduce((total, entry) => total + entry.amount.value, 0),
    1,
  );
  assert.equal(manager.updateAlternateForm('beast-options', created.id, {
    ...edited, customization: { name: 'Bypass' },
  }), null);

  const before = structuredClone(character.runtime);
  derived.values.set(`primary:${CharacterScalarDefinition.RESOURCE_MAX_STRESS.key}`, 20);
  enhancements.failReconciliation = true;
  assert.throws(() => phase5b(manager).saveAndTransformAlternateForm({
    moduleId: 'beast-options', formId: created.id,
    form: { ...edited, customization: { name: 'Failed edit' } },
    activationModeId: 'standard',
  }), /reconciliation failed/i);
  assert.deepEqual(character.runtime, before);
  assert.equal(manager.getAlternateForms('beast-options').forms[0]?.customization.name, 'Greater Wolf');
});

test('alternate-form preset commands persist only validated player choices through the profile owner', () => {
  const { manager, character } = createHarness();
  manager.reconcileClassFeatureState();

  const created = manager.createAlternateFormPreset('beast-options', {
    label: ' Shadow Wolf ',
    description: ' Silver markings ',
    notes: ' Player reminder ',
    optionId: 'form:scout',
    componentOptionIds: [],
    advantageIds: [],
    featureSelections: [],
  });

  assert.equal(created?.label, 'Shadow Wolf');
  assert.equal(created?.description, 'Silver markings');
  assert.equal(created?.notes, 'Player reminder');
  assert.equal(created?.available, true);
  assert.deepEqual(manager.getAlternateFormPresets('beast-options').presets.map((preset) => preset.id), [created?.id]);
  assert.equal(character.replaceCount, 2);
});

test('alternate-form preset validation enforces ownership, tier, uniqueness, and composition counts', () => {
  const { manager, character } = createHarness();
  manager.reconcileClassFeatureState();
  const fixedInput = {
    label: 'Wolf', optionId: 'form:scout',
    componentOptionIds: [], advantageIds: [], featureSelections: [],
  };
  const writes = character.replaceCount;
  assert.equal(manager.createAlternateFormPreset('missing', fixedInput), null);
  assert.equal(manager.createAlternateFormPreset('companion-sheet', fixedInput), null);
  assert.equal(manager.createAlternateFormPreset('beast-options', { ...fixedInput, optionId: 'missing' }), null);
  assert.equal(manager.createAlternateFormPreset('beast-options', { ...fixedInput, optionId: 'form:brute' }), null);
  assert.equal(manager.createAlternateFormPreset('beast-options', { ...fixedInput, componentOptionIds: ['form:scout'] }), null);
  assert.equal(manager.createAlternateFormPreset('beast-options', {
    ...fixedInput, advantageIds: ['quick', 'quick'],
  }), null);
  assert.equal(manager.createAlternateFormPreset('beast-options', {
    ...fixedInput, extra: 'unsupported',
  } as typeof fixedInput), null);
  assert.equal(character.replaceCount, writes);

  character.level = 5;
  const evolved = manager.createAlternateFormPreset('beast-options', {
    label: 'Evolved Wolf', optionId: 'form:evolved',
    componentOptionIds: ['form:scout'], advantageIds: [], featureSelections: [],
  });
  assert.equal(evolved?.available, true);
  assert.equal(manager.createAlternateFormPreset('beast-options', {
    label: 'Bad Evolved', optionId: 'form:evolved',
    componentOptionIds: ['form:evolved'], advantageIds: [], featureSelections: [],
  }), null);

  character.level = 8;
  const hybrid = manager.createAlternateFormPreset('beast-options', {
    label: 'Swift Brute', optionId: 'form:hybrid',
    componentOptionIds: ['form:scout', 'form:brute'],
    advantageIds: ['quick', 'strong'],
    featureSelections: [{ componentTemplateId: 'form:scout', featureId: 'scout-feature' }],
  });
  assert.equal(hybrid?.available, true);
  assert.equal(manager.createAlternateFormPreset('beast-options', {
    label: 'Bad Hybrid', optionId: 'form:hybrid',
    componentOptionIds: ['form:scout', 'form:brute'],
    advantageIds: ['quick'],
    featureSelections: [{ componentTemplateId: 'form:scout', featureId: 'missing' }],
  }), null);
});

test('fixed activation validates first, spends one pack-authored cost, and materializes one exact source batch', () => {
  const { manager, character, enhancements } = createHarness();
  manager.reconcileClassFeatureState();
  const input = {
    label: 'Wolf', optionId: 'form:scout',
    componentOptionIds: [], advantageIds: [], featureSelections: [],
  };
  const first = manager.createAlternateFormPreset('beast-options', input);
  const second = manager.createAlternateFormPreset('beast-options', input);
  assert.notEqual(first?.id, second?.id);
  enhancements.contributions.push({
    id: 'preexisting', sourceKind: 'runtime-feature-action', sourceId: 'spell', profileId: 'primary',
    target: CharacterScalarDefinition.TRAIT_PRESENCE.key, operation: 'add',
    amount: { kind: 'fixed', value: 1 }, duration: 'until_long_rest',
  });
  const writes = character.replaceCount;
  phase4(manager).activateAlternateForm({
    moduleId: 'beast-options', presetId: first?.id ?? '', activationModeId: 'standard',
  });

  assert.equal(character.replaceCount, writes + 1);
  assert.equal(character.runtime.profiles[0].playState.markedStress, 1);
  assert.deepEqual(character.runtime.activeModes, [{
    kind: 'alternateForm', moduleId: 'beast-options', savedAlternateFormId: first?.id,
    activationModeId: 'standard', inputSelections: [],
  }]);
  assert.equal(enhancements.reconciliations.length, 1);
  assert.equal(enhancements.reconciliations[0].sourceKind, 'runtime-mode');
  assert.equal(enhancements.reconciliations[0].sourceId, 'alternateForm');
  assert.equal(enhancements.reconciliations[0].contributions.every((entry) => entry.profileId === 'primary'), true);
  assert.equal(enhancements.contributions.some((entry) => entry.id === 'preexisting'), true);

  const active = phase4(manager).getAlternateFormReadModel('beast-options')?.active;
  assert.equal(active?.presetId, first?.id);
  assert.equal(active?.traits.find((trait) => trait.key === CharacterScalarDefinition.TRAIT_AGILITY.key)?.value, 1);
  assert.equal(active?.evasion, 10);
  assert.equal(active?.attack?.damage, 'd4');
  assert.deepEqual(active?.advantages, ['quick', 'keen']);
  assert.deepEqual(active?.features.map((feature) => feature.id), ['scout-feature']);
  assert.deepEqual(active?.examples, []);

  assert.throws(() => phase4(manager).activateAlternateForm({
    moduleId: 'beast-options', presetId: second?.id ?? '', activationModeId: 'standard',
  }), /already active/i);
});

test('alternate-form owner resolves source-relative templates before the exact enhancement boundary', () => {
  const { manager, enhancements } = createHarness();
  manager.reconcileClassFeatureState();
  const form = manager.cloneAlternateFormTemplate('beast-options', { templateId: 'form:scout' });
  assert.ok(form);

  manager.saveAndTransformAlternateForm({
    moduleId: 'beast-options', form, activationModeId: 'standard',
  });

  assert.equal(enhancements.materializations.length, 1);
  assert.equal(enhancements.materializations[0]?.source.profileId, 'primary');
  assert.doesNotMatch(JSON.stringify(enhancements.materializations[0]?.records), /sourceProfile/);
});

test('primary runtime-mode contributions compose with signed bases, armor effects, and later base edits exactly once', () => {
  const modules = structuredClone(MODULES);
  const formModule = modules.find((entry) => entry.id === 'beast-options');
  assert.ok(formModule?.kind === 'optionCatalog');
  const scout = formModule.options.find((entry) => entry.id === 'form:scout');
  assert.ok(scout);
  scout.enhancements.push({
    id: 'scout-threshold', duration: { kind: 'persistent' }, profile: { scope: 'primary' },
    effects: [{
      type: 'modifier', target: CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key,
      operation: 'add', amount: { kind: 'fixed', value: 3 },
    }],
  });
  const { manager, derived, enhancements } = createHarness(modules);
  manager.reconcileClassFeatureState();
  derived.values.set(`primary:${CharacterScalarDefinition.TRAIT_AGILITY.key}`, -2);
  derived.values.set(`primary:${CharacterScalarDefinition.TRAIT_STRENGTH.key}`, 0);
  derived.values.set(`primary:${CharacterScalarDefinition.TRAIT_FINESSE.key}`, 3);
  derived.values.set(`primary:${CharacterScalarDefinition.COMBAT_EVASION.key}`, 8);
  derived.values.set(`primary:${CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key}`, 10);
  enhancements.contributions.push({
    id: 'armor-threshold', sourceKind: 'equipment:armor', sourceId: 'plate', profileId: 'primary',
    target: CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key, operation: 'add',
    amount: { kind: 'fixed', value: 2 }, duration: 'until_removed',
  });
  const form = manager.createAlternateFormPreset('beast-options', {
    label: 'Scout', optionId: 'form:scout', componentOptionIds: [], advantageIds: [], featureSelections: [],
  });
  phase4(manager).activateAlternateForm({
    moduleId: 'beast-options', presetId: form?.id ?? '', activationModeId: 'standard',
  });

  const active = phase4(manager).getAlternateFormReadModel('beast-options')?.active;
  assert.equal(active?.traits.find((entry) => entry.key === CharacterScalarDefinition.TRAIT_AGILITY.key)?.value, -1);
  assert.equal(active?.traits.find((entry) => entry.key === CharacterScalarDefinition.TRAIT_STRENGTH.key)?.value, 0);
  assert.equal(active?.traits.find((entry) => entry.key === CharacterScalarDefinition.TRAIT_FINESSE.key)?.value, 3);
  assert.equal(active?.evasion, 10);
  assert.equal(derived.getDerivedScalarValue(CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key), 15);
  assert.equal(enhancements.contributions.filter((entry) => (
    'target' in entry && entry.target === CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key
  )).length, 2);

  derived.values.set(`primary:${CharacterScalarDefinition.TRAIT_AGILITY.key}`, 4);
  derived.values.set(`primary:${CharacterScalarDefinition.COMBAT_EVASION.key}`, 9);
  const refreshed = phase4(manager).getAlternateFormReadModel('beast-options')?.active;
  assert.equal(refreshed?.traits.find((entry) => entry.key === CharacterScalarDefinition.TRAIT_AGILITY.key)?.value, 5);
  assert.equal(refreshed?.evasion, 11);
});

test('alternate-form reads list tier eligibility and owned activation inputs defensively without writes', () => {
  const { manager, character } = createHarness();
  manager.reconcileClassFeatureState();
  const writes = character.replaceCount;
  const readModel = phase4(manager).getAlternateFormReadModel('beast-options');
  assert.equal(readModel?.actionLabel, 'Shift Form');
  assert.deepEqual(readModel?.sourceLink, {
    sourceKind: 'classFeature',
    sourceId: 'feature-form',
  });
  assert.deepEqual(readModel?.options.map(({ id, available }) => ({ id, available })), [
    { id: 'form:scout', available: true },
    { id: 'form:brute', available: false },
    { id: 'form:evolved', available: false },
    { id: 'form:hybrid', available: false },
  ]);
  assert.deepEqual(
    readModel?.activationModes.map((mode) => mode.id),
    ['standard', 'evolution'],
  );
  assert.deepEqual(
    readModel?.activationModes.find((mode) => mode.id === 'evolution')?.input?.options.map((option) => option.value),
    CHARACTER_SINGLETON_SCALAR_DEFINITIONS
      .filter((definition) => definition.category === 'trait')
      .map((definition) => definition.key),
  );
  assert.equal(readModel?.active, null);
  assert.deepEqual(
    readModel?.options.find((option) => option.id === 'form:hybrid')?.composition,
    {
      componentOptionCount: 2,
      advantageCount: 2,
      featureCount: 1,
      componentOptions: [
        {
          id: 'form:scout', name: 'Scout', available: true,
          detail: {
            title: 'Scout',
            facts: [
              { label: 'Trait bonus', value: 'Agility +1' },
              { label: 'Evasion bonus', value: '+2' },
              { label: 'Attack', value: 'Range: Melee; Trait: Agility; Damage: d4 physical' },
              { label: 'Advantages', value: 'Quick, Keen' },
            ],
            features: [{ name: 'Scout', text: 'Scout.' }],
            text: 'Scout form.',
          },
          advantages: [
            {
              value: 'quick', label: 'quick',
              detail: {
                title: 'Quick', facts: [], features: [],
                text: 'Gain advantage on action or reaction rolls related to the listed verb.',
              },
            },
            {
              value: 'keen', label: 'keen',
              detail: {
                title: 'Keen', facts: [], features: [],
                text: 'Gain advantage on action or reaction rolls related to the listed verb.',
              },
            },
          ],
          features: [{
            componentTemplateId: 'form:scout', featureId: 'scout-feature', label: 'Scout',
            detail: { title: 'Scout', facts: [], features: [], text: 'Scout.' },
          }],
        },
        {
          id: 'form:brute', name: 'Brute', available: false,
          detail: {
            title: 'Brute',
            facts: [
              { label: 'Trait bonus', value: 'Strength +2' },
              { label: 'Evasion bonus', value: '+1' },
              { label: 'Attack', value: 'Range: Melee; Trait: Strength; Damage: d8+2 physical' },
              { label: 'Advantages', value: 'Strong' },
            ],
            features: [{ name: 'Brute', text: 'Brute.' }],
            text: 'Brute form.',
          },
          advantages: [{
            value: 'strong', label: 'strong',
            detail: {
              title: 'Strong', facts: [], features: [],
              text: 'Gain advantage on action or reaction rolls related to the listed verb.',
            },
          }],
          features: [{
            componentTemplateId: 'form:brute', featureId: 'brute-feature', label: 'Brute',
            detail: { title: 'Brute', facts: [], features: [], text: 'Brute.' },
          }],
        },
      ],
    },
  );
  const returnedComponent = readModel?.options
    .find((option) => option.id === 'form:hybrid')
    ?.composition?.componentOptions[0];
  if (returnedComponent) returnedComponent.detail.title = 'Mutated outside owner';
  assert.equal(
    phase4(manager).getAlternateFormReadModel('beast-options')?.options
      .find((option) => option.id === 'form:hybrid')
      ?.composition?.componentOptions[0]?.detail.title,
    'Scout',
  );
  const advantageDetails = phase4(manager).getAlternateFormReadModel('beast-options')?.options
    .find((option) => option.id === 'form:hybrid')
    ?.composition?.componentOptions.flatMap((component) => component.advantages) ?? [];
  assert.equal(advantageDetails.length, 3);
  assert.deepEqual(
    advantageDetails.map((entry) => [entry.detail.title, entry.detail.text]),
    [
      ['Quick', 'Gain advantage on action or reaction rolls related to the listed verb.'],
      ['Keen', 'Gain advantage on action or reaction rolls related to the listed verb.'],
      ['Strong', 'Gain advantage on action or reaction rolls related to the listed verb.'],
    ],
  );
  readModel?.options.splice(0);
  assert.equal(phase4(manager).getAlternateFormReadModel('beast-options')?.options.length, 4);
  assert.equal(phase4(manager).getAlternateFormReadModel('missing'), null);
  assert.equal(character.replaceCount, writes);
});

test('alternate-form lifecycle rejects invalid commands and unaffordable costs before either owner writes', () => {
  const { manager, character, enhancements, derived } = createHarness();
  manager.reconcileClassFeatureState();
  const preset = manager.createAlternateFormPreset('beast-options', {
    label: 'Wolf', optionId: 'form:scout', componentOptionIds: [], advantageIds: [], featureSelections: [],
  });
  const command = { moduleId: 'beast-options', presetId: preset?.id ?? '', activationModeId: 'standard' };
  const writes = character.replaceCount;
  assert.throws(() => phase4(manager).changeAlternateForm(command), /must be active/i);
  assert.throws(() => phase4(manager).activateAlternateForm({ ...command, extra: true } as never), /unsupported fields/i);
  assert.throws(() => phase4(manager).activateAlternateForm({ ...command, presetId: 'missing' }), /form is unavailable/i);
  assert.throws(() => phase4(manager).activateAlternateForm({ ...command, activationModeId: 'missing' }), /mode is unavailable/i);
  assert.throws(() => phase4(manager).activateAlternateForm({
    ...command, selectedScalarKey: CharacterScalarDefinition.TRAIT_AGILITY.key,
  }), /does not accept/i);
  assert.throws(() => phase4(manager).activateAlternateForm({
    ...command, activationModeId: 'evolution', selectedScalarKey: CharacterScalarDefinition.COMBAT_EVASION.key,
  }), /input is invalid/i);
  character.runtime.profiles[0].playState.markedStress = 6;
  derived.values.set(`primary:${CharacterScalarDefinition.RESOURCE_MAX_STRESS.key}`, 6);
  assert.throws(() => phase4(manager).activateAlternateForm(command), /Stress cost/i);
  character.runtime.profiles[0].playState.markedStress = 0;
  character.runtime.profiles[0].playState.hope = 4;
  assert.throws(() => phase4(manager).activateAlternateForm({
    ...command, activationModeId: 'evolution', selectedScalarKey: CharacterScalarDefinition.TRAIT_AGILITY.key,
  }), /need 3 available Hope/i);
  assert.equal(character.replaceCount, writes);
  assert.equal(enhancements.reconciliations.length, 0);
  assert.equal(phase4(manager).endAlternateForm('beast-options').active, null);
  assert.throws(() => phase4(manager).endAlternateForm('missing'), /module is unavailable/i);
});

test('alternate-form draft affordability covers standard, Evolution, Evolved, and Hybrid without writes', () => {
  const { manager, character, derived, enhancements } = createHarness();
  character.level = 8;
  manager.reconcileClassFeatureState();
  const forms = {
    standard: manager.cloneAlternateFormTemplate('beast-options', { templateId: 'form:scout' }),
    evolved: manager.cloneAlternateFormTemplate('beast-options', {
      templateId: 'form:evolved', componentTemplateIds: ['form:scout'],
    }),
    hybrid: manager.cloneAlternateFormTemplate('beast-options', {
      templateId: 'form:hybrid', componentTemplateIds: ['form:scout', 'form:brute'],
      advantageIds: ['quick', 'strong'],
      featureSelections: [{ componentTemplateId: 'form:scout', featureId: 'scout-feature' }],
    }),
  };
  assert.ok(forms.standard && forms.evolved && forms.hybrid);
  const query = phase5g1(manager);
  const writes = character.replaceCount;

  character.runtime.profiles[0].playState = {
    markedHitPoints: 0, markedStress: 0, hope: 0, goldHandfuls: 0,
  };
  assert.equal(query.getAlternateFormDraftReadModel(
    'beast-options', forms.standard, { activationModeId: 'standard' },
  )?.canTransform, true);
  assert.equal(query.getAlternateFormDraftReadModel(
    'beast-options', forms.evolved, { activationModeId: 'standard' },
  )?.canTransform, true);
  assert.equal(query.getAlternateFormDraftReadModel('beast-options', forms.standard, {
    activationModeId: 'evolution', selectedScalarKey: CharacterScalarDefinition.TRAIT_STRENGTH.key,
  })?.canTransform, true);

  const missingInput = query.getAlternateFormDraftReadModel(
    'beast-options', forms.standard, { activationModeId: 'evolution' },
  );
  assert.equal(missingInput?.canTransform, false);
  assert.match(missingInput?.transformUnavailableReason ?? '', /Character trait.*required/i);

  character.runtime.profiles[0].playState.hope = 2;
  const partiallySpentHope = query.getAlternateFormDraftReadModel('beast-options', forms.standard, {
    activationModeId: 'evolution', selectedScalarKey: CharacterScalarDefinition.TRAIT_STRENGTH.key,
  });
  assert.equal(partiallySpentHope?.canTransform, true, 'two marked slots leave four available Hope');

  character.runtime.profiles[0].playState.hope = 4;
  const insufficientHope = query.getAlternateFormDraftReadModel('beast-options', forms.standard, {
    activationModeId: 'evolution', selectedScalarKey: CharacterScalarDefinition.TRAIT_STRENGTH.key,
  });
  assert.equal(insufficientHope?.canTransform, false);
  assert.equal(insufficientHope?.transformUnavailableReason, 'You need 3 available Hope to transform.');

  character.runtime.profiles[0].playState.hope = 0;
  character.runtime.profiles[0].playState.markedStress = 6;
  const insufficientStandardStress = query.getAlternateFormDraftReadModel(
    'beast-options', forms.standard, { activationModeId: 'standard' },
  );
  assert.equal(insufficientStandardStress?.canTransform, false);
  assert.match(insufficientStandardStress?.transformUnavailableReason ?? '', /Stress/i);

  character.runtime.profiles[0].playState.markedStress = 4;
  const hybridEvolution = query.getAlternateFormDraftReadModel('beast-options', forms.hybrid, {
    activationModeId: 'evolution', selectedScalarKey: CharacterScalarDefinition.TRAIT_STRENGTH.key,
  });
  assert.equal(hybridEvolution?.canTransform, true,
    'Evolution waives standard Stress while retaining Hybrid additive Stress');
  character.runtime.profiles[0].playState.markedStress = 5;
  const hybridEvolutionBlocked = query.getAlternateFormDraftReadModel('beast-options', forms.hybrid, {
    activationModeId: 'evolution', selectedScalarKey: CharacterScalarDefinition.TRAIT_STRENGTH.key,
  });
  assert.equal(hybridEvolutionBlocked?.canTransform, false);
  assert.match(hybridEvolutionBlocked?.transformUnavailableReason ?? '', /Stress/i);

  character.runtime.profiles[0].playState.markedStress = 3;
  assert.equal(query.getAlternateFormDraftReadModel(
    'beast-options', forms.hybrid, { activationModeId: 'standard' },
  )?.canTransform, true);
  character.runtime.profiles[0].playState.markedStress = 4;
  assert.equal(query.getAlternateFormDraftReadModel(
    'beast-options', forms.hybrid, { activationModeId: 'standard' },
  )?.canTransform, false);

  assert.equal(character.replaceCount, writes);
  assert.equal(enhancements.reconciliations.length, 0);
  assert.equal(derived.reads.every((entry) => entry.profileId === 'primary'), true);
});

test('Evolution spends Hope by marking empty slots through the same owner semantics used by affordability', () => {
  const { manager, character } = createHarness();
  manager.reconcileClassFeatureState();
  const form = manager.createAlternateFormPreset('beast-options', {
    label: 'Wolf', optionId: 'form:scout', componentOptionIds: [], advantageIds: [], featureSelections: [],
  });
  assert.ok(form);

  character.runtime.profiles[0].playState.hope = 0;
  phase4(manager).activateAlternateForm({
    moduleId: 'beast-options', presetId: form.id, activationModeId: 'evolution',
    selectedScalarKey: CharacterScalarDefinition.TRAIT_STRENGTH.key,
  });
  assert.equal(character.runtime.profiles[0].playState.hope, 3);
  phase4(manager).endAlternateForm('beast-options');

  character.runtime.profiles[0].playState.hope = 2;
  phase4(manager).activateAlternateForm({
    moduleId: 'beast-options', presetId: form.id, activationModeId: 'evolution',
    selectedScalarKey: CharacterScalarDefinition.TRAIT_STRENGTH.key,
  });
  assert.equal(character.runtime.profiles[0].playState.hope, 5);
  phase4(manager).endAlternateForm('beast-options');

  character.runtime.profiles[0].playState.hope = 4;
  assert.throws(() => phase4(manager).activateAlternateForm({
    moduleId: 'beast-options', presetId: form.id, activationModeId: 'evolution',
    selectedScalarKey: CharacterScalarDefinition.TRAIT_STRENGTH.key,
  }), /need 3 available Hope/i);
  assert.equal(character.runtime.profiles[0].playState.hope, 4);
});

test('activation fails closed on malformed mode metadata and enhancement-owner output', () => {
  const malformedModeModule = structuredClone(MODULES[0]) as Extract<ClassFeatureModuleDescriptor, { kind: 'optionCatalog' }>;
  const evolution = malformedModeModule.activationModes.find((mode) => mode.id === 'evolution');
  assert.ok(evolution);
  evolution.waivesModeId = 'missing-mode';
  const malformedModeHarness = createHarness([malformedModeModule]);
  malformedModeHarness.character.level = 2;
  malformedModeHarness.manager.reconcileClassFeatureState();
  const malformedDraft = malformedModeHarness.manager.cloneAlternateFormTemplate(
    'beast-options',
    { templateId: 'form:scout' },
  );
  assert.ok(malformedDraft);
  const malformedForm = malformedModeHarness.manager.createAlternateForm('beast-options', malformedDraft);
  assert.ok(malformedForm);
  assert.throws(() => malformedModeHarness.manager.activateAlternateForm({
    moduleId: 'beast-options', formId: malformedForm.id, activationModeId: 'evolution',
    selectedScalarKey: CharacterScalarDefinition.TRAIT_AGILITY.key,
  }), /unsupported waiver metadata/i);

  const malformedEnhancementModule = structuredClone(MODULES[0]) as Extract<ClassFeatureModuleDescriptor, { kind: 'optionCatalog' }>;
  const malformedEnhancementMode = malformedEnhancementModule.activationModes.find((mode) => mode.id === 'evolution');
  assert.ok(malformedEnhancementMode?.input);
  malformedEnhancementMode.input.enhancements[0].profile = { scope: 'sourceProfile' } as never;
  const malformedEnhancementHarness = createHarness([malformedEnhancementModule]);
  malformedEnhancementHarness.character.level = 2;
  malformedEnhancementHarness.manager.reconcileClassFeatureState();
  const validDraft = malformedEnhancementHarness.manager.cloneAlternateFormTemplate(
    'beast-options',
    { templateId: 'form:scout' },
  );
  assert.ok(validDraft);
  const validForm = malformedEnhancementHarness.manager.createAlternateForm('beast-options', validDraft);
  assert.ok(validForm);
  assert.throws(() => malformedEnhancementHarness.manager.activateAlternateForm({
    moduleId: 'beast-options', formId: validForm.id, activationModeId: 'evolution',
    selectedScalarKey: CharacterScalarDefinition.TRAIT_AGILITY.key,
  }), /enhancement applicability is unsupported/i);

  for (const transform of [
    (entries: EnhancementEntry[]) => [...entries, structuredClone(entries[0])],
    (entries: EnhancementEntry[]) => [
      { ...entries[0], sourceKind: 'other' },
      ...entries.slice(1),
    ],
  ]) {
    const { manager, character, enhancements } = createHarness();
    manager.reconcileClassFeatureState();
    const draft = manager.cloneAlternateFormTemplate('beast-options', { templateId: 'form:scout' });
    assert.ok(draft);
    const form = manager.createAlternateForm('beast-options', draft);
    assert.ok(form);
    const writes = character.replaceCount;
    enhancements.contributionTransform = transform;
    assert.throws(() => manager.activateAlternateForm({
      moduleId: 'beast-options', formId: form.id, activationModeId: 'standard',
    }), /contribution ids must be unique|exact primary mode source/i);
    assert.equal(character.replaceCount, writes);
    assert.equal(enhancements.reconciliations.length, 0);
  }
});

test('alternative activation waives only its declared base cost and materializes its required trait input', () => {
  const { manager, character, enhancements } = createHarness();
  manager.reconcileClassFeatureState();
  character.runtime.profiles[0].playState.hope = 0;
  const preset = manager.createAlternateFormPreset('beast-options', {
    label: 'Wolf', optionId: 'form:scout', componentOptionIds: [], advantageIds: [], featureSelections: [],
  });
  const writes = character.replaceCount;

  assert.throws(() => phase4(manager).activateAlternateForm({
    moduleId: 'beast-options', presetId: preset?.id ?? '', activationModeId: 'evolution',
  }), /trait|input/i);
  assert.equal(character.replaceCount, writes);
  assert.equal(enhancements.reconciliations.length, 0);

  phase4(manager).activateAlternateForm({
    moduleId: 'beast-options', presetId: preset?.id ?? '', activationModeId: 'evolution',
    selectedScalarKey: CharacterScalarDefinition.TRAIT_STRENGTH.key,
  });
  assert.equal(character.runtime.profiles[0].playState.hope, 3);
  assert.equal(character.runtime.profiles[0].playState.markedStress, 0);
  assert.equal(
    enhancements.reconciliations[0].contributions.some((entry) => (
      entry.target === CharacterScalarDefinition.TRAIT_STRENGTH.key
      && entry.templateId === 'evolution-trait-bonus'
    )),
    true,
  );
});

test('evolved and hybrid forms compose pack-authored mechanics and additive costs without tier constants', () => {
  const { manager, character } = createHarness();
  character.level = 8;
  manager.reconcileClassFeatureState();
  const evolved = manager.createAlternateFormPreset('beast-options', {
    label: 'Evolved Scout', optionId: 'form:evolved', componentOptionIds: ['form:scout'],
    advantageIds: [], featureSelections: [],
  });
  phase4(manager).activateAlternateForm({
    moduleId: 'beast-options', presetId: evolved?.id ?? '', activationModeId: 'standard',
  });
  const evolvedActive = phase4(manager).getAlternateFormReadModel('beast-options')?.active;
  assert.equal(evolvedActive?.traits.find((trait) => trait.key === CharacterScalarDefinition.TRAIT_AGILITY.key)?.value, 2);
  assert.equal(evolvedActive?.evasion, 11);
  assert.equal(evolvedActive?.attack?.damage, 'd4+1');
  assert.deepEqual(evolvedActive?.advantages, ['quick', 'keen']);

  phase4(manager).endAlternateForm('beast-options');
  const hybrid = manager.createAlternateFormPreset('beast-options', {
    label: 'Hybrid', optionId: 'form:hybrid', componentOptionIds: ['form:scout', 'form:brute'],
    advantageIds: ['quick', 'strong'],
    featureSelections: [{ componentTemplateId: 'form:scout', featureId: 'scout-feature' }],
  });
  const stressBefore = character.runtime.profiles[0].playState.markedStress;
  phase4(manager).activateAlternateForm({
    moduleId: 'beast-options', presetId: hybrid?.id ?? '', activationModeId: 'standard',
  });
  assert.equal(character.runtime.profiles[0].playState.markedStress, stressBefore + 3);
  const hybridActive = phase4(manager).getAlternateFormReadModel('beast-options')?.active;
  assert.deepEqual(hybridActive?.advantages, ['quick', 'strong']);
  assert.equal(hybridActive?.features.some((feature) => feature.id === 'scout-feature'), true);
});

test('fixed and evolved include every feature template while Hybrid includes only exact selected feature templates', () => {
  const modules = structuredClone(MODULES);
  const module = modules.find((entry) => entry.id === 'beast-options');
  assert.ok(module?.kind === 'optionCatalog');
  const scout = module.options.find((entry) => entry.id === 'form:scout');
  const brute = module.options.find((entry) => entry.id === 'form:brute');
  assert.ok(scout && brute);
  scout.features[0]!.enhancements = [{
    id: 'scout-feature-threshold', duration: { kind: 'persistent' }, profile: { scope: 'primary' },
    effects: [{
      type: 'modifier', target: CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key,
      operation: 'add', amount: { kind: 'fixed', value: 2 },
    }],
  }];
  brute.features[0]!.enhancements = [{
    id: 'brute-feature-threshold', duration: { kind: 'persistent' }, profile: { scope: 'primary' },
    effects: [{
      type: 'modifier', target: CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD.key,
      operation: 'add', amount: { kind: 'fixed', value: 3 },
    }],
  }];
  const { manager, character, enhancements } = createHarness(modules);
  character.level = 8;
  manager.reconcileClassFeatureState();

  const fixed = manager.cloneAlternateFormTemplate('beast-options', { templateId: 'form:scout' });
  manager.saveAndTransformAlternateForm({ moduleId: 'beast-options', form: fixed!, activationModeId: 'standard' });
  assert.equal(enhancements.contributions.some((entry) => entry.templateId === 'scout-feature-threshold'
    && entry.optionId === 'form:scout' && entry.featureId === 'scout-feature'), true);
  manager.endAlternateForm('beast-options');

  const evolved = manager.createAlternateFormPreset('beast-options', {
    label: 'Evolved', optionId: 'form:evolved', componentOptionIds: ['form:scout'],
    advantageIds: [], featureSelections: [],
  });
  manager.activateAlternateForm({ moduleId: 'beast-options', formId: evolved!.id, activationModeId: 'standard' });
  assert.equal(enhancements.contributions.some((entry) => entry.templateId === 'scout-feature-threshold'
    && entry.optionId === 'form:scout' && entry.featureId === 'scout-feature'), true);
  manager.endAlternateForm('beast-options');

  const hybrid = manager.createAlternateFormPreset('beast-options', {
    label: 'Hybrid', optionId: 'form:hybrid', componentOptionIds: ['form:scout', 'form:brute'],
    advantageIds: ['quick', 'strong'],
    featureSelections: [{ componentTemplateId: 'form:scout', featureId: 'scout-feature' }],
  });
  manager.activateAlternateForm({ moduleId: 'beast-options', formId: hybrid!.id, activationModeId: 'standard' });
  assert.equal(enhancements.contributions.some((entry) => entry.templateId === 'scout-feature-threshold'), true);
  assert.equal(enhancements.contributions.some((entry) => entry.templateId === 'brute-feature-threshold'), false);
});

test('change and end replace only the alternate-form source while preserving prior effects and fixed lookup snapshots', () => {
  const { manager, character, enhancements, derived } = createHarness();
  character.level = 2;
  manager.reconcileClassFeatureState();
  character.runtime.profiles[0].playState.hope = 0;
  enhancements.contributions.push({
    id: 'preexisting', sourceKind: 'runtime-feature-action', sourceId: 'spell', profileId: 'primary',
    target: CharacterScalarDefinition.TRAIT_PRESENCE.key, operation: 'add',
    amount: { kind: 'fixed', value: 1 }, duration: 'until_long_rest',
  });
  const scout = manager.createAlternateFormPreset('beast-options', {
    label: 'Scout', optionId: 'form:scout', componentOptionIds: [], advantageIds: [], featureSelections: [],
  });
  const brute = manager.createAlternateFormPreset('beast-options', {
    label: 'Brute', optionId: 'form:brute', componentOptionIds: [], advantageIds: [], featureSelections: [],
  });
  phase4(manager).activateAlternateForm({
    moduleId: 'beast-options', presetId: scout?.id ?? '', activationModeId: 'standard',
  });
  phase4(manager).changeAlternateForm({
    moduleId: 'beast-options', presetId: brute?.id ?? '', activationModeId: 'evolution',
    selectedScalarKey: CharacterScalarDefinition.TRAIT_STRENGTH.key,
  });
  const sourceContributions = enhancements.getContributionsBySource('runtime-mode', 'alternateForm');
  assert.equal(sourceContributions.some((entry) => entry.templateId === 'scout-agility'), false);
  assert.equal(sourceContributions.find((entry) => entry.templateId === 'brute-strength')?.amount.value, 2);
  derived.values.set(`primary:${CharacterScalarDefinition.COMBAT_PROFICIENCY.key}`, 5);
  assert.equal(sourceContributions.find((entry) => entry.templateId === 'brute-strength')?.amount.value, 2);
  assert.equal(enhancements.contributions.some((entry) => entry.id === 'preexisting'), true);

  const counters = structuredClone(character.runtime.profiles[0].playState);
  phase4(manager).endAlternateForm('beast-options');
  assert.equal(phase4(manager).getAlternateFormReadModel('beast-options')?.active, null);
  assert.deepEqual(character.runtime.profiles[0].playState, counters);
  assert.deepEqual(enhancements.getContributionsBySource('runtime-mode', 'alternateForm'), []);
  assert.equal(enhancements.contributions.some((entry) => entry.id === 'preexisting'), true);
});

test('activation reconciliation failure restores the exact prospective runtime state and reports no success', () => {
  const { manager, character, enhancements } = createHarness();
  manager.reconcileClassFeatureState();
  const preset = manager.createAlternateFormPreset('beast-options', {
    label: 'Wolf', optionId: 'form:scout', componentOptionIds: [], advantageIds: [], featureSelections: [],
  });
  const before = structuredClone(character.runtime);
  const writes = character.replaceCount;
  enhancements.failReconciliation = true;
  assert.throws(() => phase4(manager).activateAlternateForm({
    moduleId: 'beast-options', presetId: preset?.id ?? '', activationModeId: 'standard',
  }), /reconciliation failed/i);
  assert.deepEqual(character.runtime, before);
  assert.equal(character.replaceCount, writes + 2);
  assert.equal(enhancements.reconciliations.length, 0);
});

test('active preset edits cannot bypass Change and deleting an active preset ends its exact source first', () => {
  const { manager, enhancements } = createHarness();
  manager.reconcileClassFeatureState();
  const input = {
    label: 'Wolf', optionId: 'form:scout', componentOptionIds: [], advantageIds: [], featureSelections: [],
  };
  const preset = manager.createAlternateFormPreset('beast-options', input);
  phase4(manager).activateAlternateForm({
    moduleId: 'beast-options', presetId: preset?.id ?? '', activationModeId: 'standard',
  });

  assert.equal(manager.updateAlternateFormPreset('beast-options', preset?.id ?? '', {
    ...input, label: 'Grey Wolf', description: 'Grey coat',
  }), null);
  assert.equal(manager.deleteAlternateFormPreset('beast-options', preset?.id ?? ''), true);
  assert.equal(manager.getAlternateFormPresets('beast-options').activePresetId, null);
  assert.deepEqual(enhancements.getContributionsBySource('runtime-mode', 'alternateForm'), []);
});

test('tier loss keeps presets saved while reconciliation ends the invalid form and preserves unrelated state', () => {
  const { manager, character, enhancements } = createHarness();
  character.level = 2;
  manager.reconcileClassFeatureState();
  const preset = manager.createAlternateFormPreset('beast-options', {
    label: 'Brute', optionId: 'form:brute',
    componentOptionIds: [], advantageIds: [], featureSelections: [],
  });
  phase4(manager).activateAlternateForm({
    moduleId: 'beast-options', presetId: preset?.id ?? '', activationModeId: 'standard',
  });
  enhancements.contributions.push({
    id: 'keep', sourceKind: 'other', sourceId: 'keep', profileId: 'primary',
    target: CharacterScalarDefinition.TRAIT_PRESENCE.key, operation: 'add',
    amount: { kind: 'fixed', value: 1 }, duration: 'until_removed',
  });
  character.level = 1;

  const before = character.replaceCount;
  manager.reconcileClassFeatureState();
  const state = manager.getAlternateFormPresets('beast-options');
  assert.equal(state.presets[0]?.available, false);
  assert.equal(state.activePresetId, null);
  assert.equal(character.replaceCount, before + 1);
  assert.deepEqual(enhancements.getContributionsBySource('runtime-mode', 'alternateForm'), []);
  assert.equal(enhancements.contributions.some((entry) => entry.id === 'keep'), true);
});

test('reconciliation removes semantically invalid imported custom forms and their active reference', () => {
  const { manager, character } = createHarness();
  manager.reconcileClassFeatureState();
  const draft = manager.cloneAlternateFormTemplate('beast-options', { templateId: 'form:scout' });
  assert.ok(draft);
  const created = manager.createAlternateForm('beast-options', draft);
  assert.ok(created);
  phase4(manager).activateAlternateForm({
    moduleId: 'beast-options', presetId: created.id, activationModeId: 'standard',
  });
  character.runtime.moduleStates[0].savedAlternateForms[0].templateId = 'missing';
  manager.reconcileClassFeatureState();
  assert.equal(manager.getAlternateForms('beast-options').forms[0]?.available, false);
  assert.equal(manager.getAlternateFormReadModel('beast-options')?.active, null);
});

test('tier-loss source-removal failure preserves runtime without a partial commit', () => {
  const { manager, character, enhancements } = createHarness();
  character.level = 2;
  manager.reconcileClassFeatureState();
  const preset = manager.createAlternateFormPreset('beast-options', {
    label: 'Brute', optionId: 'form:brute', componentOptionIds: [], advantageIds: [], featureSelections: [],
  });
  phase4(manager).activateAlternateForm({
    moduleId: 'beast-options', presetId: preset?.id ?? '', activationModeId: 'standard',
  });
  const before = structuredClone(character.runtime);
  const contributionsBefore = enhancements.getContributionsBySource(
    'runtime-mode',
    'alternateForm',
  );
  const writes = character.replaceCount;
  character.level = 1;
  enhancements.failReconciliation = true;
  assert.throws(() => manager.reconcileClassFeatureState(), /reconciliation failed/i);
  assert.deepEqual(character.runtime, before);
  assert.equal(character.replaceCount, writes);
  assert.deepEqual(
    enhancements.getContributionsBySource('runtime-mode', 'alternateForm'),
    contributionsBefore,
  );
});

test('runtime persistence failure compensates an earlier active-mode enhancement reconciliation', () => {
  const { manager, character, enhancements } = createHarness();
  character.level = 2;
  manager.reconcileClassFeatureState();
  const preset = manager.createAlternateFormPreset('beast-options', {
    label: 'Brute', optionId: 'form:brute', componentOptionIds: [], advantageIds: [], featureSelections: [],
  });
  phase4(manager).activateAlternateForm({
    moduleId: 'beast-options', presetId: preset?.id ?? '', activationModeId: 'standard',
  });
  const before = structuredClone(character.runtime);
  const contributionsBefore = enhancements.getContributionsBySource(
    'runtime-mode',
    'alternateForm',
  );

  character.level = 1;
  character.failRuntimePersistence = true;
  assert.throws(() => manager.reconcileClassFeatureState(), /runtime persistence failed/i);

  assert.deepEqual(character.runtime, before);
  assert.deepEqual(
    enhancements.getContributionsBySource('runtime-mode', 'alternateForm'),
    contributionsBefore,
  );
  assert.deepEqual(
    enhancements.reconciliations.slice(-2).map((entry) => entry.contributions),
    [[], contributionsBefore],
  );
});

test('unsupported option mechanics remain visible but activation fails closed without writes', () => {
  const module = structuredClone(MODULES[0]) as Extract<ClassFeatureModuleDescriptor, { kind: 'optionCatalog' }>;
  const scout = module.options.find((option) => option.id === 'form:scout');
  assert.ok(scout);
  scout.enhancementRequestTemplates = [{
    id: 'unsupported', prompt: 'Choose.', input: { kind: 'experience', label: 'Experience', required: true },
    enhancement: {
      id: 'unsupported-effect', duration: { kind: 'persistent' }, profile: { scope: 'primary' },
      effects: [{
        type: 'modifier', target: CharacterScalarDefinition.TRAIT_AGILITY.key,
        operation: 'add', amount: { kind: 'fixed', value: 1 },
      }],
    },
  }];
  const { manager, character, enhancements } = createHarness([module]);
  manager.reconcileClassFeatureState();
  const preset = manager.createAlternateFormPreset('beast-options', {
    label: 'Wolf', optionId: 'form:scout', componentOptionIds: [], advantageIds: [], featureSelections: [],
  });
  const readModel = phase4(manager).getAlternateFormReadModel('beast-options');
  assert.equal(readModel?.options.find((option) => option.id === 'form:scout')?.activationSupported, false);
  const writes = character.replaceCount;
  assert.equal(preset, null);
  assert.equal(character.replaceCount, writes);
  assert.equal(enhancements.reconciliations.length, 0);
});


test('standalone module discovery excludes primary modes and preserves eligible source descriptors without side effects', () => {
  const reference: ClassFeatureModuleDescriptor = {
    id: 'unstructured-reference', kind: 'reference', name: 'Travel Rules', text: 'Preserved\npack text.',
    sourceOwnership: 'primary', sourceLink: { sourceKind: 'classFeature', sourceId: 'travel',
      referenceText: 'Travel', externalSectionId: 'unstructured-reference' }, profile: null, runtimeMode: null,
  };
  const { manager, character, events, moduleState } = createHarness([...MODULES, reference]);
  const writes = character.replaceCount;
  const beforeEvents = [...events.emittedTypes];
  const read = manager.getStandaloneModuleReadModel();
  assert.deepEqual(read.modules.map((module) => module.kind), ['subsystemSheet', 'reference']);
  assert.deepEqual(read.modules, moduleState.modules.filter((module) => module.kind !== 'optionCatalog'));
  read.modules[0]!.name = 'Mutated outside owner';
  read.modules[1]!.sourceLink.referenceText = 'Mutated nested value';
  assert.notEqual(manager.getStandaloneModuleReadModel().modules[0]!.name, 'Mutated outside owner');
  assert.equal(manager.getStandaloneModuleReadModel().modules[1]!.sourceLink.referenceText, 'Travel');
  for (const sourceOwnership of ['primary', 'secondary', 'acquiredSubclassCard'] as const) {
    moduleState.modules = [{ ...reference, sourceOwnership }];
    assert.deepEqual(manager.getStandaloneModuleReadModel().modules, moduleState.modules);
  }
  moduleState.modules = MODULES.filter((module) => module.kind === 'optionCatalog');
  assert.deepEqual(manager.getStandaloneModuleReadModel(), { modules: [] });
  moduleState.modules = [];
  assert.deepEqual(manager.getStandaloneModuleReadModel(), { modules: [] });
  assert.equal(character.replaceCount, writes);
  assert.deepEqual(events.emittedTypes, beforeEvents);
});


test('alternate-form collection reads expose only current owner modules defensively without writes or events', () => {
  const { manager, character, events, moduleState } = createHarness();
  assert.deepEqual(manager.getAlternateFormReadModels(), []);
  manager.reconcileClassFeatureState();
  const writes = character.replaceCount;
  const emitted = [...events.emittedTypes];
  const reads = manager.getAlternateFormReadModels();
  assert.equal(reads.length, 1);
  assert.deepEqual(reads[0], manager.getAlternateFormReadModel(reads[0]!.moduleId));
  reads[0]!.options.splice(0);
  assert.ok(manager.getAlternateFormReadModels()[0]!.options.length > 0);
  moduleState.modules = [];
  assert.deepEqual(manager.getAlternateFormReadModels(), []);
  assert.equal(character.replaceCount, writes);
  assert.deepEqual(events.emittedTypes, emitted);
});

test('saved form portraits are independent cosmetic updates even while transformed', () => {
  const { manager, character, enhancements, events } = createHarness();
  manager.reconcileClassFeatureState();
  const moduleId = 'beast-options';
  const draft = manager.cloneAlternateFormTemplate(moduleId, { templateId: 'form:scout' })!;
  const first = manager.createAlternateForm(moduleId, draft)!;
  const second = manager.createAlternateForm(moduleId, draft)!;
  const a = { mimeType: 'image/webp', dataUrl: 'data:image/webp;base64,YQ==', updatedAt: '2026-11-12T00:00:00.000Z' };
  const b = { mimeType: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,Yg==', updatedAt: a.updatedAt };

  assert.equal(manager.setAlternateFormPortrait(moduleId, first.id, a), true);
  assert.equal(manager.setAlternateFormPortrait(moduleId, second.id, b), true);
  assert.deepEqual(manager.updateAlternateForm(moduleId, second.id, draft)?.portrait, b);
  manager.saveAndTransformAlternateForm({ moduleId, formId: first.id, form: draft, activationModeId: 'standard' });
  const { activeModes, profiles } = structuredClone(character.runtime);
  character.onReplace = () => events.emit('character:changed');
  const reconciliations = enhancements.reconciliations.length;
  const writes = character.replaceCount;
  assert.deepEqual(manager.getAlternateFormReadModel(moduleId)?.active?.portrait, a);
  assert.equal(manager.setAlternateFormPortrait(moduleId, first.id, a), true);
  assert.equal(manager.setAlternateFormPortrait(moduleId, 'missing', a), false);
  assert.equal(manager.setAlternateFormPortrait(moduleId, first.id, { ...a, mimeType: 'image/png' }), false);
  assert.equal(character.replaceCount, writes);

  assert.equal(manager.setAlternateFormPortrait(moduleId, first.id, b), true);
  assert.deepEqual(manager.getAlternateFormReadModel(moduleId)?.active?.portrait, b);
  assert.equal(manager.setAlternateFormPortrait(moduleId, first.id, null), true);
  assert.equal(manager.getAlternateFormReadModel(moduleId)?.active?.portrait, undefined);
  assert.deepEqual(manager.getAlternateForms(moduleId).forms.find(form => form.id === second.id)?.portrait, b);
  assert.deepEqual(character.runtime.activeModes, activeModes);
  assert.deepEqual(character.runtime.profiles, profiles);
  assert.equal(enhancements.reconciliations.length, reconciliations);
});

test('new-form portrait persists through Save or atomic Save & Transform with no extra charge', () => {
  const { manager, character, enhancements } = createHarness();
  const moduleId = 'beast-options';
  manager.reconcileClassFeatureState();
  const form = manager.cloneAlternateFormTemplate(moduleId, { templateId: 'form:scout' })!;
  const portrait = { mimeType: 'image/webp', dataUrl: 'data:image/webp;base64,YQ==', updatedAt: '2026-11-12T00:00:00.000Z' };
  const invalid = { ...portrait, mimeType: 'image/png' };
  const baseline = structuredClone(character.runtime);
  const beforeSave = character.replaceCount;
  assert.equal(manager.createAlternateForm(moduleId, form, invalid), null);
  assert.equal(character.replaceCount, beforeSave);

  const saved = manager.createAlternateForm(moduleId, form, portrait);
  assert.deepEqual(saved?.portrait, portrait);
  assert.equal(character.replaceCount, beforeSave + 1);
  assert.deepEqual(character.runtime.activeModes, baseline.activeModes);
  assert.deepEqual(character.runtime.profiles, baseline.profiles);

  const transform = { moduleId, form, activationModeId: 'standard', portrait };
  const beforeTransform = structuredClone(character.runtime);
  assert.throws(() => manager.saveAndTransformAlternateForm({ ...transform, portrait: invalid }), /portrait/i);
  assert.throws(() => manager.saveAndTransformAlternateForm({ ...transform, formId: saved!.id }), /portrait/i);
  enhancements.failReconciliation = true;
  assert.throws(() => manager.saveAndTransformAlternateForm(transform), /reconciliation failed/i);
  assert.deepEqual(character.runtime, beforeTransform);
  enhancements.failReconciliation = false;

  const writes = character.replaceCount;
  const active = manager.saveAndTransformAlternateForm(transform).active;
  assert.deepEqual(active?.portrait, portrait);
  assert.notEqual(active?.formId, saved?.id);
  assert.equal(character.replaceCount, writes + 1);
  assert.equal(character.runtime.profiles[0].playState.markedStress, 1);
});


test('Martial stance runtime bounds Focus and preserves a stance and costs when a switch fails', () => {
  const learning = {
    moduleId: 'martial', subclassId: 'artist', foundationFeatureId: 'foundation', flowStateCardId: 'flow',
    known: [
      { id: 'stance:quick', name: 'Quick', tier: 1, text: 'Quick rule.' },
      { id: 'stance:reliable', name: 'Reliable', tier: 1, text: 'Reliable rule.',
        runtime: { kind: 'fixed' as const, effects: [{ type: 'modifier' as const, target: 'combat.attack_roll' as const,
          operation: 'add' as const, amount: { kind: 'fixed' as const, value: 1 } }] } },
    ],
  };
  let eligible = true;
  const { manager, character, enhancements } = createHarness([], {
    resolveMartialStanceLearning: () => eligible ? learning : null,
    resolveActiveSubclassCardIds: () => ['flow'],
  });
  assert.equal(manager.getMartialStanceReadModel()!.focus, 3);
  assert.equal(manager.setFocus(NaN)?.focus, 3);
  assert.equal(manager.setFocus(9)!.focus, 6);
  assert.equal(manager.setFocus(-1)!.focus, 0);
  assert.throws(() => manager.activateMartialStance({ stanceId: 'stance:quick', cost: 'stress' }));
  assert.throws(() => manager.activateMartialStance({ stanceId: 'unknown', cost: 'focus' }));
  manager.setFocus(3);
  const active = manager.activateMartialStance({ stanceId: 'stance:reliable', cost: 'focus' })!;
  assert.equal(active.focus, 2);
  assert.equal(active.active?.id, 'stance:reliable');
  assert.equal(enhancements.contributions.length, 1);
  assert.throws(() => manager.activateMartialStance({ stanceId: 'stance:reliable', cost: 'focus' }), /different known/iu);
  assert.throws(() => manager.activateMartialStance({ stanceId: 'stance:quick', cost: 'focus', traitId: 'strength' }), /chosen trait/iu);
  manager.updateProfileCounter('primary', 'markedStress', 6);
  assert.throws(() => manager.activateMartialStance({ stanceId: 'stance:quick', cost: 'stress' }), /unavailable/iu);
  manager.updateProfileCounter('primary', 'markedStress', 0);
  const before = character.getPlayState();
  const priorContributions = enhancements.contributions;
  enhancements.failReconciliation = true;
  assert.throws(() => manager.activateMartialStance({ stanceId: 'stance:quick', cost: 'stress' }), /reconciliation failed/iu);
  assert.deepEqual(character.getPlayState(), before);
  assert.deepEqual(enhancements.contributions, priorContributions);
  enhancements.failReconciliation = false;
  const switched = manager.activateMartialStance({ stanceId: 'stance:quick', cost: 'stress' })!;
  assert.equal(switched.focus, 2);
  assert.equal(character.runtime.profiles[0]?.playState.markedStress, 1);
  assert.equal(switched.active?.id, 'stance:quick');
  assert.equal(enhancements.contributions.length, 0);
  assert.equal(manager.endMartialStance()!.active, null);
  assert.equal(manager.endMartialStance()!.active, null);
  eligible = false;
  assert.equal(manager.reconcileClassFeatureState().martialStance, undefined);
  assert.equal(manager.setFocus(3), null);
});


test('Refocus preserves Focus when canceled, when rules are absent, or if the dice belongs to another character', () => {
  const known: MartialStanceLearningReadModel = {
    moduleId: 'martial', subclassId: 'artist', foundationFeatureId: 'foundation', known: [],
  };
  let learning: typeof known | undefined = known;
  let pending: DiceResultReadModel | null = null;
  let rejectCommit = false;
  const dice: IDiceResolutionManager = {
    getPendingDiceResultRequest: () => pending,
    createDiceResultRequest: input => (pending = { ...input, displayText: input.displayText ?? '', id: 'result', status: 'pending' }),
    cancelDiceResultRequest: () => { const request = pending; pending = null; return request; },
    validateDiceResultCompletion: (id, result) => {
      if (id !== pending?.id) throw Error('Wrong request');
      return { request: pending, result };
    },
    completeDiceResultRequest: (id, result) => {
      if (rejectCommit) throw Error('Request completion failed');
      if (id !== pending?.id) throw Error('Wrong request');
      const completion = { request: pending, result };
      pending = null;
      return completion;
    },
  };
  const { manager, character, events, derived } = createHarness([], {
    resolveMartialStanceLearning: () => learning,
    diceResolutionManager: dice,
  });
  manager.setFocus(4);
  learning = undefined;
  assert.equal(manager.getMartialStanceReadModel(), null);
  assert.equal(manager.reconcileClassFeatureState().martialStance?.focus, 4);
  learning = known;
  derived.values.set('primary:trait.instinct', 3);
  assert.equal(manager.startRefocus().diceAmount.count, 3);
  dice.cancelDiceResultRequest('result');
  assert.equal(manager.getMartialStanceReadModel()?.focus, 4);
  assert.equal(manager.getMartialStanceReadModel()?.refocusAvailable, true);
  manager.startRefocus();
  character.createdAt = 'second-character';
  assert.throws(() => manager.completeRefocus('result', 5), /current character/iu);
  assert.equal(manager.getMartialStanceReadModel()?.focus, 4);
  dice.cancelDiceResultRequest('result');
  derived.values.set('primary:trait.instinct', -1);
  const zero = manager.startRefocus();
  assert.equal(zero.diceAmount.count, 0);
  assert.match(zero.displayText, /replace your current Focus with 0/);
  const prior = character.getPlayState();
  rejectCommit = true;
  assert.throws(() => manager.completeRefocus('result', 0), /completion failed/iu);
  assert.deepEqual(character.getPlayState(), prior);
  rejectCommit = false;
  manager.completeRefocus('result', 0);
  assert.equal(manager.getMartialStanceReadModel()?.focus, 0);
  assert.equal(manager.getMartialStanceReadModel()?.refocusAvailable, false);
  events.emit('runtime-rest:completed', { profileId: 'primary', kind: 'long' });
  assert.equal(manager.getMartialStanceReadModel()?.focus, 0);
  assert.equal(manager.getMartialStanceReadModel()?.refocusAvailable, true);
});

test('Favor reads a bounded balance only while eligible and preserves a saved zero', () => {
  let source: { featureId: string; spellcastTraitId?: 'presence' } | undefined = { featureId: 'favor' };
  const { manager, character, derived } = createHarness([], { resolveFavorSource: () => source });
  assert.deepEqual(manager.getFavorReadModel(), { current: 3, maximum: 6, tributeGain: null });
  assert.equal(manager.setFavor(80)?.current, 6);
  assert.equal(manager.setFavor(-1)?.current, 0);
  assert.equal(manager.setFavor(NaN)?.current, 0);
  source = undefined;
  assert.equal(manager.getFavorReadModel(), null);
  assert.equal(manager.setFavor(2), null);
  assert.equal(character.getPlayState().favor?.balance, 0);
  source = { featureId: 'favor', spellcastTraitId: 'presence' };
  derived.values.set('primary:trait.presence', -1);
  assert.deepEqual(manager.getFavorReadModel(), { current: 0, maximum: 6, tributeGain: 0 });
  derived.values.set('primary:trait.presence', 2);
  assert.deepEqual(manager.getFavorReadModel(), { current: 0, maximum: 6, tributeGain: 2 });
});

test('Favor compensation restores exact absence or the saved row, keeping unrelated profile counters', () => {
  const { manager, character } = createHarness([], { resolveFavorSource: () => ({ featureId: 'favor' }) });
  const initial = manager.getFavorBalanceSnapshot()!;
  assert.deepEqual(initial, { kind: 'absent', ownerFeatureId: 'favor' });
  manager.setFavor(4);
  const saved = manager.getFavorBalanceSnapshot()!;
  manager.setFavor(5);
  manager.updateProfileCounter('primary', 'hope', 2);
  manager.restoreFavorBalance(saved);
  assert.equal(manager.getFavorReadModel()?.current, 4);
  manager.restoreFavorBalance(initial);
  assert.equal(character.getPlayState().favor, undefined);
  assert.equal(manager.getPrimaryProfilePlayState().hope, 2);
  assert.throws(() => manager.restoreFavorBalance({ kind: 'absent', ownerFeatureId: 'other' }), /current feature owner/iu);
  assert.throws(() => manager.restoreFavorBalance({
    kind: 'saved', ownerFeatureId: 'favor', state: { featureId: 'favor', balance: 8 },
  }), /invalid/iu);
});

test('Prayer Dice follows its source Spellcast trait without rewriting over-cap saved counts', () => {
  let source: { featureId: string; spellcastTraitId?: 'knowledge' } | undefined = { featureId: 'prayer-source' };
  const { manager, character, derived, enhancements } = createHarness([], { resolvePrayerDiceSource: () => source });
  const before = character.getPlayState();
  assert.deepEqual(manager.getPrayerDiceReadModel(), { featureId: 'prayer-source', current: 0, maximum: 0 });
  manager.setPrayerDiceCount(NaN); manager.setPrayerDiceCount(Number.MAX_SAFE_INTEGER + 1);
  manager.setPrayerDiceCount(4);
  assert.deepEqual(character.getPlayState(), before);
  source.spellcastTraitId = 'knowledge';
  const trait = CharacterScalarDefinition.TRAIT_KNOWLEDGE.key;
  derived.values.set(`primary:${trait}`, 6);
  derived.values.set('primary:trait.strength', 2);
  derived.values.set(`companion-sheet:${trait}`, 1);
  assert.equal(manager.setPrayerDiceCount(9)?.current, 6);
  derived.values.set(`primary:${trait}`, 3);
  const writes = character.replaceCount;
  assert.deepEqual(manager.getPrayerDiceReadModel(), { featureId: 'prayer-source', current: 3, maximum: 3 });
  assert.equal(character.getPlayState().prayerDice?.count, 6);
  assert.equal(character.replaceCount, writes);
  manager.setPrayerDiceCount(3);
  assert.equal(character.getPlayState().prayerDice?.count, 3);
  const edited = character.replaceCount;
  manager.setPrayerDiceCount(3);
  assert.equal(character.replaceCount, edited);
  derived.values.set(`primary:${trait}`, 7);
  assert.deepEqual(manager.getPrayerDiceReadModel(), { featureId: 'prayer-source', current: 3, maximum: 7 });
  assert.equal(manager.setPrayerDiceCount(2.8)?.current, 2);
  source = undefined;
  assert.equal(manager.getPrayerDiceReadModel(), null);
  assert.equal(manager.setPrayerDiceCount(0), null);
  assert.equal(character.getPlayState().prayerDice?.count, 2);
  source = { featureId: 'different-source', spellcastTraitId: 'knowledge' };
  assert.deepEqual(manager.getPrayerDiceReadModel(), { featureId: 'different-source', current: 0, maximum: 7 });
  source = { featureId: 'prayer-source', spellcastTraitId: 'knowledge' };
  derived.values.set(`primary:${trait}`, -1);
  assert.deepEqual(manager.getPrayerDiceReadModel(), { featureId: 'prayer-source', current: 0, maximum: 0 });
  manager.setPrayerDiceCount(0);
  assert.equal(character.getPlayState().prayerDice?.count, 0);
  assert.equal(manager.setPrayerDiceCount(-2)?.current, 0);
  assert.deepEqual(character.getPlayState().profiles, before.profiles);
  assert.deepEqual(enhancements.contributions, []);
});

test('Slayer Dice follows primary Proficiency without rewriting saved over-cap counts on read', () => {
  let source: { featureId: string } | undefined = { featureId: 'slayer-source' };
  const { manager, character, derived, enhancements } = createHarness([], { resolveSlayerDiceSource: () => source });
  const before = character.getPlayState();
  const proficiency = CharacterScalarDefinition.COMBAT_PROFICIENCY.key;
  assert.deepEqual(manager.getSlayerDiceReadModel(), { current: 0, maximum: 2 });
  manager.setSlayerDiceCount(NaN); manager.setSlayerDiceCount(Number.MAX_SAFE_INTEGER + 1);
  manager.setSlayerDiceCount(0);
  assert.deepEqual(character.getPlayState(), before);
  assert.equal(manager.setSlayerDiceCount(25)?.current, 2);
  derived.values.set(`primary:${proficiency}`, 1);
  const writes = character.replaceCount;
  assert.deepEqual(manager.getSlayerDiceReadModel(), { current: 1, maximum: 1 });
  assert.equal(character.getPlayState().slayerDice?.count, 2);
  assert.equal(character.replaceCount, writes);
  manager.setSlayerDiceCount(25);
  assert.equal(character.getPlayState().slayerDice?.count, 1);
  const edited = character.replaceCount;
  manager.setSlayerDiceCount(1);
  assert.equal(character.replaceCount, edited);
  derived.values.set(`primary:${proficiency}`, 3);
  assert.deepEqual(manager.getSlayerDiceReadModel(), { current: 1, maximum: 3 });
  assert.equal(manager.setSlayerDiceCount(2.9)?.current, 2);
  source = undefined;
  assert.equal(manager.getSlayerDiceReadModel(), null);
  assert.equal(manager.setSlayerDiceCount(0), null);
  assert.equal(character.getPlayState().slayerDice?.count, 2);
  source = { featureId: 'different' };
  assert.deepEqual(manager.getSlayerDiceReadModel(), { current: 0, maximum: 3 });
  source = { featureId: 'slayer-source' };
  derived.values.set(`primary:${proficiency}`, 0);
  assert.deepEqual(manager.getSlayerDiceReadModel(), { current: 0, maximum: 0 });
  manager.setSlayerDiceCount(0);
  assert.equal(character.getPlayState().slayerDice?.count, 0);
  derived.values.set(`primary:${proficiency}`, 3);
  assert.equal(manager.setSlayerDiceCount(-1)?.current, 0);
  assert.deepEqual(character.getPlayState().profiles, before.profiles);
  assert.deepEqual(enhancements.contributions, []);
});
