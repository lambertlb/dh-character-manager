import type {
  AppManagers,
  AppView,
  ProfileTrainingSummary,
  ProfileTrainingOptionModel,
  LevelingTierReadModel,
  LevelingOptionRowReadModel,
  LevelingViewModel,
  LevelingStancePick,
} from '../types';

import {
  createInfoRow,
  createNumberStepper,
  createSharedInput,
  markBuildCompletionTarget,
} from './shared';

function createCompanionTrainingSection(
  model: ProfileTrainingSummary,
  onChange: (optionId: string, boxId: string, selected: boolean) => void,
): HTMLElement | null {
  if (!model.active) {
    return null;
  }

  const card = document.createElement('section');
  card.className = 'companion-training-card';
  card.dataset.scrollRole = 'leveling-companion-training';
  markBuildCompletionTarget(card, ['leveling.companion-training']);

  const header = document.createElement('div');
  header.className = 'companion-training-header';

  const label = document.createElement('p');
  label.className = 'companion-training-kicker';
  label.textContent = 'Ranger Companion Training';

  const title = document.createElement('h3');
  title.className = 'companion-training-title';
  title.textContent = 'Training';

  const intro = document.createElement('p');
  intro.className = 'companion-training-intro';
  intro.textContent = 'When your character levels up, mark a companion training box to improve your Ranger Companion.';

  const status = document.createElement('p');
  status.className = 'companion-training-status';
  status.textContent = `Selected ${model.selectedCount} of ${model.allowance}; ${model.remainingPicks} remaining.`;

  header.append(label, title);

  const optionList = document.createElement('div');
  optionList.className = 'companion-training-option-list';

  for (const option of model.options) {
    optionList.append(createCompanionTrainingOptionRow(option, onChange));
  }

  card.append(header, intro, status, optionList);

  return card;
}

function createCompanionTrainingOptionRow(
  option: ProfileTrainingOptionModel,
  onChange: (optionId: string, boxId: string, selected: boolean) => void,
): HTMLElement {
  const item = document.createElement('div');
  item.className = 'companion-training-option-row';
  item.dataset.optionId = option.id;

  const renderedBoxes = Array.from({ length: option.maxSelections }, (_, index) => option.boxes[index] ?? {
    id: `companion-training:${option.id}:${index + 1}`,
    selected: false,
    disabled: true,
  });

  const boxes = document.createElement('div');
  boxes.className = 'companion-training-boxes';
  boxes.append(createCheckboxBundle(
    renderedBoxes.map((box) => box.id),
    new Set(renderedBoxes.filter((box) => box.selected).map((box) => box.id)),
    (boxId) => renderedBoxes.find((box) => box.id === boxId)?.disabled ?? false,
    (boxId, selected) => {
      onChange(option.id, boxId, selected);
    },
    'leveling-companion-input',
  ));

  const optionBody = document.createElement('div');
  optionBody.className = 'companion-training-option-copy';

  const optionName = document.createElement('span');
  optionName.className = 'companion-training-option-name';
  optionName.textContent = `${option.name}: `;

  const optionDescription = document.createElement('span');
  optionDescription.className = 'companion-training-option-description';
  optionDescription.textContent = option.text;

  const optionText = document.createElement('p');
  optionText.className = 'companion-training-option-text';
  optionText.append(optionName, optionDescription);

  optionBody.append(optionText);
  item.append(boxes, optionBody);

  return item;
}

function createCheckboxBundle(
  boxIds: string[],
  selectedBoxIds: Set<string>,
  isBoxDisabled: (boxId: string) => boolean,
  onChange: (boxId: string, selected: boolean) => void,
  restorableRole?: 'leveling-companion-input',
): HTMLElement {
  const bundle = document.createElement('div');
  bundle.className = 'bundle';

  for (const [index, boxId] of boxIds.entries()) {
    const label = document.createElement('label');
    label.className = 'chk';

    const input = createSharedInput();
    input.type = 'checkbox';
    input.className = 'chk-input';
    input.checked = selectedBoxIds.has(boxId);
    input.disabled = isBoxDisabled(boxId);
    if (restorableRole) {
      input.dataset.role = restorableRole;
      input.dataset.restorableKey = boxId;
    }
    input.setAttribute('aria-label', `Selection ${index + 1} of ${boxIds.length}`);
    input.addEventListener('change', () => {
      onChange(boxId, input.checked);
    });

    const visual = document.createElement('span');
    visual.className = 'chk-box';

    label.append(input, visual);
    bundle.append(label);
  }

  return bundle;
}

export function createLevelingMessage(view: AppView, managers: AppManagers): HTMLElement {
  const packSnapshot = managers.packManager.getSnapshot();
  const levelingModel = managers.levelingManager.getLevelingViewModel();
  const tiers = levelingModel.tiers;

  const wrapper = document.createElement('section');
  wrapper.className = 'view-card leveling-card';
  wrapper.append(
    createLevelingIntro(view),
    createLevelingPanel(tiers, packSnapshot.activePack?.name ?? null, levelingModel, managers),
  );
  return wrapper;
}

function createLevelingIntro(view: AppView): HTMLElement {
  const intro = document.createElement('div');
  intro.className = 'leveling-intro';

  const eyebrow = document.createElement('p');
  eyebrow.className = 'view-eyebrow';
  eyebrow.textContent = 'Advancement overview';

  const title = document.createElement('h2');
  title.className = 'view-title';
  title.textContent = view.title;

  const body = document.createElement('p');
  body.className = 'view-description';
  body.textContent = 'Advancement overview from the active pack.';

  intro.append(eyebrow, title, body);
  return intro;
}

function createLevelingPanel(
  tiers: LevelingTierReadModel[],
  activePackName: string | null,
  levelingModel: LevelingViewModel,
  managers: AppManagers,
): HTMLElement {
  const panel = document.createElement('div');
  panel.className = 'leveling-panel';
  const levelRow = createLevelRow(tiers, activePackName, levelingModel, managers);
  const tiersGrid = createTiersGrid(tiers, activePackName, levelingModel, managers);
  const companionTrainingSection = createCompanionTrainingSection(
    levelingModel.profileTraining,
    (optionId, boxId, selected) => {
      managers.levelingManager.setCompanionTrainingBoxSelected(optionId, boxId, selected);
    },
  );

  panel.append(levelRow, tiersGrid);
  if (levelingModel.stancePicks?.length) {
    panel.append(createStanceTrainingSection(
      levelingModel.stancePicks,
      levelingModel.stancePicksAvailable === true,
      (level, stanceId) => managers.levelingManager.setStancePick(level, stanceId),
    ));
  }

  if (companionTrainingSection) {
    panel.append(companionTrainingSection);
  }

  return panel;
}

function createStanceTrainingSection(
  picks: LevelingStancePick[],
  available: boolean,
  choose: AppManagers['levelingManager']['setStancePick'],
): HTMLElement {
  const section = document.createElement('section');
  section.className = 'companion-training-card';
  const title = document.createElement('h3');
  title.className = 'companion-training-title';
  title.textContent = 'Learn Martial Stances';
  section.append(title);
  if (!available) {
    const guidance = document.createElement('p');
    guidance.textContent = 'Choose two Tier 1 stances in Class / Subclass first.';
    section.append(guidance);
  }
  for (const pick of picks) section.append(createStancePickRow(pick, available, choose));
  return section;
}

function createStancePickRow(
  pick: LevelingStancePick,
  available: boolean,
  choose: AppManagers['levelingManager']['setStancePick'],
): HTMLElement {
  const row = document.createElement('label');
  row.className = 'class-feature-choice-row';
  row.textContent = `Level ${pick.level}`;
  const select = document.createElement('select');
  select.className = 'class-selector-input';
  select.setAttribute('aria-label', `Martial Stance learned at level ${pick.level}`);
  select.disabled = !available;
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = 'Choose a stance';
  select.append(placeholder);
  for (const stance of pick.options) {
    const option = document.createElement('option');
    option.value = stance.id;
    option.textContent = stance.name;
    select.append(option);
  }
  select.value = pick.stanceId ?? '';
  select.addEventListener('change', () => choose(pick.level, select.value || null));
  row.append(select);
  const selectedStance = pick.options.find(stance => stance.id === pick.stanceId);
  if (selectedStance) {
    const rules = document.createElement('span');
    rules.className = 'class-feature-choice-help';
    rules.textContent = selectedStance.text;
    row.append(rules);
  }
  return row;
}

function createLevelRow(
  tiers: LevelingTierReadModel[],
  activePackName: string | null,
  levelingModel: LevelingViewModel,
  managers: AppManagers,
): HTMLElement {
  const levelRow = document.createElement('section');
  levelRow.className = 'level-row';
  levelRow.append(
    createLevelDisplay(tiers, levelingModel, managers),
    createTierUnlockChips(tiers, activePackName, levelingModel),
  );
  return levelRow;
}

function createLevelDisplay(
  tiers: LevelingTierReadModel[],
  levelingModel: LevelingViewModel,
  managers: AppManagers,
): HTMLElement {
  const levelDisplay = document.createElement('div');
  levelDisplay.className = 'level-display';

  const levelLabel = document.createElement('p');
  levelLabel.className = 'level-display-label';
  levelLabel.textContent = 'Level';

  const levelControls = document.createElement('div');
  levelControls.className = 'level-display-controls';

  let levelInput: HTMLInputElement;
  const stepper = createNumberStepper({
    value: String(levelingModel.currentLevel),
    inputClassName: 'level-display-input',
    buttonClassName: 'level-step-button',
    decreaseLabel: 'Decrease level',
    increaseLabel: 'Increase level',
    ariaLabel: 'Level',
    min: 1,
    max: 10,
    step: 1,
    disabled: tiers.length === 0,
    onChange: (value) => {
      const numericValue = value.replace(/[^0-9]/g, '');
      if (levelInput.value !== numericValue) {
        levelInput.value = numericValue;
      }
      managers.levelingManager.setLevel(Number(numericValue), tiers);
    },
  });
  levelInput = stepper.input;
  levelInput.dataset.role = 'level-input';
  levelInput.setAttribute('pattern', '[0-9]*');
  const levelMeta = document.createElement('p');
  levelMeta.className = 'level-display-meta';
  levelMeta.textContent = tiers.length > 0
    ? `Remaining ${levelingModel.totalRemaining} of ${levelingModel.totalBudget}`
    : levelingModel.characterName;

  levelControls.append(...Array.from(stepper.element.children));
  levelDisplay.append(levelLabel, levelControls, levelMeta);
  return levelDisplay;
}

function createTierUnlockChips(
  tiers: LevelingTierReadModel[],
  activePackName: string | null,
  levelingModel: LevelingViewModel,
): HTMLElement {
  const tierChips = document.createElement('div');
  tierChips.className = 'tier-unlock-chips';

  if (tiers.length > 0) {
    for (const tier of tiers) {
      const unlocked = tier.unlocked;
      const chip = document.createElement('div');
      chip.className = 'tier-unlock-chip';
      chip.dataset.unlocked = unlocked ? 'true' : 'false';

      const chipLabel = document.createElement('span');
      chipLabel.className = 'tier-unlock-chip-label';
      chipLabel.textContent = `Tier ${tier.tier}`;

      const chipValue = document.createElement('span');
      chipValue.className = 'tier-unlock-chip-value';
      chipValue.textContent = unlocked ? 'Unlocked' : `L${tier.levelRange[0]}`;

      chip.append(chipLabel, chipValue);
      tierChips.append(chip);
    }
  } else {
    const chip = document.createElement('div');
    chip.className = 'tier-unlock-chip tier-unlock-chip-empty';
    chip.textContent = activePackName ? 'No advancement tiers in active pack' : 'Load a pack to see tiers';
    tierChips.append(chip);
  }

  return tierChips;
}

function createTiersGrid(
  tiers: LevelingTierReadModel[],
  activePackName: string | null,
  levelingModel: LevelingViewModel,
  managers: AppManagers,
): HTMLElement {
  const tiersGrid = document.createElement('div');
  tiersGrid.className = 'tiers-grid';
  markBuildCompletionTarget(tiersGrid, ['leveling.advancement-budget']);

  if (!activePackName || tiers.length === 0) {
    tiersGrid.append(createLevelingEmptyState(activePackName));
    return tiersGrid;
  }

  for (const tier of tiers) {
    tiersGrid.append(createLevelingTierCard(tiers, tier, managers));
  }

  return tiersGrid;
}

function createLevelingEmptyState(activePackName: string | null): HTMLElement {
  const emptyState = document.createElement('section');
  emptyState.className = 'leveling-empty-state';

  if (!activePackName) {
    emptyState.append(
      createInfoRow('Status', 'No active pack'),
      createInfoRow('Next step', 'Choose Import rules in Settings to load advancement tiers.'),
    );
    return emptyState;
  }

  emptyState.append(
    createInfoRow('Pack', activePackName),
    createInfoRow('Status', 'This pack does not expose advancement tier data yet.'),
  );
  return emptyState;
}

function createLevelingTierCard(
  tiers: LevelingTierReadModel[],
  tier: LevelingTierReadModel,
  managers: AppManagers,
): HTMLElement {
  const unlocked = tier.unlocked;
  const tierCard = document.createElement('section');
  tierCard.className = 'leveling-tier-card';
  tierCard.dataset.unlocked = unlocked ? 'true' : 'false';
  tierCard.append(
    createLevelingTierHeader(tier, unlocked),
    createLevelingTierChoices(tiers, tier, unlocked, managers),
  );
  return tierCard;
}

function createLevelingTierHeader(tier: LevelingTierReadModel, unlocked: boolean): HTMLElement {
  const tierHeader = document.createElement('div');
  tierHeader.className = 'leveling-tier-header';

  const tierHeadingBlock = document.createElement('div');
  tierHeadingBlock.className = 'leveling-tier-heading-block';

  const tierLabel = document.createElement('p');
  tierLabel.className = 'leveling-tier-label';
  tierLabel.textContent = `Tier ${tier.tier}`;

  const tierRange = document.createElement('h3');
  tierRange.className = 'leveling-tier-range';
  tierRange.textContent = `Levels ${tier.levelRange[0]}-${tier.levelRange[1]}`;
  tierHeadingBlock.append(tierLabel, tierRange);

  const tierStatus = document.createElement('p');
  tierStatus.className = 'leveling-tier-status';
  tierStatus.textContent = unlocked ? 'Unlocked' : `Unlocks at level ${tier.levelRange[0]}`;

  tierHeader.append(tierHeadingBlock, tierStatus);
  return tierHeader;
}

function createLevelingTierChoices(
  tiers: LevelingTierReadModel[],
  tier: LevelingTierReadModel,
  unlocked: boolean,
  managers: AppManagers,
): HTMLElement {
  const choices = document.createElement('div');
  choices.className = 'leveling-tier-block';

  const choiceHeading = document.createElement('p');
  choiceHeading.className = 'leveling-tier-block-heading';
  choiceHeading.textContent = 'Choices';

  const choiceCaption = document.createElement('p');
  choiceCaption.className = 'leveling-tier-caption';
  choiceCaption.textContent = tier.choiceCaption;

  const optionList = createLevelingOptionList(tiers, tier, unlocked, managers);

  if (tier.allowPreviousTierOptions) {
    const previousTierNote = document.createElement('p');
    previousTierNote.className = 'leveling-tier-note';
    previousTierNote.textContent = 'Includes earlier tier options.';
    choices.append(choiceHeading, choiceCaption, previousTierNote, optionList);
    return choices;
  }

  choices.append(choiceHeading, choiceCaption, optionList);
  return choices;
}

function createLevelingOptionList(
  tiers: LevelingTierReadModel[],
  tier: LevelingTierReadModel,
  unlocked: boolean,
  managers: AppManagers,
): HTMLElement {
  const optionList = document.createElement('div');
  optionList.className = 'leveling-option-list';

  for (const option of tier.options) {
    optionList.append(createLevelingOptionRow(tiers, tier, option, unlocked, managers));
  }

  return optionList;
}

function createLevelingOptionRow(
  tiers: LevelingTierReadModel[],
  tier: LevelingTierReadModel,
  option: LevelingOptionRowReadModel,
  unlocked: boolean,
  managers: AppManagers,
): HTMLElement {
  const item = document.createElement('div');
  item.className = 'item-row';
  item.dataset.disabled = unlocked ? 'false' : 'true';

  const boxes = createLevelingOptionBoxes(tiers, tier, option, managers);

  const optionBody = document.createElement('div');
  optionBody.className = 'item-copy';

  const optionText = document.createElement('p');
  optionText.className = 'item-label';
  optionText.textContent = option.text;
  optionBody.append(optionText);
  item.append(boxes, optionBody);
  return item;
}

function createLevelingOptionBoxes(
  tiers: LevelingTierReadModel[],
  tier: LevelingTierReadModel,
  option: LevelingOptionRowReadModel,
  managers: AppManagers,
): HTMLElement {
  const boxes = document.createElement('div');
  boxes.className = 'boxes';

  for (const bundle of option.bundles) {
    const bundleBoxIds = bundle.boxes.map((box) => box.id);
    const selectedBoxIds = new Set(bundle.boxes.filter((box) => box.selected).map((box) => box.id));
    const disabledBoxIds = new Set(bundle.boxes.filter((box) => box.disabled).map((box) => box.id));
    boxes.append(createCheckboxBundle(
      bundleBoxIds,
      selectedBoxIds,
      (boxId) => disabledBoxIds.has(boxId),
      (boxId, selected) => {
        managers.levelingManager.setOptionBoxSelected(tiers, tier, option, boxId, selected);
      },
    ));
  }

  return boxes;
}
