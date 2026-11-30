import test from 'node:test';
import assert from 'node:assert/strict';

import { HeritageManager } from '../../../src/app/managers/HeritageManager.ts';
import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import type {
  AppEventBus,
  AppEventHandler,
  AppEvents,
  CharacterFeatureBuildChoice,
  CharacterHeritageState,
  CharacterState,
  DerivedDataEnhancementTemplateSource,
  DerivedDataRequest,
  DerivedDataRequestSubmission,
  DerivedDataState,
  EnhancementContributionRequest,
  EnhancementEntry,
  ICharacterStorageManager,
  IEnhancementManager,
  IHeritageManager,
  PersistedEnhancementContribution,
} from '../../../src/app/types.ts';

const PACK = {
  ancestries: [{
    id: 'human',
    features: [{
      id: 'human-resilient',
      enhancements: [{ id: 'resilient-capacity', effects: [] }],
    }, {
      id: 'human-versatile',
    }],
  }, {
    id: 'elf',
    features: [{ id: 'elf-swift' }, { id: 'elf-graceful' }],
  }, {
    id: 'clank',
    features: [{
      id: 'clank-purposeful',
      enhancementRequestTemplates: [{ id: 'purposeful-experience' }],
    }, {
      id: 'clank-efficient',
    }],
  }],
  communities: [{
    id: 'highborne',
    feature: {
      id: 'highborne-privilege',
      enhancements: [{ id: 'privilege-capacity', effects: [] }],
      enhancementRequestTemplates: [{ id: 'privilege-experience' }],
    },
  }, {
    id: 'ridgeborne',
    feature: { id: 'ridgeborne-steady' },
  }],
};

function heritage(overrides: Partial<CharacterHeritageState> = {}): CharacterHeritageState {
  return {
    ancestryMode: 'standard',
    selectedAncestryFeatureIds: [],
    ...overrides,
  };
}

function choice(
  sourceKind: CharacterFeatureBuildChoice['sourceKind'],
  sourceId: string,
  featureId: string,
): CharacterFeatureBuildChoice {
  return {
    id: `${sourceKind}:${sourceId}:${featureId}:choice`,
    sourceKind,
    sourceId,
    featureId,
    buildChoiceId: 'choice',
    value: 'selected',
  };
}

class FakeCharacterStorage {
  heritage = heritage();
  featureBuildChoices: CharacterFeatureBuildChoice[] = [];
  replaceHeritageCount = 0;
  replaceChoicesCount = 0;
  unrelatedMarker = 'preserved';
  onReplace: (() => void) | null = null;

  getSnapshot(): CharacterState {
    return {
      document: {
        build: {
          heritage: structuredClone(this.heritage),
          featureBuildChoices: structuredClone(this.featureBuildChoices),
          unrelatedMarker: this.unrelatedMarker,
        },
      },
    } as unknown as CharacterState;
  }

  getHeritageState(): CharacterHeritageState {
    return structuredClone(this.heritage);
  }

  getFeatureBuildChoices(): CharacterFeatureBuildChoice[] {
    return structuredClone(this.featureBuildChoices);
  }

  replaceHeritageState(next: CharacterHeritageState): CharacterState {
    this.replaceHeritageCount += 1;
    this.heritage = structuredClone(next);
    this.onReplace?.();
    return this.getSnapshot();
  }

  replaceFeatureBuildChoices(next: CharacterFeatureBuildChoice[]): CharacterState {
    this.replaceChoicesCount += 1;
    this.featureBuildChoices = structuredClone(next);
    this.onReplace?.();
    return this.getSnapshot();
  }
}

class FakeEnhancementManager {
  requests: DerivedDataRequest[] = [];
  contributions: EnhancementEntry[] = [];
  contributionTranslations: Array<{
    records: unknown;
    source: DerivedDataEnhancementTemplateSource;
  }> = [];
  requestTranslations: Array<{
    templates: unknown;
    source: DerivedDataEnhancementTemplateSource;
  }> = [];
  contributionReconciliations: EnhancementContributionRequest[] = [];
  requestReconciliations: DerivedDataRequestSubmission[] = [];
  removals: Array<{ sourceKind: string; sourceIds: string[] }> = [];

  getSnapshot(): DerivedDataState {
    return structuredClone({ requests: this.requests, contributions: this.contributions });
  }

  createContributionsFromEnhancementRecords(
    records: unknown,
    source: DerivedDataEnhancementTemplateSource,
  ): PersistedEnhancementContribution[] {
    this.contributionTranslations.push({ records: structuredClone(records), source: structuredClone(source) });
    if (!Array.isArray(records)) return [];
    return records.map((record, index) => {
      const templateId = typeof record === 'object'
        && record !== null
        && typeof (record as { id?: unknown }).id === 'string'
        ? (record as { id: string }).id
        : `template-${index + 1}`;
      return {
        id: `${source.sourceKind}:${source.sourceId}:${templateId}:1`,
        sourceKind: source.sourceKind,
        sourceId: source.sourceId,
        profileId: source.profileId,
        featureId: source.featureId,
        templateId,
        target: CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key,
        operation: 'add',
        amount: { kind: 'fixed', value: 1 },
        duration: 'permanent',
      };
    });
  }

  createRequestsFromEnhancementRequestTemplates(
    templates: unknown,
    source: DerivedDataEnhancementTemplateSource,
  ): DerivedDataRequest[] {
    this.requestTranslations.push({ templates: structuredClone(templates), source: structuredClone(source) });
    if (!Array.isArray(templates)) return [];
    return templates.map((template, index) => {
      const templateId = typeof template === 'object'
        && template !== null
        && typeof (template as { id?: unknown }).id === 'string'
        ? (template as { id: string }).id
        : `request-${index + 1}`;
      return {
        id: `${source.sourceKind}:${source.sourceId}:${templateId}`,
        sourceKind: source.sourceKind,
        sourceId: source.sourceId,
        profileId: source.profileId,
        featureId: source.featureId,
        templateId,
        requestKind: 'experience-bonus',
        status: 'pending',
        targetDomain: 'experiences',
        resolution: null,
      };
    });
  }

  reconcileSourceContributions(request: EnhancementContributionRequest): DerivedDataState {
    this.contributionReconciliations.push(structuredClone(request));
    this.contributions = [
      ...this.contributions.filter((entry) => (
        entry.sourceKind !== request.sourceKind || entry.sourceId !== request.sourceId
      )),
      ...structuredClone(request.contributions),
    ];
    return this.getSnapshot();
  }

  reconcileSourceRequests(request: DerivedDataRequestSubmission): DerivedDataState {
    this.requestReconciliations.push(structuredClone(request));
    this.requests = [
      ...this.requests.filter((entry) => (
        entry.sourceKind !== request.sourceKind || entry.sourceId !== request.sourceId
      )),
      ...structuredClone(request.requests),
    ];
    return this.getSnapshot();
  }

  removeRequestsAndContributionsBySource(
    sourceKind: string,
    sourceIds: string | readonly string[],
  ): DerivedDataState {
    const ids = typeof sourceIds === 'string' ? [sourceIds] : [...sourceIds];
    const idSet = new Set(ids);
    this.removals.push({ sourceKind, sourceIds: ids });
    this.requests = this.requests.filter((entry) => entry.sourceKind !== sourceKind || !idSet.has(entry.sourceId));
    this.contributions = this.contributions.filter((entry) => entry.sourceKind !== sourceKind || !idSet.has(entry.sourceId));
    return this.getSnapshot();
  }
}

class FakeEventBus implements AppEventBus {
  readonly #handlers = new Map<keyof AppEvents, Set<AppEventHandler<AppEvents[keyof AppEvents]>>>();

  on<Key extends keyof AppEvents>(type: Key, handler: AppEventHandler<AppEvents[Key]>): void {
    const handlers = this.#handlers.get(type) ?? new Set();
    handlers.add(handler as AppEventHandler<AppEvents[keyof AppEvents]>);
    this.#handlers.set(type, handlers);
  }

  off<Key extends keyof AppEvents>(type: Key, handler: AppEventHandler<AppEvents[Key]>): void {
    this.#handlers.get(type)?.delete(handler as AppEventHandler<AppEvents[keyof AppEvents]>);
  }

  emit<Key extends keyof AppEvents>(type: Key): void {
    for (const handler of this.#handlers.get(type) ?? []) {
      handler({} as AppEvents[Key]);
    }
  }

  publishPackChanged(): void {}
  publishCharacterChanged(): void {}
  publishDerivedDataRequestsChanged(): void {}
  publishDerivedDataContributionsChanged(): void {}
  publishDerivedScalarValuesChanged(): void {}
  publishLevelingSelectionChanged(): void {}
}

function createHarness(pack: Record<string, unknown> | null = PACK) {
  const character = new FakeCharacterStorage();
  const enhancements = new FakeEnhancementManager();
  const events = new FakeEventBus();
  const manager: IHeritageManager = new HeritageManager({
    eventBus: events,
    characterManager: character as unknown as ICharacterStorageManager,
    enhancementManager: enhancements as unknown as IEnhancementManager,
    resolveActivePackData: () => pack,
  });
  return { manager, character, enhancements, events };
}

test('all public IHeritageManager members are available', () => {
  const { manager } = createHarness();
  const members: Array<keyof IHeritageManager> = [
    'getSnapshot',
    'isMixedAncestryEnabled',
    'getSelectedAncestryIds',
    'getSelectedCommunityId',
    'setMixedAncestryEnabled',
    'setPrimaryAncestry',
    'setSecondaryAncestry',
    'setSelectedAncestryFeature',
    'setCommunity',
  ];
  assert.deepEqual(members.map((name) => typeof manager[name]), Array(members.length).fill('function'));
});

test('query members return defensive structured heritage state without writes', () => {
  const { manager, character } = createHarness();
  character.heritage = heritage({
    ancestryMode: 'mixed',
    primaryAncestryId: 'human',
    secondaryAncestryId: 'elf',
    selectedAncestryFeatureIds: ['human-resilient', 'elf-swift'],
    communityId: 'highborne',
  });
  const snapshot = manager.getSnapshot();
  snapshot.selectedAncestryFeatureIds.push('mutated');
  assert.deepEqual(manager.getSelectedAncestryIds(), ['human', 'elf']);
  assert.equal(manager.getSelectedCommunityId(), 'highborne');
  assert.equal(manager.isMixedAncestryEnabled(), true);
  assert.deepEqual(manager.getSnapshot().selectedAncestryFeatureIds, ['human-resilient', 'elf-swift']);
  assert.equal(character.replaceHeritageCount, 0);
});

test('completion follows valid ancestry, community, and mixed-feature owner transitions', () => {
  const { manager } = createHarness();
  assert.deepEqual(manager.missingRequirementIds, [
    'heritage.primary-ancestry',
    'heritage.community',
  ]);
  manager.setPrimaryAncestry('human');
  assert.deepEqual(manager.missingRequirementIds, ['heritage.community']);
  manager.setCommunity('highborne');
  assert.deepEqual(manager.missingRequirementIds, []);
  assert.equal(manager.hasMissingInformation, false);

  manager.setMixedAncestryEnabled(true);
  assert.deepEqual(manager.missingRequirementIds, [
    'heritage.secondary-ancestry',
    'heritage.mixed-ancestry-features',
  ]);
  manager.setSecondaryAncestry('elf');
  manager.setSelectedAncestryFeature('primary', 'human-resilient');
  assert.deepEqual(manager.missingRequirementIds, ['heritage.mixed-ancestry-features']);
  manager.setSelectedAncestryFeature('secondary', 'elf-swift');
  assert.deepEqual(manager.missingRequirementIds, []);

  manager.setCommunity('missing-community');
  assert.deepEqual(manager.missingRequirementIds, ['heritage.community']);
  assert.equal(manager.hasMissingInformation, true);
});

test('standard ancestry selection is normalized, pack-driven, isolated, and repeated writes are no-ops', () => {
  const { manager, character } = createHarness();
  const snapshot = manager.setPrimaryAncestry(' human ');
  assert.deepEqual(snapshot, heritage({
    primaryAncestryId: 'human',
    selectedAncestryFeatureIds: ['human-resilient', 'human-versatile'],
  }));
  assert.equal(character.unrelatedMarker, 'preserved');
  assert.equal(character.replaceHeritageCount, 1);
  manager.setPrimaryAncestry('human');
  assert.equal(character.replaceHeritageCount, 1);
});

test('mixed ancestry commands enforce distinct owners and one feature from each exact ancestry', () => {
  const { manager } = createHarness();
  manager.setPrimaryAncestry('human');
  assert.deepEqual(manager.setMixedAncestryEnabled(true).selectedAncestryFeatureIds, []);
  manager.setSecondaryAncestry('human');
  assert.deepEqual(manager.getSelectedAncestryIds(), ['human']);
  manager.setSecondaryAncestry('elf');
  manager.setSelectedAncestryFeature('primary', 'human-resilient');
  assert.deepEqual(
    manager.setSelectedAncestryFeature('secondary', 'elf-swift').selectedAncestryFeatureIds,
    ['human-resilient', 'elf-swift'],
  );
  assert.deepEqual(
    manager.setSelectedAncestryFeature('primary', 'elf-graceful').selectedAncestryFeatureIds,
    [],
  );
});

test('ancestry changes clear invalid mixed picks and returning to standard restores both primary features', () => {
  const { manager } = createHarness();
  manager.setMixedAncestryEnabled(true);
  manager.setPrimaryAncestry('human');
  manager.setSecondaryAncestry('elf');
  manager.setSelectedAncestryFeature('primary', 'human-resilient');
  manager.setSelectedAncestryFeature('secondary', 'elf-swift');
  assert.deepEqual(manager.setPrimaryAncestry('clank').selectedAncestryFeatureIds, []);
  manager.setSelectedAncestryFeature('primary', 'clank-purposeful');
  manager.setSelectedAncestryFeature('secondary', 'elf-graceful');
  assert.deepEqual(manager.setSecondaryAncestry(' ').selectedAncestryFeatureIds, ['clank-purposeful']);
  assert.deepEqual(manager.setMixedAncestryEnabled(false), heritage({
    primaryAncestryId: 'clank',
    selectedAncestryFeatureIds: ['clank-purposeful', 'clank-efficient'],
  }));
});

test('community and ancestry commands preserve one another and blank ids clear only their owned selection', () => {
  const { manager } = createHarness();
  manager.setCommunity(' highborne ');
  manager.setPrimaryAncestry('human');
  assert.equal(manager.getSelectedCommunityId(), 'highborne');
  manager.setCommunity(' ');
  assert.equal(manager.getSelectedCommunityId(), null);
  assert.deepEqual(manager.getSelectedAncestryIds(), ['human']);
  assert.deepEqual(manager.setPrimaryAncestry(' '), heritage());
});

test('active ancestry metadata is translated by IEnhancementManager with generic source identity and exact profile', () => {
  const { manager, enhancements } = createHarness();
  manager.setPrimaryAncestry('human');
  assert.deepEqual(enhancements.contributionTranslations, [{
    records: [{ id: 'resilient-capacity', effects: [] }],
    source: {
      sourceKind: 'feature',
      sourceId: 'ancestry:human:human-resilient',
      profileId: 'primary',
      featureId: 'human-resilient',
    },
  }]);
  assert.deepEqual(enhancements.contributionReconciliations[0], {
    sourceKind: 'feature',
    sourceId: 'ancestry:human:human-resilient',
    contributions: [{
      id: 'feature:ancestry:human:human-resilient:resilient-capacity:1',
      sourceKind: 'feature',
      sourceId: 'ancestry:human:human-resilient',
      profileId: 'primary',
      featureId: 'human-resilient',
      templateId: 'resilient-capacity',
      target: CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key,
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
      duration: 'permanent',
    }],
  });
});

test('active ancestry request templates preserve resolved requests instead of recreating them', () => {
  const { manager, enhancements } = createHarness();
  manager.setPrimaryAncestry('clank');
  const requestId = 'feature:ancestry:clank:clank-purposeful:purposeful-experience';
  assert.deepEqual(
    enhancements.requestReconciliations
      .find((entry) => entry.sourceId === 'ancestry:clank:clank-purposeful')
      ?.requests.map((entry) => entry.id),
    [requestId],
  );
  enhancements.requests = [];
  enhancements.contributions.push({
    id: `resolved:${requestId}`,
    sourceKind: 'feature',
    sourceId: requestId,
    profileId: 'primary',
    requestId,
    target: CharacterScalarDefinition.RESOURCE_MAX_HOPE.key,
    operation: 'add',
    amount: { kind: 'fixed', value: 1 },
    duration: 'permanent',
  });
  manager.setCommunity('ridgeborne');
  assert.deepEqual(
    enhancements.requestReconciliations
      .filter((entry) => entry.sourceId === 'ancestry:clank:clank-purposeful')
      .at(-1)?.requests,
    [],
  );
  assert.equal(enhancements.contributions.some((entry) => entry.sourceId === requestId), true);
});

test('changing ancestry removes stale direct, pending, and resolved request contributions by exact source', () => {
  const { manager, enhancements } = createHarness();
  manager.setPrimaryAncestry('clank');
  const featureSourceId = 'ancestry:clank:clank-purposeful';
  const requestId = 'feature:ancestry:clank:clank-purposeful:purposeful-experience';
  enhancements.requests = [{
    id: requestId,
    sourceKind: 'feature',
    sourceId: featureSourceId,
    profileId: 'primary',
    requestKind: 'experience-bonus',
    status: 'pending',
    targetDomain: 'experiences',
    resolution: null,
  }];
  enhancements.contributions = [{
    id: 'direct',
    sourceKind: 'feature',
    sourceId: featureSourceId,
    profileId: 'primary',
    target: CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key,
    operation: 'add',
    amount: { kind: 'fixed', value: 1 },
    duration: 'permanent',
  }, {
    id: 'resolved',
    sourceKind: 'feature',
    sourceId: requestId,
    profileId: 'primary',
    requestId,
    target: CharacterScalarDefinition.RESOURCE_MAX_HOPE.key,
    operation: 'add',
    amount: { kind: 'fixed', value: 1 },
    duration: 'permanent',
  }];
  manager.setPrimaryAncestry('elf');
  assert.deepEqual(enhancements.requests, []);
  assert.deepEqual(enhancements.contributions, []);
  assert.deepEqual(enhancements.removals.at(-1), {
    sourceKind: 'feature',
    sourceIds: [featureSourceId, requestId],
  });
});

test('community feature metadata uses the same generic translation and cleanup path', () => {
  const { manager, enhancements } = createHarness();
  manager.setCommunity('highborne');
  assert.deepEqual(enhancements.contributionTranslations.at(-1)?.source, {
    sourceKind: 'feature',
    sourceId: 'community:highborne:highborne-privilege',
    profileId: 'primary',
    featureId: 'highborne-privilege',
  });
  assert.deepEqual(enhancements.requestTranslations.at(-1)?.source, {
    sourceKind: 'feature',
    sourceId: 'community:highborne:highborne-privilege',
    profileId: 'primary',
    featureId: 'highborne-privilege',
  });
  manager.setCommunity('ridgeborne');
  assert.equal(
    enhancements.contributions.some((entry) => entry.sourceId === 'community:highborne:highborne-privilege'),
    false,
  );
});

test('heritage changes remove only inactive ancestry and community feature build choices', () => {
  const { manager, character } = createHarness();
  character.heritage = heritage({ communityId: 'highborne' });
  character.featureBuildChoices = [
    choice('ancestry', 'human', 'human-resilient'),
    choice('ancestry', 'elf', 'elf-swift'),
    choice('community', 'highborne', 'highborne-privilege'),
    choice('community', 'ridgeborne', 'ridgeborne-steady'),
    choice('class', 'guardian', 'guardian-feature'),
  ];
  manager.setPrimaryAncestry('human');
  assert.deepEqual(character.featureBuildChoices.map((entry) => entry.id), [
    'ancestry:human:human-resilient:choice',
    'community:highborne:highborne-privilege:choice',
    'class:guardian:guardian-feature:choice',
  ]);
  assert.equal(character.replaceChoicesCount, 1);
});

test('character and pack events reconcile external state once without feedback storms', () => {
  const { manager, character, enhancements, events } = createHarness();
  character.onReplace = () => events.emit('character:changed');
  character.heritage = heritage({
    primaryAncestryId: 'human',
    selectedAncestryFeatureIds: ['human-resilient', 'human-versatile'],
  });
  events.emit('character:changed');
  assert.equal(enhancements.contributionTranslations.length, 1);
  const writes = character.replaceHeritageCount;
  events.emit('pack:changed');
  assert.equal(character.replaceHeritageCount, writes);
  assert.equal(manager.getSnapshot().primaryAncestryId, 'human');
});

test('missing pack data fails closed and removes stale heritage-owned ledger entries', () => {
  const { manager, enhancements, events } = createHarness(null);
  enhancements.requests = [{
    id: 'stale-request',
    sourceKind: 'feature',
    sourceId: 'ancestry:old:old-feature',
    profileId: 'primary',
    requestKind: 'experience-bonus',
    status: 'pending',
    targetDomain: 'experiences',
    resolution: null,
  }];
  enhancements.contributions = [{
    id: 'other-owner',
    sourceKind: 'equipment',
    sourceId: 'armor:plate',
    profileId: 'primary',
    target: CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key,
    operation: 'add',
    amount: { kind: 'fixed', value: 1 },
    duration: 'until_removed',
  }];
  events.emit('pack:changed');
  assert.deepEqual(enhancements.requests, []);
  assert.deepEqual(enhancements.contributions.map((entry) => entry.id), ['other-owner']);
  assert.deepEqual(manager.setPrimaryAncestry('unknown'), heritage({
    primaryAncestryId: 'unknown',
    selectedAncestryFeatureIds: [],
  }));
});

test('optional Transformation selects replaces clears independently and rejects unknown ids without writes', () => {
  const { manager, character, enhancements } = createHarness({ ...PACK,
    transformations: [{ id: 'ghost', features: [{ id: 'ghost-body', enhancements: [{ effects: [] }], runtimeActions: [{}] }] },
      { id: 'vampire', features: [] }],
  });
  assert.equal(manager.getSelectedTransformationId(), null);
  const before = character.replaceHeritageCount;
  assert.throws(() => manager.setTransformation('unknown'), /Transformation/);
  assert.equal(character.replaceHeritageCount, before);
  manager.setTransformation('ghost');
  assert.equal(manager.getSelectedTransformationId(), 'ghost');
  manager.setMixedAncestryEnabled(true);
  assert.equal(manager.getSelectedTransformationId(), 'ghost');
  const count = character.replaceHeritageCount;
  manager.setTransformation('ghost');
  assert.equal(character.replaceHeritageCount, count);
  manager.setTransformation('vampire');
  assert.equal(manager.getSnapshot().transformationId, 'vampire');
  manager.setTransformation(null);
  assert.equal(manager.getSelectedTransformationId(), null);
  assert.equal(enhancements.contributionTranslations.length, 0);
  assert.equal(enhancements.requestTranslations.length, 0);
});
