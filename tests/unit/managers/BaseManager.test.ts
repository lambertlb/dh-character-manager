import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BaseManager,
  CharacterSliceManager,
  isRecord,
  readOptionalString,
  readStringArray,
  uniqueStrings,
} from '../../../src/app/managers/BaseManager.ts';
import type { AppEventBus, AppEvents, CharacterState } from '../../../src/app/types.ts';
import { MemoryLocalStorage, installWindow } from '../../support/testSupport.ts';

class HarnessManager extends BaseManager {
  events: Array<keyof AppEvents> = [];

  constructor(eventBus?: AppEventBus | null) { super({ eventBus }); }
  clone<T>(value: T): T { return this.cloneData(value); }
  equal(left: unknown, right: unknown): boolean { return this.structuralEqual(left, right); }
  read<T>(key: string, parse: (value: unknown) => T, remove = false): T | null {
    return this.readJsonCache(key, parse, remove ? { onInvalidCache: 'remove' } : {});
  }
  persist(key: string, value: unknown): void { this.persistJsonCache(key, value); }
  readStrict(key:string):unknown {return this.readJsonCache(key,value=>value,{onInvalidCache:'throw'});}
  persistRequired(key:string,value:unknown):void {this.persistJsonCache(key,value,{requireStorage:true});}
  schema(value: unknown): 1 { return this.readStoredCacheSchemaVersion(value, 1, 'bad schema'); }
  timestamp(value: unknown): string { return this.readStoredCacheTimestamp(value, 'bad timestamp'); }
  commit<T>(value: T): T {
    return this.commitCharacterState(value, (next) => ({ document: { next } } as unknown as CharacterState),
      (state) => (state.document as unknown as { next: T }).next);
  }
  commitFor<T>(value: T): T {
    const owner = { replace: (next: T) => ({ document: { next } } as unknown as CharacterState) };
    return this.commitCharacterManagerState(owner, value, (manager, next) => manager.replace(next),
      (state) => (state.document as unknown as { next: T }).next);
  }
  commitPair<T>(left: T, right: T): [T, T] {
    const owner = { replace: (a: T, b: T) => ({ document: { pair: [a, b] } } as unknown as CharacterState) };
    return this.commitCharacterManagerStates(owner, left, right, (manager, a, b) => manager.replace(a, b),
      (state) => (state.document as unknown as { pair: [T, T] }).pair);
  }
  protected override onPackChanged(): void { this.events.push('pack:changed'); }
  protected override onCharacterChanged(): void { this.events.push('character:changed'); }
  protected override onDerivedDataRequestsChanged(): void { this.events.push('derived-data:requests-changed'); }
  protected override onDerivedDataContributionsChanged(): void { this.events.push('derived-data:contributions-changed'); }
  protected override onLevelingSelectionChanged(): void { this.events.push('leveling:selection-changed'); }
  protected override onRestCompleted(): void { this.events.push('runtime-rest:completed'); }
}

function eventBusHarness(): { bus: AppEventBus; handlers: Map<string, Array<(value: unknown) => void>> } {
  const handlers = new Map<string, Array<(value: unknown) => void>>();
  const bus = {
    on: (type: string, handler: (value: unknown) => void) => handlers.set(type, [...(handlers.get(type) ?? []), handler]),
    off: () => undefined,
  } as unknown as AppEventBus;
  return { bus, handlers };
}

test('BaseManager parsing helpers preserve their narrow canonical behavior', () => {
  assert.equal(isRecord({}), true);
  assert.equal(isRecord([]), false);
  assert.equal(readOptionalString(' value '), 'value');
  assert.equal(readOptionalString(' '), null);
  assert.deepEqual(readStringArray(['a', 1, 'b']), ['a', 'b']);
  assert.deepEqual(readStringArray(null), []);
  assert.deepEqual(uniqueStrings(['a', 'b', 'a']), ['a', 'b']);
});

test('BaseManager registers every standard lifecycle event and dispatches to child hooks', () => {
  const { bus, handlers } = eventBusHarness();
  const manager = new HarnessManager(bus);
  for (const [name, callbacks] of handlers) callbacks.forEach((callback) => callback({}));
  assert.deepEqual(manager.events, [
    'pack:changed', 'character:changed', 'derived-data:requests-changed',
    'derived-data:contributions-changed', 'leveling:selection-changed',
    'runtime-rest:completed',
  ]);
  assert.doesNotThrow(() => new HarnessManager(null));
  class DefaultLifecycleManager extends BaseManager { constructor(eventBus: AppEventBus) { super({ eventBus }); } }
  const defaults = eventBusHarness();
  new DefaultLifecycleManager(defaults.bus);
  for (const callbacks of defaults.handlers.values()) callbacks.forEach((callback) => callback({}));
});

test('BaseManager cache helpers handle absent storage, valid data, invalid data, and schema metadata', () => {
  const manager = new HarnessManager();
  assert.equal(manager.read('missing', (value) => value), null);
  manager.persist('ignored', { value: 1 });

  const localStorage = new MemoryLocalStorage();
  const { restore } = installWindow(localStorage);
  try {
    manager.persist('valid', { value: 1 });
    assert.deepEqual(manager.read('valid', (value) => value), { value: 1 });
    assert.equal(manager.read('missing', (value) => value), null);
    localStorage.setItem('invalid', '{');
    assert.equal(manager.read('invalid', (value) => value, true), null);
    assert.equal(localStorage.getItem('invalid'), null);
    localStorage.setItem('retained-invalid', '{');
    assert.equal(manager.read('retained-invalid', (value) => value), null);
    assert.notEqual(localStorage.getItem('retained-invalid'), null);
    assert.equal(manager.schema(1), 1);
    assert.throws(() => manager.schema(2), /bad schema/);
    assert.equal(manager.timestamp('now'), 'now');
    assert.throws(() => manager.timestamp(' '), /bad timestamp/);
  } finally {
    restore();
  }
});

test('BaseManager commit helpers clone inputs and return owner-selected committed values', () => {
  const manager = new HarnessManager();
  const input = { nested: { value: 1 } };
  const cloned = manager.clone(input);
  cloned.nested.value = 2;
  assert.equal(input.nested.value, 1);
  assert.equal(manager.equal({ b: 2, a: 1 }, { a: 1, b: 2 }), true);
  assert.deepEqual(manager.commit(input), input);
  assert.deepEqual(manager.commitFor(input), input);
  assert.deepEqual(manager.commitPair(input, input), [input, input]);
});

test('BaseManager provides one generic completion default and derives the boolean from child requirement ids', () => {
  const complete = new HarnessManager();
  assert.deepEqual(complete.missingRequirementIds, []);
  assert.equal(complete.hasMissingInformation, false);

  class IncompleteHarness extends HarnessManager {
    override get missingRequirementIds() {
      return ['traits.starting-spread'] as const;
    }
  }

  const incomplete = new IncompleteHarness();
  assert.deepEqual(incomplete.missingRequirementIds, ['traits.starting-spread']);
  assert.equal(incomplete.hasMissingInformation, true);
});

class SliceHarness extends CharacterSliceManager<{ value: number }, {
  getSnapshot(): CharacterState;
  replace(next: { value: number }): CharacterState;
}> {
  commits = 0;
  constructor(owner: { getSnapshot(): CharacterState; replace(next: { value: number }): CharacterState }) {
    super(owner, (manager, next) => manager.replace(next),
      (state) => (state.document as unknown as { slice: { value: number } }).slice);
  }
  read(): { value: number } { return this.cloneSlice(this.getCurrentSlice()); }
  set(next: { value: number }): { value: number } { return this.commitSliceValue(next); }
  setIfChanged(next: { value: number }): { value: number } { return this.commitSliceValueIfChanged(next); }
  update(value: number): { value: number } { return this.commitSlice((current) => ({ ...current, value })); }
  updateIfChanged(value: number): { value: number } { return this.commitSliceIfChanged((current) => ({ ...current, value })); }
  protected override afterSliceCommit(): void { this.commits += 1; }
}

class DefaultHookSliceHarness extends CharacterSliceManager<{ value: number }, {
  getSnapshot(): CharacterState;
  replace(next: { value: number }): CharacterState;
}> {
  constructor(owner: { getSnapshot(): CharacterState; replace(next: { value: number }): CharacterState }) {
    super(owner, (manager, next) => manager.replace(next),
      (state) => (state.document as unknown as { slice: { value: number } }).slice);
  }
  set(next: { value: number }): { value: number } { return this.commitSliceValue(next); }
}

test('CharacterSliceManager owns defensive reads, commits, structural no-ops, and post-commit hooks', () => {
  let slice = { value: 1 };
  let writes = 0;
  const owner = {
    getSnapshot: () => ({ document: { slice: structuredClone(slice) } } as unknown as CharacterState),
    replace: (next: { value: number }) => {
      writes += 1;
      slice = structuredClone(next);
      return owner.getSnapshot();
    },
  };
  const manager = new SliceHarness(owner);
  const read = manager.read();
  read.value = 8;
  assert.equal(manager.read().value, 1);
  assert.deepEqual(manager.set({ value: 2 }), { value: 2 });
  assert.deepEqual(manager.setIfChanged({ value: 2 }), { value: 2 });
  assert.deepEqual(manager.update(3), { value: 3 });
  assert.deepEqual(manager.updateIfChanged(3), { value: 3 });
  assert.deepEqual(manager.setIfChanged({ value: 4 }), { value: 4 });
  assert.equal(writes, 3);
  assert.equal(manager.commits, 3);
  assert.deepEqual(new DefaultHookSliceHarness(owner).set({ value: 5 }), { value: 5 });
});


test('cache strict reads preserve unreadable bytes and required writes never claim absent storage',()=>{
 const {localStorage,restore}=installWindow();
 try{
  const manager=new HarnessManager();localStorage.setItem('broken','{not JSON');
  assert.throws(()=>manager.readStrict('broken'));
  assert.equal(localStorage.getItem('broken'),'{not JSON');
  manager.persistRequired('valid',{ready:true});assert.deepEqual(manager.readStrict('valid'),{ready:true});
 }finally{restore();}
 const prior=Object.getOwnPropertyDescriptor(globalThis,'window');
 try{
  Object.defineProperty(globalThis,'window',{configurable:true,value:undefined});
  const manager=new HarnessManager();assert.throws(()=>manager.persistRequired('valid',{}),/storage/i);
  assert.doesNotThrow(()=>manager.persist('legacy',{}));
 }finally{if(prior)Object.defineProperty(globalThis,'window',prior);else Reflect.deleteProperty(globalThis,'window');}
});

test('strict cache reads distinguish absent null from present empty or whitespace bytes',()=>{
 const {localStorage,restore}=installWindow();
 try{
  const owner=new HarnessManager();assert.equal(owner.readStrict('absent'),null);
  for(const bytes of ['', '   ']){
   localStorage.setItem('present',bytes);assert.throws(()=>owner.readStrict('present'));
   assert.equal(localStorage.getItem('present'),bytes);
  }
 }finally{restore();}
});
