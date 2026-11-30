import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCompilerHandoffMessage,createCompilerRequestId,readCompilerHandoffEndpoint} from '../../../src/compiler/browser/compilerHandoffProtocol';
const requestId='a'.repeat(32);
const header={schemaVersion:3,requestId};

test('protocol3 closes request and run envelopes while leaving all business payloads unknown',()=>{
  const runId='b'.repeat(32),model={untrusted:true},selection={untrusted:true},documents={untrusted:true};
  const messages=[...['ready','request','cancel'].map(kind=>({...header,kind})),
    {...header,kind:'result',runId,model,selection,documents},{...header,kind:'ack',runId,accepted:true},
    {...header,kind:'ack',runId,accepted:false,reason:'Rejected'},{...header,kind:'cancel',runId},
    {...header,kind:'failure',reason:'Source unavailable'},{...header,kind:'failure',runId,reason:'Source unavailable'}];
  for(const value of messages)assert.deepEqual(parseCompilerHandoffMessage(value),value);
  const parsed=parseCompilerHandoffMessage(messages[3]);assert.ok(parsed&&parsed.kind==='result');
  assert.equal(parsed.model,model);assert.equal(parsed.selection,selection);assert.equal(parsed.documents,documents);
});

test('protocol3 rejects stale schemas, invalid run ownership, hidden fields and missing or undefined run IDs',()=>{
  const runId='b'.repeat(32),result={...header,kind:'result',runId,model:undefined,selection:undefined,documents:undefined};
  assert.deepEqual(parseCompilerHandoffMessage(result),result);
  const bad=[null,[],1,{}, {...header,schemaVersion:2,kind:'ready'}, {...header,kind:'ready',extra:true},
    {...result,runId:requestId},{...result,runId:'bad'},{...result,runId:undefined},
    {...header,kind:'result',runId,model:{}},{...header,kind:'ack',accepted:true},
    {...header,kind:'ack',runId,accepted:true,reason:'extra'},{...header,kind:'ack',runId,accepted:false},
    {...header,kind:'cancel',runId:undefined},{...header,kind:'failure',runId:undefined,reason:'bad'},
    {...header,kind:'failure',reason:' '},{...header,kind:'failure',reason:'x'.repeat(513)},
    Object.assign(Object.create({inherited:true}),{...header,kind:'ready'}),
    Object.defineProperty({...header,kind:'ready'},'hidden',{value:1}),{...header,kind:'ready',[Symbol('extra')]:true}];
  for(const value of bad)assert.equal(parseCompilerHandoffMessage(value),null);
});

test('request IDs use exactly sixteen native random bytes and lowercase hexadecimal',()=>{
  let calls=0;
  const crypto={getRandomValues<T extends ArrayBufferView|null>(value:T):T {
    calls++;assert.ok(value instanceof Uint8Array);assert.equal(value.byteLength,16);
    value.set(Array.from({length:16},(_,index)=>index*17));return value;
  }};
  assert.equal(createCompilerRequestId(crypto),'00112233445566778899aabbccddeeff');assert.equal(calls,1);
});


test('endpoint policy supports exact HTTP origins and only actual local file pages',()=>{
  assert.deepEqual(readCompilerHandoffEndpoint({origin:'https://app.test',pageUrl:'https://app.test/a.html'}),{targetOrigin:'https://app.test',eventOrigin:'https://app.test'});
  assert.deepEqual(readCompilerHandoffEndpoint({origin:'null',pageUrl:'file:///Users/test/saved%20app.html'}),{targetOrigin:'*',eventOrigin:'null'});
  const invalid=[
    {origin:'null',pageUrl:'data:text/html,hello'},
    {origin:'null',pageUrl:'about:blank'},
    {origin:'null',pageUrl:'blob:https://app.test/id'},
    {origin:'null',pageUrl:'file://server/share/app.html'},
    {origin:'https://other.test',pageUrl:'https://app.test/app.html'},
    {origin:'null',pageUrl:'https://app.test/app.html'},
    {origin:'https://app.test',pageUrl:'https://user:pass@app.test/app.html'},
    {origin:'null',pageUrl:''},
    {origin:'null',pageUrl:'not a URL'},
    {origin:'https://app.test',pageUrl:'file:///app.html'},
    {origin:'null',pageUrl:'ftp://app.test/app.html'},
  ];
  for(const value of invalid)assert.equal(readCompilerHandoffEndpoint(value),null,JSON.stringify(value));
});
