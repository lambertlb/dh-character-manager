import { FAVOR_MAXIMUM, FAVOR_STARTING_BALANCE, normalizeFavor, normalizeManualDiceCount } from '../classResourcePolicy.ts';
import type {
  AlternateFormActivationInput,
  AlternateFormActivationSelection,
  AlternateFormActiveReadModel,
  AlternateFormCustomFormInput,
  AlternateFormCustomFormDraftReadModel,
  AlternateFormCustomFormReadModel,
  AlternateFormCustomFormsReadModel,
  AlternateFormConfigurationChoiceGroupReadModel,
  AlternateFormConfigurationReadModel,
  AlternateFormOptionReadModel,
  AlternateFormReadModel,
  AlternateFormSaveAndTransformInput,
  AlternateFormTemplateCloneInput,
  AppEventBus,
  BuildCompletionRequirementId,
  CharacterClassState,
  CharacterMartialStanceState,
  CharacterTraitId,
  DiceResultReadModel,
  CharacterFavorState,
  FavorBalanceSnapshot,
  FavorReadModel,
  FavorSource,
  PrayerDiceSource,
  SlayerDiceSource,
  SlayerDiceReadModel,
  PrayerDiceReadModel,
  EnhancementContributionRequest,
  IDiceResolutionManager,
  MartialStanceActivationInput,
  MartialStanceLearningReadModel,
  MartialStanceReadModel,
  RestCompletedEvent,
  ScalarEnhancementTemplate,
  ClassFeatureModuleActivationCost,
  ClassFeatureModuleActivationMode,
  ClassFeatureModuleAttack,
  ClassFeatureModuleDescriptor,
  ClassFeatureModulePackReadModel,
  ClassFeatureModuleEnhancementTemplate,
  ClassFeatureModuleFeature,
  ClassFeatureModuleOption,
  CharacterProfile,
  CharacterPlayModuleState,
  CharacterPlayActiveMode,
  CharacterAlternateFormCustomForm,
  CharacterAlternateFormFeatureSelection,
  CharacterProfilePlayState,
  CharacterPlayState,
  CharacterScalarKey,
  CharacterSingletonBaseValues,
  EnhancementEntry,
  ICharacterStorageManager,
  IDerivedDataManager,
  DerivedDataEnhancementTemplateSource,
  IEnhancementManager,
  ICharacterPortraitMetadata,
  ILevelingManager,
  PersistedEnhancementContribution,
  CharacterProfileCounterKey,
  ClassFeatureProfileSetupFieldState,
  ClassFeatureProfileSetupDraftInput,
  ClassFeatureProfileSetupState,
  ClassFeatureScalarStepRequestState,
  ClassFeatureAttachedProfileReadModel,
  ClassFeatureCounterRecoveryTrigger,
  ScalarStepBatchDefinition,
  ScalarStepRequestChoiceInput,
  StaticCharacterScalarKey,
} from '../types';
import { isMartialStanceTraitId, MARTIAL_FOCUS_MAXIMUM, MARTIAL_STANCE_SOURCE } from '../martialStanceLearning.ts';
import {
  CharacterScalarDefinition,
  CHARACTER_SINGLETON_SCALAR_DEFINITIONS,
} from '../scalars/scalarDefinitions.generated.ts';
import {
  createOptionCatalogOptionDetail,
  type OptionCatalogDetailSource,
  type OptionCatalogOptionDetail,
} from '../optionCatalogDetails.ts';
import {
  createCustomFormFromTemplateSelection,
  isStoredAlternateFormCustomFormValid,
  normalizeAlternateFormCustomFormInput,
  resolveAlternateFormScalarDefinition,
} from '../alternateFormCustomForm.ts';
import { readStoredPortraitMetadata } from '../notesPortrait.ts';
import { CharacterSliceManager, isRecord, readOptionalString, uniqueStrings } from './BaseManager.ts';

function isScalarEnhancementContribution(
  entry: EnhancementEntry,
): entry is PersistedEnhancementContribution {
  return 'target' in entry;
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((entry) => typeof entry === 'string');
}

function isScalarStepChoiceInput(value: unknown): value is ScalarStepRequestChoiceInput {
  return isRecord(value) && Object.keys(value).length === 2
    && typeof value.requestId === 'string' && Boolean(value.requestId)
    && typeof value.choiceId === 'string' && Boolean(value.choiceId);
}

function hasProfileSetupDraftFields(input: Record<string, unknown>): boolean {
  return Object.keys(input).length === 3
    && Object.hasOwn(input, 'profileId')
    && Object.hasOwn(input, 'setupValues')
    && Object.hasOwn(input, 'scalarStepChoices');
}

function validateProfileSetupDraftCommand(input: unknown): ClassFeatureProfileSetupDraftInput {
  if (!isRecord(input) || !hasProfileSetupDraftFields(input)
    || typeof input.profileId !== 'string' || !input.profileId || !isStringRecord(input.setupValues)
    || !Array.isArray(input.scalarStepChoices)
    || !input.scalarStepChoices.every(isScalarStepChoiceInput)) {
    throw new Error('Class Feature profile setup draft command is invalid.');
  }
  return structuredClone(input) as unknown as ClassFeatureProfileSetupDraftInput;
}

function createCompositionChoiceDetail(
  source: OptionCatalogDetailSource,
  fallbackTitle: string,
): OptionCatalogOptionDetail {
  return createOptionCatalogOptionDetail(source) ?? {
    title: fallbackTitle,
    facts: [],
    features: [],
  };
}

interface ClassFeatureManagerOptions {
  eventBus?: AppEventBus;
  characterManager: ICharacterStorageManager;
  derivedDataManager: IDerivedDataManager;
  enhancementManager?: IEnhancementManager;
  levelingManager: Pick<ILevelingManager, 'getCurrentTier'>;
  resolveClassFeatureModules?: () => readonly ClassFeatureModuleDescriptor[];
  resolveSlayerDiceSource?: () => SlayerDiceSource | undefined;
  resolvePrayerDiceSource?: () => PrayerDiceSource | undefined;
  resolveFavorSource?: () => FavorSource | undefined;
  resolveMartialStanceLearning?: () => MartialStanceLearningReadModel | null | undefined;
  resolveActiveSubclassCardIds?: () => readonly string[];
  diceResolutionManager?: IDiceResolutionManager;
}

interface ActiveProfileSource {
  profileId: string;
  profileKind: string;
  label?: string;
  sourceKind: string;
  sourceId: string;
  module: ClassFeatureModuleDescriptor;
}

interface ProfileCounterRecoveryChange {
  profile: CharacterProfile;
  stateField: CharacterProfileCounterKey;
  value: number;
}

interface AlternateFormContext {
  moduleState: CharacterPlayModuleState;
  activeMode: CharacterPlayActiveMode | null;
  module: Extract<ClassFeatureModuleDescriptor, { kind: 'optionCatalog' }>;
}

type AlternateFormConfigurationChoice = AlternateFormConfigurationChoiceGroupReadModel['choices'][number];
type AlternateFormCompositionComponent = NonNullable<AlternateFormOptionReadModel['composition']>['componentOptions'][number];

interface ResolvedAlternateFormMechanics {
  option: ClassFeatureModuleOption;
  components: ClassFeatureModuleOption[];
  enhancementTemplates: ClassFeatureModuleEnhancementTemplate[];
  attack: ClassFeatureModuleAttack | null;
  advantages: string[];
  features: ClassFeatureModuleFeature[];
}

interface ResolvedSavedAlternateForm {
  mechanics: ResolvedAlternateFormMechanics;
  selection: AlternateFormTemplateSelection;
}

interface AlternateFormActivationContext extends AlternateFormContext {
  form: CharacterAlternateFormCustomForm;
  resolvedForm: ResolvedSavedAlternateForm;
  mode: ClassFeatureModuleActivationMode;
  selectedScalarKey?: StaticCharacterScalarKey;
}

interface NormalizedAlternateFormActivationInput {
  moduleId: string;
  formId: string;
  modeId: string;
  selectedScalarKey?: StaticCharacterScalarKey;
}

interface SaveAndTransformContext extends AlternateFormActivationContext {
  formId: string;
  existingForms: CharacterAlternateFormCustomForm[];
}

interface AlternateFormTemplateSelection {
  optionId: string;
  componentOptionIds: string[];
  advantageIds: string[];
  featureSelections: CharacterAlternateFormFeatureSelection[];
}

interface AlternateFormConfigurationContext {
  option: ClassFeatureModuleOption;
  optionReadModel: AlternateFormOptionReadModel;
  selection: AlternateFormTemplateSelection;
  composition: NonNullable<ClassFeatureModuleOption['composition']>;
}

interface ScalarStepBatchContext {
  definition: ScalarStepBatchDefinition;
  option: Extract<ClassFeatureModuleDescriptor, { kind: 'subsystemSheet' }>['levelUpOptions'][number];
}

const ALTERNATE_FORM_SOURCE_KIND = 'runtime-mode';
const ALTERNATE_FORM_SOURCE_ID = 'alternateForm';
const PRIMARY_PROFILE_ID = 'primary';
const MARTIAL_STARTING_FOCUS = 3;
const ALTERNATE_FORM_SOURCE = { sourceKind: ALTERNATE_FORM_SOURCE_KIND, sourceId: ALTERNATE_FORM_SOURCE_ID } as const;
const MARTIAL_STANCE_TRAITS = CHARACTER_SINGLETON_SCALAR_DEFINITIONS
  .filter(definition => definition.category === 'trait')
  .map(definition => ({ key: definition.key, id: definition.key.slice('trait.'.length) as CharacterTraitId, label: definition.displayName }));

const PROFILE_COUNTER_CAPACITY_KEYS: Record<CharacterProfileCounterKey, CharacterScalarKey> = {
  markedHitPoints: CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key,
  markedStress: CharacterScalarDefinition.RESOURCE_MAX_STRESS.key,
  hope: CharacterScalarDefinition.RESOURCE_MAX_HOPE.key,
};

function normalizeText(value: unknown): string | null {
  return readOptionalString(value);
}

function normalizeStringRecord(value: unknown): Record<string, string> {
  if (!isRecord(value)) {
    return {};
  }

  return Object.entries(value).reduce<Record<string, string>>((record, [key, entryValue]) => {
    const normalizedKey = normalizeText(key);
    const normalizedValue = normalizeText(entryValue);

    return normalizedKey && normalizedValue
      ? {
        ...record,
        [normalizedKey]: normalizedValue,
      }
      : record;
  }, {});
}

function normalizeCounter(value: number): number | null {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : null;
}

function describeRefocusRoll(count: number): string {
  if (count === 0) {
    return 'Your Instinct gives you no dice. Confirm to replace your current Focus with 0 and use Refocus for this rest.';
  }
  const roll = count === 1
    ? 'roll one six-sided die (d6) and enter the result'
    : `roll ${count} six-sided dice (d6s) and enter the highest result`;
  return `During a calm moment, ${roll}. The result replaces your current Focus.`;
}

function createDefaultPlayState(): CharacterProfilePlayState {
  return {
    markedHitPoints: 0,
    markedStress: 0,
    hope: 0,
    goldHandfuls: 0,
  };
}

function createDefaultProgression() {
  return {
    selectedOptionIds: [],
    resolvedRequestIds: [],
    contributionIds: [],
  };
}

function composeDamageExpression(
  damage: string,
  bonus: number,
  dieSteps: number,
  dieSizes: readonly number[],
): string | null {
  const match = /^(\d*)d(\d+)([+-]\d+)?$/u.exec(damage.replace(/\s+/gu, ''));
  if (!match) return null;
  const dieSize = Number(match[2]);
  const currentIndex = dieSizes.indexOf(dieSize);
  if (currentIndex < 0 || currentIndex + dieSteps >= dieSizes.length) return null;
  const count = match[1] || '';
  const modifier = Number(match[3] ?? 0) + bonus;
  return `${count}d${dieSizes[currentIndex + dieSteps]}${modifier === 0 ? '' : modifier > 0 ? `+${modifier}` : modifier}`;
}

/**
 * Owns generic runtime-profile lifecycle and runtime-only play-state updates.
 *
 * CharacterManager owns persisted profiles and their base scalar maps.
 * DerivedDataManager owns effective scalar capacities for each exact profile.
 * EquipmentManager separately owns marked armor slots.
 */
export class ClassFeatureManager extends CharacterSliceManager<CharacterPlayState> {
  readonly #derivedDataManager: IDerivedDataManager;
  readonly #enhancementManager: IEnhancementManager | null;
  readonly #levelingManager: Pick<ILevelingManager, 'getCurrentTier'>;
  readonly #resolveClassFeatureModules: () => readonly ClassFeatureModuleDescriptor[];
  readonly #resolveSlayerDiceSource: () => SlayerDiceSource | undefined;
  readonly #resolvePrayerDiceSource: () => PrayerDiceSource | undefined;
  readonly #resolveFavorSource: () => FavorSource | undefined;
  readonly #resolveMartialStanceLearning: () => MartialStanceLearningReadModel | null | undefined;
  readonly #resolveActiveSubclassCardIds: () => readonly string[];
  readonly #diceResolutionManager: IDiceResolutionManager | undefined;
  #isReconciling = false;
  #isReconcilingScalarSteps = false;

  constructor({
    eventBus,
    characterManager,
    derivedDataManager,
    enhancementManager,
    levelingManager,
    resolveClassFeatureModules,
    resolveMartialStanceLearning,
    resolveFavorSource,
    resolvePrayerDiceSource,
    resolveSlayerDiceSource,
    resolveActiveSubclassCardIds,
    diceResolutionManager,
  }: ClassFeatureManagerOptions) {
    super(
      characterManager,
      (manager, state) => manager.replacePlayState(state),
      (state) => state.document.runtime,
      { eventBus },
    );
    this.#derivedDataManager = derivedDataManager;
    this.#enhancementManager = enhancementManager ?? null;
    this.#levelingManager = levelingManager;
    this.#resolveClassFeatureModules = resolveClassFeatureModules ?? (() => []);
    this.#resolveSlayerDiceSource = resolveSlayerDiceSource ?? (() => undefined);
    this.#resolvePrayerDiceSource = resolvePrayerDiceSource ?? (() => undefined);
    this.#resolveFavorSource = resolveFavorSource ?? (() => undefined);
    this.#resolveMartialStanceLearning = resolveMartialStanceLearning ?? (() => undefined);
    this.#resolveActiveSubclassCardIds = resolveActiveSubclassCardIds ?? (() => []);
    this.#diceResolutionManager = diceResolutionManager;
  }

  override get missingRequirementIds(): readonly BuildCompletionRequirementId[] {
    const incompleteOwners = new Set(this.getSetupStates().flatMap((state) => (
      state.sectionKind !== 'optionCatalog' && !state.setupComplete
        && (state.sourceOwnership === 'primary' || state.sourceOwnership === 'secondary')
        ? [state.sourceOwnership]
        : []
    )));
    return [
      ...(incompleteOwners.has('primary') ? ['runtime-profile.primary-class-setup' as const] : []),
      ...(incompleteOwners.has('secondary') ? ['runtime-profile.secondary-class-setup' as const] : []),
    ];
  }

  getPrimaryProfilePlayState(): CharacterProfilePlayState {
    const profile = this.characterManager
      .getPlayState()
      .profiles
      .find((entry) => entry.id === 'primary');

    if (!profile) {
      throw new Error('Primary character profile is required.');
    }

    return this.cloneData(profile.playState);
  }

  getSlayerDiceReadModel(): SlayerDiceReadModel | null {
    const source = this.#resolveSlayerDiceSource();
    if (!source) return null;
    const state = this.characterManager.getPlayState().slayerDice;
    const maximum = normalizeManualDiceCount(this.#derivedDataManager.getDerivedScalarValue(
      CharacterScalarDefinition.COMBAT_PROFICIENCY.key, PRIMARY_PROFILE_ID,
    )) ?? 0;
    return { current: Math.min(state?.featureId === source.featureId ? state.count : 0, maximum), maximum };
  }

  setSlayerDiceCount(value: number): SlayerDiceReadModel | null {
    const source = this.#resolveSlayerDiceSource();
    const requested = normalizeManualDiceCount(value);
    const model = this.getSlayerDiceReadModel();
    if (!source || requested === null || !model) return model;
    const count = Math.min(requested, model.maximum);
    const runtime = this.characterManager.getPlayState();
    const saved = runtime.slayerDice;
    if (model.current !== count || (saved?.featureId === source.featureId && saved.count !== count)) {
      this.commitSliceValue({ ...runtime, slayerDice: { featureId: source.featureId, count } });
    }
    return this.getSlayerDiceReadModel();
  }

  getPrayerDiceReadModel(): PrayerDiceReadModel | null {
    const source = this.#resolvePrayerDiceSource();
    if (!source) return null;
    const state = this.characterManager.getPlayState().prayerDice;
    const trait = CharacterScalarDefinition.tryFromKey('trait.' + source.spellcastTraitId);
    const maximum = trait?.isSingleton()
      ? normalizeManualDiceCount(this.#derivedDataManager.getDerivedScalarValue(trait.key, PRIMARY_PROFILE_ID)) ?? 0 : 0;
    return { featureId: source.featureId, current: Math.min(state?.featureId === source.featureId ? state.count : 0, maximum), maximum };
  }

  setPrayerDiceCount(value: number): PrayerDiceReadModel | null {
    const source = this.#resolvePrayerDiceSource();
    const requested = normalizeManualDiceCount(value);
    const model = this.getPrayerDiceReadModel();
    if (!source || requested === null || !model) return model;
    const count = Math.min(requested, model.maximum);
    const runtime = this.characterManager.getPlayState();
    const saved = runtime.prayerDice;
    if (model.current !== count || (saved?.featureId === source.featureId && saved.count !== count)) {
      this.commitSliceValue({ ...runtime, prayerDice: { featureId: source.featureId, count } });
    }
    return this.getPrayerDiceReadModel();
  }

  getFavorReadModel(): FavorReadModel | null {
    const source = this.#resolveFavorSource();
    if (!source) return null;
    const current = this.#readFavorBalance(source.featureId);
    const trait = CharacterScalarDefinition.tryFromKey('trait.' + source.spellcastTraitId);
    const traitValue = trait?.isSingleton() ? this.#derivedDataManager.getDerivedScalarValue(trait.key, PRIMARY_PROFILE_ID) : null;
    return {
      current, maximum: FAVOR_MAXIMUM, tributeGain: traitValue === null ? null : normalizeCounter(traitValue),
      ...(source.patronDieSize ? { patronDieSize: source.patronDieSize } : {}),
    };
  }

  setFavor(value: number): FavorReadModel | null {
    const source = this.#resolveFavorSource();
    if (!source) return null;
    const balance = normalizeFavor(value);
    if (balance !== null && balance !== this.#readFavorBalance(source.featureId)) {
      this.#writeFavorState({ featureId: source.featureId, balance });
    }
    return this.getFavorReadModel();
  }

  getFavorBalanceSnapshot(): FavorBalanceSnapshot | null {
    const source = this.#resolveFavorSource();
    if (!source) return null;
    const state = this.characterManager.getPlayState().favor;
    return state
      ? { kind: 'saved', ownerFeatureId: source.featureId, state }
      : { kind: 'absent', ownerFeatureId: source.featureId };
  }

  restoreFavorBalance(snapshot: FavorBalanceSnapshot): void {
    if (this.#resolveFavorSource()?.featureId !== snapshot.ownerFeatureId) {
      throw new Error('Favor can only be restored for its current feature owner.');
    }
    if (snapshot.kind === 'saved' && (!snapshot.state.featureId.trim()
      || normalizeFavor(snapshot.state.balance) !== snapshot.state.balance)) {
      throw new Error('Favor restore state is invalid.');
    }
    this.#writeFavorState(snapshot.kind === 'saved' ? snapshot.state : undefined);
  }

  #writeFavorState(state: CharacterFavorState | undefined): void {
    const { favor, ...runtime } = this.characterManager.getPlayState();
    if (!this.structuralEqual(favor, state)) {
      this.commitSliceValue(state ? { ...runtime, favor: state } : runtime);
    }
  }

  #readFavorBalance(featureId: string): number {
    const state = this.characterManager.getPlayState().favor;
    return state?.featureId === featureId ? state.balance : FAVOR_STARTING_BALANCE;
  }

  getMartialStanceReadModel(): MartialStanceReadModel | null {
    const learning = this.#resolveMartialStanceLearning();
    if (!learning) return null;
    const state = this.#readMartialState(learning.moduleId);
    const active = learning.known.find(stance => stance.id === state.active?.stanceId) ?? null;
    return {
      ...learning,
      focus: state.focus,
      focusMaximum: MARTIAL_FOCUS_MAXIMUM,
      refocusAvailable: !state.refocusUsed,
      active,
      activeTraitId: active ? state.active?.traitId : undefined,
      canSwitchWithStress: Boolean(active && learning.flowStateCardId
        && this.#resolveActiveSubclassCardIds().includes(learning.flowStateCardId)),
      traitChoices: MARTIAL_STANCE_TRAITS.map(({ id, label }) => ({ id, label })),
      defaultTraitId: this.#getHighestMartialTrait(),
    };
  }

  setFocus(value: number): MartialStanceReadModel | null {
    const model = this.getMartialStanceReadModel();
    const nextFocus = normalizeCounter(value);
    if (!model || nextFocus === null) return model;
    const focus = Math.min(nextFocus, MARTIAL_FOCUS_MAXIMUM);
    if (focus !== model.focus) {
      const runtime = this.characterManager.getPlayState();
      this.commitSliceValue({ ...runtime, martialStance: { ...this.#readMartialState(model.moduleId), focus } });
    }
    return this.getMartialStanceReadModel();
  }

  startRefocus(): DiceResultReadModel {
    const { model, dice } = this.#requireRefocus();
    const instinct = this.#derivedDataManager.getDerivedScalarValue(CharacterScalarDefinition.TRAIT_INSTINCT.key, PRIMARY_PROFILE_ID);
    const count = normalizeCounter(instinct) ?? 0;
    return dice.createDiceResultRequest({
      sourceKind: MARTIAL_STANCE_SOURCE.sourceKind,
      sourceId: this.#getRefocusSourceId(model.moduleId),
      target: 'focus.refocus',
      operation: 'set',
      actionLabel: 'Refocus',
      diceAmount: { kind: 'dice', count, dieSize: 6 },
      displayText: describeRefocusRoll(count),
    });
  }

  completeRefocus(requestId: string, result: number): MartialStanceReadModel | null {
    const { model, dice } = this.#requireRefocus();
    const completion = dice.validateDiceResultCompletion(requestId, result);
    if (completion.request.target !== 'focus.refocus' || completion.request.sourceId !== this.#getRefocusSourceId(model.moduleId)) {
      throw new Error('This dice result is not for the current character’s Refocus.');
    }
    const runtime = this.characterManager.getPlayState();
    const martialStance = { ...this.#readMartialState(model.moduleId), focus: completion.result, refocusUsed: true };
    this.commitSliceValue({ ...runtime, martialStance });
    try {
      dice.completeDiceResultRequest(requestId, result);
    } catch (error) {
      this.commitSliceValue(runtime);
      throw error;
    }
    return this.getMartialStanceReadModel();
  }

  activateMartialStance(input: MartialStanceActivationInput): MartialStanceReadModel | null {
    const model = this.getMartialStanceReadModel();
    const stance = model?.known.find(entry => entry.id === input.stanceId);
    if (!model || !stance || model.active?.id === stance.id) throw new Error('Choose a different known Martial Stance.');
    const active = this.#readMartialActivation(stance, input.traitId ?? model.defaultTraitId, input.traitId);
    const contributions = this.#createMartialStanceContributions(model, stance, active.traitId);
    const runtime = this.characterManager.getPlayState();
    const next = this.#payMartialStanceCost(runtime, model, input.cost);
    this.#commitRuntimeSourceTransaction(runtime, { ...next, martialStance: { ...next.martialStance!, active } },
      contributions, MARTIAL_STANCE_SOURCE);
    return this.getMartialStanceReadModel();
  }

  endMartialStance(): MartialStanceReadModel | null {
    const model = this.getMartialStanceReadModel();
    if (!model?.active) return model;
    const runtime = this.characterManager.getPlayState();
    const martialStance = { ...this.#readMartialState(model.moduleId), active: null };
    this.#commitRuntimeSourceTransaction(runtime, { ...runtime, martialStance }, [], MARTIAL_STANCE_SOURCE);
    return this.getMartialStanceReadModel();
  }

  #getHighestMartialTrait(): CharacterTraitId {
    let highest = -Infinity;
    let best = MARTIAL_STANCE_TRAITS[0]!.id;
    for (const trait of MARTIAL_STANCE_TRAITS) {
      const value = this.#derivedDataManager.getDerivedScalarValue(trait.key, PRIMARY_PROFILE_ID);
      if (value > highest) {
        best = trait.id;
        highest = value;
      }
    }
    return best;
  }

  #readMartialState(moduleId: string): CharacterMartialStanceState {
    const state = this.characterManager.getPlayState().martialStance;
    return state?.moduleId === moduleId ? state : { moduleId, focus: MARTIAL_STARTING_FOCUS, refocusUsed: false, active: null };
  }

  #requireRefocus(): { model: MartialStanceReadModel; dice: IDiceResolutionManager } {
    const model = this.getMartialStanceReadModel();
    if (!model?.refocusAvailable || !this.#diceResolutionManager) throw new Error('Refocus is unavailable until your next rest.');
    return { model, dice: this.#diceResolutionManager };
  }

  #getRefocusSourceId(moduleId: string): string {
    return JSON.stringify([moduleId, this.characterManager.getSnapshot().document.metadata.createdAt]);
  }

  #readMartialActivation(
    stance: MartialStanceReadModel['known'][number],
    chosenTrait: CharacterTraitId,
    suppliedTrait?: CharacterTraitId,
  ): NonNullable<CharacterMartialStanceState['active']> {
    if (stance.runtime?.kind === 'trait_damage' && isMartialStanceTraitId(chosenTrait)) {
      return { stanceId: stance.id, traitId: chosenTrait };
    }
    if (suppliedTrait !== undefined) throw new Error('This stance cannot use the chosen trait.');
    return { stanceId: stance.id };
  }

  #payMartialStanceCost(
    runtime: CharacterPlayState,
    model: MartialStanceReadModel,
    cost: MartialStanceActivationInput['cost'],
  ): CharacterPlayState {
    const state = this.#readMartialState(model.moduleId);
    if (cost === 'focus' && state.focus > 0) {
      return { ...runtime, martialStance: { ...state, focus: state.focus - 1 } };
    }
    if (cost === 'stress' && model.canSwitchWithStress) {
      const primary = this.getPrimaryProfilePlayState();
      const maximum = this.#derivedDataManager.getDerivedScalarValue(PROFILE_COUNTER_CAPACITY_KEYS.markedStress, PRIMARY_PROFILE_ID);
      if (primary.markedStress < maximum) {
        return this.#replaceRuntimeProfile({ ...runtime, martialStance: state }, PRIMARY_PROFILE_ID, profile => ({
          ...profile, playState: { ...profile.playState, markedStress: profile.playState.markedStress + 1 },
        }));
      }
    }
    throw new Error('The Focus or Stress cost for this stance is unavailable.');
  }

  #createMartialStanceContributions(
    owner: MartialStanceLearningReadModel,
    stance: MartialStanceReadModel['known'][number],
    traitId?: CharacterTraitId,
  ): PersistedEnhancementContribution[] {
    const effects = this.#getMartialStanceEffects(stance, traitId);
    if (!effects.length) return [];
    return this.#requireEnhancementManager().createContributionsFromEnhancementRecords(
      [{ id: stance.id, name: stance.name, sourceText: stance.text, duration: { kind: 'persistent' }, effects }],
      { ...MARTIAL_STANCE_SOURCE, profileId: PRIMARY_PROFILE_ID, featureId: owner.foundationFeatureId, optionId: stance.id },
    ).filter(isScalarEnhancementContribution);
  }

  #getMartialStanceEffects(
    stance: MartialStanceReadModel['known'][number],
    traitId?: CharacterTraitId,
  ): readonly ScalarEnhancementTemplate[] {
    if (stance.runtime?.kind === 'fixed') return stance.runtime.effects;
    const trait = MARTIAL_STANCE_TRAITS.find(entry => entry.id === traitId);
    if (stance.runtime?.kind !== 'trait_damage' || !trait) return [];
    return [{
      type: 'modifier', target: CharacterScalarDefinition.COMBAT_DAMAGE.key, operation: 'add',
      amount: { kind: 'scalar_lookup', target: trait.key },
    }];
  }

  replacePrimaryStartingGold(previousHandfuls: number, nextHandfuls: number): CharacterProfile | null {
    const previous = normalizeCounter(previousHandfuls);
    const next = normalizeCounter(nextHandfuls);
    if (previous === null || next === null) {
      return null;
    }

    return this.#updateRuntimeProfile('primary', (profile) => ({
      ...profile,
      playState: {
        ...profile.playState,
        goldHandfuls: Math.max(0, profile.playState.goldHandfuls - previous + next),
      },
    }));
  }

  reconcileClassFeatureState(): CharacterPlayState {
    return this.#reconcileMartialStance(this.#reconcileClassFeatureProfiles());
  }

  #reconcileMartialStance(runtime: CharacterPlayState): CharacterPlayState {
    const owner = this.#resolveMartialStanceLearning();
    if (owner === undefined) return runtime;
    const nextRuntime = this.#getEligibleMartialRuntime(runtime, owner);
    const active = nextRuntime.martialStance?.active;
    const stance = owner?.known.find(entry => entry.id === active?.stanceId);
    const enhancements = this.#requireEnhancementManager();
    const previous = enhancements.getContributionsBySource(MARTIAL_STANCE_SOURCE.sourceKind, MARTIAL_STANCE_SOURCE.sourceId);
    const contributions = stance && owner ? this.#createMartialStanceContributions(owner, stance, active?.traitId) : [];
    if (this.structuralEqual(runtime, nextRuntime) && this.structuralEqual(previous, contributions)) return runtime;
    this.#commitRuntimeSourceTransaction(runtime, nextRuntime, contributions, MARTIAL_STANCE_SOURCE);
    return this.characterManager.getPlayState();
  }

  #getEligibleMartialRuntime(runtime: CharacterPlayState, owner: MartialStanceLearningReadModel | null): CharacterPlayState {
    const { martialStance, ...otherRuntime } = runtime;
    if (!martialStance) return runtime;
    if (martialStance.moduleId !== owner?.moduleId) return otherRuntime;
    if (!martialStance.active || owner.known.some(stance => stance.id === martialStance.active?.stanceId)) return runtime;
    return { ...runtime, martialStance: { ...martialStance, active: null } };
  }

  #reconcileClassFeatureProfiles(): CharacterPlayState {
    const currentRuntime = this.characterManager.getPlayState();
    const primaryProfile = currentRuntime.profiles.find((profile) => profile.id === 'primary');
    if (!primaryProfile) {
      throw new Error('Primary character profile is required.');
    }

    const activeSources = this.#getActiveProfileSources();
    const sourceById = new Map(activeSources.map((source) => [source.profileId, source]));
    const profiles = [
      primaryProfile,
      ...Array.from(sourceById.values(), (source) => {
        const existing = currentRuntime.profiles.find((profile) => profile.id === source.profileId);
        return existing
          ? this.#refreshRuntimeProfile(existing, source)
          : this.#createRuntimeProfile(source);
      }),
    ];
    const profileIds = new Set(profiles.map((profile) => profile.id));
    const runtimeModeModules = this.#getRuntimeModeModules();
    const moduleStates = runtimeModeModules.map((module) => {
      const existing = currentRuntime.moduleStates.find((entry) => entry.id === module.id);
      return {
        id: module.id,
        kind: module.runtimeMode.kind,
        sourceSectionId: module.id,
        savedAlternateForms: (existing?.savedAlternateForms ?? [])
          .filter((form) => this.#isStoredCustomFormValid(form)),
      };
    });
    const activeModes = currentRuntime.activeModes.filter((mode) => {
      const state = moduleStates.find((entry) => entry.id === mode.moduleId && entry.kind === mode.kind);
      const module = runtimeModeModules.find((entry) => entry.id === mode.moduleId);
      const form = state?.savedAlternateForms.find((entry) => entry.id === mode.savedAlternateFormId);
      return Boolean(state && module && form && this.#resolveSavedAlternateForm(form, module));
    }).slice(0, 1);
    const nextRuntime = {
      ...currentRuntime,
      profiles,
      moduleStates,
      activeModes,
      featureActionActivations: (currentRuntime.featureActionActivations ?? [])
        .filter((entry) => profileIds.has(entry.profileId)),
      featureActionUses: (currentRuntime.featureActionUses ?? [])
        .filter((entry) => profileIds.has(entry.profileId)),
    };
    if (this.structuralEqual(nextRuntime, currentRuntime)) {
      this.#reconcileActiveModeContributions(nextRuntime);
      return this.cloneSlice(currentRuntime);
    }

    this.#isReconciling = true;
    try {
      const enhancementManager = this.#requireEnhancementManager();
      const previousContributions = enhancementManager.getContributionsBySource(
        ALTERNATE_FORM_SOURCE_KIND,
        ALTERNATE_FORM_SOURCE_ID,
      ).filter(isScalarEnhancementContribution);
      this.#reconcileActiveModeContributions(nextRuntime);
      try {
        return this.commitSliceValue(nextRuntime);
      } catch (error) {
        enhancementManager.reconcileSourceContributions({
          sourceKind: ALTERNATE_FORM_SOURCE_KIND,
          sourceId: ALTERNATE_FORM_SOURCE_ID,
          contributions: previousContributions,
        });
        throw error;
      }
    } finally {
      this.#isReconciling = false;
    }
  }

  #getRuntimeModeModules(): Array<Extract<ClassFeatureModuleDescriptor, { kind: 'optionCatalog' }>> {
    return this.#resolveClassFeatureModules().filter(
      (module): module is Extract<ClassFeatureModuleDescriptor, { kind: 'optionCatalog' }> => (
        module.kind === 'optionCatalog' && module.runtimeMode.kind === 'alternateForm'
      ),
    );
  }

  #reconcileActiveModeContributions(runtime: CharacterPlayState): void {
    const active = runtime.activeModes.find((mode) => mode.kind === 'alternateForm');
    if (!active) {
      const enhancementManager = this.#requireEnhancementManager();
      if (enhancementManager.getContributionsBySource(
        ALTERNATE_FORM_SOURCE_KIND,
        ALTERNATE_FORM_SOURCE_ID,
      ).length > 0) {
        enhancementManager.reconcileSourceContributions({
          sourceKind: ALTERNATE_FORM_SOURCE_KIND,
          sourceId: ALTERNATE_FORM_SOURCE_ID,
          contributions: [],
        });
      }
      return;
    }
    const context = this.#requireStoredActivationContext(active, runtime);
    this.#requireEnhancementManager().reconcileSourceContributions({
      sourceKind: ALTERNATE_FORM_SOURCE_KIND,
      sourceId: ALTERNATE_FORM_SOURCE_ID,
      contributions: this.#createAlternateFormContributions(context),
    });
  }

  getStandaloneModuleReadModel(): ClassFeatureModulePackReadModel {
    return {
      modules: structuredClone(this.#resolveClassFeatureModules().filter(
        (module) => module.kind === 'subsystemSheet' || module.kind === 'reference',
      )),
    };
  }

  getSetupStates(): ClassFeatureProfileSetupState[] {
    const profilesById = new Map(
      this.characterManager.getPlayState().profiles.map((profile) => [profile.id, profile]),
    );

    return this.#getActiveProfileSources().flatMap((source) => {
      const profile = profilesById.get(source.profileId);
      return profile ? [this.#createSetupState(profile, source)] : [];
    });
  }

  getSetupState(profileId: string): ClassFeatureProfileSetupState | null {
    return this.getSetupStates().find((state) => state.profileId === profileId) ?? null;
  }

  getAttachedProfileReadModels(): ClassFeatureAttachedProfileReadModel[] {
    const profilesById = new Map(
      this.characterManager.getPlayState().profiles.map((profile) => [profile.id, profile]),
    );
    return this.#getActiveProfileSources().flatMap((source) => {
      if (source.module.kind !== 'subsystemSheet') return [];
      const profile = profilesById.get(source.profileId);
      const setup = profile ? this.getSetupState(profile.id) : null;
      if (!profile || !setup) return [];
      const counters = source.module.counterPolicies.map((policy) => {
        const maximum = Math.max(0, this.#derivedDataManager.getDerivedScalarValue(policy.maximumKey, profile.id));
        const value = profile.playState[policy.stateField];
        const unavailable = Boolean(policy.unavailableWhenFull && maximum > 0 && value >= maximum);
        return {
          id: policy.id,
          label: policy.stateField.replace(/^marked/u, '').replace(/([A-Z])/gu, ' $1').trim(),
          stateField: policy.stateField,
          maximumKey: policy.maximumKey,
          value,
          maximum,
          unavailableWhenFull: Boolean(policy.unavailableWhenFull),
          unavailable,
        };
      });
      return [{
        profileId: profile.id,
        profileKind: profile.kind,
        label: profile.label ?? source.module.name,
        sourceKind: source.sourceKind,
        sourceId: source.sourceId,
        setupComplete: setup.setupComplete,
        setupValues: structuredClone(setup.setupValues),
        setupFields: structuredClone(setup.setupFields),
        counters,
        available: counters.every((counter) => !counter.unavailable),
        attack: source.module.attack ? structuredClone(source.module.attack) : null,
        experiences: source.module.experiences ? structuredClone(source.module.experiences) : null,
        stress: source.module.stress ? structuredClone(source.module.stress) : null,
        valueCatalogs: structuredClone(source.module.valueCatalogs),
        rules: structuredClone(source.module.sections),
      }];
    });
  }

  recoverAttachedProfileCounters(
    trigger: ClassFeatureCounterRecoveryTrigger,
    matchingAmount = 0,
  ): CharacterProfile[] {
    if (trigger !== 'long_rest_start' && trigger !== 'primary_downtime_stress_cleared') {
      throw new Error('Attached-profile counter recovery trigger is invalid.');
    }
    if (!Number.isFinite(matchingAmount) || matchingAmount < 0) {
      throw new Error('Attached-profile counter recovery amount is invalid.');
    }
    const currentRuntime = this.characterManager.getPlayState();
    const sources = new Map(this.#getActiveProfileSources().map((source) => [source.profileId, source]));
    const changes = currentRuntime.profiles.flatMap((profile) => (
      this.#createProfileCounterRecoveryChanges(profile, sources.get(profile.id), trigger, matchingAmount)
    ));
    return this.#applyProfileCounterRecoveryChanges(changes);
  }

  #createProfileCounterRecoveryChanges(
    profile: CharacterProfile,
    source: ActiveProfileSource | undefined,
    trigger: ClassFeatureCounterRecoveryTrigger,
    matchingAmount: number,
  ): ProfileCounterRecoveryChange[] {
    if (!source || source.module.kind !== 'subsystemSheet') return [];
    return source.module.counterPolicies.flatMap((policy) => {
      const recovery = policy.recoveries.find((entry) => entry.trigger === trigger);
      if (!recovery) return [];
      const maximum = this.#derivedDataManager.getDerivedScalarValue(policy.maximumKey, profile.id);
      if (trigger === 'long_rest_start' && policy.unavailableWhenFull
        && profile.playState[policy.stateField] < maximum) return [];
      const amount = recovery.amount.kind === 'fixed' ? recovery.amount.value : Math.floor(matchingAmount);
      const value = profile.playState[policy.stateField] - amount;
      return value === profile.playState[policy.stateField]
        ? [] : [{ profile, stateField: policy.stateField, value }];
    });
  }

  #applyProfileCounterRecoveryChanges(changes: ProfileCounterRecoveryChange[]): CharacterProfile[] {
    const changed: CharacterProfile[] = [];
    try {
      for (const change of changes) {
        const updated = this.updateProfileCounter(change.profile.id, change.stateField, change.value);
        if (updated) changed.push(updated);
      }
    } catch (error) {
      for (const change of changes.slice(0, changed.length).reverse()) {
        try {
          this.updateProfileCounter(
            change.profile.id,
            change.stateField,
            change.profile.playState[change.stateField],
          );
        } catch { /* Continue the full rollback and preserve the original failure. */ }
      }
      throw error;
    }
    return this.cloneData(changed);
  }

  previewProfileScalarStepRequests(
    profileId: string,
    choiceInputs: readonly ScalarStepRequestChoiceInput[],
  ): ClassFeatureScalarStepRequestState[] {
    const choices = this.#validateProfileScalarStepChoices(profileId, choiceInputs, false);
    return this.#createScalarStepRequestStates(profileId, choices);
  }

  saveProfileSetupDraft(input: ClassFeatureProfileSetupDraftInput): ClassFeatureProfileSetupState {
    const draft = validateProfileSetupDraftCommand(input);
    const setupState = this.getSetupState(draft.profileId);
    if (!setupState || setupState.sectionKind === 'optionCatalog') {
      throw new Error('Class Feature profile setup is unavailable.');
    }
    const setupValues = this.#validateSetupValues(setupState, draft.setupValues);
    const scalarStepChoices = this.#validateProfileScalarStepChoices(
      draft.profileId,
      draft.scalarStepChoices,
      true,
    );
    const currentRuntime = this.characterManager.getPlayState();
    const currentProfile = currentRuntime.profiles.find((profile) => profile.id === draft.profileId);
    if (!currentProfile) throw new Error('Class Feature profile setup is unavailable.');
    const updatedProfile = (() => {
      const progression = {
        ...currentProfile.progression,
      };
      if (Object.keys(setupValues).length > 0) progression.setupValues = setupValues;
      else delete progression.setupValues;
      return { ...currentProfile, progression };
    })();
    const nextRuntime = {
      ...currentRuntime,
      profiles: currentRuntime.profiles.map((profile) => (
        profile.id === draft.profileId ? updatedProfile : profile
      )),
    };
    const runtimeChanged = !this.structuralEqual(nextRuntime, currentRuntime);
    const resolutions = this.#getScalarStepBatchContexts(draft.profileId).map(({ definition }) => ({
      ...definition,
      selections: scalarStepChoices.filter((choice) => definition.requestIds.includes(choice.requestId)),
    }));
    this.#isReconciling = true;
    this.#isReconcilingScalarSteps = true;
    try {
      if (runtimeChanged) this.commitSliceValue(nextRuntime);
      try {
        if (resolutions.length > 0) this.#requireEnhancementManager().resolveScalarStepRequestBatches(resolutions);
      } catch (error) {
        if (runtimeChanged) this.commitSliceValue(currentRuntime);
        throw error;
      }
    } finally {
      this.#isReconcilingScalarSteps = false;
      this.#isReconciling = false;
    }
    return this.getSetupState(draft.profileId)!;
  }

  #validateSetupValues(
    setupState: ClassFeatureProfileSetupState,
    suppliedValues: Record<string, string>,
  ): Record<string, string> {
    const editableFields = setupState.setupFields.filter((field) => !field.readOnly);
    const expectedFieldIds = new Set(editableFields.map((field) => field.id));
    const suppliedFieldIds = Object.keys(suppliedValues);
    if (suppliedFieldIds.length !== expectedFieldIds.size || suppliedFieldIds.some((id) => !expectedFieldIds.has(id))) {
      throw new Error('Class Feature profile setup draft must contain every editable field exactly once.');
    }
    return Object.fromEntries(editableFields.flatMap((field) => {
      const value = normalizeText(suppliedValues[field.id]) ?? '';
      if (field.required && !value) throw new Error(`${field.label} is required.`);
      if (field.inputKind === 'select' && value && !field.options.includes(value)) {
        throw new Error(`${field.label} selection is invalid.`);
      }
      return value ? [[field.id, value]] : [];
    }));
  }

  updateProfileCounter(
    profileId: string,
    counter: CharacterProfileCounterKey,
    value: number,
  ): CharacterProfile | null {
    const currentProfile = this.characterManager
      .getPlayState()
      .profiles
      .find((profile) => profile.id === profileId);
    const normalizedValue = normalizeCounter(value);
    if (!currentProfile || normalizedValue === null) {
      return null;
    }

    const maximum = normalizeCounter(
      this.#derivedDataManager.getDerivedScalarValue(PROFILE_COUNTER_CAPACITY_KEYS[counter], profileId),
    ) ?? 0;

    return this.#updateRuntimeProfile(profileId, (profile) => ({
      ...profile,
      playState: {
        ...profile.playState,
        [counter]: Math.min(normalizedValue, maximum),
      },
    }));
  }

  updateProfileGold(profileId: string, value: number): CharacterProfile | null {
    return this.updateProfileGoldHandfuls(profileId, value);
  }

  adjustProfileGold(profileId: string, value: number): CharacterProfile | null {
    if (!Number.isFinite(value)) {
      return null;
    }

    return this.#updateRuntimeProfile(profileId, (profile) => ({
      ...profile,
      playState: {
        ...profile.playState,
        goldHandfuls: Math.max(0, Math.floor(profile.playState.goldHandfuls + value)),
      },
    }));
  }

  updateProfileGoldHandfuls(profileId: string, value: number): CharacterProfile | null {
    const normalizedValue = normalizeCounter(value);
    if (normalizedValue === null) {
      return null;
    }

    return this.#updateRuntimeProfile(profileId, (profile) => ({
      ...profile,
      playState: {
        ...profile.playState,
        goldHandfuls: normalizedValue,
      },
    }));
  }

  cloneAlternateFormTemplate(
    moduleId: string,
    input: AlternateFormTemplateCloneInput,
  ): AlternateFormCustomFormInput | null {
    const context = this.#getAlternateFormContext(moduleId);
    const selection = this.#normalizeTemplateSelection(input);
    if (!context || !selection) return null;
    let mechanics: ResolvedAlternateFormMechanics;
    try {
      mechanics = this.#resolveAlternateFormMechanics(selection, context.module);
    } catch {
      return null;
    }
    if (!this.#isOptionTierAvailable(mechanics.option)) return null;
    return createCustomFormFromTemplateSelection(input);
  }

  getAlternateFormConfigurationReadModel(
    moduleId: string,
    input: AlternateFormTemplateCloneInput,
  ): AlternateFormConfigurationReadModel | null {
    const context = this.#getAlternateFormConfigurationContext(moduleId, input);
    if (!context) return null;
    const { option, optionReadModel, selection, composition } = context;
    const availableComponents = optionReadModel.composition?.componentOptions ?? [];
    const componentGroup = this.#createConfigurationComponentGroup(
      availableComponents,
      selection.componentOptionIds,
      composition.sourceOptionCount,
    );
    const componentRecords = availableComponents.filter((entry) => (
      componentGroup.choices.some((choice) => choice.value === entry.id && choice.selected)
    ));
    const advantageLimit = composition.kind === 'hybrid' ? composition.advantageCount : 0;
    const featureLimit = composition.kind === 'hybrid' ? composition.featureCount : 0;
    const groups = [
      componentGroup,
      this.#createConfigurationAdvantageGroup(componentRecords, selection.advantageIds, advantageLimit),
      this.#createConfigurationFeatureGroup(componentRecords, selection.featureSelections, featureLimit),
    ];
    const canApply = optionReadModel.available && optionReadModel.activationSupported && this.#areConfigurationGroupsComplete(groups);
    return this.cloneData({
      templateId: option.id,
      requirement: `Choose ${composition.sourceOptionCount} form, ${advantageLimit} advantage, and ${featureLimit} feature.`,
      validationGuidance: this.#createConfigurationGuidance(groups, canApply),
      canApply,
      groups,
    });
  }

  #getAlternateFormConfigurationContext(
    moduleId: string,
    input: AlternateFormTemplateCloneInput,
  ): AlternateFormConfigurationContext | null {
    const context = this.#getAlternateFormContext(moduleId);
    const selection = this.#normalizeTemplateSelection(input);
    if (!context || !selection) return null;
    const option = context.module.options.find((entry) => entry.id === selection.optionId);
    if (!option?.composition) return null;
    return {
      option,
      optionReadModel: this.#createAlternateFormOptionReadModel(option, context.module),
      selection,
      composition: option.composition,
    };
  }

  #createConfigurationComponentGroup(
    components: AlternateFormCompositionComponent[],
    selectedIds: readonly string[],
    limit: number,
  ): AlternateFormConfigurationChoiceGroupReadModel {
    return this.#createConfigurationChoiceGroup(
      'component',
      'Source templates',
      limit,
      selectedIds,
      components.map((entry) => ({
        value: entry.id,
        label: entry.name,
        detail: entry.detail,
        selected: false,
        disabled: false,
        available: entry.available,
      })),
    );
  }

  #createConfigurationAdvantageGroup(
    components: AlternateFormCompositionComponent[],
    selectedIds: readonly string[],
    limit: number,
  ): AlternateFormConfigurationChoiceGroupReadModel {
    const choices = Array.from(new Map(components.flatMap((entry) => (
      entry.advantages.map((advantage) => [advantage.value, advantage] as const)
    ))).values()).map((entry) => ({
      value: entry.value,
      label: entry.label,
      detail: entry.detail,
      selected: false,
      disabled: false,
      available: true,
    }));
    return this.#createConfigurationChoiceGroup('advantage', 'Advantages', limit, selectedIds, choices);
  }

  #createConfigurationFeatureGroup(
    components: AlternateFormCompositionComponent[],
    selectedFeatures: readonly CharacterAlternateFormFeatureSelection[],
    limit: number,
  ): AlternateFormConfigurationChoiceGroupReadModel {
    const choices = components.flatMap((component) => component.features.map((feature) => ({
      value: `${feature.componentTemplateId}\u0000${feature.featureId}`,
      label: `${component.name} — ${feature.label}`,
      detail: feature.detail,
      selected: false,
      disabled: false,
      available: true,
      featureSelection: {
        componentTemplateId: feature.componentTemplateId,
        featureId: feature.featureId,
      },
    })));
    return this.#createConfigurationChoiceGroup(
      'feature',
      'Features',
      limit,
      selectedFeatures.map((entry) => `${entry.componentTemplateId}\u0000${entry.featureId}`),
      choices,
    );
  }

  #createConfigurationChoiceGroup(
    kind: AlternateFormConfigurationChoiceGroupReadModel['kind'],
    label: string,
    limit: number,
    requestedSelections: readonly string[],
    choices: AlternateFormConfigurationChoice[],
  ): AlternateFormConfigurationChoiceGroupReadModel {
    const availableIds = new Set(choices.filter((choice) => choice.available).map((choice) => choice.value));
    const selected = new Set(requestedSelections.filter((id) => availableIds.has(id)));
    return {
      kind,
      label,
      limit,
      remaining: Math.max(0, limit - selected.size),
      choices: choices.map((choice) => ({
        ...choice,
        selected: selected.has(choice.value),
        disabled: !choice.available || (!selected.has(choice.value) && selected.size >= limit),
      })),
    };
  }

  #areConfigurationGroupsComplete(groups: AlternateFormConfigurationChoiceGroupReadModel[]): boolean {
    return groups.every((group) => group.remaining === 0
      && group.choices.filter((choice) => choice.selected && choice.available).length === group.limit);
  }

  #createConfigurationGuidance(
    groups: AlternateFormConfigurationChoiceGroupReadModel[],
    canApply: boolean,
  ): string {
    if (canApply) return 'Configuration complete.';
    const remaining = groups.filter((group) => group.remaining > 0)
      .map((group) => `${group.remaining} ${group.label.toLocaleLowerCase().replace(/s$/u, '')}`);
    return `Choose ${remaining.join(', ')}.`;
  }

  getAlternateFormDraftReadModel(
    moduleId: string,
    input: AlternateFormCustomFormInput,
    activation?: AlternateFormActivationSelection,
  ): AlternateFormCustomFormDraftReadModel | null {
    const context = this.#getAlternateFormContext(moduleId);
    const form = normalizeAlternateFormCustomFormInput(input);
    if (!context || !form) return null;
    const storedForm = { ...form, id: 'alternate-form:draft' };
    const { id: _id, ...readModel } = this.#createCustomFormReadModel(storedForm, context.module);
    const resolvedForm = this.#resolveSavedAlternateForm(storedForm, context.module);
    const availability = resolvedForm
      ? this.#readTransformAvailability(context, resolvedForm, activation)
      : { canTransform: false, transformUnavailableReason: readModel.unavailableReason ?? 'This form is unavailable.' };
    return { ...readModel, ...availability };
  }

  #readTransformAvailability(
    context: AlternateFormContext,
    resolvedForm: ResolvedSavedAlternateForm,
    activation: AlternateFormActivationSelection | undefined,
  ): { canTransform: boolean; transformUnavailableReason?: string } {
    if (!activation) {
      return { canTransform: false, transformUnavailableReason: 'Choose an activation method.' };
    }
    if (!isRecord(activation)
      || !this.#hasExactKeys(activation, ['activationModeId', 'selectedScalarKey'], ['selectedScalarKey'])) {
      return { canTransform: false, transformUnavailableReason: 'The activation selection is invalid.' };
    }
    try {
      const mode = this.#requireOwnedActivationMode(
        context.module,
        normalizeText(activation.activationModeId) ?? '',
      );
      this.#requireActivationInput(mode, activation.selectedScalarKey);
      const costs = [...mode.costs, ...this.#readResolvedAdditionalCosts(resolvedForm)];
      const reason = this.#readActivationCostUnavailableReason(
        this.characterManager.getPlayState(),
        costs,
      );
      return reason
        ? { canTransform: false, transformUnavailableReason: reason }
        : { canTransform: true };
    } catch (error) {
      return {
        canTransform: false,
        transformUnavailableReason: error instanceof Error ? error.message : 'The activation selection is invalid.',
      };
    }
  }

  getAlternateForms(moduleId: string): AlternateFormCustomFormsReadModel {
    const context = this.#getAlternateFormContext(moduleId);
    if (!context) return { moduleId, activeFormId: null, forms: [] };
    const forms = context.moduleState.savedAlternateForms;
    return {
      moduleId,
      activeFormId: context.activeMode?.savedAlternateFormId ?? null,
      forms: forms.map((form) => this.#createCustomFormReadModel(form, context.module)),
    };
  }

  createAlternateForm(
    moduleId: string,
    input: AlternateFormCustomFormInput,
    portrait?: ICharacterPortraitMetadata,
  ): AlternateFormCustomFormReadModel | null {
    const context = this.#getAlternateFormContext(moduleId);
    if (!context) return null;
    const form = normalizeAlternateFormCustomFormInput(input);
    if (!form || !this.#resolveSavedAlternateForm(form, context.module)) return null;
    const metadata = readStoredPortraitMetadata(portrait);
    if (portrait !== undefined && !metadata) return null;
    const existing = context.moduleState.savedAlternateForms;
    const created = { ...form, id: this.#createFormId(existing), ...(metadata ? { portrait: metadata } : {}) };
    this.#updateAlternateForms(context.moduleState, [...existing, created]);
    return this.#createCustomFormReadModel(created, context.module);
  }

  updateAlternateForm(
    moduleId: string,
    formId: string,
    input: AlternateFormCustomFormInput,
  ): AlternateFormCustomFormReadModel | null {
    const context = this.#getAlternateFormContext(moduleId);
    const normalizedId = normalizeText(formId);
    if (!context || !normalizedId) return null;
    const existing = context.moduleState.savedAlternateForms;
    const current = existing.find((form) => form.id === normalizedId);
    if (!current) return null;
    if (context.activeMode?.savedAlternateFormId === normalizedId) return null;
    const form = normalizeAlternateFormCustomFormInput(input);
    if (!form || !this.#resolveSavedAlternateForm(form, context.module)) return null;
    const updated = { ...current, ...form };
    this.#updateAlternateForms(
      context.moduleState,
      existing.map((entry) => entry.id === normalizedId ? updated : entry),
    );
    return this.#createCustomFormReadModel(updated, context.module);
  }

  setAlternateFormPortrait(moduleId: string, formId: string, portrait: ICharacterPortraitMetadata | null): boolean {
    const context = this.#getAlternateFormContext(moduleId);
    const existing = context?.moduleState.savedAlternateForms;
    const form = existing?.find((entry) => entry.id === formId);
    if (!context || !existing || !form) return false;

    const metadata = readStoredPortraitMetadata(portrait);
    if (portrait !== null && !metadata) return false;

    const { portrait: _previous, ...definition } = form;
    const updated = metadata ? { ...definition, portrait: metadata } : definition;
    const wasReconciling = this.#isReconciling;
    this.#isReconciling = true;
    try {
      return this.#updateAlternateForms(
        context.moduleState,
        existing.map((entry) => entry.id === formId ? updated : entry),
      ) !== null;
    } finally {
      this.#isReconciling = wasReconciling;
    }
  }

  saveAndTransformAlternateForm(input: AlternateFormSaveAndTransformInput): AlternateFormReadModel {
    const context = this.#requireSaveAndTransformContext(input);
    const contributions = this.#createAlternateFormContributions(context);
    const currentRuntime = this.characterManager.getPlayState();
    const nextRuntime = this.#createSaveAndTransformRuntime(currentRuntime, context);
    this.#commitRuntimeSourceTransaction(currentRuntime, nextRuntime, contributions);
    return this.getAlternateFormReadModel(context.moduleState.id) as AlternateFormReadModel;
  }

  #requireSaveAndTransformContext(input: AlternateFormSaveAndTransformInput): SaveAndTransformContext {
    this.#assertSaveAndTransformInput(input);
    const moduleId = normalizeText(input.moduleId) ?? '';
    const context = this.#getAlternateFormContext(moduleId);
    const form = normalizeAlternateFormCustomFormInput(input.form);
    const resolvedForm = context && form
      ? this.#resolveSavedAlternateForm(form, context.module)
      : null;
    if (!context || !form || !resolvedForm) throw new Error('The custom form is invalid or unavailable.');
    const existingForms = context.moduleState.savedAlternateForms;
    const formId = this.#requireSaveAndTransformFormId(input.formId, existingForms);
    const savedForm = this.#applyAlternateFormDraft(formId, form, existingForms, input.portrait);
    const mode = this.#requireOwnedActivationMode(context.module, normalizeText(input.activationModeId) ?? '');
    const selectedScalarKey = this.#requireActivationInput(mode, input.selectedScalarKey);
    return {
      ...context, form: savedForm, resolvedForm, formId, existingForms, mode,
      ...(selectedScalarKey ? { selectedScalarKey } : {}),
    };
  }

  #applyAlternateFormDraft(
    formId: string,
    draft: AlternateFormCustomFormInput,
    existing: CharacterAlternateFormCustomForm[],
    draftPortrait?: ICharacterPortraitMetadata,
  ): CharacterAlternateFormCustomForm {
    const saved = existing.find((entry) => entry.id === formId);
    const form = { ...saved, ...draft, id: formId };
    if (draftPortrait === undefined) return form;
    const portrait = readStoredPortraitMetadata(draftPortrait);
    if (saved || !portrait) throw new Error('The new form portrait is invalid or unavailable.');
    return { ...form, portrait };
  }

  #assertSaveAndTransformInput(input: unknown): asserts input is AlternateFormSaveAndTransformInput {
    if (!isRecord(input)) throw new Error('Save & Transform input is invalid.');
    const keys = ['moduleId', 'formId', 'form', 'activationModeId', 'selectedScalarKey', 'portrait'];
    if (!this.#hasExactKeys(input, keys, ['formId', 'selectedScalarKey', 'portrait'])) {
      throw new Error('Save & Transform input contains unsupported fields.');
    }
  }

  #requireSaveAndTransformFormId(
    requested: string | undefined,
    existing: CharacterAlternateFormCustomForm[],
  ): string {
    if (requested === undefined) return this.#createFormId(existing);
    const formId = normalizeText(requested);
    if (!formId || !existing.some((entry) => entry.id === formId)) throw new Error('The saved form is unavailable.');
    return formId;
  }

  #createSaveAndTransformRuntime(
    current: CharacterPlayState,
    context: SaveAndTransformContext,
  ): CharacterPlayState {
    const withCosts = this.#applyActivationCosts(
      current,
      [...context.mode.costs, ...this.#readResolvedAdditionalCosts(context.resolvedForm)],
    );
    const forms = context.existingForms.some((entry) => entry.id === context.formId)
      ? context.existingForms.map((entry) => entry.id === context.formId ? context.form : entry)
      : [...context.existingForms, context.form];
    return this.#replaceAlternateFormState(
      withCosts,
      context.moduleState.id,
      forms,
      this.#createActiveMode(context),
    );
  }

  deleteAlternateForm(moduleId: string, formId: string): boolean {
    const context = this.#getAlternateFormContext(moduleId);
    const normalizedId = normalizeText(formId);
    if (!context || !normalizedId) return false;
    const existing = context.moduleState.savedAlternateForms;
    if (!existing.some((form) => form.id === normalizedId)) return false;
    const forms = existing.filter((form) => form.id !== normalizedId);
    if (context.activeMode?.savedAlternateFormId === normalizedId) {
      const currentRuntime = this.characterManager.getPlayState();
      const nextRuntime = this.#replaceAlternateFormState(currentRuntime, moduleId, forms, null);
      this.#commitRuntimeSourceTransaction(currentRuntime, nextRuntime, []);
    } else {
      this.#updateAlternateForms(context.moduleState, forms);
    }
    return true;
  }

  getAlternateFormReadModel(moduleId: string): AlternateFormReadModel | null {
    const context = this.#getAlternateFormContext(moduleId);
    if (!context) return null;
    const forms = context.moduleState.savedAlternateForms;
    return {
      moduleId,
      actionLabel: context.module.actionLabel,
      sourceLink: {
        sourceKind: context.module.sourceLink.sourceKind,
        sourceId: context.module.sourceLink.sourceId,
      },
      options: context.module.options.map((option) => this.#createAlternateFormOptionReadModel(option, context.module)),
      activationModes: context.module.activationModes
        .filter((mode) => this.#isActivationModeOwned(mode, context.module))
        .map((mode) => this.#createActivationModeReadModel(mode)),
      forms: forms.map((form) => this.#createCustomFormReadModel(form, context.module)),
      active: this.#createActiveAlternateFormReadModel(context),
    };
  }

  getAlternateFormReadModels(): AlternateFormReadModel[] {
    return this.#getRuntimeModeModules().flatMap((module) => {
      const readModel = this.getAlternateFormReadModel(module.id);
      return readModel ? [readModel] : [];
    });
  }

  activateAlternateForm(input: AlternateFormActivationInput): AlternateFormReadModel {
    const context = this.#requireAlternateFormActivation(input, false);
    return this.#applyAlternateFormActivation(context, input);
  }

  changeAlternateForm(input: AlternateFormActivationInput): AlternateFormReadModel {
    const context = this.#requireAlternateFormActivation(input, true);
    return this.#applyAlternateFormActivation(context, input);
  }

  endAlternateForm(moduleId: string): AlternateFormReadModel {
    const context = this.#getAlternateFormContext(moduleId);
    if (!context) throw new Error('Alternate-form module is unavailable.');
    if (!context.activeMode) return this.getAlternateFormReadModel(moduleId) as AlternateFormReadModel;
    const currentRuntime = this.characterManager.getPlayState();
    const nextRuntime = this.#replaceAlternateFormState(
      currentRuntime,
      moduleId,
      context.moduleState.savedAlternateForms,
      null,
    );
    this.#commitRuntimeSourceTransaction(currentRuntime, nextRuntime, []);
    return this.getAlternateFormReadModel(moduleId) as AlternateFormReadModel;
  }

  #requireAlternateFormActivation(
    input: AlternateFormActivationInput,
    requireActive: boolean,
  ): AlternateFormActivationContext {
    const normalized = this.#normalizeAlternateFormActivationInput(input);
    const context = this.#getAlternateFormContext(normalized.moduleId);
    if (!context) throw new Error('Alternate-form activation is unavailable.');
    this.#requireAlternateFormLifecycle(context, requireActive);
    const form = context.moduleState.savedAlternateForms.find((entry) => entry.id === normalized.formId);
    const resolvedForm = form ? this.#resolveSavedAlternateForm(form, context.module) : null;
    if (!form || !resolvedForm) {
      throw new Error('The selected alternate form is unavailable.');
    }
    const mode = this.#requireOwnedActivationMode(context.module, normalized.modeId);
    const selectedScalarKey = this.#requireActivationInput(mode, normalized.selectedScalarKey);
    return { ...context, form, resolvedForm, mode, ...(selectedScalarKey ? { selectedScalarKey } : {}) };
  }

  #normalizeAlternateFormActivationInput(
    input: AlternateFormActivationInput,
  ): NormalizedAlternateFormActivationInput {
    if (!isRecord(input)) throw new Error('Alternate-form activation input is invalid.');
    const allowedKeys = new Set(['moduleId', 'formId', 'activationModeId', 'selectedScalarKey']);
    if (Object.keys(input).some((key) => !allowedKeys.has(key))) {
      throw new Error('Alternate-form activation input contains unsupported fields.');
    }
    const moduleId = normalizeText(input.moduleId);
    const formId = normalizeText(input.formId);
    const modeId = normalizeText(input.activationModeId);
    if (!moduleId || !formId || !modeId) throw new Error('Alternate-form activation is unavailable.');
    return {
      moduleId,
      formId,
      modeId,
      ...(input.selectedScalarKey ? { selectedScalarKey: input.selectedScalarKey } : {}),
    };
  }

  #requireAlternateFormLifecycle(context: AlternateFormContext, requireActive: boolean): void {
    if (requireActive === Boolean(context.activeMode)) return;
    throw new Error(requireActive
      ? 'An alternate form must be active before Change.'
      : 'An alternate form is already active.');
  }

  #requireOwnedActivationMode(
    module: Extract<ClassFeatureModuleDescriptor, { kind: 'optionCatalog' }>,
    modeId: string,
  ): ClassFeatureModuleActivationMode {
    const mode = module.activationModes.find((entry) => entry.id === modeId);
    if (!mode || !this.#isActivationModeOwned(mode, module)) {
      throw new Error('The selected alternate-form activation mode is unavailable.');
    }
    if (mode.waivesModeId && !module.activationModes.some((entry) => entry.id === mode.waivesModeId)) {
      throw new Error('The selected alternate-form activation mode has unsupported waiver metadata.');
    }
    return mode;
  }

  #requireActivationInput(
    mode: ClassFeatureModuleActivationMode,
    selectedKey: StaticCharacterScalarKey | undefined,
  ): StaticCharacterScalarKey | undefined {
    if (!mode.input) {
      if (selectedKey !== undefined) throw new Error('This activation mode does not accept an input.');
      return undefined;
    }
    if (typeof selectedKey !== 'string') throw new Error(`${mode.input.label} input is required.`);
    const definition = CharacterScalarDefinition.tryFromKey(selectedKey);
    if (!definition?.isSingleton() || definition.category !== mode.input.category) {
      throw new Error(`${mode.input.label} input is invalid.`);
    }
    return definition.key;
  }

  #applyAlternateFormActivation(
    context: AlternateFormActivationContext,
    input: AlternateFormActivationInput,
  ): AlternateFormReadModel {
    const contributions = this.#createAlternateFormContributions(context);
    const costs = [...context.mode.costs, ...this.#readResolvedAdditionalCosts(context.resolvedForm)];
    const currentRuntime = this.characterManager.getPlayState();
    const withCosts = this.#applyActivationCosts(currentRuntime, costs);
    const nextRuntime = this.#replaceAlternateFormState(
      withCosts,
      context.moduleState.id,
      context.moduleState.savedAlternateForms,
      this.#createActiveMode(context),
    );
    this.#commitRuntimeSourceTransaction(currentRuntime, nextRuntime, contributions);
    return this.getAlternateFormReadModel(context.moduleState.id) as AlternateFormReadModel;
  }

  #applyActivationCosts(
    runtime: CharacterPlayState,
    costs: readonly ClassFeatureModuleActivationCost[],
  ): CharacterPlayState {
    const primary = runtime.profiles.find((profile) => profile.id === PRIMARY_PROFILE_ID);
    if (!primary) throw new Error('Primary character profile is required.');
    const unavailableReason = this.#readActivationCostUnavailableReason(runtime, costs);
    if (unavailableReason) throw new Error(unavailableReason);
    const totals = costs.reduce((result, cost) => ({
      stress: result.stress + (cost.resource === 'stress' ? cost.amount : 0),
      hope: result.hope + (cost.resource === 'hope' ? cost.amount : 0),
    }), { stress: 0, hope: 0 });
    return this.#replaceRuntimeProfile(runtime, PRIMARY_PROFILE_ID, (profile) => ({
      ...profile,
      playState: {
        ...profile.playState,
        markedStress: profile.playState.markedStress + totals.stress,
        hope: profile.playState.hope + totals.hope,
      },
    }));
  }

  #readActivationCostUnavailableReason(
    runtime: CharacterPlayState,
    costs: readonly ClassFeatureModuleActivationCost[],
  ): string | null {
    const primary = runtime.profiles.find((profile) => profile.id === PRIMARY_PROFILE_ID);
    if (!primary) return 'Primary character profile is required.';
    const totals = costs.reduce((result, cost) => ({
      stress: result.stress + (cost.resource === 'stress' ? cost.amount : 0),
      hope: result.hope + (cost.resource === 'hope' ? cost.amount : 0),
    }), { stress: 0, hope: 0 });
    const maximumStress = this.#derivedDataManager.getDerivedScalarValue(
      CharacterScalarDefinition.RESOURCE_MAX_STRESS.key,
      PRIMARY_PROFILE_ID,
    );
    if (primary.playState.markedStress + totals.stress > maximumStress) {
      return 'The alternate-form Stress cost cannot be marked.';
    }
    const maximumHope = this.#derivedDataManager.getDerivedScalarValue(
      CharacterScalarDefinition.RESOURCE_MAX_HOPE.key,
      PRIMARY_PROFILE_ID,
    );
    if (primary.playState.hope + totals.hope > maximumHope) {
      return `You need ${totals.hope} available Hope to transform.`;
    }
    return null;
  }

  #createAlternateFormContributions(
    context: AlternateFormActivationContext,
  ): PersistedEnhancementContribution[] {
    const enhancementManager = this.#requireEnhancementManager();
    const materialize = (
      templates: readonly ClassFeatureModuleEnhancementTemplate[],
      source: Partial<Pick<DerivedDataEnhancementTemplateSource, 'optionId' | 'featureId'>>,
    ) => templates.length === 0 ? [] : enhancementManager.createContributionsFromEnhancementRecords(
      templates.map((template) => this.#materializeAlternateFormTemplate(template, context.selectedScalarKey)),
      {
        sourceKind: ALTERNATE_FORM_SOURCE_KIND,
        sourceId: ALTERNATE_FORM_SOURCE_ID,
        profileId: PRIMARY_PROFILE_ID,
        ...source,
      },
    );
    const contributions = [
      ...materialize(this.#createResolvedFormEnhancementTemplates(context.resolvedForm), {
        optionId: context.resolvedForm.mechanics.option.id,
      }),
      ...this.#getResolvedFeatureEnhancementGroups(context.resolvedForm).flatMap((group) => (
        materialize(group.feature.enhancements, {
          optionId: group.optionId,
          featureId: group.feature.id,
        })
      )),
      ...materialize(context.mode.input?.enhancements ?? [], { optionId: context.form.id }),
    ];
    if (new Set(contributions.map((entry) => entry.id)).size !== contributions.length) {
      throw new Error('Alternate-form contribution ids must be unique.');
    }
    if (contributions.some((entry) => (
      'kind' in entry
      ||
      entry.sourceKind !== ALTERNATE_FORM_SOURCE_KIND
      || entry.sourceId !== ALTERNATE_FORM_SOURCE_ID
      || entry.profileId !== PRIMARY_PROFILE_ID
    ))) {
      throw new Error('Alternate-form contributions must use the exact primary mode source.');
    }
    return contributions as PersistedEnhancementContribution[];
  }

  #getResolvedFeatureEnhancementGroups(
    resolved: ResolvedSavedAlternateForm,
  ): Array<{ optionId: string; feature: ClassFeatureModuleFeature }> {
    const { option, components } = resolved.mechanics;
    if (option.composition?.kind === 'hybrid') {
      return resolved.selection.featureSelections.flatMap((selection) => {
        const component = components.find((entry) => entry.id === selection.componentTemplateId);
        const feature = component?.features.find((entry) => entry.id === selection.featureId);
        return component && feature ? [{ optionId: component.id, feature }] : [];
      });
    }
    const owner = option.composition?.kind === 'evolved' ? components[0] : option;
    return owner ? owner.features.map((feature) => ({ optionId: owner.id, feature })) : [];
  }

  #createResolvedFormEnhancementTemplates(
    resolved: ResolvedSavedAlternateForm,
  ): ClassFeatureModuleEnhancementTemplate[] {
    const trait = this.#createResolvedFormTrait(resolved.mechanics);
    const evasionBonus = this.#createResolvedFormEvasionBonus(resolved.mechanics);
    const mirrored = resolved.mechanics.enhancementTemplates.flatMap((template) => {
      const effects = template.effects.filter((effect) => !(
        effect.type === 'modifier' && effect.operation === 'add' && effect.amount.kind === 'fixed'
        && ((trait && effect.target === trait.key)
          || effect.target === CharacterScalarDefinition.COMBAT_EVASION.key)
      ));
      return effects.length > 0 ? [{ ...this.cloneData(template), effects }] : [];
    });
    return [
      ...mirrored,
      ...(trait && trait.bonus !== 0
        ? [this.#createFixedEnhancement('custom-form:trait', trait.key, trait.bonus)]
        : []),
      ...(evasionBonus !== 0
        ? [this.#createFixedEnhancement(
          'custom-form:evasion',
          CharacterScalarDefinition.COMBAT_EVASION.key,
          evasionBonus,
        )]
        : []),
    ];
  }

  #materializeAlternateFormTemplate(
    template: ClassFeatureModuleEnhancementTemplate,
    selectedScalarKey: StaticCharacterScalarKey | undefined,
  ) {
    if (template.profile.scope !== 'primary') {
      throw new Error('Alternate-form enhancement applicability is unsupported.');
    }
    const { profile: _relativeProfile, ...materialized } = this.cloneData(template);
    return {
      ...materialized,
      duration: { kind: 'until_removed' as const },
      effects: template.effects.map((effect) => {
        const selectedTarget = typeof effect.target === 'object';
        if (selectedTarget && !selectedScalarKey) {
          throw new Error('Alternate-form selected enhancement target is required.');
        }
        return {
          ...this.cloneData(effect),
          target: selectedTarget ? selectedScalarKey as StaticCharacterScalarKey : effect.target,
        };
      }),
    };
  }

  #commitRuntimeSourceTransaction(
    previousRuntime: CharacterPlayState,
    nextRuntime: CharacterPlayState,
    contributions: PersistedEnhancementContribution[],
    source: Pick<EnhancementContributionRequest, 'sourceKind' | 'sourceId'> = ALTERNATE_FORM_SOURCE,
  ): void {
    const enhancementManager = this.#requireEnhancementManager();
    this.#isReconciling = true;
    try {
      this.commitSliceValue(nextRuntime);
      try {
        enhancementManager.reconcileSourceContributions({
          ...source,
          contributions,
        });
      } catch (error) {
        this.commitSliceValue(previousRuntime);
        throw error;
      }
    } finally {
      this.#isReconciling = false;
    }
  }

  #replaceRuntimeProfile(
    runtime: CharacterPlayState,
    profileId: string,
    replace: (profile: CharacterProfile) => CharacterProfile,
  ): CharacterPlayState {
    if (!runtime.profiles.some((profile) => profile.id === profileId)) {
      throw new Error(`Character profile ${profileId} is unavailable.`);
    }
    return {
      ...runtime,
      profiles: runtime.profiles.map((profile) => profile.id === profileId ? replace(profile) : profile),
    };
  }

  #replaceAlternateFormState(
    runtime: CharacterPlayState,
    moduleId: string,
    forms: CharacterAlternateFormCustomForm[],
    activeMode: CharacterPlayActiveMode | null,
  ): CharacterPlayState {
    if (!runtime.moduleStates.some((state) => state.id === moduleId)) {
      throw new Error(`Class Feature module ${moduleId} is unavailable.`);
    }
    return {
      ...runtime,
      moduleStates: runtime.moduleStates.map((state) => state.id === moduleId
        ? { ...state, savedAlternateForms: forms }
        : state),
      activeModes: [
        ...runtime.activeModes.filter((mode) => mode.kind !== 'alternateForm'),
        ...(activeMode ? [activeMode] : []),
      ],
    };
  }

  #createActiveMode(context: AlternateFormActivationContext): CharacterPlayActiveMode {
    return {
      kind: 'alternateForm',
      moduleId: context.moduleState.id,
      savedAlternateFormId: context.form.id,
      activationModeId: context.mode.id,
      inputSelections: context.mode.input && context.selectedScalarKey
        ? [{ inputId: context.mode.input.id, scalarKey: context.selectedScalarKey }]
        : [],
    };
  }

  #requireEnhancementManager(): IEnhancementManager {
    if (!this.#enhancementManager) throw new Error('Alternate-form enhancement owner is unavailable.');
    return this.#enhancementManager;
  }

  #createAlternateFormOptionReadModel(
    option: ClassFeatureModuleOption,
    module: Extract<ClassFeatureModuleDescriptor, { kind: 'optionCatalog' }>,
  ): AlternateFormOptionReadModel {
    const available = this.#isOptionTierAvailable(option);
    const activationSupported = this.#isOptionActivationSupported(option, module);
    const detail = createOptionCatalogOptionDetail(option);
    return {
      id: option.id,
      kind: option.kind,
      name: option.name,
      tier: option.tier ?? 1,
      available,
      activationSupported,
      ...(!available ? { unavailableReason: 'This form is not currently available.' } : {}),
      ...(detail ? { detail } : {}),
      composition: this.#createAlternateFormCompositionReadModel(option, module),
    };
  }

  #createAlternateFormCompositionReadModel(
    option: ClassFeatureModuleOption,
    module: Extract<ClassFeatureModuleDescriptor, { kind: 'optionCatalog' }>,
  ) {
    const composition = option.composition;
    if (!composition) return null;
    return {
      componentOptionCount: composition.sourceOptionCount,
      advantageCount: composition.kind === 'hybrid' ? composition.advantageCount : 0,
      featureCount: composition.kind === 'hybrid' ? composition.featureCount : 0,
      componentOptions: module.options.filter((entry) => (
        entry.kind === 'fixed' && composition.eligibleSourceTiers.includes(entry.tier ?? 1)
      )).map((entry) => ({
        id: entry.id,
        name: entry.name,
        available: this.#isOptionTierAvailable(entry),
        detail: createCompositionChoiceDetail(entry, entry.name),
        advantages: entry.advantages.map((advantage) => ({
          value: advantage,
          label: advantage,
          detail: createCompositionChoiceDetail({
            name: advantage,
            text: module.choiceGuidance?.advantages ?? advantage,
          }, advantage),
        })),
        features: entry.features.map((feature) => ({
          componentTemplateId: entry.id,
          featureId: feature.id,
          label: feature.name,
          detail: createCompositionChoiceDetail(feature, feature.name),
        })),
      })),
    };
  }

  #isOptionActivationSupported(
    option: ClassFeatureModuleOption,
    module: Extract<ClassFeatureModuleDescriptor, { kind: 'optionCatalog' }>,
  ): boolean {
    if (option.enhancementRequestTemplates.length > 0) return false;
    if (option.enhancements.some((entry) => entry.profile.scope !== 'primary')) return false;
    const composition = option.composition;
    if (!composition) return true;
    const eligibleComponents = module.options.filter((entry) => (
      entry.kind === 'fixed' && composition.eligibleSourceTiers.includes(entry.tier ?? 1)
    ));
    if (eligibleComponents.length < composition.sourceOptionCount) return false;
    if (eligibleComponents.some((entry) => (
      entry.enhancementRequestTemplates.length > 0
      || entry.enhancements.some((enhancement) => enhancement.profile.scope !== 'primary')
    ))) return false;
    if (composition.kind !== 'evolved') return true;
    const dieSizes = this.#requireEnhancementManager().getEnhancementTemplateCapabilities().dieSizes;
    return eligibleComponents.every((entry) => (
      Boolean(resolveAlternateFormScalarDefinition(entry.traitBonus?.trait ?? entry.attack?.trait ?? ''))
      && (!entry.attack || composeDamageExpression(
        entry.attack.damage,
        composition.damageBonus,
        composition.damageDieSteps ?? 0,
        dieSizes,
      ) !== null)
    ));
  }

  #createActivationModeReadModel(mode: ClassFeatureModuleActivationMode) {
    return {
      id: mode.id,
      label: mode.label,
      costs: this.cloneData(mode.costs),
      ...(mode.input ? {
        input: {
          id: mode.input.id,
          label: mode.input.label,
          category: mode.input.category,
          required: true as const,
          options: CharacterScalarDefinition.singletonDefinitions
            .filter((definition) => definition.category === mode.input?.category)
            .map((definition) => ({ value: definition.key, label: definition.displayName })),
        },
      } : {}),
    };
  }

  #createActiveAlternateFormReadModel(context: AlternateFormContext): AlternateFormActiveReadModel | null {
    const formId = context.activeMode?.savedAlternateFormId;
    const form = context.moduleState.savedAlternateForms.find((entry) => entry.id === formId);
    const resolved = form ? this.#resolveSavedAlternateForm(form, context.module) : null;
    if (!form || !resolved) return null;
    const traits = CharacterScalarDefinition.singletonDefinitions
      .filter((definition) => definition.category === 'trait')
      .map((definition) => ({
        key: definition.key,
        label: definition.displayName,
        value: this.#derivedDataManager.getDerivedScalarValue(definition.key, PRIMARY_PROFILE_ID),
      }));
    const referenceText = uniqueStrings([
      context.module.sourceLink.referenceText,
      context.module.text,
      ...resolved.mechanics.features.map((entry) => entry.text),
    ]).join('\n\n');
    const attack = resolved.mechanics.attack ? this.cloneData(resolved.mechanics.attack) : null;
    const label = form.customization.name ?? resolved.mechanics.option.name;
    const customization = this.#createActiveFormCustomization(form);
    return this.cloneData({
      formId: form.id,
      label,
      ...(form.portrait ? { portrait: form.portrait } : {}),
      ...customization,
      detail: createOptionCatalogOptionDetail({
        name: label,
        text: referenceText,
        examples: this.#readResolvedExamples(resolved),
        traitBonus: resolved.mechanics.option.traitBonus,
        evasionBonus: this.#createResolvedFormEvasionBonus(resolved.mechanics),
        attack: resolved.mechanics.attack,
        advantages: resolved.mechanics.advantages,
        features: resolved.mechanics.features,
      }),
      traits,
      evasion: this.#derivedDataManager.getDerivedScalarValue(
        CharacterScalarDefinition.COMBAT_EVASION.key,
        PRIMARY_PROFILE_ID,
      ),
      attack,
      advantages: resolved.mechanics.advantages,
      examples: this.#readResolvedExamples(resolved),
      features: resolved.mechanics.features,
      capabilities: context.module.runtimeCapabilities,
      reminders: context.module.runtimeReminders,
      referenceText,
    });
  }

  #createActiveFormCustomization(form: CharacterAlternateFormCustomForm): {
    description?: string; notes?: string; attackDescription?: string;
  } {
    const customization: { description?: string; notes?: string; attackDescription?: string } = {};
    if (form.customization.appearance) customization.description = form.customization.appearance;
    if (form.customization.notes) customization.notes = form.customization.notes;
    if (form.customization.attackDescription) {
      customization.attackDescription = form.customization.attackDescription;
    }
    return customization;
  }

  #isActivationModeOwned(
    mode: ClassFeatureModuleActivationMode,
    module: Extract<ClassFeatureModuleDescriptor, { kind: 'optionCatalog' }>,
  ): boolean {
    if (mode.source.sourceKind === 'classHopeFeature') {
      const classState = this.characterManager.getClassState();
      return classState.primary.classId === mode.source.sourceId;
    }
    return mode.source.sourceKind === module.sourceLink.sourceKind
      && mode.source.sourceId === module.sourceLink.sourceId;
  }

  #resolveAlternateFormMechanics(
    selection: AlternateFormTemplateSelection,
    module: Extract<ClassFeatureModuleDescriptor, { kind: 'optionCatalog' }>,
  ): ResolvedAlternateFormMechanics {
    const option = module.options.find((entry) => entry.id === selection.optionId);
    if (!option || !this.#isOptionActivationSupported(option, module)) {
      throw new Error('The selected alternate form contains unsupported mechanics.');
    }
    if (!option.composition) return this.#resolveFixedTemplateSelection(option, selection);
    const validSelection = option.composition.kind === 'evolved'
      ? this.#isEvolvedPresetValid(selection, option.composition, module.options)
      : this.#isHybridPresetValid(selection, option.composition, module.options);
    if (!validSelection) throw new Error('The selected alternate-form composition is invalid.');
    const components = this.#getEligibleComponentOptions(selection, option.composition, module.options);
    if (!components || components.length !== option.composition.sourceOptionCount) {
      throw new Error('The selected alternate-form composition is invalid.');
    }
    return option.composition.kind === 'evolved'
      ? this.#createEvolvedAlternateFormMechanics(option, components[0])
      : this.#createHybridAlternateFormMechanics(option, components, selection);
  }

  #resolveFixedTemplateSelection(
    option: ClassFeatureModuleOption,
    selection: AlternateFormTemplateSelection,
  ): ResolvedAlternateFormMechanics {
    const hasChoices = selection.componentOptionIds.length > 0
      || selection.advantageIds.length > 0
      || selection.featureSelections.length > 0;
    if (hasChoices) throw new Error('The selected alternate-form template choices are invalid.');
    return this.#createFixedAlternateFormMechanics(option);
  }

  #createFixedAlternateFormMechanics(option: ClassFeatureModuleOption): ResolvedAlternateFormMechanics {
    return {
      option,
      components: [],
      enhancementTemplates: option.enhancements,
      attack: option.attack ?? null,
      advantages: [...option.advantages],
      features: this.cloneData(option.features),
    };
  }

  #createEvolvedAlternateFormMechanics(
    option: ClassFeatureModuleOption,
    component: ClassFeatureModuleOption,
  ): ResolvedAlternateFormMechanics {
    const composition = option.composition;
    if (composition?.kind !== 'evolved') throw new Error('Evolved composition metadata is required.');
    const trait = resolveAlternateFormScalarDefinition(component.traitBonus?.trait ?? component.attack?.trait ?? '');
    if (!trait) throw new Error('The evolved form source trait is unsupported.');
    const enhancementTemplates: ClassFeatureModuleEnhancementTemplate[] = [
      ...component.enhancements,
      this.#createFixedEnhancement(`${option.id}:source-trait`, trait.key, composition.sourceTraitBonus),
      this.#createFixedEnhancement(
        `${option.id}:evasion`,
        CharacterScalarDefinition.COMBAT_EVASION.key,
        composition.evasionBonus,
      ),
    ];
    return {
      option,
      components: [component],
      enhancementTemplates,
      attack: this.#createEvolvedAttack(component.attack ?? null, composition),
      advantages: uniqueStrings(component.advantages),
      features: this.cloneData(component.features),
    };
  }

  #createEvolvedAttack(
    attack: ClassFeatureModuleAttack | null,
    composition: Extract<NonNullable<ClassFeatureModuleOption['composition']>, { kind: 'evolved' }>,
  ): ClassFeatureModuleAttack | null {
    if (!attack) return null;
    const damage = composeDamageExpression(
      attack.damage,
      composition.damageBonus,
      composition.damageDieSteps ?? 0,
      this.#requireEnhancementManager().getEnhancementTemplateCapabilities().dieSizes,
    );
    if (!damage) throw new Error('The evolved form attack damage is unsupported.');
    return { ...this.cloneData(attack), damage };
  }

  #createHybridAlternateFormMechanics(
    option: ClassFeatureModuleOption,
    components: ClassFeatureModuleOption[],
    selection: AlternateFormTemplateSelection,
  ): ResolvedAlternateFormMechanics {
    const selectedFeatures = selection.featureSelections.flatMap((selected) => {
      const component = components.find((entry) => entry.id === selected.componentTemplateId);
      const feature = component?.features.find((entry) => entry.id === selected.featureId);
      return feature ? [feature] : [];
    });
    return {
      option,
      components,
      enhancementTemplates: option.enhancements,
      attack: option.attack ?? null,
      advantages: [...selection.advantageIds],
      features: this.cloneData(selectedFeatures),
    };
  }

  #createFixedEnhancement(
    id: string,
    target: StaticCharacterScalarKey,
    value: number,
  ): ClassFeatureModuleEnhancementTemplate {
    return {
      id,
      duration: { kind: 'persistent' },
      profile: { scope: 'primary' },
      effects: [{
        type: 'modifier',
        target,
        operation: 'add',
        amount: { kind: 'fixed', value },
      }],
    };
  }

  protected onRestCompleted(event: RestCompletedEvent): void {
    if (event.profileId !== PRIMARY_PROFILE_ID) return;
    const runtime = this.characterManager.getPlayState();
    const state = runtime.martialStance;
    if (state?.refocusUsed) {
      this.commitSliceValue({ ...runtime, martialStance: { ...state, refocusUsed: false } });
    }
  }

  protected onCharacterChanged(): void {
    this.#reconcileClassFeatureStateFromEvent();
  }

  protected onPackChanged(): void {
    this.#reconcileClassFeatureStateFromEvent();
  }

  protected onDerivedDataRequestsChanged(): void {
    this.#reconcileScalarStepRequestBatches();
  }

  #getAlternateFormContext(moduleId: string): AlternateFormContext | null {
    const runtime = this.characterManager.getPlayState();
    const moduleState = runtime.moduleStates.find((entry) => entry.id === moduleId && entry.kind === 'alternateForm');
    if (!moduleState) return null;
    const module = this.#resolveClassFeatureModules()
      .find((entry): entry is Extract<ClassFeatureModuleDescriptor, { kind: 'optionCatalog' }> => (
        entry.id === moduleId && entry.kind === 'optionCatalog'
      ));
    const activeMode = runtime.activeModes.find((entry) => (
      entry.kind === 'alternateForm' && entry.moduleId === moduleId
    )) ?? null;
    return module ? { moduleState, activeMode, module } : null;
  }

  #requireStoredActivationContext(
    active: CharacterPlayActiveMode,
    runtime: CharacterPlayState,
  ): AlternateFormActivationContext {
    const { moduleState, module, form, resolvedForm } = this.#requireStoredAlternateForm(active, runtime);
    const mode = this.#requireOwnedActivationMode(module, active.activationModeId);
    const selectedScalarKey = mode.input
      ? active.inputSelections.find((entry) => entry.inputId === mode.input?.id)?.scalarKey
      : undefined;
    this.#requireActivationInput(mode, selectedScalarKey);
    return {
      moduleState,
      activeMode: active,
      module,
      form,
      resolvedForm,
      mode,
      ...(selectedScalarKey ? { selectedScalarKey } : {}),
    };
  }

  #requireStoredAlternateForm(
    active: CharacterPlayActiveMode,
    runtime: CharacterPlayState,
  ): Pick<AlternateFormActivationContext, 'moduleState' | 'module' | 'form' | 'resolvedForm'> {
    const moduleState = runtime.moduleStates.find((entry) => entry.id === active.moduleId);
    const module = this.#getRuntimeModeModules().find((entry) => entry.id === active.moduleId);
    const form = moduleState?.savedAlternateForms.find((entry) => entry.id === active.savedAlternateFormId);
    const resolvedForm = form && module ? this.#resolveSavedAlternateForm(form, module) : null;
    if (!moduleState || !module || !form || !resolvedForm) {
      throw new Error('Stored alternate-form mode is unavailable.');
    }
    return { moduleState, module, form, resolvedForm };
  }

  #hasExactKeys(record: Record<string, unknown>, keys: readonly string[], optional: readonly string[] = []): boolean {
    const allowed = new Set(keys);
    const optionalKeys = new Set(optional);
    return Object.keys(record).every((key) => allowed.has(key))
      && keys.every((key) => optionalKeys.has(key) || key in record);
  }

  #normalizeTemplateSelection(input: AlternateFormTemplateCloneInput): AlternateFormTemplateSelection | null {
    const normalized = createCustomFormFromTemplateSelection(input);
    if (!normalized) return null;
    return {
      optionId: normalized.templateId,
      componentOptionIds: normalized.composition?.componentTemplateIds ?? [],
      advantageIds: normalized.composition?.advantageIds ?? [],
      featureSelections: normalized.composition?.featureSelections ?? [],
    };
  }

  #resolveSavedAlternateForm(
    form: AlternateFormCustomFormInput | CharacterAlternateFormCustomForm,
    module: Extract<ClassFeatureModuleDescriptor, { kind: 'optionCatalog' }>,
    requireTier = true,
  ): ResolvedSavedAlternateForm | null {
    const normalized = this.#normalizeSavedAlternateForm(form);
    if (!normalized) return null;
    const selection = this.#createSavedFormSelection(normalized);
    return this.#tryResolveSavedAlternateForm(selection, module, requireTier);
  }

  #normalizeSavedAlternateForm(
    form: AlternateFormCustomFormInput | CharacterAlternateFormCustomForm,
  ): AlternateFormCustomFormInput | CharacterAlternateFormCustomForm | null {
    if (!('id' in form)) return normalizeAlternateFormCustomFormInput(form);
    return this.#isStoredCustomFormValid(form) ? form : null;
  }

  #createSavedFormSelection(
    form: AlternateFormCustomFormInput | CharacterAlternateFormCustomForm,
  ): AlternateFormTemplateSelection {
    return {
      optionId: form.templateId,
      componentOptionIds: form.composition?.componentTemplateIds ?? [],
      advantageIds: form.composition?.advantageIds ?? [],
      featureSelections: form.composition?.featureSelections ?? [],
    };
  }

  #tryResolveSavedAlternateForm(
    selection: AlternateFormTemplateSelection,
    module: Extract<ClassFeatureModuleDescriptor, { kind: 'optionCatalog' }>,
    requireTier: boolean,
  ): ResolvedSavedAlternateForm | null {
    try {
      const mechanics = this.#resolveAlternateFormMechanics(selection, module);
      if (requireTier && !this.#isOptionTierAvailable(mechanics.option)) return null;
      return { mechanics, selection };
    } catch {
      return null;
    }
  }

  #readResolvedAdditionalCosts(resolved: ResolvedSavedAlternateForm): ClassFeatureModuleActivationCost[] {
    const composition = resolved.mechanics.option.composition;
    return composition?.kind === 'hybrid' ? this.cloneData(composition.additionalActivationCosts) : [];
  }

  #readResolvedExamples(resolved: ResolvedSavedAlternateForm): string[] {
    const source = resolved.mechanics.components.length > 0
      ? resolved.mechanics.components.flatMap((entry) => entry.examples)
      : resolved.mechanics.option.examples;
    return uniqueStrings(source);
  }

  #sumResolvedFixedEnhancements(
    mechanics: ResolvedAlternateFormMechanics,
    target: StaticCharacterScalarKey,
  ): number {
    return mechanics.enhancementTemplates.flatMap((template) => template.effects).reduce((total, effect) => (
      effect.type === 'modifier' && effect.target === target && effect.operation === 'add'
      && effect.amount.kind === 'fixed'
        ? total + effect.amount.value
        : total
    ), 0);
  }

  #createResolvedFormTrait(mechanics: ResolvedAlternateFormMechanics): { key: StaticCharacterScalarKey; bonus: number } | null {
    const candidate = this.#readResolvedFormTraitCandidate(mechanics);
    const definition = resolveAlternateFormScalarDefinition(candidate);
    if (!definition) return null;
    const fixed = this.#sumResolvedFixedEnhancements(mechanics, definition.key);
    const bonus = this.#readResolvedFormTraitBonus(mechanics, fixed);
    return bonus ? { key: definition.key, bonus } : null;
  }

  #readResolvedFormTraitCandidate(mechanics: ResolvedAlternateFormMechanics): string {
    if (mechanics.option.traitBonus?.trait) return mechanics.option.traitBonus.trait;
    if (mechanics.components[0]?.traitBonus?.trait) return mechanics.components[0].traitBonus.trait;
    return mechanics.attack?.trait ?? '';
  }

  #readResolvedFormTraitBonus(mechanics: ResolvedAlternateFormMechanics, fixed: number): number {
    if (fixed) return fixed;
    if (mechanics.option.traitBonus?.value) return mechanics.option.traitBonus.value;
    return mechanics.components[0]?.traitBonus?.value ?? 0;
  }

  #createResolvedFormEvasionBonus(mechanics: ResolvedAlternateFormMechanics): number {
    return this.#sumResolvedFixedEnhancements(
      mechanics,
      CharacterScalarDefinition.COMBAT_EVASION.key,
    ) || mechanics.option.evasionBonus || mechanics.components[0]?.evasionBonus || 0;
  }

  #createResolvedFormDetail(label: string, resolved: ResolvedSavedAlternateForm) {
    return createOptionCatalogOptionDetail({
      name: label,
      text: resolved.mechanics.option.text,
      examples: this.#readResolvedExamples(resolved),
      traitBonus: this.#createResolvedFormTrait(resolved.mechanics)
        ? {
            trait: CharacterScalarDefinition.fromKey(
              this.#createResolvedFormTrait(resolved.mechanics)!.key,
            ).displayName,
            value: this.#createResolvedFormTrait(resolved.mechanics)!.bonus,
          }
        : undefined,
      evasionBonus: this.#createResolvedFormEvasionBonus(resolved.mechanics),
      attack: resolved.mechanics.attack,
      advantages: resolved.mechanics.advantages,
      features: resolved.mechanics.features,
    });
  }

  #isStoredCustomFormValid(form: CharacterAlternateFormCustomForm): boolean {
    return isStoredAlternateFormCustomFormValid(form);
  }

  #getAlternateFormDieSizes(): readonly number[] {
    return this.#requireEnhancementManager().getEnhancementTemplateCapabilities().dieSizes;
  }

  #isOptionTierAvailable(option: ClassFeatureModuleOption): boolean {
    const tier = option.tier ?? 1;
    return tier <= this.#levelingManager.getCurrentTier();
  }

  #getEligibleComponentOptions(
    selection: AlternateFormTemplateSelection,
    composition: NonNullable<ClassFeatureModuleOption['composition']>,
    options: ClassFeatureModuleOption[],
  ): ClassFeatureModuleOption[] | null {
    const eligibleTiers = composition.eligibleSourceTiers;
    const selected = selection.componentOptionIds.map((id) => options.find((option) => option.id === id));
    if (selected.some((option) => !option)) return null;
    const records = selected as ClassFeatureModuleOption[];
    return records.every((option) => (
      option.kind !== 'evolved' && option.kind !== 'hybrid'
      && eligibleTiers.includes(option.tier ?? 1)
      && this.#isOptionTierAvailable(option)
    )) ? records : null;
  }

  #isEvolvedPresetValid(
    selection: AlternateFormTemplateSelection,
    composition: Extract<NonNullable<ClassFeatureModuleOption['composition']>, { kind: 'evolved' }>,
    options: ClassFeatureModuleOption[],
  ): boolean {
    return selection.componentOptionIds.length === composition.sourceOptionCount
      && Boolean(this.#getEligibleComponentOptions(selection, composition, options))
      && selection.advantageIds.length === 0
      && selection.featureSelections.length === 0;
  }

  #isHybridPresetValid(
    selection: AlternateFormTemplateSelection,
    composition: NonNullable<ClassFeatureModuleOption['composition']>,
    options: ClassFeatureModuleOption[],
  ): boolean {
    if (composition.kind !== 'hybrid') return false;
    const components = this.#getEligibleComponentOptions(selection, composition, options);
    if (!components || components.length !== composition.sourceOptionCount) return false;
    const availableAdvantages = new Set(components.flatMap((option) => option.advantages));
    const availableFeatures = new Set(components.flatMap((option) => option.features.map(
      (feature) => `${option.id}\u0000${feature.id}`,
    )));
    return selection.advantageIds.length === composition.advantageCount
      && selection.advantageIds.every((id) => availableAdvantages.has(id))
      && selection.featureSelections.length === composition.featureCount
      && selection.featureSelections.every((entry) => (
        availableFeatures.has(`${entry.componentTemplateId}\u0000${entry.featureId}`)
      ));
  }

  #createCustomFormReadModel(
    form: CharacterAlternateFormCustomForm,
    module: Extract<ClassFeatureModuleDescriptor, { kind: 'optionCatalog' }>,
  ): AlternateFormCustomFormReadModel {
    const resolved = this.#resolveSavedAlternateForm(form, module, false);
    const option = module.options.find((entry) => entry.id === form.templateId);
    const tier = option?.tier ?? null;
    const tierAvailable = option ? this.#isOptionTierAvailable(option) : false;
    const available = Boolean(resolved && tierAvailable);
    const unavailableReason = this.#readCustomFormUnavailableReason(option, resolved, tier);
    const label = this.#readCustomFormLabel(form, option);
    const presentation = this.#createCustomFormMechanicsPresentation(label, resolved);
    return {
      ...this.cloneData(form),
      categoryLabel: this.#readCustomFormCategoryLabel(option),
      tier,
      ...presentation,
      available,
      ...(unavailableReason ? { unavailableReason } : {}),
    };
  }

  #readCustomFormLabel(
    form: CharacterAlternateFormCustomForm,
    option: ClassFeatureModuleOption | undefined,
  ): string {
    if (form.customization.name) return form.customization.name;
    return option?.name ?? 'Saved Form';
  }

  #readCustomFormCategoryLabel(option: ClassFeatureModuleOption | undefined): string {
    return option?.name ?? 'Missing template';
  }

  #createCustomFormMechanicsPresentation(
    label: string,
    resolved: ResolvedSavedAlternateForm | null,
  ): Pick<AlternateFormCustomFormReadModel, 'detail' | 'attack'> {
    if (!resolved) return { detail: null, attack: null };
    return {
      detail: this.#createResolvedFormDetail(label, resolved),
      attack: resolved.mechanics.attack ? this.cloneData(resolved.mechanics.attack) : null,
    };
  }

  #readCustomFormUnavailableReason(
    option: ClassFeatureModuleOption | undefined,
    resolved: ResolvedSavedAlternateForm | null,
    tier: number | null,
  ): string | undefined {
    if (!option) return 'The referenced pack template is missing.';
    if (!this.#isOptionTierAvailable(option)) return `Requires Tier ${tier}.`;
    return resolved ? undefined : 'The saved form configuration is invalid.';
  }

  #createFormId(forms: CharacterAlternateFormCustomForm[]): string {
    const ids = new Set(forms.map((form) => form.id));
    let index = forms.length + 1;
    while (ids.has(`alternate-form:${index}`)) index += 1;
    return `alternate-form:${index}`;
  }

  #updateAlternateForms(
    moduleState: CharacterPlayModuleState,
    forms: CharacterAlternateFormCustomForm[],
  ): CharacterPlayModuleState | null {
    const currentRuntime = this.characterManager.getPlayState();
    const current = currentRuntime.moduleStates.find((entry) => entry.id === moduleState.id);
    if (!current) return null;
    const updated = { ...current, savedAlternateForms: forms };
    const nextRuntime = {
      ...currentRuntime,
      moduleStates: currentRuntime.moduleStates.map((entry) => entry.id === current.id ? updated : entry),
    };
    if (!this.structuralEqual(nextRuntime, currentRuntime)) this.commitSliceValue(nextRuntime);
    return this.cloneData(updated);
  }

  #updateRuntimeProfile(
    profileId: string,
    updater: (profile: CharacterProfile) => CharacterProfile,
  ): CharacterProfile | null {
    const currentRuntime = this.characterManager.getPlayState();
    const currentProfile = currentRuntime.profiles.find((profile) => profile.id === profileId);
    if (!currentProfile) {
      return null;
    }

    const updatedProfile = updater(currentProfile);
    const nextRuntime = {
      ...currentRuntime,
      profiles: currentRuntime.profiles.map((profile) => (
        profile.id === profileId ? updatedProfile : profile
      )),
    };

    if (!this.structuralEqual(nextRuntime, currentRuntime)) {
      this.commitSliceValue(nextRuntime);
    }

    return this.cloneData(updatedProfile);
  }

  #reconcileClassFeatureStateFromEvent(): void {
    if (!this.#isReconciling) {
      this.reconcileClassFeatureState();
      this.#reconcileScalarStepRequestBatches();
    }
  }

  #reconcileScalarStepRequestBatches(): void {
    if (!this.#enhancementManager || this.#isReconcilingScalarSteps) return;
    this.#isReconcilingScalarSteps = true;
    try {
      this.#enhancementManager.reconcileScalarStepRequestBatches(
        this.#getScalarStepBatchContexts().map((context) => context.definition),
      );
    } finally {
      this.#isReconcilingScalarSteps = false;
    }
  }

  #getActiveProfileSources(): ActiveProfileSource[] {
    return this.#resolveClassFeatureModules().flatMap((module) => {
      if (!module.profile) return [];
      const source = this.#getProfileSourceOwner(module);
      return [{
        profileId: module.id,
        profileKind: module.profile.profileKind,
        label: module.profile.defaultLabel,
        ...source,
        module,
      }];
    });
  }

  #getProfileSourceOwner(
    module: ClassFeatureModuleDescriptor,
  ): Pick<ActiveProfileSource, 'sourceKind' | 'sourceId'> {
    if (module.sourceOwnership === 'acquiredSubclassCard') {
      return { sourceKind: module.sourceLink.sourceKind, sourceId: module.sourceLink.sourceId };
    }
    const classState = this.characterManager.getClassState();
    const slot = module.sourceOwnership === 'primary' ? classState.primary : classState.secondary;
    if (module.sourceLink.sourceKind === 'classFeature' && slot.classId) {
      return { sourceKind: 'class', sourceId: slot.classId };
    }
    if (slot.subclassId) return { sourceKind: 'subclass', sourceId: slot.subclassId };
    return { sourceKind: module.sourceLink.sourceKind, sourceId: module.sourceLink.sourceId };
  }

  #createRuntimeProfile(source: ActiveProfileSource): CharacterProfile {
    const baseValues = this.#createProfileBaseValues(source.module);

    return {
      id: source.profileId,
      kind: source.profileKind,
      ...(source.label ? { label: source.label } : {}),
      sourceSectionId: source.profileId,
      baseValues,
      playState: createDefaultPlayState(),
      progression: createDefaultProgression(),
    };
  }

  #createProfileBaseValues(module: ClassFeatureModuleDescriptor): CharacterSingletonBaseValues {
    const declaredBaseValues = new Map(Object.entries(module.profile?.baseValues ?? {}));
    return Object.fromEntries(
      CHARACTER_SINGLETON_SCALAR_DEFINITIONS.map((definition) => [
        definition.key,
        declaredBaseValues.get(definition.key) ?? 0,
      ]),
    ) as CharacterSingletonBaseValues;
  }

  #refreshRuntimeProfile(
    profile: CharacterProfile,
    source: ActiveProfileSource,
  ): CharacterProfile {
    if (profile.kind !== source.profileKind || profile.sourceSectionId !== source.profileId) {
      return this.#createRuntimeProfile(source);
    }
    const { label: _label, ...profileWithoutLabel } = profile;
    return {
      ...profileWithoutLabel,
      kind: source.profileKind,
      ...(source.label ? { label: source.label } : {}),
      baseValues: Object.freeze({
        ...profile.baseValues,
        ...(source.module.profile?.baseValues ?? {}),
      }) as CharacterSingletonBaseValues,
    };
  }

  #createSetupState(
    profile: CharacterProfile,
    source: ActiveProfileSource,
  ): ClassFeatureProfileSetupState {
    const sectionKind = source.module.kind;
    const setupValues = normalizeStringRecord(profile.progression.setupValues);
    const setupFields = this.#getSetupFields(source.module, setupValues);
    const scalarStepRequests = this.#createScalarStepRequestStates(profile.id);
    const requiredFieldsComplete = setupFields.every((field) => (
      !field.required || field.value.trim().length > 0
    ));
    const sectionName = source.module.name;

    return {
      profileId: profile.id,
      profileKind: profile.kind,
      externalSectionId: source.profileId,
      sourceKind: source.sourceKind,
      sourceId: source.sourceId,
      sourceOwnership: source.module.sourceOwnership,
      sectionKind,
      ...(sectionName ? { sectionName } : {}),
      ...(profile.label ? { label: profile.label } : {}),
      setupComplete: requiredFieldsComplete
        && scalarStepRequests.every((request) => request.status === 'resolved'),
      setupValues,
      setupFields,
      scalarStepRequests,
    };
  }

  #createScalarStepRequestStates(
    profileId: string,
    draftChoices: readonly ScalarStepRequestChoiceInput[] = [],
  ): ClassFeatureScalarStepRequestState[] {
    const enhancementManager = this.#enhancementManager;
    if (!enhancementManager) return [];
    return this.#getScalarStepBatchContexts(profileId).flatMap(({ definition, option }) => (
      definition.requestIds.flatMap((requestId, index) => {
        const preview = enhancementManager.getScalarStepRequestPreview(definition, requestId, draftChoices);
        return preview ? [{
          ...preview,
          label: `${option.name} ${index + 1}`,
          inputLabel: option.choice?.input.label ?? option.name,
        }] : [];
      })
    ));
  }

  #validateProfileScalarStepChoices(
    profileId: string,
    inputs: unknown,
    requireComplete: boolean,
  ): ScalarStepRequestChoiceInput[] {
    if (!Array.isArray(inputs)) throw new Error('Class Feature scalar-step choices are invalid.');
    const contexts = this.#getScalarStepBatchContexts(profileId);
    const choicesByRequestId = new Map(contexts.flatMap(({ definition }) => (
      definition.requestIds.map((requestId) => [
        requestId,
        new Set(definition.choices.map((choice) => choice.id)),
      ] as const)
    )));
    const selectedRequestIds = new Set<string>();
    const choices = inputs.map((input) => {
      if (!isRecord(input) || Object.keys(input).length !== 2
        || typeof input.requestId !== 'string' || !input.requestId
        || typeof input.choiceId !== 'string' || !input.choiceId) {
        throw new Error('Class Feature scalar-step choice is invalid.');
      }
      const availableChoices = choicesByRequestId.get(input.requestId);
      if (!availableChoices) throw new Error(`Class Feature scalar-step request is unavailable: ${input.requestId}`);
      if (!availableChoices.has(input.choiceId)) {
        throw new Error(`Class Feature scalar-step choice is unavailable: ${input.choiceId}`);
      }
      if (selectedRequestIds.has(input.requestId)) {
        throw new Error(`Class Feature scalar-step request is duplicated: ${input.requestId}`);
      }
      selectedRequestIds.add(input.requestId);
      return { requestId: input.requestId, choiceId: input.choiceId };
    });
    if (requireComplete && choices.length !== choicesByRequestId.size) {
      throw new Error('Class Feature profile setup requires one choice for every scalar-step request.');
    }
    return choices;
  }

  #getScalarStepBatchContexts(profileId?: string): ScalarStepBatchContext[] {
    const enhancementManager = this.#enhancementManager;
    if (!enhancementManager) return [];
    const requests = enhancementManager.getSnapshot().requests;
    return this.#getActiveProfileSources().flatMap((source) => {
      const module = source.module;
      if (module.kind !== 'subsystemSheet' || (profileId && source.profileId !== profileId)) return [];
      return module.levelUpOptions.flatMap((option): ScalarStepBatchContext[] => {
        if (!option.choice) return [];
        const requestIds = requests.filter((request) => (
          request.profileId === source.profileId
          && request.optionId === option.id
          && request.requestKind === 'scalar-step'
          && request.targetDomain === 'scalars'
        )).sort((left, right) => (
          (left.boxId ?? left.id).localeCompare(right.boxId ?? right.id) || left.id.localeCompare(right.id)
        )).map((request) => request.id);
        if (requestIds.length === 0) return [];
        return [{
          option,
          definition: {
            source: {
              sourceKind: module.sourceLink.sourceKind,
              sourceId: module.sourceLink.sourceId,
            },
            profileId: source.profileId,
            optionId: option.id,
            requestIds,
            choices: option.choice.options.map((choice) => {
              const catalog = module.valueCatalogs.find((entry) => (
                entry.id === choice.resolution.catalogId
              ));
              if (!catalog) throw new Error(`Scalar-step catalog is unavailable: ${choice.resolution.catalogId}`);
              return {
                id: choice.id,
                label: choice.label,
                target: choice.resolution.target,
                catalogId: choice.resolution.catalogId,
                direction: choice.resolution.direction,
                catalogValues: this.cloneData(catalog.values),
              };
            }),
          },
        }];
      });
    });
  }

  #getSetupFields(
    module: ClassFeatureModuleDescriptor,
    setupValues: Record<string, string>,
  ): ClassFeatureProfileSetupFieldState[] {
    if (module.kind !== 'subsystemSheet') return [];

    const fields = this.#createBaseSetupFields(module, setupValues);
    fields.push(...this.#createReadOnlyProfileFields(module));

    return fields;
  }

  #createBaseSetupFields(
    module: Extract<ClassFeatureModuleDescriptor, { kind: 'subsystemSheet' }>,
    setupValues: Record<string, string>,
  ): ClassFeatureProfileSetupFieldState[] {
    return module.setupFields.map((field) => ({
      ...field,
      value: setupValues[field.id] ?? '',
    }));
  }

  #createReadOnlyProfileFields(
    module: Extract<ClassFeatureModuleDescriptor, { kind: 'subsystemSheet' }>,
  ): ClassFeatureProfileSetupFieldState[] {
    return Object.entries(module.profile.baseValues).flatMap(([key, value]) => {
      const definition = CharacterScalarDefinition.tryFromKey(key);
      if (!definition?.isSingleton() || typeof value !== 'number') return [];
      const catalogId = module.levelUpOptions
        .flatMap((option) => option.choice?.options ?? [])
        .find((option) => option.resolution.target === definition.key)?.resolution.catalogId;
      const catalogValue = module.valueCatalogs
        .find((catalog) => catalog.id === catalogId)
        ?.values.find((entry) => entry.value === value)?.label;
      return [{
        id: `fixed:${definition.key}`,
        label: definition.displayName,
        inputKind: 'text' as const,
        value: catalogValue ?? String(value),
        required: false,
        options: [],
        readOnly: true,
      }];
    });
  }

}
