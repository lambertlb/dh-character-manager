import test from 'node:test';
import assert from 'node:assert/strict';
import {createPackCompilationPipeline} from '../../../src/compiler/runtime/packCompilationPipeline';
import type {PackModel} from '../../../src/compiler/contracts/model';
function variableFixture() {
  const events:string[]=[];
  const selection={schemaVersion:1 as const,sources:[{id:'1'.repeat(32),url:'https://example.test/rules.pdf'},{id:'2'.repeat(32),url:'https://example.test/sheets.pdf'}]};
  const bindings=selection.sources.map((source,index)=>({sourceId:source.id,format:index===0?'daggerheart-rules-v2':'daggerheart-character-sheets-v2',pdfSha256:'a'.repeat(64)}));
  const documents=selection.sources.map((source,index)=>({source:{...source},finalUrl:source.url,format:bindings[index].format,pdfSha256:bindings[index].pdfSha256,markdown:'complete '+source.id}));
  const reconstruction=()=>({records:[],sourceParts:new Map(),requestedRoutes:[]});
  const stages=Array.from({length:5},reconstruction);
  const facts={classGuides:[],associations:[],sectionChecks:[],classAdvancementRows:[],deferredEquipment:[],conditionalCarriers:[],tierContributors:[]};
  const model:PackModel={meta:{id:'test',name:'Test',version:'1',description:'',compatibility:{minAppVersion:'1'}},traits:[],classes:[],classFeatures:[],subclasses:[],externalRulesSections:[],ancestries:[],communities:[],domains:[],cards:[],weapons:[],armors:[],conditions:[],items:[],transformations:[],advancement:{tiers:[]}};
  const contributors=[{target:{collection:'classes',localId:'c',parentIds:[]},sources:[]}];
  async function consume(input:any){let text='';for await(const chunk of input.chunks)text+=chunk;assert.equal(text,'complete '+input.sourceId);}
  const kernel:any={meta:model.meta,
    rules:{async reconstructContribution(input:any){events.push('rules');await consume(input);return {binding:input.binding,reconstruction:stages[0],observedRoutes:[],facts:{},partSelectors:[]};},aggregate(input:any){events.push('aggregate');assert.equal(input.contributions.length,1);return {reconstruction:stages[0],contributors};}},
    sheets:{async parse(input:any){events.push('sheets');await consume(input);return {sourceId:input.sourceId,sections:[]};},async associate(input:any){events.push('associate');assert.equal(input.rules,stages[0]);assert.equal(input.contributors,contributors);assert.deepEqual(input.bindings,bindings);return {reconstruction:stages[1],facts,contributors};},resolveDeferredEquipment(input:any){events.push('deferred');assert.equal(input.reconstruction,stages[3]);assert.equal(input.facts,facts);return {reconstruction:stages[4],facts};}},
    merger:{async merge(input:any){events.push('merge');assert.equal(input.reconstruction,stages[1]);assert.equal(input.sourceReconstruction,stages[1]);assert.equal(input.contributors,contributors);return stages[2];}},
    retained:{async resolve(input:any){events.push('retained');assert.equal(input.reconstruction,stages[2]);assert.equal(input.sourceReconstruction,stages[1]);return stages[3];}},
    assembler:{assemble(input:any){events.push('assemble');assert.equal(input.reconstruction,stages[4]);assert.equal(input.sheetFacts,facts);assert.deepEqual(input.bindings,bindings);assert.equal(input.contributors,contributors);assert.deepEqual(input.meta,model.meta);assert.notEqual(input.meta,model.meta);return model;}}};
  const deps:any={...kernel,sourceProvider:{async retrieve(source:any){events.push('fetch:'+source.id);return {source,finalUrl:source.url,bytes:new Uint8Array([source.id===selection.sources[0].id?1:2])};}},
    normalizer:{async normalizeDocument(input:any){events.push('normalize:'+input.sourceId);const index=input.bytes[0]-1;return {...bindings[index],markdown:documents[index].markdown};}}};
  return {events,selection,documents,model,kernel,deps};
}

test('configured compile and acquisition-free replay share one typed stage kernel and exact document result',async()=>{
  const f=variableFixture();
  const pipeline:any=createPackCompilationPipeline(f.deps);
  const output=await pipeline.compile({selection:f.selection,signal:new AbortController().signal,onProgress(){}});
  assert.deepEqual(output,{model:f.model,documents:f.documents});
  assert.deepEqual(f.events.filter(e=>e.startsWith('fetch:')),f.selection.sources.map(s=>'fetch:'+s.id));
  assert.equal(f.events.filter(e=>e.startsWith('normalize:')).length,2);
  assert.deepEqual(f.events.slice(-8),['rules','sheets','aggregate','associate','merge','retained','deferred','assemble']);
  f.events.length=0;
  const replay:any=createPackCompilationPipeline(f.kernel);
  assert.equal('compile' in replay,false);
  assert.deepEqual(await replay.replay({documents:f.documents,signal:new AbortController().signal,onProgress(){}}),output);
  assert.equal(f.events.some(e=>e.startsWith('fetch:')||e.startsWith('normalize:')),false);
});

test('configured pipeline rejects invalid selection and replay envelopes before collaborator I/O',async()=>{
  const f=variableFixture();const pipeline:any=createPackCompilationPipeline(f.deps);
  for(const selection of [undefined,{schemaVersion:1,sources:[]},{...f.selection,sources:[f.selection.sources[0],f.selection.sources[0]]}]){
    await assert.rejects(pipeline.compile({selection,signal:new AbortController().signal,onProgress(){}}));
    assert.deepEqual(f.events,[]);
  }
  const replay:any=createPackCompilationPipeline(f.kernel);
  for(const documents of [[],[f.documents[0],f.documents[0]],[{...f.documents[0],extra:true}],[{...f.documents[0],format:'unknown'}],[{...f.documents[0],pdfSha256:'bad'}]]){
    await assert.rejects(replay.replay({documents,signal:new AbortController().signal,onProgress(){}}));
    assert.deepEqual(f.events,[]);
  }
});

test('pipeline snapshots selection and replay documents before awaiting and preserves exact abort reason',async()=>{
  const f=variableFixture();const expected=structuredClone(f.documents);let release!:()=>void;
  const original=f.deps.sourceProvider.retrieve;
  f.deps.sourceProvider.retrieve=async(source:any)=>{await new Promise<void>(done=>{release=done;});return original(source);};
  const pipeline:any=createPackCompilationPipeline(f.deps);
  const work=pipeline.compile({selection:f.selection,signal:new AbortController().signal,onProgress(){}});
  f.selection.sources[0].url='https://mutated.test/';f.selection.sources[1].url='https://mutated.test/two';
  release();await Promise.resolve();await Promise.resolve();
  // Each independently awaited fetch is released through its owning fake port.
  await new Promise<void>(done=>setImmediate(done));release();
  assert.deepEqual((await work).documents,expected);
  assert.equal(Object.isFrozen(f.selection.sources[0]),false);
  const replay:any=createPackCompilationPipeline(f.kernel);const abort=new AbortController(),reason={cancelled:'owned'};abort.abort(reason);
  await assert.rejects(replay.replay({documents:expected,signal:abort.signal,onProgress(){}}),error=>error===reason);
});

test('pipeline projects acquisition failures with the actual source and stage without partial assembly',async()=>{
  for(const stage of ['retrieve','normalize']){
    const f=variableFixture();
    if(stage==='retrieve')f.deps.sourceProvider.retrieve=async()=>{throw Error('network unavailable');};
    else f.deps.normalizer.normalizeDocument=async()=>{throw Error('invalid PDF content');};
    const pipeline:any=createPackCompilationPipeline(f.deps);
    await assert.rejects(pipeline.compile({selection:f.selection,signal:new AbortController().signal,onProgress(){}}),(error:any)=>{
      assert.equal(error.code,stage==='retrieve'?'source-unavailable':'invalid-content');
      assert.equal(error.stage,stage);assert.equal(error.sourceId,f.selection.sources[0].id);return true;
    });
    assert.equal(f.events.includes('assemble'),false);
  }
});

test('replay rejects incomplete or foreign parser results and preserves typed owner diagnostics',async()=>{
  for(const role of ['rules','sheets']){
    const f=variableFixture();
    if(role==='rules')f.kernel.rules.reconstructContribution=async(input:any)=>({binding:input.binding});
    else f.kernel.sheets.parse=async(input:any)=>({sourceId:input.sourceId,sections:[]});
    const replay:any=createPackCompilationPipeline(f.kernel);
    await assert.rejects(replay.replay({documents:f.documents,signal:new AbortController().signal,onProgress(){}}),/complete normalized document/);
    assert.equal(f.events.includes('assemble'),false);
  }
  const f=variableFixture(),owner={collection:'classes',parentIds:[],localId:'c'};
  const failure=Object.assign(Error('changed mechanic'),{code:'unsupported-mechanics',stage:'interpreted',sourceId:f.documents[0].source.id,owner,conflictingSourceIds:[f.documents[0].source.id]});
  f.kernel.merger.merge=async()=>{throw failure;};
  const replay:any=createPackCompilationPipeline(f.kernel);
  await assert.rejects(replay.replay({documents:f.documents,signal:new AbortController().signal,onProgress(){}}),error=>error===failure);
});

test('replay snapshots every document before a delayed parser and abort prevents subsequent owners',async()=>{
  const f=variableFixture();let release!:()=>void;
  const parse=f.kernel.rules.reconstructContribution;
  f.kernel.rules.reconstructContribution=async(input:any)=>{await new Promise<void>(done=>{release=done;});return parse(input);};
  const replay:any=createPackCompilationPipeline(f.kernel),expected=structuredClone(f.documents);
  const work=replay.replay({documents:f.documents,signal:new AbortController().signal,onProgress(){}});
  f.documents[1].markdown='mutated caller sheet';release();
  assert.deepEqual((await work).documents,expected);assert.equal(Object.isFrozen(f.documents[1]),false);
  const aborted=variableFixture(),abort=new AbortController(),reason={cancel:'between stages'};
  const original=aborted.kernel.merger.merge;
  aborted.kernel.merger.merge=async(input:any)=>{const result=await original(input);abort.abort(reason);return result;};
  const other:any=createPackCompilationPipeline(aborted.kernel);
  await assert.rejects(other.replay({documents:aborted.documents,signal:abort.signal,onProgress(){}}),error=>error===reason);
  assert.equal(aborted.events.includes('retained'),false);
});

test('configuration receiving boundary rejects nonplain, hidden and noncanonical serialized selection before I/O',async()=>{
  const f=variableFixture(),pipeline:any=createPackCompilationPipeline(f.deps);
  const malformed=[
    Object.assign(Object.create({inherited:true}),f.selection),
    Object.defineProperty({...f.selection},'hidden',{value:true}),
    {...f.selection,[Symbol('extra')]:true},
    {...f.selection,sources:[{...f.selection.sources[0],url:'https://EXAMPLE.test/rules.pdf'},f.selection.sources[1]]},
  ];
  for(const selection of malformed){
    await assert.rejects(pipeline.compile({selection,signal:new AbortController().signal,onProgress(){}}));
    assert.deepEqual(f.events,[]);
  }
});

test('replay closes document envelopes and refuses foreign acquisition and parser source ownership',async()=>{
  const malformed:any[]=[null,{},Object.assign(Object.create({inherited:true}),variableFixture().documents[0]),
    {...variableFixture().documents[0],finalUrl:1},{...variableFixture().documents[0],markdown:' '},
    {...variableFixture().documents[0],pdfSha256:1},variableFixture().documents[1]];
  for(const value of malformed){
    const f=variableFixture(),replay:any=createPackCompilationPipeline(f.kernel);
    await assert.rejects(replay.replay({documents:[value],signal:new AbortController().signal,onProgress(){}}));
    assert.deepEqual(f.events,[]);
  }
  const f=variableFixture();f.deps.sourceProvider.retrieve=async(source:any)=>({source:{...source,id:'f'.repeat(32)},finalUrl:source.url,bytes:new Uint8Array([1])});
  await assert.rejects((createPackCompilationPipeline(f.deps) as any).compile({selection:f.selection,signal:new AbortController().signal,onProgress(){}}),/foreign configured source/);
  assert.equal(f.events.some(e=>e.startsWith('normalize:')),false);
  const wrong=variableFixture();wrong.deps.normalizer.normalizeDocument=async()=>({sourceId:'foreign',format:'daggerheart-rules-v2',pdfSha256:'a'.repeat(64),markdown:'text'});
  await assert.rejects((createPackCompilationPipeline(wrong.deps) as any).compile({selection:wrong.selection,signal:new AbortController().signal,onProgress(){}}),/foreign source/);
  for(const kind of ['rules','sheets']){
    const bad=variableFixture();
    if(kind==='rules'){
      const parse=bad.kernel.rules.reconstructContribution;
      bad.kernel.rules.reconstructContribution=async(input:any)=>({...await parse(input),binding:{...input.binding,pdfSha256:'b'.repeat(64)}});
    }else{
      const parse=bad.kernel.sheets.parse;
      bad.kernel.sheets.parse=async(input:any)=>({...await parse(input),sourceId:'foreign'});
    }
    await assert.rejects((createPackCompilationPipeline(bad.kernel) as any).replay({documents:bad.documents,signal:new AbortController().signal,onProgress(){}}),/Foreign/);
    assert.equal(bad.events.includes('assemble'),false);
  }
});
