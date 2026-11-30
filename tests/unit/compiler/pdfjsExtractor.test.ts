import {setImmediate as nextTurn} from 'node:timers/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import type * as PDFJS from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createPdfjsTextExtractor } from '../../../src/compiler/normalization/pdfjsExtractor';

function fixture(options:{openFailure?:boolean;textFailure?:boolean;abortText?:AbortController}={}) {
  const events:string[]=[];
  const nativeWorker={terminate(){events.push('terminate');}} as Worker;
  const pdfWorker={destroy(){events.push('worker.destroy');}} as PDFJS.PDFWorker;
  const page={getViewport:()=>({width:600,height:800}),async getTextContent(){
    options.abortText?.abort();
    if(options.textFailure)throw Error('text failure');
    return {items:[{str:'source',transform:[10,0,0,10,1,2],width:20,height:10,dir:'ltr'},{}]};
  },cleanup(){events.push('page.cleanup');}};
  const document={numPages:2,async getPage(){events.push('getPage');return page;}};
  const task={promise:options.openFailure?Promise.reject(Error('open failure')):Promise.resolve(document),async destroy(){events.push('task.destroy');}};
  let data:Uint8Array|undefined;
  const api={getDocument:((input:PDFJS.DocumentInitParameters)=>{events.push('open');assert.equal(input.worker,pdfWorker);data=input.data as Uint8Array;return task;})as typeof PDFJS.getDocument,
    PDFWorker:{create:((input:PDFJS.PDFWorkerParameters)=>{assert.equal(input.port,nativeWorker);events.push('worker.create');return pdfWorker;})as typeof PDFJS.PDFWorker.create}};
  return {events,api,task,document,page,workerFactory:{create(){events.push('native.create');return nativeWorker;}},data:()=>data};
}
test('PDF extractor owns exact installed worker/task/page lifecycle and privately clones transfer bytes',async()=>{
 const f=fixture(),input=new Uint8Array([1,2]);
 const output=await Array.fromAsync(createPdfjsTextExtractor(f).extract(input));
 assert.equal(output.length,2);assert.equal(output[0].items.length,1);
 assert.notEqual(f.data(),input);assert.deepEqual(f.data(),input);
 assert.deepEqual(f.events,['native.create','worker.create','open','getPage','page.cleanup','getPage','page.cleanup','task.destroy','worker.destroy','terminate']);
});
test('PDF extractor abort and text/open failure destroy owned resources without publishing more pages',async()=>{
 const abort=new AbortController();const f=fixture({abortText:abort});
 await assert.rejects(async()=>Array.fromAsync(createPdfjsTextExtractor(f).extract(new Uint8Array([1]),abort.signal)),{name:'AbortError'});
 assert.equal(f.events.filter(x=>x==='getPage').length,1);
 assert.deepEqual(f.events.slice(-4),['task.destroy','page.cleanup','worker.destroy','terminate']);
 for(const options of [{openFailure:true},{textFailure:true}]){
  const failed=fixture(options);await assert.rejects(async()=>Array.fromAsync(createPdfjsTextExtractor(failed).extract(new Uint8Array([1]))),/failure/);
  assert.deepEqual(failed.events.slice(-3),['task.destroy','worker.destroy','terminate']);
 }
});
test('PDF extractor pre-abort does no work and consumer early return closes exactly once',async()=>{
 const f=fixture(),abort=new AbortController();abort.abort();
 await assert.rejects(async()=>Array.fromAsync(createPdfjsTextExtractor(f).extract(new Uint8Array([1]),abort.signal)),{name:'AbortError'});assert.deepEqual(f.events,[]);
 const stream=createPdfjsTextExtractor(f).extract(new Uint8Array([1]))[Symbol.asyncIterator]();await stream.next();await stream.return?.();
 assert.deepEqual(f.events.slice(-4),['page.cleanup','task.destroy','worker.destroy','terminate']);
});
test('abort settles pending PDF open even when loadingTask.destroy does not reject its promise',async()=>{
 let signalOpen:()=>void=()=>{};const opened=new Promise<void>(resolve=>{signalOpen=resolve;});let destroyed=0;
 const task={promise:new Promise<never>(()=>{}),async destroy(){destroyed++;}};
 const api={getDocument:((_input:PDFJS.DocumentInitParameters)=>{signalOpen();return task;})as typeof PDFJS.getDocument,PDFWorker:fixture().api.PDFWorker};
 const abort=new AbortController();const stream=createPdfjsTextExtractor({api}).extract(new Uint8Array([1]),abort.signal);
 const waiting=stream[Symbol.asyncIterator]().next();let settled=false;void waiting.catch(()=>{settled=true;});await opened;abort.abort();
 await nextTurn();assert.equal(settled,true,'pending open must settle by the next event-loop turn');
 await assert.rejects(waiting,{name:'AbortError'});assert.equal(destroyed,1);
});
test('abort interrupts pending page and text waits, safely observing late page and text results',async()=>{
 for(const phase of ['page','text']as const){
  const f=fixture();let entered:()=>void=()=>{};const pending=new Promise<void>(resolve=>{entered=resolve;});
  let latePage:(page:typeof f.page)=>void=()=>{};let lateText:(error:Error)=>void=()=>{};
  if(phase==='page')f.document.getPage=async()=>{entered();return new Promise(resolve=>{latePage=resolve;});};
  else f.page.getTextContent=async()=>{entered();return new Promise((_resolve,reject)=>{lateText=reject;});};
  const controller=new AbortController();const waiting=createPdfjsTextExtractor(f).extract(new Uint8Array([1]),controller.signal)[Symbol.asyncIterator]().next();
  await pending;controller.abort();await assert.rejects(waiting,{name:'AbortError'});
  assert.equal(f.events.filter(e=>e==='task.destroy').length,1);assert.equal(f.events.filter(e=>e==='terminate').length,1);
  if(phase==='page')latePage(f.page);else lateText(Error('late text rejection'));
  await nextTurn();assert.equal(f.events.filter(e=>e==='page.cleanup').length,1);
 }
});
test('worker/open creation failures close resources already acquired',async()=>{
 const f=fixture();f.api.PDFWorker.create=(()=>{throw Error('worker create failed');})as typeof PDFJS.PDFWorker.create;
 await assert.rejects(async()=>Array.fromAsync(createPdfjsTextExtractor(f).extract(new Uint8Array([1]))),/worker create/);assert.equal(f.events.at(-1),'terminate');
 const later=fixture();later.api.getDocument=(()=>{throw Error('open failed');})as typeof PDFJS.getDocument;
 await assert.rejects(async()=>Array.fromAsync(createPdfjsTextExtractor(later).extract(new Uint8Array([1]))),/open failed/);assert.deepEqual(later.events.slice(-2),['worker.destroy','terminate']);
});
