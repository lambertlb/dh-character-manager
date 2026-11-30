import type {
  CharacterClassState,
  FavorSource,
  PrayerDiceSource,
  SlayerDiceSource,
  CharacterTraitId,
  CharacterFeatureBuildChoice,
  CharacterFeatureBuildChoiceIdentity,
  CharacterFeatureBuildChoiceInput,
  CharacterPrimaryClassInitialization,
  CharacterSecondaryClassState,
  BuildCompletionRequirementId,
  ClassPackReadModelBuildChoice,
  ClassPackReadModelFeature,
  ClassManagerSecondarySlotClearReason,
  DerivedDataRequest,
  ICharacterStorageManager,
  IEnhancementManager,
  IPackManager,
} from '../types.ts';
import { CHARACTER_SINGLETON_SCALAR_DEFINITIONS, CharacterScalarDefinition } from '../scalars/scalarDefinitions.generated.ts';
import { findStanceFoundation, getEligibleStances, getFoundationStanceIds, isFoundationStanceChoice } from '../martialStanceLearning.ts';

import { CharacterSliceManager } from './BaseManager.ts';

type ClassCharacterManager = ICharacterStorageManager;

interface ClassManagerOptions {
  characterManager: ClassCharacterManager;
  enhancementManager: IEnhancementManager;
  packManager: Pick<IPackManager, 'getClassPackReadModel'>;
}

function normalizeOptionalId(value: string): string | undefined {
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : undefined;
}

function hasSecondaryDetails(secondary: CharacterSecondaryClassState): boolean {
  return secondary.enabled === true
    || typeof secondary.requestId === 'string'
    || typeof secondary.contributionId === 'string'
    || typeof secondary.classId === 'string'
    || typeof secondary.subclassId === 'string';
}

function hasEstablishedSecondarySelection(secondary: CharacterSecondaryClassState): boolean {
  return typeof secondary.classId === 'string'
    || typeof secondary.subclassId === 'string';
}

function createFeatureBuildChoiceId(choice: CharacterFeatureBuildChoiceIdentity): string {
  return `${choice.sourceKind}:${choice.sourceId}:${choice.featureId}:${choice.buildChoiceId}`;
}

function clearSecondarySubclass(state: CharacterClassState): CharacterClassState {
  const { subclassId: _subclassId, ...secondary } = state.secondary;

  return {
    ...state,
    secondary,
  };
}

/**
 * ClassManager is the class-domain seam over persisted class/subclass state.
 *
 * It applies class bases through CharacterManager and uses the complete
 * canonical reset whenever an established class or subclass is replaced.
 */
export class ClassManager extends CharacterSliceManager<CharacterClassState, ClassCharacterManager> {
  readonly #enhancementManager: IEnhancementManager;
  readonly #packManager: Pick<IPackManager, 'getClassPackReadModel'>;

  constructor({ characterManager, enhancementManager, packManager }: ClassManagerOptions) {
    super(
      characterManager,
      (manager, state) => manager.replaceClassState(state),
      (state) => state.document.build.classState,
    );
    this.#enhancementManager = enhancementManager;
    this.#packManager = packManager;
  }

  getSlayerDiceSource(activeSubclassCardIds: readonly string[]): SlayerDiceSource | undefined {
    const { primary, secondary } = this.characterManager.getClassState();
    return this.#findSlayerDiceSource(primary, activeSubclassCardIds) ?? (this.#isReadonlySecondaryEligible(secondary)
      ? this.#findSlayerDiceSource(secondary, activeSubclassCardIds) : undefined);
  }

  #findSlayerDiceSource(selection: CharacterClassState['primary'] | CharacterSecondaryClassState, activeIds: readonly string[]): SlayerDiceSource | undefined {
    const selected = this.#packManager.getClassPackReadModel().classes.find(entry => entry.id === selection.classId);
    const subclass = selected?.subclasses.find(entry => entry.id === selection.subclassId);
    const features = subclass?.features.filter(entry => entry.kind === 'foundation' && entry.playResource === 'slayer-dice' && activeIds.includes(entry.id)) ?? [];
    return features.length === 1 ? { featureId: features[0]!.id } : undefined;
  }

  getPrayerDiceSource(): PrayerDiceSource | undefined {
    const { primary, secondary } = this.characterManager.getClassState();
    return this.#findPrayerDiceSource(primary) ?? (this.#isReadonlySecondaryEligible(secondary)
      ? this.#findPrayerDiceSource(secondary) : undefined);
  }

  #findPrayerDiceSource(selection: CharacterClassState['primary'] | CharacterSecondaryClassState): PrayerDiceSource | undefined {
    const selected = this.#packManager.getClassPackReadModel().classes.find(entry => entry.id === selection.classId);
    const features = selected?.features.filter(entry => entry.playResource === 'prayer-dice') ?? [];
    if (features.length !== 1) return undefined;
    const spellcastTraitId = this.#selectedSpellcastTrait(selection);
    return { featureId: features[0]!.id, ...(spellcastTraitId ? { spellcastTraitId } : {}) };
  }

  getFavorSource(): FavorSource | undefined {
    const { primary, secondary } = this.characterManager.getClassState();
    return this.#findFavorSource(primary) ?? (this.#isReadonlySecondaryEligible(secondary)
      ? this.#findFavorSource(secondary) : undefined);
  }

  #findFavorSource(selection: CharacterClassState['primary'] | CharacterSecondaryClassState): FavorSource | undefined {
    const selectedClass = this.#packManager.getClassPackReadModel().classes.find(entry => entry.id === selection.classId);
    const features = selectedClass?.features.filter(feature => feature.playResource === 'favor') ?? [];
    if (features.length !== 1) return;
    const spellcastTraitId = this.#selectedSpellcastTrait(selection);
    const patronDieSize = this.#readPatronDieSize(selectedClass?.features ?? []);
    return { featureId: features[0]!.id, ...(spellcastTraitId ? { spellcastTraitId } : {}), ...(patronDieSize ? { patronDieSize } : {}) };
  }

  #readPatronDieSize(features: readonly ClassPackReadModelFeature[]): number | undefined {
    const patrons = features.filter(feature => feature.patronDieByLevel?.length);
    if (patrons.length !== 1) return undefined;
    const level = this.characterManager.getAdvancementState().level;
    return patrons[0]!.patronDieByLevel?.filter(row => row.level <= level).at(-1)?.dieSize;
  }

  getSelectedSpellcastTraits(): readonly CharacterTraitId[] {
    const state = this.characterManager.getClassState();
    const selected = [this.#selectedSpellcastTrait(state.primary)];
    if (this.#isReadonlySecondaryEligible(state.secondary)) {
      selected.push(this.#selectedSpellcastTrait(state.secondary));
    }
    const order: CharacterTraitId[] = ['agility', 'strength', 'finesse', 'instinct', 'presence', 'knowledge'];
    return Object.freeze(order.filter((trait) => selected.includes(trait)));
  }

  #selectedSpellcastTrait(selection: CharacterClassState['primary'] | CharacterSecondaryClassState): CharacterTraitId | undefined {
    const classes = this.#packManager.getClassPackReadModel().classes
      .filter((entry) => entry.id === selection.classId);
    if (classes.length !== 1) return undefined;
    const subclasses = classes[0].subclasses.filter((entry) => entry.id === selection.subclassId);
    if (subclasses.length !== 1) return undefined;
    const subclass = subclasses[0];
    if (subclass.classId !== classes[0].id) return undefined;
    return subclass.spellcastTraitId;
  }

  #isReadonlySecondaryEligible(secondary: CharacterSecondaryClassState): boolean {
    if (!secondary.enabled || !secondary.classId || !secondary.subclassId) return false;
    const count = this.#secondaryReferenceCount(secondary);
    return count === undefined || count === 1;
  }

  getSnapshot(): CharacterClassState {
    return this.#getConsistentSnapshot();
  }

  isPrimaryClassComplete(): boolean {
    const primary = this.getSnapshot().primary;

    return typeof primary.classId === 'string' && primary.classId.length > 0
      && typeof primary.subclassId === 'string' && primary.subclassId.length > 0;
  }

  override get missingRequirementIds(): readonly BuildCompletionRequirementId[] {
    const snapshot = this.getSnapshot();
    const primary = snapshot.primary;
    const classId = normalizeOptionalId(primary.classId ?? '');
    const subclassId = normalizeOptionalId(primary.subclassId ?? '');
    const missing: BuildCompletionRequirementId[] = [];

    if (!classId) {
      missing.push('class.primary-class');
    }
    if (!subclassId) {
      missing.push('class.primary-subclass');
    }
    if (classId && this.#hasMissingRequiredFeatureChoices(classId, subclassId)) {
      missing.push('class.required-feature-choices');
    }
    if (this.#isSecondaryCompletionRelevant(snapshot.secondary)) {
      this.#appendMissingSecondaryRequirements(missing, snapshot.secondary);
    }

    return missing;
  }

  hasSecondarySlot(): boolean {
    const snapshot = this.#getConsistentSnapshot();
    return hasSecondaryDetails(snapshot.secondary)
      || this.getPendingMulticlassRequest() !== null
      || this.#enhancementManager.hasActiveMulticlassContribution();
  }

  getPendingMulticlassRequest(): DerivedDataRequest | null {
    const snapshot = this.#getConsistentSnapshot();
    const pendingRequests = this.#enhancementManager.getPendingMulticlassRequests();

    if (typeof snapshot.secondary.requestId === 'string') {
      const linkedRequest = pendingRequests.find((request) => request.id === snapshot.secondary.requestId);

      if (linkedRequest) {
        return linkedRequest;
      }
    }

    return pendingRequests[0] ?? null;
  }

  setPrimaryClass(classId: string): CharacterClassState {
    const normalizedClassId = normalizeOptionalId(classId);
    const snapshot = this.#getConsistentSnapshot();
    const previousClassId = normalizeOptionalId(snapshot.primary.classId ?? '');
    if (normalizedClassId === previousClassId) {
      return snapshot;
    }
    if (!normalizedClassId) {
      return previousClassId
        ? this.characterManager.resetToNewCharacter().document.build.classState
        : snapshot;
    }
    const initialization = this.#createPrimaryClassInitialization(normalizedClassId);
    const state = previousClassId
      ? this.characterManager.resetToNewCharacterWithPrimaryClass(initialization)
      : this.characterManager.applyPrimaryClassInitialization(initialization);
    return state.document.build.classState;
  }

  setPrimarySubclass(subclassId: string): CharacterClassState {
    const normalizedSubclassId = normalizeOptionalId(subclassId);
    const snapshot = this.#getConsistentSnapshot();
    const previousSubclassId = normalizeOptionalId(snapshot.primary.subclassId ?? '');
    if (normalizedSubclassId === previousSubclassId) {
      return snapshot;
    }
    const classId = normalizeOptionalId(snapshot.primary.classId ?? '');
    if (previousSubclassId) {
      return classId
        ? this.#resetToFreshPrimary(classId, normalizedSubclassId)
        : this.characterManager.resetToNewCharacter().document.build.classState;
    }
    if (!classId || !normalizedSubclassId) {
      return snapshot;
    }

    return this.#commitClassState((currentState) => ({
      ...currentState,
      primary: {
        ...currentState.primary,
        ...(normalizedSubclassId ? { subclassId: normalizedSubclassId } : {}),
      },
    }), (_previousState, currentState) => {
      if (normalizedSubclassId) {
        return currentState;
      }

      const { subclassId: _subclassId, ...primary } = currentState.primary;
      return {
        ...currentState,
        primary,
      };
    });
  }

  setSecondaryClass(classId: string): CharacterClassState {
    const normalizedClassId = normalizeOptionalId(classId);
    const pendingRequest = this.getPendingMulticlassRequest();
    const snapshot = this.#getConsistentSnapshot();
    const previousClassId = normalizeOptionalId(snapshot.secondary.classId ?? '');
    if (normalizedClassId === previousClassId) {
      return snapshot;
    }
    if (previousClassId) {
      return normalizedClassId
        ? this.#resetToFreshPrimary(normalizedClassId)
        : this.characterManager.resetToNewCharacter().document.build.classState;
    }
    if (!hasSecondaryDetails(snapshot.secondary)
      && !pendingRequest
      && !this.#enhancementManager.hasActiveMulticlassContribution()) {
      return snapshot;
    }

    const nextState = this.#commitClassState((currentState) => ({
      ...currentState,
      secondary: {
        ...currentState.secondary,
        enabled: true,
        ...(pendingRequest ? { requestId: pendingRequest.id } : {}),
        ...(normalizedClassId ? { classId: normalizedClassId } : {}),
      },
    }), (previousState, currentState) => {
      const previousClassId = normalizeOptionalId(previousState.secondary.classId ?? '');
      const baseSecondary: CharacterSecondaryClassState = {
        ...currentState.secondary,
        enabled: true,
      };

      if (!normalizedClassId) {
        const { classId: _classId, ...secondary } = baseSecondary;
        return clearSecondarySubclass({
          ...currentState,
          secondary,
        });
      }

      if (previousClassId !== normalizedClassId) {
        return clearSecondarySubclass(currentState);
      }

      return currentState;
    });

    return this.#resolvePendingMulticlassIfReady(nextState);
  }

  setSecondarySubclass(subclassId: string): CharacterClassState {
    const normalizedSubclassId = normalizeOptionalId(subclassId);
    const pendingRequest = this.getPendingMulticlassRequest();
    const snapshot = this.#getConsistentSnapshot();
    const previousSubclassId = normalizeOptionalId(snapshot.secondary.subclassId ?? '');
    if (normalizedSubclassId === previousSubclassId) {
      return snapshot;
    }
    if (previousSubclassId) {
      const classId = normalizeOptionalId(snapshot.secondary.classId ?? '');
      return classId
        ? this.#resetToFreshPrimary(classId, normalizedSubclassId)
        : this.characterManager.resetToNewCharacter().document.build.classState;
    }
    if (!hasSecondaryDetails(snapshot.secondary)
      && !pendingRequest
      && !this.#enhancementManager.hasActiveMulticlassContribution()) {
      return snapshot;
    }

    const nextState = this.#commitClassState((currentState) => ({
      ...currentState,
      secondary: {
        ...currentState.secondary,
        enabled: true,
        ...(pendingRequest ? { requestId: pendingRequest.id } : {}),
        ...(normalizedSubclassId ? { subclassId: normalizedSubclassId } : {}),
      },
    }), (_previousState, currentState) => {
      const baseSecondary: CharacterSecondaryClassState = {
        ...currentState.secondary,
        enabled: true,
      };

      if (normalizedSubclassId) {
        return currentState;
      }

      const { subclassId: _subclassId, ...secondary } = baseSecondary;
      return {
        ...currentState,
        secondary,
      };
    });

    return this.#resolvePendingMulticlassIfReady(nextState);
  }

  beginMulticlassResolution(requestId: string): CharacterClassState {
    const normalizedRequestId = normalizeOptionalId(requestId);
    const request = normalizedRequestId
      ? this.#enhancementManager.getPendingMulticlassRequests().find((entry) => entry.id === normalizedRequestId)
      : null;

    if (!request) {
      return this.getSnapshot();
    }

    const snapshot = this.getSnapshot();

    return this.#commitClassStateValue({
      ...snapshot,
      secondary: {
        ...snapshot.secondary,
        enabled: true,
        requestId: request.id,
      },
    });
  }

  resolveMulticlass(requestId: string): CharacterClassState {
    const normalizedRequestId = normalizeOptionalId(requestId);
    const snapshot = this.#getConsistentSnapshot();
    const pendingRequest = this.getPendingMulticlassRequest();

    if (!normalizedRequestId || pendingRequest?.id !== normalizedRequestId) {
      return snapshot;
    }

    const secondary = snapshot.secondary;
    const isSecondaryComplete = typeof secondary.classId === 'string' && secondary.classId.length > 0
      && typeof secondary.subclassId === 'string' && secondary.subclassId.length > 0;

    if (!isSecondaryComplete) {
      return snapshot;
    }

    this.#unlinkPendingMulticlassRequest(snapshot);
    let contribution;
    try {
      contribution = this.#enhancementManager.resolveMulticlassRequest(normalizedRequestId);
    } catch (error) {
      this.#restorePendingMulticlassRequest(normalizedRequestId);
      throw error;
    }

    if (!contribution) {
      return this.#restorePendingMulticlassRequest(normalizedRequestId);
    }

    const current = this.characterManager.getClassState();
    const { requestId: _requestId, contributionId: _existingContributionId, ...resolvedSecondary } = current.secondary;

    return this.#commitClassStateValue({
      ...current,
      secondary: {
        ...resolvedSecondary,
        enabled: true,
        contributionId: contribution.id,
      },
    });
  }

  #unlinkPendingMulticlassRequest(snapshot: CharacterClassState): CharacterClassState {
    const { requestId: _requestId, contributionId: _contributionId, ...secondary } = snapshot.secondary;
    return this.#commitClassStateValue({
      ...snapshot,
      secondary: { ...secondary, enabled: true },
    });
  }

  #restorePendingMulticlassRequest(requestId: string): CharacterClassState {
    const current = this.characterManager.getClassState();
    const { contributionId: _contributionId, ...secondary } = current.secondary;
    return this.#commitClassStateValue({
      ...current,
      secondary: { ...secondary, enabled: true, requestId },
    });
  }

  clearSecondarySlot(_reason: ClassManagerSecondarySlotClearReason): CharacterClassState {
    const snapshot = this.characterManager.getClassState();
    if (!hasSecondaryDetails(snapshot.secondary)) {
      return snapshot;
    }
    if (hasEstablishedSecondarySelection(snapshot.secondary)) {
      return this.characterManager.resetToNewCharacter().document.build.classState;
    }
    return this.#commitClassStateValue({
      ...snapshot,
      secondary: {
        slot: 'secondary',
        source: 'multiclass',
        enabled: false,
      },
    });
  }

  getFeatureBuildChoices(): CharacterFeatureBuildChoice[] {
    return this.characterManager.getFeatureBuildChoices();
  }

  getAvailableFoundationStanceIds(input: CharacterFeatureBuildChoiceIdentity): string[] | undefined {
    if (input.sourceKind !== 'subclass' || !isFoundationStanceChoice(input.buildChoiceId)) return;
    const subclass = this.#packManager.getClassPackReadModel().classes
      .flatMap(entry => entry.subclasses).find(entry => entry.id === input.sourceId);
    const catalog = subclass?.stanceCatalog;
    if (!subclass || !catalog || findStanceFoundation(subclass) !== input.featureId) return;

    const used = getFoundationStanceIds(subclass, this.getFeatureBuildChoices(), input);
    const advancement = this.characterManager.getAdvancementState();
    (advancement.stanceSelections ?? [])
      .filter(entry => entry.moduleId === catalog.moduleId && entry.level <= advancement.level)
      .forEach(entry => used.push(entry.stanceId));
    return getEligibleStances(catalog, 1, used).map(entry => entry.id);
  }

  setFeatureBuildChoice(choice: CharacterFeatureBuildChoiceInput): CharacterFeatureBuildChoice[] {
    if (!this.#isFeatureBuildChoiceCommandValid(choice)) {
      return this.getFeatureBuildChoices();
    }
    const id = createFeatureBuildChoiceId(choice);
    const nextChoice: CharacterFeatureBuildChoice = {
      id,
      sourceKind: choice.sourceKind,
      sourceId: choice.sourceId,
      featureId: choice.featureId,
      buildChoiceId: choice.buildChoiceId,
      value: choice.value,
    };
    const existingChoices = this.characterManager.getFeatureBuildChoices();
    const retainedChoices = existingChoices.filter((entry) => entry.id !== id);

    return this.commitCharacterManagerState(
      this.characterManager,
      [
        ...retainedChoices,
        nextChoice,
      ],
      (manager, state) => manager.replaceFeatureBuildChoices(state),
      (state) => state.document.build.featureBuildChoices,
    );
  }

  clearFeatureBuildChoice(choice: CharacterFeatureBuildChoiceIdentity): CharacterFeatureBuildChoice[] {
    const id = createFeatureBuildChoiceId(choice);

    return this.commitCharacterManagerState(
      this.characterManager,
      this.characterManager.getFeatureBuildChoices().filter((entry) => entry.id !== id),
      (manager, state) => manager.replaceFeatureBuildChoices(state),
      (state) => state.document.build.featureBuildChoices,
    );
  }

  #commitClassState(
    applyValue: (currentState: CharacterClassState) => CharacterClassState,
    clearValue?: (previousState: CharacterClassState, nextState: CharacterClassState) => CharacterClassState,
  ): CharacterClassState {
    const currentState = this.#getConsistentSnapshot();
    const appliedState = applyValue(currentState);
    const nextState = clearValue ? clearValue(currentState, appliedState) : appliedState;
    return this.#commitClassStateValue(nextState);
  }

  #commitClassStateValue(nextState: CharacterClassState): CharacterClassState {
    return this.commitSliceValue(nextState);
  }

  #getConsistentSnapshot(): CharacterClassState {
    const snapshot = this.characterManager.getClassState();
    return this.#reconcileSecondarySlotConsistency(snapshot);
  }

  #createPrimaryClassInitialization(
    classId: string,
    subclassId?: string,
  ): CharacterPrimaryClassInitialization {
    const selectedClass = this.#packManager
      .getClassPackReadModel()
      .classes
      .find((entry) => entry.id === classId);
    const classBaseValues = new Map(Object.entries(selectedClass?.baseValues ?? {}));
    return {
      classId,
      ...(subclassId ? { subclassId } : {}),
      baseValues: [
        { key: CharacterScalarDefinition.COMBAT_EVASION.key, value: selectedClass?.startingEvasion ?? 0 },
        { key: CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key, value: selectedClass?.startingHitPoints ?? 0 },
        { key: CharacterScalarDefinition.RESOURCE_MAX_STRESS.key, value: selectedClass?.startingStress ?? 0 },
        ...CHARACTER_SINGLETON_SCALAR_DEFINITIONS
          .filter((definition) => definition.category === 'class')
          .map((definition) => ({ key: definition.key, value: classBaseValues.get(definition.key) ?? 0 })),
      ],
    };
  }

  #resetToFreshPrimary(classId: string, subclassId?: string): CharacterClassState {
    return this.characterManager
      .resetToNewCharacterWithPrimaryClass(this.#createPrimaryClassInitialization(classId, subclassId))
      .document.build.classState;
  }

  #hasMissingRequiredFeatureChoices(classId: string, subclassId: string | undefined): boolean {
    const selectedClass = this.#packManager.getClassPackReadModel().classes.find((entry) => entry.id === classId);
    if (!selectedClass) {
      return false;
    }
    const selectedSubclass = subclassId
      ? selectedClass.subclasses.find((entry) => entry.id === subclassId)
      : undefined;
    const classChoices = this.#createRequiredFeatureChoices('class', classId, selectedClass.features);
    const subclassChoices = selectedSubclass
      ? this.#createRequiredFeatureChoices(
        'subclass',
        selectedSubclass.id,
        selectedSubclass.features.filter((feature) => feature.kind === 'foundation'),
      )
      : [];
    const savedChoices = new Map(this.getFeatureBuildChoices().map((entry) => [entry.id, entry.value]));

    return [...classChoices, ...subclassChoices].some(({ identity, choice }) => {
      const value = savedChoices.get(createFeatureBuildChoiceId(identity));
      return !this.#isRequiredFeatureChoiceValueValid(choice, value)
        || !this.#isStanceChoiceAvailable({ ...identity, value });
    });
  }

  #isFeatureBuildChoiceCommandValid(input: CharacterFeatureBuildChoiceInput): boolean {
    const classState = this.#getConsistentSnapshot();
    if (!this.#getOwnedFeatureSourceIds(input.sourceKind, classState).includes(input.sourceId)) return false;
    const sourceFeatures = this.#getOwnedSourceFeatures(input);
    const buildChoice = sourceFeatures
      ?.find((feature) => feature.id === input.featureId)
      ?.buildChoices.find((choice) => choice.id === input.buildChoiceId);
    return Boolean(buildChoice && this.#isRequiredFeatureChoiceValueValid(buildChoice, input.value)
      && this.#isStanceChoiceAvailable(input));
  }

  #isStanceChoiceAvailable(input: CharacterFeatureBuildChoiceInput): boolean {
    const available = this.getAvailableFoundationStanceIds(input);
    return available?.some(id => id === input.value) ?? true;
  }

  #getOwnedFeatureSourceIds(
    sourceKind: CharacterFeatureBuildChoiceInput['sourceKind'],
    classState: CharacterClassState,
  ): Array<string | undefined> {
    if (sourceKind === 'class') {
      return [classState.primary.classId, classState.secondary.enabled ? classState.secondary.classId : undefined];
    }
    return [classState.primary.subclassId, classState.secondary.enabled ? classState.secondary.subclassId : undefined];
  }

  #getOwnedSourceFeatures(input: CharacterFeatureBuildChoiceInput): ClassPackReadModelFeature[] | undefined {
    const classes = this.#packManager.getClassPackReadModel().classes;
    if (input.sourceKind === 'class') {
      return classes.find((entry) => entry.id === input.sourceId)?.features;
    }
    return classes.flatMap((entry) => entry.subclasses)
      .find((entry) => entry.id === input.sourceId)?.features;
  }

  #isSecondaryCompletionRelevant(secondary: CharacterSecondaryClassState): boolean {
    return secondary.enabled === true
      || this.getPendingMulticlassRequest() !== null
      || this.#enhancementManager.hasActiveMulticlassContribution();
  }

  #appendMissingSecondaryRequirements(
    missing: BuildCompletionRequirementId[],
    secondary: CharacterSecondaryClassState,
  ): void {
    const classId = normalizeOptionalId(secondary.classId ?? '');
    const subclassId = normalizeOptionalId(secondary.subclassId ?? '');
    if (!classId) {
      missing.push('class.secondary-class');
    }
    if (!subclassId) {
      missing.push('class.secondary-subclass');
    }
    if (classId && subclassId && this.#hasMissingRequiredFeatureChoices(classId, subclassId)) {
      missing.push('class.secondary-required-feature-choices');
    }
  }

  #createRequiredFeatureChoices(
    sourceKind: 'class' | 'subclass',
    sourceId: string,
    features: readonly ClassPackReadModelFeature[],
  ): Array<{ identity: CharacterFeatureBuildChoiceIdentity; choice: ClassPackReadModelBuildChoice }> {
    return features.flatMap((feature) => feature.buildChoices
      .filter((choice) => choice.required)
      .map((choice) => ({
        identity: { sourceKind, sourceId, featureId: feature.id, buildChoiceId: choice.id },
        choice,
      })));
  }

  #isRequiredFeatureChoiceValueValid(choice: ClassPackReadModelBuildChoice, value: unknown): boolean {
    if (choice.kind === 'single_select') {
      return typeof value === 'string' && choice.options.some((option) => option.value === value);
    }

    return typeof value === 'number'
      && Number.isInteger(value)
      && value >= choice.min
      && value <= choice.max
      && Number.isInteger((value - choice.min) / choice.step);
  }

  #resolvePendingMulticlassIfReady(snapshot: CharacterClassState): CharacterClassState {
    const pendingRequest = this.getPendingMulticlassRequest();
    const secondary = snapshot.secondary;
    const isSecondaryComplete = typeof secondary.classId === 'string' && secondary.classId.length > 0
      && typeof secondary.subclassId === 'string' && secondary.subclassId.length > 0;

    if (!pendingRequest || !isSecondaryComplete || typeof secondary.contributionId === 'string') {
      return snapshot;
    }

    return this.resolveMulticlass(pendingRequest.id);
  }

  #secondaryReferenceCount(secondary: CharacterSecondaryClassState): number | undefined {
    if (typeof secondary.contributionId === 'string') {
      return this.#enhancementManager.getActiveMulticlassContributions()
        .filter((entry) => entry.id === secondary.contributionId).length;
    }
    if (typeof secondary.requestId === 'string') {
      return this.#enhancementManager.getPendingMulticlassRequests()
        .filter((entry) => entry.id === secondary.requestId).length;
    }
    return undefined;
  }

  #secondaryConsistencyReason(secondary: CharacterSecondaryClassState): ClassManagerSecondarySlotClearReason | undefined {
    if (this.#secondaryReferenceCount(secondary) !== 0) return undefined;
    return typeof secondary.contributionId === 'string'
      ? 'missing-multiclass-contribution'
      : 'missing-multiclass-request';
  }

  #reconcileSecondarySlotConsistency(snapshot: CharacterClassState): CharacterClassState {
    const reason = this.#secondaryConsistencyReason(snapshot.secondary);
    return reason ? this.clearSecondarySlot(reason) : snapshot;
  }

}
