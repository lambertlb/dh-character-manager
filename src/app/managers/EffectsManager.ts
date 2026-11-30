import type {
  AppEventBus,
  CharacterTraitId,
  FeatureActionEnhancementAmount,
  IClassManager,
  AppliedEnhancementAmount,
  CharacterClassState,
  CharacterCustomEffect,
  CharacterFeatureActionActivation,
  CharacterFeatureActionUse,
  CharacterPlayState,
  CharacterScalarKey,
  ContributionDuration,
  DerivedDataEnhancementTemplateSource,
  EnhancementContributionInput,
  EnhancementEntry,
  EnhancementTemplateAmount,
  ICustomContentManager,
  ICharacterStorageManager,
  IDerivedDataManager,
  IDomainCardsManager,
  IEnhancementManager,
  IPackManager,
  IEffectsManager,
  ILevelingManager,
  IClassFeatureManager,
  ExperiencesManager as IExperiencesManager,
  PersistedEnhancementContribution,
  EffectActiveSummaryRow,
  EffectAvailableRow,
  EffectsActiveSummaryReadModel,
  EffectsAvailableReadModel,
  EffectsConditionPackReadModelEntry,
  FeatureActionActivationInput,
  FeatureActionDefinition,
  FeatureActionExpirationKind,
  FeatureActionIdentity,
  FeatureActionOption,
  FeatureActionOutcome,
  FeatureActionRechargeKind,
  FeatureActionReadModel,
  FeatureActionsReadModel,
  RestCompletedEvent,
  RestKind,
  ScalarEnhancementOperation,
  StaticCharacterScalarKey,
  CharacterProfileCounterKey,
} from '../types.ts';

import { assertSpellcastTraitAction, hasSpellcastTraitAmount } from '../enhancements/featureActionCodec.ts';
import { humanizeLabel } from '../readModelParsing.ts';
import { CharacterScalarDefinition } from '../scalars/scalarDefinitions.generated.ts';
import { BaseManager, isRecord } from './BaseManager.ts';

type EffectsEnhancementBoundary = Pick<
  IEnhancementManager,
  | 'getSnapshot'
  | 'getContributionsBySource'
  | 'createContributionsFromEnhancementRecords'
  | 'reconcileSourceContributions'
  | 'removeRequestsAndContributionsBySource'
>;

interface EffectsManagerOptions {
  eventBus?: AppEventBus;
  packManager: Pick<IPackManager, 'getEffectsPackReadModel' | 'getClassPackReadModel' | 'getEnhancementProvenanceReadModel' | 'isPackLoaded'>;
  customContentManager: Pick<ICustomContentManager, 'getCustomEffects'>;
  characterManager?: Pick<ICharacterStorageManager, 'getPlayState' | 'getClassState' | 'getAdvancementState' | 'replacePlayState'>;
  experiencesManager?: Pick<IExperiencesManager, 'listExperiences'>;
  domainCardsManager?: Pick<IDomainCardsManager, 'getActiveSubclassCardDetails'>;
  domainActionSource?: Pick<IDomainCardsManager, 'getActiveDomainActionSources'>;
  spellcastTraitSource?: Pick<IClassManager, 'getSelectedSpellcastTraits'>;
  derivedDataManager?: Pick<IDerivedDataManager, 'getSnapshot'>;
  enhancementManager: EffectsEnhancementBoundary;
  levelingManager?: Pick<ILevelingManager, 'getSelectedSubsystemRuntimeActionSources'>;
  classFeatureManager?: Pick<IClassFeatureManager, 'getPrimaryProfilePlayState' | 'getAttachedProfileReadModels' | 'updateProfileCounter'>;
}

interface OwnedFeatureAction {
  identity: FeatureActionIdentity;
  featureId: string;
  definition: FeatureActionDefinition;
}

interface EffectContributionSource {
  sourceKind: string;
  sourceIds: string[];
}

interface FeatureActionContributionContext {
  duration?: ContributionDuration;
  name: string;
  source: string;
}

function resolveActiveSummaryName(
  featureAction: FeatureActionContributionContext | null,
  provenance: { name: string } | null,
  fallback: string,
): string {
  if (featureAction) return featureAction.name;
  if (provenance) return provenance.name;
  return fallback;
}

function resolveActiveSummarySource(
  featureAction: FeatureActionContributionContext | null,
  provenance: { source: string } | null,
  fallback: string,
): string {
  if (featureAction) return featureAction.source;
  if (provenance) return provenance.source;
  return fallback;
}

interface ManualEffectPolicy {
  id: string;
  commandTarget: StaticCharacterScalarKey;
  contributionTargets: readonly StaticCharacterScalarKey[];
  label?: string;
}

interface CustomEffectContributionDisplay {
  target: CharacterScalarKey | null;
  operation: ScalarEnhancementOperation;
  amount: EnhancementTemplateAmount;
  duration: ContributionDuration;
}

const PRIMARY_PROFILE_ID = 'primary';
const DAMAGE_THRESHOLD_SOURCE_ID = 'manual:combat.damage_threshold_bonus';
const RUNTIME_FEATURE_ACTION_SOURCE_KIND = 'runtime-feature-action';

const RUNTIME_ACTION_CONTRIBUTION_DURATIONS: Readonly<Record<
  FeatureActionExpirationKind,
  ContributionDuration
>> = {
  manual: 'until_removed',
  scene: 'until_short_rest',
  next_rest: 'until_short_rest',
  next_long_rest: 'until_long_rest',
};

const RUNTIME_ACTION_EXPIRATION_RESTS: Readonly<Record<
  FeatureActionExpirationKind,
  readonly RestKind[]
>> = {
  manual: [],
  scene: ['short', 'long'],
  next_rest: ['short', 'long'],
  next_long_rest: ['long'],
};

const RUNTIME_ACTION_RECHARGE_RESTS: Readonly<Record<
  FeatureActionRechargeKind,
  readonly RestKind[]
>> = {
  short_rest: ['short'],
  long_rest: ['long'],
  next_rest: ['short', 'long'],
};

function runtimeFeatureActionIdentityKey(identity: FeatureActionIdentity): string {
  return JSON.stringify([identity.sourceKind, identity.sourceId, identity.actionId, identity.profileId]);
}

function runtimeFeatureActionContributionSourceId(identity: FeatureActionIdentity): string {
  return [
    identity.sourceKind,
    identity.sourceId,
    identity.actionId,
    identity.profileId,
  ].map((value) => encodeURIComponent(value)).join(':');
}

function singleTargetPolicy(
  definition: CharacterScalarDefinition<'singleton'>,
  label?: string,
): ManualEffectPolicy {
  return {
    id: `manual:${definition.key}`,
    commandTarget: definition.key,
    contributionTargets: [definition.key],
    ...(label ? { label } : {}),
  };
}

const MANUAL_EFFECT_POLICIES: readonly ManualEffectPolicy[] = [
  singleTargetPolicy(CharacterScalarDefinition.TRAIT_AGILITY),
  singleTargetPolicy(CharacterScalarDefinition.TRAIT_STRENGTH),
  singleTargetPolicy(CharacterScalarDefinition.TRAIT_FINESSE),
  singleTargetPolicy(CharacterScalarDefinition.TRAIT_INSTINCT),
  singleTargetPolicy(CharacterScalarDefinition.TRAIT_PRESENCE),
  singleTargetPolicy(CharacterScalarDefinition.TRAIT_KNOWLEDGE),
  singleTargetPolicy(CharacterScalarDefinition.COMBAT_EVASION),
  singleTargetPolicy(CharacterScalarDefinition.COMBAT_ARMOR_SCORE),
  {
    id: DAMAGE_THRESHOLD_SOURCE_ID,
    commandTarget: CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key,
    contributionTargets: [
      CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key,
      CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD.key,
    ],
    label: 'Damage Threshold Bonus',
  },
  singleTargetPolicy(CharacterScalarDefinition.COMBAT_ATTACK_ROLL),
  singleTargetPolicy(CharacterScalarDefinition.COMBAT_SPELLCAST),
  singleTargetPolicy(CharacterScalarDefinition.COMBAT_DAMAGE),
  singleTargetPolicy(CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS, 'Max Hit Point Slots'),
  singleTargetPolicy(CharacterScalarDefinition.RESOURCE_MAX_STRESS, 'Max Stress Slots'),
  singleTargetPolicy(CharacterScalarDefinition.RESOURCE_MAX_HOPE, 'Max Hope Slots'),
  singleTargetPolicy(CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS, 'Max Armor Slots'),
];

const MANUAL_EFFECT_POLICY_BY_TARGET = new Map<CharacterScalarKey, ManualEffectPolicy>(
  MANUAL_EFFECT_POLICIES.map((policy) => [policy.commandTarget, policy]),
);

const SOURCE_CLEARING_BEHAVIOR: Readonly<Record<string, string>> = {
  equipment: 'Clear through equipment workflow',
  item: 'Clear through item workflow',
  rest: 'Clear through rest workflow',
  advancement: 'Clear through Leveling',
  class: 'Clear through Class',
  card: 'Clear through Domains/Cards',
};

function fixedAmount(value: number): AppliedEnhancementAmount {
  return { kind: 'fixed', value };
}

function getTargetLabel(target: CharacterScalarKey | null): string {
  if (!target) {
    return '';
  }
  return CharacterScalarDefinition.tryFromKey(target)?.displayName ?? humanizeLabel(target);
}

function getTemplateTargetLabel(target: unknown): string {
  if (typeof target === 'string') {
    return CharacterScalarDefinition.tryFromKey(target)?.displayName ?? humanizeLabel(target);
  }
  if (target && typeof target === 'object' && 'kind' in target && target.kind === 'selected_target') {
    return 'Selected Target';
  }
  return '';
}

function getScalarTemplateTarget(target: unknown): CharacterScalarKey | null {
  if (typeof target !== 'string') {
    return null;
  }
  const definition = CharacterScalarDefinition.tryFromKey(target);
  return definition?.isSingleton() ? definition.key : null;
}

function isContributionDuration(value: unknown): value is ContributionDuration {
  return value === 'permanent'
    || value === 'until_short_rest'
    || value === 'until_long_rest'
    || value === 'until_removed'
    || value === 'conditional';
}

function isScalarContribution(entry: EnhancementEntry): entry is PersistedEnhancementContribution {
  return 'target' in entry
    && typeof entry.target === 'string'
    && 'operation' in entry
    && typeof entry.operation === 'string'
    && 'amount' in entry
    && entry.amount?.kind === 'fixed';
}

function getFirstCustomEffectContribution(
  effect: CharacterCustomEffect,
): CustomEffectContributionDisplay | null {
  for (const enhancement of effect.enhancements ?? []) {
    const duration = isContributionDuration(enhancement.duration.kind) ? enhancement.duration.kind : null;
    const enhancementEffect = enhancement.effects[0];
    if (duration && enhancementEffect) {
      return {
        target: getScalarTemplateTarget(enhancementEffect.target),
        operation: enhancementEffect.operation,
        amount: enhancementEffect.amount,
        duration,
      };
    }
  }
  return null;
}

function getDurationFromEnhancement(effect: CharacterCustomEffect): ContributionDuration | null {
  const duration = effect.enhancements?.[0]?.duration.kind;
  return isContributionDuration(duration) ? duration : null;
}

function getCustomContributionTarget(
  contribution: CustomEffectContributionDisplay | null,
): CharacterScalarKey | null {
  return contribution ? contribution.target : null;
}

function getCustomContributionOperation(
  contribution: CustomEffectContributionDisplay | null,
): ScalarEnhancementOperation | null {
  return contribution ? contribution.operation : null;
}

function getCustomContributionAmount(
  contribution: CustomEffectContributionDisplay | null,
): EnhancementTemplateAmount | null {
  return contribution ? contribution.amount : null;
}

function getCustomContributionDuration(
  effect: CharacterCustomEffect,
  contribution: CustomEffectContributionDisplay | null,
): ContributionDuration | null {
  return contribution ? contribution.duration : getDurationFromEnhancement(effect);
}

function formatAmount(
  operation: ScalarEnhancementOperation,
  amount: EnhancementTemplateAmount,
): string {
  const prefix = operation === 'subtract' ? '-' : '+';
  if (amount.kind === 'dice') {
    return `${prefix}${amount.count}d${amount.dieSize}`;
  }
  if (amount.kind === 'scalar_lookup') {
    return `${prefix}{${getTargetLabel(amount.target)}}`;
  }
  const value = operation === 'subtract' ? -amount.value : amount.value;
  return `${value >= 0 ? '+' : ''}${value}`;
}

function getCustomEffectDetails(effect: CharacterCustomEffect): string | undefined {
  const details = [
    effect.description,
    ...((effect.enhancements ?? []).flatMap((enhancement) => [
      enhancement.sourceText,
      ...enhancement.effects.map((enhancementEffect) => (
        `${formatAmount(enhancementEffect.operation, enhancementEffect.amount)} ${getTemplateTargetLabel(enhancementEffect.target)}`
      )),
    ])),
  ].filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);
  return details.length > 0 ? details.join(' ') : undefined;
}

function getConditionSource(
  condition: EffectsConditionPackReadModelEntry,
): EffectContributionSource {
  return { sourceKind: 'condition', sourceIds: [condition.id] };
}

function getCustomEffectSource(effect: CharacterCustomEffect): EffectContributionSource {
  return {
    sourceKind: effect.sourceKind ?? 'custom-content',
    sourceIds: Array.from(new Set([effect.id, effect.sourceId].filter((sourceId): sourceId is string => (
      typeof sourceId === 'string' && sourceId.trim().length > 0
    )))),
  };
}

function compareRowsByNameAndId(
  left: Pick<EffectAvailableRow | EffectActiveSummaryRow, 'name' | 'id'>,
  right: Pick<EffectAvailableRow | EffectActiveSummaryRow, 'name' | 'id'>,
): number {
  return left.name.localeCompare(right.name) || left.id.localeCompare(right.id);
}

function isTrackedCondition(condition: EffectsConditionPackReadModelEntry): boolean {
  const effects = condition.enhancements?.flatMap(template =>
    isRecord(template) && Array.isArray(template.effects) ? template.effects : [],
  ) ?? [];
  return effects.length > 0 && effects.every(effect =>
    isRecord(effect) && (effect.type === 'roll_rule' || effect.type === 'capability'),
  );
}

function compareActiveRows(
  left: EffectActiveSummaryRow,
  right: EffectActiveSummaryRow,
): number {
  return left.source.localeCompare(right.source)
    || left.name.localeCompare(right.name)
    || left.id.localeCompare(right.id);
}

export class EffectsManager extends BaseManager implements IEffectsManager {
  readonly #packManager: Pick<IPackManager, 'getEffectsPackReadModel' | 'getClassPackReadModel' | 'getEnhancementProvenanceReadModel' | 'isPackLoaded'>;
  readonly #customContentManager: Pick<ICustomContentManager, 'getCustomEffects'>;
  readonly #characterManager: Pick<ICharacterStorageManager, 'getPlayState' | 'getClassState' | 'getAdvancementState' | 'replacePlayState'> | null;
  readonly #experiencesManager: Pick<IExperiencesManager, 'listExperiences'> | null;
  readonly #domainActionSource: Pick<IDomainCardsManager, 'getActiveDomainActionSources'> | null;
  readonly #spellcastTraitSource: Pick<IClassManager, 'getSelectedSpellcastTraits'> | null;
  readonly #domainCardsManager: Pick<IDomainCardsManager, 'getActiveSubclassCardDetails'> | null;
  readonly #derivedDataManager: Pick<IDerivedDataManager, 'getSnapshot'> | null;
  readonly #enhancementManager: EffectsEnhancementBoundary;
  readonly #levelingManager: Pick<ILevelingManager, 'getSelectedSubsystemRuntimeActionSources'> | null;
  readonly #classFeatureManager: Pick<IClassFeatureManager, 'getPrimaryProfilePlayState' | 'getAttachedProfileReadModels' | 'updateProfileCounter'> | null;
  #reconcilingFeatureActions = false;

  constructor({
    eventBus,
    packManager,
    customContentManager,
    characterManager,
    experiencesManager,
    domainCardsManager,
    domainActionSource,
    spellcastTraitSource,
    derivedDataManager,
    enhancementManager,
    levelingManager,
    classFeatureManager,
  }: EffectsManagerOptions) {
    super({ eventBus });
    this.#packManager = packManager;
    this.#customContentManager = customContentManager;
    this.#characterManager = characterManager ?? null;
    this.#experiencesManager = experiencesManager ?? null;
    this.#domainCardsManager = domainCardsManager ?? null;
    this.#domainActionSource = domainActionSource ?? null;
    this.#spellcastTraitSource = spellcastTraitSource ?? null;
    this.#derivedDataManager = derivedDataManager ?? null;
    this.#enhancementManager = enhancementManager;
    this.#levelingManager = levelingManager ?? null;
    this.#classFeatureManager = classFeatureManager ?? null;
  }

  getFeatureActionsReadModel(profileId = PRIMARY_PROFILE_ID): FeatureActionsReadModel {
    this.#reconcileFeatureActionOwnership();
    const owners = this.#requireFeatureActionOwners();
    const runtime = owners.character.getPlayState();
    this.#requireProfile(runtime, profileId);
    return {
      actions: this.#getOwnedFeatureActions(profileId)
        .filter(({ definition }) => !this.#containsDiceTemplate(definition))
        .map((owned) => this.#createFeatureActionReadModel(
          owned,
          runtime.featureActionActivations,
          runtime.featureActionUses,
        ))
        .sort((left, right) => left.actionId.localeCompare(right.actionId)),
    };
  }

  activateFeatureAction(input: FeatureActionActivationInput): FeatureActionsReadModel {
    this.#reconcileFeatureActionOwnership();
    const owners = this.#requireFeatureActionOwners();
    const runtime = owners.character.getPlayState();
    this.#requireProfile(runtime, input.profileId);
    const owned = this.#requireOwnedFeatureAction(input);
    if (this.#containsDiceTemplate(owned.definition)) {
      throw new Error('Feature Action dice templates are unsupported.');
    }
    if (this.#findFeatureActionActivation(runtime.featureActionActivations, input)) {
      throw new Error('Feature Action is already active.');
    }
    const sourceId = runtimeFeatureActionContributionSourceId(input);
    const currentUse = this.#findFeatureActionUse(runtime.featureActionUses, input);
    this.#requireAvailableFeatureActionUse(owned.definition, currentUse);
    const selections = this.#validateFeatureActionSelections(owned.definition, input.selections);
    const outcomePlan = this.#createFeatureActionOutcomePlan(input.profileId, selections);
    const snapshot = owners.derived.getSnapshot(input.profileId);
    const contributions = selections.flatMap((selection) => this.#createFeatureActionContributions(
      owned,
      selection,
      snapshot.values,
      sourceId,
    ));
    contributions.push(...this.#createAdvancingDieContributions(owned, 1));
    this.#requireUniqueFeatureActionContributions(contributions);
    const activation: CharacterFeatureActionActivation = {
      sourceKind: input.sourceKind,
      sourceId: input.sourceId,
      actionId: input.actionId,
      profileId: input.profileId,
      selectedOptionIds: selections.map(({ option }) => option.id),
      ...(owned.definition.advancingDie ? { dieFace: 1 } : {}),
    };
    const activationKey = runtimeFeatureActionIdentityKey(activation);
    const nextRuntime: CharacterPlayState = {
      ...runtime,
      featureActionActivations: [
        ...runtime.featureActionActivations.filter((entry) => (
          runtimeFeatureActionIdentityKey(entry) !== activationKey
        )),
        activation,
      ],
      featureActionUses: owned.definition.usageLimit ? [
        ...runtime.featureActionUses.filter((entry) => runtimeFeatureActionIdentityKey(entry) !== activationKey),
        {
          sourceKind: input.sourceKind,
          sourceId: input.sourceId,
          actionId: input.actionId,
          profileId: input.profileId,
          spentUses: (currentUse?.spentUses ?? 0) + 1,
        },
      ] : runtime.featureActionUses,
    };
    this.#commitFeatureActionWithOutcomes(runtime, nextRuntime, sourceId, contributions, outcomePlan);
    return this.getFeatureActionsReadModel(input.profileId);
  }

  advanceFeatureActionDie(input: FeatureActionIdentity): FeatureActionsReadModel {
    this.#reconcileFeatureActionOwnership();
    const owners = this.#requireFeatureActionOwners();
    const owned = this.#requireOwnedFeatureAction(input);
    if (!owned.definition.advancingDie) throw new Error('Advancing die is not available.');
    const runtime = owners.character.getPlayState();
    const active = this.#findFeatureActionActivation(runtime.featureActionActivations, input);
    if (!active) throw new Error('Advancing die is not active.');
    const face = (active.dieFace ?? 1) + 1;
    if (face > this.#advancingDieMaximum(owned)) return this.endFeatureAction(input);
    const next = { ...runtime, featureActionActivations: runtime.featureActionActivations.map(entry => entry === active ? { ...entry, dieFace: face } : entry) };
    this.#commitFeatureActionState(runtime, next, runtimeFeatureActionContributionSourceId(input), this.#createAdvancingDieContributions(owned, face));
    return this.getFeatureActionsReadModel(input.profileId);
  }

  #advancingDieMaximum(owned: OwnedFeatureAction): number {
    const level = this.#requireFeatureActionOwners().character.getAdvancementState().level;
    return owned.definition.advancingDie?.dieSizesByLevel.filter(row => row.level <= Math.max(1, level)).at(-1)?.dieSize ?? 0;
  }

  #readActiveDie(owned: OwnedFeatureAction, activations: CharacterFeatureActionActivation[]): Pick<FeatureActionReadModel, 'activeDie'> {
    const active = this.#findFeatureActionActivation(activations, owned.identity);
    return owned.definition.advancingDie && active
      ? { activeDie: { face: active.dieFace ?? 1, maximum: this.#advancingDieMaximum(owned) } } : {};
  }

  #createAdvancingDieContributions(owned: OwnedFeatureAction, face: number): PersistedEnhancementContribution[] {
    const die = owned.definition.advancingDie;
    if (!die) return [];
    const option = owned.definition.options[0];
    return this.#enhancementManager.createContributionsFromEnhancementRecords([{
      id: `${owned.definition.id}:die-face`, name: option.label, sourceText: owned.definition.sourceText,
      duration: { kind: 'until_removed' },
      effects: [{ type: 'modifier', target: die.target, operation: 'add', amount: { kind: 'fixed', value: face } }],
    }], { sourceKind: RUNTIME_FEATURE_ACTION_SOURCE_KIND, sourceId: runtimeFeatureActionContributionSourceId(owned.identity),
      profileId: owned.identity.profileId, featureId: owned.featureId, optionId: option.id }).filter(isScalarContribution);
  }

  endFeatureAction(input: FeatureActionIdentity): FeatureActionsReadModel {
    const owners = this.#requireFeatureActionOwners();
    const runtime = owners.character.getPlayState();
    this.#requireProfile(runtime, input.profileId);
    if (!this.#findFeatureActionActivation(runtime.featureActionActivations, input)) {
      return this.getFeatureActionsReadModel(input.profileId);
    }
    const sourceId = runtimeFeatureActionContributionSourceId(input);
    const activationKey = runtimeFeatureActionIdentityKey(input);
    const nextRuntime = {
      ...runtime,
      featureActionActivations: runtime.featureActionActivations.filter((entry) => (
        runtimeFeatureActionIdentityKey(entry) !== activationKey
      )),
    };
    const hasContributions = this.#enhancementManager
      .getContributionsBySource(RUNTIME_FEATURE_ACTION_SOURCE_KIND, sourceId).length > 0;
    this.#commitFeatureActionState(runtime, nextRuntime, sourceId, [], hasContributions);
    return this.getFeatureActionsReadModel(input.profileId);
  }

  getAvailableEffectsReadModel(): EffectsAvailableReadModel {
    return {
      rows: [
        ...this.#getManualRows(),
        ...this.#getConditionRows(),
        ...this.#getCustomEffectRows(),
      ],
    };
  }

  getActiveEffectsSummaryReadModel(): EffectsActiveSummaryReadModel {
    return {
      rows: [
        ...this.#enhancementManager.getSnapshot().contributions.filter(isScalarContribution)
          .map((entry) => this.#createActiveSummaryRow(entry)),
        ...this.#getTrackedConditionRows(),
      ].sort(compareActiveRows),
    };
  }

  applyManualEffect(input: EnhancementContributionInput): EffectsAvailableReadModel {
    const policy = this.#requireManualEffectPolicy(input.target);
    const contributions = policy.contributionTargets.map((target, index) => ({
      id: policy.contributionTargets.length === 1 ? policy.id : `${policy.id}:${index + 1}`,
      sourceKind: 'manual',
      sourceId: policy.id,
      profileId: PRIMARY_PROFILE_ID,
      target,
      operation: input.operation,
      amount: this.cloneData(input.amount),
      duration: input.duration,
    }));
    this.#enhancementManager.reconcileSourceContributions({
      sourceKind: 'manual',
      sourceId: policy.id,
      contributions,
    });
    return this.getAvailableEffectsReadModel();
  }

  removeManualEffect(target: CharacterScalarKey): EffectsAvailableReadModel {
    const policy = this.#requireManualEffectPolicy(target);
    this.#enhancementManager.removeRequestsAndContributionsBySource('manual', policy.id);
    return this.getAvailableEffectsReadModel();
  }

  applyConditionEffect(conditionId: string): EffectsAvailableReadModel {
    const condition = this.#requireCondition(conditionId);
    if (isTrackedCondition(condition)) {
      this.#setTrackedCondition(condition.id, true);
      return this.getAvailableEffectsReadModel();
    }
    const source = getConditionSource(condition);
    const sourceId = source.sourceIds[0];
    this.#enhancementManager.reconcileSourceContributions({
      sourceKind: source.sourceKind,
      sourceId,
      contributions: this.#createContributions(condition.enhancements, {
        sourceKind: source.sourceKind,
        sourceId,
        profileId: PRIMARY_PROFILE_ID,
      }),
    });
    return this.getAvailableEffectsReadModel();
  }

  removeConditionEffect(conditionId: string): EffectsAvailableReadModel {
    const condition = this.#requireCondition(conditionId);
    if (isTrackedCondition(condition)) {
      this.#setTrackedCondition(condition.id, false);
      return this.getAvailableEffectsReadModel();
    }
    const source = getConditionSource(condition);
    this.#enhancementManager.removeRequestsAndContributionsBySource(source.sourceKind, source.sourceIds);
    return this.getAvailableEffectsReadModel();
  }

  applyCustomEffect(effectId: string): EffectsAvailableReadModel {
    const effect = this.#requireCustomEffect(effectId);
    const source = getCustomEffectSource(effect);
    this.#enhancementManager.reconcileSourceContributions({
      sourceKind: source.sourceKind,
      sourceId: effect.id,
      contributions: this.#createContributions(effect.enhancements, {
        sourceKind: source.sourceKind,
        sourceId: effect.id,
        profileId: PRIMARY_PROFILE_ID,
        ...(typeof effect.appliedAtLevel === 'number' ? { appliedAtLevel: effect.appliedAtLevel } : {}),
      }),
    });
    return this.getAvailableEffectsReadModel();
  }

  removeCustomEffect(effectId: string): EffectsAvailableReadModel {
    const effect = this.#requireCustomEffect(effectId);
    const source = getCustomEffectSource(effect);
    this.#enhancementManager.removeRequestsAndContributionsBySource(source.sourceKind, source.sourceIds);
    return this.getAvailableEffectsReadModel();
  }

  protected override onCharacterChanged(): void {
    this.#reconcileFeatureActionOwnership();
  }

  protected override onPackChanged(): void {
    this.#reconcileFeatureActionOwnership();
  }

  protected override onRestCompleted(event: RestCompletedEvent): void {
    this.#reconcileFeatureActionOwnership();
    const owners = this.#requireFeatureActionOwners();
    const runtime = owners.character.getPlayState();
    const ownedByIdentity = new Map(runtime.profiles.flatMap((profile) => this.#getOwnedFeatureActions(profile.id)).map((owned) => [
      runtimeFeatureActionIdentityKey(owned.identity),
      owned,
    ]));
    const expiredDieSources = runtime.featureActionActivations.flatMap(activation => {
      const owned = ownedByIdentity.get(runtimeFeatureActionIdentityKey(activation));
      return owned?.definition.advancingDie && this.#featureActionExpiresOnRest(owned.definition, event.kind)
        ? [runtimeFeatureActionContributionSourceId(activation)] : [];
    });
    const nextActivations = runtime.featureActionActivations.filter((activation) => {
      const owned = ownedByIdentity.get(runtimeFeatureActionIdentityKey(activation));
      return !owned || !this.#featureActionExpiresOnRest(owned.definition, event.kind);
    });
    const nextUses = runtime.featureActionUses.filter((use) => {
      const owned = ownedByIdentity.get(runtimeFeatureActionIdentityKey(use));
      return !owned?.definition.recharge
        || !this.#featureActionRechargesOnRest(owned.definition.recharge.kind, event.kind);
    });
    if (
      nextActivations.length !== runtime.featureActionActivations.length
      || nextUses.length !== runtime.featureActionUses.length
    ) {
      this.#commitFeatureActionState(runtime, {
        ...runtime,
        featureActionActivations: nextActivations,
        featureActionUses: nextUses,
      }, expiredDieSources, []);
    }
  }

  #requireFeatureActionOwners() {
    if (!this.#characterManager || !this.#domainCardsManager || !this.#derivedDataManager) {
      throw new Error('Feature Action owners are not configured.');
    }
    return {
      character: this.#characterManager,
      cards: this.#domainCardsManager,
      derived: this.#derivedDataManager,
    };
  }

  #requireProfile(runtime: CharacterPlayState, profileId: string): void {
    if (!runtime.profiles.some((profile) => profile.id === profileId)) {
      throw new Error('Feature Action profile is not available.');
    }
  }

  #getOwnedFeatureActions(profileId: string): OwnedFeatureAction[] {
    const owners = this.#requireFeatureActionOwners();
    const classes = this.#packManager.getClassPackReadModel().classes;
    const classState = owners.character.getClassState();
    const selectedSubclassKeys = new Set([
      classState.primary.classId && classState.primary.subclassId
        ? `${classState.primary.classId}:${classState.primary.subclassId}`
        : null,
      classState.secondary.enabled && classState.secondary.classId && classState.secondary.subclassId
        ? `${classState.secondary.classId}:${classState.secondary.subclassId}`
        : null,
    ].filter((entry): entry is string => Boolean(entry)));
    const actions: OwnedFeatureAction[] = [
      ...(this.#levelingManager?.getSelectedSubsystemRuntimeActionSources() ?? [])
        .filter((source) => source.profileId === profileId)
        .map((source) => ({
          identity: {
            sourceKind: source.sourceKind,
            sourceId: source.sourceId,
            actionId: source.action.id,
            profileId: source.profileId,
          },
          featureId: source.optionId,
          definition: source.action,
        })),
      ...this.#getOwnedDomainActions(profileId),
      ...this.#getOwnedClassActions(classes, classState, profileId),
      ...owners.cards.getActiveSubclassCardDetails()
        .filter((card) => selectedSubclassKeys.has(`${card.classId}:${card.subclassId}`))
        .flatMap((card) => {
          const subclass = classes.find((entry) => entry.id === card.classId)
            ?.subclasses.find((entry) => entry.id === card.subclassId);
          const feature = subclass?.features.find((entry) => entry.id === card.id);
          return feature ? this.#createOwnedActions('subclass', card.subclassId, feature.id, profileId, feature.runtimeActions) : [];
        }),
    ];
    return actions.flatMap((action) => this.#resolveActionContext(action, profileId));
  }

  #getOwnedDomainActions(profileId: string): OwnedFeatureAction[] {
    if (profileId !== 'primary' || !this.#domainActionSource) return [];
    const sources = this.#domainActionSource.getActiveDomainActionSources();
    const identities = sources.map((source) => JSON.stringify([source.sourceId, source.action.id]));
    if (new Set(identities).size !== sources.length) throw new Error('Ambiguous domain action identity.');
    return sources.flatMap((source) => this.#createOwnedActions(
      'domain-card', source.sourceId, source.sourceId, profileId, [source.action],
    ));
  }

  #resolveActionContext(action: OwnedFeatureAction, profileId: string): OwnedFeatureAction[] {
    if (!hasSpellcastTraitAmount(action.definition)) return [action];
    assertSpellcastTraitAction(action.definition);
    if (profileId !== 'primary' || !this.#spellcastTraitSource) return [];
    const traits = this.#eligibleSpellcastTraits();
    if (traits.length === 0) return [];
    const definition = this.cloneData(action.definition);
    definition.options = traits.map((trait) => this.#spellcastOption(definition.options[0], trait));
    return [{ ...action, definition }];
  }

  #eligibleSpellcastTraits(): readonly CharacterTraitId[] {
    const traits = this.#spellcastTraitSource!.getSelectedSpellcastTraits();
    if (new Set(traits).size !== traits.length) throw new Error('Duplicate Spellcast traits.');
    for (const trait of traits) {
      const scalar = CharacterScalarDefinition.tryFromKey(`trait.${trait}`);
      if (scalar?.category !== 'trait') throw new Error('Invalid Spellcast trait.');
    }
    return traits;
  }

  #spellcastOption(option: FeatureActionOption, trait: CharacterTraitId): FeatureActionOption {
    const scalar = CharacterScalarDefinition.fromKey(`trait.${trait}`);
    if (!scalar.isSingleton()) throw new Error('Spellcast trait must be a singleton.');
    const result = this.cloneData(option);
    result.id = `spellcast_trait:${JSON.stringify([option.id, trait])}`;
    result.label = `${option.label} (Spellcast: ${scalar.displayName})`;
    result.enhancements[0].effects[0].amount = { kind: 'scalar_lookup', target: scalar.key };
    return result;
  }

  #getOwnedClassActions(
    classes: ReturnType<IPackManager['getClassPackReadModel']>['classes'],
    state: CharacterClassState,
    profileId: string,
  ): OwnedFeatureAction[] {
    const selectedIds = [
      state.primary.classId,
      state.secondary.enabled ? state.secondary.classId : undefined,
    ].filter((id): id is string => Boolean(id));
    return classes.filter((entry) => selectedIds.includes(entry.id)).flatMap((entry) => (
      entry.features.flatMap((feature) => this.#createOwnedActions(
        'class', entry.id, feature.id, profileId, feature.runtimeActions,
      ))
    ));
  }

  #createOwnedActions(
    sourceKind: FeatureActionIdentity['sourceKind'],
    sourceId: string,
    featureId: string,
    profileId: string,
    actions: FeatureActionDefinition[],
  ): OwnedFeatureAction[] {
    return actions.map((definition) => ({
      identity: { sourceKind, sourceId, actionId: definition.id, profileId },
      featureId,
      definition,
    }));
  }

  #containsDiceTemplate(action: FeatureActionDefinition): boolean {
    return action.options.some((option) => option.enhancements.some((enhancement) => (
      enhancement.effects.some((effect) => effect.amount.kind === 'dice')
    )));
  }

  #createFeatureActionReadModel(
    owned: OwnedFeatureAction,
    activations: CharacterFeatureActionActivation[],
    uses: CharacterFeatureActionUse[],
  ): FeatureActionReadModel {
    const use = this.#findFeatureActionUse(uses, owned.identity);
    const spentUses = use?.spentUses ?? 0;
    const usageLimit = owned.definition.usageLimit?.count ?? null;
    return {
      ...owned.identity,
      ...this.#readActiveDie(owned, activations),
      featureId: owned.featureId,
      activationLabel: owned.definition.activationLabel,
      sourceText: owned.definition.sourceText,
      selectionCount: owned.definition.selectionCount,
      options: owned.definition.options.map((option) => ({
        ...this.cloneData(option),
        eligibleTargets: this.#readEligibleFeatureActionTargets(option),
      })),
      usageLimit,
      recharge: owned.definition.recharge?.kind ?? null,
      effectExpiration: owned.definition.effectExpiration.kind,
      spentUses,
      remainingUses: usageLimit === null ? null : Math.max(0, usageLimit - spentUses),
      activeSelections: this.#readActiveFeatureActionSelections(owned, activations),
    };
  }

  #readEligibleFeatureActionTargets(option: FeatureActionOption) {
    if (!option.targetInput) return [];
    return CharacterScalarDefinition.singletonDefinitions
      .filter((definition) => definition.category === option.targetInput?.category)
      .map((definition) => ({ target: definition.key, label: definition.displayName }));
  }

  #readActiveFeatureActionSelections(
    owned: OwnedFeatureAction,
    activations: CharacterFeatureActionActivation[],
  ) {
    const activation = this.#findFeatureActionActivation(activations, owned.identity);
    if (!activation) return [];
    const sourceId = runtimeFeatureActionContributionSourceId(owned.identity);
    const contributions = this.#enhancementManager
      .getContributionsBySource(RUNTIME_FEATURE_ACTION_SOURCE_KIND, sourceId)
      .filter(isScalarContribution);
    const selectedOptionIds = new Set(activation.selectedOptionIds);
    return owned.definition.options
      .filter((option) => selectedOptionIds.has(option.id))
      .map((option) => {
        const target = this.#readSelectedFeatureActionTarget(option, contributions);
        return { optionId: option.id, ...(target ? { target } : {}) };
      });
  }

  #readSelectedFeatureActionTarget(
    option: FeatureActionOption,
    contributions: PersistedEnhancementContribution[],
  ): StaticCharacterScalarKey | undefined {
    if (!option.targetInput) return undefined;
    return contributions.find((entry) => (
      entry.optionId === option.id
      && CharacterScalarDefinition.tryFromKey(entry.target)?.category === option.targetInput?.category
    ))?.target as StaticCharacterScalarKey | undefined;
  }

  #requireOwnedFeatureAction(identity: FeatureActionIdentity): OwnedFeatureAction {
    const key = runtimeFeatureActionIdentityKey(identity);
    const owned = this.#getOwnedFeatureActions(identity.profileId).find((entry) => (
      runtimeFeatureActionIdentityKey(entry.identity) === key
    ));
    if (!owned) throw new Error('Feature Action is not currently owned or available.');
    return owned;
  }

  #findFeatureActionUse(
    uses: CharacterFeatureActionUse[],
    identity: FeatureActionIdentity,
  ): CharacterFeatureActionUse | null {
    const key = runtimeFeatureActionIdentityKey(identity);
    return uses.find((use) => runtimeFeatureActionIdentityKey(use) === key) ?? null;
  }

  #findFeatureActionActivation(
    activations: CharacterFeatureActionActivation[],
    identity: FeatureActionIdentity,
  ): CharacterFeatureActionActivation | null {
    const key = runtimeFeatureActionIdentityKey(identity);
    return activations.find((activation) => runtimeFeatureActionIdentityKey(activation) === key) ?? null;
  }

  #requireAvailableFeatureActionUse(
    definition: FeatureActionDefinition,
    use: CharacterFeatureActionUse | null,
  ): void {
    if (definition.usageLimit && (use?.spentUses ?? 0) >= definition.usageLimit.count) {
      throw new Error('Feature Action has no remaining use.');
    }
  }

  #validateFeatureActionSelections(
    definition: FeatureActionDefinition,
    selections: FeatureActionActivationInput['selections'],
  ) {
    if (!Array.isArray(selections) || selections.length !== definition.selectionCount) {
      throw new Error(`Feature Action requires exactly ${definition.selectionCount} option selections.`);
    }
    if (new Set(selections.map((selection) => selection.optionId)).size !== selections.length) {
      throw new Error('Feature Action option selections cannot contain duplicates.');
    }
    for (const selection of selections) {
      if (!definition.options.some((option) => option.id === selection.optionId)) {
        throw new Error('Feature Action option is not available.');
      }
    }
    const selectionsById = new Map(selections.map((selection) => [selection.optionId, selection]));
    return definition.options.flatMap((option) => {
      const selection = selectionsById.get(option.id);
      if (!selection) return [];
      this.#requireEligibleSelectedTarget(option, selection.target);
      return [{ option, target: selection.target }];
    });
  }

  #requireEligibleSelectedTarget(
    option: FeatureActionOption,
    target: StaticCharacterScalarKey | undefined,
  ): void {
    if (!option.targetInput && target) throw new Error('Feature Action option does not accept a target.');
    if (option.targetInput && !target) throw new Error('Feature Action option requires a target.');
    if (!option.targetInput || !target) return;
    const definition = CharacterScalarDefinition.tryFromKey(target);
    if (!definition?.isSingleton() || definition.category !== option.targetInput.category) {
      throw new Error('Feature Action selected target is not eligible for the declared category.');
    }
  }

  #createFeatureActionContributions(
    owned: OwnedFeatureAction,
    selection: { option: FeatureActionOption; target: StaticCharacterScalarKey | undefined },
    values: ReadonlyMap<CharacterScalarKey, number>,
    sourceId: string,
  ): PersistedEnhancementContribution[] {
    const records = this.#materializeFeatureActionEnhancements(
      selection.option,
      selection.target,
      values,
      owned.definition.effectExpiration.kind,
    );
    return this.#enhancementManager.createContributionsFromEnhancementRecords(records, {
      sourceKind: RUNTIME_FEATURE_ACTION_SOURCE_KIND,
      sourceId,
      profileId: owned.identity.profileId,
      featureId: owned.featureId,
      optionId: selection.option.id,
    }).filter(isScalarContribution);
  }

  #materializeFeatureActionEnhancements(
    option: FeatureActionOption,
    selectedTarget: StaticCharacterScalarKey | undefined,
    values: ReadonlyMap<CharacterScalarKey, number>,
    expiration: FeatureActionDefinition['effectExpiration']['kind'],
  ) {
    return option.enhancements.map((enhancement) => ({
      ...this.cloneData(enhancement),
      duration: { kind: this.#getContributionDuration(expiration) },
      effects: enhancement.effects.map((effect) => ({
        ...this.cloneData(effect),
        target: typeof effect.target === 'object' ? selectedTarget : effect.target,
        amount: this.#resolveActionAmount(effect.amount, values),
      })),
    }));
  }

  #resolveActionAmount(amount: FeatureActionEnhancementAmount, values: ReadonlyMap<CharacterScalarKey, number>): EnhancementTemplateAmount {
    if (amount.kind === 'spellcast_trait') throw new Error('Unresolved Spellcast trait context.');
    if (amount.kind === 'scalar_lookup') {
      return { kind: 'fixed', value: this.#requireSnapshotValue(values, amount.target) };
    }
    return this.cloneData(amount);
  }

  #requireSnapshotValue(values: ReadonlyMap<CharacterScalarKey, number>, target: StaticCharacterScalarKey): number {
    const value = values.get(target);
    if (value === undefined || !Number.isFinite(value)) throw new Error('Feature Action lookup target is unavailable in the activation snapshot.');
    return value;
  }

  #getContributionDuration(
    expiration: FeatureActionDefinition['effectExpiration']['kind'],
  ): ContributionDuration {
    return RUNTIME_ACTION_CONTRIBUTION_DURATIONS[expiration];
  }

  #requireUniqueFeatureActionContributions(contributions: PersistedEnhancementContribution[]): void {
    if (new Set(contributions.map((entry) => entry.id)).size !== contributions.length) {
      throw new Error('Feature Action contribution ids must be unique.');
    }
  }

  #createFeatureActionOutcomePlan(
    profileId: string,
    selections: Array<{ option: FeatureActionOption; target: StaticCharacterScalarKey | undefined }>,
  ): Array<{ profileId: string; counter: CharacterProfileCounterKey; before: number; after: number }> {
    const outcomes = selections.flatMap(({ option }) => option.outcomes);
    if (outcomes.length === 0) return [];
    if (!this.#classFeatureManager) throw new Error('Feature Action counter owner is not configured.');
    const primary = this.#classFeatureManager.getPrimaryProfilePlayState();
    const attached = this.#classFeatureManager.getAttachedProfileReadModels().find((entry) => entry.profileId === profileId);
    return outcomes.map((outcome) => this.#createFeatureActionOutcomeStep(
      profileId, outcome, primary, attached,
    ));
  }

  #createFeatureActionOutcomeStep(
    profileId: string,
    outcome: FeatureActionOutcome,
    primary: ReturnType<IClassFeatureManager['getPrimaryProfilePlayState']>,
    attached: ReturnType<IClassFeatureManager['getAttachedProfileReadModels']>[number] | undefined,
  ): { profileId: string; counter: CharacterProfileCounterKey; before: number; after: number } {
    this.#requireValidFeatureActionOutcomeAmount(outcome.amount);
    const { targetProfileId, counter } = this.#readFeatureActionOutcomeTarget(profileId, outcome);
    const before = targetProfileId === PRIMARY_PROFILE_ID
      ? primary[counter]
      : attached?.counters.find((entry) => entry.stateField === counter)?.value;
    if (before === undefined) throw new Error('Feature Action outcome target is unavailable.');
    const after = before + (outcome.operation === 'add' ? outcome.amount : -outcome.amount);
    return { profileId: targetProfileId, counter, before, after };
  }

  #requireValidFeatureActionOutcomeAmount(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Feature Action outcome amount is invalid.');
    }
  }

  #readFeatureActionOutcomeTarget(
    profileId: string,
    outcome: FeatureActionOutcome,
  ): { targetProfileId: string; counter: CharacterProfileCounterKey } {
    if (outcome.kind === 'adjust_profile_counter') {
      return { targetProfileId: profileId, counter: outcome.stateField };
    }
    return {
      targetProfileId: PRIMARY_PROFILE_ID,
      counter: outcome.resource === 'hope' ? 'hope' : 'markedStress',
    };
  }

  #commitFeatureActionWithOutcomes(
    previousRuntime: CharacterPlayState,
    nextRuntime: CharacterPlayState,
    sourceId: string,
    contributions: PersistedEnhancementContribution[],
    outcomePlan: Array<{ profileId: string; counter: CharacterProfileCounterKey; before: number; after: number }>,
  ): void {
    if (outcomePlan.length === 0) {
      this.#commitFeatureActionState(previousRuntime, nextRuntime, sourceId, contributions);
      return;
    }
    const completed: typeof outcomePlan = [];
    try {
      for (const step of outcomePlan) {
        this.#classFeatureManager!.updateProfileCounter(step.profileId, step.counter, step.after);
        completed.push(step);
      }
      const outcomeRuntime = this.#requireFeatureActionOwners().character.getPlayState();
      this.#commitFeatureActionState(previousRuntime, {
        ...outcomeRuntime,
        featureActionActivations: nextRuntime.featureActionActivations,
        featureActionUses: nextRuntime.featureActionUses,
      }, sourceId, contributions);
    } catch (error) {
      for (const step of completed.reverse()) {
        try { this.#classFeatureManager!.updateProfileCounter(step.profileId, step.counter, step.before); }
        catch { /* Continue the complete compensation plan. */ }
      }
      throw error;
    }
  }

  #commitFeatureActionState(
    previousRuntime: CharacterPlayState,
    nextRuntime: CharacterPlayState,
    sourceId: string | readonly string[],
    contributions: PersistedEnhancementContribution[],
    removeExisting = false,
  ): void {
    const owners = this.#requireFeatureActionOwners();
    const wasReconciling = this.#reconcilingFeatureActions;
    this.#reconcilingFeatureActions = true;
    try {
      owners.character.replacePlayState(nextRuntime);
      this.#updateFeatureActionContributions(sourceId, contributions, removeExisting);
    } catch (error) {
      try { owners.character.replacePlayState(previousRuntime); }
      catch { /* Preserve the original write error after attempting compensation. */ }
      throw error;
    } finally {
      this.#reconcilingFeatureActions = wasReconciling;
    }
  }

  #updateFeatureActionContributions(sourceId: string | readonly string[], contributions: PersistedEnhancementContribution[], removeExisting: boolean): void {
    if (typeof sourceId !== 'string') {
      if (sourceId.length > 0) this.#enhancementManager.removeRequestsAndContributionsBySource(RUNTIME_FEATURE_ACTION_SOURCE_KIND, sourceId);
      return;
    }
    if (contributions.length > 0) {
      this.#enhancementManager.reconcileSourceContributions({ sourceKind: RUNTIME_FEATURE_ACTION_SOURCE_KIND, sourceId, contributions });
    } else if (removeExisting) {
      this.#enhancementManager.removeRequestsAndContributionsBySource(RUNTIME_FEATURE_ACTION_SOURCE_KIND, sourceId);
    }
  }

  #featureActionExpiresOnRest(
    definition: FeatureActionDefinition,
    restKind: RestCompletedEvent['kind'],
  ): boolean {
    return RUNTIME_ACTION_EXPIRATION_RESTS[definition.effectExpiration.kind].includes(restKind);
  }

  #featureActionRechargesOnRest(
    recharge: FeatureActionRechargeKind,
    restKind: RestKind,
  ): boolean {
    return RUNTIME_ACTION_RECHARGE_RESTS[recharge].includes(restKind);
  }

  #reconcileAdvancingDice(): void {
    const owners = this.#requireFeatureActionOwners();
    for (const profile of owners.character.getPlayState().profiles) {
      for (const owned of this.#getOwnedFeatureActions(profile.id).filter(entry => entry.definition.advancingDie)) {
        const runtime = owners.character.getPlayState();
        const active = this.#findFeatureActionActivation(runtime.featureActionActivations, owned.identity);
        if (!active) continue;
        if ((active.dieFace ?? 1) > this.#advancingDieMaximum(owned)) { this.endFeatureAction(owned.identity); continue; }
        const face = active.dieFace ?? 1;
        const contributions = this.#createAdvancingDieContributions(owned, face);
        const sourceId = runtimeFeatureActionContributionSourceId(owned.identity);
        const current = this.#enhancementManager.getContributionsBySource(RUNTIME_FEATURE_ACTION_SOURCE_KIND, sourceId);
        if (active.dieFace !== undefined && this.structuralEqual(current, contributions)) continue;
        const next = { ...runtime, featureActionActivations: runtime.featureActionActivations.map(entry => entry === active ? { ...entry, dieFace: face } : entry) };
        this.#commitFeatureActionState(runtime, next, sourceId, contributions);
      }
    }
  }

  #reconcileFeatureActionOwnership(): void {
    if (this.#reconcilingFeatureActions || !this.#characterManager || !this.#domainCardsManager || !this.#derivedDataManager) return;
    if (!this.#packManager.isPackLoaded()) return;
    this.#reconcilingFeatureActions = true;
    try {
      this.#reconcileAdvancingDice();
      const runtime = this.#characterManager.getPlayState();
      const owned = runtime.profiles.flatMap((profile) => this.#getOwnedFeatureActions(profile.id));
      const ownedByIdentity = new Map(owned.map((entry) => [runtimeFeatureActionIdentityKey(entry.identity), entry]));
      const nextActivations = runtime.featureActionActivations.filter((activation) => {
        const ownedAction = ownedByIdentity.get(runtimeFeatureActionIdentityKey(activation));
        if (!ownedAction || this.#containsDiceTemplate(ownedAction.definition)) return false;
        const selectedOptionIds = new Set(activation.selectedOptionIds);
        return selectedOptionIds.size === ownedAction.definition.selectionCount
          && ownedAction.definition.options.filter((option) => selectedOptionIds.has(option.id)).length === selectedOptionIds.size;
      }).map((activation) => {
        const definition = ownedByIdentity.get(runtimeFeatureActionIdentityKey(activation))?.definition;
        return definition ? {
          ...activation,
          selectedOptionIds: definition.options
            .filter((option) => activation.selectedOptionIds.includes(option.id))
            .map((option) => option.id),
        } : activation;
      });
      const validUseKeys = new Set(owned.filter(({ definition }) => Boolean(definition.usageLimit)).map(({ identity }) => (
        runtimeFeatureActionIdentityKey(identity)
      )));
      const validSourceIds = new Set(nextActivations.map((activation) => (
        runtimeFeatureActionContributionSourceId(activation)
      )));
      const invalidSourceIds = Array.from(new Set(this.#enhancementManager.getSnapshot().contributions.flatMap((entry) => (
        entry.sourceKind === RUNTIME_FEATURE_ACTION_SOURCE_KIND && !validSourceIds.has(entry.sourceId)
          ? [entry.sourceId]
          : []
      ))));
      if (invalidSourceIds.length > 0) {
        this.#enhancementManager.removeRequestsAndContributionsBySource(
          RUNTIME_FEATURE_ACTION_SOURCE_KIND,
          invalidSourceIds,
        );
      }
      const nextUses = runtime.featureActionUses.filter((use) => validUseKeys.has(runtimeFeatureActionIdentityKey(use)));
      if (
        !this.structuralEqual(nextActivations, runtime.featureActionActivations)
        || nextUses.length !== runtime.featureActionUses.length
      ) {
        this.#characterManager.replacePlayState({
          ...runtime,
          featureActionActivations: nextActivations,
          featureActionUses: nextUses,
        });
      }
    } finally {
      this.#reconcilingFeatureActions = false;
    }
  }

  #getManualRows(): EffectAvailableRow[] {
    return MANUAL_EFFECT_POLICIES.map((policy) => ({
      id: policy.id,
      activeId: policy.id,
      active: this.#hasActiveContribution({
        sourceKind: 'manual',
        sourceIds: [policy.id],
      }),
      name: policy.label ?? getTargetLabel(policy.commandTarget),
      type: 'manual_modifier',
      target: policy.commandTarget,
      targetLabel: policy.label ?? getTargetLabel(policy.commandTarget),
      operation: 'add',
      amount: fixedAmount(1),
      duration: 'until_removed',
      source: 'Manual Modifier',
    }));
  }

  #requireManualEffectPolicy(target: CharacterScalarKey): ManualEffectPolicy {
    const policy = MANUAL_EFFECT_POLICY_BY_TARGET.get(target);
    if (!policy) {
      throw new Error('Manual effect target is not available.');
    }
    return policy;
  }

  #setTrackedCondition(conditionId: string, active: boolean): void {
    const owner = this.#characterManager;
    if (!owner) throw new Error('Condition tracking requires a character profile.');
    const runtime = owner.getPlayState();
    const primary = runtime.profiles.find(profile => profile.id === PRIMARY_PROFILE_ID);
    if (!primary) throw new Error('The primary character profile is unavailable.');
    const ids = primary.playState.activeConditionIds ?? [];
    if (ids.includes(conditionId) === active) return;

    const next = active ? [...ids, conditionId] : ids.filter(id => id !== conditionId);
    const { activeConditionIds: _previous, ...playState } = primary.playState;
    owner.replacePlayState({
      ...runtime,
      profiles: runtime.profiles.map(profile => profile.id === primary.id
        ? { ...primary, playState: next.length ? { ...playState, activeConditionIds: next } : playState }
        : profile),
    });
  }

  #getTrackedConditionRows(): EffectActiveSummaryRow[] {
    const profiles = this.#characterManager?.getPlayState().profiles ?? [];
    const conditions = this.#packManager.getEffectsPackReadModel().conditions.filter(isTrackedCondition);
    return profiles.flatMap(profile => conditions
      .filter(condition => profile.playState.activeConditionIds?.includes(condition.id))
      .map(condition => this.#createTrackedConditionSummary(condition, profile.id, profile.label)));
  }

  #createTrackedConditionSummary(condition: EffectsConditionPackReadModelEntry, profileId: string, label?: string): EffectActiveSummaryRow {
    const activeId = `condition:${condition.id}`;
    return {
      id: `${activeId}:${profileId}`, activeId, name: condition.name, type: 'condition',
      target: null, targetLabel: '', targetProfileId: profileId, targetProfileLabel: label ?? 'Unknown profile',
      operation: null, amount: null, duration: null, source: 'Daggerheart SRD Conditions',
      canRemove: profileId === PRIMARY_PROFILE_ID, clearingBehavior: 'Remove from Effects', detailsText: condition.text,
    };
  }

  #isConditionActive(condition: EffectsConditionPackReadModelEntry): boolean {
    if (!isTrackedCondition(condition)) return this.#hasActiveContribution(getConditionSource(condition));
    const primary = this.#characterManager?.getPlayState().profiles.find(profile => profile.id === PRIMARY_PROFILE_ID);
    return primary?.playState.activeConditionIds?.includes(condition.id) ?? false;
  }

  #getConditionRows(): EffectAvailableRow[] {
    return this.#packManager
      .getEffectsPackReadModel()
      .conditions
      .map((condition) => this.#createConditionRow(condition));
  }

  #requireCondition(conditionId: string): EffectsConditionPackReadModelEntry {
    const condition = this.#packManager
      .getEffectsPackReadModel()
      .conditions
      .find((entry) => entry.id === conditionId);
    if (!condition) {
      throw new Error('Condition effect row is not available.');
    }
    return condition;
  }

  #createConditionRow(
    condition: EffectsConditionPackReadModelEntry,
  ): EffectAvailableRow {
    const id = `condition:${condition.id}`;
    return {
      id,
      activeId: id,
      active: this.#isConditionActive(condition),
      name: condition.name,
      type: 'condition',
      target: null,
      targetLabel: '',
      operation: null,
      amount: null,
      duration: null,
      source: 'Daggerheart SRD Conditions',
      ...(condition.text.trim().length > 0 ? { detailsText: condition.text } : {}),
    };
  }

  #getCustomEffectRows(): EffectAvailableRow[] {
    return this.#customContentManager
      .getCustomEffects()
      .map((effect) => this.#createCustomEffectRow(effect))
      .sort(compareRowsByNameAndId);
  }

  #createCustomEffectRow(effect: CharacterCustomEffect): EffectAvailableRow {
    const source = getCustomEffectSource(effect);
    const contribution = getFirstCustomEffectContribution(effect);
    const id = `custom-effect:${effect.id}`;
    const detailsText = getCustomEffectDetails(effect);
    const target = getCustomContributionTarget(contribution);
    return {
      id,
      activeId: id,
      active: this.#hasActiveContribution(source),
      name: effect.sourceLabel ?? effect.name,
      type: 'custom_effect',
      target,
      targetLabel: getTargetLabel(target),
      operation: getCustomContributionOperation(contribution),
      amount: getCustomContributionAmount(contribution),
      duration: getCustomContributionDuration(effect, contribution),
      source: 'Custom Content',
      ...(detailsText ? { detailsText } : {}),
    };
  }

  #requireCustomEffect(effectId: string): CharacterCustomEffect {
    const effect = this.#customContentManager
      .getCustomEffects()
      .find((entry) => entry.id === effectId);
    if (!effect) {
      throw new Error('Custom effect row is not available.');
    }
    return effect;
  }

  #createContributions(
    records: unknown,
    source: DerivedDataEnhancementTemplateSource,
  ): PersistedEnhancementContribution[] {
    const contributions = this.#enhancementManager
      .createContributionsFromEnhancementRecords(records, source)
      .filter(isScalarContribution);
    if (contributions.length === 0) {
      throw new Error('Effect row has no actionable supported contributions.');
    }
    return contributions;
  }

  #createActiveSummaryRow(
    entry: PersistedEnhancementContribution,
  ): EffectActiveSummaryRow {
    const availableRow = this.#findAvailableRowForContribution(entry);
    const featureAction = this.#readFeatureActionContributionContext(entry);
    const provenance = this.#packManager.getEnhancementProvenanceReadModel(entry);
    const canRemove = this.#isManuallyRemovableContribution(entry);
    const detailsText = availableRow?.detailsText;
    const fallbackName = this.#readActiveSummaryName(entry, availableRow?.name, featureAction);
    const targetProfileLabel = this.#readTargetProfileLabel(entry.profileId);
    return {
      id: entry.id,
      activeId: entry.id,
      name: resolveActiveSummaryName(featureAction, provenance, fallbackName),
      type: availableRow?.type ?? 'source_owned',
      target: entry.target,
      targetLabel: this.#readActiveTargetLabel(entry),
      targetProfileId: entry.profileId,
      targetProfileLabel,
      operation: entry.operation,
      amount: entry.amount,
      duration: featureAction?.duration ?? entry.duration,
      source: resolveActiveSummarySource(featureAction, provenance, this.#getContributionSourceLabel(entry)),
      canRemove,
      clearingBehavior: this.#readActiveSummaryClearingBehavior(entry.sourceKind, canRemove, featureAction),
      ...(detailsText ? { detailsText } : {}),
    };
  }

  #readTargetProfileLabel(profileId: string): string {
    return this.#characterManager?.getPlayState().profiles.find((profile) => profile.id === profileId)?.label
      ?? 'Unknown profile';
  }

  #readActiveTargetLabel(entry: PersistedEnhancementContribution): string {
    if (entry.selectedExperienceIds?.length === 1 && this.#experiencesManager) {
      const experienceId = entry.selectedExperienceIds[0];
      const experience = this.#experiencesManager.listExperiences(entry.profileId).find((candidate) => (
        candidate.id === experienceId && candidate.modifierKey === entry.target
      ));
      if (experience) return experience.name;
    }
    return getTargetLabel(entry.target);
  }

  #readActiveSummaryName(
    entry: PersistedEnhancementContribution,
    availableName: string | undefined,
    featureAction: FeatureActionContributionContext | null,
  ): string {
    return featureAction?.name ?? availableName ?? this.#createContributionName(entry);
  }

  #readActiveSummaryClearingBehavior(
    sourceKind: string,
    canRemove: boolean,
    featureAction: FeatureActionContributionContext | null,
  ): string {
    if (featureAction) return 'End through feature action';
    return canRemove ? 'Remove from Effects' : this.#getSourceClearingBehavior(sourceKind);
  }

  #readFeatureActionContributionContext(
    entry: PersistedEnhancementContribution,
  ): FeatureActionContributionContext | null {
    if (entry.sourceKind !== RUNTIME_FEATURE_ACTION_SOURCE_KIND) return null;
    const owned = this.#getOwnedFeatureActions(entry.profileId).find((candidate) => (
      runtimeFeatureActionContributionSourceId(candidate.identity) === entry.sourceId
    ));
    if (!owned) return null;
    const option = owned.definition.options.find((candidate) => candidate.id === entry.optionId);
    return {
      name: option
        ? `${owned.definition.activationLabel} — ${option.label}`
        : owned.definition.activationLabel,
      source: `${humanizeLabel(owned.identity.sourceKind)}: ${humanizeLabel(owned.identity.sourceId)}`,
      ...(owned.definition.advancingDie ? { duration: this.#getContributionDuration(owned.definition.effectExpiration.kind) } : {}),
    };
  }

  #hasActiveContribution(source: EffectContributionSource): boolean {
    return source.sourceIds.some((sourceId) => (
      this.#enhancementManager.getContributionsBySource(source.sourceKind, sourceId).length > 0
    ));
  }

  #findAvailableRowForContribution(
    entry: PersistedEnhancementContribution,
  ): EffectAvailableRow | null {
    return this.getAvailableEffectsReadModel().rows.find((row) => (
      this.#doesContributionMatchAvailableRow(entry, row)
    )) ?? null;
  }

  #doesContributionMatchAvailableRow(
    entry: PersistedEnhancementContribution,
    row: EffectAvailableRow,
  ): boolean {
    if (row.type === 'manual_modifier') {
      return entry.sourceKind === 'manual' && entry.sourceId === row.id;
    }
    if (row.type === 'condition') {
      return entry.sourceKind === 'condition' && entry.sourceId === row.id.replace(/^condition:/, '');
    }
    const effectId = row.id.replace(/^custom-effect:/, '');
    const effect = this.#customContentManager.getCustomEffects().find((candidate) => candidate.id === effectId);
    if (!effect) {
      return false;
    }
    const source = getCustomEffectSource(effect);
    return entry.sourceKind === source.sourceKind && source.sourceIds.includes(entry.sourceId);
  }

  #createContributionName(entry: PersistedEnhancementContribution): string {
    return entry.sourceKind === 'manual'
      ? getTargetLabel(entry.target)
      : humanizeLabel(entry.sourceId);
  }

  #getContributionSourceLabel(entry: PersistedEnhancementContribution): string {
    if (entry.sourceKind === 'manual') {
      return 'Manual';
    }
    if (entry.sourceKind === 'condition') {
      return 'Condition';
    }
    if (entry.sourceKind === 'custom-content') {
      return 'Custom Content';
    }
    return humanizeLabel(entry.sourceKind);
  }

  #isManuallyRemovableContribution(entry: PersistedEnhancementContribution): boolean {
    return entry.sourceKind === 'manual'
      || entry.sourceKind === 'condition'
      || entry.sourceKind === 'custom-content';
  }

  #getSourceClearingBehavior(sourceKind: string): string {
    return SOURCE_CLEARING_BEHAVIOR[sourceKind] ?? 'Clear through owning workflow';
  }
}
