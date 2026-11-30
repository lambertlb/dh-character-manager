import type {ApplicationBootstrap,ApplicationBootstrapOptions} from '../contracts/browser';
import {parseCompilerHandoffMessage} from './compilerHandoffProtocol';

function compilerRequest(url:URL):string|null {
  const request=url.searchParams.get('requestId');
  if (request!==null && !parseCompilerHandoffMessage({schemaVersion:3,kind:'request',requestId:request})) {
    throw new Error('Invalid source import window request selector.');
  }
  return request;
}
function selectedMode(url:URL):'main'|'compiler' {
  for (const key of ['mode','requestId']) {
    if (url.searchParams.getAll(key).length>1) throw new Error('Duplicate application mode selector.');
  }
  const mode=url.searchParams.get('mode');
  if (mode===null && !url.searchParams.has('requestId')) return 'main';
  if (mode!=='compiler') throw new Error('Unsupported application mode.');
  return 'compiler';
}
export function createApplicationBootstrap(options:ApplicationBootstrapOptions):ApplicationBootstrap {
  const controller=new AbortController();
  let disposed=false;
  let started:Promise<void>|undefined;
  let cleanup:(()=>void)|undefined;
  function dispose():void {
    if (disposed) return;
    disposed=true;
    controller.abort();
    options.host.removeEventListener('pagehide',dispose);
    const owned=cleanup;cleanup=undefined;owned?.();
  }
  async function initialize():Promise<void> {
    try {
      const url=new URL(options.url);
      const mode=selectedMode(url);
      const owned=mode==='main' ? await options.startMain(controller.signal)
        : await options.startCompiler(compilerRequest(url),controller.signal);
      if (disposed) owned();
      else cleanup=owned;
    } catch(error) {
      if (!disposed) options.showError(error instanceof Error ? error.message : 'Application initialization failed.');
    }
  }
  function start():Promise<void> {
    if (disposed) return Promise.resolve();
    if (!started) {
      let finish!:()=>void;
      let fail!:(reason:unknown)=>void;
      started=new Promise<void>((resolve,reject)=>{finish=resolve;fail=reject;});
      void initialize().then(finish,fail);
    }
    return started;
  }
  options.host.addEventListener('pagehide',dispose);
  return Object.freeze({start,dispose});
}
