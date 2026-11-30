import { MARTIAL_STANCE_SOURCE } from '../martialStanceLearning.ts';
import {
  CharacterScalarDefinition,
  CHARACTER_SINGLETON_SCALAR_DEFINITIONS,
} from '../scalars/scalarDefinitions.generated.ts';
import { formatSignedValue, humanizeLabel } from '../readModelParsing.ts';
import { formatWeaponAttackTrait, formatWeaponDamage } from '../equipmentEnhancementDisplay.ts';
import { BaseManager } from './BaseManager.ts';

import type {
  AppEventBus,
  AlternateFormReadModel,
  CharacterGoldReadModel,
  CharacterTraitId,
  ClassPackReadModel,
  ClassPackReadModelClass,
  ClassPackReadModelFeature,
  ClassPackReadModelSubclass,
  ClassFeatureModuleAttack,
  DerivedScalarBreakdown,
  EquipmentCatalogEntry,
  HeritagePackReadModel,
  HeritagePackReadModelAncestry,
  HeritagePackReadModelCommunity,
  HeritagePackReadModelFeature,
  IClassManager,
  IDerivedDataManager,
  IDomainCardsManager,
  IEquipmentManager,
  IExperiencesManager,
  IEffectsManager,
  IHeritageManager,
  ILevelingManager,
  IPackManager,
  PersistedEnhancementContribution,
  IClassFeatureManager,
  ICharacterSheetManager,
  ISettingsManager,
  ITraitsManager,
  CharacterSheetDerivedValueReadModel,
  CharacterSheetAlternateFormCapabilitiesReadModel,
  CharacterSheetAlternateFormNoteReadModel,
  CharacterSheetAlternateFormReadModel,
  CharacterSheetExperienceReadModel,
  CharacterSheetFeatureSummaryReadModel,
  CharacterSheetClassScalarReadModel,
  CharacterSheetReadModel,
  CharacterSheetTraitReadModel,
  CharacterSheetWeaponReadModel,
  CharacterSheetAttachedProfileAttackReadModel,
  CharacterSheetAttachedProfileReadModel,
  ClassFeatureAttachedProfileReadModel,
  ClassFeatureSubsystemSection,
  CharacterProfileCounterKey,
  SelectedEquipmentSummary,
  TraitBreakdown,
  TraitsPackReadModel,
} from '../types.ts';

interface CharacterSheetManagerOptions {
  eventBus?: AppEventBus;
  settingsManager: Pick<ISettingsManager, 'getSnapshot'>;
  packManager: Pick<
    IPackManager,
    'getClassPackReadModel' | 'getHeritagePackReadModel' | 'getTraitsPackReadModel'
  >;
  classManager: Pick<IClassManager, 'getSnapshot'>;
  heritageManager: Pick<
    IHeritageManager,
    'getSnapshot' | 'getSelectedAncestryIds' | 'getSelectedCommunityId'
  >;
  levelingManager: Pick<ILevelingManager, 'getSnapshot' | 'getProfileTrainingSummary'>;
  traitsManager: Pick<ITraitsManager, 'getTraitBreakdown'>;
  classFeatureManager: Pick<
    IClassFeatureManager,
    | 'getPrimaryProfilePlayState'
    | 'getMartialStanceReadModel'
    | 'getSlayerDiceReadModel'
    | 'getPrayerDiceReadModel'
    | 'getFavorReadModel'
    | 'getAttachedProfileReadModels'
    | 'getSetupState'
    | 'getAlternateFormReadModels'
    | 'getAlternateFormReadModel'
    | 'updateProfileCounter'
    | 'updateProfileGold'
    | 'adjustProfileGold'
    | 'updateProfileGoldHandfuls'
  >;
  equipmentManager: Pick<
    IEquipmentManager,
    'getSelectedEquipmentSummary' | 'getEquippedArmorSlotReadModel'
  >;
  domainCardsManager: Pick<IDomainCardsManager, 'getActiveSubclassCardDetails'>;
  experiencesManager: Pick<
    IExperiencesManager,
    'listExperiences' | 'getExperienceModifierBreakdown'
  >;
  derivedDataManager: Pick<
    IDerivedDataManager,
    'getSnapshot' | 'getScalarBreakdown' | 'getScalarBreakdownExcludingSource'
  >;
  effectsManager: Pick<IEffectsManager, 'getFeatureActionsReadModel'>;
}

const PRIMARY_PROFILE_ID = 'primary';
const ALTERNATE_FORM_SOURCE = { sourceKind: 'runtime-mode', sourceId: 'alternateForm' } as const;

const ALTERNATE_FORM_CAPABILITY_DEFAULTS: CharacterSheetAlternateFormCapabilitiesReadModel = {
  weaponAttacksAvailable: true,
  domainCardSpellActionsAvailable: true,
  equippedArmorIdentityVisible: true,
  inventorySummaryVisible: true,
  primaryArmorMechanicsRetained: true,
};

const RUNTIME_TRAIT_DEFINITIONS = [
  CharacterScalarDefinition.TRAIT_AGILITY,
  CharacterScalarDefinition.TRAIT_STRENGTH,
  CharacterScalarDefinition.TRAIT_FINESSE,
  CharacterScalarDefinition.TRAIT_INSTINCT,
  CharacterScalarDefinition.TRAIT_PRESENCE,
  CharacterScalarDefinition.TRAIT_KNOWLEDGE,
] as const;

function formatBreakdownContribution(
  contribution:
    | DerivedScalarBreakdown['contributions'][number]
    | PersistedEnhancementContribution,
  name?: string,
): string {
  const amount = contribution.amount.value;
  const operation = contribution.operation === 'set'
    ? `Set to ${amount}`
    : formatSignedValue(contribution.operation === 'subtract' ? -amount : amount);
  const source = name ?? `${humanizeLabel(contribution.sourceKind)} · ${humanizeLabel(contribution.sourceId)}`;
  return `${operation} from ${source}`;
}

function createTraitBreakdownLines(breakdown: TraitBreakdown): string[] {
  const contributionLines = breakdown.contributions.length > 0
    ? breakdown.contributions.map(contribution => formatBreakdownContribution(contribution))
    : ['No active contributions.'];
  return [
    `Base: ${breakdown.base}`,
    ...contributionLines,
    `Effective: ${breakdown.total}`,
  ];
}

function createBreakdownLines(
  breakdown: DerivedScalarBreakdown,
  resolveName?: (contribution: DerivedScalarBreakdown['contributions'][number]) => string | undefined,
): string[] {
  const contributionLines = breakdown.contributions.length > 0
    ? breakdown.contributions.map(contribution => formatBreakdownContribution(contribution, resolveName?.(contribution)))
    : ['No active contributions.'];
  return [
    `Base: ${breakdown.baseValue}`,
    ...contributionLines,
    `Effective: ${breakdown.effectiveValue}`,
  ];
}

const RUNTIME_TRAIT_IDS = [
  'agility',
  'strength',
  'finesse',
  'instinct',
  'presence',
  'knowledge',
] as const satisfies CharacterTraitId[];

function readMissingLabel(value: string | null | undefined): string {
  return value && value.length > 0 ? value : 'Not selected';
}

function findSelectedClass(
  catalog: ClassPackReadModel,
  classId: string | undefined,
): ClassPackReadModelClass | null {
  return classId ? catalog.classes.find((entry) => entry.id === classId) ?? null : null;
}

function findSelectedSubclass(
  selectedClass: ClassPackReadModelClass | null,
  subclassId: string | undefined,
): ClassPackReadModelSubclass | null {
  return selectedClass && subclassId
    ? selectedClass.subclasses.find((entry) => entry.id === subclassId) ?? null
    : null;
}

function readClassName(
  selectedClass: ClassPackReadModelClass | null,
  classId: string | undefined,
): string {
  return selectedClass?.name ?? readMissingLabel(classId);
}

function readSubclassName(
  selectedSubclass: ClassPackReadModelSubclass | null,
  subclassId: string | undefined,
): string {
  return selectedSubclass?.name ?? readMissingLabel(subclassId);
}

function readHeritageName(
  catalog: HeritagePackReadModel,
  manager: Pick<
    IHeritageManager,
    'getSnapshot' | 'getSelectedAncestryIds' | 'getSelectedCommunityId'
  >,
): string {
  const state = manager.getSnapshot();
  const ancestryNames = manager
    .getSelectedAncestryIds()
    .map((id) => catalog.ancestries.find((entry) => entry.id === id)?.name ?? id);
  const communityId = manager.getSelectedCommunityId();
  const communityName = communityId
    ? catalog.communities.find((entry) => entry.id === communityId)?.name ?? communityId
    : null;
  const names = state.ancestryMode === 'mixed'
    ? [...ancestryNames, communityName]
    : [ancestryNames[0] ?? null, communityName];

  return names.filter((entry): entry is string => Boolean(entry)).join(' / ') || 'Not selected';
}

function toReferenceSummary(
  feature: Pick<ClassPackReadModelFeature, 'id' | 'name' | 'text'>,
  sourceKind: CharacterSheetFeatureSummaryReadModel['sourceKind'],
  selectedCount = 1,
): CharacterSheetFeatureSummaryReadModel {
  return {
    id: feature.id,
    name: feature.name,
    text: feature.text,
    sourceKind,
    ...(selectedCount > 1 ? { sourceLabel: `x${selectedCount}` } : {}),
  };
}

function readBaseWeaponDamageDisplay(weapon: EquipmentCatalogEntry): string {
  return weapon.tableMeta.damage ?? 'Not listed';
}

function readProficiencyDiceCount(proficiency: number): number {
  return Number.isFinite(proficiency) ? Math.max(1, Math.floor(proficiency)) : 1;
}

function formatProficiencyWeaponDamage(
  weapon: EquipmentCatalogEntry,
  proficiency: number,
  damageModifier: number,
): string {
  if (!weapon.damage) return readBaseWeaponDamageDisplay(weapon);
  const damage = { ...weapon.damage, modifier: weapon.damage.modifier + damageModifier };
  return `${formatWeaponDamage(damage, readProficiencyDiceCount(proficiency))} ${humanizeLabel(damage.type)}`;
}

function formatProficiencyDamage(
  amount: string | undefined,
  type: string | undefined,
  proficiency: number,
  fallback: string,
  damageModifier = 0,
): string {
  const damageAmount = amount?.trim();
  const damageType = type?.trim();
  const match = /^(\d*)d(4|6|8|10|12|20)\s*([+-]\s*\d+)?$/i.exec(damageAmount ?? '');

  if (!match) {
    return fallback;
  }

  const dice = `${readProficiencyDiceCount(proficiency)}d${match[2]}`;
  const modifier = Number(match[3]?.replace(/\s+/g, '') ?? 0) + damageModifier;

  return [dice + (modifier ? formatSignedValue(modifier) : ''), damageType]
    .filter((entry): entry is string => Boolean(entry))
    .join(' ');
}

function formatProficiencyAttackDamage(
  damageAmount: string,
  damageType: string,
  proficiency: number,
  damageModifier: number,
): string {
  return formatProficiencyDamage(
    damageAmount,
    damageType,
    proficiency,
    [damageAmount, damageType].filter(Boolean).join(' '),
    damageModifier,
  );
}

function readSelectedAncestries(
  catalog: HeritagePackReadModel,
  manager: Pick<IHeritageManager, 'getSelectedAncestryIds'>,
): HeritagePackReadModelAncestry[] {
  return manager.getSelectedAncestryIds()
    .map((ancestryId) => catalog.ancestries.find((entry) => entry.id === ancestryId) ?? null)
    .filter((entry): entry is HeritagePackReadModelAncestry => entry !== null);
}

function readSelectedCommunity(
  catalog: HeritagePackReadModel,
  manager: Pick<IHeritageManager, 'getSelectedCommunityId'>,
): HeritagePackReadModelCommunity | null {
  const communityId = manager.getSelectedCommunityId();
  return communityId
    ? catalog.communities.find((entry) => entry.id === communityId) ?? null
    : null;
}

function readSelectedAncestryFeatures(
  ancestries: HeritagePackReadModelAncestry[],
  selectedFeatureIds: string[],
): HeritagePackReadModelFeature[] {
  const selectedFeatureIdSet = new Set(selectedFeatureIds);

  return ancestries.flatMap((ancestry) => (
    ancestry.features.filter((feature) => selectedFeatureIdSet.has(feature.id))
  ));
}

function createActiveWeaponReadModel(
  slot: CharacterSheetWeaponReadModel['slot'],
  entry: EquipmentCatalogEntry,
  proficiency: number,
  damageModifier: number,
): CharacterSheetWeaponReadModel {
  return {
    slot,
    id: entry.id,
    name: entry.title,
    ...(entry.attackTrait ? { trait: formatWeaponAttackTrait(entry.attackTrait) } : {}),
    ...(entry.tableMeta.range ? { range: entry.tableMeta.range } : {}),
    damageDisplay: formatProficiencyWeaponDamage(entry, proficiency, damageModifier),
    equipmentDetail: entry,
  };
}

function createRuntimeModeAttackReadModel(
  id: string,
  label: string,
  attack: ClassFeatureModuleAttack,
  proficiency: number,
  damageModifier: number,
): CharacterSheetWeaponReadModel {
  return {
    slot: 'non-slot',
    id,
    name: label,
    trait: attack.trait,
    range: attack.range,
    damageDisplay: formatProficiencyAttackDamage(attack.damage, attack.damageType, proficiency, damageModifier),
    equipmentDetail: null,
  };
}

function readAttachedSetupValue(
  owner: ClassFeatureAttachedProfileReadModel,
  fieldId: string,
): string {
  return owner.setupFields.find((field) => field.id === fieldId)?.value ?? '';
}

function createAttachedProfileAttackReadModel(
  owner: ClassFeatureAttachedProfileReadModel,
  damageDie: string,
  range: string,
  proficiency: number,
): CharacterSheetAttachedProfileAttackReadModel | null {
  if (!owner.attack) return null;
  const description = readAttachedSetupValue(owner, owner.attack.descriptionFieldId);
  const damageType = readAttachedSetupValue(owner, owner.attack.damageTypeFieldId);
  return {
    ...createRuntimeModeAttackReadModel(
      `attached-profile:${encodeURIComponent(owner.profileId)}:${encodeURIComponent(owner.sourceKind)}:${encodeURIComponent(owner.sourceId)}:attack`,
      description || owner.label,
      { trait: '', damage: damageDie, range, damageType },
      proficiency,
      0,
    ),
    description,
    damageDie,
    damageType,
    proficiency,
    guidance: readAttachedRuleSections(owner, owner.attack.ruleSectionIds),
  };
}

function readAttachedRuleSections(
  owner: ClassFeatureAttachedProfileReadModel,
  ids: readonly string[],
): ClassFeatureSubsystemSection[] {
  const byId = new Map(owner.rules.map((section) => [section.id, section]));
  return ids.flatMap((id) => {
    const section = byId.get(id);
    return section ? [structuredClone(section)] : [];
  });
}

function readActiveWeapons(
  summary: SelectedEquipmentSummary,
  proficiency: number,
  damageModifier: number,
): CharacterSheetWeaponReadModel[] {
  return [
    summary.primaryWeapon
      ? createActiveWeaponReadModel('primary', summary.primaryWeapon, proficiency, damageModifier)
      : null,
    summary.secondaryWeapon
      ? createActiveWeaponReadModel('secondary', summary.secondaryWeapon, proficiency, damageModifier)
      : null,
    ...summary.activeNonSlotWeapons.map((entry) => (
      createActiveWeaponReadModel('non-slot', entry, proficiency, damageModifier)
    )),
  ].filter((entry): entry is CharacterSheetWeaponReadModel => Boolean(entry));
}

function readActiveAlternateForm(
  workflow: AlternateFormReadModel | null,
): NonNullable<AlternateFormReadModel['active']> | null {
  return workflow?.active ?? null;
}

function areDamageThresholdsAvailable(
  equipment: SelectedEquipmentSummary,
  activeForm: NonNullable<AlternateFormReadModel['active']> | null,
): boolean {
  if (equipment.armor) return true;
  return activeForm?.capabilities.some((capability) => (
    capability.id === 'primary-armor-mechanics' && capability.state === 'retained'
  )) ?? false;
}

function readGoldModel(goldHandfuls: number): CharacterGoldReadModel {
  const normalizedTotal = Number.isFinite(goldHandfuls) ? Math.max(0, Math.floor(goldHandfuls)) : 0;

  return {
    goldHandfuls: normalizedTotal,
    handfuls: normalizedTotal % 10,
    bags: Math.floor((normalizedTotal % 100) / 10),
    chest: Math.floor(normalizedTotal / 100),
  };
}

/**
 * Owns Summary / Sheet read-model orchestration across existing feature owners.
 */
export class CharacterSheetManager extends BaseManager implements ICharacterSheetManager {
  readonly #settingsManager: CharacterSheetManagerOptions['settingsManager'];
  readonly #packManager: CharacterSheetManagerOptions['packManager'];
  readonly #classManager: CharacterSheetManagerOptions['classManager'];
  readonly #heritageManager: CharacterSheetManagerOptions['heritageManager'];
  readonly #levelingManager: CharacterSheetManagerOptions['levelingManager'];
  readonly #traitsManager: CharacterSheetManagerOptions['traitsManager'];
  readonly #classFeatureManager: CharacterSheetManagerOptions['classFeatureManager'];
  readonly #equipmentManager: CharacterSheetManagerOptions['equipmentManager'];
  readonly #domainCardsManager: CharacterSheetManagerOptions['domainCardsManager'];
  readonly #experiencesManager: CharacterSheetManagerOptions['experiencesManager'];
  readonly #derivedDataManager: CharacterSheetManagerOptions['derivedDataManager'];
  readonly #effectsManager: CharacterSheetManagerOptions['effectsManager'];

  constructor(options: CharacterSheetManagerOptions) {
    super({ eventBus: options.eventBus });
    this.#settingsManager = options.settingsManager;
    this.#packManager = options.packManager;
    this.#classManager = options.classManager;
    this.#heritageManager = options.heritageManager;
    this.#levelingManager = options.levelingManager;
    this.#traitsManager = options.traitsManager;
    this.#classFeatureManager = options.classFeatureManager;
    this.#equipmentManager = options.equipmentManager;
    this.#domainCardsManager = options.domainCardsManager;
    this.#experiencesManager = options.experiencesManager;
    this.#derivedDataManager = options.derivedDataManager;
    this.#effectsManager = options.effectsManager;
  }

  getReadModel(): CharacterSheetReadModel {
    return this.#createReadModel(PRIMARY_PROFILE_ID, this.#readAlternateFormWorkflow());
  }

  getPrimaryReadModel(): CharacterSheetReadModel {
    return this.#createReadModel(PRIMARY_PROFILE_ID, null, true);
  }

  getActiveAlternateFormReadModel(): CharacterSheetReadModel | null {
    const workflow = this.#readAlternateFormWorkflow();
    return workflow?.active
      ? this.#createReadModel(PRIMARY_PROFILE_ID, workflow)
      : null;
  }

  getAttachedProfileReadModels(): CharacterSheetAttachedProfileReadModel[] {
    return this.#classFeatureManager.getAttachedProfileReadModels().map((owner) => {
      const training = this.#levelingManager.getProfileTrainingSummary(owner.profileId);
      const attachedSnapshot = this.#derivedDataManager.getSnapshot(owner.profileId);
      const primarySnapshot = this.#derivedDataManager.getSnapshot(PRIMARY_PROFILE_ID);
      const proficiency = primarySnapshot.values.get(CharacterScalarDefinition.COMBAT_PROFICIENCY.key) ?? 0;
      const readCatalogLabel = (value: number | undefined, fallback: string) => (
        owner.valueCatalogs.flatMap((catalog) => catalog.values)
          .find((entry) => entry.value === value)?.label ?? fallback
      );
      const attack = owner.attack ? createAttachedProfileAttackReadModel(
        owner,
        readCatalogLabel(
          attachedSnapshot.values.get(CharacterScalarDefinition.COMBAT_DAMAGE_DIE_SIZE.key),
          owner.attack.damage,
        ),
        readCatalogLabel(
          attachedSnapshot.values.get(CharacterScalarDefinition.COMBAT_ATTACK_RANGE_STEP.key),
          owner.attack.range,
        ),
        proficiency,
      ) : null;
      const attackFieldIds = new Set(owner.attack
        ? [owner.attack.descriptionFieldId, owner.attack.damageTypeFieldId]
        : []);
      return {
        owner,
        identityFields: owner.setupFields.filter((field) => !attackFieldIds.has(field.id)),
        features: [
          ...training.options.filter((option) => option.selectedCount > 0)
            .map((option) => toReferenceSummary(option, 'subsystem_training', option.selectedCount)),
          ...this.#readAttachedSourceFeatures(owner),
        ],
        scalars: CHARACTER_SINGLETON_SCALAR_DEFINITIONS.map((definition) => ({
          key: definition.key,
          label: humanizeLabel(definition.key.split('.').at(-1) ?? definition.key),
          value: attachedSnapshot.values.get(definition.key) ?? 0,
        })),
        attack,
        experiences: this.#readExperiences(owner.profileId),
        experienceGuidance: readAttachedRuleSections(owner, owner.experiences?.ruleSectionIds ?? []),
        training: structuredClone(training),
        trainingChoices: structuredClone(
          this.#classFeatureManager.getSetupState(owner.profileId)?.scalarStepRequests ?? [],
        ),
        actions: this.#effectsManager.getFeatureActionsReadModel(owner.profileId).actions,
      };
    });
  }

  #createReadModel(
    profileId: string,
    alternateFormWorkflow: AlternateFormReadModel | null,
    excludeAlternateFormSource = false,
  ): CharacterSheetReadModel {
    const classState = this.#classManager.getSnapshot();
    const classCatalog = this.#packManager.getClassPackReadModel();
    const selectedClass = findSelectedClass(classCatalog, classState.primary.classId);
    const selectedSecondaryClass = classState.secondary.enabled
      ? findSelectedClass(classCatalog, classState.secondary.classId)
      : null;
    const selectedSubclass = findSelectedSubclass(selectedClass, classState.primary.subclassId);
    const equipment = this.#equipmentManager.getSelectedEquipmentSummary();
    const armorSlots = this.#equipmentManager.getEquippedArmorSlotReadModel();
    const playState = this.#classFeatureManager.getPrimaryProfilePlayState();
    const activeAlternateForm = readActiveAlternateForm(alternateFormWorkflow);
    const isAlternateForm = activeAlternateForm !== null;
    const readDerived = (definition: CharacterScalarDefinition<'singleton'>) => (
      this.#readDerivedValue(definition, profileId, excludeAlternateFormSource)
    );
    const proficiency = readDerived(CharacterScalarDefinition.COMBAT_PROFICIENCY);
    const maxHitPoints = readDerived(CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS);
    const maxStress = readDerived(CharacterScalarDefinition.RESOURCE_MAX_STRESS);
    const maxHope = readDerived(CharacterScalarDefinition.RESOURCE_MAX_HOPE);
    const maxArmorSlots = readDerived(CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS);
    const classScalarValues = this.#readClassScalarValues(selectedClass);
    const damageModifier = readDerived(CharacterScalarDefinition.COMBAT_DAMAGE);

    return {
      profileId,
      identity: {
        characterName: this.#settingsManager.getSnapshot().character.document.metadata.name,
        heritage: readHeritageName(this.#packManager.getHeritagePackReadModel(), this.#heritageManager),
        className: readClassName(selectedClass, classState.primary.classId),
        subclassName: readSubclassName(selectedSubclass, classState.primary.subclassId),
        level: this.#levelingManager.getSnapshot().level,
      },
      defenses: {
        damageThresholdsAvailable: areDamageThresholdsAvailable(equipment, activeAlternateForm),
        evasion: readDerived(CharacterScalarDefinition.COMBAT_EVASION),
        armorScore: readDerived(CharacterScalarDefinition.COMBAT_ARMOR_SCORE),
        majorDamageThreshold: readDerived(
          CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD,
        ),
        severeDamageThreshold: readDerived(
          CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD,
        ),
      },
      proficiency,
      traits: this.#readRuntimeTraits(profileId, isAlternateForm, excludeAlternateFormSource),
      resources: {
        hitPoints: {
          marked: playState.markedHitPoints,
          maximum: maxHitPoints.value,
          maximumDetails: maxHitPoints,
          readOnly: false,
        },
        stress: {
          marked: playState.markedStress,
          maximum: maxStress.value,
          maximumDetails: maxStress,
          readOnly: false,
        },
        hope: {
          current: playState.hope,
          maximum: maxHope.value,
          maximumDetails: maxHope,
          readOnly: false,
        },
        armorSlots: {
          marked: armorSlots?.markedSlots ?? 0,
          maximum: armorSlots?.maximumSlots ?? 0,
          maximumDetails: maxArmorSlots,
          readOnly: false,
        },
        gold: readGoldModel(playState.goldHandfuls),
      },
      equipment: this.#readCharacterSheetEquipment(equipment, proficiency.value, activeAlternateForm, damageModifier.value),
      experiences: this.#readExperiences(),
      features: {
        ...(classScalarValues.length ? { classScalarValues } : {}),
        hopeFeature: this.#readHopeFeature(selectedClass),
        classFeatures: [
          ...this.#readClassFeatures(selectedClass, equipment),
          ...this.#readClassFeatures(selectedSecondaryClass, equipment),
        ],
        subclassFeatures: this.#readSubclassFeatures(),
        heritageFeatures: this.#readHeritageFeatures(),
      },
      alternateForm: this.#readAlternateFormPresentation(alternateFormWorkflow, selectedClass),
      ...this.#readPrimaryCombatFeatures(damageModifier),
      warnings: [],
    };
  }

  #readPrimaryClassResources(): Pick<CharacterSheetReadModel, 'favor' | 'prayerDice' | 'slayerDice'> {
    const favor = this.#classFeatureManager.getFavorReadModel?.();
    const prayerDice = this.#classFeatureManager.getPrayerDiceReadModel?.();
    const slayerDice = this.#classFeatureManager.getSlayerDiceReadModel?.();
    return { ...(favor ? { favor } : {}), ...(prayerDice ? { prayerDice } : {}), ...(slayerDice ? { slayerDice } : {}) };
  }

  #readPrimaryCombatFeatures(damageModifier: CharacterSheetDerivedValueReadModel): Pick<CharacterSheetReadModel, 'martialStance' | 'damageModifier' | 'favor' | 'prayerDice' | 'slayerDice'> {
    const martialStance = this.#classFeatureManager.getMartialStanceReadModel?.();
    const namedDamageModifier = martialStance?.active ? {
      ...damageModifier,
      breakdownLines: createBreakdownLines(damageModifier.breakdown, contribution => (
        contribution.sourceKind === MARTIAL_STANCE_SOURCE.sourceKind && contribution.sourceId === MARTIAL_STANCE_SOURCE.sourceId
          ? martialStance.active?.name : undefined
      )),
    } : damageModifier;
    return {
      ...(martialStance ? { martialStance } : {}),
      ...this.#readPrimaryClassResources(),
      ...(damageModifier.value || damageModifier.breakdown.contributions.length ? { damageModifier: namedDamageModifier } : {}),
    };
  }

  #readClassScalarValues(selectedClass: ClassPackReadModelClass | null): CharacterSheetClassScalarReadModel[] {
    if (!selectedClass) return [];
    const rows = new Map<string, CharacterSheetClassScalarReadModel>();
    const options = selectedClass.advancementOptions?.flatMap((entry) => entry.choice.options) ?? [];
    for (const option of options) {
      const key = `${option.resolution.target}:${option.resolution.catalogId}`;
      if (rows.has(key)) continue;
      const row = this.#readClassScalarValue(selectedClass, option);
      if (row) rows.set(key, row);
    }
    return [...rows.values()];
  }

  #readClassScalarValue(
    selectedClass: ClassPackReadModelClass,
    option: NonNullable<ClassPackReadModelClass['advancementOptions']>[number]['choice']['options'][number],
  ): CharacterSheetClassScalarReadModel | null {
    const { target, catalogId } = option.resolution;
    const catalog = selectedClass.valueCatalogs?.find((entry) => entry.id === catalogId);
    if (!catalog || !CHARACTER_SINGLETON_SCALAR_DEFINITIONS.some((entry) => entry.key === target)) return null;
    const value = this.#derivedDataManager.getScalarBreakdown(target, PRIMARY_PROFILE_ID).effectiveValue;
    const valueLabel = catalog.values.find((entry) => entry.value === value)?.label;
    return valueLabel ? { classId: selectedClass.id, target, catalogId, label: option.label, valueLabel } : null;
  }

  #readRuntimeTraits(
    profileId: string,
    isAlternateForm: boolean,
    excludeAlternateFormSource: boolean,
  ): CharacterSheetTraitReadModel[] {
    const catalog = this.#packManager.getTraitsPackReadModel();
    return isAlternateForm || excludeAlternateFormSource
      ? this.#readAlternateTraits(catalog, profileId, excludeAlternateFormSource)
      : this.#readTraits(catalog);
  }

  #readCharacterSheetEquipment(
    equipment: SelectedEquipmentSummary,
    proficiency: number,
    activeAlternateForm: NonNullable<AlternateFormReadModel['active']> | null,
    damageModifier: number,
  ): CharacterSheetReadModel['equipment'] {
    if (activeAlternateForm) {
      return {
        activeWeapons: activeAlternateForm.attack
          ? [createRuntimeModeAttackReadModel(
              'runtime-mode:alternateForm:attack', activeAlternateForm.label, activeAlternateForm.attack, proficiency, damageModifier,
            )]
          : [],
        activeArmor: null,
        inventory: [],
      };
    }
    return {
      activeWeapons: readActiveWeapons(equipment, proficiency, damageModifier),
      activeArmor: equipment.armor,
      inventory: equipment.items,
    };
  }

  #readAlternateFormPresentation(
    workflow: AlternateFormReadModel | null,
    selectedClass: ClassPackReadModelClass | null,
  ): CharacterSheetAlternateFormReadModel | null {
    return workflow ? this.#createAlternateFormPresentation(workflow, selectedClass) : null;
  }

  updatePrimaryProfileCounter(
    counter: CharacterProfileCounterKey,
    value: number,
  ): CharacterSheetReadModel {
    this.#classFeatureManager.updateProfileCounter(
      PRIMARY_PROFILE_ID,
      counter,
      value,
    );
    return this.getReadModel();
  }

  updatePrimaryGold(
    value: number,
  ): CharacterSheetReadModel {
    this.#classFeatureManager.updateProfileGold(PRIMARY_PROFILE_ID, value);
    return this.getReadModel();
  }

  adjustPrimaryGold(
    value: number,
  ): CharacterSheetReadModel {
    this.#classFeatureManager.adjustProfileGold(PRIMARY_PROFILE_ID, value);
    return this.getReadModel();
  }

  updatePrimaryGoldHandfuls(value: number): CharacterSheetReadModel {
    this.#classFeatureManager.updateProfileGoldHandfuls(PRIMARY_PROFILE_ID, value);
    return this.getReadModel();
  }

  #readDerivedValue(
    definition: CharacterScalarDefinition<'singleton'>,
    profileId: string,
    excludeAlternateFormSource = false,
  ): CharacterSheetDerivedValueReadModel {
    const breakdown = excludeAlternateFormSource
      ? this.#derivedDataManager.getScalarBreakdownExcludingSource(
        definition.key,
        ALTERNATE_FORM_SOURCE,
        profileId,
      )
      : this.#derivedDataManager.getScalarBreakdown(definition.key, profileId);

    return {
      label: definition.displayName,
      target: definition.key,
      value: breakdown.effectiveValue,
      breakdown,
      breakdownLines: createBreakdownLines(breakdown),
    };
  }

  #readAlternateTraits(
    catalog: TraitsPackReadModel,
    profileId: string,
    excludeAlternateFormSource = false,
  ): CharacterSheetTraitReadModel[] {
    return RUNTIME_TRAIT_DEFINITIONS.map((definition, index) => {
      const breakdown = excludeAlternateFormSource
        ? this.#derivedDataManager.getScalarBreakdownExcludingSource(
          definition.key,
          ALTERNATE_FORM_SOURCE,
          profileId,
        )
        : this.#derivedDataManager.getScalarBreakdown(definition.key, profileId);
      const traitId = RUNTIME_TRAIT_IDS[index];
      return {
        id: traitId,
        label: catalog.traits.find((entry) => entry.id === traitId)?.name ?? traitId,
        baseValue: breakdown.baseValue,
        effectiveValue: breakdown.effectiveValue,
        breakdown,
        breakdownLines: createBreakdownLines(breakdown),
      };
    });
  }

  #readAlternateFormWorkflow(): AlternateFormReadModel | null {
    return this.#classFeatureManager.getAlternateFormReadModels()[0] ?? null;
  }

  #createAlternateFormPresentation(
    workflow: AlternateFormReadModel,
    selectedClass: ClassPackReadModelClass | null,
  ): CharacterSheetAlternateFormReadModel {
    const active = workflow.active;
    return {
      workflow,
      attack: active?.attack ?? null,
      advantages: active?.advantages ?? [],
      examples: active?.examples ?? [],
      notes: active ? this.#readAlternateFormNotes(workflow, active, selectedClass) : [],
      capabilities: active
        ? this.#readAlternateFormCapabilities(active.capabilities)
        : { ...ALTERNATE_FORM_CAPABILITY_DEFAULTS },
    };
  }

  #readAlternateFormCapabilities(
    capabilities: NonNullable<AlternateFormReadModel['active']>['capabilities'],
  ): CharacterSheetAlternateFormCapabilitiesReadModel {
    const isAvailable = (id: string): boolean => (
      capabilities.find((entry) => entry.id === id)?.state !== 'unavailable'
    );
    const isVisible = (id: string): boolean => (
      capabilities.find((entry) => entry.id === id)?.state !== 'hidden'
    );
    const isRetained = (id: string): boolean => (
      capabilities.find((entry) => entry.id === id)?.state === 'retained'
    );
    return {
      weaponAttacksAvailable: isAvailable('weapon-attacks'),
      domainCardSpellActionsAvailable: isAvailable('domain-card-spell-actions'),
      equippedArmorIdentityVisible: isVisible('equipped-armor-identity'),
      inventorySummaryVisible: isVisible('inventory-summary'),
      primaryArmorMechanicsRetained: isRetained('primary-armor-mechanics'),
    };
  }

  #readAlternateFormNotes(
    workflow: AlternateFormReadModel,
    active: NonNullable<AlternateFormReadModel['active']>,
    selectedClass: ClassPackReadModelClass | null,
  ): CharacterSheetAlternateFormNoteReadModel[] {
    const reminders = active.reminders
      .filter((reminder) => (
        reminder.sourceKind !== workflow.sourceLink.sourceKind
        || reminder.sourceId !== workflow.sourceLink.sourceId
      ))
      .map((reminder) => this.#resolveAlternateFormReminder(reminder, selectedClass))
      .filter((entry): entry is CharacterSheetFeatureSummaryReadModel => entry !== null)
      .map((entry) => ({ ...entry, kind: 'reminder' as const }));
    const playerNotes = active.notes
      ? [{
          id: `alternate-form:${active.formId}:notes`,
          name: 'Player Notes',
          text: active.notes,
          sourceKind: 'domain-card' as const,
          kind: 'player' as const,
        }]
      : [];
    return Array.from(new Map(
      [...playerNotes, ...reminders]
        .map((entry) => [`${entry.name}\u0000${entry.text}`, entry]),
    ).values());
  }

  #resolveAlternateFormReminder(
    reminder: NonNullable<AlternateFormReadModel['active']>['reminders'][number],
    selectedClass: ClassPackReadModelClass | null,
  ): CharacterSheetFeatureSummaryReadModel | null {
    if (reminder.sourceKind === 'classHopeFeature') {
      const feature = selectedClass?.features.find((entry) => entry.kind === 'hope');
      return feature ? toReferenceSummary(feature, 'class') : null;
    }
    if (reminder.sourceKind === 'classFeature') {
      const feature = selectedClass?.features.find((entry) => entry.id === reminder.sourceId);
      return feature ? toReferenceSummary(feature, 'class') : null;
    }
    const card = this.#domainCardsManager.getActiveSubclassCardDetails()
      .find((entry) => entry.id === reminder.sourceId);
    return card
      ? {
          id: card.id,
          name: card.title,
          text: card.text,
          sourceKind: 'subclass',
          sourceId: card.subclassId,
          subclassSource: card.subclassSource,
          sourceLabel: card.sourceLabel,
        }
      : null;
  }

  #readTraits(catalog: TraitsPackReadModel): CharacterSheetTraitReadModel[] {
    return RUNTIME_TRAIT_IDS.map((traitId) => {
      const breakdown = this.#traitsManager.getTraitBreakdown(traitId);

      return {
        id: traitId,
        label: catalog.traits.find((entry) => entry.id === traitId)?.name ?? traitId,
        baseValue: breakdown.base,
        effectiveValue: breakdown.total,
        breakdown,
        breakdownLines: createTraitBreakdownLines(breakdown),
      };
    });
  }

  #readExperiences(profileId = PRIMARY_PROFILE_ID): CharacterSheetExperienceReadModel[] {
    return this.#experiencesManager.listExperiences(profileId).map((entry) => ({
      entry,
      modifier: this.#experiencesManager.getExperienceModifierBreakdown(profileId, entry.id),
    }));
  }

  #readAttachedSourceFeatures(owner: CharacterSheetAttachedProfileReadModel['owner']): CharacterSheetFeatureSummaryReadModel[] {
    if (owner.sourceKind === 'class') {
      const selectedClass = this.#packManager.getClassPackReadModel().classes.find((entry) => entry.id === owner.sourceId) ?? null;
      return this.#readClassFeatures(selectedClass).map((feature) => ({ ...feature, sourceId: owner.sourceId }));
    }
    return this.#readSubclassFeatures().filter((feature) => (
      owner.sourceKind === 'subclassCard' ? feature.id === owner.sourceId
        : feature.sourceKind === owner.sourceKind && feature.sourceId === owner.sourceId
    ));
  }

  #readHopeFeature(
    selectedClass: ClassPackReadModelClass | null,
  ): CharacterSheetFeatureSummaryReadModel | null {
    const feature = selectedClass?.features.find((entry) => entry.kind === 'hope');

    return feature ? toReferenceSummary(feature, 'class') : null;
  }

  #readClassFeatures(
    selectedClass: ClassPackReadModelClass | null,
    equipment?: SelectedEquipmentSummary,
  ): CharacterSheetFeatureSummaryReadModel[] {
    const activeGrantedWeaponIds = new Set([
      equipment?.primaryWeapon,
      equipment?.secondaryWeapon,
      ...(equipment?.activeNonSlotWeapons ?? []),
    ].flatMap((entry) => entry?.sourceGranted ? [entry.id] : []));
    return selectedClass?.features
      .filter((entry) => entry.kind !== 'hope')
      .map((entry) => ({
        ...toReferenceSummary(entry, 'class'),
        ...(entry.equipmentGrants?.some((grant) => activeGrantedWeaponIds.has(grant.equipmentId))
          ? { activeEquipmentGrant: true as const }
          : {}),
      })) ?? [];
  }

  #readSubclassFeatures(): CharacterSheetFeatureSummaryReadModel[] {
    return this.#domainCardsManager.getActiveSubclassCardDetails().map((card) => ({
      id: card.id,
      name: card.title,
      text: card.text,
      sourceKind: 'subclass',
      sourceId: card.subclassId,
      subclassSource: card.subclassSource,
      sourceLabel: card.sourceLabel,
    }));
  }

  #readHeritageFeatures(): CharacterSheetFeatureSummaryReadModel[] {
    const catalog = this.#packManager.getHeritagePackReadModel();
    const ancestries = readSelectedAncestries(catalog, this.#heritageManager);
    const community = readSelectedCommunity(catalog, this.#heritageManager);
    const transformation = catalog.transformations?.find((entry) => entry.id === this.#heritageManager.getSnapshot().transformationId);
    const selectedFeatures = readSelectedAncestryFeatures(
      ancestries,
      this.#heritageManager.getSnapshot().selectedAncestryFeatureIds,
    );

    return [
      ...selectedFeatures.map((feature) => toReferenceSummary(feature, 'ancestry')),
      ...(community?.feature ? [toReferenceSummary(community.feature, 'community')] : []),
      ...(transformation?.features.map((feature) => toReferenceSummary(feature, 'transformation')) ?? []),
    ];
  }
}
