import {sourceDiagnostic} from '../reconstruction/recordIdentity';
import {validatedFormatDriver} from '../normalization/formatDetector';
import {escapeSource} from '../normalization/markdown';
import type {CompilerFormatDriver,CompilerSourceBinding} from '../driver/SourceInterpretationDriver';
import type {BoundNormalizedMarkdownReader,SourceContributionInput} from '../contracts/source';
import { normalizationFormatVersion } from '../normalization/markdown';
import { normalizationRulesVersion } from '../normalization/repairs';
import type { SourceInterpretationDriver, DriverSource } from '../driver/SourceInterpretationDriver';
import type { NormalizedMarkdownReader, NormalizedSourceBlock, NormalizedSourceBlockData, ReadNormalizedSourceInput } from '../contracts/source';
import { decodeSourceText, sourceLines, tableCells } from './markdownSyntax';

function readHeader(lines: readonly string[], source: DriverSource, driver: SourceInterpretationDriver): Omit<Extract<NormalizedSourceBlock, {kind:'header'}>, 'sourceId' | 'line'> {
  const expected = [`# ${source.id}`, `> source: ${source.id}`, `> role: ${source.role}`,
    `> driver-rules: ${driver.rulesVersion}`, `> format: ${normalizationFormatVersion}`, `> normalization: ${normalizationRulesVersion}`];
  if (expected.some((text,index) => lines[index] !== text)) throw new Error('Invalid normalized source header/version');
  const hash = /^> sha256: ([a-f0-9]{64})$/u.exec(lines[6] ?? '');
  if (lines.length !== 7 || !hash) throw new Error('Invalid normalized source hash/header');
  if (source.pdfSha256 !== undefined && source.pdfSha256 !== hash[1]) throw new Error('Normalized source pin mismatch');
  return { kind:'header', role:source.role, rulesVersion:driver.rulesVersion, pdfSha256:hash[1] };
}
function contentBlock(text:string): NormalizedSourceBlockData {
  const heading = /^(#{2,6}) (.+)$/u.exec(text);
  if (heading) return { kind:'heading', level:heading[1].length, text:decodeSourceText(heading[2]) };
  const list = /^( *)(- |\d+\. )(.+)$/u.exec(text);
  if (list) return { kind:'list-item', depth:list[1].length / 2, marker:list[2].trim(), text:decodeSourceText(list[3]) };
  return { kind:'paragraph', text:decodeSourceText(text.trim()) };
}
function completeBlock(text:string): number {
  const match = /^> complete: ([1-9]\d*)$/u.exec(text);
  if (!match) throw new Error('Invalid source completion');
  return Number(match[1]);
}
type HeaderData=Omit<Extract<NormalizedSourceBlock,{kind:'header'}>,'sourceId'|'line'>;
class MarkdownFlow {
  readonly #readHeader:(lines:readonly string[])=>Omit<Extract<NormalizedSourceBlock,{kind:'header'}>,'sourceId'|'line'>;
  readonly #headerSize:number;
  readonly #header: string[] = [];
  #state: 'header' | 'body' | 'complete' = 'header';
  #columns: readonly string[] | null = null;
  #awaitingSeparator = false;
  constructor(readHeader:(lines:readonly string[])=>HeaderData,headerSize:number) {this.#readHeader=readHeader;this.#headerSize=headerSize;}
  accept(text:string):NormalizedSourceBlockData | null {
    if (this.#state === 'complete') throw new Error('Content after source completion');
    if (this.#state === 'header') return this.#acceptHeader(text);
    return this.#acceptBody(text);
  }
  finish():void { if (this.#state !== 'complete') throw new Error('Missing source completion'); }
  #acceptHeader(text:string):NormalizedSourceBlockData | null {
    if (text !== '') {
      if (this.#header.length === this.#headerSize) throw new Error('Oversized normalized source header');
      this.#header.push(text); return null;
    }
    this.#state='body'; return this.#readHeader(this.#header);
  }
  #acceptBody(text:string):NormalizedSourceBlockData | null {
    if (!text.trim()) { this.#requireSeparatorComplete(); this.#columns=null; return null; }
    if (text.startsWith('> complete:')) return this.#complete(text);
    if (text.startsWith('|')) return this.#acceptTable(text);
    this.#requireSeparatorComplete(); this.#columns=null; return contentBlock(text);
  }
  #requireSeparatorComplete():void { if (this.#awaitingSeparator) throw new Error('Incomplete table header'); }
  #complete(text:string):NormalizedSourceBlockData {
    this.#requireSeparatorComplete(); const pageCount=completeBlock(text); this.#state='complete'; return {kind:'complete',pageCount};
  }
  #acceptTable(text:string):NormalizedSourceBlockData | null {
    const cells=tableCells(text);
    if (!this.#columns) { this.#columns=cells; this.#awaitingSeparator=true; return {kind:'table-header',columns:cells}; }
    if (this.#awaitingSeparator) { this.#acceptSeparator(cells); return null; }
    if (cells.length !== this.#columns.length) throw new Error('Invalid table row width');
    return {kind:'table-row',cells};
  }
  #acceptSeparator(cells:readonly string[]):void {
    if (!cells.every(cell => /^---$/u.test(cell)) || cells.length !== this.#columns?.length) throw new Error('Invalid table separator');
    this.#awaitingSeparator=false;
  }
}
class MarkdownReader implements NormalizedMarkdownReader {
  readonly #driver: SourceInterpretationDriver;
  constructor(driver:SourceInterpretationDriver) { this.#driver=driver; }
  async *read(input:ReadNormalizedSourceInput):AsyncIterable<NormalizedSourceBlock> {
    input={...input,...(input.binding?{binding:{...input.binding}}:{})};
    const source=this.#driver.sources.find(value => value.id === input.sourceId);
    if (!source) throw new Error(`Unknown source: ${input.sourceId}`);
    validateLegacyBinding(input.binding,source);
    const flow=new MarkdownFlow(lines=>{const header=readHeader(lines,source,this.#driver);if(input.binding&&header.pdfSha256!==input.binding.pdfSha256)throw Error('Binding digest mismatch');return header;},7);
    for await (const entry of sourceLines(input.chunks)) {
      const block=flow.accept(entry.text);
      if (block) yield {...block,sourceId:input.sourceId,line:entry.line};
    }
    flow.finish();
  }
}

function validateBinding(input:ReadNormalizedSourceInput):CompilerSourceBinding {
 const binding=input.binding;
 if(!binding||binding.sourceId!==input.sourceId)throw Error('Missing or mismatched source binding');
 if(typeof binding.pdfSha256!=='string'||!/^[a-f0-9]{64}$/u.test(binding.pdfSha256))throw Error('Invalid binding digest');
 return Object.freeze({...binding});
}
function validateLegacyBinding(binding:CompilerSourceBinding|undefined,source:DriverSource):void {
 if(!binding)return;
 const format=source.role==='rules'?'daggerheart-rules-v2':'daggerheart-character-sheets-v2';
 if(binding.sourceId!==source.id||binding.format!==format)throw Error('Contradictory source binding');
 if(typeof binding.pdfSha256!=='string'||!/^[a-f0-9]{64}$/u.test(binding.pdfSha256))throw Error('Invalid binding digest');
}
function boundHeader(lines:readonly string[],binding:CompilerSourceBinding,driver:CompilerFormatDriver):HeaderData {
 const profile=driver.profiles.find(profile=>profile.id===binding.format);
 if(!profile)throw Error('Unknown source format binding');
 const expected=['# '+escapeSource(binding.sourceId),'> source: '+binding.sourceId,'> role: '+profile.role,
  '> driver-rules: '+driver.rulesVersion,'> format: 3','> normalization: '+normalizationRulesVersion,
  '> sha256: '+binding.pdfSha256,'> source-format: '+binding.format];
 if(lines.length!==expected.length||expected.some((line,index)=>lines[index]!==line))throw Error('Invalid bound source header/version/digest');
 return {kind:'header',role:profile.role,rulesVersion:driver.rulesVersion,pdfSha256:binding.pdfSha256};
}
function boundReader(driver:CompilerFormatDriver):BoundNormalizedMarkdownReader {
 const configured=validatedFormatDriver(driver);
 return Object.freeze({async *read(input:SourceContributionInput){
   input={...input};
   try {
   input.signal?.throwIfAborted();
   const binding=validateBinding(input);
   boundProfile(binding,configured);
   const flow=new MarkdownFlow(lines=>boundHeader(lines,binding,configured),8);
   for await(const entry of sourceLines(input.chunks)){
     input.signal?.throwIfAborted();
     const block=flow.accept(entry.text);
     if(block)yield {...block,sourceId:input.sourceId,line:entry.line};
   }
   input.signal?.throwIfAborted();flow.finish();
   }catch(error){input.signal?.throwIfAborted();throw sourceDiagnostic('invalid-content',error instanceof Error?error.message:String(error),input.sourceId,'normalize');}
 }});
}
export function createNormalizedMarkdownReader(driver:CompilerFormatDriver):BoundNormalizedMarkdownReader;
export function createNormalizedMarkdownReader(driver:SourceInterpretationDriver):NormalizedMarkdownReader;
export function createNormalizedMarkdownReader(driver:SourceInterpretationDriver|CompilerFormatDriver):NormalizedMarkdownReader|BoundNormalizedMarkdownReader {
 return driver.schemaVersion===3?boundReader(driver):new MarkdownReader(driver);
}

function boundProfile(binding:CompilerSourceBinding,driver:CompilerFormatDriver):void {if(!driver.profiles.some(profile=>profile.id===binding.format))throw Error('Unknown source format binding');}
