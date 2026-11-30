import type {
  AppManagers,
  AlternateFormActivationInput,
  AlternateFormCustomFormInput,
  AlternateFormReadModel,
  AlternateFormSaveAndTransformInput,
  AppSessionUiState,
  AppView,
  CharacterSheetClassScalarReadModel,
  CharacterGoldReadModel,
  ClassPackReadModelFeature,
  ContributionDuration,
  DomainCardCatalogEntry,
  EnhancementTemplateAmount,
  EquipmentCatalogEntry,
  HeritagePackReadModelFeature,
  CharacterProfileCounterKey,
  EquipmentPlayArmorReadModel,
  EquipmentPlayDetailReadModel,
  EquipmentPlayItemReadModel,
  EquipmentPlayReadModel,
  EquipmentPlayWeaponReadModel,
  DiceResultReadModel,
  RestKind,
  RestMoveId,
  RestMoveInput,
  RestMoveReadModel,
  RestPrepareMode,
  RestReadModel,
  RestReminderReadModel,
  CharacterInfoReadModel,
  CharacterSheetDerivedValueReadModel,
  CharacterSheetEquipmentReadModel,
  CharacterSheetFeatureSummaryReadModel,
  CharacterSheetHopeReadModel,
  CharacterSheetInventoryItemReadModel,
  CharacterSheetMarkedTrackReadModel,
  CharacterSheetReadModel,
  SlayerDiceReadModel,
  CharacterSheetWeaponReadModel,
  CharacterSheetTraitReadModel,
  CharacterSheetLowerTab,
  EffectActiveSummaryRow,
  EffectAvailableRow,
  FeatureActionIdentity,
  FeatureActionReadModel,
  IProfileNotesState,
  ScalarEnhancementOperation,
} from '../types';
import { createCharacterInfoReadModel } from '../characterInfoReadModel';
import { CharacterScalarDefinition } from '../scalars/scalarDefinitions.generated.ts';
import { createCardDetail, createCardDetailSurface } from './cardDetailRenderer';
import { buildCardDetailModel, buildEquipmentDetailModel, hasDetailModelContent } from './detailManagers';
import type { DetailModel } from './detailManagers';
import {
  createAppInfoPanelContentFromDetailModel,
  createInfoControl,
  createNumberStepper,
  createSharedInput,
  createSharedRowHeaderCell,
  createSharedTable,
  createSharedTableCell,
  createSharedTableRow,
  formatSignedValue,
  humanizeLabel,
} from './shared';
import type { SharedSortState } from './shared';
import {
  createAlternateFormActivePrintTarget,
  createAlternateFormConfigurationDialog,
  createAlternateFormDialog,
  createAlternateFormFeatureAction,
  createAlternateFormSheetSections,
  createInitialAlternateFormUiState,
} from './alternateFormView';
import type { AlternateFormActions, AlternateFormDraft, AlternateFormUiState } from './alternateFormView';
import {
  createFeatureActionDialog,
  createFeatureSummaryRow,
  createMartialStanceControl,
  createMartialStanceDialog,
} from './featureActionPresentation';
import type { FeatureActions, FeatureActionDraft } from './featureActionPresentation';
import {
  createSheetHeader,
  createSheetDerivedValueInfoControl,
  createSheetTab,
  createSheetTabList,
  createSheetTopPanel,
  createSheetTopPanelDerivedValue,
  createSheetTopPanelField,
  createSheetTopPanelRow,
} from './sheetPresentation';

interface InteractionFocusSnapshot {
  anchor: string;
  selectionStart: number | null;
  selectionEnd: number | null;
}

interface InteractionContinuitySnapshot {
  focus: InteractionFocusSnapshot | null;
  scrollPositions: RuntimeScrollPosition[];
}

function captureInteractionFocus(): InteractionFocusSnapshot | null {
  const active = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
  const anchor = active?.dataset.interactionFocusAnchor;
  if (!anchor) return null;
  return {
    anchor,
    selectionStart: typeof active.selectionStart === 'number' ? active.selectionStart : null,
    selectionEnd: typeof active.selectionEnd === 'number' ? active.selectionEnd : null,
  };
}

function restoreInteractionFocus(container: HTMLElement, focus: InteractionFocusSnapshot | null): void {
  if (!focus) return;
  const field = findDescendantElements(container, (element) => (
    element.dataset.interactionFocusAnchor === focus.anchor
  ))[0] as HTMLInputElement | HTMLTextAreaElement | undefined;
  if (!field) return;
  field.focus({ preventScroll: true });
  if (focus.selectionStart !== null && focus.selectionEnd !== null) {
    field.setSelectionRange(focus.selectionStart, focus.selectionEnd);
  }
}

function captureInteractionContinuity(container: HTMLElement): InteractionContinuitySnapshot {
  return {
    focus: captureInteractionFocus(),
    scrollPositions: readRuntimeScrollPositions(
      container,
      'runtime-alternate-form-dialog',
      'alternate-form-',
      'interactionScrollAnchor',
    ),
  };
}

function restoreInteractionContinuity(
  container: HTMLElement,
  snapshot: InteractionContinuitySnapshot,
): void {
  restoreRuntimeScrollPositions(
    container,
    snapshot.scrollPositions,
    'runtime-alternate-form-dialog',
    'alternate-form-',
    'interactionScrollAnchor',
  );
  restoreInteractionFocus(container, snapshot.focus);
}

export type CharacterSheetPrintOwners = Pick<
  AppManagers,
  | 'characterManager'
  | 'classManager'
  | 'domainCardsManager'
  | 'heritageManager'
  | 'levelingManager'
  | 'notesManager'
  | 'packManager'
  | 'characterSheetManager'
  | 'effectsManager'
>;

interface CharacterSheetActions {
  updateCounter(counter: CharacterProfileCounterKey, value: number): void;
  setFocus(value: number): void;
  setFavor(value: number): void;
  setPrayerDiceCount(value: number): void;
  setSlayerDiceCount(value: number): void;
  startRefocus(): void;
  openMartialStances?(): void;
  markArmorSlot?(): void;
  unmarkArmorSlot?(): void;
  adjustGold(value: number): void;
  setGoldHandfuls(value: number): void;
}

interface CharacterSheetEquipmentActions {
  toggleWeaponActive(weapon: EquipmentPlayWeaponReadModel): void;
  toggleArmorActive(armor: EquipmentPlayArmorReadModel): void;
  removeWeapon(weaponId: string): void;
  removeArmor(armorId: string): void;
  incrementItemQuantity(itemId: string): void;
  decrementItemQuantity(itemId: string): void;
  useItem(itemId: string): void;
  removeItem(itemId: string): void;
}

interface RestDraft {
  restKind: RestKind;
  moveSelections: Record<string, RestMoveId | ''>;
  prepareSelections: Partial<Record<string, RestPrepareMode>>;
  confirming: boolean;
}

interface RestApplication {
  restKind: RestKind;
  moves: RestMoveInput[];
  nextIndex: number;
}

interface RestActions {
  selectRestKind(restKind: RestKind): void;
  selectMove(slotId: string, moveId: RestMoveId | ''): void;
  selectPrepareMode(slotId: string, prepareMode: RestPrepareMode): void;
  showConfirmation(): void;
  cancelConfirmation(): void;
  confirmRest(): void;
  cancelDiceResult(requestId: string): void;
  applyDiceResult(request: DiceResultReadModel, result: number): void;
}

type EffectsSortKey =
  | 'name'
  | 'type'
  | 'operation'
  | 'amount'
  | 'duration'
  | 'source';

type EffectsActiveSummarySortKey = Exclude<EffectsSortKey, 'type'> | 'target' | 'profile';

type EffectsActiveFilter = 'all' | 'active' | 'inactive';

interface EffectRowDraft {
  operation: ScalarEnhancementOperation;
  amount: number;
  duration: ContributionDuration;
}

interface EffectsUiState {
  sortState?: SharedSortState<EffectsSortKey>;
  activeSummarySortState?: SharedSortState<EffectsActiveSummarySortKey>;
  activeFilter: EffectsActiveFilter;
  drafts: Record<string, EffectRowDraft>;
  error: string | null;
}

interface EffectsActions {
  updateOperation(row: EffectAvailableRow, operation: ScalarEnhancementOperation): void;
  updateAmount(row: EffectAvailableRow, amount: number): void;
  updateDuration(row: EffectAvailableRow, duration: ContributionDuration): void;
  updateActiveFilter(filter: EffectsActiveFilter): void;
  sort(sortState: SharedSortState<EffectsSortKey>): void;
  sortActiveSummary(sortState: SharedSortState<EffectsActiveSummarySortKey>): void;
  toggleActive(row: EffectAvailableRow, checked: boolean): void;
}

type GoldDenomination = 'handfuls' | 'bags' | 'chest';

interface GoldDraft {
  handfuls: number;
  bags: number;
  chest: number;
}

interface GoldStepperField {
  element: HTMLElement;
  input: HTMLInputElement;
  denomination: GoldDenomination;
  step: number;
}

interface RuntimeScrollPosition {
  key: string;
  scrollLeft: number;
  scrollTop: number;
}

const GOLD_DENOMINATION_STEPS: Record<GoldDenomination, number> = {
  handfuls: 1,
  bags: 10,
  chest: 100,
};
const RUNTIME_EQUIPMENT_SCROLL_KEY_PREFIX = 'runtime-equipment:';
const RUNTIME_EFFECTS_SCROLL_KEY_PREFIX = 'runtime-effects:';

const RUNTIME_EFFECT_DURATION_LABELS: Record<ContributionDuration, string> = {
  permanent: 'Permanent',
  until_short_rest: 'Until Short Rest',
  until_long_rest: 'Until Long Rest',
  until_removed: 'Until Removed',
  conditional: 'Conditional',
};

function createTextBlock(tagName: 'h2' | 'h3' | 'li' | 'p' | 'span', className: string, text: string): HTMLElement {
  const element = document.createElement(tagName);
  element.className = className;
  element.textContent = text;
  return element;
}

export function createSheetSection(title: string, ...children: HTMLElement[]): HTMLElement {
  const section = document.createElement('section');
  section.className = 'runtime-sheet-section';
  section.append(createTextBlock('h3', 'runtime-sheet-section-title', title), ...children);
  return section;
}

function addRuntimeSectionClass(section: HTMLElement, ...classNames: string[]): HTMLElement {
  section.classList.add(...classNames);
  return section;
}

function createInlineValue(label: string, value: string | number): HTMLElement {
  const item = document.createElement('p');
  item.className = 'runtime-sheet-inline-value';
  item.append(
    createTextBlock('span', 'runtime-sheet-label', label),
    createTextBlock('span', 'runtime-sheet-value', String(value)),
  );
  return item;
}

function alternateFormSourceMatchesFeature(
  workflow: AlternateFormReadModel,
  feature: CharacterSheetFeatureSummaryReadModel,
): boolean {
  if (feature.id !== workflow.sourceLink.sourceId) return false;
  return workflow.sourceLink.sourceKind === 'classFeature'
    ? feature.sourceKind === 'class'
    : feature.sourceKind === 'subclass';
}

function appendAlternateFormAction(
  root: HTMLElement,
  model: CharacterSheetReadModel,
  openDialog: () => void,
  end: () => void,
): void {
  const workflow = model.alternateForm?.workflow;
  if (!workflow) return;
  const feature = [
    ...model.features.classFeatures,
    ...model.features.subclassFeatures,
  ].find((entry) => alternateFormSourceMatchesFeature(workflow, entry));
  if (!feature) return;
  const findFeatureRow = (entry: HTMLElement): HTMLElement | null => {
    if (entry.dataset.featureId === feature.id) return entry;
    for (const child of Array.from(entry.children)) {
      const match = findFeatureRow(child as HTMLElement);
      if (match) return match;
    }
    return null;
  };
  const row = findFeatureRow(root);
  const action = createAlternateFormFeatureAction(workflow, { openDialog, end });
  if (row && action) row.append(action);
}

function createTopPanelTraitValue(model: CharacterSheetTraitReadModel): HTMLElement {
  return createSheetTopPanelField(
    model.label,
    model.effectiveValue,
    'runtime-sheet-trait-block',
    model,
  );
}

function createTrackMarks(
  label: string,
  model: Pick<CharacterSheetMarkedTrackReadModel, 'marked' | 'maximum'>,
  className: string,
): HTMLElement {
  const track = document.createElement('span');
  track.className = ['runtime-sheet-track-marks', className].join(' ');
  track.setAttribute('role', 'group');
  track.setAttribute('aria-label', `${label} track`);
  track.setAttribute('aria-readonly', 'true');

  for (let index = 0; index < model.maximum; index += 1) {
    const marked = index < model.marked;
    const mark = document.createElement('span');
    mark.className = marked
      ? 'runtime-sheet-mark runtime-sheet-mark-filled'
      : 'runtime-sheet-mark';
    mark.setAttribute('aria-hidden', 'true');
    track.append(mark);
  }

  return track;
}

function createTrackStepButton(
  label: string,
  direction: 'decrease' | 'increase',
  disabled: boolean,
  onClick: () => void,
  actionLabel?: string,
  focusAnchor?: string,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.className = 'runtime-sheet-track-step-button';
  button.type = 'button';
  button.disabled = disabled;
  button.setAttribute('aria-label', `${actionLabel ?? (direction === 'decrease' ? 'Decrease' : 'Increase')} ${label}`);
  if (focusAnchor) button.dataset.interactionFocusAnchor = focusAnchor;
  button.textContent = direction === 'decrease' ? '-' : '+';
  button.addEventListener('click', onClick);
  return button;
}

function createTrackField(
  label: string,
  value: string | number,
  className: string,
  model: Pick<CharacterSheetMarkedTrackReadModel, 'marked' | 'maximum' | 'readOnly'>,
  marks: HTMLElement,
  onChange: (value: number) => void,
  details?: CharacterSheetDerivedValueReadModel,
  actionLabels?: { decrease: string; increase: string },
  focusAnchorPrefix?: string,
  showControls = true,
): HTMLElement {
  const item = document.createElement('p');
  item.className = ['runtime-sheet-field', className].filter(Boolean).join(' ');
  item.setAttribute('aria-readonly', 'true');

  const controlArea = document.createElement('span');
  controlArea.className = 'runtime-sheet-track-control-area';
  if (showControls) {
    controlArea.append(
      createTrackStepButton(
        label,
        'decrease',
        model.readOnly || model.marked <= 0,
        () => onChange(model.marked - 1),
        actionLabels?.decrease,
        focusAnchorPrefix ? `${focusAnchorPrefix}:decrease` : undefined,
      ),
      marks,
      createTrackStepButton(
        label,
        'increase',
        model.readOnly || model.marked >= model.maximum,
        () => onChange(model.marked + 1),
        actionLabels?.increase,
        focusAnchorPrefix ? `${focusAnchorPrefix}:increase` : undefined,
      ),
    );
  } else {
    controlArea.append(marks);
  }

  const summary = document.createElement('span');
  summary.className = 'runtime-sheet-track-summary';
  const valueElement = createTextBlock('span', 'runtime-sheet-field-value', String(value));
  summary.append(createTextBlock('span', 'runtime-sheet-field-label', label), valueElement);
  if (details) {
    summary.append(createSheetDerivedValueInfoControl(details, valueElement));
  }

  item.append(controlArea, summary);
  return item;
}

export function createSheetSlotTrack(
  label: string,
  model: Pick<CharacterSheetMarkedTrackReadModel, 'marked' | 'maximum' | 'readOnly'>,
  onChange: (value: number) => void,
  options: {
    displayValue?: string | number;
    details?: CharacterSheetDerivedValueReadModel;
    actionLabels?: { decrease: string; increase: string };
    focusAnchorPrefix?: string;
    showControls?: boolean;
  } = {},
): HTMLElement {
  return createTrackField(
    label,
    options.displayValue ?? `${model.marked} / ${model.maximum}`,
    'runtime-sheet-track runtime-sheet-slot-track runtime-sheet-hope-track',
    model,
    createTrackMarks(label, model, 'runtime-sheet-slot-track'),
    onChange,
    options.details,
    options.actionLabels,
    options.focusAnchorPrefix,
    options.showControls,
  );
}

function createMarkedTrack(
  label: string,
  model: CharacterSheetMarkedTrackReadModel,
  onChange: (value: number) => void,
  trackClassName = 'runtime-sheet-slot-track',
  extraClassName = '',
): HTMLElement {
  return createTrackField(
    label,
    `${model.marked} / ${model.maximum}`,
    ['runtime-sheet-track', trackClassName, extraClassName].filter(Boolean).join(' '),
    model,
    createTrackMarks(label, model, trackClassName),
    onChange,
    model.maximumDetails,
  );
}

function createHopeTrack(
  model: CharacterSheetHopeReadModel,
  onChange: (value: number) => void,
): HTMLElement {
  const trackModel = {
    marked: model.current,
    maximum: model.maximum,
    maximumDetails: model.maximumDetails,
    readOnly: model.readOnly,
  };

  return createSheetSlotTrack(
    'Hope',
    trackModel,
    onChange,
    { displayValue: model.current, details: model.maximumDetails },
  );
}

function createTopPanelProficiencyValue(model: CharacterSheetDerivedValueReadModel): HTMLElement {
  return createSheetTopPanelDerivedValue(model, 'runtime-sheet-proficiency-block');
}

const CONDITION_REMINDER_TEXT: ReadonlyMap<string, string> = new Map([
  ['condition:hidden', 'Rolls against you have disadvantage. Clear when seen or after you attack.'],
  ['condition:restrained', 'You can’t move, but can still take actions.'],
  ['condition:vulnerable', 'Rolls against you have advantage.'],
]);

function readConditionReminderText(row: EffectAvailableRow | EffectActiveSummaryRow): string | undefined {
  return CONDITION_REMINDER_TEXT.get(row.activeId) ?? row.detailsText;
}

function createConditionReminder(row: EffectActiveSummaryRow): HTMLElement {
  const description = readConditionReminderText(row);
  return createTextBlock('li', '', description ? `${row.name} - ${description}` : row.name);
}

function createConditionReminders(profileId: string, rows: EffectActiveSummaryRow[]): HTMLElement[] {
  const reminders = rows.filter(row => row.type === 'condition' && row.targetProfileId === profileId);
  if (!reminders.length) return [];

  const list = document.createElement('ul');
  list.className = 'runtime-sheet-condition-reminders';
  list.setAttribute('aria-label', 'Active conditions');
  list.append(...reminders.map(createConditionReminder));
  return [list];
}

function createRuntimeTopPanel(model: CharacterSheetReadModel, activeEffects: EffectActiveSummaryRow[] = []): HTMLElement {
  const presentedName = model.alternateForm?.workflow.active?.label
    ?? model.identity.characterName;
  const conditions = createConditionReminders(model.profileId, activeEffects);
  return createSheetTopPanel(
    'Fixed character summary',
    createSheetHeader(model.identity.className, 'Character Sheet'),
    createSheetTopPanelRow(
      'runtime-sheet-identity-row',
      createSheetTopPanelField('Name', presentedName, 'runtime-sheet-fill-field'),
      createSheetTopPanelField('Heritage', model.identity.heritage, 'runtime-sheet-fill-field'),
      createSheetTopPanelField('Class / Subclass', `${model.identity.className} / ${model.identity.subclassName}`, 'runtime-sheet-fill-field'),
      createSheetTopPanelField('Level', model.identity.level, 'runtime-sheet-fill-field'),
    ),
    createSheetTopPanelRow(
      conditions.length ? 'runtime-sheet-defense-row runtime-sheet-defense-with-conditions' : 'runtime-sheet-defense-row',
      createSheetTopPanelDerivedValue(model.defenses.evasion),
      createSheetTopPanelDerivedValue(model.defenses.armorScore),
      ...conditions,
    ),
    createSheetTopPanelRow(
      'runtime-sheet-trait-row',
      ...model.traits.map(createTopPanelTraitValue),
      createTopPanelProficiencyValue(model.proficiency),
    ),
  );
}

function createFeatureRows(
  features: CharacterSheetFeatureSummaryReadModel[],
  emptyText = 'Feature text unavailable',
  className = '',
  featureActions: FeatureActionReadModel[] = [],
  actions?: FeatureActions,
  augment?: (feature: CharacterSheetFeatureSummaryReadModel, row: HTMLElement) => void,
): HTMLElement {
  const list = document.createElement('div');
  list.className = ['runtime-sheet-list', className].filter(Boolean).join(' ');

  if (features.length === 0) {
    list.append(createTextBlock('p', 'runtime-sheet-empty', emptyText));
    return list;
  }

  for (const feature of features) {
    const row = createFeatureSummaryRow(feature, featureActions, actions);
    augment?.(feature, row);
    list.append(row);
  }

  return list;
}

function createDamageHealthSection(
  model: CharacterSheetReadModel,
  actions: CharacterSheetActions,
): HTMLElement {
  const children = [
    createDamageThresholdScale(model),
    createMarkedTrack(
      'HP',
      model.resources.hitPoints,
      (value) => actions.updateCounter('markedHitPoints', value),
      'runtime-sheet-slot-track',
      'runtime-sheet-hit-points-track',
    ),
    createMarkedTrack(
      'Stress',
      model.resources.stress,
      (value) => actions.updateCounter('markedStress', value),
      'runtime-sheet-slot-track',
      'runtime-sheet-stress-track',
    ),
  ];

  if (model.resources.armorSlots.maximum > 0) {
    children.push(createMarkedTrack(
      'Armor Slots',
      model.resources.armorSlots,
      (value) => {
        if (value > model.resources.armorSlots.marked) {
          actions.markArmorSlot?.();
        } else {
          actions.unmarkArmorSlot?.();
        }
      },
      'runtime-sheet-shield-track',
      'runtime-sheet-armor-slots-track',
    ));
  }

  return createSheetSection('Damage & Health', ...children);
}

function createDamageSeverity(label: string, markText: string): HTMLElement {
  const severity = document.createElement('div');
  severity.className = 'runtime-sheet-damage-severity';
  severity.setAttribute('aria-label', `${label}; ${markText}`);
  severity.append(
    createTextBlock('span', 'runtime-sheet-damage-severity-label', label),
    createTextBlock('span', 'runtime-sheet-damage-severity-mark', markText),
  );
  return severity;
}

function createDamageBoundary(model: CharacterSheetDerivedValueReadModel): HTMLElement {
  const boundary = document.createElement('span');
  boundary.className = 'runtime-sheet-damage-boundary';
  boundary.setAttribute('aria-label', `${model.label}: ${model.value}`);
  boundary.append(
    createTextBlock('span', 'runtime-sheet-field-value', String(model.value)),
    createSheetDerivedValueInfoControl(model),
  );
  return boundary;
}

function createUnavailableDamageBoundary(label: string): HTMLElement {
  const boundary = createTextBlock('span', 'runtime-sheet-damage-boundary-unavailable', 'N/A');
  boundary.setAttribute('aria-label', `${label} not available`);
  return boundary;
}

function createDamageThresholdScale(model: CharacterSheetReadModel): HTMLElement {
  const scale = document.createElement('div');
  scale.className = 'runtime-sheet-damage-threshold-scale';
  scale.setAttribute('role', 'group');
  scale.setAttribute('aria-label', 'Damage severity and thresholds');

  const thresholdsAvailable = model.defenses.damageThresholdsAvailable;
  if (!thresholdsAvailable) {
    scale.append(createTextBlock(
      'p',
      'runtime-sheet-damage-threshold-unavailable',
      'Damage thresholds not available',
    ));
  }

  scale.append(
    createDamageSeverity('Minor Damage', 'Mark 1 HP'),
    thresholdsAvailable
      ? createDamageBoundary(model.defenses.majorDamageThreshold)
      : createUnavailableDamageBoundary('Major Threshold'),
    createDamageSeverity('Major Damage', 'Mark 2 HP'),
    thresholdsAvailable
      ? createDamageBoundary(model.defenses.severeDamageThreshold)
      : createUnavailableDamageBoundary('Severe Threshold'),
    createDamageSeverity('Severe Damage', 'Mark 3 HP'),
  );
  return scale;
}

function createHopeSection(
  model: CharacterSheetReadModel,
  actions: CharacterSheetActions,
): HTMLElement {
  const hopeFeature = model.features.hopeFeature;
  const stance = model.martialStance;
  const favor = model.favor;

  return createSheetSection(
    'Hope',
    createHopeTrack(
      model.resources.hope,
      (value) => actions.updateCounter('hope', value),
    ),
    hopeFeature
      ? createFeatureSummaryRow(hopeFeature)
      : createInlineValue('Hope Feature', 'Hope feature unavailable'),
    ...(stance ? [
      createSheetSlotTrack('Focus', { marked: stance.focus, maximum: stance.focusMaximum, readOnly: false },
        actions.setFocus, { displayValue: stance.focus }),
      createRefocusRow(stance.refocusAvailable, actions.startRefocus),
    ] : []),
    ...createFavorTrack(model, actions),
  );
}

function createFavorTrack(model: CharacterSheetReadModel, actions: CharacterSheetActions): HTMLElement[] {
  const favor = model.favor;
  if (!favor) return [];
  const track = createSheetSlotTrack('Favor', { marked: favor.current, maximum: favor.maximum, readOnly: false },
    actions.setFavor, { displayValue: favor.current });
  return favor.patronDieSize ? [track, createTextBlock('p', 'runtime-sheet-feature-body',
    `Spend 1 Favor to add 1d${favor.patronDieSize} to an action roll related to your patron’s sphere of influence.`)] : [track];
}

function createRefocusRow(available: boolean, onRefocus: () => void): HTMLElement {
  const row = document.createElement('div');
  row.className = 'runtime-feature-action-controls';
  row.append(
    createRestActionButton('Refocus', 'refocus', !available, onRefocus),
    createTextBlock('span', 'runtime-feature-action-status', 'Available again after a short or long rest.'),
  );
  return row;
}

export function createSheetExperienceSection(
  title: string,
  entries: CharacterSheetReadModel['experiences'],
): HTMLElement {
  const experiences = document.createElement('div');
  experiences.className = 'runtime-sheet-list';

  if (entries.length === 0) {
    experiences.append(createTextBlock('p', 'runtime-sheet-empty', 'No Experiences added'));
  } else {
    experiences.append(...entries.map((entry) => (
      createInlineValue(entry.entry.name, formatSignedValue(entry.modifier.total))
    )));
  }

  return createSheetSection(title, experiences);
}

function createExperienceSection(model: CharacterSheetReadModel): HTMLElement {
  return createSheetExperienceSection('Experience', model.experiences);
}

function readStepperNumber(value: string): number {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeGoldDraftValue(denomination: GoldDenomination, value: string): number {
  const normalized = Math.max(0, readStepperNumber(value));
  return denomination === 'chest' ? normalized : Math.min(9, normalized);
}

function readGoldDraft(model: CharacterGoldReadModel): GoldDraft {
  return {
    handfuls: model.handfuls,
    bags: model.bags,
    chest: model.chest,
  };
}

function readGoldDraftTotal(draft: GoldDraft): number {
  return draft.chest * 100 + draft.bags * 10 + draft.handfuls;
}

function isGoldDraftDirty(draft: GoldDraft, model: CharacterGoldReadModel): boolean {
  return draft.handfuls !== model.handfuls
    || draft.bags !== model.bags
    || draft.chest !== model.chest;
}

function createGoldStepperField(
  label: string,
  value: number,
  denomination: GoldDenomination,
  onStep: (denomination: GoldDenomination, nextValue: number) => void,
  onInput: (denomination: GoldDenomination, value: number) => void,
): GoldStepperField {
  const field = document.createElement('label');
  field.className = `runtime-sheet-gold-field runtime-sheet-gold-${denomination}`;
  const stepper = createNumberStepper({
    value: String(value),
    inputClassName: 'runtime-sheet-gold-input',
    buttonClassName: 'runtime-sheet-gold-step-button',
    decreaseLabel: `Decrease ${label}`,
    increaseLabel: `Increase ${label}`,
    ariaLabel: label,
    onChange: (nextValue, source) => {
      if (source === 'step') {
        onStep(denomination, readStepperNumber(nextValue));
        return;
      }

      const normalized = normalizeGoldDraftValue(denomination, nextValue);
      stepper.input.value = String(normalized);
      onInput(denomination, normalized);
    },
  });
  stepper.input.setAttribute('min', '0');
  if (denomination !== 'chest') {
    stepper.input.setAttribute('max', '9');
  }

  field.append(
    createTextBlock('span', 'runtime-sheet-gold-label', label),
    stepper.element,
  );
  return {
    element: field,
    input: stepper.input,
    denomination,
    step: GOLD_DENOMINATION_STEPS[denomination],
  };
}

function readGoldFieldButtons(root: Element): HTMLButtonElement[] {
  const ownButton = root.tagName.toLowerCase() === 'button' ? [root as HTMLButtonElement] : [];
  return [
    ...ownButton,
    ...Array.from(root.children).flatMap((child) => readGoldFieldButtons(child)),
  ];
}

function setGoldFieldButtonState(
  field: GoldStepperField,
  totalHandfuls: number,
  dirty: boolean,
): void {
  const buttons = readGoldFieldButtons(field.element);
  const [decreaseButton, increaseButton] = buttons;

  if (decreaseButton) {
    decreaseButton.disabled = dirty || totalHandfuls < field.step;
  }
  if (increaseButton) {
    increaseButton.disabled = dirty;
  }
}

function createGoldSection(
  model: CharacterSheetReadModel,
  actions: CharacterSheetActions,
): HTMLElement {
  let draft = readGoldDraft(model.resources.gold);
  const goldLine = document.createElement('div');
  goldLine.className = 'runtime-sheet-gold-line';
  const denominationRow = document.createElement('div');
  denominationRow.className = 'runtime-sheet-gold-denomination-row';
  const draftControls = document.createElement('div');
  draftControls.className = 'runtime-sheet-gold-draft-controls';

  const updateGoldDraftControls = () => {
    const dirty = isGoldDraftDirty(draft, model.resources.gold);
    for (const field of fields) {
      setGoldFieldButtonState(field, model.resources.gold.goldHandfuls, dirty);
    }

    draftControls.replaceChildren();
    if (!dirty) {
      draftControls.remove();
      return;
    }
    if (!draftControls.parentElement) {
      goldLine.append(draftControls);
    }

    const saveButton = document.createElement('button');
    saveButton.type = 'button';
    saveButton.className = 'runtime-sheet-gold-draft-button';
    saveButton.textContent = 'Save';
    saveButton.addEventListener('click', () => actions.setGoldHandfuls(readGoldDraftTotal(draft)));

    const revertButton = document.createElement('button');
    revertButton.type = 'button';
    revertButton.className = 'runtime-sheet-gold-draft-button';
    revertButton.textContent = 'Revert';
    revertButton.addEventListener('click', () => {
      draft = readGoldDraft(model.resources.gold);
      for (const field of fields) {
        field.input.value = String(draft[field.denomination]);
      }
      updateGoldDraftControls();
    });

    draftControls.append(saveButton, revertButton);
  };

  const onStep = (denomination: GoldDenomination, nextValue: number): void => {
    const currentValue = model.resources.gold[denomination];
    const direction = nextValue < currentValue ? -1 : 1;
    actions.adjustGold(GOLD_DENOMINATION_STEPS[denomination] * direction);
  };
  const onInput = (denomination: GoldDenomination, value: number): void => {
    draft = {
      ...draft,
      [denomination]: value,
    };
    updateGoldDraftControls();
  };
  const fields = [
    createGoldStepperField('Handful', model.resources.gold.handfuls, 'handfuls', onStep, onInput),
    createGoldStepperField('Bags', model.resources.gold.bags, 'bags', onStep, onInput),
    createGoldStepperField('Chest', model.resources.gold.chest, 'chest', onStep, onInput),
  ];

  denominationRow.append(...fields.map((field) => field.element));
  goldLine.append(denominationRow);
  updateGoldDraftControls();

  return createSheetSection(
    'Gold',
    goldLine,
  );
}

export function createSheetFeatureSection(
  title: string,
  features: CharacterSheetFeatureSummaryReadModel[],
  featureActions: FeatureActionReadModel[] = [],
  actions?: FeatureActions,
  scalarValues: CharacterSheetClassScalarReadModel[] = [],
  augment?: (feature: CharacterSheetFeatureSummaryReadModel, row: HTMLElement) => void,
): HTMLElement {
  return addRuntimeSectionClass(
    createSheetSection(
      title,
      ...scalarValues.map((row) => createTextBlock('p', 'runtime-sheet-feature-body', `${row.label}: ${row.valueLabel}`)),
      createFeatureRows(features, 'Feature text unavailable', 'runtime-sheet-class-feature-list', featureActions, actions, augment),
    ),
    'runtime-sheet-feature-section',
    'runtime-sheet-class-feature-section',
  );
}

function createClassFeatureSection(
  model: CharacterSheetReadModel,
  featureActions: FeatureActionReadModel[] = [],
  actions?: FeatureActions,
  openMartialStances?: () => void,
  setPrayerDiceCount?: (value: number) => void,
  setSlayerDiceCount?: (value: number) => void,
): HTMLElement {
  const stance = model.martialStance;
  const section = createSheetFeatureSection(
    'Class Feature',
    [...model.features.classFeatures, ...model.features.subclassFeatures],
    featureActions,
    actions,
    model.features.classScalarValues,
    (feature, row) => {
      if (model.prayerDice && setPrayerDiceCount && feature.sourceKind === 'class' && feature.id === model.prayerDice.featureId) {
        row.append(createSheetSlotTrack('Prayer Dice', { marked: model.prayerDice.current, maximum: model.prayerDice.maximum, readOnly: false },
          setPrayerDiceCount, { actionLabels: { decrease: 'Remove', increase: 'Add' }, focusAnchorPrefix: 'sheet:prayer-dice' }));
      }
      if (stance && openMartialStances && feature.id === stance.foundationFeatureId && feature.sourceId === stance.subclassId) {
        row.append(createMartialStanceControl(stance, openMartialStances));
      }
    },
  );
  if (model.slayerDice && setSlayerDiceCount) section.append(createSlayerDiceCounter(model.slayerDice, setSlayerDiceCount));
  return section;
}

function createSlayerDiceCounter(model: SlayerDiceReadModel, onChange: (value: number) => void): HTMLElement {
  const clear = createRestActionButton('Clear', 'clear-slayer-dice', model.current === 0, () => onChange(0));
  clear.dataset.interactionFocusAnchor = 'sheet:slayer-dice:clear';
  const track = createSheetSlotTrack('Slayer Dice', {
    marked: model.current, maximum: model.maximum, readOnly: false,
  }, onChange, {
    actionLabels: { decrease: 'Remove', increase: 'Add' }, focusAnchorPrefix: 'sheet:slayer-dice',
  });
  const controls = findDescendantElements(track, element => element.className === 'runtime-sheet-track-control-area')[0];
  controls?.append(clear);
  return track;
}

function createHeritageFeatureSection(model: CharacterSheetReadModel): HTMLElement {
  return addRuntimeSectionClass(
    createSheetSection(
      'Heritage Features',
      createFeatureRows(
        model.features.heritageFeatures,
        'No heritage features selected',
        'runtime-sheet-heritage-feature-list',
      ),
    ),
    'runtime-sheet-feature-section',
    'runtime-sheet-heritage-feature-section',
  );
}

function createEquipmentDetailControl(
  model: DetailModel,
  className: string,
  associatedValue?: HTMLElement,
): HTMLElement | null {
  if (!hasDetailModelContent(model)) {
    return null;
  }

  const infoControl = createInfoControl(
    createAppInfoPanelContentFromDetailModel(model),
    associatedValue,
  );
  infoControl.classList.add(className);
  return infoControl;
}

function createEquipmentRow(
  label: string,
  entry: EquipmentCatalogEntry,
  values: string[],
  className: string,
  extraDetailLines: string[] = [],
): HTMLElement {
  const row = document.createElement('p');
  row.className = ['runtime-sheet-equipment-row', className].join(' ');
  const name = createTextBlock('span', 'runtime-sheet-equipment-name', entry.title);
  row.append(
    createTextBlock('span', 'runtime-sheet-equipment-slot', label),
    name,
    ...values.map((value) => createTextBlock('span', 'runtime-sheet-equipment-value', value)),
  );

  const detail = buildEquipmentDetailModel(entry);
  const infoControl = createEquipmentDetailControl(
    { ...detail, lines: [...detail.lines, ...extraDetailLines] },
    'runtime-sheet-equipment-info-control',
    name,
  );
  if (infoControl) {
    row.append(infoControl);
  }

  return row;
}

function readWeaponTraitRange(weapon: CharacterSheetWeaponReadModel): string {
  return [weapon.trait, weapon.range]
    .filter((entry): entry is string => Boolean(entry)).join(' / ') || 'Not listed';
}

function readWeaponSlotLabel(slot: CharacterSheetWeaponReadModel['slot']): string {
  switch (slot) {
    case 'primary':
      return 'Primary';
    case 'secondary':
      return 'Secondary';
    case 'non-slot':
      return 'No slot';
  }
}

export function createSheetActiveWeaponsSection(
  title: string,
  weapons: CharacterSheetWeaponReadModel[],
  damageModifier?: CharacterSheetDerivedValueReadModel,
): HTMLElement {
  if (weapons.length === 0) {
    return createSheetSection(title, createTextBlock('p', 'runtime-sheet-empty', 'No active weapons equipped'));
  }

  const damageLines = damageModifier ? ['Damage modifier breakdown', ...damageModifier.breakdownLines] : [];
  return createSheetSection(
    title,
    ...weapons.map((weapon) => {
      if (weapon.equipmentDetail) {
        return createEquipmentRow(
          weapon.equipmentDetail.sourceGranted ? 'Source-granted' : readWeaponSlotLabel(weapon.slot),
          weapon.equipmentDetail,
          [readWeaponTraitRange(weapon), weapon.damageDisplay],
          'runtime-sheet-weapon-row',
          weapon.equipmentDetail.damage ? damageLines : [],
        );
      }
      const row = document.createElement('p');
      row.className = 'runtime-sheet-equipment-row runtime-sheet-weapon-row';
      const name = createTextBlock('span', 'runtime-sheet-equipment-name', weapon.name);
      row.append(
        createTextBlock('span', 'runtime-sheet-equipment-slot', readWeaponSlotLabel(weapon.slot)),
        name,
        createTextBlock('span', 'runtime-sheet-equipment-value', readWeaponTraitRange(weapon)),
        createTextBlock('span', 'runtime-sheet-equipment-value', weapon.damageDisplay),
      );
      const infoControl = createEquipmentDetailControl(
        { title: weapon.name, lines: damageLines },
        'runtime-sheet-equipment-info-control',
        name,
      );
      if (infoControl) row.append(infoControl);
      return row;
    }),
  );
}

function createActiveWeaponsSection(model: CharacterSheetReadModel): HTMLElement {
  return createSheetActiveWeaponsSection('Active Weapons', model.equipment.activeWeapons, model.damageModifier);
}

function formatDamageThresholds(defenses: CharacterSheetReadModel['defenses']): string {
  return `${defenses.majorDamageThreshold.value} / ${defenses.severeDamageThreshold.value}`;
}

function createActiveArmorSection(model: CharacterSheetReadModel): HTMLElement {
  const armor = model.equipment.activeArmor;

  if (!armor) {
    return createSheetSection('Active Armor', createTextBlock('p', 'runtime-sheet-empty', 'No armor equipped'));
  }

  return createSheetSection(
    'Active Armor',
    createEquipmentRow(
      'Armor',
      armor,
      [
        formatDamageThresholds(model.defenses),
        armor.tableMeta.armorScore ? `Armor Score ${armor.tableMeta.armorScore}` : 'Score not listed',
      ],
      'runtime-sheet-armor-row',
    ),
  );
}

function createInventoryRow(item: CharacterSheetInventoryItemReadModel): HTMLElement {
  if (item.entry) {
    return createEquipmentRow(
      `x${item.quantity}`,
      item.entry,
      [item.entry.tableMeta.type ?? 'Item'],
      'runtime-sheet-inventory-row',
    );
  }

  const row = document.createElement('p');
  row.className = 'runtime-sheet-equipment-row runtime-sheet-inventory-row';
  row.append(
    createTextBlock('span', 'runtime-sheet-equipment-slot', `x${item.quantity}`),
    createTextBlock('span', 'runtime-sheet-equipment-name', item.itemId),
    createTextBlock('span', 'runtime-sheet-equipment-value', 'Item'),
  );
  return row;
}

function createInventorySection(equipment: CharacterSheetEquipmentReadModel): HTMLElement {
  if (equipment.inventory.length === 0) {
    return createSheetSection('Inventory', createTextBlock('p', 'runtime-sheet-empty', 'No carried equipment'));
  }

  const inventoryList = document.createElement('div');
  inventoryList.className = 'runtime-sheet-list runtime-sheet-inventory-list';
  inventoryList.append(...equipment.inventory.map(createInventoryRow));

  return createSheetSection(
    'Inventory',
    inventoryList,
  );
}

function hasCharacterSheetEquipmentContent(equipment: EquipmentPlayReadModel): boolean {
  return equipment.weapons.length > 0
    || equipment.armors.length > 0
    || equipment.items.length > 0;
}

function hasElementClass(element: HTMLElement, className: string): boolean {
  return element.className.split(/\s+/).includes(className);
}

function findDescendantElements(
  root: HTMLElement,
  predicate: (element: HTMLElement) => boolean,
): HTMLElement[] {
  const matches = predicate(root) ? [root] : [];

  for (const child of Array.from(root.children)) {
    matches.push(...findDescendantElements(child as HTMLElement, predicate));
  }

  return matches;
}

type RuntimeScrollDatasetKey = 'runtimeScrollKey' | 'interactionScrollAnchor';

function readRuntimeScrollKey(
  element: HTMLElement,
  keyPrefix: string,
  datasetKey: RuntimeScrollDatasetKey = 'runtimeScrollKey',
): string | null {
  const key = element.dataset[datasetKey];
  return key?.startsWith(keyPrefix) ? key : null;
}

function findRuntimeScrollElements(
  root: HTMLElement,
  className: string,
  keyPrefix: string,
  datasetKey: RuntimeScrollDatasetKey = 'runtimeScrollKey',
): HTMLElement[] {
  return findDescendantElements(root, (element) => (
    hasElementClass(element, className)
      && readRuntimeScrollKey(element, keyPrefix, datasetKey) !== null
  ));
}

function readRuntimeScrollPositions(
  root: HTMLElement,
  className: string,
  keyPrefix: string,
  datasetKey: RuntimeScrollDatasetKey = 'runtimeScrollKey',
): RuntimeScrollPosition[] {
  return findRuntimeScrollElements(root, className, keyPrefix, datasetKey).flatMap((element) => {
    const key = readRuntimeScrollKey(element, keyPrefix, datasetKey);
    return key ? [{
      key,
      scrollLeft: element.scrollLeft,
      scrollTop: element.scrollTop,
    }] : [];
  });
}

function restoreRuntimeScrollPositions(
  root: HTMLElement,
  positions: RuntimeScrollPosition[],
  className: string,
  keyPrefix: string,
  datasetKey: RuntimeScrollDatasetKey = 'runtimeScrollKey',
): void {
  const byKey = new Map(positions.map((position) => [position.key, position]));

  for (const element of findRuntimeScrollElements(root, className, keyPrefix, datasetKey)) {
    const position = byKey.get(readRuntimeScrollKey(element, keyPrefix, datasetKey) ?? '');
    if (position) {
      element.scrollLeft = position.scrollLeft;
      element.scrollTop = position.scrollTop;
    }
  }
}

function readCharacterSheetEquipmentScrollPositions(root: HTMLElement): RuntimeScrollPosition[] {
  return readRuntimeScrollPositions(root, 'runtime-equipment-table-wrap', RUNTIME_EQUIPMENT_SCROLL_KEY_PREFIX);
}

function restoreCharacterSheetEquipmentScrollPositions(root: HTMLElement, positions: RuntimeScrollPosition[]): void {
  restoreRuntimeScrollPositions(root, positions, 'runtime-equipment-table-wrap', RUNTIME_EQUIPMENT_SCROLL_KEY_PREFIX);
}

function readEffectsScrollPositions(root: HTMLElement): RuntimeScrollPosition[] {
  return readRuntimeScrollPositions(root, 'runtime-effects-table-wrap', RUNTIME_EFFECTS_SCROLL_KEY_PREFIX);
}

function restoreEffectsScrollPositions(root: HTMLElement, positions: RuntimeScrollPosition[]): void {
  restoreRuntimeScrollPositions(root, positions, 'runtime-effects-table-wrap', RUNTIME_EFFECTS_SCROLL_KEY_PREFIX);
}

function createCharacterSheetEquipmentFeatureCell(
  title: string,
  detail: EquipmentPlayDetailReadModel,
): HTMLTableCellElement {
  const cell = createSharedTableCell('', 'equipment-table-cell runtime-equipment-feature-cell');
  const detailModel = buildEquipmentDetailModel({
    title,
    subtitle: detail.subtitle,
    summary: detail.summary,
    detailLines: detail.detailLines,
    featureLines: detail.featureLines,
    enhancementLines: detail.enhancementLines,
    enhancementDetailLines: detail.enhancementDetailLines,
  });
  const summary = createTextBlock('span', 'runtime-equipment-feature-summary', detail.featureSummary || '-');
  cell.append(summary);

  const infoControl = createEquipmentDetailControl(
    detailModel,
    'runtime-equipment-info-control',
    summary,
  );
  if (infoControl) {
    cell.append(infoControl);
  }

  return cell;
}

function createCharacterSheetEquipmentControlCell(...children: HTMLElement[]): HTMLTableCellElement {
  const cell = createSharedTableCell('', 'equipment-table-cell runtime-equipment-control-cell');
  cell.append(...children);
  return cell;
}

function createCharacterSheetEquipmentActiveCheckbox(options: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  action: string;
  onChange: () => void;
}): HTMLInputElement {
  const input = createSharedInput();
  input.type = 'checkbox';
  input.className = 'runtime-equipment-active-checkbox';
  input.checked = options.checked;
  input.disabled = options.disabled ?? false;
  input.dataset.action = options.action;
  input.setAttribute('aria-label', options.label);
  input.addEventListener('change', () => {
    if (!input.disabled) {
      options.onChange();
    }
  });
  return input;
}

function createCharacterSheetEquipmentButton(options: {
  text: string;
  label: string;
  disabled?: boolean;
  action: string;
  onClick: () => void;
}): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'runtime-equipment-row-button';
  button.textContent = options.text;
  button.disabled = options.disabled ?? false;
  button.dataset.action = options.action;
  button.setAttribute('aria-label', options.label);
  button.addEventListener('click', () => {
    if (!button.disabled) {
      options.onClick();
    }
  });
  return button;
}

function createCharacterSheetEquipmentNameCell(name: string): HTMLTableCellElement {
  const cell = createSharedRowHeaderCell('equipment-table-cell equipment-table-cell-title runtime-equipment-name-cell');
  cell.textContent = name;
  return cell;
}

function createCharacterSheetEquipmentQuantityCell(
  item: EquipmentPlayItemReadModel,
  actions: CharacterSheetEquipmentActions,
): HTMLTableCellElement {
  const cell = createSharedTableCell('', 'equipment-table-cell runtime-equipment-quantity-cell');
  const stepper = createNumberStepper({
    value: String(item.quantity),
    inputClassName: 'runtime-equipment-quantity-input',
    buttonClassName: 'runtime-equipment-quantity-step-button',
    decreaseLabel: `Decrease ${item.name} quantity`,
    increaseLabel: `Increase ${item.name} quantity`,
    ariaLabel: `${item.name} quantity`,
    min: 0,
    datasetField: `item-quantity:${item.itemId}`,
    onChange: (value, source) => {
      if (source !== 'step') {
        return;
      }

      const nextQuantity = Number.parseInt(value, 10);
      if (Number.isFinite(nextQuantity) && nextQuantity > item.quantity && item.canIncrementQuantity) {
        actions.incrementItemQuantity(item.itemId);
      } else if (Number.isFinite(nextQuantity) && nextQuantity < item.quantity && item.canDecrementQuantity) {
        actions.decrementItemQuantity(item.itemId);
      }
    },
  });
  stepper.input.readOnly = true;
  cell.append(stepper.element);
  return cell;
}

function createRuntimeItemUseCell(
  item: EquipmentPlayItemReadModel,
  actions: CharacterSheetEquipmentActions,
): HTMLTableCellElement {
  return createCharacterSheetEquipmentControlCell(
    ...(item.supportsUse
      ? [createCharacterSheetEquipmentButton({
        text: 'Use',
        label: `Use ${item.name}`,
        disabled: !item.canUse,
        action: `use-item:${item.itemId}`,
        onClick: () => actions.useItem(item.itemId),
      })]
      : []),
  );
}

function createRuntimeWeaponRow(
  weapon: EquipmentPlayWeaponReadModel,
  actions: CharacterSheetEquipmentActions,
): HTMLTableRowElement {
  const row = createSharedTableRow('equipment-table-row runtime-equipment-table-row runtime-equipment-weapon-row');
  row.append(
    createCharacterSheetEquipmentControlCell(createCharacterSheetEquipmentActiveCheckbox({
      label: `Set ${weapon.name} active`,
      checked: weapon.active,
      disabled: weapon.activationDisabled || Boolean(weapon.sourceGranted),
      action: `activate-weapon:${weapon.weaponId}`,
      onChange: () => actions.toggleWeaponActive(weapon),
    })),
    createCharacterSheetEquipmentNameCell(weapon.sourceGranted ? `${weapon.name} (Source-granted)` : weapon.name),
    createSharedTableCell(weapon.slot, 'equipment-table-cell runtime-equipment-slot-cell'),
    createSharedTableCell(weapon.tier, 'equipment-table-cell runtime-equipment-tier-cell'),
    createSharedTableCell(weapon.damageAmount, 'equipment-table-cell runtime-equipment-damage-cell'),
    createSharedTableCell(weapon.damageType, 'equipment-table-cell runtime-equipment-damage-cell'),
    createSharedTableCell(weapon.range, 'equipment-table-cell runtime-equipment-range-cell'),
    createSharedTableCell(weapon.hands, 'equipment-table-cell runtime-equipment-burden-cell'),
    createSharedTableCell(weapon.trait, 'equipment-table-cell runtime-equipment-trait-cell'),
    createCharacterSheetEquipmentFeatureCell(weapon.name, weapon),
    createCharacterSheetEquipmentControlCell(createCharacterSheetEquipmentButton({
      text: 'Remove',
      label: `Remove ${weapon.name}`,
      disabled: !weapon.canRemove || Boolean(weapon.sourceGranted),
      action: `remove-weapon:${weapon.weaponId}`,
      onClick: () => actions.removeWeapon(weapon.weaponId),
    })),
  );
  return row;
}

function createRuntimeArmorRow(
  armor: EquipmentPlayArmorReadModel,
  actions: CharacterSheetEquipmentActions,
): HTMLTableRowElement {
  const row = createSharedTableRow('equipment-table-row runtime-equipment-table-row runtime-equipment-armor-row');
  row.append(
    createCharacterSheetEquipmentControlCell(createCharacterSheetEquipmentActiveCheckbox({
      label: `Set ${armor.name} active`,
      checked: armor.active,
      action: `activate-armor:${armor.armorId}`,
      onChange: () => actions.toggleArmorActive(armor),
    })),
    createCharacterSheetEquipmentNameCell(armor.name),
    createSharedTableCell(armor.tier, 'equipment-table-cell runtime-equipment-tier-cell'),
    createSharedTableCell(armor.armorScore, 'equipment-table-cell runtime-equipment-score-cell'),
    createSharedTableCell(armor.armorSlots, 'equipment-table-cell runtime-equipment-slots-cell'),
    createSharedTableCell(armor.baseThresholds, 'equipment-table-cell runtime-equipment-thresholds-cell'),
    createCharacterSheetEquipmentFeatureCell(armor.name, armor),
    createCharacterSheetEquipmentControlCell(createCharacterSheetEquipmentButton({
      text: 'Remove',
      label: `Remove ${armor.name}`,
      disabled: !armor.canRemove,
      action: `remove-armor:${armor.armorId}`,
      onClick: () => actions.removeArmor(armor.armorId),
    })),
  );
  return row;
}

function createRuntimeItemRow(
  item: EquipmentPlayItemReadModel,
  actions: CharacterSheetEquipmentActions,
): HTMLTableRowElement {
  const row = createSharedTableRow('equipment-table-row runtime-equipment-table-row runtime-equipment-item-row');
  row.append(
    createCharacterSheetEquipmentNameCell(item.name),
    createSharedTableCell(item.type, 'equipment-table-cell runtime-equipment-type-cell'),
    createCharacterSheetEquipmentQuantityCell(item, actions),
    createRuntimeItemUseCell(item, actions),
    createCharacterSheetEquipmentControlCell(createCharacterSheetEquipmentButton({
      text: 'Remove',
      label: `Remove ${item.name}`,
      disabled: !item.canRemove,
      action: `remove-item:${item.itemId}`,
      onClick: () => actions.removeItem(item.itemId),
    })),
    createCharacterSheetEquipmentFeatureCell(item.name, item),
  );
  return row;
}

function createCharacterSheetEquipmentTableSection(
  title: string,
  table: HTMLTableElement,
): HTMLElement {
  const section = createSheetSection(title);
  const tableWrap = document.createElement('div');
  tableWrap.className = 'equipment-table-wrap runtime-equipment-table-wrap';
  tableWrap.dataset.runtimeScrollKey = `${RUNTIME_EQUIPMENT_SCROLL_KEY_PREFIX}${title.toLowerCase()}`;
  tableWrap.append(table);
  section.append(tableWrap);
  return section;
}

function createCharacterSheetEquipmentPanel(
  equipment: EquipmentPlayReadModel,
  actions: CharacterSheetEquipmentActions,
): HTMLElement {
  const panel = document.createElement('div');
  panel.className = 'runtime-sheet-panel runtime-sheet-paper-panel runtime-equipment-panel';
  panel.setAttribute('role', 'tabpanel');

  panel.append(
    createCharacterSheetEquipmentTableSection('Weapons', createSharedTable({
      className: 'equipment-table runtime-equipment-table runtime-equipment-weapon-table',
      emptyMessage: 'No acquired weapons',
      columns: [
        { label: 'Active' },
        { label: 'Item Name' },
        { label: 'Slot' },
        { label: 'Tier' },
        { label: 'Damage Amount' },
        { label: 'Damage Type' },
        { label: 'Range' },
        { label: 'Hands' },
        { label: 'Trait' },
        { label: 'Feature' },
        { label: 'Remove' },
      ],
      entries: equipment.weapons,
      createRow: (weapon) => createRuntimeWeaponRow(weapon, actions),
    })),
    createCharacterSheetEquipmentTableSection('Armor', createSharedTable({
      className: 'equipment-table runtime-equipment-table runtime-equipment-armor-table',
      emptyMessage: 'No acquired armor',
      columns: [
        { label: 'Active' },
        { label: 'Item Name' },
        { label: 'Tier' },
        { label: 'Base Score' },
        { label: 'Armor Slots' },
        { label: 'Base Thresholds' },
        { label: 'Feature' },
        { label: 'Remove' },
      ],
      entries: equipment.armors,
      createRow: (armor) => createRuntimeArmorRow(armor, actions),
    })),
    createCharacterSheetEquipmentTableSection('Items', createSharedTable({
      className: 'equipment-table runtime-equipment-table runtime-equipment-item-table',
      emptyMessage: 'No acquired items',
      columns: [
        { label: 'Item Name' },
        { label: 'Type' },
        { label: 'Qty' },
        { label: 'Use' },
        { label: 'Remove' },
        { label: 'Description' },
      ],
      entries: equipment.items,
      createRow: (item) => createRuntimeItemRow(item, actions),
    })),
  );

  return panel;
}

function createInitialEffectsUiState(): EffectsUiState {
  return {
    activeFilter: 'all',
    drafts: {},
    error: null,
  };
}

function isManualEffectEditable(row: EffectAvailableRow): boolean {
  return row.type === 'manual_modifier'
    && row.target !== null
    && row.operation !== null
    && row.amount?.kind === 'fixed'
    && row.duration !== null;
}

function createEffectDraft(row: EffectAvailableRow): EffectRowDraft {
  return {
    operation: row.operation ?? 'add',
    amount: row.amount?.kind === 'fixed' ? row.amount.value : 1,
    duration: row.duration ?? 'until_removed',
  };
}

function readEffectDraft(
  row: EffectAvailableRow,
  effectsState: EffectsUiState,
): EffectRowDraft {
  effectsState.drafts[row.id] ??= createEffectDraft(row);
  return effectsState.drafts[row.id] as EffectRowDraft;
}

function readEffectAmountInput(value: string): number {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? Math.max(1, parsed) : 1;
}

function formatEffectOperation(operation: ScalarEnhancementOperation | null): string {
  return operation ? humanizeLabel(operation) : '-';
}

function formatEffectDuration(duration: ContributionDuration | null): string {
  return duration ? RUNTIME_EFFECT_DURATION_LABELS[duration] : '-';
}

function formatEffectAmountPrefix(operation: ScalarEnhancementOperation): string {
  return operation === 'subtract' ? '-' : '+';
}

function formatEffectLookupTarget(amount: Extract<EnhancementTemplateAmount, { kind: 'scalar_lookup' }>): string {
  return CharacterScalarDefinition.tryFromKey(amount.target)?.displayName ?? humanizeLabel(amount.target);
}

function readEffectFixedValue(
  operation: ScalarEnhancementOperation,
  amount: Extract<EnhancementTemplateAmount, { kind: 'fixed' }>,
): number {
  return operation === 'subtract' ? -amount.value : amount.value;
}

function formatEffectAmount(
  operation: ScalarEnhancementOperation | null,
  amount: EnhancementTemplateAmount | null,
): string {
  if (!operation) {
    return '-';
  }

  if (!amount) {
    return '-';
  }

  if (amount.kind === 'dice') {
    return `${formatEffectAmountPrefix(operation)}${amount.count}d${amount.dieSize}`;
  }

  if (amount.kind === 'scalar_lookup') {
    return `${formatEffectAmountPrefix(operation)}{${formatEffectLookupTarget(amount)}}`;
  }

  if (operation === 'set') {
    return `Set ${amount.value}`;
  }

  return formatSignedValue(readEffectFixedValue(operation, amount));
}

function formatEffectCategory(row: EffectAvailableRow): string {
  if (row.type === 'condition') {
    return 'Condition';
  }

  if (row.type === 'custom_effect') {
    return 'Custom';
  }

  const category = row.target
    ? CharacterScalarDefinition.tryFromKey(row.target)?.category
    : null;
  return category ? humanizeLabel(category) : 'Custom';
}

function createEffectReadonlyCell(text: string, className: string): HTMLTableCellElement {
  const cell = createSharedTableCell(text || '-', `equipment-table-cell runtime-effects-readonly-cell ${className}`);
  cell.setAttribute('aria-readonly', 'true');
  return cell;
}

function createEffectControlCell(...children: HTMLElement[]): HTMLTableCellElement {
  const cell = createSharedTableCell('', 'equipment-table-cell runtime-effects-control-cell');
  cell.append(...children);
  return cell;
}

function createEffectActiveCheckbox(
  row: EffectAvailableRow,
  actions: EffectsActions,
): HTMLInputElement {
  const input = createSharedInput();
  input.type = 'checkbox';
  input.className = 'runtime-effects-active-checkbox';
  input.checked = row.active;
  input.dataset.field = `effect:${row.id}:active`;
  input.setAttribute('aria-label', `${row.active ? 'Deactivate' : 'Activate'} ${row.name}`);
  input.addEventListener('change', () => actions.toggleActive(row, input.checked));
  return input;
}

function createEffectNameCell(
  row: EffectAvailableRow | EffectActiveSummaryRow,
): HTMLTableCellElement {
  const cell = createSharedRowHeaderCell('equipment-table-cell equipment-table-cell-title runtime-effects-name-cell');
  const name = document.createElement('span');
  name.textContent = row.name;
  cell.append(name);

  if (row.detailsText) {
    const infoControl = createInfoControl(
      {
        title: row.name,
        body: row.detailsText,
      },
      name,
    );
    infoControl.classList.add('runtime-effects-info-control');
    cell.append(infoControl);
  }

  return cell;
}

function createEffectSelect(
  row: EffectAvailableRow,
  field: 'operation' | 'duration',
  value: string,
  options: Array<{ value: string; label: string }>,
  onChange: (value: string) => void,
): HTMLSelectElement {
  const select = document.createElement('select');
  select.className = 'runtime-effects-select';
  select.dataset.field = `effect:${row.id}:${field}`;
  select.value = value;

  for (const option of options) {
    const optionElement = document.createElement('option');
    optionElement.value = option.value;
    optionElement.textContent = option.label;
    select.append(optionElement);
  }

  select.value = value;
  select.addEventListener('change', () => onChange(select.value));
  return select;
}

function createEffectsActiveFilter(
  effectsState: EffectsUiState,
  actions: EffectsActions,
): HTMLElement {
  const field = document.createElement('label');
  field.className = 'runtime-effects-filter-field';

  const label = createTextBlock('span', 'runtime-effects-filter-label', 'Show');
  const select = document.createElement('select');
  select.className = 'runtime-effects-select runtime-effects-filter-select';
  select.dataset.field = 'effects-active-filter';
  select.value = effectsState.activeFilter;

  const options: Array<{ value: EffectsActiveFilter; label: string }> = [
    { value: 'all', label: 'All' },
    { value: 'active', label: 'Active' },
    { value: 'inactive', label: 'Inactive' },
  ];

  for (const option of options) {
    const optionElement = document.createElement('option');
    optionElement.value = option.value;
    optionElement.textContent = option.label;
    select.append(optionElement);
  }

  select.value = effectsState.activeFilter;
  select.addEventListener('change', () => actions.updateActiveFilter(select.value as EffectsActiveFilter));
  field.append(label, select);
  return field;
}

function createEffectOperationCell(
  row: EffectAvailableRow,
  effectsState: EffectsUiState,
  actions: EffectsActions,
): HTMLTableCellElement {
  if (!isManualEffectEditable(row)) {
    return createEffectReadonlyCell(formatEffectOperation(row.operation), 'runtime-effects-operation-cell');
  }

  const draft = readEffectDraft(row, effectsState);
  return createEffectControlCell(createEffectSelect(
    row,
    'operation',
    draft.operation,
    [
      { value: 'add', label: 'Add' },
      { value: 'subtract', label: 'Subtract' },
    ],
    (value) => actions.updateOperation(row, value as ScalarEnhancementOperation),
  ));
}

function createEffectAmountCell(
  row: EffectAvailableRow,
  effectsState: EffectsUiState,
  actions: EffectsActions,
): HTMLTableCellElement {
  if (!isManualEffectEditable(row)) {
    return createEffectReadonlyCell(formatEffectAmount(row.operation, row.amount), 'runtime-effects-amount-cell');
  }

  const draft = readEffectDraft(row, effectsState);
  const stepper = createNumberStepper({
    value: String(draft.amount),
    inputClassName: 'runtime-effects-amount-input',
    buttonClassName: 'runtime-effects-amount-step-button',
    decreaseLabel: `Decrease ${row.name} amount`,
    increaseLabel: `Increase ${row.name} amount`,
    ariaLabel: `${row.name} amount`,
    min: 1,
    datasetField: `effect:${row.id}:amount`,
    onChange: (value) => actions.updateAmount(row, readEffectAmountInput(value)),
  });

  return createEffectControlCell(stepper.element);
}

function createEffectDurationCell(
  row: EffectAvailableRow,
  durations: ContributionDuration[],
  effectsState: EffectsUiState,
  actions: EffectsActions,
): HTMLTableCellElement {
  if (!isManualEffectEditable(row)) {
    return createEffectReadonlyCell(formatEffectDuration(row.duration), 'runtime-effects-duration-cell');
  }

  const draft = readEffectDraft(row, effectsState);
  return createEffectControlCell(createEffectSelect(
    row,
    'duration',
    draft.duration,
    durations.map((duration) => ({
      value: duration,
      label: RUNTIME_EFFECT_DURATION_LABELS[duration],
    })),
    (value) => actions.updateDuration(row, value as ContributionDuration),
  ));
}

function readEffectSortValue(
  row: EffectAvailableRow,
  key: EffectsSortKey,
  effectsState: EffectsUiState,
): string {
  if (key === 'type') {
    return formatEffectCategory(row);
  }

  if (key === 'operation') {
    return isManualEffectEditable(row)
      ? readEffectDraft(row, effectsState).operation
      : formatEffectOperation(row.operation);
  }

  if (key === 'amount') {
    return isManualEffectEditable(row)
      ? String(readEffectDraft(row, effectsState).amount).padStart(4, '0')
      : formatEffectAmount(row.operation, row.amount);
  }

  if (key === 'duration') {
    return isManualEffectEditable(row)
      ? readEffectDraft(row, effectsState).duration
      : formatEffectDuration(row.duration);
  }

  return row[key];
}

function shouldShowEffectRow(row: EffectAvailableRow, filter: EffectsActiveFilter): boolean {
  if (filter === 'active') {
    return row.active;
  }

  if (filter === 'inactive') {
    return !row.active;
  }

  return true;
}

function filterEffectRows(
  rows: EffectAvailableRow[],
  effectsState: EffectsUiState,
): EffectAvailableRow[] {
  return rows.filter((row) => shouldShowEffectRow(row, effectsState.activeFilter));
}

function compareEffectRows(
  left: EffectAvailableRow,
  right: EffectAvailableRow,
  sortState: SharedSortState<EffectsSortKey>,
  effectsState: EffectsUiState,
): number {
  const direction = sortState.direction === 'asc' ? 1 : -1;
  const leftValue = readEffectSortValue(left, sortState.key, effectsState);
  const rightValue = readEffectSortValue(right, sortState.key, effectsState);
  return direction * (leftValue.localeCompare(rightValue) || left.id.localeCompare(right.id));
}

function sortEffectRows(
  rows: EffectAvailableRow[],
  effectsState: EffectsUiState,
): EffectAvailableRow[] {
  const sortState = effectsState.sortState;
  if (!sortState) {
    return rows;
  }

  return [...rows].sort((left, right) => compareEffectRows(left, right, sortState, effectsState));
}

function readEffectActiveSortValue(
  row: EffectActiveSummaryRow,
  key: EffectsActiveSummarySortKey,
): string {
  if (key === 'target') {
    return row.targetLabel;
  }

  if (key === 'profile') {
    return row.targetProfileLabel;
  }

  if (key === 'operation') {
    return formatEffectOperation(row.operation);
  }

  if (key === 'amount') {
    return formatEffectAmount(row.operation, row.amount);
  }

  if (key === 'duration') {
    return formatEffectDuration(row.duration);
  }

  return row[key];
}

function sortEffectActiveRows(
  rows: EffectActiveSummaryRow[],
  sortState?: SharedSortState<EffectsActiveSummarySortKey>,
): EffectActiveSummaryRow[] {
  if (!sortState) {
    return rows;
  }

  const direction = sortState.direction === 'asc' ? 1 : -1;
  return [...rows].sort((left, right) => direction * (
    readEffectActiveSortValue(left, sortState.key)
      .localeCompare(readEffectActiveSortValue(right, sortState.key))
    || left.id.localeCompare(right.id)
  ));
}

function createEffectRow(
  row: EffectAvailableRow,
  durations: ContributionDuration[],
  effectsState: EffectsUiState,
  actions: EffectsActions,
): HTMLTableRowElement {
  const tableRow = createSharedTableRow('equipment-table-row runtime-effects-table-row');
  tableRow.dataset.effectRowId = row.id;
  tableRow.append(
    createEffectControlCell(createEffectActiveCheckbox(row, actions)),
    createEffectNameCell(row),
    createSharedTableCell(formatEffectCategory(row), 'equipment-table-cell runtime-effects-type-cell'),
    createEffectOperationCell(row, effectsState, actions),
    createEffectAmountCell(row, effectsState, actions),
    createEffectDurationCell(row, durations, effectsState, actions),
    createSharedTableCell(row.source, 'equipment-table-cell runtime-effects-source-cell'),
  );
  return tableRow;
}

function createEffectActiveSummaryRow(row: EffectActiveSummaryRow): HTMLTableRowElement {
  const tableRow = createSharedTableRow('equipment-table-row runtime-effects-table-row');
  tableRow.dataset.activeEffectRowId = row.id;
  tableRow.append(
    createEffectNameCell(row),
    createSharedTableCell(row.targetProfileLabel, 'equipment-table-cell runtime-effects-profile-cell'),
    createSharedTableCell(row.targetLabel, 'equipment-table-cell runtime-effects-target-cell'),
    createSharedTableCell(formatEffectOperation(row.operation), 'equipment-table-cell runtime-effects-operation-cell'),
    createSharedTableCell(formatEffectAmount(row.operation, row.amount), 'equipment-table-cell runtime-effects-amount-cell'),
    createSharedTableCell(formatEffectDuration(row.duration), 'equipment-table-cell runtime-effects-duration-cell'),
    createSharedTableCell(row.source, 'equipment-table-cell runtime-effects-source-cell'),
  );
  return tableRow;
}

function createEffectsError(error: string): HTMLElement {
  const message = createTextBlock('p', 'runtime-effects-error', error);
  message.setAttribute('role', 'status');
  return message;
}

function readEffectConditionId(row: EffectAvailableRow): string {
  return row.id.replace(/^condition:/, '');
}

function readEffectCustomId(row: EffectAvailableRow): string {
  return row.id.replace(/^custom-effect:/, '');
}

function applyEffectRow(
  managers: AppManagers,
  row: EffectAvailableRow,
  draft: EffectRowDraft,
): void {
  if (row.type === 'manual_modifier' && row.target) {
    managers.effectsManager.applyManualEffect({
      target: row.target,
      operation: draft.operation,
      amount: { kind: 'fixed', value: draft.amount },
      duration: draft.duration,
    });
    return;
  }

  if (row.type === 'condition') {
    managers.effectsManager.applyConditionEffect(readEffectConditionId(row));
    return;
  }

  managers.effectsManager.applyCustomEffect(readEffectCustomId(row));
}

function removeEffectRow(managers: AppManagers, row: EffectAvailableRow): void {
  if (row.type === 'manual_modifier' && row.target) {
    managers.effectsManager.removeManualEffect(row.target);
    return;
  }

  if (row.type === 'condition') {
    managers.effectsManager.removeConditionEffect(readEffectConditionId(row));
    return;
  }

  managers.effectsManager.removeCustomEffect(readEffectCustomId(row));
}

const STANDARD_CONDITION_EFFECT_IDS: ReadonlySet<string> = new Set([
  'condition:hidden', 'condition:vulnerable', 'condition:restrained',
]);

function isStandardConditionRow(row: EffectAvailableRow): boolean {
  return row.type === 'condition' && STANDARD_CONDITION_EFFECT_IDS.has(row.id);
}

function createConditionEffectRow(row: EffectAvailableRow, actions: EffectsActions): HTMLTableRowElement {
  const tableRow = createSharedTableRow('equipment-table-row runtime-effects-table-row');
  tableRow.dataset.effectRowId = row.id;
  tableRow.append(
    createEffectControlCell(createEffectActiveCheckbox(row, actions)),
    createEffectNameCell(row),
    createSharedTableCell(readConditionReminderText(row) ?? '', 'equipment-table-cell runtime-effects-condition-description-cell'),
  );
  return tableRow;
}

function createStandardConditionsSection(rows: EffectAvailableRow[], actions: EffectsActions): HTMLElement {
  const tableWrap = document.createElement('div');
  tableWrap.className = 'equipment-table-wrap runtime-effects-table-wrap runtime-effects-table-wrap-scroll';
  tableWrap.dataset.runtimeScrollKey = `${RUNTIME_EFFECTS_SCROLL_KEY_PREFIX}conditions`;
  const table = createSharedTable({
    className: 'equipment-table runtime-effects-table runtime-effects-conditions-table',
    headCellClassName: 'equipment-table-head',
    emptyMessage: 'No standard conditions available',
    columns: [{ label: 'Active' }, { label: 'Name' }, { label: 'Description' }],
    entries: rows,
    createRow: row => createConditionEffectRow(row, actions),
  });
  table.setAttribute('aria-label', 'Conditions');
  tableWrap.append(table);
  return createSheetSection('Conditions', tableWrap);
}

function createEffectsPanel(
  rows: EffectAvailableRow[],
  activeRows: EffectActiveSummaryRow[],
  durations: ContributionDuration[],
  effectsState: EffectsUiState,
  actions: EffectsActions,
): HTMLElement {
  const panel = document.createElement('div');
  panel.className = 'runtime-sheet-panel runtime-sheet-paper-panel runtime-effects-panel';
  panel.setAttribute('role', 'tabpanel');

  const tableWrap = document.createElement('div');
  tableWrap.className = 'equipment-table-wrap runtime-effects-table-wrap runtime-effects-table-wrap-scroll';
  tableWrap.dataset.runtimeScrollKey = `${RUNTIME_EFFECTS_SCROLL_KEY_PREFIX}available`;
  const availableTable = createSharedTable({
    className: 'equipment-table runtime-effects-table runtime-effects-available-table',
    headCellClassName: 'equipment-table-head',
    emptyMessage: 'No available effects',
    sortState: effectsState.sortState,
    onSortChange: actions.sort,
    columns: [
      { label: 'Active' },
      { label: 'Name', sortKey: 'name' },
      { label: 'Type', sortKey: 'type' },
      { label: 'Operation', sortKey: 'operation' },
      { label: 'Amount', sortKey: 'amount' },
      { label: 'Duration', sortKey: 'duration' },
      { label: 'Source', sortKey: 'source' },
    ],
    entries: sortEffectRows(filterEffectRows(rows.filter(row => !isStandardConditionRow(row)), effectsState), effectsState),
    createRow: (row) => createEffectRow(row, durations, effectsState, actions),
  });
  availableTable.setAttribute('aria-label', 'Available Effects');
  tableWrap.append(availableTable);
  panel.append(createStandardConditionsSection(rows.filter(isStandardConditionRow), actions));

  panel.append(createSheetSection('Available Effects', createEffectsActiveFilter(effectsState, actions), tableWrap));

  const activeSummaryWrap = document.createElement('div');
  activeSummaryWrap.className = 'equipment-table-wrap runtime-effects-table-wrap runtime-effects-table-wrap-scroll';
  activeSummaryWrap.dataset.runtimeScrollKey = `${RUNTIME_EFFECTS_SCROLL_KEY_PREFIX}active-summary`;
  activeSummaryWrap.append(createSharedTable({
    className: 'equipment-table runtime-effects-table runtime-effects-active-summary-table',
    headCellClassName: 'equipment-table-head',
    emptyMessage: 'No active effects',
    sortState: effectsState.activeSummarySortState,
    onSortChange: actions.sortActiveSummary,
    columns: [
      { label: 'Name', sortKey: 'name' },
      { label: 'Profile', sortKey: 'profile' },
      { label: 'Target', sortKey: 'target' },
      { label: 'Operation', sortKey: 'operation' },
      { label: 'Amount', sortKey: 'amount' },
      { label: 'Duration', sortKey: 'duration' },
      { label: 'Source', sortKey: 'source' },
    ],
    entries: sortEffectActiveRows(activeRows, effectsState.activeSummarySortState),
    createRow: createEffectActiveSummaryRow,
  }));
  panel.append(createSheetSection('Active Effects Summary', activeSummaryWrap));

  if (effectsState.error) {
    panel.append(createEffectsError(effectsState.error));
  }

  return panel;
}

function createInitialRestDraft(model: RestReadModel): RestDraft {
  return {
    restKind: model.restOptions[0]?.id ?? 'short',
    moveSelections: Object.fromEntries(
      model.downtimeMoveSlots.map((slot) => [slot.id, '']),
    ) as Record<string, RestMoveId | ''>,
    prepareSelections: {},
    confirming: false,
  };
}

function readRestMove(
  model: RestReadModel,
  restKind: RestKind,
  moveId: RestMoveId | '',
): RestMoveReadModel | null {
  return moveId ? model.moves[restKind].find((move) => move.id === moveId) ?? null : null;
}

function isRestDraftComplete(model: RestReadModel, draft: RestDraft): boolean {
  return model.downtimeMoveSlots.every((slot) => {
    const move = readRestMove(model, draft.restKind, draft.moveSelections[slot.id] ?? '');

    if (!move) {
      return false;
    }

    return !move.prepareOptions || Boolean(draft.prepareSelections[slot.id]);
  });
}

function createRestKindControl(
  option: RestReadModel['restOptions'][number],
  selected: boolean,
  actions: RestActions,
): HTMLElement {
  const label = document.createElement('label');
  label.className = 'runtime-rest-kind-option';
  const input = createSharedInput();
  input.type = 'radio';
  input.name = 'runtime-rest-kind';
  input.value = option.id;
  input.checked = selected;
  input.dataset.field = `rest-kind:${option.id}`;
  input.addEventListener('change', () => actions.selectRestKind(option.id));
  label.append(input, createTextBlock('span', 'runtime-rest-kind-label', option.label));
  return label;
}

function createMoveOption(move: RestMoveReadModel): HTMLOptionElement {
  const option = document.createElement('option');
  option.value = move.id;
  option.textContent = move.label;
  return option;
}

function createRestMoveSelector(
  model: RestReadModel,
  draft: RestDraft,
  slot: RestReadModel['downtimeMoveSlots'][number],
  actions: RestActions,
): HTMLElement {
  const field = document.createElement('label');
  field.className = 'runtime-rest-move-field';
  const select = document.createElement('select');
  select.className = 'runtime-rest-move-select';
  select.dataset.field = `rest-move:${slot.id}`;
  select.value = draft.moveSelections[slot.id] ?? '';
  select.addEventListener('change', () => actions.selectMove(slot.id, select.value as RestMoveId | ''));

  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = 'Choose a downtime move';
  select.append(placeholder, ...model.moves[draft.restKind].map(createMoveOption));
  select.value = draft.moveSelections[slot.id] ?? '';

  field.append(
    createTextBlock('span', 'runtime-rest-move-label', slot.label),
    select,
  );

  const move = readRestMove(model, draft.restKind, draft.moveSelections[slot.id] ?? '');
  if (move) {
    field.append(createTextBlock('p', 'runtime-rest-move-description', move.description));
    if (move.prepareOptions) {
      field.append(createPrepareModeGroup(slot.id, slot.label, move, draft, actions));
    }
  }

  return field;
}

function createPrepareModeGroup(
  slotId: string,
  slotLabel: string,
  move: RestMoveReadModel,
  draft: RestDraft,
  actions: RestActions,
): HTMLElement {
  const group = document.createElement('div');
  group.className = 'runtime-rest-prepare-options';
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-label', `${slotLabel} Prepare choice`);

  for (const option of move.prepareOptions ?? []) {
    const label = document.createElement('label');
    label.className = 'runtime-rest-prepare-option';
    const input = createSharedInput();
    input.type = 'radio';
    input.name = `runtime-rest-prepare-${slotId}`;
    input.value = option.id;
    input.checked = draft.prepareSelections[slotId] === option.id;
    input.dataset.field = `rest-prepare:${slotId}:${option.id}`;
    input.setAttribute('aria-label', `${option.label} for ${slotLabel}`);
    input.addEventListener('change', () => actions.selectPrepareMode(slotId, option.id));
    label.append(input, createTextBlock('span', 'runtime-rest-prepare-label', `${option.label} (+${option.hopeGain} Hope)`));
    group.append(label);
  }

  return group;
}

function createRestReminder(reminder: RestReminderReadModel): HTMLElement {
  const item = document.createElement('p');
  item.className = 'runtime-rest-reminder';
  item.append(
    createTextBlock('span', 'runtime-sheet-label', reminder.label),
    createTextBlock('span', 'runtime-sheet-value', reminder.text),
  );
  return item;
}

function createRestMoveReminder(move: RestMoveReadModel): HTMLElement {
  return createRestReminder({
    id: move.id,
    label: move.label,
    text: move.description,
  });
}

function createRestReminders(model: RestReadModel, draft: RestDraft): HTMLElement {
  const reminders = document.createElement('div');
  reminders.className = 'runtime-rest-reminders';
  reminders.append(
    ...model.reminders.map(createRestReminder),
    ...model.moves[draft.restKind].filter((move) => move.reminderOnly).map(createRestMoveReminder),
  );
  return reminders;
}

function createRestConfirmation(
  model: RestReadModel,
  draft: RestDraft,
  actions: RestActions,
): HTMLElement {
  const restLabel = model.restOptions.find((option) => option.id === draft.restKind)?.label ?? 'Rest';
  const section = createSheetSection(
    `Confirm ${restLabel}`,
    createTextBlock('p', 'runtime-rest-confirmation-copy', 'Confirm before applying these rest moves to the character.'),
  );
  section.classList.add('runtime-rest-confirmation');

  const list = document.createElement('ul');
  list.className = 'runtime-rest-confirmation-list';
  for (const slot of model.downtimeMoveSlots) {
    const move = readRestMove(model, draft.restKind, draft.moveSelections[slot.id] ?? '');
    if (move) {
      list.append(createTextBlock('li', 'runtime-rest-confirmation-item', `${slot.label}: ${move.label}`));
    }
  }

  section.append(list, createRestActionButton('Confirm Rest', 'rest-confirm', false, actions.confirmRest));
  section.append(createRestActionButton('Cancel', 'rest-cancel-confirmation', false, actions.cancelConfirmation));
  return section;
}

function createRestActionButton(
  text: string,
  action: string,
  disabled: boolean,
  onClick: () => void,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'runtime-rest-action-button';
  button.textContent = text;
  button.disabled = disabled;
  button.dataset.action = action;
  button.addEventListener('click', () => {
    if (!button.disabled) {
      onClick();
    }
  });
  return button;
}

function createRestPanel(
  model: RestReadModel,
  draft: RestDraft,
  actions: RestActions,
): HTMLElement {
  const panel = document.createElement('div');
  panel.className = 'runtime-sheet-panel runtime-sheet-paper-panel runtime-rest-panel';
  panel.setAttribute('role', 'tabpanel');

  const restKindControls = document.createElement('div');
  restKindControls.className = 'runtime-rest-kind-controls';
  restKindControls.setAttribute('role', 'radiogroup');
  restKindControls.setAttribute('aria-label', 'Rest type');
  restKindControls.append(
    ...model.restOptions.map((option) => createRestKindControl(option, option.id === draft.restKind, actions)),
  );

  const moveFields = document.createElement('div');
  moveFields.className = 'runtime-rest-move-grid';
  moveFields.append(
    ...model.downtimeMoveSlots.map((slot) => createRestMoveSelector(model, draft, slot, actions)),
  );

  const applyDisabled = !isRestDraftComplete(model, draft);
  const actionRow = document.createElement('div');
  actionRow.className = 'runtime-rest-action-row';
  actionRow.append(createRestActionButton('Apply Rest', 'rest-apply', applyDisabled, actions.showConfirmation));

  panel.append(
    createSheetSection('Rest Type', restKindControls),
    createSheetSection('Downtime Moves', moveFields),
    createSheetSection('Reminders', createRestReminders(model, draft)),
    actionRow,
  );

  if (draft.confirming) {
    panel.append(createRestConfirmation(model, draft, actions));
  }

  return panel;
}

function formatDiceExpression(request: DiceResultReadModel): string {
  const baseExpression = `${request.diceAmount.count}d${request.diceAmount.dieSize}`;
  if (request.target === 'focus.refocus') {
    if (request.diceAmount.count === 0) return 'No dice';
    return request.diceAmount.count === 1 ? baseExpression : `Highest of ${baseExpression}`;
  }
  const modifier = request.fixedModifier ?? 0;

  if (modifier === 0) {
    return baseExpression;
  }

  return modifier > 0
    ? `${baseExpression} + ${modifier}`
    : `${baseExpression} - ${Math.abs(modifier)}`;
}

function readDiceResultDraft(value: string): number | null {
  if (!/^\d+$/.test(value.trim())) {
    return null;
  }

  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function readDiceResultRange(request: DiceResultReadModel): { min: number; max: number } {
  if (request.target === 'focus.refocus') {
    return request.diceAmount.count === 0 ? { min: 0, max: 0 } : { min: 1, max: request.diceAmount.dieSize };
  }
  return {
    min: request.diceAmount.count,
    max: request.diceAmount.count * request.diceAmount.dieSize,
  };
}

function isDiceResultDraftValid(request: DiceResultReadModel, value: string): boolean {
  const result = readDiceResultDraft(value);
  const range = readDiceResultRange(request);

  return result !== null && result >= range.min && result <= range.max;
}

function createDiceResultEntryNote(request: DiceResultReadModel): string {
  const range = readDiceResultRange(request);
  const modifier = request.fixedModifier ?? 0;
  const modifierText = modifier === 0
    ? ''
    : ` The ${modifier > 0 ? '+' : '-'} ${Math.abs(modifier)} modifier is applied by the owner after entry.`;

  return `Enter only the rolled dice result (${range.min}-${range.max}).${modifierText}`;
}

function createDiceResultModal(
  request: DiceResultReadModel,
  actions: RestActions,
): HTMLElement {
  const range = readDiceResultRange(request);
  let resultDraft = String(range.min);
  const overlay = document.createElement('div');
  overlay.className = 'app-info-panel-overlay runtime-dice-result-overlay';

  const backdrop = document.createElement('div');
  backdrop.className = 'app-info-panel-backdrop';
  backdrop.addEventListener('click', () => actions.cancelDiceResult(request.id));

  const modal = document.createElement('section');
  modal.className = 'app-info-panel runtime-dice-result-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', request.actionLabel);

  let applyButton: HTMLButtonElement;
  const stepper = createNumberStepper({
    value: resultDraft,
    inputClassName: 'runtime-dice-result-input',
    buttonClassName: 'runtime-dice-result-step-button',
    decreaseLabel: `Decrease ${request.actionLabel} result`,
    increaseLabel: `Increase ${request.actionLabel} result`,
    ariaLabel: `${request.actionLabel} result`,
    min: range.min,
    max: range.max,
    allowEmpty: true,
    datasetField: 'runtime-dice-result',
    onChange: (value) => {
      resultDraft = value;
      applyButton.disabled = !isDiceResultDraftValid(request, resultDraft);
    },
  });

  applyButton = createRestActionButton('Apply', 'dice-result-apply', true, () => {
    const result = readDiceResultDraft(resultDraft);
    if (result !== null && isDiceResultDraftValid(request, resultDraft)) {
      actions.applyDiceResult(request, result);
    }
  });
  applyButton.disabled = !isDiceResultDraftValid(request, resultDraft);
  const cancelButton = createRestActionButton('Cancel', 'dice-result-cancel', false, () => actions.cancelDiceResult(request.id));

  modal.append(
    createTextBlock('h3', 'app-info-panel-title', request.actionLabel),
    createTextBlock('p', 'runtime-dice-result-expression', formatDiceExpression(request)),
    createTextBlock('p', 'runtime-dice-result-copy', request.displayText),
    stepper.element,
    ...(request.target === 'focus.refocus'
      ? []
      : [createTextBlock('p', 'runtime-dice-result-note', createDiceResultEntryNote(request))]),
    applyButton,
    cancelButton,
  );
  overlay.append(backdrop, modal);
  return overlay;
}

function featureActionIdentityMatches(
  left: FeatureActionIdentity,
  right: FeatureActionIdentity,
): boolean {
  return left.sourceKind === right.sourceKind
    && left.sourceId === right.sourceId
    && left.actionId === right.actionId
    && left.profileId === right.profileId;
}

function createCharacterSheetPanel(
  model: CharacterSheetReadModel,
  actions: CharacterSheetActions,
  featureActions: FeatureActionReadModel[] = [],
  runtimeFeatureActions?: FeatureActions,
): HTMLElement {
  const sheetPanel = document.createElement('div');
  sheetPanel.className = 'runtime-sheet-panel runtime-sheet-paper-panel runtime-sheet-summary-panel';
  sheetPanel.setAttribute('role', 'tabpanel');

  const sheetGrid = document.createElement('div');
  sheetGrid.className = 'runtime-sheet-panel-grid';

  const leftPanel = document.createElement('div');
  leftPanel.className = 'runtime-sheet-column runtime-sheet-left-panel';
  leftPanel.append(
    createDamageHealthSection(model, actions),
    createHopeSection(model, actions),
    createExperienceSection(model),
    createGoldSection(model, actions),
    createClassFeatureSection(model, featureActions, runtimeFeatureActions, actions.openMartialStances, actions.setPrayerDiceCount, actions.setSlayerDiceCount),
  );

  const rightPanel = document.createElement('div');
  rightPanel.className = 'runtime-sheet-column runtime-sheet-right-panel';
  if (model.alternateForm?.workflow.active) {
    rightPanel.append(
      createActiveWeaponsSection(model),
      ...createAlternateFormSheetSections(model, {
        createSection: createSheetSection,
        createInlineValue,
        createFeatureRows,
      }),
    );
  } else {
    rightPanel.append(
      createActiveWeaponsSection(model),
      createActiveArmorSection(model),
      createInventorySection(model.equipment),
      createHeritageFeatureSection(model),
    );
  }

  sheetGrid.append(leftPanel, rightPanel);
  sheetPanel.append(sheetGrid);
  return sheetPanel;
}

function createCharacterInfoSection(
  title: string,
  sectionClassName: string,
  ...children: HTMLElement[]
): HTMLElement {
  const section = document.createElement('section');
  section.className = `runtime-character-info-section ${sectionClassName}`;
  section.append(
    createTextBlock('h3', 'runtime-character-info-section-title', title),
    ...children,
  );
  return section;
}

function createCharacterInfoEmpty(text: string): HTMLElement {
  return createTextBlock('p', 'runtime-character-info-empty', text);
}

function createCharacterInfoFact(label: string, value: string | number | null, emptyText: string): HTMLElement {
  const fact = document.createElement('div');
  fact.className = 'runtime-character-info-fact';
  fact.append(
    createTextBlock('span', 'runtime-character-info-fact-label', label),
    createTextBlock('span', 'runtime-character-info-fact-value', value === null ? emptyText : String(value)),
  );
  return fact;
}

function createProfilePortrait(
  notes: Pick<IProfileNotesState, 'portrait'>,
  alt: string,
  includeEmptyReminders: boolean,
): HTMLElement[] {
  if (!notes.portrait) {
    return includeEmptyReminders ? [createCharacterInfoEmpty('No portrait added')] : [];
  }

  const image = document.createElement('img');
  image.className = 'runtime-character-info-portrait';
  image.setAttribute('src', notes.portrait.dataUrl);
  image.setAttribute('alt', alt);
  return [image];
}

function createCharacterInfoPortrait(
  model: CharacterInfoReadModel,
  includeEmptyReminders: boolean,
): HTMLElement[] {
  return createProfilePortrait(
    { portrait: model.character.portrait },
    `Portrait of ${model.character.name}`,
    includeEmptyReminders,
  );
}

export function createSheetProfileNotes(
  notes: IProfileNotesState,
  profileLabel: string,
): HTMLElement[] {
  return [
    createCharacterInfoSection(
      'Portrait',
      'runtime-character-info-character',
      ...createProfilePortrait(notes, `Portrait of ${profileLabel}`, true),
    ),
    createCharacterInfoSection(
      'Description',
      'runtime-character-info-description',
      ...(notes.description
        ? [createTextBlock('p', 'runtime-character-info-description-text', notes.description)]
        : [createCharacterInfoEmpty('No description added')]),
    ),
  ];
}

function appendOptionalCharacterInfoFact(
  facts: HTMLElement,
  label: string,
  value: string | null,
  emptyText: string,
  includeEmptyReminders: boolean,
): void {
  if (value !== null || includeEmptyReminders) {
    facts.append(createCharacterInfoFact(label, value, emptyText));
  }
}

function createCharacterInfoIdentity(
  model: CharacterInfoReadModel,
  includeEmptyReminders: boolean,
): HTMLElement {
  const facts = document.createElement('div');
  facts.className = 'runtime-character-info-facts';
  facts.append(
    createCharacterInfoFact('Name', model.character.name, 'Character name not set'),
    createCharacterInfoFact('Level', model.character.level, 'Level not set'),
  );
  appendOptionalCharacterInfoFact(
    facts,
    'Class',
    model.character.className,
    'Class not selected',
    includeEmptyReminders,
  );
  appendOptionalCharacterInfoFact(
    facts,
    'Subclass',
    model.character.subclassName,
    'Subclass not selected',
    includeEmptyReminders,
  );
  appendOptionalCharacterInfoFact(
    facts,
    'Ancestry',
    model.character.ancestryNames.length > 0 ? model.character.ancestryNames.join(', ') : null,
    'Ancestry not selected',
    includeEmptyReminders,
  );
  appendOptionalCharacterInfoFact(
    facts,
    'Community',
    model.character.communityName,
    'Community not selected',
    includeEmptyReminders,
  );
  return facts;
}

function createCharacterInfoFeature(
  feature: HeritagePackReadModelFeature | ClassPackReadModelFeature,
): HTMLElement {
  const entry = document.createElement('div');
  entry.className = 'runtime-character-info-feature';
  entry.append(
    createTextBlock('h3', 'runtime-character-info-reference-name', feature.name),
    createTextBlock('p', 'runtime-character-info-reference-text', feature.text),
  );
  return entry;
}

function createCharacterInfoReference(
  name: string,
  descriptions: Array<string | null>,
  ...features: Array<HeritagePackReadModelFeature | ClassPackReadModelFeature>
): HTMLElement {
  const entry = document.createElement('div');
  entry.className = 'runtime-character-info-reference';
  entry.append(createTextBlock('h3', 'runtime-character-info-reference-name', name));
  descriptions.forEach((description) => {
    if (description) {
      entry.append(createTextBlock('p', 'runtime-character-info-reference-text', description));
    }
  });
  entry.append(...features.map(createCharacterInfoFeature));
  return entry;
}

function createCharacterInfoHeritage(
  model: CharacterInfoReadModel,
  includeEmptyReminders: boolean,
): HTMLElement[] {
  const ancestryReferences = model.heritage.ancestries.length > 0
    ? model.heritage.ancestries.map((ancestry) => createCharacterInfoReference(ancestry.name, [ancestry.description]))
    : includeEmptyReminders ? [createCharacterInfoEmpty('Ancestry not selected')] : [];
  const selectedFeatures = model.heritage.selectedAncestryFeatures.map(createCharacterInfoFeature);
  const communityReference = model.heritage.community
    ? [createCharacterInfoReference(
      model.heritage.community.name,
      [model.heritage.community.description],
      ...(model.heritage.communityFeature ? [model.heritage.communityFeature] : []),
    )]
    : includeEmptyReminders ? [createCharacterInfoEmpty('Community not selected')] : [];
  const transformation = model.heritage.transformation;
  const transformationReferences = transformation
    ? [createCharacterInfoReference(transformation.name, [transformation.text], ...transformation.features)] : [];
  return [...ancestryReferences, ...selectedFeatures, ...communityReference, ...transformationReferences];
}

function createCharacterInfoClassReference(
  model: CharacterInfoReadModel,
  includeEmptyReminders: boolean,
): HTMLElement[] {
  const classReference = model.character.className
    ? [createCharacterInfoReference(
      model.character.className,
      [model.classReference.classDescription, model.classReference.classOverviewText],
      ...model.classReference.classFeatures,
    )]
    : includeEmptyReminders ? [createCharacterInfoEmpty('Class not selected')] : [];
  const subclassReference = model.character.subclassName
    ? [createCharacterInfoReference(
      model.character.subclassName,
      [
        model.classReference.subclassDescription,
        model.classReference.subclassFoundationFeatureText,
      ],
    )]
    : includeEmptyReminders ? [createCharacterInfoEmpty('Subclass not selected')] : [];
  return [...classReference, ...subclassReference];
}

function createCharacterInfoPanel(
  model: CharacterInfoReadModel,
  includeEmptyReminders = true,
): HTMLElement {
  const panel = document.createElement('div');
  panel.className = 'runtime-sheet-panel runtime-character-info-panel';
  panel.setAttribute('role', 'tabpanel');

  const leftColumn = document.createElement('div');
  leftColumn.className = 'runtime-character-info-column runtime-character-info-left-column';
  leftColumn.append(
    createCharacterInfoSection(
      'Character',
      'runtime-character-info-character',
      ...createCharacterInfoPortrait(model, includeEmptyReminders),
      createCharacterInfoIdentity(model, includeEmptyReminders),
    ),
    createCharacterInfoSection(
      'Description',
      'runtime-character-info-description',
      ...(model.description
        ? [createTextBlock('p', 'runtime-character-info-description-text', model.description)]
        : includeEmptyReminders ? [createCharacterInfoEmpty('No description added')] : []),
    ),
  );

  const rightColumn = document.createElement('div');
  rightColumn.className = 'runtime-character-info-column runtime-character-info-right-column';
  rightColumn.append(
    createCharacterInfoSection(
      'Heritage',
      'runtime-character-info-heritage',
      ...createCharacterInfoHeritage(model, includeEmptyReminders),
    ),
    createCharacterInfoSection(
      'Class / Subclass',
      'runtime-character-info-class-reference',
      ...createCharacterInfoClassReference(model, includeEmptyReminders),
    ),
  );

  panel.append(leftColumn, rightColumn);
  return panel;
}

function createNoopCharacterSheetActions(): CharacterSheetActions {
  return {
    updateCounter: () => undefined,
    setFocus: () => undefined,
    setFavor: () => undefined,
    setPrayerDiceCount: () => undefined,
    setSlayerDiceCount: () => undefined,
    startRefocus: () => undefined,
    adjustGold: () => undefined,
    setGoldHandfuls: () => undefined,
  };
}

export function createCharacterSheetPrintTarget(managers: CharacterSheetPrintOwners): HTMLElement {
  const model = managers.characterSheetManager.getPrimaryReadModel();
  const runtimeCards = managers.domainCardsManager.getLoadoutCards();
  const characterInfo = createCharacterInfoReadModel(managers);
  const wrapper = document.createElement('section');
  wrapper.className = 'view-card runtime-sheet-card runtime-sheet-surface runtime-sheet-print-target';
  wrapper.setAttribute('aria-label', 'Printable character sheet');

  wrapper.append(...createCharacterSheetPrintPages(model, [], managers.effectsManager.getFeatureActionsReadModel(model.profileId).actions));
  if (runtimeCards.length > 0) {
    wrapper.append(createPrintCardsPage(runtimeCards));
  }
  wrapper.append(createPrintCharacterInfoPage(characterInfo));
  return wrapper;
}

export function createCharacterSheetActiveFormPrintTarget(
  managers: Pick<CharacterSheetPrintOwners, 'characterSheetManager'>,
): HTMLElement {
  return createAlternateFormActivePrintTarget(
    managers.characterSheetManager.getActiveAlternateFormReadModel(),
    {
      createPrintPages: createCharacterSheetPrintPages,
    },
  );
}

function createCharacterSheetPrintPages(
  model: CharacterSheetReadModel,
  preface: HTMLElement[] = [],
  featureActions: FeatureActionReadModel[] = [],
): HTMLElement[] {
  const playablePage = document.createElement('section');
  playablePage.className = 'runtime-sheet-print-playable-page';
  playablePage.append(
    ...preface,
    createRuntimeTopPanel(model),
    createCharacterSheetPanel(model, createNoopCharacterSheetActions()),
  );
  return [playablePage, createPrintFeatureReferencePage(model, featureActions)];
}

function createPrintCardsPage(cards: DomainCardCatalogEntry[]): HTMLElement {
  const referencePage = document.createElement('section');
  referencePage.className = 'runtime-cards-print-reference';
  referencePage.setAttribute('aria-label', 'Active cards reference');
  referencePage.append(
    createTextBlock('h2', 'runtime-cards-print-title', 'Cards'),
    createCardDetailGrid(cards),
  );
  return referencePage;
}

function createPrintCharacterInfoPage(model: CharacterInfoReadModel): HTMLElement {
  const referencePage = document.createElement('section');
  referencePage.className = 'runtime-character-info-print-reference';
  referencePage.setAttribute('aria-label', 'Character Info reference');

  const content = createCharacterInfoPanel(model, false);
  content.className += ' runtime-character-info-print-content';
  content.setAttribute('role', 'document');
  referencePage.append(
    createTextBlock('h2', 'runtime-character-info-print-title', 'Character Info'),
    content,
  );
  return referencePage;
}

function createPrintFeatureReferencePage(model: CharacterSheetReadModel, featureActions: FeatureActionReadModel[]): HTMLElement {
  const referencePage = document.createElement('section');
  referencePage.className = 'runtime-sheet-print-feature-reference';
  referencePage.setAttribute('aria-label', 'Feature reference');
  referencePage.append(
    createTextBlock('h2', 'runtime-sheet-print-reference-title', 'Feature Reference'),
    ...((model.features.classScalarValues ?? []).map((row) => createTextBlock('p', 'runtime-sheet-feature-body', `${row.label}: ${row.valueLabel}`))),
    createPrintFeatureReferenceSection(
      'Class Feature',
      [
        ...model.features.classFeatures,
        ...model.features.subclassFeatures,
      ],
      'Feature text unavailable',
      featureActions.filter(action => action.activeDie).map(action => ({ ...action, activeSelections: [] })),
    ),
    createPrintFeatureReferenceSection(
      'Heritage Features',
      model.features.heritageFeatures,
      'No heritage features selected',
    ),
  );
  return referencePage;
}

function createPrintFeatureReferenceSection(
  title: string,
  features: CharacterSheetFeatureSummaryReadModel[],
  emptyText: string,
  featureActions: FeatureActionReadModel[] = [],
): HTMLElement {
  const section = document.createElement('section');
  section.className = 'runtime-sheet-print-reference-section';
  section.append(
    createTextBlock('h3', 'runtime-sheet-print-reference-heading', title),
    createFeatureRows(features, emptyText, 'runtime-sheet-print-reference-list', featureActions),
  );
  return section;
}

function createRuntimeCardsPanel(
  cards: DomainCardCatalogEntry[],
  initialScrollTop: number,
  onScrollTopChange: (scrollTop: number) => void,
): HTMLElement {
  const panel = document.createElement('section');
  panel.className = 'runtime-sheet-panel runtime-cards-panel';
  panel.setAttribute('role', 'tabpanel');
  panel.setAttribute('aria-label', 'Active cards');
  if (Number.isFinite(initialScrollTop) && initialScrollTop > 0) {
    panel.scrollTop = initialScrollTop;
  }
  panel.addEventListener('scroll', () => onScrollTopChange(panel.scrollTop));

  if (cards.length === 0) {
    panel.append(createTextBlock('p', 'runtime-cards-empty', 'No active cards in Loadout.'));
    return panel;
  }

  panel.append(createCardDetailGrid(cards));
  return panel;
}

function createCardDetailGrid(cards: DomainCardCatalogEntry[]): HTMLElement {
  const cardGrid = document.createElement('div');
  cardGrid.className = 'runtime-cards-grid';
  for (const card of cards) {
    const surface = createCardDetailSurface(createCardDetail(buildCardDetailModel(card)));
    surface.classList.add('runtime-card-detail');
    cardGrid.append(surface);
  }
  return cardGrid;
}

function resolveRuntimeLowerTab(
  selectedTab: CharacterSheetLowerTab,
  showEquipmentTab: boolean,
): CharacterSheetLowerTab {
  return selectedTab === 'equipment' && !showEquipmentTab ? 'sheet' : selectedTab;
}

function createRuntimeActivePanel(
  activeTab: CharacterSheetLowerTab,
  sheetModel: CharacterSheetReadModel,
  runtimeCards: DomainCardCatalogEntry[],
  characterInfo: CharacterInfoReadModel,
  runtimeEquipment: EquipmentPlayReadModel,
  runtimeRest: RestReadModel,
  effectsRows: EffectAvailableRow[],
  runtimeEffectActiveRows: EffectActiveSummaryRow[],
  runtimeEffectDurations: ContributionDuration[],
  featureActions: FeatureActionReadModel[],
  restDraft: RestDraft,
  effectsState: EffectsUiState,
  cardsScrollTop: number,
  onCardsScrollTopChange: (scrollTop: number) => void,
  actions: CharacterSheetActions,
  equipmentActions: CharacterSheetEquipmentActions,
  effectsActions: EffectsActions,
  runtimeFeatureActions: FeatureActions,
  restActions: RestActions,
): HTMLElement {
  switch (activeTab) {
    case 'cards':
      return createRuntimeCardsPanel(runtimeCards, cardsScrollTop, onCardsScrollTopChange);
    case 'character-info':
      return createCharacterInfoPanel(characterInfo);
    case 'rest':
      return createRestPanel(runtimeRest, restDraft, restActions);
    case 'effects':
      return createEffectsPanel(
        effectsRows,
        runtimeEffectActiveRows,
        runtimeEffectDurations,
        effectsState,
        effectsActions,
      );
    case 'equipment':
      return createCharacterSheetEquipmentPanel(runtimeEquipment, equipmentActions);
    case 'sheet':
      return createCharacterSheetPanel(sheetModel, actions, featureActions, runtimeFeatureActions);
  }
}

function createRuntimeLowerPanel(
  model: CharacterSheetReadModel,
  runtimeCards: DomainCardCatalogEntry[],
  characterInfo: CharacterInfoReadModel,
  runtimeEquipment: EquipmentPlayReadModel,
  runtimeRest: RestReadModel,
  effectsRows: EffectAvailableRow[],
  runtimeEffectActiveRows: EffectActiveSummaryRow[],
  runtimeEffectDurations: ContributionDuration[],
  featureActions: FeatureActionReadModel[],
  restDraft: RestDraft,
  pendingDiceResult: DiceResultReadModel | null,
  selectedTab: CharacterSheetLowerTab,
  effectsState: EffectsUiState,
  cardsScrollTop: number,
  onCardsScrollTopChange: (scrollTop: number) => void,
  actions: CharacterSheetActions,
  equipmentActions: CharacterSheetEquipmentActions,
  effectsActions: EffectsActions,
  runtimeFeatureActions: FeatureActions,
  restActions: RestActions,
  selectTab: (tab: CharacterSheetLowerTab) => void,
): HTMLElement {
  const lowerPanel = document.createElement('section');
  lowerPanel.className = 'runtime-sheet-lower-panel';

  const showEquipmentTab = hasCharacterSheetEquipmentContent(runtimeEquipment);
  const effectiveActiveTab = resolveRuntimeLowerTab(selectedTab, showEquipmentTab);
  const tabs = [
    createSheetTab('Sheet', effectiveActiveTab === 'sheet', () => selectTab('sheet')),
    createSheetTab('Cards', effectiveActiveTab === 'cards', () => selectTab('cards')),
    createSheetTab(
      'Character Info',
      effectiveActiveTab === 'character-info',
      () => selectTab('character-info'),
    ),
  ];

  if (showEquipmentTab) {
    tabs.push(createSheetTab('Equipment', effectiveActiveTab === 'equipment', () => selectTab('equipment')));
  }
  tabs.push(createSheetTab('Effects', effectiveActiveTab === 'effects', () => selectTab('effects')));
  tabs.push(createSheetTab('Rest', effectiveActiveTab === 'rest', () => selectTab('rest')));
  const tabList = createSheetTabList(...tabs);

  const activePanel = createRuntimeActivePanel(
    effectiveActiveTab,
    model,
    runtimeCards,
    characterInfo,
    runtimeEquipment,
    runtimeRest,
    effectsRows,
    runtimeEffectActiveRows,
    runtimeEffectDurations,
    featureActions,
    restDraft,
    effectsState,
    cardsScrollTop,
    onCardsScrollTopChange,
    actions,
    equipmentActions,
    effectsActions,
    runtimeFeatureActions,
    restActions,
  );

  lowerPanel.append(
    tabList,
    activePanel,
  );
  if (pendingDiceResult) {
    lowerPanel.append(createDiceResultModal(pendingDiceResult, restActions));
  }
  return lowerPanel;
}

function readCharacterSheetDisplayModels(
  manager: AppManagers['characterSheetManager'],
): { primary: CharacterSheetReadModel; displayed: CharacterSheetReadModel } {
  const primary = manager.getReadModel();
  return {
    primary,
    displayed: manager.getActiveAlternateFormReadModel() ?? primary,
  };
}

function createAlternateFormDraftFromSaved(
  form: AlternateFormReadModel['forms'][number],
): AlternateFormDraft {
  const cloned = structuredClone(form);
  const { id, ...savedPreview } = cloned;
  const preview = {
    ...savedPreview,
    canTransform: false,
    transformUnavailableReason: 'Choose an activation method.',
  };
  const {
    categoryLabel: _categoryLabel,
    tier: _tier,
    detail: _detail,
    attack: _attack,
    available: _available,
    unavailableReason: _reason,
    portrait: _portrait,
    ...input
  } = savedPreview;
  return {
    formId: id,
    selectorValue: `saved:${id}`,
    form: input,
    preview,
    baseline: JSON.stringify(input),
  };
}

function createAlternateFormDraftFromInput(
  managers: AppManagers,
  workflow: AlternateFormReadModel,
  selectorValue: string,
  form: AlternateFormCustomFormInput,
): AlternateFormDraft {
  const preview = managers.classFeatureManager.getAlternateFormDraftReadModel(workflow.moduleId, form);
  if (!preview) throw new Error('The selected form configuration is invalid.');
  return { formId: null, selectorValue, form, preview, baseline: null };
}

function isAlternateFormDraftDirty(draft: AlternateFormDraft | null): boolean {
  return Boolean(draft && (draft.baseline === null || JSON.stringify(draft.form) !== draft.baseline));
}

function saveAlternateFormDraft(
  managers: AppManagers,
  workflow: AlternateFormReadModel,
  draft: AlternateFormDraft,
): AlternateFormDraft {
  const saved = draft.formId
    ? managers.classFeatureManager.updateAlternateForm(workflow.moduleId, draft.formId, draft.form)
    : managers.classFeatureManager.createAlternateForm(workflow.moduleId, draft.form, draft.portrait);
  if (!saved) throw new Error('The custom form could not be saved.');
  return createAlternateFormDraftFromSaved(saved);
}

function createSaveAndTransformInput(
  draft: AlternateFormDraft,
  { formId, ...activation }: AlternateFormActivationInput,
): AlternateFormSaveAndTransformInput {
  return {
    ...activation,
    ...(formId ? { formId } : {}),
    form: draft.form,
    ...(draft.portrait ? { portrait: draft.portrait } : {}),
  };
}

function createOpenAlternateFormDialog(
  workflow: AlternateFormReadModel,
  state: AlternateFormUiState,
  actions: AlternateFormActions,
  refresh: () => void,
): HTMLElement {
  if (state.configurationOpen) {
    return createAlternateFormConfigurationDialog(workflow, state, actions, refresh);
  }
  return createAlternateFormDialog(workflow, state, actions, refresh);
}

function refreshAlternateFormDraftAvailability(
  managers: AppManagers,
  workflow: AlternateFormReadModel,
  state: AlternateFormUiState,
): void {
  const draft = state.draft;
  if (!draft) return;
  const preview = managers.classFeatureManager.getAlternateFormDraftReadModel(
    workflow.moduleId,
    draft.form,
    {
      activationModeId: state.activationModeId,
      ...(state.selectedScalarKey ? { selectedScalarKey: state.selectedScalarKey } : {}),
    },
  );
  if (preview) draft.preview = preview;
}

function createCharacterSheetContent(
  _view: AppView,
  managers: AppManagers,
  sessionState?: AppSessionUiState['characterSheet'],
  onSelectedLowerTabChange?: (tab: CharacterSheetLowerTab) => void,
  syncHostContent?: (content: HTMLElement) => void,
): HTMLElement {
  const wrapper = document.createElement('section');
  wrapper.className = 'view-card runtime-sheet-card runtime-sheet-surface';
  let selectedTab: CharacterSheetLowerTab = sessionState?.selectedLowerTab ?? 'sheet';
  let cardsScrollTop = sessionState?.cardsScrollTop ?? 0;
  let restDraft: RestDraft | null = null;
  let pendingRestApplication: RestApplication | null = null;
  let featureActionDraft: FeatureActionDraft | null = null;
  let martialStanceDialogOpen = false;
  const effectsState = createInitialEffectsUiState();
  const alternateFormState: AlternateFormUiState = createInitialAlternateFormUiState();
  const rerenderPreservingInteraction = (): void => {
    const snapshot = captureInteractionContinuity(wrapper);
    render();
    restoreInteractionContinuity(wrapper, snapshot);
  };

  const readRestDraft = (model: RestReadModel): RestDraft => {
    restDraft ??= createInitialRestDraft(model);
    return restDraft;
  };

  const resetRestDraftForKind = (model: RestReadModel, restKind: RestKind): void => {
    restDraft = {
      ...createInitialRestDraft(model),
      restKind,
    };
    pendingRestApplication = null;
  };

  const updateWithCharacterSheetEquipmentScroll = (update: () => void, afterRender?: () => void): void => {
    const scrollPositions = readCharacterSheetEquipmentScrollPositions(wrapper);
    update();
    render();
    afterRender?.();
    restoreCharacterSheetEquipmentScrollPositions(wrapper, scrollPositions);
  };

  const updateWithEffectsScroll = (update: () => void, afterRender?: () => void): void => {
    const scrollPositions = readEffectsScrollPositions(wrapper);
    update();
    render();
    afterRender?.();
    restoreEffectsScrollPositions(wrapper, scrollPositions);
  };

  const updateCardsScrollTop = (scrollTop: number): void => {
    cardsScrollTop = scrollTop;
    if (sessionState) {
      sessionState.cardsScrollTop = scrollTop;
    }
  };

  function render(): void {
    const { primary: primaryModel, displayed: model } = readCharacterSheetDisplayModels(
      managers.characterSheetManager,
    );
    const runtimeCards = managers.domainCardsManager.getLoadoutCards();
    const characterInfo = createCharacterInfoReadModel(managers);
    const runtimeEquipment = managers.equipmentManager.getEquipmentPlayReadModel();
    const runtimeRest = managers.restManager.getReadModel();
    const effectsRows = managers.effectsManager.getAvailableEffectsReadModel().rows;
    const runtimeEffectActiveRows = managers.effectsManager.getActiveEffectsSummaryReadModel().rows;
    const featureActions = managers.effectsManager.getFeatureActionsReadModel().actions;
    const runtimeEffectDurations = [
      ...managers.enhancementManager.getEnhancementTemplateCapabilities().contributionDurations,
    ];
    const pendingDiceResult = managers.diceResolutionManager.getPendingDiceResultRequest();
    const currentRestDraft = readRestDraft(runtimeRest);
    const actions: CharacterSheetActions = {
      updateCounter: (counter, value) => {
        managers.characterSheetManager.updatePrimaryProfileCounter(counter, value);
        render();
      },
      openMartialStances: () => { martialStanceDialogOpen = true; render(); },
      setFocus: (value) => {
        managers.classFeatureManager.setFocus(value);
        render();
      },
      setFavor: (value) => {
        managers.classFeatureManager.setFavor(value);
        render();
      },
      setSlayerDiceCount: (value) => {
        const snapshot = captureInteractionContinuity(wrapper);
        managers.classFeatureManager.setSlayerDiceCount(value);
        render();
        syncHostContent?.(wrapper);
        restoreInteractionContinuity(wrapper, snapshot);
      },
      setPrayerDiceCount: (value) => {
        const snapshot = captureInteractionContinuity(wrapper);
        managers.classFeatureManager.setPrayerDiceCount(value);
        render();
        syncHostContent?.(wrapper);
        restoreInteractionContinuity(wrapper, snapshot);
      },
      startRefocus: () => {
        if (managers.diceResolutionManager.getPendingDiceResultRequest()) return;
        managers.classFeatureManager.startRefocus();
        render();
      },
      markArmorSlot: () => {
        managers.equipmentManager.markEquippedArmorSlot();
        render();
      },
      unmarkArmorSlot: () => {
        managers.equipmentManager.unmarkEquippedArmorSlot();
        render();
      },
      adjustGold: (value) => {
        managers.characterSheetManager.adjustPrimaryGold(value);
        render();
      },
      setGoldHandfuls: (value) => {
        managers.characterSheetManager.updatePrimaryGoldHandfuls(value);
        render();
      },
    };
    const applyAlternateFormSelection = (workflow: AlternateFormReadModel, selectorValue: string): void => {
      alternateFormState.pendingSelectorValue = null;
      alternateFormState.deleteConfirmationFormId = null;
      alternateFormState.selectedScalarKey = null;
      alternateFormState.fieldErrors = {};
      alternateFormState.error = null;
      alternateFormState.templateDraft = null;
      alternateFormState.configurationOpen = false;
      if (selectorValue.startsWith('saved:')) {
        const form = workflow.forms.find((entry) => entry.id === selectorValue.slice('saved:'.length));
        alternateFormState.draft = form ? createAlternateFormDraftFromSaved(form) : null;
        return;
      }
      if (selectorValue.startsWith('template:')) {
        const templateId = selectorValue.slice('template:'.length);
        const option = workflow.options.find((entry) => entry.id === templateId);
        if (!option?.composition) {
          const form = managers.classFeatureManager.cloneAlternateFormTemplate(workflow.moduleId, { templateId });
          if (!form) throw new Error('The selected form template is unavailable.');
          alternateFormState.draft = createAlternateFormDraftFromInput(
            managers, workflow, selectorValue, form,
          );
          return;
        }
        alternateFormState.templateDraft = {
          templateId, componentOptionIds: [], advantageIds: [], featureSelections: [],
        };
        alternateFormState.configurationOpen = true;
        return;
      }
      alternateFormState.draft = null;
    };
    const alternateFormActions: AlternateFormActions = {
      readConfiguration: (workflow, draft) => (
        managers.classFeatureManager.getAlternateFormConfigurationReadModel(workflow.moduleId, {
          templateId: draft.templateId,
          componentTemplateIds: [...draft.componentOptionIds],
          advantageIds: [...draft.advantageIds],
          featureSelections: structuredClone(draft.featureSelections),
        })
      ),
      close: () => {
        alternateFormState.dialogOpen = false;
        alternateFormState.configurationOpen = false;
        alternateFormState.draft = null;
        alternateFormState.templateDraft = null;
        alternateFormState.pendingSelectorValue = null;
        alternateFormState.error = null;
        render();
      },
      select: (workflow, selectorValue) => {
        if (isAlternateFormDraftDirty(alternateFormState.draft)
          && selectorValue !== alternateFormState.draft?.selectorValue) {
          alternateFormState.pendingSelectorValue = selectorValue;
        } else {
          applyAlternateFormSelection(workflow, selectorValue);
        }
        render();
      },
      resolveSelection: (workflow, resolution) => {
        const pending = alternateFormState.pendingSelectorValue;
        if (!pending) return;
        if (resolution === 'cancel') {
          alternateFormState.pendingSelectorValue = null;
          render();
          return;
        }
        try {
          if (resolution === 'save' && alternateFormState.draft) {
            alternateFormState.draft = saveAlternateFormDraft(managers, workflow, alternateFormState.draft);
          }
          applyAlternateFormSelection(workflow, pending);
        } catch (error) {
          alternateFormState.error = error instanceof Error ? error.message : 'Saved form could not be updated.';
        }
        render();
      },
      configure: (workflow) => {
        const draft = alternateFormState.draft;
        if (!draft) return;
        const composition = draft.form.composition;
        alternateFormState.templateDraft = {
          templateId: draft.form.templateId,
          componentOptionIds: [...(composition?.componentTemplateIds ?? [])],
          advantageIds: [...(composition?.advantageIds ?? [])],
          featureSelections: structuredClone(composition?.featureSelections ?? []),
        };
        alternateFormState.configurationOpen = true;
        alternateFormState.error = null;
        render();
      },
      applyConfiguration: (workflow) => {
        const template = alternateFormState.templateDraft;
        if (!template) return;
        try {
          const form = managers.classFeatureManager.cloneAlternateFormTemplate(workflow.moduleId, {
            templateId: template.templateId,
            componentTemplateIds: [...template.componentOptionIds],
            advantageIds: [...template.advantageIds],
            featureSelections: structuredClone(template.featureSelections),
          });
          if (!form) throw new Error('The selected form template is unavailable.');
          const previous = alternateFormState.draft;
          const configured = createAlternateFormDraftFromInput(
            managers, workflow, `template:${template.templateId}`, {
              ...form,
              customization: structuredClone(previous?.form.customization ?? {}),
            },
          );
          configured.portrait = previous?.portrait;
          alternateFormState.draft = previous?.formId
            ? { ...configured, formId: previous.formId, selectorValue: previous.selectorValue, baseline: previous.baseline }
            : configured;
          alternateFormState.templateDraft = null;
          alternateFormState.configurationOpen = false;
          alternateFormState.error = null;
        } catch (error) {
          alternateFormState.error = error instanceof Error ? error.message : 'Template could not be copied.';
        }
        render();
      },
      cancelConfiguration: () => {
        alternateFormState.configurationOpen = false;
        alternateFormState.templateDraft = null;
        alternateFormState.error = null;
        render();
      },
      draftChanged: (workflow) => {
        const draft = alternateFormState.draft;
        if (!draft) return;
        const preview = managers.classFeatureManager.getAlternateFormDraftReadModel(
          workflow.moduleId,
          draft.form,
          {
            activationModeId: alternateFormState.activationModeId,
            ...(alternateFormState.selectedScalarKey
              ? { selectedScalarKey: alternateFormState.selectedScalarKey }
              : {}),
          },
        );
        if (preview) draft.preview = preview;
        rerenderPreservingInteraction();
      },
      save: (workflow) => {
        const draft = alternateFormState.draft;
        if (!draft) return;
        try {
          alternateFormState.draft = saveAlternateFormDraft(managers, workflow, draft);
          alternateFormState.error = null;
        } catch (error) {
          alternateFormState.error = error instanceof Error ? error.message : 'Saved form could not be updated.';
        }
        render();
      },
      setPortrait: (workflow, formId, portrait) => {
        const continuity = captureInteractionContinuity(wrapper);
        try {
          if (!managers.classFeatureManager.setAlternateFormPortrait(workflow.moduleId, formId, portrait)) {
            throw new Error('Saved form portrait could not be updated.');
          }
          alternateFormState.error = null;
        } catch (error) {
          alternateFormState.error = error instanceof Error ? error.message : 'Saved form portrait could not be updated.';
        }
        render();
        syncCharacterSheetHost();
        restoreInteractionContinuity(wrapper, continuity);
      },
      transform: (workflow) => {
        const draft = alternateFormState.draft;
        if (!draft) return;
        const input: AlternateFormActivationInput = {
          moduleId: workflow.moduleId,
          formId: draft.formId ?? '',
          activationModeId: alternateFormState.activationModeId,
          ...(alternateFormState.selectedScalarKey
            ? { selectedScalarKey: alternateFormState.selectedScalarKey }
            : {}),
        };
        try {
          if (isAlternateFormDraftDirty(draft)) {
            managers.classFeatureManager.saveAndTransformAlternateForm(createSaveAndTransformInput(draft, input));
          } else if (workflow.active) {
            managers.classFeatureManager.changeAlternateForm(input);
          } else {
            managers.classFeatureManager.activateAlternateForm(input);
          }
          alternateFormState.dialogOpen = false;
          alternateFormState.draft = null;
          alternateFormState.error = null;
        } catch (error) {
          alternateFormState.error = error instanceof Error ? error.message : 'Form could not be activated.';
        }
        render();
      },
      requestDelete: (formId) => {
        alternateFormState.deleteConfirmationFormId = formId;
        render();
      },
      confirmDelete: (workflow, formId) => {
        try {
          managers.classFeatureManager.deleteAlternateForm(workflow.moduleId, formId);
          if (alternateFormState.draft?.formId === formId) alternateFormState.draft = null;
          alternateFormState.deleteConfirmationFormId = null;
          alternateFormState.error = null;
        } catch (error) {
          alternateFormState.error = error instanceof Error ? error.message : 'Saved form could not be deleted.';
        }
        render();
      },
    };
    const syncCharacterSheetHost = (): void => syncHostContent?.(wrapper);
    const runtimeFeatureActions: FeatureActions = {
      advanceDie: (action) => {
        const snapshot = captureInteractionContinuity(wrapper);
        managers.effectsManager.advanceFeatureActionDie(action);
        render();
        syncCharacterSheetHost();
        restoreInteractionContinuity(wrapper, snapshot);
      },
      open: (action) => {
        featureActionDraft = {
          identity: {
            sourceKind: action.sourceKind,
            sourceId: action.sourceId,
            actionId: action.actionId,
            profileId: action.profileId,
          },
          selectedOptionIds: [],
          targets: {},
          error: null,
        };
        render();
      },
      close: () => {
        featureActionDraft = null;
        render();
      },
      apply: (action, selections) => {
        try {
          managers.effectsManager.activateFeatureAction({
            sourceKind: action.sourceKind,
            sourceId: action.sourceId,
            actionId: action.actionId,
            profileId: action.profileId,
            selections,
          });
          featureActionDraft = null;
        } catch (error) {
          if (featureActionDraft) {
            featureActionDraft.error = error instanceof Error
              ? error.message
              : 'Feature action could not be activated.';
          }
        }
        render();
        syncCharacterSheetHost();
      },
      end: (action) => {
        managers.effectsManager.endFeatureAction({
          sourceKind: action.sourceKind,
          sourceId: action.sourceId,
          actionId: action.actionId,
          profileId: action.profileId,
        });
        render();
        syncCharacterSheetHost();
      },
    };
    const equipmentActions: CharacterSheetEquipmentActions = {
      toggleWeaponActive: (weapon) => {
        updateWithCharacterSheetEquipmentScroll(() => {
          if (weapon.active) {
            managers.equipmentManager.unequipWeaponInPlay(weapon.weaponId);
          } else {
            managers.equipmentManager.equipWeaponInPlay(weapon.weaponId);
          }
        }, syncCharacterSheetHost);
      },
      toggleArmorActive: (armor) => {
        updateWithCharacterSheetEquipmentScroll(() => {
          if (armor.active) {
            managers.equipmentManager.unequipArmorInPlay();
          } else {
            managers.equipmentManager.equipArmorInPlay(armor.armorId);
          }
        }, syncCharacterSheetHost);
      },
      removeWeapon: (weaponId) => {
        updateWithCharacterSheetEquipmentScroll(
          () => managers.equipmentManager.removeWeaponInPlay(weaponId),
          syncCharacterSheetHost,
        );
      },
      removeArmor: (armorId) => {
        updateWithCharacterSheetEquipmentScroll(
          () => managers.equipmentManager.removeArmorInPlay(armorId),
          syncCharacterSheetHost,
        );
      },
      incrementItemQuantity: (itemId) => {
        updateWithCharacterSheetEquipmentScroll(
          () => managers.equipmentManager.incrementItemQuantityInPlay(itemId),
          syncCharacterSheetHost,
        );
      },
      decrementItemQuantity: (itemId) => {
        updateWithCharacterSheetEquipmentScroll(
          () => managers.equipmentManager.decrementItemQuantityInPlay(itemId),
          syncCharacterSheetHost,
        );
      },
      useItem: (itemId) => {
        updateWithCharacterSheetEquipmentScroll(
          () => managers.equipmentManager.useItemInPlay(itemId),
          syncCharacterSheetHost,
        );
      },
      removeItem: (itemId) => {
        updateWithCharacterSheetEquipmentScroll(
          () => managers.equipmentManager.removeItemInPlay(itemId),
          syncCharacterSheetHost,
        );
      },
    };
    const applyEffectsChange = (update: () => void): void => {
      const scrollPositions = readEffectsScrollPositions(wrapper);
      try {
        update();
        effectsState.error = null;
      } catch (error) {
        effectsState.error = error instanceof Error ? error.message : 'Effect could not be updated.';
      }
      render();
      syncCharacterSheetHost();
      restoreEffectsScrollPositions(wrapper, scrollPositions);
    };
    const updateEffectDraft = (
      row: EffectAvailableRow,
      updateDraft: (draft: EffectRowDraft) => void,
    ): void => {
      if (row.active && isManualEffectEditable(row)) {
        applyEffectsChange(() => {
          const draft = readEffectDraft(row, effectsState);
          updateDraft(draft);
          applyEffectRow(managers, row, draft);
        });
        return;
      }

      updateWithEffectsScroll(() => {
        updateDraft(readEffectDraft(row, effectsState));
        effectsState.error = null;
      });
    };
    const effectsActions: EffectsActions = {
      updateOperation: (row, operation) => {
        updateEffectDraft(row, (draft) => {
          draft.operation = operation;
        });
      },
      updateAmount: (row, amount) => {
        updateEffectDraft(row, (draft) => {
          draft.amount = amount;
        });
      },
      updateDuration: (row, duration) => {
        updateEffectDraft(row, (draft) => {
          draft.duration = duration;
        });
      },
      updateActiveFilter: (filter) => {
        updateWithEffectsScroll(() => {
          effectsState.activeFilter = filter;
          effectsState.error = null;
        });
      },
      sort: (sortState) => {
        updateWithEffectsScroll(() => {
          effectsState.sortState = sortState;
        });
      },
      sortActiveSummary: (sortState) => {
        updateWithEffectsScroll(() => {
          effectsState.activeSummarySortState = sortState;
        });
      },
      toggleActive: (row, checked) => {
        applyEffectsChange(() => {
          if (checked) {
            applyEffectRow(managers, row, readEffectDraft(row, effectsState));
          } else {
            removeEffectRow(managers, row);
          }
        });
      },
    };
    const processPendingRestApplication = (): void => {
      if (!pendingRestApplication) {
        return;
      }

      while (pendingRestApplication.nextIndex < pendingRestApplication.moves.length) {
        const move = pendingRestApplication.moves[pendingRestApplication.nextIndex];
        pendingRestApplication.nextIndex += 1;
        const result = managers.restManager.applyRestMove(move);
        if (result.status === 'dice_result_requested') {
          render();
          return;
        }
      }

      managers.restManager.completeRest({
        restKind: pendingRestApplication.restKind,
        completedMoves: pendingRestApplication.moves,
      });
      pendingRestApplication = null;
      if (restDraft) {
        restDraft.confirming = false;
      }
      render();
    };
    const createRestApplication = (): RestApplication => ({
      restKind: currentRestDraft.restKind,
      moves: runtimeRest.downtimeMoveSlots.map((slot) => ({
        restKind: currentRestDraft.restKind,
        moveId: currentRestDraft.moveSelections[slot.id] as RestMoveId,
        ...(currentRestDraft.prepareSelections[slot.id]
          ? { prepareMode: currentRestDraft.prepareSelections[slot.id] }
          : {}),
      })),
      nextIndex: 0,
    });
    const restActions: RestActions = {
      selectRestKind: (restKind) => {
        resetRestDraftForKind(runtimeRest, restKind);
        render();
      },
      selectMove: (slotId, moveId) => {
        currentRestDraft.moveSelections[slotId] = moveId;
        delete currentRestDraft.prepareSelections[slotId];
        currentRestDraft.confirming = false;
        render();
      },
      selectPrepareMode: (slotId, prepareMode) => {
        currentRestDraft.prepareSelections[slotId] = prepareMode;
        currentRestDraft.confirming = false;
        render();
      },
      showConfirmation: () => {
        currentRestDraft.confirming = true;
        render();
      },
      cancelConfirmation: () => {
        currentRestDraft.confirming = false;
        render();
      },
      confirmRest: () => {
        pendingRestApplication = createRestApplication();
        currentRestDraft.confirming = false;
        processPendingRestApplication();
      },
      cancelDiceResult: (requestId) => {
        updateWithCharacterSheetEquipmentScroll(() => {
          managers.diceResolutionManager.cancelDiceResultRequest(requestId);
          pendingRestApplication = null;
        });
      },
      applyDiceResult: (request, result) => {
        if (request.target === 'focus.refocus') {
          updateWithCharacterSheetEquipmentScroll(
            () => managers.classFeatureManager.completeRefocus(request.id, result),
            () => syncHostContent?.(wrapper),
          );
          return;
        }
        if (request.sourceKind === 'rest') {
          managers.restManager.completeRestDiceResult(request.id, result);
          processPendingRestApplication();
          syncHostContent?.(wrapper);
          return;
        }
        if (request.sourceKind === 'equipment:item') {
          updateWithCharacterSheetEquipmentScroll(
            () => managers.equipmentManager.completeItemUseDiceResult(request.id, result),
            () => syncHostContent?.(wrapper),
          );
          return;
        }
        throw new Error('Dice-result request owner is not supported by the Character Sheet view.');
      },
    };
    const selectTab = (tab: CharacterSheetLowerTab) => {
      selectedTab = tab;
      if (onSelectedLowerTabChange) {
        onSelectedLowerTabChange(tab);
      } else {
        render();
      }
    };
    const openAlternateFormDialog = (workflow: AlternateFormReadModel, formId?: string): void => {
      alternateFormState.dialogOpen = true;
      alternateFormState.configurationOpen = false;
      alternateFormState.error = null;
      alternateFormState.activationModeId = workflow.activationModes[0]?.id ?? '';
      alternateFormState.selectedScalarKey = null;
      alternateFormState.pendingSelectorValue = null;
      alternateFormState.fieldErrors = {};
      if (formId) applyAlternateFormSelection(workflow, `saved:${formId}`);
      else {
        alternateFormState.draft = null;
        alternateFormState.templateDraft = null;
      }
      render();
    };
    wrapper.replaceChildren(
      createRuntimeTopPanel(model, runtimeEffectActiveRows),
      createRuntimeLowerPanel(
        model,
        runtimeCards,
        characterInfo,
        runtimeEquipment,
        runtimeRest,
        effectsRows,
        runtimeEffectActiveRows,
        runtimeEffectDurations,
        featureActions,
        currentRestDraft,
        pendingDiceResult,
        selectedTab,
        effectsState,
        cardsScrollTop,
        updateCardsScrollTop,
        actions,
        equipmentActions,
        effectsActions,
        runtimeFeatureActions,
        restActions,
        selectTab,
      ),
    );
    appendAlternateFormAction(wrapper, model, () => {
      const workflow = model.alternateForm?.workflow;
      if (workflow) openAlternateFormDialog(workflow, workflow.active?.formId);
    }, () => {
      const workflow = model.alternateForm?.workflow;
      if (workflow) managers.classFeatureManager.endAlternateForm(workflow.moduleId);
      render();
    });
    const workflow = model.alternateForm?.workflow ?? primaryModel.alternateForm?.workflow;
    if (alternateFormState.dialogOpen && workflow) {
      refreshAlternateFormDraftAvailability(managers, workflow, alternateFormState);
      wrapper.append(createOpenAlternateFormDialog(
        workflow,
        alternateFormState,
        alternateFormActions,
        rerenderPreservingInteraction,
      ));
    }
    if (martialStanceDialogOpen && model.martialStance) {
      const closeMartialStances = (): void => { martialStanceDialogOpen = false; render(); };
      wrapper.append(createMartialStanceDialog(model.martialStance, {
        close: closeMartialStances,
        apply: input => { managers.classFeatureManager.activateMartialStance(input); closeMartialStances(); },
        end: () => { managers.classFeatureManager.endMartialStance(); closeMartialStances(); },
      }));
    }
    const currentFeatureActionDraft = featureActionDraft;
    if (currentFeatureActionDraft) {
      const draftAction = featureActions.find((action) => (
        featureActionIdentityMatches(action, currentFeatureActionDraft.identity)
      ));
      if (draftAction) {
        wrapper.append(createFeatureActionDialog(
          draftAction,
          currentFeatureActionDraft,
          runtimeFeatureActions,
        ));
      } else {
        featureActionDraft = null;
      }
    }
  }

  render();
  return wrapper;
}

export function createCharacterSheetMessage(
  view: AppView,
  managers: AppManagers,
  sessionState?: AppSessionUiState['characterSheet'],
  onSelectedLowerTabChange?: (tab: CharacterSheetLowerTab) => void,
  syncHostContent?: (content: HTMLElement) => void,
): HTMLElement {
  return createCharacterSheetContent(view, managers, sessionState, onSelectedLowerTabChange, syncHostContent);
}
