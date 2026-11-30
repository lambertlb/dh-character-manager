import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { createClassMessage, getClassFeatureDisplayCopy, getSubclassSummaryFeatures } from '../../../src/app/views/classView.ts';
import {
  applyBuildCompletionIndicators,
  BUILD_COMPLETION_DESCRIPTION_ID,
} from '../../../src/app/views/shared.ts';
import type { AppManagers, AppView, ClassPackReadModel, IBuildCompletionProvider } from '../../../src/app/types.ts';
import { FakeDomElement, findFakeElements, installFakeDocument } from '../../support/fakeDom.ts';

const VIEW: AppView = { id: 'class-subclass', label: 'Class', title: 'Class', description: 'Choose.' };
const single = { id: 'element', label: 'Element', kind: 'single_select' as const, sourceText: 'Choose.', required: true, options: [{ id: 'fire', label: 'Fire', value: 'fire' }] };
const number = { id: 'count', label: 'Count', kind: 'number' as const, sourceText: 'Pick number.', required: true, min: 1, max: 3, step: 1 };
const CATALOG: ClassPackReadModel = { classes: [{
  id: 'bard', name: 'Bard', description: 'Performer.', overviewText: 'Overview.', domains: ['Grace', 'Codex'],
  startingStats: ['Evasion 10'], startingEvasion: 10, startingHitPoints: 6, startingStress: 6,
  classItems: ['Instrument'], startingInventory: { take: [], choices: [] }, suggestedTraits: ['Presence +2'], suggestedLoadout: ['Rapier'],
  backgroundQuestionPrompts: [], connectionQuestionPrompts: [],
  features: [{ id: 'song', name: 'Song', text: 'Song: Inspire.', kind: 'feature', buildChoices: [number] }],
  subclasses: [{ id: 'wordsmith', classId: 'bard', name: 'Wordsmith', description: 'Words.', foundationFeatureText: 'Foundation.', features: [
    { id: 'foundation', name: 'Eloquent', text: 'Speak.', kind: 'foundation', buildChoices: [single] },
    { id: 'upgrade', name: 'Epic Poetry', text: 'Upgrade.', kind: 'upgrade', buildChoices: [] },
  ] }],
}, {
  id: 'guardian', name: 'Guardian', description: 'Defender.', overviewText: 'Guard.', domains: ['Valor'], startingStats: [], startingEvasion: 9, startingHitPoints: 8, startingStress: 5,
  classItems: [], startingInventory: { take: [], choices: [] }, suggestedTraits: [], suggestedLoadout: [], backgroundQuestionPrompts: [], connectionQuestionPrompts: [],
  features: [{ id: 'guard', name: 'Guard', text: 'Guard.', kind: 'feature', buildChoices: [single] }],
  subclasses: [{ id: 'stalwart', classId: 'guardian', name: 'Stalwart', description: 'Stand firm.', foundationFeatureText: 'Stand firm.', features: [] }],
}] };

function harness(
  active: boolean,
  secondary: boolean,
  calls: string[],
  missing = false,
  saveError = false,
  lifecycle?: {
    sourcePresent: boolean;
    handlers: Set<() => void>;
    setupComplete?: boolean;
    scalarSteps?: boolean;
    scalarRows?: Array<Record<string, unknown>>;
    previewScalarRows?: (choices: Array<{ requestId: string; choiceId: string }>) => Array<Record<string, unknown>>;
  },
): AppManagers {
  const defaultScalarRows = [{
    requestId: 'step:one', label: 'Improve the attack 1', inputLabel: 'Increase',
    status: 'pending', selectedChoiceId: null,
    choices: [{ id: 'damage', label: 'Damage die', currentValue: 6, currentLabel: 'd6', resultValue: 8, resultLabel: 'd8', canApply: true }, {
      id: 'range', label: 'Range', currentValue: 0, currentLabel: 'Melee', resultValue: 1, resultLabel: 'Very Close', canApply: true,
    }],
  }, {
    requestId: 'step:two', label: 'Improve the attack 2', inputLabel: 'Increase',
    status: 'resolved', selectedChoiceId: 'damage',
    choices: [{ id: 'damage', label: 'Damage die', currentValue: 8, currentLabel: 'd8', resultValue: 10, resultLabel: 'd10', canApply: true }, {
      id: 'range', label: 'Range', currentValue: 0, currentLabel: 'Melee', resultValue: 1, resultLabel: 'Very Close', canApply: true,
    }],
  }];
  const getScalarRows = () => structuredClone(lifecycle?.scalarRows ?? defaultScalarRows);
  return {
    eventBus: {
      on: (type: string, handler: () => void) => { if (type === 'character:changed') lifecycle?.handlers.add(handler); },
      off: (type: string, handler: () => void) => { if (type === 'character:changed') lifecycle?.handlers.delete(handler); },
    },
    packManager: { getClassPackReadModel: () => CATALOG, getSnapshot: () => ({ activePack: active ? { name: 'Core' } : null }) },
    characterSheetManager: { getReadModel: () => ({ features: { classScalarValues: [{ classId: 'bard', label: 'Current die', valueLabel: 'six-sided' }] } }) },
    classManager: {
      getSnapshot: () => ({ primary: { slot: 'primary', source: 'base', classId: missing ? 'missing' : 'bard', subclassId: missing ? 'missing-sub' : 'wordsmith' }, secondary: { slot: 'secondary', source: 'multiclass', enabled: secondary, classId: secondary ? 'guardian' : undefined, subclassId: secondary ? 'stalwart' : undefined } }),
      getFeatureBuildChoices: () => [{ id: 'class:bard:song:count', sourceKind: 'class', sourceId: 'bard', featureId: 'song', buildChoiceId: 'count', value: 2 }],
      hasSecondarySlot: () => secondary,
      getPendingMulticlassRequest: () => secondary ? { id: 'request' } : null,
      setPrimaryClass: (value: string) => calls.push(`primary-class:${value}`), setPrimarySubclass: (value: string) => calls.push(`primary-sub:${value}`),
      setSecondaryClass: (value: string) => calls.push(`secondary-class:${value}`), setSecondarySubclass: (value: string) => calls.push(`secondary-sub:${value}`),
      setFeatureBuildChoice: (choice: { buildChoiceId: string; value: unknown }) => calls.push(`choice:${choice.buildChoiceId}:${choice.value}`),
      clearFeatureBuildChoice: (...args: unknown[]) => calls.push(`clear:${args.join(':')}`),
    },
    classFeatureManager: {
      getAlternateFormReadModel: () => ({ options: [{ id: 'wolf', detail: { title: 'Wolf', facts: [{ label: 'Examples', value: 'Wolf' }], features: [{ name: 'Pack Hunter', text: 'Work beside an ally.' }] } }] }),
      getSetupStates: () => [{
        profileId: 'primary', profileKind: 'companion', sourceOwnership: 'primary', sourceKind: 'subclass', sourceId: 'wordsmith',
        externalSectionId: 'setup', sectionKind: 'generic', sectionName: 'Profile Setup',
        setupComplete: lifecycle?.setupComplete ?? false, setupValues: {},
        scalarStepRequests: lifecycle?.scalarSteps ? getScalarRows() : [],
        setupFields: [
          { id: 'name', label: 'Name Your Companion', semanticRole: 'identityName', inputKind: 'text', value: 'Companion', required: true, options: [], helpText: 'Enter the companion name.' },
          { id: 'kind', label: 'Kind', inputKind: 'select', value: 'Wolf', required: true, options: ['Wolf'], helpText: 'Describe what kind of companion travels with the character.' },
          { id: 'attack', label: 'Attack description', inputKind: 'text', value: 'Bite', required: true, options: [], helpText: 'Describe the attack.' },
          { id: 'damage', label: 'Damage type', inputKind: 'select', value: 'physical', required: true, options: ['physical', 'magic'], helpText: 'Choose physical or magic damage.' },
          { id: 'notes', label: 'Notes', inputKind: 'textarea', value: '', required: false, options: [], helpText: 'Long '.repeat(50) },
          { id: 'fixed:evasion', label: 'Evasion', inputKind: 'text', value: '10', required: false, readOnly: true, options: [] },
        ],
      }, ...(secondary ? [{
        profileId: 'secondary-profile', profileKind: 'companion', sourceOwnership: 'secondary' as const,
        sourceKind: 'subclass' as const, sourceId: 'guardian', externalSectionId: 'secondary-setup',
        sectionKind: 'generic' as const, sectionName: 'Secondary Profile Setup',
        setupComplete: false, setupValues: {},
        setupFields: [{
          id: 'secondary-name', label: 'Secondary name', inputKind: 'text' as const,
          value: '', required: true, options: [], helpText: 'Enter the secondary companion name.',
        }],
      }] : []), {
        moduleId: 'alternate-form:primary:forms',
        profileKind: 'alternateForm',
        sourceOwnership: 'primary',
        externalSectionId: 'forms',
        sourceKind: 'classFeature',
        sourceId: 'song',
        sectionKind: 'optionCatalog',
        sectionName: 'Animal Forms',
        setupComplete: true,
        setupValues: {},
        setupFields: [],
      }].filter(() => lifecycle?.sourcePresent !== false),
      saveProfileSetupDraft: (input: {
        profileId: string;
        setupValues: Record<string, string>;
        scalarStepChoices: Array<{ requestId: string; choiceId: string }>;
      }) => {
        if (saveError) throw new Error('Save rejected.');
        calls.push(`setup-draft:${input.profileId}:${input.setupValues.kind ?? ''}:${JSON.stringify(input.scalarStepChoices)}`);
        return {};
      },
      previewProfileScalarStepRequests: (
        profileId: string,
        choices: Array<{ requestId: string; choiceId: string }>,
      ) => {
        calls.push(`scalar-preview:${profileId}:${JSON.stringify(choices)}`);
        return structuredClone(lifecycle?.previewScalarRows?.(choices) ?? getScalarRows());
      },
    },
  } as unknown as AppManagers;
}

test('class feature helpers normalize repeated copy and omit subclass foundations from summaries', () => {
  assert.deepEqual(getClassFeatureDisplayCopy({ id: 'a', name: '', text: 'Body', kind: 'feature', buildChoices: [] }), { title: null, body: 'Body' });
  assert.deepEqual(getClassFeatureDisplayCopy({ id: 'b', name: 'Song', text: 'Song', kind: 'feature', buildChoices: [] }), { title: null, body: 'Song' });
  assert.deepEqual(getClassFeatureDisplayCopy({ id: 'c', name: 'Song', text: 'Song: Inspire', kind: 'feature', buildChoices: [] }), { title: 'Song', body: 'Inspire' });
  assert.deepEqual(getSubclassSummaryFeatures(CATALOG.classes[0]!.subclasses[0]!.features).map((entry) => entry.id), ['upgrade']);
});

test('Companion setup dialog keeps drafts local and discards through Cancel, Escape, and owner rejection', () => {
  const { restore, body } = installFakeDocument(); const calls: string[] = [];
  try {
    const root = createClassMessage(VIEW, harness(true, false, calls, false, true)) as unknown as FakeDomElement;
    const open = () => findFakeElements(root, (entry) => entry.tagName === 'button' && entry.textContent === 'Configure Companion')[0]!.click();
    open();
    const name = findFakeElements(body, (entry) => entry.attributes.get('data-profile-setup-field-id') === 'name')[0]!;
    name.value = 'Edited'; name.dispatchEvent('change');
    findFakeElements(body, (entry) => entry.tagName === 'button' && entry.textContent === 'Cancel')[0]!.click();
    assert.deepEqual(calls, []);
    open();
    body.children[0]!.dispatchEvent('keydown', { key: 'Escape' });
    assert.equal(body.children.length, 0);
    open();
    body.children[0]!.dispatchEvent('click', { target: body.children[0] });
    assert.equal(body.children.length, 0);
    open();
    const setupBody = findFakeElements(body, (entry) => entry.className === 'class-companion-setup-body')[0]!;
    setupBody.scrollTop = 37;
    const repeated = findFakeElements(body, (entry) => entry.attributes.get('data-profile-setup-field-id') === 'name')[0]!;
    repeated.focus(); repeated.setSelectionRange(2, 2); repeated.value = 'Ab'; repeated.dispatchEvent('input');
    assert.equal(Reflect.get(document, 'activeElement'), repeated);
    assert.equal(repeated.selectionStart, 2);
    assert.equal(setupBody.scrollTop, 37);
    findFakeElements(body, (entry) => entry.tagName === 'button' && entry.textContent === 'Save')[0]!.click();
    assert.match(body.textContent, /Save rejected/);
    assert.deepEqual(calls, []);
  } finally { restore(); }
});

test('Companion setup closes and discards its local draft when the owning source disappears', () => {
  const { restore, body } = installFakeDocument();
  const lifecycle = { sourcePresent: true, handlers: new Set<() => void>() };
  const calls: string[] = [];
  try {
    const root = createClassMessage(VIEW, harness(true, false, calls, false, false, lifecycle)) as unknown as FakeDomElement;
    findFakeElements(root, (entry) => entry.tagName === 'button' && entry.textContent === 'Configure Companion')[0]!.click();
    const name = findFakeElements(body, (entry) => entry.attributes.get('data-profile-setup-field-id') === 'name')[0]!;
    name.value = 'Unsaved'; name.dispatchEvent('input');
    lifecycle.sourcePresent = false;
    for (const handler of lifecycle.handlers) handler();
    assert.equal(body.children.length, 0);
    assert.deepEqual(calls, []);
    assert.equal(lifecycle.handlers.size, 0);
  } finally { restore(); }
});

test('class view renders class, subclass, feature choices, secondary slot, and generic profile setup through public owner boundaries', () => {
  const previousWindow = Reflect.get(globalThis, 'window');
  const { restore, body } = installFakeDocument(); const calls: string[] = [];
  Reflect.set(globalThis, 'window', { confirm: () => true });
  try {
    const root = createClassMessage(VIEW, harness(true, true, calls)) as unknown as FakeDomElement;
    assert.match(root.textContent, /Primary class.*Bard.*Wordsmith.*Feature Choices.*Configure Companion.*Secondary class.*Guardian.*Configure Companion/s);
    assert.match(root.textContent, /Evasion.*10/s);
    assert.match(root.textContent, /Current die.*six-sided/s);
    assert.match(root.textContent, /Animal Forms.*Wolf.*Pack Hunter.*Work beside an ally/s);
    const selects = findFakeElements(root, (entry) => entry.tagName === 'select');
    const primaryClass = selects.find((entry) => entry.className.includes('class-selector-input') && entry.children.some((child) => child.value === 'bard') && entry.value === 'bard')!;
    primaryClass.value = 'guardian'; primaryClass.dispatchEvent('change');
    const feature = selects.find((entry) => entry.attributes.get('data-build-choice-id') === 'element')!;
    feature.value = ''; feature.dispatchEvent('change'); feature.value = 'fire'; feature.dispatchEvent('change');
    assert.equal(selects.some((entry) => entry.className.includes('class-profile-setup-option')), false);
    const configure = findFakeElements(root, (entry) => entry.tagName === 'button' && entry.textContent === 'Configure Companion')[0]!;
    configure.click();
    assert.match(body.textContent, /Configure Companion.*Name.*Kind.*Notes.*Evasion: 10.*CancelSave/s);
    assert.doesNotMatch(body.textContent, /STEP\s+\d/iu);
    assert.equal(findFakeElements(body, (entry) => entry.className === 'class-companion-setup-body').length, 1);
    const regions = findFakeElements(body, (entry) => entry.className.includes('class-companion-details-region'));
    assert.equal(regions.length, 2);
    assert.match(regions[0]!.textContent, /Evasion: 10/);
    const expectedDetails = new Map([
      ['name', 'Enter the companion name.'],
      ['kind', 'Describe what kind of companion travels with the character.'],
      ['attack', 'Describe the attack.'],
      ['damage', 'Choose physical or magic damage.'],
      ['notes', 'Long Long'],
    ]);
    for (const [fieldId, expected] of expectedDetails) {
      const control = findFakeElements(body, (entry) => entry.attributes.get('data-profile-setup-field-id') === fieldId)[0]!;
      control.parentElement!.dispatchEvent('focusin');
      assert.match(regions[1]!.textContent, new RegExp(expected));
      assert.match(regions[0]!.textContent, /Evasion: 10/);
    }
    const damage = findFakeElements(body, (entry) => entry.attributes.get('data-profile-setup-field-id') === 'damage')[0]!;
    assert.deepEqual(damage.children.map((entry) => entry.value), ['', 'physical', 'magic']);
    const dialogKind = findFakeElements(body, (entry) => entry.attributes.get('data-profile-setup-field-id') === 'kind')[0]!;
    dialogKind.value = 'Wolf'; dialogKind.dispatchEvent('change');
    findFakeElements(body, (entry) => entry.tagName === 'button' && entry.textContent === 'Save')[0]!.click();
    const numberInput = findFakeElements(root, (entry) => entry.tagName === 'input').find((entry) => entry.attributes.get('data-build-choice-id') === 'count')!;
    numberInput.value = ''; numberInput.dispatchEvent('change'); numberInput.value = '3'; numberInput.dispatchEvent('change');
    assert.ok(calls.some((entry) => entry === 'primary-class:guardian'));
    assert.ok(calls.some((entry) => entry.includes('choice:element:fire')));
    assert.ok(calls.some((entry) => entry === 'setup-draft:primary:Wolf:[]'));
    assert.equal(findFakeElements(root, (entry) => entry.attributes.get('data-profile-setup-field-id') === 'fixed:evasion').length, 0);
  } finally {
    restore();
    typeof previousWindow === 'undefined'
      ? Reflect.deleteProperty(globalThis, 'window')
      : Reflect.set(globalThis, 'window', previousWindow);
  }
});

test('Companion setup narrow layout keeps fixed facts then focused details visible and body above footer', () => {
  const css = readFileSync('src/styles/app.css', 'utf8');
  assert.match(css, /@media \(max-width: 800px\)[\s\S]*\.class-companion-details-split\.runtime-alternate-form-choice-details-panel\s*\{[\s\S]*display:\s*grid;[\s\S]*grid-template-rows:\s*auto auto;/);
  const { restore, body } = installFakeDocument();
  try {
    const root = createClassMessage(VIEW, harness(true, false, [])) as unknown as FakeDomElement;
    findFakeElements(root, (entry) => entry.tagName === 'button' && entry.textContent === 'Configure Companion')[0]!.click();
    const dialog = findFakeElements(body, (entry) => entry.className.includes('class-companion-setup-dialog'))[0]!;
    const setupBody = findFakeElements(dialog, (entry) => entry.className === 'class-companion-setup-body')[0]!;
    const footer = findFakeElements(dialog, (entry) => entry.tagName === 'footer')[0]!;
    const finalSelect = findFakeElements(setupBody, (entry) => entry.attributes.get('data-profile-setup-field-id') === 'damage')[0]!;
    assert.deepEqual(finalSelect.children.map((entry) => entry.value), ['', 'physical', 'magic']);
    assert.equal(dialog.children.indexOf(setupBody) < dialog.children.indexOf(footer), true);
    setupBody.scrollTop = 91;
    finalSelect.value = 'magic'; finalSelect.dispatchEvent('change');
    assert.equal(setupBody.scrollTop, 91);
  } finally { restore(); }
});

test('Companion setup keeps one atomic scalar draft, refreshes authoritative rows in place, and reopens ordered previews', () => {
  const { restore, body } = installFakeDocument();
  const calls: string[] = [];
  let labelPrefix = 'Improve the attack';
  const rangeCatalog = [
    { value: 0, label: 'Melee' }, { value: 1, label: 'Very Close' },
    { value: 2, label: 'Close' }, { value: 3, label: 'Far' },
  ];
  const makeRows = (choices: Array<{ requestId: string; choiceId: string }>, resolved = false) => {
    const selected = new Map(choices.map((entry) => [entry.requestId, entry.choiceId]));
    return [0, 1, 2].map((index) => {
      const requestId = `step:${index + 1}`;
      const appliedBefore = [0, 1, 2].slice(0, index).filter((prior) => (
        selected.get(`step:${prior + 1}`) === 'range'
      )).length;
      return {
        requestId, label: `${labelPrefix} ${index + 1}`, inputLabel: 'Increase',
        status: resolved ? 'resolved' : 'pending', selectedChoiceId: selected.get(requestId) ?? null,
        choices: [{
          id: 'range', label: 'Range', currentValue: rangeCatalog[appliedBefore]!.value,
          currentLabel: rangeCatalog[appliedBefore]!.label,
          resultValue: rangeCatalog[appliedBefore + 1]!.value,
          resultLabel: rangeCatalog[appliedBefore + 1]!.label, canApply: true,
        }],
      };
    });
  };
  const lifecycle = {
    sourcePresent: true,
    handlers: new Set<() => void>(),
    scalarSteps: true,
    scalarRows: makeRows([]),
    previewScalarRows: (choices: Array<{ requestId: string; choiceId: string }>) => makeRows(choices),
  };
  try {
    const root = createClassMessage(VIEW, harness(true, false, calls, false, false, lifecycle)) as unknown as FakeDomElement;
    const open = () => findFakeElements(root, (entry) => (
      entry.tagName === 'button' && entry.textContent === 'Configure Companion'
    ))[0]!.click();
    open();
    const dialogBody = findFakeElements(body, (entry) => entry.className === 'class-companion-setup-body')[0]!;
    dialogBody.scrollTop = 112;
    const first = findFakeElements(body, (entry) => entry.attributes.get('data-scalar-step-request-id') === 'step:1')[0]!;
    first.focus();
    first.value = 'range';
    first.dispatchEvent('change');
    const refreshedFirst = findFakeElements(body, (entry) => entry.attributes.get('data-scalar-step-request-id') === 'step:1')[0]!;
    assert.equal(Reflect.get(document, 'activeElement'), refreshedFirst);
    assert.equal(dialogBody.scrollTop, 112);
    const second = findFakeElements(body, (entry) => entry.attributes.get('data-scalar-step-request-id') === 'step:2')[0]!;
    second.value = 'range'; second.dispatchEvent('change');
    const third = findFakeElements(body, (entry) => entry.attributes.get('data-scalar-step-request-id') === 'step:3')[0]!;
    third.focus(); third.dispatchEvent('focus');
    const details = findFakeElements(body, (entry) => entry.className.includes('class-companion-details-region'))[1]!;
    assert.match(details.textContent, /Range.*Current.*Close.*Result.*Far/s);
    labelPrefix = 'Authoritative attack';
    lifecycle.scalarRows = makeRows([]);
    for (const handler of lifecycle.handlers) handler();
    const authoritativeThird = findFakeElements(body, (entry) => entry.attributes.get('data-scalar-step-request-id') === 'step:3')[0]!;
    assert.equal(Reflect.get(document, 'activeElement'), authoritativeThird);
    assert.equal(dialogBody.scrollTop, 112);
    assert.match(body.textContent, /Authoritative attack 1.*Authoritative attack 2.*Authoritative attack 3/s);
    assert.equal(calls.some((entry) => entry.startsWith('setup-draft:')), false);
    findFakeElements(body, (entry) => entry.tagName === 'button' && entry.textContent === 'Cancel')[0]!.click();
    assert.equal(calls.some((entry) => entry.startsWith('setup-draft:')), false);

    const allRange = [1, 2, 3].map((index) => ({ requestId: `step:${index}`, choiceId: 'range' }));
    lifecycle.scalarRows = makeRows(allRange, true);
    const reopenedRoot = createClassMessage(
      VIEW,
      harness(true, false, calls, false, false, lifecycle),
    ) as unknown as FakeDomElement;
    findFakeElements(reopenedRoot, (entry) => (
      entry.tagName === 'button' && entry.textContent === 'Configure Companion'
    ))[0]!.click();
    const reopened = [1, 2, 3].map((index) => (
      findFakeElements(body, (entry) => entry.attributes.get('data-scalar-step-request-id') === `step:${index}`)[0]!
    ));
    const reopenedDetails = findFakeElements(body, (entry) => entry.className.includes('class-companion-details-region'))[1]!;
    const expected = [/Melee.*Very Close/s, /Very Close.*Close/s, /Close.*Far/s];
    reopened.forEach((select, index) => {
      select.focus(); select.dispatchEvent('focus');
      assert.match(reopenedDetails.textContent, expected[index]!);
    });
    findFakeElements(body, (entry) => entry.tagName === 'button' && entry.textContent === 'Save')[0]!.click();
    const saves = calls.filter((entry) => entry.startsWith('setup-draft:'));
    assert.equal(saves.length, 1);
    assert.match(saves[0]!, /step:1.*range.*step:2.*range.*step:3.*range/s);
  } finally { restore(); }
});

test('Experience work does not mark the completed Class setup', () => {
  const { restore } = installFakeDocument();
  try {
    const lifecycle = { sourcePresent: true, setupComplete: true, handlers: new Set<() => void>() };
    const root = createClassMessage(VIEW, harness(true, false, [], false, false, lifecycle)) as unknown as FakeDomElement;
    const configure = findFakeElements(root, (entry) => entry.textContent === 'Configure Companion')[0]!;
    applyBuildCompletionIndicators(root as unknown as HTMLElement, [{ missingRequirementIds: ['experiences.primary-starting'], hasMissingInformation: true }]);
    assert.equal(configure.className.includes('is-incomplete'), false);
    assert.equal(findFakeElements(root, (entry) => entry.className.includes('class-profile-setup'))[0]!.className.includes('build-completion-target--incomplete'), false);
  } finally { restore(); }
});

test('class view confirms every destructive class or subclass replacement and restores canceled controls', () => {
  const previousWindow = Reflect.get(globalThis, 'window');
  const { restore } = installFakeDocument();
  const calls: string[] = [];
  const confirmations: string[] = [];
  Reflect.set(globalThis, 'window', {
    confirm: (message: string) => {
      confirmations.push(message);
      return false;
    },
  });
  try {
    const root = createClassMessage(VIEW, harness(true, true, calls)) as unknown as FakeDomElement;
    const sections = findFakeElements(root, (entry) => entry.className.includes('class-selector-section'));
    const primary = findFakeElements(sections[0]!, (entry) => entry.tagName === 'select');
    const secondary = findFakeElements(sections[1]!, (entry) => entry.tagName === 'select');
    const changes: Array<[FakeDomElement, string, string]> = [
      [primary[0]!, 'guardian', 'bard'],
      [primary[1]!, '', 'wordsmith'],
      [secondary[0]!, 'bard', 'guardian'],
      [secondary[1]!, '', 'stalwart'],
    ];

    for (const [select, nextValue, previousValue] of changes) {
      select.value = nextValue;
      select.dispatchEvent('change');
      assert.equal(select.value, previousValue);
    }
    assert.equal(confirmations.length, 4);
    assert.deepEqual(calls, []);

    Reflect.set(globalThis, 'window', { confirm: () => true });
    for (const [select, nextValue] of changes) {
      select.value = nextValue;
      select.dispatchEvent('change');
    }
    assert.deepEqual(calls, [
      'primary-class:guardian',
      'primary-sub:',
      'secondary-class:bard',
      'secondary-sub:',
    ]);
  } finally {
    restore();
    typeof previousWindow === 'undefined'
      ? Reflect.deleteProperty(globalThis, 'window')
      : Reflect.set(globalThis, 'window', previousWindow);
  }
});

test('class view renders unloaded and missing saved class states without bypassing managers', () => {
  const { restore } = installFakeDocument();
  try {
    assert.match((createClassMessage(VIEW, harness(false, false, [])) as unknown as FakeDomElement).textContent, /No active pack.*Import rules/s);
    assert.match((createClassMessage(VIEW, harness(true, false, [], true)) as unknown as FakeDomElement).textContent, /not present in the active pack/);
  } finally { restore(); }
});

test('class view maps primary and secondary completion requirements to only their matching controls', () => {
  const { restore } = installFakeDocument();
  try {
    const root = createClassMessage(VIEW, harness(true, true, [])) as unknown as FakeDomElement;
    const targets = findFakeElements(root, (entry) => Boolean(entry.dataset.buildCompletionRequirementIds));
    const selectorTargets = targets.filter((entry) => entry.className.includes('class-selector-section'));
    const featureTargets = targets.filter((entry) => entry.className.includes('class-feature-choices'));

    assert.deepEqual(selectorTargets.map((entry) => ({
      slot: entry.dataset.slotTone,
      requirements: entry.dataset.buildCompletionRequirementIds,
    })), [{
      slot: 'primary',
      requirements: 'class.primary-class class.primary-subclass',
    }, {
      slot: 'secondary',
      requirements: 'class.secondary-class class.secondary-subclass',
    }]);
    assert.deepEqual(featureTargets.map((entry) => entry.dataset.buildCompletionRequirementIds), [
      'class.required-feature-choices',
      'class.secondary-required-feature-choices',
    ]);
    const profileTargets = targets.filter((entry) => entry.className.includes('class-profile-setup'));
    assert.deepEqual(profileTargets.map((entry) => entry.dataset.buildCompletionRequirementIds), [
      'runtime-profile.primary-class-setup',
      'runtime-profile.secondary-class-setup',
    ]);

    const provider: IBuildCompletionProvider = {
      missingRequirementIds: [
        'class.secondary-class',
        'class.secondary-required-feature-choices',
      ],
      hasMissingInformation: true,
    };
    applyBuildCompletionIndicators(root as unknown as HTMLElement, [provider]);
    assert.equal(selectorTargets[0]!.className.includes('build-completion-target--incomplete'), false);
    assert.equal(selectorTargets[1]!.className.includes('build-completion-target--incomplete'), true);
    assert.equal(selectorTargets[1]!.attributes.get('aria-describedby'), BUILD_COMPLETION_DESCRIPTION_ID);
    assert.equal(featureTargets[0]!.className.includes('build-completion-target--incomplete'), false);
    assert.equal(featureTargets[1]!.className.includes('build-completion-target--incomplete'), true);
    assert.equal(featureTargets[1]!.attributes.get('aria-describedby'), BUILD_COMPLETION_DESCRIPTION_ID);
  } finally { restore(); }
});

test('Class shows the source rules only for the saved stance in each foundation choice', () => {
  const { restore } = installFakeDocument();
  const app = harness(true, false, []);
  const catalog = structuredClone(CATALOG);
  const subclass = catalog.classes[0]!.subclasses[0]!;
  const stance = { id: 'stance:quick', tier: 1, name: 'Quick', text: 'Move before the roll.' };
  subclass.stanceCatalog = { moduleId: 'stance', stances: [stance] };
  subclass.features[0]!.buildChoices = [{ ...single, id: 'learn-stance-1',
    options: [{ id: stance.id, value: stance.id, label: stance.name }] }];
  app.packManager.getClassPackReadModel = () => catalog;
  app.classManager.getAvailableFoundationStanceIds = () => [stance.id];
  let saved = true;
  app.classManager.getFeatureBuildChoices = () => saved ? [{
    id: 'subclass:wordsmith:foundation:learn-stance-1', sourceKind: 'subclass', sourceId: 'wordsmith',
    featureId: 'foundation', buildChoiceId: 'learn-stance-1', value: stance.id,
  }] : [];
  try {
    const read = () => (createClassMessage(VIEW, app) as unknown as FakeDomElement).textContent;
    assert.match(read(), /Move before the roll\./u);
    saved = false;
    assert.doesNotMatch(read(), /Move before the roll\./u);
  } finally { restore(); }
});
