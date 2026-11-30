import type {
  ActiveSubclassCardDetailReadModel,
  DomainCardActionSource,
  CharacterCardsState,
  CharacterOwnedCardRecord,
  DerivedDataRequest,
  DomainCardContentBlock,
  DomainCardCatalogEntry,
  DomainCardsAccessibleDomain,
  DomainCardsLoadoutState,
  DomainCardsOwnershipReadModel,
  DomainCardEffectHandling,
  DomainCardLoadoutRules,
  ICharacterStorageManager,
  IDomainCardsManager,
  IEnhancementManager,
  AppEventBus,
  BuildCompletionRequirementId,
  PersistedEnhancementContribution,
} from '../types';

import { readFeatureActions } from '../packReadModels';
import { CharacterSliceManager, isRecord, readOptionalString, readStringArray, uniqueStrings } from './BaseManager.ts';

interface DomainCardsManagerOptions {
  eventBus?: AppEventBus;
  characterManager: ICharacterStorageManager;
  enhancementManager: IEnhancementManager;
  resolveActivePackData?: () => Record<string, unknown> | null;
}

interface DomainCardsCatalogSnapshot {
  accessibleDomains: DomainCardsAccessibleDomain[];
  available: DomainCardCatalogEntry[];
  byId: Map<string, DomainCardCatalogEntry>;
}

interface DomainCardsCatalogCache {
  activePackData: Record<string, unknown> | null;
  snapshot: DomainCardsCatalogSnapshot;
}

interface DomainCardsCatalogBuildContext {
  state: CharacterCardsState;
  currentLevel: number;
  hasPendingDomainRequest: boolean;
  startingSelectionComplete: boolean;
  startingSelectionDomainIds: Set<string>;
}

const STARTING_CARD_SELECTION_LIMIT = 2;
const DEFAULT_LOADOUT_LIMIT = 5;
const DEFAULT_CARD_EFFECT_HANDLING: DomainCardEffectHandling = {
  authoredTextVisible: true,
  autoApplyDerivedEffects: false,
  autoApplyEffects: false,
};
const PRIMARY_FOUNDATION_SOURCE_PREFIX = 'primary-subclass:';
const SECONDARY_FOUNDATION_SOURCE_PREFIX = 'secondary-subclass:';
const SUBCLASS_UPGRADE_OPTION_ID = 'subclass-upgrade';
const DOMAIN_CARD_SELECTION_CAPABILITY = 'domain_card_selection';

function readDomainCardContentBlocks(value: unknown): DomainCardContentBlock[] | undefined {
  if (!Array.isArray(value) || value.length === 0) {
    return undefined;
  }

  const blocks: DomainCardContentBlock[] = [];
  for (const entry of value) {
    const block = readDomainCardContentBlock(entry);
    if (block) {
      blocks.push(block);
    }
  }

  return blocks.length > 0 ? blocks : undefined;
}

function readDomainCardContentBlock(value: unknown): DomainCardContentBlock | null {
  if (!isRecord(value)) {
    return null;
  }

  const kind = readOptionalString(value.kind);
  return kind === 'text' ? readDomainCardTextBlock(value) : readDomainCardOptionsBlock(value, kind ?? undefined);
}

function readDomainCardTextBlock(value: Record<string, unknown>): DomainCardContentBlock | null {
  const text = readOptionalString(value.text);
  return text ? { kind: 'text', text } : null;
}

function readDomainCardOptionsBlock(value: Record<string, unknown>, kind: string | undefined): DomainCardContentBlock | null {
  if (kind !== 'options' || !Array.isArray(value.items) || value.items.length === 0) {
    return null;
  }

  const items = value.items.flatMap(readDomainCardOptionItem);
  const leadIn = readOptionalString(value.leadIn) ?? undefined;

  return items.length > 0
    ? {
      kind: 'options',
      ...(leadIn ? { leadIn } : {}),
      items,
    }
    : null;
}

function readDomainCardOptionItem(item: unknown): Array<{ name?: string; text: string }> {
  if (!isRecord(item)) {
    return [];
  }

  const text = readOptionalString(item.text);
  const name = readOptionalString(item.name) ?? undefined;

  return text ? [{ ...(name ? { name } : {}), text }] : [];
}

function humanizeLabel(value: string): string {
  return value
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(' ');
}

function normalizeOptionalId(value: string): string | undefined {
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : undefined;
}

function compareCards(left: DomainCardCatalogEntry, right: DomainCardCatalogEntry): number {
  const leftLevel = left.level ?? Number.MAX_SAFE_INTEGER;
  const rightLevel = right.level ?? Number.MAX_SAFE_INTEGER;

  if (leftLevel !== rightLevel) {
    return leftLevel - rightLevel;
  }

  return left.title.localeCompare(right.title, undefined, {
    sensitivity: 'base',
  });
}

function resolveStartingCardSelections(
  state: CharacterCardsState,
  limit = STARTING_CARD_SELECTION_LIMIT,
  excludedCardIds = new Set<string>(),
): string[] {
  const explicitSelections = uniqueStrings(state.startingCardIds ?? [])
    .filter((cardId) => state.owned.includes(cardId) && !excludedCardIds.has(cardId));

  if (explicitSelections.length > 0) {
    return explicitSelections.slice(0, limit);
  }

  return state.owned.filter((cardId) => !excludedCardIds.has(cardId)).slice(0, limit);
}

function createFoundationCardRecord(
  slot: 'primary' | 'secondary',
  subclassId: string,
  cardId: string,
): CharacterOwnedCardRecord {
  return {
    cardId,
    sourceKind: slot === 'primary' ? 'class' : 'multiclass',
    sourceId: `${slot}-subclass:${subclassId}:foundation`,
  };
}

function isFoundationCardRecord(record: CharacterOwnedCardRecord): boolean {
  if (record.sourceKind === 'class') {
    return record.sourceId?.startsWith(PRIMARY_FOUNDATION_SOURCE_PREFIX) === true
      && record.sourceId.endsWith(':foundation');
  }

  return record.sourceKind === 'multiclass'
    && record.sourceId?.startsWith(SECONDARY_FOUNDATION_SOURCE_PREFIX) === true
    && record.sourceId.endsWith(':foundation');
}

function isManagedSubclassUpgradeCardRecord(record: CharacterOwnedCardRecord): boolean {
  return record.sourceKind === 'advancement'
    && typeof record.sourceId === 'string'
    && /^tier-\d+:subclass-upgrade$/.test(record.sourceId)
    && typeof record.requestId === 'string'
    && record.requestId.startsWith(`request:${record.sourceId}:`);
}

function isSubclassUpgradeRequest(request: DerivedDataRequest): boolean {
  return request.sourceKind === 'advancement'
    && request.requestKind === SUBCLASS_UPGRADE_OPTION_ID
    && request.targetDomain === 'subclass'
    && (request.status === 'pending' || request.status === 'resolved')
    && typeof request.tier === 'number'
    && request.sourceId === `tier-${request.tier}:${SUBCLASS_UPGRADE_OPTION_ID}`
    && request.optionId === SUBCLASS_UPGRADE_OPTION_ID
    && typeof request.boxId === 'string'
    && request.id === `request:${request.boxId}`;
}

function cloneDomainCardContentBlocks(blocks: DomainCardContentBlock[]): DomainCardContentBlock[] {
  return blocks.map((block) => {
    if (block.kind === 'options') {
      return {
        ...block,
        items: block.items.map((item) => ({ ...item })),
      };
    }

    return { ...block };
  });
}

function cloneDomainCardCatalogEntry(entry: DomainCardCatalogEntry): DomainCardCatalogEntry {
  return {
    ...entry,
    ...(entry.effectHandling ? { effectHandling: { ...entry.effectHandling } } : {}),
    ...(entry.contentBlocks ? { contentBlocks: cloneDomainCardContentBlocks(entry.contentBlocks) } : {}),
    ...(entry.loadoutRules ? { loadoutRules: { ...entry.loadoutRules } } : {}),
  };
}

export class DomainCardsManager extends CharacterSliceManager<CharacterCardsState> implements IDomainCardsManager {
  readonly #enhancementManager: IEnhancementManager;
  readonly #resolveActivePackData: () => Record<string, unknown> | null;
  #isReconciling = false;
  #catalogCache: DomainCardsCatalogCache | null = null;

  constructor({
    eventBus,
    characterManager,
    enhancementManager,
    resolveActivePackData,
  }: DomainCardsManagerOptions) {
    super(
      characterManager,
      (manager, state) => manager.replaceCardState(state),
      (state) => state.document.build.cards,
      { eventBus },
    );
    this.#enhancementManager = enhancementManager;
    this.#resolveActivePackData = resolveActivePackData ?? (() => null);
    this.#reconcileCardOwnership();
    this.#invalidateCatalogCache();
  }

  getCardState(): CharacterCardsState {
    return this.characterManager.getCardState();
  }

  override get missingRequirementIds(): readonly BuildCompletionRequirementId[] {
    const missing: BuildCompletionRequirementId[] = [];
    if (this.#getStartingSelectionsRemaining() > 0) {
      missing.push('domains-cards.starting-selections');
    }
    if (this.#getPendingDomainCardRequests().length > 0) {
      missing.push('domains-cards.pending-grants');
    }
    return missing;
  }

  getOwnershipReadModel(): DomainCardsOwnershipReadModel {
    const state = this.getCardState();
    const subclassCardIds = this.#getOwnedSubclassCardIds(state);

    return {
      ownedDomainCardIds: state.owned.filter((cardId) => !subclassCardIds.has(cardId)),
      ownedSubclassCardIds: state.owned.filter((cardId) => subclassCardIds.has(cardId)),
    };
  }

  getActiveDomainActionSources(): readonly DomainCardActionSource[] {
    const pack = this.#resolveActivePackData();
    if (!Array.isArray(pack?.cards)) return Object.freeze([]);
    const state = this.characterManager.getCardState();
    const owned = new Set(state.owned);
    const activeIds = [...new Set(state.loadout)].filter((id) => owned.has(id));
    const cards = pack.cards.filter(isRecord);
    const sources = activeIds.flatMap((id) => this.#domainActionsForId(id, cards));
    return this.#freezeDomainActions(sources);
  }

  #domainActionsForId(id: string, cards: Record<string, unknown>[]): DomainCardActionSource[] {
    const matches = cards.filter((card) => card.id === id);
    if (matches.length !== 1 || matches[0].cardType !== 'domain') return [];
    return readFeatureActions(matches[0].runtimeActions).map((action) => ({
      sourceKind: 'domain-card', sourceId: id, action,
    }));
  }

  #freezeDomainActions<T>(value: T): T {
    if (value !== null && typeof value === 'object') {
      Object.values(value).forEach((child) => this.#freezeDomainActions(child));
      Object.freeze(value);
    }
    return value;
  }

  getActiveSubclassCardDetails(): ActiveSubclassCardDetailReadModel[] {
    const activePackData = this.#resolveActivePackData();
    if (!activePackData) {
      return [];
    }

    const classState = this.characterManager.getClassState();
    const primaryCards = this.#readActiveSubclassCardDetails(
      activePackData,
      'primary',
      classState.primary.classId,
      classState.primary.subclassId,
    );
    const multiclassCards = this.#isSecondaryClassSlotComplete(classState.secondary)
      ? this.#readActiveSubclassCardDetails(
        activePackData,
        'multiclass',
        classState.secondary.classId,
        classState.secondary.subclassId,
      )
      : [];

    return [...primaryCards, ...multiclassCards];
  }

  getAccessibleDomains(): DomainCardsAccessibleDomain[] {
    return this.#getCatalogSnapshot().accessibleDomains.map((entry) => ({ ...entry }));
  }

  getAvailableCardCatalog(): DomainCardCatalogEntry[] {
    return this.#getCatalogSnapshot().available.map(cloneDomainCardCatalogEntry);
  }

  getLoadoutCards(): DomainCardCatalogEntry[] {
    return this.getCardState().loadout
      .map((cardId) => this.#materializeOwnedCard(cardId, 'loadout'))
      .sort(compareCards);
  }

  getVaultCards(): DomainCardCatalogEntry[] {
    return this.getCardState().vault
      .map((cardId) => this.#materializeOwnedCard(cardId, 'vault'))
      .sort(compareCards);
  }

  getSelectedCardDetails(cardId: string | null | undefined): DomainCardCatalogEntry | null {
    const normalizedId = typeof cardId === 'string' ? normalizeOptionalId(cardId) : undefined;

    if (!normalizedId) {
      return null;
    }

    const state = this.getCardState();

    if (state.loadout.includes(normalizedId)) {
      return this.#materializeOwnedCard(normalizedId, 'loadout');
    }

    if (state.vault.includes(normalizedId)) {
      return this.#materializeOwnedCard(normalizedId, 'vault');
    }

    const card = this.#getCatalogSnapshot().byId.get(normalizedId);
    return card ? cloneDomainCardCatalogEntry(card) : null;
  }

  getLoadoutState(): DomainCardsLoadoutState {
    const state = this.getCardState();
    const countedCardIds: string[] = [];
    const exemptCardIds: string[] = [];

    for (const cardId of state.loadout) {
      const card = this.#materializeOwnedCard(cardId, 'loadout');
      if (card.loadoutRules?.countsAgainstLimit === false) {
        exemptCardIds.push(cardId);
      } else {
        countedCardIds.push(cardId);
      }
    }

    return {
      limit: DEFAULT_LOADOUT_LIMIT,
      occupiedCount: countedCardIds.length,
      countedCardIds,
      exemptCardIds,
    };
  }

  getDefaultEffectHandling(): DomainCardEffectHandling {
    return { ...DEFAULT_CARD_EFFECT_HANDLING };
  }

  getStartingCardSelectionLimit(): number {
    return this.#getEffectiveStartingCardSelectionLimit();
  }

  getStartingCardSelections(): string[] {
    const state = this.getCardState();
    return resolveStartingCardSelections(
      state,
      this.#getEffectiveStartingCardSelectionLimit(),
      this.#getOwnedSubclassCardIds(state),
    );
  }

  getSelectionsRemaining(): number {
    return this.#getStartingSelectionsRemaining() + this.#getPendingDomainCardRequests().length;
  }

  isStartingCardFlowActive(): boolean {
    return this.getStartingCardSelections().length < this.#getEffectiveStartingCardSelectionLimit()
      && Boolean(normalizeOptionalId(this.characterManager.getClassState().primary.classId ?? ''));
  }

  acquireCard(cardId: string): CharacterCardsState {
    const normalizedId = normalizeOptionalId(cardId);

    if (!normalizedId) {
      return this.getCardState();
    }

    const catalogSnapshot = this.#getCatalogSnapshot();
    const selectedEntry = catalogSnapshot.available.find((entry) => entry.id === normalizedId);

    if (!selectedEntry || selectedEntry.canAcquire !== true || !this.#isCardLevelEligible(selectedEntry.level)) {
      return this.getCardState();
    }

    const state = this.getCardState();

    if (state.owned.includes(normalizedId)) {
      return state;
    }

    const pendingRequest = this.#selectPendingDomainCardRequestForAcquisition();
    const shouldConsumeStartingSelection = this.#canUseStartingSelectionForCard(selectedEntry);
    const nextState = this.#createAcquiredCardState(
      state,
      normalizedId,
      pendingRequest,
      shouldConsumeStartingSelection,
    );
    const nextCardsState = this.#commitCardState(nextState);

    if (!shouldConsumeStartingSelection && pendingRequest) {
      this.#enhancementManager.addRequest({
        ...pendingRequest,
        status: 'resolved',
        resolution: { cardId: normalizedId },
      });
    }

    return nextCardsState;
  }

  #createAcquiredCardState(
    state: CharacterCardsState,
    cardId: string,
    pendingRequest: DerivedDataRequest | null,
    shouldConsumeStartingSelection: boolean,
  ): CharacterCardsState {
    const loadoutState = this.getLoadoutState();
    const hasLoadoutSpace = loadoutState.occupiedCount < loadoutState.limit;

    return this.#normalizeCardState({
      owned: [...state.owned, cardId],
      loadout: hasLoadoutSpace ? [...state.loadout, cardId] : state.loadout,
      vault: hasLoadoutSpace ? state.vault : [...state.vault, cardId],
      startingCardIds: shouldConsumeStartingSelection
        ? [
          ...resolveStartingCardSelections(
            state,
            this.#getEffectiveStartingCardSelectionLimit(),
            this.#getOwnedSubclassCardIds(state),
          ),
          cardId,
        ]
        : state.startingCardIds,
      ownedCardRecords: this.#createAcquiredCardRecords(state, cardId, pendingRequest, shouldConsumeStartingSelection),
    });
  }

  #createAcquiredCardRecords(
    state: CharacterCardsState,
    cardId: string,
    pendingRequest: DerivedDataRequest | null,
    shouldConsumeStartingSelection: boolean,
  ): CharacterOwnedCardRecord[] {
    return [
      ...(state.ownedCardRecords ?? []),
      ...this.#createAcquiredRequestCardRecord(cardId, pendingRequest, shouldConsumeStartingSelection),
    ];
  }

  #createAcquiredRequestCardRecord(
    cardId: string,
    pendingRequest: DerivedDataRequest | null,
    shouldConsumeStartingSelection: boolean,
  ): CharacterOwnedCardRecord[] {
    if (shouldConsumeStartingSelection || !pendingRequest) {
      return [];
    }

    return [{
      cardId,
      sourceKind: pendingRequest.sourceKind,
      sourceId: pendingRequest.sourceId,
      requestId: pendingRequest.id,
      ...(typeof pendingRequest.appliedAtLevel === 'number' ? { appliedAtLevel: pendingRequest.appliedAtLevel } : {}),
    }];
  }

  moveCardToLoadout(cardId: string): CharacterCardsState {
    const normalizedId = normalizeOptionalId(cardId);

    if (!normalizedId) {
      return this.getCardState();
    }

    const state = this.getCardState();

    const loadoutState = this.getLoadoutState();
    if (!state.owned.includes(normalizedId) || state.loadout.includes(normalizedId) || loadoutState.occupiedCount >= loadoutState.limit) {
      return state;
    }

    const nextState = this.#normalizeCardState({
      owned: state.owned,
      loadout: [...state.loadout, normalizedId],
      vault: state.vault.filter((entry) => entry !== normalizedId),
      startingCardIds: state.startingCardIds,
      ownedCardRecords: state.ownedCardRecords,
    });

    return this.#commitCardState(nextState);
  }

  moveCardToVault(cardId: string): CharacterCardsState {
    const normalizedId = normalizeOptionalId(cardId);

    if (!normalizedId) {
      return this.getCardState();
    }

    const state = this.getCardState();

    if (!state.owned.includes(normalizedId)) {
      return state;
    }

    const nextState = this.#normalizeCardState({
      owned: state.owned,
      loadout: state.loadout.filter((entry) => entry !== normalizedId),
      vault: [...state.vault, normalizedId],
      startingCardIds: state.startingCardIds,
      ownedCardRecords: state.ownedCardRecords,
    });

    return this.#commitCardState(nextState);
  }

  removeCardAcquisition(cardId: string): CharacterCardsState {
    const normalizedId = normalizeOptionalId(cardId);

    if (!normalizedId) {
      return this.getCardState();
    }

    const state = this.getCardState();

    if (!state.owned.includes(normalizedId)) {
      return state;
    }

    const removedRecord = (state.ownedCardRecords ?? []).find((entry) => entry.cardId === normalizedId);

    const nextState = this.#normalizeCardState({
      owned: state.owned.filter((entry) => entry !== normalizedId),
      loadout: state.loadout.filter((entry) => entry !== normalizedId),
      vault: state.vault.filter((entry) => entry !== normalizedId),
      startingCardIds: (state.startingCardIds ?? []).filter((entry) => entry !== normalizedId),
      ownedCardRecords: (state.ownedCardRecords ?? []).filter((entry) => entry.cardId !== normalizedId),
    });

    const committedState = this.#commitCardState(nextState);
    this.#restoreCardSelectionRequest(removedRecord);
    return committedState;
  }

  #restoreCardSelectionRequest(record: CharacterOwnedCardRecord | undefined): void {
    if (!record?.requestId) {
      return;
    }

    const request = this.#enhancementManager.getSnapshot().requests
      .find((entry) => entry.id === record.requestId);
    if (request) {
      this.#enhancementManager.addRequest({
        ...request,
        status: 'pending',
        resolution: null,
      });
    }
  }

  #getCatalogSnapshot(): DomainCardsCatalogSnapshot {
    const activePackData = this.#resolveActivePackData();
    if (this.#catalogCache?.activePackData === activePackData) {
      return this.#catalogCache.snapshot;
    }

    const byId = new Map<string, DomainCardCatalogEntry>();

    if (!activePackData) {
      const emptySnapshot = {
        accessibleDomains: [],
        available: [],
        byId,
      };
      this.#catalogCache = {
        activePackData,
        snapshot: emptySnapshot,
      };
      return emptySnapshot;
    }

    const domainNameById = this.#createNamedLookup(activePackData.domains);
    const classNameById = this.#createNamedLookup(activePackData.classes);
    const accessibleDomains = this.#resolveAccessibleDomains(activePackData, domainNameById, classNameById);
    const hasPendingDomainRequest = this.#hasPendingDomainCardRequests();
    const isStartingCardFlowActive = this.isStartingCardFlowActive();
    const primaryClassDomains = isStartingCardFlowActive
      ? this.#resolvePrimaryClassDomains(activePackData, domainNameById, classNameById)
      : [];
    const isAdditionalAllowanceSelection = this.#getBaseStartingSelectionsRemaining() === 0
      && this.#getStartingSelectionsRemaining() > 0;
    const availableDomains = this.#resolveAvailableDomains(
      accessibleDomains,
      primaryClassDomains,
      hasPendingDomainRequest,
      isStartingCardFlowActive,
      isAdditionalAllowanceSelection,
    );
    const accessibleDomainIds = new Set(availableDomains.map((entry) => entry.id));
    const currentLevel = this.characterManager.getAdvancementState().level;
    const state = this.getCardState();
    const context: DomainCardsCatalogBuildContext = {
      state,
      currentLevel,
      hasPendingDomainRequest,
      startingSelectionComplete: resolveStartingCardSelections(
        state,
        this.#getEffectiveStartingCardSelectionLimit(),
        this.#getOwnedSubclassCardIds(state),
      ).length >= this.#getEffectiveStartingCardSelectionLimit(),
      startingSelectionDomainIds: new Set(
        (isAdditionalAllowanceSelection ? accessibleDomains : primaryClassDomains)
          .map((entry) => entry.id),
      ),
    };
    const allCards = Array.isArray(activePackData.cards)
      ? activePackData.cards.flatMap((entry): DomainCardCatalogEntry[] => {
        if (!isRecord(entry)) {
          return [];
        }

        const card = this.#createCatalogEntry(entry, domainNameById, context);

        if (!card) {
          return [];
        }

        byId.set(card.id, card);
        return [card];
      })
      : [];

    const available = allCards
      .filter((card) => Boolean(card.domainId) && accessibleDomainIds.has(card.domainId as string))
      .sort(compareCards);

    const snapshot = {
      accessibleDomains,
      available,
      byId,
    };
    this.#catalogCache = {
      activePackData,
      snapshot,
    };
    return snapshot;
  }

  #resolveAvailableDomains(
    accessibleDomains: DomainCardsAccessibleDomain[],
    primaryClassDomains: DomainCardsAccessibleDomain[],
    hasPendingDomainRequest: boolean,
    isStartingCardFlowActive: boolean,
    isAdditionalAllowanceSelection: boolean,
  ): DomainCardsAccessibleDomain[] {
    if (hasPendingDomainRequest || isAdditionalAllowanceSelection) {
      return accessibleDomains;
    }

    return isStartingCardFlowActive ? primaryClassDomains : accessibleDomains;
  }

  #resolveAccessibleDomains(
    activePackData: Record<string, unknown>,
    domainNameById: Map<string, string>,
    classNameById: Map<string, string>,
  ): DomainCardsAccessibleDomain[] {
    const classState = this.characterManager.getClassState();
    return this.#resolveDomainsForClassIds(
      activePackData,
      uniqueStrings([
        classState.primary.classId,
        ...(this.#isSecondaryClassSlotComplete(classState.secondary)
          ? [classState.secondary.classId]
          : []),
      ].filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)),
      domainNameById,
      classNameById,
    );
  }

  #resolvePrimaryClassDomains(
    activePackData: Record<string, unknown>,
    domainNameById: Map<string, string>,
    classNameById: Map<string, string>,
  ): DomainCardsAccessibleDomain[] {
    const primaryClassId = normalizeOptionalId(this.characterManager.getClassState().primary.classId ?? '');

    return primaryClassId
      ? this.#resolveDomainsForClassIds(activePackData, [primaryClassId], domainNameById, classNameById)
      : [];
  }

  #resolveDomainsForClassIds(
    activePackData: Record<string, unknown>,
    classIds: string[],
    domainNameById: Map<string, string>,
    classNameById: Map<string, string>,
  ): DomainCardsAccessibleDomain[] {
    if (!Array.isArray(activePackData.classes) || classIds.length === 0) {
      return [];
    }

    const accessibleDomains: DomainCardsAccessibleDomain[] = [];
    const seen = new Set<string>();

    for (const classId of classIds) {
      const classRecord = activePackData.classes.find((entry) => (
        isRecord(entry) && readOptionalString(entry.id) === classId
      ));

      if (!isRecord(classRecord)) {
        continue;
      }

      for (const domainId of readStringArray(classRecord.domainIds)) {
        if (seen.has(domainId)) {
          continue;
        }

        seen.add(domainId);
        accessibleDomains.push({
          id: domainId,
          name: domainNameById.get(domainId) ?? humanizeLabel(domainId),
          classId,
          className: classNameById.get(classId) ?? humanizeLabel(classId),
        });
      }
    }

    return accessibleDomains;
  }

  #createNamedLookup(value: unknown): Map<string, string> {
    const lookup = new Map<string, string>();

    if (!Array.isArray(value)) {
      return lookup;
    }

    for (const entry of value) {
      if (!isRecord(entry)) {
        continue;
      }

      const id = readOptionalString(entry.id);
      const name = readOptionalString(entry.name);

      if (id && name) {
        lookup.set(id, name);
      }
    }

    return lookup;
  }

  #readSubclassCardIds(activePackData: Record<string, unknown>): Set<string> {
    return new Set(
      Array.isArray(activePackData.cards)
        ? activePackData.cards.flatMap((entry): string[] => {
          if (!isRecord(entry) || readOptionalString(entry.cardType) !== 'subclass') {
            return [];
          }

          const cardId = readOptionalString(entry.id);
          return cardId ? [cardId] : [];
        })
        : [],
    );
  }

  #createCatalogEntry(
    record: Record<string, unknown>,
    domainNameById: Map<string, string>,
    context: DomainCardsCatalogBuildContext,
  ): DomainCardCatalogEntry | null {
    const id = readOptionalString(record.id);
    const title = readOptionalString(record.name);
    const text = readOptionalString(record.text);

    if (!id || !title || !text) {
      return null;
    }

    const domainId = readOptionalString(record.domainId) ?? undefined;
    const level = this.#readCatalogLevel(record);
    const { state } = context;
    const acquisition = this.#readCatalogAcquisitionState(id, domainId, level, context);
    const loadoutRules = this.#readLoadoutRules(record);
    const acquisitionBlockedReason = this.#readAcquisitionBlockedReason({
      isOwned: acquisition.isOwned,
      isAboveCurrentLevel: acquisition.isAboveCurrentLevel,
      level,
      hasPendingDomainRequest: acquisition.hasPendingDomainRequest,
      hasMatchingStartingSelection: acquisition.hasMatchingStartingSelection,
      startingSelectionComplete: context.startingSelectionComplete,
    });

    return {
      id,
      title,
      ...(domainId ? { domainId } : {}),
      domainName: domainId ? domainNameById.get(domainId) ?? humanizeLabel(domainId) : 'Unknown',
      ...this.#readCatalogRulesFields(record, level),
      text,
      ...this.#readCatalogContentFields(record),
      effectHandling: this.getDefaultEffectHandling(),
      ...(loadoutRules ? { loadoutRules } : {}),
      isOwned: acquisition.isOwned,
      location: this.#readCardLocation(state, id),
      canAcquire: acquisition.canAcquire,
      ...(acquisitionBlockedReason
        ? {
          acquisitionBlockedReason,
        }
        : {}),
    };
  }

  #readCatalogAcquisitionState(
    id: string,
    domainId: string | undefined,
    level: number | undefined,
    context: DomainCardsCatalogBuildContext,
  ): {
    isOwned: boolean;
    isAboveCurrentLevel: boolean;
    hasMatchingStartingSelection: boolean;
    hasPendingDomainRequest: boolean;
    canAcquire: boolean;
  } {
    const isOwned = context.state.owned.includes(id);
    const isAboveCurrentLevel = !this.#isCardLevelEligible(level, context.currentLevel);
    const hasMatchingStartingSelection = typeof domainId === 'string' && context.startingSelectionDomainIds.has(domainId);
    const hasPendingDomainRequest = context.hasPendingDomainRequest;

    return {
      isOwned,
      isAboveCurrentLevel,
      hasMatchingStartingSelection,
      hasPendingDomainRequest,
      canAcquire: !isOwned && !isAboveCurrentLevel && (hasMatchingStartingSelection || hasPendingDomainRequest),
    };
  }

  #readCatalogLevel(record: Record<string, unknown>): number | undefined {
    return typeof record.level === 'number' && Number.isFinite(record.level) ? record.level : undefined;
  }

  #isCardLevelEligible(
    cardLevel: number | undefined,
    currentLevel = this.characterManager.getAdvancementState().level,
  ): boolean {
    return typeof cardLevel !== 'number' || cardLevel <= currentLevel;
  }

  #readCatalogRulesFields(
    record: Record<string, unknown>,
    level: number | undefined,
  ): Pick<DomainCardCatalogEntry, 'cardKind'> & Partial<Pick<DomainCardCatalogEntry, 'level' | 'recallCost'>> {
    return {
      ...(typeof level === 'number' ? { level } : {}),
      cardKind: readOptionalString(record.cardKind)
        ?? readOptionalString(record.cardType)
        ?? 'card',
      ...(typeof record.recallCost === 'number' && Number.isFinite(record.recallCost)
        ? { recallCost: record.recallCost }
        : {}),
    };
  }

  #readCatalogContentFields(
    record: Record<string, unknown>,
  ): Partial<Pick<DomainCardCatalogEntry, 'contentBlocks'>> {
    const contentBlocks = readDomainCardContentBlocks(record.contentBlocks);
    return contentBlocks ? { contentBlocks } : {};
  }

  #readAcquisitionBlockedReason(input: {
    isOwned: boolean;
    isAboveCurrentLevel: boolean;
    level: number | undefined;
    hasPendingDomainRequest: boolean;
    hasMatchingStartingSelection: boolean;
    startingSelectionComplete: boolean;
  }): string | undefined {
    if (input.isOwned) {
      return 'Already owned.';
    }

    if (input.isAboveCurrentLevel) {
      return `Requires level ${input.level}.`;
    }

    return this.#readSelectionBlockedReason(input);
  }

  #readSelectionBlockedReason(input: {
    hasPendingDomainRequest: boolean;
    hasMatchingStartingSelection: boolean;
    startingSelectionComplete: boolean;
  }): string | undefined {
    if (!input.hasPendingDomainRequest && input.startingSelectionComplete) {
      return `Starting card selection is complete (${STARTING_CARD_SELECTION_LIMIT}/${STARTING_CARD_SELECTION_LIMIT}).`;
    }

    return !input.hasMatchingStartingSelection && !input.hasPendingDomainRequest
      ? 'No card selections remain right now.'
      : undefined;
  }

  #readCardLocation(state: CharacterCardsState, id: string): DomainCardCatalogEntry['location'] {
    if (state.loadout.includes(id)) {
      return 'loadout';
    }

    return state.vault.includes(id) ? 'vault' : null;
  }

  #materializeOwnedCard(
    cardId: string,
    location: 'loadout' | 'vault',
  ): DomainCardCatalogEntry {
    const state = this.getCardState();
    const snapshot = this.#getCatalogSnapshot();
    const card = snapshot.byId.get(cardId);

    if (card) {
      return {
        ...cloneDomainCardCatalogEntry(card),
        isOwned: true,
        location,
      };
    }

    return {
      id: cardId,
      title: humanizeLabel(cardId),
      domainName: 'Unknown',
      cardKind: 'unknown',
      text: 'This card id exists in the character file but is missing from the active pack.',
      effectHandling: this.getDefaultEffectHandling(),
      isOwned: state.owned.includes(cardId),
      location,
      canAcquire: false,
      acquisitionBlockedReason: 'Already owned.',
    };
  }

  #normalizeCardState(state: CharacterCardsState): CharacterCardsState {
    const normalizedOwnedCardRecords = uniqueStrings((state.ownedCardRecords ?? []).map((entry) => entry.cardId))
      .map((cardId) => (state.ownedCardRecords ?? []).find((entry) => entry.cardId === cardId) ?? null)
      .filter((entry): entry is CharacterOwnedCardRecord => entry !== null);
    const invalidLinkedCardIds = new Set(
      normalizedOwnedCardRecords
        .filter((entry) => !this.#isOwnedCardRecordStillValid(entry))
        .map((entry) => entry.cardId),
    );
    const ownedSubclassCardIds = this.#getOwnedSubclassCardIds(state);
    const requestedOwned = uniqueStrings(state.owned).filter((cardId) => !invalidLinkedCardIds.has(cardId));
    const requestedLoadout = uniqueStrings(state.loadout)
      .filter((cardId) => !invalidLinkedCardIds.has(cardId) && !ownedSubclassCardIds.has(cardId));
    const requestedVault = uniqueStrings(state.vault)
      .filter((cardId) => !invalidLinkedCardIds.has(cardId) && !ownedSubclassCardIds.has(cardId));
    const loadout: string[] = [];
    let countedLoadout = 0;
    for (const cardId of requestedLoadout) {
      const card = this.#materializeOwnedCard(cardId, 'loadout');
      const countsAgainstLimit = card.loadoutRules?.countsAgainstLimit !== false;
      if (countsAgainstLimit && countedLoadout >= DEFAULT_LOADOUT_LIMIT) {
        continue;
      }
      loadout.push(cardId);
      if (countsAgainstLimit) {
        countedLoadout += 1;
      }
    }
    const loadoutIds = new Set(loadout);
    const explicitVault = requestedVault.filter((cardId) => !loadoutIds.has(cardId));
    const owned = uniqueStrings([
      ...requestedOwned,
      ...loadout,
      ...explicitVault,
    ]);
    const assignedIds = new Set([
      ...loadout,
      ...explicitVault,
    ]);
    const vault = [
      ...explicitVault,
      ...owned.filter((cardId) => !assignedIds.has(cardId) && !ownedSubclassCardIds.has(cardId)),
    ];
    const startingCardIds = uniqueStrings(state.startingCardIds ?? [])
      .filter((cardId) => owned.includes(cardId) && !ownedSubclassCardIds.has(cardId))
      .slice(0, this.#getEffectiveStartingCardSelectionLimit());
    const ownedCardRecords = normalizedOwnedCardRecords
      .filter((entry) => !invalidLinkedCardIds.has(entry.cardId) && owned.includes(entry.cardId));

    return {
      owned,
      loadout,
      vault,
      ...(startingCardIds.length > 0 ? { startingCardIds } : {}),
      ...(ownedCardRecords.length > 0 ? { ownedCardRecords } : {}),
    };
  }

  #readLoadoutRules(record: Record<string, unknown>): DomainCardLoadoutRules | undefined {
    const rawRules = record.loadoutRules;
    if (!isRecord(rawRules)) {
      return undefined;
    }

    const countsAgainstLimit = this.#readOptionalBoolean(rawRules.countsAgainstLimit);
    const moveToVaultOnUse = this.#readOptionalBoolean(rawRules.moveToVaultOnUse);
    const caresAboutLoadoutComposition = this.#readOptionalBoolean(rawRules.caresAboutLoadoutComposition);

    if (typeof countsAgainstLimit !== 'boolean'
      && typeof moveToVaultOnUse !== 'boolean'
      && typeof caresAboutLoadoutComposition !== 'boolean') {
      return undefined;
    }

    return {
      ...(typeof countsAgainstLimit === 'boolean' ? { countsAgainstLimit } : {}),
      ...(typeof moveToVaultOnUse === 'boolean' ? { moveToVaultOnUse } : {}),
      ...(typeof caresAboutLoadoutComposition === 'boolean' ? { caresAboutLoadoutComposition } : {}),
    };
  }

  #readOptionalBoolean(value: unknown): boolean | undefined {
    return typeof value === 'boolean' ? value : undefined;
  }

  protected onCharacterChanged(): void {
    this.#invalidateCatalogCache();
    this.#reconcileCardOwnership();
  }

  protected onDerivedDataRequestsChanged(): void {
    this.#invalidateCatalogCache();
    this.#reconcileCardOwnership();
  }

  protected onPackChanged(): void {
    this.#invalidateCatalogCache();
    this.#reconcileCardOwnership();
  }

  protected onDerivedDataContributionsChanged(): void {
    this.#invalidateCatalogCache();
    this.#reconcileCardOwnership();
  }

  protected onLevelingSelectionChanged(): void {
    this.#invalidateCatalogCache();
    this.#reconcileCardOwnership();
  }

  #invalidateCatalogCache(): void {
    this.#catalogCache = null;
  }

  #getStartingSelectionsRemaining(): number {
    return Math.max(0, this.#getEffectiveStartingCardSelectionLimit() - this.getStartingCardSelections().length);
  }

  #getBaseStartingSelectionsRemaining(): number {
    return Math.max(0, STARTING_CARD_SELECTION_LIMIT - this.getStartingCardSelections().length);
  }

  #getEffectiveStartingCardSelectionLimit(): number {
    const allowance = this.#readDomainCardSelectionAllowance();
    return Math.max(STARTING_CARD_SELECTION_LIMIT, STARTING_CARD_SELECTION_LIMIT + allowance);
  }

  #readDomainCardSelectionAllowance(): number {
    const activePackData = this.#resolveActivePackData();
    if (!activePackData || !Array.isArray(activePackData.cards)) {
      return 0;
    }

    const state = this.getCardState();
    const activeCardIds = new Set([
      ...this.#getOwnedSubclassCardIds(state),
      ...state.loadout,
    ]);

    return activePackData.cards.reduce((total, card) => {
      if (!isRecord(card) || !activeCardIds.has(readOptionalString(card.id) ?? '')) {
        return total;
      }

      return total + this.#readCardAllowanceCount(card.enhancements);
    }, 0);
  }

  #readCardAllowanceCount(enhancements: unknown): number {
    return this.#enhancementManager.inspectEnhancementTemplateRecords(enhancements)
      .allowances.reduce((total, entry) => (
        entry.effect.capability === DOMAIN_CARD_SELECTION_CAPABILITY
          ? total + entry.effect.count
          : total
      ), 0);
  }

  #getPendingDomainCardRequests(): DerivedDataRequest[] {
    return this.#enhancementManager.getPendingRequests()
      .filter((request) => (
        request.requestKind === 'domain-card'
        && (request.targetDomain === 'cards' || request.targetDomain === 'domain-card')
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

  #hasPendingDomainCardRequests(): boolean {
    return this.#getPendingDomainCardRequests().length > 0;
  }

  #selectPendingDomainCardRequestForAcquisition(): DerivedDataRequest | null {
    return this.#getPendingDomainCardRequests()[0] ?? null;
  }

  #canUseStartingSelectionForCard(card: Pick<DomainCardCatalogEntry, 'domainId'>): boolean {
    if (!this.isStartingCardFlowActive()) {
      return false;
    }

    const domainId = typeof card.domainId === 'string' ? card.domainId : null;
    if (!domainId) {
      return false;
    }

    const activePackData = this.#resolveActivePackData();
    if (!activePackData) {
      return false;
    }

    const eligibleDomainIds = new Set(
      (this.#getBaseStartingSelectionsRemaining() > 0
        ? this.#resolvePrimaryClassDomains(
          activePackData,
          this.#createNamedLookup(activePackData.domains),
          this.#createNamedLookup(activePackData.classes),
        )
        : this.#resolveAccessibleDomains(
          activePackData,
          this.#createNamedLookup(activePackData.domains),
          this.#createNamedLookup(activePackData.classes),
        )
      ).map((entry) => entry.id),
    );

    return eligibleDomainIds.has(domainId);
  }

  #isOwnedCardRecordStillValid(record: CharacterOwnedCardRecord): boolean {
    if (record.sourceKind === 'leveling') {
      return typeof record.appliedAtLevel !== 'number'
        || record.appliedAtLevel <= this.characterManager.getAdvancementState().level;
    }

    if (record.sourceKind === 'advancement' && typeof record.requestId === 'string') {
      const activeBoxIds = new Set(
        Object.values(this.characterManager.getAdvancementState().tierStates)
          .flatMap((tierState) => Object.values(tierState.optionStates))
          .flatMap((optionState) => optionState.selectedBoxIds),
      );
      const boxId = record.requestId.startsWith('request:') ? record.requestId.slice('request:'.length) : record.requestId;
      return activeBoxIds.has(boxId);
    }

    return true;
  }

  #getOwnedSubclassCardIds(state: CharacterCardsState): Set<string> {
    const activePackData = this.#resolveActivePackData();
    const subclassCardIds = activePackData
      ? this.#readSubclassCardIds(activePackData)
      : new Set<string>();

    for (const record of state.ownedCardRecords ?? []) {
      if (isFoundationCardRecord(record)) {
        subclassCardIds.add(record.cardId);
      }
    }

    return new Set(state.owned.filter((cardId) => subclassCardIds.has(cardId)));
  }

  #reconcileCardOwnership(): CharacterCardsState {
    const currentState = this.characterManager.getCardState();

    if (this.#isReconciling) {
      return currentState;
    }

    this.#isReconciling = true;
    try {
      const foundationState = this.#reconcileFoundationCards(currentState);
      const nextState = this.#normalizeCardState(this.#reconcileSubclassUpgradeCards(foundationState));
      const desiredContributions = this.#materializeSubclassCardContributions(nextState);

      if (!this.structuralEqual(nextState, currentState)) {
        this.#commitCardState(nextState);
      }
      try {
        this.#reconcileSubclassCardContributions(desiredContributions);
        this.#reconcileSubclassUpgradeRequestStatuses();
      } catch (error) {
        if (!this.structuralEqual(nextState, currentState)) this.#commitCardState(currentState);
        throw error;
      }
      return this.characterManager.getCardState();
    } finally {
      this.#isReconciling = false;
    }
  }

  #materializeSubclassCardContributions(
    state: CharacterCardsState,
  ): Map<string, PersistedEnhancementContribution[]> {
    const pack = this.#resolveActivePackData();
    if (!pack || !Array.isArray(pack.cards)) return new Map();
    const ownedIds = this.#getOwnedSubclassCardIds(state);
    return new Map(pack.cards.flatMap((value) => {
      if (!isRecord(value)) return [];
      const cardId = readOptionalString(value.id);
      if (!cardId || !ownedIds.has(cardId) || !Array.isArray(value.enhancements)) return [];
      const contributions = this.#enhancementManager.createContributionsFromEnhancementRecords(
        value.enhancements,
        {
          sourceKind: 'subclass-card',
          sourceId: cardId,
          profileId: 'primary',
          featureId: cardId,
        },
      );
      if (contributions.some((entry) => 'kind' in entry)) {
        throw new Error('Subclass-card enhancements must produce scalar contributions.');
      }
      return [[cardId, contributions as PersistedEnhancementContribution[]]];
    }));
  }

  #reconcileSubclassCardContributions(
    desired: Map<string, PersistedEnhancementContribution[]>,
  ): void {
    const current = this.#enhancementManager.getSnapshot().contributions;
    const currentIds = current.flatMap((entry) => (
      entry.sourceKind === 'subclass-card' ? [entry.sourceId] : []
    ));
    const sourceIds = uniqueStrings([...currentIds, ...desired.keys()]);
    const previous = new Map(sourceIds.map((sourceId) => [
      sourceId,
      current.filter((entry): entry is PersistedEnhancementContribution => (
        entry.sourceKind === 'subclass-card' && entry.sourceId === sourceId && !('kind' in entry)
      )),
    ]));
    const applied: string[] = [];
    try {
      for (const sourceId of sourceIds) {
        this.#enhancementManager.reconcileSourceContributions({
          sourceKind: 'subclass-card',
          sourceId,
          contributions: desired.get(sourceId) ?? [],
        });
        applied.push(sourceId);
      }
    } catch (error) {
      for (const sourceId of applied.reverse()) {
        this.#enhancementManager.reconcileSourceContributions({
          sourceKind: 'subclass-card',
          sourceId,
          contributions: previous.get(sourceId) ?? [],
        });
      }
      throw error;
    }
  }

  #reconcileFoundationCards(state: CharacterCardsState): CharacterCardsState {
    if (!this.#resolveActivePackData()) {
      return state;
    }

    const currentFoundationRecords = (state.ownedCardRecords ?? []).filter(isFoundationCardRecord);
    const desiredFoundationRecords = this.#getDesiredFoundationCardRecords();
    const managedOwnedCardIds = new Set(currentFoundationRecords.map((record) => record.cardId));
    const managedPlacementCardIds = new Set([
      ...managedOwnedCardIds,
      ...desiredFoundationRecords.map((record) => record.cardId),
    ]);
    const retainedOwnedCardRecords = (state.ownedCardRecords ?? [])
      .filter((record) => !isFoundationCardRecord(record));

    return {
      owned: uniqueStrings([
        ...state.owned.filter((cardId) => !managedOwnedCardIds.has(cardId)),
        ...desiredFoundationRecords.map((record) => record.cardId),
      ]),
      loadout: state.loadout.filter((cardId) => !managedPlacementCardIds.has(cardId)),
      vault: state.vault.filter((cardId) => !managedPlacementCardIds.has(cardId)),
      startingCardIds: (state.startingCardIds ?? [])
        .filter((cardId) => !managedPlacementCardIds.has(cardId)),
      ownedCardRecords: [
        ...retainedOwnedCardRecords,
        ...desiredFoundationRecords,
      ],
    };
  }

  #reconcileSubclassUpgradeCards(state: CharacterCardsState): CharacterCardsState {
    const currentUpgradeRecords = (state.ownedCardRecords ?? [])
      .filter(isManagedSubclassUpgradeCardRecord);
    const desiredUpgradeRecords = this.#getDesiredSubclassUpgradeCardRecords();
    const managedOwnedCardIds = new Set(currentUpgradeRecords.map((record) => record.cardId));
    const managedPlacementCardIds = new Set([
      ...managedOwnedCardIds,
      ...desiredUpgradeRecords.map((record) => record.cardId),
    ]);

    return {
      owned: uniqueStrings([
        ...state.owned.filter((cardId) => !managedOwnedCardIds.has(cardId)),
        ...desiredUpgradeRecords.map((record) => record.cardId),
      ]),
      loadout: state.loadout.filter((cardId) => !managedPlacementCardIds.has(cardId)),
      vault: state.vault.filter((cardId) => !managedPlacementCardIds.has(cardId)),
      startingCardIds: (state.startingCardIds ?? [])
        .filter((cardId) => !managedPlacementCardIds.has(cardId)),
      ownedCardRecords: [
        ...(state.ownedCardRecords ?? []).filter((record) => !isManagedSubclassUpgradeCardRecord(record)),
        ...desiredUpgradeRecords,
      ],
    };
  }

  #getDesiredSubclassUpgradeCardRecords(): CharacterOwnedCardRecord[] {
    const upgradeCardIds = this.#readPrimarySubclassUpgradeCardIds();

    return this.#getActiveSubclassUpgradeRequests()
      .slice(0, upgradeCardIds.length)
      .map((request, index) => ({
        cardId: upgradeCardIds[index] as string,
        sourceKind: request.sourceKind,
        sourceId: request.sourceId,
        requestId: request.id,
        ...(typeof request.appliedAtLevel === 'number'
          ? { appliedAtLevel: request.appliedAtLevel }
          : {}),
      }));
  }

  #getActiveSubclassUpgradeRequests(): DerivedDataRequest[] {
    return this.#enhancementManager.getSnapshot().requests
      .filter(isSubclassUpgradeRequest)
      .filter((request) => this.#isSubclassUpgradeSelectionActive(request))
      .sort((left, right) => {
        const tierDifference = (left.tier as number) - (right.tier as number);
        return tierDifference !== 0 ? tierDifference : left.id.localeCompare(right.id);
      });
  }

  #isSubclassUpgradeSelectionActive(request: DerivedDataRequest): boolean {
    return typeof request.boxId === 'string'
      && Object.values(this.characterManager.getAdvancementState().tierStates)
        .some((tierState) => Object.values(tierState.optionStates)
          .some((optionState) => optionState.selectedBoxIds.includes(request.boxId as string)));
  }

  #readPrimarySubclassUpgradeCardIds(): string[] {
    const activePackData = this.#resolveActivePackData();
    const primary = this.characterManager.getClassState().primary;
    const classId = readOptionalString(primary.classId);
    const subclassId = readOptionalString(primary.subclassId);
    if (!activePackData || !classId || !subclassId || !Array.isArray(activePackData.subclasses)) {
      return [];
    }

    const subclass = activePackData.subclasses.find((entry) => (
      isRecord(entry)
      && readOptionalString(entry.id) === subclassId
      && readOptionalString(entry.classId) === classId
    ));
    if (!isRecord(subclass) || !Array.isArray(activePackData.cards)) {
      return [];
    }

    const validCardIds = new Set(
      activePackData.cards.flatMap((entry): string[] => (
        isRecord(entry)
        && readOptionalString(entry.cardType) === 'subclass'
        && readOptionalString(entry.subclassId) === subclassId
        && readOptionalString(entry.id)
          ? [readOptionalString(entry.id) as string]
          : []
      )),
    );

    return readStringArray(subclass.upgradeCardIds)
      .filter((cardId) => validCardIds.has(cardId));
  }

  #readActiveSubclassCardDetails(
    activePackData: Record<string, unknown>,
    subclassSource: ActiveSubclassCardDetailReadModel['subclassSource'],
    classIdValue: string | undefined,
    subclassIdValue: string | undefined,
  ): ActiveSubclassCardDetailReadModel[] {
    const classId = readOptionalString(classIdValue);
    const subclassId = readOptionalString(subclassIdValue);
    if (!classId || !subclassId || !Array.isArray(activePackData.subclasses)) {
      return [];
    }

    const subclass = activePackData.subclasses.find((entry) => (
      isRecord(entry)
      && readOptionalString(entry.id) === subclassId
      && readOptionalString(entry.classId) === classId
    ));
    if (!isRecord(subclass)) {
      return [];
    }

    const subclassName = readOptionalString(subclass.name) ?? humanizeLabel(subclassId);
    const sourceLabel = `${subclassSource === 'primary' ? 'Primary' : 'Multiclass'} · ${subclassName}`;
    const ownedCardIds = new Set(this.getCardState().owned);
    const orderedCardIds = uniqueStrings([
      readOptionalString(subclass.foundationCardId),
      ...readStringArray(subclass.upgradeCardIds),
    ].filter((cardId): cardId is string => Boolean(cardId)));

    return orderedCardIds.flatMap((cardId): ActiveSubclassCardDetailReadModel[] => {
      if (!ownedCardIds.has(cardId)) {
        return [];
      }

      const detail = this.getSelectedCardDetails(cardId);
      return detail
        ? [{
          ...detail,
          subclassSource,
          classId,
          subclassId,
          subclassName,
          sourceLabel,
        }]
        : [];
    });
  }

  #reconcileSubclassUpgradeRequestStatuses(): void {
    const upgradeCardIds = this.#readPrimarySubclassUpgradeCardIds();
    this.#getActiveSubclassUpgradeRequests().forEach((request, index) => {
      const cardId = upgradeCardIds[index];

      if (cardId && request.status === 'pending') {
        this.#enhancementManager.addRequest({
          ...request,
          status: 'resolved',
          resolution: { cardId },
        });
      } else if (!cardId && request.status === 'resolved') {
        this.#enhancementManager.addRequest({
          ...request,
          status: 'pending',
          resolution: null,
        });
      }
    });
  }

  #getDesiredFoundationCardRecords(): CharacterOwnedCardRecord[] {
    const activePackData = this.#resolveActivePackData();
    if (!activePackData) {
      return [];
    }

    const classState = this.characterManager.getClassState();
    const primaryRecord = this.#readFoundationCardRecord(
      activePackData,
      'primary',
      classState.primary.classId,
      classState.primary.subclassId,
    );
    const secondaryRecord = this.#isSecondaryClassSlotComplete(classState.secondary)
      ? this.#readFoundationCardRecord(
        activePackData,
        'secondary',
        classState.secondary.classId,
        classState.secondary.subclassId,
      )
      : null;

    return [primaryRecord, secondaryRecord]
      .filter((record): record is CharacterOwnedCardRecord => record !== null)
      .reduce<CharacterOwnedCardRecord[]>((records, record) => (
        records.some((existing) => existing.cardId === record.cardId)
          ? records
          : [...records, record]
      ), []);
  }

  #isSecondaryClassSlotComplete(
    secondary: ReturnType<ICharacterStorageManager['getClassState']>['secondary'],
  ): boolean {
    if (secondary.enabled !== true
      || !readOptionalString(secondary.classId)
      || !readOptionalString(secondary.subclassId)
      || !readOptionalString(secondary.contributionId)) {
      return false;
    }

    const contribution = this.#enhancementManager.getContribution(secondary.contributionId as string);
    return contribution !== null
      && 'kind' in contribution
      && contribution.kind === 'multiclass-slot'
      && contribution.profileId === 'primary';
  }

  #readFoundationCardRecord(
    activePackData: Record<string, unknown>,
    slot: 'primary' | 'secondary',
    classIdValue: string | undefined,
    subclassIdValue: string | undefined,
  ): CharacterOwnedCardRecord | null {
    const classId = readOptionalString(classIdValue);
    const subclassId = readOptionalString(subclassIdValue);
    if (!classId || !subclassId || !Array.isArray(activePackData.subclasses)) {
      return null;
    }

    const subclass = activePackData.subclasses.find((entry) => (
      isRecord(entry)
      && readOptionalString(entry.id) === subclassId
      && readOptionalString(entry.classId) === classId
    ));
    if (!isRecord(subclass)) {
      return null;
    }

    const foundationCardId = readOptionalString(subclass.foundationCardId);
    if (!foundationCardId || !Array.isArray(activePackData.cards)) {
      return null;
    }

    const foundationCard = activePackData.cards.find((entry) => (
      isRecord(entry)
      && readOptionalString(entry.id) === foundationCardId
      && readOptionalString(entry.cardType) === 'subclass'
      && readOptionalString(entry.subclassId) === subclassId
    ));

    return isRecord(foundationCard)
      ? createFoundationCardRecord(slot, subclassId, foundationCardId)
      : null;
  }

  #commitCardState(nextState: CharacterCardsState): CharacterCardsState {
    const committed = this.commitSliceValue(nextState);
    this.#invalidateCatalogCache();
    return committed;
  }
}
