import type {CompilerSourceBinding} from '../driver/SourceInterpretationDriver.ts';
import type {CompilerSourceDocument,PackCompilationKernelDependencies,PackCompilationReplayInput,PackCompilationResult,CompilationProgress,CompilationStage} from '../contracts/browser.ts';
import type {SourceContributionInput,SourceRecordContribution} from '../contracts/source.ts';
import type {SheetSourceFacts} from '../contracts/sheets.ts';
import {freezeData,sourceDiagnostic} from '../reconstruction/recordIdentity.ts';
import {readCompilerSourceConfiguration,canonicalSourceUrl} from './compilerSourceConfiguration.ts';

function closed(value:unknown,keys:readonly string[]):Record<string,unknown> {
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid compilation document');
  const prototype=Object.getPrototypeOf(value);
  if(prototype!==Object.prototype&&prototype!==null)throw Error('Invalid compilation document prototype');
  if(Reflect.ownKeys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))throw Error('Invalid compilation document fields');
  return value as Record<string,unknown>;
}
function document(value:unknown):CompilerSourceDocument {
  const raw=closed(value,['source','finalUrl','format','pdfSha256','markdown']);
  const source=readCompilerSourceConfiguration({schemaVersion:1,sources:[raw.source]}).sources[0];
  if(typeof raw.finalUrl!=='string')throw Error('Invalid final source URL');
  if(raw.format!=='daggerheart-rules-v2'&&raw.format!=='daggerheart-character-sheets-v2')throw Error('Invalid source format');
  if(typeof raw.pdfSha256!=='string'||!/^[a-f0-9]{64}$/u.test(raw.pdfSha256))throw Error('Invalid observed PDF hash');
  if(typeof raw.markdown!=='string'||!raw.markdown.trim())throw Error('Empty normalized document');
  const finalUrl=canonicalSourceUrl(raw.finalUrl);
  if(finalUrl!==raw.finalUrl)throw Error('Expected canonical final source URL');
  return {source,finalUrl,format:raw.format,pdfSha256:raw.pdfSha256,markdown:raw.markdown};
}
export function readCompilerSourceDocuments(values:unknown):readonly CompilerSourceDocument[] {
  if(!Array.isArray(values)||!values.length)throw Error('Missing compilation documents');
  const result=Array.from(values,document);
  readCompilerSourceConfiguration({schemaVersion:1,sources:result.map(value=>value.source)});
  if(!result.some(value=>value.format==='daggerheart-rules-v2'))throw Error('Missing rules contribution');
  return freezeData(result);
}
function binding(value:CompilerSourceDocument):CompilerSourceBinding {
  return {sourceId:value.source.id,format:value.format,pdfSha256:value.pdfSha256};
}
async function consume<T>(value:CompilerSourceDocument,signal:AbortSignal,parse:(input:SourceContributionInput)=>Promise<T>):Promise<T> {
  let complete=false;
  async function* chunks():AsyncIterable<string> {signal.throwIfAborted();yield value.markdown;signal.throwIfAborted();complete=true;}
  const iterator=chunks()[Symbol.asyncIterator]();
  const input={sourceId:value.source.id,binding:binding(value),signal,chunks:{[Symbol.asyncIterator](){return iterator;}}};
  try {
    const result=await parse(input);
    signal.throwIfAborted();
    if(!complete)throw Error('Parser did not consume the complete normalized document');
    return result;
  } finally {await iterator.return?.();}
}
function checkContribution(value:SourceRecordContribution,source:CompilerSourceDocument):void {
  const expected=binding(source);
  if(value.binding.sourceId!==expected.sourceId||value.binding.format!==expected.format||value.binding.pdfSha256!==expected.pdfSha256)throw Error('Foreign reconstructed source binding');
}
/** Shared owner kernel; acquisition is deliberately absent from this helper. */
export function createCompilationReplay(input:PackCompilationKernelDependencies):Pick<import('../contracts/browser.ts').PackCompilationPipeline,'replay'>['replay'] {
  const {rules,sheets,merger,retained,assembler}=input;
  const meta=freezeData(structuredClone(input.meta));
  return async function replay(run:PackCompilationReplayInput):Promise<PackCompilationResult> {
    run={...run};
    run.signal.throwIfAborted();
    const sources=readCompilerSourceDocuments(run.documents),bindings=sources.map(binding);
    let progress:CompilationProgress={stage:'parse',completedSources:0,totalSources:sources.length};
    function stage(stage:CompilationStage,source?:CompilerSourceDocument):void {
      run.signal.throwIfAborted();
      progress=Object.freeze({stage,completedSources:progress.completedSources,totalSources:sources.length,...(source?{sourceId:source.source.id,format:source.format}:{})});
      run.onProgress(progress);run.signal.throwIfAborted();
    }
    try {
      const contributions:SourceRecordContribution[]=[],facts:SheetSourceFacts[]=[];
      for(const source of sources){
        stage('parse',source);
        if(source.format==='daggerheart-rules-v2'){
          const value=await consume(source,run.signal,value=>rules.reconstructContribution(value));
          checkContribution(value,source);contributions.push(value);
        }else{
          const value=await consume(source,run.signal,value=>sheets.parse(value));
          if(value.sourceId!==source.source.id)throw Error('Foreign parsed sheet source');
          facts.push(value);
        }
        progress={...progress,completedSources:progress.completedSources+1};
      }
      stage('associate');
      const aggregate=rules.aggregate({contributions});
      const associated=await sheets.associate({rules:aggregate.reconstruction,sources:facts,contributors:aggregate.contributors,bindings,signal:run.signal});
      const context={sourceReconstruction:associated.reconstruction,bindings,contributors:associated.contributors,signal:run.signal};
      stage('interpreted');
      const interpreted=await merger.merge({...context,reconstruction:associated.reconstruction});
      stage('retained');
      const resolved=await retained.resolve({...context,reconstruction:interpreted});
      stage('deferred');
      const deferred=sheets.resolveDeferredEquipment({reconstruction:resolved,sources:facts,facts:associated.facts});
      stage('assemble');
      const model=assembler.assemble({reconstruction:deferred.reconstruction,sheetFacts:deferred.facts,meta:structuredClone(meta),bindings,contributors:associated.contributors});
      stage('complete');
      return Object.freeze({model,documents:sources});
    }catch(error){
      run.signal.throwIfAborted();
      if(error instanceof Error&&'code' in error)throw error;
      throw sourceDiagnostic('invalid-content',error instanceof Error?error.message:String(error),progress.sourceId??'',progress.stage);
    }
  };
}
