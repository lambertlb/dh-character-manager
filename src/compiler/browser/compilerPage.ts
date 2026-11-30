import type {CompilerPage,CompilerBrowserRuntime,CompilerSessionSnapshot,CompilerCollection,CompilationFailure,CompilerSourceStatus} from '../contracts/browser';
import type {PackModel} from '../contracts/model';
import {encodeCompilerModel} from '../runtime/compilerCandidateVerifier';

function element<K extends keyof HTMLElementTagNameMap>(tag:K,text?:string):HTMLElementTagNameMap[K] {
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  return node;
}
function control<K extends keyof HTMLElementTagNameMap>(tag:K,action:string,text?:string):HTMLElementTagNameMap[K] {
  const node=element(tag,text);node.dataset.action=action;return node;
}
function button(action:string,label:string):HTMLButtonElement {
  const node=control('button',action,label);node.type='button';return node;
}
function label(text:string,input:HTMLElement):HTMLLabelElement {
  const node=element('label');node.append(element('span',text),input);return node;
}
function details(title:string,content:HTMLElement):HTMLDetailsElement {
  const node=element('details');node.append(element('summary',title),content);return node;
}
function message(error:unknown):string {return error instanceof Error?error.message:String(error);}

export function createCompilerPage(input:{root:HTMLElement;runtime:CompilerBrowserRuntime;host:Pick<Window,'addEventListener'|'removeEventListener'>;clock:Pick<Performance,'now'>}):CompilerPage {
  const {root,runtime,host,clock}=input;
  root.classList.add('compiler-page');
  const cleanup:(()=>void)[]=[];
  let disposed=false;
  const application=runtime.session.getSnapshot().mode==='application';
  const developerMode=!application;
  let candidate:PackModel|undefined;
  let sourceDraft=false;
  const compile=button('compile','Import sources');
  const cancel=button('cancel','Cancel');
  const handoffStatus=control('p','handoff-status');handoffStatus.setAttribute('role','status');handoffStatus.setAttribute('aria-live','polite');
  const status=control('p','status','Ready to import sources.');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const timing=control('pre','timings');timing.hidden=application;
  const counts=control('p','counts');
  const collection=control('select','collection');
  const record=control('select','record');
  const recordDetail=control('pre','record-detail');
  const metaDetail=control('pre','meta-detail');
  const advancementDetail=control('pre','advancement-detail');
  const snapshot=button('snapshot','Download test snapshot');
  const inspector=control('section','inspector');
  inspector.append(element('h2','Candidate inspector'),counts,label('Collection',collection),label('Record',record),recordDetail,
    details('Release metadata',metaDetail),details('Advancement',advancementDetail));
  const developer=element('section');
  if(developerMode)developer.append(element('h2','Developer diagnostics'),snapshot);
  const actions=element('div');actions.className='actions';actions.append(compile,cancel);
  if(application)actions.append(handoffStatus);
  root.replaceChildren(element('h1','Import rules sources'),
    element('p',application?'Download and validate all listed sources, then load their rules into the application.':'Build an isolated rules candidate locally. Source import leaves your active pack and characters unchanged.'),
    sources(),actions,status,timing,inspector,developer);
  if(!application)root.append(element('p','Standalone inspection. Choose Import rules in application Settings to import these rules into the application.'));

  let startedAt:number|undefined;
  let cancelledAt:number|undefined;
  let stageAt=0;
  let stageName='';
  const measurements:string[]=[];
  function listen(target:HTMLElement,event:string,handler:EventListener):void {
    target.addEventListener(event,handler);
    cleanup.push(()=>target.removeEventListener(event,handler));
  }
  function sources():HTMLElement {
    const section=element('section');section.append(element('h2','Web sources'),
      element('p','Import sources fetches every configured URL. Format is detected from content; all sources must succeed together.'),
      element('p','Original Daggerheart editions: SRD © 2026 Critical Role LLC. All rights reserved. Core sheets © Darrington Press 2025. Hope & Fear sheets © Darrington Press 2026.'));
    const license=element('a','Darrington Press license information');license.href='https://www.darringtonpress.com/license';license.target='_blank';license.rel='noopener';section.append(license);
    const editor=element('div');editor.dataset.action='source-editor';section.append(editor);
    return section;
  }
  function currentCollection():CompilerCollection|undefined {
    return candidate&&runtime.inspection.getCollections(candidate).find(value=>value.collection===collection.value)?.collection;
  }
  function showRecord():void {
    if(!candidate)return;
    const selected=currentCollection();
    const value=selected?runtime.inspection.getRecord(candidate,selected,record.value):null;
    const position=recordDetail.scrollTop;
    recordDetail.textContent=value?JSON.stringify(value,null,2):'No records in this collection.';
    recordDetail.scrollTop=position;
  }
  function showRecords():void {
    const selected=currentCollection();
    if(!candidate||!selected)return;
    const previous=record.value;
    const options=runtime.inspection.getRecords(candidate,selected);
    record.replaceChildren(...options.map(value=>{const option=element('option',value.name);option.value=value.id;return option;}));
    record.value=options.find(value=>value.id===previous)?.id??options[0]?.id??'';
    showRecord();
  }
  function showCandidate(model:PackModel):void {
    if(candidate===model)return;
    candidate=model;
    const previous=collection.value;
    const summaries=runtime.inspection.getCollections(model);
    counts.textContent=summaries.map(value=>value.collection+': '+value.count).join(' · ');
    collection.replaceChildren(...summaries.map(value=>{const option=element('option',value.collection);option.value=value.collection;return option;}));
    collection.value=summaries.find(value=>value.collection===previous)?.collection??summaries[0]?.collection??'';
    metaDetail.textContent=JSON.stringify(model.meta,null,2);
    advancementDetail.textContent=JSON.stringify(model.advancement,null,2);
    showRecords();
  }
  function stageTiming(name:string):void {
    if(name===stageName)return;
    const now=clock.now();
    if(stageName)measurements.push(stageName+': '+(now-stageAt).toFixed(1)+' ms');
    stageName=name;stageAt=now;
  }
  function terminalTiming(state:CompilerSessionSnapshot):void {
    if(state.status==='running'||startedAt===undefined)return;
    stageTiming('');
    measurements.push('Total: '+(clock.now()-startedAt).toFixed(1)+' ms');
    if(cancelledAt!==undefined)measurements.push('Cancellation cleanup: '+(clock.now()-cancelledAt).toFixed(1)+' ms');
    startedAt=undefined;cancelledAt=undefined;
    timing.textContent=measurements.join('\n');
  }
  function showState(state:CompilerSessionSnapshot):void {
    if(disposed)return;
    showHandoff();
    if(!application&&state.candidate)showCandidate(state.candidate);
    inspector.hidden=application||!candidate;snapshot.disabled=!candidate;
    status.textContent=stateMessage(state);
    if(state.status==='running'){
      stageTiming(state.progress.stage+(state.progress.sourceId?' — '+state.progress.sourceId:''));
      timing.textContent=measurements.join('\n');
    }
    terminalTiming(state);
  }
  function showHandoff():void {
    if(disposed)return;
    const state=runtime.session.getSnapshot(),connection=runtime.handoff?.getSnapshot();
    const active=connection&&['opening','waiting','verifying'].includes(connection.status);
    cancel.disabled=state.status!=='running'&&!active;
    compile.disabled=compileUnavailable(state);
    handoffStatus.textContent=connection?.message??'';
  }
  function compileUnavailable(state:CompilerSessionSnapshot):boolean {
    if(sourceDraft)return true;
    if(state.status==='running')return true;
    if(!state.sourceConfiguration.configuration.sources.length||state.sourceConfiguration.issue==='malformed')return true;
    return application&&!runtime.handoff?.isReady();
  }
  async function begin():Promise<void> {
    startedAt=clock.now();stageName='';measurements.length=0;cancelledAt=undefined;
    try{await runtime.session.start();}catch(error){if(!disposed)status.textContent=message(error);}
  }
  function downloadSnapshot():void {
    if(!candidate)return;
    const url=URL.createObjectURL(new Blob([encodeCompilerModel(candidate)],{type:'application/json'}));
    const anchor=element('a');anchor.href=url;anchor.download='compiler-test-snapshot.json';anchor.click();URL.revokeObjectURL(url);
  }
  function dispose():void {
    if(disposed)return;disposed=true;
    for(const remove of cleanup)remove();
    unsubscribe();unsubscribeHandoff();host.removeEventListener('pagehide',dispose);sourceList.dispose();runtime.session.dispose();
  }
  listen(compile,'click',()=>{void begin();});
  listen(cancel,'click',()=>{cancelledAt=clock.now();runtime.session.cancel();});
  listen(collection,'change',showRecords);listen(record,'change',showRecord);
  if(developerMode)listen(snapshot,'click',downloadSnapshot);
  const sourceList=createCompilerSourceList({root:root.querySelector<HTMLElement>('[data-action="source-editor"]')!,session:runtime.session,onDraftChanged:hasDraft=>{sourceDraft=hasDraft;if(!disposed)compile.disabled=compileUnavailable(runtime.session.getSnapshot());}});
  const unsubscribe=runtime.session.subscribe(showState);
  const unsubscribeHandoff=runtime.handoff?.subscribe(showHandoff)??(()=>{});
  host.addEventListener('pagehide',dispose);showState(runtime.session.getSnapshot());
  return Object.freeze({dispose});
}
function stateMessage(state:CompilerSessionSnapshot):string {
  if(state.status==='running')return ['associate','interpreted','retained','deferred','assemble'].includes(state.progress.stage)?'Checking imported rules…':'Importing sources… '+state.progress.completedSources+'/'+state.progress.totalSources+' sources';
  if(state.status==='failed')return failureMessage(state.error);
  if(state.status==='cancelled')return 'Cancelled. Any previous usable candidate is preserved.';
  if(state.status==='ready')return state.mode==='application'?'Imported result accepted by the application.':'Candidate ready for isolated inspection.';
  return 'Ready to import sources.';
}

function failureMessage(error:CompilationFailure):string {
  const context=[error.sourceId?'Source '+error.sourceId:'',error.owner?'Owner '+error.owner.collection+'/'+error.owner.localId:''].filter(Boolean).join(' · ');
  if(error.code==='source-unavailable')return error.message+' '+context+' Fetch may fail because of CORS or network access. Check the source URL and choose Import sources to retry.';
  if(error.code==='connection')return error.message+' Reopen the source import window from Settings to reconnect.';
  return error.message+' '+context+' Review the source details and choose Import sources to retry.';
}

const sourceStatusLabels:Readonly<Record<CompilerSourceStatus['status'],string>>={configured:'Configured',fetching:'Downloading',detecting:'Detecting',parsing:'Reading',complete:'Read',failed:'Failed'};

/** Source-list presentation; all saved configuration and run locks belong to Session. */
export function createCompilerSourceList(input:{root:HTMLElement;session:Pick<import('../contracts/browser').CompilerSession,'getSnapshot'|'getSourceConfiguration'|'addSource'|'editSource'|'removeSource'|'subscribe'>;onDraftChanged?:(hasDraft:boolean)=>void}):CompilerPage {
  const {root,session}=input;
  const error=control('p','source-error');error.setAttribute('role','status');
  const scroll=control('div','source-table-scroll');scroll.className='source-table-scroll';
  const table=element('table'),head=element('thead'),heading=element('tr'),rows=element('tbody');
  for(const title of ['Select','Source URL','Status']){const cell=element('th',title);cell.scope='col';heading.append(cell);}
  head.append(heading);table.append(head,rows);scroll.append(table);
  const add=button('source-add','Add'),remove=button('source-remove','Remove'),edit=button('source-edit','Edit');
  const actions=element('div');actions.className='actions';actions.append(add,remove,edit);
  const nodes=new Map<string,HTMLElement>(),rowRemovers=new Map<HTMLElement,()=>void>();
  let selectedId:string|null=null,editingId:string|null=null,adding=false,disposed=false,commandError='';
  let draftRow:HTMLElement|undefined;
  let removeDraftListeners:(()=>void)|undefined;
  const hasDraft=()=>adding||editingId!==null;
  const busy=()=>session.getSnapshot().status==='running';
  function notifyDraft():void {try{input.onDraftChanged?.(hasDraft());}catch{/* A view observer cannot change the draft. */}}
  function listen(node:HTMLElement,type:string,action:(event:Event)=>void):()=>void {
    const handler=(event:Event)=>{if(!disposed)action(event);};
    node.addEventListener(type,handler);return ()=>node.removeEventListener(type,handler);
  }
  function cell(node:HTMLElement,action:string):HTMLElement {return node.querySelector<HTMLElement>('[data-action="'+action+'"]')!;}
  function select(id:string):void {if(busy()||hasDraft())return;selectedId=id;show(session.getSnapshot());}
  function createRow(source?:import('../contracts/browser').CompilerWebSource):HTMLElement {
    const node=control('tr','source-row');if(source)node.dataset.sourceId=source.id;
    const choice=element('td'),radio=control('input','source-select');radio.type='radio';radio.name='source-selection';radio.disabled=!source;
    radio.setAttribute('aria-label',source?'Select '+source.url:'Unsaved source');choice.append(radio);
    const url=control('td','source-url-cell'),status=control('td','source-status');
    node.append(choice,url,status);
    const choose=()=>{if(source)select(source.id);};
    const removers=[listen(node,'click',choose),listen(radio,'change',choose),listen(radio,'click',choose)];
    rowRemovers.set(node,()=>{for(const undo of removers)undo();});return node;
  }
  function discardRow(node:HTMLElement):void {rowRemovers.get(node)?.();rowRemovers.delete(node);node.remove();}
  function closeDraft(focus=true):void {
    if(!hasDraft())return;
    removeDraftListeners?.();removeDraftListeners=undefined;
    if(draftRow)discardRow(draftRow);
    if(editingId){const node=nodes.get(editingId);if(node)cell(node,'source-url-cell').replaceChildren();}
    draftRow=undefined;editingId=null;adding=false;commandError='';notifyDraft();
    if(!disposed){show(session.getSnapshot());if(focus)focusSelection();}
  }
  function focusSelection():void {
    const node=selectedId?nodes.get(selectedId):undefined;
    if(node)cell(node,'source-select').focus();else add.focus();
  }
  function renderDraft(node:HTMLElement,value:string):void {
    const field=control('input','source-edit-url');field.type='url';field.value=value;field.setAttribute('aria-label','Source URL');
    const save=button('source-save','Save'),cancel=button('source-cancel','Cancel');
    const removers=[listen(save,'click',saveDraft),listen(cancel,'click',()=>{if(!busy())closeDraft();}),listen(field,'keydown',event=>draftKey(event as KeyboardEvent))];
    removeDraftListeners=()=>{for(const undo of removers)undo();};
    cell(node,'source-url-cell').replaceChildren(field,save,cancel);field.focus();
  }
  function draftKey(event:KeyboardEvent):void {
    if(busy())return;
    if(event.key==='Enter'){event.preventDefault();saveDraft();}
    if(event.key==='Escape'){event.preventDefault();closeDraft();}
  }
  function openDraft(newSource:boolean):void {
    if(busy()||hasDraft())return;
    const source=session.getSourceConfiguration().sources.find(source=>source.id===selectedId);
    if(!newSource&&!source)return;
    adding=newSource;editingId=newSource?null:source!.id;commandError='';
    const node=newSource?createRow():nodes.get(source!.id)!;
    if(newSource){draftRow=node;rows.append(node);}
    notifyDraft();renderDraft(node,newSource?'':source!.url);show(session.getSnapshot());
  }
  function saveDraft():void {
    if(busy()||!hasDraft())return;
    const node=draftRow??nodes.get(editingId!)!,value=cell(node,'source-edit-url') as HTMLInputElement;
    const before=new Set(session.getSourceConfiguration().sources.map(source=>source.id));
    try{
      if(adding)session.addSource(value.value);else session.editSource(editingId!,value.value);
      if(adding)selectedId=session.getSourceConfiguration().sources.find(source=>!before.has(source.id))?.id??selectedId;
      closeDraft();
    }catch(value){commandError=message(value);show(session.getSnapshot());}
  }
  function removeSelected():void {
    if(busy()||hasDraft()||!selectedId)return;
    const sources=session.getSourceConfiguration().sources,index=sources.findIndex(source=>source.id===selectedId),id=selectedId;
    const adjacent=sources[index+1]??sources[index-1];
    try{session.removeSource(id);selectedId=adjacent?.id??null;commandError='';show(session.getSnapshot());focusSelection();}
    catch(value){commandError=message(value);show(session.getSnapshot());}
  }
  function updateRow(node:HTMLElement,source:import('../contracts/browser').CompilerWebSource,state:CompilerSessionSnapshot):void {
    const status=state.sourceConfiguration?.statuses.find(item=>item.sourceId===source.id);
    node.setAttribute('aria-selected',String(selectedId===source.id));
    const radio=cell(node,'source-select') as HTMLInputElement;radio.checked=selectedId===source.id;radio.disabled=busy()||hasDraft();radio.setAttribute('aria-label','Select '+source.url);
    if(editingId!==source.id)cell(node,'source-url-cell').textContent=source.url;
    cell(node,'source-status').textContent=status?sourceStatusLabels[status.status]:'Configured';
  }
  function lockDraft():void {
    const node=draftRow??nodes.get(editingId!);if(!node)return;
    for(const action of ['source-edit-url','source-save','source-cancel'])(cell(node,action) as HTMLInputElement).disabled=busy();
  }
  function reconcileRows(state:CompilerSessionSnapshot):void {
    const sources=state.sourceConfiguration!.configuration.sources,ids=new Set(sources.map(source=>source.id));
    if(selectedId&&!ids.has(selectedId))selectedId=null;
    for(const [id,node]of nodes){if(!ids.has(id)){discardRow(node);nodes.delete(id);}}
    if(editingId&&!ids.has(editingId))closeDraft(false);
    for(const source of sources){let node=nodes.get(source.id);if(!node){node=createRow(source);nodes.set(source.id,node);rows.append(node);}updateRow(node,source,state);}
  }
  function show(state:CompilerSessionSnapshot):void {
    if(disposed)return;
    const configured=state.sourceConfiguration;
    if(!configured){error.textContent='Source configuration is not enabled.';add.disabled=true;remove.disabled=true;edit.disabled=true;return;}
    reconcileRows(state);lockDraft();
    add.disabled=busy()||hasDraft();remove.disabled=add.disabled||selectedId===null;edit.disabled=remove.disabled;
    error.textContent=commandError||configurationMessage(configured);
  }
  const removers=[listen(add,'click',()=>openDraft(true)),listen(edit,'click',()=>openDraft(false)),listen(remove,'click',removeSelected)];
  root.replaceChildren(scroll,actions,error);
  const unsubscribe=session.subscribe(show);show(session.getSnapshot());
  return Object.freeze({dispose(){if(disposed)return;disposed=true;unsubscribe();closeDraft(false);for(const undo of removers)undo();for(const undo of rowRemovers.values())undo();rowRemovers.clear();}});
}
function configurationMessage(state:import('../contracts/browser').CompilerSourceConfigurationState):string {
  if(state.issue==='malformed')return 'The saved source list is unreadable. Adding a valid source replaces that list.';
  if(state.persistenceWarning)return 'Source list changes are available in memory but could not be saved.';
  return '';
}
