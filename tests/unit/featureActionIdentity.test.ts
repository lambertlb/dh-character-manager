import test from 'node:test';
import assert from 'node:assert/strict';

import { createSubsystemTrainingSourceId } from '../../src/app/featureActionIdentity.ts';

test('subsystem training identity encodes every exact identity segment deterministically', () => {
  const identity = { profileId: 'profile:a', moduleId: 'module/b', optionId: 'option c', boxId: 'box:1' };
  assert.equal(
    createSubsystemTrainingSourceId(identity),
    'selection:profile%3Aa:module%2Fb:option%20c:box%3A1',
  );
  assert.equal(createSubsystemTrainingSourceId(identity), createSubsystemTrainingSourceId({ ...identity }));
});
