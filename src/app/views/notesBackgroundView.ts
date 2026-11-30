import type {
  AppManagers,
  AppSessionUiState,
  AppView,
  ClassPackReadModelPrompt,
  ICharacterNotesBackgroundAnswer,
  ICharacterNotesConnection,
  IProfileNotesState,
  ICharacterPortraitMetadata,
  ICharacterSessionNote,
} from '../types';

import {
  getSelectedBackgroundPrompts,
  getSelectedClassConnectionPrompts,
  getSelectedClassName,
} from '../packReadModels';
import { PORTRAIT_UPLOAD_ACCEPT, preparePortraitForStorage, readPortraitFailureMessage } from '../notesPortrait';
import {
  createDirtyStateController,
  createSharedInput,
} from './shared';
import { createProfileSelector, getProfileSelectorLabel } from './profileSelector';

const DESCRIPTION_SOFT_LIMIT = 2000;
const FREEFORM_SOFT_LIMIT = 5000;
const ROW_TEXT_SOFT_LIMIT = 1000;
const SESSION_NOTE_PREVIEW_LIMIT = 40;

type TextControl = HTMLInputElement | HTMLTextAreaElement;

interface DescriptionDraft {
  section: HTMLElement;
  textarea: HTMLTextAreaElement;
  note: HTMLElement;
  baseline: string;
}

interface BackgroundPromptDraft {
  prompt: ClassPackReadModelPrompt;
  textarea: HTMLTextAreaElement;
  savedId?: string;
  baseline: string;
}

interface BackgroundPromptDraftGroup {
  section: HTMLElement;
  controls: BackgroundPromptDraft[];
}

interface ConnectionPromptDraft {
  prompt: ClassPackReadModelPrompt;
  name: HTMLInputElement;
  description: HTMLTextAreaElement;
  savedId?: string;
  baselineName: string;
  baselineDescription: string;
}

interface ConnectionPromptDraftGroup {
  section: HTMLElement;
  controls: ConnectionPromptDraft[];
}

interface CharacterSetupDraft {
  description: DescriptionDraft;
  background: BackgroundPromptDraftGroup;
  connections: ConnectionPromptDraftGroup;
}

export function createNotesBackgroundMessage(
  view: AppView,
  managers: AppManagers,
  sessionState: AppSessionUiState['notes'] = { profileId: '' },
  onSelectedProfileChange: (profileId: string) => void = () => undefined,
): HTMLElement {
  const profiles = managers.characterManager.getPlayState().profiles;
  const primaryProfile = profiles.find((profile) => profile.kind === 'character') ?? profiles[0];
  const selectedProfile = profiles.find((profile) => profile.id === sessionState.profileId) ?? primaryProfile;
  if (!selectedProfile) throw new Error('Notes / Background requires an eligible character profile.');
  sessionState.profileId = selectedProfile.id;
  const profileId = selectedProfile.id;
  const notes = managers.notesManager.getNotes(profileId);
  const selectedClassId = readSelectedClassId(managers);
  const classCatalog = managers.packManager.getClassPackReadModel();
  const selectedClassName = getSelectedClassName(classCatalog, selectedClassId);
  const wrapper = document.createElement('section');
  wrapper.className = 'view-card notes-background-card';

  const sections = document.createElement('div');
  sections.className = 'notes-layout';
  if (selectedProfile.kind === 'character') {
    sections.append(createCharacterSetupPanel(
      managers,
      profileId,
      selectedClassName,
      getSelectedBackgroundPrompts(classCatalog, selectedClassId, managers.packManager.getHeritagePackReadModel(),
        managers.heritageManager.getSelectedTransformationId()),
      getSelectedClassConnectionPrompts(classCatalog, selectedClassId),
      notes,
    ), createOngoingPlayPanel(managers, profileId, notes));
  } else {
    sections.append(createAttachedProfilePanel(managers, profileId, notes));
  }

  const profileSelector = createProfileSelector({
    profiles,
    selectedProfileId: profileId,
    action: 'select-notes-profile',
    getOptionText: getProfileSelectorLabel,
    onChange: (nextProfileId) => {
      sessionState.profileId = nextProfileId;
      onSelectedProfileChange(nextProfileId);
    },
  });
  wrapper.append(createNotesIntro(view, managers, profileSelector, selectedProfile.kind === 'character'), sections);
  return wrapper;
}

function createCharacterSetupPanel(
  managers: AppManagers,
  profileId: string,
  selectedClassName: string | null,
  backgroundPrompts: ClassPackReadModelPrompt[],
  connectionPrompts: ClassPackReadModelPrompt[],
  notes: IProfileNotesState,
): HTMLElement {
  const panel = createNotesPanel('Character Setup', 'notes-character-setup-panel');
  const draft: CharacterSetupDraft = {
    description: createDescriptionSection(notes.description),
    background: createBackgroundAnswersSection(
      selectedClassName,
      backgroundPrompts,
      notes.backgroundAnswers,
    ),
    connections: createConnectionsSection(
      selectedClassName,
      connectionPrompts,
      notes.connections,
    ),
  };

  panel.append(
    createCharacterSetupActions(managers, profileId, draft),
    createPortraitSection(managers, profileId),
    draft.description.section,
    draft.background.section,
    draft.connections.section,
  );
  return panel;
}

function createAttachedProfilePanel(
  managers: AppManagers,
  profileId: string,
  notes: IProfileNotesState,
): HTMLElement {
  const panel = createNotesPanel('Profile', 'notes-character-setup-panel');
  const description = createDescriptionSection(notes.description);
  panel.append(
    createPortraitSection(managers, profileId),
    description.section,
    createDescriptionActions(managers, profileId, description),
  );
  return panel;
}

function createOngoingPlayPanel(
  managers: AppManagers,
  profileId: string,
  notes: IProfileNotesState,
): HTMLElement {
  const panel = createNotesPanel('Ongoing Play', 'notes-ongoing-play-panel');
  panel.append(
    createFreeformSection(managers, profileId, notes.freeform),
    createSessionNotesSection(managers, profileId, notes.sessionNotes),
  );
  return panel;
}

function createNotesPanel(titleText: string, className: string): HTMLElement {
  const panel = document.createElement('div');
  panel.className = `notes-panel ${className}`;

  const title = document.createElement('h3');
  title.className = 'notes-panel-title';
  title.textContent = titleText;

  panel.append(title);
  return panel;
}

function createNotesIntro(
  view: AppView,
  managers: AppManagers,
  profileSelector: HTMLElement | null,
  showCharacterContext: boolean,
): HTMLElement {
  const intro = document.createElement('div');
  intro.className = 'notes-intro';

  const eyebrow = document.createElement('p');
  eyebrow.className = 'view-eyebrow';
  eyebrow.textContent = 'Character reference';

  const title = document.createElement('h2');
  title.className = 'view-title';
  title.textContent = view.title;

  const body = document.createElement('p');
  body.className = 'view-description';
  body.textContent = view.description;

  const characterName = document.createElement('p');
  characterName.className = 'notes-character-context';
  characterName.textContent = `Character: ${readCharacterName(managers)}`;

  const titleBlock = document.createElement('div');
  titleBlock.append(eyebrow, title, body, ...(profileSelector ? [profileSelector] : []));
  intro.append(titleBlock, ...(showCharacterContext ? [characterName] : []));
  return intro;
}

function readCharacterName(managers: AppManagers): string {
  const snapshot = managers.settingsManager.getSnapshot();
  const { metadata } = snapshot.character.document;
  return metadata['name'] || 'Untitled character';
}

function createNotesSection(titleText: string, className?: string): HTMLElement {
  const section = document.createElement('section');
  section.className = className ? `notes-section ${className}` : 'notes-section';

  const title = document.createElement('h3');
  title.className = 'notes-section-title';
  title.textContent = titleText;
  section.append(title);
  return section;
}

function createPortraitSection(managers: AppManagers, profileId: string): HTMLElement {
  const section = createNotesSection('Portrait', 'notes-portrait-section');
  const preview = document.createElement('div');
  preview.className = 'notes-portrait-preview';

  const portrait = managers.notesManager.getNotes(profileId).portrait;
  renderPortraitPreview(preview, portrait);
  section.append(preview, createPortraitActions(managers, profileId, preview, Boolean(portrait)));
  return section;
}

function renderPortraitPreview(
  preview: HTMLElement,
  portrait: ICharacterPortraitMetadata | null,
): void {
  if (portrait) {
    const image = document.createElement('img');
    image.className = 'notes-portrait-preview-image';
    image.setAttribute('src', portrait.dataUrl);
    image.setAttribute('alt', 'Character portrait');
    preview.replaceChildren(image);
    return;
  } else {
    const empty = document.createElement('span');
    empty.className = 'notes-portrait-empty';
    empty.textContent = 'No portrait';
    preview.replaceChildren(empty);
  }
}

function createPortraitActions(
  managers: AppManagers,
  profileId: string,
  preview: HTMLElement,
  initialHasPortrait: boolean,
): HTMLElement {
  const actions = document.createElement('div');
  actions.className = 'notes-action-row';
  let hasPortrait = initialHasPortrait;

  const fileInput = createSharedInput();
  fileInput.type = 'file';
  fileInput.accept = PORTRAIT_UPLOAD_ACCEPT;
  fileInput.hidden = true;

  const uploadButton = createNotesButton(hasPortrait ? 'Replace Portrait' : 'Add Portrait', hasPortrait ? 'replace-portrait' : 'add-portrait');
  const removeButton = createNotesButton('Remove', 'remove-portrait');
  removeButton.disabled = !hasPortrait;
  const message = createPortraitMessage();

  uploadButton.addEventListener('click', () => {
    fileInput.click();
  });
  fileInput.addEventListener('change', async () => {
    await uploadPortraitFromInput(fileInput, managers, profileId, preview, uploadButton, removeButton, message);
    hasPortrait = managers.notesManager.getNotes(profileId).portrait !== null;
    updatePortraitActionLabels(uploadButton, hasPortrait);
    removeButton.disabled = !hasPortrait;
  });
  preview.addEventListener('dragover', (event) => {
    event.preventDefault();
    preview.classList.add('notes-portrait-preview-dragging');
  });
  preview.addEventListener('dragleave', () => {
    preview.classList.remove('notes-portrait-preview-dragging');
  });
  preview.addEventListener('drop', async (event) => {
    await uploadPortraitFromDrop(event, managers, profileId, preview, uploadButton, removeButton, message);
    hasPortrait = managers.notesManager.getNotes(profileId).portrait !== null;
    updatePortraitActionLabels(uploadButton, hasPortrait);
    removeButton.disabled = !hasPortrait;
  });
  removeButton.addEventListener('click', () => {
    managers.notesManager.removePortrait(profileId);
    hasPortrait = false;
    renderPortraitPreview(preview, null);
    updatePortraitActionLabels(uploadButton, hasPortrait);
    removeButton.disabled = true;
    message.textContent = '';
  });

  actions.append(uploadButton, removeButton, fileInput, message);
  return actions;
}

function createPortraitMessage(): HTMLElement {
  const message = document.createElement('p');
  message.className = 'notes-portrait-message';
  message.setAttribute('role', 'status');
  return message;
}

async function uploadPortraitFromInput(
  fileInput: HTMLInputElement,
  managers: AppManagers,
  profileId: string,
  preview: HTMLElement,
  uploadButton: HTMLButtonElement,
  removeButton: HTMLButtonElement,
  message: HTMLElement,
): Promise<void> {
  await uploadPortraitFile(readFirstPortraitFile(fileInput.files), managers, profileId, preview, uploadButton, removeButton, message);
  fileInput.value = '';
}

async function uploadPortraitFromDrop(
  event: DragEvent,
  managers: AppManagers,
  profileId: string,
  preview: HTMLElement,
  uploadButton: HTMLButtonElement,
  removeButton: HTMLButtonElement,
  message: HTMLElement,
): Promise<void> {
  event.preventDefault();
  preview.classList.remove('notes-portrait-preview-dragging');
  await uploadPortraitFile(readFirstPortraitFile(event.dataTransfer?.files ?? null), managers, profileId, preview, uploadButton, removeButton, message);
}

function readFirstPortraitFile(files: FileList | File[] | null): File | null {
  return Array.from(files ?? [])[0] ?? null;
}

async function uploadPortraitFile(
  file: File | null,
  managers: AppManagers,
  profileId: string,
  preview: HTMLElement,
  uploadButton: HTMLButtonElement,
  removeButton: HTMLButtonElement,
  message: HTMLElement,
): Promise<void> {
  if (!file) {
    return;
  }

  setPortraitUploadBusy(uploadButton, true);
  message.textContent = '';

  try {
    const portrait = await preparePortraitForStorage(file);
    const notes = managers.notesManager.setPortrait(profileId, portrait);
    renderPortraitPreview(preview, notes.portrait);
    removeButton.disabled = false;
  } catch (error) {
    message.textContent = readPortraitFailureMessage(error);
  } finally {
    setPortraitUploadBusy(uploadButton, false);
  }
}

function setPortraitUploadBusy(uploadButton: HTMLButtonElement, busy: boolean): void {
  uploadButton.disabled = busy;
  uploadButton.textContent = busy ? 'Processing...' : uploadButton.textContent;
}

function updatePortraitActionLabels(uploadButton: HTMLButtonElement, hasPortrait: boolean): void {
  uploadButton.textContent = hasPortrait ? 'Replace Portrait' : 'Add Portrait';
  uploadButton.dataset.action = hasPortrait ? 'replace-portrait' : 'add-portrait';
}

function createDescriptionSection(description: string): DescriptionDraft {
  const section = createNotesSection('Character Description');
  const textarea = createNotesTextarea('description', 'Character description', description, 4);
  const note = createSoftLimitNote(description, DESCRIPTION_SOFT_LIMIT);
  section.append(textarea, note);
  return {
    section,
    textarea,
    note,
    baseline: description,
  };
}

function createFreeformSection(managers: AppManagers, profileId: string, freeform: string): HTMLElement {
  const section = createNotesSection('Reminders / Scratchpad');
  const textarea = createNotesTextarea('freeform', 'Reminders and scratchpad', freeform, 5);
  const note = createSoftLimitNote(freeform, FREEFORM_SOFT_LIMIT);
  section.append(textarea, note, createTextSaveDiscardAction(
    'save-freeform',
    'discard-freeform',
    textarea,
    () => managers.notesManager.setFreeform(profileId, textarea.value),
    () => managers.notesManager.getNotes(profileId).freeform,
    note,
    FREEFORM_SOFT_LIMIT,
  ));
  return section;
}

function createSessionNotesSection(
  managers: AppManagers,
  profileId: string,
  sessionNotes: ICharacterSessionNote[],
): HTMLElement {
  const section = createNotesSection('Session Notes', 'notes-session-notes-section');
  let orderedNotes = sortSessionNotesNewestFirst(sessionNotes);
  let selectedId: string | null = orderedNotes[0]?.id ?? null;
  let selectedText: HTMLTextAreaElement | null = null;
  let fieldNote: HTMLElement | null = null;
  let textBaseline = findSessionNote(orderedNotes, selectedId)?.text ?? '';

  const list = document.createElement('div');
  list.className = 'notes-session-note-list';
  list.setAttribute('aria-label', 'Session notes');

  const editor = document.createElement('div');
  editor.className = 'notes-session-note-editor';

  const addButton = createNotesButton('Add', 'add-session-note');
  const saveButton = createNotesButton('Save', 'save-selected-session-note');
  const deleteButton = createNotesButton('Delete', 'delete-selected-session-note');

  const render = () => {
    const selectedNote = findSessionNote(orderedNotes, selectedId);
    selectedId = selectedNote?.id ?? null;
    textBaseline = selectedNote?.text ?? '';
    list.replaceChildren(createSessionNotesHeader(), ...orderedNotes.map((note) => (
      createSessionNoteListRow(note, note.id === selectedId, () => {
        selectedId = note.id;
        render();
      })
    )));
    selectedText = null;
    fieldNote = null;
    editor.replaceChildren(createSelectedSessionNoteEditor(selectedNote, (textarea, note) => {
      selectedText = textarea;
      fieldNote = note;
      bindInputUpdates([textarea], updateActions);
    }));
    updateActions();
  };

  const updateNotes = (notes: ICharacterSessionNote[], nextSelectedId: string | null) => {
    orderedNotes = sortSessionNotesNewestFirst(notes);
    selectedId = nextSelectedId;
    render();
  };

  addButton.addEventListener('click', () => {
    const previousIds = new Set(orderedNotes.map((note) => note.id));
    const nextNotes = managers.notesManager.addSessionNote(profileId, '').sessionNotes;
    updateNotes(nextNotes, findAddedSessionNoteId(nextNotes, previousIds));
  });
  saveButton.addEventListener('click', () => {
    const selectedNote = findSessionNote(orderedNotes, selectedId);
    if (selectedNote && selectedText) {
      updateNotes(
        managers.notesManager.editSessionNote(profileId, selectedNote.id, selectedText.value).sessionNotes,
        selectedNote.id,
      );
    }
  });
  deleteButton.addEventListener('click', () => {
    const selectedNote = findSessionNote(orderedNotes, selectedId);
    if (selectedNote) {
      const nextNotes = managers.notesManager.deleteSessionNote(profileId, selectedNote.id).sessionNotes;
      updateNotes(nextNotes, sortSessionNotesNewestFirst(nextNotes)[0]?.id ?? null);
    }
  });

  const updateActions = () => {
    const selectedNote = findSessionNote(orderedNotes, selectedId);
    const dirty = Boolean(selectedNote && selectedText && selectedText.value !== textBaseline);
    saveButton.disabled = !dirty;
    deleteButton.disabled = !selectedNote;
    updateDirtyClass(saveButton, dirty);
    if (fieldNote && selectedText) {
      fieldNote.textContent = getSoftLimitText(selectedText.value, ROW_TEXT_SOFT_LIMIT);
    }
  };

  const layout = document.createElement('div');
  layout.className = 'notes-session-note-master-detail';
  layout.append(list, editor);
  section.append(createActionRow(addButton, saveButton, deleteButton), layout);
  render();
  return section;
}

function readSelectedClassId(managers: AppManagers): string | undefined {
  return managers.classManager.getSnapshot().primary.classId;
}

function createBackgroundAnswersSection(
  selectedClassName: string | null,
  prompts: ClassPackReadModelPrompt[],
  answers: ICharacterNotesBackgroundAnswer[],
): BackgroundPromptDraftGroup {
  const section = createNotesSection('Background Questions');
  const list = createRowsList(readPromptUnavailableMessage(selectedClassName, 'background'));
  const controls = prompts.map((prompt) => createBackgroundPromptRow(prompt, answers));
  replaceRowsWhenPresent(list, controls.map((control) => control.row));
  section.append(list);
  return {
    section,
    controls,
  };
}

function createConnectionsSection(
  selectedClassName: string | null,
  prompts: ClassPackReadModelPrompt[],
  connections: ICharacterNotesConnection[],
): ConnectionPromptDraftGroup {
  const section = createNotesSection('PC Connections');
  const list = createRowsList(readPromptUnavailableMessage(selectedClassName, 'connection'));
  const controls = prompts.map((prompt) => createConnectionPromptRow(prompt, connections));
  replaceRowsWhenPresent(list, controls.map((control) => control.row));
  section.append(list);
  return {
    section,
    controls,
  };
}

function readPromptUnavailableMessage(
  selectedClassName: string | null,
  promptKind: 'background' | 'connection',
): string {
  if (!selectedClassName) {
    return `Select a class from a loaded pack to answer ${promptKind} prompts.`;
  }

  return `No ${promptKind} prompt metadata is available for ${selectedClassName}.`;
}

function replaceRowsWhenPresent(list: HTMLElement, rows: HTMLElement[]): void {
  if (rows.length > 0) {
    list.replaceChildren(...rows);
  }
}

function createRowsList(emptyMessage: string): HTMLElement {
  const list = document.createElement('div');
  list.className = 'notes-row-list';

  const empty = document.createElement('p');
  empty.className = 'notes-empty-message';
  empty.textContent = emptyMessage;
  list.append(empty);
  return list;
}

function createBackgroundPromptRow(
  prompt: ClassPackReadModelPrompt,
  answers: ICharacterNotesBackgroundAnswer[],
): BackgroundPromptDraft & { row: HTMLElement } {
  const answer = findBackgroundAnswerForPrompt(answers, prompt.text);
  const row = createNotesRow(`background-prompt:${prompt.id}`);
  const promptText = createPromptText(prompt.text);
  const response = createNotesTextarea(`background-prompt:${prompt.id}:answer`, 'Answer', answer?.answer ?? '', 2);
  if (prompt.sourceLabel) {
    const source = createPromptText(prompt.sourceLabel);
    row.append(source);
  }
  row.append(promptText, response);
  return {
    row,
    prompt,
    textarea: response,
    savedId: answer?.id,
    baseline: answer?.answer ?? '',
  };
}

function createConnectionPromptRow(
  prompt: ClassPackReadModelPrompt,
  connections: ICharacterNotesConnection[],
): ConnectionPromptDraft & { row: HTMLElement } {
  const connection = findConnectionForPrompt(connections, prompt.text);
  const row = createNotesRow(`connection-prompt:${prompt.id}`);
  const promptText = createPromptText(prompt.text);
  const name = createNotesInput(`connection-prompt:${prompt.id}:characterName`, 'Character', connection?.characterName ?? '');
  const description = createNotesTextarea(`connection-prompt:${prompt.id}:description`, 'Connection notes', connection?.description ?? '', 2);
  row.append(promptText, name, description);
  return {
    row,
    prompt,
    name,
    description,
    savedId: connection?.id,
    baselineName: connection?.characterName ?? '',
    baselineDescription: connection?.description ?? '',
  };
}

function createPromptText(text: string): HTMLElement {
  const prompt = document.createElement('p');
  prompt.className = 'notes-prompt-text';
  prompt.textContent = text;
  return prompt;
}

function findBackgroundAnswerForPrompt(
  answers: ICharacterNotesBackgroundAnswer[],
  prompt: string,
): ICharacterNotesBackgroundAnswer | null {
  return answers.find((answer) => answer.prompt === prompt) ?? null;
}

function findConnectionForPrompt(
  connections: ICharacterNotesConnection[],
  prompt: string,
): ICharacterNotesConnection | null {
  return connections.find((connection) => connection.prompt === prompt) ?? null;
}

function createSessionNotesHeader(): HTMLElement {
  const header = document.createElement('div');
  header.className = 'notes-session-note-list-header';

  const date = document.createElement('p');
  date.textContent = 'Created';

  const preview = document.createElement('p');
  preview.textContent = 'Preview';

  header.append(date, preview);
  return header;
}

function createSessionNoteListRow(
  sessionNote: ICharacterSessionNote,
  selected: boolean,
  select: () => void,
): HTMLElement {
  const row = document.createElement('button');
  row.type = 'button';
  row.className = selected
    ? 'notes-session-note-row notes-session-note-row-selected'
    : 'notes-session-note-row';
  row.dataset.sessionNoteId = sessionNote.id;
  row.dataset.selected = String(selected);
  row.setAttribute('aria-pressed', String(selected));

  const date = document.createElement('span');
  date.className = 'notes-session-note-date';
  date.textContent = formatSessionNoteDate(sessionNote.createdAt);

  const preview = document.createElement('span');
  preview.className = 'notes-session-note-preview';
  preview.textContent = formatSessionNotePreview(sessionNote.text);

  row.append(date, preview);
  row.addEventListener('click', select);
  return row;
}

function createSelectedSessionNoteEditor(
  sessionNote: ICharacterSessionNote | null,
  bindEditor: (textarea: HTMLTextAreaElement, note: HTMLElement) => void,
): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.className = 'notes-session-note-editor-content';

  if (!sessionNote) {
    const empty = document.createElement('p');
    empty.className = 'notes-empty-message';
    empty.textContent = 'Select or add a session note to edit it.';
    wrapper.append(empty);
    return wrapper;
  }

  const date = document.createElement('p');
  date.className = 'notes-session-note-editor-date';
  date.textContent = `Created ${formatSessionNoteDate(sessionNote.createdAt)}`;

  const textarea = createNotesTextarea('selected-session-note:text', 'Selected session note', sessionNote.text, 6);
  const note = createSoftLimitNote(sessionNote.text, ROW_TEXT_SOFT_LIMIT);
  bindEditor(textarea, note);
  wrapper.append(date, textarea, note);
  return wrapper;
}

function sortSessionNotesNewestFirst(sessionNotes: ICharacterSessionNote[]): ICharacterSessionNote[] {
  return [...sessionNotes].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

function findSessionNote(
  sessionNotes: ICharacterSessionNote[],
  id: string | null,
): ICharacterSessionNote | null {
  return sessionNotes.find((note) => note.id === id) ?? null;
}

function findAddedSessionNoteId(
  sessionNotes: ICharacterSessionNote[],
  previousIds: Set<string>,
): string | null {
  return sessionNotes.find((note) => !previousIds.has(note.id))?.id ?? null;
}

function formatSessionNoteDate(createdAt: string): string {
  return createdAt.slice(0, 10);
}

function formatSessionNotePreview(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) {
    return 'Empty note';
  }

  if (trimmed.length <= SESSION_NOTE_PREVIEW_LIMIT) {
    return trimmed;
  }

  return `${trimmed.slice(0, SESSION_NOTE_PREVIEW_LIMIT - 3).trimEnd()}...`;
}

function createNotesRow(entryId: string): HTMLElement {
  const row = document.createElement('div');
  row.className = 'notes-edit-row';
  row.dataset.entryId = entryId;
  return row;
}

function createNotesInput(field: string, labelText: string, value: string): HTMLInputElement {
  const input = createSharedInput();
  input.className = 'notes-text-input';
  input.type = 'text';
  input.value = value;
  input.placeholder = labelText;
  input.dataset.field = field;
  input.setAttribute('aria-label', labelText);
  return input;
}

function createNotesTextarea(
  field: string,
  labelText: string,
  value: string,
  rows: number,
): HTMLTextAreaElement {
  const textarea = document.createElement('textarea');
  textarea.className = 'notes-textarea';
  textarea.value = value;
  textarea.rows = rows;
  textarea.placeholder = labelText;
  textarea.dataset.field = field;
  textarea.setAttribute('aria-label', labelText);
  return textarea;
}

function createNotesButton(label: string, action: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary-button notes-button';
  button.dataset.action = action;
  button.textContent = label;
  return button;
}

function createCharacterSetupActions(
  managers: AppManagers,
  profileId: string,
  draft: CharacterSetupDraft,
): HTMLElement {
  const saveButton = createNotesButton('Save Background', 'save-background');
  const discardButton = createNotesButton('Discard', 'discard-background');
  const update = () => updateCharacterSetupActions(draft, saveButton, discardButton);

  bindInputUpdates(readCharacterSetupControls(draft), update);
  saveButton.addEventListener('click', () => {
    applyCharacterSetupSave(managers, profileId, draft);
    update();
  });
  discardButton.addEventListener('click', () => {
    applyCharacterSetupManagerState(draft, managers.notesManager.getNotes(profileId));
    update();
  });

  update();
  return createActionRow(saveButton, discardButton);
}

function createDescriptionActions(
  managers: AppManagers,
  profileId: string,
  draft: DescriptionDraft,
): HTMLElement {
  return createTextSaveDiscardAction(
    'save-description',
    'discard-description',
    draft.textarea,
    () => managers.notesManager.setDescription(profileId, draft.textarea.value),
    () => managers.notesManager.getNotes(profileId).description,
    draft.note,
    DESCRIPTION_SOFT_LIMIT,
  );
}

function readCharacterSetupControls(draft: CharacterSetupDraft): TextControl[] {
  return [
    draft.description.textarea,
    ...draft.background.controls.map((control) => control.textarea),
    ...draft.connections.controls.flatMap((control) => [control.name, control.description]),
  ];
}

function updateCharacterSetupActions(
  draft: CharacterSetupDraft,
  saveButton: HTMLButtonElement,
  discardButton: HTMLButtonElement,
): void {
  const dirty = isCharacterSetupDirty(draft);
  draft.description.note.textContent = getSoftLimitText(draft.description.textarea.value, DESCRIPTION_SOFT_LIMIT);
  saveButton.disabled = !dirty;
  discardButton.disabled = !dirty;
  updateDirtyClass(saveButton, dirty);
}

function isCharacterSetupDirty(draft: CharacterSetupDraft): boolean {
  return draft.description.textarea.value !== draft.description.baseline
    || draft.background.controls.some(isBackgroundPromptDirty)
    || draft.connections.controls.some(isConnectionPromptDirty);
}

function isBackgroundPromptDirty(control: BackgroundPromptDraft): boolean {
  return control.textarea.value !== control.baseline;
}

function isConnectionPromptDirty(control: ConnectionPromptDraft): boolean {
  return control.name.value !== control.baselineName
    || control.description.value !== control.baselineDescription;
}

function applyCharacterSetupSave(
  managers: AppManagers,
  profileId: string,
  draft: CharacterSetupDraft,
): void {
  let notes = managers.notesManager.getNotes(profileId);

  if (draft.description.textarea.value !== draft.description.baseline) {
    notes = managers.notesManager.setDescription(profileId, draft.description.textarea.value);
  }

  for (const control of draft.background.controls) {
    notes = saveBackgroundPromptDraft(managers, profileId, notes, control);
  }

  for (const control of draft.connections.controls) {
    notes = saveConnectionPromptDraft(managers, profileId, notes, control);
  }

  applyCharacterSetupManagerState(draft, notes);
}

function saveBackgroundPromptDraft(
  managers: AppManagers,
  profileId: string,
  notes: IProfileNotesState,
  control: BackgroundPromptDraft,
): IProfileNotesState {
  if (!isBackgroundPromptDirty(control)) {
    return notes;
  }

  return managers.notesManager.upsertBackgroundAnswer(profileId, {
    id: control.savedId,
    prompt: control.prompt.text,
    answer: control.textarea.value,
  });
}

function saveConnectionPromptDraft(
  managers: AppManagers,
  profileId: string,
  notes: IProfileNotesState,
  control: ConnectionPromptDraft,
): IProfileNotesState {
  if (!isConnectionPromptDirty(control)) {
    return notes;
  }

  return managers.notesManager.upsertConnection(profileId, {
    id: control.savedId,
    characterName: control.name.value,
    prompt: control.prompt.text,
    description: control.description.value,
  });
}

function applyCharacterSetupManagerState(
  draft: CharacterSetupDraft,
  notes: IProfileNotesState,
): void {
  draft.description.textarea.value = notes.description;
  draft.description.baseline = notes.description;

  for (const control of draft.background.controls) {
    applyBackgroundPromptManagerState(control, notes.backgroundAnswers);
  }

  for (const control of draft.connections.controls) {
    applyConnectionPromptManagerState(control, notes.connections);
  }
}

function applyBackgroundPromptManagerState(
  control: BackgroundPromptDraft,
  answers: ICharacterNotesBackgroundAnswer[],
): void {
  const answer = findBackgroundAnswerForPrompt(answers, control.prompt.text);
  control.savedId = answer?.id;
  control.textarea.value = answer?.answer ?? '';
  control.baseline = control.textarea.value;
}

function applyConnectionPromptManagerState(
  control: ConnectionPromptDraft,
  connections: ICharacterNotesConnection[],
): void {
  const connection = findConnectionForPrompt(connections, control.prompt.text);
  control.savedId = connection?.id;
  control.name.value = connection?.characterName ?? '';
  control.description.value = connection?.description ?? '';
  control.baselineName = control.name.value;
  control.baselineDescription = control.description.value;
}

function createTextSaveDiscardAction(
  saveAction: string,
  discardAction: string,
  control: TextControl,
  save: () => void,
  readManagerValue: () => string,
  note: HTMLElement,
  softLimit: number,
): HTMLElement {
  const saveButton = createNotesButton('Save', saveAction);
  const discardButton = createNotesButton('Discard', discardAction);
  const baseline = { value: readManagerValue() };
  const isDirty = () => control.value !== baseline.value;
  const updateNote = () => {
    note.textContent = getSoftLimitText(control.value, softLimit);
  };
  const controller = createDirtyStateController(saveButton, {
    dirtyClassName: 'notes-save-button-dirty',
    isDirty,
    isDisabled: () => !isDirty(),
  });
  const update = () => {
    updateNote();
    controller.update();
    discardButton.disabled = !isDirty();
  };

  bindInputUpdates([control], update);
  saveButton.addEventListener('click', () => {
    save();
    baseline.value = readManagerValue();
    update();
  });
  discardButton.addEventListener('click', () => {
    baseline.value = readManagerValue();
    control.value = baseline.value;
    update();
  });

  update();
  return createActionRow(saveButton, discardButton);
}

function createActionRow(...buttons: HTMLButtonElement[]): HTMLElement {
  const row = document.createElement('div');
  row.className = 'notes-action-row';
  row.append(...buttons);
  return row;
}

function bindInputUpdates(controls: TextControl[], update: () => void): void {
  for (const control of controls) {
    control.addEventListener('input', update);
  }
}

function updateDirtyClass(button: HTMLButtonElement, dirty: boolean): void {
  if (dirty) {
    button.classList.add('notes-save-button-dirty');
    return;
  }

  button.classList.remove('notes-save-button-dirty');
}

function createSoftLimitNote(value: string, softLimit: number): HTMLElement {
  const note = document.createElement('p');
  note.className = 'notes-field-note';
  note.textContent = getSoftLimitText(value, softLimit);
  return note;
}

function getSoftLimitText(value: string, softLimit: number): string {
  if (value.length > softLimit) {
    return `${value.length}/${softLimit} characters. Consider trimming before export.`;
  }

  return `${value.length}/${softLimit} characters`;
}
