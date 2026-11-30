import test from 'node:test';
import assert from 'node:assert/strict';
import {createCompilerLaunchCoordinator} from '../../../src/compiler/browser/compilerLaunchCoordinator';
import type {CompiledPackAcceptanceResult} from '../../../src/app/types';
import type {CompilerHandoffHost,CompilerWindowHandle} from '../../../src/compiler/contracts/browser';
const id='a'.repeat(32),runId='b'.repeat(32),origin='http://localhost';
function fixture(overrides:Partial<CompilerHandoffHost>={},url=origin+'/index.html') {
  const events=new EventTarget();const timers=new Map<number,{callback:()=>void;delay:number}>();let next=0;
  const messages:unknown[]=[];const order:string[]=[];const calls:unknown[]=[];const opened:string[]=[];
  const child:CompilerWindowHandle={closed:false,postMessage(message,target){assert.equal(target,origin);messages.push(message);order.push('message');},close(){order.push('close');}};
  let accept:(input:Parameters<import('../../../src/app/types').IPackManager['acceptCompiledPack']>[0])=>Promise<CompiledPackAcceptanceResult>=async()=>({kind:'accepted',pack:{id:'x',name:'X',version:'1',description:'',source:{kind:'compiled',label:'Compiled'},counts:{}},changed:true});
  const host:CompilerHandoffHost={events:events as unknown as CompilerHandoffHost['events'],timers:{setTimeout:((handler:()=>void,delay:number)=>{timers.set(++next,{callback:handler,delay});return next;}) as Window['setTimeout'],clearTimeout:(timer)=>{timers.delete(timer);}},origin,pageUrl:origin+'/index.html',
    open:value=>{opened.push(value);return child;},createRequestId:()=>id,...overrides};
  const owner=createCompilerLaunchCoordinator({host,compilerUrl:url,packManager:{async acceptCompiledPack(input){calls.push(input);return accept(input);}}});
  function message(kind:string,extra:object={},source:unknown=child,from=origin,nonce=id) {
    const event=new MessageEvent('message',{data:{schemaVersion:3,requestId:nonce,kind,...(kind==='result'?{runId,selection:{raw:true},documents:{raw:true}}:{}),...extra},origin:from});Object.defineProperty(event,'source',{value:source});events.dispatchEvent(event);
  }
  return {owner,host,events,timers,messages,order,calls,opened,child,message,setAccept:(value:typeof accept)=>{accept=value;},
    fire:(delay:number)=>{const entry=[...timers.entries()].find(([,value])=>value.delay===delay);assert.ok(entry);timers.delete(entry[0]);entry[1].callback();}};
}
async function settle(){await Promise.resolve();await Promise.resolve();await Promise.resolve();}

test('launcher opens synchronously once, validates trusted URL/nonce and isolates snapshot observers',()=>{
  const f=fixture();let notifications=0;const off=f.owner.subscribe(()=>{notifications++;});f.owner.subscribe(()=>{throw Error('observer');});
  f.owner.launch();assert.equal(f.opened.length,1);const url=new URL(f.opened[0]);assert.equal(url.searchParams.get('mode'),'compiler');assert.equal(url.searchParams.get('requestId'),id);
  f.owner.launch();assert.equal(f.opened.length,1);assert.equal(f.owner.getSnapshot().status,'opening');assert.ok(notifications);off();
  f.owner.dispose();assert.equal(f.timers.size,0);f.owner.launch();assert.equal(f.opened.length,1);
  for(const [overrides,url] of [[{origin:'null'},'file:///app.html'],[{},'https://other.test/app.html'],[{},'blob:http://localhost/opaque'],[{createRequestId:()=> 'bad'},origin+'/app.html']] as const){
    const invalid=fixture(overrides,url);invalid.owner.launch();assert.equal(invalid.opened.length,0);assert.equal(invalid.owner.getSnapshot().status,'error');invalid.owner.dispose();
  }
  const blocked=fixture({open:()=>null});blocked.owner.launch();assert.equal(blocked.owner.getSnapshot().status,'error');assert.equal(blocked.timers.size,0);blocked.owner.dispose();
});

test('launcher qualifies direction/source/origin/nonce and delegates unknown candidate once after handshake',async()=>{
  const f=fixture();f.owner.launch();const candidate={unknown:'PackManager alone verifies'};
  f.message('result',{model:candidate});f.message('ready',{},null);f.message('ready',{},f.child,'https://other.test');f.message('ready',{},f.child,origin,'b'.repeat(32));
  assert.equal(f.calls.length,0);assert.equal(f.messages.length,0);
  f.message('ready');assert.deepEqual(f.messages,[{schemaVersion:3,requestId:id,kind:'request'}]);assert.equal(f.owner.getSnapshot().status,'waiting');
  assert.equal([...f.timers.values()].some(timer=>timer.delay===30000),false);
  f.message('request');f.message('ack',{accepted:true});assert.equal(f.calls.length,0);
  f.message('result',{model:candidate});f.message('result',{model:{duplicate:true}});await settle();
  assert.equal(f.calls.length,1);assert.deepEqual((f.calls[0] as {candidate:unknown}).candidate,candidate);
  assert.equal(f.owner.getSnapshot().status,'accepted');assert.deepEqual(f.order.slice(-2),['message','close']);assert.equal(f.timers.size,0);
  f.message('result',{model:candidate});assert.equal(f.calls.length,1);f.owner.dispose();
});

test('launcher pending cancel waits for authoritative postcommit acceptance and ack/close failures cannot reverse it',async()=>{
  const f=fixture();let finish!:(result:CompiledPackAcceptanceResult)=>void;
  f.setAccept(()=>new Promise(done=>{finish=done;}));f.owner.launch();f.message('ready');f.message('result',{model:{}});
  f.owner.cancel();assert.equal(f.owner.getSnapshot().status,'verifying');assert.equal((f.calls[0] as {signal:AbortSignal}).signal.aborted,true);
  f.owner.launch();assert.equal(f.opened.length,1);
  f.child.postMessage=()=>{throw Error('ack blocked');};f.child.close=()=>{f.order.push('close');throw Error('close denied');};
  finish({kind:'accepted',pack:{id:'x',name:'X',version:'1',description:'',source:{kind:'compiled',label:'Compiled'},counts:{}},changed:true});await settle();
  assert.equal(f.owner.getSnapshot().status,'accepted');assert.match(f.owner.getSnapshot().message??'',/close/i);assert.equal(f.order.filter(x=>x==='close').length,1);f.owner.dispose();
});

test('launcher cancellation/deadlines/closed child clean resources, and stale disposed verification never publishes',async()=>{
  const waiting=fixture();waiting.owner.launch();waiting.owner.cancel();assert.equal(waiting.owner.getSnapshot().status,'cancelled');assert.equal(waiting.timers.size,0);
  const deadline=fixture();deadline.owner.launch();deadline.fire(30000);assert.equal(deadline.owner.getSnapshot().status,'error');assert.equal(deadline.timers.size,0);
  const closed=fixture();closed.owner.launch();closed.child.closed=true;closed.fire(250);assert.equal(closed.owner.getSnapshot().status,'cancelled');assert.equal(closed.timers.size,0);
  const f=fixture();let finish!:(result:CompiledPackAcceptanceResult)=>void;
  f.setAccept(()=>new Promise(done=>{finish=done;}));f.owner.launch();f.message('ready');f.message('result',{model:{}});f.fire(30000);
  assert.equal((f.calls[0] as {signal:AbortSignal}).signal.aborted,true);finish({kind:'cancelled'});await settle();assert.equal(f.owner.getSnapshot().status,'error');assert.equal(f.timers.size,0);
  const disposed=fixture();disposed.setAccept(()=>new Promise(done=>{finish=done;}));disposed.owner.launch();disposed.message('ready');disposed.message('result',{model:{}});disposed.owner.dispose();
  const snapshot=disposed.owner.getSnapshot();finish({kind:'cancelled'});await settle();assert.deepEqual(disposed.owner.getSnapshot(),snapshot);assert.equal(disposed.timers.size,0);
});

test('launcher compilation advisory retains retry connection while owner rejection settles without pack mutation',async()=>{
  const f=fixture();f.owner.launch();f.message('ready');f.message('failure',{reason:'PDF unavailable'});assert.equal(f.owner.getSnapshot().status,'waiting');assert.equal(f.calls.length,0);
  f.setAccept(async()=>({kind:'rejected',reason:'release-mismatch',message:'Wrong release'}));f.message('result',{model:{}});await settle();
  assert.equal(f.owner.getSnapshot().status,'error');assert.deepEqual(f.messages.at(-1),{schemaVersion:3,requestId:id,kind:'ack',runId,accepted:false,reason:'Wrong release'});assert.equal(f.order.includes('close'),false);assert.equal(f.timers.size,0);
  const failed=fixture();failed.setAccept(async()=>{throw Error('owner unavailable');});failed.owner.launch();failed.message('ready');failed.message('result',{model:{}});await settle();assert.equal(failed.owner.getSnapshot().status,'error');assert.equal(failed.timers.size,0);
});

test('launcher handshake send failure releases the request and unconfigured opaque-host refusal is actionable',()=>{
  const f=fixture();f.child.postMessage=()=>{throw Error('post blocked');};f.owner.launch();f.message('ready');
  assert.equal(f.owner.getSnapshot().status,'error');assert.equal(f.timers.size,0);
  const file=fixture({origin:'null'},'file:///app.html');file.owner.launch();assert.match(file.owner.getSnapshot().message??'',/HTTP|HTTPS|local/i);
  const reentrant=fixture();reentrant.owner.subscribe(snapshot=>{if(snapshot.status==='opening')reentrant.owner.dispose();});
  reentrant.owner.launch();assert.equal(reentrant.opened.length,0);assert.equal(reentrant.timers.size,0);
});

test('launcher opening observer cancellation prevents orphan windows and cannot contaminate a replacement request',()=>{
  const cancelled=fixture();cancelled.owner.subscribe(snapshot=>{if(snapshot.status==='opening')cancelled.owner.cancel();});
  cancelled.owner.launch();assert.equal(cancelled.opened.length,0);assert.equal(cancelled.timers.size,0);
  const replacement=fixture();let first=true;
  replacement.owner.subscribe(snapshot=>{if(snapshot.status==='opening'&&first){first=false;replacement.owner.cancel();replacement.owner.launch();}});
  replacement.owner.launch();assert.equal(replacement.opened.length,1);assert.equal(replacement.owner.getSnapshot().status,'opening');
  replacement.owner.dispose();assert.equal(replacement.timers.size,0);
});

test('launcher malformed messages and child cancellation never enter the pack boundary',()=>{
  const f=fixture();f.owner.launch();f.message('ready',{schemaVersion:1});f.message('ready',{extra:true});assert.equal(f.messages.length,0);
  f.message('ready');f.message('cancel');assert.equal(f.owner.getSnapshot().status,'cancelled');assert.equal(f.calls.length,0);assert.equal(f.timers.size,0);
  assert.deepEqual(f.order.slice(-2),['message','close']);
  f.owner.cancel();f.message('ready');assert.equal(f.calls.length,0);
  f.owner.launch();f.message('ready');assert.equal(f.owner.getSnapshot().status,'waiting');f.owner.dispose();
});


test('file launcher restricts the configured saved file and qualifies opaque messages before owner acceptance',async()=>{
  const pageUrl='file:///Users/test/saved%20app.html?keep=yes#inspector';
  const f=fixture({origin:'null',pageUrl},pageUrl);
  const targets:string[]=[];
  f.child.postMessage=(value,target)=>{targets.push(String(target));f.messages.push(value);};
  f.owner.launch();assert.equal(f.opened.length,1);
  const opened=new URL(f.opened[0]);assert.equal(opened.pathname,new URL(pageUrl).pathname);
  assert.equal(opened.searchParams.get('keep'),'yes');assert.equal(opened.hash,'#inspector');
  assert.equal(opened.searchParams.get('mode'),'compiler');assert.equal(opened.searchParams.get('requestId'),id);
  f.message('ready',{},null,'null');f.message('ready',{},f.child,origin);f.message('ready',{},f.child,'null','b'.repeat(32));
  assert.equal(f.messages.length,0);
  f.message('ready',{},f.child,'null');assert.deepEqual(targets,['*']);
  f.message('result',{model:{opaque:'unknown'}},f.child,'null');await settle();
  assert.equal(f.calls.length,1);assert.equal(f.owner.getSnapshot().status,'accepted');assert.deepEqual(targets,['*','*']);f.owner.dispose();
  for(const url of ['file:///Users/test/other.html','file://server/Users/test/saved%20app.html','https://app.test/app.html']){
    const bad=fixture({origin:'null',pageUrl},url);bad.owner.launch();assert.equal(bad.opened.length,0);assert.equal(bad.timers.size,0);assert.equal(bad.owner.getSnapshot().status,'error');bad.owner.dispose();
  }
});

test('launcher forwards all three unknown business leaves and current run without validating model data',async()=>{
  const f=fixture();f.owner.launch();f.message('ready');
  const candidate={raw:true},selection={raw:'selection'},documents={raw:'documents'};
  f.message('result',{model:candidate,selection,documents});await settle();
  assert.equal(f.calls.length,1);assert.deepEqual((f.calls[0] as any).candidate,candidate);assert.deepEqual((f.calls[0] as any).selection,selection);assert.deepEqual((f.calls[0] as any).documents,documents);assert.notEqual((f.calls[0] as any).candidate,candidate);
  assert.equal((f.messages.at(-1) as any).runId,runId);f.owner.dispose();
});

test('launcher ignores another run cancellation and applies one current run exactly once',async()=>{
  const f=fixture();let finish!:(value:CompiledPackAcceptanceResult)=>void;
  f.setAccept(()=>new Promise(done=>{finish=done;}));f.owner.launch();f.message('ready');
  const payload={model:{valid:'candidate'},selection:{},documents:[]};f.message('result',payload);f.message('result',payload);
  f.message('cancel',{runId:'c'.repeat(32)});assert.equal((f.calls[0] as any).signal.aborted,false);assert.equal(f.calls.length,1);
  finish({kind:'accepted',pack:{id:'x',name:'X',version:'1',description:'',source:{kind:'compiled',label:'Compiled'},counts:{}},changed:true});await settle();
  assert.equal(f.owner.getSnapshot().status,'accepted');f.message('result',payload);assert.equal(f.calls.length,1);
});

test('verifying observer cancellation stops before acceptance and conflicting duplicate run cannot start another commit',async()=>{
  const cancelled=fixture();cancelled.owner.subscribe(state=>{if(state.status==='verifying')cancelled.owner.cancel();});
  cancelled.owner.launch();cancelled.message('ready');cancelled.message('result',{model:{}});await settle();
  assert.equal(cancelled.calls.length,0);assert.equal(cancelled.owner.getSnapshot().status,'cancelled');
  const duplicate=fixture();let finish!:(value:CompiledPackAcceptanceResult)=>void;
  duplicate.setAccept(()=>new Promise(done=>{finish=done;}));duplicate.owner.launch();duplicate.message('ready');
  duplicate.message('result',{model:{first:true}});duplicate.message('result',{model:{conflicting:true}});
  const aborted=(duplicate.calls[0] as any).signal.aborted;
  finish({kind:'cancelled'});await settle();assert.equal(aborted,true);assert.equal(duplicate.calls.length,1);assert.equal(duplicate.owner.getSnapshot().status,'error');
});

test('uncloneable wire data is rejected before owning acceptance rather than retaining caller-owned input',async()=>{
  const f=fixture();f.owner.launch();f.message('ready');f.message('result',{model:()=>0});await settle();
  assert.equal(f.calls.length,0);assert.equal(f.owner.getSnapshot().status,'error');
});

test('child cancellation waits for verification and offers a manual fallback if the window refuses to close',async()=>{
  const f=fixture();let finish!:(value:CompiledPackAcceptanceResult)=>void;
  f.setAccept(()=>new Promise(done=>{finish=done;}));
  f.child.close=()=>{f.order.push('close');throw Error('close denied');};
  f.owner.launch();f.message('ready');f.message('result',{model:{}});f.message('cancel');
  assert.equal(f.owner.getSnapshot().status,'verifying');
  assert.equal((f.calls[0] as {signal:AbortSignal}).signal.aborted,true);
  assert.equal(f.order.includes('close'),false);
  finish({kind:'cancelled'});await settle();
  assert.deepEqual(f.order.slice(-2),['message','close']);
  assert.equal(f.owner.getSnapshot().status,'cancelled');
  assert.match(f.owner.getSnapshot().message??'',/close that window manually/i);
  assert.equal(f.timers.size,0);
});
