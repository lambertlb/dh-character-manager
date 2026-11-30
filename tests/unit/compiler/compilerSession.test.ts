import test from 'node:test';
import assert from 'node:assert/strict';
import {createCompilerSession} from '../../../src/compiler/runtime/compilerSession';
import type {PackModel} from '../../../src/compiler/contracts/model';
const model:PackModel={meta:{id:'test',name:'Test',version:'1',description:'',compatibility:{minAppVersion:'1'}},traits:[],classes:[],classFeatures:[],subclasses:[],externalRulesSections:[],ancestries:[],communities:[],domains:[],cards:[],weapons:[],armors:[],conditions:[],items:[],transformations:[],advancement:{tiers:[]}};
function fixture(){
  const events:string[]=[];let id=0,sourceId=0;
  const options:any={createRunId:()=> (++id).toString(16).padStart(32,'0'),
    sourceConfiguration:{key:'sources',initialSources:['https://example.test/rules.pdf'],createId:()=> (++sourceId).toString(16).padStart(32,'0'),storage:null},
    pipeline:{async compile(input:any){events.push('compile');input.onProgress({stage:'parse',sourceId:input.selection.sources[0].id,format:'daggerheart-rules-v2',completedSources:0,totalSources:1});
      return {model,documents:[{source:input.selection.sources[0],finalUrl:input.selection.sources[0].url,format:'daggerheart-rules-v2',pdfSha256:'b'.repeat(64),markdown:'Rules'}]};}}};
  return {...options,events};
}
function senderFixture(){
  let ready=true;const sent:any[]=[];
  const sender:any={isReady:()=>ready,getSnapshot:()=>({status:ready?'waiting':'error',message:ready?'Connected':'Reconnect'}),
    async send(input:any){sent.push(input);return 'accepted';},reportFailure(){},cancel(){},dispose(){},subscribe(){return()=>{};}};
  return {sender,sent,setReady(value:boolean){ready=value;}};
}

test('every direct Compile captures a new private selection/run, never submits and retains no normalized documents',async()=>{
  const f=fixture(),session=createCompilerSession(f);let observed=0;
  const stop=session.subscribe(()=>{observed++;});
  assert.equal(session.getSnapshot().mode,'direct');await session.start();const first=session.getSnapshot().runId;
  assert.equal(session.getSnapshot().status,'ready');assert.equal('documents'in session.getSnapshot(),false);
  await session.start();assert.notEqual(session.getSnapshot().runId,first);assert.deepEqual(f.events,['compile','compile']);
  stop();const count=observed;await session.start();assert.equal(observed,count);
});

test('application Session checks validated readiness and holds immutable config lock through exactly one automatic acknowledgment',async()=>{
  const f=fixture(),port=senderFixture();port.setReady(false);const session=createCompilerSession({...f,sender:port.sender});
  await assert.rejects(session.start(),/connect|ready/i);assert.deepEqual(f.events,[]);
  port.setReady(true);let accept!:(value:string)=>void;
  port.sender.send=async(input:any)=>{port.sent.push(input);return new Promise<string>(done=>{accept=done;});};
  const work=session.start();await new Promise<void>(done=>setImmediate(done));
  assert.equal(port.sent.length,1);assert.equal(session.getSnapshot().status,'running');
  assert.throws(()=>session.addSource('https://new.test/a'),/running/);
  assert.equal(port.sent[0].runId,session.getSnapshot().runId);assert.ok(Object.isFrozen(port.sent[0].selection.sources));
  assert.equal(port.sent[0].documents.length,1);await assert.rejects(session.start(),/running/);
  accept('accepted');await work;assert.equal(session.getSnapshot().status,'ready');assert.equal('documents'in session.getSnapshot(),false);
  session.addSource('https://new.test/a');assert.equal(port.sent.length,1);
});

test('application failed/unconfirmed transfer preserves prior inspection and committed acceptance wins later cancellation',async()=>{
  const f=fixture(),port=senderFixture(),session=createCompilerSession({...f,sender:port.sender});await session.start();
  for(const result of ['rejected','unconfirmed']){
    port.sender.send=async()=>result;await session.start();assert.equal(session.getSnapshot().status,'failed');assert.equal(session.getSnapshot().candidate,model);
  }
  port.sender.send=async()=>{session.cancel();return 'accepted';};await session.start();assert.equal(session.getSnapshot().status,'ready');
  port.sender.send=async()=>{session.cancel();return 'cancelled';};await session.start();assert.equal(session.getSnapshot().status,'cancelled');
});

test('completed progress callbacks and throwing observers cannot strand runs or submit stale candidates',async()=>{
  const f=fixture(),callbacks:any[]=[];
  const original=f.pipeline.compile;f.pipeline.compile=async(input:any)=>{callbacks.push(input.onProgress);return original(input);};
  const session=createCompilerSession(f);let observed=0;session.subscribe(()=>{throw Error('observer');});session.subscribe(()=>{observed++;});
  await session.start();const count=observed;callbacks[0]({stage:'parse',completedSources:0,totalSources:1});assert.equal(observed,count);
  await session.start();assert.equal(session.getSnapshot().status,'ready');assert.ok(observed>count);
});

test('cancel and dispose preserve busy ownership until parser cleanup and release late publications',async()=>{
  const f=fixture();let finish!:()=>void;f.pipeline.compile=async()=>{await new Promise<void>(done=>{finish=done;});return {model,documents:[]};};
  const session=createCompilerSession(f),states:string[]=[];session.subscribe(state=>states.push(state.status));
  const work=session.start();session.cancel();await assert.rejects(session.start(),/running/);finish();await work;assert.equal(session.getSnapshot().status,'cancelled');
  const later=session.start();session.dispose();session.dispose();const count=states.length;finish();await later;assert.equal(states.length,count);
  await assert.rejects(session.start(),/disposed/);assert.throws(()=>session.subscribe(()=>{}),/disposed/);
});

function configuredFixture(storageValue:string|null=null){
  const f=fixture();let stored=storageValue;let count=0;const writes:string[]=[];
  const sourceConfiguration={key:'sources',initialSources:['https://example.test/rules.pdf'],
    createId:()=> (++count).toString(16).padStart(32,'0'),
    storage:{getItem:()=>stored,setItem(_key:string,value:string){writes.push(value);stored=value;}}};
  return {...f,sourceConfiguration,writes,stored:()=>stored};
}
test('configured source CRUD canonicalizes URLs, persists stable IDs and reopens saved empty without reseeding',()=>{
  const f=configuredFixture();const session=createCompilerSession(f);
  const first=session.getSourceConfiguration().sources[0];
  session.editSource(first.id,'https://EXAMPLE.test:443/new.pdf');
  assert.equal(session.getSourceConfiguration().sources[0].id,first.id);
  assert.equal(session.getSourceConfiguration().sources[0].url,'https://example.test/new.pdf');
  session.addSource('http://other.test/a?x=1');
  const second=session.getSourceConfiguration().sources[1];assert.notEqual(second.id,first.id);
  for(const url of ['', '/local','file:///a','https://u:p@example.test/a','https://example.test/a#x','https://example.test/new.pdf']){
    const before=f.stored();assert.throws(()=>session.addSource(url));assert.equal(f.stored(),before);
  }
  assert.throws(()=>session.editSource('missing','https://other.test/x'));
  assert.throws(()=>session.removeSource('missing'));
  session.removeSource(first.id);session.removeSource(second.id);
  const reopened=createCompilerSession(configuredFixture(f.stored()));
  assert.deepEqual(reopened.getSourceConfiguration(),{schemaVersion:1,sources:[]});
  assert.ok(Object.isFrozen(session.getSourceConfiguration().sources));
});
test('malformed source storage stays untouched until successful Add and storage read failure never overwrites unknown bytes',()=>{
  for(const raw of ['not json',JSON.stringify({schemaVersion:9,sources:[]})]){
    const f=configuredFixture(raw),session=createCompilerSession(f);
    assert.equal(session.getSnapshot().sourceConfiguration?.issue,'malformed');
    assert.deepEqual(session.getSourceConfiguration().sources,[]);
    assert.throws(()=>session.addSource('bad'));assert.equal(f.stored(),raw);
    session.addSource('https://new.test/a');assert.equal(session.getSnapshot().sourceConfiguration?.issue,null);
    assert.equal(f.writes.length,1);
  }
  const f=configuredFixture();f.sourceConfiguration.storage.getItem=()=>{throw Error('denied');};
  const session=createCompilerSession(f);session.addSource('https://new.test/a');
  assert.equal(f.writes.length,0);assert.equal(session.getSnapshot().sourceConfiguration?.persistenceWarning,true);
});
test('configured runs bypass warm cache, forward private selection, lock CRUD until cleanup and preserve configuration',async()=>{
  const f=configuredFixture();let finish:()=>void=()=>{};let received:unknown;
  f.pipeline.compile=async input=>{received=input.selection;await new Promise<void>(resolve=>{finish=resolve;});return {model,documents:[]};};
  const session=createCompilerSession(f);const run=session.start();
  assert.deepEqual(received,session.getSourceConfiguration());assert.notEqual(received,session.getSourceConfiguration());
  assert.ok(Object.isFrozen(received));assert.throws(()=>session.addSource('https://new.test/a'),/running/);
  assert.throws(()=>session.editSource(session.getSourceConfiguration().sources[0].id,'https://new.test/a'),/running/);
  assert.throws(()=>session.removeSource(session.getSourceConfiguration().sources[0].id),/running/);
  session.cancel();assert.throws(()=>session.addSource('https://new.test/a'),/running/);
  finish();await run;session.addSource('https://new.test/a');assert.equal(session.getSourceConfiguration().sources.length,2);
  session.dispose();assert.throws(()=>session.addSource('https://third.test/a'),/disposed/);
});
test('source IDs, malformed entries and failed writes reject or warn without losing usable memory',async()=>{
  const f=configuredFixture();f.sourceConfiguration.storage.setItem=()=>{throw Error('full');};
  const session=createCompilerSession(f);session.addSource('https://new.test/a');
  assert.equal(session.getSourceConfiguration().sources.length,2);assert.equal(session.getSnapshot().sourceConfiguration?.persistenceWarning,true);
  const collision=configuredFixture();collision.sourceConfiguration.createId=()=> '0'.repeat(32);
  const bad=createCompilerSession(collision);assert.throws(()=>bad.addSource('https://new.test/a'),/ID/);
  const invalid=configuredFixture();invalid.sourceConfiguration.createId=()=> 'bad';assert.throws(()=>createCompilerSession(invalid),/ID/);
  const empty=createCompilerSession(configuredFixture(JSON.stringify({schemaVersion:1,sources:[]})));
  await assert.rejects(empty.start(),/source/i);

});

test('configuration captures option identities, rejects even empty fragments and treats canonical edit as no-op',()=>{
  const f=configuredFixture();const keys:string[]=[];
  f.sourceConfiguration.storage.setItem=(key,value)=>{keys.push(key);f.writes.push(value);};
  const session=createCompilerSession(f);let calls=0;session.subscribe(()=>{calls++;});
  const first=session.getSourceConfiguration().sources[0];const initial=f.writes.length;
  session.editSource(first.id,'https://EXAMPLE.test:443/rules.pdf');
  assert.equal(f.writes.length,initial);assert.equal(calls,0);
});
test('configuration rejects empty URL fragment delimiter',()=>{
  const f=configuredFixture(),session=createCompilerSession(f);
  assert.throws(()=>session.addSource('https://source.test/a#'),/fragment/);
});
test('configuration snapshots key and ID factory without freezing storage collaborator',()=>{
  const f=configuredFixture();const keys:string[]=[];
  f.sourceConfiguration.storage.setItem=(key,value)=>{keys.push(key);f.writes.push(value);};
  const session=createCompilerSession(f);
  f.sourceConfiguration.key='foreign';f.sourceConfiguration.createId=()=> 'bad';
  session.addSource('https://source.test/new');assert.equal(keys.at(-1),'sources');
  assert.equal(session.getSourceConfiguration().sources.length,2);
});

test('persisted source-list boundary rejects closed-schema, ID and URL corruption while retaining exact bytes',async()=>{
  const entry={id:'a'.repeat(32),url:'https://source.test/a'};
  for(const value of [null,[],{schemaVersion:1,sources:[],extra:true},{schemaVersion:1,sources:{}},
    {schemaVersion:1,sources:[{...entry,extra:true}]},{schemaVersion:1,sources:[{...entry,id:'bad'}]},
    {schemaVersion:1,sources:[{...entry,url:'file:///a'}]},{schemaVersion:1,sources:[entry,entry]},
    {schemaVersion:1,sources:[entry,{id:'b'.repeat(32),url:'https://SOURCE.test:443/a'}]}]){
    const raw=JSON.stringify(value),f=configuredFixture(raw),session=createCompilerSession(f);
    assert.equal(session.getSnapshot().sourceConfiguration?.issue,'malformed');
    await assert.rejects(session.start(),/unreadable/);assert.equal(f.stored(),raw);assert.equal(f.writes.length,0);
  }
  const blank=configuredFixture();blank.sourceConfiguration.key=' ';assert.throws(()=>createCompilerSession(blank),/key/);
  const f=fixture(),legacy=createCompilerSession(f);
  legacy.dispose();assert.throws(()=>legacy.getSourceConfiguration(),/disposed/);assert.throws(()=>legacy.editSource('a','https://source.test/a'),/disposed/);assert.throws(()=>legacy.removeSource('a'),/disposed/);
});

test('session preserves typed source conflict owner and source IDs while rejecting malformed diagnostic payloads',async()=>{
 const f=fixture(),session=createCompilerSession(f);
 const owner={collection:'weapons',parentIds:[],localId:'new-blade'};
 f.pipeline.compile=async()=>{throw {code:'content-conflict',stage:'associate',sourceId:'first',message:'Different definitions',owner,conflictingSourceIds:['first','second']};};
 await session.start();const state=session.getSnapshot();assert.equal(state.status,'failed');
 if(state.status==='failed')assert.deepEqual(state.error,{code:'content-conflict',stage:'associate',sourceId:'first',message:'Different definitions',owner,conflictingSourceIds:['first','second']});
});

test('session preserves unsupported-mechanics owner and source diagnostics from compatibility boundary', async () => {
  const f = fixture();
  const failure = { code: 'unsupported-mechanics', stage: 'interpreted', sourceId: 'changed-rules',
    owner: { collection: 'weapons', parentIds: [], localId: 'unreviewed' },
    message: 'Mechanical context changed', conflictingSourceIds: ['changed-rules', 'other-rules'] };
  f.pipeline.compile = async () => { throw failure; };
  const session = createCompilerSession(f);
  await session.start();
  assert.deepEqual(session.getSnapshot().error, failure);
});

test('cancellation from the initial running observer prevents the first compile collaborator call',async()=>{
  const f=fixture(),session=createCompilerSession(f);
  session.subscribe(state=>{if(state.status==='running')session.cancel();});
  await session.start();assert.equal(session.getSnapshot().status,'cancelled');assert.deepEqual(f.events,[]);
});

test('Session validates unique run IDs and projects source format/status without retaining sheet text',async()=>{
  const f=fixture();f.createRunId=()=> 'c'.repeat(32);const session=createCompilerSession(f);
  await session.start();const source=session.getSnapshot().sourceConfiguration.statuses[0];
  assert.equal(source.format,'daggerheart-rules-v2');assert.equal(source.status,'complete');
  assert.ok(Object.isFrozen(source));await assert.rejects(session.start(),/run ID/);
  const invalid=fixture();invalid.createRunId=()=> 'bad';await assert.rejects(createCompilerSession(invalid).start(),/run ID/);
});

test('application cancellation before Compile cancels the pending request without acquisition',()=>{
  const f=fixture(),port=senderFixture();let cancelled=0;port.sender.cancel=()=>{cancelled++;port.setReady(false);};
  const session=createCompilerSession({...f,sender:port.sender});session.cancel();
  assert.equal(cancelled,1);assert.deepEqual(f.events,[]);assert.equal(session.getSnapshot().status,'cancelled');
});

test('source parse completion is reported on the next source or global checking stage, never after retrieval alone',async()=>{
 const f=fixture();f.sourceConfiguration.initialSources.push('https://example.test/sheets.pdf');let advance!:(stage:string,sourceIndex?:number)=>void,finish!:()=>void;
 f.pipeline.compile=async(input:any)=>{advance=(stage,sourceIndex)=>input.onProgress({stage,...(sourceIndex===undefined?{}:{sourceId:input.selection.sources[sourceIndex].id,format:sourceIndex===0?'daggerheart-rules-v2':'daggerheart-character-sheets-v2'}),completedSources:0,totalSources:2});await new Promise<void>(done=>{finish=done;});return {model,documents:[]};};
 const session=createCompilerSession(f),run=session.start();const statuses=()=>session.getSnapshot().sourceConfiguration.statuses.map(value=>value.status);
 advance('retrieve',0);advance('normalize',1);assert.deepEqual(statuses(),['fetching','detecting']);
 advance('parse',0);advance('parse',1);assert.deepEqual(statuses(),['complete','parsing']);
 advance('associate');assert.deepEqual(statuses(),['complete','complete']);assert.equal(session.getSnapshot().status,'running');
 session.cancel();finish();await run;assert.equal(session.getSnapshot().status,'cancelled');
});
