import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createCharacterSheetActiveFormPrintTarget,
  createCharacterSheetMessage,
  createCharacterSheetPrintTarget,
  createSheetFeatureSection,
} from '../../../src/app/views/characterSheetView.ts';
import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import {
  FakeDomElement,
  findFakeElement,
  findFakeElements,
  installFakeDocument,
} from '../../support/fakeDom.ts';
import type {
  AppManagers,
  AlternateFormActivationInput,
  AlternateFormConfigurationReadModel,
  AlternateFormCustomFormInput,
  AlternateFormTemplateCloneInput,
  AlternateFormReadModel,
  AppSessionUiState,
  AppView,
  DomainCardCatalogEntry,
  EnhancementContributionInput,
  EnhancementTemplateCapabilities,
  EffectAvailableRow,
  EffectActiveSummaryRow,
  FeatureActionActivationInput,
  FeatureActionIdentity,
  FeatureActionReadModel,
  CharacterSheetEquipmentReadModel,
  DiceResultReadModel,
  RestReadModel,
  CharacterSheetDerivedValueReadModel,
  CharacterSheetReadModel,
} from '../../../src/app/types.ts';

const RUNTIME_VIEW: AppView = {
  id: 'summary-sheet',
  label: 'Summary / Sheet',
  title: 'Summary / Sheet',
  description: 'Runtime character sheet',
};

function hasClass(element: FakeDomElement, className: string): boolean {
  return element.className.split(/\s+/).includes(className);
}

function normalizedPrintStructure(element: FakeDomElement): unknown {
  return {
    tagName: element.tagName,
    className: element.className,
    ariaLabel: element.attributes.get('aria-label') ?? null,
    text: element.children.length === 0
      ? (hasClass(element, 'runtime-sheet-field-value') ? '<value>' : element.textContent)
      : '',
    children: element.children.map(normalizedPrintStructure),
  };
}

function findRequired(
  root: FakeDomElement,
  predicate: (element: FakeDomElement) => boolean,
  message: string,
): FakeDomElement {
  const element = findFakeElement(root, predicate);
  assert.notEqual(element, null, message);
  return element as FakeDomElement;
}

function findTab(root: FakeDomElement, label: string): FakeDomElement {
  return findRequired(
    root,
    (element) => element.attributes.get('role') === 'tab' && element.textContent === label,
    `Expected ${label} tab`,
  );
}

function scalarBreakdown(
  key: CharacterSheetReadModel['proficiency']['target'],
  baseValue: number,
  effectiveValue: number,
) {
  return {
    key,
    profileId: 'primary',
    baseValue,
    effectiveValue,
    contributions: [],
  };
}

function derivedValue(
  definition: CharacterScalarDefinition<'singleton'>,
  baseValue: number,
  effectiveValue: number,
  contributionLines: string[] = [],
): CharacterSheetDerivedValueReadModel {
  return {
    label: definition.displayName,
    target: definition.key,
    value: effectiveValue,
    breakdown: scalarBreakdown(definition.key, baseValue, effectiveValue),
    breakdownLines: [
      `Base: ${baseValue}`,
      ...(contributionLines.length > 0 ? contributionLines : ['No active contributions.']),
      `Effective: ${effectiveValue}`,
    ],
  };
}

function createSheetModel(): CharacterSheetReadModel {
  const strength = CharacterScalarDefinition.TRAIT_STRENGTH.key;

  return {
    profileId: 'primary',
    identity: {
      characterName: 'Vesper',
      heritage: 'Elf / Highborne',
      className: 'Bard',
      subclassName: 'Troubadour',
      level: 4,
    },
    defenses: {
      damageThresholdsAvailable: false,
      evasion: derivedValue(CharacterScalarDefinition.COMBAT_EVASION, 10, 13),
      armorScore: derivedValue(CharacterScalarDefinition.COMBAT_ARMOR_SCORE, 3, 5),
      majorDamageThreshold: derivedValue(
        CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD,
        8,
        13,
        ['+5 from Leveling · Level 5 Damage Threshold'],
      ),
      severeDamageThreshold: derivedValue(
        CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD,
        16,
        24,
        ['+8 from Leveling · Level 8 Damage Threshold'],
      ),
    },
    proficiency: derivedValue(CharacterScalarDefinition.COMBAT_PROFICIENCY, 1, 2),
    traits: [{
      id: 'strength',
      label: 'Strength',
      baseValue: 1,
      effectiveValue: 3,
      breakdown: {
        traitId: 'strength',
        base: 1,
        leveling: 1,
        external: 1,
        total: 3,
        contributions: [],
        levelingContributions: [],
        externalContributions: [],
      },
      breakdownLines: ['Base: 1', '+2 from Advancement · Trait Bonus', 'Effective: 3'],
    }],
    resources: {
      hitPoints: {
        marked: 2,
        maximum: 6,
        maximumDetails: derivedValue(CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS, 5, 6),
        readOnly: false,
      },
      stress: {
        marked: 1,
        maximum: 7,
        maximumDetails: derivedValue(CharacterScalarDefinition.RESOURCE_MAX_STRESS, 6, 7),
        readOnly: false,
      },
      hope: {
        current: 3,
        maximum: 6,
        maximumDetails: derivedValue(CharacterScalarDefinition.RESOURCE_MAX_HOPE, 6, 6),
        readOnly: false,
      },
      armorSlots: {
        marked: 1,
        maximum: 4,
        maximumDetails: derivedValue(CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS, 3, 4),
        readOnly: false,
      },
      gold: { goldHandfuls: 123, handfuls: 3, bags: 2, chest: 1 },
    },
    equipment: { activeWeapons: [], activeArmor: null, inventory: [] },
    experiences: [],
    features: {
      hopeFeature: {
        id: 'make-a-scene',
        name: 'Make a Scene',
        text: 'Spend 3 Hope to temporarily Distract a target.',
        sourceKind: 'class',
      },
      classFeatures: [{
        id: 'troubadour',
        name: 'Troubadour',
        text: 'Choose a song • Relaxing Song: clear Stress • Epic Song: gain Hope',
        sourceKind: 'subclass',
      }],
      subclassFeatures: [],
      heritageFeatures: [],
    },
    alternateForm: null,
    warnings: [],
  };
}

function createAlternateFormWorkflow(active = false): AlternateFormReadModel {
  return {
    moduleId: 'alternate-form:primary:forms',
    actionLabel: 'Shift Form',
    sourceLink: { sourceKind: 'subclassFoundation', sourceId: 'troubadour' },
    options: [
      {
        id: 'wolf', kind: 'fixed', name: 'Wolf', tier: 1, available: true,
        activationSupported: true, detail: { title: 'Wolf', facts: [], features: [] }, composition: null,
      },
      {
        id: 'evolved', kind: 'evolved', name: 'Evolved', tier: 2, available: true,
        activationSupported: true, detail: { title: 'Evolved', facts: [], features: [] },
        composition: {
          componentOptionCount: 1, advantageCount: 0, featureCount: 0,
          componentOptions: [{
            id: 'wolf', name: 'Wolf', available: true,
            detail: { title: 'Wolf', facts: [], features: [], text: 'Wolf form.' },
            advantages: [], features: [],
          }],
        },
      },
      {
        id: 'hybrid', kind: 'hybrid', name: 'Hybrid', tier: 2, available: true,
        activationSupported: true, detail: { title: 'Hybrid', facts: [], features: [] },
        composition: {
          componentOptionCount: 1, advantageCount: 1, featureCount: 1,
          componentOptions: [{
            id: 'wolf', name: 'Wolf', available: true,
            detail: { title: 'Wolf', facts: [], features: [], text: 'Wolf form.' },
            advantages: [{
              value: 'keen-senses', label: 'Keen Senses',
              detail: { title: 'Keen Senses', facts: [], features: [], text: 'Track hidden creatures.' },
            }],
            features: [{
              componentTemplateId: 'wolf', featureId: 'pack-hunter', label: 'Pack Hunter',
              detail: { title: 'Pack Hunter', facts: [], features: [], text: 'Coordinate with your pack.' },
            }],
          }],
        },
      },
    ],
    activationModes: [
      { id: 'standard', label: 'Mark 1 Stress', costs: [] },
      {
        id: 'evolution', label: 'Spend Hope', costs: [],
        input: {
          id: 'trait', label: 'Character trait', category: 'trait', required: true,
          options: [{ value: CharacterScalarDefinition.TRAIT_STRENGTH.key, label: 'Strength' }],
        },
      },
    ],
    forms: [{
      id: 'preset-wolf', templateId: 'wolf', composition: null,
      customization: { name: 'Shadow Wolf', appearance: 'Silver fur.', notes: 'Protect allies.' },
      categoryLabel: 'Wolf', tier: 1,
      detail: { title: 'Shadow Wolf', facts: [{ label: 'Examples', value: 'Wolf' }], features: [] },
      attack: { range: 'Melee', trait: 'Strength', damage: 'd8+2', damageType: 'Physical' },
      available: true,
    }],
    active: active ? {
      formId: 'preset-wolf', label: 'Shadow Wolf', description: 'Silver fur.', notes: 'Protect allies.',
      detail: {
        title: 'Shadow Wolf',
        facts: [{ label: 'Examples', value: 'Wolf' }, { label: 'Advantages', value: 'Keen Senses' }],
        features: [{ name: 'Pack Hunter', text: 'Work beside an ally.' }],
        text: 'Equipment merges into the form.',
      },
      traits: [{ key: CharacterScalarDefinition.TRAIT_STRENGTH.key, label: 'Strength', value: 4 }],
      evasion: 14,
      attack: { range: 'Melee', trait: 'Strength', damage: 'd8+2', damageType: 'Physical' },
      advantages: ['Keen Senses'], examples: ['Wolf'],
      features: [{ id: 'pack-hunter', name: 'Pack Hunter', text: 'Work beside an ally.' }],
      capabilities: [
        { id: 'weapon-attacks', state: 'unavailable' },
        { id: 'domain-card-spell-actions', state: 'unavailable' },
        { id: 'equipped-armor-identity', state: 'hidden' },
        { id: 'inventory-summary', state: 'hidden' },
        { id: 'primary-armor-mechanics', state: 'retained' },
      ],
      reminders: [],
      referenceText: 'Equipment merges into the form.',
    } : null,
  };
}

function createAlternateFormConfiguration(
  workflow: AlternateFormReadModel,
  input: AlternateFormTemplateCloneInput,
): AlternateFormConfigurationReadModel | null {
  const composition = workflow.options.find((option) => option.id === input.templateId)?.composition;
  if (!composition) return null;
  const componentIds = new Set(input.componentTemplateIds ?? []);
  const components = composition.componentOptions.filter((entry) => componentIds.has(entry.id));
  const selectedAdvantages = new Set(input.advantageIds ?? []);
  const selectedFeatures = new Set((input.featureSelections ?? []).map((entry) => `${entry.componentTemplateId}\u0000${entry.featureId}`));
  const specs = [
    { kind: 'component' as const, label: 'Source templates', limit: composition.componentOptionCount,
      selected: componentIds, entries: composition.componentOptions.map((entry) => ({ value: entry.id, label: entry.name, detail: entry.detail, available: entry.available })) },
    { kind: 'advantage' as const, label: 'Advantages', limit: composition.advantageCount,
      selected: selectedAdvantages, entries: components.flatMap((entry) => entry.advantages).map((entry) => ({ ...entry, available: true })) },
    { kind: 'feature' as const, label: 'Features', limit: composition.featureCount,
      selected: selectedFeatures, entries: components.flatMap((component) => component.features.map((entry) => ({
        value: `${entry.componentTemplateId}\u0000${entry.featureId}`,
        label: `${component.name} — ${entry.label}`, detail: entry.detail, available: true,
        featureSelection: { componentTemplateId: entry.componentTemplateId, featureId: entry.featureId },
      }))) },
  ];
  const groups = specs.map((spec) => ({
    kind: spec.kind, label: spec.label, limit: spec.limit,
    remaining: Math.max(0, spec.limit - spec.selected.size),
    choices: spec.entries.map((entry) => ({
      ...entry, selected: spec.selected.has(entry.value),
      disabled: !entry.available || (!spec.selected.has(entry.value) && spec.selected.size >= spec.limit),
    })),
  }));
  const canApply = groups.every((group) => group.remaining === 0);
  return {
    templateId: input.templateId,
    requirement: `Choose ${composition.componentOptionCount} form, ${composition.advantageCount} advantage, and ${composition.featureCount} feature.`,
    validationGuidance: canApply ? 'Configuration complete.' : 'Complete required selections.',
    canApply,
    groups,
  };
}

function createActiveAlternateSheetModel(): CharacterSheetReadModel {
  const model = createSheetModel();
  const workflow = createAlternateFormWorkflow(true);
  return {
    ...model,
    profileId: 'primary',
    defenses: {
      ...model.defenses,
      damageThresholdsAvailable: true,
      evasion: derivedValue(CharacterScalarDefinition.COMBAT_EVASION, 10, 14),
      majorDamageThreshold: derivedValue(CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD, 8, 15),
      severeDamageThreshold: derivedValue(CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD, 16, 27),
    },
    traits: model.traits.map((trait) => trait.id === 'strength'
      ? { ...trait, effectiveValue: 4 }
      : trait),
    equipment: {
      activeWeapons: [{
        slot: 'non-slot',
        id: 'runtime-mode:alternateForm:attack',
        name: 'Shadow Wolf',
        trait: 'Strength',
        range: 'Melee',
        damageDisplay: '2d8+2 Physical',
        equipmentDetail: null,
      }],
      activeArmor: null,
      inventory: [],
    },
    alternateForm: {
      workflow,
      attack: workflow.active!.attack,
      advantages: workflow.active!.advantages,
      examples: workflow.active!.examples,
      notes: [
        { id: 'player', name: 'Player Notes', text: 'Protect allies.', sourceKind: 'class', kind: 'player' },
        { id: 'rules', name: 'Form Rules', text: 'Equipment merges into the form.', sourceKind: 'class', kind: 'reminder' },
      ],
      capabilities: {
        weaponAttacksAvailable: false,
        domainCardSpellActionsAvailable: false,
        equippedArmorIdentityVisible: false,
        inventorySummaryVisible: false,
        primaryArmorMechanicsRetained: true,
      },
    },
  };
}

function emptyCharacterSheetEquipment(): CharacterSheetEquipmentReadModel {
  return { weapons: [], armors: [], items: [] };
}

function restModel(): RestReadModel {
  return {
    restOptions: [
      { id: 'short', label: 'Short Rest' },
      { id: 'long', label: 'Long Rest' },
    ],
    downtimeMoveSlots: [{ id: 'move-1', label: 'Move 1', allowDuplicateMoves: true }],
    moves: {
      short: [{
        id: 'work-on-a-project',
        label: 'Work on a Project',
        description: 'Advance a project with the GM.',
        restKind: 'short',
        reminderOnly: true,
      }],
      long: [{
        id: 'work-on-a-project',
        label: 'Work on a Project',
        description: 'Advance a project with the GM.',
        restKind: 'long',
        reminderOnly: true,
      }],
    },
    reminders: [{ id: 'refresh', label: 'Refresh', text: 'Refresh class features as the rules direct.' }],
    characterTier: 2,
  };
}

function featureAction(overrides: Partial<FeatureActionReadModel> = {}): FeatureActionReadModel {
  return {
    sourceKind: 'subclass',
    sourceId: 'troubadour',
    actionId: 'feature-action',
    profileId: 'primary',
    featureId: 'troubadour',
    activationLabel: 'Invoke Feature',
    sourceText: 'Choose exactly two benefits until your next rest.',
    selectionCount: 2,
    options: [{
      id: 'evasion',
      label: 'Increase Evasion.',
      sourceText: 'Increase Evasion.',
      enhancements: [],
      eligibleTargets: [],
    }, {
      id: 'character-trait',
      label: 'Increase a character trait.',
      sourceText: 'Increase a character trait.',
      targetInput: {
        kind: 'singleton_scalar',
        label: 'Character trait',
        category: 'trait',
        required: true,
      },
      enhancements: [],
      eligibleTargets: [
        { target: CharacterScalarDefinition.TRAIT_AGILITY.key, label: 'Agility' },
        { target: CharacterScalarDefinition.TRAIT_STRENGTH.key, label: 'Strength' },
      ],
    }],
    usageLimit: 1,
    recharge: 'long_rest',
    effectExpiration: 'next_rest',
    spentUses: 0,
    remainingUses: 1,
    activeSelections: [],
    ...overrides,
  };
}

interface RuntimeViewHarness {
  managers: AppManagers;
  model: CharacterSheetReadModel;
  counterCalls: Array<{ counter: string; value: number }>;
  goldCalls: Array<{ method: string; value: number }>;
  armorCalls: string[];
  equipmentCalls: string[];
  manualEffectCalls: EnhancementContributionInput[];
  effectCalls: string[];
  restCalls: string[];
  diceCalls: string[];
  featureActionCalls: FeatureActionActivationInput[];
  featureActionEndCalls: FeatureActionIdentity[];
  alternateFormCalls: Array<{ method: string; input?: unknown }>;
  capabilities: EnhancementTemplateCapabilities;
  setCharacterSheetEquipment(value: CharacterSheetEquipmentReadModel): void;
  setRuntimeCards(value: DomainCardCatalogEntry[]): void;
  setAvailableEffects(value: EffectAvailableRow[]): void;
  setActiveEffects(value: EffectActiveSummaryRow[]): void;
  setPendingDiceResult(value: DiceResultReadModel | null): void;
  setRestModel(value: RestReadModel): void;
  setFeatureActions(value: FeatureActionReadModel[]): void;
  setAlternateForm(workflow: AlternateFormReadModel | null, activeModel?: CharacterSheetReadModel | null): void;
  rejectManualEffects(value: boolean): void;
  rejectFeatureActions(value: boolean): void;
}

function createHarness(): RuntimeViewHarness {
  const model = createSheetModel();
  const counterCalls: Array<{ counter: string; value: number }> = [];
  const goldCalls: Array<{ method: string; value: number }> = [];
  const armorCalls: string[] = [];
  const equipmentCalls: string[] = [];
  const manualEffectCalls: EnhancementContributionInput[] = [];
  const effectCalls: string[] = [];
  const restCalls: string[] = [];
  const diceCalls: string[] = [];
  const featureActionCalls: FeatureActionActivationInput[] = [];
  const featureActionEndCalls: FeatureActionIdentity[] = [];
  const alternateFormCalls: Array<{ method: string; input?: unknown }> = [];
  const alternateFormAffordabilityCalls: Array<{
    activationModeId: string;
    selectedScalarKey?: string;
  }> = [];
  let activeAlternateSheet: CharacterSheetReadModel | null = null;
  let runtimeEquipment = emptyCharacterSheetEquipment();
  let runtimeCards: DomainCardCatalogEntry[] = [];
  let availableEffects: EffectAvailableRow[] = [];
  let activeEffects: EffectActiveSummaryRow[] = [];
  let pendingDiceResult: DiceResultReadModel | null = null;
  let currentRestModel = restModel();
  let featureActions: FeatureActionReadModel[] = [];
  let rejectManualEffect = false;
  let rejectFeatureAction = false;
  const capabilities: EnhancementTemplateCapabilities = {
    operations: ['add', 'subtract', 'set'],
    amountKinds: ['fixed', 'dice', 'scalar_lookup'],
    dieSizes: [4, 6, 8, 10, 12, 20],
    contributionDurations: ['until_long_rest'],
  };
  const classState = {
    primary: { slot: 'primary', source: 'base', classId: 'bard', subclassId: 'troubadour' },
    secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
  };
  const managers = {
    characterManager: {
      getSnapshot: () => ({ document: { metadata: { name: 'Vesper' } } }),
      getPlayState: () => ({
        profiles: [{ id: 'primary', kind: 'character', label: 'Character' }],
      }),
    },
    classManager: {
      getSnapshot: () => structuredClone(classState),
    },
    heritageManager: {
      getSnapshot: () => ({ ancestryMode: 'standard', selectedAncestryFeatureIds: [] }),
      getSelectedAncestryIds: () => [],
      getSelectedCommunityId: () => null,
    },
    levelingManager: {
      getSnapshot: () => ({ level: 4 }),
    },
    notesManager: {
      getNotes: () => ({
        profileId: 'primary',
        description: '',
        backgroundAnswers: [],
        connections: [],
        sessionNotes: [],
        freeform: '',
        portrait: null,
      }),
    },
    packManager: {
      getClassPackReadModel: () => ({
        classes: [{
          id: 'bard',
          name: 'Bard',
          description: '',
          overviewText: '',
          domains: [],
          startingStats: [],
          startingEvasion: 10,
          startingHitPoints: 6,
          startingStress: 7,
          classItems: [],
          startingInventory: { take: [], choices: [] },
          suggestedTraits: [],
          suggestedLoadout: [],
          backgroundQuestionPrompts: [],
          connectionQuestionPrompts: [],
          features: [],
          subclasses: [{
            id: 'troubadour',
            classId: 'bard',
            name: 'Troubadour',
            description: '',
            foundationFeatureText: '',
            features: [],
          }],
        }],
      }),
      getHeritagePackReadModel: () => ({ ancestries: [], communities: [] }),
    },
    characterSheetManager: {
      getReadModel: () => structuredClone(model),
      getPrimaryReadModel: () => structuredClone({ ...model, alternateForm: null }),
      getActiveAlternateFormReadModel: () => structuredClone(activeAlternateSheet),
      updatePrimaryProfileCounter: (counter: string, value: number) => {
        counterCalls.push({ counter, value });
        return structuredClone(model);
      },
      adjustPrimaryGold: (value: number) => {
        goldCalls.push({ method: 'adjust', value });
        return structuredClone(model);
      },
      updatePrimaryGoldHandfuls: (value: number) => {
        goldCalls.push({ method: 'set', value });
        return structuredClone(model);
      },
    },
    classFeatureManager: {
      getAlternateFormConfigurationReadModel: (_moduleId: string, input: AlternateFormTemplateCloneInput) => (
        createAlternateFormConfiguration(createAlternateFormWorkflow(), input)
      ),
      cloneAlternateFormTemplate: (_profileId: string, input: {
        templateId: string; componentTemplateIds?: string[]; advantageIds?: string[]; featureSelections?: string[];
      }) => ({
        templateId: input.templateId,
        composition: input.componentTemplateIds ? {
          componentTemplateIds: [...input.componentTemplateIds],
          advantageIds: [...(input.advantageIds ?? [])],
          featureSelections: [...(input.featureSelections ?? [])],
        } : null,
        customization: {},
      }),
      getAlternateFormDraftReadModel: (
        _profileId: string,
        input: AlternateFormCustomFormInput,
        activation?: { activationModeId: string; selectedScalarKey?: string },
      ) => {
        if (activation) alternateFormAffordabilityCalls.push(structuredClone(activation));
        const missingInput = activation?.activationModeId === 'evolution' && !activation.selectedScalarKey;
        return {
          ...structuredClone(input),
          categoryLabel: input.templateId === 'hybrid' ? 'Hybrid' : 'Wolf',
          tier: input.templateId === 'wolf' ? 1 : 2,
          detail: { title: input.customization.name ?? 'Wolf', facts: [], features: [] },
          attack: { range: 'Melee', trait: 'Strength', damage: 'd8+2', damageType: 'Physical' },
          available: true,
          canTransform: Boolean(activation) && !missingInput,
          ...(missingInput ? { transformUnavailableReason: 'Character trait input is required.' } : {}),
        };
      },
      createAlternateForm: (_profileId: string, input: AlternateFormCustomFormInput, portrait?: unknown) => {
        const saved = { ...structuredClone(input), ...(portrait ? { portrait: structuredClone(portrait) } : {}) };
        alternateFormCalls.push({ method: 'create', input: saved });
        return {
          id: 'created-form', ...saved, categoryLabel: 'Wolf', tier: 1,
          detail: { title: input.customization.name ?? 'Wolf', facts: [], features: [] },
          attack: null, available: true,
        };
      },
      updateAlternateForm: (_profileId: string, presetId: string, input: AlternateFormCustomFormInput) => {
        alternateFormCalls.push({ method: `update:${presetId}`, input: structuredClone(input) });
        return {
          id: presetId, ...structuredClone(input), categoryLabel: 'Wolf', tier: 1,
          detail: { title: input.customization.name ?? 'Wolf', facts: [], features: [] },
          attack: null, available: true,
        };
      },
      setAlternateFormPortrait: (moduleId: string, formId: string, portrait: unknown) => {
        alternateFormCalls.push({ method: 'portrait', input: { moduleId, formId, portrait } });
        return true;
      },
      saveAndTransformAlternateForm: (input: unknown) => {
        alternateFormCalls.push({ method: 'save-and-transform', input: structuredClone(input) });
        return createAlternateFormWorkflow(true);
      },
      deleteAlternateForm: (_profileId: string, presetId: string) => {
        alternateFormCalls.push({ method: `delete:${presetId}` });
        return true;
      },
      activateAlternateForm: (input: AlternateFormActivationInput) => {
        alternateFormCalls.push({ method: 'activate', input: structuredClone(input) });
        return createAlternateFormWorkflow(true);
      },
      changeAlternateForm: (input: AlternateFormActivationInput) => {
        alternateFormCalls.push({ method: 'change', input: structuredClone(input) });
        return createAlternateFormWorkflow(true);
      },
      endAlternateForm: (profileId: string) => {
        alternateFormCalls.push({ method: `end:${profileId}` });
        return createAlternateFormWorkflow(false);
      },
    },
    domainCardsManager: {
      getLoadoutCards: () => structuredClone(runtimeCards),
    },
    equipmentManager: {
      getEquipmentPlayReadModel: () => structuredClone(runtimeEquipment),
      markEquippedArmorSlot: () => {
        armorCalls.push('mark');
      },
      unmarkEquippedArmorSlot: () => {
        armorCalls.push('unmark');
      },
      equipWeaponInPlay: (id: string) => equipmentCalls.push(`equip:${id}`),
      unequipWeaponInPlay: (id: string) => equipmentCalls.push(`unequip:${id}`),
      equipArmorInPlay: (id: string) => equipmentCalls.push(`equip-armor:${id}`),
      unequipArmorInPlay: () => equipmentCalls.push('unequip-armor'),
      removeWeaponInPlay: (id: string) => equipmentCalls.push(`remove:${id}`),
      removeArmorInPlay: (id: string) => equipmentCalls.push(`remove-armor:${id}`),
      incrementItemQuantityInPlay: (id: string) => equipmentCalls.push(`increment:${id}`),
      decrementItemQuantityInPlay: (id: string) => equipmentCalls.push(`decrement:${id}`),
      useItemInPlay: (id: string) => equipmentCalls.push(`use:${id}`),
      removeItemInPlay: (id: string) => equipmentCalls.push(`remove-item:${id}`),
      completeItemUseDiceResult: (id: string, value: number) => {
        diceCalls.push(`item:${id}:${value}`);
      },
    },
    restManager: {
      getReadModel: () => structuredClone(currentRestModel),
      applyRestMove: () => {
        restCalls.push('move');
        return { status: 'reminder_only', readModel: restModel() };
      },
      completeRest: () => {
        restCalls.push('complete');
        return restModel();
      },
      completeRestDiceResult: (id: string, value: number) => {
        diceCalls.push(`rest:${id}:${value}`);
        pendingDiceResult = null;
        return structuredClone(currentRestModel);
      },
    },
    effectsManager: {
      getAvailableEffectsReadModel: () => ({ rows: structuredClone(availableEffects) }),
      getActiveEffectsSummaryReadModel: () => ({ rows: structuredClone(activeEffects) }),
      applyManualEffect: (input: EnhancementContributionInput) => {
        manualEffectCalls.push(structuredClone(input));
        if (rejectManualEffect) throw new Error('Manual effect rejected by owner.');
        return { rows: structuredClone(availableEffects) };
      },
      removeManualEffect: (target: string) => {
        effectCalls.push(`remove-manual:${target}`);
        return { rows: structuredClone(availableEffects) };
      },
      applyConditionEffect: (id: string) => {
        effectCalls.push(`apply-condition:${id}`);
        return { rows: structuredClone(availableEffects) };
      },
      removeConditionEffect: (id: string) => {
        effectCalls.push(`remove-condition:${id}`);
        return { rows: structuredClone(availableEffects) };
      },
      applyCustomEffect: (id: string) => {
        effectCalls.push(`apply-custom:${id}`);
        return { rows: structuredClone(availableEffects) };
      },
      removeCustomEffect: (id: string) => {
        effectCalls.push(`remove-custom:${id}`);
        return { rows: structuredClone(availableEffects) };
      },
      getFeatureActionsReadModel: () => ({ actions: structuredClone(featureActions) }),
      activateFeatureAction: (input: FeatureActionActivationInput) => {
        featureActionCalls.push(structuredClone(input));
        if (rejectFeatureAction) throw new Error('Feature action rejected by owner.');
        featureActions = featureActions.map((action) => (
          action.sourceKind === input.sourceKind
            && action.sourceId === input.sourceId
            && action.actionId === input.actionId
            && action.profileId === input.profileId
            ? {
              ...action,
              activeSelections: structuredClone(input.selections),
              spentUses: action.spentUses + (action.usageLimit === null ? 0 : 1),
              remainingUses: action.remainingUses === null ? null : Math.max(0, action.remainingUses - 1),
            }
            : action
        ));
        return { actions: structuredClone(featureActions) };
      },
      endFeatureAction: (input: FeatureActionIdentity) => {
        featureActionEndCalls.push(structuredClone(input));
        featureActions = featureActions.map((action) => (
          action.sourceKind === input.sourceKind
            && action.sourceId === input.sourceId
            && action.actionId === input.actionId
            && action.profileId === input.profileId
            ? { ...action, activeSelections: [] }
            : action
        ));
        return { actions: structuredClone(featureActions) };
      },
    },
    enhancementManager: {
      getEnhancementTemplateCapabilities: () => capabilities,
    },
    diceResolutionManager: {
      getPendingDiceResultRequest: () => structuredClone(pendingDiceResult),
      cancelDiceResultRequest: (id: string) => {
        diceCalls.push(`cancel:${id}`);
        const cancelled = pendingDiceResult;
        pendingDiceResult = null;
        return structuredClone(cancelled);
      },
    },
  } as unknown as AppManagers;

  return {
    managers,
    model,
    counterCalls,
    goldCalls,
    armorCalls,
    equipmentCalls,
    manualEffectCalls,
    effectCalls,
    restCalls,
    diceCalls,
    featureActionCalls,
    featureActionEndCalls,
    alternateFormCalls,
    alternateFormAffordabilityCalls,
    capabilities,
    setCharacterSheetEquipment: (value) => {
      runtimeEquipment = value;
    },
    setRuntimeCards: (value) => {
      runtimeCards = value;
    },
    setAvailableEffects: (value) => {
      availableEffects = value;
    },
    setActiveEffects: (value) => {
      activeEffects = value;
    },
    setPendingDiceResult: (value) => {
      pendingDiceResult = value;
    },
    setRestModel: (value) => {
      currentRestModel = value;
    },
    setFeatureActions: (value) => {
      featureActions = structuredClone(value);
    },
    setAlternateForm: (workflow, activeModel = null) => {
      model.alternateForm = workflow ? {
        workflow: structuredClone(workflow),
        attack: null,
        advantages: [],
        examples: [],
        notes: [],
        capabilities: {
          weaponAttacksAvailable: true,
          domainCardSpellActionsAvailable: true,
          equippedArmorIdentityVisible: true,
          inventorySummaryVisible: true,
          primaryArmorMechanicsRetained: true,
        },
      } : null;
      activeAlternateSheet = structuredClone(activeModel);
    },
    rejectManualEffects: (value) => {
      rejectManualEffect = value;
    },
    rejectFeatureActions: (value) => {
      rejectFeatureAction = value;
    },
  };
}

test('alternate-form action opens an accessible saved-form dialog and delegates fixed preset creation and activation inputs', () => {
  const harness = createHarness();
  harness.setAlternateForm(createAlternateFormWorkflow());
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    const owningFeature = findRequired(root, (entry) => entry.dataset.featureId === 'troubadour', 'owning feature');
    findRequired(
      owningFeature,
      (entry) => entry.tagName === 'button' && entry.textContent === 'Shift Form',
      'pack-authored action in owning feature',
    ).click();
    const dialog = findRequired(
      root,
      (entry) => entry.attributes.get('role') === 'dialog' && entry.attributes.get('aria-label') === 'Shift Form',
      'alternate-form dialog',
    );
    assert.match(dialog.textContent, /Shadow Wolf/);

    const formSelector = findRequired(dialog, (entry) => entry.attributes.get('aria-label') === 'Form selection', 'Form selection');
    formSelector.value = 'template:wolf';
    formSelector.dispatchEvent('change');
    const label = findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Form name', 'label');
    label.value = 'Night Wolf';
    label.dispatchEvent('input');
    findRequired(root, (entry) => entry.dataset.action === 'save-alternate-form', 'Save').click();
    assert.deepEqual(harness.alternateFormCalls[0], {
      method: 'create',
      input: {
        templateId: 'wolf', composition: null, customization: { name: 'Night Wolf' },
      },
    });

    const mode = findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Activation method', 'mode');
    mode.value = 'evolution';
    mode.dispatchEvent('change');
    const trait = findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Character trait', 'trait');
    trait.value = CharacterScalarDefinition.TRAIT_STRENGTH.key;
    trait.dispatchEvent('change');
    findRequired(root, (entry) => entry.dataset.action === 'confirm-alternate-form-activation', 'Transform').click();
    assert.deepEqual(harness.alternateFormCalls.at(-1), {
      method: 'activate',
      input: {
        moduleId: 'alternate-form:primary:forms', formId: 'created-form',
        activationModeId: 'evolution', selectedScalarKey: CharacterScalarDefinition.TRAIT_STRENGTH.key,
      },
    });
  } finally {
    restore();
  }
});

test('the new-form editor passes its prepared portrait to Save and Save & Transform', async t => {
  const { restore } = installFakeDocument();
  const previousReader = Object.getOwnPropertyDescriptor(globalThis, 'FileReader');
  const previousImage = Object.getOwnPropertyDescriptor(globalThis, 'Image');
  class Reader {
    result = 'data:image/png;base64,YQ==';
    onload?: () => void;
    readAsDataURL() { this.onload?.(); }
  }
  class PortraitImage {
    naturalWidth = 512;
    naturalHeight = 512;
    onload?: () => void;
    set src(_source: string) { this.onload?.(); }
  }
  const dataUrl = 'data:image/webp;base64,YQ==';
  Reflect.set(globalThis, 'FileReader', Reader);
  Reflect.set(globalThis, 'Image', PortraitImage);
  const createElement = document.createElement.bind(document);
  t.mock.method(document, 'createElement', (tag: string) => {
    const element = createElement(tag);
    if (tag === 'canvas') Object.assign(element, {
      getContext: () => ({ drawImage: () => undefined }),
      toDataURL: () => dataUrl,
    });
    return element;
  });
  try {
    for (const method of ['create', 'save-and-transform']) {
      const harness = createHarness();
      harness.setAlternateForm(createAlternateFormWorkflow());
      const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
      findRequired(root, entry => entry.tagName === 'button' && entry.textContent === 'Shift Form', 'form dialog').click();
      const selector = findRequired(root, entry => entry.getAttribute('aria-label') === 'Form selection', 'selector');
      selector.value = 'template:wolf';
      selector.dispatchEvent('change');
      const file = findRequired(root, entry => entry.type === 'file', 'portrait upload');
      Reflect.set(file.parentElement!.parentElement!, 'isConnected', true);
      Reflect.set(file, 'files', [new File(['image'], 'form.png', { type: 'image/png' })]);
      file.dispatchEvent('change');
      await new Promise(resolve => setImmediate(resolve));
      assert.deepEqual(harness.alternateFormCalls, []);
      const action = method === 'create' ? 'save-alternate-form' : 'confirm-alternate-form-activation';
      findRequired(root, entry => entry.dataset.action === action, 'save draft').click();
      assert.equal(harness.alternateFormCalls.length, 1);
      assert.equal(harness.alternateFormCalls[0]?.method, method);
      const input = harness.alternateFormCalls[0]?.input as { portrait?: { dataUrl: string }; formId?: string };
      assert.equal(input.portrait?.dataUrl, dataUrl);
      assert.equal(input.formId, undefined);
    }
  } finally {
    restore();
    if (previousReader) Object.defineProperty(globalThis, 'FileReader', previousReader);
    else Reflect.deleteProperty(globalThis, 'FileReader');
    if (previousImage) Object.defineProperty(globalThis, 'Image', previousImage);
    else Reflect.deleteProperty(globalThis, 'Image');
  }
});

test('alternate-form cosmetic fields preserve focus and exact selection across successive view rerenders', () => {
  const harness = createHarness();
  harness.setAlternateForm(createAlternateFormWorkflow());
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    findRequired(root, (entry) => entry.tagName === 'button' && entry.textContent === 'Shift Form', 'action').click();
    const selector = findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Form selection', 'selector');
    selector.value = 'saved:preset-wolf';
    selector.dispatchEvent('change');

    for (const label of ['Form name', 'Appearance', 'Attack description', 'Notes']) {
      let field = findRequired(root, (entry) => entry.attributes.get('aria-label') === label, label);
      field.focus();
      field.value = `${field.value}x`;
      field.setSelectionRange(1, 1);
      field.dispatchEvent('input');

      field = findRequired(root, (entry) => entry.attributes.get('aria-label') === label, `${label} rerender`);
      assert.equal(Reflect.get(document, 'activeElement'), field, `${label} should retain focus`);
      assert.deepEqual([field.selectionStart, field.selectionEnd], [1, 1]);

      field.value = `${field.value}y`;
      field.setSelectionRange(1, 2);
      field.dispatchEvent('input');
      field = findRequired(root, (entry) => entry.attributes.get('aria-label') === label, `${label} second rerender`);
      assert.equal(Reflect.get(document, 'activeElement'), field, `${label} should retain focus again`);
      assert.deepEqual([field.selectionStart, field.selectionEnd], [1, 2]);
    }
  } finally {
    restore();
  }
});

test('alternate-form lifecycle matches only its typed owning feature for inactive and active states', () => {
  const harness = createHarness();
  const workflow = createAlternateFormWorkflow();
  harness.setAlternateForm(workflow);
  const { restore } = installFakeDocument();

  try {
    const matching = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    assert.equal(findRequired(
      matching,
      (entry) => entry.className.includes('runtime-sheet-field-label') && entry.textContent === 'Name',
      'normal Sheet name label',
    ).parentElement?.textContent, 'NameVesper');
    assert.equal(findFakeElements(
      matching,
      (entry) => entry.className.includes('runtime-alternate-form-status'),
    ).length, 0);
    const subclassFeature = findRequired(matching, (entry) => entry.dataset.featureId === 'troubadour', 'secondary feature');
    const secondaryActions = findFakeElements(
      subclassFeature,
      (entry) => entry.dataset.alternateFormAction === workflow.moduleId,
    );
    assert.equal(secondaryActions.length, 1);
    assert.equal(secondaryActions[0]?.className, 'runtime-feature-action-button');
    assert.equal(secondaryActions[0]?.parentElement?.className, 'runtime-feature-action-controls');

    const unrelated = createAlternateFormWorkflow();
    unrelated.sourceLink = { sourceKind: 'subclassCard', sourceId: 'unrelated-card' };
    harness.setAlternateForm(unrelated);
    const unrelatedRoot = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    assert.equal(findFakeElements(unrelatedRoot, (entry) => Boolean(entry.dataset.alternateFormAction)).length, 0);

    const primary = createAlternateFormWorkflow();
    primary.sourceLink = { sourceKind: 'classFeature', sourceId: 'class-feature' };
    harness.model.features.classFeatures.push({
      id: 'class-feature', name: 'Class Feature', text: 'Owns the form.', sourceKind: 'class',
    });
    harness.setAlternateForm(primary);
    const primaryRoot = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    const primaryFeature = findRequired(primaryRoot, (entry) => entry.dataset.featureId === 'class-feature', 'primary feature');
    const primaryActions = findFakeElements(primaryFeature, (entry) => Boolean(entry.dataset.alternateFormAction));
    assert.equal(primaryActions.length, 1);
    assert.equal(primaryActions[0]?.className, 'runtime-feature-action-button');
    assert.equal(primaryActions[0]?.parentElement?.className, 'runtime-feature-action-controls');

    const active = createAlternateFormWorkflow(true);
    harness.setAlternateForm(active, createActiveAlternateSheetModel());
    const activeRoot = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    const activeFeature = findRequired(activeRoot, (entry) => entry.dataset.featureId === 'troubadour', 'active owner');
    assert.equal(findFakeElements(activeRoot, (entry) => entry.className.includes('runtime-alternate-form-banner')).length, 0);
    assert.notEqual(findFakeElement(activeFeature, (entry) => entry.textContent === 'Change'), null);
    assert.notEqual(findFakeElement(activeFeature, (entry) => entry.textContent === 'End'), null);
    assert.equal(findRequired(
      activeRoot,
      (entry) => entry.className.includes('runtime-sheet-field-label') && entry.textContent === 'Name',
      'active form Sheet name label',
    ).parentElement?.textContent, 'NameShadow Wolf');
    assert.equal(findFakeElements(
      activeRoot,
      (entry) => entry.className.includes('runtime-alternate-form-status'),
    ).length, 0);

    const fallbackWorkflow = createAlternateFormWorkflow(true);
    fallbackWorkflow.active!.label = 'Wolf';
    const fallbackModel = createActiveAlternateSheetModel();
    fallbackModel.alternateForm!.workflow.active!.label = 'Wolf';
    harness.setAlternateForm(fallbackWorkflow, fallbackModel);
    const fallbackRoot = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    assert.equal(findRequired(
      fallbackRoot,
      (entry) => entry.className.includes('runtime-sheet-field-label') && entry.textContent === 'Name',
      'fallback form Sheet name label',
    ).parentElement?.textContent, 'NameWolf');
  } finally {
    restore();
  }
});

test('hybrid preset editor remains incomplete until exact pack-authored composition choices are selected', () => {
  const harness = createHarness();
  harness.setAlternateForm(createAlternateFormWorkflow());
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    findRequired(root, (entry) => entry.tagName === 'button' && entry.textContent === 'Shift Form', 'action').click();
    const selector = findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Form selection', 'selector');
    selector.value = 'template:hybrid';
    selector.dispatchEvent('change');
    const apply = findRequired(root, (entry) => entry.textContent === 'Apply Configuration', 'Apply Configuration');
    assert.equal(apply.disabled, true);
    let choices = findFakeElements(root, (entry) => entry.type === 'checkbox' && entry.dataset.alternateFormChoice);
    assert.equal(choices.length, 1);
    choices[0].checked = true;
    choices[0].dispatchEvent('change');
    choices = findFakeElements(root, (entry) => entry.type === 'checkbox' && entry.dataset.alternateFormChoice);
    assert.equal(choices.length, 3);
    for (const choice of choices.slice(1)) {
      choice.checked = true;
      choice.dispatchEvent('change');
    }
    assert.equal(findRequired(root, (entry) => entry.textContent === 'Apply Configuration', 'Apply Configuration').disabled, false);
    findRequired(root, (entry) => entry.textContent === 'Apply Configuration', 'Apply Configuration').click();
    assert.equal(findRequired(root, (entry) => entry.dataset.action === 'save-alternate-form', 'Save').disabled, false);
  } finally {
    restore();
  }
});

test('Configure Form preserves semantic focus and dialog scroll across consecutive selections', () => {
  const harness = createHarness();
  harness.setAlternateForm(createAlternateFormWorkflow());
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    findRequired(root, (entry) => entry.tagName === 'button' && entry.textContent === 'Shift Form', 'action').click();
    const selector = findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Form selection', 'selector');
    selector.value = 'template:hybrid';
    selector.dispatchEvent('change');

    for (const kind of ['component', 'advantage', 'feature']) {
      let dialog = findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Configure Form', 'dialog');
      dialog.scrollTop = 240;
      const choice = findRequired(root, (entry) => (
        entry.dataset.alternateFormChoice?.startsWith(`${kind}:`) && !entry.checked
      ), `${kind} choice`);
      const identity = choice.dataset.alternateFormChoice;
      choice.focus();
      choice.checked = true;
      choice.dispatchEvent('change');

      dialog = findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Configure Form', 'rerendered dialog');
      const restoredChoice = findRequired(root, (entry) => (
        entry.dataset.alternateFormChoice === identity
      ), `restored ${kind} choice`);
      assert.equal(dialog.scrollTop, 240, `${kind} selection should retain dialog scroll`);
      assert.equal(Reflect.get(document, 'activeElement'), restoredChoice, `${kind} selection should retain focus`);
    }
  } finally {
    restore();
  }
});

test('alternate-form activation method refreshes owner affordability without losing dialog interaction', () => {
  const harness = createHarness();
  harness.setAlternateForm(createAlternateFormWorkflow());
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    findRequired(root, (entry) => entry.tagName === 'button' && entry.textContent === 'Shift Form', 'action').click();
    let selector = findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Form selection', 'selector');
    selector.value = 'saved:preset-wolf';
    selector.dispatchEvent('change');

    let dialog = findRequired(root, (entry) => (
      entry.attributes.get('role') === 'dialog' && entry.attributes.get('aria-label') === 'Shift Form'
    ), 'dialog');
    dialog.scrollTop = 220;
    let mode = findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Activation method', 'mode');
    mode.focus();
    mode.value = 'evolution';
    mode.dispatchEvent('change');

    dialog = findRequired(root, (entry) => (
      entry.attributes.get('role') === 'dialog' && entry.attributes.get('aria-label') === 'Shift Form'
    ), 'rerendered dialog');
    mode = findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Activation method', 'rerendered mode');
    assert.equal(dialog.scrollTop, 220);
    assert.equal(Reflect.get(document, 'activeElement'), mode);
    assert.deepEqual(harness.alternateFormAffordabilityCalls.at(-1), { activationModeId: 'evolution' });
    assert.match(dialog.textContent, /Character trait input is required/);
    assert.equal(findRequired(
      dialog,
      (entry) => entry.dataset.action === 'confirm-alternate-form-activation',
      'disabled Transform',
    ).disabled, true);

    dialog.scrollTop = 220;
    let trait = findRequired(dialog, (entry) => entry.attributes.get('aria-label') === 'Character trait', 'trait');
    trait.focus();
    trait.value = CharacterScalarDefinition.TRAIT_STRENGTH.key;
    trait.dispatchEvent('change');

    dialog = findRequired(root, (entry) => (
      entry.attributes.get('role') === 'dialog' && entry.attributes.get('aria-label') === 'Shift Form'
    ), 'updated dialog');
    trait = findRequired(dialog, (entry) => entry.attributes.get('aria-label') === 'Character trait', 'updated trait');
    assert.equal(dialog.scrollTop, 220);
    assert.equal(Reflect.get(document, 'activeElement'), trait);
    assert.deepEqual(harness.alternateFormAffordabilityCalls.at(-1), {
      activationModeId: 'evolution', selectedScalarKey: CharacterScalarDefinition.TRAIT_STRENGTH.key,
    });
    assert.equal(findRequired(
      dialog,
      (entry) => entry.dataset.action === 'confirm-alternate-form-activation',
      'enabled Transform',
    ).disabled, false);
  } finally {
    restore();
  }
});

test('continuous alternate-form dialog confirms dirty switching and delegates dirty Transform atomically', () => {
  const harness = createHarness();
  harness.setAlternateForm(createAlternateFormWorkflow());
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    findRequired(root, (entry) => entry.tagName === 'button' && entry.textContent === 'Shift Form', 'action').click();
    let selector = findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Form selection', 'selector');
    selector.value = 'saved:preset-wolf';
    selector.dispatchEvent('change');
    let label = findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Form name', 'label');
    label.value = 'Edited Wolf';
    label.dispatchEvent('input');
    selector = findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Form selection', 'selector');
    selector.value = 'template:wolf';
    selector.dispatchEvent('change');
    assert.match(root.textContent, /Save changes before switching forms/);
    findRequired(root, (entry) => entry.textContent === 'Cancel', 'Cancel switch').click();
    assert.notEqual(findFakeElement(root, (entry) => entry.attributes.get('aria-label') === 'Form name'), null);

    findRequired(root, (entry) => entry.dataset.action === 'confirm-alternate-form-activation', 'Save & Transform').click();
    assert.deepEqual(harness.alternateFormCalls.at(-1), {
      method: 'save-and-transform',
      input: {
        moduleId: 'alternate-form:primary:forms',
        formId: 'preset-wolf',
        form: {
          templateId: 'wolf', composition: null,
          customization: { name: 'Edited Wolf', appearance: 'Silver fur.', notes: 'Protect allies.' },
        },
        activationModeId: 'standard',
      },
    });
  } finally {
    restore();
  }
});

test('display fallback hides activation and unavailable saved forms remain visible but disabled', () => {
  const harness = createHarness();
  const { restore } = installFakeDocument();

  try {
    const fallback = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    assert.equal(findFakeElement(fallback, (entry) => entry.tagName === 'button' && entry.textContent === 'Shift Form'), null);

    const workflow = createAlternateFormWorkflow();
    workflow.forms[0] = {
      ...workflow.forms[0],
      available: false,
      unavailableReason: 'Requires tier 2.',
    };
    harness.setAlternateForm(workflow);
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    findRequired(root, (entry) => entry.tagName === 'button' && entry.textContent === 'Shift Form', 'action').click();
    assert.match(root.textContent, /Requires tier 2/);
    assert.equal(findRequired(
      root,
      (entry) => entry.value === 'saved:preset-wolf',
      'unavailable saved option',
    ).disabled, true);
  } finally {
    restore();
  }
});

test('active alternate form switches the existing Sheet, preserves Equipment access, and has a focused PDF target', () => {
  const harness = createHarness();
    const workflow = createAlternateFormWorkflow(true);
    const activeModel = createActiveAlternateSheetModel();
    const portrait = { mimeType: 'image/webp', dataUrl: 'data:image/webp;base64,YQ==', updatedAt: '2026-11-12T00:00:00.000Z' };
    const primaryPortrait = { ...portrait, dataUrl: 'data:image/webp;base64,Yg==' };
    workflow.forms[0]!.portrait = portrait;
    activeModel.alternateForm!.workflow.active!.portrait = portrait;
    activeModel.alternateForm!.workflow.forms[0]!.portrait = portrait;
    const getNotes = harness.managers.notesManager.getNotes.bind(harness.managers.notesManager);
    Object.assign(harness.managers.notesManager, { getNotes: () => ({ ...getNotes('primary'), portrait: primaryPortrait }) });
    const longClassFeature = `Class feature reference ${'must stay on its own print page. '.repeat(40)}`;
    activeModel.features.classFeatures[0] = {
      ...activeModel.features.classFeatures[0],
      text: longClassFeature,
    };
    harness.setAlternateForm(workflow, activeModel);
  harness.setCharacterSheetEquipment({
    weapons: [], armors: [], items: [{
      itemId: 'rope', name: 'Rope', type: 'Utility', quantity: 1, supportsUse: false, canUse: false,
      canRemove: true, canIncrementQuantity: true, canDecrementQuantity: true, description: '',
      subtitle: '', summary: '', featureSummary: '', detailLines: [], featureLines: [],
      enhancementLines: [], enhancementDetailLines: [],
    }],
  });
  const { restore } = installFakeDocument();

  try {
    const synchronized: HTMLElement[] = [];
    const root = createCharacterSheetMessage(
      RUNTIME_VIEW, harness.managers, undefined, undefined, (element) => synchronized.push(element),
    ) as unknown as FakeDomElement;
    assert.match(root.textContent, /Shadow Wolf/);
    assert.equal(findRequired(root, entry => entry.tagName === 'img', 'form portrait').getAttribute('src'), portrait.dataUrl);
    assert.match(root.textContent, /No slotShadow WolfStrength \/ Melee2d8\+2 Physical/);
    assert.match(root.textContent, /Keen Senses/);
    assert.match(root.textContent, /Beast Form Notes|Shift Form Notes/);
    assert.match(root.textContent, /Protect allies/);
    assert.doesNotMatch(root.textContent, /No active weapons equipped|No armor equipped/);
    assert.doesNotMatch(root.textContent, /Damage thresholds not available/);
    findRequired(root, (entry) => entry.textContent === 'Change', 'Change').click();
    findRequired(root, entry => entry.textContent === 'Remove Portrait', 'remove saved form portrait').click();
    assert.deepEqual(harness.alternateFormCalls.at(-1), {
      method: 'portrait',
      input: { moduleId: workflow.moduleId, formId: workflow.forms[0]!.id, portrait: null },
    });
    assert.equal(synchronized.at(-1), root);
    findRequired(root, (entry) => entry.dataset.action === 'confirm-alternate-form-activation', 'Change Form').click();
    assert.equal(harness.alternateFormCalls.at(-1)?.method, 'change');

    findRequired(root, (entry) => entry.textContent === 'Change', 'Change').click();
    findRequired(root, (entry) => entry.textContent === 'Delete', 'Delete').click();
    assert.equal(findRequired(root, (entry) => entry.textContent === 'Confirm Delete', 'confirmation').textContent, 'Confirm Delete');
    findRequired(root, (entry) => entry.textContent === 'Confirm Delete', 'confirmation').click();
    assert.equal(harness.alternateFormCalls.at(-1)?.method, 'delete:preset-wolf');
    findRequired(root, (entry) => entry.textContent === 'Close', 'Close').click();
    findTab(root, 'Equipment').click();
    assert.match(root.textContent, /Rope/);

    findTab(root, 'Sheet').click();
    findRequired(root, (entry) => entry.dataset.action === 'end-alternate-form', 'End').click();
    assert.equal(harness.alternateFormCalls.at(-1)?.method, 'end:alternate-form:primary:forms');

    const activeTarget = createCharacterSheetActiveFormPrintTarget(harness.managers) as unknown as FakeDomElement;
    assert.deepEqual(activeTarget.children.map((entry) => entry.className), [
      'runtime-sheet-print-playable-page',
      'runtime-sheet-print-feature-reference',
    ]);
    assert.match(activeTarget.textContent, /Shadow Wolf/);
    assert.equal(activeTarget.children[1]?.attributes.get('aria-label'), 'Feature reference');
    assert.match(activeTarget.children[1]?.textContent ?? '', /Class feature reference/);
    const primaryTarget = createCharacterSheetPrintTarget(harness.managers) as unknown as FakeDomElement;
    assert.equal(findRequired(activeTarget, entry => entry.tagName === 'img', 'form PDF portrait').getAttribute('src'), portrait.dataUrl);
    assert.equal(findRequired(primaryTarget, entry => entry.tagName === 'img', 'regular PDF portrait').getAttribute('src'), primaryPortrait.dataUrl);
    const activePlayablePage = activeTarget.children[0] as FakeDomElement;
    const primaryPlayablePage = primaryTarget.children[0] as FakeDomElement;
    assert.deepEqual(
      activePlayablePage.children.map((entry) => entry.className),
      primaryPlayablePage.children.map((entry) => entry.className),
    );
    assert.equal(findFakeElements(
      activePlayablePage,
      (entry) => hasClass(entry, 'runtime-alternate-form-print-title')
        || hasClass(entry, 'runtime-alternate-form-print-description'),
    ).length, 0);
    const activeTopPanel = findRequired(
      activePlayablePage,
      (entry) => hasClass(entry, 'runtime-sheet-top-panel'),
      'active PDF top panel',
    );
    const primaryTopPanel = findRequired(
      primaryPlayablePage,
      (entry) => hasClass(entry, 'runtime-sheet-top-panel'),
      'normal PDF top panel',
    );
    assert.deepEqual(
      normalizedPrintStructure(activeTopPanel),
      normalizedPrintStructure(primaryTopPanel),
    );
    assert.equal(findRequired(
      activeTarget,
      (entry) => entry.className.includes('runtime-sheet-field-label') && entry.textContent === 'Name',
      'active form PDF name label',
    ).parentElement?.textContent, 'NameShadow Wolf');
    assert.match(activeTarget.textContent, /Pack Hunter/);
    assert.doesNotMatch(activeTarget.textContent, /Cards|Character Info|Change|End/);
    assert.doesNotMatch(primaryTarget.textContent, /Shadow Wolf/);
    assert.equal(findRequired(
      primaryTarget,
      (entry) => entry.className.includes('runtime-sheet-field-label') && entry.textContent === 'Name',
      'normal PDF name label',
    ).parentElement?.textContent, 'NameVesper');
  } finally {
    restore();
  }
});

test('runtime Sheet renders effective scalars, breakdown-backed values, and rules text from owner read models', () => {
  const harness = createHarness();
  const { restore } = installFakeDocument();

  try {
    const unequipped = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    assert.equal(findFakeElements(
      unequipped,
      (entry) => hasClass(entry, 'runtime-sheet-damage-threshold-unavailable')
        && entry.textContent === 'Damage thresholds not available',
    ).length, 1);

    harness.model.equipment.activeArmor = {
      id: 'chainmail',
      title: 'Chainmail',
      kind: 'armor',
      source: 'pack',
      subtitle: '',
      summary: '',
      detailLines: [],
      featureLines: [],
      tableMeta: { thresholds: '8 / 16' },
    };
    harness.model.defenses.damageThresholdsAvailable = true;
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;

    assert.match(findRequired(root, (entry) => hasClass(entry, 'runtime-sheet-defense-row'), 'defenses').textContent, /Evasion13/);
    assert.match(findRequired(root, (entry) => hasClass(entry, 'runtime-sheet-trait-row'), 'traits').textContent, /Strength3/);
    const severityCategories = findFakeElements(
      root,
      (entry) => hasClass(entry, 'runtime-sheet-damage-severity'),
    );
    assert.deepEqual(severityCategories.map((entry) => entry.textContent), [
      'Minor DamageMark 1 HP',
      'Major DamageMark 2 HP',
      'Severe DamageMark 3 HP',
    ]);
    const thresholdBoundaries = findFakeElements(
      root,
      (entry) => hasClass(entry, 'runtime-sheet-damage-boundary'),
    );
    assert.deepEqual(thresholdBoundaries.map((entry) => entry.children[0]?.textContent), ['13', '24']);
    assert.deepEqual(
      thresholdBoundaries.map((entry) => entry.children[1]?.attributes.get('aria-label')),
      [
        'Show information about Major Threshold',
        'Show information about Severe Threshold',
      ],
    );
    assert.match(findRequired(
      root,
      (entry) => hasClass(entry, 'runtime-sheet-armor-row'),
      'active armor row',
    ).textContent, /13 \/ 24/);
    assert.equal(root.textContent.includes('8 / 16'), false);
    for (const label of [
      'Major Threshold',
      'Severe Threshold',
      'Max Hit Points',
      'Max Stress',
      'Max Hope Slots',
      'Max Armor Slots',
    ]) {
      findRequired(
        root,
        (entry) => entry.attributes.get('aria-label') === `Show information about ${label}`,
        `${label} breakdown control`,
      );
    }
    for (const label of ['Evasion', 'Armor Score', 'Strength', 'Proficiency']) {
      const control = findRequired(
        root,
        (entry) => entry.attributes.get('aria-label') === `Show information about ${label}`,
        `${label} top-panel breakdown control`,
      );
      const valueControl = control.parentElement;
      assert.notEqual(valueControl, null, `${label} value and breakdown control should share a container`);
      assert.equal(hasClass(valueControl as FakeDomElement, 'runtime-sheet-derived-value-control'), true);
      assert.equal(hasClass((valueControl as FakeDomElement).children[0], 'runtime-sheet-field-value'), true);
      assert.equal((valueControl as FakeDomElement).children[1], control);
    }
    assert.match(root.textContent, /Spend 3 Hope to temporarily Distract a target/);
    assert.match(root.textContent, /Relaxing Song: clear Stress/);
  } finally {
    restore();
  }
});

test('runtime feature action controls render only beside their matching owner-backed Class Feature', () => {
  const harness = createHarness();
  harness.setFeatureActions([
    featureAction(),
    featureAction({ actionId: 'unmatched', featureId: 'not-on-sheet', activationLabel: 'Hidden Action' }),
  ]);
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    const featureRow = findRequired(
      root,
      (entry) => entry.dataset.featureId === 'troubadour',
      'matching class feature row',
    );
    assert.equal(findFakeElements(
      featureRow,
      (entry) => entry.dataset.featureActionId === 'feature-action',
    ).length, 1);
    assert.doesNotMatch(root.textContent, /Hidden Action/);

    findTab(root, 'Cards').click();
    assert.equal(findFakeElements(root, (entry) => Boolean(entry.dataset.featureActionId)).length, 0);
    assert.doesNotMatch(root.textContent, /TroubadourChoose a song/);
  } finally {
    restore();
  }
});

test('generic feature action dialog uses owner options and eligible targets before delegating one exact command', () => {
  const harness = createHarness();
  harness.setFeatureActions([featureAction()]);
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    root.scrollTop = 46;
    findRequired(
      root,
      (entry) => entry.dataset.featureActionId === 'feature-action',
      'feature action trigger',
    ).click();

    const dialog = findRequired(
      root,
      (entry) => entry.attributes.get('role') === 'dialog'
        && entry.attributes.get('aria-label') === 'Invoke Feature',
      'generic feature action dialog',
    );
    assert.equal(dialog.attributes.get('aria-modal'), 'true');
    assert.match(dialog.textContent, /Choose exactly 2/);
    assert.match(dialog.textContent, /Increase Evasion/);
    assert.match(dialog.textContent, /Increase a character trait/);
    assert.match(dialog.textContent, /Until next rest/);
    assert.match(dialog.textContent, /Recharges on long rest/);

    const evasion = findRequired(
      dialog,
      (entry) => entry.dataset.featureActionOptionId === 'evasion',
      'Evasion option',
    );
    const trait = findRequired(
      dialog,
      (entry) => entry.dataset.featureActionOptionId === 'character-trait',
      'trait option',
    );
    const target = findRequired(
      dialog,
      (entry) => entry.dataset.featureActionTargetFor === 'character-trait',
      'owner target selector',
    );
    const apply = findRequired(
      dialog,
      (entry) => entry.dataset.action === 'apply-feature-action',
      'Apply action',
    );

    assert.equal(evasion.attributes.get('aria-label'), 'Increase Evasion.');
    assert.equal(trait.attributes.get('aria-label'), 'Increase a character trait.');
    assert.equal(target.attributes.get('aria-label'), 'Character trait');

    assert.deepEqual(target.children.map((entry) => ({ value: entry.value, label: entry.textContent })), [
      { value: '', label: 'Select Character trait' },
      { value: CharacterScalarDefinition.TRAIT_AGILITY.key, label: 'Agility' },
      { value: CharacterScalarDefinition.TRAIT_STRENGTH.key, label: 'Strength' },
    ]);
    assert.equal(target.disabled, true);
    assert.equal(apply.disabled, true);

    evasion.checked = true;
    evasion.dispatchEvent('change');
    trait.checked = true;
    trait.dispatchEvent('change');
    assert.equal(target.disabled, false);
    assert.equal(apply.disabled, true);

    target.value = CharacterScalarDefinition.TRAIT_STRENGTH.key;
    target.dispatchEvent('change');
    assert.equal(apply.disabled, false);
    apply.click();

    assert.deepEqual(harness.featureActionCalls, [{
      sourceKind: 'subclass',
      sourceId: 'troubadour',
      actionId: 'feature-action',
      profileId: 'primary',
      selections: [
        { optionId: 'evasion' },
        { optionId: 'character-trait', target: CharacterScalarDefinition.TRAIT_STRENGTH.key },
      ],
    }]);
    assert.equal(root.scrollTop, 46);
    assert.match(root.textContent, /Active/);
  } finally {
    restore();
  }
});

test('generic feature action dialog describes next-rest recharge without source-specific view logic', () => {
  const harness = createHarness();
  harness.setFeatureActions([featureAction({ recharge: 'next_rest' })]);
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    findRequired(
      root,
      (entry) => entry.dataset.featureActionId === 'feature-action',
      'feature action trigger',
    ).click();

    const dialog = findRequired(
      root,
      (entry) => entry.attributes.get('role') === 'dialog'
        && entry.attributes.get('aria-label') === 'Invoke Feature',
      'generic feature action dialog',
    );
    assert.match(dialog.textContent, /Recharges on next rest/);
  } finally {
    restore();
  }
});

test('generic feature action dialog describes the closed expiration lifecycle without feature dispatch', () => {
  const cases = [
    { expiration: 'manual' as const, label: /Until manually ended/ },
    { expiration: 'scene' as const, label: /Until scene ends/ },
    { expiration: 'next_rest' as const, label: /Until next rest/ },
    { expiration: 'next_long_rest' as const, label: /Until next long rest/ },
  ];
  const { restore } = installFakeDocument();

  try {
    for (const requirement of cases) {
      const harness = createHarness();
      harness.setFeatureActions([featureAction({ effectExpiration: requirement.expiration })]);
      const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
      findRequired(root, (entry) => entry.dataset.featureActionId === 'feature-action', 'feature action trigger').click();
      const dialog = findRequired(
        root,
        (entry) => entry.attributes.get('role') === 'dialog'
          && entry.attributes.get('aria-label') === 'Invoke Feature',
        'generic feature action dialog',
      );
      assert.match(dialog.textContent, requirement.label);
    }
  } finally {
    restore();
  }
});

test('generic feature action dialog labels each control once and renders one source clause per option', () => {
  const harness = createHarness();
  harness.setFeatureActions([featureAction({
    selectionCount: 1,
    options: [{
      id: 'fire',
      label: 'Fire',
      sourceText: 'Fire: When an adversary marks Hit Points, they must also mark a Stress.',
      enhancements: [],
      eligibleTargets: [],
    }, {
      id: 'earth',
      label: 'Earth: Allies gain Strength.',
      sourceText: 'Earth: Allies gain Strength.',
      enhancements: [],
      eligibleTargets: [],
    }],
  })]);
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    findRequired(root, (entry) => entry.dataset.featureActionId === 'feature-action', 'action trigger').click();
    const dialog = findRequired(
      root,
      (entry) => entry.attributes.get('role') === 'dialog',
      'generic feature action dialog',
    );
    const fire = findRequired(
      dialog,
      (entry) => entry.dataset.featureActionOptionId === 'fire',
      'Fire option',
    );
    const fireRow = fire.parentElement as FakeDomElement;
    assert.equal(fire.attributes.get('aria-label'), 'Fire');
    assert.equal(fireRow.textContent, 'Fire: When an adversary marks Hit Points, they must also mark a Stress.');
    assert.equal(findFakeElements(
      fireRow,
      (entry) => hasClass(entry, 'runtime-feature-action-option-source'),
    ).length, 1);
    assert.equal(findFakeElements(
      fireRow,
      (entry) => hasClass(entry, 'runtime-feature-action-option-label'),
    ).length, 0, 'the control label must not be repeated beside its source clause');
    const earthRow = (findRequired(
      dialog,
      (entry) => entry.dataset.featureActionOptionId === 'earth',
      'Earth option',
    ).parentElement) as FakeDomElement;
    assert.equal(earthRow.textContent, 'Earth: Allies gain Strength.');
    assert.equal(findFakeElements(
      earthRow,
      (entry) => hasClass(entry, 'runtime-feature-action-option-source'),
    ).length, 1, 'the source clause remains the single visible option copy');
    assert.equal(hasClass(dialog, 'app-info-panel'), true);
    assert.equal(findFakeElements(
      dialog,
      (entry) => hasClass(entry, 'runtime-feature-action-source-text')
        && hasClass(entry, 'app-info-panel-body'),
    ).length, 1);
  } finally {
    restore();
  }
});

test('runtime feature action rejection remains owner-authoritative and preserves the editable dialog', () => {
  const harness = createHarness();
  harness.setFeatureActions([featureAction({ selectionCount: 1, options: [featureAction().options[0]] })]);
  harness.rejectFeatureActions(true);
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    findRequired(root, (entry) => entry.dataset.featureActionId === 'feature-action', 'action trigger').click();
    const option = findRequired(
      root,
      (entry) => entry.dataset.featureActionOptionId === 'evasion',
      'action option',
    );
    option.checked = true;
    option.dispatchEvent('change');
    findRequired(root, (entry) => entry.dataset.action === 'apply-feature-action', 'Apply').click();

    assert.equal(harness.featureActionCalls.length, 1);
    assert.match(
      findRequired(root, (entry) => hasClass(entry, 'runtime-feature-action-error'), 'owner error').textContent,
      /rejected by owner/i,
    );
    assert.notEqual(findFakeElement(root, (entry) => entry.attributes.get('role') === 'dialog'), null);
  } finally {
    restore();
  }
});

test('runtime feature actions show owner-backed Active and Used states and delegate exact ending', () => {
  const harness = createHarness();
  harness.setFeatureActions([featureAction({
    spentUses: 1,
    remainingUses: 0,
    activeSelections: [{ optionId: 'evasion' }, {
      optionId: 'character-trait',
      target: CharacterScalarDefinition.TRAIT_STRENGTH.key,
    }],
  })]);
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    const row = findRequired(root, (entry) => entry.dataset.featureId === 'troubadour', 'feature row');
    assert.match(row.textContent, /Active/);
    assert.match(row.textContent, /Used 1 of 1/);
    findRequired(row, (entry) => entry.dataset.action === 'end-feature-action', 'End Effect').click();

    assert.deepEqual(harness.featureActionEndCalls, [{
      sourceKind: 'subclass',
      sourceId: 'troubadour',
      actionId: 'feature-action',
      profileId: 'primary',
    }]);
    const used = findRequired(root, (entry) => entry.dataset.featureActionId === 'feature-action', 'Used state');
    assert.equal(used.textContent, 'Used');
    assert.equal(used.disabled, true);
    assert.equal(findFakeElement(root, (entry) => entry.dataset.action === 'end-feature-action'), null);
  } finally {
    restore();
  }
});

test('active feature-action selections highlight only their exact structured source lines and never printable output', () => {
  const harness = createHarness();
  harness.setFeatureActions([featureAction({
    options: [{
      id: 'relaxing',
      label: 'Relaxing Song',
      sourceText: 'Relaxing Song: clear Stress',
      enhancements: [],
      eligibleTargets: [],
    }, {
      id: 'epic',
      label: 'Epic Song',
      sourceText: 'Epic Song: gain Hope',
      enhancements: [],
      eligibleTargets: [],
    }],
    activeSelections: [{ optionId: 'relaxing' }, { optionId: 'epic' }],
  })]);
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    const selectedLines = findFakeElements(
      root,
      (entry) => entry.dataset.featureActionOptionSelected === 'true',
    );
    assert.deepEqual(
      selectedLines.map((entry) => entry.textContent),
      ['Relaxing Song: clear Stress', 'Epic Song: gain Hope'],
    );
    assert.deepEqual(
      selectedLines.map((entry) => entry.dataset.featureActionOptionSelected),
      ['true', 'true'],
    );

    findRequired(root, (entry) => entry.dataset.action === 'end-feature-action', 'End Effect').click();
    assert.equal(findFakeElements(
      root,
      (entry) => entry.dataset.featureActionOptionSelected === 'true',
    ).length, 0);

    const print = createCharacterSheetPrintTarget(harness.managers) as unknown as FakeDomElement;
    assert.equal(findFakeElements(
      print,
      (entry) => entry.dataset.featureActionOptionSelected === 'true',
    ).length, 0);
  } finally {
    restore();
  }
});

test('printable feature references keep canonical text and omit runtime feature-action controls', () => {
  const harness = createHarness();
  harness.setFeatureActions([featureAction()]);
  const { restore } = installFakeDocument();

  try {
    const target = createCharacterSheetPrintTarget(harness.managers) as unknown as FakeDomElement;
    assert.match(target.textContent, /Troubadour/);
    assert.match(target.textContent, /Choose a song/);
    assert.equal(findFakeElements(target, (entry) => Boolean(entry.dataset.featureActionId)).length, 0);
    assert.doesNotMatch(target.textContent, /Invoke Feature|Activate|End Effect/);
  } finally {
    restore();
  }
});

test('runtime Cards and Character Info render owner-backed reference content without editable state', () => {
  const harness = createHarness();
  harness.setRuntimeCards([
    {
      id: 'rallying-anthem',
      title: 'Rallying Anthem',
      domainName: 'Grace',
      level: 2,
      cardKind: 'spell',
      text: 'Lift your allies with a powerful refrain.',
      isOwned: true,
      location: 'loadout',
      canAcquire: false,
    },
    {
      id: 'book-of-ava',
      title: 'Book of Ava',
      domainName: 'Codex',
      level: 1,
      cardKind: 'grimoire',
      text: 'Record spells and arcane knowledge.',
      isOwned: true,
      location: 'loadout',
      canAcquire: false,
    },
  ]);
  const { restore } = installFakeDocument();

  try {
    const cards = createCharacterSheetMessage(
      RUNTIME_VIEW,
      harness.managers,
      { selectedLowerTab: 'cards' },
    ) as unknown as FakeDomElement;
    const cardSurfaces = findFakeElements(cards, (entry) => hasClass(entry, 'runtime-card-detail'));
    assert.deepEqual(cardSurfaces.map((entry) => entry.textContent.includes('Rallying Anthem')), [true, false]);
    assert.match(cards.textContent, /Lift your allies with a powerful refrain/);
    assert.match(cards.textContent, /Record spells and arcane knowledge/);

    const characterInfo = createCharacterSheetMessage(
      RUNTIME_VIEW,
      harness.managers,
      { selectedLowerTab: 'character-info' },
    ) as unknown as FakeDomElement;
    assert.deepEqual(
      findFakeElements(characterInfo, (entry) => hasClass(entry, 'runtime-character-info-section-title'))
        .map((entry) => entry.textContent),
      ['Character', 'Description', 'Heritage', 'Class / Subclass'],
    );
    assert.match(characterInfo.textContent, /Vesper/);
    assert.match(characterInfo.textContent, /No portrait added/);
    assert.equal(
      findFakeElements(characterInfo, (entry) => entry.tagName === 'input' || entry.tagName === 'textarea').length,
      0,
    );
  } finally {
    restore();
  }
});

test('printable sheet renders owner-backed effective values and source-correct references in page order', () => {
  const harness = createHarness();
  harness.setRuntimeCards([
    {
      id: 'rallying-anthem',
      title: 'Rallying Anthem',
      domainName: 'Grace',
      level: 2,
      cardKind: 'spell',
      text: 'Lift your allies with a powerful refrain.',
      isOwned: true,
      location: 'loadout',
      canAcquire: false,
    },
    {
      id: 'book-of-ava',
      title: 'Book of Ava',
      domainName: 'Codex',
      level: 1,
      cardKind: 'grimoire',
      text: 'Record spells and arcane knowledge.',
      isOwned: true,
      location: 'loadout',
      canAcquire: false,
    },
  ]);
  const { restore } = installFakeDocument();

  try {
    const target = createCharacterSheetPrintTarget(harness.managers) as unknown as FakeDomElement;
    assert.deepEqual(target.children.map((entry) => entry.className), [
      'runtime-sheet-print-playable-page',
      'runtime-sheet-print-feature-reference',
      'runtime-cards-print-reference',
      'runtime-character-info-print-reference',
    ]);
    assert.match(target.children[0]?.textContent ?? '', /Evasion13/);
    assert.match(target.children[0]?.textContent ?? '', /Strength3/);
    assert.match(target.children[1]?.textContent ?? '', /Troubadour/);
    assert.deepEqual(
      findFakeElements(target.children[2] as FakeDomElement, (entry) => hasClass(entry, 'domain-cards-detail-title'))
        .map((entry) => entry.textContent),
      ['Rallying Anthem', 'Book of Ava'],
    );
    assert.match(target.children[3]?.textContent ?? '', /Vesper/);
    assert.doesNotMatch(target.textContent, /Quick Actions|Summary \/ Sheet/);
  } finally {
    restore();
  }
});

test('printable sheet omits empty Cards and interactive Character Info reminders', () => {
  const harness = createHarness();
  const { restore } = installFakeDocument();

  try {
    const target = createCharacterSheetPrintTarget(harness.managers) as unknown as FakeDomElement;
    assert.deepEqual(target.children.map((entry) => entry.className), [
      'runtime-sheet-print-playable-page',
      'runtime-sheet-print-feature-reference',
      'runtime-character-info-print-reference',
    ]);
    const characterInfo = target.children[2] as FakeDomElement;
    assert.doesNotMatch(
      characterInfo.textContent,
      /No portrait added|No description added|not selected/,
    );
    assert.equal(
      findFakeElements(characterInfo, (entry) => (
        entry.tagName === 'button'
        || entry.tagName === 'input'
        || entry.tagName === 'select'
      )).length,
      0,
    );
  } finally {
    restore();
  }
});

test('runtime resource controls route profile counters and Armor Slots through their existing owners', () => {
  const harness = createHarness();
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Increase HP', 'HP increase').click();
    findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Increase Armor Slots', 'Armor increase').click();
    findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Decrease Armor Slots', 'Armor decrease').click();

    assert.deepEqual(harness.counterCalls, [{ counter: 'markedHitPoints', value: 3 }]);
    assert.deepEqual(harness.armorCalls, ['mark', 'unmark']);
  } finally {
    restore();
  }
});

test('Armor Slot controls omit a zero-capacity owner model and print the effective number of boxes', () => {
  const harness = createHarness();
  const { restore } = installFakeDocument();

  try {
    harness.model.resources.armorSlots.maximum = 0;
    let root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    let printable = createCharacterSheetPrintTarget(harness.managers) as unknown as FakeDomElement;
    assert.equal(findFakeElements(root, (entry) => hasClass(entry, 'runtime-sheet-armor-slots-track')).length, 0);
    assert.equal(findFakeElements(printable, (entry) => hasClass(entry, 'runtime-sheet-armor-slots-track')).length, 0);

    harness.model.resources.armorSlots.marked = 4;
    harness.model.resources.armorSlots.maximum = 2;
    root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    printable = createCharacterSheetPrintTarget(harness.managers) as unknown as FakeDomElement;
    const screenTrack = findRequired(root, (entry) => hasClass(entry, 'runtime-sheet-armor-slots-track'), 'screen Armor Slot track');
    const printTrack = findRequired(printable, (entry) => hasClass(entry, 'runtime-sheet-armor-slots-track'), 'print Armor Slot track');
    assert.equal(findFakeElements(screenTrack, (entry) => hasClass(entry, 'runtime-sheet-mark')).length, 2);
    assert.equal(findFakeElements(printTrack, (entry) => hasClass(entry, 'runtime-sheet-mark')).length, 2);
    assert.equal(findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Increase Armor Slots', 'Armor Slot increase').disabled, true);
  } finally {
    restore();
  }
});

test('Hope controls render and enforce the owner-provided effective maximum', () => {
  const harness = createHarness();
  harness.model.resources.hope = {
    ...harness.model.resources.hope,
    current: 3,
    maximum: 3,
  };
  const { restore } = installFakeDocument();

  try {
    const capped = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    const cappedTrack = findRequired(
      capped,
      (entry) => entry.attributes.get('aria-label') === 'Hope track',
      'Hope track',
    );
    assert.equal(cappedTrack.children.length, 3);
    assert.equal(findRequired(
      capped,
      (entry) => entry.attributes.get('aria-label') === 'Increase Hope',
      'Hope increase',
    ).disabled, true);

    harness.model.resources.hope.maximum = 5;
    const expanded = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    const increase = findRequired(
      expanded,
      (entry) => entry.attributes.get('aria-label') === 'Increase Hope',
      'expanded Hope increase',
    );
    assert.equal(increase.disabled, false);
    increase.click();
    assert.deepEqual(harness.counterCalls, [{ counter: 'hope', value: 4 }]);
  } finally {
    restore();
  }
});

test('runtime Gold preserves immediate owner adjustments and explicit draft save behavior', () => {
  const harness = createHarness();
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Increase Handful', 'increase gold').click();

    const handful = findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Handful', 'handful input');
    handful.value = '5';
    handful.dispatchEvent('input');
    const draftButtons = findFakeElements(root, (entry) => hasClass(entry, 'runtime-sheet-gold-draft-button'));
    assert.deepEqual(draftButtons.map((entry) => entry.textContent), ['Save', 'Revert']);
    draftButtons[0]?.click();

    assert.deepEqual(harness.goldCalls, [
      { method: 'adjust', value: 1 },
      { method: 'set', value: 125 },
    ]);
  } finally {
    restore();
  }
});

test('runtime Effects uses generated target metadata, owner capabilities, and owner commands', () => {
  const harness = createHarness();
  harness.setAvailableEffects([
    {
      id: 'manual:proficiency',
      activeId: 'manual:proficiency',
      active: false,
      name: 'Proficiency',
      type: 'manual_modifier',
      target: CharacterScalarDefinition.COMBAT_PROFICIENCY.key,
      targetLabel: 'Proficiency',
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
      duration: 'until_long_rest',
      source: 'Manual',
    },
    {
      id: 'custom:lookup',
      activeId: 'custom:lookup',
      active: false,
      name: 'Echo',
      type: 'custom_effect',
      target: CharacterScalarDefinition.COMBAT_DAMAGE.key,
      targetLabel: 'Damage',
      operation: 'add',
      amount: { kind: 'scalar_lookup', target: CharacterScalarDefinition.COMBAT_PROFICIENCY.key },
      duration: 'until_long_rest',
      source: 'Custom',
    },
  ]);
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    findTab(root, 'Effects').click();

    const manualRow = findRequired(root, (entry) => entry.dataset.effectRowId === 'manual:proficiency', 'manual row');
    const duration = findRequired(manualRow, (entry) => entry.dataset.field === 'effect:manual:proficiency:duration', 'duration');
    const active = findRequired(manualRow, (entry) => entry.dataset.field === 'effect:manual:proficiency:active', 'active');
    const lookupRow = findRequired(root, (entry) => entry.dataset.effectRowId === 'custom:lookup', 'lookup row');

    assert.match(manualRow.textContent, /Combat/);
    assert.deepEqual(duration.children.map((entry) => entry.value), ['until_long_rest']);
    assert.match(lookupRow.textContent, /\+\{Proficiency\}/);

    active.checked = true;
    active.dispatchEvent('change');
    assert.deepEqual(harness.manualEffectCalls, [{
      target: CharacterScalarDefinition.COMBAT_PROFICIENCY.key,
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
      duration: 'until_long_rest',
    }]);
  } finally {
    restore();
  }
});

test('runtime Effects preserves owner rejection, active summaries, filters, and table scroll state', () => {
  const harness = createHarness();
  harness.setAvailableEffects([
    {
      id: 'manual:evasion',
      activeId: 'manual:evasion',
      active: false,
      name: 'Evasion',
      type: 'manual_modifier',
      target: CharacterScalarDefinition.COMBAT_EVASION.key,
      targetLabel: 'Evasion',
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
      duration: 'until_long_rest',
      source: 'Manual',
    },
    {
      id: 'condition:hidden',
      activeId: 'condition:hidden',
      active: true,
      name: 'Hidden',
      type: 'condition',
      target: CharacterScalarDefinition.COMBAT_EVASION.key,
      targetLabel: 'Evasion',
      operation: 'add',
      amount: { kind: 'fixed', value: 2 },
      duration: 'until_long_rest',
      source: 'Condition',
    },
  ]);
  harness.setActiveEffects([{
    id: 'active:set-evasion',
    activeId: 'active:set-evasion',
    name: 'Transformed Evasion',
    type: 'source_owned',
    target: CharacterScalarDefinition.COMBAT_EVASION.key,
    targetLabel: 'Evasion',
    targetProfileId: 'companion',
    targetProfileLabel: 'Ash',
    operation: 'set',
    amount: { kind: 'fixed', value: 15 },
    duration: 'until_long_rest',
    source: 'Class',
    canRemove: false,
    clearingBehavior: 'Clear through Class',
  }]);
  harness.rejectManualEffects(true);
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(
      RUNTIME_VIEW,
      harness.managers,
      { selectedLowerTab: 'effects' },
    ) as unknown as FakeDomElement;
    const availableWrap = findRequired(
      root,
      (entry) => entry.dataset.runtimeScrollKey === 'runtime-effects:available',
      'available effects scroll area',
    );
    availableWrap.scrollTop = 71;
    availableWrap.scrollLeft = 9;
    const filter = findRequired(root, (entry) => entry.dataset.field === 'effects-active-filter', 'effect filter');
    filter.value = 'active';
    filter.dispatchEvent('change');

    const restoredWrap = findRequired(
      root,
      (entry) => entry.dataset.runtimeScrollKey === 'runtime-effects:available',
      'restored effects scroll area',
    );
    assert.equal(restoredWrap.scrollTop, 71);
    assert.equal(restoredWrap.scrollLeft, 9);
    assert.equal(findFakeElement(root, (entry) => entry.dataset.effectRowId === 'manual:evasion'), null);
    assert.notEqual(findFakeElement(root, (entry) => entry.dataset.effectRowId === 'condition:hidden'), null);
    assert.match(
      findRequired(root, (entry) => entry.dataset.activeEffectRowId === 'active:set-evasion', 'active summary').textContent,
      /SetSet 15/,
    );

    filter.value = 'all';
    filter.dispatchEvent('change');
    const manual = findRequired(root, (entry) => entry.dataset.effectRowId === 'manual:evasion', 'manual effect');
    const active = findRequired(manual, (entry) => entry.dataset.field === 'effect:manual:evasion:active', 'manual active');
    active.checked = true;
    active.dispatchEvent('change');

    assert.match(
      findRequired(root, (entry) => hasClass(entry, 'runtime-effects-error'), 'effect rejection').textContent,
      /rejected by owner/i,
    );
    assert.equal(
      findRequired(root, (entry) => entry.dataset.field === 'effect:manual:evasion:active', 'rerendered manual active').checked,
      false,
    );
  } finally {
    restore();
  }
});

test('runtime controls preserve owner-provided disabled no-op states', () => {
  const harness = createHarness();
  harness.model.resources.hitPoints.marked = harness.model.resources.hitPoints.maximum;
  harness.setCharacterSheetEquipment({
    weapons: [{
      weaponId: 'greatsword',
      active: false,
      activationDisabled: true,
      activationDisabledReason: 'Primary slot is locked.',
      name: 'Greatsword',
      slot: 'Primary',
      tier: '1',
      burden: 'Two-Handed',
      damageAmount: 'd10',
      damageType: 'Physical',
      range: 'Melee',
      hands: 'Two-Handed',
      trait: 'Strength',
      traitRange: 'Strength · Melee',
      damage: 'd10 Physical',
      canRemove: true,
      subtitle: '',
      summary: '',
      featureSummary: '',
      detailLines: [],
      featureLines: [],
      enhancementLines: [],
      enhancementDetailLines: [],
    }],
    armors: [],
    items: [],
  });
  const { restore } = installFakeDocument();

  try {
    const sheet = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    const hpIncrease = findRequired(sheet, (entry) => entry.attributes.get('aria-label') === 'Increase HP', 'HP bound');
    assert.equal(hpIncrease.disabled, true);
    assert.deepEqual(harness.counterCalls, []);

    findTab(sheet, 'Equipment').click();
    const weapon = findRequired(sheet, (entry) => entry.dataset.action === 'activate-weapon:greatsword', 'disabled weapon');
    assert.equal(weapon.disabled, true);
    weapon.checked = true;
    weapon.dispatchEvent('change');
    assert.deepEqual(harness.equipmentCalls, []);
  } finally {
    restore();
  }
});

test('runtime lower-tab selection and Cards scrolling remain session-only state', () => {
  const harness = createHarness();
  const sessionState: AppSessionUiState['characterSheet'] = {
    selectedLowerTab: 'cards',
    cardsScrollTop: 37,
  };
  const selected: string[] = [];
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(
      RUNTIME_VIEW,
      harness.managers,
      sessionState,
      (tab) => selected.push(tab),
    ) as unknown as FakeDomElement;
    const cardsPanel = findRequired(root, (entry) => hasClass(entry, 'runtime-cards-panel'), 'cards panel');

    assert.equal(cardsPanel.scrollTop, 37);
    cardsPanel.scrollTop = 82;
    cardsPanel.dispatchEvent('scroll');
    findTab(root, 'Sheet').click();

    assert.equal(sessionState.cardsScrollTop, 82);
    assert.deepEqual(selected, ['sheet']);
  } finally {
    restore();
  }
});

test('runtime Equipment preserves owner-backed activation commands and local rerender intent', () => {
  const harness = createHarness();
  harness.setCharacterSheetEquipment({
    weapons: [{
      weaponId: 'rapier',
      active: true,
      activationDisabled: false,
      name: 'Rapier',
      slot: 'Primary',
      tier: '1',
      burden: 'One-Handed',
      damageAmount: 'd8',
      damageType: 'Physical',
      range: 'Melee',
      hands: 'One-Handed',
      trait: 'Finesse',
      traitRange: 'Finesse · Melee',
      damage: 'd8 Physical',
      canRemove: true,
      subtitle: '',
      summary: '',
      featureSummary: '',
      detailLines: [],
      featureLines: [],
      enhancementLines: [],
      enhancementDetailLines: [],
    }],
    armors: [],
    items: [],
  });
  const syncCalls: number[] = [];
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(
      RUNTIME_VIEW,
      harness.managers,
      { selectedLowerTab: 'equipment' },
      undefined,
      () => syncCalls.push(1),
    ) as unknown as FakeDomElement;
    const tableWrap = findRequired(
      root,
      (entry) => entry.dataset.runtimeScrollKey === 'runtime-equipment:weapons',
      'weapon scroll area',
    );
    tableWrap.scrollTop = 44;
    tableWrap.scrollLeft = 6;
    const active = findRequired(root, (entry) => entry.dataset.action === 'activate-weapon:rapier', 'weapon active');

    active.checked = false;
    active.dispatchEvent('change');

    assert.deepEqual(harness.equipmentCalls, ['unequip:rapier']);
    assert.deepEqual(syncCalls, [1]);
    const restoredWrap = findRequired(
      root,
      (entry) => entry.dataset.runtimeScrollKey === 'runtime-equipment:weapons',
      'restored weapon scroll area',
    );
    assert.equal(restoredWrap.scrollTop, 44);
    assert.equal(restoredWrap.scrollLeft, 6);
  } finally {
    restore();
  }
});

test('runtime Rest preserves validation, confirmation, owner commands, and visible reminders', () => {
  const harness = createHarness();
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(
      RUNTIME_VIEW,
      harness.managers,
      { selectedLowerTab: 'rest' },
    ) as unknown as FakeDomElement;
    const apply = findRequired(root, (entry) => entry.dataset.action === 'rest-apply', 'rest apply');
    assert.equal(apply.disabled, true);
    assert.match(root.textContent, /Refresh class features as the rules direct/);

    const move = findRequired(root, (entry) => entry.dataset.field === 'rest-move:move-1', 'rest move');
    move.value = 'work-on-a-project';
    move.dispatchEvent('change');
    const enabledApply = findRequired(root, (entry) => entry.dataset.action === 'rest-apply', 'enabled rest apply');
    assert.equal(enabledApply.disabled, false);
    enabledApply.click();
    assert.deepEqual(harness.restCalls, []);
    findRequired(root, (entry) => entry.dataset.action === 'rest-confirm', 'rest confirm').click();
    assert.deepEqual(harness.restCalls, ['move', 'complete']);
  } finally {
    restore();
  }
});

test('runtime Sheet and printable reference cover populated equipment, experiences, and feature variants', () => {
  const harness = createHarness();
  const weaponEntry = {
    id: 'sword',
    title: 'Sword',
    kind: 'weapon',
    source: 'pack',
    subtitle: 'A balanced blade',
    summary: 'Reliable steel',
    detailLines: ['Tier 1'],
    featureLines: ['Parry'],
    enhancementLines: ['Evasion +1'],
    enhancementDetailLines: ['While active'],
    tableMeta: { trait: 'Strength', range: 'Melee' },
  } as const;
  const armorEntry = {
    id: 'mail',
    title: 'Mail',
    kind: 'armor',
    source: 'pack',
    subtitle: '',
    summary: '',
    detailLines: [],
    featureLines: [],
    tableMeta: { thresholds: '8 / 16', armorScore: '3' },
  } as const;
  const itemEntry = {
    id: 'rope',
    title: 'Rope',
    kind: 'item',
    source: 'pack',
    subtitle: '',
    summary: 'Useful rope',
    detailLines: [],
    featureLines: [],
    tableMeta: { type: 'Utility' },
  } as const;
  harness.model.experiences = [{
    id: 'experience:1',
    entry: { id: 'experience:1', name: 'Court Musician', description: 'Known in noble circles' },
    modifier: { base: 2, levelBonus: 1, external: 0, total: 3, contributions: [] },
  }];
  harness.model.equipment = {
    activeWeapons: [
      {
        slot: 'primary', id: weaponEntry.id, name: weaponEntry.title, trait: 'Strength', range: 'Melee',
        equipmentDetail: weaponEntry, damageDisplay: 'd8 Physical',
      },
      {
        slot: 'secondary', id: 'dagger', name: 'Dagger', equipmentDetail: {
          ...weaponEntry, id: 'dagger', title: 'Dagger', tableMeta: {},
        }, damageDisplay: 'd6 Physical',
      },
      {
        slot: 'non-slot', id: 'wheelchair', name: 'Wheelchair', equipmentDetail: {
          ...weaponEntry, id: 'wheelchair', title: 'Wheelchair',
        }, damageDisplay: 'Special',
      },
    ],
    activeArmor: armorEntry,
    inventory: [
      { itemId: 'rope', quantity: 2, entry: itemEntry },
      { itemId: 'mystery-token', quantity: 1, entry: null },
    ],
  };
  harness.model.features.hopeFeature = null;
  harness.model.features.classFeatures = [];
  harness.model.features.subclassFeatures = [{
    id: 'subclass-feature',
    name: 'Refrain',
    text: '',
    sourceKind: 'subclass',
    sourceLabel: 'Troubadour',
  }];
  harness.model.features.heritageFeatures = [{
    id: 'heritage-feature',
    name: 'Quick Reactions',
    text: 'Move swiftly.',
    sourceKind: 'heritage',
    sourceLabel: 'Elf',
  }];
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    assert.match(root.textContent, /Court Musician\+3/);
    assert.match(root.textContent, /PrimarySwordStrength \/ Meleed8 Physical/);
    assert.match(root.textContent, /SecondaryDaggerNot listedd6 Physical/);
    assert.match(root.textContent, /No slotWheelchair/);
    assert.match(root.textContent, /ArmorMail13 \/ 24Armor Score 3/);
    assert.match(root.textContent, /x2RopeUtility/);
    assert.match(root.textContent, /x1mystery-tokenItem/);
    assert.match(root.textContent, /Hope feature unavailable/);
    assert.match(root.textContent, /RefrainTroubadour/);
    assert.match(root.textContent, /Troubadour/);

    const print = createCharacterSheetPrintTarget(harness.managers) as unknown as FakeDomElement;
    assert.match(print.textContent, /Quick ReactionsElfMove swiftly/);
  } finally {
    restore();
  }
});

test('runtime Equipment routes every row command through the Equipment owner', () => {
  const harness = createHarness();
  const details = {
    subtitle: 'Catalog subtitle',
    summary: 'Catalog summary',
    featureSummary: 'Catalog feature',
    detailLines: ['Detail'],
    featureLines: ['Feature'],
    enhancementLines: ['Bonus'],
    enhancementDetailLines: ['Bonus detail'],
  };
  harness.setCharacterSheetEquipment({
    weapons: [{
      weaponId: 'sword', active: false, activationDisabled: false, name: 'Sword', slot: 'Primary', tier: '1',
      burden: 'One-Handed', damageAmount: 'd8', damageType: 'Physical', range: 'Melee', hands: 'One-Handed',
      trait: 'Strength', traitRange: 'Strength · Melee', damage: 'd8 Physical', canRemove: true, ...details,
    }],
    armors: [{
      armorId: 'mail', active: true, name: 'Mail', tier: '1', armorScore: '3', armorSlots: '3',
      baseThresholds: '8 / 16', thresholds: '8 / 16', score: '3', canRemove: true, ...details,
    }],
    items: [{
      itemId: 'potion', name: 'Potion', type: 'Consumable', quantity: 2, supportsUse: true, canUse: true,
      canRemove: true, canIncrementQuantity: true, canDecrementQuantity: true, description: 'Restore health', ...details,
    }],
  });
  const syncCalls: number[] = [];
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(
      RUNTIME_VIEW,
      harness.managers,
      { selectedLowerTab: 'equipment' },
      undefined,
      () => syncCalls.push(1),
    ) as unknown as FakeDomElement;
    const weaponToggle = findRequired(root, (entry) => entry.dataset.action === 'activate-weapon:sword', 'weapon toggle');
    weaponToggle.checked = true;
    weaponToggle.dispatchEvent('change');
    const armorToggle = findRequired(root, (entry) => entry.dataset.action === 'activate-armor:mail', 'armor toggle');
    armorToggle.checked = false;
    armorToggle.dispatchEvent('change');
    findRequired(root, (entry) => entry.dataset.action === 'remove-weapon:sword', 'weapon remove').click();
    findRequired(root, (entry) => entry.dataset.action === 'remove-armor:mail', 'armor remove').click();
    findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Increase Potion quantity', 'item increase').click();
    findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Decrease Potion quantity', 'item decrease').click();
    findRequired(root, (entry) => entry.dataset.action === 'use-item:potion', 'item use').click();
    findRequired(root, (entry) => entry.dataset.action === 'remove-item:potion', 'item remove').click();

    assert.deepEqual(harness.equipmentCalls, [
      'equip:sword', 'unequip-armor', 'remove:sword', 'remove-armor:mail',
      'increment:potion', 'decrement:potion', 'use:potion', 'remove-item:potion',
    ]);
    assert.equal(syncCalls.length, 8);
  } finally {
    restore();
  }
});

test('runtime Effects supports editable drafts, sorting, and all owner activation routes', () => {
  const harness = createHarness();
  const target = CharacterScalarDefinition.COMBAT_EVASION.key;
  harness.capabilities.contributionDurations = ['until_short_rest', 'until_long_rest'];
  harness.setAvailableEffects([
    {
      id: 'manual:evasion', activeId: 'manual:evasion', active: true, name: 'Evasion', type: 'manual_modifier',
      target, targetLabel: 'Evasion', operation: 'add', amount: { kind: 'fixed', value: 1 },
      duration: 'until_long_rest', source: 'Manual', detailsText: 'A manually entered modifier.',
    },
    {
      id: 'condition:hidden', activeId: 'condition:hidden', active: false, name: 'Hidden', type: 'condition',
      target, targetLabel: 'Evasion', operation: 'add', amount: { kind: 'dice', count: 1, dieSize: 6 },
      duration: 'until_short_rest', source: 'Condition',
    },
    {
      id: 'custom-effect:echo', activeId: 'custom-effect:echo', active: false, name: 'Echo', type: 'custom_effect',
      target: null, targetLabel: '', operation: null, amount: null, duration: null, source: 'Custom',
    },
  ]);
  harness.setActiveEffects([
    {
      id: 'active:subtract', activeId: 'active:subtract', name: 'Penalty', type: 'source_owned', target,
      targetLabel: 'Scout', targetProfileId: 'companion', targetProfileLabel: 'Ash', operation: 'subtract', amount: { kind: 'fixed', value: 2 },
      duration: 'until_short_rest', source: 'Rule', canRemove: false, clearingBehavior: 'Owner clears',
    },
    {
      id: 'active:dice', activeId: 'active:dice', name: 'Rolled', type: 'source_owned', target,
      targetLabel: 'Evasion', targetProfileId: 'primary', targetProfileLabel: 'Arden', operation: 'add', amount: { kind: 'dice', count: 2, dieSize: 4, resolvedValue: 5 },
      duration: 'until_long_rest', source: 'Rule', canRemove: false, clearingBehavior: 'Owner clears',
    },
  ]);
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(
      RUNTIME_VIEW,
      harness.managers,
      { selectedLowerTab: 'effects' },
    ) as unknown as FakeDomElement;
    const activePenalty = findRequired(root, (entry) => entry.dataset.activeEffectRowId === 'active:subtract', 'active penalty');
    assert.match(activePenalty.textContent, /Ash.*Scout/u);
    const activeRowOrder = () => findFakeElements(root, (entry) => Boolean(entry.dataset.activeEffectRowId))
      .map((entry) => entry.dataset.activeEffectRowId);
    findRequired(root, (entry) => entry.tagName === 'button' && entry.textContent.includes('Profile'), 'Profile sort').click();
    assert.deepEqual(activeRowOrder(), ['active:dice', 'active:subtract']);
    findRequired(root, (entry) => entry.tagName === 'button' && entry.textContent.includes('Profile'), 'Profile sort').click();
    assert.deepEqual(activeRowOrder(), ['active:subtract', 'active:dice']);
    const operation = findRequired(root, (entry) => entry.dataset.field === 'effect:manual:evasion:operation', 'operation');
    operation.value = 'subtract';
    operation.dispatchEvent('change');
    findRequired(root, (entry) => entry.attributes.get('aria-label') === 'Increase Evasion amount', 'amount').click();
    const duration = findRequired(root, (entry) => entry.dataset.field === 'effect:manual:evasion:duration', 'duration');
    duration.value = 'until_short_rest';
    duration.dispatchEvent('change');

    for (const label of ['Name', 'Type', 'Operation', 'Amount', 'Duration', 'Source', 'Target']) {
      const button = findFakeElement(root, (entry) => entry.tagName === 'button' && entry.textContent.includes(label));
      button?.click();
    }

    const manual = findRequired(root, (entry) => entry.dataset.field === 'effect:manual:evasion:active', 'manual active');
    manual.checked = false;
    manual.dispatchEvent('change');
    const condition = findRequired(root, (entry) => entry.dataset.field === 'effect:condition:hidden:active', 'condition active');
    condition.checked = true;
    condition.dispatchEvent('change');
    const custom = findRequired(root, (entry) => entry.dataset.field === 'effect:custom-effect:echo:active', 'custom active');
    custom.checked = true;
    custom.dispatchEvent('change');

    assert.ok(harness.manualEffectCalls.some((entry) => entry.operation === 'subtract'));
    assert.deepEqual(harness.effectCalls, [
      `remove-manual:${target}`,
      'apply-condition:hidden',
      'apply-custom:echo',
    ]);
    assert.match(root.textContent, /-2|\-2/);
    assert.match(root.textContent, /\+2d4/);
  } finally {
    restore();
  }
});

test('runtime Rest handles prepare choices, cancellation, and rest dice-result completion', () => {
  const harness = createHarness();
  harness.setRestModel({
    restOptions: [{ id: 'short', label: 'Short Rest' }, { id: 'long', label: 'Long Rest' }],
    downtimeMoveSlots: [{ id: 'move-1', label: 'Move 1', allowDuplicateMoves: true }],
    moves: {
      short: [{
        id: 'prepare', label: 'Prepare', description: 'Prepare for what comes next.', restKind: 'short',
        prepareOptions: [
          { id: 'solo', label: 'Solo', hopeGain: 1 },
          { id: 'party', label: 'Party', hopeGain: 2 },
        ],
      }],
      long: [{ id: 'work-on-a-project', label: 'Project', description: 'Advance it.', restKind: 'long', reminderOnly: true }],
    },
    reminders: [],
    characterTier: 2,
  });
  const request: DiceResultReadModel = {
    id: 'dice:rest', sourceKind: 'rest', sourceId: 'prepare', actionLabel: 'Recover HP',
    target: 'resource.hit_points', operation: 'subtract', diceAmount: { kind: 'dice', count: 1, dieSize: 4 },
    fixedModifier: -2, status: 'pending', displayText: 'Roll recovery.',
  };
  harness.setPendingDiceResult(request);
  const { restore } = installFakeDocument();

  try {
    const root = createCharacterSheetMessage(
      RUNTIME_VIEW,
      harness.managers,
      { selectedLowerTab: 'rest' },
    ) as unknown as FakeDomElement;
    assert.match(root.textContent, /1d4 - 2/);
    findRequired(root, (entry) => entry.className.includes('app-info-panel-backdrop'), 'dice backdrop').click();
    assert.deepEqual(harness.diceCalls, ['cancel:dice:rest']);

    harness.setPendingDiceResult(request);
    const rerendered = createCharacterSheetMessage(
      RUNTIME_VIEW,
      harness.managers,
      { selectedLowerTab: 'rest' },
    ) as unknown as FakeDomElement;
    const diceInput = findRequired(rerendered, (entry) => entry.dataset.field === 'runtime-dice-result', 'dice input');
    diceInput.value = '3';
    diceInput.dispatchEvent('input');
    findRequired(rerendered, (entry) => entry.dataset.action === 'dice-result-apply', 'apply dice').click();
    assert.deepEqual(harness.diceCalls, ['cancel:dice:rest', 'rest:dice:rest:3']);

    const rest = createCharacterSheetMessage(
      RUNTIME_VIEW,
      harness.managers,
      { selectedLowerTab: 'rest' },
    ) as unknown as FakeDomElement;
    const move = findRequired(rest, (entry) => entry.dataset.field === 'rest-move:move-1', 'prepare move');
    move.value = 'prepare';
    move.dispatchEvent('change');
    const party = findRequired(rest, (entry) => entry.dataset.field === 'rest-prepare:move-1:party', 'party prepare');
    party.checked = true;
    party.dispatchEvent('change');
    findRequired(rest, (entry) => entry.dataset.action === 'rest-apply', 'apply rest').click();
    findRequired(rest, (entry) => entry.dataset.action === 'rest-cancel-confirmation', 'cancel rest').click();
    const longRest = findRequired(rest, (entry) => entry.dataset.field === 'rest-kind:long', 'long rest');
    longRest.checked = true;
    longRest.dispatchEvent('change');
    assert.match(rest.textContent, /Advance it/);
  } finally {
    restore();
  }
});


test('class scalar catalog labels reach Sheet and print while projected weapons expose no mutation commands', () => {
  const harness = createHarness();
  harness.model.features.classScalarValues = [{ classId: 'generic', target: CharacterScalarDefinition.CLASS_COMBO_DIE_SIZE.key, catalogId: 'sizes', label: 'Current die', valueLabel: 'six-sided' }];
  harness.setCharacterSheetEquipment({ weapons: [{ weaponId: 'projected', sourceGranted: true, active: true, activationDisabled: true, name: 'Projected', slot: 'Primary', tier: '-', burden: '-', damageAmount: 'd8+d6', damageType: 'Physical', range: 'Melee', hands: '-', trait: 'Any', traitRange: 'Any · Melee', damage: 'd8+d6 Physical', canRemove: false, subtitle: '', summary: '', featureSummary: '', detailLines: [], featureLines: [], enhancementLines: [], enhancementDetailLines: [] }], armors: [], items: [] });
  const { restore } = installFakeDocument();
  try {
    const sheet = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    assert.match(sheet.textContent, /Current die: six-sided/);
    const print = createCharacterSheetPrintTarget(harness.managers) as unknown as FakeDomElement;
    assert.match(print.textContent, /Current die: six-sided/);
    const equipment = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers, { selectedLowerTab: 'equipment' }) as unknown as FakeDomElement;
    assert.match(equipment.textContent, /Projected \(Source-granted\)/);
    const active = findRequired(equipment, (entry) => entry.dataset.action === 'activate-weapon:projected', 'grant active');
    const remove = findRequired(equipment, (entry) => entry.dataset.action === 'remove-weapon:projected', 'grant remove');
    assert.equal(active.disabled, true); assert.equal(remove.disabled, true);
    active.dispatchEvent('change'); remove.click();
    assert.deepEqual(harness.equipmentCalls, []);
  } finally { restore(); }
});


test('conditional class feature indication is readonly and disappears with owner state', () => {
  const { restore } = installFakeDocument();
  try {
    const feature = { id: 'generic', name: 'Granted stance', text: 'Gain a weapon conditionally.', sourceKind: 'class' as const, activeEquipmentGrant: true as const };
    const active = createSheetFeatureSection('Class Feature', [feature]) as unknown as FakeDomElement;
    assert.ok(findFakeElement(active, (entry) => entry.tagName === 'span' && entry.textContent === 'Active'));
    assert.equal(findFakeElements(active, (entry) => entry.tagName === 'button').length, 0);
    const inactive = createSheetFeatureSection('Class Feature', [{ ...feature, activeEquipmentGrant: undefined }]) as unknown as FakeDomElement;
    assert.equal(findFakeElements(inactive, (entry) => entry.textContent === 'Active').length, 0);
  } finally { restore(); }
});

test('Sheet displays only the affected profile condition reminders with rule descriptions', () => {
  const harness = createHarness();
  const { restore } = installFakeDocument();
  const condition = (targetProfileId: string, name: string): EffectActiveSummaryRow => ({
    id: 'condition:' + name + ':' + targetProfileId, activeId: 'condition:' + name.toLowerCase(),
    name, type: 'condition', target: null, targetLabel: '', targetProfileId, targetProfileLabel: targetProfileId,
    operation: null, amount: null, duration: null, canRemove: true, clearingBehavior: 'Remove from Effects',
    source: 'Daggerheart SRD Conditions', detailsText: 'Exact ' + name + ' rules.',
  });
  try {
    harness.setActiveEffects([
      condition('primary', 'Hidden'), condition('companion', 'Restrained'), condition('primary', 'Focused'),
    ]);
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    assert.match(root.textContent, /Hidden - Rolls against you have disadvantage\./);
    assert.match(root.textContent, /Focused - Exact Focused rules\./);
    assert.doesNotMatch(root.textContent, /Restrained - /);
  } finally {
    restore();
  }
});

test('eligible Sheet renders Focus at zero and routes its adjustment and Refocus through ClassFeature', () => {
  const harness = createHarness();
  const calls: string[] = [];
  harness.model.martialStance = {
    moduleId: 'martial', subclassId: 'artist', foundationFeatureId: 'foundation', known: [],
    focus: 0, focusMaximum: 6, refocusAvailable: true, active: null, canSwitchWithStress: false,
    traitChoices: [], defaultTraitId: 'strength',
  };
  harness.managers.classFeatureManager.setFocus = value => { calls.push('focus:' + value); return null; };
  harness.managers.classFeatureManager.startRefocus = () => {
    calls.push('refocus');
    return { id: 'refocus', sourceKind: 'martial-stance', sourceId: 'martial', target: 'focus.refocus',
      operation: 'set', actionLabel: 'Refocus', diceAmount: { kind: 'dice', count: 0, dieSize: 6 },
      status: 'pending', displayText: 'Confirm to replace Focus with 0.' };
  };
  const { restore } = installFakeDocument();
  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    assert.equal(findRequired(root, node => node.attributes.get('aria-label') === 'Focus track', 'Focus').children.length, 6);
    findRequired(root, node => node.attributes.get('aria-label') === 'Increase Focus', 'Increase Focus').click();
    findRequired(root, node => node.textContent === 'Refocus', 'Refocus').click();
    assert.deepEqual(calls, ['focus:1', 'refocus']);
  } finally { restore(); }
});

test('Martial Stances reuses the Sheet feature dialog and sends an explicit stance, cost and trait', () => {
  const harness = createHarness();
  const actions: unknown[] = [];
  const favored = { id: 'favored', name: 'Favored', tier: 1, text: 'Gain a damage bonus.', runtime: { kind: 'trait_damage' as const } };
  harness.model.features.subclassFeatures = [{ id: 'foundation', name: 'Stance Fighter', text: 'Learn stances.', sourceKind: 'subclass', sourceId: 'artist' }];
  harness.model.martialStance = {
    moduleId: 'martial', subclassId: 'artist', foundationFeatureId: 'foundation', known: [favored],
    focus: 1, focusMaximum: 6, refocusAvailable: true, active: null, canSwitchWithStress: false,
    traitChoices: [{ id: 'strength', label: 'Strength' }, { id: 'agility', label: 'Agility' }], defaultTraitId: 'strength',
  };
  harness.managers.classFeatureManager.activateMartialStance = input => { actions.push(input); return null; };
  const { restore } = installFakeDocument();
  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    findRequired(root, node => node.textContent === 'Martial Stances', 'Open stances').click();
    const stance = findRequired(root, node => node.attributes.get('aria-label') === 'Known stance', 'Known stance');
    stance.value = favored.id;
    stance.dispatchEvent('change');
    assert.match(root.textContent, /Gain a damage bonus/);
    const trait = findRequired(root, node => node.attributes.get('aria-label') === 'Damage trait', 'Trait');
    assert.equal(trait.value, 'strength');
    trait.value = 'agility';
    findRequired(root, node => node.dataset.action === 'apply-martial-stance', 'Activate').click();
    assert.deepEqual(actions, [{ stanceId: favored.id, cost: 'focus', traitId: 'agility' }]);
  } finally { restore(); }
});

test('stance dialog supports Flow State at zero Focus, preserves failed drafts, and routes End and Cancel', () => {
  const harness = createHarness();
  const calls: unknown[] = [];
  const reliable = { id: 'reliable', name: 'Reliable', tier: 1, text: 'A reliable attack.' };
  const quick = { id: 'quick', name: 'Quick', tier: 1, text: 'A quick attack.' };
  harness.model.features.subclassFeatures = [{ id: 'foundation', name: 'Stance Fighter', text: 'Learn stances.', sourceKind: 'subclass', sourceId: 'artist' }];
  const model = {
    moduleId: 'martial', subclassId: 'artist', foundationFeatureId: 'foundation', known: [reliable, quick],
    focus: 0, focusMaximum: 6, refocusAvailable: false, active: reliable, canSwitchWithStress: true,
    traitChoices: [], defaultTraitId: 'strength' as const,
  };
  harness.model.martialStance = model;
  harness.managers.classFeatureManager.activateMartialStance = input => {
    calls.push(input);
    throw new Error('The Stress track is full.');
  };
  harness.managers.classFeatureManager.endMartialStance = () => {
    calls.push('end');
    return null;
  };
  const { restore } = installFakeDocument();
  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    const byAction = (id: string) => findRequired(root, node => node.dataset.action === id, id);
    const byLabel = (label: string) => findRequired(root, node => node.attributes.get('aria-label') === label, label);
    byAction('open-martial-stances').click();
    assert.match(root.textContent, /Reliable active/);
    assert.ok(!byLabel('Known stance').children.some(option => option.value === reliable.id));
    const stance = byLabel('Known stance');
    stance.value = quick.id;
    stance.dispatchEvent('change');
    assert.equal(byAction('apply-martial-stance').disabled, true);
    const cost = byLabel('Stance cost');
    cost.value = 'stress';
    cost.dispatchEvent('change');
    assert.equal(byAction('apply-martial-stance').disabled, false);
    byAction('apply-martial-stance').click();
    assert.match(root.textContent, /The Stress track is full\./u);
    assert.equal(stance.value, quick.id);
    assert.equal(cost.value, 'stress');
    assert.deepEqual(calls, [{ stanceId: quick.id, cost: 'stress' }]);
    byAction('cancel-martial-stance').click();
    byAction('open-martial-stances').click();
    byAction('end-martial-stance').click();
    assert.deepEqual(calls, [{ stanceId: quick.id, cost: 'stress' }, 'end']);
  } finally { restore(); }
});

test('the Sheet disables stance entry without Focus but still allows ending an active stance', () => {
  const harness = createHarness();
  const quick = { id: 'quick', name: 'Quick', tier: 1, text: 'A quick attack.' };
  harness.model.features.subclassFeatures = [{ id: 'foundation', name: 'Stance Fighter', text: 'Learn stances.', sourceKind: 'subclass', sourceId: 'artist' }];
  const { restore } = installFakeDocument();
  try {
    for (const active of [null, quick]) {
      harness.model.martialStance = {
        moduleId: 'martial', subclassId: 'artist', foundationFeatureId: 'foundation', known: [quick],
        focus: 0, focusMaximum: 6, refocusAvailable: true, active, canSwitchWithStress: false,
        traitChoices: [], defaultTraitId: 'strength',
      };
      const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
      const button = findRequired(root, node => node.dataset.action === 'open-martial-stances', 'Martial Stances');
      assert.equal(button.disabled, !active);
      if (active) {
        button.click();
        findRequired(root, node => node.dataset.action === 'end-martial-stance', 'End');
      } else {
        assert.match(root.textContent, /Gain Focus to enter a stance\./u);
      }
    }
  } finally { restore(); }
});

test('active weapon details show sourced Damage with existing weapon information and no separate Damage control', () => {
  const harness = createHarness();
  const entry = {
    id: 'strike', title: 'Brawler’s Strike', subtitle: 'Weapon', summary: 'Bare-handed.',
    detailLines: ['Weapon detail'], featureLines: [], enhancementLines: [], tableMeta: {},
    damage: { terms: [{ die: 'd8' as const, dicePerProficiency: 1 }], modifier: 0, type: 'physical' as const },
  } as NonNullable<CharacterSheetReadModel['equipment']['activeWeapons'][number]['equipmentDetail']>;
  harness.model.damageModifier = derivedValue(CharacterScalarDefinition.COMBAT_DAMAGE, 0, 2, ['+2 from Favored']);
  harness.model.equipment.activeWeapons = [
    { slot: 'non-slot', id: entry.id, name: entry.title, damageDisplay: '1d8+2 Physical', equipmentDetail: entry },
    { slot: 'non-slot', id: 'form-attack', name: 'Form Attack', damageDisplay: '1d6+2 Physical', equipmentDetail: null },
  ];
  const { restore, body } = installFakeDocument();
  Object.assign(document, { addEventListener: () => undefined });
  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    assert.match(root.textContent, /1d8\+2 Physical/u);
    assert.equal(findFakeElements(root, node => node.attributes.get('aria-label') === 'Show information about Damage').length, 0);
    for (const title of [entry.title, 'Form Attack']) {
      body.replaceChildren();
      findRequired(root, node => node.attributes.get('aria-label') === 'Show information about ' + title, title).click();
      assert.match(body.textContent, /\+2 from Favored/u);
      if (title === entry.title) assert.match(body.textContent, /Weapon detail/u);
    }
  } finally { restore(); }
});

test('Favor shares the Sheet resource adjustment path and remains visible at a saved zero beside Focus', () => {
  const harness = createHarness();
  const calls: number[] = [];
  harness.model.favor = { current: 0, maximum: 6, tributeGain: 2, patronDieSize: 6 };
  harness.model.martialStance = {
    moduleId: 'martial', subclassId: 'artist', foundationFeatureId: 'foundation', known: [],
    focus: 3, focusMaximum: 6, refocusAvailable: true, active: null, canSwitchWithStress: false,
    traitChoices: [], defaultTraitId: 'strength',
  };
  harness.managers.classFeatureManager.setFavor = value => { calls.push(value); return null; };
  const { restore } = installFakeDocument();
  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    assert.equal(findRequired(root, node => node.attributes.get('aria-label') === 'Favor track', 'Favor track').children.length, 6);
    assert.ok(findRequired(root, node => node.attributes.get('aria-label') === 'Focus track', 'Focus track'));
    findRequired(root, node => node.attributes.get('aria-label') === 'Increase Favor', 'Increase Favor').click();
    assert.deepEqual(calls, [1]);
    assert.match(root.textContent, /Spend 1 Favor to add 1d6 to an action roll related to your patron’s sphere of influence\./u);
  } finally { restore(); }
});


test('Effects exposes standard conditions separately while preserving other rows and owner commands', () => {
  const harness = createHarness();
  const condition = (id: string, name: string): EffectAvailableRow => ({
    id: `condition:${id}`, activeId: `condition:${id}`, active: false, name, type: 'condition',
    target: null, targetLabel: '', operation: null, amount: null, duration: null,
    source: 'Condition', detailsText: `${name} rules.`,
  });
  harness.setAvailableEffects([
    condition('hidden', 'Concealed'), condition('vulnerable', 'Exposed'), condition('restrained', 'Bound'),
    condition('other', 'Hidden'),
    { ...condition('custom', 'Hidden'), id: 'custom-effect:hidden', type: 'custom_effect' },
    { ...condition('manual', 'Evasion'), id: 'manual:evasion', type: 'manual_modifier', target: CharacterScalarDefinition.COMBAT_EVASION.key },
  ]);
  const dom = installFakeDocument();
  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers, { selectedLowerTab: 'effects' }) as unknown as FakeDomElement;
    const rows = (label: string) => findFakeElements(
      findRequired(root, node => node.attributes.get('aria-label') === label, label),
      node => Boolean(node.dataset.effectRowId),
    ).map(node => node.dataset.effectRowId);
    assert.deepEqual(rows('Conditions'), ['condition:hidden', 'condition:vulnerable', 'condition:restrained']);
    assert.deepEqual(rows('Available Effects'), ['condition:other', 'custom-effect:hidden', 'manual:evasion']);
    findRequired(root, node => node.dataset.runtimeScrollKey === 'runtime-effects:conditions', 'conditions scrolling').scrollTop = 29;
    const filter = findRequired(root, node => node.dataset.field === 'effects-active-filter', 'adjustable filter');
    filter.value = 'active'; filter.dispatchEvent('change');
    assert.deepEqual(rows('Conditions'), ['condition:hidden', 'condition:vulnerable', 'condition:restrained']);
    assert.deepEqual(rows('Available Effects'), []);
    assert.equal(findRequired(root, node => node.dataset.runtimeScrollKey === 'runtime-effects:conditions', 'restored condition position').scrollTop, 29);
    for (const id of ['hidden', 'vulnerable', 'restrained']) {
      const checkbox = () => findRequired(root, node => node.dataset.field === `effect:condition:${id}:active`, id);
      const check = checkbox(); check.checked = true; check.dispatchEvent('change');
      const clear = checkbox(); clear.checked = false; clear.dispatchEvent('change');
    }
    assert.deepEqual(harness.effectCalls, ['apply-condition:hidden', 'remove-condition:hidden', 'apply-condition:vulnerable', 'remove-condition:vulnerable', 'apply-condition:restrained', 'remove-condition:restrained']);
    harness.managers.effectsManager.applyConditionEffect = () => { throw new Error('Condition rejected by owner.'); };
    const check = findRequired(root, node => node.dataset.field === 'effect:condition:hidden:active', 'Hidden');
    check.checked = true; check.dispatchEvent('change');
    assert.match(root.textContent, /Condition rejected by owner/);
    assert.equal(findRequired(root, node => node.dataset.field === 'effect:condition:hidden:active', 'rejected Hidden').checked, false);
  } finally { dom.restore(); }
});

test('Prayer Dice shares the manual Sheet track and routes only count edits to its owner', () => {
  const harness = createHarness(); const calls: number[] = [];
  const dom = installFakeDocument();
  const host = new FakeDomElement('main');
  try {
    const absent = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    assert.equal(findFakeElement(absent, node => node.attributes.get('aria-label') === 'Add Prayer Dice'), null);
    harness.model.features.classFeatures = [{ id: 'prayer-source', name: 'Unrelated feature label', text: 'Existing rules', sourceKind: 'class' }];
    harness.model.prayerDice = { featureId: 'prayer-source', current: 0, maximum: 2 };
    Object.assign(harness.managers.classFeatureManager, { setPrayerDiceCount: (value: number) => {
      calls.push(value); harness.model.prayerDice!.current = value;
      host.replaceChildren(new FakeDomElement('section'));
      Reflect.set(document, 'activeElement', null);
    } });
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers, undefined, undefined, content => {
      host.replaceChildren(content);
    }) as unknown as FakeDomElement;
    host.replaceChildren(root);
    const button = (label: string) => findRequired(root, node => node.attributes.get('aria-label') === label, label);
    assert.equal(button('Remove Prayer Dice').disabled, true);
    button('Add Prayer Dice').focus();
    button('Add Prayer Dice').click();
    assert.equal(host.children[0], root);
    assert.equal(document.activeElement, button('Add Prayer Dice'));
    button('Add Prayer Dice').click();
    assert.equal(button('Add Prayer Dice').disabled, true);
    button('Remove Prayer Dice').click();
    assert.deepEqual(calls, [1, 2, 1]);
    assert.equal(harness.model.resources.hope.current, 3);
    assert.equal(harness.model.resources.stress.marked, 1);
  } finally { dom.restore(); }
});

test('Slayer Dice uses a bounded manual track, Clear and stable focus across host updates', () => {
  const harness = createHarness(); const calls: number[] = [];
  const dom = installFakeDocument();
  const host = new FakeDomElement('main');
  try {
    const absent = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    assert.equal(findFakeElement(absent, node => node.attributes.get('aria-label') === 'Add Slayer Dice'), null);
    harness.model.slayerDice = { current: 1, maximum: 3 };
    Object.assign(harness.managers.classFeatureManager, { setSlayerDiceCount: (value: number) => {
      calls.push(value); harness.model.slayerDice!.current = value;
      host.replaceChildren(new FakeDomElement('section'));
      Reflect.set(document, 'activeElement', null);
    } });
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers, undefined, undefined, content => {
      host.replaceChildren(content);
    }) as unknown as FakeDomElement;
    host.replaceChildren(root);
    const find = (label: string) => findRequired(root, node => node.attributes.get('aria-label') === label, label);
    find('Add Slayer Dice').focus(); find('Add Slayer Dice').click();
    assert.equal(host.children[0], root);
    assert.equal(document.activeElement, find('Add Slayer Dice'));
    find('Add Slayer Dice').click();
    assert.equal(find('Add Slayer Dice').disabled, true);
    find('Remove Slayer Dice').click();
    findRequired(root, node => node.dataset.action === 'clear-slayer-dice', 'Clear').click();
    assert.deepEqual(calls, [2, 3, 2, 0]);
    assert.equal(find('Remove Slayer Dice').disabled, true);
    assert.equal(harness.model.resources.hope.current, 3);
    assert.equal(harness.model.resources.stress.marked, 1);
  } finally { dom.restore(); }
});

test('Prayer Dice uses its owner feature identity and shows current / maximum for zero and positive capacity', () => {
  const harness = createHarness(); const dom = installFakeDocument();
  try {
    harness.model.features.classFeatures = [{ id: 'other-feature', name: 'Prayer Dice', text: 'Unrelated text', sourceKind: 'class' }];
    harness.model.prayerDice = { featureId: 'prayer-source', current: 0, maximum: 0 };
    const render = () => createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement;
    const add = (root: FakeDomElement) => findFakeElement(root, node => node.attributes.get('aria-label') === 'Add Prayer Dice');
    assert.equal(add(render()), null);
    harness.model.features.classFeatures = [{ id: 'prayer-source', name: 'Unrelated label', text: 'Existing Prayer rules', sourceKind: 'class' }];
    const zero = render();
    assert.equal(add(zero)?.disabled, true);
    assert.match(zero.textContent, /0 \/ 0/);
    harness.model.prayerDice = { featureId: 'prayer-source', current: 2, maximum: 5 };
    const positive = render();
    assert.equal(add(positive)?.disabled, false);
    assert.match(positive.textContent, /2 \/ 5/);
    harness.model.features.classFeatures[0]!.sourceKind = 'subclass';
    assert.equal(add(render()), null);
  } finally { dom.restore(); }
});

test('active action die shows owner face and delegates Advance Die with preserved focus', () => {
  const harness = createHarness(); const dom = installFakeDocument();
  const action = featureAction({ activeSelections: [{ optionId: 'focus' }], activeDie: { face: 2, maximum: 4 } });
  harness.setFeatureActions([action]);
  const host = new FakeDomElement('main'); const calls: FeatureActionIdentity[] = [];
  Object.assign(harness.managers.effectsManager, { advanceFeatureActionDie: (identity: FeatureActionIdentity) => {
    calls.push(identity); action.activeDie!.face++; harness.setFeatureActions([action]);
    host.replaceChildren(new FakeDomElement('section')); Reflect.set(document, 'activeElement', null);
  } });
  try {
    const root = createCharacterSheetMessage(RUNTIME_VIEW, harness.managers, undefined, undefined, content => host.replaceChildren(content)) as unknown as FakeDomElement;
    host.replaceChildren(root);
    assert.match(root.textContent, /Die: 2 \(d4\)/);
    const button = () => findRequired(root, node => node.dataset.action === 'advance-feature-action-die', 'Advance Die');
    button().focus(); button().click();
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.actionId, action.actionId);
    assert.equal(calls[0]?.profileId, action.profileId);
    assert.equal(document.activeElement, button());
    assert.match(root.textContent, /Die: 3 \(d4\)/);
    const print = createCharacterSheetPrintTarget(harness.managers) as unknown as FakeDomElement;
    assert.match(print.textContent, /Die: 3 \(d4\)/);
    assert.equal(findFakeElement(print, node => node.dataset.action === 'advance-feature-action-die'), null);
  } finally { dom.restore(); }
});

test('printed feature reference includes active die status and clears it without interactive controls', () => {
  const harness = createHarness(); const dom = installFakeDocument();
  const action = featureAction({ activeSelections: [{ optionId: 'evasion' }], activeDie: { face: 5, maximum: 6 } });
  const reference = () => {
    const print = createCharacterSheetPrintTarget(harness.managers) as unknown as FakeDomElement;
    return findRequired(print, node => node.attributes.get('aria-label') === 'Feature reference', 'Printed Feature reference');
  };
  try {
    harness.setFeatureActions([action]);
    const active = reference();
    assert.match(active.textContent, /Die: 5 \(d6\)/);
    assert.doesNotMatch(active.textContent, /Increase Evasion/);
    assert.deepEqual(action.activeSelections, [{ optionId: 'evasion' }]);
    assert.match((createCharacterSheetMessage(RUNTIME_VIEW, harness.managers) as unknown as FakeDomElement).textContent, /Increase Evasion/);
    assert.equal(findFakeElement(active, node => node.dataset.action === 'advance-feature-action-die'), null);
    assert.equal(findFakeElement(active, node => node.dataset.action === 'end-feature-action'), null);
    harness.setFeatureActions([{ ...action, activeSelections: [], activeDie: undefined }]);
    assert.doesNotMatch(reference().textContent, /Die: 5 \(d6\)/);
    const inactive = reference().textContent;
    harness.setFeatureActions([{ ...action, activeDie: undefined }]);
    assert.equal(reference().textContent, inactive);
  } finally { dom.restore(); }
});
