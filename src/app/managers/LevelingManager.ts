import type {
  AppEventBus,
  BuildCompletionRequirementId,
  CharacterAdvancementHistoryEntry,
  CharacterAdvancementOptionState,
  CharacterAdvancementState,
  CharacterAdvancementTierState,
  CharacterCompanionTrainingSelection,
  ProfileTrainingSummary,
  ProfileTrainingOptionModel,
  ClassFeatureSubsystemSheetModule,
  ClassPackReadModelClass,
  ClassPackReadModelSubclass,
  ClassPackAdvancementOption,
  ScalarStepBatchDefinition,
  CharacterScalarKey,
  DerivedDataRequest,
  ICharacterStorageManager,
  IEnhancementManager,
  IPackManager,
  LevelingTierDefinition,
  LevelingTierOptionDefinition,
  LevelingViewModel,
  LevelingStancePick,
  MartialStanceLearningReadModel,
  StanceCatalog,
  PersistedEnhancementContribution,
  SelectedSubsystemActionSource,
} from '../types.ts';
import { createSubsystemTrainingSourceId } from '../featureActionIdentity.ts';
import { getFoundationStanceIds, PRIMARY_STANCE_GRANT_LEVEL, readStancePicks } from '../martialStanceLearning.ts';

import { CharacterScalarDefinition } from '../scalars/scalarDefinitions.generated.ts';
import { CharacterSliceManager, isRecord, uniqueStrings } from './BaseManager.ts';

interface LevelingManagerOptions {
  eventBus: AppEventBus;
  characterManager: ICharacterStorageManager;
  enhancementManager: IEnhancementManager;
  packManager: Pick<IPackManager, 'getClassFeatureModulePackReadModel' | 'getClassPackReadModel' | 'isPackLoaded'>;
  resolveLevelingTiers?: () => LevelingTierDefinition[];
}

const INITIAL_CHARACTER_LEVEL = 1;

function clampLevel(level: number): number {
  const normalized = Number.isFinite(level) ? Math.trunc(level) : 1;
  return Math.max(1, Math.min(10, normalized));
}

function getSharedBudget(level: number): number {
  return Math.max(0, (clampLevel(level) - 1) * 2);
}

function supportsMartialStanceRuntime(catalog: StanceCatalog | undefined): boolean {
  return Boolean(catalog?.flowStateCardId || catalog?.stances.some(stance => stance.runtime));
}

function createDefaultOptionState(optionId: string): CharacterAdvancementOptionState {
  return {
    optionId,
    selectedBoxIds: [],
    selectedCount: 0,
    workflowState: 'none',
    resolution: null,
    contributionIds: [],
  };
}

function buildSourceId(tier: number, optionId: string): string {
  return `tier-${tier}:${optionId}`;
}

function createAdvancementBoxId(tier: number, optionId: string, selectionIndex: number): string {
  return `tier-${tier}:${optionId}:${selectionIndex}`;
}

function createContributionId(boxId: string): string {
  return `advancement:${boxId}`;
}

function createRequestId(boxId: string): string {
  return `request:${boxId}`;
}

function createCompanionTrainingBoxId(optionId: string, selectionIndex: number): string {
  return `companion-training:${optionId}:${selectionIndex}`;
}

function createCompanionTrainingSelectionSourceId(
  selection: CharacterCompanionTrainingSelection,
): string {
  return createSubsystemTrainingSourceId({
    profileId: selection.moduleId,
    moduleId: selection.moduleId,
    optionId: selection.optionId,
    boxId: selection.boxId,
  });
}

function normalizedText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function getSelectionCost(option: LevelingTierOptionDefinition, selectedCount: number): number {
  return selectedCount <= 0 ? 0 : (ADVANCEMENT_OPTION_RULE_REGISTRY[option.kind]?.selectionCost(selectedCount) ?? selectedCount);
}

function getVisualBoxCount(option: LevelingTierOptionDefinition): number {
  return ADVANCEMENT_OPTION_RULE_REGISTRY[option.kind]?.visualBoxCount ?? 1;
}

function getOptionBoxIds(tier: LevelingTierDefinition, option: LevelingTierOptionDefinition): string[] {
  return Array.from(
    { length: getVisualBoxCount(option) },
    (_, index) => createAdvancementBoxId(tier.tier, option.id, index + 1),
  );
}

function isCanonicalVisibleOption(
  tiers: readonly LevelingTierDefinition[],
  tier: LevelingTierDefinition,
  option: LevelingTierOptionDefinition,
): boolean {
  if (option.kind !== 'multiclass') return true;
  const canonicalTier = tiers.find((candidate) => candidate.tier === MULTICLASS_VISIBLE_TIER
    && candidate.options.some((candidateOption) => candidateOption.kind === 'multiclass'))
    ?? tiers.find((candidate) => candidate.options.some((candidateOption) => candidateOption.kind === 'multiclass'));
  const canonicalOption = canonicalTier?.options.find((candidate) => candidate.kind === 'multiclass');
  return canonicalTier?.tier === tier.tier && canonicalOption?.id === option.id;
}

function isTierUnlocked(level: number, tier: LevelingTierDefinition, unlockedOverride?: boolean): boolean {
  if (typeof unlockedOverride === 'boolean') {
    return unlockedOverride;
  }

  return level >= tier.levelRange[0];
}

function isImmediateContributionOption(kind: string): boolean {
  return ADVANCEMENT_OPTION_RULE_REGISTRY[kind]?.resolvesImmediately ?? false;
}

function getWorkflowResolutionAfterSelection(
  optionKind: string,
  currentResolution: CharacterAdvancementOptionState['resolution'],
): CharacterAdvancementOptionState['resolution'] {
  return isImmediateContributionOption(optionKind) ? currentResolution : null;
}

const MULTICLASS_VISIBLE_TIER = 3;
const MULTICLASS_CONCEPTUAL_TIERS = new Set<number>([3, 4]);
const FIXED_LEVEL_SOURCE_KIND = 'leveling';
const COMPANION_TRAINING_SOURCE_KIND = 'companion-training';
const SUBCLASS_UPGRADE_OPTION_ID = 'subclass-upgrade';
const EXPERIENCE_GRANT_LEVELS = new Set<number>([2, 5, 8]);
const PROFICIENCY_GRANT_LEVELS = new Set<number>([2, 5, 8]);

interface AdvancementOptionRule {
  visualBoxCount: number;
  resolvesImmediately: boolean;
  selectionCost(selectedCount: number): number;
  contributionTarget?: CharacterScalarKey;
  requestTargetDomain?: string;
  requestDefaults?: Partial<Pick<
    DerivedDataRequest,
    'operation' | 'amount' | 'duration' | 'chooseCount' | 'bonusAmount'
  >>;
}

const ADVANCEMENT_OPTION_RULE_REGISTRY: Record<string, AdvancementOptionRule> = {
  'scalar-step': { visualBoxCount: 1, resolvesImmediately: true, selectionCost: (count) => count },
  'domain-card': {
    visualBoxCount: 1,
    resolvesImmediately: false,
    selectionCost: (selectedCount) => selectedCount,
    requestTargetDomain: 'domain-card',
  },
  'evasion-bonus': {
    visualBoxCount: 1,
    resolvesImmediately: true,
    selectionCost: (selectedCount) => selectedCount,
    contributionTarget: CharacterScalarDefinition.COMBAT_EVASION.key,
  },
  'experience-bonus': {
    visualBoxCount: 1,
    resolvesImmediately: false,
    selectionCost: (selectedCount) => selectedCount,
    requestTargetDomain: 'experiences',
    requestDefaults: { chooseCount: 2, bonusAmount: 1 },
  },
  'hit-point-slot': {
    visualBoxCount: 3,
    resolvesImmediately: true,
    selectionCost: (selectedCount) => selectedCount,
    contributionTarget: CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key,
  },
  multiclass: {
    visualBoxCount: 1,
    resolvesImmediately: false,
    selectionCost: () => 2,
    requestTargetDomain: 'class',
  },
  'proficiency-increase': {
    visualBoxCount: 2,
    resolvesImmediately: true,
    selectionCost: (selectedCount) => selectedCount,
    contributionTarget: CharacterScalarDefinition.COMBAT_PROFICIENCY.key,
  },
  'stress-slot': {
    visualBoxCount: 3,
    resolvesImmediately: true,
    selectionCost: (selectedCount) => selectedCount,
    contributionTarget: CharacterScalarDefinition.RESOURCE_MAX_STRESS.key,
  },
  'subclass-upgrade': {
    visualBoxCount: 1,
    resolvesImmediately: false,
    selectionCost: (selectedCount) => selectedCount,
    requestTargetDomain: 'subclass',
  },
  'trait-bonus': {
    visualBoxCount: 3,
    resolvesImmediately: false,
    selectionCost: (selectedCount) => selectedCount,
    requestTargetDomain: 'trait',
    requestDefaults: {
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
      duration: 'permanent',
    },
  },
  'level-update-and-domain-card': {
    visualBoxCount: 1,
    resolvesImmediately: false,
    selectionCost: (selectedCount) => selectedCount,
    requestTargetDomain: 'domain-card',
  },
};

const FIXED_LEVEL_SOURCE_ID_REGISTRY: Record<string, (level: number) => string> = {
  'damage-threshold-bonus': (level) => `level:${level}:damage-threshold:+1`,
  'domain-card': (level) => `level:${level}:domain-card:1`,
  'new-experience': (level) => `level:${level}:tier-achievement:new-experience:1`,
  'proficiency-bonus': (level) => `level:${level}:proficiency:+1`,
};

export class LevelingManager extends CharacterSliceManager<CharacterAdvancementState> {
  readonly #eventBus: AppEventBus;
  readonly #enhancementManager: IEnhancementManager;
  readonly #packManager: Pick<IPackManager, 'getClassFeatureModulePackReadModel' | 'getClassPackReadModel' | 'isPackLoaded'>;
  readonly #resolveLevelingTiers: () => LevelingTierDefinition[];
  #isReconcilingCompanionTraining = false;
  #isReconcilingInitialThresholds = false;
  #isSynchronizingSubclassUpgradeWorkflow = false;

  constructor({
    eventBus,
    characterManager,
    enhancementManager,
    packManager,
    resolveLevelingTiers,
  }: LevelingManagerOptions) {
    super(
      characterManager,
      (manager, state) => manager.replaceAdvancementState(state),
      (state) => state.document.advancement,
      { eventBus },
    );
    this.#eventBus = eventBus;
    this.#enhancementManager = enhancementManager;
    this.#packManager = packManager;
    this.#resolveLevelingTiers = resolveLevelingTiers ?? (() => []);
    this.#reconcileInitialThresholds();
  }

  override get missingRequirementIds(): readonly BuildCompletionRequirementId[] {
    const missing: BuildCompletionRequirementId[] = [];
    const tiers = this.#resolveLevelingTiers();
    if (this.getLevelingViewModel(tiers).totalRemaining > 0) {
      missing.push('leveling.advancement-budget');
    }
    const trainingProfileId = this.#getActiveCompanionTrainingSection()?.id ?? '';
    if (trainingProfileId && this.getProfileTrainingSummary(trainingProfileId).remainingPicks > 0) {
      missing.push('leveling.companion-training');
    }
    return missing;
  }

  getSnapshot(): CharacterAdvancementState {
    return this.characterManager.getAdvancementState();
  }

  getCurrentTier(): number {
    const level = clampLevel(this.characterManager.getAdvancementState().level);
    return this.#resolveLevelingTiers().reduce((currentTier, tier) => (
      level >= tier.levelRange[0] ? Math.max(currentTier, tier.tier) : currentTier
    ), 1);
  }

  getLevelingViewModel(tiers: LevelingTierDefinition[] = this.#resolveLevelingTiers()): LevelingViewModel {
    tiers = this.#withClassAdvancement(tiers);
    const state = this.characterManager.getAdvancementState();
    const characterSnapshot = this.characterManager.getSnapshot();
    const totalBudget = getSharedBudget(state.level);
    const totalSelected = this.#getTotalSelected(state, tiers);
    const stanceTraining = this.#readStanceTraining(state, tiers);

    return {
      currentLevel: state.level,
      characterName: characterSnapshot.document.metadata.name || 'Untitled character',
      totalBudget,
      totalSelected,
      totalRemaining: Math.max(totalBudget - totalSelected, 0),
      ...(stanceTraining ? { stancePicks: stanceTraining.picks, stancePicksAvailable: stanceTraining.foundationComplete } : {}),
      tierSelections: Object.fromEntries(tiers.map((tier) => {
        const tierState = state.tierStates[String(tier.tier)];
        const unlocked = isTierUnlocked(state.level, tier, tierState?.unlocked);
        const optionSelections = Object.fromEntries(tier.options.map((option) => {
          const selectedBoxIds = this.#getSelectedOptionBoxIds(state, tier, option);

          return [option.id, {
            optionId: option.id,
            selectedBoxIds,
          }];
        }));

        return [String(tier.tier), {
          tier: tier.tier,
          unlocked,
          optionSelections,
        }];
      })),
      tiers: tiers.map((tier) => {
        const tierState = state.tierStates[String(tier.tier)];
        const unlocked = isTierUnlocked(state.level, tier, tierState?.unlocked);
        return {
          tier: tier.tier,
          levelRange: [...tier.levelRange] as [number, number],
          choiceCaption: tier.choiceCaption,
          chooseCount: tier.chooseCount,
          allowPreviousTierOptions: tier.allowPreviousTierOptions,
          unlocked,
          options: tier.options.filter((option) => isCanonicalVisibleOption(tiers, tier, option)).map((option) => {
            const selected = new Set(this.#getSelectedOptionBoxIds(state, tier, option));
            return {
              ...option,
              bundles: [{
                boxes: getOptionBoxIds(tier, option).map((boxId) => ({
                  id: boxId,
                  selected: selected.has(boxId),
                  disabled: this.isOptionBoxDisabled(tiers, tier, option, boxId),
                })),
              }],
            };
          }),
        };
      }),
      profileTraining: this.getProfileTrainingSummary(
        this.#getActiveCompanionTrainingSection()?.id ?? '',
      ),
    };
  }

  getMartialStanceLearning(): MartialStanceLearningReadModel | null | undefined {
    const training = this.#readStanceTraining(this.characterManager.getAdvancementState(), this.#resolveLevelingTiers());
    if (!training) {
      return this.#packManager.getClassPackReadModel().classes.some(owner => (
        owner.subclasses?.some(subclass => supportsMartialStanceRuntime(subclass.stanceCatalog))
      )) ? null : undefined;
    }
    const { subclass, catalog, foundationIds, picks } = training;
    const foundationFeatureId = subclass.features.find(feature => feature.kind === 'foundation')?.id;
    if (!foundationFeatureId || !supportsMartialStanceRuntime(catalog)) return undefined;
    const ids = new Set([...foundationIds, ...picks.map(pick => pick.stanceId)]);
    return {
      moduleId: catalog.moduleId,
      subclassId: subclass.id,
      foundationFeatureId,
      flowStateCardId: catalog.flowStateCardId,
      known: catalog.stances.filter(stance => ids.has(stance.id)),
    };
  }

  setStancePick(level: number, stanceId: string | null): CharacterAdvancementState {
    const state = this.characterManager.getAdvancementState();
    const training = this.#readStanceTraining(state, this.#resolveLevelingTiers());
    const pick = training?.picks.find(entry => entry.level === level);
    if (!training?.foundationComplete || !pick || pick.stanceId === stanceId) return state;
    if (stanceId !== null && !pick.options.some(stance => stance.id === stanceId)) return state;

    const nextState = this.cloneSlice(state);
    const selected = training.picks.flatMap(entry => {
      const selectedId = entry.level === level ? stanceId : entry.stanceId;
      return selectedId ? [{ moduleId: training.moduleId, level: entry.level, stanceId: selectedId }] : [];
    });
    const otherSelections = state.stanceSelections?.filter(entry => entry.moduleId !== training.moduleId) ?? [];
    nextState.stanceSelections = [...otherSelections, ...selected];
    return this.#commitAdvancementState(nextState);
  }

  #getStanceFoundation(state: CharacterAdvancementState): { subclass: ClassPackReadModelSubclass; grantLevel: number } | undefined {
    const { primary, secondary } = this.characterManager.getClassState();
    const classes = this.#packManager.getClassPackReadModel().classes;
    const findSubclass = ({ classId, subclassId }: typeof primary | typeof secondary) =>
      classes.find(entry => entry.id === classId)?.subclasses.find(entry => entry.id === subclassId);
    const primarySubclass = findSubclass(primary);
    if (primarySubclass?.stanceCatalog) return { subclass: primarySubclass, grantLevel: PRIMARY_STANCE_GRANT_LEVEL };

    if (!secondary.enabled || !secondary.contributionId) return;
    const secondarySubclass = findSubclass(secondary);
    const grant = this.#getMulticlassSelectionContext(state);
    if (secondarySubclass?.stanceCatalog && grant) {
      return { subclass: secondarySubclass, grantLevel: grant.appliedAtLevel };
    }
  }

  #readStanceTraining(
    state: CharacterAdvancementState,
    tiers: readonly LevelingTierDefinition[],
  ): {
    moduleId: string;
    picks: LevelingStancePick[];
    foundationComplete: boolean;
    catalog: StanceCatalog;
    subclass: ClassPackReadModelSubclass;
    foundationIds: string[];
  } | undefined {
    const foundation = this.#getStanceFoundation(state);
    const catalog = foundation?.subclass.stanceCatalog;
    if (!foundation || !catalog) return;

    const earnedLevels = Array.from(
      { length: Math.max(0, clampLevel(state.level) - foundation.grantLevel) },
      (_, index) => foundation.grantLevel + index + 1,
    );
    const savedFoundationIds = getFoundationStanceIds(foundation.subclass, this.characterManager.getFeatureBuildChoices());
    const learned = catalog.stances.filter(stance => stance.tier === 1 && savedFoundationIds.includes(stance.id))
      .map(stance => stance.id);
    return {
      moduleId: catalog.moduleId,
      picks: readStancePicks(catalog, tiers, earnedLevels, learned, state.stanceSelections ?? []),
      foundationComplete: learned.length === 2,
      catalog,
      subclass: foundation.subclass,
      foundationIds: learned,
    };
  }

  getProfileTrainingSummary(profileId: string): ProfileTrainingSummary {
    const state = this.characterManager.getAdvancementState();
    const section = this.#getActiveCompanionTrainingSection();
    const exactSection = section?.id === profileId ? section : null;
    const active = Boolean(exactSection);
    const options = exactSection ? this.#getCompanionTrainingOptions(exactSection) : [];
    const allowance = active ? this.#getCompanionTrainingAllowance(state.level) : 0;
    const selectedCount = this.#getSelectedCompanionTrainingBoxIds(state, options).length;
    const remainingPicks = Math.max(allowance - selectedCount, 0);

    return {
      active,
      profileId,
      sectionId: exactSection?.id ?? null,
      sectionName: exactSection?.name ?? null,
      allowance,
      selectedCount,
      remainingPicks,
      options: options.map((option) => this.#createProfileTrainingOptionModel(state, option, options, allowance)),
    };
  }

  getSelectedSubsystemRuntimeActionSources(): SelectedSubsystemActionSource[] {
    const section = this.#getActiveCompanionTrainingSection();
    if (!section) return [];
    const options = new Map(section.levelUpOptions.map((option) => [option.id, option]));
    return this.characterManager.getAdvancementState().companionTraining.selections.flatMap((selection) => {
      const option = selection.moduleId === section.id ? options.get(selection.optionId) : undefined;
      if (!option) return [];
      return option.runtimeActions.map((action) => ({
        sourceKind: 'subsystem_training' as const,
        sourceId: createCompanionTrainingSelectionSourceId(selection),
        profileId: section.id,
        moduleId: selection.moduleId,
        optionId: selection.optionId,
        boxId: selection.boxId,
        action: this.cloneData(action),
      }));
    });
  }

  setCompanionTrainingBoxSelected(
    optionId: string,
    boxId: string,
    selected: boolean,
  ): CharacterAdvancementState {
    const currentState = this.characterManager.getAdvancementState();
    const section = this.#getActiveCompanionTrainingSection();

    if (!section) {
      return currentState;
    }

    const options = this.#getCompanionTrainingOptions(section);
    const option = options.find((candidate) => candidate.id === optionId);

    if (!option) {
      return currentState;
    }

    const validBoxIds = this.#getCompanionTrainingBoxIds(option);

    if (!validBoxIds.includes(boxId)) {
      return currentState;
    }

    const nextState = this.cloneSlice(currentState);
    const selectionContext = this.#createCompanionTrainingSelectionContext(
      nextState,
      options,
      option,
      validBoxIds,
      boxId,
    );

    if (selected && !selectionContext.isSelected && selectionContext.remainingPicks <= selectionContext.currentSelectedBoxIds.length) {
      return currentState;
    }

    const selectionSet = this.#createCompanionTrainingSelectionSet(
      selectionContext.currentSelectedBoxIds,
      boxId,
      selected,
    );
    const nextSelectedBoxIds = validBoxIds.filter((candidateBoxId) => selectionSet.has(candidateBoxId));

    if (this.#sameSelection(selectionContext.currentSelectedBoxIds, nextSelectedBoxIds)) {
      return currentState;
    }

    nextState.companionTraining = {
      selections: [
        ...nextState.companionTraining.selections.filter((entry) => !(
          entry.moduleId === section.id && entry.optionId === option.id
        )),
        ...nextSelectedBoxIds.map((selectedBoxId) => ({
          moduleId: section.id,
          optionId: option.id,
          boxId: selectedBoxId,
        })),
      ],
    };

    this.#commitAdvancementState(nextState);
    this.#reconcileCompanionTrainingOption(option.id);
    return this.characterManager.getAdvancementState();
  }

  #createCompanionTrainingSelectionSet(
    currentSelectedBoxIds: string[],
    boxId: string,
    selected: boolean,
  ): Set<string> {
    const selectionSet = new Set(currentSelectedBoxIds);

    if (selected) {
      selectionSet.add(boxId);
    } else {
      selectionSet.delete(boxId);
    }

    return selectionSet;
  }

  #createCompanionTrainingSelectionContext(
    state: CharacterAdvancementState,
    options: ProfileTrainingOptionModel[],
    option: ProfileTrainingOptionModel,
    validBoxIds: string[],
    boxId: string,
  ): {
    currentSelectedBoxIds: string[];
    isSelected: boolean;
    remainingPicks: number;
  } {
    const currentSelectedBoxIds = this.#getCompanionTrainingSelectedBoxIds(state, option);
    const selectedOutsideTarget = this.#getSelectedCompanionTrainingBoxIds(state, options)
      .filter((selectedBoxId) => !currentSelectedBoxIds.includes(selectedBoxId))
      .length;

    return {
      currentSelectedBoxIds,
      isSelected: currentSelectedBoxIds.includes(boxId),
      remainingPicks: Math.max(this.#getCompanionTrainingAllowance(state.level) - selectedOutsideTarget, 0),
    };
  }

  setLevel(level: number, tiers: LevelingTierDefinition[]): CharacterAdvancementState {
    tiers = this.#withClassAdvancement(tiers);
    const currentState = this.characterManager.getAdvancementState();
    const nextLevel = clampLevel(level);
    const isLevelDecrease = nextLevel < currentState.level;

    if (currentState.level === nextLevel && this.#matchesUnlockState(currentState, tiers, nextLevel)) {
      return currentState;
    }

    const nextState = this.cloneSlice(currentState);
    nextState.level = nextLevel;

    for (const tier of tiers) {
      const tierKey = String(tier.tier);
      const existingTierState = nextState.tierStates[tierKey] ?? {
        tier: tier.tier,
        unlocked: false,
        optionStates: {},
      };

      nextState.tierStates[tierKey] = {
        ...existingTierState,
        tier: tier.tier,
        unlocked: nextLevel >= tier.levelRange[0],
      };
    }

    if (isLevelDecrease) {
      this.#pruneSelectionsAboveLevel(nextState, nextLevel);
      this.#pruneCompanionTrainingSelectionsAboveAllowance(nextState);
      if (nextState.stanceSelections) nextState.stanceSelections = nextState.stanceSelections.filter(entry => entry.level <= nextLevel);
    }

    nextState.history = this.#rebuildChoiceLedger(nextState.history, nextState, tiers);
    this.#commitAdvancementState(nextState);
    this.#reconcileAllTierOptions(tiers, nextState);
    this.#reconcileClassAdvancement(nextState);
    this.#reconcileFixedLevelProgress(nextState.level);
    this.#reconcileCompanionTrainingEffects();
    return this.characterManager.getAdvancementState();
  }

  setOptionBoxSelected(
    tiers: LevelingTierDefinition[],
    tier: LevelingTierDefinition,
    option: LevelingTierOptionDefinition,
    boxId: string,
    selected: boolean,
  ): CharacterAdvancementState {
    tiers = this.#withClassAdvancement(tiers);
    const currentState = this.characterManager.getAdvancementState();
    const nextState = this.cloneSlice(currentState);
    const interactionContext = this.#resolveOptionInteractionContext(tiers, tier, option, boxId);
    const activeTier = interactionContext.tier;
    const activeOption = interactionContext.option;
    const activeBoxId = interactionContext.boxId;
    const tierKey = String(activeTier.tier);
    const tierState = nextState.tierStates[tierKey] ?? {
      tier: activeTier.tier,
      unlocked: nextState.level >= activeTier.levelRange[0],
      optionStates: {},
    };

    if (!isTierUnlocked(nextState.level, activeTier, tierState.unlocked)) {
      return currentState;
    }

    const validBoxIds = getOptionBoxIds(activeTier, activeOption);

    if (!validBoxIds.includes(activeBoxId)) {
      return currentState;
    }

    const currentOptionState = tierState.optionStates[activeOption.id] ?? createDefaultOptionState(activeOption.id);
    const currentSelectedBoxIds = uniqueStrings(
      currentOptionState.selectedBoxIds.filter((selectedBoxId) => validBoxIds.includes(selectedBoxId)),
    );

    if (this.#isOptionBoxInteractionDisabled(currentSelectedBoxIds, nextState, tiers, activeTier, activeOption, activeBoxId)) {
      return currentState;
    }

    const nextSelectedBoxIds = this.#toggleSelectedBox(
      currentSelectedBoxIds,
      validBoxIds,
      activeOption,
      activeBoxId,
      selected,
      this.#getRemainingBudget(nextState, tiers, activeTier, activeOption),
    );

    if (this.#sameSelection(currentSelectedBoxIds, nextSelectedBoxIds)) {
      return currentState;
    }

    const contributionIds = this.#getContributionIdsForSelection(activeOption, nextSelectedBoxIds);

    tierState.optionStates = {
      ...tierState.optionStates,
      [activeOption.id]: {
        ...currentOptionState,
        optionId: activeOption.id,
        selectedBoxIds: nextSelectedBoxIds,
        selectedCount: nextSelectedBoxIds.length,
        workflowState: isImmediateContributionOption(activeOption.kind)
          ? (nextSelectedBoxIds.length > 0 ? 'applied' : 'none')
          : (nextSelectedBoxIds.length > 0 ? 'pending' : 'none'),
        resolution: getWorkflowResolutionAfterSelection(activeOption.kind, currentOptionState.resolution),
        contributionIds,
      },
    };

    nextState.tierStates[tierKey] = tierState;
    nextState.history = this.#rebuildChoiceLedger(nextState.history, nextState, tiers);

    this.#commitAdvancementState(nextState);
    this.#reconcileTierOption(activeTier, activeOption, nextState);
    this.#reconcileClassAdvancement(nextState);

    return this.characterManager.getAdvancementState();
  }

  isOptionBoxDisabled(
    tiers: LevelingTierDefinition[],
    tier: LevelingTierDefinition,
    option: LevelingTierOptionDefinition,
    boxId: string,
  ): boolean {
    tiers = this.#withClassAdvancement(tiers);
    const state = this.characterManager.getAdvancementState();
    const interactionContext = this.#resolveOptionInteractionContext(tiers, tier, option, boxId);
    const activeTier = interactionContext.tier;
    const activeOption = interactionContext.option;
    const activeBoxId = interactionContext.boxId;
    const tierState = state.tierStates[String(activeTier.tier)];

    if (!isTierUnlocked(state.level, activeTier, tierState?.unlocked)) {
      return true;
    }

    const validBoxIds = getOptionBoxIds(activeTier, activeOption);

    if (!validBoxIds.includes(activeBoxId)) {
      return true;
    }

    const optionState = tierState?.optionStates[activeOption.id] ?? createDefaultOptionState(activeOption.id);
    const selectedBoxIds = uniqueStrings(
      optionState.selectedBoxIds.filter((selectedBoxId) => validBoxIds.includes(selectedBoxId)),
    );

    return this.#isOptionBoxInteractionDisabled(selectedBoxIds, state, tiers, activeTier, activeOption, activeBoxId);
  }

  #isOptionBoxInteractionDisabled(
    currentSelectedBoxIds: string[],
    state: CharacterAdvancementState,
    tiers: LevelingTierDefinition[],
    tier: LevelingTierDefinition,
    option: LevelingTierOptionDefinition,
    boxId: string,
  ): boolean {
    const isSelected = currentSelectedBoxIds.includes(boxId);
    const remainingBudget = this.#getRemainingBudget(state, tiers, tier, option);
    const selectionCost = getSelectionCost(option, 1);

    if (!isSelected && remainingBudget < selectionCost) {
      return true;
    }

    if (!isSelected && this.#isTierMutuallyExclusiveOptionLocked(state, tier, option)) {
      return true;
    }

    if (option.kind === 'multiclass') {
      return this.#isMulticlassBoxLocked(state, tiers, boxId);
    }

    return false;
  }

  #getTotalSelected(state: CharacterAdvancementState, tiers: LevelingTierDefinition[]): number {
    return tiers.reduce((sum, tier) => {
      const tierState = state.tierStates[String(tier.tier)];

      if (!isTierUnlocked(state.level, tier, tierState?.unlocked)) {
        return sum;
      }

      return sum + Object.entries(tierState?.optionStates ?? {}).reduce((tierSum, [optionId, optionState]) => {
        const option = tier.options.find((candidate) => candidate.id === optionId);

        return tierSum + getSelectionCost(
          option ?? { id: optionId, kind: '', text: '' },
          optionState.selectedBoxIds.length,
        );
      }, 0);
    }, 0);
  }

  #getSelectedOptionBoxIds(
    state: CharacterAdvancementState,
    tier: LevelingTierDefinition,
    option: LevelingTierOptionDefinition,
  ): string[] {
    const tierState = state.tierStates[String(tier.tier)];
    const optionState = tierState?.optionStates[option.id] ?? createDefaultOptionState(option.id);
    const optionBoxIds = getOptionBoxIds(tier, option);

    return uniqueStrings(optionState.selectedBoxIds.filter((boxId) => optionBoxIds.includes(boxId)));
  }

  #getActiveCompanionTrainingSection(): ClassFeatureSubsystemSheetModule | null {
    return this.#getActiveSubsystemSheetModules().find((module) => (
      module.profile.profileKind === 'companion' && module.trainingAllowance !== null
    )) ?? null;
  }

  #getActiveSubsystemSheetModules(): ClassFeatureSubsystemSheetModule[] {
    const cardState = this.characterManager.getCardState();
    const ownedCardIds = uniqueStrings([
      ...cardState.owned,
      ...cardState.loadout,
      ...cardState.vault,
      ...(cardState.startingCardIds ?? []),
      ...(cardState.ownedCardRecords ?? []).map((record) => record.cardId),
    ]);
    return this.#packManager.getClassFeatureModulePackReadModel(
      this.characterManager.getClassState(),
      { ownedDomainCardIds: ownedCardIds, ownedSubclassCardIds: ownedCardIds },
    ).modules.filter((module): module is ClassFeatureSubsystemSheetModule => module.kind === 'subsystemSheet');
  }

  #getCompanionTrainingOptions(section: ClassFeatureSubsystemSheetModule): ProfileTrainingOptionModel[] {
    return section.levelUpOptions.map((option) => ({
      id: option.id,
      name: option.name,
      text: option.text,
      maxSelections: option.maxSelections,
      selectedCount: 0,
      boxes: [],
    }));
  }

  #createProfileTrainingOptionModel(
    state: CharacterAdvancementState,
    option: ProfileTrainingOptionModel,
    allOptions: ProfileTrainingOptionModel[],
    allowance: number,
  ): ProfileTrainingOptionModel {
    const validBoxIds = this.#getCompanionTrainingBoxIds(option);
    const selectedBoxIds = this.#getCompanionTrainingSelectedBoxIds(state, option);
    const totalSelected = this.#getSelectedCompanionTrainingBoxIds(state, [option]).length;
    const allSelected = this.#getSelectedCompanionTrainingBoxIds(state, allOptions).length;
    const remainingPicks = Math.max(allowance - allSelected, 0);

    return {
      ...option,
      selectedCount: totalSelected,
      boxes: validBoxIds.map((boxId) => {
        const selected = selectedBoxIds.includes(boxId);
        return {
          id: boxId,
          selected,
          disabled: !selected && remainingPicks <= 0,
        };
      }),
    };
  }

  #getCompanionTrainingBoxIds(option: Pick<ProfileTrainingOptionModel, 'id' | 'maxSelections'>): string[] {
    return Array.from(
      { length: option.maxSelections },
      (_, index) => createCompanionTrainingBoxId(option.id, index + 1),
    );
  }

  #getCompanionTrainingSelectedBoxIds(
    state: CharacterAdvancementState,
    option: Pick<ProfileTrainingOptionModel, 'id' | 'maxSelections'>,
  ): string[] {
    const validBoxIds = this.#getCompanionTrainingBoxIds(option);
    const moduleId = this.#getActiveCompanionTrainingSection()?.id;
    return uniqueStrings(state.companionTraining.selections.filter((entry) => (
      entry.moduleId === moduleId && entry.optionId === option.id && validBoxIds.includes(entry.boxId)
    )).map((entry) => entry.boxId));
  }

  #getSelectedCompanionTrainingBoxIds(
    state: CharacterAdvancementState,
    options: ProfileTrainingOptionModel[],
  ): string[] {
    return options.flatMap((option) => this.#getCompanionTrainingSelectedBoxIds(state, option));
  }

  #getCompanionTrainingAllowance(level: number): number {
    const allowance = this.#getActiveCompanionTrainingSection()?.trainingAllowance;
    if (!allowance) return 0;
    const baseAllowance = level < allowance.startingLevel
      ? 0
      : ((clampLevel(level) - allowance.startingLevel + 1) * allowance.picksPerLevel);
    return baseAllowance + allowance.bonuses.reduce((sum, bonus) => sum + bonus.count, 0);
  }

  protected onDerivedDataRequestsChanged(): void {
    this.#synchronizeSubclassUpgradeWorkflow();
  }

  #synchronizeSubclassUpgradeWorkflow(): void {
    if (this.#isSynchronizingSubclassUpgradeWorkflow) {
      return;
    }

    const currentState = this.characterManager.getAdvancementState();
    const nextState = this.cloneSlice(currentState);
    const requestsById = new Map(
      this.#enhancementManager.getSnapshot().requests
        .filter((request) => request.requestKind === 'subclass-upgrade')
        .map((request) => [request.id, request]),
    );

    Object.values(nextState.tierStates)
      .forEach((tierState) => this.#synchronizeSubclassUpgradeTierState(tierState, requestsById));

    if (this.structuralEqual(nextState, currentState)) {
      return;
    }

    this.#isSynchronizingSubclassUpgradeWorkflow = true;
    try {
      this.#commitAdvancementState(nextState);
    } finally {
      this.#isSynchronizingSubclassUpgradeWorkflow = false;
    }
  }

  #synchronizeSubclassUpgradeTierState(
    tierState: CharacterAdvancementTierState,
    requestsById: Map<string, DerivedDataRequest>,
  ): void {
    const optionState = tierState.optionStates[SUBCLASS_UPGRADE_OPTION_ID];
    if (!optionState || optionState.selectedBoxIds.length === 0) {
      return;
    }

    const selectedRequests = optionState.selectedBoxIds
      .map((boxId) => requestsById.get(createRequestId(boxId)))
      .filter((request) => request !== undefined);
    const isResolved = selectedRequests.length === optionState.selectedBoxIds.length
      && selectedRequests.every((request) => request.status === 'resolved');

    optionState.workflowState = isResolved ? 'resolved' : 'pending';
    optionState.resolution = isResolved
      ? this.cloneData(selectedRequests[0]?.resolution ?? {})
      : null;
  }

  protected onPackChanged(): void {
    this.#reconcileInitialThresholds();
  }

  protected onCharacterChanged(): void {
    this.#reconcileInitialThresholds();
    this.#reconcileClassAdvancement(this.getSnapshot());
    if (this.#isReconcilingCompanionTraining) {
      return;
    }

    const state = this.characterManager.getAdvancementState();
    const section = this.#getActiveCompanionTrainingSection();

    if (section) {
      const nextState = this.cloneSlice(state);
      this.#pruneCompanionTrainingSelectionsAboveAllowance(nextState);
      if (!this.structuralEqual(nextState, state)) {
        this.#isReconcilingCompanionTraining = true;
        try {
          this.#commitAdvancementState(nextState);
        } finally {
          this.#isReconcilingCompanionTraining = false;
        }
      }
      this.#reconcileCompanionTrainingEffects();
      return;
    }

    if (!section) {
      if (state.companionTraining.selections.length > 0) {
        const nextState = this.cloneSlice(state);
        nextState.companionTraining = { selections: [] };
        this.#isReconcilingCompanionTraining = true;
        try {
          this.#commitAdvancementState(nextState);
          this.#clearCompanionTrainingEffects();
        } finally {
          this.#isReconcilingCompanionTraining = false;
        }
        return;
      }

      if (this.#hasCompanionTrainingEffects()) {
        this.#isReconcilingCompanionTraining = true;
        try {
          this.#clearCompanionTrainingEffects();
        } finally {
          this.#isReconcilingCompanionTraining = false;
        }
      }
    }
  }

  #isReconcilingClassAdvancement = false;

  #getPrimaryClass(): ClassPackReadModelClass | undefined {
    const classId = this.characterManager.getClassState().primary.classId;
    return this.#packManager.getClassPackReadModel().classes.find((entry) => entry.id === classId);
  }

  #withClassAdvancement(tiers: readonly LevelingTierDefinition[]): LevelingTierDefinition[] {
    const options = this.#getPrimaryClass()?.advancementOptions ?? [];
    return tiers.map((tier) => ({ ...tier, options: [
      ...tier.options,
      ...options.filter((option) => option.tier === tier.tier && !tier.options.some((row) => row.id === option.id))
        .map((option) => ({ id: option.id, kind: 'scalar-step', text: option.text, choice: option.choice })),
    ] }));
  }

  #reconcileClassAdvancement(state: CharacterAdvancementState): void {
    if (this.#isReconcilingClassAdvancement) return;
    this.#isReconcilingClassAdvancement = true;
    try {
      const selectedClass = this.#getPrimaryClass();
      const batches = selectedClass ? this.#createClassAdvancementBatches(selectedClass, state) : [];
      const selectedIds = new Set(batches.flatMap((batch) => batch.requestIds));
      this.#removeStaleClassStepRequests(selectedIds);
      this.#enhancementManager.reconcileScalarStepRequestBatches(batches, ['leveling']);
      const inputs = batches.map((batch) => ({ ...batch, selections: batch.requestIds.map((requestId) => (
        { requestId, choiceId: batch.choices[0].id }
      )) }));
      if (inputs.length) this.#enhancementManager.resolveScalarStepRequestBatches(inputs);
    } finally {
      this.#isReconcilingClassAdvancement = false;
    }
  }

  #removeStaleClassStepRequests(selectedIds: ReadonlySet<string>): void {
    const stale = this.#enhancementManager.getSnapshot().requests.filter((request) => (
      request.sourceKind === 'leveling' && request.requestKind === 'scalar-step' && !selectedIds.has(request.id)
    ));
    for (const request of stale) this.#enhancementManager.reconcileSourceRequests({
      sourceKind: request.sourceKind, sourceId: request.sourceId, requests: [],
    });
  }

  #createClassAdvancementBatches(selectedClass: ClassPackReadModelClass, state: CharacterAdvancementState): ScalarStepBatchDefinition[] {
    const groups = new Map<string, ScalarStepBatchDefinition>();
    for (const option of selectedClass.advancementOptions ?? []) {
      if (option.choice.options.length !== 1) continue;
      const requestIds = this.#submitClassAdvancementRequests(selectedClass, option, state);
      if (!requestIds.length) continue;
      const choice = option.choice.options[0];
      const catalog = selectedClass.valueCatalogs?.find((entry) => entry.id === choice.resolution.catalogId);
      if (!catalog) throw new Error('Class advancement catalog is unavailable.');
      const sourceId = `class:${selectedClass.id}:catalog:${catalog.id}`;
      const batch = groups.get(sourceId) ?? { source: { sourceKind: 'leveling', sourceId }, profileId: 'primary',
        optionId: catalog.id, requestIds: [], choices: [{ id: choice.id, label: choice.label,
          target: choice.resolution.target, catalogId: catalog.id, direction: choice.resolution.direction, catalogValues: catalog.values }] };
      batch.requestIds.push(...requestIds);
      groups.set(sourceId, batch);
    }
    return [...groups.values()];
  }

  #submitClassAdvancementRequests(selectedClass: ClassPackReadModelClass, option: ClassPackAdvancementOption, state: CharacterAdvancementState): string[] {
    const selected = state.tierStates[String(option.tier)]?.optionStates[option.id]?.selectedBoxIds ?? [];
    const levels = this.#getAppliedLevelsByBoxId(state);
    const existing = new Map(this.#enhancementManager.getSnapshot().requests.map((request) => [request.id, request]));
    const sourceId = `class:${selectedClass.id}:${buildSourceId(option.tier, option.id)}`;
    const requests = selected.map((boxId) => existing.get(createRequestId(boxId))
      ?? this.#enhancementManager.createRequestFromDefinition({ id: createRequestId(boxId), sourceKind: 'leveling', sourceId,
        profileId: 'primary', appliedAtLevel: levels.get(boxId) ?? state.level, requestKind: 'scalar-step', targetDomain: 'scalars',
        optionId: option.choice.options[0].resolution.catalogId, boxId, tier: option.tier }));
    this.#enhancementManager.reconcileSourceRequests({ sourceKind: 'leveling', sourceId, requests });
    return requests.map((request) => request.id);
  }

  #pruneCompanionTrainingSelectionsAboveAllowance(state: CharacterAdvancementState): void {
    const section = this.#getActiveCompanionTrainingSection();

    if (!section) {
      state.companionTraining = { selections: [] };
      return;
    }

    const options = this.#getCompanionTrainingOptions(section);
    const allowance = this.#getCompanionTrainingAllowance(state.level);
    const retainedSelectionIds = new Set<string>();

    for (const option of options) {
      for (const boxId of this.#getCompanionTrainingSelectedBoxIds(state, option)) {
        if (retainedSelectionIds.size < allowance) {
          retainedSelectionIds.add(createCompanionTrainingSelectionSourceId({
            moduleId: section.id,
            optionId: option.id,
            boxId,
          }));
        }
      }
    }

    state.companionTraining = {
      selections: state.companionTraining.selections.filter((entry) => (
        entry.moduleId === section.id
        && retainedSelectionIds.has(createCompanionTrainingSelectionSourceId(entry))
      )),
    };
  }

  #reconcileCompanionTrainingEffects(): void {
    if (this.#isReconcilingCompanionTraining) {
      return;
    }
    this.#isReconcilingCompanionTraining = true;
    try {
    const section = this.#getActiveCompanionTrainingSection();

    if (!section) {
      this.#clearCompanionTrainingEffects();
      return;
    }

    for (const option of this.#getCompanionTrainingOptions(section)) {
      this.#reconcileCompanionTrainingOption(option.id);
    }
    } finally {
      this.#isReconcilingCompanionTraining = false;
    }
  }

  #reconcileCompanionTrainingOption(optionId: string): void {
    const section = this.#getActiveCompanionTrainingSection();
    const optionRecord = this.#getCompanionTrainingOptionRecord(section, optionId);

    if (!section) {
      return;
    }
    if (!optionRecord) {
      this.#removeCompanionOptionEffects(section.id, optionId);
      return;
    }

    const state = this.characterManager.getAdvancementState();
    const option = this.#getCompanionTrainingOptions(section)
      .find((candidate) => candidate.id === optionId);
    const profileId = this.#getCompanionProfileId(section);
    if (!option || !profileId) {
      this.#removeCompanionOptionEffects(section.id, optionId);
      return;
    }
    const selectedBoxIds = this.#getCompanionTrainingSelectedBoxIds(state, option);
    const selected = new Set(selectedBoxIds);
    const enhancementSnapshot = this.#enhancementManager.getSnapshot();
    const existingRequestsById = new Map(
      enhancementSnapshot.requests.map((request) => [request.id, request]),
    );
    const resolvedRequestIds = new Set([
      ...enhancementSnapshot.requests
        .filter((request) => request.status === 'resolved')
        .map((request) => request.id),
      ...enhancementSnapshot.contributions
        .filter((entry) => entry.sourceKind === COMPANION_TRAINING_SOURCE_KIND)
        .map((entry) => entry.sourceId),
    ]);

    for (const boxId of this.#getCompanionTrainingBoxIds(option)) {
      const selection: CharacterCompanionTrainingSelection = {
        moduleId: section.id,
        optionId,
        boxId,
      };
      if (!selected.has(boxId)) {
        this.#removeCompanionSelectionEffects(selection);
        continue;
      }

      this.#reconcileCompanionChoiceRequest({
        optionRecord,
        selection,
        profileId,
        appliedAtLevel: state.level,
        resolvedRequestIds,
        existingRequestsById,
      });
      const requestGroups = this.#groupCompanionTemplatesByProfile(
        optionRecord.enhancementRequestTemplates,
        profileId,
        true,
      );
      for (const [targetProfileId, templates] of requestGroups) {
        const sourceId = this.#getCompanionTemplateBatchSourceId(selection, targetProfileId, requestGroups.size);
        const requests = this.#enhancementManager.createRequestsFromEnhancementRequestTemplates(
          templates,
          {
            sourceKind: COMPANION_TRAINING_SOURCE_KIND,
            sourceId,
            profileId: targetProfileId,
            appliedAtLevel: state.level,
            boxId: selection.boxId,
            optionId: selection.optionId,
          },
        );
        this.#enhancementManager.reconcileSourceRequests({
          sourceKind: COMPANION_TRAINING_SOURCE_KIND,
          sourceId,
          requests: requests.filter((request) => !resolvedRequestIds.has(request.id)),
        });
      }

      const contributionGroups = this.#groupCompanionTemplatesByProfile(
        optionRecord.enhancements,
        profileId,
        false,
      );
      for (const [targetProfileId, records] of contributionGroups) {
        const sourceId = this.#getCompanionTemplateBatchSourceId(selection, targetProfileId, contributionGroups.size);
        const contributions = this.#enhancementManager.createContributionsFromEnhancementRecords(
          records,
          {
            sourceKind: COMPANION_TRAINING_SOURCE_KIND,
            sourceId,
            profileId: targetProfileId,
            appliedAtLevel: state.level,
            boxId: selection.boxId,
            optionId: selection.optionId,
          },
        ).filter((entry): entry is PersistedEnhancementContribution => 'target' in entry);
        this.#enhancementManager.reconcileSourceContributions({
          sourceKind: COMPANION_TRAINING_SOURCE_KIND,
          sourceId,
          contributions,
        });
      }
    }
  }

  #reconcileCompanionChoiceRequest(input: {
    optionRecord: ClassFeatureSubsystemSheetModule['levelUpOptions'][number];
    selection: CharacterCompanionTrainingSelection;
    profileId: string;
    appliedAtLevel: number;
    resolvedRequestIds: ReadonlySet<string>;
    existingRequestsById: ReadonlyMap<string, DerivedDataRequest>;
  }): void {
    if (!input.optionRecord.choice) return;
    const sourceId = createCompanionTrainingSelectionSourceId(input.selection);
    const requestId = `${COMPANION_TRAINING_SOURCE_KIND}:${sourceId}:scalar-step`;
    const request = input.existingRequestsById.get(requestId)
      ?? this.#enhancementManager.createRequestFromDefinition({
      id: requestId,
      sourceKind: COMPANION_TRAINING_SOURCE_KIND,
      sourceId,
      profileId: input.profileId,
      appliedAtLevel: input.appliedAtLevel,
      requestKind: 'scalar-step',
      targetDomain: 'scalars',
      boxId: input.selection.boxId,
      optionId: input.selection.optionId,
    });
    this.#enhancementManager.reconcileSourceRequests({
      sourceKind: COMPANION_TRAINING_SOURCE_KIND,
      sourceId,
      requests: input.resolvedRequestIds.has(request.id) && request.status !== 'resolved' ? [] : [request],
    });
  }

  #groupCompanionTemplatesByProfile(
    records: unknown,
    sourceProfileId: string,
    requestTemplate: boolean,
  ): Map<string, unknown[]> {
    const grouped = new Map<string, unknown[]>();
    if (!Array.isArray(records)) {
      return grouped;
    }
    for (const record of records) {
      if (!isRecord(record)) {
        continue;
      }
      for (const profileId of this.#resolveCompanionTemplateProfileIds(record, sourceProfileId, requestTemplate)) {
        const templates = grouped.get(profileId) ?? [];
        templates.push(this.#removeRelativeProfileMetadata(record, requestTemplate));
        grouped.set(profileId, templates);
      }
    }
    return grouped;
  }

  #resolveCompanionTemplateProfileIds(
    record: Record<string, unknown>,
    sourceProfileId: string,
    requestTemplate: boolean,
  ): string[] {
    const enhancement = requestTemplate && isRecord(record.enhancement) ? record.enhancement : record;
    const profile = isRecord(enhancement.profile) ? enhancement.profile : {};
    const scope = normalizedText(profile.scope) || 'primary';
    const profiles = this.characterManager.getPlayState().profiles;
    const scopeResolvers: Record<string, () => string[]> = {
      primary: () => ['primary'],
      sourceProfile: () => [sourceProfileId],
      profileKind: () => profiles
        .filter((candidate) => candidate.kind === normalizedText(profile.profileKind))
        .map((candidate) => candidate.id),
      all: () => profiles.map((candidate) => candidate.id),
    };
    const resolver = scopeResolvers[scope];
    if (!resolver) {
      throw new Error(`Unsupported companion template profile scope: ${scope}`);
    }
    return uniqueStrings(resolver());
  }

  #removeRelativeProfileMetadata(record: Record<string, unknown>, requestTemplate: boolean): Record<string, unknown> {
    const materialized = this.cloneData(record);
    if (requestTemplate && isRecord(materialized.enhancement)) {
      delete materialized.enhancement.profile;
    } else {
      delete materialized.profile;
    }
    return materialized;
  }

  #getCompanionTemplateBatchSourceId(
    selection: CharacterCompanionTrainingSelection,
    profileId: string,
    profileCount: number,
  ): string {
    const sourceId = createCompanionTrainingSelectionSourceId(selection);
    return profileCount === 1 ? sourceId : `${sourceId}:profile:${encodeURIComponent(profileId)}`;
  }

  #getCompanionProfileId(section: ClassFeatureSubsystemSheetModule): string | null {
    const sectionId = section.id;
    const profile = this.characterManager.getPlayState().profiles.find((candidate) => (
      candidate.kind === 'companion' && candidate.id === sectionId
    ));
    return profile?.id ?? null;
  }

  #removeCompanionOptionEffects(moduleId: string, optionId: string): void {
    const prefix = `selection:${encodeURIComponent(moduleId)}:${encodeURIComponent(optionId)}:`;
    const sourceIds = uniqueStrings([
      ...this.#enhancementManager.getSnapshot().requests
        .filter((request) => request.sourceKind === COMPANION_TRAINING_SOURCE_KIND)
        .flatMap((request) => [request.sourceId, request.id]),
      ...this.#enhancementManager.getSnapshot().contributions
        .filter((entry) => entry.sourceKind === COMPANION_TRAINING_SOURCE_KIND)
        .map((entry) => entry.sourceId),
    ].filter((sourceId) => (
      sourceId.startsWith(prefix)
      || sourceId.startsWith(`${COMPANION_TRAINING_SOURCE_KIND}:${prefix}`)
    )));
    if (sourceIds.length > 0) {
      this.#enhancementManager.removeRequestsAndContributionsBySource(
        COMPANION_TRAINING_SOURCE_KIND,
        sourceIds,
      );
    }
  }

  #removeCompanionSelectionEffects(selection: CharacterCompanionTrainingSelection): void {
    const sourceId = createCompanionTrainingSelectionSourceId(selection);
    const requestPrefix = `${COMPANION_TRAINING_SOURCE_KIND}:${sourceId}:`;
    const sourceIds = uniqueStrings([
      sourceId,
      ...this.#enhancementManager.getSnapshot().requests
        .filter((request) => request.sourceKind === COMPANION_TRAINING_SOURCE_KIND)
        .flatMap((request) => [request.sourceId, request.id]),
      ...this.#enhancementManager.getSnapshot().contributions
        .filter((entry) => entry.sourceKind === COMPANION_TRAINING_SOURCE_KIND)
        .map((entry) => entry.sourceId),
    ].filter((candidate) => (
      candidate === sourceId
      || candidate.startsWith(`${sourceId}:profile:`)
      || candidate.startsWith(requestPrefix)
    )));
    this.#enhancementManager.removeRequestsAndContributionsBySource(
      COMPANION_TRAINING_SOURCE_KIND,
      sourceIds,
    );
  }

  #getCompanionTrainingOptionRecord(
    section: ClassFeatureSubsystemSheetModule | null,
    optionId: string,
  ): ClassFeatureSubsystemSheetModule['levelUpOptions'][number] | null {
    return section?.levelUpOptions.find((option) => option.id === optionId) ?? null;
  }

  #clearCompanionTrainingEffects(): void {
    const sourceIds = uniqueStrings([
      ...this.#enhancementManager.getSnapshot().requests
        .filter((request) => request.sourceKind === COMPANION_TRAINING_SOURCE_KIND)
        .map((request) => request.sourceId),
      ...this.#enhancementManager.getSnapshot().contributions
        .filter((entry) => entry.sourceKind === COMPANION_TRAINING_SOURCE_KIND)
        .map((entry) => entry.sourceId),
    ]);
    if (sourceIds.length > 0) {
      this.#enhancementManager.removeRequestsAndContributionsBySource(
        COMPANION_TRAINING_SOURCE_KIND,
        sourceIds,
      );
    }
  }

  #hasCompanionTrainingEffects(): boolean {
    return this.#enhancementManager.getPendingRequests()
      .some((request) => request.sourceKind === COMPANION_TRAINING_SOURCE_KIND)
      || this.#enhancementManager.getSnapshot().contributions
        .some((entry) => entry.sourceKind === COMPANION_TRAINING_SOURCE_KIND);
  }

  #commitAdvancementState(nextState: CharacterAdvancementState): CharacterAdvancementState {
    return this.commitSliceValue(nextState);
  }

  #isTierMutuallyExclusiveOptionLocked(
    state: CharacterAdvancementState,
    tier: LevelingTierDefinition,
    option: LevelingTierOptionDefinition,
  ): boolean {
    if (option.kind !== 'subclass-upgrade') {
      return false;
    }

    const multiclassSelection = this.#getMulticlassSelectionContext(state);

    if (!multiclassSelection) {
      return false;
    }

    return multiclassSelection.conceptualTier === tier.tier;
  }

  #isMulticlassBoxLocked(
    state: CharacterAdvancementState,
    tiers: LevelingTierDefinition[],
    boxId: string,
  ): boolean {
    if (this.#isMulticlassBoxSelected(state, boxId)) {
      return false;
    }

    if (this.#getMulticlassSelectionContext(state)) {
      return true;
    }

    return !this.#hasMulticlassOpportunityRemaining(state, tiers);
  }

  #isMulticlassBoxSelected(state: CharacterAdvancementState, boxId: string): boolean {
    return Object.values(state.tierStates).some((tierState) => {
      return Object.values(tierState.optionStates).some((optionState) => optionState.selectedBoxIds.includes(boxId));
    });
  }

  #getSourceIdForBoxId(boxId: string): string | null {
    const segments = boxId.split(':');

    if (segments.length < 3) {
      return null;
    }

    return `${segments[0]}:${segments[1]}`;
  }

  #resolveOptionInteractionContext(
    tiers: LevelingTierDefinition[],
    tier: LevelingTierDefinition,
    option: LevelingTierOptionDefinition,
    boxId: string,
  ): {
    tier: LevelingTierDefinition;
    option: LevelingTierOptionDefinition;
    boxId: string;
  } {
    if (option.kind !== 'multiclass') {
      return { tier, option, boxId };
    }

    const canonicalTier = tiers.find((candidate) => candidate.tier === MULTICLASS_VISIBLE_TIER
      && candidate.options.some((candidateOption) => candidateOption.kind === 'multiclass'))
      ?? tiers.find((candidate) => candidate.options.some((candidateOption) => candidateOption.kind === 'multiclass'));

    const canonicalOption = canonicalTier?.options.find((candidateOption) => candidateOption.kind === 'multiclass');

    if (!canonicalTier || !canonicalOption) {
      return { tier, option, boxId };
    }

    return {
      tier: canonicalTier,
      option: canonicalOption,
      boxId: createAdvancementBoxId(canonicalTier.tier, canonicalOption.id, 1),
    };
  }

  #getMulticlassSelectionContext(
    state: CharacterAdvancementState,
  ): {
    appliedAtLevel: number;
    conceptualTier: number | null;
  } | null {
    const appliedLevelsByBoxId = this.#getAppliedLevelsByBoxId(state);

    for (const tierState of Object.values(state.tierStates)) {
      for (const optionState of Object.values(tierState.optionStates)) {
        const selectedBoxId = optionState.selectedBoxIds.find((boxId) => this.#getSourceIdForBoxId(boxId)?.endsWith(':multiclass'));

        if (!selectedBoxId) {
          continue;
        }

        const appliedAtLevel = appliedLevelsByBoxId.get(selectedBoxId) ?? state.level;
        return {
          appliedAtLevel,
          conceptualTier: this.#resolveConceptualMulticlassTier(state, appliedAtLevel),
        };
      }
    }

    const persistedSelection = this.#enhancementManager.getPendingMulticlassRequests()[0]
      ?? this.#enhancementManager.getActiveMulticlassContributions()[0];

    if (!persistedSelection) {
      return null;
    }

    const appliedAtLevel = typeof persistedSelection.appliedAtLevel === 'number'
      && Number.isFinite(persistedSelection.appliedAtLevel)
      ? persistedSelection.appliedAtLevel
      : state.level;

    return {
      appliedAtLevel,
      conceptualTier: this.#resolveConceptualMulticlassTier(state, appliedAtLevel),
    };
  }

  #resolveConceptualMulticlassTier(
    state: CharacterAdvancementState,
    appliedAtLevel: number,
  ): number | null {
    const remainingOpportunityTiers = this.#getRemainingMulticlassOpportunityTiers(state);

    if (remainingOpportunityTiers.length > 0) {
      return remainingOpportunityTiers[remainingOpportunityTiers.length - 1];
    }

    return this.#getConceptualMulticlassTierForLevel(appliedAtLevel);
  }

  #getConceptualMulticlassTierForLevel(level: number): number | null {
    const normalizedLevel = clampLevel(level);

    if (normalizedLevel >= 8) {
      return 4;
    }

    if (normalizedLevel >= 5) {
      return 3;
    }

    return null;
  }

  #countUnlockedMulticlassOpportunities(
    state: CharacterAdvancementState,
    tiers: LevelingTierDefinition[],
  ): number {
    return tiers.filter((tier) => {
      if (!MULTICLASS_CONCEPTUAL_TIERS.has(tier.tier)) {
        return false;
      }

      const tierState = state.tierStates[String(tier.tier)];
      return isTierUnlocked(state.level, tier, tierState?.unlocked);
    }).length;
  }

  #getRemainingMulticlassOpportunityTiers(state: CharacterAdvancementState): number[] {
    const unlockedConceptualTiers = Array.from(MULTICLASS_CONCEPTUAL_TIERS)
      .filter((tier) => this.#isConceptualMulticlassTierUnlocked(state, tier))
      .sort((left, right) => left - right);
    const spentConceptualTiers = new Set(this.#getSpentMulticlassOpportunityTiers(state));

    return unlockedConceptualTiers.filter((tier) => !spentConceptualTiers.has(tier));
  }

  #getSpentMulticlassOpportunityTiers(state: CharacterAdvancementState): number[] {
    return Object.values(state.tierStates)
      .flatMap((tierState) => {
        return Object.values(tierState.optionStates).flatMap((optionState) => {
          if (optionState.optionId !== 'subclass-upgrade' || optionState.selectedBoxIds.length === 0) {
            return [];
          }

          return Number.isFinite(tierState.tier) && MULTICLASS_CONCEPTUAL_TIERS.has(tierState.tier)
            ? [tierState.tier]
            : [];
        });
      })
      .sort((left, right) => left - right);
  }

  #isConceptualMulticlassTierUnlocked(state: CharacterAdvancementState, tier: number): boolean {
    if (tier === 4) {
      return clampLevel(state.level) >= 8;
    }

    if (tier === 3) {
      return clampLevel(state.level) >= 5;
    }

    return false;
  }

  #countSpentMulticlassOpportunities(
    state: CharacterAdvancementState,
    tiers: LevelingTierDefinition[],
  ): number {
    return tiers.reduce((sum, tier) => {
      if (!MULTICLASS_CONCEPTUAL_TIERS.has(tier.tier)) {
        return sum;
      }

      const tierState = state.tierStates[String(tier.tier)];

      return sum + Object.entries(tierState?.optionStates ?? {}).reduce((tierSum, [optionId, optionState]) => {
        const tierOption = tier.options.find((candidate) => candidate.id === optionId);
        return tierOption?.kind === 'subclass-upgrade'
          ? tierSum + optionState.selectedBoxIds.length
          : tierSum;
      }, 0);
    }, 0);
  }

  #hasMulticlassOpportunityRemaining(
    state: CharacterAdvancementState,
    tiers: LevelingTierDefinition[],
  ): boolean {
    return this.#countUnlockedMulticlassOpportunities(state, tiers) - this.#countSpentMulticlassOpportunities(state, tiers) > 0;
  }

  #toggleSelectedBox(
    currentSelectedBoxIds: string[],
    validBoxIds: string[],
    option: LevelingTierOptionDefinition,
    boxId: string,
    selected: boolean,
    remainingBudget: number,
  ): string[] {
    const selectionSet = new Set(currentSelectedBoxIds);

    if (selected) {
      if (selectionSet.has(boxId) || remainingBudget < getSelectionCost(option, 1)) {
        return currentSelectedBoxIds;
      }

      selectionSet.add(boxId);
    } else {
      selectionSet.delete(boxId);
    }

    return validBoxIds.filter((candidateBoxId) => selectionSet.has(candidateBoxId));
  }

  #getRemainingBudget(
    state: CharacterAdvancementState,
    tiers: LevelingTierDefinition[],
    _targetTier: LevelingTierDefinition,
    _targetOption: LevelingTierOptionDefinition,
  ): number {
    return Math.max(getSharedBudget(state.level) - this.#getTotalSelected(state, tiers), 0);
  }

  #getContributionIdsForSelection(
    option: LevelingTierOptionDefinition,
    selectedBoxIds: string[],
  ): string[] {
    if (!isImmediateContributionOption(option.kind)) {
      return [];
    }

    return selectedBoxIds.map((boxId) => createContributionId(boxId));
  }

  #rebuildChoiceLedger(
    history: CharacterAdvancementHistoryEntry[],
    state: CharacterAdvancementState,
    tiers: LevelingTierDefinition[],
  ): CharacterAdvancementHistoryEntry[] {
    const existingChoiceEntries = new Map(
      history
        .filter((entry) => entry.kind === 'choice' && typeof entry.boxId === 'string')
        .map((entry) => [entry.boxId as string, entry]),
    );
    const tierMap = new Map(tiers.map((tier) => [tier.tier, tier]));
    const choiceEntries: CharacterAdvancementHistoryEntry[] = [];

    for (const [tierKey, tierState] of Object.entries(state.tierStates)) {
      const tier = tierMap.get(Number(tierKey));

      if (!tier) {
        continue;
      }

      for (const option of tier.options) {
        const optionState = tierState.optionStates[option.id] ?? createDefaultOptionState(option.id);
        const selectedBoxIds = getOptionBoxIds(tier, option).filter((boxId) => optionState.selectedBoxIds.includes(boxId));

        for (const boxId of selectedBoxIds) {
          choiceEntries.push(this.#createChoiceLedgerEntry(boxId, tier, option, state, existingChoiceEntries));
        }
      }
    }

    return choiceEntries;
  }

  #createChoiceLedgerEntry(
    boxId: string,
    tier: LevelingTierDefinition,
    option: LevelingTierOptionDefinition,
    state: CharacterAdvancementState,
    existingChoiceEntries: Map<string, CharacterAdvancementHistoryEntry>,
  ): CharacterAdvancementHistoryEntry {
    const existingEntry = existingChoiceEntries.get(boxId);

    return {
      id: existingEntry?.id ?? `adv-box:${boxId}`,
      kind: 'choice',
      boxId,
      tier: tier.tier,
      optionId: option.id,
      appliedAtLevel: existingEntry?.appliedAtLevel ?? state.level,
      contributionIds: this.#getChoiceLedgerContributionIds(option, boxId),
      createdAt: existingEntry?.createdAt ?? new Date().toISOString(),
      notes: existingEntry?.notes ?? null,
    };
  }

  #getChoiceLedgerContributionIds(option: LevelingTierOptionDefinition, boxId: string): string[] {
    return isImmediateContributionOption(option.kind) ? [createContributionId(boxId)] : [];
  }

  #pruneSelectionsAboveLevel(
    state: CharacterAdvancementState,
    newLevel: number,
  ): void {
    const retainedHistoryByBoxId = new Map(
      state.history
        .filter((entry) => entry.kind === 'choice' && typeof entry.boxId === 'string')
        .filter((entry) => typeof entry.appliedAtLevel !== 'number' || entry.appliedAtLevel <= newLevel)
        .map((entry) => [entry.boxId as string, entry]),
    );

    for (const tierState of Object.values(state.tierStates)) {
      for (const [optionId, optionState] of Object.entries(tierState.optionStates)) {
        const retainedBoxIds = optionState.selectedBoxIds.filter((boxId) => retainedHistoryByBoxId.has(boxId));
        const contributionIds = optionState.contributionIds.filter((contributionId) => {
          const boxId = contributionId.startsWith('advancement:')
            ? contributionId.slice('advancement:'.length)
            : contributionId;

          return retainedHistoryByBoxId.has(boxId);
        });

        tierState.optionStates[optionId] = {
          ...optionState,
          selectedBoxIds: retainedBoxIds,
          selectedCount: retainedBoxIds.length,
          workflowState: retainedBoxIds.length > 0
            ? (contributionIds.length > 0 ? 'applied' : 'pending')
            : 'none',
          resolution: retainedBoxIds.length > 0 ? optionState.resolution : null,
          contributionIds,
        };
      }
    }

    state.history = state.history.filter((entry) => {
      if (typeof entry.appliedAtLevel !== 'number') {
        return true;
      }

      return entry.appliedAtLevel <= newLevel;
    });
  }

  #matchesUnlockState(
    state: CharacterAdvancementState,
    tiers: LevelingTierDefinition[],
    level: number,
  ): boolean {
    return tiers.every((tier) => {
      const tierState = state.tierStates[String(tier.tier)];
      return Boolean(tierState) && tierState.unlocked === (level >= tier.levelRange[0]);
    });
  }

  #sameSelection(left: string[], right: string[]): boolean {
    return left.length === right.length && left.every((value, index) => value === right[index]);
  }

  #getAppliedLevelsByBoxId(state: CharacterAdvancementState): Map<string, number> {
    return new Map(
      state.history
        .filter((entry) => entry.kind === 'choice' && typeof entry.boxId === 'string')
        .map((entry) => [entry.boxId as string, entry.appliedAtLevel ?? state.level]),
    );
  }

  #reconcileAllTierOptions(
    tiers: LevelingTierDefinition[],
    state: CharacterAdvancementState,
  ): void {
    for (const tier of tiers) {
      for (const option of tier.options) {
        this.#reconcileTierOption(tier, option, state);
      }
    }
  }

  #reconcileTierOption(
    tier: LevelingTierDefinition,
    option: LevelingTierOptionDefinition,
    state: CharacterAdvancementState,
  ): void {
    const optionState = state.tierStates[String(tier.tier)]?.optionStates[option.id] ?? createDefaultOptionState(option.id);
    const validBoxIds = getOptionBoxIds(tier, option);
    const selectedBoxIds = optionState.selectedBoxIds.filter((boxId) => validBoxIds.includes(boxId));
    const sourceId = buildSourceId(tier.tier, option.id);

    const appliedLevelsByBoxId = this.#getAppliedLevelsByBoxId(state);

    const selection = {
      sourceKind: 'advancement',
      sourceId,
      tier: tier.tier,
      optionId: option.id,
      optionKind: option.kind,
      selectedBoxes: selectedBoxIds.map((boxId) => ({
        boxId,
        appliedAtLevel: appliedLevelsByBoxId.get(boxId) ?? state.level,
      })),
    };

    this.#reconcileAdvancementEffects(selection, validBoxIds);
    this.#eventBus.publishLevelingSelectionChanged(selection);
  }

  #reconcileAdvancementEffects(
    selection: {
      sourceKind: string;
      sourceId: string;
      tier: number;
      optionId: string;
      optionKind: string;
      selectedBoxes: Array<{ boxId: string; appliedAtLevel: number }>;
    },
    validBoxIds: string[],
  ): void {
    const rule = ADVANCEMENT_OPTION_RULE_REGISTRY[selection.optionKind];
    if (!rule) {
      return;
    }

    if (rule.contributionTarget) {
      this.#enhancementManager.reconcileSourceContributions({
        sourceKind: selection.sourceKind,
        sourceId: selection.sourceId,
        contributions: selection.selectedBoxes.flatMap(({ boxId, appliedAtLevel }) => (
          this.#createActingCharacterContributions(
            createContributionId(boxId),
            [rule.contributionTarget as CharacterScalarKey],
            {
              sourceKind: selection.sourceKind,
              sourceId: selection.sourceId,
              profileId: 'primary',
              appliedAtLevel,
              boxId,
              optionId: selection.optionId,
              optionKind: selection.optionKind,
            },
          )
        )),
      });
      return;
    }

    if (!rule.requestTargetDomain) {
      return;
    }

    const selectedIds = new Set(selection.selectedBoxes.map(({ boxId }) => boxId));
    const inactiveRequestSourceIds = validBoxIds
      .filter((boxId) => !selectedIds.has(boxId))
      .map(createRequestId);
    if (selection.selectedBoxes.length === 0) {
      inactiveRequestSourceIds.push(selection.sourceId);
    }
    if (inactiveRequestSourceIds.length > 0) {
      this.#enhancementManager.removeRequestsAndContributionsBySource(
        selection.sourceKind,
        inactiveRequestSourceIds,
      );
    }

    const snapshot = this.#enhancementManager.getSnapshot();
    const existingById = new Map(snapshot.requests.map((request) => [request.id, request]));
    const resolvedSourceIds = new Set(
      snapshot.contributions
        .filter((entry) => entry.sourceKind === selection.sourceKind)
        .map((entry) => entry.sourceId),
    );
    const requests = selection.selectedBoxes.flatMap(({ boxId, appliedAtLevel }) => {
      const id = createRequestId(boxId);
      if (resolvedSourceIds.has(id)) {
        return [];
      }
      const existing = existingById.get(id);
      return [existing ?? this.#enhancementManager.createRequestFromDefinition({
        id,
        sourceKind: selection.sourceKind,
        sourceId: selection.sourceId,
        profileId: 'primary',
        appliedAtLevel,
        requestKind: selection.optionKind,
        targetDomain: rule.requestTargetDomain as string,
        boxId,
        tier: selection.tier,
        optionId: selection.optionId,
        ...rule.requestDefaults,
      })];
    });
    this.#enhancementManager.reconcileSourceRequests({
      sourceKind: selection.sourceKind,
      sourceId: selection.sourceId,
      requests,
    });
  }

  #reconcileInitialThresholds(): void {
    if (this.#isReconcilingInitialThresholds || !this.#packManager.isPackLoaded()
      || !this.characterManager.isCharacterLoaded()) return;
    this.#isReconcilingInitialThresholds = true;
    try {
      const sourceId = this.#createFixedLevelSourceId(INITIAL_CHARACTER_LEVEL, 'damage-threshold-bonus');
      this.#enhancementManager.reconcileSourceContributions({
        sourceKind: FIXED_LEVEL_SOURCE_KIND,
        sourceId,
        contributions: this.#createFixedThresholdContributions(INITIAL_CHARACTER_LEVEL, sourceId),
      });
    } finally {
      this.#isReconcilingInitialThresholds = false;
    }
  }

  #reconcileFixedLevelProgress(level: number): void {
    const existingRequestsById = new Map(
      this.#enhancementManager.getSnapshot().requests.map((request) => [request.id, request]),
    );
    for (let grantedLevel = 2; grantedLevel <= 10; grantedLevel += 1) {
      const isGranted = grantedLevel <= level;
      const thresholdSourceId = this.#createFixedLevelSourceId(grantedLevel, 'damage-threshold-bonus');
      const thresholdContributions = isGranted
        ? this.#createFixedThresholdContributions(grantedLevel, thresholdSourceId)
        : [];
      this.#enhancementManager.reconcileSourceContributions({
        sourceKind: FIXED_LEVEL_SOURCE_KIND,
        sourceId: thresholdSourceId,
        contributions: thresholdContributions,
      });

      const proficiencySourceId = this.#createFixedLevelSourceId(grantedLevel, 'proficiency-bonus');
      const proficiencyContributions = isGranted && PROFICIENCY_GRANT_LEVELS.has(grantedLevel)
        ? this.#createFixedProficiencyContributions(grantedLevel, proficiencySourceId)
        : [];
      this.#enhancementManager.reconcileSourceContributions({
        sourceKind: FIXED_LEVEL_SOURCE_KIND,
        sourceId: proficiencySourceId,
        contributions: proficiencyContributions,
      });

      const domainCardSourceId = this.#createFixedLevelSourceId(grantedLevel, 'domain-card');
      const domainCardRequests = isGranted
        ? [this.#createFixedLevelRequest(
          grantedLevel,
          domainCardSourceId,
          'primary',
          'domain-card',
          'cards',
          existingRequestsById,
        )]
        : [];
      this.#enhancementManager.reconcileSourceRequests({
        sourceKind: FIXED_LEVEL_SOURCE_KIND,
        sourceId: domainCardSourceId,
        requests: domainCardRequests,
      });

      const experienceSourceId = this.#createFixedLevelSourceId(grantedLevel, 'new-experience');
      const experienceProfiles = isGranted && EXPERIENCE_GRANT_LEVELS.has(grantedLevel)
        ? this.#getFixedLevelExperienceProfileIds()
        : [];
      const requestsBySourceId = new Map<string, DerivedDataRequest[]>(experienceProfiles.map((profileId) => {
        const sourceId = profileId === 'primary'
          ? experienceSourceId
          : `${experienceSourceId}:profile:${encodeURIComponent(profileId)}`;
        return [sourceId, [this.#createFixedLevelRequest(
          grantedLevel,
          sourceId,
          profileId,
          'new-experience',
          'experiences',
          existingRequestsById,
        )]];
      }));
      const sourceIds = new Set([
        ...requestsBySourceId.keys(),
        ...this.#enhancementManager.getSnapshot().requests
          .filter((request) => (
            request.sourceKind === FIXED_LEVEL_SOURCE_KIND
            && request.requestKind === 'new-experience'
            && request.appliedAtLevel === grantedLevel
          ))
          .map((request) => request.sourceId),
      ]);
      for (const sourceId of sourceIds) {
        this.#enhancementManager.reconcileSourceRequests({
          sourceKind: FIXED_LEVEL_SOURCE_KIND,
          sourceId,
          requests: requestsBySourceId.get(sourceId) ?? [],
        });
      }
    }
  }

  #createFixedLevelSourceId(level: number, kind: string): string {
    return FIXED_LEVEL_SOURCE_ID_REGISTRY[kind]?.(level) ?? `level:${level}:${kind}`;
  }

  #createFixedThresholdContributions(level: number, sourceId: string) {
    return this.#createActingCharacterContributions(
      `leveling-fixed:${sourceId}`,
      [
        CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key,
        CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD.key,
      ],
      { sourceKind: FIXED_LEVEL_SOURCE_KIND, sourceId, profileId: 'primary', appliedAtLevel: level },
    );
  }

  #createFixedProficiencyContributions(level: number, sourceId: string) {
    return this.#createActingCharacterContributions(
      `leveling-fixed:${sourceId}`,
      [CharacterScalarDefinition.COMBAT_PROFICIENCY.key],
      { sourceKind: FIXED_LEVEL_SOURCE_KIND, sourceId, profileId: 'primary', appliedAtLevel: level },
    );
  }

  #createActingCharacterContributions(
    templateId: string,
    targets: CharacterScalarKey[],
    source: Parameters<IEnhancementManager['createContributionsFromEnhancementRecords']>[1],
  ): PersistedEnhancementContribution[] {
    return this.#enhancementManager.createContributionsFromEnhancementRecords([{
      id: templateId,
      duration: { kind: 'persistent' },
      profile: { scope: 'primary' },
      effects: targets.map((target) => ({
        type: 'modifier',
        target,
        operation: 'add',
        amount: { kind: 'fixed', value: 1 },
      })),
    }], source).filter((entry): entry is PersistedEnhancementContribution => 'target' in entry);
  }

  #createFixedLevelRequest(
    level: number,
    sourceId: string,
    profileId: string,
    requestKind: string,
    targetDomain: string,
    existingRequestsById: ReadonlyMap<string, DerivedDataRequest>,
  ): DerivedDataRequest {
    const id = `leveling-fixed:${sourceId}`;
    return existingRequestsById.get(id) ?? this.#enhancementManager.createRequestFromDefinition({
      id,
      sourceKind: FIXED_LEVEL_SOURCE_KIND,
      sourceId,
      profileId,
      appliedAtLevel: level,
      requestKind,
      targetDomain,
    });
  }

  #getFixedLevelExperienceProfileIds(): string[] {
    const existingProfileIds = new Set(this.characterManager.getPlayState().profiles.map((profile) => profile.id));
    return uniqueStrings([
      'primary',
      ...this.#getActiveSubsystemSheetModules()
        .filter((module) => module.experiences && existingProfileIds.has(module.id))
        .map((module) => module.id),
    ]);
  }
}
