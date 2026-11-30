import test from 'node:test';
import assert from 'node:assert/strict';

import { EquipmentManager } from '../../../src/app/managers/EquipmentManager.ts';
import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import type {
  AppEventBus,
  CharacterEquipmentState,
  CharacterState,
  DerivedDataEnhancementTemplateSource,
  EnhancementContributionRequest,
  EnhancementEntry,
  EquipmentPlayActionInput,
  ICharacterStorageManager,
  IDerivedDataManager,
  IEnhancementManager,
  IEquipmentManager,
  IClassFeatureManager,
  IDiceResolutionManager,
  PersistedEnhancementContribution,
  DiceResultReadModel,
  DiceResultRequestInput,
  CharacterProfileCounterKey,
} from '../../../src/app/types.ts';

const PACK = {
  classes: [{
    id: 'bard',
    name: 'Bard',
    suggestedLoadout: {
      primaryWeaponId: 'sword',
      secondaryWeaponId: 'dagger',
      armorId: 'leather',
    },
    startingInventory: {
      take: [{ kind: 'gold', handfuls: 1 }, { kind: 'item', itemId: 'potion', quantity: 2 }],
      choices: [{
        id: 'starter-choice',
        label: 'Choose one',
        choose: 1,
        options: [
          { kind: 'item', itemId: 'charm', quantity: 1 },
          { kind: 'item', itemId: 'potion', quantity: 1 },
        ],
      }],
    },
  }],
  weapons: [{
    id: 'sword',
    name: 'Sword',
    slot: 'primary',
    burden: 'one-handed',
    tier: 1,
    damage: { terms: [{ die: 'd8', dicePerProficiency: 1 }], modifier: 0, type: 'physical' },
    enhancements: [{
      id: 'balanced',
      duration: { kind: 'while_equipped' },
      effects: [{
        type: 'modifier',
        target: 'combat.evasion',
        operation: 'add',
        amount: { kind: 'fixed', value: 1 },
      }],
    }],
  }, {
    id: 'greatsword',
    name: 'Greatsword',
    slot: 'primary',
    burden: 'two-handed',
    tier: 1,
    damage: { terms: [{ die: 'd10', dicePerProficiency: 1 }], modifier: 0, type: 'physical' },
  }, {
    id: 'dagger',
    name: 'Dagger',
    slot: 'secondary',
    burden: 'one-handed',
    tier: 1,
    damage: { terms: [{ die: 'd4', dicePerProficiency: 1 }], modifier: 0, type: 'physical' },
  }, {
    id: 'chair',
    name: 'Battle Wheelchair',
    slot: 'primary',
    burden: 'one-handed',
    doesNotOccupyWeaponSlot: true,
    tier: 1,
  }],
  armors: [{
    id: 'leather',
    name: 'Leather Armor',
    armorScore: 3,
    armorSlots: 3,
    tier: 1,
    baseThresholds: { minor: 1, major: 5, severe: 11 },
    enhancements: [{
      id: 'quiet',
      duration: { kind: 'while_equipped' },
      effects: [{
        type: 'modifier',
        target: 'combat.evasion',
        operation: 'add',
        amount: { kind: 'fixed', value: 1 },
      }],
    }],
  }, {
    id: 'plate',
    name: 'Plate Armor',
    armorScore: 4,
    armorSlots: 4,
    tier: 2,
    baseThresholds: { minor: 1, major: 7, severe: 15 },
  }],
  items: [{
    id: 'charm',
    name: 'Lucky Charm',
    itemType: 'loot',
    enhancements: [{
      id: 'hopeful',
      duration: { kind: 'while_carried' },
      effects: [{
        type: 'modifier',
        target: 'resource.max_hope',
        operation: 'add',
        amount: { kind: 'fixed', value: 1 },
      }],
    }],
  }, {
    id: 'potion',
    name: 'Health Potion',
    itemType: 'consumable',
    enhancements: [{
      id: 'healing',
      duration: { kind: 'until_removed' },
      trigger: { timing: 'on_use' },
      effects: [{
        type: 'resource_change',
        target: 'resource.current_hit_points',
        operation: 'add',
        amount: { kind: 'dice', count: 1, dieSize: 4 },
      }],
    }],
  }, {
    id: 'repair-kit',
    name: 'Repair Kit',
    itemType: 'consumable',
    enhancements: [{
      id: 'repair',
      duration: { kind: 'until_removed' },
      trigger: { timing: 'on_use' },
      effects: [{
        type: 'resource_change',
        target: 'resource.current_armor_slots',
        operation: 'subtract',
        amount: { kind: 'fixed', value: 2 },
      }],
    }],
  }],
};

function emptyEquipment(): CharacterEquipmentState {
  return {
    availableWeaponIds: [],
    availableArmors: [],
    availableItems: [],
    equipped: { activeNonSlotWeaponIds: [] },
  };
}

class FakeCharacterManager {
  equipment = emptyEquipment();
  level = 10;
  classState = {
    primary: { slot: 'primary' as const, source: 'base' as const, classId: 'bard', subclassId: 'troubadour' },
    secondary: { slot: 'secondary' as const, source: 'multiclass' as const, enabled: false },
  };
  customContent = {
    weapons: [{
      id: 'custom-sword',
      name: 'Custom Sword',
      slot: 'primary',
      attackTrait: { kind: 'fixed', traitId: 'strength' },
      range: 'melee',
      damage: { terms: [{ die: 'd8', dicePerProficiency: 1 }], modifier: 0, type: 'physical' },
      burden: 'one-handed',
      tier: 1,
    }],
    armor: [{
      id: 'custom-armor',
      name: 'Custom Armor',
      armorScore: 2,
      armorSlots: 2,
      tier: 1,
      baseThresholds: { minor: 1, major: 4, severe: 9 },
    }],
    items: [{ id: 'custom-item', name: 'Custom Item', itemType: 'loot', text: 'Useful.' }],
    effects: [],
  };
  replaceCount = 0;
  failNextReplace = false;

  getEquipmentState() { return structuredClone(this.equipment); }
  replaceEquipmentState(value: CharacterEquipmentState) {
    if (this.failNextReplace) {
      this.failNextReplace = false;
      throw new Error('Equipment persistence failed.');
    }
    this.replaceCount += 1;
    this.equipment = structuredClone(value);
    return this.getSnapshot();
  }
  getSnapshot(): CharacterState {
    return {
      document: {
        metadata: {
          name: 'Hero',
          createdAt: '2026-01-01T00:00:00.000Z',
          packId: 'core',
        },
        build: {
          equipment: structuredClone(this.equipment),
          classState: structuredClone(this.classState),
        },
      },
    } as CharacterState;
  }
  getClassState() { return structuredClone(this.classState); }
  getAdvancementState() { return { level: this.level }; }
  getCustomContent() { return structuredClone(this.customContent); }
  getCustomWeapons() { return structuredClone(this.customContent.weapons); }
  getCustomArmor() { return structuredClone(this.customContent.armor); }
  getCustomItems() { return structuredClone(this.customContent.items); }
}

function createEligibilityOwnerFakes(character: FakeCharacterManager, pack: Record<string, unknown> | null) {
  const classRecords = pack && Array.isArray(pack.classes) ? pack.classes : [];
  const subclassRecords = pack && Array.isArray(pack.subclasses) ? pack.subclasses : [];
  return {
    classManager: { getSnapshot: () => structuredClone(character.classState) },
    levelingManager: {
      getCurrentTier: () => character.level >= 8 ? 4 : character.level >= 5 ? 3 : character.level >= 2 ? 2 : 1,
    },
    packManager: {
      getLevelingPackReadModel: () => ({
        tiers: [
          { tier: 1, levelRange: [1, 1] },
          { tier: 2, levelRange: [2, 4] },
          { tier: 3, levelRange: [5, 7] },
          { tier: 4, levelRange: [8, 10] },
        ],
      }),
      getClassPackReadModel: () => ({
        classes: (pack && Array.isArray(pack.classes) ? pack.classes : []).flatMap((rawClass): unknown[] => {
          if (!rawClass || typeof rawClass !== 'object') return [];
          const classRecord = rawClass as Record<string, unknown>;
          if (typeof classRecord.id !== 'string') return [];
          return [{
            id: classRecord.id,
            features: classRecord.features ?? [],
            subclasses: subclassRecords.flatMap((rawSubclass): unknown[] => {
              const subclass = rawSubclass as Record<string, unknown>;
              return subclass.classId === classRecord.id && typeof subclass.id === 'string'
                ? [{ id: subclass.id, spellcastTraitId: subclass.spellcastTraitId }]
                : [];
            }),
          }];
        }),
      }),
    },
  };
}

class FakeEnhancementManager {
  planOverride:any=null;
  contributions: PersistedEnhancementContribution[] = [];
  submissions: EnhancementContributionRequest[] = [];
  removals: Array<{ sourceKind: string; sourceIds: string[] }> = [];
  translations: Array<{ records: unknown; source: DerivedDataEnhancementTemplateSource }> = [];
  failNextReconcile = false;
  batchWrites = 0;
  onBatch: (() => void) | null = null;
  reconcileSourceContributionBatches(scope: {sourceKind:string;sourceSystem:string}, batches: readonly EnhancementContributionRequest[]) {
    if (this.failNextReconcile) { this.failNextReconcile = false; throw new Error('Enhancement reconciliation failed.'); }
    const next = [...this.contributions.filter((entry) => entry.sourceKind !== scope.sourceKind || entry.sourceSystem !== scope.sourceSystem),
      ...batches.flatMap((batch) => batch.contributions)];
    if (JSON.stringify(next) !== JSON.stringify(this.contributions)) this.batchWrites += 1;
    this.submissions.push(...structuredClone(batches));
    this.contributions = structuredClone(next);
    this.onBatch?.();
    return this.getSnapshot();
  }

  getSnapshot() { return { requests: [], contributions: structuredClone(this.contributions) }; }
  inspectEnhancementTemplateRecords(records: unknown) {
    if(this.planOverride)return structuredClone(this.planOverride);
    const normalized = Array.isArray(records) ? structuredClone(records).filter((entry) => (
      entry && typeof entry === 'object' && Array.isArray((entry as { effects?: unknown }).effects)
    )).map((entry) => {
      const record = entry as Record<string, unknown>;
      const effects = (record.effects as unknown[]).filter((effect) => {
        if (!effect || typeof effect !== 'object') return false;
        const value = effect as Record<string, unknown>;
        if (value.type !== 'resource_change') return value.type === 'modifier';
        const amount = value.amount as Record<string, unknown> | undefined;
        return amount?.kind !== 'dice'
          || (Number.isInteger(amount.count) && Number(amount.count) > 0 && [4, 6, 8, 10, 12, 20].includes(Number(amount.dieSize)));
      });
      return { ...record, effects };
    }) as Array<{
      id: string;
      duration?: { kind: string };
      trigger?: { timing: string; event: string };
      profile?: { scope: string };
      effects: Array<Record<string, unknown>>;
    }> : [];
    const entries = normalized.flatMap((record) => record.effects
      .filter((effect) => effect && typeof effect === 'object')
      .map((effect) => ({
      templateId: record.id,
      ...(record.duration ? { duration: record.duration } : {}),
      ...(record.trigger ? { trigger: record.trigger } : {}),
      ...(record.profile ? { profile: record.profile } : {}),
      effect,
    })));
    return {
      records: normalized,
      inspectionOnlyRecords:[],
      itemUseRecords:normalized,
      scalarRecords: normalized.flatMap((record) => {
        const effects = record.effects.filter((effect) => effect?.type === 'modifier');
        return effects.length && record.duration ? [{ ...record, effects }] : [];
      }),
      resourceChanges: entries.filter((entry) => entry.effect.type === 'resource_change'),
      allowances: entries.filter((entry) => entry.effect.type === 'allowance'),
      capabilities: entries.filter((entry) => entry.effect.type === 'capability'),
      playerManagedRules: entries.filter((entry) => entry.effect.type === 'roll_rule'),
    };
  }
  reconcileSourceContributions(input: EnhancementContributionRequest) {
    if (this.failNextReconcile) {
      this.failNextReconcile = false;
      throw new Error('Enhancement reconciliation failed.');
    }
    this.submissions.push(structuredClone(input));
    this.contributions = [
      ...this.contributions.filter((entry) => entry.sourceKind !== input.sourceKind || entry.sourceId !== input.sourceId),
      ...structuredClone(input.contributions),
    ];
    return this.getSnapshot();
  }
  removeRequestsAndContributionsBySource(sourceKind: string, sourceIds: string | readonly string[]) {
    const ids = typeof sourceIds === 'string' ? [sourceIds] : [...sourceIds];
    this.removals.push({ sourceKind, sourceIds: ids });
    const selected = new Set(ids);
    this.contributions = this.contributions.filter(
      (entry) => entry.sourceKind !== sourceKind || !selected.has(entry.sourceId),
    );
    return this.getSnapshot();
  }
  getContributionsBySource(sourceKind: string, sourceId: string): EnhancementEntry[] {
    return structuredClone(this.contributions.filter(
      (entry) => entry.sourceKind === sourceKind && entry.sourceId === sourceId,
    ));
  }
  createContributionsFromEnhancementRecords(
    records: unknown,
    source: DerivedDataEnhancementTemplateSource,
  ): PersistedEnhancementContribution[] {
    this.translations.push({ records: structuredClone(records), source: structuredClone(source) });
    if (!Array.isArray(records)) return [];
    return records.flatMap((record, recordIndex) => {
      const enhancement = record as Record<string, unknown>;
      const effects = Array.isArray(enhancement.effects) ? enhancement.effects : [];
      return effects.flatMap((effect, effectIndex) => {
        const value = effect as Record<string, unknown>;
        if (value.type !== 'modifier') return [];
        return [{
          id: `${source.sourceKind}:${source.sourceId}:${String(enhancement.id ?? recordIndex)}:${effectIndex + 1}`,
          sourceKind: source.sourceKind,
          sourceId: source.sourceId,
          profileId: source.profileId,
          target: value.target,
          operation: value.operation,
          amount: structuredClone(value.amount),
          duration: 'until_removed',
          templateId: String(enhancement.id ?? recordIndex),
          ...(source.sourceSystem ? { sourceSystem: source.sourceSystem } : {}),
          ...(source.equipmentId ? { equipmentId: source.equipmentId } : {}),
          ...(source.enhancementId ? { enhancementId: source.enhancementId } : {}),
        } as PersistedEnhancementContribution];
      });
    });
  }
}

class FakeDerivedDataManager {
  values = new Map([
    [CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key, 0],
  ]);
  reads: Array<Parameters<IDerivedDataManager['getDerivedScalarValue']>[0]> = [];
  getDerivedScalarValue(key: Parameters<IDerivedDataManager['getDerivedScalarValue']>[0]) {
    this.reads.push(key);
    return this.values.get(key) ?? 0;
  }
}

class FakeClassFeatureManager {
  playState = { markedHitPoints: 3, markedStress: 2, hope: 2, goldHandfuls: 0 };
  counterUpdates: Array<{ key: CharacterProfileCounterKey; value: number; maximum?: number }> = [];
  goldChanges: Array<[number, number]> = [];
  failNextCounterUpdate = false;

  getPrimaryProfilePlayState() { return structuredClone(this.playState); }
  updateProfileCounter(_profileId: string, key: CharacterProfileCounterKey, value: number, maximum?: number) {
    if (this.failNextCounterUpdate) {
      this.failNextCounterUpdate = false;
      throw new Error('Runtime counter update failed.');
    }
    this.counterUpdates.push({ key, value, maximum });
    this.playState[key as keyof typeof this.playState] = value;
    return structuredClone(this.playState);
  }
  replacePrimaryStartingGold(previous: number, next: number) {
    this.goldChanges.push([previous, next]);
    this.playState.goldHandfuls = Math.max(0, this.playState.goldHandfuls - previous + next);
    return structuredClone(this.playState);
  }
}

class FakeDiceResolutionManager {
  pending: DiceResultReadModel | null = null;
  sequence = 0;
  failNextCreate = false;
  failNextComplete = false;

  getPendingDiceResultRequest() { return this.pending ? structuredClone(this.pending) : null; }
  createDiceResultRequest(input: DiceResultRequestInput) {
    if (this.failNextCreate) {
      this.failNextCreate = false;
      throw new Error('Dice request creation failed.');
    }
    this.pending = {
      ...structuredClone(input),
      id: `dice-${++this.sequence}`,
      status: 'pending',
      displayText: input.displayText ?? input.actionLabel,
    };
    return structuredClone(this.pending);
  }
  completeDiceResultRequest(id: string, result: number) {
    if (this.failNextComplete) {
      this.failNextComplete = false;
      throw new Error('Dice request completion failed.');
    }
    const completion = this.validateDiceResultCompletion(id, result);
    this.pending = null;
    return completion;
  }
  validateDiceResultCompletion(id: string, result: number) {
    if (!this.pending || this.pending.id !== id) throw new Error('Unknown request.');
    const request = structuredClone(this.pending);
    if (!Number.isFinite(result)) throw new Error('Invalid result.');
    return { request, result: Math.trunc(result) };
  }
  cancelDiceResultRequest() { const pending = this.pending; this.pending = null; return pending; }
}

function createHarness(pack: Record<string, unknown> = PACK, eventBus?: AppEventBus) {
  const character = new FakeCharacterManager();
  const enhancements = new FakeEnhancementManager();
  const derived = new FakeDerivedDataManager();
  const runtime = new FakeClassFeatureManager();
  const resolution = new FakeDiceResolutionManager();
  const manager: IEquipmentManager = new EquipmentManager({
    eventBus,
    characterManager: character as unknown as ICharacterStorageManager,
    ...createEligibilityOwnerFakes(character, pack),
    derivedDataManager: derived as unknown as IDerivedDataManager,
    enhancementManager: enhancements as unknown as IEnhancementManager,
    classFeatureManager: runtime as unknown as IClassFeatureManager,
    diceResolutionManager: resolution as unknown as IDiceResolutionManager,
    resolveActivePackData: () => pack,
  });
  return { manager, character, enhancements, derived, runtime, resolution };
}

test('all public IEquipmentManager members are available', () => {
  const { manager } = createHarness();
  const members: Array<keyof IEquipmentManager> = [
    'getEquipmentState', 'getSelectedEquipmentSummary', 'getEquipmentPlayReadModel',
    'getSuggestedEquipment', 'getPrimaryWeaponCatalog', 'getSecondaryWeaponCatalog',
    'getArmorCatalog', 'getItemCatalog', 'getEquipmentActionInfo', 'getEquipmentPlayActionInfo',
    'getEquipmentPlayEquipLockState', 'getStartingItemsPackReadModel', 'getEquipmentModeContextReadModel',
    'getEquippedArmorSlotReadModel', 'hasStartingItemSet', 'addSuggestedEquipment',
    'addWeaponToAvailable', 'addArmorToAvailable', 'addItemToAvailable',
    'addPrimaryClassStartingItems', 'addStartingItems', 'removePrimaryClassStartingItemSets',
    'removeWeaponFromAvailable', 'removeArmorFromAvailable', 'removeItemFromAvailable',
    'removeDeletedCustomEquipmentReferences', 'setEquippedPrimaryWeapon',
    'setEquippedSecondaryWeapon', 'setEquippedArmor', 'addAndEquipCatalogEntry',
    'markEquippedArmorSlot', 'unmarkEquippedArmorSlot', 'repairEquippedArmorSlots',
    'repairAllEquippedArmorSlots', 'useItemInPlay', 'completeItemUseDiceResult',
    'activateItemInPlay', 'equipWeaponInPlay', 'unequipWeaponInPlay',
    'equipArmorInPlay', 'unequipArmorInPlay', 'removeWeaponInPlay',
    'removeArmorInPlay', 'incrementItemQuantityInPlay',
    'decrementItemQuantityInPlay', 'removeItemInPlay', 'equipItemInPlay',
    'unequipItemInPlay',
  ];
  assert.deepEqual(members.map((name) => typeof manager[name]), Array(members.length).fill('function'));
});

test('Equipment catalog acquisition equips empty assigned slots in one commit per piece', () => {
  const { manager, character, enhancements } = createHarness();
  const reconciled: CharacterEquipmentState['equipped'][] = [];
  enhancements.onBatch = () => reconciled.push(manager.getEquipmentState().equipped);

  assert.equal(manager.addWeaponToAvailable('sword', 'equip-if-empty').equipped.primaryWeaponId, 'sword');
  assert.equal(manager.addWeaponToAvailable('dagger', 'equip-if-empty').equipped.secondaryWeaponId, 'dagger');
  assert.equal(manager.addArmorToAvailable('leather', 'equip-if-empty').equipped.armorId, 'leather');

  assert.equal(character.replaceCount, 3);
  assert.deepEqual(reconciled, [
    { activeNonSlotWeaponIds: [], primaryWeaponId: 'sword' },
    { activeNonSlotWeaponIds: [], primaryWeaponId: 'sword', secondaryWeaponId: 'dagger' },
    { activeNonSlotWeaponIds: [], primaryWeaponId: 'sword', secondaryWeaponId: 'dagger', armorId: 'leather' },
  ]);
  const state = manager.getEquipmentState();
  assert.deepEqual(state.availableWeaponIds, ['sword', 'dagger']);
  assert.deepEqual(state.availableArmors, [{ armorId: 'leather', markedSlots: 0 }]);
  assert.deepEqual([...new Set(enhancements.contributions.map(entry => entry.sourceId))].sort(), ['leather', 'sword']);
});

test('Equipment catalog acquisition keeps occupied slots and both two-handed conflicts intact', () => {
  const pack = structuredClone(PACK);
  pack.weapons.push({ ...pack.weapons[2]!, id: 'another-dagger', name: 'Another dagger' });
  const { manager, character } = createHarness(pack);
  character.level = 5;
  manager.addWeaponToAvailable('dagger', 'equip-if-empty');
  manager.addWeaponToAvailable('greatsword', 'equip-if-empty');
  assert.equal(manager.getEquipmentState().equipped.primaryWeaponId, undefined);
  manager.addWeaponToAvailable('sword', 'equip-if-empty');
  manager.addWeaponToAvailable('another-dagger', 'equip-if-empty');
  manager.addArmorToAvailable('leather', 'equip-if-empty');
  manager.addArmorToAvailable('plate', 'equip-if-empty');
  assert.deepEqual(manager.getEquipmentState().equipped, {
    primaryWeaponId: 'sword', secondaryWeaponId: 'dagger', armorId: 'leather', activeNonSlotWeaponIds: [],
  });
  assert.deepEqual(manager.getEquipmentState().availableWeaponIds, ['dagger', 'greatsword', 'sword', 'another-dagger']);
  assert.deepEqual(manager.getEquipmentState().availableArmors.map(armor => armor.armorId), ['leather', 'plate']);

  const primary = createHarness().manager;
  primary.addWeaponToAvailable('greatsword', 'equip-if-empty');
  assert.equal(primary.addWeaponToAvailable('sword', 'equip-if-empty').equipped.primaryWeaponId, 'greatsword');
  const state = primary.addWeaponToAvailable('dagger', 'equip-if-empty');
  assert.equal(state.equipped.primaryWeaponId, 'greatsword');
  assert.equal(state.equipped.secondaryWeaponId, undefined);
  assert.deepEqual(state.availableWeaponIds, ['greatsword', 'sword', 'dagger']);
});

test('Equipment acquisition intent applies only to new slot gear; plain acquisition and non-slot items stay in inventory', () => {
  const { manager, character, enhancements } = createHarness();
  manager.addSuggestedEquipment('sword');
  manager.addArmorToAvailable('leather');
  manager.addWeaponToAvailable('chair', 'equip-if-empty');
  manager.addItemToAvailable('potion', 2);
  assert.deepEqual(manager.getEquipmentState().equipped, emptyEquipment().equipped);
  assert.deepEqual(manager.getEquipmentState().availableWeaponIds, ['sword', 'chair']);
  assert.deepEqual(manager.getEquipmentState().availableItems, [{ itemId: 'potion', quantity: 2 }]);

  const writes = character.replaceCount;
  let reconciliations = 0;
  enhancements.onBatch = () => { reconciliations += 1; };
  manager.addWeaponToAvailable('sword', 'equip-if-empty');
  manager.addArmorToAvailable('leather', 'equip-if-empty');
  manager.addWeaponToAvailable('missing', 'equip-if-empty');
  manager.addArmorToAvailable('sword', 'equip-if-empty');
  assert.deepEqual(manager.getEquipmentState().equipped, emptyEquipment().equipped);
  assert.equal(character.replaceCount, writes);
  assert.equal(reconciliations, 0);
});

test('tier eligibility blocks every acquisition path without removing equipment already owned after a tier decrease', () => {
  const pack = structuredClone(PACK) as Record<string, unknown>;
  (pack.weapons as unknown[]).push({
    id: 'tier-three-blade', name: 'Tier Three Blade', slot: 'primary', burden: 'one-handed', tier: 3,
    damage: { terms: [{ die: 'd10', dicePerProficiency: 1 }], modifier: 0, type: 'physical' },
  });
  (pack.armors as unknown[]).push({ id: 'tier-three-armor', name: 'Tier Three Armor', tier: 3 });
  (pack.items as unknown[]).push({ id: 'tier-three-item', name: 'Tier Three Item', tier: 3 });
  const bard = (pack.classes as Array<Record<string, unknown>>)[0];
  assert.ok(bard);
  bard.suggestedLoadout = {
    primaryWeaponId: 'tier-three-blade',
    armorId: 'tier-three-armor',
  };
  const { manager, character } = createHarness(pack);
  character.level = 2;

  assert.equal(manager.getEquipmentActionInfo('tier-three-blade').canAdd, false);
  assert.match(manager.getEquipmentActionInfo('tier-three-blade').note ?? '', /Tier 3/u);
  assert.equal(manager.getStartingItemsPackReadModel().canAdd, false);
  assert.match(manager.getStartingItemsPackReadModel().message, /current tier/u);
  manager.addSuggestedEquipment('tier-three-blade');
  manager.addPrimaryClassStartingItems('bard');
  manager.addWeaponToAvailable('tier-three-blade', 'equip-if-empty');
  manager.addArmorToAvailable('tier-three-armor', 'equip-if-empty');
  manager.addItemToAvailable('tier-three-item');
  manager.addAndEquipCatalogEntry('tier-three-blade');
  manager.setEquippedPrimaryWeapon('tier-three-blade');
  manager.setEquippedArmor('tier-three-armor');
  manager.addStartingItems([
    { kind: 'weapon', equipmentId: 'tier-three-blade', quantity: 1 },
    { kind: 'armor', equipmentId: 'tier-three-armor', quantity: 1 },
    { kind: 'item', equipmentId: 'tier-three-item', quantity: 1 },
  ]);
  assert.deepEqual(manager.getEquipmentState(), emptyEquipment());

  character.level = 5;
  manager.addWeaponToAvailable('tier-three-blade');
  manager.addArmorToAvailable('tier-three-armor');
  manager.addItemToAvailable('tier-three-item');
  character.level = 1;
  assert.deepEqual(manager.getEquipmentState().availableWeaponIds, ['tier-three-blade']);
  assert.equal(manager.getEquipmentState().availableArmors[0]?.armorId, 'tier-three-armor');
  assert.equal(manager.getEquipmentState().availableItems[0]?.itemId, 'tier-three-item');
  manager.equipWeaponInPlay('tier-three-blade');
  manager.equipArmorInPlay('tier-three-armor');
  assert.equal(manager.getEquipmentState().equipped.primaryWeaponId, 'tier-three-blade');
  assert.equal(manager.getEquipmentState().equipped.armorId, 'tier-three-armor');
});

test('magic-capable weapons can be carried but every inactive equip route requires a selected Spellcast subclass', () => {
  const pack = structuredClone(PACK) as Record<string, unknown>;
  pack.subclasses = [
    { id: 'stalwart', classId: 'bard', name: 'Stalwart' },
    { id: 'troubadour', classId: 'bard', name: 'Troubadour', spellcastTraitId: 'presence' },
  ];
  (pack.weapons as unknown[]).push(
    { id: 'magic-staff', name: 'Magic Staff', slot: 'primary', burden: 'one-handed', tier: 1, damage: { terms: [{ die: 'd8', dicePerProficiency: 1 }], modifier: 0, type: 'magic' } },
    { id: 'hybrid-dagger', name: 'Hybrid Dagger', slot: 'secondary', burden: 'one-handed', tier: 1, damage: { terms: [{ die: 'd4', dicePerProficiency: 1 }], modifier: 0, type: 'physical-or-magic' } },
    { id: 'magic-focus', name: 'Magic Focus', slot: 'primary', doesNotOccupyWeaponSlot: true, tier: 1, damage: { terms: [{ die: 'd6', dicePerProficiency: 1 }], modifier: 0, type: 'magic' } },
  );
  const { manager, character } = createHarness(pack);
  character.classState.primary.subclassId = 'stalwart';

  assert.equal(manager.getEquipmentActionInfo('magic-staff').canAdd, true);
  assert.equal(manager.getEquipmentActionInfo('magic-staff').canAddAndEquip, false);
  assert.match(manager.getEquipmentActionInfo('magic-staff').note ?? '', /Spellcast/u);
  manager.addAndEquipCatalogEntry('magic-staff');
  manager.addWeaponToAvailable('hybrid-dagger', 'equip-if-empty');
  manager.addWeaponToAvailable('magic-focus');
  manager.setEquippedPrimaryWeapon('magic-staff');
  manager.setEquippedSecondaryWeapon('hybrid-dagger');
  manager.equipWeaponInPlay('magic-focus');
  assert.equal(manager.getEquipmentState().equipped.primaryWeaponId, undefined);
  assert.equal(manager.getEquipmentState().equipped.secondaryWeaponId, undefined);
  assert.deepEqual(manager.getEquipmentState().equipped.activeNonSlotWeaponIds, []);
  assert.equal(manager.getEquipmentPlayActionInfo('magic-staff').canEquip, false);
  assert.equal(manager.getEquipmentPlayReadModel().weapons
    .filter((entry) => ['magic-staff', 'hybrid-dagger', 'magic-focus'].includes(entry.weaponId))
    .every((entry) => entry.activationDisabled), true);
  manager.setEquippedPrimaryWeapon('sword');
  assert.equal(manager.getEquipmentState().equipped.primaryWeaponId, 'sword');

  character.classState.primary.subclassId = 'troubadour';
  assert.equal(manager.getEquipmentActionInfo('magic-staff').canAddAndEquip, true);
  manager.equipWeaponInPlay('magic-staff');
  manager.equipWeaponInPlay('magic-focus');
  assert.equal(manager.getEquipmentState().equipped.primaryWeaponId, 'magic-staff');
  assert.deepEqual(manager.getEquipmentState().equipped.activeNonSlotWeaponIds, ['magic-focus']);
});

test('catalog and summary reads preserve pack/custom parity and remain defensive', () => {
  const { manager } = createHarness();
  assert.deepEqual(manager.getPrimaryWeaponCatalog().map((entry) => entry.id), [
    'sword', 'greatsword', 'chair', 'custom-sword',
  ]);
  assert.deepEqual(manager.getSecondaryWeaponCatalog().map((entry) => entry.id), ['dagger']);
  assert.deepEqual(manager.getArmorCatalog().map((entry) => entry.id), ['leather', 'plate', 'custom-armor']);
  assert.deepEqual(manager.getItemCatalog().map((entry) => entry.id), [
    'charm', 'potion', 'repair-kit', 'custom-item',
  ]);
  assert.deepEqual(manager.getSuggestedEquipment().map((entry) => entry.id), ['sword', 'dagger', 'leather']);
  const state = manager.getEquipmentState();
  state.availableWeaponIds.push('mutated');
  assert.deepEqual(manager.getEquipmentState(), emptyEquipment());
  assert.equal(manager.getEquipmentModeContextReadModel().defaultMode, 'startingItems');
});

test('completion ends when required starting items are applied and ignores optional Runtime loadout', () => {
  const { manager } = createHarness();
  assert.deepEqual(manager.missingRequirementIds, ['equipment.starting-items']);

  manager.addPrimaryClassStartingItems('bard');
  assert.deepEqual(manager.missingRequirementIds, []);
  assert.equal(manager.hasMissingInformation, false);

  manager.addWeaponToAvailable('sword');
  manager.addArmorToAvailable('leather');
  manager.setEquippedPrimaryWeapon('sword');
  manager.setEquippedArmor('leather');
  assert.deepEqual(manager.missingRequirementIds, []);
  assert.equal(manager.hasMissingInformation, false);

  manager.unequipArmorInPlay();
  manager.unequipWeaponInPlay('primary');
  assert.deepEqual(manager.missingRequirementIds, []);
  assert.equal(manager.hasMissingInformation, false);
});

test('armor acquisition persists one marked-slot record and capacity changes never mutate marks', () => {
  const { manager, character, derived } = createHarness();
  manager.addArmorToAvailable('leather');
  manager.setEquippedArmor('leather');
  derived.values.set(CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key, 3);
  manager.markEquippedArmorSlot();
  manager.markEquippedArmorSlot();
  assert.deepEqual(manager.getEquippedArmorSlotReadModel(), {
    armorId: 'leather',
    markedSlots: 2,
    maximumSlots: 3,
    remainingSlots: 1,
  });

  derived.values.set(CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key, 1);
  assert.equal(manager.getEquippedArmorSlotReadModel()?.markedSlots, 2);
  assert.equal(manager.getEquippedArmorSlotReadModel()?.remainingSlots, 0);
  assert.equal(character.equipment.availableArmors[0]?.markedSlots, 2);
  assert.equal(derived.reads.includes(CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key), true);
  const writesAfterCapacityDecrease = character.replaceCount;
  manager.markEquippedArmorSlot();
  assert.equal(character.replaceCount, writesAfterCapacityDecrease);
  assert.equal(character.equipment.availableArmors[0]?.markedSlots, 2);
  manager.unmarkEquippedArmorSlot();
  manager.repairEquippedArmorSlots(5);
  assert.equal(manager.getEquippedArmorSlotReadModel()?.markedSlots, 0);
  manager.markEquippedArmorSlot();
  manager.repairAllEquippedArmorSlots();
  assert.equal(manager.getEquippedArmorSlotReadModel()?.markedSlots, 0);
});

test('equip rules replace slots, clear two-handed conflicts, and support non-slot weapons', () => {
  const { manager } = createHarness();
  manager.setEquippedSecondaryWeapon('dagger');
  manager.setEquippedPrimaryWeapon('greatsword');
  assert.deepEqual(manager.getEquipmentState().equipped, {
    primaryWeaponId: 'greatsword',
    activeNonSlotWeaponIds: [],
  });
  assert.equal(manager.getEquipmentActionInfo('dagger').canAddAndEquip, false);
  manager.setEquippedPrimaryWeapon('sword');
  manager.setEquippedSecondaryWeapon('dagger');
  manager.addWeaponToAvailable('chair');
  manager.equipWeaponInPlay('chair');
  assert.deepEqual(manager.getEquipmentState().equipped.activeNonSlotWeaponIds, ['chair']);
  manager.unequipWeaponInPlay('chair');
  assert.deepEqual(manager.getEquipmentState().equipped.activeNonSlotWeaponIds, []);
});

test('passive equipment effects use canonical translation and source reconciliation batches', () => {
  const { manager, enhancements } = createHarness();
  manager.setEquippedPrimaryWeapon('sword');
  const swordBatch = enhancements.submissions.findLast((entry) => entry.sourceId === 'sword');
  assert.equal(swordBatch?.contributions[0]?.target, CharacterScalarDefinition.COMBAT_EVASION.key);
  assert.equal(swordBatch?.contributions[0]?.profileId, 'primary');
  const swordRecords = enhancements.translations.findLast((entry) => entry.source.sourceId === 'sword')?.records;
  assert.equal((swordRecords as Array<{ profile?: { scope?: string } }>)[0]?.profile?.scope, 'primary');
  manager.setEquippedArmor('leather');
  const armorBatch = enhancements.submissions.findLast((entry) => entry.sourceId === 'leather');
  assert.deepEqual(armorBatch?.contributions.map((entry) => entry.target), [
    CharacterScalarDefinition.COMBAT_ARMOR_SCORE.key,
    CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key,
    CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD.key,
    CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key,
    CharacterScalarDefinition.COMBAT_EVASION.key,
  ]);
  const armorRecords = enhancements.translations.findLast((entry) => entry.source.sourceId === 'leather')?.records;
  assert.equal(
    (armorRecords as Array<{ profile?: { scope?: string } }>).every((entry) => entry.profile?.scope === 'primary'),
    true,
  );
  manager.setEquippedArmor('plate');
  assert.equal(enhancements.contributions.some((entry) => entry.sourceId === 'leather'), false);
  manager.unequipArmorInPlay();
  assert.equal(enhancements.contributions.some((entry) => entry.sourceId === 'plate'), false);
});

test('while-carried effects follow positive quantity without deleting zero-quantity rows', () => {
  const { manager, enhancements } = createHarness();
  manager.addItemToAvailable('charm', 2);
  assert.equal(enhancements.contributions.some((entry) => entry.sourceId === 'charm'), true);
  manager.decrementItemQuantityInPlay('charm');
  manager.decrementItemQuantityInPlay('charm');
  assert.deepEqual(manager.getEquipmentState().availableItems, [{ itemId: 'charm', quantity: 0 }]);
  assert.equal(enhancements.contributions.some((entry) => entry.sourceId === 'charm'), false);
  manager.incrementItemQuantityInPlay('charm');
  assert.equal(enhancements.contributions.some((entry) => entry.sourceId === 'charm'), true);
  manager.removeItemInPlay('charm');
  assert.deepEqual(manager.getEquipmentState().availableItems, []);
});

test('starting bundles are typed, idempotent, replaceable, removable, and route gold', () => {
  const { manager, runtime } = createHarness();
  const readModel = manager.getStartingItemsPackReadModel();
  assert.equal(readModel.canAdd, true);
  manager.addPrimaryClassStartingItems('bard');
  assert.equal(manager.hasStartingItemSet('primaryClass:bard:startingItems'), true);
  assert.deepEqual(manager.getEquipmentState().availableItems, [
    { itemId: 'potion', quantity: 2 },
    { itemId: 'charm', quantity: 1 },
  ]);
  assert.deepEqual(runtime.goldChanges, [[0, 1]]);
  manager.addPrimaryClassStartingItems('bard');
  assert.equal(runtime.goldChanges.length, 1);
  manager.addPrimaryClassStartingItems('bard', { 'starter-choice': ['potion'] });
  assert.deepEqual(manager.getEquipmentState().availableItems, [{ itemId: 'potion', quantity: 3 }]);
  assert.deepEqual(runtime.goldChanges.at(-1), [1, 1]);
  manager.removePrimaryClassStartingItemSets('bard');
  assert.deepEqual(manager.getEquipmentState().availableItems, []);
  assert.deepEqual(runtime.goldChanges.at(-1), [1, 0]);
});

test('Add Starting Items equips new eligible gear in one batch and preserves manual loadout and marks on reselection', () => {
  const { manager, character, enhancements, runtime, derived } = createHarness();
  derived.values.set(CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key, 3);
  let reconciliations = 0;
  enhancements.onBatch = () => { reconciliations += 1; };

  const added = manager.addPrimaryClassStartingItems('bard');
  assert.deepEqual(added.equipped, {
    primaryWeaponId: 'sword', secondaryWeaponId: 'dagger', armorId: 'leather', activeNonSlotWeaponIds: [],
  });
  assert.equal(character.replaceCount, 1);
  assert.equal(reconciliations, 1);
  assert.deepEqual(runtime.goldChanges, [[0, 1]]);

  manager.setEquippedPrimaryWeapon('');
  manager.setEquippedSecondaryWeapon('dagger');
  manager.setEquippedArmor('leather');
  manager.markEquippedArmorSlot();
  const marks = manager.getEquipmentState().availableArmors[0]!.markedSlots;
  assert.equal(marks, 1);
  const writes = character.replaceCount;

  manager.addPrimaryClassStartingItems('bard');
  assert.equal(character.replaceCount, writes);
  assert.deepEqual(runtime.goldChanges, [[0, 1]]);

  const reselected = manager.addPrimaryClassStartingItems('bard', { 'starter-choice': ['potion'] });
  assert.equal(reselected.equipped.primaryWeaponId, undefined);
  assert.equal(reselected.equipped.secondaryWeaponId, 'dagger');
  assert.equal(reselected.equipped.armorId, 'leather');
  assert.deepEqual(reselected.availableArmors, [{ armorId: 'leather', markedSlots: marks }]);
  assert.deepEqual(reselected.availableItems, [{ itemId: 'potion', quantity: 3 }]);
  assert.equal(character.replaceCount, writes + 1);
  assert.deepEqual(runtime.goldChanges, [[0, 1], [1, 1]]);
});

test('Add Starting Items honors grant order and carries gear that conflicts with an equipped slot', () => {
  const pack = structuredClone(PACK);
  pack.classes[0]!.suggestedLoadout.primaryWeaponId = 'greatsword';
  const empty = createHarness(pack).manager;
  const added = empty.addPrimaryClassStartingItems('bard');
  assert.equal(added.equipped.primaryWeaponId, 'greatsword');
  assert.equal(added.equipped.secondaryWeaponId, undefined);
  assert.deepEqual(added.availableWeaponIds, ['greatsword', 'dagger']);

  const occupied = createHarness(pack).manager;
  occupied.addWeaponToAvailable('dagger', 'equip-if-empty');
  const state = occupied.addPrimaryClassStartingItems('bard');
  assert.equal(state.equipped.primaryWeaponId, undefined);
  assert.equal(state.equipped.secondaryWeaponId, 'dagger');
  assert.equal(state.equipped.armorId, 'leather');
  assert.deepEqual(state.availableWeaponIds, ['dagger', 'greatsword']);
});

test('runtime dice item use requests a result, applies it once, and retains the empty row', () => {
  const { manager, runtime, resolution } = createHarness();
  manager.addItemToAvailable('potion', 1);
  assert.equal(manager.getEquipmentPlayActionInfo('potion').canUse, true);
  manager.useItemInPlay({ equipmentId: 'potion' } satisfies EquipmentPlayActionInput);
  assert.equal(manager.getEquipmentState().availableItems[0]?.quantity, 1);
  assert.equal(resolution.pending?.diceAmount.dieSize, 4);
  manager.completeItemUseDiceResult(resolution.pending?.id ?? '', 3);
  assert.equal(runtime.playState.markedHitPoints, 0);
  assert.equal(manager.getEquipmentState().availableItems[0]?.quantity, 0);
  assert.equal(manager.getEquipmentPlayActionInfo('potion').canUse, false);
});

test('major trait potions materialize until the next rest while ordinary trait potions remain player-managed', () => {
  const pack = structuredClone(PACK) as Record<string, unknown>;
  (pack.items as unknown[]).push({
    id: 'major-agility-potion', name: 'Major Agility Potion', itemType: 'consumable',
    enhancements: [{
      id: 'major-agility', duration: { kind: 'until_next_rest' },
      effects: [{ type: 'modifier', target: 'trait.agility', operation: 'add', amount: { kind: 'fixed', value: 1 } }],
    }],
  }, {
    id: 'agility-potion', name: 'Agility Potion', itemType: 'consumable',
    enhancements: [{
      id: 'agility-next-roll', trigger: { timing: 'on_next', event: 'trait_roll' },
      effects: [{ type: 'modifier', target: 'trait.agility', operation: 'add', amount: { kind: 'fixed', value: 1 } }],
    }],
  });
  const { manager, enhancements } = createHarness(pack);
  manager.addItemToAvailable('major-agility-potion', 1);
  manager.useItemInPlay('major-agility-potion');
  const majorTranslation = enhancements.translations.find((entry) => (
    JSON.stringify(entry.records).includes('major-agility')
  ));
  assert.equal((majorTranslation?.records as Array<{ duration: { kind: string } }>)[0]?.duration.kind, 'until_short_rest');
  assert.equal(enhancements.contributions.some((entry) => entry.sourceId === 'major-agility-potion'), true);
  assert.equal(manager.getEquipmentState().availableItems.find((entry) => entry.itemId === 'major-agility-potion')?.quantity, 0);

  manager.addItemToAvailable('agility-potion', 1);
  enhancements.planOverride=c7Plan([(pack.items as any[]).find(item=>item.id==='agility-potion').enhancements[0]]);
  assert.equal(manager.getEquipmentPlayActionInfo('agility-potion').canUse,false);
  assert.throws(() => manager.useItemInPlay('agility-potion'),/player-managed|rule/u);
  assert.equal(enhancements.translations.some((entry) => (
    entry.source.sourceKind === 'equipment:item' && entry.source.sourceId === 'agility-potion'
  )), false);
  assert.equal(manager.getEquipmentState().availableItems.find((entry) => entry.itemId === 'agility-potion')?.quantity, 1);
});

test('failed major-potion consumption restores the exact prior item-use source batch', () => {
  const pack = structuredClone(PACK) as Record<string, unknown>;
  (pack.items as unknown[]).push({
    id: 'major-agility-potion', name: 'Major Agility Potion', itemType: 'consumable',
    enhancements: [{
      id: 'major-agility', duration: { kind: 'until_next_rest' },
      effects: [{ type: 'modifier', target: 'trait.agility', operation: 'add', amount: { kind: 'fixed', value: 1 } }],
    }],
  });
  const { manager, character, enhancements } = createHarness(pack);
  manager.addItemToAvailable('major-agility-potion', 1);
  enhancements.contributions = [{
    id: 'prior-major-effect', sourceKind: 'equipment:item', sourceId: 'major-agility-potion',
    profileId: 'primary', target: 'trait.agility', operation: 'add',
    amount: { kind: 'fixed', value: 2 }, duration: 'until_short_rest',
  }];
  character.failNextReplace = true;

  assert.throws(() => manager.useItemInPlay('major-agility-potion'), /Equipment persistence failed/u);
  assert.equal(manager.getEquipmentState().availableItems[0]?.quantity, 1);
  assert.deepEqual(
    enhancements.contributions.filter((entry) => entry.sourceId === 'major-agility-potion').map((entry) => entry.id),
    ['prior-major-effect'],
  );
});

test('runtime item use compensates resources, enhancements, inventory, and pending requests at every owner boundary', () => {
  const pack = structuredClone(PACK) as Record<string, unknown>;
  (pack.items as unknown[]).push({
    id: 'atomic-tonic', name: 'Atomic Tonic', itemType: 'consumable',
    enhancements: [{
      id: 'atomic-tonic-effect',
      trigger: { timing: 'on_use', event: 'item_use' },
      duration: { kind: 'until_next_rest' },
      effects: [
        { type: 'resource_change', target: 'resource.current_stress', operation: 'subtract', amount: { kind: 'fixed', value: 1 } },
        { type: 'modifier', target: 'trait.agility', operation: 'add', amount: { kind: 'fixed', value: 1 } },
      ],
    }],
  }, {
    id: 'dice-tonic', name: 'Dice Tonic', itemType: 'consumable',
    enhancements: [{
      id: 'dice-tonic-effect',
      trigger: { timing: 'on_use', event: 'item_use' },
      duration: { kind: 'until_removed' },
      effects: [
        { type: 'resource_change', target: 'resource.current_stress', operation: 'subtract', amount: { kind: 'fixed', value: 1 } },
        { type: 'resource_change', target: 'resource.current_hit_points', operation: 'add', amount: { kind: 'dice', count: 1, dieSize: 4 } },
      ],
    }],
  });
  const { manager, character, enhancements, runtime, resolution } = createHarness(pack);
  manager.addItemToAvailable('atomic-tonic', 1);
  enhancements.contributions = [{
    id: 'prior-tonic', sourceKind: 'equipment:item', sourceId: 'atomic-tonic', profileId: 'primary',
    target: 'trait.agility', operation: 'add', amount: { kind: 'fixed', value: 2 }, duration: 'until_short_rest',
  }];
  character.failNextReplace = true;
  assert.throws(() => manager.useItemInPlay('atomic-tonic'), /Equipment persistence failed/u);
  assert.equal(runtime.playState.markedStress, 2);
  assert.equal(manager.getEquipmentState().availableItems[0]?.quantity, 1);
  assert.deepEqual(enhancements.contributions.map((entry) => entry.id), ['prior-tonic']);

  manager.addItemToAvailable('dice-tonic', 1);
  manager.useItemInPlay('dice-tonic');
  const diceRequestId = resolution.pending?.id ?? '';
  assert.equal(runtime.playState.markedStress, 2);
  assert.equal(manager.getEquipmentState().availableItems.find((entry) => entry.itemId === 'dice-tonic')?.quantity, 1);

  runtime.failNextCounterUpdate = true;
  assert.throws(() => manager.completeItemUseDiceResult(diceRequestId, 2), /Runtime counter update failed/u);
  assert.equal(resolution.pending?.id, diceRequestId);
  assert.equal(runtime.playState.markedStress, 2);
  assert.equal(manager.getEquipmentState().availableItems.find((entry) => entry.itemId === 'dice-tonic')?.quantity, 1);

  resolution.cancelDiceResultRequest(diceRequestId);
  resolution.failNextCreate = true;
  assert.throws(() => manager.useItemInPlay('dice-tonic'), /Dice request creation failed/u);
  assert.equal(runtime.playState.markedStress, 2);
});

test('dice completion validates first and compensates resource and inventory changes when the final completion fails', () => {
  const { manager, runtime, resolution } = createHarness();
  manager.addItemToAvailable('potion', 1);
  manager.useItemInPlay('potion');
  const requestId = resolution.pending?.id ?? '';
  resolution.failNextComplete = true;

  assert.throws(() => manager.completeItemUseDiceResult(requestId, 2.9), /Dice request completion failed/u);
  assert.equal(runtime.playState.markedHitPoints, 3);
  assert.equal(manager.getEquipmentState().availableItems[0]?.quantity, 1);
  assert.equal(resolution.pending?.id, requestId);

  runtime.failNextCounterUpdate = true;
  assert.throws(() => manager.completeItemUseDiceResult(requestId, 2), /Runtime counter update failed/u);
  assert.equal(runtime.playState.markedHitPoints, 3);
  assert.equal(manager.getEquipmentState().availableItems[0]?.quantity, 1);
  assert.equal(resolution.pending?.id, requestId);
});

test('fixed Armor Slot item effects route to EquipmentManager instead of profile counters', () => {
  const { manager, derived, runtime } = createHarness();
  manager.setEquippedArmor('leather');
  derived.values.set(CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key, 3);
  manager.markEquippedArmorSlot();
  manager.markEquippedArmorSlot();
  manager.markEquippedArmorSlot();
  manager.addItemToAvailable('repair-kit', 1);
  manager.activateItemInPlay('repair-kit');
  assert.equal(manager.getEquippedArmorSlotReadModel()?.markedSlots, 1);
  assert.equal(runtime.counterUpdates.length, 0);
  assert.equal(manager.getEquipmentState().availableItems[0]?.quantity, 0);
});

test('runtime removals, quantity adjustments, and custom deletion obey ownership constraints', () => {
  const { manager } = createHarness();
  manager.addAndEquipCatalogEntry('sword');
  const before = manager.getEquipmentState();
  assert.deepEqual(manager.removeWeaponInPlay('sword'), before);
  manager.unequipWeaponInPlay('sword');
  manager.removeWeaponInPlay('sword');
  assert.deepEqual(manager.getEquipmentState().availableWeaponIds, []);
  manager.addAndEquipCatalogEntry('custom-armor');
  manager.removeDeletedCustomEquipmentReferences('armor', 'custom-armor');
  assert.equal(manager.getEquipmentState().equipped.armorId, undefined);
  assert.deepEqual(manager.getEquipmentState().availableArmors, []);
  manager.addItemToAvailable('custom-item', 1);
  manager.decrementItemQuantityInPlay('custom-item');
  manager.decrementItemQuantityInPlay('custom-item');
  assert.equal(manager.getEquipmentState().availableItems[0]?.quantity, 0);
});

test('invalid and repeated operations are no-ops and runtime locks reject equip changes', () => {
  const character = new FakeCharacterManager();
  const enhancements = new FakeEnhancementManager();
  const manager: IEquipmentManager = new EquipmentManager({
    characterManager: character as unknown as ICharacterStorageManager,
    ...createEligibilityOwnerFakes(character, PACK),
    derivedDataManager: new FakeDerivedDataManager() as unknown as IDerivedDataManager,
    enhancementManager: enhancements as unknown as IEnhancementManager,
    resolveActivePackData: () => PACK,
    resolveEquipmentPlayEquipLocks: () => ({ primaryWeaponId: 'Bound weapon.' }),
  });
  assert.deepEqual(manager.addWeaponToAvailable('missing'), emptyEquipment());
  manager.addWeaponToAvailable('sword');
  const writes = character.replaceCount;
  manager.addWeaponToAvailable('sword');
  assert.equal(character.replaceCount, writes);
  assert.throws(() => manager.equipWeaponInPlay('sword'), /Bound weapon/u);
  assert.equal(manager.getEquipmentPlayEquipLockState().lockedSlots.primaryWeaponId, 'Bound weapon.');
  assert.equal(manager.getEquipmentPlayActionInfo('').canEquip, false);
});

test('selected and runtime read models expose active gear, inventory controls, and empty quantities', () => {
  const { manager } = createHarness();
  manager.addWeaponToAvailable('sword');
  manager.addWeaponToAvailable('dagger');
  manager.addWeaponToAvailable('chair');
  manager.addArmorToAvailable('leather');
  manager.addItemToAvailable('potion', 1);
  manager.addItemToAvailable('charm', 1);
  manager.equipWeaponInPlay('sword');
  manager.equipWeaponInPlay('dagger');
  manager.equipWeaponInPlay('chair');
  manager.equipArmorInPlay('leather');
  manager.decrementItemQuantityInPlay('charm');

  const summary = manager.getSelectedEquipmentSummary();
  assert.equal(summary.primaryWeapon?.id, 'sword');
  assert.equal(summary.secondaryWeapon?.id, 'dagger');
  assert.deepEqual(summary.activeNonSlotWeapons.map((entry) => entry.id), ['chair']);
  assert.equal(summary.armor?.id, 'leather');
  assert.equal(summary.items.find((entry) => entry.itemId === 'potion')?.quantity, 1);

  const runtime = manager.getEquipmentPlayReadModel();
  assert.equal(runtime.weapons.find((entry) => entry.weaponId === 'sword')?.active, true);
  assert.equal(runtime.weapons.find((entry) => entry.weaponId === 'chair')?.slot, 'No slot');
  assert.equal(runtime.armors[0]?.active, true);
  assert.equal(runtime.armors[0]?.canRemove, false);
  assert.equal(runtime.items.find((entry) => entry.itemId === 'potion')?.canUse, true);
  assert.equal(runtime.items.find((entry) => entry.itemId === 'charm')?.canUse, false);
  assert.equal(runtime.items.find((entry) => entry.itemId === 'charm')?.canDecrementQuantity, false);
});

test('build action information reports item behavior and exact replacement consequences', () => {
  const { manager } = createHarness();
  assert.deepEqual(manager.getEquipmentActionInfo(''), { canAdd: false, canAddAndEquip: false });
  assert.deepEqual(manager.getEquipmentActionInfo('missing'), { canAdd: false, canAddAndEquip: false });
  assert.deepEqual(manager.getEquipmentActionInfo('potion'), { canAdd: true, canAddAndEquip: false });
  manager.setEquippedPrimaryWeapon('sword');
  assert.match(manager.getEquipmentActionInfo('greatsword').note ?? '', /replace Sword/u);
  manager.setEquippedSecondaryWeapon('dagger');
  assert.match(manager.getEquipmentActionInfo('greatsword').note ?? '', /clear Dagger/u);
  manager.setEquippedArmor('leather');
  assert.match(manager.getEquipmentActionInfo('plate').note ?? '', /replace Leather Armor/u);
});

test('direct availability commands normalize quantities and only remove requested references', () => {
  const { manager } = createHarness();
  assert.deepEqual(manager.addSuggestedEquipment('missing'), emptyEquipment());
  manager.addSuggestedEquipment('sword');
  manager.addSuggestedEquipment('leather');
  manager.addItemToAvailable('potion', 1.9);
  manager.addItemToAvailable('potion', 2);
  assert.equal(manager.getEquipmentState().availableItems[0]?.quantity, 3);
  manager.setEquippedPrimaryWeapon('');
  manager.setEquippedArmor('');
  manager.removeWeaponFromAvailable('sword');
  manager.removeArmorFromAvailable('leather');
  manager.removeItemFromAvailable('potion');
  assert.deepEqual(manager.getEquipmentState(), emptyEquipment());
  assert.deepEqual(manager.addItemToAvailable('potion', 0), emptyEquipment());
  assert.deepEqual(manager.removeDeletedCustomEquipmentReferences('item', ''), emptyEquipment());
});

test('generic starting entries deduplicate gear, track quantities, and reject empty additions', () => {
  const { manager } = createHarness();
  assert.deepEqual(manager.addStartingItems([]), emptyEquipment());
  manager.addStartingItems([
    { kind: 'weapon', equipmentId: 'sword', quantity: 1 },
    { kind: 'weapon', equipmentId: 'sword', quantity: 1 },
    { kind: 'armor', equipmentId: 'leather', quantity: 1 },
    { kind: 'item', equipmentId: 'potion', quantity: 2 },
    { kind: 'item', equipmentId: 'potion', quantity: 1 },
    { kind: 'item', equipmentId: 'ignored', quantity: 0 },
  ], { setKey: 'manual-set', classId: 'bard' });
  assert.deepEqual(manager.getEquipmentState().availableWeaponIds, ['sword']);
  assert.deepEqual(manager.getEquipmentState().availableArmors, [{ armorId: 'leather', markedSlots: 0 }]);
  assert.deepEqual(manager.getEquipmentState().availableItems, [{ itemId: 'potion', quantity: 3 }]);
  assert.equal(manager.hasStartingItemSet('manual-set'), true);
  assert.equal(manager.hasStartingItemSet(''), false);
  manager.removePrimaryClassStartingItemSets('missing');
  assert.equal(manager.hasStartingItemSet('manual-set'), true);
});

test('runtime action queries and generic equip commands cover available, active, blocked, and missing states', () => {
  const { manager } = createHarness();
  assert.equal(manager.getEquipmentPlayActionInfo('missing').canEquip, false);
  assert.match(manager.getEquipmentPlayActionInfo('potion').useReason ?? '', /Add this item/u);
  manager.addWeaponToAvailable('sword');
  assert.equal(manager.getEquipmentPlayActionInfo('sword').canEquip, true);
  manager.equipItemInPlay('sword');
  assert.equal(manager.getEquipmentPlayActionInfo('sword').canUnequip, true);
  manager.unequipItemInPlay('primaryWeaponId');
  assert.throws(() => manager.unequipItemInPlay('primaryWeaponId'), /No equipped item/u);
  manager.addArmorToAvailable('leather');
  manager.equipItemInPlay('leather');
  assert.equal(manager.getEquipmentPlayActionInfo('leather').canUnequip, true);
  manager.unequipItemInPlay('armorId');
  manager.addWeaponToAvailable('greatsword');
  manager.equipWeaponInPlay('greatsword');
  manager.addWeaponToAvailable('dagger');
  assert.equal(manager.getEquipmentPlayActionInfo('dagger').canEquip, false);
  assert.match(manager.getEquipmentPlayActionInfo('dagger').equipReason ?? '', /two-handed/u);
});

test('runtime command validation preserves state for unavailable and equipped removal requests', () => {
  const { manager } = createHarness();
  assert.deepEqual(manager.equipWeaponInPlay(''), emptyEquipment());
  assert.deepEqual(manager.equipWeaponInPlay('sword'), emptyEquipment());
  assert.deepEqual(manager.equipArmorInPlay('leather'), emptyEquipment());
  assert.deepEqual(manager.unequipWeaponInPlay(''), emptyEquipment());
  assert.deepEqual(manager.removeArmorInPlay(''), emptyEquipment());
  assert.deepEqual(manager.incrementItemQuantityInPlay('potion'), emptyEquipment());
  assert.deepEqual(manager.decrementItemQuantityInPlay('potion'), emptyEquipment());
  manager.addArmorToAvailable('leather');
  manager.equipArmorInPlay('leather');
  assert.equal(manager.removeArmorInPlay('leather').equipped.armorId, 'leather');
  manager.unequipArmorInPlay();
  manager.removeArmorInPlay('leather');
  assert.deepEqual(manager.getEquipmentState().availableArmors, []);
});

test('runtime use rejects unavailable requests, wrong completions, and missing resolution ownership', () => {
  const { manager } = createHarness();
  assert.throws(() => manager.useItemInPlay('potion'), /Add this item/u);
  manager.addItemToAvailable('potion', 1);
  assert.throws(() => manager.completeItemUseDiceResult('missing', 2), /not owned/u);

  const character = new FakeCharacterManager();
  const managerWithoutResolution = new EquipmentManager({
    characterManager: character as unknown as ICharacterStorageManager,
    ...createEligibilityOwnerFakes(character, PACK),
    derivedDataManager: new FakeDerivedDataManager() as unknown as IDerivedDataManager,
    enhancementManager: new FakeEnhancementManager() as unknown as IEnhancementManager,
    classFeatureManager: new FakeClassFeatureManager() as unknown as IClassFeatureManager,
    resolveActivePackData: () => PACK,
  });
  managerWithoutResolution.addItemToAvailable('potion', 1);
  assert.throws(() => managerWithoutResolution.useItemInPlay('potion'), /resolution is not available/u);
});

test('catalog parsing tolerates descriptive and malformed optional records', () => {
  const pack = structuredClone(PACK) as typeof PACK;
  pack.weapons.push({
    id: 'feature-weapon',
    name: 'Feature Weapon',
    slot: 'primary',
    burden: 'one-handed',
    tier: 1,
    damage: { terms: [{ die: 'd6', dicePerProficiency: 1 }], modifier: 0, type: 'magic' },
    features: [
      { name: 'Named', text: 'Text.' },
      { name: 'Name only' },
      { text: 'Text only.' },
      'ignored',
    ],
    enhancements: [{
      id: 'dice',
      sourceText: 'Readable source text.',
      duration: { kind: 'while_equipped' },
      effects: [{ type: 'modifier', target: 'combat.damage', operation: 'subtract', amount: { kind: 'dice', count: 1, dieSize: 6 } }],
    }, 'ignored'],
  } as never);
  const { manager } = createHarness(pack);
  const entry = manager.getPrimaryWeaponCatalog().find((candidate) => candidate.id === 'feature-weapon');
  assert.equal(entry?.summary, 'Named: Text.');
  assert.equal(entry?.enhancementLines?.[0], 'Readable source text.');
  assert.match(entry?.detailLines.join(' ') ?? '', /Damage/u);
});

test('empty pack data with required owners produces stable empty reads and no-op resource commands', () => {
  const character = new FakeCharacterManager();
  const manager: IEquipmentManager = new EquipmentManager({
    characterManager: character as unknown as ICharacterStorageManager,
    ...createEligibilityOwnerFakes(character, null),
    derivedDataManager: new FakeDerivedDataManager() as unknown as IDerivedDataManager,
    enhancementManager: new FakeEnhancementManager() as unknown as IEnhancementManager,
  });
  assert.deepEqual(manager.getPrimaryWeaponCatalog().map((entry) => entry.id), ['custom-sword']);
  assert.deepEqual(manager.getSecondaryWeaponCatalog(), []);
  assert.deepEqual(manager.getArmorCatalog().map((entry) => entry.id), ['custom-armor']);
  assert.deepEqual(manager.getItemCatalog().map((entry) => entry.id), ['custom-item']);
  assert.deepEqual(manager.getEquipmentPlayReadModel(), { weapons: [], armors: [], items: [] });
  assert.equal(manager.getStartingItemsPackReadModel().isAvailable, false);
  assert.equal(manager.getEquipmentModeContextReadModel().defaultMode, 'weapons');
  assert.equal(manager.getEquippedArmorSlotReadModel(), null);
  assert.deepEqual(manager.markEquippedArmorSlot(), emptyEquipment());
  assert.deepEqual(manager.unmarkEquippedArmorSlot(), emptyEquipment());
  assert.deepEqual(manager.repairEquippedArmorSlots(0), emptyEquipment());
  assert.deepEqual(manager.repairAllEquippedArmorSlots(), emptyEquipment());
  assert.deepEqual(manager.addSuggestedEquipment(''), emptyEquipment());
  assert.deepEqual(manager.removeWeaponFromAvailable(''), emptyEquipment());
  assert.deepEqual(manager.removeArmorFromAvailable(''), emptyEquipment());
  assert.deepEqual(manager.removeItemFromAvailable(''), emptyEquipment());
  assert.deepEqual(manager.removePrimaryClassStartingItemSets(''), emptyEquipment());
});

test('runtime action branches distinguish non-slot, locked, unavailable, and active secondary gear', () => {
  const character = new FakeCharacterManager();
  const manager: IEquipmentManager = new EquipmentManager({
    characterManager: character as unknown as ICharacterStorageManager,
    ...createEligibilityOwnerFakes(character, PACK),
    derivedDataManager: new FakeDerivedDataManager() as unknown as IDerivedDataManager,
    enhancementManager: new FakeEnhancementManager() as unknown as IEnhancementManager,
    resolveActivePackData: () => PACK,
    resolveEquipmentPlayEquipLocks: () => ({
      secondaryWeaponId: 'Secondary is bound.',
      armorId: 'Armor is bound.',
    }),
  });
  assert.match(manager.getEquipmentPlayActionInfo('chair').equipReason ?? '', /Only weapons and armor/u);
  assert.match(manager.getEquipmentPlayActionInfo('sword').equipReason ?? '', /Add this gear/u);
  manager.addWeaponToAvailable('dagger');
  assert.match(manager.getEquipmentPlayActionInfo('dagger').equipReason ?? '', /Secondary is bound/u);
  assert.throws(() => manager.equipWeaponInPlay('dagger'), /Secondary is bound/u);
  manager.addArmorToAvailable('leather');
  assert.throws(() => manager.equipArmorInPlay('leather'), /Armor is bound/u);
  assert.throws(() => manager.unequipArmorInPlay(), /Armor is bound/u);
  assert.throws(() => manager.unequipItemInPlay('armorId'), /Armor is bound/u);

  const unlocked = createHarness().manager;
  unlocked.addWeaponToAvailable('sword');
  unlocked.addWeaponToAvailable('dagger');
  unlocked.equipWeaponInPlay('sword');
  unlocked.equipWeaponInPlay('dagger');
  assert.equal(unlocked.getEquipmentPlayActionInfo('dagger').canUnequip, true);
  unlocked.unequipWeaponInPlay('dagger');
  assert.equal(unlocked.getEquipmentState().equipped.secondaryWeaponId, undefined);
});

test('fixed runtime resource effects preserve operation direction for Stress, Hope, and Armor marks', () => {
  const pack = structuredClone(PACK) as Record<string, unknown>;
  (pack.items as unknown[]).push({
    id: 'resource-kit',
    name: 'Resource Kit',
    itemType: 'consumable',
    enhancements: [{
      id: 'resources',
      trigger: { timing: 'on_use' },
      duration: { kind: 'until_removed' },
      effects: [
        { type: 'resource_change', target: 'resource.current_stress', operation: 'subtract', amount: { kind: 'fixed', value: 1 } },
        { type: 'resource_change', target: 'resource.hope', operation: 'add', amount: { kind: 'fixed', value: 2 } },
        { type: 'resource_change', target: 'resource.current_armor_slots', operation: 'add', amount: { kind: 'fixed', value: 1 } },
      ],
    }],
  });
  const { manager, runtime, derived } = createHarness(pack);
  manager.setEquippedArmor('leather');
  derived.values.set(CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key, 3);
  manager.addItemToAvailable('resource-kit', 1);
  manager.useItemInPlay('resource-kit');
  assert.equal(runtime.playState.markedStress, 1);
  assert.equal(runtime.playState.hope, 4);
  assert.equal(manager.getEquippedArmorSlotReadModel()?.markedSlots, 1);
});

test('malformed optional pack records and unavailable starting selections are ignored safely', () => {
  const pack = {
    classes: [
      { id: 'bard', name: 'Bard', suggestedLoadout: { primaryWeaponId: 'missing' }, startingInventory: {
        take: [null, { kind: 'gold', handfuls: 0 }],
        choices: [{ label: 'Invalid', choose: 2, options: [{ kind: 'item', itemId: 'one' }] }],
      } },
      null,
    ],
    weapons: [null, {}, { id: 'nameless' }],
    armors: 'invalid',
    items: [{ id: 'one', name: 'One', itemType: 'loot' }, null],
  } as unknown as Record<string, unknown>;
  const { manager } = createHarness(pack);
  assert.deepEqual(manager.getPrimaryWeaponCatalog().map((entry) => entry.id), ['custom-sword']);
  assert.deepEqual(manager.getArmorCatalog().map((entry) => entry.id), ['custom-armor']);
  assert.deepEqual(manager.getItemCatalog().map((entry) => entry.id), ['one', 'custom-item']);
  assert.deepEqual(manager.getSuggestedEquipment(), []);
  const starting = manager.getStartingItemsPackReadModel({ 'choice-1': ['missing'] });
  assert.equal(starting.canAdd, false);
  assert.deepEqual(manager.addPrimaryClassStartingItems('bard', { 'choice-1': ['missing'] }), emptyEquipment());
  assert.deepEqual(manager.addPrimaryClassStartingItems('', {}), emptyEquipment());
  const missingClasses = createHarness({
    classes: 'invalid',
    weapons: [],
    armors: [],
    items: [],
  } as unknown as Record<string, unknown>).manager;
  assert.deepEqual(missingClasses.getSuggestedEquipment(), []);
});

test('custom reference cleanup handles active weapons and acquired items in one owner command', () => {
  const { manager } = createHarness();
  manager.addWeaponToAvailable('custom-sword');
  manager.equipWeaponInPlay('custom-sword');
  manager.removeDeletedCustomEquipmentReferences('weapon', 'custom-sword');
  assert.deepEqual(manager.getEquipmentState().availableWeaponIds, []);
  assert.equal(manager.getEquipmentState().equipped.primaryWeaponId, undefined);
  manager.addItemToAvailable('custom-item', 2);
  manager.removeDeletedCustomEquipmentReferences('item', 'custom-item');
  assert.deepEqual(manager.getEquipmentState().availableItems, []);
});

test('build acquisition covers every catalog kind and rejects invalid slot assignments', () => {
  const { manager, character } = createHarness();
  assert.equal(manager.getEquipmentActionInfo('dagger').canAddAndEquip, true);
  manager.setEquippedSecondaryWeapon('dagger');
  assert.match(manager.getEquipmentActionInfo('dagger').note ?? '', /^$/u);

  character.equipment.equipped.secondaryWeaponId = 'custom-sword';
  assert.match(manager.getEquipmentActionInfo('dagger').note ?? '', /replace Custom Sword/u);
  manager.addSuggestedEquipment('dagger');
  manager.addAndEquipCatalogEntry('leather');
  manager.addAndEquipCatalogEntry('potion');
  assert.deepEqual(manager.getEquipmentState().availableArmors, [{ armorId: 'leather', markedSlots: 0 }]);
  assert.deepEqual(manager.getEquipmentState().availableItems, [{ itemId: 'potion', quantity: 1 }]);

  const writes = character.replaceCount;
  manager.addArmorToAvailable('leather');
  manager.setEquippedPrimaryWeapon('dagger');
  manager.setEquippedSecondaryWeapon('sword');
  manager.setEquippedPrimaryWeapon('chair');
  manager.setEquippedArmor('missing');
  manager.addAndEquipCatalogEntry('');
  manager.addAndEquipCatalogEntry('missing');
  assert.equal(character.replaceCount, writes);
});

test('armor slot commands enforce effective capacity and preserve no-op state', () => {
  const { manager, character, derived } = createHarness();
  assert.equal(manager.getEquippedArmorSlotReadModel(), null);
  manager.setEquippedArmor('leather');
  derived.values.set(CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key, 1);
  manager.markEquippedArmorSlot();
  const writes = character.replaceCount;
  manager.markEquippedArmorSlot();
  assert.equal(character.replaceCount, writes);
  manager.unmarkEquippedArmorSlot();
  const emptyWrites = character.replaceCount;
  manager.unmarkEquippedArmorSlot();
  manager.repairEquippedArmorSlots(Number.NaN);
  assert.equal(character.replaceCount, emptyWrites);
});

test('runtime item validation rejects malformed input, foreign requests, targets, and missing owners', () => {
  const { manager, resolution } = createHarness();
  assert.throws(() => manager.useItemInPlay({ equipmentId: '' }), /not available/u);
  resolution.pending = {
    id: 'foreign',
    status: 'pending',
    sourceKind: 'feature',
    sourceId: 'potion',
    actionLabel: 'Foreign',
    target: 'resource.current_hit_points',
    operation: 'add',
    diceAmount: { kind: 'dice', count: 1, dieSize: 4 },
    displayText: 'Foreign',
  };
  assert.throws(() => manager.completeItemUseDiceResult('foreign', 1), /not owned/u);

  const invalidPack = structuredClone(PACK) as Record<string, unknown>;
  (invalidPack.items as unknown[]).push({
    id: 'bad-target',
    name: 'Bad Target',
    itemType: 'consumable',
    enhancements: [{
      id: 'bad',
      trigger: { timing: 'on_use' },
      effects: [{
        type: 'resource_change',
        target: 'resource.unknown',
        operation: 'add',
        amount: { kind: 'fixed', value: 1 },
      }],
    }],
  }, {
    id: 'bad-die',
    name: 'Bad Die',
    itemType: 'consumable',
    enhancements: [{
      id: 'bad',
      trigger: { timing: 'on_use' },
      effects: [{
        type: 'resource_change',
        target: 'resource.current_hit_points',
        operation: 'add',
        amount: { kind: 'dice', count: 0, dieSize: 3 },
      }],
    }],
  });
  const invalid = createHarness(invalidPack).manager;
  invalid.addItemToAvailable('bad-target', 1);
  assert.throws(() => invalid.useItemInPlay('bad-target'), /target is not supported/u);
  invalid.addItemToAvailable('bad-die', 1);
  invalid.useItemInPlay('bad-die');
  assert.equal(invalid.getEquipmentState().availableItems.find((item) => item.itemId === 'bad-die')?.quantity, 0);

  const character = new FakeCharacterManager();
  const withoutRuntimeOwner = new EquipmentManager({
    characterManager: character as unknown as ICharacterStorageManager,
    ...createEligibilityOwnerFakes(character, invalidPack),
    derivedDataManager: new FakeDerivedDataManager() as unknown as IDerivedDataManager,
    enhancementManager: new FakeEnhancementManager() as unknown as IEnhancementManager,
    resolveActivePackData: () => invalidPack,
  });
  withoutRuntimeOwner.addItemToAvailable('bad-target', 1);
  assert.throws(() => withoutRuntimeOwner.useItemInPlay('bad-target'), /target is not supported/u);
});

test('required passive reconciliation owner ignores malformed passive records', () => {
  const character = new FakeCharacterManager();
  character.customContent.weapons.push({
    id: 'malformed-passive',
    name: 'Malformed Passive',
    slot: 'primary',
    enhancements: [null, { id: 'wrong-duration', duration: { kind: 'short_rest' }, effects: [] }],
  } as never);
  const manager = new EquipmentManager({
    characterManager: character as unknown as ICharacterStorageManager,
    ...createEligibilityOwnerFakes(character, null),
    derivedDataManager: new FakeDerivedDataManager() as unknown as IDerivedDataManager,
    enhancementManager: new FakeEnhancementManager() as unknown as IEnhancementManager,
    resolveActivePackData: () => null,
  });
  manager.addWeaponToAvailable('malformed-passive');
  manager.setEquippedPrimaryWeapon('malformed-passive');
  assert.equal(manager.getEquipmentState().equipped.primaryWeaponId, 'malformed-passive');
});

test('owner commands cover duplicate starting sets, invalid armor, and unavailable dice completion', () => {
  const { manager, resolution } = createHarness();
  assert.deepEqual(manager.addArmorToAvailable('missing'), emptyEquipment());
  manager.addStartingItems(
    [{ kind: 'item', equipmentId: 'potion', quantity: 1 }],
    { setKey: 'manual', classId: 'bard' },
  );
  const existing = manager.getEquipmentState();
  assert.deepEqual(manager.addStartingItems(
    [{ kind: 'item', equipmentId: 'potion', quantity: 1 }],
    { setKey: 'manual', classId: 'bard' },
  ), existing);

  resolution.pending = {
    id: 'equipment-request',
    status: 'pending',
    sourceKind: 'equipment:item',
    sourceId: 'potion',
    actionLabel: 'Use potion',
    target: 'resource.current_hit_points',
    operation: 'add',
    diceAmount: { kind: 'dice', count: 1, dieSize: 4 },
    displayText: 'Use potion',
  };
  manager.decrementItemQuantityInPlay('potion');
  assert.throws(
    () => manager.completeItemUseDiceResult('equipment-request', 1),
    /available inventory/u,
  );

  const character = new FakeCharacterManager();
  const withoutRuntimeOwner = new EquipmentManager({
    characterManager: character as unknown as ICharacterStorageManager,
    ...createEligibilityOwnerFakes(character, PACK),
    derivedDataManager: new FakeDerivedDataManager() as unknown as IDerivedDataManager,
    enhancementManager: new FakeEnhancementManager() as unknown as IEnhancementManager,
    resolveActivePackData: () => PACK,
  });
  assert.throws(
    () => withoutRuntimeOwner.addPrimaryClassStartingItems('bard'),
    /character profile owner/u,
  );
});

test('runtime consumables ignore malformed effects and require the resource owner for valid changes', () => {
  const pack = structuredClone(PACK) as Record<string, unknown>;
  (pack.items as unknown[]).push({
    id: 'malformed-use',
    name: 'Malformed Use',
    itemType: 'consumable',
    enhancements: [
      null,
      { id: 'malformed', trigger: { timing: 'on_use' }, effects: [null, { type: 'narrative' }] },
    ],
  }, {
    id: 'fixed-health',
    name: 'Fixed Health',
    itemType: 'consumable',
    enhancements: [{
      id: 'fixed',
      trigger: { timing: 'on_use' },
      effects: [{
        type: 'resource_change',
        target: 'resource.current_hit_points',
        operation: 'subtract',
        amount: { kind: 'fixed', value: 1 },
      }],
    }],
  });
  const character = new FakeCharacterManager();
  const manager = new EquipmentManager({
    characterManager: character as unknown as ICharacterStorageManager,
    ...createEligibilityOwnerFakes(character, pack),
    derivedDataManager: new FakeDerivedDataManager() as unknown as IDerivedDataManager,
    enhancementManager: new FakeEnhancementManager() as unknown as IEnhancementManager,
    diceResolutionManager: new FakeDiceResolutionManager() as unknown as IDiceResolutionManager,
    resolveActivePackData: () => pack,
  });
  manager.addItemToAvailable('malformed-use', 1);
  manager.useItemInPlay('malformed-use');
  assert.equal(manager.getEquipmentState().availableItems[0]?.quantity, 0);
  manager.addItemToAvailable('fixed-health', 1);
  assert.throws(() => manager.useItemInPlay('fixed-health'), /target is not supported/u);
});


test('source grants project transient effective weapons, reconcile once and restore without inventory oscillation', () => {
  const pack = structuredClone(PACK) as Record<string, unknown>;
  const strike = { ...PACK.weapons[0], id: 'granted', name: 'Granted',
    attackTrait: { kind: 'any' }, damage: { terms: [{ die: 'd8', dicePerProficiency: 1 },
      { die: 'd6', dicePerProficiency: 1 }], modifier: 0, type: 'physical' } };
  Reflect.deleteProperty(strike, 'burden');
  pack.weapons = [...PACK.weapons, strike];
  pack.classes = [{ id: 'bard', features: [{ id: 'synthetic', equipmentGrants: [{
    id: 'grant', kind: 'weapon', equipmentId: 'granted', condition: { kind: 'no_active_weapons' }, effectiveSlot: 'primary',
  }] }] }];
  const { manager, character, enhancements } = createHarness(pack);
  assert.equal(manager.getSelectedEquipmentSummary().primaryWeapon?.id, 'granted');
  assert.equal(manager.getSelectedEquipmentSummary().primaryWeapon?.sourceGranted, true);
  assert.equal(manager.getEquipmentPlayReadModel().weapons.find((row) => row.weaponId === 'granted')?.sourceGranted, true);
  assert.equal(manager.getEquipmentPlayReadModel().weapons.find((row) => row.weaponId === 'granted')?.hands, '-');
  assert.deepEqual(manager.getEquipmentState(), emptyEquipment());
  manager.unequipWeaponInPlay('granted');
  manager.removeWeaponInPlay('granted');
  assert.deepEqual(manager.getEquipmentState(), emptyEquipment());
  manager.addWeaponToAvailable('sword');
  const before = enhancements.batchWrites;
  manager.equipWeaponInPlay('sword');
  assert.equal(manager.getSelectedEquipmentSummary().primaryWeapon?.id, 'sword');
  assert.equal(enhancements.batchWrites, before + 1);
  manager.equipWeaponInPlay('sword');
  assert.equal(enhancements.batchWrites, before + 1);
  manager.unequipWeaponInPlay('sword');
  assert.equal(manager.getSelectedEquipmentSummary().primaryWeapon?.id, 'granted');
  assert.equal(enhancements.contributions.filter((row) => row.sourceId === 'granted').length, 1);
  manager.addWeaponToAvailable('chair');
  manager.equipWeaponInPlay('chair');
  assert.equal(manager.getSelectedEquipmentSummary().primaryWeapon, null);
  manager.unequipWeaponInPlay('chair');
  assert.equal(manager.getSelectedEquipmentSummary().primaryWeapon?.id, 'granted');
  manager.addWeaponToAvailable('granted');
  manager.equipWeaponInPlay('granted');
  assert.equal(manager.getSelectedEquipmentSummary().primaryWeapon?.sourceGranted, undefined);
  manager.unequipWeaponInPlay('granted');
  assert.ok(character.equipment.availableWeaponIds.includes('granted'));
});

test('canonical weapon catalog retains structured attack/damage and play formatting uses current Proficiency', () => {
  const pack = { ...PACK, weapons: [{ ...PACK.weapons[0], attackTrait: { kind: 'spellcast' },
    damage: { terms: [{ die: 'd8', dicePerProficiency: 1 }, { die: 'd6', dicePerProficiency: 2 }], modifier: 1, type: 'physical' } }] };
  const { manager, derived } = createHarness(pack);
  const entry = manager.getPrimaryWeaponCatalog().find((row) => row.id === 'sword');
  assert.deepEqual(entry?.attackTrait, { kind: 'spellcast' });
  assert.deepEqual(entry?.damage, pack.weapons[0].damage);
  derived.values.set(CharacterScalarDefinition.COMBAT_PROFICIENCY.key, 3);
  manager.addWeaponToAvailable('sword');
  assert.equal(manager.getEquipmentPlayReadModel().weapons[0].damageAmount, '3d8+6d6+1');
  assert.equal(manager.getEquipmentPlayReadModel().weapons[0].trait, 'Spellcast');
  derived.values.set(CharacterScalarDefinition.COMBAT_PROFICIENCY.key, 2);
  assert.equal(manager.getEquipmentPlayReadModel().weapons[0].damageAmount, '2d8+4d6+1');
});


test('class/pack grant lifecycle uses standard hooks, restores once and guards reentrant reconciliation', () => {
  const handlers = new Map<string, Array<() => void>>();
  const eventBus = { on: (name: string, handler: () => void) => {
    handlers.set(name, [...(handlers.get(name) ?? []), handler]);
  } } as unknown as AppEventBus;
  const emit = (name: string) => handlers.get(name)?.forEach((handler) => handler());
  const pack = { ...PACK, classes: [{ id: 'bard', features: [{ equipmentGrants: [{
    id: 'synthetic', kind: 'weapon', equipmentId: 'sword', condition: { kind: 'no_active_weapons' }, effectiveSlot: 'primary',
  }] }] }] };
  const { manager, character, enhancements } = createHarness(pack, eventBus);
  assert.equal(manager.getSelectedEquipmentSummary().primaryWeapon?.sourceGranted, true);
  const writes = enhancements.batchWrites;
  enhancements.onBatch = () => emit('character:changed');
  character.classState.primary.classId = 'other';
  emit('character:changed');
  assert.equal(enhancements.batchWrites, writes + 1);
  assert.equal(manager.getSelectedEquipmentSummary().primaryWeapon, null);
  character.classState.primary.classId = 'bard';
  emit('character:changed');
  assert.equal(enhancements.batchWrites, writes + 2);
  emit('character:changed');
  emit('pack:changed');
  assert.equal(enhancements.batchWrites, writes + 2);
  pack.classes = [];
  emit('pack:changed');
  assert.equal(enhancements.batchWrites, writes + 3);
  assert.deepEqual(manager.getEquipmentState(), emptyEquipment());
});

test('unavailable startup pack preserves cached passive contributions until an active source context exists', () => {
  const character = new FakeCharacterManager();
  const enhancements = new FakeEnhancementManager();
  const cached = { id: 'cached-grant', sourceKind: 'equipment', sourceId: 'sword', sourceSystem: 'equipment-passive',
    profileId: 'primary', target: CharacterScalarDefinition.COMBAT_EVASION.key, operation: 'add',
    amount: { kind: 'fixed', value: 1 }, duration: 'until_removed' } as PersistedEnhancementContribution;
  enhancements.contributions = [cached];
  new EquipmentManager({ characterManager: character as unknown as ICharacterStorageManager,
    ...createEligibilityOwnerFakes(character, null), derivedDataManager: new FakeDerivedDataManager() as unknown as IDerivedDataManager,
    enhancementManager: enhancements as unknown as IEnhancementManager, resolveActivePackData: () => null,
  });
  assert.deepEqual(enhancements.contributions, [cached]);
  assert.equal(enhancements.batchWrites, 0);
});
function c7Plan(records:any[],scalarRecords:any[]=[],itemUseRecords:any[]=[],inspectionOnlyRecords:any[]=records){return{records,scalarRecords,itemUseRecords,inspectionOnlyRecords,resourceChanges:[],allowances:[],capabilities:[],playerManagedRules:[]};}
test('C7 manual item preview/use refuses before consumption, resources or dice even when broad records contain modifiers',()=>{const {manager,enhancements,runtime,resolution,character}=createHarness();manager.addItemToAvailable('potion',2);const manual={id:'manual',duration:{kind:'until_next_rest'},effects:[{type:'modifier',target:'combat.evasion',operation:'add',amount:{kind:'fixed',value:9}},{type:'resource_cost',resource:'stress',amount:1}]};enhancements.planOverride=c7Plan([manual]);const before=structuredClone({equipment:manager.getEquipmentState(),play:runtime.playState,contributions:enhancements.contributions,submissions:enhancements.submissions,character:character.state});assert.equal(manager.getEquipmentPlayActionInfo('potion').canUse,false);assert.match(manager.getEquipmentPlayActionInfo('potion').useReason,/manual|rule/u);assert.throws(()=>manager.useItemInPlay('potion'),/manual|rule/u);assert.equal(resolution.pending,null);assert.deepEqual({equipment:manager.getEquipmentState(),play:runtime.playState,contributions:enhancements.contributions,submissions:enhancements.submissions,character:character.state},before);});
test('C7 pending item dice completion rechecks whole manual safety without consuming or completing request',()=>{const {manager,enhancements,runtime,resolution}=createHarness();manager.addItemToAvailable('potion',2);manager.useItemInPlay('potion');const pending=structuredClone(resolution.pending),equipment=manager.getEquipmentState(),play=structuredClone(runtime.playState);enhancements.planOverride=c7Plan([{id:'changed',effects:[{type:'roll_rule',rule:'upgrade_success_to_critical'}]}]);assert.throws(()=>manager.completeItemUseDiceResult(pending.id,2),/manual|rule/u);assert.deepEqual(resolution.pending,pending);assert.deepEqual(manager.getEquipmentState(),equipment);assert.deepEqual(runtime.playState,play);});
test('C7 passive gear uses central eligible scalar partition and preserves separate unconditional template',()=>{const pack=structuredClone(PACK);const mixed={id:'manual-conditional',duration:{kind:'while_equipped'},effects:[{type:'modifier',target:'combat.damage',operation:'add',amount:{kind:'fixed',value:99}}]};pack.weapons[0].enhancements.push(mixed);const {manager,enhancements}=createHarness(pack);const safe=pack.weapons[0].enhancements[0];enhancements.planOverride=c7Plan([safe,mixed],[safe],[],[mixed]);manager.addWeaponToAvailable('sword');manager.setEquippedPrimaryWeapon('sword');const record=enhancements.translations.at(-1).records;assert.deepEqual(record.map(r=>r.id),['balanced']);assert.equal(enhancements.contributions.some(c=>c.target==='combat.damage'),false);const nonprimary={...safe,profile:{scope:'sourceProfile'}};enhancements.planOverride=c7Plan([nonprimary],[nonprimary],[],[]);manager.unequipWeaponInPlay('sword');manager.setEquippedPrimaryWeapon('sword');assert.equal(enhancements.contributions.some(c=>c.target==='combat.evasion'),false);});

test('C8E declared item actions require whole manual use before any quantity or effect write', () => {
  for (const declaration of [[{ id: 'manual-action' }], {}, null, 'invalid']) {
    const pack = structuredClone(PACK);
    const item = pack.items.find((entry) => entry.id === 'potion')!;
    Object.assign(item, { runtimeActions: declaration, text: 'Complete manually managed item rule.' });
    const { manager, character, enhancements, runtime, resolution } = createHarness(pack);
    manager.addItemToAvailable('potion', 2);
    const before = structuredClone({ equipment: manager.getEquipmentState(), state: character.state,
      play: runtime.playState, contributions: enhancements.contributions });
    assert.equal(manager.getEquipmentPlayActionInfo('potion').canUse, false);
    assert.throws(() => manager.useItemInPlay('potion'), /manual|rule/u);
    assert.equal(resolution.pending, null);
    assert.deepEqual({ equipment: manager.getEquipmentState(), state: character.state,
      play: runtime.playState, contributions: enhancements.contributions }, before);
    assert.ok(manager.getItemCatalog().find((entry) => entry.id === 'potion')?.featureLines
      .includes('Complete manually managed item rule.'));
  }
});

test('C8E action declaration acquired during pending dice use rejects completion atomically', () => {
  const pack = structuredClone(PACK);
  const { manager, runtime, resolution } = createHarness(pack);
  manager.addItemToAvailable('potion', 2);
  manager.useItemInPlay('potion');
  const pending = structuredClone(resolution.pending);
  const before = structuredClone({ equipment: manager.getEquipmentState(), play: runtime.playState });
  Object.assign(pack.items.find((entry) => entry.id === 'potion')!, { runtimeActions: [{}] });
  assert.throws(() => manager.completeItemUseDiceResult(pending.id, 2), /manual|rule/u);
  assert.deepEqual(resolution.pending, pending);
  assert.deepEqual({ equipment: manager.getEquipmentState(), play: runtime.playState }, before);
});


test('C8E absent and empty runtimeActions preserve existing consumable dice use', () => {
  for (const runtimeActions of [undefined, []]) {
    const pack = structuredClone(PACK);
    Object.assign(pack.items.find((entry) => entry.id === 'potion')!, { runtimeActions });
    const { manager, resolution } = createHarness(pack);
    manager.addItemToAvailable('potion', 1);
    assert.equal(manager.getEquipmentPlayActionInfo('potion').canUse, true);
    manager.useItemInPlay('potion');
    assert.ok(resolution.pending);
  }
});
