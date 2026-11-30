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
import type { AppView } from '../../../src/app/types.ts';

const RUNTIME_VIEW: AppView = {
  id: 'summary-sheet',
  label: 'Summary / Sheet',
  title: 'Summary / Sheet',
  description: 'Show the assembled character sheet and play-focused summary.',
};

async function createRestManagers() {
  const managers = createAppManagers();

  await managers.packManager.loadPackFromFile(createRuntimePackFile());
  managers.settingsManager.createNewCharacter('Rest Tester');
  managers.classManager.setPrimaryClass('guardian');
  managers.classManager.setPrimarySubclass('stalwart');
  managers.levelingManager.setLevel(2, managers.packManager.getLevelingPackReadModel().tiers);

  return managers;
}

function hasClass(element: { className: string }, className: string): boolean {
  return element.className.split(/\s+/).includes(className);
}

function runtimeTabs(root: never) {
  return findFakeElements(root, (entry) => (
    hasClass(entry, 'runtime-sheet-tab')
      && entry.attributes.get('role') === 'tab'
  ));
}

function findRuntimeTab(root: never, label: string) {
  return findFakeElement(root, (entry) => (
    hasClass(entry, 'runtime-sheet-tab')
      && entry.attributes.get('role') === 'tab'
      && entry.textContent === label
  ));
}

function openRestTab(root: never): void {
  const restTab = findRuntimeTab(root, 'Rest');
  assert.notEqual(restTab, null, 'Expected Rest tab to render');
  restTab.dispatchEvent('click');
}

function assertSelectedRuntimeTab(root: never, label: string): void {
  const selectedTabs = runtimeTabs(root).filter((entry) => entry.attributes.get('aria-selected') === 'true');

  assert.deepEqual(selectedTabs.map((entry) => entry.textContent), [label]);
}

function findRestSlot(root: never, slotId: string) {
  const select = findFakeElement(root, (entry) => entry.dataset.field === `rest-move:${slotId}`);
  assert.notEqual(select, null, `Expected ${slotId} rest move selector to render`);
  return select;
}

function selectRestMove(root: never, slotId: string, moveId: string): void {
  const select = findRestSlot(root, slotId);
  select.value = moveId;
  select.dispatchEvent('change');
}

function selectPrepareMode(root: never, slotId: string, prepareMode: string): void {
  const input = findFakeElement(root, (entry) => entry.dataset.field === `rest-prepare:${slotId}:${prepareMode}`);
  assert.notEqual(input, null, `Expected ${prepareMode} Prepare option for ${slotId}`);
  input.checked = true;
  input.dispatchEvent('change');
}

function findAction(root: never, action: string) {
  const control = findFakeElement(root, (entry) => entry.dataset.action === action);
  assert.notEqual(control, null, `Expected ${action} control to render`);
  return control;
}

function findAppViewTab(root: never, viewId: string) {
  const tab = findFakeElement(root, (entry) => (
    hasClass(entry, 'app-tab')
      && entry.dataset.viewId === viewId
  ));
  assert.notEqual(tab, null, `Expected ${viewId} app tab to render`);
  return tab;
}

function findRequiredElement(root: never, className: string) {
  const element = findFakeElement(root, (entry) => hasClass(entry, className));
  assert.notEqual(element, null, `Expected ${className} to render`);
  return element;
}

test('runtime Rest tab is stable, visible without Equipment, and preserves lower-tab selection', async () => {
  const managers = await createRestManagers();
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
    openRestTab(root);
    assertSelectedRuntimeTab(root, 'Rest');

    managers.classFeatureManager.updateProfileCounter('primary', 'markedStress', 1);

    assertSelectedRuntimeTab(root, 'Rest');
    assert.notEqual(findRequiredElement(root, 'runtime-rest-panel'), null);
  } finally {
    if (typeof previousHtmlInputElement === 'undefined') {
      Reflect.deleteProperty(globalThis, 'HTMLInputElement');
    } else {
      Reflect.set(globalThis, 'HTMLInputElement', previousHtmlInputElement);
    }
    restore();
  }
});

test('runtime Rest tab renders owner read-model options, two duplicate-friendly move slots, and reminders', async () => {
  const managers = await createRestManagers();
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    openRestTab(element);

    const restPanel = findRequiredElement(element, 'runtime-rest-panel');
    const moveSelectors = findFakeElements(restPanel as never, (entry) => entry.dataset.field?.startsWith('rest-move:') === true);

    assert.deepEqual(
      findFakeElements(restPanel as never, (entry) => entry.dataset.field?.startsWith('rest-kind:') === true)
        .map((entry) => entry.value),
      ['short', 'long'],
    );
    assert.equal(moveSelectors.length, 2);
    assert.deepEqual(
      findRestSlot(element, 'slot-1').children.map((option) => option.textContent),
      [
        'Choose a downtime move',
        'Tend to Wounds',
        'Clear Stress',
        'Repair Armor',
        'Gain Hope',
      ],
    );
    assert.ok(restPanel.textContent.includes('GM Fear'));
    assert.ok(restPanel.textContent.includes('the app does not manage the GM Fear pool'));
    assert.equal(findFakeElement(restPanel as never, (entry) => entry.dataset.field?.startsWith('rest-prepare:') === true), null);

    selectRestMove(element, 'slot-1', 'prepare');
    selectRestMove(element, 'slot-2', 'prepare');

    assert.deepEqual(
      findFakeElements(element, (entry) => entry.dataset.field?.startsWith('rest-prepare:') === true)
        .map((entry) => entry.attributes.get('aria-label')),
      [
        'Solo Prepare for Downtime Move 1',
        'Party Prepare for Downtime Move 1',
        'Solo Prepare for Downtime Move 2',
        'Party Prepare for Downtime Move 2',
      ],
    );
    assert.equal(findRestSlot(element, 'slot-1').value, 'prepare');
    assert.equal(findRestSlot(element, 'slot-2').value, 'prepare');

    findFakeElement(element, (entry) => entry.dataset.field === 'rest-kind:long')?.dispatchEvent('change');

    assert.ok(findRequiredElement(element, 'runtime-rest-panel').textContent.includes('Work on a Project'));
    assert.ok(findRequiredElement(element, 'runtime-rest-panel').textContent.includes('project countdowns'));
  } finally {
    restore();
  }
});

test('runtime Rest Apply stays disabled until selections are complete and confirmation precedes owner commands', async () => {
  const managers = await createRestManagers();
  managers.classFeatureManager.updateProfileCounter('primary', 'hope', 0);
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    openRestTab(element);

    assert.equal(findAction(element, 'rest-apply').disabled, true);

    selectRestMove(element, 'slot-1', 'prepare');
    selectRestMove(element, 'slot-2', 'prepare');
    assert.equal(findAction(element, 'rest-apply').disabled, true);

    selectPrepareMode(element, 'slot-1', 'solo');
    selectPrepareMode(element, 'slot-2', 'party');
    assert.equal(findAction(element, 'rest-apply').disabled, false);

    findAction(element, 'rest-apply').dispatchEvent('click');
    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().hope, 0);
    assert.ok(findRequiredElement(element, 'runtime-rest-confirmation').textContent.includes('Confirm Short Rest'));

    findAction(element, 'rest-confirm').dispatchEvent('click');

    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().hope, 3);
    assertSelectedRuntimeTab(element, 'Rest');
  } finally {
    restore();
  }
});

test('runtime Rest dice-result modal uses the shared stepper and routes completion through Rest owner', async () => {
  const managers = await createRestManagers();
  managers.classFeatureManager.updateProfileCounter('primary', 'markedHitPoints', 6);
  managers.classFeatureManager.updateProfileCounter('primary', 'hope', 0);
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    openRestTab(element);

    selectRestMove(element, 'slot-1', 'tend-to-wounds');
    selectRestMove(element, 'slot-2', 'prepare');
    selectPrepareMode(element, 'slot-2', 'solo');
    findAction(element, 'rest-apply').dispatchEvent('click');
    findAction(element, 'rest-confirm').dispatchEvent('click');

    const modal = findRequiredElement(element, 'runtime-dice-result-modal');
    const input = findFakeElement(modal as never, (entry) => entry.dataset.field === 'runtime-dice-result');
    assert.notEqual(input, null, 'Expected dice-result stepper input');
    assert.equal(input.type, 'text');
    assert.equal(input.value, '1');
    assert.equal(input.attributes.get('min'), '1');
    assert.equal(input.attributes.get('max'), '4');
    assert.equal(findFakeElements(modal as never, (entry) => entry.type === 'number').length, 0);
    assert.ok(modal.textContent.includes('Tend to Wounds'));
    assert.ok(modal.textContent.includes('1d4 + 2'));
    assert.equal(findAction(modal as never, 'dice-result-apply').disabled, false);

    findAction(modal as never, 'dice-result-cancel').dispatchEvent('click');
    assert.equal(managers.diceResolutionManager.getPendingDiceResultRequest(), null);
    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().markedHitPoints, 6);
    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().hope, 0);

    findAction(element, 'rest-apply').dispatchEvent('click');
    findAction(element, 'rest-confirm').dispatchEvent('click');
    const nextModal = findRequiredElement(element, 'runtime-dice-result-modal');
    const nextInput = findFakeElement(nextModal as never, (entry) => entry.dataset.field === 'runtime-dice-result');
    assert.notEqual(nextInput, null, 'Expected rerendered dice-result stepper input');
    assert.equal(nextInput.value, '1');
    assert.equal(findAction(nextModal as never, 'dice-result-apply').disabled, false);
    nextInput.value = '0';
    nextInput.dispatchEvent('input');
    assert.equal(findAction(nextModal as never, 'dice-result-apply').disabled, true);
    nextInput.value = '5';
    nextInput.dispatchEvent('input');
    assert.equal(findAction(nextModal as never, 'dice-result-apply').disabled, true);
    nextInput.value = '3';
    nextInput.dispatchEvent('input');
    assert.equal(findAction(nextModal as never, 'dice-result-apply').disabled, false);
    findAction(nextModal as never, 'dice-result-apply').dispatchEvent('click');

    assert.equal(managers.diceResolutionManager.getPendingDiceResultRequest(), null);
    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().markedHitPoints, 1);
    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().hope, 1);
    assertSelectedRuntimeTab(element, 'Rest');
  } finally {
    restore();
  }
});

test('runtime Rest direct view immediately shows the next dice-result modal after applying a dice recovery move', async () => {
  const managers = await createRestManagers();
  managers.classFeatureManager.updateProfileCounter('primary', 'markedHitPoints', 6);
  managers.classFeatureManager.updateProfileCounter('primary', 'markedStress', 6);
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    openRestTab(element);

    selectRestMove(element, 'slot-1', 'tend-to-wounds');
    selectRestMove(element, 'slot-2', 'clear-stress');
    findAction(element, 'rest-apply').dispatchEvent('click');
    findAction(element, 'rest-confirm').dispatchEvent('click');

    const firstModal = findRequiredElement(element, 'runtime-dice-result-modal');
    assert.ok(firstModal.textContent.includes('Tend to Wounds'));
    assert.equal(findFakeElement(firstModal as never, (entry) => entry.dataset.field === 'runtime-dice-result')?.value, '1');

    findAction(firstModal as never, 'dice-result-apply').dispatchEvent('click');

    const secondModal = findRequiredElement(element, 'runtime-dice-result-modal');
    assert.ok(secondModal.textContent.includes('Clear Stress'));
    assert.equal(findFakeElement(secondModal as never, (entry) => entry.dataset.field === 'runtime-dice-result')?.value, '1');
    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().markedHitPoints, 3);
    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().markedStress, 6);

    findAction(secondModal as never, 'dice-result-apply').dispatchEvent('click');

    assert.equal(managers.diceResolutionManager.getPendingDiceResultRequest(), null);
    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().markedHitPoints, 3);
    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().markedStress, 3);
    assertSelectedRuntimeTab(element, 'Rest');
  } finally {
    restore();
  }
});

test('runtime Rest app shell immediately shows the next dice-result modal after applying a dice recovery move', async () => {
  const managers = await createRestManagers();
  managers.classFeatureManager.updateProfileCounter('primary', 'markedHitPoints', 6);
  managers.classFeatureManager.updateProfileCounter('primary', 'markedStress', 6);
  const { restore } = installFakeDocument();
  const previousHtmlInputElement = Reflect.get(globalThis, 'HTMLInputElement');
  Reflect.set(globalThis, 'HTMLInputElement', FakeDomElement);

  try {
    const root = document.createElement('div') as never;
    createAppShell(root, { managers });
    findAppViewTab(root, 'summary-sheet').dispatchEvent('click');
    openRestTab(root);

    selectRestMove(root, 'slot-1', 'tend-to-wounds');
    selectRestMove(root, 'slot-2', 'clear-stress');
    findAction(root, 'rest-apply').dispatchEvent('click');
    findAction(root, 'rest-confirm').dispatchEvent('click');

    const firstModal = findRequiredElement(root, 'runtime-dice-result-modal');
    assert.ok(firstModal.textContent.includes('Tend to Wounds'));
    assert.equal(findFakeElement(firstModal as never, (entry) => entry.dataset.field === 'runtime-dice-result')?.value, '1');

    findAction(firstModal as never, 'dice-result-apply').dispatchEvent('click');

    const secondModal = findRequiredElement(root, 'runtime-dice-result-modal');
    assert.ok(secondModal.textContent.includes('Clear Stress'));
    assert.equal(findFakeElement(secondModal as never, (entry) => entry.dataset.field === 'runtime-dice-result')?.value, '1');
    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().markedHitPoints, 3);
    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().markedStress, 6);

    findAction(secondModal as never, 'dice-result-apply').dispatchEvent('click');

    assert.equal(managers.diceResolutionManager.getPendingDiceResultRequest(), null);
    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().markedHitPoints, 3);
    assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().markedStress, 3);
    assertSelectedRuntimeTab(root, 'Rest');
  } finally {
    if (typeof previousHtmlInputElement === 'undefined') {
      Reflect.deleteProperty(globalThis, 'HTMLInputElement');
    } else {
      Reflect.set(globalThis, 'HTMLInputElement', previousHtmlInputElement);
    }
    restore();
  }
});
