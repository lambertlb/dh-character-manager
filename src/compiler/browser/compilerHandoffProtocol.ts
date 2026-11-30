import type {CompilerHandoffMessage,CompilerHandoffHost,CompilerHandoffEndpoint} from '../contracts/browser';

function exactKeys(value:object,fields:readonly string[]):boolean {
  const expected=['schemaVersion','requestId','kind',...fields];
  return Reflect.ownKeys(value).length===expected.length&&expected.every(key=>Object.hasOwn(value,key));
}
function requestId(value:object):string|null {
  if(!('schemaVersion'in value)||value.schemaVersion!==3)return null;
  if(!('requestId'in value)||typeof value.requestId!=='string')return null;
  return /^[a-f0-9]{32}$/u.test(value.requestId)?value.requestId:null;
}
function runId(value:object,id:string):string|null {
  if(!('runId'in value)||typeof value.runId!=='string')return null;
  return /^[a-f0-9]{32}$/u.test(value.runId)&&value.runId!==id?value.runId:null;
}
function reason(value:object):string|null {
  if(!('reason'in value)||typeof value.reason!=='string')return null;
  return value.reason.trim()&&value.reason.length<=512?value.reason:null;
}
function acknowledgment(value:object,id:string):CompilerHandoffMessage<unknown,unknown,unknown>|null {
  const run=runId(value,id);
  if(!run||!('accepted'in value))return null;
  if(value.accepted===true&&exactKeys(value,['runId','accepted']))return {schemaVersion:3,requestId:id,kind:'ack',runId:run,accepted:true};
  if(value.accepted!==false||!exactKeys(value,['runId','accepted','reason']))return null;
  const text=reason(value);
  return text?{schemaVersion:3,requestId:id,kind:'ack',runId:run,accepted:false,reason:text}:null;
}
function result(value:object,id:string):CompilerHandoffMessage<unknown,unknown,unknown>|null {
  if(!exactKeys(value,['runId','model','selection','documents']))return null;
  const run=runId(value,id);
  if(!run||!('model'in value)||!('selection'in value)||!('documents'in value))return null;
  return {schemaVersion:3,requestId:id,kind:'result',runId:run,model:value.model,selection:value.selection,documents:value.documents};
}
function cancel(value:object,id:string):CompilerHandoffMessage<unknown,unknown,unknown>|null {
  if(!Object.hasOwn(value,'runId'))return exactKeys(value,[])?{schemaVersion:3,requestId:id,kind:'cancel'}:null;
  const run=runId(value,id);
  return run&&exactKeys(value,['runId'])?{schemaVersion:3,requestId:id,kind:'cancel',runId:run}:null;
}
function failure(value:object,id:string):CompilerHandoffMessage<unknown,unknown,unknown>|null {
  const text=reason(value);
  if(!text)return null;
  if(!Object.hasOwn(value,'runId'))return exactKeys(value,['reason'])?{schemaVersion:3,requestId:id,kind:'failure',reason:text}:null;
  const run=runId(value,id);
  return run&&exactKeys(value,['runId','reason'])?{schemaVersion:3,requestId:id,kind:'failure',runId:run,reason:text}:null;
}
function body(value:object,id:string):CompilerHandoffMessage<unknown,unknown,unknown>|null {
  if(!('kind'in value))return null;
  switch(value.kind){
    case 'ready':case 'request':return exactKeys(value,[])?{schemaVersion:3,requestId:id,kind:value.kind}:null;
    case 'cancel':return cancel(value,id);
    case 'result':return result(value,id);
    case 'ack':return acknowledgment(value,id);
    case 'failure':return failure(value,id);
    default:return null;
  }
}
export function parseCompilerHandoffMessage(value:unknown):CompilerHandoffMessage<unknown,unknown,unknown>|null {
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const prototype=Object.getPrototypeOf(value);
  if(prototype!==Object.prototype&&prototype!==null)return null;
  const id=requestId(value);return id?body(value,id):null;
}
export function createCompilerRequestId(crypto:Pick<Crypto,'getRandomValues'>):string {
  const bytes=new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes,value=>value.toString(16).padStart(2,'0')).join('');
}


function fileEndpoint(page:URL,origin:string):CompilerHandoffEndpoint|null {
  if(origin!=='null'||page.host!==''||!page.pathname.startsWith('/'))return null;
  return {targetOrigin:'*',eventOrigin:'null'};
}
function networkEndpoint(page:URL,origin:string):CompilerHandoffEndpoint|null {
  if(!['http:','https:'].includes(page.protocol)||page.origin!==origin)return null;
  return {targetOrigin:origin,eventOrigin:origin};
}
export function readCompilerHandoffEndpoint(host:Pick<CompilerHandoffHost,'origin'|'pageUrl'>):CompilerHandoffEndpoint|null {
  try{
    const page=new URL(host.pageUrl);
    if(page.username||page.password)return null;
    return page.protocol==='file:'?fileEndpoint(page,host.origin):networkEndpoint(page,host.origin);
  }catch{return null;}
}
