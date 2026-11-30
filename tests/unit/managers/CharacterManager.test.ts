import test from 'node:test';
import assert from 'node:assert/strict';

import { CharacterManager } from '../../../src/app/managers/CharacterManager.ts';
import { createCharacterScalarKeyFactory } from '../../../src/app/scalars/CharacterScalarKey.ts';
import {
  CharacterScalarDefinition,
  CHARACTER_SINGLETON_SCALAR_DEFINITIONS,
} from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import type {
  AppEventBus,
  CharacterDocument,
  CharacterPrimaryClassInitialization,
  CharacterState,
  DerivedDataRequest,
  EnhancementEntry,
  ICharacterBaseScalarSource,
  ICharacterExportReconcilerRegistry,
  ICharacterImportExportManager,
  ICharacterStorageManager,
  IProfileNotesState,
  PackSummary,
} from '../../../src/app/types.ts';

type CharacterManagerPublicApi = ICharacterStorageManager
  & ICharacterImportExportManager
  & ICharacterExportReconcilerRegistry
  & ICharacterBaseScalarSource;

const PACK: PackSummary = {
  id: 'core',
  name: 'Core',
  version: '1',
  description: 'Test pack',
  source: { kind: 'file', label: 'core.pack.json' },
  counts: {},
};

const RECORD_KEY = createCharacterScalarKeyFactory(
  () => '550e8400-e29b-41d4-a716-446655440000',
).createExperienceModifierKey();

class FakeEventBus implements AppEventBus {
  readonly characterEvents: CharacterState[] = [];

  on(): void {}
  off(): void {}
  publishPackChanged(): void {}
  publishDerivedDataRequestsChanged(): void {}
  publishDerivedDataContributionsChanged(): void {}
  publishDerivedScalarValuesChanged(): void {}
  publishLevelingSelectionChanged(): void {}

  publishCharacterChanged(event: CharacterState): void {
    this.characterEvents.push(event);
  }
}

function createManager(): { manager: CharacterManagerPublicApi; events: FakeEventBus } {
  const events = new FakeEventBus();
  return { manager: new CharacterManager({ eventBus: events }), events };
}

function createReadyManager(name = 'Aria'): { manager: CharacterManagerPublicApi; events: FakeEventBus } {
  const result = createManager();
  result.manager.createNewCharacter(name, PACK);
  result.events.characterEvents.length = 0;
  return result;
}

function createProfileNotes(
  overrides: Partial<IProfileNotesState> = {},
): IProfileNotesState {
  return {
    profileId: 'primary', description: '', backgroundAnswers: [], connections: [], sessionNotes: [], freeform: '', portrait: null,
    ...overrides,
  };
}

function characterFile(document: unknown, name = 'character.json'): File {
  return new File([JSON.stringify(document)], name, { type: 'application/json' });
}

class MemoryStorage implements Storage {
  readonly #values = new Map<string, string>();
  setCount = 0;
  get length(): number { return this.#values.size; }
  clear(): void { this.#values.clear(); }
  getItem(key: string): string | null { return this.#values.get(key) ?? null; }
  key(index: number): string | null { return [...this.#values.keys()][index] ?? null; }
  removeItem(key: string): void { this.#values.delete(key); }
  setItem(key: string, value: string): void { this.setCount += 1; this.#values.set(key, value); }
}

const REQUEST: DerivedDataRequest = {
  id: 'request:character-manager',
  sourceKind: 'test',
  sourceId: 'source:character-manager',
  requestKind: 'modifier',
  status: 'pending',
  targetDomain: 'combat',
  resolution: null,
  target: CharacterScalarDefinition.COMBAT_DAMAGE.key,
  operation: 'add',
  amount: { kind: 'fixed', value: 1 },
  duration: 'permanent',
};

const CONTRIBUTION: EnhancementEntry = {
  id: 'contribution:character-manager',
  sourceKind: 'test',
  sourceId: 'source:character-manager',
  target: CharacterScalarDefinition.COMBAT_DAMAGE.key,
  operation: 'add',
  amount: { kind: 'fixed', value: 1 },
  duration: 'permanent',
};

test('new-character initialization persists every singleton base exactly once per profile', () => {
  const { manager } = createReadyManager('  Aria  ');
  const snapshot = manager.getSnapshot();
  const primary = snapshot.document.runtime.profiles[0];

  assert.equal(snapshot.document.metadata.name, 'Aria');
  assert.equal(primary.id, 'primary');
  assert.deepEqual(
    Object.keys(primary.baseValues).sort(),
    CHARACTER_SINGLETON_SCALAR_DEFINITIONS.map((definition) => definition.key).sort(),
  );
  assert.equal(primary.baseValues['combat.proficiency'], 1);
  assert.equal(primary.baseValues['trait.strength'], 0);
  assert.equal('base' in primary, false);
  assert.equal('traits' in snapshot.document.build, false);
});

test('base reads use generated singleton keys and reject unavailable profile or record keys', () => {
  const { manager } = createReadyManager();

  assert.equal(manager.getBaseScalarValue(CharacterScalarDefinition.COMBAT_PROFICIENCY.key), 1);
  assert.equal(manager.getBaseScalarValue(CharacterScalarDefinition.TRAIT_AGILITY.key, 'primary'), 0);
  assert.throws(() => manager.getBaseScalarValue(CharacterScalarDefinition.TRAIT_AGILITY.key, 'missing'), /profile/i);
  assert.throws(() => manager.getBaseScalarValue(RECORD_KEY), /not found/i);
});

test('Experience record bases join the runtime base index without duplicating profile baseValues', () => {
  const { manager } = createReadyManager();
  manager.replaceExperienceState([{
    id: 'experience-1',
    profileId: 'primary',
    modifierKey: RECORD_KEY,
    name: 'Interface Audit',
    baseModifier: 2,
    sourceKind: 'test',
    sourceId: 'source:character-manager',
  }]);

  assert.equal(manager.getBaseScalarValue(RECORD_KEY), 2);
  assert.equal(manager.getBaseScalarProfilesSnapshot().profiles[0].values.get(RECORD_KEY), 2);
  assert.equal(RECORD_KEY in manager.getPlayState().profiles[0].baseValues, false);
});

test('Experience record bases are indexed only into their exact profile', () => {
  const { manager } = createReadyManager();
  const runtime = manager.getPlayState();
  const companion = structuredClone(runtime.profiles[0]);
  companion.id = 'companion-sheet';
  companion.kind = 'companion';
  companion.label = 'Companion';
  companion.sourceSectionId = 'companion-sheet';
  manager.replacePlayState({ ...runtime, profiles: [...runtime.profiles, companion] });

  manager.replaceExperienceState([{
    id: 'companion-experience',
    profileId: 'companion-sheet',
    modifierKey: RECORD_KEY,
    name: 'Lookout',
    baseModifier: 2,
    sourceKind: 'starting',
    sourceId: 'starting:experience:1',
  }]);

  assert.equal(manager.getBaseScalarValue(RECORD_KEY, 'companion-sheet'), 2);
  assert.throws(() => manager.getBaseScalarValue(RECORD_KEY, 'primary'), /not found/i);
  assert.equal(manager.getBaseScalarProfilesSnapshot().profiles[0].values.has(RECORD_KEY), false);
  assert.equal(manager.getBaseScalarProfilesSnapshot().profiles[1].values.get(RECORD_KEY), 2);
});

test('Experience replacement requires an exact existing profile and scopes duplicate names by profile', () => {
  const { manager } = createReadyManager();
  const runtime = manager.getPlayState();
  const companion = structuredClone(runtime.profiles[0]);
  companion.id = 'companion-sheet';
  companion.kind = 'companion';
  companion.sourceSectionId = 'companion-sheet';
  manager.replacePlayState({ ...runtime, profiles: [...runtime.profiles, companion] });
  const secondKey = createCharacterScalarKeyFactory(
    () => '550e8400-e29b-41d4-a716-446655440001',
  ).createExperienceModifierKey();

  const primary = {
    id: 'primary-lookout', profileId: 'primary', modifierKey: RECORD_KEY,
    name: 'Lookout', baseModifier: 2, sourceKind: 'starting', sourceId: 'starting:experience:1',
  };
  const attached = {
    id: 'companion-lookout', profileId: 'companion-sheet', modifierKey: secondKey,
    name: 'Lookout', baseModifier: 2, sourceKind: 'starting', sourceId: 'starting:experience:1',
  };

  assert.doesNotThrow(() => manager.replaceExperienceState([primary, attached]));
  assert.throws(() => manager.replaceExperienceState([{ ...primary, profileId: 'missing' }]), /profile/i);
  const { profileId: _profileId, ...missingProfile } = primary;
  assert.throws(() => manager.replaceExperienceState([missingProfile as typeof primary]), /profile/i);
  assert.throws(() => manager.replaceExperienceState([
    primary,
    { ...attached, name: ' lookout ', profileId: 'primary' },
  ]), /duplicate.*name/i);
});

test('Experience replacement rejects malformed or duplicate record identities atomically', () => {
  const { manager, events } = createReadyManager();
  const valid = {
    id: 'experience-1',
    profileId: 'primary',
    modifierKey: RECORD_KEY,
    name: 'Interface Audit',
    baseModifier: 2,
    sourceKind: 'test',
    sourceId: 'source:character-manager',
  };

  assert.throws(() => manager.replaceExperienceState([{ ...valid, modifierKey: 'experience-modifier:nope' as typeof RECORD_KEY }]), /modifier key/i);
  assert.throws(() => manager.replaceExperienceState([valid, { ...valid, id: 'experience-2' }]), /duplicate.*modifier key/i);
  assert.throws(() => manager.replaceExperienceState([valid, { ...valid, modifierKey: createCharacterScalarKeyFactory(
    () => '550e8400-e29b-41d4-a716-446655440001',
  ).createExperienceModifierKey() }]), /duplicate.*id/i);
  assert.deepEqual(manager.getExperienceState(), []);
  assert.equal(events.characterEvents.length, 0);
});

test('privileged scalar batch writes use exact profiles, defensive generated-key inputs, and one no-op-aware commit', () => {
  const { manager, events } = createReadyManager();
  const runtime = manager.getPlayState();
  const secondary = structuredClone(runtime.profiles[0]);
  secondary.id = 'secondary';
  secondary.kind = 'companion';
  secondary.sourceSectionId = 'secondary';
  manager.replacePlayState({ ...runtime, profiles: [...runtime.profiles, secondary] });
  events.characterEvents.length = 0;

  const values = [
    { key: CharacterScalarDefinition.TRAIT_STRENGTH.key, value: 2 },
    { key: CharacterScalarDefinition.TRAIT_AGILITY.key, value: -1 },
  ];
  manager.setBaseScalarValues('secondary', values);
  values[0].value = 99;

  assert.equal(manager.getBaseScalarValue(CharacterScalarDefinition.TRAIT_STRENGTH.key, 'secondary'), 2);
  assert.equal(manager.getBaseScalarValue(CharacterScalarDefinition.TRAIT_AGILITY.key, 'secondary'), -1);
  assert.equal(manager.getBaseScalarValue(CharacterScalarDefinition.TRAIT_STRENGTH.key, 'primary'), 0);
  assert.equal(events.characterEvents.length, 1);

  manager.setBaseScalarValues('secondary', [
    { key: CharacterScalarDefinition.TRAIT_STRENGTH.key, value: 2 },
    { key: CharacterScalarDefinition.TRAIT_AGILITY.key, value: -1 },
  ]);
  manager.setBaseScalarValues('secondary', []);
  assert.equal(events.characterEvents.length, 1);
});

test('privileged scalar batch writes reject missing profiles, duplicate or record keys, and non-finite values atomically', () => {
  const { manager, events } = createReadyManager();
  const strength = { key: CharacterScalarDefinition.TRAIT_STRENGTH.key, value: 2 };
  const before = manager.getSnapshot();

  assert.throws(() => manager.setBaseScalarValues('missing', [strength]), /profile/i);
  assert.throws(() => manager.setBaseScalarValues('primary', [strength, strength]), /duplicate/i);
  assert.throws(() => manager.setBaseScalarValues('primary', [{ key: RECORD_KEY, value: 2 }]), /singleton/i);
  assert.throws(() => manager.setBaseScalarValues('primary', [{
    key: CharacterScalarDefinition.TRAIT_STRENGTH.key,
    value: Number.NaN,
  }]), /finite/i);

  assert.equal(manager.getBaseScalarValue(CharacterScalarDefinition.TRAIT_STRENGTH.key), 0);
  assert.deepEqual(manager.getSnapshot(), before);
  assert.equal(events.characterEvents.length, 0);
});

test('primary-class initialization applies only approved generated class bases in one commit', () => {
  const { manager, events } = createReadyManager();

  const result = manager.applyPrimaryClassInitialization({
    classId: 'guardian',
    baseValues: [
      { key: CharacterScalarDefinition.COMBAT_EVASION.key, value: 9 },
      { key: CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key, value: 7 },
      { key: CharacterScalarDefinition.RESOURCE_MAX_STRESS.key, value: 5 },
    ],
  });

  assert.deepEqual(result.document.build.classState.primary, {
    slot: 'primary', source: 'base', classId: 'guardian',
  });
  assert.equal(manager.getBaseScalarValue(CharacterScalarDefinition.COMBAT_EVASION.key), 9);
  assert.equal(manager.getBaseScalarValue(CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key), 7);
  assert.equal(manager.getBaseScalarValue(CharacterScalarDefinition.RESOURCE_MAX_STRESS.key), 5);
  assert.equal(events.characterEvents.length, 1);

  manager.applyPrimaryClassInitialization({
    classId: 'guardian',
    baseValues: [
      { key: CharacterScalarDefinition.COMBAT_EVASION.key, value: 9 },
      { key: CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key, value: 7 },
      { key: CharacterScalarDefinition.RESOURCE_MAX_STRESS.key, value: 5 },
    ],
  });
  assert.equal(events.characterEvents.length, 1);
});

test('primary-class initialization rejects incomplete, duplicate, unsupported, or non-finite base inputs atomically', () => {
  const { manager, events } = createReadyManager();
  const valid = [
    { key: CharacterScalarDefinition.COMBAT_EVASION.key, value: 9 },
    { key: CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key, value: 7 },
    { key: CharacterScalarDefinition.RESOURCE_MAX_STRESS.key, value: 5 },
  ];

  assert.throws(() => manager.applyPrimaryClassInitialization({ classId: '', baseValues: valid }), /class id/i);
  assert.throws(() => manager.applyPrimaryClassInitialization({
    classId: 'guardian', subclassId: ' ', baseValues: valid,
  }), /subclass id/i);
  assert.throws(() => manager.applyPrimaryClassInitialization({
    classId: 'guardian', subclassId: 3, baseValues: valid,
  } as unknown as CharacterPrimaryClassInitialization), /subclass id/i);
  assert.throws(() => manager.applyPrimaryClassInitialization({ classId: 'guardian', baseValues: valid.slice(0, 2) }), /base values/i);
  assert.throws(() => manager.applyPrimaryClassInitialization({
    classId: 'guardian', baseValues: [valid[0], valid[0], valid[2]],
  }), /base values/i);
  assert.throws(() => manager.applyPrimaryClassInitialization({
    classId: 'guardian', baseValues: [...valid.slice(0, 2), { key: CharacterScalarDefinition.TRAIT_AGILITY.key, value: 1 }],
  }), /base values/i);
  assert.throws(() => manager.applyPrimaryClassInitialization({
    classId: 'guardian', baseValues: [...valid.slice(0, 2), { ...valid[2], value: Number.NaN }],
  }), /finite/i);
  assert.equal(manager.getClassState().primary.classId, undefined);
  assert.equal(events.characterEvents.length, 0);
});

test('destructive primary-class replacement resets through the canonical factory and applies class bases atomically', () => {
  const { manager, events } = createReadyManager('Reset Me');
  manager.replaceNotesState([createProfileNotes({ description: 'Must disappear' })]);
  manager.replaceAdvancementState({ ...manager.getAdvancementState(), level: 7 });
  events.characterEvents.length = 0;

  const initialization: CharacterPrimaryClassInitialization & { subclassId: string } = {
    classId: 'wizard',
    subclassId: 'scholar',
    baseValues: [
      { key: CharacterScalarDefinition.COMBAT_EVASION.key, value: 11 },
      { key: CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key, value: 4 },
      { key: CharacterScalarDefinition.RESOURCE_MAX_STRESS.key, value: 6 },
    ],
  };
  const result = manager.resetToNewCharacterWithPrimaryClass(initialization);

  assert.equal(result.document.metadata.name, 'Reset Me');
  assert.deepEqual(result.document.notes, []);
  assert.equal(result.document.advancement.level, 1);
  assert.deepEqual(result.document.build.classState.primary, {
    slot: 'primary', source: 'base', classId: 'wizard', subclassId: 'scholar',
  });
  assert.equal(result.document.runtime.profiles[0].baseValues[CharacterScalarDefinition.COMBAT_EVASION.key], 11);
  assert.equal(result.document.runtime.profiles[0].baseValues[CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key], 4);
  assert.equal(result.document.runtime.profiles[0].baseValues[CharacterScalarDefinition.RESOURCE_MAX_STRESS.key], 6);
  assert.equal(events.characterEvents.length, 1);
});

test('privileged base scalar source returns one defensive complete profile-index snapshot without side effects', { concurrency: false }, () => {
  const storage = new MemoryStorage();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });

  try {
    const { manager, events } = createReadyManager();
    const runtime = manager.getPlayState();
    const secondary = structuredClone(runtime.profiles[0]);
    secondary.id = 'companion';
    secondary.kind = 'companion';
    secondary.sourceSectionId = 'companion';
    secondary.baseValues = { ...secondary.baseValues, 'trait.strength': 3 };
    manager.replacePlayState({ ...runtime, profiles: [...runtime.profiles, secondary] });
    events.characterEvents.length = 0;
    const writes = storage.setCount;

    const source: ICharacterBaseScalarSource = manager;
    const snapshot = source.getBaseScalarProfilesSnapshot();
    assert.deepEqual(snapshot.profiles.map((profile) => [profile.profileId, profile.profileKind]), [
      ['primary', 'character'],
      ['companion', 'companion'],
    ]);
    assert.equal(snapshot.profiles[0].values.size, CHARACTER_SINGLETON_SCALAR_DEFINITIONS.length);
    assert.equal(snapshot.profiles[1].values.get(CharacterScalarDefinition.TRAIT_STRENGTH.key), 3);

    (snapshot.profiles as Array<unknown>).pop();
    (snapshot.profiles[0].values as Map<unknown, unknown>).clear();
    const reread = source.getBaseScalarProfilesSnapshot();
    assert.equal(reread.profiles.length, 2);
    assert.equal(reread.profiles[0].values.size, CHARACTER_SINGLETON_SCALAR_DEFINITIONS.length);
    assert.equal(events.characterEvents.length, 0);
    assert.equal(storage.setCount, writes);
  } finally {
    if (previousWindow) {
      Object.defineProperty(globalThis, 'window', previousWindow);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
  }
});

test('character profile storage requires complete finite singleton base maps without rejected-write side effects', { concurrency: false }, () => {
  const storage = new MemoryStorage();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });

  try {
    const { manager, events } = createReadyManager();
    const runtime = manager.getPlayState();
    const secondary = structuredClone(runtime.profiles[0]);
    secondary.id = 'companion';
    secondary.kind = 'companion';
    secondary.sourceSectionId = 'companion';
    secondary.baseValues = { ...secondary.baseValues, 'trait.strength': 2 };

    manager.replacePlayState({ ...runtime, profiles: [...runtime.profiles, secondary] });
    assert.equal(manager.getBaseScalarValue(CharacterScalarDefinition.TRAIT_STRENGTH.key, 'companion'), 2);

    const incomplete = structuredClone(secondary) as CharacterDocument['runtime']['profiles'][number] & {
      baseValues: Record<string, number>;
    };
    delete incomplete.baseValues['trait.agility'];
    const eventCount = events.characterEvents.length;
    const writeCount = storage.setCount;
    assert.throws(() => manager.replacePlayState({ ...runtime, profiles: [incomplete] }), /baseValues/i);
    assert.deepEqual(manager.getPlayState().profiles.map((profile) => profile.id), ['primary', 'companion']);
    assert.equal(events.characterEvents.length, eventCount);
    assert.equal(storage.setCount, writeCount);
  } finally {
    if (previousWindow) {
      Object.defineProperty(globalThis, 'window', previousWindow);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
  }
});

test('owner slice writes are defensive, update once, and skip structural no-ops', () => {
  const { manager, events } = createReadyManager();
  const equipment = manager.getEquipmentState();
  equipment.availableWeaponIds.push('rapier');

  const changed = manager.replaceEquipmentState(equipment);
  equipment.availableWeaponIds.push('dagger');
  assert.deepEqual(changed.document.build.equipment.availableWeaponIds, ['rapier']);
  assert.deepEqual(manager.getEquipmentState().availableWeaponIds, ['rapier']);
  assert.equal(events.characterEvents.length, 1);

  manager.replaceEquipmentState(manager.getEquipmentState());
  assert.equal(events.characterEvents.length, 1);
});

test('storage primitives preserve canonical slices without exposing mutable document references', () => {
  const { manager } = createReadyManager();
  const snapshot = manager.getSnapshot();

  manager.replaceNotesState([createProfileNotes({ description: 'Changed' })]);
  manager.replaceClassState({
    ...snapshot.document.build.classState,
    primary: { ...snapshot.document.build.classState.primary, classId: 'bard', subclassId: 'wordsmith' },
  });
  manager.replaceHeritageState({ ...snapshot.document.build.heritage, communityId: 'highborne' });
  manager.replaceCardState({ ...snapshot.document.build.cards, owned: ['card-1'] });
  manager.replaceExperienceState([]);
  manager.replaceFeatureBuildChoices([]);
  manager.replaceCustomContent(snapshot.document.build.customContent);
  manager.replaceAdvancementState({ ...snapshot.document.advancement, level: 2 });
  manager.replaceDerivedDataRequests([]);
  manager.replaceDerivedDataContributions([]);
  manager.replaceDerivedDataState([], []);

  const read = manager.getSnapshot();
  read.document.notes[0]!.description = 'Mutated outside';
  assert.equal(manager.getNotesState()[0]?.description, 'Changed');
  assert.equal(manager.getClassState().primary.classId, 'bard');
  assert.equal(manager.getHeritageState().communityId, 'highborne');
  assert.deepEqual(manager.getCardState().owned, ['card-1']);
  assert.deepEqual(manager.getExperienceState(), []);
  assert.deepEqual(manager.getFeatureBuildChoices(), []);
  assert.equal(manager.getAdvancementState().level, 2);
  assert.deepEqual(manager.getCustomWeapons(), []);
  assert.deepEqual(manager.getCustomArmor(), []);
  assert.deepEqual(manager.getCustomItems(), []);
  assert.deepEqual(manager.getCustomEffects(), []);
  assert.deepEqual(manager.getCustomContent(), snapshot.document.build.customContent);
  assert.deepEqual(manager.getPlayState(), read.document.runtime);
  assert.deepEqual(manager.getDerivedDataRequests(), []);
  assert.deepEqual(manager.getDerivedDataContributions(), []);
});

test('every state read is defensive and has no cache or publication side effects', { concurrency: false }, () => {
  const storage = new MemoryStorage();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });

  try {
    const { manager, events } = createReadyManager();
    const reads: Array<{ name: string; read: () => unknown }> = [
      { name: 'snapshot', read: () => manager.getSnapshot() },
      { name: 'notes', read: () => manager.getNotesState() },
      { name: 'class', read: () => manager.getClassState() },
      { name: 'heritage', read: () => manager.getHeritageState() },
      { name: 'equipment', read: () => manager.getEquipmentState() },
      { name: 'cards', read: () => manager.getCardState() },
      { name: 'experiences', read: () => manager.getExperienceState() },
      { name: 'feature build choices', read: () => manager.getFeatureBuildChoices() },
      { name: 'custom content', read: () => manager.getCustomContent() },
      { name: 'custom weapons', read: () => manager.getCustomWeapons() },
      { name: 'custom armor', read: () => manager.getCustomArmor() },
      { name: 'custom items', read: () => manager.getCustomItems() },
      { name: 'custom effects', read: () => manager.getCustomEffects() },
      { name: 'runtime', read: () => manager.getPlayState() },
      { name: 'advancement', read: () => manager.getAdvancementState() },
      { name: 'derived requests', read: () => manager.getDerivedDataRequests() },
      { name: 'derived contributions', read: () => manager.getDerivedDataContributions() },
    ];
    const writeCount = storage.setCount;

    for (const entry of reads) {
      const expected = entry.read();
      const mutable = entry.read();
      if (Array.isArray(mutable)) {
        mutable.push({ auditMutation: true });
      } else if (typeof mutable === 'object' && mutable !== null) {
        (mutable as Record<string, unknown>).auditMutation = true;
      }
      assert.deepEqual(entry.read(), expected, `${entry.name} should return a defensive value`);
    }

    assert.equal(manager.isCharacterLoaded(), true);
    assert.equal(manager.getBaseScalarValue(CharacterScalarDefinition.COMBAT_PROFICIENCY.key), 1);
    assert.equal(manager.hasPrimaryClassSelected(), false);
    assert.equal(manager.hasPrimarySubclassSelected(), false);
    assert.equal(manager.hasSelectedClassAndSubclass(), false);
    assert.equal(manager.isMixedAncestryEnabled(), false);
    assert.equal(manager.hasPrimaryAncestrySelected(), false);
    assert.equal(manager.hasSecondaryAncestrySelected(), false);
    assert.equal(manager.hasCommunitySelected(), false);
    assert.equal(events.characterEvents.length, 0);
    assert.equal(storage.setCount, writeCount);
  } finally {
    if (previousWindow) {
      Object.defineProperty(globalThis, 'window', previousWindow);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
  }
});

test('every storage command commits once, persists once, publishes once, and suppresses its own no-op', { concurrency: false }, () => {
  const storage = new MemoryStorage();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });

  try {
    const { manager, events } = createReadyManager();
    const initial = manager.getSnapshot().document;
    const secondaryProfile = structuredClone(initial.runtime.profiles[0]);
    secondaryProfile.id = 'companion';
    secondaryProfile.kind = 'companion';
    secondaryProfile.sourceSectionId = 'companion';

    const requestTwo = { ...REQUEST, id: 'request:character-manager:two' };
    const contributionTwo = { ...CONTRIBUTION, id: 'contribution:character-manager:two' };
    const cases: Array<{ name: string; write: () => CharacterState; read: () => unknown; expected: unknown }> = [
      {
        name: 'notes',
        write: () => manager.replaceNotesState([createProfileNotes({ description: 'Interface audit' })]),
        read: () => manager.getNotesState()[0]?.description,
        expected: 'Interface audit',
      },
      {
        name: 'class',
        write: () => manager.replaceClassState({
          ...initial.build.classState,
          primary: { ...initial.build.classState.primary, classId: 'bard' },
        }),
        read: () => manager.getClassState().primary.classId,
        expected: 'bard',
      },
      {
        name: 'heritage',
        write: () => manager.replaceHeritageState({ ...initial.build.heritage, communityId: 'highborne' }),
        read: () => manager.getHeritageState().communityId,
        expected: 'highborne',
      },
      {
        name: 'equipment',
        write: () => manager.replaceEquipmentState({ ...initial.build.equipment, availableWeaponIds: ['rapier'] }),
        read: () => manager.getEquipmentState().availableWeaponIds,
        expected: ['rapier'],
      },
      {
        name: 'cards',
        write: () => manager.replaceCardState({ ...initial.build.cards, owned: ['card-1'] }),
        read: () => manager.getCardState().owned,
        expected: ['card-1'],
      },
      {
        name: 'experiences',
        write: () => manager.replaceExperienceState([{
          id: 'experience-1',
          profileId: 'primary',
          modifierKey: RECORD_KEY,
          name: 'Interface Audit',
          baseModifier: 2,
          sourceKind: 'test',
          sourceId: 'source:character-manager',
        }]),
        read: () => manager.getExperienceState().map((entry) => entry.id),
        expected: ['experience-1'],
      },
      {
        name: 'feature build choices',
        write: () => manager.replaceFeatureBuildChoices([{
          id: 'choice-1',
          sourceKind: 'class',
          sourceId: 'bard',
          featureId: 'feature-1',
          buildChoiceId: 'build-choice-1',
          value: 'choice-a',
        }]),
        read: () => manager.getFeatureBuildChoices().map((choice) => choice.id),
        expected: ['choice-1'],
      },
      {
        name: 'custom content',
        write: () => manager.replaceCustomContent({
          weapons: [],
          armor: [],
          items: [],
          effects: [{ id: 'effect-1', name: 'Interface Effect' }],
        }),
        read: () => ({
          content: manager.getCustomContent().effects.map((effect) => effect.id),
          weapons: manager.getCustomWeapons(),
          armor: manager.getCustomArmor(),
          items: manager.getCustomItems(),
          effects: manager.getCustomEffects().map((effect) => effect.id),
        }),
        expected: { content: ['effect-1'], weapons: [], armor: [], items: [], effects: ['effect-1'] },
      },
      {
        name: 'runtime',
        write: () => manager.replacePlayState({
          ...initial.runtime,
          profiles: [initial.runtime.profiles[0], secondaryProfile],
        }),
        read: () => manager.getPlayState().profiles.map((profile) => profile.id),
        expected: ['primary', 'companion'],
      },
      {
        name: 'base scalar batch',
        write: () => manager.setBaseScalarValues('primary', [{
          key: CharacterScalarDefinition.TRAIT_STRENGTH.key,
          value: 2,
        }]),
        read: () => manager.getBaseScalarValue(CharacterScalarDefinition.TRAIT_STRENGTH.key, 'primary'),
        expected: 2,
      },
      {
        name: 'advancement',
        write: () => manager.replaceAdvancementState({ ...initial.advancement, level: 2 }),
        read: () => manager.getAdvancementState().level,
        expected: 2,
      },
      {
        name: 'derived requests',
        write: () => manager.replaceDerivedDataRequests([REQUEST]),
        read: () => manager.getDerivedDataRequests().map((request) => request.id),
        expected: [REQUEST.id],
      },
      {
        name: 'derived contributions',
        write: () => manager.replaceDerivedDataContributions([CONTRIBUTION]),
        read: () => manager.getDerivedDataContributions().map((entry) => entry.id),
        expected: [CONTRIBUTION.id],
      },
      {
        name: 'combined derived state',
        write: () => manager.replaceDerivedDataState([requestTwo], [contributionTwo]),
        read: () => ({
          requests: manager.getDerivedDataRequests().map((request) => request.id),
          contributions: manager.getDerivedDataContributions().map((entry) => entry.id),
        }),
        expected: { requests: [requestTwo.id], contributions: [contributionTwo.id] },
      },
    ];

    for (const entry of cases) {
      const eventCount = events.characterEvents.length;
      const writeCount = storage.setCount;
      const returned = entry.write();
      assert.deepEqual(entry.read(), entry.expected, `${entry.name} should expose the committed value`);
      assert.deepEqual(returned, manager.getSnapshot(), `${entry.name} should return the committed state`);
      assert.equal(events.characterEvents.length, eventCount + 1, `${entry.name} should publish once`);
      assert.equal(storage.setCount, writeCount + 1, `${entry.name} should persist once`);

      entry.write();
      assert.equal(events.characterEvents.length, eventCount + 1, `${entry.name} no-op should not publish`);
      assert.equal(storage.setCount, writeCount + 1, `${entry.name} no-op should not persist`);
    }
  } finally {
    if (previousWindow) {
      Object.defineProperty(globalThis, 'window', previousWindow);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
  }
});

test('class-agnostic complete reset reuses the initializer, clears all slices, persists, and publishes', { concurrency: false }, () => {
  const storage = new MemoryStorage();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });

  try {
    const { manager, events } = createReadyManager('Aria');
    const before = manager.getSnapshot();
    manager.replaceClassState({
      ...before.document.build.classState,
      primary: { ...before.document.build.classState.primary, classId: 'bard', subclassId: 'wordsmith' },
    });
    manager.replaceNotesState([createProfileNotes({ description: 'Old history' })]);
    manager.replaceAdvancementState({ ...before.document.advancement, level: 7 });
    manager.replaceEquipmentState({
      ...before.document.build.equipment,
      availableWeaponIds: ['rapier'],
    });
    manager.replaceExperienceState([{
      id: 'old-experience',
      profileId: 'primary',
      modifierKey: RECORD_KEY,
      name: 'Old Experience',
      baseModifier: 2,
      sourceKind: 'starting',
      sourceId: 'starting:experience:1',
    }]);
    manager.replaceDerivedDataState([REQUEST], [CONTRIBUTION]);
    const runtime = manager.getPlayState();
    const companion = structuredClone(runtime.profiles[0]);
    companion.id = 'companion-sheet';
    companion.kind = 'companion';
    companion.label = 'Companion';
    companion.sourceSectionId = 'companion-sheet';
    manager.replacePlayState({ ...runtime, profiles: [...runtime.profiles, companion] });
    events.characterEvents.length = 0;
    const writeCount = storage.setCount;

    const reset = manager.resetToNewCharacter();

    assert.equal(reset.document.metadata.name, 'Aria');
    assert.equal(reset.document.metadata.packId, 'core');
    assert.equal(reset.document.build.classState.primary.classId, undefined);
    assert.deepEqual(reset.document.notes, []);
    assert.equal(reset.document.advancement.level, 1);
    assert.deepEqual(reset.document.build.experiences, []);
    assert.deepEqual(reset.document.build.equipment.availableWeaponIds, []);
    assert.deepEqual(reset.document.enhancements, { requests: [], contributions: [] });
    assert.equal(reset.document.runtime.profiles.length, 1);
    assert.equal(events.characterEvents.length, 1);
    assert.equal(storage.setCount, writeCount + 1);
    const cached = JSON.parse(storage.getItem('dhcm.character') ?? '{}') as { document: CharacterDocument };
    assert.deepEqual(cached.document, reset.document);
  } finally {
    if (previousWindow) {
      Object.defineProperty(globalThis, 'window', previousWindow);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
  }
});

test('complete reset rejects an unloaded placeholder without persistence or publication', { concurrency: false }, () => {
  const storage = new MemoryStorage();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });

  try {
    const { manager, events } = createManager();
    const writeCount = storage.setCount;
    assert.throws(() => manager.resetToNewCharacter(), /loaded character/i);
    assert.equal(manager.getSnapshot().status, 'idle');
    assert.equal(events.characterEvents.length, 0);
    assert.equal(storage.setCount, writeCount);
  } finally {
    if (previousWindow) {
      Object.defineProperty(globalThis, 'window', previousWindow);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
  }
});

test('readiness queries remain owner-backed and primary-slot scoped', () => {
  const { manager } = createManager();
  assert.equal(manager.isCharacterLoaded(), false);
  manager.createNewCharacter('Aria', PACK);
  assert.equal(manager.isCharacterLoaded(), true);
  assert.equal(
    manager.getBaseScalarValue(CharacterScalarDefinition.RESOURCE_MAX_HOPE.key),
    6,
    'the canonical new-character profile starts with the normal Hope capacity',
  );
  assert.equal(manager.hasPrimaryClassSelected(), false);
  assert.equal(manager.hasPrimarySubclassSelected(), false);
  assert.equal(manager.hasSelectedClassAndSubclass(), false);
  assert.equal(manager.isMixedAncestryEnabled(), false);
  assert.equal(manager.hasPrimaryAncestrySelected(), false);
  assert.equal(manager.hasSecondaryAncestrySelected(), false);
  assert.equal(manager.hasCommunitySelected(), false);

  const classState = manager.getClassState();
  manager.replaceClassState({
    primary: { ...classState.primary, classId: 'bard', subclassId: 'wordsmith' },
    secondary: { ...classState.secondary, enabled: true, classId: 'ranger' },
  });
  assert.equal(manager.hasPrimaryClassSelected(), true);
  assert.equal(manager.hasPrimarySubclassSelected(), true);
  assert.equal(manager.hasSelectedClassAndSubclass(), true);

  manager.replaceHeritageState({
    ancestryMode: 'mixed',
    primaryAncestryId: 'human',
    secondaryAncestryId: 'elf',
    selectedAncestryFeatureIds: [],
    communityId: 'highborne',
  });
  assert.equal(manager.isMixedAncestryEnabled(), true);
  assert.equal(manager.hasPrimaryAncestrySelected(), true);
  assert.equal(manager.hasSecondaryAncestrySelected(), true);
  assert.equal(manager.hasCommunitySelected(), true);
});

test('canonical import/export round-trips strict baseValues and rejects superseded profile shapes', async () => {
  const { manager } = createReadyManager('My Hero');
  manager.replaceExperienceState([{
    id: 'experience-1',
    profileId: 'primary',
    modifierKey: RECORD_KEY,
    name: 'Interface Audit',
    baseModifier: 2,
    sourceKind: 'test',
    sourceId: 'source:character-manager',
  }]);
  const exported = manager.exportCurrentCharacter();
  assert.equal(exported.fileName, 'my-hero.json');
  const parsed = JSON.parse(exported.content) as CharacterDocument;
  assert.equal(Object.keys(parsed.runtime.profiles[0].baseValues).length, CHARACTER_SINGLETON_SCALAR_DEFINITIONS.length);

  const imported = createManager().manager;
  await imported.importCharacterFromFile(characterFile(parsed, 'hero.json'));
  assert.equal(imported.getSnapshot().source?.kind, 'file');
  assert.equal(imported.getBaseScalarValue(CharacterScalarDefinition.COMBAT_PROFICIENCY.key), 1);
  assert.deepEqual(imported.getExperienceState(), manager.getExperienceState());
  assert.equal(imported.getBaseScalarValue(RECORD_KEY), 2);

  const legacy = structuredClone(parsed) as unknown as Record<string, unknown>;
  const legacyProfile = ((legacy.runtime as { profiles: Record<string, unknown>[] }).profiles[0]);
  delete legacyProfile.baseValues;
  legacyProfile.base = { traits: {}, combat: {}, resources: {} };
  await imported.importCharacterFromFile(characterFile(legacy, 'legacy.json'));
  assert.equal(imported.getSnapshot().status, 'error');
  assert.match(imported.getSnapshot().error ?? '', /baseValues|unsupported/i);
});

test('strict runtime feature-action activations and positive uses persist while missing state normalizes empty', { concurrency: false }, async () => {
  const storage = new MemoryStorage();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });

  try {
    const { manager } = createReadyManager('Feature User');
    manager.replacePlayState({
      ...manager.getPlayState(),
      featureActionActivations: [{
        sourceKind: 'subclass',
        sourceId: 'elemental-origin',
        actionId: 'transcendence',
        profileId: 'primary',
        selectedOptionIds: ['severe-threshold', 'character-trait'],
      }, {
        sourceKind: 'subsystem_training',
        sourceId: 'selection:companion:module:comfort:box-1',
        actionId: 'creature-comfort',
        profileId: 'primary',
        selectedOptionIds: ['gain-hope'],
      }],
      featureActionUses: [{
        sourceKind: 'subclass',
        sourceId: 'elemental-origin',
        actionId: 'transcendence',
        profileId: 'primary',
        spentUses: 1,
      }, {
        sourceKind: 'subsystem_training',
        sourceId: 'selection:companion:module:comfort:box-1',
        actionId: 'creature-comfort',
        profileId: 'primary',
        spentUses: 1,
      }],
    });

    const restored = createManager().manager;
    assert.deepEqual(
      restored.getPlayState().featureActionActivations,
      manager.getPlayState().featureActionActivations,
    );
    assert.deepEqual(restored.getPlayState().featureActionUses, manager.getPlayState().featureActionUses);

    const exported = manager.exportCurrentCharacter();
    const imported = createManager().manager;
    await imported.importCharacterFromFile(new File([exported.content], 'feature-user.json'));
    assert.deepEqual(
      imported.getPlayState().featureActionActivations,
      manager.getPlayState().featureActionActivations,
    );
    assert.deepEqual(imported.getPlayState().featureActionUses, manager.getPlayState().featureActionUses);

    const missing = JSON.parse(exported.content) as CharacterDocument;
    delete (missing.runtime as unknown as { featureActionActivations?: unknown }).featureActionActivations;
    delete (missing.runtime as unknown as { featureActionUses?: unknown }).featureActionUses;
    await imported.importCharacterFromFile(characterFile(missing, 'missing-uses.json'));
    assert.deepEqual(imported.getPlayState().featureActionActivations, []);
    assert.deepEqual(imported.getPlayState().featureActionUses, []);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('runtime feature-action activation import rejects empty selections, duplicate identities or options, unsupported sources, and unknown fields', async () => {
  const { manager } = createReadyManager();
  const document = manager.getSnapshot().document;
  const valid = {
    sourceKind: 'subclass',
    sourceId: 'elemental-origin',
    actionId: 'transcendence',
    profileId: 'primary',
    selectedOptionIds: ['severe-threshold', 'character-trait'],
  };
  const invalidActivationSets = [
    [{ ...valid, selectedOptionIds: [] }],
    [{ ...valid, selectedOptionIds: ['severe-threshold', 'severe-threshold'] }],
    [{ ...valid, sourceKind: 'card' }],
    [{ ...valid, targets: ['trait.strength'] }],
    [valid, valid],
  ];

  for (const featureActionActivations of invalidActivationSets) {
    const invalid = structuredClone(document) as CharacterDocument;
    (invalid.runtime as unknown as { featureActionActivations: unknown }).featureActionActivations = featureActionActivations;
    await manager.importCharacterFromFile(characterFile(invalid, 'invalid-activations.json'));
    assert.equal(manager.getSnapshot().status, 'error');
  }
});

test('runtime feature-action use import rejects zero counts, duplicate identities, unsupported sources, and unknown fields', async () => {
  const { manager } = createReadyManager();
  const document = manager.getSnapshot().document;
  const valid = {
    sourceKind: 'class',
    sourceId: 'sorcerer',
    actionId: 'focused-state',
    profileId: 'primary',
    spentUses: 1,
  };
  const invalidUseSets = [
    [{ ...valid, spentUses: 0 }],
    [{ ...valid, sourceKind: 'card' }],
    [{ ...valid, active: true }],
    [valid, valid],
  ];

  for (const featureActionUses of invalidUseSets) {
    const invalid = structuredClone(document) as CharacterDocument;
    (invalid.runtime as unknown as { featureActionUses: unknown }).featureActionUses = featureActionUses;
    await manager.importCharacterFromFile(characterFile(invalid, 'invalid-uses.json'));
    assert.equal(manager.getSnapshot().status, 'error');
  }
});

test('import rejects incomplete, non-finite, extra, and malformed canonical scalar maps', async () => {
  const { manager } = createReadyManager();
  const canonical = manager.getSnapshot().document;
  const invalidMaps: Array<Record<string, unknown>> = [
    { ...canonical.runtime.profiles[0].baseValues, 'trait.agility': Number.NaN },
    Object.fromEntries(Object.entries(canonical.runtime.profiles[0].baseValues).slice(1)),
    { ...canonical.runtime.profiles[0].baseValues, 'unknown.value': 2 },
  ];

  for (const baseValues of invalidMaps) {
    const invalid = structuredClone(canonical) as unknown as CharacterDocument;
    invalid.runtime.profiles[0].baseValues = baseValues as CharacterDocument['runtime']['profiles'][number]['baseValues'];
    await manager.importCharacterFromFile(characterFile(invalid));
    assert.equal(manager.getSnapshot().status, 'error');
  }

  await manager.importCharacterFromFile(new File(['not json'], 'broken.json'));
  assert.equal(manager.getSnapshot().status, 'error');
});

test('import publishes loading and terminal states, persists only success, and preserves the document on failure', { concurrency: false }, async () => {
  const storage = new MemoryStorage();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });

  try {
    const { manager, events } = createReadyManager('Before Import');
    const importedDocument = manager.getSnapshot().document;
    importedDocument.metadata.name = 'Imported Hero';
    events.characterEvents.length = 0;
    const writesBeforeSuccess = storage.setCount;

    await manager.importCharacterFromFile(characterFile(importedDocument, 'imported.json'));

    assert.deepEqual(events.characterEvents.map((event) => event.status), ['loading', 'ready']);
    assert.equal(events.characterEvents[1].source?.kind, 'file');
    assert.equal(manager.getSnapshot().document.metadata.name, 'Imported Hero');
    assert.equal(storage.setCount, writesBeforeSuccess + 1);

    const beforeFailure = manager.getSnapshot().document;
    events.characterEvents.length = 0;
    const writesBeforeFailure = storage.setCount;
    await manager.importCharacterFromFile(characterFile('not-json'));

    assert.deepEqual(events.characterEvents.map((event) => event.status), ['loading', 'error']);
    assert.deepEqual(manager.getSnapshot().document, beforeFailure);
    assert.equal(storage.setCount, writesBeforeFailure);
  } finally {
    if (previousWindow) {
      Object.defineProperty(globalThis, 'window', previousWindow);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
  }
});

test('strict import rejects malformed canonical envelope and runtime fields', async () => {
  const { manager } = createReadyManager();
  const canonical = manager.getSnapshot().document;
  const alternateProfile = {
    ...canonical.runtime.profiles[0],
    id: 'forms',
    kind: 'alternateForm',
    label: 'Forms',
    sourceSectionId: 'forms',
    progression: {
      ...canonical.runtime.profiles[0].progression,
      savedAlternateForms: [{
        id: 'form:1', label: 'Wolf', optionId: 'forms:wolf',
        componentOptionIds: [], advantageIds: [], featureSelections: [],
      }],
    },
    activeState: { savedAlternateFormId: 'form:1' },
  };
  const invalidDocuments: unknown[] = [
    null,
    { ...canonical, schemaVersion: 2 },
    { ...canonical, metadata: { ...canonical.metadata, packId: 7 } },
    { ...canonical, build: { ...canonical.build, experiences: {} } },
    { ...canonical, enhancements: { requests: {}, contributions: [] } },
    { ...canonical, runtime: { profiles: [] } },
    { ...canonical, runtime: { profiles: [canonical.runtime.profiles[0], canonical.runtime.profiles[0]] } },
    {
      ...canonical,
      runtime: {
        profiles: [{ ...canonical.runtime.profiles[0], playState: { ...canonical.runtime.profiles[0].playState, hope: -1 } }],
      },
    },
    {
      ...canonical,
      runtime: {
        profiles: [{
          ...canonical.runtime.profiles[0],
          progression: { ...canonical.runtime.profiles[0].progression, selectedOptionIds: [1] },
        }],
      },
    },
    {
      ...canonical,
      runtime: {
        profiles: [{
          ...canonical.runtime.profiles[0],
          progression: { ...canonical.runtime.profiles[0].progression, setupValues: { choice: 1 } },
        }],
      },
    },
    {
      ...canonical,
      runtime: { ...canonical.runtime, profiles: [canonical.runtime.profiles[0], {
        ...alternateProfile,
        progression: { ...alternateProfile.progression, savedAlternateForms: 'bad' },
      }] },
    },
    {
      ...canonical,
      runtime: { ...canonical.runtime, profiles: [canonical.runtime.profiles[0], {
        ...alternateProfile,
        activeState: { savedAlternateFormId: 'missing' },
      }] },
    },
    {
      ...canonical,
      runtime: { ...canonical.runtime, profiles: [canonical.runtime.profiles[0], {
        ...alternateProfile,
        progression: {
          ...alternateProfile.progression,
          savedAlternateForms: [
            ...alternateProfile.progression.savedAlternateForms,
            alternateProfile.progression.savedAlternateForms[0],
          ],
        },
      }] },
    },
    {
      ...canonical,
      runtime: { ...canonical.runtime, profiles: [{
        ...canonical.runtime.profiles[0],
        progression: { ...canonical.runtime.profiles[0].progression, savedAlternateForms: [] },
      }] },
    },
    { ...canonical, notes: [{ ...createProfileNotes(), sessionNotes: {} }] },
    { ...canonical, notes: [{ ...createProfileNotes(), portrait: 'invalid' }] },
  ];

  for (const document of invalidDocuments) {
    await manager.importCharacterFromFile(characterFile(document));
    assert.equal(manager.getSnapshot().status, 'error');
  }
});

test('strict import rejects the superseded reference-only alternate-form representation', async () => {
  const { manager } = createReadyManager();
  const document = manager.getSnapshot().document;
  document.runtime.profiles.push({
    ...structuredClone(document.runtime.profiles[0]),
    id: 'forms',
    kind: 'alternateForm',
    label: 'Forms',
    sourceSectionId: 'forms',
    progression: {
      selectedOptionIds: [], resolvedRequestIds: [], contributionIds: [],
      savedAlternateForms: [{
        id: 'form:1', label: 'Wolf', description: 'Grey wolf', notes: 'Player note',
        optionId: 'forms:wolf', componentOptionIds: [], advantageIds: [], featureSelections: [],
      }],
    },
    activeState: { savedAlternateFormId: 'form:1' },
  });

  await manager.importCharacterFromFile(characterFile(document));

  assert.equal(manager.getSnapshot().status, 'error');
});

test('strict import/export accepts only the closed pack-referenced saved-form representation', async () => {
  const createDocument = () => {
    const document = createReadyManager().manager.getSnapshot().document;
    document.runtime.moduleStates.push({
      id: 'forms',
      kind: 'alternateForm',
      sourceSectionId: 'forms',
      savedAlternateForms: [{
        id: 'form:1',
        templateId: 'forms:hybrid',
        composition: {
          componentTemplateIds: ['forms:wolf', 'forms:bear'],
          advantageIds: ['locate', 'sprint'],
          featureSelections: [{ componentTemplateId: 'forms:wolf', featureId: 'pack-hunter' }],
        },
        customization: {
          name: 'Shadow Wolf', appearance: 'Grey coat', notes: 'Protect the pack.',
          attackDescription: 'Silver claws',
        },
      }],
    });
    document.runtime.activeModes.push({
      kind: 'alternateForm', moduleId: 'forms', savedAlternateFormId: 'form:1',
      activationModeId: 'standard', inputSelections: [],
    });
    return document;
  };
  const document = createDocument();
  const { manager } = createManager();
  await manager.importCharacterFromFile(characterFile(document));
  assert.equal(manager.getSnapshot().status, 'ready');
  const exported = JSON.parse(manager.exportCurrentCharacter().content) as CharacterDocument;
  assert.deepEqual(exported.runtime.moduleStates[0], document.runtime.moduleStates[0]);
  assert.deepEqual(exported.runtime.activeModes[0], document.runtime.activeModes[0]);

  const portrait = { mimeType: 'image/webp', dataUrl: 'data:image/webp;base64,YQ==', updatedAt: '2026-11-12T00:00:00.000Z' };
  document.runtime.moduleStates[0].savedAlternateForms[0].portrait = portrait;
  await manager.importCharacterFromFile(characterFile(document));
  assert.equal(manager.getSnapshot().status, 'ready');
  assert.deepEqual(JSON.parse(manager.exportCurrentCharacter().content).runtime.moduleStates[0], document.runtime.moduleStates[0]);

  const malformedForms: unknown[] = [
    { ...document.runtime.moduleStates[0].savedAlternateForms[0], portrait: null },
    { ...document.runtime.moduleStates[0].savedAlternateForms[0], portrait: { ...portrait, extra: true } },
    { ...document.runtime.moduleStates[0].savedAlternateForms[0], portrait: { ...portrait, dataUrl: 'data:image/jpeg;base64,YQ==' } },
    { ...document.runtime.moduleStates[0].savedAlternateForms[0], portrait: { ...portrait, dataUrl: portrait.dataUrl + 'A'.repeat(300 * 1024) } },
    {
      id: 'legacy', label: 'Legacy', optionId: 'forms:wolf',
      componentOptionIds: [], advantageIds: [], featureSelections: [],
    },
    { ...document.runtime.moduleStates[0].savedAlternateForms[0], extra: true },
    { ...document.runtime.moduleStates[0].savedAlternateForms[0], templateId: '' },
    { ...document.runtime.moduleStates[0].savedAlternateForms[0], composition: undefined },
    {
      ...document.runtime.moduleStates[0].savedAlternateForms[0],
      composition: { componentTemplateIds: ['forms:wolf', 'forms:wolf'], advantageIds: [], featureSelections: [] },
    },
    {
      ...document.runtime.moduleStates[0].savedAlternateForms[0],
      composition: {
        componentTemplateIds: ['forms:wolf'], advantageIds: [],
        featureSelections: ['pack-hunter'],
      },
    },
    {
      ...document.runtime.moduleStates[0].savedAlternateForms[0],
      composition: {
        componentTemplateIds: ['forms:wolf'], advantageIds: [],
        featureSelections: [
          { componentTemplateId: 'forms:wolf', featureId: 'pack-hunter' },
          { componentTemplateId: 'forms:wolf', featureId: 'pack-hunter' },
        ],
      },
    },
    {
      ...document.runtime.moduleStates[0].savedAlternateForms[0],
      customization: { name: 'Wolf', tier: 4 },
    },
    {
      ...document.runtime.moduleStates[0].savedAlternateForms[0],
      tier: 4,
    },
    {
      ...document.runtime.moduleStates[0].savedAlternateForms[0],
      additionalActivationCosts: [{ resource: 'stress', operation: 'mark', amount: 1 }],
    },
  ];
  for (const form of malformedForms) {
    const invalid = createDocument();
    invalid.runtime.moduleStates[0].savedAlternateForms = [form as never];
    await manager.importCharacterFromFile(characterFile(invalid));
    assert.equal(manager.getSnapshot().status, 'error');
  }
});

test('import accepts canonical background answers, connections, and session notes arrays unchanged', async () => {
  const document = createReadyManager().manager.getSnapshot().document;
  const notes = createProfileNotes();
  notes.backgroundAnswers = [{
    id: 'background-answer:1',
    prompt: 'What did you leave behind?',
    answer: 'A quiet village.',
  }];
  notes.connections = [{
    id: 'connection:1',
    characterName: 'Bryn',
    prompt: 'How are you connected?',
    description: 'We survived the same expedition.',
  }];
  notes.sessionNotes = [{
    id: 'session-note:1',
    text: 'Found the blue key.',
    createdAt: '2026-06-20T00:00:00.000Z',
    updatedAt: '2026-06-21T00:00:00.000Z',
  }];
  document.notes = [notes];
  const { manager } = createManager();

  await manager.importCharacterFromFile(characterFile(document));

  assert.equal(manager.getSnapshot().status, 'ready');
  assert.deepEqual(manager.getNotesState(), document.notes);
});

test('Notes storage and import reject duplicate, unknown, and legacy singular profile state atomically', async () => {
  const { manager } = createReadyManager();
  const before = manager.getSnapshot();
  const primary = createProfileNotes({ description: 'Primary' });
  assert.throws(() => manager.replaceNotesState([primary, primary]), /notes profile ids must be unique/i);
  assert.throws(() => manager.replaceNotesState([createProfileNotes({ profileId: 'missing' })]), /notes profile does not exist/i);
  assert.deepEqual(manager.getSnapshot(), before);

  const legacy = structuredClone(before.document) as unknown as Record<string, unknown>;
  legacy.notes = createProfileNotes();
  await manager.importCharacterFromFile(characterFile(legacy));
  assert.equal(manager.getSnapshot().status, 'error');
  assert.match(manager.getSnapshot().error ?? '', /notes must be an array/i);
  assert.deepEqual(manager.getSnapshot().document, before.document);
});

test('import rejects malformed notes collections and entries without replacing canonical state', async () => {
  const { manager } = createReadyManager();
  const canonical = manager.getSnapshot().document;
  const cases: Array<{
    field: 'backgroundAnswers' | 'connections' | 'sessionNotes';
    value: unknown;
    errorPattern: RegExp;
  }> = [
    { field: 'backgroundAnswers', value: {}, errorPattern: /backgroundAnswers/iu },
    { field: 'backgroundAnswers', value: [null], errorPattern: /backgroundAnswers entry/iu },
    {
      field: 'backgroundAnswers',
      value: [{ id: 'answer:1', prompt: 7, answer: '' }],
      errorPattern: /background answer prompt/iu,
    },
    { field: 'connections', value: {}, errorPattern: /connections/iu },
    { field: 'connections', value: [null], errorPattern: /connections entry/iu },
    {
      field: 'connections',
      value: [{ id: 'connection:1', characterName: '', prompt: '', description: 7 }],
      errorPattern: /connection description/iu,
    },
    { field: 'sessionNotes', value: {}, errorPattern: /sessionNotes/iu },
    { field: 'sessionNotes', value: [null], errorPattern: /sessionNotes entry/iu },
    {
      field: 'sessionNotes',
      value: [{ id: 'note:1', text: '', createdAt: '2026-06-20T00:00:00.000Z', updatedAt: 7 }],
      errorPattern: /session note updatedAt/iu,
    },
  ];

  for (const { field, value, errorPattern } of cases) {
    const document = structuredClone(canonical) as unknown as Record<string, unknown>;
    const notes = createProfileNotes() as unknown as Record<string, unknown>;
    notes[field] = value;
    document.notes = [notes];

    await manager.importCharacterFromFile(characterFile(document));

    assert.equal(manager.getSnapshot().status, 'error', field);
    assert.match(manager.getSnapshot().error ?? '', errorPattern);
    assert.deepEqual(manager.getSnapshot().document, canonical);
  }
});

test('import rejects unsafe stored portrait metadata at the CharacterManager boundary', async () => {
  const { manager } = createReadyManager();
  const document = manager.getSnapshot().document;
  document.notes = [createProfileNotes({ portrait: {
    mimeType: 'image/webp',
    dataUrl: `data:image/webp;base64,${'A'.repeat(300 * 1024)}`,
    updatedAt: '2026-06-19T00:00:00.000Z',
  } })];

  await manager.importCharacterFromFile(characterFile(document));
  assert.equal(manager.getSnapshot().status, 'error');
  assert.match(manager.getSnapshot().error ?? '', /Image too large/);
});

test('notes storage rejects unsafe portrait metadata without persistence or publication', { concurrency: false }, () => {
  const storage = new MemoryStorage();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });

  try {
    const { manager, events } = createReadyManager();
    const before = manager.getSnapshot();
    const writeCount = storage.setCount;
    assert.throws(() => manager.replaceNotesState([createProfileNotes({
      portrait: {
        mimeType: 'image/webp',
        dataUrl: `data:image/webp;base64,${'A'.repeat(300 * 1024)}`,
        updatedAt: '2026-06-19T00:00:00.000Z',
      },
    })]), /Image too large/);
    assert.deepEqual(manager.getSnapshot(), before);
    assert.equal(events.characterEvents.length, 0);
    assert.equal(storage.setCount, writeCount);
  } finally {
    if (previousWindow) {
      Object.defineProperty(globalThis, 'window', previousWindow);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
  }
});

test('canonical import and export preserve every non-scalar character section', async () => {
  const { manager } = createReadyManager();
  const initial = manager.getSnapshot();
  manager.replaceNotesState([createProfileNotes({ description: 'Persistent notes' })]);
  manager.replaceClassState({
    ...initial.document.build.classState,
    primary: { ...initial.document.build.classState.primary, classId: 'bard' },
  });
  manager.replaceHeritageState({ ...initial.document.build.heritage, communityId: 'highborne' });
  manager.replaceEquipmentState({ ...initial.document.build.equipment, availableWeaponIds: ['rapier'] });
  manager.replaceCardState({ ...initial.document.build.cards, owned: ['card-1'] });
  manager.replaceAdvancementState({ ...initial.document.advancement, level: 3 });

  const exported = manager.exportCurrentCharacter();
  const imported = createManager().manager;
  await imported.importCharacterFromFile(new File([exported.content], 'round-trip.json'));
  const before = JSON.parse(exported.content) as CharacterDocument;
  const after = imported.getSnapshot().document;

  assert.deepEqual(after.build, before.build);
  assert.deepEqual(after.advancement, before.advancement);
  assert.deepEqual(after.enhancements, before.enhancements);
  assert.deepEqual(after.runtime, before.runtime);
  assert.deepEqual(after.play, before.play);
  assert.deepEqual(after.notes, before.notes);
});

test('import structurally enforces closed unique Companion training selection identities', async () => {
  const { manager } = createReadyManager();
  const canonical = manager.getSnapshot().document;
  const cases = [
    [{ moduleId: 'module', optionId: 'option', boxId: 'box', extra: true }],
    [{ moduleId: '', optionId: 'option', boxId: 'box' }],
    [{ moduleId: 'module', optionId: 'option', boxId: 'box' }, { moduleId: 'module', optionId: 'option', boxId: 'box' }],
  ];
  for (const selections of cases) {
    const document = structuredClone(canonical) as unknown as Record<string, unknown>;
    (document.advancement as Record<string, unknown>).companionTraining = { selections };
    await manager.importCharacterFromFile(characterFile(document));
    assert.equal(manager.getSnapshot().status, 'error');
    assert.deepEqual(manager.getSnapshot().document, canonical);
  }
});

test('canonical local cache restores through the strict envelope and invalid cache is discarded', { concurrency: false }, () => {
  const storage = new MemoryStorage();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });

  try {
    const first = createReadyManager('Cached').manager;
    const restored = createManager().manager;
    assert.equal(restored.getSnapshot().status, 'ready');
    assert.equal(restored.getSnapshot().source?.kind, 'new');
    assert.equal(restored.getSnapshot().document.metadata.name, 'Cached');

    const legacyEnvelope = JSON.parse(storage.getItem('dhcm.character') ?? '{}') as {
      document: Record<string, unknown>;
    };
    legacyEnvelope.document.notes = createProfileNotes();
    storage.setItem('dhcm.character', JSON.stringify(legacyEnvelope));
    const discarded = createManager().manager;
    assert.equal(discarded.getSnapshot().status, 'idle');
    assert.equal(discarded.getSnapshot().document.metadata.name, '');
  } finally {
    if (previousWindow) {
      Object.defineProperty(globalThis, 'window', previousWindow);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
  }
});

test('slice writes update updatedAt and cache once while no-op writes persist nothing', { concurrency: false }, async () => {
  const storage = new MemoryStorage();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });

  try {
    const manager = createReadyManager('Cached').manager;
    const document = manager.getSnapshot().document;
    document.metadata.updatedAt = '2000-01-01T00:00:00.000Z';
    await manager.importCharacterFromFile(characterFile(document));
    const writesBeforeChange = storage.setCount;
    manager.replaceEquipmentState({ ...manager.getEquipmentState(), availableWeaponIds: ['rapier'] });
    const changed = manager.getSnapshot();
    assert.notEqual(changed.document.metadata.updatedAt, '2000-01-01T00:00:00.000Z');
    assert.equal(storage.setCount, writesBeforeChange + 1);

    const writesBeforeNoOp = storage.setCount;
    manager.replaceEquipmentState(manager.getEquipmentState());
    assert.equal(storage.setCount, writesBeforeNoOp);
    const cache = JSON.parse(storage.getItem('dhcm.character') ?? '{}') as { document: CharacterDocument };
    assert.deepEqual(cache.document.build.equipment.availableWeaponIds, ['rapier']);
  } finally {
    if (previousWindow) {
      Object.defineProperty(globalThis, 'window', previousWindow);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
  }
});

test('new-character creation rejects blank names without caching and publishes successful creation once', { concurrency: false }, () => {
  const storage = new MemoryStorage();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });

  try {
    const { manager, events } = createManager();
    const writesBeforeBlank = storage.setCount;
    manager.createNewCharacter('   ', PACK);
    assert.equal(manager.getSnapshot().status, 'error');
    assert.match(manager.getSnapshot().error ?? '', /name/i);
    assert.equal(events.characterEvents.length, 1);
    assert.equal(storage.setCount, writesBeforeBlank);

    events.characterEvents.length = 0;
    const writesBeforeSuccess = storage.setCount;
    manager.createNewCharacter('  Aria  ', PACK);
    assert.equal(manager.getSnapshot().status, 'ready');
    assert.equal(manager.getSnapshot().document.metadata.name, 'Aria');
    assert.equal(manager.getSnapshot().source?.kind, 'new');
    assert.equal(events.characterEvents.length, 1);
    assert.equal(storage.setCount, writesBeforeSuccess + 1);
  } finally {
    if (previousWindow) {
      Object.defineProperty(globalThis, 'window', previousWindow);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
  }
});

test('export without document changes publishes prepared state without rewriting the cache', { concurrency: false }, () => {
  const storage = new MemoryStorage();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });

  try {
    const { manager, events } = createReadyManager('My Hero');
    const writeCount = storage.setCount;
    manager.registerExportReconciler((document) => document);

    const result = manager.exportCurrentCharacter();

    assert.equal(result.fileName, 'my-hero.json');
    assert.deepEqual(JSON.parse(result.content), manager.getSnapshot().document);
    assert.equal(manager.getSnapshot().status, 'ready');
    assert.match(manager.getSnapshot().message ?? '', /Prepared/);
    assert.equal(events.characterEvents.length, 1);
    assert.equal(storage.setCount, writeCount);
  } finally {
    if (previousWindow) {
      Object.defineProperty(globalThis, 'window', previousWindow);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
  }
});

test('export reconcilers run in registration order, persist changed documents once, and publish commit plus prepared states', { concurrency: false }, () => {
  const storage = new MemoryStorage();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });

  try {
    const { manager, events } = createReadyManager('Aria');
    manager.registerExportReconciler((document) => ({
      ...document,
      notes: [createProfileNotes({ description: 'First' })],
    }));
    manager.registerExportReconciler((document) => ({
      ...document,
      notes: document.notes.map((notes) => ({ ...notes, description: `${notes.description}, second` })),
    }));
    const writeCount = storage.setCount;

    const exported = JSON.parse(manager.exportCurrentCharacter().content) as CharacterDocument;

    assert.equal(exported.notes[0]?.description, 'First, second');
    assert.equal(manager.getNotesState()[0]?.description, 'First, second');
    assert.deepEqual(events.characterEvents.map((event) => event.status), ['ready', 'ready']);
    assert.equal(storage.setCount, writeCount + 1);
  } finally {
    if (previousWindow) {
      Object.defineProperty(globalThis, 'window', previousWindow);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
  }
});

test('export rejects an invalid reconciler result without persistence or publication', { concurrency: false }, () => {
  const storage = new MemoryStorage();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });

  try {
    const { manager, events } = createReadyManager('Aria');
    manager.registerExportReconciler(() => ({}) as CharacterDocument);
    const before = manager.getSnapshot();
    const writeCount = storage.setCount;

    assert.throws(() => manager.exportCurrentCharacter(), /Character|record|schema.?version/i);
    assert.deepEqual(manager.getSnapshot(), before);
    assert.equal(events.characterEvents.length, 0);
    assert.equal(storage.setCount, writeCount);
  } finally {
    if (previousWindow) {
      Object.defineProperty(globalThis, 'window', previousWindow);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
  }
});

test('Transformation import and explicit replacement require active ids and reject before document mutation', async () => {
  const manager = new CharacterManager({ eventBus: new FakeEventBus(), resolveTransformationIds: () => ['ghost'] });
  manager.createNewCharacter('Fresh', PACK);
  manager.replaceHeritageState({ ...manager.getHeritageState(), transformationId: 'ghost' });
  const document = manager.getSnapshot().document;
  for (const id of ['unknown', 1, ['ghost']]) {
    const invalid = structuredClone(document);
    (invalid.build.heritage as unknown as { transformationId: unknown }).transformationId = id;
    await manager.importCharacterFromFile(characterFile(invalid));
    assert.equal(manager.getSnapshot().status, 'error');
    assert.deepEqual(manager.getSnapshot().document, document);
  }
  await manager.importCharacterFromFile(characterFile(document));
  assert.equal(manager.getSnapshot().status, 'ready');
  assert.equal(manager.getHeritageState().transformationId, 'ghost');
  assert.throws(() => manager.replaceHeritageState({ ...manager.getHeritageState(), transformationId: 'unknown' }), /Transformation/);
  for (const resolver of [undefined, () => null, () => []]) {
    const other = new CharacterManager({ eventBus: new FakeEventBus(), resolveTransformationIds: resolver });
    await other.importCharacterFromFile(characterFile(document));
    assert.equal(other.getSnapshot().status, 'error');
    await other.importCharacterFromFile(characterFile({ ...document, build: { ...document.build, heritage: { ...document.build.heritage, transformationId: null } } }));
    assert.equal(other.getSnapshot().status, 'ready');
  }
});

test('fresh Transformation cache save/load preserves selection when pack lookup is unavailable', { concurrency: false }, () => {
  const storage = new MemoryStorage();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });
  try {
    const manager = new CharacterManager({ eventBus: new FakeEventBus(), resolveTransformationIds: () => ['ghost'] });
    manager.createNewCharacter('Fresh', PACK);
    manager.replaceHeritageState({ ...manager.getHeritageState(), transformationId: 'ghost' });
    const unavailable = new CharacterManager({ eventBus: new FakeEventBus(), resolveTransformationIds: () => null });
    assert.equal(unavailable.getHeritageState().transformationId, 'ghost');
    const loaded = new CharacterManager({ eventBus: new FakeEventBus(), resolveTransformationIds: () => ['ghost'] });
    assert.equal(loaded.getHeritageState().transformationId, 'ghost');
    const empty = new CharacterManager({ eventBus: new FakeEventBus(), resolveTransformationIds: () => [] });
    assert.equal(empty.isCharacterLoaded(), false);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else delete (globalThis as { window?: unknown }).window;
  }
});


test('primary class initialization accepts generated class-category bases and resets absent class bases', () => {
  const { manager, events } = createReadyManager();
  const ordinary = [
    { key: CharacterScalarDefinition.COMBAT_EVASION.key, value: 9 },
    { key: CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key, value: 7 },
    { key: CharacterScalarDefinition.RESOURCE_MAX_STRESS.key, value: 5 },
  ];
  manager.applyPrimaryClassInitialization({ classId: 'synthetic', baseValues: [
    ...ordinary, { key: CharacterScalarDefinition.CLASS_COMBO_DIE_SIZE.key, value: 4 },
  ] });
  assert.equal(manager.getBaseScalarValue(CharacterScalarDefinition.CLASS_COMBO_DIE_SIZE.key), 4);
  const before = events.characterEvents.length;
  manager.applyPrimaryClassInitialization({ classId: 'synthetic', baseValues: [...ordinary,
    { key: CharacterScalarDefinition.CLASS_COMBO_DIE_SIZE.key, value: 4 },
  ] });
  assert.equal(events.characterEvents.length, before);
  manager.applyPrimaryClassInitialization({ classId: 'other', baseValues: ordinary });
  assert.equal(manager.getBaseScalarValue(CharacterScalarDefinition.CLASS_COMBO_DIE_SIZE.key), 0);
});
const C7_ROLL_KEYS=['combat.action_roll','combat.reaction_roll'] as const;
test('C7 exact registered roll singleton defaults and cloned schema1 file compatibility preserve finite values',async()=>{const {manager,events}=createReadyManager();const doc=manager.getSnapshot().document;const old=structuredClone(doc);delete old.runtime.profiles[0].baseValues[C7_ROLL_KEYS[0]];delete old.runtime.profiles[0].baseValues[C7_ROLL_KEYS[1]];const copy=structuredClone(old);await manager.importCharacterFromFile(characterFile(old));assert.deepEqual(old,copy);assert.equal(manager.getBaseScalarValue(C7_ROLL_KEYS[0]),0);assert.equal(manager.getBaseScalarValue(C7_ROLL_KEYS[1]),0);assert.deepEqual(events.characterEvents.map(e=>e.status),['loading','ready']);const finite=manager.getSnapshot().document;finite.runtime.profiles[0].baseValues={...finite.runtime.profiles[0].baseValues,[C7_ROLL_KEYS[0]]:3.5,[C7_ROLL_KEYS[1]]:-2};await manager.importCharacterFromFile(characterFile(finite));assert.equal(manager.getBaseScalarValue(C7_ROLL_KEYS[0]),3.5);assert.equal(manager.getBaseScalarValue(C7_ROLL_KEYS[1]),-2);assert.equal(JSON.parse(manager.exportCurrentCharacter().content).schemaVersion,1);});
test('C7 valid old cache restores new roll bases without rewriting cache or resetting other state',{concurrency:false},()=>{const storage=new MemoryStorage(),beforeWindow=Object.getOwnPropertyDescriptor(globalThis,'window');Object.defineProperty(globalThis,'window',{configurable:true,value:{localStorage:storage}});try{const {manager}=createReadyManager('Kept');const key=storage.key(0)!;const cached=JSON.parse(storage.getItem(key)!);for(const profile of cached.document.runtime.profiles)for(const roll of C7_ROLL_KEYS)delete profile.baseValues[roll];const bytes=JSON.stringify(cached);storage.setItem(key,bytes);const count=storage.setCount;const restored=createManager().manager;assert.equal(restored.getSnapshot().document.metadata.name,'Kept');assert.equal(restored.getBaseScalarValue(C7_ROLL_KEYS[0]),0);assert.equal(restored.getBaseScalarValue(C7_ROLL_KEYS[1]),0);assert.equal(storage.setCount,count);assert.equal(storage.getItem(key),bytes);}finally{if(beforeWindow)Object.defineProperty(globalThis,'window',beforeWindow);else Reflect.deleteProperty(globalThis,'window');}});
test('C7 compatibility does not fill other missing keys or replace invalid supplied roll values',async()=>{for(const edit of [(p:any)=>delete p.baseValues['trait.agility'],(p:any)=>p.baseValues[C7_ROLL_KEYS[0]]=null,(p:any)=>p.baseValues.unknown=1]){const {manager,events}=createReadyManager();const before=manager.getSnapshot().document;const bad=structuredClone(before);for(const key of C7_ROLL_KEYS)delete bad.runtime.profiles[0].baseValues[key];edit(bad.runtime.profiles[0]);await manager.importCharacterFromFile(characterFile(bad));assert.equal(manager.getSnapshot().status,'error');assert.deepEqual(manager.getSnapshot().document,before);assert.deepEqual(events.characterEvents.map(e=>e.status),['loading','error']);}});
test('C7 one absent roll key is repaired across profiles while internal writes remain exact',async()=>{
 const {manager}=createReadyManager();const runtime=manager.getPlayState();const companion=structuredClone(runtime.profiles[0]);companion.id='companion-rolls';companion.kind='companion';companion.label='Companion';companion.sourceSectionId='companion-rolls';manager.replacePlayState({...runtime,profiles:[...runtime.profiles,companion]});
 const old=manager.getSnapshot().document;for(const p of old.runtime.profiles){p.baseValues[C7_ROLL_KEYS[0]]=2.5;delete p.baseValues[C7_ROLL_KEYS[1]];}
 assert.throws(()=>manager.replacePlayState(old.runtime),/baseValues/i);await manager.importCharacterFromFile(characterFile(old));assert.equal(manager.getSnapshot().status,'ready');
 for(const p of manager.getPlayState().profiles){assert.equal(p.baseValues[C7_ROLL_KEYS[0]],2.5);assert.equal(p.baseValues[C7_ROLL_KEYS[1]],0);}
});

test('C8E domain-card activation and use preserve qualified selection through cache and file roundtrip',
  { concurrency: false }, async () => {
    const storage = new MemoryStorage();
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
    Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });
    try {
      const { manager } = createReadyManager('Candidate only');
      const identity = { sourceKind: 'domain-card' as const, sourceId: 'domain-card-one',
        actionId: 'aura', profileId: 'primary' };
      manager.replacePlayState({ ...manager.getPlayState(),
        featureActionActivations: [{ ...identity, selectedOptionIds: ['spellcast_trait:["presence","instinct"]'] }],
        featureActionUses: [{ ...identity, spentUses: 1 }],
      });
      const expected = manager.getPlayState();
      assert.deepEqual(createManager().manager.getPlayState(), expected);
      const imported = createManager().manager;
      await imported.importCharacterFromFile(characterFile(JSON.parse(manager.exportCurrentCharacter().content)));
      assert.deepEqual(imported.getPlayState(), expected);
      for (const bad of ['unknown', 'domain_card']) {
        const invalid = structuredClone(expected);
        Object.assign(invalid.featureActionActivations[0], { sourceKind: bad });
        assert.throws(() => manager.replacePlayState(invalid), /sourceKind/u);
        assert.deepEqual(manager.getPlayState(), expected);
      }
      const invalid = structuredClone(expected);
      invalid.featureActionActivations[0].selectedOptionIds.push(invalid.featureActionActivations[0].selectedOptionIds[0]);
      assert.throws(() => manager.replacePlayState(invalid), /unique/u);
    } finally {
      if (previous) Object.defineProperty(globalThis, 'window', previous);
      else Reflect.deleteProperty(globalThis, 'window');
    }
  });

test('profile condition ids preserve legacy omission and reject malformed or duplicate ids', async () => {
  const { manager } = createReadyManager();
  const legacy = manager.getSnapshot().document;
  const state = legacy.runtime.profiles[0]!.playState;
  assert.equal(state.activeConditionIds, undefined);
  await manager.importCharacterFromFile(characterFile(legacy));
  assert.equal(manager.getSnapshot().status, 'ready');
  for (const malformed of [null, 'hidden', ['hidden', 'hidden'], [' '], [1]]) {
    const invalid = structuredClone(legacy);
    Reflect.set(invalid.runtime.profiles[0]!.playState, 'activeConditionIds', malformed);
    await manager.importCharacterFromFile(characterFile(invalid));
    assert.equal(manager.getSnapshot().status, 'error');
  }
  state.activeConditionIds = ['hidden', 'restrained'];
  await manager.importCharacterFromFile(characterFile(legacy));
  assert.equal(manager.getSnapshot().status, 'ready');
  assert.deepEqual(JSON.parse(manager.exportCurrentCharacter().content).runtime.profiles[0].playState.activeConditionIds, state.activeConditionIds);
});

test('stance advancement survives cache and JSON and rejects malformed choices', { concurrency: false }, async () => {
  const storage = new MemoryStorage();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });
  try {
    const { manager } = createReadyManager();
    const legacy = manager.getSnapshot().document;
    assert.equal(legacy.advancement.stanceSelections, undefined);
    await manager.importCharacterFromFile(characterFile(legacy));
    assert.equal(manager.getSnapshot().status, 'ready');
    const selections = [{ moduleId: 'martial-stances', level: 2, stanceId: 'martial-stances:aggressive' }];
    manager.replaceAdvancementState({ ...legacy.advancement, level: 2, stanceSelections: selections });
    assert.deepEqual(createManager().manager.getAdvancementState().stanceSelections, selections);
    const exported = JSON.parse(manager.exportCurrentCharacter().content);
    await manager.importCharacterFromFile(characterFile(exported));
    assert.deepEqual(manager.getAdvancementState().stanceSelections, selections);
    for (const malformed of [
      null, [{ ...selections[0], level: 1 }], [{ ...selections[0], level: 2.5 }], [{ ...selections[0], level: 11 }],
      [{ ...selections[0], stanceId: ' ' }], [{ ...selections[0], other: true }], [...selections, ...selections],
      [...selections, { ...selections[0], level: 3 }],
    ]) {
      const invalid = structuredClone(exported);
      invalid.advancement.stanceSelections = malformed;
      await manager.importCharacterFromFile(characterFile(invalid));
      assert.equal(manager.getSnapshot().status, 'error');
      assert.deepEqual(manager.getAdvancementState().stanceSelections, selections);
    }
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('Martial Stance runtime round-trips and validates Focus and selected trait through CharacterManager', async () => {
  const { manager } = createReadyManager();
  const doc = manager.getSnapshot().document;
  assert.equal(doc.runtime.martialStance, undefined);
  const active = { moduleId: 'martial', focus: 6, refocusUsed: true, active: { stanceId: 'favored', traitId: 'strength' as const } };
  manager.replacePlayState({ ...doc.runtime, martialStance: active });
  const exported = JSON.parse(manager.exportCurrentCharacter().content);
  for (const invalid of [
    { ...active, focus: 7 }, { ...active, focus: 1.5 }, { ...active, refocusUsed: 'used' },
    { ...active, active: { ...active.active, traitId: 'unknown' } }, { ...active, active: {} },
  ]) {
    await manager.importCharacterFromFile(characterFile({ ...exported, runtime: { ...exported.runtime, martialStance: invalid } }));
    assert.equal(manager.getSnapshot().status, 'error');
    assert.deepEqual(manager.getPlayState().martialStance, active);
  }
  await manager.importCharacterFromFile(characterFile(exported));
  assert.equal(manager.getSnapshot().status, 'ready');
  assert.deepEqual(manager.getPlayState().martialStance, active);
});

test('Favor runtime persists saved zero and validates its strict balance on import', async () => {
  const { manager } = createReadyManager();
  const legacy = manager.getSnapshot().document;
  assert.equal(legacy.runtime.favor, undefined);
  manager.replacePlayState({ ...legacy.runtime, favor: { featureId: 'source', balance: 0 } });
  const exported = JSON.parse(manager.exportCurrentCharacter().content);
  for (const balance of [-1, 7, 2.5, null]) {
    const invalid = structuredClone(exported);
    invalid.runtime.favor.balance = balance;
    await manager.importCharacterFromFile(characterFile(invalid));
    assert.equal(manager.getSnapshot().status, 'error');
    assert.equal(manager.getPlayState().favor?.balance, 0);
  }
  await manager.importCharacterFromFile(characterFile(exported));
  assert.equal(manager.getSnapshot().status, 'ready');
  assert.deepEqual(manager.getPlayState().favor, { featureId: 'source', balance: 0 });
});

test('Prayer Dice import preserves a strict optional manual count and accepts legacy absence', async () => {
  const { manager } = createReadyManager();
  const legacy = manager.exportCurrentCharacter().content;
  manager.replacePlayState({ ...manager.getPlayState(), prayerDice: { featureId: 'prayer', count: 6 } });
  const exported = JSON.parse(manager.exportCurrentCharacter().content);
  for (const state of [{ featureId: 'prayer', count: -1 }, { featureId: 'prayer', count: Number.MAX_SAFE_INTEGER + 1 }, { featureId: 'prayer', count: 1.5 }, { featureId: '', count: 0 }, { featureId: 'prayer', count: '4' }, { featureId: 'prayer', count: 1, extra: true }]) {
    const invalid = structuredClone(exported); invalid.runtime.prayerDice = state;
    await manager.importCharacterFromFile(characterFile(invalid));
    assert.equal(manager.getSnapshot().status, 'error');
    assert.equal(manager.getPlayState().prayerDice?.count, 6);
  }
  await manager.importCharacterFromFile(characterFile(exported));
  assert.deepEqual(manager.getPlayState().prayerDice, { featureId: 'prayer', count: 6 });
  await manager.importCharacterFromFile(characterFile(JSON.parse(legacy)));
  assert.equal(manager.getPlayState().prayerDice, undefined);
});

test('Slayer Dice JSON accepts an optional nonnegative integer count without a Proficiency cap', async () => {
  const { manager } = createReadyManager(); const legacy = manager.exportCurrentCharacter().content;
  manager.replacePlayState({ ...manager.getPlayState(), slayerDice: { featureId: 'slayer', count: 25 } });
  const exported = JSON.parse(manager.exportCurrentCharacter().content);
  for (const state of [{ featureId: 'slayer', count: -1 }, { featureId: 'slayer', count: 1.5 }, { featureId: '', count: 1 }, { featureId: 'slayer', count: '1' }, { featureId: 'slayer', count: 1, extra: true }, { featureId: 'slayer', count: Number.MAX_SAFE_INTEGER + 1 }]) {
    const invalid = structuredClone(exported); invalid.runtime.slayerDice = state;
    await manager.importCharacterFromFile(characterFile(invalid));
    assert.equal(manager.getSnapshot().status, 'error');
    assert.equal(manager.getPlayState().slayerDice?.count, 25);
  }
  await manager.importCharacterFromFile(characterFile(exported));
  assert.equal(manager.getPlayState().slayerDice?.count, 25);
  await manager.importCharacterFromFile(characterFile(JSON.parse(legacy)));
  assert.equal(manager.getPlayState().slayerDice, undefined);
});

test('feature-action die face is optional, closed and preserved by character backup and restore', async () => {
  const { manager } = createReadyManager();
  const active = { sourceKind: 'class' as const, sourceId: 'source', actionId: 'action', profileId: 'primary', selectedOptionIds: ['one'], dieFace: 5 };
  manager.replacePlayState({ ...manager.getPlayState(), featureActionActivations: [active] });
  const exported = JSON.parse(manager.exportCurrentCharacter().content);
  for (const dieFace of [0, -1, 1.5, '2', 21, null]) {
    const invalid = structuredClone(exported); invalid.runtime.featureActionActivations[0].dieFace = dieFace;
    await manager.importCharacterFromFile(characterFile(invalid));
    assert.equal(manager.getSnapshot().status, 'error');
    assert.equal(manager.getPlayState().featureActionActivations[0]?.dieFace, 5);
  }
  await manager.importCharacterFromFile(characterFile(exported));
  assert.equal(manager.getPlayState().featureActionActivations[0]?.dieFace, 5);
  delete exported.runtime.featureActionActivations[0].dieFace;
  await manager.importCharacterFromFile(characterFile(exported));
  assert.equal(manager.getPlayState().featureActionActivations[0]?.dieFace, undefined);
});

test('cache write failure preserves character document, base index and events before a successful retry', () => {
  const storage = new MemoryStorage(); const previousWindow = Reflect.get(globalThis, 'window');
  Reflect.set(globalThis, 'window', { localStorage: storage });
  try {
    const { manager, events } = createReadyManager('Atomic save');
    const before = manager.getSnapshot(); const cached = storage.getItem('dhcm.character');
    const strength = CharacterScalarDefinition.TRAIT_STRENGTH.key;
    const oldStrength = manager.getBaseScalarValue(strength, 'primary');
    const runtime = manager.getPlayState(); runtime.profiles[0]!.baseValues[strength] = oldStrength + 2;
    const original = storage.setItem.bind(storage);
    storage.setItem = () => { throw new Error('Storage write failed'); };
    assert.throws(() => manager.replacePlayState(runtime), /Storage write failed/);
    assert.deepEqual(manager.getSnapshot(), before);
    assert.equal(manager.getBaseScalarValue(strength, 'primary'), oldStrength);
    assert.equal(storage.getItem('dhcm.character'), cached);
    assert.equal(events.characterEvents.length, 0);
    assert.throws(() => manager.replaceDerivedDataState([], [CONTRIBUTION]), /Storage write failed/);
    assert.deepEqual(manager.getSnapshot(), before);
    storage.setItem = original;
    manager.replacePlayState(runtime);
    assert.equal(manager.getBaseScalarValue(strength, 'primary'), oldStrength + 2);
    assert.equal(events.characterEvents.length, 1);
    const restored = createManager().manager;
    assert.deepEqual(restored.getPlayState(), runtime);
  } finally {
    if (previousWindow === undefined) Reflect.deleteProperty(globalThis, 'window'); else Reflect.set(globalThis, 'window', previousWindow);
  }
});
