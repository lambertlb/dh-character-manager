import type {PackCompilationDependencies,PackCompilationKernelDependencies,PackCompilationPipeline,PackCompilationInput,CompilerSourceDocument,CompilerWebSource} from '../contracts/browser.ts';
import {createCompilationReplay} from './compilationReplay.ts';
import {readCompilerSourceConfiguration,canonicalSourceUrl} from './compilerSourceConfiguration.ts';
import {sourceDiagnostic} from '../reconstruction/recordIdentity.ts';

async function sourceOperation<T>(stage:'retrieve'|'normalize',sourceId:string,signal:AbortSignal,work:()=>Promise<T>):Promise<T> {
  try{return await work();}
  catch(error){
    signal.throwIfAborted();
    if(error instanceof Error&&'code' in error)throw error;
    throw sourceDiagnostic(stage==='retrieve'?'source-unavailable':'invalid-content',error instanceof Error?error.message:String(error),sourceId,stage);
  }
}
async function acquire(source:CompilerWebSource,input:PackCompilationDependencies,run:PackCompilationInput,total:number,completed:number):Promise<CompilerSourceDocument> {
  function progress(stage:'retrieve'|'normalize'):void {
    run.signal.throwIfAborted();
    run.onProgress(Object.freeze({stage,sourceId:source.id,completedSources:completed,totalSources:total}));
    run.signal.throwIfAborted();
  }
  progress('retrieve');
  const fetched=await sourceOperation('retrieve',source.id,run.signal,()=>input.sourceProvider.retrieve(source,run.signal));
  run.signal.throwIfAborted();
  if(fetched.source.id!==source.id||fetched.source.url!==source.url)throw sourceDiagnostic('invalid-content','Retrieved a foreign configured source',source.id,'retrieve');
  const finalUrl=canonicalSourceUrl(fetched.finalUrl);
  progress('normalize');
  const normalized=await sourceOperation('normalize',source.id,run.signal,()=>input.normalizer.normalizeDocument({sourceId:source.id,bytes:fetched.bytes,signal:run.signal}));
  run.signal.throwIfAborted();
  if(normalized.sourceId!==source.id)throw sourceDiagnostic('invalid-content','Normalized a foreign source',source.id,'normalize');
  return {source,finalUrl,format:normalized.format,pdfSha256:normalized.pdfSha256,markdown:normalized.markdown};
}
export function createPackCompilationPipeline(input:PackCompilationDependencies):PackCompilationPipeline;
export function createPackCompilationPipeline(input:PackCompilationKernelDependencies):Pick<PackCompilationPipeline,'replay'>;
export function createPackCompilationPipeline(input:PackCompilationKernelDependencies|PackCompilationDependencies):Pick<PackCompilationPipeline,'replay'>|PackCompilationPipeline {
  const replay=createCompilationReplay(input);
  if(!('normalizer' in input)||!('sourceProvider' in input))return Object.freeze({replay});
  const deps={...input};
  return Object.freeze({replay,async compile(run:PackCompilationInput){
    run={...run};
    run.signal.throwIfAborted();
    const selection=readCompilerSourceConfiguration(run.selection);
    if(!selection.sources.length)throw sourceDiagnostic('invalid-content','Add at least one web source','', 'retrieve');
    const documents:CompilerSourceDocument[]=[];
    for(const source of selection.sources)documents.push(await acquire(source,deps,run,selection.sources.length,documents.length));
    return replay({documents,signal:run.signal,onProgress:run.onProgress});
  }});
}
