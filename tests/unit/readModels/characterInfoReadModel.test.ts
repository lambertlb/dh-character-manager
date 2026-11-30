import test from 'node:test';
import assert from 'node:assert/strict';

import { createCharacterInfoReadModel } from '../../../src/app/characterInfoReadModel.ts';
import type {
  AppManagers,
  CharacterClassState,
  CharacterHeritageState,
  ClassPackReadModel,
  HeritagePackReadModel,
  IProfileNotesState,
} from '../../../src/app/types.ts';

interface CharacterInfoHarness {
  owners: Parameters<typeof createCharacterInfoReadModel>[0];
  classState: CharacterClassState;
  heritageState: CharacterHeritageState;
  notes: IProfileNotesState;
}

function createHarness(complete = true): CharacterInfoHarness {
  const classState: CharacterClassState = {
    primary: {
      slot: 'primary',
      source: 'base',
      ...(complete ? { classId: 'bard', subclassId: 'wordsmith' } : {}),
    },
    secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
  };
  const heritageState: CharacterHeritageState = {
    ancestryMode: 'standard',
    selectedAncestryFeatureIds: complete ? ['quick', 'trance'] : [],
    ...(complete ? { primaryAncestryId: 'elf', communityId: 'highborne' } : {}),
  };
  const notes: IProfileNotesState = {
    profileId: 'profile-main',
    description: complete ? 'A silver-tongued court musician with a dangerous secret.' : '   ',
    backgroundAnswers: [{
      id: 'background',
      prompt: 'What did you leave behind?',
      answer: 'Do not include this background answer.',
    }],
    connections: [{
      id: 'connection',
      characterName: 'Rowan',
      prompt: 'Who knows your secret?',
      description: 'Do not include this connection answer.',
    }],
    sessionNotes: [{
      id: 'session',
      text: 'Do not include this session note.',
      createdAt: '2026-07-11T00:00:00.000Z',
      updatedAt: '2026-07-11T00:00:00.000Z',
    }],
    freeform: 'Do not include this reminder.',
    portrait: complete ? {
      mimeType: 'image/webp',
      dataUrl: 'data:image/webp;base64,cG9ydHJhaXQ=',
      updatedAt: '2026-07-11T00:00:00.000Z',
    } : null,
  };
  const classes: ClassPackReadModel = {
    classes: [{
      id: 'bard',
      name: 'Bard',
      description: 'Bards bring attention to themselves.',
      overviewText: 'Bards are masters of captivation.',
      domains: [],
      startingStats: [],
      startingEvasion: 10,
      startingHitPoints: 5,
      startingStress: 6,
      classItems: [],
      startingInventory: { take: [], choices: [] },
      suggestedTraits: [],
      suggestedLoadout: [],
      backgroundQuestionPrompts: [],
      connectionQuestionPrompts: [],
      features: [{
        id: 'rally',
        name: 'Rally',
        text: 'Rally your allies.',
        kind: 'feature',
        buildChoices: [],
      }],
      subclasses: [{
        id: 'wordsmith',
        classId: 'bard',
        name: 'Wordsmith',
        description: 'Wordsmiths rely on clever wordplay.',
        foundationFeatureText: 'Rousing Speech inspires your allies.',
        features: [],
      }],
    }],
  };
  const heritage: HeritagePackReadModel = {
    ancestries: [{
      id: 'elf',
      name: 'Elf',
      description: 'Elf description.',
      features: [
        { id: 'quick', name: 'Quick Reactions', text: 'React quickly.' },
        { id: 'trance', name: 'Celestial Trance', text: 'Enter a trance.' },
      ],
    }],
    transformations: [],
    communities: [{
      id: 'highborne',
      name: 'Highborne',
      description: 'Highborne description.',
      feature: { id: 'privilege', name: 'Privilege', text: 'Use your standing.' },
    }],
  };
  const owners = {
    characterManager: {
      getSnapshot: () => ({ document: { metadata: { name: 'Vesper Vale' } } }),
      getPlayState: () => ({ profiles: [{ id: 'profile-main', kind: 'character' }] }),
    },
    classManager: {
      getSnapshot: () => structuredClone(classState),
    },
    heritageManager: {
      getSnapshot: () => structuredClone(heritageState),
      getSelectedAncestryIds: () => (
        [heritageState.primaryAncestryId, heritageState.secondaryAncestryId]
          .filter((id): id is string => Boolean(id))
      ),
      getSelectedCommunityId: () => heritageState.communityId ?? null,
    },
    levelingManager: {
      getSnapshot: () => ({ level: complete ? 2 : 1 }),
    },
    notesManager: {
      getNotes: (profileId: string) => {
        assert.equal(profileId, 'profile-main');
        return structuredClone(notes);
      },
    },
    packManager: {
      getClassPackReadModel: () => structuredClone(classes),
      getHeritagePackReadModel: () => structuredClone(heritage),
    },
  } as unknown as Pick<
    AppManagers,
    'characterManager' | 'classManager' | 'heritageManager' | 'levelingManager' | 'notesManager' | 'packManager'
  >;

  return { owners, classState, heritageState, notes };
}

test('character info read model composes complete reference content through isolated public owner surfaces', () => {
  const { owners } = createHarness();
  const model = createCharacterInfoReadModel(owners);

  assert.deepEqual(model.character, {
    name: 'Vesper Vale',
    portrait: {
      mimeType: 'image/webp',
      dataUrl: 'data:image/webp;base64,cG9ydHJhaXQ=',
      updatedAt: '2026-07-11T00:00:00.000Z',
    },
    level: 2,
    className: 'Bard',
    subclassName: 'Wordsmith',
    ancestryNames: ['Elf'],
    communityName: 'Highborne',
  });
  assert.equal(model.description, 'A silver-tongued court musician with a dangerous secret.');
  assert.deepEqual(model.heritage.ancestries.map((entry) => entry.name), ['Elf']);
  assert.equal(model.heritage.community?.name, 'Highborne');
  assert.deepEqual(
    model.heritage.selectedAncestryFeatures.map((entry) => entry.name),
    ['Quick Reactions', 'Celestial Trance'],
  );
  assert.equal(model.heritage.communityFeature?.name, 'Privilege');
  assert.match(model.classReference.classDescription ?? '', /bring attention/);
  assert.match(model.classReference.classOverviewText ?? '', /masters of captivation/);
  assert.match(model.classReference.subclassDescription ?? '', /clever wordplay/);
  assert.match(model.classReference.subclassFoundationFeatureText ?? '', /Rousing Speech/);
  assert.deepEqual(model.classReference.classFeatures.map((entry) => entry.name), ['Rally']);
  assert.deepEqual(Object.keys(model), ['character', 'description', 'heritage', 'classReference']);
  assert.equal(JSON.stringify(model).includes('Do not include'), false);
});

test('character info read model represents incomplete content without unrelated owner data', () => {
  const { owners } = createHarness(false);
  const model = createCharacterInfoReadModel(owners);

  assert.deepEqual(model.character, {
    name: 'Vesper Vale',
    portrait: null,
    level: 1,
    className: null,
    subclassName: null,
    ancestryNames: [],
    communityName: null,
  });
  assert.equal(model.description, null);
  assert.deepEqual(model.heritage, {
    ancestries: [],
    community: null,
    selectedAncestryFeatures: [],
    communityFeature: null,
    transformation: null,
  });
  assert.deepEqual(model.classReference, {
    classDescription: null,
    classOverviewText: null,
    subclassDescription: null,
    subclassFoundationFeatureText: null,
    classFeatures: [],
  });
  assert.equal(JSON.stringify(model).includes('Do not include'), false);
});


test('shared Character Info and PDF reference model carries selected Transformation prose', () => {
  const { owners, heritageState } = createHarness();
  const catalog = owners.packManager.getHeritagePackReadModel();
  catalog.transformations = [{ id: 'ghost', name: 'Ghost', text: 'Unfinished.', features: [{ id: 'ghost-body', name: 'Body', text: 'Pass through.' }], questions: [] }];
  owners.packManager.getHeritagePackReadModel = () => catalog;
  heritageState.transformationId = 'ghost';
  assert.equal(createCharacterInfoReadModel(owners).heritage.transformation?.features[0].text, 'Pass through.');
  heritageState.transformationId = null;
  assert.equal(createCharacterInfoReadModel(owners).heritage.transformation, null);
});
