import type {CompilerHandoffSnapshot} from '../../compiler/contracts/browser';
import { printAppContent } from './printAppContent';
import type {
  SettingsSnapshot,
  AppManagers,
  ISettingsManager,
  AppView,
} from '../types';

import {
  createInfoRow,
  createSharedInput,
  humanizeLabel,
} from './shared';
import { createCharacterSheetActiveFormPrintTarget, createCharacterSheetPrintTarget } from './characterSheetView';
import { createAttachedProfilePrintPage } from './classFeatureView';

function createCountList(counts: Record<string, number>): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.className = 'settings-counts';

  for (const [key, value] of Object.entries(counts).sort(([left], [right]) => left.localeCompare(right))) {
    const badge = document.createElement('span');
    badge.className = 'count-badge';
    badge.textContent = `${key}: ${value}`;
    wrapper.append(badge);
  }

  return wrapper;
}

function downloadTextFile(fileName: string, content: string,type='application/json'): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  try{link.click();}finally{window.setTimeout(() => URL.revokeObjectURL(url), 0);}
}


function printCharacterSheetPdf(managers: AppManagers): void {
  const target = createCharacterSheetPrintTarget(managers);
  if (managers.characterSheetManager.getActiveAlternateFormReadModel()) {
    target.append(createCharacterSheetActiveFormPrintTarget(managers));
  }
  const attachedProfile = managers.characterSheetManager.getAttachedProfileReadModels()[0];
  if (attachedProfile) {
    target.append(createAttachedProfilePrintPage(
      attachedProfile,
      managers.notesManager.getNotes(attachedProfile.owner.profileId),
    ));
  }
  printAppContent(target, managers.settingsManager.getSnapshot().character.document?.metadata.name);
}

export function createSettingsMessage(
  view: AppView,
  managers: AppManagers,
  newCharacterName: string,
  onNameChange: (value: string) => void,
  onPreferenceChange: () => void = () => undefined,
): HTMLElement {
  const snapshot = managers.settingsManager.getSnapshot();
  const wrapper = document.createElement('section');
  wrapper.className = 'view-card settings-card';

  const sections = document.createElement('div');
  sections.className = 'settings-sections';

  const grid = document.createElement('div');
  grid.className = 'settings-grid';
  grid.append(createSettingsPackSection(snapshot), createSettingsCharacterSection(snapshot));

  sections.append(
    createGettingStarted(snapshot, managers.settingsManager),
    createSettingsActionSection(snapshot, managers, newCharacterName, onNameChange),
    createSettingsPreferencesSection(managers, onPreferenceChange),
    grid,
  );
  wrapper.append(createSettingsIntro(view), sections);
  return wrapper;
}

function createSettingsPreferencesSection(
  managers: AppManagers,
  onPreferenceChange: () => void,
): HTMLElement {
  const section = document.createElement('section');
  section.className = 'settings-panel settings-preferences-panel';

  const heading = document.createElement('h3');
  heading.className = 'settings-heading';
  heading.textContent = 'Display';

  const label = document.createElement('label');
  label.className = 'settings-checkbox-field';

  const checkbox = createSharedInput();
  checkbox.type = 'checkbox';
  checkbox.checked = managers.settingsManager.getApplicationPreferences().showDetailsIcons;
  checkbox.addEventListener('change', () => {
    managers.settingsManager.setShowDetailsIcons(checkbox.checked);
    onPreferenceChange();
  });

  const labelText = document.createElement('span');
  labelText.textContent = 'Show details icons';
  label.append(checkbox, labelText);
  section.append(heading, label);
  return section;
}

function createSettingsIntro(view: AppView): HTMLElement {
  const intro = document.createElement('div');
  intro.className = 'settings-intro';

  const eyebrow = document.createElement('p');
  eyebrow.className = 'view-eyebrow';
  eyebrow.textContent = 'Workspace controls';

  const title = document.createElement('h2');
  title.className = 'view-title';
  title.textContent = view.title;

  intro.append(eyebrow, title);
  return intro;
}

function createSettingsActionSection(
  snapshot: SettingsSnapshot,
  managers: AppManagers,
  newCharacterName: string,
  onNameChange: (value: string) => void,
): HTMLElement {
  const actionSection = document.createElement('section');
  actionSection.className = 'settings-panel settings-panel-prominent settings-actions-panel';

  const actionHeader = document.createElement('div');
  actionHeader.className = 'settings-panel-header';

  const actionHeading = document.createElement('h3');
  actionHeading.className = 'settings-heading';
  actionHeading.textContent = 'Character Selection';

  const actionMeta = document.createElement('p');
  actionMeta.className = 'settings-panel-note';
  actionMeta.textContent = snapshot.character.document.metadata.name || 'Untitled character';

  actionHeader.append(actionHeading, actionMeta);

  const actionBody = document.createElement('div');
  actionBody.className = 'settings-actions-body';
  const nameInput = createNewCharacterNameInput(
    newCharacterName,
    Boolean(snapshot.pack.activePack) && managers.settingsManager.canEnterNewCharacterName(),
  );
  actionBody.append(
    createSettingsActionSummary(snapshot, nameInput),
    createSettingsActions(snapshot, managers, nameInput, onNameChange),
  );

  const actionCaption = document.createElement('div');
  actionCaption.className = 'settings-action-captions';
  actionCaption.append(
    createInfoRow('Character files', 'Import replaces the current working character. Export downloads the current character JSON.'),
  );
  actionSection.append(actionHeader, actionBody, actionCaption);
  return actionSection;
}

function createGettingStarted(snapshot: SettingsSnapshot, settings: ISettingsManager): HTMLElement {
  const guidance = document.createElement('section');
  guidance.className = 'settings-panel settings-panel-prominent settings-getting-started';
  const heading = document.createElement('h3');
  heading.className = 'settings-heading';
  heading.textContent = 'Get started';
  const setup = document.createElement('p');
  setup.textContent = 'Choose Import rules, then Import sources. Once the rules are loaded, create a character or restore one with Import Character JSON.';
  const help = document.createElement('p');
  help.textContent = 'App help. Choose Export App Help and find DH_APP_HELP.md in Downloads or your browser’s download location. Attach it to your favorite AI assistant for step-by-step help.';
  const rules = document.createElement('p');
  rules.textContent = 'Rules help. After importing rules, choose Export SRD help and find DH_SRD_HELP.md in Downloads or your browser’s download location. Attach it to your favorite AI assistant to help explain the game rules.';

  const status = document.createElement('p');
  status.className = 'settings-compiler-status';
  status.dataset.action = 'compiler-status';
  status.setAttribute('role', 'status');
  const actions = document.createElement('div');
  actions.className = 'settings-rules-actions';
  const hasPack = Boolean(snapshot.pack.activePack);
  actions.append(
    createImportRulesButton(settings, hasPack),
    createAiHelpExportButton(settings),
    createSrdHelpControls(settings, hasPack),
  );

  guidance.append(heading, setup, help, rules, status, actions);
  updateSettingsCompilerControls(guidance, snapshot.compiler);
  return guidance;
}

function createNewCharacterNameInput(
  newCharacterName: string,
  canEnterNewCharacterName: boolean,
): HTMLInputElement {
  const nameInput = createSharedInput();
  nameInput.className = 'settings-text-input';
  nameInput.type = 'text';
  nameInput.value = newCharacterName;
  nameInput.placeholder = 'Enter character name';
  nameInput.autocomplete = 'off';
  nameInput.disabled = !canEnterNewCharacterName;
  return nameInput;
}

function createSettingsActionSummary(snapshot: SettingsSnapshot, nameInput: HTMLInputElement): HTMLElement {
  const actionSummary = document.createElement('div');
  actionSummary.className = 'settings-action-summary';

  const nameField = document.createElement('label');
  nameField.className = 'settings-field';

  const nameFieldLabel = document.createElement('span');
  nameFieldLabel.className = 'settings-field-label';
  nameFieldLabel.textContent = 'New Character Name';

  const nameFieldHint = document.createElement('span');
  nameFieldHint.className = 'settings-field-hint';
  nameFieldHint.textContent = snapshot.pack.activePack
    ? 'Creating a new character will prefill the active pack metadata.'
    : 'Load a pack before creating a new character.';

  nameField.append(nameFieldLabel, nameInput, nameFieldHint);

  const summaryRows = document.createElement('dl');
  summaryRows.className = 'settings-action-info';
  summaryRows.append(
    createInfoRow('Current character', snapshot.character.document.metadata.name || 'Untitled character'),
    createInfoRow('Active pack', snapshot.pack.activePack?.name || 'No pack loaded'),
    createInfoRow('Updated', snapshot.character.document.metadata.updatedAt),
  );

  actionSummary.append(nameField, summaryRows);
  return actionSummary;
}

function createSettingsActions(
  snapshot: SettingsSnapshot,
  managers: AppManagers,
  nameInput: HTMLInputElement,
  onNameChange: (value: string) => void,
): HTMLElement {
  const actions = document.createElement('div');
  actions.className = 'settings-actions';

  const characterActions = document.createElement('div');
  characterActions.className = 'settings-character-actions';
  const characterFileActions = createCharacterFileActions(snapshot, managers);
  characterActions.append(
    createNewCharacterButton(managers, nameInput, onNameChange),
    characterFileActions.importCharacterButton,
    characterFileActions.exportCharacterButton,
    characterFileActions.exportCharacterSheetPdfButton,
  );

  actions.append(characterActions, characterFileActions.importCharacterInput);
  return actions;
}

function createNewCharacterButton(
  managers: AppManagers,
  nameInput: HTMLInputElement,
  onNameChange: (value: string) => void,
): HTMLButtonElement {
  const newCharacterButton = document.createElement('button');
  newCharacterButton.type = 'button';
  newCharacterButton.className = 'secondary-button secondary-button-action';
  newCharacterButton.textContent = 'New Character';

  const updateNewCharacterButtonState = (): void => {
    newCharacterButton.disabled = nameInput.disabled || !managers.settingsManager.canCreateNewCharacter(nameInput.value);
  };

  nameInput.addEventListener('input', () => {
    onNameChange(nameInput.value);
    updateNewCharacterButtonState();
  });

  updateNewCharacterButtonState();
  newCharacterButton.addEventListener('click', () => {
    managers.settingsManager.createNewCharacter(nameInput.value);
    onNameChange('');
  });

  return newCharacterButton;
}

function createCharacterFileActions(
  snapshot: SettingsSnapshot,
  managers: AppManagers,
): {
  importCharacterButton: HTMLButtonElement;
  exportCharacterButton: HTMLButtonElement;
  exportCharacterSheetPdfButton: HTMLButtonElement;
  importCharacterInput: HTMLInputElement;
} {
  const hasPack = Boolean(snapshot.pack.activePack);
  const importCharacterButton = document.createElement('button');
  importCharacterButton.type = 'button';
  importCharacterButton.className = 'secondary-button secondary-button-action';
  importCharacterButton.textContent = snapshot.character.status === 'loading'
    ? 'Importing Character...'
    : 'Import Character JSON';
  importCharacterButton.disabled = !hasPack || snapshot.character.status === 'loading';

  const importCharacterInput = createSharedInput();
  importCharacterInput.type = 'file';
  importCharacterInput.accept = 'application/json,.json';
  importCharacterInput.hidden = true;
  importCharacterButton.addEventListener('click', () => {
    importCharacterInput.click();
  });
  importCharacterInput.addEventListener('change', async () => {
    const [file] = Array.from(importCharacterInput.files ?? []);

    if (!file) {
      return;
    }

    await managers.settingsManager.importCharacterFromFile(file);
    importCharacterInput.value = '';
  });

  const exportCharacterButton = document.createElement('button');
  exportCharacterButton.type = 'button';
  exportCharacterButton.className = 'secondary-button secondary-button-action';
  exportCharacterButton.textContent = 'Export Current Character';
  exportCharacterButton.disabled = !hasPack;
  exportCharacterButton.addEventListener('click', () => {
    const exportData = managers.settingsManager.exportCurrentCharacter();
    downloadTextFile(exportData.fileName, exportData.content);
  });

  const exportCharacterSheetPdfButton = document.createElement('button');
  const exportReadiness = managers.settingsManager.getPdfExportReadiness();
  exportCharacterSheetPdfButton.type = 'button';
  exportCharacterSheetPdfButton.className = 'secondary-button secondary-button-action';
  exportCharacterSheetPdfButton.textContent = 'Export Character Sheet PDF';
  exportCharacterSheetPdfButton.disabled = !hasPack || !exportReadiness.characterSheet.available;
  exportCharacterSheetPdfButton.title = exportReadiness.characterSheet.reason ?? '';
  exportCharacterSheetPdfButton.addEventListener('click', () => {
    if (!exportCharacterSheetPdfButton.disabled) {
      printCharacterSheetPdf(managers);
    }
  });

  return {
    importCharacterButton,
    exportCharacterButton,
    exportCharacterSheetPdfButton,
    importCharacterInput,
  };
}

function createSettingsPackSection(snapshot: SettingsSnapshot): HTMLElement {
  const packSection = document.createElement('section');
  packSection.className = 'settings-panel';

  const packHeader = document.createElement('div');
  packHeader.className = 'settings-panel-header';

  const packHeading = document.createElement('h3');
  packHeading.className = 'settings-heading';
  packHeading.textContent = 'Active Pack';

  const packRows = document.createElement('dl');
  packRows.className = 'info-list';

  if (snapshot.pack.activePack) {
    packRows.append(
      createInfoRow('Name', snapshot.pack.activePack.name),
      createInfoRow('Pack ID', snapshot.pack.activePack.id),
      createInfoRow('Version', snapshot.pack.activePack.version),
      createInfoRow('Source', snapshot.pack.activePack.source.label),
    );
  } else {
    packRows.append(
      createInfoRow('Status', 'No pack loaded'),
      createInfoRow('Action', 'Choose Import rules'),
    );
  }

  packHeader.append(packHeading);
  packSection.append(packHeader, packRows);

  if (snapshot.pack.activePack) {
    const detailsSection = document.createElement('details');
    detailsSection.className = 'settings-details';

    const detailsSummary = document.createElement('summary');
    detailsSummary.className = 'settings-details-summary';
    detailsSummary.textContent = 'Pack Details';

    const metadataSection = document.createElement('div');
    metadataSection.className = 'settings-detail-section';

    const metadataRows = document.createElement('dl');
    metadataRows.className = 'info-list settings-detail-list';
    metadataRows.append(
      createInfoRow('Import status', snapshot.pack.message ?? 'Pack is ready.'),
      createInfoRow('Description', snapshot.pack.activePack.description),
    );

    const countSection = document.createElement('div');
    countSection.className = 'settings-detail-section settings-count-section';

    const countHeading = document.createElement('p');
    countHeading.className = 'settings-subheading';
    countHeading.textContent = 'Top-level entity counts';
    metadataSection.append(metadataRows);
    countSection.append(countHeading, createCountList(snapshot.pack.activePack.counts));
    detailsSection.append(detailsSummary, metadataSection, countSection);
    packSection.append(detailsSection);
  }

  return packSection;
}

function createSettingsCharacterSection(snapshot: SettingsSnapshot): HTMLElement {
  const characterSection = document.createElement('section');
  characterSection.className = 'settings-panel';

  const characterHeader = document.createElement('div');
  characterHeader.className = 'settings-panel-header';

  const characterHeading = document.createElement('h3');
  characterHeading.className = 'settings-heading';
  characterHeading.textContent = 'Current Character';

  const characterRows = document.createElement('dl');
  characterRows.className = 'info-list';

  characterRows.append(
    createInfoRow('Name', snapshot.character.document.metadata.name || 'Untitled character'),
    createInfoRow('Schema version', String(snapshot.character.document.schemaVersion)),
    createInfoRow('Pack ID', snapshot.character.document.metadata.packId || 'None assigned yet'),
    createInfoRow('Pack version', snapshot.character.document.metadata.packVersion || 'None assigned yet'),
    createInfoRow('Source', snapshot.character.source?.label || 'Browser local storage'),
    createInfoRow('Created', snapshot.character.document.metadata.createdAt),
    createInfoRow('Updated', snapshot.character.document.metadata.updatedAt),
  );

  characterHeader.append(characterHeading);
  characterSection.append(characterHeader, characterRows);
  return characterSection;
}

function createImportRulesButton(settings: Pick<ISettingsManager, 'launchCompiler'>, hasPack: boolean): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary-button secondary-button-action';
  if (!hasPack) button.classList.add('settings-import-rules-emphasis');
  button.dataset.action = 'compiler-open';
  button.textContent = 'Import rules';
  button.addEventListener('click', () => settings.launchCompiler());
  return button;
}

function createHelpButton(label: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary-button secondary-button-action';
  button.textContent = label;
  button.addEventListener('click', onClick);
  return button;
}

function createAiHelpExportButton(settings: Pick<ISettingsManager, 'getAiHelpDownloads'>): HTMLButtonElement {
  return createHelpButton('Export App Help', () => {
    const [guide] = settings.getAiHelpDownloads();
    if (guide) downloadTextFile(guide.fileName, guide.content, 'text/markdown;charset=utf-8');
  });
}

function createSrdHelpControls(
  settings: Pick<ISettingsManager, 'getAiHelpDownloads'>,
  hasPack: boolean,
): HTMLElement {
  const controls = document.createElement('div');
  controls.className = 'settings-rules-actions';
  controls.dataset.action = 'srd-help-files';
  const primary = createHelpButton('Export SRD help', () => {
    const reference = settings.getAiHelpDownloads()[1];
    if (reference) downloadTextFile(reference.fileName, reference.content, 'text/markdown;charset=utf-8');
  });
  primary.dataset.action = 'export-srd-help';

  const additional = document.createElement('div');
  additional.className = 'settings-rules-actions';
  additional.dataset.action = 'additional-srd-help';

  const note = document.createElement('p');
  note.className = 'settings-field-hint settings-srd-help-note';
  note.dataset.action = 'srd-help-note';
  note.setAttribute('role', 'status');
  if (hasPack) note.textContent = 'Reimport rules to export SRD help.';

  controls.append(primary, additional, note);
  updateSettingsSrdHelpControls(controls, settings);
  return controls;
}

export function updateSettingsSrdHelpControls(root: HTMLElement, settings: Pick<ISettingsManager, 'getAiHelpDownloads'>): void {
  const primary = root.querySelector<HTMLButtonElement>('[data-action="export-srd-help"]');
  const additional = root.querySelector<HTMLElement>('[data-action="additional-srd-help"]');
  const note = root.querySelector<HTMLElement>('[data-action="srd-help-note"]');
  if (!primary || !additional || !note) return;

  const [, first, ...rest] = settings.getAiHelpDownloads();
  primary.disabled = !first;
  note.hidden = Boolean(first) || !note.textContent;
  additional.hidden = !rest.length;
  additional.replaceChildren(...rest.map(({ fileName, content }) =>
    createHelpButton(`Export ${fileName}`, () => downloadTextFile(fileName, content, 'text/markdown;charset=utf-8')),
  ));
}

export function updateSettingsCompilerControls(root: HTMLElement, state: CompilerHandoffSnapshot): void {
  const active = ['opening', 'waiting', 'verifying'].includes(state.status);
  const open = root.querySelector<HTMLButtonElement>('[data-action="compiler-open"]');
  const status = root.querySelector<HTMLElement>('[data-action="compiler-status"]');
  if (open) open.disabled = active;
  if (status) status.textContent = state.message ?? '';
}
