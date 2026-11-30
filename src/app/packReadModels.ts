import { FOUNDATION_STANCE_CHOICE_IDS } from './martialStanceLearning.ts';
import {readPackFeatureActionRecord,projectPackFeatureActionRecord} from './enhancements/featureActionCodec';
import type {
  CardsPackReadModel,
  CharacterEquipmentState,
  CharacterState,
  CharacterTraitId,
  ClassPackReadModel,
  ClassPackAdvancementOption,
  ClassPackReadModelBuildChoice,
  ClassPackReadModelBuildChoiceOption,
  ClassPackReadModelClass,
  ClassPackReadModelFeature,
  ClassPackReadModelPrompt,
  ClassPackReadModelStartingInventoryChoice,
  ClassPackReadModelStartingInventorySummary,
  ClassPackReadModelSubclass,
  StanceCatalog,
  PatronDieLevel,
  CustomContentPackReadModel,
  EquipmentCatalogEntry,
  EquipmentModePackReadModel,
  EquipmentPackReadModel,
  EnhancementProvenanceReadModel,
  ExperiencesPackReadModel,
  HeritagePackReadModel,
  HeritagePackReadModelFeature,
  LevelingPackReadModel,
  LevelingTierDefinition,
  LevelingTierOptionDefinition,
  ClassFeatureProfileSetupPackReadModel,
  CharacterProfileCounterKey,
  EffectsPackReadModel,
  FeatureActionDefinition,
  FeatureActionEnhancement,
  FeatureActionOption,
  PersistedEnhancementContribution,
  StartingItemsPackReadModel,
  StartingItemsPackReadModelChoice,
  StartingItemsPackReadModelOption,
  StartingItemsPackReadModelSuggestedGearOption,
  StartingItemGrant,
} from './types.ts';
import { CHARACTER_SINGLETON_SCALAR_DEFINITIONS, CharacterScalarDefinition } from './scalars/scalarDefinitions.generated.ts';
import {
  createEquipmentEnhancementRecordDetailLines,
  formatEquipmentEnhancementSummary,
  formatWeaponAttackTrait,
  formatWeaponDamage,
} from './equipmentEnhancementDisplay.ts';
import {
  formatSignedValue,
  humanizeLabel,
  isRecord,
  joinNamedIds,
  normalizeChoiceCaption,
  readLevelRange,
  readNamedLookup,
  readOptionalString,
  readStringArray,
  readEquipmentGrant,
  readWeaponAttackTrait,
  readWeaponDamage,
  readSubsystemChoice,
  readValueCatalog,
} from './readModelParsing.ts';

const DEFAULT_TRAITS_PACK_READ_MODEL: TraitsPackReadModel = {
  traits: [
    { id: 'agility', name: 'Agility', description: 'Speed, balance, and quick reactions.' },
    { id: 'strength', name: 'Strength', description: 'Physical power and endurance.' },
    { id: 'finesse', name: 'Finesse', description: 'Precision, careful movement, and delicate work.' },
    { id: 'instinct', name: 'Instinct', description: 'Awareness, intuition, and reading your surroundings.' },
    { id: 'presence', name: 'Presence', description: 'Personal influence and social expression.' },
    { id: 'knowledge', name: 'Knowledge', description: 'Learning, memory, and reasoning.' },
  ],
};

type TraitsPackReadModel = import('./types').TraitsPackReadModel;

function readPositiveInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1
    ? Math.trunc(value)
    : null;
}

function readClassBuildChoiceOption(value: unknown): ClassPackReadModelBuildChoiceOption[] {
  if (!isRecord(value)) {
    return [];
  }

  const id = readOptionalString(value.id);
  const label = readOptionalString(value.label);
  const optionValue = readOptionalString(value.value);

  return id && label && optionValue ? [{ id, label, value: optionValue }] : [];
}

function readSingleSelectClassBuildChoice(
  id: string,
  label: string,
  sourceText: string,
  required: boolean,
  optionsValue: unknown,
): ClassPackReadModelBuildChoice[] {
  if (!Array.isArray(optionsValue)) {
    return [];
  }

  const options = optionsValue.flatMap(readClassBuildChoiceOption);
  return options.length > 0
    ? [{ id, label, kind: 'single_select', sourceText, required, options }]
    : [];
}

function readFiniteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function readPositiveFiniteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

function readNumberClassBuildChoice(
  id: string,
  label: string,
  sourceText: string,
  required: boolean,
  entry: Record<string, unknown>,
): ClassPackReadModelBuildChoice[] {
  const min = readFiniteNumber(entry.min, 0);
  return [{
    id,
    label,
    kind: 'number',
    sourceText,
    required,
    min,
    max: readFiniteNumber(entry.max, min),
    step: readPositiveFiniteNumber(entry.step, 1),
  }];
}

function readClassBuildChoice(value: unknown): ClassPackReadModelBuildChoice[] {
  if (!isRecord(value)) {
    return [];
  }

  const id = readOptionalString(value.id);
  const label = readOptionalString(value.label);
  if (!id || !label) {
    return [];
  }

  const sourceText = readOptionalString(value.sourceText) ?? '';
  const required = value.required === true;

  if (value.kind === 'single_select') {
    return readSingleSelectClassBuildChoice(id, label, sourceText, required, value.options);
  }

  return value.kind === 'number' ? readNumberClassBuildChoice(id, label, sourceText, required, value) : [];
}

function readClassBuildChoices(value: unknown): ClassPackReadModelBuildChoice[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap(readClassBuildChoice);
}

const RUNTIME_ACTION_RECHARGES = new Set(['short_rest','long_rest','next_rest']);

interface RuntimeActionUsage {
  valid: boolean;
  usageLimit?: { count: number };
  recharge?: FeatureActionDefinition['recharge'];
}

function readRuntimeActionUsage(value: Record<string, unknown>): RuntimeActionUsage {
  const count = isRecord(value.usageLimit) ? readPositiveInteger(value.usageLimit.count) : null;
  const recharge = isRecord(value.recharge) ? readOptionalString(value.recharge.kind) : null;
  if (Boolean(count) !== Boolean(recharge)) return { valid: false };
  if (!count && !recharge) return { valid: true };
  if (!recharge || !RUNTIME_ACTION_RECHARGES.has(recharge)) return { valid: false };
  return {
    valid: true,
    usageLimit: { count: count as number },
    recharge: { kind: recharge as NonNullable<FeatureActionDefinition['recharge']>['kind'] },
  };
}

function readRuntimeAction(value:unknown):FeatureActionDefinition[] {
 if(!isRecord(value))return [];const usage=readRuntimeActionUsage(value);if(!usage.valid)return [];
 const projected=projectPackFeatureActionRecord(value);if(!isRecord(projected))return [];delete projected.usageLimit;delete projected.recharge;
 if(usage.usageLimit&&usage.recharge){projected.usageLimit=usage.usageLimit;projected.recharge=usage.recharge;}
 try {const action=readPackFeatureActionRecord(projected);return [{...action,options:action.options.map(option=>({...option,enhancements:option.enhancements.map(e=>({...e,effects:e.effects.map(effect=>({...effect}))})),outcomes:option.outcomes?.map(o=>({...o}))??[]}))}];}catch{return [];}
}

export function readFeatureActions(value: unknown): FeatureActionDefinition[] {
  return Array.isArray(value) ? value.flatMap(readRuntimeAction) : [];
}


function readClassFeatureMap(value: unknown): Map<string, ClassPackReadModelFeature> {
  const lookup = new Map<string, ClassPackReadModelFeature>();

  if (!Array.isArray(value)) {
    return lookup;
  }

  for (const entry of value) {
    if (!isRecord(entry)) {
      continue;
    }

    const id = readOptionalString(entry.id);
    const name = readOptionalString(entry.name);
    const text = readOptionalString(entry.text);

    if (id && name && text) {
      lookup.set(id, {
        id,
        name,
        text,
        kind: 'feature',
        buildChoices: readClassBuildChoices(entry.buildChoices),
        runtimeActions: readFeatureActions(entry.runtimeActions),
        ...readPatronDieLevels(entry.patronDieByLevel),
        ...(entry.playResource === 'favor' || entry.playResource === 'prayer-dice'
          ? { playResource: entry.playResource } : {}),
        ...(Array.isArray(entry.equipmentGrants) ? { equipmentGrants: entry.equipmentGrants.flatMap(readEquipmentGrant) } : {}),
      });
    }
  }

  return lookup;
}

function readPatronDieLevels(value: unknown): { patronDieByLevel?: PatronDieLevel[] } {
  if (!Array.isArray(value) || !value.length) return {};
  let priorLevel = 0;
  const rows: PatronDieLevel[] = [];
  for (const row of value) {
    if (!isPatronDieLevel(row) || row.level <= priorLevel) return {};
    rows.push(row);
    priorLevel = row.level;
  }
  return rows[0]?.level === 1 ? { patronDieByLevel: rows } : {};
}

function isPatronDieLevel(value: unknown): value is PatronDieLevel {
  return isRecord(value) && typeof value.level === 'number' && Number.isInteger(value.level)
    && value.level > 0 && value.level <= 10 && typeof value.dieSize === 'number'
    && [4, 6, 8, 10, 12, 20].includes(value.dieSize);
}

function readCardFeatureMap(value: unknown): Map<string, ClassPackReadModelFeature> {
  const lookup = new Map<string, ClassPackReadModelFeature>();

  if (!Array.isArray(value)) {
    return lookup;
  }

  for (const entry of value) {
    if (!isRecord(entry)) {
      continue;
    }

    const id = readOptionalString(entry.id);
    const name = readOptionalString(entry.name);
    const text = readOptionalString(entry.text);

    if (id && name && text) {
      lookup.set(id, {
        id,
        name,
        text,
        kind: 'upgrade',
        ...(entry.cardType === 'subclass' && entry.playResource === 'slayer-dice' ? { playResource: 'slayer-dice' as const } : {}),
        buildChoices: readClassBuildChoices(entry.buildChoices),
        runtimeActions: readFeatureActions(entry.runtimeActions),
        ...(Array.isArray(entry.equipmentGrants) ? { equipmentGrants: entry.equipmentGrants.flatMap(readEquipmentGrant) } : {}),
      });
    }
  }

  return lookup;
}

function readStartingItemQuantity(record: Record<string, unknown>): number {
  return typeof record.quantity === 'number' && Number.isFinite(record.quantity)
    ? Math.max(1, Math.trunc(record.quantity))
    : 1;
}

function formatClassStartingInventoryItem(entry: unknown, itemNames: Map<string, string>): string | null {
  if (!isRecord(entry)) {
    return null;
  }

  if (entry.kind === 'gold') {
    const handfuls = readPositiveInteger(entry.handfuls);
    return handfuls === 1 ? 'A Handful of Gold' : handfuls ? `${handfuls} Handfuls of Gold` : null;
  }

  const itemId = readOptionalString(entry.itemId);
  if (!itemId) {
    return null;
  }

  const quantity = readStartingItemQuantity(entry);
  const itemName = itemNames.get(itemId) ?? humanizeLabel(itemId);
  return quantity > 1 ? `${itemName} x${quantity}` : itemName;
}

function readClassStartingInventoryItemLabel(entry: unknown, itemNames: Map<string, string>): string[] {
  const item = formatClassStartingInventoryItem(entry, itemNames);
  return item ? [item] : [];
}

function readClassStartingInventoryTake(value: unknown, itemNames: Map<string, string>): string[] {
  return Array.isArray(value)
    ? value.flatMap((entry) => readClassStartingInventoryItemLabel(entry, itemNames))
    : [];
}

function readClassStartingInventoryChoose(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}

function readClassStartingInventoryChoice(
  entry: unknown,
  index: number,
  itemNames: Map<string, string>,
): ClassPackReadModelStartingInventoryChoice[] {
  if (!isRecord(entry)) {
    return [];
  }

  const options = readClassStartingInventoryTake(entry.options, itemNames);
  return options.length > 0
    ? [{
      id: readOptionalString(entry.id) ?? `choice-${index + 1}`,
      label: readOptionalString(entry.label) ?? `Choice ${index + 1}`,
      choose: readClassStartingInventoryChoose(entry.choose),
      options,
    }]
    : [];
}

function readClassStartingInventoryChoices(value: unknown, itemNames: Map<string, string>): ClassPackReadModelStartingInventoryChoice[] {
  return Array.isArray(value)
    ? value.flatMap((entry, index) => readClassStartingInventoryChoice(entry, index, itemNames))
    : [];
}

function readClassStartingInventorySummary(value: unknown, itemNames: Map<string, string>): ClassPackReadModelStartingInventorySummary {
  if (!isRecord(value)) {
    return { take: [], choices: [] };
  }

  const take = readClassStartingInventoryTake(value.take, itemNames);
  const choices = readClassStartingInventoryChoices(value.choices, itemNames);
  return { take, choices, ...readManualInventoryGuidance(value.guidance) };
}

function readManualInventoryGuidance(value: unknown): Pick<ClassPackReadModelStartingInventorySummary, 'guidance'> {
  if (!Array.isArray(value)) return {};
  return { guidance: value.filter((text): text is string => typeof text === 'string' && text.trim().length > 0) };
}

function readClassPrompt(value: unknown): ClassPackReadModelPrompt[] {
  if (!isRecord(value)) {
    return [];
  }

  const id = readOptionalString(value.id);
  const text = readOptionalString(value.text);
  return id && text ? [{ id, text }] : [];
}

function readClassPrompts(value: unknown): ClassPackReadModelPrompt[] {
  return Array.isArray(value)
    ? value.flatMap(readClassPrompt)
    : [];
}

interface ClassPackReadContext {
  domainNames: Map<string, string>;
  weaponNames: Map<string, string>;
  armorNames: Map<string, string>;
  itemNames: Map<string, string>;
  classFeatures: Map<string, ClassPackReadModelFeature>;
  cards: Map<string, ClassPackReadModelFeature>;
  subclassesByClassId: Map<string, ClassPackReadModelSubclass[]>;
}

function createClassPackReadContext(activePackData: Record<string, unknown>): ClassPackReadContext {
  const cards = readCardFeatureMap(activePackData.cards);
  return {
    domainNames: readNamedLookup(activePackData.domains),
    weaponNames: readNamedLookup(activePackData.weapons),
    armorNames: readNamedLookup(activePackData.armors),
    itemNames: readNamedLookup(activePackData.items),
    classFeatures: readClassFeatureMap(activePackData.classFeatures),
    cards,
    subclassesByClassId: readClassSubclassesByClassId(activePackData.subclasses, cards, readStanceCatalogs(activePackData.externalRulesSections)),
  };
}

function readStanceCatalogs(value: unknown): Map<string, StanceCatalog> {
  const catalogs = new Map<string, StanceCatalog>();
  if (!Array.isArray(value)) return catalogs;

  for (const section of value) {
    const source = readStanceCatalogSource(section);
    if (source) catalogs.set(source.subclassId, source.catalog);
  }
  return catalogs;
}

function readStanceCatalogSource(value: unknown): { subclassId: string; catalog: StanceCatalog } | undefined {
  if (!isRecord(value) || value.kind !== 'rulesReference' || !Array.isArray(value.stances)) return;
  const link = value.sourceLink;
  if (!isRecord(link) || link.sourceKind !== 'subclassFoundation') return;
  const subclassId = readOptionalString(link.sourceId);
  const moduleId = readOptionalString(value.id);
  const stances = value.stances.filter(isStanceRecord);
  if (!subclassId || !moduleId || stances.length !== value.stances.length || !stances.some(stance => stance.tier === 1)) return;
  return { subclassId, catalog: createStanceCatalog(moduleId, stances, value.flowStateCardId) };
}

function createStanceCatalog(moduleId: string, stances: StanceCatalog['stances'], flowStateCard: unknown): StanceCatalog {
  const flowStateCardId = readOptionalString(flowStateCard);
  return { moduleId, stances, ...(flowStateCardId ? { flowStateCardId } : {}) };
}

function isStanceRecord(value: unknown): value is StanceCatalog['stances'][number] {
  if (!isRecord(value) || typeof value.tier !== 'number' || ![1, 2, 3, 4].includes(value.tier)) return false;
  return [value.id, value.name, value.text].every(field => readOptionalString(field) !== undefined);
}

function readFoundationStanceChoices(catalog: StanceCatalog): ClassPackReadModelBuildChoice[] {
  const options = catalog.stances.filter(stance => stance.tier === 1)
    .map(stance => ({ id: stance.id, label: stance.name, value: stance.id }));
  return FOUNDATION_STANCE_CHOICE_IDS.map((id, index) => ({
    id,
    label: `Tier 1 stance ${index + 1}`,
    kind: 'single_select',
    sourceText: 'Learn two different Tier 1 Martial Stances.',
    required: true,
    options,
  }));
}

function readClassSubclassesByClassId(
  value: unknown,
  cards: Map<string, ClassPackReadModelFeature>,
  stanceCatalogs: Map<string, StanceCatalog>,
): Map<string, ClassPackReadModelSubclass[]> {
  const lookup = new Map<string, ClassPackReadModelSubclass[]>();

  if (!Array.isArray(value)) {
    return lookup;
  }

  for (const entry of value) {
    const subclass = readClassSubclass(entry, cards, stanceCatalogs);

    if (!subclass) {
      continue;
    }

    lookup.set(subclass.classId, [...(lookup.get(subclass.classId) ?? []), subclass]);
  }

  return lookup;
}

function readClassSubclass(
  value: unknown,
  cards: Map<string, ClassPackReadModelFeature>,
  stanceCatalogs: Map<string, StanceCatalog>,
): ClassPackReadModelSubclass | null {
  if (!isRecord(value)) {
    return null;
  }

  const id = readOptionalString(value.id);
  const classId = readOptionalString(value.classId);
  const name = readOptionalString(value.name);
  const spellcastTraitId = readCharacterTraitId(value.spellcastTraitId);

  if (!id || !classId || !name) {
    return null;
  }

  const features = readSubclassFeatures(value, cards);
  const stanceCatalog = attachStanceChoices(value, features, stanceCatalogs.get(id));
  return {
    id,
    classId,
    name,
    description: readOptionalString(value.description) ?? 'No subclass overview is available in the active pack.',
    foundationFeatureText: readOptionalString(value.foundationFeatureText) ?? '',
    ...(spellcastTraitId ? { spellcastTraitId } : {}),
    features,
    ...(stanceCatalog ? { stanceCatalog } : {}),
  };
}

function attachStanceChoices(
  record: Record<string, unknown>,
  features: ClassPackReadModelFeature[],
  catalog: StanceCatalog | undefined,
): StanceCatalog | undefined {
  const foundationId = readOptionalString(record.foundationCardId);
  const foundation = features.find(feature => feature.id === foundationId);
  if (!foundation || !catalog) return;
  foundation.buildChoices = [...foundation.buildChoices, ...readFoundationStanceChoices(catalog)];
  return catalog;
}

function readCharacterTraitId(value: unknown): CharacterTraitId | undefined {
  return value === 'agility'
    || value === 'strength'
    || value === 'finesse'
    || value === 'instinct'
    || value === 'presence'
    || value === 'knowledge'
    ? value
    : undefined;
}

function readSubclassFeatures(
  record: Record<string, unknown>,
  cards: Map<string, ClassPackReadModelFeature>,
): ClassPackReadModelFeature[] {
  return [
    ...readSubclassFoundationFeature(record, cards),
    ...readStringArray(record.upgradeCardIds).map((cardId) => (
      cards.get(cardId) ?? {
        id: cardId,
        name: 'Upgrade',
        text: cardId,
        kind: 'upgrade' as const,
        buildChoices: [],
        runtimeActions: [],
      }
    )),
  ].map((feature, index) => ({ ...feature, kind: index === 0 ? 'foundation' : 'upgrade' }));
}

function readSubclassFoundationFeature(
  record: Record<string, unknown>,
  cards: Map<string, ClassPackReadModelFeature>,
): ClassPackReadModelFeature[] {
  const foundationCardId = readOptionalString(record.foundationCardId);

  return foundationCardId
    ? [cards.get(foundationCardId) ?? {
      id: foundationCardId,
      name: 'Foundation',
      text: foundationCardId,
      kind: 'foundation',
      buildChoices: [],
      runtimeActions: [],
    }]
    : [];
}

function readClassFeaturesForRecord(
  record: Record<string, unknown>,
  classFeatures: Map<string, ClassPackReadModelFeature>,
): ClassPackReadModelFeature[] {
  const features = readStringArray(record.classFeatureIds).flatMap((featureId): ClassPackReadModelFeature[] => {
    const feature = classFeatures.get(featureId);
    return feature ? [feature] : [];
  });
  const hopeFeature = isRecord(record.hopeFeature) ? record.hopeFeature : null;
  const hopeName = readOptionalString(hopeFeature?.name);
  const hopeText = readOptionalString(hopeFeature?.text);
  const id = readOptionalString(record.id);

  return id && hopeName && hopeText
    ? [...features, {
      id: `${id}:hope`,
      name: hopeName,
      text: hopeText,
      kind: 'hope',
      buildChoices: [],
      runtimeActions: readFeatureActions(hopeFeature?.runtimeActions),
    }]
    : features;
}

function readFallbackSubclasses(
  classId: string,
  subclassIds: string[],
  existingSubclasses: ClassPackReadModelSubclass[],
): ClassPackReadModelSubclass[] {
  return subclassIds
    .filter((subclassId) => !existingSubclasses.some((subclass) => subclass.id === subclassId))
    .map((subclassId): ClassPackReadModelSubclass => ({
      id: subclassId,
      classId,
      name: subclassId,
      description: 'This subclass reference exists in the class record but is missing from the active pack.',
      foundationFeatureText: '',
      features: [],
    }));
}

function readSuggestedTraitLines(record: Record<string, unknown>): string[] {
  return isRecord(record.suggestedTraits)
    ? Object.entries(record.suggestedTraits).flatMap(([traitId, value]) => (
      typeof value === 'number'
        ? [`${traitId.replace(/^\w/, (character) => character.toUpperCase())} ${formatSignedValue(value)}`]
        : []
    ))
    : [];
}

function readSuggestedLoadoutLines(record: Record<string, unknown>, context: ClassPackReadContext): string[] {
  return isRecord(record.suggestedLoadout)
    ? [
      readOptionalString(record.suggestedLoadout.primaryWeaponId),
      readOptionalString(record.suggestedLoadout.secondaryWeaponId),
      readOptionalString(record.suggestedLoadout.armorId),
    ].flatMap((itemId) => itemId ? [context.weaponNames.get(itemId) ?? context.armorNames.get(itemId) ?? itemId] : [])
    : [];
}

function readClassIdentity(value: unknown): { id: string; name: string; record: Record<string, unknown> } | null {
  if (!isRecord(value)) {
    return null;
  }

  const id = readOptionalString(value.id);
  const name = readOptionalString(value.name);

  return id && name ? { id, name, record: value } : null;
}

function readClassStartingStats(record: Record<string, unknown>): string[] {
  return [
    `Evasion ${String(record.startingEvasion ?? '—')}`,
    `HP ${String(record.startingHpSlots ?? '—')}`,
    `Stress ${String(record.startingStressSlots ?? '—')}`,
    `Hope ${String(record.startingHope ?? '—')}`,
  ];
}

function readClassAdvancementOption(value: unknown): ClassPackAdvancementOption[] {
  if (!isRecord(value)) return [];
  const id = readOptionalString(value.id);
  const name = readOptionalString(value.name);
  const text = readOptionalString(value.text);
  const choice = readSubsystemChoice(value.choice);
  if (!id || !name || !text || !choice) return [];
  if (value.maxSelections !== 1 || ![2, 3, 4].includes(Number(value.tier))) return [];
  return [{ id, name, text, choice, tier: value.tier as 2 | 3 | 4, maxSelections: 1 }];
}

function readClassBaseValues(value: unknown): ClassPackReadModelClass['baseValues'] {
  if (!isRecord(value)) return undefined;
  return Object.fromEntries(CHARACTER_SINGLETON_SCALAR_DEFINITIONS
    .filter((definition) => definition.category === 'class')
    .flatMap((definition) => {
      const amount = value[definition.key];
      return typeof amount === 'number' && Number.isFinite(amount) ? [[definition.key, amount]] : [];
    }));
}

function readClassPackRecord(
  value: unknown,
  context: ClassPackReadContext,
): ClassPackReadModel['classes'] {
  const identity = readClassIdentity(value);

  if (!identity) {
    return [];
  }

  const { id, name, record } = identity;
  const description = readOptionalString(record.description) ?? 'No short description is available in the active pack.';
  const subclassIds = readStringArray(record.subclassIds);
  const subclasses = (context.subclassesByClassId.get(id) ?? []).filter((subclass) => subclassIds.includes(subclass.id));

  return [{
    id,
    name,
    description,
    overviewText: readOptionalString(record.overviewText) ?? description,
    ...(isRecord(record.baseValues) ? { baseValues: readClassBaseValues(record.baseValues) } : {}),
    ...(Array.isArray(record.valueCatalogs) ? { valueCatalogs: record.valueCatalogs.flatMap((value) => {
      const catalog = readValueCatalog(value); return catalog ? [catalog] : [];
    }) } : {}),
    ...(Array.isArray(record.advancementOptions) ? { advancementOptions: record.advancementOptions.flatMap(readClassAdvancementOption) } : {}),
    domains: joinNamedIds(readStringArray(record.domainIds), context.domainNames),
    startingStats: readClassStartingStats(record),
    startingEvasion: readPositiveFiniteNumber(record.startingEvasion, 0),
    startingHitPoints: readPositiveFiniteNumber(record.startingHpSlots, 0),
    startingStress: readPositiveFiniteNumber(record.startingStressSlots, 0),
    classItems: readStringArray(record.classItemChoices).map((itemId) => context.itemNames.get(itemId) ?? itemId),
    startingInventory: readClassStartingInventorySummary(record.startingInventory, context.itemNames),
    suggestedTraits: readSuggestedTraitLines(record),
    suggestedLoadout: readSuggestedLoadoutLines(record, context),
    backgroundQuestionPrompts: readClassPrompts(record.backgroundQuestionPrompts),
    connectionQuestionPrompts: readClassPrompts(record.connectionQuestionPrompts),
    features: readClassFeaturesForRecord(record, context.classFeatures),
    subclasses: [...subclasses, ...readFallbackSubclasses(id, subclassIds, subclasses)],
  }];
}

export function readClassPackReadModel(activePackData: Record<string, unknown> | null): ClassPackReadModel {
  if (!isRecord(activePackData) || !Array.isArray(activePackData.classes)) {
    return { classes: [] };
  }

  const context = createClassPackReadContext(activePackData);
  return {
    classes: activePackData.classes.flatMap((entry) => readClassPackRecord(entry, context)),
  };
}

export function getSelectedClassName(
  catalog: ClassPackReadModel,
  classId: string | undefined,
): string | null {
  return findClassPackReadModelClass(catalog, classId)?.name ?? null;
}

export function getSelectedClassBackgroundPrompts(
  catalog: ClassPackReadModel,
  classId: string | undefined,
): ClassPackReadModelPrompt[] {
  return findClassPackReadModelClass(catalog, classId)?.backgroundQuestionPrompts ?? [];
}

export function getSelectedBackgroundPrompts(
  classes: ClassPackReadModel, classId: string | undefined,
  heritage: HeritagePackReadModel, transformationId: string | null | undefined,
): ClassPackReadModelPrompt[] {
  const transformation = heritage.transformations.find((entry) => entry.id === transformationId);
  return [...getSelectedClassBackgroundPrompts(classes, classId), ...(transformation?.questions.map((prompt) => ({
    ...prompt, sourceLabel: `Transformation: ${transformation.name}`,
  })) ?? [])];
}

export function getSelectedClassConnectionPrompts(
  catalog: ClassPackReadModel,
  classId: string | undefined,
): ClassPackReadModelPrompt[] {
  return findClassPackReadModelClass(catalog, classId)?.connectionQuestionPrompts ?? [];
}

function findClassPackReadModelClass(
  catalog: ClassPackReadModel,
  classId: string | undefined,
): ClassPackReadModelClass | null {
  if (!classId) {
    return null;
  }

  return catalog.classes.find((entry) => entry.id === classId) ?? null;
}

function readHeritageFeature(value: unknown): HeritagePackReadModelFeature | null {
  if (!isRecord(value)) {
    return null;
  }

  const id = readOptionalString(value.id);
  const name = readOptionalString(value.name);
  const text = readOptionalString(value.text);
  return id && name && text ? { id, name, text } : null;
}

function readHeritageFeatureList(value: unknown): HeritagePackReadModelFeature[] {
  return Array.isArray(value)
    ? value.flatMap((feature) => {
      const parsed = readHeritageFeature(feature);
      return parsed ? [parsed] : [];
    })
    : [];
}

function readHeritageAncestry(entry: unknown): HeritagePackReadModel['ancestries'] {
  if (!isRecord(entry)) {
    return [];
  }

  const id = readOptionalString(entry.id);
  const name = readOptionalString(entry.name);
  return id && name
    ? [{
      id,
      name,
      description: readOptionalString(entry.description) ?? 'No ancestry overview is available in the active pack.',
      features: readHeritageFeatureList(entry.features),
    }]
    : [];
}

function readHeritageCommunity(entry: unknown): HeritagePackReadModel['communities'] {
  if (!isRecord(entry)) {
    return [];
  }

  const id = readOptionalString(entry.id);
  const name = readOptionalString(entry.name);
  return id && name
    ? [{
      id,
      name,
      description: readOptionalString(entry.description) ?? 'No community overview is available in the active pack.',
      feature: readHeritageFeature(entry.feature),
    }]
    : [];
}

function readHeritageAncestries(value: unknown): HeritagePackReadModel['ancestries'] {
  return Array.isArray(value)
    ? value.flatMap(readHeritageAncestry)
    : [];
}

function readHeritageCommunities(value: unknown): HeritagePackReadModel['communities'] {
  return Array.isArray(value)
    ? value.flatMap(readHeritageCommunity)
    : [];
}

function readHeritageTransformations(value: unknown): HeritagePackReadModel['transformations'] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry): HeritagePackReadModel['transformations'] => {
    if (!isRecord(entry)) return [];
    const id = readOptionalString(entry.id);
    const name = readOptionalString(entry.name);
    if (!id || !name) return [];
    return [{ id, name, text: readOptionalString(entry.text) ?? '',
      features: readHeritageFeatureList(entry.features), questions: readTransformationQuestions(entry.questions) }];
  });
}

function readTransformationQuestions(value: unknown): ClassPackReadModelPrompt[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!isRecord(entry)) return [];
    const id = readOptionalString(entry.id);
    const text = readOptionalString(entry.prompt);
    return id && text ? [{ id, text }] : [];
  });
}

export function readHeritagePackReadModel(activePackData: Record<string, unknown> | null): HeritagePackReadModel {
  if (!isRecord(activePackData)) {
    return { ancestries: [], communities: [], transformations: [] };
  }

  const ancestries = readHeritageAncestries(activePackData.ancestries);
  const communities = readHeritageCommunities(activePackData.communities);

  return { ancestries, communities, transformations: readHeritageTransformations(activePackData.transformations) };
}

export function readTraitsPackReadModel(activePackData: Record<string, unknown> | null): TraitsPackReadModel {
  if (!isRecord(activePackData) || !Array.isArray(activePackData.traits)) {
    return DEFAULT_TRAITS_PACK_READ_MODEL;
  }

  const traits = activePackData.traits.flatMap((entry): TraitsPackReadModel['traits'] => {
    if (!isRecord(entry)) {
      return [];
    }

    const id = readOptionalString(entry.id);
    const name = readOptionalString(entry.name);
    return id && name
      ? [{ id: id as CharacterTraitId, name, description: readOptionalString(entry.description) ?? 'No trait guidance is available in the active pack.' }]
      : [];
  });

  return traits.length > 0 ? { traits } : DEFAULT_TRAITS_PACK_READ_MODEL;
}

export function readLevelingPackReadModel(activePackData: Record<string, unknown> | null): LevelingPackReadModel {
  if (!isRecord(activePackData) || !isRecord(activePackData.advancement) || !Array.isArray(activePackData.advancement.tiers)) {
    return { tiers: [] };
  }

  const tiers = activePackData.advancement.tiers.flatMap(readLevelingTierDefinition);

  return { tiers };
}

function readLevelingTierOption(option: unknown, tier: number): LevelingTierOptionDefinition[] {
  if (!isRecord(option) || typeof option.id !== 'string' || typeof option.kind !== 'string' || typeof option.text !== 'string') {
    return [];
  }

  if (option.kind === 'level-update-and-domain-card' || (option.kind === 'multiclass' && tier !== 3)) {
    return [];
  }

  return [{
    id: option.id,
    kind: option.kind,
    text: option.text,
    maxCardLevel: typeof option.maxCardLevel === 'number' ? option.maxCardLevel : undefined,
  }];
}

function readLevelingTierOptions(choice: Record<string, unknown>, tier: number): LevelingTierOptionDefinition[] {
  return Array.isArray(choice.options)
    ? choice.options.flatMap((option) => readLevelingTierOption(option, tier))
    : [];
}

function readLevelingTierDefinition(tier: unknown): LevelingTierDefinition[] {
  if (!isRecord(tier) || typeof tier.tier !== 'number') {
    return [];
  }

  const levelRange = readLevelRange(tier.levelRange);
  const choice = isRecord(tier.choice) ? tier.choice : null;

  return levelRange && choice && typeof choice.caption === 'string' && typeof choice.chooseCount === 'number'
    ? [{
      tier: tier.tier,
      levelRange,
      choiceCaption: normalizeChoiceCaption(choice.caption),
      chooseCount: choice.chooseCount,
      allowPreviousTierOptions: choice.allowPreviousTierOptions === true,
      options: readLevelingTierOptions(choice, tier.tier),
    }]
    : [];
}

export function readEquipmentPackReadModel(
  activePackData: Record<string, unknown> | null,
  catalog: {
    primaryWeapons: EquipmentCatalogEntry[];
    secondaryWeapons: EquipmentCatalogEntry[];
    armors: EquipmentCatalogEntry[];
    items: EquipmentCatalogEntry[];
    suggested: EquipmentCatalogEntry[];
  },
): EquipmentPackReadModel {
  void activePackData;
  return {
    primaryWeapons: catalog.primaryWeapons,
    secondaryWeapons: catalog.secondaryWeapons,
    armors: catalog.armors,
    items: catalog.items,
    suggested: catalog.suggested,
  };
}

type EquipmentViewReadModelEntry = EquipmentCatalogEntry & {
  section: 'selected' | 'suggested' | 'primary' | 'secondary' | 'armor' | 'items';
};

export interface EquipmentViewCatalogReadModel {
  primaryWeapons: EquipmentViewReadModelEntry[];
  secondaryWeapons: EquipmentViewReadModelEntry[];
  armors: EquipmentViewReadModelEntry[];
  items: EquipmentViewReadModelEntry[];
  suggested: EquipmentViewReadModelEntry[];
  byId: Map<string, EquipmentViewReadModelEntry>;
}

const EQUIPMENT_SIMPLE_DETAIL_FIELDS = [
  ['slot', 'Slot'],
  ['itemType', 'Type'],
  ['range', 'Range'],
  ['burden', 'Burden'],
] as const;

function readSimpleEquipmentDetails(record: Record<string, unknown>): string[] {
  return EQUIPMENT_SIMPLE_DETAIL_FIELDS.flatMap(([key, label]) => (
    typeof record[key] === 'string' ? [`${label}: ${humanizeLabel(record[key])}`] : []
  ));
}

function readEquipmentDamageDetail(record: Record<string, unknown>): string[] {
  if (!isRecord(record.damage)) {
    return [];
  }

  const damage = readWeaponDamage(record.damage);
  return damage ? [`Damage: ${formatWeaponDamage(damage)} ${humanizeLabel(damage.type)}`] : [];

}

function readEquipmentThresholdDetail(record: Record<string, unknown>): string[] {
  if (!isRecord(record.baseThresholds)) {
    return [];
  }

  const thresholds = [
    typeof record.baseThresholds.minor === 'number' ? `Minor ${record.baseThresholds.minor}` : null,
    typeof record.baseThresholds.major === 'number' ? `Major ${record.baseThresholds.major}` : null,
    typeof record.baseThresholds.severe === 'number' ? `Severe ${record.baseThresholds.severe}` : null,
  ].filter((entry): entry is string => Boolean(entry));

  return thresholds.length > 0 ? [`Thresholds: ${thresholds.join(' / ')}`] : [];
}

function readEquipmentNumericDetails(record: Record<string, unknown>): string[] {
  return [
    typeof record.tier === 'number' ? `Tier ${record.tier}` : null,
    typeof record.armorScore === 'number' ? `Armor score: ${record.armorScore}` : null,
    typeof record.armorSlots === 'number' ? `Armor slots: ${record.armorSlots}` : null,
  ].filter((entry): entry is string => Boolean(entry));
}

function readEquipmentFeatureLine(value: unknown): string[] {
  if (!isRecord(value)) {
    return [];
  }

  const name = readOptionalString(value.name);
  const text = readOptionalString(value.text);

  if (name && text) {
    return [`${name}: ${text}`];
  }

  return name || text ? [name ?? text ?? ''] : [];
}

function readEquipmentFeatureLines(record: Record<string, unknown>): string[] {
  return Array.isArray(record.features) ? record.features.flatMap(readEquipmentFeatureLine) : [];
}

function readEquipmentEnhancementLines(record: Record<string, unknown>): string[] {
  return Array.isArray(record.enhancements)
    ? record.enhancements.flatMap((enhancement): string[] => {
      const line = isRecord(enhancement) ? formatEquipmentEnhancementSummary(enhancement) : null;
      return line ? [line] : [];
    })
    : [];
}

function readEquipmentTextLines(record: Record<string, unknown>, featureLines: string[]): string[] {
  const text = readOptionalString(record.text);
  return text && !featureLines.includes(text) ? [text] : [];
}

function readEquipmentEnhancementDetailLines(record: Record<string, unknown>): string[] {
  return createEquipmentEnhancementRecordDetailLines(record);
}

function summarizeEquipmentFeatures(
  record: Record<string, unknown>,
): Pick<EquipmentCatalogEntry, 'summary' | 'detailLines' | 'featureLines' | 'enhancementLines' | 'enhancementDetailLines'> {
  const detailLines = [
    ...readSimpleEquipmentDetails(record),
    ...(readWeaponAttackTrait(record.attackTrait) ? [`Trait: ${formatWeaponAttackTrait(readWeaponAttackTrait(record.attackTrait)!)}`] : []),
    ...readEquipmentNumericDetails(record),
    ...readEquipmentDamageDetail(record),
    ...readEquipmentThresholdDetail(record),
  ];
  const enhancementLines = readEquipmentEnhancementLines(record);
  const enhancementDetailLines = readEquipmentEnhancementDetailLines(record);
  const featureLines = [
    ...readEquipmentFeatureLines(record),
    ...enhancementLines,
  ];
  const textLines = readEquipmentTextLines(record, featureLines);
  const allFeatureLines = [...featureLines, ...textLines];
  const text = textLines[0] ?? readOptionalString(record.text);

  return {
    summary: allFeatureLines[0] ?? text ?? detailLines.slice(0, 2).join(' • ') ?? 'No equipment details are available yet.',
    detailLines,
    featureLines: allFeatureLines,
    enhancementLines,
    enhancementDetailLines,
  };
}

function getEquipmentItemTypeLabel(record: Record<string, unknown>, classNameById: Map<string, string>): string | null {
  const itemType = readOptionalString(record.itemType);

  if (itemType !== 'class-item') {
    return itemType ? humanizeLabel(itemType) : null;
  }

  const classNames = readStringArray(record.classIds).map((classId) => classNameById.get(classId) ?? humanizeLabel(classId));
  return classNames.length > 0 ? `${classNames.join(' / ')} Class Item` : humanizeLabel(itemType);
}

function readEquipmentDamageMeta(record: Record<string, unknown>): Record<string, string> {
  const damage = readWeaponDamage(record.damage);
  if (!damage) return {};
  const expression = formatWeaponDamage(damage);
  return { damage: `${expression} ${humanizeLabel(damage.type)}`, damageAmount: expression, damageType: humanizeLabel(damage.type) };

}

function readEquipmentThresholdMeta(record: Record<string, unknown>): Record<string, string> {
  if (!isRecord(record.baseThresholds)) {
    return {};
  }

  const thresholds = [
    typeof record.baseThresholds.minor === 'number' ? `Minor ${record.baseThresholds.minor}` : null,
    typeof record.baseThresholds.major === 'number' ? `Major ${record.baseThresholds.major}` : null,
    typeof record.baseThresholds.severe === 'number' ? `Severe ${record.baseThresholds.severe}` : null,
  ].filter((entry): entry is string => Boolean(entry));

  return thresholds.length > 0 ? { thresholds: thresholds.join(' / ') } : {};
}

function readEquipmentSimpleMeta(
  record: Record<string, unknown>,
  itemTypeLabel: string | null,
): Record<string, string> {
  const tableMeta: Record<string, string> = {};
  const slot = readOptionalString(record.slot);
  const attackTrait = readWeaponAttackTrait(record.attackTrait);
  const range = readOptionalString(record.range);
  const burden = readOptionalString(record.burden);

  if (slot) tableMeta.slot = humanizeLabel(slot);
  if (itemTypeLabel) tableMeta.type = itemTypeLabel;
  if (attackTrait) tableMeta.trait = formatWeaponAttackTrait(attackTrait);
  if (range) tableMeta.range = humanizeLabel(range);
  if (burden) tableMeta.hands = humanizeLabel(burden);
  if (typeof record.tier === 'number') tableMeta.tier = `T${record.tier}`;
  if (typeof record.armorScore === 'number') tableMeta.armorScore = String(record.armorScore);
  if (typeof record.armorSlots === 'number') tableMeta.armorSlots = String(record.armorSlots);
  tableMeta.source = 'Pack';

  return tableMeta;
}

function readEquipmentTableMeta(
  record: Record<string, unknown>,
  itemTypeLabel: string | null,
): Record<string, string> {
  return {
    ...readEquipmentSimpleMeta(record, itemTypeLabel),
    ...readEquipmentDamageMeta(record),
    ...readEquipmentThresholdMeta(record),
  };
}

function getEquipmentSubtitle(
  section: EquipmentViewReadModelEntry['section'],
  kind: EquipmentCatalogEntry['kind'],
  slot: string | null,
  itemTypeLabel: string | null,
): string {
  const subtitles: Record<EquipmentViewReadModelEntry['section'], () => string> = {
    selected: () => humanizeLabel(kind),
    suggested: () => humanizeLabel(kind),
    primary: () => slot ? `${humanizeLabel(slot)} weapon` : humanizeLabel(kind),
    secondary: () => slot ? `${humanizeLabel(slot)} weapon` : humanizeLabel(kind),
    armor: () => 'Armor',
    items: () => itemTypeLabel ?? 'Item',
  };

  return subtitles[section]();
}

function createEquipmentViewEntry(
  section: EquipmentViewReadModelEntry['section'],
  kind: EquipmentCatalogEntry['kind'],
  record: Record<string, unknown>,
  classNameById: Map<string, string> = new Map<string, string>(),
): EquipmentViewReadModelEntry | null {
  const id = readOptionalString(record.id);
  const title = readOptionalString(record.name);

  if (!id || !title) {
    return null;
  }

  const slot = readOptionalString(record.slot);
  const itemTypeLabel = getEquipmentItemTypeLabel(record, classNameById);
  const details = summarizeEquipmentFeatures(record);
  return {
    id,
    title,
    kind,
    source: 'pack',
    ...(readWeaponAttackTrait(record.attackTrait) ? { attackTrait: readWeaponAttackTrait(record.attackTrait) } : {}),
    ...(readWeaponDamage(record.damage) ? { damage: readWeaponDamage(record.damage) } : {}),
    slot: slot ?? undefined,
    ...(record.doesNotOccupyWeaponSlot === true ? { doesNotOccupyWeaponSlot: true as const } : {}),
    section,
    subtitle: getEquipmentSubtitle(section, kind, slot, itemTypeLabel),
    summary: details.summary,
    detailLines: details.detailLines,
    featureLines: details.featureLines,
    enhancementLines: details.enhancementLines,
    enhancementDetailLines: details.enhancementDetailLines,
    tableMeta: readEquipmentTableMeta(record, itemTypeLabel),
  };
}

type EquipmentViewCollectionKey = 'primaryWeapons' | 'secondaryWeapons' | 'armors' | 'items';
type EquipmentPackCollectionDescriptor = {
  records: (pack: Record<string, unknown>) => unknown;
  kind: EquipmentCatalogEntry['kind'];
  targetCollection(record: Record<string, unknown>): EquipmentViewCollectionKey;
};

const EQUIPMENT_PACK_COLLECTIONS: EquipmentPackCollectionDescriptor[] = [
  {
    records: (pack) => pack.weapons,
    kind: 'weapon',
    targetCollection: (record) => readOptionalString(record.slot) === 'secondary' ? 'secondaryWeapons' : 'primaryWeapons',
  },
  {
    records: (pack) => pack.armors,
    kind: 'armor',
    targetCollection: () => 'armors',
  },
  {
    records: (pack) => pack.items,
    kind: 'item',
    targetCollection: () => 'items',
  },
];

function createEmptyEquipmentViewCatalog(): EquipmentViewCatalogReadModel {
  return {
    primaryWeapons: [],
    secondaryWeapons: [],
    armors: [],
    items: [],
    suggested: [],
    byId: new Map<string, EquipmentViewReadModelEntry>(),
  };
}

function addEquipmentCatalogEntry(
  catalog: EquipmentViewCatalogReadModel,
  collectionKey: EquipmentViewCollectionKey,
  entry: EquipmentViewReadModelEntry | null,
): void {
  if (!entry) {
    return;
  }

  catalog[collectionKey].push(entry);

  if (!catalog.byId.has(entry.id)) {
    catalog.byId.set(entry.id, entry);
  }
}

function getEquipmentSectionFromCollection(collectionKey: EquipmentViewCollectionKey): EquipmentViewReadModelEntry['section'] {
  const sections: Record<EquipmentViewCollectionKey, EquipmentViewReadModelEntry['section']> = {
    primaryWeapons: 'primary',
    secondaryWeapons: 'secondary',
    armors: 'armor',
    items: 'items',
  };

  return sections[collectionKey];
}

function addEquipmentPackCollection(
  catalog: EquipmentViewCatalogReadModel,
  pack: Record<string, unknown>,
  descriptor: EquipmentPackCollectionDescriptor,
  classNameById: Map<string, string>,
): void {
  const records = descriptor.records(pack);

  if (!Array.isArray(records)) {
    return;
  }

  for (const record of records) {
    if (!isRecord(record)) {
      continue;
    }

    const collectionKey = descriptor.targetCollection(record);
    addEquipmentCatalogEntry(
      catalog,
      collectionKey,
      createEquipmentViewEntry(
        getEquipmentSectionFromCollection(collectionKey),
        descriptor.kind,
        record,
        classNameById,
      ),
    );
  }
}

function normalizeSelectedClassIds(selectedClassIds?: string | string[]): string[] {
  return Array.isArray(selectedClassIds)
    ? selectedClassIds
    : typeof selectedClassIds === 'string'
      ? [selectedClassIds]
      : [];
}

function readSuggestedLoadoutIds(classRecord: unknown): string[] {
  const loadout = isRecord(classRecord) && isRecord(classRecord.suggestedLoadout)
    ? classRecord.suggestedLoadout
    : null;

  return [
    readOptionalString(loadout?.primaryWeaponId),
    readOptionalString(loadout?.secondaryWeaponId),
    readOptionalString(loadout?.armorId),
  ].filter((entry): entry is string => Boolean(entry));
}

function addSuggestedEquipmentEntry(
  catalog: EquipmentViewCatalogReadModel,
  seen: Set<string>,
  entryId: string,
): void {
  const source = catalog.byId.get(entryId);

  if (!source || seen.has(entryId)) {
    return;
  }

  seen.add(entryId);
  catalog.suggested.push({
    ...source,
    section: 'suggested',
    subtitle: source.kind === 'armor' ? 'Suggested armor' : `Suggested ${source.subtitle.toLowerCase()}`,
  });
}

function addSuggestedEquipmentForClasses(
  catalog: EquipmentViewCatalogReadModel,
  pack: Record<string, unknown>,
  selectedClassIds?: string | string[],
): void {
  if (!Array.isArray(pack.classes)) {
    return;
  }

  const seen = new Set<string>();

  for (const classId of normalizeSelectedClassIds(selectedClassIds)) {
    const classRecord = pack.classes.find((entry) => isRecord(entry) && readOptionalString(entry.id) === classId);

    for (const entryId of readSuggestedLoadoutIds(classRecord)) {
      addSuggestedEquipmentEntry(catalog, seen, entryId);
    }
  }
}

export function readEquipmentViewCatalog(
  activePackData: Record<string, unknown> | null,
  selectedClassIds?: string | string[],
): EquipmentViewCatalogReadModel {
  const catalog = createEmptyEquipmentViewCatalog();

  if (!isRecord(activePackData)) {
    return catalog;
  }

  const classNameById = readNamedLookup(activePackData.classes);

  for (const descriptor of EQUIPMENT_PACK_COLLECTIONS) {
    addEquipmentPackCollection(catalog, activePackData, descriptor, classNameById);
  }

  addSuggestedEquipmentForClasses(catalog, activePackData, selectedClassIds);
  return catalog;
}

function createStartingItemLabel(itemId: string, itemById: Map<string, Record<string, unknown>>, quantity: number): string {
  const itemName = readOptionalString(itemById.get(itemId)?.name) ?? humanizeLabel(itemId);
  return quantity > 1 ? `${itemName} x${quantity}` : itemName;
}

function createStartingGoldLabel(handfuls: number): string {
  return handfuls === 1 ? 'A Handful of Gold' : `${handfuls} Handfuls of Gold`;
}

function createStartingGrantSelectionId(grant: StartingItemGrant): string {
  return grant.kind === 'item' ? grant.itemId : `gold:${grant.handfuls}`;
}

function createSuggestedGearSelectionKey(slotLabel: string, equipmentId: string): string {
  return `suggestedGear:${slotLabel}:${equipmentId}`;
}

function createPrimaryClassStartingSetKey(classId: string): string {
  return `primaryClass:${classId}:startingItems`;
}

function readStartingItemOption(
  value: unknown,
  itemById: Map<string, Record<string, unknown>>,
  selected: boolean,
): StartingItemsPackReadModelOption | null {
  if (!isRecord(value)) {
    return null;
  }

  if (value.kind === 'gold') {
    const handfuls = readPositiveInteger(value.handfuls);
    if (!handfuls) {
      return null;
    }
    const grant: StartingItemGrant = { kind: 'gold', handfuls };
    return {
      grant,
      selectionId: createStartingGrantSelectionId(grant),
      label: createStartingGoldLabel(handfuls),
      selected,
    };
  }

  const itemId = readOptionalString(value.itemId);
  if (!itemId) {
    return null;
  }
  const quantity = readStartingItemQuantity(value);
  const grant: StartingItemGrant = { kind: 'item', itemId, quantity };
  return {
    grant,
    selectionId: createStartingGrantSelectionId(grant),
    label: createStartingItemLabel(itemId, itemById, quantity),
    selected,
  };
}

function getStartingItemSelectionForChoice(
  choiceId: string,
  choose: number,
  options: StartingItemsPackReadModelOption[],
  selections: Record<string, string[]>,
): Set<string> {
  const validOptionIds = new Set(options.map((option) => option.selectionId));
  const hasStoredSelection = Object.prototype.hasOwnProperty.call(selections, choiceId);
  const selectedIds = (selections[choiceId] ?? []).filter((itemId) => validOptionIds.has(itemId));
  const fallbackIds = hasStoredSelection ? selectedIds : options.slice(0, choose).map((option) => option.selectionId);
  return new Set(fallbackIds.slice(0, choose));
}

interface StartingItemsReadContext {
  activePackData: Record<string, unknown>;
  primaryClassId: string;
  selections: Record<string, string[]>;
  equipmentState?: CharacterEquipmentState;
  itemById: Map<string, Record<string, unknown>>;
  equipmentById: Map<string, Record<string, unknown>>;
  classRecord: Record<string, unknown> | null;
  className: string;
  startingSetKey: string;
  alreadyAdded: boolean;
}

function createUnavailableStartingItemsModel(message: string): StartingItemsPackReadModel {
  return {
    classId: null,
    startingSetKey: null,
    className: null,
    suggestedGear: [],
    take: [],
    choices: [],
    hasEntries: false,
    isAvailable: false,
    canAdd: false,
    alreadyAdded: false,
    message,
    addButtonTitle: message,
  };
}

function addEquipmentRecordsToLookup(
  records: unknown,
  lookup: Map<string, Record<string, unknown>>,
): void {
  if (!Array.isArray(records)) {
    return;
  }

  for (const record of records) {
    const id = isRecord(record) ? readOptionalString(record.id) : null;

    if (id && isRecord(record)) {
      lookup.set(id, record);
    }
  }
}

function createStartingItemsEquipmentLookups(activePackData: Record<string, unknown>): {
  itemById: Map<string, Record<string, unknown>>;
  equipmentById: Map<string, Record<string, unknown>>;
} {
  const itemById = new Map<string, Record<string, unknown>>();
  const equipmentById = new Map<string, Record<string, unknown>>();

  addEquipmentRecordsToLookup(activePackData.weapons, equipmentById);
  addEquipmentRecordsToLookup(activePackData.armors, equipmentById);
  addEquipmentRecordsToLookup(activePackData.items, equipmentById);
  addEquipmentRecordsToLookup(activePackData.items, itemById);

  return { itemById, equipmentById };
}

function findStartingItemsClassRecord(
  activePackData: Record<string, unknown>,
  primaryClassId: string,
): Record<string, unknown> | null {
  const classRecord = Array.isArray(activePackData.classes)
    ? activePackData.classes.find((entry) => isRecord(entry) && readOptionalString(entry.id) === primaryClassId)
    : null;

  return isRecord(classRecord) ? classRecord : null;
}

function createStartingItemsReadContext(
  activePackData: Record<string, unknown>,
  primaryClassId: string,
  selections: Record<string, string[]>,
  equipmentState?: CharacterEquipmentState,
): StartingItemsReadContext {
  const classRecord = findStartingItemsClassRecord(activePackData, primaryClassId);
  const className = classRecord ? readOptionalString(classRecord.name) ?? humanizeLabel(primaryClassId) : humanizeLabel(primaryClassId);
  const startingSetKey = createPrimaryClassStartingSetKey(primaryClassId);

  return {
    activePackData,
    primaryClassId,
    selections,
    equipmentState,
    ...createStartingItemsEquipmentLookups(activePackData),
    classRecord,
    className,
    startingSetKey,
    alreadyAdded: equipmentState?.startingItemSets?.some((entry) => entry.setKey === startingSetKey) ?? false,
  };
}

function getStartingInventoryRecord(context: StartingItemsReadContext): Record<string, unknown> | null {
  return isRecord(context.classRecord?.startingInventory) ? context.classRecord.startingInventory : null;
}

function getSuggestedLoadoutRecord(context: StartingItemsReadContext): Record<string, unknown> | null {
  return isRecord(context.classRecord?.suggestedLoadout) ? context.classRecord.suggestedLoadout : null;
}

function readSuggestedGearOption(
  entry: { rawId: unknown; kind: 'weapon' | 'armor'; label: string; selectionSlot: string },
  context: StartingItemsReadContext,
): StartingItemsPackReadModelSuggestedGearOption[] {
  const equipmentId = readOptionalString(entry.rawId);
  const equipmentName = equipmentId
    ? readOptionalString(context.equipmentById.get(equipmentId)?.name) ?? humanizeLabel(equipmentId)
    : null;

  if (!equipmentId || !context.equipmentById.has(equipmentId) || !equipmentName) {
    return [];
  }

  const selectionKey = createSuggestedGearSelectionKey(entry.selectionSlot, equipmentId);
  const hasStoredSelection = Object.prototype.hasOwnProperty.call(context.selections, selectionKey);

  return [{
    kind: entry.kind,
    equipmentId,
    selectionKey,
    quantity: 1,
    label: `${equipmentName} (${entry.label})`,
    selected: hasStoredSelection ? (context.selections[selectionKey] ?? []).includes(equipmentId) : true,
  }];
}

function readStartingItemsSuggestedGear(context: StartingItemsReadContext): StartingItemsPackReadModelSuggestedGearOption[] {
  const suggestedLoadout = getSuggestedLoadoutRecord(context);

  if (!suggestedLoadout) {
    return [];
  }

  return [
    { rawId: suggestedLoadout.primaryWeaponId, kind: 'weapon' as const, label: 'Suggested primary weapon', selectionSlot: 'primaryWeapon' },
    { rawId: suggestedLoadout.secondaryWeaponId, kind: 'weapon' as const, label: 'Suggested secondary weapon', selectionSlot: 'secondaryWeapon' },
    { rawId: suggestedLoadout.armorId, kind: 'armor' as const, label: 'Suggested armor', selectionSlot: 'armor' },
  ].flatMap((entry) => readSuggestedGearOption(entry, context));
}

function readStartingItemsTake(context: StartingItemsReadContext): StartingItemsPackReadModelOption[] {
  const startingInventory = getStartingInventoryRecord(context);

  return Array.isArray(startingInventory?.take)
    ? startingInventory.take.flatMap((entry) => {
      const option = readStartingItemOption(entry, context.itemById, true);
      return option ? [option] : [];
    })
    : [];
}

function readStartingChoiceOptions(
  entry: Record<string, unknown>,
  context: StartingItemsReadContext,
): StartingItemsPackReadModelOption[] {
  return Array.isArray(entry.options)
    ? entry.options.flatMap((option) => {
      const normalized = readStartingItemOption(option, context.itemById, false);
      return normalized ? [normalized] : [];
    })
    : [];
}

function selectStartingChoiceOptions(
  choiceId: string,
  choose: number,
  options: StartingItemsPackReadModelOption[],
  context: StartingItemsReadContext,
): StartingItemsPackReadModelOption[] {
  const selectedIds = getStartingItemSelectionForChoice(choiceId, choose, options, context.selections);
  return options.map((option) => ({ ...option, selected: selectedIds.has(option.selectionId) }));
}

function isStartingChoiceValid(
  rawId: string | null,
  choose: number,
  options: StartingItemsPackReadModelOption[],
  selectedCount: number,
): boolean {
  return Boolean(rawId) && choose >= 1 && options.length >= choose && selectedCount === choose;
}

function createStartingChoiceMessage(isValid: boolean, choose: number): string {
  return isValid
    ? `Select ${choose} ${choose === 1 ? 'item' : 'items'}.`
    : 'This choice is incomplete or invalid in the active pack.';
}

function readStartingItemsChoice(
  entry: unknown,
  index: number,
  context: StartingItemsReadContext,
): StartingItemsPackReadModelChoice[] {
  if (!isRecord(entry)) {
    return [];
  }

  const rawId = readOptionalString(entry.id);
  const id = rawId ?? `choice-${index + 1}`;
  const choose = typeof entry.choose === 'number' && Number.isFinite(entry.choose) ? Math.trunc(entry.choose) : 0;
  const options = selectStartingChoiceOptions(id, choose, readStartingChoiceOptions(entry, context), context);
  const selectedCount = options.filter((option) => option.selected).length;
  const isValid = isStartingChoiceValid(rawId, choose, options, selectedCount);

  return [{
    id,
    label: readOptionalString(entry.label) ?? `Choose ${index + 1}`,
    choose,
    options,
    selectedCount,
    isValid,
    message: createStartingChoiceMessage(isValid, choose),
  }];
}

function readStartingItemsChoices(context: StartingItemsReadContext): StartingItemsPackReadModelChoice[] {
  const startingInventory = getStartingInventoryRecord(context);

  return Array.isArray(startingInventory?.choices)
    ? startingInventory.choices.flatMap((entry, index) => readStartingItemsChoice(entry, index, context))
    : [];
}

function createStartingItemsAvailableModel(
  context: StartingItemsReadContext,
  suggestedGear: StartingItemsPackReadModelSuggestedGearOption[],
  take: StartingItemsPackReadModelOption[],
  choices: StartingItemsPackReadModelChoice[],
): StartingItemsPackReadModel {
  const hasInvalidChoices = choices.some((choice) => !choice.isValid);
  const hasEntryDefinitions = suggestedGear.some((entry) => entry.selected) || take.length > 0 || choices.length > 0;

  return {
    classId: context.primaryClassId,
    startingSetKey: context.startingSetKey,
    className: context.className,
    suggestedGear,
    take,
    choices,
    ...readManualInventoryGuidance(getStartingInventoryRecord(context)?.guidance),
    hasEntries: hasEntryDefinitions,
    isAvailable: true,
    canAdd: hasEntryDefinitions && !hasInvalidChoices && !context.alreadyAdded,
    alreadyAdded: context.alreadyAdded,
    message: getStartingItemsMessage(context, hasEntryDefinitions, hasInvalidChoices),
    addButtonTitle: getStartingItemsAddButtonTitle(context, hasEntryDefinitions, hasInvalidChoices),
  };
}

function getStartingItemsMessage(
  context: StartingItemsReadContext,
  hasEntryDefinitions: boolean,
  hasInvalidChoices: boolean,
): string {
  if (context.alreadyAdded) {
    return `${context.className} starting items have already been added to available inventory.`;
  }

  if (!hasEntryDefinitions) {
    return `${context.className} does not publish starting item data yet.`;
  }

  return hasInvalidChoices
    ? 'Resolve each required choice before starting items can be added.'
    : 'Press Add Starting Items to add this set to available inventory.';
}

function getStartingItemsAddButtonTitle(
  context: StartingItemsReadContext,
  hasEntryDefinitions: boolean,
  hasInvalidChoices: boolean,
): string {
  if (context.alreadyAdded) {
    return `${context.className} starting items were already added for this character.`;
  }

  if (hasEntryDefinitions && !hasInvalidChoices) {
    return 'Add this starting item set to available inventory.';
  }

  return !hasEntryDefinitions
    ? `${context.className} does not publish starting item data yet.`
    : 'Resolve each required choice before starting items can be added.';
}

export function readStartingItemsPackReadModel(
  activePackData: Record<string, unknown> | null,
  primaryClassId: string | undefined,
  selections: Record<string, string[]> = {},
  equipmentState?: CharacterEquipmentState,
): StartingItemsPackReadModel {
  if (!isRecord(activePackData)) {
    return createUnavailableStartingItemsModel('No active pack with starting item data is available.');
  }

  if (!primaryClassId) {
    return createUnavailableStartingItemsModel('A primary class is required before starting items can be shown.');
  }

  const context = createStartingItemsReadContext(activePackData, primaryClassId, selections, equipmentState);
  return createStartingItemsAvailableModel(
    context,
    readStartingItemsSuggestedGear(context),
    readStartingItemsTake(context),
    readStartingItemsChoices(context),
  );
}

export const readStartingItemsPanelModel = readStartingItemsPackReadModel;

export function shouldShowStartingItemsMode(
  activePackData: Record<string, unknown> | null,
  primaryClassId: string | undefined,
  selections: Record<string, string[]> = {},
  equipmentState?: CharacterEquipmentState,
): boolean {
  const model = readStartingItemsPackReadModel(activePackData, primaryClassId, selections, equipmentState);
  return model.isAvailable && model.hasEntries && !model.alreadyAdded;
}

export function resolveEquipmentMode(
  selectedMode: EquipmentModePackReadModel,
  activePackData: Record<string, unknown> | null,
  primaryClassId: string | undefined,
  selections: Record<string, string[]> = {},
  equipmentState?: CharacterEquipmentState,
): EquipmentModePackReadModel {
  return selectedMode === 'startingItems' && !shouldShowStartingItemsMode(activePackData, primaryClassId, selections, equipmentState)
    ? 'weapons'
    : selectedMode;
}

export function createEquipmentModeContextKey(
  characterState: CharacterState | null | undefined,
  primaryClassId: string | undefined,
): string {
  return [
    ...readEquipmentModeMetadataContextSegments(characterState),
    readEquipmentModeSourceKindContextSegment(characterState),
    readEquipmentModeContextSegment(primaryClassId),
  ].join('::');
}

function readEquipmentModeMetadataContextSegments(characterState: CharacterState | null | undefined): string[] {
  if (!characterState) {
    return ['', '', ''];
  }

  const { metadata } = characterState.document;
  return [
    readEquipmentModeContextSegment(metadata.createdAt),
    readEquipmentModeContextSegment(metadata.packId),
    readEquipmentModeContextSegment(metadata.name),
  ];
}

function readEquipmentModeSourceKindContextSegment(characterState: CharacterState | null | undefined): string {
  if (!characterState || !characterState.source) {
    return '';
  }

  return readEquipmentModeContextSegment(characterState.source.kind);
}

function readEquipmentModeContextSegment(value: string | null | undefined): string {
  return value ?? '';
}

export function resolveEquipmentModeForContextChange(
  selectedMode: EquipmentModePackReadModel,
  previousContextKey: string,
  nextContextKey: string,
  activePackData: Record<string, unknown> | null,
  primaryClassId: string | undefined,
  selections: Record<string, string[]> = {},
  equipmentState?: CharacterEquipmentState,
): EquipmentModePackReadModel {
  const fallbackMode = resolveEquipmentMode(selectedMode, activePackData, primaryClassId, selections, equipmentState);

  return previousContextKey !== nextContextKey
    && shouldShowStartingItemsMode(activePackData, primaryClassId, selections, equipmentState)
    ? 'startingItems'
    : fallbackMode;
}

export function getEquipmentModeOptions(
  activePackData: Record<string, unknown> | null,
  primaryClassId: string | undefined,
  selections: Record<string, string[]> = {},
  equipmentState?: CharacterEquipmentState,
): Array<{ value: EquipmentModePackReadModel; label: string }> {
  const options: Array<{ value: EquipmentModePackReadModel; label: string }> = [
    { value: 'weapons', label: 'Weapons' },
    { value: 'armor', label: 'Armor' },
    { value: 'items', label: 'Items' },
  ];

  return shouldShowStartingItemsMode(activePackData, primaryClassId, selections, equipmentState)
    ? [{ value: 'startingItems', label: 'Starting Items' }, ...options]
    : options;
}

export function readCardsPackReadModel(): CardsPackReadModel {
  return { availableCards: [] };
}

export function readClassFeatureProfileSetupPackReadModel(): ClassFeatureProfileSetupPackReadModel {
  return { setupStates: [] };
}

export function readCustomContentPackReadModel(equipment: EquipmentPackReadModel): CustomContentPackReadModel {
  return { equipment };
}

export function readExperiencesPackReadModel(): ExperiencesPackReadModel {
  return { modifierOptions: [] };
}

function readEffectsCondition(entry: unknown): EffectsPackReadModel['conditions'][number] | null {
  if (!isRecord(entry)) {
    return null;
  }

  const id = readOptionalString(entry.id);
  const name = readOptionalString(entry.name);
  const text = readOptionalString(entry.text) ?? '';
  const enhancements = Array.isArray(entry.enhancements) ? entry.enhancements : undefined;

  return id && name ? {
    id,
    name,
    text,
    ...(enhancements ? { enhancements } : {}),
  } : null;
}

export function readEffectsPackReadModel(activePackData: Record<string, unknown> | null): EffectsPackReadModel {
  return {
    conditions: Array.isArray(activePackData?.conditions)
      ? activePackData.conditions.flatMap((entry): EffectsPackReadModel['conditions'] => {
        const condition = readEffectsCondition(entry);
        return condition ? [condition] : [];
      })
      : [],
  };
}

function collectPackRecords(value: unknown, records: Record<string, unknown>[]): void {
  if (Array.isArray(value)) {
    for (const entry of value) collectPackRecords(entry, records);
    return;
  }
  if (!isRecord(value)) return;
  if (readOptionalString(value.id)) records.push(value);
  for (const nested of Object.values(value)) collectPackRecords(nested, records);
}

function findNestedRecordById(owner: Record<string, unknown>, id: string | undefined): Record<string, unknown> | null {
  if (!id) return null;
  const records: Record<string, unknown>[] = [];
  collectPackRecords(owner, records);
  return records.find((entry) => readOptionalString(entry.id) === id) ?? null;
}

interface EnhancementProvenanceRecords {
  option: Record<string, unknown> | null;
  feature: Record<string, unknown> | null;
  owner: Record<string, unknown> | null;
  template: Record<string, unknown> | null;
}

function firstRecord(...records: Array<Record<string, unknown> | null>): Record<string, unknown> | null {
  return records.find((record): record is Record<string, unknown> => record !== null) ?? null;
}

function resolveEnhancementProvenanceRecords(
  activePackData: Record<string, unknown>,
  contribution: PersistedEnhancementContribution,
): EnhancementProvenanceRecords {
  const records: Record<string, unknown>[] = [];
  collectPackRecords(activePackData, records);
  const find = (id: string | undefined): Record<string, unknown> | null => (
    id ? records.find((entry) => readOptionalString(entry.id) === id) ?? null : null
  );
  const option = find(contribution.optionId);
  const feature = option
    ? findNestedRecordById(option, contribution.featureId)
    : find(contribution.featureId);
  const owner = firstRecord(
    feature,
    option,
    find(contribution.equipmentId),
    find(contribution.boxId),
    find(contribution.sourceId),
  );
  const template = contribution.templateId
    ? findNestedRecordById(owner ?? activePackData, contribution.templateId)
    : null;
  return { option, feature, owner, template };
}

function firstRecordName(...records: Array<Record<string, unknown> | null>): string | null {
  for (const record of records) {
    const name = readOptionalString(record?.name);
    if (name) return name;
  }
  return null;
}

function createLevelProvenance(
  contribution: PersistedEnhancementContribution,
): EnhancementProvenanceReadModel | null {
  if (!contribution.appliedAtLevel) return null;
  return {
    name: contribution.optionId
      ? humanizeLabel(contribution.optionId)
      : `Level ${contribution.appliedAtLevel} advancement`,
    source: `Level ${contribution.appliedAtLevel}`,
  };
}

function firstText(...values: Array<string | null>): string | null {
  return values.find((value): value is string => value !== null) ?? null;
}

function resolveEnhancementProvenanceSource(
  records: EnhancementProvenanceRecords,
  ownerName: string | null,
  featureName: string | null,
  fallback: string,
): string {
  if (records.option && featureName && ownerName) return `${ownerName} — ${featureName}`;
  return firstText(ownerName, featureName) ?? fallback;
}

function createEnhancementProvenanceReadModel(
  contribution: PersistedEnhancementContribution,
  records: EnhancementProvenanceRecords,
): EnhancementProvenanceReadModel | null {
  const ownerName = firstRecordName(records.option, records.owner);
  const featureName = firstRecordName(records.feature);
  const templateName = firstRecordName(records.template);
  const name = firstText(templateName, featureName, ownerName);
  if (!name) return null;
  return {
    name,
    source: resolveEnhancementProvenanceSource(records, ownerName, featureName, name),
  };
}

export function readEnhancementProvenancePackReadModel(
  activePackData: Record<string, unknown> | null,
  contribution: PersistedEnhancementContribution,
): EnhancementProvenanceReadModel | null {
  if (!activePackData) return null;
  const records = resolveEnhancementProvenanceRecords(activePackData, contribution);
  return createEnhancementProvenanceReadModel(
    contribution,
    records,
  ) ?? createLevelProvenance(contribution);
}
