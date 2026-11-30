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

function fixedAmount(value: number): { kind: 'fixed'; value: number } {
  return { kind: 'fixed', value };
}

function addFixedAmount(value: number): { operation: 'add'; amount: { kind: 'fixed'; value: number } } {
  return {
    operation: 'add',
    amount: fixedAmount(value),
  };
}

function readSignedFixedAmount(entry: {
  operation?: 'add' | 'subtract';
  amount?: { kind: string; value?: number };
}): number | undefined {
  if (entry.amount?.kind !== 'fixed' || typeof entry.amount.value !== 'number') {
    return undefined;
  }

  return entry.operation === 'subtract' ? -entry.amount.value : entry.amount.value;
}

test('invalid local character cache falls back to an empty persisted cache through the shared storage boundary', { concurrency: false }, () => {
  const { localStorage, restore } = installWindow();

  try {
    localStorage.setItem('dhcm.character', '{invalid-json');

    const managers = createAppManagers();
    const characterState = managers.characterManager.getSnapshot();
    const rawCache = localStorage.getItem('dhcm.character');

    assert.equal(characterState.status, 'idle');
    assert.notEqual(rawCache, null);

    const storedCache = JSON.parse(rawCache ?? '{}') as {
      schemaVersion?: number;
      document?: {
        metadata?: {
          name?: string;
        };
      };
      source?: {
        kind?: string;
      };
    };

    assert.equal(storedCache.schemaVersion, 1);
    assert.equal(storedCache.document?.metadata?.name, '');
    assert.equal(storedCache.source?.kind, 'local-cache');
  } finally {
    restore();
  }
});

test('legacy local character document cache is wrapped after shared storage extraction', { concurrency: false }, () => {
  const { localStorage, restore } = installWindow();

  try {
    const managers = createAppManagers();

    managers.characterManager.createNewCharacter('Legacy Cache Hero', {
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

    const cachedCharacter = JSON.parse(localStorage.getItem('dhcm.character') ?? '{}') as {
      document: unknown;
    };

    localStorage.setItem('dhcm.character', JSON.stringify(cachedCharacter.document));

    const restoredManagers = createAppManagers();
    const restoredState = restoredManagers.characterManager.getSnapshot();
    const restoredCache = JSON.parse(localStorage.getItem('dhcm.character') ?? '{}') as {
      schemaVersion?: number;
      document?: {
        metadata?: {
          name?: string;
        };
      };
      source?: {
        kind?: string;
      };
    };

    assert.equal(restoredState.status, 'ready');
    assert.equal(restoredState.document.metadata.name, 'Legacy Cache Hero');
    assert.equal(restoredCache.schemaVersion, 1);
    assert.equal(restoredCache.document?.metadata?.name, 'Legacy Cache Hero');
    assert.equal(restoredCache.source?.kind, 'local-cache');
  } finally {
    restore();
  }
});

test('creates a canonical classState shape for new characters', () => {
  const managers = createManagers();

  managers.characterManager.createNewCharacter('Phase One', {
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

  const classState = managers.characterManager.getSnapshot().document.build.classState;

  assert.deepEqual(classState, {
    primary: {
      slot: 'primary',
      source: 'base',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });
});

test('creates a canonical heritage shape for new characters', () => {
  const managers = createManagers();

  managers.characterManager.createNewCharacter('Heritage Phase One', {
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

  const heritage = managers.characterManager.getSnapshot().document.build.heritage;

  assert.deepEqual(heritage, {
    ancestryMode: 'standard',
    selectedAncestryFeatureIds: [],
  });
});

test('stores new character editable base traits only on the primary character profile', () => {
  const managers = createManagers();

  managers.characterManager.createNewCharacter('Traits Phase One', {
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

  const document = managers.characterManager.getSnapshot().document;
  const primaryProfile = document.runtime.profiles.find((profile) => profile.id === 'primary');

  assert.equal('traits' in document.build, false);
  assert.equal('combat' in document.build, false);
  assert.equal('resources' in document.build, false);
  assert.deepEqual(primaryProfile?.base.traits, {
    agility: 0,
    strength: 0,
    finesse: 0,
    instinct: 0,
    presence: 0,
    knowledge: 0,
  });
});

test('creates a canonical equipment shape for new characters', () => {
  const managers = createManagers();

  managers.characterManager.createNewCharacter('Equipment Phase One', {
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

  const equipment = managers.characterManager.getSnapshot().document.build.equipment;

  assert.deepEqual(equipment, {
    availableWeaponIds: [],
    availableArmorIds: [],
    availableItems: [],
    equipped: {
      activeNonSlotWeaponIds: [],
    },
  });
});

test('creates a canonical cards shape for new characters', () => {
  const managers = createManagers();

  managers.characterManager.createNewCharacter('Cards Phase One', {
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

  assert.deepEqual(managers.characterManager.getSnapshot().document.build.cards, {
    owned: [],
    loadout: [],
    vault: [],
  });
});

test('creates a canonical custom content shape for new characters', () => {
  const managers = createManagers();

  managers.characterManager.createNewCharacter('Custom Content Phase One', {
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

  assert.deepEqual(managers.characterManager.getSnapshot().document.build.customContent, {
    weapons: [],
    armor: [],
    items: [],
    effects: [],
  });
});

test('creates a canonical experiences shape for new characters', () => {
  const managers = createManagers();

  managers.characterManager.createNewCharacter('Experiences Phase Two', {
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

  assert.deepEqual(managers.characterManager.getSnapshot().document.build.experiences, []);
});

test('creates a persisted primary character profile for new characters', () => {
  const managers = createManagers();

  managers.characterManager.createNewCharacter('Runtime Profile Phase Seven', {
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

  assert.deepEqual(managers.characterManager.getSnapshot().document.runtime, {
    profiles: [{
      id: 'primary',
      kind: 'character',
      label: 'Normal',
      base: {
        sourceKind: 'character',
        traits: {
          agility: 0,
          strength: 0,
          finesse: 0,
          instinct: 0,
          presence: 0,
          knowledge: 0,
        },
        combat: {
          proficiency: 1,
        },
        resources: {},
      },
      playState: {
        markedHitPoints: 0,
        markedStress: 0,
        markedArmorSlots: 0,
        hope: 0,
        goldHandfuls: 0,
      },
      progression: {
        selectedOptionIds: [],
        resolvedRequestIds: [],
        contributionIds: [],
      },
    }],
  });

  const proficiency = managers.derivedDataManager.getDerivedValue('combat.proficiency');
  assert.equal(proficiency.baseValue, 1);
  assert.equal(proficiency.effectiveValue, 1);
  assert.equal(
    managers.derivedDataManager.getSnapshot('primary').values['combat.proficiency'].value,
    1,
  );
});

test('character manager replaces equipment state directly and returns defensive equipment reads', () => {
  const managers = createManagers();

  managers.characterManager.createNewCharacter('Equipment Read Write', {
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
  managers.characterManager.replaceClassState({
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

  managers.characterManager.replaceEquipmentState({
    availableWeaponIds: [' battleaxe ', 'battleaxe', ''],
    availableArmorIds: [' chainmail-armor ', ''],
    availableItems: [
      { itemId: ' attune-potion ', quantity: 2.9 },
      { itemId: '', quantity: 1 },
    ],
    equipped: {
      primaryWeaponId: ' battleaxe ',
      secondaryWeaponId: ' shortsword ',
      armorId: ' chainmail-armor ',
      activeNonSlotWeaponIds: [' companion-vehicle ', 'companion-vehicle', '', ' wheelchair '],
    },
    startingItemSets: [{
      setKey: ' primaryClass:guardian:startingItems ',
      classId: ' guardian ',
      addedAt: ' 2026-01-02T00:00:00.000Z ',
      entries: [
        { kind: 'weapon', equipmentId: ' battleaxe ', quantity: 1 },
        { kind: 'item', equipmentId: ' attune-potion ', quantity: 2.9 },
        { kind: 'item', equipmentId: ' ', quantity: 1 },
      ],
    }],
  });

  assert.deepEqual(managers.characterManager.getEquipmentState(), {
    availableWeaponIds: ['battleaxe'],
    availableArmorIds: ['chainmail-armor'],
    availableItems: [{ itemId: 'attune-potion', quantity: 2 }],
    equipped: {
      primaryWeaponId: 'battleaxe',
      secondaryWeaponId: 'shortsword',
      armorId: 'chainmail-armor',
      activeNonSlotWeaponIds: ['companion-vehicle', 'wheelchair'],
    },
    startingItemSets: [{
      setKey: 'primaryClass:guardian:startingItems',
      classId: 'guardian',
      addedAt: '2026-01-02T00:00:00.000Z',
      entries: [
        { kind: 'weapon', equipmentId: 'battleaxe', quantity: 1 },
        { kind: 'item', equipmentId: 'attune-potion', quantity: 2 },
      ],
    }],
  });
  assert.equal(managers.characterManager.getClassState().primary.classId, 'guardian');

  const equipmentState = managers.characterManager.getEquipmentState();
  equipmentState.availableWeaponIds.push('mutated');
  equipmentState.availableItems[0]!.quantity = 99;
  equipmentState.equipped.primaryWeaponId = 'mutated';
  equipmentState.equipped.activeNonSlotWeaponIds.push('mutated');

  assert.deepEqual(managers.characterManager.getEquipmentState(), {
    availableWeaponIds: ['battleaxe'],
    availableArmorIds: ['chainmail-armor'],
    availableItems: [{ itemId: 'attune-potion', quantity: 2 }],
    equipped: {
      primaryWeaponId: 'battleaxe',
      secondaryWeaponId: 'shortsword',
      armorId: 'chainmail-armor',
      activeNonSlotWeaponIds: ['companion-vehicle', 'wheelchair'],
    },
    startingItemSets: [{
      setKey: 'primaryClass:guardian:startingItems',
      classId: 'guardian',
      addedAt: '2026-01-02T00:00:00.000Z',
      entries: [
        { kind: 'weapon', equipmentId: 'battleaxe', quantity: 1 },
        { kind: 'item', equipmentId: 'attune-potion', quantity: 2 },
      ],
    }],
  });
});

test('character manager replaces card state directly and returns defensive card reads', () => {
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });

  characterManager.createNewCharacter('Cards Read Write', {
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

  characterManager.replaceCardState({
    owned: [' domain-blade-get-back-up ', 'domain-blade-get-back-up', ''],
    loadout: [' domain-valor-bare-bones ', 'domain-blade-get-back-up', ''],
    vault: [' domain-codex-book-of-ava ', 'domain-blade-get-back-up', ''],
    startingCardIds: ['domain-valor-bare-bones', 'missing-card', 'domain-codex-book-of-ava'],
    ownedCardRecords: [
      {
        cardId: ' domain-codex-book-of-ava ',
        sourceKind: ' leveling ',
        sourceId: ' level:2:domain-card:1 ',
        requestId: ' request:level:2:domain-card:1 ',
        appliedAtLevel: 2.9,
      },
      {
        cardId: 'domain-codex-book-of-ava',
        sourceKind: 'duplicate',
      },
      {
        cardId: 'missing-card',
        sourceKind: 'leveling',
      },
    ],
  });

  assert.deepEqual(characterManager.getCardState(), {
    owned: ['domain-blade-get-back-up', 'domain-valor-bare-bones', 'domain-codex-book-of-ava'],
    loadout: ['domain-valor-bare-bones', 'domain-blade-get-back-up'],
    vault: ['domain-codex-book-of-ava'],
    startingCardIds: ['domain-valor-bare-bones', 'domain-codex-book-of-ava'],
    ownedCardRecords: [{
      cardId: 'domain-codex-book-of-ava',
      sourceKind: 'leveling',
      sourceId: 'level:2:domain-card:1',
      requestId: 'request:level:2:domain-card:1',
      appliedAtLevel: 2,
    }],
  });

  const cards = characterManager.getCardState();
  cards.owned.push('mutated');
  cards.loadout[0] = 'mutated';
  cards.vault[0] = 'mutated';
  cards.startingCardIds?.push('mutated');
  if (cards.ownedCardRecords?.[0]) {
    cards.ownedCardRecords[0].cardId = 'mutated';
  }

  assert.deepEqual(characterManager.getCardState(), {
    owned: ['domain-blade-get-back-up', 'domain-valor-bare-bones', 'domain-codex-book-of-ava'],
    loadout: ['domain-valor-bare-bones', 'domain-blade-get-back-up'],
    vault: ['domain-codex-book-of-ava'],
    startingCardIds: ['domain-valor-bare-bones', 'domain-codex-book-of-ava'],
    ownedCardRecords: [{
      cardId: 'domain-codex-book-of-ava',
      sourceKind: 'leveling',
      sourceId: 'level:2:domain-card:1',
      requestId: 'request:level:2:domain-card:1',
      appliedAtLevel: 2,
    }],
  });
});

test('character storage preserves explicit owned-only card membership', () => {
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });

  characterManager.replaceCardState({
    owned: ['subclass-stalwart-foundation-unwavering-iron-will'],
    loadout: [],
    vault: [],
    ownedCardRecords: [{
      cardId: 'subclass-stalwart-foundation-unwavering-iron-will',
      sourceKind: 'class',
      sourceId: 'primary-subclass:stalwart:foundation',
    }],
  });

  assert.deepEqual(characterManager.getCardState(), {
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

test('character manager replaces experience state directly and returns defensive experience reads', () => {
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });

  characterManager.createNewCharacter('Experiences Read Write', {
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

  characterManager.replaceExperienceState([
    {
      id: ' exp-scout ',
      name: ' Scout ',
      description: ' Reads the trail ',
      sourceKind: ' starting ',
      sourceId: ' character-creation ',
      requestId: ' request:experience:1 ',
    },
    {
      id: 'exp-scout',
      name: 'Duplicate',
      sourceKind: 'starting',
      sourceId: 'character-creation',
    },
    {
      id: 'missing-source-kind',
      name: 'Missing Source Kind',
      sourceKind: '',
      sourceId: 'character-creation',
    },
    {
      id: 'blank-description',
      name: 'Blank Description',
      description: ' ',
      sourceKind: 'starting',
      sourceId: 'character-creation',
      requestId: ' ',
    },
  ]);

  assert.deepEqual(characterManager.getExperienceState(), [
    {
      id: 'exp-scout',
      name: 'Scout',
      description: 'Reads the trail',
      sourceKind: 'starting',
      sourceId: 'character-creation',
      requestId: 'request:experience:1',
    },
    {
      id: 'blank-description',
      name: 'Blank Description',
      sourceKind: 'starting',
      sourceId: 'character-creation',
    },
  ]);

  const experiences = characterManager.getExperienceState();
  experiences[0]!.name = 'Mutated';
  experiences.push({
    id: 'mutated',
    name: 'Mutated',
    sourceKind: 'test',
    sourceId: 'test',
  });

  assert.deepEqual(characterManager.getExperienceState(), [
    {
      id: 'exp-scout',
      name: 'Scout',
      description: 'Reads the trail',
      sourceKind: 'starting',
      sourceId: 'character-creation',
      requestId: 'request:experience:1',
    },
    {
      id: 'blank-description',
      name: 'Blank Description',
      sourceKind: 'starting',
      sourceId: 'character-creation',
    },
  ]);
});

test('character manager replaces custom content directly and returns defensive custom-content reads', () => {
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });

  characterManager.createNewCharacter('Custom Content Read Write', {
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

  characterManager.replaceCustomContent({
    weapons: [
      {
        id: ' custom-sky-hammer ',
        name: ' Custom Sky Hammer ',
        slot: 'primary',
        traitId: 'strength',
      },
      {
        id: 'custom-sky-hammer',
        name: 'Duplicate',
      },
    ],
    armor: [{
      id: ' custom-ward-plate ',
      name: ' Custom Ward Plate ',
      armorScore: 4,
    }],
    items: [{
      id: ' custom-ration-pack ',
      name: ' Custom Ration Pack ',
      itemType: 'loot',
    }],
    effects: [
      {
        id: ' custom-effect-presence ',
        sourceKind: 'custom-content',
        sourceId: 'custom-effect-presence',
        sourceLabel: 'Presence Aura',
        target: 'trait.presence',
        ...addFixedAmount(1),
        duration: 'until_removed',
      },
      {
        id: 'invalid-effect',
        sourceKind: 'custom-content',
        sourceId: 'invalid-effect',
        value: 1,
      } as never,
    ],
  });

  assert.deepEqual(characterManager.getCustomContent(), {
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
      id: ' custom-effect-presence ',
      sourceKind: 'custom-content',
      sourceId: 'custom-effect-presence',
      sourceLabel: 'Presence Aura',
      target: 'trait.presence',
      ...addFixedAmount(1),
      duration: 'until_removed',
    }],
  });
  assert.deepEqual(characterManager.getCustomWeapons(), [{
    id: 'custom-sky-hammer',
    name: 'Custom Sky Hammer',
    slot: 'primary',
    traitId: 'strength',
  }]);
  assert.deepEqual(characterManager.getCustomArmor(), [{
    id: 'custom-ward-plate',
    name: 'Custom Ward Plate',
    armorScore: 4,
  }]);
  assert.deepEqual(characterManager.getCustomItems(), [{
    id: 'custom-ration-pack',
    name: 'Custom Ration Pack',
    itemType: 'loot',
    text: '',
  }]);
  assert.deepEqual(characterManager.getCustomEffects(), [{
    id: ' custom-effect-presence ',
    sourceKind: 'custom-content',
    sourceId: 'custom-effect-presence',
    sourceLabel: 'Presence Aura',
    target: 'trait.presence',
    ...addFixedAmount(1),
    duration: 'until_removed',
  }]);

  const customContent = characterManager.getCustomContent();
  customContent.weapons[0]!.name = 'Mutated';
  customContent.armor.push({ id: 'mutated', name: 'Mutated' });
  customContent.effects[0]!.sourceLabel = 'Mutated';

  assert.deepEqual(characterManager.getCustomContent(), {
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
      id: ' custom-effect-presence ',
      sourceKind: 'custom-content',
      sourceId: 'custom-effect-presence',
      sourceLabel: 'Presence Aura',
      target: 'trait.presence',
      ...addFixedAmount(1),
      duration: 'until_removed',
    }],
  });
});

test('normalizes legacy class fields into build.classState during import', async () => {
  const managers = createManagers();

  await managers.characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
    schemaVersion: 1,
    metadata: {
      name: 'Legacy Class Character',
      packId: 'core',
      packName: 'Core',
      packVersion: '1.0.0',
      packSourceLabel: 'Local file',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    build: {
      classId: 'wizard',
      subclassId: 'school-of-war',
      resources: {
        maxStress: 2,
      },
    },
    advancement: {
      level: 1,
      tierStates: {},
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
    play: {},
    notes: {
      text: '',
    },
  })));

  const build = managers.characterManager.getSnapshot().document.build;

  assert.deepEqual(build.classState, {
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'wizard',
      subclassId: 'school-of-war',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });
  assert.equal('classId' in build, false);
  assert.equal('subclassId' in build, false);
  assert.equal(managers.characterManager.hasSelectedClassAndSubclass(), true);
});

test('normalizes legacy heritage fields into build.heritage during import', async () => {
  const managers = createManagers();

  await managers.characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
    schemaVersion: 1,
    metadata: {
      name: 'Legacy Heritage Character',
      packId: 'core',
      packName: 'Core',
      packVersion: '1.0.0',
      packSourceLabel: 'Local file',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    build: {
      ancestryMode: 'mixed',
      ancestryId: 'human',
      secondaryAncestryId: 'elf',
      ancestryFeatureIds: ['human-feature-1', 'elf-feature-2', 'human-feature-1', ''],
      communityId: 'wildborne',
      resources: {
        maxStress: 2,
      },
    },
    advancement: {
      level: 1,
      tierStates: {},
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
    play: {},
    notes: {
      text: '',
    },
  })));

  const build = managers.characterManager.getSnapshot().document.build;

  assert.deepEqual(build.heritage, {
    ancestryMode: 'mixed',
    primaryAncestryId: 'human',
    secondaryAncestryId: 'elf',
    selectedAncestryFeatureIds: ['human-feature-1', 'elf-feature-2'],
    communityId: 'wildborne',
  });
  assert.equal('ancestryMode' in build, false);
  assert.equal('ancestryId' in build, false);
  assert.equal('secondaryAncestryId' in build, false);
  assert.equal('ancestryFeatureIds' in build, false);
  assert.equal('communityId' in build, false);
});

test('normalizes legacy trait fields to clean primary profile defaults during import', async () => {
  const managers = createManagers();

  await managers.characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
    schemaVersion: 1,
    metadata: {
      name: 'Legacy Trait Character',
      packId: 'core',
      packName: 'Core',
      packVersion: '1.0.0',
      packSourceLabel: 'Local file',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    build: {
      agility: 2,
      strength: -1,
      finesse: 1,
      instinct: 0,
      presence: 1,
      knowledge: -1,
      resources: {
        maxStress: 2,
      },
    },
    advancement: {
      level: 1,
      tierStates: {},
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
    play: {},
    notes: {
      text: '',
    },
  })));

  const document = managers.characterManager.getSnapshot().document;
  const build = document.build;
  const primaryProfile = document.runtime.profiles.find((profile) => profile.id === 'primary');

  assert.deepEqual(primaryProfile?.base.traits, {
    agility: 0,
    strength: 0,
    finesse: 0,
    instinct: 0,
    presence: 0,
    knowledge: 0,
  });
  assert.equal('traits' in build, false);
  assert.equal('agility' in build, false);
  assert.equal('strength' in build, false);
  assert.equal('finesse' in build, false);
  assert.equal('instinct' in build, false);
  assert.equal('presence' in build, false);
  assert.equal('knowledge' in build, false);
});

test('normalizes missing and legacy equipment fields into build.equipment during import', async () => {
  const managers = createManagers();

  await managers.characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
    schemaVersion: 1,
    metadata: {
      name: 'Legacy Equipment Character',
      packId: 'core',
      packName: 'Core',
      packVersion: '1.0.0',
      packSourceLabel: 'Local file',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    build: {
      equipment: {
        startingItemSets: [
          { setKey: ' primaryClass:bard:startingItems ', classId: ' bard ', addedAt: ' 2026-01-02T00:00:00.000Z ' },
          { setKey: 'primaryClass:bard:startingItems', classId: 'bard', addedAt: '2026-01-03T00:00:00.000Z' },
          { setKey: '', classId: 'guardian', addedAt: '2026-01-03T00:00:00.000Z' },
        ],
      },
      availableWeaponIds: [' longsword ', 'shortbow', '', 'longsword'],
      availableArmorIds: [' gambeson ', ''],
      availableItems: [
        { itemId: ' rope ', quantity: 2.9 },
        { itemId: ' torch ', quantity: 0 },
        { itemId: '', quantity: 4 },
        { itemId: 'bad-quantity' },
      ],
      primaryWeaponId: ' longsword ',
      armorId: ' gambeson ',
      resources: {
        maxStress: 2,
      },
    },
    advancement: {
      level: 1,
      tierStates: {},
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
    play: {},
    notes: {
      text: '',
    },
  })));

  const build = managers.characterManager.getSnapshot().document.build;

  assert.deepEqual(build.equipment, {
    availableWeaponIds: ['longsword', 'shortbow'],
    availableArmorIds: ['gambeson'],
    availableItems: [
      { itemId: 'rope', quantity: 2 },
      { itemId: 'torch', quantity: 0 },
    ],
    equipped: {
      activeNonSlotWeaponIds: [],
      primaryWeaponId: 'longsword',
      armorId: 'gambeson',
    },
    startingItemSets: [{
      setKey: 'primaryClass:bard:startingItems',
      classId: 'bard',
      addedAt: '2026-01-02T00:00:00.000Z',
    }],
  });
  assert.equal('availableWeaponIds' in build, false);
  assert.equal('availableArmorIds' in build, false);
  assert.equal('availableItems' in build, false);
  assert.equal('primaryWeaponId' in build, false);
  assert.equal('armorId' in build, false);

  await managers.characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
    schemaVersion: 1,
    metadata: {
      name: 'Missing Equipment Character',
      packId: 'core',
      packName: 'Core',
      packVersion: '1.0.0',
      packSourceLabel: 'Local file',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    build: {
      traits: {
        agility: 0,
        strength: 0,
        finesse: 0,
        instinct: 0,
        presence: 0,
        knowledge: 0,
      },
    },
    advancement: {
      level: 1,
      tierStates: {},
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
    play: {},
    notes: {
      text: '',
    },
  })));

  assert.deepEqual(managers.characterManager.getSnapshot().document.build.equipment, {
    availableWeaponIds: [],
    availableArmorIds: [],
    availableItems: [],
    equipped: { activeNonSlotWeaponIds: [] },
  });
});

test('preserves active non-slot weapon ids through import and export normalization', async () => {
  const characterManager = new CharacterManager({ eventBus: createAppEventBus() });

  await characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
    schemaVersion: 1,
    metadata: {
      name: 'Runtime Equipment Import',
      packId: 'core',
      packName: 'Core',
      packVersion: '1.0.0',
      packSourceLabel: 'Local file',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    build: {
      equipment: {
        availableWeaponIds: ['wheelchair-ram', 'vehicle-cannon'],
        availableArmorIds: [],
        availableItems: [],
        equipped: {
          primaryWeaponId: ' rapier ',
          activeNonSlotWeaponIds: [
            ' wheelchair-ram ',
            'wheelchair-ram',
            '',
            'vehicle-cannon',
            42,
          ],
        },
      },
    },
    advancement: {
      level: 1,
      tierStates: {},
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
    play: {},
    notes: {
      text: '',
    },
  })));

  const imported = characterManager.getSnapshot().document.build.equipment;
  const exported = JSON.parse(characterManager.exportCurrentCharacter().content) as {
    build: {
      equipment: typeof imported;
    };
  };

  assert.deepEqual(imported.equipped, {
    primaryWeaponId: 'rapier',
    activeNonSlotWeaponIds: ['wheelchair-ram', 'vehicle-cannon'],
  });
  assert.deepEqual(exported.build.equipment.equipped.activeNonSlotWeaponIds, ['wheelchair-ram', 'vehicle-cannon']);
});

test('normalizes missing and legacy card fields into build.cards during import', async () => {
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });

  await characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
    schemaVersion: 1,
    metadata: {
      name: 'Legacy Cards Character',
      packId: 'core',
      packName: 'Core',
      packVersion: '1.0.0',
      packSourceLabel: 'Local file',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    build: {
      cards: {
        startingCardIds: ['domain-valor-bare-bones', 'missing-card', 'domain-codex-book-of-ava'],
        ownedCardRecords: [
          {
            cardId: ' domain-codex-book-of-ava ',
            sourceKind: ' leveling ',
            sourceId: ' level:2:domain-card:1 ',
            requestId: ' request:level:2:domain-card:1 ',
            appliedAtLevel: 2.9,
          },
          {
            cardId: 'domain-codex-book-of-ava',
            sourceKind: 'duplicate',
          },
          {
            cardId: 'missing-card',
          },
        ],
      },
      owned: [' domain-blade-get-back-up ', 'domain-blade-get-back-up', ''],
      loadout: [' domain-valor-bare-bones ', 'domain-blade-get-back-up', ''],
      vault: [' domain-codex-book-of-ava ', 'domain-blade-get-back-up', ''],
      resources: {
        maxStress: 2,
      },
    },
    advancement: {
      level: 1,
      tierStates: {},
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
    play: {},
    notes: {
      text: '',
    },
  })));

  const build = characterManager.getSnapshot().document.build;

  assert.deepEqual(build.cards, {
    owned: ['domain-blade-get-back-up', 'domain-valor-bare-bones', 'domain-codex-book-of-ava'],
    loadout: ['domain-valor-bare-bones', 'domain-blade-get-back-up'],
    vault: ['domain-codex-book-of-ava'],
    startingCardIds: ['domain-valor-bare-bones', 'domain-codex-book-of-ava'],
    ownedCardRecords: [{
      cardId: 'domain-codex-book-of-ava',
      sourceKind: 'leveling',
      sourceId: 'level:2:domain-card:1',
      requestId: 'request:level:2:domain-card:1',
      appliedAtLevel: 2,
    }],
  });
  assert.equal('owned' in build, false);
  assert.equal('loadout' in build, false);
  assert.equal('vault' in build, false);

  await characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
    schemaVersion: 1,
    metadata: {
      name: 'Missing Cards Character',
      packId: 'core',
      packName: 'Core',
      packVersion: '1.0.0',
      packSourceLabel: 'Local file',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    build: {
      traits: {
        agility: 0,
        strength: 0,
        finesse: 0,
        instinct: 0,
        presence: 0,
        knowledge: 0,
      },
    },
    advancement: {
      level: 1,
      tierStates: {},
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
    play: {},
    notes: {
      text: '',
    },
  })));

  assert.deepEqual(characterManager.getSnapshot().document.build.cards, {
    owned: [],
    loadout: [],
    vault: [],
  });
});

test('normalizes missing and legacy custom content fields into build.customContent during import', async () => {
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });

  await characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
    schemaVersion: 1,
    metadata: {
      name: 'Legacy Custom Content Character',
      packId: 'core',
      packName: 'Core',
      packVersion: '1.0.0',
      packSourceLabel: 'Local file',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    build: {
      weapons: [
        {
          id: ' custom-sky-hammer ',
          name: ' Custom Sky Hammer ',
          description: ' Legacy weapon description ',
          slot: 'primary',
          traitId: 'strength',
        },
        {
          id: 'custom-sky-hammer',
          name: 'Duplicate',
        },
        {
          id: '',
          name: 'Missing Id',
        },
      ],
      armor: [
        {
          id: ' custom-ward-plate ',
          name: ' Custom Ward Plate ',
          description: ' Legacy armor description ',
          armorScore: 4,
        },
      ],
      items: [
        {
          id: ' custom-ration-pack ',
          name: ' Custom Ration Pack ',
          description: ' Legacy item description ',
          itemType: 'loot',
        },
      ],
      effects: [
        {
          id: ' custom-effect-presence ',
          sourceKind: 'custom-content',
          sourceId: 'custom-effect-presence',
          sourceLabel: 'Presence Aura',
          description: ' Legacy effect description ',
          target: 'trait.presence',
          ...addFixedAmount(1),
          duration: 'until_removed',
        },
        {
          id: 'invalid-effect',
          sourceKind: 'custom-content',
          sourceId: 'invalid-effect',
          value: 1,
        },
      ],
    },
    advancement: {
      level: 1,
      tierStates: {},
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
    play: {},
    notes: {
      text: '',
    },
  })));

  const build = characterManager.getSnapshot().document.build;

  assert.deepEqual(build.customContent, {
    weapons: [{
      id: 'custom-sky-hammer',
      name: 'Custom Sky Hammer',
      description: 'Legacy weapon description',
      slot: 'primary',
      traitId: 'strength',
    }],
    armor: [{
      id: 'custom-ward-plate',
      name: 'Custom Ward Plate',
      description: 'Legacy armor description',
      armorScore: 4,
    }],
    items: [{
      id: 'custom-ration-pack',
      name: 'Custom Ration Pack',
      description: 'Legacy item description',
      text: 'Legacy item description',
      itemType: 'loot',
    }],
    effects: [{
      id: ' custom-effect-presence ',
      sourceKind: 'custom-content',
      sourceId: 'custom-effect-presence',
      sourceLabel: 'Presence Aura',
      description: 'Legacy effect description',
      target: 'trait.presence',
      ...addFixedAmount(1),
      duration: 'until_removed',
    }],
  });
  assert.equal('weapons' in build, false);
  assert.equal('armor' in build, false);
  assert.equal('items' in build, false);
  assert.equal('effects' in build, false);

  await characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
    schemaVersion: 1,
    metadata: {
      name: 'Missing Custom Content Character',
      packId: 'core',
      packName: 'Core',
      packVersion: '1.0.0',
      packSourceLabel: 'Local file',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    build: {
      traits: {
        agility: 0,
        strength: 0,
        finesse: 0,
        instinct: 0,
        presence: 0,
        knowledge: 0,
      },
    },
    advancement: {
      level: 1,
      tierStates: {},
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
    play: {},
    notes: {
      text: '',
    },
  })));

  assert.deepEqual(characterManager.getSnapshot().document.build.customContent, {
    weapons: [],
    armor: [],
    items: [],
    effects: [],
  });
});

test('normalizes missing and malformed experiences into build.experiences during import', async () => {
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });

  await characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
    schemaVersion: 1,
    metadata: {
      name: 'Malformed Experiences Character',
      packId: 'core',
      packName: 'Core',
      packVersion: '1.0.0',
      packSourceLabel: 'Local file',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    build: {
      experiences: [
        {
          id: ' exp-scout ',
          name: ' Scout ',
          description: ' Reads the trail ',
          sourceKind: ' starting ',
          sourceId: ' character-creation ',
          requestId: ' request:experience:1 ',
        },
        {
          id: 'exp-scout',
          name: 'Duplicate',
          sourceKind: 'starting',
          sourceId: 'character-creation',
        },
        {
          id: 'missing-name',
          name: ' ',
          sourceKind: 'starting',
          sourceId: 'character-creation',
        },
        {
          id: 'missing-source-kind',
          name: 'Missing Source Kind',
          sourceKind: '',
          sourceId: 'character-creation',
        },
        {
          id: 'missing-source-id',
          name: 'Missing Source Id',
          sourceKind: 'starting',
          sourceId: '',
        },
        null,
        'not-an-experience',
      ],
    },
    advancement: {
      level: 1,
      tierStates: {},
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
    play: {},
    notes: {
      text: '',
    },
  })));

  assert.deepEqual(characterManager.getSnapshot().document.build.experiences, [{
    id: 'exp-scout',
    name: 'Scout',
    description: 'Reads the trail',
    sourceKind: 'starting',
    sourceId: 'character-creation',
    requestId: 'request:experience:1',
  }]);

  await characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
    schemaVersion: 1,
    metadata: {
      name: 'Missing Experiences Character',
      packId: 'core',
      packName: 'Core',
      packVersion: '1.0.0',
      packSourceLabel: 'Local file',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    build: {
      traits: {
        agility: 0,
        strength: 0,
        finesse: 0,
        instinct: 0,
        presence: 0,
        knowledge: 0,
      },
    },
    advancement: {
      level: 1,
      tierStates: {},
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
    play: {},
    notes: {
      text: '',
    },
  })));

  assert.deepEqual(characterManager.getSnapshot().document.build.experiences, []);
});

test('normalizes missing and malformed feature build choices during import', async () => {
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });

  await characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
    schemaVersion: 1,
    metadata: {
      name: 'Feature Choices Character',
      packId: 'core',
      packName: 'Core',
      packVersion: '1.0.0',
      packSourceLabel: 'Local file',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    build: {
      featureBuildChoices: [
        {
          id: ' elementalist:element ',
          sourceKind: ' class ',
          sourceId: ' sorcerer ',
          featureId: ' elementalist ',
          buildChoiceId: ' element ',
          value: 'fire',
        },
        {
          id: 'elementalist:element',
          sourceKind: 'class',
          sourceId: 'sorcerer',
          featureId: 'elementalist',
          buildChoiceId: 'duplicate',
          value: 'air',
        },
        {
          id: 'missing-value',
          sourceKind: 'class',
          sourceId: 'sorcerer',
          featureId: 'elementalist',
          buildChoiceId: 'element',
        },
        {
          id: '',
          sourceKind: 'ancestry',
          sourceId: 'clank',
          featureId: 'purposeful-design',
          buildChoiceId: 'experience',
          value: 'Smith',
        },
      ],
    },
    advancement: {
      level: 1,
      tierStates: {},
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
    play: {},
    notes: {
      text: '',
    },
  })));

  assert.deepEqual(characterManager.getSnapshot().document.build.featureBuildChoices, [{
    id: 'elementalist:element',
    sourceKind: 'class',
    sourceId: 'sorcerer',
    featureId: 'elementalist',
    buildChoiceId: 'element',
    value: 'fire',
  }]);

  await characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
    schemaVersion: 1,
    metadata: {
      name: 'Missing Feature Choices Character',
      packId: 'core',
      packName: 'Core',
      packVersion: '1.0.0',
      packSourceLabel: 'Local file',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    build: {},
    advancement: {
      level: 1,
      tierStates: {},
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
    play: {},
    notes: {
      text: '',
    },
  })));

  assert.deepEqual(characterManager.getSnapshot().document.build.featureBuildChoices, []);
});

test('normalizes missing and malformed character profiles during import', async () => {
  const managers = createManagers();
  const { characterManager, classFeatureManager } = managers;

  await characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
    schemaVersion: 1,
    metadata: {
      name: 'Missing Runtime Character',
      packId: 'core',
      packName: 'Core',
      packVersion: '1.0.0',
      packSourceLabel: 'Local file',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    build: {},
    advancement: {
      level: 1,
      tierStates: {},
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
    play: {},
    notes: {
      text: '',
    },
  })));
  classFeatureManager.reconcileProfiles();

  assert.deepEqual(characterManager.getSnapshot().document.runtime, {
    profiles: [{
      id: 'primary',
      kind: 'character',
      label: 'Normal',
      base: {
        sourceKind: 'character',
        traits: {
          agility: 0,
          strength: 0,
          finesse: 0,
          instinct: 0,
          presence: 0,
          knowledge: 0,
        },
        combat: {
          proficiency: 1,
        },
        resources: {},
      },
      playState: {
        markedHitPoints: 0,
        markedStress: 0,
        markedArmorSlots: 0,
        hope: 0,
        goldHandfuls: 0,
      },
      progression: {
        selectedOptionIds: [],
        resolvedRequestIds: [],
        contributionIds: [],
      },
    }],
  });

  await characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
    schemaVersion: 1,
    metadata: {
      name: 'Runtime Character',
      packId: 'core',
      packName: 'Core',
      packVersion: '1.0.0',
      packSourceLabel: 'Local file',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    build: {},
    advancement: {
      level: 1,
      tierStates: {},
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
      profiles: [
        {
          id: ' primary ',
          kind: 'alternateForm',
          base: {
            form: 'wolf',
            combat: {
              proficiency: 'not-a-number',
            },
          },
          playState: {
            markedStress: 1,
          },
          progression: {
            selectedOptionIds: [' beastform-choice ', 'beastform-choice', ''],
            resolvedRequestIds: [' request:1 '],
            contributionIds: [' contribution:1 '],
            history: [{ level: 2 }],
          },
        },
        {
          id: ' beastform ',
          kind: ' alternateForm ',
          base: {
            sourceKind: 'class',
            sourceId: 'druid',
            externalSectionId: 'druid-beastform',
          },
          playState: {
            markedStress: 2,
          },
          progression: {
            selectedOptionIds: [' beastform-tier-1 '],
            resolvedRequestIds: [' request:beastform '],
            contributionIds: [' contribution:beastform '],
            history: [{ level: 3 }],
          },
        },
        {
          id: '',
          kind: 'companion',
        },
        {
          id: 'beastform',
          kind: 'duplicate',
        },
      ],
    },
    play: {},
    notes: {
      text: '',
    },
  })));

  assert.deepEqual(characterManager.getSnapshot().document.runtime, {
    profiles: [
      {
        id: 'primary',
        kind: 'character',
        label: 'Normal',
        base: {
          sourceKind: 'character',
          form: 'wolf',
          traits: {
            agility: 0,
            strength: 0,
            finesse: 0,
            instinct: 0,
            presence: 0,
            knowledge: 0,
          },
          combat: {
            proficiency: 1,
          },
          resources: {},
        },
        playState: {
          markedHitPoints: 0,
          markedStress: 1,
          markedArmorSlots: 0,
          hope: 0,
          goldHandfuls: 0,
        },
        progression: {
          selectedOptionIds: ['beastform-choice'],
          resolvedRequestIds: ['request:1'],
          contributionIds: ['contribution:1'],
        },
      },
      {
        id: 'beastform',
        kind: 'alternateForm',
        base: {
          sourceKind: 'class',
          sourceId: 'druid',
          externalSectionId: 'druid-beastform',
          traits: {},
          combat: {},
          resources: {},
        },
        playState: {
          markedHitPoints: 0,
          markedStress: 2,
          markedArmorSlots: 0,
          hope: 0,
          goldHandfuls: 0,
        },
        progression: {
          selectedOptionIds: ['beastform-tier-1'],
          resolvedRequestIds: ['request:beastform'],
          contributionIds: ['contribution:beastform'],
        },
      },
    ],
  });

  assert.equal(
    managers.derivedDataManager.getSnapshot('primary').values['combat.proficiency'].value,
    1,
  );
});

test('character profile owner initializes imported primary resources when maximums are known', async () => {
  const managers = createManagers();
  const { characterManager, classFeatureManager } = managers;

  await characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
    schemaVersion: 1,
    metadata: {
      name: 'Runtime Defaults Character',
      packId: 'core',
      packName: 'Core',
      packVersion: '1.0.0',
      packSourceLabel: 'Local file',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    build: {
      classState: {
        primary: {
          slot: 'primary',
          source: 'base',
          classId: 'bard',
        },
        secondary: {
          slot: 'secondary',
          source: 'multiclass',
          enabled: false,
        },
      },
      equipment: {
        availableArmorIds: ['chainmail-armor'],
        equipped: {
          armorId: 'chainmail-armor',
        },
      },
    },
    advancement: {
      level: 1,
      tierStates: {},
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
        playState: {
          markedStress: 0,
        },
        progression: {
          selectedOptionIds: [],
          resolvedRequestIds: [],
          contributionIds: [],
        },
      }],
    },
    play: {},
    notes: {
      text: '',
    },
  })));

  classFeatureManager.reconcileProfiles();

  assert.deepEqual(classFeatureManager.getPrimaryProfilePlayState(), {
    markedHitPoints: 5,
    markedStress: 0,
    markedArmorSlots: 4,
    hope: 2,
    goldHandfuls: 0,
  });
});

test('equipment manager exposes pack-backed catalog and selected summary queries', () => {
  const managers = createManagers();

  managers.classManager.setPrimaryClass('guardian');
  managers.equipmentManager.setEquippedPrimaryWeapon('battleaxe');
  managers.equipmentManager.setEquippedArmor('chainmail-armor');
  managers.equipmentManager.addItemToAvailable('attune-potion', 2);

  const suggested = managers.equipmentManager.getSuggestedEquipment();
  const summary = managers.equipmentManager.getSelectedEquipmentSummary();

  assert.ok(managers.equipmentManager.getPrimaryWeaponCatalog().some((entry) => entry.id === 'battleaxe'));
  assert.ok(managers.equipmentManager.getSecondaryWeaponCatalog().some((entry) => entry.id === 'shortsword'));
  assert.ok(managers.equipmentManager.getArmorCatalog().some((entry) => entry.id === 'chainmail-armor'));
  assert.ok(managers.equipmentManager.getItemCatalog().some((entry) => entry.id === 'attune-potion'));
  assert.ok(suggested.some((entry) => entry.id === 'battleaxe' && entry.suggestedSlot === 'primaryWeapon'));
  assert.ok(suggested.some((entry) => entry.id === 'chainmail-armor' && entry.suggestedSlot === 'armor'));
  assert.equal(summary.primaryWeapon?.title, 'Battleaxe');
  assert.equal(summary.armor?.title, 'Chainmail Armor');
  assert.deepEqual(summary.items.map((item) => ({
    itemId: item.itemId,
    quantity: item.quantity,
    title: item.entry?.title,
  })), [
    {
      itemId: 'attune-potion',
      quantity: 2,
      title: 'Attune Potion',
    },
  ]);
});

test('equipment manager exposes non-slot weapon metadata from the catalog contract', () => {
  const pack = cloneRuntimePack();
  const wheelchair = (pack.weapons as Array<Record<string, unknown>>).find((entry) => entry.id === 'light-frame-wheelchair');
  assert.ok(wheelchair);
  wheelchair.doesNotOccupyWeaponSlot = true;

  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });
  const derivedDataManager = new DerivedDataManager({ eventBus, characterManager });
  const equipmentManager = new EquipmentManager({
    characterManager,
    derivedDataManager,
    resolveActivePackData: () => pack,
  });

  const nonSlotWeapon = [
    ...equipmentManager.getPrimaryWeaponCatalog(),
    ...equipmentManager.getSecondaryWeaponCatalog(),
  ].find((entry) => entry.id === 'light-frame-wheelchair');
  const normalWeapon = equipmentManager.getPrimaryWeaponCatalog().find((entry) => entry.id === 'battleaxe');

  assert.equal(nonSlotWeapon?.doesNotOccupyWeaponSlot, true);
  assert.equal(normalWeapon?.doesNotOccupyWeaponSlot, undefined);
});

test('equipment manager owns basic availability and equipped mutations', () => {
  const managers = createManagers();

  managers.classManager.setPrimaryClass('guardian');
  managers.equipmentManager.addWeaponToAvailable(' broadsword ');
  managers.equipmentManager.addWeaponToAvailable('broadsword');
  managers.equipmentManager.setEquippedPrimaryWeapon('broadsword');
  managers.equipmentManager.setEquippedSecondaryWeapon(' shortsword ');
  managers.equipmentManager.addArmorToAvailable('chainmail-armor');
  managers.equipmentManager.setEquippedArmor('chainmail-armor');
  managers.equipmentManager.addItemToAvailable('attune-potion', 2);
  managers.equipmentManager.addItemToAvailable('attune-potion');

  assert.deepEqual(managers.equipmentManager.getEquipmentState(), {
    availableWeaponIds: ['broadsword', 'shortsword'],
    availableArmorIds: ['chainmail-armor'],
    availableItems: [{ itemId: 'attune-potion', quantity: 3 }],
    equipped: {
      activeNonSlotWeaponIds: [],
      primaryWeaponId: 'broadsword',
      secondaryWeaponId: 'shortsword',
      armorId: 'chainmail-armor',
    },
  });

  managers.equipmentManager.removeWeaponFromAvailable('broadsword');
  managers.equipmentManager.removeArmorFromAvailable('chainmail-armor');
  managers.equipmentManager.removeItemFromAvailable('attune-potion');

  assert.deepEqual(managers.equipmentManager.getEquipmentState(), {
    availableWeaponIds: ['shortsword'],
    availableArmorIds: [],
    availableItems: [],
    equipped: {
      activeNonSlotWeaponIds: [],
      secondaryWeaponId: 'shortsword',
    },
  });

  managers.equipmentManager.setEquippedSecondaryWeapon(' ');
  managers.equipmentManager.addSuggestedEquipment('battleaxe');

  assert.deepEqual(managers.equipmentManager.getEquipmentState(), {
    availableWeaponIds: ['shortsword', 'battleaxe'],
    availableArmorIds: [],
    availableItems: [],
    equipped: { activeNonSlotWeaponIds: [] },
  });
});

test('equipment manager adds starting entries to available inventory without equipping', () => {
  const managers = createManagers();
  const startingItems: CharacterStartingEquipmentEntry[] = [
    { kind: 'weapon', equipmentId: 'battleaxe', quantity: 1 },
    { kind: 'armor', equipmentId: 'leather-armor', quantity: 1 },
    { kind: 'item', equipmentId: 'torch', quantity: 2 },
    { kind: 'item', equipmentId: 'minor-stamina-potion', quantity: 3 },
    { kind: 'item', equipmentId: 'minor-stamina-potion', quantity: 1 },
  ];

  managers.equipmentManager.addAndEquipCatalogEntry('broadsword');
  managers.equipmentManager.addAndEquipCatalogEntry('shortsword');
  managers.equipmentManager.addAndEquipCatalogEntry('chainmail-armor');
  const state = managers.equipmentManager.addStartingItems(startingItems);

  assert.deepEqual(state, {
    availableWeaponIds: ['broadsword', 'shortsword', 'battleaxe'],
    availableArmorIds: ['chainmail-armor', 'leather-armor'],
    availableItems: [
      { itemId: 'torch', quantity: 2 },
      { itemId: 'minor-stamina-potion', quantity: 4 },
    ],
    equipped: {
      activeNonSlotWeaponIds: [],
      primaryWeaponId: 'broadsword',
      secondaryWeaponId: 'shortsword',
      armorId: 'chainmail-armor',
    },
  });
  assert.deepEqual(managers.characterManager.getSnapshot().document.build.equipment.availableItems, state.availableItems);
});

test('equipment manager marks starting item set and guards repeated adds for the same set', () => {
  const managers = createManagers();
  const startingItems: CharacterStartingEquipmentEntry[] = [
    { kind: 'weapon', equipmentId: 'battleaxe', quantity: 1 },
    { kind: 'armor', equipmentId: 'chainmail-armor', quantity: 1 },
    { kind: 'item', equipmentId: 'torch', quantity: 1 },
    { kind: 'item', equipmentId: 'minor-health-potion', quantity: 2 },
  ];
  const startingSet = {
    classId: 'guardian',
    setKey: 'primaryClass:guardian:startingItems',
  };

  managers.equipmentManager.addStartingItems(startingItems, startingSet);
  const state = managers.equipmentManager.addStartingItems(startingItems, startingSet);

  assert.equal(managers.equipmentManager.hasStartingItemSet(startingSet.setKey), true);
  assert.deepEqual({
    ...state,
    startingItemSets: state.startingItemSets?.map((entry) => ({
      ...entry,
      addedAt: 'timestamp',
    })),
  }, {
    availableWeaponIds: ['battleaxe'],
    availableArmorIds: ['chainmail-armor'],
    availableItems: [
      { itemId: 'torch', quantity: 1 },
      { itemId: 'minor-health-potion', quantity: 2 },
    ],
    equipped: { activeNonSlotWeaponIds: [] },
    startingItemSets: [{
      setKey: startingSet.setKey,
      classId: startingSet.classId,
      addedAt: 'timestamp',
      entries: startingItems,
    }],
  });
});

test('adding starting items stores reversible starting set entries', () => {
  const managers = createManagers();

  managers.equipmentManager.addWeaponToAvailable('battleaxe');
  const state = managers.equipmentManager.addStartingItems([
    { kind: 'weapon', equipmentId: 'battleaxe', quantity: 1 },
    { kind: 'weapon', equipmentId: 'shortsword', quantity: 1 },
    { kind: 'armor', equipmentId: 'chainmail-armor', quantity: 1 },
    { kind: 'item', equipmentId: 'minor-health-potion', quantity: 2 },
  ], {
    classId: 'guardian',
    setKey: 'primaryClass:guardian:startingItems',
  });

  assert.deepEqual(state.startingItemSets?.map((entry) => ({
    ...entry,
    addedAt: 'timestamp',
  })), [{
    setKey: 'primaryClass:guardian:startingItems',
    classId: 'guardian',
    addedAt: 'timestamp',
    entries: [
      { kind: 'weapon', equipmentId: 'shortsword', quantity: 1 },
      { kind: 'armor', equipmentId: 'chainmail-armor', quantity: 1 },
      { kind: 'item', equipmentId: 'minor-health-potion', quantity: 2 },
    ],
  }]);
});

test('changing primary class removes reversible starting items and enables the new class add flow', () => {
  const managers = createManagers();

  managers.classManager.setPrimaryClass('guardian');
  managers.equipmentManager.addWeaponToAvailable('battleaxe');
  managers.equipmentManager.addItemToAvailable('minor-health-potion', 5);
  managers.equipmentManager.addItemToAvailable('attune-potion', 1);
  managers.equipmentManager.addStartingItems([
    { kind: 'weapon', equipmentId: 'battleaxe', quantity: 1 },
    { kind: 'weapon', equipmentId: 'shortsword', quantity: 1 },
    { kind: 'armor', equipmentId: 'chainmail-armor', quantity: 1 },
    { kind: 'item', equipmentId: 'minor-health-potion', quantity: 2 },
    { kind: 'item', equipmentId: 'torch', quantity: 1 },
  ], {
    classId: 'guardian',
    setKey: 'primaryClass:guardian:startingItems',
  });

  managers.classManager.setPrimaryClass('bard');

  const equipmentState = managers.equipmentManager.getEquipmentState();
  assert.deepEqual(equipmentState.availableWeaponIds, ['battleaxe']);
  assert.deepEqual(equipmentState.availableArmorIds, []);
  assert.deepEqual(equipmentState.availableItems, [
    { itemId: 'minor-health-potion', quantity: 5 },
    { itemId: 'attune-potion', quantity: 1 },
  ]);
  assert.equal(equipmentState.startingItemSets, undefined);

  const bardModel = readStartingItemsPanelModel(readRuntimePack(), 'bard', {}, equipmentState);
  assert.equal(bardModel.alreadyAdded, false);
  assert.equal(bardModel.canAdd, true);
});

test('equipment manager enforces slot and two-handed equip rules', () => {
  const managers = createManagers();

  managers.equipmentManager.setEquippedPrimaryWeapon('battleaxe');
  const blockedSecondary = managers.equipmentManager.setEquippedSecondaryWeapon('shortsword');

  assert.deepEqual(blockedSecondary, {
    availableWeaponIds: ['battleaxe'],
    availableArmorIds: [],
    availableItems: [],
    equipped: {
      activeNonSlotWeaponIds: [],
      primaryWeaponId: 'battleaxe',
    },
  });

  const secondaryAction = managers.equipmentManager.getEquipmentActionInfo('shortsword');
  assert.equal(secondaryAction.canAdd, true);
  assert.equal(secondaryAction.canAddAndEquip, false);
  assert.ok(secondaryAction.note?.includes('two-handed primary weapon'));

  managers.equipmentManager.setEquippedPrimaryWeapon('broadsword');
  managers.equipmentManager.setEquippedSecondaryWeapon('shortsword');
  const primaryAction = managers.equipmentManager.getEquipmentActionInfo('battleaxe');
  assert.equal(primaryAction.canAddAndEquip, true);
  assert.ok(primaryAction.note?.includes('clear Shortsword from secondary'));

  managers.equipmentManager.addAndEquipCatalogEntry('battleaxe');

  assert.deepEqual(managers.equipmentManager.getEquipmentState(), {
    availableWeaponIds: ['battleaxe', 'broadsword', 'shortsword'],
    availableArmorIds: [],
    availableItems: [],
    equipped: {
      activeNonSlotWeaponIds: [],
      primaryWeaponId: 'battleaxe',
    },
  });

  managers.equipmentManager.setEquippedPrimaryWeapon('shortsword');
  managers.equipmentManager.setEquippedArmor('battleaxe');

  assert.deepEqual(managers.equipmentManager.getEquipmentState().equipped, {
    activeNonSlotWeaponIds: [],
    primaryWeaponId: 'battleaxe',
  });
});

test('equipment manager supports add-and-equip actions and inline notes', () => {
  const managers = createManagers();

  managers.equipmentManager.addAndEquipCatalogEntry('broadsword');
  managers.equipmentManager.addAndEquipCatalogEntry('shortsword');
  managers.equipmentManager.addAndEquipCatalogEntry('chainmail-armor');

  assert.deepEqual(managers.equipmentManager.getEquipmentState(), {
    availableWeaponIds: ['broadsword', 'shortsword'],
    availableArmorIds: ['chainmail-armor'],
    availableItems: [],
    equipped: {
      activeNonSlotWeaponIds: [],
      primaryWeaponId: 'broadsword',
      secondaryWeaponId: 'shortsword',
      armorId: 'chainmail-armor',
    },
  });

  const primaryReplacement = managers.equipmentManager.getEquipmentActionInfo('battleaxe');
  assert.equal(primaryReplacement.canAddAndEquip, true);
  assert.ok(primaryReplacement.note?.includes('replace Broadsword as primary weapon'));
  assert.ok(primaryReplacement.note?.includes('clear Shortsword from secondary'));

  const secondaryReplacement = managers.equipmentManager.getEquipmentActionInfo('improved-shortsword');
  assert.equal(secondaryReplacement.canAddAndEquip, true);
  assert.ok(secondaryReplacement.note?.includes('replace Shortsword as secondary weapon'));

  const armorReplacement = managers.equipmentManager.getEquipmentActionInfo('improved-chainmail-armor');
  assert.equal(armorReplacement.canAddAndEquip, true);
  assert.ok(armorReplacement.note?.includes('replace Chainmail Armor as armor'));

  managers.equipmentManager.addAndEquipCatalogEntry('improved-shortsword');
  managers.equipmentManager.addAndEquipCatalogEntry('improved-chainmail-armor');

  assert.deepEqual(managers.equipmentManager.getEquipmentState(), {
    availableWeaponIds: ['broadsword', 'shortsword', 'improved-shortsword'],
    availableArmorIds: ['chainmail-armor', 'improved-chainmail-armor'],
    availableItems: [],
    equipped: {
      activeNonSlotWeaponIds: [],
      primaryWeaponId: 'broadsword',
      secondaryWeaponId: 'improved-shortsword',
      armorId: 'improved-chainmail-armor',
    },
  });

  managers.equipmentManager.addAndEquipCatalogEntry('battleaxe');
  const blockedSecondary = managers.equipmentManager.addAndEquipCatalogEntry('shortsword');

  assert.deepEqual(blockedSecondary, {
    availableWeaponIds: ['broadsword', 'shortsword', 'improved-shortsword', 'battleaxe'],
    availableArmorIds: ['chainmail-armor', 'improved-chainmail-armor'],
    availableItems: [],
    equipped: {
      activeNonSlotWeaponIds: [],
      primaryWeaponId: 'battleaxe',
      armorId: 'improved-chainmail-armor',
    },
  });
});

test('equipment manager reconciles passive equipment enhancements from equipped and carried gear', () => {
  const managers = createManagers();

  managers.equipmentManager.addWeaponToAvailable('broadsword');
  assert.deepEqual(managers.derivedDataManager.getSnapshot().contributions, []);

  managers.equipmentManager.setEquippedPrimaryWeapon('broadsword');
  managers.equipmentManager.setEquippedArmor('chainmail-armor');
  managers.equipmentManager.addItemToAvailable('attune-relic', 1);

  const contributions = managers.derivedDataManager.getSnapshot().contributions;
  assert.deepEqual(contributions.map((entry) => ({
    id: entry.id,
    sourceKind: entry.sourceKind,
    sourceId: entry.sourceId,
    target: entry.target,
    value: readSignedFixedAmount(entry),
    duration: entry.duration,
  })), [
    {
      id: 'equipment:broadsword:broadsword-reliable:1',
      sourceKind: 'equipment',
      sourceId: 'broadsword',
      target: 'combat.attack_roll',
      value: 1,
      duration: 'until_removed',
    },
    {
      id: 'equipment:chainmail-armor:chainmail-armor-heavy:1',
      sourceKind: 'equipment',
      sourceId: 'chainmail-armor',
      target: 'combat.evasion',
      value: -1,
      duration: 'until_removed',
    },
    {
      id: 'equipment:attune-relic:attune-relic-effect:1',
      sourceKind: 'equipment',
      sourceId: 'attune-relic',
      target: 'trait.instinct',
      value: 1,
      duration: 'until_removed',
    },
  ]);

  managers.equipmentManager.setEquippedPrimaryWeapon(' ');
  managers.equipmentManager.removeArmorFromAvailable('chainmail-armor');
  managers.equipmentManager.removeItemFromAvailable('attune-relic');

  assert.deepEqual(managers.derivedDataManager.getSnapshot().contributions, []);
});

test('equipment manager reconciles passive enhancements from custom equipment through the shared enhancement boundary', () => {
  const managers = createAppManagers();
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
    tier: 1,
    enhancements: managers.customContentManager.createEquipmentEnhancementsFromEditor('weapon', {
      enabled: true,
      target: 'combat.attack_roll',
      ...addFixedAmount(2),
      duration: 'while_equipped',
    }),
  });
  const customItem = managers.customContentManager.createCustomItem({
    name: 'Moonlit Charm',
    itemType: 'loot',
    text: 'A charm that sharpens instinct.',
    enhancements: managers.customContentManager.createEquipmentEnhancementsFromEditor('item', {
      enabled: true,
      target: 'trait.instinct',
      ...addFixedAmount(1),
      duration: 'while_carried',
    }),
  });

  managers.equipmentManager.addWeaponToAvailable(customWeapon.id);
  managers.equipmentManager.setEquippedPrimaryWeapon(customWeapon.id);
  managers.equipmentManager.addItemToAvailable(customItem.id, 1);

  assert.deepEqual(
    managers.derivedDataManager.getSnapshot().contributions.map((entry) => ({
      sourceId: entry.sourceId,
      target: entry.target,
      value: readSignedFixedAmount(entry),
      duration: entry.duration,
    })),
    [
      {
        sourceId: customWeapon.id,
        target: 'combat.attack_roll',
        value: 2,
        duration: 'until_removed',
      },
      {
        sourceId: customItem.id,
        target: 'trait.instinct',
        value: 1,
        duration: 'until_removed',
      },
    ],
  );
});

test('custom equipment deletion cleans equipment references and reconciles passive contributions', () => {
  const managers = createAppManagers();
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
    tier: 1,
    enhancements: managers.customContentManager.createEquipmentEnhancementsFromEditor('weapon', {
      enabled: true,
      target: 'combat.attack_roll',
      ...addFixedAmount(2),
      duration: 'while_equipped',
    }),
  });
  const customArmor = managers.customContentManager.createCustomArmor({
    name: 'Mistmail',
    armorScore: 2,
    armorSlots: 2,
    tier: 1,
    baseThresholds: {
      minor: 0,
      major: 4,
      severe: 9,
    },
    enhancements: managers.customContentManager.createEquipmentEnhancementsFromEditor('armor', {
      enabled: true,
      target: 'combat.armor_score',
      ...addFixedAmount(1),
      duration: 'while_equipped',
    }),
  });
  const customItem = managers.customContentManager.createCustomItem({
    name: 'Moonlit Charm',
    itemType: 'loot',
    text: 'A charm that sharpens instinct.',
    enhancements: managers.customContentManager.createEquipmentEnhancementsFromEditor('item', {
      enabled: true,
      target: 'trait.instinct',
      ...addFixedAmount(1),
      duration: 'while_carried',
    }),
  });

  managers.equipmentManager.setEquippedPrimaryWeapon(customWeapon.id);
  managers.equipmentManager.setEquippedArmor(customArmor.id);
  managers.equipmentManager.addItemToAvailable(customItem.id, 2);

  const passiveContributionsBeforeDelete = managers.derivedDataManager.getSnapshot().contributions;
  assert.deepEqual(
    passiveContributionsBeforeDelete.map((entry) => ({
      sourceId: entry.sourceId,
      target: entry.target,
      value: readSignedFixedAmount(entry),
      duration: entry.duration,
    })),
    [
      {
        sourceId: customWeapon.id,
        target: 'combat.attack_roll',
        value: 2,
        duration: 'until_removed',
      },
      {
        sourceId: customArmor.id,
        target: 'combat.armor_score',
        value: 1,
        duration: 'until_removed',
      },
      {
        sourceId: customItem.id,
        target: 'trait.instinct',
        value: 1,
        duration: 'until_removed',
      },
    ],
  );

  assert.equal(managers.customContentManager.deleteCustomRecord(customWeapon.id), true);
  assert.deepEqual(managers.characterManager.getEquipmentState(), {
    availableWeaponIds: [],
    availableArmorIds: [customArmor.id],
    availableItems: [{ itemId: customItem.id, quantity: 2 }],
    equipped: {
      activeNonSlotWeaponIds: [],
      armorId: customArmor.id,
    },
  });
  assert.deepEqual(
    managers.derivedDataManager.getSnapshot().contributions.map((entry) => ({
      sourceId: entry.sourceId,
      target: entry.target,
      value: readSignedFixedAmount(entry),
      duration: entry.duration,
    })),
    [
      {
        sourceId: customArmor.id,
        target: 'combat.armor_score',
        value: 1,
        duration: 'until_removed',
      },
      {
        sourceId: customItem.id,
        target: 'trait.instinct',
        value: 1,
        duration: 'until_removed',
      },
    ],
  );

  assert.equal(managers.customContentManager.deleteCustomRecord(customArmor.id), true);
  assert.deepEqual(managers.characterManager.getEquipmentState(), {
    availableWeaponIds: [],
    availableArmorIds: [],
    availableItems: [{ itemId: customItem.id, quantity: 2 }],
    equipped: { activeNonSlotWeaponIds: [] },
  });
  assert.deepEqual(
    managers.derivedDataManager.getSnapshot().contributions.map((entry) => ({
      sourceId: entry.sourceId,
      target: entry.target,
      value: readSignedFixedAmount(entry),
      duration: entry.duration,
    })),
    [
      {
        sourceId: customItem.id,
        target: 'trait.instinct',
        value: 1,
        duration: 'until_removed',
      },
    ],
  );

  assert.equal(managers.customContentManager.deleteCustomRecord(customItem.id), true);

  assert.deepEqual(managers.characterManager.getEquipmentState(), {
    availableWeaponIds: [],
    availableArmorIds: [],
    availableItems: [],
    equipped: { activeNonSlotWeaponIds: [] },
  });
  assert.deepEqual(
    managers.derivedDataManager.getSnapshot().contributions,
    [],
  );
});

test('equipment manager does not auto-apply triggered or consumable item effects', () => {
  const managers = createManagers();

  managers.equipmentManager.setEquippedPrimaryWeapon('greatsword');
  managers.equipmentManager.addItemToAvailable('attune-potion', 2);

  assert.deepEqual(managers.derivedDataManager.getSnapshot().contributions, []);
});

test('equipment view shows readable passive and triggered effect summaries', () => {
  const catalog = readEquipmentViewCatalog(readRuntimePack(), 'guardian');

  assert.ok(catalog.byId.get('broadsword')?.featureLines.some((line) => line === '+1 to attack rolls'));
  assert.ok(catalog.byId.get('chainmail-armor')?.featureLines.some((line) => line === '-1 to Evasion'));
  assert.ok(catalog.byId.get('greatsword')?.featureLines.some((line) => (
    line === readSourcePack().weapons.find(row=>row.id==='greatsword')!.features[0].text
  )));
});

test('preserves partial class slot progress and classState through local storage reload', { concurrency: false }, async () => {
  const { restore } = installWindow();

  try {
    const initialManagers = createManagers();

    await initialManagers.characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
      schemaVersion: 1,
      metadata: {
        name: 'Partial Class Character',
        packId: 'core',
        packName: 'Core',
        packVersion: '1.0.0',
        packSourceLabel: 'Local file',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      build: {
        classState: {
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
          },
        },
      },
      advancement: {
        level: 1,
        tierStates: {},
        history: [],
        multiclass: {
          availableSlots: 1,
          claimedSlots: 0,
          claims: [],
        },
      },
      enhancements: {
        requests: [],
        contributions: [],
      },
      play: {},
      notes: {
        text: '',
      },
    })));

    const reloadedManagers = createManagers();
    const classState = reloadedManagers.characterManager.getSnapshot().document.build.classState;

    assert.deepEqual(classState, {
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
      },
    });
    assert.equal(reloadedManagers.characterManager.hasSelectedClassAndSubclass(), false);
  } finally {
    restore();
  }
});

test('preserves heritage state through local storage reload', { concurrency: false }, async () => {
  const { restore } = installWindow();

  try {
    const initialManagers = createManagers();

    await initialManagers.characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
      schemaVersion: 1,
      metadata: {
        name: 'Stored Heritage Character',
        packId: 'core',
        packName: 'Core',
        packVersion: '1.0.0',
        packSourceLabel: 'Local file',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      build: {
        heritage: {
          ancestryMode: 'mixed',
          primaryAncestryId: 'human',
          secondaryAncestryId: 'elf',
          selectedAncestryFeatureIds: ['human-feature-1', 'elf-feature-2'],
          communityId: 'ridgeborne',
        },
      },
      advancement: {
        level: 1,
        tierStates: {},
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
      play: {},
      notes: {
        text: '',
      },
    })));

    const reloadedManagers = createManagers();
    const heritage = reloadedManagers.characterManager.getSnapshot().document.build.heritage;

    assert.deepEqual(heritage, {
      ancestryMode: 'mixed',
      primaryAncestryId: 'human',
      secondaryAncestryId: 'elf',
      selectedAncestryFeatureIds: ['human-feature-1', 'elf-feature-2'],
      communityId: 'ridgeborne',
    });
  } finally {
    restore();
  }
});

test('preserves trait state through local storage reload', { concurrency: false }, async () => {
  const { restore } = installWindow();

  try {
    const initialManagers = createManagers();

    await initialManagers.characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
      schemaVersion: 1,
      metadata: {
        name: 'Stored Trait Character',
        packId: 'core',
        packName: 'Core',
        packVersion: '1.0.0',
        packSourceLabel: 'Local file',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      build: {
        traits: {
          agility: 2,
          strength: -1,
          finesse: 1,
          instinct: 0,
          presence: 1,
          knowledge: -1,
        },
      },
      advancement: {
        level: 1,
        tierStates: {},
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
      play: {},
      notes: {
        text: '',
      },
    })));

    const reloadedManagers = createManagers();
    const document = reloadedManagers.characterManager.getSnapshot().document;
    const primaryProfile = document.runtime.profiles.find((profile) => profile.id === 'primary');

    assert.equal('traits' in document.build, false);
    assert.deepEqual(primaryProfile?.base.traits, {
      agility: 0,
      strength: 0,
      finesse: 0,
      instinct: 0,
      presence: 0,
      knowledge: 0,
    });
  } finally {
    restore();
  }
});

test('preserves equipment state through local storage reload', { concurrency: false }, async () => {
  const { restore } = installWindow();

  try {
    const initialManagers = createManagers();

    await initialManagers.characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
      schemaVersion: 1,
      metadata: {
        name: 'Stored Equipment Character',
        packId: 'core',
        packName: 'Core',
        packVersion: '1.0.0',
        packSourceLabel: 'Local file',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      build: {
        equipment: {
          availableWeaponIds: ['longsword', 'shortbow'],
          availableArmorIds: ['gambeson'],
          availableItems: [
            { itemId: 'rope', quantity: 2 },
            { itemId: 'torch', quantity: 3 },
          ],
          equipped: {
            activeNonSlotWeaponIds: [],
            primaryWeaponId: 'longsword',
            secondaryWeaponId: 'shortbow',
            armorId: 'gambeson',
          },
        },
      },
      advancement: {
        level: 1,
        tierStates: {},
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
      play: {},
      notes: {
        text: '',
      },
    })));

    const reloadedManagers = createManagers();
    const equipment = reloadedManagers.characterManager.getSnapshot().document.build.equipment;

    assert.deepEqual(equipment, {
      availableWeaponIds: ['longsword', 'shortbow'],
      availableArmorIds: ['gambeson'],
      availableItems: [
        { itemId: 'rope', quantity: 2 },
        { itemId: 'torch', quantity: 3 },
      ],
      equipped: {
        activeNonSlotWeaponIds: [],
        primaryWeaponId: 'longsword',
        secondaryWeaponId: 'shortbow',
        armorId: 'gambeson',
      },
    });
  } finally {
    restore();
  }
});

test('preserves card state through local storage reload', { concurrency: false }, async () => {
  const { restore } = installWindow();

  try {
    const initialManagers = createManagers();

    await initialManagers.characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
      schemaVersion: 1,
      metadata: {
        name: 'Stored Cards Character',
        packId: 'core',
        packName: 'Core',
        packVersion: '1.0.0',
        packSourceLabel: 'Local file',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      build: {
        cards: {
          owned: ['domain-blade-get-back-up', 'domain-valor-bare-bones', 'domain-codex-book-of-ava'],
          loadout: ['domain-blade-get-back-up', 'domain-valor-bare-bones'],
          vault: ['domain-codex-book-of-ava'],
          startingCardIds: ['domain-blade-get-back-up', 'domain-valor-bare-bones'],
          ownedCardRecords: [{
            cardId: 'domain-codex-book-of-ava',
            sourceKind: 'leveling',
            sourceId: 'level:2:domain-card:1',
            requestId: 'leveling-fixed:level:2:domain-card:1',
            appliedAtLevel: 2,
          }],
        },
      },
      advancement: {
        level: 2,
        tierStates: {},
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
      play: {},
      notes: {
        text: '',
      },
    })));

    const reloadedManagers = createManagers();

    assert.deepEqual(reloadedManagers.characterManager.getSnapshot().document.build.cards, {
      owned: ['domain-blade-get-back-up', 'domain-valor-bare-bones', 'domain-codex-book-of-ava'],
      loadout: ['domain-blade-get-back-up', 'domain-valor-bare-bones'],
      vault: ['domain-codex-book-of-ava'],
      startingCardIds: ['domain-blade-get-back-up', 'domain-valor-bare-bones'],
      ownedCardRecords: [{
        cardId: 'domain-codex-book-of-ava',
        sourceKind: 'leveling',
        sourceId: 'level:2:domain-card:1',
        requestId: 'leveling-fixed:level:2:domain-card:1',
        appliedAtLevel: 2,
      }],
    });
  } finally {
    restore();
  }
});

test('preserves custom content state through local storage reload', { concurrency: false }, async () => {
  const { restore } = installWindow();

  try {
    const initialManagers = createManagers();

    await initialManagers.characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
      schemaVersion: 1,
      metadata: {
        name: 'Stored Custom Content Character',
        packId: 'core',
        packName: 'Core',
        packVersion: '1.0.0',
        packSourceLabel: 'Local file',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      build: {
        customContent: {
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
            sourceKind: 'custom-content',
            sourceId: 'custom-effect-presence',
            sourceLabel: 'Presence Aura',
            target: 'trait.presence',
            ...addFixedAmount(1),
            duration: 'until_removed',
          }],
        },
      },
      advancement: {
        level: 1,
        tierStates: {},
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
      play: {},
      notes: {
        text: '',
      },
    })));

    const reloadedManagers = createManagers();

    assert.deepEqual(reloadedManagers.characterManager.getSnapshot().document.build.customContent, {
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
        sourceKind: 'custom-content',
        sourceId: 'custom-effect-presence',
        sourceLabel: 'Presence Aura',
        target: 'trait.presence',
        ...addFixedAmount(1),
        duration: 'until_removed',
      }],
    });
  } finally {
    restore();
  }
});

test('preserves experience state through local storage reload', { concurrency: false }, async () => {
  const { restore } = installWindow();

  try {
    const initialManagers = createManagers();

    await initialManagers.characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
      schemaVersion: 1,
      metadata: {
        name: 'Stored Experiences Character',
        packId: 'core',
        packName: 'Core',
        packVersion: '1.0.0',
        packSourceLabel: 'Local file',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      build: {
        experiences: [{
          id: 'exp-scout',
          name: 'Scout',
          description: 'Reads the trail',
          sourceKind: 'starting',
          sourceId: 'character-creation',
          requestId: 'request:experience:1',
        }],
      },
      advancement: {
        level: 1,
        tierStates: {},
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
      play: {},
      notes: {
        text: '',
      },
    })));

    const reloadedManagers = createManagers();

    assert.deepEqual(reloadedManagers.characterManager.getSnapshot().document.build.experiences, [{
      id: 'exp-scout',
      name: 'Scout',
      description: 'Reads the trail',
      sourceKind: 'starting',
      sourceId: 'character-creation',
      requestId: 'request:experience:1',
    }]);
  } finally {
    restore();
  }
});

test('preserves feature build choices through local storage reload and export', { concurrency: false }, async () => {
  const { restore } = installWindow();

  try {
    const initialManagers = createManagers();

    initialManagers.characterManager.createNewCharacter('Stored Feature Choices', {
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

    initialManagers.characterManager.replaceFeatureBuildChoices([
      {
        id: 'elementalist:element',
        sourceKind: 'class',
        sourceId: 'sorcerer',
        featureId: 'elementalist',
        buildChoiceId: 'element',
        value: 'fire',
      },
      {
        id: 'strange-patterns:number',
        sourceKind: 'subclass',
        sourceId: 'school-of-knowledge',
        featureId: 'strange-patterns',
        buildChoiceId: 'number',
        value: 7,
      },
    ]);

    const reloadedManagers = createManagers();

    assert.deepEqual(reloadedManagers.characterManager.getFeatureBuildChoices(), [
      {
        id: 'elementalist:element',
        sourceKind: 'class',
        sourceId: 'sorcerer',
        featureId: 'elementalist',
        buildChoiceId: 'element',
        value: 'fire',
      },
      {
        id: 'strange-patterns:number',
        sourceKind: 'subclass',
        sourceId: 'school-of-knowledge',
        featureId: 'strange-patterns',
        buildChoiceId: 'number',
        value: 7,
      },
    ]);

    const exported = JSON.parse(reloadedManagers.characterManager.exportCurrentCharacter().content) as {
      build: {
        featureBuildChoices?: unknown;
      };
    };

    assert.deepEqual(exported.build.featureBuildChoices, [
      {
        id: 'elementalist:element',
        sourceKind: 'class',
        sourceId: 'sorcerer',
        featureId: 'elementalist',
        buildChoiceId: 'element',
        value: 'fire',
      },
      {
        id: 'strange-patterns:number',
        sourceKind: 'subclass',
        sourceId: 'school-of-knowledge',
        featureId: 'strange-patterns',
        buildChoiceId: 'number',
        value: 7,
      },
    ]);
  } finally {
    restore();
  }
});

test('preserves character profiles through local storage reload and export/import', { concurrency: false }, async () => {
  const { restore } = installWindow();

  try {
    const initialManagers = createManagers();

    await initialManagers.characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
      schemaVersion: 1,
      metadata: {
        name: 'Stored Runtime Profiles',
        packId: 'core',
        packName: 'Core',
        packVersion: '1.0.0',
        packSourceLabel: 'Local file',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      build: {},
      advancement: {
        level: 1,
        tierStates: {},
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
        profiles: [
          {
            id: 'primary',
            kind: 'character',
            label: 'Normal',
            base: {
              sourceKind: 'character',
              traits: {
                agility: 0,
                strength: 0,
                finesse: 0,
                instinct: 0,
                presence: 0,
                knowledge: 0,
              },
              combat: {},
              resources: {},
            },
            playState: {
              markedHitPoints: 0,
              markedStress: 0,
              markedArmorSlots: 0,
              hope: 2,
            },
            progression: {
              selectedOptionIds: ['primary-choice'],
              resolvedRequestIds: ['primary-request'],
              contributionIds: ['primary-contribution'],
            },
          },
          {
            id: 'companion',
            kind: 'companion',
            base: {
              sourceKind: 'subclass',
              sourceId: 'beastbound',
              externalSectionId: 'ranger-companion',
              traits: {},
              combat: {},
              resources: {},
            },
            playState: {
              markedHitPoints: 0,
              markedStress: 1,
              markedArmorSlots: 0,
              hope: 0,
            },
            progression: {
              selectedOptionIds: ['companion-level-2'],
              resolvedRequestIds: ['companion-experience-request'],
              contributionIds: ['companion-evasion'],
            },
          },
        ],
      },
      play: {},
      notes: {
        text: '',
      },
    })));

    const reloadedManagers = createManagers();
    const reloadedRuntime = reloadedManagers.characterManager.getSnapshot().document.runtime;

    assert.deepEqual(reloadedRuntime, {
      profiles: [
        {
          id: 'primary',
          kind: 'character',
          label: 'Normal',
          base: {
            sourceKind: 'character',
            traits: {
              agility: 0,
              strength: 0,
              finesse: 0,
              instinct: 0,
              presence: 0,
              knowledge: 0,
            },
            combat: {
              proficiency: 1,
            },
            resources: {},
          },
          playState: {
            markedHitPoints: 0,
            markedStress: 0,
            markedArmorSlots: 0,
            hope: 2,
            goldHandfuls: 0,
          },
          progression: {
            selectedOptionIds: ['primary-choice'],
            resolvedRequestIds: ['primary-request'],
            contributionIds: ['primary-contribution'],
          },
        },
        {
          id: 'companion',
          kind: 'companion',
          base: {
            sourceKind: 'subclass',
            sourceId: 'beastbound',
            externalSectionId: 'ranger-companion',
            traits: {},
            combat: {},
            resources: {},
          },
          playState: {
            markedHitPoints: 0,
            markedStress: 1,
            markedArmorSlots: 0,
            hope: 0,
            goldHandfuls: 0,
          },
          progression: {
            selectedOptionIds: ['companion-level-2'],
            resolvedRequestIds: ['companion-experience-request'],
            contributionIds: ['companion-evasion'],
          },
        },
      ],
    });

    const exported = reloadedManagers.characterManager.exportCurrentCharacter();
    const exportedDocument = JSON.parse(exported.content) as {
      runtime: unknown;
    };
    assert.deepEqual(exportedDocument.runtime, reloadedRuntime);

    const importedManagers = createManagers();
    await importedManagers.characterManager.importCharacterFromFile(createCharacterFile(exported.content));
    assert.deepEqual(importedManagers.characterManager.getSnapshot().document.runtime, reloadedRuntime);
  } finally {
    restore();
  }
});

test('clears class and subclass feature build choices when class state changes', () => {
  const managers = createManagers();

  managers.characterManager.replaceFeatureBuildChoices([
    {
      id: 'elementalist:element',
      sourceKind: 'class',
      sourceId: 'sorcerer',
      featureId: 'elementalist',
      buildChoiceId: 'element',
      value: 'fire',
    },
    {
      id: 'prepared:extra-card',
      sourceKind: 'subclass',
      sourceId: 'school-of-knowledge',
      featureId: 'prepared',
      buildChoiceId: 'domain-card',
      value: 'codex',
    },
    {
      id: 'purposeful-design:experience',
      sourceKind: 'ancestry',
      sourceId: 'clank',
      featureId: 'purposeful-design',
      buildChoiceId: 'experience',
      value: 'Smith',
    },
  ]);

  managers.characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'sorcerer',
      subclassId: 'elemental-origin',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });

  assert.deepEqual(managers.characterManager.getFeatureBuildChoices(), [
    {
      id: 'elementalist:element',
      sourceKind: 'class',
      sourceId: 'sorcerer',
      featureId: 'elementalist',
      buildChoiceId: 'element',
      value: 'fire',
    },
    {
      id: 'purposeful-design:experience',
      sourceKind: 'ancestry',
      sourceId: 'clank',
      featureId: 'purposeful-design',
      buildChoiceId: 'experience',
      value: 'Smith',
    },
  ]);
});

test('cleans class-linked character profiles when class state changes', async () => {
  const managers = createManagers();

  await managers.characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
    schemaVersion: 1,
    metadata: {
      name: 'Runtime Cleanup Character',
      packId: 'core',
      packName: 'Core',
      packVersion: '1.0.0',
      packSourceLabel: 'Local file',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    build: {
      classState: {
        primary: {
          slot: 'primary',
          source: 'base',
          classId: 'druid',
          subclassId: 'warden-of-renewal',
        },
        secondary: {
          slot: 'secondary',
          source: 'multiclass',
          enabled: false,
        },
      },
    },
    advancement: {
      level: 1,
      tierStates: {},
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
      profiles: [
        {
          id: 'primary',
          kind: 'character',
          label: 'Normal',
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
        },
        {
          id: 'beastform',
          kind: 'alternateForm',
          base: {
            sourceKind: 'class',
            sourceId: 'druid',
            traits: {},
            combat: {},
            resources: {},
          },
          playState: {
            markedHitPoints: 0,
            markedStress: 1,
            markedArmorSlots: 0,
            hope: 0,
          },
          progression: {
            selectedOptionIds: ['beastform-tier-1'],
            resolvedRequestIds: ['request:beastform'],
            contributionIds: ['contribution:beastform'],
          },
        },
        {
          id: 'companion',
          kind: 'companion',
          base: {
            sourceKind: 'subclass',
            sourceId: 'beastbound',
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
            selectedOptionIds: ['companion-choice'],
            resolvedRequestIds: [],
            contributionIds: [],
          },
        },
        {
          id: 'campaign-pet',
          kind: 'companion',
          base: {
            sourceKind: 'custom',
            sourceId: 'campaign-pet',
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
    },
    play: {},
    notes: {
      text: '',
    },
  })));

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

  assert.deepEqual(managers.characterManager.getSnapshot().document.runtime.profiles.map((profile) => profile.id), [
    'primary',
    'companion',
    'campaign-pet',
  ]);
});

test('clears ancestry and community feature build choices when heritage changes', () => {
  const managers = createManagers();

  managers.characterManager.replaceFeatureBuildChoices([
    {
      id: 'purposeful-design:experience',
      sourceKind: 'ancestry',
      sourceId: 'clank',
      featureId: 'purposeful-design',
      buildChoiceId: 'experience',
      value: 'Smith',
    },
    {
      id: 'adaptable:feature',
      sourceKind: 'ancestry',
      sourceId: 'human',
      featureId: 'adaptable',
      buildChoiceId: 'feature',
      value: 'resourceful',
    },
    {
      id: 'community-choice:resource',
      sourceKind: 'community',
      sourceId: 'wildborne',
      featureId: 'wildborne-choice',
      buildChoiceId: 'resource',
      value: 'hope',
    },
  ]);

  managers.characterManager.replaceHeritageState({
    ancestryMode: 'standard',
    primaryAncestryId: 'clank',
    selectedAncestryFeatureIds: ['purposeful-design'],
    communityId: 'highborne',
  });

  assert.deepEqual(managers.characterManager.getFeatureBuildChoices(), [{
    id: 'purposeful-design:experience',
    sourceKind: 'ancestry',
    sourceId: 'clank',
    featureId: 'purposeful-design',
    buildChoiceId: 'experience',
    value: 'Smith',
  }]);
});

test('active feature direct enhancements apply through derived data and roll back when inactive', async () => {
  const { restore } = installWindow();

  try {
    const managers = createAppManagers();
    await managers.packManager.loadPackFromFile(createRuntimePackFile());

    managers.heritageManager.setPrimaryAncestry('giant');

    assert.deepEqual(managers.derivedDataManager.getContributionsBySource(
      'feature',
      'ancestry:giant:giant-endurance',
    ), [{
      id: 'feature:ancestry:giant:giant-endurance:endurance-hit-point-slot:1',
      sourceKind: 'feature',
      sourceId: 'ancestry:giant:giant-endurance',
      target: 'resource.max_hit_points',
      ...addFixedAmount(1),
      duration: 'permanent',
      templateId: 'endurance-hit-point-slot',
      featureId: 'giant-endurance',
    }]);
    assert.equal(managers.derivedDataManager.getEffectiveValue('resource.max_hit_points').effectiveValue, 1);

    managers.heritageManager.setPrimaryAncestry('clank');

    assert.deepEqual(managers.derivedDataManager.getContributionsBySource(
      'feature',
      'ancestry:giant:giant-endurance',
    ), []);
    assert.equal(managers.derivedDataManager.getEffectiveValue('resource.max_hit_points').effectiveValue, 0);
  } finally {
    restore();
  }
});

test('active feature request templates create Experience requests and roll back when inactive', async () => {
  const { restore } = installWindow();

  try {
    const managers = createAppManagers();
    await managers.packManager.loadPackFromFile(createRuntimePackFile());

    managers.heritageManager.setPrimaryAncestry('clank');

    assert.deepEqual(managers.experiencesManager.getPendingExperienceBonusRequests(), [{
      request: {
        id: 'feature:ancestry:clank:clank-purposeful-design:purposeful-design-experience-bonus',
        sourceKind: 'feature',
        sourceId: 'ancestry:clank:clank-purposeful-design',
        requestKind: 'experience-bonus',
        status: 'pending',
        targetDomain: 'experiences',
        resolution: null,
        chooseCount: 1,
        bonusAmount: 1,
        duration: 'permanent',
        templateId: 'purposeful-design-experience-bonus',
        featureId: 'clank-purposeful-design',
        prompt: 'Choose one Experience to receive this bonus.',
      },
      requiredCount: 1,
      bonusAmount: 1,
      selectedExperienceIds: [],
      selectedCount: 0,
      canApply: false,
      status: 'Select 1 more Experience.',
    }]);

    managers.experiencesManager.createExperience({ name: 'Smith' });
    managers.experiencesManager.createExperience({ name: 'Scout' });
    managers.experiencesManager.toggleExperienceBonusSelection(
      'feature:ancestry:clank:clank-purposeful-design:purposeful-design-experience-bonus',
      'smith',
    );
    const resolvedContribution = managers.experiencesManager.resolveExperienceBonusRequest(
      'feature:ancestry:clank:clank-purposeful-design:purposeful-design-experience-bonus',
    );

    assert.equal(resolvedContribution?.sourceKind, 'feature');
    assert.equal(
      resolvedContribution?.sourceId,
      'feature:ancestry:clank:clank-purposeful-design:purposeful-design-experience-bonus',
    );
    assert.equal(managers.experiencesManager.getExperienceModifierBreakdown('smith').bonus, 1);

    managers.heritageManager.setPrimaryAncestry('giant');

    assert.deepEqual(managers.experiencesManager.getPendingExperienceBonusRequests(), []);
    assert.deepEqual(
      managers.derivedDataManager.getPendingRequests().filter((request) => request.sourceKind === 'feature'),
      [],
    );
    assert.equal(managers.experiencesManager.getExperienceModifierBreakdown('smith').bonus, 0);
  } finally {
    restore();
  }
});

test('active feature domain-card allowance enhancements affect selections remaining', async () => {
  const { restore } = installWindow();

  try {
    const managers = createAppManagers();
    await managers.packManager.loadPackFromFile(createRuntimePackFile());

    managers.classManager.setPrimaryClass('wizard');
    managers.classManager.setPrimarySubclass('school-of-knowledge');

    assert.equal(managers.domainCardsManager.getSelectionsRemaining(), 3);

    managers.classManager.setPrimarySubclass('school-of-war');

    assert.equal(managers.domainCardsManager.getSelectionsRemaining(), 2);
  } finally {
    restore();
  }
});

test('active class feature metadata from top-level classFeatures is consumed when its class is active', async () => {
  const { restore } = installWindow();

  try {
    const managers = createAppManagers();
    const pack = cloneRuntimePack();
    const classFeatures = pack.classFeatures;
    assert.ok(Array.isArray(classFeatures));
    const classFeature = classFeatures.find((entry) => (
      Boolean(entry)
      && typeof entry === 'object'
      && (entry as Record<string, unknown>).id === 'wizard-strange-patterns'
    )) as Record<string, unknown> | undefined;
    assert.ok(classFeature);
    classFeature.enhancements = [{
      id: 'top-level-class-evasion',
      name: 'Top-Level Class Evasion',
      sourceText: 'Gain an Evasion bonus from a top-level class feature.',
      duration: { kind: 'persistent' },
      effects: [{ type: 'modifier', target: 'combat.evasion', operation: 'add', amount: fixedAmount(1) }],
    }];
    classFeature.enhancementRequestTemplates = [{
      id: 'top-level-class-experience',
      name: 'Top-Level Class Experience',
      sourceText: 'Choose an Experience to improve from a top-level class feature.',
      prompt: 'Choose one Experience to receive this class feature bonus.',
      input: { kind: 'experience', label: 'Experience', required: true },
      enhancement: {
        id: 'top-level-class-experience-contribution',
        name: 'Top-Level Class Experience Contribution',
        sourceText: 'Choose an Experience to improve from a top-level class feature.',
        effects: [{ type: 'modifier', target: 'resource.hope', operation: 'add', amount: fixedAmount(1), scope: 'selected_experience' }],
      },
    }];

    await managers.packManager.loadPackFromFile(createPackFile(JSON.stringify(pack)));

    assert.deepEqual(managers.derivedDataManager.getContributionsBySource(
      'feature',
      'class:wizard:wizard-strange-patterns',
    ), []);

    managers.classManager.setPrimaryClass('wizard');

    assert.deepEqual(managers.derivedDataManager.getContributionsBySource(
      'feature',
      'class:wizard:wizard-strange-patterns',
    ), [{
      id: 'feature:class:wizard:wizard-strange-patterns:top-level-class-evasion:1',
      sourceKind: 'feature',
      sourceId: 'class:wizard:wizard-strange-patterns',
      target: 'combat.evasion',
      ...addFixedAmount(1),
      duration: 'permanent',
      templateId: 'top-level-class-evasion',
      featureId: 'wizard-strange-patterns',
    }]);
    assert.deepEqual(
      managers.derivedDataManager.getPendingRequests().filter((request) => request.sourceId === 'class:wizard:wizard-strange-patterns'),
      [{
        id: 'feature:class:wizard:wizard-strange-patterns:top-level-class-experience',
        sourceKind: 'feature',
        sourceId: 'class:wizard:wizard-strange-patterns',
        requestKind: 'experience-bonus',
        status: 'pending',
        targetDomain: 'experiences',
        resolution: null,
        chooseCount: 1,
        bonusAmount: 1,
        duration: 'permanent',
        templateId: 'top-level-class-experience',
        featureId: 'wizard-strange-patterns',
        prompt: 'Choose one Experience to receive this class feature bonus.',
      }],
    );
  } finally {
    restore();
  }
});

test('active community feature metadata is consumed and rolls back when community changes', async () => {
  const { restore } = installWindow();

  try {
    const managers = createAppManagers();
    const pack = cloneRuntimePack();
    const communities = pack.communities;
    assert.ok(Array.isArray(communities));
    const community = communities.find((entry) => (
      Boolean(entry)
      && typeof entry === 'object'
      && (entry as Record<string, unknown>).id === 'highborne'
    )) as Record<string, unknown> | undefined;
    assert.ok(community);
    const communityFeature = community.feature as Record<string, unknown> | undefined;
    assert.ok(communityFeature);
    communityFeature.enhancements = [{
      id: 'community-stress-slot',
      name: 'Community Stress',
      sourceText: 'Gain a Stress slot from a community feature.',
      duration: { kind: 'persistent' },
      effects: [{ type: 'modifier', target: 'resource.max_stress', operation: 'add', amount: fixedAmount(1) }],
    }];
    communityFeature.enhancementRequestTemplates = [{
      id: 'community-experience',
      name: 'Community Experience',
      sourceText: 'Choose an Experience to improve from a community feature.',
      prompt: 'Choose one Experience to receive this community bonus.',
      input: { kind: 'experience', label: 'Experience', required: true },
      enhancement: {
        id: 'community-experience-contribution',
        name: 'Community Experience Contribution',
        sourceText: 'Choose an Experience to improve from a community feature.',
        effects: [{ type: 'modifier', target: 'resource.hope', operation: 'add', amount: fixedAmount(1), scope: 'selected_experience' }],
      },
    }];

    await managers.packManager.loadPackFromFile(createPackFile(JSON.stringify(pack)));

    managers.heritageManager.setCommunity('highborne');

    assert.deepEqual(managers.derivedDataManager.getContributionsBySource(
      'feature',
      'community:highborne:highborne-privilege',
    ), [{
      id: 'feature:community:highborne:highborne-privilege:community-stress-slot:1',
      sourceKind: 'feature',
      sourceId: 'community:highborne:highborne-privilege',
      target: 'resource.max_stress',
      ...addFixedAmount(1),
      duration: 'permanent',
      templateId: 'community-stress-slot',
      featureId: 'highborne-privilege',
    }]);
    assert.deepEqual(
      managers.derivedDataManager.getPendingRequests().filter((request) => request.sourceId === 'community:highborne:highborne-privilege'),
      [{
        id: 'feature:community:highborne:highborne-privilege:community-experience',
        sourceKind: 'feature',
        sourceId: 'community:highborne:highborne-privilege',
        requestKind: 'experience-bonus',
        status: 'pending',
        targetDomain: 'experiences',
        resolution: null,
        chooseCount: 1,
        bonusAmount: 1,
        duration: 'permanent',
        templateId: 'community-experience',
        featureId: 'highborne-privilege',
        prompt: 'Choose one Experience to receive this community bonus.',
      }],
    );

    managers.heritageManager.setCommunity('ridgeborne');

    assert.deepEqual(managers.derivedDataManager.getContributionsBySource(
      'feature',
      'community:highborne:highborne-privilege',
    ), []);
    assert.deepEqual(
      managers.derivedDataManager.getPendingRequests().filter((request) => request.sourceId === 'community:highborne:highborne-privilege'),
      [],
    );
  } finally {
    restore();
  }
});

test('replaces build.classState through CharacterManager and preserves partial slot progress', () => {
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
      requestId: 'request:multiclass',
      classId: 'seraph',
    },
  });

  assert.deepEqual(managers.characterManager.getClassState(), {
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
    },
  });
  assert.equal(managers.characterManager.hasPrimaryClassSelected(), true);
  assert.equal(managers.characterManager.hasPrimarySubclassSelected(), false);
  assert.equal(managers.characterManager.hasSelectedClassAndSubclass(), false);
});

test('replaces build.heritage through CharacterManager and exposes ancestry/community helpers', () => {
  const managers = createManagers();

  managers.characterManager.replaceHeritageState({
    ancestryMode: 'mixed',
    primaryAncestryId: 'human',
    secondaryAncestryId: 'elf',
    selectedAncestryFeatureIds: ['human.adaptable', 'elf.swift'],
    communityId: 'wildborne',
  });

  assert.deepEqual(managers.characterManager.getHeritageState(), {
    ancestryMode: 'mixed',
    primaryAncestryId: 'human',
    secondaryAncestryId: 'elf',
    selectedAncestryFeatureIds: ['human.adaptable', 'elf.swift'],
    communityId: 'wildborne',
  });
  assert.equal(managers.characterManager.isMixedAncestryEnabled(), true);
  assert.equal(managers.characterManager.hasPrimaryAncestrySelected(), true);
  assert.equal(managers.characterManager.hasSecondaryAncestrySelected(), true);
  assert.equal(managers.characterManager.hasCommunitySelected(), true);
});

test('replaces primary profile base traits through CharacterManager and exposes base trait helpers', () => {
  const managers = createManagers();

  managers.characterManager.replaceTraitState({
    agility: 2,
    strength: -1,
    finesse: 1,
    instinct: 0,
    presence: 1,
    knowledge: -1,
  });

  assert.deepEqual(managers.characterManager.getTraitState(), {
    agility: 2,
    strength: -1,
    finesse: 1,
    instinct: 0,
    presence: 1,
    knowledge: -1,
  });
  assert.equal('traits' in managers.characterManager.getSnapshot().document.build, false);
  assert.equal(managers.characterManager.getBaseTraitValue('agility'), 2);
  assert.equal(managers.characterManager.getBaseTraitValue('knowledge'), -1);
});

test('heritage manager exposes first-pass query helpers over persisted heritage state', () => {
  const managers = createManagers();

  managers.characterManager.replaceHeritageState({
    ancestryMode: 'mixed',
    primaryAncestryId: 'human',
    secondaryAncestryId: 'elf',
    selectedAncestryFeatureIds: ['human.adaptable', 'elf.swift'],
    communityId: 'ridgeborne',
  });

  assert.deepEqual(managers.heritageManager.getSnapshot(), {
    ancestryMode: 'mixed',
    primaryAncestryId: 'human',
    secondaryAncestryId: 'elf',
    selectedAncestryFeatureIds: ['human.adaptable', 'elf.swift'],
    communityId: 'ridgeborne',
  });
  assert.equal(managers.heritageManager.isMixedAncestryEnabled(), true);
  assert.deepEqual(managers.heritageManager.getSelectedAncestryIds(), ['human', 'elf']);
  assert.equal(managers.heritageManager.getSelectedCommunityId(), 'ridgeborne');
});

test('heritage manager persists first-pass command mutations through CharacterManager', () => {
  const managers = createManagers();

  managers.heritageManager.setMixedAncestryEnabled(true);
  managers.heritageManager.setPrimaryAncestry(' human ');
  managers.heritageManager.setSecondaryAncestry(' elf ');
  managers.heritageManager.setSelectedAncestryFeature('primary', ' human.adaptable ');
  managers.heritageManager.setSelectedAncestryFeature('secondary', ' elf.swift ');
  const snapshot = managers.heritageManager.setCommunity(' wildborne ');

  assert.deepEqual(snapshot, {
    ancestryMode: 'mixed',
    primaryAncestryId: 'human',
    secondaryAncestryId: 'elf',
    selectedAncestryFeatureIds: ['human.adaptable', 'elf.swift'],
    communityId: 'wildborne',
  });

  assert.deepEqual(managers.characterManager.getHeritageState(), snapshot);
  assert.equal(managers.characterManager.isMixedAncestryEnabled(), true);
  assert.equal(managers.characterManager.hasPrimaryAncestrySelected(), true);
  assert.equal(managers.characterManager.hasSecondaryAncestrySelected(), true);
  assert.equal(managers.characterManager.hasCommunitySelected(), true);
});

test('heritage manager standard ancestry selection auto-stores both ancestry feature ids', () => {
  const managers = createManagers();

  const snapshot = managers.heritageManager.setPrimaryAncestry(' human ');

  assert.deepEqual(snapshot, {
    ancestryMode: 'standard',
    primaryAncestryId: 'human',
    selectedAncestryFeatureIds: ['human.adaptable', 'human.versatile'],
  });
});

test('heritage manager clears stale mixed ancestry state when returning to standard mode', () => {
  const managers = createManagers();

  managers.characterManager.replaceHeritageState({
    ancestryMode: 'mixed',
    primaryAncestryId: 'human',
    secondaryAncestryId: 'elf',
    selectedAncestryFeatureIds: ['human.adaptable', 'elf.swift'],
    communityId: 'wildborne',
  });

  const snapshot = managers.heritageManager.setMixedAncestryEnabled(false);

  assert.deepEqual(snapshot, {
    ancestryMode: 'standard',
    primaryAncestryId: 'human',
    selectedAncestryFeatureIds: ['human.adaptable', 'human.versatile'],
    communityId: 'wildborne',
  });
});

test('heritage manager clears standard ancestry feature picks when mixed ancestry is enabled', () => {
  const managers = createManagers();

  managers.heritageManager.setPrimaryAncestry('human');
  const snapshot = managers.heritageManager.setMixedAncestryEnabled(true);

  assert.deepEqual(snapshot, {
    ancestryMode: 'mixed',
    primaryAncestryId: 'human',
    selectedAncestryFeatureIds: [],
  });
});

test('heritage manager prevents duplicate primary and secondary ancestries in mixed mode', () => {
  const managers = createManagers();

  managers.heritageManager.setMixedAncestryEnabled(true);
  managers.heritageManager.setPrimaryAncestry('human');
  managers.heritageManager.setSelectedAncestryFeature('primary', 'human.adaptable');
  const snapshot = managers.heritageManager.setSecondaryAncestry('human');

  assert.deepEqual(snapshot, {
    ancestryMode: 'mixed',
    primaryAncestryId: 'human',
    selectedAncestryFeatureIds: ['human.adaptable'],
  });
});

test('heritage manager persists one selected feature id from each mixed ancestry slot', () => {
  const managers = createManagers();

  managers.heritageManager.setMixedAncestryEnabled(true);
  managers.heritageManager.setPrimaryAncestry('human');
  managers.heritageManager.setSecondaryAncestry('elf');
  managers.heritageManager.setSelectedAncestryFeature('primary', 'human.versatile');
  const snapshot = managers.heritageManager.setSelectedAncestryFeature('secondary', 'elf.swift');

  assert.deepEqual(snapshot, {
    ancestryMode: 'mixed',
    primaryAncestryId: 'human',
    secondaryAncestryId: 'elf',
    selectedAncestryFeatureIds: ['human.versatile', 'elf.swift'],
  });
});

test('real app managers resolve mixed ancestry feature ids from the active pack', async () => {
  const { restore } = installWindow();

  try {
    const catalog = readHeritageViewCatalog(readRuntimePack());
    const human = catalog.ancestries.find((entry) => entry.id === 'human');
    const elf = catalog.ancestries.find((entry) => entry.id === 'elf');

    assert.ok(human);
    assert.ok(elf);
    assert.ok(human.features[0]);
    assert.ok(elf.features[0]);

    const managers = createAppManagers();
    await managers.packManager.loadPackFromFile(createRuntimePackFile());

    managers.heritageManager.setMixedAncestryEnabled(true);
    managers.heritageManager.setPrimaryAncestry('human');
    managers.heritageManager.setSecondaryAncestry('elf');
    managers.heritageManager.setSelectedAncestryFeature('primary', human.features[0].id);
    const snapshot = managers.heritageManager.setSelectedAncestryFeature('secondary', elf.features[0].id);

    assert.deepEqual(snapshot, {
      ancestryMode: 'mixed',
      primaryAncestryId: 'human',
      secondaryAncestryId: 'elf',
      selectedAncestryFeatureIds: [human.features[0].id, elf.features[0].id],
    });
  } finally {
    restore();
  }
});

test('heritage manager rejects mixed ancestry feature picks that belong to the wrong ancestry', () => {
  const managers = createManagers();

  managers.heritageManager.setMixedAncestryEnabled(true);
  managers.heritageManager.setPrimaryAncestry('human');
  managers.heritageManager.setSecondaryAncestry('elf');
  managers.heritageManager.setSelectedAncestryFeature('primary', 'human.adaptable');

  const afterInvalidPrimary = managers.heritageManager.setSelectedAncestryFeature('primary', 'elf.swift');
  assert.deepEqual(afterInvalidPrimary, {
    ancestryMode: 'mixed',
    primaryAncestryId: 'human',
    secondaryAncestryId: 'elf',
    selectedAncestryFeatureIds: [],
  });

  managers.heritageManager.setSelectedAncestryFeature('primary', 'human.adaptable');
  const afterInvalidSecondary = managers.heritageManager.setSelectedAncestryFeature('secondary', 'human.versatile');

  assert.deepEqual(afterInvalidSecondary, {
    ancestryMode: 'mixed',
    primaryAncestryId: 'human',
    secondaryAncestryId: 'elf',
    selectedAncestryFeatureIds: ['human.adaptable'],
  });
});

test('heritage manager clears invalid mixed ancestry feature ids when ancestry selections change', () => {
  const managers = createManagers();

  managers.heritageManager.setMixedAncestryEnabled(true);
  managers.heritageManager.setPrimaryAncestry('human');
  managers.heritageManager.setSecondaryAncestry('elf');
  managers.heritageManager.setSelectedAncestryFeature('primary', 'human.adaptable');
  managers.heritageManager.setSelectedAncestryFeature('secondary', 'elf.swift');

  const afterPrimaryChange = managers.heritageManager.setPrimaryAncestry('orc');
  assert.deepEqual(afterPrimaryChange, {
    ancestryMode: 'mixed',
    primaryAncestryId: 'orc',
    secondaryAncestryId: 'elf',
    selectedAncestryFeatureIds: [],
  });

  managers.heritageManager.setSelectedAncestryFeature('primary', 'orc.mighty');
  managers.heritageManager.setSelectedAncestryFeature('secondary', 'elf.swift');
  const afterSecondaryChange = managers.heritageManager.setSecondaryAncestry('human');

  assert.deepEqual(afterSecondaryChange, {
    ancestryMode: 'mixed',
    primaryAncestryId: 'orc',
    secondaryAncestryId: 'human',
    selectedAncestryFeatureIds: ['orc.mighty'],
  });
});

test('heritage manager keeps ancestry writes isolated from unrelated character slices', () => {
  const managers = createManagers();

  managers.characterManager.replaceClassState({
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'warrior',
      subclassId: 'guardian',
    },
    secondary: {
      slot: 'secondary',
      source: 'multiclass',
      enabled: false,
    },
  });
  managers.characterManager.replaceAdvancementState({
    level: 4,
    tierStates: {
      2: {
        tier: 2,
        unlocked: true,
        optionStates: {},
      },
      3: {
        tier: 3,
        unlocked: true,
        optionStates: {},
      },
      4: {
        tier: 4,
        unlocked: false,
        optionStates: {},
      },
    },
    history: [],
    multiclass: {
      availableSlots: 1,
      claimedSlots: 0,
      claims: [],
    },
  });
  managers.characterManager.replaceDerivedDataRequests([
    {
      id: 'request-1',
      sourceKind: 'leveling',
      sourceId: 'tier-3:multiclass',
      requestKind: 'select_class',
      status: 'pending',
      targetDomain: 'class',
      resolution: null,
    },
  ]);
  managers.characterManager.replaceDerivedDataContributions([
    {
      id: 'contribution-1',
      sourceKind: 'leveling',
      sourceId: 'tier-2:stress-slot',
      appliedAtLevel: 2,
      target: 'resource.max_stress',
      ...addFixedAmount(1),
      duration: 'permanent',
    },
  ]);

  const before = managers.characterManager.getSnapshot();
  const snapshot = managers.heritageManager.setPrimaryAncestry('elf');
  const after = managers.characterManager.getSnapshot();

  assert.deepEqual(snapshot, {
    ancestryMode: 'standard',
    primaryAncestryId: 'elf',
    selectedAncestryFeatureIds: ['elf.swift', 'elf.graceful'],
  });
  assert.deepEqual(after.document.build.classState, before.document.build.classState);
  assert.deepEqual(after.document.advancement, before.document.advancement);
  assert.deepEqual(after.document.enhancements, before.document.enhancements);
});

test('heritage manager keeps community state intact while ancestry selections change', () => {
  const managers = createManagers();

  managers.heritageManager.setCommunity('wildborne');
  managers.heritageManager.setPrimaryAncestry('human');
  managers.heritageManager.setMixedAncestryEnabled(true);
  managers.heritageManager.setPrimaryAncestry('orc');
  managers.heritageManager.setSecondaryAncestry('elf');
  const snapshot = managers.heritageManager.setSelectedAncestryFeature('primary', 'orc.mighty');

  assert.equal(snapshot.communityId, 'wildborne');
  assert.equal(managers.heritageManager.getSelectedCommunityId(), 'wildborne');
});

test('heritage manager keeps ancestry state intact while community selection changes', () => {
  const managers = createManagers();

  managers.heritageManager.setMixedAncestryEnabled(true);
  managers.heritageManager.setPrimaryAncestry('human');
  managers.heritageManager.setSecondaryAncestry('elf');
  managers.heritageManager.setSelectedAncestryFeature('primary', 'human.adaptable');
  managers.heritageManager.setSelectedAncestryFeature('secondary', 'elf.swift');
  const snapshot = managers.heritageManager.setCommunity('ridgeborne');

  assert.deepEqual(snapshot, {
    ancestryMode: 'mixed',
    primaryAncestryId: 'human',
    secondaryAncestryId: 'elf',
    selectedAncestryFeatureIds: ['human.adaptable', 'elf.swift'],
    communityId: 'ridgeborne',
  });
});

test('heritage manager clears individual first-pass selections when commands receive blank ids', () => {
  const managers = createManagers();

  managers.characterManager.replaceHeritageState({
    ancestryMode: 'mixed',
    primaryAncestryId: 'human',
    secondaryAncestryId: 'elf',
    selectedAncestryFeatureIds: ['human.adaptable', 'elf.swift'],
    communityId: 'wildborne',
  });

  managers.heritageManager.setSecondaryAncestry(' ');
  managers.heritageManager.setSelectedAncestryFeature('secondary', ' ');
  managers.heritageManager.setCommunity(' ');
  const snapshot = managers.heritageManager.setMixedAncestryEnabled(false);

  assert.deepEqual(snapshot, {
    ancestryMode: 'standard',
    primaryAncestryId: 'human',
    selectedAncestryFeatureIds: ['human.adaptable', 'human.versatile'],
  });
  assert.deepEqual(managers.heritageManager.getSelectedAncestryIds(), ['human']);
  assert.equal(managers.heritageManager.getSelectedCommunityId(), null);
});

test('class-state writes update updatedAt and local cache', { concurrency: false }, async () => {
  const { localStorage, restore } = installWindow();

  try {
    const managers = createManagers();

    await managers.characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
      schemaVersion: 1,
      metadata: {
        name: 'Timestamp Seed',
        packId: 'core',
        packName: 'Core',
        packVersion: '1.0.0',
        packSourceLabel: 'Local file',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      build: {
        classState: {
          primary: {
            slot: 'primary',
            source: 'base',
          },
          secondary: {
            slot: 'secondary',
            source: 'multiclass',
            enabled: false,
          },
        },
      },
      advancement: {
        level: 1,
        tierStates: {},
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
      play: {},
      notes: {
        text: '',
      },
    })));

    managers.characterManager.replaceClassState({
      primary: {
        slot: 'primary',
        source: 'base',
        classId: 'wizard',
        subclassId: 'school-of-war',
      },
      secondary: {
        slot: 'secondary',
        source: 'multiclass',
        enabled: false,
      },
    });

    const snapshot = managers.characterManager.getSnapshot();
    const after = readStoredCharacterCache(localStorage);

    assert.equal(snapshot.document.build.classState.primary.classId, 'wizard');
    assert.equal(snapshot.document.build.classState.primary.subclassId, 'school-of-war');
    assert.notEqual(snapshot.document.metadata.updatedAt, '2026-01-01T00:00:00.000Z');
    assert.equal(after.document.metadata.updatedAt, snapshot.document.metadata.updatedAt);
    assert.deepEqual(after.document.build.classState, snapshot.document.build.classState);
  } finally {
    restore();
  }
});

test('heritage writes update updatedAt and local cache', { concurrency: false }, async () => {
  const { localStorage, restore } = installWindow();

  try {
    const managers = createManagers();

    await managers.characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
      schemaVersion: 1,
      metadata: {
        name: 'Heritage Timestamp Seed',
        packId: 'core',
        packName: 'Core',
        packVersion: '1.0.0',
        packSourceLabel: 'Local file',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      build: {
        heritage: {
          ancestryMode: 'standard',
          selectedAncestryFeatureIds: [],
        },
      },
      advancement: {
        level: 1,
        tierStates: {},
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
      play: {},
      notes: {
        text: '',
      },
    })));

    managers.characterManager.replaceHeritageState({
      ancestryMode: 'mixed',
      primaryAncestryId: 'human',
      secondaryAncestryId: 'elf',
      selectedAncestryFeatureIds: ['human.adaptable', 'elf.swift'],
      communityId: 'wildborne',
    });

    const snapshot = managers.characterManager.getSnapshot();
    const after = readStoredCharacterCache(localStorage);

    assert.equal(snapshot.document.build.heritage.primaryAncestryId, 'human');
    assert.equal(snapshot.document.build.heritage.secondaryAncestryId, 'elf');
    assert.deepEqual(snapshot.document.build.heritage.selectedAncestryFeatureIds, ['human.adaptable', 'elf.swift']);
    assert.equal(snapshot.document.build.heritage.communityId, 'wildborne');
    assert.notEqual(snapshot.document.metadata.updatedAt, '2026-01-01T00:00:00.000Z');
    assert.equal(after.document.metadata.updatedAt, snapshot.document.metadata.updatedAt);
    assert.deepEqual(after.document.build.heritage, snapshot.document.build.heritage);
  } finally {
    restore();
  }
});

test('trait writes update updatedAt and local cache', { concurrency: false }, async () => {
  const { localStorage, restore } = installWindow();

  try {
    const managers = createManagers();

    await managers.characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
      schemaVersion: 1,
      metadata: {
        name: 'Trait Timestamp Seed',
        packId: 'core',
        packName: 'Core',
        packVersion: '1.0.0',
        packSourceLabel: 'Local file',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      build: {
        traits: {
          agility: 0,
          strength: 0,
          finesse: 0,
          instinct: 0,
          presence: 0,
          knowledge: 0,
        },
      },
      advancement: {
        level: 1,
        tierStates: {},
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
      play: {},
      notes: {
        text: '',
      },
    })));

    managers.characterManager.replaceTraitState({
      agility: 2,
      strength: -1,
      finesse: 1,
      instinct: 0,
      presence: 1,
      knowledge: -1,
    });

    const snapshot = managers.characterManager.getSnapshot();
    const after = readStoredCharacterCache(localStorage);

    const primaryProfile = snapshot.document.runtime.profiles.find((profile) => profile.id === 'primary');
    const cachedPrimaryProfile = after.document.runtime.profiles.find((profile) => profile.id === 'primary');

    assert.equal('traits' in snapshot.document.build, false);
    assert.deepEqual(primaryProfile?.base.traits, {
      agility: 2,
      strength: -1,
      finesse: 1,
      instinct: 0,
      presence: 1,
      knowledge: -1,
    });
    assert.notEqual(snapshot.document.metadata.updatedAt, '2026-01-01T00:00:00.000Z');
    assert.equal(after.document.metadata.updatedAt, snapshot.document.metadata.updatedAt);
    assert.equal('traits' in after.document.build, false);
    assert.deepEqual(cachedPrimaryProfile?.base.traits, primaryProfile?.base.traits);
  } finally {
    restore();
  }
});

test('equipment writes update updatedAt and local cache', { concurrency: false }, async () => {
  const { localStorage, restore } = installWindow();

  try {
    const managers = createManagers();

    await managers.characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
      schemaVersion: 1,
      metadata: {
        name: 'Equipment Timestamp Seed',
        packId: 'core',
        packName: 'Core',
        packVersion: '1.0.0',
        packSourceLabel: 'Local file',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      build: {
        equipment: {
          availableWeaponIds: [],
          availableArmorIds: [],
          availableItems: [],
          equipped: { activeNonSlotWeaponIds: [] },
        },
      },
      advancement: {
        level: 1,
        tierStates: {},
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
      play: {},
      notes: {
        text: '',
      },
    })));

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
    });

    const snapshot = managers.characterManager.getSnapshot();
    const after = readStoredCharacterCache(localStorage);

    assert.deepEqual(snapshot.document.build.equipment, {
      availableWeaponIds: ['battleaxe', 'shortsword'],
      availableArmorIds: ['chainmail-armor'],
      availableItems: [{ itemId: 'attune-potion', quantity: 2 }],
      equipped: {
        activeNonSlotWeaponIds: [],
        primaryWeaponId: 'battleaxe',
        secondaryWeaponId: 'shortsword',
        armorId: 'chainmail-armor',
      },
    });
    assert.notEqual(snapshot.document.metadata.updatedAt, '2026-01-01T00:00:00.000Z');
    assert.equal(after.document.metadata.updatedAt, snapshot.document.metadata.updatedAt);
    assert.deepEqual(after.document.build.equipment, snapshot.document.build.equipment);
  } finally {
    restore();
  }
});

test('custom-content writes update updatedAt and local cache', { concurrency: false }, async () => {
  const { localStorage, restore } = installWindow();

  try {
    const managers = createManagers();

    await managers.characterManager.importCharacterFromFile(createCharacterFile(JSON.stringify({
      schemaVersion: 1,
      metadata: {
        name: 'Custom Content Timestamp Seed',
        packId: 'core',
        packName: 'Core',
        packVersion: '1.0.0',
        packSourceLabel: 'Local file',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      build: {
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
      play: {},
      notes: {
        text: '',
      },
    })));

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
        sourceKind: 'custom-content',
        sourceId: 'custom-effect-presence',
        sourceLabel: 'Presence Aura',
        target: 'trait.presence',
        ...addFixedAmount(1),
        duration: 'until_removed',
      }],
    });

    const snapshot = managers.characterManager.getSnapshot();
    const after = readStoredCharacterCache(localStorage);

    assert.deepEqual(snapshot.document.build.customContent, {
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
        sourceKind: 'custom-content',
        sourceId: 'custom-effect-presence',
        sourceLabel: 'Presence Aura',
        target: 'trait.presence',
        ...addFixedAmount(1),
        duration: 'until_removed',
      }],
    });
    assert.notEqual(snapshot.document.metadata.updatedAt, '2026-01-01T00:00:00.000Z');
    assert.equal(after.document.metadata.updatedAt, snapshot.document.metadata.updatedAt);
    assert.deepEqual(after.document.build.customContent, snapshot.document.build.customContent);
  } finally {
    restore();
  }
});
