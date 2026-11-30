import test from 'node:test';
import assert from 'node:assert/strict';
import {createCompilerResultSender} from '../../../src/compiler/browser/compilerResultSender';
import type {CompilerSenderOptions,CompilerWindowHandle} from '../../../src/compiler/contracts/browser';
import type {PackModel} from '../../../src/compiler/contracts/model';
const id='a'.repeat(32),runId='b'.repeat(32),origin='http://localhost';
const model:PackModel={meta:{id:'test',name:'Test',version:'1',description:'',compatibility:{minAppVersion:'1'}},traits:[],classes:[],classFeatures:[],subclasses:[],externalRulesSections:[],ancestries:[],communities:[],domains:[],cards:[],weapons:[],armors:[],conditions:[],items:[],transformations:[],advancement:{tiers:[]}};
const submission={runId,model,selection:{schemaVersion:1 as const,sources:[{id:'c'.repeat(32),url:'https://example.test/rules.pdf'}]},documents:[{source:{id:'c'.repeat(32),url:'https://example.test/rules.pdf'},finalUrl:'https://example.test/rules.pdf',format:'daggerheart-rules-v2' as const,pdfSha256:'d'.repeat(64),markdown:'Rules'}]};
function fixture(override:Partial<CompilerSenderOptions>={}) {
  const events=new EventTarget(),timers=new Map<number,{callback:()=>void;delay:number}>();let next=0,closes=0;
  const messages:unknown[]=[];
  const opener:CompilerWindowHandle={closed:false,postMessage(value,target){assert.equal(target,origin);messages.push(value);},close(){closes++;}};
  const sender=createCompilerResultSender({host:{events:events as unknown as CompilerSenderOptions['host']['events'],timers:{setTimeout:((callback:()=>void,delay:number)=>{timers.set(++next,{callback,delay});return next;}) as Window['setTimeout'],clearTimeout:timer=>{timers.delete(timer);}},origin,pageUrl:origin+'/index.html'},opener,requestId:id,...override});
  function message(kind:string,extra:object={},source:unknown=opener,from=origin,nonce=id) {
    const event=new MessageEvent('message',{data:{schemaVersion:3,requestId:nonce,kind,...(kind==='ack'?{runId}:{}),...extra},origin:from});Object.defineProperty(event,'source',{value:source});events.dispatchEvent(event);
  }
  return {sender,events,timers,messages,opener,message,closes:()=>closes,fire:(delay:number)=>{const value=[...timers.entries()].find(([,timer])=>timer.delay===delay);assert.ok(value);timers.delete(value[0]);value[1].callback();}};
}

test('sender requires matching opener/origin/request before sending canonical model and accepted ack never closes twice',async()=>{
  const f=fixture();assert.deepEqual(f.messages,[{schemaVersion:3,requestId:id,kind:'ready'}]);
  assert.equal(await f.sender.send(submission),'unconfirmed');
  f.message('request',{},null);f.message('request',{},f.opener,'https://other');f.message('request',{},f.opener,origin,'b'.repeat(32));f.message('request',{extra:true});
  assert.notEqual(f.sender.getSnapshot().status,'waiting');
  f.message('request');assert.equal(f.sender.getSnapshot().status,'waiting');assert.equal([...f.timers.values()].some(x=>x.delay===30000),false);
  const pending=f.sender.send(submission);assert.equal(f.sender.getSnapshot().status,'verifying');assert.deepEqual((f.messages.at(-1) as {model:unknown}).model,model);
  assert.equal(await f.sender.send(submission),'unconfirmed');f.message('ack',{accepted:true});assert.equal(await pending,'accepted');assert.equal(f.sender.getSnapshot().status,'accepted');assert.equal(f.closes(),0);assert.equal(f.timers.size,0);f.sender.dispose();
});

test('sender cancellation during ack wait honors accepted owner outcome and late ack after disposal is unconfirmed',async()=>{
  const f=fixture();f.message('request');const pending=f.sender.send(submission);f.sender.cancel();assert.equal(f.sender.getSnapshot().status,'verifying');
  assert.deepEqual(f.messages.at(-1),{schemaVersion:3,requestId:id,kind:'cancel',runId});f.message('ack',{accepted:true});assert.equal(await pending,'accepted');
  const late=fixture();late.message('request');const result=late.sender.send(submission);late.sender.dispose();assert.equal(await result,'unconfirmed');
  const before=late.sender.getSnapshot();late.message('ack',{accepted:true});assert.deepEqual(late.sender.getSnapshot(),before);assert.equal(late.timers.size,0);
});

test('sender rejection, authoritative parent cancellation, lost ack and closed opener settle without leaked resources',async()=>{
  const rejected=fixture();rejected.message('request');const failure=rejected.sender.send(submission);rejected.message('ack',{accepted:false,reason:'Mismatch'});assert.equal(await failure,'rejected');assert.match(rejected.sender.getSnapshot().message??'',/Mismatch/);assert.equal(rejected.timers.size,0);
  const cancelled=fixture();cancelled.message('request');const cancel=cancelled.sender.send(submission);cancelled.message('cancel');assert.equal(await cancel,'cancelled');assert.equal(cancelled.timers.size,0);
  const lost=fixture();lost.message('request');const pending=lost.sender.send(submission);lost.fire(30000);assert.equal(await pending,'unconfirmed');assert.equal(lost.timers.size,0);
  const closed=fixture();closed.message('request');const unknown=closed.sender.send(submission);closed.opener.closed=true;closed.fire(250);assert.equal(await unknown,'unconfirmed');assert.equal(closed.timers.size,0);
});

test('sender advisory/retry stays connected while standalone invalid host and handshake timeout fail closed',async()=>{
  const f=fixture();const observed:string[]=[];const off=f.sender.subscribe(snapshot=>observed.push(snapshot.status));f.sender.subscribe(()=>{throw Error('observer');});
  f.sender.reportFailure('before connection');assert.equal(f.messages.length,1);f.message('request');f.sender.reportFailure('source failed');
  assert.deepEqual(f.messages.at(-1),{schemaVersion:3,requestId:id,kind:'failure',reason:'source failed'});assert.equal(f.sender.getSnapshot().status,'waiting');off();
  f.sender.cancel();assert.equal(f.sender.getSnapshot().status,'cancelled');assert.equal(f.timers.size,0);f.sender.dispose();assert.ok(observed.includes('waiting'));
  const standalone=fixture({opener:null});assert.equal(standalone.sender.getSnapshot().status,'error');assert.equal(await standalone.sender.send(submission),'unconfirmed');assert.equal(standalone.timers.size,0);
  const bad=fixture({requestId:'bad'});assert.equal(bad.sender.getSnapshot().status,'error');assert.equal(bad.messages.length,0);
  const deadline=fixture();deadline.fire(30000);assert.equal(deadline.sender.getSnapshot().status,'error');assert.equal(deadline.timers.size,0);
});

test('sender operational post failures settle unconfirmed and do not retain listeners or timers',async()=>{
  const opener:CompilerWindowHandle={closed:false,postMessage(){throw Error('blocked');},close(){throw Error('sender must not close');}};
  const opening=fixture({opener});assert.equal(opening.sender.getSnapshot().status,'error');assert.equal(opening.timers.size,0);
  const result=fixture();result.message('request');result.opener.postMessage=()=>{throw Error('transfer failed');};
  assert.equal(await result.sender.send(submission),'unconfirmed');assert.equal(result.timers.size,0);
  const advisory=fixture();advisory.message('request');advisory.sender.reportFailure(' ');assert.equal(advisory.messages.length,1);
  advisory.opener.postMessage=()=>{throw Error('advisory failed');};advisory.sender.reportFailure('source unavailable');assert.equal(advisory.sender.getSnapshot().status,'error');assert.equal(advisory.timers.size,0);
});

test('sender observer cancellation before result publication prevents transfer and repeated cancellation is harmless',async()=>{
  const f=fixture();f.message('request');
  f.sender.subscribe(snapshot=>{if(snapshot.status==='verifying')f.sender.cancel();});
  assert.equal(await f.sender.send(submission),'cancelled');
  assert.equal(f.messages.some(value=>(value as {kind:string}).kind==='result'),false);assert.equal(f.timers.size,0);
  assert.deepEqual(f.messages.at(-1),{schemaVersion:3,requestId:id,kind:'cancel'});
  assert.match(f.sender.getSnapshot().message??'',/close it manually/i);
  f.sender.cancel();f.sender.dispose();assert.equal(await f.sender.send(submission),'unconfirmed');
  const closed=fixture();closed.opener.closed=true;closed.fire(250);assert.equal(closed.sender.getSnapshot().status,'cancelled');assert.equal(closed.timers.size,0);
});


test('file sender requires actual compiler role and exact nonce URL and uses wildcard only for that endpoint',async()=>{
  const pageUrl=`file:///Users/test/app.html?mode=compiler&requestId=${id}`;
  const events=new EventTarget(),targets:string[]=[];
  const opener:CompilerWindowHandle={closed:false,postMessage(_value,target){targets.push(String(target));},close(){throw Error('never sender-owned');}};
  const timers={setTimeout:((()=>1) as Window['setTimeout']),clearTimeout:()=>{}};
  const make=(url:string)=>fixture({host:{origin:'null',pageUrl:url,events:events as unknown as Window,timers},opener});
  const f=make(pageUrl);assert.deepEqual(targets,['*']);
  const dispatch=(data:object,source:unknown=opener,from='null')=>{const event=new MessageEvent('message',{origin:from,data:{schemaVersion:3,requestId:id,...data}});Object.defineProperty(event,'source',{value:source});events.dispatchEvent(event);};
  dispatch({kind:'request'},null);dispatch({kind:'request'},opener,origin);assert.equal(f.sender.getSnapshot().status,'opening');
  dispatch({kind:'request'});const pending=f.sender.send(submission);assert.deepEqual(targets,['*','*']);dispatch({kind:'ack',runId,accepted:true});assert.equal(await pending,'accepted');f.sender.dispose();
  for(const url of [pageUrl.replace('mode=compiler','mode=main'),pageUrl+'&mode=compiler',pageUrl+'&requestId='+id,pageUrl.replace(id,'b'.repeat(32)),'file:///Users/test/app.html']){
    const bad=make(url);assert.equal(bad.sender.getSnapshot().status,'error');bad.sender.dispose();
  }
});

test('sender exposes validated readiness, snapshots all submission data and ignores stale-run acknowledgments',async()=>{
  const f=fixture();assert.equal(f.sender.isReady(),false);f.message('request');assert.equal(f.sender.isReady(),true);
  const value=structuredClone(submission),expected=structuredClone(value);
  f.sender.subscribe(state=>{if(state.status==='verifying'){value.model.meta.name='changed';value.documents[0].markdown='changed';value.selection.sources[0].url='https://changed.test/';}});
  const pending=f.sender.send(value);assert.equal(f.sender.isReady(),false);
  const sent=f.messages.at(-1) as any;assert.deepEqual(sent.model,expected.model);assert.deepEqual(sent.selection,expected.selection);assert.deepEqual(sent.documents,expected.documents);
  f.message('ack',{runId:'e'.repeat(32),accepted:true});assert.equal(f.sender.getSnapshot().status,'verifying');
  f.message('ack',{accepted:true});assert.equal(await pending,'accepted');assert.equal(f.sender.isReady(),false);
  assert.equal(Object.isFrozen(value.model.meta),false);
});

test('sender rejects invalid or request-reused run identity before publication',async()=>{
  for(const value of ['bad',id]){const f=fixture();f.message('request');assert.equal(await f.sender.send({...submission,runId:value}),'rejected');assert.equal(f.messages.some((message:any)=>message.kind==='result'),false);}
});

test('sender readiness observes an already closed parent before the polling interval',async()=>{
  const f=fixture();f.message('request');assert.equal(f.sender.isReady(),true);f.opener.closed=true;
  assert.equal(f.sender.isReady(),false);assert.equal(await f.sender.send(submission),'unconfirmed');
  assert.equal(f.messages.some((value:any)=>value.kind==='result'),false);f.sender.dispose();assert.equal(f.timers.size,0);
});
