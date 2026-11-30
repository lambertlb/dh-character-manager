import { readFile, mkdir, open, rename, rm, stat, writeFile } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createSourceNormalizer } from '../src/compiler/normalization/normalizeSource.ts';
import { createPdfjsTextExtractor } from '../src/compiler/normalization/pdfjsExtractor.ts';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const defaultDriver = join(repositoryRoot, 'docs/srd-interpretation-manifest.json');
const defaultOutput = join(repositoryRoot, '.pack-build/normalized');

function argumentValue(name, fallback) {
  const index = process.argv.indexOf(name);
  return index < 0 ? fallback : process.argv[index + 1];
}

async function writeNormalized(path, stream) {
  const temporary = `${path}.partial`;
  const writer = await open(temporary, 'w');
  let pages = 0;
  let sha256 = '';
  let chunks = 0;
  let maxChunkBytes = 0;
  let observedHeapBytes = process.memoryUsage().heapUsed;
  try {
    for await (const chunk of stream) {
      chunks += 1;
      maxChunkBytes = Math.max(maxChunkBytes, Buffer.byteLength(chunk));
      if (chunks % 64 === 0) observedHeapBytes = Math.max(observedHeapBytes, process.memoryUsage().heapUsed);
      const hash = /^> sha256: ([a-f0-9]{64})$/mu.exec(chunk);
      if (hash) sha256 = hash[1];
      const complete = /^> complete: (\d+)$/mu.exec(chunk);
      if (complete) pages = Number(complete[1]);
      await writer.writeFile(chunk);
    }
    await writer.close();
    await rename(temporary, path);
    return { pages, sha256, chunks, outputBytes: (await stat(path)).size,
      maxChunkBytes, observedHeapBytes: Math.max(observedHeapBytes, process.memoryUsage().heapUsed) };
  } catch (error) {
    try { await writer.close(); } finally { await rm(temporary, { force: true }); }
    throw error;
  }
}

async function main() {
  const driverPath = resolve(argumentValue('--driver', defaultDriver));
  const outputPath = resolve(argumentValue('--out', defaultOutput));
  const driver = JSON.parse(await readFile(driverPath, 'utf8'));
  if (!Array.isArray(driver.sources) || !driver.parser?.topLevelHeadings) {
    throw new Error('Driver must provide sources and parser.topLevelHeadings');
  }
  await mkdir(outputPath, { recursive: true });
  const sourceRoot = resolve(argumentValue('--source-root', repositoryRoot));
  const normalizer = createSourceNormalizer(createPdfjsTextExtractor(), driver);
  const report = [];
  for (const source of driver.sources) {
    if (!source.id || !source.developmentPath || !source.role) {
      throw new Error('Source must provide id, role and developmentPath');
    }
    const bytes = new Uint8Array(await readFile(resolve(sourceRoot, source.developmentPath)));
    const start = performance.now();
    const normalized = await writeNormalized(join(outputPath, `${source.id}.md`),
      normalizer.normalize({ sourceId: source.id, bytes }));
    report.push({ sourceId: source.id, role: source.role, ...normalized,
      elapsedMs: Math.round(performance.now() - start) });
  }
  await writeFile(join(outputPath, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify({ outputPath, report }, null, 2)}\n`);
}

await main();
