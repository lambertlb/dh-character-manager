import type {CanonicalTargetAddress} from './metadata';
import type {RecordSourceFacts} from './records';
import type {CompilerSourceBinding} from '../driver/SourceInterpretationDriver';
import type { SourceRole } from '../driver/SourceInterpretationDriver';
import type { RecordReconstructionResult } from './records';
export interface ReadNormalizedSourceInput { readonly sourceId: string; readonly chunks: AsyncIterable<string>; readonly signal?:AbortSignal; readonly binding?:CompilerSourceBinding }
interface SourceBlockContext { readonly sourceId: string; readonly line: number }
export type NormalizedSourceBlockData = (
  { readonly kind: 'header'; readonly role: SourceRole; readonly rulesVersion: string; readonly pdfSha256: string }
  | { readonly kind: 'heading'; readonly level: number; readonly text: string }
  | { readonly kind: 'paragraph'; readonly text: string }
  | { readonly kind: 'list-item'; readonly text: string; readonly depth: number; readonly marker: string }
  | { readonly kind: 'table-header'; readonly columns: readonly string[] }
  | { readonly kind: 'table-row'; readonly cells: readonly string[] }
  | { readonly kind: 'complete'; readonly pageCount: number });
export type NormalizedSourceBlock = SourceBlockContext & NormalizedSourceBlockData;
export interface NormalizedMarkdownReader { read(input: ReadNormalizedSourceInput): AsyncIterable<NormalizedSourceBlock> }
export interface SourceRecordReconstructor { reconstruct(input: ReadNormalizedSourceInput): Promise<RecordReconstructionResult> }
export interface CapturedSourceParts { readonly name: string; readonly text: string; readonly description?: string; readonly prompt?:string; readonly unorderedListPrefixOffsets?:readonly number[] }
export interface SourcePartSelector {
  readonly sourceId: string; readonly recordSet: string; readonly parentIds: readonly string[];
  readonly localId?: string; readonly sourceOrder?: number;
}
export interface SourceBindingSelector extends SourcePartSelector {
  readonly part: 'name' | 'text' | 'description' | 'prompt';
  readonly slice?: { readonly start: number; readonly end: number };
}

export interface NormalizedSourceDocument extends CompilerSourceBinding {readonly markdown:string}
export interface SourceContributionInput extends ReadNormalizedSourceInput {readonly binding:CompilerSourceBinding}
export interface BoundNormalizedMarkdownReader {read(input:SourceContributionInput):AsyncIterable<NormalizedSourceBlock>}

export interface SourceRecordContribution {readonly binding:CompilerSourceBinding;readonly reconstruction:RecordReconstructionResult;readonly observedRoutes:readonly string[];readonly facts:RecordSourceFacts;readonly partSelectors:readonly SourcePartSelector[]}
export interface SourceAggregationInput {readonly contributions:readonly SourceRecordContribution[]}
export interface SourceRecordContributor {readonly target:CanonicalTargetAddress;readonly sources:readonly SourcePartSelector[]}
export interface SourceAggregationResult {readonly reconstruction:RecordReconstructionResult;readonly contributors:readonly SourceRecordContributor[]}
export interface SourceContributionReconstructor {reconstructContribution(input:SourceContributionInput):Promise<SourceRecordContribution>;aggregate(input:SourceAggregationInput):SourceAggregationResult}
