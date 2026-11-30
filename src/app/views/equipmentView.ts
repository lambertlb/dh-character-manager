import type {
  AppManagers,
  AppView,
  CharacterStartingEquipmentEntry,
  EquipmentCatalogEntry,
  StartingItemsPackReadModel as StartingItemsPanelModel,
  StartingItemsPackReadModelChoice as StartingItemsPanelChoice,
  StartingItemsPackReadModelOption as StartingItemsPanelOption,
  StartingItemsPackReadModelSuggestedGearOption as StartingItemsPanelSuggestedGearOption,
} from '../types';
import { buildEquipmentDetailModel, hasDetailModelContent } from './detailManagers';

import {
  compareEquipmentValues,
  createAppInfoPanelContentFromDetailModel,
  createEquipmentTableCell,
  createFilterControl,
  createInfoControl,
  getEquipmentDetailInfoDisplay,
  createNumberStepper,
  createSharedInput,
  createSharedTable,
  createSharedTableRow,
  findElementsByClassName,
  humanizeLabel,
  markBuildCompletionTarget,
  setEquipmentTableRowSelected,
} from './shared';

interface EquipmentViewEntry {
  id: string;
  kind: 'weapon' | 'armor' | 'item';
  source?: 'pack' | 'custom';
  section: 'selected' | 'suggested' | 'primary' | 'secondary' | 'armor' | 'items';
  title: string;
  subtitle: string;
  summary: string;
  detailLines: string[];
  featureLines: string[];
  enhancementLines?: string[];
  enhancementDetailLines?: string[];
  tableMeta: Record<string, string>;
}

interface EquipmentViewCatalog {
  primaryWeapons: EquipmentViewEntry[];
  secondaryWeapons: EquipmentViewEntry[];
  armors: EquipmentViewEntry[];
  items: EquipmentViewEntry[];
  suggested: EquipmentViewEntry[];
  byId: Map<string, EquipmentViewEntry>;
}

type EquipmentCatalogCategory = 'weapons' | 'armor' | 'items';
type EquipmentMode = 'startingItems' | EquipmentCatalogCategory;
type EquipmentCatalogSortDirection = 'asc' | 'desc';
type EquipmentCatalogSortKey =
  | 'title'
  | 'category'
  | 'tier'
  | 'damageAmount'
  | 'damageType'
  | 'range'
  | 'hands'
  | 'trait'
  | 'armorScore'
  | 'armorSlots'
  | 'thresholds'
  | 'type'
  | 'description'
  | 'feature';

interface EquipmentCatalogFilterState {
  search: string;
  source?: string;
  tier?: string;
  trait?: string;
  range?: string;
  damageType?: string;
  burden?: string;
  itemType?: string;
}

interface EquipmentCatalogSortState {
  key: EquipmentCatalogSortKey;
  direction: EquipmentCatalogSortDirection;
}

interface EquipmentCatalogSessionState {
  category: EquipmentMode;
  contextKey: string;
  search: string;
  filters: Record<EquipmentCatalogCategory, EquipmentCatalogFilterState>;
  sort: Partial<Record<EquipmentCatalogCategory, EquipmentCatalogSortState>>;
  selectedEntryIds: Record<EquipmentCatalogCategory, string | undefined>;
  scrollTops?: Partial<Record<EquipmentCatalogCategory, number>>;
  amount: number;
  startingItemSelections: Record<string, string[]>;
}

interface EquipmentTableColumn {
  label: string;
  sortKey?: EquipmentCatalogSortKey;
}

type EquipmentSortValueReader = (category: EquipmentCatalogCategory, entry: EquipmentViewEntry) => string;
type EquipmentFilterMatcher = (entry: EquipmentViewEntry, filters: EquipmentCatalogFilterState) => boolean;
type EquipmentRowCellFactory = (entry: EquipmentViewEntry) => HTMLTableCellElement[];

function isStartingItemsModeVisible(model: StartingItemsPanelModel): boolean {
  return model.isAvailable && model.hasEntries && !model.alreadyAdded;
}

function toEquipmentViewEntry(entry: EquipmentCatalogEntry): EquipmentViewEntry {
  return {
    ...entry,
    section: entry.kind === 'armor'
      ? 'armor'
      : entry.kind === 'item'
        ? 'items'
        : entry.slot === 'secondary'
          ? 'secondary'
          : 'primary',
  };
}

function readEquipmentViewCatalogFromManagers(managers: AppManagers): EquipmentViewCatalog {
  const primaryWeapons = managers.equipmentManager.getPrimaryWeaponCatalog().map(toEquipmentViewEntry);
  const secondaryWeapons = managers.equipmentManager.getSecondaryWeaponCatalog().map(toEquipmentViewEntry);
  const armors = managers.equipmentManager.getArmorCatalog().map(toEquipmentViewEntry);
  const items = managers.equipmentManager.getItemCatalog().map(toEquipmentViewEntry);
  const suggested = managers.equipmentManager.getSuggestedEquipment().map((entry) => ({
    ...toEquipmentViewEntry(entry),
    section: 'suggested' as const,
    subtitle: entry.kind === 'armor' ? 'Suggested armor' : `Suggested ${entry.subtitle.toLowerCase()}`,
  }));
  const byId = new Map<string, EquipmentViewEntry>();

  for (const entry of [...primaryWeapons, ...secondaryWeapons, ...armors, ...items, ...suggested]) {
    if (!byId.has(entry.id)) {
      byId.set(entry.id, entry);
    }
  }

  return {
    primaryWeapons,
    secondaryWeapons,
    armors,
    items,
    suggested,
    byId,
  };
}

export function resolveEquipmentMode(selectedMode: EquipmentMode, startingItemsModel: StartingItemsPanelModel): EquipmentMode {
  return selectedMode === 'startingItems' && !isStartingItemsModeVisible(startingItemsModel)
    ? 'weapons'
    : selectedMode;
}

export function resolveEquipmentModeForContextChange(
  selectedMode: EquipmentMode,
  previousContextKey: string,
  nextContextKey: string,
  startingItemsModel: StartingItemsPanelModel,
): EquipmentMode {
  const fallbackMode = resolveEquipmentMode(selectedMode, startingItemsModel);

  if (
    previousContextKey !== nextContextKey
    && isStartingItemsModeVisible(startingItemsModel)
  ) {
    return 'startingItems';
  }

  return fallbackMode;
}

export function getEquipmentModeOptions(startingItemsModel: StartingItemsPanelModel): Array<{ value: EquipmentMode; label: string }> {
  const options: Array<{ value: EquipmentMode; label: string }> = [
    { value: 'weapons', label: 'Weapons' },
    { value: 'armor', label: 'Armor' },
    { value: 'items', label: 'Items' },
  ];

  return isStartingItemsModeVisible(startingItemsModel)
    ? [{ value: 'startingItems', label: 'Starting Items' }, ...options]
    : options;
}

export function updateStartingSuggestedGearSelection(
  currentSelections: Record<string, string[]>,
  model: StartingItemsPanelModel,
  selectionKey: string,
  equipmentId: string,
  checked: boolean,
): Record<string, string[]> {
  const option = model.suggestedGear.find((entry) => entry.selectionKey === selectionKey && entry.equipmentId === equipmentId);

  if (!option) {
    return { ...currentSelections };
  }

  return {
    ...currentSelections,
    [option.selectionKey]: checked ? [option.equipmentId] : [],
  };
}

export function updateStartingItemChoiceSelection(
  currentSelections: Record<string, string[]>,
  model: StartingItemsPanelModel,
  choiceId: string,
  optionId: string,
  checked: boolean,
): Record<string, string[]> {
  const choice = model.choices.find((entry) => entry.id === choiceId);

  if (!choice || !choice.options.some((option) => option.selectionId === optionId)) {
    return { ...currentSelections };
  }

  const currentIds = choice.options
    .filter((option) => option.selected)
    .map((option) => option.selectionId);
  const nextIds = checked
    ? [...currentIds.filter((entry) => entry !== optionId), optionId]
    : currentIds.filter((entry) => entry !== optionId);
  const enforcedIds = checked && nextIds.length > choice.choose
    ? nextIds.slice(nextIds.length - choice.choose)
    : nextIds;

  return {
    ...currentSelections,
    [choice.id]: enforcedIds,
  };
}

export function readSelectedStartingItemEntries(model: StartingItemsPanelModel): CharacterStartingEquipmentEntry[] {
  return [
    ...model.suggestedGear.filter((option) => option.selected),
  ].map((option) => ({
    kind: option.kind,
    equipmentId: option.equipmentId,
    quantity: option.quantity,
  })).concat([
    ...model.take.filter((option) => option.selected),
    ...model.choices.flatMap((choice) => choice.options.filter((option) => option.selected)),
  ].flatMap((option) => option.grant.kind === 'item'
    ? [{ kind: 'item' as const, equipmentId: option.grant.itemId, quantity: option.grant.quantity }]
    : []));
}

function createEquipmentEmptyState(message: string): HTMLElement {
  const empty = document.createElement('p');
  empty.className = 'class-empty-message';
  empty.textContent = message;
  return empty;
}

function createEquipmentModeSelect(
  selectedMode: EquipmentMode,
  options: Array<{ value: EquipmentMode; label: string }>,
  onChange: (mode: EquipmentMode) => void,
): HTMLElement {
  const select = document.createElement('select');
  select.className = 'class-selector-input equipment-category-select';
  select.setAttribute('aria-label', 'Equipment Mode');

  for (const optionData of options) {
    const option = document.createElement('option');
    option.value = optionData.value;
    option.textContent = optionData.label;
    select.append(option);
  }

  select.value = selectedMode;
  select.addEventListener('change', () => {
    onChange(select.value as EquipmentMode);
  });

  return select;
}

function createEquipmentTextSearch(
  value: string,
  onChange: (value: string) => void,
): HTMLElement {
  return createFilterControl({
    kind: 'search',
    label: 'Search',
    value,
    placeholder: 'Name or text',
    datasetRole: 'equipment-search-input',
    fieldClassName: 'equipment-toolbar-field equipment-toolbar-field-search',
    labelClassName: 'class-selector-label',
    inputClassName: 'class-selector-input equipment-search-input',
    onChange,
  });
}

function createEquipmentAmountControl(
  amount: number,
  onChange: (amount: number) => void,
): HTMLElement {
  const field = document.createElement('label');
  field.className = 'equipment-toolbar-field equipment-toolbar-field-amount';

  const label = document.createElement('span');
  label.className = 'class-selector-label';
  label.textContent = 'Amount';

  const stepper = createNumberStepper({
    value: String(Math.max(1, Math.trunc(amount) || 1)),
    inputClassName: 'class-selector-input equipment-amount-input',
    buttonClassName: 'equipment-amount-step-button',
    decreaseLabel: 'Decrease amount',
    increaseLabel: 'Increase amount',
    ariaLabel: 'Amount',
    min: 1,
    step: 1,
    onChange: (value) => {
      onChange(Math.max(1, Math.trunc(Number(value)) || 1));
    },
  });

  field.append(label, stepper.element);
  return field;
}

function addEquipmentEntryFromHeader(
  managers: AppManagers,
  entry: EquipmentViewEntry,
  amount: number,
): void {
  switch (entry.kind) {
    case 'weapon':
      managers.equipmentManager.addWeaponToAvailable(entry.id, 'equip-if-empty');
      break;
    case 'armor':
      managers.equipmentManager.addArmorToAvailable(entry.id, 'equip-if-empty');
      break;
    case 'item':
      managers.equipmentManager.addItemToAvailable(entry.id, amount);
      break;
  }
}

function createEquipmentHeaderActions(
  managers: AppManagers,
  selectedEntry: EquipmentViewEntry | null,
  amount: number,
  onAmountChange: (amount: number) => void,
  onAction: () => void,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'equipment-header-actions';

  const addButton = document.createElement('button');
  const actionInfo = selectedEntry
    ? managers.equipmentManager.getEquipmentActionInfo(selectedEntry.id)
    : null;
  addButton.type = 'button';
  addButton.className = 'secondary-button equipment-action-button';
  addButton.textContent = 'Add';
  addButton.disabled = !selectedEntry || !actionInfo?.canAdd;
  addButton.addEventListener('click', () => {
    if (!selectedEntry || !actionInfo?.canAdd) {
      return;
    }

    addEquipmentEntryFromHeader(managers, selectedEntry, amount);
    onAction();
  });

  wrap.append(createEquipmentAmountControl(amount, onAmountChange), addButton);

  if (!selectedEntry || actionInfo?.note) {
    const note = document.createElement('span');
    note.className = 'equipment-action-note';
    note.textContent = actionInfo?.note ?? 'Select a row to add it.';
    wrap.append(note);
  }

  return wrap;
}

function createEquipmentFilterSelect(
  labelText: string,
  value: string | undefined,
  options: string[],
  onChange: (value: string | undefined) => void,
  fieldClassName?: string,
): HTMLElement {
  const field = document.createElement('label');
  field.className = `equipment-toolbar-field equipment-toolbar-field-compact${fieldClassName ? ` ${fieldClassName}` : ''}`;

  const label = document.createElement('span');
  label.className = 'class-selector-label';
  label.textContent = labelText;

  const select = document.createElement('select');
  select.className = 'class-selector-input equipment-filter-select';

  const allOption = document.createElement('option');
  allOption.value = '';
  allOption.textContent = 'All';
  select.append(allOption);

  for (const optionValue of options) {
    const option = document.createElement('option');
    option.value = optionValue;
    option.textContent = optionValue;
    select.append(option);
  }

  select.value = value ?? '';
  select.addEventListener('change', () => {
    onChange(select.value || undefined);
  });

  field.append(label, select);
  return field;
}

function getEquipmentFilterOptions(entries: EquipmentViewEntry[], readValue: (entry: EquipmentViewEntry) => string | undefined): string[] {
  return Array.from(new Set(entries.map(readValue).filter((entry): entry is string => Boolean(entry)))).sort((left, right) => (
    compareEquipmentValues(left, right)
  ));
}

function createEquipmentFilterControls(
  category: EquipmentCatalogCategory,
  entries: EquipmentViewEntry[],
  filters: EquipmentCatalogFilterState,
  onFilterChange: (filters: EquipmentCatalogFilterState) => void,
): HTMLElement[] {
  const controls: HTMLElement[] = [];
  const updateFilter = (key: keyof EquipmentCatalogFilterState, value: string | undefined): void => {
    onFilterChange({
      ...filters,
      [key]: value,
    });
  };

  controls.push(createEquipmentFilterSelect('Source', filters.source, ['Pack', 'Custom'], (value) => {
    updateFilter('source', value);
  }));

  if (category === 'weapons') {
    controls.push(
      createEquipmentFilterSelect('Tier', filters.tier, getEquipmentFilterOptions(entries, (entry) => entry.tableMeta.tier), (value) => {
        updateFilter('tier', value);
      }),
      createEquipmentFilterSelect('Trait', filters.trait, getEquipmentFilterOptions(entries, (entry) => entry.tableMeta.trait), (value) => {
        updateFilter('trait', value);
      }),
      createEquipmentFilterSelect('Range', filters.range, getEquipmentFilterOptions(entries, (entry) => entry.tableMeta.range), (value) => {
        updateFilter('range', value);
      }),
      createEquipmentFilterSelect('Damage', filters.damageType, getEquipmentFilterOptions(entries, (entry) => entry.tableMeta.damageType), (value) => {
        updateFilter('damageType', value);
      }),
      createEquipmentFilterSelect('Hands', filters.burden, getEquipmentFilterOptions(entries, (entry) => entry.tableMeta.burden ?? entry.tableMeta.hands), (value) => {
        updateFilter('burden', value);
      }),
    );
  }

  if (category === 'armor') {
    controls.push(createEquipmentFilterSelect('Tier', filters.tier, getEquipmentFilterOptions(entries, (entry) => entry.tableMeta.tier), (value) => {
      updateFilter('tier', value);
    }));
  }

  if (category === 'items') {
    controls.push(createEquipmentFilterSelect(
      'Type',
      filters.itemType,
      getEquipmentFilterOptions(entries, (entry) => entry.tableMeta.type),
      (value) => {
        updateFilter('itemType', value);
      },
      'equipment-toolbar-field-item-type',
    ));
  }

  return controls;
}

function getEquipmentCategoryDescription(
  category: EquipmentCatalogCategory,
): { title: string; note: string; empty: string } {
  switch (category) {
    case 'weapons':
      return {
        title: 'Weapons',
        note: 'Primary and secondary weapons from the active pack appear in one table. Fast equip and unequip belongs in Summary / Sheet later.',
        empty: 'No weapons are available in the active pack.',
      };
    case 'armor':
      return {
        title: 'Armor',
        note: 'Armor entries from the active pack. Fast equip and unequip belongs in Summary / Sheet later.',
        empty: 'No armor is available in the active pack.',
      };
    case 'items':
      return {
        title: 'Items',
        note: 'Items and class gear from the active pack. Consumable use and triggered activation belong in Summary / Sheet later.',
        empty: 'No items are available in the active pack.',
      };
  }
}

function getEquipmentCategoryEntries(
  category: EquipmentCatalogCategory,
  catalog: EquipmentViewCatalog,
): EquipmentViewEntry[] {
  switch (category) {
    case 'weapons':
      return [...catalog.primaryWeapons, ...catalog.secondaryWeapons];
    case 'armor':
      return catalog.armors;
    case 'items':
      return catalog.items;
  }
}

function getEquipmentTableDescription(entry: EquipmentViewEntry): string {
  return entry.featureLines[0] ?? entry.summary ?? '-';
}

function getEquipmentTableFeature(entry: EquipmentViewEntry): string {
  return entry.featureLines[0] ?? '';
}

function createEquipmentFeatureTableCell(entry: EquipmentViewEntry, fallbackText: string): HTMLTableCellElement {
  const enhancementDisplay = getEquipmentDetailInfoDisplay(entry);
  const detailModel = buildEquipmentDetailModel(entry);
  const cell = createEquipmentTableCell(
    enhancementDisplay?.text ?? fallbackText,
    'equipment-table-cell-notes',
  );

  if (enhancementDisplay) {
    const text = document.createElement('span');
    text.className = 'equipment-enhancement-summary';
    text.textContent = enhancementDisplay.text;

    if (hasDetailModelContent(detailModel)) {
      const infoControl = createInfoControl(
        createAppInfoPanelContentFromDetailModel(detailModel),
        text,
      );
      infoControl.classList.add('equipment-enhancement-info-control');
      infoControl.addEventListener('click', (event) => {
        event.stopPropagation();
      });

      const wrap = document.createElement('span');
      wrap.className = 'equipment-enhancement-info';
      wrap.append(text, infoControl);

      cell.replaceChildren(wrap);
    }
  }

  return cell;
}

function getEquipmentTableHands(entry: EquipmentViewEntry): string {
  return entry.tableMeta.hands ?? entry.tableMeta.burden ?? '-';
}

function getEquipmentSuggestedCategory(entry: EquipmentViewEntry): string {
  if (entry.kind === 'weapon') {
    return entry.tableMeta.slot ? `${entry.tableMeta.slot} Weapon` : 'Weapon';
  }

  return humanizeLabel(entry.kind);
}

function getEquipmentEntryDescriptionValue(category: EquipmentCatalogCategory, entry: EquipmentViewEntry): string {
  return category === 'weapons' || category === 'armor'
    ? getEquipmentTableFeature(entry)
    : getEquipmentTableDescription(entry);
}

const equipmentSortValueReaders: Record<EquipmentCatalogSortKey, EquipmentSortValueReader> = {
  title: (_category, entry) => entry.title,
  category: (_category, entry) => getEquipmentSuggestedCategory(entry),
  tier: (_category, entry) => entry.tableMeta.tier ?? '',
  damageAmount: (_category, entry) => entry.tableMeta.damageAmount ?? '',
  damageType: (_category, entry) => entry.tableMeta.damageType ?? '',
  range: (_category, entry) => entry.tableMeta.range ?? '',
  hands: (_category, entry) => getEquipmentTableHands(entry),
  trait: (_category, entry) => entry.tableMeta.trait ?? '',
  armorScore: (_category, entry) => entry.tableMeta.armorScore ?? '',
  armorSlots: (_category, entry) => entry.tableMeta.armorSlots ?? '',
  thresholds: (_category, entry) => entry.tableMeta.thresholds ?? '',
  type: (_category, entry) => entry.tableMeta.type ?? '',
  description: getEquipmentEntryDescriptionValue,
  feature: getEquipmentEntryDescriptionValue,
};

function getEquipmentEntrySortValue(
  category: EquipmentCatalogCategory,
  entry: EquipmentViewEntry,
  key: EquipmentCatalogSortKey,
): string {
  return equipmentSortValueReaders[key](category, entry);
}

function getEquipmentSearchText(category: EquipmentCatalogCategory, entry: EquipmentViewEntry): string {
  return [
    entry.title,
    entry.subtitle,
    entry.summary,
    getEquipmentSuggestedCategory(entry),
    ...entry.detailLines,
    ...entry.featureLines,
    ...Object.values(entry.tableMeta),
    getEquipmentEntryDescriptionValue(category, entry),
  ].join(' ').toLowerCase();
}

function matchesEquipmentFilter(value: string | undefined, expected: string | undefined): boolean {
  return !expected || (value ?? '-') === expected;
}

function matchesEquipmentSearch(
  category: EquipmentCatalogCategory,
  entry: EquipmentViewEntry,
  search: string,
): boolean {
  return !search || getEquipmentSearchText(category, entry).includes(search);
}

function matchesWeaponCatalogFilters(entry: EquipmentViewEntry, filters: EquipmentCatalogFilterState): boolean {
  return matchesEquipmentFilter(entry.tableMeta.source, filters.source)
    && matchesEquipmentFilter(entry.tableMeta.tier, filters.tier)
    && matchesEquipmentFilter(entry.tableMeta.trait, filters.trait)
    && matchesEquipmentFilter(entry.tableMeta.range, filters.range)
    && matchesEquipmentFilter(entry.tableMeta.damageType, filters.damageType)
    && matchesEquipmentFilter(entry.tableMeta.burden ?? entry.tableMeta.hands, filters.burden);
}

function matchesArmorCatalogFilters(entry: EquipmentViewEntry, filters: EquipmentCatalogFilterState): boolean {
  return matchesEquipmentFilter(entry.tableMeta.source, filters.source)
    && matchesEquipmentFilter(entry.tableMeta.tier, filters.tier);
}

function matchesItemCatalogFilters(entry: EquipmentViewEntry, filters: EquipmentCatalogFilterState): boolean {
  return matchesEquipmentFilter(entry.tableMeta.source, filters.source)
    && matchesEquipmentFilter(entry.tableMeta.type, filters.itemType);
}

const equipmentCatalogFilterMatchers: Record<EquipmentCatalogCategory, EquipmentFilterMatcher> = {
  weapons: matchesWeaponCatalogFilters,
  armor: matchesArmorCatalogFilters,
  items: matchesItemCatalogFilters,
};

export function filterEquipmentCatalogEntries(
  category: EquipmentCatalogCategory,
  entries: EquipmentViewEntry[],
  filters: EquipmentCatalogFilterState,
): EquipmentViewEntry[] {
  const search = filters.search.trim().toLowerCase();
  const matchesCategoryFilters = equipmentCatalogFilterMatchers[category];

  return entries.filter((entry) => (
    matchesEquipmentSearch(category, entry, search)
    && matchesCategoryFilters(entry, filters)
  ));
}

export function sortEquipmentCatalogEntries(
  category: EquipmentCatalogCategory,
  entries: EquipmentViewEntry[],
  sortState: EquipmentCatalogSortState | undefined,
): EquipmentViewEntry[] {
  if (!sortState) {
    return [...entries];
  }

  const directionMultiplier = sortState.direction === 'asc' ? 1 : -1;

  return [...entries].sort((left, right) => {
    const result = compareEquipmentValues(
      getEquipmentEntrySortValue(category, left, sortState.key),
      getEquipmentEntrySortValue(category, right, sortState.key),
    );

    return result === 0
      ? left.title.localeCompare(right.title, undefined, { sensitivity: 'base' })
      : result * directionMultiplier;
  });
}

function getEquipmentTableColumns(category: EquipmentCatalogCategory): EquipmentTableColumn[] {
  switch (category) {
    case 'weapons':
      return [
        { label: 'Item Name', sortKey: 'title' },
        { label: 'Tier', sortKey: 'tier' },
        { label: 'Damage Amount', sortKey: 'damageAmount' },
        { label: 'Damage Type', sortKey: 'damageType' },
        { label: 'Range', sortKey: 'range' },
        { label: 'Hands', sortKey: 'hands' },
        { label: 'Trait', sortKey: 'trait' },
        { label: 'Feature', sortKey: 'feature' },
      ];
    case 'armor':
      return [
        { label: 'Item Name', sortKey: 'title' },
        { label: 'Tier', sortKey: 'tier' },
        { label: 'Base Score', sortKey: 'armorScore' },
        { label: 'Armor Slots', sortKey: 'armorSlots' },
        { label: 'Base Thresholds', sortKey: 'thresholds' },
        { label: 'Feature', sortKey: 'feature' },
      ];
    case 'items':
      return [
        { label: 'Item Name', sortKey: 'title' },
        { label: 'Type', sortKey: 'type' },
        { label: 'Description', sortKey: 'description' },
      ];
  }
}

function createWeaponTableRowCells(entry: EquipmentViewEntry): HTMLTableCellElement[] {
  return [
    createEquipmentTableCell(entry.title, 'equipment-table-cell-title'),
    createEquipmentTableCell(entry.tableMeta.tier ?? '-'),
    createEquipmentTableCell(entry.tableMeta.damageAmount ?? '-'),
    createEquipmentTableCell(entry.tableMeta.damageType ?? '-'),
    createEquipmentTableCell(entry.tableMeta.range ?? '-'),
    createEquipmentTableCell(getEquipmentTableHands(entry)),
    createEquipmentTableCell(entry.tableMeta.trait ?? '-'),
    createEquipmentFeatureTableCell(entry, getEquipmentTableFeature(entry)),
  ];
}

function createArmorTableRowCells(entry: EquipmentViewEntry): HTMLTableCellElement[] {
  return [
    createEquipmentTableCell(entry.title, 'equipment-table-cell-title'),
    createEquipmentTableCell(entry.tableMeta.tier ?? '-'),
    createEquipmentTableCell(entry.tableMeta.armorScore ?? '-'),
    createEquipmentTableCell(entry.tableMeta.armorSlots ?? '-'),
    createEquipmentTableCell(entry.tableMeta.thresholds ?? '-'),
    createEquipmentFeatureTableCell(entry, getEquipmentTableFeature(entry)),
  ];
}

function createItemTableRowCells(entry: EquipmentViewEntry): HTMLTableCellElement[] {
  return [
    createEquipmentTableCell(entry.title, 'equipment-table-cell-title'),
    createEquipmentTableCell(entry.tableMeta.type ?? '-', 'equipment-table-cell-type'),
    createEquipmentFeatureTableCell(entry, getEquipmentTableDescription(entry)),
  ];
}

const equipmentTableRowCellFactories: Record<EquipmentCatalogCategory, EquipmentRowCellFactory> = {
  weapons: createWeaponTableRowCells,
  armor: createArmorTableRowCells,
  items: createItemTableRowCells,
};

function createEquipmentTableRowCells(
  category: EquipmentCatalogCategory,
  entry: EquipmentViewEntry,
): HTMLTableCellElement[] {
  return equipmentTableRowCellFactories[category](entry);
}

function createEquipmentTable(
  category: EquipmentCatalogCategory,
  entries: EquipmentViewEntry[],
  emptyMessage: string,
  sortState: EquipmentCatalogSortState | undefined,
  onSortChange: (sortState: EquipmentCatalogSortState) => void,
  selectedEntryId: string | undefined,
  onSelectedEntryChange: (entryId: string) => void,
  initialScrollTop: number | undefined,
  onScrollTopChange: (scrollTop: number) => void,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'equipment-table-wrap';
  if (typeof initialScrollTop === 'number' && Number.isFinite(initialScrollTop) && initialScrollTop > 0) {
    wrap.scrollTop = initialScrollTop;
  }
  wrap.addEventListener('scroll', () => {
    onScrollTopChange(wrap.scrollTop);
  });

  const headerColumns = getEquipmentTableColumns(category);

  const table = createSharedTable({
    className: 'equipment-table',
    columns: headerColumns,
    entries,
    emptyMessage,
    headCellClassName: 'equipment-table-head',
    emptyCellClassName: 'equipment-table-cell equipment-table-cell-empty',
    sortState,
    onSortChange,
    sortButtonClassName: 'equipment-sort-button',
    createRow: (entry) => {
      const row = createSharedTableRow();
      row.dataset.entryId = entry.id;
      row.addEventListener('click', () => {
        onSelectedEntryChange(entry.id);
      });
      row.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') {
          return;
        }

        event.preventDefault();
        onSelectedEntryChange(entry.id);
      });
      row.tabIndex = 0;
      setEquipmentTableRowSelected(row, entry.id === selectedEntryId);

      row.append(...createEquipmentTableRowCells(
        category,
        entry,
      ));

      return row;
    },
  });

  wrap.append(table);
  return wrap;
}

function createEquipmentCatalogSection(
  managers: AppManagers,
  sessionState: EquipmentCatalogSessionState,
  catalog: EquipmentViewCatalog,
  onSearchChange: (value: string) => void,
  onFilterChange: (category: EquipmentCatalogCategory, filters: EquipmentCatalogFilterState) => void,
  onSortChange: (category: EquipmentCatalogCategory, sortState: EquipmentCatalogSortState) => void,
  onSelectedEntryChange: (category: EquipmentCatalogCategory, entryId: string) => void,
  onAmountChange: (amount: number) => void,
  onCatalogAction: () => void,
): HTMLElement {
  const section = document.createElement('section');
  section.className = 'equipment-section equipment-section-catalog';

  const header = document.createElement('div');
  header.className = 'equipment-section-header equipment-section-header-catalog';

  const selectedCategory: EquipmentCatalogCategory = sessionState.category === 'startingItems'
    ? 'weapons'
    : sessionState.category;
  const description = getEquipmentCategoryDescription(selectedCategory);
  const categoryEntries = getEquipmentCategoryEntries(selectedCategory, catalog);
  const filters = {
    ...(sessionState.filters[selectedCategory] ?? { search: '' }),
    search: sessionState.search,
  };
  const filteredEntries = filterEquipmentCatalogEntries(selectedCategory, categoryEntries, filters);
  const visibleEntries = sortEquipmentCatalogEntries(selectedCategory, filteredEntries, sessionState.sort[selectedCategory]);

  let selectedEntryId = sessionState.selectedEntryIds[selectedCategory];
  const readSelectedEntry = (entryId: string | undefined): EquipmentViewEntry | null => entryId
    ? catalog.byId.get(entryId)
      ?? categoryEntries.find((entry) => entry.id === entryId)
      ?? null
    : null;
  const selectedEntry = readSelectedEntry(selectedEntryId);

  const headingGroup = document.createElement('div');
  headingGroup.className = 'equipment-catalog-heading-group';

  const heading = document.createElement('h3');
  heading.className = 'equipment-section-heading';
  heading.textContent = description.title;

  const note = document.createElement('p');
  note.className = 'equipment-section-note';
  note.textContent = description.note;

  headingGroup.append(heading, note);

  const headerRow = document.createElement('div');
  headerRow.className = 'equipment-catalog-header-row';

  const primaryToolbar = document.createElement('div');
  primaryToolbar.className = 'equipment-toolbar equipment-toolbar-primary';
  primaryToolbar.append(createEquipmentHeaderActions(
    managers,
    selectedEntry,
    sessionState.amount,
    onAmountChange,
    onCatalogAction,
  ));

  const filterToolbar = document.createElement('div');
  filterToolbar.className = 'equipment-toolbar equipment-filter-toolbar';
  filterToolbar.append(
    createEquipmentTextSearch(sessionState.search, onSearchChange),
    ...createEquipmentFilterControls(selectedCategory, categoryEntries, filters, (nextFilters) => {
      onFilterChange(selectedCategory, nextFilters);
    }),
  );

  headerRow.append(headingGroup, primaryToolbar);
  header.append(headerRow, filterToolbar);
  section.append(header);

  let tableWrap: HTMLElement | null = null;
  const updateSelectedEntryUi = (entryId: string): void => {
    selectedEntryId = entryId;

    if (tableWrap) {
      const rows = findElementsByClassName<HTMLTableRowElement>(tableWrap, 'equipment-table-row');

      for (const row of rows) {
        setEquipmentTableRowSelected(row, row.dataset.entryId === entryId);
      }
    }

    primaryToolbar.replaceChildren(createEquipmentHeaderActions(
      managers,
      readSelectedEntry(entryId),
      sessionState.amount,
      onAmountChange,
      onCatalogAction,
    ));
  };

  tableWrap = createEquipmentTable(
    selectedCategory,
    visibleEntries,
    categoryEntries.length === 0 ? description.empty : 'No equipment matches the current filters.',
    sessionState.sort[selectedCategory],
    (sortState) => {
      onSortChange(selectedCategory, sortState);
    },
    selectedEntryId,
    (entryId) => {
      updateSelectedEntryUi(entryId);
      onSelectedEntryChange(selectedCategory, entryId);
    },
    sessionState.scrollTops?.[selectedCategory],
    (scrollTop) => {
      sessionState.scrollTops ??= {};
      sessionState.scrollTops[selectedCategory] = scrollTop;
    },
  );
  section.append(tableWrap);
  return section;
}

function createStartingItemCheckbox(
  option: Pick<StartingItemsPanelOption, 'label' | 'selected'>,
  readOnly: boolean,
  onChange?: (checked: boolean) => void,
): HTMLElement {
  const label = document.createElement('label');
  label.className = 'equipment-starting-option';

  const input = createSharedInput();
  input.type = 'checkbox';
  input.checked = option.selected;
  input.disabled = readOnly;
  input.addEventListener('change', () => {
    onChange?.(input.checked);
  });

  const text = document.createElement('span');
  text.textContent = option.label;

  label.append(input, text);
  return label;
}

function createStartingItemsHeader(
  model: StartingItemsPanelModel,
  onAddStartingItems: () => void,
): HTMLElement {
  const header = document.createElement('div');
  header.className = 'equipment-section-header equipment-starting-header';

  const headingGroup = document.createElement('div');
  headingGroup.className = 'equipment-catalog-heading-group';

  const heading = document.createElement('h3');
  heading.className = 'equipment-section-heading';
  heading.textContent = model.className ? `${model.className} Starting Items` : 'Starting Items';

  const note = document.createElement('p');
  note.className = 'equipment-section-note';
  note.textContent = model.message;

  const addButton = document.createElement('button');
  addButton.type = 'button';
  addButton.className = 'secondary-button equipment-action-button';
  addButton.textContent = 'Add Starting Items';
  addButton.disabled = !model.canAdd;
  addButton.addEventListener('click', () => {
    if (model.canAdd) {
      onAddStartingItems();
    }
  });

  headingGroup.append(heading, note);
  header.append(headingGroup, addButton);
  return header;
}

function createStartingItemsHelper(): HTMLElement {
  const helper = document.createElement('p');
  helper.className = 'equipment-starting-helper';
  helper.textContent = 'Starting items add carried gear and apply included resource grants. This panel does not equip gear, use consumables, remove items, or track play consumption.';
  return helper;
}

function createStartingSuggestedGearGroup(
  suggestedGear: StartingItemsPanelSuggestedGearOption[],
  onSuggestedGearChange: (selectionKey: string, equipmentId: string, checked: boolean) => void,
): HTMLElement | null {
  if (suggestedGear.length === 0) {
    return null;
  }

  const group = document.createElement('div');
  group.className = 'equipment-starting-group equipment-starting-suggested-gear';

  const title = document.createElement('h4');
  title.className = 'equipment-starting-group-title';
  title.textContent = 'Suggested gear';

  const note = document.createElement('p');
  note.className = 'equipment-section-note';
  note.textContent = 'Optional recommendations. Uncheck anything you want to choose manually from Weapons or Armor.';

  group.append(title, note);

  for (const item of suggestedGear) {
    group.append(createStartingItemCheckbox(item, false, (checked) => {
      onSuggestedGearChange(item.selectionKey, item.equipmentId, checked);
    }));
  }

  return group;
}

function createStartingFixedItemsGroup(takeItems: StartingItemsPanelOption[]): HTMLElement | null {
  if (takeItems.length === 0) {
    return null;
  }

  const group = document.createElement('div');
  group.className = 'equipment-starting-group';

  const title = document.createElement('h4');
  title.className = 'equipment-starting-group-title';
  title.textContent = 'Automatic items';
  group.append(title);

  for (const item of takeItems) {
    group.append(createStartingItemCheckbox(item, true));
  }

  return group;
}

function createStartingChoiceGroup(
  choice: StartingItemsPanelChoice,
  onChoiceChange: (choiceId: string, itemId: string, checked: boolean) => void,
): HTMLElement {
  const group = document.createElement('fieldset');
  group.className = 'equipment-starting-group equipment-starting-choice';

  const legend = document.createElement('legend');
  legend.className = 'equipment-starting-group-title';
  legend.textContent = choice.label;

  const note = document.createElement('p');
  note.className = choice.isValid
    ? 'equipment-section-note'
    : 'equipment-section-note equipment-starting-error';
  note.textContent = `${choice.message} Selected ${choice.selectedCount} of ${choice.choose}.`;

  group.append(legend, note);

  for (const option of choice.options) {
    group.append(createStartingItemCheckbox(option, false, (checked) => {
      onChoiceChange(choice.id, option.selectionId, checked);
    }));
  }

  return group;
}

function appendStartingItemsBodyGroups(
  scrollBody: HTMLElement,
  model: StartingItemsPanelModel,
  onSuggestedGearChange: (selectionKey: string, equipmentId: string, checked: boolean) => void,
  onChoiceChange: (choiceId: string, itemId: string, checked: boolean) => void,
): void {
  const suggestedGroup = createStartingSuggestedGearGroup(model.suggestedGear, onSuggestedGearChange);
  const fixedGroup = createStartingFixedItemsGroup(model.take);

  scrollBody.append(createStartingItemsHelper());

  if (suggestedGroup) {
    scrollBody.append(suggestedGroup);
  }

  if (fixedGroup) {
    scrollBody.append(fixedGroup);
  }

  for (const choice of model.choices) {
    scrollBody.append(createStartingChoiceGroup(choice, onChoiceChange));
  }

  if (model.suggestedGear.length === 0 && model.take.length === 0 && model.choices.length === 0) {
    scrollBody.append(createEquipmentEmptyState('This class has no starting item entries in the active pack.'));
  }
}

function createStartingItemsPanel(
  model: StartingItemsPanelModel,
  onSuggestedGearChange: (selectionKey: string, equipmentId: string, checked: boolean) => void,
  onChoiceChange: (choiceId: string, itemId: string, checked: boolean) => void,
  onAddStartingItems: () => void,
): HTMLElement {
  const section = document.createElement('section');
  section.className = 'equipment-section equipment-section-starting-items';
  markBuildCompletionTarget(section, ['equipment.starting-items']);

  section.append(createStartingItemsHeader(model, onAddStartingItems));

  const scrollBody = document.createElement('div');
  scrollBody.className = 'equipment-starting-scroll';

  if (!model.isAvailable) {
    scrollBody.append(createEquipmentEmptyState(model.message));
    section.append(scrollBody);
    return section;
  }

  appendStartingItemsBodyGroups(scrollBody, model, onSuggestedGearChange, onChoiceChange);

  section.append(scrollBody);
  return section;
}

function createSourceGrantedWeapons(managers: AppManagers): HTMLElement | null {
  const summary = managers.equipmentManager.getSelectedEquipmentSummary();
  const entries = [summary.primaryWeapon, summary.secondaryWeapon, ...summary.activeNonSlotWeapons]
    .filter((entry): entry is EquipmentCatalogEntry => Boolean(entry?.sourceGranted))
    .map(toEquipmentViewEntry);
  if (!entries.length) return null;
  const section = document.createElement('section');
  section.setAttribute('aria-label', 'Source-granted weapons');
  const heading = document.createElement('h3');
  heading.textContent = 'Source-granted weapons';
  section.append(heading, createSharedTable({
    className: 'equipment-table',
    columns: getEquipmentTableColumns('weapons'),
    entries,
    emptyMessage: '',
    createRow: (entry) => {
      const row = createSharedTableRow();
      row.append(...createWeaponTableRowCells(entry));
      return row;
    },
  }));
  return section;
}

export function createEquipmentMessage(
  view: AppView,
  managers: AppManagers,
  equipmentState: EquipmentCatalogSessionState,
  onCategoryChange: (category: EquipmentMode) => void,
  onSearchChange: (value: string) => void,
  onFilterChange: (category: EquipmentCatalogCategory, filters: EquipmentCatalogFilterState) => void,
  onSortChange: (category: EquipmentCatalogCategory, sortState: EquipmentCatalogSortState) => void,
  onSelectedEntryChange: (category: EquipmentCatalogCategory, entryId: string) => void,
  onAmountChange: (amount: number) => void,
  onCatalogAction: () => void,
  onStartingSuggestedGearChange: (selectionKey: string, itemId: string, checked: boolean, model: StartingItemsPanelModel) => void,
  onStartingChoiceChange: (choiceId: string, itemId: string, checked: boolean, model: StartingItemsPanelModel) => void,
  onStartingItemsAdd: (model: StartingItemsPanelModel) => void,
): HTMLElement {
  const packSnapshot = managers.packManager.getSnapshot();
  const startingItemsModel = managers.equipmentManager.getStartingItemsPackReadModel(equipmentState.startingItemSelections);
  const modeOptions = getEquipmentModeOptions(startingItemsModel);
  const effectiveMode = resolveEquipmentMode(equipmentState.category, startingItemsModel);
  const catalog = readEquipmentViewCatalogFromManagers(managers);

  const wrapper = document.createElement('section');
  wrapper.className = 'view-card equipment-card';

  const intro = document.createElement('div');
  intro.className = 'class-intro';

  const eyebrow = document.createElement('p');
  eyebrow.className = 'view-eyebrow';
  eyebrow.textContent = 'Equipment overview';

  const title = document.createElement('h2');
  title.className = 'view-title';
  title.textContent = view.title;

  intro.append(eyebrow, title);

  if (!packSnapshot.activePack) {
    const body = document.createElement('p');
    body.className = 'view-description';
    body.textContent = 'Load a pack to browse weapons, armor, and items.';
    intro.append(body);
  }
  wrapper.append(intro);

  const modeToolbar = document.createElement('div');
  modeToolbar.className = 'equipment-toolbar equipment-mode-toolbar';
  modeToolbar.append(createEquipmentModeSelect(effectiveMode, modeOptions, onCategoryChange));
  wrapper.append(modeToolbar);

  const layout = document.createElement('div');
  layout.className = effectiveMode === 'startingItems'
    ? 'equipment-layout equipment-layout-starting-items'
    : 'equipment-layout';

  if (effectiveMode === 'startingItems') {
    layout.append(createStartingItemsPanel(
      startingItemsModel,
      (selectionKey, itemId, checked) => {
        onStartingSuggestedGearChange(selectionKey, itemId, checked, startingItemsModel);
      },
      (choiceId, itemId, checked) => {
        onStartingChoiceChange(choiceId, itemId, checked, startingItemsModel);
      },
      () => {
        onStartingItemsAdd(startingItemsModel);
      },
    ));
  } else {
    layout.append(createEquipmentCatalogSection(
      managers,
      equipmentState,
      catalog,
      onSearchChange,
      onFilterChange,
      onSortChange,
      onSelectedEntryChange,
      onAmountChange,
      onCatalogAction,
    ));
  }

  if (effectiveMode === 'weapons') {
    const granted = createSourceGrantedWeapons(managers);
    if (granted) wrapper.append(granted);
  }
  wrapper.append(layout);
  return wrapper;
}
