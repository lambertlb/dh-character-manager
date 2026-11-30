import {readCompilationFailure} from '../reconstruction/recordIdentity.ts';
import type { PackModel } from '../contracts/model';
import type {
  CompilationIdentity, CompilerCandidateVerifier, CompilerCandidateVerificationResult,
  CompilerReleaseVerification,CompilerCandidateInput,CompilerFreshCandidateVerificationResult,PackCompilationPipeline,CompilerSourceDocument,PackCompilationResult,
  CompilerSavedSnapshot,CompilerCompiledOrigin,CompilerSavedSnapshotDecodeResult,CompilerSavedSnapshotEncodeResult,CompilerSourceManifestEntry,
} from '../contracts/browser';
import type { SourceDigest } from '../normalization/types';
import { canonicalSourceUrl,readCompilerSourceConfiguration } from './compilerSourceConfiguration';
import {readCompilerSourceDocuments} from './compilationReplay.ts';
import { decodeCanonicalModel } from './modelRootDecoder';
import { modelObject, modelIdentity, modelString, modelArray, modelMember } from './modelNestedDecoder';

function canonicalValue(value:unknown):unknown {
  if(Array.isArray(value))return value.map(canonicalValue);
  if(value!==null&&typeof value==='object')return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([key,child])=>[key,canonicalValue(child)]));
  return value;
}
export function encodeCompilerModel(model:PackModel):string {return JSON.stringify(canonicalValue(model));}

function freezePrivate(value:unknown):void {
  if (!value || typeof value!=='object') return;
  for (const child of Object.values(value)) freezePrivate(child);
  Object.freeze(value);
}

function releaseCopy(release:CompilerReleaseVerification):CompilerReleaseVerification {
  if(release.schemaVersion!==3)throw Error('Invalid compiler release authority');
  let policy:CompilationIdentity;
  try{policy=readIdentity(release.policy);}catch{throw Error('Invalid compiler release policy');}
  const copy:CompilerReleaseVerification={schemaVersion:3,policy};
  freezePrivate(copy);return copy;
}

/** Full unknown-to-model validation; no expected source/model digest authorizes cached imports. */
function decodeVerified(modelJson:string):CompilerCandidateVerificationResult {
  try {
    const model=decodeCanonicalModel(JSON.parse(modelJson));
    freezePrivate(model);
    return {kind:'verified',model,modelJson};
  } catch {
    return {kind:'rejected',reason:'malformed'};
  }
}

function cancelled(signal?:AbortSignal):boolean { return signal?.aborted===true; }

function digestString(value:unknown):string {
  const hash=modelString(value);
  if(!/^[a-f0-9]{64}$/u.test(hash))throw Error('Invalid snapshot digest');
  return hash;
}
function readIdentity(value:unknown):CompilationIdentity {
  const v=modelObject(value,['schemaVersion','sha256']);
  if(v.schemaVersion!==1)throw Error('Invalid snapshot policy schema');
  return {schemaVersion:1,sha256:digestString(v.sha256)};
}
function webUrl(value:unknown):string {
  const raw=modelIdentity(value);
  if(canonicalSourceUrl(raw)!==raw)throw Error('Noncanonical snapshot source URL');
  return raw;
}
function manifestEntry(value:unknown):CompilerSourceManifestEntry {
  const v=modelObject(value,['id','url','finalUrl','format','pdfSha256','markdownSha256']);
  const id=modelIdentity(v.id);
  if(!/^[a-f0-9]{32}$/u.test(id))throw Error('Invalid snapshot source ID');
  return {id,url:webUrl(v.url),finalUrl:webUrl(v.finalUrl),format:modelMember(v.format,['daggerheart-rules-v2','daggerheart-character-sheets-v2']),
    pdfSha256:digestString(v.pdfSha256),markdownSha256:digestString(v.markdownSha256)};
}
function readOrigin(value:unknown):CompilerCompiledOrigin {
  const raw=modelObject(value,['kind'],['sources','priorIdentity']);
  if(raw.kind==='legacy') {
    const v=modelObject(raw,['kind','priorIdentity']);
    return {kind:'legacy',priorIdentity:v.priorIdentity===null?null:readIdentity(v.priorIdentity)};
  }
  const v=modelObject(raw,['kind','sources']);
  modelMember(v.kind,['web']);
  const sources=modelArray(v.sources,manifestEntry);
  if(!sources.length||new Set(sources.map(source=>source.id)).size!==sources.length)throw Error('Invalid snapshot sources');
  if(new Set(sources.map(source=>new URL(source.url).href)).size!==sources.length)throw Error('Duplicate snapshot source URLs');
  return {kind:'web',sources};
}
function readSnapshot(value:unknown):CompilerSavedSnapshot {
  const v=modelObject(value,['schemaVersion','policy','origin','modelJson','modelSha256']);
  if(v.schemaVersion!==2)throw Error('Unsupported saved snapshot schema');
  const snapshot:CompilerSavedSnapshot={schemaVersion:2,policy:readIdentity(v.policy),origin:readOrigin(v.origin),
    modelJson:modelString(v.modelJson),modelSha256:digestString(v.modelSha256)};
  freezePrivate(snapshot);
  return snapshot;
}

export function createCompilerCandidateVerifier(input:{
  readonly digest:SourceDigest;
  readonly release:CompilerReleaseVerification;
  readonly replay:Pick<PackCompilationPipeline,'replay'>;
}):CompilerCandidateVerifier {
  const release=releaseCopy(input.release);
  const digest=input.digest;
  const identity:CompilationIdentity=release.policy;
  async function decode(modelJson:string,signal?:AbortSignal):Promise<CompilerCandidateVerificationResult> {
    if (cancelled(signal)) return {kind:'cancelled'};
    return decodeVerified(modelJson);
  }
  const replay=input.replay;
  function readCandidate(value:CompilerCandidateInput):PackCompilationResult {
    const raw=modelObject(value,['candidate','selection','documents']);
    const model=decodeCanonicalModel(raw.candidate);
    const selection=readCompilerSourceConfiguration(raw.selection);
    const documents=readCompilerSourceDocuments(raw.documents);
    if(selection.sources.length!==documents.length)throw Error('Mismatched source selection');
    selection.sources.forEach((source,index)=>{
      if(source.id!==documents[index].source.id||source.url!==documents[index].source.url)throw Error('Mismatched contributing source');
    });
    return {model,documents};
  }
  async function derive(value:PackCompilationResult,signal:AbortSignal):Promise<PackModel> {
    const result=await replay.replay({documents:value.documents,signal,onProgress(){}});
    signal.throwIfAborted();
    const model=decodeCanonicalModel(result.model);
    if(encodeCompilerModel(model)!==encodeCompilerModel(value.model))throw Error('Candidate differs from independently derived model');
    return model;
  }
  async function verifiedResult(model:PackModel,documents:readonly CompilerSourceDocument[],signal:AbortSignal):Promise<Extract<CompilerFreshCandidateVerificationResult,{kind:'verified'}>> {
    const sources:CompilerSourceManifestEntry[]=[];
    for(const document of documents){
      signal.throwIfAborted();
      const markdownSha256=await digest.sha256(new TextEncoder().encode(document.markdown));
      sources.push({...document.source,finalUrl:document.finalUrl,format:document.format,pdfSha256:document.pdfSha256,markdownSha256});
    }
    signal.throwIfAborted();
    const result:Extract<CompilerFreshCandidateVerificationResult,{kind:'verified'}>={kind:'verified',model,modelJson:encodeCompilerModel(model),origin:{kind:'web',sources},
      references:documents.filter(document=>document.format==='daggerheart-rules-v2').map(document=>({sourceId:document.source.id,markdown:document.markdown}))};
    freezePrivate(result);return result;
  }
  function rejectedDerivation(error:unknown):Extract<CompilerFreshCandidateVerificationResult,{kind:'rejected'}> {
    const failure=readCompilationFailure(error);
    const reason=failure?.code==='unsupported-mechanics'?'unsupported-mechanics':'verification';
    return {kind:'rejected',reason,...(failure?{error:failure}:{})};
  }
  async function verify(value:CompilerCandidateInput,signal?:AbortSignal):Promise<CompilerFreshCandidateVerificationResult> {
    if(cancelled(signal))return {kind:'cancelled'};
    let snapshot:PackCompilationResult;
    try{snapshot=readCandidate(value);}catch{return {kind:'rejected',reason:'malformed'};}
    const activeSignal=signal??new AbortController().signal;
    let model:PackModel;
    try{model=await derive(snapshot,activeSignal);}catch(error){
      if(cancelled(signal))return {kind:'cancelled'};
      return rejectedDerivation(error);
    }
    try{return await verifiedResult(model,snapshot.documents,activeSignal);}
    catch(error){if(cancelled(signal))return {kind:'cancelled'};throw error;}
  }
  async function decodeSnapshot(value:unknown,signal?:AbortSignal):Promise<CompilerSavedSnapshotDecodeResult> {
    if(cancelled(signal))return {kind:'cancelled'};
    let snapshot:CompilerSavedSnapshot;
    try { snapshot=readSnapshot(value); } catch { return {kind:'rejected',reason:'malformed'}; }
    if(snapshot.policy.sha256!==identity.sha256)return {kind:'rejected',reason:'policy'};
    const hash=await digest.sha256(new TextEncoder().encode(snapshot.modelJson));
    if(cancelled(signal))return {kind:'cancelled'};
    if(hash!==snapshot.modelSha256)return {kind:'rejected',reason:'integrity'};
    const result=await decode(snapshot.modelJson,signal);
    if(cancelled(signal))return {kind:'cancelled'};
    if(result.kind!=='verified')return result.kind==='cancelled'?result:{kind:'rejected',reason:'malformed'};
    return {...result,origin:snapshot.origin};
  }
  async function encodeSnapshot(model:PackModel,origin:CompilerCompiledOrigin,signal?:AbortSignal):Promise<CompilerSavedSnapshotEncodeResult> {
    if(cancelled(signal))return {kind:'cancelled'};
    const privateModel=decodeCanonicalModel(model),privateOrigin=readOrigin(origin);
    const modelJson=encodeCompilerModel(privateModel);
    const modelSha256=await digest.sha256(new TextEncoder().encode(modelJson));
    if(cancelled(signal))return {kind:'cancelled'};
    const snapshot:CompilerSavedSnapshot={schemaVersion:2,policy:identity,origin:privateOrigin,modelJson,modelSha256};
    freezePrivate(snapshot);
    return {kind:'encoded',snapshot};
  }
  return Object.freeze({identity,verify,decode,decodeSnapshot,encodeSnapshot});
}
