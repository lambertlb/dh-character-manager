import { normalizeFavor, normalizeManualDiceCount } from '../classResourcePolicy.ts';
import {normalizeAddedRollBases} from './characterDocumentCompatibility';
import type {
  AppEventBus,
  CharacterAdvancementState,
  CharacterBaseScalarProfilesSnapshot,
  CharacterBuildState,
  CharacterCardsState,
  CharacterClassState,
  CharacterCustomArmor,
  CharacterCustomContentState,
  CharacterCustomEffect,
  CharacterCustomItem,
  CharacterCustomWeapon,
  CharacterDocument,
  CharacterEnhancementState,
  CharacterEquipmentState,
  CharacterExperienceState,
  ICharacterExperience,
  CharacterExportData,
  CharacterFeatureBuildChoice,
  CharacterHeritageState,
  CharacterProfile,
  CharacterFeatureActionActivation,
  CharacterFeatureActionUse,
  CharacterPlayModuleState,
  CharacterPlayActiveMode,
  CharacterProfilePlayState,
  CharacterProfileProgression,
  CharacterPlayState,
  CharacterScalarKey,
  CharacterSingletonBaseValues,
  CharacterPrimaryClassInitialization,
  CharacterPrimaryClassBaseValue,
  CharacterSource,
  CharacterState,
  DerivedDataRequest,
  EnhancementEntry,
  ICharacterExportReconcilerRegistry,
  ICharacterBaseScalarSource,
  ICharacterImportExportManager,
  IProfileNotesState,
  ICharacterStorageManager,
  PackSummary,
} from '../types.ts';
import { characterScalarKeyFactory } from '../scalars/CharacterScalarKey.ts';
import {
  CHARACTER_SINGLETON_SCALAR_DEFINITIONS,
  CharacterScalarDefinition,
} from '../scalars/scalarDefinitions.generated.ts';
import type { StaticScalarAddress } from '../scalars/scalarDefinitions.generated.ts';
import { readStoredPortraitMetadata, validatePortraitMetadata } from '../notesPortrait.ts';
import { isMartialStanceTraitId, MARTIAL_FOCUS_MAXIMUM, PRIMARY_STANCE_GRANT_LEVEL } from '../martialStanceLearning.ts';

import { BaseManager, isRecord } from './BaseManager.ts';

interface CharacterManagerOptions {
  eventBus: AppEventBus;
  resolveTransformationIds?: () => readonly string[] | null;
}

type CharacterDocumentReconciler = (document: CharacterDocument) => CharacterDocument;

interface StoredCharacterCache {
  schemaVersion: 1;
  document: CharacterDocument;
  source: CharacterSource;
  cachedAt: string;
}

const CHARACTER_STORAGE_KEY = 'dhcm.character';
const DEFAULT_PRIMARY_PROFICIENCY = 1;
const PRIMARY_CLASS_BASE_SCALAR_KEYS: readonly CharacterScalarKey[] = Object.freeze([
  CharacterScalarDefinition.COMBAT_EVASION.key,
  CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key,
  CharacterScalarDefinition.RESOURCE_MAX_STRESS.key,
]);
const CLASS_CATEGORY_BASE_SCALAR_KEYS = CHARACTER_SINGLETON_SCALAR_DEFINITIONS
  .filter((definition) => definition.category === 'class')
  .map((definition) => definition.key);
const CHARACTER_SINGLETON_SCALAR_KEYS = new Set<CharacterScalarKey>(
  CHARACTER_SINGLETON_SCALAR_DEFINITIONS.map((definition) => definition.key),
);

const DOCUMENT_KEYS = [
  'schemaVersion',
  'metadata',
  'build',
  'advancement',
  'enhancements',
  'runtime',
  'play',
  'notes',
] as const;
const METADATA_KEYS = [
  'name',
  'packId',
  'packName',
  'packVersion',
  'packSourceLabel',
  'createdAt',
  'updatedAt',
] as const;
const BUILD_KEYS = [
  'classState',
  'heritage',
  'equipment',
  'cards',
  'experiences',
  'featureBuildChoices',
  'customContent',
] as const;
const PROFILE_KEYS = [
  'id', 'kind', 'label', 'sourceSectionId', 'baseValues', 'playState', 'progression',
] as const;
const PLAY_STATE_KEYS = ['markedHitPoints', 'markedStress', 'hope', 'goldHandfuls'] as const;
const PROGRESSION_KEYS = [
  'selectedOptionIds', 'resolvedRequestIds', 'contributionIds', 'setupValues',
] as const;
const ALTERNATE_FORM_KEYS = ['id', 'templateId', 'composition', 'customization', 'portrait'] as const;
const NOTES_KEYS = ['profileId', 'description', 'backgroundAnswers', 'connections', 'sessionNotes', 'freeform', 'portrait'] as const;
const EXPERIENCE_KEYS = [
  'id',
  'profileId',
  'modifierKey',
  'name',
  'baseModifier',
  'description',
  'sourceKind',
  'sourceId',
  'requestId',
  'appliedAtLevel',
] as const;

function clone<T>(value: T): T {
  return structuredClone(value);
}

function createDefaultAdvancementState(): CharacterAdvancementState {
  return {
    level: 1,
    tierStates: {
      2: { tier: 2, unlocked: false, optionStates: {} },
      3: { tier: 3, unlocked: false, optionStates: {} },
      4: { tier: 4, unlocked: false, optionStates: {} },
    },
    companionTraining: { selections: [] },
    history: [],
    multiclass: { availableSlots: 0, claimedSlots: 0, claims: [] },
  };
}

function createDefaultEnhancementState(): CharacterEnhancementState {
  return { requests: [], contributions: [] };
}

function createDefaultProgression(): CharacterProfileProgression {
  return { selectedOptionIds: [], resolvedRequestIds: [], contributionIds: [] };
}

function createDefaultPlayState(): CharacterProfilePlayState {
  return { markedHitPoints: 0, markedStress: 0, hope: 0, goldHandfuls: 0 };
}

function getDefaultSingletonBaseValue(definition: CharacterScalarDefinition): number {
  if (definition === CharacterScalarDefinition.COMBAT_PROFICIENCY) {
    return DEFAULT_PRIMARY_PROFICIENCY;
  }
  if (definition === CharacterScalarDefinition.RESOURCE_MAX_HOPE) {
    return 6;
  }
  return 0;
}

function createCompleteSingletonBaseValues(): CharacterSingletonBaseValues {
  return Object.freeze(Object.fromEntries(
    CHARACTER_SINGLETON_SCALAR_DEFINITIONS.map((definition) => [
      definition.key,
      getDefaultSingletonBaseValue(definition),
    ]),
  )) as CharacterSingletonBaseValues;
}

function createDefaultRuntimeProfile(): CharacterProfile {
  return {
    id: 'primary',
    kind: 'character',
    label: 'Normal',
    baseValues: createCompleteSingletonBaseValues(),
    playState: createDefaultPlayState(),
    progression: createDefaultProgression(),
  };
}

function createDefaultRuntimeState(): CharacterPlayState {
  return {
    profiles: [createDefaultRuntimeProfile()],
    moduleStates: [],
    activeModes: [],
    featureActionActivations: [],
    featureActionUses: [],
  };
}

function createDefaultBuildState(): CharacterBuildState {
  return {
    classState: {
      primary: { slot: 'primary', source: 'base' },
      secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
    },
    heritage: { ancestryMode: 'standard', selectedAncestryFeatureIds: [] },
    equipment: {
      availableWeaponIds: [],
      availableArmors: [],
      availableItems: [],
      equipped: { activeNonSlotWeaponIds: [] },
    },
    cards: { owned: [], loadout: [], vault: [] },
    experiences: [],
    featureBuildChoices: [],
    customContent: { weapons: [], armor: [], items: [], effects: [] },
  };
}

function createDocument(metadata: CharacterDocument['metadata']): CharacterDocument {
  return {
    schemaVersion: 1,
    metadata,
    build: createDefaultBuildState(),
    advancement: createDefaultAdvancementState(),
    enhancements: createDefaultEnhancementState(),
    runtime: createDefaultRuntimeState(),
    play: {},
    notes: [],
  };
}

function createEmptyCharacterDocument(): CharacterDocument {
  const now = new Date().toISOString();
  return createDocument({
    name: '',
    packId: null,
    packName: null,
    packVersion: null,
    packSourceLabel: null,
    createdAt: now,
    updatedAt: now,
  });
}

function createNewCharacterDocument(name: string, pack: PackSummary): CharacterDocument {
  const now = new Date().toISOString();
  return createDocument({
    name: name.trim(),
    packId: pack.id,
    packName: pack.name,
    packVersion: pack.version,
    packSourceLabel: pack.source.label,
    createdAt: now,
    updatedAt: now,
  });
}

function createResetCharacterDocument(document: CharacterDocument): CharacterDocument {
  const now = new Date().toISOString();
  return createDocument({
    ...document.metadata,
    createdAt: now,
    updatedAt: now,
  });
}

function normalizePrimarySubclassId(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const subclassId = requireString(value, 'Primary subclass id').trim();
  if (!subclassId) {
    throw new Error('Primary subclass id is required when supplied.');
  }
  return subclassId;
}

function normalizePrimaryClassInitialization(
  input: CharacterPrimaryClassInitialization,
): CharacterPrimaryClassInitialization {
  const classId = requireString(input.classId, 'Primary class id').trim();
  const subclassId = normalizePrimarySubclassId(input.subclassId);
  if (!Array.isArray(input.baseValues)) {
    throw new Error('Primary class base values are required.');
  }
  const allowedKeys = new Set<CharacterScalarKey>([...PRIMARY_CLASS_BASE_SCALAR_KEYS, ...CLASS_CATEGORY_BASE_SCALAR_KEYS]);
  const values = new Map<CharacterScalarKey, number>();
  for (const entry of input.baseValues) {
    if (!allowedKeys.has(entry.key) || values.has(entry.key)) {
      throw new Error('Primary class base values must contain each approved generated key exactly once.');
    }
    if (typeof entry.value !== 'number' || !Number.isFinite(entry.value)) {
      throw new Error(`Primary class base value ${String(entry.key)} must be finite.`);
    }
    values.set(entry.key, entry.value);
  }
  if (PRIMARY_CLASS_BASE_SCALAR_KEYS.some((key) => !values.has(key))) {
    throw new Error('Primary class base values must contain each approved generated key exactly once.');
  }
  return {
    classId,
    ...(subclassId ? { subclassId } : {}),
    baseValues: [...PRIMARY_CLASS_BASE_SCALAR_KEYS, ...CLASS_CATEGORY_BASE_SCALAR_KEYS]
      .map((key) => ({ key, value: values.get(key) ?? 0 })),
  };
}

function normalizeBaseScalarValueInputs(
  input: readonly CharacterPrimaryClassBaseValue[],
): CharacterPrimaryClassBaseValue[] {
  if (!Array.isArray(input)) {
    throw new Error('Base scalar values must be an array.');
  }
  const keys = new Set<CharacterScalarKey>();
  return input.map((entry) => {
    if (!entry || !CHARACTER_SINGLETON_SCALAR_KEYS.has(entry.key)) {
      throw new Error('Base scalar values accept generated singleton keys only.');
    }
    if (keys.has(entry.key)) {
      throw new Error(`Duplicate base scalar key: ${entry.key}.`);
    }
    if (typeof entry.value !== 'number' || !Number.isFinite(entry.value)) {
      throw new Error(`Base scalar value ${entry.key} must be finite.`);
    }
    keys.add(entry.key);
    return { key: entry.key, value: entry.value };
  });
}

function applyPrimaryClassInitializationToDocument(
  document: CharacterDocument,
  input: CharacterPrimaryClassInitialization,
): CharacterDocument {
  const initialization = normalizePrimaryClassInitialization(input);
  return {
    ...document,
    build: {
      ...document.build,
      classState: {
        ...document.build.classState,
        primary: {
          slot: 'primary',
          source: 'base',
          classId: initialization.classId,
          ...(initialization.subclassId ? { subclassId: initialization.subclassId } : {}),
        },
      },
    },
    runtime: {
      ...document.runtime,
      profiles: document.runtime.profiles.map((profile) => profile.id === 'primary'
        ? {
            ...profile,
            baseValues: Object.assign(
              {},
              profile.baseValues,
              Object.fromEntries(initialization.baseValues.map(({ key, value }) => [key, value])),
            ) as CharacterSingletonBaseValues,
          }
        : profile),
    },
  };
}

function createExportFileName(name: string): string {
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '');
  return `${slug || 'character'}.json`;
}

function assertExactKeys(record: Record<string, unknown>, expected: readonly string[], label: string): void {
  const actual = Object.keys(record).sort();
  const canonical = [...expected].filter((key) => record[key] !== undefined).sort();
  if (actual.join('\0') !== canonical.join('\0')) {
    throw new Error(`${label} has unsupported or missing fields.`);
  }
}

function requireRecord(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error(`${label} must be an object.`);
  }
  return value;
}

function requireString(value: unknown, label: string, allowEmpty = false): string {
  if (typeof value !== 'string' || (!allowEmpty && value.trim() === '')) {
    throw new Error(`${label} must be a${allowEmpty ? '' : ' non-empty'} string.`);
  }
  return value;
}

function requireNullableString(value: unknown, label: string): string | null {
  if (value !== null && typeof value !== 'string') {
    throw new Error(`${label} must be a string or null.`);
  }
  return value;
}

function requireStringArray(value: unknown, label: string): string[] {
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== 'string')) {
    throw new Error(`${label} must be a string array.`);
  }
  return value;
}

function requireArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new Error(`${label} must be an array.`);
  }
  return value;
}

function assertBaseValues(value: unknown): asserts value is CharacterSingletonBaseValues {
  const record = requireRecord(value, 'Character profile baseValues');
  const expectedKeys = CHARACTER_SINGLETON_SCALAR_DEFINITIONS.map((definition) => definition.key);
  assertExactKeys(record, expectedKeys, 'Character profile baseValues');
  for (const key of expectedKeys) {
    if (typeof record[key] !== 'number' || !Number.isFinite(record[key])) {
      throw new Error(`Character profile baseValues.${key} must be finite.`);
    }
  }
}

function assertPlayState(value: unknown): asserts value is CharacterProfilePlayState {
  const record = requireRecord(value, 'Character profile playState');
  assertExactKeys(record, [...PLAY_STATE_KEYS, 'activeConditionIds'], 'Character profile playState');
  if (record.activeConditionIds !== undefined) {
    requireUniqueNonEmptyStringArray(record.activeConditionIds, 'Character profile activeConditionIds');
  }
  for (const key of PLAY_STATE_KEYS) {
    if (typeof record[key] !== 'number' || !Number.isInteger(record[key]) || record[key] < 0) {
      throw new Error(`Character profile playState.${key} must be a non-negative integer.`);
    }
  }
}

function assertProgression(value: unknown): asserts value is CharacterProfileProgression {
  const record = requireRecord(value, 'Character profile progression');
  assertExactKeys(record, PROGRESSION_KEYS, 'Character profile progression');
  requireStringArray(record.selectedOptionIds, 'Character profile selectedOptionIds');
  requireStringArray(record.resolvedRequestIds, 'Character profile resolvedRequestIds');
  requireStringArray(record.contributionIds, 'Character profile contributionIds');
  if (record.setupValues !== undefined) {
    const setup = requireRecord(record.setupValues, 'Character profile setupValues');
    if (Object.values(setup).some((entry) => typeof entry !== 'string')) {
      throw new Error('Character profile setupValues values must be strings.');
    }
  }
}

function requireUniqueNonEmptyStringArray(value: unknown, label: string): string[] {
  const entries = requireStringArray(value, label);
  if (entries.some((entry) => entry.trim() === '') || new Set(entries).size !== entries.length) {
    throw new Error(`${label} must contain unique non-empty strings.`);
  }
  return entries;
}

function assertAlternateFormPreset(value: unknown, index: number): string {
  const label = `Alternate-form custom form ${index + 1}`;
  const record = requireRecord(value, label);
  assertExactKeys(record, ALTERNATE_FORM_KEYS, label);
  const id = requireString(record.id, `${label} id`);
  requireString(record.templateId, `${label} templateId`);
  assertAlternateFormComposition(record.composition, `${label} composition`);
  assertAlternateFormCustomization(record.customization, `${label} customization`);
  if (record.portrait !== undefined && !readStoredPortraitMetadata(record.portrait)) {
    throw new Error(`${label} portrait is invalid.`);
  }
  return id;
}

function assertAlternateFormComposition(value: unknown, label: string): void {
  if (value === null) return;
  const record = requireRecord(value, label);
  assertExactKeys(record, ['componentTemplateIds', 'advantageIds', 'featureSelections'], label);
  requireUniqueNonEmptyStringArray(record.componentTemplateIds, `${label} componentTemplateIds`);
  requireUniqueNonEmptyStringArray(record.advantageIds, `${label} advantageIds`);
  const selections = requireArray(record.featureSelections, `${label} featureSelections`).map((entry, index) => {
    const selection = requireRecord(entry, `${label} feature selection ${index + 1}`);
    assertExactKeys(selection, ['componentTemplateId', 'featureId'], `${label} feature selection ${index + 1}`);
    return `${requireString(selection.componentTemplateId, `${label} feature selection componentTemplateId`)}\u0000${requireString(selection.featureId, `${label} feature selection featureId`)}`;
  });
  if (new Set(selections).size !== selections.length) {
    throw new Error(`${label} featureSelections must contain unique source-qualified selections.`);
  }
}

function assertAlternateFormCustomization(value: unknown, label: string): void {
  const record = requireRecord(value, label);
  assertExactKeys(record, ['name', 'appearance', 'notes', 'attackDescription'], label);
  for (const key of ['name', 'appearance', 'notes', 'attackDescription'] as const) {
    if (record[key] !== undefined) requireString(record[key], `${label} ${key}`);
  }
}

function assertPrimaryRuntimeProfile(
  kind: string,
  record: Record<string, unknown>,
): void {
  if (kind !== 'character' || record.sourceSectionId !== undefined) {
    throw new Error('Primary character profile cannot contain secondary profile state.');
  }
}

function assertSecondaryRuntimeProfile(
  kind: string,
  record: Record<string, unknown>,
): void {
  requireString(record.sourceSectionId, 'Secondary character profile sourceSectionId');
  if (!['companion', 'reference'].includes(kind)) {
    throw new Error('Secondary character profile kind is unsupported.');
  }
}

function assertRuntimeProfile(value: unknown): asserts value is CharacterProfile {
  const record = requireRecord(value, 'Character profile');
  assertExactKeys(record, PROFILE_KEYS, 'Character profile');
  const id = requireString(record.id, 'Character profile id');
  const kind = requireString(record.kind, 'Character profile kind');
  if (record.label !== undefined) {
    requireString(record.label, 'Character profile label');
  }
  assertBaseValues(record.baseValues);
  assertPlayState(record.playState);
  assertProgression(record.progression);
  const progression = record.progression as CharacterProfileProgression;
  if (id === 'primary') {
    assertPrimaryRuntimeProfile(kind, record);
    return;
  }
  assertSecondaryRuntimeProfile(kind, record);
}

function assertRuntimeModuleState(value: unknown): asserts value is CharacterPlayModuleState {
  const record = requireRecord(value, 'Character play module state');
  assertExactKeys(record, ['id', 'kind', 'sourceSectionId', 'savedAlternateForms'], 'Character play module state');
  requireString(record.id, 'Character play module state id');
  if (record.kind !== 'alternateForm') throw new Error('Character play module state kind is unsupported.');
  requireString(record.sourceSectionId, 'Character play module state sourceSectionId');
  const forms = requireArray(record.savedAlternateForms, 'Character play module savedAlternateForms');
  const ids = forms.map((form, index) => assertAlternateFormPreset(form, index));
  if (new Set(ids).size !== ids.length) throw new Error('Character play module saved form ids must be unique.');
}

function assertRuntimeActiveMode(value: unknown, modules: CharacterPlayModuleState[]): asserts value is CharacterPlayActiveMode {
  const record = requireRecord(value, 'Character play active mode');
  assertExactKeys(
    record,
    ['kind', 'moduleId', 'savedAlternateFormId', 'activationModeId', 'inputSelections'],
    'Character play active mode',
  );
  if (record.kind !== 'alternateForm') throw new Error('Character play active mode kind is unsupported.');
  const moduleId = requireString(record.moduleId, 'Character play active mode moduleId');
  const formId = requireString(record.savedAlternateFormId, 'Character play active mode savedAlternateFormId');
  requireString(record.activationModeId, 'Character play active mode activationModeId');
  const moduleState = modules.find((entry) => entry.id === moduleId && entry.kind === record.kind);
  if (!moduleState?.savedAlternateForms.some((entry) => entry.id === formId)) {
    throw new Error('Character play active mode must reference an owned saved form.');
  }
  const selections = requireArray(record.inputSelections, 'Character play active mode inputSelections');
  const inputIds = selections.map((selection) => {
    const entry = requireRecord(selection, 'Character play mode input selection');
    assertExactKeys(entry, ['inputId', 'scalarKey'], 'Character play mode input selection');
    const inputId = requireString(entry.inputId, 'Character play mode input selection inputId');
    const scalarKey = requireString(entry.scalarKey, 'Character play mode input selection scalarKey');
    const definition = CharacterScalarDefinition.tryFromKey(scalarKey);
    if (!definition?.isSingleton()) throw new Error('Character play mode input scalarKey is unsupported.');
    return inputId;
  });
  if (new Set(inputIds).size !== inputIds.length) throw new Error('Character play mode input ids must be unique.');
}

function assertMartialStanceState(value: unknown): void {
  const state = requireRecord(value, 'Character Martial Stance state');
  assertExactKeys(state, ['moduleId', 'focus', 'refocusUsed', 'active'], 'Character Martial Stance state');
  requireString(state.moduleId, 'Character Martial Stance module');
  if (typeof state.focus !== 'number' || !Number.isInteger(state.focus)
    || state.focus < 0 || state.focus > MARTIAL_FOCUS_MAXIMUM || typeof state.refocusUsed !== 'boolean') {
    throw new Error('Character Martial Stance Focus state is invalid.');
  }
  if (state.active === null) return;
  const active = requireRecord(state.active, 'Active Martial Stance');
  assertExactKeys(active, ['stanceId', 'traitId'], 'Active Martial Stance');
  requireString(active.stanceId, 'Active Martial Stance id');
  if (active.traitId !== undefined && !isMartialStanceTraitId(active.traitId)) {
    throw new Error('Active Martial Stance trait is invalid.');
  }
}

function assertFavorState(value: unknown): void {
  const state = requireRecord(value, 'Character Favor state');
  assertExactKeys(state, ['featureId', 'balance'], 'Character Favor state');
  requireString(state.featureId, 'Character Favor feature');
  if (typeof state.balance !== 'number' || normalizeFavor(state.balance) !== state.balance) {
    throw new Error('Character Favor balance is invalid.');
  }
}

function assertSlayerDiceState(value: unknown): void {
  const state = requireRecord(value, 'Character Slayer Dice state');
  assertExactKeys(state, ['featureId', 'count'], 'Character Slayer Dice state');
  requireString(state.featureId, 'Slayer Dice feature');
  if (typeof state.count !== 'number' || !Number.isSafeInteger(state.count) || state.count < 0) throw new Error('Slayer Dice count is invalid.');
}

function assertPrayerDiceState(value: unknown): void {
  const state = requireRecord(value, 'Character Prayer Dice state');
  assertExactKeys(state, ['featureId', 'count'], 'Character Prayer Dice state');
  requireString(state.featureId, 'Prayer Dice feature');
  if (typeof state.count !== 'number' || normalizeManualDiceCount(state.count) !== state.count) throw new Error('Prayer Dice count is invalid.');
}

function assertOptionalClassResourceStates(record: Record<string, unknown>): void {
  if (record.slayerDice !== undefined) assertSlayerDiceState(record.slayerDice);
  if (record.prayerDice !== undefined) assertPrayerDiceState(record.prayerDice);
  if (record.favor !== undefined) assertFavorState(record.favor);
  if (record.martialStance !== undefined) assertMartialStanceState(record.martialStance);
}

function assertRuntimeState(value: unknown): asserts value is CharacterPlayState {
  const record = requireRecord(value, 'Character play state');
  assertExactKeys(record, ['profiles', 'moduleStates', 'activeModes', 'featureActionActivations', 'featureActionUses', 'martialStance', 'favor', 'prayerDice', 'slayerDice'], 'Character play state');
  assertOptionalClassResourceStates(record);
  if (!Array.isArray(record.profiles) || record.profiles.length === 0) {
    throw new Error('Character play state must contain profiles.');
  }
  record.profiles.forEach(assertRuntimeProfile);
  const ids = record.profiles.map((profile) => (profile as CharacterProfile).id);
  if (!ids.includes('primary') || new Set(ids).size !== ids.length) {
    throw new Error('Character character profile ids must be unique and include primary.');
  }
  const moduleStates = requireArray(record.moduleStates, 'Character play moduleStates');
  moduleStates.forEach(assertRuntimeModuleState);
  const typedModules = moduleStates as CharacterPlayModuleState[];
  if (new Set(typedModules.map((entry) => entry.id)).size !== typedModules.length) {
    throw new Error('Character play module ids must be unique.');
  }
  const activeModes = requireArray(record.activeModes, 'Character play state activeModes');
  activeModes.forEach((mode) => assertRuntimeActiveMode(mode, typedModules));
  if (new Set((activeModes as CharacterPlayActiveMode[]).map((entry) => entry.kind)).size !== activeModes.length) {
    throw new Error('Character play active mode kinds must be unique.');
  }
  const activations = requireArray(record.featureActionActivations, 'Character play state featureActionActivations');
  activations.forEach(assertFeatureActionActivation);
  if (activations.some((activation) => !ids.includes((activation as CharacterFeatureActionActivation).profileId))) {
    throw new Error('Feature Action activation profile must exist.');
  }
  assertUniqueFeatureActionIdentities(activations, 'activation');
  const uses = requireArray(record.featureActionUses, 'Character play state featureActionUses');
  uses.forEach(assertFeatureActionUse);
  if (uses.some((use) => !ids.includes((use as CharacterFeatureActionUse).profileId))) {
    throw new Error('Feature Action use profile must exist.');
  }
  assertUniqueFeatureActionIdentities(uses, 'use');
}

function assertUniqueFeatureActionIdentities(
  records: unknown[],
  recordKind: 'activation' | 'use',
): void {
  const identities = records.map((record) => {
    const identity = record as CharacterFeatureActionActivation | CharacterFeatureActionUse;
    return JSON.stringify([identity.sourceKind, identity.sourceId, identity.actionId, identity.profileId]);
  });
  if (new Set(identities).size !== identities.length) {
    throw new Error(`Feature Action ${recordKind} identities must be unique.`);
  }
}

function assertFeatureActionDieFace(value: unknown): void {
  if (value !== undefined && (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 20)) throw new Error('Feature Action die face is invalid.');
}

function assertFeatureActionActivation(value: unknown): asserts value is CharacterFeatureActionActivation {
  const record = requireRecord(value, 'Feature Action activation');
  assertExactKeys(
    record,
    ['sourceKind', 'sourceId', 'actionId', 'profileId', 'selectedOptionIds', 'dieFace'],
    'Feature Action activation',
  );
  if (record.sourceKind !== 'class' && record.sourceKind !== 'subclass'
    && record.sourceKind !== 'subsystem_training' && record.sourceKind !== 'domain-card') {
    throw new Error('Feature Action activation sourceKind is not supported.');
  }
  assertFeatureActionDieFace(record.dieFace);
  requireString(record.sourceId, 'Feature Action activation sourceId');
  requireString(record.actionId, 'Feature Action activation actionId');
  requireString(record.profileId, 'Feature Action activation profileId');
  const selectedOptionIds = requireStringArray(
    record.selectedOptionIds,
    'Feature Action activation selectedOptionIds',
  );
  if (selectedOptionIds.length === 0 || new Set(selectedOptionIds).size !== selectedOptionIds.length) {
    throw new Error('Feature Action activation selectedOptionIds must be non-empty and unique.');
  }
}

function assertFeatureActionUse(value: unknown): asserts value is CharacterFeatureActionUse {
  const record = requireRecord(value, 'Feature Action use');
  assertExactKeys(record, ['sourceKind', 'sourceId', 'actionId', 'profileId', 'spentUses'], 'Feature Action use');
  if (record.sourceKind !== 'class' && record.sourceKind !== 'subclass'
    && record.sourceKind !== 'subsystem_training' && record.sourceKind !== 'domain-card') {
    throw new Error('Feature Action use sourceKind is not supported.');
  }
  requireString(record.sourceId, 'Feature Action use sourceId');
  requireString(record.actionId, 'Feature Action use actionId');
  requireString(record.profileId, 'Feature Action use profileId');
  if (!Number.isInteger(record.spentUses) || (record.spentUses as number) <= 0) {
    throw new Error('Feature Action spentUses must be a positive integer.');
  }
}

function normalizeFeatureActionStateDocument(value: unknown): unknown {
  if (!isRecord(value) || !isRecord(value.runtime)) return value;
  const runtime = value.runtime;
  if ('featureActionActivations' in runtime && 'featureActionUses' in runtime) return value;
  return {
    ...value,
    runtime: {
      ...runtime,
      ...('featureActionActivations' in runtime ? {} : { featureActionActivations: [] }),
      ...('featureActionUses' in runtime ? {} : { featureActionUses: [] }),
    },
  };
}

function assertMetadata(value: unknown): asserts value is CharacterDocument['metadata'] {
  const record = requireRecord(value, 'Character metadata');
  assertExactKeys(record, METADATA_KEYS, 'Character metadata');
  requireString(record.name, 'Character metadata name', true);
  requireNullableString(record.packId, 'Character metadata packId');
  requireNullableString(record.packName, 'Character metadata packName');
  requireNullableString(record.packVersion, 'Character metadata packVersion');
  requireNullableString(record.packSourceLabel, 'Character metadata packSourceLabel');
  requireString(record.createdAt, 'Character metadata createdAt');
  requireString(record.updatedAt, 'Character metadata updatedAt');
}

function assertExperience(value: unknown): asserts value is ICharacterExperience {
  const record = requireRecord(value, 'Character Experience');
  assertExactKeys(record, EXPERIENCE_KEYS, 'Character Experience');
  requireString(record.id, 'Character Experience id');
  requireString(record.profileId, 'Character Experience profile id');
  try {
    characterScalarKeyFactory.requireRecordCharacterScalarKey(record.modifierKey);
  } catch {
    throw new Error('Character Experience modifier key is malformed.');
  }
  requireString(record.name, 'Character Experience name');
  if (typeof record.baseModifier !== 'number' || !Number.isFinite(record.baseModifier)) {
    throw new Error('Character Experience base modifier must be finite.');
  }
  if (record.description !== undefined) {
    requireString(record.description, 'Character Experience description');
  }
  requireString(record.sourceKind, 'Character Experience source kind');
  requireString(record.sourceId, 'Character Experience source id');
  if (record.requestId !== undefined) {
    requireString(record.requestId, 'Character Experience request id');
  }
  if (
    record.appliedAtLevel !== undefined
    && (typeof record.appliedAtLevel !== 'number' || !Number.isFinite(record.appliedAtLevel))
  ) {
    throw new Error('Character Experience applied level must be finite.');
  }
}

function assertExperiences(value: unknown): asserts value is CharacterExperienceState {
  if (!Array.isArray(value)) {
    throw new Error('Character build.experiences must be an array.');
  }
  value.forEach(assertExperience);
  const entries = value as CharacterExperienceState;
  if (new Set(entries.map((entry) => entry.id)).size !== entries.length) {
    throw new Error('Character Experiences contain a duplicate id.');
  }
  try {
    characterScalarKeyFactory.validateUniqueRecordCharacterScalarKeys(
      entries.map((entry) => entry.modifierKey),
    );
  } catch {
    throw new Error('Character Experiences contain a malformed or duplicate modifier key.');
  }
  const names = entries.map((entry) => `${entry.profileId}\0${entry.name.trim().toLocaleLowerCase()}`);
  if (new Set(names).size !== names.length) {
    throw new Error('Character Experiences contain a duplicate name.');
  }
}

function assertExperienceProfiles(document: CharacterDocument): void {
  const profileIds = new Set(document.runtime.profiles.map((profile) => profile.id));
  for (const experience of document.build.experiences) {
    if (!profileIds.has(experience.profileId)) {
      throw new Error(`Character Experience profile does not exist: ${experience.profileId}.`);
    }
  }
}

function assertBuild(value: unknown): asserts value is CharacterBuildState {
  const record = requireRecord(value, 'Character build');
  assertExactKeys(record, BUILD_KEYS, 'Character build');
  requireRecord(record.classState, 'Character classState');
  requireRecord(record.heritage, 'Character heritage');
  requireRecord(record.equipment, 'Character equipment');
  requireRecord(record.cards, 'Character cards');
  requireRecord(record.customContent, 'Character customContent');
  assertExperiences(record.experiences);
  if (!Array.isArray(record.featureBuildChoices)) {
    throw new Error('Character build.featureBuildChoices must be an array.');
  }
}

function assertProfileNotes(value: unknown): asserts value is IProfileNotesState {
  const record = requireRecord(value, 'Character profile notes');
  assertExactKeys(record, NOTES_KEYS, 'Character notes');
  requireString(record.profileId, 'Character notes profile id');
  requireString(record.description, 'Character notes description', true);
  requireString(record.freeform, 'Character notes freeform', true);
  const backgroundAnswers = requireArray(record.backgroundAnswers, 'Character notes.backgroundAnswers');
  const connections = requireArray(record.connections, 'Character notes.connections');
  const sessionNotes = requireArray(record.sessionNotes, 'Character notes.sessionNotes');
  backgroundAnswers.forEach((entry, index) => {
    const answer = requireRecord(entry, `Character notes backgroundAnswers entry ${index + 1}`);
    assertExactKeys(answer, ['id', 'prompt', 'answer'], 'Character notes backgroundAnswers entries');
    requireString(answer.id, 'Character notes background answer id');
    requireString(answer.prompt, 'Character notes background answer prompt', true);
    requireString(answer.answer, 'Character notes background answer answer', true);
  });
  connections.forEach((entry, index) => {
    const connection = requireRecord(entry, `Character notes connections entry ${index + 1}`);
    assertExactKeys(
      connection,
      ['id', 'characterName', 'prompt', 'description'],
      'Character notes connections entries',
    );
    requireString(connection.id, 'Character notes connection id');
    requireString(connection.characterName, 'Character notes connection character name', true);
    requireString(connection.prompt, 'Character notes connection prompt', true);
    requireString(connection.description, 'Character notes connection description', true);
  });
  sessionNotes.forEach((entry, index) => {
    const sessionNote = requireRecord(entry, `Character notes sessionNotes entry ${index + 1}`);
    assertExactKeys(
      sessionNote,
      ['id', 'text', 'createdAt', 'updatedAt'],
      'Character notes sessionNotes entries',
    );
    requireString(sessionNote.id, 'Character notes session note id');
    requireString(sessionNote.text, 'Character notes session note text', true);
    requireString(sessionNote.createdAt, 'Character notes session note createdAt');
    requireString(sessionNote.updatedAt, 'Character notes session note updatedAt');
  });
  if (record.portrait !== null && !isRecord(record.portrait)) {
    throw new Error('Character notes portrait must be an object or null.');
  }
  if (isRecord(record.portrait)) {
    validatePortraitMetadata(record.portrait as unknown as NonNullable<IProfileNotesState['portrait']>);
  }
}

function assertNotes(value: unknown, profiles: CharacterProfile[]): asserts value is IProfileNotesState[] {
  const notes = requireArray(value, 'Character notes');
  notes.forEach(assertProfileNotes);
  const profileIds = notes.map((entry) => (entry as IProfileNotesState).profileId);
  if (new Set(profileIds).size !== profileIds.length) {
    throw new Error('Character notes profile ids must be unique.');
  }
  const eligibleProfileIds = new Set(profiles.map((profile) => profile.id));
  if (profileIds.some((profileId) => !eligibleProfileIds.has(profileId))) {
    throw new Error('Character notes profile does not exist.');
  }
}

function assertDocument(value: unknown): asserts value is CharacterDocument {
  const record = requireRecord(value, 'Character file');
  assertExactKeys(record, DOCUMENT_KEYS, 'Character file');
  if (record.schemaVersion !== 1) {
    throw new Error('Character schema version is not supported.');
  }
  assertMetadata(record.metadata);
  assertBuild(record.build);
  assertAdvancement(record.advancement);
  const enhancements = requireRecord(record.enhancements, 'Character enhancements');
  if (!Array.isArray(enhancements.requests) || !Array.isArray(enhancements.contributions)) {
    throw new Error('Character enhancements must contain request and contribution arrays.');
  }
  assertRuntimeState(record.runtime);
  assertExperienceProfiles(record as unknown as CharacterDocument);
  requireRecord(record.play, 'Character play');
  assertNotes(record.notes, (record.runtime as CharacterPlayState).profiles);
}

function assertAdvancement(value: unknown): asserts value is CharacterAdvancementState {
  const record = requireRecord(value, 'Character advancement');
  if (record.stanceSelections !== undefined) assertStanceSelections(record.stanceSelections);
  const companionTraining = requireRecord(record.companionTraining, 'Character companion training');
  assertExactKeys(companionTraining, ['selections'], 'Character companion training');
  const selections = requireArray(companionTraining.selections, 'Character companion training selections');
  const identities = selections.map((selection, index) => {
    const entry = requireRecord(selection, `Character companion training selection ${index + 1}`);
    assertExactKeys(entry, ['moduleId', 'optionId', 'boxId'], 'Character companion training selection');
    return JSON.stringify([
      requireString(entry.moduleId, 'Character companion training moduleId'),
      requireString(entry.optionId, 'Character companion training optionId'),
      requireString(entry.boxId, 'Character companion training boxId'),
    ]);
  });
  if (new Set(identities).size !== identities.length) {
    throw new Error('Character companion training selections contain a duplicate identity.');
  }
}

function assertStanceSelections(value: unknown): void {
  const selections = requireArray(value, 'Character stance choices');
  const slots = new Set<string>();
  const stances = new Set<string>();
  for (const selection of selections) {
    const entry = requireRecord(selection, 'Character stance choice');
    assertExactKeys(entry, ['moduleId', 'level', 'stanceId'], 'Character stance choice');
    const moduleId = requireString(entry.moduleId, 'Character stance moduleId');
    const stanceId = requireString(entry.stanceId, 'Character stance stanceId');
    if (typeof entry.level !== 'number' || !Number.isInteger(entry.level)
      || entry.level <= PRIMARY_STANCE_GRANT_LEVEL || entry.level > 10) {
      throw new Error('Character stance level must be an integer from 2 through 10.');
    }
    const slotId = JSON.stringify([moduleId, entry.level]);
    const choiceId = JSON.stringify([moduleId, stanceId]);
    if (slots.has(slotId) || stances.has(choiceId)) throw new Error('Character stance choices contain a duplicate.');
    slots.add(slotId);
    stances.add(choiceId);
  }
}

function assertSource(value: unknown): asserts value is CharacterSource {
  const record = requireRecord(value, 'Character source');
  assertExactKeys(record, ['kind', 'label'], 'Character source');
  if (record.kind !== 'new' && record.kind !== 'file' && record.kind !== 'local-cache') {
    throw new Error('Character source kind is not supported.');
  }
  requireString(record.label, 'Character source label');
}

export class CharacterManager extends BaseManager implements
  ICharacterStorageManager,
  ICharacterImportExportManager,
  ICharacterExportReconcilerRegistry,
  ICharacterBaseScalarSource {
  readonly #eventBus: AppEventBus;
  readonly #resolveTransformationIds: () => readonly string[] | null;
  readonly #exportReconcilers: CharacterDocumentReconciler[] = [];
  #runtimeBaseIndexes = new Map<string, ReadonlyMap<CharacterScalarKey, number>>();
  #state: CharacterState;

  constructor({ eventBus, resolveTransformationIds }: CharacterManagerOptions) {
    super();
    this.#eventBus = eventBus;
    this.#resolveTransformationIds = resolveTransformationIds ?? (() => null);
    this.#state = this.#createInitialState();
    this.#rebuildRuntimeBaseIndexes();
  }

  getSnapshot(): CharacterState {
    return clone(this.#state);
  }

  isCharacterLoaded(): boolean {
    return this.#state.status === 'ready' && this.#state.source !== null;
  }

  getNotesState(): IProfileNotesState[] { return clone(this.#state.document.notes); }
  getClassState(): CharacterClassState { return clone(this.#state.document.build.classState); }
  getHeritageState(): CharacterHeritageState { return clone(this.#state.document.build.heritage); }
  getEquipmentState(): CharacterEquipmentState { return clone(this.#state.document.build.equipment); }
  getCardState(): CharacterCardsState { return clone(this.#state.document.build.cards); }
  getExperienceState(): CharacterExperienceState { return clone(this.#state.document.build.experiences); }
  getFeatureBuildChoices(): CharacterFeatureBuildChoice[] { return clone(this.#state.document.build.featureBuildChoices); }
  getCustomContent(): CharacterCustomContentState { return clone(this.#state.document.build.customContent); }
  getCustomWeapons(): CharacterCustomWeapon[] { return this.getCustomContent().weapons; }
  getCustomArmor(): CharacterCustomArmor[] { return this.getCustomContent().armor; }
  getCustomItems(): CharacterCustomItem[] { return this.getCustomContent().items; }
  getCustomEffects(): CharacterCustomEffect[] { return this.getCustomContent().effects; }
  getPlayState(): CharacterPlayState { return clone(this.#state.document.runtime); }
  getAdvancementState(): CharacterAdvancementState { return clone(this.#state.document.advancement); }
  getDerivedDataRequests(): DerivedDataRequest[] { return clone(this.#state.document.enhancements.requests); }
  getDerivedDataContributions(): EnhancementEntry[] { return clone(this.#state.document.enhancements.contributions); }

  getBaseScalarValue(key: CharacterScalarKey, profileId = 'primary'): number {
    const index = this.#runtimeBaseIndexes.get(profileId);
    if (!index) {
      throw new Error(`Character character profile not found: ${profileId}`);
    }
    const value = index.get(key);
    if (value === undefined) {
      throw new Error(`Character scalar key not found in profile ${profileId}`);
    }
    return value;
  }

  setBaseScalarValues(
    profileIdInput: string,
    valuesInput: readonly CharacterPrimaryClassBaseValue[],
  ): CharacterState {
    const profileId = requireString(profileIdInput, 'Character character profile id');
    const values = normalizeBaseScalarValueInputs(valuesInput);
    const profileIndex = this.#state.document.runtime.profiles.findIndex((profile) => profile.id === profileId);
    if (profileIndex < 0) {
      throw new Error(`Character character profile not found: ${profileId}`);
    }
    if (values.length === 0) {
      return this.getSnapshot();
    }

    const profiles = clone(this.#state.document.runtime.profiles);
    const profile = profiles[profileIndex];
    profile.baseValues = Object.freeze({
      ...profile.baseValues,
      ...Object.fromEntries(values.map((entry) => [entry.key, entry.value])),
    }) as CharacterSingletonBaseValues;
    profiles[profileIndex] = profile;

    return this.#replaceDocument({
      ...this.#state.document,
      runtime: { ...this.#state.document.runtime, profiles },
    });
  }

  getBaseScalarProfilesSnapshot(): CharacterBaseScalarProfilesSnapshot {
    return {
      profiles: this.#state.document.runtime.profiles.map((profile) => ({
        profileId: profile.id,
        profileKind: profile.kind,
        values: new Map(this.#runtimeBaseIndexes.get(profile.id) ?? []),
      })),
    };
  }

  hasPrimaryClassSelected(): boolean { return Boolean(this.#state.document.build.classState.primary.classId); }
  hasPrimarySubclassSelected(): boolean { return Boolean(this.#state.document.build.classState.primary.subclassId); }
  hasSelectedClassAndSubclass(): boolean { return this.hasPrimaryClassSelected() && this.hasPrimarySubclassSelected(); }
  isMixedAncestryEnabled(): boolean { return this.#state.document.build.heritage.ancestryMode === 'mixed'; }
  hasPrimaryAncestrySelected(): boolean { return Boolean(this.#state.document.build.heritage.primaryAncestryId); }
  hasSecondaryAncestrySelected(): boolean { return Boolean(this.#state.document.build.heritage.secondaryAncestryId); }
  hasCommunitySelected(): boolean { return Boolean(this.#state.document.build.heritage.communityId); }

  registerExportReconciler(reconciler: CharacterDocumentReconciler): void {
    this.#exportReconcilers.push(reconciler);
  }

  replaceNotesState(notes: IProfileNotesState[]): CharacterState {
    return this.#replaceDocument({ ...this.#state.document, notes: clone(notes) });
  }

  replaceClassState(classState: CharacterClassState): CharacterState {
    return this.#replaceBuildSlice('classState', classState);
  }

  replaceHeritageState(heritage: CharacterHeritageState): CharacterState {
    return this.#replaceBuildSlice('heritage', heritage);
  }

  replaceEquipmentState(equipment: CharacterEquipmentState): CharacterState {
    return this.#replaceBuildSlice('equipment', equipment);
  }

  replaceCardState(cards: CharacterCardsState): CharacterState {
    return this.#replaceBuildSlice('cards', cards);
  }

  replaceExperienceState(experiences: CharacterExperienceState): CharacterState {
    assertExperiences(experiences);
    return this.#replaceBuildSlice('experiences', experiences);
  }

  replaceFeatureBuildChoices(featureBuildChoices: CharacterFeatureBuildChoice[]): CharacterState {
    return this.#replaceBuildSlice('featureBuildChoices', featureBuildChoices);
  }

  replaceCustomContent(customContent: CharacterCustomContentState): CharacterState {
    return this.#replaceBuildSlice('customContent', customContent);
  }

  replacePlayState(runtime: CharacterPlayState): CharacterState {
    assertRuntimeState(runtime);
    return this.#replaceDocument({ ...this.#state.document, runtime: clone(runtime) });
  }

  replaceAdvancementState(advancement: CharacterAdvancementState): CharacterState {
    return this.#replaceDocument({ ...this.#state.document, advancement: clone(advancement) });
  }

  replaceDerivedDataRequests(requests: DerivedDataRequest[]): CharacterState {
    return this.replaceDerivedDataState(requests, this.#state.document.enhancements.contributions);
  }

  replaceDerivedDataContributions(entries: EnhancementEntry[]): CharacterState {
    return this.replaceDerivedDataState(this.#state.document.enhancements.requests, entries);
  }

  replaceDerivedDataState(requests: DerivedDataRequest[], entries: EnhancementEntry[]): CharacterState {
    return this.#replaceDocument({
      ...this.#state.document,
      enhancements: { requests: clone(requests), contributions: clone(entries) },
    });
  }

  resetToNewCharacter(): CharacterState {
    if (!this.isCharacterLoaded()) {
      throw new Error('A loaded character is required before reset.');
    }
    this.#commitDocument(createResetCharacterDocument(this.#state.document), {
      source: this.#state.source,
      message: 'Reset the complete character to new-character defaults.',
    });
    return this.getSnapshot();
  }

  applyPrimaryClassInitialization(input: CharacterPrimaryClassInitialization): CharacterState {
    if (!this.isCharacterLoaded()) {
      throw new Error('A loaded character is required before class initialization.');
    }
    return this.#replaceDocument(applyPrimaryClassInitializationToDocument(this.#state.document, input));
  }

  resetToNewCharacterWithPrimaryClass(input: CharacterPrimaryClassInitialization): CharacterState {
    if (!this.isCharacterLoaded()) {
      throw new Error('A loaded character is required before class replacement.');
    }
    const document = applyPrimaryClassInitializationToDocument(
      createResetCharacterDocument(this.#state.document),
      input,
    );
    this.#commitDocument(document, {
      source: this.#state.source,
      message: `Reset the complete character and selected primary class "${document.build.classState.primary.classId}".`,
    });
    return this.getSnapshot();
  }

  createNewCharacter(name: string, pack: PackSummary): void {
    const trimmedName = name.trim();
    if (!trimmedName) {
      this.#setError('Enter a character name before creating a new character.');
      return;
    }
    this.#commitDocument(createNewCharacterDocument(trimmedName, pack), {
      source: { kind: 'new', label: 'Created in Settings' },
      message: `Created "${trimmedName}" and saved it to local storage.`,
    });
  }

  async importCharacterFromFile(file: File): Promise<void> {
    this.#setStatus('loading', `Reading ${file.name} and replacing the current character.`);
    try {
      const parsed = normalizeAddedRollBases(normalizeFeatureActionStateDocument(JSON.parse(await file.text()) as unknown));
      assertDocument(parsed);
      this.#assertTransformation(parsed);
      this.#commitDocument(clone(parsed), {
        source: { kind: 'file', label: file.name },
        message: `Imported "${parsed.metadata.name || 'Untitled character'}" from ${file.name}.`,
      });
    } catch (error) {
      this.#setError(error instanceof Error ? error.message : 'Unable to import the selected character file.');
    }
  }

  exportCurrentCharacter(): CharacterExportData {
    let document = clone(this.#state.document);
    for (const reconciler of this.#exportReconcilers) {
      document = reconciler(document);
    }
    assertDocument(document);
    if (!this.structuralEqual(document, this.#state.document)) {
      this.#commitDocument(document, { source: this.#state.source, message: this.#state.message });
    }
    const fileName = createExportFileName(document.metadata.name);
    this.#state = { ...this.#state, status: 'ready', error: null, message: `Prepared "${fileName}" for download.` };
    this.#eventBus.publishCharacterChanged(this.getSnapshot());
    return { fileName, content: JSON.stringify(document, null, 2) };
  }

  #replaceBuildSlice<Key extends keyof CharacterBuildState>(key: Key, value: CharacterBuildState[Key]): CharacterState {
    return this.#replaceDocument({
      ...this.#state.document,
      build: { ...this.#state.document.build, [key]: clone(value) },
    });
  }

  #replaceDocument(document: CharacterDocument): CharacterState {
    if (this.structuralEqual(document, this.#state.document)) {
      return this.getSnapshot();
    }
    this.#commitDocument(document, { source: this.#state.source, message: this.#state.message });
    return this.getSnapshot();
  }

  #commitDocument(document: CharacterDocument, details: Pick<CharacterState, 'source' | 'message'>): void {
    assertDocument(document);
    this.#assertTransformation(document);
    const nextDocument = clone(document);
    nextDocument.metadata.name = nextDocument.metadata.name.trim();
    nextDocument.metadata.updatedAt = new Date().toISOString();
    const nextState: CharacterState = {
      document: nextDocument,
      status: 'ready',
      source: details.source ?? { kind: 'local-cache', label: 'Browser local storage' },
      error: null,
      message: details.message,
    };
    this.#persistCache(nextState);
    this.#state = nextState;
    this.#rebuildRuntimeBaseIndexes();
    this.#eventBus.publishCharacterChanged(this.getSnapshot());
  }

  #setStatus(status: CharacterState['status'], message: string): void {
    this.#state = { ...this.#state, status, error: null, message };
    this.#eventBus.publishCharacterChanged(this.getSnapshot());
  }

  #setError(message: string): void {
    this.#state = { ...this.#state, status: 'error', error: message, message: null };
    this.#eventBus.publishCharacterChanged(this.getSnapshot());
  }

  #createInitialState(): CharacterState {
    const cache = this.readJsonCache(CHARACTER_STORAGE_KEY, (value) => this.#readCache(value), {
      onInvalidCache: 'remove',
    });
    if (cache) {
      return {
        document: clone(cache.document),
        status: 'ready',
        source: cache.source,
        error: null,
        message: 'Restored the current character from local storage.',
      };
    }
    const document = createEmptyCharacterDocument();
    this.persistJsonCache(CHARACTER_STORAGE_KEY, {
      schemaVersion: 1,
      document,
      source: { kind: 'local-cache', label: 'Browser local storage' },
      cachedAt: new Date().toISOString(),
    } satisfies StoredCharacterCache);
    return { document, status: 'idle', source: null, error: null, message: null };
  }

  #assertTransformation(document: CharacterDocument, cacheRestore = false): void {
    const id = document.build.heritage.transformationId;
    if (id === undefined || id === null) return;
    if (typeof id !== 'string') throw new Error('Transformation id must be a string or null.');
    const ids = this.#resolveTransformationIds();
    if (cacheRestore && ids === null) return;
    if (!ids?.includes(id)) throw new Error('Transformation must belong to the active pack.');
  }

  #readCache(value: unknown): StoredCharacterCache {
    const record = requireRecord(value, 'Stored character cache');
    assertExactKeys(record, ['schemaVersion', 'document', 'source', 'cachedAt'], 'Stored character cache');
    if (record.schemaVersion !== 1) {
      throw new Error('Stored character schema version is not supported.');
    }
    record.document = normalizeAddedRollBases(normalizeFeatureActionStateDocument(record.document));
    assertDocument(record.document);
    this.#assertTransformation(record.document, true);
    assertSource(record.source);
    const cachedAt = requireString(record.cachedAt, 'Stored character cache timestamp');
    return {
      schemaVersion: 1,
      document: clone(record.document),
      source: clone(record.source),
      cachedAt,
    };
  }

  #persistCache(state: CharacterState): void {
    this.persistJsonCache(CHARACTER_STORAGE_KEY, {
      schemaVersion: 1,
      document: state.document,
      source: state.source ?? { kind: 'local-cache', label: 'Browser local storage' },
      cachedAt: new Date().toISOString(),
    } satisfies StoredCharacterCache);
  }

  #rebuildRuntimeBaseIndexes(): void {
    this.#runtimeBaseIndexes = new Map(this.#state.document.runtime.profiles.map((profile) => [
      profile.id,
      new Map<CharacterScalarKey, number>([
        ...CHARACTER_SINGLETON_SCALAR_DEFINITIONS.map((definition) => [
          definition.key,
          profile.baseValues[definition.key as StaticScalarAddress],
        ] as const),
        ...this.#state.document.build.experiences
          .filter((experience) => experience.profileId === profile.id)
          .map((experience) => [
            experience.modifierKey,
            experience.baseModifier,
          ] as const),
      ]),
    ]));
  }
}
