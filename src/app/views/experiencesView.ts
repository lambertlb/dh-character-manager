import type {
  AppManagers,
  AppSessionUiState,
  AppView,
  ICharacterExperience,
  PersistedEnhancementContribution,
  ExperienceBonusRequestState,
  ExperienceModifierBreakdown,
  ExperienceValidationResult,
} from '../types';

import {
  createInfoControl,
  createEquipmentTableCell,
  createSelectionController,
  createSharedInput,
  createSharedTable,
  createSharedTableRow,
  formatSignedValue,
  humanizeLabel,
  markBuildCompletionTarget,
} from './shared';
import { createProfileSelector, getProfileSelectorLabel } from './profileSelector';

type ExperienceEditorValues = Pick<ICharacterExperience, 'name'> & { description: string };

function createExperienceCounter(label: string, value: string): HTMLElement {
  const pill = document.createElement('p');
  pill.className = 'domain-cards-summary-pill experiences-summary-pill';
  pill.textContent = `${label}: ${value}`;
  return pill;
}

function formatExperienceSource(entry: ICharacterExperience): string {
  if (entry.requestId) {
    return 'Request';
  }

  return entry.sourceKind === 'starting' ? 'Starting' : entry.sourceKind;
}

function formatExperienceContributionSourceLabel(entry: PersistedEnhancementContribution): string {
  if ((entry.sourceKind === 'leveling' || entry.sourceKind === 'advancement')
    && typeof entry.appliedAtLevel === 'number'
    && Number.isFinite(entry.appliedAtLevel)
    && entry.sourceId.startsWith('request:')) {
    const requestSource = entry.sourceId
      .slice('request:'.length)
      .replace(/:\d+$/, '');
    return humanizeLabel(requestSource);
  }

  return `${humanizeLabel(entry.sourceKind)} · ${humanizeLabel(entry.sourceId)}`;
}

function formatExperienceContributionLine(entry: PersistedEnhancementContribution): string {
  const value = entry.amount.kind === 'fixed' ? entry.amount.value : 0;
  const signedValue = entry.operation === 'subtract' ? -value : value;
  return `${formatSignedValue(signedValue)} from ${formatExperienceContributionSourceLabel(entry)}`;
}

function formatExperienceBonusRequestTitle(requestState: ExperienceBonusRequestState): string {
  const { request } = requestState;

  if (typeof request.appliedAtLevel === 'number' && Number.isFinite(request.appliedAtLevel)) {
    return `Level ${request.appliedAtLevel} Experience Bonus`;
  }

  return 'Experience Bonus';
}

export function createExperienceModifierInfoPanelContent(
  experience: ICharacterExperience,
  breakdown: ExperienceModifierBreakdown,
): { title: string; subtitle: string; lines: string[] } {
  const contributionLines = breakdown.contributions.length === 0
    ? ['Only the base modifier is contributing.']
    : breakdown.contributions.map(formatExperienceContributionLine);

  return {
    title: experience.name,
    subtitle: 'Experience modifier breakdown',
    lines: [
      `Base modifier: ${formatSignedValue(breakdown.base)}`,
      ...contributionLines,
      `Total modifier: ${formatSignedValue(breakdown.total)}`,
    ],
  };
}

const experienceSelectionController = createSelectionController();

function createExperienceTable(
  managers: AppManagers,
  profileId: string,
  experiences: ICharacterExperience[],
  selectedId: string | null,
  onSelect: (experienceId: string) => void,
  onRenderEditor: () => void,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'equipment-table-wrap experiences-table-wrap';

  const table = createSharedTable({
    className: 'equipment-table experiences-table',
    columns: ['Experience', 'Modifier', 'Source'].map((label) => ({ label })),
    entries: experiences,
    emptyMessage: 'No Experiences have been added yet.',
    headCellClassName: 'equipment-table-head',
    emptyCellClassName: 'equipment-table-cell equipment-table-cell-empty',
    createRow: (experience) => {
      const row = createSharedTableRow('equipment-table-row experiences-table-row');
      row.className = 'equipment-table-row experiences-table-row';
      row.dataset.entryId = experience.id;
      experienceSelectionController.bindRow({
        row,
        id: experience.id,
        selected: experience.id === selectedId,
        onSelect: (experienceId) => {
          onSelect(experienceId);
          for (const sibling of Array.from(row.parentElement?.children ?? [])) {
            experienceSelectionController.setSelected(sibling as HTMLElement, sibling === row);
          }
          onRenderEditor();
        }
      });

      const breakdown = managers.experiencesManager.getExperienceModifierBreakdown(profileId, experience.id);
      const modifierCell = createEquipmentTableCell('', 'equipment-table-cell-compact experiences-modifier-cell');
      const modifierText = document.createElement('span');
      modifierText.className = 'experiences-modifier-value';
      modifierText.textContent = formatSignedValue(breakdown.total);
      const infoControl = createInfoControl(
        createExperienceModifierInfoPanelContent(experience, breakdown),
        modifierText,
      );
      infoControl.classList.add('experiences-modifier-info-control');
      infoControl.addEventListener('click', (event) => {
        event.stopPropagation?.();
      });
      modifierCell.append(modifierText, infoControl);

      row.append(
        createEquipmentTableCell(experience.name, 'equipment-table-cell-title'),
        modifierCell,
        createEquipmentTableCell(formatExperienceSource(experience), 'equipment-table-cell-compact'),
      );
      return row;
    },
  });

  wrap.append(table);
  return wrap;
}

function createExperienceBonusRequestPanel(
  managers: AppManagers,
  profileId: string,
  experiences: ICharacterExperience[],
  requestStates: ExperienceBonusRequestState[],
  onChanged: (experienceId: string | null) => void,
): HTMLElement | null {
  if (requestStates.length === 0) {
    return null;
  }

  const section = document.createElement('section');
  section.className = 'traits-request-section experiences-bonus-request-section';

  const header = document.createElement('div');
  header.className = 'traits-request-header';

  const eyebrow = document.createElement('p');
  eyebrow.className = 'traits-request-eyebrow';
  eyebrow.textContent = 'Pending Experience Bonus';

  const title = document.createElement('h3');
  title.className = 'traits-request-title';
  title.textContent = requestStates.length === 1
    ? formatExperienceBonusRequestTitle(requestStates[0])
    : `${requestStates.length} Experience Bonuses`;

  const copy = document.createElement('p');
  copy.className = 'traits-request-copy';
  copy.textContent = 'Select the existing Experiences required by each request. Only the selected Experiences receive the bonus.';

  header.append(eyebrow, title, copy);
  section.append(header);

  for (const requestState of requestStates) {
    const card = document.createElement('div');
    card.className = 'experiences-bonus-request-card';

    const cardHeader = document.createElement('div');
    cardHeader.className = 'experiences-bonus-request-card-header';

    const cardTitle = document.createElement('p');
    cardTitle.className = 'traits-request-title experiences-bonus-request-card-title';
    cardTitle.textContent = `${formatExperienceBonusRequestTitle(requestState)} · ${formatSignedValue(requestState.bonusAmount)}`;

    const progress = document.createElement('p');
    progress.className = 'traits-request-progress';
    progress.textContent = `${requestState.selectedCount}/${requestState.requiredCount} selected`;

    cardHeader.append(cardTitle, progress);

    const grid = document.createElement('div');
    grid.className = 'experiences-bonus-choice-grid';

    if (experiences.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'traits-request-selection-empty';
      empty.textContent = 'Add an Experience before resolving this bonus.';
      grid.append(empty);
    } else {
      for (const experience of experiences) {
        const selected = requestState.selectedExperienceIds.includes(experience.id);
        const locked = !selected && requestState.selectedCount >= requestState.requiredCount;
        const label = document.createElement('label');
        label.className = 'experiences-bonus-choice';
        label.dataset.selected = String(selected);

        const input = createSharedInput();
        input.type = 'checkbox';
        input.checked = selected;
        input.disabled = locked;
        input.dataset.action = 'toggle-experience-bonus-selection';
        input.dataset.requestId = requestState.request.id;
        input.dataset.experienceId = experience.id;
        input.addEventListener('change', () => {
          managers.experiencesManager.toggleExperienceBonusSelection(
            profileId,
            requestState.request.id,
            experience.id,
          );
          onChanged(null);
        });

        const name = document.createElement('span');
        name.textContent = experience.name;
        label.append(input, name);
        grid.append(label);
      }
    }

    const footer = document.createElement('div');
    footer.className = 'traits-request-footer';

    const status = document.createElement('p');
    status.className = 'traits-request-status';
    status.textContent = requestState.status;

    const applyButton = document.createElement('button');
    applyButton.type = 'button';
    applyButton.className = 'traits-request-apply-button experiences-bonus-apply-button';
    applyButton.dataset.action = 'apply-experience-bonus-request';
    applyButton.dataset.requestId = requestState.request.id;
    applyButton.disabled = !requestState.canApply;
    applyButton.textContent = 'Apply Bonus';
    applyButton.addEventListener('click', () => {
      const contribution = managers.experiencesManager.resolveExperienceBonusRequest(
        profileId,
        requestState.request.id,
      );
      if (contribution) {
        onChanged(null);
      }
    });

    footer.append(status, applyButton);
    card.append(cardHeader, grid, footer);
    section.append(card);
  }

  return section;
}

function createExperienceEditorField(
  labelText: string,
  value: string,
  onInput: (value: string) => void,
  multiline = false,
): HTMLElement {
  const label = document.createElement('label');
  const fieldKey = labelText.toLowerCase();
  label.className = [
    'custom-content-editor-field',
    'experiences-editor-field',
    `experiences-editor-field-${fieldKey}`,
  ].join(' ');
  label.dataset.fieldContainer = fieldKey;

  const labelSpan = document.createElement('span');
  labelSpan.className = 'custom-content-editor-label';
  labelSpan.textContent = labelText;

  const control = multiline
    ? document.createElement('textarea')
    : createSharedInput();
  control.className = 'custom-content-editor-input experiences-editor-input';
  if (multiline) {
    control.classList.add('custom-content-editor-textarea', 'experiences-editor-textarea');
  }
  control.dataset.field = fieldKey;
  control.value = value;
  if (!multiline) {
    (control as HTMLInputElement).type = 'text';
  }
  control.addEventListener('input', () => onInput(control.value));

  label.append(labelSpan, control);
  return label;
}

function getValidationMessage(validation: ExperienceValidationResult, isCleanEdit: boolean): string {
  if (validation.message) {
    return validation.message;
  }

  return isCleanEdit ? 'No changes to save.' : 'Ready.';
}

function getExperienceEditorInitialValues(selectedExperience: ICharacterExperience | null): ExperienceEditorValues {
  return {
    name: selectedExperience?.name ?? '',
    description: selectedExperience?.description ?? '',
  };
}

function isExperienceEditorDirty(
  isEdit: boolean,
  values: ExperienceEditorValues,
  selectedExperience: ICharacterExperience | null,
): boolean {
  return !isEdit
    || values.name !== selectedExperience?.name
    || values.description !== (selectedExperience.description ?? '');
}

function hasExperienceEditorUnsavedInput(values: ExperienceEditorValues): boolean {
  return values.name.trim() !== '' || values.description.trim() !== '';
}

function createExperienceEditorHeading(selectedExperience: ICharacterExperience | null): HTMLElement {
  const isEdit = selectedExperience !== null;
  const headingGroup = document.createElement('div');
  headingGroup.className = 'class-summary-header';

  const eyebrow = document.createElement('p');
  eyebrow.className = 'view-eyebrow traits-detail-eyebrow';
  eyebrow.textContent = isEdit ? 'Editing' : 'Create';

  const title = document.createElement('h3');
  title.className = 'class-detail-heading custom-content-detail-title';
  title.textContent = selectedExperience ? `Edit ${selectedExperience.name}` : 'New Experience';

  headingGroup.append(eyebrow, title);
  return headingGroup;
}

function createExperienceEditorButton(
  action: string,
  label: string,
  danger = false,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = danger
    ? 'secondary-button custom-content-editor-button custom-content-editor-button-danger'
    : 'secondary-button custom-content-editor-button';
  button.dataset.action = action;
  button.textContent = label;
  return button;
}

function createExperienceEditorActions(
  isEdit: boolean,
  onStartCreate: () => void,
): { actions: HTMLElement; newButton: HTMLButtonElement; saveButton: HTMLButtonElement; deleteButton: HTMLButtonElement } {
  const actions = document.createElement('div');
  actions.className = 'custom-content-editor-actions experiences-editor-actions';

  const newButton = createExperienceEditorButton('new-experience', 'New');
  newButton.addEventListener('click', () => {
    if (!newButton.disabled) {
      onStartCreate();
    }
  });

  const saveButton = createExperienceEditorButton('save-experience', 'Save');
  const deleteButton = createExperienceEditorButton('delete-experience', 'Delete', true);
  deleteButton.disabled = !isEdit;

  actions.append(newButton, saveButton, deleteButton);
  return { actions, newButton, saveButton, deleteButton };
}

function createExperienceEditorHeader(
  selectedExperience: ICharacterExperience | null,
  actions: HTMLElement,
): HTMLElement {
  const header = document.createElement('div');
  header.className = 'custom-content-editor-header experiences-editor-header';
  header.append(createExperienceEditorHeading(selectedExperience), actions);
  return header;
}

function refreshExperienceEditorValidation(
  managers: AppManagers,
  profileId: string,
  selectedExperience: ICharacterExperience | null,
  values: ExperienceEditorValues,
  newButton: HTMLButtonElement,
  saveButton: HTMLButtonElement,
  deleteButton: HTMLButtonElement,
  status: HTMLElement,
): ExperienceValidationResult {
  const isEdit = selectedExperience !== null;
  const isDirty = isExperienceEditorDirty(isEdit, values, selectedExperience);

  newButton.disabled = !isEdit && !hasExperienceEditorUnsavedInput(values);
  deleteButton.disabled = !isEdit;

  const validation = managers.experiencesManager.validateExperienceInput(
    { ...values, profileId },
    { excludeId: selectedExperience?.id ?? null },
  );
  const cleanEdit = isEdit && !isDirty;
  saveButton.disabled = !validation.isValid || cleanEdit;
  status.textContent = getValidationMessage(validation, cleanEdit);
  return validation;
}

function saveExperienceEditorValues(
  managers: AppManagers,
  profileId: string,
  selectedExperience: ICharacterExperience | null,
  values: ExperienceEditorValues,
): ICharacterExperience | null {
  return selectedExperience
    ? managers.experiencesManager.updateExperience(selectedExperience.id, { ...values, profileId })
    : managers.experiencesManager.createExperience({ ...values, profileId });
}

function createExperienceEditor(
  managers: AppManagers,
  profileId: string,
  selectedExperience: ICharacterExperience | null,
  onStartCreate: () => void,
  onSaved: () => void,
  onDeleted: () => void,
): HTMLElement {
  const section = document.createElement('section');
  section.className = 'class-summary-section custom-content-detail-section experiences-detail-section experiences-editor-section';

  let values = getExperienceEditorInitialValues(selectedExperience);
  const isEdit = selectedExperience !== null;
  const { actions, newButton, saveButton, deleteButton } = createExperienceEditorActions(isEdit, onStartCreate);
  const header = createExperienceEditorHeader(selectedExperience, actions);

  const status = document.createElement('p');
  status.className = 'class-empty-message experiences-validation-message';

  const refreshValidation = (): ExperienceValidationResult => {
    return refreshExperienceEditorValidation(
      managers,
      profileId,
      selectedExperience,
      values,
      newButton,
      saveButton,
      deleteButton,
      status,
    );
  };

  const setValue = (field: 'name' | 'description', value: string): void => {
    values = {
      ...values,
      [field]: value,
    };
    refreshValidation();
  };

  saveButton.addEventListener('click', () => {
    const validation = refreshValidation();
    if (!validation.isValid || (isEdit && !isExperienceEditorDirty(isEdit, values, selectedExperience))) {
      return;
    }

    try {
      const savedExperience = saveExperienceEditorValues(managers, profileId, selectedExperience, values);
      if (!savedExperience) {
        status.textContent = 'Experience could not be saved.';
        return;
      }
      onSaved();
    } catch (error) {
      status.textContent = error instanceof Error
        ? error.message
        : 'Experience could not be saved.';
    }
  });

  if (selectedExperience) {
    deleteButton.addEventListener('click', () => {
      managers.experiencesManager.deleteExperience(profileId, selectedExperience.id);
      onDeleted();
    });
  }

  const grid = document.createElement('div');
  grid.className = 'custom-content-editor-grid experiences-editor-grid';
  grid.append(
    createExperienceEditorField('Name', values.name, (value) => setValue('name', value)),
    createExperienceEditorField('Description', values.description, (value) => setValue('description', value), true),
  );

  section.append(header, status, grid);
  refreshValidation();
  return section;
}

function findExperienceNameField(container: HTMLElement): HTMLInputElement | null {
  if (container.dataset.field === 'name') {
    return container as HTMLInputElement;
  }
  for (const child of Array.from(container.children)) {
    const field = findExperienceNameField(child as HTMLElement);
    if (field) return field;
  }
  return null;
}

function focusNewExperienceName(localEditor: HTMLElement): void {
  const currentEditor = typeof document.querySelector === 'function'
    ? document.querySelector<HTMLElement>('.experiences-editor-section')
    : null;
  findExperienceNameField(currentEditor ?? localEditor)?.focus({ preventScroll: true });
}

function createExperienceProfileSelector(
  managers: AppManagers,
  profiles: ReturnType<AppManagers['characterManager']['getPlayState']>['profiles'],
  selectedProfileId: string,
  onChange: (profileId: string) => void,
): HTMLElement | null {
  return createProfileSelector({
    profiles,
    selectedProfileId,
    action: 'select-experience-profile',
    getOptionText: (profile) => {
    const counters = managers.experiencesManager.getCounters(profile.id);
    const work = [
      ...(counters.startingRemaining > 0 ? [`${counters.startingRemaining} required`] : []),
      ...(counters.pendingRequests > 0 ? [`${counters.pendingRequests} pending`] : []),
    ];
      return `${getProfileSelectorLabel(profile)}${work.length > 0
      ? ` · ${work.join(' · ')}`
      : ''}`;
    },
    onChange,
  });
}

interface ExperiencesViewContext {
  profiles: ReturnType<AppManagers['characterManager']['getPlayState']>['profiles'];
  selectedProfileId: string;
  counters: ReturnType<AppManagers['experiencesManager']['getCounters']>;
  experiences: ICharacterExperience[];
  bonusRequests: ExperienceBonusRequestState[];
  selectedExperience: ICharacterExperience | null;
}

function readExperiencesViewContext(
  managers: AppManagers,
  sessionState: AppSessionUiState['experiences'],
): ExperiencesViewContext {
  const profiles = managers.characterManager.getPlayState().profiles;
  const primaryProfileId = profiles.find((profile) => profile.kind === 'character')?.id ?? profiles[0]?.id ?? '';
  const selectedProfileId = profiles.some((profile) => profile.id === sessionState.profileId)
    ? sessionState.profileId
    : primaryProfileId;
  if (selectedProfileId !== sessionState.profileId) {
    sessionState.profileId = selectedProfileId;
    sessionState.selectedId = null;
  }
  const experiences = managers.experiencesManager.listExperiences(selectedProfileId);
  return {
    profiles,
    selectedProfileId,
    counters: managers.experiencesManager.getCounters(selectedProfileId),
    experiences,
    bonusRequests: managers.experiencesManager.getPendingExperienceBonusRequests(selectedProfileId),
    selectedExperience: experiences.find((entry) => entry.id === sessionState.selectedId) ?? null,
  };
}

function appendOptional(parent: HTMLElement, child: HTMLElement | null): void {
  if (child) parent.append(child);
}

export function createExperiencesMessage(
  view: AppView,
  managers: AppManagers,
  sessionState: AppSessionUiState['experiences'] = { profileId: 'primary', selectedId: null },
  onSelectedExperienceChange: (experienceId: string | null) => void = () => undefined,
  onExperiencesChanged: (experienceId: string | null) => void = () => undefined,
  onSelectedProfileChange: (profileId: string) => void = () => undefined,
): HTMLElement {
  const {
    profiles,
    selectedProfileId,
    counters,
    experiences,
    bonusRequests,
    selectedExperience,
  } = readExperiencesViewContext(managers, sessionState);

  const wrapper = document.createElement('section');
  wrapper.className = 'view-card custom-content-card experiences-card';

  const intro = document.createElement('div');
  intro.className = 'class-intro';

  const eyebrow = document.createElement('p');
  eyebrow.className = 'view-eyebrow';
  eyebrow.textContent = 'Character-authored build';

  const title = document.createElement('h2');
  title.className = 'view-title';
  title.textContent = view.title;

  const description = document.createElement('p');
  description.className = 'view-description custom-content-description';
  description.textContent = 'Add and maintain character Experiences. Level-up Experience capacity is included automatically.';

  intro.append(eyebrow, title, description);
  const profileSelector = createExperienceProfileSelector(
    managers,
    profiles,
    selectedProfileId,
    (profileId) => {
      sessionState.profileId = profileId;
      sessionState.selectedId = null;
      onSelectedExperienceChange(null);
      onSelectedProfileChange(profileId);
    },
  );
  appendOptional(intro, profileSelector);

  const summary = document.createElement('div');
  summary.className = 'domain-cards-summary experiences-summary';
  summary.append(
    createExperienceCounter(
      'Experiences Added',
      String(counters.addedCount),
    ),
    createExperienceCounter('Experiences Allowed', String(counters.allowedCount)),
    createExperienceCounter(
      'Starting Experiences',
      counters.startingRemaining > 0 ? `${counters.startingRemaining} required` : 'Complete',
    ),
    createExperienceCounter('Pending Requests', String(counters.pendingRequests)),
  );

  const layout = document.createElement('div');
  layout.className = 'traits-layout custom-content-layout experiences-layout';

  const tablePane = document.createElement('div');
  tablePane.className = 'traits-table-pane custom-content-table-pane experiences-table-pane';
  tablePane.append(intro, summary);

  const tableSection = document.createElement('section');
  tableSection.className = 'equipment-section custom-content-section experiences-section';
  markBuildCompletionTarget(tableSection, [
    'experiences.starting-experiences',
    'experiences.pending-grants',
  ]);

  const sectionHeader = document.createElement('div');
  sectionHeader.className = 'equipment-section-header equipment-section-header-catalog';

  const heading = document.createElement('h3');
  heading.className = 'class-summary-heading';
  heading.textContent = 'Experiences';

  sectionHeader.append(heading);
  const pendingBonusPanel = createExperienceBonusRequestPanel(
    managers,
    selectedProfileId,
    experiences,
    bonusRequests,
    onExperiencesChanged,
  );
  const detailsPane = document.createElement('div');
  detailsPane.className = 'traits-details-pane custom-content-details-pane experiences-details-pane experiences-editor-scroll-pane';
  let startCreate: () => void;
  let handleSaved: () => void;
  const renderEditor = (): HTMLElement => {
    const currentExperience = managers.experiencesManager
      .listExperiences(selectedProfileId)
      .find((entry) => entry.id === sessionState.selectedId) ?? null;
    const editor = createExperienceEditor(
      managers,
      selectedProfileId,
      currentExperience,
      startCreate,
      handleSaved,
      () => onExperiencesChanged(null),
    );
    detailsPane.replaceChildren(editor);
    return editor;
  };
  startCreate = () => {
    sessionState.selectedId = null;
    onSelectedExperienceChange(null);
    renderEditor();
  };
  handleSaved = () => {
    sessionState.selectedId = null;
    onSelectedExperienceChange(null);
    const editor = renderEditor();
    onExperiencesChanged(null);
    focusNewExperienceName(editor);
  };

  tableSection.append(sectionHeader);
  appendOptional(tableSection, pendingBonusPanel);
  tableSection.append(createExperienceTable(
    managers,
    selectedProfileId,
    experiences,
    selectedExperience?.id ?? null,
    (experienceId) => {
      sessionState.selectedId = experienceId;
      onSelectedExperienceChange(experienceId);
    },
    renderEditor,
  ));
  tablePane.append(tableSection);

  detailsPane.append(createExperienceEditor(
    managers,
    selectedProfileId,
    selectedExperience,
    startCreate,
    handleSaved,
    () => onExperiencesChanged(null),
  ));

  layout.append(tablePane, detailsPane);
  wrapper.append(layout);

  return wrapper;
}
