import {stableStructuralEqual} from '../../app/managers/structuralEquality.ts';
import type {CompiledPackAcceptanceResult} from '../../app/types';
import type {
  CompilerHandoffMessage,CompilerHandoffSnapshot,CompilerLaunchCoordinator,
  CompilerLaunchOptions,CompilerWindowHandle,CompilerHandoffEndpoint,
} from '../contracts/browser';
import {parseCompilerHandoffMessage,readCompilerHandoffEndpoint} from './compilerHandoffProtocol';

function advisory(value:string):string {return value.trim().slice(0,512)||'Unable to accept the imported candidate. Reopen the source import window to retry.';}

class LaunchCoordinator implements CompilerLaunchCoordinator {
  readonly #options:CompilerLaunchOptions;
  readonly #endpoint:CompilerHandoffEndpoint|null;
  readonly #observers=new Set<(state:CompilerHandoffSnapshot)=>void>();
  readonly #timers=new Set<number>();
  readonly #listener=(event:MessageEvent<unknown>)=>this.#receive(event);
  #snapshot:CompilerHandoffSnapshot=Object.freeze({status:'idle',message:null});
  #child:CompilerWindowHandle|null=null;
  #requestId='';
  #runId='';
  #pendingResult:Extract<CompilerHandoffMessage<unknown,unknown,unknown>,{kind:'result'}>|undefined;
  #generation=0;
  #running=false;
  #connected=false;
  #accepting=false;
  #disposed=false;
  #controller:AbortController|undefined;
  #deadline:number|undefined;
  #stopStatus:'cancelled'|'error'|undefined;
  #stopMessage='';

  constructor(options:CompilerLaunchOptions){this.#options=options;this.#endpoint=readCompilerHandoffEndpoint(options.host);}
  getSnapshot():CompilerHandoffSnapshot{return this.#snapshot;}
  subscribe(listener:(state:CompilerHandoffSnapshot)=>void):()=>void {
    if(this.#disposed)return ()=>{};
    this.#observers.add(listener);this.#observe(listener);
    return ()=>{this.#observers.delete(listener);};
  }
  #observe(listener:(state:CompilerHandoffSnapshot)=>void):void {try{listener(this.#snapshot);}catch{/* Observers do not own the operation. */}}
  #publish(status:CompilerHandoffSnapshot['status'],message:string|null):void {
    this.#snapshot=Object.freeze({status,message});
    for(const listener of this.#observers)this.#observe(listener);
  }
  launch():void {
    if(this.#disposed||this.#running)return;
    try{this.#launch();}
    catch(error){this.#finish('error',error instanceof Error?error.message:'Unable to open the source import window.');}
  }
  #launch():void {
    const url=this.#launchUrl();
    this.#running=true;this.#generation++;
    const generation=this.#generation;
    this.#options.host.events.addEventListener('message',this.#listener);
    this.#publish('opening','Opening the source import window.');
    if(!this.#current(generation))return;
    this.#child=this.#options.host.open(url);
    if(!this.#child)throw Error('The source import window was blocked. Allow popups and try Import rules again.');
    this.#deadline=this.#schedule(()=>this.#stopWaiting('error','The source import window did not connect. Reopen it to retry.'),30000);
    this.#poll();
  }
  #launchUrl():string {
    if(!this.#endpoint)throw Error('Source import transfer requires a valid HTTP, HTTPS, or local saved application URL.');
    const page=new URL(this.#options.host.pageUrl);
    const url=new URL(this.#options.compilerUrl,page);
    this.#validateLaunch(url,page);
    this.#requestId=this.#options.host.createRequestId();
    if(!parseCompilerHandoffMessage({schemaVersion:3,kind:'request',requestId:this.#requestId}))throw Error('Unable to create a valid source import window request.');
    url.searchParams.set('mode','compiler');url.searchParams.set('requestId',this.#requestId);
    return url.href;
  }
  #validateLaunch(url:URL,page:URL):void {
    if(url.username||url.password)throw Error('The source import window URL must not contain credentials.');
    if(page.protocol==='file:'){
      if(url.protocol!=='file:'||url.host!==''||url.pathname!==page.pathname)throw Error('The source import window must use the same local saved application file.');
      return;
    }
    if(!['http:','https:'].includes(url.protocol)||url.origin!==page.origin)throw Error('The source import window URL must use this HTTP or HTTPS application origin.');
  }
  #schedule(callback:()=>void,delay:number):number {
    const timer=this.#options.host.timers.setTimeout(()=>{this.#timers.delete(timer);callback();},delay);
    this.#timers.add(timer);return timer;
  }
  #clearDeadline():void {
    if(this.#deadline===undefined)return;
    this.#options.host.timers.clearTimeout(this.#deadline);this.#timers.delete(this.#deadline);this.#deadline=undefined;
  }
  #poll():void {
    this.#schedule(()=>{
      if(!this.#running)return;
      if(this.#child?.closed){this.#requestStop('cancelled','The source import window was closed.');return;}
      this.#poll();
    },250);
  }
  #matches(event:MessageEvent<unknown>):boolean {
    return this.#running&&event.source===this.#child&&event.origin===this.#endpoint?.eventOrigin;
  }
  #receive(event:MessageEvent<unknown>):void {
    if(!this.#matches(event))return;
    const message=parseCompilerHandoffMessage(event.data);
    if(!message||message.requestId!==this.#requestId)return;
    this.#dispatch(message);
  }
  #dispatch(message:CompilerHandoffMessage<unknown,unknown,unknown>):void {
    if(message.kind==='ready'){this.#connect();return;}
    if(!this.#connected)return;
    if(message.kind==='cancel'){this.#cancelMessage(message);return;}
    if(this.#accepting){if(message.kind==='result')this.#duplicate(message);return;}
    if(message.kind==='failure'){this.#publish('waiting',`Source import reported: ${message.reason} Retry there, or cancel and reopen.`);return;}
    if(message.kind==='result')this.#accept(message);
  }
  #cancelMessage(message:Extract<CompilerHandoffMessage<unknown,unknown,unknown>,{kind:'cancel'}>):void {
    if(message.runId!==undefined&&message.runId!==this.#runId)return;
    this.cancel();
  }
  #connect():void {
    if(this.#connected)return;
    this.#connected=true;this.#clearDeadline();
    if(!this.#post({schemaVersion:3,requestId:this.#requestId,kind:'request'})){
      this.#finish('error','Unable to connect to the source import window. Reopen it to retry.');return;
    }
    this.#publish('waiting','Choose Import sources to download, validate, and load the listed rules into the application.');
  }
  #post(message:CompilerHandoffMessage<unknown,unknown,unknown>):boolean {
    try{this.#child?.postMessage(message,this.#endpoint?.targetOrigin??this.#options.host.origin);return true;}
    catch{return false;}
  }
  #duplicate(message:Extract<CompilerHandoffMessage<unknown,unknown,unknown>,{kind:'result'}>):void {
    if(message.runId!==this.#runId)return;
    let matches=false;
    try{matches=stableStructuralEqual(message,this.#pendingResult);}catch{/* Uncomparable data cannot replace the original run. */}
    if(!matches)this.#requestStop('error','Conflicting duplicate source import window run. Reopen the source import window to retry.');
  }
  #accept(message:Extract<CompilerHandoffMessage<unknown,unknown,unknown>,{kind:'result'}>):void {
    this.#runId=message.runId;
    try{this.#pendingResult=structuredClone(message);}catch{this.#reject('The source import window sent an uncloneable result.');return;}
    this.#accepting=true;
    const controller=new AbortController(),generation=this.#generation;
    this.#controller=controller;this.#stopStatus=undefined;this.#stopMessage='';
    this.#deadline=this.#schedule(()=>this.#requestStop('error','Imported acceptance timed out. Reopen the source import window to retry.'),30000);
    this.#publish('verifying','Verifying and accepting the imported candidate.');
    if(!this.#current(generation))return;
    if(controller.signal.aborted){this.#complete({kind:'cancelled'});return;}
    void this.#attempt(this.#pendingResult,generation,controller.signal);
  }
  #current(generation:number):boolean{return !this.#disposed&&this.#running&&generation===this.#generation;}
  async #attempt(message:Extract<CompilerHandoffMessage<unknown,unknown,unknown>,{kind:'result'}>,generation:number,signal:AbortSignal):Promise<void> {
    try{
      const result=await this.#options.packManager.acceptCompiledPack({candidate:message.model,selection:message.selection,documents:message.documents,signal});
      if(this.#current(generation))this.#complete(result);
    }catch(error){
      if(!this.#current(generation))return;
      const reason=error instanceof Error?error.message:'Imported acceptance failed.';
      this.#reject(reason);
    }
  }
  #complete(result:CompiledPackAcceptanceResult):void {
    if(result.kind==='accepted'){this.#accepted();return;}
    if(result.kind==='rejected'){this.#reject(result.message);return;}
    this.#post({schemaVersion:3,requestId:this.#requestId,kind:'cancel',...(this.#runId?{runId:this.#runId}:{})});
    this.#finish(this.#stopStatus??'cancelled',this.#stopMessage||'Imported acceptance was cancelled; the previous pack remains usable.');
  }
  #accepted():void {
    this.#post({schemaVersion:3,requestId:this.#requestId,kind:'ack',runId:this.#runId,accepted:true});
    this.#finish('accepted','Imported pack accepted.');
  }
  #reject(value:string):void {
    const reason=advisory(value);
    this.#post({schemaVersion:3,requestId:this.#requestId,kind:'ack',runId:this.#runId,accepted:false,reason});
    this.#finish('error',`${reason} Reopen the compiler to retry.`);
  }
  #requestStop(status:'cancelled'|'error',message:string):void {
    if(!this.#accepting){this.#stopWaiting(status,message);return;}
    if(this.#stopStatus!==undefined)return;
    this.#stopStatus=status;this.#stopMessage=message;
    this.#controller?.abort();this.#clearDeadline();
    this.#publish('verifying','Cancellation requested; waiting for the acceptance outcome.');
  }
  #stopWaiting(status:'cancelled'|'error',message:string):void {
    this.#post({schemaVersion:3,requestId:this.#requestId,kind:'cancel',...(this.#runId?{runId:this.#runId}:{})});this.#finish(status,message);
  }
  #cleanup():void {
    this.#options.host.events.removeEventListener('message',this.#listener);
    for(const timer of this.#timers)this.#options.host.timers.clearTimeout(timer);
    this.#timers.clear();this.#deadline=undefined;this.#running=false;this.#connected=false;this.#accepting=false;
    this.#child=null;this.#controller=undefined;this.#runId='';this.#pendingResult=undefined;
  }
  #finish(status:CompilerHandoffSnapshot['status'],message:string):void {
    const child=this.#child;
    this.#cleanup();
    if((status==='accepted'||status==='cancelled')&&child&&!child.closed){
      try{child.close();}catch{/* Settings still has the authoritative result. */}
      message+=' If the source import window remains open, return here and close that window manually.';
    }
    this.#publish(status,message);
  }
  cancel():void {if(this.#running)this.#requestStop('cancelled','Source import request cancelled; the previous pack remains usable.');}
  dispose():void {
    if(this.#disposed)return;
    this.#disposed=true;this.#generation++;this.#controller?.abort();this.#cleanup();this.#observers.clear();
  }
}
export function createCompilerLaunchCoordinator(options:CompilerLaunchOptions):CompilerLaunchCoordinator {
  return new LaunchCoordinator(options);
}
