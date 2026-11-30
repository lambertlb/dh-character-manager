import test from 'node:test';
import assert from 'node:assert/strict';

import { NotesManager } from '../../../src/app/managers/NotesManager.ts';
import type {
  CharacterState,
  ICharacterStorageManager,
  INotesManager,
  IProfileNotesState,
} from '../../../src/app/types.ts';

const EMPTY_PRIMARY_NOTES: IProfileNotesState = {
  profileId: 'primary', description: '', backgroundAnswers: [], connections: [], sessionNotes: [], freeform: '', portrait: null,
};

function createHarness(initialNotes: IProfileNotesState[] = []): {
  manager: INotesManager; writes: () => number; stored: () => IProfileNotesState[];
} {
  let notes = structuredClone(initialNotes);
  let count = 0;
  const profiles = [
    { id: 'primary', kind: 'character', label: 'Normal' },
    { id: 'profile-pip', kind: 'companion', label: 'Pip' },
  ];
  const characterManager = {
    getSnapshot: () => ({ document: { notes: structuredClone(notes), runtime: { profiles } } }) as unknown as CharacterState,
    getPlayState: () => ({ profiles: structuredClone(profiles) }),
    getNotesState: () => structuredClone(notes),
    replaceNotesState: (next: IProfileNotesState[]) => {
      count += 1;
      notes = structuredClone(next);
      return { document: { notes: structuredClone(notes), runtime: { profiles } } } as unknown as CharacterState;
    },
  } as unknown as ICharacterStorageManager;
  return { manager: new NotesManager({ characterManager }), writes: () => count, stored: () => structuredClone(notes) };
}

test('NotesManager exposes every exact-profile INotesManager member and inherits optional completion', () => {
  const { manager } = createHarness();
  const members: Array<keyof INotesManager> = [
    'getNotes', 'setDescription', 'upsertBackgroundAnswer', 'removeBackgroundAnswer', 'upsertConnection',
    'removeConnection', 'addSessionNote', 'editSessionNote', 'deleteSessionNote', 'setFreeform', 'setPortrait', 'removePortrait',
  ];
  assert.deepEqual(members.map((member) => typeof manager[member]), members.map(() => 'function'));
  assert.deepEqual(manager.missingRequirementIds, []);
  assert.equal(manager.hasMissingInformation, false);
  assert.equal(manager.getNotes.length, 1);
  assert.equal(manager.setDescription.length, 2);
  assert.equal(manager.removePortrait.length, 1);
});

test('NotesManager reads missing eligible profiles as empty without persistence and rejects unknown profiles', () => {
  const { manager, writes, stored } = createHarness();
  assert.deepEqual(manager.getNotes('primary'), EMPTY_PRIMARY_NOTES);
  assert.deepEqual(manager.getNotes('profile-pip'), { ...EMPTY_PRIMARY_NOTES, profileId: 'profile-pip' });
  assert.deepEqual(stored(), []);
  assert.equal(writes(), 0);
  assert.throws(() => manager.getNotes('missing-profile'), /profile.*not found/i);
  assert.throws(() => manager.setDescription('missing-profile', 'No owner'), /profile.*not found/i);
  assert.equal(writes(), 0);
});

test('NotesManager creates one isolated profile record on the first accepted mutation', () => {
  const { manager, writes, stored } = createHarness();
  manager.setDescription('primary', 'A wandering bard');
  manager.setDescription('profile-pip', 'A silver wolf');
  manager.setFreeform('primary', 'Remember the bridge.');
  const portrait = { mimeType: 'image/webp', dataUrl: 'data:image/webp;base64,AA==', updatedAt: 'now' };
  assert.deepEqual(manager.setPortrait('profile-pip', portrait).portrait, portrait);
  assert.equal(manager.removePortrait('profile-pip').portrait, null);
  assert.equal(manager.getNotes('primary').description, 'A wandering bard');
  assert.equal(manager.getNotes('primary').freeform, 'Remember the bridge.');
  assert.equal(manager.getNotes('profile-pip').description, 'A silver wolf');
  assert.deepEqual(stored().map((entry) => entry.profileId), ['primary', 'profile-pip']);
  assert.equal(writes(), 5);
  assert.throws(() => manager.setPortrait('primary', { ...portrait, mimeType: 'image/png' }), /Unsupported/);
});

test('NotesManager upserts and removes background answers and connections within one exact profile', () => {
  const { manager } = createHarness();
  manager.upsertBackgroundAnswer('primary', { prompt: 'Why?', answer: 'Because.' });
  manager.upsertBackgroundAnswer('primary', { prompt: 'Where?', answer: 'Here.' });
  manager.upsertBackgroundAnswer('primary', { id: 'background-answer:1', prompt: 'Why now?', answer: 'Today.' });
  assert.deepEqual(manager.getNotes('primary').backgroundAnswers.map((entry) => entry.id), ['background-answer:1', 'background-answer:2']);
  manager.removeBackgroundAnswer('primary', 'missing');
  manager.removeBackgroundAnswer('primary', 'background-answer:1');
  assert.deepEqual(manager.getNotes('primary').backgroundAnswers.map((entry) => entry.id), ['background-answer:2']);
  manager.upsertConnection('primary', { characterName: 'Mara', prompt: 'Bond?', description: 'Old friend' });
  manager.upsertConnection('primary', { id: 'connection:1', characterName: 'Mara', prompt: 'Bond?', description: 'Trusted friend' });
  assert.equal(manager.getNotes('primary').connections[0]?.description, 'Trusted friend');
  manager.removeConnection('primary', 'connection:1');
  assert.deepEqual(manager.getNotes('primary').connections, []);
  assert.deepEqual(manager.getNotes('profile-pip').backgroundAnswers, []);
});

test('NotesManager creates, edits, and deletes stable session-note records within one exact profile', () => {
  const { manager } = createHarness();
  manager.addSessionNote('primary', 'First');
  manager.addSessionNote('primary', 'Second');
  const notes = manager.getNotes('primary').sessionNotes;
  assert.deepEqual(notes.map((entry) => entry.id), ['session-note:1', 'session-note:2']);
  assert.match(notes[0]!.createdAt, /^\d{4}-/);
  manager.editSessionNote('primary', 'session-note:1', 'Updated');
  manager.editSessionNote('primary', 'missing', 'Ignored');
  assert.equal(manager.getNotes('primary').sessionNotes[0]?.text, 'Updated');
  manager.deleteSessionNote('primary', 'session-note:2');
  assert.deepEqual(manager.getNotes('primary').sessionNotes.map((entry) => entry.id), ['session-note:1']);
});

test('NotesManager missing-entry and empty-value no-ops do not create or persist a profile record', () => {
  const { manager, writes, stored } = createHarness();
  const empty = { ...EMPTY_PRIMARY_NOTES, profileId: 'profile-pip' };
  assert.deepEqual(manager.removeBackgroundAnswer('profile-pip', 'missing'), empty);
  assert.deepEqual(manager.removeConnection('profile-pip', 'missing'), empty);
  assert.deepEqual(manager.editSessionNote('profile-pip', 'missing', 'Ignored'), empty);
  assert.deepEqual(manager.deleteSessionNote('profile-pip', 'missing'), empty);
  assert.deepEqual(manager.setDescription('profile-pip', ''), empty);
  assert.deepEqual(manager.setFreeform('profile-pip', ''), empty);
  assert.deepEqual(manager.removePortrait('profile-pip'), empty);
  assert.deepEqual(stored(), []);
  assert.equal(writes(), 0);
});
