import test from 'node:test';
import assert from 'node:assert/strict';

import { createAppEventBus } from '../../../src/app/events/createAppEventBus.ts';

test('app event bus publishes every named owner event and supports unsubscription', () => {
  const bus = createAppEventBus();
  const received: string[] = [];
  const handlers = {
    pack: () => received.push('pack'),
    character: () => received.push('character'),
    requests: () => received.push('requests'),
    contributions: () => received.push('contributions'),
    values: () => received.push('values'),
    leveling: () => received.push('leveling'),
    rest: () => received.push('rest'),
  };
  bus.on('pack:changed', handlers.pack);
  bus.on('character:changed', handlers.character);
  bus.on('derived-data:requests-changed', handlers.requests);
  bus.on('derived-data:contributions-changed', handlers.contributions);
  bus.on('derived-data:values-changed', handlers.values);
  bus.on('leveling:selection-changed', handlers.leveling);
  bus.on('runtime-rest:completed', handlers.rest);
  bus.publishPackChanged({} as never);
  bus.publishCharacterChanged({} as never);
  bus.publishDerivedDataRequestsChanged({} as never);
  bus.publishDerivedDataContributionsChanged({} as never);
  bus.publishDerivedScalarValuesChanged({} as never);
  bus.publishLevelingSelectionChanged({} as never);
  bus.publishRestCompleted({ profileId: 'primary', kind: 'short' });
  assert.deepEqual(received, ['pack', 'character', 'requests', 'contributions', 'values', 'leveling', 'rest']);
  bus.off('pack:changed', handlers.pack);
  bus.publishPackChanged({} as never);
  assert.equal(received.length, 7);
});

test('SRD reference notifications contain only canonical availability and support off',()=>{
  const bus=createAppEventBus(),received:unknown[]=[];
  const listener=(state:{readonly sourceId:string|null})=>received.push(state);
  bus.on('pack:srd-markdown-changed',listener);
  bus.publishSrdMarkdownChanged({sourceId:'rules'});bus.publishSrdMarkdownChanged({sourceId:null});
  bus.off('pack:srd-markdown-changed',listener);bus.publishSrdMarkdownChanged({sourceId:'ignored'});
  assert.deepEqual(received,[{sourceId:'rules'},{sourceId:null}]);
});
