import {
  test,
  assert,
  createAppManagers,
  createRuntimePackFile,
  installFakeDocument,
  findFakeElement,
  findFakeElements,
  FakeDomElement,
} from '../../support/testSupport.ts';
import { createAppShell } from '../../../src/app/createAppShell.ts';
import { createCharacterSheetMessage } from '../../../src/app/views/characterSheetView.ts';
import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import type {
  AppManagers,
  AppView,
  ContributionDuration,
  EnhancementContributionInput,
  EnhancementEntry,
} from '../../../src/app/types.ts';

const RUNTIME_VIEW: AppView = {
  id: 'summary-sheet',
  label: 'Summary / Sheet',
  title: 'Summary / Sheet',
  description: 'Show the assembled character sheet and play-focused summary.',
};

async function createEffectsManagers(): Promise<AppManagers> {
  const managers = createAppManagers();

  await managers.packManager.loadPackFromFile(createRuntimePackFile());
  managers.settingsManager.createNewCharacter('Effects Tester');
  managers.classManager.setPrimaryClass('guardian');
  managers.classManager.setPrimarySubclass('stalwart');

  return managers;
}

function hasClass(element: { className: string }, className: string): boolean {
  return element.className.split(/\s+/).includes(className);
}

function findRequiredElement(root: never, className: string) {
  const element = findFakeElement(root, (entry) => hasClass(entry, className));
  assert.notEqual(element, null, `Expected ${className} to render`);
  return element;
}

function findRuntimeTab(root: never, label: string) {
  const tab = findFakeElement(root, (entry) => (
    hasClass(entry, 'runtime-sheet-tab')
      && entry.attributes.get('role') === 'tab'
      && entry.textContent === label
  ));
  assert.notEqual(tab, null, `Expected ${label} tab to render`);
  return tab;
}

function runtimeTabs(root: never) {
  return findFakeElements(root, (entry) => (
    hasClass(entry, 'runtime-sheet-tab')
      && entry.attributes.get('role') === 'tab'
  ));
}

function openEffectsTab(root: never): void {
  findRuntimeTab(root, 'Effects').dispatchEvent('click');
}

function assertSelectedRuntimeTab(root: never, label: string): void {
  const selectedTabs = runtimeTabs(root).filter((entry) => entry.attributes.get('aria-selected') === 'true');

  assert.deepEqual(selectedTabs.map((entry) => entry.textContent), [label]);
}

function findAppViewTab(root: never, viewId: string) {
  const tab = findFakeElement(root, (entry) => (
    hasClass(entry, 'app-tab')
      && entry.dataset.viewId === viewId
  ));
  assert.notEqual(tab, null, `Expected ${viewId} app tab to render`);
  return tab;
}

function findEffectRow(root: never, rowId: string) {
  const row = findFakeElement(root, (entry) => entry.dataset.effectRowId === rowId);
  assert.notEqual(row, null, `Expected ${rowId} row to render`);
  return row;
}

function findEffectField(root: never, rowId: string, field: string) {
  const control = findFakeElement(root, (entry) => entry.dataset.field === `effect:${rowId}:${field}`);
  assert.notEqual(control, null, `Expected ${rowId} ${field} control to render`);
  return control;
}

function findEffectsActiveFilter(root: never) {
  const control = findFakeElement(root, (entry) => entry.dataset.field === 'effects-active-filter');
  assert.notEqual(control, null, 'Expected Available Effects active filter to render');
  return control;
}

function findSortButton(root: never, key: string) {
  const button = findFakeElement(root, (entry) => entry.attributes.get('aria-label') === `Sort by ${key}`);
  assert.notEqual(button, null, `Expected ${key} sort button to render`);
  return button;
}

function rowNames(root: never): string[] {
  return findFakeElements(root, (entry) => entry.dataset.effectRowId)
    .map((row) => row.dataset.effectRowId ?? '');
}

function effectsScrollContainer(root: never) {
  const table = findRequiredElement(root, 'runtime-effects-available-table');
  const container = table.parentElement;
  assert.notEqual(container, null, 'Expected Available Effects scroll container to render');
  assert.ok(hasClass(container, 'runtime-effects-table-wrap'));
  return container;
}

function activeEffectsSummaryTable(root: never) {
  return findRequiredElement(root, 'runtime-effects-active-summary-table');
}

function activeEffectRowIds(root: never): string[] {
  return findFakeElements(root, (entry) => entry.dataset.activeEffectRowId)
    .map((row) => row.dataset.activeEffectRowId ?? '');
}

function addActiveContribution(managers: AppManagers, contribution: EnhancementEntry): void {
  managers.derivedDataManager.addContribution({ ...contribution, profileId: 'primary' });
}

function runtimeTrackSummary(root: never, className: string): string {
  const track = findRequiredElement(root, className);
  return findRequiredElement(track as never, 'runtime-sheet-track-summary').textContent;
}

function createFixedCustomEffect(managers: AppManagers): string {
  const effect = managers.customContentManager.createCustomEffect({
    sourceLabel: 'Storm Blessing',
    description: 'Lightning gathers around your blade.',
    enhancements: [{
      id: 'storm-bonus',
      sourceText: '+2 damage until your next long rest.',
      duration: { kind: 'until_long_rest' },
      effects: [{
        type: 'modifier',
        target: 'combat.damage',
        operation: 'add',
        amount: { kind: 'fixed', value: 2 },
      }],
    }],
  });

  return effect.id;
}

test('runtime Effects tab is present by default and preserves lower-tab selection', async () => {
  const managers = await createEffectsManagers();
  const { restore } = installFakeDocument();
  const previousHtmlInputElement = Reflect.get(globalThis, 'HTMLInputElement');
  Reflect.set(globalThis, 'HTMLInputElement', FakeDomElement);

  try {
    const directElement = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;

    assert.deepEqual(
      runtimeTabs(directElement).map((entry) => entry.textContent),
      ['Sheet', 'Cards', 'Character Info', 'Effects', 'Rest'],
    );
    assertSelectedRuntimeTab(directElement, 'Sheet');

    const root = document.createElement('div') as never;
    createAppShell(root, { managers });

    findAppViewTab(root, 'summary-sheet').dispatchEvent('click');
    openEffectsTab(root);
    assertSelectedRuntimeTab(root, 'Effects');

    managers.classFeatureManager.updateProfileCounter('primary', 'markedStress', 1);

    assertSelectedRuntimeTab(root, 'Effects');
    assert.notEqual(findRequiredElement(root, 'runtime-effects-panel'), null);
  } finally {
    if (typeof previousHtmlInputElement === 'undefined') {
      Reflect.deleteProperty(globalThis, 'HTMLInputElement');
    } else {
      Reflect.set(globalThis, 'HTMLInputElement', previousHtmlInputElement);
    }
    restore();
  }
});

test('runtime Effects renders Available Effects as a scrollable sortable table with shared controls', async () => {
  const managers = await createEffectsManagers();
  const customEffectId = createFixedCustomEffect(managers);
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    openEffectsTab(element);

    const panel = findRequiredElement(element, 'runtime-effects-panel');
    const tableWrap = findRequiredElement(panel as never, 'runtime-effects-table-wrap');
    const table = findRequiredElement(panel as never, 'runtime-effects-available-table');

    assert.ok(tableWrap.className.includes('runtime-effects-table-wrap-scroll'));
    assert.deepEqual(
      findFakeElements(table as never, (entry) => (
        entry.tagName === 'th'
          && entry.parentElement?.parentElement?.tagName === 'thead'
      )).map((entry) => entry.textContent),
      ['Active', 'Name', 'Type', 'Operation', 'Amount', 'Duration', 'Source'],
    );
    assert.equal(findFakeElements(table as never, (entry) => entry.type === 'number').length, 0);
    assert.equal(findEffectField(table as never, 'manual:combat.damage', 'amount').type, 'text');
    assert.equal(findEffectField(table as never, 'manual:combat.damage', 'operation').tagName, 'select');
    assert.equal(findEffectField(table as never, 'manual:combat.damage', 'duration').tagName, 'select');
    assert.equal(findFakeElement(table as never, (entry) => entry.dataset.field?.includes(':effect') === true), null);
    assert.equal(findFakeElement(table as never, (entry) => hasClass(entry, 'runtime-effects-target-cell')), null);
    assert.ok(findEffectRow(table as never, 'manual:trait.agility').textContent.includes('Trait'));
    assert.ok(findEffectRow(table as never, 'manual:combat.evasion').textContent.includes('Combat'));
    assert.ok(findEffectRow(table as never, 'manual:combat.damage_threshold_bonus').textContent.includes('Combat'));
    assert.ok(findEffectRow(table as never, 'manual:combat.attack_roll').textContent.includes('Combat'));
    assert.ok(findEffectRow(table as never, 'manual:combat.damage').textContent.includes('Combat'));
    assert.ok(findEffectRow(table as never, 'manual:resource.max_hit_points').textContent.includes('Resource'));
    assert.ok(findEffectRow(table as never, 'condition:hidden').textContent.includes('Condition'));

    const customRow = findEffectRow(table as never, `custom-effect:${customEffectId}`);
    assert.equal(findFakeElement(customRow as never, (entry) => entry.dataset.field?.endsWith(':operation') === true), null);
    assert.ok(customRow.textContent.includes('Custom'));
    assert.ok(customRow.textContent.includes('+2'));
    assert.ok(customRow.textContent.includes('Until Long Rest'));

    assert.deepEqual(
      findEffectField(table as never, 'manual:combat.damage', 'duration').children.map((option) => option.value),
      ['permanent', 'until_short_rest', 'until_long_rest', 'until_removed', 'conditional'],
    );
  } finally {
    restore();
  }
});

test('runtime Effects active filter defaults to All and filters only the Available Effects table', async () => {
  const managers = await createEffectsManagers();
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    openEffectsTab(element);

    assert.equal(findEffectsActiveFilter(element).value, 'all');
    assert.ok(rowNames(element).includes('manual:combat.damage'));
    assert.ok(rowNames(element).includes('manual:combat.evasion'));

    findEffectField(element, 'manual:combat.damage', 'active').checked = true;
    findEffectField(element, 'manual:combat.damage', 'active').dispatchEvent('change');

    findEffectsActiveFilter(element).value = 'active';
    findEffectsActiveFilter(element).dispatchEvent('change');
    assert.deepEqual(rowNames(element), ['manual:combat.damage']);

    findEffectsActiveFilter(element).value = 'inactive';
    findEffectsActiveFilter(element).dispatchEvent('change');
    assert.equal(rowNames(element).includes('manual:combat.damage'), false);
    assert.equal(rowNames(element).includes('manual:combat.evasion'), true);

    findEffectsActiveFilter(element).value = 'all';
    findEffectsActiveFilter(element).dispatchEvent('change');
    assert.equal(findEffectField(element, 'manual:combat.damage', 'active').checked, true);
    assert.equal(findEffectField(element, 'manual:combat.evasion', 'active').checked, false);
  } finally {
    restore();
  }
});

test('runtime Effects filter changes preserve row drafts active state sort state and scroll position', async () => {
  const managers = await createEffectsManagers();
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    openEffectsTab(element);

    const rowId = 'manual:combat.evasion';
    effectsScrollContainer(element).scrollTop = 128;
    findEffectField(element, rowId, 'operation').value = 'subtract';
    findEffectField(element, rowId, 'operation').dispatchEvent('change');
    assert.equal(effectsScrollContainer(element).scrollTop, 128);

    findFakeElement(element, (entry) => entry.attributes.get('aria-label') === 'Increase Evasion amount')?.dispatchEvent('click');
    assert.equal(effectsScrollContainer(element).scrollTop, 128);

    findEffectField(element, rowId, 'duration').value = 'until_long_rest';
    findEffectField(element, rowId, 'duration').dispatchEvent('change');
    assert.equal(effectsScrollContainer(element).scrollTop, 128);

    findSortButton(element, 'Type').dispatchEvent('click');
    assert.equal(effectsScrollContainer(element).scrollTop, 128);
    assert.match(findSortButton(element, 'Type').textContent, /▲/);

    findEffectField(element, rowId, 'active').checked = true;
    findEffectField(element, rowId, 'active').dispatchEvent('change');
    assert.equal(effectsScrollContainer(element).scrollTop, 128);

    findEffectsActiveFilter(element).value = 'inactive';
    findEffectsActiveFilter(element).dispatchEvent('change');
    assert.equal(effectsScrollContainer(element).scrollTop, 128);
    assert.equal(rowNames(element).includes(rowId), false);
    assert.match(findSortButton(element, 'Type').textContent, /▲/);

    findEffectsActiveFilter(element).value = 'active';
    findEffectsActiveFilter(element).dispatchEvent('change');
    assert.equal(effectsScrollContainer(element).scrollTop, 128);
    assert.equal(findEffectField(element, rowId, 'operation').value, 'subtract');
    assert.equal(findEffectField(element, rowId, 'amount').value, '2');
    assert.equal(findEffectField(element, rowId, 'duration').value, 'until_long_rest');
    assert.equal(findEffectField(element, rowId, 'active').checked, true);
  } finally {
    restore();
  }
});

test('runtime Effects manual checkbox calls owner command with current row inputs and removal uses owner deactivation', async () => {
  const managers = await createEffectsManagers();
  const applyCalls: EnhancementContributionInput[] = [];
  const removeCalls: string[] = [];
  const originalApply = managers.effectsManager.applyManualEffect.bind(managers.effectsManager);
  const originalRemove = managers.effectsManager.removeManualEffect.bind(managers.effectsManager);
  managers.effectsManager.applyManualEffect = (input) => {
    applyCalls.push(input);
    return originalApply(input);
  };
  managers.effectsManager.removeManualEffect = (target) => {
    removeCalls.push(target);
    return originalRemove(target);
  };
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    openEffectsTab(element);

    const rowId = 'manual:combat.damage';
    const operationSelect = findEffectField(element, rowId, 'operation');
    const durationSelect = findEffectField(element, rowId, 'duration');

    operationSelect.value = 'subtract';
    operationSelect.dispatchEvent('change');
    findFakeElement(element, (entry) => entry.attributes.get('aria-label') === 'Increase Damage amount')?.dispatchEvent('click');
    findFakeElement(element, (entry) => entry.attributes.get('aria-label') === 'Increase Damage amount')?.dispatchEvent('click');
    durationSelect.value = 'until_short_rest';
    durationSelect.dispatchEvent('change');

    assert.equal(findEffectField(element, rowId, 'amount').value, '3');
    findEffectField(element, rowId, 'active').checked = true;
    findEffectField(element, rowId, 'active').dispatchEvent('change');

    assert.deepEqual(applyCalls, [{
      target: 'combat.damage',
      operation: 'subtract',
      amount: { kind: 'fixed', value: 3 },
      duration: 'until_short_rest',
    }]);
    assert.equal(
      managers.derivedDataManager.getContributionsBySource('manual', rowId)[0]?.operation,
      'subtract',
    );
    assertSelectedRuntimeTab(element, 'Effects');
    assert.equal(findEffectField(element, rowId, 'active').checked, true);

    findEffectField(element, rowId, 'active').checked = false;
    findEffectField(element, rowId, 'active').dispatchEvent('change');

    assert.deepEqual(removeCalls, ['combat.damage']);
    assert.deepEqual(managers.derivedDataManager.getContributionsBySource('manual', rowId), []);
    assertSelectedRuntimeTab(element, 'Effects');
  } finally {
    restore();
  }
});

test('runtime Effects active manual control changes reapply owner contribution from the current draft', async () => {
  const managers = await createEffectsManagers();
  const applyCalls: EnhancementContributionInput[] = [];
  const originalApply = managers.effectsManager.applyManualEffect.bind(managers.effectsManager);
  managers.effectsManager.applyManualEffect = (input) => {
    applyCalls.push(input);
    return originalApply(input);
  };
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    openEffectsTab(element);

    const rowId = 'manual:trait.agility';
    const inactiveRowId = 'manual:combat.damage';
    effectsScrollContainer(element).scrollTop = 96;
    findEffectField(element, rowId, 'active').checked = true;
    findEffectField(element, rowId, 'active').dispatchEvent('change');

    assert.equal(managers.derivedDataManager.getDerivedScalarValue(CharacterScalarDefinition.TRAIT_AGILITY.key), 1);
    assert.equal(effectsScrollContainer(element).scrollTop, 96);

    findFakeElement(element, (entry) => entry.attributes.get('aria-label') === 'Increase Agility amount')?.dispatchEvent('click');

    assert.equal(findEffectField(element, rowId, 'amount').value, '2');
    assert.deepEqual(
      managers.derivedDataManager.getContributionsBySource('manual', rowId)[0]?.amount,
      { kind: 'fixed', value: 2 },
    );
    assert.equal(managers.derivedDataManager.getDerivedScalarValue(CharacterScalarDefinition.TRAIT_AGILITY.key), 2);
    assert.equal(effectsScrollContainer(element).scrollTop, 96);
    assertSelectedRuntimeTab(element, 'Effects');

    findEffectField(element, rowId, 'operation').value = 'subtract';
    findEffectField(element, rowId, 'operation').dispatchEvent('change');

    assert.equal(
      managers.derivedDataManager.getContributionsBySource('manual', rowId)[0]?.operation,
      'subtract',
    );
    assert.equal(managers.derivedDataManager.getDerivedScalarValue(CharacterScalarDefinition.TRAIT_AGILITY.key), -2);
    assertSelectedRuntimeTab(element, 'Effects');

    findEffectField(element, rowId, 'duration').value = 'until_short_rest';
    findEffectField(element, rowId, 'duration').dispatchEvent('change');

    assert.equal(
      managers.derivedDataManager.getContributionsBySource('manual', rowId)[0]?.duration,
      'until_short_rest',
    );
    assert.deepEqual(applyCalls.map((call) => call.amount), [
      { kind: 'fixed', value: 1 },
      { kind: 'fixed', value: 2 },
      { kind: 'fixed', value: 2 },
      { kind: 'fixed', value: 2 },
    ]);

    const activeApplyCount = applyCalls.length;
    findFakeElement(element, (entry) => entry.attributes.get('aria-label') === 'Increase Damage amount')?.dispatchEvent('click');

    assert.equal(findEffectField(element, inactiveRowId, 'amount').value, '2');
    assert.equal(applyCalls.length, activeApplyCount);
    assert.deepEqual(managers.derivedDataManager.getContributionsBySource('manual', inactiveRowId), []);
    assertSelectedRuntimeTab(element, 'Effects');
  } finally {
    restore();
  }
});

test('runtime Effects active manual resource and combat edits refresh visible Sheet values generically', async () => {
  const managers = await createEffectsManagers();
  const applyCalls: EnhancementContributionInput[] = [];
  const originalApply = managers.effectsManager.applyManualEffect.bind(managers.effectsManager);
  managers.effectsManager.applyManualEffect = (input) => {
    applyCalls.push(input);
    return originalApply(input);
  };
  const { restore } = installFakeDocument();
  const previousHtmlInputElement = Reflect.get(globalThis, 'HTMLInputElement');
  Reflect.set(globalThis, 'HTMLInputElement', FakeDomElement);

  try {
    const root = document.createElement('div') as never;
    createAppShell(root, { managers });

    findAppViewTab(root, 'summary-sheet').dispatchEvent('click');
    const baseModel = managers.characterSheetManager.getReadModel();
    const baseHitPointMaximum = baseModel.resources.hitPoints.maximum;
    const baseMarkedHitPoints = baseModel.resources.hitPoints.marked;
    const baseEvasion = baseModel.defenses.evasion.value;

    openEffectsTab(root);
    effectsScrollContainer(root).scrollTop = 112;

    findEffectField(root, 'manual:resource.max_hit_points', 'active').checked = true;
    findEffectField(root, 'manual:resource.max_hit_points', 'active').dispatchEvent('change');
    findFakeElement(root, (entry) => (
      entry.attributes.get('aria-label') === 'Increase Max Hit Point Slots amount'
    ))?.dispatchEvent('click');

    findEffectField(root, 'manual:combat.evasion', 'active').checked = true;
    findEffectField(root, 'manual:combat.evasion', 'active').dispatchEvent('change');
    findFakeElement(root, (entry) => entry.attributes.get('aria-label') === 'Increase Evasion amount')?.dispatchEvent('click');

    assert.equal(effectsScrollContainer(root).scrollTop, 112);
    assertSelectedRuntimeTab(root, 'Effects');
    assert.deepEqual(applyCalls.map((call) => [call.target, call.amount]), [
      ['resource.max_hit_points', { kind: 'fixed', value: 1 }],
      ['resource.max_hit_points', { kind: 'fixed', value: 2 }],
      ['combat.evasion', { kind: 'fixed', value: 1 }],
      ['combat.evasion', { kind: 'fixed', value: 2 }],
    ]);

    findRuntimeTab(root, 'Sheet').dispatchEvent('click');

    assertSelectedRuntimeTab(root, 'Sheet');
    assert.equal(
      runtimeTrackSummary(root, 'runtime-sheet-hit-points-track'),
      `HP${baseMarkedHitPoints} / ${baseHitPointMaximum + 2}`,
    );
    assert.match(
      findRequiredElement(root, 'runtime-sheet-defense-row').textContent,
      new RegExp(`Evasion${baseEvasion + 2}`),
    );
  } finally {
    if (typeof previousHtmlInputElement === 'undefined') {
      Reflect.deleteProperty(globalThis, 'HTMLInputElement');
    } else {
      Reflect.set(globalThis, 'HTMLInputElement', previousHtmlInputElement);
    }
    restore();
  }
});

test('runtime Effects manual lifecycle updates available rows active summary and Sheet values together', async () => {
  const managers = await createEffectsManagers();
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const rowId = 'manual:combat.evasion';
    const baseEvasion = managers.characterSheetManager.getReadModel().defenses.evasion.value;
    openEffectsTab(element);

    assert.ok(rowNames(element).includes(rowId));
    assert.equal(findEffectField(element, rowId, 'active').checked, false);
    assert.equal(activeEffectRowIds(element).includes(rowId), false);

    findFakeElement(element, (entry) => entry.attributes.get('aria-label') === 'Increase Evasion amount')
      ?.dispatchEvent('click');
    findEffectField(element, rowId, 'active').checked = true;
    findEffectField(element, rowId, 'active').dispatchEvent('change');

    assert.ok(rowNames(element).includes(rowId));
    assert.equal(findEffectField(element, rowId, 'active').checked, true);
    assert.equal(activeEffectRowIds(element).filter((id) => id === rowId).length, 1);
    assert.equal(managers.characterSheetManager.getReadModel().defenses.evasion.value, baseEvasion + 2);
    assertSelectedRuntimeTab(element, 'Effects');

    findRuntimeTab(element, 'Sheet').dispatchEvent('click');
    assert.match(
      findRequiredElement(element, 'runtime-sheet-defense-row').textContent,
      new RegExp(`Evasion${baseEvasion + 2}`),
    );

    openEffectsTab(element);
    findEffectField(element, rowId, 'active').checked = false;
    findEffectField(element, rowId, 'active').dispatchEvent('change');

    assert.ok(rowNames(element).includes(rowId));
    assert.equal(findEffectField(element, rowId, 'active').checked, false);
    assert.equal(activeEffectRowIds(element).includes(rowId), false);
    assert.equal(managers.characterSheetManager.getReadModel().defenses.evasion.value, baseEvasion);
    assertSelectedRuntimeTab(element, 'Effects');

    findRuntimeTab(element, 'Sheet').dispatchEvent('click');
    assert.match(
      findRequiredElement(element, 'runtime-sheet-defense-row').textContent,
      new RegExp(`Evasion${baseEvasion}(?!\\d)`),
    );
  } finally {
    restore();
  }
});

test('runtime rest expiration updates Effects checkboxes and summary without removing available rows', async () => {
  const managers = await createEffectsManagers();
  const { restore } = installFakeDocument();
  const previousHtmlInputElement = Reflect.get(globalThis, 'HTMLInputElement');
  Reflect.set(globalThis, 'HTMLInputElement', FakeDomElement);

  try {
    const root = document.createElement('div') as never;
    createAppShell(root, { managers });
    findAppViewTab(root, 'summary-sheet').dispatchEvent('click');
    openEffectsTab(root);

    const shortRestRowId = 'manual:combat.damage';
    const longRestRowId = 'manual:combat.evasion';
    findEffectField(root, shortRestRowId, 'duration').value = 'until_short_rest';
    findEffectField(root, shortRestRowId, 'duration').dispatchEvent('change');
    findEffectField(root, shortRestRowId, 'active').checked = true;
    findEffectField(root, shortRestRowId, 'active').dispatchEvent('change');
    findEffectField(root, longRestRowId, 'duration').value = 'until_long_rest';
    findEffectField(root, longRestRowId, 'duration').dispatchEvent('change');
    findEffectField(root, longRestRowId, 'active').checked = true;
    findEffectField(root, longRestRowId, 'active').dispatchEvent('change');

    assert.equal(findEffectField(root, shortRestRowId, 'active').checked, true);
    assert.equal(findEffectField(root, longRestRowId, 'active').checked, true);
    assert.ok(activeEffectRowIds(root).includes(shortRestRowId));
    assert.ok(activeEffectRowIds(root).includes(longRestRowId));

    managers.restManager.completeRest({ restKind: 'short' });

    assertSelectedRuntimeTab(root, 'Effects');
    assert.ok(rowNames(root).includes(shortRestRowId));
    assert.ok(rowNames(root).includes(longRestRowId));
    assert.equal(findEffectField(root, shortRestRowId, 'active').checked, false);
    assert.equal(findEffectField(root, longRestRowId, 'active').checked, true);
    assert.equal(activeEffectRowIds(root).includes(shortRestRowId), false);
    assert.ok(activeEffectRowIds(root).includes(longRestRowId));

    managers.restManager.completeRest({ restKind: 'long' });

    assertSelectedRuntimeTab(root, 'Effects');
    assert.ok(rowNames(root).includes(shortRestRowId));
    assert.ok(rowNames(root).includes(longRestRowId));
    assert.equal(findEffectField(root, shortRestRowId, 'active').checked, false);
    assert.equal(findEffectField(root, longRestRowId, 'active').checked, false);
    assert.equal(activeEffectRowIds(root).includes(shortRestRowId), false);
    assert.equal(activeEffectRowIds(root).includes(longRestRowId), false);
  } finally {
    if (typeof previousHtmlInputElement === 'undefined') {
      Reflect.deleteProperty(globalThis, 'HTMLInputElement');
    } else {
      Reflect.set(globalThis, 'HTMLInputElement', previousHtmlInputElement);
    }
    restore();
  }
});

test('runtime Effects condition activation errors use the panel status and leave row state owner-backed', async () => {
  const managers = await createEffectsManagers();
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    openEffectsTab(element);

    findEffectField(element, 'condition:hidden', 'active').checked = true;
    findEffectField(element, 'condition:hidden', 'active').dispatchEvent('change');

    const error = findRequiredElement(element, 'runtime-effects-error');
    assert.match(error.textContent, /no actionable supported contributions/i);
    assert.equal(findEffectField(element, 'condition:hidden', 'active').checked, false);
    assert.deepEqual(managers.derivedDataManager.getContributionsBySource('condition', 'hidden'), []);
  } finally {
    restore();
  }
});

test('runtime Effects sorting preserves row amount operation duration and active state', async () => {
  const managers = await createEffectsManagers();
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    openEffectsTab(element);

    const rowId = 'manual:combat.evasion';
    findEffectField(element, rowId, 'operation').value = 'subtract';
    findEffectField(element, rowId, 'operation').dispatchEvent('change');
    findFakeElement(element, (entry) => entry.attributes.get('aria-label') === 'Increase Evasion amount')?.dispatchEvent('click');
    findEffectField(element, rowId, 'duration').value = 'until_long_rest';
    findEffectField(element, rowId, 'duration').dispatchEvent('change');
    findEffectField(element, rowId, 'active').checked = true;
    findEffectField(element, rowId, 'active').dispatchEvent('change');

    const beforeSortRowIds = rowNames(element);
    findSortButton(element, 'Source').dispatchEvent('click');
    const afterSortRowIds = rowNames(element);

    assert.notDeepEqual(afterSortRowIds, beforeSortRowIds);
    assert.equal(findEffectField(element, rowId, 'operation').value, 'subtract');
    assert.equal(findEffectField(element, rowId, 'amount').value, '2');
    assert.equal(findEffectField(element, rowId, 'duration').value, 'until_long_rest');
    assert.equal(findEffectField(element, rowId, 'active').checked, true);
  } finally {
    restore();
  }
});

test('runtime Effects renders every owner-backed active contribution in a display-only summary table', async () => {
  const managers = await createEffectsManagers();
  const customEffectId = createFixedCustomEffect(managers);
  managers.effectsManager.applyManualEffect({
    target: 'combat.attack_roll',
    operation: 'add',
    amount: { kind: 'fixed', value: 2 },
    duration: 'until_removed',
  });
  managers.effectsManager.applyCustomEffect(customEffectId);

  const sourceOwnedContributions: EnhancementEntry[] = [
    {
      id: 'condition:hidden',
      sourceKind: 'condition',
      sourceId: 'hidden',
      target: 'combat.evasion',
      operation: 'subtract',
      amount: { kind: 'fixed', value: 1 },
      duration: 'until_short_rest',
    },
    {
      id: 'equipment:armor:warded',
      sourceKind: 'equipment',
      sourceId: 'warded-armor',
      target: 'combat.armor_score',
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
      duration: 'conditional',
    },
    {
      id: 'equipment:item:focus-tonic',
      sourceKind: 'equipment:item',
      sourceId: 'focus-tonic',
      target: 'combat.spellcast',
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
      duration: 'until_long_rest',
    },
    {
      id: 'rest:prepared',
      sourceKind: 'rest',
      sourceId: 'prepared',
      target: 'resource.max_hope',
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
      duration: 'until_long_rest',
    },
    {
      id: 'class:stalwart:unyielding',
      sourceKind: 'class',
      sourceId: 'stalwart-unyielding',
      target: 'combat.major_damage_threshold',
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
      duration: 'permanent',
    },
    {
      id: 'card:rallying-anthem',
      sourceKind: 'card',
      sourceId: 'rallying-anthem',
      target: 'combat.damage',
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
      duration: 'until_removed',
    },
    {
      id: 'advancement:evasion',
      sourceKind: 'advancement',
      sourceId: 'tier-2-evasion',
      target: 'combat.evasion',
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
      duration: 'permanent',
    },
  ];
  sourceOwnedContributions.forEach((contribution) => addActiveContribution(managers, contribution));
  const expectedRows = managers.effectsManager.getActiveEffectsSummaryReadModel().rows;
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    openEffectsTab(element);

    const table = activeEffectsSummaryTable(element);
    const tableWrap = table.parentElement;
    assert.notEqual(tableWrap, null, 'Expected Active Effects Summary scroll container to render');
    assert.ok(hasClass(tableWrap, 'runtime-effects-table-wrap-scroll'));
    assert.deepEqual(
      findFakeElements(table as never, (entry) => (
        entry.tagName === 'th'
          && entry.parentElement?.parentElement?.tagName === 'thead'
      )).map((entry) => entry.textContent),
      ['Name', 'Target', 'Operation', 'Amount', 'Duration', 'Source'],
    );

    assert.deepEqual(activeEffectRowIds(table as never).toSorted(), expectedRows.map((row) => row.id).toSorted());
    assert.equal(new Set(activeEffectRowIds(table as never)).size, expectedRows.length);
    assert.ok(activeEffectRowIds(table as never).includes('manual:combat.attack_roll'));
    assert.ok(activeEffectRowIds(table as never).includes('condition:hidden'));
    assert.ok(activeEffectRowIds(table as never).includes(`custom-content:${customEffectId}:storm-bonus:1`));
    assert.ok(activeEffectRowIds(table as never).includes('equipment:armor:warded'));
    assert.ok(activeEffectRowIds(table as never).includes('equipment:item:focus-tonic'));
    assert.ok(activeEffectRowIds(table as never).includes('rest:prepared'));
    assert.ok(activeEffectRowIds(table as never).includes('class:stalwart:unyielding'));
    assert.ok(activeEffectRowIds(table as never).includes('card:rallying-anthem'));
    assert.ok(activeEffectRowIds(table as never).includes('advancement:evasion'));
    assert.equal(findFakeElement(table as never, (entry) => entry.dataset.action !== undefined), null);
    assert.equal(findFakeElement(table as never, (entry) => entry.tagName === 'input' || entry.tagName === 'select'), null);
    assert.equal(table.textContent.includes('Remove from Effects'), false);
  } finally {
    restore();
  }
});

test('runtime Effects active summary sorting preserves ledger rows table state and scroll positions', async () => {
  const managers = await createEffectsManagers();
  managers.effectsManager.applyManualEffect({
    target: 'combat.attack_roll',
    operation: 'add',
    amount: { kind: 'fixed', value: 2 },
    duration: 'until_removed',
  });
  addActiveContribution(managers, {
    id: 'equipment:blade:damage',
    sourceKind: 'equipment',
    sourceId: 'blade',
    target: 'combat.damage',
    operation: 'add',
    amount: { kind: 'fixed', value: 1 },
    duration: 'conditional',
  });
  const ledgerBeforeSort = structuredClone(managers.derivedDataManager.getSnapshot().contributions);
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    openEffectsTab(element);

    const availableWrap = effectsScrollContainer(element);
    const summaryTable = activeEffectsSummaryTable(element);
    const summaryWrap = summaryTable.parentElement;
    assert.notEqual(summaryWrap, null, 'Expected Active Effects Summary scroll container to render');
    availableWrap.scrollTop = 91;
    summaryWrap.scrollTop = 47;
    const beforeSortIds = activeEffectRowIds(summaryTable as never);

    findSortButton(summaryTable as never, 'Target').dispatchEvent('click');

    const sortedTable = activeEffectsSummaryTable(element);
    assert.notDeepEqual(activeEffectRowIds(sortedTable as never), beforeSortIds);
    assert.match(findSortButton(sortedTable as never, 'Target').textContent, /▲/);
    assert.deepEqual(managers.derivedDataManager.getSnapshot().contributions, ledgerBeforeSort);
    assert.equal(effectsScrollContainer(element).scrollTop, 91);
    assert.equal(sortedTable.parentElement?.scrollTop, 47);
    assertSelectedRuntimeTab(element, 'Effects');

    findSortButton(element, 'Source').dispatchEvent('click');

    assert.match(findSortButton(activeEffectsSummaryTable(element) as never, 'Target').textContent, /▲/);
    assert.deepEqual(managers.derivedDataManager.getSnapshot().contributions, ledgerBeforeSort);
  } finally {
    restore();
  }
});
