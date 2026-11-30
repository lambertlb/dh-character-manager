import test from 'node:test';
import assert from 'node:assert/strict';

import { PackManager } from '../../../src/app/managers/PackManager.ts';
import type { AppEventBus, IPackManager, PackState } from '../../../src/app/types.ts';
import { MemoryLocalStorage, installWindow } from '../../support/testSupport.ts';

const PACK = {
  meta: { id: 'core', name: 'Core Pack', version: '1.0.0', description: 'Rules' },
  classes: [], subclasses: [], ancestries: [], communities: [], traits: [],
  weapons: [], armors: [], items: [], domains: [], domainCards: [], conditions: [],
  advancement: { tiers: [] },
};

function packFile(content = JSON.stringify(PACK), name = 'core.pack.json'): File {
  return { name, size: content.length, lastModified: 123, text: async () => content } as File;
}

function createHarness(): { manager: IPackManager; events: PackState[] } {
  const events: PackState[] = [];
  const eventBus = { publishPackChanged: (event: PackState) => events.push(structuredClone(event)) } as unknown as AppEventBus;
  return { manager: new PackManager({ eventBus }), events };
}

test('PackManager begins neutral and every public read-model query remains typed and side-effect free', () => {
  const {restore}=installWindow();
  try {
  const { manager, events } = createHarness();
  assert.equal(manager.isPackLoaded(), false);
  assert.equal(manager.getSnapshot().status, 'idle');
  assert.deepEqual(manager.getClassPackReadModel().classes, []);
  assert.deepEqual(manager.getHeritagePackReadModel().ancestries, []);
  assert.ok(Array.isArray(manager.getTraitsPackReadModel().traits));
  assert.ok(Array.isArray(manager.getLevelingPackReadModel().tiers));
  assert.ok(Array.isArray(manager.getEquipmentPackReadModel().primaryWeapons));
  assert.ok(Array.isArray(manager.getCardsPackReadModel().availableCards));
  assert.ok(Array.isArray(manager.getClassFeatureProfileSetupPackReadModel().setupStates));
  assert.ok(Array.isArray(manager.getCustomContentPackReadModel().equipment.items));
  assert.ok(Array.isArray(manager.getExperiencesPackReadModel().modifierOptions));
  assert.ok(Array.isArray(manager.getEffectsPackReadModel().conditions));
  assert.equal(manager.getEnhancementProvenanceReadModel({
    id: 'missing', sourceKind: 'manual', sourceId: 'missing', profileId: 'primary',
    target: 'combat.evasion', operation: 'add', amount: { kind: 'fixed', value: 1 }, duration: 'until_removed',
  }), null);
  assert.deepEqual(manager.getClassFeatureModulePackReadModel(
    {
      primary: { slot: 'primary', source: 'base' },
      secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
    },
    { ownedDomainCardIds: [], ownedSubclassCardIds: [] },
  ).modules, []);
  assert.deepEqual(events, []);
  }finally{restore();}
});



test('PackManager exposes current runtime modules without state or event side effects', async () => {
  const { restore } = installWindow();
  try {
    const f=compiledHarness(),manager=f.create(),events=f.events;
    const runtimePack = {
      ...PACK,
      classFeatures: [{ id: 'feature-alpha', classId: 'class-alpha' }],
      externalRulesSections: [{
        id: 'alpha-reference',
        kind: 'rulesReference',
        name: 'Alpha Reference',
        text: 'Reference text.',
        sourceLink: {
          sourceKind: 'classFeature',
          sourceId: 'feature-alpha',
          referenceText: 'see Alpha',
          externalSectionId: 'alpha-reference',
        },
      }],
    };
    f.result({kind:'verified',model:runtimePack,modelJson:JSON.stringify(runtimePack)});await manager.acceptCompiledPack({candidate:runtimePack,selection:{},documents:[]});
    const eventCount = events.length;

    assert.deepEqual(manager.getClassFeatureModulePackReadModel(
      {
        primary: { slot: 'primary', source: 'base', classId: 'class-alpha' },
        secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
      },
      { ownedDomainCardIds: [], ownedSubclassCardIds: [] },
    ).modules.map((module) => module.id), ['alpha-reference']);
    assert.equal(events.length, eventCount);
  } finally {
    restore();
  }
});







// Compiled candidates enter only through the owning public import boundary.
function compiledHarness() {
  const events:PackState[]=[];
  const model={...PACK,meta:{...PACK.meta,compatibility:{minAppVersion:'1'}},classFeatures:[],externalRulesSections:[],cards:[],transformations:[]};
  let verification:import('../../../src/compiler/contracts/browser').CompilerCandidateVerificationResult={
    kind:'verified',model,modelJson:JSON.stringify(model),
  };
  let gate:(()=>Promise<void>)|undefined;
  const calls:unknown[]=[];
  const reference={sourceId:'1'.repeat(32),markdown:'# Exact rules 😀\n'};
  const referenceEvents:unknown[]=[];
  let references:readonly typeof reference[]=[];
  let origin={kind:'web' as const,sources:[{id:reference.sourceId,url:'https://example.test/rules-1.pdf',finalUrl:'https://example.test/rules-1.pdf',format:'daggerheart-rules-v2' as const,pdfSha256:'b'.repeat(64),markdownSha256:'c'.repeat(64)}]};
  const verifier:import('../../../src/compiler/contracts/browser').CompilerCandidateVerifier={
    identity:{schemaVersion:1,sha256:'a'.repeat(64)},
    async verify(value,signal){calls.push([value,signal]);await gate?.();return verification.kind==='verified'?{...verification,origin,references}:verification;},
    async decode(value,signal){calls.push([value,signal]);await gate?.();return verification;},
    async decodeSnapshot(value,signal){calls.push([value,signal]);await gate?.();return verification.kind==='verified'?{...verification,origin:{kind:'legacy',priorIdentity:null}}:verification;},
    async encodeSnapshot(value,sourceOrigin,signal){if(signal?.aborted)return {kind:'cancelled'};return {kind:'encoded',snapshot:{schemaVersion:2,policy:{schemaVersion:1,sha256:'a'.repeat(64)},origin:sourceOrigin,modelJson:JSON.stringify(value),modelSha256:'e'.repeat(64)}};},
  };
  const create=()=>new PackManager({eventBus:{publishPackChanged:(state:PackState)=>events.push(structuredClone(state)),publishSrdMarkdownChanged:(state:unknown)=>referenceEvents.push(state)} as unknown as AppEventBus,compiledVerifier:verifier});
  return {model,events,calls,create,verifier,reference,referenceEvents,origin:()=>origin,
    references(value:readonly typeof reference[]){references=value;origin={kind:'web',sources:value.map((entry,index)=>({id:entry.sourceId,url:`https://example.test/rules-${index+1}.pdf`,finalUrl:`https://example.test/rules-${index+1}.pdf`,format:'daggerheart-rules-v2',pdfSha256:'b'.repeat(64),markdownSha256:'c'.repeat(64)}))};},
    result:(value:typeof verification)=>{verification=value;},wait:(value:()=>Promise<void>)=>{gate=value;}};
}

test('PackManager verifies compiled input, privately caches once, emits one ready and no-ops identical acceptance',async()=>{
  const {localStorage,restore}=installWindow();
  try {
    const f=compiledHarness(),manager=f.create();const candidate=structuredClone(f.model);
    const accepted=await manager.acceptCompiledPack({selection:{},documents:[],candidate});
    assert.equal(accepted.kind,'accepted');
    if(accepted.kind==='accepted'){assert.equal(accepted.changed,true);assert.equal(accepted.pack.source.kind,'compiled');}
    assert.equal(f.calls.length,1);assert.equal(f.events.length,1);assert.equal(f.events[0].status,'ready');
    assert.equal(manager.getSnapshot().importedFile,null);
    assert.ok(Object.isFrozen(manager.getSnapshot().activePackData));
    assert.equal(Object.isFrozen(candidate.meta),false);
    const stored=localStorage.getItem('dhcm.active-pack-cache');
    const again=await manager.acceptCompiledPack({selection:{},documents:[],candidate});
    assert.equal(again.kind,'accepted');if(again.kind==='accepted')assert.equal(again.changed,false);
    assert.equal(localStorage.getItem('dhcm.active-pack-cache'),stored);assert.equal(f.events.length,1);
    await manager.initialize();await manager.initialize();assert.equal(f.events.length,1);
  } finally {restore();}
});

test('PackManager compiled verification rejection, error, cancel and missing verifier leave prior import untouched',async()=>{
  const {localStorage,restore}=installWindow();
  try {
    const f=compiledHarness(),manager=f.create();await manager.acceptCompiledPack({candidate:f.model,selection:{},documents:[]});
    const before=manager.getSnapshot(),stored=localStorage.getItem('dhcm.active-pack-cache'),events=f.events.length;
    for(const reason of ['malformed','verification'] as const){
      f.result({kind:'rejected',reason});const result=await manager.acceptCompiledPack({selection:{},documents:[],candidate:{}});assert.equal(result.kind,'rejected');if(result.kind==='rejected'){assert.equal(result.reason,reason);assert.ok(result.message);}
    }
    f.result({kind:'cancelled'});assert.deepEqual(await manager.acceptCompiledPack({selection:{},documents:[],candidate:{}}),{kind:'cancelled'});
    const abort=new AbortController();abort.abort();assert.deepEqual(await manager.acceptCompiledPack({selection:{},documents:[],candidate:{},signal:abort.signal}),{kind:'cancelled'});
    assert.deepEqual(manager.getSnapshot(),before);assert.equal(localStorage.getItem('dhcm.active-pack-cache'),stored);assert.equal(f.events.length,events);
    const plain=createHarness().manager;await plain.initialize();const unavailable=await plain.acceptCompiledPack({selection:{},documents:[],candidate:f.model});
    assert.equal(unavailable.kind,'rejected');if(unavailable.kind==='rejected')assert.equal(unavailable.reason,'verification-unavailable');
  } finally {restore();}
});

test('PackManager compiled cache stays private until idempotent initialization verifies without rewriting bytes',async()=>{
  const {localStorage,restore}=installWindow();
  try {
    const f=compiledHarness();await f.create().acceptCompiledPack({selection:{},documents:[],candidate:f.model});const bytes=localStorage.getItem('dhcm.active-pack-cache');
    f.events.length=0;f.calls.length=0;const manager=f.create();
    assert.equal(manager.getSnapshot().status,'loading');assert.equal(manager.getSnapshot().activePackData,null);assert.equal(manager.isPackLoaded(),false);
    await Promise.all([manager.initialize(),manager.initialize()]);
    assert.equal(f.calls.length,1);assert.equal(f.events.length,1);assert.equal(manager.isPackLoaded(),true);
    assert.equal(localStorage.getItem('dhcm.active-pack-cache'),bytes);
    assert.equal(manager.getSnapshot().activePack?.source.kind,'compiled');
  } finally {restore();}
});

test('PackManager rejects concurrent accept and cancelled late verification preserves prior state',async()=>{
  const {localStorage,restore}=installWindow();
  try {
    const f=compiledHarness(),manager=f.create();let resolve!:()=>void;
    f.wait(()=>new Promise<void>(done=>{resolve=done;}));
    const abort=new AbortController();const pending=manager.acceptCompiledPack({selection:{},documents:[],candidate:f.model,signal:abort.signal});
    const busy=await manager.acceptCompiledPack({selection:{},documents:[],candidate:f.model});assert.equal(busy.kind,'rejected');if(busy.kind==='rejected')assert.equal(busy.reason,'busy');
    const before=manager.getSnapshot(),stored=localStorage.getItem('dhcm.active-pack-cache');abort.abort();
    resolve();assert.deepEqual(await pending,{kind:'cancelled'});assert.deepEqual(manager.getSnapshot(),before);assert.equal(localStorage.getItem('dhcm.active-pack-cache'),stored);
  } finally {restore();}
});

test('PackManager compiled persistence failure including unavailable storage preserves prior state',async()=>{
  class FaultStorage extends MemoryLocalStorage {
    fail=false;
    override setItem(key:string,value:string){if(this.fail)throw Error('quota exceeded');super.setItem(key,value);}
  }
  const storage=new FaultStorage(),{restore}=installWindow(storage);
  try {
    const f=compiledHarness(),manager=f.create();await manager.acceptCompiledPack({candidate:f.model,selection:{},documents:[]});
    const before=manager.getSnapshot(),bytes=storage.getItem('dhcm.active-pack-cache'),count=f.events.length;
    f.result({kind:'verified',model:{...f.model,meta:{...f.model.meta,name:'Changed'}},modelJson:'changed'});storage.fail=true;const failed=await manager.acceptCompiledPack({selection:{},documents:[],candidate:f.model});
    assert.equal(failed.kind,'rejected');if(failed.kind==='rejected')assert.equal(failed.reason,'persistence');
    assert.deepEqual(manager.getSnapshot(),before);assert.equal(storage.getItem('dhcm.active-pack-cache'),bytes);assert.equal(f.events.length,count);
  } finally {restore();}
  const previous=Object.getOwnPropertyDescriptor(globalThis,'window');
  try {
    Object.defineProperty(globalThis,'window',{configurable:true,value:undefined});
    const f=compiledHarness(),manager=f.create();const before=manager.getSnapshot();const result=await manager.acceptCompiledPack({selection:{},documents:[],candidate:f.model});assert.equal(result.kind,'rejected');if(result.kind==='rejected')assert.equal(result.reason,'persistence');assert.deepEqual(manager.getSnapshot(),before);
  } finally {if(previous)Object.defineProperty(globalThis,'window',previous);else Reflect.deleteProperty(globalThis,'window');}
});

test('PackManager recomputes a compiled cache summary, rejects invalid restore and preserves unavailable-verifier cache',async()=>{
  const {localStorage,restore}=installWindow();
  try {
    const f=compiledHarness();await f.create().acceptCompiledPack({selection:{},documents:[],candidate:f.model});
    const original=localStorage.getItem('dhcm.active-pack-cache')!;
    const forged=JSON.parse(original);forged.activePack.name='Untrusted summary';forged.activePack.counts={classes:999};
    localStorage.setItem('dhcm.active-pack-cache',JSON.stringify(forged));
    const valid=f.create();await valid.initialize();assert.equal(valid.getSnapshot().activePack?.name,f.model.meta.name);assert.equal(valid.getSnapshot().activePack?.counts.classes,0);
    assert.equal(JSON.parse(localStorage.getItem('dhcm.active-pack-cache')!).activePack.name,'Untrusted summary');
    const unavailable=createHarness().manager;await unavailable.initialize();assert.equal(unavailable.getSnapshot().status,'error');assert.equal(unavailable.getSnapshot().activePackData,null);assert.ok(localStorage.getItem('dhcm.active-pack-cache'));
    f.result({kind:'rejected',reason:'verification'});const invalid=f.create();await invalid.initialize();
    assert.equal(invalid.getSnapshot().status,'error');assert.equal(invalid.isPackLoaded(),false);assert.notEqual(localStorage.getItem('dhcm.active-pack-cache'),null);
  } finally {restore();}
});

test('PackManager pending restoration is busy and a late invalid result preserves stored bytes',async()=>{
  const {localStorage,restore}=installWindow();
  try {
    const f=compiledHarness();await f.create().acceptCompiledPack({selection:{},documents:[],candidate:f.model});
    const manager=f.create();const before=await manager.acceptCompiledPack({selection:{},documents:[],candidate:f.model});
    assert.equal(before.kind,'rejected');if(before.kind==='rejected')assert.equal(before.reason,'busy');
    let release!:()=>void;f.wait(()=>new Promise<void>(done=>{release=done;}));
    const pending=manager.initialize();assert.equal((await manager.acceptCompiledPack({selection:{},documents:[],candidate:f.model})).kind,'rejected');
    const bytes=localStorage.getItem('dhcm.active-pack-cache');
    f.result({kind:'rejected',reason:'malformed'});release();await pending;
    assert.equal(manager.getSnapshot().status,'error');assert.equal(manager.isPackLoaded(),false);assert.equal(localStorage.getItem('dhcm.active-pack-cache'),bytes);
  } finally {restore();}
});

test('PackManager verification errors and abort during verification do not leak events or replace usable state',async()=>{
  const {restore}=installWindow();
  try {
    const f=compiledHarness(),manager=f.create();await manager.acceptCompiledPack({candidate:f.model,selection:{},documents:[]});const before=manager.getSnapshot(),count=f.events.length;
    f.wait(async()=>{throw Error('digest failed');});
    const failure=await manager.acceptCompiledPack({selection:{},documents:[],candidate:f.model});assert.equal(failure.kind,'rejected');if(failure.kind==='rejected')assert.equal(failure.reason,'verification-unavailable');
    const abort=new AbortController();f.wait(async()=>{abort.abort();});assert.deepEqual(await manager.acceptCompiledPack({selection:{},documents:[],candidate:f.model,signal:abort.signal}),{kind:'cancelled'});
    assert.deepEqual(manager.getSnapshot(),before);assert.equal(f.events.length,count);
  } finally {restore();}
});



test('PackManager compiled restoration catches verifier exceptions without exposing data or removing a possibly valid cache',async()=>{
  const {localStorage,restore}=installWindow();
  try {
    const f=compiledHarness();await f.create().acceptCompiledPack({selection:{},documents:[],candidate:f.model});const bytes=localStorage.getItem('dhcm.active-pack-cache');
    f.wait(async()=>{throw Error('digest unavailable');});const manager=f.create();await manager.initialize();
    assert.equal(manager.getSnapshot().status,'error');assert.equal(manager.getSnapshot().activePackData,null);assert.equal(localStorage.getItem('dhcm.active-pack-cache'),bytes);
  } finally {restore();}
});

test('PackManager cancelled restoration preserves cached bytes because cancellation is not invalid-content proof',async()=>{
  const {localStorage,restore}=installWindow();
  try {
    const f=compiledHarness();await f.create().acceptCompiledPack({selection:{},documents:[],candidate:f.model});const bytes=localStorage.getItem('dhcm.active-pack-cache');
    f.result({kind:'cancelled'});const manager=f.create();await manager.initialize();
    assert.equal(manager.getSnapshot().status,'error');assert.equal(manager.getSnapshot().activePackData,null);
    assert.equal(localStorage.getItem('dhcm.active-pack-cache'),bytes);
  }finally{restore();}
});

test('PackManager compiled commit remains accepted and restored ready when publication observers throw',async()=>{
  const {localStorage,restore}=installWindow();
  try {
    const f=compiledHarness();let calls=0;
    const create=()=>new PackManager({compiledVerifier:{...f.verifier,identity:{schemaVersion:1,sha256:'a'.repeat(64)},
      async verify(){return {kind:'verified',model:f.model,modelJson:JSON.stringify(f.model),origin:f.origin(),references:[]};},async decode(){throw Error('unused');}},
      eventBus:{publishPackChanged(){calls++;throw Error('observer failed');}} as unknown as AppEventBus});
    const manager=create();const result=await manager.acceptCompiledPack({selection:{},documents:[],candidate:f.model});
    assert.equal(result.kind,'accepted');assert.equal(manager.getSnapshot().status,'ready');assert.equal(calls,1);
    const bytes=localStorage.getItem('dhcm.active-pack-cache');
    const restored=create();await restored.initialize();assert.equal(restored.getSnapshot().status,'ready');
    assert.equal(restored.isPackLoaded(),true);assert.equal(localStorage.getItem('dhcm.active-pack-cache'),bytes);assert.equal(calls,2);
  }finally{restore();}
});




test('fresh acceptance forwards all unknown leaves and commits only independently derived model and web origin',async()=>{
  const {localStorage,restore}=installWindow();
  try{
    const f=compiledHarness(),owner=f.create();f.references([f.reference]);
    const candidate={untrusted:true},selection={untrusted:'selection'},documents={untrusted:'documents'};
    const result=await owner.acceptCompiledPack({candidate,selection,documents});assert.equal(result.kind,'accepted');
    assert.deepEqual(f.calls[0][0],{candidate,selection,documents});assert.deepEqual(owner.getSnapshot().activePackData,f.model);
    const cache=JSON.parse(localStorage.getItem('dhcm.active-pack-cache')!);assert.deepEqual(cache.compiled.origin,f.origin());
    assert.equal(JSON.stringify(cache).includes(f.reference.markdown),false);
    assert.deepEqual(owner.getSrdMarkdownReference(f.reference.sourceId),f.reference);
  }finally{restore();}
});

test('same-model verified rules reference SET publishes only targeted summaries and retains persisted model provenance',async()=>{
  const {localStorage,restore}=installWindow();
  try{
    const f=compiledHarness(),owner=f.create();await owner.acceptCompiledPack({selection:{},documents:[],candidate:f.model});
    const stored=localStorage.getItem('dhcm.active-pack-cache'),packEvents=f.events.length;
    const second={sourceId:'2'.repeat(32),markdown:'# Second rules\r\n'};f.references([f.reference,second]);
    const accepted=await owner.acceptCompiledPack({selection:{},documents:[],candidate:f.model});
    assert.equal(accepted.kind,'accepted');if(accepted.kind==='accepted')assert.equal(accepted.changed,false);
    assert.equal(localStorage.getItem('dhcm.active-pack-cache'),stored);assert.equal(f.events.length,packEvents);
    assert.deepEqual(owner.getSrdMarkdownState(),{documents:[{sourceId:f.reference.sourceId,name:'https://example.test/rules-1.pdf'},{sourceId:second.sourceId,name:'https://example.test/rules-2.pdf'}]});
    assert.deepEqual(owner.getSrdMarkdownReference(second.sourceId),second);assert.equal(owner.getSrdMarkdownReference('missing'),null);
    assert.ok(Object.isFrozen(owner.getSrdMarkdownState().documents));assert.equal(Object.isFrozen(second),false);
    await owner.acceptCompiledPack({selection:{},documents:[],candidate:f.model});assert.equal(f.referenceEvents.length,1);
    const next={...f.model,meta:{...f.model.meta,name:'Next verified model'}};f.result({kind:'verified',model:next,modelJson:JSON.stringify(next)});f.references([]);await owner.acceptCompiledPack({candidate:next,selection:{},documents:[]});assert.deepEqual(owner.getSrdMarkdownState(),{documents:[]});
    assert.equal(f.referenceEvents.length,2);assert.equal(f.events.length>packEvents,true);
  }finally{restore();}
});

test('reference set follows actual accepted data, and repeated restore is offline without transient source text',async()=>{
  const {restore}=installWindow();
  try{
    const f=compiledHarness(),owner=f.create();f.references([f.reference]);await owner.acceptCompiledPack({selection:{},documents:[],candidate:f.model});
    const restarted=f.create();await restarted.initialize();assert.deepEqual(restarted.getSrdMarkdownState(),{documents:[]});
    const other={...f.model,meta:{...f.model.meta,name:'Other verified model'}};f.result({kind:'verified',model:other,modelJson:JSON.stringify(other)});f.references([]);await owner.acceptCompiledPack({candidate:other,selection:{},documents:[]});f.result({kind:'verified',model:f.model,modelJson:JSON.stringify(f.model)});f.references([f.reference]);
    assert.equal(owner.getSrdMarkdownReference(f.reference.sourceId),null);
    const accepted=await owner.acceptCompiledPack({selection:{},documents:[],candidate:f.model});assert.equal(accepted.kind,'accepted');if(accepted.kind==='accepted')assert.equal(accepted.changed,true);
    assert.deepEqual(owner.getSrdMarkdownReference(f.reference.sourceId),f.reference);assert.deepEqual(owner.getSnapshot().activePackData,f.model);
  }finally{restore();}
});

test('failed verification, persistence, cancellation or supersession preserves the prior atomic model/reference set',async t=>{
  const {localStorage,restore}=installWindow();
  try{
    const f=compiledHarness(),owner=f.create();f.references([f.reference]);await owner.acceptCompiledPack({selection:{},documents:[],candidate:f.model});
    const original=owner.getSnapshot(),stored=localStorage.getItem('dhcm.active-pack-cache');
    f.result({kind:'rejected',reason:'malformed'});assert.equal((await owner.acceptCompiledPack({selection:{},documents:[],candidate:{}})).kind,'rejected');
    assert.deepEqual(owner.getSrdMarkdownReference(f.reference.sourceId),f.reference);
    const next={...f.model,meta:{...f.model.meta,name:'Next'}};f.result({kind:'verified',model:next,modelJson:JSON.stringify(next)});f.references([{sourceId:'2'.repeat(32),markdown:'Next rules'}]);
    const write=t.mock.method(localStorage,'setItem',()=>{throw Error('quota');});
    const persistence=await owner.acceptCompiledPack({selection:{},documents:[],candidate:next});assert.equal(persistence.kind,'rejected');if(persistence.kind==='rejected')assert.equal(persistence.reason,'persistence');
    assert.deepEqual(owner.getSnapshot(),original);assert.equal(localStorage.getItem('dhcm.active-pack-cache'),stored);assert.deepEqual(owner.getSrdMarkdownReference(f.reference.sourceId),f.reference);write.mock.restore();
    let finish!:()=>void;f.wait(()=>new Promise<void>(done=>{finish=done;}));const abort=new AbortController();
    const cancelled=owner.acceptCompiledPack({selection:{},documents:[],candidate:next,signal:abort.signal});abort.abort();finish();assert.deepEqual(await cancelled,{kind:'cancelled'});
    assert.deepEqual(owner.getSrdMarkdownReference(f.reference.sourceId),f.reference);
    assert.equal(localStorage.getItem('dhcm.active-pack-cache'),stored);assert.deepEqual(owner.getSrdMarkdownReference(f.reference.sourceId),f.reference);
  }finally{restore();}
});

test('compiled cache schema2 stores no duplicate model and restores through the snapshot decoder offline',async()=>{
  const {localStorage,restore}=installWindow();
  try {
    const f=compiledHarness(),owner=f.create();
    assert.equal((await owner.acceptCompiledPack({selection:{},documents:[],candidate:f.model})).kind,'accepted');
    const bytes=localStorage.getItem('dhcm.active-pack-cache')!,cache=JSON.parse(bytes);
    assert.equal(cache.schemaVersion,2);assert.equal(Object.hasOwn(cache,'activePackData'),false);
    assert.equal(cache.compiled.modelJson,JSON.stringify(f.model));
    assert.deepEqual(cache.compiled.origin,f.origin());
    f.calls.length=0;const reopened=f.create();await reopened.initialize();
    assert.deepEqual(f.calls[0][0],cache.compiled);
    assert.equal(reopened.isPackLoaded(),true);assert.equal(localStorage.getItem('dhcm.active-pack-cache'),bytes);
  }finally{restore();}
});

test('legacy compiled cache migrates only after full offline decode and records no fabricated provenance',async()=>{
  const {localStorage,restore}=installWindow();
  try {
    const f=compiledHarness(),owner=f.create();await owner.acceptCompiledPack({selection:{},documents:[],candidate:f.model});
    const summary=owner.getSnapshot().activePack;
    localStorage.setItem('dhcm.active-pack-cache',JSON.stringify({schemaVersion:1,activePack:summary,activePackData:f.model,importedFile:null,cachedAt:'old'}));
    f.calls.length=0;const reopened=f.create();await reopened.initialize();
    assert.equal(f.calls[0][0],JSON.stringify(f.model));
    const cache=JSON.parse(localStorage.getItem('dhcm.active-pack-cache')!);
    assert.equal(cache.schemaVersion,2);assert.deepEqual(cache.compiled.origin,{kind:'legacy',priorIdentity:null});
    assert.equal(reopened.isPackLoaded(),true);
  }finally{restore();}
});

test('unknown or rejected compiled cached snapshots preserve recoverable bytes for repeated startup',async()=>{
  const {localStorage,restore}=installWindow();
  try {
    const f=compiledHarness(),owner=f.create();await owner.acceptCompiledPack({selection:{},documents:[],candidate:f.model});
    const valid=JSON.parse(localStorage.getItem('dhcm.active-pack-cache')!);
    for(const value of [{...valid,schemaVersion:99},{...valid,compiled:{...valid.compiled,schemaVersion:99}}]){
      const bytes=JSON.stringify(value);localStorage.setItem('dhcm.active-pack-cache',bytes);
      f.result({kind:'rejected',reason:'malformed'});
      for(let i=0;i<2;i++){
        const reopened=f.create();await reopened.initialize();
        assert.equal(reopened.isPackLoaded(),false);assert.equal(reopened.getSnapshot().status,'error');
        assert.equal(localStorage.getItem('dhcm.active-pack-cache'),bytes);
      }
    }
  }finally{restore();}
});

test('same compiled semantic model with different object-key ordering is a reference-only no-op',async()=>{
  const {localStorage,restore}=installWindow();
  try{
    const f=compiledHarness(),owner=f.create();await owner.acceptCompiledPack({selection:{},documents:[],candidate:f.model});
    const bytes=localStorage.getItem('dhcm.active-pack-cache'),events=f.events.length;
    const reordered=Object.fromEntries(Object.entries(f.model).reverse());
    f.result({kind:'verified',model:reordered as typeof f.model,modelJson:JSON.stringify(reordered)});f.references([f.reference]);
    const result=await owner.acceptCompiledPack({selection:{},documents:[],candidate:reordered});
    assert.equal(result.kind,'accepted');if(result.kind==='accepted')assert.equal(result.changed,false);
    assert.equal(f.events.length,events);assert.equal(localStorage.getItem('dhcm.active-pack-cache'),bytes);
    assert.deepEqual(owner.getSrdMarkdownReference(f.reference.sourceId),f.reference);
  }finally{restore();}
});


test('unreadable pack cache bytes remain available across repeated recovery startup',async()=>{
 const {localStorage,restore}=installWindow();
 try{
  const bytes='{unreadable cache';localStorage.setItem('dhcm.active-pack-cache',bytes);
  for(let i=0;i<2;i++){
   const f=compiledHarness(),owner=f.create();await owner.initialize();
   assert.equal(owner.getSnapshot().status,'error');assert.equal(owner.isPackLoaded(),false);
   assert.equal(localStorage.getItem('dhcm.active-pack-cache'),bytes);
  }
 }finally{restore();}
});

for(const [name,value] of [['null',null],['array',[]],['empty object',{}],['unknown schema',{schemaVersion:99}],['missing source kind',{schemaVersion:1,activePack:{source:{kind:'unknown'}}}] ] as const){
 test(`unclassifiable parsed cache ${name} preserves bytes with actionable recovery`,async()=>{
  const {localStorage,restore}=installWindow();
  try{
   const bytes=JSON.stringify(value);localStorage.setItem('dhcm.active-pack-cache',bytes);
   const owner=compiledHarness().create();await owner.initialize();
   assert.equal(owner.getSnapshot().status,'error');assert.equal(owner.isPackLoaded(),false);
   assert.equal(localStorage.getItem('dhcm.active-pack-cache'),bytes);
  }finally{restore();}
 });
}





for(const kind of ['file','cloud'])test('cutover blocks '+kind+' cached pack across restarts without deleting cache or character bytes',async()=>{
 const {localStorage,restore}=installWindow();try{
  const bytes=JSON.stringify({schemaVersion:1,activePack:{id:'old',name:'Old rules',version:'1',description:'Prior rules',source:{kind,label:'Old source'},counts:{classes:0}},activePackData:PACK,importedFile:null,cachedAt:'previous'});
  const character='{"document":{"metadata":{"name":"Saved actor"}}}';localStorage.setItem('dhcm.active-pack-cache',bytes);localStorage.setItem('dhcm.character',character);
  for(let attempt=0;attempt<2;attempt++){const f=compiledHarness(),owner=f.create();await owner.initialize();assert.equal(owner.isPackLoaded(),false);assert.equal(owner.getSnapshot().status,'error');assert.match(owner.getSnapshot().error??'',/Import rules/i);assert.equal(localStorage.getItem('dhcm.active-pack-cache'),bytes);assert.equal(localStorage.getItem('dhcm.character'),character);assert.deepEqual(f.calls,[]);}
 }finally{restore();}
});

test('compiled-only Pack owner exposes no file loader or public status replacement',()=>{
 const {restore}=installWindow();try{const owner=compiledHarness().create();assert.equal('loadPackFromFile'in owner,false);assert.equal('setStatus'in owner,false);}finally{restore();}
});

for(const [label,change] of [
 ['absent summary',(cache:any)=>{cache.activePack=null;}],
 ['absent source',(cache:any)=>{cache.activePack.source=null;}],
 ['unknown source',(cache:any)=>{cache.activePack.source.kind='unknown';}],
 ['blank label',(cache:any)=>{cache.activePack.source.label='';}],
 ['non-object counts',(cache:any)=>{cache.activePack.counts=[];}],
 ['invalid count',(cache:any)=>{cache.activePack.counts.classes='many';}],
 ['invalid timestamp',(cache:any)=>{cache.cachedAt=7;}],
 ['non-null file marker',(cache:any)=>{cache.importedFile={name:'old'};}],
] as const)test('compiled restore preserves malformed '+label+' for recovery without activation',async()=>{
 const {localStorage,restore}=installWindow();try{
  const f=compiledHarness();await f.create().acceptCompiledPack({candidate:f.model,selection:{},documents:[]});
  const cache=JSON.parse(localStorage.getItem('dhcm.active-pack-cache')!);change(cache);const bytes=JSON.stringify(cache);localStorage.setItem('dhcm.active-pack-cache',bytes);
  const owner=f.create();await owner.initialize();assert.equal(owner.isPackLoaded(),false);assert.equal(owner.getSnapshot().status,'error');assert.equal(localStorage.getItem('dhcm.active-pack-cache'),bytes);
 }finally{restore();}
});
