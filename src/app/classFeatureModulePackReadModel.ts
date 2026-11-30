import {
  readModuleProfileBaseValues, readModuleActivationMode, readModuleCapability,
  readModuleReminder, readModuleComposition, readModuleCounterPolicy,
  projectModuleActivationMode, projectModuleCapability, projectModuleReminder,
  projectModuleComposition, projectModuleCounterPolicy,
} from './enhancements/moduleStructureCodec';
import {readModuleEnhancement,readModuleEnhancementRequest,projectModuleEnhancement,projectModuleEnhancementRequest} from './enhancements/moduleEnhancementCodec';
import type {
  CharacterClassState,
  CharacterSingletonBaseValues,
  ClassFeatureModuleActivationMode,
  ClassFeatureModuleAttack,
  ClassFeatureModuleCapability,
  ClassFeatureModuleComposition,
  ClassFeatureModuleDescriptor,
  ClassFeatureModuleEnhancementRequestTemplate,
  ClassFeatureModuleEnhancementTemplate,
  ClassFeatureModuleFeature,
  ClassFeatureModuleOption,
  ClassFeatureModulePackReadModel,
  ClassFeatureModuleProfileApplicability,
  ClassFeatureModuleProfileKind,
  ClassFeatureModuleProfileMetadata,
  ClassFeatureModeKind,
  ClassFeatureModeMetadata,
  ClassFeatureModuleReminder,
  ClassFeatureModuleSourceKind,
  ClassFeatureModuleSourceLink,
  ClassFeatureModuleSourceOwnership,
  ClassFeatureSubsystemLevelUpOption,
  ClassFeatureSubsystemChoice,
  ClassFeatureSubsystemCounterPolicy,
  ClassFeatureSubsystemValueCatalog,
  ClassFeatureSubsystemSetupField,
  ClassFeatureSubsystemTrainingAllowance,
  ClassFeatureSubsystemSection,
  ClassFeatureSubsystemSheetModule,
  DomainCardsOwnershipReadModel,
  EnhancementTemplateAmount,
  ScalarEnhancementTemplate,
  StaticCharacterScalarKey,
} from './types.ts';
import { readFeatureActions } from './packReadModels.ts';
import { CharacterScalarDefinition } from './scalars/scalarDefinitions.generated.ts';
import { isRecord, readOptionalString, readSubsystemChoice, readValueCatalog } from './readModelParsing.ts';

const PROFILE_KINDS = new Set<ClassFeatureModuleProfileKind>(['companion', 'reference']);
const RUNTIME_MODE_KINDS = new Set<ClassFeatureModeKind>(['alternateForm']);
const SOURCE_KINDS = new Set<ClassFeatureModuleSourceKind>([
  'classFeature',
  'subclassFoundation',
  'subclassCard',
]);
const OPTION_KINDS = new Set<ClassFeatureModuleOption['kind']>(['fixed', 'evolved', 'hybrid']);
const OPERATIONS = new Set<ScalarEnhancementTemplate['operation']>(['add', 'subtract', 'set']);
const DIE_SIZES = new Set([4, 6, 8, 10, 12, 20]);
const SUBSYSTEM_SETUP_INPUT_KINDS = new Set<ClassFeatureSubsystemSetupField['inputKind']>([
  'text', 'textarea', 'select',
]);
const CANONICAL_LOCAL_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

function readFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function readPositiveInteger(value: unknown): number | null {
  return Number.isInteger(value) && (value as number) > 0 ? value as number : null;
}

function readStrictStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const entries = value.map(readOptionalString);
  return entries.every((entry): entry is string => Boolean(entry)) ? entries : null;
}

function readCanonicalUniqueIds(value: unknown): string[] | null {
  const entries = readStrictStringArray(value);
  return entries
    && entries.every((entry) => CANONICAL_LOCAL_ID.test(entry))
    && new Set(entries).size === entries.length
    ? entries
    : null;
}

function readArray<T>(value: unknown, reader: (entry: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;
  const entries = value.map(reader);
  return entries.every((entry): entry is T => entry !== null) ? entries : null;
}

function readOptionalArray<T>(
  value: unknown,
  reader: (entry: unknown) => T | null,
): T[] | null {
  return value === undefined ? [] : readArray(value, reader);
}

interface OptionalValue<T> {
  valid: boolean;
  value: T | null;
}

function readOptionalValue<T>(
  source: Record<string, unknown>,
  key: string,
  reader: (value: unknown) => T | null,
): OptionalValue<T> {
  if (source[key] === undefined) return { valid: true, value: null };
  const value = reader(source[key]);
  return { valid: value !== null, value };
}

function readSourceLink(value: unknown, sectionId: string): ClassFeatureModuleSourceLink | null {
  if (!isRecord(value)) return null;
  const sourceKind = readOptionalString(value.sourceKind);
  const sourceId = readOptionalString(value.sourceId);
  const referenceText = readOptionalString(value.referenceText);
  const externalSectionId = readOptionalString(value.externalSectionId);
  if (!sourceKind || !SOURCE_KINDS.has(sourceKind as ClassFeatureModuleSourceKind)) return null;
  if (!sourceId || !referenceText || externalSectionId !== sectionId) return null;
  return {
    sourceKind: sourceKind as ClassFeatureModuleSourceKind,
    sourceId,
    referenceText,
    externalSectionId,
  };
}

function readProfileMetadata(value: unknown): ClassFeatureModuleProfileMetadata | null {
  if (!isRecord(value)) return null;
  const profileKind = readOptionalString(value.profileKind);
  const defaultLabel = readOptionalString(value.defaultLabel);
  const baseValues = readProfileBaseValues(value.baseValues);
  return profileKind && PROFILE_KINDS.has(profileKind as ClassFeatureModuleProfileKind) && defaultLabel
    && baseValues
    ? { profileKind: profileKind as ClassFeatureModuleProfileKind, defaultLabel, baseValues }
    : null;
}

function readProfileBaseValues(value: unknown): Partial<CharacterSingletonBaseValues> | null {
  if (value === undefined) return {};
  const projected = Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : value;
  return readStructure(projected, readModuleProfileBaseValues);
}

function readRuntimeModeMetadata(value: unknown): ClassFeatureModeMetadata | null {
  if (!isRecord(value)) return null;
  const kind = readOptionalString(value.kind);
  const defaultLabel = readOptionalString(value.defaultLabel);
  return kind && RUNTIME_MODE_KINDS.has(kind as ClassFeatureModeKind) && defaultLabel
    ? { kind: kind as ClassFeatureModeKind, defaultLabel }
    : null;
}

function readEnhancement(value:unknown):ClassFeatureModuleEnhancementTemplate|null {try{return readModuleEnhancement(projectModuleEnhancement(value));}catch{return null;}}
function readEnhancementRequest(value:unknown):ClassFeatureModuleEnhancementRequestTemplate|null {try{return readModuleEnhancementRequest(projectModuleEnhancementRequest(value));}catch{return null;}}


function readFeature(value: unknown): ClassFeatureModuleFeature | null {
  if (!isRecord(value)) return null;
  if (Object.keys(value).some((key) => !['id', 'name', 'text', 'enhancements'].includes(key))) return null;
  const id = readOptionalString(value.id);
  const name = readOptionalString(value.name);
  const text = readOptionalString(value.text);
  const enhancements = readOptionalArray(value.enhancements, readEnhancement);
  return id && CANONICAL_LOCAL_ID.test(id) && name && text && enhancements
    ? { id, name, text, enhancements }
    : null;
}

function readAttack(value: unknown): ClassFeatureModuleAttack | null {
  if (!isRecord(value)) return null;
  const range = readOptionalString(value.range);
  const trait = readOptionalString(value.trait);
  const damage = readOptionalString(value.damage);
  const damageType = readOptionalString(value.damageType);
  return range && trait && damage && damageType ? { range, trait, damage, damageType } : null;
}

function readStructure<T>(value: unknown, read: (value: unknown) => T): T | null {
  try { return read(value); } catch { return null; }
}
function readActivationMode(value: unknown): ClassFeatureModuleActivationMode | null {
  return readStructure(projectModuleActivationMode(value), readModuleActivationMode);
}
function readCapability(value: unknown): ClassFeatureModuleCapability | null {
  return readStructure(projectModuleCapability(value), readModuleCapability);
}
function readReminder(value: unknown): ClassFeatureModuleReminder | null {
  return readStructure(projectModuleReminder(value), readModuleReminder);
}
function readComposition(value: unknown): ClassFeatureModuleComposition | null {
  return readStructure(projectModuleComposition(value), readModuleComposition);
}

function readTraitBonus(value: unknown): ClassFeatureModuleOption['traitBonus'] | null {
  if (!isRecord(value)) return null;
  const trait = readOptionalString(value.trait);
  const bonus = readFiniteNumber(value.value);
  return trait && bonus !== null ? { trait, value: bonus } : null;
}

interface OptionCollections {
  examples: string[];
  advantages: string[];
  features: ClassFeatureModuleFeature[];
  enhancements: ClassFeatureModuleEnhancementTemplate[];
  requests: ClassFeatureModuleEnhancementRequestTemplate[];
}

interface OptionHeader {
  id: string;
  kind: ClassFeatureModuleOption['kind'];
  name: string;
  text: string;
}

function readOptionHeader(value: Record<string, unknown>): OptionHeader | null {
  const id = readOptionalString(value.id);
  const kind = readOptionalString(value.kind) ?? 'fixed';
  const name = readOptionalString(value.name);
  const text = readOptionalString(value.text);
  return id && OPTION_KINDS.has(kind as ClassFeatureModuleOption['kind']) && name && text
    ? { id, kind: kind as ClassFeatureModuleOption['kind'], name, text }
    : null;
}

function readOptionCollections(value: Record<string, unknown>): OptionCollections | null {
  const examples = readOptionalArray(value.examples, (entry) => readOptionalString(entry));
  const advantages = value.advantages === undefined ? [] : readCanonicalUniqueIds(value.advantages);
  const features = readOptionalArray(value.features, readFeature);
  const enhancements = readOptionalArray(value.enhancements, readEnhancement);
  const requests = readOptionalArray(value.enhancementRequestTemplates, readEnhancementRequest);
  const featureIds = features?.map((feature) => feature.id);
  return examples && advantages && features && featureIds
    && new Set(featureIds).size === featureIds.length
    && enhancements && requests
    ? { examples, advantages, features, enhancements, requests }
    : null;
}

function readOption(value: unknown): ClassFeatureModuleOption | null {
  if (!isRecord(value)) return null;
  const header = readOptionHeader(value);
  const collections = readOptionCollections(value);
  const tier = readOptionalValue(value, 'tier', readPositiveInteger);
  const traitBonus = readOptionalValue(value, 'traitBonus', readTraitBonus);
  const evasionBonus = readOptionalValue(value, 'evasionBonus', readFiniteNumber);
  const attack = readOptionalValue(value, 'attack', readAttack);
  const composition = readOptionalValue(value, 'composition', readComposition);
  if (!header || !collections || [tier, traitBonus, evasionBonus, attack, composition].some((entry) => !entry.valid)) return null;
  return {
    ...header,
    ...(tier.value ? { tier: tier.value } : {}),
    examples: collections.examples,
    ...(traitBonus.value ? { traitBonus: traitBonus.value } : {}),
    ...(evasionBonus.value !== null ? { evasionBonus: evasionBonus.value } : {}),
    ...(attack.value ? { attack: attack.value } : {}),
    advantages: collections.advantages,
    features: collections.features,
    enhancements: collections.enhancements,
    enhancementRequestTemplates: collections.requests,
    ...(composition.value ? { composition: composition.value } : {}),
  };
}

interface ModuleHeader {
  id: string;
  name: string;
  text: string;
  sourceLink: ClassFeatureModuleSourceLink;
  profile: ClassFeatureModuleProfileMetadata | null;
  runtimeMode: ClassFeatureModeMetadata | null;
}

function readModuleHeader(value: unknown): ModuleHeader | null {
  if (!isRecord(value)) return null;
  const id = readOptionalString(value.id);
  const name = readOptionalString(value.name);
  const text = readOptionalString(value.text);
  if (!id || !name || !text) return null;
  const sourceLink = readSourceLink(value.sourceLink, id);
  return sourceLink ? {
    id,
    name,
    text,
    sourceLink,
    profile: readProfileMetadata(value.createsRuntimeProfile),
    runtimeMode: readRuntimeModeMetadata(value.runtimeMode),
  } : null;
}

function readOptionCatalog(
  value: Record<string, unknown>,
  header: ModuleHeader,
  sourceOwnership: ClassFeatureModuleSourceOwnership,
): ClassFeatureModuleDescriptor | null {
  if (!header.runtimeMode || header.profile) return null;
  const actionLabel = readOptionalString(value.actionLabel);
  const choiceGuidance = readOptionalValue(value, 'choiceGuidance', readOptionCatalogChoiceGuidance);
  const options = readArray(value.options, readOption);
  const activationModes = readOptionalArray(value.activationModes, readActivationMode);
  const runtimeCapabilities = readOptionalArray(value.runtimeCapabilities, readCapability);
  const runtimeReminders = readOptionalArray(value.runtimeReminders, readReminder);
  return actionLabel && choiceGuidance.valid && options?.length && activationModes && runtimeCapabilities && runtimeReminders
    ? {
      ...header, kind: 'optionCatalog', sourceOwnership, profile: null, runtimeMode: header.runtimeMode,
      actionLabel, choiceGuidance: choiceGuidance.value, options, activationModes, runtimeCapabilities, runtimeReminders,
    }
    : null;
}

function readOptionCatalogChoiceGuidance(value: unknown): { advantages: string } | null {
  if (!isRecord(value) || Object.keys(value).some((key) => key !== 'advantages')) return null;
  const advantages = readOptionalString(value.advantages);
  return advantages ? { advantages } : null;
}

function readSubsystemSection(value: unknown): ClassFeatureSubsystemSection | null {
  if (!isRecord(value)) return null;
  const id = readOptionalString(value.id);
  const kind = readOptionalString(value.kind);
  const name = readOptionalString(value.name);
  const text = readOptionalString(value.text);
  const step = value.step === undefined ? undefined : readPositiveInteger(value.step);
  return id && kind && name && text && step !== null
    ? { id, kind, name, text, ...(step ? { step } : {}) }
    : null;
}

function readLevelUpOption(value: unknown): ClassFeatureSubsystemLevelUpOption | null {
  if (!isRecord(value)) return null;
  const header = readLevelUpOptionHeader(value);
  if (!header) return null;
  const payload = readLevelUpOptionPayload(value);
  return payload ? { ...header, ...payload } : null;
}

function readLevelUpOptionHeader(
  value: Record<string, unknown>,
): Pick<ClassFeatureSubsystemLevelUpOption, 'id' | 'name' | 'text' | 'maxSelections'> | null {
  const id = readOptionalString(value.id);
  const name = readOptionalString(value.name);
  const text = readOptionalString(value.text);
  const maxSelections = readPositiveInteger(value.maxSelections);
  return id && name && text && maxSelections ? { id, name, text, maxSelections } : null;
}

function readLevelUpOptionPayload(
  value: Record<string, unknown>,
): Omit<ClassFeatureSubsystemLevelUpOption, 'id' | 'name' | 'text' | 'maxSelections'> | null {
  const enhancements = readOptionalArray(value.enhancements, readEnhancement);
  const requests = readOptionalArray(value.enhancementRequestTemplates, readEnhancementRequest);
  const choice = readOptionalValue(value, 'choice', readSubsystemChoice);
  const runtimeActions = readOptionalRuntimeActions(value.runtimeActions);
  if (!enhancements || !requests || !choice.valid || !runtimeActions) return null;
  return { enhancements, enhancementRequestTemplates: requests, choice: choice.value, runtimeActions };
}

function readOptionalRuntimeActions(value: unknown) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const actions = readFeatureActions(value);
  return actions.length === value.length ? actions : null;
}

function readCounterPolicy(value: unknown): ClassFeatureSubsystemCounterPolicy | null {
  // Legacy String conversions must execute outside the validation catch.
  const projected = projectModuleCounterPolicy(value);
  const parsed = readStructure(projected, readModuleCounterPolicy);
  if (!parsed || !isRecord(value) || !Array.isArray(value.recoveries)) return null;
  // Preserve accepted raw enum values only at the legacy app import boundary.
  const rawRecoveries = value.recoveries;
  return {
    ...parsed,
    stateField: value.stateField as ClassFeatureSubsystemCounterPolicy['stateField'],
    recoveries: parsed.recoveries.map((entry, index) => ({
      ...entry,
      trigger: rawRecoveries[index].trigger as ClassFeatureSubsystemCounterPolicy['recoveries'][number]['trigger'],
    })),
  };
}

function readSetupGuidance(value: unknown): { text: string } | null {
  const text = isRecord(value) ? readOptionalString(value.text) : null;
  return text ? { text } : null;
}

function readSetupField(value: unknown): ClassFeatureSubsystemSetupField | null {
  if (!isRecord(value)) return null;
  const id = readOptionalString(value.id);
  const label = readOptionalString(value.label);
  const inputKind = readSubsystemSetupInputKind(value.inputKind);
  const helpText = readOptionalString(value.helpText);
  const options = readStrictStringArray(value.options);
  if (!id || !label || !inputKind || typeof value.required !== 'boolean' || !helpText || /\bSTEP\s+\d+\b/iu.test(helpText) || !options) return null;
  const field: ClassFeatureSubsystemSetupField = {
    id,
    label,
    inputKind,
    required: value.required,
    helpText,
    options,
  };
  return applySetupSemanticRole(field, value.semanticRole);
}

function applySetupSemanticRole(
  field: ClassFeatureSubsystemSetupField,
  value: unknown,
): ClassFeatureSubsystemSetupField | null {
  if (value === undefined) return field;
  if (value !== 'identityName') return null;
  return { ...field, semanticRole: 'identityName' };
}

function readSubsystemSetupInputKind(value: unknown): ClassFeatureSubsystemSetupField['inputKind'] | null {
  return typeof value === 'string' && SUBSYSTEM_SETUP_INPUT_KINDS.has(value as ClassFeatureSubsystemSetupField['inputKind'])
    ? value as ClassFeatureSubsystemSetupField['inputKind']
    : null;
}

function readTrainingAllowance(
  value: unknown,
  cardOwnership: DomainCardsOwnershipReadModel,
): ClassFeatureSubsystemTrainingAllowance | null {
  if (!isRecord(value)) return null;
  const startingLevel = readPositiveInteger(value.startingLevel);
  const picksPerLevel = readPositiveInteger(value.picksPerLevel);
  const bonuses = readOptionalArray(value.bonuses, (bonus) => {
    if (!isRecord(bonus) || bonus.sourceKind !== 'subclassCard') return null;
    const sourceId = readOptionalString(bonus.sourceId);
    const count = readPositiveInteger(bonus.count);
    return sourceId && count ? { sourceKind: 'subclassCard' as const, sourceId, count } : null;
  });
  return startingLevel && picksPerLevel && bonuses
    ? {
        startingLevel,
        picksPerLevel,
        bonuses: bonuses.filter((bonus) => cardOwnership.ownedSubclassCardIds.includes(bonus.sourceId)),
      }
    : null;
}

function readExperiences(value: unknown) {
  if (!isRecord(value)) return null;
  const text = readOptionalString(value.text);
  const startingCount = readPositiveInteger(value.startingCount);
  const startingModifier = readFiniteNumber(value.startingModifier);
  const newExperienceModifier = readFiniteNumber(value.newExperienceModifier);
  const examples = readStrictStringArray(value.examples);
  const ruleSectionIds = readStrictStringArray(value.ruleSectionIds);
  return text && startingCount && startingModifier !== null && newExperienceModifier !== null && examples && ruleSectionIds
    ? { text, startingCount, startingModifier, newExperienceModifier, examples, ruleSectionIds }
    : null;
}

function readSubsystemAttackFieldReferences(
  value: Record<string, unknown>,
  setupFields: ClassFeatureSubsystemSetupField[],
  damageTypes: string[],
): Pick<NonNullable<ClassFeatureSubsystemSheetModule['attack']>,
  'descriptionFieldId' | 'damageTypeFieldId'> | null {
  const descriptionFieldId = readOptionalString(value.descriptionFieldId);
  const damageTypeFieldId = readOptionalString(value.damageTypeFieldId);
  const descriptionField = setupFields.find((field) => field.id === descriptionFieldId);
  const damageTypeField = setupFields.find((field) => field.id === damageTypeFieldId);
  return descriptionFieldId && damageTypeFieldId
    && descriptionField && ['text', 'textarea'].includes(descriptionField.inputKind)
    && damageTypeField?.inputKind === 'select'
    && damageTypeField.options.length === damageTypes.length
    && damageTypeField.options.every((option, index) => option === damageTypes[index])
    ? { descriptionFieldId, damageTypeFieldId }
    : null;
}

function readSubsystemAttack(
  value: unknown,
  setupFields: ClassFeatureSubsystemSetupField[],
) {
  if (!isRecord(value)) return null;
  const text = readOptionalString(value.text);
  const damage = readOptionalString(value.damage);
  const range = readOptionalString(value.range);
  const damageTypes = readStrictStringArray(value.damageTypes);
  const ruleSectionIds = readStrictStringArray(value.ruleSectionIds);
  const fieldReferences = damageTypes
    ? readSubsystemAttackFieldReferences(value, setupFields, damageTypes)
    : null;
  return text && damage && range && damageTypes?.length && fieldReferences && ruleSectionIds
    ? { text, damage, range, damageTypes, ...fieldReferences, ruleSectionIds }
    : null;
}

function hasValidCapabilityRuleSections(
  sections: ClassFeatureSubsystemSection[],
  experiences: ClassFeatureSubsystemSheetModule['experiences'],
  attack: ClassFeatureSubsystemSheetModule['attack'],
): boolean {
  const byId = new Map(sections.map((section) => [section.id, section]));
  const assigned = new Set<string>();
  return [experiences?.ruleSectionIds ?? [], attack?.ruleSectionIds ?? []]
    .every((ids) => ids.every((id) => {
      const target = byId.get(id);
      if (!target || target.kind !== 'rules' || assigned.has(id)) return false;
      assigned.add(id);
      return true;
    }));
}

function readStress(value: unknown) {
  if (!isRecord(value)) return null;
  const text = readOptionalString(value.text);
  const rules = readStrictStringArray(value.rules);
  const recoveryRules = readStrictStringArray(value.recoveryRules);
  const damageHandling = readOptionalString(value.damageHandling);
  return text && rules && recoveryRules && damageHandling ? { text, rules, recoveryRules, damageHandling } : null;
}

function readSubsystemSheet(
  value: Record<string, unknown>,
  header: ModuleHeader,
  sourceOwnership: ClassFeatureModuleSourceOwnership,
  cardOwnership: DomainCardsOwnershipReadModel,
): ClassFeatureModuleDescriptor | null {
  if (!header.profile || header.runtimeMode) return null;
  const sections = readOptionalArray(value.sections, readSubsystemSection);
  const levelUpOptions = readOptionalArray(value.levelUpOptions, readLevelUpOption);
  const setupFields = readOptionalArray(value.setupFields, readSetupField);
  const trainingAllowance = readOptionalValue(
    value,
    'trainingAllowance',
    (entry) => readTrainingAllowance(entry, cardOwnership),
  );
  const setupGuidance = readOptionalValue(value, 'setupGuidance', readSetupGuidance);
  const experiences = readOptionalValue(value, 'experiences', readExperiences);
  const attack = readOptionalValue(value, 'attack', (entry) => readSubsystemAttack(entry, setupFields ?? []));
  const stress = readOptionalValue(value, 'stress', readStress);
  const valueCatalogs = readOptionalArray(value.valueCatalogs, readValueCatalog);
  const counterPolicies = readOptionalArray(value.counterPolicies, readCounterPolicy);
  if (!sections || !setupFields || !levelUpOptions
    || !valueCatalogs || !counterPolicies
    || [setupGuidance, experiences, attack, stress, trainingAllowance].some((entry) => !entry.valid)
    || !hasValidCapabilityRuleSections(sections, experiences.value, attack.value)) return null;
  return {
    ...header,
    kind: 'subsystemSheet',
    sourceOwnership,
    profile: header.profile,
    runtimeMode: null,
    sections,
    setupFields,
    setupGuidance: setupGuidance.value,
    experiences: experiences.value,
    attack: attack.value,
    stress: stress.value,
    valueCatalogs,
    counterPolicies,
    levelUpOptions,
    trainingAllowance: trainingAllowance.value,
  };
}

function readClassFeatureOwnership(
  sourceId: string,
  pack: Record<string, unknown>,
  classState: CharacterClassState,
): ClassFeatureModuleSourceOwnership | null {
  const feature = Array.isArray(pack.classFeatures)
    ? pack.classFeatures.find((entry) => isRecord(entry) && entry.id === sourceId)
    : undefined;
  const classId = isRecord(feature) ? readOptionalString(feature.classId) : null;
  if (classId && classId === classState.primary.classId) return 'primary';
  return classState.secondary.enabled && classId && classId === classState.secondary.classId ? 'secondary' : null;
}

function readSubclassOwnership(
  sourceId: string,
  pack: Record<string, unknown>,
  classState: CharacterClassState,
): ClassFeatureModuleSourceOwnership | null {
  const subclass = Array.isArray(pack.subclasses)
    ? pack.subclasses.find((entry) => isRecord(entry) && entry.id === sourceId)
    : undefined;
  const classId = isRecord(subclass) ? readOptionalString(subclass.classId) : null;
  if (sourceId === classState.primary.subclassId && classId === classState.primary.classId) return 'primary';
  return classState.secondary.enabled && sourceId === classState.secondary.subclassId
    && classId === classState.secondary.classId ? 'secondary' : null;
}

function readCardOwnership(
  sourceId: string,
  pack: Record<string, unknown>,
  cardOwnership: DomainCardsOwnershipReadModel,
): ClassFeatureModuleSourceOwnership | null {
  const validCard = Array.isArray(pack.cards) && pack.cards.some((entry) => (
    isRecord(entry) && entry.id === sourceId && entry.cardType === 'subclass'
  ));
  return validCard && cardOwnership.ownedSubclassCardIds.includes(sourceId)
    ? 'acquiredSubclassCard'
    : null;
}

function readSourceOwnership(
  link: ClassFeatureModuleSourceLink,
  pack: Record<string, unknown>,
  classState: CharacterClassState,
  cardOwnership: DomainCardsOwnershipReadModel,
): ClassFeatureModuleSourceOwnership | null {
  if (link.sourceKind === 'classFeature') return readClassFeatureOwnership(link.sourceId, pack, classState);
  if (link.sourceKind === 'subclassFoundation') return readSubclassOwnership(link.sourceId, pack, classState);
  return readCardOwnership(link.sourceId, pack, cardOwnership);
}

function createReference(
  header: ModuleHeader,
  sourceOwnership: ClassFeatureModuleSourceOwnership,
): ClassFeatureModuleDescriptor {
  return { ...header, kind: 'reference', sourceOwnership };
}

function usesDedicatedStanceSurfaces(section: Record<string, unknown>): boolean {
  return section.kind === 'rulesReference' && Array.isArray(section.stances) && section.stances.length > 0;
}

function readModule(
  value: unknown,
  pack: Record<string, unknown>,
  classState: CharacterClassState,
  cardOwnership: DomainCardsOwnershipReadModel,
): ClassFeatureModuleDescriptor | null {
  if (!isRecord(value) || usesDedicatedStanceSurfaces(value)) return null;
  const header = readModuleHeader(value);
  if (!header) return null;
  const sourceOwnership = readSourceOwnership(header.sourceLink, pack, classState, cardOwnership);
  if (!sourceOwnership) return null;
  if (value.kind === 'optionCatalog') {
    return readOptionCatalog(value, header, sourceOwnership) ?? createReference(header, sourceOwnership);
  }
  if (value.kind === 'subsystemSheet') {
    return readSubsystemSheet(value, header, sourceOwnership, cardOwnership) ?? createReference(header, sourceOwnership);
  }
  return createReference(header, sourceOwnership);
}

export function readClassFeatureModulePackReadModel(
  activePackData: Record<string, unknown> | null,
  classState: CharacterClassState,
  cardOwnership: DomainCardsOwnershipReadModel,
): ClassFeatureModulePackReadModel {
  if (!activePackData || !Array.isArray(activePackData.externalRulesSections)) return { modules: [] };
  return {
    modules: activePackData.externalRulesSections.flatMap((section): ClassFeatureModuleDescriptor[] => {
      const module = readModule(section, activePackData, classState, cardOwnership);
      return module ? [module] : [];
    }),
  };
}
