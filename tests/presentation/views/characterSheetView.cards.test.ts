import {
  assert,
  createAppManagers,
  createRuntimePackFile,
  FakeDomElement,
  findFakeElement,
  findFakeElements,
  installFakeDocument,
  test,
} from '../../support/testSupport.ts';
import { createAppShell } from '../../../src/app/createAppShell.ts';
import type { AppManagers, AppView, CharacterSheetLowerTab } from '../../../src/app/types.ts';
import { createCharacterSheetMessage } from '../../../src/app/views/characterSheetView.ts';

const RUNTIME_VIEW: AppView = {
  id: 'summary-sheet',
  label: 'Summary / Sheet',
  title: 'Summary / Sheet',
  description: 'Show the assembled character sheet and play-focused summary.',
};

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
  const tab = findFakeElement(root, (entry) => (
    hasClass(entry, 'runtime-sheet-tab')
      && entry.attributes.get('role') === 'tab'
      && entry.textContent === label
  ));
  assert.notEqual(tab, null, `Expected ${label} runtime tab`);
  return tab;
}

function findRequiredElement(root: never, className: string) {
  const element = findFakeElement(root, (entry) => hasClass(entry, className));
  assert.notEqual(element, null, `Expected ${className}`);
  return element;
}

function findAppViewTab(root: never, viewId: string) {
  const tab = findFakeElement(root, (entry) => (
    hasClass(entry, 'app-tab')
      && entry.dataset.viewId === viewId
  ));
  assert.notEqual(tab, null, `Expected ${viewId} app tab`);
  return tab;
}

function assertSelectedRuntimeTab(root: never, label: string): void {
  assert.deepEqual(
    runtimeTabs(root)
      .filter((entry) => entry.attributes.get('aria-selected') === 'true')
      .map((entry) => entry.textContent),
    [label],
  );
}

async function createRuntimeCardsManagers(withLoadout: boolean): Promise<AppManagers> {
  const managers = createAppManagers();
  await managers.packManager.loadPackFromFile(createRuntimePackFile());
  managers.settingsManager.createNewCharacter('Card Reader');
  managers.classManager.setPrimaryClass('bard');
  managers.classManager.setPrimarySubclass('wordsmith');

  if (withLoadout) {
    managers.domainCardsManager.acquireCard('domain-codex-book-of-ava');
    managers.domainCardsManager.acquireCard('domain-grace-inspirational-words');
  }

  return managers;
}

test('runtime Cards tab is always available in approved order and uses session-only selection', async () => {
  const managers = await createRuntimeCardsManagers(false);
  const characterBefore = structuredClone(managers.characterManager.getSnapshot());
  const selectedTabs: CharacterSheetLowerTab[] = [];
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(
      RUNTIME_VIEW,
      managers,
      undefined,
      (tab) => selectedTabs.push(tab),
    ) as never;

    assert.deepEqual(
      runtimeTabs(element).map((entry) => entry.textContent),
      ['Sheet', 'Cards', 'Character Info', 'Effects', 'Rest'],
    );
    findRuntimeTab(element, 'Cards').dispatchEvent('click');
    assert.deepEqual(selectedTabs, ['cards']);

    const restored = createCharacterSheetMessage(
      RUNTIME_VIEW,
      managers,
      { selectedLowerTab: 'cards' },
    ) as never;
    assertSelectedRuntimeTab(restored, 'Cards');
    assert.match(findRequiredElement(restored, 'runtime-cards-panel').textContent, /No active cards/);
    assert.deepEqual(managers.characterManager.getSnapshot(), characterBefore);
  } finally {
    restore();
  }
});

test('runtime Cards renders every Loadout card in owner order through shared read-only details', async () => {
  const managers = await createRuntimeCardsManagers(true);
  const loadout = managers.domainCardsManager.getLoadoutCards();
  const characterBefore = structuredClone(managers.characterManager.getSnapshot());
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(
      RUNTIME_VIEW,
      managers,
      { selectedLowerTab: 'cards' },
    ) as never;
    const panel = findRequiredElement(element, 'runtime-cards-panel');
    const details = findFakeElements(panel as never, (entry) => hasClass(entry, 'card-detail'));
    const surfaces = findFakeElements(panel as never, (entry) => (
      hasClass(entry, 'domain-cards-detail-section')
    ));

    assert.equal(details.length, loadout.length);
    assert.equal(surfaces.length, loadout.length);
    assert.deepEqual(details.map((detail) => detail.parentElement), surfaces);
    assert.deepEqual(
      details.map((detail) => findFakeElement(detail, (entry) => (
        hasClass(entry, 'domain-cards-detail-title')
      ))?.textContent),
      loadout.map((card) => card.title),
    );
    for (const [index, card] of loadout.entries()) {
      assert.ok(details[index]?.textContent.includes(card.title));
      assert.ok(details[index]?.textContent.includes(card.domainName));
    }
    assert.doesNotMatch(panel.textContent, /Rousing Speech & Heart of a Poet/);
    assert.equal(findFakeElement(panel as never, (entry) => (
      entry.tagName === 'button'
        || entry.tagName === 'input'
        || entry.tagName === 'select'
        || hasClass(entry, 'app-info-control')
    )), null);
    assert.deepEqual(managers.characterManager.getSnapshot(), characterBefore);
  } finally {
    restore();
  }
});

test('runtime Cards selection and scroll position survive normal app-shell owner rerenders', async () => {
  const managers = await createRuntimeCardsManagers(true);
  const { restore } = installFakeDocument();
  const previousHtmlInputElement = Reflect.get(globalThis, 'HTMLInputElement');
  Reflect.set(globalThis, 'HTMLInputElement', FakeDomElement);

  try {
    const root = document.createElement('div') as never;
    createAppShell(root, { managers });
    findAppViewTab(root, 'summary-sheet').dispatchEvent('click');
    findRuntimeTab(root, 'Cards').dispatchEvent('click');
    assertSelectedRuntimeTab(root, 'Cards');
    const cardsPanel = findRequiredElement(root, 'runtime-cards-panel');
    cardsPanel.scrollTop = 216;
    cardsPanel.dispatchEvent('scroll');

    managers.classFeatureManager.updateProfileCounter('primary', 'markedStress', 1);

    assertSelectedRuntimeTab(root, 'Cards');
    assert.equal(findRequiredElement(root, 'runtime-cards-panel').scrollTop, 216);
  } finally {
    if (typeof previousHtmlInputElement === 'undefined') {
      Reflect.deleteProperty(globalThis, 'HTMLInputElement');
    } else {
      Reflect.set(globalThis, 'HTMLInputElement', previousHtmlInputElement);
    }
    restore();
  }
});
