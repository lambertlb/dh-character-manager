import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createEquipmentEnhancementDetailLines,
  createEquipmentEnhancementRecordDetailLines,
  formatEquipmentEnhancementSummary,
} from '../../src/app/equipmentEnhancementDisplay.ts';

test('equipment enhancement display formats canonical fixed, dice, lookup, resource, set, and rule effects', () => {
  const enhancement = {
    effects: [
      { type: 'modifier', target: 'combat.evasion', operation: 'add', amount: { kind: 'fixed', value: 2 } },
      { type: 'modifier', target: 'trait.strength', operation: 'subtract', amount: { kind: 'dice', count: 1, dieSize: 6 } },
      { type: 'modifier', target: 'combat.attack_roll_bonus', operation: 'subtract', amount: { kind: 'scalar_lookup', target: 'combat.proficiency' } },
      { type: 'modifier', target: 'combat.armor_score', operation: 'set', amount: { kind: 'fixed', value: 4 } },
      { type: 'resource_change', target: 'resource.current_hit_points', operation: 'add', amount: { kind: 'fixed', value: 3 } },
      { type: 'resource_change', target: 'resource.current_stress', operation: 'subtract', amount: { kind: 'fixed', value: 1 } },
      { type: 'resource_change', target: 'resource.current_armor_slots', operation: 'add', amount: { kind: 'dice', count: 1, dieSize: 4 } },
      { type: 'roll_rule', rule: 'advantage_on_attacks' },
    ],
  };
  const summary = formatEquipmentEnhancementSummary(enhancement);
  assert.match(summary ?? '', /\+2 Evasion/);
  assert.match(summary ?? '', /-1d6 Strength/);
  assert.match(summary ?? '', /-\{combat\.proficiency\} Combat\.attack Roll Bonus/);
  assert.match(summary ?? '', /set 4 Armor Score/);
  assert.match(summary ?? '', /restore 3 Hit Points/);
  assert.match(summary ?? '', /clear 1 Stress/);
  assert.match(summary ?? '', /mark 1d4 Armor Slots/);
  assert.match(summary ?? '', /Advantage On Attacks/);
  assert.deepEqual(createEquipmentEnhancementDetailLines(enhancement), [summary]);
});

test('equipment enhancement display prefers source text and filters malformed or legacy effects safely', () => {
  assert.equal(formatEquipmentEnhancementSummary({ sourceText: ' Authored text ', effects: [] }), 'Authored text');
  assert.equal(formatEquipmentEnhancementSummary({ effects: [null, {}, { type: 'modifier', stat: 'custom_value', value: -2 }] }), '-2 Custom Value');
  assert.equal(formatEquipmentEnhancementSummary({ effects: [{ type: 'modifier', target: 'combat.evasion', value: Number.NaN }] }), null);
  assert.equal(formatEquipmentEnhancementSummary({ effects: [{ type: 'modifier', target: 'combat.evasion', amount: { kind: 'dice', count: 1, dieSize: 3 } }] }), null);
  assert.equal(formatEquipmentEnhancementSummary({ effects: [{ type: 'modifier', target: 'combat.evasion', amount: { kind: 'scalar_lookup', target: 'experience.modifier' } }] }), null);
  assert.deepEqual(createEquipmentEnhancementDetailLines({}), []);
});

test('equipment record details lead with a unique description and retain valid enhancement summaries', () => {
  const enhancements = [{ sourceText: 'Bonus' }, 'bad', { effects: [{ type: 'modifier', target: 'combat.evasion', value: 1 }] }];
  assert.deepEqual(createEquipmentEnhancementRecordDetailLines({ description: 'Description', enhancements }), ['Description', 'Bonus', '+1 Evasion']);
  assert.deepEqual(createEquipmentEnhancementRecordDetailLines({ text: 'Bonus', enhancements }), ['Bonus', '+1 Evasion']);
  assert.deepEqual(createEquipmentEnhancementRecordDetailLines({}), []);
});

test('structured weapon format scales every term, preserves fixed modifier and attack kinds', async () => {
  const { formatWeaponDamage, formatWeaponAttackTrait } = await import('../../src/app/equipmentEnhancementDisplay.ts');
  const damage = { terms: [{ die: 'd8', dicePerProficiency: 1 }, { die: 'd6', dicePerProficiency: 2 }],
    modifier: -1, type: 'physical' as const };
  assert.equal(formatWeaponDamage(damage, 3), '3d8+6d6-1');
  assert.equal(formatWeaponDamage({ ...damage, modifier: 2 }), 'd8+2d6+2');
  assert.equal(formatWeaponDamage({ ...damage, terms: [{ die: 'd8', dicePerProficiency: 1 }], modifier: 0 }), 'd8');
  assert.equal(formatWeaponAttackTrait({ kind: 'fixed', traitId: 'presence' }), 'Presence');
  assert.equal(formatWeaponAttackTrait({ kind: 'any' }), 'Any');
  assert.equal(formatWeaponAttackTrait({ kind: 'spellcast' }), 'Spellcast');
});
