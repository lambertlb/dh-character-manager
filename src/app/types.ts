import type {CompilerHandoffSnapshot,CompilerLaunchCoordinator,SrdMarkdownReference} from '../compiler/contracts/browser';
import type { PackStanceRecord } from '../compiler/contracts/model';
import type { OptionCatalogOptionDetail } from './optionCatalogDetails';
import type { RecordCharacterScalarKey } from './scalars/CharacterScalarKey';
import type {
  AppliedEnhancementAmount,
  CharacterPlayBaseIndex,
  CharacterScalarKey,
  CharacterSingletonBaseValues,
  DerivedScalarBreakdown,
  DiceEnhancementAmount,
  EnhancementTemplateAmount,
  FixedEnhancementAmount,
  ResourceChangeTarget,
  AllowanceTemplateEffect,
  CapabilityTemplateEffect,
  NonScalarEnhancementTemplateEffect,
  PlayerManagedRollRule,
  ResourceChangeTemplateEffect,
  ScalarEnhancementTemplate,
  ScalarEnhancementOperation,
  StaticCharacterScalarKey,
} from './scalars/contracts';

export type {
  AppliedEnhancementAmount,
  CharacterPlayBaseIndex,
  CharacterScalarKey,
  CharacterSingletonBaseValues,
  DerivedScalarBreakdown,
  DiceEnhancementAmount,
  EnhancementTemplateAmount,
  FixedEnhancementAmount,
  ResourceChangeTarget,
  AllowanceTemplateEffect,
  CapabilityTemplateEffect,
  NonScalarEnhancementTemplateEffect,
  PlayerManagedRollRule,
  ResourceChangeTemplateEffect,
  ScalarEnhancementTemplate,
  ScalarEnhancementOperation,
  StaticCharacterScalarKey,
} from './scalars/contracts';

export interface LevelingTierOptionDefinition {
  id: string;
  kind: string;
  text: string;
  maxCardLevel?: number;
  choice?: ClassFeatureSubsystemChoice;
}

export interface LevelingTierDefinition {
  tier: number;
  levelRange: [number, number];
  choiceCaption: string;
  chooseCount: number;
  allowPreviousTierOptions: boolean;
  options: LevelingTierOptionDefinition[];
}

export interface CharacterAdvancementOptionState {
  optionId: string;
  selectedBoxIds: string[];
  selectedCount: number;
  workflowState: string;
  resolution: Record<string, unknown> | null;
  contributionIds: string[];
}

export interface CharacterAdvancementTierState {
  tier: number;
  unlocked: boolean;
  optionStates: Record<string, CharacterAdvancementOptionState>;
}

export interface CharacterCompanionTrainingSelection {
  moduleId: string;
  optionId: string;
  boxId: string;
}

export interface CharacterCompanionTrainingState {
  selections: CharacterCompanionTrainingSelection[];
}

export interface CharacterAdvancementHistoryEntry {
  id: string;
  kind: 'choice';
  createdAt: string;
  boxId?: string;
  tier?: number;
  optionId?: string;
  appliedAtLevel?: number;
  contributionIds?: string[];
  notes?: string | null;
}

export interface CharacterMulticlassClaim {
  id?: string;
  sourceKind?: string;
  sourceId?: string;
  requestId?: string;
  contributionId?: string;
  appliedAtLevel?: number;
}

export interface CharacterAdvancementState {
  level: number;
  tierStates: Record<string, CharacterAdvancementTierState>;
  companionTraining: CharacterCompanionTrainingState;
  stanceSelections?: CharacterStanceSelection[];
  history: CharacterAdvancementHistoryEntry[];
  multiclass: {
    availableSlots: number;
    claimedSlots: number;
    claims: CharacterMulticlassClaim[];
  };
}

export interface CharacterStanceSelection {
  moduleId: string;
  level: number;
  stanceId: string;
}

export interface LevelingStancePick {
  level: number;
  stanceId: string | null;
  options: PackStanceRecord[];
}

export interface ProfileTrainingBoxModel {
  id: string;
  selected: boolean;
  disabled: boolean;
}

export interface ProfileTrainingOptionModel {
  id: string;
  name: string;
  text: string;
  maxSelections: number;
  selectedCount: number;
  boxes: ProfileTrainingBoxModel[];
}

export interface ProfileTrainingSummary {
  profileId: string;
  active: boolean;
  sectionId: string | null;
  sectionName: string | null;
  allowance: number;
  selectedCount: number;
  remainingPicks: number;
  options: ProfileTrainingOptionModel[];
}

export interface LevelingOptionSelectionModel {
  optionId: string;
  selectedBoxIds: string[];
}

export interface LevelingTierSelectionModel {
  tier: number;
  unlocked: boolean;
  optionSelections: Record<string, LevelingOptionSelectionModel>;
}

export interface LevelingViewModel {
  currentLevel: number;
  characterName: string;
  totalBudget: number;
  totalSelected: number;
  totalRemaining: number;
  tierSelections: Record<string, LevelingTierSelectionModel>;
  tiers: LevelingTierReadModel[];
  profileTraining: ProfileTrainingSummary;
  stancePicks?: LevelingStancePick[];
  stancePicksAvailable?: boolean;
}

export interface LevelingOptionBoxReadModel {
  id: string;
  selected: boolean;
  disabled: boolean;
}

export interface LevelingOptionBundleReadModel {
  boxes: LevelingOptionBoxReadModel[];
}

export interface LevelingOptionRowReadModel extends LevelingTierOptionDefinition {
  bundles: LevelingOptionBundleReadModel[];
}

export interface LevelingTierReadModel extends Omit<LevelingTierDefinition, 'options'> {
  unlocked: boolean;
  options: LevelingOptionRowReadModel[];
}

export interface CharacterPrimaryClassState {
  slot: 'primary';
  source: 'base';
  classId?: string;
  subclassId?: string;
}

export interface CharacterSecondaryClassState {
  slot: 'secondary';
  source: 'multiclass';
  enabled: boolean;
  requestId?: string;
  contributionId?: string;
  classId?: string;
  subclassId?: string;
}

export interface CharacterClassState {
  primary: CharacterPrimaryClassState;
  secondary: CharacterSecondaryClassState;
}

export type CharacterAncestryMode = 'standard' | 'mixed';

export interface CharacterHeritageState {
  ancestryMode: CharacterAncestryMode;
  primaryAncestryId?: string;
  secondaryAncestryId?: string;
  selectedAncestryFeatureIds: string[];
  communityId?: string;
  transformationId?: string | null;
}

export type CharacterAncestryFeatureSlot = 'primary' | 'secondary';

export interface CharacterTraitState {
  agility: number;
  strength: number;
  finesse: number;
  instinct: number;
  presence: number;
  knowledge: number;
}

export type CharacterTraitId = keyof CharacterTraitState;

export interface CharacterEquipmentItem {
  itemId: string;
  quantity: number;
}

export interface CharacterEquipmentArmor {
  armorId: string;
  markedSlots: number;
}

export interface StartingItemItemGrant {
  kind: 'item';
  itemId: string;
  quantity: number;
}

export interface StartingItemGoldGrant {
  kind: 'gold';
  handfuls: number;
}

export type StartingItemGrant = StartingItemItemGrant | StartingItemGoldGrant;

export interface CharacterStartingEquipmentEntry {
  kind: EquipmentCatalogEntryKind;
  equipmentId: string;
  quantity: number;
}

export interface CharacterEquippedState {
  primaryWeaponId?: string;
  secondaryWeaponId?: string;
  armorId?: string;
  activeNonSlotWeaponIds: string[];
}

export type CharacterEquippedSlot = 'primaryWeaponId' | 'secondaryWeaponId' | 'armorId';

export interface CharacterStartingItemSetState {
  setKey: string;
  classId: string;
  addedAt: string;
  entries?: CharacterStartingEquipmentEntry[];
  grants?: StartingItemGrant[];
}

export interface CharacterEquipmentState {
  availableWeaponIds: string[];
  availableArmors: CharacterEquipmentArmor[];
  availableItems: CharacterEquipmentItem[];
  equipped: CharacterEquippedState;
  startingItemSets?: CharacterStartingItemSetState[];
}

export interface CharacterCardsState {
  owned: string[];
  loadout: string[];
  vault: string[];
  startingCardIds?: string[];
  ownedCardRecords?: CharacterOwnedCardRecord[];
}

export interface ICharacterExperience {
  id: string;
  profileId: string;
  modifierKey: RecordCharacterScalarKey;
  name: string;
  baseModifier: number;
  description?: string;
  sourceKind: string;
  sourceId: string;
  requestId?: string;
  appliedAtLevel?: number;
}

export type CharacterExperienceState = ICharacterExperience[];

export interface CharacterCustomRecord {
  id: string;
  name: string;
  description?: string;
}

export type WeaponAttackTrait =
  | { kind: 'fixed'; traitId: CharacterTraitId }
  | { kind: 'any' }
  | { kind: 'spellcast' };

export interface WeaponDamage {
  terms: Array<{ die: string; dicePerProficiency: number }>;
  modifier: number;
  type: EquipmentWeaponDamageType;
}

export type CharacterCustomWeaponDamage = WeaponDamage;

export interface CharacterCustomWeapon extends CharacterCustomRecord {
  slot: 'primary' | 'secondary';
  attackTrait: WeaponAttackTrait;
  range: string;
  damage: CharacterCustomWeaponDamage;
  burden: string;
  tier: number;
  enhancements?: CharacterCustomEquipmentEnhancement[];
}

export interface CharacterCustomArmorThresholds {
  minor: number;
  major: number;
  severe: number;
}

export interface CharacterCustomArmor extends CharacterCustomRecord {
  baseThresholds: CharacterCustomArmorThresholds;
  armorScore: number;
  armorSlots: number;
  tier: number;
  enhancements?: CharacterCustomEquipmentEnhancement[];
}

export interface CharacterCustomItem extends CharacterCustomRecord {
  itemType: string;
  text: string;
  enhancements?: CharacterCustomEquipmentEnhancement[];
}

export interface CharacterCustomEffect extends CharacterCustomRecord {
  sourceLabel?: string;
  sourceDetailLabel?: string;
  description?: string;
  sourceKind?: string;
  sourceId?: string;
  appliedAtLevel?: number;
  enhancements?: CharacterCustomEquipmentEnhancement[];
}

export type EnhancementTemplateDurationKind = 'while_equipped' | 'while_carried' | 'until_next_rest' | ContributionDuration;

export interface EnhancementTemplateDuration {
  kind: EnhancementTemplateDurationKind;
}

export type EnhancementProfileApplicability =
  | { scope: 'primary' | 'sourceProfile' | 'all' }
  | { scope: 'profileKind'; profileKind: ClassFeatureModuleProfileKind };

export interface EnhancementTemplateRecord {
  id: string;
  name?: string;
  sourceText?: string;
  duration: EnhancementTemplateDuration;
  effects: ScalarEnhancementTemplate[];
  profile?: EnhancementProfileApplicability;
}

export interface EnhancementTemplateTrigger {
  timing: string;
  event: string;
}

export type InspectedScalarEnhancementTemplate = ScalarEnhancementTemplate & {readonly scope?:'primary_weapon_attack'|'roll_total'|'selected_experience'};
export type LegacyPlayerManagedRollRule = Omit<PlayerManagedRollRule,'rule'|'handling'> & {readonly rule:'add_damage_die_discard_lowest'|'add_damage_die_on_max_result'|'upgrade_success_to_critical'|'disadvantage_on_targeting_rolls'|'advantage_on_targeting_rolls';readonly handling?:never};
export interface AlternateWeaponProfileTemplateEffect {readonly type:'alternate_profile';readonly traitId:CharacterTraitId;readonly range:string;readonly damage:{readonly die:string;readonly type?:EquipmentWeaponDamageType}}
export interface ResourceCostTemplateEffect {readonly type:'resource_cost';readonly resource:'stress';readonly amount:number}
export interface ExtraTargetTemplateEffect {readonly type:'extra_target';readonly count:number;readonly scope:'within_weapon_range'}
export type MoveTemplateEffect = {readonly type:'move';readonly subject:'target';readonly toRange:'Melee';readonly forced:true} | {readonly type:'move';readonly subject:'targets';readonly toRange:'Close';readonly forced:true};
export type InspectedEnhancementTemplateEffect = InspectedScalarEnhancementTemplate | NonScalarEnhancementTemplateEffect | LegacyPlayerManagedRollRule | AlternateWeaponProfileTemplateEffect | ResourceCostTemplateEffect | ExtraTargetTemplateEffect | MoveTemplateEffect;
export type InspectedEnhancementTemplateDuration = EnhancementTemplateDuration | {readonly kind:'persistent'};
export type InspectedEnhancementTarget = {readonly scope:'self'} | {readonly scope:'target';readonly range?:'Melee'|'Very Close'} | {readonly scope:'targets_in_range';readonly range:'Melee'};
export interface InspectedEnhancementTemplateRecord extends Omit<EnhancementTemplateRecord,'duration'|'effects'> {
 duration?:InspectedEnhancementTemplateDuration;trigger?:EnhancementTemplateTrigger;target?:InspectedEnhancementTarget;effects:InspectedEnhancementTemplateEffect[];
}
export type ItemUseEnhancementTemplateRecord = Omit<EnhancementTemplateRecord,'duration'|'effects'|'profile'> & {duration?:EnhancementTemplateDuration;profile?:EnhancementProfileApplicability & {scope:'primary'};trigger?:EnhancementTemplateTrigger & {timing:'on_use';event:'item_use'};effects:Array<ScalarEnhancementTemplate|ResourceChangeTemplateEffect>};

export interface EnhancementEffectPlanEntry<Effect extends InspectedEnhancementTemplateEffect> {
  templateId: string;
  duration?: InspectedEnhancementTemplateDuration;
  trigger?: EnhancementTemplateTrigger;
  profile?: EnhancementProfileApplicability;
  target?:InspectedEnhancementTarget;
  effect: Effect;
}

export interface EnhancementEffectPlan {
  inspectionOnlyRecords:InspectedEnhancementTemplateRecord[];
  itemUseRecords:ItemUseEnhancementTemplateRecord[];
  records: InspectedEnhancementTemplateRecord[];
  scalarRecords: EnhancementTemplateRecord[];
  resourceChanges: Array<EnhancementEffectPlanEntry<ResourceChangeTemplateEffect>>;
  allowances: Array<EnhancementEffectPlanEntry<AllowanceTemplateEffect>>;
  capabilities: Array<EnhancementEffectPlanEntry<CapabilityTemplateEffect>>;
  playerManagedRules: Array<EnhancementEffectPlanEntry<PlayerManagedRollRule|LegacyPlayerManagedRollRule>>;
}

export type CharacterCustomEquipmentEnhancementDurationKind = EnhancementTemplateDurationKind;
export type CharacterCustomEquipmentEnhancementDuration = EnhancementTemplateDuration;
export type CharacterCustomEquipmentEnhancementEffect = ScalarEnhancementTemplate;
export type CharacterCustomEquipmentEnhancement = EnhancementTemplateRecord;

export interface CharacterCustomContentState {
  weapons: CharacterCustomWeapon[];
  armor: CharacterCustomArmor[];
  items: CharacterCustomItem[];
  effects: CharacterCustomEffect[];
}

export type CharacterCustomContentKind = 'weapon' | 'armor' | 'item' | 'effect';

export type CharacterCustomContentRecord =
  | CharacterCustomWeapon
  | CharacterCustomArmor
  | CharacterCustomItem
  | CharacterCustomEffect;

export interface ExperienceInput {
  profileId: string;
  name: string;
  description?: string | null;
  sourceKind?: string | null;
  sourceId?: string | null;
  requestId?: string | null;
  appliedAtLevel?: number | null;
}

export type ExperienceValidationReason = 'blank-name' | 'duplicate-name' | 'capacity-complete';

export interface ExperienceValidationResult {
  isValid: boolean;
  normalizedName: string;
  reason: ExperienceValidationReason | null;
  message: string | null;
}

export interface ExperienceCounters {
  addedCount: number;
  allowedCount: number;
  remainingAllowed: number;
  pendingRequests: number;
  startingRequired: number;
  startingRemaining: number;
  outstandingCount: number;
}

export interface ExperienceModifierBreakdown {
  base: number;
  bonus: number;
  total: number;
  contributions: PersistedEnhancementContribution[];
}

export interface ExperienceBonusRequestState {
  request: DerivedDataRequest;
  requiredCount: number;
  bonusAmount: number;
  selectedExperienceIds: string[];
  selectedCount: number;
  canApply: boolean;
  status: string;
}

export interface ExperiencesManager extends IBuildCompletionProvider {
  listExperiences(profileId: string): ICharacterExperience[];
  getCounters(profileId: string): ExperienceCounters;
  getPendingNewExperienceRequests(profileId: string): DerivedDataRequest[];
  getPendingExperienceBonusRequests(profileId: string): ExperienceBonusRequestState[];
  toggleExperienceBonusSelection(profileId: string, requestId: string, experienceId: string): ExperienceBonusRequestState | null;
  resolveExperienceBonusRequest(profileId: string, requestId: string): EnhancementEntry | null;
  reconcileNewExperienceRequests(profileId: string): ICharacterExperience[];
  getExperienceModifierBreakdown(profileId: string, experienceId: string): ExperienceModifierBreakdown;
  validateExperienceName(profileId: string, name: string, options?: { excludeId?: string | null }): ExperienceValidationResult;
  validateExperienceInput(input: ExperienceInput, options?: { excludeId?: string | null }): ExperienceValidationResult;
  createExperience(input: ExperienceInput): ICharacterExperience;
  resolveNewExperienceRequest(requestId: string, input: ExperienceInput): ICharacterExperience | null;
  updateExperience(id: string, input: ExperienceInput): ICharacterExperience | null;
  deleteExperience(profileId: string, id: string): boolean;
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface CharacterCustomContentWeaponEditorModel {
  fields: {
    slotOptions: SelectOption[];
    traitOptions: SelectOption[];
    rangeOptions: SelectOption[];
    damageTypeOptions: SelectOption[];
    burdenOptions: SelectOption[];
  };
  enhancements: CharacterCustomContentEnhancementEditorModel[];
}

export interface CharacterCustomContentArmorEditorModel {
  fields: {
    tierOptions: SelectOption[];
  };
  enhancements: CharacterCustomContentEnhancementEditorModel[];
}

export interface CharacterCustomContentItemEditorModel {
  fields: {
    itemTypeOptions: SelectOption[];
  };
  enhancements: CharacterCustomContentEnhancementEditorModel[];
}

export interface CharacterCustomContentEffectAuthoringInput {
  recordId?: string;
  name: string;
  description?: string;
  enhancements: CharacterCustomContentEquipmentEnhancementAuthoringInput[];
}

export interface CharacterCustomContentEffectEditorEntryModel {
  mode: 'create' | 'edit';
  recordId?: string;
  values: {
    name: string;
    description: string;
  };
  enhancements: CharacterCustomContentEnhancementEditorModel[];
}

export interface CharacterCustomContentEffectEditorModel {
  effects: CharacterCustomContentEffectEditorEntryModel[];
}

export type CharacterCustomContentCreateWeaponInput = {
  id?: string;
  name: string;
  description?: string;
  slot: CharacterCustomWeapon['slot'];
  attackTrait: WeaponAttackTrait;
  range: string;
  damage: CharacterCustomWeaponDamage;
  burden: string;
  tier: number;
  enhancements?: CharacterCustomEquipmentEnhancement[];
  notes?: string;
};

export type CharacterCustomContentCreateArmorInput = {
  id?: string;
  name: string;
  description?: string;
  baseThresholds: CharacterCustomArmorThresholds;
  armorScore: number;
  armorSlots: number;
  tier: number;
  enhancements?: CharacterCustomEquipmentEnhancement[];
  notes?: string;
};

export type CharacterCustomContentCreateItemInput = {
  id?: string;
  name: string;
  description?: string;
  itemType: string;
  text?: string;
  enhancements?: CharacterCustomEquipmentEnhancement[];
  notes?: string;
};

export type CharacterCustomContentCreateEffectInput = {
  id?: string;
  description?: string;
  sourceKind?: string;
  sourceId?: string;
  sourceLabel?: string;
  sourceDetailLabel?: string;
  appliedAtLevel?: number;
  enhancements?: CharacterCustomEquipmentEnhancement[];
  notes?: string;
};

export type CharacterCustomContentRecordReference =
  | {
    kind: 'weapon';
    record: CharacterCustomWeapon;
  }
  | {
    kind: 'armor';
    record: CharacterCustomArmor;
  }
  | {
    kind: 'item';
    record: CharacterCustomItem;
  }
  | {
    kind: 'effect';
    record: CharacterCustomEffect;
  };

export type CharacterCustomContentDeleteReferenceKind =
  | 'equipment:available-weapon'
  | 'equipment:equipped-primary-weapon'
  | 'equipment:equipped-secondary-weapon'
  | 'equipment:available-armor'
  | 'equipment:equipped-armor'
  | 'equipment:available-item'
  | 'derived-data:request'
  | 'derived-data:contribution';

export interface CharacterCustomContentDeleteReference {
  kind: CharacterCustomContentDeleteReferenceKind;
  count: number;
}

export interface CharacterCustomContentDeleteInspection {
  record: CharacterCustomContentRecordReference;
  references: CharacterCustomContentDeleteReference[];
}

export interface CharacterOwnedCardRecord {
  cardId: string;
  sourceKind?: string;
  sourceId?: string;
  requestId?: string;
  appliedAtLevel?: number;
}

export interface DomainCardLoadoutRules {
  countsAgainstLimit?: boolean;
  moveToVaultOnUse?: boolean;
  caresAboutLoadoutComposition?: boolean;
}

export interface DomainCardEffectHandling {
  authoredTextVisible: true;
  autoApplyDerivedEffects: false;
  autoApplyEffects: false;
}

export interface DomainCardsAccessibleDomain {
  id: string;
  name: string;
  classId?: string;
  className?: string;
}

export interface DomainCardCatalogEntry {
  id: string;
  title: string;
  domainId?: string;
  domainName: string;
  level?: number;
  cardKind: string;
  recallCost?: number;
  text: string;
  contentBlocks?: DomainCardContentBlock[];
  loadoutRules?: DomainCardLoadoutRules;
  effectHandling?: DomainCardEffectHandling;
  isOwned: boolean;
  location: 'loadout' | 'vault' | null;
  canAcquire: boolean;
  acquisitionBlockedReason?: string;
}

export type SubclassCardSource = 'primary' | 'multiclass';

export interface ActiveSubclassCardDetailReadModel extends DomainCardCatalogEntry {
  subclassSource: SubclassCardSource;
  classId: string;
  subclassId: string;
  subclassName: string;
  sourceLabel: string;
}

export interface DomainCardsLoadoutState {
  limit: number;
  occupiedCount: number;
  countedCardIds: string[];
  exemptCardIds: string[];
}

export interface DomainCardsOwnershipReadModel {
  ownedDomainCardIds: string[];
  ownedSubclassCardIds: string[];
}

export type DomainCardContentBlock =
  | {
    kind: 'text';
    text: string;
  }
  | {
    kind: 'options';
    leadIn?: string;
    items: DomainCardOptionItem[];
  };

export interface DomainCardOptionItem {
  name?: string;
  text: string;
}

export type EquipmentCatalogEntryKind = 'weapon' | 'armor' | 'item';

export type EquipmentWeaponDamageType = 'physical' | 'magic' | 'physical-or-magic';

export type EquipmentCatalogSuggestedSlot = 'primaryWeapon' | 'secondaryWeapon' | 'armor';

export interface EquipmentCatalogEntry {
  attackTrait?: WeaponAttackTrait;
  damage?: WeaponDamage;
  sourceGranted?: true;
  id: string;
  title: string;
  kind: EquipmentCatalogEntryKind;
  source: 'pack' | 'custom';
  tier?: number;
  damageType?: EquipmentWeaponDamageType;
  slot?: string;
  doesNotOccupyWeaponSlot?: true;
  subtitle: string;
  summary: string;
  detailLines: string[];
  featureLines: string[];
  enhancementLines?: string[];
  enhancementDetailLines?: string[];
  tableMeta: Record<string, string>;
  suggestedSlot?: EquipmentCatalogSuggestedSlot;
}

export interface EquipmentGrant {
  id: string;
  kind: 'weapon';
  equipmentId: string;
  condition: { kind: 'no_active_weapons' };
  effectiveSlot: 'primary';
}

export interface ClassPackReadModelFeature {
  patronDieByLevel?: PatronDieLevel[];
  playResource?: 'favor' | 'prayer-dice' | 'slayer-dice';
  equipmentGrants?: EquipmentGrant[];
  id: string;
  name: string;
  text: string;
  kind: 'feature' | 'hope' | 'foundation' | 'upgrade';
  buildChoices: ClassPackReadModelBuildChoice[];
  runtimeActions: FeatureActionDefinition[];
}

export type FeatureActionSourceKind = 'class' | 'subclass' | 'subsystem_training' | 'domain-card';
export type FeatureActionRechargeKind = 'short_rest' | 'long_rest' | 'next_rest';
export type FeatureActionExpirationKind = 'manual' | 'scene' | 'next_rest' | 'next_long_rest';

export interface FeatureActionTargetInput {
  kind: 'singleton_scalar';
  label: string;
  category: string;
  required: true;
}

export type FeatureActionEnhancementAmount = EnhancementTemplateAmount | { readonly kind: 'spellcast_trait' };

export interface FeatureActionEnhancement {
  id: string;
  name?: string;
  sourceText?: string;
  effects: Array<{
    type: 'modifier';
    target: ScalarEnhancementTemplate['target'];
    operation: ScalarEnhancementOperation;
    amount: FeatureActionEnhancementAmount;
  }>;
}

export interface FeatureActionOption {
  id: string;
  label: string;
  sourceText: string;
  targetInput?: FeatureActionTargetInput;
  enhancements: FeatureActionEnhancement[];
  outcomes: FeatureActionOutcome[];
}

export type FeatureActionOutcome =
  | { kind: 'adjust_profile_counter'; stateField: CharacterProfileCounterKey; operation: 'add' | 'subtract'; amount: number }
  | { kind: 'adjust_primary_resource'; resource: 'hope' | 'stress'; operation: 'add' | 'subtract'; amount: number };

export interface AdvancingActionDie {
  target: StaticCharacterScalarKey;
  dieSizesByLevel: readonly { readonly level: number; readonly dieSize: number }[];
}

export interface FeatureActionDefinition {
  advancingDie?: AdvancingActionDie;
  id: string;
  activationLabel: string;
  sourceText: string;
  usageLimit?: { count: number };
  recharge?: { kind: FeatureActionRechargeKind };
  effectExpiration: { kind: FeatureActionExpirationKind };
  selectionCount: number;
  options: FeatureActionOption[];
}

/** Canonical pack leaves preserve omission; presentation adapters own defaults. */
export type DeepReadonly<T> = T extends string|number|boolean|symbol|bigint|null|undefined ? T : T extends readonly (infer Item)[] ? readonly DeepReadonly<Item>[] : T extends object ? {readonly [Key in keyof T]:DeepReadonly<T[Key]>} : T;
export type PackFeatureActionOptionRecord = DeepReadonly<Omit<FeatureActionOption,'outcomes'>> & {readonly outcomes?:DeepReadonly<FeatureActionOption['outcomes']>};
export type PackFeatureActionRecord = DeepReadonly<Omit<FeatureActionDefinition,'options'>> & {readonly options:readonly PackFeatureActionOptionRecord[]};

export interface ClassPackReadModelBuildChoiceOption {
  id: string;
  label: string;
  value: string;
}

export type ClassPackReadModelBuildChoice =
  | {
    id: string;
    label: string;
    kind: 'single_select';
    sourceText: string;
    required: boolean;
    options: ClassPackReadModelBuildChoiceOption[];
  }
  | {
    id: string;
    label: string;
    kind: 'number';
    sourceText: string;
    required: boolean;
    min: number;
    max: number;
    step: number;
  };

export interface StanceCatalog {
  moduleId: string;
  stances: PackStanceRecord[];
  flowStateCardId?: string;
}

export interface MartialStanceLearningReadModel {
  moduleId: string;
  subclassId: string;
  foundationFeatureId: string;
  flowStateCardId?: string;
  known: PackStanceRecord[];
}

export interface MartialStanceActivationInput {
  stanceId: string;
  cost: 'focus' | 'stress';
  traitId?: CharacterTraitId;
}

export interface MartialStanceReadModel extends MartialStanceLearningReadModel {
  focus: number;
  focusMaximum: number;
  refocusAvailable: boolean;
  active: PackStanceRecord | null;
  activeTraitId?: CharacterTraitId;
  canSwitchWithStress: boolean;
  traitChoices: Array<{ id: CharacterTraitId; label: string }>;
  defaultTraitId: CharacterTraitId;
}

export interface ClassPackReadModelSubclass {
  id: string;
  classId: string;
  name: string;
  description: string;
  foundationFeatureText: string;
  spellcastTraitId?: CharacterTraitId;
  features: ClassPackReadModelFeature[];
  stanceCatalog?: StanceCatalog;
}

export interface ClassPackReadModelStartingInventoryChoice {
  id: string;
  label: string;
  choose: number;
  options: string[];
}

export interface ClassPackReadModelStartingInventorySummary {
  guidance?: string[];
  take: string[];
  choices: ClassPackReadModelStartingInventoryChoice[];
}

export interface ClassPackReadModelPrompt {
  sourceLabel?: string;
  id: string;
  text: string;
}

export interface ClassPackAdvancementOption {
  id: string;
  tier: 2 | 3 | 4;
  name: string;
  text: string;
  maxSelections: 1;
  choice: ClassFeatureSubsystemChoice;
}

export interface ClassPackReadModelClass {
  valueCatalogs?: ClassFeatureSubsystemValueCatalog[];
  advancementOptions?: ClassPackAdvancementOption[];
  baseValues?: Partial<CharacterSingletonBaseValues>;
  id: string;
  name: string;
  description: string;
  overviewText: string;
  domains: string[];
  startingStats: string[];
  startingEvasion: number;
  startingHitPoints: number;
  startingStress: number;
  classItems: string[];
  startingInventory: ClassPackReadModelStartingInventorySummary;
  suggestedTraits: string[];
  suggestedLoadout: string[];
  backgroundQuestionPrompts: ClassPackReadModelPrompt[];
  connectionQuestionPrompts: ClassPackReadModelPrompt[];
  features: ClassPackReadModelFeature[];
  subclasses: ClassPackReadModelSubclass[];
}

export interface ClassPackReadModel {
  classes: ClassPackReadModelClass[];
}

export type ClassFeatureModuleProfileKind = 'companion' | 'reference';
export type ClassFeatureModeKind = 'alternateForm';
export type ClassFeatureModuleSourceKind = 'classFeature' | 'subclassFoundation' | 'subclassCard';
export type ClassFeatureModuleSourceOwnership = 'primary' | 'secondary' | 'acquiredSubclassCard';

export interface ClassFeatureModuleSourceLink {
  sourceKind: ClassFeatureModuleSourceKind;
  sourceId: string;
  referenceText: string;
  externalSectionId: string;
}

export interface ClassFeatureModuleProfileMetadata {
  profileKind: ClassFeatureModuleProfileKind;
  defaultLabel: string;
  baseValues: Partial<CharacterSingletonBaseValues>;
}

export interface ClassFeatureModeMetadata {
  kind: ClassFeatureModeKind;
  defaultLabel: string;
}

export type ClassFeatureModuleProfileApplicability = EnhancementProfileApplicability;

export type ClassFeatureModuleEnhancementEffect = ScalarEnhancementTemplate & { scope?: string };

export interface ClassFeatureModuleEnhancementTemplate {
  id: string;
  name?: string;
  sourceText?: string;
  duration: { kind: 'persistent' };
  effects: ClassFeatureModuleEnhancementEffect[];
  profile: ClassFeatureModuleProfileApplicability;
}

export interface ClassFeatureModuleEnhancementRequestTemplate {
  id: string;
  name?: string;
  sourceText?: string;
  prompt: string;
  input: {
    kind: 'experience' | 'singleton_scalar';
    label: string;
    required: true;
    category?: string;
  };
  enhancement: ClassFeatureModuleEnhancementTemplate;
}

export interface ClassFeatureModuleFeature {
  id: string;
  name: string;
  text: string;
  enhancements: ClassFeatureModuleEnhancementTemplate[];
}

export interface ClassFeatureModuleAttack {
  range: string;
  trait: string;
  damage: string;
  damageType: string;
}

export type ClassFeatureModuleComposition =
  | {
    kind: 'evolved';
    eligibleSourceTiers: number[];
    sourceOptionCount: 1;
    retainsSourceOption: true;
    damageBonus: number;
    sourceTraitBonus: number;
    evasionBonus: number;
    damageDieSteps?: number;
  }
  | {
    kind: 'hybrid';
    eligibleSourceTiers: number[];
    sourceOptionCount: number;
    advantageCount: number;
    featureCount: number;
    additionalActivationCosts: ClassFeatureModuleActivationCost[];
  };

export interface ClassFeatureModuleOption {
  id: string;
  kind: 'fixed' | 'evolved' | 'hybrid';
  name: string;
  text: string;
  tier?: number;
  examples: string[];
  traitBonus?: { trait: string; value: number };
  evasionBonus?: number;
  attack?: ClassFeatureModuleAttack;
  advantages: string[];
  features: ClassFeatureModuleFeature[];
  enhancements: ClassFeatureModuleEnhancementTemplate[];
  enhancementRequestTemplates: ClassFeatureModuleEnhancementRequestTemplate[];
  composition?: ClassFeatureModuleComposition;
}

export type ClassFeatureModuleActivationSourceKind = ClassFeatureModuleSourceKind | 'classHopeFeature';
export type ClassFeatureModuleActivationCost =
  | { resource: 'stress'; operation: 'mark'; amount: number }
  | { resource: 'hope'; operation: 'spend'; amount: number };

export interface ClassFeatureModuleActivationMode {
  id: string;
  label: string;
  source: { sourceKind: ClassFeatureModuleActivationSourceKind; sourceId: string };
  costs: ClassFeatureModuleActivationCost[];
  waivesModeId?: string;
  input?: {
    id: string;
    kind: 'singleton_scalar';
    label: string;
    category: string;
    required: true;
    enhancements: ClassFeatureModuleEnhancementTemplate[];
  };
}

export interface ClassFeatureModuleCapability {
  id: string;
  state: 'unavailable' | 'hidden' | 'retained';
}

export interface ClassFeatureModuleReminder {
  id: string;
  runtimeModeKind: ClassFeatureModeKind;
  sourceKind: ClassFeatureModuleActivationSourceKind;
  sourceId: string;
}

interface ClassFeatureModuleBase {
  id: string;
  name: string;
  text: string;
  sourceOwnership: ClassFeatureModuleSourceOwnership;
  sourceLink: ClassFeatureModuleSourceLink;
  profile: ClassFeatureModuleProfileMetadata | null;
  runtimeMode: ClassFeatureModeMetadata | null;
}

export interface ClassFeatureOptionCatalogModule extends ClassFeatureModuleBase {
  kind: 'optionCatalog';
  profile: null;
  runtimeMode: ClassFeatureModeMetadata;
  actionLabel: string;
  choiceGuidance: { advantages: string } | null;
  options: ClassFeatureModuleOption[];
  activationModes: ClassFeatureModuleActivationMode[];
  runtimeCapabilities: ClassFeatureModuleCapability[];
  runtimeReminders: ClassFeatureModuleReminder[];
}

export interface ClassFeatureSubsystemSection {
  id: string;
  kind: string;
  name: string;
  text: string;
  step?: number;
}

export interface ClassFeatureSubsystemLevelUpOption {
  id: string;
  name: string;
  text: string;
  maxSelections: number;
  enhancements: ClassFeatureModuleEnhancementTemplate[];
  enhancementRequestTemplates: ClassFeatureModuleEnhancementRequestTemplate[];
  choice: ClassFeatureSubsystemChoice | null;
  runtimeActions: FeatureActionDefinition[];
}

export interface ClassFeatureSubsystemValueCatalog {
  id: string;
  values: Array<{ value: number; label: string }>;
}

export interface ClassFeatureSubsystemChoice {
  input: { kind: 'choice'; label: string; required: true };
  options: Array<{
    id: string;
    label: string;
    resolution: {
      kind: 'scalar_step';
      target: StaticCharacterScalarKey;
      catalogId: string;
      direction: -1 | 1;
    };
  }>;
}

export interface ClassFeatureSubsystemCounterPolicy {
  id: string;
  stateField: CharacterProfileCounterKey;
  maximumKey: StaticCharacterScalarKey;
  markOnDamage?: number;
  unavailableWhenFull?: boolean;
  recoveries: Array<{
    trigger: 'long_rest_start' | 'primary_downtime_stress_cleared';
    amount: { kind: 'fixed'; value: number } | { kind: 'matching_amount' };
  }>;
}

export interface ClassFeatureSubsystemSetupField {
  id: string;
  label: string;
  inputKind: 'text' | 'textarea' | 'select';
  required: boolean;
  helpText: string;
  options: string[];
  semanticRole?: 'identityName';
}

export interface ClassFeatureSubsystemTrainingBonus {
  sourceKind: 'subclassCard';
  sourceId: string;
  count: number;
}

export interface ClassFeatureSubsystemTrainingAllowance {
  startingLevel: number;
  picksPerLevel: number;
  bonuses: ClassFeatureSubsystemTrainingBonus[];
}

export interface ClassFeatureSubsystemSheetModule extends ClassFeatureModuleBase {
  kind: 'subsystemSheet';
  profile: ClassFeatureModuleProfileMetadata;
  runtimeMode: null;
  sections: ClassFeatureSubsystemSection[];
  setupFields: ClassFeatureSubsystemSetupField[];
  setupGuidance: { text: string } | null;
  experiences: {
    text: string;
    startingCount: number;
    startingModifier: number;
    newExperienceModifier: number;
    examples: string[];
    ruleSectionIds: string[];
  } | null;
  attack: {
    text: string;
    damage: string;
    range: string;
    damageTypes: string[];
    descriptionFieldId: string;
    damageTypeFieldId: string;
    ruleSectionIds: string[];
  } | null;
  stress: {
    text: string;
    rules: string[];
    recoveryRules: string[];
    damageHandling: string;
  } | null;
  valueCatalogs: ClassFeatureSubsystemValueCatalog[];
  counterPolicies: ClassFeatureSubsystemCounterPolicy[];
  levelUpOptions: ClassFeatureSubsystemLevelUpOption[];
  trainingAllowance: ClassFeatureSubsystemTrainingAllowance | null;
}

export interface ClassFeatureReferenceModule extends ClassFeatureModuleBase {
  kind: 'reference';
}

export type ClassFeatureModuleDescriptor =
  | ClassFeatureOptionCatalogModule
  | ClassFeatureSubsystemSheetModule
  | ClassFeatureReferenceModule;

export interface ClassFeatureModulePackReadModel {
  modules: ClassFeatureModuleDescriptor[];
}

export interface HeritagePackReadModelFeature {
  id: string;
  name: string;
  text: string;
}

export interface HeritagePackReadModelAncestry {
  id: string;
  name: string;
  description: string;
  features: HeritagePackReadModelFeature[];
}

export interface HeritagePackReadModelCommunity {
  id: string;
  name: string;
  description: string;
  feature: HeritagePackReadModelFeature | null;
}

export interface HeritagePackReadModelTransformation {
  id: string;
  name: string;
  text: string;
  features: HeritagePackReadModelFeature[];
  questions: ClassPackReadModelPrompt[];
}

export interface HeritagePackReadModel {
  ancestries: HeritagePackReadModelAncestry[];
  communities: HeritagePackReadModelCommunity[];
  transformations: HeritagePackReadModelTransformation[];
}

export interface CharacterInfoIdentityReadModel {
  name: string;
  portrait: ICharacterPortraitMetadata | null;
  level: number;
  className: string | null;
  subclassName: string | null;
  ancestryNames: string[];
  communityName: string | null;
}

export interface CharacterInfoHeritageReadModel {
  ancestries: HeritagePackReadModelAncestry[];
  community: HeritagePackReadModelCommunity | null;
  selectedAncestryFeatures: HeritagePackReadModelFeature[];
  communityFeature: HeritagePackReadModelFeature | null;
  transformation: HeritagePackReadModelTransformation | null;
}

export interface CharacterInfoClassReferenceReadModel {
  classDescription: string | null;
  classOverviewText: string | null;
  subclassDescription: string | null;
  subclassFoundationFeatureText: string | null;
  classFeatures: ClassPackReadModelFeature[];
}

export interface CharacterInfoReadModel {
  character: CharacterInfoIdentityReadModel;
  description: string | null;
  heritage: CharacterInfoHeritageReadModel;
  classReference: CharacterInfoClassReferenceReadModel;
}

export interface TraitsPackReadModelEntry {
  id: CharacterTraitId;
  name: string;
  description: string;
}

export interface TraitsPackReadModel {
  traits: TraitsPackReadModelEntry[];
}

export interface LevelingPackReadModel {
  tiers: LevelingTierDefinition[];
}

export interface EquipmentPackReadModel {
  primaryWeapons: EquipmentCatalogEntry[];
  secondaryWeapons: EquipmentCatalogEntry[];
  armors: EquipmentCatalogEntry[];
  items: EquipmentCatalogEntry[];
  suggested: EquipmentCatalogEntry[];
}

export interface StartingItemsPackReadModelOption {
  grant: StartingItemGrant;
  selectionId: string;
  label: string;
  selected: boolean;
}

export interface StartingItemsPackReadModelSuggestedGearOption {
  kind: EquipmentCatalogEntryKind;
  equipmentId: string;
  selectionKey: string;
  label: string;
  quantity: number;
  selected: boolean;
}

export interface StartingItemsPackReadModelChoice {
  id: string;
  label: string;
  choose: number;
  options: StartingItemsPackReadModelOption[];
  selectedCount: number;
  isValid: boolean;
  message: string;
}

export interface StartingItemsPackReadModel {
  guidance?: string[];
  classId: string | null;
  startingSetKey: string | null;
  className: string | null;
  suggestedGear: StartingItemsPackReadModelSuggestedGearOption[];
  take: StartingItemsPackReadModelOption[];
  choices: StartingItemsPackReadModelChoice[];
  hasEntries: boolean;
  isAvailable: boolean;
  canAdd: boolean;
  alreadyAdded: boolean;
  message: string;
  addButtonTitle: string;
}

export interface CardsPackReadModel {
  availableCards: DomainCardCatalogEntry[];
}

export interface ClassFeatureProfileSetupPackReadModel {
  setupStates: ClassFeatureProfileSetupState[];
}

export interface CustomContentPackReadModel {
  equipment: EquipmentPackReadModel;
}

export interface ExperiencesPackReadModel {
  modifierOptions: string[];
}

export interface EffectsConditionPackReadModelEntry {
  id: string;
  name: string;
  text: string;
  enhancements?: unknown[];
}

export interface EffectsPackReadModel {
  conditions: EffectsConditionPackReadModelEntry[];
}

export interface EnhancementProvenanceReadModel {
  name: string;
  source: string;
}

export type EquipmentModePackReadModel = 'startingItems' | 'weapons' | 'armor' | 'items';

export interface EquipmentModeContextReadModel {
  key: string;
  defaultMode: EquipmentModePackReadModel;
}

export interface SelectedEquipmentSummary {
  primaryWeapon: EquipmentCatalogEntry | null;
  secondaryWeapon: EquipmentCatalogEntry | null;
  activeNonSlotWeapons: EquipmentCatalogEntry[];
  armor: EquipmentCatalogEntry | null;
  items: Array<{
    itemId: string;
    quantity: number;
    entry: EquipmentCatalogEntry | null;
  }>;
}

export interface EquipmentPlayDetailReadModel {
  subtitle: string;
  summary: string;
  featureSummary: string;
  detailLines: string[];
  featureLines: string[];
  enhancementLines: string[];
  enhancementDetailLines: string[];
}

export interface EquipmentPlayWeaponReadModel extends EquipmentPlayDetailReadModel {
  sourceGranted?: true;
  weaponId: string;
  active: boolean;
  activationDisabled: boolean;
  activationDisabledReason?: string;
  name: string;
  slot: string;
  tier: string;
  burden: string;
  damageAmount: string;
  damageType: string;
  range: string;
  hands: string;
  trait: string;
  traitRange: string;
  damage: string;
  canRemove: boolean;
  removeDisabledReason?: string;
}

export interface EquipmentPlayArmorReadModel extends EquipmentPlayDetailReadModel {
  armorId: string;
  active: boolean;
  name: string;
  tier: string;
  armorScore: string;
  armorSlots: string;
  baseThresholds: string;
  thresholds: string;
  score: string;
  canRemove: boolean;
  removeDisabledReason?: string;
}

export interface EquipmentPlayItemReadModel extends EquipmentPlayDetailReadModel {
  itemId: string;
  name: string;
  type: string;
  quantity: number;
  supportsUse: boolean;
  canUse: boolean;
  useDisabledReason?: string;
  canRemove: boolean;
  canIncrementQuantity: boolean;
  incrementDisabledReason?: string;
  canDecrementQuantity: boolean;
  decrementDisabledReason?: string;
  description: string;
}

export interface EquipmentPlayReadModel {
  weapons: EquipmentPlayWeaponReadModel[];
  armors: EquipmentPlayArmorReadModel[];
  items: EquipmentPlayItemReadModel[];
}

export interface CharacterSheetDerivedValueReadModel {
  label: string;
  target: CharacterScalarKey;
  value: number;
  breakdown: DerivedScalarBreakdown;
  breakdownLines: string[];
}

export interface CharacterSheetIdentityReadModel {
  characterName: string;
  heritage: string;
  className: string;
  subclassName: string;
  level: number;
}

export interface CharacterSheetDefenseReadModel {
  damageThresholdsAvailable: boolean;
  evasion: CharacterSheetDerivedValueReadModel;
  armorScore: CharacterSheetDerivedValueReadModel;
  majorDamageThreshold: CharacterSheetDerivedValueReadModel;
  severeDamageThreshold: CharacterSheetDerivedValueReadModel;
}

export interface CharacterSheetTraitReadModel {
  id: CharacterTraitId;
  label: string;
  baseValue: number;
  effectiveValue: number;
  breakdown: TraitBreakdown | DerivedScalarBreakdown;
  breakdownLines: string[];
}

export interface CharacterSheetMarkedTrackReadModel {
  marked: number;
  maximum: number;
  maximumDetails: CharacterSheetDerivedValueReadModel;
  readOnly: boolean;
}

export interface CharacterSheetHopeReadModel {
  current: number;
  maximum: number;
  maximumDetails: CharacterSheetDerivedValueReadModel;
  readOnly: boolean;
}

export interface CharacterGoldReadModel {
  goldHandfuls: number;
  handfuls: number;
  bags: number;
  chest: number;
}

export interface CharacterSheetResourceReadModel {
  hitPoints: CharacterSheetMarkedTrackReadModel;
  stress: CharacterSheetMarkedTrackReadModel;
  hope: CharacterSheetHopeReadModel;
  armorSlots: CharacterSheetMarkedTrackReadModel;
  gold: CharacterGoldReadModel;
}

export interface CharacterSheetWeaponReadModel {
  slot: 'primary' | 'secondary' | 'non-slot';
  id: string;
  name: string;
  trait?: string;
  range?: string;
  damageDisplay: string;
  equipmentDetail: EquipmentCatalogEntry | null;
}

export interface CharacterSheetInventoryItemReadModel {
  itemId: string;
  quantity: number;
  entry: EquipmentCatalogEntry | null;
}

export interface CharacterSheetEquipmentReadModel {
  activeWeapons: CharacterSheetWeaponReadModel[];
  activeArmor: EquipmentCatalogEntry | null;
  inventory: CharacterSheetInventoryItemReadModel[];
}

export interface CharacterSheetExperienceReadModel {
  entry: ICharacterExperience;
  modifier: ExperienceModifierBreakdown;
}

export interface CharacterSheetFeatureSummaryReadModel {
  id: string;
  name: string;
  text: string;
  activeEquipmentGrant?: true;
  sourceKind: 'class' | 'subclass' | 'ancestry' | 'community' | 'transformation' | 'domain-card' | 'subsystem_training';
  sourceId?: string;
  subclassSource?: SubclassCardSource;
  sourceLabel?: string;
}

export interface CharacterSheetClassScalarReadModel {
  classId: string;
  target: StaticCharacterScalarKey;
  catalogId: string;
  label: string;
  valueLabel: string;
}

export interface CharacterSheetFeatureReadModel {
  classScalarValues?: CharacterSheetClassScalarReadModel[];
  hopeFeature: CharacterSheetFeatureSummaryReadModel | null;
  classFeatures: CharacterSheetFeatureSummaryReadModel[];
  subclassFeatures: CharacterSheetFeatureSummaryReadModel[];
  heritageFeatures: CharacterSheetFeatureSummaryReadModel[];
}

export interface CharacterSheetAlternateFormCapabilitiesReadModel {
  weaponAttacksAvailable: boolean;
  domainCardSpellActionsAvailable: boolean;
  equippedArmorIdentityVisible: boolean;
  inventorySummaryVisible: boolean;
  primaryArmorMechanicsRetained: boolean;
}

export interface CharacterSheetAlternateFormReadModel {
  workflow: AlternateFormReadModel;
  attack: ClassFeatureModuleAttack | null;
  advantages: string[];
  examples: string[];
  notes: CharacterSheetAlternateFormNoteReadModel[];
  capabilities: CharacterSheetAlternateFormCapabilitiesReadModel;
}

export interface CharacterSheetAlternateFormNoteReadModel extends CharacterSheetFeatureSummaryReadModel {
  kind: 'player' | 'reminder';
}

export interface CharacterSheetReadModel {
  profileId: string;
  identity: CharacterSheetIdentityReadModel;
  defenses: CharacterSheetDefenseReadModel;
  proficiency: CharacterSheetDerivedValueReadModel;
  traits: CharacterSheetTraitReadModel[];
  resources: CharacterSheetResourceReadModel;
  equipment: CharacterSheetEquipmentReadModel;
  experiences: CharacterSheetExperienceReadModel[];
  features: CharacterSheetFeatureReadModel;
  alternateForm: CharacterSheetAlternateFormReadModel | null;
  martialStance?: MartialStanceReadModel;
  favor?: FavorReadModel;
  prayerDice?: PrayerDiceReadModel;
  slayerDice?: SlayerDiceReadModel;
  damageModifier?: CharacterSheetDerivedValueReadModel;
  warnings: string[];
}

export interface EquipmentActionInfo {
  canAdd: boolean;
  canAddAndEquip: boolean;
  equipSlot?: CharacterEquippedSlot;
  note?: string;
}

export interface EquipmentPlayActionInfo {
  playOnly: true;
  canUse: boolean;
  canActivate: boolean;
  canEquip: boolean;
  canUnequip: boolean;
  useReason?: string;
  activationReason?: string;
  equipReason?: string;
  unequipReason?: string;
}

export interface EquipmentPlayActionInput {
  equipmentId: string;
  profileId?: string;
  rollDie?: (dieSize: EnhancementDieSize) => number;
}

export interface EquipmentPlayEquipLockState {
  lockedSlots: Partial<Record<CharacterEquippedSlot, string>>;
}

export interface EquipmentArmorSlotReadModel {
  armorId: string;
  markedSlots: number;
  maximumSlots: number;
  remainingSlots: number;
}

export interface TraitBreakdown {
  traitId: CharacterTraitId;
  base: number;
  leveling: number;
  external: number;
  total: number;
  contributions: PersistedEnhancementContribution[];
  levelingContributions: PersistedEnhancementContribution[];
  externalContributions: PersistedEnhancementContribution[];
}

export interface TraitBaseSpreadValidation {
  isValid: boolean;
  currentValues: number[];
  expectedValues: number[];
  message: string;
}

export type CharacterFeatureBuildChoiceSourceKind =
  | 'class'
  | 'subclass'
  | 'ancestry'
  | 'community';

export interface CharacterFeatureBuildChoice {
  id: string;
  sourceKind: CharacterFeatureBuildChoiceSourceKind;
  sourceId: string;
  featureId: string;
  buildChoiceId: string;
  value: unknown;
}

export interface CharacterFeatureBuildChoiceInput {
  sourceKind: CharacterFeatureBuildChoiceSourceKind;
  sourceId: string;
  featureId: string;
  buildChoiceId: string;
  value: unknown;
}

export interface CharacterFeatureBuildChoiceIdentity {
  sourceKind: CharacterFeatureBuildChoiceSourceKind;
  sourceId: string;
  featureId: string;
  buildChoiceId: string;
}

export interface CharacterBuildState {
  classState: CharacterClassState;
  heritage: CharacterHeritageState;
  equipment: CharacterEquipmentState;
  cards: CharacterCardsState;
  experiences: CharacterExperienceState;
  featureBuildChoices: CharacterFeatureBuildChoice[];
  customContent: CharacterCustomContentState;
}

export type EnhancementDieSize = DiceEnhancementAmount['dieSize'];

export type EnhancementAmountKind = EnhancementTemplateAmount['kind'];

export type ContributionMode = ScalarEnhancementOperation;

export type DiceResultRequestStatus = 'pending';
export type DiceResultTarget = CharacterScalarKey | ResourceChangeTarget | 'focus.refocus';

export interface DiceResultRequestInput {
  sourceKind: string;
  sourceId: string;
  actionLabel: string;
  target: DiceResultTarget;
  operation: ScalarEnhancementOperation;
  diceAmount: DiceEnhancementAmount;
  fixedModifier?: number;
  displayText?: string;
}

export interface DiceResultReadModel {
  id: string;
  sourceKind: string;
  sourceId: string;
  actionLabel: string;
  target: DiceResultTarget;
  operation: ScalarEnhancementOperation;
  diceAmount: DiceEnhancementAmount;
  fixedModifier?: number;
  status: DiceResultRequestStatus;
  displayText: string;
}

export interface DiceResultCompletion {
  request: DiceResultReadModel;
  result: number;
}

export type RestKind = 'short' | 'long';

export type RestMoveId =
  | 'tend-to-wounds'
  | 'clear-stress'
  | 'repair-armor'
  | 'prepare'
  | 'tend-to-all-wounds'
  | 'clear-all-stress'
  | 'repair-all-armor'
  | 'work-on-a-project'
  | 'pay-tribute';

export type RestPrepareMode = 'solo' | 'party';

export type RestMoveCommandStatus =
  | 'applied'
  | 'dice_result_requested'
  | 'reminder_only'
  | 'deferred';

export interface RestOptionReadModel {
  id: RestKind;
  label: string;
}

export interface RestDowntimeMoveSlotReadModel {
  id: string;
  label: string;
  allowDuplicateMoves: boolean;
}

export interface RestPrepareOptionReadModel {
  id: RestPrepareMode;
  label: string;
  hopeGain: number;
}

export interface RestMoveReadModel {
  id: RestMoveId;
  label: string;
  description: string;
  restKind: RestKind;
  target?: ResourceChangeTarget;
  operation?: ScalarEnhancementOperation;
  diceAmount?: DiceEnhancementAmount;
  fixedModifier?: number;
  prepareOptions?: RestPrepareOptionReadModel[];
  reminderOnly?: boolean;
}

export interface RestReminderReadModel {
  id: string;
  label: string;
  text: string;
}

export interface RestReadModel {
  restOptions: RestOptionReadModel[];
  downtimeMoveSlots: RestDowntimeMoveSlotReadModel[];
  moves: Record<RestKind, RestMoveReadModel[]>;
  reminders: RestReminderReadModel[];
  characterTier: number;
}

export interface RestMoveInput {
  restKind: RestKind;
  moveId: RestMoveId;
  prepareMode?: RestPrepareMode;
}

export interface RestCompletionInput {
  restKind: RestKind;
  completedMoves?: readonly RestMoveInput[];
}

export interface RestMoveCommandResult {
  status: RestMoveCommandStatus;
  readModel: RestReadModel;
  diceResultRequest?: DiceResultReadModel;
  reminder?: RestReminderReadModel;
}

export type EffectAvailableRowType =
  | 'manual_modifier'
  | 'condition'
  | 'custom_effect';

export interface EffectAvailableRow {
  id: string;
  activeId: string;
  active: boolean;
  name: string;
  type: EffectAvailableRowType;
  target: CharacterScalarKey | null;
  targetLabel: string;
  operation: ScalarEnhancementOperation | null;
  amount: EnhancementTemplateAmount | null;
  duration: ContributionDuration | null;
  source: string;
  detailsText?: string;
}

export interface EffectsAvailableReadModel {
  rows: EffectAvailableRow[];
}

export interface EffectActiveSummaryRow {
  id: string;
  activeId: string;
  name: string;
  type: EffectAvailableRowType | 'source_owned';
  target: CharacterScalarKey | null;
  targetLabel: string;
  targetProfileId: string;
  targetProfileLabel: string;
  operation: ScalarEnhancementOperation | null;
  amount: AppliedEnhancementAmount | null;
  duration: ContributionDuration | null;
  source: string;
  canRemove: boolean;
  clearingBehavior: string;
  detailsText?: string;
}

export interface EffectsActiveSummaryReadModel {
  rows: EffectActiveSummaryRow[];
}

export interface FeatureActionIdentity {
  sourceKind: FeatureActionSourceKind;
  sourceId: string;
  actionId: string;
  profileId: string;
}

export interface FeatureActionSelectionInput {
  optionId: string;
  target?: StaticCharacterScalarKey;
}

export interface FeatureActionEligibleTargetReadModel {
  target: StaticCharacterScalarKey;
  label: string;
}

export interface FeatureActionOptionReadModel extends FeatureActionOption {
  eligibleTargets: FeatureActionEligibleTargetReadModel[];
}

export interface FeatureActionActivationInput extends FeatureActionIdentity {
  selections: FeatureActionSelectionInput[];
}

export interface FeatureActionReadModel extends FeatureActionIdentity {
  activeDie?: { face: number; maximum: number };
  featureId: string;
  activationLabel: string;
  sourceText: string;
  selectionCount: number;
  options: FeatureActionOptionReadModel[];
  usageLimit: number | null;
  recharge: FeatureActionRechargeKind | null;
  effectExpiration: FeatureActionExpirationKind;
  spentUses: number;
  remainingUses: number | null;
  activeSelections: FeatureActionSelectionInput[];
}

export interface FeatureActionsReadModel {
  actions: FeatureActionReadModel[];
}

export interface SelectedSubsystemActionSource {
  sourceKind: 'subsystem_training';
  sourceId: string;
  profileId: string;
  moduleId: string;
  optionId: string;
  boxId: string;
  action: FeatureActionDefinition;
}

export interface EnhancementTargetMetadata {
  target: StaticCharacterScalarKey;
  displayName: string;
  category: string;
  operations: ScalarEnhancementOperation[];
  amountKinds: EnhancementAmountKind[];
}

export interface EnhancementTemplateCapabilities {
  readonly operations: readonly ScalarEnhancementOperation[];
  readonly amountKinds: readonly EnhancementAmountKind[];
  readonly dieSizes: readonly EnhancementDieSize[];
  readonly contributionDurations: readonly ContributionDuration[];
}

export type ContributionDuration =
  | 'permanent'
  | 'until_short_rest'
  | 'until_long_rest'
  | 'until_removed'
  | 'conditional';

export type CharacterCustomContentEnhancementDuration =
  | ContributionDuration
  | CharacterCustomEquipmentEnhancementDurationKind;

export interface CharacterCustomContentEnhancementEditorModel {
  mode: 'create' | 'edit';
  recordId?: string;
  enhancementId?: string;
  values: {
    enabled: boolean;
    target: StaticCharacterScalarKey;
    operation: ScalarEnhancementOperation;
    amountKind: EnhancementAmountKind;
    value: string;
    diceCount: string;
    dieSize: string;
    duration: CharacterCustomContentEnhancementDuration;
  };
  fields: {
    targetOptions: SelectOption[];
    operationOptions: SelectOption[];
    amountKindOptions: SelectOption[];
    dieSizeOptions: SelectOption[];
    durationOptions: SelectOption[];
    targetMetadata: EnhancementTargetMetadata[];
  };
}

export interface EnhancementContributionInput {
  target: CharacterScalarKey;
  operation: ScalarEnhancementOperation;
  amount: AppliedEnhancementAmount;
  duration: ContributionDuration;
}

export interface EquipmentEnhancementInput {
  enabled: boolean;
  target: StaticCharacterScalarKey;
  operation: ScalarEnhancementOperation;
  amount: EnhancementTemplateAmount;
  duration: CharacterCustomEquipmentEnhancementDurationKind;
}

export interface NormalizedEnhancementContributionInput {
  target: CharacterScalarKey;
  operation: ScalarEnhancementOperation;
  amount: AppliedEnhancementAmount;
  duration: ContributionDuration;
}

export type CharacterCustomContentEquipmentEditorOption = SelectOption;
export type CharacterCustomContentEnhancementEditorDuration = CharacterCustomContentEnhancementDuration;
export type CharacterCustomContentEffectEnhancementInput = EnhancementContributionInput;
export type CharacterCustomContentEquipmentEnhancementAuthoringInput = EquipmentEnhancementInput & {
  enhancementId?: string;
};

export interface PersistedEnhancementContribution {
  id: string;
  sourceKind: string;
  sourceId: string;
  profileId: string;
  appliedAtLevel?: number;
  target: CharacterScalarKey;
  operation: ScalarEnhancementOperation;
  amount: AppliedEnhancementAmount;
  duration: ContributionDuration;
  requestId?: string;
  requestKind?: string;
  targetDomain?: string;
  optionKind?: string;
  templateId?: string;
  featureId?: string;
  boxId?: string;
  optionId?: string;
  sourceSystem?: string;
  equipmentId?: string;
  enhancementId?: string;
  selectedExperienceIds?: string[];
}

export interface PersistedMulticlassSlotContribution {
  id: string;
  sourceKind: string;
  sourceId: string;
  profileId: string;
  appliedAtLevel?: number;
  kind: 'multiclass-slot';
  value: 1;
  duration: 'until_removed';
}

export type EnhancementEntry = PersistedEnhancementContribution | PersistedMulticlassSlotContribution;

export interface CharacterEnhancementState {
  requests: PersistedDerivedDataRequest[];
  contributions: EnhancementEntry[];
}

export interface CharacterProfilePlayState {
  activeConditionIds?: string[];
  markedHitPoints: number;
  markedStress: number;
  hope: number;
  goldHandfuls: number;
}

export interface CharacterProfileProgression {
  selectedOptionIds: string[];
  resolvedRequestIds: string[];
  contributionIds: string[];
  setupValues?: Record<string, string>;
}

export interface CharacterAlternateFormFeatureSelection {
  componentTemplateId: string;
  featureId: string;
}

export interface CharacterAlternateFormCompositionSelection {
  componentTemplateIds: string[];
  advantageIds: string[];
  featureSelections: CharacterAlternateFormFeatureSelection[];
}

export interface CharacterAlternateFormCustomization {
  name?: string;
  appearance?: string;
  notes?: string;
  attackDescription?: string;
}

export interface CharacterAlternateFormCustomForm {
  id: string;
  templateId: string;
  composition: CharacterAlternateFormCompositionSelection | null;
  customization: CharacterAlternateFormCustomization;
  portrait?: ICharacterPortraitMetadata;
}

export interface CharacterProfile {
  id: string;
  kind: string;
  label?: string;
  sourceSectionId?: string;
  baseValues: CharacterSingletonBaseValues;
  playState: CharacterProfilePlayState;
  progression: CharacterProfileProgression;
}

export interface CharacterPlayModuleState {
  id: string;
  kind: ClassFeatureModeKind;
  sourceSectionId: string;
  savedAlternateForms: CharacterAlternateFormCustomForm[];
}

export interface CharacterPlayModeInputSelection {
  inputId: string;
  scalarKey: StaticCharacterScalarKey;
}

export interface CharacterPlayActiveMode {
  kind: ClassFeatureModeKind;
  moduleId: string;
  savedAlternateFormId: string;
  activationModeId: string;
  inputSelections: CharacterPlayModeInputSelection[];
}

export interface CharacterPlayState {
  profiles: CharacterProfile[];
  moduleStates: CharacterPlayModuleState[];
  activeModes: CharacterPlayActiveMode[];
  featureActionActivations: CharacterFeatureActionActivation[];
  featureActionUses: CharacterFeatureActionUse[];
  martialStance?: CharacterMartialStanceState;
  favor?: CharacterFavorState;
  prayerDice?: CharacterPrayerDiceState;
  slayerDice?: CharacterSlayerDiceState;
}

export interface CharacterSlayerDiceState { featureId: string; count: number; }
export interface SlayerDiceSource { featureId: string; }
export interface SlayerDiceReadModel { current: number; maximum: number; }

export interface CharacterPrayerDiceState {
  featureId: string;
  count: number;
}

export interface PrayerDiceSource { featureId: string; spellcastTraitId?: CharacterTraitId; }

export interface PrayerDiceReadModel { featureId: string; current: number; maximum: number; }

export interface CharacterFavorState {
  featureId: string;
  balance: number;
}

export type FavorBalanceSnapshot =
  | { kind: 'absent'; ownerFeatureId: string }
  | { kind: 'saved'; ownerFeatureId: string; state: CharacterFavorState };

export interface FavorSource {
  featureId: string;
  patronDieSize?: number;
  spellcastTraitId?: CharacterTraitId;
}

export interface FavorReadModel {
  patronDieSize?: number;
  current: number;
  maximum: number;
  tributeGain: number | null;
}

export interface PatronDieLevel {
  level: number;
  dieSize: 4 | 6 | 8 | 10 | 12 | 20;
}

export interface CharacterMartialStanceState {
  moduleId: string;
  focus: number;
  refocusUsed: boolean;
  active: { stanceId: string; traitId?: CharacterTraitId } | null;
}

export interface CharacterFeatureActionActivation extends FeatureActionIdentity {
  dieFace?: number;
  selectedOptionIds: string[];
}

export interface CharacterFeatureActionUse {
  sourceKind: FeatureActionSourceKind;
  sourceId: string;
  actionId: string;
  profileId: string;
  spentUses: number;
}

export type CharacterProfileCounterKey = keyof Pick<
  CharacterProfilePlayState,
  'markedHitPoints' | 'markedStress' | 'hope'
>;

export interface ClassFeatureProfileSetupFieldState {
  id: string;
  label: string;
  inputKind: 'text' | 'textarea' | 'select';
  value: string;
  required: boolean;
  helpText?: string;
  options: string[];
  readOnly?: boolean;
  readOnlySuffix?: string;
  semanticRole?: 'identityName';
}

export interface ScalarStepCatalogValue {
  value: number;
  label: string;
}

export interface ScalarStepChoiceDefinition {
  id: string;
  label: string;
  target: StaticCharacterScalarKey;
  catalogId: string;
  direction: -1 | 1;
  catalogValues: ScalarStepCatalogValue[];
}

export type ScalarStepSourceKind = ClassFeatureModuleSourceKind | 'leveling';

export interface ScalarStepBatchDefinition {
  source: {
    sourceKind: ScalarStepSourceKind;
    sourceId: string;
  };
  profileId: string;
  optionId: string;
  requestIds: string[];
  choices: ScalarStepChoiceDefinition[];
}

export interface ScalarStepRequestPreviewChoice {
  id: string;
  label: string;
  currentValue: number;
  currentLabel: string;
  resultValue: number | null;
  resultLabel: string;
  canApply: boolean;
}

export interface ScalarStepRequestPreview {
  requestId: string;
  status: 'pending' | 'resolved';
  selectedChoiceId: string | null;
  choices: ScalarStepRequestPreviewChoice[];
}

export interface ScalarStepRequestChoiceInput {
  requestId: string;
  choiceId: string;
}

export interface ScalarStepBatchResolutionInput extends ScalarStepBatchDefinition {
  selections: ScalarStepRequestChoiceInput[];
}

export interface ClassFeatureScalarStepRequestState extends ScalarStepRequestPreview {
  label: string;
  inputLabel: string;
}

export interface ClassFeatureProfileSetupState {
  profileId: string;
  profileKind: string;
  externalSectionId: string;
  sourceKind: string;
  sourceId: string;
  sourceOwnership: ClassFeatureModuleSourceOwnership;
  sectionKind: string;
  sectionName?: string;
  label?: string;
  setupComplete: boolean;
  setupValues: Record<string, string>;
  setupFields: ClassFeatureProfileSetupFieldState[];
  scalarStepRequests: ClassFeatureScalarStepRequestState[];
}

export interface ClassFeatureProfileSetupDraftInput {
  profileId: string;
  setupValues: Record<string, string>;
  scalarStepChoices: ScalarStepRequestChoiceInput[];
}

export type ClassFeatureCounterRecoveryTrigger =
  | 'long_rest_start'
  | 'primary_downtime_stress_cleared';

export interface ClassFeatureAttachedProfileCounterReadModel {
  id: string;
  label: string;
  stateField: CharacterProfileCounterKey;
  maximumKey: StaticCharacterScalarKey;
  value: number;
  maximum: number;
  unavailableWhenFull: boolean;
  unavailable: boolean;
}

export interface ClassFeatureAttachedProfileReadModel {
  profileId: string;
  profileKind: string;
  label: string;
  sourceKind: string;
  sourceId: string;
  setupComplete: boolean;
  setupValues: Record<string, string>;
  setupFields: ClassFeatureProfileSetupFieldState[];
  counters: ClassFeatureAttachedProfileCounterReadModel[];
  available: boolean;
  attack: ClassFeatureSubsystemSheetModule['attack'];
  experiences: ClassFeatureSubsystemSheetModule['experiences'];
  stress: ClassFeatureSubsystemSheetModule['stress'];
  valueCatalogs: ClassFeatureSubsystemValueCatalog[];
  rules: ClassFeatureSubsystemSection[];
}

export interface CharacterSheetAttachedProfileScalarReadModel {
  key: StaticCharacterScalarKey;
  label: string;
  value: number;
}

export interface CharacterSheetAttachedProfileAttackReadModel extends CharacterSheetWeaponReadModel {
  description: string;
  damageDie: string;
  damageType: string;
  proficiency: number;
  guidance: ClassFeatureSubsystemSection[];
}

export interface CharacterSheetAttachedProfileReadModel {
  features: CharacterSheetFeatureSummaryReadModel[];
  owner: ClassFeatureAttachedProfileReadModel;
  identityFields: ClassFeatureProfileSetupFieldState[];
  scalars: CharacterSheetAttachedProfileScalarReadModel[];
  attack: CharacterSheetAttachedProfileAttackReadModel | null;
  experiences: CharacterSheetExperienceReadModel[];
  experienceGuidance: ClassFeatureSubsystemSection[];
  training: ProfileTrainingSummary;
  trainingChoices: ClassFeatureScalarStepRequestState[];
  actions: FeatureActionReadModel[];
}

export type AlternateFormCustomFormInput = Omit<CharacterAlternateFormCustomForm, 'id' | 'portrait'>;

export interface AlternateFormSaveAndTransformInput {
  moduleId: string;
  formId?: string;
  form: AlternateFormCustomFormInput;
  activationModeId: string;
  selectedScalarKey?: StaticCharacterScalarKey;
  portrait?: ICharacterPortraitMetadata;
}

export interface AlternateFormCustomFormReadModel extends CharacterAlternateFormCustomForm {
  categoryLabel: string;
  tier: number | null;
  detail: OptionCatalogOptionDetail | null;
  attack: ClassFeatureModuleAttack | null;
  available: boolean;
  unavailableReason?: string;
}

export type AlternateFormCustomFormDraftReadModel = Omit<
  AlternateFormCustomFormReadModel,
  'id'
> & {
  canTransform: boolean;
  transformUnavailableReason?: string;
};

export interface AlternateFormCustomFormsReadModel {
  moduleId: string;
  activeFormId: string | null;
  forms: AlternateFormCustomFormReadModel[];
}

export interface AlternateFormTemplateCloneInput {
  templateId: string;
  componentTemplateIds?: string[];
  advantageIds?: string[];
  featureSelections?: CharacterAlternateFormFeatureSelection[];
}

export interface AlternateFormActivationInput {
  moduleId: string;
  formId: string;
  activationModeId: string;
  selectedScalarKey?: StaticCharacterScalarKey;
}

export interface AlternateFormActivationSelection {
  activationModeId: string;
  selectedScalarKey?: StaticCharacterScalarKey;
}

export interface AlternateFormActivationModeReadModel {
  id: string;
  label: string;
  costs: ClassFeatureModuleActivationCost[];
  input?: {
    id: string;
    label: string;
    category: string;
    required: true;
    options: SelectOption[];
  };
}

export interface AlternateFormOptionReadModel {
  id: string;
  kind: ClassFeatureModuleOption['kind'];
  name: string;
  tier: number;
  available: boolean;
  activationSupported: boolean;
  unavailableReason?: string;
  detail?: OptionCatalogOptionDetail;
  composition: AlternateFormCompositionReadModel | null;
}

export interface AlternateFormCompositionComponentReadModel {
  id: string;
  name: string;
  available: boolean;
  detail: OptionCatalogOptionDetail;
  advantages: AlternateFormCompositionAdvantageOptionReadModel[];
  features: AlternateFormCompositionFeatureOptionReadModel[];
}

export interface AlternateFormCompositionAdvantageOptionReadModel extends SelectOption {
  detail: OptionCatalogOptionDetail;
}

export interface AlternateFormCompositionFeatureOptionReadModel {
  componentTemplateId: string;
  featureId: string;
  label: string;
  detail: OptionCatalogOptionDetail;
}

export interface AlternateFormCompositionReadModel {
  componentOptionCount: number;
  advantageCount: number;
  featureCount: number;
  componentOptions: AlternateFormCompositionComponentReadModel[];
}

export type AlternateFormConfigurationChoiceKind = 'component' | 'advantage' | 'feature';

export interface AlternateFormConfigurationChoiceReadModel {
  value: string;
  label: string;
  detail: OptionCatalogOptionDetail;
  selected: boolean;
  disabled: boolean;
  available: boolean;
  featureSelection?: CharacterAlternateFormFeatureSelection;
}

export interface AlternateFormConfigurationChoiceGroupReadModel {
  kind: AlternateFormConfigurationChoiceKind;
  label: string;
  limit: number;
  remaining: number;
  choices: AlternateFormConfigurationChoiceReadModel[];
}

export interface AlternateFormConfigurationReadModel {
  templateId: string;
  requirement: string;
  validationGuidance: string;
  canApply: boolean;
  groups: AlternateFormConfigurationChoiceGroupReadModel[];
}

export interface AlternateFormTraitReadModel {
  key: StaticCharacterScalarKey;
  label: string;
  value: number;
}

export interface AlternateFormActiveReadModel {
  formId: string;
  portrait?: ICharacterPortraitMetadata;
  label: string;
  description?: string;
  notes?: string;
  attackDescription?: string;
  detail: OptionCatalogOptionDetail | null;
  traits: AlternateFormTraitReadModel[];
  evasion: number;
  attack: ClassFeatureModuleAttack | null;
  advantages: string[];
  examples: string[];
  features: ClassFeatureModuleFeature[];
  capabilities: ClassFeatureModuleCapability[];
  reminders: ClassFeatureModuleReminder[];
  referenceText: string;
}

export interface AlternateFormReadModel {
  moduleId: string;
  actionLabel: string;
  sourceLink: Pick<ClassFeatureModuleSourceLink, 'sourceKind' | 'sourceId'>;
  options: AlternateFormOptionReadModel[];
  activationModes: AlternateFormActivationModeReadModel[];
  forms: AlternateFormCustomFormReadModel[];
  active: AlternateFormActiveReadModel | null;
}

export interface PersistedDerivedDataRequest {
  id: string;
  sourceKind: string;
  sourceId: string;
  profileId: string;
  appliedAtLevel?: number;
  requestKind: string;
  status: string;
  targetDomain: string;
  resolution: Record<string, unknown> | null;
  target?: CharacterScalarKey;
  operation?: ScalarEnhancementOperation;
  amount?: EnhancementTemplateAmount;
  duration?: ContributionDuration;
  createdAt?: string;
  chooseCount?: number;
  bonusAmount?: number;
  templateId?: string;
  featureId?: string;
  boxId?: string;
  optionId?: string;
  tier?: number;
  prompt?: string;
}

export interface EnhancementContributionRequest {
  sourceKind: string;
  sourceId: string;
  contributions: PersistedEnhancementContribution[];
}

export interface DerivedDataRequestSubmission {
  sourceKind: string;
  sourceId: string;
  requests: PersistedDerivedDataRequest[];
}

export interface DerivedDataRequestResolution {
  target?: CharacterScalarKey;
  operation?: ScalarEnhancementOperation;
  amount?: AppliedEnhancementAmount;
  duration?: ContributionDuration;
  resolution?: Record<string, unknown> | null;
}

export interface EnhancementRequestDefinitionInput {
  id: string;
  sourceKind: string;
  sourceId: string;
  profileId: string;
  requestKind: string;
  targetDomain: string;
  appliedAtLevel?: number;
  operation?: ScalarEnhancementOperation;
  amount?: EnhancementTemplateAmount;
  duration?: ContributionDuration;
  chooseCount?: number;
  bonusAmount?: number;
  boxId?: string;
  optionId?: string;
  tier?: number;
}

export interface EnhancementRequestSelectionInput {
  selectionId: string;
  target: CharacterScalarKey;
  operation?: ScalarEnhancementOperation;
  amount?: AppliedEnhancementAmount;
  duration?: ContributionDuration;
  selectedExperienceIds?: string[];
}

export interface LevelingSelectionChangedEvent {
  sourceKind: string;
  sourceId: string;
  tier: number;
  optionId: string;
  optionKind: string;
  selectedBoxes: Array<{
    boxId: string;
    appliedAtLevel: number;
  }>;
}

export type LevelingSelectionIntent = LevelingSelectionChangedEvent;

export interface ICharacterNotesBackgroundAnswer {
  id: string;
  prompt: string;
  answer: string;
}

export interface ICharacterNotesConnection {
  id: string;
  characterName: string;
  prompt: string;
  description: string;
}

export interface ICharacterSessionNote {
  id: string;
  text: string;
  createdAt: string;
  updatedAt: string;
}

export interface ICharacterPortraitMetadata {
  mimeType: string;
  dataUrl: string;
  updatedAt: string;
}

export interface IProfileNotesState {
  profileId: string;
  description: string;
  backgroundAnswers: ICharacterNotesBackgroundAnswer[];
  connections: ICharacterNotesConnection[];
  sessionNotes: ICharacterSessionNote[];
  freeform: string;
  portrait: ICharacterPortraitMetadata | null;
}

export interface ICharacterNotesBackgroundAnswerInput {
  id?: string;
  prompt: string;
  answer: string;
}

export interface ICharacterNotesConnectionInput {
  id?: string;
  characterName: string;
  prompt: string;
  description: string;
}

export interface CharacterDocument {
  schemaVersion: 1;
  metadata: {
    name: string;
    packId: string | null;
    packName: string | null;
    packVersion: string | null;
    packSourceLabel: string | null;
    createdAt: string;
    updatedAt: string;
  };
  build: CharacterBuildState;
  advancement: CharacterAdvancementState;
  enhancements: CharacterEnhancementState;
  runtime: CharacterPlayState;
  play: Record<string, unknown>;
  notes: IProfileNotesState[];
}
export type DerivedDataRequest = PersistedDerivedDataRequest;

export type ICharacterDocument = CharacterDocument;
export type ICharacterMetadata = CharacterDocument['metadata'];
export type ICharacterBuildState = CharacterBuildState;
export type ICharacterClassState = CharacterClassState;
export type ICharacterHeritageState = CharacterHeritageState;
export type ICharacterTraitState = CharacterTraitState;
export type ICharacterEquipmentState = CharacterEquipmentState;
export type ICharacterCardsState = CharacterCardsState;
export type ICharacterExperienceState = CharacterExperienceState;
export type ICharacterCustomContentState = CharacterCustomContentState;
export type ICharacterAdvancementState = CharacterAdvancementState;
export type ICharacterPlayState = CharacterPlayState;
export type ICharacterProfile = CharacterProfile;
export type IDerivedDataRequest = PersistedDerivedDataRequest;
export type IEnhancementContribution = EnhancementEntry;

export type IExperienceInput = ExperienceInput;
export type ICharacterFeatureBuildChoiceInput = CharacterFeatureBuildChoiceInput;
export type IEnhancementContributionInput = EnhancementContributionInput;
export type IEquipmentEnhancementInput = EquipmentEnhancementInput;
export type IDerivedDataRequestSubmission = DerivedDataRequestSubmission;
export type IDerivedDataRequestResolution = DerivedDataRequestResolution;
export type IEnhancementContributionRequest = EnhancementContributionRequest;
export type INormalizedEnhancementContributionInput = NormalizedEnhancementContributionInput;
export type IExperienceValidationResult = ExperienceValidationResult;
export type IClassFeatureProfileSetupViewModel = ClassFeatureProfileSetupState;
export type IDomainCardCatalogEntryViewModel = DomainCardCatalogEntry;
export type IEquipmentCatalogEntryViewModel = EquipmentCatalogEntry;
export type ITraitBreakdownViewModel = TraitBreakdown;
export type ILevelingSelectionChangedEvent = LevelingSelectionChangedEvent;

export type PackStatus = 'idle' | 'loading' | 'ready' | 'error';

export type PackSource = {kind:'compiled';label:string};

export interface SrdMarkdownReferenceSummary {readonly sourceId:string;readonly name:string}
export interface SrdMarkdownReferenceState {readonly documents:readonly SrdMarkdownReferenceSummary[]}
export interface SrdMarkdownChangedEvent extends SrdMarkdownReferenceState {}
export interface SrdMarkdownDownload {readonly fileName:string;readonly content:string}
export interface AcceptCompiledPackInput {candidate:unknown;selection:unknown;documents:unknown;signal?:AbortSignal}
export type CompiledPackAcceptanceResult =
  | {kind:'accepted';pack:PackSummary;changed:boolean}
  | {kind:'rejected';reason:'malformed'|'verification'|'unsupported-mechanics'|'persistence'|'busy'|'verification-unavailable';message:string}
  | {kind:'cancelled'};

export interface PackSummary {
  id: string;
  name: string;
  version: string;
  description: string;
  source: PackSource;
  counts: Record<string, number>;
}

export interface PackState {
  status: PackStatus;
  activePack: PackSummary | null;
  activePackData: Record<string, unknown> | null;
  importedFile: null;
  error: string | null;
  message: string | null;
}

export type CharacterStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface CharacterSource {
  kind: 'new' | 'file' | 'local-cache';
  label: string;
}

export interface CharacterExportData {
  fileName: string;
  content: string;
}

export interface CharacterState {
  document: CharacterDocument;
  status: CharacterStatus;
  source: CharacterSource | null;
  error: string | null;
  message: string | null;
}

export interface ViewAccessState {
  enabledViewIds: string[];
}

export type BuildCompletionRequirementId =
  | 'class.primary-class'
  | 'class.primary-subclass'
  | 'class.required-feature-choices'
  | 'class.secondary-class'
  | 'class.secondary-subclass'
  | 'class.secondary-required-feature-choices'
  | 'runtime-profile.primary-class-setup'
  | 'runtime-profile.secondary-class-setup'
  | 'heritage.primary-ancestry'
  | 'heritage.secondary-ancestry'
  | 'heritage.mixed-ancestry-features'
  | 'heritage.community'
  | 'traits.starting-spread'
  | 'traits.pending-grants'
  | 'equipment.starting-items'
  | 'experiences.starting-experiences'
  | 'experiences.pending-grants'
  | 'domains-cards.starting-selections'
  | 'domains-cards.pending-grants'
  | 'leveling.advancement-budget'
  | 'leveling.companion-training';

export interface IBuildCompletionProvider {
  readonly missingRequirementIds: readonly BuildCompletionRequirementId[];
  readonly hasMissingInformation: boolean;
}

export type BuildViewId =
  | 'settings'
  | 'leveling'
  | 'class-subclass'
  | 'ancestry-community'
  | 'traits'
  | 'equipment'
  | 'domains-cards'
  | 'experiences'
  | 'custom-content'
  | 'notes-background';

export type BuildCompletionProviderMap = Readonly<
  Record<BuildViewId, readonly IBuildCompletionProvider[]>
>;

export interface DerivedDataState {
  requests: DerivedDataRequest[];
  contributions: EnhancementEntry[];
}

export type ClassManagerSecondarySlotClearReason = string;

export interface DerivedDataProfileSnapshot {
  profileId: string;
  profileKind: string;
  profileLabel?: string;
  values: CharacterPlayBaseIndex;
}

export interface EquipmentUseEnhancementInput {
  kind: 'item';
  equipmentId: string;
  enhancements: unknown[];
}

export interface DerivedDataEnhancementTemplateSource {
  sourceKind: string;
  sourceId: string;
  profileId: string;
  appliedAtLevel?: number;
  boxId?: string;
  optionId?: string;
  optionKind?: string;
  featureId?: string;
  sourceSystem?: string;
  equipmentId?: string;
}

export interface EnhancementSourceIdentity {
  sourceKind: string;
  sourceId: string;
}

export interface PackChangedEvent extends PackState {}
export interface CharacterChangedEvent extends CharacterState {}
export interface DerivedDataRequestsChangedEvent extends DerivedDataState {}
export interface DerivedDataContributionsChangedEvent extends DerivedDataState {}
export interface DerivedScalarValuesChangedEvent {
  revision: number;
  changedKeys: readonly CharacterScalarKey[];
}

export interface RestCompletedEvent {
  profileId: string;
  kind: RestKind;
}

export interface ExperienceCreatedEvent {
  profileId: string;
  experienceId: string;
  sourceKind: string;
  sourceId: string;
}

export interface CharacterBaseScalarProfileSnapshot {
  profileId: string;
  profileKind: string;
  values: CharacterPlayBaseIndex;
}

export interface CharacterBaseScalarProfilesSnapshot {
  profiles: readonly CharacterBaseScalarProfileSnapshot[];
}

export type AppEvents = {
  'pack:changed': PackChangedEvent,
  'pack:srd-markdown-changed':SrdMarkdownChangedEvent,
  'character:changed': CharacterChangedEvent,
  'derived-data:requests-changed': DerivedDataRequestsChangedEvent,
  'derived-data:contributions-changed': DerivedDataContributionsChangedEvent,
  'derived-data:values-changed': DerivedScalarValuesChangedEvent,
  'leveling:selection-changed': LevelingSelectionChangedEvent,
  'runtime-rest:completed': RestCompletedEvent,
  'experiences:created': ExperienceCreatedEvent,
};

export type AppEventHandler<Payload> = (event: Payload) => void;

export interface AppEventSubscriber {
  on<Key extends keyof AppEvents>(type: Key, handler: AppEventHandler<AppEvents[Key]>): void;
  off<Key extends keyof AppEvents>(type: Key, handler: AppEventHandler<AppEvents[Key]>): void;
}

export interface AppEventPublisher {
  publishPackChanged(event: PackChangedEvent): void;
  publishSrdMarkdownChanged(state:SrdMarkdownChangedEvent):void;
  publishCharacterChanged(event: CharacterChangedEvent): void;
  publishDerivedDataRequestsChanged(event: DerivedDataRequestsChangedEvent): void;
  publishDerivedDataContributionsChanged(event: DerivedDataContributionsChangedEvent): void;
  publishDerivedScalarValuesChanged(event: DerivedScalarValuesChangedEvent): void;
  publishLevelingSelectionChanged(event: LevelingSelectionChangedEvent): void;
  publishRestCompleted(event: RestCompletedEvent): void;
  publishExperienceCreated(event: ExperienceCreatedEvent): void;
}

export type AppEventBus = AppEventSubscriber & AppEventPublisher;

export interface IPackManager {
  getSrdMarkdownReference(sourceId:string):SrdMarkdownReference|null;
  getSrdMarkdownState():SrdMarkdownReferenceState;
  initialize():Promise<void>;
  acceptCompiledPack(input:AcceptCompiledPackInput):Promise<CompiledPackAcceptanceResult>;
  getSnapshot(): PackState;
  isPackLoaded(): boolean;
  getClassPackReadModel(): ClassPackReadModel;
  getHeritagePackReadModel(): HeritagePackReadModel;
  getTraitsPackReadModel(): TraitsPackReadModel;
  getLevelingPackReadModel(): LevelingPackReadModel;
  getEquipmentPackReadModel(selectedClassIds?: string | string[]): EquipmentPackReadModel;
  getCardsPackReadModel(): CardsPackReadModel;
  getClassFeatureProfileSetupPackReadModel(): ClassFeatureProfileSetupPackReadModel;
  getCustomContentPackReadModel(): CustomContentPackReadModel;
  getExperiencesPackReadModel(): ExperiencesPackReadModel;
  getEffectsPackReadModel(): EffectsPackReadModel;
  getEnhancementProvenanceReadModel(
    contribution: PersistedEnhancementContribution,
  ): EnhancementProvenanceReadModel | null;
  getClassFeatureModulePackReadModel(
    classState: CharacterClassState,
    cardOwnership: DomainCardsOwnershipReadModel,
  ): ClassFeatureModulePackReadModel;
}

export interface ICharacterManager {
  getSnapshot(): CharacterState;
  isCharacterLoaded(): boolean;
  getNotesState(): IProfileNotesState[];
  getClassState(): CharacterClassState;
  getHeritageState(): CharacterHeritageState;
  getEquipmentState(): CharacterEquipmentState;
  getCardState(): CharacterCardsState;
  getExperienceState(): CharacterExperienceState;
  getFeatureBuildChoices(): CharacterFeatureBuildChoice[];
  getCustomContent(): CharacterCustomContentState;
  getCustomWeapons(): CharacterCustomWeapon[];
  getCustomArmor(): CharacterCustomArmor[];
  getCustomItems(): CharacterCustomItem[];
  getCustomEffects(): CharacterCustomEffect[];
  getBaseScalarValue(key: CharacterScalarKey, profileId?: string): number;
  hasPrimaryClassSelected(): boolean;
  hasPrimarySubclassSelected(): boolean;
  hasSelectedClassAndSubclass(): boolean;
  isMixedAncestryEnabled(): boolean;
  hasPrimaryAncestrySelected(): boolean;
  hasSecondaryAncestrySelected(): boolean;
  hasCommunitySelected(): boolean;
  getPlayState(): CharacterPlayState;
  getAdvancementState(): CharacterAdvancementState;
}

export interface ICharacterBaseScalarSource {
  getBaseScalarProfilesSnapshot(): CharacterBaseScalarProfilesSnapshot;
}

export interface CharacterPrimaryClassBaseValue {
  key: CharacterScalarKey;
  value: number;
}

export interface CharacterPrimaryClassInitialization {
  classId: string;
  subclassId?: string;
  baseValues: readonly CharacterPrimaryClassBaseValue[];
}

export interface ICharacterStorageManager extends ICharacterManager {
  getDerivedDataRequests(): DerivedDataRequest[];
  getDerivedDataContributions(): EnhancementEntry[];
  resetToNewCharacter(): CharacterState;
  applyPrimaryClassInitialization(input: CharacterPrimaryClassInitialization): CharacterState;
  resetToNewCharacterWithPrimaryClass(input: CharacterPrimaryClassInitialization): CharacterState;
  setBaseScalarValues(
    profileId: string,
    values: readonly CharacterPrimaryClassBaseValue[],
  ): CharacterState;
  replaceNotesState(notes: IProfileNotesState[]): CharacterState;
  replaceClassState(classState: CharacterClassState): CharacterState;
  replaceHeritageState(heritage: CharacterHeritageState): CharacterState;
  replaceEquipmentState(equipment: CharacterEquipmentState): CharacterState;
  replaceCardState(cards: CharacterCardsState): CharacterState;
  replaceExperienceState(experiences: CharacterExperienceState): CharacterState;
  replaceFeatureBuildChoices(featureBuildChoices: CharacterFeatureBuildChoice[]): CharacterState;
  replaceCustomContent(customContent: CharacterCustomContentState): CharacterState;
  replacePlayState(runtime: CharacterPlayState): CharacterState;
  replaceAdvancementState(advancement: CharacterAdvancementState): CharacterState;
  replaceDerivedDataRequests(requests: DerivedDataRequest[]): CharacterState;
  replaceDerivedDataContributions(entries: EnhancementEntry[]): CharacterState;
  replaceDerivedDataState(requests: DerivedDataRequest[], entries: EnhancementEntry[]): CharacterState;
}

export interface ICharacterImportExportManager extends ICharacterManager {
  createNewCharacter(name: string, pack: PackSummary): void;
  importCharacterFromFile(file: File): Promise<void>;
  exportCurrentCharacter(): CharacterExportData;
}

export interface INotesManager extends IBuildCompletionProvider {
    getNotes(profileId: string): IProfileNotesState;
    setDescription(profileId: string, description: string): IProfileNotesState;
    upsertBackgroundAnswer(profileId: string, input: ICharacterNotesBackgroundAnswerInput): IProfileNotesState;
    removeBackgroundAnswer(profileId: string, id: string): IProfileNotesState;
    upsertConnection(profileId: string, input: ICharacterNotesConnectionInput): IProfileNotesState;
    removeConnection(profileId: string, id: string): IProfileNotesState;
    addSessionNote(profileId: string, text: string): IProfileNotesState;
    editSessionNote(profileId: string, id: string, text: string): IProfileNotesState;
    deleteSessionNote(profileId: string, id: string): IProfileNotesState;
    setFreeform(profileId: string, freeform: string): IProfileNotesState;
    setPortrait(profileId: string, portrait: ICharacterPortraitMetadata | null): IProfileNotesState;
    removePortrait(profileId: string): IProfileNotesState;
}

export interface ICharacterExportReconcilerRegistry {
  registerExportReconciler(reconciler: (document: CharacterDocument) => CharacterDocument): void;
}

export interface ICustomContentManager extends IBuildCompletionProvider {
    getCustomContent(): CharacterCustomContentState;
    getCustomWeapons(): CharacterCustomWeapon[];
    getCustomArmor(): CharacterCustomArmor[];
    getCustomItems(): CharacterCustomItem[];
    getCustomEffects(): CharacterCustomEffect[];
    getCustomRecordById(recordId: string | null | undefined): CharacterCustomContentRecordReference | null;
    inspectCustomRecordDelete(recordId: string | null | undefined): CharacterCustomContentDeleteInspection | null;
    createCustomWeapon(weapon: CharacterCustomContentCreateWeaponInput): CharacterCustomWeapon;
    createCustomArmor(armor: CharacterCustomContentCreateArmorInput): CharacterCustomArmor;
    createCustomItem(item: CharacterCustomContentCreateItemInput): CharacterCustomItem;
    createCustomEffect(effect: CharacterCustomContentCreateEffectInput): CharacterCustomEffect;
    createCustomEffectFromEditor(input: CharacterCustomContentEffectAuthoringInput): CharacterCustomEffect;
    updateCustomWeapon(recordId: string, weapon: CharacterCustomContentCreateWeaponInput): CharacterCustomWeapon | null;
    updateCustomArmor(recordId: string, armor: CharacterCustomContentCreateArmorInput): CharacterCustomArmor | null;
    updateCustomItem(recordId: string, item: CharacterCustomContentCreateItemInput): CharacterCustomItem | null;
    updateCustomEffect(recordId: string, effect: CharacterCustomContentCreateEffectInput): CharacterCustomEffect | null;
    updateCustomEffectFromEditor(
      recordId: string,
      input: CharacterCustomContentEffectAuthoringInput,
    ): CharacterCustomEffect | null;
    getCustomWeaponEditorModel(recordId?: string | null): CharacterCustomContentWeaponEditorModel;
    getCustomArmorEditorModel(recordId?: string | null): CharacterCustomContentArmorEditorModel;
    getCustomItemEditorModel(recordId?: string | null): CharacterCustomContentItemEditorModel;
    getSharedEnhancementEditorModel(recordId?: string | null): CharacterCustomContentEnhancementEditorModel;
    getCustomEffectEditorModel(recordId?: string | null): CharacterCustomContentEffectEditorModel;
    replaceCustomEffectsFromEditor(inputs: CharacterCustomContentEffectAuthoringInput[]): CharacterCustomEffect[];
    createEquipmentEnhancementsFromEditor(
      kind: CharacterCustomContentKind,
      input: CharacterCustomContentEquipmentEnhancementAuthoringInput,
    ): CharacterCustomEquipmentEnhancement[];
    createEquipmentEnhancementsFromEditors(
      kind: CharacterCustomContentKind,
      inputs: CharacterCustomContentEquipmentEnhancementAuthoringInput[],
    ): CharacterCustomEquipmentEnhancement[];
    updateCustomRecord(record: CharacterCustomContentRecord): CharacterCustomContentRecordReference | null;
    deleteCustomRecord(recordId: string | null | undefined): boolean;
}

export interface IClassManager extends IBuildCompletionProvider {
    getSlayerDiceSource(activeSubclassCardIds: readonly string[]): SlayerDiceSource | undefined;
    getPrayerDiceSource(): PrayerDiceSource | undefined;
    getFavorSource(): FavorSource | undefined;
    getSelectedSpellcastTraits(): readonly CharacterTraitId[];
    getSnapshot(): CharacterClassState;
    isPrimaryClassComplete(): boolean;
    hasSecondarySlot(): boolean;
    getPendingMulticlassRequest(): DerivedDataRequest | null;
    setPrimaryClass(classId: string): CharacterClassState;
    setPrimarySubclass(subclassId: string): CharacterClassState;
    setSecondaryClass(classId: string): CharacterClassState;
    setSecondarySubclass(subclassId: string): CharacterClassState;
    beginMulticlassResolution(requestId: string): CharacterClassState;
    resolveMulticlass(requestId: string): CharacterClassState;
    clearSecondarySlot(reason: ClassManagerSecondarySlotClearReason): CharacterClassState;
    getFeatureBuildChoices(): CharacterFeatureBuildChoice[];
    getAvailableFoundationStanceIds(choice: CharacterFeatureBuildChoiceIdentity): string[] | undefined;
    setFeatureBuildChoice(choice: CharacterFeatureBuildChoiceInput): CharacterFeatureBuildChoice[];
    clearFeatureBuildChoice(choice: CharacterFeatureBuildChoiceIdentity): CharacterFeatureBuildChoice[];
}

export interface IClassFeatureManager extends IBuildCompletionProvider {
    getSlayerDiceReadModel(): SlayerDiceReadModel | null;
    setSlayerDiceCount(value: number): SlayerDiceReadModel | null;
    getPrayerDiceReadModel(): PrayerDiceReadModel | null;
    setPrayerDiceCount(value: number): PrayerDiceReadModel | null;
    getFavorReadModel(): FavorReadModel | null;
    setFavor(value: number): FavorReadModel | null;
    getFavorBalanceSnapshot(): FavorBalanceSnapshot | null;
    restoreFavorBalance(snapshot: FavorBalanceSnapshot): void;
    getMartialStanceReadModel(): MartialStanceReadModel | null;
    setFocus(value: number): MartialStanceReadModel | null;
    startRefocus(): DiceResultReadModel;
    completeRefocus(requestId: string, result: number): MartialStanceReadModel | null;
    activateMartialStance(input: MartialStanceActivationInput): MartialStanceReadModel | null;
    endMartialStance(): MartialStanceReadModel | null;
    getStandaloneModuleReadModel(): ClassFeatureModulePackReadModel;
    getPrimaryProfilePlayState(): CharacterProfilePlayState;
    replacePrimaryStartingGold(previousHandfuls: number, nextHandfuls: number): CharacterProfile | null;
    reconcileClassFeatureState(): CharacterPlayState;
    getSetupStates(): ClassFeatureProfileSetupState[];
    getSetupState(profileId: string): ClassFeatureProfileSetupState | null;
    getAttachedProfileReadModels(): ClassFeatureAttachedProfileReadModel[];
    recoverAttachedProfileCounters(
      trigger: ClassFeatureCounterRecoveryTrigger,
      matchingAmount?: number,
    ): CharacterProfile[];
    previewProfileScalarStepRequests(
      profileId: string,
      choices: readonly ScalarStepRequestChoiceInput[],
    ): ClassFeatureScalarStepRequestState[];
    saveProfileSetupDraft(input: ClassFeatureProfileSetupDraftInput): ClassFeatureProfileSetupState;
    updateProfileCounter(
      profileId: string,
      counter: CharacterProfileCounterKey,
      value: number,
    ): CharacterProfile | null;
    updateProfileGold(
      profileId: string,
      value: number,
    ): CharacterProfile | null;
    adjustProfileGold(
      profileId: string,
      value: number,
    ): CharacterProfile | null;
    updateProfileGoldHandfuls(profileId: string, value: number): CharacterProfile | null;
    cloneAlternateFormTemplate(
      moduleId: string,
      input: AlternateFormTemplateCloneInput,
    ): AlternateFormCustomFormInput | null;
    getAlternateFormConfigurationReadModel(
      moduleId: string,
      input: AlternateFormTemplateCloneInput,
    ): AlternateFormConfigurationReadModel | null;
    getAlternateFormDraftReadModel(
      moduleId: string,
      input: AlternateFormCustomFormInput,
      activation?: AlternateFormActivationSelection,
    ): AlternateFormCustomFormDraftReadModel | null;
    getAlternateForms(moduleId: string): AlternateFormCustomFormsReadModel;
    createAlternateForm(
      moduleId: string,
      input: AlternateFormCustomFormInput,
      portrait?: ICharacterPortraitMetadata,
    ): AlternateFormCustomFormReadModel | null;
    updateAlternateForm(
      moduleId: string,
      formId: string,
      input: AlternateFormCustomFormInput,
    ): AlternateFormCustomFormReadModel | null;
    setAlternateFormPortrait(moduleId: string, formId: string, portrait: ICharacterPortraitMetadata | null): boolean;
    saveAndTransformAlternateForm(input: AlternateFormSaveAndTransformInput): AlternateFormReadModel;
    deleteAlternateForm(moduleId: string, formId: string): boolean;
    getAlternateFormReadModel(moduleId: string): AlternateFormReadModel | null;
    getAlternateFormReadModels(): AlternateFormReadModel[];
    activateAlternateForm(input: AlternateFormActivationInput): AlternateFormReadModel;
    changeAlternateForm(input: AlternateFormActivationInput): AlternateFormReadModel;
    endAlternateForm(moduleId: string): AlternateFormReadModel;
}

export interface ICharacterSheetManager {
    getReadModel(): CharacterSheetReadModel;
    getPrimaryReadModel(): CharacterSheetReadModel;
    getActiveAlternateFormReadModel(): CharacterSheetReadModel | null;
    getAttachedProfileReadModels(): CharacterSheetAttachedProfileReadModel[];
    updatePrimaryProfileCounter(
      counter: CharacterProfileCounterKey,
      value: number,
    ): CharacterSheetReadModel;
    updatePrimaryGold(
      value: number,
    ): CharacterSheetReadModel;
    adjustPrimaryGold(
      value: number,
    ): CharacterSheetReadModel;
    updatePrimaryGoldHandfuls(value: number): CharacterSheetReadModel;
}

export interface IDiceResolutionManager {
    getPendingDiceResultRequest(): DiceResultReadModel | null;
    createDiceResultRequest(input: DiceResultRequestInput): DiceResultReadModel;
    cancelDiceResultRequest(requestId: string): DiceResultReadModel | null;
    validateDiceResultCompletion(requestId: string, result: number): DiceResultCompletion;
    completeDiceResultRequest(requestId: string, result: number): DiceResultCompletion;
}

export interface IRestManager {
    getReadModel(): RestReadModel;
    applyRestMove(input: RestMoveInput): RestMoveCommandResult;
    completeRestDiceResult(requestId: string, result: number): RestReadModel;
    completeRest(input: RestCompletionInput): RestReadModel;
}

export interface IEffectsManager {
    getAvailableEffectsReadModel(): EffectsAvailableReadModel;
    getActiveEffectsSummaryReadModel(): EffectsActiveSummaryReadModel;
    applyManualEffect(input: EnhancementContributionInput): EffectsAvailableReadModel;
    removeManualEffect(target: CharacterScalarKey): EffectsAvailableReadModel;
    applyConditionEffect(conditionId: string): EffectsAvailableReadModel;
    removeConditionEffect(conditionId: string): EffectsAvailableReadModel;
    applyCustomEffect(effectId: string): EffectsAvailableReadModel;
    removeCustomEffect(effectId: string): EffectsAvailableReadModel;
    getFeatureActionsReadModel(profileId?: string): FeatureActionsReadModel;
    activateFeatureAction(input: FeatureActionActivationInput): FeatureActionsReadModel;
    endFeatureAction(input: FeatureActionIdentity): FeatureActionsReadModel;
    advanceFeatureActionDie(input: FeatureActionIdentity): FeatureActionsReadModel;
}

export interface IHeritageManager extends IBuildCompletionProvider {
    getSnapshot(): CharacterHeritageState;
    isMixedAncestryEnabled(): boolean;
    getSelectedAncestryIds(): string[];
    getSelectedCommunityId(): string | null;
    getSelectedTransformationId(): string | null;
    setTransformation(transformationId: string | null): CharacterHeritageState;
    setMixedAncestryEnabled(enabled: boolean): CharacterHeritageState;
    setPrimaryAncestry(ancestryId: string): CharacterHeritageState;
    setSecondaryAncestry(ancestryId: string): CharacterHeritageState;
    setSelectedAncestryFeature(slot: CharacterAncestryFeatureSlot, featureId: string): CharacterHeritageState;
    setCommunity(communityId: string): CharacterHeritageState;
}

export interface ITraitsManager extends IBuildCompletionProvider {
    getBaseTraits(): CharacterTraitState;
    getTraitBreakdown(traitId: CharacterTraitId): TraitBreakdown;
    getBaseTraitValidation(): TraitBaseSpreadValidation;
    getClassSuggestedTraits(): CharacterTraitState | null;
    getPendingTraitBonusRequests(): DerivedDataRequest[];
    getActiveTraitBonusRequest(): DerivedDataRequest | null;
    getActiveTraitBonusSelections(): CharacterTraitId[];
    isTraitBonusTraitEligible(traitId: CharacterTraitId): boolean;
    setBaseTrait(traitId: CharacterTraitId, value: number): CharacterTraitState;
    applyClassSuggestions(): CharacterTraitState;
    toggleTraitBonusSelection(traitId: CharacterTraitId): CharacterTraitId[];
    applyPendingTraitBonusRequest(): DerivedDataState;
}

export interface IEquipmentManager extends IBuildCompletionProvider {
    getEquipmentState(): CharacterEquipmentState;
    getSelectedEquipmentSummary(): SelectedEquipmentSummary;
    getEquipmentPlayReadModel(): EquipmentPlayReadModel;
    getSuggestedEquipment(): EquipmentCatalogEntry[];
    getPrimaryWeaponCatalog(): EquipmentCatalogEntry[];
    getSecondaryWeaponCatalog(): EquipmentCatalogEntry[];
    getArmorCatalog(): EquipmentCatalogEntry[];
    getItemCatalog(): EquipmentCatalogEntry[];
    getEquipmentActionInfo(equipmentId: string): EquipmentActionInfo;
    getEquipmentPlayActionInfo(equipmentId: string): EquipmentPlayActionInfo;
    getEquipmentPlayEquipLockState(): EquipmentPlayEquipLockState;
    getStartingItemsPackReadModel(selections?: Record<string, string[]>): StartingItemsPackReadModel;
    getEquipmentModeContextReadModel(): EquipmentModeContextReadModel;
    getEquippedArmorSlotReadModel(): EquipmentArmorSlotReadModel | null;
    hasStartingItemSet(setKey: string): boolean;
    addSuggestedEquipment(equipmentId: string): CharacterEquipmentState;
    addWeaponToAvailable(weaponId: string, intent?: 'equip-if-empty'): CharacterEquipmentState;
    addArmorToAvailable(armorId: string, intent?: 'equip-if-empty'): CharacterEquipmentState;
    addItemToAvailable(itemId: string, quantity?: number): CharacterEquipmentState;
    addPrimaryClassStartingItems(classId: string, selections?: Record<string, string[]>): CharacterEquipmentState;
    addStartingItems(entries: CharacterStartingEquipmentEntry[], startingSet?: Pick<CharacterStartingItemSetState, 'setKey' | 'classId'>): CharacterEquipmentState;
    removePrimaryClassStartingItemSets(classId: string): CharacterEquipmentState;
    removeWeaponFromAvailable(weaponId: string): CharacterEquipmentState;
    removeArmorFromAvailable(armorId: string): CharacterEquipmentState;
    removeItemFromAvailable(itemId: string): CharacterEquipmentState;
    removeDeletedCustomEquipmentReferences(kind: 'weapon' | 'armor' | 'item', equipmentId: string): CharacterEquipmentState;
    setEquippedPrimaryWeapon(weaponId: string): CharacterEquipmentState;
    setEquippedSecondaryWeapon(weaponId: string): CharacterEquipmentState;
    setEquippedArmor(armorId: string): CharacterEquipmentState;
    addAndEquipCatalogEntry(equipmentId: string): CharacterEquipmentState;
    markEquippedArmorSlot(): CharacterEquipmentState;
    unmarkEquippedArmorSlot(): CharacterEquipmentState;
    repairEquippedArmorSlots(amount: number): CharacterEquipmentState;
    repairAllEquippedArmorSlots(): CharacterEquipmentState;
    useItemInPlay(input: string | EquipmentPlayActionInput): CharacterEquipmentState;
    completeItemUseDiceResult(requestId: string, result: number): CharacterEquipmentState;
    activateItemInPlay(input: string | EquipmentPlayActionInput): CharacterEquipmentState;
    equipWeaponInPlay(weaponId: string): CharacterEquipmentState;
    unequipWeaponInPlay(weaponId: string): CharacterEquipmentState;
    equipArmorInPlay(armorId: string): CharacterEquipmentState;
    unequipArmorInPlay(): CharacterEquipmentState;
    removeWeaponInPlay(weaponId: string): CharacterEquipmentState;
    removeArmorInPlay(armorId: string): CharacterEquipmentState;
    incrementItemQuantityInPlay(itemId: string): CharacterEquipmentState;
    decrementItemQuantityInPlay(itemId: string): CharacterEquipmentState;
    removeItemInPlay(itemId: string): CharacterEquipmentState;
    equipItemInPlay(equipmentId: string): CharacterEquipmentState;
    unequipItemInPlay(slot: CharacterEquippedSlot): CharacterEquipmentState;
}

export interface DomainCardActionSource {
  readonly sourceKind: 'domain-card';
  readonly sourceId: string;
  readonly action: FeatureActionDefinition;
}

export interface IDomainCardsManager extends IBuildCompletionProvider {
    getActiveDomainActionSources(): readonly DomainCardActionSource[];
    getCardState(): CharacterCardsState;
    getOwnershipReadModel(): DomainCardsOwnershipReadModel;
    getActiveSubclassCardDetails(): ActiveSubclassCardDetailReadModel[];
    getAccessibleDomains(): DomainCardsAccessibleDomain[];
    getAvailableCardCatalog(): DomainCardCatalogEntry[];
    getLoadoutCards(): DomainCardCatalogEntry[];
    getVaultCards(): DomainCardCatalogEntry[];
    getSelectedCardDetails(cardId: string | null | undefined): DomainCardCatalogEntry | null;
    getLoadoutState(): DomainCardsLoadoutState;
    getDefaultEffectHandling(): DomainCardEffectHandling;
    getStartingCardSelectionLimit(): number;
    getStartingCardSelections(): string[];
    getSelectionsRemaining(): number;
    isStartingCardFlowActive(): boolean;
    acquireCard(cardId: string): CharacterCardsState;
    moveCardToLoadout(cardId: string): CharacterCardsState;
    moveCardToVault(cardId: string): CharacterCardsState;
    removeCardAcquisition(cardId: string): CharacterCardsState;
}

export interface IDerivedDataManager {
    getSnapshot(profileId: string): DerivedDataProfileSnapshot;
    getSnapshots(): DerivedDataProfileSnapshot[];
    getDerivedScalarValue(key: CharacterScalarKey, profileId?: string): number;
    getScalarBreakdown(key: CharacterScalarKey, profileId?: string): DerivedScalarBreakdown;
    getScalarBreakdownExcludingSource(
      key: CharacterScalarKey,
      source: EnhancementSourceIdentity,
      profileId?: string,
    ): DerivedScalarBreakdown;
}

export interface IEnhancementManager {
    getEnhancementTemplateCapabilities(): EnhancementTemplateCapabilities;
    normalizeEnhancementTemplateRecords(records: unknown): EnhancementTemplateRecord[] | undefined;
    inspectEnhancementTemplateRecords(records: unknown): EnhancementEffectPlan;
    getSnapshot(): DerivedDataState;
    getPendingRequests(): DerivedDataRequest[];
    getPendingMulticlassRequests(): DerivedDataRequest[];
    hasPendingMulticlassRequest(): boolean;
    getContribution(id: string): EnhancementEntry | null;
    getActiveMulticlassContributions(): PersistedMulticlassSlotContribution[];
    hasActiveMulticlassContribution(): boolean;
    addRequest(request: DerivedDataRequest): DerivedDataState;
    removeRequest(id: string): DerivedDataState;
    resolveRequest(id: string, resolution: DerivedDataRequestResolution): DerivedDataState;
    resolveRequestWithSelections(
      id: string,
      selections: readonly EnhancementRequestSelectionInput[],
    ): DerivedDataState;
    getScalarStepRequestPreview(
      definition: ScalarStepBatchDefinition,
      requestId: string,
      draftSelections?: readonly ScalarStepRequestChoiceInput[],
    ): ScalarStepRequestPreview | null;
    resolveScalarStepRequestBatches(
      inputs: readonly ScalarStepBatchResolutionInput[],
    ): DerivedDataState;
    reconcileScalarStepRequestBatches(
      definitions: readonly ScalarStepBatchDefinition[],
      sourceKinds?: readonly ScalarStepSourceKind[],
    ): DerivedDataState;
    resolveMulticlassRequest(id: string): PersistedMulticlassSlotContribution | null;
    expireContributionsByDuration(durations: ContributionDuration | readonly ContributionDuration[]): DerivedDataState;
    reconcileSourceRequests(request: DerivedDataRequestSubmission): DerivedDataState;
    addContribution(entry: EnhancementEntry): DerivedDataState;
    removeContribution(id: string): DerivedDataState;
    removeContributionsBySource(sourceKind: string, sourceId: string): DerivedDataState;
    removeRequestsAndContributionsBySource(sourceKind: string, sourceIds: string | readonly string[]): DerivedDataState;
    reconcileSourceContributions(request: EnhancementContributionRequest): DerivedDataState;
    reconcileSourceContributionBatches(
      scope: { sourceKind: string; sourceSystem: string },
      batches: readonly EnhancementContributionRequest[],
    ): DerivedDataState;
    getContributionsBySource(sourceKind: string, sourceId: string): EnhancementEntry[];
    createContributionsFromEnhancementRecords(
      records: unknown,
      source: DerivedDataEnhancementTemplateSource,
    ): EnhancementEntry[];
    createRequestsFromEnhancementRequestTemplates(
      templates: unknown,
      source: DerivedDataEnhancementTemplateSource,
    ): DerivedDataRequest[];
    createRequestFromDefinition(input: EnhancementRequestDefinitionInput): DerivedDataRequest;
}

export interface IDerivedDataStorageManager extends IEnhancementManager {
  replaceAllRequests(requests: DerivedDataRequest[]): DerivedDataState;
  replaceAllContributions(entries: EnhancementEntry[]): DerivedDataState;
}

export interface ILevelingManager extends IBuildCompletionProvider {
    getSnapshot(): CharacterAdvancementState;
    getCurrentTier(): number;
    getLevelingViewModel(tiers?: LevelingTierDefinition[]): LevelingViewModel;
    getMartialStanceLearning(): MartialStanceLearningReadModel | null | undefined;
    setStancePick(level: number, stanceId: string | null): CharacterAdvancementState;
    getProfileTrainingSummary(profileId: string): ProfileTrainingSummary;
    getSelectedSubsystemRuntimeActionSources(): SelectedSubsystemActionSource[];
    setLevel(level: number, tiers: LevelingTierDefinition[]): CharacterAdvancementState;
    setCompanionTrainingBoxSelected(
      optionId: string,
      boxId: string,
      selected: boolean,
    ): CharacterAdvancementState;
    setOptionBoxSelected(
      tiers: LevelingTierDefinition[],
      tier: LevelingTierDefinition,
      option: LevelingTierOptionDefinition,
      boxId: string,
      selected: boolean,
    ): CharacterAdvancementState;
    isOptionBoxDisabled(
      tiers: LevelingTierDefinition[],
      tier: LevelingTierDefinition,
      option: LevelingTierOptionDefinition,
      boxId: string,
    ): boolean;
}

export interface ApplicationPreferences {
    showDetailsIcons: boolean;
}

export interface SettingsExportAvailability {
    available: boolean;
    reason?: string;
}

export interface SettingsPdfExportReadiness {
    characterSheet: SettingsExportAvailability;
    activeAlternateForm: SettingsExportAvailability;
}

export interface SettingsSnapshot {pack:PackState;character:CharacterState;compiler:CompilerHandoffSnapshot;srdMarkdown:SrdMarkdownReferenceState}

export interface ISettingsManager extends IBuildCompletionProvider {
    getSrdMarkdownDownload(sourceId:string):SrdMarkdownDownload|null;
    getAiHelpDownloads(): readonly SrdMarkdownDownload[];
    getSnapshot():SettingsSnapshot;
    launchCompiler():void;
    cancelCompiler():void;
    subscribeCompilerState(listener:(state:CompilerHandoffSnapshot)=>void):()=>void;
    getApplicationPreferences(): ApplicationPreferences;
    getPdfExportReadiness(): SettingsPdfExportReadiness;
    setShowDetailsIcons(showDetailsIcons: boolean): ApplicationPreferences;
    getViewAccessState(): ViewAccessState;
    canAccessView(viewId: string): boolean;
    canEnterNewCharacterName(): boolean;
    canCreateNewCharacter(name: string): boolean;
    createNewCharacter(name: string): void;
    importCharacterFromFile(file: File): Promise<void>;
    exportCurrentCharacter(): CharacterExportData;
}

export interface AppManagers {
  compilerCoordinator:CompilerLaunchCoordinator;
  eventBus: AppEventBus;
  packManager: IPackManager;
  characterManager: ICharacterManager;
  notesManager: INotesManager;
  experiencesManager: IExperiencesManager;
  customContentManager: ICustomContentManager;
  classManager: IClassManager;
  classFeatureManager: IClassFeatureManager;
  characterSheetManager: ICharacterSheetManager;
  diceResolutionManager: IDiceResolutionManager;
  restManager: IRestManager;
  effectsManager: IEffectsManager;
  heritageManager: IHeritageManager;
  traitsManager: ITraitsManager;
  equipmentManager: IEquipmentManager;
  domainCardsManager: IDomainCardsManager;
  derivedDataManager: IDerivedDataManager;
  enhancementManager: IEnhancementManager;
  levelingManager: ILevelingManager;
  settingsManager: ISettingsManager;
  buildCompletionProviders: BuildCompletionProviderMap;
}

export type IExperiencesManager = ExperiencesManager;

export type CharacterSheetLowerTab = 'sheet' | 'cards' | 'character-info' | 'equipment' | 'effects' | 'rest';

export interface AppSessionUiState {
  activeViewId: string;
  newCharacterName: string;
  selectedTraitId: CharacterTraitId | null;
  characterSheet: {
    selectedLowerTab: CharacterSheetLowerTab;
    cardsScrollTop?: number;
  };
  domainCards: {
    section: 'available' | 'loadout' | 'vault';
    selectedCardIds: Partial<Record<'available' | 'loadout' | 'vault', string>>;
    filters: Partial<Record<'available' | 'loadout' | 'vault', {
      domain?: string;
      level?: string;
      type?: string;
      ownership?: 'owned' | 'unowned';
    }>>;
    sort: Partial<Record<'available' | 'loadout' | 'vault', {
      key: 'isOwned' | 'title' | 'domainName' | 'level' | 'cardKind';
      direction: 'asc' | 'desc';
    }>>;
    scrollTops?: Partial<Record<'available' | 'loadout' | 'vault', number>>;
  };
  customContent: {
    section: 'weapons' | 'armor' | 'items' | 'effects';
    selectedIds: Partial<Record<'weapons' | 'armor' | 'items' | 'effects', string>>;
  };
  experiences: {
    profileId: string;
    selectedId: string | null;
  };
  notes: {
    profileId: string;
  };
  equipment: {
    category: string;
    contextKey: string;
    search: string;
    filters: Record<string, {
      search: string;
      [key: string]: string | undefined;
    }>;
    sort: Record<string, {
      key: string;
      direction: 'asc' | 'desc';
    } | undefined>;
    selectedEntryIds: Record<string, string | undefined>;
    scrollTops?: Record<string, number | undefined>;
    amount: number;
    startingItemSelections: Record<string, string[]>;
  };
}

export interface AppView {
  id: string;
  label: string;
  title: string;
  description: string;
  placeholderPurpose?: string;
}
