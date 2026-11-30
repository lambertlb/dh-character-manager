import type {
  AppView,
  CharacterSheetAttachedProfileReadModel,
  ClassFeatureAttachedProfileCounterReadModel,
  ClassFeatureModuleDescriptor,
  FeatureActionIdentity,
  FeatureActionReadModel,
  ClassFeatureAttachedProfileReadModel,
  ICharacterSheetManager,
  IClassFeatureManager,
  IEffectsManager,
  INotesManager,
  IProfileNotesState,
} from '../types';
import { CharacterScalarDefinition } from '../scalars/scalarDefinitions.generated.ts';
import { createAppInfoControl } from './shared';
import {
  createSheetHeader,
  createSheetTopPanel,
  createSheetTopPanelField,
  createSheetTopPanelRow,
} from './sheetPresentation';
import {
  createSheetSection,
  createSheetActiveWeaponsSection,
  createSheetExperienceSection,
  createSheetFeatureSection,
  createSheetProfileNotes,
  createSheetSlotTrack,
} from './characterSheetView';
import {
  createFeatureActionDialog,
  createFeatureTextRow,
} from './featureActionPresentation';
import type { FeatureActions, FeatureActionDraft } from './featureActionPresentation';

interface ClassFeatureMessageOptions {
  characterSheetOwner?: Pick<ICharacterSheetManager, 'getAttachedProfileReadModels'>;
  effectsOwner?: Pick<IEffectsManager, 'activateFeatureAction' | 'endFeatureAction'>;
  notesOwner?: Pick<INotesManager, 'getNotes'>;
}

type ClassFeatureViewOwner = Pick<
  IClassFeatureManager,
  'getStandaloneModuleReadModel' | 'getSetupStates' | 'getAttachedProfileReadModels' | 'updateProfileCounter'
>;

function readSubsystemReference(
  module: ClassFeatureModuleDescriptor,
  profile: ClassFeatureAttachedProfileReadModel | undefined,
): string {
  if (module.kind !== 'subsystemSheet') return '';
  return (profile?.rules ?? module.sections)
    .filter((section) => section.kind !== 'setupStep')
    .map((section) => [section.name, section.text].filter(Boolean).join('\n\n'))
    .join('\n\n');
}

const moduleRenderers: Partial<Record<ClassFeatureModuleDescriptor['kind'], typeof readSubsystemReference>> = {
  reference: (module) => module.text,
  subsystemSheet: readSubsystemReference,
};

function createModuleContent(
  module: ClassFeatureModuleDescriptor,
  owner: ClassFeatureViewOwner,
  options: ClassFeatureMessageOptions,
): HTMLElement {
  const setup = owner.getSetupStates().find((state) => state.externalSectionId === module.id);
  const profile = owner.getAttachedProfileReadModels().find((state) => state.profileId === setup?.profileId);
  const sheet = options.characterSheetOwner?.getAttachedProfileReadModels()
    .find((entry) => entry.owner.profileId === setup?.profileId);
  if (sheet) {
    return createAttachedProfileShell(module, sheet, owner, options);
  }
  const content = document.createElement('section');
  content.dataset.moduleId = module.id;
  const header = document.createElement('header');
  header.className = 'class-feature-header';
  const title = document.createElement('h2');
  title.textContent = profile?.label ?? module.name;
  const referenceText = moduleRenderers[module.kind]?.(module, profile) ?? '';
  header.append(title);
  if (referenceText) {
    header.append(createAppInfoControl({ title: title.textContent, body: referenceText }, title));
  }
  content.append(header);
  const reference = document.createElement('p');
  reference.className = 'class-feature-reference';
  reference.textContent = referenceText;
  content.append(reference);
  return content;
}

function findDescendants(root: HTMLElement, predicate: (element: HTMLElement) => boolean): HTMLElement[] {
  const matches = predicate(root) ? [root] : [];
  for (const child of Array.from(root.children)) {
    matches.push(...findDescendants(child as HTMLElement, predicate));
  }
  return matches;
}

function readFocusedAnchor(root: HTMLElement): string | null {
  const active = document.activeElement as HTMLElement | null;
  if (!active || !findDescendants(root, (element) => element === active).length) return null;
  return active.dataset.interactionFocusAnchor ?? null;
}

function restoreFocusedAnchor(root: HTMLElement, anchor: string | null): boolean {
  if (!anchor) return false;
  const element = findDescendants(root, (entry) => entry.dataset.interactionFocusAnchor === anchor)[0];
  element?.focus({ preventScroll: true });
  return Boolean(element);
}

function actionIdentity(action: FeatureActionReadModel): FeatureActionIdentity {
  return {
    sourceKind: action.sourceKind,
    sourceId: action.sourceId,
    actionId: action.actionId,
    profileId: action.profileId,
  };
}

function actionIdentityMatches(left: FeatureActionIdentity, right: FeatureActionIdentity): boolean {
  return left.sourceKind === right.sourceKind
    && left.sourceId === right.sourceId
    && left.actionId === right.actionId
    && left.profileId === right.profileId;
}

function featureActionOpenAnchor(action: FeatureActionIdentity): string {
  return ['feature-action', action.profileId, action.sourceKind, action.sourceId, action.actionId, 'open'].join(':');
}

function createGuidanceList(entries: ReadonlyArray<{ name?: string; text: string }>): HTMLElement {
  const list = document.createElement('div');
  list.className = 'runtime-sheet-list runtime-sheet-class-feature-list';
  list.append(...entries.map((entry) => createFeatureTextRow(entry.name ?? '', entry.text)));
  return list;
}

function uniqueStressGuidance(model: CharacterSheetAttachedProfileReadModel): Array<{ text: string }> {
  const stress = model.owner.stress;
  return stress
    ? [...new Set([...stress.rules, ...stress.recoveryRules])].map((text) => ({ text }))
    : [];
}

function createAttachedProfileStressSection(
  model: CharacterSheetAttachedProfileReadModel,
  updateCounter?: (counter: ClassFeatureAttachedProfileCounterReadModel, value: number) => void,
): HTMLElement {
  const section = createSheetSection('Companion Stress');
  if (model.owner.stress) {
    section.append(...model.owner.counters.map((counter) => createSheetSlotTrack(
      'Companion Stress',
      { marked: counter.value, maximum: counter.maximum, readOnly: !updateCounter },
      (value) => updateCounter?.(counter, value),
      {
        actionLabels: { decrease: 'Clear', increase: 'Mark' },
        focusAnchorPrefix: `attached-counter:${model.owner.profileId}:${counter.stateField}`,
        showControls: Boolean(updateCounter),
      },
    )));
    section.append(createGuidanceList(uniqueStressGuidance(model)));
  }
  return section;
}

function createAttachedProfileSheetPanel(
  model: CharacterSheetAttachedProfileReadModel,
  actions: FeatureActions | undefined,
  updateCounter: ((counter: ClassFeatureAttachedProfileCounterReadModel, value: number) => void) | undefined,
  notes: IProfileNotesState | undefined,
): HTMLElement {
  const grid = document.createElement('div');
  grid.className = 'runtime-sheet-panel-grid';
  const left = document.createElement('div');
  left.className = 'runtime-sheet-column runtime-sheet-left-panel';
  const experience = createSheetExperienceSection('Companion Experience', model.experiences);
  experience.append(createGuidanceList(model.experienceGuidance));
  const profileActions = model.actions.filter((action) => action.profileId === model.owner.profileId);
  left.append(
    createAttachedProfileStressSection(model, updateCounter),
    experience,
    createSheetFeatureSection('Companion Features', model.features, profileActions, actions),
  );
  const right = document.createElement('div');
  right.className = 'runtime-sheet-column runtime-sheet-right-panel';
  const weapon = createSheetActiveWeaponsSection('Active Weapon', model.attack ? [model.attack] : []);
  if (model.attack) weapon.append(createGuidanceList(model.attack.guidance));
  right.append(weapon);
  if (notes) {
    right.append(...createSheetProfileNotes(notes, model.owner.label));
  }
  grid.append(left, right);
  return grid;
}

function createAttachedProfileHeader(
  title: string,
  model: CharacterSheetAttachedProfileReadModel,
): HTMLElement {
  const name = model.identityFields.find((field) => field.semanticRole === 'identityName');
  const animalType = model.identityFields.find((field) => field !== name);
  const evasion = model.scalars.find((scalar) => (
    scalar.key === CharacterScalarDefinition.COMBAT_EVASION.key
  ));
  const fields = [
    ...(name ? [createSheetTopPanelField(name.label, name.value, 'runtime-sheet-fill-field')] : []),
    ...(animalType ? [createSheetTopPanelField(animalType.label, animalType.value, 'runtime-sheet-fill-field')] : []),
    ...(evasion ? [createSheetTopPanelField(evasion.label, evasion.value, 'runtime-sheet-stat-block')] : []),
  ];
  const topPanel = createSheetTopPanel(
    `${title} summary`,
    createSheetHeader(title),
    createSheetTopPanelRow(
      'runtime-sheet-identity-row runtime-sheet-compact-identity-row',
      ...fields,
    ),
  );
  topPanel.classList.add('runtime-sheet-compact-top-panel');
  return topPanel;
}

export function createAttachedProfilePrintPage(
  model: CharacterSheetAttachedProfileReadModel,
  notes: IProfileNotesState,
): HTMLElement {
  const page = document.createElement('section');
  page.className = 'runtime-attached-profile-print-page';
  page.setAttribute('aria-label', 'Printable attached profile');
  page.append(
    createAttachedProfileHeader(model.owner.label, model),
    createAttachedProfileSheetPanel(model, undefined, undefined, notes),
  );
  return page;
}

function createAttachedProfileShell(
  module: ClassFeatureModuleDescriptor,
  initialModel: CharacterSheetAttachedProfileReadModel,
  owner: ClassFeatureViewOwner,
  options: ClassFeatureMessageOptions,
): HTMLElement {
  const root = document.createElement('section');
  root.className = 'runtime-sheet-card runtime-sheet-surface';
  root.dataset.moduleId = module.id;
  root.dataset.profileId = initialModel.owner.profileId;
  const lowerPanel = document.createElement('section');
  lowerPanel.className = 'runtime-sheet-lower-panel';
  const panel = document.createElement('div');
  panel.className = 'runtime-sheet-panel runtime-sheet-paper-panel';
  let featureActionDraft: FeatureActionDraft | null = null;
  const readModel = (): CharacterSheetAttachedProfileReadModel | null => (
    options.characterSheetOwner?.getAttachedProfileReadModels()
      .find((entry) => entry.owner.profileId === initialModel.owner.profileId) ?? null
  );
  const renderPanel = (fallbackFocusAnchor: string | null = null): void => {
    const focusedAnchor = readFocusedAnchor(panel);
    const model = readModel();
    panel.replaceChildren(...(model
      ? [createAttachedProfileSheetPanel(model, options.effectsOwner ? featureActions : undefined, (counter, value) => {
          owner.updateProfileCounter(model.owner.profileId, counter.stateField, value);
          renderPanel();
        }, options.notesOwner?.getNotes(model.owner.profileId))]
      : []));
    const draft = featureActionDraft;
    if (draft && model) {
      const action = model.actions.find((entry) => actionIdentityMatches(entry, draft.identity));
      if (action) panel.append(createFeatureActionDialog(action, draft, featureActions));
      else featureActionDraft = null;
    }
    if (!restoreFocusedAnchor(panel, focusedAnchor)) restoreFocusedAnchor(panel, fallbackFocusAnchor);
  };
  const featureActions: FeatureActions = {
    open: (action) => {
      featureActionDraft = { identity: actionIdentity(action), selectedOptionIds: [], targets: {}, error: null };
      renderPanel();
    },
    close: () => {
      const anchor = featureActionDraft ? featureActionOpenAnchor(featureActionDraft.identity) : null;
      featureActionDraft = null;
      renderPanel(anchor);
    },
    apply: (action, selections) => {
      try {
        options.effectsOwner?.activateFeatureAction({ ...actionIdentity(action), selections });
        featureActionDraft = null;
      } catch (error) {
        if (featureActionDraft) featureActionDraft.error = error instanceof Error ? error.message : 'Feature action could not be activated.';
      }
      renderPanel(featureActionOpenAnchor(action));
    },
    end: (action) => {
      options.effectsOwner?.endFeatureAction(actionIdentity(action));
      renderPanel(featureActionOpenAnchor(action));
    },
  };
  lowerPanel.append(panel);
  root.append(createAttachedProfileHeader(module.name, initialModel), lowerPanel);
  renderPanel();
  return root;
}

export function createClassFeatureMessage(
  view: AppView,
  owner: ClassFeatureViewOwner,
  selectedModuleId: string | null,
  onSelectModule: (moduleId: string | null) => void,
  options: ClassFeatureMessageOptions = {},
): HTMLElement {
  const root = document.createElement('section');
  root.className = 'class-feature-view';
  root.setAttribute('aria-label', view.title);
  const modules = owner.getStandaloneModuleReadModel().modules;
  const content = document.createElement('div');
  const selector = document.createElement('select');
  selector.dataset.role = 'class-feature-module-selector';
  selector.setAttribute('aria-label', 'Class feature module');
  for (const module of modules) {
    const option = document.createElement('option');
    option.value = module.id;
    option.textContent = module.name;
    selector.append(option);
  }
  function selectModule(moduleId: string | null): void {
    const selected = modules.find((module) => module.id === moduleId) ?? modules[0];
    onSelectModule(selected?.id ?? null);
    selector.value = selected?.id ?? '';
    content.replaceChildren(...(selected ? [createModuleContent(selected, owner, options)] : []));
  }
  selector.addEventListener('change', () => selectModule(selector.value));
  if (modules.length > 1) root.append(selector);
  root.append(content);
  selectModule(selectedModuleId);
  return root;
}
