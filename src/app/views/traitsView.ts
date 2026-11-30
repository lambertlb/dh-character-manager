import type {
  AppManagers,
  AppView,
  CharacterTraitId,
  PersistedEnhancementContribution,
  TraitsPackReadModel as TraitViewCatalog,
  TraitsPackReadModelEntry as TraitViewEntry,
  TraitBaseSpreadValidation,
  TraitBreakdown,
} from '../types';
import { readTraitsPackReadModel } from '../packReadModels';

import {
  createInfoControl,
  createSelectionController,
  createSharedRowHeaderCell,
  createSharedTable,
  createSharedTableCell,
  createSharedTableRow,
  findElementsByClassName,
  formatSignedValue,
  humanizeLabel,
  markBuildCompletionTarget,
} from './shared';

function formatEquipmentItemLabel(sourceId: string): string {
  const sourceParts = sourceId.split(':').filter(Boolean);

  if (sourceParts.length < 2) {
    return humanizeLabel(sourceId);
  }

  const [itemType, ...itemNameParts] = sourceParts;
  const itemName = humanizeLabel(itemNameParts.join(' '));
  const itemTypeLabel = humanizeLabel(itemType);

  return [itemName, itemTypeLabel].filter(Boolean).join(' ').trim();
}

export function formatTraitContributionSourceLabel(entry: Pick<PersistedEnhancementContribution, 'sourceKind' | 'sourceId'>): string {
  const sourceKindLabel = humanizeLabel(entry.sourceKind);
  const sourceLabel = entry.sourceKind === 'equipment'
    ? formatEquipmentItemLabel(entry.sourceId)
    : humanizeLabel(entry.sourceId);

  return `${sourceKindLabel} · ${sourceLabel}`;
}

export function formatTraitContributionLine(entry: PersistedEnhancementContribution): string {
  const value = entry.amount.kind === 'fixed' ? entry.amount.value : 0;
  const signedValue = entry.operation === 'subtract' ? -value : value;
  const amount = signedValue >= 0 ? `+${signedValue}` : String(signedValue);
  return `${amount} ${formatTraitContributionSourceLabel(entry)}`;
}

function formatTraitContributionProvenanceLabel(
  entry: Pick<PersistedEnhancementContribution, 'sourceKind' | 'sourceId' | 'appliedAtLevel'>,
): string {
  if ((entry.sourceKind === 'leveling' || entry.sourceKind === 'advancement')
    && typeof entry.appliedAtLevel === 'number'
    && Number.isFinite(entry.appliedAtLevel)
    && entry.sourceId.startsWith('request:')) {
    return `Level ${entry.appliedAtLevel} advancement via ${humanizeLabel(entry.sourceId)}`;
  }

  return formatTraitContributionSourceLabel(entry);
}

export function formatTraitContributionProvenanceLine(entry: PersistedEnhancementContribution): string {
  const value = entry.amount.kind === 'fixed' ? entry.amount.value : 0;
  const signedValue = entry.operation === 'subtract' ? -value : value;
  const amount = signedValue >= 0 ? `+${signedValue}` : String(signedValue);
  return `${amount} from ${formatTraitContributionProvenanceLabel(entry)}`;
}

export function getTraitSuggestionPreviewEntries(
  traits: Array<{ id: CharacterTraitId; name: string }>,
  suggestedTraits: Record<CharacterTraitId, number> | null,
): string[] {
  if (!suggestedTraits) {
    return [];
  }

  return traits.flatMap((trait) => {
    const value = suggestedTraits[trait.id];

    return typeof value === 'number'
      ? [`${trait.name} ${formatSignedValue(value)}`]
      : [];
  });
}

export function getTraitSuggestionPreviewText(
  traits: Array<{ id: CharacterTraitId; name: string }>,
  suggestedTraits: Record<CharacterTraitId, number> | null,
): string {
  const entries = getTraitSuggestionPreviewEntries(traits, suggestedTraits);
  return entries.length > 0 ? `Suggested: ${entries.join(', ')}` : '';
}

export const readTraitViewCatalog = readTraitsPackReadModel;

const TRAIT_ROW_INTERACTIVE_SELECTOR = 'button, input, select, textarea, a, [role="button"]';
const traitSelectionController = createSelectionController({
  selectedClassName: 'traits-row-selected',
  interactiveSelector: TRAIT_ROW_INTERACTIVE_SELECTOR,
});

function setTraitTableRowSelected(row: HTMLTableRowElement, selected: boolean): void {
  traitSelectionController.setSelected(row, selected);
}

export function shouldSelectTraitRowFromClickTarget(target: EventTarget | null): boolean {
  return traitSelectionController.shouldActivate(target);
}

function createTraitTableRow(options: {
  trait: TraitViewEntry;
  breakdown: TraitBreakdown;
  selected: boolean;
  onSelect: (traitId: CharacterTraitId) => void;
  onBaseChange: (traitId: CharacterTraitId, value: number) => void;
}): HTMLTableRowElement {
  const row = createSharedTableRow('traits-row');
  row.className = 'traits-row';
  row.dataset.traitId = options.trait.id;
  traitSelectionController.bindRow({
    row,
    id: options.trait.id,
    selected: options.selected,
    onSelect: (traitId) => {
      options.onSelect(traitId as CharacterTraitId);
    },
  });

  const traitCell = createSharedRowHeaderCell('traits-cell traits-cell--name');

  const traitName = document.createElement('span');
  traitName.className = 'traits-trait-name';
  traitName.textContent = options.trait.name;
  traitCell.append(traitName);

  const baseCell = createSharedTableCell('', 'traits-cell traits-value-cell');

  const baseControl = document.createElement('div');
  baseControl.className = 'traits-base-control';

  const decrementButton = document.createElement('button');
  decrementButton.type = 'button';
  decrementButton.className = 'traits-base-button';
  decrementButton.textContent = '-';
  decrementButton.setAttribute('aria-label', `Decrease ${options.trait.name} base trait value`);
  decrementButton.addEventListener('click', () => {
    options.onSelect(options.trait.id);
    options.onBaseChange(options.trait.id, options.breakdown.base - 1);
  });

  const baseValue = document.createElement('button');
  baseValue.type = 'button';
  baseValue.className = 'traits-base-value';
  baseValue.textContent = String(options.breakdown.base);
  baseValue.setAttribute('aria-label', `${options.trait.name} base trait value ${options.breakdown.base}`);
  baseValue.addEventListener('click', () => {
    options.onSelect(options.trait.id);
  });

  const incrementButton = document.createElement('button');
  incrementButton.type = 'button';
  incrementButton.className = 'traits-base-button';
  incrementButton.textContent = '+';
  incrementButton.setAttribute('aria-label', `Increase ${options.trait.name} base trait value`);
  incrementButton.addEventListener('click', () => {
    options.onSelect(options.trait.id);
    options.onBaseChange(options.trait.id, options.breakdown.base + 1);
  });

  baseControl.append(decrementButton, baseValue, incrementButton);
  baseCell.append(baseControl);

  const levelingCell = createSharedTableCell('', 'traits-cell traits-value-cell');
  levelingCell.textContent = String(options.breakdown.leveling);

  const externalCell = createSharedTableCell('', 'traits-cell traits-value-cell');
  externalCell.textContent = String(options.breakdown.external);

  const totalCell = createSharedTableCell('', 'traits-cell traits-value-cell traits-value-cell--total');
  const totalValue = document.createElement('span');
  totalValue.textContent = String(options.breakdown.total);
  totalCell.append(totalValue);

  const infoCell = createSharedTableCell('', 'traits-cell traits-cell--info');
  const infoButton = createInfoControl(
    createTraitInfoPanelContent(options.trait, options.breakdown),
    totalValue,
  );
  infoCell.append(infoButton);

  row.append(traitCell, baseCell, levelingCell, externalCell, totalCell, infoCell);
  return row;
}

function createTraitsValidationPanel(validation: TraitBaseSpreadValidation): HTMLElement {
  const panel = document.createElement('div');
  panel.className = 'traits-validation-panel';
  panel.dataset.tone = validation.isValid ? 'success' : 'warning';

  const heading = document.createElement('p');
  heading.className = 'traits-validation-heading';
  heading.textContent = validation.isValid ? 'Spread ready' : 'Spread needs adjustment';

  const body = document.createElement('p');
  body.className = 'traits-validation-copy';
  body.textContent = validation.message;

  panel.append(heading, body);
  return panel;
}

export function createTraitInfoPanelContent(
  trait: TraitViewEntry,
  breakdown: TraitBreakdown,
): { title: string; subtitle: string; lines: string[] } {
  const contributionLines = breakdown.contributions.length === 0
    ? ['Only the base value is contributing.']
    : breakdown.contributions.map(formatTraitContributionProvenanceLine);

  return {
    title: trait.name,
    subtitle: 'Trait breakdown',
    lines: [
      `Base value: ${breakdown.base}`,
      ...contributionLines,
      `Total: ${breakdown.total}`,
    ],
  };
}

function createTraitsRequestSection(
  catalog: TraitViewCatalog,
  managers: AppManagers,
  onChange: () => void,
): HTMLElement | null {
  const pendingRequests = managers.traitsManager.getPendingTraitBonusRequests();
  const activeRequest = managers.traitsManager.getActiveTraitBonusRequest();

  if (!activeRequest) {
    return null;
  }

  const activeIndex = pendingRequests.findIndex((request) => request.id === activeRequest.id);
  const requestPosition = activeIndex >= 0 ? activeIndex + 1 : 1;
  const activeSelections = managers.traitsManager.getActiveTraitBonusSelections();
  const activeSelectionSet = new Set(activeSelections);
  const section = document.createElement('section');
  section.className = 'traits-request-section';
  markBuildCompletionTarget(section, ['traits.pending-grants']);
  section.append(
    createTraitsRequestHeader(requestPosition, pendingRequests.length),
    createTraitsRequestSelectionRow(catalog, activeSelections),
    createTraitsRequestTraitGrid(catalog, managers, activeSelectionSet, activeSelections.length, onChange),
    createTraitsRequestFooter(managers, activeSelections.length, onChange),
  );
  return section;
}

function createTraitsRequestHeader(requestPosition: number, requestCount: number): HTMLElement {
  const header = document.createElement('div');
  header.className = 'traits-request-header';

  const eyebrow = document.createElement('p');
  eyebrow.className = 'traits-request-eyebrow';
  eyebrow.textContent = 'Pending trait bonus';

  const title = document.createElement('h3');
  title.className = 'traits-request-title';
  title.textContent = requestCount > 1
    ? `Request ${requestPosition} of ${requestCount}`
    : 'Active request';

  const summary = document.createElement('p');
  summary.className = 'traits-request-copy';
  summary.textContent = 'Choose exactly two eligible traits, then Apply to resolve the active request.';

  header.append(eyebrow, title, summary);

  if (requestCount > 1) {
    const progress = document.createElement('p');
    progress.className = 'traits-request-progress';
    progress.textContent = `${requestCount} trait-bonus requests are pending. Resolve them one at a time so later requests can see new marks.`;
    header.append(progress);
  }

  return header;
}

function createTraitsRequestSelectionRow(
  catalog: TraitViewCatalog,
  activeSelections: CharacterTraitId[],
): HTMLElement {
  const activeSelectionNames = activeSelections.map((traitId) => (
    catalog.traits.find((entry) => entry.id === traitId)?.name ?? traitId
  ));
  const selectionRow = document.createElement('div');
  selectionRow.className = 'traits-request-selection-row';

  const selectionLabel = document.createElement('span');
  selectionLabel.className = 'traits-request-selection-label';
  selectionLabel.textContent = 'Selected';

  const selectionChips = document.createElement('div');
  selectionChips.className = 'traits-request-selection-chips';

  if (activeSelectionNames.length > 0) {
    for (const name of activeSelectionNames) {
      const chip = document.createElement('span');
      chip.className = 'traits-request-chip';
      chip.textContent = name;
      selectionChips.append(chip);
    }
  } else {
    const empty = document.createElement('span');
    empty.className = 'traits-request-selection-empty';
    empty.textContent = 'No traits selected yet';
    selectionChips.append(empty);
  }

  selectionRow.append(selectionLabel, selectionChips);
  return selectionRow;
}

function createTraitsRequestTraitGrid(
  catalog: TraitViewCatalog,
  managers: AppManagers,
  activeSelectionSet: Set<CharacterTraitId>,
  selectionCount: number,
  onChange: () => void,
): HTMLElement {
  const traitGrid = document.createElement('div');
  traitGrid.className = 'traits-request-trait-grid';

  for (const trait of catalog.traits) {
    const selected = activeSelectionSet.has(trait.id);
    const eligible = managers.traitsManager.isTraitBonusTraitEligible(trait.id);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'traits-request-trait-button';
    button.dataset.selected = String(selected);
    button.dataset.eligible = String(eligible);
    button.textContent = trait.name;
    button.setAttribute('aria-pressed', String(selected));
    button.disabled = !selected && (!eligible || selectionCount >= 2);
    button.addEventListener('click', () => {
      managers.traitsManager.toggleTraitBonusSelection(trait.id);
      onChange();
    });
    traitGrid.append(button);
  }

  return traitGrid;
}

function createTraitsRequestFooter(
  managers: AppManagers,
  selectionCount: number,
  onChange: () => void,
): HTMLElement {
  const footer = document.createElement('div');
  footer.className = 'traits-request-footer';

  const status = document.createElement('p');
  status.className = 'traits-request-status';
  status.textContent = selectionCount === 2
    ? 'Apply is ready.'
    : `Select ${2 - selectionCount} more trait${2 - selectionCount === 1 ? '' : 's'} to enable Apply.`;

  const applyButton = document.createElement('button');
  applyButton.type = 'button';
  applyButton.className = 'traits-request-apply-button';
  applyButton.textContent = 'Apply';
  applyButton.disabled = selectionCount !== 2;
  applyButton.addEventListener('click', () => {
    managers.traitsManager.applyPendingTraitBonusRequest();
    onChange();
  });

  footer.append(status, applyButton);
  return footer;
}

function createTraitDetailSection(
  trait: TraitViewEntry,
): HTMLElement {
  const section = document.createElement('section');
  section.className = 'class-summary-section traits-detail-section';

  const header = document.createElement('div');
  header.className = 'class-summary-header';

  const eyebrow = document.createElement('p');
  eyebrow.className = 'view-eyebrow traits-detail-eyebrow';
  eyebrow.textContent = 'Selected trait';

  const title = document.createElement('h3');
  title.className = 'class-detail-heading';
  title.textContent = trait.name;

  const description = document.createElement('p');
  description.className = 'class-detail-copy';
  description.textContent = trait.description;

  header.append(eyebrow, title, description);
  section.append(header);
  return section;
}

function createTraitsTableSection(
  catalog: TraitViewCatalog,
  selectedTraitId: CharacterTraitId,
  managers: AppManagers,
  onSelectTrait: (traitId: CharacterTraitId) => void,
): HTMLElement {
  const validation = managers.traitsManager.getBaseTraitValidation();
  const classSuggestions = managers.traitsManager.getClassSuggestedTraits();
  const section = document.createElement('section');
  section.className = 'traits-table-section';
  markBuildCompletionTarget(section, ['traits.starting-spread']);

  const header = document.createElement('div');
  header.className = 'traits-table-header';

  const heading = document.createElement('h3');
  heading.className = 'class-summary-heading';
  heading.textContent = 'Traits';

  const reminder = document.createElement('p');
  reminder.className = 'traits-spread-reminder';
  reminder.textContent = 'Standard spread: +2, +1, +1, +0, +0, -1.';

  const validationPanel = createTraitsValidationPanel(validation);

  header.append(heading, reminder, validationPanel);

  if (classSuggestions) {
    const suggestionsPanel = document.createElement('div');
    suggestionsPanel.className = 'traits-suggestions-panel';

    const suggestionPreview = document.createElement('div');
    suggestionPreview.className = 'traits-suggestions-preview';
    suggestionPreview.textContent = getTraitSuggestionPreviewText(catalog.traits, classSuggestions);

    const applyButton = document.createElement('button');
    applyButton.type = 'button';
    applyButton.className = 'traits-suggestions-button';
    applyButton.textContent = 'Apply class suggestions';
    applyButton.addEventListener('click', () => {
      managers.traitsManager.applyClassSuggestions();
      onSelectTrait(selectedTraitId);
    });

    suggestionsPanel.append(suggestionPreview, applyButton);
    header.append(suggestionsPanel);
  }

  const table = createSharedTable({
    className: 'traits-table',
    columns: ['Trait', 'Base', 'Leveling', 'External', 'Total', 'Info'].map((label) => ({ label })),
    entries: catalog.traits,
    emptyMessage: 'No traits are available in the active pack.',
    headCellClassName: 'traits-header-cell',
    createRow: (trait) => createTraitTableRow({
      trait,
      breakdown: managers.traitsManager.getTraitBreakdown(trait.id),
      selected: trait.id === selectedTraitId,
      onSelect: onSelectTrait,
      onBaseChange: (traitId, value) => {
        managers.traitsManager.setBaseTrait(traitId, value);
        onSelectTrait(traitId);
      },
    }),
  });
  section.append(header, table);

  return section;
}

export function createTraitsMessage(
  view: AppView,
  managers: AppManagers,
  selectedTraitId: CharacterTraitId | null,
  onSelectTrait: (traitId: CharacterTraitId) => void,
  onRequestChange: () => void,
): HTMLElement {
  const catalog = managers.packManager.getTraitsPackReadModel();
  let activeTrait = catalog.traits.find((entry) => entry.id === selectedTraitId) ?? catalog.traits[0] ?? null;

  const wrapper = document.createElement('section');
  wrapper.className = 'view-card traits-card';

  const intro = document.createElement('div');
  intro.className = 'class-intro';

  const eyebrow = document.createElement('p');
  eyebrow.className = 'view-eyebrow';
  eyebrow.textContent = 'Trait overview';

  const title = document.createElement('h2');
  title.className = 'view-title';
  title.textContent = view.title;

  intro.append(eyebrow, title);

  const requestSection = createTraitsRequestSection(catalog, managers, onRequestChange);
  const layout = document.createElement('div');
  layout.className = 'traits-layout';

  const tablePane = document.createElement('div');
  tablePane.className = 'traits-table-pane';

  const detailsPane = document.createElement('div');
  detailsPane.className = 'traits-details-pane';

  const updateSelectedTraitUi = (traitId: CharacterTraitId): void => {
    activeTrait = catalog.traits.find((entry) => entry.id === traitId) ?? activeTrait;

    if (!activeTrait) {
      return;
    }

    const rows = findElementsByClassName<HTMLTableRowElement>(tablePane, 'traits-row');

    for (const row of rows) {
      setTraitTableRowSelected(row, row.dataset.traitId === traitId);
    }

    detailsPane.replaceChildren(createTraitDetailSection(activeTrait));
  };

  if (activeTrait) {
    tablePane.append(createTraitsTableSection(
      catalog,
      activeTrait.id,
      managers,
      (traitId) => {
        updateSelectedTraitUi(traitId);
        onSelectTrait(traitId);
      },
    ));
  }

  if (activeTrait) {
    detailsPane.append(createTraitDetailSection(activeTrait));
  }

  layout.append(tablePane, detailsPane);
  wrapper.append(intro);

  if (requestSection) {
    wrapper.append(requestSection);
  }

  wrapper.append(layout);
  return wrapper;
}
