import {join} from 'node:path';
import {nativeTestRoot} from '../nativeSourceInputs.mjs';
import {readFileSync} from 'node:fs';
import type {CompilerFormatDriver} from '../../src/compiler/driver/SourceInterpretationDriver.ts';
import type {CompilerSourceDocument,CompilerSourceConfiguration,PackCompilationPipeline} from '../../src/compiler/contracts/browser.ts';
import {createSourceDigest} from '../../src/compiler/normalization/sourceDigest.ts';
import {createNormalizedMarkdownReader} from '../../src/compiler/reading/markdownReader.ts';
import {createSourceRecordReconstructor} from '../../src/compiler/reconstruction/recordReconstructor.ts';
import {recordGrammar} from '../../src/compiler/reconstruction/recordIdentity.ts';
import {createSheetSourceReconstructor} from '../../src/compiler/sheets/sheetSourceReconstructor.ts';
import {createInterpretedMetadataMerger} from '../../src/compiler/merging/metadataMerger.ts';
import {createRetainedMetadataResolver} from '../../src/compiler/retained/retainedMetadataResolver.ts';
import {createPackModelAssembler} from '../../src/compiler/assembly/packModelAssembler.ts';
import {readCompilerSourceDocuments} from '../../src/compiler/runtime/compilationReplay.ts';
import {createPackCompilationPipeline} from '../../src/compiler/runtime/packCompilationPipeline.ts';

/** Prepared by the actual-source test runner through the native pack tool. */
export function compilerSourceDocuments():readonly CompilerSourceDocument[] {
  return readCompilerSourceDocuments(JSON.parse(readFileSync(join(nativeTestRoot(),'.pack-build/native-pack/documents.json'),'utf8')));
}
/** Real source-free production owners; acquisition ports reuse captured normalized bodies. */
export function createCompilerSourceFixture(documents:readonly CompilerSourceDocument[]=compilerSourceDocuments()):{
  readonly pipeline:PackCompilationPipeline;
  readonly selection:CompilerSourceConfiguration;
  readonly documents:readonly CompilerSourceDocument[];
} {
  const driver:CompilerFormatDriver=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
  const catalog=JSON.parse(readFileSync('tools/pack_metadata/compiler-format-compatibility.json','utf8'));
  const meta=JSON.parse(readFileSync('tools/pack_metadata/compiler-release-meta.json','utf8'));
  const reader=createNormalizedMarkdownReader(driver),digest=createSourceDigest(),options={catalog,digest};
  const pipeline=createPackCompilationPipeline({meta,
    rules:createSourceRecordReconstructor(reader,driver,recordGrammar(driver,'rules').parser.recordSets.map(route=>route.key)),
    sheets:createSheetSourceReconstructor(reader,driver,recordGrammar(driver,'characterSheets').parser.recordSets.map(route=>route.key),options),
    merger:createInterpretedMetadataMerger(driver,options),retained:createRetainedMetadataResolver(driver,options),assembler:createPackModelAssembler(driver),
    sourceProvider:{async retrieve(source,signal){signal.throwIfAborted();const index=documents.findIndex(document=>document.source.id===source.id);if(index<0)throw Error('Unknown fixture source');return {source,finalUrl:documents[index].finalUrl,bytes:new Uint8Array([index])};}},
    normalizer:{async normalizeDocument(input){const document=documents[input.bytes[0]];return {sourceId:input.sourceId,format:document.format,pdfSha256:document.pdfSha256,markdown:document.markdown};}},
  });
  return {pipeline,selection:{schemaVersion:1,sources:documents.map(document=>document.source)},documents};
}
