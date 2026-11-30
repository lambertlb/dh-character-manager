import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';

import { updateSettingsSrdHelpControls, createSettingsMessage,updateSettingsCompilerControls } from '../../../src/app/views/settingsView.ts';
import { printAppContent } from '../../../src/app/views/printAppContent.ts';
import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import {
  FakeDomElement,
  findFakeElement,
  findFakeElements,
  installFakeDocument,
} from '../../support/fakeDom.ts';
import type {
  AppManagers,
  AppView,
  CharacterState,
  ISettingsManager,
  PackState,
  CharacterSheetAttachedProfileReadModel,
  CharacterSheetDerivedValueReadModel,
  CharacterSheetReadModel,
  IProfileNotesState,
} from '../../../src/app/types.ts';

const SETTINGS_VIEW: AppView = {
  id: 'settings',
  label: 'Settings',
  title: 'Settings',
  description: 'Manage local pack and character files.',
};

function createPackState(): PackState {
  return {
    status: 'ready',
    activePack: {
      id: 'core',
      name: 'Core',
      version: '1.0.0',
      description: 'Core rules',
      source: { kind: 'file', label: 'core.pack.json' },
      counts: {},
    },
    activePackData: null,
    importedFile: null,
    error: null,
    message: null,
  };
}

function createCharacterState(loaded: boolean): CharacterState {
  return {
    status: loaded ? 'ready' : 'idle',
    source: loaded ? { kind: 'new', label: 'Vesper' } : null,
    error: null,
    message: null,
    document: {
      metadata: {
        name: loaded ? 'Vesper' : '',
        updatedAt: '2026-07-27T00:00:00.000Z',
      },
    },
  } as unknown as CharacterState;
}

interface SettingsViewHarness {
  managers: AppManagers;
  importedCharacters: File[];
  exportedCharacters: number[];
  detailsIconChanges: boolean[];
}

function derivedValue(
  definition: CharacterScalarDefinition<'singleton'>,
  baseValue: number,
  effectiveValue: number,
): CharacterSheetDerivedValueReadModel {
  return {
    label: definition.displayName,
    target: definition.key,
    value: effectiveValue,
    breakdown: {
      key: definition.key,
      profileId: 'primary',
      baseValue,
      effectiveValue,
      contributions: [],
    },
    breakdownLines: [`Base: ${baseValue}`, 'No active contributions.', `Effective: ${effectiveValue}`],
  };
}

function createCharacterSheetReadModel(): CharacterSheetReadModel {
  return {
    identity: {
      characterName: 'Vesper',
      heritage: 'Elf / Highborne',
      className: 'Bard',
      subclassName: 'Troubadour',
      level: 2,
    },
    defenses: {
      evasion: derivedValue(CharacterScalarDefinition.COMBAT_EVASION, 10, 12),
      armorScore: derivedValue(CharacterScalarDefinition.COMBAT_ARMOR_SCORE, 3, 3),
      majorDamageThreshold: derivedValue(CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD, 7, 8),
      severeDamageThreshold: derivedValue(CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD, 15, 16),
    },
    proficiency: derivedValue(CharacterScalarDefinition.COMBAT_PROFICIENCY, 1, 1),
    traits: [],
    resources: {
      hitPoints: {
        marked: 0,
        maximum: 6,
        maximumDetails: derivedValue(CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS, 5, 6),
        readOnly: false,
      },
      stress: {
        marked: 0,
        maximum: 6,
        maximumDetails: derivedValue(CharacterScalarDefinition.RESOURCE_MAX_STRESS, 6, 6),
        readOnly: false,
      },
      hope: {
        current: 2,
        maximum: 6,
        maximumDetails: derivedValue(CharacterScalarDefinition.RESOURCE_MAX_HOPE, 6, 6),
        readOnly: false,
      },
      armorSlots: {
        marked: 0,
        maximum: 0,
        maximumDetails: derivedValue(CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS, 0, 0),
        readOnly: true,
      },
      gold: { goldHandfuls: 1, handfuls: 1, bags: 0, chest: 0 },
    },
    equipment: { activeWeapons: [], activeArmor: null, inventory: [] },
    experiences: [],
    features: {
      hopeFeature: null,
      classFeatures: [],
      subclassFeatures: [],
      heritageFeatures: [],
    },
    warnings: [],
  };
}

function createAttachedProfileReadModel(): CharacterSheetAttachedProfileReadModel {
  const profileId = 'profile-arbitrary';
  return {
    owner: {
      profileId,
      profileKind: 'creature',
      label: 'Moonlit Ally',
      sourceKind: 'subclass',
      sourceId: 'source-arbitrary',
      setupComplete: true,
      setupValues: {},
      setupFields: [],
      counters: [{
        id: 'stress', label: 'Stress', stateField: 'markedStress',
        maximumKey: CharacterScalarDefinition.RESOURCE_MAX_STRESS.key,
        value: 1, maximum: 3, unavailableWhenFull: true, unavailable: false,
      }],
      available: true,
      attack: null,
      experiences: null,
      stress: {
        text: 'Stress guidance.',
        rules: ['Damage marks one Stress.'],
        recoveryRules: ['A long rest clears one Stress.'],
        damageHandling: 'markStress',
      },
      valueCatalogs: [],
      rules: [],
    },
    identityFields: [
      { id: 'name', label: 'Name', semanticRole: 'identityName', inputKind: 'text', required: true, options: [], value: 'Pip' },
      { id: 'kind', label: 'Animal Type', inputKind: 'text', required: true, options: [], value: 'Wolf' },
    ],
    scalars: [{ key: CharacterScalarDefinition.COMBAT_EVASION.key, label: 'Evasion', value: 12 }],
    experiences: [{
      entry: {
        id: 'scout', profileId, modifierKey: 'experience.modifier:scout',
        name: 'Scout', baseModifier: 2, sourceKind: 'creation', sourceId: 'scout',
      },
      modifier: { base: 2, bonus: 1, total: 3, contributions: [] },
    }],
    experienceGuidance: [{
      id: 'experience-rule', kind: 'rules', name: 'Commanding',
      text: 'Use an applicable Experience.',
    }],
    training: {
      profileId, active: true, sectionId: 'training', sectionName: 'Training',
      allowance: 2, selectedCount: 2, remainingPicks: 0, options: [],
    },
    trainingChoices: [],
    features: [{
      id: 'aware', name: 'Aware', text: 'Gain an Evasion benefit.',
      sourceKind: 'subsystem_training', sourceLabel: 'x2',
    }],
    attack: {
      slot: 'non-slot', id: 'attached-attack', name: 'Moonlit Bite',
      description: 'Moonlit Bite', trait: '', range: 'Very Close',
      damageDisplay: '4d8 Magic', equipmentDetail: null, damageDie: 'd8',
      damageType: 'Magic', proficiency: 4,
      guidance: [{
        id: 'attack-rule', kind: 'rules', name: 'Attacking',
        text: 'Roll damage with current Proficiency.',
      }],
    },
    actions: [{
      sourceKind: 'subsystem_training', sourceId: 'selection-arbitrary',
      actionId: 'comfort', profileId, featureId: 'aware',
      activationLabel: 'Use Feature', sourceText: 'Choose a benefit.',
      selectionCount: 0, options: [], usageLimit: 1, recharge: 'next_rest',
      effectExpiration: 'manual', spentUses: 0, remainingUses: 1, activeSelections: [],
    }],
  };
}

function createHarness(loaded = true, activeForm = false): SettingsViewHarness {
  const pack = createPackState();
  const character = createCharacterState(loaded);
  const importedCharacters: File[] = [];
  const exportedCharacters: number[] = [];
  const detailsIconChanges: boolean[] = [];
  let showDetailsIcons = false;
  const activeFormModel = createCharacterSheetReadModel();
  activeFormModel.alternateForm = activeForm ? {
    workflow: {
      moduleId: 'forms', actionLabel: 'Beast Form',
      sourceLink: { sourceKind: 'classFeature', sourceId: 'beastform' },
      options: [], activationModes: [], forms: [],
      active: {
        formId: 'wolf', label: 'Shadow Wolf', detail: null, traits: [], evasion: 12,
        attack: null, advantages: [], examples: [], features: [], capabilities: [], reminders: [],
        referenceText: 'Form rules.',
      },
    },
    attack: null, advantages: [], examples: [], notes: [],
    capabilities: {
      weaponAttacksAvailable: false, domainCardSpellActionsAvailable: false,
      equippedArmorIdentityVisible: false, inventorySummaryVisible: false,
      primaryArmorMechanicsRetained: true,
    },
  } : null;
  const settingsManager = {
    getSnapshot: () => ({ pack, character, compiler:{status:'idle',message:null},srdMarkdown:{documents:[]} }),
    getAiHelpDownloads:()=>[],
    launchCompiler:()=>undefined,cancelCompiler:()=>undefined,subscribeCompilerState:()=>()=>{},
    getPdfExportReadiness: () => ({
      characterSheet: loaded
        ? { available: true }
        : { available: false, reason: 'Create or import a character before exporting a character sheet PDF.' },
      activeAlternateForm: activeForm
        ? { available: true }
        : { available: false, reason: 'Transform before exporting an active form PDF.' },
    }),
    canEnterNewCharacterName: () => true,
    canCreateNewCharacter: (name: string) => name.trim().length > 0,
    createNewCharacter: () => undefined,
    importPackFromFile: async () => undefined,
    importCharacterFromFile: async (file: File) => {
      importedCharacters.push(file);
    },
    exportCurrentCharacter: () => {
      exportedCharacters.push(1);
      return { fileName: 'vesper.json', content: '{"schemaVersion":1}' };
    },
    getApplicationPreferences: () => ({ showDetailsIcons }),
    setShowDetailsIcons: (value: boolean) => {
      showDetailsIcons = value;
      detailsIconChanges.push(value);
      return { showDetailsIcons };
    },
  } as unknown as ISettingsManager;

  const managers = {
    effectsManager: { getFeatureActionsReadModel: () => ({ actions: [] }) },
    settingsManager,
    characterSheetManager: {
      getReadModel: () => createCharacterSheetReadModel(),
      getPrimaryReadModel: () => createCharacterSheetReadModel(),
      getActiveAlternateFormReadModel: () => activeForm ? activeFormModel : null,
      getAttachedProfileReadModels: () => [],
    },
    domainCardsManager: {
      getLoadoutCards: () => [],
    },
    characterManager: {
      getSnapshot: () => character,
      getPlayState: () => ({ profiles: [{ id: 'primary', kind: 'character' }] }),
    },
    classManager: {
      getSnapshot: () => ({
        primary: { slot: 'primary', source: 'base' },
        secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
      }),
    },
    heritageManager: {
      getSnapshot: () => ({ selectedAncestryFeatureIds: [] }),
      getSelectedAncestryIds: () => [],
      getSelectedCommunityId: () => null,
    },
    levelingManager: {
      getSnapshot: () => ({ level: 2 }),
    },
    notesManager: {
      getNotes: (profileId: string) => ({
        profileId,
        description: '',
        backgroundAnswers: [],
        connections: [],
        sessionNotes: [],
        freeform: '',
        portrait: null,
      }),
    },
    packManager: {
      getClassPackReadModel: () => ({ classes: [] }),
      getHeritagePackReadModel: () => ({ ancestries: [], communities: [] }),
    },
  } as unknown as AppManagers;

  return { managers, importedCharacters, exportedCharacters, detailsIconChanges };
}

function findButton(root: FakeDomElement, text: string): FakeDomElement {
  const button = findFakeElement(
    root,
    (entry) => entry.tagName === 'button' && entry.textContent === text,
  );
  assert.notEqual(button, null, `Expected ${text} button`);
  return button as FakeDomElement;
}

test('Settings view exposes PDF export only for a loaded current character', () => {
  const { restore } = installFakeDocument();

  try {
    const loaded = createSettingsMessage(
      SETTINGS_VIEW,
      createHarness(true).managers,
      '',
      () => undefined,
    ) as unknown as FakeDomElement;
    const empty = createSettingsMessage(
      SETTINGS_VIEW,
      createHarness(false).managers,
      '',
      () => undefined,
    ) as unknown as FakeDomElement;

    assert.equal(findButton(loaded, 'Export Character Sheet PDF').disabled, false);
    assert.equal(findFakeElement(loaded, (entry) => entry.textContent === 'Export Beastform PDF'), null);
    assert.equal(findButton(empty, 'Export Character Sheet PDF').disabled, true);
    assert.match(findButton(empty, 'Export Character Sheet PDF').title, /Create or import a character/);
  } finally {
    restore();
  }
});

test('Settings exposes one character-sheet PDF action and appends the owner-backed active form after normal pages', () => {
  const { restore, body } = installFakeDocument();
  const previousWindow = Reflect.get(globalThis, 'window');
  const previousPrint = Reflect.get(globalThis, 'print');
  let printCalls = 0;
  Reflect.set(globalThis, 'window', {
    addEventListener: () => undefined, removeEventListener: () => undefined,
    setTimeout: () => 1, clearTimeout: () => undefined,
  });
  Reflect.set(globalThis, 'print', () => { printCalls += 1; });
  try {
    const harness = createHarness(true, true);
    const root = createSettingsMessage(
      SETTINGS_VIEW, harness.managers, '', () => undefined,
    ) as unknown as FakeDomElement;
    const pdfActions = findFakeElements(root, (entry) => (
      entry.tagName === 'button' && /Export .*PDF/u.test(entry.textContent)
    ));
    assert.deepEqual(pdfActions.map((entry) => entry.textContent), ['Export Character Sheet PDF']);
    assert.equal(findFakeElement(root, (entry) => entry.textContent === 'Export Beastform PDF'), null);
    assert.equal(findFakeElement(root, (entry) => entry.textContent === 'Export Active Form PDF'), null);

    const activeBefore = structuredClone(
      harness.managers.characterSheetManager.getActiveAlternateFormReadModel(),
    );
    const characterBefore = structuredClone(harness.managers.settingsManager.getSnapshot().character);
    findButton(root, 'Export Character Sheet PDF').click();
    assert.equal(printCalls, 1);
    const target = findFakeElement(body, (entry) => (
      entry.attributes.get('aria-label') === 'Printable character sheet'
    ));
    assert.notEqual(target, null);
    assert.match(target?.textContent ?? '', /Shadow Wolf/);
    assert.deepEqual(
      target?.children.slice(0, 3).map((entry) => entry.className),
      [
        'runtime-sheet-print-playable-page',
        'runtime-sheet-print-feature-reference',
        'runtime-character-info-print-reference',
      ],
    );
    assert.match(target?.children[3]?.className ?? '', /runtime-alternate-form-print-target/u);
    assert.deepEqual(
      harness.managers.characterSheetManager.getActiveAlternateFormReadModel(),
      activeBefore,
    );
    assert.deepEqual(harness.managers.settingsManager.getSnapshot().character, characterBefore);
    assert.doesNotMatch(target?.textContent ?? '', /Export Beastform PDF|Export Active Form PDF|Export Character Sheet PDF/);
  } finally {
    restore();
    typeof previousWindow === 'undefined' ? Reflect.deleteProperty(globalThis, 'window') : Reflect.set(globalThis, 'window', previousWindow);
    typeof previousPrint === 'undefined' ? Reflect.deleteProperty(globalThis, 'print') : Reflect.set(globalThis, 'print', previousPrint);
  }
});

test('Settings view reflects Show details icons and routes changes to SettingsManager', () => {
  const { restore } = installFakeDocument();
  const harness = createHarness();
  let renders = 0;

  try {
    const root = createSettingsMessage(
      SETTINGS_VIEW,
      harness.managers,
      '',
      () => undefined,
      () => { renders += 1; },
    ) as unknown as FakeDomElement;
    const checkbox = findFakeElement(
      root,
      (entry) => entry.tagName === 'input' && entry.type === 'checkbox',
    );

    assert.notEqual(checkbox, null);
    assert.equal(checkbox?.checked, false);
    assert.match(root.textContent, /Show details icons/);

    if (checkbox) {
      checkbox.checked = true;
      checkbox.dispatchEvent('change');
    }
    assert.deepEqual(harness.detailsIconChanges, [true]);
    assert.equal(renders, 1);
  } finally {
    restore();
  }
});

test('Settings view routes JSON import and export through SettingsManager', async () => {
  const harness = createHarness();
  const { restore } = installFakeDocument();
  const previousWindow = Reflect.get(globalThis, 'window');
  const previousCreateObjectUrl = URL.createObjectURL;
  const previousRevokeObjectUrl = URL.revokeObjectURL;
  let downloadedBlob: Blob | null = null;
  let revokedUrl = '';

  Reflect.set(URL, 'createObjectURL', (blob: Blob) => {
    downloadedBlob = blob;
    return 'blob:character-export';
  });
  Reflect.set(URL, 'revokeObjectURL', (url: string) => {
    revokedUrl = url;
  });
  Reflect.set(globalThis, 'window', {
    setTimeout: (handler: () => void) => {
      handler();
      return 1;
    },
  });

  try {
    const root = createSettingsMessage(
      SETTINGS_VIEW,
      harness.managers,
      '',
      () => undefined,
    ) as unknown as FakeDomElement;
    const importInput = findFakeElements(
      root,
      (entry) => entry.tagName === 'input' && entry.type === 'file',
    )[0];
    assert.notEqual(importInput, null);
    const characterFile = new File(['{}'], 'vesper.json', { type: 'application/json' });
    Object.assign(importInput as FakeDomElement, { files: [characterFile] });
    (importInput as FakeDomElement).dispatchEvent('change');
    await Promise.resolve();

    findButton(root, 'Export Current Character').click();

    assert.deepEqual(harness.importedCharacters, [characterFile]);
    assert.deepEqual(harness.exportedCharacters, [1]);
    assert.equal(downloadedBlob?.type, 'application/json');
    assert.equal(await downloadedBlob?.text(), '{"schemaVersion":1}');
    assert.equal(revokedUrl, 'blob:character-export');
  } finally {
    restore();
    Reflect.set(URL, 'createObjectURL', previousCreateObjectUrl);
    Reflect.set(URL, 'revokeObjectURL', previousRevokeObjectUrl);
    if (typeof previousWindow === 'undefined') {
      Reflect.deleteProperty(globalThis, 'window');
    } else {
      Reflect.set(globalThis, 'window', previousWindow);
    }
  }
});

test('Settings PDF action keeps its isolated print target until afterprint', () => {
  const harness = createHarness();
  const { restore, body } = installFakeDocument();
  const previousWindow = Reflect.get(globalThis, 'window');
  const previousPrint = Reflect.get(globalThis, 'print');
  const listeners = new Map<string, (() => void)[]>();
  let printCalls = 0;
  document.title = 'Application title';

  Reflect.set(globalThis, 'window', {
    addEventListener: (name: string, handler: () => void) => {
      listeners.set(name, [...(listeners.get(name) ?? []), handler]);
    },
    removeEventListener: (name: string, handler: () => void) => {
      listeners.set(name, (listeners.get(name) ?? []).filter((entry) => entry !== handler));
    },
    setTimeout: () => 1,
    clearTimeout: () => undefined,
  });
  Reflect.set(globalThis, 'print', () => {
    printCalls += 1;
    assert.equal(document.title, 'Vesper');
  });

  try {
    const root = createSettingsMessage(
      SETTINGS_VIEW,
      harness.managers,
      '',
      () => undefined,
    ) as unknown as FakeDomElement;
    findButton(root, 'Export Character Sheet PDF').click();

    assert.equal(printCalls, 1);
    assert.equal(
      findFakeElements(body, (entry) => entry.className === 'settings-print-target').length,
      1,
    );
    for (const handler of listeners.get('afterprint') ?? []) {
      handler();
    }
    assert.equal(
      findFakeElements(body, (entry) => entry.className === 'settings-print-target').length,
      0,
    );
  } finally {
    restore();
    if (typeof previousWindow === 'undefined') {
      Reflect.deleteProperty(globalThis, 'window');
    } else {
      Reflect.set(globalThis, 'window', previousWindow);
    }
    if (typeof previousPrint === 'undefined') {
      Reflect.deleteProperty(globalThis, 'print');
    } else {
      Reflect.set(globalThis, 'print', previousPrint);
    }
  }
});

test('character PDF export orders normal, active-form, and read-only attached-profile pages', () => {
  const baselineHarness = createHarness();
  const { restore, body } = installFakeDocument();
  const previousWindow = Reflect.get(globalThis, 'window');
  const previousPrint = Reflect.get(globalThis, 'print');
  const listeners = new Map<string, (() => void)[]>();
  let printCalls = 0;
  Reflect.set(globalThis, 'window', {
    addEventListener: (name: string, handler: () => void) => {
      listeners.set(name, [...(listeners.get(name) ?? []), handler]);
    },
    removeEventListener: (name: string, handler: () => void) => {
      listeners.set(name, (listeners.get(name) ?? []).filter((entry) => entry !== handler));
    },
    setTimeout: () => 1,
    clearTimeout: () => undefined,
  });
  Reflect.set(globalThis, 'print', () => { printCalls += 1; });

  try {
    const root = createSettingsMessage(
      SETTINGS_VIEW,
      baselineHarness.managers,
      '',
      () => undefined,
    ) as unknown as FakeDomElement;
    assert.equal(findFakeElement(root, (entry) => /Companion PDF/u.test(entry.textContent)), null);
    findButton(root, 'Export Character Sheet PDF').click();
    const baseline = findFakeElement(
      body,
      (entry) => entry.attributes.get('aria-label') === 'Printable character sheet',
    ) as FakeDomElement;
    const baselinePages = baseline.children.map((entry) => entry.className);
    const baselineContent = baseline.children.map((entry) => entry.textContent);
    assert.deepEqual(baselinePages, [
      'runtime-sheet-print-playable-page',
      'runtime-sheet-print-feature-reference',
      'runtime-character-info-print-reference',
    ]);
    for (const handler of listeners.get('afterprint') ?? []) handler();

    const attached = createAttachedProfileReadModel();
    const notes: IProfileNotesState = {
      profileId: attached.owner.profileId,
      description: 'A watchful silver wolf.',
      backgroundAnswers: [], connections: [], sessionNotes: [], freeform: '',
      portrait: { mimeType: 'image/webp', dataUrl: 'data:image/webp;base64,AAAA', updatedAt: 'now' },
    };
    const attachedBefore = structuredClone(attached);
    const notesBefore = structuredClone(notes);
    const harness = createHarness(true, true);
    const activeBefore = structuredClone(
      harness.managers.characterSheetManager.getActiveAlternateFormReadModel(),
    );
    Object.assign(harness.managers.characterSheetManager, {
      getAttachedProfileReadModels: () => [attached],
    });
    Object.assign(harness.managers.notesManager, {
      getNotes: (profileId: string) => {
        if (profileId === attached.owner.profileId) return notes;
        assert.equal(profileId, 'primary');
        return {
          profileId,
          description: '',
          backgroundAnswers: [], connections: [], sessionNotes: [], freeform: '', portrait: null,
        } satisfies IProfileNotesState;
      },
    });

    const unifiedRoot = createSettingsMessage(
      SETTINGS_VIEW,
      harness.managers,
      '',
      () => undefined,
    ) as unknown as FakeDomElement;
    findButton(unifiedRoot, 'Export Character Sheet PDF').click();
    const target = findFakeElement(
      body,
      (entry) => entry.attributes.get('aria-label') === 'Printable character sheet',
    ) as FakeDomElement;
    assert.deepEqual(target.children.slice(0, baselinePages.length).map((entry) => entry.className), baselinePages);
    assert.deepEqual(target.children.slice(0, baselinePages.length).map((entry) => entry.textContent), baselineContent);
    assert.match(
      target.children.slice(baselinePages.length, -1).map((entry) => entry.textContent).join(' '),
      /Shadow Wolf/u,
    );
    assert.equal(
      target.children.filter((entry) => entry.className === 'runtime-attached-profile-print-page').length,
      1,
    );
    const page = target.children.at(-1) as FakeDomElement;
    assert.match(
      page.textContent,
      /Moonlit Ally.*Name.*Pip.*Animal Type.*Wolf.*Evasion.*12.*Companion Stress.*Damage marks one Stress.*long rest.*Companion Experience.*Scout.*\+3.*applicable Experience.*Companion Features.*Aware.*x2.*Active Weapon.*Moonlit Bite.*4d8 Magic.*current Proficiency.*Portrait.*Description.*watchful silver wolf/s,
    );
    assert.equal(
      findFakeElements(page, (entry) => ['button', 'input', 'select', 'textarea'].includes(entry.tagName)).length,
      0,
    );
    assert.equal(findFakeElements(page, (entry) => entry.attributes.get('role') === 'tab').length, 0);
    assert.equal(findFakeElements(page, (entry) => entry.className.includes('app-info-control')).length, 0);
    assert.doesNotMatch(page.textContent, /Activate|End Effect|Quick Actions|Export/u);
    assert.equal(findFakeElements(page, (entry) => entry.tagName === 'img')[0]?.attributes.get('src'), notes.portrait?.dataUrl);
    assert.deepEqual(attached, attachedBefore);
    assert.deepEqual(notes, notesBefore);
    assert.deepEqual(
      harness.managers.characterSheetManager.getActiveAlternateFormReadModel(),
      activeBefore,
    );
    assert.equal(printCalls, 2);
  } finally {
    restore();
    typeof previousWindow === 'undefined' ? Reflect.deleteProperty(globalThis, 'window') : Reflect.set(globalThis, 'window', previousWindow);
    typeof previousPrint === 'undefined' ? Reflect.deleteProperty(globalThis, 'print') : Reflect.set(globalThis, 'print', previousPrint);
  }
});

test('Settings actions cover name creation, character import empty guards, and loading/empty summaries', async () => {
  const { restore } = installFakeDocument();
  const harness = createHarness(false);
  const calls: string[] = [];
  const initialSnapshot = harness.managers.settingsManager.getSnapshot();
  initialSnapshot.pack.activePack = null;
  Object.assign(harness.managers.settingsManager, { getSnapshot: () => initialSnapshot });
  Object.assign(harness.managers.settingsManager, {
    canEnterNewCharacterName: () => false,
    canCreateNewCharacter: (name: string) => name === 'Ready',
    createNewCharacter: (name: string) => calls.push(`create:${name}`),
    importPackFromFile: async (file: File) => { calls.push(`pack:${file.name}`); },
  });
  try {
    const empty = createSettingsMessage(SETTINGS_VIEW, harness.managers, '', (value) => calls.push(`name:${value}`)) as unknown as FakeDomElement;
    assert.match(empty.textContent, /No pack loaded/);
    const emptyName = findFakeElement(empty, (entry) => entry.placeholder === 'Enter character name')!;
    assert.equal(emptyName.disabled, true);
    assert.equal(findButton(empty, 'Import rules').disabled, false);
    assert.equal(findButton(empty, 'Export App Help').disabled, false);
    for (const label of ['New Character', 'Import Character JSON', 'Export Current Character', 'Export Character Sheet PDF']) {
      assert.equal(findButton(empty, label).disabled, true, label);
    }

    initialSnapshot.pack.activePack = createPackState().activePack;
    Object.assign(harness.managers.settingsManager, { canEnterNewCharacterName: () => true });
    const root = createSettingsMessage(SETTINGS_VIEW, harness.managers, '', (value) => calls.push(`name:${value}`)) as unknown as FakeDomElement;
    assert.equal(findButton(root, 'Import Character JSON').disabled, false);
    assert.equal(findButton(root, 'Export Current Character').disabled, false);
    const name = findFakeElement(root, (entry) => entry.placeholder === 'Enter character name')!;
    assert.equal(name.disabled, false);
    assert.equal(findButton(root, 'New Character').disabled, true);
    name.value = 'Ready'; name.dispatchEvent('input');
    findButton(root, 'New Character').click();
    const fileInputs = findFakeElements(root, (entry) => entry.tagName === 'input' && entry.type === 'file');
    fileInputs[0]!.dispatchEvent('change');
    Object.assign(fileInputs[0]!, { files: [new File(['{}'], 'character.json', { type: 'application/json' })] });
    fileInputs[0]!.dispatchEvent('change');
    await Promise.resolve(); await Promise.resolve();
    findButton(root, 'Export Character Sheet PDF').click();
    assert.ok(calls.includes('name:Ready'));
    assert.ok(calls.includes('create:Ready'));

    const snapshot = harness.managers.settingsManager.getSnapshot();
    snapshot.pack.status = 'loading'; snapshot.pack.activePack = null;
    snapshot.character.status = 'loading';
    Object.assign(harness.managers.settingsManager, { getSnapshot: () => snapshot });
    const loading = createSettingsMessage(SETTINGS_VIEW, harness.managers, '', () => undefined) as unknown as FakeDomElement;
    assert.match(loading.textContent, /Importing Character/s);
  } finally { restore(); }
});

test('Settings print cleanup supports media completion, missing print, and thrown print implementations', () => {
  const { restore, body } = installFakeDocument();
  const harness = createHarness(true);
  const previousWindow = Reflect.get(globalThis, 'window');
  const previousPrint = Reflect.get(globalThis, 'print');
  let mediaHandler: ((event: { matches: boolean }) => void) | undefined;
  Reflect.set(globalThis, 'window', {
    addEventListener: () => undefined, removeEventListener: () => undefined,
    matchMedia: () => ({ addEventListener: (_name: string, handler: (event: { matches: boolean }) => void) => { mediaHandler = handler; }, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined }),
    setTimeout: () => 1, clearTimeout: () => undefined,
  });
  try {
    Reflect.deleteProperty(globalThis, 'print');
    findButton(createSettingsMessage(SETTINGS_VIEW, harness.managers, '', () => undefined) as unknown as FakeDomElement, 'Export Character Sheet PDF').click();
    assert.equal(findFakeElements(body, (entry) => entry.className === 'settings-print-target').length, 0);

    Reflect.set(globalThis, 'print', () => undefined);
    findButton(createSettingsMessage(SETTINGS_VIEW, harness.managers, '', () => undefined) as unknown as FakeDomElement, 'Export Character Sheet PDF').click();
    mediaHandler?.({ matches: true }); mediaHandler?.({ matches: false });
    assert.equal(findFakeElements(body, (entry) => entry.className === 'settings-print-target').length, 0);

    Reflect.set(globalThis, 'print', () => { throw new Error('print failed'); });
    assert.throws(() => findButton(createSettingsMessage(SETTINGS_VIEW, harness.managers, '', () => undefined) as unknown as FakeDomElement, 'Export Character Sheet PDF').click(), /print failed/);
  } finally {
    restore();
    typeof previousWindow === 'undefined' ? Reflect.deleteProperty(globalThis, 'window') : Reflect.set(globalThis, 'window', previousWindow);
    typeof previousPrint === 'undefined' ? Reflect.deleteProperty(globalThis, 'print') : Reflect.set(globalThis, 'print', previousPrint);
  }
});


test('Settings compiler controls delegate commands and target status updates without replacing unrelated inputs',()=>{
  const dom=installFakeDocument();const harness=createHarness(false);const calls:string[]=[];
  Object.assign(harness.managers.settingsManager,{launchCompiler:()=>calls.push('launch')});
  try{
    const view=createSettingsMessage(SETTINGS_VIEW,harness.managers,'Typed name',()=>{}) as unknown as FakeDomElement;
    dom.body.append(view);
    const open=findFakeElement(view,node=>node.dataset.action==='compiler-open')!;assert.equal(open.textContent,'Import rules');
    assert.equal(findFakeElement(view,node=>node.tagName==='button'&&node.textContent==='Cancel request'),null);
    open.click();assert.deepEqual(calls,['launch']);
    const input=findFakeElement(view,node=>node.tagName==='input'&&node.type==='text')!;assert.ok(input);input.value='Uncommitted text';input.focus();view.scrollTop=73;
    updateSettingsCompilerControls(view as unknown as HTMLElement,{status:'verifying',message:'Checking candidate'});
    assert.equal(open.disabled,true);assert.equal(document.activeElement,input);assert.equal(input.value,'Uncommitted text');assert.equal(view.scrollTop,73);
    const status=findFakeElement(view,node=>node.dataset.action==='compiler-status')!;
    assert.equal(status.getAttribute('role'),'status');
    updateSettingsCompilerControls(view as unknown as HTMLElement,{status:'error',message:'Allow popups'});
    assert.equal(status.textContent,'Allow popups');
    updateSettingsCompilerControls(view as unknown as HTMLElement,{status:'cancelled',message:'Close that window manually.'});
    assert.equal(status.textContent,'Close that window manually.');
    assert.equal(open.disabled,false);open.click();assert.deepEqual(calls,['launch','launch']);
  }finally{dom.restore();}
});


test('Settings always exports the owner-provided app guide and reads live SRD files on each click', async t => {
  const dom=installFakeDocument(),f=createHarness();const previous=Reflect.get(globalThis,'window');
  const blobs:Blob[]=[],revoked:string[]=[],links:HTMLAnchorElement[]=[];
  Reflect.set(globalThis,'window',{setTimeout:(callback:()=>void)=>{callback();return 1;}});
  t.mock.method(URL,'createObjectURL',value=>{blobs.push(value);return 'blob:help-'+blobs.length;});
  t.mock.method(URL,'revokeObjectURL',value=>revoked.push(value));
  const create=document.createElement.bind(document);
  t.mock.method(document,'createElement',tag=>{
    const node=create(tag);
    if(tag==='a')t.mock.method(node,'click',()=>links.push(node as HTMLAnchorElement));
    return node;
  });
  const snapshot=f.managers.settingsManager.getSnapshot();
  const pack=snapshot.pack.activePack;
  snapshot.pack.activePack=null;
  const guide={fileName:'DH_APP_HELP.md',content:'# Guide\n'};
  const srd={fileName:'DH_SRD_HELP.md',content:'# Exact 😀\r\n'};
  let downloads=[guide];
  Object.assign(f.managers.settingsManager,{getSnapshot:()=>snapshot,getAiHelpDownloads:()=>downloads});
  try {
    const root=createSettingsMessage(SETTINGS_VIEW,f.managers,'',()=>{}) as unknown as FakeDomElement;
    assert.match(root.textContent,/Get started.*Import rules.*Import sources.*AI assistant/s);
    const download=findButton(root,'Export App Help');
    const rules=findButton(root,'Export SRD help');
    assert.equal(download.disabled,false);
    assert.equal(rules.disabled,true);
    rules.click();
    assert.equal(links.length,0);

    snapshot.pack.activePack=pack;
    const srd2={fileName:'DH_SRD_HELP_2.md',content:'# Other'};
    downloads=[guide,srd,srd2];
    updateSettingsSrdHelpControls(root as unknown as HTMLElement,f.managers.settingsManager);
    assert.equal(rules.disabled,false);
    rules.click();
    findButton(root,'Export DH_SRD_HELP_2.md').click();
    download.click();
    assert.deepEqual(links.map(link=>link.download),[srd.fileName,srd2.fileName,guide.fileName]);

    downloads=[guide];
    updateSettingsSrdHelpControls(root as unknown as HTMLElement,f.managers.settingsManager);
    assert.equal(rules.disabled,true);
    assert.equal(findFakeElement(root,node=>node.textContent==='Export DH_SRD_HELP_2.md'),null);
    const reopened=createSettingsMessage(SETTINGS_VIEW,f.managers,'',()=>{}) as unknown as FakeDomElement;
    assert.match(reopened.textContent,/Get started.*App help.*Rules help.*DH_SRD_HELP\.md.*game rules.*Character Selection/s);
    assert.match(reopened.textContent,/Reimport rules to export SRD help\./);
    findButton(reopened,'Export App Help').click();
    assert.deepEqual(await Promise.all(blobs.map(blob=>blob.text())),[srd.content,srd2.content,guide.content,guide.content]);
    assert.ok(blobs.every(blob=>blob.type==='text/markdown;charset=utf-8'));
    assert.deepEqual(revoked,blobs.map((_,index)=>'blob:help-'+(index+1)));
  } finally {
    dom.restore();
    if(previous===undefined)Reflect.deleteProperty(globalThis,'window');else Reflect.set(globalThis,'window',previous);
  }
});

test('Settings cutover removes only manual pack-file controls while retaining character files and Import rules',()=>{
 const dom=installFakeDocument(),harness=createHarness(false);try{
  const view=createSettingsMessage(SETTINGS_VIEW,harness.managers,'',()=>{}) as unknown as FakeDomElement;
  assert.equal(findFakeElement(view,node=>node.tagName==='button'&&node.textContent==='Import Pack from File'),null);assert.doesNotMatch(view.textContent,/local (?:JSON|pack) file/i);
  assert.ok(findFakeElement(view,node=>node.tagName==='button'&&node.textContent==='Import Character JSON'));
  assert.ok(findFakeElement(view,node=>node.dataset.action==='compiler-open'&&node.textContent==='Import rules'));
 }finally{dom.restore();}
});


function setPrintTestGlobal(t: TestContext, name: string, value: unknown): void {
  const previous = Reflect.get(globalThis, name);
  Reflect.set(globalThis, name, value);
  t.after(() => {
    if (typeof previous === 'undefined') Reflect.deleteProperty(globalThis, name);
    else Reflect.set(globalThis, name, previous);
  });
}

test('print command uses an optional PDF title and restores it on every completion path', t => {
  const dom = installFakeDocument();
  const listeners = new Map<string, Set<() => void>>();
  const timers: Array<() => void> = [];
  let media: ((event: { matches: boolean }) => void) | undefined;
  setPrintTestGlobal(t, 'window', {
    addEventListener: (name: string, handler: () => void) => { const entries = listeners.get(name) ?? new Set(); entries.add(handler); listeners.set(name, entries); },
    removeEventListener: (name: string, handler: () => void) => listeners.get(name)?.delete(handler),
    matchMedia: () => ({ addEventListener: (_name: string, handler: typeof media) => { media = handler; }, removeEventListener: () => undefined }),
    setTimeout: (callback: () => void) => { timers.push(callback); return timers.length; }, clearTimeout: () => undefined,
  });
  try {
    document.title = 'Original application title';
    setPrintTestGlobal(t, 'print', () => assert.equal(document.title, 'Vesper Moon'));
    for (const completion of ['afterprint', 'media', 'fallback']) {
      printAppContent(document.createElement('section'), 'Vesper Moon');
      assert.equal(document.title, 'Vesper Moon');
      if (completion === 'afterprint') [...listeners.get('afterprint') ?? []].forEach(handler => handler());
      if (completion === 'media') { media?.({ matches: true }); assert.equal(document.title, 'Vesper Moon'); media?.({ matches: false }); }
      if (completion === 'fallback') timers.at(-1)?.();
      assert.equal(document.title, 'Original application title');
      assert.equal(dom.body.children.length, 0);
    }
    Reflect.deleteProperty(globalThis, 'print');
    printAppContent(document.createElement('section'), 'Vesper Moon');
    assert.equal(document.title, 'Original application title');
    Reflect.set(globalThis, 'print', () => { throw new Error('Print unavailable'); });
    assert.throws(() => printAppContent(document.createElement('section'), 'Vesper Moon'), /Print unavailable/);
    assert.equal(document.title, 'Original application title');
    assert.equal(dom.body.children.length, 0);
    Reflect.set(globalThis, 'print', () => assert.equal(document.title, 'Original application title'));
    for (const title of [undefined, '  ']) {
      printAppContent(document.createElement('section'), title);
      timers.at(-1)?.();
      assert.equal(document.title, 'Original application title');
    }
  } finally { dom.restore(); }
});

test('a newer print replaces the pending export and stale cleanup cannot overwrite its title', t => {
  const dom = installFakeDocument();
  const timers: Array<() => void> = [];
  setPrintTestGlobal(t, 'window', { setTimeout: (callback: () => void) => { timers.push(callback); return timers.length; }, clearTimeout: () => undefined });
  setPrintTestGlobal(t, 'print', () => undefined);
  try {
    document.title = 'Original title';
    printAppContent(document.createElement('section'), 'First character');
    printAppContent(document.createElement('section'), 'Second character');
    assert.equal(dom.body.children.length, 1);
    assert.equal(document.title, 'Second character');
    timers[0]?.();
    assert.equal(document.title, 'Second character');
    timers[1]?.();
    assert.equal(document.title, 'Original title');
    assert.equal(dom.body.children.length, 0);
  } finally { dom.restore(); }
});
