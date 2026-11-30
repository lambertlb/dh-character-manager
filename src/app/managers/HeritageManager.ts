import type {
  AppEventBus,
  BuildCompletionRequirementId,
  CharacterAncestryFeatureSlot,
  CharacterFeatureBuildChoice,
  CharacterHeritageState,
  CharacterChangedEvent,
  DerivedDataRequest,
  ICharacterManager,
  ICharacterStorageManager,
  IEnhancementManager,
  IHeritageManager,
  PackChangedEvent,
  PersistedEnhancementContribution,
} from '../types.ts';

import { CharacterSliceManager, isRecord } from './BaseManager.ts';

interface HeritageManagerOptions {
  eventBus?: AppEventBus | null;
  characterManager: ICharacterManager & ICharacterStorageManager;
  enhancementManager: IEnhancementManager;
  resolveActivePackData?: () => Record<string, unknown> | null;
  resolveAncestryFeatureIds?: (ancestryId: string) => string[];
}

interface ActiveHeritageFeature {
  sourceId: string;
  featureId: string;
  enhancements: unknown;
  requestTemplates: unknown;
}

interface PreparedHeritageFeature extends ActiveHeritageFeature {
  requests: DerivedDataRequest[];
}

const FEATURE_SOURCE_KIND = 'feature';
const PRIMARY_PROFILE_ID = 'primary';
const ANCESTRY_SOURCE_PREFIX = 'ancestry:';
const COMMUNITY_SOURCE_PREFIX = 'community:';
const RESOLVED_ANCESTRY_SOURCE_PREFIX = `${FEATURE_SOURCE_KIND}:${ANCESTRY_SOURCE_PREFIX}`;
const RESOLVED_COMMUNITY_SOURCE_PREFIX = `${FEATURE_SOURCE_KIND}:${COMMUNITY_SOURCE_PREFIX}`;

function normalizeOptionalId(value: string): string | undefined {
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : undefined;
}

function normalizeFeatureIds(featureIds: string[]): string[] {
  return featureIds.flatMap((value) => {
    const normalized = normalizeOptionalId(value);
    return normalized ? [normalized] : [];
  });
}

function findRecordById(records: unknown, id: string): Record<string, unknown> | null {
  if (!Array.isArray(records)) {
    return null;
  }
  return records.find((entry) => isRecord(entry) && entry.id === id) as Record<string, unknown> | undefined
    ?? null;
}

function readPackAncestry(
  activePackData: Record<string, unknown> | null,
  ancestryId: string,
): Record<string, unknown> | null {
  return activePackData ? findRecordById(activePackData.ancestries, ancestryId) : null;
}

function readPackAncestryFeatureIds(
  activePackData: Record<string, unknown> | null,
  ancestryId: string,
): string[] {
  const ancestry = readPackAncestry(activePackData, ancestryId);
  if (!ancestry || !Array.isArray(ancestry.features)) {
    return [];
  }
  return ancestry.features.flatMap((feature): string[] => (
    isRecord(feature) && typeof feature.id === 'string' && feature.id.length > 0
      ? [feature.id]
      : []
  ));
}

function readPackAncestryFeature(
  activePackData: Record<string, unknown> | null,
  ancestryId: string,
  featureId: string,
): Record<string, unknown> | null {
  const ancestry = readPackAncestry(activePackData, ancestryId);
  return ancestry ? findRecordById(ancestry.features, featureId) : null;
}

function readPackCommunity(
  activePackData: Record<string, unknown> | null,
  communityId: string,
): Record<string, unknown> | null {
  return activePackData ? findRecordById(activePackData.communities, communityId) : null;
}

function hasPackAncestry(
  activePackData: Record<string, unknown> | null,
  ancestryId: string | undefined,
): boolean {
  return Boolean(ancestryId && readPackAncestry(activePackData, ancestryId));
}

function hasPackCommunity(
  activePackData: Record<string, unknown> | null,
  communityId: string | undefined,
): boolean {
  return Boolean(communityId && readPackCommunity(activePackData, communityId));
}

function isMissingMixedSecondaryAncestry(
  activePackData: Record<string, unknown> | null,
  state: CharacterHeritageState,
): boolean {
  return state.ancestryMode === 'mixed'
    && (!hasPackAncestry(activePackData, state.secondaryAncestryId)
      || state.secondaryAncestryId === state.primaryAncestryId);
}

function createActiveFeature(
  sourceKind: 'ancestry' | 'community',
  ownerId: string,
  feature: Record<string, unknown>,
): ActiveHeritageFeature | null {
  if (typeof feature.id !== 'string' || feature.id.length === 0) {
    return null;
  }
  return {
    sourceId: `${sourceKind}:${ownerId}:${feature.id}`,
    featureId: feature.id,
    enhancements: feature.enhancements,
    requestTemplates: feature.enhancementRequestTemplates,
  };
}

function isHeritageManagedSourceId(sourceId: string): boolean {
  return sourceId.startsWith(ANCESTRY_SOURCE_PREFIX)
    || sourceId.startsWith(COMMUNITY_SOURCE_PREFIX)
    || sourceId.startsWith(RESOLVED_ANCESTRY_SOURCE_PREFIX)
    || sourceId.startsWith(RESOLVED_COMMUNITY_SOURCE_PREFIX);
}

/**
 * Owns structured ancestry/community commands and translates active heritage
 * feature metadata through the canonical enhancement owner.
 */
export class HeritageManager extends CharacterSliceManager<CharacterHeritageState, ICharacterManager & ICharacterStorageManager> implements IHeritageManager {
  readonly #enhancementManager: IEnhancementManager;
  readonly #resolveActivePackData: () => Record<string, unknown> | null;
  readonly #resolveAncestryFeatureIds: (ancestryId: string) => string[];
  #isReconciling = false;

  constructor({
    eventBus,
    characterManager,
    enhancementManager,
    resolveActivePackData,
    resolveAncestryFeatureIds,
  }: HeritageManagerOptions) {
    super(
      characterManager,
      (manager, state) => manager.replaceHeritageState(state),
      (state) => state.document.build.heritage,
      { eventBus },
    );
    this.#enhancementManager = enhancementManager;
    this.#resolveActivePackData = resolveActivePackData ?? (() => null);
    this.#resolveAncestryFeatureIds = resolveAncestryFeatureIds ?? ((ancestryId) => (
      readPackAncestryFeatureIds(this.#resolveActivePackData(), ancestryId)
    ));
  }

  getSnapshot(): CharacterHeritageState {
    return this.characterManager.getHeritageState();
  }

  override get missingRequirementIds(): readonly BuildCompletionRequirementId[] {
    const state = this.getSnapshot();
    const activePackData = this.#resolveActivePackData();
    const missing: BuildCompletionRequirementId[] = [];

    if (!hasPackAncestry(activePackData, state.primaryAncestryId)) {
      missing.push('heritage.primary-ancestry');
    }
    if (isMissingMixedSecondaryAncestry(activePackData, state)) {
      missing.push('heritage.secondary-ancestry');
    }
    if (state.ancestryMode === 'mixed' && !this.#hasValidMixedAncestryFeatures(state)) {
      missing.push('heritage.mixed-ancestry-features');
    }
    if (!hasPackCommunity(activePackData, state.communityId)) {
      missing.push('heritage.community');
    }

    return missing;
  }

  isMixedAncestryEnabled(): boolean {
    return this.getSnapshot().ancestryMode === 'mixed';
  }

  getSelectedAncestryIds(): string[] {
    const snapshot = this.getSnapshot();
    return [snapshot.primaryAncestryId, snapshot.secondaryAncestryId]
      .filter((value): value is string => typeof value === 'string' && value.length > 0);
  }

  getSelectedCommunityId(): string | null {
    const communityId = this.getSnapshot().communityId;
    return typeof communityId === 'string' && communityId.length > 0 ? communityId : null;
  }

  getSelectedTransformationId(): string | null {
    const id = this.getSnapshot().transformationId;
    return id && findRecordById(this.#resolveActivePackData()?.transformations, id) ? id : null;
  }

  setTransformation(transformationId: string | null): CharacterHeritageState {
    if (transformationId !== null && !findRecordById(this.#resolveActivePackData()?.transformations, transformationId)) {
      throw new Error('Transformation must belong to the active pack.');
    }
    return this.#commitHeritageState({ ...this.getSnapshot(), transformationId });
  }

  setMixedAncestryEnabled(enabled: boolean): CharacterHeritageState {
    const nextState = this.cloneData(this.getSnapshot());
    nextState.ancestryMode = enabled ? 'mixed' : 'standard';
    if (!enabled) {
      return this.#commitHeritageState(this.#normalizeStandardState(nextState));
    }
    nextState.selectedAncestryFeatureIds = [];
    return this.#commitHeritageState(this.#normalizeMixedState(nextState));
  }

  setPrimaryAncestry(ancestryId: string): CharacterHeritageState {
    const normalizedAncestryId = normalizeOptionalId(ancestryId);
    const snapshot = this.getSnapshot();
    const nextState = this.cloneData(snapshot);
    if (normalizedAncestryId) {
      nextState.primaryAncestryId = normalizedAncestryId;
    } else {
      delete nextState.primaryAncestryId;
    }
    if (nextState.ancestryMode === 'standard') {
      return this.#commitHeritageState(this.#normalizeStandardState(nextState));
    }
    if (snapshot.primaryAncestryId !== nextState.primaryAncestryId) {
      nextState.selectedAncestryFeatureIds = [];
    }
    if (nextState.primaryAncestryId && nextState.secondaryAncestryId === nextState.primaryAncestryId) {
      delete nextState.secondaryAncestryId;
    }
    return this.#commitHeritageState(this.#normalizeMixedState(nextState));
  }

  setSecondaryAncestry(ancestryId: string): CharacterHeritageState {
    const normalizedAncestryId = normalizeOptionalId(ancestryId);
    const snapshot = this.getSnapshot();
    const nextState = this.cloneData(snapshot);
    if (normalizedAncestryId) {
      nextState.secondaryAncestryId = normalizedAncestryId;
    } else {
      delete nextState.secondaryAncestryId;
    }
    if (nextState.ancestryMode !== 'mixed') {
      return this.#commitHeritageState(this.#normalizeStandardState(nextState));
    }
    if (nextState.secondaryAncestryId && nextState.secondaryAncestryId === nextState.primaryAncestryId) {
      delete nextState.secondaryAncestryId;
    }
    if (snapshot.secondaryAncestryId !== nextState.secondaryAncestryId) {
      const primaryFeatureId = nextState.selectedAncestryFeatureIds[0];
      nextState.selectedAncestryFeatureIds = primaryFeatureId ? [primaryFeatureId] : [];
    }
    return this.#commitHeritageState(this.#normalizeMixedState(nextState));
  }

  setSelectedAncestryFeature(
    slot: CharacterAncestryFeatureSlot,
    featureId: string,
  ): CharacterHeritageState {
    const normalizedFeatureId = normalizeOptionalId(featureId);
    const nextState = this.cloneData(this.getSnapshot());
    if (nextState.ancestryMode === 'standard') {
      return this.#commitHeritageState(this.#normalizeStandardState(nextState));
    }
    const currentPrimaryFeatureId = nextState.selectedAncestryFeatureIds[0];
    const currentSecondaryFeatureId = nextState.selectedAncestryFeatureIds[1];
    if (slot === 'primary') {
      const primaryFeatureId = this.#resolveValidFeatureId(nextState.primaryAncestryId, normalizedFeatureId);
      const secondaryFeatureId = this.#resolveValidFeatureId(
        nextState.secondaryAncestryId,
        currentSecondaryFeatureId,
      );
      nextState.selectedAncestryFeatureIds = primaryFeatureId
        ? secondaryFeatureId ? [primaryFeatureId, secondaryFeatureId] : [primaryFeatureId]
        : [];
      return this.#commitHeritageState(this.#normalizeMixedState(nextState));
    }
    const primaryFeatureId = this.#resolveValidFeatureId(
      nextState.primaryAncestryId,
      currentPrimaryFeatureId,
    );
    if (!primaryFeatureId) {
      nextState.selectedAncestryFeatureIds = [];
      return this.#commitHeritageState(this.#normalizeMixedState(nextState));
    }
    const secondaryFeatureId = this.#resolveValidFeatureId(
      nextState.secondaryAncestryId,
      normalizedFeatureId,
    );
    nextState.selectedAncestryFeatureIds = secondaryFeatureId
      ? [primaryFeatureId, secondaryFeatureId]
      : [primaryFeatureId];
    return this.#commitHeritageState(this.#normalizeMixedState(nextState));
  }

  setCommunity(communityId: string): CharacterHeritageState {
    const normalizedCommunityId = normalizeOptionalId(communityId);
    const nextState = this.cloneData(this.getSnapshot());
    if (normalizedCommunityId) {
      nextState.communityId = normalizedCommunityId;
    } else {
      delete nextState.communityId;
    }
    return this.#commitHeritageState(nextState);
  }

  protected override onCharacterChanged(_event: CharacterChangedEvent): void {
    this.#reconcileCurrentState();
  }

  protected override onPackChanged(_event: PackChangedEvent): void {
    this.#reconcileCurrentState();
  }

  #commitHeritageState(nextState: CharacterHeritageState): CharacterHeritageState {
    const currentState = this.getSnapshot();
    if (this.structuralEqual(currentState, nextState)) {
      return this.cloneData(currentState);
    }
    this.#isReconciling = true;
    try {
      const committed = this.commitSliceValueIfChanged(nextState);
      this.#reconcileFeatureBuildChoices(committed);
      this.#reconcileFeatureEffects(committed);
      return committed;
    } finally {
      this.#isReconciling = false;
    }
  }

  #reconcileCurrentState(): void {
    if (this.#isReconciling) {
      return;
    }
    this.#isReconciling = true;
    try {
      const state = this.getSnapshot();
      this.#reconcileFeatureBuildChoices(state);
      this.#reconcileFeatureEffects(state);
    } finally {
      this.#isReconciling = false;
    }
  }

  #reconcileFeatureBuildChoices(state: CharacterHeritageState): void {
    const selectedAncestries = new Set([
      state.primaryAncestryId,
      state.secondaryAncestryId,
    ].filter((value): value is string => typeof value === 'string'));
    const selectedFeatures = new Set(state.selectedAncestryFeatureIds);
    const current = this.characterManager.getFeatureBuildChoices();
    const next = current.filter((entry) => this.#isFeatureBuildChoiceActive(
      entry,
      selectedAncestries,
      selectedFeatures,
      state.communityId,
    ));
    if (!this.structuralEqual(current, next)) {
      this.characterManager.replaceFeatureBuildChoices(next);
    }
  }

  #isFeatureBuildChoiceActive(
    entry: CharacterFeatureBuildChoice,
    selectedAncestries: ReadonlySet<string>,
    selectedFeatures: ReadonlySet<string>,
    communityId: string | undefined,
  ): boolean {
    if (entry.sourceKind === 'ancestry') {
      return selectedAncestries.has(entry.sourceId) && selectedFeatures.has(entry.featureId);
    }
    if (entry.sourceKind === 'community') {
      return entry.sourceId === communityId;
    }
    return true;
  }

  #reconcileFeatureEffects(state: CharacterHeritageState): void {
    const activeFeatures = this.#readActiveFeatures(state);
    const prepared = activeFeatures.map((feature): PreparedHeritageFeature => ({
      ...feature,
      requests: Array.isArray(feature.requestTemplates)
        ? this.#enhancementManager.createRequestsFromEnhancementRequestTemplates(
          feature.requestTemplates,
          this.#createFeatureSource(feature),
        )
        : [],
    }));
    const activeSourceIds = new Set(prepared.flatMap((feature) => [
      feature.sourceId,
      ...feature.requests.map((request) => request.id),
    ]));
    const ledger = this.#enhancementManager.getSnapshot();
    const staleSourceIds = new Set<string>();
    for (const entry of [...ledger.requests, ...ledger.contributions]) {
      if (
        entry.sourceKind === FEATURE_SOURCE_KIND
        && isHeritageManagedSourceId(entry.sourceId)
        && !activeSourceIds.has(entry.sourceId)
      ) {
        staleSourceIds.add(entry.sourceId);
      }
    }
    if (staleSourceIds.size > 0) {
      this.#enhancementManager.removeRequestsAndContributionsBySource(
        FEATURE_SOURCE_KIND,
        [...staleSourceIds],
      );
    }
    for (const feature of prepared) {
      this.#reconcileFeature(feature);
    }
  }

  #reconcileFeature(feature: PreparedHeritageFeature): void {
    const source = this.#createFeatureSource(feature);
    const contributions = Array.isArray(feature.enhancements)
      ? this.#enhancementManager.createContributionsFromEnhancementRecords(
        feature.enhancements,
        source,
      ).filter((entry): entry is PersistedEnhancementContribution => 'target' in entry)
      : [];
    this.#enhancementManager.reconcileSourceContributions({
      sourceKind: FEATURE_SOURCE_KIND,
      sourceId: feature.sourceId,
      contributions,
    });
    const resolvedRequestIds = new Set(
      this.#enhancementManager.getSnapshot().contributions
        .filter((entry) => entry.sourceKind === FEATURE_SOURCE_KIND)
        .map((entry) => entry.sourceId),
    );
    this.#enhancementManager.reconcileSourceRequests({
      sourceKind: FEATURE_SOURCE_KIND,
      sourceId: feature.sourceId,
      requests: feature.requests.filter((request) => !resolvedRequestIds.has(request.id)),
    });
  }

  #createFeatureSource(feature: ActiveHeritageFeature) {
    return {
      sourceKind: FEATURE_SOURCE_KIND,
      sourceId: feature.sourceId,
      profileId: PRIMARY_PROFILE_ID,
      featureId: feature.featureId,
    };
  }

  #readActiveFeatures(state: CharacterHeritageState): ActiveHeritageFeature[] {
    const pack = this.#resolveActivePackData();
    if (!pack) {
      return [];
    }
    const active = [
      ...this.#readActiveAncestryFeatures(state, pack),
      ...this.#readActiveCommunityFeatures(state, pack),
    ];
    return Array.from(new Map(active.map((feature) => [feature.sourceId, feature])).values());
  }

  #readActiveAncestryFeatures(
    state: CharacterHeritageState,
    pack: Record<string, unknown>,
  ): ActiveHeritageFeature[] {
    const primaryAncestryId = state.primaryAncestryId;
    if (!primaryAncestryId) {
      return [];
    }
    if (state.ancestryMode === 'standard') {
      return state.selectedAncestryFeatureIds.flatMap((featureId) => (
        this.#readActiveAncestryFeature(pack, primaryAncestryId, featureId)
      ));
    }
    return [
      ...this.#readActiveAncestryFeature(
        pack,
        primaryAncestryId,
        state.selectedAncestryFeatureIds[0],
      ),
      ...this.#readActiveAncestryFeature(
        pack,
        state.secondaryAncestryId,
        state.selectedAncestryFeatureIds[1],
      ),
    ];
  }

  #readActiveAncestryFeature(
    pack: Record<string, unknown>,
    ancestryId: string | undefined,
    featureId: string | undefined,
  ): ActiveHeritageFeature[] {
    if (!ancestryId || !featureId) {
      return [];
    }
    const feature = readPackAncestryFeature(pack, ancestryId, featureId);
    const activeFeature = feature ? createActiveFeature('ancestry', ancestryId, feature) : null;
    return activeFeature ? [activeFeature] : [];
  }

  #readActiveCommunityFeatures(
    state: CharacterHeritageState,
    pack: Record<string, unknown>,
  ): ActiveHeritageFeature[] {
    if (!state.communityId) {
      return [];
    }
    const community = readPackCommunity(pack, state.communityId);
    const feature = community && isRecord(community.feature) ? community.feature : null;
    const activeFeature = feature
      ? createActiveFeature('community', state.communityId, feature)
      : null;
    return activeFeature ? [activeFeature] : [];
  }

  #normalizeStandardState(nextState: CharacterHeritageState): CharacterHeritageState {
    delete nextState.secondaryAncestryId;
    if (!nextState.primaryAncestryId) {
      nextState.selectedAncestryFeatureIds = [];
      return nextState;
    }
    nextState.selectedAncestryFeatureIds = this.#resolveAncestryFeatureIds(nextState.primaryAncestryId)
      .slice(0, 2);
    return nextState;
  }

  #normalizeMixedState(nextState: CharacterHeritageState): CharacterHeritageState {
    if (!nextState.primaryAncestryId) {
      delete nextState.secondaryAncestryId;
      nextState.selectedAncestryFeatureIds = [];
      return nextState;
    }
    if (nextState.secondaryAncestryId === nextState.primaryAncestryId) {
      delete nextState.secondaryAncestryId;
    }
    const nextFeatureIds = normalizeFeatureIds(nextState.selectedAncestryFeatureIds);
    const primaryFeatureId = this.#resolveValidFeatureId(
      nextState.primaryAncestryId,
      nextFeatureIds[0],
    );
    if (!primaryFeatureId) {
      nextState.selectedAncestryFeatureIds = [];
      return nextState;
    }
    const secondaryFeatureId = this.#resolveValidFeatureId(
      nextState.secondaryAncestryId,
      nextFeatureIds[1],
    );
    nextState.selectedAncestryFeatureIds = secondaryFeatureId
      ? [primaryFeatureId, secondaryFeatureId]
      : [primaryFeatureId];
    return nextState;
  }

  #resolveValidFeatureId(
    ancestryId: string | undefined,
    featureId: string | undefined,
  ): string | undefined {
    if (!ancestryId || !featureId) {
      return undefined;
    }
    const normalizedFeatureId = normalizeOptionalId(featureId);
    return normalizedFeatureId && this.#resolveAncestryFeatureIds(ancestryId).includes(normalizedFeatureId)
      ? normalizedFeatureId
      : undefined;
  }

  #hasValidMixedAncestryFeatures(state: CharacterHeritageState): boolean {
    const primaryFeatureId = state.selectedAncestryFeatureIds[0];
    const secondaryFeatureId = state.selectedAncestryFeatureIds[1];
    return Boolean(
      primaryFeatureId
      && secondaryFeatureId
      && this.#resolveValidFeatureId(state.primaryAncestryId, primaryFeatureId) === primaryFeatureId
      && this.#resolveValidFeatureId(state.secondaryAncestryId, secondaryFeatureId) === secondaryFeatureId,
    );
  }
}
