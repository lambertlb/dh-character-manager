import test from 'node:test';
import assert from 'node:assert/strict';

import { createOptionCatalogOptionDetail, createOptionCatalogOptionDetailPreview } from '../../../src/app/optionCatalogDetails.ts';
import { installFakeDocument } from '../../support/testSupport.ts';
import { findFakeElement, type FakeDomElement } from '../../support/fakeDom.ts';

test('option catalog details preserve complete substantive text in compact and full previews', () => {
  const longAdvantage = 'Maintain advantage while following the marked quarry through crowded terrain and concealed passages without losing the benefit.';
  const longFeature = 'Lightning '.repeat(40).trim();
  const detail = createOptionCatalogOptionDetail({
    name: 'storm_form', examples: [' Tempest ', 'Tempest', 'Squall'],
    traitBonus: { trait: 'Instinct', value: 1.9 }, evasionBonus: -2.8,
    attack: { range: 'Very Close', trait: 'Agility', damage: 'd8', damageType: 'magic', text: 'Area hit.' },
    advantages: [longAdvantage],
    features: [{ name: 'Storm Aura', text: longFeature }],
    text: 'Fallback body.',
  });
  assert.ok(detail);
  assert.equal(detail.title, 'Storm Form');
  assert.deepEqual(detail.facts.map((fact) => fact.label), ['Examples', 'Trait bonus', 'Evasion bonus', 'Attack', 'Advantages']);
  const { restore } = installFakeDocument();
  try {
    const compact = createOptionCatalogOptionDetailPreview(detail) as never as { className: string; textContent: string };
    const full = createOptionCatalogOptionDetailPreview(detail, { compact: false }) as never as { className: string; textContent: string };
    assert.match(compact.className, /compact/);
    assert.match(compact.textContent, new RegExp(longAdvantage, 'i'));
    assert.match(compact.textContent, new RegExp(longFeature));
    assert.doesNotMatch(compact.textContent, /\.\.\./);
    assert.doesNotMatch(full.className, /compact/);
    assert.doesNotMatch(full.textContent, /Fallback body/);
  } finally { restore(); }
});

test('option catalog details accept sparse known fields and reject records without displayable detail', () => {
  assert.equal(createOptionCatalogOptionDetail({ name: 'Only name', examples: [' ', null], features: [{ name: 'Missing text' }] }), null);
  const detail = createOptionCatalogOptionDetail({
    label: 'Alternate', description: ' Description ',
    attack: { range: '', trait: '', damage: '', damageType: '', text: '' },
    traitBonus: { trait: '', value: 'bad' }, evasionBonus: 'bad', advantages: [' ', 2],
    features: ['bad', { name: '', text: 'Text only' }, { name: 'Named', description: 'Description feature' }],
  });
  assert.ok(detail);
  assert.equal(detail.title, 'Selected Option');
  assert.equal(detail.text, undefined);
  assert.equal(detail.features.length, 1);
});

test('option catalog details use standard Sheet presentation classes when requested', () => {
  const detail = createOptionCatalogOptionDetail({
    name: 'Wolf',
    examples: ['Dire Wolf'],
    features: [{ name: 'Pack Hunter', text: 'Help an ally.' }],
  });
  assert.ok(detail);
  const { restore } = installFakeDocument();
  try {
    const preview = createOptionCatalogOptionDetailPreview(detail, {
      presentation: 'sheet',
    }) as unknown as FakeDomElement;
    assert.match(preview.className, /option-catalog-detail-preview-sheet/);
    assert.notEqual(findFakeElement(preview, (entry) => (
      entry.className.includes('runtime-sheet-inline-value')
      && entry.className.includes('option-catalog-detail-fact')
    )), null);
    assert.notEqual(findFakeElement(preview, (entry) => (
      entry.className.includes('runtime-sheet-feature-row')
      && entry.className.includes('option-catalog-detail-feature')
    )), null);
  } finally { restore(); }
});
