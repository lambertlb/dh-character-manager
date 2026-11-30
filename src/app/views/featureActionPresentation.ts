import type {
  CharacterSheetFeatureSummaryReadModel,
  FeatureActionIdentity,
  FeatureActionOptionReadModel,
  FeatureActionReadModel,
  FeatureActionSelectionInput,
  StaticCharacterScalarKey,
  MartialStanceActivationInput,
  MartialStanceReadModel,
} from '../types';
import { createSharedInput } from './shared';

export interface FeatureActionDraft {
  identity: FeatureActionIdentity;
  selectedOptionIds: string[];
  targets: Partial<Record<string, StaticCharacterScalarKey>>;
  error: string | null;
}

export interface FeatureActions {
  open(action: FeatureActionReadModel): void;
  close(): void;
  apply(action: FeatureActionReadModel, selections: FeatureActionSelectionInput[]): void;
  end(action: FeatureActionReadModel): void;
  advanceDie?(action: FeatureActionReadModel): void;
}

interface FeaturePresentationOptions {
  activationDisabled?: boolean;
}

interface FeatureActionOptionControl {
  element: HTMLElement;
  checkbox: HTMLInputElement;
  target?: HTMLSelectElement;
}

const EXPIRATION_LABELS: Record<FeatureActionReadModel['effectExpiration'], string> = {
  manual: 'Until manually ended',
  scene: 'Until scene ends',
  next_rest: 'Until next rest',
  next_long_rest: 'Until next long rest',
};

const RECHARGE_LABELS: Record<NonNullable<FeatureActionReadModel['recharge']>, string> = {
  short_rest: 'Recharges on short rest',
  long_rest: 'Recharges on long rest',
  next_rest: 'Recharges on next rest',
};

function createText(tagName: 'h3' | 'li' | 'p' | 'span', className: string, text: string): HTMLElement {
  const element = document.createElement(tagName);
  element.className = className;
  element.textContent = text;
  return element;
}

function createFeatureBody(text: string, selectedOptionSourceTexts: ReadonlySet<string>): HTMLElement {
  if (!text.includes('•')) return createText('span', 'runtime-sheet-feature-body', text);
  const [introduction, ...bulletSegments] = text.split('•').map((segment) => segment.trim());
  const body = document.createElement('div');
  body.className = 'runtime-sheet-feature-body';
  if (introduction) body.append(createText('p', 'runtime-sheet-feature-introduction', introduction));
  const list = document.createElement('ul');
  list.className = 'runtime-sheet-feature-bullets';
  list.append(...bulletSegments.filter(Boolean).map((segment) => {
    const bullet = createText('li', 'runtime-sheet-feature-bullet', segment);
    if (selectedOptionSourceTexts.has(segment)) {
      bullet.classList.add('runtime-sheet-feature-option-selected');
      bullet.dataset.featureActionOptionSelected = 'true';
    }
    return bullet;
  }));
  body.append(list);
  return body;
}

function createSelectedOptionSummaries(
  featureText: string,
  selectedOptionSourceTexts: ReadonlySet<string>,
): HTMLElement[] {
  const featureBulletTexts = new Set(featureText.split('•').slice(1).map((segment) => segment.trim()).filter(Boolean));
  return [...selectedOptionSourceTexts]
    .filter((sourceText) => !featureBulletTexts.has(sourceText))
    .map((sourceText) => {
      const option = createText('p', 'runtime-sheet-feature-option-selected', sourceText);
      option.dataset.featureActionOptionSelected = 'true';
      return option;
    });
}

function actionMatchesFeature(action: FeatureActionReadModel, feature: CharacterSheetFeatureSummaryReadModel): boolean {
  return action.featureId === feature.id
    && action.sourceKind === feature.sourceKind
    && (!feature.sourceId || action.sourceId === feature.sourceId);
}

function createActionButton(text: string, actionName: string, disabled: boolean, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'runtime-feature-action-button';
  button.textContent = text;
  button.disabled = disabled;
  button.dataset.action = actionName;
  button.addEventListener('click', () => { if (!button.disabled) onClick(); });
  return button;
}

function createDieAdvanceControls(action: FeatureActionReadModel, advanceDie?: (action: FeatureActionReadModel) => void): HTMLElement[] {
  if (!action.activeDie || !advanceDie) return [];
  const advance = createActionButton('Advance Die', 'advance-feature-action-die', false, () => advanceDie(action));
  advance.dataset.interactionFocusAnchor = ['feature-action', action.profileId, action.sourceKind, action.sourceId, action.actionId, 'advance'].join(':');
  return [advance];
}

function createActionControls(
  action: FeatureActionReadModel,
  actions: FeatureActions,
  activationDisabled: boolean,
): HTMLElement {
  const active = action.activeSelections.length > 0;
  const used = action.remainingUses === 0;
  const controls = document.createElement('div');
  controls.className = 'runtime-feature-action-controls';
  const trigger = createActionButton(
    active ? 'Active' : used ? 'Used' : 'Activate',
    'open-feature-action',
    active || used || activationDisabled,
    () => actions.open(action),
  );
  trigger.dataset.featureActionId = action.actionId;
  trigger.dataset.interactionFocusAnchor = [
    'feature-action', action.profileId, action.sourceKind, action.sourceId, action.actionId, 'open',
  ].join(':');
  trigger.setAttribute('aria-label', active ? `${action.activationLabel} active` : action.activationLabel);
  const status = document.createElement('span');
  status.className = 'runtime-feature-action-status';
  status.append(
    createText('span', 'runtime-feature-action-usage', action.usageLimit === null
      ? 'Unlimited uses' : `Used ${action.spentUses} of ${action.usageLimit}`),
    createText('span', 'runtime-feature-action-expiration', EXPIRATION_LABELS[action.effectExpiration]),
  );
  if (action.recharge) status.append(createText('span', 'runtime-feature-action-recharge', RECHARGE_LABELS[action.recharge]));
  controls.append(trigger, status);
  if (active) {
    const end = createActionButton('End Effect', 'end-feature-action', false, () => actions.end(action));
    end.dataset.interactionFocusAnchor = [
      'feature-action', action.profileId, action.sourceKind, action.sourceId, action.actionId, 'end',
    ].join(':');
    controls.append(end);
    controls.append(...createDieAdvanceControls(action, actions.advanceDie));
  }
  return controls;
}

export function createFeatureSummaryRow(
  feature: CharacterSheetFeatureSummaryReadModel,
  featureActions: FeatureActionReadModel[] = [],
  actions?: FeatureActions,
  options: FeaturePresentationOptions = {},
): HTMLElement {
  const matchingActions = featureActions.filter((action) => actionMatchesFeature(action, feature));
  const selectedTexts = new Set(matchingActions.flatMap((action) => {
    const selectedOptionIds = new Set(action.activeSelections.map((selection) => selection.optionId));
    return action.options
      .filter((option) => selectedOptionIds.has(option.id))
      .map((option) => option.sourceText);
  }));
  const item = createFeatureTextRow(feature.name, feature.text, feature.sourceLabel, selectedTexts);
  item.dataset.featureId = feature.id;
  if (feature.activeEquipmentGrant) {
    const indication = createText('span', 'runtime-feature-action-button runtime-feature-action-indication', 'Active');
    indication.setAttribute('aria-label', `${feature.name} active`);
    item.append(indication);
  }
  item.append(...matchingActions.flatMap(action => action.activeDie
    ? [createText('span', 'runtime-feature-action-status', `Die: ${action.activeDie.face} (d${action.activeDie.maximum})`)] : []));
  if (actions) item.append(...matchingActions.map((action) => (
    createActionControls(action, actions, Boolean(options.activationDisabled))
  )));
  return item;
}

export function createFeatureTextRow(
  name: string,
  text: string,
  sourceLabel?: string,
  selectedOptionSourceTexts: ReadonlySet<string> = new Set(),
): HTMLElement {
  const item = document.createElement('div');
  const heading = document.createElement('span');
  item.className = 'runtime-sheet-inline-value runtime-sheet-feature-row';
  heading.className = 'runtime-sheet-feature-heading';
  heading.append(createText('span', 'runtime-sheet-label', name));
  if (sourceLabel) heading.append(createText('span', 'runtime-sheet-feature-source', sourceLabel));
  if (name || sourceLabel) item.append(heading);
  item.append(
    createFeatureBody(text, selectedOptionSourceTexts),
    ...createSelectedOptionSummaries(text, selectedOptionSourceTexts),
  );
  return item;
}

function readSelections(action: FeatureActionReadModel, draft: FeatureActionDraft): FeatureActionSelectionInput[] {
  return action.options.filter((option) => draft.selectedOptionIds.includes(option.id)).map((option) => ({
    optionId: option.id,
    ...(draft.targets[option.id] ? { target: draft.targets[option.id] } : {}),
  }));
}

function isDraftValid(action: FeatureActionReadModel, draft: FeatureActionDraft): boolean {
  const selections = readSelections(action, draft);
  return selections.length === action.selectionCount && selections.every((selection) => {
    const option = action.options.find((entry) => entry.id === selection.optionId);
    if (!option) return false;
    if (!option.targetInput) return selection.target === undefined;
    return option.eligibleTargets.some((entry) => entry.target === selection.target);
  });
}

function createFeatureChoiceSelect(
  label: string,
  choices: readonly { value: string; label: string }[],
  value: string,
  prompt?: string,
): HTMLSelectElement {
  const select = document.createElement('select');
  select.className = 'runtime-feature-action-target';
  select.setAttribute('aria-label', label);
  if (prompt) choices = [{ value: '', label: prompt }, ...choices];
  for (const choice of choices) {
    const option = document.createElement('option');
    option.value = choice.value;
    option.textContent = choice.label;
    select.append(option);
  }
  select.value = value;
  return select;
}

function createTargetSelect(option: FeatureActionOptionReadModel, draft: FeatureActionDraft): HTMLSelectElement {
  const select = createFeatureChoiceSelect(
    option.targetInput?.label ?? 'Feature action target',
    option.eligibleTargets.map(target => ({ value: target.target, label: target.label })),
    draft.targets[option.id] ?? '',
    `Select ${option.targetInput?.label ?? 'target'}`,
  );
  select.dataset.featureActionTargetFor = option.id;
  return select;
}

function createOptionControl(
  option: FeatureActionOptionReadModel,
  draft: FeatureActionDraft,
  onChange: () => void,
): FeatureActionOptionControl {
  const row = document.createElement('label');
  row.className = 'runtime-feature-action-option';
  const checkbox = createSharedInput();
  checkbox.type = 'checkbox';
  checkbox.dataset.featureActionOptionId = option.id;
  checkbox.setAttribute('aria-label', option.label);
  const target = option.targetInput ? createTargetSelect(option, draft) : undefined;
  const source = createText('span', 'runtime-feature-action-option-source', option.sourceText);
  checkbox.addEventListener('change', () => {
    if (checkbox.checked && !draft.selectedOptionIds.includes(option.id)) draft.selectedOptionIds.push(option.id);
    else if (!checkbox.checked) {
      draft.selectedOptionIds = draft.selectedOptionIds.filter((id) => id !== option.id);
      delete draft.targets[option.id];
      if (target) target.value = '';
    }
    onChange();
  });
  target?.addEventListener('change', () => {
    const eligible = option.eligibleTargets.find((entry) => entry.target === target.value);
    if (eligible) draft.targets[option.id] = eligible.target;
    else delete draft.targets[option.id];
    onChange();
  });
  row.append(checkbox, source);
  if (target) row.append(target);
  return { element: row, checkbox, ...(target ? { target } : {}) };
}

function createFeatureActionDialogShell(label: string, close: () => void): { overlay: HTMLElement; dialog: HTMLElement } {
  const overlay = document.createElement('div');
  overlay.className = 'app-info-panel-overlay runtime-feature-action-overlay';
  const backdrop = document.createElement('div');
  backdrop.className = 'app-info-panel-backdrop';
  backdrop.addEventListener('click', close);
  const dialog = document.createElement('section');
  dialog.className = 'app-info-panel runtime-feature-action-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', label);
  overlay.append(backdrop, dialog);
  return { overlay, dialog };
}

export function createFeatureActionDialog(
  action: FeatureActionReadModel,
  draft: FeatureActionDraft,
  actions: FeatureActions,
): HTMLElement {
  const { overlay, dialog } = createFeatureActionDialogShell(action.activationLabel, actions.close);
  const controls = new Map<string, FeatureActionOptionControl>();
  const list = document.createElement('div');
  list.className = 'runtime-feature-action-option-list';
  let sync = (): void => undefined;
  for (const option of action.options) {
    const control = createOptionControl(option, draft, () => sync());
    controls.set(option.id, control);
    list.append(control.element);
  }
  const apply = createActionButton('Apply', 'apply-feature-action', true, () => {
    if (isDraftValid(action, draft)) actions.apply(action, readSelections(action, draft));
  });
  sync = (): void => {
    for (const [optionId, control] of controls) {
      const selected = draft.selectedOptionIds.includes(optionId);
      control.checkbox.checked = selected;
      if (control.target) control.target.disabled = !selected;
    }
    apply.disabled = !isDraftValid(action, draft);
  };
  const footer = document.createElement('div');
  footer.className = 'runtime-feature-action-dialog-actions';
  footer.append(apply, createActionButton('Cancel', 'cancel-feature-action', false, actions.close));
  dialog.append(
    createText('h3', 'app-info-panel-title', action.activationLabel),
    createText('p', 'app-info-panel-body runtime-feature-action-source-text', action.sourceText),
    createText('p', 'app-info-panel-body runtime-feature-action-selection-count', `Choose exactly ${action.selectionCount}.`),
    createText('p', 'runtime-feature-action-metadata', [
      EXPIRATION_LABELS[action.effectExpiration],
      ...(action.recharge ? [RECHARGE_LABELS[action.recharge]] : []),
    ].join(' ')),
    list,
  );
  if (draft.error) dialog.append(createText('p', 'runtime-feature-action-error', draft.error));
  dialog.append(footer);
  sync();
  return overlay;
}

export interface MartialStanceDialogActions {
  close(): void;
  apply(input: MartialStanceActivationInput): void;
  end(): void;
}

export function createMartialStanceControl(stance: MartialStanceReadModel, open: () => void): HTMLElement {
  const controls = document.createElement('div');
  controls.className = 'runtime-feature-action-controls';
  const focusRequired = !stance.active && stance.focus < 1;
  const button = createActionButton('Martial Stances', 'open-martial-stances', focusRequired, open);
  button.dataset.interactionFocusAnchor = 'sheet:martial-stances';
  if (stance.active) {
    controls.append(createText('span', 'runtime-feature-action-status runtime-martial-stance-status',
      `${stance.active.name} active. ${stance.active.text}`), button);
  } else {
    const copy = focusRequired ? 'Gain Focus to enter a stance.' : 'No stance active.';
    controls.append(button, createText('span', 'runtime-feature-action-status', copy));
  }
  return controls;
}

export function createMartialStanceDialog(model: MartialStanceReadModel, actions: MartialStanceDialogActions): HTMLElement {
  const { overlay, dialog } = createFeatureActionDialogShell('Martial Stances', actions.close);
  const choices = model.known.filter(stance => stance.id !== model.active?.id);
  const stance = createFeatureChoiceSelect('Known stance', choices.map(row => ({ value: row.id, label: row.name })), '', 'Choose a stance');
  const trait = createFeatureChoiceSelect('Damage trait', model.traitChoices.map(row => ({ value: row.id, label: row.label })), model.defaultTraitId);
  const costs = [{ value: 'focus', label: 'Spend 1 Focus' }];
  if (model.canSwitchWithStress) costs.push({ value: 'stress', label: 'Mark 1 Stress (Flow State)' });
  const cost = createFeatureChoiceSelect('Stance cost', costs, 'focus');
  const rules = createText('p', 'app-info-panel-body runtime-feature-action-source-text', '');
  const error = createText('p', 'runtime-feature-action-error', '');
  const attempt = (operation: () => void): void => {
    try { operation(); }
    catch (failure) { error.textContent = failure instanceof Error ? failure.message : 'Stance could not be changed.'; }
  };
  const applySelected = (): void => {
    const selected = choices.find(row => row.id === stance.value);
    if (!selected) return;
    const traitId = selected.runtime?.kind === 'trait_damage' ? model.traitChoices.find(row => row.id === trait.value)?.id : undefined;
    attempt(() => actions.apply({ stanceId: selected.id, cost: cost.value === 'stress' ? 'stress' : 'focus', ...(traitId ? { traitId } : {}) }));
  };
  const apply = createActionButton(model.active ? 'Switch' : 'Activate', 'apply-martial-stance', true, applySelected);
  const sync = (): void => {
    const selected = choices.find(row => row.id === stance.value);
    rules.textContent = selected?.text ?? '';
    trait.hidden = selected?.runtime?.kind !== 'trait_damage';
    apply.disabled = !selected || (cost.value === 'focus' && model.focus < 1);
  };
  stance.addEventListener('change', sync);
  cost.addEventListener('change', sync);
  const footer = document.createElement('div');
  footer.className = 'runtime-feature-action-dialog-actions';
  footer.append(apply);
  if (model.active) footer.append(createActionButton('End', 'end-martial-stance', false, () => attempt(actions.end)));
  footer.append(createActionButton('Cancel', 'cancel-martial-stance', false, actions.close));
  dialog.append(createText('h3', 'app-info-panel-title', 'Martial Stances'),
    createText('p', 'app-info-panel-body', `Focus ${model.focus} / ${model.focusMaximum} · ${model.active?.name ?? 'No stance active'}`),
    stance, rules, trait, cost, error, footer);
  sync();
  return overlay;
}
