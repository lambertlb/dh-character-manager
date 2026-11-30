import {sourceDiagnostic} from '../reconstruction/recordIdentity.ts';
import {FormatDetector,validatedFormatDriver} from './formatDetector.ts';
import { createSourceDigest } from './sourceDigest.ts';
import { isNumericChart, numericChartHeader, numericChartBoundary } from './numericChart.ts';
import type { DriverSheetLayout, SourceInterpretationDriver, SourceRole } from '../driver/SourceInterpretationDriver.ts';
import { escapeSource, sourceBlock, normalizationFormatVersion } from './markdown.ts';
import { pageLines, publisherNotice, withoutPageFurniture, type PageLine } from './pageLayout.ts';
import { ProseFlow, headingLevel } from './proseFlow.ts';
import { normalizationRulesVersion } from './repairs.ts';
import { sheetLayoutLines } from './sheetLayout.ts';
import { TableFlow, tableHeaders, type TableHeader } from './tableFlow.ts';
import type { ExtractedPage, NormalizeSourceInput, PdfTextExtractor, SourceNormalizer, SourceDigest } from './types.ts';

function sourceHeader(sourceId: string, role: SourceRole, driverVersion: string, hash: string): string {
  return `# ${escapeSource(sourceId)}\n> source: ${sourceId}\n> role: ${role}\n`
    + `> driver-rules: ${driverVersion}\n> format: ${normalizationFormatVersion}\n> normalization: ${normalizationRulesVersion}\n`
    + `> sha256: ${hash}\n\n`;
}

function tableCandidates(driver: SourceInterpretationDriver): readonly (readonly string[])[] {
  return driver.parser.recordSets.flatMap((record) => {
    if (record.headers) return [record.headers];
    if (record.header) return [record.header.split(/\s+/u)];
    return [];
  });
}

function matchingHeader(line: PageLine, headers: readonly TableHeader[]): TableHeader | undefined {
  return headers.find((header) => Math.abs(header.y - line.y) <= 3
    && (Math.abs(header.startX - line.x) <= 5 || header.labels.some((label, index) => label === line.text
      && Math.abs(header.columns[index] - line.x) <= 5)));
}

function proseBand(page: ExtractedPage, items: ExtractedPage['items']): PageLine[] {
  const lines = pageLines({ ...page, items }, true, 3);
  const split = page.width / 2 - 20;
  const left = items.filter((item) => item.text.length >= 8 && item.transform[4] < split - 20).length;
  const right = items.filter((item) => item.text.length >= 8 && item.transform[4] >= split - 5).length;
  if (left < 3 || right < 3) return lines;
  return lines.map((line) => ({ ...line, panel: line.x < split ? 0 : 1 }));
}

function proseAboveTable(page: ExtractedPage, items: ExtractedPage['items']): PageLine[] {
  const broad = items.filter((item) => item.transform[4] < page.width * 0.25
    && item.width > page.width * 0.45
    && item.transform[4] + item.width > page.width / 2 + 20);
  if (broad.length === 0) return proseBand(page, items);
  const spans = broad.map((item) => {
    const y = item.transform[5];
    const caption = items.filter((entry) => entry.transform[5] > y && entry.transform[5] <= y + 30
      && Math.abs(entry.transform[4] - item.transform[4]) <= 20
      && entry.text.length <= 50 && /^[A-Z][\p{L}' -]*$/u.test(entry.text))
      .map((entry) => entry.transform[5]).sort((a, b) => b - a)[0];
    return { top: caption ?? y, bottom: y };
  }).sort((a, b) => b.top - a.top);
  const merged: { top: number; bottom: number }[] = [];
  for (const span of spans) {
    const last = merged.at(-1);
    if (last && span.top >= last.bottom - 12) last.bottom = Math.min(last.bottom, span.bottom);
    else merged.push({ ...span });
  }
  const lines: PageLine[] = [];
  let ceiling = Infinity;
  for (const span of merged) {
    lines.push(...proseBand(page, items.filter((item) =>
      item.transform[5] < ceiling && item.transform[5] > span.top)));
    lines.push(...pageLines({ ...page, items: items.filter((item) =>
      item.transform[5] <= span.top && item.transform[5] >= span.bottom) }, false));
    ceiling = span.bottom;
  }
  lines.push(...proseBand(page, items.filter((item) => item.transform[5] < ceiling)));
  return lines;
}

function layoutLines(page: ExtractedPage, headers: readonly TableHeader[]): PageLine[] {
  if (headers.length === 0 || headers.some(isNumericChart)) return pageLines(page);
  const upperTableY = Math.max(...headers.map((header) => header.y)) + 12;
  return [
    ...proseAboveTable(page, page.items.filter((item) => item.transform[5] > upperTableY)),
    ...pageLines({ ...page, items: page.items.filter((item) => item.transform[5] <= upperTableY) }, false),
  ];
}

interface TableRegion { readonly header: TableHeader; readonly floor: number }

function scopedHeader(header: TableHeader, lines: readonly PageLine[], headings: ReadonlySet<string>,
  role: SourceRole): TableHeader {
  const rightHeading = lines.filter((line) => line.x > header.columns.at(-1)! + 20
    && line.x < header.endX && Math.abs(line.y - header.y) <= 20
    && line.size >= 11 && headingLevel(line, headings, role) !== undefined)
    .map((line) => line.x);
  return { ...header, endX: Math.min(header.endX, ...rightHeading) };
}

function inTableRegion(line: PageLine, region: TableRegion): boolean {
  const { header, floor } = region;
  return line.x >= header.startX - 15 && line.x < header.endX
    && line.y < header.y - 3 && line.y > floor;
}

function inHeaderLabel(line: PageLine, header: TableHeader): boolean {
  return line.y >= header.y - 3 && line.y <= header.y + 12
    && line.x >= header.startX - 15 && line.x < header.endX;
}

function tableCaption(header: TableHeader, lines: readonly PageLine[]): number | undefined {
  return lines.filter((line) => line.y > header.y + 12 && line.y <= header.y + 45
    && Math.abs(line.x - header.startX) <= 20
    && line.text.length <= 50 && /^[A-Z][\p{L}' -]*$/u.test(line.text))
    .map((line) => line.y).sort((a, b) => a - b)[0];
}

function broadProseBoundary(page: ExtractedPage, header: TableHeader,
  lines: readonly PageLine[]): number | undefined {
  const wide = page.items.filter((item) => item.transform[5] < header.y - 3
    && item.transform[4] < page.width * 0.25
    && item.width > page.width * 0.38)
    .sort((a, b) => b.transform[5] - a.transform[5])[0];
  if (!wide) return undefined;
  const caption = lines.filter((line) => line.y > wide.transform[5] && line.y <= wide.transform[5] + 30
    && Math.abs(line.x - wide.transform[4]) <= 30
    && line.text.length <= 50 && /^[A-Z][\p{L}' -]*$/u.test(line.text))
    .map((line) => line.y).sort((a, b) => b - a)[0];
  return caption ?? wide.transform[5];
}

function lowerBoundary(page: ExtractedPage, header: TableHeader,
  lines: readonly PageLine[], headers: readonly TableHeader[],
  headings: ReadonlySet<string>, role: SourceRole): number {
  const below = lines.filter((line) => line.y < header.y - 3
    && line.x <= header.startX + 20 && line.x >= header.startX - 20
    && line.size >= 11 && headingLevel(line, headings, role) !== undefined).map((line) => line.y);
  const next = headers.filter((entry) => entry.y < header.y - 3
    && Math.abs(entry.startX - header.startX) <= 20)
    .map((entry) => tableCaption(entry, lines) ?? entry.y + 12);
  return Math.max(-1, ...below, ...next, broadProseBoundary(page, header, lines) ?? -1);
}

class PageProcessor {
  readonly #prose: ProseFlow;
  readonly #table: TableFlow;
  readonly #headings: ReadonlySet<string>;
  #role: SourceRole;
  readonly #candidates: readonly (readonly string[])[];
  readonly #sheetLayouts: readonly DriverSheetLayout[];
  #noticeEmitted = false;

  constructor(sourceId: string, role: SourceRole, candidates: readonly (readonly string[])[],
    topHeadings: ReadonlySet<string>, checklistMarkers: readonly string[], sheetLayouts: readonly DriverSheetLayout[]) {
    this.#table = new TableFlow(sourceId);
    this.#role = role;
    this.#candidates = candidates;
    this.#headings = topHeadings;
    this.#sheetLayouts = sheetLayouts;
    this.#prose = new ProseFlow(topHeadings, role, checklistMarkers);
  }

  setRole(role:SourceRole):void {this.#role=role;this.#prose.setRole(role);}

  accept(page: ExtractedPage): string[] {
    const notice = this.#noticeEmitted ? undefined : publisherNotice(page, this.#role);
    page = withoutPageFurniture(page, this.#role);
    const rawHeaders = tableHeaders(page, this.#candidates);
    const rawLines = this.#role === 'characterSheets'
      ? sheetLayoutLines(page, this.#sheetLayouts) ?? layoutLines(page, rawHeaders)
      : layoutLines(page, rawHeaders);
    const headers = rawHeaders.map((header) => isNumericChart(header)
      ? numericChartHeader(page, header) : scopedHeader(header, rawLines, this.#headings, this.#role));
    const lines = rawLines;
    const chunks: string[] = [];
    if (notice) {
      chunks.push(sourceBlock(escapeSource(notice)));
      this.#noticeEmitted = true;
    }
    const regions: TableRegion[] = [];
    this.#continueTable(page,lines,headers,regions,chunks);
    for (const line of lines) {
      chunks.push(...this.#acceptLine(line, page, lines, headers, regions));
    }
    chunks.push(...this.#prose.endPage());
    return chunks;
  }

  #continueTable(page:ExtractedPage,lines:readonly PageLine[],headers:readonly TableHeader[],regions:TableRegion[],chunks:string[]):void {
    if (this.#table.header) {
      const prior = this.#table.header;
      this.#table.continuePage(page.height);
      const header = scopedHeader(this.#table.header!, lines, this.#headings, this.#role);
      const floor = this.#floor(page, header, lines, headers);
      chunks.push(...this.#table.accept(page, floor));
      regions.push({ header, floor });
      const repeated = headers.find((entry) => entry.labels.join('|') === prior.labels.join('|')
        && Math.abs(entry.startX - prior.startX) <= 20);
      if (floor >= 0 && (!repeated || floor > repeated.y + 15)) chunks.push(...this.#table.finish());
    }
  }

  finish(): string[] { return [...this.#prose.flush(), ...this.#table.finish()]; }

  #floor(page: ExtractedPage, header: TableHeader, lines: readonly PageLine[], headers: readonly TableHeader[]): number {
    const floor = lowerBoundary(page, header, lines, headers, this.#headings, this.#role);
    return isNumericChart(header) ? numericChartBoundary(page, header, floor) : floor;
  }

  #acceptLine(line: PageLine, page: ExtractedPage, lines: readonly PageLine[],
    headers: readonly TableHeader[], regions: TableRegion[]): string[] {
    const header = matchingHeader(line, headers);
    if (header) {
      if (Math.abs(line.x - header.startX) > 5) return [];
      const floor = this.#floor(page, header, lines, headers);
      regions.push({ header, floor });
      return [...this.#prose.flush(), ...this.#table.begin(header),
        ...this.#table.accept(page, floor)];
    }
    if (headers.some((entry) => inHeaderLabel(line, entry))
      || regions.some((region) => inTableRegion(line, region))) return [];
    return [...this.#table.finish(), ...this.#prose.accept(line, page.height, page.width)];
  }
}

async function sourceDigest(bytes: Uint8Array, digest: SourceDigest): Promise<string> {
  const hash = await digest.sha256(bytes);
  if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/u.test(hash)) throw new Error('Invalid source digest');
  return hash;
}

function checkCancellation(signal?:AbortSignal):void { signal?.throwIfAborted(); }
async function verifiedBytes(input:NormalizeSourceInput,pin:string|undefined,digest:SourceDigest):Promise<{bytes:Uint8Array;hash:string}> {
  const bytes = new Uint8Array(input.bytes);
  const hash = await sourceDigest(bytes,digest);
  checkCancellation(input.signal);
  if (pin !== undefined && pin !== hash) throw new Error('PDF source pin mismatch: '+input.sourceId);
  return {bytes,hash};
}

async function* normalizeSource(input: NormalizeSourceInput, extractor: PdfTextExtractor,
  driver: SourceInterpretationDriver, digest: SourceDigest): AsyncGenerator<string> {
  const source = driver.sources.find((entry) => entry.id === input.sourceId);
  if (!source) throw new Error(`Unknown source: ${input.sourceId}`);
  if (input.bytes.length === 0) throw new Error('Missing PDF bytes');
  checkCancellation(input.signal);
  const {bytes,hash} = await verifiedBytes(input,source.pdfSha256,digest);
  yield sourceHeader(source.id, source.role, driver.rulesVersion, hash);
  const processor = new PageProcessor(source.id, source.role, tableCandidates(driver),
    new Set(Object.values(driver.parser.topLevelHeadings)),
    driver.parser.recordSets.flatMap((record) => record.checklistMarker ? [record.checklistMarker] : []),
    driver.parser.sheetLayouts ?? []);
  let pages = 0;
  checkCancellation(input.signal);
  for await (const page of extractor.extract(bytes, input.signal)) {
    checkCancellation(input.signal);
    if (page.pageNumber !== pages + 1) throw new Error(`Invalid PDF page order: ${page.pageNumber}`);
    pages += 1;
    for (const chunk of processor.accept(page)) { checkCancellation(input.signal); yield chunk; }
  }
  checkCancellation(input.signal);
  if (pages === 0) throw new Error('PDF extraction returned no pages');
  for (const chunk of processor.finish()) { checkCancellation(input.signal); yield chunk; }
  yield `> complete: ${pages}\n`;
}

export function createSourceNormalizer(extractor: PdfTextExtractor,
  driver: SourceInterpretationDriver, digest: SourceDigest = createSourceDigest()): SourceNormalizer {
  return Object.freeze({ normalize: (input: NormalizeSourceInput) => normalizeSource(input, extractor, driver, digest) });
}

function documentHeader(binding:import('../driver/SourceInterpretationDriver').CompilerSourceBinding,role:SourceRole,rulesVersion:string):string {
 return sourceHeader(binding.sourceId,role,rulesVersion,binding.pdfSha256).replace('> format: 2','> format: 3').replace('\n\n','\n> source-format: '+binding.format+'\n\n');
}
export function createSourceDocumentNormalizer(extractor:PdfTextExtractor,driver:import('../driver/SourceInterpretationDriver').CompilerFormatDriver,digest:SourceDigest=createSourceDigest()):import('./types').CompilerDocumentNormalizer {
 const configured=validatedFormatDriver(driver);
 const routes=configured.profiles.flatMap(profile=>profile.recordSets);
 const candidates=routes.flatMap(route=>route.headers?[route.headers]:route.header?[route.header.split(/\s+/u)]:[]);
 const headings=new Set(configured.profiles.flatMap(profile=>Object.values(profile.topLevelHeadings)));
 const markers=routes.flatMap(route=>route.checklistMarker?[route.checklistMarker]:[]);
 const layouts=configured.profiles.find(profile=>profile.role==='characterSheets')!.sheetLayouts;
 return Object.freeze({async normalizeDocument(input:NormalizeSourceInput){
   input={...input};
   try {
   validateDocumentInput(input);
   const {bytes,hash}=await verifiedBytes(input,undefined,digest);
   const detector=new FormatDetector(configured,input.sourceId);
   const processor=new PageProcessor(input.sourceId,'rules',candidates,headings,markers,layouts);
   const body:string[]=[];let pages=0;
   for await(const page of extractor.extract(bytes,input.signal)){
     checkCancellation(input.signal);
     if(page.pageNumber!==pages+1)throw Error('Invalid PDF page order');
     pages++;processor.setRole(detector.observe(page));body.push(...processor.accept(page));
   }
   checkCancellation(input.signal);
   if(!pages)throw Error('PDF extraction returned no pages');
   const profile=detector.finish();body.push(...processor.finish());body.push('> complete: '+pages+'\n');
   const binding=Object.freeze({sourceId:input.sourceId,format:profile.id,pdfSha256:hash});
   return Object.freeze({...binding,markdown:documentHeader(binding,profile.role,configured.rulesVersion)+body.join('')});
   }catch(error){input.signal?.throwIfAborted();if(error instanceof Error&&'code' in error)throw error;throw sourceDiagnostic('invalid-content',error instanceof Error?error.message:String(error),input.sourceId,'normalize');}
 }});
}

function validateDocumentInput(input:NormalizeSourceInput):void {if(!input.bytes.length)throw Error('Missing PDF bytes');checkCancellation(input.signal);}
