import {readSourcePack} from '../../support/sourceTestSupport.ts';
import {
  test,
  assert,
  spawnSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  tmpdir,
  join,
  fileURLToPath,
  getClassFeatureDisplayCopy,
  getHeritageFeatureDisplayCopy,
  getHeritageSummaryFeatures,
  getNavigationGateState,
  getSubclassSummaryFeatures,
  readClassViewCatalog,
  readHeritageViewCatalog,
  readTraitViewCatalog,
  readEquipmentViewCatalog,
  readStartingItemsPanelModel,
  createCustomContentMessage,
  createEquipmentMessage,
  createDomainCardsMessage,
  createTraitsMessage,
  createEquipmentModeContextKey,
  filterDomainCardEntries,
  getEquipmentModeOptions,
  filterEquipmentCatalogEntries,
  resolveEquipmentMode,
  resolveEquipmentModeForContextChange,
  sortDomainCardEntries,
  sortEquipmentCatalogEntries,
  shouldShowStartingItemsMode,
  updateStartingSuggestedGearSelection,
  updateStartingItemChoiceSelection,
  getTraitSuggestionPreviewText,
  formatTraitContributionLine,
  formatTraitContributionProvenanceLine,
  formatTraitContributionSourceLabel,
  createTraitInfoPanelContent,
  shouldSelectTraitRowFromClickTarget,
  resolveAllowedActiveViewId,
  createAppManagers,
  createAppEventBus,
  CharacterManager,
  ClassManager,
  DerivedDataManager,
  DomainCardsManager,
  EquipmentManager,
  HeritageManager,
  LevelingManager,
  ClassFeatureManager,
  SettingsManager,
  TraitsManager,
  createManagers,
  createSettingsManagerForAccessTests,
  createCharacterStateForAccessTests,
  createPackStateForAccessTests,
  TIERS,
  TIER,
  STRESS_OPTION,
  TRAIT_OPTION,
  EXPERIENCE_BONUS_TIERS,
  EXPERIENCE_BONUS_TIER,
  EXPERIENCE_BONUS_OPTION,
  MULTICLASS_TIERS,
  MULTICLASS_TIER_TWO,
  MULTICLASS_TIER_THREE,
  MULTICLASS_OPTION,
  MULTICLASS_CONFLICT_TIERS,
  MULTICLASS_CONFLICT_TIER_THREE,
  MULTICLASS_CONFLICT_TIER_FOUR,
  MULTICLASS_CONFLICT_TIER_THREE_MULTICLASS,
  MULTICLASS_CONFLICT_TIER_THREE_SUBCLASS,
  MULTICLASS_CONFLICT_TIER_FOUR_MULTICLASS,
  MULTICLASS_CONFLICT_TIER_FOUR_SUBCLASS,
  PROJECT_ROOT,
  getState,
  MemoryLocalStorage,
  installWindow,
  createCharacterFile,
  createPackFile,
  createRuntimePackFile,
  FakeDomElement,
  installFakeDocument,
  findFakeElement,
  findFakeElements,
  readStoredCharacterCache,
  readRuntimePack,
  cloneRuntimePack,
  getPackClass,
  getStartingInventory,
} from '../../support/sourceTestSupport.ts';
import { CustomContentManager } from '../../../src/app/managers/CustomContentManager.ts';
import { DiceResolutionManager } from '../../../src/app/managers/DiceResolutionManager.ts';

import type { EnhancementService, EquipmentUseEnhancementInput } from '../../../src/app/types.ts';

function fixedAmount(value: number): { kind: 'fixed'; value: number } {
  return { kind: 'fixed', value };
}

function addFixedAmount(value: number): { operation: 'add'; amount: { kind: 'fixed'; value: number } } {
  return { operation: 'add', amount: fixedAmount(value) };
}

function diceAmount(count: number, dieSize: 4 | 6 | 8 | 10 | 12 | 20): { kind: 'dice'; count: number; dieSize: 4 | 6 | 8 | 10 | 12 | 20 } {
  return { kind: 'dice', count, dieSize };
}

class TrackingDerivedDataManager extends DerivedDataManager {
  readonly runtimeEquipmentUseInputs: EquipmentUseEnhancementInput[] = [];

  override routeEquipmentUseEnhancements(input: EquipmentUseEnhancementInput): void {
    this.runtimeEquipmentUseInputs.push(input);
    super.routeEquipmentUseEnhancements(input);
  }
}

test('experiences manager creates, lists, updates, and deletes experiences', () => {
  const managers = createManagers();

  const firstExperience = managers.experiencesManager.createExperience({
    name: '  Scout  ',
    description: '  Reads the trail  ',
  });

  assert.deepEqual(firstExperience, {
    id: 'scout',
    name: 'Scout',
    description: 'Reads the trail',
    sourceKind: 'starting',
    sourceId: 'starting:experience:1',
  });

  const secondExperience = managers.experiencesManager.createExperience({
    name: 'Scout!',
  });

  assert.equal(secondExperience.id, 'scout-2');
  assert.equal(secondExperience.sourceId, 'starting:experience:2');
  assert.deepEqual(
    managers.experiencesManager.listExperiences().map((entry) => entry.name),
    ['Scout', 'Scout!'],
  );

  const updatedExperience = managers.experiencesManager.updateExperience(firstExperience.id, {
    name: 'Trail Guide',
    description: null,
  });

  assert.deepEqual(updatedExperience, {
    id: 'scout',
    name: 'Trail Guide',
    sourceKind: 'starting',
    sourceId: 'starting:experience:1',
  });

  assert.equal(managers.experiencesManager.deleteExperience(firstExperience.id), true);
  assert.equal(managers.experiencesManager.deleteExperience('missing-experience'), false);
  assert.deepEqual(managers.experiencesManager.listExperiences(), [secondExperience]);
});

test('character profile manager reconciles linked option catalog profiles without build-time selection setup', () => {
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });
  const pack = {
    classFeatures: [
      {
        id: 'shape-feature',
        classId: 'class-alpha',
        name: 'Shape Feature',
      },
    ],
    externalRulesSections: [
      {
        id: 'shape-options',
        kind: 'optionCatalog',
        name: 'Shape Options',
        sourceLink: {
          sourceKind: 'classFeature',
          sourceId: 'shape-feature',
          externalSectionId: 'shape-options',
        },
        createsRuntimeProfile: {
          profileKind: 'alternateForm',
          defaultLabel: 'Shape Options',
        },
        options: [
          {
            id: 'shape-options:swift',
            name: 'Swift',
            tier: 1,
          },
          {
            id: 'shape-options:soaring',
            name: 'Soaring',
            tier: 2,
          },
        ],
      },
      {
        id: 'helper-sheet',
        kind: 'subsystemSheet',
        name: 'Helper Sheet',
        sourceLink: {
          sourceKind: 'subclassFoundation',
          sourceId: 'subclass-omega',
          externalSectionId: 'helper-sheet',
        },
        createsRuntimeProfile: {
          profileKind: 'companion',
          defaultLabel: 'Helper Sheet',
        },
        levelUpOptions: [
          {
            id: 'helper-sheet:steady',
            name: 'Steady',
          },
        ],
      },
    ],
    advancement: {
      tiers: [
        {
          tier: 2,
          levelRange: [2, 4],
        },
      ],
    },
  };
  const classFeatureManager = new ClassFeatureManager({
    eventBus,
    characterManager,
    resolveActivePackData: () => pack,
  });

  characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'class-alpha',
      subclassId: 'subclass-omega',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });

  assert.deepEqual(characterManager.getPlayState().profiles.map((profile) => profile.id), [
    'primary',
    'profile:shape-options',
    'profile:helper-sheet',
  ]);

  const tierOneSetup = classFeatureManager.getSetupState('profile:shape-options');
  assert.deepEqual(tierOneSetup?.availableOptions, [
    {
      id: 'shape-options:swift',
      name: 'Swift',
      tier: 1,
      available: true,
    },
    {
      id: 'shape-options:soaring',
      name: 'Soaring',
      tier: 2,
      available: false,
      unavailableReason: 'Requires tier 2.',
    },
  ]);
  assert.equal(tierOneSetup?.setupComplete, true);
  assert.throws(() => classFeatureManager.saveProfileSetupDraft({
    profileId: 'profile:shape-options', setupValues: {}, selectedOptionIds: ['shape-options:swift'],
  }));
  assert.deepEqual(
    characterManager.getPlayState().profiles.find((profile) => profile.id === 'profile:shape-options')
      ?.progression.selectedOptionIds,
    [],
  );

  characterManager.replaceAdvancementState({
    ...characterManager.getAdvancementState(),
    level: 2,
  });

  assert.deepEqual(classFeatureManager.getSetupState('profile:shape-options')?.availableOptions, [
    {
      id: 'shape-options:swift',
      name: 'Swift',
      tier: 1,
      available: true,
    },
    {
      id: 'shape-options:soaring',
      name: 'Soaring',
      tier: 2,
      available: true,
    },
  ]);
});

test('selected subclasses reconcile canonical Foundation cards as owned-only card records', () => {
  const managers = createManagers();

  managers.classManager.setPrimaryClass('guardian');
  managers.classManager.setPrimarySubclass('stalwart');

  assert.deepEqual(managers.domainCardsManager.getCardState(), {
    owned: ['subclass-stalwart-foundation-unwavering-iron-will'],
    loadout: [],
    vault: [],
    ownedCardRecords: [{
      cardId: 'subclass-stalwart-foundation-unwavering-iron-will',
      sourceKind: 'class',
      sourceId: 'primary-subclass:stalwart:foundation',
    }],
  });
  assert.deepEqual(managers.domainCardsManager.getOwnershipReadModel(), {
    ownedDomainCardIds: [],
    ownedSubclassCardIds: ['subclass-stalwart-foundation-unwavering-iron-will'],
  });
  assert.equal(managers.domainCardsManager.getSelectionsRemaining(), 2);
  assert.deepEqual(managers.domainCardsManager.getLoadoutState(), {
    limit: 5,
    occupiedCount: 0,
    countedCardIds: [],
    exemptCardIds: [],
  });
  assert.equal(
    managers.domainCardsManager.getAvailableCardCatalog()
      .some((entry) => entry.id === 'subclass-stalwart-foundation-unwavering-iron-will'),
    false,
  );
});

test('changing a selected subclass replaces only its Foundation card and preserves unrelated ownership', () => {
  const managers = createManagers();

  managers.classManager.setPrimaryClass('guardian');
  managers.classManager.setPrimarySubclass('stalwart');
  managers.domainCardsManager.acquireCard('domain-blade-get-back-up');
  managers.characterManager.replaceCardState({
    ...managers.characterManager.getCardState(),
    owned: [
      ...managers.characterManager.getCardState().owned,
      'subclass-stalwart-specialization-unrelenting-partners-in-arms',
    ],
    ownedCardRecords: [
      ...(managers.characterManager.getCardState().ownedCardRecords ?? []),
      {
        cardId: 'subclass-stalwart-specialization-unrelenting-partners-in-arms',
        sourceKind: 'test',
        sourceId: 'unrelated-subclass-ownership',
      },
    ],
  });

  managers.classManager.setPrimarySubclass('vengeance');

  assert.deepEqual(managers.domainCardsManager.getCardState(), {
    owned: [
      'domain-blade-get-back-up',
      'subclass-stalwart-specialization-unrelenting-partners-in-arms',
      'subclass-vengeance-foundation-at-ease-revenge',
    ],
    loadout: ['domain-blade-get-back-up'],
    vault: [],
    startingCardIds: ['domain-blade-get-back-up'],
    ownedCardRecords: [
      {
        cardId: 'subclass-stalwart-specialization-unrelenting-partners-in-arms',
        sourceKind: 'test',
        sourceId: 'unrelated-subclass-ownership',
      },
      {
        cardId: 'subclass-vengeance-foundation-at-ease-revenge',
        sourceKind: 'class',
        sourceId: 'primary-subclass:vengeance:foundation',
      },
    ],
  });
});

test('Foundation reconciliation preserves a Foundation card owned through unrelated provenance', () => {
  const managers = createManagers();

  managers.classManager.setPrimaryClass('guardian');
  managers.classManager.setPrimarySubclass('stalwart');
  managers.characterManager.replaceCardState({
    ...managers.characterManager.getCardState(),
    owned: [
      ...managers.characterManager.getCardState().owned,
      'subclass-wordsmith-foundation-rousing-speech-heart-of-a-poet',
    ],
    ownedCardRecords: [
      ...(managers.characterManager.getCardState().ownedCardRecords ?? []),
      {
        cardId: 'subclass-wordsmith-foundation-rousing-speech-heart-of-a-poet',
        sourceKind: 'test',
        sourceId: 'unrelated-foundation-ownership',
      },
    ],
  });

  managers.classManager.setPrimarySubclass('vengeance');

  assert.deepEqual(managers.domainCardsManager.getCardState(), {
    owned: [
      'subclass-wordsmith-foundation-rousing-speech-heart-of-a-poet',
      'subclass-vengeance-foundation-at-ease-revenge',
    ],
    loadout: [],
    vault: [],
    ownedCardRecords: [
      {
        cardId: 'subclass-wordsmith-foundation-rousing-speech-heart-of-a-poet',
        sourceKind: 'test',
        sourceId: 'unrelated-foundation-ownership',
      },
      {
        cardId: 'subclass-vengeance-foundation-at-ease-revenge',
        sourceKind: 'class',
        sourceId: 'primary-subclass:vengeance:foundation',
      },
    ],
  });
});

test('clearing the primary subclass or class removes its Foundation ownership', () => {
  const managers = createManagers();

  managers.classManager.setPrimaryClass('guardian');
  managers.classManager.setPrimarySubclass('stalwart');
  managers.classManager.setPrimarySubclass('');

  assert.deepEqual(managers.domainCardsManager.getOwnershipReadModel().ownedSubclassCardIds, []);

  managers.classManager.setPrimarySubclass('stalwart');
  managers.classManager.setPrimaryClass('');

  assert.deepEqual(managers.domainCardsManager.getOwnershipReadModel().ownedSubclassCardIds, []);
});

test('completed multiclass slots own a secondary Foundation until their contribution is removed', () => {
  const managers = createManagers();

  managers.classManager.setPrimaryClass('guardian');
  managers.classManager.setPrimarySubclass('stalwart');
  managers.derivedDataManager.addRequest({
    id: 'request:multiclass-foundation',
    sourceKind: 'advancement',
    sourceId: 'tier-3:multiclass-foundation',
    appliedAtLevel: 5,
    requestKind: 'multiclass',
    status: 'pending',
    targetDomain: 'class',
    resolution: null,
  });

  managers.classManager.setSecondaryClass('seraph');
  assert.deepEqual(managers.domainCardsManager.getOwnershipReadModel().ownedSubclassCardIds, [
    'subclass-stalwart-foundation-unwavering-iron-will',
  ]);

  managers.classManager.setSecondarySubclass('winged-sentinel');

  assert.deepEqual(managers.domainCardsManager.getOwnershipReadModel().ownedSubclassCardIds, [
    'subclass-stalwart-foundation-unwavering-iron-will',
    'subclass-winged-sentinel-foundation-wings-of-light',
  ]);
  assert.deepEqual(
    managers.domainCardsManager.getCardState().ownedCardRecords?.find(
      (entry) => entry.cardId === 'subclass-winged-sentinel-foundation-wings-of-light',
    ),
    {
      cardId: 'subclass-winged-sentinel-foundation-wings-of-light',
      sourceKind: 'multiclass',
      sourceId: 'secondary-subclass:winged-sentinel:foundation',
    },
  );

  managers.derivedDataManager.removeContribution('contrib:request:multiclass-foundation');

  assert.deepEqual(managers.domainCardsManager.getOwnershipReadModel().ownedSubclassCardIds, [
    'subclass-stalwart-foundation-unwavering-iron-will',
  ]);
  assert.equal(
    managers.domainCardsManager.getCardState().owned.includes(
      'subclass-winged-sentinel-foundation-wings-of-light',
    ),
    false,
  );
});

test('clearing a completed multiclass slot removes its Foundation without disturbing the primary slot', () => {
  const managers = createManagers();

  managers.classManager.setPrimaryClass('guardian');
  managers.classManager.setPrimarySubclass('stalwart');
  managers.derivedDataManager.addRequest({
    id: 'request:multiclass-clear',
    sourceKind: 'advancement',
    sourceId: 'tier-3:multiclass-clear',
    appliedAtLevel: 5,
    requestKind: 'multiclass',
    status: 'pending',
    targetDomain: 'class',
    resolution: null,
  });
  managers.classManager.setSecondaryClass('seraph');
  managers.classManager.setSecondarySubclass('winged-sentinel');

  managers.classManager.clearSecondarySlot('manual-reset');

  assert.deepEqual(managers.domainCardsManager.getOwnershipReadModel().ownedSubclassCardIds, [
    'subclass-stalwart-foundation-unwavering-iron-will',
  ]);
});

test('Foundation card ownership persists as owned-only state through export and import', async () => {
  const managers = createManagers();

  managers.classManager.setPrimaryClass('guardian');
  managers.classManager.setPrimarySubclass('stalwart');
  const exported = managers.characterManager.exportCurrentCharacter();
  const importedManagers = createManagers();

  await importedManagers.characterManager.importCharacterFromFile(createCharacterFile(exported.content));

  assert.deepEqual(importedManagers.domainCardsManager.getCardState(), {
    owned: ['subclass-stalwart-foundation-unwavering-iron-will'],
    loadout: [],
    vault: [],
    ownedCardRecords: [{
      cardId: 'subclass-stalwart-foundation-unwavering-iron-will',
      sourceKind: 'class',
      sourceId: 'primary-subclass:stalwart:foundation',
    }],
  });
});

test('active subclass card details follow owned primary Foundation and ordered upgrades through rollback', () => {
  const managers = createManagers();

  managers.classManager.setPrimaryClass('guardian');
  managers.classManager.setPrimarySubclass('stalwart');

  assert.deepEqual(
    managers.domainCardsManager.getActiveSubclassCardDetails().map((entry) => ({
      id: entry.id,
      subclassSource: entry.subclassSource,
      classId: entry.classId,
      subclassId: entry.subclassId,
      subclassName: entry.subclassName,
      sourceLabel: entry.sourceLabel,
    })),
    [{
      id: 'subclass-stalwart-foundation-unwavering-iron-will',
      subclassSource: 'primary',
      classId: 'guardian',
      subclassId: 'stalwart',
      subclassName: 'Stalwart',
      sourceLabel: 'Primary · Stalwart',
    }],
  );

  managers.levelingManager.setLevel(5, MULTICLASS_CONFLICT_TIERS);
  managers.levelingManager.setOptionBoxSelected(
    MULTICLASS_CONFLICT_TIERS,
    MULTICLASS_CONFLICT_TIER_THREE,
    MULTICLASS_CONFLICT_TIER_THREE_SUBCLASS,
    'tier-3:subclass-upgrade:1',
    true,
  );
  managers.levelingManager.setLevel(8, MULTICLASS_CONFLICT_TIERS);
  managers.levelingManager.setOptionBoxSelected(
    MULTICLASS_CONFLICT_TIERS,
    MULTICLASS_CONFLICT_TIER_FOUR,
    MULTICLASS_CONFLICT_TIER_FOUR_SUBCLASS,
    'tier-4:subclass-upgrade:1',
    true,
  );

  assert.deepEqual(
    managers.domainCardsManager.getActiveSubclassCardDetails().map((entry) => entry.id),
    [
      'subclass-stalwart-foundation-unwavering-iron-will',
      'subclass-stalwart-specialization-unrelenting-partners-in-arms',
      'subclass-stalwart-mastery-undaunted-loyal-protector',
    ],
  );

  managers.levelingManager.setOptionBoxSelected(
    MULTICLASS_CONFLICT_TIERS,
    MULTICLASS_CONFLICT_TIER_FOUR,
    MULTICLASS_CONFLICT_TIER_FOUR_SUBCLASS,
    'tier-4:subclass-upgrade:1',
    false,
  );

  assert.deepEqual(
    managers.domainCardsManager.getActiveSubclassCardDetails().map((entry) => entry.id),
    [
      'subclass-stalwart-foundation-unwavering-iron-will',
      'subclass-stalwart-specialization-unrelenting-partners-in-arms',
    ],
  );
});

test('active subclass card details keep primary and completed multiclass sources distinct and ordered', () => {
  const managers = createManagers();

  managers.classManager.setPrimaryClass('guardian');
  managers.classManager.setPrimarySubclass('stalwart');
  managers.characterManager.replaceCardState({
    ...managers.characterManager.getCardState(),
    owned: [
      ...managers.characterManager.getCardState().owned,
      'subclass-wordsmith-foundation-rousing-speech-heart-of-a-poet',
    ],
    ownedCardRecords: [
      ...(managers.characterManager.getCardState().ownedCardRecords ?? []),
      {
        cardId: 'subclass-wordsmith-foundation-rousing-speech-heart-of-a-poet',
        sourceKind: 'test',
        sourceId: 'unselected-subclass-reference',
      },
    ],
  });
  managers.derivedDataManager.addRequest({
    id: 'request:active-subclass-details-multiclass',
    sourceKind: 'advancement',
    sourceId: 'tier-3:active-subclass-details-multiclass',
    appliedAtLevel: 5,
    requestKind: 'multiclass',
    status: 'pending',
    targetDomain: 'class',
    resolution: null,
  });
  managers.classManager.setSecondaryClass('seraph');
  managers.classManager.setSecondarySubclass('winged-sentinel');

  assert.deepEqual(
    managers.domainCardsManager.getActiveSubclassCardDetails().map((entry) => ({
      id: entry.id,
      subclassSource: entry.subclassSource,
      sourceLabel: entry.sourceLabel,
    })),
    [
      {
        id: 'subclass-stalwart-foundation-unwavering-iron-will',
        subclassSource: 'primary',
        sourceLabel: 'Primary · Stalwart',
      },
      {
        id: 'subclass-winged-sentinel-foundation-wings-of-light',
        subclassSource: 'multiclass',
        sourceLabel: 'Multiclass · Winged Sentinel',
      },
    ],
  );
});

test('subclass-upgrade requests automatically grant primary Specialization then Mastery with exact provenance', () => {
  const managers = createManagers();

  managers.classManager.setPrimaryClass('guardian');
  managers.classManager.setPrimarySubclass('stalwart');
  managers.levelingManager.setLevel(5, MULTICLASS_CONFLICT_TIERS);

  const selectionsRemaining = managers.domainCardsManager.getSelectionsRemaining();
  managers.levelingManager.setOptionBoxSelected(
    MULTICLASS_CONFLICT_TIERS,
    MULTICLASS_CONFLICT_TIER_THREE,
    MULTICLASS_CONFLICT_TIER_THREE_SUBCLASS,
    'tier-3:subclass-upgrade:1',
    true,
  );

  assert.deepEqual(managers.domainCardsManager.getOwnershipReadModel().ownedSubclassCardIds, [
    'subclass-stalwart-foundation-unwavering-iron-will',
    'subclass-stalwart-specialization-unrelenting-partners-in-arms',
  ]);
  assert.deepEqual(
    managers.domainCardsManager.getCardState().ownedCardRecords?.find(
      (entry) => entry.requestId === 'request:tier-3:subclass-upgrade:1',
    ),
    {
      cardId: 'subclass-stalwart-specialization-unrelenting-partners-in-arms',
      sourceKind: 'advancement',
      sourceId: 'tier-3:subclass-upgrade',
      requestId: 'request:tier-3:subclass-upgrade:1',
      appliedAtLevel: 5,
    },
  );
  assert.deepEqual(
    managers.derivedDataManager.getPendingRequests()
      .filter((request) => request.requestKind === 'subclass-upgrade'),
    [],
  );
  assert.deepEqual(
    managers.derivedDataManager.getSnapshot().requests
      .filter((request) => request.requestKind === 'subclass-upgrade')
      .map((request) => ({
        id: request.id,
        sourceId: request.sourceId,
        appliedAtLevel: request.appliedAtLevel,
        status: request.status,
        resolution: request.resolution,
      })),
    [{
      id: 'request:tier-3:subclass-upgrade:1',
      sourceId: 'tier-3:subclass-upgrade',
      appliedAtLevel: 5,
      status: 'resolved',
      resolution: {},
    }],
  );
  assert.equal(
    managers.characterManager.getAdvancementState()
      .tierStates['3']?.optionStates['subclass-upgrade']?.workflowState,
    'resolved',
  );
  assert.deepEqual(
    managers.characterManager.getAdvancementState()
      .tierStates['3']?.optionStates['subclass-upgrade']?.resolution,
    {},
  );
  assert.equal(managers.domainCardsManager.getSelectionsRemaining(), selectionsRemaining);

  managers.levelingManager.setLevel(8, MULTICLASS_CONFLICT_TIERS);
  const tierFourSelectionsRemaining = managers.domainCardsManager.getSelectionsRemaining();
  assert.equal(
    managers.derivedDataManager.getSnapshot().requests
      .find((request) => request.id === 'request:tier-3:subclass-upgrade:1')?.status,
    'resolved',
  );
  managers.levelingManager.setOptionBoxSelected(
    MULTICLASS_CONFLICT_TIERS,
    MULTICLASS_CONFLICT_TIER_FOUR,
    MULTICLASS_CONFLICT_TIER_FOUR_SUBCLASS,
    'tier-4:subclass-upgrade:1',
    true,
  );

  assert.deepEqual(managers.domainCardsManager.getOwnershipReadModel().ownedSubclassCardIds, [
    'subclass-stalwart-foundation-unwavering-iron-will',
    'subclass-stalwart-specialization-unrelenting-partners-in-arms',
    'subclass-stalwart-mastery-undaunted-loyal-protector',
  ]);
  assert.deepEqual(
    managers.domainCardsManager.getCardState().ownedCardRecords?.find(
      (entry) => entry.requestId === 'request:tier-4:subclass-upgrade:1',
    ),
    {
      cardId: 'subclass-stalwart-mastery-undaunted-loyal-protector',
      sourceKind: 'advancement',
      sourceId: 'tier-4:subclass-upgrade',
      requestId: 'request:tier-4:subclass-upgrade:1',
      appliedAtLevel: 8,
    },
  );
  assert.deepEqual(managers.domainCardsManager.getCardState().loadout, []);
  assert.deepEqual(managers.domainCardsManager.getCardState().vault, []);
  assert.deepEqual(managers.domainCardsManager.getCardState().startingCardIds ?? [], []);
  assert.equal(managers.domainCardsManager.getSelectionsRemaining(), tierFourSelectionsRemaining);
});

test('subclass-upgrade rollback removes the latest card and reassigns a remaining later source contiguously', () => {
  const managers = createManagers();

  managers.classManager.setPrimaryClass('guardian');
  managers.classManager.setPrimarySubclass('stalwart');
  managers.levelingManager.setLevel(5, MULTICLASS_CONFLICT_TIERS);
  managers.levelingManager.setOptionBoxSelected(
    MULTICLASS_CONFLICT_TIERS,
    MULTICLASS_CONFLICT_TIER_THREE,
    MULTICLASS_CONFLICT_TIER_THREE_SUBCLASS,
    'tier-3:subclass-upgrade:1',
    true,
  );
  managers.levelingManager.setLevel(8, MULTICLASS_CONFLICT_TIERS);
  managers.levelingManager.setOptionBoxSelected(
    MULTICLASS_CONFLICT_TIERS,
    MULTICLASS_CONFLICT_TIER_FOUR,
    MULTICLASS_CONFLICT_TIER_FOUR_SUBCLASS,
    'tier-4:subclass-upgrade:1',
    true,
  );

  managers.levelingManager.setOptionBoxSelected(
    MULTICLASS_CONFLICT_TIERS,
    MULTICLASS_CONFLICT_TIER_FOUR,
    MULTICLASS_CONFLICT_TIER_FOUR_SUBCLASS,
    'tier-4:subclass-upgrade:1',
    false,
  );
  assert.deepEqual(managers.domainCardsManager.getOwnershipReadModel().ownedSubclassCardIds, [
    'subclass-stalwart-foundation-unwavering-iron-will',
    'subclass-stalwart-specialization-unrelenting-partners-in-arms',
  ]);

  managers.levelingManager.setOptionBoxSelected(
    MULTICLASS_CONFLICT_TIERS,
    MULTICLASS_CONFLICT_TIER_FOUR,
    MULTICLASS_CONFLICT_TIER_FOUR_SUBCLASS,
    'tier-4:subclass-upgrade:1',
    true,
  );
  managers.levelingManager.setOptionBoxSelected(
    MULTICLASS_CONFLICT_TIERS,
    MULTICLASS_CONFLICT_TIER_THREE,
    MULTICLASS_CONFLICT_TIER_THREE_SUBCLASS,
    'tier-3:subclass-upgrade:1',
    false,
  );

  assert.deepEqual(managers.domainCardsManager.getOwnershipReadModel().ownedSubclassCardIds, [
    'subclass-stalwart-foundation-unwavering-iron-will',
    'subclass-stalwart-specialization-unrelenting-partners-in-arms',
  ]);
  assert.deepEqual(
    managers.domainCardsManager.getCardState().ownedCardRecords?.find(
      (entry) => entry.requestId === 'request:tier-4:subclass-upgrade:1',
    ),
    {
      cardId: 'subclass-stalwart-specialization-unrelenting-partners-in-arms',
      sourceKind: 'advancement',
      sourceId: 'tier-4:subclass-upgrade',
      requestId: 'request:tier-4:subclass-upgrade:1',
      appliedAtLevel: 8,
    },
  );
  assert.equal(
    managers.domainCardsManager.getCardState().owned.includes(
      'subclass-stalwart-mastery-undaunted-loyal-protector',
    ),
    false,
  );
});

test('subclass-upgrade level rollback removes sources above the level and preserves legal earlier ownership', () => {
  const managers = createManagers();

  managers.classManager.setPrimaryClass('guardian');
  managers.classManager.setPrimarySubclass('stalwart');
  managers.levelingManager.setLevel(5, MULTICLASS_CONFLICT_TIERS);
  managers.levelingManager.setOptionBoxSelected(
    MULTICLASS_CONFLICT_TIERS,
    MULTICLASS_CONFLICT_TIER_THREE,
    MULTICLASS_CONFLICT_TIER_THREE_SUBCLASS,
    'tier-3:subclass-upgrade:1',
    true,
  );
  managers.levelingManager.setLevel(8, MULTICLASS_CONFLICT_TIERS);
  managers.levelingManager.setOptionBoxSelected(
    MULTICLASS_CONFLICT_TIERS,
    MULTICLASS_CONFLICT_TIER_FOUR,
    MULTICLASS_CONFLICT_TIER_FOUR_SUBCLASS,
    'tier-4:subclass-upgrade:1',
    true,
  );

  managers.levelingManager.setLevel(7, MULTICLASS_CONFLICT_TIERS);
  assert.deepEqual(managers.domainCardsManager.getOwnershipReadModel().ownedSubclassCardIds, [
    'subclass-stalwart-foundation-unwavering-iron-will',
    'subclass-stalwart-specialization-unrelenting-partners-in-arms',
  ]);
  assert.deepEqual(
    managers.derivedDataManager.getSnapshot().requests
      .filter((request) => request.requestKind === 'subclass-upgrade')
      .map((request) => request.id),
    ['request:tier-3:subclass-upgrade:1'],
  );

  managers.levelingManager.setLevel(4, MULTICLASS_CONFLICT_TIERS);
  assert.deepEqual(managers.domainCardsManager.getOwnershipReadModel().ownedSubclassCardIds, [
    'subclass-stalwart-foundation-unwavering-iron-will',
  ]);
  assert.deepEqual(
    managers.derivedDataManager.getSnapshot().requests
      .filter((request) => request.requestKind === 'subclass-upgrade'),
    [],
  );
  assert.deepEqual(
    managers.characterManager.getAdvancementState()
      .tierStates['3']?.optionStates['subclass-upgrade'],
    {
      optionId: 'subclass-upgrade',
      selectedBoxIds: [],
      selectedCount: 0,
      workflowState: 'none',
      resolution: null,
      contributionIds: [],
    },
  );
});

test('subclass-upgrade ownership reopens while primary subclass is incomplete and re-resolves after a change', () => {
  const managers = createManagers();

  managers.classManager.setPrimaryClass('guardian');
  managers.classManager.setPrimarySubclass('stalwart');
  managers.domainCardsManager.acquireCard('domain-blade-get-back-up');
  managers.levelingManager.setLevel(5, MULTICLASS_CONFLICT_TIERS);
  managers.levelingManager.setOptionBoxSelected(
    MULTICLASS_CONFLICT_TIERS,
    MULTICLASS_CONFLICT_TIER_THREE,
    MULTICLASS_CONFLICT_TIER_THREE_SUBCLASS,
    'tier-3:subclass-upgrade:1',
    true,
  );

  managers.classManager.setPrimarySubclass('');
  assert.deepEqual(managers.domainCardsManager.getOwnershipReadModel(), {
    ownedDomainCardIds: ['domain-blade-get-back-up'],
    ownedSubclassCardIds: [],
  });
  assert.deepEqual(managers.domainCardsManager.getCardState().loadout, ['domain-blade-get-back-up']);
  assert.deepEqual(managers.domainCardsManager.getCardState().startingCardIds, ['domain-blade-get-back-up']);
  assert.equal(
    managers.derivedDataManager.getPendingRequests()
      .find((request) => request.id === 'request:tier-3:subclass-upgrade:1')?.status,
    'pending',
  );
  assert.equal(
    managers.characterManager.getAdvancementState()
      .tierStates['3']?.optionStates['subclass-upgrade']?.workflowState,
    'pending',
  );

  managers.classManager.setPrimarySubclass('vengeance');
  assert.deepEqual(managers.domainCardsManager.getOwnershipReadModel().ownedSubclassCardIds, [
    'subclass-vengeance-foundation-at-ease-revenge',
    'subclass-vengeance-specialization-act-of-reprisal',
  ]);
  assert.deepEqual(managers.domainCardsManager.getOwnershipReadModel().ownedDomainCardIds, [
    'domain-blade-get-back-up',
  ]);
  assert.deepEqual(managers.domainCardsManager.getCardState().loadout, ['domain-blade-get-back-up']);
  assert.deepEqual(
    managers.derivedDataManager.getPendingRequests()
      .filter((request) => request.requestKind === 'subclass-upgrade'),
    [],
  );
  assert.equal(
    managers.derivedDataManager.getSnapshot().requests
      .find((request) => request.id === 'request:tier-3:subclass-upgrade:1')?.status,
    'resolved',
  );
});

test('subclass-upgrade requests stay pending when the primary subclass has no remaining ordered upgrade card', () => {
  const pack = cloneRuntimePack();
  const stalwart = (pack.subclasses as Array<Record<string, unknown>>)
    .find((entry) => entry.id === 'stalwart');
  assert.ok(stalwart);
  stalwart.upgradeCardIds = ['subclass-stalwart-specialization-unrelenting-partners-in-arms'];

  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });
  const derivedDataManager = new DerivedDataManager({
    eventBus,
    characterManager,
    resolveActivePackData: () => pack,
  });
  const domainCardsManager = new DomainCardsManager({
    eventBus,
    characterManager,
    derivedDataManager,
    resolveActivePackData: () => pack,
  });
  const levelingManager = new LevelingManager({
    eventBus,
    characterManager,
    derivedDataManager,
    resolveActivePackData: () => pack,
  });

  characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'guardian',
      subclassId: 'stalwart',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });
  levelingManager.setLevel(5, MULTICLASS_CONFLICT_TIERS);
  levelingManager.setOptionBoxSelected(
    MULTICLASS_CONFLICT_TIERS,
    MULTICLASS_CONFLICT_TIER_THREE,
    MULTICLASS_CONFLICT_TIER_THREE_SUBCLASS,
    'tier-3:subclass-upgrade:1',
    true,
  );
  levelingManager.setLevel(8, MULTICLASS_CONFLICT_TIERS);
  levelingManager.setOptionBoxSelected(
    MULTICLASS_CONFLICT_TIERS,
    MULTICLASS_CONFLICT_TIER_FOUR,
    MULTICLASS_CONFLICT_TIER_FOUR_SUBCLASS,
    'tier-4:subclass-upgrade:1',
    true,
  );

  assert.deepEqual(domainCardsManager.getOwnershipReadModel().ownedSubclassCardIds, [
    'subclass-stalwart-foundation-unwavering-iron-will',
    'subclass-stalwart-specialization-unrelenting-partners-in-arms',
  ]);
  assert.deepEqual(
    derivedDataManager.getPendingRequests()
      .filter((request) => request.requestKind === 'subclass-upgrade')
      .map((request) => request.id),
    ['request:tier-4:subclass-upgrade:1'],
  );
  assert.deepEqual(
    derivedDataManager.getSnapshot().requests
      .filter((request) => request.requestKind === 'subclass-upgrade')
      .map((request) => [request.id, request.status]),
    [
      ['request:tier-3:subclass-upgrade:1', 'resolved'],
      ['request:tier-4:subclass-upgrade:1', 'pending'],
    ],
  );
});

test('resolved subclass-upgrade requests and card provenance persist through export and import', async () => {
  const managers = createManagers();

  managers.classManager.setPrimaryClass('guardian');
  managers.classManager.setPrimarySubclass('stalwart');
  managers.levelingManager.setLevel(5, MULTICLASS_CONFLICT_TIERS);
  managers.levelingManager.setOptionBoxSelected(
    MULTICLASS_CONFLICT_TIERS,
    MULTICLASS_CONFLICT_TIER_THREE,
    MULTICLASS_CONFLICT_TIER_THREE_SUBCLASS,
    'tier-3:subclass-upgrade:1',
    true,
  );

  const exported = managers.characterManager.exportCurrentCharacter();
  const importedManagers = createManagers();
  await importedManagers.characterManager.importCharacterFromFile(createCharacterFile(exported.content));

  assert.deepEqual(importedManagers.domainCardsManager.getOwnershipReadModel().ownedSubclassCardIds, [
    'subclass-stalwart-foundation-unwavering-iron-will',
    'subclass-stalwart-specialization-unrelenting-partners-in-arms',
  ]);
  assert.deepEqual(
    importedManagers.domainCardsManager.getCardState().ownedCardRecords?.find(
      (entry) => entry.requestId === 'request:tier-3:subclass-upgrade:1',
    ),
    {
      cardId: 'subclass-stalwart-specialization-unrelenting-partners-in-arms',
      sourceKind: 'advancement',
      sourceId: 'tier-3:subclass-upgrade',
      requestId: 'request:tier-3:subclass-upgrade:1',
      appliedAtLevel: 5,
    },
  );
  assert.equal(
    importedManagers.derivedDataManager.getSnapshot().requests
      .find((request) => request.id === 'request:tier-3:subclass-upgrade:1')?.status,
    'resolved',
  );
  assert.deepEqual(
    importedManagers.derivedDataManager.getPendingRequests()
      .filter((request) => request.requestKind === 'subclass-upgrade'),
    [],
  );
});

test('derived data snapshots keep profile-unaware equipment contributions on primary only', () => {
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });
  const derivedDataManager = new DerivedDataManager({ eventBus, characterManager });

  characterManager.replacePlayState({
    profiles: [
      {
        id: 'primary',
        kind: 'character',
        base: {
          traits: {},
          combat: { evasion: 8 },
          resources: {},
        },
        playState: {},
        progression: {},
      },
      {
        id: 'profile:beastform-options',
        kind: 'alternateForm',
        base: {
          sourceKind: 'class',
          sourceId: 'druid',
          sourceLinkKind: 'classFeature',
          sourceLinkId: 'druid-beastform',
          externalSectionId: 'beastform-options',
          traits: {},
          combat: { evasion: 8 },
          resources: {},
        },
        playState: {},
        progression: {},
      },
    ],
  });
  derivedDataManager.replaceAllContributions([
    {
      id: 'equipment:armor:evasion',
      sourceKind: 'equipment',
      sourceId: 'armor',
      target: 'combat.evasion',
      ...addFixedAmount(1),
      duration: 'until_removed',
    },
  ]);

  const primarySnapshot = derivedDataManager.getSnapshot('primary');
  const beastformSnapshot = derivedDataManager.getSnapshot('profile:beastform-options');

  assert.equal(primarySnapshot.values['combat.evasion'].effectiveValue, 9);
  assert.deepEqual(primarySnapshot.values['combat.evasion'].contributions.map((entry) => entry.id), [
    'equipment:armor:evasion',
  ]);
  assert.equal(beastformSnapshot.values['combat.evasion'].effectiveValue, 8);
  assert.deepEqual(beastformSnapshot.values['combat.evasion'].contributions, []);
  assert.deepEqual(derivedDataManager.getSnapshots().map((snapshot) => snapshot.profileId), [
    'primary',
    'profile:beastform-options',
  ]);
});

test('derived data snapshots route Beastform-style source-profile contributions', () => {
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });
  const derivedDataManager = new DerivedDataManager({ eventBus, characterManager });

  characterManager.replacePlayState({
    profiles: [
      {
        id: 'primary',
        kind: 'character',
        base: {
          traits: { agility: 0 },
          combat: { evasion: 8 },
          resources: {},
        },
        playState: {},
        progression: {},
      },
      {
        id: 'profile:beastform-options',
        kind: 'alternateForm',
        base: {
          sourceKind: 'class',
          sourceId: 'druid',
          sourceLinkKind: 'classFeature',
          sourceLinkId: 'druid-beastform',
          externalSectionId: 'beastform-options',
          traits: { agility: 0 },
          combat: { evasion: 8 },
          resources: {},
        },
        playState: {},
        progression: {},
      },
    ],
  });
  derivedDataManager.replaceAllContributions([
    {
      id: 'beastform-options:agile-scout:agility',
      sourceKind: 'optionCatalog',
      sourceId: 'beastform-options:agile-scout',
      target: 'trait.agility',
      ...addFixedAmount(1),
      duration: 'permanent',
      profile: { scope: 'sourceProfile' },
    },
    {
      id: 'feature:druid-beastform:evasion',
      sourceKind: 'classFeature',
      sourceId: 'druid-beastform',
      target: 'combat.evasion',
      ...addFixedAmount(2),
      duration: 'permanent',
      profile: { scope: 'sourceProfile' },
    },
  ]);

  const primarySnapshot = derivedDataManager.getSnapshot('primary');
  const beastformSnapshot = derivedDataManager.getSnapshot('profile:beastform-options');

  assert.equal(primarySnapshot.values['trait.agility'].effectiveValue, 0);
  assert.equal(primarySnapshot.values['combat.evasion'].effectiveValue, 8);
  assert.equal(beastformSnapshot.values['trait.agility'].effectiveValue, 1);
  assert.equal(beastformSnapshot.values['combat.evasion'].effectiveValue, 10);
  assert.deepEqual(beastformSnapshot.contributions.map((entry) => entry.id), [
    'beastform-options:agile-scout:agility',
    'feature:druid-beastform:evasion',
  ]);
});

test('derived data snapshots route Companion-style profile-kind requests', () => {
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });
  const derivedDataManager = new DerivedDataManager({ eventBus, characterManager });

  characterManager.replacePlayState({
    profiles: [
      {
        id: 'primary',
        kind: 'character',
        base: { traits: {}, combat: {}, resources: {} },
        playState: {},
        progression: {},
      },
      {
        id: 'profile:beastform-options',
        kind: 'alternateForm',
        base: { traits: {}, combat: {}, resources: {} },
        playState: {},
        progression: {},
      },
      {
        id: 'profile:ranger-companion',
        kind: 'companion',
        base: {
          sourceKind: 'subclass',
          sourceId: 'beastbound',
          externalSectionId: 'ranger-companion',
          traits: {},
          combat: {},
          resources: {},
        },
        playState: {},
        progression: {},
      },
    ],
  });
  derivedDataManager.replaceAllRequests([
    {
      id: 'companion:intelligent',
      sourceKind: 'subsystemSheet',
      sourceId: 'ranger-companion:intelligent',
      requestKind: 'experience-bonus',
      status: 'pending',
      targetDomain: 'experiences',
      resolution: null,
      profile: { scope: 'profileKind', profileKind: 'companion' },
    },
    {
      id: 'primary:experience',
      sourceKind: 'advancement',
      sourceId: 'tier-2:experience',
      requestKind: 'experience-bonus',
      status: 'pending',
      targetDomain: 'experiences',
      resolution: null,
    },
  ]);

  assert.deepEqual(derivedDataManager.getSnapshot('primary').requests.map((request) => request.id), [
    'primary:experience',
  ]);
  assert.deepEqual(derivedDataManager.getSnapshot('profile:beastform-options').requests, []);
  assert.deepEqual(derivedDataManager.getSnapshot('profile:ranger-companion').requests.map((request) => request.id), [
    'companion:intelligent',
  ]);
});

test('companion training model is inactive until the Beastbound companion subsystem is active', () => {
  const managers = createManagers();

  managers.levelingManager.setLevel(5, []);

  assert.deepEqual(managers.levelingManager.getProfileTrainingSummary('ranger-companion'), {
    active: false,
    sectionId: null,
    sectionName: null,
    allowance: 0,
    selectedCount: 0,
    remainingPicks: 0,
    options: [],
  });

  managers.characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'ranger',
      subclassId: 'beastbound',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });

  const model = managers.levelingManager.getProfileTrainingSummary('ranger-companion');
  assert.equal(model.active, true);
  assert.equal(model.sectionId, 'ranger-companion');
  assert.equal(model.allowance, 4);
  assert.equal(model.remainingPicks, 4);
});

test('companion training allowance grants one pick per level after Beastbound companion exists', () => {
  const managers = createManagers();

  managers.characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'ranger',
      subclassId: 'beastbound',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });

  assert.equal(managers.levelingManager.getProfileTrainingSummary('ranger-companion').allowance, 0);

  managers.levelingManager.setLevel(2, []);
  assert.equal(managers.levelingManager.getProfileTrainingSummary('ranger-companion').allowance, 1);

  managers.levelingManager.setLevel(3, []);
  assert.equal(managers.levelingManager.getProfileTrainingSummary('ranger-companion').allowance, 2);
});

test('companion training model reads pack-authored max selection aliases', () => {
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });
  const derivedDataManager = new DerivedDataManager({ eventBus, characterManager });
  const pack = {
    externalRulesSections: [{
      id: 'helper-companion',
      name: 'Helper Companion',
      sourceLink: {
        sourceKind: 'subclassFoundation',
        sourceId: 'helper-subclass',
      },
      createsRuntimeProfile: {
        profileKind: 'companion',
      },
      levelUpOptions: [
        {
          id: 'helper-companion:repeatable',
          name: 'Repeatable',
          text: 'This training can be selected repeatedly.',
          selectionLimit: 3,
        },
        {
          id: 'helper-companion:single',
          name: 'Single',
          text: 'This training can be selected once.',
        },
      ],
    }],
  };
  const levelingManager = new LevelingManager({
    eventBus,
    characterManager,
    derivedDataManager,
    resolveActivePackData: () => pack,
  });

  characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'ranger',
      subclassId: 'helper-subclass',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });

  const model = levelingManager.getProfileTrainingSummary('ranger-companion');

  assert.deepEqual(model.options.map((option) => ({
    id: option.id,
    maxSelections: option.maxSelections,
    boxes: option.boxes.length,
  })), [
    { id: 'helper-companion:repeatable', maxSelections: 3, boxes: 3 },
    { id: 'helper-companion:single', maxSelections: 1, boxes: 1 },
  ]);
});

test('companion training allowance includes Beastbound Expert and Advanced Training owned card bonuses', () => {
  const managers = createManagers();

  managers.characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'ranger',
      subclassId: 'beastbound',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });
  managers.levelingManager.setLevel(5, []);

  assert.equal(managers.levelingManager.getProfileTrainingSummary('ranger-companion').allowance, 4);

  managers.characterManager.replaceCardState({
    owned: ['subclass-beastbound-specialization-expert-training-battle-bonded'],
    loadout: [],
    vault: [],
  });
  assert.equal(managers.levelingManager.getProfileTrainingSummary('ranger-companion').allowance, 5);

  managers.characterManager.replaceCardState({
    owned: [
      'subclass-beastbound-specialization-expert-training-battle-bonded',
      'subclass-beastbound-mastery-advanced-training-loyal-friend',
    ],
    loadout: [],
    vault: [],
  });
  assert.equal(managers.levelingManager.getProfileTrainingSummary('ranger-companion').allowance, 7);
});

test('companion training selections use stable checkbox ids and track remaining picks', () => {
  const managers = createManagers();

  managers.characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'ranger',
      subclassId: 'beastbound',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });
  managers.levelingManager.setLevel(3, []);

  const model = managers.levelingManager.getProfileTrainingSummary('ranger-companion');
  const intelligent = model.options.find((option) => option.id === 'ranger-companion:intelligent');
  assert.ok(intelligent);
  assert.deepEqual(intelligent.boxes.map((box) => box.id), [
    'companion-training:ranger-companion:intelligent:1',
    'companion-training:ranger-companion:intelligent:2',
    'companion-training:ranger-companion:intelligent:3',
  ]);

  managers.levelingManager.setCompanionTrainingBoxSelected(
    'ranger-companion:intelligent',
    'companion-training:ranger-companion:intelligent:1',
    true,
  );
  managers.levelingManager.setCompanionTrainingBoxSelected(
    'ranger-companion:aware',
    'companion-training:ranger-companion:aware:1',
    true,
  );

  const updatedModel = managers.levelingManager.getProfileTrainingSummary('ranger-companion');
  assert.equal(updatedModel.allowance, 2);
  assert.equal(updatedModel.selectedCount, 2);
  assert.equal(updatedModel.remainingPicks, 0);
  assert.deepEqual(
    managers.characterManager.getAdvancementState().companionTraining.selections.filter((entry) => entry.optionId === 'ranger-companion:intelligent').map((entry) => entry.boxId),
    ['companion-training:ranger-companion:intelligent:1'],
  );
});

test('companion training advancement state survives export and import', async () => {
  const managers = createManagers();

  managers.characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'ranger',
      subclassId: 'beastbound',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });
  managers.levelingManager.setLevel(2, []);
  managers.levelingManager.setCompanionTrainingBoxSelected(
    'ranger-companion:aware',
    'companion-training:ranger-companion:aware:1',
    true,
  );

  const exported = managers.characterManager.exportCurrentCharacter();
  const importedManagers = createManagers();
  await importedManagers.characterManager.importCharacterFromFile(createCharacterFile(exported.content));

  assert.deepEqual(
    importedManagers.characterManager.getAdvancementState().companionTraining.selections.filter((entry) => entry.optionId === 'ranger-companion:aware').map((entry) => entry.boxId),
    ['companion-training:ranger-companion:aware:1'],
  );
});

test('character export filename uses plain json extension and import keeps content validation', async () => {
  const managers = createAppManagers();
  await managers.packManager.loadPackFromFile(createRuntimePackFile());
  managers.settingsManager.createNewCharacter('Mira, the Prepared Adept');

  const exported = managers.characterManager.exportCurrentCharacter();

  assert.equal(exported.fileName, 'mira-the-prepared-adept.json');
  assert.doesNotMatch(exported.fileName, /\.dhchar\.json$/);

  const importedManagers = createAppManagers();
  await importedManagers.packManager.loadPackFromFile(createRuntimePackFile());
  await importedManagers.characterManager.importCharacterFromFile({
    name: exported.fileName,
    text: async () => exported.content,
  } as File);

  assert.equal(
    importedManagers.characterManager.getSnapshot().document.metadata.name,
    'Mira, the Prepared Adept',
  );

  await importedManagers.characterManager.importCharacterFromFile({
    name: 'not-a-character.json',
    text: async () => JSON.stringify({ metadata: { name: 'Missing canonical content' } }),
  } as File);

  assert.equal(importedManagers.characterManager.getSnapshot().status, 'error');
});

test('companion training setter enforces allowance and each option maxSelections', () => {
  const managers = createManagers();

  managers.characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'ranger',
      subclassId: 'beastbound',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });
  managers.levelingManager.setLevel(10, []);

  for (const boxId of [
    'companion-training:ranger-companion:intelligent:1',
    'companion-training:ranger-companion:intelligent:2',
    'companion-training:ranger-companion:intelligent:3',
    'companion-training:ranger-companion:intelligent:4',
  ]) {
    managers.levelingManager.setCompanionTrainingBoxSelected('ranger-companion:intelligent', boxId, true);
  }

  assert.deepEqual(
    managers.characterManager.getAdvancementState().companionTraining.selections.filter((entry) => entry.optionId === 'ranger-companion:intelligent').map((entry) => entry.boxId),
    [
      'companion-training:ranger-companion:intelligent:1',
      'companion-training:ranger-companion:intelligent:2',
      'companion-training:ranger-companion:intelligent:3',
    ],
  );

  managers.levelingManager.setLevel(2, []);

  assert.equal(managers.levelingManager.getProfileTrainingSummary('ranger-companion').selectedCount, 1);

  managers.levelingManager.setCompanionTrainingBoxSelected(
    'ranger-companion:light-in-the-dark',
    'companion-training:ranger-companion:light-in-the-dark:1',
    true,
  );

  assert.equal(managers.levelingManager.getProfileTrainingSummary('ranger-companion').selectedCount, 1);
  assert.equal(
    managers.characterManager.getAdvancementState().companionTraining.selections.filter((entry) => entry.optionId === 'ranger-companion:light-in-the-dark'),
    [],
  );
});

test('companion training selections create profile-aware requests and contributions linked to checkbox ids', () => {
  const managers = createManagers();

  managers.characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'ranger',
      subclassId: 'beastbound',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });
  managers.levelingManager.setLevel(5, []);

  managers.levelingManager.setCompanionTrainingBoxSelected(
    'ranger-companion:intelligent',
    'companion-training:ranger-companion:intelligent:1',
    true,
  );
  managers.levelingManager.setCompanionTrainingBoxSelected(
    'ranger-companion:resilient',
    'companion-training:ranger-companion:resilient:1',
    true,
  );
  managers.levelingManager.setCompanionTrainingBoxSelected(
    'ranger-companion:aware',
    'companion-training:ranger-companion:aware:1',
    true,
  );

  assert.deepEqual(
    managers.derivedDataManager.getSnapshot('profile:ranger-companion').requests.map((request) => ({
      id: request.id,
      sourceKind: request.sourceKind,
      sourceId: request.sourceId,
      boxId: request.boxId,
      optionId: request.optionId,
      requestKind: request.requestKind,
      targetDomain: request.targetDomain,
      profile: request.profile,
    })),
    [{
      id: 'request:companion-training:ranger-companion:intelligent:1:intelligent-experience-bonus',
      sourceKind: 'companion-training',
      sourceId: 'ranger-companion:intelligent',
      boxId: 'companion-training:ranger-companion:intelligent:1',
      optionId: 'ranger-companion:intelligent',
      requestKind: 'experience-bonus',
      targetDomain: 'experiences',
      profile: { scope: 'sourceProfile' },
    }],
  );
  assert.deepEqual(
    managers.derivedDataManager.getSnapshot('profile:ranger-companion').contributions.map((entry) => ({
      id: entry.id,
      sourceKind: entry.sourceKind,
      sourceId: entry.sourceId,
      boxId: entry.boxId,
      optionId: entry.optionId,
      target: entry.target,
      amount: entry.amount,
      profile: entry.profile,
    })),
    [
      {
        id: 'companion-training:companion-training:ranger-companion:resilient:1:resilient-stress-slot:1',
        sourceKind: 'companion-training',
        sourceId: 'ranger-companion:resilient',
        boxId: 'companion-training:ranger-companion:resilient:1',
        optionId: 'ranger-companion:resilient',
        target: 'resource.max_stress',
        amount: fixedAmount(1),
        profile: { scope: 'sourceProfile' },
      },
      {
        id: 'companion-training:companion-training:ranger-companion:aware:1:aware-evasion:1',
        sourceKind: 'companion-training',
        sourceId: 'ranger-companion:aware',
        boxId: 'companion-training:ranger-companion:aware:1',
        optionId: 'ranger-companion:aware',
        target: 'combat.evasion',
        amount: fixedAmount(2),
        profile: { scope: 'sourceProfile' },
      },
    ],
  );
  assert.deepEqual(
    managers.characterManager.getAdvancementState().companionTraining.selections.filter((entry) => entry.optionId === 'ranger-companion:light-in-the-dark'),
    [],
  );
});

test('Light in the Dark creates the pack-authored primary Hope-capacity contribution', () => {
  const managers = createManagers();

  managers.characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'ranger',
      subclassId: 'beastbound',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });
  managers.levelingManager.setLevel(2, []);

  managers.levelingManager.setCompanionTrainingBoxSelected(
    'ranger-companion:light-in-the-dark',
    'companion-training:ranger-companion:light-in-the-dark:1',
    true,
  );

  assert.deepEqual(managers.derivedDataManager.getSnapshot('profile:ranger-companion').requests, []);
  assert.deepEqual(managers.derivedDataManager.getSnapshot('profile:ranger-companion').contributions, []);
  assert.deepEqual(
    managers.derivedDataManager.getSnapshot('primary').contributions.map((entry) => ({
      sourceKind: entry.sourceKind,
      sourceId: entry.sourceId,
      profileId: entry.profileId,
      target: entry.target,
      operation: entry.operation,
      amount: entry.amount,
      duration: entry.duration,
    })),
    [{
      sourceKind: 'companion-training',
      sourceId: 'ranger-companion:light-in-the-dark',
      profileId: 'primary',
      target: 'resource.max_hope',
      operation: 'add',
      amount: fixedAmount(1),
      duration: 'permanent',
    }],
  );
  assert.deepEqual(
    managers.characterManager.getAdvancementState().companionTraining.selections.filter((entry) => entry.optionId === 'ranger-companion:light-in-the-dark').map((entry) => entry.boxId),
    ['companion-training:ranger-companion:light-in-the-dark:1'],
  );
});

test('Intelligent transfers pending indication from Leveling to exact-profile Experiences until resolved', () => {
  const managers = createManagers();
  managers.characterManager.replaceClassState({
    primary: { slot: 'primary', source: 'base', classId: 'ranger', subclassId: 'beastbound' },
    secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
  });
  const first = managers.experiencesManager.createExperience({ profileId: 'ranger-companion', name: 'Scout' });
  managers.experiencesManager.createExperience({ profileId: 'ranger-companion', name: 'Guardian' });
  managers.levelingManager.setLevel(2, []);
  assert.equal(managers.levelingManager.missingRequirementIds.includes('leveling.companion-training'), true);
  assert.equal(managers.experiencesManager.missingRequirementIds.includes('experiences.pending-grants'), false);

  managers.levelingManager.setCompanionTrainingBoxSelected(
    'ranger-companion:intelligent',
    'companion-training:ranger-companion:intelligent:1',
    true,
  );
  assert.equal(managers.levelingManager.missingRequirementIds.includes('leveling.companion-training'), false);
  assert.equal(managers.experiencesManager.missingRequirementIds.includes('experiences.pending-grants'), true);
  const request = managers.experiencesManager.getPendingExperienceBonusRequests('ranger-companion')[0]!;
  managers.experiencesManager.toggleExperienceBonusSelection('ranger-companion', request.request.id, first.id);
  managers.experiencesManager.resolveExperienceBonusRequest('ranger-companion', request.request.id);
  assert.equal(managers.experiencesManager.missingRequirementIds.includes('experiences.pending-grants'), false);
  assert.equal(managers.levelingManager.missingRequirementIds.includes('leveling.companion-training'), false);
});

test('companion training rollback removes exact linked requests and contributions', () => {
  const managers = createManagers();

  managers.characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'ranger',
      subclassId: 'beastbound',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });
  managers.levelingManager.setLevel(5, []);

  managers.levelingManager.setCompanionTrainingBoxSelected(
    'ranger-companion:intelligent',
    'companion-training:ranger-companion:intelligent:1',
    true,
  );
  managers.levelingManager.setCompanionTrainingBoxSelected(
    'ranger-companion:intelligent',
    'companion-training:ranger-companion:intelligent:2',
    true,
  );
  managers.levelingManager.setCompanionTrainingBoxSelected(
    'ranger-companion:aware',
    'companion-training:ranger-companion:aware:1',
    true,
  );
  managers.levelingManager.setCompanionTrainingBoxSelected(
    'ranger-companion:aware',
    'companion-training:ranger-companion:aware:2',
    true,
  );
  managers.derivedDataManager.addContribution({
    id: 'resolved:request:companion-training:ranger-companion:intelligent:1:intelligent-experience-bonus',
    sourceKind: 'companion-training',
    sourceId: 'request:companion-training:ranger-companion:intelligent:1:intelligent-experience-bonus',
    target: 'resource.max_stress',
      ...addFixedAmount(1),
    duration: 'permanent',
    profile: { scope: 'sourceProfile' },
  });
  managers.derivedDataManager.addContribution({
    id: 'resolved:request:companion-training:ranger-companion:intelligent:2:intelligent-experience-bonus',
    sourceKind: 'companion-training',
    sourceId: 'request:companion-training:ranger-companion:intelligent:2:intelligent-experience-bonus',
    target: 'resource.max_stress',
      ...addFixedAmount(1),
    duration: 'permanent',
    profile: { scope: 'sourceProfile' },
  });

  managers.levelingManager.setCompanionTrainingBoxSelected(
    'ranger-companion:intelligent',
    'companion-training:ranger-companion:intelligent:1',
    false,
  );
  managers.levelingManager.setCompanionTrainingBoxSelected(
    'ranger-companion:aware',
    'companion-training:ranger-companion:aware:1',
    false,
  );

  assert.deepEqual(
    managers.derivedDataManager.getSnapshot('profile:ranger-companion').requests.map((request) => request.boxId),
    ['companion-training:ranger-companion:intelligent:2'],
  );
  assert.deepEqual(
    managers.derivedDataManager.getSnapshot('profile:ranger-companion').contributions
      .filter((entry) => typeof entry.boxId === 'string')
      .map((entry) => entry.boxId),
    ['companion-training:ranger-companion:aware:2'],
  );
  assert.deepEqual(
    managers.derivedDataManager.getSnapshot('profile:ranger-companion').contributions
      .filter((entry) => typeof entry.sourceId === 'string' && entry.sourceId.startsWith('request:companion-training:ranger-companion:intelligent:'))
      .map((entry) => entry.sourceId),
    ['request:companion-training:ranger-companion:intelligent:2:intelligent-experience-bonus'],
  );
});

test('companion training level and eligibility rollback clear selections and linked effects', () => {
  const managers = createManagers();

  managers.characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'ranger',
      subclassId: 'beastbound',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });
  managers.levelingManager.setLevel(3, []);

  managers.levelingManager.setCompanionTrainingBoxSelected(
    'ranger-companion:aware',
    'companion-training:ranger-companion:aware:1',
    true,
  );
  managers.levelingManager.setCompanionTrainingBoxSelected(
    'ranger-companion:aware',
    'companion-training:ranger-companion:aware:2',
    true,
  );

  managers.levelingManager.setLevel(2, []);

  assert.equal(managers.levelingManager.getProfileTrainingSummary('ranger-companion').selectedCount, 1);
  assert.deepEqual(
    managers.derivedDataManager.getSnapshot('profile:ranger-companion').contributions.map((entry) => entry.boxId),
    ['companion-training:ranger-companion:aware:1'],
  );

  managers.characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'ranger',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });

  assert.deepEqual(managers.characterManager.getAdvancementState().companionTraining.selections, []);
  assert.deepEqual(
    managers.derivedDataManager.getSnapshot('profile:ranger-companion').requests
      .filter((request) => request.sourceKind === 'companion-training'),
    [],
  );
  assert.deepEqual(
    managers.derivedDataManager.getSnapshot('profile:ranger-companion').contributions
      .filter((entry) => entry.sourceKind === 'companion-training'),
    [],
  );
});

test('character profile manager preserves custom profiles, cleans inactive linked profiles, and only updates play-state counters', () => {
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });
  const pack = {
    classFeatures: [
      {
        id: 'runtime-feature',
        classId: 'runtime-class',
      },
    ],
    externalRulesSections: [
      {
        id: 'runtime-options',
        kind: 'optionCatalog',
        sourceLink: {
          sourceKind: 'classFeature',
          sourceId: 'runtime-feature',
          externalSectionId: 'runtime-options',
        },
        createsRuntimeProfile: {
          profileKind: 'alternateForm',
        },
        options: [
          {
            id: 'runtime-options:first',
            tier: 1,
          },
        ],
      },
    ],
  };
  const classFeatureManager = new ClassFeatureManager({
    eventBus,
    characterManager,
    resolveActivePackData: () => pack,
  });

  characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'runtime-class',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });
  characterManager.replacePlayState({
    profiles: [
      ...characterManager.getPlayState().profiles,
      {
        id: 'custom-helper',
        kind: 'companion',
        base: {
          sourceKind: 'custom',
          sourceId: 'custom-helper',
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
      },
    ],
  });
  const buildBeforeRuntimeCounter = characterManager.getSnapshot().document.build;

  const updatedProfile = classFeatureManager.updateProfileCounter('profile:runtime-options', 'markedStress', 2);
  assert.equal(updatedProfile?.playState.markedStress, 2);
  assert.deepEqual(characterManager.getSnapshot().document.build, buildBeforeRuntimeCounter);

  characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'other-class',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });

  assert.deepEqual(characterManager.getPlayState().profiles.map((profile) => profile.id), [
    'primary',
    'custom-helper',
  ]);
});

test('domain cards manager reuses catalog materialization until relevant state changes', () => {
  let materializedCardReads = 0;
  const cards = Array.from({ length: 80 }, (_, index) => {
    const cardId = `domain-blade-cache-test-${index + 1}`;
    return {
      get id() {
        materializedCardReads += 1;
        return cardId;
      },
      name: `Cache Test ${index + 1}`,
      text: `Cache test card ${index + 1}.`,
      domainId: 'blade',
      level: index === 79 ? 2 : 1,
    };
  });
  const pack = {
    domains: [{ id: 'blade', name: 'Blade' }],
    classes: [{ id: 'guardian', name: 'Guardian', domainIds: ['blade'] }],
    cards,
  };
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });
  const derivedDataManager = new DerivedDataManager({ eventBus, characterManager });
  characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'guardian',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });
  characterManager.replaceCardState({
    owned: ['domain-blade-cache-test-1'],
    loadout: ['domain-blade-cache-test-1'],
    vault: [],
    startingCardIds: ['domain-blade-cache-test-1'],
  });
  const domainCardsManager = new DomainCardsManager({
    eventBus,
    characterManager,
    derivedDataManager,
    resolveActivePackData: () => pack,
  });
  materializedCardReads = 0;

  assert.equal(domainCardsManager.getAvailableCardCatalog().length, 80);
  assert.equal(materializedCardReads, 80);

  domainCardsManager.getAvailableCardCatalog();
  domainCardsManager.getAccessibleDomains();
  domainCardsManager.getSelectedCardDetails('domain-blade-cache-test-1');
  domainCardsManager.getLoadoutState();

  assert.equal(materializedCardReads, 80);

  characterManager.replaceAdvancementState({
    ...characterManager.getAdvancementState(),
    level: 2,
  });

  assert.equal(
    domainCardsManager.getAvailableCardCatalog().find((entry) => entry.id === 'domain-blade-cache-test-80')?.canAcquire,
    true,
  );
  assert.equal(materializedCardReads, 160);
});

test('experiences manager validates blank and duplicate names', () => {
  const managers = createManagers();

  managers.experiencesManager.createExperience({ name: 'Scout' });

  assert.deepEqual(managers.experiencesManager.validateExperienceName('   '), {
    isValid: false,
    normalizedName: '',
    reason: 'blank-name',
    message: 'Experience name is required.',
  });
  assert.throws(
    () => managers.experiencesManager.createExperience({ name: '   ' }),
    /Experience name is required\./,
  );

  assert.deepEqual(managers.experiencesManager.validateExperienceName(' scout '), {
    isValid: false,
    normalizedName: 'scout',
    reason: 'duplicate-name',
    message: 'Experience names must be unique for this character.',
  });
  assert.throws(
    () => managers.experiencesManager.createExperience({ name: 'SCOUT' }),
    /Experience names must be unique/,
  );

  assert.deepEqual(
    managers.experiencesManager.validateExperienceName(' scout ', { excludeId: 'scout' }),
    {
      isValid: true,
      normalizedName: 'scout',
      reason: null,
      message: null,
    },
  );
});

test('experiences manager rejects duplicate names during update', () => {
  const managers = createManagers();
  const scout = managers.experiencesManager.createExperience({ name: 'Scout' });

  managers.experiencesManager.createExperience({ name: 'Storyteller' });

  assert.throws(
    () => managers.experiencesManager.updateExperience(scout.id, { name: ' storyteller ' }),
    /Experience names must be unique/,
  );
  assert.equal(
    managers.experiencesManager.updateExperience('missing-experience', { name: 'Anything' }),
    null,
  );
});

test('experiences manager tracks base allowed experiences and blocks adds beyond capacity', () => {
  const managers = createManagers();

  assert.deepEqual(managers.experiencesManager.getCounters(), {
    addedCount: 0,
    allowedCount: 2,
    remainingAllowed: 2,
    pendingRequests: 0,
  });

  managers.experiencesManager.createExperience({ name: 'Scout' });
  assert.deepEqual(managers.experiencesManager.getCounters(), {
    addedCount: 1,
    allowedCount: 2,
    remainingAllowed: 1,
    pendingRequests: 0,
  });

  managers.experiencesManager.createExperience({ name: 'Courtier' });
  assert.deepEqual(managers.experiencesManager.getCounters(), {
    addedCount: 2,
    allowedCount: 2,
    remainingAllowed: 0,
    pendingRequests: 0,
  });

  assert.deepEqual(managers.experiencesManager.validateExperienceInput({ name: 'Navigator' }), {
    isValid: false,
    normalizedName: 'Navigator',
    reason: 'capacity-complete',
    message: 'All allowed Experiences have been added.',
  });
  assert.throws(
    () => managers.experiencesManager.createExperience({ name: 'Navigator' }),
    /All allowed Experiences have been added\./,
  );
});

test('experiences manager consumes oldest pending new-experience request through normal add', () => {
  const managers = createManagers();

  managers.characterManager.replaceAdvancementState({
    ...managers.characterManager.getAdvancementState(),
    level: 2,
  });
  managers.experiencesManager.createExperience({ name: 'Scout' });
  managers.experiencesManager.createExperience({ name: 'Courtier' });
  managers.derivedDataManager.addRequest({
    id: 'request:experience:1',
    sourceKind: 'leveling',
    sourceId: 'level:2:tier-achievement:new-experience:1',
    appliedAtLevel: 2,
    requestKind: 'new-experience',
    status: 'pending',
    targetDomain: 'experiences',
    resolution: null,
  });

  assert.deepEqual(managers.experiencesManager.getCounters(), {
    addedCount: 2,
    allowedCount: 3,
    remainingAllowed: 1,
    pendingRequests: 1,
  });

  const requestExperience = managers.experiencesManager.createExperience({ name: 'Renowned Duelist' });

  assert.deepEqual(requestExperience, {
    id: 'renowned-duelist',
    name: 'Renowned Duelist',
    sourceKind: 'leveling',
    sourceId: 'level:2:tier-achievement:new-experience:1',
    requestId: 'request:experience:1',
    appliedAtLevel: 2,
  });
  assert.deepEqual(managers.derivedDataManager.getPendingRequests(), []);
  assert.deepEqual(managers.experiencesManager.getCounters(), {
    addedCount: 3,
    allowedCount: 3,
    remainingAllowed: 0,
    pendingRequests: 0,
  });
});

test('experiences manager preserves request-linked capacity after request resolution and removes it on rollback', () => {
  const managers = createManagers();

  managers.levelingManager.setLevel(2, TIERS);
  managers.experiencesManager.createExperience({ name: 'Scout' });
  managers.experiencesManager.createExperience({ name: 'Courtier' });

  const requestExperience = managers.experiencesManager.createExperience({ name: 'Renowned Duelist' });
  assert.deepEqual(requestExperience, {
    id: 'renowned-duelist',
    name: 'Renowned Duelist',
    sourceKind: 'leveling',
    sourceId: 'level:2:tier-achievement:new-experience:1',
    requestId: 'leveling-fixed:level:2:tier-achievement:new-experience:1',
    appliedAtLevel: 2,
  });
  assert.deepEqual(managers.experiencesManager.getCounters(), {
    addedCount: 3,
    allowedCount: 3,
    remainingAllowed: 0,
    pendingRequests: 0,
  });

  managers.levelingManager.setLevel(1, TIERS);

  assert.deepEqual(
    managers.experiencesManager.listExperiences().map((entry) => entry.name),
    ['Scout', 'Courtier'],
  );
  assert.deepEqual(managers.experiencesManager.getCounters(), {
    addedCount: 2,
    allowedCount: 2,
    remainingAllowed: 0,
    pendingRequests: 0,
  });
});

test('leveling manager exposes advancement state through a view model for views', () => {
  const managers = createManagers();

  managers.levelingManager.setLevel(2, TIERS);
  managers.levelingManager.setOptionBoxSelected(TIERS, TIER, STRESS_OPTION, 'tier-2:stress-slots:1', true);

  const model = managers.levelingManager.getLevelingViewModel(TIERS);

  assert.equal(model.currentLevel, 2);
  assert.equal(model.characterName, 'Untitled character');
  assert.equal(model.totalBudget, 2);
  assert.equal(model.totalSelected, 1);
  assert.equal(model.totalRemaining, 1);
  assert.equal(model.tierSelections[String(TIER.tier)]?.unlocked, true);
  assert.deepEqual(
    model.tierSelections[String(TIER.tier)]?.optionSelections[STRESS_OPTION.id],
    {
      optionId: STRESS_OPTION.id,
      selectedBoxIds: ['tier-2:stress-slots:1'],
    },
  );
});

test('experiences manager reports effective modifier from experience contribution ledger entries', () => {
  const managers = createManagers();

  const scout = managers.experiencesManager.createExperience({ name: 'Scout' });

  assert.deepEqual(managers.experiencesManager.getExperienceModifierBreakdown(scout.id), {
    base: 2,
    bonus: 0,
    total: 2,
    contributions: [],
  });

  managers.derivedDataManager.addContribution({
    id: 'contrib:experience-bonus:1',
    sourceKind: 'advancement',
    sourceId: 'request:tier-2:experience-bonus:1',
    appliedAtLevel: 2,
    target: 'resource.hope',
    targetDomain: 'experiences',
      ...addFixedAmount(1),
    duration: 'permanent',
  });
  managers.derivedDataManager.addContribution({
    id: 'contrib:stress:1',
    sourceKind: 'advancement',
    sourceId: 'request:tier-2:stress-slots:1',
    appliedAtLevel: 2,
    target: 'resource.max_stress',
      ...addFixedAmount(1),
    duration: 'permanent',
  });

  const breakdown = managers.experiencesManager.getExperienceModifierBreakdown(scout.id);
  assert.equal(breakdown.base, 2);
  assert.equal(breakdown.bonus, 1);
  assert.equal(breakdown.total, 3);
  assert.deepEqual(breakdown.contributions.map((entry) => entry.id), ['contrib:experience-bonus:1']);
});

test('experiences manager resolves experience-bonus requests as one shared contribution', () => {
  const managers = createManagers();

  const scout = managers.experiencesManager.createExperience({ name: 'Scout' });
  const courtier = managers.experiencesManager.createExperience({ name: 'Courtier' });
  const sailor = {
    id: 'sailor',
    name: 'Sailor',
    sourceKind: 'advancement',
    sourceId: 'tier-2:new-experience',
    appliedAtLevel: 2,
  };
  managers.characterManager.replaceExperienceState([
    ...managers.characterManager.getExperienceState(),
    sailor,
  ]);
  managers.derivedDataManager.addRequest({
    id: 'request:tier-2:experience-bonus:1',
    sourceKind: 'advancement',
    sourceId: 'tier-2:experience-bonus',
    appliedAtLevel: 2,
    requestKind: 'experience-bonus',
    status: 'pending',
    targetDomain: 'experiences',
    resolution: null,
    chooseCount: 2,
    bonusAmount: 1,
  });

  let requests = managers.experiencesManager.getPendingExperienceBonusRequests();
  assert.equal(requests.length, 1);
  assert.equal(requests[0]?.canApply, false);
  assert.equal(managers.experiencesManager.resolveExperienceBonusRequest('request:tier-2:experience-bonus:1'), null);

  managers.experiencesManager.toggleExperienceBonusSelection('request:tier-2:experience-bonus:1', scout.id);
  requests = managers.experiencesManager.getPendingExperienceBonusRequests();
  assert.deepEqual(requests[0]?.selectedExperienceIds, [scout.id]);
  assert.equal(requests[0]?.canApply, false);

  managers.experiencesManager.toggleExperienceBonusSelection('request:tier-2:experience-bonus:1', courtier.id);
  const contribution = managers.experiencesManager.resolveExperienceBonusRequest('request:tier-2:experience-bonus:1');

  assert.deepEqual(contribution, {
    id: 'resolved:request:tier-2:experience-bonus:1',
    sourceKind: 'advancement',
    sourceId: 'request:tier-2:experience-bonus:1',
    appliedAtLevel: 2,
    target: 'resource.hope',
    targetDomain: 'experiences',
    requestKind: 'experience-bonus',
    selectedExperienceIds: [scout.id, courtier.id],
      ...addFixedAmount(1),
    duration: 'permanent',
  });
  assert.deepEqual(managers.experiencesManager.getPendingExperienceBonusRequests(), []);
  assert.deepEqual(managers.derivedDataManager.getPendingRequests(), []);
  assert.deepEqual(
    managers.experiencesManager.listExperiences().map((entry) => ({
      id: entry.id,
      name: entry.name,
      sourceKind: entry.sourceKind,
      sourceId: entry.sourceId,
    })),
    [{
      id: 'scout',
      name: 'Scout',
      sourceKind: 'starting',
      sourceId: 'starting:experience:1',
    }, {
      id: 'courtier',
      name: 'Courtier',
      sourceKind: 'starting',
      sourceId: 'starting:experience:2',
    }, {
      id: 'sailor',
      name: 'Sailor',
      sourceKind: 'advancement',
      sourceId: 'tier-2:new-experience',
    }],
  );
  assert.equal(managers.experiencesManager.getExperienceModifierBreakdown(scout.id).total, 3);
  assert.equal(managers.experiencesManager.getExperienceModifierBreakdown(courtier.id).total, 3);
  assert.equal(managers.experiencesManager.getExperienceModifierBreakdown(sailor.id).total, 2);
  assert.deepEqual(
    managers.experiencesManager.getExperienceModifierBreakdown(sailor.id).contributions.map((entry) => entry.id),
    [],
  );
});

test('experiences manager rolls back shared experience-bonus contribution when source is removed', () => {
  const managers = createManagers();

  const scout = managers.experiencesManager.createExperience({ name: 'Scout' });
  const courtier = managers.experiencesManager.createExperience({ name: 'Courtier' });
  managers.levelingManager.setLevel(2, EXPERIENCE_BONUS_TIERS);
  managers.levelingManager.setOptionBoxSelected(
    EXPERIENCE_BONUS_TIERS,
    EXPERIENCE_BONUS_TIER,
    EXPERIENCE_BONUS_OPTION,
    'tier-2:experience-bonus:1',
    true,
  );

  const request = managers.experiencesManager.getPendingExperienceBonusRequests()[0];
  assert.ok(request);
  managers.experiencesManager.toggleExperienceBonusSelection(request.request.id, scout.id);
  managers.experiencesManager.toggleExperienceBonusSelection(request.request.id, courtier.id);
  assert.ok(managers.experiencesManager.resolveExperienceBonusRequest(request.request.id));
  assert.equal(managers.experiencesManager.getExperienceModifierBreakdown(scout.id).total, 3);

  managers.levelingManager.setOptionBoxSelected(
    EXPERIENCE_BONUS_TIERS,
    EXPERIENCE_BONUS_TIER,
    EXPERIENCE_BONUS_OPTION,
    'tier-2:experience-bonus:1',
    false,
  );

  assert.deepEqual(
    managers.derivedDataManager
      .getSnapshot()
      .contributions
      .filter((entry) => entry.sourceId === request.request.id),
    [],
  );
  assert.equal(managers.experiencesManager.getExperienceModifierBreakdown(scout.id).total, 2);
  assert.equal(managers.experiencesManager.getExperienceModifierBreakdown(courtier.id).total, 2);
});

test('experiences manager counters track added and allowed experiences plus experience requests', () => {
  const managers = createManagers();

  assert.deepEqual(managers.experiencesManager.getCounters(), {
    addedCount: 0,
    allowedCount: 2,
    remainingAllowed: 2,
    pendingRequests: 0,
  });

  const firstExperience = managers.experiencesManager.createExperience({ name: 'Scout' });
  managers.experiencesManager.createExperience({ name: 'Courtier' });
  managers.derivedDataManager.addRequest({
    id: 'request:experiences:1',
    sourceKind: 'advancement',
    sourceId: 'tier-2:experience:1',
    appliedAtLevel: 2,
    requestKind: 'new-experience',
    status: 'pending',
    targetDomain: 'experiences',
    resolution: null,
  });
  managers.derivedDataManager.addRequest({
    id: 'request:traits:1',
    sourceKind: 'advancement',
    sourceId: 'tier-2:trait-bonuses:1',
    appliedAtLevel: 2,
    requestKind: 'trait-bonuses',
    status: 'pending',
    targetDomain: 'traits',
    resolution: null,
  });

  assert.deepEqual(managers.experiencesManager.getCounters(), {
    addedCount: 2,
    allowedCount: 3,
    remainingAllowed: 1,
    pendingRequests: 1,
  });

  assert.equal(managers.experiencesManager.deleteExperience(firstExperience.id), true);
  assert.deepEqual(managers.experiencesManager.getCounters(), {
    addedCount: 1,
    allowedCount: 3,
    remainingAllowed: 2,
    pendingRequests: 1,
  });

  managers.experiencesManager.deleteExperience('courtier');
  assert.deepEqual(managers.experiencesManager.getCounters(), {
    addedCount: 0,
    allowedCount: 3,
    remainingAllowed: 3,
    pendingRequests: 1,
  });
});

test('experiences manager lists and resolves pending new-experience requests', () => {
  const managers = createManagers();

  managers.characterManager.replaceAdvancementState({
    ...managers.characterManager.getAdvancementState(),
    level: 5,
  });
  managers.derivedDataManager.addRequest({
    id: 'request:experience:later',
    sourceKind: 'leveling',
    sourceId: 'level:5:tier-achievement:new-experience:1',
    appliedAtLevel: 5,
    requestKind: 'new-experience',
    status: 'pending',
    targetDomain: 'experiences',
    resolution: null,
  });
  managers.derivedDataManager.addRequest({
    id: 'request:experience:first',
    sourceKind: 'leveling',
    sourceId: 'level:2:tier-achievement:new-experience:1',
    appliedAtLevel: 2,
    requestKind: 'new-experience',
    status: 'pending',
    targetDomain: 'experiences',
    resolution: null,
  });
  managers.derivedDataManager.addRequest({
    id: 'request:experience-bonus:1',
    sourceKind: 'advancement',
    sourceId: 'tier-2:experience-bonus:1',
    appliedAtLevel: 2,
    requestKind: 'experience-bonus',
    status: 'pending',
    targetDomain: 'experiences',
    resolution: null,
  });

  assert.deepEqual(
    managers.experiencesManager.getPendingNewExperienceRequests().map((request) => request.id),
    ['request:experience:first', 'request:experience:later'],
  );

  const resolvedExperience = managers.experiencesManager.resolveNewExperienceRequest(
    'request:experience:first',
    { name: 'Renowned Duelist', description: 'Known for dramatic challenges.' },
  );

  assert.deepEqual(resolvedExperience, {
    id: 'renowned-duelist',
    name: 'Renowned Duelist',
    description: 'Known for dramatic challenges.',
    sourceKind: 'leveling',
    sourceId: 'level:2:tier-achievement:new-experience:1',
    requestId: 'request:experience:first',
    appliedAtLevel: 2,
  });
  assert.deepEqual(
    managers.derivedDataManager.getPendingRequests().map((request) => request.id),
    ['request:experience:later', 'request:experience-bonus:1'],
  );
  assert.deepEqual(managers.experiencesManager.getCounters(), {
    addedCount: 1,
    allowedCount: 4,
    remainingAllowed: 3,
    pendingRequests: 2,
  });
  assert.equal(
    managers.experiencesManager.resolveNewExperienceRequest('request:experience:first', { name: 'Duplicate' }),
    null,
  );
});

test('experiences manager reconciles request-linked experiences after level rollback', () => {
  const managers = createManagers();

  managers.levelingManager.setLevel(2, TIERS);

  const request = managers.experiencesManager.getPendingNewExperienceRequests()[0];
  assert.ok(request);

  managers.experiencesManager.resolveNewExperienceRequest(request.id, { name: 'Battlefield Surgeon' });
  assert.deepEqual(
    managers.experiencesManager.listExperiences().map((entry) => ({
      name: entry.name,
      sourceKind: entry.sourceKind,
      sourceId: entry.sourceId,
      requestId: entry.requestId,
      appliedAtLevel: entry.appliedAtLevel,
    })),
    [{
      name: 'Battlefield Surgeon',
      sourceKind: 'leveling',
      sourceId: 'level:2:tier-achievement:new-experience:1',
      requestId: request.id,
      appliedAtLevel: 2,
    }],
  );

  managers.levelingManager.setLevel(1, TIERS);

  assert.deepEqual(managers.experiencesManager.listExperiences(), []);
  assert.deepEqual(managers.experiencesManager.getPendingNewExperienceRequests(), []);
});

test('traits manager exposes base trait queries, breakdown data, and base trait writes', () => {
  const managers = createManagers();

  assert.deepEqual(managers.traitsManager.getBaseTraits(), {
    agility: 0,
    strength: 0,
    finesse: 0,
    instinct: 0,
    presence: 0,
    knowledge: 0,
  });

  const updatedTraits = managers.traitsManager.setBaseTrait('agility', 2.8);
  assert.equal(updatedTraits.agility, 2);

  managers.derivedDataManager.addContribution({
    id: 'leveling:agility',
    sourceKind: 'leveling',
    sourceId: 'request:tier-2:trait-bonuses:1',
    target: 'trait.agility',
      ...addFixedAmount(1),
    duration: 'permanent',
  });
  managers.derivedDataManager.addContribution({
    id: 'equipment:agility',
    sourceKind: 'equipment',
    sourceId: 'boots:swift',
    target: 'trait.agility',
      ...addFixedAmount(2),
    duration: 'until_removed',
  });

  assert.deepEqual(managers.traitsManager.getTraitBreakdown('agility'), {
    traitId: 'agility',
    base: 2,
    leveling: 1,
    external: 2,
    total: 5,
    contributions: [
      {
        id: 'leveling:agility',
        sourceKind: 'leveling',
        sourceId: 'request:tier-2:trait-bonuses:1',
        target: 'trait.agility',
      ...addFixedAmount(1),
        duration: 'permanent',
      },
      {
        id: 'equipment:agility',
        sourceKind: 'equipment',
        sourceId: 'boots:swift',
        target: 'trait.agility',
      ...addFixedAmount(2),
        duration: 'until_removed',
      },
    ],
    levelingContributions: [
      {
        id: 'leveling:agility',
        sourceKind: 'leveling',
        sourceId: 'request:tier-2:trait-bonuses:1',
        target: 'trait.agility',
      ...addFixedAmount(1),
        duration: 'permanent',
      },
    ],
    externalContributions: [
      {
        id: 'equipment:agility',
        sourceKind: 'equipment',
        sourceId: 'boots:swift',
        target: 'trait.agility',
      ...addFixedAmount(2),
        duration: 'until_removed',
      },
    ],
  });
});

test('custom content manager creates slug ids, allows duplicate names, updates, inspects deletes, and cleans supported references', () => {
  const managers = createAppManagers();
  const weaponEnhancements = managers.customContentManager.createEquipmentEnhancementsFromEditors('weapon', [
    {
      enabled: true,
      target: 'combat.attack_roll',
      operation: 'add',
      amount: fixedAmount(1),
      duration: 'while_equipped',
    },
    {
      enabled: true,
      target: 'combat.damage',
      operation: 'add',
      amount: fixedAmount(2),
      duration: 'while_equipped',
    },
  ]);
  const armorEnhancements = managers.customContentManager.createEquipmentEnhancementsFromEditor('armor', {
    enabled: true,
    target: 'combat.armor_score',
    operation: 'add',
    amount: fixedAmount(2),
    duration: 'while_equipped',
  });
  const itemEnhancements = managers.customContentManager.createEquipmentEnhancementsFromEditor('item', {
    enabled: true,
    target: 'resource.hope',
    operation: 'add',
    amount: fixedAmount(1),
    duration: 'while_carried',
  });

  const createdWeapon = managers.customContentManager.createCustomWeapon({
    name: 'Stormglass Blade',
    description: 'Gifted by the table GM.',
    slot: 'primary',
    traitId: 'finesse',
    range: 'melee',
    damage: {
      die: 'd8',
      type: 'physical',
    },
    burden: 'one-handed',
    tier: 1,
    enhancements: weaponEnhancements,
  });
  const duplicateNamedWeapon = managers.customContentManager.createCustomWeapon({
    name: 'Stormglass Blade',
    slot: 'primary',
    traitId: 'strength',
    range: 'melee',
    damage: {
      die: 'd10+1',
      type: 'physical',
    },
    burden: 'two-handed',
    tier: 1,
  });
  const createdArmor = managers.customContentManager.createCustomArmor({
    name: 'Mistmail',
    description: 'Keeps its shimmer in moonlight.',
    armorScore: 2,
    armorSlots: 2,
    tier: 1,
    baseThresholds: {
      minor: 0,
      major: 4,
      severe: 9,
    },
    enhancements: armorEnhancements,
  });
  const duplicateNamedArmor = managers.customContentManager.createCustomArmor({
    name: 'Mistmail',
    armorScore: 3,
    armorSlots: 3,
    tier: 1,
    baseThresholds: {
      minor: 0,
      major: 5,
      severe: 10,
    },
  });
  const createdItem = managers.customContentManager.createCustomItem({
    name: 'Moonlit Tonic',
    itemType: 'consumable',
    description: 'Recover a little hope.',
    enhancements: itemEnhancements,
  });
  const createdEffect = managers.customContentManager.createCustomEffectFromEditor({
    name: 'Moonlit Tonic',
    description: 'Use this only while the potion is active.',
    enhancements: [{
      enabled: true,
      target: 'trait.agility',
      operation: 'add',
      amount: fixedAmount(1),
      duration: 'permanent',
    }],
  });
  const sharedEnhancementModel = managers.customContentManager.getSharedEnhancementEditorModel(createdEffect.id);
  const effectEditorModel = managers.customContentManager.getCustomEffectEditorModel(createdEffect.id);
  const weaponEditorModel = managers.customContentManager.getCustomWeaponEditorModel(createdWeapon.id);
  const armorEditorModel = managers.customContentManager.getCustomArmorEditorModel(createdArmor.id);
  const itemEditorModel = managers.customContentManager.getCustomItemEditorModel(createdItem.id);
  const normalizedEffectInput = managers.derivedDataManager.getContributionInputsForActiveEquipmentEnhancement(
    'effect',
    createdEffect.enhancements?.[0] ?? null,
  )[0];
  const normalizedWeaponEnhancementInput = managers.derivedDataManager.toEquipmentEnhancementInput(
    'weapon',
    createdWeapon.enhancements?.[0] ?? null,
  );

  assert.equal(createdWeapon.id, 'custom-stormglass-blade');
  assert.equal(duplicateNamedWeapon.id, 'custom-stormglass-blade-2');
  assert.equal(createdArmor.id, 'custom-mistmail');
  assert.equal(duplicateNamedArmor.id, 'custom-mistmail-2');
  assert.equal(createdItem.id, 'custom-moonlit-tonic');
  assert.equal(createdEffect.sourceKind, 'custom-content');
  assert.equal(createdEffect.sourceId, createdEffect.id);
  assert.equal(createdEffect.name, 'Moonlit Tonic');
  assert.equal(createdEffect.id, 'custom-moonlit-tonic-2');
  assert.equal(createdWeapon.description, 'Gifted by the table GM.');
  assert.equal(createdArmor.description, 'Keeps its shimmer in moonlight.');
  assert.equal(createdItem.text, 'Recover a little hope.');
  assert.equal(createdEffect.description, 'Use this only while the potion is active.');
  assert.equal(duplicateNamedWeapon.name, createdWeapon.name);
  assert.equal(duplicateNamedArmor.name, createdArmor.name);
  assert.equal(sharedEnhancementModel.mode, 'edit');
  assert.equal(sharedEnhancementModel.values.target, 'trait.agility');
  assert.equal(sharedEnhancementModel.values.value, '1');
  assert.equal(sharedEnhancementModel.values.duration, 'permanent');
  assert.deepEqual(normalizedEffectInput, {
    target: 'trait.agility',
      ...addFixedAmount(1),
    duration: 'permanent',
  });
  assert.ok(sharedEnhancementModel.fields.targetOptions.some((option) => option.value === 'trait.agility'));
  assert.ok(sharedEnhancementModel.fields.durationOptions.some((option) => option.value === 'permanent'));
  assert.equal(effectEditorModel.effects.length, 1);
  assert.equal(effectEditorModel.effects[0]?.mode, 'edit');
  assert.equal(effectEditorModel.effects[0]?.recordId, createdEffect.id);
  assert.equal(effectEditorModel.effects[0]?.values.name, 'Moonlit Tonic');
  assert.equal(effectEditorModel.effects[0]?.values.description, 'Use this only while the potion is active.');
  assert.deepEqual(effectEditorModel.effects[0]?.enhancements, [sharedEnhancementModel]);
  assert.equal(weaponEditorModel.enhancements.length, 2);
  assert.equal(weaponEditorModel.enhancements[0]?.values.enabled, true);
  assert.equal(weaponEditorModel.enhancements[0]?.values.target, 'combat.attack_roll');
  assert.equal(weaponEditorModel.enhancements[0]?.values.value, '1');
  assert.equal(weaponEditorModel.enhancements[0]?.values.duration, 'while_equipped');
  assert.equal(weaponEditorModel.enhancements[1]?.values.enabled, true);
  assert.equal(weaponEditorModel.enhancements[1]?.values.target, 'combat.damage');
  assert.equal(weaponEditorModel.enhancements[1]?.values.value, '2');
  assert.equal(weaponEditorModel.enhancements[1]?.values.duration, 'while_equipped');
  assert.deepEqual(normalizedWeaponEnhancementInput, {
    enabled: true,
    target: 'combat.attack_roll',
    operation: 'add',
    amount: fixedAmount(1),
    duration: 'while_equipped',
  });
  assert.equal(armorEditorModel.enhancements[0]?.values.target, 'combat.armor_score');
  assert.equal(armorEditorModel.enhancements[0]?.values.value, '2');
  assert.equal(itemEditorModel.enhancements[0]?.values.target, 'resource.hope');
  assert.equal(itemEditorModel.enhancements[0]?.values.duration, 'while_carried');
  assert.ok(managers.derivedDataManager.getSupportedEnhancementTargets().includes('trait.agility'));
  assert.ok(managers.derivedDataManager.getSupportedContributionDurations().includes('permanent'));
  assert.deepEqual(managers.derivedDataManager.getSupportedEquipmentEnhancementDurations('weapon'), [
    'while_equipped',
    'permanent',
    'until_short_rest',
    'until_long_rest',
    'until_removed',
    'conditional',
  ]);
  assert.deepEqual(managers.derivedDataManager.getSupportedEquipmentEnhancementDurations('item'), [
    'while_carried',
    'permanent',
    'until_short_rest',
    'until_long_rest',
    'until_removed',
    'conditional',
  ]);
  assert.deepEqual(
    managers.customContentManager.createEquipmentEnhancementsFromEditor('weapon', {
      enabled: true,
      target: 'combat.attack_roll',
      operation: 'add',
      amount: fixedAmount(1),
      duration: 'while_equipped',
    }),
    managers.derivedDataManager.createEquipmentEnhancements('weapon', {
      enabled: true,
      target: 'combat.attack_roll',
      operation: 'add',
      amount: fixedAmount(1),
      duration: 'while_equipped',
    }),
  );

  assert.deepEqual(managers.customContentManager.getCustomRecordById(createdWeapon.id), {
    kind: 'weapon',
    record: createdWeapon,
  });
  assert.deepEqual(managers.customContentManager.getCustomRecordById(createdEffect.id), {
    kind: 'effect',
    record: createdEffect,
  });

  const updatedWeapon = managers.customContentManager.updateCustomWeapon(createdWeapon.id, {
    name: 'Stormglass Saber',
    slot: 'primary',
    traitId: 'finesse',
    range: 'close',
    damage: {
      die: 'd10',
      type: 'physical',
    },
    burden: 'one-handed',
    tier: 2,
  });

  assert.deepEqual(updatedWeapon, {
    ...createdWeapon,
    name: 'Stormglass Saber',
    range: 'close',
    damage: {
      die: 'd10',
      type: 'physical',
    },
    burden: 'one-handed',
    tier: 2,
  });

  const updatedEffect = managers.customContentManager.updateCustomEffectFromEditor(createdEffect.id, {
    name: 'Moonlit Tonic+',
    enhancements: [{
      enabled: true,
      target: 'trait.presence',
      operation: 'add',
      amount: fixedAmount(2),
      duration: 'until_long_rest',
    }],
  });

  assert.deepEqual(updatedEffect, {
    ...createdEffect,
    name: 'Moonlit Tonic+',
    sourceLabel: 'Moonlit Tonic+',
    enhancements: [{
      id: 'enhancement-1',
      duration: { kind: 'until_long_rest' },
      effects: [{
        type: 'modifier',
        target: 'trait.presence',
        operation: 'add',
        amount: fixedAmount(2),
      }],
    }],
  });

  assert.deepEqual(managers.characterManager.getCustomContent(), {
    weapons: [
      {
        ...createdWeapon,
        name: 'Stormglass Saber',
        range: 'close',
        damage: {
          die: 'd10',
          type: 'physical',
        },
        burden: 'one-handed',
        tier: 2,
      },
      duplicateNamedWeapon,
    ],
    armor: [createdArmor, duplicateNamedArmor],
    items: [createdItem],
    effects: [{
      ...createdEffect,
      name: 'Moonlit Tonic+',
      sourceLabel: 'Moonlit Tonic+',
      enhancements: [{
        id: 'enhancement-1',
        duration: { kind: 'until_long_rest' },
        effects: [{
          type: 'modifier',
          target: 'trait.presence',
          operation: 'add',
          amount: fixedAmount(2),
        }],
      }],
    }],
  });

  managers.characterManager.replaceEquipmentState({
    ...managers.characterManager.getEquipmentState(),
    availableWeaponIds: [createdWeapon.id, duplicateNamedWeapon.id],
    availableArmorIds: [createdArmor.id],
    availableItems: [{ itemId: createdItem.id, quantity: 2 }],
    equipped: {
      activeNonSlotWeaponIds: [],
      primaryWeaponId: createdWeapon.id,
      secondaryWeaponId: duplicateNamedWeapon.id,
      armorId: createdArmor.id,
    },
  });
  managers.characterManager.replaceDerivedDataRequests([
    {
      id: 'custom-effect-request',
      sourceKind: 'custom-content',
      sourceId: createdEffect.id,
      requestKind: 'custom-effect',
      status: 'pending',
      targetDomain: 'traits',
      resolution: null,
      target: 'trait.presence',
      ...addFixedAmount(2),
      duration: 'until_long_rest',
    },
  ]);
  managers.characterManager.replaceDerivedDataContributions([
    {
      id: 'custom-effect-contribution',
      sourceKind: 'custom-content',
      sourceId: createdEffect.id,
      sourceLabel: 'Moonlit Tonic+',
      target: 'trait.presence',
      ...addFixedAmount(2),
      duration: 'until_long_rest',
    },
  ]);

  assert.deepEqual(managers.customContentManager.inspectCustomRecordDelete(createdWeapon.id), {
    record: {
      kind: 'weapon',
      record: {
        ...createdWeapon,
        name: 'Stormglass Saber',
        range: 'close',
        damage: {
          die: 'd10',
          type: 'physical',
        },
        burden: 'one-handed',
        tier: 2,
      },
    },
    references: [
      { kind: 'equipment:available-weapon', count: 1 },
      { kind: 'equipment:equipped-primary-weapon', count: 1 },
    ],
  });
  assert.deepEqual(managers.customContentManager.inspectCustomRecordDelete(createdItem.id), {
    record: {
      kind: 'item',
      record: createdItem,
    },
    references: [
      { kind: 'equipment:available-item', count: 2 },
    ],
  });
  assert.deepEqual(managers.customContentManager.inspectCustomRecordDelete(createdEffect.id), {
    record: {
      kind: 'effect',
      record: {
        ...createdEffect,
        name: 'Moonlit Tonic+',
        sourceLabel: 'Moonlit Tonic+',
        enhancements: [{
          id: 'enhancement-1',
          duration: { kind: 'until_long_rest' },
          effects: [{
            type: 'modifier',
            target: 'trait.presence',
            operation: 'add',
            amount: fixedAmount(2),
          }],
        }],
      },
    },
    references: [
      { kind: 'derived-data:request', count: 1 },
      { kind: 'derived-data:contribution', count: 1 },
    ],
  });

  assert.equal(managers.customContentManager.deleteCustomRecord(createdArmor.id), true);
  assert.deepEqual(managers.characterManager.getEquipmentState(), {
    availableWeaponIds: [createdWeapon.id, duplicateNamedWeapon.id],
    availableArmorIds: [],
    availableItems: [{ itemId: createdItem.id, quantity: 2 }],
    equipped: {
      activeNonSlotWeaponIds: [],
      primaryWeaponId: createdWeapon.id,
      secondaryWeaponId: duplicateNamedWeapon.id,
    },
  });
  assert.equal(managers.customContentManager.getCustomRecordById(createdArmor.id), null);
  assert.deepEqual(managers.customContentManager.getCustomArmor(), [duplicateNamedArmor]);

  assert.equal(managers.customContentManager.deleteCustomRecord(createdEffect.id), true);
  assert.deepEqual(managers.characterManager.getDerivedDataRequests(), []);
  assert.deepEqual(
    managers.characterManager.getDerivedDataContributions().map((entry) => ({
      sourceKind: entry.sourceKind,
      sourceId: entry.sourceId,
      target: entry.target,
      amount: entry.amount,
    })),
    [
      {
        sourceKind: 'equipment',
        sourceId: createdWeapon.id,
        target: 'combat.attack_roll',
        amount: fixedAmount(1),
      },
      {
        sourceKind: 'equipment',
        sourceId: createdWeapon.id,
        target: 'combat.damage',
        amount: fixedAmount(2),
      },
      {
        sourceKind: 'equipment',
        sourceId: createdItem.id,
        target: 'resource.hope',
        amount: fixedAmount(1),
      },
    ],
  );

  assert.equal(managers.customContentManager.deleteCustomRecord(createdItem.id), true);
  assert.deepEqual(managers.characterManager.getEquipmentState(), {
    availableWeaponIds: [createdWeapon.id, duplicateNamedWeapon.id],
    availableArmorIds: [],
    availableItems: [],
    equipped: {
      activeNonSlotWeaponIds: [],
      primaryWeaponId: createdWeapon.id,
      secondaryWeaponId: duplicateNamedWeapon.id,
    },
  });
  assert.deepEqual(
    managers.characterManager.getDerivedDataContributions().map((entry) => ({
      sourceKind: entry.sourceKind,
      sourceId: entry.sourceId,
      target: entry.target,
      amount: entry.amount,
    })),
    [
      {
        sourceKind: 'equipment',
        sourceId: createdWeapon.id,
        target: 'combat.attack_roll',
        amount: fixedAmount(1),
      },
      {
        sourceKind: 'equipment',
        sourceId: createdWeapon.id,
        target: 'combat.damage',
        amount: fixedAmount(2),
      },
    ],
  );

  assert.equal(managers.customContentManager.deleteCustomRecord(createdWeapon.id), true);
  assert.deepEqual(managers.characterManager.getEquipmentState(), {
    availableWeaponIds: [duplicateNamedWeapon.id],
    availableArmorIds: [],
    availableItems: [],
    equipped: {
      activeNonSlotWeaponIds: [],
      secondaryWeaponId: duplicateNamedWeapon.id,
    },
  });
  assert.deepEqual(managers.characterManager.getDerivedDataContributions(), []);

  assert.equal(managers.customContentManager.deleteCustomRecord('missing-record'), false);
  assert.equal(managers.customContentManager.inspectCustomRecordDelete('missing-record'), null);
});

test('deleting custom effects removes linked derived data through the derived-data owner and emits cleanup events', () => {
  const managers = createAppManagers();
  const effect = managers.customContentManager.createCustomEffect({
    sourceLabel: 'Storm Blessing',
    sourceId: 'custom-effect:storm-blessing',
    enhancements: [{
      id: 'enhancement-1',
      duration: { kind: 'permanent' },
      effects: [{
        type: 'modifier',
        target: 'trait.agility',
        operation: 'add',
        amount: fixedAmount(1),
      }],
    }],
  });

  managers.derivedDataManager.addRequest({
    id: 'custom-effect-request',
    sourceKind: 'custom-content',
    sourceId: 'custom-effect:storm-blessing',
    requestKind: 'custom-effect',
    status: 'pending',
    targetDomain: 'traits',
    resolution: null,
  });
  managers.derivedDataManager.addContribution({
    id: 'custom-effect-contribution',
    sourceKind: 'custom-content',
    sourceId: effect.id,
    target: 'trait.agility',
      ...addFixedAmount(1),
    duration: 'permanent',
  });
  managers.derivedDataManager.addRequest({
    id: 'unrelated-request',
    sourceKind: 'custom-content',
    sourceId: 'other-effect',
    requestKind: 'custom-effect',
    status: 'pending',
    targetDomain: 'traits',
    resolution: null,
  });
  managers.derivedDataManager.addContribution({
    id: 'unrelated-contribution',
    sourceKind: 'custom-content',
    sourceId: 'other-effect',
    target: 'trait.strength',
      ...addFixedAmount(1),
    duration: 'permanent',
  });

  const requestEvents: number[] = [];
  const contributionEvents: number[] = [];
  managers.eventBus.on('derived-data:requests-changed', (state) => {
    requestEvents.push(state.requests.length);
  });
  managers.eventBus.on('derived-data:contributions-changed', (state) => {
    contributionEvents.push(state.contributions.length);
  });

  Object.assign(managers.characterManager, {
    replaceDerivedDataRequests: () => {
      throw new Error('Custom content must not replace derived-data requests directly.');
    },
    replaceDerivedDataContributions: () => {
      throw new Error('Custom content must not replace derived-data contributions directly.');
    },
  });

  assert.equal(managers.customContentManager.deleteCustomRecord(effect.id), true);
  assert.deepEqual(
    managers.characterManager.getDerivedDataRequests().map((entry) => entry.id),
    ['unrelated-request'],
  );
  assert.deepEqual(
    managers.characterManager.getDerivedDataContributions().map((entry) => entry.id),
    ['unrelated-contribution'],
  );
  assert.deepEqual(requestEvents, [1]);
  assert.deepEqual(contributionEvents, [1]);
});

test('custom content manager can work through the enhancement service interface alone', () => {
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });
  const enhancementService: EnhancementService = {
    getSupportedEnhancementTargets: () => ['trait.agility', 'combat.attack_roll'],
    getEnhancementTargetMetadata: () => [
      { target: 'trait.agility', operations: ['add', 'subtract'], amountKinds: ['fixed', 'dice'] },
      { target: 'combat.attack_roll', operations: ['add', 'subtract'], amountKinds: ['fixed', 'dice'] },
    ],
    getSupportedEnhancementDieSizes: () => [4, 6, 8, 10, 12, 20],
    getSupportedContributionDurations: () => ['permanent', 'until_removed'],
    getSupportedEquipmentEnhancementDurations: (kind) => kind === 'item' ? ['while_carried'] : kind === 'effect' ? ['permanent'] : ['while_equipped'],
    toContributionInput: () => ({
      target: 'trait.agility',
      operation: 'add',
      amount: fixedAmount(1),
      duration: 'permanent',
    }),
    toEquipmentEnhancementInput: (kind, enhancement) => ({
      enabled: Boolean(enhancement),
      target: 'combat.attack_roll',
      operation: 'add',
      amount: fixedAmount(1),
      duration: kind === 'item' ? 'while_carried' : 'while_equipped',
    }),
    normalizeContributionInput: (input) => ({
      target: input.target,
      operation: input.operation,
      amount: input.amount,
      duration: input.duration,
    }),
    getContributionInputsForActiveEquipmentEnhancement: () => [],
    routeEquipmentUseEnhancements: () => undefined,
    createEquipmentEnhancements: (kind, input) => (
      !input.enabled
        ? []
        : [{
          id: 'enhancement-1',
          duration: {
            kind: input.duration,
          },
          effects: [{
            type: 'modifier',
            target: kind === 'item' ? 'resource.hope' : kind === 'effect' ? 'trait.agility' : 'combat.attack_roll',
            operation: input.operation,
            amount: input.amount,
          }],
        }]
    ),
    normalizeEquipmentEnhancements: (_kind, enhancements) => (
      Array.isArray(enhancements) && enhancements.length > 0
        ? enhancements as ReturnType<EnhancementService['createEquipmentEnhancements']>
        : undefined
    ),
  };
  const customContentManager = new CustomContentManager({ characterManager, enhancementService });

  const effect = customContentManager.createCustomEffectFromEditor({
    name: 'Blessing',
    enhancements: [{
      enabled: true,
      target: 'trait.agility',
      operation: 'add',
      amount: fixedAmount(2),
      duration: 'permanent',
    }],
  });
  const weaponEnhancements = customContentManager.createEquipmentEnhancementsFromEditor('weapon', {
    enabled: true,
    target: 'combat.attack_roll',
    operation: 'add',
    amount: fixedAmount(1),
    duration: 'while_equipped',
  });
  const weapon = customContentManager.createCustomWeapon({
    name: 'Interface Blade',
    slot: 'primary',
    traitId: 'finesse',
    range: 'melee',
    damage: {
      die: 'd8',
      type: 'physical',
    },
    burden: 'one-handed',
    tier: 1,
    enhancements: weaponEnhancements,
  });

  assert.deepEqual(
    customContentManager.getSharedEnhancementEditorModel().fields.targetOptions.map((option) => option.value),
    ['trait.agility', 'combat.attack_roll'],
  );
  assert.equal(effect.sourceLabel, 'Blessing');
  assert.equal(effect.enhancements?.[0]?.duration.kind, 'permanent');
  assert.equal(effect.enhancements?.[0]?.effects[0]?.target, 'trait.agility');
  assert.equal(weapon.enhancements?.[0]?.duration.kind, 'while_equipped');
  assert.equal(weapon.enhancements?.[0]?.effects[0]?.target, 'combat.attack_roll');
});

test('derived data manager exposes one shared enhancement translation path for custom content and equipment consumers', () => {
  const managers = createAppManagers();
  const enhancement = managers.customContentManager.createEquipmentEnhancementsFromEditor('weapon', {
    enabled: true,
    target: 'combat.attack_roll',
    operation: 'add',
    amount: fixedAmount(2),
    duration: 'while_equipped',
  })[0];

  assert.ok(enhancement);
  assert.deepEqual(
    managers.derivedDataManager.getContributionInputsForActiveEquipmentEnhancement('weapon', enhancement),
    [{
      target: 'combat.attack_roll',
      ...addFixedAmount(2),
      duration: 'until_removed',
    }],
  );
  assert.deepEqual(
    managers.derivedDataManager.getContributionInputsForActiveEquipmentEnhancement('item', enhancement),
    [],
  );
});

test('derived data manager rejects legacy numeric pack effect values at the equipment translation boundary', () => {
  const managers = createAppManagers();
  const canonicalContributions = managers.derivedDataManager.createContributionsFromEnhancementRecords([{
    id: 'canonical-pack-boost',
    duration: { kind: 'while_equipped' },
    effects: [{
      type: 'modifier',
      target: 'combat.attack_roll',
      operation: 'add',
      amount: fixedAmount(1),
    }],
  }], {
    sourceKind: 'equipment',
    sourceId: 'canonical-pack-weapon',
  });
  const legacyContributions = managers.derivedDataManager.createContributionsFromEnhancementRecords([{
    id: 'legacy-pack-boost',
    duration: { kind: 'while_equipped' },
    effects: [{
      type: 'modifier',
      stat: 'attack_roll',
      value: 1,
    }],
  }], {
    sourceKind: 'equipment',
    sourceId: 'legacy-pack-weapon',
  });

  assert.deepEqual(canonicalContributions.map((entry) => ({
    sourceKind: entry.sourceKind,
    sourceId: entry.sourceId,
    target: entry.target,
    operation: entry.operation,
    amount: entry.amount,
    duration: entry.duration,
  })), [{
    sourceKind: 'equipment',
    sourceId: 'canonical-pack-weapon',
    target: 'combat.attack_roll',
    operation: 'add',
    amount: fixedAmount(1),
    duration: 'permanent',
  }]);
  assert.deepEqual(legacyContributions, []);
});

test('custom equipment and custom effects preserve canonical dice amounts through the shared enhancement boundary', () => {
  const managers = createAppManagers();
  const customWeapon = managers.customContentManager.createCustomWeapon({
    name: 'Sparkbrand Saber',
    slot: 'primary',
    traitId: 'finesse',
    range: 'melee',
    damage: {
      die: 'd8',
      type: 'magical',
    },
    burden: 'one-handed',
    tier: 1,
    enhancements: managers.customContentManager.createEquipmentEnhancementsFromEditor('weapon', {
      enabled: true,
      target: 'combat.damage',
      operation: 'add',
      amount: diceAmount(1, 6),
      duration: 'while_equipped',
    }),
  });
  const customEffect = managers.customContentManager.createCustomEffectFromEditor({
    name: 'Cleansing Chant',
    enhancements: [{
      enabled: true,
      target: 'resource.current_stress',
      operation: 'subtract',
      amount: diceAmount(1, 6),
      duration: 'until_long_rest',
    }],
  });

  managers.equipmentManager.setEquippedPrimaryWeapon(customWeapon.id);

  const equipmentContribution = managers.derivedDataManager.getSnapshot().contributions[0];
  const effectInput = managers.derivedDataManager.getContributionInputsForActiveEquipmentEnhancement(
    'effect',
    customEffect.enhancements?.[0] ?? null,
  )[0];

  assert.deepEqual(customWeapon.enhancements?.[0]?.effects[0], {
    type: 'modifier',
    target: 'combat.damage',
    operation: 'add',
    amount: diceAmount(1, 6),
  });
  assert.equal(customWeapon.damage.type, 'magical');
  assert.deepEqual(equipmentContribution, {
    id: `equipment:${customWeapon.id}:enhancement-1:1`,
    sourceKind: 'equipment',
    sourceId: customWeapon.id,
    sourceSystem: 'equipment-passive',
    equipmentId: customWeapon.id,
    enhancementId: 'enhancement-1',
    target: 'combat.damage',
    operation: 'add',
    amount: diceAmount(1, 6),
    duration: 'until_removed',
  });
  assert.deepEqual(effectInput, {
    target: 'resource.current_stress',
    operation: 'subtract',
    amount: diceAmount(1, 6),
    duration: 'until_long_rest',
  });
});

test('custom equipment can save non-passive durations without creating passive contributions', () => {
  const managers = createAppManagers();
  const customWeapon = managers.customContentManager.createCustomWeapon({
    name: 'Restbound Blade',
    slot: 'primary',
    traitId: 'finesse',
    range: 'melee',
    damage: {
      die: 'd8',
      type: 'physical',
    },
    burden: 'one-handed',
    tier: 1,
    enhancements: managers.customContentManager.createEquipmentEnhancementsFromEditor('weapon', {
      enabled: true,
      target: 'combat.attack_roll',
      operation: 'add',
      amount: fixedAmount(1),
      duration: 'until_long_rest',
    }),
  });

  assert.equal(customWeapon.enhancements?.[0]?.duration.kind, 'until_long_rest');
  assert.deepEqual(
    managers.derivedDataManager.getContributionInputsForActiveEquipmentEnhancement(
      'weapon',
      customWeapon.enhancements?.[0] ?? null,
    ),
    [],
  );

  managers.equipmentManager.setEquippedPrimaryWeapon(customWeapon.id);

  assert.deepEqual(managers.derivedDataManager.getSnapshot().contributions, []);
});

test('activated pack dice effects remain deferred and do not auto-apply as passive contributions', () => {
  const activePackData = {
    weapons: [],
    armors: [],
    items: [{
      id: 'bottled-lightning',
      name: 'Bottled Lightning',
      itemType: 'consumable',
      enhancements: [{
        id: 'lightning-burst',
        name: 'Lightning Burst',
        duration: { kind: 'while_carried' },
        trigger: { timing: 'activation', event: 'use_item' },
        effects: [{
          type: 'modifier',
          target: 'combat.damage',
          operation: 'add',
          amount: diceAmount(2, 6),
        }],
      }],
    }],
  };
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });
  const derivedDataManager = new DerivedDataManager({
    eventBus,
    characterManager,
    resolveActivePackData: () => activePackData,
  });
  const equipmentManager = new EquipmentManager({
    characterManager,
    derivedDataManager,
    enhancementService: derivedDataManager,
    resolveActivePackData: () => activePackData,
  });

  equipmentManager.addItemToAvailable('bottled-lightning', 1);

  assert.deepEqual(derivedDataManager.getSnapshot().contributions, []);
  assert.equal(equipmentManager.getEquipmentPlayActionInfo('bottled-lightning').canActivate, true);
});

test('runtime item use routes authored effects without resolving dice or applying runtime resources directly', () => {
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });
  const derivedDataManager = new TrackingDerivedDataManager({
    eventBus,
    characterManager,
    resolveActivePackData: readRuntimePack,
  });
  const classFeatureManager = new ClassFeatureManager({
    eventBus,
    characterManager,
    resolveActivePackData: readRuntimePack,
  });
  const diceResolutionManager = new DiceResolutionManager();
  const equipmentManager = new EquipmentManager({
    characterManager,
    derivedDataManager,
    enhancementService: derivedDataManager,
    classFeatureManager,
    diceResolutionManager,
    resolveActivePackData: readRuntimePack,
  });

  equipmentManager.addItemToAvailable('minor-health-potion', 2);
  classFeatureManager.updateProfileCounter('primary', 'markedHitPoints', 3);

  let rollCount = 0;
  equipmentManager.useItemInPlay({
    equipmentId: 'minor-health-potion',
    profileId: 'primary',
    rollDie: () => {
      rollCount += 1;
      return 2;
    },
  });

  assert.equal(rollCount, 0);
  assert.equal(classFeatureManager.getPrimaryProfilePlayState().markedHitPoints, 3);
  assert.deepEqual(equipmentManager.getEquipmentState().availableItems, [
    { itemId: 'minor-health-potion', quantity: 2 },
  ]);
  assert.deepEqual(diceResolutionManager.getPendingDiceResultRequest(), {
    id: 'runtime-dice-result:1',
    sourceKind: 'equipment:item',
    sourceId: 'minor-health-potion',
    actionLabel: 'Use Minor Health Potion',
    target: 'resource.current_hit_points',
    operation: 'add',
    diceAmount: diceAmount(1, 4),
    status: 'pending',
    displayText: 'Use Minor Health Potion: roll 1d4, then enter the d4 result.',
  });
  assert.equal(derivedDataManager.runtimeEquipmentUseInputs.length, 1);
  assert.deepEqual(derivedDataManager.runtimeEquipmentUseInputs[0], {
    kind: 'item',
    equipmentId: 'minor-health-potion',
    enhancements: [{
      id: 'minor-health-potion-effect',
      name: 'Effect',
      sourceText: 'Clear 1d4 HP.',
      effects: [{
        type: 'resource_change',
        target: 'resource.current_hit_points',
        operation: 'add',
        amount: diceAmount(1, 4),
      }],
    }],
  });
  assert.deepEqual(derivedDataManager.getSnapshot().contributions, []);
});

test('runtime item dice-result cancel preserves quantity and completion applies through Equipment owner', () => {
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });
  const derivedDataManager = new TrackingDerivedDataManager({
    eventBus,
    characterManager,
    resolveActivePackData: readRuntimePack,
  });
  const classFeatureManager = new ClassFeatureManager({
    eventBus,
    characterManager,
    resolveActivePackData: readRuntimePack,
  });
  const diceResolutionManager = new DiceResolutionManager();
  const equipmentManager = new EquipmentManager({
    characterManager,
    derivedDataManager,
    enhancementService: derivedDataManager,
    classFeatureManager,
    diceResolutionManager,
    resolveActivePackData: readRuntimePack,
  });

  equipmentManager.addItemToAvailable('minor-health-potion', 2);
  classFeatureManager.updateProfileCounter('primary', 'markedHitPoints', 5);

  equipmentManager.useItemInPlay('minor-health-potion');
  const canceled = diceResolutionManager.getPendingDiceResultRequest();
  assert.notEqual(canceled, null);
  diceResolutionManager.cancelDiceResultRequest(canceled?.id ?? '');

  assert.equal(diceResolutionManager.getPendingDiceResultRequest(), null);
  assert.equal(classFeatureManager.getPrimaryProfilePlayState().markedHitPoints, 5);
  assert.deepEqual(equipmentManager.getEquipmentState().availableItems, [
    { itemId: 'minor-health-potion', quantity: 2 },
  ]);

  equipmentManager.useItemInPlay('minor-health-potion');
  const request = diceResolutionManager.getPendingDiceResultRequest();
  assert.notEqual(request, null);
  equipmentManager.completeItemUseDiceResult(request?.id ?? '', 3);

  assert.equal(diceResolutionManager.getPendingDiceResultRequest(), null);
  assert.equal(classFeatureManager.getPrimaryProfilePlayState().markedHitPoints, 2);
  assert.deepEqual(equipmentManager.getEquipmentState().availableItems, [
    { itemId: 'minor-health-potion', quantity: 1 },
  ]);
});

test('runtime item use keeps quantity-zero rows visible until explicit removal', () => {
  const managers = createManagers();

  managers.equipmentManager.addItemToAvailable('minor-stamina-potion', 1);
  managers.classFeatureManager.updateProfileCounter('primary', 'markedStress', 3);

  managers.equipmentManager.useItemInPlay('minor-stamina-potion');
  const request = managers.diceResolutionManager.getPendingDiceResultRequest();
  assert.notEqual(request, null);
  managers.equipmentManager.completeItemUseDiceResult(request?.id ?? '', 2);

  assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().markedStress, 1);
  assert.deepEqual(managers.equipmentManager.getEquipmentState().availableItems, [
    { itemId: 'minor-stamina-potion', quantity: 0 },
  ]);
  assert.equal(managers.equipmentManager.getEquipmentPlayReadModel().items[0]?.canUse, false);

  managers.equipmentManager.removeItemInPlay('minor-stamina-potion');
  assert.deepEqual(managers.equipmentManager.getEquipmentState().availableItems, []);
});

test('custom content manager creates and edits pack-compatible weapon, armor, and item records', () => {
  const managers = createAppManagers();

  const weapon = managers.customContentManager.createCustomWeapon({
    name: 'Deepvault Pike',
    slot: 'secondary',
    traitId: 'strength',
    range: 'very_close',
    damage: {
      die: 'd6',
      type: 'physical',
    },
    burden: 'one-handed',
    tier: 2,
  });
  const armor = managers.customContentManager.createCustomArmor({
    name: 'Sunplate',
    armorScore: 5,
    armorSlots: 4,
    tier: 2,
    baseThresholds: {
      minor: 1,
      major: 8,
      severe: 16,
    },
  });
  const item = managers.customContentManager.createCustomItem({
    name: 'Bottled Dawn',
    itemType: 'loot',
    text: 'A warm glass vial filled with trapped sunrise.',
  });

  assert.deepEqual(weapon, {
    id: 'custom-deepvault-pike',
    name: 'Deepvault Pike',
    slot: 'secondary',
    traitId: 'strength',
    range: 'very_close',
    damage: {
      die: 'd6',
      type: 'physical',
    },
    burden: 'one-handed',
    tier: 2,
  });
  assert.deepEqual(armor, {
    id: 'custom-sunplate',
    name: 'Sunplate',
    armorScore: 5,
    armorSlots: 4,
    tier: 2,
    baseThresholds: {
      minor: 1,
      major: 8,
      severe: 16,
    },
  });
  assert.deepEqual(item, {
    id: 'custom-bottled-dawn',
    name: 'Bottled Dawn',
    itemType: 'loot',
    text: 'A warm glass vial filled with trapped sunrise.',
  });

  assert.deepEqual(
    managers.customContentManager.updateCustomWeapon(weapon.id, {
      ...weapon,
      name: 'Deepvault Lance',
      range: 'close',
    }),
    {
      ...weapon,
      name: 'Deepvault Lance',
      range: 'close',
    },
  );
  assert.deepEqual(
    managers.customContentManager.updateCustomArmor(armor.id, {
      ...armor,
      armorScore: 6,
      baseThresholds: {
        minor: 2,
        major: 9,
        severe: 17,
      },
    }),
    {
      ...armor,
      armorScore: 6,
      baseThresholds: {
        minor: 2,
        major: 9,
        severe: 17,
      },
    },
  );
  assert.deepEqual(
    managers.customContentManager.updateCustomItem(item.id, {
      ...item,
      text: 'A warm glass vial filled with trapped sunrise and a little luck.',
    }),
    {
      ...item,
      text: 'A warm glass vial filled with trapped sunrise and a little luck.',
    },
  );

  assert.deepEqual(managers.characterManager.getCustomContent(), {
    weapons: [{
      ...weapon,
      name: 'Deepvault Lance',
      range: 'close',
    }],
    armor: [{
      ...armor,
      armorScore: 6,
      baseThresholds: {
        minor: 2,
        major: 9,
        severe: 17,
      },
    }],
    items: [{
      ...item,
      text: 'A warm glass vial filled with trapped sunrise and a little luck.',
    }],
    effects: [],
  });
});

test('traits manager allows invalid intermediate base spreads while reporting validation feedback', () => {
  const managers = createManagers();

  managers.traitsManager.setBaseTrait('agility', 2);
  managers.traitsManager.setBaseTrait('strength', 2);
  managers.traitsManager.setBaseTrait('finesse', 2);

  assert.deepEqual(managers.traitsManager.getBaseTraits(), {
    agility: 2,
    strength: 2,
    finesse: 2,
    instinct: 0,
    presence: 0,
    knowledge: 0,
  });

  assert.deepEqual(managers.traitsManager.getBaseTraitValidation(), {
    isValid: false,
    currentValues: [0, 0, 2, 2, 2, 0].sort((left, right) => left - right),
    expectedValues: [-1, 0, 0, 1, 1, 2],
    message: 'Base spread must sort to -1, 0, 0, 1, 1, 2. Current values sort to 0, 0, 0, 2, 2, 2. You can keep editing until the spread is corrected.',
  });

  managers.traitsManager.setBaseTrait('strength', -1);
  managers.traitsManager.setBaseTrait('finesse', 1);
  managers.traitsManager.setBaseTrait('instinct', 1);

  assert.deepEqual(managers.traitsManager.getBaseTraitValidation(), {
    isValid: true,
    currentValues: [-1, 0, 0, 1, 1, 2],
    expectedValues: [-1, 0, 0, 1, 1, 2],
    message: 'Base spread is valid.',
  });
});

test('base trait edits stay isolated from class, heritage, advancement, and enhancement state', () => {
  const managers = createManagers();

  managers.classManager.setPrimaryClass('guardian');
  managers.classManager.setPrimarySubclass('stalwart');
  managers.heritageManager.setMixedAncestryEnabled(true);
  managers.heritageManager.setPrimaryAncestry('human');
  managers.heritageManager.setSecondaryAncestry('elf');
  managers.heritageManager.setSelectedAncestryFeature('primary', 'human.adaptable');
  managers.heritageManager.setSelectedAncestryFeature('secondary', 'elf.graceful');
  managers.heritageManager.setCommunity('wildborne');
  managers.levelingManager.setLevel(2, TIERS);
  managers.levelingManager.setOptionBoxSelected(TIERS, TIER, STRESS_OPTION, 'tier-2:stress-slots:1', true);

  const before = managers.characterManager.getSnapshot().document;
  managers.traitsManager.setBaseTrait('presence', 2);
  const after = managers.characterManager.getSnapshot().document;

  assert.equal(after.runtime.profiles.find((profile) => profile.id === 'primary')?.base.traits.presence, 2);
  assert.equal('traits' in after.build, false);
  assert.deepEqual(after.build.classState, before.build.classState);
  assert.deepEqual(after.build.heritage, before.build.heritage);
  assert.deepEqual(after.advancement, before.advancement);
  assert.deepEqual(after.enhancements, before.enhancements);
});

test('traits manager applies class suggestions from the current class context', () => {
  const managers = createManagers();

  managers.classManager.setPrimaryClass('guardian');
  managers.traitsManager.setBaseTrait('agility', 2);
  managers.traitsManager.setBaseTrait('strength', -1);

  assert.deepEqual(managers.traitsManager.getClassSuggestedTraits(), {
    agility: 0,
    strength: 2,
    finesse: -1,
    instinct: 1,
    presence: 0,
    knowledge: -1,
  });

  assert.deepEqual(managers.traitsManager.applyClassSuggestions(), {
    agility: 0,
    strength: 2,
    finesse: -1,
    instinct: 1,
    presence: 0,
    knowledge: -1,
  });
});

test('trait suggestion preview shows a compact single-line summary', () => {
  const managers = createManagers();
  const catalog = readTraitViewCatalog(readRuntimePack());

  managers.classManager.setPrimaryClass('guardian');

  assert.equal(getTraitSuggestionPreviewText(
    catalog.traits,
    managers.traitsManager.getClassSuggestedTraits(),
  ), 'Suggested: Agility +0, Strength +2, Finesse -1, Instinct +1, Presence +0, Knowledge -1');
});

test('incomplete class suggested traits stay optional and do not overwrite base traits', () => {
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });
  const derivedDataManager = new DerivedDataManager({ eventBus, characterManager });
  const traitsManager = new TraitsManager({
    characterManager,
    derivedDataManager,
    resolveSuggestedTraits: () => ({
      agility: 2,
      presence: 1,
    }),
  });

  characterManager.createNewCharacter('Partial Suggestion Test', {
    id: 'test-pack',
    name: 'Test Pack',
    version: '1.0.0',
    description: 'Test pack',
    source: {
      kind: 'file',
      label: 'test-pack.json',
    },
    counts: {},
  });

  assert.equal(traitsManager.getClassSuggestedTraits(), null);
  assert.deepEqual(traitsManager.applyClassSuggestions(), traitsManager.getBaseTraits());
});

test('trait contribution labels stay readable for requests and equipment sources', () => {
  assert.equal(formatTraitContributionSourceLabel({
    sourceKind: 'leveling',
    sourceId: 'request:tier-2:trait-bonuses:1',
  }), 'Leveling · Request Tier 2 Trait Bonuses 1');

  assert.equal(formatTraitContributionSourceLabel({
    sourceKind: 'equipment',
    sourceId: 'boots:swift',
  }), 'Equipment · Swift Boots');

  assert.equal(formatTraitContributionLine({
    id: 'equipment:agility',
    sourceKind: 'equipment',
    sourceId: 'boots:swift',
    target: 'trait.agility',
      ...addFixedAmount(2),
    duration: 'until_removed',
  }), '+2 Equipment · Swift Boots');

  assert.equal(formatTraitContributionProvenanceLine({
    id: 'leveling:agility',
    sourceKind: 'advancement',
    sourceId: 'request:tier-2:trait-bonuses:1',
    appliedAtLevel: 2,
    target: 'trait.agility',
      ...addFixedAmount(1),
    duration: 'permanent',
  }), '+1 from Level 2 advancement via Request Tier 2 Trait Bonuses 1');

  assert.equal(formatTraitContributionProvenanceLine({
    id: 'class:agility',
    sourceKind: 'class',
    sourceId: 'guardian:shielding',
    target: 'trait.agility',
      ...addFixedAmount(2),
    duration: 'permanent',
  }), '+2 from Class · Guardian Shielding');
});

test('trait row selection ignores embedded controls and still accepts row clicks', () => {
  const rowTarget = {
    closest: () => null,
  } as never;
  const buttonTarget = {
    closest: (selector: string) => (selector.includes('button') ? {} : null),
  } as never;

  assert.equal(shouldSelectTraitRowFromClickTarget(rowTarget), true);
  assert.equal(shouldSelectTraitRowFromClickTarget(buttonTarget), false);
  assert.equal(shouldSelectTraitRowFromClickTarget(null), true);
});

test('trait info panel content preserves detailed provenance lines', () => {
  const content = createTraitInfoPanelContent(
    {
      id: 'agility',
      name: 'Agility',
      description: 'Quick and sure.',
    },
    {
      base: 2,
      leveling: 1,
      external: 1,
      total: 4,
      contributions: [
        {
          id: 'leveling:agility',
          sourceKind: 'advancement',
          sourceId: 'request:tier-2:trait-bonuses:1',
          appliedAtLevel: 2,
          target: 'trait.agility',
      ...addFixedAmount(1),
          duration: 'permanent',
        },
        {
          id: 'equipment:agility',
          sourceKind: 'equipment',
          sourceId: 'boots:swift',
          target: 'trait.agility',
      ...addFixedAmount(1),
          duration: 'until_removed',
        },
      ],
      levelingContributions: [
        {
          id: 'leveling:agility',
          sourceKind: 'advancement',
          sourceId: 'request:tier-2:trait-bonuses:1',
          appliedAtLevel: 2,
          target: 'trait.agility',
      ...addFixedAmount(1),
          duration: 'permanent',
        },
      ],
      externalContributions: [
        {
          id: 'equipment:agility',
          sourceKind: 'equipment',
          sourceId: 'boots:swift',
          target: 'trait.agility',
      ...addFixedAmount(1),
          duration: 'until_removed',
        },
      ],
    },
  );

  assert.equal(content.title, 'Agility');
  assert.equal(content.subtitle, 'Trait breakdown');
  assert.deepEqual(content.lines, [
    'Base value: 2',
    '+1 from Level 2 advancement via Request Tier 2 Trait Bonuses 1',
    '+1 from Equipment · Swift Boots',
    'Total: 4',
  ]);
});

test('trait info panel content shows a base-only message when nothing else contributes', () => {
  const content = createTraitInfoPanelContent(
    {
      id: 'knowledge',
      name: 'Knowledge',
      description: 'Quick and sure.',
    },
    {
      base: 1,
      leveling: 0,
      external: 0,
      total: 1,
      contributions: [],
      levelingContributions: [],
      externalContributions: [],
    },
  );

  assert.deepEqual(content.lines, [
    'Base value: 1',
    'Only the base value is contributing.',
    'Total: 1',
  ]);
});

test('class suggestions overwrite only base traits and leave derived contributions alone', () => {
  const managers = createManagers();

  managers.classManager.setPrimaryClass('bard');
  managers.traitsManager.setBaseTrait('presence', -1);
  managers.derivedDataManager.addContribution({
    id: 'leveling:presence',
    sourceKind: 'leveling',
    sourceId: 'request:tier-2:trait-bonuses:1',
    target: 'trait.presence',
      ...addFixedAmount(1),
    duration: 'permanent',
  });
  managers.derivedDataManager.addContribution({
    id: 'equipment:presence',
    sourceKind: 'equipment',
    sourceId: 'cloak:commanding',
    target: 'trait.presence',
      ...addFixedAmount(2),
    duration: 'until_removed',
  });

  assert.deepEqual(managers.traitsManager.applyClassSuggestions(), {
    agility: 0,
    strength: -1,
    finesse: 1,
    instinct: 0,
    presence: 2,
    knowledge: 1,
  });
  assert.deepEqual(managers.traitsManager.getTraitBreakdown('presence'), {
    traitId: 'presence',
    base: 2,
    leveling: 1,
    external: 2,
    total: 5,
    contributions: [
      {
        id: 'leveling:presence',
        sourceKind: 'leveling',
        sourceId: 'request:tier-2:trait-bonuses:1',
        target: 'trait.presence',
      ...addFixedAmount(1),
        duration: 'permanent',
      },
      {
        id: 'equipment:presence',
        sourceKind: 'equipment',
        sourceId: 'cloak:commanding',
        target: 'trait.presence',
      ...addFixedAmount(2),
        duration: 'until_removed',
      },
    ],
    levelingContributions: [
      {
        id: 'leveling:presence',
        sourceKind: 'leveling',
        sourceId: 'request:tier-2:trait-bonuses:1',
        target: 'trait.presence',
      ...addFixedAmount(1),
        duration: 'permanent',
      },
    ],
    externalContributions: [
      {
        id: 'equipment:presence',
        sourceKind: 'equipment',
        sourceId: 'cloak:commanding',
        target: 'trait.presence',
      ...addFixedAmount(2),
        duration: 'until_removed',
      },
    ],
  });
});

test('real app managers resolve class suggested traits from the active pack', async () => {
  const { restore } = installWindow();

  try {
    const managers = createAppManagers();
    await managers.packManager.loadPackFromFile(createRuntimePackFile());
    managers.settingsManager.createNewCharacter('Trait Suggestions');
    managers.classManager.setPrimaryClass('bard');

    assert.deepEqual(managers.traitsManager.applyClassSuggestions(), {
      agility: 0,
      strength: -1,
      finesse: 1,
      instinct: 0,
      presence: 2,
      knowledge: 1,
    });
  } finally {
    restore();
  }
});

test('traits manager resolves the active pending trait-bonus request into two trait contributions', () => {
  const managers = createManagers();

  managers.levelingManager.setLevel(2, TIERS);
  managers.levelingManager.setOptionBoxSelected(TIERS, TIER, TRAIT_OPTION, 'tier-2:trait-bonuses:1', true);

  const pendingRequests = managers.traitsManager.getPendingTraitBonusRequests();
  assert.equal(pendingRequests.length, 1);
  assert.equal(managers.traitsManager.getActiveTraitBonusRequest()?.id, 'request:tier-2:trait-bonuses:1');

  assert.deepEqual(managers.traitsManager.toggleTraitBonusSelection('agility'), ['agility']);
  assert.deepEqual(managers.traitsManager.toggleTraitBonusSelection('presence'), ['agility', 'presence']);
  assert.deepEqual(managers.traitsManager.toggleTraitBonusSelection('knowledge'), ['agility', 'presence']);

  const snapshot = managers.traitsManager.applyPendingTraitBonusRequest();

  assert.deepEqual(snapshot.requests.filter((request) => request.sourceKind === 'advancement'), []);
  assert.deepEqual(
    snapshot.contributions.filter((entry) => entry.sourceId === 'request:tier-2:trait-bonuses:1'),
    [
      {
        id: 'contrib:request:tier-2:trait-bonuses:1:agility',
        sourceKind: 'advancement',
        sourceId: 'request:tier-2:trait-bonuses:1',
        appliedAtLevel: 2,
        target: 'trait.agility',
      ...addFixedAmount(1),
        duration: 'permanent',
      },
      {
        id: 'contrib:request:tier-2:trait-bonuses:1:presence',
        sourceKind: 'advancement',
        sourceId: 'request:tier-2:trait-bonuses:1',
        appliedAtLevel: 2,
        target: 'trait.presence',
      ...addFixedAmount(1),
        duration: 'permanent',
      },
    ],
  );
  assert.equal(managers.traitsManager.getActiveTraitBonusRequest(), null);
});

test('traits manager resolves pending trait-bonus requests one at a time without mutating base traits', () => {
  const managers = createManagers();

  managers.levelingManager.setLevel(2, TIERS);
  managers.levelingManager.setOptionBoxSelected(TIERS, TIER, TRAIT_OPTION, 'tier-2:trait-bonuses:1', true);
  managers.levelingManager.setOptionBoxSelected(TIERS, TIER, TRAIT_OPTION, 'tier-2:trait-bonuses:2', true);

  assert.deepEqual(
    managers.traitsManager.getPendingTraitBonusRequests().map((request) => request.id),
    [
      'request:tier-2:trait-bonuses:1',
      'request:tier-2:trait-bonuses:2',
    ],
  );
  assert.equal(managers.traitsManager.getActiveTraitBonusRequest()?.id, 'request:tier-2:trait-bonuses:1');
  assert.deepEqual(managers.traitsManager.getActiveTraitBonusSelections(), []);

  assert.deepEqual(managers.traitsManager.toggleTraitBonusSelection('agility'), ['agility']);
  assert.deepEqual(managers.traitsManager.toggleTraitBonusSelection('presence'), ['agility', 'presence']);
  assert.deepEqual(managers.traitsManager.toggleTraitBonusSelection('knowledge'), ['agility', 'presence']);

  const baseTraitsBefore = managers.traitsManager.getBaseTraits();
  const firstSnapshot = managers.traitsManager.applyPendingTraitBonusRequest();

  assert.deepEqual(managers.traitsManager.getBaseTraits(), baseTraitsBefore);
  assert.deepEqual(
    firstSnapshot.requests
      .filter((request) => request.sourceKind === 'advancement')
      .map((request) => request.id),
    ['request:tier-2:trait-bonuses:2'],
  );
  assert.equal(managers.traitsManager.getActiveTraitBonusRequest()?.id, 'request:tier-2:trait-bonuses:2');
  assert.equal(managers.traitsManager.isTraitBonusTraitEligible('agility'), false);

  assert.deepEqual(managers.traitsManager.toggleTraitBonusSelection('agility'), []);
  assert.deepEqual(managers.traitsManager.toggleTraitBonusSelection('strength'), ['strength']);
  assert.deepEqual(managers.traitsManager.toggleTraitBonusSelection('knowledge'), ['strength', 'knowledge']);

  const secondSnapshot = managers.traitsManager.applyPendingTraitBonusRequest();

  assert.deepEqual(secondSnapshot.requests.filter((request) => request.sourceKind === 'advancement'), []);
  assert.deepEqual(
    secondSnapshot.contributions.filter((entry) => entry.sourceId.startsWith('request:tier-2:trait-bonuses:')),
    [
      {
        id: 'contrib:request:tier-2:trait-bonuses:1:agility',
        sourceKind: 'advancement',
        sourceId: 'request:tier-2:trait-bonuses:1',
        appliedAtLevel: 2,
        target: 'trait.agility',
      ...addFixedAmount(1),
        duration: 'permanent',
      },
      {
        id: 'contrib:request:tier-2:trait-bonuses:1:presence',
        sourceKind: 'advancement',
        sourceId: 'request:tier-2:trait-bonuses:1',
        appliedAtLevel: 2,
        target: 'trait.presence',
      ...addFixedAmount(1),
        duration: 'permanent',
      },
      {
        id: 'contrib:request:tier-2:trait-bonuses:2:strength',
        sourceKind: 'advancement',
        sourceId: 'request:tier-2:trait-bonuses:2',
        appliedAtLevel: 2,
        target: 'trait.strength',
      ...addFixedAmount(1),
        duration: 'permanent',
      },
      {
        id: 'contrib:request:tier-2:trait-bonuses:2:knowledge',
        sourceKind: 'advancement',
        sourceId: 'request:tier-2:trait-bonuses:2',
        appliedAtLevel: 2,
        target: 'trait.knowledge',
      ...addFixedAmount(1),
        duration: 'permanent',
      },
    ],
  );
  assert.equal(managers.traitsManager.getActiveTraitBonusRequest(), null);
});

test('traits manager keeps a trait eligible at level 5 until the second resolved bonus', () => {
  const managers = createManagers();

  managers.levelingManager.setLevel(5, TIERS);
  managers.levelingManager.setOptionBoxSelected(TIERS, TIER, TRAIT_OPTION, 'tier-2:trait-bonuses:1', true);
  managers.levelingManager.setOptionBoxSelected(TIERS, TIER, TRAIT_OPTION, 'tier-2:trait-bonuses:2', true);

  assert.deepEqual(
    managers.traitsManager.getPendingTraitBonusRequests().map((request) => request.id),
    [
      'request:tier-2:trait-bonuses:1',
      'request:tier-2:trait-bonuses:2',
    ],
  );
  assert.equal(managers.traitsManager.getActiveTraitBonusRequest()?.id, 'request:tier-2:trait-bonuses:1');

  assert.deepEqual(managers.traitsManager.toggleTraitBonusSelection('agility'), ['agility']);
  assert.deepEqual(managers.traitsManager.toggleTraitBonusSelection('presence'), ['agility', 'presence']);
  assert.deepEqual(managers.traitsManager.toggleTraitBonusSelection('knowledge'), ['agility', 'presence']);

  managers.traitsManager.applyPendingTraitBonusRequest();

  assert.equal(managers.traitsManager.getActiveTraitBonusRequest()?.id, 'request:tier-2:trait-bonuses:2');
  assert.equal(managers.traitsManager.isTraitBonusTraitEligible('agility'), true);
  assert.deepEqual(managers.traitsManager.toggleTraitBonusSelection('agility'), ['agility']);
  assert.deepEqual(managers.traitsManager.toggleTraitBonusSelection('knowledge'), ['agility', 'knowledge']);
});

test('traits manager blocks a trait after two resolved bonuses at level 5', () => {
  const managers = createManagers();

  managers.levelingManager.setLevel(5, TIERS);
  managers.levelingManager.setOptionBoxSelected(TIERS, TIER, TRAIT_OPTION, 'tier-2:trait-bonuses:1', true);
  managers.levelingManager.setOptionBoxSelected(TIERS, TIER, TRAIT_OPTION, 'tier-2:trait-bonuses:2', true);
  managers.levelingManager.setOptionBoxSelected(TIERS, TIER, TRAIT_OPTION, 'tier-2:trait-bonuses:3', true);

  assert.deepEqual(
    managers.traitsManager.getPendingTraitBonusRequests().map((request) => request.id),
    [
      'request:tier-2:trait-bonuses:1',
      'request:tier-2:trait-bonuses:2',
      'request:tier-2:trait-bonuses:3',
    ],
  );

  assert.deepEqual(managers.traitsManager.toggleTraitBonusSelection('agility'), ['agility']);
  assert.deepEqual(managers.traitsManager.toggleTraitBonusSelection('presence'), ['agility', 'presence']);
  managers.traitsManager.applyPendingTraitBonusRequest();

  assert.deepEqual(managers.traitsManager.toggleTraitBonusSelection('agility'), ['agility']);
  assert.deepEqual(managers.traitsManager.toggleTraitBonusSelection('knowledge'), ['agility', 'knowledge']);
  managers.traitsManager.applyPendingTraitBonusRequest();

  assert.equal(managers.traitsManager.getActiveTraitBonusRequest()?.id, 'request:tier-2:trait-bonuses:3');
  assert.equal(managers.traitsManager.isTraitBonusTraitEligible('agility'), false);
  assert.deepEqual(managers.traitsManager.toggleTraitBonusSelection('agility'), []);
});

test('readiness is based on primary class and primary subclass only', () => {
  const managers = createManagers();

  managers.characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'guardian',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: true,
      classId: 'seraph',
      subclassId: 'winged-host',
    },
  });

  assert.equal(managers.characterManager.hasPrimaryClassSelected(), true);
  assert.equal(managers.characterManager.hasPrimarySubclassSelected(), false);
  assert.equal(managers.characterManager.hasSelectedClassAndSubclass(), false);

  managers.characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'guardian',
      subclassId: 'stalwart',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: true,
      classId: 'seraph',
      subclassId: 'winged-host',
    },
  });

  assert.equal(managers.characterManager.hasPrimaryClassSelected(), true);
  assert.equal(managers.characterManager.hasPrimarySubclassSelected(), true);
  assert.equal(managers.characterManager.hasSelectedClassAndSubclass(), true);
});

test('class manager exposes first-pass primary queries and commands', () => {
  const managers = createManagers();

  managers.characterManager.createNewCharacter('Phase Three', {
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

  assert.equal(managers.classManager.isPrimaryClassComplete(), false);
  assert.equal(managers.classManager.hasSecondarySlot(), false);
  assert.equal(managers.classManager.getPendingMulticlassRequest(), null);

  managers.classManager.setPrimaryClass('guardian');
  assert.deepEqual(managers.classManager.getSnapshot().primary, {
    slot: 'primary',
    source: 'base',
    classId: 'guardian',
  });
  assert.equal(managers.classManager.isPrimaryClassComplete(), false);

  managers.classManager.setPrimarySubclass('stalwart');
  assert.equal(managers.classManager.isPrimaryClassComplete(), true);
  assert.equal(managers.characterManager.hasSelectedClassAndSubclass(), true);

  managers.classManager.setPrimarySubclass('   ');
  assert.equal(managers.classManager.isPrimaryClassComplete(), false);
  assert.equal(managers.classManager.getSnapshot().primary.subclassId, undefined);
});

test('changing the primary class clears primary subclass data and preserves the secondary slot', () => {
  const managers = createManagers();

  managers.characterManager.createNewCharacter('Phase Four Cleanup', {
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

  managers.derivedDataManager.addContribution({
    id: 'contrib:multiclass',
    sourceKind: 'advancement',
    sourceId: 'tier-2:multiclass',
    appliedAtLevel: 2,
    target: 'class.multiclass',
      ...addFixedAmount(1),
    duration: 'until_removed',
  });

  managers.characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'guardian',
      subclassId: 'stalwart',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: true,
      contributionId: 'contrib:multiclass',
      classId: 'seraph',
      subclassId: 'winged-host',
    },
  });

  managers.classManager.setPrimaryClass('wizard');

  assert.deepEqual(managers.classManager.getSnapshot(), {
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'wizard',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: true,
      contributionId: 'contrib:multiclass',
      classId: 'seraph',
      subclassId: 'winged-host',
    },
  });
  assert.equal(managers.characterManager.hasPrimaryClassSelected(), true);
  assert.equal(managers.characterManager.hasPrimarySubclassSelected(), false);
  assert.equal(managers.characterManager.hasSelectedClassAndSubclass(), false);
});

test('primary slot edits stay isolated from secondary slot state', () => {
  const managers = createManagers();

  managers.characterManager.createNewCharacter('Phase Four Isolation', {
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

  managers.derivedDataManager.addRequest({
    id: 'request:multiclass',
    sourceKind: 'advancement',
    sourceId: 'tier-2:multiclass',
    appliedAtLevel: 2,
    requestKind: 'multiclass',
    status: 'pending',
    targetDomain: 'class',
    resolution: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  });

  managers.characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'guardian',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: true,
      requestId: 'request:multiclass',
      classId: 'seraph',
      subclassId: 'winged-host',
    },
  });

  managers.classManager.setPrimarySubclass('stalwart');
  assert.deepEqual(managers.classManager.getSnapshot().secondary, {
    slot: 'secondary',
    source: 'multiclass',
    enabled: true,
    requestId: 'request:multiclass',
    classId: 'seraph',
    subclassId: 'winged-host',
  });

  managers.classManager.setPrimarySubclass('   ');
  assert.deepEqual(managers.classManager.getSnapshot().secondary, {
    slot: 'secondary',
    source: 'multiclass',
    enabled: true,
    requestId: 'request:multiclass',
    classId: 'seraph',
    subclassId: 'winged-host',
  });
  assert.deepEqual(managers.classManager.getSnapshot().primary, {
    slot: 'primary',
    source: 'base',
    classId: 'guardian',
  });
});

test('class manager links the pending multiclass request until the secondary slot becomes complete', () => {
  const managers = createManagers();

  managers.derivedDataManager.addRequest({
    id: 'request:multiclass',
    sourceKind: 'advancement',
    sourceId: 'tier-2:multiclass',
    appliedAtLevel: 2,
    requestKind: 'multiclass',
    status: 'pending',
    targetDomain: 'class',
    resolution: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  });

  assert.equal(managers.classManager.hasSecondarySlot(), true);
  assert.equal(managers.classManager.getPendingMulticlassRequest()?.id, 'request:multiclass');

  managers.classManager.setSecondaryClass('seraph');

  assert.deepEqual(managers.classManager.getSnapshot().secondary, {
    slot: 'secondary',
    source: 'multiclass',
    enabled: true,
    requestId: 'request:multiclass',
    classId: 'seraph',
  });

  managers.classManager.setSecondarySubclass('winged-host');

  assert.deepEqual(managers.classManager.getSnapshot().secondary, {
    slot: 'secondary',
    source: 'multiclass',
    enabled: true,
    contributionId: 'contrib:request:multiclass',
    classId: 'seraph',
    subclassId: 'winged-host',
  });
});

test('changing the secondary class clears secondary subclass progress after auto-resolution removes the old pending request link', () => {
  const managers = createManagers();

  managers.characterManager.createNewCharacter('Phase Five Cleanup', {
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

  managers.derivedDataManager.addRequest({
    id: 'request:multiclass',
    sourceKind: 'advancement',
    sourceId: 'tier-2:multiclass',
    appliedAtLevel: 2,
    requestKind: 'multiclass',
    status: 'pending',
    targetDomain: 'class',
    resolution: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  });

  managers.classManager.setSecondaryClass('seraph');
  managers.classManager.setSecondaryClass('warrior');

  assert.deepEqual(managers.classManager.getSnapshot().secondary, {
    slot: 'secondary',
    source: 'multiclass',
    enabled: true,
    requestId: 'request:multiclass',
    classId: 'warrior',
  });
});

test('secondary slot edits stay isolated from the primary slot while the multiclass request is pending', () => {
  const managers = createManagers();

  managers.characterManager.createNewCharacter('Phase Five Isolation', {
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

  managers.classManager.setPrimaryClass('guardian');
  managers.classManager.setPrimarySubclass('stalwart');
  managers.derivedDataManager.addRequest({
    id: 'request:multiclass',
    sourceKind: 'advancement',
    sourceId: 'tier-2:multiclass',
    appliedAtLevel: 2,
    requestKind: 'multiclass',
    status: 'pending',
    targetDomain: 'class',
    resolution: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  });

  managers.classManager.setSecondarySubclass('winged-host');

  assert.deepEqual(managers.classManager.getSnapshot().primary, {
    slot: 'primary',
    source: 'base',
    classId: 'guardian',
    subclassId: 'stalwart',
  });
  assert.deepEqual(managers.classManager.getSnapshot().secondary, {
    slot: 'secondary',
    source: 'multiclass',
    enabled: true,
    requestId: 'request:multiclass',
    subclassId: 'winged-host',
  });
});

test('multiclass auto-resolves only after both secondary class and subclass are selected and anchors the active contribution', () => {
  const managers = createManagers();

  managers.characterManager.createNewCharacter('Phase Three Resolve', {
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

  managers.derivedDataManager.addRequest({
    id: 'request:multiclass',
    sourceKind: 'advancement',
    sourceId: 'tier-2:multiclass',
    appliedAtLevel: 2,
    requestKind: 'multiclass',
    status: 'pending',
    targetDomain: 'class',
    resolution: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  });

  managers.classManager.beginMulticlassResolution('request:multiclass');
  managers.classManager.setSecondaryClass('seraph');

  assert.equal(managers.classManager.getPendingMulticlassRequest()?.id, 'request:multiclass');
  assert.equal(managers.classManager.getSnapshot().secondary.classId, 'seraph');
  assert.equal(managers.classManager.getSnapshot().secondary.subclassId, undefined);

  managers.classManager.setSecondarySubclass('winged-host');

  assert.equal(managers.classManager.getPendingMulticlassRequest(), null);
  assert.deepEqual(managers.classManager.getSnapshot().secondary, {
    slot: 'secondary',
    source: 'multiclass',
    enabled: true,
    contributionId: 'contrib:request:multiclass',
    classId: 'seraph',
    subclassId: 'winged-host',
  });
  assert.equal(
    managers.derivedDataManager.getPendingRequests().some((request) => request.id === 'request:multiclass'),
    false,
  );
  assert.deepEqual(managers.derivedDataManager.getContribution('contrib:request:multiclass'), {
    id: 'contrib:request:multiclass',
    sourceKind: 'advancement',
    sourceId: 'tier-2:multiclass',
    appliedAtLevel: 2,
    target: 'class.multiclass',
      ...addFixedAmount(1),
    duration: 'until_removed',
  });

  managers.classManager.clearSecondarySlot('manual-reset');
  assert.deepEqual(managers.classManager.getSnapshot().secondary, {
    slot: 'secondary',
    source: 'multiclass',
    enabled: false,
  });
});

test('multiclass stays pending until both secondary selections are valid', () => {
  const managers = createManagers();

  managers.characterManager.createNewCharacter('Phase Three Pending', {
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

  managers.derivedDataManager.addRequest({
    id: 'request:multiclass',
    sourceKind: 'advancement',
    sourceId: 'tier-2:multiclass',
    appliedAtLevel: 2,
    requestKind: 'multiclass',
    status: 'pending',
    targetDomain: 'class',
    resolution: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  });

  managers.classManager.beginMulticlassResolution('request:multiclass');
  managers.classManager.setSecondaryClass('seraph');

  assert.equal(managers.classManager.getPendingMulticlassRequest()?.id, 'request:multiclass');
  assert.equal(managers.derivedDataManager.getContribution('contrib:request:multiclass'), null);

  managers.classManager.setSecondarySubclass('');

  assert.equal(managers.classManager.getPendingMulticlassRequest()?.id, 'request:multiclass');
  assert.equal(managers.derivedDataManager.getContribution('contrib:request:multiclass'), null);
});

test('removing the pending multiclass request before resolution clears the in-progress secondary slot', () => {
  const managers = createManagers();

  managers.characterManager.createNewCharacter('Phase Six Pending Cleanup', {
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

  managers.derivedDataManager.addRequest({
    id: 'request:multiclass',
    sourceKind: 'advancement',
    sourceId: 'tier-2:multiclass',
    appliedAtLevel: 2,
    requestKind: 'multiclass',
    status: 'pending',
    targetDomain: 'class',
    resolution: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  });

  managers.classManager.setSecondaryClass('seraph');

  managers.derivedDataManager.removeRequest('request:multiclass');

  assert.deepEqual(managers.classManager.getSnapshot().secondary, {
    slot: 'secondary',
    source: 'multiclass',
    enabled: false,
  });
});

test('removing the active multiclass contribution clears the secondary slot and keeps the primary slot intact', () => {
  const managers = createManagers();

  managers.characterManager.createNewCharacter('Phase Six Rollback Cleanup', {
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

  managers.classManager.setPrimaryClass('guardian');
  managers.classManager.setPrimarySubclass('stalwart');
  managers.derivedDataManager.addRequest({
    id: 'request:multiclass',
    sourceKind: 'advancement',
    sourceId: 'tier-2:multiclass',
    appliedAtLevel: 2,
    requestKind: 'multiclass',
    status: 'pending',
    targetDomain: 'class',
    resolution: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  });

  managers.classManager.setSecondaryClass('seraph');
  managers.classManager.setSecondarySubclass('winged-host');

  managers.derivedDataManager.removeContribution('contrib:request:multiclass');

  assert.deepEqual(managers.classManager.getSnapshot(), {
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'guardian',
      subclassId: 'stalwart',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });
});

test('removing multiclass contributions by source clears the anchored secondary slot without disturbing the primary slot', () => {
  const managers = createManagers();

  managers.characterManager.createNewCharacter('Phase Six Source Rollback', {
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

  managers.classManager.setPrimaryClass('guardian');
  managers.classManager.setPrimarySubclass('stalwart');
  managers.derivedDataManager.addRequest({
    id: 'request:multiclass',
    sourceKind: 'advancement',
    sourceId: 'tier-2:multiclass',
    appliedAtLevel: 2,
    requestKind: 'multiclass',
    status: 'pending',
    targetDomain: 'class',
    resolution: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  });

  managers.classManager.setSecondaryClass('seraph');
  managers.classManager.setSecondarySubclass('winged-host');
  managers.classManager.resolveMulticlass('request:multiclass');

  managers.derivedDataManager.removeContributionsBySource('advancement', 'tier-2:multiclass');

  assert.deepEqual(managers.classManager.getSnapshot(), {
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'guardian',
      subclassId: 'stalwart',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });
});

test('preserves request and contribution identity through export and import', { concurrency: false }, async () => {
  const { restore } = installWindow();

  try {
    const exportedManagers = createManagers();

    exportedManagers.derivedDataManager.addContribution({
      id: 'contrib:rest-bonus',
      sourceKind: 'test',
      sourceId: 'feature:rest-bonus',
      appliedAtLevel: 3,
      target: 'resource.hope',
      ...addFixedAmount(2),
      duration: 'until_short_rest',
    });
    exportedManagers.derivedDataManager.addRequest({
      id: 'request:trait-choice',
      sourceKind: 'test',
      sourceId: 'feature:trait-choice',
      appliedAtLevel: 3,
      requestKind: 'trait-bonus',
      status: 'pending',
      targetDomain: 'trait',
      resolution: null,
      createdAt: '2026-01-01T00:00:00.000Z',
    });

    const exported = exportedManagers.characterManager.exportCurrentCharacter();
    const importedManagers = createManagers();

    await importedManagers.characterManager.importCharacterFromFile(createCharacterFile(exported.content));

    const document = getState(importedManagers);
    assert.deepEqual(document.enhancements.contributions, [{
      id: 'contrib:rest-bonus',
      sourceKind: 'test',
      sourceId: 'feature:rest-bonus',
      appliedAtLevel: 3,
      target: 'resource.hope',
      ...addFixedAmount(2),
      duration: 'until_short_rest',
    }]);
    assert.deepEqual(document.enhancements.requests, [{
      id: 'request:trait-choice',
      sourceKind: 'test',
      sourceId: 'feature:trait-choice',
      appliedAtLevel: 3,
      requestKind: 'trait-bonus',
      status: 'pending',
      targetDomain: 'trait',
      resolution: null,
      createdAt: '2026-01-01T00:00:00.000Z',
    }]);
    assert.equal(importedManagers.derivedDataManager.getEffectiveValue('resource.hope').effectiveValue, 2);
  } finally {
    restore();
  }
});

test('preserves heritage state through export and import', async () => {
  const managers = createManagers();

  managers.characterManager.replaceHeritageState({
    ancestryMode: 'mixed',
    primaryAncestryId: 'drakona',
    secondaryAncestryId: 'faerie',
    selectedAncestryFeatureIds: ['drakona.scales', 'faerie.wings'],
    communityId: 'ridgeborne',
  });

  const exported = managers.characterManager.exportCurrentCharacter();
  const importedManagers = createManagers();

  await importedManagers.characterManager.importCharacterFromFile(createCharacterFile(exported.content));

  assert.deepEqual(importedManagers.characterManager.getHeritageState(), {
    ancestryMode: 'mixed',
    primaryAncestryId: 'drakona',
    secondaryAncestryId: 'faerie',
    selectedAncestryFeatureIds: ['drakona.scales', 'faerie.wings'],
    communityId: 'ridgeborne',
  });
});

test('preserves trait state through export and import', async () => {
  const managers = createManagers();

  managers.characterManager.replaceTraitState({
    agility: 2,
    strength: -1,
    finesse: 1,
    instinct: 0,
    presence: 1,
    knowledge: -1,
  });

  const exported = managers.characterManager.exportCurrentCharacter();
  const importedManagers = createManagers();

  await importedManagers.characterManager.importCharacterFromFile(createCharacterFile(exported.content));

  assert.deepEqual(importedManagers.characterManager.getTraitState(), {
    agility: 2,
    strength: -1,
    finesse: 1,
    instinct: 0,
    presence: 1,
    knowledge: -1,
  });
});

test('preserves equipment state through export and import', async () => {
  const managers = createManagers();

  managers.characterManager.replaceEquipmentState({
    availableWeaponIds: ['battleaxe', 'shortsword'],
    availableArmorIds: ['chainmail-armor'],
    availableItems: [{ itemId: 'attune-potion', quantity: 2 }],
    equipped: {
      activeNonSlotWeaponIds: [],
      primaryWeaponId: 'battleaxe',
      secondaryWeaponId: 'shortsword',
      armorId: 'chainmail-armor',
    },
    startingItemSets: [{
      setKey: 'primaryClass:guardian:startingItems',
      classId: 'guardian',
      addedAt: '2026-01-02T00:00:00.000Z',
      entries: [
        { kind: 'weapon', equipmentId: 'battleaxe', quantity: 1 },
        { kind: 'armor', equipmentId: 'chainmail-armor', quantity: 1 },
        { kind: 'item', equipmentId: 'attune-potion', quantity: 2 },
      ],
    }],
  });

  const exported = managers.characterManager.exportCurrentCharacter();
  const importedManagers = createManagers();

  await importedManagers.characterManager.importCharacterFromFile(createCharacterFile(exported.content));

  assert.deepEqual(importedManagers.characterManager.getEquipmentState(), {
    availableWeaponIds: ['battleaxe', 'shortsword'],
    availableArmorIds: ['chainmail-armor'],
    availableItems: [{ itemId: 'attune-potion', quantity: 2 }],
    equipped: {
      activeNonSlotWeaponIds: [],
      primaryWeaponId: 'battleaxe',
      secondaryWeaponId: 'shortsword',
      armorId: 'chainmail-armor',
    },
    startingItemSets: [{
      setKey: 'primaryClass:guardian:startingItems',
      classId: 'guardian',
      addedAt: '2026-01-02T00:00:00.000Z',
      entries: [
        { kind: 'weapon', equipmentId: 'battleaxe', quantity: 1 },
        { kind: 'armor', equipmentId: 'chainmail-armor', quantity: 1 },
        { kind: 'item', equipmentId: 'attune-potion', quantity: 2 },
      ],
    }],
  });
});

test('runtime equipment read model exposes only acquired compact gear rows', () => {
  const managers = createManagers();

  managers.equipmentManager.addWeaponToAvailable('battleaxe');
  managers.equipmentManager.addWeaponToAvailable('light-frame-wheelchair');
  managers.equipmentManager.addArmorToAvailable('gambeson-armor');
  managers.equipmentManager.addItemToAvailable('minor-health-potion', 2);
  managers.equipmentManager.addItemToAvailable('torch', 1);
  managers.equipmentManager.equipWeaponInPlay('light-frame-wheelchair');
  managers.equipmentManager.equipArmorInPlay('gambeson-armor');

  const model = managers.equipmentManager.getEquipmentPlayReadModel();

  assert.deepEqual(model.weapons.map((entry) => entry.weaponId), ['battleaxe', 'light-frame-wheelchair']);
  assert.deepEqual(model.armors.map((entry) => entry.armorId), ['gambeson-armor']);
  assert.deepEqual(model.items.map((entry) => entry.itemId), ['minor-health-potion', 'torch']);
  assert.equal(model.weapons.some((entry) => entry.weaponId === 'shortsword'), false);
  assert.equal(model.armors.some((entry) => entry.armorId === 'chainmail-armor'), false);
  assert.equal(model.items.some((entry) => entry.itemId === 'stride-potion'), false);

  assert.deepEqual(
    model.weapons.map((entry) => ({
      weaponId: entry.weaponId,
      active: entry.active,
      activationDisabled: entry.activationDisabled,
      name: entry.name,
      slot: entry.slot,
      burden: entry.burden,
      traitRange: entry.traitRange,
      damage: entry.damage,
      canRemove: entry.canRemove,
    })),
    [
      {
        weaponId: 'battleaxe',
        active: false,
        activationDisabled: false,
        name: 'Battleaxe',
        slot: 'Primary',
        burden: 'Two Handed',
        traitRange: 'Strength / Melee',
        damage: 'd10+3 Physical',
        canRemove: true,
      },
      {
        weaponId: 'light-frame-wheelchair',
        active: true,
        activationDisabled: false,
        name: 'Light-Frame Wheelchair',
        slot: 'No slot',
        burden: 'One Handed',
        traitRange: 'Agility / Melee',
        damage: 'd8 Physical',
        canRemove: false,
      },
    ],
  );
  assert.deepEqual(
    model.armors.map((entry) => ({
      armorId: entry.armorId,
      active: entry.active,
      name: entry.name,
      thresholds: entry.thresholds,
      score: entry.score,
      canRemove: entry.canRemove,
    })),
    [{
      armorId: 'gambeson-armor',
      active: true,
      name: 'Gambeson Armor',
      thresholds: 'Minor 0 / Major 5 / Severe 11',
      score: '3',
      canRemove: false,
    }],
  );
  assert.deepEqual(
    model.items.map((entry) => ({
      itemId: entry.itemId,
      name: entry.name,
      quantity: entry.quantity,
      supportsUse: entry.supportsUse,
      canUse: entry.canUse,
      canRemove: entry.canRemove,
      canIncrementQuantity: entry.canIncrementQuantity,
      canDecrementQuantity: entry.canDecrementQuantity,
    })),
    [
      {
        itemId: 'minor-health-potion',
        name: 'Minor Health Potion',
        quantity: 2,
        supportsUse: true,
        canUse: true,
        canRemove: true,
        canIncrementQuantity: true,
        canDecrementQuantity: true,
      },
      {
        itemId: 'torch',
        name: 'Torch',
        quantity: 1,
        supportsUse: false,
        canUse: false,
        canRemove: true,
        canIncrementQuantity: true,
        canDecrementQuantity: true,
      },
    ],
  );
  assert.equal(model.weapons[1]?.featureSummary, readSourcePack().weapons.find(row=>row.id==='rapier')!.features[0].text);
  assert.ok((model.weapons[1]?.enhancementDetailLines.length ?? 0) > 0);
  assert.equal(model.items[0]?.featureSummary.length > 0, true);
  assert.equal(model.items[1]?.featureSummary, 'A torch included in the standard starting inventory.');
});

test('runtime weapon commands replace slots, block two-handed secondary activation, and track non-slot weapons', () => {
  const managers = createManagers();

  managers.equipmentManager.addWeaponToAvailable('broadsword');
  managers.equipmentManager.addWeaponToAvailable('battleaxe');
  managers.equipmentManager.addWeaponToAvailable('shortsword');
  managers.equipmentManager.addWeaponToAvailable('light-frame-wheelchair');
  managers.equipmentManager.addWeaponToAvailable('heavy-frame-wheelchair');

  managers.equipmentManager.equipWeaponInPlay('broadsword');
  managers.equipmentManager.equipWeaponInPlay('shortsword');
  assert.equal(managers.equipmentManager.getEquipmentState().equipped.primaryWeaponId, 'broadsword');
  assert.equal(managers.equipmentManager.getEquipmentState().equipped.secondaryWeaponId, 'shortsword');

  managers.equipmentManager.equipWeaponInPlay('light-frame-wheelchair');
  assert.equal(managers.equipmentManager.getEquipmentState().equipped.primaryWeaponId, 'broadsword');
  assert.equal(managers.equipmentManager.getEquipmentState().equipped.secondaryWeaponId, 'shortsword');
  assert.deepEqual(managers.equipmentManager.getEquipmentState().equipped.activeNonSlotWeaponIds, [
    'light-frame-wheelchair',
  ]);

  managers.equipmentManager.equipWeaponInPlay('battleaxe');
  assert.equal(managers.equipmentManager.getEquipmentState().equipped.primaryWeaponId, 'battleaxe');
  assert.equal(managers.equipmentManager.getEquipmentState().equipped.secondaryWeaponId, undefined);

  managers.equipmentManager.equipWeaponInPlay('shortsword');
  assert.equal(managers.equipmentManager.getEquipmentState().equipped.secondaryWeaponId, undefined);
  assert.deepEqual(
    managers.equipmentManager.getEquipmentPlayReadModel().weapons.find((entry) => entry.weaponId === 'shortsword'),
    {
      ...managers.equipmentManager.getEquipmentPlayReadModel().weapons.find((entry) => entry.weaponId === 'shortsword'),
      active: false,
      activationDisabled: true,
      activationDisabledReason: 'Cannot equip a secondary weapon while Battleaxe is a two-handed primary weapon.',
    },
  );

  managers.equipmentManager.unequipWeaponInPlay('battleaxe');
  managers.equipmentManager.equipWeaponInPlay('shortsword');
  assert.equal(managers.equipmentManager.getEquipmentState().equipped.primaryWeaponId, undefined);
  assert.equal(managers.equipmentManager.getEquipmentState().equipped.secondaryWeaponId, 'shortsword');

  managers.equipmentManager.unequipWeaponInPlay('shortsword');
  assert.equal(managers.equipmentManager.getEquipmentState().equipped.secondaryWeaponId, undefined);

  managers.equipmentManager.equipWeaponInPlay('light-frame-wheelchair');
  managers.equipmentManager.equipWeaponInPlay('heavy-frame-wheelchair');
  assert.deepEqual(managers.equipmentManager.getEquipmentState().equipped.activeNonSlotWeaponIds, [
    'light-frame-wheelchair',
    'heavy-frame-wheelchair',
  ]);

  managers.equipmentManager.unequipWeaponInPlay('light-frame-wheelchair');
  assert.deepEqual(managers.equipmentManager.getEquipmentState().equipped.activeNonSlotWeaponIds, [
    'heavy-frame-wheelchair',
  ]);
});

test('runtime armor and remove commands keep active gear acquired until unequipped', () => {
  const managers = createManagers();

  managers.equipmentManager.addWeaponToAvailable('broadsword');
  managers.equipmentManager.addArmorToAvailable('gambeson-armor');
  managers.equipmentManager.addArmorToAvailable('chainmail-armor');

  managers.equipmentManager.equipWeaponInPlay('broadsword');
  managers.equipmentManager.equipArmorInPlay('gambeson-armor');
  managers.equipmentManager.removeWeaponInPlay('broadsword');
  managers.equipmentManager.removeArmorInPlay('gambeson-armor');
  assert.deepEqual(managers.equipmentManager.getEquipmentState().availableWeaponIds, ['broadsword']);
  assert.deepEqual(managers.equipmentManager.getEquipmentState().availableArmorIds, ['gambeson-armor', 'chainmail-armor']);

  managers.equipmentManager.equipArmorInPlay('chainmail-armor');
  assert.equal(managers.equipmentManager.getEquipmentState().equipped.armorId, 'chainmail-armor');
  managers.equipmentManager.unequipArmorInPlay();
  assert.equal(managers.equipmentManager.getEquipmentState().equipped.armorId, undefined);

  managers.equipmentManager.unequipWeaponInPlay('broadsword');
  managers.equipmentManager.removeWeaponInPlay('broadsword');
  managers.equipmentManager.removeArmorInPlay('gambeson-armor');

  assert.deepEqual(managers.equipmentManager.getEquipmentState().availableWeaponIds, []);
  assert.deepEqual(managers.equipmentManager.getEquipmentState().availableArmorIds, ['chainmail-armor']);
});

test('runtime item commands separate quantity adjustment, explicit removal, and use intent', () => {
  const managers = createManagers();

  managers.equipmentManager.addItemToAvailable('minor-health-potion', 1);
  managers.equipmentManager.decrementItemQuantityInPlay('minor-health-potion');
  managers.equipmentManager.decrementItemQuantityInPlay('minor-health-potion');
  assert.deepEqual(managers.equipmentManager.getEquipmentState().availableItems, [
    { itemId: 'minor-health-potion', quantity: 0 },
  ]);
  assert.equal(managers.equipmentManager.getEquipmentPlayReadModel().items[0]?.canUse, false);
  assert.equal(managers.equipmentManager.getEquipmentPlayReadModel().items[0]?.canDecrementQuantity, false);

  managers.equipmentManager.incrementItemQuantityInPlay('minor-health-potion');
  managers.equipmentManager.incrementItemQuantityInPlay('stride-potion');
  assert.deepEqual(managers.equipmentManager.getEquipmentState().availableItems, [
    { itemId: 'minor-health-potion', quantity: 1 },
  ]);

  managers.classFeatureManager.updateProfileCounter('primary', 'markedHitPoints', 3);
  managers.equipmentManager.decrementItemQuantityInPlay('minor-health-potion');
  assert.equal(managers.classFeatureManager.getPrimaryProfilePlayState().markedHitPoints, 3);
  assert.deepEqual(managers.equipmentManager.getEquipmentState().availableItems, [
    { itemId: 'minor-health-potion', quantity: 0 },
  ]);

  managers.equipmentManager.removeItemInPlay('minor-health-potion');
  assert.deepEqual(managers.equipmentManager.getEquipmentState().availableItems, []);
});

test('preserves starting card acquisition state through export and import', async () => {
  const managers = createManagers();

  managers.characterManager.replaceCardState({
    owned: ['domain-blade-get-back-up', 'domain-valor-bare-bones'],
    loadout: ['domain-blade-get-back-up'],
    vault: ['domain-valor-bare-bones'],
    startingCardIds: ['domain-blade-get-back-up', 'domain-valor-bare-bones'],
  });

  const exported = managers.characterManager.exportCurrentCharacter();
  const importedManagers = createManagers();
  const importedDomainCardsManager = new DomainCardsManager({
    eventBus: importedManagers.eventBus,
    characterManager: importedManagers.characterManager,
    derivedDataManager: importedManagers.derivedDataManager,
    resolveActivePackData: readRuntimePack,
  });

  await importedManagers.characterManager.importCharacterFromFile(createCharacterFile(exported.content));

  assert.deepEqual(importedManagers.characterManager.getCardState(), {
    owned: ['domain-blade-get-back-up', 'domain-valor-bare-bones'],
    loadout: ['domain-blade-get-back-up'],
    vault: ['domain-valor-bare-bones'],
    startingCardIds: ['domain-blade-get-back-up', 'domain-valor-bare-bones'],
  });
  assert.equal(importedDomainCardsManager.isStartingCardFlowActive(), false);
});

test('preserves custom content through export and import', async () => {
  const managers = createManagers();

  managers.characterManager.replaceCustomContent({
    weapons: [{
      id: 'custom-sky-hammer',
      name: 'Custom Sky Hammer',
      slot: 'primary',
      traitId: 'strength',
    }],
    armor: [{
      id: 'custom-ward-plate',
      name: 'Custom Ward Plate',
      armorScore: 4,
    }],
    items: [{
      id: 'custom-ration-pack',
      name: 'Custom Ration Pack',
      itemType: 'loot',
      text: '',
    }],
    effects: [{
      id: 'custom-effect-presence',
      name: 'Presence Aura',
      sourceKind: 'custom-content',
      sourceId: 'custom-effect-presence',
      sourceLabel: 'Presence Aura',
      enhancements: [{
        id: 'enhancement-1',
        duration: { kind: 'until_removed' },
        effects: [{
          type: 'modifier',
          target: 'trait.presence',
          operation: 'add',
          amount: fixedAmount(1),
        }],
      }],
    }],
  });

  const exported = managers.characterManager.exportCurrentCharacter();
  const importedManagers = createManagers();

  await importedManagers.characterManager.importCharacterFromFile(createCharacterFile(exported.content));

  assert.deepEqual(importedManagers.characterManager.getCustomContent(), {
    weapons: [{
      id: 'custom-sky-hammer',
      name: 'Custom Sky Hammer',
      slot: 'primary',
      traitId: 'strength',
    }],
    armor: [{
      id: 'custom-ward-plate',
      name: 'Custom Ward Plate',
      armorScore: 4,
    }],
    items: [{
      id: 'custom-ration-pack',
      name: 'Custom Ration Pack',
      itemType: 'loot',
      text: '',
    }],
    effects: [{
      id: 'custom-effect-presence',
      name: 'Presence Aura',
      sourceKind: 'custom-content',
      sourceId: 'custom-effect-presence',
      sourceLabel: 'Presence Aura',
      enhancements: [{
        id: 'enhancement-1',
        duration: { kind: 'until_removed' },
        effects: [{
          type: 'modifier',
          target: 'trait.presence',
          operation: 'add',
          amount: fixedAmount(1),
        }],
      }],
    }],
  });
});

test('preserves experiences through export and import', async () => {
  const managers = createManagers();

  managers.characterManager.replaceExperienceState([
    {
      id: 'exp-scout',
      name: 'Scout',
      description: 'Reads the trail',
      sourceKind: 'starting',
      sourceId: 'character-creation',
      requestId: 'request:experience:1',
    },
  ]);

  const exported = managers.characterManager.exportCurrentCharacter();
  const parsed = JSON.parse(exported.content) as ReturnType<typeof managers.characterManager.getSnapshot>['document'];
  const importedManagers = createManagers();

  assert.deepEqual(parsed.build.experiences, [{
    id: 'exp-scout',
    name: 'Scout',
    description: 'Reads the trail',
    sourceKind: 'starting',
    sourceId: 'character-creation',
    requestId: 'request:experience:1',
  }]);

  await importedManagers.characterManager.importCharacterFromFile(createCharacterFile(exported.content));

  assert.deepEqual(importedManagers.characterManager.getExperienceState(), [{
    id: 'exp-scout',
    name: 'Scout',
    description: 'Reads the trail',
    sourceKind: 'starting',
    sourceId: 'character-creation',
    requestId: 'request:experience:1',
  }]);
});

test('export clears stale secondary multiclass state after the multiclass checkbox is unchecked', { concurrency: false }, () => {
  const { restore } = installWindow();

  try {
    const managers = createManagers();

    managers.characterManager.createNewCharacter('Export Cleanup Test', {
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

    managers.levelingManager.setLevel(5, MULTICLASS_TIERS);
    managers.levelingManager.setOptionBoxSelected(
      MULTICLASS_TIERS,
      MULTICLASS_TIER_TWO,
      MULTICLASS_OPTION,
      'tier-3:multiclass:1',
      true,
    );
    managers.classManager.setSecondaryClass('seraph');
    managers.classManager.setSecondarySubclass('winged-host');

    assert.equal(managers.classManager.getSnapshot().secondary.enabled, true);

    managers.levelingManager.setOptionBoxSelected(
      MULTICLASS_TIERS,
      MULTICLASS_TIER_TWO,
      MULTICLASS_OPTION,
      'tier-3:multiclass:1',
      false,
    );

    const exported = managers.characterManager.exportCurrentCharacter();
    const parsed = JSON.parse(exported.content) as CharacterState['document'];

    assert.deepEqual(parsed.build.classState.secondary, {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    });
  } finally {
    restore();
  }
});

test('gates navigation to settings only when no pack or no character is loaded', () => {
  const settingsManager = createSettingsManagerForAccessTests({
    pack: createPackStateForAccessTests({
      status: 'idle',
      activePack: null,
    }),
    character: createCharacterStateForAccessTests({}, {
      status: 'idle',
      source: null,
    }),
  });
  const gateState = getNavigationGateState(settingsManager.getViewAccessState());

  assert.deepEqual(Array.from(gateState.enabledViewIds), ['settings']);
  assert.equal(settingsManager.canAccessView('settings'), true);
  assert.equal(settingsManager.canAccessView('leveling'), false);
  assert.equal(resolveAllowedActiveViewId('leveling', gateState), 'settings');
});

test('gates navigation after class/subclass until both are chosen', () => {
  const withoutClassSelection = createSettingsManagerForAccessTests({
    pack: createPackStateForAccessTests(),
    character: createCharacterStateForAccessTests({}),
    hasSelectedClassAndSubclass: false,
  });

  let gateState = getNavigationGateState(withoutClassSelection.getViewAccessState());

  assert.deepEqual(Array.from(gateState.enabledViewIds), ['settings', 'leveling', 'class-subclass']);
  assert.equal(withoutClassSelection.canAccessView('class-subclass'), true);
  assert.equal(withoutClassSelection.canAccessView('ancestry-community'), false);
  assert.equal(withoutClassSelection.canAccessView('traits'), false);
  assert.equal(resolveAllowedActiveViewId('ancestry-community', gateState), 'class-subclass');
  assert.equal(resolveAllowedActiveViewId('traits', gateState), 'class-subclass');

  const withClassSelection = createSettingsManagerForAccessTests({
    pack: createPackStateForAccessTests(),
    character: createCharacterStateForAccessTests({
      classId: 'wizard',
      subclassId: 'school-of-war',
    }),
    hasSelectedClassAndSubclass: true,
  });

  gateState = getNavigationGateState(withClassSelection.getViewAccessState());

  assert.equal(withClassSelection.canAccessView('ancestry-community'), true);
  assert.equal(resolveAllowedActiveViewId('ancestry-community', gateState), 'ancestry-community');
  assert.equal(gateState.enabledViewIds.has('summary-sheet'), true);
  assert.equal(withClassSelection.canAccessView('summary-sheet'), true);
  assert.equal(resolveAllowedActiveViewId('summary-sheet', gateState), 'summary-sheet');
});

test('uses manager-owned readiness queries instead of recomputing from snapshots', () => {
  const settingsManager = createSettingsManagerForAccessTests({
    pack: createPackStateForAccessTests({
      status: 'idle',
      activePack: null,
    }),
    character: createCharacterStateForAccessTests({}, {
      status: 'idle',
      source: null,
    }),
    isPackLoaded: true,
    isCharacterLoaded: true,
    hasSelectedClassAndSubclass: true,
  });

  const gateState = getNavigationGateState(settingsManager.getViewAccessState());

  assert.equal(gateState.enabledViewIds.has('summary-sheet'), true);
  assert.equal(settingsManager.canAccessView('summary-sheet'), true);
});

test('uses pack-manager readiness to determine whether a new character name can be entered', () => {
  const unavailablePackManager = createSettingsManagerForAccessTests({
    pack: createPackStateForAccessTests(),
    character: createCharacterStateForAccessTests({}),
    isPackLoaded: false,
  });
  const availablePackManager = createSettingsManagerForAccessTests({
    pack: createPackStateForAccessTests(),
    character: createCharacterStateForAccessTests({}),
    isPackLoaded: true,
  });

  assert.equal(unavailablePackManager.canEnterNewCharacterName(), false);
  assert.equal(unavailablePackManager.canCreateNewCharacter('Maris'), false);
  assert.equal(availablePackManager.canEnterNewCharacterName(), true);
  assert.equal(availablePackManager.canCreateNewCharacter('Maris'), true);
});

test('filters available domain cards by domain, level, type, and ownership', () => {
  const entries = [
    {
      id: 'arcana-1',
      title: 'Arcane Bolt',
      domainId: 'arcana',
      domainName: 'Arcana',
      level: 1,
      cardKind: 'spell',
      recallCost: 0,
      text: 'Test',
      isOwned: false,
      location: null,
      canAcquire: true,
      acquisitionBlockedReason: null,
    },
    {
      id: 'blade-2',
      title: 'Battle Rhythm',
      domainId: 'blade',
      domainName: 'Blade',
      level: 2,
      cardKind: 'ability',
      recallCost: 1,
      text: 'Test',
      isOwned: true,
      location: 'vault',
      canAcquire: false,
      acquisitionBlockedReason: 'Already owned',
    },
  ];

  assert.deepEqual(
    filterDomainCardEntries('available', entries, {
      domain: 'Blade',
      level: 'L2',
      type: 'Ability',
      ownership: 'owned',
    }).map((entry) => entry.id),
    ['blade-2'],
  );
  assert.deepEqual(
    filterDomainCardEntries('available', entries, { ownership: 'unowned' }).map((entry) => entry.id),
    ['arcana-1'],
  );
});

test('sorts domain cards by clicked column semantics', () => {
  const entries = [
    {
      id: 'high',
      title: 'Zenith',
      domainId: 'valor',
      domainName: 'Valor',
      level: 3,
      cardKind: 'ability',
      recallCost: 1,
      text: 'Test',
      isOwned: false,
      location: null,
      canAcquire: true,
      acquisitionBlockedReason: null,
    },
    {
      id: 'low',
      title: 'Aegis',
      domainId: 'arcana',
      domainName: 'Arcana',
      level: 1,
      cardKind: 'spell',
      recallCost: 0,
      text: 'Test',
      isOwned: false,
      location: null,
      canAcquire: true,
      acquisitionBlockedReason: null,
    },
  ];

  assert.deepEqual(
    sortDomainCardEntries(entries, { key: 'level', direction: 'asc' }).map((entry) => entry.id),
    ['low', 'high'],
  );
  assert.deepEqual(
    sortDomainCardEntries(entries, { key: 'title', direction: 'asc' }).map((entry) => entry.id),
    ['low', 'high'],
  );
});

test('equipment manager merges custom equipment into normal catalogs with source metadata', async () => {
  const managers = createAppManagers();
  await managers.packManager.loadPackFromFile(createRuntimePackFile());

  const customWeapon = managers.customContentManager.createCustomWeapon({
    name: 'Stormglass Blade',
    slot: 'primary',
    traitId: 'finesse',
    range: 'melee',
    damage: {
      die: 'd8',
      type: 'physical',
    },
    burden: 'one-handed',
    tier: 2,
  });
  const customArmor = managers.customContentManager.createCustomArmor({
    name: 'Mistmail',
    armorScore: 2,
    armorSlots: 3,
    tier: 2,
    baseThresholds: {
      minor: 2,
      major: 7,
      severe: 12,
    },
  });
  const customItem = managers.customContentManager.createCustomItem({
    name: 'Pocket Orrery',
    itemType: 'loot',
    text: 'A strange custom compass for testing.',
  });

  const weapons = managers.equipmentManager.getPrimaryWeaponCatalog();
  const armors = managers.equipmentManager.getArmorCatalog();
  const items = managers.equipmentManager.getItemCatalog();

  assert.equal(weapons.find((entry) => entry.id === customWeapon.id)?.source, 'custom');
  assert.equal(weapons.find((entry) => entry.id === customWeapon.id)?.tableMeta.source, 'Custom');
  assert.equal(armors.find((entry) => entry.id === customArmor.id)?.source, 'custom');
  assert.equal(armors.find((entry) => entry.id === customArmor.id)?.tableMeta.source, 'Custom');
  assert.equal(items.find((entry) => entry.id === customItem.id)?.source, 'custom');
  assert.equal(items.find((entry) => entry.id === customItem.id)?.tableMeta.source, 'Custom');
  assert.equal(managers.equipmentManager.getSuggestedEquipment().some((entry) => entry.id === customWeapon.id), false);
});

test('base manager no-op slice commits preserve runtime reconciliation behavior', () => {
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });
  const classFeatureManager = new ClassFeatureManager({
    eventBus,
    characterManager,
    resolveActivePackData: () => null,
  });
  let characterChangedCount = 0;
  eventBus.on('character:changed', () => {
    characterChangedCount += 1;
  });

  const beforeRuntime = characterManager.getPlayState();
  const reconciledRuntime = classFeatureManager.reconcileClassFeatureState();

  assert.deepEqual(reconciledRuntime, beforeRuntime);
  assert.equal(characterChangedCount, 0);

  reconciledRuntime.profiles = [];

  assert.deepEqual(characterManager.getPlayState(), beforeRuntime);
});

test('base manager slice commits preserve child-manager persisted class behavior', () => {
  const managers = createManagers();

  const classState = managers.classManager.setPrimaryClass('warrior');
  const featureChoices = managers.classManager.setFeatureBuildChoice({
    sourceKind: 'class',
    sourceId: 'warrior',
    featureId: 'feature:warrior',
    buildChoiceId: 'choice:style',
    value: 'bold',
  });

  assert.equal(classState.primary.classId, 'warrior');
  assert.equal(managers.characterManager.getClassState().primary.classId, 'warrior');
  assert.deepEqual(featureChoices, [{
    id: 'class:warrior:feature:warrior:choice:style',
    sourceKind: 'class',
    sourceId: 'warrior',
    featureId: 'feature:warrior',
    buildChoiceId: 'choice:style',
    value: 'bold',
  }]);
  assert.deepEqual(managers.characterManager.getFeatureBuildChoices(), featureChoices);
});
