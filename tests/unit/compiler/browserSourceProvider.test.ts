import test from 'node:test';
import assert from 'node:assert/strict';
import {createBrowserSourceProvider} from '../../../src/compiler/runtime/browserSourceProvider';
const source={id:'rules',role:'rules' as const,developmentPath:'docs/source.pdf',publisherPdfUrl:'https://publisher.test/source.pdf'};
test('browser source provider uses exact development/publisher URLs and omitted credentials with abort',async()=>{
 for(const environment of ['development','production']as const){
  const calls:unknown[][]=[];const signal=new AbortController().signal;
  const provider=createBrowserSourceProvider({sources:[source],environment,fetch:async(...args)=>{calls.push(args);return new Response(new Uint8Array([1,2]));}});
  assert.deepEqual(await provider.load(source,signal),new Uint8Array([1,2]));
  assert.deepEqual(calls,[[environment==='development'?'/docs/source.pdf':source.publisherPdfUrl,{signal,credentials:'omit'}]]);
 }
});
test('provider rejects duplicate configuration and aborts before retrieval',async()=>{
 const fetcher:typeof fetch=async()=>{throw Error('No I/O expected');};
 assert.throws(()=>createBrowserSourceProvider({sources:[source,source],environment:'production',fetch:fetcher}),/Duplicate/);
 const provider=createBrowserSourceProvider({sources:[source],environment:'production',fetch:fetcher});
 const abort=new AbortController();abort.abort();await assert.rejects(provider.load(source,abort.signal),{name:'AbortError'});
});
test('provider rejects missing URL, bad HTTP and foreign source without silent fallback',async()=>{
 const fetcher:typeof fetch=async()=>new Response('',{status:403});
 const provider=createBrowserSourceProvider({sources:[source],environment:'production',fetch:fetcher});
 await assert.rejects(provider.load(source,new AbortController().signal),/403/);
 await assert.rejects(provider.load({...source,id:'other'},new AbortController().signal));
 const missing=createBrowserSourceProvider({sources:[{...source,publisherPdfUrl:undefined}],environment:'production',fetch:fetcher});
 await assert.rejects(missing.load(source,new AbortController().signal),/URL/i);
});

test('web provider accepts arbitrary entry, validates redirect and returns private observed bytes',async()=>{
 const {createWebSourceProvider}=await import('../../../src/compiler/runtime/browserSourceProvider');
 const body=new Uint8Array([3,4]);const calls:unknown[]=[];const signal=new AbortController().signal;
 const provider=createWebSourceProvider({fetch:async(url,options)=>{calls.push([url,options]);return {ok:true,status:200,url:'https://cdn.test/new.pdf',arrayBuffer:async()=>body.buffer} as Response;}});
 const source={id:'new-id',url:'https://unfamiliar.test/a.pdf'};
 const fetched=await provider.retrieve(source,signal);assert.deepEqual(fetched.source,source);assert.notEqual(fetched.source,source);assert.equal(fetched.finalUrl,'https://cdn.test/new.pdf');
 assert.deepEqual(fetched.bytes,body);body[0]=9;assert.equal(fetched.bytes[0],3);assert.deepEqual(calls,[[source.url,{signal,credentials:'omit'}]]);
});
test('web provider rejects invalid requested or redirect URLs, HTTP errors and aborts without fallback',async()=>{
 const {createWebSourceProvider}=await import('../../../src/compiler/runtime/browserSourceProvider');let calls=0;
 const provider=createWebSourceProvider({fetch:async()=>{calls++;return {ok:true,status:200,url:'file:///bad',arrayBuffer:async()=>new ArrayBuffer(1)} as Response;}});
 for(const url of ['file:///x','/relative','https://a.test/#','https://u:p@a.test/x'])await assert.rejects(provider.retrieve({id:'x',url},new AbortController().signal));
 assert.equal(calls,0);await assert.rejects(provider.retrieve({id:'x',url:'https://a.test/x'},new AbortController().signal));
 const abort=new AbortController();abort.abort();await assert.rejects(provider.retrieve({id:'x',url:'https://a.test/x'},abort.signal),{name:'AbortError'});
 const failed=createWebSourceProvider({fetch:async()=>new Response('',{status:404})});await assert.rejects(failed.retrieve({id:'x',url:'https://a.test/x'},new AbortController().signal),/404/);
});

test('C3A2 web retrieval diagnoses invalid URLs and infrastructure failures by actual source',async()=>{
 const {createWebSourceProvider}=await import('../../../src/compiler/runtime/browserSourceProvider');
 const signal=new AbortController().signal,source={id:'runtime',url:'https://new.test/rules.pdf'};
 const network=createWebSourceProvider({fetch:async()=>{throw Error('network unavailable');}});
 await assert.rejects(network.retrieve(source,signal),(e:any)=>e.code==='source-unavailable'&&e.sourceId===source.id&&e.stage==='retrieve');
 await assert.rejects(network.retrieve({...source,url:'file:///invalid'},signal),(e:any)=>e.code==='invalid-content'&&e.sourceId===source.id);
 const abort=new AbortController(),reason={cancel:'fetch'};
 const cancelled=createWebSourceProvider({fetch:async()=>{abort.abort(reason);throw reason;}});
 await assert.rejects(cancelled.retrieve(source,abort.signal),e=>e===reason);
});
