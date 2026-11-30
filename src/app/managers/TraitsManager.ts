import type {
  CharacterScalarKey,
  BuildCompletionRequirementId,
  CharacterTraitId,
  CharacterTraitState,
  DerivedDataRequest,
  DerivedDataState,
  EnhancementEntry,
  ICharacterStorageManager,
  IDerivedDataManager,
  IEnhancementManager,
  ILevelingManager,
  ITraitsManager,
  TraitBaseSpreadValidation,
  TraitBreakdown,
} from '../types.ts';
import type { ScalarContributionBreakdown } from '../scalars/contracts.ts';
import { CharacterScalarDefinition } from '../scalars/scalarDefinitions.generated.ts';

import { CharacterSliceManager, isRecord } from './BaseManager.ts';

interface TraitsManagerOptions {
  characterManager: ICharacterStorageManager;
  derivedDataManager: IDerivedDataManager;
  enhancementManager: IEnhancementManager;
  levelingManager: Pick<ILevelingManager, 'getCurrentTier'>;
  resolveActivePackData?: () => Record<string, unknown> | null;
  resolveSuggestedTraits?: () => Partial<CharacterTraitState> | null;
}

const TRAIT_IDS: readonly CharacterTraitId[] = Object.freeze([
  'agility',
  'strength',
  'finesse',
  'instinct',
  'presence',
  'knowledge',
]);

const TRAIT_KEYS = Object.freeze({
  agility: CharacterScalarDefinition.TRAIT_AGILITY.key,
  strength: CharacterScalarDefinition.TRAIT_STRENGTH.key,
  finesse: CharacterScalarDefinition.TRAIT_FINESSE.key,
  instinct: CharacterScalarDefinition.TRAIT_INSTINCT.key,
  presence: CharacterScalarDefinition.TRAIT_PRESENCE.key,
  knowledge: CharacterScalarDefinition.TRAIT_KNOWLEDGE.key,
}) satisfies Readonly<Record<CharacterTraitId, CharacterScalarKey>>;

const LEGAL_BASE_TRAIT_SPREAD = [-1, 0, 0, 1, 1, 2] as const;
const PRIMARY_PROFILE_ID = 'primary';

function isPendingTraitBonusRequest(request: DerivedDataRequest): boolean {
  return request.requestKind === 'trait-bonus'
    && request.targetDomain === 'trait'
    && request.status === 'pending';
}

function normalizeTraitValue(value: number): number {
  return Number.isFinite(value) ? Math.trunc(value) : 0;
}

function isLevelingSource(entry: Pick<EnhancementEntry, 'sourceKind' | 'sourceId'>): boolean {
  return entry.sourceKind === 'leveling' || entry.sourceId.startsWith('request:');
}

function isResolvedTraitBonusContribution(
  entry: Pick<ScalarContributionBreakdown, 'sourceKind' | 'sourceId'>,
): boolean {
  return entry.sourceKind === 'advancement' && entry.sourceId.startsWith('request:');
}

function getSignedContributionValue(entry: ScalarContributionBreakdown): number {
  return entry.operation === 'subtract' ? -entry.amount.value : entry.amount.value;
}

function getSortedTraitValues(traits: CharacterTraitState): number[] {
  return TRAIT_IDS
    .map((traitId) => traits[traitId])
    .sort((left, right) => left - right);
}

function selectBaseTraits(characterManager: ICharacterStorageManager): CharacterTraitState {
  return Object.fromEntries(TRAIT_IDS.map((traitId) => [
    traitId,
    characterManager.getBaseScalarValue(TRAIT_KEYS[traitId], PRIMARY_PROFILE_ID),
  ])) as unknown as CharacterTraitState;
}

function replaceBaseTraits(
  characterManager: ICharacterStorageManager,
  traits: CharacterTraitState,
) {
  return characterManager.setBaseScalarValues(
    PRIMARY_PROFILE_ID,
    TRAIT_IDS.map((traitId) => ({ key: TRAIT_KEYS[traitId], value: traits[traitId] })),
  );
}

function readSuggestedTraitsFromActivePack(
  activePackData: Record<string, unknown> | null,
  classId: string | undefined,
): Partial<CharacterTraitState> | null {
  if (!activePackData || !Array.isArray(activePackData.classes) || !classId) {
    return null;
  }
  const classRecord = activePackData.classes.find((entry) => isRecord(entry) && entry.id === classId);
  if (!isRecord(classRecord)) {
    return null;
  }
  const suggestedTraits = classRecord.suggestedTraits;
  if (!isRecord(suggestedTraits)) {
    return null;
  }
  const entries = TRAIT_IDS.flatMap((traitId) => {
    const value = suggestedTraits[traitId];
    return typeof value === 'number' && Number.isFinite(value)
      ? [[traitId, value] as const]
      : [];
  });
  return Object.fromEntries(entries);
}

/**
 * Owns base trait assignment, spread validation, class suggestions, and
 * trait-bonus request choices while delegating canonical storage and
 * derivation to their owning manager interfaces.
 */
export class TraitsManager extends CharacterSliceManager<CharacterTraitState> implements ITraitsManager {
  readonly #derivedDataManager: IDerivedDataManager;
  readonly #enhancementManager: IEnhancementManager;
  readonly #levelingManager: Pick<ILevelingManager, 'getCurrentTier'>;
  readonly #resolveSuggestedTraits: () => Partial<CharacterTraitState> | null;
  readonly #pendingSelections = new Map<string, CharacterTraitId[]>();

  constructor({
    characterManager,
    derivedDataManager,
    enhancementManager,
    levelingManager,
    resolveActivePackData,
    resolveSuggestedTraits,
  }: TraitsManagerOptions) {
    super(
      characterManager,
      replaceBaseTraits,
      () => selectBaseTraits(characterManager),
    );
    this.#derivedDataManager = derivedDataManager;
    this.#enhancementManager = enhancementManager;
    this.#levelingManager = levelingManager;
    this.#resolveSuggestedTraits = resolveSuggestedTraits ?? (() => readSuggestedTraitsFromActivePack(
      resolveActivePackData?.() ?? null,
      this.characterManager.getClassState().primary.classId,
    ));
  }

  override get missingRequirementIds(): readonly BuildCompletionRequirementId[] {
    const missing: BuildCompletionRequirementId[] = [];
    if (!this.getBaseTraitValidation().isValid) {
      missing.push('traits.starting-spread');
    }
    if (this.getPendingTraitBonusRequests().length > 0) {
      missing.push('traits.pending-grants');
    }
    return missing;
  }

  getBaseTraits(): CharacterTraitState {
    return this.getCurrentSlice();
  }

  getTraitBreakdown(traitId: CharacterTraitId): TraitBreakdown {
    const derived = this.#derivedDataManager.getScalarBreakdown(TRAIT_KEYS[traitId], PRIMARY_PROFILE_ID);
    const contributions = derived.contributions.flatMap((entry) => {
      const contribution = this.#enhancementManager.getContribution(entry.contributionId);
      return contribution && 'target' in contribution ? [contribution] : [];
    });
    const levelingContributions = contributions.filter(isLevelingSource);
    const externalContributions = contributions.filter((entry) => !isLevelingSource(entry));
    const leveling = derived.contributions
      .filter(isLevelingSource)
      .reduce((sum, entry) => sum + getSignedContributionValue(entry), 0);

    return {
      traitId,
      base: derived.baseValue,
      leveling,
      external: derived.effectiveValue - derived.baseValue - leveling,
      total: derived.effectiveValue,
      contributions,
      levelingContributions,
      externalContributions,
    };
  }

  getBaseTraitValidation(): TraitBaseSpreadValidation {
    const currentValues = getSortedTraitValues(this.getBaseTraits());
    const expectedValues = [...LEGAL_BASE_TRAIT_SPREAD];
    const isValid = currentValues.every((value, index) => value === expectedValues[index]);

    return {
      isValid,
      currentValues,
      expectedValues,
      message: isValid
        ? 'Base spread is valid.'
        : `Base spread must sort to ${expectedValues.join(', ')}. Current values sort to ${currentValues.join(', ')}. You can keep editing until the spread is corrected.`,
    };
  }

  getClassSuggestedTraits(): CharacterTraitState | null {
    const suggestedTraits = this.#resolveSuggestedTraits();
    if (!suggestedTraits) {
      return null;
    }

    const entries = TRAIT_IDS.flatMap((traitId) => {
      const value = suggestedTraits[traitId];
      return typeof value === 'number' && Number.isFinite(value)
        ? [[traitId, normalizeTraitValue(value)] as const]
        : [];
    });
    return entries.length === TRAIT_IDS.length
      ? Object.fromEntries(entries) as unknown as CharacterTraitState
      : null;
  }

  getPendingTraitBonusRequests(): DerivedDataRequest[] {
    return this.#enhancementManager.getPendingRequests().filter(isPendingTraitBonusRequest);
  }

  getActiveTraitBonusRequest(): DerivedDataRequest | null {
    return this.getPendingTraitBonusRequests()[0] ?? null;
  }

  getActiveTraitBonusSelections(): CharacterTraitId[] {
    const activeRequest = this.getActiveTraitBonusRequest();
    return activeRequest
      ? [...(this.#pendingSelections.get(activeRequest.id) ?? [])]
      : [];
  }

  isTraitBonusTraitEligible(traitId: CharacterTraitId): boolean {
    const activeRequest = this.getActiveTraitBonusRequest();
    if (!activeRequest) {
      return false;
    }
    const breakdown = this.#derivedDataManager.getScalarBreakdown(
      TRAIT_KEYS[traitId],
      activeRequest.profileId,
    );
    const resolvedCount = breakdown.contributions.filter(isResolvedTraitBonusContribution).length;
    return resolvedCount < Math.max(0, this.#levelingManager.getCurrentTier() - 1);
  }

  setBaseTrait(traitId: CharacterTraitId, value: number): CharacterTraitState {
    return this.commitSliceValueIfChanged({
      ...this.getBaseTraits(),
      [traitId]: normalizeTraitValue(value),
    });
  }

  applyClassSuggestions(): CharacterTraitState {
    const suggestedTraits = this.getClassSuggestedTraits();
    return suggestedTraits ? this.commitSliceValueIfChanged(suggestedTraits) : this.getBaseTraits();
  }

  toggleTraitBonusSelection(traitId: CharacterTraitId): CharacterTraitId[] {
    const activeRequest = this.getActiveTraitBonusRequest();
    if (!activeRequest) {
      return [];
    }
    const current = this.#pendingSelections.get(activeRequest.id) ?? [];
    if (current.includes(traitId)) {
      const next = current.filter((entry) => entry !== traitId);
      this.#pendingSelections.set(activeRequest.id, next);
      return [...next];
    }
    if (current.length >= 2 || !this.isTraitBonusTraitEligible(traitId)) {
      return [...current];
    }
    const next = [...current, traitId];
    this.#pendingSelections.set(activeRequest.id, next);
    return [...next];
  }

  applyPendingTraitBonusRequest(): DerivedDataState {
    const activeRequest = this.getActiveTraitBonusRequest();
    if (!activeRequest) {
      return this.#enhancementManager.getSnapshot();
    }
    const selectedTraits = [...new Set(this.#pendingSelections.get(activeRequest.id) ?? [])];
    if (selectedTraits.length !== 2
      || selectedTraits.some((traitId) => !this.isTraitBonusTraitEligible(traitId))) {
      return this.#enhancementManager.getSnapshot();
    }

    const snapshot = this.#enhancementManager.resolveRequestWithSelections(
      activeRequest.id,
      selectedTraits.map((traitId) => ({
        selectionId: traitId,
        target: TRAIT_KEYS[traitId],
        operation: activeRequest.operation ?? 'add',
        amount: activeRequest.amount?.kind === 'fixed'
          ? activeRequest.amount
          : { kind: 'fixed' as const, value: 1 },
        duration: activeRequest.duration ?? 'permanent',
      })),
    );
    this.#pendingSelections.delete(activeRequest.id);
    return snapshot;
  }

}
