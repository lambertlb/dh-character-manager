import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CharacterScalarDefinition,
  CHARACTER_SINGLETON_SCALAR_DEFINITIONS,
} from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import { createCustomContentMessage } from '../../../src/app/views/customContentView.ts';
import type {
  AppManagers,
  AppSessionUiState,
  AppView,
  CharacterCustomContentEnhancementEditorModel,
  CharacterCustomContentState,
  CharacterCustomContentCreateWeaponInput,
} from '../../../src/app/types.ts';
import {
  FakeDomElement,
  findFakeElement,
  findFakeElements,
  installFakeDocument,
} from '../../support/fakeDom.ts';

const VIEW: AppView = {
  id: 'custom-content',
  label: 'Custom Content',
  title: 'Custom Content',
  description: 'Author custom content.',
};

const EMPTY_CONTENT: CharacterCustomContentState = {
  weapons: [],
  armor: [],
  items: [],
  effects: [],
};

function enhancementModel(): CharacterCustomContentEnhancementEditorModel {
  const definitions = CHARACTER_SINGLETON_SCALAR_DEFINITIONS;
  return {
    mode: 'create',
    values: {
      enabled: false,
      target: CharacterScalarDefinition.TRAIT_STRENGTH.key,
      operation: 'add',
      amountKind: 'fixed',
      value: '1',
      diceCount: '1',
      dieSize: '6',
      duration: 'permanent',
    },
    fields: {
      targetOptions: definitions.map((definition) => ({
        value: definition.key,
        label: definition.displayName,
      })),
      operationOptions: [
        { value: 'add', label: 'Add' },
        { value: 'subtract', label: 'Subtract' },
        { value: 'set', label: 'Set' },
      ],
      amountKindOptions: [
        { value: 'fixed', label: 'Fixed' },
        { value: 'dice', label: 'Dice' },
      ],
      dieSizeOptions: [{ value: '6', label: 'd6' }],
      durationOptions: [{ value: 'permanent', label: 'Permanent' }],
      targetMetadata: definitions.map((definition) => ({
        target: definition.key,
        displayName: definition.displayName,
        category: definition.category,
        operations: ['add', 'subtract', 'set'],
        amountKinds: ['fixed', 'dice'],
      })),
    },
  };
}

test('Custom Content reads its state from its owner and target controls separate labels from keys', () => {
  const { restore } = installFakeDocument();
  const savedTargets: string[] = [];
  const manager = {
    getCustomContent: () => structuredClone(EMPTY_CONTENT),
    getCustomRecordById: () => null,
    getCustomEffectEditorModel: () => ({ effects: [] }),
    getSharedEnhancementEditorModel: () => enhancementModel(),
    createCustomEffectFromEditor: (input: {
      enhancements: Array<{ target: string }>;
    }) => {
      savedTargets.push(input.enhancements[0].target);
      return {
        id: 'custom-effect',
        name: 'Custom Effect',
        sourceKind: 'custom',
        sourceId: 'custom-effect',
        sourceLabel: 'Custom Effect',
        enhancements: [],
      };
    },
  };
  const managers = {
    characterManager: {
      getCustomContent: () => {
        throw new Error('view bypassed CustomContent owner');
      },
    },
    customContentManager: manager,
  } as unknown as AppManagers;
  const session: AppSessionUiState['customContent'] = {
    section: 'effects',
    selectedIds: {},
  };

  try {
    const root = createCustomContentMessage(
      VIEW,
      managers,
      session,
      () => undefined,
      () => undefined,
      () => undefined,
    ) as unknown as FakeDomElement;
    const add = findFakeElement(root, (entry) => entry.dataset.action === 'add-enhancement');
    const initialSave = findFakeElement(root, (entry) => entry.dataset.action === 'save-record');
    assert.ok(add);
    assert.ok(initialSave);
    assert.equal(initialSave.disabled, true);
    add.click();

    const target = findFakeElement(root, (entry) => entry.dataset.field === 'target-0');
    const name = findFakeElement(root, (entry) => entry.dataset.field === 'name');
    const save = findFakeElement(root, (entry) => entry.dataset.action === 'save-record');
    assert.ok(target);
    assert.ok(name);
    assert.ok(save);
    const options = findFakeElements(target, (entry) => entry.tagName === 'option');
    assert.equal(options.some((entry) => entry.value === 'experience.modifier'), false);
    assert.equal(
      options.find((entry) => entry.value === CharacterScalarDefinition.TRAIT_STRENGTH.key)?.textContent,
      'Strength',
    );
    assert.equal(
      options.some((entry) => entry.textContent === CharacterScalarDefinition.TRAIT_STRENGTH.key),
      false,
    );
    target.value = CharacterScalarDefinition.COMBAT_EVASION.key;
    target.dispatchEvent('change');
    name.value = 'Quickened';
    name.dispatchEvent('input');
    assert.equal(save.disabled, false);
    save.click();
    assert.deepEqual(savedTargets, [CharacterScalarDefinition.COMBAT_EVASION.key]);
  } finally {
    restore();
  }
});

test('Custom Content section controls preserve section intent without changing record state', () => {
  const { restore } = installFakeDocument();
  const sections: string[] = [];
  const managers = {
    customContentManager: {
      getCustomContent: () => structuredClone(EMPTY_CONTENT),
      getCustomRecordById: () => null,
      getCustomEffectEditorModel: () => ({ effects: [] }),
      getSharedEnhancementEditorModel: () => enhancementModel(),
    },
  } as unknown as AppManagers;
  try {
    const root = createCustomContentMessage(
      VIEW,
      managers,
      { section: 'effects', selectedIds: {} },
      (section) => sections.push(section),
      () => undefined,
      () => undefined,
    ) as unknown as FakeDomElement;
    const weapons = findFakeElement(
      root,
      (entry) => entry.className.includes('custom-content-section-tab') && entry.textContent === 'Weapons',
    );
    assert.ok(weapons);
    weapons.click();
    assert.deepEqual(sections, ['weapons']);
  } finally {
    restore();
  }
});

test('Custom Content renders and edits every existing equipment and effect record through owner interfaces', () => {
  const { restore } = installFakeDocument();
  const calls: string[] = [];
  const weaponInputs: CharacterCustomContentCreateWeaponInput[] = [];
  const model = enhancementModel();
  model.values.enabled = true;
  const weapon = { id: 'weapon-1', name: 'Blade', slot: 'primary', attackTrait: { kind: 'fixed', traitId: 'agility' }, range: 'melee', damage: { terms: [{ die: 'd8', dicePerProficiency: 1 }], modifier: 0, type: 'physical' }, burden: 'one-handed', tier: 1, description: 'Sharp.', enhancements: [{ id: 'enhancement', effects: [] }] };
  const armor = { id: 'armor-1', name: 'Plate', armorScore: 4, armorSlots: 3, tier: 2, baseThresholds: { minor: 3, major: 7, severe: 12 }, description: 'Heavy.', enhancements: [{ id: 'enhancement', effects: [] }] };
  const item = { id: 'item-1', name: 'Charm', itemType: 'loot', text: 'Lucky.', enhancements: [{ id: 'enhancement', effects: [] }] };
  const effect = { id: 'effect-1', sourceKind: 'custom', sourceId: 'effect-1', sourceLabel: 'Blessing', description: 'Blessed.', enhancements: [{ id: 'enhancement', duration: { kind: 'short_rest' }, effects: [
    { target: CharacterScalarDefinition.COMBAT_EVASION.key, operation: 'add', amount: { kind: 'fixed', value: 1 } },
    { target: CharacterScalarDefinition.COMBAT_EVASION.key, operation: 'subtract', amount: { kind: 'dice', count: 2, dieSize: 6 } },
    { target: CharacterScalarDefinition.COMBAT_EVASION.key, operation: 'add', amount: { kind: 'scalar_lookup', target: CharacterScalarDefinition.COMBAT_PROFICIENCY.key } },
    { target: CharacterScalarDefinition.COMBAT_EVASION.key, operation: 'set', amount: { kind: 'fixed', value: 10 } },
  ] }] };
  const content = { weapons: [weapon], armor: [armor], items: [item], effects: [effect] } as unknown as CharacterCustomContentState;
  const refs = new Map([
    ['weapon-1', { kind: 'weapon', record: weapon }], ['armor-1', { kind: 'armor', record: armor }],
    ['item-1', { kind: 'item', record: item }], ['effect-1', { kind: 'effect', record: effect }],
  ]);
  const editor = (id?: string) => ({ fields: {
    slotOptions: [{ value: 'primary', label: 'Primary' }], traitOptions: [{ value: 'agility', label: 'Agility' }], rangeOptions: [{ value: 'melee', label: 'Melee' }], damageTypeOptions: [{ value: 'physical', label: 'Physical' }], burdenOptions: [{ value: 'one-handed', label: 'One Handed' }], tierOptions: [{ value: '1', label: '1' }], itemTypeOptions: [{ value: 'loot', label: 'Loot' }],
  }, enhancements: id ? [structuredClone(model)] : [structuredClone(model)] });
  const managers = { customContentManager: {
    getCustomContent: () => structuredClone(content), getCustomRecordById: (id?: string) => refs.get(id ?? '') ?? null,
    getCustomWeaponEditorModel: editor, getCustomArmorEditorModel: editor, getCustomItemEditorModel: editor,
    getCustomEffectEditorModel: () => ({ effects: [{ enhancements: [structuredClone(model)] }] }),
    getSharedEnhancementEditorModel: () => structuredClone(model),
    createEquipmentEnhancementsFromEditors: (kind: string) => { calls.push(`enhancements:${kind}`); return []; },
    createCustomWeapon: () => ({ id: 'created-weapon' }), updateCustomWeapon: (id: string, input: CharacterCustomContentCreateWeaponInput) => { weaponInputs.push(input); calls.push(`update:${id}`); return { id }; },
    createCustomArmor: () => ({ id: 'created-armor' }), updateCustomArmor: (id: string) => { calls.push(`update:${id}`); return { id }; },
    createCustomItem: () => ({ id: 'created-item' }), updateCustomItem: (id: string) => { calls.push(`update:${id}`); return { id }; },
    createCustomEffectFromEditor: () => ({ id: 'created-effect' }), updateCustomEffectFromEditor: (id: string) => { calls.push(`update:${id}`); return { id }; },
    inspectCustomRecordDelete: (id: string) => ({ record: refs.get(id)!, references: [{ kind: 'inventory entries', count: 1 }] }),
    deleteCustomRecord: (id: string) => { calls.push(`delete:${id}`); return true; },
  } } as unknown as AppManagers;
  const previousWindow = Reflect.get(globalThis, 'window');
  Reflect.set(globalThis, 'window', { confirm: () => true });
  try {
    for (const [section, id] of [['weapons', 'weapon-1'], ['armor', 'armor-1'], ['items', 'item-1'], ['effects', 'effect-1']] as const) {
      const root = createCustomContentMessage(VIEW, managers, { section, selectedIds: { [section]: id } }, () => undefined, (_section, selected) => calls.push(`select:${selected}`), (_section, changed) => calls.push(`changed:${changed}`)) as unknown as FakeDomElement;
      assert.match(root.textContent, new RegExp(section === 'weapons' ? 'Blade' : section === 'armor' ? 'Plate' : section === 'items' ? 'Charm' : 'Blessing'));
      const row = findFakeElement(root, (entry) => entry.dataset.entryId === id)!;
      row.dispatchEvent('keydown', { key: 'Escape' }); row.dispatchEvent('keydown', { key: 'Enter', preventDefault: () => undefined });
      const name = findFakeElement(root, (entry) => entry.dataset.field === 'name');
      if (name) { name.value = `${name.value} changed`; name.dispatchEvent('input'); }
      for (const input of findFakeElements(root, (entry) => entry.tagName === 'input' || entry.tagName === 'textarea')) {
        if (input !== name) { input.dispatchEvent('input'); input.dispatchEvent('change'); }
      }
      for (const select of findFakeElements(root, (entry) => entry.tagName === 'select')) {
        select.dispatchEvent('change');
      }
      if (section === 'weapons') {
        const damageInput = findFakeElement(root, (entry) => entry.dataset.field === 'damageDie')!;
        const savesBefore = weaponInputs.length;
        damageInput.value = 'invalid'; damageInput.dispatchEvent('input');
        findFakeElement(root, (entry) => entry.dataset.action === 'save-record')?.click();
        assert.equal(weaponInputs.length, savesBefore);
        damageInput.value = '2d8+d6+3'; damageInput.dispatchEvent('input');
      }
      findFakeElement(root, (entry) => entry.dataset.action === 'save-record')?.click();
      findFakeElement(root, (entry) => entry.dataset.action === 'delete-record')?.click();
      findFakeElement(root, (entry) => entry.dataset.action === 'remove-enhancement-0')?.click();
      findFakeElement(root, (entry) => entry.dataset.action === 'add-enhancement')?.click();
      findFakeElement(root, (entry) => entry.dataset.action === 'new-record')?.click();
    }
    assert.ok(calls.some((entry) => entry === 'update:weapon-1'));
    assert.deepEqual(weaponInputs[0].attackTrait, { kind: 'fixed', traitId: 'agility' });
    assert.deepEqual(weaponInputs[0].damage, { terms: [{ die: 'd8', dicePerProficiency: 2 }, { die: 'd6', dicePerProficiency: 1 }], modifier: 3, type: 'physical' });
    assert.equal('traitId' in weaponInputs[0], false);
    assert.ok(calls.some((entry) => entry === 'update:effect-1'));
  } finally {
    restore();
    typeof previousWindow === 'undefined' ? Reflect.deleteProperty(globalThis, 'window') : Reflect.set(globalThis, 'window', previousWindow);
  }
});
