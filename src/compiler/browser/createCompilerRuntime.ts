import InlinePdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs?worker&inline';
import profilesData from '../../../docs/compiler-format-profiles.json' with {type:'json'};
import catalog from '../../../tools/pack_metadata/compiler-format-compatibility.json' with {type:'json'};
import meta from '../../../tools/pack_metadata/compiler-release-meta.json' with {type:'json'};
import type {CompilerFormatDriver} from '../driver/SourceInterpretationDriver.ts';
import type {CompilerBrowserRuntime,CompilerSessionOptions} from '../contracts/browser.ts';
import {createSourceDigest} from '../normalization/sourceDigest.ts';
import {createSourceDocumentNormalizer} from '../normalization/normalizeSource.ts';
import {createPdfjsTextExtractor} from '../normalization/pdfjsExtractor.ts';
import {createNormalizedMarkdownReader} from '../reading/markdownReader.ts';
import {createSourceRecordReconstructor} from '../reconstruction/recordReconstructor.ts';
import {recordGrammar} from '../reconstruction/recordIdentity.ts';
import {createSheetSourceReconstructor} from '../sheets/sheetSourceReconstructor.ts';
import {createInterpretedMetadataMerger} from '../merging/metadataMerger.ts';
import {createRetainedMetadataResolver} from '../retained/retainedMetadataResolver.ts';
import {createPackModelAssembler} from '../assembly/packModelAssembler.ts';
import {createPackCompilationPipeline} from '../runtime/packCompilationPipeline.ts';
import {createCompilerSession} from '../runtime/compilerSession.ts';
import {createWebSourceProvider} from '../runtime/browserSourceProvider.ts';
import {createCompilerInspection} from './compilerInspection.ts';
import {createCompilerRequestId} from './compilerHandoffProtocol.ts';

const initialSources=[
  'https://www.daggerheart.com/wp-content/uploads/2026/08/DH_SRD_2_2026_08_25.pdf',
  'https://www.daggerheart.com/wp-content/uploads/2025/05/Character-Sheets-and-Guides-Daggerheart-Aug252026.pdf',
  'https://www.daggerheart.com/wp-content/uploads/2026/08/CharacterGuidesAndSheetsTile_HF_2026-07-23.pdf',
];
function browserStorage():Storage|null {try{return window.localStorage;}catch{return null;}}
/** Thin native acquisition and canonical owner wiring; defaults are editable source conveniences. */
export function createCompilerRuntime(input:Pick<CompilerSessionOptions,'sender'>={}):CompilerBrowserRuntime {
  const driver=profilesData as CompilerFormatDriver,digest=createSourceDigest();
  const reader=createNormalizedMarkdownReader(driver),options={catalog,digest};
  const rulesScope=recordGrammar(driver,'rules').parser.recordSets.map(route=>route.key);
  const sheetScope=recordGrammar(driver,'characterSheets').parser.recordSets.map(route=>route.key);
  const pipeline=createPackCompilationPipeline({meta,sourceProvider:createWebSourceProvider({fetch:window.fetch.bind(window)}),
    normalizer:createSourceDocumentNormalizer(createPdfjsTextExtractor({workerFactory:{create:()=>new InlinePdfWorker()}}),driver,digest),
    rules:createSourceRecordReconstructor(reader,driver,rulesScope),sheets:createSheetSourceReconstructor(reader,driver,sheetScope,options),
    merger:createInterpretedMetadataMerger(driver,options),retained:createRetainedMetadataResolver(driver,options),assembler:createPackModelAssembler(driver)});
  return Object.freeze({...(input.sender?{handoff:input.sender}:{}),
    session:createCompilerSession({pipeline,...(input.sender?{sender:input.sender}:{}),createRunId:()=>createCompilerRequestId(window.crypto),
      sourceConfiguration:{key:'daggerheart.compiler.sources.v1',initialSources,storage:browserStorage(),createId:()=>createCompilerRequestId(window.crypto)}}),
    inspection:createCompilerInspection()});
}
