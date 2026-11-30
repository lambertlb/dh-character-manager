import { APP_VIEWS, DEFAULT_VIEW_ID } from './views';
import {
  createEquipmentModeContextKey,
  getEquipmentModeOptions as getPackEquipmentModeOptions,
  readEquipmentViewCatalog,
  readStartingItemsPanelModel,
  resolveEquipmentMode as resolvePackEquipmentMode,
  resolveEquipmentModeForContextChange as resolvePackEquipmentModeForContextChange,
  shouldShowStartingItemsMode,
} from './packReadModels';

import type {
  AppManagers,
  AppSessionUiState,
  AppView,
} from './types';

import {
  createPlaceholderMessage,
  createNavigationTabButtons,
  getBuildCompletionProviders,
  getNavigationGateState,
  resolveAllowedActiveViewId,
} from './shell/navigation';
import {
  createLocalMessageRegion,
  createStatusBarRegion,
  getGlobalStatusMessage,
  readRestorableInputSnapshot,
  restoreInputFocus,
} from './shell/status';
import { createClassMessage, getClassFeatureDisplayCopy, getSubclassSummaryFeatures, readClassViewCatalog } from './views/classView';
import { createCustomContentMessage } from './views/customContentView';
import { createDomainCardsMessage, filterDomainCardEntries, sortDomainCardEntries } from './views/domainCardsView';
import {
  createExperienceModifierInfoPanelContent,
  createExperiencesMessage,
} from './views/experiencesView';
import {
  createEquipmentMessage,
  filterEquipmentCatalogEntries,
  getEquipmentModeOptions as getEquipmentModeOptionsFromModel,
  resolveEquipmentMode as resolveEquipmentModeFromModel,
  resolveEquipmentModeForContextChange as resolveEquipmentModeForContextChangeFromModel,
  sortEquipmentCatalogEntries,
  updateStartingItemChoiceSelection,
  updateStartingSuggestedGearSelection,
} from './views/equipmentView';
import { createHeritageMessage, getHeritageFeatureDisplayCopy, getHeritageSummaryFeatures, readHeritageViewCatalog } from './views/heritageView';
import { createLevelingMessage } from './views/levelingView';
import { createNotesBackgroundMessage } from './views/notesBackgroundView';
import { createCharacterSheetMessage } from './views/characterSheetView';
import { createClassFeatureMessage } from './views/classFeatureView';
import { DEFAULT_APPLICATION_PREFERENCES } from './managers/SettingsManager';
import { createSettingsMessage, updateSettingsCompilerControls, updateSettingsSrdHelpControls } from './views/settingsView';
import {
  createAppInfoControl,
  createAppInfoPanel,
  createAppInfoPanelContentFromDetailModel,
  createDirtyStateController,
  createFilterControl,
  createInfoControl,
  setAppInfoControlIconVisibility,
  createNumberStepper,
  createSelectionController,
  createSharedTable,
  openAppInfoPanel,
  applyBuildCompletionIndicators,
  BUILD_COMPLETION_DESCRIPTION_ID,
} from './views/shared';
import {
  createTraitInfoPanelContent,
  createTraitsMessage,
  formatTraitContributionLine,
  formatTraitContributionProvenanceLine,
  formatTraitContributionSourceLabel,
  getTraitSuggestionPreviewEntries,
  getTraitSuggestionPreviewText,
  readTraitViewCatalog,
  shouldSelectTraitRowFromClickTarget,
} from './views/traitsView';

interface AppShellOptions {
  managers?: AppManagers;
}

function registerRenderListeners(managers: AppManagers | undefined, render: () => void): void {
  if (!managers) return;
  managers.eventBus.on('pack:changed', render);
  managers.eventBus.on('character:changed', render);
  managers.eventBus.on('derived-data:requests-changed', render);
  managers.eventBus.on('derived-data:contributions-changed', render);
  managers.eventBus.on('derived-data:values-changed', render);
}

export {
  formatTraitContributionLine,
  formatTraitContributionProvenanceLine,
  formatTraitContributionSourceLabel,
  getNavigationGateState,
  resolveAllowedActiveViewId,
  getTraitSuggestionPreviewEntries,
  getTraitSuggestionPreviewText,
  readClassViewCatalog,
  readHeritageViewCatalog,
  readTraitViewCatalog,
  readEquipmentViewCatalog,
  readStartingItemsPanelModel,
  shouldShowStartingItemsMode,
  resolvePackEquipmentMode as resolveEquipmentMode,
  createEquipmentModeContextKey,
  resolvePackEquipmentModeForContextChange as resolveEquipmentModeForContextChange,
  getPackEquipmentModeOptions as getEquipmentModeOptions,
  updateStartingSuggestedGearSelection,
  updateStartingItemChoiceSelection,
  getClassFeatureDisplayCopy,
  getHeritageFeatureDisplayCopy,
  getSubclassSummaryFeatures,
  getHeritageSummaryFeatures,
  shouldSelectTraitRowFromClickTarget,
  createExperienceModifierInfoPanelContent,
  createTraitInfoPanelContent,
  createAppInfoControl,
  createAppInfoPanel,
  createAppInfoPanelContentFromDetailModel,
  createInfoControl,
  createSharedTable,
  createSelectionController,
  createFilterControl,
  createNumberStepper,
  createDirtyStateController,
  openAppInfoPanel,
  createTraitsMessage,
  createCustomContentMessage,
  createExperiencesMessage,
  filterDomainCardEntries,
  sortDomainCardEntries,
  createDomainCardsMessage,
  filterEquipmentCatalogEntries,
  sortEquipmentCatalogEntries,
  createEquipmentMessage,
  createLevelingMessage,
  createNotesBackgroundMessage,
  createCharacterSheetMessage,
};

type AppViewRenderer = (view: AppView) => HTMLElement;

function createCustomContentSessionUiState(): AppSessionUiState['customContent'] {
  return {
    section: 'weapons',
    selectedIds: {},
  };
}

function createExperiencesSessionUiState(): AppSessionUiState['experiences'] {
  return {
    profileId: 'primary',
    selectedId: null,
  };
}

function createNotesSessionUiState(): AppSessionUiState['notes'] {
  return { profileId: '' };
}

function createEquipmentSessionUiState(): AppSessionUiState['equipment'] {
  return {
    category: 'startingItems',
    contextKey: '',
    search: '',
    filters: {
      weapons: { search: '' },
      armor: { search: '' },
      items: { search: '' },
    },
    sort: {},
    selectedEntryIds: {},
    scrollTops: {},
    amount: 1,
    startingItemSelections: {},
  };
}

function createCharacterSheetSessionUiState(): AppSessionUiState['characterSheet'] {
  return {
    selectedLowerTab: 'sheet',
    cardsScrollTop: 0,
  };
}

function createEquipmentViewMessage(
  view: AppView,
  managers: AppManagers,
  sessionUiState: AppSessionUiState,
  render: () => void,
): HTMLElement {
  const modeContext = managers.equipmentManager.getEquipmentModeContextReadModel();
  const startingItemsModel = managers.equipmentManager.getStartingItemsPackReadModel(
    sessionUiState.equipment.startingItemSelections,
  );
  const effectiveMode = resolveEquipmentModeForContextChangeFromModel(
    sessionUiState.equipment.category as 'startingItems' | 'weapons' | 'armor' | 'items',
    sessionUiState.equipment.contextKey,
    modeContext.key,
    startingItemsModel,
  );

  if (sessionUiState.equipment.category !== effectiveMode) {
    sessionUiState.equipment.category = effectiveMode;
  }

  sessionUiState.equipment.contextKey = modeContext.key;

  return createEquipmentMessage(
    view,
    managers,
    sessionUiState.equipment as never,
    (category) => {
      sessionUiState.equipment.category = category;
      render();
    },
    (value) => {
      sessionUiState.equipment.search = value;
      render();
    },
    (category, filters) => {
      sessionUiState.equipment.filters[category] = { ...filters };
      render();
    },
    (category, sortState) => {
      sessionUiState.equipment.sort[category] = sortState;
      render();
    },
    (category, entryId) => {
      sessionUiState.equipment.selectedEntryIds[category] = entryId;
    },
    (amount) => {
      sessionUiState.equipment.amount = amount;
      render();
    },
    render,
    (selectionKey, itemId, checked, model) => {
      sessionUiState.equipment.startingItemSelections = updateStartingSuggestedGearSelection(
        sessionUiState.equipment.startingItemSelections,
        model,
        selectionKey,
        itemId,
        checked,
      );
      render();
    },
    (choiceId, itemId, checked, model) => {
      sessionUiState.equipment.startingItemSelections = updateStartingItemChoiceSelection(
        sessionUiState.equipment.startingItemSelections,
        model,
        choiceId,
        itemId,
        checked,
      );
      render();
    },
    (model) => {
      if (model.classId) {
        managers.equipmentManager.addPrimaryClassStartingItems(
          model.classId,
          sessionUiState.equipment.startingItemSelections,
        );
      }
      render();
    },
  );
}

function createDomainCardsViewMessage(
  view: AppView,
  managers: AppManagers,
  sessionUiState: AppSessionUiState,
  render: () => void,
): HTMLElement {
  if (managers.domainCardsManager.getOwnershipReadModel().ownedDomainCardIds.length === 0) {
    sessionUiState.domainCards.section = 'available';
  }

  return createDomainCardsMessage(
    view,
    managers,
    sessionUiState.domainCards,
    (section) => {
      sessionUiState.domainCards.section = section;
      render();
    },
    (section, filters) => {
      sessionUiState.domainCards.filters[section] = { ...filters };
      render();
    },
    (section, sortState) => {
      sessionUiState.domainCards.sort[section] = sortState;
      render();
    },
    (section, cardId) => {
      sessionUiState.domainCards.selectedCardIds[section] = cardId;
    },
    render,
  );
}

function createManagedViewRenderers(
  managers: AppManagers,
  sessionUiState: AppSessionUiState,
  render: () => void,
  syncActiveViewContent: (viewId: string, viewContent: HTMLElement) => void,
): Readonly<Partial<Record<string, AppViewRenderer>>> {
  let selectedClassFeatureModuleId: string | null = null;
  return {
    'class-features': (view) => createClassFeatureMessage(
      view, managers.classFeatureManager, selectedClassFeatureModuleId,
      (moduleId) => { selectedClassFeatureModuleId = moduleId; },
      {
        characterSheetOwner: managers.characterSheetManager,
        effectsOwner: managers.effectsManager,
        notesOwner: managers.notesManager,
      },
    ),
    [DEFAULT_VIEW_ID]: (view) => createSettingsMessage(
      view,
      managers,
      sessionUiState.newCharacterName,
      (value) => {
        sessionUiState.newCharacterName = value;
      },
      render,
    ),
    leveling: (view) => createLevelingMessage(view, managers),
    'class-subclass': (view) => createClassMessage(view, managers),
    'ancestry-community': (view) => createHeritageMessage(view, managers),
    traits: (view) => createTraitsMessage(
      view,
      managers,
      sessionUiState.selectedTraitId,
      (traitId) => {
        sessionUiState.selectedTraitId = traitId;
      },
      render,
    ),
    equipment: (view) => createEquipmentViewMessage(view, managers, sessionUiState, render),
    'domains-cards': (view) => createDomainCardsViewMessage(view, managers, sessionUiState, render),
    'custom-content': (view) => createCustomContentMessage(
      view,
      managers,
      sessionUiState.customContent,
      (section) => {
        sessionUiState.customContent.section = section;
        render();
      },
      (section, entryId) => {
        sessionUiState.customContent.selectedIds[section] = entryId;
      },
      (section, entryId) => {
        sessionUiState.customContent.selectedIds[section] = entryId;
        render();
      },
    ),
    experiences: (view) => createExperiencesMessage(
      view,
      managers,
      sessionUiState.experiences,
      (experienceId) => {
        sessionUiState.experiences.selectedId = experienceId;
      },
      (experienceId) => {
        sessionUiState.experiences.selectedId = experienceId;
        render();
      },
      (profileId) => {
        sessionUiState.experiences.profileId = profileId;
        sessionUiState.experiences.selectedId = null;
        render();
      },
    ),
    'notes-background': (view) => createNotesBackgroundMessage(
      view,
      managers,
      sessionUiState.notes,
      (profileId) => {
        sessionUiState.notes.profileId = profileId;
        render();
      },
    ),
    'summary-sheet': (view) => createCharacterSheetMessage(
      view,
      managers,
      sessionUiState.characterSheet,
      (tab) => {
        sessionUiState.characterSheet.selectedLowerTab = tab;
        render();
      },
      (characterSheetContent) => {
        syncActiveViewContent('summary-sheet', characterSheetContent);
      },
    ),
  };
}

function createActiveViewContent(
  activeView: AppView,
  viewRenderers: Readonly<Partial<Record<string, AppViewRenderer>>>,
): HTMLElement {
  return viewRenderers[activeView.id]?.(activeView) ?? createPlaceholderMessage(activeView);
}

function renderNavigationTabs(
  tabList: HTMLElement,
  activeViewId: string,
  enabledViewIds: ReadonlySet<string>,
  completionProviders: AppManagers['buildCompletionProviders'] | undefined,
  onSelect: (viewId: string) => void,
  standaloneModules: ReturnType<AppManagers['classFeatureManager']['getStandaloneModuleReadModel']>,
): void {
  tabList.replaceChildren(
    ...createNavigationTabButtons(activeViewId, enabledViewIds, completionProviders, onSelect, standaloneModules),
  );
}

function updateLocalMessages(
  main: HTMLElement,
  localMessages: HTMLElement,
  localMessageRegion: HTMLElement | null,
): void {
  if (localMessageRegion) {
    localMessages.hidden = false;
    localMessages.replaceChildren(localMessageRegion);
    main.classList.remove('app-main--single');
    return;
  }

  localMessages.hidden = true;
  localMessages.replaceChildren();
  main.classList.add('app-main--single');
}

function shouldRestoreInputForView(
  snapshot: ReturnType<typeof readRestorableInputSnapshot>,
  activeViewId: string,
): boolean {
  return snapshot?.role === 'level-input'
    ? activeViewId === 'leveling'
    : snapshot?.role === 'leveling-companion-input'
      ? activeViewId === 'leveling'
    : snapshot?.role === 'equipment-search-input' && activeViewId === 'equipment';
}

function readStandaloneModules(managers: AppManagers | undefined): ReturnType<AppManagers['classFeatureManager']['getStandaloneModuleReadModel']> {
  return managers?.classFeatureManager.getStandaloneModuleReadModel() ?? { modules: [] };
}

function applyDetailsPreference(managers: AppManagers | undefined): void {
  setAppInfoControlIconVisibility(managers?.settingsManager.getApplicationPreferences().showDetailsIcons ?? DEFAULT_APPLICATION_PREFERENCES.showDetailsIcons);
}

function captureClassFeaturePosition(content: HTMLElement): (activeViewId: string) => void {
  if (content.dataset.viewId !== 'class-features') return () => undefined;
  const previousSelector = content.querySelector<HTMLElement>('[data-role="class-feature-module-selector"]');
  const restoreFocus = previousSelector !== null && document.activeElement === previousSelector;
  const focusedSheetTab = (document.activeElement as HTMLElement | null)?.dataset.sheetTabId;
  const page = document.scrollingElement;
  const pageScrollTop = page?.scrollTop ?? 0;
  const pageScrollLeft = page?.scrollLeft ?? 0;
  return (activeViewId) => {
    if (activeViewId !== 'class-features') return;
    const selector = content.querySelector<HTMLElement>('[data-role="class-feature-module-selector"]');
    if (selector && previousSelector) {
      selector.scrollTop = previousSelector.scrollTop;
      selector.scrollLeft = previousSelector.scrollLeft;
      if (restoreFocus) selector.focus({ preventScroll: true });
    }
    if (focusedSheetTab) {
      content.querySelector<HTMLElement>(`[data-sheet-tab-id="${focusedSheetTab}"]`)?.focus({ preventScroll: true });
    }
    if (page) {
      page.scrollTop = pageScrollTop;
      page.scrollLeft = pageScrollLeft;
    }
  };
}

export function createAppShell(root: HTMLElement, options: AppShellOptions = {}): void {
  const { managers } = options;
  const sessionUiState: AppSessionUiState = {
    activeViewId: DEFAULT_VIEW_ID,
    newCharacterName: '',
    selectedTraitId: null,
    domainCards: {
      section: 'available',
      selectedCardIds: {},
      filters: {},
      sort: {},
      scrollTops: {},
    },
    customContent: createCustomContentSessionUiState(),
    experiences: createExperiencesSessionUiState(),
    notes: createNotesSessionUiState(),
    equipment: createEquipmentSessionUiState(),
    characterSheet: createCharacterSheetSessionUiState(),
  };

  const shell = document.createElement('div');
  shell.className = 'app-shell';

  const header = document.createElement('header');
  header.className = 'app-header';
  header.innerHTML = `
    <div>
      <p class="app-kicker">DH Character Manager</p>
      <h1>Character Workspace</h1>
    </div>
  `;

  const nav = document.createElement('nav');
  nav.className = 'app-nav';
  nav.setAttribute('aria-label', 'Primary views');

  const tabList = document.createElement('div');
  tabList.className = 'app-tab-list';
  tabList.setAttribute('role', 'tablist');

  const main = document.createElement('main');
  main.className = 'app-main';

  const content = document.createElement('section');
  content.className = 'content-panel';
  content.setAttribute('aria-live', 'polite');

  const localMessages = document.createElement('aside');
  localMessages.className = 'local-messages-host';

  const incompleteDescription = document.createElement('span');
  incompleteDescription.id = BUILD_COMPLETION_DESCRIPTION_ID;
  incompleteDescription.hidden = true;
  incompleteDescription.textContent = 'Incomplete';

  if (managers?.settingsManager) {
    localMessages.dataset.managerFoundation = 'ready';
  }

  function render(): void {
    const restorableInputSnapshot = readRestorableInputSnapshot(document.activeElement);
    const standaloneModules = readStandaloneModules(managers);
    const navigationGateState = getNavigationGateState(managers?.settingsManager?.getViewAccessState(), standaloneModules);
    const restoreClassFeaturePosition = captureClassFeaturePosition(content);
    applyDetailsPreference(managers);

    sessionUiState.activeViewId = resolveAllowedActiveViewId(sessionUiState.activeViewId, navigationGateState);

    renderNavigationTabs(
      tabList,
      sessionUiState.activeViewId,
      navigationGateState.enabledViewIds,
      managers?.buildCompletionProviders,
      (nextId) => {
        sessionUiState.activeViewId = nextId;
        render();
      },
      standaloneModules,
    );

    const activeView = APP_VIEWS.find((view) => view.id === sessionUiState.activeViewId) ?? APP_VIEWS[0];

    if (!activeView) {
      return;
    }

    const activeContent = createActiveViewContent(activeView, viewRenderers);
    applyBuildCompletionIndicators(
      activeContent,
      getBuildCompletionProviders(activeView.id, managers?.buildCompletionProviders),
    );
    content.replaceChildren(activeContent);
    content.dataset.viewId = activeView.id;
    restoreClassFeaturePosition(activeView.id);

    const localMessageRegion = createLocalMessageRegion(activeView.id, managers);
    updateLocalMessages(main, localMessages, localMessageRegion);

    if (shouldRestoreInputForView(restorableInputSnapshot, activeView.id)) {
      restoreInputFocus(content, restorableInputSnapshot);
    }
  }

  const syncActiveViewContent = (viewId: string, viewContent: HTMLElement): void => {
    if (sessionUiState.activeViewId === viewId) {
      content.replaceChildren(viewContent);
    }
  };

  const viewRenderers = managers
    ? createManagedViewRenderers(managers, sessionUiState, render, syncActiveViewContent)
    : {};

  render();

  const globalStatusMessage = getGlobalStatusMessage();

  nav.append(tabList);
  main.append(content, localMessages);

  if (globalStatusMessage) {
    shell.append(header, nav, main, incompleteDescription, createStatusBarRegion(globalStatusMessage));
  } else {
    shell.append(header, nav, main, incompleteDescription);
  }

  root.replaceChildren(shell);

  registerRenderListeners(managers, render);
  managers?.settingsManager.subscribeCompilerState(state=>updateSettingsCompilerControls(root,state));
  managers?.eventBus.on('pack:srd-markdown-changed',()=>updateSettingsSrdHelpControls(root,managers.settingsManager));
}
