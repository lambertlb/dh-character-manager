import {readCompilationFailure,freezeData} from '../reconstruction/recordIdentity.ts';
import {CompilerSourceConfigurationStore} from './compilerSourceConfiguration.ts';
import type {CompilerSession,CompilerSessionOptions,CompilerSessionSnapshot,CompilerSourceStatus,CompilerSubmission,CompilationProgress,CompilationFailure} from '../contracts/browser.ts';
import type {PackModel} from '../contracts/model.ts';

export function createCompilerSession(input:CompilerSessionOptions):CompilerSession {
  const {pipeline,sender,createRunId}=input;
  const configuration=new CompilerSourceConfigurationStore(input.sourceConfiguration);
  const listeners=new Set<(state:CompilerSessionSnapshot)=>void>();
  const statuses=new Map<string,CompilerSourceStatus>();
  const usedRuns=new Set<string>();
  let active:AbortController|undefined,disposed=false,runId:string|null=null;
  let parsingSourceId:string|undefined;
  function context():Pick<CompilerSessionSnapshot,'mode'|'runId'|'sourceConfiguration'> {
    const state=configuration.getState();
    return {mode:sender?'application':'direct',runId,sourceConfiguration:Object.freeze({...state,
      statuses:Object.freeze(state.statuses.map(value=>statuses.get(value.sourceId)??value))})};
  }
  let snapshot:CompilerSessionSnapshot=Object.freeze({...context(),status:'idle'});
  function publish(state:CompilerSessionSnapshot):void {
    if(disposed)return;
    snapshot=Object.freeze({...state,...context()});
    for(const listener of listeners){try{listener(snapshot);}catch{/* Observation does not own a run. */}}
  }
  function progress(value:CompilationProgress,candidate:PackModel|undefined,controller:AbortController):void {
    if(disposed||controller.signal.aborted||active!==controller)return;
    finishParsedSource(value);
    updateSourceStatus(value);
    publish({...context(),status:'running',progress:Object.freeze({...value}),...(candidate?{candidate}:{})});
  }
  function finishParsedSource(value:CompilationProgress):void {
    if(parsingSourceId&&(value.stage!=='parse'||value.sourceId!==parsingSourceId)){
      const prior=statuses.get(parsingSourceId);
      if(prior)statuses.set(parsingSourceId,Object.freeze({...prior,status:'complete'}));
      parsingSourceId=undefined;
    }
    if(value.stage==='parse')parsingSourceId=value.sourceId;
  }
  function updateSourceStatus(value:CompilationProgress):void {
    if(!value.sourceId)return;
    const source=configuration.getState().statuses.find(source=>source.sourceId===value.sourceId);
    if(!source)return;
    const state:CompilerSourceStatus['status']=value.stage==='retrieve'?'fetching':value.stage==='normalize'?'detecting':'parsing';
    statuses.set(source.sourceId,Object.freeze({...source,format:value.format??statuses.get(source.sourceId)?.format??null,status:state}));
  }
  function completeSources(submission:CompilerSubmission):void {
    for(const document of submission.documents){
      statuses.set(document.source.id,Object.freeze({sourceId:document.source.id,name:document.source.url,format:document.format,status:'complete'}));
    }
  }
  function failure(error:unknown,candidate:PackModel|undefined):void {
    const value:CompilationFailure=readCompilationFailure(error)??{code:'compile',stage:'retrieve',message:error instanceof Error?error.message:String(error)};
    const source=value.sourceId?statuses.get(value.sourceId):undefined;
    if(source)statuses.set(source.sourceId,Object.freeze({...source,status:'failed'}));
    publish({...context(),status:'failed',error:freezeData(value),...(candidate?{candidate}:{})});
  }
  function requireMutable():void {
    if(disposed)throw Error('Source import session disposed');
    if(active)throw Error('Source import session already running');
  }
  function validateStart():void {
    requireMutable();
    const state=configuration.getState();
    if(state.issue==='malformed')throw Error('Source configuration is unreadable; Add a source to replace it');
    if(!state.configuration.sources.length)throw Error('Add at least one source before importing');
    if(sender&&!sender.isReady())throw Error('Application connection is not ready. Reopen the source import window from Settings.');
  }
  function nextRunId():string {
    const value=createRunId();
    if(!/^[a-f0-9]{32}$/u.test(value)||usedRuns.has(value))throw Error('Invalid or repeated source import window run ID');
    usedRuns.add(value);return value;
  }
  async function submit(submission:CompilerSubmission,controller:AbortController):Promise<void> {
    if(!sender)return;
    const result=await sender.send(submission);
    if(result==='accepted')return;
    controller.signal.throwIfAborted();
    if(result==='cancelled'){controller.abort();controller.signal.throwIfAborted();}
    throw {code:result==='rejected'?'verification':'connection',stage:'complete',message:sender.getSnapshot().message??'Application acceptance could not be confirmed.'};
  }
  async function run(controller:AbortController,candidate:PackModel|undefined):Promise<void> {
    controller.signal.throwIfAborted();
    const selection=freezeData(structuredClone(configuration.getState().configuration));
    const id=runId;
    if(id===null)throw Error('Missing source import window run ID');
    const result=await pipeline.compile({selection,signal:controller.signal,onProgress:value=>progress(value,candidate,controller)});
    controller.signal.throwIfAborted();
    const submission:CompilerSubmission=Object.freeze({...result,selection,runId:id});
    completeSources(submission);
    await submit(submission,controller);
    if(!sender)controller.signal.throwIfAborted();
    publish({...context(),status:'ready',candidate:result.model});
  }
  async function start():Promise<void> {
    validateStart();runId=nextRunId();statuses.clear();parsingSourceId=undefined;
    const controller=new AbortController();active=controller;
    const candidate=snapshot.candidate;
    try{
      progress({stage:'retrieve',completedSources:0,totalSources:configuration.getState().configuration.sources.length},candidate,controller);
      await run(controller,candidate);
    }catch(error){
      if(controller.signal.aborted)publish({...context(),status:'cancelled',...(candidate?{candidate}:{})});
      else{failure(error,candidate);sender?.reportFailure(snapshot.status==='failed'?snapshot.error.message:'Source import failed.');}
    }finally{active=undefined;}
  }
  return Object.freeze({
    getSnapshot:()=>snapshot,
    getSourceConfiguration(){if(disposed)throw Error('Source import session disposed');return configuration.getState().configuration;},
    addSource(url:string){requireMutable();configuration.add(url);statuses.clear();publish(snapshot);},
    editSource(id:string,url:string){requireMutable();if(configuration.edit(id,url)){statuses.clear();publish(snapshot);}},
    removeSource(id:string){requireMutable();configuration.remove(id);statuses.clear();publish(snapshot);},
    subscribe(listener:(state:CompilerSessionSnapshot)=>void){if(disposed)throw Error('Source import session disposed');listeners.add(listener);return ()=>{listeners.delete(listener);};},
    start,
    cancel(){active?.abort();sender?.cancel();if(!active&&sender)publish({...context(),status:'cancelled',...(snapshot.candidate?{candidate:snapshot.candidate}:{})});},
    dispose(){if(disposed)return;disposed=true;listeners.clear();active?.abort();sender?.dispose();},
  });
}
