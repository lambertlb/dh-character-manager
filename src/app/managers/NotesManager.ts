import type {
  ICharacterNotesBackgroundAnswer,
  ICharacterNotesBackgroundAnswerInput,
  ICharacterNotesConnection,
  ICharacterNotesConnectionInput,
  IProfileNotesState,
  ICharacterSessionNote,
  ICharacterPortraitMetadata,
  ICharacterStorageManager,
  INotesManager,
} from '../types';

import { CharacterSliceManager } from './BaseManager';
import { validatePortraitMetadata } from '../notesPortrait';

interface NotesManagerOptions {
  characterManager: ICharacterStorageManager;
}

export class NotesManager extends CharacterSliceManager<IProfileNotesState[]> implements INotesManager {
  constructor({ characterManager }: NotesManagerOptions) {
    super(
      characterManager,
      (manager, notes) => manager.replaceNotesState(notes),
      (state) => state.document.notes,
    );
  }

  getNotes(profileId: string): IProfileNotesState {
    this.#requireEligibleProfile(profileId);
    return this.getCurrentSlice().find((entry) => entry.profileId === profileId)
      ?? createEmptyProfileNotes(profileId);
  }

  setDescription(profileId: string, description: string): IProfileNotesState {
    return this.#updateProfile(profileId, (notes) => ({
      ...notes,
      description,
    }));
  }

  upsertBackgroundAnswer(profileId: string, input: ICharacterNotesBackgroundAnswerInput): IProfileNotesState {
    return this.#updateProfile(profileId, (notes) => ({
      ...notes,
      backgroundAnswers: upsertNotesEntry(
        notes.backgroundAnswers,
        this.#toBackgroundAnswer(input, notes.backgroundAnswers),
      ),
    }));
  }

  removeBackgroundAnswer(profileId: string, id: string): IProfileNotesState {
    return this.#updateProfile(profileId, (notes) => ({
      ...notes,
      backgroundAnswers: notes.backgroundAnswers.filter((entry) => entry.id !== id),
    }));
  }

  upsertConnection(profileId: string, input: ICharacterNotesConnectionInput): IProfileNotesState {
    return this.#updateProfile(profileId, (notes) => ({
      ...notes,
      connections: upsertNotesEntry(notes.connections, this.#toConnection(input, notes.connections)),
    }));
  }

  removeConnection(profileId: string, id: string): IProfileNotesState {
    return this.#updateProfile(profileId, (notes) => ({
      ...notes,
      connections: notes.connections.filter((entry) => entry.id !== id),
    }));
  }

  addSessionNote(profileId: string, text: string): IProfileNotesState {
    return this.#updateProfile(profileId, (notes) => {
      const now = createCurrentTimestamp();
      const nextEntry: ICharacterSessionNote = {
        id: createNotesEntryId('session-note', notes.sessionNotes),
        text,
        createdAt: now,
        updatedAt: now,
      };
      return { ...notes, sessionNotes: [...notes.sessionNotes, nextEntry] };
    });
  }

  editSessionNote(profileId: string, id: string, text: string): IProfileNotesState {
    return this.#updateProfile(profileId, (notes) => ({
      ...notes,
      sessionNotes: notes.sessionNotes.map((entry) => entry.id === id
        ? { ...entry, text, updatedAt: createCurrentTimestamp() }
        : entry),
    }));
  }

  deleteSessionNote(profileId: string, id: string): IProfileNotesState {
    return this.#updateProfile(profileId, (notes) => ({
      ...notes,
      sessionNotes: notes.sessionNotes.filter((entry) => entry.id !== id),
    }));
  }

  setFreeform(profileId: string, freeform: string): IProfileNotesState {
    return this.#updateProfile(profileId, (notes) => ({
      ...notes,
      freeform,
    }));
  }

  setPortrait(profileId: string, portrait: ICharacterPortraitMetadata | null): IProfileNotesState {
    return this.#updateProfile(profileId, (notes) => ({
      ...notes,
      portrait: portrait ? validatePortraitMetadata(portrait) : null,
    }));
  }

  removePortrait(profileId: string): IProfileNotesState {
    return this.setPortrait(profileId, null);
  }

  #updateProfile(
    profileId: string,
    update: (notes: IProfileNotesState) => IProfileNotesState,
  ): IProfileNotesState {
    const current = this.getNotes(profileId);
    const next = update(current);
    if (this.structuralEqual(current, next)) return current;
    const collection = this.getCurrentSlice();
    const nextCollection = collection.some((entry) => entry.profileId === profileId)
      ? collection.map((entry) => entry.profileId === profileId ? next : entry)
      : [...collection, next];
    return this.commitSliceValue(nextCollection).find((entry) => entry.profileId === profileId) ?? next;
  }

  #requireEligibleProfile(profileId: string): void {
    if (!this.characterManager.getPlayState().profiles.some((profile) => profile.id === profileId)) {
      throw new Error(`Character profile not found: ${profileId}`);
    }
  }

  #toBackgroundAnswer(
    input: ICharacterNotesBackgroundAnswerInput,
    entries: ICharacterNotesBackgroundAnswer[],
  ): ICharacterNotesBackgroundAnswer {
    return {
      id: input.id ?? createNotesEntryId('background-answer', entries),
      prompt: input.prompt,
      answer: input.answer,
    };
  }

  #toConnection(
    input: ICharacterNotesConnectionInput,
    entries: ICharacterNotesConnection[],
  ): ICharacterNotesConnection {
    return {
      id: input.id ?? createNotesEntryId('connection', entries),
      characterName: input.characterName,
      prompt: input.prompt,
      description: input.description,
    };
  }
}

function createEmptyProfileNotes(profileId: string): IProfileNotesState {
  return {
    profileId,
    description: '',
    backgroundAnswers: [],
    connections: [],
    sessionNotes: [],
    freeform: '',
    portrait: null,
  };
}

function upsertNotesEntry<TEntry extends { id: string }>(entries: TEntry[], nextEntry: TEntry): TEntry[] {
  if (entries.some((entry) => entry.id === nextEntry.id)) {
    return entries.map((entry) => (entry.id === nextEntry.id ? nextEntry : entry));
  }

  return [...entries, nextEntry];
}

function createNotesEntryId(prefix: string, entries: Array<{ id: string }>): string {
  const ids = new Set(entries.map((entry) => entry.id));
  let index = entries.length + 1;
  let candidate = `${prefix}:${index}`;

  while (ids.has(candidate)) {
    index += 1;
    candidate = `${prefix}:${index}`;
  }

  return candidate;
}

function createCurrentTimestamp(): string {
  return new Date().toISOString();
}
