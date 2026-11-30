import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as nextTurn} from 'node:timers/promises';
import {createCompilerPage,createCompilerSourceList} from '../../../src/compiler/browser/compilerPage';
import type {CompilerBrowserRuntime,CompilerSessionSnapshot,CompilerResultSender,CompilerHandoffSnapshot} from '../../../src/compiler/contracts/browser';
import type {PackModel} from '../../../src/compiler/contracts/model';
import {installFakeDocument,findFakeElement,FakeDomElement} from '../../support/fakeDom';
const model:PackModel={meta:{id:'test',name:'Test',version:'1',description:'',compatibility:{minAppVersion:'1'}},traits:[{id:'strength',name:'Strength',description:'<script>source text</script>',quickUse:''}],classes:[],classFeatures:[],subclasses:[],externalRulesSections:[],ancestries:[],communities:[],domains:[],cards:[],weapons:[],armors:[],conditions:[],items:[],transformations:[],advancement:{tiers:[]}};
function fixture(development=false,handoff?:CompilerResultSender){
 const dom=installFakeDocument(),calls:unknown[]=[];
 const configuration={schemaVersion:1 as const,sources:[{id:'a'.repeat(32),url:'https://publisher.test/rules.pdf'}]};
 const base={mode:handoff?'application' as const:'direct' as const,runId:null,sourceConfiguration:{configuration,issue:null,persistenceWarning:false,statuses:[]}};
 let state:CompilerSessionSnapshot={...base,status:'idle'};const listeners=new Set<(value:CompilerSessionSnapshot)=>void>();
 const target=new EventTarget();let time=0;
 const runtime:CompilerBrowserRuntime={...(handoff?{handoff}:{}),
 session:{getSourceConfiguration:()=>configuration,addSource(url){calls.push(['add',url]);},editSource(id,url){calls.push(['edit',id,url]);},removeSource(id){calls.push(['remove',id]);},getSnapshot:()=>state,subscribe(fn){listeners.add(fn);return ()=>{calls.push('unsubscribe');listeners.delete(fn);};},async start(){calls.push('compile');},cancel(){calls.push('cancel');},dispose(){calls.push('dispose');}},
 inspection:{getCollections:()=>[{collection:'traits',count:1}],getRecords:()=>[{id:'strength',name:'Strength'}],getRecord:()=>model.traits[0]},
 };
 const page=createCompilerPage({root:dom.body as unknown as HTMLElement,runtime,host:target as unknown as Pick<Window,'addEventListener'|'removeEventListener'>,clock:{now:()=>time}});
 return {dom,calls,runtime,page,target,emit(value:any){state={...base,...value};for(const listener of listeners)listener(state);},time(value:number){time=value;},control(action:string){const element=findFakeElement(dom.body,e=>e.dataset.action===action);assert.ok(element,action);return element;},restore(){page.dispose();dom.restore();}};
}

test('production Page mounts source editing, delegates Compile/Cancel and exposes no obsolete Rebuild/Use or PDF chooser',async()=>{
 const f=fixture();try{
  f.control('compile').click();await nextTurn();assert.ok(f.calls.includes('compile'));f.control('cancel').click();assert.ok(f.calls.includes('cancel'));
  for(const action of ['rebuild','use-in-application','source-file'])assert.equal(findFakeElement(f.dom.body,node=>node.dataset.action===action),null);
  assert.equal(f.control('compile').textContent,'Import sources');f.control('source-add').click();assert.equal(f.control('compile').disabled,true);f.control('source-edit-url').value='https://new.test/rules.pdf';f.control('source-save').click();assert.deepEqual(f.calls.at(-1),['add','https://new.test/rules.pdf']);assert.equal(f.control('compile').disabled,false);
  f.target.dispatchEvent(new Event('pagehide'));assert.ok(f.calls.includes('dispose'));assert.ok(f.calls.includes('unsubscribe'));
 }finally{f.restore();}
});

test('direct Page preserves inspector control/selection/position and exact root text across progress and failure',()=>{
 const f=fixture();try{
  f.emit({status:'ready',candidate:model});const collection=f.control('collection'),record=f.control('record'),detail=f.control('record-detail');
  collection.value='traits';collection.dispatchEvent('change');record.value='strength';record.dispatchEvent('change');detail.scrollTop=42;
  assert.ok(detail.textContent.includes('<script>source text</script>'));assert.ok(f.control('meta-detail').textContent.includes('minAppVersion'));assert.ok(f.control('advancement-detail').textContent.includes('tiers'));
  f.emit({status:'running',candidate:model,progress:{stage:'normalize',sourceId:'rules',completedSources:0,totalSources:1}});
  f.emit({status:'failed',candidate:model,error:{code:'compile',stage:'assemble',message:'failed'}});
  assert.equal(f.control('record-detail'),detail);assert.equal(detail.scrollTop,42);assert.equal(f.control('record').value,'strength');assert.equal(findFakeElement(f.dom.body,node=>node.dataset.action==='reference'),null);
 }finally{f.restore();}
});

test('application Page renders connection readiness and never activates from a generic ready notification',async()=>{
 let ready=false,state:CompilerHandoffSnapshot={status:'opening',message:'Connecting'},listener:()=>void=()=>{};const sent:unknown[]=[];
 const handoff:CompilerResultSender={isReady:()=>ready,getSnapshot:()=>state,subscribe(fn){listener=()=>fn(state);return()=>{};},async send(value){sent.push(value);return 'accepted';},reportFailure(){sent.push('failure');},cancel(){sent.push('cancel');},dispose(){sent.push('dispose');}};
 const f=fixture(true,handoff);try{
  assert.equal(f.control('compile').disabled,true);ready=true;state={status:'waiting',message:'Connected'};listener();assert.equal(f.control('compile').disabled,false);
  f.control('compile').click();await nextTurn();f.emit({status:'ready',candidate:model});assert.deepEqual(sent,[]);
  assert.equal(findFakeElement(f.dom.body,node=>node.dataset.action==='use-in-application'),null);assert.equal(findFakeElement(f.dom.body,node=>node.dataset.action==='reference'),null);
  assert.equal(f.control('inspector').hidden,true);assert.equal(f.control('timings').hidden,true);
  f.emit({status:'failed',candidate:model,error:{code:'source-unavailable',stage:'retrieve',message:'Could not fetch'}});assert.deepEqual(sent,[]);
 }finally{f.restore();}
});

test('Page reports source-specific network/CORS diagnostics and handles public start rejection',async()=>{
 const f=fixture();try{
  f.runtime.session.start=async()=>{throw Error('already running');};f.control('compile').click();await nextTurn();assert.ok(f.dom.body.textContent.includes('already running'));
  f.emit({status:'failed',error:{code:'source-unavailable',stage:'retrieve',sourceId:'source-one',message:'Fetch failed'}});
  assert.match(f.control('status').textContent,/source-one/);assert.match(f.control('status').textContent,/CORS|network/);
 }finally{f.restore();}
});

test('Page distinguishes global rules checking from source reading without implying acceptance',()=>{
 const f=fixture();try{
  for(const stage of ['associate','interpreted','retained','deferred','assemble']){f.emit({status:'running',progress:{stage,completedSources:3,totalSources:3}});assert.match(f.control('status').textContent,/Checking imported rules/);assert.equal(f.control('compile').disabled,true);}
  f.emit({status:'running',progress:{stage:'parse',sourceId:'x',completedSources:0,totalSources:3}});assert.match(f.control('status').textContent,/Importing sources/);
 }finally{f.restore();}
});

test('Page keeps measured stage/total/cancellation timing without a cache rebuild path',async()=>{
 const f=fixture();try{
  f.time(10);f.control('compile').click();await nextTurn();f.time(20);f.emit({status:'running',progress:{stage:'retrieve',sourceId:'rules',completedSources:0,totalSources:1}});
  f.time(40);f.emit({status:'running',progress:{stage:'parse',sourceId:'rules',completedSources:0,totalSources:1}});f.time(50);f.control('cancel').click();f.time(60);f.emit({status:'cancelled'});
  assert.ok(f.control('timings').textContent.includes('Total: 50.0 ms'));assert.ok(f.control('timings').textContent.includes('Cancellation cleanup: 10.0 ms'));
 }finally{f.restore();}
});

test('direct snapshot downloads exact model and revokes its URL without changing owner state',async t=>{
 const f=fixture(true);try{
  let blob:Blob|undefined;const revoked:string[]=[];t.mock.method(URL,'createObjectURL',value=>{blob=value;return 'blob:test';});t.mock.method(URL,'revokeObjectURL',value=>revoked.push(value));
  f.emit({status:'ready',candidate:model});f.control('snapshot').click();assert.deepEqual(JSON.parse(await blob!.text()),model);assert.deepEqual(revoked,['blob:test']);assert.deepEqual(f.calls,[]);
 }finally{f.restore();}
});

test('direct empty inspection retains source/license navigation and actionable direct-mode explanation',()=>{
 const f=fixture();try{
  f.runtime.inspection.getCollections=()=>[{collection:'traits',count:0}];f.runtime.inspection.getRecords=()=>[];f.runtime.inspection.getRecord=()=>null;f.emit({status:'ready',candidate:{...model,traits:[]}});
  assert.ok(f.control('record-detail').textContent.includes('No records'));assert.match(f.dom.body.textContent,/Standalone.*Settings.*import/s);
  const link=findFakeElement(f.dom.body,node=>node.tagName==='a')!;assert.equal(Reflect.get(link,'target'),'_blank');assert.equal(Reflect.get(link,'rel'),'noopener');
 }finally{f.restore();}
});

function sourceTableFixture() {
  const dom=installFakeDocument(),calls:unknown[]=[],drafts:boolean[]=[];
  const a='a'.repeat(32),b='b'.repeat(32),c='c'.repeat(32);
  let state:CompilerSessionSnapshot={status:'idle',sourceConfiguration:{configuration:{schemaVersion:1,sources:[{id:a,url:'https://source.test/a'},{id:b,url:'https://source.test/b'}]},issue:null,persistenceWarning:false,statuses:[]}};
  let listener:(s:CompilerSessionSnapshot)=>void=()=>{};
  function sources(next:readonly {id:string;url:string}[]){state={...state,sourceConfiguration:{...state.sourceConfiguration!,configuration:{schemaVersion:1,sources:next}}};listener(state);}
  const session={getSnapshot:()=>state,getSourceConfiguration:()=>state.sourceConfiguration!.configuration,subscribe(fn:typeof listener){listener=fn;return ()=>{calls.push('unsubscribe');};},
    addSource(url:string){calls.push(['add',url]);if(!url.startsWith('https://'))throw Error('Invalid URL');sources([...state.sourceConfiguration!.configuration.sources,{id:c,url}]);},
    editSource(id:string,url:string){calls.push(['edit',id,url]);if(!url.startsWith('https://'))throw Error('Invalid URL');sources(state.sourceConfiguration!.configuration.sources.map(source=>source.id===id?{...source,url}:source));},
    removeSource(id:string){calls.push(['remove',id]);sources(state.sourceConfiguration!.configuration.sources.filter(source=>source.id!==id));}};
  const page=createCompilerSourceList({root:dom.body as unknown as HTMLElement,session,onDraftChanged:value=>drafts.push(value)});
  const find=(action:string)=>findFakeElement(dom.body,n=>n.dataset.action===action)!;
  const select=(id:string)=>{const row=findFakeElement(dom.body,n=>n.dataset.sourceId===id&&n.dataset.action==='source-row')!;assert.ok(row);findFakeElement(row,n=>n.dataset.action==='source-select')!.click();return row;};
  return {dom,calls,drafts,page,session,a,b,c,find,select,emit(value:Partial<CompilerSessionSnapshot>){state={...state,...value};listener(state);},state:()=>state,restore(){page.dispose();dom.restore();}};
}

test('source table selects one saved row, delegates inline keyboard/touch edits, and removes adjacent selection',()=>{
 const f=sourceTableFixture();try{
  assert.equal(f.find('source-edit').disabled,true);assert.equal(f.find('source-remove').disabled,true);
  const row=f.select(f.a);assert.equal(row.getAttribute('aria-selected'),'true');assert.equal(f.find('source-edit').disabled,false);
  f.find('source-edit').click();let field=f.find('source-edit-url');assert.equal(field.value,'https://source.test/a');
  field.value='https://edited.test/a';field.dispatchEvent('keydown',{key:'Enter'});assert.deepEqual(f.calls.at(-1),['edit',f.a,'https://edited.test/a']);assert.deepEqual(f.drafts,[true,false]);
  f.find('source-edit').click();field=f.find('source-edit-url');field.value='https://discarded.test';field.dispatchEvent('keydown',{key:'Escape'});assert.equal(f.calls.length,1);
  f.find('source-edit').click();f.find('source-edit-url').value='https://touch.test/a';f.find('source-save').click();assert.deepEqual(f.calls.at(-1),['edit',f.a,'https://touch.test/a']);
  f.find('source-edit').click();f.find('source-cancel').click();assert.equal(f.calls.length,2);
  f.find('source-remove').click();assert.deepEqual(f.calls.at(-1),['remove',f.a]);const selected=findFakeElement(f.dom.body,node=>node.dataset.sourceId===f.b&&node.dataset.action==='source-row')!;assert.equal(selected.getAttribute('aria-selected'),'true');
  f.find('source-remove').click();assert.equal(f.find('source-edit').disabled,true);assert.equal(f.find('source-remove').disabled,true);assert.equal(f.find('source-add').disabled,false);
 }finally{f.restore();}
});

test('one source draft preserves validation/focus/caret/scroll through live status and locks owner mutations',()=>{
 const f=sourceTableFixture();try{
  f.select(f.a);f.find('source-add').click();const draft=findFakeElement(f.dom.body,node=>node.dataset.action==='source-row'&&!node.dataset.sourceId)!;assert.equal(findFakeElement(draft,node=>node.dataset.action==='source-select')!.disabled,true);const field=f.find('source-edit-url');field.value='bad';field.focus();field.setSelectionRange(1,2);f.find('source-table-scroll').scrollTop=37;
  f.find('source-save').click();assert.match(f.find('source-error').textContent,/Invalid URL/);assert.equal(f.find('source-edit-url'),field);assert.equal(f.find('source-edit').disabled,true);
  const sourceConfiguration={...f.state().sourceConfiguration!,statuses:[{sourceId:f.a,name:'Rules',status:'complete' as const,format:'daggerheart-rules-v2' as const}]};
  f.emit({sourceConfiguration});assert.match(f.find('source-error').textContent,/Invalid URL/);assert.equal(field.value,'bad');assert.equal(Reflect.get(document,'activeElement'),field);assert.equal(field.selectionStart,1);assert.equal(f.find('source-table-scroll').scrollTop,37);
  f.emit({status:'running',progress:{stage:'retrieve',completedSources:0,totalSources:2}});assert.equal(field.disabled,true);const count=f.calls.length;f.find('source-save').click();f.find('source-remove').click();assert.equal(f.calls.length,count);
  f.emit({status:'idle'});field.value='https://new.test/c';f.find('source-save').click();assert.deepEqual(f.calls.at(-1),['add','https://new.test/c']);assert.equal(f.find('source-error').textContent,'');assert.deepEqual(f.drafts,[true,false]);
  assert.equal(f.find('source-edit').disabled,false);assert.doesNotMatch(f.dom.body.textContent,/Detected type|Rules \(SRD\)/);assert.ok(f.dom.body.textContent.includes('Read'));
 }finally{f.restore();}
});

test('source draft cancellation makes no owner mutation and disposal releases listeners and draft notification',()=>{
 const f=sourceTableFixture();try{
  const row=f.select(f.a);f.find('source-edit').click();const save=f.find('source-save');f.find('source-cancel').click();assert.deepEqual(f.calls,[]);
  f.find('source-add').click();f.page.dispose();assert.equal(f.drafts.at(-1),false);assert.ok(f.calls.includes('unsubscribe'));const count=f.calls.length;save.click();row.click();assert.equal(f.calls.length,count);
 }finally{f.restore();}
});

test('production direct launch retains inspection snapshot but retires temporary old-pack comparison',()=>{
 const direct=fixture(false);try{direct.emit({status:'ready',candidate:model});assert.ok(direct.control('snapshot'));assert.equal(findFakeElement(direct.dom.body,node=>node.dataset.action==='reference'),null);assert.equal(findFakeElement(direct.dom.body,node=>node.dataset.action==='comparison'),null);}finally{direct.restore();}
});
