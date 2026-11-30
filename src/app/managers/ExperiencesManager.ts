import type {
  AppEventBus,
  BuildCompletionRequirementId,
  ICharacterExperience,
  DerivedDataRequest,
  EnhancementEntry,
  ExperienceBonusRequestState,
  ExperienceCounters,
  ExperienceInput,
  ExperienceModifierBreakdown,
  ExperiencesManager as ExperiencesManagerInterface,
  ExperienceValidationResult,
  ICharacterStorageManager,
  IDerivedDataManager,
  IEnhancementManager,
  PersistedEnhancementContribution,
} from '../types';
import {
  characterScalarKeyFactory,
  type ICharacterScalarKeyFactory,
} from '../scalars/CharacterScalarKey.ts';

import { CharacterSliceManager } from './BaseManager.ts';

interface ExperiencesManagerOptions {
  eventBus?: AppEventBus;
  characterManager: ICharacterStorageManager;
  derivedDataManager: IDerivedDataManager;
  enhancementManager: IEnhancementManager;
  scalarKeyFactory?: ICharacterScalarKeyFactory;
}

const BASE_EXPERIENCES_ALLOWED = 2;
const STARTING_SOURCE_KIND = 'starting';
const STARTING_SOURCE_ID_PREFIX = 'starting:experience:';
const BASE_EXPERIENCE_MODIFIER = 2;
const EXPERIENCES_COMPLETE_MESSAGE = 'All allowed Experiences have been added.';
const DEFAULT_EXPERIENCE_BONUS_CHOOSE_COUNT = 2;
const DEFAULT_EXPERIENCE_BONUS_AMOUNT = 1;

function cloneExperience(entry: ICharacterExperience): ICharacterExperience {
  return { ...entry };
}

function normalizeName(value: string): string {
  return value.trim();
}

function normalizeOptionalString(value: string | null | undefined): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }

  const normalized = value.trim();
  return normalized.length > 0 ? normalized : undefined;
}

function normalizeNameKey(value: string): string {
  return normalizeName(value).toLocaleLowerCase();
}

function slugifyName(value: string): string {
  const slug = value
    .trim()
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return slug.length > 0 ? slug : 'experience';
}

function createValidationResult(
  normalizedName: string,
  reason: ExperienceValidationResult['reason'],
  message: string | null,
): ExperienceValidationResult {
  return {
    isValid: reason === null,
    normalizedName,
    reason,
    message,
  };
}

function requireValidExperience(result: ExperienceValidationResult): string {
  if (!result.isValid) {
    throw new Error(result.message ?? 'Experience input is invalid.');
  }

  return result.normalizedName;
}

function readRequestNumber(
  request: DerivedDataRequest,
  key: 'chooseCount' | 'bonusAmount',
  fallback: number,
): number {
  const value = request[key];
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.trunc(value)
    : fallback;
}

function isPendingExperienceBonusRequest(request: DerivedDataRequest): boolean {
  return request.requestKind === 'experience-bonus'
    && request.targetDomain === 'experiences'
    && request.status === 'pending';
}

/**
 * ExperiencesManager owns persisted character Experience records and the
 * small amount of Experience-facing derived state needed by the build UI.
 */
export class ExperiencesManager extends CharacterSliceManager<ICharacterExperience[]> implements ExperiencesManagerInterface {
  readonly #eventBus: AppEventBus | null;
  readonly #derivedDataManager: IDerivedDataManager;
  readonly #enhancementManager: IEnhancementManager;
  readonly #scalarKeyFactory: ICharacterScalarKeyFactory;
  readonly #pendingBonusSelections = new Map<string, string[]>();
  #isReconciling = false;

  constructor({
    eventBus,
    characterManager,
    derivedDataManager,
    enhancementManager,
    scalarKeyFactory = characterScalarKeyFactory,
  }: ExperiencesManagerOptions) {
    super(
      characterManager,
      (manager, state) => manager.replaceExperienceState(state),
      (state) => state.document.build.experiences,
      { eventBus },
    );
    this.#derivedDataManager = derivedDataManager;
    this.#enhancementManager = enhancementManager;
    this.#scalarKeyFactory = scalarKeyFactory;
    this.#eventBus = eventBus ?? null;
  }

  listExperiences(profileId: string): ICharacterExperience[] {
    this.#requireProfile(profileId);
    return this.characterManager.getExperienceState()
      .filter((entry) => entry.profileId === profileId)
      .map(cloneExperience);
  }

  override get missingRequirementIds(): readonly BuildCompletionRequirementId[] {
    const counters = this.#profileIds().map((profileId) => this.getCounters(profileId));
    return [
      ...(counters.some((entry) => entry.addedCount < BASE_EXPERIENCES_ALLOWED)
        ? ['experiences.starting-experiences' as const] : []),
      ...(counters.some((entry) => entry.pendingRequests > 0)
        ? ['experiences.pending-grants' as const] : []),
    ];
  }

  getCounters(profileId: string): ExperienceCounters {
    const experiences = this.listExperiences(profileId);
    const allowedCount = this.#getAllowedExperienceCount(profileId, experiences);
    const pendingRequests = this.#enhancementManager
      .getPendingRequests()
      .filter((request) => request.profileId === profileId && request.targetDomain === 'experiences')
      .length;

    return {
      addedCount: experiences.length,
      allowedCount,
      remainingAllowed: Math.max(allowedCount - experiences.length, 0),
      pendingRequests,
      startingRequired: BASE_EXPERIENCES_ALLOWED,
      startingRemaining: Math.max(BASE_EXPERIENCES_ALLOWED - experiences.length, 0),
      outstandingCount: Math.max(BASE_EXPERIENCES_ALLOWED - experiences.length, 0) + pendingRequests,
    };
  }

  getPendingNewExperienceRequests(profileId: string): DerivedDataRequest[] {
    this.#requireProfile(profileId);
    return this.#enhancementManager
      .getPendingRequests()
      .filter((request) => (
        request.profileId === profileId
        &&
        request.requestKind === 'new-experience'
        && request.targetDomain === 'experiences'
        && request.status === 'pending'
      ))
      .sort((left, right) => {
        const leftLevel = typeof left.appliedAtLevel === 'number' ? left.appliedAtLevel : Number.MAX_SAFE_INTEGER;
        const rightLevel = typeof right.appliedAtLevel === 'number' ? right.appliedAtLevel : Number.MAX_SAFE_INTEGER;
        if (leftLevel !== rightLevel) {
          return leftLevel - rightLevel;
        }
        return left.id.localeCompare(right.id, undefined, { sensitivity: 'base' });
      });
  }

  getPendingExperienceBonusRequests(profileId: string): ExperienceBonusRequestState[] {
    const experiences = this.listExperiences(profileId);

    return this.#enhancementManager
      .getPendingRequests()
      .filter((request) => request.profileId === profileId && isPendingExperienceBonusRequest(request))
      .sort((left, right) => {
        const leftLevel = typeof left.appliedAtLevel === 'number' ? left.appliedAtLevel : Number.MAX_SAFE_INTEGER;
        const rightLevel = typeof right.appliedAtLevel === 'number' ? right.appliedAtLevel : Number.MAX_SAFE_INTEGER;
        if (leftLevel !== rightLevel) {
          return leftLevel - rightLevel;
        }
        return left.id.localeCompare(right.id, undefined, { sensitivity: 'base' });
      })
      .map((request) => this.#createExperienceBonusRequestState(request, experiences));
  }

  toggleExperienceBonusSelection(
    profileId: string,
    requestId: string,
    experienceId: string,
  ): ExperienceBonusRequestState | null {
    this.#requireProfile(profileId);
    const request = this.#enhancementManager
      .getPendingRequests()
      .find((entry) => (
        entry.id === requestId && entry.profileId === profileId && isPendingExperienceBonusRequest(entry)
      ));

    if (!request) {
      this.#pendingBonusSelections.delete(requestId);
      return null;
    }

    const experiences = this.listExperiences(profileId);
    const validExperienceIds = new Set(experiences.map((entry) => entry.id));

    if (!validExperienceIds.has(experienceId)) {
      return this.#createExperienceBonusRequestState(request, experiences);
    }

    const currentSelections = this.#pendingBonusSelections.get(requestId) ?? [];
    const isSelected = currentSelections.includes(experienceId);
    const requiredCount = readRequestNumber(request, 'chooseCount', DEFAULT_EXPERIENCE_BONUS_CHOOSE_COUNT);
    const nextSelections = isSelected
      ? currentSelections.filter((entry) => entry !== experienceId)
      : currentSelections.length >= requiredCount
        ? currentSelections
        : [...currentSelections, experienceId];

    this.#pendingBonusSelections.set(requestId, nextSelections);
    return this.#createExperienceBonusRequestState(request, experiences);
  }

  resolveExperienceBonusRequest(profileId: string, requestId: string): EnhancementEntry | null {
    this.#requireProfile(profileId);
    const request = this.#enhancementManager
      .getPendingRequests()
      .find((entry) => (
        entry.id === requestId && entry.profileId === profileId && isPendingExperienceBonusRequest(entry)
      ));

    if (!request) {
      this.#pendingBonusSelections.delete(requestId);
      return null;
    }

    const experiences = this.listExperiences(profileId);
    const state = this.#createExperienceBonusRequestState(request, experiences);

    if (!state.canApply) {
      return null;
    }

    const selected = new Map(experiences.map((entry) => [entry.id, entry]));
    const selections = state.selectedExperienceIds.map((experienceId) => ({
      selectionId: experienceId,
      target: (selected.get(experienceId) as ICharacterExperience).modifierKey,
      operation: 'add' as const,
      amount: { kind: 'fixed' as const, value: state.bonusAmount },
      duration: request.duration ?? 'permanent',
      selectedExperienceIds: [experienceId],
    }));

    this.#enhancementManager.resolveRequestWithSelections(request.id, selections);
    this.#pendingBonusSelections.delete(request.id);

    return this.#enhancementManager.getSnapshot().contributions.find((entry) => (
      'requestId' in entry && entry.requestId === request.id
    )) ?? null;
  }

  reconcileNewExperienceRequests(profileId: string): ICharacterExperience[] {
    const currentExperiences = this.listExperiences(profileId);
    this.#repairResurrectedNewExperienceRequests(profileId, currentExperiences);
    const pendingRequestIds = new Set(
      this.#enhancementManager.getPendingRequests()
        .filter((request) => request.profileId === profileId)
        .map((request) => request.id),
    );
    const nextExperiences = currentExperiences.filter((entry) => (
      this.#isExperienceSourceStillValid(entry, pendingRequestIds)
    ));

    if (nextExperiences.length !== currentExperiences.length) {
      this.#replaceProfileExperiences(profileId, nextExperiences);
    }

    return nextExperiences.map(cloneExperience);
  }

  #repairResurrectedNewExperienceRequests(
    profileId: string,
    experiences: ICharacterExperience[],
  ): void {
    for (const request of this.getPendingNewExperienceRequests(profileId)) {
      const matches = experiences.filter((entry) => this.#matchesExperienceGrant(entry, request));
      if (matches.length === 1) {
        this.#resolveNewExperienceRequest(request, matches[0]);
      }
    }
  }

  #matchesExperienceGrant(
    experience: ICharacterExperience,
    request: DerivedDataRequest,
  ): boolean {
    return experience.profileId === request.profileId
      && experience.requestId === request.id
      && experience.sourceKind === request.sourceKind
      && experience.sourceId === request.sourceId
      && experience.appliedAtLevel === request.appliedAtLevel;
  }

  getExperienceModifierBreakdown(profileId: string, experienceId: string): ExperienceModifierBreakdown {
    this.#requireProfile(profileId);
    if (!experienceId) {
      throw new Error('Experience id is required.');
    }
    const experience = this.listExperiences(profileId).find((entry) => entry.id === experienceId);
    if (!experience) {
      throw new Error(`Experience not found: ${experienceId}`);
    }
    const breakdown = this.#derivedDataManager.getScalarBreakdown(experience.modifierKey, profileId);
    const contributions = this.#enhancementManager
      .getSnapshot()
      .contributions
      .filter((entry): entry is PersistedEnhancementContribution => (
        'target' in entry && entry.profileId === profileId && entry.target === experience.modifierKey
      ));

    return {
      base: breakdown.baseValue,
      bonus: breakdown.effectiveValue - breakdown.baseValue,
      total: breakdown.effectiveValue,
      contributions: contributions.map((entry) => ({ ...entry })),
    };
  }

  validateExperienceName(
    profileId: string,
    name: string,
    options: { excludeId?: string | null } = {},
  ): ExperienceValidationResult {
    this.#requireProfile(profileId);
    const normalizedName = normalizeName(name);

    if (normalizedName.length === 0) {
      return createValidationResult(
        normalizedName,
        'blank-name',
        'Experience name is required.',
      );
    }

    const normalizedKey = normalizeNameKey(normalizedName);
    const duplicate = this.listExperiences(profileId).some((entry) => (
      entry.id !== options.excludeId
      && normalizeNameKey(entry.name) === normalizedKey
    ));

    if (duplicate) {
      return createValidationResult(
        normalizedName,
        'duplicate-name',
        'Experience names must be unique for this character.',
      );
    }

    return createValidationResult(normalizedName, null, null);
  }

  validateExperienceInput(
    input: ExperienceInput,
    options: { excludeId?: string | null } = {},
  ): ExperienceValidationResult {
    const nameValidation = this.validateExperienceName(input.profileId, input.name, options);

    if (!nameValidation.isValid || options.excludeId) {
      return nameValidation;
    }

    if (!options.excludeId
      && this.listExperiences(input.profileId).length >= this.getCounters(input.profileId).allowedCount) {
      return createValidationResult(
        nameValidation.normalizedName,
        'capacity-complete',
        EXPERIENCES_COMPLETE_MESSAGE,
      );
    }

    return nameValidation;
  }

  createExperience(input: ExperienceInput): ICharacterExperience {
    const name = requireValidExperience(this.validateExperienceInput(input));
    const description = normalizeOptionalString(input.description);
    const currentExperiences = this.listExperiences(input.profileId);
    const pendingNewExperienceRequests = this.getPendingNewExperienceRequests(input.profileId);
    const pendingRequest = this.#selectPendingNewExperienceRequest(
      input,
      currentExperiences,
      pendingNewExperienceRequests,
    );
    const source = this.#createExperienceSourceFields(input, currentExperiences, pendingRequest);
    const createdExperience: ICharacterExperience = {
      id: this.#createUniqueExperienceId(name),
      profileId: input.profileId,
      modifierKey: this.#scalarKeyFactory.createExperienceModifierKey(),
      name,
      baseModifier: BASE_EXPERIENCE_MODIFIER,
      sourceKind: source.sourceKind,
      sourceId: source.sourceId,
      ...(description ? { description } : {}),
      ...(source.requestId ? { requestId: source.requestId } : {}),
      ...(typeof source.appliedAtLevel === 'number' ? { appliedAtLevel: source.appliedAtLevel } : {}),
    };

    this.#commitCreatedExperience(createdExperience, currentExperiences, pendingRequest);
    return cloneExperience(createdExperience);
  }

  #commitCreatedExperience(
    createdExperience: ICharacterExperience,
    currentExperiences: ICharacterExperience[],
    pendingRequest: DerivedDataRequest | null,
  ): void {
    this.#replaceProfileExperiences(
      createdExperience.profileId,
      [...currentExperiences, createdExperience],
    );
    try {
      if (pendingRequest) {
        this.#resolveNewExperienceRequest(pendingRequest, createdExperience);
      }
      this.#eventBus?.publishExperienceCreated({
        profileId: createdExperience.profileId,
        experienceId: createdExperience.id,
        sourceKind: createdExperience.sourceKind,
        sourceId: createdExperience.sourceId,
      });
    } catch (error) {
      this.#replaceProfileExperiences(createdExperience.profileId, currentExperiences);
      if (pendingRequest) {
        this.#enhancementManager.addRequest({ ...pendingRequest, status: 'pending', resolution: null });
      }
      throw error;
    }
  }

  #selectPendingNewExperienceRequest(
    input: ExperienceInput,
    currentExperiences: ICharacterExperience[],
    pendingRequests: DerivedDataRequest[],
  ): DerivedDataRequest | null {
    const explicitRequestId = normalizeOptionalString(input.requestId);
    if (explicitRequestId) {
      return pendingRequests.find((entry) => entry.id === explicitRequestId) ?? null;
    }
    return this.#shouldConsumePendingNewExperience(input, currentExperiences)
      ? pendingRequests[0] ?? null
      : null;
  }

  resolveNewExperienceRequest(requestId: string, input: ExperienceInput): ICharacterExperience | null {
    const pendingRequest = this.getPendingNewExperienceRequests(input.profileId)
      .find((request) => request.id === requestId);

    if (!pendingRequest) {
      return null;
    }

    const createdExperience = this.createExperience({
      ...input,
      sourceKind: pendingRequest.sourceKind,
      sourceId: pendingRequest.sourceId,
      requestId: pendingRequest.id,
      appliedAtLevel: typeof pendingRequest.appliedAtLevel === 'number'
        ? pendingRequest.appliedAtLevel
        : undefined,
    });

    return createdExperience;
  }

  updateExperience(id: string, input: ExperienceInput): ICharacterExperience | null {
    const currentExperiences = this.listExperiences(input.profileId);
    const currentExperience = currentExperiences.find((entry) => entry.id === id);

    if (!currentExperience) {
      return null;
    }

    const name = requireValidExperience(this.validateExperienceInput(input, { excludeId: id }));
    const description = input.description === undefined
      ? currentExperience.description
      : normalizeOptionalString(input.description);
    const source = this.#updateExperienceSourceFields(input, currentExperience);
    const updatedExperience: ICharacterExperience = {
      ...currentExperience,
      name,
      sourceKind: source.sourceKind,
      sourceId: source.sourceId,
      ...(description ? { description } : {}),
      ...(source.requestId ? { requestId: source.requestId } : {}),
      ...(typeof source.appliedAtLevel === 'number' ? { appliedAtLevel: source.appliedAtLevel } : {}),
    };

    if (!description) {
      delete updatedExperience.description;
    }

    if (!source.requestId) {
      delete updatedExperience.requestId;
    }

    if (typeof source.appliedAtLevel !== 'number') {
      delete updatedExperience.appliedAtLevel;
    }

    this.#replaceProfileExperiences(input.profileId, currentExperiences.map((entry) => (
      entry.id === id ? updatedExperience : entry
    )));

    return cloneExperience(updatedExperience);
  }

  #createExperienceSourceFields(
    input: ExperienceInput,
    currentExperiences: ICharacterExperience[],
    pendingRequest: DerivedDataRequest | null,
  ): Pick<ICharacterExperience, 'sourceKind' | 'sourceId' | 'requestId' | 'appliedAtLevel'> {
    const appliedAtLevelInput = pendingRequest?.appliedAtLevel ?? input.appliedAtLevel;

    return {
      ...this.#createExperienceSourceIdentity(input, currentExperiences, pendingRequest),
      requestId: this.#createExperienceRequestId(input, pendingRequest),
      appliedAtLevel: this.#normalizeAppliedAtLevel(appliedAtLevelInput),
    };
  }

  #createExperienceSourceIdentity(
    input: ExperienceInput,
    currentExperiences: ICharacterExperience[],
    pendingRequest: DerivedDataRequest | null,
  ): Pick<ICharacterExperience, 'sourceKind' | 'sourceId'> {
    return {
      sourceKind: pendingRequest?.sourceKind
        ?? normalizeOptionalString(input.sourceKind)
        ?? STARTING_SOURCE_KIND,
      sourceId: pendingRequest?.sourceId
        ?? normalizeOptionalString(input.sourceId)
        ?? this.#createStartingSourceId(currentExperiences),
    };
  }

  #createExperienceRequestId(
    input: ExperienceInput,
    pendingRequest: DerivedDataRequest | null,
  ): string | undefined {
    return pendingRequest?.id ?? normalizeOptionalString(input.requestId);
  }

  #updateExperienceSourceFields(
    input: ExperienceInput,
    currentExperience: ICharacterExperience,
  ): Pick<ICharacterExperience, 'sourceKind' | 'sourceId' | 'requestId' | 'appliedAtLevel'> {
    return {
      sourceKind: normalizeOptionalString(input.sourceKind) ?? currentExperience.sourceKind,
      sourceId: normalizeOptionalString(input.sourceId) ?? currentExperience.sourceId,
      requestId: input.requestId === undefined
        ? currentExperience.requestId
        : normalizeOptionalString(input.requestId),
      appliedAtLevel: input.appliedAtLevel === undefined
        ? currentExperience.appliedAtLevel
        : this.#normalizeAppliedAtLevel(input.appliedAtLevel),
    };
  }

  #normalizeAppliedAtLevel(value: unknown): number | undefined {
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  }

  deleteExperience(profileId: string, id: string): boolean {
    const currentExperiences = this.listExperiences(profileId);
    const currentExperience = currentExperiences.find((entry) => entry.id === id);
    if (!currentExperience) {
      return false;
    }
    const hasLinkedContributions = this.#enhancementManager
      .getSnapshot()
      .contributions
      .some((entry) => (
        'target' in entry
        && entry.profileId === profileId
        && entry.target === currentExperience.modifierKey
      ));
    if (hasLinkedContributions) {
      throw new Error('Experience cannot be deleted while it has linked modifier contributions.');
    }
    const nextExperiences = currentExperiences.filter((entry) => entry.id !== id);
    const resolvedRequest = this.#findResolvedNewExperienceRequest(currentExperience);

    this.#replaceProfileExperiences(profileId, nextExperiences);
    try {
      if (resolvedRequest && this.#isExperienceSourceStillValid(currentExperience, new Set())) {
        this.#enhancementManager.addRequest({
          ...resolvedRequest,
          status: 'pending',
          resolution: null,
        });
      }
    } catch (error) {
      this.#replaceProfileExperiences(profileId, currentExperiences);
      throw error;
    }
    return true;
  }

  #resolveNewExperienceRequest(
    request: DerivedDataRequest,
    experience: ICharacterExperience,
  ): void {
    const currentRequest = this.#enhancementManager
      .getSnapshot()
      .requests
      .find((entry) => entry.id === request.id);
    if (currentRequest?.status === 'resolved'
      && currentRequest.resolution?.experienceId === experience.id) {
      return;
    }
    this.#enhancementManager.addRequest({
      ...request,
      status: 'resolved',
      resolution: { experienceId: experience.id },
    });
  }

  #findResolvedNewExperienceRequest(
    experience: ICharacterExperience,
  ): DerivedDataRequest | null {
    if (!experience.requestId) {
      return null;
    }

    return this.#enhancementManager.getSnapshot().requests.find((entry) => (
      entry.id === experience.requestId
      && entry.profileId === experience.profileId
      && entry.requestKind === 'new-experience'
      && entry.targetDomain === 'experiences'
      && entry.status === 'resolved'
      && entry.resolution?.experienceId === experience.id
    )) ?? null;
  }

  #createUniqueExperienceId(name: string): string {
    const baseId = slugifyName(name);
    const existingIds = new Set(this.characterManager.getExperienceState().map((entry) => entry.id));

    if (!existingIds.has(baseId)) {
      return baseId;
    }

    let suffix = 2;
    let candidateId = `${baseId}-${suffix}`;

    while (existingIds.has(candidateId)) {
      suffix += 1;
      candidateId = `${baseId}-${suffix}`;
    }

    return candidateId;
  }

  #createStartingSourceId(experiences: ICharacterExperience[]): string {
    const highestExistingIndex = experiences.reduce((highest, entry) => {
      if (!entry.sourceId.startsWith(STARTING_SOURCE_ID_PREFIX)) {
        return highest;
      }

      const suffix = Number(entry.sourceId.slice(STARTING_SOURCE_ID_PREFIX.length));
      return Number.isInteger(suffix) && suffix > highest ? suffix : highest;
    }, 0);

    return `${STARTING_SOURCE_ID_PREFIX}${highestExistingIndex + 1}`;
  }

  #getAllowedExperienceCount(
    profileId: string,
    experiences: ICharacterExperience[] = this.listExperiences(profileId),
  ): number {
    const requestCapacityIds = new Set<string>();

    for (const request of this.getPendingNewExperienceRequests(profileId)) {
      requestCapacityIds.add(request.id);
    }

    for (const experience of experiences) {
      if (experience.requestId) {
        requestCapacityIds.add(experience.requestId);
      }
    }

    return BASE_EXPERIENCES_ALLOWED + requestCapacityIds.size;
  }

  #createExperienceBonusRequestState(
    request: DerivedDataRequest,
    experiences: ICharacterExperience[],
  ): ExperienceBonusRequestState {
    const validExperienceIds = new Set(experiences.map((entry) => entry.id));
    const requiredCount = readRequestNumber(request, 'chooseCount', DEFAULT_EXPERIENCE_BONUS_CHOOSE_COUNT);
    const bonusAmount = readRequestNumber(request, 'bonusAmount', DEFAULT_EXPERIENCE_BONUS_AMOUNT);
    const selectedExperienceIds = Array.from(new Set(this.#pendingBonusSelections.get(request.id) ?? []))
      .filter((experienceId) => validExperienceIds.has(experienceId))
      .slice(0, requiredCount);

    if (selectedExperienceIds.length !== (this.#pendingBonusSelections.get(request.id) ?? []).length) {
      this.#pendingBonusSelections.set(request.id, selectedExperienceIds);
    }

    const selectedCount = selectedExperienceIds.length;
    const canApply = selectedCount >= requiredCount;

    return {
      request: { ...request },
      requiredCount,
      bonusAmount,
      selectedExperienceIds,
      selectedCount,
      canApply,
      status: canApply
        ? `Ready to apply +${bonusAmount} to selected Experiences.`
        : `Select ${requiredCount - selectedCount} more Experience${requiredCount - selectedCount === 1 ? '' : 's'}.`,
    };
  }

  #shouldConsumePendingNewExperience(
    input: ExperienceInput,
    currentExperiences: ICharacterExperience[],
  ): boolean {
    if (normalizeOptionalString(input.requestId)) {
      return false;
    }

    return currentExperiences.length >= BASE_EXPERIENCES_ALLOWED;
  }

  #replaceProfileExperiences(profileId: string, experiences: ICharacterExperience[]): void {
    const unrelated = this.characterManager.getExperienceState()
      .filter((entry) => entry.profileId !== profileId);
    this.commitSliceValue([...unrelated, ...experiences]);
  }

  #profileIds(): string[] {
    return this.characterManager.getPlayState().profiles.map((profile) => profile.id);
  }

  #requireProfile(profileId: string): void {
    if (!profileId || !this.#profileIds().includes(profileId)) {
      throw new Error(`Experience profile not found: ${profileId || '(missing)'}.`);
    }
  }

  #isExperienceSourceStillValid(
    entry: ICharacterExperience,
    pendingRequestIds: ReadonlySet<string>,
  ): boolean {
    if (!entry.requestId) {
      return true;
    }

    if (pendingRequestIds.has(entry.requestId)) {
      return true;
    }

    if (entry.sourceKind === 'leveling') {
      return typeof entry.appliedAtLevel !== 'number'
        || entry.appliedAtLevel <= this.characterManager.getAdvancementState().level;
    }

    if (entry.sourceKind === 'advancement') {
      const activeBoxIds = new Set(
        Object.values(this.characterManager.getAdvancementState().tierStates)
          .flatMap((tierState) => Object.values(tierState.optionStates))
          .flatMap((optionState) => optionState.selectedBoxIds),
      );
      const boxId = entry.requestId.startsWith('request:')
        ? entry.requestId.slice('request:'.length)
        : entry.requestId;
      return activeBoxIds.has(boxId);
    }

    return true;
  }

  protected onCharacterChanged(): void {
    if (this.#isReconciling) {
      return;
    }

    this.#isReconciling = true;
    try {
      const profileIds = this.#profileIds();
      for (const profileId of profileIds) this.reconcileNewExperienceRequests(profileId);
      const pendingRequestIds = new Set(profileIds.flatMap((profileId) => (
        this.getPendingExperienceBonusRequests(profileId).map((entry) => entry.request.id)
      )));
      for (const requestId of this.#pendingBonusSelections.keys()) {
        if (!pendingRequestIds.has(requestId)) {
          this.#pendingBonusSelections.delete(requestId);
        }
      }
    } finally {
      this.#isReconciling = false;
    }
  }
}
