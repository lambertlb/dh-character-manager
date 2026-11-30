import {
  test,
  assert,
  createAppManagers,
  createCharacterFile,
} from '../../support/testSupport.ts';

function createCanonicalCharacterDocument(notes: Record<string, unknown>) {
  return {
    schemaVersion: 1,
    metadata: {
      name: 'Notes Persistence',
      packId: 'core',
      packName: 'Core',
      packVersion: '1.0.0',
      packSourceLabel: 'Local file',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    build: {
      classState: {
        primary: { slot: 'primary', source: 'base' },
        secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
      },
      heritage: {
        ancestryMode: 'standard',
        selectedAncestryFeatureIds: [],
      },
      equipment: {
        availableWeaponIds: [],
        availableArmorIds: [],
        availableItems: [],
        equipped: { activeNonSlotWeaponIds: [] },
      },
      cards: {
        owned: [],
        loadout: [],
        vault: [],
      },
      experiences: [],
      featureBuildChoices: [],
      customContent: {
        weapons: [],
        armor: [],
        items: [],
        effects: [],
      },
    },
    advancement: {
      level: 1,
      tierStates: {},
      companionTraining: {
        optionStates: {},
      },
      history: [],
      multiclass: {
        availableSlots: 0,
        claimedSlots: 0,
        claims: [],
      },
    },
    enhancements: {
      requests: [],
      contributions: [],
    },
    runtime: {
      profiles: [{
        id: 'primary',
        kind: 'character',
        label: 'Character',
        base: {
          sourceKind: 'character',
          traits: {},
          combat: {},
          resources: {},
        },
        playState: {
          markedHitPoints: 0,
          markedStress: 0,
          markedArmorSlots: 0,
          hope: 0,
        },
        progression: {
          selectedOptionIds: [],
          resolvedRequestIds: [],
          contributionIds: [],
        },
      }],
    },
    play: {},
    notes,
  };
}

function createEmptyNotes() {
  return {
    profileId: 'primary',
    description: '',
    backgroundAnswers: [],
    connections: [],
    sessionNotes: [],
    freeform: '',
    portrait: null,
  };
}

test('NotesManager persists plain text and stable typed entries through app composition', async () => {
  const managers = createAppManagers();

  await managers.settingsManager.importCharacterFromFile(createCharacterFile(JSON.stringify(
    createCanonicalCharacterDocument([createEmptyNotes()]),
  )));
  managers.notesManager.setDescription('primary', '  A user-authored description.\nWith spacing.  ');
  managers.notesManager.setFreeform('primary', '  Session reminder: ask about the locked gate.  ');
  const firstAnswerState = managers.notesManager.upsertBackgroundAnswer('primary', {
    prompt: 'What did you leave behind?',
    answer: 'A locked room.',
  });
  const firstAnswerId = firstAnswerState.backgroundAnswers[0]?.id ?? '';
  managers.notesManager.upsertBackgroundAnswer('primary', {
    prompt: 'Who taught you?',
    answer: 'The archivist.',
  });
  managers.notesManager.upsertBackgroundAnswer('primary', {
    id: firstAnswerId,
    prompt: 'What did you leave behind?',
    answer: 'A locked room and a brass key.',
  });
  const firstConnectionState = managers.notesManager.upsertConnection('primary', {
    characterName: 'Maris',
    prompt: 'How are you connected?',
    description: 'We survived the same road.',
  });
  const firstConnectionId = firstConnectionState.connections[0]?.id ?? '';
  managers.notesManager.upsertConnection('primary', {
    id: firstConnectionId,
    characterName: 'Maris',
    prompt: 'How are you connected?',
    description: 'We survived the same road and owe each other answers.',
  });
  managers.notesManager.addSessionNote('primary', 'Found the blue key.');

  const notes = managers.characterManager.getNotesState()[0]!;

  assert.equal(notes.description, '  A user-authored description.\nWith spacing.  ');
  assert.equal(notes.freeform, '  Session reminder: ask about the locked gate.  ');
  assert.deepEqual(notes.backgroundAnswers, [
    {
      id: 'background-answer:1',
      prompt: 'What did you leave behind?',
      answer: 'A locked room and a brass key.',
    },
    {
      id: 'background-answer:2',
      prompt: 'Who taught you?',
      answer: 'The archivist.',
    },
  ]);
  assert.deepEqual(notes.connections, [{
    id: 'connection:1',
    characterName: 'Maris',
    prompt: 'How are you connected?',
    description: 'We survived the same road and owe each other answers.',
  }]);
  assert.equal(notes.sessionNotes.length, 1);
  assert.equal(notes.sessionNotes[0]?.id, 'session-note:1');
  assert.equal(notes.sessionNotes[0]?.text, 'Found the blue key.');
  assert.match(notes.sessionNotes[0]?.createdAt ?? '', /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(notes.sessionNotes[0]?.updatedAt, notes.sessionNotes[0]?.createdAt);
});

test('NotesManager edits and deletes session notes while preserving createdAt', async () => {
  const managers = createAppManagers();

  await managers.settingsManager.importCharacterFromFile(createCharacterFile(JSON.stringify(
    createCanonicalCharacterDocument([createEmptyNotes()]),
  )));

  const beforeAdd = Date.now();
  const firstState = managers.notesManager.addSessionNote('primary', 'Found the blue key.');
  const sessionNote = firstState.sessionNotes[0]!;
  const afterAdd = Date.now();

  assert.equal(sessionNote.id, 'session-note:1');
  assert.equal(sessionNote.text, 'Found the blue key.');
  assert.equal(sessionNote.updatedAt, sessionNote.createdAt);
  assert.ok(Date.parse(sessionNote.createdAt) >= beforeAdd);
  assert.ok(Date.parse(sessionNote.createdAt) <= afterAdd);

  await new Promise((resolve) => setTimeout(resolve, 2));
  const editedState = managers.notesManager.editSessionNote('primary', sessionNote.id, 'Found the blue key under the chapel.');
  const editedNote = editedState.sessionNotes[0]!;

  assert.equal(editedNote.id, sessionNote.id);
  assert.equal(editedNote.text, 'Found the blue key under the chapel.');
  assert.equal(editedNote.createdAt, sessionNote.createdAt);
  assert.notEqual(editedNote.updatedAt, sessionNote.updatedAt);
  assert.ok(Date.parse(editedNote.updatedAt) >= Date.parse(sessionNote.updatedAt));

  managers.notesManager.deleteSessionNote('primary', sessionNote.id);
  assert.deepEqual(managers.notesManager.getNotes('primary').sessionNotes, []);
});

test('NotesManager stores optional portrait metadata and can remove it', async () => {
  const managers = createAppManagers();

  await managers.settingsManager.importCharacterFromFile(createCharacterFile(JSON.stringify(
    createCanonicalCharacterDocument([createEmptyNotes()]),
  )));
  managers.notesManager.setPortrait('primary', {
    mimeType: 'image/webp',
    dataUrl: 'data:image/webp;base64,AAAA',
    updatedAt: '2026-06-19T00:00:00.000Z',
  });

  assert.deepEqual(managers.characterManager.getNotesState()[0]?.portrait, {
    mimeType: 'image/webp',
    dataUrl: 'data:image/webp;base64,AAAA',
    updatedAt: '2026-06-19T00:00:00.000Z',
  });

  managers.notesManager.removePortrait('primary');

  assert.equal(managers.characterManager.getNotesState()[0]?.portrait, null);
});

test('NotesManager rejects unsafe portrait metadata before persistence', async () => {
  const managers = createAppManagers();

  await managers.settingsManager.importCharacterFromFile(createCharacterFile(JSON.stringify(
    createCanonicalCharacterDocument([createEmptyNotes()]),
  )));

  assert.throws(() => managers.notesManager.setPortrait('primary', {
    mimeType: 'image/svg+xml',
    dataUrl: 'data:image/svg+xml;base64,AAAA',
    updatedAt: '2026-06-19T00:00:00.000Z',
  }), /Unsupported file type/);

  assert.throws(() => managers.notesManager.setPortrait('primary', {
    mimeType: 'image/webp',
    dataUrl: `data:image/webp;base64,${'A'.repeat(300 * 1024)}`,
    updatedAt: '2026-06-19T00:00:00.000Z',
  }), /Image too large/);

  assert.throws(() => managers.notesManager.setPortrait('primary', {
    mimeType: 'image/webp',
    dataUrl: 'data:image/jpeg;base64,AAAA',
    updatedAt: '2026-06-19T00:00:00.000Z',
  }), /Compression failed/);
  assert.deepEqual(managers.characterManager.getNotesState(), [createEmptyNotes()]);
});

test('import rejects unsafe stored portrait metadata', async () => {
  const managers = createAppManagers();

  await managers.settingsManager.importCharacterFromFile(createCharacterFile(JSON.stringify(createCanonicalCharacterDocument([{
    ...createEmptyNotes(),
    portrait: {
      mimeType: 'image/webp',
      dataUrl: `data:image/webp;base64,${'A'.repeat(300 * 1024)}`,
      updatedAt: '2026-06-19T00:00:00.000Z',
    },
  }]))));

  assert.equal(managers.characterManager.getSnapshot().status, 'error');
  assert.match(managers.characterManager.getSnapshot().error ?? '', /Image too large/);
});

test('notes edits preserve unrelated character document state', async () => {
  const managers = createAppManagers();

  await managers.settingsManager.importCharacterFromFile(createCharacterFile(JSON.stringify(
    createCanonicalCharacterDocument([createEmptyNotes()]),
  )));
  const before = managers.characterManager.getSnapshot().document;

  managers.notesManager.setDescription('primary', 'Only notes changed.');
  managers.notesManager.upsertBackgroundAnswer('primary', {
    prompt: 'What changed?',
    answer: 'The notes slice.',
  });

  const after = managers.characterManager.getSnapshot().document;

  assert.deepEqual(after.build, before.build);
  assert.deepEqual(after.advancement, before.advancement);
  assert.deepEqual(after.enhancements, before.enhancements);
  assert.deepEqual(after.runtime, before.runtime);
  assert.deepEqual(after.play, before.play);
  assert.equal(after.metadata.name, before.metadata.name);
  assert.equal(after.metadata.packId, before.metadata.packId);
  assert.equal(after.metadata.packName, before.metadata.packName);
  assert.equal(after.metadata.packVersion, before.metadata.packVersion);
});

test('import and export preserve the canonical notes shape', async () => {
  const managers = createAppManagers();
  const expectedNotes = {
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
  };

  await managers.settingsManager.importCharacterFromFile(createCharacterFile(
    JSON.stringify(createCanonicalCharacterDocument([expectedNotes])),
  ));
  const exported = JSON.parse(managers.settingsManager.exportCurrentCharacter().content) as {
    notes: unknown;
  };

  assert.deepEqual(managers.characterManager.getNotesState(), [expectedNotes]);
  assert.deepEqual(exported.notes, [expectedNotes]);
});

test('invalid note field values are rejected at the strict import boundary', async () => {
  const managers = createAppManagers();

  await managers.settingsManager.importCharacterFromFile(createCharacterFile(JSON.stringify(createCanonicalCharacterDocument([{
    profileId: 'primary',
    description: 12,
    backgroundAnswers: 'not an array',
    connections: null,
    sessionNotes: false,
    freeform: false,
    portrait: 'not portrait metadata',
  }]))));

  assert.equal(managers.characterManager.getSnapshot().status, 'error');
  assert.match(managers.characterManager.getSnapshot().error ?? '', /notes description/);
});
