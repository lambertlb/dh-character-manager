import mitt from 'mitt';

import type { AppEventBus, AppEvents } from '../types';
import type { EventType } from 'mitt';

/**
 * Small internal event bus wrapper for manager-to-manager coordination.
 *
 * Keep event names scoped by owner and prefer payloads that describe what
 * changed instead of leaking direct mutable references.
 */
export function createAppEventBus(): AppEventBus {
  const emitter = mitt<AppEvents & Record<EventType, unknown>>();

  return {
    on: (type, handler) => {
      emitter.on(type, handler);
    },
    off: (type, handler) => {
      emitter.off(type, handler);
    },
    publishPackChanged: (event) => {
      emitter.emit('pack:changed', event);
    },
    publishSrdMarkdownChanged:(state)=>{emitter.emit('pack:srd-markdown-changed',state);},
    publishCharacterChanged: (event) => {
      emitter.emit('character:changed', event);
    },
    publishDerivedDataRequestsChanged: (event) => {
      emitter.emit('derived-data:requests-changed', event);
    },
    publishDerivedDataContributionsChanged: (event) => {
      emitter.emit('derived-data:contributions-changed', event);
    },
    publishDerivedScalarValuesChanged: (event) => {
      emitter.emit('derived-data:values-changed', event);
    },
    publishLevelingSelectionChanged: (event) => {
      emitter.emit('leveling:selection-changed', event);
    },
    publishRestCompleted: (event) => {
      emitter.emit('runtime-rest:completed', event);
    },
    publishExperienceCreated: (event) => {
      emitter.emit('experiences:created', event);
    },
  };
}
