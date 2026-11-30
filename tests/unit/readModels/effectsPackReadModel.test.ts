import { assert, test } from '../../support/testSupport.ts';
import { readEffectsPackReadModel } from '../../../src/app/packReadModels.ts';

test('runtime effects pack read model preserves condition enhancement metadata for the effects owner', () => {
  const readModel = readEffectsPackReadModel({
    conditions: [{
      id: 'blinded',
      name: 'Blinded',
      text: 'You cannot see.',
      enhancements: [{
        id: 'blinded-effect',
        duration: { kind: 'persistent' },
        effects: [{
          type: 'capability',
          capability: 'see',
          availability: 'disabled',
        }],
      }],
    }],
  });

  assert.deepEqual(readModel.conditions, [{
    id: 'blinded',
    name: 'Blinded',
    text: 'You cannot see.',
    enhancements: [{
      id: 'blinded-effect',
      duration: { kind: 'persistent' },
      effects: [{
        type: 'capability',
        capability: 'see',
        availability: 'disabled',
      }],
    }],
  }]);
});
