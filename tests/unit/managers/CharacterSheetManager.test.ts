import test from 'node:test';
import assert from 'node:assert/strict';

import { CharacterSheetManager } from '../../../src/app/managers/CharacterSheetManager.ts';
import { characterScalarKeyFactory } from '../../../src/app/scalars/CharacterScalarKey.ts';
import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import type {
  ActiveSubclassCardDetailReadModel,
  AlternateFormReadModel,
  CharacterAdvancementState,
  CharacterClassState,
  ICharacterExperience,
  CharacterGoldReadModel,
  CharacterHeritageState,
  CharacterProfilePlayState,
  CharacterScalarKey,
  CharacterTraitId,
  ClassPackReadModel,
  DerivedScalarBreakdown,
  EquipmentArmorSlotReadModel,
  EquipmentCatalogEntry,
  ExperienceModifierBreakdown,
  HeritagePackReadModel,
  IClassManager,
  IDerivedDataManager,
  IDomainCardsManager,
  IEquipmentManager,
  IExperiencesManager,
  IEffectsManager,
  IHeritageManager,
  ILevelingManager,
  IPackManager,
  PersistedEnhancementContribution,
  IClassFeatureManager,
  ICharacterSheetManager,
  ISettingsManager,
  ITraitsManager,
  CharacterProfileCounterKey,
  SelectedEquipmentSummary,
  TraitBreakdown,
  TraitsPackReadModel,
} from '../../../src/app/types.ts';

const PRIMARY = 'primary';
const TRAIT_IDS: readonly CharacterTraitId[] = [
  'agility',
  'strength',
  'finesse',
  'instinct',
  'presence',
  'knowledge',
];

function equipmentEntry(
  id: string,
  overrides: Partial<EquipmentCatalogEntry> = {},
): EquipmentCatalogEntry {
  return {
    id,
    title: id,
    kind: 'weapon',
    source: 'pack',
    subtitle: '',
    summary: '',
    detailLines: [],
    featureLines: [],
    tableMeta: {},
    ...overrides,
  };
}

function scalarBreakdown(
  key: CharacterScalarKey,
  baseValue: number,
  effectiveValue: number,
  contributions: DerivedScalarBreakdown['contributions'] = [],
): DerivedScalarBreakdown {
  return {
    key,
    profileId: PRIMARY,
    baseValue,
    effectiveValue,
    contributions,
  };
}

function traitBreakdown(traitId: CharacterTraitId, value: number): TraitBreakdown {
  return {
    traitId,
    base: value,
    leveling: 0,
    external: 0,
    total: value,
    contributions: [],
    levelingContributions: [],
    externalContributions: [],
  };
}

function traitContribution(): PersistedEnhancementContribution {
  return {
    id: 'trait-strength-bonus',
    sourceKind: 'advancement',
    sourceId: 'trait-bonus',
    profileId: PRIMARY,
    target: CharacterScalarDefinition.TRAIT_STRENGTH.key,
    operation: 'add',
    amount: { kind: 'fixed', value: 2 },
    duration: 'permanent',
  };
}

function advancementState(level = 3): CharacterAdvancementState {
  return {
    level,
    tierStates: {},
    companionTraining: { selections: [] },
    history: [],
    multiclass: { availableSlots: 0, claimedSlots: 0, claims: [] },
  };
}

class FakeSettingsOwner {
  characterName = 'Vesper';

  getSnapshot(): ReturnType<ISettingsManager['getSnapshot']> {
    return {
      pack: {},
      character: {
        document: {
          metadata: { name: this.characterName },
        },
      },
    } as ReturnType<ISettingsManager['getSnapshot']>;
  }
}

class FakePackOwner {
  classes: ClassPackReadModel = { classes: [] };
  heritage: HeritagePackReadModel = { ancestries: [], communities: [], transformations: [] };
  traits: TraitsPackReadModel = {
    traits: TRAIT_IDS.map((id) => ({ id, name: `Label ${id}`, description: '' })),
  };

  getClassPackReadModel(): ClassPackReadModel {
    return structuredClone(this.classes);
  }

  getHeritagePackReadModel(): HeritagePackReadModel {
    return structuredClone(this.heritage);
  }

  getTraitsPackReadModel(): TraitsPackReadModel {
    return structuredClone(this.traits);
  }
}

class FakeClassOwner {
  state: CharacterClassState = {
    primary: { slot: 'primary', source: 'base' },
    secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
  };

  getSnapshot(): CharacterClassState {
    return structuredClone(this.state);
  }
}

class FakeHeritageOwner {
  state: CharacterHeritageState = {
    ancestryMode: 'standard',
    selectedAncestryFeatureIds: [],
  };

  getSnapshot(): CharacterHeritageState {
    return structuredClone(this.state);
  }

  getSelectedAncestryIds(): string[] {
    return [
      this.state.primaryAncestryId,
      this.state.secondaryAncestryId,
    ].filter((id): id is string => Boolean(id));
  }

  getSelectedCommunityId(): string | null {
    return this.state.communityId ?? null;
  }
}

class FakeLevelingOwner {
  state = advancementState();
  trainingCalls: string[] = [];

  getSnapshot(): CharacterAdvancementState {
    return structuredClone(this.state);
  }

  getProfileTrainingSummary(profileId: string) {
    this.trainingCalls.push(profileId);
    return { profileId, active: true, sectionId: 'attached', sectionName: 'Training', allowance: 2,
      selectedCount: 1, remainingPicks: 1, options: [] };
  }
}

class FakeTraitsOwner {
  breakdowns = new Map<CharacterTraitId, TraitBreakdown>(
    TRAIT_IDS.map((id, index) => [id, traitBreakdown(id, index + 1)]),
  );
  calls: CharacterTraitId[] = [];

  getTraitBreakdown(traitId: CharacterTraitId): TraitBreakdown {
    this.calls.push(traitId);
    return structuredClone(this.breakdowns.get(traitId) ?? traitBreakdown(traitId, 0));
  }
}

class FakeRuntimeProfileOwner {
  playState: CharacterProfilePlayState = {
    markedHitPoints: 2,
    markedStress: 1,
    hope: 3,
    goldHandfuls: 234,
  };
  counterCalls: Array<{ profileId: string; counter: CharacterProfileCounterKey; value: number }> = [];
  goldCalls: Array<{ method: string; profileId: string; value: number }> = [];
  rejectCounter = false;
  rejectGold = false;
  writes = 0;
  alternateForm: AlternateFormReadModel | null = null;

  getPrimaryProfilePlayState(): CharacterProfilePlayState {
    return structuredClone(this.playState);
  }

  getAttachedProfileReadModels() {
    const first = {
      profileId: 'attached', profileKind: 'creature', label: 'Scout', setupComplete: true,
      sourceKind: 'subclass', sourceId: 'beastbound', setupValues: { damageType: 'Magic' },
      setupFields: [{ id: 'damageType', label: 'Damage type', inputKind: 'select', required: true,
        helpText: 'Choose.', options: ['Physical', 'Magic'], value: 'Magic', readOnly: false },
      { id: 'attackDescription', label: 'Attack description', inputKind: 'text', required: true,
        helpText: 'Describe.', options: [], value: 'Silver fangs', readOnly: false }],
      counters: [], available: true,
      attack: { text: 'Attack.', damage: 'd6', range: 'Melee', damageTypes: ['Physical', 'Magic'],
        descriptionFieldId: 'attackDescription', damageTypeFieldId: 'damageType', ruleSectionIds: ['attack-rule'] },
      experiences: {
        text: 'Experiences.', startingCount: 2, startingModifier: 2, newExperienceModifier: 2,
        examples: [], ruleSectionIds: ['experience-rule'],
      },
      stress: { text: 'Stress.', rules: ['Mark Stress.'], recoveryRules: [], damageHandling: 'markStress' },
      valueCatalogs: [
        { id: 'damage', values: [{ value: 8, label: 'd8' }] },
        { id: 'range', values: [{ value: 1, label: 'Very Close' }] },
      ], rules: [
        { id: 'overview', kind: 'rules', name: 'Overview', text: 'Reference only.' },
        { id: 'experience-rule', kind: 'rules', name: 'Experience Rules', text: 'Use an Experience.' },
        { id: 'attack-rule', kind: 'rules', name: 'Attack Rules', text: 'Use the attack.' },
      ],
    };
    return [first, {
      ...structuredClone(first), profileId: 'attached-two', label: 'Guardian',
      sourceId: 'warden', setupValues: { damageType: 'Physical' },
      setupFields: first.setupFields.map((field) => ({ ...field, value: 'Physical' })),
    }];
  }

  getSetupState(profileId: string) {
    return {
      profileId,
      profileKind: 'creature',
      externalSectionId: profileId,
      sourceKind: 'subclass',
      sourceId: profileId === 'attached' ? 'beastbound' : 'warden',
      sourceOwnership: 'primary' as const,
      sectionKind: 'subsystemSheet',
      setupComplete: true,
      setupValues: {},
      setupFields: [],
      scalarStepRequests: profileId === 'attached' ? [{
        requestId: 'vicious-choice', status: 'resolved' as const, selectedChoiceId: 'damage-die',
        label: 'Vicious 1', inputLabel: 'Choose damage die or range',
        choices: [{ id: 'damage-die', label: 'Damage die', currentValue: 6,
          currentLabel: 'd6', resultValue: 8, resultLabel: 'd8', canApply: true }],
      }] : [],
    };
  }

  getAlternateFormReadModel(moduleId: string): AlternateFormReadModel | null {
    assert.equal(moduleId, 'beastform-options');
    return structuredClone(this.alternateForm);
  }

  getAlternateFormReadModels(): AlternateFormReadModel[] {
    return this.alternateForm ? [structuredClone(this.alternateForm)] : [];
  }

  updateProfileCounter(
    profileId: string,
    counter: CharacterProfileCounterKey,
    value: number,
  ): null {
    this.counterCalls.push({ profileId, counter, value });
    if (this.rejectCounter) {
      throw new Error('counter rejected');
    }
    if (this.playState[counter] !== value) {
      this.playState[counter] = value;
      this.writes += 1;
    }
    return null;
  }

  updateProfileGold(profileId: string, value: number): null {
    return this.#updateGold('updateProfileGold', profileId, value);
  }

  adjustProfileGold(profileId: string, value: number): null {
    this.goldCalls.push({ method: 'adjustProfileGold', profileId, value });
    if (this.rejectGold) {
      throw new Error('gold rejected');
    }
    if (value !== 0) {
      this.playState.goldHandfuls += value;
      this.writes += 1;
    }
    return null;
  }

  updateProfileGoldHandfuls(profileId: string, value: number): null {
    return this.#updateGold('updateProfileGoldHandfuls', profileId, value);
  }

  #updateGold(method: string, profileId: string, value: number): null {
    this.goldCalls.push({ method, profileId, value });
    if (this.rejectGold) {
      throw new Error('gold rejected');
    }
    if (this.playState.goldHandfuls !== value) {
      this.playState.goldHandfuls = value;
      this.writes += 1;
    }
    return null;
  }
}

class FakeEquipmentOwner {
  summary: SelectedEquipmentSummary = {
    primaryWeapon: null,
    secondaryWeapon: null,
    activeNonSlotWeapons: [],
    armor: null,
    items: [],
  };
  armorSlots: EquipmentArmorSlotReadModel | null = null;

  getSelectedEquipmentSummary(): SelectedEquipmentSummary {
    return structuredClone(this.summary);
  }

  getEquippedArmorSlotReadModel(): EquipmentArmorSlotReadModel | null {
    return structuredClone(this.armorSlots);
  }
}

class FakeDomainCardsOwner {
  subclassCards: ActiveSubclassCardDetailReadModel[] = [];

  getActiveSubclassCardDetails(): ActiveSubclassCardDetailReadModel[] {
    return structuredClone(this.subclassCards);
  }
}

class FakeExperiencesOwner {
  entries: ICharacterExperience[] = [];
  modifiers = new Map<string, ExperienceModifierBreakdown>();
  listCalls = 0;
  modifierCalls: string[] = [];

  listExperiences(profileId: string): ICharacterExperience[] {
    this.listCalls += 1;
    return structuredClone(this.entries.filter((entry) => entry.profileId === profileId));
  }

  getExperienceModifierBreakdown(_profileId: string, experienceId: string): ExperienceModifierBreakdown {
    this.modifierCalls.push(experienceId);
    const modifier = this.modifiers.get(experienceId);
    if (!modifier) {
      throw new Error('missing Experience modifier');
    }
    return structuredClone(modifier);
  }
}

class FakeDerivedOwner {
  breakdowns = new Map<CharacterScalarKey, DerivedScalarBreakdown>();
  profileBreakdowns = new Map<string, DerivedScalarBreakdown>();
  values = new Map<CharacterScalarKey, number>();
  breakdownCalls: Array<{ key: CharacterScalarKey; profileId?: string }> = [];
  valueCalls: Array<{ key: CharacterScalarKey; profileId?: string }> = [];
  snapshotCalls: string[] = [];

  getScalarBreakdown(key: CharacterScalarKey, profileId?: string): DerivedScalarBreakdown {
    this.breakdownCalls.push({ key, profileId });
    const breakdown = this.profileBreakdowns.get(`${profileId}:${key}`) ?? this.breakdowns.get(key);
    if (!breakdown) {
      throw new Error(`missing breakdown: ${key}`);
    }
    return structuredClone(breakdown);
  }

  getScalarBreakdownExcludingSource(key: CharacterScalarKey, _source: unknown, profileId?: string) {
    return this.getScalarBreakdown(key, profileId);
  }

  getDerivedScalarValue(key: CharacterScalarKey, profileId?: string): number {
    this.valueCalls.push({ key, profileId });
    const value = this.values.get(key);
    if (value === undefined) {
      throw new Error(`missing value: ${key}`);
    }
    return value;
  }

  getSnapshot(profileId: string) {
    this.snapshotCalls.push(profileId);
    const values = new Map(this.values);
    values.set(CharacterScalarDefinition.COMBAT_DAMAGE_DIE_SIZE.key, 8);
    values.set(CharacterScalarDefinition.COMBAT_ATTACK_RANGE_STEP.key, 1);
    values.set(CharacterScalarDefinition.COMBAT_PROFICIENCY.key, profileId === 'primary' ? 4 : 2);
    return { profileId, profileKind: 'creature', values } as never;
  }
}

interface Harness {
  manager: ICharacterSheetManager;
  settings: FakeSettingsOwner;
  pack: FakePackOwner;
  classes: FakeClassOwner;
  heritage: FakeHeritageOwner;
  leveling: FakeLevelingOwner;
  traits: FakeTraitsOwner;
  profiles: FakeRuntimeProfileOwner;
  equipment: FakeEquipmentOwner;
  cards: FakeDomainCardsOwner;
  experiences: FakeExperiencesOwner;
  derived: FakeDerivedOwner;
  effects: { models: Map<string, ReturnType<IEffectsManager['getFeatureActionsReadModel']>> };
}

function createHarness(): Harness {
  const settings = new FakeSettingsOwner();
  const pack = new FakePackOwner();
  const classes = new FakeClassOwner();
  const heritage = new FakeHeritageOwner();
  const leveling = new FakeLevelingOwner();
  const traits = new FakeTraitsOwner();
  const profiles = new FakeRuntimeProfileOwner();
  const equipment = new FakeEquipmentOwner();
  const cards = new FakeDomainCardsOwner();
  const experiences = new FakeExperiencesOwner();
  const derived = new FakeDerivedOwner();
  const effects = {
    models: new Map<string, ReturnType<IEffectsManager['getFeatureActionsReadModel']>>(),
    getFeatureActionsReadModel(profileId: string) {
      return structuredClone(this.models.get(profileId) ?? { profileId, actions: [] });
    },
  };
  const genericBreakdowns = [
    [CharacterScalarDefinition.COMBAT_EVASION.key, 10, 12],
    [CharacterScalarDefinition.COMBAT_ARMOR_SCORE.key, 4, 6],
    [CharacterScalarDefinition.COMBAT_PROFICIENCY.key, 1, 3],
    [CharacterScalarDefinition.COMBAT_DAMAGE.key, 0, 0],
    [CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key, 8, 13],
    [CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD.key, 16, 24],
  ] as const;
  for (const [key, base, effective] of genericBreakdowns) {
    derived.breakdowns.set(key, scalarBreakdown(key, base, effective));
  }
  derived.breakdowns.set(
    CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key,
    scalarBreakdown(CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key, 8, 13, [{
      contributionId: 'level:5:major-threshold',
      sourceKind: 'leveling',
      sourceId: 'level:5:damage-threshold',
      operation: 'add',
      amount: { kind: 'fixed', value: 5 },
    }]),
  );
  derived.breakdowns.set(
    CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD.key,
    scalarBreakdown(CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD.key, 16, 24, [{
      contributionId: 'level:8:severe-threshold',
      sourceKind: 'leveling',
      sourceId: 'level:8:damage-threshold',
      operation: 'add',
      amount: { kind: 'fixed', value: 8 },
    }]),
  );
  derived.breakdowns.set(
    CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key,
    scalarBreakdown(CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key, 6, 8, [{
      contributionId: 'advancement:hp-slots',
      sourceKind: 'advancement',
      sourceId: 'tier:2:hit-point-slots',
      operation: 'add',
      amount: { kind: 'fixed', value: 2 },
    }]),
  );
  derived.breakdowns.set(
    CharacterScalarDefinition.RESOURCE_MAX_STRESS.key,
    scalarBreakdown(CharacterScalarDefinition.RESOURCE_MAX_STRESS.key, 6, 7, [{
      contributionId: 'manual:max-stress',
      sourceKind: 'manual',
      sourceId: 'max-stress-slots',
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
    }]),
  );
  derived.breakdowns.set(
    CharacterScalarDefinition.RESOURCE_MAX_HOPE.key,
    scalarBreakdown(CharacterScalarDefinition.RESOURCE_MAX_HOPE.key, 6, 5, [{
      contributionId: 'manual:max-hope-scar',
      sourceKind: 'manual',
      sourceId: 'max-hope-scar',
      operation: 'subtract',
      amount: { kind: 'fixed', value: 1 },
    }]),
  );
  derived.breakdowns.set(
    CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key,
    scalarBreakdown(CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key, 0, 5, [
      {
        contributionId: 'equipment:chainmail:base-slots',
        sourceKind: 'equipment',
        sourceId: 'armor:chainmail:base-slots',
        operation: 'set',
        amount: { kind: 'fixed', value: 4 },
      },
      {
        contributionId: 'equipment:chainmail:slots',
        sourceKind: 'equipment',
        sourceId: 'armor:chainmail',
        operation: 'add',
        amount: { kind: 'fixed', value: 1 },
      },
    ]),
  );
  derived.values.set(CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key, 8);
  derived.values.set(CharacterScalarDefinition.RESOURCE_MAX_STRESS.key, 7);
  derived.values.set(CharacterScalarDefinition.RESOURCE_MAX_HOPE.key, 6);
  derived.values.set(CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key, 5);

  const manager: ICharacterSheetManager = new CharacterSheetManager({
    settingsManager: settings as unknown as ISettingsManager,
    packManager: pack as unknown as IPackManager,
    classManager: classes as unknown as IClassManager,
    heritageManager: heritage as unknown as IHeritageManager,
    levelingManager: leveling as unknown as ILevelingManager,
    traitsManager: traits as unknown as ITraitsManager,
    classFeatureManager: profiles as unknown as IClassFeatureManager,
    equipmentManager: equipment as unknown as IEquipmentManager,
    domainCardsManager: cards as unknown as IDomainCardsManager,
    experiencesManager: experiences as unknown as IExperiencesManager,
    derivedDataManager: derived as unknown as IDerivedDataManager,
    effectsManager: effects as Pick<IEffectsManager, 'getFeatureActionsReadModel'>,
  });
  return {
    manager,
    settings,
    pack,
    classes,
    heritage,
    leveling,
    traits,
    profiles,
    equipment,
    cards,
    experiences,
    derived,
    effects,
  };
}

function configureSelectedCharacter(harness: Harness): {
  traitModels: Map<CharacterTraitId, TraitBreakdown>;
  experienceModifier: ExperienceModifierBreakdown;
} {
  harness.pack.classes = {
    classes: [{
      id: 'bard',
      name: 'Bard',
      description: '',
      overviewText: '',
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
      features: [
        { id: 'bard-hope', name: 'Make a Scene', text: 'Hope text', kind: 'hope', buildChoices: [] },
        { id: 'rally', name: 'Rally', text: 'Rally text', kind: 'feature', buildChoices: [] },
      ],
      subclasses: [{
        id: 'troubadour',
        classId: 'bard',
        name: 'Troubadour',
        description: '',
        foundationFeatureText: '',
        features: [],
      }],
    }],
  };
  harness.classes.state.primary.classId = 'bard';
  harness.classes.state.primary.subclassId = 'troubadour';
  harness.heritage.state = {
    ancestryMode: 'mixed',
    primaryAncestryId: 'elf',
    secondaryAncestryId: 'faerie',
    selectedAncestryFeatureIds: ['quick', 'wings'],
    communityId: 'highborne',
  };
  harness.pack.heritage = {
    ancestries: [
      {
        id: 'elf',
        name: 'Elf',
        description: '',
        features: [{ id: 'quick', name: 'Quick', text: 'Quick text' }],
      },
      {
        id: 'faerie',
        name: 'Faerie',
        description: '',
        features: [{ id: 'wings', name: 'Wings', text: 'Wings text' }],
      },
    ],
    communities: [{
      id: 'highborne',
      name: 'Highborne',
      description: '',
      feature: { id: 'privilege', name: 'Privilege', text: 'Privilege text' },
    }],
  };
  harness.cards.subclassCards = [{
    id: 'subclass-foundation',
    title: 'Foundation',
    domainName: '',
    cardKind: 'subclass',
    text: 'Foundation text',
    isOwned: true,
    location: null,
    canAcquire: false,
    subclassSource: 'primary',
    classId: 'bard',
    subclassId: 'troubadour',
    subclassName: 'Troubadour',
    sourceLabel: 'Primary · Troubadour',
  }];
  harness.equipment.summary = {
    primaryWeapon: equipmentEntry('broadsword', {
      title: 'Broadsword',
      damage: { terms: [{ die: 'd8', dicePerProficiency: 1 }], modifier: 0, type: 'physical' },
      attackTrait: { kind: 'any' },
      tableMeta: {},
    }),
    secondaryWeapon: equipmentEntry('shortsword', {
      title: 'Shortsword',
      damage: { terms: [{ die: 'd8', dicePerProficiency: 1 }], modifier: 2, type: 'physical' },
      tableMeta: {},
    }),
    activeNonSlotWeapons: [equipmentEntry('wheelchair', {
      title: 'Wheelchair',
      tableMeta: { damage: 'Special damage' },
    })],
    armor: equipmentEntry('chainmail', {
      title: 'Chainmail',
      kind: 'armor',
      tableMeta: { armorScore: '4', armorSlots: '4', thresholds: '8 / 16' },
    }),
    items: [{
      itemId: 'potion',
      quantity: 2,
      entry: equipmentEntry('potion', { title: 'Potion', kind: 'item' }),
    }],
  };
  harness.equipment.armorSlots = {
    armorId: 'chainmail',
    markedSlots: 2,
    maximumSlots: 5,
    remainingSlots: 3,
  };
  const modifierKey = characterScalarKeyFactory.requireRecordCharacterScalarKey(
    'experience-modifier:00000000-0000-4000-8000-000000000001',
  );
  harness.experiences.entries = [{
    id: 'court-musician',
    profileId: 'primary',
    modifierKey,
    name: 'Court Musician',
    baseModifier: 2,
    sourceKind: 'creation',
    sourceId: 'court-musician',
  }];
  const experienceModifier: ExperienceModifierBreakdown = {
    base: 2,
    bonus: 1,
    total: 3,
    contributions: [],
  };
  harness.experiences.modifiers.set('court-musician', experienceModifier);
  return {
    traitModels: new Map(harness.traits.breakdowns),
    experienceModifier,
  };
}

test('all public ICharacterSheetManager members are available', () => {
  const { manager } = createHarness();

  assert.deepEqual(
    [
      'getReadModel',
      'getPrimaryReadModel',
      'getActiveAlternateFormReadModel',
      'getAttachedProfileReadModels',
      'updatePrimaryProfileCounter',
      'updatePrimaryGold',
      'adjustPrimaryGold',
      'updatePrimaryGoldHandfuls',
    ].map((member) => typeof manager[member as keyof ICharacterSheetManager]),
    Array.from({ length: 8 }, () => 'function'),
  );
});

test('attached-profile features include only selected training and the exact owning subclass reference rows', () => {
  const harness = createHarness();
  configureSelectedCharacter(harness);
  harness.cards.subclassCards.push({ ...harness.cards.subclassCards[0]!, id: 'owning-card',
    subclassId: 'beastbound', title: 'Owned reference', text: 'Player-managed guidance.' });
  harness.leveling.getProfileTrainingSummary = (profileId: string) => ({
    profileId, active: true, sectionId: 'attached', sectionName: 'Training', allowance: 2, selectedCount: 1, remainingPicks: 1,
    options: [
      { id: 'selected-training', name: 'Selected', text: 'Selected rules.', maxSelections: 3, selectedCount: 2, boxes: [] },
      { id: 'unselected-training', name: 'Unselected', text: 'Not granted.', maxSelections: 1, selectedCount: 0, boxes: [] },
    ],
  });
  const models = harness.manager.getAttachedProfileReadModels();
  assert.deepEqual(models[0]!.features.map((feature) => feature.id), ['selected-training', 'owning-card']);
  assert.deepEqual(models[1]!.features.map((feature) => feature.id), ['selected-training']);
  assert.equal(models[0]!.features[0]!.sourceKind, 'subsystem_training');
  assert.equal(models[0]!.features[0]!.sourceLabel, 'x2');
  assert.equal(models[0]!.features[1]!.sourceId, 'beastbound');
  models[0]!.features[0]!.text = 'Changed snapshot';
  assert.equal(harness.manager.getAttachedProfileReadModels()[0]!.features[0]!.text, 'Selected rules.');
});

test('attached-profile Sheet composes attached attack facts with exact-primary Proficiency', () => {
  const harness = createHarness();
  const damage = CharacterScalarDefinition.COMBAT_DAMAGE.key;
  harness.derived.breakdowns.set(damage, scalarBreakdown(damage, 0, 3));
  harness.effects.models.set('attached', { profileId: 'attached', actions: [{
    sourceKind: 'subsystem_training', sourceId: 'selection:attached:module:comfort:box-1',
    actionId: 'creature-comfort', profileId: 'attached', featureId: 'comfort',
    activationLabel: 'Creature Comfort', sourceText: 'Gain Hope or clear Stress.', selectionCount: 1,
    options: [], usageLimit: 1, recharge: 'next_rest', effectExpiration: 'manual',
    spentUses: 0, remainingUses: 1, activeSelections: [],
  }] });
  harness.experiences.entries = [{
    id: 'scouting', profileId: 'attached', modifierKey: characterScalarKeyFactory.createExperienceModifierKey(),
    name: 'Scouting', baseModifier: 2, sourceKind: 'creation', sourceId: 'scouting',
  }];
  harness.experiences.modifiers.set('scouting', { base: 2, bonus: 0, total: 2, contributions: [] });
  const model = harness.manager.getAttachedProfileReadModels()[0];
  assert.equal(model?.owner.profileId, 'attached');
  assert.equal(model?.attack?.description, 'Silver fangs');
  assert.equal(model?.attack?.name, 'Silver fangs');
  assert.equal(model?.attack?.damageDie, 'd8');
  assert.equal(model?.attack?.damageType, 'Magic');
  assert.equal(model?.attack?.proficiency, 4);
  assert.equal(model?.attack?.damageDisplay, '4d8 Magic');
  assert.equal(model?.attack?.id, 'attached-profile:attached:subclass:beastbound:attack');
  assert.equal(model?.attack?.range, 'Very Close');
  assert.deepEqual(model?.attack?.guidance.map((entry) => entry.id), ['attack-rule']);
  assert.deepEqual(model?.experiences.map((entry) => entry.entry.id), ['scouting']);
  assert.deepEqual(model?.experienceGuidance.map((entry) => entry.id), ['experience-rule']);
  assert.equal(model?.owner.rules.some((entry) => entry.id === 'overview'), true);
  assert.equal(model?.training.remainingPicks, 1);
  assert.equal(model?.trainingChoices[0]?.selectedChoiceId, 'damage-die');
  assert.equal(model?.trainingChoices[0]?.choices[0]?.resultLabel, 'd8');
  assert.deepEqual(model?.actions, harness.effects.models.get('attached')?.actions);
  const models = harness.manager.getAttachedProfileReadModels();
  assert.deepEqual(models.map((entry) => entry.owner.profileId), ['attached', 'attached-two']);
  assert.deepEqual(models.map((entry) => entry.training.profileId), ['attached', 'attached-two']);
  assert.notEqual(models[0]?.attack?.id, models[1]?.attack?.id);
  assert.deepEqual(harness.leveling.trainingCalls.slice(-2), ['attached', 'attached-two']);
  assert.deepEqual(harness.derived.snapshotCalls.slice(-4), ['attached', 'primary', 'attached-two', 'primary']);
});

function configureActiveAlternateForm(harness: Harness): AlternateFormReadModel {
  const moduleId = 'beastform-options';
  const active: AlternateFormReadModel = {
    moduleId,
    actionLabel: 'Shift Form',
    sourceLink: { sourceKind: 'classFeature', sourceId: 'beastform' },
    options: [],
    activationModes: [],
    forms: [{
      id: 'preset-wolf', templateId: 'wolf', composition: null,
      customization: { name: 'Shadow Wolf', appearance: 'A silver wolf.', notes: 'Protect the pack.' },
      categoryLabel: 'Wolf', tier: 1, detail: null, attack: null,
      available: true,
    }],
    active: {
      formId: 'preset-wolf',
      label: 'Shadow Wolf',
      description: 'A silver wolf.',
      notes: 'Protect the pack.',
      detail: { title: 'Shadow Wolf', facts: [], features: [], text: 'Your equipment transforms with you.' },
      traits: [{ key: CharacterScalarDefinition.TRAIT_STRENGTH.key, label: 'Strength', value: 4 }],
      evasion: 14,
      attack: { range: 'Melee', trait: 'Strength', damage: 'd8+2', damageType: 'Physical' },
      advantages: ['Track by scent'],
      examples: ['Wolf'],
      features: [{ id: 'pack-hunter', name: 'Pack Hunter', text: 'Gain advantage beside an ally.' }],
      capabilities: [
        { id: 'weapon-attacks', state: 'unavailable' },
        { id: 'domain-card-spell-actions', state: 'unavailable' },
        { id: 'equipped-armor-identity', state: 'hidden' },
        { id: 'inventory-summary', state: 'hidden' },
        { id: 'primary-armor-mechanics', state: 'retained' },
      ],
      reminders: [
        {
          id: 'owning-feature-rules',
          runtimeModeKind: 'alternateForm',
          sourceKind: 'classFeature',
          sourceId: 'beastform',
        },
        {
          id: 'base-rules',
          runtimeModeKind: 'alternateForm',
          sourceKind: 'classFeature',
          sourceId: 'rally',
        },
      ],
      referenceText: 'Your equipment transforms with you.',
    },
  };
  harness.profiles.alternateForm = active;
  const profileValues = [
    [CharacterScalarDefinition.COMBAT_PROFICIENCY.key, 1, 2],
    [CharacterScalarDefinition.COMBAT_EVASION.key, 10, 14],
    [CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key, 8, 15],
    [CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD.key, 16, 27],
    [CharacterScalarDefinition.TRAIT_AGILITY.key, 1, 2],
    [CharacterScalarDefinition.TRAIT_STRENGTH.key, 1, 4],
    [CharacterScalarDefinition.TRAIT_FINESSE.key, 1, 1],
    [CharacterScalarDefinition.TRAIT_INSTINCT.key, 1, 3],
    [CharacterScalarDefinition.TRAIT_PRESENCE.key, 1, 0],
    [CharacterScalarDefinition.TRAIT_KNOWLEDGE.key, 1, 1],
  ] as const;
  for (const [key, base, effective] of profileValues) {
    harness.derived.profileBreakdowns.set(
      `${PRIMARY}:${key}`,
      { ...scalarBreakdown(key, base, effective), profileId: PRIMARY },
    );
  }
  return active;
}

test('inactive alternate-form metadata does not replace the primary Sheet', () => {
  const harness = createHarness();

  assert.equal(harness.manager.getActiveAlternateFormReadModel(), null);
  assert.equal(harness.manager.getReadModel().profileId, PRIMARY);
});

test('active alternate form projects primary derived reads while retaining shared resources and neutral armor mechanics', () => {
  const harness = createHarness();
  configureSelectedCharacter(harness);
  const alternate = configureActiveAlternateForm(harness);

  const model = harness.manager.getActiveAlternateFormReadModel();

  assert.ok(model);
  assert.equal(model.profileId, PRIMARY);
  assert.equal(model.identity.characterName, 'Vesper');
  assert.equal(model.defenses.evasion.value, 14);
  assert.equal(model.defenses.majorDamageThreshold.value, 15);
  assert.equal(model.defenses.severeDamageThreshold.value, 27);
  assert.equal(model.defenses.armorScore.value, 6);
  assert.equal(model.traits.find((entry) => entry.id === 'strength')?.effectiveValue, 4);
  assert.equal(model.resources.hitPoints.marked, 2);
  assert.equal(model.resources.stress.marked, 1);
  assert.equal(model.resources.hope.current, 3);
  assert.equal(model.resources.armorSlots.marked, 2);
  assert.equal(model.resources.armorSlots.maximum, 5);
  assert.deepEqual(model.equipment.activeWeapons.map((weapon) => ({
    slot: weapon.slot,
    name: weapon.name,
    trait: weapon.trait,
    range: weapon.range,
    damage: weapon.damageDisplay,
  })), [{
    slot: 'non-slot', name: 'Shadow Wolf', trait: 'Strength', range: 'Melee', damage: '2d8+2 Physical',
  }]);
  assert.equal(model.equipment.activeArmor, null);
  assert.deepEqual(model.equipment.inventory, []);
  assert.equal(model.alternateForm?.workflow.actionLabel, 'Shift Form');
  assert.deepEqual(model.alternateForm?.attack, alternate.active?.attack);
  assert.deepEqual(model.alternateForm?.advantages, ['Track by scent']);
  assert.deepEqual(model.alternateForm?.examples, ['Wolf']);
  assert.deepEqual(model.alternateForm?.capabilities, {
    weaponAttacksAvailable: false,
    domainCardSpellActionsAvailable: false,
    equippedArmorIdentityVisible: false,
    inventorySummaryVisible: false,
    primaryArmorMechanicsRetained: true,
  });
  assert.deepEqual(model.alternateForm?.notes.map((entry) => ({ kind: entry.kind, name: entry.name, text: entry.text })), [
    { kind: 'player', name: 'Player Notes', text: 'Protect the pack.' },
    { kind: 'reminder', name: 'Rally', text: 'Rally text' },
  ]);
  assert.equal(harness.manager.getReadModel().profileId, PRIMARY);
  const damage = CharacterScalarDefinition.COMBAT_DAMAGE.key;
  harness.derived.breakdowns.set(damage, scalarBreakdown(damage, 0, 3));
  assert.equal(harness.manager.getActiveAlternateFormReadModel()?.equipment.activeWeapons[0]?.damageDisplay, '2d8+5 Physical');
});

test('primary read model excludes the active alternate-form source for the normal character projection', () => {
  const harness = createHarness();
  configureSelectedCharacter(harness);
  configureActiveAlternateForm(harness);
  const exclusionCalls: Array<{ key: CharacterScalarKey; source: unknown; profileId?: string }> = [];
  harness.derived.getScalarBreakdownExcludingSource = (key, source, profileId) => {
    exclusionCalls.push({ key, source, profileId });
    const breakdown = harness.derived.breakdowns.get(key);
    return structuredClone(breakdown ?? scalarBreakdown(key, 1, 1));
  };

  const model = harness.manager.getPrimaryReadModel();

  assert.equal(model.alternateForm, null);
  assert.equal(model.defenses.evasion.value, 12);
  assert.equal(model.traits.find((entry) => entry.id === 'strength')?.effectiveValue, 1);
  assert.deepEqual(model.equipment.activeWeapons.map((weapon) => weapon.name), [
    'Broadsword',
    'Shortsword',
    'Wheelchair',
  ]);
  assert.equal(exclusionCalls.length, 16);
  assert.equal(exclusionCalls.every((call) => call.profileId === PRIMARY), true);
  assert.deepEqual(
    Array.from(new Set(exclusionCalls.map((call) => JSON.stringify(call.source)))),
    [JSON.stringify({ sourceKind: 'runtime-mode', sourceId: 'alternateForm' })],
  );
  assert.equal(harness.profiles.writes, 0);
});

test('alternate-form notes exclude the exact owning feature while retaining distinct typed reminders', () => {
  const harness = createHarness();
  configureSelectedCharacter(harness);
  harness.pack.classes.classes[0]?.features.push({
    id: 'beastform',
    name: 'Beastform',
    text: 'Owning feature text already shown with its action.',
    kind: 'feature',
    buildChoices: [],
  });
  configureActiveAlternateForm(harness);

  assert.deepEqual(
    harness.manager.getActiveAlternateFormReadModel()?.alternateForm?.notes.map((entry) => entry.name),
    ['Player Notes', 'Rally'],
  );
});

test('invalidated alternate-form state returns no active projection without writes', () => {
  const harness = createHarness();
  configureActiveAlternateForm(harness).active = null;
  harness.profiles.alternateForm!.active = null;

  assert.equal(harness.manager.getActiveAlternateFormReadModel(), null);
  assert.equal(harness.profiles.writes, 0);
});

test('read model composes identity, equipment, resources, and feature summaries from public owners', () => {
  const harness = createHarness();
  const { manager } = harness;
  configureSelectedCharacter(harness);

  const model = manager.getReadModel();

  assert.deepEqual(model.identity, {
    characterName: 'Vesper',
    heritage: 'Elf / Faerie / Highborne',
    className: 'Bard',
    subclassName: 'Troubadour',
    level: 3,
  });
  assert.deepEqual({
    hitPoints: {
      marked: model.resources.hitPoints.marked,
      maximum: model.resources.hitPoints.maximum,
      readOnly: model.resources.hitPoints.readOnly,
    },
    stress: {
      marked: model.resources.stress.marked,
      maximum: model.resources.stress.maximum,
      readOnly: model.resources.stress.readOnly,
    },
    hope: {
      current: model.resources.hope.current,
      maximum: model.resources.hope.maximum,
      readOnly: model.resources.hope.readOnly,
    },
    armorSlots: {
      marked: model.resources.armorSlots.marked,
      maximum: model.resources.armorSlots.maximum,
      readOnly: model.resources.armorSlots.readOnly,
    },
    gold: model.resources.gold,
  }, {
    hitPoints: { marked: 2, maximum: 8, readOnly: false },
    stress: { marked: 1, maximum: 7, readOnly: false },
    hope: { current: 3, maximum: 5, readOnly: false },
    armorSlots: { marked: 2, maximum: 5, readOnly: false },
    gold: { goldHandfuls: 234, handfuls: 4, bags: 3, chest: 2 },
  });
  assert.deepEqual(model.equipment.activeWeapons.map((weapon) => ({
    slot: weapon.slot,
    title: weapon.name,
    damageDisplay: weapon.damageDisplay,
  })), [
    { slot: 'primary', title: 'Broadsword', damageDisplay: '3d8 Physical' },
    { slot: 'secondary', title: 'Shortsword', damageDisplay: '3d8+2 Physical' },
    { slot: 'non-slot', title: 'Wheelchair', damageDisplay: 'Special damage' },
  ]);
  assert.equal(model.equipment.activeArmor?.title, 'Chainmail');
  assert.equal(model.equipment.inventory[0]?.quantity, 2);
  assert.deepEqual(model.features, {
    hopeFeature: { id: 'bard-hope', name: 'Make a Scene', text: 'Hope text', sourceKind: 'class' },
    classFeatures: [{ id: 'rally', name: 'Rally', text: 'Rally text', sourceKind: 'class' }],
    subclassFeatures: [{
      id: 'subclass-foundation',
      name: 'Foundation',
      text: 'Foundation text',
      sourceKind: 'subclass',
      sourceId: 'troubadour',
      subclassSource: 'primary',
      sourceLabel: 'Primary · Troubadour',
    }],
    heritageFeatures: [
      { id: 'quick', name: 'Quick', text: 'Quick text', sourceKind: 'ancestry' },
      { id: 'wings', name: 'Wings', text: 'Wings text', sourceKind: 'ancestry' },
      { id: 'privilege', name: 'Privilege', text: 'Privilege text', sourceKind: 'community' },
    ],
  });
  assert.deepEqual(model.warnings, []);
});

test('class feature summaries include the enabled secondary class so source-linked runtime actions retain an owning row', () => {
  const harness = createHarness();
  configureSelectedCharacter(harness);
  harness.pack.classes.classes.push({
    id: 'druid',
    name: 'Druid',
    description: '',
    overviewText: '',
    domains: [],
    startingStats: [],
    startingEvasion: 10,
    startingHitPoints: 6,
    startingStress: 6,
    classItems: [],
    startingInventory: { take: [], choices: [] },
    suggestedTraits: [],
    suggestedLoadout: [],
    backgroundQuestionPrompts: [],
    connectionQuestionPrompts: [],
    features: [{
      id: 'druid-beastform',
      name: 'Beastform',
      text: 'Transform into a creature from the Beastform list.',
      kind: 'feature',
      buildChoices: [],
      runtimeActions: [],
    }],
    subclasses: [],
  });
  harness.classes.state.secondary = {
    slot: 'secondary',
    source: 'multiclass',
    enabled: true,
    classId: 'druid',
  };

  assert.deepEqual(
    harness.manager.getReadModel().features.classFeatures.map((feature) => feature.id),
    ['rally', 'druid-beastform'],
  );
});

test('generic sheet scalars and capacities use generated keys through exact-primary Derived reads', () => {
  const harness = createHarness();
  configureSelectedCharacter(harness);

  const model = harness.manager.getReadModel();

  assert.deepEqual(model.defenses.evasion, {
    label: 'Evasion',
    target: CharacterScalarDefinition.COMBAT_EVASION.key,
    value: 12,
    breakdown: scalarBreakdown(CharacterScalarDefinition.COMBAT_EVASION.key, 10, 12),
    breakdownLines: ['Base: 10', 'No active contributions.', 'Effective: 12'],
  });
  assert.deepEqual(model.defenses.armorScore, {
    label: 'Armor Score',
    target: CharacterScalarDefinition.COMBAT_ARMOR_SCORE.key,
    value: 6,
    breakdown: scalarBreakdown(CharacterScalarDefinition.COMBAT_ARMOR_SCORE.key, 4, 6),
    breakdownLines: ['Base: 4', 'No active contributions.', 'Effective: 6'],
  });
  assert.deepEqual(model.defenses.majorDamageThreshold, {
    label: 'Major Threshold',
    target: CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key,
    value: 13,
    breakdown: scalarBreakdown(CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key, 8, 13, [{
      contributionId: 'level:5:major-threshold', sourceKind: 'leveling', sourceId: 'level:5:damage-threshold',
      operation: 'add', amount: { kind: 'fixed', value: 5 },
    }]),
    breakdownLines: ['Base: 8', '+5 from Leveling · Level 5 Damage Threshold', 'Effective: 13'],
  });
  assert.deepEqual(model.defenses.severeDamageThreshold, {
    label: 'Severe Threshold',
    target: CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD.key,
    value: 24,
    breakdown: scalarBreakdown(CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD.key, 16, 24, [{
      contributionId: 'level:8:severe-threshold', sourceKind: 'leveling', sourceId: 'level:8:damage-threshold',
      operation: 'add', amount: { kind: 'fixed', value: 8 },
    }]),
    breakdownLines: ['Base: 16', '+8 from Leveling · Level 8 Damage Threshold', 'Effective: 24'],
  });
  assert.deepEqual(model.proficiency.breakdownLines, ['Base: 1', 'No active contributions.', 'Effective: 3']);
  assert.deepEqual(model.resources.hitPoints.maximumDetails.breakdownLines, [
    'Base: 6',
    '+2 from Advancement · Tier 2 Hit Point Slots',
    'Effective: 8',
  ]);
  assert.deepEqual(model.resources.stress.maximumDetails.breakdownLines, [
    'Base: 6',
    '+1 from Manual · Max Stress Slots',
    'Effective: 7',
  ]);
  assert.deepEqual(model.resources.hope.maximumDetails.breakdownLines, [
    'Base: 6',
    '-1 from Manual · Max Hope Scar',
    'Effective: 5',
  ]);
  assert.deepEqual(model.resources.armorSlots.maximumDetails.breakdownLines, [
    'Base: 0',
    'Set to 4 from Equipment · Armor Chainmail Base Slots',
    '+1 from Equipment · Armor Chainmail',
    'Effective: 5',
  ]);
  assert.deepEqual(harness.derived.breakdownCalls, [
    { key: CharacterScalarDefinition.COMBAT_PROFICIENCY.key, profileId: PRIMARY },
    { key: CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key, profileId: PRIMARY },
    { key: CharacterScalarDefinition.RESOURCE_MAX_STRESS.key, profileId: PRIMARY },
    { key: CharacterScalarDefinition.RESOURCE_MAX_HOPE.key, profileId: PRIMARY },
    { key: CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key, profileId: PRIMARY },
    { key: CharacterScalarDefinition.COMBAT_DAMAGE.key, profileId: PRIMARY },
    { key: CharacterScalarDefinition.COMBAT_EVASION.key, profileId: PRIMARY },
    { key: CharacterScalarDefinition.COMBAT_ARMOR_SCORE.key, profileId: PRIMARY },
    { key: CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key, profileId: PRIMARY },
    { key: CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD.key, profileId: PRIMARY },
  ]);
  assert.deepEqual(harness.derived.valueCalls, []);
});

test('capacity decreases change Sheet maximums without rewriting current Hope or armor marks', () => {
  const harness = createHarness();
  harness.profiles.playState.hope = 6;
  harness.equipment.armorSlots = {
    armorId: 'chainmail',
    markedSlots: 4,
    maximumSlots: 2,
    remainingSlots: 0,
  };
  harness.derived.breakdowns.set(
    CharacterScalarDefinition.RESOURCE_MAX_HOPE.key,
    scalarBreakdown(CharacterScalarDefinition.RESOURCE_MAX_HOPE.key, 6, 5),
  );
  harness.derived.breakdowns.set(
    CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key,
    scalarBreakdown(CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key, 4, 2),
  );

  const model = harness.manager.getReadModel();

  assert.equal(model.resources.hope.current, 6);
  assert.equal(model.resources.hope.maximum, 5);
  assert.equal(model.resources.armorSlots.marked, 4);
  assert.equal(model.resources.armorSlots.maximum, 2);
  assert.equal(harness.profiles.writes, 0);
  assert.equal(harness.equipment.armorSlots.markedSlots, 4);
});

test('trait and Experience domain breakdowns are delegated unchanged without CharacterSheet reconstruction', () => {
  const harness = createHarness();
  const expected = configureSelectedCharacter(harness);
  const strengthContribution = traitContribution();
  const strengthBreakdown: TraitBreakdown = {
    ...traitBreakdown('strength', 2),
    external: 2,
    total: 4,
    contributions: [strengthContribution],
    externalContributions: [strengthContribution],
  };
  harness.traits.breakdowns.set('strength', strengthBreakdown);
  expected.traitModels.set('strength', strengthBreakdown);

  const model = harness.manager.getReadModel();

  assert.deepEqual(harness.traits.calls, TRAIT_IDS);
  assert.deepEqual(
    model.traits.map((trait) => trait.breakdown),
    TRAIT_IDS.map((traitId) => expected.traitModels.get(traitId)),
  );
  assert.deepEqual(model.traits.map((trait) => ({
    id: trait.id,
    baseValue: trait.baseValue,
    effectiveValue: trait.effectiveValue,
  })), [
    { id: 'agility', baseValue: 1, effectiveValue: 1 },
    { id: 'strength', baseValue: 2, effectiveValue: 4 },
    { id: 'finesse', baseValue: 3, effectiveValue: 3 },
    { id: 'instinct', baseValue: 4, effectiveValue: 4 },
    { id: 'presence', baseValue: 5, effectiveValue: 5 },
    { id: 'knowledge', baseValue: 6, effectiveValue: 6 },
  ]);
  assert.deepEqual(model.traits.find((trait) => trait.id === 'strength')?.breakdownLines, [
    'Base: 2',
    '+2 from Advancement · Trait Bonus',
    'Effective: 4',
  ]);
  assert.deepEqual(harness.experiences.modifierCalls, ['court-musician']);
  assert.deepEqual(model.experiences[0]?.modifier, expected.experienceModifier);
  assert.deepEqual(harness.derived.breakdownCalls.map((call) => call.key), [
    CharacterScalarDefinition.COMBAT_PROFICIENCY.key,
    CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key,
    CharacterScalarDefinition.RESOURCE_MAX_STRESS.key,
    CharacterScalarDefinition.RESOURCE_MAX_HOPE.key,
    CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key,
    CharacterScalarDefinition.COMBAT_DAMAGE.key,
    CharacterScalarDefinition.COMBAT_EVASION.key,
    CharacterScalarDefinition.COMBAT_ARMOR_SCORE.key,
    CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key,
    CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD.key,
  ]);
});

test('missing owner selections produce stable fallback labels, empty summaries, and no unarmored slot pool', () => {
  const harness = createHarness();
  harness.classes.state.primary.classId = 'missing-class';
  harness.classes.state.primary.subclassId = 'missing-subclass';
  harness.heritage.state.primaryAncestryId = 'unknown-ancestry';
  harness.heritage.state.secondaryAncestryId = 'ignored-in-standard-mode';
  harness.heritage.state.communityId = 'unknown-community';
  harness.pack.traits.traits = [];

  const model = harness.manager.getReadModel();

  assert.equal(model.identity.className, 'missing-class');
  assert.equal(model.identity.subclassName, 'missing-subclass');
  assert.equal(model.identity.heritage, 'unknown-ancestry / unknown-community');
  assert.deepEqual(model.traits.map((trait) => trait.label), TRAIT_IDS);
  assert.deepEqual(model.equipment.activeWeapons, []);
  assert.equal(model.equipment.activeArmor, null);
  assert.deepEqual(model.equipment.inventory, []);
  assert.deepEqual({
    marked: model.resources.armorSlots.marked,
    maximum: model.resources.armorSlots.maximum,
    readOnly: model.resources.armorSlots.readOnly,
  }, { marked: 0, maximum: 0, readOnly: false });
  assert.equal(model.resources.armorSlots.maximumDetails.value, 5);
  assert.deepEqual(model.experiences, []);
  assert.deepEqual(model.features, {
    hopeFeature: null,
    classFeatures: [],
    subclassFeatures: [],
    heritageFeatures: [],
  });

  harness.classes.state.primary = { slot: 'primary', source: 'base' };
  harness.heritage.state = { ancestryMode: 'standard', selectedAncestryFeatureIds: [] };
  const emptyIdentity = harness.manager.getReadModel().identity;
  assert.equal(emptyIdentity.className, 'Not selected');
  assert.equal(emptyIdentity.subclassName, 'Not selected');
  assert.equal(emptyIdentity.heritage, 'Not selected');
});

test('counter command delegates exact primary intent without local capacity calculation and returns owner-updated state', () => {
  const harness = createHarness();

  const model = harness.manager.updatePrimaryProfileCounter('markedHitPoints', 6);

  assert.deepEqual(harness.profiles.counterCalls, [{
    profileId: PRIMARY,
    counter: 'markedHitPoints',
    value: 6,
  }]);
  assert.equal(model.resources.hitPoints.marked, 6);
  assert.deepEqual(harness.derived.breakdownCalls.map((call) => call.key).slice(1, 5), [
    CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key,
    CharacterScalarDefinition.RESOURCE_MAX_STRESS.key,
    CharacterScalarDefinition.RESOURCE_MAX_HOPE.key,
    CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key,
  ]);
  assert.deepEqual(harness.derived.valueCalls, []);
});

test('gold commands delegate exact primary intent and preserve owner no-op behavior', () => {
  const harness = createHarness();

  harness.manager.updatePrimaryGold(120);
  harness.manager.adjustPrimaryGold(5);
  const adjusted = harness.manager.adjustPrimaryGold(0);
  const updated = harness.manager.updatePrimaryGoldHandfuls(9);

  assert.deepEqual(harness.profiles.goldCalls, [
    { method: 'updateProfileGold', profileId: PRIMARY, value: 120 },
    { method: 'adjustProfileGold', profileId: PRIMARY, value: 5 },
    { method: 'adjustProfileGold', profileId: PRIMARY, value: 0 },
    { method: 'updateProfileGoldHandfuls', profileId: PRIMARY, value: 9 },
  ]);
  assert.equal(harness.profiles.writes, 3);
  assert.deepEqual(adjusted.resources.gold, {
    goldHandfuls: 125,
    handfuls: 5,
    bags: 2,
    chest: 1,
  } satisfies CharacterGoldReadModel);
  assert.deepEqual(updated.resources.gold, {
    goldHandfuls: 9,
    handfuls: 9,
    bags: 0,
    chest: 0,
  } satisfies CharacterGoldReadModel);
});

test('owner command rejection propagates without CharacterSheet state or partial writes', () => {
  const harness = createHarness();
  harness.profiles.rejectCounter = true;
  harness.profiles.rejectGold = true;

  assert.throws(
    () => harness.manager.updatePrimaryProfileCounter('hope', 4),
    /counter rejected/,
  );
  assert.throws(() => harness.manager.updatePrimaryGold(1), /gold rejected/);

  assert.equal(harness.profiles.writes, 0);
  assert.deepEqual(harness.profiles.getPrimaryProfilePlayState(), {
    markedHitPoints: 2,
    markedStress: 1,
    hope: 3,
    goldHandfuls: 234,
  });
});

test('owner changes are reflected on the next read without CharacterSheet cache, revision, or event-owned state', () => {
  const harness = createHarness();
  const first = harness.manager.getReadModel();

  harness.settings.characterName = 'Changed';
  harness.leveling.state.level = 7;
  harness.profiles.playState.hope = 5;
  harness.derived.breakdowns.set(
    CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key,
    scalarBreakdown(CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key, 6, 11),
  );
  harness.derived.breakdowns.set(
    CharacterScalarDefinition.RESOURCE_MAX_HOPE.key,
    scalarBreakdown(CharacterScalarDefinition.RESOURCE_MAX_HOPE.key, 6, 5),
  );
  const second = harness.manager.getReadModel();

  assert.equal(first.identity.characterName, 'Vesper');
  assert.equal(first.identity.level, 3);
  assert.equal(first.resources.hope.current, 3);
  assert.equal(first.resources.hitPoints.maximum, 8);
  assert.equal(second.identity.characterName, 'Changed');
  assert.equal(second.identity.level, 7);
  assert.equal(second.resources.hope.current, 5);
  assert.equal(second.resources.hope.maximum, 5);
  assert.equal(second.resources.hitPoints.maximum, 11);
});

test('selected Transformation joins shared heritage feature summaries as prose only', () => {
  const harness = createHarness();
  harness.pack.heritage.transformations = [{ id: 'ghost', name: 'Ghost', text: 'Unfinished.',
    features: [{ id: 'ghost-body', name: 'Body', text: 'Pass through.' }], questions: [] }];
  harness.heritage.state.transformationId = 'ghost';
  const selected = harness.manager.getReadModel().features.heritageFeatures.filter((feature) => feature.sourceKind === 'transformation');
  assert.equal(selected.length, 1);
  assert.equal(selected[0].id, 'ghost-body');
  assert.equal(selected[0].text, 'Pass through.');
  harness.heritage.state.transformationId = null;
  assert.equal(harness.manager.getReadModel().features.heritageFeatures.some((feature) => feature.sourceKind === 'transformation'), false);
});


test('sheet scales every structured weapon term with current Proficiency', () => {
  const { manager, equipment, derived } = createHarness();
  equipment.summary.primaryWeapon = equipmentEntry('compound', {
    attackTrait: { kind: 'spellcast' },
    damage: { terms: [{ die: 'd8', dicePerProficiency: 1 }, { die: 'd6', dicePerProficiency: 2 }], modifier: -1, type: 'magic' },
  });
  derived.breakdowns.set(CharacterScalarDefinition.COMBAT_PROFICIENCY.key, scalarBreakdown(CharacterScalarDefinition.COMBAT_PROFICIENCY.key, 3, 3));
  assert.equal(manager.getReadModel().equipment.activeWeapons[0].damageDisplay, '3d8+6d6-1 Magic');
});


test('class scalar display uses declared primary choices and owning catalog labels in source order without feature identity dispatch', () => {
  const harness = createHarness(); configureSelectedCharacter(harness);
  const target = CharacterScalarDefinition.CLASS_COMBO_DIE_SIZE.key;
  const selected = harness.pack.classes.classes[0];
  const choice = { input: { kind: 'choice', label: 'Size', required: true }, options: [{ id: 'step', label: 'Current die', resolution: { kind: 'scalar_step', target, catalogId: 'sizes', direction: 1 } }] } as const;
  selected.valueCatalogs = [{ id: 'sizes', values: [{ value: 6, label: 'six-sided' }] }];
  selected.advancementOptions = [2, 3].map((tier) => ({ id: `step-${tier}`, tier, name: 'Step', text: '', maxSelections: 1, choice })) as never;
  harness.derived.breakdowns.set(target, scalarBreakdown(target, 4, 6));
  assert.deepEqual(harness.manager.getReadModel().features.classScalarValues, [{ classId: 'bard', target, catalogId: 'sizes', label: 'Current die', valueLabel: 'six-sided' }]);
  selected.valueCatalogs = [{ id: 'sizes', values: [{ value: 8, label: 'eight-sided' }] }];
  assert.deepEqual(harness.manager.getReadModel().features.classScalarValues, undefined);
  selected.valueCatalogs = [];
  assert.deepEqual(harness.manager.getReadModel().features.classScalarValues, undefined);
});


test('conditional class feature active indication follows only its own effective source-granted weapon', () => {
  const harness = createHarness(); configureSelectedCharacter(harness);
  const selected = harness.pack.classes.classes[0];
  selected.features.find((feature) => feature.id === 'rally')!.equipmentGrants = [{ id: 'grant-one', kind: 'weapon', equipmentId: 'source-blade', condition: { kind: 'no_active_weapons' }, effectiveSlot: 'primary' }];
  const read = () => harness.manager.getReadModel().features.classFeatures.find((feature) => feature.id === 'rally')?.activeEquipmentGrant;
  harness.equipment.summary.primaryWeapon = equipmentEntry('source-blade', { sourceGranted: true });
  assert.equal(read(), true);
  harness.equipment.summary.primaryWeapon = equipmentEntry('source-blade');
  assert.equal(read(), undefined);
  harness.equipment.summary.primaryWeapon = equipmentEntry('other', { sourceGranted: true });
  assert.equal(read(), undefined);
  harness.equipment.summary.primaryWeapon = null;
  assert.equal(read(), undefined);
  harness.equipment.summary.primaryWeapon = equipmentEntry('source-blade', { sourceGranted: true });
  assert.equal(read(), true);
});

test('primary, secondary and structured non-slot damage incorporate the derived modifier exactly once', () => {
  const harness = createHarness();
  configureSelectedCharacter(harness);
  const { derived, equipment, manager } = harness;
  const original = equipment.summary.primaryWeapon!;
  equipment.summary.activeNonSlotWeapons.push({
    ...original, id: 'unarmed', title: 'Unarmed',
  });
  const damage = CharacterScalarDefinition.COMBAT_DAMAGE.key;
  derived.breakdowns.set(damage, scalarBreakdown(damage, 0, -2));
  const model = manager.getReadModel();
  assert.equal(model.damageModifier?.value, -2);
  assert.deepEqual(model.equipment.activeWeapons.map(weapon => weapon.damageDisplay), [
    '3d8-2 Physical', '3d8 Physical', 'Special damage', '3d8-2 Physical',
  ]);
  assert.equal(original.damage?.modifier, 0);
});

test('Sheet projects Prayer Dice only through its resource owner read model', () => {
  const harness = createHarness();
  let model: { featureId: string; current: number; maximum: number } | null = { featureId: 'prayer-source', current: 0, maximum: 4 };
  Object.assign(harness.profiles, { getPrayerDiceReadModel: () => model });
  assert.deepEqual(harness.manager.getReadModel().prayerDice, model);
  model = { featureId: 'prayer-source', current: 3, maximum: 4 };
  assert.deepEqual(harness.manager.getReadModel().prayerDice, model);
  model = null;
  assert.equal(harness.manager.getReadModel().prayerDice, undefined);
});

test('Sheet projects optional Slayer Dice directly from its resource owner', () => {
  const harness = createHarness();
  let model: { current: number; maximum: number } | null = { current: 0, maximum: 2 };
  Object.assign(harness.profiles, { getSlayerDiceReadModel: () => model });
  assert.deepEqual(harness.manager.getReadModel().slayerDice, { current: 0, maximum: 2 });
  model = { current: 3, maximum: 3 };
  assert.deepEqual(harness.manager.getReadModel().slayerDice, { current: 3, maximum: 3 });
  model = null;
  assert.equal(harness.manager.getReadModel().slayerDice, undefined);
});
