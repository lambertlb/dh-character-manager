import {
  assert,
  createAppManagers,
  createRuntimePackFile,
  findFakeElement,
  findFakeElements,
  installFakeDocument,
  test,
} from '../../support/testSupport.ts';
import type { AppManagers, AppView, CharacterSheetLowerTab } from '../../../src/app/types.ts';
import { createCharacterSheetMessage } from '../../../src/app/views/characterSheetView.ts';

const RUNTIME_VIEW: AppView = {
  id: 'summary-sheet',
  label: 'Summary / Sheet',
  title: 'Summary / Sheet',
  description: 'Show the assembled character sheet and play-focused summary.',
};

async function createCharacterInfoManagers(complete: boolean): Promise<AppManagers> {
  const managers = createAppManagers();

  await managers.packManager.loadPackFromFile(createRuntimePackFile());
  managers.settingsManager.createNewCharacter('Vesper Vale');

  if (complete) {
    managers.classManager.setPrimaryClass('bard');
    managers.classManager.setPrimarySubclass('wordsmith');
    managers.heritageManager.setPrimaryAncestry('elf');
    managers.heritageManager.setCommunity('highborne');
    managers.levelingManager.setLevel(2, managers.packManager.getLevelingPackReadModel().tiers);
    managers.notesManager.setDescription('primary', 'A silver-tongued court musician with a dangerous secret.');
    managers.notesManager.setPortrait('primary', {
      mimeType: 'image/webp',
      dataUrl: 'data:image/webp;base64,cG9ydHJhaXQ=',
      updatedAt: '2026-07-11T00:00:00.000Z',
    });
    managers.notesManager.setFreeform('primary', 'Private reminder text');
    managers.notesManager.addSessionNote('primary', 'Private session note');
    managers.notesManager.upsertBackgroundAnswer('primary', {
      prompt: 'What did you leave behind?',
      answer: 'Private background answer',
    });
    managers.notesManager.upsertConnection('primary', {
      characterName: 'Rowan',
      prompt: 'Who knows your secret?',
      description: 'Private connection answer',
    });
    managers.domainCardsManager.acquireCard('domain-codex-book-of-ava');
  }

  return managers;
}

function hasClass(element: { className: string }, className: string): boolean {
  return element.className.split(/\s+/).includes(className);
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

function runtimeTabLabels(root: never): string[] {
  return findFakeElements(root, (entry) => (
    hasClass(entry, 'runtime-sheet-tab')
      && entry.attributes.get('role') === 'tab'
  )).map((entry) => entry.textContent);
}

function findRequiredElement(root: never, className: string) {
  const element = findFakeElement(root, (entry) => hasClass(entry, className));
  assert.notEqual(element, null, `Expected ${className} to render`);
  return element;
}

function openCharacterInfoTab(root: never): void {
  findRuntimeTab(root, 'Character Info').dispatchEvent('click');
}

test('runtime Character Info tab is always available and uses session-only lower-tab selection', async () => {
  const managers = await createCharacterInfoManagers(false);
  const characterBefore = structuredClone(managers.characterManager.getSnapshot());
  const selectedTabs: CharacterSheetLowerTab[] = [];
  const { restore } = installFakeDocument();

  try {
    const directElement = createCharacterSheetMessage(
      RUNTIME_VIEW,
      managers,
      undefined,
      (tab) => selectedTabs.push(tab),
    ) as never;

    assert.deepEqual(runtimeTabLabels(directElement), ['Sheet', 'Cards', 'Character Info', 'Effects', 'Rest']);
    openCharacterInfoTab(directElement);
    assert.deepEqual(selectedTabs, ['character-info']);

    const restoredElement = createCharacterSheetMessage(
      RUNTIME_VIEW,
      managers,
      { selectedLowerTab: 'character-info' },
    ) as never;
    const selected = findFakeElements(restoredElement, (entry) => (
      hasClass(entry, 'runtime-sheet-tab')
        && entry.attributes.get('aria-selected') === 'true'
    ));

    assert.deepEqual(selected.map((entry) => entry.textContent), ['Character Info']);
    assert.notEqual(findRequiredElement(restoredElement, 'runtime-character-info-panel'), null);
    assert.deepEqual(managers.characterManager.getSnapshot(), characterBefore);
  } finally {
    restore();
  }
});

test('runtime Character Info renders complete owner-backed reference content in approved section order', async () => {
  const managers = await createCharacterInfoManagers(true);
  const characterBefore = structuredClone(managers.characterManager.getSnapshot());
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    openCharacterInfoTab(element);

    const panel = findRequiredElement(element, 'runtime-character-info-panel');
    const sectionTitles = findFakeElements(panel as never, (entry) => (
      hasClass(entry, 'runtime-character-info-section-title')
    )).map((entry) => entry.textContent);
    const portrait = findRequiredElement(panel as never, 'runtime-character-info-portrait');

    assert.deepEqual(sectionTitles, ['Character', 'Description', 'Heritage', 'Class / Subclass']);
    assert.equal(portrait.tagName, 'img');
    assert.equal(portrait.attributes.get('src'), 'data:image/webp;base64,cG9ydHJhaXQ=');
    assert.equal(portrait.attributes.get('alt'), 'Portrait of Vesper Vale');
    assert.ok(panel.textContent.includes('Vesper Vale'));
    assert.ok(panel.textContent.includes('Level2'));
    assert.ok(panel.textContent.includes('Bard'));
    assert.ok(panel.textContent.includes('Wordsmith'));
    assert.ok(panel.textContent.includes('Elf'));
    assert.ok(panel.textContent.includes('Highborne'));
    assert.ok(panel.textContent.includes('A silver-tongued court musician with a dangerous secret.'));
    assert.ok(panel.textContent.includes('Quick Reactions'));
    assert.ok(panel.textContent.includes('Celestial Trance'));
    assert.ok(panel.textContent.includes('Privilege'));
    assert.ok(panel.textContent.includes('masters of captivation'));
    assert.ok(panel.textContent.includes('clever wordplay'));
    assert.ok(panel.textContent.includes('Rousing Speech'));
    assert.ok(panel.textContent.includes('Rally'));
    assert.equal(panel.textContent.includes('Private'), false);
    assert.equal(panel.textContent.includes('Book of Ava'), false);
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

test('runtime Character Info keeps every section visible with approved incomplete reminders', async () => {
  const managers = await createCharacterInfoManagers(false);
  managers.notesManager.setDescription('primary', '   ');
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    openCharacterInfoTab(element);

    const panel = findRequiredElement(element, 'runtime-character-info-panel');
    const sectionTitles = findFakeElements(panel as never, (entry) => (
      hasClass(entry, 'runtime-character-info-section-title')
    )).map((entry) => entry.textContent);

    assert.deepEqual(sectionTitles, ['Character', 'Description', 'Heritage', 'Class / Subclass']);
    assert.ok(panel.textContent.includes('No portrait added'));
    assert.ok(panel.textContent.includes('No description added'));
    assert.ok(panel.textContent.includes('Class not selected'));
    assert.ok(panel.textContent.includes('Subclass not selected'));
    assert.ok(panel.textContent.includes('Ancestry not selected'));
    assert.ok(panel.textContent.includes('Community not selected'));
  } finally {
    restore();
  }
});
