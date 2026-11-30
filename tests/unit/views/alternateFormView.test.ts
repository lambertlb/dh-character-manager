import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createAlternateFormActivePrintTarget,
  createAlternateFormConfigurationDialog,
  createAlternateFormDialog,
  createAlternateFormFeatureAction,
  createAlternateFormSheetSections,
  createInitialAlternateFormUiState,
} from '../../../src/app/views/alternateFormView.ts';
import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import type {
  AlternateFormConfigurationReadModel,
  AlternateFormReadModel,
  CharacterSheetFeatureSummaryReadModel,
  CharacterSheetReadModel,
} from '../../../src/app/types.ts';
import type { AlternateFormTemplateDraft } from '../../../src/app/views/alternateFormView.ts';
import {
  FakeDomElement,
  findFakeElement,
  findFakeElements,
  installFakeDocument,
} from '../../support/fakeDom.ts';

function required(
  root: FakeDomElement,
  predicate: (element: FakeDomElement) => boolean,
  message: string,
): FakeDomElement {
  const element = findFakeElement(root, predicate);
  assert.notEqual(element, null, message);
  return element as FakeDomElement;
}

function createWorkflow(active = false): AlternateFormReadModel {
  return {
    moduleId: 'alternate-form:primary:forms',
    actionLabel: 'Beast Form',
    sourceLink: { sourceKind: 'classFeature', sourceId: 'beastform' },
    options: [{
      id: 'wolf',
      kind: 'hybrid',
      name: 'Wolf',
      tier: 1,
      available: true,
      activationSupported: true,
      detail: { title: 'Wolf', facts: [], features: [] },
      composition: {
        componentOptionCount: 1,
        advantageCount: 1,
        featureCount: 1,
        componentOptions: [{
          id: 'wolf-body',
          name: 'Wolf Body',
          available: true,
          detail: {
            title: 'Wolf Body',
            facts: [{ label: 'Advantages', value: 'Keen Senses' }],
            features: [{ name: 'Pack Hunter', text: 'Coordinate with your pack.' }],
          },
          advantages: [{
            value: 'keen-senses',
            label: 'Keen Senses',
            detail: { title: 'Keen Senses', facts: [], features: [], text: LONG_ADVANTAGE },
          }],
          features: [{
            componentTemplateId: 'wolf-body',
            featureId: 'pack-hunter',
            label: 'Pack Hunter',
            detail: { title: 'Pack Hunter', facts: [], features: [], text: LONG_FEATURE },
          }],
        }],
      },
    }, {
      id: 'dire-wolf', kind: 'fixed', name: 'Wolf', tier: 2,
      available: false, unavailableReason: 'Requires Tier 2.', activationSupported: true,
      detail: { title: 'Dire Wolf', facts: [], features: [] }, composition: null,
    }],
    activationModes: [{ id: 'standard', label: 'Mark Stress', costs: [] }, {
      id: 'evolved',
      label: 'Spend Hope',
      costs: [],
      input: {
        id: 'trait',
        label: 'Character trait',
        category: 'trait',
        required: true,
        options: [{ value: CharacterScalarDefinition.TRAIT_STRENGTH.key, label: 'Strength' }],
      },
    }],
    forms: [{
      id: 'preset-wolf',
      templateId: 'wolf',
      composition: {
        componentTemplateIds: ['wolf-body'],
        advantageIds: ['keen-senses'],
        featureSelections: [{ componentTemplateId: 'wolf', featureId: 'pack-hunter' }],
      },
      customization: {
        name: 'Shadow Wolf', appearance: 'Silver fur.', notes: 'Protect allies.',
        attackDescription: 'A silver-fanged bite.',
      },
      categoryLabel: 'Wolf', tier: 1,
      detail: { title: 'Shadow Wolf', facts: [{ label: 'Evasion bonus', value: '+2' }], features: [] },
      attack: { range: 'Melee', trait: 'Strength', damage: 'd8+2', damageType: 'Physical' },
      available: true,
    }],
    active: active ? {
      formId: 'preset-wolf',
      label: 'Shadow Wolf',
      description: 'Silver fur.',
      notes: 'Protect allies.',
      detail: { title: 'Wolf', facts: [], features: [] },
      traits: [],
      evasion: 14,
      attack: { range: 'Melee', trait: 'Strength', damage: 'd8+2', damageType: 'Physical' },
      advantages: ['Keen Senses'],
      examples: ['Wolf'],
      features: [],
      capabilities: [],
      reminders: [],
      referenceText: 'Equipment merges into the form.',
    } : null,
  };
}

function readConfiguration(
  workflow: AlternateFormReadModel,
  draft: AlternateFormTemplateDraft,
): AlternateFormConfigurationReadModel | null {
  const composition = workflow.options.find((option) => option.id === draft.templateId)?.composition;
  if (!composition) return null;
  const componentIds = new Set(composition.componentOptions.map((entry) => entry.id));
  const selectedComponents = new Set(draft.componentOptionIds.filter((id) => componentIds.has(id)));
  const components = composition.componentOptions.filter((entry) => selectedComponents.has(entry.id));
  const advantages = Array.from(new Map(
    components.flatMap((component) => component.advantages).map((entry) => [entry.value, entry]),
  ).values());
  const features = components.flatMap((component) => component.features.map((entry) => ({
    ...entry,
    value: `${entry.componentTemplateId}\u0000${entry.featureId}`,
    label: `${component.name} — ${entry.label}`,
  })));
  const advantageIds = new Set(advantages.map((entry) => entry.value));
  const selectedAdvantages = new Set(draft.advantageIds.filter((id) => advantageIds.has(id)));
  const featureIds = new Set(features.map((entry) => `${entry.componentTemplateId}\u0000${entry.featureId}`));
  const selectedFeatures = new Set(draft.featureSelections
    .map((entry) => `${entry.componentTemplateId}\u0000${entry.featureId}`)
    .filter((id) => featureIds.has(id)));
  const specs = [
    { kind: 'component' as const, label: 'Source templates', limit: composition.componentOptionCount,
      selected: selectedComponents, entries: composition.componentOptions.map((entry) => ({ value: entry.id, label: entry.name, detail: entry.detail, available: entry.available })) },
    { kind: 'advantage' as const, label: 'Advantages', limit: composition.advantageCount,
      selected: selectedAdvantages, entries: advantages.map((entry) => ({ ...entry, available: true })) },
    { kind: 'feature' as const, label: 'Features', limit: composition.featureCount,
      selected: selectedFeatures, entries: features.map((entry) => ({ ...entry, available: true, featureSelection: { componentTemplateId: entry.componentTemplateId, featureId: entry.featureId } })) },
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
    templateId: draft.templateId,
    requirement: `Choose ${composition.componentOptionCount} form, ${composition.advantageCount} advantage, and ${composition.featureCount} feature.`,
    validationGuidance: canApply ? 'Configuration complete.' : 'Complete required selections.',
    canApply,
    groups,
  };
}

function createModel(active = true): CharacterSheetReadModel {
  const workflow = createWorkflow(active);
  return {
    profileId: active ? workflow.profileId : 'primary',
    resources: {
      hitPoints: { marked: 2, maximum: 6, readOnly: false },
      stress: { marked: 1, maximum: 6, readOnly: false },
      hope: { current: 3, maximum: 6, readOnly: false },
      armorSlots: { marked: 1, maximum: 3, readOnly: false },
      gold: { goldHandfuls: 0, handfuls: 0, bags: 0, chest: 0 },
    },
    defenses: {
      armorScore: { value: 3 },
      majorDamageThreshold: { value: 8 },
      severeDamageThreshold: { value: 16 },
    },
    alternateForm: {
      workflow,
      attack: workflow.active?.attack ?? null,
      advantages: ['Keen Senses'],
      examples: ['Wolf'],
      notes: [
        { id: 'player', name: 'Player Notes', text: 'Protect allies.', sourceKind: 'class', kind: 'player' },
        { id: 'rules', name: 'Form Rules', text: 'Equipment merges.', sourceKind: 'class', kind: 'reminder' },
      ],
      capabilities: {
        weaponAttacksAvailable: false,
        domainCardSpellActionsAvailable: false,
        equippedArmorIdentityVisible: false,
        inventorySummaryVisible: false,
        primaryArmorMechanicsRetained: true,
      },
    },
  } as unknown as CharacterSheetReadModel;
}

function textElement(text: string): HTMLElement {
  const element = document.createElement('span');
  element.textContent = text;
  return element;
}

const LONG_ADVANTAGE = 'Keep advantage while tracking a hidden quarry through a crowded battlefield, difficult terrain, and obscuring weather without shortening this rule. '.repeat(3).trim();
const LONG_FEATURE = 'When you protect a nearby ally, describe the intervention, move into danger, and retain every substantive sentence of this feature across all form references. '.repeat(3).trim();

function completeDetail() {
  return {
    title: 'Longform Wolf',
    facts: [{ label: 'Advantages', value: LONG_ADVANTAGE }],
    features: [{ name: 'Guardian Instinct', text: LONG_FEATURE }],
  };
}

function sheetDetailRenderers() {
  return {
    createSection: (title: string, ...children: HTMLElement[]) => {
      const section = document.createElement('section');
      section.append(textElement(title), ...children);
      return section;
    },
    createInlineValue: (label: string, value: string) => textElement(`${label}:${value}`),
    createFeatureRows: (features: CharacterSheetFeatureSummaryReadModel[]) => textElement(
      features.map((feature) => `${feature.name}:${feature.text}`).join(','),
    ),
  };
}

test('alternate-form dialog edits cosmetics only and keeps SRD mechanics condensed, read-only, and bottom-actioned', () => {
  const { restore } = installFakeDocument();
  try {
    const workflow = createWorkflow();
    const state = createInitialAlternateFormUiState();
    const saved = workflow.forms[0];
    const { id: _previewId, ...preview } = saved;
    const { id: _id, categoryLabel: _category, tier: _tier, detail: _detail, attack: _attack,
      available: _available, unavailableReason: _reason, ...form } = saved;
    state.draft = {
      formId: saved.id,
      selectorValue: `saved:${saved.id}`,
      form,
      preview: { ...preview, canTransform: true },
      baseline: JSON.stringify(form),
    };
    state.activationModeId = 'evolved';
    const calls: string[] = [];
    let refreshes = 0;
    const root = createAlternateFormDialog(workflow, state, {
      readConfiguration,
      close: () => calls.push('close'),
      select: (_workflow, value) => calls.push(`select:${value}`),
      resolveSelection: (_workflow, resolution) => calls.push(`resolve:${resolution}`),
      configure: () => calls.push('configure'),
      applyConfiguration: () => calls.push('apply-configuration'),
      cancelConfiguration: () => calls.push('cancel-configuration'),
      draftChanged: () => calls.push('draft-changed'),
      save: () => calls.push('save'),
      transform: () => calls.push('transform'),
      requestDelete: () => calls.push('delete'),
      confirmDelete: () => calls.push('confirm-delete'),
    }, () => { refreshes += 1; }) as unknown as FakeDomElement;

    assert.equal(root.attributes.get('role'), undefined);
    assert.match(root.textContent, /Beast Form|Saved Forms|Pack Templates|Shadow Wolf.*Wolf|Requires Tier 2/);
    assert.doesNotMatch(root.textContent, /New Form/);
    const selector = required(root, (entry) => entry.attributes.get('aria-label') === 'Form selection', 'selector');
    selector.value = 'template:wolf';
    selector.dispatchEvent('change');
    required(root, (entry) => entry.textContent === 'Delete', 'Delete').click();
    for (const label of ['Form name', 'Appearance', 'Attack description', 'Notes']) {
      const input = required(root, (entry) => entry.attributes.get('aria-label') === label, label);
      input.value = `${label} value`;
      input.dispatchEvent('input');
    }
    for (const forbidden of ['Tier', 'Evasion bonus', 'Trait bonus', 'Features', 'Enhancements', 'Additional activation costs']) {
      assert.equal(findFakeElement(root, (entry) => entry.attributes.get('aria-label') === forbidden), null);
    }
    const card = required(root, (entry) => /runtime-alternate-form-mechanics-card/.test(entry.className), 'SRD card');
    assert.match(card.textContent, /SRD Form Card.*Tier 1.*Evasion bonus/);
    required(card, (entry) => entry.tagName === 'details', 'collapsible SRD details');
    required(root, (entry) => entry.textContent === 'Change Configuration', 'Configure').click();
    required(root, (entry) => entry.dataset.action === 'save-alternate-form', 'Save').click();
    const mode = required(root, (entry) => entry.attributes.get('aria-label') === 'Activation method', 'mode');
    mode.value = 'standard';
    mode.dispatchEvent('change');
    const trait = required(root, (entry) => entry.attributes.get('aria-label') === 'Character trait', 'trait');
    trait.value = CharacterScalarDefinition.TRAIT_STRENGTH.key;
    trait.dispatchEvent('change');
    required(root, (entry) => entry.dataset.action === 'confirm-alternate-form-activation', 'Transform').click();
    required(root, (entry) => entry.textContent === 'Close', 'Close').click();

    assert.ok(refreshes >= 1);
    assert.deepEqual(calls.filter((entry) => entry !== 'draft-changed'), [
      'select:template:wolf', 'delete', 'configure', 'save', 'transform', 'close',
    ]);

    state.deleteConfirmationFormId = 'preset-wolf';
    state.pendingSelectorValue = 'new';
    state.error = 'Owner rejected the command.';
    const confirmation = createAlternateFormDialog(workflow, state, {
      readConfiguration,
      close: () => undefined,
      select: () => undefined,
      resolveSelection: (_workflow, resolution) => calls.push(`resolve:${resolution}`),
      configure: () => undefined,
      applyConfiguration: () => undefined,
      cancelConfiguration: () => undefined,
      draftChanged: () => undefined,
      save: () => undefined,
      transform: () => undefined,
      requestDelete: () => undefined,
      confirmDelete: () => calls.push('confirm-delete'),
    }, () => undefined) as unknown as FakeDomElement;
    assert.match(confirmation.textContent, /Owner rejected the command/);
    required(confirmation, (entry) => entry.textContent === 'Confirm Delete', 'Confirm Delete').click();
    assert.equal(calls.at(-1), 'confirm-delete');
    for (const label of ['Save Changes', 'Discard Changes', 'Cancel']) {
      required(confirmation, (entry) => entry.textContent === label, label).click();
    }
    assert.deepEqual(calls.slice(-3), ['resolve:save', 'resolve:discard', 'resolve:cancel']);
  } finally {
    restore();
  }
});

test('active saved composition uses Save & Transform while portrait removal has its own save action', () => {
  const { restore } = installFakeDocument();
  try {
    const workflow = createWorkflow(true);
    const saved = workflow.forms[0];
    saved.portrait = { mimeType: 'image/webp', dataUrl: 'data:image/webp;base64,YQ==', updatedAt: '2026-11-12T00:00:00.000Z' };

    const { id: _id, categoryLabel: _category, tier: _tier, detail: _detail, attack: _attack,
      available: _available, unavailableReason: _reason, ...form } = saved;
    const state = createInitialAlternateFormUiState();
    state.activationModeId = 'standard';
    state.draft = {
      formId: saved.id,
      selectorValue: `saved:${saved.id}`,
      form,
      preview: { ...saved, canTransform: true },
      baseline: JSON.stringify({ ...form, composition: null }),
    };
    const calls: string[] = [];
    const root = createAlternateFormDialog(workflow, state, {
      readConfiguration,
      close: () => undefined,
      select: () => undefined,
      resolveSelection: () => undefined,
      configure: () => calls.push('configure'),
      applyConfiguration: () => undefined,
      cancelConfiguration: () => undefined,
      draftChanged: () => undefined,
      save: () => calls.push('save'),
      setPortrait: (_workflow, formId, portrait) => calls.push(`portrait:${formId}:${portrait}`),
      transform: () => calls.push('save-and-transform'),
      requestDelete: () => undefined,
      confirmDelete: () => undefined,
    }, () => undefined) as unknown as FakeDomElement;

    const editor = required(
      root,
      (entry) => entry.className === 'runtime-alternate-form-editor',
      'read-only configuration summary',
    );
    assert.equal(required(editor, entry => entry.tagName === 'img', 'portrait preview').getAttribute('src'), saved.portrait.dataUrl);
    required(editor, entry => entry.textContent === 'Remove Portrait', 'remove portrait').click();
    const footer = required(
      root,
      (entry) => entry.className === 'runtime-alternate-form-sticky-actions',
      'sticky action row',
    );
    const configure = required(
      footer,
      (entry) => entry.textContent === 'Change Configuration',
      'Change Configuration',
    );
    assert.equal(configure.className, 'secondary-button secondary-button-action');
    assert.equal(configure.attributes.get('aria-label'), 'Change Configuration');
    configure.click();
    const save = required(root, (entry) => entry.dataset.action === 'save-alternate-form', 'Save');
    assert.equal(save.disabled, true);
    const transform = required(root, (entry) => entry.textContent === 'Save & Transform', 'Save & Transform');
    assert.equal(transform.disabled, false);
    transform.click();
    assert.deepEqual(calls, [`portrait:${saved.id}:null`, 'configure', 'save-and-transform']);
  } finally {
    restore();
  }
});

test('alternate-form affordability disables only Transform and shows the owner reason for every form path', () => {
  const { restore } = installFakeDocument();
  try {
    const workflow = createWorkflow();
    const saved = workflow.forms[0];
    const { id: _previewId, ...basePreview } = saved;
    const { id: _id, categoryLabel: _category, tier: _tier, detail: _detail, attack: _attack,
      available: _available, unavailableReason: _reason, ...form } = saved;
    const actions = {
      readConfiguration,
      close: () => undefined,
      select: () => undefined,
      resolveSelection: () => undefined,
      configure: () => undefined,
      applyConfiguration: () => undefined,
      cancelConfiguration: () => undefined,
      draftChanged: () => undefined,
      save: () => undefined,
      transform: () => undefined,
      requestDelete: () => undefined,
      confirmDelete: () => undefined,
    };
    const cases = [
      ['standard', 'Insufficient Stress to mark the standard cost.'],
      ['Evolution', 'Character trait input is required.'],
      ['Evolved', 'Insufficient Stress to mark the evolved-form cost.'],
      ['Hybrid', 'Insufficient Stress to mark the additive Hybrid cost.'],
    ] as const;

    for (const [label, reason] of cases) {
      const state = createInitialAlternateFormUiState();
      state.activationModeId = 'standard';
      state.draft = {
        formId: saved.id,
        selectorValue: `saved:${saved.id}`,
        form,
        preview: Object.assign(structuredClone(basePreview), {
          canTransform: false,
          transformUnavailableReason: reason,
        }),
        baseline: JSON.stringify(form),
      };
      const root = createAlternateFormDialog(
        workflow, state, actions, () => undefined,
      ) as unknown as FakeDomElement;
      assert.match(root.textContent, new RegExp(reason.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
        `${label} should show its owner reason`);
      assert.equal(required(root, (entry) => entry.textContent === 'Transform', 'Transform').disabled, true);
      for (const availableAction of ['Close', 'Delete', 'Save']) {
        assert.equal(required(root, (entry) => entry.textContent === availableAction, availableAction).disabled, false);
      }
    }

    const state = createInitialAlternateFormUiState();
    state.activationModeId = 'standard';
    state.draft = {
      formId: saved.id,
      selectorValue: `saved:${saved.id}`,
      form,
      preview: Object.assign(structuredClone(basePreview), { canTransform: true }),
      baseline: JSON.stringify(form),
    };
    const affordable = createAlternateFormDialog(
      workflow, state, actions, () => undefined,
    ) as unknown as FakeDomElement;
    assert.equal(required(affordable, (entry) => entry.textContent === 'Transform', 'Transform').disabled, false);
    const opener = createAlternateFormFeatureAction(workflow, () => undefined) as unknown as FakeDomElement;
    assert.equal(required(opener, (entry) => entry.textContent === 'Beast Form', 'Beast Form').disabled, false);
  } finally {
    restore();
  }
});

test('alternate-form lifecycle stays in its approved Class Feature presentation boundary', () => {
  const { restore } = installFakeDocument();
  try {
    const calls: string[] = [];
    const featureAction = createAlternateFormFeatureAction(createWorkflow(false), {
      openDialog: () => calls.push('open'), end: () => calls.push('end'),
    }) as unknown as FakeDomElement;
    assert.equal(featureAction.className, 'runtime-feature-action-controls');
    const action = required(
      featureAction,
      (entry) => entry.tagName === 'button' && entry.textContent === 'Beast Form',
      'action',
    );
    assert.equal(action.className, 'runtime-feature-action-button');
    assert.equal(action.dataset.action, 'open-alternate-form');
    action.click();

    const activeFeature = createAlternateFormFeatureAction(createWorkflow(true), {
      openDialog: () => calls.push('open-active'), end: () => calls.push('end'),
    }) as unknown as FakeDomElement;
    required(activeFeature, (entry) => entry.textContent === 'Change', 'Change').click();
    required(activeFeature, (entry) => entry.textContent === 'End', 'End').click();
    assert.deepEqual(calls, ['open', 'open-active', 'end']);
    assert.equal(findFakeElement(activeFeature, (entry) => entry.textContent === 'Export Active Form PDF'), null);

  } finally {
    restore();
  }
});

test('Configure Form is a separate metadata-driven dialog with constrained selectors and discard actions', () => {
  const { restore } = installFakeDocument();
  try {
    const workflow = createWorkflow();
    const state = createInitialAlternateFormUiState();
    state.configurationOpen = true;
    state.templateDraft = {
      templateId: 'wolf', componentOptionIds: [], advantageIds: [], featureSelections: [],
    };
    const calls: string[] = [];
    const actions = {
      readConfiguration,
      close: () => calls.push('close'),
      select: () => undefined,
      resolveSelection: () => undefined,
      configure: () => undefined,
      applyConfiguration: () => calls.push('apply'),
      cancelConfiguration: () => calls.push('cancel'),
      draftChanged: () => undefined,
      save: () => undefined,
      transform: () => undefined,
      requestDelete: () => undefined,
      confirmDelete: () => undefined,
    };
    const root = createAlternateFormConfigurationDialog(
      workflow, state, actions, () => undefined,
    ) as unknown as FakeDomElement;
    assert.match(root.textContent, /Configure Form|Choose 1 form|Apply Configuration|Cancel/);
    const component = required(root, (entry) => Boolean(entry.dataset.alternateFormChoice), 'component');
    component.checked = true;
    component.dispatchEvent('change');
    state.templateDraft.componentOptionIds = ['wolf-body'];
    const configuredRoot = createAlternateFormConfigurationDialog(
      workflow, state, actions, () => undefined,
    ) as unknown as FakeDomElement;
    assert.equal(findFakeElements(configuredRoot, (entry) => Boolean(entry.dataset.alternateFormChoice)).length, 3);
    required(configuredRoot, (entry) => entry.textContent === 'Apply Configuration', 'Apply').click();
    required(configuredRoot, (entry) => entry.textContent === 'Cancel', 'Cancel').click();
    root.dispatchEvent('click', { target: root });
    root.dispatchEvent('keydown', { key: 'Escape' });
    assert.deepEqual(calls, ['apply', 'cancel', 'cancel', 'cancel']);
    assert.notEqual(createAlternateFormFeatureAction(createWorkflow(true), {
      openDialog: () => undefined, end: () => undefined,
    }), null);
  } finally {
    restore();
  }
});

test('Configure Form replaces stale transient selections with the owner-resolved canonical membership', () => {
  const { restore } = installFakeDocument();
  try {
    const workflow = createWorkflow();
    const state = createInitialAlternateFormUiState();
    state.configurationOpen = true;
    state.templateDraft = {
      templateId: 'wolf',
      componentOptionIds: ['wolf-body', 'missing-body'],
      advantageIds: ['keen-senses', 'missing-advantage'],
      featureSelections: [
        { componentTemplateId: 'wolf-body', featureId: 'pack-hunter' },
        { componentTemplateId: 'missing-body', featureId: 'missing-feature' },
      ],
    };
    createAlternateFormConfigurationDialog(workflow, state, {
      readConfiguration,
      close: () => undefined,
      select: () => undefined,
      resolveSelection: () => undefined,
      configure: () => undefined,
      applyConfiguration: () => undefined,
      cancelConfiguration: () => undefined,
      draftChanged: () => undefined,
      save: () => undefined,
      transform: () => undefined,
      requestDelete: () => undefined,
      confirmDelete: () => undefined,
    }, () => undefined);

    assert.deepEqual(state.templateDraft.componentOptionIds, ['wolf-body']);
    assert.deepEqual(state.templateDraft.advantageIds, ['keen-senses']);
    assert.deepEqual(state.templateDraft.featureSelections, [
      { componentTemplateId: 'wolf-body', featureId: 'pack-hunter' },
    ]);
  } finally {
    restore();
  }
});

test('Configure Form keeps owner-resolved choice details visible and distinguishes inspection from selection', () => {
  const { restore } = installFakeDocument();
  try {
    const workflow = createWorkflow();
    const state = createInitialAlternateFormUiState();
    state.configurationOpen = true;
    state.templateDraft = {
      templateId: 'wolf',
      componentOptionIds: ['wolf-body'],
      advantageIds: [],
      featureSelections: [],
    };
    const root = createAlternateFormConfigurationDialog(workflow, state, {
      readConfiguration,
      close: () => undefined,
      select: () => undefined,
      resolveSelection: () => undefined,
      configure: () => undefined,
      applyConfiguration: () => undefined,
      cancelConfiguration: () => undefined,
      draftChanged: () => undefined,
      save: () => undefined,
      transform: () => undefined,
      requestDelete: () => undefined,
      confirmDelete: () => undefined,
    }, () => undefined) as unknown as FakeDomElement;

    const layout = required(root, (entry) => (
      entry.className === 'runtime-alternate-form-configuration-layout'
    ), 'wide composition layout');
    const controls = required(layout, (entry) => (
      entry.className === 'runtime-alternate-form-configuration-choices'
    ), 'grouped controls');
    const panel = required(layout, (entry) => (
      entry.className === 'runtime-alternate-form-choice-details-panel'
    ), 'persistent shared details panel');
    assert.match(panel.textContent, /Selected.*Wolf Body|Wolf Body.*Selected/);

    const advantage = required(controls, (entry) => (
      entry.dataset.alternateFormChoice === 'advantage:keen-senses'
    ), 'advantage choice');
    advantage.dispatchEvent('focus');
    assert.match(panel.textContent, /Inspecting.*Keen Senses|Keen Senses.*Inspecting/);
    assert.match(panel.textContent, new RegExp(LONG_ADVANTAGE));
    assert.doesNotMatch(panel.textContent, /\.\.\./);
    const advantageItem = advantage.parentElement?.parentElement as FakeDomElement;
    assert.match(advantageItem.className, /is-inspected/);
    assert.equal(advantage.checked, false, 'inspection must not select the choice');

    const inline = required(advantageItem, (entry) => (
      entry.className === 'runtime-alternate-form-choice-details-inline'
    ), 'narrow inline shared details');
    assert.match(inline.textContent, new RegExp(LONG_ADVANTAGE));

    const feature = required(controls, (entry) => (
      entry.dataset.alternateFormChoice === 'feature:wolf-body\u0000pack-hunter'
    ), 'feature choice');
    feature.dispatchEvent('focus');
    assert.match(panel.textContent, new RegExp(LONG_FEATURE));
    assert.doesNotMatch(panel.textContent, /\.\.\./);

    const footer = required(root, (entry) => (
      entry.className === 'runtime-alternate-form-sticky-actions'
    ), 'bottom action row');
    assert.deepEqual(
      findFakeElements(root, (entry) => entry.tagName === 'button'),
      findFakeElements(footer, (entry) => entry.tagName === 'button'),
      'all configuration actions remain in the footer',
    );
  } finally {
    restore();
  }
});

test('Configure Form preserves exact advantage and source-qualified feature inspection across selection rerenders', () => {
  const { restore } = installFakeDocument();
  try {
    const workflow = createWorkflow();
    const option = workflow.options[0];
    const composition = option.composition!;
    composition.componentOptionCount = 2;
    composition.componentOptions.push({
      id: 'cat-body',
      name: 'Cat Body',
      available: true,
      detail: { title: 'Cat Body', facts: [], features: [], text: 'A silent feline form.' },
      advantages: [{
        value: 'silent-step',
        label: 'Silent Step',
        detail: { title: 'Silent Step', facts: [], features: [], text: 'Move without making a sound.' },
      }],
      features: [{
        componentTemplateId: 'cat-body',
        featureId: 'pack-hunter',
        label: 'Cat Guard',
        detail: { title: 'Cat Guard', facts: [], features: [], text: 'Guard from concealment.' },
      }],
    });
    const state = createInitialAlternateFormUiState();
    state.configurationOpen = true;
    state.templateDraft = {
      templateId: 'wolf',
      componentOptionIds: ['wolf-body', 'cat-body'],
      advantageIds: [],
      featureSelections: [],
    };
    const actions = {
      readConfiguration,
      close: () => undefined,
      select: () => undefined,
      resolveSelection: () => undefined,
      configure: () => undefined,
      applyConfiguration: () => undefined,
      cancelConfiguration: () => undefined,
      draftChanged: () => undefined,
      save: () => undefined,
      transform: () => undefined,
      requestDelete: () => undefined,
      confirmDelete: () => undefined,
    };
    let root: FakeDomElement;
    const render = (): void => {
      root = createAlternateFormConfigurationDialog(
        workflow, state, actions, render,
      ) as unknown as FakeDomElement;
    };
    const choice = (key: string): FakeDomElement => required(
      root,
      (entry) => entry.dataset.alternateFormChoice === key,
      key,
    );
    const panel = (): FakeDomElement => required(
      root,
      (entry) => entry.className === 'runtime-alternate-form-choice-details-panel',
      'details panel',
    );
    render();

    const advantage = choice('advantage:keen-senses');
    advantage.dispatchEvent('focus');
    assert.equal(state.inspectedCompositionChoiceKey, 'advantage:keen-senses');
    assert.match(panel().textContent, new RegExp(LONG_ADVANTAGE));
    assert.equal(advantage.checked, false, 'keyboard inspection does not select');
    advantage.checked = true;
    advantage.dispatchEvent('change');
    assert.match(panel().textContent, /Selected and inspecting.*Keen Senses/);
    assert.match(panel().textContent, new RegExp(LONG_ADVANTAGE));

    const wolfFeatureKey = 'feature:wolf-body\u0000pack-hunter';
    const wolfFeature = choice(wolfFeatureKey);
    wolfFeature.dispatchEvent('focus');
    assert.equal(state.inspectedCompositionChoiceKey, wolfFeatureKey);
    assert.match(panel().textContent, new RegExp(LONG_FEATURE));
    wolfFeature.checked = true;
    wolfFeature.dispatchEvent('change');
    assert.match(panel().textContent, /Selected and inspecting.*Wolf Body — Pack Hunter/);
    assert.match(panel().textContent, new RegExp(LONG_FEATURE));

    const catFeatureKey = 'feature:cat-body\u0000pack-hunter';
    const catFeature = choice(catFeatureKey);
    catFeature.dispatchEvent('focus');
    assert.equal(state.inspectedCompositionChoiceKey, catFeatureKey);
    assert.match(panel().textContent, /Inspecting.*Cat Body — Cat Guard.*Guard from concealment/);
    const catItem = catFeature.parentElement?.parentElement as FakeDomElement;
    const inline = required(catItem, (entry) => (
      entry.className === 'runtime-alternate-form-choice-details-inline'
    ), 'narrow inspected details');
    assert.match(inline.textContent, /Cat Body — Cat Guard.*Guard from concealment/);
    assert.match(catItem.className, /is-inspected/);
  } finally {
    restore();
  }
});

test('alternate-form supplemental sections render owner-provided details, armor mechanics, and notes', () => {
  const { restore } = installFakeDocument();
  try {
    const model = createModel();
    model.alternateForm!.workflow.active!.detail = {
      title: 'Wolf',
      facts: [{ label: 'Evasion bonus', value: '+2' }],
      features: [{ name: 'Pack Hunter', text: 'Help an ally.' }],
    };
    const sections = createAlternateFormSheetSections(model, {
      createSection: (title, ...children) => {
        const section = document.createElement('section');
        section.append(textElement(title), ...children);
        return section;
      },
      createInlineValue: (label, value) => textElement(`${label}:${value}`),
      createFeatureRows: (features: CharacterSheetFeatureSummaryReadModel[]) => textElement(
        features.map((feature) => feature.name).join(','),
      ),
    }) as unknown as FakeDomElement[];
    const text = sections.map((section) => section.textContent).join('|');
    assert.doesNotMatch(text, /Form Attack|Range:Melee|Damage:d8\+2 Physical/);
    assert.match(text, /Form Details|Wolf/);
    const detail = findFakeElement(sections[0], (entry) => (
      entry.className.includes('option-catalog-detail-preview-compact')
    ));
    assert.notEqual(detail, null);
    assert.match(detail!.className, /option-catalog-detail-preview-sheet/);
    required(detail!, (entry) => (
      entry.className.includes('option-catalog-detail-fact')
      && entry.className.includes('runtime-sheet-inline-value')
    ), 'standard Sheet detail row');
    required(detail!, (entry) => (
      entry.className.includes('option-catalog-detail-label')
      && entry.className.includes('runtime-sheet-label')
    ), 'standard Sheet detail label');
    required(detail!, (entry) => (
      entry.className.includes('option-catalog-detail-value')
      && entry.className.includes('runtime-sheet-value')
    ), 'standard Sheet detail value');
    assert.match(text, /Armor Mechanics|Armor Score:3|Damage Thresholds:8 \/ 16/);
    assert.match(text, /Beast Form Notes|Form Rules/);

    const withoutMechanics = createModel();
    withoutMechanics.alternateForm = {
      ...withoutMechanics.alternateForm!,
      attack: null,
      examples: [],
      advantages: [],
      workflow: { ...withoutMechanics.alternateForm!.workflow, active: null },
    };
    const fallback = createAlternateFormSheetSections(withoutMechanics, {
      createSection: (title, ...children) => {
        const section = document.createElement('section');
        section.append(textElement(title), ...children);
        return section;
      },
      createInlineValue: (label, value) => textElement(`${label}:${value}`),
      createFeatureRows: () => textElement('No notes'),
    }) as unknown as FakeDomElement[];
    assert.match(fallback.map((section) => section.textContent).join('|'), /Attack not available|Examples:Not listed|Advantages:None/);
  } finally {
    restore();
  }
});

test('shared form details preserve complete long advantage and feature rules in dialog, Sheet, and active PDF', () => {
  const { restore } = installFakeDocument();
  try {
    const workflow = createWorkflow(true);
    const saved = workflow.forms[0];
    saved.detail = completeDetail();
    workflow.active!.detail = completeDetail();
    const { id: _id, categoryLabel: _category, tier: _tier, detail: _detail, attack: _attack,
      available: _available, unavailableReason: _reason, ...form } = saved;
    const state = createInitialAlternateFormUiState();
    state.activationModeId = 'standard';
    state.draft = {
      formId: saved.id,
      selectorValue: `saved:${saved.id}`,
      form,
      preview: { ...saved, canTransform: true },
      baseline: JSON.stringify(form),
    };
    const actions = {
      readConfiguration,
      close: () => undefined, select: () => undefined, resolveSelection: () => undefined,
      configure: () => undefined, applyConfiguration: () => undefined,
      cancelConfiguration: () => undefined, draftChanged: () => undefined,
      save: () => undefined, transform: () => undefined, requestDelete: () => undefined,
      confirmDelete: () => undefined,
    };
    const dialog = createAlternateFormDialog(
      workflow, state, actions, () => undefined,
    ) as unknown as FakeDomElement;
    assert.match(dialog.textContent, new RegExp(LONG_ADVANTAGE));
    assert.match(dialog.textContent, new RegExp(LONG_FEATURE));

    const model = createModel();
    model.alternateForm!.workflow.active!.detail = completeDetail();
    const portrait = { mimeType: 'image/webp', dataUrl: 'data:image/webp;base64,YQ==', updatedAt: '2026-11-12T00:00:00.000Z' };
    model.alternateForm!.workflow.active!.portrait = portrait;
    const renderers = sheetDetailRenderers();
    const sheet = createAlternateFormSheetSections(model, renderers)[0] as unknown as FakeDomElement;
    assert.match(sheet.textContent, new RegExp(LONG_ADVANTAGE));
    assert.match(sheet.textContent, new RegExp(LONG_FEATURE));

    const print = createAlternateFormActivePrintTarget(model, {
      createPrintPages: (entry, preface) => {
        const panel = document.createElement('section');
        panel.className = 'runtime-sheet-print-playable-page';
        panel.append(...preface, ...createAlternateFormSheetSections(entry, renderers));
        const reference = document.createElement('section');
        reference.className = 'runtime-sheet-print-feature-reference';
        return [panel, reference];
      },
    }) as unknown as FakeDomElement;
    assert.match(print.textContent, new RegExp(LONG_ADVANTAGE));
    assert.match(print.textContent, new RegExp(LONG_FEATURE));
    for (const surface of [sheet, print]) {
      assert.equal(required(surface, entry => entry.tagName === 'img', 'form portrait').getAttribute('src'), portrait.dataUrl);
    }
    for (const surface of [dialog, sheet, print]) {
      assert.doesNotMatch(surface.textContent, /\.\.\./);
    }
  } finally {
    restore();
  }
});

test('active print rendering uses the owner model and blanks shared marks', () => {
  const { restore } = installFakeDocument();
  try {
    const model = createModel();
    const marks: number[] = [];
    const renderers = {
      createPrintPages: (entry: CharacterSheetReadModel, preface: HTMLElement[]) => {
        marks.push(
          entry.resources.hitPoints.marked,
          entry.resources.stress.marked,
          entry.resources.hope.current,
          entry.resources.armorSlots.marked,
        );
        const playable = textElement('Top Sheet');
        playable.className = 'runtime-sheet-print-playable-page';
        playable.append(...preface);
        const reference = textElement('Feature Reference');
        reference.className = 'runtime-sheet-print-feature-reference';
        return [playable, reference];
      },
    };
    marks.length = 0;
    const print = createAlternateFormActivePrintTarget(model, renderers) as unknown as FakeDomElement;
    assert.deepEqual(print.children.map((entry) => entry.className), [
      'runtime-sheet-print-playable-page',
      'runtime-sheet-print-feature-reference',
    ]);
    assert.match(print.textContent, /Shadow Wolf|Silver fur|Top Sheet|Feature Reference/);
    assert.deepEqual(marks, [0, 0, 0, 0]);

    const unavailable = createAlternateFormActivePrintTarget(null, renderers) as unknown as FakeDomElement;
    assert.match(unavailable.textContent, /No alternate form is active/);
  } finally {
    restore();
  }
});

test('saved and new form portraits stay with their editor through upload, replacement, and removal', async t => {
  const { restore } = installFakeDocument();
  const beforeReader = Reflect.get(globalThis, 'FileReader');
  const beforeImage = Reflect.get(globalThis, 'Image');
  let finishRead = () => undefined;
  let output = 'data:image/webp;base64,YQ==';
  class DeferredReader {
    result = 'data:image/png;base64,YQ==';
    onload?: () => void;
    readAsDataURL() { finishRead = () => { this.onload?.(); }; }
  }
  class DecodedImage {
    naturalWidth = 640;
    naturalHeight = 320;
    onload?: () => void;
    set src(_source: string) { this.onload?.(); }
  }
  Reflect.set(globalThis, 'FileReader', DeferredReader);
  Reflect.set(globalThis, 'Image', DecodedImage);
  const create = document.createElement.bind(document);
  t.mock.method(document, 'createElement', (tag: string) => {
    const element = create(tag);
    if (tag === 'canvas') Object.assign(element, {
      getContext: () => ({ drawImage: () => undefined }),
      toDataURL: () => output,
    });
    return element;
  });
  try {
    const workflow = createWorkflow();
    const saved = workflow.forms[0]!;
    const state = createInitialAlternateFormUiState();
    const draft = {
      formId: saved.id, selectorValue: `saved:${saved.id}`, baseline: '',
      form: { templateId: saved.templateId, composition: saved.composition, customization: saved.customization },
      preview: { ...saved, canTransform: true },
    };
    state.draft = draft;
    const calls: string[] = [];
    const noop = () => undefined;
    const render = () => createAlternateFormDialog(workflow, state, {
      readConfiguration, close: noop, select: noop, resolveSelection: noop, configure: noop,
      applyConfiguration: noop, cancelConfiguration: noop, draftChanged: noop, save: () => calls.push('save'),
      transform: () => calls.push('transform'), requestDelete: noop, confirmDelete: noop,
      setPortrait: (_workflow, id, portrait) => calls.push(`${id}:${portrait?.dataUrl}`),
    }, noop) as unknown as FakeDomElement;
    const root = render();
    const input = required(root, entry => entry.tagName === 'input' && entry.type === 'file', 'portrait file input');
    const field = input.parentElement!.parentElement!;
    const add = required(root, entry => entry.textContent === 'Add Portrait', 'add portrait');
    const remove = required(root, entry => entry.textContent === 'Remove Portrait', 'remove portrait');
    remove.click();
    assert.deepEqual(calls, []);
    add.click();
    Reflect.set(field, 'isConnected', true);
    const upload = (mimeType: string) => {
      Reflect.set(input, 'files', [new File(['image'], 'form.png', { type: mimeType })]);
      input.dispatchEvent('change');
    };
    input.dispatchEvent('change');
    upload('text/plain');
    await new Promise(resolve => setImmediate(resolve));
    assert.match(required(field, entry => entry.getAttribute('role') === 'status', 'portrait error').textContent, /Unsupported file type/);
    upload('image/png');
    assert.equal(add.disabled, true);
    input.dispatchEvent('change');
    finishRead();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(calls, [`${saved.id}:data:image/webp;base64,YQ==`]);
    assert.equal(add.disabled, false);

    upload('image/png');
    state.draft = { ...draft, formId: 'another-form' };
    finishRead();
    await new Promise(resolve => setImmediate(resolve));
    state.draft = draft;
    upload('image/png');
    Reflect.set(field, 'isConnected', false);
    finishRead();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls.length, 1);

    state.activationModeId = 'standard';
    state.pendingSelectorValue = 'template:another';
    state.draft = { ...draft, formId: null, baseline: null, selectorValue: 'template:wolf' };
    const uploadDraft = (editor: FakeDomElement) => {
      const file = required(editor, entry => entry.type === 'file', 'new form portrait input');
      Reflect.set(file.parentElement!.parentElement!, 'isConnected', true);
      Reflect.set(file, 'files', [new File(['image'], 'form.png', { type: 'image/png' })]);
      file.dispatchEvent('change');
    };
    const newEditor = render();
    uploadDraft(newEditor);
    const save = required(newEditor, entry => entry.dataset.action === 'save-alternate-form', 'Save');
    const transform = required(newEditor, entry => entry.dataset.action === 'confirm-alternate-form-activation', 'Save & Transform');
    const saveBeforeSwitch = required(newEditor, entry => entry.textContent === 'Save Changes', 'Save Changes');
    assert.equal(save.disabled, true);
    assert.equal(transform.disabled, true);
    assert.equal(saveBeforeSwitch.disabled, true);
    saveBeforeSwitch.click();
    save.click();
    transform.click();
    finishRead();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(save.disabled, false);
    assert.equal(transform.disabled, false);
    assert.equal(saveBeforeSwitch.disabled, false);
    assert.equal(calls.length, 1);
    assert.equal(state.draft.portrait?.dataUrl, output);

    const replacementEditor = render();
    required(replacementEditor, entry => entry.textContent === 'Replace Portrait', 'replace draft portrait');
    output = 'data:image/webp;base64,Yg==';
    uploadDraft(replacementEditor);
    finishRead();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(state.draft.portrait?.dataUrl, output);
    const removalEditor = render();
    required(removalEditor, entry => entry.textContent === 'Remove Portrait', 'remove draft portrait').click();
    assert.equal(state.draft.portrait, undefined);
    assert.equal(calls.length, 1);

    uploadDraft(render());
    state.draft = { ...state.draft };
    finishRead();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(state.draft.portrait, undefined);

  } finally {
    restore();
    if (beforeReader === undefined) Reflect.deleteProperty(globalThis, 'FileReader');
    else Reflect.set(globalThis, 'FileReader', beforeReader);
    if (beforeImage === undefined) Reflect.deleteProperty(globalThis, 'Image');
    else Reflect.set(globalThis, 'Image', beforeImage);
  }
});
