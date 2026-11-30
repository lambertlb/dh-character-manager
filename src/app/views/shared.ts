import type {
  BuildCompletionRequirementId,
  EquipmentCatalogEntry,
  IBuildCompletionProvider,
} from '../types';
import { buildEquipmentDetailModel } from './detailManagers';
import type { DetailModel } from './detailManagers';

export {
  formatSignedValue,
  humanizeLabel,
  isRecord,
  joinNamedIds,
  normalizeChoiceCaption,
  readLevelRange,
  readNamedLookup,
  readOptionalString,
  readStringArray,
} from '../readModelParsing';

export function createInfoRow(label: string, value: string): HTMLElement {
  const row = document.createElement('div');
  row.className = 'info-row';

  const term = document.createElement('dt');
  term.className = 'info-label';
  term.textContent = label;

  const detail = document.createElement('dd');
  detail.className = 'info-value';
  detail.textContent = value;

  row.append(term, detail);
  return row;
}

export interface AppInfoPanelContent {
  title: string;
  subtitle?: string;
  body?: string;
  lines?: string[];
}

export type SharedSortDirection = 'asc' | 'desc';
export type NumberStepperChangeSource = 'input' | 'step';

export const BUILD_COMPLETION_DESCRIPTION_ID = 'build-completion-incomplete-description';

function updateCompletionDescription(element: HTMLElement, incomplete: boolean): void {
  const descriptionIds = new Set((element.getAttribute('aria-describedby') ?? '').split(/\s+/u).filter(Boolean));
  if (incomplete) {
    descriptionIds.add(BUILD_COMPLETION_DESCRIPTION_ID);
  } else {
    descriptionIds.delete(BUILD_COMPLETION_DESCRIPTION_ID);
  }
  if (descriptionIds.size > 0) {
    element.setAttribute('aria-describedby', [...descriptionIds].join(' '));
  } else {
    element.removeAttribute('aria-describedby');
  }
}

export function markBuildCompletionTarget<TElement extends HTMLElement>(
  element: TElement,
  requirementIds: readonly BuildCompletionRequirementId[],
): TElement {
  element.dataset.buildCompletionRequirementIds = requirementIds.join(' ');
  return element;
}

export function applyBuildCompletionIndicators(
  root: HTMLElement,
  providers: readonly IBuildCompletionProvider[],
): void {
  const missingIds = new Set(providers.flatMap((provider) => provider.missingRequirementIds));
  const visit = (element: HTMLElement): void => {
    const requirementIds = (element.dataset.buildCompletionRequirementIds ?? '').split(/\s+/u).filter(Boolean);
    if (requirementIds.length > 0) {
      const incomplete = requirementIds.some((requirementId) => missingIds.has(
        requirementId as BuildCompletionRequirementId,
      ));
      element.classList[incomplete ? 'add' : 'remove']('build-completion-target--incomplete');
      updateCompletionDescription(element, incomplete);
    }
    for (const child of Array.from(element.children)) {
      visit(child as HTMLElement);
    }
  };
  visit(root);
}

export interface SharedSortState<TKey extends string> {
  key: TKey;
  direction: SharedSortDirection;
}

export interface SharedTableColumn<TKey extends string = string> {
  label: string;
  className?: string;
  sortKey?: TKey;
}

export interface SharedTableOptions<TEntry, TKey extends string = string> {
  className: string;
  columns: Array<SharedTableColumn<TKey>>;
  entries: TEntry[];
  emptyMessage: string;
  emptyCellClassName?: string;
  headCellClassName?: string;
  sortButtonClassName?: string;
  sortState?: SharedSortState<TKey>;
  onSortChange?: (sortState: SharedSortState<TKey>) => void;
  createRow: (entry: TEntry) => HTMLTableRowElement;
}

export interface SelectionControllerOptions {
  baseClassName?: string;
  selectedClassName?: string;
  selectedDatasetKey?: string;
  interactiveSelector?: string;
}

export interface SelectionBindingOptions {
  row: HTMLTableRowElement;
  id: string;
  selected: boolean;
  onSelect: (id: string) => void;
}

export interface SelectionController {
  setSelected(row: HTMLElement, selected: boolean): void;
  shouldActivate(target: EventTarget | null): boolean;
  bindRow(options: SelectionBindingOptions): void;
}

interface SelectionControllerConfig {
  baseClassName?: string;
  selectedClassName: string;
  selectedDatasetKey: string;
  interactiveSelector?: string;
}

export interface FilterOption {
  value: string;
  label: string;
}

interface BaseFilterControlOptions {
  label: string;
  fieldClassName: string;
  labelClassName: string;
  inputClassName: string;
}

export interface TextFilterControlOptions extends BaseFilterControlOptions {
  kind: 'text' | 'search';
  value: string;
  placeholder?: string;
  datasetRole?: string;
  onChange: (value: string) => void;
}

export interface SelectFilterControlOptions extends BaseFilterControlOptions {
  kind: 'select';
  value?: string;
  options: FilterOption[];
  emptyLabel?: string;
  onChange: (value: string | undefined) => void;
}

export type FilterControlOptions = TextFilterControlOptions | SelectFilterControlOptions;

export interface NumberStepperOptions {
  value: string;
  inputClassName: string;
  buttonClassName: string;
  decreaseLabel: string;
  increaseLabel: string;
  ariaLabel?: string;
  min?: number;
  max?: number;
  step?: number;
  allowEmpty?: boolean;
  disabled?: boolean;
  datasetField?: string;
  onChange: (value: string, source: NumberStepperChangeSource) => void;
}

export interface NumberStepperControl {
  element: HTMLElement;
  input: HTMLInputElement;
  setValue(value: string): void;
}

export interface DirtyStateControllerOptions {
  dirtyClassName: string;
  isDirty: () => boolean;
  isDisabled?: () => boolean;
  warningElement?: HTMLElement;
  getWarningText?: () => string;
}

export interface DirtyStateController {
  update(): void;
}

let showAppInfoControlIcons = true;

export function setAppInfoControlIconVisibility(showDetailsIcons: boolean): void {
  showAppInfoControlIcons = showDetailsIcons;
}

function getAppInfoPanelBodyLines(content: AppInfoPanelContent): string[] {
  return content.lines?.filter((line) => line.trim().length > 0) ?? [];
}

export function createAppInfoPanel(
  content: AppInfoPanelContent,
  onClose: () => void,
): HTMLElement {
  const overlay = document.createElement('div');
  overlay.className = 'app-info-panel-overlay';

  const backdrop = document.createElement('div');
  backdrop.className = 'app-info-panel-backdrop';
  backdrop.addEventListener('click', onClose);

  const panel = document.createElement('aside');
  panel.className = 'app-info-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', content.title);

  const header = document.createElement('div');
  header.className = 'app-info-panel-header';

  const headingGroup = document.createElement('div');
  headingGroup.className = 'app-info-panel-heading';

  const title = document.createElement('h3');
  title.className = 'app-info-panel-title';
  title.textContent = content.title;
  headingGroup.append(title);

  if (content.subtitle && content.subtitle.trim().length > 0) {
    const subtitle = document.createElement('p');
    subtitle.className = 'app-info-panel-subtitle';
    subtitle.textContent = content.subtitle;
    headingGroup.append(subtitle);
  }

  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'app-info-panel-close';
  closeButton.textContent = 'Close';
  closeButton.addEventListener('click', onClose);

  header.append(headingGroup, closeButton);

  const details = document.createElement('div');
  details.className = 'app-info-panel-details';

  if (content.body && content.body.trim().length > 0) {
    const body = document.createElement('p');
    body.className = 'app-info-panel-body';
    body.textContent = content.body;
    details.append(body);
  }

  const lines = getAppInfoPanelBodyLines(content);

  if (lines.length > 0) {
    const list = document.createElement('ul');
    list.className = 'app-info-panel-lines';

    for (const line of lines) {
      const item = document.createElement('li');
      item.className = 'app-info-panel-line';
      item.textContent = line;
      list.append(item);
    }

    details.append(list);
  }

  panel.append(header, details);
  overlay.append(backdrop, panel);
  return overlay;
}

function removeElement(element: HTMLElement): void {
  if (typeof element.remove === 'function') {
    element.remove();
    return;
  }

  element.parentElement?.removeChild(element);
}

export function openAppInfoPanel(
  content: AppInfoPanelContent,
  mount: HTMLElement | null = document.body,
): () => void {
  let panel: HTMLElement | null = null;
  let closed = false;

  const close = () => {
    if (closed) {
      return;
    }

    closed = true;
    document.removeEventListener?.('keydown', onKeyDown);

    if (panel) {
      removeElement(panel);
      panel = null;
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') {
      return;
    }

    event.preventDefault();
    close();
  };

  panel = createAppInfoPanel(content, close);
  mount?.append(panel);
  document.addEventListener('keydown', onKeyDown);

  return close;
}

function openInfoPanelFromAssociatedValue(
  element: HTMLElement,
  content: AppInfoPanelContent,
): void {
  const accessibleName = `Show information about ${content.title}`;
  element.classList.add('app-info-associated-value');
  element.tabIndex = 0;
  element.setAttribute('role', 'button');
  element.setAttribute('aria-label', accessibleName);
  element.setAttribute('aria-haspopup', 'dialog');
  element.addEventListener('click', (event) => {
    event.stopPropagation?.();
    openAppInfoPanel(content);
  });
  element.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') {
      return;
    }

    event.preventDefault();
    event.stopPropagation?.();
    openAppInfoPanel(content);
  });
}

export function createAppInfoControl(
  content: AppInfoPanelContent,
  associatedValue?: HTMLElement,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'app-info-control';
  button.textContent = 'i';
  button.setAttribute('aria-label', `Show information about ${content.title}`);
  button.setAttribute('aria-haspopup', 'dialog');
  button.addEventListener('click', () => {
    openAppInfoPanel(content);
  });

  if (!showAppInfoControlIcons) {
    button.hidden = true;
    button.tabIndex = -1;
    button.setAttribute('aria-hidden', 'true');
    if (associatedValue) {
      openInfoPanelFromAssociatedValue(associatedValue, content);
    }
  }

  return button;
}

export function createAppInfoPanelContentFromDetailModel(model: DetailModel): AppInfoPanelContent {
  return {
    title: model.title,
    subtitle: model.subtitle,
    body: model.body,
    lines: model.lines,
  };
}

type EquipmentDetailInfoSource = Pick<
  EquipmentCatalogEntry,
  | 'title'
  | 'subtitle'
  | 'summary'
  | 'detailLines'
  | 'featureLines'
  | 'enhancementLines'
  | 'enhancementDetailLines'
>;

export function getEquipmentDetailInfoDisplay(
  source: EquipmentDetailInfoSource,
): { text: string; lines: string[] } | null {
  const enhancementLines = source.enhancementLines ?? [];
  const detailLines = source.enhancementDetailLines?.length ? source.enhancementDetailLines : enhancementLines;

  if (enhancementLines.length === 0) {
    return null;
  }

  if (enhancementLines.length === 1) {
    return {
      text: enhancementLines[0] ?? '',
      lines: detailLines,
    };
  }

  return {
    text: `${enhancementLines.length} enhancements`,
    lines: detailLines,
  };
}

export function createEquipmentDetailInfoControl(
  source: EquipmentDetailInfoSource,
  classNames: string[] = [],
): HTMLButtonElement | null {
  const display = getEquipmentDetailInfoDisplay(source);

  if (!display) {
    return null;
  }

  const infoControl = createAppInfoControl({
    ...createAppInfoPanelContentFromDetailModel(buildEquipmentDetailModel(source)),
  });
  infoControl.classList.add('equipment-enhancement-info-control', ...classNames);
  return infoControl;
}

export function createInfoControl(
  content: AppInfoPanelContent,
  associatedValue?: HTMLElement,
): HTMLButtonElement {
  return createAppInfoControl(content, associatedValue);
}

export function createSharedInput(): HTMLInputElement {
  return document.createElement('input');
}

export function createSharedTableRow(className?: string): HTMLTableRowElement {
  const row = document.createElement('tr');
  if (className) {
    row.className = className;
  }
  return row;
}

export function createSharedTableCell(
  text: string,
  className?: string,
): HTMLTableCellElement {
  const cell = document.createElement('td');
  if (className) {
    cell.className = className;
  }
  cell.textContent = text;
  return cell;
}

export function createSharedTableHeaderCell(
  label: string,
  className?: string,
): HTMLTableCellElement {
  const cell = document.createElement('th');
  if (className) {
    cell.className = className;
  }
  cell.scope = 'col';
  cell.textContent = label;
  return cell;
}

export function createSharedRowHeaderCell(className?: string): HTMLTableCellElement {
  const cell = document.createElement('th');
  if (className) {
    cell.className = className;
  }
  cell.scope = 'row';
  return cell;
}

function getNextSortDirection<TKey extends string>(
  sortState: SharedSortState<TKey> | undefined,
  sortKey: TKey,
): SharedSortDirection {
  return sortState?.key === sortKey && sortState.direction === 'asc' ? 'desc' : 'asc';
}

function createSortHeaderButton<TKey extends string>(
  column: SharedTableColumn<TKey>,
  sortState: SharedSortState<TKey> | undefined,
  onSortChange: (sortState: SharedSortState<TKey>) => void,
  className: string,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = column.label;
  button.setAttribute('aria-label', `Sort by ${column.label}`);

  const activeSortState = sortState?.key === column.sortKey ? sortState : undefined;
  if (activeSortState) {
    button.dataset.direction = activeSortState.direction;
    button.textContent = `${column.label} ${activeSortState.direction === 'asc' ? '▲' : '▼'}`;
  }

  button.addEventListener('click', () => {
    if (column.sortKey) {
      onSortChange({ key: column.sortKey, direction: getNextSortDirection(sortState, column.sortKey) });
    }
  });
  return button;
}

function createSharedTableHead<TKey extends string>(
  options: Pick<SharedTableOptions<unknown, TKey>, 'columns' | 'headCellClassName' | 'sortButtonClassName' | 'sortState' | 'onSortChange'>,
): HTMLTableSectionElement {
  const thead = document.createElement('thead');
  const headerRow = createSharedTableRow();

  for (const column of options.columns) {
    const cell = createSharedTableHeaderCell(column.label, column.className ?? options.headCellClassName);
    if (column.sortKey && options.onSortChange) {
      cell.replaceChildren(createSortHeaderButton(
        column,
        options.sortState,
        options.onSortChange,
        options.sortButtonClassName ?? 'equipment-sort-button',
      ));
    }
    headerRow.append(cell);
  }

  thead.append(headerRow);
  return thead;
}

function createSharedEmptyTableBody(
  message: string,
  columnCount: number,
  emptyCellClassName: string,
): HTMLTableSectionElement {
  const tbody = document.createElement('tbody');
  const row = createSharedTableRow();
  const cell = createSharedTableCell(message, emptyCellClassName);
  cell.colSpan = columnCount;
  row.append(cell);
  tbody.append(row);
  return tbody;
}

function createSharedRowsTableBody<TEntry>(
  entries: TEntry[],
  createRow: (entry: TEntry) => HTMLTableRowElement,
): HTMLTableSectionElement {
  const tbody = document.createElement('tbody');
  for (const entry of entries) {
    tbody.append(createRow(entry));
  }
  return tbody;
}

export function createSharedTable<TEntry, TKey extends string = string>(
  options: SharedTableOptions<TEntry, TKey>,
): HTMLTableElement {
  const table = document.createElement('table');
  table.className = options.className;
  table.append(createSharedTableHead(options));
  table.append(options.entries.length === 0
    ? createSharedEmptyTableBody(
      options.emptyMessage,
      options.columns.length,
      options.emptyCellClassName ?? 'equipment-table-cell equipment-table-cell-empty',
    )
    : createSharedRowsTableBody(options.entries, options.createRow));
  return table;
}

function setSelectionDataset(row: HTMLElement, key: string, selected: boolean): void {
  if (selected) {
    row.dataset[key] = 'true';
    return;
  }

  delete row.dataset[key];
}

export function createSelectionController(options: SelectionControllerOptions = {}): SelectionController {
  const config: SelectionControllerConfig = {
    baseClassName: options.baseClassName,
    selectedClassName: options.selectedClassName ?? 'equipment-table-row-selected',
    selectedDatasetKey: options.selectedDatasetKey ?? 'selected',
    interactiveSelector: options.interactiveSelector,
  };

  return {
    setSelected(row, selected) {
      setSelectionState(config, row, selected);
    },
    shouldActivate(target) {
      return shouldActivateSelection(config, target);
    },
    bindRow(binding) {
      bindSelectionRow(config, binding);
    },
  };
}

function setSelectionClass(config: SelectionControllerConfig, row: HTMLElement, selected: boolean): void {
  if (config.baseClassName) {
    row.className = selected ? `${config.baseClassName} ${config.selectedClassName}` : config.baseClassName;
    return;
  }

  if (selected) {
    row.classList.add(config.selectedClassName);
    return;
  }

  row.classList.remove(config.selectedClassName);
}

function setSelectionState(config: SelectionControllerConfig, row: HTMLElement, selected: boolean): void {
  setSelectionClass(config, row, selected);
  row.setAttribute('aria-selected', selected ? 'true' : 'false');
  setSelectionDataset(row, config.selectedDatasetKey, selected);
}

function shouldActivateSelection(config: SelectionControllerConfig, target: EventTarget | null): boolean {
  if (!config.interactiveSelector || !target || typeof (target as { closest?: unknown }).closest !== 'function') {
    return true;
  }

  return (target as Element).closest(config.interactiveSelector) === null;
}

function bindSelectionRow(config: SelectionControllerConfig, binding: SelectionBindingOptions): void {
  binding.row.tabIndex = 0;
  setSelectionState(config, binding.row, binding.selected);
  binding.row.addEventListener('click', createSelectionClickHandler(config, binding));
  binding.row.addEventListener('keydown', createSelectionKeyHandler(config, binding));
}

function createSelectionClickHandler(
  config: SelectionControllerConfig,
  binding: SelectionBindingOptions,
): (event: MouseEvent) => void {
  return (event) => {
    if (shouldActivateSelection(config, event.target)) {
      binding.onSelect(binding.id);
    }
  };
}

function createSelectionKeyHandler(
  config: SelectionControllerConfig,
  binding: SelectionBindingOptions,
): (event: KeyboardEvent) => void {
  return (event) => {
    if (isSelectionActivationKey(event.key) && shouldActivateSelection(config, event.target)) {
      event.preventDefault();
      binding.onSelect(binding.id);
    }
  };
}

function isSelectionActivationKey(key: string): boolean {
  return key === 'Enter' || key === ' ';
}

function createFilterLabel(options: BaseFilterControlOptions): HTMLLabelElement {
  const field = document.createElement('label');
  field.className = options.fieldClassName;

  const label = document.createElement('span');
  label.className = options.labelClassName;
  label.textContent = options.label;
  field.append(label);
  return field;
}

function appendSelectOptions(select: HTMLSelectElement, options: SelectFilterControlOptions): void {
  const emptyOption = document.createElement('option');
  emptyOption.value = '';
  emptyOption.textContent = options.emptyLabel ?? 'All';
  select.append(emptyOption);

  for (const filterOption of options.options) {
    const option = document.createElement('option');
    option.value = filterOption.value;
    option.textContent = filterOption.label;
    select.append(option);
  }
}

export function createFilterControl(options: FilterControlOptions): HTMLElement {
  const field = createFilterLabel(options);

  if (options.kind === 'select') {
    const select = document.createElement('select');
    select.className = options.inputClassName;
    appendSelectOptions(select, options);
    select.value = options.value ?? '';
    select.addEventListener('change', () => options.onChange(select.value || undefined));
    field.append(select);
    return field;
  }

  const input = createSharedInput();
  input.className = options.inputClassName;
  input.type = options.kind;
  input.value = options.value;
  input.placeholder = options.placeholder ?? '';
  if (options.datasetRole) {
    input.dataset.role = options.datasetRole;
  }
  input.addEventListener('input', () => options.onChange(input.value));
  field.append(input);
  return field;
}

function clampStepperValue(value: string, options: NumberStepperOptions): string {
  if (options.allowEmpty && value.trim() === '') {
    return value;
  }

  const parsed = Number.parseInt(value, 10);
  const fallback = options.min ?? 0;
  const finiteValue = Number.isFinite(parsed) ? parsed : fallback;
  return String(Math.min(options.max ?? finiteValue, Math.max(options.min ?? finiteValue, finiteValue)));
}

export function createNumberStepper(options: NumberStepperOptions): NumberStepperControl {
  const element = document.createElement('div');
  element.className = 'number-stepper-control';
  const input = createSharedInput();
  input.className = options.inputClassName;
  input.type = 'text';
  input.value = options.value;
  input.setAttribute('inputmode', 'numeric');
  input.setAttribute('step', String(options.step ?? 1));
  input.disabled = options.disabled === true;
  if (options.ariaLabel) {
    input.setAttribute('aria-label', options.ariaLabel);
  }
  if (options.datasetField) {
    input.dataset.field = options.datasetField;
  }
  if (typeof options.min === 'number') {
    input.setAttribute('min', String(options.min));
  }
  if (typeof options.max === 'number') {
    input.setAttribute('max', String(options.max));
  }

  const decreaseButton = createStepperButton(
    '-',
    options.decreaseLabel,
    options.buttonClassName,
    () => setValue(String(readStepperNumericValue(input.value, options) - (options.step ?? 1)), true, 'step'),
  );
  const increaseButton = createStepperButton(
    '+',
    options.increaseLabel,
    options.buttonClassName,
    () => setValue(String(readStepperNumericValue(input.value, options) + (options.step ?? 1)), true, 'step'),
  );

  const updateDisabledState = (): void => {
    const disabled = options.disabled === true;
    const currentValue = readStepperNumericValue(input.value, options);
    input.disabled = disabled;
    decreaseButton.disabled = disabled || (typeof options.min === 'number' && input.value.trim() !== '' && currentValue <= options.min);
    increaseButton.disabled = disabled || (typeof options.max === 'number' && input.value.trim() !== '' && currentValue >= options.max);
  };

  const setValue = (value: string, shouldClamp = true, source: NumberStepperChangeSource = 'input'): void => {
    input.value = shouldClamp ? clampStepperValue(value, options) : value;
    updateDisabledState();
    options.onChange(input.value, source);
  };

  input.addEventListener('input', () => setValue(input.value, false, 'input'));
  input.addEventListener('change', () => setValue(input.value, false, 'input'));
  updateDisabledState();
  element.append(decreaseButton, input, increaseButton);

  return { element, input, setValue };
}

function readStepperNumericValue(value: string, options: NumberStepperOptions): number {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : options.min ?? 0;
}

function createStepperButton(
  text: string,
  label: string,
  className: string,
  onClick: () => void,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.setAttribute('aria-label', label);
  button.textContent = text;
  button.addEventListener('click', onClick);
  return button;
}

export function createDirtyStateController(
  button: HTMLButtonElement,
  options: DirtyStateControllerOptions,
): DirtyStateController {
  return {
    update() {
      const dirty = options.isDirty();
      if (dirty) {
        button.classList.add(options.dirtyClassName);
      } else {
        button.classList.remove(options.dirtyClassName);
      }
      button.disabled = options.isDisabled?.() ?? false;
      if (options.warningElement && options.getWarningText) {
        options.warningElement.textContent = dirty ? options.getWarningText() : '';
      }
    },
  };
}

export function compareEquipmentValues(left: string, right: string): number {
  const leftNumber = Number(left.replace(/^T/i, ''));
  const rightNumber = Number(right.replace(/^T/i, ''));

  if (Number.isFinite(leftNumber) && Number.isFinite(rightNumber) && leftNumber !== rightNumber) {
    return leftNumber - rightNumber;
  }

  return left.localeCompare(right, undefined, {
    numeric: true,
    sensitivity: 'base',
  });
}

export function createEquipmentTableCell(
  text: string,
  className?: string,
): HTMLTableCellElement {
  const cell = createSharedTableCell(text);
  cell.className = className ? `equipment-table-cell ${className}` : 'equipment-table-cell';
  return cell;
}

const equipmentSelectionController = createSelectionController({
  baseClassName: 'equipment-table-row',
  selectedClassName: 'equipment-table-row-selected',
});

export function setEquipmentTableRowSelected(row: HTMLTableRowElement, selected: boolean): void {
  equipmentSelectionController.setSelected(row, selected);
}

function hasClassName(
  element: { className?: unknown },
  className: string,
): boolean {
  return typeof element.className === 'string'
    && element.className.split(/\s+/).includes(className);
}

export function findElementsByClassName<T extends {
  children?: unknown;
  className?: unknown;
}>(root: unknown, className: string): T[] {
  if (!root || typeof root !== 'object') {
    return [];
  }

  const candidate = root as T;
  const matches = hasClassName(candidate, className) ? [candidate] : [];
  const children = Array.isArray(candidate.children)
    ? candidate.children
    : candidate.children && typeof candidate.children === 'object'
      ? Array.from(candidate.children as ArrayLike<unknown>)
      : [];

  for (const child of children) {
    matches.push(...findElementsByClassName<T>(child, className));
  }

  return matches;
}
