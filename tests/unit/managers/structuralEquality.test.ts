import test from 'node:test';
import assert from 'node:assert/strict';

import { stableStructuralEqual } from '../../../src/app/managers/structuralEquality.ts';

test('stableStructuralEqual ignores object key order but preserves array order and scalar differences', () => {
  assert.equal(stableStructuralEqual({ b: 2, a: { d: 4, c: 3 } }, { a: { c: 3, d: 4 }, b: 2 }), true);
  assert.equal(stableStructuralEqual([1, 2], [2, 1]), false);
  assert.equal(stableStructuralEqual(null, null), true);
  assert.equal(stableStructuralEqual({ value: 1 }, { value: 2 }), false);
});
