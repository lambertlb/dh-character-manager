import type {CompilerHandoffMessage,CompilerHandoffSnapshot,CompilerResultSender,CompilerSenderOptions,CompilerSendResult,CompilerHandoffEndpoint,CompilerSubmission} from '../contracts/browser';
import {parseCompilerHandoffMessage,readCompilerHandoffEndpoint} from './compilerHandoffProtocol';

const cancellationFallback='Return to Settings. If this window stays open, close it manually.';

class ResultSender implements CompilerResultSender {
  readonly #options:CompilerSenderOptions;
  readonly #endpoint:CompilerHandoffEndpoint|null;
  readonly #observers=new Set<(state:CompilerHandoffSnapshot)=>void>();
  readonly #timers=new Set<number>();
  readonly #listener=(event:MessageEvent<unknown>)=>this.#receive(event);
  #snapshot:CompilerHandoffSnapshot=Object.freeze({status:'opening',message:'Connecting to the application.'});
  #active=false;
  #connected=false;
  #disposed=false;
  #sent=false;
  #runId:string|undefined;
  #cancelRequested=false;
  #deadline:number|undefined;
  #resolve:((result:CompilerSendResult)=>void)|undefined;

  constructor(options:CompilerSenderOptions){this.#options=options;this.#endpoint=readCompilerHandoffEndpoint(options.host);this.#initialize();}
  getSnapshot():CompilerHandoffSnapshot{return this.#snapshot;}
  subscribe(listener:(state:CompilerHandoffSnapshot)=>void):()=>void {
    if(this.#disposed)return ()=>{};
    this.#observers.add(listener);this.#observe(listener);
    return ()=>{this.#observers.delete(listener);};
  }
  #observe(listener:(state:CompilerHandoffSnapshot)=>void):void {try{listener(this.#snapshot);}catch{/* Observation does not own transfer. */}}
  #publish(status:CompilerHandoffSnapshot['status'],message:string):void {
    this.#snapshot=Object.freeze({status,message});for(const observer of this.#observers)this.#observe(observer);
  }
  #initialize():void {
    if(!this.#validConnection()){
      this.#publish('error','Standalone source import window: open this page from the application to transfer a candidate using HTTP, HTTPS, or the same saved application file.');return;
    }
    this.#active=true;
    this.#options.host.events.addEventListener('message',this.#listener);
    this.#deadline=this.#schedule(()=>this.#finish('unconfirmed','The application did not connect. Reopen the source import window from Settings.'),30000);
    this.#poll();
    if(!this.#post({schemaVersion:3,requestId:this.#options.requestId,kind:'ready'}))this.#finish('unconfirmed','Unable to contact the application. Reopen the source import window from Settings.');
  }
  #validConnection():boolean {
    if(!this.#options.opener)return false;
    if(!parseCompilerHandoffMessage({schemaVersion:3,kind:'ready',requestId:this.#options.requestId}))return false;
    if(!this.#endpoint)return false;
    const page=new URL(this.#options.host.pageUrl);
    return page.protocol!=='file:'||this.#fileRequest(page);
  }
  #fileRequest(page:URL):boolean {
    const modes=page.searchParams.getAll('mode');
    const ids=page.searchParams.getAll('requestId');
    return modes.length===1&&modes[0]==='compiler'&&ids.length===1&&ids[0]===this.#options.requestId;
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
      if(!this.#active)return;
      if(this.#options.opener?.closed){this.#finish(this.#resolve?'unconfirmed':'cancelled','The application window closed. Acceptance cannot be confirmed.');return;}
      this.#poll();
    },250);
  }
  #post(message:CompilerHandoffMessage):boolean {
    try{this.#options.opener?.postMessage(message,this.#endpoint?.targetOrigin??this.#options.host.origin);return true;}catch{return false;}
  }
  #matches(event:MessageEvent<unknown>):boolean {
    return this.#active&&event.source===this.#options.opener&&event.origin===this.#endpoint?.eventOrigin;
  }
  #receive(event:MessageEvent<unknown>):void {
    if(!this.#matches(event))return;
    const message=parseCompilerHandoffMessage(event.data);
    if(!message||message.requestId!==this.#options.requestId)return;
    this.#dispatch(message);
  }
  #dispatch(message:CompilerHandoffMessage<unknown,unknown,unknown>):void {
    if(message.kind==='request'){this.#connect();return;}
    if(message.kind==='cancel'){
      if(message.runId!==undefined&&message.runId!==this.#runId)return;
      this.#finish('cancelled','The application cancelled the request. '+cancellationFallback);return;
    }
    if(!this.#connected)return;
    if(message.kind==='ack'&&message.runId===this.#runId&&this.#resolve)this.#ack(message);
  }
  #connect():void {
    if(this.#connected)return;
    this.#connected=true;this.#clearDeadline();
    this.#publish('waiting','Connected. Choose Import sources to download, validate, and load the listed rules into the application.');
  }
  #ack(message:Extract<CompilerHandoffMessage,{kind:'ack'}>):void {
    if(message.accepted){this.#finish('accepted','Accepted by the application. If this window stays open, return to the application and close it manually.');return;}
    this.#finish('rejected',`${message.reason} Reopen the compiler from the application to retry.`);
  }
  isReady():boolean {return this.#active&&this.#connected&&!this.#disposed&&!this.#resolve&&this.#options.opener?.closed===false;}
  #snapshotSubmission(input:CompilerSubmission):CompilerSubmission|null {
    try{
      const value=structuredClone(input);
      const message={schemaVersion:3 as const,requestId:this.#options.requestId,kind:'result' as const,...value};
      return parseCompilerHandoffMessage(message)?value:null;
    }catch{return null;}
  }
  send(input:CompilerSubmission):Promise<CompilerSendResult> {
    if(!this.isReady())return Promise.resolve('unconfirmed');
    const value=this.#snapshotSubmission(input);
    if(!value){this.#finish('rejected','Invalid source import window run. Reopen the source import window from the application.');return Promise.resolve('rejected');}
    this.#runId=value.runId;
    const pending=new Promise<CompilerSendResult>(resolve=>{this.#resolve=resolve;});
    this.#sent=false;this.#cancelRequested=false;
    this.#deadline=this.#schedule(()=>this.#finish('unconfirmed','No acknowledgment arrived. Acceptance is unconfirmed; check the application before retrying.'),30000);
    this.#publish('verifying','Waiting for the application to verify and accept the candidate.');
    if(!this.#resolve)return pending;
    this.#sent=true;
    if(!this.#post({schemaVersion:3,requestId:this.#options.requestId,kind:'result',...value}))this.#finish('unconfirmed','Transfer could not be confirmed. Return to the application before retrying.');
    return pending;
  }
  reportFailure(reason:string):void {
    if(!this.#connected||this.#resolve||this.#disposed)return;
    const message:CompilerHandoffMessage={schemaVersion:3,requestId:this.#options.requestId,kind:'failure',reason:reason.trim().slice(0,512)};
    if(!parseCompilerHandoffMessage(message))return;
    if(!this.#post(message)){this.#finish('unconfirmed','Unable to report the source import failure. Reopen from the application.');return;}
    this.#publish('waiting','Source import failed. Retry source import here, or cancel and reopen from the application.');
  }
  cancel():void {
    if(!this.#active||this.#cancelRequested)return;
    this.#cancelRequested=true;
    this.#post({schemaVersion:3,requestId:this.#options.requestId,kind:'cancel',...(this.#sent&&this.#runId?{runId:this.#runId}:{})});
    if(!this.#resolve||!this.#sent){this.#finish('cancelled','Request cancelled. '+cancellationFallback);return;}
    this.#publish('verifying','Cancellation requested; waiting for the application acceptance outcome.');
  }
  #cleanup():void {
    this.#active=false;this.#connected=false;this.#runId=undefined;
    this.#options.host.events.removeEventListener('message',this.#listener);
    for(const timer of this.#timers)this.#options.host.timers.clearTimeout(timer);
    this.#timers.clear();this.#deadline=undefined;
  }
  #finish(result:CompilerSendResult,message:string):void {
    if(!this.#active)return;
    const resolve=this.#resolve;this.#resolve=undefined;this.#cleanup();
    const status=result==='accepted'?'accepted':result==='cancelled'?'cancelled':'error';
    this.#publish(status,message);resolve?.(result);
  }
  dispose():void {
    if(this.#disposed)return;
    this.#disposed=true;this.#observers.clear();
    this.#finish('unconfirmed','Connection disposed. Acceptance cannot be confirmed.');
    this.#cleanup();
  }
}
export function createCompilerResultSender(options:CompilerSenderOptions):CompilerResultSender {
  return new ResultSender(options);
}
