import type {
  AppManagers,
  AppView,
  HeritagePackReadModel as HeritageViewCatalog,
  HeritagePackReadModelAncestry as HeritageViewAncestry,
  HeritagePackReadModelCommunity as HeritageViewCommunity,
  HeritagePackReadModelFeature as HeritageViewFeature,
} from '../types';
import { readHeritagePackReadModel } from '../packReadModels';

import {
  createInfoRow,
  createSharedInput,
  markBuildCompletionTarget,
} from './shared';

interface HeritageFeatureDisplayCopy {
  title: string | null;
  body: string;
}

function normalizeDisplayText(value: string): string {
  return value
    .replace(/\s+/g, ' ')
    .replace(/\s*[:.-]\s*/g, ' ')
    .trim()
    .toLowerCase();
}

function getFeatureDisplayCopy(name: string, text: string): HeritageFeatureDisplayCopy {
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

export const readHeritageViewCatalog = readHeritagePackReadModel;

export function getHeritageFeatureDisplayCopy(feature: HeritageViewFeature): HeritageFeatureDisplayCopy {
  return getFeatureDisplayCopy(feature.name, feature.text);
}

function findHeritageAncestry(catalog: HeritageViewCatalog, ancestryId?: string): HeritageViewAncestry | null {
  if (!ancestryId) {
    return null;
  }

  return catalog.ancestries.find((entry) => entry.id === ancestryId) ?? null;
}

function findHeritageCommunity(catalog: HeritageViewCatalog, communityId?: string): HeritageViewCommunity | null {
  if (!communityId) {
    return null;
  }

  return catalog.communities.find((entry) => entry.id === communityId) ?? null;
}

function findHeritageFeature(ancestry: HeritageViewAncestry | null, featureId?: string): HeritageViewFeature | null {
  if (!ancestry || !featureId) {
    return null;
  }

  return ancestry.features.find((entry) => entry.id === featureId) ?? null;
}

export function getHeritageSummaryFeatures(
  ancestryMode: 'standard' | 'mixed',
  ancestry: HeritageViewAncestry | null,
  selectedFeatureId?: string,
): HeritageViewFeature[] {
  if (!ancestry) {
    return [];
  }

  if (ancestryMode === 'standard') {
    return ancestry.features;
  }

  const selectedFeature = findHeritageFeature(ancestry, selectedFeatureId);
  return selectedFeature ? [selectedFeature] : [];
}

function createHeritageFeatureList(features: HeritageViewFeature[], emptyMessage: string): HTMLElement {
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

    const displayCopy = getHeritageFeatureDisplayCopy(feature);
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

function createHeritageSelectField(
  labelText: string,
  placeholderText: string,
  options: { value: string; label: string }[],
  selectedValue: string | undefined,
  onChange: (value: string) => void,
): HTMLElement {
  const field = document.createElement('label');
  field.className = 'class-selector-field';

  const label = document.createElement('span');
  label.className = 'class-selector-label';
  label.textContent = labelText;

  const select = document.createElement('select');
  select.className = 'class-selector-input';

  const emptyOption = document.createElement('option');
  emptyOption.value = '';
  emptyOption.textContent = placeholderText;
  select.append(emptyOption);

  for (const optionData of options) {
    const option = document.createElement('option');
    option.value = optionData.value;
    option.textContent = optionData.label;
    select.append(option);
  }

  if (selectedValue && !options.some((option) => option.value === selectedValue)) {
    const missingOption = document.createElement('option');
    missingOption.value = selectedValue;
    missingOption.textContent = `[Missing] ${selectedValue}`;
    select.append(missingOption);
  }

  select.value = selectedValue ?? '';
  select.addEventListener('change', () => {
    onChange(select.value);
  });

  field.append(label, select);
  return field;
}

function createHeritageSelectorSection(
  catalog: HeritageViewCatalog,
  ancestryMode: 'standard' | 'mixed',
  selectedPrimaryAncestryId: string | undefined,
  selectedSecondaryAncestryId: string | undefined,
  selectedFeatureIds: string[],
  managers: AppManagers,
): HTMLElement {
  const section = document.createElement('section');
  section.className = 'class-selector-section heritage-selector-section';
  markBuildCompletionTarget(section, [
    'heritage.primary-ancestry',
    'heritage.secondary-ancestry',
    'heritage.mixed-ancestry-features',
  ]);
  section.dataset.slotTone = 'primary';

  const header = document.createElement('div');
  header.className = 'class-selector-header';

  const heading = document.createElement('h3');
  heading.className = 'class-selector-heading';
  heading.textContent = 'Ancestry';
  header.append(heading);

  const mixedToggle = document.createElement('label');
  mixedToggle.className = 'heritage-mixed-toggle';

  const mixedCheckbox = createSharedInput();
  mixedCheckbox.type = 'checkbox';
  mixedCheckbox.checked = ancestryMode === 'mixed';
  mixedCheckbox.addEventListener('change', () => {
    managers.heritageManager.setMixedAncestryEnabled(mixedCheckbox.checked);
  });

  const mixedText = document.createElement('span');
  mixedText.textContent = 'Mixed ancestry';
  mixedToggle.append(mixedCheckbox, mixedText);

  section.append(header, mixedToggle);

  const ancestryOptions = catalog.ancestries.map((entry) => ({
    value: entry.id,
    label: entry.name,
  }));

  section.append(createHeritageSelectField(
    ancestryMode === 'mixed' ? 'Primary ancestry' : 'Ancestry',
    ancestryMode === 'mixed' ? 'Select the first ancestry' : 'Select an ancestry',
    ancestryOptions,
    selectedPrimaryAncestryId,
    (value) => {
      managers.heritageManager.setPrimaryAncestry(value);
    },
  ));

  if (ancestryMode === 'mixed') {
    section.append(...createMixedAncestrySelectorFields({
      catalog,
      ancestryOptions,
      selectedPrimaryAncestryId,
      selectedSecondaryAncestryId,
      selectedFeatureIds,
      managers,
    }));
  }

  const note = document.createElement('p');
  note.className = 'class-selector-note';
  note.textContent = ancestryMode === 'mixed'
    ? 'Choose two ancestries, then pick one feature from each.'
    : 'Choose one ancestry to apply both of its listed features.';
  section.append(note);
  return section;
}

function createMixedAncestrySelectorFields(options: {
  catalog: HeritageViewCatalog;
  ancestryOptions: { value: string; label: string }[];
  selectedPrimaryAncestryId: string | undefined;
  selectedSecondaryAncestryId: string | undefined;
  selectedFeatureIds: string[];
  managers: AppManagers;
}): HTMLElement[] {
  const fields = [
    createHeritageSelectField(
      'Secondary ancestry',
      'Select the second ancestry',
      options.ancestryOptions,
      options.selectedSecondaryAncestryId,
      (value) => {
        options.managers.heritageManager.setSecondaryAncestry(value);
      },
    ),
  ];

  const primaryAncestry = findHeritageAncestry(options.catalog, options.selectedPrimaryAncestryId);
  const secondaryAncestry = findHeritageAncestry(options.catalog, options.selectedSecondaryAncestryId);
  fields.push(...createMixedAncestryFeatureFields({
    primaryAncestry,
    secondaryAncestry,
    selectedPrimaryAncestryId: options.selectedPrimaryAncestryId,
    selectedSecondaryAncestryId: options.selectedSecondaryAncestryId,
    selectedFeatureIds: options.selectedFeatureIds,
    managers: options.managers,
  }));

  return fields;
}

function createFeatureOptions(features: HeritageViewFeature[]): { value: string; label: string }[] {
  return features.map((feature) => ({
    value: feature.id,
    label: feature.name,
  }));
}

function createMixedAncestryFeatureFields(options: {
  primaryAncestry: HeritageViewAncestry | null;
  secondaryAncestry: HeritageViewAncestry | null;
  selectedPrimaryAncestryId: string | undefined;
  selectedSecondaryAncestryId: string | undefined;
  selectedFeatureIds: string[];
  managers: AppManagers;
}): HTMLElement[] {
  return [
    createMixedAncestryFeatureField({
      label: 'Primary feature',
      ancestry: options.primaryAncestry,
      ancestryId: options.selectedPrimaryAncestryId,
      selectedFeatureId: options.selectedFeatureIds[0],
      onChange: (value) => {
        options.managers.heritageManager.setSelectedAncestryFeature('primary', value);
      },
    }),
    createMixedAncestryFeatureField({
      label: 'Secondary feature',
      ancestry: options.secondaryAncestry,
      ancestryId: options.selectedSecondaryAncestryId,
      selectedFeatureId: options.selectedFeatureIds[1],
      onChange: (value) => {
        options.managers.heritageManager.setSelectedAncestryFeature('secondary', value);
      },
    }),
  ].filter((field): field is HTMLElement => field !== null);
}

function createMixedAncestryFeatureField(options: {
  label: string;
  ancestry: HeritageViewAncestry | null;
  ancestryId: string | undefined;
  selectedFeatureId: string | undefined;
  onChange: (value: string) => void;
}): HTMLElement | null {
  if (!options.ancestryId && !options.ancestry) {
    return null;
  }

  return createHeritageSelectField(
    options.label,
    'Select one feature',
    createFeatureOptions(options.ancestry?.features ?? []),
    options.selectedFeatureId,
    options.onChange,
  );
}

function createHeritageCommunitySelectorSection(
  catalog: HeritageViewCatalog,
  selectedCommunityId: string | undefined,
  managers: AppManagers,
): HTMLElement {
  const section = document.createElement('section');
  section.className = 'class-selector-section heritage-selector-section';
  markBuildCompletionTarget(section, ['heritage.community']);

  const header = document.createElement('div');
  header.className = 'class-selector-header';

  const heading = document.createElement('h3');
  heading.className = 'class-selector-heading';
  heading.textContent = 'Community';
  header.append(heading);

  section.append(
    header,
    createHeritageSelectField(
      'Community',
      'Select a community',
      catalog.communities.map((entry) => ({
        value: entry.id,
        label: entry.name,
      })),
      selectedCommunityId,
      (value) => {
        managers.heritageManager.setCommunity(value);
      },
    ),
  );

  const note = document.createElement('p');
  note.className = 'class-selector-note';
  note.textContent = 'Community is selected independently from ancestry.';
  section.append(note);

  return section;
}

function createHeritageAncestrySummaryBlock(options: {
  label: string;
  ancestry: HeritageViewAncestry | null;
  ancestryId?: string;
  features: HeritageViewFeature[];
  emptyMessage: string;
  missingMessage: string;
}): HTMLElement {
  const block = document.createElement('div');
  block.className = 'class-summary-block';

  const heading = document.createElement('h4');
  heading.className = 'class-detail-heading';
  heading.textContent = options.label;
  block.append(heading);

  if (!options.ancestryId) {
    const empty = document.createElement('p');
    empty.className = 'class-empty-message';
    empty.textContent = options.emptyMessage;
    block.append(empty);
    return block;
  }

  if (!options.ancestry) {
    const empty = document.createElement('p');
    empty.className = 'class-empty-message';
    empty.textContent = options.missingMessage;
    block.append(empty);
    return block;
  }

  const ancestryName = document.createElement('h5');
  ancestryName.className = 'class-subclass-name';
  ancestryName.textContent = options.ancestry.name;

  const ancestryCopy = document.createElement('p');
  ancestryCopy.className = 'class-detail-copy';
  ancestryCopy.textContent = options.ancestry.description;

  const divider = document.createElement('div');
  divider.className = 'class-divider';

  const featuresHeading = document.createElement('h5');
  featuresHeading.className = 'class-subheading';
  featuresHeading.textContent = 'Features';

  block.append(
    ancestryName,
    ancestryCopy,
    divider,
    featuresHeading,
    createHeritageFeatureList(options.features, 'No ancestry feature is selected yet.'),
  );
  return block;
}

function createHeritageSummarySection(
  catalog: HeritageViewCatalog,
  ancestryMode: 'standard' | 'mixed',
  selectedPrimaryAncestryId: string | undefined,
  selectedSecondaryAncestryId: string | undefined,
  selectedFeatureIds: string[],
): HTMLElement {
  const section = document.createElement('section');
  section.className = 'class-summary-section';
  section.dataset.slotTone = 'primary';

  const header = document.createElement('div');
  header.className = 'class-summary-header';

  const heading = document.createElement('h3');
  heading.className = 'class-summary-heading';
  heading.textContent = 'Ancestry';
  header.append(heading);
  section.append(header);

  const primaryAncestry = findHeritageAncestry(catalog, selectedPrimaryAncestryId);
  const secondaryAncestry = findHeritageAncestry(catalog, selectedSecondaryAncestryId);

  if (ancestryMode === 'standard') {
    section.append(createHeritageAncestrySummaryBlock({
      label: 'Selected ancestry',
      ancestry: primaryAncestry,
      ancestryId: selectedPrimaryAncestryId,
      features: getHeritageSummaryFeatures('standard', primaryAncestry),
      emptyMessage: 'Choose an ancestry from the selector rail to review its description and features.',
      missingMessage: `Saved ancestry "${selectedPrimaryAncestryId}" is not present in the active pack.`,
    }));
    return section;
  }

  const modeNote = document.createElement('p');
  modeNote.className = 'class-inline-note';
  modeNote.textContent = 'Mixed ancestry is active. One feature is shown for each selected ancestry.';
  section.append(modeNote);

  section.append(createHeritageAncestrySummaryBlock({
    label: 'Primary ancestry',
    ancestry: primaryAncestry,
    ancestryId: selectedPrimaryAncestryId,
    features: getHeritageSummaryFeatures('mixed', primaryAncestry, selectedFeatureIds[0]),
    emptyMessage: 'Choose the first ancestry from the selector rail.',
    missingMessage: `Saved primary ancestry "${selectedPrimaryAncestryId}" is not present in the active pack.`,
  }));

  const divider = document.createElement('div');
  divider.className = 'class-divider';
  section.append(divider);

  section.append(createHeritageAncestrySummaryBlock({
    label: 'Secondary ancestry',
    ancestry: secondaryAncestry,
    ancestryId: selectedSecondaryAncestryId,
    features: getHeritageSummaryFeatures('mixed', secondaryAncestry, selectedFeatureIds[1]),
    emptyMessage: 'Choose the second ancestry from the selector rail.',
    missingMessage: `Saved secondary ancestry "${selectedSecondaryAncestryId}" is not present in the active pack.`,
  }));

  return section;
}

function createCommunitySummarySection(
  catalog: HeritageViewCatalog,
  selectedCommunityId: string | undefined,
): HTMLElement {
  const section = document.createElement('section');
  section.className = 'class-summary-section heritage-community-section';

  const header = document.createElement('div');
  header.className = 'class-summary-header';

  const heading = document.createElement('h3');
  heading.className = 'class-summary-heading';
  heading.textContent = 'Community';
  header.append(heading);
  section.append(header);

  const community = findHeritageCommunity(catalog, selectedCommunityId);
  const block = document.createElement('div');
  block.className = 'class-summary-block';

  if (!selectedCommunityId) {
    const empty = document.createElement('p');
    empty.className = 'class-empty-message';
    empty.textContent = 'Choose a community from the selector rail to review its details.';
    block.append(empty);
    section.append(block);
    return section;
  }

  if (!community) {
    const empty = document.createElement('p');
    empty.className = 'class-empty-message';
    empty.textContent = `Saved community "${selectedCommunityId}" is not present in the active pack.`;
    block.append(empty);
    section.append(block);
    return section;
  }

  const communityName = document.createElement('h4');
  communityName.className = 'class-detail-heading';
  communityName.textContent = community.name;

  const communityCopy = document.createElement('p');
  communityCopy.className = 'class-detail-copy';
  communityCopy.textContent = community.description;

  const divider = document.createElement('div');
  divider.className = 'class-divider';

  const featuresHeading = document.createElement('h5');
  featuresHeading.className = 'class-subheading';
  featuresHeading.textContent = 'Feature';

  block.append(
    communityName,
    communityCopy,
    divider,
    featuresHeading,
    createHeritageFeatureList(
      community.feature ? [community.feature] : [],
      'No community feature is listed in the active pack.',
    ),
  );
  section.append(block);
  return section;
}

function createTransformationSelectorSection(
  catalog: HeritageViewCatalog,
  selectedId: string | null | undefined,
  managers: AppManagers,
): HTMLElement {
  const section = document.createElement('section');
  section.className = 'class-selector-section';
  const heading = document.createElement('h3');
  heading.className = 'class-selector-heading';
  heading.textContent = 'Transformation';
  section.append(heading, createHeritageSelectField(
    'Transformation (optional)',
    'None',
    catalog.transformations.map((entry) => ({ value: entry.id, label: entry.name })),
    selectedId ?? undefined,
    (value) => managers.heritageManager.setTransformation(value || null),
  ));
  return section;
}

function createTransformationSummarySection(
  catalog: HeritageViewCatalog,
  selectedId: string | null | undefined,
): HTMLElement | null {
  const selected = catalog.transformations.find((entry) => entry.id === selectedId);
  if (!selected) return null;
  const section = document.createElement('section');
  section.className = 'class-summary-section';
  const heading = document.createElement('h3');
  heading.className = 'class-detail-heading';
  heading.textContent = selected.name;
  const description = document.createElement('p');
  description.className = 'class-detail-copy';
  description.textContent = selected.text;
  section.append(heading, description, createHeritageFeatureList(selected.features, 'No features listed.'));
  const questions = document.createElement('div');
  questions.className = 'class-feature-list';
  for (const question of selected.questions) {
    const prompt = document.createElement('p');
    prompt.className = 'class-feature-text';
    prompt.textContent = question.text;
    questions.append(prompt);
  }
  section.append(questions);
  return section;
}

export function createHeritageMessage(view: AppView, managers: AppManagers): HTMLElement {
  const heritageSnapshot = managers.heritageManager.getSnapshot();
  const catalog = managers.packManager.getHeritagePackReadModel();
  const packSnapshot = managers.packManager.getSnapshot();

  const wrapper = document.createElement('section');
  wrapper.className = 'view-card heritage-card';

  const intro = document.createElement('div');
  intro.className = 'class-intro';

  const eyebrow = document.createElement('p');
  eyebrow.className = 'view-eyebrow';
  eyebrow.textContent = 'Ancestry selection';

  const title = document.createElement('h2');
  title.className = 'view-title';
  title.textContent = view.title;

  const body = document.createElement('p');
  body.className = 'view-description';
  body.textContent = packSnapshot.activePack
    ? 'Choose ancestry and community from the rail.'
    : 'Load a pack to populate ancestry and community options.';

  intro.append(eyebrow, title, body);

  const layout = document.createElement('div');
  layout.className = 'heritage-layout';

  const rail = document.createElement('div');
  rail.className = 'heritage-rail';

  const railInner = document.createElement('div');
  railInner.className = 'heritage-rail-sticky';

  if (!packSnapshot.activePack) {
    const note = document.createElement('section');
    note.className = 'class-selector-section heritage-selector-section';
    markBuildCompletionTarget(note, [
      'heritage.primary-ancestry',
      'heritage.secondary-ancestry',
      'heritage.mixed-ancestry-features',
      'heritage.community',
    ]);
    note.append(
      createInfoRow('Status', 'No active pack'),
      createInfoRow('Next step', 'Choose Import rules in Settings to load ancestry and community options.'),
    );
    railInner.append(note);
  } else {
    railInner.append(
      createHeritageSelectorSection(
        catalog,
        heritageSnapshot.ancestryMode,
        heritageSnapshot.primaryAncestryId,
        heritageSnapshot.secondaryAncestryId,
        heritageSnapshot.selectedAncestryFeatureIds,
        managers,
      ),
      createHeritageCommunitySelectorSection(
        catalog,
        heritageSnapshot.communityId,
        managers,
      ),
      createTransformationSelectorSection(catalog, heritageSnapshot.transformationId, managers),
    );
  }

  const details = document.createElement('div');
  details.className = 'heritage-details-pane';

  details.append(createHeritageSummarySection(
    catalog,
    heritageSnapshot.ancestryMode,
    heritageSnapshot.primaryAncestryId,
    heritageSnapshot.secondaryAncestryId,
    heritageSnapshot.selectedAncestryFeatureIds,
  ));

  const divider = document.createElement('div');
  divider.className = 'class-summary-divider';
  details.append(divider);

  details.append(createCommunitySummarySection(catalog, heritageSnapshot.communityId));
  const transformation = createTransformationSummarySection(catalog, heritageSnapshot.transformationId);
  if (transformation) {
    const transformationDivider = document.createElement('div');
    transformationDivider.className = 'class-summary-divider';
    details.append(transformationDivider, transformation);
  }

  rail.append(railInner);
  layout.append(rail, details);
  wrapper.append(intro, layout);
  return wrapper;
}
