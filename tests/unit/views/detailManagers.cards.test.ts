import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildCardDetailModel,
  buildEquipmentDetailModel,
  hasDetailModelContent,
} from '../../../src/app/views/detailManagers.ts';

test('detail content requires a nonblank body or line', () => {
  assert.equal(hasDetailModelContent({ title: 'Empty', body: ' ', lines: ['', '  '] }), false);
  assert.equal(hasDetailModelContent({ title: 'Body', body: ' text ', lines: [] }), true);
  assert.equal(hasDetailModelContent({ title: 'Line', lines: [' detail '] }), true);
});

test('equipment detail chooses the first description and deduplicates normalized and labeled lines', () => {
  const model = buildEquipmentDetailModel({
    title: 'Blade',
    subtitle: 'Primary Weapon',
    summary: 'Versatile weapon',
    detailLines: [' Damage: d8 ', 'versatile   weapon', 'Range: Melee'],
    featureLines: ['d8', 'Feature: Keen', '  '],
    enhancementLines: ['+1 Evasion'],
    enhancementDetailLines: [' A balanced blade. ', '+1 Evasion', 'Keen', 'Feature: Keen'],
  });

  assert.deepEqual(model, {
    title: 'Blade',
    subtitle: 'Primary Weapon',
    body: ' A balanced blade. ',
    lines: ['Keen', 'Feature: Keen', 'Damage: d8', 'versatile   weapon', 'Range: Melee', '+1 Evasion'],
  });
});

test('equipment detail uses a standalone summary only when no description exists', () => {
  assert.deepEqual(buildEquipmentDetailModel({
    title: 'Rope', subtitle: undefined, summary: 'Useful cord',
    detailLines: [], featureLines: [], enhancementLines: [], enhancementDetailLines: [],
  }), { title: 'Rope', subtitle: undefined, body: 'Useful cord', lines: [] });

  assert.equal(buildEquipmentDetailModel({
    title: 'Shield', subtitle: 'Armor', summary: 'Guarded',
    detailLines: ['Summary: Guarded'], featureLines: [], enhancementLines: [], enhancementDetailLines: [],
  }).body, undefined);
});

test('card detail normalizes optional values without adding source-specific fields', () => {
  assert.deepEqual(buildCardDetailModel({
    title: 'Rousing Speech', level: undefined, domainName: 'Grace', cardKind: 'subclass',
    recallCost: undefined, text: 'Inspire allies.', contentBlocks: undefined,
  }), {
    title: 'Rousing Speech', level: null, domainName: 'Grace', cardKind: 'subclass',
    recallCost: null, text: 'Inspire allies.', contentBlocks: [],
  });
});
