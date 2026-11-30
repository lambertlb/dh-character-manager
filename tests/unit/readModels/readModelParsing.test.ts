import test from 'node:test';
import assert from 'node:assert/strict';

import {
  formatSignedValue, humanizeLabel, isRecord, joinNamedIds, normalizeChoiceCaption,
  readLevelRange, readNamedLookup, readOptionalString, readStringArray,
} from '../../../src/app/readModelParsing.ts';

test('read-model parsing helpers normalize labels, signed values, and optional primitives', () => {
  assert.equal(humanizeLabel('maxHope_slots:value'), 'Max Hope Slots Value');
  assert.equal(normalizeChoiceCaption('Choose two options now'), 'Choose options now');
  assert.equal(normalizeChoiceCaption('Choose Two Options'), 'Choose options');
  assert.equal(formatSignedValue(2), '+2');
  assert.equal(formatSignedValue(-1), '-1');
  assert.equal(isRecord({}), true);
  assert.equal(isRecord(null), false);
  assert.equal(readOptionalString(' value '), 'value');
  assert.equal(readOptionalString(1), null);
  assert.deepEqual(readStringArray(['a', 2, 'b']), ['a', 'b']);
  assert.deepEqual(readStringArray({}), []);
});

test('read-model parsing validates level ranges and builds named lookups defensively', () => {
  assert.deepEqual(readLevelRange([1, 4]), [1, 4]);
  assert.equal(readLevelRange([1]), null);
  assert.equal(readLevelRange([1, '4']), null);
  const lookup = readNamedLookup([null, { id: 'a', name: 'Alpha' }, { id: ' ', name: 'Ignored' }]);
  assert.deepEqual([...lookup], [['a', 'Alpha']]);
  assert.deepEqual([...readNamedLookup([{ key: 'b', label: 'Beta' }], 'key', 'label')], [['b', 'Beta']]);
  assert.deepEqual([...readNamedLookup(null)], []);
  assert.deepEqual(joinNamedIds(['a', 'missing'], lookup), ['Alpha', 'missing']);
});

test('weapon boundary accepts canonical structured data and rejects legacy or malformed shapes', async () => {
  const { readWeaponAttackTrait, readWeaponDamage } = await import('../../../src/app/readModelParsing.ts');
  assert.deepEqual(readWeaponAttackTrait({ kind: 'fixed', traitId: 'knowledge' }), { kind: 'fixed', traitId: 'knowledge' });
  assert.deepEqual(readWeaponAttackTrait({ kind: 'any' }), { kind: 'any' });
  assert.deepEqual(readWeaponAttackTrait({ kind: 'spellcast' }), { kind: 'spellcast' });
  for (const value of [null, {}, { kind: 'fixed', traitId: 'spellcast' }, { kind: 'unknown' }])
    assert.equal(readWeaponAttackTrait(value), undefined);
  const damage = { terms: [{ die: 'd8', dicePerProficiency: 1 }, { die: 'd6', dicePerProficiency: 1 }], modifier: 0, type: 'physical' };
  assert.deepEqual(readWeaponDamage(damage), damage);
  for (const value of [null, { die: 'd8', type: 'physical' }, { ...damage, terms: [] },
    { ...damage, terms: [{ die: 'd7', dicePerProficiency: 1 }] }, { ...damage, modifier: NaN },
    { ...damage, terms: [{ die: 'd8', dicePerProficiency: 0 }] }, { ...damage, type: 'other' }])
    assert.equal(readWeaponDamage(value), undefined);
});

test('C7 shared expression parser has no fabricated damage type and term validation stays separate',async()=>{const {parseWeaponDamageExpression,readWeaponDamageTerm}=await import('../../../src/app/readModelParsing.ts');assert.deepEqual(parseWeaponDamageExpression('d8+d6+3'),{terms:[{die:'d8',dicePerProficiency:1},{die:'d6',dicePerProficiency:1}],modifier:3});assert.equal(parseWeaponDamageExpression('d9'),undefined);assert.equal(parseWeaponDamageExpression(null),undefined);assert.equal(readWeaponDamageTerm({die:'d8',dicePerProficiency:0}),undefined);assert.deepEqual(readWeaponDamageTerm({die:'d8',dicePerProficiency:1}),{die:'d8',dicePerProficiency:1});assert.equal(Reflect.has(parseWeaponDamageExpression('d8+6'),'type'),false);});

test('C8D shared equipment grant reader preserves tolerant canonical app projection', async () => {
  const { readEquipmentGrant } = await import('../../../src/app/readModelParsing');
  const grant = { id: ' gift ', kind: 'weapon', equipmentId: ' strike ', effectiveSlot: 'primary', condition: { kind: 'no_active_weapons', ignored: true }, ignored: true };
  assert.deepEqual(readEquipmentGrant(grant), [{ id: 'gift', kind: 'weapon', equipmentId: 'strike', effectiveSlot: 'primary', condition: { kind: 'no_active_weapons' } }]);
  assert.deepEqual(readEquipmentGrant(null), []);
  assert.deepEqual(readEquipmentGrant({ ...grant, effectiveSlot: 'secondary' }), []);
  assert.deepEqual(readEquipmentGrant({ ...grant, condition: { kind: 'other' } }), []);
});
