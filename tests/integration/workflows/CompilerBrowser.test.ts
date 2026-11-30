import { nativeTestModelPath } from '../../nativeSourceInputs.mjs';
import {createCompilerCandidateVerifier} from '../../../src/compiler/runtime/compilerCandidateVerifier';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setImmediate as nextTurn} from 'node:timers/promises';
import type {PackModel} from '../../../src/compiler/contracts/model';
import {createSourceDigest} from '../../../src/compiler/normalization/sourceDigest';
import {encodeCompilerModel} from '../../../src/compiler/runtime/compilerCandidateVerifier';
import {createCompilerSourceFixture,compilerSourceDocuments} from '../../support/compilerSourceFixture';
import {createCompilerSession} from '../../../src/compiler/runtime/compilerSession';
import {createCompilerInspection} from '../../../src/compiler/browser/compilerInspection';
import {createCompilerPage} from '../../../src/compiler/browser/compilerPage';
import {readClassPackReadModel,readEquipmentViewCatalog} from '../../../src/app/packReadModels';
import {stableStructuralEqual} from '../../../src/app/managers/structuralEquality';
import {installFakeDocument,findFakeElement} from '../../support/fakeDom';

test('direct page composes real Session/source configuration/inspection without local candidate cache or activation',async()=>{
  const model:PackModel=JSON.parse(readFileSync(nativeTestModelPath(),'utf8'));
  let calls=0,ids=0;const documents=compilerSourceDocuments();
  const session=createCompilerSession({createRunId:()=> (++ids).toString(16).padStart(32,'0'),
    sourceConfiguration:{key:'direct-test',initialSources:documents.map(document=>document.source.url),storage:null,createId:()=> (++ids).toString(16).padStart(32,'0')},
    pipeline:{async compile(){calls++;return {model,documents};}}});
  const inspection=createCompilerInspection();
  const dom=installFakeDocument(),host=new EventTarget();
  const page=createCompilerPage({root:dom.body as unknown as HTMLElement,runtime:{session,inspection},host:host as unknown as Pick<Window,'addEventListener'|'removeEventListener'>,clock:{now:()=>0}});
  try{
    await session.start();assert.equal(session.getSnapshot().status,'ready');assert.equal(calls,1);assert.equal('documents'in session.getSnapshot(),false);
    assert.ok(dom.body.textContent.includes('classes: 13'));
    const selector=findFakeElement(dom.body,node=>node.dataset.action==='collection')!;selector.value='classes';selector.dispatchEvent('change');
    const record=findFakeElement(dom.body,node=>node.dataset.action==='record')!;record.value='bard';record.dispatchEvent('change');
    assert.ok(findFakeElement(dom.body,node=>node.dataset.action==='record-detail')!.textContent.includes('guidance'));
    assert.equal(findFakeElement(dom.body,node=>node.dataset.action==='reference'),null);
    assert.ok(findFakeElement(dom.body,node=>node.dataset.action==='snapshot'));
    await session.start();assert.equal(calls,2);assert.equal(inspection.getCollections(model).reduce((sum,value)=>sum+value.count,0),1074);
    host.dispatchEvent(new Event('pagehide'));await assert.rejects(session.start(),/disposed/i);
  }finally{page.dispose();dom.restore();}
});

test('source-list component persists via real Session and reopens intentional empty without network startup',async()=>{
  const {createCompilerSourceList}=await import('../../../src/compiler/browser/compilerPage');const values=new Map<string,string>();let counter=0,compiles=0;
  const sourceConfiguration={storage:{getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value);}},
    key:'sources',initialSources:['https://seed.test/rules.pdf'],createId:()=> (++counter).toString(16).padStart(32,'0')};
  const create=()=>createCompilerSession({sourceConfiguration,createRunId:()=> (++counter).toString(16).padStart(32,'0'),pipeline:{async compile(){compiles++;throw Error('No compile from editing');}}});
  const session=create(),dom=installFakeDocument(),page=createCompilerSourceList({root:dom.body as unknown as HTMLElement,session});
  const control=(action:string)=>{const node=findFakeElement(dom.body,n=>n.dataset.action===action);assert.ok(node,action);return node;};
  try{
    control('source-add').click();control('source-edit-url').value='https://new.test/supplement.pdf';control('source-save').click();control('source-edit').click();const edit=control('source-edit-url');edit.value='https://edited.test/rules.pdf';edit.focus();control('source-save').click();
    assert.equal(findFakeElement(dom.body,node=>node.dataset.action==='source-edit-url'),null);assert.equal(Reflect.get(document,'activeElement')?.type,'radio');const expected=session.getSourceConfiguration();assert.equal(expected.sources.length,2);
    page.dispose();session.dispose();const reopened=create();assert.deepEqual(reopened.getSourceConfiguration(),expected);for(const item of expected.sources)reopened.removeSource(item.id);
    const empty=create();assert.deepEqual(empty.getSourceConfiguration().sources,[]);await assert.rejects(empty.start(),/source/i);assert.equal(compiles,0);
    assert.deepEqual(Object.keys(JSON.parse(values.get('sources')!)).sort(),['schemaVersion','sources']);reopened.dispose();empty.dispose();
  }finally{page.dispose();session.dispose();dom.restore();}
});

test('source-free web acquisition normalizes once and binds the complete document through the real reader',async()=>{
 const {createWebSourceProvider}=await import('../../../src/compiler/runtime/browserSourceProvider');
 const {createSourceDocumentNormalizer}=await import('../../../src/compiler/normalization/normalizeSource');
 const {createNormalizedMarkdownReader}=await import('../../../src/compiler/reading/markdownReader');
 const profiles=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
 let extractions=0,closed=0;const labels=['name','heritage','strength','agility','finesse','instinct','presence','knowledge','evasion','armor','hope','stress'];
 const source={id:'unknown-source',url:'https://unknown.test/looks-like-rules.pdf'};
 const fetched=await createWebSourceProvider({fetch:async()=>({ok:true,status:200,url:'https://cdn.test/renamed.pdf',arrayBuffer:async()=>new Uint8Array([7,8]).buffer} as Response)}).retrieve(source,new AbortController().signal);
 const document=await createSourceDocumentNormalizer({async *extract(bytes){extractions++;assert.deepEqual([...bytes],[7,8]);try{yield {pageNumber:1,width:600,height:800,items:labels.map((text,index)=>({text,transform:[10,0,0,10,20,740-index*25] as const,width:70,height:10,direction:'ltr'}))};}finally{closed++;}}},profiles,createSourceDigest()).normalizeDocument({sourceId:fetched.source.id,bytes:fetched.bytes});
 const blocks=await Array.fromAsync(createNormalizedMarkdownReader(profiles).read({sourceId:source.id,binding:document,chunks:{async *[Symbol.asyncIterator](){yield document.markdown;}}}));
 assert.equal(document.format,'daggerheart-character-sheets-v2');assert.equal(extractions,1);assert.equal(closed,1);
 assert.equal(blocks[0].kind,'header');assert.equal(blocks.at(-1)?.kind,'complete');assert.ok(blocks.some(block=>block.kind==='paragraph'&&block.text==='heritage'));
});

test('source-free standalone external definition traverses one normalization and bound reconstruction without fabricated class context',async()=>{
 const {createSourceDocumentNormalizer}=await import('../../../src/compiler/normalization/normalizeSource');
 const {createNormalizedMarkdownReader}=await import('../../../src/compiler/reading/markdownReader');
 const {createSourceRecordReconstructor}=await import('../../../src/compiler/reconstruction/recordReconstructor');
 const profiles=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
 const text=(text:string,y:number,size=10)=>({text,width:text.length*5,height:size,direction:'ltr' as const,transform:[size,0,0,size,20,y] as const});
 let extractions=0;
 const normalizer=createSourceDocumentNormalizer({async *extract(){extractions++;yield {pageNumber:1,width:600,height:800,items:[text('NEW SHAPES',740,16),text('Choose a shape.',710),text('TIER 1',680,14),text('CLEVER CREATURE',650,12),text('(Fox, Newt, etc.)',625),text('Complete source option.',600)]};}},profiles,createSourceDigest());
 const document=await normalizer.normalizeDocument({sourceId:'arbitrary-runtime',bytes:new Uint8Array([1,2])});
 const owner=createSourceRecordReconstructor(createNormalizedMarkdownReader(profiles),profiles,profiles.profiles.find((p:any)=>p.role==='rules').recordSets.map((r:any)=>r.key));
 const result=await owner.reconstructContribution({sourceId:document.sourceId,binding:document,chunks:(async function*(){yield document.markdown;})()});
 assert.equal(extractions,1);assert.equal(result.facts.externalDefinitions.length,1);
 assert.equal(result.facts.externalDefinitions[0].definition.options?.[0].name,'Clever Creature');
 assert.equal(result.facts.externalDefinitions[0].sourceClassName,undefined);
 assert.ok(result.reconstruction.sourceParts.size>1);assert.match(document.markdown,/Choose a shape\./);
});

test('actual arbitrary-source compile and main replay preserve the complete model and accept supported new structural content',async()=>{
  const rebound=compilerSourceDocuments().map((document,index)=>{
    const id=(index+10).toString(16).repeat(32);
    assert.notEqual(id,document.source.id);
    const markdown=document.markdown.replace(
      '# '+document.source.id+'\n> source: '+document.source.id+'\n',
      '# '+id+'\n> source: '+id+'\n',
    );
    return {...document,source:{...document.source,id},markdown};
  });
  const f=createCompilerSourceFixture(rebound),signal=new AbortController().signal;
  const compiled=await f.pipeline.compile({selection:f.selection,signal,onProgress(){}});
  const baseline=JSON.parse(readFileSync(nativeTestModelPath(),'utf8'));
  const roots=(model:any)=>Object.fromEntries(Object.entries(model).map(([key,value])=>[key,Array.isArray(value)?[...value].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0):value]));
  assert.deepEqual(roots(compiled.model),roots(baseline));assert.equal(Object.values(compiled.model).filter(Array.isArray).flat().length,1074);
  assert.deepEqual(structuredClone(compiled.model),compiled.model);assert.deepEqual(JSON.parse(encodeCompilerModel(compiled.model)),compiled.model);
  const digest=createSourceDigest(),release={schemaVersion:3 as const,policy:{schemaVersion:1 as const,sha256:'a'.repeat(64)}};
  const verifier=createCompilerCandidateVerifier({digest,release,replay:f.pipeline});
  const verified=await verifier.verify({candidate:compiled.model,selection:f.selection,documents:compiled.documents},signal);
  assert.equal(verified.kind,'verified');if(verified.kind==='verified'){assert.deepEqual(verified.model,compiled.model);assert.equal(verified.references.length,1);assert.equal(verified.references[0].sourceId,f.documents[0].source.id);assert.ok(verified.references[0].markdown===f.documents[0].markdown,'Exact rebound rules Markdown');assert.deepEqual(verified.origin.sources.map(source=>source.id),f.selection.sources.map(source=>source.id));}
  const reversed=await f.pipeline.replay({documents:[...compiled.documents].reverse(),signal,onProgress(){}});assert.deepEqual(reversed.model,compiled.model);
  const header=(id:string)=>`# ${id}\n> source: ${id}\n> role: rules\n> driver-rules: 2.0\n> format: 3\n> normalization: 5\n> sha256: ${'e'.repeat(64)}\n> source-format: daggerheart-rules-v2\n\n`;
  const body='## EQUIPMENT\n\n### PRIMARY WEAPON TABLES\n\n### TIER 1 (LEVEL 1)\n\n| Name | Trait | Range | Damage | Burden | Feature |\n| --- | --- | --- | --- | --- | --- |\n| Unfamiliar Reedblade | Agility | Melee | d6 phy | One-Handed | - |\n\n> complete: 1\n';
  const supplement={source:{id:'4'.repeat(32),url:'https://new.test/unknown.pdf'},finalUrl:'https://new.test/unknown.pdf',format:'daggerheart-rules-v2' as const,pdfSha256:'e'.repeat(64),markdown:header('4'.repeat(32))+body};
  const added=await f.pipeline.replay({documents:[...f.documents,supplement],signal,onProgress(){}});assert.equal(added.model.weapons.length,compiled.model.weapons.length+1);assert.ok(added.model.weapons.some(weapon=>weapon.id==='unfamiliar-reedblade'));
  const copied={...supplement,source:{id:'5'.repeat(32),url:'https://copy.test/unknown.pdf'},finalUrl:'https://copy.test/unknown.pdf',markdown:header('5'.repeat(32))+body};
  const duplicate=await f.pipeline.replay({documents:[...f.documents,supplement,copied],signal,onProgress(){}});assert.deepEqual(duplicate.model,added.model);
  await assert.rejects(f.pipeline.replay({documents:[...f.documents,supplement,{...copied,markdown:copied.markdown.replace('d6 phy','d8 phy')}],signal,onProgress(){}}),(error:any)=>error.code==='content-conflict');
  const changed=structuredClone(f.documents);changed[0].markdown=changed[0].markdown.replace('Reliable: +1 to attack rolls','Reliable: +9 to attack rolls');
  await assert.rejects(f.pipeline.replay({documents:changed,signal,onProgress(){}}),(error:any)=>error.code==='unsupported-mechanics');
  const tampered={...compiled.model,meta:{...compiled.model.meta,name:'Tampered'}};
  assert.equal((await verifier.verify({candidate:tampered,selection:f.selection,documents:f.documents},signal)).kind,'rejected');
  const classes=(value:any)=>({...value,classes:value.classes.map((owner:any)=>({...owner,subclasses:[...owner.subclasses].sort((a:any,b:any)=>a.id<b.id?-1:a.id>b.id?1:0)}))});
  // The reviewed fixture uses canonical object-key order. Compare the view projections of the same encoded representation.
  const encodedModel=JSON.parse(encodeCompilerModel(compiled.model));
  assert.deepEqual(roots(classes(readClassPackReadModel(encodedModel))),roots(classes(readClassPackReadModel(baseline))));assert.deepEqual(roots(readEquipmentViewCatalog(compiled.model)),roots(readEquipmentViewCatalog(baseline)));
});

test('complete cached-model decoder preserves every accepted model field offline without release-hash admission', async () => {
  const {createCompilerCandidateVerifier} = await import('../../../src/compiler/runtime/compilerCandidateVerifier');
  const {readFile} = await import('node:fs/promises');
  const {createHash} = await import('node:crypto');
  const baseline = JSON.parse(await readFile(nativeTestModelPath(), 'utf8'));
  const release = {schemaVersion:3 as const,policy:{schemaVersion:1 as const,sha256:'a'.repeat(64)}};
  const verifier = createCompilerCandidateVerifier({release,digest:{async sha256(bytes){return createHash('sha256').update(bytes).digest('hex');}},replay:{async replay(){throw Error('Offline snapshot must not replay');}}});
  const result = await verifier.decode(JSON.stringify(baseline));
  assert.equal(result.kind, 'verified');
  if(result.kind!=='verified')return;
  assert.deepEqual(result.model,baseline);
  assert.deepEqual(JSON.parse(result.modelJson),baseline);
  const encoded=await verifier.encodeSnapshot(result.model,{kind:'legacy',priorIdentity:null});
  assert.equal(encoded.kind,'encoded');
  if(encoded.kind!=='encoded')return;
  const restored=await verifier.decodeSnapshot(encoded.snapshot);
  assert.equal(restored.kind,'verified');
  if(restored.kind==='verified')assert.deepEqual(restored.model,baseline);
});
