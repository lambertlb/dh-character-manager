import test from 'node:test';
import assert from 'node:assert/strict';

import {
  getSelectedClassBackgroundPrompts,
  getSelectedBackgroundPrompts,
  readHeritagePackReadModel,
  getSelectedClassConnectionPrompts,
  getSelectedClassName,
  readClassPackReadModel,
} from '../../../src/app/packReadModels.ts';
import { readRuntimePack } from '../../support/testSupport.ts';

test('selected class helpers read prompt metadata directly from the canonical pack model', () => {
  const model = readClassPackReadModel(readRuntimePack());
  assert.equal(getSelectedClassName(model, 'bard'), 'Bard');
  assert.equal(getSelectedClassName(model, null), null);
  assert.deepEqual(getSelectedClassBackgroundPrompts(model, 'bard').map((entry) => entry.id), [
    'bard-background-question-1', 'bard-background-question-2', 'bard-background-question-3',
  ]);
  assert.deepEqual(getSelectedClassConnectionPrompts(model, 'bard').map((entry) => entry.id), [
    'bard-connection-question-1', 'bard-connection-question-2', 'bard-connection-question-3',
  ]);
  assert.equal(
    model.classes.find((entry) => entry.id === 'bard')?.subclasses.find((entry) => entry.id === 'troubadour')?.spellcastTraitId,
    'presence',
  );
  assert.equal(
    model.classes.find((entry) => entry.id === 'guardian')?.subclasses.find((entry) => entry.id === 'stalwart')?.spellcastTraitId,
    undefined,
  );
  assert.deepEqual(getSelectedClassBackgroundPrompts(model, 'missing'), []);
  assert.deepEqual(getSelectedClassConnectionPrompts(model, null), []);
});


test('background prompt aggregation adds only selected Transformation and keeps stable prompt ids', () => {
  const classes = readClassPackReadModel(null);
  const heritage = readHeritagePackReadModel({ transformations: [{ id: 'ghost', name: 'Ghost', features: [], questions: [{ id: 'ghost-question', prompt: 'What remains?' }] }] });
  assert.deepEqual(getSelectedBackgroundPrompts(classes, undefined, heritage, 'ghost'), [{ id: 'ghost-question', text: 'What remains?', sourceLabel: 'Transformation: Ghost' }]);
  assert.deepEqual(getSelectedBackgroundPrompts(classes, undefined, heritage, null), []);
  assert.deepEqual(getSelectedBackgroundPrompts(classes, undefined, heritage, 'unknown'), []);
});
