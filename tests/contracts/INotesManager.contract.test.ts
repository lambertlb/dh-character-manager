import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import {
  test,
  assert,
  createAppEventBus,
  createCharacterFile,
  createManagers,
  CharacterManager,
  PROJECT_ROOT,
} from '../support/testSupport.ts';

type SourceFile = {
  path: string;
  source: string;
};

const SOURCE_ROOT = join(PROJECT_ROOT, 'src', 'app');

function readSource(path: string): string {
  return readFileSync(join(PROJECT_ROOT, path), 'utf8');
}

function readAppSources(directory = SOURCE_ROOT): SourceFile[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolutePath = join(directory, entry.name);

    if (entry.isDirectory()) {
      return readAppSources(absolutePath);
    }

    if (!entry.isFile() || !entry.name.endsWith('.ts')) {
      return [];
    }

    return [{
      path: relative(PROJECT_ROOT, absolutePath),
      source: readFileSync(absolutePath, 'utf8'),
    }];
  });
}

function declaration(source: string, name: string): string {
  return new RegExp(`export\\s+(?:interface|type)\\s+${name}\\b[\\s\\S]*?(?=\\nexport\\s+(?:interface|type)|\\n$)`)
    .exec(source)?.[0] ?? '';
}

function createPackSummary() {
  return {
    id: 'core',
    name: 'Core',
    version: '1.0.0',
    description: 'Core pack',
    source: {
      kind: 'file' as const,
      label: 'Local file',
    },
    counts: {},
  };
}

function createCanonicalCharacterDocument(notes: unknown) {
  const document = createManagers().characterManager.getSnapshot().document;
  return { ...document, notes };
}

function assertOnlyKeys(value: Record<string, unknown>, allowedKeys: string[], label: string): void {
  assert.deepEqual(Object.keys(value).sort(), [...allowedKeys].sort(), `${label} should only expose its canonical keys`);
}

test('new characters persist the canonical Notes / Background shape', () => {
  const characterManager = new CharacterManager({ eventBus: createAppEventBus() });

  characterManager.createNewCharacter('Metadata Name', createPackSummary());

  const document = characterManager.getSnapshot().document;
  assert.deepEqual(document.notes, []);
  assert.equal(document.metadata.name, 'Metadata Name');
});

test('imported Notes / Background state keeps only canonical child shapes', async () => {
  const characterManager = new CharacterManager({ eventBus: createAppEventBus() });

  await characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify(createCanonicalCharacterDocument([{
    profileId: 'primary',
    description: 'A careful description.',
    backgroundAnswers: [{
      id: 'background-answer:1',
      prompt: 'What did you leave behind?',
      answer: 'A locked room.',
    }],
    connections: [{
      id: 'connection:1',
      characterName: 'Maris',
      prompt: 'How are you connected?',
      description: 'We survived the same road.',
    }],
    sessionNotes: [{
      id: 'session-note:1',
      text: 'Found the blue key under the old chapel.',
      createdAt: '2026-06-20T00:00:00.000Z',
      updatedAt: '2026-06-20T01:00:00.000Z',
    }],
    freeform: 'Remember the blue key.',
    portrait: {
      mimeType: 'image/webp',
      dataUrl: 'data:image/webp;base64,AAAA',
      updatedAt: '2026-06-19T00:00:00.000Z',
    },
  }]))));

  const notes = characterManager.getSnapshot().document.notes[0]!;

  assertOnlyKeys(notes, ['profileId', 'description', 'backgroundAnswers', 'connections', 'sessionNotes', 'freeform', 'portrait'], 'notes state');
  assertOnlyKeys(notes.backgroundAnswers[0]!, ['id', 'prompt', 'answer'], 'background answer');
  assertOnlyKeys(notes.connections[0]!, ['id', 'characterName', 'prompt', 'description'], 'connection');
  assertOnlyKeys(notes.sessionNotes[0]!, ['id', 'text', 'createdAt', 'updatedAt'], 'session note');
  assertOnlyKeys(notes.portrait!, ['mimeType', 'dataUrl', 'updatedAt'], 'portrait metadata');
});

test('import rejects ad hoc Notes / Background fields and child shapes', async () => {
  const characterManager = new CharacterManager({ eventBus: createAppEventBus() });

  await characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify(createCanonicalCharacterDocument([{
    profileId: 'primary',
    description: 'A careful description.',
    background: 'loose text',
    backgroundAnswers: [],
    connections: [],
    sessionNotes: [],
    freeform: '',
    portrait: null,
    pronouns: 'they/them',
  }]))));

  assert.match(characterManager.getSnapshot().error ?? '', /Character notes (?:contains|has) unsupported/);

  await characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify(createCanonicalCharacterDocument([{
    profileId: 'primary',
    description: '',
    backgroundAnswers: [{
      id: 'background-answer:1',
      question: 'Ad hoc prompt field.',
      answer: '',
    }],
    connections: [],
    sessionNotes: [],
    freeform: '',
    portrait: null,
  }]))));

  assert.match(
    characterManager.getSnapshot().error ?? '',
    /Character notes backgroundAnswers entries (?:must contain id, prompt, and answer strings|contain|has unsupported)/,
  );
});

test('Notes contracts expose one owner boundary and no app-facing pronouns', () => {
  const typesSource = readSource('src/app/types.ts');
  const notesState = declaration(typesSource, 'IProfileNotesState');
  const backgroundAnswer = declaration(typesSource, 'ICharacterNotesBackgroundAnswer');
  const connection = declaration(typesSource, 'ICharacterNotesConnection');
  const sessionNote = declaration(typesSource, 'ICharacterSessionNote');
  const portrait = declaration(typesSource, 'ICharacterPortraitMetadata');
  const notesManager = declaration(typesSource, 'INotesManager');
  const characterManager = declaration(typesSource, 'ICharacterManager');
  const storageManager = declaration(typesSource, 'ICharacterStorageManager');
  const appManagers = declaration(typesSource, 'AppManagers');

  assert.match(notesState, /profileId: string/);
  assert.match(notesState, /description: string/);
  assert.match(notesState, /backgroundAnswers: ICharacterNotesBackgroundAnswer\[\]/);
  assert.match(notesState, /connections: ICharacterNotesConnection\[\]/);
  assert.match(notesState, /sessionNotes: ICharacterSessionNote\[\]/);
  assert.match(notesState, /freeform: string/);
  assert.match(notesState, /portrait: ICharacterPortraitMetadata \| null/);
  assert.doesNotMatch(notesState, /\bname\b|\bpronouns?\b/i);

  assert.match(backgroundAnswer, /id: string/);
  assert.match(backgroundAnswer, /prompt: string/);
  assert.match(backgroundAnswer, /answer: string/);
  assert.match(connection, /id: string/);
  assert.match(connection, /characterName: string/);
  assert.match(connection, /prompt: string/);
  assert.match(connection, /description: string/);
  assert.match(sessionNote, /id: string/);
  assert.match(sessionNote, /text: string/);
  assert.match(sessionNote, /createdAt: string/);
  assert.match(sessionNote, /updatedAt: string/);
  assert.match(portrait, /mimeType: string/);
  assert.match(portrait, /dataUrl: string/);
  assert.match(portrait, /updatedAt: string/);

  assert.match(notesManager, /getNotes\(profileId: string\): IProfileNotesState/);
  assert.match(notesManager, /setDescription\(profileId: string, description: string\): IProfileNotesState/);
  assert.match(notesManager, /upsertBackgroundAnswer\(profileId: string, input: ICharacterNotesBackgroundAnswerInput\): IProfileNotesState/);
  assert.match(notesManager, /upsertConnection\(profileId: string, input: ICharacterNotesConnectionInput\): IProfileNotesState/);
  assert.match(notesManager, /addSessionNote\(profileId: string, text: string\): IProfileNotesState/);
  assert.match(notesManager, /editSessionNote\(profileId: string, id: string, text: string\): IProfileNotesState/);
  assert.match(notesManager, /deleteSessionNote\(profileId: string, id: string\): IProfileNotesState/);
  assert.match(notesManager, /setFreeform\(profileId: string, freeform: string\): IProfileNotesState/);
  assert.match(notesManager, /setPortrait\(profileId: string, portrait: ICharacterPortraitMetadata \| null\): IProfileNotesState/);
  assert.doesNotMatch(notesManager, /replaceNotesState/);

  assert.match(characterManager, /getNotesState\(\): IProfileNotesState\[\]/);
  assert.doesNotMatch(characterManager, /replaceNotesState/);
  assert.match(storageManager, /replaceNotesState\(notes: IProfileNotesState\[\]\): CharacterState/);
  assert.match(appManagers, /notesManager: INotesManager/);
  assert.match(appManagers, /characterManager: ICharacterManager/);
});

test('views cannot replace the notes slice or render editable character-name fields in Notes / Background', () => {
  const appFiles = readAppSources().filter((file) => (
    file.path.startsWith('src/app/views/')
      || file.path.startsWith('src/app/shell/')
      || file.path === 'src/app/createAppShell.ts'
  ));
  const illegalNotesBypasses = appFiles.flatMap((file) => (
    file.source.match(/(?:replaceNotesState|document\.notes)/g) ?? []
  ).map((match) => `${file.path}: ${match}`));
  const notesViewSources = appFiles.filter((file) => (
    file.source.includes('notes-background')
      || file.source.includes('Notes / Background')
      || file.path.toLowerCase().includes('notes')
  ));
  const editableNameMatches = notesViewSources.flatMap((file) => (
    file.source.match(/(?:name=["']characterName["']|name=["']name["']|character-name|Character Name|metadata\.name)/g) ?? []
  ).map((match) => `${file.path}: ${match}`));

  assert.deepEqual(illegalNotesBypasses, [], 'views and shell should not bypass NotesManager ownership');
  assert.deepEqual(editableNameMatches, [], 'Notes / Background should not render an editable character-name field');
});
