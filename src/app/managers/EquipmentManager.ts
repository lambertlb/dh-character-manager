import type {EnhancementTemplateRecord,ItemUseEnhancementTemplateRecord} from '../types';
import type {
  AppEventBus,
  CharacterEquipmentItem,
  CharacterEquipmentState,
  CharacterProfilePlayState,
  BuildCompletionRequirementId,
  CharacterEquippedSlot,
  CharacterEquippedState,
  DiceEnhancementAmount,
  CharacterStartingItemSetState,
  CharacterStartingEquipmentEntry,
  EquipmentArmorSlotReadModel,
  EquipmentActionInfo,
  EquipmentCatalogEntry,
  EquipmentModeContextReadModel,
  EquipmentCatalogSuggestedSlot,
  EquipmentWeaponDamageType,
  EquipmentPlayActionInput,
  EquipmentPlayActionInfo,
  EquipmentPlayEquipLockState,
  EnhancementEntry,
  EnhancementEffectPlan,
  ICharacterStorageManager,
  IClassManager,
  IDerivedDataManager,
  IEnhancementManager,
  ILevelingManager,
  IPackManager,
  IDiceResolutionManager,
  IClassFeatureManager,
  PersistedEnhancementContribution,
  ResourceChangeTarget,
  EquipmentPlayArmorReadModel,
  EquipmentPlayDetailReadModel,
  EquipmentPlayItemReadModel,
  EquipmentPlayReadModel,
  EquipmentPlayWeaponReadModel,
  DiceResultRequestInput,
  CharacterProfileCounterKey,
  ScalarEnhancementOperation,
  SelectedEquipmentSummary,
  StartingItemsPackReadModel,
  StartingItemGrant,
} from '../types.ts';
import { readStartingItemsPackReadModel } from '../packReadModels.ts';
import { readWeaponAttackTrait, readWeaponDamage } from '../readModelParsing.ts';
import { CharacterScalarDefinition } from '../scalars/scalarDefinitions.generated.ts';
import {
  createEquipmentEnhancementRecordDetailLines,
  formatEquipmentEnhancementSummary,
  formatWeaponAttackTrait,
  formatWeaponDamage,
} from '../equipmentEnhancementDisplay.ts';

import { CharacterSliceManager, isRecord, readOptionalString, readStringArray, uniqueStrings } from './BaseManager.ts';

interface EquipmentManagerOptions {
  eventBus?: AppEventBus;
  characterManager: ICharacterStorageManager;
  classManager: Pick<IClassManager, 'getSnapshot'>;
  derivedDataManager: IDerivedDataManager;
  enhancementManager: IEnhancementManager;
  levelingManager: Pick<ILevelingManager, 'getCurrentTier'>;
  packManager: Pick<IPackManager, 'getClassPackReadModel'>;
  classFeatureManager?: IClassFeatureManager;
  diceResolutionManager?: IDiceResolutionManager;
  resolveActivePackData?: () => Record<string, unknown> | null;
  resolveEquipmentPlayEquipLocks?: (
    state: CharacterEquipmentState,
  ) => Partial<Record<CharacterEquippedSlot, string>> | null;
}

interface EquipmentCatalogSnapshot {
  primaryWeapons: EquipmentCatalogEntry[];
  secondaryWeapons: EquipmentCatalogEntry[];
  armors: EquipmentCatalogEntry[];
  items: EquipmentCatalogEntry[];
  suggested: EquipmentCatalogEntry[];
  byId: Map<string, EquipmentCatalogEntry>;
}

interface EquipmentCatalogCache {
  activePackData: Record<string, unknown> | null;
  customContentKey: string;
  selectedClassIdsKey: string;
  snapshot: EquipmentCatalogSnapshot;
}

interface StartingEquipmentAdditionAccumulator {
  quantityByItemId: Map<string, number>;
  availableWeaponIds: string[];
  armorIds: string[];
  newItemIds: string[];
  trackedEntries: CharacterStartingEquipmentEntry[];
  trackedWeaponIds: Set<string>;
  trackedArmorIds: Set<string>;
}

interface PassiveEquipmentSource {
  id: string;
  title: string;
  kind: EquipmentCatalogEntry['kind'];
  record: Record<string, unknown>;
}

interface EquipmentCommitOptions {
  reconcilePassiveEnhancements?: boolean;
}

interface StartingEquipmentBundle {
  entries: CharacterStartingEquipmentEntry[];
  grants: StartingItemGrant[];
}

interface RuntimeItemUseSnapshot {
  equipment: CharacterEquipmentState;
  playState: CharacterProfilePlayState | null;
  contributions: PersistedEnhancementContribution[];
}

interface RuntimeItemUseContributionPlan {
  previous: PersistedEnhancementContribution[];
  next: PersistedEnhancementContribution[];
}

function isScalarEnhancementContribution(
  entry: EnhancementEntry,
): entry is PersistedEnhancementContribution {
  return 'target' in entry;
}

type StartingItemSelections = Record<string, string[]>;
type EquipmentKindRegistry = Record<EquipmentCatalogEntry['kind'], {
  packCollectionKey: 'weapons' | 'armors' | 'items';
  customCollection(): unknown;
  isAvailable(state: CharacterEquipmentState, equipmentId: string): boolean;
  removeReferences(state: CharacterEquipmentState, equipmentId: string): CharacterEquipmentState;
  runtimeEquipSlot(entry: EquipmentCatalogEntry): CharacterEquippedSlot | null;
}>;

const EQUIPMENT_PASSIVE_SOURCE_SYSTEM = 'equipment-passive';
const RUNTIME_EQUIPMENT_DICE_SOURCE_KIND = 'equipment:item';
const RUNTIME_EQUIPMENT_DICE_COUNTERS: Partial<Record<ResourceChangeTarget, {
  counter: CharacterProfileCounterKey;
  operationDeltas: Partial<Record<ScalarEnhancementOperation, 1 | -1>>;
  maximum?: number;
}>> = {
  'resource.current_hit_points': {
    counter: 'markedHitPoints',
    operationDeltas: {
      add: -1,
      subtract: 1,
    },
  },
  'resource.current_stress': {
    counter: 'markedStress',
    operationDeltas: {
      add: 1,
      subtract: -1,
    },
  },
  'resource.hope': {
    counter: 'hope',
    operationDeltas: {
      add: 1,
      subtract: -1,
    },
  },
};

function normalizeOptionalId(value: string): string | undefined {
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : undefined;
}

function humanizeLabel(value: string): string {
  return value
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(' ');
}

function summarizeEquipmentFeatures(
  record: Record<string, unknown>,
): { summary: string; detailLines: string[]; featureLines: string[]; enhancementLines: string[]; enhancementDetailLines: string[] } {
  const detailLines: string[] = [];
  const featureLines: string[] = [];
  const enhancementLines: string[] = [];
  const enhancementDetailLines: string[] = [];

  detailLines.push(...readEquipmentDetailLines(record));

  featureLines.push(...readEquipmentFeatureLines(record.features));

  for (const enhancementSummary of readEquipmentEnhancementLines(record.enhancements)) {
    enhancementLines.push(enhancementSummary);
    featureLines.push(enhancementSummary);
  }

  enhancementDetailLines.push(...createEquipmentEnhancementRecordDetailLines(record));

  const text = readOptionalString(record.text);
  const summary = featureLines[0] ?? text ?? detailLines.slice(0, 2).join(' • ') ?? 'No equipment details are available yet.';

  if (text && !featureLines.includes(text)) {
    featureLines.push(text);
  }

  return { summary, detailLines, featureLines, enhancementLines, enhancementDetailLines };
}

function readEquipmentFeatureLines(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap(readEquipmentFeatureLine);
}

function readEquipmentFeatureLine(entry: unknown): string[] {
  if (!isRecord(entry)) {
    return [];
  }

  const name = readOptionalString(entry.name);
  const text = readOptionalString(entry.text);

  return name && text ? [`${name}: ${text}`] : [name, text].filter((value): value is string => Boolean(value));
}

function readEquipmentEnhancementLines(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((entry): string[] => {
    if (!isRecord(entry)) {
      return [];
    }

    const enhancementSummary = formatEquipmentEnhancementSummary(entry);
    return enhancementSummary ? [enhancementSummary] : [];
  });
}

function readEquipmentDetailLines(record: Record<string, unknown>): string[] {
  return [
    ...readEquipmentBasicDetailLines(record),
    ...readEquipmentDamageDetailLines(record),
    ...readEquipmentArmorDetailLines(record),
  ];
}

function readEquipmentBasicDetailLines(record: Record<string, unknown>): string[] {
  return [
    typeof record.slot === 'string' ? `Slot: ${humanizeLabel(record.slot)}` : null,
    typeof record.itemType === 'string' ? `Type: ${humanizeLabel(record.itemType)}` : null,
    typeof record.tier === 'number' ? `Tier ${record.tier}` : null,
    readWeaponAttackTrait(record.attackTrait) ? `Trait: ${formatWeaponAttackTrait(readWeaponAttackTrait(record.attackTrait)! )}` : null,
    typeof record.range === 'string' ? `Range: ${humanizeLabel(record.range)}` : null,
    typeof record.burden === 'string' ? `Burden: ${humanizeLabel(record.burden)}` : null,
  ].filter((entry): entry is string => Boolean(entry));
}

function readEquipmentDamageDetailLines(record: Record<string, unknown>): string[] {
  if (!isRecord(record.damage)) {
    return [];
  }

  const damage = readWeaponDamage(record.damage);
  return damage ? [`Damage: ${formatWeaponDamage(damage)} ${humanizeLabel(damage.type)}`] : [];

}

function readEquipmentArmorDetailLines(record: Record<string, unknown>): string[] {
  const thresholds = readEquipmentThresholds(record.baseThresholds);

  return [
    typeof record.armorScore === 'number' ? `Armor score: ${record.armorScore}` : null,
    typeof record.armorSlots === 'number' ? `Armor slots: ${record.armorSlots}` : null,
    thresholds.length > 0 ? `Thresholds: ${thresholds.join(' / ')}` : null,
  ].filter((entry): entry is string => Boolean(entry));
}

function readEquipmentThresholds(value: unknown): string[] {
  if (!isRecord(value)) {
    return [];
  }

  return [
    typeof value.minor === 'number' ? `Minor ${value.minor}` : null,
    typeof value.major === 'number' ? `Major ${value.major}` : null,
    typeof value.severe === 'number' ? `Severe ${value.severe}` : null,
  ].filter((entry): entry is string => Boolean(entry));
}

function getItemTypeLabel(record: Record<string, unknown>, classNameById: Map<string, string>): string | null {
  const itemType = readOptionalString(record.itemType);

  if (itemType !== 'class-item') {
    return itemType ? humanizeLabel(itemType) : null;
  }

  const classNames = readStringArray(record.classIds).map((classId) => classNameById.get(classId) ?? humanizeLabel(classId));
  return classNames.length > 0 ? `${classNames.join(' / ')} Class Item` : humanizeLabel(itemType);
}

function createClassNameLookup(activePackData: Record<string, unknown> | null): Map<string, string> {
  const lookup = new Map<string, string>();

  if (!activePackData || !Array.isArray(activePackData.classes)) {
    return lookup;
  }

  for (const entry of activePackData.classes) {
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

function createEquipmentCatalogEntry(
  kind: EquipmentCatalogEntry['kind'],
  record: Record<string, unknown>,
  classNameById: Map<string, string>,
  source: EquipmentCatalogEntry['source'],
): EquipmentCatalogEntry | null {
  const id = readOptionalString(record.id);
  const title = readOptionalString(record.name);

  if (!id || !title) {
    return null;
  }

  const details = summarizeEquipmentFeatures(record);
  const slot = readOptionalString(record.slot);
  const itemTypeLabel = getItemTypeLabel(record, classNameById);

  return {
    id,
    title,
    kind,
    source,
    ...createEquipmentRuleMetadata(kind, record),
    ...(readWeaponAttackTrait(record.attackTrait) ? { attackTrait: readWeaponAttackTrait(record.attackTrait) } : {}),
    ...(readWeaponDamage(record.damage) ? { damage: readWeaponDamage(record.damage) } : {}),
    ...(slot ? { slot } : {}),
    ...(record.doesNotOccupyWeaponSlot === true ? { doesNotOccupyWeaponSlot: true as const } : {}),
    subtitle: createEquipmentCatalogSubtitle(kind, itemTypeLabel, slot ?? undefined),
    summary: details.summary,
    detailLines: details.detailLines,
    featureLines: details.featureLines,
    enhancementLines: details.enhancementLines,
    enhancementDetailLines: details.enhancementDetailLines,
    tableMeta: createEquipmentTableMeta(record, itemTypeLabel ?? null, slot ?? undefined, source),
  };
}

function createEquipmentRuleMetadata(
  kind: EquipmentCatalogEntry['kind'],
  record: Record<string, unknown>,
): Pick<EquipmentCatalogEntry, 'tier' | 'damageType'> {
  const tier = readEquipmentTier(record.tier);
  const damageType = kind === 'weapon' ? readEquipmentWeaponDamageType(record.damage) : undefined;
  return {
    ...(tier ? { tier } : {}),
    ...(damageType ? { damageType } : {}),
  };
}

function readEquipmentTier(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1
    ? Math.trunc(value)
    : undefined;
}

function readEquipmentWeaponDamageType(value: unknown): EquipmentWeaponDamageType | undefined {
  const damageType = isRecord(value) ? readOptionalString(value.type) : undefined;
  return damageType === 'physical' || damageType === 'magic' || damageType === 'physical-or-magic'
    ? damageType
    : undefined;
}

function createEquipmentCatalogSubtitle(
  kind: EquipmentCatalogEntry['kind'],
  itemTypeLabel: string | null,
  slot: string | undefined,
): string {
  if (kind === 'item') {
    return itemTypeLabel ?? 'Item';
  }

  if (kind === 'armor') {
    return 'Armor';
  }

  return slot ? `${humanizeLabel(slot)} weapon` : humanizeLabel(kind);
}

function createEquipmentTableMeta(
  record: Record<string, unknown>,
  itemTypeLabel: string | null,
  slot: string | undefined,
  source: EquipmentCatalogEntry['source'],
): Record<string, string> {
  return {
    ...createEquipmentBasicTableMeta(record, itemTypeLabel, slot),
    ...createEquipmentDamageTableMeta(record),
    source: source === 'custom' ? 'Custom' : 'Pack',
    ...createEquipmentArmorTableMeta(record),
  };
}

function createEquipmentBasicTableMeta(
  record: Record<string, unknown>,
  itemTypeLabel: string | null,
  slot: string | undefined,
): Record<string, string> {
  return {
    ...(slot ? { slot: humanizeLabel(slot) } : {}),
    ...(itemTypeLabel ? { type: itemTypeLabel } : {}),
    ...(readWeaponAttackTrait(record.attackTrait) ? { trait: formatWeaponAttackTrait(readWeaponAttackTrait(record.attackTrait)!) } : {}),
    ...(typeof record.range === 'string' ? { range: humanizeLabel(record.range) } : {}),
    ...(typeof record.burden === 'string' ? { hands: humanizeLabel(record.burden) } : {}),
    ...(typeof record.tier === 'number' ? { tier: `T${record.tier}` } : {}),
  };
}

function createEquipmentDamageTableMeta(record: Record<string, unknown>): Record<string, string> {
  const damage = readWeaponDamage(record.damage);
  return damage ? { damageAmount: formatWeaponDamage(damage), damageType: humanizeLabel(damage.type) } : {};

}

function createEquipmentArmorTableMeta(record: Record<string, unknown>): Record<string, string> {
  const thresholds = readEquipmentThresholds(record.baseThresholds);

  return {
    ...(typeof record.armorScore === 'number' ? { armorScore: String(record.armorScore) } : {}),
    ...(typeof record.armorSlots === 'number' ? { armorSlots: String(record.armorSlots) } : {}),
    ...(thresholds.length > 0 ? { thresholds: thresholds.join(' / ') } : {}),
  };
}

function normalizeQuantity(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}

function joinCharacterSheetEquipmentValues(...values: Array<string | undefined>): string {
  const presentValues = values.filter((value): value is string => Boolean(value));
  return presentValues.length > 0 ? presentValues.join(' / ') : '-';
}

function joinCharacterSheetEquipmentDamage(...values: Array<string | undefined>): string {
  const presentValues = values.filter((value): value is string => Boolean(value));
  return presentValues.length > 0 ? presentValues.join(' ') : '-';
}

function getCharacterSheetEquipmentFeatureSummary(entry: EquipmentCatalogEntry): string {
  const enhancementLines = entry.enhancementLines ?? [];

  if (enhancementLines.length === 1) {
    return enhancementLines[0] ?? '';
  }

  if (enhancementLines.length > 1) {
    return `${enhancementLines.length} enhancements`;
  }

  return entry.featureLines[0] ?? entry.summary ?? '';
}

function createCharacterSheetEquipmentDetails(entry: EquipmentCatalogEntry): EquipmentPlayDetailReadModel {
  return {
    subtitle: entry.subtitle,
    summary: entry.summary,
    featureSummary: getCharacterSheetEquipmentFeatureSummary(entry),
    detailLines: [...entry.detailLines],
    featureLines: [...entry.featureLines],
    enhancementLines: [...(entry.enhancementLines ?? [])],
    enhancementDetailLines: [...(entry.enhancementDetailLines ?? [])],
  };
}

function readStartingItemQuantity(record: Record<string, unknown>): number {
  return typeof record.quantity === 'number' && Number.isFinite(record.quantity)
    ? Math.max(1, Math.trunc(record.quantity))
    : 1;
}

function createSuggestedGearSelectionKey(slotLabel: string, equipmentId: string): string {
  return `suggestedGear:${slotLabel}:${equipmentId}`;
}

function createPrimaryClassStartingSetKey(classId: string): string {
  return `primaryClass:${classId}:startingItems`;
}

function readStartingInventoryGrant(value: unknown): StartingItemGrant | null {
  if (!isRecord(value)) {
    return null;
  }

  if (value.kind === 'gold') {
    const handfuls = typeof value.handfuls === 'number' && Number.isFinite(value.handfuls)
      ? Math.max(0, Math.trunc(value.handfuls))
      : 0;
    return handfuls > 0 ? { kind: 'gold', handfuls } : null;
  }

  const itemId = readOptionalString(value.itemId);
  if (!itemId) {
    return null;
  }

  return {
    kind: 'item',
    itemId,
    quantity: readStartingItemQuantity(value),
  };
}

function readStartingInventoryGrants(value: unknown): StartingItemGrant[] {
  const normalized = readStartingInventoryGrant(value);
  return normalized ? [normalized] : [];
}

function getStartingGrantSelectionId(grant: StartingItemGrant): string {
  return grant.kind === 'item' ? grant.itemId : `gold:${grant.handfuls}`;
}

function getStartingItemSelectionForChoice(
  choiceId: string,
  choose: number,
  options: StartingItemGrant[],
  selections: StartingItemSelections,
): Set<string> {
  const validOptionIds = new Set(options.map(getStartingGrantSelectionId));
  const hasStoredSelection = Object.prototype.hasOwnProperty.call(selections, choiceId);
  const selectedIds = (selections[choiceId] ?? []).filter((itemId) => validOptionIds.has(itemId));
  const fallbackIds = hasStoredSelection
    ? selectedIds
    : options.slice(0, choose).map(getStartingGrantSelectionId);

  return new Set(fallbackIds.slice(0, choose));
}

/**
 * EquipmentManager is the equipment-domain seam over canonical build.equipment state.
 *
 * Phase 3 keeps this deliberately narrow:
 * - expose read-only pack-backed catalogs for equipment pickers
 * - own basic availability/equipped state mutations
 * - own the first slot and two-handed equip rules
 *
 * Phase 13 adds runtime seams without moving runtime controls into the
 * Equipment screen yet:
 * - runtime-only action queries for use, activation, and fast equip toggles
 * - a pluggable equip-lock policy hook for future cursed/locked gear
 * - explicit runtime command placeholders that Summary / Runtime can adopt later
 */
export class EquipmentManager extends CharacterSliceManager<CharacterEquipmentState> {
  readonly #classManager: Pick<IClassManager, 'getSnapshot'>;
  readonly #derivedDataManager: IDerivedDataManager;
  readonly #enhancementManager: IEnhancementManager;
  readonly #levelingManager: Pick<ILevelingManager, 'getCurrentTier'>;
  readonly #packManager: Pick<IPackManager, 'getClassPackReadModel'>;
  readonly #classFeatureManager: IClassFeatureManager | null;
  readonly #diceResolutionManager: IDiceResolutionManager | null;
  readonly #resolveActivePackData: () => Record<string, unknown> | null;
  readonly #resolveEquipmentPlayEquipLocks: (
    state: CharacterEquipmentState,
  ) => Partial<Record<CharacterEquippedSlot, string>> | null;
  readonly #equipmentKindRegistry: EquipmentKindRegistry;
  #catalogCache: EquipmentCatalogCache | null = null;
  #reconcilePassiveEnhancementsAfterCommit = true;

  constructor({
    eventBus,
    characterManager,
    classManager,
    derivedDataManager,
    enhancementManager,
    levelingManager,
    packManager,
    classFeatureManager,
    diceResolutionManager,
    resolveActivePackData,
    resolveEquipmentPlayEquipLocks,
  }: EquipmentManagerOptions) {
    super(
      characterManager,
      (manager, state) => manager.replaceEquipmentState(state),
      (state) => state.document.build.equipment,
      { eventBus },
    );
    this.#classManager = classManager;
    this.#derivedDataManager = derivedDataManager;
    this.#enhancementManager = enhancementManager;
    this.#levelingManager = levelingManager;
    this.#packManager = packManager;
    this.#classFeatureManager = classFeatureManager ?? null;
    this.#diceResolutionManager = diceResolutionManager ?? null;
    this.#resolveActivePackData = resolveActivePackData ?? (() => null);
    this.#resolveEquipmentPlayEquipLocks = resolveEquipmentPlayEquipLocks ?? (() => null);
    this.#equipmentKindRegistry = this.#createEquipmentKindRegistry();
    this.#reconcilePassiveEquipmentContributions(this.getEquipmentState());
  }

  #isReconcilingPassiveEquipment = false;

  protected override onCharacterChanged(): void {
    this.#reconcilePassiveEquipmentContributions(this.getEquipmentState());
  }

  protected override onPackChanged(): void {
    this.#reconcilePassiveEquipmentContributions(this.getEquipmentState());
  }

  #getGrantedWeaponIds(state: CharacterEquipmentState): string[] {
    if (state.equipped.primaryWeaponId || state.equipped.secondaryWeaponId || state.equipped.activeNonSlotWeaponIds.length) return [];
    const classIds = new Set(this.#getSelectedClassIds());
    return uniqueStrings(this.#packManager.getClassPackReadModel().classes
      .filter((entry) => classIds.has(entry.id))
      .flatMap((entry) => entry.features?.flatMap((feature) => feature.equipmentGrants?.map((grant) => grant.equipmentId) ?? []) ?? []));
  }

  #getEffectiveEquipment(state: CharacterEquipmentState): { state: CharacterEquipmentState; catalog: EquipmentCatalogSnapshot } {
    const catalog = this.#getCatalogSnapshot();
    const grant = this.#getGrantedWeaponIds(state).find((id) => catalog.byId.get(id)?.kind === 'weapon');
    if (!grant) return { state, catalog };
    const entry = catalog.byId.get(grant) as EquipmentCatalogEntry;
    const byId = new Map(catalog.byId);
    byId.set(grant, { ...entry, sourceGranted: true });
    return {
      state: { ...state, availableWeaponIds: uniqueStrings([...state.availableWeaponIds, grant]),
        equipped: { ...state.equipped, primaryWeaponId: grant } },
      catalog: { ...catalog, byId },
    };
  }

  #createEquipmentKindRegistry(): EquipmentKindRegistry {
    return {
      weapon: {
        packCollectionKey: 'weapons',
        customCollection: () => this.characterManager.getCustomWeapons(),
        isAvailable: (state, equipmentId) => state.availableWeaponIds.includes(equipmentId),
        removeReferences: (state, equipmentId) => ({
          ...state,
          availableWeaponIds: state.availableWeaponIds.filter((id) => id !== equipmentId),
          equipped: {
            ...state.equipped,
            ...(state.equipped.primaryWeaponId === equipmentId ? { primaryWeaponId: undefined } : {}),
            ...(state.equipped.secondaryWeaponId === equipmentId ? { secondaryWeaponId: undefined } : {}),
            activeNonSlotWeaponIds: state.equipped.activeNonSlotWeaponIds.filter((id) => id !== equipmentId),
          },
        }),
        runtimeEquipSlot: (entry) => entry.doesNotOccupyWeaponSlot
          ? null
          : entry.slot === 'secondary' ? 'secondaryWeaponId' : 'primaryWeaponId',
      },
      armor: {
        packCollectionKey: 'armors',
        customCollection: () => this.characterManager.getCustomArmor(),
        isAvailable: (state, equipmentId) => state.availableArmors.some((armor) => armor.armorId === equipmentId),
        removeReferences: (state, equipmentId) => ({
          ...state,
          availableArmors: state.availableArmors.filter((armor) => armor.armorId !== equipmentId),
          equipped: {
            ...state.equipped,
            ...(state.equipped.armorId === equipmentId ? { armorId: undefined } : {}),
          },
        }),
        runtimeEquipSlot: () => 'armorId',
      },
      item: {
        packCollectionKey: 'items',
        customCollection: () => this.characterManager.getCustomItems(),
        isAvailable: (state, equipmentId) => this.#getAvailableItemQuantity(state, equipmentId) > 0,
        removeReferences: (state, equipmentId) => ({
          ...state,
          availableItems: state.availableItems.filter((item) => item.itemId !== equipmentId),
        }),
        runtimeEquipSlot: () => null,
      },
    };
  }

  getEquipmentState(): CharacterEquipmentState {
    return this.characterManager.getEquipmentState();
  }

  override get missingRequirementIds(): readonly BuildCompletionRequirementId[] {
    const missing: BuildCompletionRequirementId[] = [];
    const startingItems = this.getStartingItemsPackReadModel();

    if (startingItems.isAvailable && startingItems.hasEntries && !startingItems.alreadyAdded) {
      missing.push('equipment.starting-items');
    }

    return missing;
  }

  getSelectedEquipmentSummary(): SelectedEquipmentSummary {
    const { state, catalog } = this.#getEffectiveEquipment(this.getEquipmentState());

    return {
      primaryWeapon: state.equipped.primaryWeaponId ? catalog.byId.get(state.equipped.primaryWeaponId) ?? null : null,
      secondaryWeapon: state.equipped.secondaryWeaponId ? catalog.byId.get(state.equipped.secondaryWeaponId) ?? null : null,
      activeNonSlotWeapons: state.equipped.activeNonSlotWeaponIds.flatMap((weaponId) => {
        const entry = catalog.byId.get(weaponId);

        return entry?.kind === 'weapon' && entry.doesNotOccupyWeaponSlot ? [entry] : [];
      }),
      armor: state.equipped.armorId ? catalog.byId.get(state.equipped.armorId) ?? null : null,
      items: state.availableItems.map((item) => ({
        itemId: item.itemId,
        quantity: item.quantity,
        entry: catalog.byId.get(item.itemId) ?? null,
      })),
    };
  }

  getEquipmentPlayReadModel(): EquipmentPlayReadModel {
    const { state, catalog } = this.#getEffectiveEquipment(this.getEquipmentState());

    return {
      weapons: state.availableWeaponIds.flatMap((weaponId) => this.#createRuntimeWeaponReadModel(state, catalog, weaponId)),
      armors: state.availableArmors.flatMap(({ armorId }) => this.#createRuntimeArmorReadModel(state, catalog, armorId)),
      items: state.availableItems.flatMap((item) => this.#createRuntimeItemReadModel(item, catalog)),
    };
  }

  #createRuntimeWeaponReadModel(
    state: CharacterEquipmentState,
    catalog: EquipmentCatalogSnapshot,
    weaponId: string,
  ): EquipmentPlayWeaponReadModel[] {
    const entry = catalog.byId.get(weaponId);

    if (entry?.kind !== 'weapon') {
      return [];
    }

    const active = this.#isWeaponActive(state, weaponId);
    const activationDisabledReason = this.#getWeaponActivationDisabledReason(state, entry, catalog);

    return [{
      weaponId,
      ...(entry.sourceGranted ? { sourceGranted: true as const } : {}),
      active,
      activationDisabled: Boolean(activationDisabledReason),
      ...(activationDisabledReason ? { activationDisabledReason } : {}),
      name: entry.title,
      slot: this.#getRuntimeWeaponSlotLabel(entry),
      tier: this.#getRuntimeTableValue(entry, 'tier'),
      burden: this.#getRuntimeTableValue(entry, 'hands', 'burden'),
      damageAmount: entry.damage ? formatWeaponDamage(entry.damage, Math.max(1, this.#derivedDataManager.getDerivedScalarValue(CharacterScalarDefinition.COMBAT_PROFICIENCY.key))) : '—',
      damageType: this.#getRuntimeTableValue(entry, 'damageType'),
      range: this.#getRuntimeTableValue(entry, 'range'),
      hands: this.#getRuntimeTableValue(entry, 'hands', 'burden'),
      trait: this.#getRuntimeTableValue(entry, 'trait'),
      traitRange: joinCharacterSheetEquipmentValues(entry.tableMeta.trait, entry.tableMeta.range),
      damage: joinCharacterSheetEquipmentDamage(entry.damage ? formatWeaponDamage(entry.damage, Math.max(1, this.#derivedDataManager.getDerivedScalarValue(CharacterScalarDefinition.COMBAT_PROFICIENCY.key))) : undefined, entry.tableMeta.damageType),
      ...createCharacterSheetEquipmentDetails(entry),
      canRemove: !active,
      ...(active ? { removeDisabledReason: 'Unequip or deactivate this weapon before removing it.' } : {}),
    }];
  }

  #createRuntimeArmorReadModel(
    state: CharacterEquipmentState,
    catalog: EquipmentCatalogSnapshot,
    armorId: string,
  ): EquipmentPlayArmorReadModel[] {
    const entry = catalog.byId.get(armorId);

    if (entry?.kind !== 'armor') {
      return [];
    }

    const active = state.equipped.armorId === armorId;

    return [{
      armorId,
      active,
      name: entry.title,
      tier: this.#getRuntimeTableValue(entry, 'tier'),
      armorScore: this.#getRuntimeTableValue(entry, 'armorScore'),
      armorSlots: this.#getRuntimeTableValue(entry, 'armorSlots'),
      baseThresholds: this.#getRuntimeTableValue(entry, 'thresholds'),
      thresholds: this.#getRuntimeTableValue(entry, 'thresholds'),
      score: this.#getRuntimeTableValue(entry, 'armorScore'),
      ...createCharacterSheetEquipmentDetails(entry),
      canRemove: !active,
      ...(active ? { removeDisabledReason: 'Unequip this armor before removing it.' } : {}),
    }];
  }

  #createRuntimeItemReadModel(
    item: CharacterEquipmentItem,
    catalog: EquipmentCatalogSnapshot,
  ): EquipmentPlayItemReadModel[] {
    const entry = catalog.byId.get(item.itemId);

    if (entry?.kind !== 'item') {
      return [];
    }

    const record = this.#getCatalogRecord(item.itemId, entry.kind, entry.source);
    const supportsUse = this.#isRuntimeUsableItemRecord(record);
    const canUse = supportsUse && this.#getItemUseDisabledReason(item.quantity, record)==='';

    return [{
      itemId: item.itemId,
      name: entry.title,
      type: this.#getRuntimeTableValue(entry, 'type'),
      quantity: item.quantity,
      supportsUse,
      canUse,
      ...(canUse ? {} : { useDisabledReason: this.#getItemUseDisabledReason(item.quantity, record) }),
      canRemove: true,
      canIncrementQuantity: true,
      canDecrementQuantity: item.quantity > 0,
      ...(item.quantity > 0 ? {} : { decrementDisabledReason: 'Quantity is already 0.' }),
      description: entry.featureLines[0] ?? entry.summary ?? '-',
      ...createCharacterSheetEquipmentDetails(entry),
    }];
  }

  #getRuntimeWeaponSlotLabel(entry: EquipmentCatalogEntry): string {
    if (entry.doesNotOccupyWeaponSlot) {
      return 'No slot';
    }

    return humanizeLabel(entry.slot ?? 'primary');
  }

  #getRuntimeTableValue(entry: EquipmentCatalogEntry, primaryKey: string, fallbackKey?: string): string {
    return entry.tableMeta[primaryKey] ?? (fallbackKey ? entry.tableMeta[fallbackKey] : undefined) ?? '-';
  }

  #getWeaponActivationDisabledReason(
    state: CharacterEquipmentState,
    entry: EquipmentCatalogEntry,
    catalog: EquipmentCatalogSnapshot,
  ): string | undefined {
    const primaryEntry = state.equipped.primaryWeaponId ? catalog.byId.get(state.equipped.primaryWeaponId) : null;

    if (!this.#isWeaponActive(state, entry.id) && !this.#canUseWeaponDamageType(entry)) {
      return 'A selected subclass with Spellcast is required to activate this weapon.';
    }

    return !this.#isWeaponActive(state, entry.id)
      && entry.slot === 'secondary'
      && primaryEntry
      && this.#isTwoHanded(primaryEntry)
      ? `Cannot equip a secondary weapon while ${primaryEntry.title} is a two-handed primary weapon.`
      : undefined;
  }

  #getItemUseDisabledReason(quantity: number, record: Record<string, unknown> | null): string {
    if (quantity <= 0) {
      return 'Quantity is 0.';
    }

    return this.#isRuntimeUsableItemRecord(record)
      ? this.#itemUseSafetyReason(record) ?? ''
      : 'This item has no consumable or activated use in the active pack.';
  }

  getSuggestedEquipment(): EquipmentCatalogEntry[] {
    return this.#getCatalogSnapshot().suggested;
  }

  getPrimaryWeaponCatalog(): EquipmentCatalogEntry[] {
    return this.#getCatalogSnapshot().primaryWeapons;
  }

  getSecondaryWeaponCatalog(): EquipmentCatalogEntry[] {
    return this.#getCatalogSnapshot().secondaryWeapons;
  }

  getArmorCatalog(): EquipmentCatalogEntry[] {
    return this.#getCatalogSnapshot().armors;
  }

  getItemCatalog(): EquipmentCatalogEntry[] {
    return this.#getCatalogSnapshot().items;
  }

  getEquipmentActionInfo(equipmentId: string): EquipmentActionInfo {
    const normalizedId = normalizeOptionalId(equipmentId);

    if (!normalizedId) {
      return { canAdd: false, canAddAndEquip: false };
    }

    const catalog = this.#getCatalogSnapshot();
    const entry = catalog.byId.get(normalizedId);

    if (!entry) {
      return { canAdd: false, canAddAndEquip: false };
    }

    if (!this.#isTierEligible(entry)) {
      return {
        canAdd: false,
        canAddAndEquip: false,
        note: `Tier ${entry.tier} equipment is unavailable at the character's current tier.`,
      };
    }

    const state = this.getEquipmentState();

    if (entry.kind === 'item') {
      return this.#getItemActionInfo();
    }

    if (entry.kind === 'armor') {
      return this.#getArmorActionInfo(state, entry);
    }

    if (!this.#canUseWeaponDamageType(entry)) {
      return {
        canAdd: true,
        canAddAndEquip: false,
        ...(entry.slot === 'secondary'
          ? { equipSlot: 'secondaryWeaponId' as const }
          : entry.doesNotOccupyWeaponSlot
            ? {}
            : { equipSlot: 'primaryWeaponId' as const }),
        note: 'A selected subclass with Spellcast is required to equip this weapon.',
      };
    }

    if (entry.slot === 'secondary') {
      return this.#getSecondaryWeaponActionInfo(state, entry, catalog);
    }

    return this.#getPrimaryWeaponActionInfo(state, entry);
  }

  #isTierEligible(entry: EquipmentCatalogEntry): boolean {
    return entry.tier === undefined || entry.tier <= this.#getCurrentTier();
  }

  #getCurrentTier(): number {
    return this.#levelingManager.getCurrentTier();
  }

  #canUseWeaponDamageType(entry: EquipmentCatalogEntry): boolean {
    return entry.kind !== 'weapon'
      || (entry.damageType !== 'magic' && entry.damageType !== 'physical-or-magic')
      || this.#hasSelectedSpellcastSubclass();
  }

  #hasSelectedSpellcastSubclass(): boolean {
    const classState = this.#classManager.getSnapshot();
    const activeSelections = [
      classState.primary.classId && classState.primary.subclassId
        ? { classId: classState.primary.classId, subclassId: classState.primary.subclassId }
        : null,
      classState.secondary.enabled && classState.secondary.classId && classState.secondary.subclassId
        ? { classId: classState.secondary.classId, subclassId: classState.secondary.subclassId }
        : null,
    ].filter((selection): selection is { classId: string; subclassId: string } => Boolean(selection));

    return activeSelections.some((selection) => this.#packManager.getClassPackReadModel().classes
      .find((entry) => entry.id === selection.classId)
      ?.subclasses.some((entry) => entry.id === selection.subclassId && entry.spellcastTraitId !== undefined));
  }

  #getItemActionInfo(): EquipmentActionInfo {
    return { canAdd: true, canAddAndEquip: false };
  }

  #getArmorActionInfo(
    state: CharacterEquipmentState,
    entry: EquipmentCatalogEntry,
  ): EquipmentActionInfo {
    return {
      canAdd: true,
      canAddAndEquip: true,
      equipSlot: 'armorId',
      ...(state.equipped.armorId && state.equipped.armorId !== entry.id
        ? { note: `Add and Equip will replace ${this.#getEntryTitle(state.equipped.armorId)} as armor.` }
        : {}),
    };
  }

  #getSecondaryWeaponActionInfo(
    state: CharacterEquipmentState,
    entry: EquipmentCatalogEntry,
    catalog: EquipmentCatalogSnapshot,
  ): EquipmentActionInfo {
    const primaryEntry = state.equipped.primaryWeaponId ? catalog.byId.get(state.equipped.primaryWeaponId) : null;

    if (primaryEntry && this.#isTwoHanded(primaryEntry)) {
      return {
        canAdd: true,
        canAddAndEquip: false,
        equipSlot: 'secondaryWeaponId',
        note: `Cannot equip a secondary weapon while ${primaryEntry.title} is a two-handed primary weapon.`,
      };
    }

    return {
      canAdd: true,
      canAddAndEquip: true,
      equipSlot: 'secondaryWeaponId',
      ...(state.equipped.secondaryWeaponId && state.equipped.secondaryWeaponId !== entry.id
        ? { note: `Add and Equip will replace ${this.#getEntryTitle(state.equipped.secondaryWeaponId)} as secondary weapon.` }
        : {}),
    };
  }

  #getPrimaryWeaponActionInfo(
    state: CharacterEquipmentState,
    entry: EquipmentCatalogEntry,
  ): EquipmentActionInfo {
    const willClearSecondary = this.#isTwoHanded(entry) && Boolean(state.equipped.secondaryWeaponId);
    const replacementNotes = [
      state.equipped.primaryWeaponId && state.equipped.primaryWeaponId !== entry.id
        ? `Add and Equip will replace ${this.#getEntryTitle(state.equipped.primaryWeaponId)} as primary weapon.`
        : null,
      willClearSecondary
        ? `Equipping a two-handed primary weapon will clear ${this.#getEntryTitle(state.equipped.secondaryWeaponId)} from secondary.`
        : null,
    ].filter((note): note is string => Boolean(note));

    return {
      canAdd: true,
      canAddAndEquip: true,
      equipSlot: 'primaryWeaponId',
      ...(replacementNotes.length > 0 ? { note: replacementNotes.join(' ') } : {}),
    };
  }

  getEquipmentPlayActionInfo(equipmentId: string): EquipmentPlayActionInfo {
    const normalizedId = normalizeOptionalId(equipmentId);

    if (!normalizedId) {
      return {
        playOnly: true,
        canUse: false,
        canActivate: false,
        canEquip: false,
        canUnequip: false,
        useReason: 'Choose a carried item from Summary / Sheet later.',
        activationReason: 'Choose an equipped or carried item from Summary / Sheet later.',
        equipReason: 'Choose a valid equipped slot from Summary / Sheet later.',
        unequipReason: 'Choose a currently equipped slot from Summary / Sheet later.',
      };
    }

    const state = this.getEquipmentState();
    const catalog = this.#getCatalogSnapshot();
    const entry = catalog.byId.get(normalizedId);
    const record = this.#getCatalogRecord(normalizedId, entry?.kind, entry?.source);
    const lockState = this.getEquipmentPlayEquipLockState();
    const equipSlot = this.#getRuntimeEquipSlot(entry);
    const isEquipped = this.#isEntryEquipped(state, normalizedId);
    const useInfo=this.#runtimeItemUseInfo(entry,state,normalizedId,record);
    const canActivate = this.#canActivateAtRuntime(state, normalizedId, entry, record);
    const equipInfo = this.#getRuntimeEquipActionState({
      state,
      catalog,
      entry,
      normalizedId,
      lockState,
      equipSlot,
      isEquipped,
    });

    return {
      playOnly: true,
      ...useInfo,
      canActivate,
      canEquip: equipInfo.canEquip,
      canUnequip: equipInfo.canUnequip,

      ...this.#readRuntimeActivationReason(canActivate, entry, record),
      ...(equipInfo.equipReason ? { equipReason: equipInfo.equipReason } : {}),
      ...(equipInfo.unequipReason ? { unequipReason: equipInfo.unequipReason } : {}),
    };
  }

  #getRuntimeEquipActionState(input: {
    state: CharacterEquipmentState;
    catalog: EquipmentCatalogSnapshot;
    entry: EquipmentCatalogEntry | undefined;
    normalizedId: string;
    lockState: EquipmentPlayEquipLockState;
    equipSlot: CharacterEquippedSlot | null;
    isEquipped: boolean;
  }): Pick<EquipmentPlayActionInfo, 'canEquip' | 'canUnequip' | 'equipReason' | 'unequipReason'> {
    if (!input.entry) {
      return this.#createRuntimeEquipBlockedState('This equipment entry is not in the active equipment catalog.');
    }

    if (!input.equipSlot) {
      return {
        canEquip: false,
        canUnequip: false,
        equipReason: 'Only weapons and armor will gain play equip toggles later.',
        unequipReason: 'Only equipped weapons and armor can be unequipped later.',
      };
    }

    return this.#getRuntimeSlottedEquipActionState({ ...input, entry: input.entry, equipSlot: input.equipSlot });
  }

  #getRuntimeSlottedEquipActionState(input: {
    state: CharacterEquipmentState;
    catalog: EquipmentCatalogSnapshot;
    entry: EquipmentCatalogEntry;
    normalizedId: string;
    lockState: EquipmentPlayEquipLockState;
    equipSlot: CharacterEquippedSlot;
    isEquipped: boolean;
  }): Pick<EquipmentPlayActionInfo, 'canEquip' | 'canUnequip' | 'equipReason' | 'unequipReason'> {
    const lockReason = input.lockState.lockedSlots[input.equipSlot];

    if (lockReason) {
      return this.#createRuntimeEquipBlockedState(lockReason);
    }

    if (!this.#isEntryAvailableForRuntime(input.state, input.normalizedId, input.entry)) {
      return {
        canEquip: false,
        canUnequip: false,
        equipReason: 'Add this gear to available equipment before using play equip toggles later.',
        unequipReason: input.isEquipped
          ? 'This equipped slot is not ready for play changes.'
          : 'This item is not currently equipped.',
      };
    }

    return this.#getRuntimeAvailableEquipActionState(input);
  }

  #getRuntimeAvailableEquipActionState(input: {
    state: CharacterEquipmentState;
    catalog: EquipmentCatalogSnapshot;
    entry: EquipmentCatalogEntry;
    equipSlot: CharacterEquippedSlot;
    isEquipped: boolean;
  }): Pick<EquipmentPlayActionInfo, 'canEquip' | 'canUnequip' | 'equipReason' | 'unequipReason'> {
    if (!input.isEquipped && !this.#canUseWeaponDamageType(input.entry)) {
      return {
        canEquip: false,
        canUnequip: false,
        equipReason: 'A selected subclass with Spellcast is required to equip this weapon.',
        unequipReason: 'This item is not currently equipped.',
      };
    }

    if (input.equipSlot === 'secondaryWeaponId') {
      const primaryEntry = input.state.equipped.primaryWeaponId
        ? input.catalog.byId.get(input.state.equipped.primaryWeaponId) ?? null
        : null;

      if (primaryEntry && this.#isTwoHanded(primaryEntry)) {
        return {
          canEquip: false,
          canUnequip: false,
          equipReason: `Cannot equip a secondary weapon while ${primaryEntry.title} is a two-handed primary weapon.`,
          unequipReason: input.isEquipped ? undefined : 'This item is not currently equipped.',
        };
      }
    }

    return {
      canEquip: true,
      canUnequip: input.isEquipped,
      equipReason: undefined,
      unequipReason: input.isEquipped ? undefined : 'This item is not currently equipped.',
    };
  }

  #createRuntimeEquipBlockedState(
    reason: string,
  ): Pick<EquipmentPlayActionInfo, 'canEquip' | 'canUnequip' | 'equipReason' | 'unequipReason'> {
    return {
      canEquip: false,
      canUnequip: false,
      equipReason: reason,
      unequipReason: reason,
    };
  }

  #runtimeItemUseInfo(entry:EquipmentCatalogEntry|undefined,state:CharacterEquipmentState,id:string,record:Record<string,unknown>|null):Pick<EquipmentPlayActionInfo,'canUse'|'useReason'> {
    const eligible=entry?.kind==='item'&&this.#getAvailableItemQuantity(state,id)>0&&this.#isRuntimeUsableItemRecord(record);
    if(!eligible)return {canUse:false,...this.#readRuntimeUseReason(false,entry,state,id)};
    const reason=this.#itemUseSafetyReason(record);return reason?{canUse:false,useReason:reason}:{canUse:true};
  }

  #manualItemPlan(plan:EnhancementEffectPlan):boolean {return plan.inspectionOnlyRecords.length>0||plan.itemUseRecords.length!==plan.records.length;}

  #itemUseSafetyReason(record:Record<string,unknown>|null):string|undefined {
    const actions = record?.runtimeActions;
    if (actions !== undefined && (!Array.isArray(actions) || actions.length > 0)) {
      return 'This item has player-managed actions. Review the complete rule; automatic use is unavailable.';
    }
    try {
      const plan = this.#enhancementManager.inspectEnhancementTemplateRecords(record?.enhancements);
      return this.#manualItemPlan(plan)
        ? 'This item has player-managed effects. Review the complete rule; automatic use is unavailable.'
        : undefined;
    } catch (error) {
      return error instanceof Error ? error.message : 'This item has invalid enhancement data.';
    }
  }

  #assertItemUsePlan(plan:EnhancementEffectPlan):void {if(this.#manualItemPlan(plan))throw new Error('Player-managed item effects require reviewing the complete rule; automatic use is unavailable.');}

  #readRuntimeUseReason(
    canUse: boolean,
    entry: EquipmentCatalogEntry | undefined,
    state: CharacterEquipmentState,
    normalizedId: string,
  ): Pick<EquipmentPlayActionInfo, 'useReason'> | {} {
    if (canUse) {
      return {};
    }

    return {
      useReason: entry?.kind !== 'item'
        ? 'Only carried consumables will be usable during play later.'
        : this.#getAvailableItemQuantity(state, normalizedId) <= 0
          ? 'Add this item to available inventory before using it during play.'
          : 'This item has no consumable or activated use in the active pack.',
    };
  }

  #readRuntimeActivationReason(
    canActivate: boolean,
    entry: EquipmentCatalogEntry | undefined,
    record: Record<string, unknown> | null,
  ): Pick<EquipmentPlayActionInfo, 'activationReason'> | {} {
    if (canActivate) {
      return {};
    }

    return {
      activationReason: !entry
        ? 'This equipment entry is not in the active pack catalog.'
        : !this.#hasTriggeredEnhancement(record)
          ? 'This equipment has no triggered play effect in the active pack.'
          : 'This equipment must be carried or equipped before activating it during play later.',
    };
  }

  getEquipmentPlayEquipLockState(): EquipmentPlayEquipLockState {
    const state = this.getEquipmentState();
    const lockEntries = Object.entries(this.#resolveEquipmentPlayEquipLocks(state) ?? {}).flatMap(([slot, reason]) => (
      typeof reason === 'string' && reason.trim().length > 0
        ? [[slot, reason.trim()] as const]
        : []
    ));

    return {
      lockedSlots: Object.fromEntries(lockEntries) as Partial<Record<CharacterEquippedSlot, string>>,
    };
  }

  getStartingItemsPackReadModel(selections: StartingItemSelections = {}): StartingItemsPackReadModel {
    const activePackData = this.#resolveActivePackData();
    const classId = this.characterManager.getClassState().primary.classId;
    const readModel = readStartingItemsPackReadModel(
      activePackData,
      classId,
      selections,
      this.getEquipmentState(),
    );

    if (!readModel.canAdd || !activePackData || !classId) {
      return readModel;
    }

    const entries = this.#readPrimaryClassStartingBundle(activePackData, classId, selections).entries;
    if (this.#areStartingEntriesTierEligible(entries)) {
      return readModel;
    }

    const message = 'One or more selected starting items are above the character\'s current tier.';
    return { ...readModel, canAdd: false, message, addButtonTitle: message };
  }

  getEquipmentModeContextReadModel(): EquipmentModeContextReadModel {
    const metadata = this.characterManager.getSnapshot().document.metadata;
    const primaryClassId = this.characterManager.getClassState().primary.classId;
    const startingItems = this.getStartingItemsPackReadModel();

    return {
      key: [
        metadata.createdAt,
        metadata.packId ?? '',
        metadata.name,
        primaryClassId ?? '',
      ].join('::'),
      defaultMode: startingItems.isAvailable && startingItems.hasEntries && !startingItems.alreadyAdded
        ? 'startingItems'
        : 'weapons',
    };
  }

  getEquippedArmorSlotReadModel(): EquipmentArmorSlotReadModel | null {
    const state = this.getEquipmentState();
    const armorId = state.equipped.armorId;
    const armor = armorId
      ? state.availableArmors.find((entry) => entry.armorId === armorId)
      : undefined;
    if (!armorId || !armor) {
      return null;
    }
    const maximumSlots = this.#readEffectiveArmorSlotMaximum();
    return {
      armorId,
      markedSlots: armor.markedSlots,
      maximumSlots,
      remainingSlots: Math.max(0, maximumSlots - armor.markedSlots),
    };
  }

  markEquippedArmorSlot(): CharacterEquipmentState {
    const maximum = this.#readEffectiveArmorSlotMaximum();
    return this.#updateEquippedArmorMarks((marked) => marked < maximum ? marked + 1 : marked);
  }

  unmarkEquippedArmorSlot(): CharacterEquipmentState {
    return this.#updateEquippedArmorMarks((marked) => Math.max(0, marked - 1));
  }

  repairEquippedArmorSlots(amount: number): CharacterEquipmentState {
    const repair = normalizeQuantity(amount);
    return repair > 0
      ? this.#updateEquippedArmorMarks((marked) => Math.max(0, marked - repair))
      : this.getEquipmentState();
  }

  repairAllEquippedArmorSlots(): CharacterEquipmentState {
    return this.#updateEquippedArmorMarks(() => 0);
  }

  #readEffectiveArmorSlotMaximum(): number {
    return normalizeQuantity(this.#derivedDataManager.getDerivedScalarValue(
      CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key,
      'primary',
    ));
  }

  #updateEquippedArmorMarks(update: (marked: number) => number): CharacterEquipmentState {
    return this.#commitEquipmentState((state) => {
      const armorId = state.equipped.armorId;
      if (!armorId) {
        return state;
      }
      return {
        ...state,
        availableArmors: state.availableArmors.map((armor) => armor.armorId === armorId
          ? { ...armor, markedSlots: normalizeQuantity(update(armor.markedSlots)) }
          : armor),
      };
    }, { reconcilePassiveEnhancements: false });
  }

  addSuggestedEquipment(equipmentId: string): CharacterEquipmentState {
    const normalizedId = normalizeOptionalId(equipmentId);

    if (!normalizedId) {
      return this.getEquipmentState();
    }

    const entry = this.getSuggestedEquipment().find((suggested) => suggested.id === normalizedId);

    if (!entry) {
      return this.getEquipmentState();
    }

    if (entry.kind === 'weapon') {
      return this.addWeaponToAvailable(entry.id);
    }

    if (entry.kind === 'armor') {
      return this.addArmorToAvailable(entry.id);
    }

    return this.addItemToAvailable(entry.id);
  }

  addWeaponToAvailable(weaponId: string, intent?: 'equip-if-empty'): CharacterEquipmentState {
    const normalizedId = normalizeOptionalId(weaponId);
    if (!normalizedId) {
      return this.getEquipmentState();
    }
    const catalog = this.#getCatalogSnapshot();
    const entry = catalog.byId.get(normalizedId);

    if (entry?.kind !== 'weapon' || !this.#isTierEligible(entry)) {
      return this.getEquipmentState();
    }

    return this.#commitEquipmentState((state) => {
      if (state.availableWeaponIds.includes(normalizedId)) {
        return state;
      }

      const acquired = { ...state, availableWeaponIds: uniqueStrings([...state.availableWeaponIds, normalizedId]) };
      return intent === 'equip-if-empty' ? this.#equipNewGearInEmptySlot(acquired, entry, catalog) : acquired;
    });
  }

  addArmorToAvailable(armorId: string, intent?: 'equip-if-empty'): CharacterEquipmentState {
    const normalizedId = normalizeOptionalId(armorId);
    if (!normalizedId) {
      return this.getEquipmentState();
    }
    const catalog = this.#getCatalogSnapshot();
    const entry = catalog.byId.get(normalizedId);

    if (entry?.kind !== 'armor' || !this.#isTierEligible(entry)) {
      return this.getEquipmentState();
    }

    return this.#commitEquipmentState((state) => {
      if (state.availableArmors.some((armor) => armor.armorId === normalizedId)) {
        return state;
      }

      const acquired = {
        ...state,
        availableArmors: [...state.availableArmors, { armorId: normalizedId, markedSlots: 0 }],
      };
      return intent === 'equip-if-empty' ? this.#equipNewGearInEmptySlot(acquired, entry, catalog) : acquired;
    });
  }

  addItemToAvailable(itemId: string, quantity: number = 1): CharacterEquipmentState {
    const normalizedId = normalizeOptionalId(itemId);
    const normalizedQuantity = normalizeQuantity(quantity);
    const entry = normalizedId ? this.#getCatalogSnapshot().byId.get(normalizedId) : undefined;

    if (
      !normalizedId
      || normalizedQuantity <= 0
      || entry?.kind !== 'item'
      || !this.#isTierEligible(entry)
    ) {
      return this.getEquipmentState();
    }

    return this.#commitEquipmentState((state) => {
      const existingItem = state.availableItems.find((item) => item.itemId === normalizedId);
      const availableItems = existingItem
        ? state.availableItems.map((item): CharacterEquipmentItem => (
          item.itemId === normalizedId
            ? { ...item, quantity: item.quantity + normalizedQuantity }
            : item
        ))
        : [...state.availableItems, { itemId: normalizedId, quantity: normalizedQuantity }];

      return {
        ...state,
        availableItems,
      };
    });
  }

  addPrimaryClassStartingItems(
    classId: string,
    selections: StartingItemSelections = {},
  ): CharacterEquipmentState {
    const normalizedClassId = normalizeOptionalId(classId);
    const activePackData = this.#resolveActivePackData();

    if (!normalizedClassId || !isRecord(activePackData)) {
      return this.getEquipmentState();
    }
    const startingReadModel = readStartingItemsPackReadModel(
      activePackData,
      normalizedClassId,
      selections,
    );
    if (!this.#canApplyStartingItems(startingReadModel)) {
      return this.getEquipmentState();
    }

    const bundle = this.#readPrimaryClassStartingBundle(activePackData, normalizedClassId, selections);
    if (!this.#areStartingEntriesTierEligible(bundle.entries)) {
      return this.getEquipmentState();
    }
    return this.#replaceStartingItemSet(bundle.entries, bundle.grants, {
      classId: normalizedClassId,
      setKey: createPrimaryClassStartingSetKey(normalizedClassId),
    });
  }

  #canApplyStartingItems(readModel: StartingItemsPackReadModel): boolean {
    return readModel.isAvailable
      && readModel.hasEntries
      && readModel.choices.every((choice) => choice.isValid);
  }

  #readPrimaryClassStartingBundle(
    activePackData: Record<string, unknown>,
    normalizedClassId: string,
    selections: StartingItemSelections,
  ): StartingEquipmentBundle {
    const classRecord = this.#findStartingItemsClassRecord(activePackData, normalizedClassId);
    const startingInventory = this.#readStartingInventoryRecord(classRecord);
    const suggestedLoadout = this.#readSuggestedLoadoutRecord(classRecord);
    const equipmentById = this.#readPackEquipmentIds(activePackData);

    const suggestedEntries: CharacterStartingEquipmentEntry[] = suggestedLoadout
      ? [
        { rawId: suggestedLoadout.primaryWeaponId, kind: 'weapon' as const, selectionSlot: 'primaryWeapon' },
        { rawId: suggestedLoadout.secondaryWeaponId, kind: 'weapon' as const, selectionSlot: 'secondaryWeapon' },
        { rawId: suggestedLoadout.armorId, kind: 'armor' as const, selectionSlot: 'armor' },
      ].flatMap((entry) => this.#readSuggestedStartingEquipmentEntry(entry, equipmentById, selections))
      : [];
    const takeEntries = Array.isArray(startingInventory?.take)
      ? startingInventory.take.flatMap(readStartingInventoryGrants)
      : [];
    const choiceEntries = Array.isArray(startingInventory?.choices)
      ? startingInventory.choices.flatMap((entry, index) => this.#readChoiceStartingGrants(entry, index, selections))
      : [];
    const grants = [...takeEntries, ...choiceEntries];
    const entries = [
      ...suggestedEntries,
      ...grants.flatMap((grant): CharacterStartingEquipmentEntry[] => grant.kind === 'item'
        ? [{ kind: 'item', equipmentId: grant.itemId, quantity: grant.quantity }]
        : []),
    ];
    return { entries, grants };
  }

  #findStartingItemsClassRecord(
    activePackData: Record<string, unknown>,
    normalizedClassId: string,
  ): Record<string, unknown> | null {
    const classRecord = Array.isArray(activePackData.classes)
      ? activePackData.classes.find((entry) => isRecord(entry) && readOptionalString(entry.id) === normalizedClassId)
      : null;

    return isRecord(classRecord) ? classRecord : null;
  }

  #readStartingInventoryRecord(classRecord: Record<string, unknown> | null): Record<string, unknown> | null {
    return isRecord(classRecord?.startingInventory) ? classRecord.startingInventory : null;
  }

  #readSuggestedLoadoutRecord(classRecord: Record<string, unknown> | null): Record<string, unknown> | null {
    return isRecord(classRecord?.suggestedLoadout) ? classRecord.suggestedLoadout : null;
  }

  #readPackEquipmentIds(activePackData: Record<string, unknown>): Set<string> {
    const equipmentById = new Set<string>();

    this.#addPackEquipmentIds(equipmentById, activePackData.weapons);
    this.#addPackEquipmentIds(equipmentById, activePackData.armors);
    this.#addPackEquipmentIds(equipmentById, activePackData.items);

    return equipmentById;
  }

  #addPackEquipmentIds(equipmentById: Set<string>, records: unknown): void {
    if (!Array.isArray(records)) {
      return;
    }

    for (const record of records) {
      if (!isRecord(record)) {
        continue;
      }

      const id = readOptionalString(record.id);
      if (id) {
        equipmentById.add(id);
      }
    }
  }

  #readSuggestedStartingEquipmentEntry(
    entry: {
      rawId: unknown;
      kind: CharacterStartingEquipmentEntry['kind'];
      selectionSlot: keyof StartingItemSelections;
    },
    equipmentById: Set<string>,
    selections: StartingItemSelections,
  ): CharacterStartingEquipmentEntry[] {
    const equipmentId = readOptionalString(entry.rawId);

    if (!equipmentId || !equipmentById.has(equipmentId)) {
      return [];
    }

    const selectionKey = createSuggestedGearSelectionKey(entry.selectionSlot, equipmentId);
    const hasStoredSelection = Object.prototype.hasOwnProperty.call(selections, selectionKey);
    const selected = hasStoredSelection
      ? (selections[selectionKey] ?? []).includes(equipmentId)
      : true;

    return selected ? [{ kind: entry.kind, equipmentId, quantity: 1 }] : [];
  }

  #readChoiceStartingGrants(
    entry: unknown,
    index: number,
    selections: StartingItemSelections,
  ): StartingItemGrant[] {
    if (!isRecord(entry)) {
      return [];
    }

    const rawId = readOptionalString(entry.id);
    const choiceId = rawId ?? `choice-${index + 1}`;
    const choose = typeof entry.choose === 'number' && Number.isFinite(entry.choose)
      ? Math.trunc(entry.choose)
      : 0;
    const options = Array.isArray(entry.options)
      ? entry.options.flatMap(readStartingInventoryGrants)
      : [];
    const selectedIds = getStartingItemSelectionForChoice(choiceId, choose, options, selections);
    const selectedOptions = options.filter((option) => selectedIds.has(getStartingGrantSelectionId(option)));

    return rawId && choose >= 1 && options.length >= choose && selectedOptions.length === choose
      ? selectedOptions
      : [];
  }

  hasStartingItemSet(setKey: string): boolean {
    const normalizedSetKey = normalizeOptionalId(setKey);

    if (!normalizedSetKey) {
      return false;
    }

    return (this.getEquipmentState().startingItemSets ?? []).some((entry) => entry.setKey === normalizedSetKey);
  }

  addStartingItems(
    entries: CharacterStartingEquipmentEntry[],
    startingSet?: Pick<CharacterStartingItemSetState, 'setKey' | 'classId'>,
  ): CharacterEquipmentState {
    const startingSetKey = startingSet ? normalizeOptionalId(startingSet.setKey) : undefined;
    const startingClassId = startingSet ? normalizeOptionalId(startingSet.classId) : undefined;

    if (startingSetKey && this.hasStartingItemSet(startingSetKey)) {
      return this.getEquipmentState();
    }

    const additions = entries.flatMap((entry) => this.#normalizeStartingEquipmentAddition(entry));

    if (additions.length === 0 || !this.#areStartingEntriesTierEligible(additions)) {
      return this.getEquipmentState();
    }

    return this.#commitEquipmentState((state) => this.#applyStartingEquipmentAdditions(
      state,
      additions,
      startingSetKey,
      startingClassId,
      [],
    ));
  }

  #replaceStartingItemSet(
    entries: CharacterStartingEquipmentEntry[],
    grants: StartingItemGrant[],
    startingSet: Pick<CharacterStartingItemSetState, 'setKey' | 'classId'>,
  ): CharacterEquipmentState {
    const startingSetKey = normalizeOptionalId(startingSet.setKey);
    const startingClassId = normalizeOptionalId(startingSet.classId);
    if (!startingSetKey || !startingClassId) {
      return this.getEquipmentState();
    }

    const currentState = this.getEquipmentState();
    const previousSet = (currentState.startingItemSets ?? []).find((entry) => entry.setKey === startingSetKey);
    if (this.#isUnchangedStartingItemSet(previousSet, entries, grants)) {
      return currentState;
    }
    const previousGold = this.#sumStartingGold(previousSet?.grants ?? []);
    const nextGold = this.#sumStartingGold(grants);
    this.#requireStartingGoldOwner(previousGold, nextGold);

    const additions = entries.flatMap((entry) => this.#normalizeStartingEquipmentAddition(entry));
    if (!this.#areStartingEntriesTierEligible(additions)) {
      return currentState;
    }
    const nextState = this.#commitEquipmentState((state) => {
      const withoutPreviousSet = this.#removeStartingItemSetByKey(state, startingSetKey);
      const added = this.#applyStartingEquipmentAdditions(
        withoutPreviousSet,
        additions,
        startingSetKey,
        startingClassId,
        grants,
      );
      const retained = previousSet ? this.#preserveRetainedStartingGear(state, added) : added;
      return this.#equipNewStartingGear(state, retained, additions);
    });

    this.#classFeatureManager?.replacePrimaryStartingGold(previousGold, nextGold);
    return nextState;
  }

  #isUnchangedStartingItemSet(
    previousSet: CharacterStartingItemSetState | undefined,
    entries: CharacterStartingEquipmentEntry[],
    grants: StartingItemGrant[],
  ): boolean {
    return Boolean(previousSet)
      && this.structuralEqual(previousSet?.entries ?? [], entries)
      && this.structuralEqual(previousSet?.grants ?? [], grants);
  }

  #preserveRetainedStartingGear(
    previous: CharacterEquipmentState,
    next: CharacterEquipmentState,
  ): CharacterEquipmentState {
    const previousArmors = new Map(previous.availableArmors.map((armor) => [armor.armorId, armor]));
    const nextWeaponIds = new Set(next.availableWeaponIds);
    const nextArmorIds = new Set(next.availableArmors.map((armor) => armor.armorId));
    const removedWeapons = new Set(previous.availableWeaponIds.filter((id) => !nextWeaponIds.has(id)));
    const removedArmors = new Set([...previousArmors.keys()].filter((id) => !nextArmorIds.has(id)));

    return {
      ...next,
      availableArmors: next.availableArmors.map((armor) => previousArmors.get(armor.armorId) ?? armor),
      equipped: this.#clearRemovedStartingEquipment(previous.equipped, removedWeapons, removedArmors),
    };
  }

  #equipNewStartingGear(
    previous: CharacterEquipmentState,
    next: CharacterEquipmentState,
    additions: CharacterStartingEquipmentEntry[],
  ): CharacterEquipmentState {
    const catalog = this.#getCatalogSnapshot();
    let state = next;
    for (const addition of additions) {
      if (addition.kind === 'item' || this.#equipmentKindRegistry[addition.kind].isAvailable(previous, addition.equipmentId)) {
        continue;
      }
      const entry = catalog.byId.get(addition.equipmentId);
      if (entry?.kind === addition.kind) {
        state = this.#equipNewGearInEmptySlot(state, entry, catalog);
      }
    }
    return state;
  }

  #requireStartingGoldOwner(previousGold: number, nextGold: number): void {
    if (Math.max(previousGold, nextGold) > 0 && !this.#classFeatureManager) {
      throw new Error('Starting gold grants require the character profile owner.');
    }
  }

  #sumStartingGold(grants: StartingItemGrant[]): number {
    return grants.reduce((total, grant) => total + (grant.kind === 'gold' ? grant.handfuls : 0), 0);
  }

  #normalizeStartingEquipmentAddition(
    entry: CharacterStartingEquipmentEntry,
  ): CharacterStartingEquipmentEntry[] {
    const equipmentId = normalizeOptionalId(entry.equipmentId);
    const quantity = normalizeQuantity(entry.quantity);

    return equipmentId && quantity > 0 ? [{ ...entry, equipmentId, quantity }] : [];
  }

  #areStartingEntriesTierEligible(entries: CharacterStartingEquipmentEntry[]): boolean {
    const catalog = this.#getCatalogSnapshot();
    return entries.every((entry) => {
      const catalogEntry = catalog.byId.get(entry.equipmentId);
      return !catalogEntry || this.#isTierEligible(catalogEntry);
    });
  }

  #applyStartingEquipmentAdditions(
    state: CharacterEquipmentState,
    additions: CharacterStartingEquipmentEntry[],
    startingSetKey: string | undefined,
    startingClassId: string | undefined,
    grants: StartingItemGrant[],
  ): CharacterEquipmentState {
    const accumulator = this.#createStartingEquipmentAdditionAccumulator(state);

    for (const addition of additions) {
      this.#addStartingEquipmentToAccumulator(addition, state, accumulator);
    }

    return {
      ...state,
      availableWeaponIds: uniqueStrings(accumulator.availableWeaponIds),
      availableArmors: this.#createStartingEquipmentArmors(state, accumulator.armorIds),
      availableItems: this.#createStartingEquipmentItems(state, accumulator),
      startingItemSets: this.#createStartingItemSets(
        state,
        accumulator.trackedEntries,
        grants,
        startingSetKey,
        startingClassId,
      ),
    };
  }

  #createStartingEquipmentAdditionAccumulator(
    state: CharacterEquipmentState,
  ): StartingEquipmentAdditionAccumulator {
    return {
      quantityByItemId: new Map(state.availableItems.map((item) => [item.itemId, item.quantity])),
      availableWeaponIds: [...state.availableWeaponIds],
      armorIds: state.availableArmors.map((armor) => armor.armorId),
      newItemIds: [],
      trackedEntries: [],
      trackedWeaponIds: new Set<string>(),
      trackedArmorIds: new Set<string>(),
    };
  }

  #addStartingEquipmentToAccumulator(
    addition: CharacterStartingEquipmentEntry,
    state: CharacterEquipmentState,
    accumulator: StartingEquipmentAdditionAccumulator,
  ): void {
    if (addition.kind === 'weapon') {
      this.#addStartingWeaponToAccumulator(addition, state, accumulator);
      return;
    }

    if (addition.kind === 'armor') {
      this.#addStartingArmorToAccumulator(addition, state, accumulator);
      return;
    }

    this.#addStartingItemToAccumulator(addition, accumulator);
  }

  #addStartingWeaponToAccumulator(
    addition: CharacterStartingEquipmentEntry,
    state: CharacterEquipmentState,
    accumulator: StartingEquipmentAdditionAccumulator,
  ): void {
    if (!state.availableWeaponIds.includes(addition.equipmentId) && !accumulator.trackedWeaponIds.has(addition.equipmentId)) {
      accumulator.trackedEntries.push(addition);
      accumulator.trackedWeaponIds.add(addition.equipmentId);
    }

    accumulator.availableWeaponIds.push(addition.equipmentId);
  }

  #addStartingArmorToAccumulator(
    addition: CharacterStartingEquipmentEntry,
    state: CharacterEquipmentState,
    accumulator: StartingEquipmentAdditionAccumulator,
  ): void {
    if (!state.availableArmors.some((armor) => armor.armorId === addition.equipmentId)
      && !accumulator.trackedArmorIds.has(addition.equipmentId)) {
      accumulator.trackedEntries.push(addition);
      accumulator.trackedArmorIds.add(addition.equipmentId);
    }

    accumulator.armorIds.push(addition.equipmentId);
  }

  #addStartingItemToAccumulator(
    addition: CharacterStartingEquipmentEntry,
    accumulator: StartingEquipmentAdditionAccumulator,
  ): void {
    accumulator.trackedEntries.push(addition);

    if (!accumulator.quantityByItemId.has(addition.equipmentId)) {
      accumulator.newItemIds.push(addition.equipmentId);
    }

    accumulator.quantityByItemId.set(
      addition.equipmentId,
      (accumulator.quantityByItemId.get(addition.equipmentId) ?? 0) + addition.quantity,
    );
  }

  #createStartingEquipmentItems(
    state: CharacterEquipmentState,
    accumulator: StartingEquipmentAdditionAccumulator,
  ): CharacterEquipmentItem[] {
    return [
      ...state.availableItems.map((item) => ({
        ...item,
        quantity: accumulator.quantityByItemId.get(item.itemId) ?? item.quantity,
      })),
      ...accumulator.newItemIds.map((itemId) => ({
        itemId,
        quantity: accumulator.quantityByItemId.get(itemId) ?? 0,
      })),
    ];
  }

  #createStartingEquipmentArmors(
    state: CharacterEquipmentState,
    armorIds: string[],
  ): CharacterEquipmentState['availableArmors'] {
    const existing = new Map(state.availableArmors.map((armor) => [armor.armorId, armor]));
    return uniqueStrings(armorIds).map((armorId) => (
      existing.get(armorId) ?? { armorId, markedSlots: 0 }
    ));
  }

  #createStartingItemSets(
    state: CharacterEquipmentState,
    trackedEntries: CharacterStartingEquipmentEntry[],
    grants: StartingItemGrant[],
    startingSetKey: string | undefined,
    startingClassId: string | undefined,
  ): CharacterStartingItemSetState[] | undefined {
    return startingSetKey && startingClassId
      ? [
        ...(state.startingItemSets ?? []),
        {
          setKey: startingSetKey,
          classId: startingClassId,
          addedAt: new Date().toISOString(),
          ...(trackedEntries.length > 0 ? { entries: trackedEntries } : {}),
          ...(grants.length > 0 ? { grants } : {}),
        },
      ]
      : state.startingItemSets;
  }

  removePrimaryClassStartingItemSets(classId: string): CharacterEquipmentState {
    const normalizedClassId = normalizeOptionalId(classId);

    if (!normalizedClassId) {
      return this.getEquipmentState();
    }

    const currentState = this.getEquipmentState();
    const previousGold = this.#sumStartingGold(
      (currentState.startingItemSets ?? [])
        .filter((entry) => entry.classId === normalizedClassId)
        .flatMap((entry) => entry.grants ?? []),
    );
    const nextState = this.#commitEquipmentState((state) => this.#removeStartingItemSetsForClass(state, normalizedClassId));
    this.#classFeatureManager?.replacePrimaryStartingGold(previousGold, 0);
    return nextState;
  }

  #removeStartingItemSetByKey(
    state: CharacterEquipmentState,
    setKey: string,
  ): CharacterEquipmentState {
    return this.#removeStartingItemSets(state, (entry) => entry.setKey === setKey);
  }

  #removeStartingItemSetsForClass(
    state: CharacterEquipmentState,
    normalizedClassId: string,
  ): CharacterEquipmentState {
    return this.#removeStartingItemSets(state, (entry) => entry.classId === normalizedClassId);
  }

  #removeStartingItemSets(
    state: CharacterEquipmentState,
    shouldRemove: (entry: CharacterStartingItemSetState) => boolean,
  ): CharacterEquipmentState {
    const startingItemSets = state.startingItemSets ?? [];
    const setsToRemove = startingItemSets.filter(shouldRemove);

    if (setsToRemove.length === 0) {
      return state;
    }

    const retainedSets = startingItemSets.filter((entry) => !shouldRemove(entry));
    const entriesToRemove = setsToRemove.flatMap((entry) => entry.entries ?? []);
    const retainedEntries = retainedSets.flatMap((entry) => entry.entries ?? []);
    const weaponIdsToRemove = this.#readStartingEquipmentIdsToRemove(entriesToRemove, retainedEntries, 'weapon');
    const armorIdsToRemove = this.#readStartingEquipmentIdsToRemove(entriesToRemove, retainedEntries, 'armor');

    return {
      ...state,
      availableWeaponIds: state.availableWeaponIds.filter((id) => !weaponIdsToRemove.has(id)),
      availableArmors: state.availableArmors.filter((armor) => !armorIdsToRemove.has(armor.armorId)),
      availableItems: this.#removeStartingItemQuantities(state.availableItems, entriesToRemove),
      equipped: this.#clearRemovedStartingEquipment(state.equipped, weaponIdsToRemove, armorIdsToRemove),
      ...(retainedSets.length > 0 ? { startingItemSets: retainedSets } : { startingItemSets: undefined }),
    };
  }

  #readStartingEquipmentIdsToRemove(
    entriesToRemove: CharacterStartingEquipmentEntry[],
    retainedEntries: CharacterStartingEquipmentEntry[],
    kind: 'weapon' | 'armor',
  ): Set<string> {
    const retainedIds = new Set(
      retainedEntries.filter((entry) => entry.kind === kind).map((entry) => entry.equipmentId),
    );

    return new Set(
      entriesToRemove
        .filter((entry) => entry.kind === kind && !retainedIds.has(entry.equipmentId))
        .map((entry) => entry.equipmentId),
    );
  }

  #removeStartingItemQuantities(
    availableItems: CharacterEquipmentItem[],
    entriesToRemove: CharacterStartingEquipmentEntry[],
  ): CharacterEquipmentItem[] {
    const itemQuantitiesToRemove = this.#sumStartingItemQuantities(entriesToRemove);

    return availableItems.flatMap((item): CharacterEquipmentItem[] => {
      const nextQuantity = item.quantity - (itemQuantitiesToRemove.get(item.itemId) ?? 0);
      return nextQuantity > 0 ? [{ ...item, quantity: nextQuantity }] : [];
    });
  }

  #sumStartingItemQuantities(entriesToRemove: CharacterStartingEquipmentEntry[]): Map<string, number> {
    const itemQuantitiesToRemove = new Map<string, number>();

    for (const entry of entriesToRemove) {
      if (entry.kind === 'item') {
        itemQuantitiesToRemove.set(
          entry.equipmentId,
          (itemQuantitiesToRemove.get(entry.equipmentId) ?? 0) + entry.quantity,
        );
      }
    }

    return itemQuantitiesToRemove;
  }

  #clearRemovedStartingEquipment(
    equipped: CharacterEquippedState,
    weaponIdsToRemove: Set<string>,
    armorIdsToRemove: Set<string>,
  ): CharacterEquippedState {
    return {
      ...equipped,
      ...(equipped.primaryWeaponId && weaponIdsToRemove.has(equipped.primaryWeaponId) ? { primaryWeaponId: undefined } : {}),
      ...(equipped.secondaryWeaponId && weaponIdsToRemove.has(equipped.secondaryWeaponId) ? { secondaryWeaponId: undefined } : {}),
      ...(equipped.armorId && armorIdsToRemove.has(equipped.armorId) ? { armorId: undefined } : {}),
      activeNonSlotWeaponIds: equipped.activeNonSlotWeaponIds.filter((id) => !weaponIdsToRemove.has(id)),
    };
  }

  removeWeaponFromAvailable(weaponId: string): CharacterEquipmentState {
    const normalizedId = normalizeOptionalId(weaponId);

    if (!normalizedId) {
      return this.getEquipmentState();
    }

    return this.#commitEquipmentState((state) => ({
      ...state,
      availableWeaponIds: state.availableWeaponIds.filter((id) => id !== normalizedId),
      equipped: {
        ...state.equipped,
        ...(state.equipped.primaryWeaponId === normalizedId ? { primaryWeaponId: undefined } : {}),
        ...(state.equipped.secondaryWeaponId === normalizedId ? { secondaryWeaponId: undefined } : {}),
        activeNonSlotWeaponIds: state.equipped.activeNonSlotWeaponIds.filter((id) => id !== normalizedId),
      },
    }));
  }

  removeArmorFromAvailable(armorId: string): CharacterEquipmentState {
    const normalizedId = normalizeOptionalId(armorId);

    if (!normalizedId) {
      return this.getEquipmentState();
    }

    return this.#commitEquipmentState((state) => ({
      ...state,
      availableArmors: state.availableArmors.filter((armor) => armor.armorId !== normalizedId),
      equipped: {
        ...state.equipped,
        ...(state.equipped.armorId === normalizedId ? { armorId: undefined } : {}),
      },
    }));
  }

  removeItemFromAvailable(itemId: string): CharacterEquipmentState {
    const normalizedId = normalizeOptionalId(itemId);

    if (!normalizedId) {
      return this.getEquipmentState();
    }

    return this.#commitEquipmentState((state) => ({
      ...state,
      availableItems: state.availableItems.filter((item) => item.itemId !== normalizedId),
    }));
  }

  removeDeletedCustomEquipmentReferences(
    kind: 'weapon' | 'armor' | 'item',
    equipmentId: string,
  ): CharacterEquipmentState {
    const normalizedId = normalizeOptionalId(equipmentId);

    if (!normalizedId) {
      return this.getEquipmentState();
    }

    return this.#commitEquipmentState((state) => {
      return this.#equipmentKindRegistry[kind].removeReferences(state, normalizedId);
    });
  }

  setEquippedPrimaryWeapon(weaponId: string): CharacterEquipmentState {
    return this.#setEquippedWeapon('primaryWeaponId', weaponId);
  }

  setEquippedSecondaryWeapon(weaponId: string): CharacterEquipmentState {
    return this.#setEquippedWeapon('secondaryWeaponId', weaponId);
  }

  setEquippedArmor(armorId: string): CharacterEquipmentState {
    const normalizedId = normalizeOptionalId(armorId);

    return this.#commitEquipmentState((state) => {
      const { armorId: _armorId, ...equippedWithoutArmor } = state.equipped;

      if (!normalizedId) {
        return {
          ...state,
          equipped: equippedWithoutArmor,
        };
      }

      const catalogEntry = this.#getCatalogSnapshot().byId.get(normalizedId);

      const isAlreadyAvailable = state.availableArmors.some((armor) => armor.armorId === normalizedId);
      if (catalogEntry?.kind !== 'armor' || (!isAlreadyAvailable && !this.#isTierEligible(catalogEntry))) {
        return state;
      }

      return {
        ...state,
        availableArmors: state.availableArmors.some((armor) => armor.armorId === normalizedId)
          ? state.availableArmors
          : [...state.availableArmors, { armorId: normalizedId, markedSlots: 0 }],
        equipped: {
          ...state.equipped,
          armorId: normalizedId,
        },
      };
    });
  }

  addAndEquipCatalogEntry(equipmentId: string): CharacterEquipmentState {
    const normalizedId = normalizeOptionalId(equipmentId);

    if (!normalizedId) {
      return this.getEquipmentState();
    }

    const actionInfo = this.getEquipmentActionInfo(normalizedId);

    if (!actionInfo.canAdd) {
      return this.getEquipmentState();
    }

    if (!actionInfo.canAddAndEquip) {
      return this.#addCatalogEntryToAvailable(normalizedId);
    }

    const equipActions: Partial<Record<CharacterEquippedSlot, () => CharacterEquipmentState>> = {
      primaryWeaponId: () => this.setEquippedPrimaryWeapon(normalizedId),
      secondaryWeaponId: () => this.setEquippedSecondaryWeapon(normalizedId),
      armorId: () => this.setEquippedArmor(normalizedId),
    };

    return actionInfo.equipSlot
      ? equipActions[actionInfo.equipSlot]?.() ?? this.#addCatalogEntryToAvailable(normalizedId)
      : this.#addCatalogEntryToAvailable(normalizedId);
  }

  useItemInPlay(input: string | EquipmentPlayActionInput): CharacterEquipmentState {
    const context = this.#requireRuntimeActionContext(input, 'Equipment Play consumable use');
    if (!context.actionInfo.canUse) {
      throw new Error(context.actionInfo.useReason ?? 'Equipment Play consumable use is not available for this item.');
    }

    const enhancements = this.#readRuntimeItemUseEnhancements(context.equipmentId);
    const plan = this.#enhancementManager.inspectEnhancementTemplateRecords(enhancements);
    this.#assertItemUsePlan(plan);
    const diceRequestInput = this.#createDiceResultRequestInput(context.equipmentId, plan);
    this.#prevalidateRuntimeItemUseResources(plan);
    if (diceRequestInput) {
      this.#requireDiceResolutionManager().createDiceResultRequest(diceRequestInput);
      return this.getEquipmentState();
    }

    const contributionPlan = this.#createRuntimeItemUseContributionPlan(context.equipmentId, plan);
    const snapshot = this.#createRuntimeItemUseSnapshot(context.equipmentId);

    try {
      this.#applyFixedRuntimeItemUseEffects(plan);
      this.#applyRuntimeItemUseContributions(context.equipmentId, contributionPlan);
      return this.#consumeRuntimeItem(context.equipmentId);
    } catch (error) {
      this.#restoreRuntimeItemUseSnapshot(context.equipmentId, snapshot);
      throw error;
    }
  }

  completeItemUseDiceResult(requestId: string, result: number): CharacterEquipmentState {
    const pendingRequest = this.#requireDiceResolutionManager().getPendingDiceResultRequest();
    if (!pendingRequest || pendingRequest.id !== requestId || pendingRequest.sourceKind !== RUNTIME_EQUIPMENT_DICE_SOURCE_KIND) {
      throw new Error('Equipment Play dice-result request is not owned by Equipment.');
    }

    const context = this.#requireRuntimeActionContext(pendingRequest.sourceId, 'Equipment Play consumable dice-result completion');
    if (!context.actionInfo.canUse) {
      throw new Error(context.actionInfo.useReason ?? 'Equipment Play consumable dice-result completion is not available for this item.');
    }

    const resolutionManager = this.#requireDiceResolutionManager();
    const completion = resolutionManager.validateDiceResultCompletion(requestId, result);
    const target = this.#requireDiceResultTarget(completion.request.target);
    const plan = this.#enhancementManager.inspectEnhancementTemplateRecords(
      this.#readRuntimeItemUseEnhancements(completion.request.sourceId),
    );
    this.#assertItemUsePlan(plan);
    this.#prevalidateRuntimeItemUseResources(plan);
    this.#prevalidateRuntimeResourceTarget(target);
    const contributionPlan = this.#createRuntimeItemUseContributionPlan(completion.request.sourceId, plan);
    const snapshot = this.#createRuntimeItemUseSnapshot(completion.request.sourceId);
    try {
      this.#applyFixedRuntimeItemUseEffects(plan);
      this.#applyRuntimeItemUseDiceResult(
        target,
        completion.request.operation,
        completion.result + (completion.request.fixedModifier ?? 0),
      );
      this.#applyRuntimeItemUseContributions(completion.request.sourceId, contributionPlan);
      const next = this.#consumeRuntimeItem(completion.request.sourceId);
      resolutionManager.completeDiceResultRequest(requestId, result);
      return next;
    } catch (error) {
      this.#restoreRuntimeItemUseSnapshot(completion.request.sourceId, snapshot);
      throw error;
    }
  }

  activateItemInPlay(input: string | EquipmentPlayActionInput): CharacterEquipmentState {
    return this.useItemInPlay(input);
  }

  #requireRuntimeActionContext(
    input: string | EquipmentPlayActionInput,
    actionLabel: string,
  ): {
    equipmentId: string;
    actionInfo: EquipmentPlayActionInfo;
  } {
    const normalized = this.#normalizeRuntimeActionInput(input);

    if (!normalized) {
      throw new Error(`${actionLabel} is not available for this equipment.`);
    }

    return {
      equipmentId: normalized.equipmentId,
      actionInfo: this.getEquipmentPlayActionInfo(normalized.equipmentId),
    };
  }

  #normalizeRuntimeActionInput(input: string | EquipmentPlayActionInput): EquipmentPlayActionInput | null {
    if (typeof input === 'string') {
      const equipmentId = normalizeOptionalId(input);
      return equipmentId ? { equipmentId } : null;
    }

    const equipmentId = normalizeOptionalId(input.equipmentId);
    const profileId = input.profileId ? normalizeOptionalId(input.profileId) : undefined;

    return equipmentId
      ? {
        equipmentId,
        ...(profileId ? { profileId } : {}),
        ...(typeof input.rollDie === 'function' ? { rollDie: input.rollDie } : {}),
      }
      : null;
  }

  #createRuntimeItemUseContributionPlan(
    equipmentId: string,
    plan: EnhancementEffectPlan,
  ): RuntimeItemUseContributionPlan {
    const triggeredRecords = plan.itemUseRecords.flatMap((enhancement) => this.#normalizeRuntimeModifierRecord(enhancement));
    const previous = this.#enhancementManager.getContributionsBySource(
      RUNTIME_EQUIPMENT_DICE_SOURCE_KIND,
      equipmentId,
    ).filter(isScalarEnhancementContribution);
    const next = triggeredRecords.length === 0 ? [] : this.#enhancementManager
      .createContributionsFromEnhancementRecords(
        triggeredRecords,
        {
          sourceKind: RUNTIME_EQUIPMENT_DICE_SOURCE_KIND,
          sourceId: equipmentId,
          profileId: 'primary',
          sourceSystem: EQUIPMENT_PASSIVE_SOURCE_SYSTEM,
          equipmentId,
        },
      )
      .filter(isScalarEnhancementContribution);
    return { previous, next };
  }

  #applyRuntimeItemUseContributions(
    equipmentId: string,
    plan: RuntimeItemUseContributionPlan,
  ): void {
    if (plan.next.length === 0) return;
    this.#enhancementManager.reconcileSourceContributions({
      sourceKind: RUNTIME_EQUIPMENT_DICE_SOURCE_KIND,
      sourceId: equipmentId,
      contributions: plan.next,
    });
  }

  #createRuntimeItemUseSnapshot(equipmentId: string): RuntimeItemUseSnapshot {
    return {
      equipment: this.getEquipmentState(),
      playState: this.#classFeatureManager?.getPrimaryProfilePlayState() ?? null,
      contributions: this.#enhancementManager.getContributionsBySource(
        RUNTIME_EQUIPMENT_DICE_SOURCE_KIND,
        equipmentId,
      ).filter(isScalarEnhancementContribution),
    };
  }

  #restoreRuntimeItemUseSnapshot(equipmentId: string, snapshot: RuntimeItemUseSnapshot): void {
    if (snapshot.playState && this.#classFeatureManager) {
      const current = this.#classFeatureManager.getPrimaryProfilePlayState();
      for (const counter of ['markedHitPoints', 'markedStress', 'hope'] as const) {
        if (current[counter] !== snapshot.playState[counter]) {
          this.#classFeatureManager.updateProfileCounter('primary', counter, snapshot.playState[counter]);
        }
      }
    }
    if (JSON.stringify(this.getEquipmentState()) !== JSON.stringify(snapshot.equipment)) {
      this.#commitEquipmentState(() => snapshot.equipment);
    }
    this.#enhancementManager.reconcileSourceContributions({
      sourceKind: RUNTIME_EQUIPMENT_DICE_SOURCE_KIND,
      sourceId: equipmentId,
      contributions: snapshot.contributions,
    });
  }

  #prevalidateRuntimeItemUseResources(plan: EnhancementEffectPlan): void {
    for (const { effect } of plan.resourceChanges) {
      this.#prevalidateRuntimeResourceTarget(this.#requireDiceResultTarget(effect.target));
    }
  }

  #prevalidateRuntimeResourceTarget(target: ResourceChangeTarget): void {
    if (target !== 'resource.current_armor_slots' && !this.#classFeatureManager) {
      throw new Error('Equipment Play dice-result target is not supported.');
    }
  }

  #applyFixedRuntimeItemUseEffects(plan: EnhancementEffectPlan): void {
    for (const { effect } of plan.resourceChanges) {
      if (effect.amount.kind === 'fixed') {
        this.#applyRuntimeItemUseResourceResult(effect.target, effect.operation, effect.amount.value);
      }
    }
  }

  #normalizeRuntimeModifierRecord(value:ItemUseEnhancementTemplateRecord):EnhancementTemplateRecord[] {
    const effects=value.effects.filter(effect=>effect.type==='modifier');if(!effects.length||!value.duration)return [];
    return [{id:value.id,...(value.name?{name:value.name}:{}),...(value.sourceText?{sourceText:value.sourceText}:{}),profile:value.profile??{scope:'primary'},duration:{kind:value.duration.kind==='until_next_rest'?'until_short_rest':value.duration.kind},effects}];
  }

  #readRuntimeItemUseEnhancements(equipmentId: string): unknown[] {
    const catalog = this.#getCatalogSnapshot();
    const entry = catalog.byId.get(equipmentId);
    const record = this.#getCatalogRecord(equipmentId, entry?.kind, entry?.source);

    return Array.isArray(record?.enhancements) ? [...record.enhancements] : [];
  }

  #createDiceResultRequestInput(
    equipmentId: string,
    plan: EnhancementEffectPlan,
  ): DiceResultRequestInput | null {
    for (const { effect } of plan.resourceChanges) {
      if (effect.amount.kind !== 'dice') continue;
      const actionLabel = `Use ${this.#getEntryTitle(equipmentId)}`;
      return {
        sourceKind: RUNTIME_EQUIPMENT_DICE_SOURCE_KIND,
        sourceId: equipmentId,
        actionLabel,
        target: effect.target,
        operation: effect.operation,
        diceAmount: effect.amount,
        displayText: `${actionLabel}: roll ${this.#formatDiceAmount(effect.amount)}, then enter the d${effect.amount.dieSize} result.`,
      };
    }

    return null;
  }

  #requireDiceResultTarget(target: unknown): ResourceChangeTarget {
    if (
      typeof target !== 'string'
      || (target !== 'resource.current_armor_slots'
        && !RUNTIME_EQUIPMENT_DICE_COUNTERS[target as ResourceChangeTarget])
    ) {
      throw new Error('Equipment Play dice-result target is not supported.');
    }

    return target as ResourceChangeTarget;
  }

  #formatDiceAmount(amount: DiceEnhancementAmount): string {
    return `${amount.count}d${amount.dieSize}`;
  }

  #applyRuntimeItemUseDiceResult(
    target: ResourceChangeTarget,
    operation: ScalarEnhancementOperation,
    value: number,
  ): void {
    this.#applyRuntimeItemUseResourceResult(target, operation, value);
  }

  #applyRuntimeItemUseResourceResult(
    target: ResourceChangeTarget,
    operation: ScalarEnhancementOperation,
    value: number,
  ): void {
    const normalizedValue = normalizeQuantity(value);
    if (target === 'resource.current_armor_slots') {
      if (operation === 'subtract') {
        this.repairEquippedArmorSlots(normalizedValue);
      } else {
        for (let index = 0; index < normalizedValue; index += 1) {
          this.markEquippedArmorSlot();
        }
      }
      return;
    }
    const rule = RUNTIME_EQUIPMENT_DICE_COUNTERS[target];
    if (!rule || !this.#classFeatureManager) {
      throw new Error('Equipment Play dice-result target is not supported.');
    }

    const playState = this.#classFeatureManager.getPrimaryProfilePlayState();
    const delta = rule.operationDeltas[operation];
    if (delta === undefined) {
      throw new Error('Equipment Play dice-result operation is not supported.');
    }
    const nextValue = Math.max(0, playState[rule.counter] + (normalizedValue * delta));
    this.#classFeatureManager.updateProfileCounter('primary', rule.counter, nextValue);
  }

  #requireDiceResolutionManager(): IDiceResolutionManager {
    if (!this.#diceResolutionManager) {
      throw new Error('Equipment Play dice-result resolution is not available.');
    }

    return this.#diceResolutionManager;
  }

  #consumeRuntimeItem(itemId: string): CharacterEquipmentState {
    return this.decrementItemQuantityInPlay(itemId);
  }

  equipWeaponInPlay(weaponId: string): CharacterEquipmentState {
    const normalizedId = normalizeOptionalId(weaponId);

    if (!normalizedId) {
      return this.getEquipmentState();
    }

    const catalogEntry = this.#getCatalogSnapshot().byId.get(normalizedId);

    if (
      catalogEntry?.kind !== 'weapon'
      || !this.getEquipmentState().availableWeaponIds.includes(normalizedId)
      || !this.#canUseWeaponDamageType(catalogEntry)
    ) {
      return this.getEquipmentState();
    }

    const equipSlot = this.#getRuntimeEquipSlot(catalogEntry);
    const lockReason = equipSlot ? this.getEquipmentPlayEquipLockState().lockedSlots[equipSlot] : undefined;
    if (lockReason) {
      throw new Error(lockReason);
    }

    return catalogEntry.doesNotOccupyWeaponSlot
      ? this.#setActiveNonSlotWeapon(normalizedId, true)
      : this.#setEquippedWeapon(catalogEntry.slot === 'secondary' ? 'secondaryWeaponId' : 'primaryWeaponId', normalizedId);
  }

  unequipWeaponInPlay(weaponId: string): CharacterEquipmentState {
    const normalizedId = normalizeOptionalId(weaponId);

    if (!normalizedId) {
      return this.getEquipmentState();
    }

    const slot = this.#getRuntimeWeaponActiveSlot(this.getEquipmentState(), normalizedId);
    const lockReason = slot ? this.getEquipmentPlayEquipLockState().lockedSlots[slot] : undefined;
    if (lockReason) {
      throw new Error(lockReason);
    }

    return this.#commitEquipmentState((state) => this.#unequipRuntimeWeapon(state, normalizedId));
  }

  equipArmorInPlay(armorId: string): CharacterEquipmentState {
    const normalizedId = normalizeOptionalId(armorId);

    if (!normalizedId || !this.getEquipmentState().availableArmors.some((armor) => armor.armorId === normalizedId)) {
      return this.getEquipmentState();
    }

    const lockReason = this.getEquipmentPlayEquipLockState().lockedSlots.armorId;
    if (lockReason) {
      throw new Error(lockReason);
    }

    return this.setEquippedArmor(normalizedId);
  }

  unequipArmorInPlay(): CharacterEquipmentState {
    const lockReason = this.getEquipmentPlayEquipLockState().lockedSlots.armorId;
    if (lockReason) {
      throw new Error(lockReason);
    }

    return this.setEquippedArmor('');
  }

  removeWeaponInPlay(weaponId: string): CharacterEquipmentState {
    const normalizedId = normalizeOptionalId(weaponId);

    if (!normalizedId || this.#isWeaponActive(this.getEquipmentState(), normalizedId)) {
      return this.getEquipmentState();
    }

    return this.removeWeaponFromAvailable(normalizedId);
  }

  removeArmorInPlay(armorId: string): CharacterEquipmentState {
    const normalizedId = normalizeOptionalId(armorId);

    if (!normalizedId || this.getEquipmentState().equipped.armorId === normalizedId) {
      return this.getEquipmentState();
    }

    return this.removeArmorFromAvailable(normalizedId);
  }

  incrementItemQuantityInPlay(itemId: string): CharacterEquipmentState {
    const normalizedId = normalizeOptionalId(itemId);

    if (!normalizedId || !this.#hasAcquiredItem(this.getEquipmentState(), normalizedId)) {
      return this.getEquipmentState();
    }

    return this.#adjustRuntimeItemQuantity(normalizedId, 1);
  }

  decrementItemQuantityInPlay(itemId: string): CharacterEquipmentState {
    const normalizedId = normalizeOptionalId(itemId);

    if (!normalizedId || !this.#hasAcquiredItem(this.getEquipmentState(), normalizedId)) {
      return this.getEquipmentState();
    }

    return this.#adjustRuntimeItemQuantity(normalizedId, -1);
  }

  removeItemInPlay(itemId: string): CharacterEquipmentState {
    return this.removeItemFromAvailable(itemId);
  }

  #setActiveNonSlotWeapon(weaponId: string, active: boolean): CharacterEquipmentState {
    return this.#commitEquipmentState((state) => ({
      ...state,
      equipped: {
        ...state.equipped,
        activeNonSlotWeaponIds: active
          ? uniqueStrings([...state.equipped.activeNonSlotWeaponIds, weaponId])
          : state.equipped.activeNonSlotWeaponIds.filter((id) => id !== weaponId),
      },
    }));
  }

  #unequipRuntimeWeapon(state: CharacterEquipmentState, weaponId: string): CharacterEquipmentState {
    let equipped: CharacterEquippedState = state.equipped;

    if (equipped.primaryWeaponId === weaponId) {
      const { primaryWeaponId: _primaryWeaponId, ...withoutPrimary } = equipped;
      equipped = withoutPrimary;
    }

    if (equipped.secondaryWeaponId === weaponId) {
      const { secondaryWeaponId: _secondaryWeaponId, ...withoutSecondary } = equipped;
      equipped = withoutSecondary;
    }

    return {
      ...state,
      equipped: {
        ...equipped,
        activeNonSlotWeaponIds: equipped.activeNonSlotWeaponIds.filter((id) => id !== weaponId),
      },
    };
  }

  #hasAcquiredItem(state: CharacterEquipmentState, itemId: string): boolean {
    return state.availableItems.some((item) => item.itemId === itemId);
  }

  #adjustRuntimeItemQuantity(itemId: string, amount: number): CharacterEquipmentState {
    return this.#commitEquipmentState((state) => ({
      ...state,
      availableItems: state.availableItems.map((item): CharacterEquipmentItem => (
        item.itemId === itemId
          ? { ...item, quantity: Math.max(0, item.quantity + amount) }
          : item
      )),
    }));
  }

  equipItemInPlay(equipmentId: string): CharacterEquipmentState {
    const normalizedId = normalizeOptionalId(equipmentId);
    const entry = normalizedId ? this.#getCatalogSnapshot().byId.get(normalizedId) : undefined;

    if (entry?.kind === 'armor') {
      return this.equipArmorInPlay(normalizedId ?? '');
    }

    return this.equipWeaponInPlay(equipmentId);
  }

  unequipItemInPlay(slot: CharacterEquippedSlot): CharacterEquipmentState {
    const lockReason = this.getEquipmentPlayEquipLockState().lockedSlots[slot];

    if (lockReason) {
      throw new Error(lockReason);
    }

    const equippedId = this.getEquipmentState().equipped[slot];

    if (!equippedId) {
      throw new Error('No equipped item is present in that slot.');
    }

    return slot === 'armorId'
      ? this.unequipArmorInPlay()
      : this.unequipWeaponInPlay(equippedId);
  }

  #setEquippedWeapon(slot: 'primaryWeaponId' | 'secondaryWeaponId', weaponId: string): CharacterEquipmentState {
    const normalizedId = normalizeOptionalId(weaponId);

    return this.#commitEquipmentState((state) => this.#applyEquippedWeapon(state, slot, normalizedId));
  }

  #applyEquippedWeapon(
    state: CharacterEquipmentState,
    slot: 'primaryWeaponId' | 'secondaryWeaponId',
    normalizedId: string | undefined,
  ): CharacterEquipmentState {
    const { [slot]: _clearedWeaponId, ...equippedWithoutSlot } = state.equipped;

    if (!normalizedId) {
      return { ...state, equipped: equippedWithoutSlot };
    }

    const catalog = this.#getCatalogSnapshot();
    const catalogEntry = catalog.byId.get(normalizedId);

    const isAlreadyAvailable = state.availableWeaponIds.includes(normalizedId);
    if (
      catalogEntry?.kind !== 'weapon'
      || (!isAlreadyAvailable && !this.#isTierEligible(catalogEntry))
      || !this.#canEquipWeaponInSlot(state, slot, catalogEntry, catalog)
    ) {
      return state;
    }

    return this.#createEquippedWeaponState(state, slot, normalizedId, catalogEntry);
  }

  #canEquipWeaponInSlot(
    state: CharacterEquipmentState,
    slot: 'primaryWeaponId' | 'secondaryWeaponId',
    catalogEntry: EquipmentCatalogEntry,
    catalog: EquipmentCatalogSnapshot,
  ): boolean {
    if (catalogEntry.doesNotOccupyWeaponSlot || !this.#canUseWeaponDamageType(catalogEntry)) {
      return false;
    }

    if (slot === 'primaryWeaponId') {
      return catalogEntry.slot !== 'secondary';
    }

    return this.#canEquipSecondaryWeapon(state, catalogEntry, catalog);
  }

  #equipNewGearInEmptySlot(
    state: CharacterEquipmentState,
    entry: EquipmentCatalogEntry,
    catalog: EquipmentCatalogSnapshot,
  ): CharacterEquipmentState {
    if (entry.kind === 'armor') {
      return state.equipped.armorId
        ? state
        : { ...state, equipped: { ...state.equipped, armorId: entry.id } };
    }

    const slot = entry.slot === 'secondary' ? 'secondaryWeaponId' : 'primaryWeaponId';
    return this.#canAutoEquipWeapon(state, slot, entry, catalog)
      ? { ...state, equipped: { ...state.equipped, [slot]: entry.id } }
      : state;
  }

  #canAutoEquipWeapon(
    state: CharacterEquipmentState,
    slot: 'primaryWeaponId' | 'secondaryWeaponId',
    entry: EquipmentCatalogEntry,
    catalog: EquipmentCatalogSnapshot,
  ): boolean {
    return !state.equipped[slot]
      && this.#canEquipWeaponInSlot(state, slot, entry, catalog)
      && !(slot === 'primaryWeaponId' && state.equipped.secondaryWeaponId && this.#isTwoHanded(entry));
  }

  #canEquipSecondaryWeapon(
    state: CharacterEquipmentState,
    catalogEntry: EquipmentCatalogEntry,
    catalog: EquipmentCatalogSnapshot,
  ): boolean {
    const primaryEntry = state.equipped.primaryWeaponId ? catalog.byId.get(state.equipped.primaryWeaponId) : null;
    return catalogEntry.slot === 'secondary' && !(primaryEntry && this.#isTwoHanded(primaryEntry));
  }

  #createEquippedWeaponState(
    state: CharacterEquipmentState,
    slot: 'primaryWeaponId' | 'secondaryWeaponId',
    normalizedId: string,
    catalogEntry: EquipmentCatalogEntry,
  ): CharacterEquipmentState {
    const nextEquipped = {
      ...state.equipped,
      [slot]: normalizedId,
    };

    return {
      ...state,
      availableWeaponIds: uniqueStrings([...state.availableWeaponIds, normalizedId]),
      equipped: this.#clearSecondaryForTwoHandedPrimary(slot, catalogEntry, nextEquipped),
    };
  }

  #clearSecondaryForTwoHandedPrimary(
    slot: 'primaryWeaponId' | 'secondaryWeaponId',
    catalogEntry: EquipmentCatalogEntry,
    equipped: CharacterEquippedState,
  ): CharacterEquippedState {
    if (slot !== 'primaryWeaponId' || !this.#isTwoHanded(catalogEntry)) {
      return equipped;
    }

    const { secondaryWeaponId: _secondaryWeaponId, ...withoutSecondary } = equipped;
    return withoutSecondary;
  }

  #addCatalogEntryToAvailable(equipmentId: string): CharacterEquipmentState {
    const entry = this.#getCatalogSnapshot().byId.get(equipmentId);

    return entry ? this.#addAvailableByKind(entry.kind, entry.id) : this.getEquipmentState();
  }

  #addAvailableByKind(kind: EquipmentCatalogEntry['kind'], equipmentId: string): CharacterEquipmentState {
    const addActions: Record<EquipmentCatalogEntry['kind'], () => CharacterEquipmentState> = {
      weapon: () => this.addWeaponToAvailable(equipmentId),
      armor: () => this.addArmorToAvailable(equipmentId),
      item: () => this.addItemToAvailable(equipmentId),
    };

    return addActions[kind]();
  }

  #getEntryTitle(equipmentId: string | undefined): string {
    if (!equipmentId) {
      return 'the current item';
    }

    return this.#getCatalogSnapshot().byId.get(equipmentId)?.title ?? humanizeLabel(equipmentId);
  }

  #isTwoHanded(entry: EquipmentCatalogEntry): boolean {
    return entry.tableMeta.hands?.toLowerCase() === 'two handed'
      || entry.tableMeta.hands?.toLowerCase() === 'two-handed'
      || entry.tableMeta.burden?.toLowerCase() === 'two-handed';
  }

  #getRuntimeEquipSlot(entry: EquipmentCatalogEntry | null | undefined): CharacterEquippedSlot | null {
    return entry ? this.#equipmentKindRegistry[entry.kind].runtimeEquipSlot(entry) : null;
  }

  #isEntryAvailableForRuntime(
    state: CharacterEquipmentState,
    equipmentId: string,
    entry: EquipmentCatalogEntry,
  ): boolean {
    return this.#equipmentKindRegistry[entry.kind].isAvailable(state, equipmentId);
  }

  #isEntryEquipped(state: CharacterEquipmentState, equipmentId: string): boolean {
    return state.equipped.primaryWeaponId === equipmentId
      || state.equipped.secondaryWeaponId === equipmentId
      || state.equipped.armorId === equipmentId
      || state.equipped.activeNonSlotWeaponIds.includes(equipmentId);
  }

  #isWeaponActive(state: CharacterEquipmentState, equipmentId: string): boolean {
    return state.equipped.primaryWeaponId === equipmentId
      || state.equipped.secondaryWeaponId === equipmentId
      || state.equipped.activeNonSlotWeaponIds.includes(equipmentId);
  }

  #getRuntimeWeaponActiveSlot(
    state: CharacterEquipmentState,
    equipmentId: string,
  ): 'primaryWeaponId' | 'secondaryWeaponId' | null {
    if (state.equipped.primaryWeaponId === equipmentId) {
      return 'primaryWeaponId';
    }

    if (state.equipped.secondaryWeaponId === equipmentId) {
      return 'secondaryWeaponId';
    }

    return null;
  }

  #getAvailableItemQuantity(state: CharacterEquipmentState, equipmentId: string): number {
    return state.availableItems.find((item) => item.itemId === equipmentId)?.quantity ?? 0;
  }

  #canActivateAtRuntime(
    state: CharacterEquipmentState,
    equipmentId: string,
    entry: EquipmentCatalogEntry | undefined,
    record: Record<string, unknown> | null,
  ): boolean {
    if (!entry || !this.#hasTriggeredEnhancement(record)) {
      return false;
    }

    if (entry.kind === 'item') {
      return this.#getAvailableItemQuantity(state, equipmentId) > 0;
    }

    return this.#isEntryEquipped(state, equipmentId);
  }

  #isConsumableRecord(record: Record<string, unknown> | null): boolean {
    return readOptionalString(record?.itemType) === 'consumable';
  }

  #isRuntimeUsableItemRecord(record: Record<string, unknown> | null): boolean {
    return this.#isConsumableRecord(record) || this.#hasTriggeredEnhancement(record);
  }

  #hasTriggeredEnhancement(record: Record<string, unknown> | null): boolean {
    return Array.isArray(record?.enhancements)
      && record.enhancements.some((entry) => isRecord(entry) && isRecord(entry.trigger));
  }

  #getCatalogRecord(
    equipmentId: string,
    kind: EquipmentCatalogEntry['kind'] | undefined,
    source: EquipmentCatalogEntry['source'] | undefined,
  ): Record<string, unknown> | null {
    const collection = source === 'custom'
      ? this.#getCustomCatalogCollection(kind)
      : this.#getPackCatalogCollection(kind);

    if (!Array.isArray(collection)) {
      return null;
    }

    const record = collection.find((entry) => isRecord(entry) && readOptionalString(entry.id) === equipmentId);
    return isRecord(record) ? record : null;
  }

  #getPackCatalogCollection(kind: EquipmentCatalogEntry['kind'] | undefined): unknown {
    const activePackData = this.#resolveActivePackData();

    if (!activePackData) {
      return null;
    }

    return kind ? activePackData[this.#equipmentKindRegistry[kind].packCollectionKey] : null;
  }

  #getCustomCatalogCollection(kind: EquipmentCatalogEntry['kind'] | undefined): unknown {
    return kind ? this.#equipmentKindRegistry[kind].customCollection() : null;
  }

  #commitEquipmentState(
    applyValue: (currentState: CharacterEquipmentState) => CharacterEquipmentState,
    options: EquipmentCommitOptions = {},
  ): CharacterEquipmentState {
    const previousReconcileSetting = this.#reconcilePassiveEnhancementsAfterCommit;
    this.#reconcilePassiveEnhancementsAfterCommit = options.reconcilePassiveEnhancements !== false;

    try {
      return this.commitSliceValueIfChanged(applyValue(this.getEquipmentState()));
    } finally {
      this.#reconcilePassiveEnhancementsAfterCommit = previousReconcileSetting;
    }
  }

  protected override afterSliceCommit(committedSlice: CharacterEquipmentState): void {
    if (this.#reconcilePassiveEnhancementsAfterCommit) {
      this.#reconcilePassiveEquipmentContributions(committedSlice);
    }
  }

  #reconcilePassiveEquipmentContributions(state: CharacterEquipmentState): void {
    if (this.#isReconcilingPassiveEquipment || !this.#resolveActivePackData()) return;
    this.#isReconcilingPassiveEquipment = true;
    try {
      const sources = this.#getPassiveEquipmentSources(this.#getEffectiveEquipment(state).state);
      this.#enhancementManager.reconcileSourceContributionBatches(
        { sourceKind: 'equipment', sourceSystem: EQUIPMENT_PASSIVE_SOURCE_SYSTEM },
        sources.map((source) => ({ sourceKind: 'equipment', sourceId: source.id,
          contributions: this.#createPassiveContributionsFromSource(source) })),
      );
    } finally {
      this.#isReconcilingPassiveEquipment = false;
    }
  }

  #getPassiveEquipmentSources(state: CharacterEquipmentState): PassiveEquipmentSource[] {
    const sources: PassiveEquipmentSource[] = [];
    const catalog = this.#getCatalogSnapshot();
    const addSource = (kind: EquipmentCatalogEntry['kind'], equipmentId: string | undefined): void => {
      if (!equipmentId) {
        return;
      }

      const entry = catalog.byId.get(equipmentId);

      if (!entry || entry.kind !== kind) {
        return;
      }

      const record = this.#getCatalogRecord(equipmentId, entry.kind, entry.source);
      const id = isRecord(record) ? readOptionalString(record.id) : null;
      const title = isRecord(record) ? readOptionalString(record.name) : null;
      if (!isRecord(record) || !id || !title) {
        return;
      }

      sources.push({ id, title, kind, record });
    };

    addSource('weapon', state.equipped.primaryWeaponId);
    addSource('weapon', state.equipped.secondaryWeaponId);
    addSource('armor', state.equipped.armorId);

    for (const item of state.availableItems) {
      if (item.quantity > 0) {
        addSource('item', item.itemId);
      }
    }

    return sources;
  }

  #createPassiveContributionsFromSource(source: PassiveEquipmentSource) {
    const records = [
      ...this.#createEquippedArmorBaseEnhancementRecords(source),
      ...this.#readPassiveEnhancementRecords(source),
    ];
    return this.#enhancementManager
      .createContributionsFromEnhancementRecords(
        records,
        {
          sourceKind: 'equipment',
          sourceId: source.id,
          profileId: 'primary',
          sourceSystem: EQUIPMENT_PASSIVE_SOURCE_SYSTEM,
          equipmentId: source.id,
        },
      )
      .filter(isScalarEnhancementContribution);
  }

  #readPassiveEnhancementRecords(source:PassiveEquipmentSource):EnhancementTemplateRecord[] {
    const expectedDuration=source.kind==='item'?'while_carried':'while_equipped';
    const plan=this.#enhancementManager.inspectEnhancementTemplateRecords(source.record.enhancements);
    return plan.scalarRecords.filter(record=>record.duration.kind===expectedDuration&&(!record.profile||record.profile.scope==='primary')).map(record=>({...record,profile:record.profile??{scope:'primary'},duration:{kind:'until_removed'}}));
  }

  #createEquippedArmorBaseEnhancementRecords(
    source: PassiveEquipmentSource,
  ): Record<string, unknown>[] {
    if (source.kind !== 'armor') {
      return [];
    }
    const thresholds = isRecord(source.record.baseThresholds) ? source.record.baseThresholds : {};
    return [
      this.#createArmorSetEnhancement(
        'base-armor-score',
        CharacterScalarDefinition.COMBAT_ARMOR_SCORE.key,
        source.record.armorScore,
      ),
      this.#createArmorSetEnhancement(
        'base-major-threshold',
        CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key,
        thresholds.major,
      ),
      this.#createArmorSetEnhancement(
        'base-severe-threshold',
        CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD.key,
        thresholds.severe,
      ),
      this.#createArmorSetEnhancement(
        'base-max-armor-slots',
        CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key,
        source.record.armorSlots,
      ),
    ].flatMap((entry) => entry ? [{ ...entry, profile: { scope: 'primary' } }] : []);
  }

  #createArmorSetEnhancement(
    id: string,
    target: Parameters<IDerivedDataManager['getDerivedScalarValue']>[0],
    value: unknown,
  ): Record<string, unknown> | null {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return null;
    }
    return {
      id,
      duration: { kind: 'until_removed' },
      effects: [{
        type: 'modifier',
        target,
        operation: 'set',
        amount: { kind: 'fixed', value },
      }],
    };
  }

  #getCatalogSnapshot(): EquipmentCatalogSnapshot {
    const activePackData = this.#resolveActivePackData();
    const customContentKey = JSON.stringify(this.characterManager.getCustomContent());
    const selectedClassIdsKey = JSON.stringify(this.#getSelectedClassIds());

    if (
      this.#catalogCache
      && this.#catalogCache.activePackData === activePackData
      && this.#catalogCache.customContentKey === customContentKey
      && this.#catalogCache.selectedClassIdsKey === selectedClassIdsKey
    ) {
      return this.#catalogCache.snapshot;
    }

    const primaryWeapons: EquipmentCatalogEntry[] = [];
    const secondaryWeapons: EquipmentCatalogEntry[] = [];
    const armors: EquipmentCatalogEntry[] = [];
    const items: EquipmentCatalogEntry[] = [];
    const suggested: EquipmentCatalogEntry[] = [];
    const byId = new Map<string, EquipmentCatalogEntry>();

    const classNameById = createClassNameLookup(activePackData);
    this.#addPackCatalogEntries(activePackData, classNameById, {
      primaryWeapons,
      secondaryWeapons,
      armors,
      items,
      byId,
    });
    this.#addCustomCatalogEntries(classNameById, {
      primaryWeapons,
      secondaryWeapons,
      armors,
      items,
      byId,
    });

    if (activePackData) {
      for (const suggestedEntry of this.#readSuggestedEquipment(activePackData, byId)) {
        suggested.push(suggestedEntry);
      }
    }

    const snapshot = {
      primaryWeapons,
      secondaryWeapons,
      armors,
      items,
      suggested,
      byId,
    };

    this.#catalogCache = {
      activePackData,
      customContentKey,
      selectedClassIdsKey,
      snapshot,
    };

    return snapshot;
  }

  #addPackCatalogEntries(
    activePackData: Record<string, unknown> | null,
    classNameById: Map<string, string>,
    collections: Pick<EquipmentCatalogSnapshot, 'primaryWeapons' | 'secondaryWeapons' | 'armors' | 'items' | 'byId'>,
  ): void {
    this.#addWeaponCatalogRecords(this.#readPackRecords(activePackData, 'weapons'), classNameById, 'pack', collections);
    this.#addCatalogRecords('armor', this.#readPackRecords(activePackData, 'armors'), classNameById, 'pack', collections.armors, collections.byId);
    this.#addCatalogRecords('item', this.#readPackRecords(activePackData, 'items'), classNameById, 'pack', collections.items, collections.byId);
  }

  #addCustomCatalogEntries(
    classNameById: Map<string, string>,
    collections: Pick<EquipmentCatalogSnapshot, 'primaryWeapons' | 'secondaryWeapons' | 'armors' | 'items' | 'byId'>,
  ): void {
    this.#addWeaponCatalogRecords(this.characterManager.getCustomWeapons(), classNameById, 'custom', collections);
    this.#addCatalogRecords('armor', this.characterManager.getCustomArmor(), classNameById, 'custom', collections.armors, collections.byId);
    this.#addCatalogRecords('item', this.characterManager.getCustomItems(), classNameById, 'custom', collections.items, collections.byId);
  }

  #readPackRecords(activePackData: Record<string, unknown> | null, key: string): unknown[] {
    const records = activePackData?.[key];
    return Array.isArray(records) ? records : [];
  }

  #addWeaponCatalogRecords(
    records: unknown[],
    classNameById: Map<string, string>,
    source: EquipmentCatalogEntry['source'],
    collections: Pick<EquipmentCatalogSnapshot, 'primaryWeapons' | 'secondaryWeapons' | 'byId'>,
  ): void {
    for (const record of records) {
      if (!isRecord(record)) {
        continue;
      }

      const slot = readOptionalString(record.slot);
      this.#addCatalogEntry(
        createEquipmentCatalogEntry('weapon', record, classNameById, source),
        slot === 'secondary' ? collections.secondaryWeapons : collections.primaryWeapons,
        collections.byId,
      );
    }
  }

  #addCatalogRecords(
    kind: EquipmentCatalogEntry['kind'],
    records: unknown[],
    classNameById: Map<string, string>,
    source: EquipmentCatalogEntry['source'],
    collection: EquipmentCatalogEntry[],
    byId: Map<string, EquipmentCatalogEntry>,
  ): void {
    for (const record of records) {
      if (isRecord(record)) {
        this.#addCatalogEntry(createEquipmentCatalogEntry(kind, record, classNameById, source), collection, byId);
      }
    }
  }

  #addCatalogEntry(
    entry: EquipmentCatalogEntry | null,
    collection: EquipmentCatalogEntry[],
    byId: Map<string, EquipmentCatalogEntry>,
  ): void {
    if (!entry) {
      return;
    }

    collection.push(entry);

    if (!byId.has(entry.id)) {
      byId.set(entry.id, entry);
    }
  }

  #readSuggestedEquipment(
    activePackData: Record<string, unknown>,
    byId: Map<string, EquipmentCatalogEntry>,
  ): EquipmentCatalogEntry[] {
    if (!Array.isArray(activePackData.classes)) {
      return [];
    }

    const classIds = this.#getSelectedClassIds();
    const suggested: EquipmentCatalogEntry[] = [];
    const seen = new Set<string>();

    for (const classId of classIds) {
      const classRecord = activePackData.classes.find((entry) => isRecord(entry) && readOptionalString(entry.id) === classId);
      const loadout = isRecord(classRecord) && isRecord(classRecord.suggestedLoadout)
        ? classRecord.suggestedLoadout
        : null;

      if (!loadout) {
        continue;
      }

      this.#addSuggestedLoadoutEntry(suggested, seen, byId, loadout.primaryWeaponId, 'primaryWeapon');
      this.#addSuggestedLoadoutEntry(suggested, seen, byId, loadout.secondaryWeaponId, 'secondaryWeapon');
      this.#addSuggestedLoadoutEntry(suggested, seen, byId, loadout.armorId, 'armor');
    }

    return suggested;
  }

  #addSuggestedLoadoutEntry(
    suggested: EquipmentCatalogEntry[],
    seen: Set<string>,
    byId: Map<string, EquipmentCatalogEntry>,
    rawId: unknown,
    suggestedSlot: EquipmentCatalogSuggestedSlot,
  ): void {
    const id = readOptionalString(rawId);

    if (!id) {
      return;
    }

    const seenKey = `${suggestedSlot}:${id}`;

    if (seen.has(seenKey)) {
      return;
    }

    const source = byId.get(id);

    if (!source) {
      return;
    }

    seen.add(seenKey);
    suggested.push({
      ...source,
      suggestedSlot,
    });
  }

  #getSelectedClassIds(): string[] {
    const classState = this.characterManager.getClassState();
    return [
      classState.primary.classId,
      classState.secondary.enabled ? classState.secondary.classId : undefined,
    ].filter((entry): entry is string => typeof entry === 'string' && entry.length > 0);
  }
}
