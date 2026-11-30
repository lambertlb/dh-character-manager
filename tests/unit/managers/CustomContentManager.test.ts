import test from 'node:test';
import assert from 'node:assert/strict';

import { CustomContentManager } from '../../../src/app/managers/CustomContentManager.ts';
import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import type {
  CharacterCustomContentState,
  CharacterCustomEquipmentEnhancement,
  CharacterEquipmentState,
  CharacterState,
  DerivedDataState,
  EnhancementEntry,
  EnhancementTemplateCapabilities,
  EnhancementTemplateRecord,
  ICharacterStorageManager,
  ICustomContentManager,
  IEnhancementManager,
  IEquipmentManager,
} from '../../../src/app/types.ts';

const AGILITY = CharacterScalarDefinition.TRAIT_AGILITY.key;
const STRENGTH = CharacterScalarDefinition.TRAIT_STRENGTH.key;
const ATTACK = CharacterScalarDefinition.COMBAT_ATTACK_ROLL.key;

function emptyCustomContent(): CharacterCustomContentState {
  return { weapons: [], armor: [], items: [], effects: [] };
}

function emptyEquipment(): CharacterEquipmentState {
  return {
    availableWeaponIds: [],
    availableArmors: [],
    availableItems: [],
    equipped: { activeNonSlotWeaponIds: [] },
  };
}

function fixed(value: number) {
  return { kind: 'fixed' as const, value };
}

function enhancement(
  target = AGILITY,
  duration: EnhancementTemplateRecord['duration']['kind'] = 'permanent',
): CharacterCustomEquipmentEnhancement {
  return {
    id: 'enhancement-1',
    duration: { kind: duration },
    effects: [{ type: 'modifier', target, operation: 'add', amount: fixed(1) }],
  };
}

class FakeCharacterStorage {
  customContent = emptyCustomContent();
  equipment = emptyEquipment();
  replaceCount = 0;

  getSnapshot(): CharacterState {
    return {
      document: {
        build: {
          customContent: structuredClone(this.customContent),
          equipment: structuredClone(this.equipment),
        },
      },
    } as unknown as CharacterState;
  }

  getCustomContent(): CharacterCustomContentState {
    return structuredClone(this.customContent);
  }

  getCustomWeapons() {
    return structuredClone(this.customContent.weapons);
  }

  getCustomArmor() {
    return structuredClone(this.customContent.armor);
  }

  getCustomItems() {
    return structuredClone(this.customContent.items);
  }

  getCustomEffects() {
    return structuredClone(this.customContent.effects);
  }

  getEquipmentState(): CharacterEquipmentState {
    return structuredClone(this.equipment);
  }

  replaceCustomContent(customContent: CharacterCustomContentState): CharacterState {
    this.replaceCount += 1;
    this.customContent = structuredClone(customContent);
    return this.getSnapshot();
  }
}

class FakeEnhancementManager {
  normalizeCalls: unknown[] = [];
  removeCalls: Array<{ sourceKind: string; sourceIds: string | readonly string[] }> = [];
  state: DerivedDataState = { requests: [], contributions: [] };
  capabilities: EnhancementTemplateCapabilities = {
    operations: ['add', 'subtract', 'set'],
    amountKinds: ['fixed', 'dice', 'scalar_lookup'],
    dieSizes: [4, 6, 8, 10, 12, 20],
    contributionDurations: ['permanent', 'until_short_rest', 'until_long_rest', 'until_removed', 'conditional'],
  };

  getEnhancementTemplateCapabilities(): EnhancementTemplateCapabilities {
    return structuredClone(this.capabilities);
  }

  normalizeEnhancementTemplateRecords(records: unknown): EnhancementTemplateRecord[] | undefined {
    this.normalizeCalls.push(structuredClone(records));
    if (!Array.isArray(records) || records.length === 0) {
      return undefined;
    }
    return structuredClone(records) as EnhancementTemplateRecord[];
  }

  getSnapshot(): DerivedDataState {
    return structuredClone(this.state);
  }

  removeRequestsAndContributionsBySource(
    sourceKind: string,
    sourceIds: string | readonly string[],
  ): DerivedDataState {
    this.removeCalls.push({ sourceKind, sourceIds: structuredClone(sourceIds) });
    const ids = new Set(typeof sourceIds === 'string' ? [sourceIds] : sourceIds);
    this.state = {
      requests: this.state.requests.filter((entry) => entry.sourceKind !== sourceKind || !ids.has(entry.sourceId)),
      contributions: this.state.contributions.filter((entry) => entry.sourceKind !== sourceKind || !ids.has(entry.sourceId)),
    };
    return this.getSnapshot();
  }
}

class FakeEquipmentManager {
  removeCalls: Array<{ kind: 'weapon' | 'armor' | 'item'; id: string }> = [];
  throwOnRemove = false;

  removeDeletedCustomEquipmentReferences(kind: 'weapon' | 'armor' | 'item', id: string): CharacterEquipmentState {
    if (this.throwOnRemove) {
      throw new Error('cleanup failed');
    }
    this.removeCalls.push({ kind, id });
    return emptyEquipment();
  }
}

function createHarness(): {
  manager: ICustomContentManager;
  character: FakeCharacterStorage;
  enhancements: FakeEnhancementManager;
  equipment: FakeEquipmentManager;
} {
  const character = new FakeCharacterStorage();
  const enhancements = new FakeEnhancementManager();
  const equipment = new FakeEquipmentManager();
  const manager: ICustomContentManager = new CustomContentManager({
    characterManager: character as unknown as ICharacterStorageManager,
    enhancementManager: enhancements as unknown as IEnhancementManager,
    equipmentManager: equipment as unknown as Pick<IEquipmentManager, 'removeDeletedCustomEquipmentReferences'>,
  });
  return { manager, character, enhancements, equipment };
}

test('all custom-content collection reads and id lookup are defensive and kind-correct', () => {
  const { manager } = createHarness();
  const weapon = manager.createCustomWeapon({
    name: 'Twin Star',
    slot: 'primary',
    attackTrait: { kind: 'fixed' as const, traitId: 'agility' as const },
    range: 'melee',
    damage: { terms: [{ die: 'd8', dicePerProficiency: 1 }], modifier: 0, type: 'physical' as const },
    burden: 'one-handed',
    tier: 1,
  });
  const armor = manager.createCustomArmor({
    name: 'Star Mail',
    armorScore: 2,
    armorSlots: 3,
    tier: 1,
    baseThresholds: { minor: 1, major: 5, severe: 10 },
  });
  const item = manager.createCustomItem({ name: 'Star Map', itemType: 'loot', description: 'A map.' });
  const effect = manager.createCustomEffect({ sourceLabel: 'Star Blessing', enhancements: [enhancement()] });

  assert.deepEqual(manager.getCustomContent(), {
    weapons: [weapon], armor: [armor], items: [item], effects: [effect],
  });
  assert.deepEqual(manager.getCustomWeapons(), [weapon]);
  assert.deepEqual(manager.getCustomArmor(), [armor]);
  assert.deepEqual(manager.getCustomItems(), [item]);
  assert.deepEqual(manager.getCustomEffects(), [effect]);
  assert.deepEqual(manager.getCustomRecordById(weapon.id), { kind: 'weapon', record: weapon });
  assert.deepEqual(manager.getCustomRecordById(armor.id), { kind: 'armor', record: armor });
  assert.deepEqual(manager.getCustomRecordById(item.id), { kind: 'item', record: item });
  assert.deepEqual(manager.getCustomRecordById(effect.id), { kind: 'effect', record: effect });
  assert.equal(manager.getCustomRecordById(' '), null);
  assert.equal(manager.getCustomRecordById('missing'), null);

  const copy = manager.getCustomContent();
  copy.weapons[0].name = 'mutated';
  assert.equal(manager.getCustomWeapons()[0].name, 'Twin Star');
});

test('create commands normalize strict pack-compatible records, allow duplicate names, and delegate templates', () => {
  const { manager, character, enhancements } = createHarness();
  const authored = manager.createEquipmentEnhancementsFromEditor('weapon', {
    enabled: true,
    target: ATTACK,
    operation: 'add',
    amount: fixed(2),
    duration: 'while_equipped',
  });
  const disabled = manager.createEquipmentEnhancementsFromEditor('weapon', {
    enabled: false,
    target: ATTACK,
    operation: 'add',
    amount: fixed(2),
    duration: 'while_equipped',
  });
  const authoredMany = manager.createEquipmentEnhancementsFromEditors('weapon', [{
    enabled: true,
    target: ATTACK,
    operation: 'add',
    amount: fixed(1),
    duration: 'while_equipped',
  }]);
  const first = manager.createCustomWeapon({
    name: '  Storm Blade  ',
    description: '  A gift.  ',
    slot: 'primary',
    attackTrait: { kind: 'fixed' as const, traitId: 'finesse' as const },
    range: 'melee',
    damage: { terms: [{ die: 'd8', dicePerProficiency: 1 }], modifier: 0, type: 'magic' as const },
    burden: 'one-handed',
    tier: 1,
    enhancements: authored,
    notes: 'must not persist',
  });
  const duplicate = manager.createCustomWeapon({
    name: 'Storm Blade',
    slot: 'secondary',
    attackTrait: { kind: 'fixed' as const, traitId: 'strength' as const },
    range: 'close',
    damage: { terms: [{ die: 'd10', dicePerProficiency: 1 }], modifier: 0, type: 'physical' as const },
    burden: 'two-handed',
    tier: 2,
  });
  const armor = manager.createCustomArmor({
    name: 'Mist Mail',
    armorScore: 2.8,
    armorSlots: 3.9,
    tier: 2.4,
    baseThresholds: { minor: 1.8, major: 5.7, severe: 10.9 },
  });
  const item = manager.createCustomItem({
    name: 'Moon Charm',
    itemType: 'loot',
    description: '  Silver light.  ',
  });

  assert.equal(first.id, 'custom-storm-blade');
  assert.equal(duplicate.id, 'custom-storm-blade-2');
  assert.equal(first.description, 'A gift.');
  assert.equal('notes' in first, false);
  assert.deepEqual(first.enhancements, authored);
  assert.equal(authoredMany.length, 1);
  assert.deepEqual(disabled, []);
  assert.deepEqual(armor.baseThresholds, { minor: 1, major: 5, severe: 10 });
  assert.equal(armor.armorScore, 2);
  assert.equal(armor.armorSlots, 3);
  assert.equal(armor.tier, 2);
  assert.equal(item.text, 'Silver light.');
  assert.equal(character.replaceCount, 4);
  assert.equal(enhancements.normalizeCalls.length >= 4, true);
});

test('effect authoring preserves canonical fixed and unresolved dice templates without creating contributions', () => {
  const { manager, enhancements } = createHarness();
  const effect = manager.createCustomEffectFromEditor({
    name: '  Storm Song  ',
    description: '  Roll at the table.  ',
    enhancements: [
      {
        enabled: true,
        target: AGILITY,
        operation: 'add',
        amount: { kind: 'dice', count: 2, dieSize: 6 },
        duration: 'until_long_rest',
      },
      {
        enabled: true,
        target: STRENGTH,
        operation: 'set',
        amount: fixed(5),
        duration: 'permanent',
      },
    ],
  });

  assert.equal(effect.name, 'Storm Song');
  assert.equal(effect.sourceKind, 'custom-content');
  assert.equal(effect.sourceId, effect.id);
  assert.deepEqual(effect.enhancements?.[0]?.effects[0]?.amount, { kind: 'dice', count: 2, dieSize: 6 });
  assert.deepEqual(effect.enhancements?.[1]?.effects[0]?.amount, fixed(5));
  assert.deepEqual(enhancements.state.contributions, []);
});

test('editor read models use neutral scalar metadata and application-owned authoring policy', () => {
  const { manager } = createHarness();
  const effect = manager.createCustomEffectFromEditor({
    name: 'Blessing',
    enhancements: [{
      enabled: true,
      target: STRENGTH,
      operation: 'subtract',
      amount: { kind: 'dice', count: 1, dieSize: 8 },
      duration: 'until_short_rest',
    }],
  });

  const shared = manager.getSharedEnhancementEditorModel(effect.id);
  assert.equal(shared.mode, 'edit');
  assert.equal(shared.values.target, STRENGTH);
  assert.equal(shared.values.operation, 'subtract');
  assert.equal(shared.values.amountKind, 'dice');
  assert.equal(shared.values.value, '');
  assert.equal(shared.values.diceCount, '1');
  assert.equal(shared.values.dieSize, '8');
  assert.equal(shared.values.duration, 'until_short_rest');
  assert.equal(shared.fields.targetOptions.find((entry) => entry.value === STRENGTH)?.label, 'Strength');
  assert.equal(
    shared.fields.targetOptions.find((entry) => (
      entry.value === CharacterScalarDefinition.RESOURCE_MAX_HOPE.key
    ))?.label,
    'Max Hope Slots',
  );
  assert.equal(
    shared.fields.targetOptions.find((entry) => (
      entry.value === CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key
    ))?.label,
    'Max Armor Slots',
  );
  assert.equal(shared.fields.targetOptions.some((entry) => entry.value === 'experience.modifier'), false);
  assert.deepEqual(shared.fields.operationOptions.map((entry) => entry.value), ['add', 'subtract', 'set']);
  assert.deepEqual(shared.fields.amountKindOptions.map((entry) => entry.value), ['fixed', 'dice']);
  assert.deepEqual(shared.fields.dieSizeOptions.map((entry) => entry.label), ['d4', 'd6', 'd8', 'd10', 'd12', 'd20']);
  assert.deepEqual(
    shared.fields.targetMetadata.find((entry) => entry.target === STRENGTH),
    {
      target: STRENGTH,
      displayName: 'Strength',
      category: 'trait',
      operations: ['add', 'subtract', 'set'],
      amountKinds: ['fixed', 'dice'],
    },
  );

  assert.equal(manager.getCustomWeaponEditorModel().fields.slotOptions.length, 2);
  const weaponEnhancement = manager.getCustomWeaponEditorModel().enhancements[0];
  assert.equal(weaponEnhancement.values.duration, 'while_equipped');
  assert.equal(
    weaponEnhancement.fields.durationOptions.some((entry) => entry.value === 'while_equipped'),
    true,
  );
  assert.equal(manager.getCustomArmorEditorModel().fields.tierOptions.length, 4);
  assert.equal(manager.getCustomArmorEditorModel().enhancements[0].values.duration, 'while_equipped');
  assert.equal(manager.getCustomItemEditorModel().fields.itemTypeOptions.length, 4);
  assert.equal(manager.getCustomItemEditorModel().enhancements[0].values.duration, 'while_carried');
  assert.equal(manager.getCustomEffectEditorModel(effect.id).effects[0].recordId, effect.id);
});

test('update commands preserve identity/source linkage, dispatch generically, and reject missing or wrong kinds', () => {
  const { manager, character } = createHarness();
  const weapon = manager.createCustomWeapon({
    name: 'Blade',
    slot: 'primary',
    attackTrait: { kind: 'fixed' as const, traitId: 'agility' as const },
    range: 'melee',
    damage: { terms: [{ die: 'd8', dicePerProficiency: 1 }], modifier: 0, type: 'physical' as const },
    burden: 'one-handed',
    tier: 1,
  });
  const armor = manager.createCustomArmor({
    name: 'Mail',
    armorScore: 1,
    armorSlots: 2,
    tier: 1,
    baseThresholds: { minor: 0, major: 4, severe: 8 },
  });
  const item = manager.createCustomItem({ name: 'Charm', itemType: 'loot', text: 'Old' });
  const effect = manager.createCustomEffect({
    sourceLabel: 'Blessing',
    sourceKind: 'custom-content',
    sourceId: 'stable-source',
    enhancements: [enhancement()],
  });

  assert.equal(manager.updateCustomWeapon(weapon.id, { ...weapon, name: 'Blade II' })?.id, weapon.id);
  assert.equal(manager.updateCustomArmor(armor.id, { ...armor, armorScore: 3 })?.armorScore, 3);
  assert.equal(manager.updateCustomItem(item.id, { ...item, text: 'New' })?.text, 'New');
  assert.equal(manager.updateCustomEffect(effect.id, {
    sourceLabel: 'Blessing Direct',
    description: 'Direct edit.',
  })?.description, 'Direct edit.');
  const updatedEffect = manager.updateCustomEffectFromEditor(effect.id, {
    name: 'Blessing II',
    enhancements: [{
      enabled: true,
      target: STRENGTH,
      operation: 'add',
      amount: fixed(2),
      duration: 'permanent',
    }],
  });
  assert.equal(updatedEffect?.sourceId, 'stable-source');
  assert.equal(updatedEffect?.sourceKind, 'custom-content');

  const generic = manager.updateCustomRecord({ ...manager.getCustomWeapons()[0], range: 'far' });
  assert.equal(generic?.kind, 'weapon');
  assert.equal(generic?.record.id, weapon.id);
  assert.equal(manager.updateCustomWeapon('missing', { ...weapon, name: 'No' }), null);
  assert.equal(manager.updateCustomArmor(weapon.id, { ...armor, name: 'No' }), null);
  assert.equal(manager.updateCustomItem('missing', item), null);
  assert.equal(manager.updateCustomEffect('missing', { sourceLabel: 'No' }), null);
  assert.equal(manager.updateCustomEffectFromEditor('missing', { name: 'No', enhancements: [] }), null);
  assert.equal(manager.updateCustomRecord({ ...weapon, id: 'missing' }), null);
  assert.equal(character.replaceCount, 10);
});

test('validation failures and structural no-ops do not write custom-content state', () => {
  const { manager, character } = createHarness();
  const valid = {
    name: 'Blade',
    slot: 'primary' as const,
    attackTrait: { kind: 'fixed' as const, traitId: 'agility' as const },
    range: 'melee',
    damage: { terms: [{ die: 'd8', dicePerProficiency: 1 }], modifier: 0, type: 'physical' as const },
    burden: 'one-handed',
    tier: 1,
  };
  const weapon = manager.createCustomWeapon(valid);
  const writes = character.replaceCount;

  assert.throws(() => manager.createCustomWeapon({ ...valid, name: ' ' }));
  assert.throws(() => manager.createCustomWeapon({ ...valid, slot: 'invalid' as 'primary' }));
  assert.throws(() => manager.createCustomWeapon({ ...valid, tier: 0 }));
  assert.throws(() => manager.createCustomArmor({
    name: 'Bad',
    armorScore: Number.NaN,
    armorSlots: 1,
    tier: 1,
    baseThresholds: { minor: 0, major: 1, severe: 2 },
  }));
  assert.throws(() => manager.createCustomItem({ name: 'Bad', itemType: 'unknown' }));
  assert.throws(() => manager.createCustomEffect({ sourceLabel: ' ' }));
  manager.updateCustomWeapon(weapon.id, valid);
  assert.equal(character.replaceCount, writes);
});

test('replace effect authoring reconciles removed sources and persists one defensive collection', () => {
  const { manager, character, enhancements } = createHarness();
  const first = manager.createCustomEffectFromEditor({
    name: 'First',
    enhancements: [{
      enabled: true,
      target: AGILITY,
      operation: 'add',
      amount: fixed(1),
      duration: 'permanent',
    }],
  });
  const second = manager.createCustomEffectFromEditor({
    name: 'Second',
    enhancements: [{
      enabled: true,
      target: STRENGTH,
      operation: 'add',
      amount: fixed(1),
      duration: 'permanent',
    }],
  });
  const next = manager.replaceCustomEffectsFromEditor([{
    recordId: second.id,
    name: 'Second II',
    enhancements: [{
      enabled: true,
      target: STRENGTH,
      operation: 'add',
      amount: fixed(2),
      duration: 'permanent',
    }],
  }]);

  assert.deepEqual(next.map((entry) => entry.id), [second.id]);
  assert.deepEqual(enhancements.removeCalls, [{
    sourceKind: 'custom-content',
    sourceIds: [first.id],
  }]);
  next[0].name = 'mutated';
  assert.equal(manager.getCustomEffects()[0].name, 'Second II');
  assert.equal(character.customContent.effects.length, 1);
});

test('batch effect replacement generates stable unique ids for duplicate new names', () => {
  const { manager } = createHarness();
  const next = manager.replaceCustomEffectsFromEditor([
    { name: 'Twin Song', enhancements: [] },
    { name: 'Twin Song', enhancements: [] },
  ]);

  assert.deepEqual(next.map((entry) => entry.id), [
    'custom-twin-song',
    'custom-twin-song-2',
  ]);
});

test('delete inspection and cleanup use Equipment and Enhancement owners with exact source linkage', () => {
  const { manager, character, enhancements, equipment } = createHarness();
  const weapon = manager.createCustomWeapon({
    name: 'Blade',
    slot: 'primary',
    attackTrait: { kind: 'fixed' as const, traitId: 'agility' as const },
    range: 'melee',
    damage: { terms: [{ die: 'd8', dicePerProficiency: 1 }], modifier: 0, type: 'physical' as const },
    burden: 'one-handed',
    tier: 1,
  });
  const armor = manager.createCustomArmor({
    name: 'Mail',
    armorScore: 1,
    armorSlots: 2,
    tier: 1,
    baseThresholds: { minor: 0, major: 4, severe: 8 },
  });
  const item = manager.createCustomItem({ name: 'Charm', itemType: 'loot' });
  const effect = manager.createCustomEffect({
    sourceLabel: 'Blessing',
    sourceId: 'effect-source',
    enhancements: [enhancement()],
  });
  character.equipment = {
    availableWeaponIds: [weapon.id],
    availableArmors: [{ armorId: armor.id, markedSlots: 1 }],
    availableItems: [{ itemId: item.id, quantity: 3 }],
    equipped: {
      activeNonSlotWeaponIds: [],
      primaryWeaponId: weapon.id,
      armorId: armor.id,
    },
  };
  enhancements.state = {
    requests: [{
      id: 'request',
      sourceKind: 'custom-content',
      sourceId: 'effect-source',
      profileId: 'primary',
      requestKind: 'modifier',
      status: 'pending',
      targetDomain: 'scalars',
      resolution: null,
    }],
    contributions: [{
      id: 'contribution',
      sourceKind: 'custom-content',
      sourceId: effect.id,
      profileId: 'primary',
      target: AGILITY,
      operation: 'add',
      amount: fixed(1),
      duration: 'permanent',
    } as EnhancementEntry],
  };

  assert.deepEqual(manager.inspectCustomRecordDelete(weapon.id)?.references, [
    { kind: 'equipment:available-weapon', count: 1 },
    { kind: 'equipment:equipped-primary-weapon', count: 1 },
  ]);
  assert.deepEqual(manager.inspectCustomRecordDelete(armor.id)?.references, [
    { kind: 'equipment:available-armor', count: 1 },
    { kind: 'equipment:equipped-armor', count: 1 },
  ]);
  assert.deepEqual(manager.inspectCustomRecordDelete(item.id)?.references, [
    { kind: 'equipment:available-item', count: 3 },
  ]);
  assert.deepEqual(manager.inspectCustomRecordDelete(effect.id)?.references, [
    { kind: 'derived-data:request', count: 1 },
    { kind: 'derived-data:contribution', count: 1 },
  ]);
  assert.equal(manager.inspectCustomRecordDelete('missing'), null);

  assert.equal(manager.deleteCustomRecord(weapon.id), true);
  assert.equal(manager.deleteCustomRecord(armor.id), true);
  assert.equal(manager.deleteCustomRecord(item.id), true);
  assert.equal(manager.deleteCustomRecord(effect.id), true);
  assert.deepEqual(equipment.removeCalls, [
    { kind: 'weapon', id: weapon.id },
    { kind: 'armor', id: armor.id },
    { kind: 'item', id: item.id },
  ]);
  assert.deepEqual(enhancements.removeCalls.at(-1), {
    sourceKind: 'custom-content',
    sourceIds: [effect.id, 'effect-source'],
  });
  assert.equal(manager.deleteCustomRecord('missing'), false);
});

test('failed dependent cleanup leaves the owned custom record unchanged', () => {
  const { manager, equipment } = createHarness();
  const weapon = manager.createCustomWeapon({
    name: 'Blade',
    slot: 'primary',
    attackTrait: { kind: 'fixed' as const, traitId: 'agility' as const },
    range: 'melee',
    damage: { terms: [{ die: 'd8', dicePerProficiency: 1 }], modifier: 0, type: 'physical' as const },
    burden: 'one-handed',
    tier: 1,
  });
  equipment.throwOnRemove = true;

  assert.throws(() => manager.deleteCustomRecord(weapon.id), /cleanup failed/);
  assert.notEqual(manager.getCustomRecordById(weapon.id), null);
});


test('weapon commands own structured attack/damage validation atomically and preserve no-op semantics', () => {
  const { manager, character } = createHarness();
  const input = { name: 'Compound', slot: 'primary' as const, attackTrait: { kind: 'any' as const },
    range: 'melee', damage: { terms: [{ die: 'd8', dicePerProficiency: 1 },
      { die: 'd6', dicePerProficiency: 2 }], modifier: -1, type: 'physical' as const },
    burden: 'one-handed', tier: 1 };
  const record = manager.createCustomWeapon(input);
  assert.deepEqual(record.attackTrait, { kind: 'any' });
  assert.deepEqual(record.damage, input.damage);
  assert.equal('traitId' in record, false);
  assert.equal('die' in record.damage, false);
  const writes = character.replaceCount;
  manager.updateCustomWeapon(record.id, input);
  assert.equal(character.replaceCount, writes);
  for (const bad of [
    { ...input, attackTrait: { kind: 'fixed', traitId: 'invented' } },
    { ...input, damage: { ...input.damage, terms: [] } },
    { ...input, damage: { ...input.damage, terms: [{ die: 'd7', dicePerProficiency: 1 }] } },
    { ...input, damage: { ...input.damage, terms: [{ die: 'd8', dicePerProficiency: 0 }] } },
    { ...input, damage: { ...input.damage, modifier: NaN } },
  ]) assert.throws(() => manager.createCustomWeapon(bad as typeof input));
  assert.equal(character.replaceCount, writes);
  assert.deepEqual(manager.updateCustomWeapon(record.id, { ...input, attackTrait: { kind: 'spellcast' } })
    ?.attackTrait, { kind: 'spellcast' });
});
