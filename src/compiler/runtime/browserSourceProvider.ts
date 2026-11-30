import {sourceDiagnostic} from '../reconstruction/recordIdentity';
import {canonicalSourceUrl} from './compilerSourceConfiguration';
import type {CompilerWebSourceProvider} from '../contracts/browser';
import type {BrowserSourceProviderOptions,CompilerSourceProvider} from '../contracts/browser';

export function createBrowserSourceProvider(input:BrowserSourceProviderOptions):CompilerSourceProvider {
  const sources = structuredClone(input.sources);
  const ids = new Set(sources.map(source=>source.id));
  if (ids.size !== sources.length) throw new Error('Duplicate source configuration');
  const {environment,fetch:fetcher} = input;
  return Object.freeze({async load(source:Parameters<CompilerSourceProvider['load']>[0],signal:AbortSignal):Promise<Uint8Array> {
    signal.throwIfAborted();
    const configured = sources.find(item=>item.id===source.id);
    if (!configured) throw new Error('Unknown compiler source');
    const url = environment === 'development' ? '/'+configured.developmentPath : configured.publisherPdfUrl;
    if (!url) throw new Error('Missing publisher PDF URL');
    const bytes = await retrieve(url,signal,fetcher);
    signal.throwIfAborted();
    return new Uint8Array(bytes);
  }});
}
async function retrieve(url:string,signal:AbortSignal,fetcher:typeof fetch):Promise<ArrayBuffer> {
  const response = await fetcher(url,{signal,credentials:'omit'});
  if (!response.ok) throw new Error('PDF retrieval failed: HTTP '+response.status);
  return response.arrayBuffer();
}

function webUrl(url:string,sourceId:string):string {
 try{return canonicalSourceUrl(url);}catch(error){throw sourceDiagnostic('invalid-content',error instanceof Error?error.message:String(error),sourceId,'retrieve');}
}
export function createWebSourceProvider(input:{readonly fetch:typeof globalThis.fetch}):CompilerWebSourceProvider {
 const fetcher=input.fetch;
 return Object.freeze({async retrieve(source:Parameters<CompilerWebSourceProvider['retrieve']>[0],signal:AbortSignal){
   const sourceId=source.id;
   signal.throwIfAborted();
   const requested=Object.freeze({id:sourceId,url:webUrl(source.url,sourceId)});
   try {
    const response=await fetcher(requested.url,{signal,credentials:'omit'});
    signal.throwIfAborted();
    if(!response.ok)throw Error('PDF retrieval failed: HTTP '+response.status);
    const finalUrl=webUrl(response.url,sourceId);
    const bytes=new Uint8Array(await response.arrayBuffer()).slice();
    signal.throwIfAborted();
    return Object.freeze({source:requested,finalUrl,bytes});
   }catch(error){signal.throwIfAborted();if(error instanceof Error&&'code' in error)throw error;throw sourceDiagnostic('source-unavailable',error instanceof Error?error.message:String(error),sourceId,'retrieve');}
 }});
}
