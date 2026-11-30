import test from 'node:test';
import assert from 'node:assert/strict';

import { APP_VIEWS, DEFAULT_VIEW_ID } from '../../../src/app/views.ts';

test('application view catalog has stable unique ids and the Settings default', () => {
  assert.equal(DEFAULT_VIEW_ID, 'settings');
  assert.equal(APP_VIEWS[0]?.id, DEFAULT_VIEW_ID);
  assert.equal(new Set(APP_VIEWS.map((view) => view.id)).size, APP_VIEWS.length);
  assert.ok(APP_VIEWS.every((view) => view.label && view.title && view.description));
});
