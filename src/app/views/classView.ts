import type {
  AppManagers,
  AppView,
  CharacterSheetClassScalarReadModel,
  BuildCompletionRequirementId,
  CharacterFeatureBuildChoice,
  CharacterFeatureBuildChoiceSourceKind,
  ClassPackReadModel as ClassViewCatalog,
  ClassPackReadModelBuildChoice as ClassViewBuildChoice,
  ClassPackReadModelBuildChoiceOption as ClassViewBuildChoiceOption,
  ClassPackReadModelClass as ClassViewClass,
  ClassPackReadModelFeature as ClassViewFeature,
  ClassPackReadModelStartingInventoryChoice as ClassViewStartingInventoryChoice,
  ClassPackReadModelStartingInventorySummary as ClassViewStartingInventorySummary,
  ClassPackReadModelSubclass as ClassViewSubclass,
  ClassFeatureProfileSetupFieldState,
  ClassFeatureProfileSetupState,
  ClassFeatureScalarStepRequestState,
  ScalarStepRequestPreviewChoice,
} from '../types';
import { readClassPackReadModel } from '../packReadModels';
import { getFoundationStanceIds } from '../martialStanceLearning';
import { createOptionCatalogOptionDetailPreview } from '../optionCatalogDetails';
import { createDialogOverlay } from './alternateFormView';

import {
  createInfoRow,
  createNumberStepper,
  createSharedInput,
  humanizeLabel,
  markBuildCompletionTarget,
} from './shared';

interface ClassViewFeatureChoiceSource {
  sourceKind: Extract<CharacterFeatureBuildChoiceSourceKind, 'class' | 'subclass'>;
  sourceId: string;
  feature: ClassViewFeature;
  buildChoice: ClassViewBuildChoice;
}

interface ClassFeatureDisplayCopy {
  title: string | null;
  body: string;
}

type ClassViewSingleSelectBuildChoice = Extract<ClassViewBuildChoice, { kind: 'single_select' }>;
type ClassViewNumberBuildChoice = Exclude<ClassViewBuildChoice, ClassViewSingleSelectBuildChoice>;

export const readClassViewCatalog = readClassPackReadModel;

function findClassViewOption(catalog: ClassViewCatalog, classId?: string): ClassViewClass | null {
  if (!classId) {
    return null;
  }

  return catalog.classes.find((entry) => entry.id === classId) ?? null;
}

function findSubclassViewOption(
  classOption: ClassViewClass | null,
  subclassId?: string,
): ClassViewSubclass | null {
  if (!classOption || !subclassId) {
    return null;
  }

  return classOption.subclasses.find((entry) => entry.id === subclassId) ?? null;
}

function normalizeDisplayText(value: string): string {
  return value
    .replace(/\s+/g, ' ')
    .replace(/\s*[:.-]\s*/g, ' ')
    .trim()
    .toLowerCase();
}

function getFeatureDisplayCopy(name: string, text: string): ClassFeatureDisplayCopy {
  const normalizedTitle = normalizeDisplayText(name);
  const normalizedBody = normalizeDisplayText(text);

  if (normalizedTitle.length === 0) {
    return {
      title: null,
      body: text,
    };
  }

  if (normalizedBody === normalizedTitle) {
    return {
      title: null,
      body: name,
    };
  }

  const titlePrefixPattern = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[:.-]?\\s*`, 'i');
  const remainder = text.replace(titlePrefixPattern, '').trim();

  if (remainder.length === 0 || normalizeDisplayText(remainder) === normalizedTitle) {
    return {
      title: null,
      body: name,
    };
  }

  return {
    title: name,
    body: remainder,
  };
}

export function getClassFeatureDisplayCopy(feature: ClassViewFeature): ClassFeatureDisplayCopy {
  return getFeatureDisplayCopy(feature.name, feature.text);
}

function createClassFeatureList(features: ClassViewFeature[], emptyMessage: string): HTMLElement {
  const list = document.createElement('div');
  list.className = 'class-feature-list';

  if (features.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'class-inline-note';
    empty.textContent = emptyMessage;
    list.append(empty);
    return list;
  }

  for (const feature of features) {
    const item = document.createElement('article');
    item.className = 'class-feature-item';

    const displayCopy = getClassFeatureDisplayCopy(feature);
    const body = document.createElement('p');
    body.className = 'class-feature-text';
    body.textContent = displayCopy.body;

    if (displayCopy.title) {
      const title = document.createElement('h5');
      title.className = 'class-feature-title';
      title.textContent = displayCopy.title;
      item.append(title);
    }

    item.append(body);
    list.append(item);
  }

  return list;
}

function getFeatureChoiceId(choice: ClassViewFeatureChoiceSource): string {
  return `${choice.sourceKind}:${choice.sourceId}:${choice.feature.id}:${choice.buildChoice.id}`;
}

function getSavedFeatureChoiceValue(
  savedChoices: CharacterFeatureBuildChoice[],
  choice: ClassViewFeatureChoiceSource,
): unknown {
  return savedChoices.find((entry) => entry.id === getFeatureChoiceId(choice))?.value;
}

function getClassFeatureChoiceSources(
  selectedClass: ClassViewClass | null,
  selectedSubclass: ClassViewSubclass | null,
): ClassViewFeatureChoiceSource[] {
  const classChoices = selectedClass
    ? selectedClass.features.flatMap((feature): ClassViewFeatureChoiceSource[] => {
      return feature.buildChoices.map((buildChoice) => ({
        sourceKind: 'class',
        sourceId: selectedClass.id,
        feature,
        buildChoice,
      }));
    })
    : [];
  const subclassChoices = selectedSubclass
    ? selectedSubclass.features
      .filter((feature) => feature.kind === 'foundation')
      .flatMap((feature): ClassViewFeatureChoiceSource[] => {
        return feature.buildChoices.map((buildChoice) => ({
          sourceKind: 'subclass',
          sourceId: selectedSubclass.id,
          feature,
          buildChoice,
        }));
      })
    : [];

  return [...classChoices, ...subclassChoices];
}

function setChoiceDataAttributes(input: HTMLElement, choice: ClassViewFeatureChoiceSource): void {
  input.setAttribute('data-source-kind', choice.sourceKind);
  input.setAttribute('data-source-id', choice.sourceId);
  input.setAttribute('data-feature-id', choice.feature.id);
  input.setAttribute('data-build-choice-id', choice.buildChoice.id);
}

function createFeatureChoiceLabel(choice: ClassViewFeatureChoiceSource): HTMLElement {
  const label = document.createElement('span');
  label.className = 'class-feature-choice-label';
  label.textContent = `${choice.feature.name}: ${choice.buildChoice.label}`;
  return label;
}

function createFeatureChoiceHelp(choice: ClassViewFeatureChoiceSource): HTMLElement {
  const help = document.createElement('span');
  help.className = 'class-feature-choice-help';
  help.textContent = choice.buildChoice.sourceText;
  return help;
}

function createFeatureChoiceValidation(): HTMLElement {
  const validation = document.createElement('span');
  validation.className = 'class-feature-choice-validation';
  return validation;
}

function setFeatureChoiceValidation(
  validation: HTMLElement,
  input: HTMLElement,
  message: string,
): void {
  validation.textContent = message;
  input.setAttribute('aria-invalid', message ? 'true' : 'false');
}

function appendFeatureChoiceOptions(input: HTMLSelectElement, buildChoice: ClassViewSingleSelectBuildChoice): void {
  const emptyOption = document.createElement('option');
  emptyOption.value = '';
  emptyOption.textContent = 'Choose';
  input.append(emptyOption);

  for (const buildChoiceOption of buildChoice.options) {
    const option = document.createElement('option');
    option.value = buildChoiceOption.value;
    option.textContent = buildChoiceOption.label;
    input.append(option);
  }
}

function createSingleSelectFeatureChoiceInput(options: {
  choice: ClassViewFeatureChoiceSource;
  savedValue: unknown;
  disabled?: boolean;
  validation: HTMLElement;
  setChoice: AppManagers['classManager']['setFeatureBuildChoice'];
  clearChoice: AppManagers['classManager']['clearFeatureBuildChoice'];
}): HTMLElement {
  const buildChoice = options.choice.buildChoice as ClassViewSingleSelectBuildChoice;
  const input = document.createElement('select');
  input.className = 'class-selector-input class-feature-choice-input';
  input.disabled = options.disabled === true;
  setChoiceDataAttributes(input, options.choice);
  appendFeatureChoiceOptions(input, buildChoice);
  input.value = typeof options.savedValue === 'string' ? options.savedValue : '';

  input.addEventListener('change', () => {
    const selected = buildChoice.options.find((entry) => entry.value === input.value);
    const identity = {
      sourceKind: options.choice.sourceKind,
      sourceId: options.choice.sourceId,
      featureId: options.choice.feature.id,
      buildChoiceId: buildChoice.id,
    };

    if (!selected) {
      options.clearChoice(identity);
      setFeatureChoiceValidation(options.validation, input, buildChoice.required ? 'Choose one option.' : '');
      return;
    }

    options.setChoice({
      ...identity,
      value: selected.value,
    });
    setFeatureChoiceValidation(options.validation, input, '');
  });

  return input;
}

function readNumberFeatureChoiceValidity(value: string, buildChoice: ClassViewNumberBuildChoice): {
  parsedValue: number;
  isValid: boolean;
} {
  const rawValue = value.trim();
  const parsedValue = Number(rawValue);
  const isStepAligned = Number.isFinite(parsedValue)
    && Number.isInteger((parsedValue - buildChoice.min) / buildChoice.step);
  return {
    parsedValue,
    isValid: rawValue.length > 0
      && Number.isFinite(parsedValue)
      && Number.isInteger(parsedValue)
      && parsedValue >= buildChoice.min
      && parsedValue <= buildChoice.max
      && isStepAligned,
  };
}

function createNumberFeatureChoiceInput(options: {
  choice: ClassViewFeatureChoiceSource;
  savedValue: unknown;
  disabled?: boolean;
  validation: HTMLElement;
  setChoice: AppManagers['classManager']['setFeatureBuildChoice'];
  clearChoice: AppManagers['classManager']['clearFeatureBuildChoice'];
}): HTMLElement {
  const buildChoice = options.choice.buildChoice as ClassViewNumberBuildChoice;
  let updateNumberFeatureChoice = (_value: string): void => undefined;
  const stepper = createNumberStepper({
    value: typeof options.savedValue === 'number' && Number.isFinite(options.savedValue) ? String(options.savedValue) : '',
    inputClassName: 'class-selector-input class-feature-choice-input',
    buttonClassName: 'class-feature-choice-step-button',
    decreaseLabel: `Decrease ${buildChoice.label}`,
    increaseLabel: `Increase ${buildChoice.label}`,
    ariaLabel: buildChoice.label,
    min: buildChoice.min,
    max: buildChoice.max,
    step: buildChoice.step,
    allowEmpty: true,
    disabled: options.disabled === true,
    onChange: (value) => updateNumberFeatureChoice(value),
  });
  const input = stepper.input;
  setChoiceDataAttributes(input, options.choice);
  updateNumberFeatureChoice = (value: string): void => {
    const validity = readNumberFeatureChoiceValidity(value, buildChoice);
    const identity = {
      sourceKind: options.choice.sourceKind,
      sourceId: options.choice.sourceId,
      featureId: options.choice.feature.id,
      buildChoiceId: buildChoice.id,
    };

    if (!validity.isValid) {
      options.clearChoice(identity);
      setFeatureChoiceValidation(
        options.validation,
        input,
        `Choose a whole number from ${buildChoice.min} through ${buildChoice.max}.`,
      );
      return;
    }

    options.setChoice({
      ...identity,
      value: validity.parsedValue,
    });
    setFeatureChoiceValidation(options.validation, input, '');
  };

  return stepper.element;
}

function createFeatureChoiceInput(options: {
  choice: ClassViewFeatureChoiceSource;
  savedValue: unknown;
  disabled?: boolean;
  validation: HTMLElement;
  setChoice: AppManagers['classManager']['setFeatureBuildChoice'];
  clearChoice: AppManagers['classManager']['clearFeatureBuildChoice'];
}): HTMLElement {
  return options.choice.buildChoice.kind === 'single_select'
    ? createSingleSelectFeatureChoiceInput(options)
    : createNumberFeatureChoiceInput(options);
}

function createFeatureChoiceRow(options: {
  choice: ClassViewFeatureChoiceSource;
  savedChoices: CharacterFeatureBuildChoice[];
  disabled?: boolean;
  setChoice: AppManagers['classManager']['setFeatureBuildChoice'];
  clearChoice: AppManagers['classManager']['clearFeatureBuildChoice'];
}): HTMLElement {
  const row = document.createElement('label');
  row.className = 'class-feature-choice-row';

  const validation = createFeatureChoiceValidation();
  const input = createFeatureChoiceInput({
    choice: options.choice,
    savedValue: getSavedFeatureChoiceValue(options.savedChoices, options.choice),
    disabled: options.disabled,
    validation,
    setChoice: options.setChoice,
    clearChoice: options.clearChoice,
  });

  row.append(createFeatureChoiceLabel(options.choice), input, createFeatureChoiceHelp(options.choice), validation);
  return row;
}

function withAvailableStanceOptions(
  choice: ClassViewFeatureChoiceSource,
  { selectedSubclass, getAvailableFoundationStanceIds }: {
    selectedSubclass: ClassViewSubclass | null;
    getAvailableFoundationStanceIds: AppManagers['classManager']['getAvailableFoundationStanceIds'];
  },
): ClassViewFeatureChoiceSource {
  const { buildChoice } = choice;
  if (!selectedSubclass?.stanceCatalog || buildChoice.kind !== 'single_select') return choice;
  const available = getAvailableFoundationStanceIds({
    sourceKind: choice.sourceKind,
    sourceId: choice.sourceId,
    featureId: choice.feature.id,
    buildChoiceId: buildChoice.id,
  });
  if (!available) return choice;
  return { ...choice, buildChoice: { ...buildChoice, options: buildChoice.options.filter(option => available.includes(option.value)) } };
}

function createFeatureChoicesSection(options: {
  selectedClass: ClassViewClass | null;
  selectedSubclass: ClassViewSubclass | null;
  savedChoices: CharacterFeatureBuildChoice[];
  getAvailableFoundationStanceIds: AppManagers['classManager']['getAvailableFoundationStanceIds'];
  disabled?: boolean;
  setChoice: AppManagers['classManager']['setFeatureBuildChoice'];
  clearChoice: AppManagers['classManager']['clearFeatureBuildChoice'];
  completionRequirementId: BuildCompletionRequirementId;
}): HTMLElement | null {
  const choices = getClassFeatureChoiceSources(options.selectedClass, options.selectedSubclass);

  if (choices.length === 0) {
    return null;
  }

  const section = document.createElement('div');
  section.className = 'class-feature-choices';
  markBuildCompletionTarget(section, [options.completionRequirementId]);

  const heading = document.createElement('h5');
  heading.className = 'class-subheading';
  heading.textContent = 'Feature Choices';

  const list = document.createElement('div');
  list.className = 'class-feature-choice-list';
  section.append(heading, list);

  for (const choice of choices) {
    list.append(createFeatureChoiceRow({
      choice: withAvailableStanceOptions(choice, options),
      savedChoices: options.savedChoices,
      disabled: options.disabled,
      setChoice: options.setChoice,
      clearChoice: options.clearChoice,
    }));
  }

  return section;
}

function createClassFeatureProfileSetupInput(options: {
  profileId: string;
  field: ClassFeatureProfileSetupFieldState;
  saveValue: (fieldId: string, value: string) => void;
}): HTMLElement {
  const field = options.field;
  const input = field.inputKind === 'textarea'
    ? document.createElement('textarea')
    : field.inputKind === 'select'
      ? document.createElement('select')
      : createSharedInput();

  input.className = 'class-selector-input class-profile-setup-input';
  input.setAttribute('data-profile-setup-profile-id', options.profileId);
  input.setAttribute('data-profile-setup-field-id', field.id);

  if (field.inputKind === 'select') {
    const emptyOption = document.createElement('option');
    emptyOption.value = '';
    emptyOption.textContent = 'Choose';
    input.append(emptyOption);

    for (const fieldOption of field.options) {
      const option = document.createElement('option');
      option.value = fieldOption;
      option.textContent = fieldOption;
      input.append(option);
    }
  } else if (field.inputKind === 'text') {
    (input as HTMLInputElement).type = 'text';
  }

  input.value = field.value;
  input.addEventListener('input', () => {
    options.saveValue(field.id, input.value);
  });

  return input;
}

function createClassFeatureProfileSetupField(options: {
  profileId: string;
  field: ClassFeatureProfileSetupFieldState;
  saveValue: (fieldId: string, value: string) => void;
}): HTMLElement {
  const row = document.createElement('label');
  row.className = 'class-profile-setup-field';

  const label = document.createElement('span');
  label.className = 'class-feature-choice-label';
  label.textContent = options.field.label;

  if (options.field.readOnly) {
    const value = document.createElement('span');
    value.className = 'class-profile-setup-value';
    value.textContent = options.field.value;
    row.append(label, value);
  } else {
    const input = createClassFeatureProfileSetupInput(options);
    row.append(label, input);
  }

  if (options.field.readOnlySuffix) {
    const suffix = document.createElement('span');
    suffix.className = 'class-profile-setup-suffix';
    suffix.textContent = options.field.readOnlySuffix;
    row.append(suffix);
  }

  return row;
}

function createCompanionSetupDialog(
  setupState: ClassFeatureProfileSetupState,
  save: AppManagers['classFeatureManager']['saveProfileSetupDraft'],
  previewScalarSteps: AppManagers['classFeatureManager']['previewProfileScalarStepRequests'],
  close: () => void,
): { element: HTMLElement; refresh: (state: ClassFeatureProfileSetupState) => void } {
  const draft = {
    profileId: setupState.profileId,
    setupValues: Object.fromEntries(setupState.setupFields.filter((field) => !field.readOnly).map((field) => [field.id, field.value])),
    scalarStepChoices: setupState.scalarStepRequests.flatMap((request) => request.selectedChoiceId ? [{
      requestId: request.requestId,
      choiceId: request.selectedChoiceId,
    }] : []),
  };
  const editedScalarStepRequestIds = new Set<string>();
  const dialog = document.createElement('section');
  dialog.className = 'runtime-alternate-form-dialog class-companion-setup-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', 'Configure Companion');
  dialog.dataset.interactionScrollAnchor = 'companion-setup-dialog';
  dialog.append(Object.assign(document.createElement('h2'), { textContent: 'Configure Companion' }));
  const body = document.createElement('div');
  body.className = 'class-companion-setup-body';
  const editable = setupState.setupFields.filter((field) => !field.readOnly);
  const nameField = editable.find((field) => field.semanticRole === 'identityName');
  const details = document.createElement('aside');
  details.className = 'runtime-alternate-form-choice-details-panel';
  details.setAttribute('aria-live', 'polite');
  const focusedDetails = document.createElement('div');
  const showDetails = (field: ClassFeatureProfileSetupFieldState) => {
    focusedDetails.replaceChildren(
      Object.assign(document.createElement('h3'), { textContent: field.label }),
      Object.assign(document.createElement('p'), { textContent: field.helpText! }),
    );
  };
  const showScalarStepDetails = (
    request: ClassFeatureScalarStepRequestState,
    choice: ScalarStepRequestPreviewChoice,
  ) => {
    focusedDetails.replaceChildren(
      Object.assign(document.createElement('h3'), { textContent: choice.label }),
      Object.assign(document.createElement('p'), { textContent: `Current: ${choice.currentLabel}` }),
      Object.assign(document.createElement('p'), { textContent: `Result: ${choice.resultLabel}` }),
    );
    focusedDetails.dataset.scalarStepRequestId = request.requestId;
  };
  const appendField = (parent: HTMLElement, field: ClassFeatureProfileSetupFieldState) => {
    const row = createClassFeatureProfileSetupField({
      profileId: setupState.profileId,
      field,
      saveValue: (fieldId, value) => { draft.setupValues[fieldId] = value; showDetails(field); },
    });
    row.addEventListener('focusin', () => showDetails(field));
    parent.append(row);
  };
  if (nameField) {
    const name = document.createElement('div');
    name.className = 'class-companion-name-field';
    appendField(name, nameField);
    body.append(name);
  }
  const layout = document.createElement('div');
  layout.className = 'runtime-alternate-form-configuration-layout';
  const controls = document.createElement('div');
  controls.className = 'runtime-alternate-form-configuration-choices';
  editable.filter((field) => field !== nameField).forEach((field) => appendField(controls, field));
  const scalarControls = document.createElement('div');
  const renderScalarStepRequests = (
    requests: readonly ClassFeatureScalarStepRequestState[],
    focusRequestId?: string,
  ) => {
    const scrollTop = body.scrollTop;
    const focusTargets: HTMLElement[] = [];
    scalarControls.replaceChildren();
    requests.forEach((request) => {
      const row = document.createElement('div');
      row.className = 'class-profile-scalar-step-request';
      row.append(Object.assign(document.createElement('span'), {
        className: 'class-feature-choice-label', textContent: request.label,
      }));
      const select = document.createElement('select');
      select.setAttribute('aria-label', `${request.label}: ${request.inputLabel}`);
      select.setAttribute('data-scalar-step-request-id', request.requestId);
      select.append(Object.assign(document.createElement('option'), {
        value: '', textContent: request.inputLabel,
      }));
      request.choices.forEach((choice) => {
        select.append(Object.assign(document.createElement('option'), {
          value: choice.id,
          textContent: choice.label,
          disabled: !choice.canApply,
        }));
      });
      select.value = request.selectedChoiceId ?? '';
      const selectedChoice = () => request.choices.find((choice) => choice.id === select.value)
        ?? request.choices[0];
      select.addEventListener('focus', () => {
        const choice = selectedChoice();
        if (choice) showScalarStepDetails(request, choice);
      });
      select.addEventListener('change', () => {
        editedScalarStepRequestIds.add(request.requestId);
        draft.scalarStepChoices = [
          ...draft.scalarStepChoices.filter((entry) => entry.requestId !== request.requestId),
          ...(select.value ? [{ requestId: request.requestId, choiceId: select.value }] : []),
        ];
        try {
          const preview = previewScalarSteps(setupState.profileId, draft.scalarStepChoices);
          renderScalarStepRequests(preview, request.requestId);
          error.textContent = '';
        } catch (caught) {
          error.textContent = caught instanceof Error ? caught.message : 'Choice could not be previewed.';
        }
      });
      row.append(select);
      scalarControls.append(row);
      if (request.requestId === focusRequestId) focusTargets.push(select);
    });
    body.scrollTop = scrollTop;
    focusTargets[0]?.focus();
  };
  renderScalarStepRequests(setupState.scalarStepRequests);
  controls.append(scalarControls);
  const facts = document.createElement('div');
  facts.className = 'class-companion-fixed-facts';
  setupState.setupFields.filter((field) => field.readOnly).forEach((field) => {
    facts.append(Object.assign(document.createElement('p'), { textContent: `${field.label}: ${field.value}` }));
  });
  facts.classList.add('class-companion-details-region');
  focusedDetails.className = 'class-companion-details-region';
  details.classList.add('class-companion-details-split');
  details.append(facts, focusedDetails);
  if (nameField) showDetails(nameField);
  layout.append(controls, details);
  body.append(layout);
  dialog.append(body);
  const error = document.createElement('p');
  error.className = 'runtime-alternate-form-error';
  const footer = document.createElement('footer');
  footer.className = 'runtime-alternate-form-sticky-actions';
  const cancel = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Cancel' });
  cancel.addEventListener('click', close);
  const saveButton = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Save' });
  saveButton.addEventListener('click', () => {
    try { save(structuredClone(draft)); close(); } catch (caught) {
      error.textContent = caught instanceof Error ? caught.message : 'Companion setup could not be saved.';
    }
  });
  footer.append(cancel, saveButton);
  dialog.append(error, footer);
  return {
    element: dialog,
    refresh: (state) => {
      const active = document.activeElement as HTMLElement | null;
      const focusRequestId = active?.getAttribute('data-scalar-step-request-id') ?? undefined;
      const availableRequestIds = new Set(state.scalarStepRequests.map((request) => request.requestId));
      draft.scalarStepChoices = [
        ...draft.scalarStepChoices.filter((choice) => (
          availableRequestIds.has(choice.requestId) && editedScalarStepRequestIds.has(choice.requestId)
        )),
        ...state.scalarStepRequests.flatMap((request) => (
          editedScalarStepRequestIds.has(request.requestId) || !request.selectedChoiceId ? [] : [{
            requestId: request.requestId,
            choiceId: request.selectedChoiceId,
          }]
        )),
      ];
      const preview = previewScalarSteps(state.profileId, draft.scalarStepChoices);
      renderScalarStepRequests(preview, focusRequestId);
    },
  };
}

function createClassFeatureProfileSetupSection(options: {
  setupStates: ClassFeatureProfileSetupState[];
  completionRequirementId: BuildCompletionRequirementId;
  saveProfileSetupDraft: AppManagers['classFeatureManager']['saveProfileSetupDraft'];
  previewProfileScalarStepRequests: AppManagers['classFeatureManager']['previewProfileScalarStepRequests'];
  eventBus: AppManagers['eventBus'];
  readSetupStates: AppManagers['classFeatureManager']['getSetupStates'];
}): HTMLElement | null {
  const setupStates = options.setupStates.filter((state) => (
    state.profileKind === 'companion' && state.setupFields.length > 0
  ));

  if (setupStates.length === 0) {
    return null;
  }

  const section = document.createElement('div');
  section.className = 'class-profile-setup';
  markBuildCompletionTarget(section, [options.completionRequirementId]);

  const list = document.createElement('div');
  list.className = 'class-profile-setup-list';

  for (const setupState of setupStates) {
    const card = document.createElement('div');
    card.className = 'class-profile-setup-card';
    card.setAttribute('data-profile-setup-profile-id', setupState.profileId);
    card.setAttribute('data-external-section-id', setupState.externalSectionId);

    const configure = document.createElement('button');
    configure.type = 'button';
    configure.textContent = 'Configure Companion';
    configure.className = setupState.setupComplete ? 'class-companion-configure' : 'class-companion-configure is-incomplete';
    configure.setAttribute('aria-label', 'Configure Companion');
    configure.addEventListener('click', () => {
      let overlay: HTMLElement;
      let controller: ReturnType<typeof createCompanionSetupDialog>;
      const onCharacterChanged = () => {
        const current = options.readSetupStates().find((candidate) => (
          candidate.profileId === setupState.profileId
          && candidate.sourceKind === setupState.sourceKind
          && candidate.sourceId === setupState.sourceId
          && candidate.externalSectionId === setupState.externalSectionId
        ));
        if (!current) close();
        else controller.refresh(current);
      };
      const close = () => {
        options.eventBus.off('character:changed', onCharacterChanged);
        options.eventBus.off('pack:changed', onCharacterChanged);
        options.eventBus.off('derived-data:requests-changed', onCharacterChanged);
        options.eventBus.off('derived-data:contributions-changed', onCharacterChanged);
        overlay.remove();
      };
      controller = createCompanionSetupDialog(
        setupState,
        options.saveProfileSetupDraft,
        options.previewProfileScalarStepRequests,
        close,
      );
      overlay = createDialogOverlay(controller.element, close);
      options.eventBus.on('character:changed', onCharacterChanged);
      options.eventBus.on('pack:changed', onCharacterChanged);
      options.eventBus.on('derived-data:requests-changed', onCharacterChanged);
      options.eventBus.on('derived-data:contributions-changed', onCharacterChanged);
      document.body.append(overlay);
      overlay.focus();
    });
    card.append(configure);

    list.append(card);
  }

  section.append(list);
  return section;
}

export function getSubclassSummaryFeatures(features: ClassViewFeature[]): ClassViewFeature[] {
  return features.filter((feature) => feature.kind !== 'foundation');
}

function createClassSelectorHeader(headingText: string): HTMLElement {
  const header = document.createElement('div');
  header.className = 'class-selector-header';

  const heading = document.createElement('h3');
  heading.className = 'class-selector-heading';
  heading.textContent = headingText;
  header.append(heading);
  return header;
}

function appendClassOptions(
  select: HTMLSelectElement,
  classOptions: ClassViewClass[],
  selectedClassId: string | undefined,
  selectedClass: ClassViewClass | null,
): void {
  const emptyClassOption = document.createElement('option');
  emptyClassOption.value = '';
  emptyClassOption.textContent = 'Select a class';
  select.append(emptyClassOption);

  for (const classOption of classOptions) {
    const option = document.createElement('option');
    option.value = classOption.id;
    option.textContent = classOption.name;
    select.append(option);
  }

  if (selectedClassId && !selectedClass) {
    const option = document.createElement('option');
    option.value = selectedClassId;
    option.textContent = `[Missing] ${selectedClassId}`;
    select.append(option);
  }
}

function createClassSelectField(options: {
  classOptions: ClassViewClass[];
  selectedClassId: string | undefined;
  selectedClass: ClassViewClass | null;
  disabled?: boolean;
  onClassChange: (value: string) => boolean;
}): HTMLElement {
  const classField = document.createElement('label');
  classField.className = 'class-selector-field';

  const classLabel = document.createElement('span');
  classLabel.className = 'class-selector-label';
  classLabel.textContent = 'Class';

  const classSelect = document.createElement('select');
  classSelect.className = 'class-selector-input';
  classSelect.disabled = options.disabled === true;
  appendClassOptions(classSelect, options.classOptions, options.selectedClassId, options.selectedClass);
  classSelect.value = options.selectedClassId ?? '';
  classSelect.addEventListener('change', () => {
    if (!options.onClassChange(classSelect.value)) {
      classSelect.value = options.selectedClassId ?? '';
    }
  });

  classField.append(classLabel, classSelect);
  return classField;
}

function appendSubclassOptions(
  select: HTMLSelectElement,
  selectedClass: ClassViewClass | null,
  selectedSubclassId: string | undefined,
  selectedSubclass: ClassViewSubclass | null,
): void {
  const emptySubclassOption = document.createElement('option');
  emptySubclassOption.value = '';
  emptySubclassOption.textContent = 'Select a subclass';
  select.append(emptySubclassOption);

  for (const subclass of selectedClass?.subclasses ?? []) {
    const option = document.createElement('option');
    option.value = subclass.id;
    option.textContent = subclass.name;
    select.append(option);
  }

  if (selectedSubclassId && !selectedSubclass) {
    const option = document.createElement('option');
    option.value = selectedSubclassId;
    option.textContent = `[Missing] ${selectedSubclassId}`;
    select.append(option);
  }
}

function createSubclassSelectField(options: {
  selectedClass: ClassViewClass | null;
  selectedClassId: string | undefined;
  selectedSubclassId: string | undefined;
  selectedSubclass: ClassViewSubclass | null;
  disabled?: boolean;
  onSubclassChange: (value: string) => boolean;
}): HTMLElement | null {
  if (!options.selectedClass && !options.selectedClassId) {
    return null;
  }

  const subclassField = document.createElement('label');
  subclassField.className = 'class-selector-field';

  const subclassLabel = document.createElement('span');
  subclassLabel.className = 'class-selector-label';
  subclassLabel.textContent = 'Subclass';

  const subclassSelect = document.createElement('select');
  subclassSelect.className = 'class-selector-input';
  subclassSelect.disabled = options.disabled === true || (!options.selectedClass && !options.selectedClassId);
  appendSubclassOptions(subclassSelect, options.selectedClass, options.selectedSubclassId, options.selectedSubclass);
  subclassSelect.value = options.selectedSubclassId ?? '';
  subclassSelect.addEventListener('change', () => {
    if (!options.onSubclassChange(subclassSelect.value)) {
      subclassSelect.value = options.selectedSubclassId ?? '';
    }
  });

  subclassField.append(subclassLabel, subclassSelect);
  return subclassField;
}

function getClassSelectorNoteText(
  selectedClassId: string | undefined,
  options: {
    hintText: string;
    classMissingMessage?: string;
    subclassMissingMessage?: string;
  },
): string {
  if (options.classMissingMessage) {
    return options.classMissingMessage;
  }

  if (!selectedClassId) {
    return 'Choose a class to reveal its subclass options in this rail.';
  }

  return options.subclassMissingMessage ?? options.hintText;
}

function createClassSelectorNote(text: string): HTMLElement {
  const note = document.createElement('p');
  note.className = 'class-selector-note';
  note.textContent = text;
  return note;
}

function createClassSelectorSection(
  headingText: string,
  slotTone: 'primary' | 'secondary',
  classOptions: ClassViewClass[],
  selectedClassId: string | undefined,
  selectedSubclassId: string | undefined,
  onClassChange: (value: string) => boolean,
  onSubclassChange: (value: string) => boolean,
  options: {
    hintText: string;
    classMissingMessage?: string;
    subclassMissingMessage?: string;
    disabled?: boolean;
  },
): HTMLElement {
  const selectedClass = findClassViewOption({ classes: classOptions }, selectedClassId);
  const selectedSubclass = findSubclassViewOption(selectedClass, selectedSubclassId);
  const section = document.createElement('section');
  section.className = 'class-selector-section';
  section.dataset.slotTone = slotTone;
  if (slotTone === 'primary') {
    markBuildCompletionTarget(section, ['class.primary-class', 'class.primary-subclass']);
  } else {
    markBuildCompletionTarget(section, ['class.secondary-class', 'class.secondary-subclass']);
  }

  section.append(
    createClassSelectorHeader(headingText),
    createClassSelectField({
      classOptions,
      selectedClassId,
      selectedClass,
      disabled: options.disabled,
      onClassChange,
    }),
  );

  const subclassField = createSubclassSelectField({
    selectedClass,
    selectedClassId,
    selectedSubclassId,
    selectedSubclass,
    disabled: options.disabled,
    onSubclassChange,
  });

  if (subclassField) {
    section.append(subclassField);
  }

  section.append(createClassSelectorNote(getClassSelectorNoteText(selectedClassId, options)));
  return section;
}

function confirmDestructiveClassReplacement(
  previousId: string | undefined,
  nextId: string,
): boolean {
  if (!previousId || previousId === nextId) {
    return true;
  }
  return typeof window !== 'undefined' && typeof window.confirm === 'function'
    ? window.confirm('Changing this class or subclass resets the entire character. Continue?')
    : false;
}

function createClassSummaryHeader(headingText: string): HTMLElement {
  const header = document.createElement('div');
  header.className = 'class-summary-header';

  const heading = document.createElement('h3');
  heading.className = 'class-summary-heading';
  heading.textContent = headingText;
  header.append(heading);
  return header;
}

function createClassEmptyMessage(message: string): HTMLElement {
  const empty = document.createElement('p');
  empty.className = 'class-empty-message';
  empty.textContent = message;
  return empty;
}

function createClassDivider(): HTMLElement {
  const divider = document.createElement('div');
  divider.className = 'class-divider';
  return divider;
}

function createClassMetaCopy(selectedClass: ClassViewClass): HTMLElement | null {
  const metaItems = [
    selectedClass.domains.length > 0 ? `Domains: ${selectedClass.domains.join(' • ')}` : null,
    selectedClass.startingStats.length > 0 ? `Starting stats: ${selectedClass.startingStats.join(' • ')}` : null,
  ].filter((entry): entry is string => Boolean(entry));

  if (metaItems.length === 0) {
    return null;
  }

  const meta = document.createElement('p');
  meta.className = 'class-meta-copy';
  meta.textContent = metaItems.join('  |  ');
  return meta;
}

function createClassScalarValueRow(row: CharacterSheetClassScalarReadModel): HTMLElement {
  const line = document.createElement('p');
  line.className = 'class-feature-text';
  line.textContent = `${row.label}: ${row.valueLabel}`;
  return line;
}

function appendSelectedClassSummary(block: HTMLElement, selectedClass: ClassViewClass, scalarValues: CharacterSheetClassScalarReadModel[] = []): void {
  const className = document.createElement('h4');
  className.className = 'class-detail-heading';
  className.textContent = selectedClass.name;

  const blurb = document.createElement('p');
  blurb.className = 'class-detail-copy';
  blurb.textContent = selectedClass.overviewText;

  const featureHeading = document.createElement('h5');
  featureHeading.className = 'class-subheading';
  featureHeading.textContent = 'Class features';

  block.append(className, blurb);

  const meta = createClassMetaCopy(selectedClass);
  if (meta) {
    block.append(meta);
  }

  block.append(
    createClassDivider(),
    ...scalarValues.filter((row) => row.classId === selectedClass.id).map(createClassScalarValueRow),
    featureHeading,
    createClassFeatureList(selectedClass.features, 'No class features are listed in the active pack.'),
  );
}

function createClassSummaryClassBlock(options: {
  classScalarValues?: CharacterSheetClassScalarReadModel[];
  selectedClass: ClassViewClass | null;
  selectedClassId?: string;
  emptyClassMessage: string;
  missingClassMessage: string;
}): HTMLElement {
  const classBlock = document.createElement('div');
  classBlock.className = 'class-summary-block';

  if (!options.selectedClassId) {
    classBlock.append(createClassEmptyMessage(options.emptyClassMessage));
    return classBlock;
  }

  if (!options.selectedClass) {
    classBlock.append(createClassEmptyMessage(options.missingClassMessage));
    return classBlock;
  }

  appendSelectedClassSummary(classBlock, options.selectedClass, options.classScalarValues);
  return classBlock;
}

function createSubclassEmptySummary(options: {
  selectedClassId?: string;
  selectedSubclassId?: string;
  emptySubclassMessage: string;
  missingSubclassMessage: string;
}): HTMLElement {
  return createClassEmptyMessage(
    options.selectedClassId && options.selectedSubclassId
      ? options.missingSubclassMessage
      : options.emptySubclassMessage,
  );
}

function appendSelectedSubclassSummary(
  block: HTMLElement,
  selectedSubclass: ClassViewSubclass,
  featureBuildChoices: CharacterFeatureBuildChoice[],
): void {
  const subclassName = document.createElement('h5');
  subclassName.className = 'class-subclass-name';
  subclassName.textContent = selectedSubclass.name;

  const subclassCopy = document.createElement('p');
  subclassCopy.className = 'class-detail-copy';
  subclassCopy.textContent = selectedSubclass.description;

  block.append(subclassName, subclassCopy);

  if (selectedSubclass.foundationFeatureText) {
    const foundationHeading = document.createElement('h5');
    foundationHeading.className = 'class-subheading';
    foundationHeading.textContent = 'Foundation Feature';

    const foundationCopy = document.createElement('p');
    foundationCopy.className = 'class-detail-copy';
    foundationCopy.textContent = selectedSubclass.foundationFeatureText;

    block.append(foundationHeading, foundationCopy);
  }

  appendSelectedStanceDetails(block, selectedSubclass, featureBuildChoices);
  block.append(
    createClassDivider(),
    createClassFeatureList(
      getSubclassSummaryFeatures(selectedSubclass.features),
      'No subclass upgrade cards are listed in the active pack yet.',
    ),
  );
}

function appendSelectedStanceDetails(
  block: HTMLElement,
  subclass: ClassViewSubclass,
  choices: CharacterFeatureBuildChoice[],
): void {
  const catalog = subclass.stanceCatalog;
  if (!catalog) return;
  const selectedIds = new Set(getFoundationStanceIds(subclass, choices));
  const selected = catalog.stances.filter(stance => stance.tier === 1 && selectedIds.has(stance.id));
  if (selected.length === 0) return;

  const heading = document.createElement('h5');
  heading.className = 'class-subheading';
  heading.textContent = 'Martial Stances';
  const list = document.createElement('div');
  list.className = 'class-feature-list';
  for (const stance of selected) {
    const item = document.createElement('article');
    item.className = 'class-feature-item';
    const title = document.createElement('h5');
    title.className = 'class-feature-title';
    title.textContent = stance.name;
    const body = document.createElement('p');
    body.className = 'class-feature-text';
    body.textContent = stance.text;
    item.append(title, body);
    list.append(item);
  }
  block.append(heading, list);
}

function createClassSummarySubclassBlock(options: {
  featureBuildChoices: CharacterFeatureBuildChoice[];
  selectedClassId?: string;
  selectedSubclass: ClassViewSubclass | null;
  selectedSubclassId?: string;
  emptySubclassMessage: string;
  missingSubclassMessage: string;
}): HTMLElement {
  const subclassBlock = document.createElement('div');
  subclassBlock.className = 'class-summary-block class-summary-block-subclass';

  const subclassHeading = document.createElement('h4');
  subclassHeading.className = 'class-detail-heading';
  subclassHeading.textContent = 'Subclass';
  subclassBlock.append(subclassHeading);

  if (!options.selectedClassId || !options.selectedSubclassId || !options.selectedSubclass) {
    subclassBlock.append(createSubclassEmptySummary(options));
    return subclassBlock;
  }

  appendSelectedSubclassSummary(subclassBlock, options.selectedSubclass, options.featureBuildChoices);
  return subclassBlock;
}

function createClassSummarySection(options: {
  featureBuildChoices: CharacterFeatureBuildChoice[];
  classScalarValues?: CharacterSheetClassScalarReadModel[];
  heading: string;
  slotTone?: 'primary' | 'secondary';
  selectedClass: ClassViewClass | null;
  selectedClassId?: string;
  selectedSubclass: ClassViewSubclass | null;
  selectedSubclassId?: string;
  emptyClassMessage: string;
  emptySubclassMessage: string;
  missingClassMessage: string;
  missingSubclassMessage: string;
}): HTMLElement {
  const section = document.createElement('section');
  section.className = 'class-summary-section';
  if (options.slotTone) {
    section.dataset.slotTone = options.slotTone;
  }

  section.append(
    createClassSummaryHeader(options.heading),
    createClassSummaryClassBlock(options),
    createClassDivider(),
    createClassSummarySubclassBlock(options),
  );
  return section;
}

function createClassIntro(view: AppView, hasActivePack: boolean): HTMLElement {
  const intro = document.createElement('div');
  intro.className = 'class-intro';

  const eyebrow = document.createElement('p');
  eyebrow.className = 'view-eyebrow';
  eyebrow.textContent = 'Class selection';

  const title = document.createElement('h2');
  title.className = 'view-title';
  title.textContent = view.title;

  const body = document.createElement('p');
  body.className = 'view-description';
  body.textContent = hasActivePack
    ? 'Choose class and subclass from the rail.'
    : 'Load a pack to populate class and subclass options.';

  intro.append(eyebrow, title, body);
  return intro;
}

function createClassNoPackSection(): HTMLElement {
  const note = document.createElement('section');
  note.className = 'class-selector-section';
  markBuildCompletionTarget(note, ['class.primary-class', 'class.primary-subclass']);
  note.append(
    createInfoRow('Status', 'No active pack'),
    createInfoRow('Next step', 'Choose Import rules in Settings to load class and subclass options.'),
  );
  return note;
}

function appendFeatureChoicesSection(
  railInner: HTMLElement,
  options: {
    selectedClass: ClassViewClass | null;
    selectedSubclass: ClassViewSubclass | null;
    savedChoices: CharacterFeatureBuildChoice[];
    getAvailableFoundationStanceIds: AppManagers['classManager']['getAvailableFoundationStanceIds'];
    disabled?: boolean;
    setChoice: AppManagers['classManager']['setFeatureBuildChoice'];
    clearChoice: AppManagers['classManager']['clearFeatureBuildChoice'];
    completionRequirementId: BuildCompletionRequirementId;
  },
): void {
  const section = createFeatureChoicesSection(options);
  if (section) {
    railInner.append(section);
  }
}

function appendPrimaryClassControls(
  railInner: HTMLElement,
  managers: AppManagers,
  catalog: ClassViewCatalog,
  selectedClass: ClassViewClass | null,
  selectedSubclass: ClassViewSubclass | null,
  featureBuildChoices: CharacterFeatureBuildChoice[],
): void {
  const classSnapshot = managers.classManager.getSnapshot();
  railInner.append(createClassSelectorSection(
    'Primary class',
    'primary',
    catalog.classes,
    classSnapshot.primary.classId,
    classSnapshot.primary.subclassId,
    (value) => {
      if (!confirmDestructiveClassReplacement(classSnapshot.primary.classId, value)) return false;
      managers.classManager.setPrimaryClass(value);
      return true;
    },
    (value) => {
      if (!confirmDestructiveClassReplacement(classSnapshot.primary.subclassId, value)) return false;
      managers.classManager.setPrimarySubclass(value);
      return true;
    },
    {
      hintText: 'Choose the primary class and subclass.',
      classMissingMessage: classSnapshot.primary.classId && !selectedClass
        ? 'The saved primary class is not present in the active pack.'
        : undefined,
      subclassMissingMessage: classSnapshot.primary.subclassId && !selectedSubclass
        ? 'The saved primary subclass is not present in the active pack.'
        : undefined,
    },
  ));

  appendFeatureChoicesSection(railInner, {
    selectedClass,
    selectedSubclass,
    savedChoices: featureBuildChoices,
    getAvailableFoundationStanceIds: (choice) => managers.classManager.getAvailableFoundationStanceIds(choice),
    setChoice: (choice) => managers.classManager.setFeatureBuildChoice(choice),
    clearChoice: (choice) => managers.classManager.clearFeatureBuildChoice(choice),
    completionRequirementId: 'class.required-feature-choices',
  });
}

function appendSecondaryClassControls(
  railInner: HTMLElement,
  managers: AppManagers,
  catalog: ClassViewCatalog,
  selectedClass: ClassViewClass | null,
  selectedSubclass: ClassViewSubclass | null,
  featureBuildChoices: CharacterFeatureBuildChoice[],
): void {
  const classSnapshot = managers.classManager.getSnapshot();
  const pendingMulticlassRequest = managers.classManager.getPendingMulticlassRequest();

  railInner.append(createClassSelectorSection(
    'Secondary class',
    'secondary',
    catalog.classes,
    classSnapshot.secondary.classId,
    classSnapshot.secondary.subclassId,
    (value) => {
      if (!confirmDestructiveClassReplacement(classSnapshot.secondary.classId, value)) return false;
      managers.classManager.setSecondaryClass(value);
      return true;
    },
    (value) => {
      if (!confirmDestructiveClassReplacement(classSnapshot.secondary.subclassId, value)) return false;
      managers.classManager.setSecondarySubclass(value);
      return true;
    },
    {
      hintText: pendingMulticlassRequest
        ? 'Choose the multiclass class and subclass.'
        : 'Multiclass choice is shown here.',
      classMissingMessage: classSnapshot.secondary.classId && !selectedClass
        ? 'The saved secondary class is not present in the active pack.'
        : undefined,
      subclassMissingMessage: classSnapshot.secondary.subclassId && !selectedSubclass
        ? 'The saved secondary subclass is not present in the active pack.'
        : undefined,
    },
  ));

  appendFeatureChoicesSection(railInner, {
    selectedClass,
    selectedSubclass,
    savedChoices: featureBuildChoices,
    getAvailableFoundationStanceIds: (choice) => managers.classManager.getAvailableFoundationStanceIds(choice),
    setChoice: (choice) => managers.classManager.setFeatureBuildChoice(choice),
    clearChoice: (choice) => managers.classManager.clearFeatureBuildChoice(choice),
    completionRequirementId: 'class.secondary-required-feature-choices',
  });
}

function appendClassFeatureProfileSetupSection(
  railInner: HTMLElement,
  managers: AppManagers,
  setupStates: ClassFeatureProfileSetupState[],
  completionRequirementId: BuildCompletionRequirementId,
): void {
  const profileSetupSection = createClassFeatureProfileSetupSection({
    setupStates,
    completionRequirementId,
    saveProfileSetupDraft: (input) => managers.classFeatureManager.saveProfileSetupDraft(input),
    previewProfileScalarStepRequests: (profileId, choices) => (
      managers.classFeatureManager.previewProfileScalarStepRequests(profileId, choices)
    ),
    eventBus: managers.eventBus,
    readSetupStates: () => managers.classFeatureManager.getSetupStates(),
  });

  if (profileSetupSection) {
    railInner.append(profileSetupSection);
  }
}

function createRuntimeOptionCatalogReferences(
  manager: AppManagers['classFeatureManager'],
  setupStates: ClassFeatureProfileSetupState[],
): HTMLElement[] {
  return setupStates.filter((state) => state.sectionKind === 'optionCatalog').flatMap((state) => {
    const options = manager.getAlternateFormReadModel(state.profileId)?.options.filter((entry) => entry.detail) ?? [];
    if (options.length === 0) return [];
    const section = document.createElement('section');
    section.className = 'class-summary-section class-runtime-reference-section';
    const heading = document.createElement('h3');
    heading.className = 'class-detail-heading';
    heading.textContent = state.sectionName ?? state.label ?? 'Class Feature Reference';
    section.append(heading, ...options.map((entry) => createOptionCatalogOptionDetailPreview(entry.detail!, { compact: false })));
    return [section];
  });
}

function createClassDetailsPane(options: {
  featureBuildChoices: CharacterFeatureBuildChoice[];
  managers: AppManagers;
  primaryClass: ClassViewClass | null;
  primarySubclass: ClassViewSubclass | null;
  secondaryClass: ClassViewClass | null;
  secondarySubclass: ClassViewSubclass | null;
  profileSetupStates: ClassFeatureProfileSetupState[];
}): HTMLElement {
  const classSnapshot = options.managers.classManager.getSnapshot();
  const details = document.createElement('div');
  details.className = 'class-details-pane';

  details.append(createClassSummarySection({
    heading: 'Primary class',
    featureBuildChoices: options.featureBuildChoices,
    classScalarValues: options.managers.characterSheetManager.getReadModel().features.classScalarValues,
    slotTone: 'primary',
    selectedClass: options.primaryClass,
    selectedClassId: classSnapshot.primary.classId,
    selectedSubclass: options.primarySubclass,
    selectedSubclassId: classSnapshot.primary.subclassId,
    emptyClassMessage: 'Choose a primary class from the selector rail to begin this section.',
    emptySubclassMessage: 'Choose a primary class first, then select its subclass in the same rail.',
    missingClassMessage: `Saved primary class "${classSnapshot.primary.classId}" is not present in the active pack.`,
    missingSubclassMessage: `Saved primary subclass "${classSnapshot.primary.subclassId}" is not present in the active pack.`,
  }));

  if (options.managers.classManager.hasSecondarySlot()) {
    const summaryDivider = document.createElement('div');
    summaryDivider.className = 'class-summary-divider';
    details.append(summaryDivider);

    details.append(createClassSummarySection({
      heading: 'Secondary class',
      featureBuildChoices: options.featureBuildChoices,
      slotTone: 'secondary',
      selectedClass: options.secondaryClass,
      selectedClassId: classSnapshot.secondary.classId,
      selectedSubclass: options.secondarySubclass,
      selectedSubclassId: classSnapshot.secondary.subclassId,
      emptyClassMessage: 'A multiclass request has opened the secondary slot. Choose a class to continue.',
      emptySubclassMessage: 'Choose a subclass for the selected secondary class to finish the multiclass slot.',
      missingClassMessage: `Saved secondary class "${classSnapshot.secondary.classId}" is not present in the active pack.`,
      missingSubclassMessage: `Saved secondary subclass "${classSnapshot.secondary.subclassId}" is not present in the active pack.`,
    }));
  }

  details.append(...createRuntimeOptionCatalogReferences(options.managers.classFeatureManager, options.profileSetupStates));

  return details;
}

export function createClassMessage(view: AppView, managers: AppManagers): HTMLElement {
  const classSnapshot = managers.classManager.getSnapshot();
  const featureBuildChoices = managers.classManager.getFeatureBuildChoices();
  const profileSetupStates = managers.classFeatureManager.getSetupStates();
  const catalog = managers.packManager.getClassPackReadModel();
  const packSnapshot = managers.packManager.getSnapshot();
  const primaryClass = findClassViewOption(catalog, classSnapshot.primary.classId);
  const primarySubclass = findSubclassViewOption(primaryClass, classSnapshot.primary.subclassId);
  const secondaryClass = findClassViewOption(catalog, classSnapshot.secondary.classId);
  const secondarySubclass = findSubclassViewOption(secondaryClass, classSnapshot.secondary.subclassId);
  const hasSecondarySlot = managers.classManager.hasSecondarySlot();

  const wrapper = document.createElement('section');
  wrapper.className = 'view-card class-card';

  const layout = document.createElement('div');
  layout.className = 'class-layout';

  const rail = document.createElement('div');
  rail.className = 'class-rail';

  const railInner = document.createElement('div');
  railInner.className = 'class-rail-sticky';

  if (!packSnapshot.activePack) {
    railInner.append(createClassNoPackSection());
  } else {
    appendPrimaryClassControls(railInner, managers, catalog, primaryClass, primarySubclass, featureBuildChoices);
    appendClassFeatureProfileSetupSection(
      railInner,
      managers,
      profileSetupStates.filter((state) => state.sourceOwnership === 'primary'),
      'runtime-profile.primary-class-setup',
    );

    if (hasSecondarySlot) {
      appendSecondaryClassControls(railInner, managers, catalog, secondaryClass, secondarySubclass, featureBuildChoices);
      appendClassFeatureProfileSetupSection(
        railInner,
        managers,
        profileSetupStates.filter((state) => state.sourceOwnership === 'secondary'),
        'runtime-profile.secondary-class-setup',
      );
    }
  }

  rail.append(railInner);
  layout.append(rail, createClassDetailsPane({
    managers,
    featureBuildChoices,
    primaryClass,
    primarySubclass,
    secondaryClass,
    secondarySubclass,
    profileSetupStates,
  }));
  wrapper.append(createClassIntro(view, Boolean(packSnapshot.activePack)), layout);
  return wrapper;
}
