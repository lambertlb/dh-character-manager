import { getDocument, PDFWorker } from 'pdfjs-dist/legacy/build/pdf.mjs';

import type { ExtractedPage, ExtractedTextItem, PdfTextExtractor, TextTransform } from './types.ts';

function asTextItem(item: {
  str: string; transform: number[]; width: number; height: number; dir: string;
}): ExtractedTextItem {
  return { text: item.str, transform: item.transform.slice(0, 6) as unknown as TextTransform,
    width: item.width, height: item.height, direction: item.dir };
}

export interface PdfjsWorkerFactory { create(): Worker }
export type PdfjsExtractorApi = Readonly<{
  getDocument: typeof getDocument;
  PDFWorker: Pick<typeof PDFWorker,'create'>;
}>;
export interface PdfjsExtractorOptions {
  readonly workerFactory?: PdfjsWorkerFactory;
  readonly api?: PdfjsExtractorApi;
}
function checkAbort(signal?:AbortSignal):void { signal?.throwIfAborted(); }
function abortable<T>(work:Promise<T>,signal?:AbortSignal,onLate?:(value:T)=>void):Promise<T> {
  if (!signal) return work;
  return new Promise<T>((resolve,reject)=>{
    const abort=():void=>{signal.removeEventListener('abort',abort);reject(signal.reason);};
    signal.addEventListener('abort',abort,{once:true});
    work.then(value=>{
      signal.removeEventListener('abort',abort);
      if (signal.aborted) { onLate?.(value); reject(signal.reason); }
      else resolve(value);
    },error=>{signal.removeEventListener('abort',abort);reject(error);});
    if (signal.aborted) abort();
  });
}
function closeWorker(worker:PDFWorker|undefined,native:Worker|undefined):void {
  try { worker?.destroy(); } finally { native?.terminate(); }
}
async function* extractPages(document:Awaited<ReturnType<typeof getDocument>['promise']>,signal?:AbortSignal):AsyncGenerator<ExtractedPage> {
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    checkAbort(signal);
    const page = await abortable(document.getPage(pageNumber),signal,page=>{page.cleanup();});
    try {
      checkAbort(signal);
      const viewport = page.getViewport({scale:1});
      const content = await abortable(page.getTextContent(),signal);
      checkAbort(signal);
      yield {pageNumber,width:viewport.width,height:viewport.height,
        items:content.items.flatMap(item => 'str' in item ? [asTextItem(item)] : [])};
    } finally { page.cleanup(); }
  }
}
export function createPdfjsTextExtractor(options:PdfjsExtractorOptions = {}): PdfTextExtractor {
  const api = options.api ?? {getDocument,PDFWorker};
  return Object.freeze({
    async *extract(bytes:Uint8Array,signal?:AbortSignal):AsyncGenerator<ExtractedPage> {
      checkAbort(signal);
      const data = new Uint8Array(bytes);
      const native = options.workerFactory?.create();
      let worker:PDFWorker|undefined;
      let task:ReturnType<typeof getDocument>|undefined;
      let destruction:Promise<void>|undefined;
      const destroy = ():Promise<void> => destruction ??= task?.destroy() ?? Promise.resolve();
      const abort = ():void => { void destroy().catch(() => undefined); };
      try {
        worker = native ? api.PDFWorker.create({port:native}) : undefined;
        task = api.getDocument({data,...(worker ? {worker} : {})});
        signal?.addEventListener('abort',abort,{once:true});
        checkAbort(signal);
        const document = await abortable(task.promise,signal);
        checkAbort(signal);
        yield* extractPages(document,signal);
      } finally {
        signal?.removeEventListener('abort',abort);
        try { await destroy(); } finally { closeWorker(worker,native); }
      }
    },
  });
}
