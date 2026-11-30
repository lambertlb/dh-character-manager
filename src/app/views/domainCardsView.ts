import type {
  AppManagers,
  AppSessionUiState,
  AppView,
  DomainCardCatalogEntry,
} from '../types';

import { createCardDetail, createCardDetailSurface } from './cardDetailRenderer';
import { buildCardDetailModel } from './detailManagers';
import {
  compareEquipmentValues,
  createEquipmentTableCell,
  createFilterControl,
  createSelectionController,
  createSharedInput,
  createSharedTable,
  createSharedTableRow,
  findElementsByClassName,
  humanizeLabel,
  markBuildCompletionTarget,
  setEquipmentTableRowSelected,
} from './shared';

type DomainCardsSection = 'available' | 'loadout' | 'vault';

interface DomainCardsFilterState {
  domain?: string;
  level?: string;
  type?: string;
  ownership?: 'owned' | 'unowned';
}

type DomainCardsSortDirection = 'asc' | 'desc';
type DomainCardsSortKey = 'isOwned' | 'title' | 'domainName' | 'level' | 'cardKind';

interface DomainCardsSortState {
  key: DomainCardsSortKey;
  direction: DomainCardsSortDirection;
}

interface DomainCardsTableColumn {
  label: string;
  sortKey?: DomainCardsSortKey;
}

interface DomainCardsSectionContent {
  entries: DomainCardCatalogEntry[];
  emptyMessage: string;
  note: string;
}

const domainCardSelectionController = createSelectionController({
  baseClassName: 'equipment-table-row',
  selectedClassName: 'equipment-table-row-selected',
  interactiveSelector: 'input, button, select, a',
});

function createDomainCardsEmptyState(message: string): HTMLElement {
  const empty = document.createElement('p');
  empty.className = 'class-empty-message';
  empty.textContent = message;
  return empty;
}

function createDomainCardsSectionTabs(
  activeSection: DomainCardsSection,
  onSectionChange: (section: DomainCardsSection) => void,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'domain-cards-section-tabs';

  const sections: Array<{ id: DomainCardsSection; label: string }> = [
    { id: 'available', label: 'Available' },
    { id: 'loadout', label: 'Loadout' },
    { id: 'vault', label: 'Vault' },
  ];

  for (const section of sections) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'domain-cards-section-tab';
    button.textContent = section.label;
    button.setAttribute('aria-pressed', String(section.id === activeSection));
    if (section.id === activeSection) {
      button.dataset.active = 'true';
    }
    button.addEventListener('click', () => {
      onSectionChange(section.id);
    });
    wrap.append(button);
  }

  return wrap;
}

function createFilterSelect(
  labelText: string,
  value: string | undefined,
  options: string[],
  onChange: (value: string | undefined) => void,
  fieldClassName?: string,
): HTMLElement {
  return createFilterControl({
    kind: 'select',
    label: labelText,
    value,
    options: options.map((optionValue) => ({ value: optionValue, label: optionValue })),
    fieldClassName: `equipment-toolbar-field equipment-toolbar-field-compact${fieldClassName ? ` ${fieldClassName}` : ''}`,
    labelClassName: 'class-selector-label',
    inputClassName: 'class-selector-input equipment-filter-select',
    onChange,
  });
}

function createDomainCardsFilterOptions(
  entries: DomainCardCatalogEntry[],
  readValue: (entry: DomainCardCatalogEntry) => string | undefined,
): string[] {
  return Array.from(new Set(entries.map(readValue).filter((entry): entry is string => Boolean(entry)))).sort((left, right) => (
    compareEquipmentValues(left, right)
  ));
}

function matchesDomainCardsFilter(value: string | undefined, expected: string | undefined): boolean {
  return !expected || (value ?? '-') === expected;
}

export function filterDomainCardEntries(
  section: DomainCardsSection,
  entries: DomainCardCatalogEntry[],
  filters: DomainCardsFilterState,
): DomainCardCatalogEntry[] {
  return entries.filter((entry) => {
    if (!matchesDomainCardsFilter(entry.domainName, filters.domain)) {
      return false;
    }

    if (!matchesDomainCardsFilter(entry.level === undefined ? '-' : `L${entry.level}`, filters.level)) {
      return false;
    }

    if (!matchesDomainCardsFilter(humanizeLabel(entry.cardKind), filters.type)) {
      return false;
    }

    if (filters.ownership) {
      return filters.ownership === 'owned' ? entry.isOwned : !entry.isOwned;
    }

    return true;
  });
}

function getDomainCardSortValue(entry: DomainCardCatalogEntry, key: DomainCardsSortKey): string {
  switch (key) {
    case 'isOwned':
      return entry.isOwned ? 'owned' : 'unowned';
    case 'title':
      return entry.title;
    case 'domainName':
      return entry.domainName;
    case 'level':
      return entry.level === undefined ? '' : String(entry.level);
    case 'cardKind':
      return humanizeLabel(entry.cardKind);
  }
}

export function sortDomainCardEntries(
  entries: DomainCardCatalogEntry[],
  sortState: DomainCardsSortState | undefined,
): DomainCardCatalogEntry[] {
  if (!sortState) {
    return [...entries];
  }

  if (sortState.key === 'isOwned') {
    const ownedFirst = sortState.direction === 'asc';
    return entries
      .map((entry, index) => ({ entry, index }))
      .sort((left, right) => {
        if (left.entry.isOwned === right.entry.isOwned) {
          return left.index - right.index;
        }
        return left.entry.isOwned === ownedFirst ? -1 : 1;
      })
      .map(({ entry }) => entry);
  }

  const directionMultiplier = sortState.direction === 'asc' ? 1 : -1;

  return [...entries].sort((left, right) => {
    const result = compareEquipmentValues(
      getDomainCardSortValue(left, sortState.key),
      getDomainCardSortValue(right, sortState.key),
    );

    return result === 0
      ? left.title.localeCompare(right.title, undefined, { sensitivity: 'base' })
      : result * directionMultiplier;
  });
}

function createDomainCardsFilterControls(
  entries: DomainCardCatalogEntry[],
  filters: DomainCardsFilterState,
  onFilterChange: (filters: DomainCardsFilterState) => void,
): HTMLElement {
  const toolbar = document.createElement('div');
  toolbar.className = 'equipment-toolbar equipment-filter-toolbar domain-cards-toolbar';

  const spacer = document.createElement('div');
  spacer.className = 'domain-cards-toolbar-spacer';
  spacer.setAttribute('aria-hidden', 'true');

  const updateFilter = (key: keyof DomainCardsFilterState, value: string | undefined): void => {
    onFilterChange({
      ...filters,
      [key]: value,
    });
  };

  toolbar.append(
    spacer,
    createFilterSelect('Level', filters.level, createDomainCardsFilterOptions(entries, (entry) => (
      entry.level === undefined ? undefined : `L${entry.level}`
    )), (value) => {
      updateFilter('level', value);
    }, 'domain-cards-toolbar-field-level'),
    createFilterSelect('Domain', filters.domain, createDomainCardsFilterOptions(entries, (entry) => entry.domainName), (value) => {
      updateFilter('domain', value);
    }, 'domain-cards-toolbar-field-domain'),
    createFilterSelect('Type', filters.type, createDomainCardsFilterOptions(entries, (entry) => (
      humanizeLabel(entry.cardKind)
    )), (value) => {
      updateFilter('type', value);
    }, 'domain-cards-toolbar-field-type'),
  );

  toolbar.append(createFilterControl({
    kind: 'select',
    label: 'Acquired',
    value: filters.ownership,
    options: [
      { value: 'owned', label: 'Acquired' },
      { value: 'unowned', label: 'Not Acquired' },
    ],
    fieldClassName: 'equipment-toolbar-field equipment-toolbar-field-compact domain-cards-toolbar-field-owned',
    labelClassName: 'class-selector-label',
    inputClassName: 'class-selector-input equipment-filter-select',
    onChange: (value) => updateFilter('ownership', value as 'owned' | 'unowned' | undefined),
  }));

  return toolbar;
}

function getDomainCardsTableColumns(): DomainCardsTableColumn[] {
  return [
    { label: 'Acquired', sortKey: 'isOwned' },
    { label: 'Card Name', sortKey: 'title' },
    { label: 'Level', sortKey: 'level' },
    { label: 'Domain', sortKey: 'domainName' },
    { label: 'Type', sortKey: 'cardKind' },
  ];
}

function createDomainCardsTable(
  managers: AppManagers,
  entries: DomainCardCatalogEntry[],
  emptyMessage: string,
  sortState: DomainCardsSortState | undefined,
  onSortChange: (sortState: DomainCardsSortState) => void,
  selectedCardId: string | undefined,
  onSelectedCardChange: (cardId: string) => void,
  initialScrollTop: number,
  onScrollTopChange: (scrollTop: number) => void,
  onOwnershipChange: () => void,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'equipment-table-wrap domain-cards-table-wrap';
  wrap.scrollTop = initialScrollTop;
  wrap.addEventListener('scroll', () => onScrollTopChange(wrap.scrollTop));

  const table = createSharedTable({
    className: 'equipment-table domain-cards-table',
    columns: getDomainCardsTableColumns(),
    entries,
    emptyMessage,
    headCellClassName: 'equipment-table-head',
    emptyCellClassName: 'equipment-table-cell equipment-table-cell-empty',
    sortState,
    onSortChange,
    sortButtonClassName: 'equipment-sort-button',
    createRow: (entry) => {
      const row = createSharedTableRow();
      row.dataset.entryId = entry.id;
      domainCardSelectionController.bindRow({
        row,
        id: entry.id,
        selected: entry.id === selectedCardId,
        onSelect: onSelectedCardChange,
      });

      row.append(
        createDomainCardAcquiredCell(managers, entry, onOwnershipChange),
        createEquipmentTableCell(entry.title, 'equipment-table-cell-title'),
        createEquipmentTableCell(entry.level === undefined ? '-' : `L${entry.level}`),
        createEquipmentTableCell(entry.domainName),
        createEquipmentTableCell(humanizeLabel(entry.cardKind)),
      );
      return row;
    },
  });

  wrap.append(table);
  return wrap;
}

function createDomainCardAcquiredCell(
  managers: AppManagers,
  entry: DomainCardCatalogEntry,
  onOwnershipChange: () => void,
): HTMLTableCellElement {
  const cell = createEquipmentTableCell('', 'domain-cards-acquired-cell');
  const checkbox = createSharedInput();
  checkbox.type = 'checkbox';
  checkbox.checked = entry.isOwned;
  checkbox.disabled = !entry.isOwned && entry.canAcquire !== true;
  checkbox.dataset.cardId = entry.id;
  checkbox.setAttribute('aria-label', `${entry.isOwned ? 'Remove' : 'Acquire'} ${entry.title}`);
  const feedback = document.createElement('span');
  feedback.className = 'domain-cards-acquired-feedback';
  checkbox.addEventListener('click', (event) => event.stopPropagation());
  checkbox.addEventListener('change', () => {
    const requestedOwnership = checkbox.checked;
    const state = requestedOwnership
      ? managers.domainCardsManager.acquireCard(entry.id)
      : managers.domainCardsManager.removeCardAcquisition(entry.id);

    const canonicalIsOwned = state.owned.includes(entry.id);
    const canonicalEntry = managers.domainCardsManager.getSelectedCardDetails(entry.id);
    checkbox.checked = canonicalIsOwned;
    checkbox.disabled = !canonicalIsOwned && canonicalEntry?.canAcquire !== true;
    checkbox.setAttribute('aria-label', `${canonicalIsOwned ? 'Remove' : 'Acquire'} ${entry.title}`);
    if (canonicalIsOwned !== entry.isOwned) {
      onOwnershipChange();
      return;
    }

    feedback.textContent = canonicalEntry?.acquisitionBlockedReason
      ?? (checkbox.checked ? 'This card could not be removed.' : 'This card could not be acquired.');
  });
  cell.append(checkbox, feedback);
  return cell;
}

function createDomainCardsDetailContext(): HTMLElement {
  const eyebrow = document.createElement('p');
  eyebrow.className = 'view-eyebrow traits-detail-eyebrow';
  eyebrow.textContent = 'Selected card';
  return eyebrow;
}

function createDomainCardsDetailSection(card: DomainCardCatalogEntry | null): HTMLElement {
  if (!card) {
    const section = document.createElement('section');
    section.className = 'class-summary-section domain-cards-detail-section';
    section.append(createDomainCardsEmptyState('Select a card row to review its full details.'));
    return section;
  }

  return createCardDetailSurface(
    createCardDetail(buildCardDetailModel(card)),
    createDomainCardsDetailContext(),
  );
}

function createLoadoutDomainCardActionButton(
  managers: AppManagers,
  selectedCard: DomainCardCatalogEntry | null,
  onAction: () => void,
  note: HTMLElement,
): HTMLElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary-button domain-cards-action-button';
  button.textContent = 'To Vault';
  button.disabled = !selectedCard?.isOwned;
  button.hidden = !selectedCard?.isOwned;
  note.textContent = selectedCard
    ? 'Move the selected owned card from Loadout into Vault.'
    : 'Select a card in Loadout to move it into Vault.';
  button.addEventListener('click', () => {
    if (!selectedCard) {
      return;
    }
    managers.domainCardsManager.moveCardToVault(selectedCard.id);
    onAction();
  });
  return button;
}

function createVaultDomainCardActionButton(
  managers: AppManagers,
  selectedCard: DomainCardCatalogEntry | null,
  onAction: () => void,
  note: HTMLElement,
): HTMLElement {
  const loadoutState = managers.domainCardsManager.getLoadoutState();
  const loadoutIsFull = loadoutState.occupiedCount >= loadoutState.limit;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary-button domain-cards-action-button';
  button.textContent = 'To Loadout';
  button.disabled = !selectedCard?.isOwned || loadoutIsFull;
  button.hidden = !selectedCard?.isOwned;
  note.textContent = loadoutIsFull
    ? `Loadout is full (${loadoutState.occupiedCount}/${loadoutState.limit}). Move a card out before adding another.`
    : selectedCard
      ? 'Move the selected owned card from Vault into Loadout.'
      : 'Select a card in Vault to move it into Loadout.';
  button.addEventListener('click', () => {
    if (!selectedCard || loadoutIsFull) {
      return;
    }
    managers.domainCardsManager.moveCardToLoadout(selectedCard.id);
    onAction();
  });
  return button;
}

function createDomainCardsPrimaryActionButton(
  managers: AppManagers,
  section: DomainCardsSection,
  selectedCard: DomainCardCatalogEntry | null,
  onAction: () => void,
  note: HTMLElement,
): HTMLElement {
  if (!selectedCard?.isOwned) {
    const button = document.createElement('button');
    button.type = 'button';
    button.hidden = true;
    button.disabled = true;
    note.textContent = '';
    return button;
  }

  const placementSection = section === 'available' ? selectedCard?.location : section;
  return placementSection === 'loadout'
    ? createLoadoutDomainCardActionButton(managers, selectedCard, onAction, note)
    : createVaultDomainCardActionButton(managers, selectedCard, onAction, note);
}

function createDomainCardsActionBar(
  managers: AppManagers,
  activeSection: DomainCardsSection,
  onSectionChange: (section: DomainCardsSection) => void,
  section: DomainCardsSection,
  selectedCard: DomainCardCatalogEntry | null,
  onAction: () => void,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'domain-cards-action-bar';

  wrap.append(createDomainCardsSectionTabs(activeSection, onSectionChange));

  const actionGroup = document.createElement('div');
  actionGroup.className = 'domain-cards-action-group';
  const note = document.createElement('p');
  note.className = 'domain-cards-action-note';
  actionGroup.append(
    createDomainCardsPrimaryActionButton(
      managers,
      section,
      selectedCard,
      onAction,
      note,
    ),
    note,
  );

  wrap.append(actionGroup);
  return wrap;
}

function createDomainCardsIntro(view: AppView): HTMLElement {
  const intro = document.createElement('div');
  intro.className = 'class-intro';

  const eyebrow = document.createElement('p');
  eyebrow.className = 'view-eyebrow';
  eyebrow.textContent = 'Card overview';

  const title = document.createElement('h2');
  title.className = 'view-title';
  title.textContent = view.title;

  intro.append(eyebrow, title);
  return intro;
}

function createDomainCardsSummary(
  accessibleDomains: ReturnType<AppManagers['domainCardsManager']['getAccessibleDomains']>,
  selectedClassNames: string[],
  selectionsRemaining: number,
  ownedCount: number,
  loadoutState: ReturnType<AppManagers['domainCardsManager']['getLoadoutState']>,
  vaultCount: number,
): HTMLElement {
  const summary = document.createElement('div');
  summary.className = 'domain-cards-summary';

  const summaryItems = [
    `Class: ${selectedClassNames.length > 0 ? selectedClassNames.join(' • ') : 'Not selected'}`,
    `Domains: ${accessibleDomains.length > 0 ? accessibleDomains.map((entry) => entry.name).join(' • ') : 'None available yet'}`,
    `Selections Remaining: ${selectionsRemaining}`,
    `Owned: ${ownedCount}`,
    `Loadout: ${loadoutState.occupiedCount}/${loadoutState.limit}`,
    `Vault: ${vaultCount}`,
  ];

  for (const item of summaryItems) {
    const pill = document.createElement('p');
    pill.className = 'domain-cards-summary-pill';
    pill.textContent = item;
    summary.append(pill);
  }

  return summary;
}

function getDomainCardsSectionTitle(section: DomainCardsSection): string {
  if (section === 'available') {
    return 'Available';
  }

  return section === 'loadout' ? 'Loadout' : 'Vault';
}

function getDomainCardsReadySectionContent(
  section: DomainCardsSection,
  availableCards: DomainCardCatalogEntry[],
  loadoutCards: DomainCardCatalogEntry[],
  vaultCards: DomainCardCatalogEntry[],
  selectionsRemaining: number,
): DomainCardsSectionContent {
  if (section === 'available') {
    return {
      entries: availableCards,
      emptyMessage: 'No domain cards are available for the selected class domains in the active pack.',
      note: `Selections Remaining: ${selectionsRemaining}`,
    };
  }

  return section === 'loadout'
    ? {
      entries: loadoutCards,
      emptyMessage: 'No cards are in loadout yet.',
      note: 'Loadout will eventually hold the active cards the character brings into play.',
    }
    : {
      entries: vaultCards,
      emptyMessage: 'No cards are in vault yet.',
      note: 'Vault will eventually hold owned cards that are not currently in loadout.',
    };
}

function getDomainCardsSectionContent(
  managers: AppManagers,
  section: DomainCardsSection,
  availableCards: DomainCardCatalogEntry[],
  loadoutCards: DomainCardCatalogEntry[],
  vaultCards: DomainCardCatalogEntry[],
  selectionsRemaining: number,
): DomainCardsSectionContent {
  const packSnapshot = managers.packManager.getSnapshot();
  const accessibleDomains = managers.domainCardsManager.getAccessibleDomains();

  if (!packSnapshot.activePack) {
    return {
      entries: [],
      emptyMessage: 'Import a pack in Settings to browse domains and cards.',
      note: 'Pack data is required before card information can be shown.',
    };
  }

  if (accessibleDomains.length === 0) {
    return {
      entries: [],
      emptyMessage: managers.characterManager.hasPrimaryClassSelected()
        ? 'No accessible domains were resolved for the selected class in the active pack.'
        : 'Choose a primary class in Class / Subclass to unlock class domains.',
      note: 'Accessible domains come from manager-owned class state and active-pack rules.',
    };
  }

  return getDomainCardsReadySectionContent(section, availableCards, loadoutCards, vaultCards, selectionsRemaining);
}

function createDomainCardsSectionHeader(section: DomainCardsSection, noteText: string): HTMLElement {
  const sectionHeader = document.createElement('div');
  sectionHeader.className = 'equipment-section-header equipment-section-header-catalog';

  const headingGroup = document.createElement('div');
  headingGroup.className = 'equipment-catalog-heading-group';

  const sectionTitle = document.createElement('h3');
  sectionTitle.className = 'class-summary-heading';
  sectionTitle.textContent = getDomainCardsSectionTitle(section);

  const sectionNote = document.createElement('p');
  sectionNote.className = 'equipment-section-note';
  sectionNote.textContent = noteText;

  headingGroup.append(sectionTitle, sectionNote);
  sectionHeader.append(headingGroup);
  return sectionHeader;
}

function readDomainCardsSelectedCard(
  managers: AppManagers,
  cardId: string | undefined,
): DomainCardCatalogEntry | null {
  return managers.domainCardsManager.getSelectedCardDetails(cardId);
}

function getActiveDomainCardId(
  entries: DomainCardCatalogEntry[],
  selectedCardId: string | undefined,
): string | undefined {
  return selectedCardId && entries.some((entry) => entry.id === selectedCardId)
    ? selectedCardId
    : entries[0]?.id;
}

function createDomainCardsLayoutElements(): {
  layout: HTMLElement;
  tablePane: HTMLElement;
  sectionPanel: HTMLElement;
  detailsPane: HTMLElement;
} {
  const layout = document.createElement('div');
  layout.className = 'traits-layout domain-cards-layout';

  const tablePane = document.createElement('div');
  tablePane.className = 'traits-table-pane domain-cards-table-pane';

  const sectionPanel = document.createElement('section');
  sectionPanel.className = 'equipment-section domain-cards-section';
  markBuildCompletionTarget(sectionPanel, [
    'domains-cards.starting-selections',
    'domains-cards.pending-grants',
  ]);

  const detailsPane = document.createElement('div');
  detailsPane.className = 'traits-details-pane domain-cards-details-pane';

  return {
    layout,
    tablePane,
    sectionPanel,
    detailsPane,
  };
}

export function createDomainCardsMessage(
  view: AppView,
  managers: AppManagers,
  sessionState: AppSessionUiState['domainCards'],
  onSectionChange: (section: DomainCardsSection) => void,
  onFilterChange: (section: DomainCardsSection, filters: DomainCardsFilterState) => void,
  onSortChange: (section: DomainCardsSection, sortState: DomainCardsSortState) => void,
  onSelectedCardChange: (section: DomainCardsSection, cardId: string) => void,
  onAction: () => void,
): HTMLElement {
  const packSnapshot = managers.packManager.getSnapshot();
  const cardsState = managers.domainCardsManager.getCardState();
  const ownership = managers.domainCardsManager.getOwnershipReadModel();
  const loadoutState = managers.domainCardsManager.getLoadoutState();
  const accessibleDomains = managers.domainCardsManager.getAccessibleDomains();
  const selectionsRemaining = managers.domainCardsManager.getSelectionsRemaining();
  const availableCards = managers.domainCardsManager.getAvailableCardCatalog();
  const loadoutCards = managers.domainCardsManager.getLoadoutCards();
  const vaultCards = managers.domainCardsManager.getVaultCards();
  const effectiveSection = sessionState.section;
  const sectionContent = getDomainCardsSectionContent(
    managers,
    effectiveSection,
    availableCards,
    loadoutCards,
    vaultCards,
    selectionsRemaining,
  );
  const selectedClassNames = Array.from(new Set(
    accessibleDomains
      .map((entry) => entry.className)
      .filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0),
  ));

  const wrapper = document.createElement('section');
  wrapper.className = 'view-card domain-cards-card';

  const currentFilters = sessionState.filters[effectiveSection] ?? {};
  const currentSort = sessionState.sort[effectiveSection];
  const filteredEntries = filterDomainCardEntries(effectiveSection, sectionContent.entries, currentFilters);
  const visibleEntries = sortDomainCardEntries(filteredEntries, currentSort);
  const { layout, tablePane, sectionPanel, detailsPane } = createDomainCardsLayoutElements();

  sectionPanel.append(createDomainCardsSectionHeader(effectiveSection, sectionContent.note));

  let selectedCardId = sessionState.selectedCardIds[effectiveSection];
  const activeCardId = getActiveDomainCardId(visibleEntries, selectedCardId);
  selectedCardId = activeCardId;
  let activeCard = readDomainCardsSelectedCard(managers, activeCardId);

  let actionBar = createDomainCardsActionBar(
    managers,
    effectiveSection,
    onSectionChange,
    effectiveSection,
    activeCard,
    onAction,
  );
  sectionPanel.append(actionBar);
  sectionPanel.append(createDomainCardsFilterControls(
    sectionContent.entries,
    currentFilters,
    (filters) => onFilterChange(effectiveSection, filters),
  ));

  detailsPane.append(createDomainCardsDetailSection(activeCard));

  const tableWrap = createDomainCardsTable(
    managers,
    visibleEntries,
    sectionContent.entries.length === 0 ? sectionContent.emptyMessage : 'No cards match the current filters.',
    currentSort,
    (sortState) => onSortChange(effectiveSection, sortState),
    activeCard?.id,
    (cardId) => {
      selectedCardId = cardId;
      activeCard = readDomainCardsSelectedCard(managers, cardId);

      const rows = findElementsByClassName<HTMLTableRowElement>(tableWrap, 'equipment-table-row');

      for (const row of rows) {
        setEquipmentTableRowSelected(row, row.dataset.entryId === selectedCardId);
      }

      const nextActionBar = createDomainCardsActionBar(
        managers,
        effectiveSection,
        onSectionChange,
        effectiveSection,
        activeCard,
        onAction,
      );
      actionBar.replaceChildren(...nextActionBar.children);
      detailsPane.replaceChildren(createDomainCardsDetailSection(activeCard));
      onSelectedCardChange(effectiveSection, cardId);
    },
    sessionState.scrollTops?.[effectiveSection] ?? 0,
    (scrollTop) => {
      sessionState.scrollTops ??= {};
      sessionState.scrollTops[effectiveSection] = scrollTop;
    },
    onAction,
  );
  sectionPanel.append(tableWrap);
  tablePane.append(sectionPanel);

  layout.append(tablePane, detailsPane);
  wrapper.append(
    createDomainCardsIntro(view),
    createDomainCardsSummary(
      accessibleDomains,
      selectedClassNames,
      selectionsRemaining,
      ownership.ownedDomainCardIds.length,
      loadoutState,
      cardsState.vault.length,
    ),
    layout,
  );
  return wrapper;
}
