import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createCustomFormFromTemplateSelection,
  isStoredAlternateFormCustomFormValid,
  normalizeAlternateFormCustomFormInput,
} from '../../src/app/alternateFormCustomForm.ts';
import type {
  AlternateFormCustomFormInput,
  CharacterAlternateFormCustomForm,
} from '../../src/app/types.ts';

function customForm(): AlternateFormCustomFormInput {
  return {
    templateId: 'form:hybrid',
    composition: {
      componentTemplateIds: ['form:scout', 'form:brute'],
      advantageIds: ['quick', 'strong'],
      featureSelections: [{ componentTemplateId: 'form:scout', featureId: 'scout-feature' }],
    },
    customization: {
      name: ' Shadow Wolf ',
      appearance: ' Silver coat ',
      notes: ' Protect the pack. ',
      attackDescription: ' Silver claws ',
    },
  };
}

test('saved-form normalization accepts only template, controlled composition, and cosmetic customization', () => {
  const input = customForm();
  const normalized = normalizeAlternateFormCustomFormInput(input);
  assert.deepEqual(normalized, {
    templateId: 'form:hybrid',
    composition: {
      componentTemplateIds: ['form:scout', 'form:brute'],
      advantageIds: ['quick', 'strong'],
      featureSelections: [{ componentTemplateId: 'form:scout', featureId: 'scout-feature' }],
    },
    customization: {
      name: 'Shadow Wolf', appearance: 'Silver coat', notes: 'Protect the pack.',
      attackDescription: 'Silver claws',
    },
  });
  input.composition!.componentTemplateIds[0] = 'mutated';
  input.customization.name = 'mutated';
  assert.equal(normalized?.composition?.componentTemplateIds[0], 'form:scout');
  assert.equal(normalized?.customization.name, 'Shadow Wolf');

  const stored = { ...normalized, id: 'alternate-form:1' } as CharacterAlternateFormCustomForm;
  assert.equal(isStoredAlternateFormCustomFormValid(stored), true);
  const portrait = { mimeType: 'image/webp', dataUrl: 'data:image/webp;base64,YQ==', updatedAt: '2026-11-12T00:00:00.000Z' };
  assert.equal(isStoredAlternateFormCustomFormValid({ ...stored, portrait }), true);
  assert.equal(isStoredAlternateFormCustomFormValid({ ...stored, portrait: { ...portrait, updatedAt: 0 } }), false);
  assert.equal(isStoredAlternateFormCustomFormValid({ ...stored, portrait: { ...portrait, updatedAt: '' } }), false);
  assert.equal(isStoredAlternateFormCustomFormValid({ ...stored, portrait: { ...portrait, mimeType: 'image/WEBP' } }), false);

  assert.equal(isStoredAlternateFormCustomFormValid({ ...stored, id: ' ' }), false);
  assert.equal(isStoredAlternateFormCustomFormValid({ ...stored, templateId: ' form:hybrid ' }), false);
});

test('saved-form normalization rejects missing templates, duplicate selections, copied mechanics, and open cosmetics', () => {
  const valid = customForm();
  const invalid: unknown[] = [
    null,
    { ...valid, templateId: '' },
    { ...valid, composition: undefined },
    { ...valid, composition: { ...valid.composition, componentTemplateIds: ['form:scout', 'form:scout'] } },
    { ...valid, composition: { ...valid.composition, advantageIds: [7] } },
    { ...valid, composition: { ...valid.composition, featureSelections: [{ componentTemplateId: '', featureId: 'scout-feature' }] } },
    { ...valid, composition: { ...valid.composition, featureSelections: [
      { componentTemplateId: 'form:scout', featureId: 'scout-feature' },
      { componentTemplateId: 'form:scout', featureId: 'scout-feature' },
    ] } },
    { ...valid, composition: { ...valid.composition, featureIds: ['scout-feature'], featureSelections: undefined } },
    { ...valid, customization: { ...valid.customization, name: 7 } },
    { ...valid, customization: { ...valid.customization, tier: 4 } },
    { ...valid, tier: 4 },
    { ...valid, enhancements: [] },
    { ...valid, additionalActivationCosts: [] },
    { ...valid, extra: true },
  ];
  for (const input of invalid) assert.equal(normalizeAlternateFormCustomFormInput(input), null);
});

test('template selections create closed unsaved forms without copied pack mechanics', () => {
  assert.deepEqual(createCustomFormFromTemplateSelection({
    templateId: ' form:evolved ',
    componentTemplateIds: ['form:scout'],
    advantageIds: [],
    featureSelections: [],
  }), {
    templateId: 'form:evolved',
    composition: {
      componentTemplateIds: ['form:scout'], advantageIds: [], featureSelections: [],
    },
    customization: {},
  });
  assert.deepEqual(createCustomFormFromTemplateSelection({ templateId: 'form:scout' }), {
    templateId: 'form:scout', composition: null, customization: {},
  });
  assert.equal(createCustomFormFromTemplateSelection({
    templateId: 'form:evolved', componentTemplateIds: ['form:scout', 'form:scout'],
  }), null);
});
