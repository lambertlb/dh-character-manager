import {parseWeaponDamageExpression} from '../readModelParsing';
import type {
  AppManagers,
  AppSessionUiState,
  AppView,
  CharacterCustomArmor,
  CharacterCustomContentState,
  CharacterCustomContentEnhancementEditorDuration,
  CharacterCustomContentEnhancementEditorModel,
  CharacterCustomContentRecordReference,
  CharacterCustomEffect,
  CharacterCustomEquipmentEnhancement,
  CharacterCustomItem,
  CharacterCustomWeapon,
  WeaponDamage,
  EnhancementAmountKind,
  EnhancementDieSize,
  EnhancementTemplateAmount,
  EnhancementTargetMetadata,
  ScalarEnhancementOperation,
  SelectOption,
} from '../types';
import { formatWeaponAttackTrait, formatWeaponDamage } from '../equipmentEnhancementDisplay.ts';
import { CharacterScalarDefinition } from '../scalars/scalarDefinitions.generated.ts';
import type { ScalarEnhancementTemplateTarget } from '../scalars/contracts.ts';

import {
  createDirtyStateController,
  createEquipmentTableCell,
  createNumberStepper,
  createSharedInput,
  createSharedTable,
  createSharedTableCell,
  createSharedTableRow,
  findElementsByClassName,
  humanizeLabel,
  setEquipmentTableRowSelected,
} from './shared';

type CustomContentSection = 'weapons' | 'armor' | 'items' | 'effects';
type CustomEquipmentSection = Exclude<CustomContentSection, 'effects'>;
type EnhancementValueField = keyof CharacterCustomContentEnhancementEditorModel['values'];

interface CustomContentViewEntry {
  id: string;
  name: string;
  kind: CustomContentSection;
  subtitle: string;
  summary: string;
  detailLines: string[];
}

interface CustomContentEditorState {
  mode: 'create' | 'edit';
  recordId?: string;
  error: string | null;
  values: Record<string, string>;
}

interface CustomContentSectionDescriptor {
  title: string;
  emptyMessage: string;
  createEntries(customContent: CharacterCustomContentState): CustomContentViewEntry[];
}

interface CustomContentEditorFactory {
  createState(recordReference: CharacterCustomContentRecordReference | null | undefined): CustomContentEditorState;
  createEmptyState(): CustomContentEditorState;
  getEnhancementModels(recordId: string | undefined, managers: AppManagers): CharacterCustomContentEnhancementEditorModel[];
  getEnhancementTemplate(managers: AppManagers): CharacterCustomContentEnhancementEditorModel;
  save(
    managers: AppManagers,
    recordId: string | undefined,
    values: Record<string, string>,
    enhancementModels: CharacterCustomContentEnhancementEditorModel[],
  ): { id: string } | null | undefined;
}

const NUMBER_INPUT_BOUNDS: Record<string, { min?: number; max?: number }> = {
  tier: { min: 1, max: 4 },
  armorScore: { min: 0 },
  armorSlots: { min: 0 },
  thresholdMinor: { min: 0 },
  thresholdMajor: { min: 0 },
  thresholdSevere: { min: 0 },
};

function getCustomRecordDescription(entry: unknown): string {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    return '';
  }

  const record = entry as { description?: unknown; text?: unknown };
  if (typeof record.description === 'string') {
    return record.description.trim();
  }

  return typeof record.text === 'string' ? record.text.trim() : '';
}

function appendDescriptionDetailLine(
  detailLines: string[],
  entry: CharacterCustomWeapon | CharacterCustomArmor | CharacterCustomItem | CharacterCustomEffect,
): string[] {
  const description = getCustomRecordDescription(entry);
  return description ? [...detailLines, `Description: ${description}`] : detailLines;
}

function formatCustomEffectTargetLabel(target: ScalarEnhancementTemplateTarget): string {
  if (typeof target !== 'string') {
    return 'Selected target';
  }

  return CharacterScalarDefinition.tryFromKey(target)?.displayName ?? humanizeLabel(target);
}

function formatEnhancementEffectAmount(effect: CharacterCustomEquipmentEnhancement['effects'][number]): string {
  if (effect.amount.kind === 'dice') {
    const prefix = effect.operation === 'subtract' ? '-' : '+';
    return `${prefix}${effect.amount.count}d${effect.amount.dieSize}`;
  }

  if (effect.amount.kind === 'scalar_lookup') {
    const prefix = effect.operation === 'subtract' ? '-' : '+';
    return `${prefix}{${formatCustomEffectTargetLabel(effect.amount.target)}}`;
  }

  const value = effect.operation === 'subtract' ? -effect.amount.value : effect.amount.value;
  return effect.operation === 'set'
    ? `set ${String(value)}`
    : value >= 0 ? `+${value}` : String(value);
}

function createCustomContentEmptyState(message: string): HTMLElement {
  const empty = document.createElement('p');
  empty.className = 'class-empty-message';
  empty.textContent = message;
  return empty;
}

function createCustomContentSectionTabs(
  activeSection: CustomContentSection,
  onSectionChange: (section: CustomContentSection) => void,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'custom-content-section-tabs';

  const sections: Array<{ id: CustomContentSection; label: string }> = [
    { id: 'weapons', label: 'Weapons' },
    { id: 'armor', label: 'Armor' },
    { id: 'items', label: 'Items' },
    { id: 'effects', label: 'Effects' },
  ];

  for (const section of sections) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'domain-cards-section-tab custom-content-section-tab';
    button.dataset.active = String(section.id === activeSection);
    button.textContent = section.label;
    button.addEventListener('click', () => onSectionChange(section.id));
    wrap.append(button);
  }

  return wrap;
}

function createCustomEffectEnhancementLines(effect: CharacterCustomEffect): string[] {
  return (effect.enhancements ?? []).flatMap((enhancement) => (
    enhancement.effects.map((enhancementEffect) => (
      `${formatEnhancementEffectAmount(enhancementEffect)} ${formatCustomEffectTargetLabel(enhancementEffect.target)} (${humanizeLabel(enhancement.duration.kind)})`
    ))
  ));
}

function createCustomEffectViewEntry(effect: CharacterCustomEffect): CustomContentViewEntry {
  const name = effect.sourceLabel?.trim() || effect.id;
  const enhancementLines = createCustomEffectEnhancementLines(effect);
  return {
    id: effect.id,
    name,
    kind: 'effects',
    subtitle: enhancementLines[0] ?? 'Custom effect',
    summary: enhancementLines.length > 0 ? enhancementLines.join(', ') : 'No enhancements',
    detailLines: appendDescriptionDetailLine([
      `Id: ${effect.id}`,
      `Enhancements: ${enhancementLines.length > 0 ? enhancementLines.join(', ') : 'None'}`,
      `Source: ${effect.sourceId}`,
    ], effect),
  };
}

function createCustomWeaponViewEntry(weapon: CharacterCustomWeapon): CustomContentViewEntry {
  return {
    id: weapon.id,
    name: weapon.name,
    kind: 'weapons',
    subtitle: `${humanizeLabel(weapon.slot)} • ${formatWeaponAttackTrait(weapon.attackTrait)}`,
    summary: `${formatWeaponDamage(weapon.damage)} ${humanizeLabel(weapon.damage.type)} • ${humanizeLabel(weapon.range)}`,
    detailLines: appendDescriptionDetailLine([
      `Id: ${weapon.id}`,
      `Hands: ${humanizeLabel(weapon.burden)}`,
      `Tier: ${weapon.tier}`,
      `Damage: ${formatWeaponDamage(weapon.damage)} ${humanizeLabel(weapon.damage.type)}`,
    ], weapon),
  };
}

function createCustomArmorViewEntry(armor: CharacterCustomArmor): CustomContentViewEntry {
  return {
    id: armor.id,
    name: armor.name,
    kind: 'armor',
    subtitle: `Armor ${armor.armorScore} • Slots ${armor.armorSlots}`,
    summary: `Minor ${armor.baseThresholds.minor} • Major ${armor.baseThresholds.major} • Severe ${armor.baseThresholds.severe}`,
    detailLines: appendDescriptionDetailLine([
      `Id: ${armor.id}`,
      `Tier: ${armor.tier}`,
      `Armor score: ${armor.armorScore}`,
      `Armor slots: ${armor.armorSlots}`,
    ], armor),
  };
}

function createCustomItemViewEntry(item: CharacterCustomItem): CustomContentViewEntry {
  return {
    id: item.id,
    name: item.name,
    kind: 'items',
    subtitle: humanizeLabel(item.itemType),
    summary: item.text,
    detailLines: appendDescriptionDetailLine([
      `Id: ${item.id}`,
      `Type: ${humanizeLabel(item.itemType)}`,
    ], item),
  };
}

const CUSTOM_CONTENT_VIEW_ENTRY_REGISTRY = {
  weapons: createCustomWeaponViewEntry,
  armor: createCustomArmorViewEntry,
  items: createCustomItemViewEntry,
  effects: createCustomEffectViewEntry,
};

function createCustomContentViewEntry(
  section: CustomContentSection,
  entry: CharacterCustomWeapon | CharacterCustomArmor | CharacterCustomItem | CharacterCustomEffect,
): CustomContentViewEntry {
  return CUSTOM_CONTENT_VIEW_ENTRY_REGISTRY[section](entry as never);
}

function createCustomContentTable(
  entries: CustomContentViewEntry[],
  emptyMessage: string,
  selectedEntryId: string | undefined,
  onSelectedEntryChange: (entryId: string) => void,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'equipment-table-wrap custom-content-table-wrap';

  const table = createSharedTable({
    className: 'equipment-table custom-content-table',
    columns: ['Name', 'Type'].map((label) => ({ label })),
    entries,
    emptyMessage,
    headCellClassName: 'equipment-table-head',
    emptyCellClassName: 'equipment-table-cell equipment-table-cell-empty',
    createRow: (entry) => {
      const row = createSharedTableRow();
      row.dataset.entryId = entry.id;
      row.tabIndex = 0;
      setEquipmentTableRowSelected(row, entry.id === selectedEntryId);
      row.addEventListener('click', () => onSelectedEntryChange(entry.id));
      row.addEventListener('keydown', (event) => {
        const keyboardEvent = event as KeyboardEvent;
        if (keyboardEvent.key !== 'Enter' && keyboardEvent.key !== ' ') {
          return;
        }

        keyboardEvent.preventDefault();
        onSelectedEntryChange(entry.id);
      });
      row.append(
        createEquipmentTableCell(entry.name, 'equipment-table-cell-title'),
        createEquipmentTableCell(entry.subtitle),
      );
      return row;
    },
  });

  wrap.append(table);
  return wrap;
}

function createFieldWrap(label: string): {
  wrap: HTMLLabelElement;
  body: HTMLDivElement;
} {
  const wrap = document.createElement('label');
  wrap.className = 'class-selector-field custom-content-editor-field';

  const heading = document.createElement('span');
  heading.className = 'class-selector-label';
  heading.textContent = label;

  const body = document.createElement('div');
  body.className = 'custom-content-editor-field-body';

  wrap.append(heading, body);
  return { wrap, body };
}

function createTextInput(
  field: string,
  label: string,
  value: string,
  onChange: (value: string) => void,
): HTMLElement {
  const { wrap, body } = createFieldWrap(label);
  const input = createSharedInput();
  input.className = 'class-selector-input custom-content-editor-input';
  input.type = 'text';
  input.value = value;
  input.dataset.field = field;
  input.addEventListener('input', () => onChange(input.value));
  body.append(input);
  return wrap;
}

function createTextArea(
  field: string,
  label: string,
  value: string,
  onChange: (value: string) => void,
): HTMLElement {
  const { wrap, body } = createFieldWrap(label);
  const input = document.createElement('textarea');
  input.className = 'class-selector-input custom-content-editor-input custom-content-editor-textarea';
  input.value = value;
  input.dataset.field = field;
  input.addEventListener('input', () => onChange(input.value));
  body.append(input);
  return wrap;
}

function hasEquipmentEnhancementRows(
  activeSection: CustomEquipmentSection | null,
  recordId: string | undefined,
  managers: AppManagers,
): boolean {
  if (!activeSection || !recordId) {
    return false;
  }

  const recordReference = managers.customContentManager.getCustomRecordById(recordId);

  if (!recordReference || recordReference.kind !== activeSection.slice(0, -1)) {
    return false;
  }

  const record = recordReference.record as CharacterCustomWeapon | CharacterCustomArmor | CharacterCustomItem;
  return Array.isArray(record.enhancements) && record.enhancements.length > 0;
}

function getEquipmentEnhancementModelsForEditor(
  activeSection: CustomEquipmentSection | null,
  recordId: string | undefined,
  managers: AppManagers,
): CharacterCustomContentEnhancementEditorModel[] | null {
  if (!activeSection) {
    return null;
  }

  if (!hasEquipmentEnhancementRows(activeSection, recordId, managers)) {
    return [];
  }

  return customContentEditorFactoryRegistry[activeSection].getEnhancementModels(recordId, managers);
}

function getEquipmentEnhancementTemplate(
  activeSection: CustomEquipmentSection,
  managers: AppManagers,
): CharacterCustomContentEnhancementEditorModel {
  return customContentEditorFactoryRegistry[activeSection].getEnhancementTemplate(managers);
}

function createEquipmentEnhancementsForEditor(
  activeSection: CustomEquipmentSection,
  managers: AppManagers,
  enhancementModels: CharacterCustomContentEnhancementEditorModel[],
) {
  const kindBySection = {
    weapons: 'weapon',
    armor: 'armor',
    items: 'item',
  } as const;

  return managers.customContentManager.createEquipmentEnhancementsFromEditors(
    kindBySection[activeSection],
    enhancementModels.map((model) => ({
      enhancementId: model.enhancementId,
      enabled: true,
      target: model.values.target,
      operation: model.values.operation,
      amount: readEnhancementEditorAmount(model),
      duration: model.values.duration,
    })),
  );
}

function readEnhancementEditorAmount(
  model: CharacterCustomContentEnhancementEditorModel,
): EnhancementTemplateAmount {
  if (model.values.amountKind === 'dice') {
    return {
      kind: 'dice',
      count: readIntegerInput(model.values.diceCount),
      dieSize: readIntegerInput(model.values.dieSize) as EnhancementDieSize,
    };
  }

  return {
    kind: 'fixed',
    value: readIntegerInput(model.values.value),
  };
}

function createEnhancementOperationOption(value: ScalarEnhancementOperation): SelectOption {
  return {
    value,
    label: value === 'subtract' ? 'Subtract' : value === 'set' ? 'Set' : 'Add',
  };
}

function createEnhancementAmountKindOption(value: EnhancementAmountKind): SelectOption {
  return {
    value,
    label: value === 'dice' ? 'Dice' : 'Fixed',
  };
}

function getEnhancementTargetMetadata(
  model: CharacterCustomContentEnhancementEditorModel,
): EnhancementTargetMetadata | null {
  return model.fields.targetMetadata.find((entry) => entry.target === model.values.target) ?? null;
}

function getEnhancementOperationOptions(
  model: CharacterCustomContentEnhancementEditorModel,
): SelectOption[] {
  const operations = getEnhancementTargetMetadata(model)?.operations;
  return (operations ?? model.fields.operationOptions.map((option) => option.value as ScalarEnhancementOperation))
    .map(createEnhancementOperationOption);
}

function getEnhancementAmountKindOptions(
  model: CharacterCustomContentEnhancementEditorModel,
): SelectOption[] {
  const amountKinds = getEnhancementTargetMetadata(model)?.amountKinds;
  return (amountKinds ?? model.fields.amountKindOptions.map((option) => option.value as EnhancementAmountKind))
    .map(createEnhancementAmountKindOption);
}

function isIntegerText(value: string): boolean {
  return /^-?\d+$/.test(value.trim());
}

function isPositiveIntegerText(value: string): boolean {
  return /^\d+$/.test(value.trim()) && readIntegerInput(value) > 0;
}

function isSupportedEnhancementDieSize(
  model: CharacterCustomContentEnhancementEditorModel,
  value: string,
): boolean {
  return model.fields.dieSizeOptions.some((option) => option.value === value);
}

function isEnhancementEditorModelValid(model: CharacterCustomContentEnhancementEditorModel): boolean {
  const metadata = getEnhancementTargetMetadata(model);
  if (!metadata
    || !metadata.operations.includes(model.values.operation)
    || !metadata.amountKinds.includes(model.values.amountKind)) {
    return false;
  }

  if (model.values.amountKind === 'dice') {
    return isPositiveIntegerText(model.values.diceCount)
      && isSupportedEnhancementDieSize(model, model.values.dieSize);
  }

  return isIntegerText(model.values.value);
}

function areEnhancementEditorModelsValid(models: CharacterCustomContentEnhancementEditorModel[]): boolean {
  return models.every(isEnhancementEditorModelValid);
}

function getDefaultEnhancementDieSize(model: CharacterCustomContentEnhancementEditorModel): string {
  return model.fields.dieSizeOptions[0]?.value ?? '6';
}

function normalizeEnhancementEditorAmountFields(
  model: CharacterCustomContentEnhancementEditorModel,
): void {
  if (model.values.amountKind === 'dice') {
    model.values.value = '';
    model.values.diceCount = isPositiveIntegerText(model.values.diceCount) ? model.values.diceCount : '1';
    model.values.dieSize = isSupportedEnhancementDieSize(model, model.values.dieSize)
      ? model.values.dieSize
      : getDefaultEnhancementDieSize(model);
    return;
  }

  model.values.value = isIntegerText(model.values.value) ? model.values.value : '1';
  model.values.diceCount = '';
  model.values.dieSize = '';
}

function normalizeEnhancementEditorTargetFields(
  model: CharacterCustomContentEnhancementEditorModel,
): void {
  const metadata = getEnhancementTargetMetadata(model);
  if (!metadata) {
    return;
  }

  if (!metadata.operations.includes(model.values.operation)) {
    model.values.operation = metadata.operations[0] ?? 'add';
  }

  if (!metadata.amountKinds.includes(model.values.amountKind)) {
    model.values.amountKind = metadata.amountKinds[0] ?? 'fixed';
    normalizeEnhancementEditorAmountFields(model);
  }
}

function updateEnhancementEditorModelValue(
  model: CharacterCustomContentEnhancementEditorModel,
  field: EnhancementValueField,
  value: string | boolean,
): void {
  model.values[field] = value as never;

  if (field === 'target') {
    normalizeEnhancementEditorTargetFields(model);
    return;
  }

  if (field === 'amountKind') {
    normalizeEnhancementEditorAmountFields(model);
  }
}

function createEnhancementFieldKey(index: number, field: EnhancementValueField): string {
  return `${String(field)}-${String(index)}`;
}

function createEmptyEnhancementTableRowMessage(message: string, colSpan: number): HTMLTableRowElement {
  const row = createSharedTableRow();
  const cell = createSharedTableCell('', 'equipment-table-cell equipment-table-cell-empty');
  cell.colSpan = colSpan;
  cell.textContent = message;
  row.append(cell);
  return row;
}

function getNumberInputBounds(field: string): { min?: number; max?: number } {
  return NUMBER_INPUT_BOUNDS[field] ?? {};
}

function createNumberInput(
  field: string,
  label: string,
  value: string,
  onChange: (value: string) => void,
): HTMLElement {
  const { wrap, body } = createFieldWrap(label);
  body.classList.add('custom-content-editor-number-body');

  const { min, max } = getNumberInputBounds(field);
  const stepper = createNumberStepper({
    value,
    inputClassName: 'class-selector-input custom-content-editor-input',
    buttonClassName: 'custom-content-step-button',
    decreaseLabel: `Decrease ${label.toLowerCase()}`,
    increaseLabel: `Increase ${label.toLowerCase()}`,
    min,
    max,
    step: 1,
    allowEmpty: true,
    datasetField: field,
    onChange,
  });

  body.append(...Array.from(stepper.element.children));
  return wrap;
}

function createSelectInput(
  field: string,
  label: string,
  value: string,
  options: Array<{ value: string; label: string }>,
  onChange: (value: string) => void,
): HTMLElement {
  const { wrap, body } = createFieldWrap(label);
  const input = document.createElement('select');
  input.className = 'class-selector-input custom-content-editor-input';
  input.value = value;
  input.dataset.field = field;

  for (const option of options) {
    const optionElement = document.createElement('option');
    optionElement.value = option.value;
    optionElement.textContent = option.label;
    input.append(optionElement);
  }

  input.value = value;
  input.addEventListener('change', () => onChange(input.value));
  body.append(input);
  return wrap;
}

function createWeaponEditorState(record: CharacterCustomWeapon | null): CustomContentEditorState {
  return record ? createExistingWeaponEditorState(record) : createEmptyWeaponEditorState();
}

function createArmorEditorState(record: CharacterCustomArmor | null): CustomContentEditorState {
  return record ? createExistingArmorEditorState(record) : createEmptyArmorEditorState();
}

function createExistingArmorEditorState(record: CharacterCustomArmor): CustomContentEditorState {
  return {
    mode: 'edit',
    recordId: record.id,
    error: null,
    values: {
      name: readArmorEditorTextValue(record.name),
      armorScore: readArmorEditorNumberValue(record.armorScore, 3),
      armorSlots: readArmorEditorNumberValue(record.armorSlots, 3),
      tier: readArmorEditorNumberValue(record.tier, 1),
      thresholdMinor: readArmorEditorNumberValue(record.baseThresholds.minor, 0),
      thresholdMajor: readArmorEditorNumberValue(record.baseThresholds.major, 5),
      thresholdSevere: readArmorEditorNumberValue(record.baseThresholds.severe, 11),
      description: getCustomRecordDescription(record),
    },
  };
}

function readArmorEditorTextValue(value: string | undefined): string {
  return value ?? '';
}

function readArmorEditorNumberValue(value: number | undefined, fallback: number): string {
  return String(value ?? fallback);
}

function createEmptyArmorEditorState(): CustomContentEditorState {
  return {
    mode: 'create',
    recordId: undefined,
    error: null,
    values: {
      name: '',
      armorScore: '3',
      armorSlots: '3',
      tier: '1',
      thresholdMinor: '0',
      thresholdMajor: '5',
      thresholdSevere: '11',
      description: '',
    },
  };
}

function createItemEditorState(record: CharacterCustomItem | null): CustomContentEditorState {
  return {
    mode: record ? 'edit' : 'create',
    recordId: record?.id,
    error: null,
    values: {
      name: record?.name ?? '',
      itemType: record?.itemType ?? 'loot',
      description: getCustomRecordDescription(record),
    },
  };
}

function createEffectEditorState(record: CharacterCustomEffect | null): CustomContentEditorState {
  return {
    mode: record ? 'edit' : 'create',
    ...(record ? { recordId: record.id } : {}),
    error: null,
    values: {
      name: record?.sourceLabel?.trim() || '',
      description: getCustomRecordDescription(record),
    },
  };
}

const CUSTOM_CONTENT_SECTION_REGISTRY: Record<CustomContentSection, CustomContentSectionDescriptor> = {
  weapons: {
    title: 'Weapons',
    emptyMessage: 'No custom weapons have been defined yet.',
    createEntries: (customContent) => customContent.weapons.map((entry) => createCustomContentViewEntry('weapons', entry)),
  },
  armor: {
    title: 'Armor',
    emptyMessage: 'No custom armor has been defined yet.',
    createEntries: (customContent) => customContent.armor.map((entry) => createCustomContentViewEntry('armor', entry)),
  },
  items: {
    title: 'Items',
    emptyMessage: 'No custom items have been defined yet.',
    createEntries: (customContent) => customContent.items.map((entry) => createCustomContentViewEntry('items', entry)),
  },
  effects: {
    title: 'Effects',
    emptyMessage: 'No custom effects have been defined yet.',
    createEntries: (customContent) => customContent.effects.map((entry) => createCustomContentViewEntry('effects', entry)),
  },
};

const CUSTOM_CONTENT_EDITOR_FACTORY_REGISTRY: Record<CustomEquipmentSection, CustomContentEditorFactory> = {
  weapons: {
    createState: (recordReference) => createWeaponEditorState(recordReference?.kind === 'weapon' ? recordReference.record : null),
    createEmptyState: () => createWeaponEditorState(null),
    getEnhancementModels: (recordId, managers) => managers.customContentManager.getCustomWeaponEditorModel(recordId).enhancements,
    getEnhancementTemplate: (managers) => managers.customContentManager.getCustomWeaponEditorModel().enhancements[0],
    save: (managers, recordId, values, enhancementModels) => {
      const enhancements = createEquipmentEnhancementsForEditor('weapons', managers, enhancementModels);
      const input = {
        name: values.name,
        slot: values.slot as CharacterCustomWeapon['slot'],
        attackTrait: { kind: 'fixed' as const, traitId: values.traitId as Extract<CharacterCustomWeapon['attackTrait'], { kind: 'fixed' }>['traitId'] },
        range: values.range,
        damage: readWeaponEditorDamage(values.damageDie, values.damageType),
        burden: values.burden,
        tier: readIntegerInput(values.tier),
        description: values.description,
        enhancements,
      };
      return recordId
        ? managers.customContentManager.updateCustomWeapon(recordId, input)
        : managers.customContentManager.createCustomWeapon(input);
    },
  },
  armor: {
    createState: (recordReference) => createArmorEditorState(recordReference?.kind === 'armor' ? recordReference.record : null),
    createEmptyState: () => createArmorEditorState(null),
    getEnhancementModels: (recordId, managers) => managers.customContentManager.getCustomArmorEditorModel(recordId).enhancements,
    getEnhancementTemplate: (managers) => managers.customContentManager.getCustomArmorEditorModel().enhancements[0],
    save: (managers, recordId, values, enhancementModels) => {
      const enhancements = createEquipmentEnhancementsForEditor('armor', managers, enhancementModels);
      const input = {
        name: values.name,
        armorScore: readIntegerInput(values.armorScore),
        armorSlots: readIntegerInput(values.armorSlots),
        tier: readIntegerInput(values.tier),
        baseThresholds: {
          minor: readIntegerInput(values.thresholdMinor),
          major: readIntegerInput(values.thresholdMajor),
          severe: readIntegerInput(values.thresholdSevere),
        },
        description: values.description,
        enhancements,
      };
      return recordId
        ? managers.customContentManager.updateCustomArmor(recordId, input)
        : managers.customContentManager.createCustomArmor(input);
    },
  },
  items: {
    createState: (recordReference) => createItemEditorState(recordReference?.kind === 'item' ? recordReference.record : null),
    createEmptyState: () => createItemEditorState(null),
    getEnhancementModels: (recordId, managers) => managers.customContentManager.getCustomItemEditorModel(recordId).enhancements,
    getEnhancementTemplate: (managers) => managers.customContentManager.getCustomItemEditorModel().enhancements[0],
    save: (managers, recordId, values, enhancementModels) => {
      const enhancements = createEquipmentEnhancementsForEditor('items', managers, enhancementModels);
      const input = {
        name: values.name,
        itemType: values.itemType,
        description: values.description,
        enhancements,
      };
      return recordId
        ? managers.customContentManager.updateCustomItem(recordId, input)
        : managers.customContentManager.createCustomItem(input);
    },
  },
};

const customContentEditorFactoryRegistry = CUSTOM_CONTENT_EDITOR_FACTORY_REGISTRY;

function createEditorValueSnapshot(values: Record<string, string>): Array<[string, string]> {
  return Object.keys(values)
    .sort()
    .map((key) => [key, values[key] ?? '']);
}

function createEnhancementEditorSnapshot(
  models: CharacterCustomContentEnhancementEditorModel[],
): Array<Record<string, string>> {
  return models.map((model) => ({
    enhancementId: model.enhancementId ?? '',
    amountKind: String(model.values.amountKind),
    diceCount: String(model.values.diceCount),
    dieSize: String(model.values.dieSize),
    duration: String(model.values.duration),
    operation: String(model.values.operation),
    target: String(model.values.target),
    value: String(model.values.value),
  }));
}

function isCustomContentEditorDirty(
  state: CustomContentEditorState,
  enhancementModels: CharacterCustomContentEnhancementEditorModel[],
  baselineState: CustomContentEditorState,
  baselineEnhancementModels: CharacterCustomContentEnhancementEditorModel[],
): boolean {
  return JSON.stringify(createEditorValueSnapshot(state.values)) !== JSON.stringify(createEditorValueSnapshot(baselineState.values))
    || JSON.stringify(createEnhancementEditorSnapshot(enhancementModels)) !== JSON.stringify(createEnhancementEditorSnapshot(baselineEnhancementModels));
}

function getEffectEnhancementModelsForEditor(
  recordId: string | undefined,
  managers: AppManagers,
): CharacterCustomContentEnhancementEditorModel[] {
  if (!recordId) {
    return [];
  }

  const recordReference = managers.customContentManager.getCustomRecordById(recordId);
  if (!recordReference || recordReference.kind !== 'effect') {
    return [];
  }

  return managers.customContentManager.getCustomEffectEditorModel(recordId).effects[0]?.enhancements ?? [];
}

function getEffectEnhancementTemplate(
  managers: AppManagers,
): CharacterCustomContentEnhancementEditorModel {
  return managers.customContentManager.getSharedEnhancementEditorModel();
}

function appendCustomContentEditorError(
  section: HTMLElement,
  state: CustomContentEditorState,
): void {
  if (!state.error) {
    return;
  }

  const note = document.createElement('p');
  note.className = 'custom-content-editor-note custom-content-editor-note-error';
  note.textContent = state.error;
  section.append(note);
}

function createCustomEffectEditorSection(
  state: CustomContentEditorState,
  enhancementModels: CharacterCustomContentEnhancementEditorModel[],
  onStartCreate: () => void,
  onEnhancementValueChange: (
    index: number,
    field: keyof CharacterCustomContentEnhancementEditorModel['values'],
    value: string | boolean,
  ) => void,
  onAddEnhancement: () => void,
  onRemoveEnhancement: (index: number) => void,
  onSave: (recordId: string | undefined, values: Record<string, string>) => void,
  onDelete: (recordId: string) => void,
  isDirty: () => boolean,
): HTMLElement {
  const section = document.createElement('section');
  section.className = 'class-summary-section custom-content-detail-section custom-content-editor-section';

  const header = document.createElement('div');
  header.className = 'custom-content-editor-header';

  const headingGroup = document.createElement('div');
  headingGroup.className = 'class-summary-header';

  const eyebrow = document.createElement('p');
  eyebrow.className = 'view-eyebrow traits-detail-eyebrow';
  eyebrow.textContent = state.mode === 'edit' ? 'Editing' : 'Create';

  const title = document.createElement('h3');
  title.className = 'class-detail-heading custom-content-detail-title';
  title.textContent = state.mode === 'edit'
    ? `Edit ${state.values.name || 'Effect'}`
    : 'New Custom Effect';

  headingGroup.append(eyebrow, title);

  const actions = document.createElement('div');
  actions.className = 'custom-content-editor-actions';

  const newButton = document.createElement('button');
  newButton.type = 'button';
  newButton.className = 'secondary-button custom-content-editor-button';
  newButton.dataset.action = 'new-record';
  newButton.textContent = state.mode === 'edit' ? 'New Effect' : 'Reset';
  newButton.addEventListener('click', onStartCreate);

  const saveButton = document.createElement('button');
  saveButton.type = 'button';
  saveButton.className = 'secondary-button custom-content-editor-button';
  saveButton.dataset.action = 'save-record';
  saveButton.textContent = state.mode === 'edit' ? 'Save Effect' : 'Create Effect';
  const isSaveDisabled = (): boolean => enhancementModels.length === 0 || !areEnhancementEditorModelsValid(enhancementModels);
  saveButton.disabled = isSaveDisabled();
  saveButton.addEventListener('click', () => {
    if (!saveButton.disabled) {
      onSave(state.recordId, state.values);
    }
  });
  const dirtyStateController = createDirtyStateController(saveButton, {
    dirtyClassName: 'custom-content-editor-button-dirty',
    isDirty,
    isDisabled: isSaveDisabled,
  });
  const updateSaveButtonDirtyClass = (): void => dirtyStateController.update();
  updateSaveButtonDirtyClass();

  actions.append(newButton, saveButton);

  if (state.mode === 'edit' && state.recordId) {
    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.className = 'secondary-button custom-content-editor-button custom-content-editor-button-danger';
    deleteButton.dataset.action = 'delete-record';
    deleteButton.textContent = 'Delete';
    deleteButton.addEventListener('click', () => onDelete(state.recordId as string));
    actions.append(deleteButton);
  }

  header.append(headingGroup, actions);
  section.append(header);

  appendCustomContentEditorError(section, state);

  const grid = document.createElement('div');
  grid.className = 'custom-content-editor-grid';
  grid.append(createTextInput('name', 'Name', state.values.name, (value) => {
    state.values.name = value;
    state.error = null;
    updateSaveButtonDirtyClass();
  }));
  const descriptionField = createTextArea('description', 'Description', state.values.description, (value) => {
    state.values.description = value;
    state.error = null;
    updateSaveButtonDirtyClass();
  });
  descriptionField.classList.add('custom-content-editor-field-span');
  grid.append(descriptionField);

  const enhancementWrap = document.createElement('div');
  enhancementWrap.className = 'custom-content-enhancement-list';

  enhancementWrap.append(createEnhancementEditorTable(
    enhancementModels,
    (index, field, value) => {
      onEnhancementValueChange(index, field, value);
      updateSaveButtonDirtyClass();
    },
    {
      onAdd: onAddEnhancement,
      onRemove: onRemoveEnhancement,
      emptyMessage: 'Add an enhancement before saving this effect.',
    },
  ));

  section.append(grid, enhancementWrap);
  return section;
}

function createEnhancementEditorTable(
  models: CharacterCustomContentEnhancementEditorModel[],
  onValueChange: (
    index: number,
    field: EnhancementValueField,
    value: string | boolean,
  ) => void,
  options?: {
    onAdd?: () => void;
    onRemove?: (index: number) => void;
    fieldKey?: ((field: EnhancementValueField) => string) | null;
    emptyMessage?: string;
  },
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'equipment-table-wrap custom-content-enhancement-table-wrap';

  const actions = document.createElement('div');
  actions.className = 'custom-content-enhancement-list-actions';

  const addEnhancementButton = document.createElement('button');
  addEnhancementButton.type = 'button';
  addEnhancementButton.className = 'secondary-button custom-content-editor-button';
  addEnhancementButton.dataset.action = 'add-enhancement';
  addEnhancementButton.textContent = 'Add Enhancement';
  addEnhancementButton.addEventListener('click', () => options?.onAdd?.());
  actions.append(addEnhancementButton);
  wrap.append(actions);

  const headers = [
    'Target',
    'Operation',
    'Amount Type',
    'Amount',
    'Duration',
    '',
  ];

  const table = createSharedTable({
    className: 'equipment-table custom-content-enhancement-table',
    columns: headers.map((label) => ({ label })),
    entries: models.map((model, index) => ({ model, index })),
    emptyMessage: options?.emptyMessage ?? 'No enhancements have been added yet.',
    headCellClassName: 'equipment-table-head',
    emptyCellClassName: 'equipment-table-cell equipment-table-cell-empty',
    createRow: ({ model, index }) => {
      const row = createSharedTableRow();
      row.dataset.enhancementIndex = String(index);

      const getFieldKey = options?.fieldKey ?? ((field: EnhancementValueField) => createEnhancementFieldKey(index, field));
      const commitValue = (field: EnhancementValueField, value: string | boolean): void => {
        updateEnhancementEditorModelValue(model, field, value);
        onValueChange(index, field, value);
      };

      const targetCell = createSharedTableCell('', 'equipment-table-cell custom-content-enhancement-cell');
      targetCell.append(createInlineSelectInput(
        getFieldKey('target'),
        model.values.target,
        model.fields.targetOptions,
        (value) => {
          commitValue('target', value);
          renderOperationCell();
          renderAmountKindCell();
          renderAmountCell();
        },
      ));

      const operationCell = createSharedTableCell('', 'equipment-table-cell custom-content-enhancement-cell');
      const renderOperationCell = (): void => {
        const operationOptions = getEnhancementOperationOptions(model);
        operationCell.replaceChildren(createInlineSelectInput(
          getFieldKey('operation'),
          model.values.operation,
          operationOptions,
          (value) => commitValue('operation', value as ScalarEnhancementOperation),
          operationOptions.length <= 1,
        ));
      };

      const amountKindCell = createSharedTableCell('', 'equipment-table-cell custom-content-enhancement-cell');
      const renderAmountKindCell = (): void => {
        const amountKindOptions = getEnhancementAmountKindOptions(model);
        amountKindCell.replaceChildren(createInlineSelectInput(
          getFieldKey('amountKind'),
          model.values.amountKind,
          amountKindOptions,
          (value) => {
            commitValue('amountKind', value as EnhancementAmountKind);
            renderAmountCell();
          },
          amountKindOptions.length <= 1,
        ));
      };

      const valueCell = createSharedTableCell('', 'equipment-table-cell custom-content-enhancement-cell custom-content-enhancement-value-cell');
      const renderAmountCell = (): void => {
        valueCell.replaceChildren(...createAmountEditorControls(
          model,
          getFieldKey,
          (field, value) => commitValue(field, value),
        ));
      };

      const durationCell = createSharedTableCell('', 'equipment-table-cell custom-content-enhancement-cell');
      durationCell.append(createInlineSelectInput(
        getFieldKey('duration'),
        String(model.values.duration),
        model.fields.durationOptions,
        (value) => commitValue('duration', value as CharacterCustomContentEnhancementEditorDuration),
      ));

      const actionCell = createSharedTableCell('', 'equipment-table-cell custom-content-enhancement-action-cell');
      const removeButton = document.createElement('button');
      removeButton.type = 'button';
      removeButton.className = 'secondary-button custom-content-enhancement-remove';
      removeButton.dataset.action = `remove-enhancement-${String(index)}`;
      removeButton.textContent = 'Remove';
      removeButton.addEventListener('click', () => options?.onRemove?.(index));
      actionCell.append(removeButton);

      renderOperationCell();
      renderAmountKindCell();
      renderAmountCell();

      row.append(targetCell, operationCell, amountKindCell, valueCell, durationCell, actionCell);
      return row;
    },
  });

  wrap.append(table);
  return wrap;
}

function createAmountEditorControls(
  model: CharacterCustomContentEnhancementEditorModel,
  getFieldKey: (field: EnhancementValueField) => string,
  onValueChange: (field: EnhancementValueField, value: string) => void,
): HTMLElement[] {
  if (model.values.amountKind === 'dice') {
    return [
      createInlineDiceCountInput(
        getFieldKey('diceCount'),
        model.values.diceCount,
        (value) => onValueChange('diceCount', value),
      ),
      createInlineSelectInput(
        getFieldKey('dieSize'),
        model.values.dieSize,
        model.fields.dieSizeOptions,
        (value) => onValueChange('dieSize', value),
      ),
    ];
  }

  return [createInlineNumberInput(
    getFieldKey('value'),
    model.values.value,
    (value) => onValueChange('value', value),
  )];
}

function createInlineSelectInput(
  field: string,
  value: string,
  options: Array<{ value: string; label: string }>,
  onChange: (value: string) => void,
  disabled: boolean = false,
): HTMLSelectElement {
  const input = document.createElement('select');
  input.className = 'class-selector-input custom-content-editor-input custom-content-enhancement-row-input';
  input.value = value;
  input.dataset.field = field;
  input.disabled = disabled;

  for (const option of options) {
    const optionElement = document.createElement('option');
    optionElement.value = option.value;
    optionElement.textContent = option.label;
    input.append(optionElement);
  }

  input.value = value;
  input.addEventListener('change', () => onChange(input.value));
  return input;
}

function createInlineDiceCountInput(
  field: string,
  value: string,
  onChange: (value: string) => void,
): HTMLElement {
  return createNumberStepper({
    value,
    inputClassName: 'class-selector-input custom-content-editor-input custom-content-enhancement-row-input',
    buttonClassName: 'custom-content-step-button',
    decreaseLabel: 'Decrease dice count',
    increaseLabel: 'Increase dice count',
    min: 1,
    step: 1,
    allowEmpty: false,
    datasetField: field,
    onChange,
  }).element;
}

function createInlineNumberInput(
  field: string,
  value: string,
  onChange: (value: string) => void,
): HTMLElement {
  return createNumberStepper({
    value,
    inputClassName: 'class-selector-input custom-content-editor-input custom-content-enhancement-row-input',
    buttonClassName: 'custom-content-step-button',
    decreaseLabel: 'Decrease fixed amount',
    increaseLabel: 'Increase fixed amount',
    ariaLabel: 'Fixed amount',
    min: 1,
    step: 1,
    allowEmpty: true,
    datasetField: field,
    onChange,
  }).element;
}

function readIntegerInput(value: string): number {
  return Number.parseInt(value, 10);
}

type CustomContentEditorValueSetter = (field: string, value: string) => void;

const DEFAULT_WEAPON_EDITOR_VALUES = {
  name: '',
  slot: 'primary',
  traitId: 'agility',
  range: 'melee',
  damageDie: 'd8',
  damageType: 'physical',
  burden: 'one-handed',
  tier: '1',
  description: '',
};

function createEmptyWeaponEditorState(): CustomContentEditorState {
  return {
    mode: 'create',
    error: null,
    values: { ...DEFAULT_WEAPON_EDITOR_VALUES },
  };
}

function readWeaponEditorDamage(expression: string, type: string): WeaponDamage {
 const parsed=parseWeaponDamageExpression(expression);if(!parsed)throw new Error('Weapon damage must contain die terms and an optional numeric modifier.');return {...parsed,type:type as WeaponDamage['type']};
}

function createExistingWeaponEditorState(record: CharacterCustomWeapon): CustomContentEditorState {
  return {
    mode: 'edit',
    recordId: record.id,
    error: null,
    values: {
      name: record.name,
      slot: record.slot,
      traitId: record.attackTrait.kind === 'fixed' ? record.attackTrait.traitId : record.attackTrait.kind,
      range: record.range,
      damageDie: formatWeaponDamage(record.damage),
      damageType: record.damage.type,
      burden: record.burden,
      tier: String(record.tier),
      description: getCustomRecordDescription(record),
    },
  };
}

function appendWeaponEditorFields(
  grid: HTMLElement,
  state: CustomContentEditorState,
  managers: AppManagers,
  setValue: CustomContentEditorValueSetter,
): void {
  const model = managers.customContentManager.getCustomWeaponEditorModel();
  grid.append(
    createTextInput('name', 'Name', state.values.name, (value) => setValue('name', value)),
    createSelectInput('slot', 'Slot', state.values.slot, model.fields.slotOptions, (value) => setValue('slot', value)),
    createSelectInput('traitId', 'Trait', state.values.traitId, model.fields.traitOptions, (value) => setValue('traitId', value)),
    createSelectInput('range', 'Range', state.values.range, model.fields.rangeOptions, (value) => setValue('range', value)),
    createTextInput('damageDie', 'Damage Die', state.values.damageDie, (value) => setValue('damageDie', value)),
    createSelectInput('damageType', 'Damage Type', state.values.damageType, model.fields.damageTypeOptions, (value) => setValue('damageType', value)),
    createSelectInput('burden', 'Hands', state.values.burden, model.fields.burdenOptions, (value) => setValue('burden', value)),
    createNumberInput('tier', 'Tier', state.values.tier, (value) => setValue('tier', value)),
  );
}

function appendArmorEditorFields(
  grid: HTMLElement,
  state: CustomContentEditorState,
  managers: AppManagers,
  setValue: CustomContentEditorValueSetter,
): void {
  const model = managers.customContentManager.getCustomArmorEditorModel();
  grid.append(
    createTextInput('name', 'Name', state.values.name, (value) => setValue('name', value)),
    createNumberInput('armorScore', 'Armor Score', state.values.armorScore, (value) => setValue('armorScore', value)),
    createNumberInput('armorSlots', 'Armor Slots', state.values.armorSlots, (value) => setValue('armorSlots', value)),
    createSelectInput('tier', 'Tier', state.values.tier, model.fields.tierOptions, (value) => setValue('tier', value)),
    createNumberInput('thresholdMinor', 'Minor Threshold', state.values.thresholdMinor, (value) => setValue('thresholdMinor', value)),
    createNumberInput('thresholdMajor', 'Major Threshold', state.values.thresholdMajor, (value) => setValue('thresholdMajor', value)),
    createNumberInput('thresholdSevere', 'Severe Threshold', state.values.thresholdSevere, (value) => setValue('thresholdSevere', value)),
  );
}

function appendItemEditorFields(
  grid: HTMLElement,
  state: CustomContentEditorState,
  managers: AppManagers,
  setValue: CustomContentEditorValueSetter,
): void {
  const model = managers.customContentManager.getCustomItemEditorModel();
  const descriptionField = createTextArea('description', 'Description', state.values.description, (value) => setValue('description', value));
  descriptionField.classList.add('custom-content-editor-field-span');
  grid.append(
    createTextInput('name', 'Name', state.values.name, (value) => setValue('name', value)),
    createSelectInput('itemType', 'Type', state.values.itemType, model.fields.itemTypeOptions, (value) => setValue('itemType', value)),
    descriptionField,
  );
}

function appendCustomEquipmentEditorFields(
  grid: HTMLElement,
  activeSection: CustomEquipmentSection,
  state: CustomContentEditorState,
  managers: AppManagers,
  setValue: CustomContentEditorValueSetter,
): void {
  if (activeSection === 'weapons') {
    appendWeaponEditorFields(grid, state, managers, setValue);
    return;
  }

  if (activeSection === 'armor') {
    appendArmorEditorFields(grid, state, managers, setValue);
    return;
  }

  appendItemEditorFields(grid, state, managers, setValue);
}

function createCustomEquipmentEditorSection(
  activeSection: CustomEquipmentSection,
  state: CustomContentEditorState,
  enhancementModels: CharacterCustomContentEnhancementEditorModel[],
  managers: AppManagers,
  onStartCreate: () => void,
  onEnhancementValueChange: (
    index: number,
    field: EnhancementValueField,
    value: string | boolean,
  ) => void,
  onAddEnhancement: () => void,
  onRemoveEnhancement: (index: number) => void,
  onSave: (recordId: string | undefined, values: Record<string, string>) => void,
  onDelete: (recordId: string) => void,
  isDirty: () => boolean,
): HTMLElement {
  const section = document.createElement('section');
  section.className = 'class-summary-section custom-content-detail-section custom-content-editor-section';

  const header = document.createElement('div');
  header.className = 'custom-content-editor-header';

  const headingGroup = document.createElement('div');
  headingGroup.className = 'class-summary-header';

  const eyebrow = document.createElement('p');
  eyebrow.className = 'view-eyebrow traits-detail-eyebrow';
  eyebrow.textContent = state.mode === 'edit' ? 'Editing' : 'Create';

  const title = document.createElement('h3');
  title.className = 'class-detail-heading custom-content-detail-title';
  title.textContent = state.mode === 'edit'
    ? `Edit ${state.values.name || humanizeLabel(activeSection.slice(0, -1))}`
    : `New Custom ${humanizeLabel(activeSection.slice(0, -1))}`;

  headingGroup.append(eyebrow, title);

  const actions = document.createElement('div');
  actions.className = 'custom-content-editor-actions';

  const newButton = document.createElement('button');
  newButton.type = 'button';
  newButton.className = 'secondary-button custom-content-editor-button';
  newButton.dataset.action = 'new-record';
  newButton.textContent = state.mode === 'edit' ? `New ${humanizeLabel(activeSection.slice(0, -1))}` : 'Reset';
  newButton.addEventListener('click', onStartCreate);

  const saveButton = document.createElement('button');
  saveButton.type = 'button';
  saveButton.className = 'secondary-button custom-content-editor-button';
  saveButton.dataset.action = 'save-record';
  saveButton.textContent = state.mode === 'edit' ? 'Save Changes' : 'Create Record';
  const isSaveDisabled = (): boolean => !areEnhancementEditorModelsValid(enhancementModels);
  saveButton.disabled = isSaveDisabled();
  saveButton.addEventListener('click', () => {
    if (!saveButton.disabled) {
      onSave(state.recordId, state.values);
    }
  });
  const dirtyStateController = createDirtyStateController(saveButton, {
    dirtyClassName: 'custom-content-editor-button-dirty',
    isDirty,
    isDisabled: isSaveDisabled,
  });
  const updateSaveButtonDirtyClass = (): void => dirtyStateController.update();
  updateSaveButtonDirtyClass();

  actions.append(newButton, saveButton);

  if (state.mode === 'edit' && state.recordId) {
    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.className = 'secondary-button custom-content-editor-button custom-content-editor-button-danger';
    deleteButton.dataset.action = 'delete-record';
    deleteButton.textContent = 'Delete';
    deleteButton.addEventListener('click', () => onDelete(state.recordId as string));
    actions.append(deleteButton);
  }

  header.append(headingGroup, actions);
  section.append(header);

  appendCustomContentEditorError(section, state);

  const grid = document.createElement('div');
  grid.className = 'custom-content-editor-grid';
  const setValue = (field: string, value: string): void => {
    state.values[field] = value;
    state.error = null;
    updateSaveButtonDirtyClass();
  };

  appendCustomEquipmentEditorFields(grid, activeSection, state, managers, setValue);

  if (activeSection !== 'items') {
    const descriptionField = createTextArea('description', 'Description', state.values.description, (value) => setValue('description', value));
    descriptionField.classList.add('custom-content-editor-field-span');
    grid.append(descriptionField);
  }

  const enhancementWrap = document.createElement('div');
  enhancementWrap.className = 'custom-content-enhancement-list';

  enhancementWrap.append(createEnhancementEditorTable(
    enhancementModels,
    (index, field, value) => {
      onEnhancementValueChange(index, field, value);
      updateSaveButtonDirtyClass();
    },
    {
      onAdd: onAddEnhancement,
      onRemove: onRemoveEnhancement,
      emptyMessage: 'No enhancements have been added yet.',
    },
  ));

  section.append(grid, enhancementWrap);
  return section;
}

function cloneEnhancementEditorModel(
  model: CharacterCustomContentEnhancementEditorModel,
): CharacterCustomContentEnhancementEditorModel {
  return {
    ...model,
    values: { ...model.values },
    fields: {
      targetOptions: [...model.fields.targetOptions],
      operationOptions: [...model.fields.operationOptions],
      amountKindOptions: [...model.fields.amountKindOptions],
      dieSizeOptions: [...model.fields.dieSizeOptions],
      durationOptions: [...model.fields.durationOptions],
      targetMetadata: model.fields.targetMetadata.map((entry) => ({
        target: entry.target,
        displayName: entry.displayName,
        category: entry.category,
        operations: [...entry.operations],
        amountKinds: [...entry.amountKinds],
      })),
    },
  };
}

function clearCustomContentTableSelection(tableWrap: HTMLElement): void {
  const rows = findElementsByClassName<HTMLTableRowElement>(tableWrap, 'equipment-table-row');
  for (const row of rows) {
    setEquipmentTableRowSelected(row, false);
  }
}

function syncCustomContentTableSelection(tableWrap: HTMLElement, selectedEntryId: string | undefined): void {
  const rows = findElementsByClassName<HTMLTableRowElement>(tableWrap, 'equipment-table-row');
  for (const row of rows) {
    setEquipmentTableRowSelected(row, row.dataset.entryId === selectedEntryId);
  }
}

function createCustomContentDeleteWarning(
  managers: AppManagers,
  recordId: string,
  fallbackName: string,
): string {
  const inspection = managers.customContentManager.inspectCustomRecordDelete(recordId);
  if (!inspection || inspection.references.length === 0) {
    return `Delete ${fallbackName}?`;
  }

  const references = inspection.references
    .map((reference) => `${reference.count} ${reference.kind}`)
    .join(', ');
  return `Delete ${inspection.record.record.name}? This will also clean ${references}.`;
}

function confirmCustomContentDelete(message: string): boolean {
  return typeof window !== 'undefined' && typeof window.confirm === 'function'
    ? window.confirm(message)
    : true;
}

function createEffectEnhancementInputs(
  enhancementModels: CharacterCustomContentEnhancementEditorModel[],
) {
  return enhancementModels.map((model) => ({
    enhancementId: model.enhancementId,
    enabled: true,
    target: model.values.target,
    operation: model.values.operation,
    amount: readEnhancementEditorAmount(model),
    duration: model.values.duration,
  }));
}

function createCustomContentIntro(view: AppView): HTMLElement {
  const intro = document.createElement('div');
  intro.className = 'class-intro';

  const eyebrow = document.createElement('p');
  eyebrow.className = 'view-eyebrow';
  eyebrow.textContent = 'Character-owned catalog';

  const title = document.createElement('h2');
  title.className = 'view-title';
  title.textContent = view.title;

  const description = document.createElement('p');
  description.className = 'view-description custom-content-description';
  description.textContent = 'Create custom weapons, armor, items, and effects here. Equipment use still happens through the normal Equipment flow.';

  intro.append(eyebrow, title, description);
  return intro;
}

function createCustomContentSummary(customContent: CharacterCustomContentState): HTMLElement {
  const summary = document.createElement('div');
  summary.className = 'domain-cards-summary custom-content-summary';

  for (const item of [
    `Weapons: ${customContent.weapons.length}`,
    `Armor: ${customContent.armor.length}`,
    `Items: ${customContent.items.length}`,
    `Effects: ${customContent.effects.length}`,
  ]) {
    const pill = document.createElement('p');
    pill.className = 'domain-cards-summary-pill';
    pill.textContent = item;
    summary.append(pill);
  }

  return summary;
}

function createCustomContentSectionPanel(
  activeSection: CustomContentSection,
  onSectionChange: (section: CustomContentSection) => void,
): HTMLElement {
  const descriptor = CUSTOM_CONTENT_SECTION_REGISTRY[activeSection];
  const sectionPanel = document.createElement('section');
  sectionPanel.className = 'equipment-section custom-content-section';

  const sectionHeader = document.createElement('div');
  sectionHeader.className = 'equipment-section-header equipment-section-header-catalog';

  const headingGroup = document.createElement('div');
  headingGroup.className = 'equipment-catalog-heading-group';

  const sectionTitle = document.createElement('h3');
  sectionTitle.className = 'class-summary-heading';
  sectionTitle.textContent = descriptor.title;

  headingGroup.append(sectionTitle);
  sectionHeader.append(headingGroup);
  sectionPanel.append(sectionHeader, createCustomContentSectionTabs(activeSection, onSectionChange));
  return sectionPanel;
}

function getEffectRecordForEditor(
  managers: AppManagers,
  recordId: string | undefined,
): CharacterCustomEffect | null {
  const recordReference = managers.customContentManager.getCustomRecordById(recordId);
  return recordReference?.kind === 'effect' ? recordReference.record : null;
}

function createEffectEditorStateForRecord(
  managers: AppManagers,
  recordId: string | undefined,
): CustomContentEditorState {
  return createEffectEditorState(getEffectRecordForEditor(managers, recordId));
}

function isExistingCustomContentEntry(
  entries: CustomContentViewEntry[],
  entryId: string | undefined,
): boolean {
  return !!entryId && entries.some((entry) => entry.id === entryId);
}

function renderEffectDetailsPane(
  detailsPane: HTMLElement,
  state: CustomContentEditorState,
  enhancementModels: CharacterCustomContentEnhancementEditorModel[],
  managers: AppManagers,
  tableWrap: HTMLElement,
  getEnhancementModels: () => CharacterCustomContentEnhancementEditorModel[],
  setState: (state: CustomContentEditorState) => void,
  setEnhancementModels: (models: CharacterCustomContentEnhancementEditorModel[]) => void,
  clearSelection: () => void,
  onCustomContentChanged: (entryId: string | undefined) => void,
  isDirty: () => boolean,
  rerender: () => void,
): void {
  detailsPane.replaceChildren(createCustomEffectEditorSection(
    state,
    enhancementModels,
    () => {
      clearSelection();
      setState(createEffectEditorState(null));
      setEnhancementModels([]);
      clearCustomContentTableSelection(tableWrap);
      rerender();
    },
    (index, field, value) => {
      if (!enhancementModels[index]) {
        return;
      }
      enhancementModels[index].values[field] = value as never;
      setState({ ...state, error: null });
    },
    () => {
      setEnhancementModels([cloneEnhancementEditorModel(getEffectEnhancementTemplate(managers))]);
      setState({ ...state, error: null });
      rerender();
    },
    (index) => {
      setEnhancementModels(getEnhancementModels().filter((_, currentIndex) => currentIndex !== index));
      setState({ ...state, error: null });
      rerender();
    },
    (recordId, values) => {
      try {
        if (enhancementModels.length === 0) {
          throw new Error('Add an enhancement before saving this effect.');
        }

        const createdOrUpdated = recordId
          ? managers.customContentManager.updateCustomEffectFromEditor(recordId, {
            name: values.name,
            description: values.description,
            enhancements: createEffectEnhancementInputs(enhancementModels),
          })
          : managers.customContentManager.createCustomEffectFromEditor({
            name: values.name,
            description: values.description,
            enhancements: createEffectEnhancementInputs(enhancementModels),
          });

        onCustomContentChanged(createdOrUpdated?.id);
      } catch (error) {
        setState({
          ...state,
          error: error instanceof Error ? error.message : 'Unable to save this custom effect.',
        });
        rerender();
      }
    },
    (recordId) => {
      const warning = createCustomContentDeleteWarning(managers, recordId, state.values.name || 'this custom effect');
      if (!confirmCustomContentDelete(warning)) {
        return;
      }

      managers.customContentManager.deleteCustomRecord(recordId);
      onCustomContentChanged(undefined);
    },
    isDirty,
  ));
}

function renderEquipmentDetailsPane(
  detailsPane: HTMLElement,
  activeSection: CustomEquipmentSection,
  state: CustomContentEditorState,
  enhancementModels: CharacterCustomContentEnhancementEditorModel[],
  managers: AppManagers,
  tableWrap: HTMLElement,
  getEnhancementModels: () => CharacterCustomContentEnhancementEditorModel[],
  setState: (state: CustomContentEditorState) => void,
  setEnhancementModels: (models: CharacterCustomContentEnhancementEditorModel[]) => void,
  clearSelection: () => void,
  onCustomContentChanged: (entryId: string | undefined) => void,
  isDirty: () => boolean,
  rerender: () => void,
): void {
  detailsPane.replaceChildren(createCustomEquipmentEditorSection(
    activeSection,
    state,
    enhancementModels,
    managers,
    () => {
      clearSelection();
      setState(customContentEditorFactoryRegistry[activeSection].createEmptyState());
      setEnhancementModels([]);
      clearCustomContentTableSelection(tableWrap);
      rerender();
    },
    (index, field, value) => {
      if (!enhancementModels[index]) {
        return;
      }
      enhancementModels[index].values[field] = value as never;
      setState({ ...state, error: null });
    },
    () => {
      const currentModels = getEnhancementModels();
      setEnhancementModels([
        ...currentModels,
        cloneEnhancementEditorModel(getEquipmentEnhancementTemplate(activeSection, managers)),
      ]);
      rerender();
    },
    (index) => {
      setEnhancementModels(getEnhancementModels().filter((_, currentIndex) => currentIndex !== index));
      setState({ ...state, error: null });
      rerender();
    },
    (recordId, values) => {
      try {
        const createdOrUpdated = customContentEditorFactoryRegistry[activeSection].save(
          managers,
          recordId,
          values,
          enhancementModels,
        );

        onCustomContentChanged(createdOrUpdated?.id);
      } catch (error) {
        setState({
          ...state,
          error: error instanceof Error ? error.message : 'Unable to save this custom record.',
        });
        rerender();
      }
    },
    (recordId) => {
      const warning = createCustomContentDeleteWarning(managers, recordId, state.values.name || 'this custom record');
      if (!confirmCustomContentDelete(warning)) {
        return;
      }

      managers.customContentManager.deleteCustomRecord(recordId);
      onCustomContentChanged(undefined);
    },
    isDirty,
  ));
}

function isCurrentEffectEditorDirty(
  state: CustomContentEditorState,
  enhancementModels: CharacterCustomContentEnhancementEditorModel[],
  managers: AppManagers,
): boolean {
  const baselineRecord = getEffectRecordForEditor(managers, state.recordId);
  return isCustomContentEditorDirty(
    state,
    enhancementModels,
    createEffectEditorState(baselineRecord),
    getEffectEnhancementModelsForEditor(state.recordId, managers),
  );
}

function isCurrentEquipmentEditorDirty(
  activeSection: CustomEquipmentSection | null,
  state: CustomContentEditorState | null,
  enhancementModels: CharacterCustomContentEnhancementEditorModel[] | null,
  managers: AppManagers,
): boolean {
  if (!activeSection || !state) {
    return false;
  }

  const recordReference = managers.customContentManager.getCustomRecordById(state.recordId);
  const baselineState = customContentEditorFactoryRegistry[activeSection].createState(recordReference);
  return isCustomContentEditorDirty(
    state,
    enhancementModels ?? [],
    baselineState,
    getEquipmentEnhancementModelsForEditor(activeSection, state.recordId, managers) ?? [],
  );
}

function renderCustomContentDetailsPane(
  activeSection: CustomContentSection,
  activeEquipmentSection: CustomEquipmentSection | null,
  detailsPane: HTMLElement,
  managers: AppManagers,
  tableWrap: HTMLElement,
  effectEditorState: CustomContentEditorState,
  effectEnhancementModels: CharacterCustomContentEnhancementEditorModel[],
  editorState: CustomContentEditorState | null,
  equipmentEnhancementModels: CharacterCustomContentEnhancementEditorModel[] | null,
  getEffectEnhancementModels: () => CharacterCustomContentEnhancementEditorModel[],
  getEquipmentEnhancementModels: () => CharacterCustomContentEnhancementEditorModel[],
  setEffectEditorState: (state: CustomContentEditorState) => void,
  setEffectEnhancementModels: (models: CharacterCustomContentEnhancementEditorModel[]) => void,
  setEditorState: (state: CustomContentEditorState) => void,
  setEquipmentEnhancementModels: (models: CharacterCustomContentEnhancementEditorModel[]) => void,
  clearSelection: () => void,
  onCustomContentChanged: (entryId: string | undefined) => void,
  isEffectEditorDirty: () => boolean,
  isEquipmentEditorDirty: () => boolean,
  rerender: () => void,
): void {
  if (activeSection === 'effects') {
    renderEffectDetailsPane(
      detailsPane,
      effectEditorState,
      effectEnhancementModels,
      managers,
      tableWrap,
      getEffectEnhancementModels,
      setEffectEditorState,
      setEffectEnhancementModels,
      clearSelection,
      onCustomContentChanged,
      isEffectEditorDirty,
      rerender,
    );
    return;
  }

  if (!activeEquipmentSection || !editorState) {
    detailsPane.replaceChildren(createCustomContentEmptyState('Choose a section to begin authoring custom equipment.'));
    return;
  }

  renderEquipmentDetailsPane(
    detailsPane,
    activeEquipmentSection,
    editorState,
    equipmentEnhancementModels ?? [],
    managers,
    tableWrap,
    getEquipmentEnhancementModels,
    setEditorState,
    setEquipmentEnhancementModels,
    clearSelection,
    onCustomContentChanged,
    isEquipmentEditorDirty,
    rerender,
  );
}

function selectCustomContentEntry(
  activeSection: CustomContentSection,
  activeEquipmentSection: CustomEquipmentSection | null,
  activeEntries: CustomContentViewEntry[],
  entryId: string,
  managers: AppManagers,
  tableWrap: HTMLElement,
  setSelectedEntryId: (entryId: string) => void,
  setSelectedEntry: (entry: CustomContentViewEntry | null) => void,
  setEditorState: (state: CustomContentEditorState) => void,
  setEquipmentEnhancementModels: (models: CharacterCustomContentEnhancementEditorModel[] | null) => void,
  setEffectEditorState: (state: CustomContentEditorState) => void,
  setEffectEnhancementModels: (models: CharacterCustomContentEnhancementEditorModel[]) => void,
  renderDetailsPane: () => void,
  onSelectedEntryChange: (section: CustomContentSection, entryId: string | undefined) => void,
): void {
  setSelectedEntryId(entryId);
  setSelectedEntry(activeEntries.find((entry) => entry.id === entryId) ?? null);
  syncCustomContentTableSelection(tableWrap, entryId);

  if (activeEquipmentSection) {
    const recordReference = managers.customContentManager.getCustomRecordById(entryId);
    setEditorState(customContentEditorFactoryRegistry[activeEquipmentSection].createState(recordReference));
    setEquipmentEnhancementModels(getEquipmentEnhancementModelsForEditor(activeEquipmentSection, entryId, managers));
  } else {
    setEffectEditorState(createEffectEditorStateForRecord(managers, entryId));
    setEffectEnhancementModels(getEffectEnhancementModelsForEditor(entryId, managers));
  }

  renderDetailsPane();
  onSelectedEntryChange(activeSection, entryId);
}

export function createCustomContentMessage(
  view: AppView,
  managers: AppManagers,
  sessionState: AppSessionUiState['customContent'],
  onSectionChange: (section: CustomContentSection) => void,
  onSelectedEntryChange: (section: CustomContentSection, entryId: string | undefined) => void,
  onCustomContentChanged: (section: CustomContentSection, entryId: string | undefined) => void,
): HTMLElement {
  const customContent = managers.customContentManager.getCustomContent();
  const wrapper = document.createElement('section');
  wrapper.className = 'view-card custom-content-card';

  const layout = document.createElement('div');
  layout.className = 'traits-layout custom-content-layout';

  const tablePane = document.createElement('div');
  tablePane.className = 'traits-table-pane custom-content-table-pane';
  tablePane.append(createCustomContentIntro(view), createCustomContentSummary(customContent));

  const activeSection = sessionState.section;
  const activeSectionDescriptor = CUSTOM_CONTENT_SECTION_REGISTRY[activeSection];
  const activeEntries = activeSectionDescriptor.createEntries(customContent);
  const sectionPanel = createCustomContentSectionPanel(activeSection, onSectionChange);

  let selectedEntryId = sessionState.selectedIds[activeSection];
  if (!isExistingCustomContentEntry(activeEntries, selectedEntryId)) {
    selectedEntryId = undefined;
  }

  let selectedEntry = activeEntries.find((entry) => entry.id === selectedEntryId) ?? null;
  const detailsPane = document.createElement('div');
  detailsPane.className = 'traits-details-pane custom-content-details-pane';

  const activeEquipmentSection = activeSection === 'effects' ? null : activeSection;
  let effectEditorState = createEffectEditorStateForRecord(managers, selectedEntryId);
  let effectEnhancementModels = getEffectEnhancementModelsForEditor(selectedEntryId, managers);
  let equipmentEnhancementModels = getEquipmentEnhancementModelsForEditor(
    activeEquipmentSection,
    selectedEntryId,
    managers,
  );

  let editorState = activeEquipmentSection
    ? customContentEditorFactoryRegistry[activeEquipmentSection].createState(
      managers.customContentManager.getCustomRecordById(selectedEntryId),
    )
    : null;

  const renderDetailsPane = (): void => {
    renderCustomContentDetailsPane(
      activeSection,
      activeEquipmentSection,
      detailsPane,
      managers,
      tableWrap,
      effectEditorState,
      effectEnhancementModels,
      editorState,
      equipmentEnhancementModels,
      () => effectEnhancementModels,
      () => equipmentEnhancementModels ?? [],
      (nextState) => { effectEditorState = nextState; },
      (models) => { effectEnhancementModels = models; },
      (nextState) => { editorState = nextState; },
      (models) => { equipmentEnhancementModels = models; },
      () => {
        selectedEntryId = undefined;
        selectedEntry = null;
        onSelectedEntryChange(activeSection, undefined);
      },
      (entryId) => onCustomContentChanged(activeSection, entryId),
      () => isCurrentEffectEditorDirty(effectEditorState, effectEnhancementModels, managers),
      () => isCurrentEquipmentEditorDirty(activeEquipmentSection, editorState, equipmentEnhancementModels, managers),
      renderDetailsPane,
    );
  };

  const tableWrap = createCustomContentTable(
    activeEntries,
    activeSectionDescriptor.emptyMessage,
    selectedEntry?.id,
    (entryId) => {
      selectCustomContentEntry(
        activeSection,
        activeEquipmentSection,
        activeEntries,
        entryId,
        managers,
        tableWrap,
        (nextEntryId) => { selectedEntryId = nextEntryId; },
        (entry) => { selectedEntry = entry; },
        (nextState) => { editorState = nextState; },
        (models) => { equipmentEnhancementModels = models; },
        (nextState) => { effectEditorState = nextState; },
        (models) => { effectEnhancementModels = models; },
        renderDetailsPane,
        onSelectedEntryChange,
      );
    },
  );

  renderDetailsPane();

  sectionPanel.append(tableWrap);
  tablePane.append(sectionPanel);
  layout.append(tablePane, detailsPane);
  wrapper.append(layout);
  return wrapper;
}
