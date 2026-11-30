import { testPdfPath } from '../../nativeSourceInputs.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';

import { createPdfjsTextExtractor } from '../../../src/compiler/normalization/pdfjsExtractor.ts';
import type { ExtractedPage } from '../../../src/compiler/normalization/types.ts';

test('PDF.js extraction adapter preserves pages and positioned text from the pinned Core sheets', async () => {
  GlobalWorkerOptions.workerSrc = pathToFileURL(resolve('node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs')).href;
  const bytes = new Uint8Array(readFileSync(testPdfPath('daggerheart-core-character-sheets-2026-08-25')));
  const pages: ExtractedPage[] = [];
  for await (const page of createPdfjsTextExtractor().extract(bytes)) pages.push(page);
  assert.equal(pages.length, 22);
  assert.deepEqual(pages.map((page) => page.pageNumber), Array.from({ length: 22 }, (_, index) => index + 1));
  assert.ok(pages.every((page) => page.width > 0 && page.height > 0));
  assert.ok(pages.flatMap((page) => page.items).some((item) => item.text.includes('BARD')
    && item.transform.length === 6 && item.width > 0));
});
