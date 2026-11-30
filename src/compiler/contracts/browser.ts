import type { DriverSource, SourceInterpretationDriver } from '../driver/SourceInterpretationDriver';
import type { PackModel, PackModelMeta, SourcePackModelAssembler } from './model';
import type { CompilerDocumentNormalizer } from '../normalization/types';
import type { SourceContributionReconstructor } from './source';
import type { CompatibleSourceSheetReconstructor } from './sheets';
import type { SourceInterpretedMetadataMerger } from './metadata';
import type { SourceRetainedMetadataResolver } from './retained';

export type CompilationStage = 'cache'|'retrieve'|'normalize'|'parse'|'associate'|'interpreted'|'retained'|'deferred'|'assemble'|'complete';
export interface CompilationProgress {
  readonly stage: CompilationStage;
  readonly sourceId?: string;
  readonly format?: CompilerDocumentFormat;
  readonly completedSources: number;
  readonly totalSources: number;
}
export interface CompilationFailure {
  readonly owner?:import('./metadata').CanonicalTargetAddress;
  readonly conflictingSourceIds?:readonly string[];
  readonly code: 'configuration'|'verification'|'persistence'|'connection'|'source-unavailable'|'compile'|'release-mismatch'|'unsupported-mechanics'|'unsupported-format'|'ambiguous-format'|'invalid-content'|'content-conflict';
  readonly message: string;
  readonly stage: CompilationStage;
  readonly sourceId?: string;
}
export interface CompilationIdentity { readonly schemaVersion: 1; readonly sha256: string }
export interface CompilerReleaseProvenance {
  readonly sourceFormatVersion:3;
  readonly normalizationRulesVersion:number;
  readonly driverSchemaVersion:3;
  readonly rulesVersion:string;
  readonly releaseMetaSha256:string;
  readonly files:readonly {readonly path:string;readonly sha256:string}[];
}
export interface SrdMarkdownReference {readonly sourceId:string;readonly markdown:string}
export interface CompilerSourceDocument {
  readonly source:CompilerWebSource;
  readonly finalUrl:string;
  readonly format:CompilerDocumentFormat;
  readonly pdfSha256:string;
  readonly markdown:string;
}
export interface PackCompilationResult {readonly model:PackModel;readonly documents:readonly CompilerSourceDocument[]}
export interface CompilerReleaseAuthority {
  readonly schemaVersion:3;
  readonly policy:CompilationIdentity;
  readonly provenance:CompilerReleaseProvenance;
}
export type CompilerReleaseVerification=Pick<CompilerReleaseAuthority,'schemaVersion'|'policy'>;
export interface CompilerCandidateInput {
  readonly candidate:unknown;
  readonly selection:unknown;
  readonly documents:unknown;
}
export type CompilerFreshCandidateVerificationResult =
  | (Extract<CompilerCandidateVerificationResult,{kind:'verified'}> & {
      readonly origin:Extract<CompilerCompiledOrigin,{kind:'web'}>;
      readonly references:readonly SrdMarkdownReference[];
    })
  | {readonly kind:'rejected';readonly reason:'malformed'|'verification'|'unsupported-mechanics';readonly error?:CompilationFailure}
  | {readonly kind:'cancelled'};
export interface CompilerSourceProvider { load(source: DriverSource, signal: AbortSignal): Promise<Uint8Array> }
export interface PackCompilationKernelDependencies {
  readonly rules:SourceContributionReconstructor;
  readonly sheets:CompatibleSourceSheetReconstructor;
  readonly merger:SourceInterpretedMetadataMerger;
  readonly retained:SourceRetainedMetadataResolver;
  readonly assembler:SourcePackModelAssembler;
  readonly meta:PackModelMeta;
}
export interface PackCompilationDependencies extends PackCompilationKernelDependencies {
  readonly normalizer:CompilerDocumentNormalizer;
  readonly sourceProvider:CompilerWebSourceProvider;
}
export type CompilerDocumentFormat='daggerheart-rules-v2'|'daggerheart-character-sheets-v2';
export interface CompilerWebSource {readonly id:string;readonly url:string}
export interface CompilerFetchedSource {readonly source:CompilerWebSource;readonly finalUrl:string;readonly bytes:Uint8Array}
export interface CompilerWebSourceProvider {retrieve(source:CompilerWebSource,signal:AbortSignal):Promise<CompilerFetchedSource>}
export interface CompilerSourceConfiguration {readonly schemaVersion:1;readonly sources:readonly CompilerWebSource[]}
export interface CompilerSourceStatus {
  readonly sourceId:string;readonly name:string;readonly format:CompilerDocumentFormat|null;
  readonly status:'configured'|'fetching'|'detecting'|'parsing'|'complete'|'failed';
}
export interface CompilerSourceConfigurationState {
  readonly configuration:CompilerSourceConfiguration;
  readonly issue:'malformed'|'unavailable'|null;
  readonly persistenceWarning:boolean;
  readonly statuses:readonly CompilerSourceStatus[];
}
export interface CompilerSourceConfigurationOptions {
  readonly key:string;
  readonly initialSources:readonly string[];
  readonly createId:()=>string;
  readonly storage:Pick<Storage,'getItem'|'setItem'>|null;
}
export interface PackCompilationInput {
  readonly selection:CompilerSourceConfiguration;
  readonly signal:AbortSignal;
  readonly onProgress:(progress:CompilationProgress)=>void;
}
export interface PackCompilationReplayInput {
  readonly documents:readonly CompilerSourceDocument[];
  readonly signal:AbortSignal;
  readonly onProgress:(progress:CompilationProgress)=>void;
}
export interface PackCompilationPipeline {
  compile(input:PackCompilationInput):Promise<PackCompilationResult>;
  replay(input:PackCompilationReplayInput):Promise<PackCompilationResult>;
}
export type CompilerCandidateVerificationResult =
  | {readonly kind:'verified';readonly model:PackModel;readonly modelJson:string}
  | {readonly kind:'rejected';readonly reason:'malformed'|'release-mismatch'}
  | {readonly kind:'cancelled'};
export interface CompilerSourceManifestEntry extends CompilerWebSource {
  readonly finalUrl:string;
  readonly format:CompilerDocumentFormat;
  readonly pdfSha256:string;
  readonly markdownSha256:string;
}
export type CompilerCompiledOrigin =
  | {readonly kind:'web';readonly sources:readonly CompilerSourceManifestEntry[]}
  | {readonly kind:'legacy';readonly priorIdentity:CompilationIdentity|null};
export interface CompilerSavedSnapshot {
  readonly schemaVersion:2;
  readonly policy:CompilationIdentity;
  readonly origin:CompilerCompiledOrigin;
  readonly modelJson:string;
  readonly modelSha256:string;
}
export type CompilerSavedSnapshotDecodeResult =
  | (Extract<CompilerCandidateVerificationResult,{kind:'verified'}> & {readonly origin:CompilerCompiledOrigin})
  | {readonly kind:'rejected';readonly reason:'malformed'|'policy'|'integrity'}
  | {readonly kind:'cancelled'};
export type CompilerSavedSnapshotEncodeResult =
  | {readonly kind:'encoded';readonly snapshot:CompilerSavedSnapshot}
  | {readonly kind:'cancelled'};
export interface CompilerCandidateVerifier {
  readonly identity:CompilationIdentity;
  decodeSnapshot(value:unknown,signal?:AbortSignal):Promise<CompilerSavedSnapshotDecodeResult>;
  encodeSnapshot(model:PackModel,origin:CompilerCompiledOrigin,signal?:AbortSignal):Promise<CompilerSavedSnapshotEncodeResult>;
  verify(input:CompilerCandidateInput,signal?:AbortSignal):Promise<CompilerFreshCandidateVerificationResult>;
  decode(modelJson:string,signal?:AbortSignal):Promise<CompilerCandidateVerificationResult>;
}
export interface CompilerSubmission extends PackCompilationResult {
  readonly runId:string;
  readonly selection:CompilerSourceConfiguration;
}
export interface CompilerSessionOptions {
  readonly pipeline:Pick<PackCompilationPipeline,'compile'>;
  readonly sourceConfiguration:CompilerSourceConfigurationOptions;
  readonly createRunId:()=>string;
  readonly sender?:CompilerResultSender;
}
export type CompilerSessionSnapshot = {
  readonly mode:'application'|'direct';
  readonly runId:string|null;
  readonly sourceConfiguration:CompilerSourceConfigurationState;
} & (
  {readonly status:'idle';readonly candidate?:PackModel}
  | {readonly status:'running';readonly progress:CompilationProgress;readonly candidate?:PackModel}
  | {readonly status:'ready';readonly candidate:PackModel}
  | {readonly status:'failed';readonly error:CompilationFailure;readonly candidate?:PackModel}
  | {readonly status:'cancelled';readonly candidate?:PackModel}
);
export interface CompilerSession {
  getSourceConfiguration():CompilerSourceConfiguration;
  addSource(url:string):void;
  editSource(id:string,url:string):void;
  removeSource(id:string):void;
  getSnapshot():CompilerSessionSnapshot;
  subscribe(listener:(snapshot:CompilerSessionSnapshot)=>void):()=>void;
  start():Promise<void>;
  cancel():void;
  dispose():void;
}
export interface BrowserSourceProviderOptions {
  readonly sources: readonly DriverSource[];
  readonly environment:'development'|'production';
  readonly fetch: typeof globalThis.fetch;
}

export type CompilerCollection = Exclude<keyof PackModel,'meta'|'advancement'>;
export type CompilerCollectionRecord = PackModel[CompilerCollection][number];
export interface CompilerCollectionSummary { readonly collection:CompilerCollection; readonly count:number }
export interface CompilerRecordOption { readonly id:string; readonly name:string }
export interface CompilerInspection {
  getCollections(model:PackModel):readonly CompilerCollectionSummary[];
  getRecords(model:PackModel,collection:CompilerCollection):readonly CompilerRecordOption[];
  getRecord(model:PackModel,collection:CompilerCollection,id:string):CompilerCollectionRecord|null;
}
export interface CompilerBrowserRuntime {
  readonly handoff?:CompilerResultSender;
  readonly session:CompilerSession;
  readonly inspection:CompilerInspection;
}
export interface CompilerPage { dispose():void }

export type CompilerHandoffMessage<TModel=PackModel,TSelection=CompilerSourceConfiguration,TDocuments=readonly CompilerSourceDocument[]> =
  | {readonly schemaVersion:3;readonly requestId:string;readonly kind:'ready'|'request'}
  | {readonly schemaVersion:3;readonly requestId:string;readonly kind:'cancel';readonly runId?:never}
  | {readonly schemaVersion:3;readonly requestId:string;readonly kind:'cancel';readonly runId:string}
  | {readonly schemaVersion:3;readonly requestId:string;readonly kind:'result';readonly runId:string;readonly model:TModel;readonly selection:TSelection;readonly documents:TDocuments}
  | {readonly schemaVersion:3;readonly requestId:string;readonly kind:'ack';readonly runId:string;readonly accepted:true}
  | {readonly schemaVersion:3;readonly requestId:string;readonly kind:'ack';readonly runId:string;readonly accepted:false;readonly reason:string}
  | {readonly schemaVersion:3;readonly requestId:string;readonly kind:'failure';readonly runId?:never;readonly reason:string}
  | {readonly schemaVersion:3;readonly requestId:string;readonly kind:'failure';readonly runId:string;readonly reason:string};
export type CompilerWindowHandle=Pick<Window,'postMessage'|'closed'|'close'>;
export interface CompilerHandoffEndpoint {
  readonly targetOrigin:string;
  readonly eventOrigin:string;
}
export interface CompilerHandoffHost {
  readonly pageUrl:string;
  readonly events:Pick<Window,'addEventListener'|'removeEventListener'>;
  readonly timers:Pick<Window,'setTimeout'|'clearTimeout'>;
  readonly origin:string;
  readonly open:(url:string)=>CompilerWindowHandle|null;
  readonly createRequestId:()=>string;
}
export interface CompilerHandoffSnapshot {
  readonly status:'idle'|'opening'|'waiting'|'verifying'|'accepted'|'cancelled'|'error';
  readonly message:string|null;
}
export interface CompilerLaunchOptions {
  readonly host:CompilerHandoffHost;
  readonly compilerUrl:string;
  readonly packManager:Pick<import('../../app/types').IPackManager,'acceptCompiledPack'>;
}
export interface CompilerLaunchCoordinator {
  launch():void;
  cancel():void;
  getSnapshot():CompilerHandoffSnapshot;
  subscribe(listener:(state:CompilerHandoffSnapshot)=>void):()=>void;
  dispose():void;
}
export interface CompilerSenderOptions {
  readonly host:Pick<CompilerHandoffHost,'events'|'timers'|'origin'|'pageUrl'>;
  readonly opener:CompilerWindowHandle|null;
  readonly requestId:string;
}
export type CompilerSendResult='accepted'|'rejected'|'cancelled'|'unconfirmed';
export interface CompilerResultSender {
  isReady():boolean;
  send(input:CompilerSubmission):Promise<CompilerSendResult>;
  reportFailure(reason:string):void;
  cancel():void;
  getSnapshot():CompilerHandoffSnapshot;
  subscribe(listener:(state:CompilerHandoffSnapshot)=>void):()=>void;
  dispose():void;
}
export interface ApplicationBootstrapOptions {
  readonly url:string;
  readonly host:Pick<Window,'addEventListener'|'removeEventListener'>;
  readonly startMain:(signal:AbortSignal)=>Promise<()=>void>;
  readonly startCompiler:(requestId:string|null,signal:AbortSignal)=>Promise<()=>void>;
  readonly showError:(message:string)=>void;
}
export interface ApplicationBootstrap {start():Promise<void>;dispose():void}
