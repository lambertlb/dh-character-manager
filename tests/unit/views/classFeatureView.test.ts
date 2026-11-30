import test from 'node:test';
import assert from 'node:assert/strict';
import { createClassFeatureMessage } from '../../../src/app/views/classFeatureView.ts';
import { setAppInfoControlIconVisibility } from '../../../src/app/views/shared.ts';
import type {
  AppView,
  CharacterSheetAttachedProfileReadModel,
  ClassFeatureAttachedProfileReadModel,
  ClassFeatureModuleDescriptor,
  ClassFeatureProfileSetupState,
  FeatureActionActivationInput,
  FeatureActionIdentity,
  ICharacterSheetManager,
  IClassFeatureManager,
  IEffectsManager,
  INotesManager,
  IProfileNotesState,
} from '../../../src/app/types.ts';
import { FakeDomElement, findFakeElements, installFakeDocument } from '../../support/fakeDom.ts';

const view: AppView = { id: 'class-features', label: 'Companion', title: 'Companion', description: 'Attached modules' };
function reference(id = 'reference-a'): ClassFeatureModuleDescriptor {
  return { id, kind: 'reference', name: `Rules ${id}`, text: 'First rule.\n\nSecond rule <literal>.', sourceOwnership: 'primary',
    sourceLink: { sourceKind: 'classFeature', sourceId: 'arbitrary-source', referenceText: 'Linked rules', externalSectionId: id }, profile: null, runtimeMode: null };
}
function subsystem(): ClassFeatureModuleDescriptor {
  return { ...reference('module-x'), kind: 'subsystemSheet', name: 'Attached entity', text: 'STEP 1: raw setup must not render',
    profile: { profileKind: 'companion', defaultLabel: 'Attached entity', baseValues: {} }, runtimeMode: null,
    sections: [], setupFields: [], setupGuidance: { text: 'STEP 1: raw setup guidance must not render' }, experiences: null, attack: null, stress: null,
    valueCatalogs: [], counterPolicies: [], levelUpOptions: [], trainingAllowance: null };
}
function harness(
  modules: ClassFeatureModuleDescriptor[],
  setup: ClassFeatureProfileSetupState[] = [],
  profiles: ClassFeatureAttachedProfileReadModel[] = [],
  updateProfileCounter: IClassFeatureManager['updateProfileCounter'] = () => null,
) {
  return {
    getStandaloneModuleReadModel: () => structuredClone({ modules }),
    getSetupStates: () => structuredClone(setup),
    getAttachedProfileReadModels: () => structuredClone(profiles),
    updateProfileCounter,
  } satisfies Pick<IClassFeatureManager, 'getStandaloneModuleReadModel' | 'getSetupStates' | 'getAttachedProfileReadModels' | 'updateProfileCounter'>;
}
const elements = (root: HTMLElement, tag: string) => findFakeElements(root as unknown as FakeDomElement, (element) => element.tagName === tag);

function attachedProfileSheet(
  owner: ClassFeatureAttachedProfileReadModel,
): CharacterSheetAttachedProfileReadModel {
  return {
    owner,
    identityFields: [
      { id: 'animal', label: 'Animal Type', inputKind: 'text', value: 'Wolf', required: true, options: [] },
      { id: 'name', label: 'Companion Name', semanticRole: 'identityName', inputKind: 'text', value: 'Pip', required: true, options: [] },
    ],
    scalars: [{ key: 'combat.evasion', label: 'Evasion', value: 12 }],
    attack: null,
    experiences: [],
    experienceGuidance: [],
    training: {
      profileId: owner.profileId,
      active: true,
      sectionId: 'training',
      sectionName: 'Training',
      allowance: 0,
      selectedCount: 0,
      remainingPicks: 0,
      options: [],
    },
    trainingChoices: [],
    features: [],
    actions: [],
  };
}

function attachedProfileOptions(
  model: CharacterSheetAttachedProfileReadModel,
  effectsOwner?: Pick<IEffectsManager, 'activateFeatureAction' | 'endFeatureAction'>,
  notesOwner?: Pick<INotesManager, 'getNotes'>,
) {
  return {
    characterSheetOwner: {
      getAttachedProfileReadModels: () => [structuredClone(model)],
    } satisfies Pick<ICharacterSheetManager, 'getAttachedProfileReadModels'>,
    ...(effectsOwner ? { effectsOwner } : {}),
    ...(notesOwner ? { notesOwner } : {}),
  };
}

function attachedScenario() {
  const module = subsystem();
  module.name = 'Ranger Companion';
  const profile: ClassFeatureAttachedProfileReadModel = {
    profileKind: 'companion', sourceKind: 'subclass', sourceId: 'source-x', setupValues: {}, setupFields: [], counters: [],
    attack: null, valueCatalogs: [], profileId: 'profile-pip', label: 'Owner label', setupComplete: true, available: true, rules: [],
  };
  const setup: ClassFeatureProfileSetupState[] = [{
    externalSectionId: module.id, profileId: profile.profileId, setupComplete: true, profileKind: profile.profileKind,
    sourceKind: profile.sourceKind, sourceId: profile.sourceId, sourceOwnership: 'primary', sectionKind: 'subsystemSheet',
    setupValues: {}, setupFields: [], scalarStepRequests: [],
  }];
  return { module, profile, setup, model: attachedProfileSheet(profile) };
}

test('standalone shell handles no module and renders exact fallback reference text without invented controls', () => {
  const { restore } = installFakeDocument();
  try {
    const empty = createClassFeatureMessage(view, harness([]), null, () => undefined);
    assert.equal(elements(empty, 'select').length, 0);
    const root = createClassFeatureMessage(view, harness([reference()]), null, () => undefined);
    assert.ok(elements(root, 'p').some((element) => element.textContent === reference().text));
    assert.equal(elements(root, 'select').length, 0);
    assert.equal(elements(root, 'input').length, 0);
    assert.equal(elements(root, 'button').length, 1);
    assert.equal(elements(root, 'button')[0]?.attributes.get('aria-haspopup'), 'dialog');
  } finally { restore(); }
});

test('subsystem shell uses explicit section-profile association and excludes setup-step source text', () => {
  const { restore } = installFakeDocument();
  try {
    const setup: ClassFeatureProfileSetupState[] = [{ externalSectionId: 'module-x', profileId: 'different-profile-id', setupComplete: false,
      profileKind: 'companion', sourceKind: 'subclass', sourceId: 'source-x', sourceOwnership: 'primary', sectionKind: 'subsystemSheet',
      setupValues: {}, setupFields: [], scalarStepRequests: [] }];
    const profiles: ClassFeatureAttachedProfileReadModel[] = [{ profileKind: 'companion', sourceKind: 'subclass', sourceId: 'source-x', setupValues: {}, setupFields: [], counters: [], attack: null, valueCatalogs: [], profileId: 'different-profile-id', label: 'Pip', setupComplete: false, available: false,
      rules: [{ id: 'safe-rule', kind: 'rule', name: 'Availability', text: 'Pack-owned useful rule.' },
        { id: 'setup', kind: 'setupStep', name: 'STEP 2', text: 'Hidden setup instruction.' }],
    }];
    const root = createClassFeatureMessage(view, harness([subsystem()], setup, profiles), null, () => undefined);
    assert.match(root.textContent ?? '', /Pip/);
    assert.match(root.textContent ?? '', /Pack-owned useful rule/);
    assert.doesNotMatch(root.textContent ?? '', /STEP|Hidden setup|Setup incomplete|Unavailable/);
    assert.equal(elements(root, 'input').length, 0);
    const missing = createClassFeatureMessage(view, harness([subsystem()]), null, () => undefined);
    assert.equal(elements(missing, 'button').length, 0);
    assert.doesNotMatch(missing.textContent ?? '', /Unavailable|Setup complete|STEP/);
  } finally { restore(); }
});

test('attached sheet discovery uses the explicit module-profile association and renders only owned header facts', () => {
  const { restore } = installFakeDocument();
  try {
    const { module, setup, profile, model } = attachedScenario();
    const root = createClassFeatureMessage(
      view,
      harness([module], setup, [profile]),
      null,
      () => undefined,
      attachedProfileOptions(model),
    );
    const text = root.textContent ?? '';
    const orderedFacts = ['Ranger Companion', 'Companion Name', 'Pip', 'Animal Type', 'Wolf', 'Evasion', '12'];
    const factPositions = orderedFacts.map((fact) => text.indexOf(fact));
    assert.ok(factPositions.every((position) => position >= 0));
    assert.deepEqual(factPositions, [...factPositions].sort((left, right) => left - right));
    assert.doesNotMatch(text, /Armor Score|Hit Points|Damage Threshold|Hope|Agility|Strength|Finesse|Instinct|Presence|Knowledge|Available|Setup complete/);

    const foreign = structuredClone(model);
    foreign.owner.profileId = 'foreign-profile';
    const fallback = createClassFeatureMessage(
      view,
      harness([module], setup, [profile]),
      null,
      () => undefined,
      attachedProfileOptions(foreign),
    );
    assert.equal(elements(fallback, 'button').filter((entry) => entry.attributes.get('role') === 'tab').length, 0);
  } finally { restore(); }
});

test('attached sheet renders directly without internal tabs and projects exact-profile Notes read-only', () => {
  const { restore } = installFakeDocument();
  try {
    const { module, setup, profile, model } = attachedScenario();
    const reads: string[] = [];
    const notes: IProfileNotesState = {
      profileId: profile.profileId,
      description: 'A watchful silver wolf.',
      backgroundAnswers: [], connections: [], sessionNotes: [], freeform: '',
      portrait: { mimeType: 'image/webp', dataUrl: 'data:image/webp;base64,AAAA', updatedAt: 'now' },
    };
    const root = createClassFeatureMessage(
      view,
      harness([module], setup, [profile]),
      null,
      () => undefined,
      attachedProfileOptions(model, undefined, {
        getNotes: (profileId) => {
          reads.push(profileId);
          return structuredClone(notes);
        },
      }),
    );
    const tabs = elements(root, 'button').filter((entry) => entry.attributes.get('role') === 'tab');
    assert.deepEqual(tabs, []);
    assert.doesNotMatch(root.textContent ?? '', /Companion Info/);
    assert.match(root.textContent ?? '', /Ranger Companion.*Pip.*Wolf.*Evasion.*12.*Active Weapon.*Portrait.*Description.*watchful silver wolf/s);
    assert.deepEqual(reads, [profile.profileId]);
    assert.equal(elements(root, 'img')[0]?.attributes.get('src'), notes.portrait?.dataUrl);
  } finally { restore(); }
});

test('attached Sheet wires exact-profile play data and commands through owner-composed models', () => {
  const { restore } = installFakeDocument();
  try {
    const { module, setup, profile, model } = attachedScenario();
    profile.counters = [{
      id: 'stress', label: 'Stress', stateField: 'markedStress', maximumKey: 'resource.max_stress',
      value: 1, maximum: 3, unavailableWhenFull: true, unavailable: false,
    }];
    profile.stress = {
      text: 'Structured Stress guidance.',
      rules: ['Damage marks one Stress.', 'The last Stress makes the companion unavailable.'],
      recoveryRules: ['The next long rest returns the companion with one Stress cleared.', 'Ranger downtime Stress clearing clears the same amount.'],
      damageHandling: 'markStress',
    };
    profile.rules = [{ id: 'overview', kind: 'rules', name: 'Overview', text: 'Unlinked overview must stay hidden.' }];
    model.owner = profile;
    model.experiences = [{
      entry: { id: 'scout', profileId: profile.profileId, modifierKey: 'experience.modifier:scout', name: 'Scout', baseModifier: 2, sourceKind: 'creation', sourceId: 'scout' },
      modifier: { base: 2, bonus: 1, total: 3, contributions: [] },
    }];
    model.experienceGuidance = [{ id: 'experience-rule', kind: 'rules', name: 'Commanding', text: 'Use Spellcast, Hope, and an applicable Companion Experience.' }];
    model.features = [{ id: 'aware', name: 'Aware', text: 'The companion gains an Evasion benefit.', sourceKind: 'subsystem_training', sourceLabel: 'x2' },
      { id: 'comfort', name: 'Creature Comfort', text: 'Once per rest, gain a Hope or clear a Stress.', sourceKind: 'subsystem_training' }];
    model.attack = {
      slot: 'non-slot', id: 'attached-attack', name: 'Moonlit Bite', description: 'Moonlit Bite', trait: '', range: 'Very Close',
      damageDisplay: '4d8 Magic', equipmentDetail: null, damageDie: 'd8', damageType: 'Magic', proficiency: 4,
      guidance: [{ id: 'attack-rule', kind: 'rules', name: 'Attacking', text: 'Use Spellcast and roll damage with current Proficiency.' }],
    };
    model.actions = [{
      sourceKind: 'subsystem_training', sourceId: 'selection:profile-pip:module:comfort:box-1', actionId: 'comfort-action',
      profileId: profile.profileId, featureId: 'comfort', activationLabel: 'Use Creature Comfort', sourceText: 'Choose a benefit.',
      selectionCount: 1, options: [{ id: 'hope', label: 'Hope', sourceText: 'Gain Hope.', enhancements: [], outcomes: [], eligibleTargets: [] }],
      usageLimit: 1, recharge: 'next_rest', effectExpiration: 'manual', spentUses: 0, remainingUses: 1, activeSelections: [],
    }, {
      sourceKind: 'subsystem_training', sourceId: 'selection:foreign:module:comfort:box-1', actionId: 'foreign-action',
      profileId: 'foreign-profile', featureId: 'comfort', activationLabel: 'Foreign action', sourceText: 'Must not render.',
      selectionCount: 0, options: [], usageLimit: null, recharge: null, effectExpiration: 'manual',
      spentUses: 0, remainingUses: null, activeSelections: [],
    }];

    const counterCalls: Array<{ profileId: string; counter: string; value: number }> = [];
    const activated: FeatureActionActivationInput[] = [];
    const ended: FeatureActionIdentity[] = [];
    const owner = harness([module], setup, [profile], (profileId, counter, value) => {
      counterCalls.push({ profileId, counter, value });
      profile.counters[0]!.value = value;
      model.owner.counters[0]!.value = value;
      return null;
    });
    const effectsOwner = {
      activateFeatureAction: (input: FeatureActionActivationInput) => {
        activated.push(structuredClone(input));
        model.actions[0]!.activeSelections = structuredClone(input.selections);
        return { actions: structuredClone(model.actions) };
      },
      endFeatureAction: (input: FeatureActionIdentity) => {
        ended.push(structuredClone(input));
        model.actions[0]!.activeSelections = [];
        return { actions: structuredClone(model.actions) };
      },
    } satisfies Pick<IEffectsManager, 'activateFeatureAction' | 'endFeatureAction'>;
    const root = createClassFeatureMessage(
      view, owner, null, () => undefined, attachedProfileOptions(model, effectsOwner),
    );
    const text = root.textContent ?? '';
    assert.match(text, /Companion Stress.*Damage marks one Stress.*next long rest/s);
    assert.match(text, /Scout.*\+3.*Spellcast, Hope/s);
    assert.match(text, /Aware.*x2.*Evasion benefit/s);
    assert.match(text, /Moonlit Bite.*Very Close.*4d8 Magic.*current Proficiency/s);
    assert.doesNotMatch(text, /Unlinked overview|Foreign action|Must not render/);

    const panel = elements(root, 'div').find((entry) => entry.className.includes('runtime-sheet-paper-panel'))!;
    panel.scrollTop = 240;
    const mark = elements(root, 'button').find((entry) => entry.attributes.get('aria-label') === 'Mark Companion Stress')!;
    mark.focus();
    mark.click();
    assert.deepEqual(counterCalls, [{ profileId: 'profile-pip', counter: 'markedStress', value: 2 }]);
    assert.equal(panel.scrollTop, 240);
    assert.equal((document.activeElement as unknown as FakeDomElement).attributes.get('aria-label'), 'Mark Companion Stress');

    elements(root, 'button').find((entry) => entry.textContent === 'Activate')!.click();
    const option = elements(root, 'input').find((entry) => entry.dataset.featureActionOptionId === 'hope')!;
    option.checked = true;
    option.dispatchEvent('change');
    elements(root, 'button').find((entry) => entry.textContent === 'Apply')!.click();
    assert.deepEqual(activated, [{
      sourceKind: 'subsystem_training', sourceId: 'selection:profile-pip:module:comfort:box-1',
      actionId: 'comfort-action', profileId: 'profile-pip', selections: [{ optionId: 'hope' }],
    }]);
    assert.deepEqual(
      findFakeElements(root as unknown as FakeDomElement, (entry) => entry.dataset.featureActionOptionSelected === 'true')
        .map((entry) => entry.textContent),
      ['Gain Hope.'],
    );
    const end = elements(root, 'button').find((entry) => entry.textContent === 'End Effect')!;
    end.focus();
    end.click();
    assert.deepEqual(ended, [{
      sourceKind: 'subsystem_training', sourceId: 'selection:profile-pip:module:comfort:box-1',
      actionId: 'comfort-action', profileId: 'profile-pip',
    }]);
    assert.equal(panel.scrollTop, 240);
    assert.equal((document.activeElement as unknown as FakeDomElement).textContent, 'Activate');
    assert.equal(
      findFakeElements(root as unknown as FakeDomElement, (entry) => entry.dataset.featureActionOptionSelected === 'true').length,
      0,
    );
  } finally { restore(); }
});

test('module selection stays transient, preserves selector focus and scroll over consecutive choices, and falls back after removal', () => {
  const { restore } = installFakeDocument();
  try {
    const modules = Array.from({ length: 24 }, (_, index) => reference(`reference-${index}`));
    let selection: string | null = null;
    const owner = harness(modules);
    const root = createClassFeatureMessage(view, owner, 'missing-module', (id) => { selection = id; });
    const selector = elements(root, 'select')[0]!;
    assert.equal(selector.attributes.get('aria-label'), 'Class feature module');
    assert.equal(selector.value, 'reference-0');
    assert.equal(selection, 'reference-0');
    selector.focus();
    selector.scrollTop = 320;
    for (const id of ['reference-22', 'reference-23']) {
      selector.value = id;
      selector.dispatchEvent('change');
      assert.equal(selection, id);
      assert.equal(document.activeElement, selector);
      assert.equal(selector.scrollTop, 320);
      assert.match(root.textContent ?? '', new RegExp(`Rules ${id}`));
    }
    selector.value = 'stale-selection';
    selector.dispatchEvent('change');
    assert.equal(selection, 'reference-0');
    modules.splice(0, 1);
    const refreshed = createClassFeatureMessage(view, owner, selection, (id) => { selection = id; });
    assert.equal(elements(refreshed, 'select')[0]!.value, 'reference-1');
    assert.equal(selection, 'reference-1');
    modules.splice(0);
    createClassFeatureMessage(view, owner, selection, (id) => { selection = id; });
    assert.equal(selection, null);
  } finally { restore(); }
});

test('reference details follow shared icon settings', () => {
  const { restore } = installFakeDocument();
  try {
    setAppInfoControlIconVisibility(false);
    const root = createClassFeatureMessage(view, harness([reference()]), null, () => undefined);
    assert.equal(elements(root, 'button')[0]?.hidden, true);
    assert.equal(elements(root, 'button')[0]?.tabIndex, -1);
  } finally { setAppInfoControlIconVisibility(true); restore(); }
});

test('standalone subsystem preserves typed reference sections without inventing profile status or rendering numbered setup guidance', () => {
  const { restore, body } = installFakeDocument();
  Reflect.set(document, 'addEventListener', () => undefined);
  try {
    const module = subsystem();
    assert.equal(module.kind, 'subsystemSheet');
    if (module.kind !== 'subsystemSheet') return;
    module.sections = [
      { id: 'setup', kind: 'setupStep', name: 'STEP 1', text: 'Private setup instructions' },
      { id: 'first', kind: 'rules', name: 'First heading', text: 'First paragraph.' },
      { id: 'second', kind: 'rules', name: 'Second heading', text: 'Second paragraph.' },
    ];
    const root = createClassFeatureMessage(view, harness([module]), null, () => undefined);
    assert.ok(elements(root, 'p').some((element) => element.textContent === 'First heading\n\nFirst paragraph.\n\nSecond heading\n\nSecond paragraph.'));
    assert.doesNotMatch(root.textContent ?? '', /STEP|Setup complete|Unavailable|Private setup/);
    assert.equal(elements(root, 'button').length, 1);
    elements(root, 'button')[0]!.click();
    const popupText = findFakeElements(body, (element) => element.className === 'app-info-panel-body')[0];
    assert.equal(popupText?.textContent, 'First heading\n\nFirst paragraph.\n\nSecond heading\n\nSecond paragraph.');
  } finally { restore(); }
});
