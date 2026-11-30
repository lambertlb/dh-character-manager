import type {
  AlternateFormCustomFormDraftReadModel,
  AlternateFormCustomFormInput,
  AlternateFormConfigurationChoiceReadModel,
  AlternateFormConfigurationReadModel,
  AlternateFormOptionReadModel,
  AlternateFormReadModel,
  CharacterAlternateFormFeatureSelection,
  CharacterSheetFeatureSummaryReadModel,
  CharacterSheetReadModel,
  ICharacterPortraitMetadata,
  StaticCharacterScalarKey,
} from '../types';
import {
  createOptionCatalogOptionDetailPreview,
  type OptionCatalogOptionDetail,
} from '../optionCatalogDetails';
import { createSharedInput } from './shared';
import { PORTRAIT_UPLOAD_ACCEPT, preparePortraitForStorage, readPortraitFailureMessage } from '../notesPortrait';

export interface AlternateFormDraft {
  formId: string | null;
  selectorValue: string;
  form: AlternateFormCustomFormInput;
  preview: AlternateFormCustomFormDraftReadModel;
  baseline: string | null;
  portrait?: ICharacterPortraitMetadata;
}

export interface AlternateFormTemplateDraft {
  templateId: string;
  componentOptionIds: string[];
  advantageIds: string[];
  featureSelections: CharacterAlternateFormFeatureSelection[];
}

export interface AlternateFormUiState {
  dialogOpen: boolean;
  configurationOpen: boolean;
  draft: AlternateFormDraft | null;
  templateDraft: AlternateFormTemplateDraft | null;
  inspectedCompositionChoiceKey: string | null;
  pendingSelectorValue: string | null;
  activationModeId: string;
  selectedScalarKey: StaticCharacterScalarKey | null;
  deleteConfirmationFormId: string | null;
  error: string | null;
  fieldErrors: Record<string, string>;
}

export interface AlternateFormActions {
  readConfiguration(
    workflow: AlternateFormReadModel,
    draft: AlternateFormTemplateDraft,
  ): AlternateFormConfigurationReadModel | null;
  close(): void;
  select(workflow: AlternateFormReadModel, selectorValue: string): void;
  resolveSelection(workflow: AlternateFormReadModel, resolution: 'save' | 'discard' | 'cancel'): void;
  configure(workflow: AlternateFormReadModel): void;
  applyConfiguration(workflow: AlternateFormReadModel): void;
  cancelConfiguration(): void;
  draftChanged(workflow: AlternateFormReadModel): void;
  save(workflow: AlternateFormReadModel): void;
  setPortrait(workflow: AlternateFormReadModel, formId: string, portrait: ICharacterPortraitMetadata | null): void;
  transform(workflow: AlternateFormReadModel): void;
  requestDelete(formId: string): void;
  confirmDelete(workflow: AlternateFormReadModel, formId: string): void;
}

export interface AlternateFormModeActions {
  openDialog(): void;
  end(): void;
}

export interface AlternateFormSheetRenderers {
  createSection(title: string, ...children: HTMLElement[]): HTMLElement;
  createInlineValue(label: string, value: string | number): HTMLElement;
  createFeatureRows(features: CharacterSheetFeatureSummaryReadModel[], emptyText?: string): HTMLElement;
}

export interface AlternateFormProfileRenderers {
  createPrintPages(model: CharacterSheetReadModel, preface: HTMLElement[]): HTMLElement[];
}

export function createInitialAlternateFormUiState(): AlternateFormUiState {
  return {
    dialogOpen: false,
    configurationOpen: false,
    draft: null,
    templateDraft: null,
    inspectedCompositionChoiceKey: null,
    pendingSelectorValue: null,
    activationModeId: '',
    selectedScalarKey: null,
    deleteConfirmationFormId: null,
    error: null,
    fieldErrors: {},
  };
}

function createTextBlock(
  tagName: 'h2' | 'h3' | 'h4' | 'p' | 'span' | 'summary',
  className: string,
  text: string,
): HTMLElement {
  const element = document.createElement(tagName);
  element.className = className;
  element.textContent = text;
  return element;
}

function createTextField(
  fieldId: keyof AlternateFormCustomFormInput['customization'],
  label: string,
  value: string,
  multiline: boolean,
  onInput: (value: string) => void,
): HTMLElement {
  const field = document.createElement('label');
  field.className = 'runtime-alternate-form-field';
  field.append(createTextBlock('span', 'runtime-alternate-form-field-label', label));
  const input = document.createElement(multiline ? 'textarea' : 'input') as HTMLInputElement | HTMLTextAreaElement;
  input.className = 'runtime-alternate-form-input';
  input.dataset.alternateFormField = fieldId;
  input.dataset.interactionFocusAnchor = `alternate-form-field:${fieldId}`;
  input.value = value;
  input.setAttribute('aria-label', label);
  input.addEventListener('input', () => onInput(input.value));
  field.append(input);
  return field;
}

function createSelectOption(label: string, value: string, disabled = false): HTMLOptionElement {
  const option = document.createElement('option');
  option.textContent = label;
  option.value = value;
  option.disabled = disabled;
  return option;
}

export function createDialogOverlay(dialog: HTMLElement, discard: () => void): HTMLElement {
  const overlay = document.createElement('div');
  overlay.className = 'runtime-alternate-form-overlay';
  overlay.tabIndex = -1;
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) discard();
  });
  overlay.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      discard();
    }
  });
  overlay.append(dialog);
  return overlay;
}

function isDraftDirty(draft: AlternateFormDraft | null): boolean {
  return Boolean(draft && (draft.baseline === null || JSON.stringify(draft.form) !== draft.baseline));
}

function updateChoice(values: string[], value: string, selected: boolean): string[] {
  return selected
    ? Array.from(new Set([...values, value]))
    : values.filter((entry) => entry !== value);
}

function featureSelectionKey(selection: CharacterAlternateFormFeatureSelection): string {
  return `${selection.componentTemplateId}\u0000${selection.featureId}`;
}

type CompositionChoiceKind = 'component' | 'advantage' | 'feature';

type CompositionChoiceEntry = AlternateFormConfigurationChoiceReadModel;

interface CompositionChoiceElements {
  item: HTMLElement;
  input: HTMLInputElement;
  inlineDetails: HTMLElement;
}

function createCompositionChoice(
  label: string,
  kind: CompositionChoiceKind,
  value: string,
  selected: boolean,
  disabled: boolean,
  onChange: (selected: boolean) => void,
  onInspect: () => void,
): CompositionChoiceElements {
  const item = document.createElement('div');
  item.className = selected
    ? 'runtime-alternate-form-choice-item is-selected'
    : 'runtime-alternate-form-choice-item';
  const row = document.createElement('label');
  row.className = 'runtime-alternate-form-choice';
  const input = createSharedInput();
  input.type = 'checkbox';
  input.checked = selected;
  input.disabled = disabled;
  input.dataset.alternateFormChoice = `${kind}:${value}`;
  input.dataset.interactionFocusAnchor = `alternate-form-choice:${kind}:${value}`;
  input.addEventListener('change', () => {
    onInspect();
    onChange(input.checked);
  });
  input.addEventListener('focus', onInspect);
  row.append(input, createTextBlock('span', '', label));
  const inlineDetails = document.createElement('div');
  inlineDetails.className = 'runtime-alternate-form-choice-details-inline';
  item.append(row, inlineDetails);
  return { item, input, inlineDetails };
}

function createFormSelector(
  workflow: AlternateFormReadModel,
  state: AlternateFormUiState,
  actions: AlternateFormActions,
): HTMLElement {
  const field = document.createElement('label');
  field.className = 'runtime-alternate-form-field';
  field.append(createTextBlock('span', 'runtime-alternate-form-field-label', 'Form'));
  const select = document.createElement('select');
  select.setAttribute('aria-label', 'Form selection');
  select.append(createSelectOption('Choose a form', ''));
  const savedGroup = document.createElement('optgroup');
  savedGroup.label = 'Saved Forms';
  workflow.forms.forEach((form) => {
    const name = form.customization.name ?? form.categoryLabel;
    const reason = form.available ? '' : ` (${form.unavailableReason ?? 'Unavailable'})`;
    savedGroup.append(createSelectOption(
      `Saved Forms — ${name} — ${form.categoryLabel}${reason}`,
      `saved:${form.id}`,
      !form.available,
    ));
  });
  const templateGroup = document.createElement('optgroup');
  templateGroup.label = 'Pack Templates';
  workflow.options.forEach((option) => {
    const reason = option.available
      ? option.activationSupported ? '' : ' (Unsupported mechanics)'
      : ` (${option.unavailableReason ?? `Requires Tier ${option.tier ?? '?'}.`})`;
    templateGroup.append(createSelectOption(
      `Pack Templates — ${option.name}${reason}`,
      `template:${option.id}`,
      !option.available || !option.activationSupported,
    ));
  });
  select.append(savedGroup, templateGroup);
  select.value = state.draft?.selectorValue ?? '';
  select.addEventListener('change', () => actions.select(workflow, select.value));
  field.append(select);
  return field;
}

function setOptionalCustomization(
  draft: AlternateFormDraft,
  key: keyof AlternateFormCustomFormInput['customization'],
  value: string,
): void {
  if (value.trim()) draft.form.customization[key] = value;
  else delete draft.form.customization[key];
}

function createCustomFormEditor(
  workflow: AlternateFormReadModel,
  state: AlternateFormUiState,
  actions: AlternateFormActions,
  refresh: () => void,
  setPortraitPending: (pending: boolean) => void,
): HTMLElement | null {
  const draft = state.draft;
  if (!draft) return null;
  const editor = document.createElement('section');
  editor.className = 'runtime-alternate-form-editor';
  const update = (key: keyof AlternateFormCustomFormInput['customization'], value: string): void => {
    setOptionalCustomization(draft, key, value);
    actions.draftChanged(workflow);
  };
  editor.append(
    createTextBlock('h3', 'runtime-alternate-form-editor-title', draft.formId ? 'Saved Form' : 'Custom Form Draft'),
    createTextField('name', 'Form name', draft.form.customization.name ?? '', false, (value) => update('name', value)),
    createTextField('appearance', 'Appearance', draft.form.customization.appearance ?? '', true,
      (value) => update('appearance', value)),
    createTextField('attackDescription', 'Attack description', draft.form.customization.attackDescription ?? '', true,
      (value) => update('attackDescription', value)),
    createTextField('notes', 'Notes', draft.form.customization.notes ?? '', true, (value) => update('notes', value)),
  );
  const saved = workflow.forms.find((form) => form.id === draft.formId);
  const portrait = saved?.portrait ?? draft.portrait;
  const label = draft.form.customization.name ?? draft.preview.categoryLabel;
  editor.append(createFormPortraitEditor(portrait, label, setPortraitPending, (next) => {
    if (state.draft !== draft) return;
    if (draft.formId) {
      actions.setPortrait(workflow, draft.formId, next);
    } else {
      if (next) draft.portrait = next;
      else delete draft.portrait;
      refresh();
    }
  }));
  return editor;
}

function createFormPortraitImage(portrait: ICharacterPortraitMetadata, label: string): HTMLElement {
  const image = document.createElement('img');
  image.className = 'runtime-character-info-portrait';
  image.setAttribute('src', portrait.dataUrl);
  image.setAttribute('alt', `Portrait of ${label}`);
  return image;
}

function createFormPortraitEditor(
  portrait: ICharacterPortraitMetadata | undefined,
  label: string,
  setPending: (pending: boolean) => void,
  onSave: (portrait: ICharacterPortraitMetadata | null) => void,
): HTMLElement {
  const field = document.createElement('section');
  field.className = 'runtime-alternate-form-field';
  const input = createSharedInput();
  input.type = 'file';
  input.accept = PORTRAIT_UPLOAD_ACCEPT;
  input.hidden = true;
  const upload = document.createElement('button');
  upload.type = 'button';
  upload.className = 'secondary-button';
  upload.dataset.interactionFocusAnchor = 'alternate-form-portrait-upload';
  upload.textContent = portrait ? 'Replace Portrait' : 'Add Portrait';
  upload.addEventListener('click', () => input.click());
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'secondary-button';
  remove.textContent = 'Remove Portrait';
  remove.disabled = !portrait;
  remove.addEventListener('click', () => {
    if (!remove.disabled) onSave(null);
  });
  const status = createTextBlock('p', 'runtime-alternate-form-field-error', '');
  status.setAttribute('role', 'status');
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file || upload.disabled) return;
    input.disabled = upload.disabled = remove.disabled = true;
    setPending(true);
    status.textContent = 'Processing portrait…';
    try {
      const prepared = await preparePortraitForStorage(file);
      status.textContent = '';
      if (field.isConnected) onSave(prepared);
    } catch (error) {
      status.textContent = readPortraitFailureMessage(error);
    } finally {
      input.disabled = upload.disabled = false;
      remove.disabled = !portrait;
      setPending(false);
    }
  });
  const controls = document.createElement('div');
  controls.className = 'runtime-alternate-form-dialog-actions';
  controls.append(upload, remove, input);
  field.append(createTextBlock('h4', 'runtime-alternate-form-field-label', 'Form portrait'));
  if (portrait) field.append(createFormPortraitImage(portrait, label));
  field.append(controls, status);
  return field;
}

function createMechanicsCard(draft: AlternateFormDraft): HTMLElement {
  const card = document.createElement('section');
  card.className = 'runtime-alternate-form-mechanics-card';
  card.setAttribute('aria-readonly', 'true');
  card.append(createTextBlock(
    'h3', '',
    `SRD Form Card — ${draft.preview.categoryLabel}${draft.preview.tier ? ` · Tier ${draft.preview.tier}` : ''}`,
  ));
  if (draft.preview.detail) {
    const headline = draft.preview.detail.facts
      .slice(0, 4)
      .map((fact) => `${fact.label}: ${fact.value}`)
      .join(' · ');
    if (headline) card.append(createTextBlock('p', 'runtime-alternate-form-mechanics-headline', headline));
    const details = document.createElement('details');
    details.append(
      createTextBlock('summary', '', 'More SRD details'),
      createOptionCatalogOptionDetailPreview(draft.preview.detail, { compact: true }),
    );
    card.append(details);
  } else {
    card.append(createTextBlock('p', 'runtime-alternate-form-field-error',
      draft.preview.unavailableReason ?? 'Pack mechanics are unavailable.'));
  }
  return card;
}

function createDirtySelectionConfirmation(
  workflow: AlternateFormReadModel,
  actions: AlternateFormActions,
): HTMLElement {
  const section = document.createElement('section');
  section.className = 'runtime-alternate-form-selection-confirmation';
  section.append(createTextBlock('p', '', 'Save changes before switching forms?'));
  (['save', 'discard', 'cancel'] as const).forEach((resolution) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = resolution === 'save' ? 'Save Changes' : resolution === 'discard' ? 'Discard Changes' : 'Cancel';
    if (resolution === 'save') button.dataset.action = 'save-alternate-form-before-switch';
    button.addEventListener('click', () => {
      if (!button.disabled) actions.resolveSelection(workflow, resolution);
    });
    section.append(button);
  });
  return section;
}

function createActivationEditor(
  workflow: AlternateFormReadModel,
  state: AlternateFormUiState,
  refresh: () => void,
): { editor: HTMLElement; button: HTMLButtonElement } {
  const editor = document.createElement('section');
  editor.className = 'runtime-alternate-form-activation-editor';
  const modeField = document.createElement('label');
  modeField.append(createTextBlock('span', 'runtime-alternate-form-field-label', 'Activation method'));
  const modeSelect = document.createElement('select');
  modeSelect.setAttribute('aria-label', 'Activation method');
  modeSelect.dataset.interactionFocusAnchor = 'alternate-form-activation-mode';
  workflow.activationModes.forEach((mode) => modeSelect.append(createSelectOption(mode.label, mode.id)));
  modeSelect.value = state.activationModeId;
  modeSelect.addEventListener('change', () => {
    state.activationModeId = modeSelect.value;
    state.selectedScalarKey = null;
    refresh();
  });
  modeField.append(modeSelect);
  editor.append(createTextBlock('h3', '', 'Activation'), modeField);
  const mode = workflow.activationModes.find((entry) => entry.id === state.activationModeId);
  if (mode?.input) {
    const inputField = document.createElement('label');
    inputField.append(createTextBlock('span', 'runtime-alternate-form-field-label', mode.input.label));
    const select = document.createElement('select');
    select.setAttribute('aria-label', mode.input.label);
    select.dataset.interactionFocusAnchor = `alternate-form-activation-input:${mode.input.id}`;
    select.append(createSelectOption(`Select ${mode.input.label.toLowerCase()}`, ''));
    mode.input.options.forEach((option) => select.append(createSelectOption(option.label, option.value)));
    select.value = state.selectedScalarKey ?? '';
    select.addEventListener('change', () => {
      state.selectedScalarKey = select.value as StaticCharacterScalarKey || null;
      refresh();
    });
    inputField.append(select);
    editor.append(inputField);
  }
  editor.append(createTextBlock('p', 'runtime-alternate-form-module-rule',
    mode ? `Module rule: ${mode.label}` : 'Choose an activation method.'));
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.action = 'confirm-alternate-form-activation';
  return { editor, button };
}

interface CompositionChoiceGroup {
  kind: CompositionChoiceKind;
  label: string;
  limit: number;
  remaining: number;
  entries: CompositionChoiceEntry[];
  change(entry: CompositionChoiceEntry, selected: boolean): void;
}

interface RenderedCompositionChoice extends CompositionChoiceElements {
  entry: CompositionChoiceEntry;
  selected: boolean;
}

function createCompositionChoiceDetails(
  choice: RenderedCompositionChoice,
): HTMLElement {
  const details = document.createElement('section');
  details.className = 'runtime-alternate-form-choice-details';
  details.append(
    createTextBlock(
      'h4',
      'runtime-alternate-form-choice-details-status',
      `${choice.selected ? 'Selected and inspecting' : 'Inspecting'} — ${choice.entry.label}`,
    ),
    createOptionCatalogOptionDetailPreview(choice.entry.detail, { compact: true }),
  );
  return details;
}

function createCompositionInspector(
  panel: HTMLElement,
  state: AlternateFormUiState,
): {
  choices: RenderedCompositionChoice[];
  inspect(choice: RenderedCompositionChoice): void;
} {
  const choices: RenderedCompositionChoice[] = [];
  let current: RenderedCompositionChoice | null = null;
  const inspect = (choice: RenderedCompositionChoice): void => {
    current?.item.classList.remove('is-inspected');
    current?.inlineDetails.replaceChildren();
    current = choice;
    state.inspectedCompositionChoiceKey = choice.input.dataset.alternateFormChoice ?? null;
    choice.item.classList.add('is-inspected');
    panel.replaceChildren(createCompositionChoiceDetails(choice));
    choice.inlineDetails.replaceChildren(createCompositionChoiceDetails(choice));
  };
  return { choices, inspect };
}

function appendCompositionChoiceGroup(
  container: HTMLElement,
  group: CompositionChoiceGroup,
  inspector: ReturnType<typeof createCompositionInspector>,
): void {
  const section = document.createElement('section');
  section.className = 'runtime-alternate-form-choice-group';
  section.append(createTextBlock(
    'h3', '', `${group.label} · ${group.remaining} remaining`,
  ));
  group.entries.forEach((entry) => {
    const selected = entry.selected;
    let rendered: RenderedCompositionChoice;
    const elements = createCompositionChoice(
      entry.label,
      group.kind,
      entry.value,
      selected,
      entry.disabled,
      (checked) => group.change(entry, checked),
      () => inspector.inspect(rendered),
    );
    rendered = { ...elements, entry, selected };
    inspector.choices.push(rendered);
    section.append(elements.item);
  });
  container.append(section);
}

function createCompositionChoiceGroups(
  model: AlternateFormConfigurationReadModel,
  draft: AlternateFormTemplateDraft,
  refresh: () => void,
): CompositionChoiceGroup[] {
  return model.groups.map((group) => ({
    kind: group.kind,
    label: group.label,
    limit: group.limit,
    remaining: group.remaining,
    entries: group.choices,
    change: (entry, selected) => {
      if (group.kind === 'component') {
        draft.componentOptionIds = updateChoice(draft.componentOptionIds, entry.value, selected);
      } else if (group.kind === 'advantage') {
        draft.advantageIds = updateChoice(draft.advantageIds, entry.value, selected);
      } else if (entry.featureSelection) {
        const next = updateChoice(draft.featureSelections.map(featureSelectionKey), entry.value, selected);
        draft.featureSelections = group.choices.filter((choice) => (
          choice.featureSelection && next.includes(choice.value)
        )).map((choice) => structuredClone(choice.featureSelection!));
      }
      refresh();
    },
  }));
}

function appendUnavailableConfiguration(dialog: HTMLElement, reason?: string): void {
  dialog.append(createTextBlock(
    'p',
    'runtime-alternate-form-field-error',
    reason ?? 'This form configuration is unavailable.',
  ));
}

function synchronizeTemplateDraftWithOwnerConfiguration(
  draft: AlternateFormTemplateDraft,
  configuration: AlternateFormConfigurationReadModel,
): void {
  for (const group of configuration.groups) {
    const selected = group.choices.filter((choice) => choice.selected);
    if (group.kind === 'component') {
      draft.componentOptionIds = selected.map((choice) => choice.value);
    } else if (group.kind === 'advantage') {
      draft.advantageIds = selected.map((choice) => choice.value);
    } else {
      draft.featureSelections = selected.flatMap((choice) => (
        choice.featureSelection ? [structuredClone(choice.featureSelection)] : []
      ));
    }
  }
}

function appendAvailableConfiguration(
  dialog: HTMLElement,
  option: AlternateFormOptionReadModel,
  draft: AlternateFormTemplateDraft,
  configuration: AlternateFormConfigurationReadModel,
  state: AlternateFormUiState,
  refresh: () => void,
): void {
  if (option.detail) {
    dialog.append(createOptionCatalogOptionDetailPreview(option.detail, { compact: true }));
  }
  dialog.append(createTextBlock(
    'p',
    'runtime-alternate-form-requirement',
    configuration.requirement,
  ));
  const layout = document.createElement('div');
  layout.className = 'runtime-alternate-form-configuration-layout';
  const controls = document.createElement('div');
  controls.className = 'runtime-alternate-form-configuration-choices';
  const panel = document.createElement('aside');
  panel.className = 'runtime-alternate-form-choice-details-panel';
  panel.setAttribute('aria-live', 'polite');
  const inspector = createCompositionInspector(panel, state);
  synchronizeTemplateDraftWithOwnerConfiguration(draft, configuration);
  createCompositionChoiceGroups(configuration, draft, refresh).forEach((group) => (
    appendCompositionChoiceGroup(controls, group, inspector)
  ));
  const initial = inspector.choices.find((choice) => (
    choice.input.dataset.alternateFormChoice === state.inspectedCompositionChoiceKey
  )) ?? inspector.choices.find((choice) => choice.selected) ?? inspector.choices[0];
  if (initial) inspector.inspect(initial);
  layout.append(controls, panel);
  dialog.append(layout);
}

function createConfigurationFooter(
  workflow: AlternateFormReadModel,
  draft: AlternateFormTemplateDraft | null,
  configuration: AlternateFormConfigurationReadModel | null,
  actions: AlternateFormActions,
): HTMLElement {
  const footer = document.createElement('footer');
  footer.className = 'runtime-alternate-form-sticky-actions';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'Cancel';
  cancel.addEventListener('click', actions.cancelConfiguration);
  const apply = document.createElement('button');
  apply.type = 'button';
  apply.textContent = 'Apply Configuration';
  apply.disabled = !draft || !configuration?.canApply;
  apply.addEventListener('click', () => actions.applyConfiguration(workflow));
  footer.append(cancel, apply);
  return footer;
}

export function createAlternateFormConfigurationDialog(
  workflow: AlternateFormReadModel,
  state: AlternateFormUiState,
  actions: AlternateFormActions,
  refresh: () => void,
): HTMLElement {
  const draft = state.templateDraft;
  const option = workflow.options.find((entry) => entry.id === draft?.templateId);
  const configuration = draft ? actions.readConfiguration(workflow, draft) : null;
  const dialog = document.createElement('section');
  dialog.className = 'runtime-alternate-form-dialog runtime-alternate-form-configuration-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', 'Configure Form');
  dialog.dataset.interactionScrollAnchor = 'alternate-form-configuration-dialog';
  dialog.append(createTextBlock('h2', '', 'Configure Form'));
  if (configuration && draft && option?.composition) {
    appendAvailableConfiguration(dialog, option, draft, configuration, state, refresh);
  } else {
    if (option?.detail) dialog.append(createOptionCatalogOptionDetailPreview(option.detail, { compact: true }));
    appendUnavailableConfiguration(dialog, option?.unavailableReason);
  }
  if (state.error) dialog.append(createTextBlock('p', 'runtime-alternate-form-error', state.error));
  dialog.append(createConfigurationFooter(workflow, draft, configuration, actions));
  return createDialogOverlay(dialog, actions.cancelConfiguration);
}

export function createAlternateFormDialog(
  workflow: AlternateFormReadModel,
  state: AlternateFormUiState,
  actions: AlternateFormActions,
  refresh: () => void,
): HTMLElement {
  const dialog = document.createElement('section');
  dialog.className = 'runtime-alternate-form-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', workflow.actionLabel);
  dialog.dataset.interactionScrollAnchor = 'alternate-form-main-dialog';
  dialog.append(createTextBlock('h2', '', workflow.actionLabel), createFormSelector(workflow, state, actions));
  const editor = createCustomFormEditor(workflow, state, actions, refresh, createPortraitSaveLock(dialog));
  if (editor && state.draft) dialog.append(editor, createMechanicsCard(state.draft));
  if (state.pendingSelectorValue) dialog.append(createDirtySelectionConfirmation(workflow, actions));

  let transformButton: HTMLButtonElement | null = null;
  if (state.draft) {
    const activation = createActivationEditor(workflow, state, refresh);
    transformButton = activation.button;
    activation.button.addEventListener('click', () => {
      if (!activation.button.disabled) actions.transform(workflow);
    });
    dialog.append(activation.editor);
  }
  if (state.error) dialog.append(createTextBlock('p', 'runtime-alternate-form-error', state.error));

  dialog.append(createAlternateFormFooter(workflow, state, actions, transformButton));
  return createDialogOverlay(dialog, actions.close);
}

function createPortraitSaveLock(dialog: HTMLElement): (pending: boolean) => void {
  let locked: HTMLButtonElement[] = [];
  return (pending) => {
    if (!pending) {
      for (const button of locked) button.disabled = false;
      locked = [];
      return;
    }

    locked = ['save-alternate-form', 'save-alternate-form-before-switch', 'confirm-alternate-form-activation']
      .map((action) => dialog.querySelector<HTMLButtonElement>(`[data-action="${action}"]`))
      .filter((button): button is HTMLButtonElement => Boolean(button && !button.disabled));
    for (const button of locked) button.disabled = true;
  };
}

function createAlternateFormFooter(
  workflow: AlternateFormReadModel,
  state: AlternateFormUiState,
  actions: AlternateFormActions,
  transformButton: HTMLButtonElement | null,
): HTMLElement {
  const footer = document.createElement('footer');
  footer.className = 'runtime-alternate-form-sticky-actions';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close';
  close.addEventListener('click', actions.close);
  footer.append(close);
  appendConfigureFormAction(footer, workflow, state, actions);
  appendDeleteFormAction(footer, workflow, state, actions);
  appendSaveAndTransformActions(footer, workflow, state, actions, transformButton);
  return footer;
}

function appendConfigureFormAction(
  footer: HTMLElement,
  workflow: AlternateFormReadModel,
  state: AlternateFormUiState,
  actions: AlternateFormActions,
): void {
  const templateId = state.draft?.form.templateId;
  if (!workflow.options.find((option) => option.id === templateId)?.composition) return;
  const configure = document.createElement('button');
  configure.type = 'button';
  configure.className = 'secondary-button secondary-button-action';
  configure.textContent = 'Change Configuration';
  configure.setAttribute('aria-label', 'Change Configuration');
  configure.addEventListener('click', () => actions.configure(workflow));
  footer.append(configure);
}

function appendDeleteFormAction(
  footer: HTMLElement,
  workflow: AlternateFormReadModel,
  state: AlternateFormUiState,
  actions: AlternateFormActions,
): void {
  const formId = state.draft?.formId;
  if (!formId) return;
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.textContent = state.deleteConfirmationFormId === formId ? 'Confirm Delete' : 'Delete';
  remove.addEventListener('click', () => {
    if (state.deleteConfirmationFormId === formId) actions.confirmDelete(workflow, formId);
    else actions.requestDelete(formId);
  });
  footer.append(remove);
}

function appendSaveAndTransformActions(
  footer: HTMLElement,
  workflow: AlternateFormReadModel,
  state: AlternateFormUiState,
  actions: AlternateFormActions,
  transformButton: HTMLButtonElement | null,
): void {
  const draft = state.draft;
  if (!draft) return;
  const valid = draft.preview.available && Object.keys(state.fieldErrors).length === 0;
  const save = document.createElement('button');
  save.type = 'button';
  save.dataset.action = 'save-alternate-form';
  save.textContent = 'Save';
  save.disabled = isAlternateFormSaveDisabled(workflow, draft, valid);
  save.addEventListener('click', () => {
    if (!save.disabled) actions.save(workflow);
  });
  footer.append(save);
  if (!transformButton) return;
  const mode = workflow.activationModes.find((entry) => entry.id === state.activationModeId);
  transformButton.disabled = !valid || !mode || !draft.preview.canTransform;
  transformButton.textContent = isDraftDirty(draft)
    ? 'Save & Transform'
    : workflow.active ? 'Change Form' : 'Transform';
  if (!draft.preview.canTransform && draft.preview.transformUnavailableReason) {
    const reason = createTextBlock(
      'p',
      'runtime-alternate-form-field-error runtime-alternate-form-transform-unavailable',
      draft.preview.transformUnavailableReason,
    );
    reason.setAttribute('role', 'status');
    footer.append(reason);
  }
  footer.append(transformButton);
}

function isAlternateFormSaveDisabled(
  workflow: AlternateFormReadModel,
  draft: AlternateFormDraft,
  valid: boolean,
): boolean {
  if (!valid) return true;
  return workflow.active?.formId === draft.formId;
}

export function createAlternateFormFeatureAction(
  workflow: AlternateFormReadModel,
  actions: AlternateFormModeActions,
): HTMLElement | null {
  const controls = document.createElement('div');
  controls.className = 'runtime-feature-action-controls';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'runtime-feature-action-button';
  button.dataset.action = workflow.active ? 'change-alternate-form' : 'open-alternate-form';
  button.dataset.alternateFormAction = workflow.moduleId;
  button.textContent = workflow.active ? 'Change' : workflow.actionLabel;
  button.setAttribute('aria-label', workflow.active ? `Change ${workflow.actionLabel}` : workflow.actionLabel);
  button.addEventListener('click', actions.openDialog);
  controls.append(button);
  if (workflow.active) {
    const end = document.createElement('button');
    end.type = 'button';
    end.className = 'runtime-feature-action-button';
    end.dataset.action = 'end-alternate-form';
    end.textContent = 'End';
    end.setAttribute('aria-label', `End ${workflow.actionLabel}`);
    end.addEventListener('click', actions.end);
    controls.append(end);
  }
  return controls;
}

function createDetailsSection(model: CharacterSheetReadModel, renderers: AlternateFormSheetRenderers): HTMLElement {
  const presentation = model.alternateForm;
  const active = presentation?.workflow.active;
  const detail = active?.detail;
  const section = renderers.createSection(
    'Form Details',
    ...(active?.portrait ? [createFormPortraitImage(active.portrait, active.label)] : []),
    ...(detail
      ? [createOptionCatalogOptionDetailPreview(detail, { compact: true, presentation: 'sheet' })]
      : [
          renderers.createInlineValue('Examples', presentation?.examples.join(', ') || 'Not listed'),
          renderers.createInlineValue('Advantages', presentation?.advantages.join(', ') || 'None'),
        ]),
  );
  section.classList.add('runtime-alternate-form-details-section');
  return section;
}

function createArmorMechanicsSection(model: CharacterSheetReadModel, renderers: AlternateFormSheetRenderers): HTMLElement {
  return renderers.createSection(
    'Armor Mechanics',
    renderers.createInlineValue('Armor Score', String(model.defenses.armorScore.value)),
    renderers.createInlineValue(
      'Damage Thresholds',
      `${model.defenses.majorDamageThreshold.value} / ${model.defenses.severeDamageThreshold.value}`,
    ),
  );
}

function createNotesSection(model: CharacterSheetReadModel, renderers: AlternateFormSheetRenderers): HTMLElement {
  const presentation = model.alternateForm;
  const notes = presentation?.notes ?? [];
  const playerNotes = notes.filter((entry) => entry.kind === 'player');
  const reminders = notes.filter((entry) => entry.kind === 'reminder');
  const children: HTMLElement[] = [];
  if (playerNotes.length > 0) children.push(renderers.createFeatureRows(playerNotes));
  if (reminders.length > 0) {
    const details = document.createElement('details');
    details.className = 'runtime-alternate-form-reminders';
    details.append(
      createTextBlock('summary', '', `Rules reminders (${reminders.length})`),
      renderers.createFeatureRows(reminders),
    );
    children.push(details);
  }
  return renderers.createSection(
    `${presentation?.workflow.actionLabel ?? 'Form'} Notes`,
    ...(children.length > 0
      ? children
      : [createTextBlock('p', 'runtime-sheet-empty', 'No form notes available')]),
  );
}

export function createAlternateFormSheetSections(
  model: CharacterSheetReadModel,
  renderers: AlternateFormSheetRenderers,
): HTMLElement[] {
  return [
    createDetailsSection(model, renderers),
    createArmorMechanicsSection(model, renderers),
    createNotesSection(model, renderers),
  ];
}

function createBlankActiveFormExportModel(model: CharacterSheetReadModel): CharacterSheetReadModel {
  return {
    ...model,
    resources: {
      ...model.resources,
      hitPoints: { ...model.resources.hitPoints, marked: 0, readOnly: true },
      stress: { ...model.resources.stress, marked: 0, readOnly: true },
      hope: { ...model.resources.hope, current: 0, readOnly: true },
      armorSlots: { ...model.resources.armorSlots, marked: 0, readOnly: true },
    },
  };
}

export function createAlternateFormActivePrintTarget(
  model: CharacterSheetReadModel | null,
  renderers: AlternateFormProfileRenderers,
): HTMLElement {
  const wrapper = document.createElement('section');
  wrapper.className = 'view-card runtime-sheet-card runtime-sheet-surface runtime-sheet-print-target runtime-alternate-form-print-target';
  wrapper.setAttribute('aria-label', 'Printable active form');
  if (!model?.alternateForm?.workflow.active) {
    wrapper.append(createTextBlock('p', 'runtime-sheet-empty', 'No alternate form is active.'));
    return wrapper;
  }
  const printable = createBlankActiveFormExportModel(model);
  wrapper.append(...renderers.createPrintPages(printable, []));
  return wrapper;
}
