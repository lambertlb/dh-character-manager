import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CharacterScalarDefinition,
  CHARACTER_RECORD_TARGET_DEFINITIONS,
  CHARACTER_SCALAR_DEFINITIONS,
  CHARACTER_SINGLETON_SCALAR_DEFINITIONS,
} from '../../../src/app/scalars/scalarDefinitions.generated.ts';

test('generated scalar smart enum registers every shared definition exactly once', () => {
  assert.equal(CHARACTER_SCALAR_DEFINITIONS.length, 24);
  assert.equal(CHARACTER_SINGLETON_SCALAR_DEFINITIONS.length, 23);
  assert.equal(CHARACTER_RECORD_TARGET_DEFINITIONS.length, 1);
  assert.equal(new Set(CHARACTER_SCALAR_DEFINITIONS.map((definition) => definition.key)).size, 24);
  assert.ok(Object.isFrozen(CHARACTER_SCALAR_DEFINITIONS));
  assert.ok(Object.isFrozen(CHARACTER_SINGLETON_SCALAR_DEFINITIONS));
  assert.ok(Object.isFrozen(CHARACTER_RECORD_TARGET_DEFINITIONS));
  assert.ok(CHARACTER_SCALAR_DEFINITIONS.every(Object.isFrozen));
});

test('generated scalar smart enum exposes neutral metadata and canonical lookup', () => {
  const strength = CharacterScalarDefinition.fromKey('trait.strength');

  assert.equal(strength, CharacterScalarDefinition.TRAIT_STRENGTH);
  assert.equal(strength.key, 'trait.strength');
  assert.equal(strength.displayName, 'Strength');
  assert.equal(strength.category, 'trait');
  assert.equal(strength.definitionKind, 'singleton');
  assert.equal(strength.isSingleton(), true);
  assert.equal(strength.isRecordTarget(), false);
  assert.equal(CharacterScalarDefinition.tryFromKey('unknown.value'), undefined);
  assert.throws(
    () => CharacterScalarDefinition.fromKey('unknown.value'),
    /unknown scalar definition key/i,
  );
});

test('maximum capacity targets have clear owner-backed labels and remain distinct from current resources', () => {
  const maxHope = CharacterScalarDefinition.fromKey('resource.max_hope');
  const maxArmorSlots = CharacterScalarDefinition.fromKey('resource.max_armor_slots');

  assert.equal(maxHope, CharacterScalarDefinition.RESOURCE_MAX_HOPE);
  assert.equal(maxHope.displayName, 'Max Hope Slots');
  assert.equal(maxArmorSlots, CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS);
  assert.equal(maxArmorSlots.displayName, 'Max Armor Slots');
  assert.equal(CharacterScalarDefinition.tryFromKey('resource.hope'), undefined);
  assert.equal(CharacterScalarDefinition.tryFromKey('resource.current_armor_slots'), undefined);
});

test('record target definitions remain distinct from applied static scalar definitions', () => {
  const experience = CharacterScalarDefinition.fromKey('experience.modifier');

  assert.equal(experience, CharacterScalarDefinition.EXPERIENCE_MODIFIER);
  assert.equal(experience.definitionKind, 'record_target');
  assert.equal(experience.isSingleton(), false);
  assert.equal(experience.isRecordTarget(), true);
  assert.deepEqual(
    CHARACTER_SINGLETON_SCALAR_DEFINITIONS.map((definition) => definition.key),
    CHARACTER_SCALAR_DEFINITIONS
      .filter((definition) => definition.definitionKind === 'singleton')
      .map((definition) => definition.key),
  );
});

test('Combo Die Size is a shared singleton definition with neutral class metadata', () => {
  const definition = CharacterScalarDefinition.fromKey('class.combo_die_size')!;
  assert.equal(definition.key, 'class.combo_die_size');
  assert.equal(definition.category, 'class');
  assert.equal(definition.definitionKind, 'singleton');
  assert.equal(definition.displayName, 'Combo Die Size');
});
