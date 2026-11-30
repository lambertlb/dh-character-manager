import type {NormalizedSourceDocument} from '../contracts/source';
export type TextTransform = readonly [number, number, number, number, number, number];

export interface ExtractedTextItem {
  readonly text: string;
  readonly transform: TextTransform;
  readonly width: number;
  readonly height: number;
  readonly direction: string;
}

export interface ExtractedPage {
  readonly pageNumber: number;
  readonly width: number;
  readonly height: number;
  readonly items: readonly ExtractedTextItem[];
}

export interface PdfTextExtractor {
  extract(bytes: Uint8Array, signal?: AbortSignal): AsyncIterable<ExtractedPage>;
}

export interface SourceNormalizer {
  normalize(input: NormalizeSourceInput): AsyncIterable<string>;
}

export interface NormalizeSourceInput {
  readonly sourceId: string;
  readonly bytes: Uint8Array;
  readonly signal?: AbortSignal;
}

/** Uniform byte digest port; implementations return lowercase SHA256 hex. */
export interface SourceDigest {
  sha256(bytes: Uint8Array): Promise<string>;
}

export interface CompilerDocumentNormalizer {normalizeDocument(input:NormalizeSourceInput):Promise<NormalizedSourceDocument>}
