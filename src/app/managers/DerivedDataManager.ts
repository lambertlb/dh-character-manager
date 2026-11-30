import {normalizeExecutableEnhancementTemplateRecords,normalizeInspectedEnhancementTemplateRecords,validateEnhancementTemplateAmount} from '../enhancements/enhancementTemplateCodec';
import {createEnhancementEffectPlan} from '../enhancements/enhancementEffectPlan';
import type {
  AppEventBus,
  CharacterBaseScalarProfilesSnapshot,
  CharacterChangedEvent,
  ClassFeatureModuleSourceKind,
  CharacterScalarKey,
  ContributionDuration,
  DerivedDataEnhancementTemplateSource,
  DerivedDataProfileSnapshot,
  DerivedDataRequest,
  DerivedDataRequestResolution,
  DerivedDataRequestSubmission,
  DerivedDataState,
  DerivedScalarBreakdown,
  EnhancementContributionRequest,
  EnhancementEffectPlan,
  EnhancementEffectPlanEntry,
  EnhancementSourceIdentity,
  EnhancementEntry,
  EnhancementRequestSelectionInput,
  EnhancementRequestDefinitionInput,
  EnhancementProfileApplicability,
  EnhancementTemplateCapabilities,
  EnhancementTemplateDuration,
  EnhancementTemplateRecord,
  InspectedEnhancementTemplateRecord,
  NonScalarEnhancementTemplateEffect,
  ResourceChangeTemplateEffect,
  AllowanceTemplateEffect,
  CapabilityTemplateEffect,
  PlayerManagedRollRule,
  ICharacterBaseScalarSource,
  ICharacterStorageManager,
  IDerivedDataManager,
  IDerivedDataStorageManager,
  IEnhancementManager,
  PersistedEnhancementContribution,
  PersistedMulticlassSlotContribution,
  ScalarStepBatchResolutionInput,
  ScalarStepBatchDefinition,
  ScalarStepSourceKind,
  ScalarStepChoiceDefinition,
  ScalarStepRequestChoiceInput,
  ScalarStepRequestPreview,
} from '../types.ts';
import { CharacterScalarDefinition } from '../scalars/scalarDefinitions.generated.ts';

import { BaseManager, isRecord, uniqueStrings } from './BaseManager.ts';

type DerivedDataCharacterStorage = Pick<
  ICharacterStorageManager,
  | 'getDerivedDataRequests'
  | 'getDerivedDataContributions'
  | 'replaceDerivedDataRequests'
  | 'replaceDerivedDataContributions'
  | 'replaceDerivedDataState'
>;

interface DerivedDataManagerOptions {
  eventBus: AppEventBus;
  characterManager: DerivedDataCharacterStorage;
  baseScalarSource: ICharacterBaseScalarSource;
}

interface ProfileProjection {
  profileId: string;
  profileKind: string;
  baseValues: Map<CharacterScalarKey, number>;
  effectiveValues: Map<CharacterScalarKey, number>;
  breakdowns: Map<CharacterScalarKey, DerivedScalarBreakdown>;
}

interface ResolvedContributionFields {
  target: CharacterScalarKey;
  operation: PersistedEnhancementContribution['operation'];
  amount: PersistedEnhancementContribution['amount'];
  duration: ContributionDuration;
}

interface ScalarStepReplay {
  values: Map<CharacterScalarKey, number>;
  touchedTargets: Set<CharacterScalarKey>;
}

const CONTRIBUTION_DURATIONS = new Set<ContributionDuration>([
  'permanent',
  'until_short_rest',
  'until_long_rest',
  'until_removed',
  'conditional',
]);
const ENHANCEMENT_TEMPLATE_DURATION_KINDS = new Set([
  ...CONTRIBUTION_DURATIONS,
  'while_equipped',
  'while_carried',
  'until_next_rest',
]);

const OPERATIONS = new Set<PersistedEnhancementContribution['operation']>(['add', 'subtract', 'set']);
const ENHANCEMENT_DIE_SIZES = new Set([4, 6, 8, 10, 12, 20]);
const ENHANCEMENT_TEMPLATE_CAPABILITIES: EnhancementTemplateCapabilities = Object.freeze({
  operations: Object.freeze([...OPERATIONS]),
  amountKinds: Object.freeze(['fixed', 'dice', 'scalar_lookup'] as const),
  dieSizes: Object.freeze([...ENHANCEMENT_DIE_SIZES] as Array<4 | 6 | 8 | 10 | 12 | 20>),
  contributionDurations: Object.freeze([...CONTRIBUTION_DURATIONS]),
});
const CLASS_FEATURE_SOURCE_KINDS: ReadonlySet<ClassFeatureModuleSourceKind> = new Set([
  'classFeature',
  'subclassFoundation',
  'subclassCard',
]);
const SCALAR_STEP_SOURCE_KINDS: ReadonlySet<ScalarStepSourceKind> = new Set([...CLASS_FEATURE_SOURCE_KINDS, 'leveling']);
const SCALAR_STEP_DEFINITION_KEYS = new Set(['source', 'profileId', 'optionId', 'requestIds', 'choices']);
const SCALAR_STEP_SOURCE_KEYS = new Set(['sourceKind', 'sourceId']);
const SCALAR_STEP_CHOICE_KEYS = new Set([
  'id', 'label', 'target', 'catalogId', 'direction', 'catalogValues',
]);
const SCALAR_STEP_CATALOG_VALUE_KEYS = new Set(['value', 'label']);
const SCALAR_STEP_SELECTION_KEYS = new Set(['requestId', 'choiceId']);
const SCALAR_STEP_RESOLUTION_KEYS = new Set(['kind', 'choiceId']);
const CLASS_FEATURE_SCALAR_STEP_SOURCE_SYSTEM = 'class-feature';
const REQUEST_KEYS = new Set([
  'id', 'sourceKind', 'sourceId', 'profileId', 'appliedAtLevel', 'requestKind', 'status',
  'targetDomain', 'resolution', 'target', 'operation', 'amount', 'duration', 'createdAt',
  'chooseCount', 'bonusAmount', 'templateId', 'featureId', 'boxId', 'optionId', 'tier', 'prompt',
]);
const CONTRIBUTION_KEYS = new Set([
  'id', 'sourceKind', 'sourceId', 'profileId', 'appliedAtLevel', 'target', 'operation',
  'amount', 'duration', 'requestId', 'requestKind', 'targetDomain', 'optionKind',
  'templateId', 'featureId', 'boxId', 'optionId', 'sourceSystem', 'equipmentId',
  'enhancementId', 'selectedExperienceIds',
]);
const MULTICLASS_CONTRIBUTION_KEYS = new Set([
  'id', 'sourceKind', 'sourceId', 'profileId', 'appliedAtLevel', 'kind', 'value', 'duration',
]);

function requireString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`${label} is required.`);
  }
  return value.trim();
}

function requireFiniteNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number.`);
  }
  return value;
}

function requireKnownKeys(value: object, allowedKeys: ReadonlySet<string>, label: string): void {
  for (const key of Object.keys(value)) {
    if (!allowedKeys.has(key)) {
      throw new Error(`${label} contains unsupported field: ${key}.`);
    }
  }
}





function compareScalarStepRequests(left: DerivedDataRequest, right: DerivedDataRequest): number {
  const levelOrder = left.sourceKind === 'leveling' && right.sourceKind === 'leveling'
    ? (left.appliedAtLevel ?? 0) - (right.appliedAtLevel ?? 0) : 0;
  const leftIdentity = left.boxId ?? left.id;
  const rightIdentity = right.boxId ?? right.id;
  return levelOrder || leftIdentity.localeCompare(rightIdentity) || left.id.localeCompare(right.id);
}

function createScalarStepBatchSourceId(definition: ScalarStepBatchDefinition): string {
  return [definition.source.sourceId, definition.profileId, definition.optionId]
    .map((value) => encodeURIComponent(value))
    .join(':')
    .replace(/^/u, 'scalar-step:');
}

function isOwnedScalarStepContribution(entry: EnhancementEntry, kinds: ReadonlySet<ScalarStepSourceKind>): boolean {
  if (!isScalarEnhancementContribution(entry) || entry.requestKind !== 'scalar-step') return false;
  const system = entry.sourceKind === 'leveling' ? 'leveling' : CLASS_FEATURE_SCALAR_STEP_SOURCE_SYSTEM;
  return kinds.has(entry.sourceKind as ScalarStepSourceKind) && entry.sourceSystem === system;
}

function scalarStepAppliedLevel(definition: ScalarStepBatchDefinition, requests: DerivedDataRequest[], target: CharacterScalarKey): number | undefined {
  if (definition.source.sourceKind !== 'leveling') return undefined;
  const levels = requests.flatMap((request) => {
    const choice = definition.choices.find((entry) => entry.id === readScalarStepChoiceId(request));
    return choice?.target === target && request.appliedAtLevel !== undefined ? [request.appliedAtLevel] : [];
  });
  return levels.length ? Math.max(...levels) : undefined;
}

function readScalarStepChoiceId(request: DerivedDataRequest): string | null {
  if (request.status !== 'resolved' || !isRecord(request.resolution)) return null;
  return typeof request.resolution.choiceId === 'string' ? request.resolution.choiceId : null;
}

function replaceExactSourceBatch<T>(
  entries: readonly T[],
  matches: (entry: T) => boolean,
  replacements: readonly T[],
): T[] {
  const firstIndex = entries.findIndex(matches);
  const next = entries.filter((entry) => !matches(entry));
  next.splice(firstIndex < 0 ? next.length : Math.min(firstIndex, next.length), 0, ...replacements);
  return next;
}





function readOptionalRequiredString(value: unknown, label: string): string | undefined {
  return value === undefined ? undefined : requireString(value, label);
}







function cloneState(state: DerivedDataState): DerivedDataState {
  return structuredClone(state);
}

function firstDefined<T>(preferred: T | undefined, fallback: T | undefined): T | undefined {
  return preferred === undefined ? fallback : preferred;
}

function copyDefinedRequestMetadata(
  contribution: PersistedEnhancementContribution,
  request: DerivedDataRequest,
): void {
  const keys = ['appliedAtLevel', 'templateId', 'featureId', 'boxId', 'optionId'] as const;
  for (const key of keys) {
    const value = request[key];
    if (value !== undefined) {
      Object.assign(contribution, { [key]: value });
    }
  }
}

function containsSourceProfile(value: unknown): boolean {
  if (value === 'sourceProfile') {
    return true;
  }
  if (Array.isArray(value)) {
    return value.some(containsSourceProfile);
  }
  return isRecord(value) && Object.values(value).some(containsSourceProfile);
}

function readTemplateDuration(value: unknown): ContributionDuration {
  const candidate = isRecord(value) ? value.kind : value;
  if (candidate === 'persistent') {
    return 'permanent';
  }
  if (typeof candidate === 'string' && CONTRIBUTION_DURATIONS.has(candidate as ContributionDuration)) {
    return candidate as ContributionDuration;
  }
  throw new Error('Enhancement duration is required.');
}

function isMulticlassSlotContribution(entry: EnhancementEntry): entry is PersistedMulticlassSlotContribution {
  return 'kind' in entry && entry.kind === 'multiclass-slot';
}

function isScalarEnhancementContribution(entry: EnhancementEntry): entry is PersistedEnhancementContribution {
  return !isMulticlassSlotContribution(entry);
}

function isPendingMulticlassRequest(request: DerivedDataRequest): boolean {
  return request.requestKind === 'multiclass'
    && request.targetDomain === 'class'
    && request.status === 'pending';
}

function sameTarget(
  left: PersistedEnhancementContribution,
  right: PersistedEnhancementContribution,
): boolean {
  return left.profileId === right.profileId && left.target === right.target;
}

function validateScopedContributionRows(
  batch: EnhancementContributionRequest,
  sourceKind: string,
  sourceSystem: string,
): PersistedEnhancementContribution[] {
  for (const entry of batch.contributions) {
    if (entry.sourceKind !== sourceKind || entry.sourceId !== batch.sourceId || entry.sourceSystem !== sourceSystem) {
      throw new Error('Contribution must match its batch identity and scoped source system.');
    }
  }
  return structuredClone(batch.contributions);
}

export class DerivedDataManager extends BaseManager implements
  IDerivedDataManager,
  IEnhancementManager,
  IDerivedDataStorageManager {
  readonly #eventBus: AppEventBus;
  readonly #characterManager: DerivedDataCharacterStorage;
  readonly #baseScalarSource: ICharacterBaseScalarSource;
  readonly #characterChangedHandler: (event: CharacterChangedEvent) => void;

  #requests: DerivedDataRequest[];
  #contributions: EnhancementEntry[];
  #profiles = new Map<string, ProfileProjection>();
  #revision = 0;
  #ledgerRevision = 0;
  #ledgerPersistenceDepth = 0;
  #isRecomputing = false;
  #followUpRequested = false;
  #pendingFullRebuild = false;

  constructor(options: DerivedDataManagerOptions) {
    super();
    this.#eventBus = options.eventBus;
    this.#characterManager = options.characterManager;
    this.#baseScalarSource = options.baseScalarSource;
    this.#replaceBaseProfiles(this.#baseScalarSource.getBaseScalarProfilesSnapshot());
    this.#requests = this.#validateRequests(this.#characterManager.getDerivedDataRequests());
    this.#contributions = this.#validateContributions(this.#characterManager.getDerivedDataContributions());
    this.#deriveAllProfiles();
    this.#characterChangedHandler = (event) => this.#onCharacterChanged(event);
    this.#eventBus.on('character:changed', this.#characterChangedHandler);
  }

  getEnhancementTemplateCapabilities(): EnhancementTemplateCapabilities {
    return ENHANCEMENT_TEMPLATE_CAPABILITIES;
  }

  normalizeEnhancementTemplateRecords(records:unknown):EnhancementTemplateRecord[]|undefined {return normalizeExecutableEnhancementTemplateRecords(records);}

  inspectEnhancementTemplateRecords(records:unknown):EnhancementEffectPlan {return createEnhancementEffectPlan(normalizeInspectedEnhancementTemplateRecords(records));}

  getSnapshot(): DerivedDataState;
  getSnapshot(profileId: string): DerivedDataProfileSnapshot;
  getSnapshot(profileId?: string): DerivedDataState | DerivedDataProfileSnapshot {
    if (profileId === undefined) {
      return cloneState({ requests: this.#requests, contributions: this.#contributions });
    }
    return this.#createProfileSnapshot(this.#requireProfile(profileId));
  }

  getSnapshots(): DerivedDataProfileSnapshot[] {
    return [...this.#profiles.values()].map((profile) => this.#createProfileSnapshot(profile));
  }

  getPendingRequests(): DerivedDataRequest[] {
    return structuredClone(this.#requests.filter((request) => request.status === 'pending'));
  }

  getPendingMulticlassRequests(): DerivedDataRequest[] {
    return structuredClone(this.#requests.filter(isPendingMulticlassRequest));
  }

  hasPendingMulticlassRequest(): boolean {
    return this.#requests.some(isPendingMulticlassRequest);
  }

  getContribution(id: string): EnhancementEntry | null {
    const contribution = this.#contributions.find((entry) => entry.id === id);
    return contribution ? structuredClone(contribution) : null;
  }

  getActiveMulticlassContributions(): PersistedMulticlassSlotContribution[] {
    return structuredClone(this.#contributions.filter(isMulticlassSlotContribution));
  }

  hasActiveMulticlassContribution(): boolean {
    return this.#contributions.some(isMulticlassSlotContribution);
  }

  addRequest(request: DerivedDataRequest): DerivedDataState {
    const existingIndex = this.#requests.findIndex((entry) => entry.id === request.id);
    const next = [...this.#requests];
    if (existingIndex >= 0) {
      next[existingIndex] = structuredClone(request);
    } else {
      next.push(structuredClone(request));
    }
    return this.replaceAllRequests(next);
  }

  removeRequest(id: string): DerivedDataState {
    return this.#commitLedger(this.#requests.filter((request) => request.id !== id), this.#contributions);
  }

  resolveRequest(id: string, resolution: DerivedDataRequestResolution): DerivedDataState {
    const request = this.#requests.find((entry) => entry.id === id);
    if (!request) {
      return this.getSnapshot();
    }
    const resolved = this.#resolveContributionFields(request, resolution);
    const contribution: PersistedEnhancementContribution = {
      id: `resolved:${request.id}`,
      sourceKind: request.sourceKind,
      sourceId: request.id,
      profileId: request.profileId,
      ...resolved,
      requestId: request.id,
    };
    copyDefinedRequestMetadata(contribution, request);
    return this.#commitLedger(
      this.#requests.filter((entry) => entry.id !== id),
      [...this.#contributions.filter((entry) => entry.id !== contribution.id), contribution],
    );
  }

  resolveRequestWithSelections(
    id: string,
    selections: readonly EnhancementRequestSelectionInput[],
  ): DerivedDataState {
    const request = this.#requests.find((entry) => entry.id === id);
    if (!request) {
      return this.getSnapshot();
    }
    if (selections.length === 0) {
      throw new Error(`Request ${request.id} requires at least one fixed contribution.`);
    }
    const ids = new Set<string>();
    const contributions = selections.map((selection) => {
      const selectionId = requireString(selection.selectionId, 'Request selection id');
      if (ids.has(selectionId)) throw new Error(`Request ${request.id} selection ids must be unique.`);
      ids.add(selectionId);
      const resolved = this.#resolveContributionFields(request, {
        target: selection.target,
        operation: selection.operation,
        amount: selection.amount,
        duration: selection.duration,
      });
      const contribution: PersistedEnhancementContribution = {
        id: `resolved:${request.id}:${selectionId}`,
        sourceKind: request.sourceKind,
        sourceId: request.id,
        profileId: request.profileId,
        ...resolved,
        requestId: request.id,
        requestKind: request.requestKind,
        targetDomain: request.targetDomain,
        ...(selection.selectedExperienceIds
          ? { selectedExperienceIds: uniqueStrings(selection.selectedExperienceIds) }
          : {}),
      };
      copyDefinedRequestMetadata(contribution, request);
      return contribution;
    });

    const replacementIds = new Set(contributions.map((entry) => entry.id));
    return this.#commitLedger(
      this.#requests.filter((entry) => entry.id !== id),
      [
        ...this.#contributions.filter((entry) => !replacementIds.has(entry.id)),
        ...contributions,
      ],
    );
  }

  getScalarStepRequestPreview(
    definitionInput: ScalarStepBatchDefinition,
    requestId: string,
    draftSelectionInputs: readonly ScalarStepRequestChoiceInput[] = [],
  ): ScalarStepRequestPreview | null {
    const definition = this.#validateScalarStepBatchDefinition(definitionInput);
    if (!definition.requestIds.includes(requestId)) return null;
    const draftSelections = this.#validateScalarStepSelections(definition, draftSelectionInputs, false);
    const requests = this.#applyScalarStepSelections(
      this.#getScalarStepRequests(definition, this.#requests),
      draftSelections,
    );
    const request = requests.find((entry) => entry.id === requestId);
    if (!request) return null;
    const current = this.#replayScalarSteps(definition, requests, requestId);
    return {
      requestId,
      status: request.status as ScalarStepRequestPreview['status'],
      selectedChoiceId: readScalarStepChoiceId(request),
      choices: definition.choices.map((choice) => {
        const currentValue = this.#readScalarStepReplayValue(definition, current, choice.target);
        const index = choice.catalogValues.findIndex((entry) => entry.value === currentValue);
        const result = choice.catalogValues[index + choice.direction] ?? null;
        return {
          id: choice.id,
          label: choice.label,
          currentValue,
          currentLabel: this.#requireScalarStepCatalogLabel(choice, currentValue),
          resultValue: result?.value ?? null,
          resultLabel: result?.label ?? 'Unavailable',
          canApply: result !== null,
        };
      }),
    };
  }

  resolveScalarStepRequestBatches(
    inputs: readonly ScalarStepBatchResolutionInput[],
  ): DerivedDataState {
    if (!Array.isArray(inputs)) throw new Error('Scalar-step batch resolutions are invalid.');
    const batches = inputs.map((input) => {
      if (!isRecord(input) || !Object.hasOwn(input, 'selections')) {
        throw new Error('Scalar-step batch resolution is invalid.');
      }
      const { selections: selectionInputs, ...definitionInput } = input;
      const definition = this.#validateScalarStepBatchDefinition(
        definitionInput as unknown as ScalarStepBatchDefinition,
      );
      const selections = this.#validateScalarStepSelections(definition, selectionInputs, true);
      return { definition, selections };
    });
    const batchSources = new Set<string>();
    for (const { definition } of batches) {
      const identity = `${definition.source.sourceKind}:${createScalarStepBatchSourceId(definition)}`;
      if (batchSources.has(identity)) throw new Error(`Duplicate scalar-step batch source: ${identity}`);
      batchSources.add(identity);
    }
    let nextRequests = structuredClone(this.#requests);
    for (const { definition, selections } of batches) {
      this.#getScalarStepRequests(definition, nextRequests);
      const selectionById = new Map(selections.map((entry) => [entry.requestId, entry.choiceId]));
      nextRequests = nextRequests.map((request) => selectionById.has(request.id) ? {
        ...request,
        status: 'resolved',
        resolution: { kind: 'scalar_step', choiceId: selectionById.get(request.id)! },
      } : request);
    }
    let nextContributions = structuredClone(this.#contributions);
    for (const { definition } of batches) {
      const replacements = this.#createScalarStepBatchContributions(
        definition,
        this.#getScalarStepRequests(definition, nextRequests),
      );
      const sourceId = createScalarStepBatchSourceId(definition);
      nextContributions = replaceExactSourceBatch(
        nextContributions,
        (entry) => entry.sourceKind === definition.source.sourceKind && entry.sourceId === sourceId,
        replacements,
      );
    }
    return this.#commitLedger(nextRequests, nextContributions);
  }

  reconcileScalarStepRequestBatches(
    definitionInputs: readonly ScalarStepBatchDefinition[],
    sourceKinds: readonly ScalarStepSourceKind[] = [...CLASS_FEATURE_SOURCE_KINDS],
  ): DerivedDataState {
    const scope = this.#validateScalarStepScope(sourceKinds);
    const definitions = definitionInputs.map((definition) => (
      this.#validateScalarStepBatchDefinition(definition)
    ));
    const sourceIds = new Set<string>();
    const contributions = definitions.flatMap((definition) => {
      if (!scope.has(definition.source.sourceKind)) throw new Error('Scalar-step batch is outside declared ownership scope.');
      const sourceId = `${definition.source.sourceKind}:${createScalarStepBatchSourceId(definition)}`;
      if (sourceIds.has(sourceId)) throw new Error(`Duplicate scalar-step batch source: ${sourceId}`);
      sourceIds.add(sourceId);
      return this.#createScalarStepBatchContributions(
        definition,
        this.#getScalarStepRequests(definition, this.#requests),
      );
    });
    return this.#commitLedger(
      this.#requests,
      [
        ...this.#contributions.filter((entry) => !isOwnedScalarStepContribution(entry, scope)),
        ...contributions,
      ],
    );
  }

  #createScalarStepBatchContributions(
    definition: ScalarStepBatchDefinition,
    requests: DerivedDataRequest[],
  ): PersistedEnhancementContribution[] {
    const replay = this.#replayScalarSteps(definition, requests);
    const sourceId = createScalarStepBatchSourceId(definition);
    return [...replay.touchedTargets].sort().map((target) => ({
      id: `${definition.source.sourceKind}:${sourceId}:${encodeURIComponent(target)}`,
      sourceKind: definition.source.sourceKind,
      sourceId,
      profileId: definition.profileId,
      target,
      operation: 'set',
      amount: { kind: 'fixed', value: replay.values.get(target) as number },
      duration: 'until_removed',
      requestKind: 'scalar-step',
      targetDomain: 'scalars',
      optionId: definition.optionId,
      sourceSystem: definition.source.sourceKind === 'leveling' ? 'leveling' : CLASS_FEATURE_SCALAR_STEP_SOURCE_SYSTEM,
      ...(scalarStepAppliedLevel(definition, requests, target) !== undefined
        ? { appliedAtLevel: scalarStepAppliedLevel(definition, requests, target) } : {}),
    }));
  }

  #replayScalarSteps(
    definition: ScalarStepBatchDefinition,
    requests: DerivedDataRequest[],
    stopBeforeRequestId?: string,
  ): ScalarStepReplay {
    const replay: ScalarStepReplay = { values: new Map(), touchedTargets: new Set() };
    for (const request of [...requests].sort(compareScalarStepRequests)) {
      if (request.id === stopBeforeRequestId) break;
      const choiceId = readScalarStepChoiceId(request);
      if (!choiceId) continue;
      const choice = definition.choices.find((entry) => entry.id === choiceId);
      if (!choice) throw new Error(`Scalar-step choice is unavailable: ${choiceId}`);
      const current = this.#readScalarStepReplayValue(definition, replay, choice.target);
      const index = choice.catalogValues.findIndex((entry) => entry.value === current);
      const next = choice.catalogValues[index + choice.direction];
      if (index < 0 || !next) {
        throw new Error(`Scalar-step choice ${choice.id} exceeds its ordered catalog.`);
      }
      replay.values.set(choice.target, next.value);
      replay.touchedTargets.add(choice.target);
    }
    return replay;
  }

  #applyScalarStepSelections(
    requests: DerivedDataRequest[],
    selections: readonly ScalarStepRequestChoiceInput[],
  ): DerivedDataRequest[] {
    const choices = new Map(selections.map((entry) => [entry.requestId, entry.choiceId]));
    return requests.map((request) => choices.has(request.id) ? {
      ...request,
      status: 'resolved',
      resolution: { kind: 'scalar_step', choiceId: choices.get(request.id)! },
    } : request);
  }

  #validateScalarStepSelections(
    definition: ScalarStepBatchDefinition,
    inputs: unknown,
    requireComplete: boolean,
  ): ScalarStepRequestChoiceInput[] {
    if (!Array.isArray(inputs)) throw new Error('Scalar-step selections are invalid.');
    const requestIds = new Set(definition.requestIds);
    const choiceIds = new Set(definition.choices.map((choice) => choice.id));
    const selectedRequestIds = new Set<string>();
    const selections = inputs.map((input) => {
      if (!isRecord(input)) throw new Error('Scalar-step selection is invalid.');
      requireKnownKeys(input, SCALAR_STEP_SELECTION_KEYS, 'Scalar-step selection');
      const requestId = requireString(input.requestId, 'Scalar-step selection request id');
      const choiceId = requireString(input.choiceId, 'Scalar-step selection choice id');
      if (!requestIds.has(requestId)) throw new Error(`Scalar-step request not found: ${requestId}`);
      if (!choiceIds.has(choiceId)) throw new Error(`Scalar-step choice not found: ${choiceId}`);
      if (selectedRequestIds.has(requestId)) throw new Error(`Duplicate scalar-step selection: ${requestId}`);
      selectedRequestIds.add(requestId);
      return { requestId, choiceId };
    });
    if (requireComplete && selections.length !== definition.requestIds.length) {
      throw new Error('Scalar-step batch resolution requires one choice for every request.');
    }
    return selections;
  }

  #readScalarStepReplayValue(
    definition: ScalarStepBatchDefinition,
    replay: ScalarStepReplay,
    target: CharacterScalarKey,
  ): number {
    return replay.values.get(target) ?? this.getScalarBreakdownExcludingSource(
      target,
      {
        sourceKind: definition.source.sourceKind,
        sourceId: createScalarStepBatchSourceId(definition),
      },
      definition.profileId,
    ).effectiveValue;
  }

  #requireScalarStepCatalogLabel(choice: ScalarStepChoiceDefinition, value: number): string {
    const catalogValue = choice.catalogValues.find((entry) => entry.value === value);
    if (!catalogValue) throw new Error(`Scalar-step value ${value} is absent from catalog ${choice.catalogId}.`);
    return catalogValue.label;
  }

  #getScalarStepRequests(
    definition: ScalarStepBatchDefinition,
    requests: readonly DerivedDataRequest[],
  ): DerivedDataRequest[] {
    const requestsById = new Map(requests.map((request) => [request.id, request]));
    return definition.requestIds.map((requestId) => {
      const request = requestsById.get(requestId);
      if (!request) throw new Error(`Scalar-step request not found: ${requestId}`);
      if (request.profileId !== definition.profileId
        || request.optionId !== definition.optionId
        || request.requestKind !== 'scalar-step'
        || request.targetDomain !== 'scalars') {
        throw new Error(`Scalar-step request ${request.id} does not match its exact batch definition.`);
      }
      return request;
    });
  }

  #validateScalarStepScope(kinds: readonly ScalarStepSourceKind[]): ReadonlySet<ScalarStepSourceKind> {
    if (!Array.isArray(kinds) || kinds.length === 0) throw new Error('Scalar-step ownership scope must not be empty.');
    if (kinds.some((kind) => !SCALAR_STEP_SOURCE_KINDS.has(kind))) throw new Error('Scalar-step ownership scope is invalid.');
    return new Set(kinds);
  }

  #validateScalarStepBatchDefinition(input: ScalarStepBatchDefinition): ScalarStepBatchDefinition {
    requireKnownKeys(input, SCALAR_STEP_DEFINITION_KEYS, 'Scalar-step batch definition');
    requireKnownKeys(input.source, SCALAR_STEP_SOURCE_KEYS, 'Scalar-step source');
    if (!SCALAR_STEP_SOURCE_KINDS.has(input.source.sourceKind)) {
      throw new Error('Scalar-step source kind is invalid.');
    }
    const definition = structuredClone(input);
    definition.source.sourceId = requireString(definition.source.sourceId, 'Scalar-step source id');
    definition.profileId = requireString(definition.profileId, 'Scalar-step profile id');
    definition.optionId = requireString(definition.optionId, 'Scalar-step option id');
    this.#requireProfile(definition.profileId);
    definition.requestIds = uniqueStrings(definition.requestIds.map((id) => requireString(id, 'Scalar-step request id')));
    if (definition.requestIds.length !== input.requestIds.length) {
      throw new Error('Scalar-step request ids must be unique.');
    }
    definition.choices = this.#validateScalarStepChoices(definition.choices, definition.profileId);
    return definition;
  }

  #validateScalarStepChoices(
    choices: ScalarStepChoiceDefinition[],
    profileId: string,
  ): ScalarStepChoiceDefinition[] {
    if (!Array.isArray(choices) || choices.length === 0) {
      throw new Error('Scalar-step choices are required.');
    }
    const ids = new Set<string>();
    return choices.map((choice) => {
      requireKnownKeys(choice, SCALAR_STEP_CHOICE_KEYS, 'Scalar-step choice');
      choice.id = requireString(choice.id, 'Scalar-step choice id');
      choice.label = requireString(choice.label, `Scalar-step choice ${choice.id} label`);
      choice.catalogId = requireString(choice.catalogId, `Scalar-step choice ${choice.id} catalog id`);
      if (ids.has(choice.id)) throw new Error(`Duplicate scalar-step choice id: ${choice.id}`);
      ids.add(choice.id);
      if (choice.direction !== -1 && choice.direction !== 1) throw new Error(`Scalar-step choice ${choice.id} direction is invalid.`);
      this.#requireAvailableScalarKey(choice.target, this.#requireProfile(profileId));
      this.#validateScalarStepCatalog(choice);
      return choice;
    });
  }

  #validateScalarStepCatalog(choice: ScalarStepChoiceDefinition): void {
    if (!Array.isArray(choice.catalogValues) || choice.catalogValues.length === 0) {
      throw new Error(`Scalar-step choice ${choice.id} catalog is empty.`);
    }
    const values = new Set<number>();
    for (const entry of choice.catalogValues) {
      requireKnownKeys(entry, SCALAR_STEP_CATALOG_VALUE_KEYS, `Scalar-step choice ${choice.id} catalog value`);
      entry.value = requireFiniteNumber(entry.value, `Scalar-step choice ${choice.id} catalog value`);
      entry.label = requireString(entry.label, `Scalar-step choice ${choice.id} catalog label`);
      if (values.has(entry.value)) throw new Error(`Scalar-step choice ${choice.id} catalog values must be unique.`);
      values.add(entry.value);
    }
  }

  #resolveContributionFields(
    request: DerivedDataRequest,
    resolution: DerivedDataRequestResolution,
  ): ResolvedContributionFields {
    const target = firstDefined(resolution.target, request.target);
    const operation = firstDefined(resolution.operation, request.operation);
    const amount = firstDefined(resolution.amount, request.amount);
    const duration = firstDefined(resolution.duration, request.duration);
    if ([target, operation, amount, duration].some((value) => value === undefined)) {
      throw new Error(`Request ${request.id} cannot be resolved without a fixed scalar contribution.`);
    }
    if (amount?.kind !== 'fixed') {
      throw new Error(`Request ${request.id} cannot be resolved without a fixed scalar contribution.`);
    }
    return {
      target: target as CharacterScalarKey,
      operation: operation as PersistedEnhancementContribution['operation'],
      amount: { kind: 'fixed', value: requireFiniteNumber(amount.value, 'Resolution amount') },
      duration: duration as ContributionDuration,
    };
  }

  resolveMulticlassRequest(id: string): PersistedMulticlassSlotContribution | null {
    const request = this.#requests.find((entry) => entry.id === id && isPendingMulticlassRequest(entry));
    if (!request) {
      return null;
    }
    const contribution: PersistedMulticlassSlotContribution = {
      id: `contrib:${request.id}`,
      sourceKind: request.sourceKind,
      sourceId: request.sourceId,
      profileId: request.profileId,
      appliedAtLevel: request.appliedAtLevel,
      kind: 'multiclass-slot',
      value: 1,
      duration: 'until_removed',
    };
    this.#commitLedger(
      this.#requests.filter((entry) => entry.id !== id),
      [...this.#contributions.filter((entry) => entry.id !== contribution.id), contribution],
    );
    return structuredClone(contribution);
  }

  expireContributionsByDuration(
    durations: ContributionDuration | readonly ContributionDuration[],
  ): DerivedDataState {
    const expired = new Set(Array.isArray(durations) ? durations : [durations]);
    return this.#commitLedger(
      this.#requests,
      this.#contributions.filter((entry) => !expired.has(entry.duration)),
    );
  }

  reconcileSourceRequests(submission: DerivedDataRequestSubmission): DerivedDataState {
    const sourceKind = requireString(submission.sourceKind, 'Request source kind');
    const sourceId = requireString(submission.sourceId, 'Request source id');
    const submitted = this.#validateRequests(submission.requests);
    const immediate = submitted
      .filter((request) => this.#isImmediatelyResolvable(request))
      .map((request) => this.#createImmediateContribution(request));
    const pending = submitted.filter((request) => !this.#isImmediatelyResolvable(request));
    const next = replaceExactSourceBatch(
      this.#requests,
      (request) => request.sourceKind === sourceKind && request.sourceId === sourceId,
      pending,
    );
    const nextContributions = submitted.length === 0
      ? this.#contributions
      : replaceExactSourceBatch(
          this.#contributions,
          (entry) => entry.sourceKind === sourceKind && entry.sourceId === sourceId,
          immediate,
        );
    return this.#commitLedger(next, nextContributions, { publishRequestsForResolution: immediate.length > 0 });
  }

  addContribution(entry: EnhancementEntry): DerivedDataState {
    const existingIndex = this.#contributions.findIndex((candidate) => candidate.id === entry.id);
    const next = [...this.#contributions];
    if (existingIndex >= 0) {
      next[existingIndex] = structuredClone(entry);
    } else {
      next.push(structuredClone(entry));
    }
    return this.#commitLedger(this.#requests, next);
  }

  removeContribution(id: string): DerivedDataState {
    return this.#commitLedger(
      this.#requests,
      this.#contributions.filter((entry) => entry.id !== id),
    );
  }

  removeContributionsBySource(sourceKind: string, sourceId: string): DerivedDataState {
    return this.#commitLedger(
      this.#requests,
      this.#contributions.filter(
        (entry) => entry.sourceKind !== sourceKind || entry.sourceId !== sourceId,
      ),
    );
  }

  removeRequestsAndContributionsBySource(
    sourceKind: string,
    sourceIds: string | readonly string[],
  ): DerivedDataState {
    const ids = new Set(typeof sourceIds === 'string' ? [sourceIds] : sourceIds);
    return this.#commitLedger(
      this.#requests.filter((entry) => entry.sourceKind !== sourceKind || !ids.has(entry.sourceId)),
      this.#contributions.filter((entry) => entry.sourceKind !== sourceKind || !ids.has(entry.sourceId)),
    );
  }

  reconcileSourceContributions(request: EnhancementContributionRequest): DerivedDataState {
    const sourceKind = requireString(request.sourceKind, 'Contribution source kind');
    const sourceId = requireString(request.sourceId, 'Contribution source id');
    const next = replaceExactSourceBatch(
      this.#contributions,
      (entry) => entry.sourceKind === sourceKind && entry.sourceId === sourceId,
      structuredClone(request.contributions),
    );
    return this.#commitLedger(this.#requests, next);
  }

  reconcileSourceContributionBatches(
    scope: { sourceKind: string; sourceSystem: string },
    batches: readonly EnhancementContributionRequest[],
  ): DerivedDataState {
    const sourceKind = requireString(scope.sourceKind, 'Contribution source kind');
    const sourceSystem = requireString(scope.sourceSystem, 'Contribution source system');
    const sourceIds = new Set<string>();
    const next = batches.flatMap((batch) => {
      const sourceId = requireString(batch.sourceId, 'Contribution source id');
      if (batch.sourceKind !== sourceKind || sourceIds.has(sourceId)) {
        throw new Error('Contribution batches must match scope and have unique sources.');
      }
      sourceIds.add(sourceId);
      return validateScopedContributionRows(batch, sourceKind, sourceSystem);
    });
    return this.#commitLedger(this.#requests, [
      ...this.#contributions.filter((entry) => entry.sourceKind !== sourceKind || !('sourceSystem' in entry) || entry.sourceSystem !== sourceSystem),
      ...next,
    ]);
  }

  getContributionsBySource(sourceKind: string, sourceId: string): EnhancementEntry[] {
    return structuredClone(this.#contributions.filter(
      (entry) => entry.sourceKind === sourceKind && entry.sourceId === sourceId,
    ));
  }

  getDerivedScalarValue(key: CharacterScalarKey, profileId = 'primary'): number {
    const profile = this.#requireProfile(profileId);
    const value = profile.effectiveValues.get(key);
    if (value === undefined) {
      throw new Error(`Scalar key ${key} is not available for profile ${profileId}.`);
    }
    return value;
  }

  getScalarBreakdown(key: CharacterScalarKey, profileId = 'primary'): DerivedScalarBreakdown {
    const profile = this.#requireProfile(profileId);
    const breakdown = profile.breakdowns.get(key);
    if (!breakdown) {
      throw new Error(`Scalar key ${key} is not available for profile ${profileId}.`);
    }
    return structuredClone(breakdown);
  }

  getScalarBreakdownExcludingSource(
    key: CharacterScalarKey,
    source: EnhancementSourceIdentity,
    profileId = 'primary',
  ): DerivedScalarBreakdown {
    const breakdown = this.getScalarBreakdown(key, profileId);
    const contributions = breakdown.contributions.filter((entry) => (
      entry.sourceKind !== source.sourceKind || entry.sourceId !== source.sourceId
    ));
    const setEntry = contributions.find((entry) => entry.operation === 'set');
    let effectiveValue = setEntry?.amount.value ?? breakdown.baseValue;
    for (const entry of contributions) {
      if (entry.operation === 'add') effectiveValue += entry.amount.value;
      if (entry.operation === 'subtract') effectiveValue -= entry.amount.value;
    }
    return { ...breakdown, effectiveValue, contributions };
  }

  replaceAllRequests(requests: DerivedDataRequest[]): DerivedDataState {
    const canonical = this.#validateRequests(requests);
    const immediate = canonical
      .filter((request) => this.#isImmediatelyResolvable(request))
      .map((request) => this.#createImmediateContribution(request));
    const pending = canonical.filter((request) => !this.#isImmediatelyResolvable(request));
    const immediateIds = new Set(immediate.map((entry) => entry.id));
    const contributions = [
      ...this.#contributions.filter((entry) => !immediateIds.has(entry.id)),
      ...immediate,
    ];
    return this.#commitLedger(pending, contributions, { publishRequestsForResolution: immediate.length > 0 });
  }

  replaceAllContributions(entries: EnhancementEntry[]): DerivedDataState {
    return this.#commitLedger(this.#requests, entries);
  }

  createContributionsFromEnhancementRecords(
    records: unknown,
    source: DerivedDataEnhancementTemplateSource,
  ): PersistedEnhancementContribution[] {
    if (!Array.isArray(records)) {
      return [];
    }
    const contributions: PersistedEnhancementContribution[] = [];
    for (const [recordIndex, rawRecord] of records.entries()) {
      const profile = this.#requireProfile(source.profileId);
      contributions.push(...this.#translateEnhancementRecord(
        rawRecord,
        recordIndex,
        source,
        profile,
        new Map(profile.effectiveValues),
        false,
      ));
    }
    return this.#validateContributions(contributions).filter(isScalarEnhancementContribution);
  }

  #translateEnhancementRecord(
    rawRecord: unknown,
    recordIndex: number,
    source: DerivedDataEnhancementTemplateSource,
    profile: ProfileProjection,
    lookupValues: ReadonlyMap<CharacterScalarKey, number>,
    qualifyProfileId: boolean,
  ): PersistedEnhancementContribution[] {
    if (!isRecord(rawRecord)) {
      throw new Error(`Enhancement record ${recordIndex + 1} must be an object.`);
    }
    if (containsSourceProfile(rawRecord)) {
      throw new Error('sourceProfile templates must be resolved to an exact profileId by the owning manager.');
    }
    const templateId = requireString(rawRecord.id, `Enhancement record ${recordIndex + 1} id`);
    const duration = readTemplateDuration(rawRecord.duration);
    if (!Array.isArray(rawRecord.effects)) {
      throw new Error(`Enhancement record ${templateId} effects are required.`);
    }
    return rawRecord.effects.flatMap((rawEffect, effectIndex) => {
      const translated = this.#translateEnhancementEffect(
        rawEffect,
        effectIndex,
        templateId,
        duration,
        source,
        profile,
        lookupValues,
        qualifyProfileId,
      );
      return translated ? [translated] : [];
    });
  }

  #translateEnhancementEffect(
    rawEffect: unknown,
    effectIndex: number,
    templateId: string,
    duration: ContributionDuration,
    source: DerivedDataEnhancementTemplateSource,
    profile: ProfileProjection,
    lookupValues: ReadonlyMap<CharacterScalarKey, number>,
    qualifyProfileId: boolean,
  ): PersistedEnhancementContribution | null {
    if (!isRecord(rawEffect) || rawEffect.type !== 'modifier') {
      return null;
    }
    const target = this.#requireAvailableScalarKey(rawEffect.target, profile);
    const operation = rawEffect.operation;
    if (typeof operation !== 'string' || !OPERATIONS.has(operation as PersistedEnhancementContribution['operation'])) {
      throw new Error(`Enhancement ${templateId} operation is required.`);
    }
    if (!isRecord(rawEffect.amount)) {
      throw new Error(`Enhancement ${templateId} amount is required.`);
    }
    const amountValue = this.#resolveTemplateAmount(
      rawEffect.amount,
      operation as PersistedEnhancementContribution['operation'],
      templateId,
      profile,
      lookupValues,
    );
    return {
      id: `${source.sourceKind}:${source.sourceId}:${qualifyProfileId ? `${profile.profileId}:` : ''}${templateId}:${effectIndex + 1}`,
      sourceKind: requireString(source.sourceKind, 'Enhancement source kind'),
      sourceId: requireString(source.sourceId, 'Enhancement source id'),
      profileId: profile.profileId,
      target,
      operation: operation as PersistedEnhancementContribution['operation'],
      amount: { kind: 'fixed', value: amountValue },
      duration,
      appliedAtLevel: source.appliedAtLevel,
      boxId: source.boxId,
      optionId: source.optionId,
      optionKind: source.optionKind,
      featureId: source.featureId,
      templateId,
      sourceSystem: source.sourceSystem,
      equipmentId: source.equipmentId,
      enhancementId: source.equipmentId ? templateId : undefined,
    };
  }

  #resolveTemplateAmount(
    amount: Record<string, unknown>,
    operation: PersistedEnhancementContribution['operation'],
    templateId: string,
    profile: ProfileProjection,
    lookupValues: ReadonlyMap<CharacterScalarKey, number>,
  ): number {
    if (amount.kind === 'fixed') {
      return requireFiniteNumber(amount.value, `Enhancement ${templateId} amount`);
    }
    if (amount.kind === 'scalar_lookup' && operation !== 'set') {
      const lookupTarget = this.#requireAvailableScalarKey(amount.target, profile);
      return lookupValues.get(lookupTarget) as number;
    }
    throw new Error(`Enhancement ${templateId} must resolve dice and non-fixed set amounts before application.`);
  }

  createRequestsFromEnhancementRequestTemplates(
    templates: unknown,
    source: DerivedDataEnhancementTemplateSource,
  ): DerivedDataRequest[] {
    if (!Array.isArray(templates)) {
      return [];
    }
    this.#requireProfile(source.profileId);
    const requests = templates.map((rawTemplate, index) => (
      this.#translateRequestTemplate(rawTemplate, index, source)
    ));
    return this.#validateRequests(requests);
  }

  createRequestFromDefinition(input: EnhancementRequestDefinitionInput): DerivedDataRequest {
    const request: DerivedDataRequest = {
      id: input.id,
      sourceKind: input.sourceKind,
      sourceId: input.sourceId,
      profileId: input.profileId,
      requestKind: input.requestKind,
      status: 'pending',
      targetDomain: input.targetDomain,
      resolution: null,
      createdAt: new Date().toISOString(),
      ...(input.appliedAtLevel === undefined ? {} : { appliedAtLevel: input.appliedAtLevel }),
      ...(input.operation === undefined ? {} : { operation: input.operation }),
      ...(input.amount === undefined ? {} : { amount: input.amount }),
      ...(input.duration === undefined ? {} : { duration: input.duration }),
      ...(input.chooseCount === undefined ? {} : { chooseCount: input.chooseCount }),
      ...(input.bonusAmount === undefined ? {} : { bonusAmount: input.bonusAmount }),
      ...(input.boxId === undefined ? {} : { boxId: input.boxId }),
      ...(input.optionId === undefined ? {} : { optionId: input.optionId }),
      ...(input.tier === undefined ? {} : { tier: input.tier }),
    };
    return this.#validateRequests([request])[0];
  }

  #translateRequestTemplate(
    rawTemplate: unknown,
    index: number,
    source: DerivedDataEnhancementTemplateSource,
  ): DerivedDataRequest {
    if (!isRecord(rawTemplate) || containsSourceProfile(rawTemplate)) {
      throw new Error('Enhancement request templates require an exact profileId.');
    }
    const templateId = requireString(rawTemplate.id, `Request template ${index + 1} id`);
    if (!isRecord(rawTemplate.input) || rawTemplate.input.kind !== 'experience') {
      throw new Error(`Request template ${templateId} has unsupported input.`);
    }
    if (!isRecord(rawTemplate.enhancement)) {
      throw new Error(`Request template ${templateId} enhancement is required.`);
    }
    const duration = readTemplateDuration(rawTemplate.enhancement.duration);
    return {
        id: `${source.sourceKind}:${source.sourceId}:${templateId}`,
        sourceKind: requireString(source.sourceKind, 'Request source kind'),
        sourceId: requireString(source.sourceId, 'Request source id'),
        profileId: source.profileId,
        requestKind: 'experience-bonus',
        status: 'pending',
        targetDomain: 'experiences',
        resolution: null,
        duration,
        chooseCount: 1,
        bonusAmount: this.#readRequestBonusAmount(rawTemplate.enhancement, templateId),
        prompt: typeof rawTemplate.prompt === 'string' ? rawTemplate.prompt : undefined,
        templateId,
        appliedAtLevel: source.appliedAtLevel,
        boxId: source.boxId,
        optionId: source.optionId,
        featureId: source.featureId,
    };
  }

  #readRequestBonusAmount(enhancement: Record<string, unknown>, templateId: string): number {
    const effects = Array.isArray(enhancement.effects) ? enhancement.effects : [];
    const firstEffect = effects.find((effect) => isRecord(effect) && effect.type === 'modifier');
    if (!isRecord(firstEffect) || !isRecord(firstEffect.amount) || firstEffect.amount.kind !== 'fixed') {
      return 1;
    }
    return requireFiniteNumber(firstEffect.amount.value, `Request template ${templateId} amount`);
  }

  #commitLedger(
    requestsInput: readonly DerivedDataRequest[],
    contributionsInput: readonly EnhancementEntry[],
    options: { publishRequestsForResolution?: boolean } = {},
  ): DerivedDataState {
    const requests = this.#validateRequests(requestsInput);
    const contributions = this.#validateContributions(contributionsInput);
    const requestsChanged = !this.structuralEqual(requests, this.#requests);
    const contributionsChanged = !this.structuralEqual(contributions, this.#contributions);
    if (!requestsChanged && !contributionsChanged) {
      return this.getSnapshot();
    }

    const commitRevision = this.#persistValidatedLedger(requests, contributions);

    if (this.#ledgerRevision !== commitRevision) {
      return this.getSnapshot();
    }

    const snapshot = this.getSnapshot();
    if (requestsChanged || (options.publishRequestsForResolution === true && contributionsChanged)) {
      this.#eventBus.publishDerivedDataRequestsChanged(snapshot);
    }
    if (contributionsChanged) {
      this.#eventBus.publishDerivedDataContributionsChanged(snapshot);
      this.#recompute(false);
    }
    return snapshot;
  }

  #persistValidatedLedger(
    requests: DerivedDataRequest[],
    contributions: EnhancementEntry[],
  ): number {
    const previousRequests = this.#requests;
    const previousContributions = this.#contributions;
    const commitRevision = this.#ledgerRevision + 1;
    this.#ledgerRevision = commitRevision;
    this.#requests = requests;
    this.#contributions = contributions;
    this.#ledgerPersistenceDepth += 1;
    try {
      const state = this.#characterManager.replaceDerivedDataState(requests, contributions);
      if (this.#ledgerRevision === commitRevision) {
        this.#requests = this.#validateRequests(state.document.enhancements.requests);
        this.#contributions = this.#validateContributions(state.document.enhancements.contributions);
      }
    } catch (error) {
      if (this.#ledgerRevision === commitRevision) {
        this.#requests = previousRequests;
        this.#contributions = previousContributions;
        this.#ledgerRevision += 1;
      }
      throw error;
    } finally {
      this.#ledgerPersistenceDepth -= 1;
    }
    return commitRevision;
  }

  #isImmediatelyResolvable(request: DerivedDataRequest): boolean {
    return request.target !== undefined
      && request.operation !== undefined
      && request.amount?.kind === 'fixed'
      && request.duration !== undefined;
  }

  #createImmediateContribution(request: DerivedDataRequest): PersistedEnhancementContribution {
    const resolved = this.#resolveContributionFields(request, {});
    const contribution: PersistedEnhancementContribution = {
      id: `request:${request.id}`,
      sourceKind: request.sourceKind,
      sourceId: request.sourceId,
      profileId: request.profileId,
      ...resolved,
      requestId: request.id,
    };
    copyDefinedRequestMetadata(contribution, request);
    return contribution;
  }

  #onCharacterChanged(event: CharacterChangedEvent): void {
    if (this.#ledgerPersistenceDepth > 0) {
      return;
    }
    const requests = this.#validateRequests(event.document.enhancements.requests, false);
    const contributions = this.#validateContributions(event.document.enhancements.contributions, false);
    const requestsChanged = !this.structuralEqual(requests, this.#requests);
    const contributionsChanged = !this.structuralEqual(contributions, this.#contributions);
    this.#requests = requests;
    this.#contributions = contributions;
    this.#recompute(true);
    if (requestsChanged) {
      this.#eventBus.publishDerivedDataRequestsChanged(this.getSnapshot());
    }
    if (contributionsChanged) {
      this.#eventBus.publishDerivedDataContributionsChanged(this.getSnapshot());
    }
  }

  #recompute(fullRebuild: boolean): void {
    this.#pendingFullRebuild ||= fullRebuild;
    if (this.#isRecomputing) {
      this.#followUpRequested = true;
      return;
    }

    const before = this.#cloneProfiles(this.#profiles);
    this.#isRecomputing = true;
    try {
      let pass = 0;
      do {
        this.#followUpRequested = false;
        const rebuild = this.#pendingFullRebuild;
        this.#pendingFullRebuild = false;
        if (rebuild) {
          this.#replaceBaseProfiles(this.#baseScalarSource.getBaseScalarProfilesSnapshot());
          this.#requests = this.#validateRequests(this.#requests);
          this.#contributions = this.#validateContributions(this.#contributions);
        }
        this.#deriveAllProfiles();
        pass += 1;
      } while (pass < 2 && (this.#followUpRequested || this.#pendingFullRebuild));
      this.#followUpRequested = false;
      this.#pendingFullRebuild = false;
    } finally {
      this.#isRecomputing = false;
    }

    const changedKeys = this.#findChangedKeys(before, this.#profiles);
    if (changedKeys.length > 0) {
      this.#revision += 1;
      this.#eventBus.publishDerivedScalarValuesChanged({ revision: this.#revision, changedKeys });
    }
  }

  #replaceBaseProfiles(snapshot: CharacterBaseScalarProfilesSnapshot): void {
    const next = new Map<string, ProfileProjection>();
    for (const rawProfile of snapshot.profiles) {
      const profileId = requireString(rawProfile.profileId, 'Base scalar profile id');
      if (next.has(profileId)) {
        throw new Error(`Duplicate base scalar profile id: ${profileId}`);
      }
      const baseValues = new Map<CharacterScalarKey, number>();
      for (const [key, value] of rawProfile.values) {
        baseValues.set(key, requireFiniteNumber(value, `Base scalar ${key}`));
      }
      next.set(profileId, {
        profileId,
        profileKind: requireString(rawProfile.profileKind, `Profile ${profileId} kind`),
        baseValues,
        effectiveValues: new Map(),
        breakdowns: new Map(),
      });
    }
    this.#profiles = next;
  }

  #deriveAllProfiles(): void {
    for (const profile of this.#profiles.values()) {
      const effectiveValues = new Map<CharacterScalarKey, number>();
      const breakdowns = new Map<CharacterScalarKey, DerivedScalarBreakdown>();
      for (const [key, baseValue] of profile.baseValues) {
        const entries = this.#contributions
          .filter(isScalarEnhancementContribution)
          .filter((entry) => entry.profileId === profile.profileId && entry.target === key);
        const setEntry = entries.find((entry) => entry.operation === 'set');
        let effectiveValue = setEntry?.amount.value ?? baseValue;
        for (const entry of entries) {
          if (entry.operation === 'add') {
            effectiveValue += entry.amount.value;
          } else if (entry.operation === 'subtract') {
            effectiveValue -= entry.amount.value;
          }
        }
        effectiveValues.set(key, effectiveValue);
        breakdowns.set(key, {
          key,
          profileId: profile.profileId,
          baseValue,
          effectiveValue,
          contributions: entries.map((entry) => ({
            contributionId: entry.id,
            sourceKind: entry.sourceKind,
            sourceId: entry.sourceId,
            operation: entry.operation,
            amount: { kind: 'fixed', value: entry.amount.value },
          })),
        });
      }
      profile.effectiveValues = effectiveValues;
      profile.breakdowns = breakdowns;
    }
  }

  #validateRequests(
    requestsInput: readonly DerivedDataRequest[],
    requireKnownProfiles = true,
  ): DerivedDataRequest[] {
    const requests = structuredClone([...requestsInput]);
    const ids = new Set<string>();
    for (const request of requests) {
      this.#validateRequestFields(request, requireKnownProfiles);
      if (ids.has(request.id)) {
        throw new Error(`Duplicate derived-data request id: ${request.id}`);
      }
      ids.add(request.id);
    }
    return requests;
  }

  #validateRequestFields(request: DerivedDataRequest, requireKnownProfiles: boolean): void {
    requireKnownKeys(request, REQUEST_KEYS, 'Derived-data request');
    request.id = requireString(request.id, 'Request id');
    request.sourceKind = requireString(request.sourceKind, `Request ${request.id} source kind`);
    request.sourceId = requireString(request.sourceId, `Request ${request.id} source id`);
    request.profileId = requireString(request.profileId, `Request ${request.id} profile id`);
    request.requestKind = requireString(request.requestKind, `Request ${request.id} kind`);
    request.status = requireString(request.status, `Request ${request.id} status`);
    request.targetDomain = requireString(request.targetDomain, `Request ${request.id} target domain`);
    if (request.resolution !== null && !isRecord(request.resolution)) {
      throw new Error(`Request ${request.id} resolution is invalid.`);
    }
    if (request.requestKind === 'scalar-step') {
      this.#validateScalarStepRequestResolution(request);
    }
    const profile = this.#profiles.get(request.profileId);
    if (!profile && requireKnownProfiles) {
      throw new Error(`Unknown derived-data profile: ${request.profileId}.`);
    }
    if (request.target !== undefined && profile) {
      this.#requireAvailableScalarKey(request.target, profile);
    }
    this.#validateOptionalRequestFields(request);
  }

  #validateScalarStepRequestResolution(request: DerivedDataRequest): void {
    if (!['pending', 'resolved'].includes(request.status)) {
      throw new Error(`Scalar-step request ${request.id} status is invalid.`);
    }
    if (request.status === 'pending' && request.resolution !== null) {
      throw new Error(`Pending scalar-step request ${request.id} cannot have a resolution.`);
    }
    if (request.status !== 'resolved') return;
    if (!isRecord(request.resolution)) {
      throw new Error(`Resolved scalar-step request ${request.id} requires a resolution.`);
    }
    requireKnownKeys(request.resolution, SCALAR_STEP_RESOLUTION_KEYS, `Scalar-step request ${request.id} resolution`);
    if (request.resolution.kind !== 'scalar_step') {
      throw new Error(`Scalar-step request ${request.id} resolution kind is invalid.`);
    }
    request.resolution.choiceId = requireString(
      request.resolution.choiceId,
      `Scalar-step request ${request.id} resolution choice id`,
    );
  }

  #validateOptionalRequestFields(request: DerivedDataRequest): void {
    if (request.operation !== undefined && !OPERATIONS.has(request.operation)) {
      throw new Error(`Request ${request.id} operation is invalid.`);
    }
    if (request.amount !== undefined) {
      this.#validateTemplateAmount(request.amount, `Request ${request.id} amount`);
      if (request.operation === 'set' && request.amount.kind !== 'fixed') {
        throw new Error(`Request ${request.id} set operation requires a fixed amount.`);
      }
    }
    if (request.duration !== undefined && !CONTRIBUTION_DURATIONS.has(request.duration)) {
      throw new Error(`Request ${request.id} duration is invalid.`);
    }
  }

  #validateContributions(
    entriesInput: readonly EnhancementEntry[],
    requireKnownProfiles = true,
  ): EnhancementEntry[] {
    const entries = structuredClone([...entriesInput]);
    const ids = new Set<string>();
    const setTargets: PersistedEnhancementContribution[] = [];
    for (const entry of entries) {
      this.#validateContributionFields(entry, requireKnownProfiles);
      if (ids.has(entry.id)) {
        throw new Error(`Duplicate enhancement contribution id: ${entry.id}`);
      }
      ids.add(entry.id);
      if (isScalarEnhancementContribution(entry)) {
        this.#validateUniqueSetTarget(entry, setTargets);
      }
    }
    return entries;
  }

  #validateContributionFields(entry: EnhancementEntry, requireKnownProfiles: boolean): void {
    if (isMulticlassSlotContribution(entry)) {
      this.#validateMulticlassContribution(entry, requireKnownProfiles);
      return;
    }
    requireKnownKeys(entry, CONTRIBUTION_KEYS, 'Enhancement contribution');
    entry.id = requireString(entry.id, 'Contribution id');
    entry.sourceKind = requireString(entry.sourceKind, `Contribution ${entry.id} source kind`);
    entry.sourceId = requireString(entry.sourceId, `Contribution ${entry.id} source id`);
    entry.profileId = requireString(entry.profileId, `Contribution ${entry.id} profile id`);
    const profile = this.#profiles.get(entry.profileId);
    if (!profile && requireKnownProfiles) {
      throw new Error(`Unknown derived-data profile: ${entry.profileId}.`);
    }
    if (profile) {
      this.#requireAvailableScalarKey(entry.target, profile);
    }
    if (!OPERATIONS.has(entry.operation)) {
      throw new Error(`Contribution ${entry.id} operation is invalid.`);
    }
    this.#validateContributionAmountAndDuration(entry);
  }

  #validateMulticlassContribution(
    entry: PersistedMulticlassSlotContribution,
    requireKnownProfiles: boolean,
  ): void {
    requireKnownKeys(entry, MULTICLASS_CONTRIBUTION_KEYS, 'Multiclass contribution');
    entry.id = requireString(entry.id, 'Contribution id');
    entry.sourceKind = requireString(entry.sourceKind, `Contribution ${entry.id} source kind`);
    entry.sourceId = requireString(entry.sourceId, `Contribution ${entry.id} source id`);
    entry.profileId = requireString(entry.profileId, `Contribution ${entry.id} profile id`);
    if (!this.#profiles.has(entry.profileId) && requireKnownProfiles) {
      throw new Error(`Unknown derived-data profile: ${entry.profileId}.`);
    }
    if (entry.kind !== 'multiclass-slot' || entry.value !== 1 || entry.duration !== 'until_removed') {
      throw new Error(`Contribution ${entry.id} multiclass marker is invalid.`);
    }
    if (entry.appliedAtLevel !== undefined) {
      requireFiniteNumber(entry.appliedAtLevel, `Contribution ${entry.id} applied level`);
    }
  }

  #validateContributionAmountAndDuration(entry: PersistedEnhancementContribution): void {
    if (!isRecord(entry.amount) || entry.amount.kind !== 'fixed') {
      throw new Error(`Contribution ${entry.id} must have a fixed applied amount.`);
    }
    requireKnownKeys(entry.amount, new Set(['kind', 'value']), `Contribution ${entry.id} amount`);
    requireFiniteNumber(entry.amount.value, `Contribution ${entry.id} amount`);
    if (!CONTRIBUTION_DURATIONS.has(entry.duration)) {
      throw new Error(`Contribution ${entry.id} duration is invalid.`);
    }
  }

  #validateUniqueSetTarget(
    entry: PersistedEnhancementContribution,
    setTargets: PersistedEnhancementContribution[],
  ): void {
    if (entry.operation !== 'set') {
      return;
    }
    if (setTargets.some((candidate) => sameTarget(candidate, entry))) {
      throw new Error(`Multiple set contributions target ${entry.profileId}:${entry.target}.`);
    }
    setTargets.push(entry);
  }

  #validateTemplateAmount(amount:unknown,label:string):void {validateEnhancementTemplateAmount(amount,label);}

  #requireAvailableScalarKey(value: unknown, profile: ProfileProjection): CharacterScalarKey {
    if (typeof value !== 'string' || !profile.baseValues.has(value as CharacterScalarKey)) {
      throw new Error(`Scalar key ${String(value)} is not available for profile ${profile.profileId}.`);
    }
    return value as CharacterScalarKey;
  }

  #requireProfile(profileId: string): ProfileProjection {
    const profile = this.#profiles.get(profileId);
    if (!profile) {
      throw new Error(`Unknown derived-data profile: ${profileId}.`);
    }
    return profile;
  }

  #createProfileSnapshot(profile: ProfileProjection): DerivedDataProfileSnapshot {
    return {
      profileId: profile.profileId,
      profileKind: profile.profileKind,
      values: new Map(profile.effectiveValues),
    };
  }

  #cloneProfiles(profiles: ReadonlyMap<string, ProfileProjection>): Map<string, ProfileProjection> {
    return new Map([...profiles].map(([profileId, profile]) => [profileId, {
      profileId,
      profileKind: profile.profileKind,
      baseValues: new Map(profile.baseValues),
      effectiveValues: new Map(profile.effectiveValues),
      breakdowns: new Map([...profile.breakdowns].map(([key, value]) => [key, structuredClone(value)])),
    }]));
  }

  #findChangedKeys(
    before: ReadonlyMap<string, ProfileProjection>,
    after: ReadonlyMap<string, ProfileProjection>,
  ): CharacterScalarKey[] {
    const changed = new Set<CharacterScalarKey>();
    const profileIds = new Set([...before.keys(), ...after.keys()]);
    for (const profileId of profileIds) {
      this.#addChangedProfileKeys(changed, before.get(profileId), after.get(profileId));
    }
    return [...changed];
  }

  #addChangedProfileKeys(
    changed: Set<CharacterScalarKey>,
    previous: ProfileProjection | undefined,
    next: ProfileProjection | undefined,
  ): void {
    const previousKeys = previous ? [...previous.baseValues.keys()] : [];
    const nextKeys = next ? [...next.baseValues.keys()] : [];
    const keys = new Set<CharacterScalarKey>([...previousKeys, ...nextKeys]);
    for (const key of keys) {
      if (this.#hasScalarProjectionChanged(key, previous, next)) {
        changed.add(key);
      }
    }
  }

  #hasScalarProjectionChanged(
    key: CharacterScalarKey,
    previous: ProfileProjection | undefined,
    next: ProfileProjection | undefined,
  ): boolean {
    const baseChanged = previous?.baseValues.get(key) !== next?.baseValues.get(key);
    const effectiveChanged = previous?.effectiveValues.get(key) !== next?.effectiveValues.get(key);
    const breakdownChanged = !this.structuralEqual(
      previous?.breakdowns.get(key),
      next?.breakdowns.get(key),
    );
    return baseChanged || effectiveChanged || breakdownChanged;
  }
}
