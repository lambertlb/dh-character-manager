import {createSyntheticPack} from '../../support/syntheticPack.ts';
import {
  test,
  assert,
  cloneRuntimePack,
  createPackFile,
  getPackClass,
  installFakeDocument,
  findFakeElement,
  findFakeElements,
  FakeDomElement,
  readRuntimePack,
} from '../../support/testSupport.ts';
import { createNotesBackgroundMessage } from '../../../src/app/views/notesBackgroundView.ts';
import { readClassPackReadModel } from '../../../src/app/packReadModels.ts';
import type { AppManagers, IProfileNotesState } from '../../../src/app/types.ts';

function createAppManagers(includeCompanion = false): AppManagers {
  let characterName = '';
  let selectedClassId: string | undefined;
  let packData: Record<string, unknown> | null = null;
  const profiles = [
    { id: 'primary', kind: 'character', label: 'Normal', baseValues: {}, playState: {}, progression: {} },
    ...(includeCompanion ? [{ id: 'profile-pip', kind: 'companion', label: 'Ranger Companion', baseValues: {}, playState: {}, progression: {} }] : []),
  ];
  let notes: IProfileNotesState[] = [];
  const copy = (profileId: string): IProfileNotesState => structuredClone(notes.find((entry) => entry.profileId === profileId) ?? {
    profileId, description: '', backgroundAnswers: [], connections: [], sessionNotes: [], freeform: '', portrait: null,
  });
  const replace = (next: IProfileNotesState): IProfileNotesState => {
    notes = notes.some((entry) => entry.profileId === next.profileId)
      ? notes.map((entry) => entry.profileId === next.profileId ? next : entry)
      : [...notes, next];
    return copy(next.profileId);
  };
  const managers = {
    characterManager: {
      createNewCharacter: (name: string) => { characterName = name; },
      getPlayState: () => ({ profiles: structuredClone(profiles) }),
    },
    settingsManager: {
      createNewCharacter: (name: string) => { characterName = name; },
      getSnapshot: () => ({ character: { document: { metadata: { name: characterName } } } }),
    },
    classManager: {
      setPrimaryClass: (id: string) => { selectedClassId = id || undefined; },
      getSnapshot: () => ({ primary: { classId: selectedClassId }, secondary: {} }),
    },
    heritageManager: { getSelectedTransformationId: () => null },
    packManager: {
      acceptCompiledPack: async ({candidate}: {candidate:Record<string,unknown>}) => { packData = structuredClone(candidate); return {kind:'accepted',changed:true}; },
      getClassPackReadModel: () => readClassPackReadModel(packData),
      getHeritagePackReadModel: () => ({ ancestries: [], communities: [], transformations: [] }),
    },
    notesManager: {
      getNotes: copy,
      setDescription: (profileId: string, description: string) => replace({ ...copy(profileId), description }),
      setFreeform: (profileId: string, freeform: string) => replace({ ...copy(profileId), freeform }),
      setPortrait: (profileId: string, portrait: IProfileNotesState['portrait']) => replace({ ...copy(profileId), portrait }),
      removePortrait: (profileId: string) => replace({ ...copy(profileId), portrait: null }),
      upsertBackgroundAnswer: (profileId: string, input: { id?: string; prompt: string; answer: string }) => {
        const current = copy(profileId);
        const id = input.id ?? `background-answer:${current.backgroundAnswers.length + 1}`;
        const entry = { id, prompt: input.prompt, answer: input.answer };
        const existing = current.backgroundAnswers.findIndex((item) => item.id === id);
        const backgroundAnswers = [...current.backgroundAnswers];
        if (existing >= 0) backgroundAnswers[existing] = entry; else backgroundAnswers.push(entry);
        return replace({ ...current, backgroundAnswers });
      },
      upsertConnection: (profileId: string, input: { id?: string; characterName: string; prompt: string; description: string }) => {
        const current = copy(profileId);
        const id = input.id ?? `connection:${current.connections.length + 1}`;
        const entry = { id, characterName: input.characterName, prompt: input.prompt, description: input.description };
        const existing = current.connections.findIndex((item) => item.id === id);
        const connections = [...current.connections];
        if (existing >= 0) connections[existing] = entry; else connections.push(entry);
        return replace({ ...current, connections });
      },
      addSessionNote: (profileId: string, text: string) => {
        const current = copy(profileId);
        return replace({ ...current, sessionNotes: [...current.sessionNotes, { id: `session-note:${current.sessionNotes.length + 1}`, text, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }] });
      },
      editSessionNote: (profileId: string, id: string, text: string) => {
        const current = copy(profileId);
        return replace({ ...current, sessionNotes: current.sessionNotes.map((entry) => entry.id === id ? { ...entry, text, updatedAt: new Date().toISOString() } : entry) });
      },
      deleteSessionNote: (profileId: string, id: string) => {
        const current = copy(profileId);
        return replace({ ...current, sessionNotes: current.sessionNotes.filter((entry) => entry.id !== id) });
      },
    },
  };
  return managers as unknown as AppManagers;
}

const NOTES_VIEW = {
  id: 'notes-background',
  label: 'Notes / Background',
  title: 'Notes / Background',
  description: 'Capture story notes, reminders, and freeform character background.',
};

function setFieldValue(root: FakeDomElement, field: string, value: string): void {
  const input = findFakeElement(root, (element) => element.dataset.field === field);
  assert.ok(input);
  input.value = value;
  input.dispatchEvent('input');
}

function createFakeImageFile(type: string, size: number): File {
  return {
    name: 'portrait-image',
    type,
    size,
  } as File;
}

function installFakePortraitBrowser({
  dataUrl = 'data:image/png;base64,input',
  width = 1024,
  height = 256,
  failRead = false,
  failImage = false,
}: {
  dataUrl?: string;
  width?: number;
  height?: number;
  failRead?: boolean;
  failImage?: boolean;
} = {}): { restore: () => void } {
  const previousFileReader = Reflect.get(globalThis, 'FileReader');
  const previousImage = Reflect.get(globalThis, 'Image');

  class FakeFileReader {
    result: string | ArrayBuffer | null = null;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;

    readAsDataURL(): void {
      if (failRead) {
        this.onerror?.();
        return;
      }

      this.result = dataUrl;
      this.onload?.();
    }
  }

  class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    naturalWidth = width;
    naturalHeight = height;
    width = width;
    height = height;

    set src(_value: string) {
      if (failImage) {
        this.onerror?.();
        return;
      }

      this.onload?.();
    }
  }

  Reflect.set(globalThis, 'FileReader', FakeFileReader);
  Reflect.set(globalThis, 'Image', FakeImage);

  return {
    restore: () => {
      restoreGlobal('FileReader', previousFileReader);
      restoreGlobal('Image', previousImage);
    },
  };
}

function restoreGlobal(key: string, previousValue: unknown): void {
  if (typeof previousValue === 'undefined') {
    Reflect.deleteProperty(globalThis, key);
    return;
  }

  Reflect.set(globalThis, key, previousValue);
}

async function flushPortraitUpload(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

test('Notes / Background view renders real compact sections without editable metadata fields', async () => {
  const { restore } = installFakeDocument();

  try {
    const managers = (await createAppManagers());
    managers.characterManager.createNewCharacter('Read Only Name', {
      id: 'core',
      name: 'Core',
      version: '1.0.0',
      description: 'Core pack',
      source: {
        kind: 'file',
        label: 'Local file',
      },
      counts: {},
    });
    managers.notesManager.setPortrait('primary', {
      mimeType: 'image/webp',
      dataUrl: 'data:image/webp;base64,abc123',
      updatedAt: '2026-06-19T00:00:00.000Z',
    });
    managers.notesManager.upsertBackgroundAnswer('primary', {
      prompt: 'What did you leave behind?',
      answer: 'A quiet village.',
    });
    managers.notesManager.upsertConnection('primary', {
      characterName: 'Marlowe',
      prompt: 'How are you connected?',
      description: 'We escaped together.',
    });
    const firstSessionNote = managers.notesManager.addSessionNote('primary', 'Found the blue key under the old chapel.')
      .sessionNotes[0]!;

    const element = createNotesBackgroundMessage(NOTES_VIEW, managers) as unknown as FakeDomElement;

    assert.match(element.textContent, /Portrait/i);
    assert.match(element.textContent, /Character Description/i);
    assert.match(element.textContent, /Background Questions/i);
    assert.match(element.textContent, /PC Connections/i);
    assert.match(element.textContent, /Session Notes/i);
    assert.match(element.textContent, new RegExp(firstSessionNote.createdAt.slice(0, 10)));
    assert.match(element.textContent, /Reminders \/ Scratchpad/i);
    assert.doesNotMatch(element.textContent, /Freeform Notes/i);
    assert.match(element.textContent, /Read Only Name/i);
    assert.equal(findFakeElement(element, (entry) => entry.dataset.field === 'name'), null);
    assert.equal(findFakeElement(element, (entry) => /pronoun/i.test(entry.textContent)), null);

    const setupPanel = findFakeElement(element, (entry) => entry.className.includes('notes-character-setup-panel'));
    const playPanel = findFakeElement(element, (entry) => entry.className.includes('notes-ongoing-play-panel'));
    assert.ok(setupPanel);
    assert.ok(playPanel);
    assert.match(setupPanel.textContent, /Portrait/i);
    assert.match(setupPanel.textContent, /Character Description/i);
    assert.match(setupPanel.textContent, /Background Questions/i);
    assert.match(setupPanel.textContent, /PC Connections/i);
    assert.doesNotMatch(setupPanel.textContent, /Reminders \/ Scratchpad/i);
    assert.doesNotMatch(setupPanel.textContent, /Session Notes/i);
    assert.match(playPanel.textContent, /Reminders \/ Scratchpad/i);
    assert.match(playPanel.textContent, /Session Notes/i);
    assert.doesNotMatch(playPanel.textContent, /Character Description/i);

    const portraitPreview = findFakeElement(element, (entry) => entry.className.includes('notes-portrait-preview-image'));
    assert.ok(portraitPreview);
    assert.equal(portraitPreview.attributes.get('src'), 'data:image/webp;base64,abc123');
    assert.equal(portraitPreview.attributes.get('alt'), 'Character portrait');

    const fileInput = findFakeElement(element, (entry) => entry.type === 'file' && entry.accept.includes('image/png'));
    assert.ok(fileInput);
    assert.equal(fileInput.hidden, true);
    assert.equal(findFakeElements(element, (entry) => entry.dataset.action === 'crop-portrait').length, 0);
    const sessionNoteText = findFakeElement(element, (entry) => entry.dataset.field === 'selected-session-note:text');
    assert.ok(sessionNoteText);
    assert.equal(sessionNoteText.value, 'Found the blue key under the old chapel.');
  } finally {
    restore();
  }
});

test('Notes / Background groups character setup saves and discard behavior through NotesManager', async () => {
  const { restore } = installFakeDocument();

  try {
    const managers = (await createAppManagers());
    await managers.packManager.acceptCompiledPack({candidate:readRuntimePack(),selection:{},documents:[]});
    managers.settingsManager.createNewCharacter('Notes Test');
    managers.classManager.setPrimaryClass('bard');
    const element = createNotesBackgroundMessage(NOTES_VIEW, managers) as unknown as FakeDomElement;

    const backgroundSave = findFakeElement(element, (entry) => entry.dataset.action === 'save-background');
    const backgroundDiscard = findFakeElement(element, (entry) => entry.dataset.action === 'discard-background');
    assert.ok(backgroundSave);
    assert.ok(backgroundDiscard);
    assert.equal(backgroundSave.disabled, true);
    assert.equal(backgroundDiscard.disabled, true);
    assert.equal(findFakeElement(element, (entry) => entry.dataset.action === 'save-description'), null);
    assert.equal(findFakeElement(element, (entry) => entry.dataset.action?.startsWith('save-background-prompt:') ?? false), null);
    assert.equal(findFakeElement(element, (entry) => entry.dataset.action?.startsWith('save-connection-prompt:') ?? false), null);

    setFieldValue(element, 'description', 'Keeps watch while everyone else sleeps.');
    setFieldValue(element, 'background-prompt:bard-background-question-1:answer', 'The teacher at the old playhouse.');
    setFieldValue(element, 'connection-prompt:bard-connection-question-1:characterName', 'Marlowe');
    setFieldValue(element, 'connection-prompt:bard-connection-question-1:description', 'We made the same bad bargain.');
    assert.equal(backgroundSave.disabled, false);
    assert.equal(backgroundDiscard.disabled, false);
    assert.equal(backgroundSave.className.includes('notes-save-button-dirty'), true);
    backgroundSave.dispatchEvent('click');

    assert.equal(managers.notesManager.getNotes('primary').description, 'Keeps watch while everyone else sleeps.');
    assert.deepEqual(managers.notesManager.getNotes('primary').backgroundAnswers, [{
      id: 'background-answer:1',
      prompt: createSyntheticPack().classes.find(row=>row.id==='bard')!.backgroundQuestionPrompts[0].text,
      answer: 'The teacher at the old playhouse.',
    }]);
    assert.deepEqual(managers.notesManager.getNotes('primary').connections, [{
      id: 'connection:1',
      characterName: 'Marlowe',
      prompt: createSyntheticPack().classes.find(row=>row.id==='bard')!.connectionQuestionPrompts[0].text,
      description: 'We made the same bad bargain.',
    }]);
    assert.equal('promptId' in managers.notesManager.getNotes('primary').backgroundAnswers[0]!, false);
    assert.equal('promptId' in managers.notesManager.getNotes('primary').connections[0]!, false);
    assert.equal(backgroundSave.disabled, true);
    assert.equal(backgroundDiscard.disabled, true);
    assert.equal(backgroundSave.className.includes('notes-save-button-dirty'), false);

    setFieldValue(element, 'description', 'A draft that should be discarded.');
    setFieldValue(element, 'background-prompt:bard-background-question-1:answer', 'Discard this answer.');
    backgroundDiscard.dispatchEvent('click');

    assert.equal(
      findFakeElement(element, (entry) => entry.dataset.field === 'description')?.value,
      'Keeps watch while everyone else sleeps.',
    );
    assert.equal(
      findFakeElement(element, (entry) => entry.dataset.field === 'background-prompt:bard-background-question-1:answer')?.value,
      'The teacher at the old playhouse.',
    );
    assert.equal(backgroundSave.disabled, true);
    assert.equal(backgroundDiscard.disabled, true);
  } finally {
    restore();
  }
});

test('Reminders / Scratchpad keeps local save and discard behavior', async () => {
  const { restore } = installFakeDocument();

  try {
    const managers = (await createAppManagers());
    managers.notesManager.setFreeform('primary', 'Remember the locked gate.');
    const element = createNotesBackgroundMessage(NOTES_VIEW, managers) as unknown as FakeDomElement;

    setFieldValue(element, 'freeform', 'Ask the GM about the locked gate.');
    const freeformSave = findFakeElement(element, (entry) => entry.dataset.action === 'save-freeform');
    const freeformDiscard = findFakeElement(element, (entry) => entry.dataset.action === 'discard-freeform');
    assert.ok(freeformSave);
    assert.ok(freeformDiscard);
    assert.equal(freeformSave.disabled, false);
    assert.equal(freeformDiscard.disabled, false);
    assert.equal(freeformSave.className.includes('notes-save-button-dirty'), true);
    freeformDiscard.dispatchEvent('click');
    assert.equal(findFakeElement(element, (entry) => entry.dataset.field === 'freeform')?.value, 'Remember the locked gate.');
    assert.equal(managers.notesManager.getNotes('primary').freeform, 'Remember the locked gate.');
    assert.equal(freeformSave.disabled, true);

    setFieldValue(element, 'freeform', 'Ask the GM about the locked gate.');
    freeformSave.dispatchEvent('click');
    assert.equal(managers.notesManager.getNotes('primary').freeform, 'Ask the GM about the locked gate.');
    assert.equal(freeformSave.disabled, true);
  } finally {
    restore();
  }
});

test('Session Notes use a compact master detail editor through NotesManager', async () => {
  const { restore } = installFakeDocument();

  try {
    const managers = (await createAppManagers());
    managers.notesManager.addSessionNote('primary', 'Found the blue key under the old chapel.');
    await new Promise((resolve) => setTimeout(resolve, 2));
    managers.notesManager.addSessionNote('primary', 'Opened the moonlit gate and marked the silver archway.');

    const orderedElement = createNotesBackgroundMessage(NOTES_VIEW, managers) as unknown as FakeDomElement;
    const sessionSection = findFakeElement(orderedElement, (entry) => entry.className.includes('notes-session-notes-section'));
    assert.ok(sessionSection);

    const addSessionNote = findFakeElement(sessionSection, (entry) => entry.dataset.action === 'add-session-note');
    const sessionSave = findFakeElement(sessionSection, (entry) => entry.dataset.action === 'save-selected-session-note');
    const sessionDelete = findFakeElement(sessionSection, (entry) => entry.dataset.action === 'delete-selected-session-note');
    assert.ok(addSessionNote);
    assert.ok(sessionSave);
    assert.ok(sessionDelete);
    assert.equal(sessionSave.disabled, true);
    assert.equal(sessionDelete.disabled, false);

    const sessionRows = findFakeElements(orderedElement, (entry) => (
      entry.dataset.sessionNoteId?.startsWith('session-note:') ?? false
    ));

    assert.equal(sessionRows.length, 2);
    assert.equal(sessionRows[0]?.dataset.sessionNoteId, 'session-note:2');
    assert.equal(sessionRows[1]?.dataset.sessionNoteId, 'session-note:1');
    assert.match(sessionRows[0]?.textContent ?? '', /Opened the moonlit gate/i);
    assert.doesNotMatch(sessionRows[0]?.textContent ?? '', /silver archway/i);
    assert.equal(findFakeElements(sessionSection, (entry) => entry.dataset.action?.startsWith('remove-session-note:') ?? false).length, 0);
    assert.equal(findFakeElements(sessionSection, (entry) => entry.dataset.action?.startsWith('save-session-note:') ?? false).length, 0);

    const selectedText = findFakeElement(sessionSection, (entry) => entry.dataset.field === 'selected-session-note:text');
    assert.ok(selectedText);
    assert.equal(selectedText.value, 'Opened the moonlit gate and marked the silver archway.');

    selectedText.value = 'Opened the moonlit gate and warned the others.';
    selectedText.dispatchEvent('input');
    assert.equal(sessionSave.disabled, false);
    assert.equal(sessionSave.className.includes('notes-save-button-dirty'), true);
    sessionSave.dispatchEvent('click');
    assert.equal(
      managers.notesManager.getNotes('primary').sessionNotes.find((note) => note.id === 'session-note:2')?.text,
      'Opened the moonlit gate and warned the others.',
    );
    assert.equal(sessionSave.disabled, true);

    const rowsAfterSave = findFakeElements(sessionSection, (entry) => (
      entry.dataset.sessionNoteId?.startsWith('session-note:') ?? false
    ));
    rowsAfterSave[1]?.dispatchEvent('click');
    const reselectedText = findFakeElement(sessionSection, (entry) => entry.dataset.field === 'selected-session-note:text');
    assert.ok(reselectedText);
    assert.equal(reselectedText.value, 'Found the blue key under the old chapel.');

    addSessionNote.dispatchEvent('click');
    assert.equal(managers.notesManager.getNotes('primary').sessionNotes.length, 3);
    const addedText = findFakeElement(sessionSection, (entry) => entry.dataset.field === 'selected-session-note:text');
    assert.ok(addedText);
    assert.equal(addedText.value, '');
    assert.equal(findFakeElements(sessionSection, (entry) => (
      entry.dataset.sessionNoteId === 'session-note:3'
        && entry.dataset.selected === 'true'
    )).length, 1);

    sessionDelete.dispatchEvent('click');
    assert.equal(managers.notesManager.getNotes('primary').sessionNotes.some((note) => note.id === 'session-note:3'), false);
  } finally {
    restore();
  }
});

test('Notes / Background uses selected class prompts for background answers and PC connections', async () => {
  const { restore } = installFakeDocument();

  try {
    const managers = (await createAppManagers());
    await managers.packManager.acceptCompiledPack({candidate:readRuntimePack(),selection:{},documents:[]});
    managers.settingsManager.createNewCharacter('Notes Test');
    managers.classManager.setPrimaryClass('bard');

    const element = createNotesBackgroundMessage(NOTES_VIEW, managers) as unknown as FakeDomElement;

    assert.equal(element.textContent.includes(createSyntheticPack().classes.find(row=>row.id==='bard')!.backgroundQuestionPrompts[0].text),true);
    assert.equal(element.textContent.includes(createSyntheticPack().classes.find(row=>row.id==='bard')!.connectionQuestionPrompts[0].text),true);
    assert.equal(findFakeElement(element, (entry) => entry.dataset.action === 'add-background-answer'), null);
    assert.equal(findFakeElement(element, (entry) => entry.dataset.action === 'add-connection'), null);

    setFieldValue(element, 'background-prompt:bard-background-question-1:answer', 'The teacher at the old playhouse.');
    const backgroundSave = findFakeElement(element, (entry) => entry.dataset.action === 'save-background');
    assert.ok(backgroundSave);
    backgroundSave.dispatchEvent('click');
    assert.deepEqual(managers.notesManager.getNotes('primary').backgroundAnswers, [{
      id: 'background-answer:1',
      prompt: createSyntheticPack().classes.find(row=>row.id==='bard')!.backgroundQuestionPrompts[0].text,
      answer: 'The teacher at the old playhouse.',
    }]);
    assert.equal('promptId' in managers.notesManager.getNotes('primary').backgroundAnswers[0]!, false);

    setFieldValue(element, 'connection-prompt:bard-connection-question-1:characterName', 'Marlowe');
    setFieldValue(element, 'connection-prompt:bard-connection-question-1:description', 'We made the same bad bargain.');
    backgroundSave.dispatchEvent('click');
    assert.deepEqual(managers.notesManager.getNotes('primary').connections, [{
      id: 'connection:1',
      characterName: 'Marlowe',
      prompt: createSyntheticPack().classes.find(row=>row.id==='bard')!.connectionQuestionPrompts[0].text,
      description: 'We made the same bad bargain.',
    }]);
    assert.equal('promptId' in managers.notesManager.getNotes('primary').connections[0]!, false);
    assert.equal(findFakeElements(element, (entry) => entry.dataset.action?.startsWith('remove-background') ?? false).length, 0);
    assert.equal(findFakeElements(element, (entry) => entry.dataset.action?.startsWith('remove-connection') ?? false).length, 0);
  } finally {
    restore();
  }
});

test('Notes / Background shows unavailable prompt states without class prompt metadata', async () => {
  const { restore } = installFakeDocument();

  try {
    const noPackManagers = (await createAppManagers());
    const noPackElement = createNotesBackgroundMessage(NOTES_VIEW, noPackManagers) as unknown as FakeDomElement;
    assert.match(noPackElement.textContent, /Select a class from a loaded pack to answer background prompts/i);
    assert.match(noPackElement.textContent, /Select a class from a loaded pack to answer connection prompts/i);

    const noClassManagers = (await createAppManagers());
    await noClassManagers.packManager.acceptCompiledPack({candidate:readRuntimePack(),selection:{},documents:[]});
    const noClassElement = createNotesBackgroundMessage(NOTES_VIEW, noClassManagers) as unknown as FakeDomElement;
    assert.match(noClassElement.textContent, /Select a class from a loaded pack to answer background prompts/i);
    assert.match(noClassElement.textContent, /Select a class from a loaded pack to answer connection prompts/i);

    const noPromptPack = cloneRuntimePack();
    const bard = getPackClass(noPromptPack, 'bard');
    bard.backgroundQuestionPrompts = [];
    bard.connectionQuestionPrompts = [];

    const noPromptManagers = (await createAppManagers());
    await noPromptManagers.packManager.acceptCompiledPack({candidate:noPromptPack,selection:{},documents:[]});
    noPromptManagers.settingsManager.createNewCharacter('Notes Test');
    noPromptManagers.classManager.setPrimaryClass('bard');
    const noPromptElement = createNotesBackgroundMessage(NOTES_VIEW, noPromptManagers) as unknown as FakeDomElement;
    assert.match(noPromptElement.textContent, /No background prompt metadata is available for Bard/i);
    assert.match(noPromptElement.textContent, /No connection prompt metadata is available for Bard/i);
  } finally {
    restore();
  }
});

test('Notes / Background portrait controls preview stored metadata and remove through NotesManager', async () => {
  const { restore } = installFakeDocument();

  try {
    const managers = (await createAppManagers());
    managers.notesManager.setPortrait('primary', {
      mimeType: 'image/webp',
      dataUrl: 'data:image/webp;base64,portrait',
      updatedAt: '2026-06-19T00:00:00.000Z',
    });

    const element = createNotesBackgroundMessage(NOTES_VIEW, managers) as unknown as FakeDomElement;
    const replaceButton = findFakeElement(element, (entry) => entry.dataset.action === 'replace-portrait');
    const removeButton = findFakeElement(element, (entry) => entry.dataset.action === 'remove-portrait');
    assert.ok(replaceButton);
    assert.ok(removeButton);
    assert.equal(replaceButton.disabled, false);
    assert.equal(removeButton.disabled, false);

    removeButton.dispatchEvent('click');
    assert.equal(managers.notesManager.getNotes('primary').portrait, null);
  } finally {
    restore();
  }
});

test('Notes / Background portrait upload resizes, compresses, previews, and replaces through NotesManager', async () => {
  let webpDataUrl = 'data:image/webp;base64,compressed-webp';
  const { restore, canvasElements } = installFakeDocument({
    createCanvasDataUrl: (_canvas, mimeType) => (
      mimeType === 'image/webp'
        ? webpDataUrl
        : 'data:image/jpeg;base64,compressed-jpeg'
    ),
  });
  const portraitBrowser = installFakePortraitBrowser();

  try {
    const managers = (await createAppManagers());
    const element = createNotesBackgroundMessage(NOTES_VIEW, managers) as unknown as FakeDomElement;
    const addButton = findFakeElement(element, (entry) => entry.dataset.action === 'add-portrait');
    const fileInput = findFakeElement(element, (entry) => entry.type === 'file');
    assert.ok(addButton);
    assert.ok(fileInput);
    assert.equal(addButton.disabled, false);
    assert.match(fileInput.accept, /image\/png/);
    assert.match(fileInput.accept, /image\/jpeg/);
    assert.match(fileInput.accept, /image\/webp/);

    fileInput.files = [createFakeImageFile('image/png', 4096)];
    fileInput.dispatchEvent('change');
    await flushPortraitUpload();

    assert.deepEqual(managers.notesManager.getNotes('primary').portrait, {
      mimeType: 'image/webp',
      dataUrl: 'data:image/webp;base64,compressed-webp',
      updatedAt: managers.notesManager.getNotes('primary').portrait?.updatedAt,
    });
    assert.match(managers.notesManager.getNotes('primary').portrait?.updatedAt ?? '', /^\d{4}-\d{2}-\d{2}T/);
    assert.equal(canvasElements[0]?.width, 512);
    assert.equal(canvasElements[0]?.height, 128);
    assert.deepEqual(canvasElements[0]?.toDataUrlCalls[0], {
      mimeType: 'image/webp',
      quality: 0.75,
      width: 512,
      height: 128,
    });

    const preview = findFakeElement(element, (entry) => entry.className.includes('notes-portrait-preview-image'));
    assert.ok(preview);
    assert.equal(preview.attributes.get('src'), 'data:image/webp;base64,compressed-webp');
    assert.equal(findFakeElement(element, (entry) => entry.dataset.action === 'replace-portrait')?.disabled, false);

    webpDataUrl = 'data:image/webp;base64,replacement-webp';
    fileInput.files = [createFakeImageFile('image/jpeg', 4096)];
    fileInput.dispatchEvent('change');
    await flushPortraitUpload();

    assert.equal(managers.notesManager.getNotes('primary').portrait?.dataUrl, 'data:image/webp;base64,replacement-webp');
    assert.equal(managers.notesManager.getNotes('primary').portrait?.mimeType, 'image/webp');
  } finally {
    portraitBrowser.restore();
    restore();
  }
});

test('Notes / Background portrait upload falls back to JPEG when WebP output is unavailable', async () => {
  const { restore } = installFakeDocument({
    createCanvasDataUrl: (_canvas, mimeType) => (
      mimeType === 'image/webp'
        ? 'data:image/png;base64,browser-fallback'
        : 'data:image/jpeg;base64,compressed-jpeg'
    ),
  });
  const portraitBrowser = installFakePortraitBrowser({ width: 320, height: 640 });

  try {
    const managers = (await createAppManagers());
    const element = createNotesBackgroundMessage(NOTES_VIEW, managers) as unknown as FakeDomElement;
    const fileInput = findFakeElement(element, (entry) => entry.type === 'file');
    assert.ok(fileInput);

    fileInput.files = [createFakeImageFile('image/webp', 4096)];
    fileInput.dispatchEvent('change');
    await flushPortraitUpload();

    assert.equal(managers.notesManager.getNotes('primary').portrait?.mimeType, 'image/jpeg');
    assert.equal(managers.notesManager.getNotes('primary').portrait?.dataUrl, 'data:image/jpeg;base64,compressed-jpeg');
  } finally {
    portraitBrowser.restore();
    restore();
  }
});

test('Notes / Background portrait upload reports unsupported type, oversized image, and compression failures', async () => {
  const { restore } = installFakeDocument({
    createCanvasDataUrl: () => {
      throw new Error('canvas export failed');
    },
  });
  const portraitBrowser = installFakePortraitBrowser();

  try {
    const managers = (await createAppManagers());
    const element = createNotesBackgroundMessage(NOTES_VIEW, managers) as unknown as FakeDomElement;
    const fileInput = findFakeElement(element, (entry) => entry.type === 'file');
    assert.ok(fileInput);

    fileInput.files = [createFakeImageFile('text/plain', 100)];
    fileInput.dispatchEvent('change');
    await flushPortraitUpload();
    assert.match(element.textContent, /Unsupported file type/);
    assert.equal(managers.notesManager.getNotes('primary').portrait, null);

    fileInput.files = [createFakeImageFile('image/png', 10 * 1024 * 1024 + 1)];
    fileInput.dispatchEvent('change');
    await flushPortraitUpload();
    assert.match(element.textContent, /Image too large/);
    assert.equal(managers.notesManager.getNotes('primary').portrait, null);

    fileInput.files = [createFakeImageFile('image/png', 4096)];
    fileInput.dispatchEvent('change');
    await flushPortraitUpload();
    assert.match(element.textContent, /Compression failed/);
    assert.equal(managers.notesManager.getNotes('primary').portrait, null);
  } finally {
    portraitBrowser.restore();
    restore();
  }
});

test('Notes / Background portrait preview accepts dropped image files through the portrait upload path', async () => {
  const { restore, canvasElements } = installFakeDocument({
    createCanvasDataUrl: (_canvas, mimeType) => (
      mimeType === 'image/webp'
        ? 'data:image/webp;base64,dropped-webp'
        : 'data:image/jpeg;base64,dropped-jpeg'
    ),
  });
  const portraitBrowser = installFakePortraitBrowser({ width: 256, height: 1024 });

  try {
    const managers = (await createAppManagers());
    const element = createNotesBackgroundMessage(NOTES_VIEW, managers) as unknown as FakeDomElement;
    const portraitPreview = findFakeElement(element, (entry) => entry.className.includes('notes-portrait-preview'));
    assert.ok(portraitPreview);

    let prevented = false;
    portraitPreview.dispatchEvent('drop', {
      preventDefault: () => {
        prevented = true;
      },
      dataTransfer: {
        files: [createFakeImageFile('image/png', 4096)],
      },
    });
    await flushPortraitUpload();

    assert.equal(prevented, true);
    assert.deepEqual(managers.notesManager.getNotes('primary').portrait, {
      mimeType: 'image/webp',
      dataUrl: 'data:image/webp;base64,dropped-webp',
      updatedAt: managers.notesManager.getNotes('primary').portrait?.updatedAt,
    });
    assert.equal(canvasElements[0]?.width, 128);
    assert.equal(canvasElements[0]?.height, 512);
    const previewImage = findFakeElement(element, (entry) => entry.className.includes('notes-portrait-preview-image'));
    assert.ok(previewImage);
    assert.equal(previewImage.attributes.get('src'), 'data:image/webp;base64,dropped-webp');
    assert.equal(findFakeElement(element, (entry) => entry.dataset.action === 'replace-portrait')?.disabled, false);
  } finally {
    portraitBrowser.restore();
    restore();
  }
});

test('Notes / Background dropped portrait files report the same validation failures as picker uploads', async () => {
  const { restore } = installFakeDocument({
    createCanvasDataUrl: () => {
      throw new Error('canvas export failed');
    },
  });
  const portraitBrowser = installFakePortraitBrowser();

  try {
    const managers = (await createAppManagers());
    const element = createNotesBackgroundMessage(NOTES_VIEW, managers) as unknown as FakeDomElement;
    const portraitPreview = findFakeElement(element, (entry) => entry.className.includes('notes-portrait-preview'));
    assert.ok(portraitPreview);

    portraitPreview.dispatchEvent('drop', {
      preventDefault: () => undefined,
      dataTransfer: {
        files: [createFakeImageFile('text/plain', 100)],
      },
    });
    await flushPortraitUpload();
    assert.match(element.textContent, /Unsupported file type/);
    assert.equal(managers.notesManager.getNotes('primary').portrait, null);

    portraitPreview.dispatchEvent('drop', {
      preventDefault: () => undefined,
      dataTransfer: {
        files: [createFakeImageFile('image/png', 10 * 1024 * 1024 + 1)],
      },
    });
    await flushPortraitUpload();
    assert.match(element.textContent, /Image too large/);
    assert.equal(managers.notesManager.getNotes('primary').portrait, null);

    portraitPreview.dispatchEvent('drop', {
      preventDefault: () => undefined,
      dataTransfer: {
        files: [createFakeImageFile('image/png', 4096)],
      },
    });
    await flushPortraitUpload();
    assert.match(element.textContent, /Compression failed/);
    assert.equal(managers.notesManager.getNotes('primary').portrait, null);
  } finally {
    portraitBrowser.restore();
    restore();
  }
});

test('Notes / Background reuses exact-profile selection and limits attached profiles to portrait and description', async () => {
  const { restore } = installFakeDocument();
  try {
    const managers = (await createAppManagers(true));
    managers.notesManager.setDescription('primary', 'Primary description');
    managers.notesManager.setFreeform('primary', 'Primary scratchpad');
    managers.notesManager.setDescription('profile-pip', 'Companion description');
    managers.notesManager.setPortrait('profile-pip', {
      mimeType: 'image/webp', dataUrl: 'data:image/webp;base64,pip', updatedAt: 'now',
    });
    const session = { profileId: 'primary' };
    const selections: string[] = [];
    const render = () => createNotesBackgroundMessage(
      NOTES_VIEW,
      managers,
      session,
      (profileId) => selections.push(profileId),
    ) as unknown as FakeDomElement;

    const primary = render();
    const selector = findFakeElement(primary, (entry) => entry.dataset.action === 'select-notes-profile');
    assert.ok(selector);
    assert.deepEqual(selector.children.map((option) => option.textContent), ['Character', 'Ranger Companion']);
    for (const section of ['Background Questions', 'PC Connections', 'Session Notes', 'Reminders / Scratchpad']) {
      assert.match(primary.textContent, new RegExp(section.replace('/', '\\/')));
    }

    selector.value = 'profile-pip';
    selector.dispatchEvent('change');
    assert.deepEqual(selections, ['profile-pip']);
    const companion = render();
    assert.match(companion.textContent, /Portrait.*Character Description/s);
    assert.doesNotMatch(companion.textContent, /Background Questions|PC Connections|Session Notes|Reminders \/ Scratchpad/);
    const description = findFakeElement(companion, (entry) => entry.dataset.field === 'description');
    assert.equal(description?.value, 'Companion description');
    assert.equal(findFakeElement(companion, (entry) => entry.attributes.get('src') === 'data:image/webp;base64,pip')?.tagName, 'img');
    description!.value = 'Updated companion description';
    description!.dispatchEvent('input');
    findFakeElement(companion, (entry) => entry.dataset.action === 'save-description')!.click();
    assert.equal(managers.notesManager.getNotes('profile-pip').description, 'Updated companion description');
    assert.equal(managers.notesManager.getNotes('primary').description, 'Primary description');
    assert.equal(managers.notesManager.getNotes('primary').freeform, 'Primary scratchpad');
  } finally { restore(); }
});


test('Transformation prompt source label is display-only and existing raw-text answers remain matched', async () => {
  const { restore } = installFakeDocument();
  try {
    const owners = (await createAppManagers());
    Object.assign(owners.heritageManager, { getSelectedTransformationId: () => 'spirit' });
    Object.assign(owners.packManager, { getHeritagePackReadModel: () => ({ ancestries: [], communities: [], transformations: [{ id: 'spirit', name: 'Spirit', text: '', features: [], questions: [{ id: 'memory', text: 'What remains?' }] }] }) });
    owners.notesManager.upsertBackgroundAnswer('primary', { prompt: 'What remains?', answer: 'My memory.' });
    const root = createNotesBackgroundMessage({ id: 'notes', label: 'Notes', title: 'Notes', description: '' }, owners) as unknown as FakeDomElement;
    assert.match(root.textContent, /Transformation: Spirit.*What remains/s);
    const answer = findFakeElement(root, (entry) => entry.dataset.field === 'background-prompt:memory:answer');
    assert.equal(answer?.value, 'My memory.');
    assert.equal(owners.notesManager.getNotes('primary').backgroundAnswers[0].prompt, 'What remains?');
  } finally { restore(); }
});
