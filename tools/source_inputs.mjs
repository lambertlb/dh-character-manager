import fs from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { join, resolve, sep, basename } from 'node:path';

export const sourceInputDirectory = '.pack-build/source-pdfs';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const checkAbort = signal => signal?.throwIfAborted();

function legacyIdentity(source) {
  const id = source?.id;
  if (typeof id !== 'string' || !id || /[\\/]/u.test(id) || id === '.' || id === '..') throw Error('Invalid legacy projection identity');
  return id;
}

function officialUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.href !== value) throw Error('Invalid official source URL');
  return url.href;
}

function sourceRow(source, index) {
  const legacyId = legacyIdentity(source);
  if (typeof source.developmentPath !== 'string' || !/^\.pack-build\/source-pdfs\/[^\\/]+\.pdf$/u.test(source.developmentPath)) throw Error('Invalid maintainer source input path');
  if (typeof source.pdfSha256 !== 'string' || !/^[a-f0-9]{64}$/u.test(source.pdfSha256)) throw Error('Missing pinned PDF digest');
  return { path: source.developmentPath, legacyId, id: (index + 1).toString(16).repeat(32), url: officialUrl(source.publisherPdfUrl), sha256: source.pdfSha256 };
}

export function readMaintainerSources(bytes) {
  const driver = JSON.parse(bytes.toString('utf8'));
  if (!Array.isArray(driver.sources) || !driver.sources.length) throw Error('Missing maintainer source metadata');
  const sources = driver.sources.map(sourceRow);
  if (new Set(sources.map(source => source.legacyId)).size !== sources.length) throw Error('Duplicate legacy projection identity');
  if (new Set(sources.map(source => source.path)).size !== sources.length) throw Error('Duplicate maintainer source path');
  return sources;
}

async function contained(root, path) {
  const base = await fs.realpath(root), actual = await fs.realpath(join(root, path));
  if (actual !== base && !actual.startsWith(base + sep)) throw Error('Source input path escapes owned root');
  return actual;
}

export async function verifySourceInputs(root, sources, signal) {
  for (const source of sources) {
    checkAbort(signal);
    let bytes;
    try { bytes = await fs.readFile(await contained(root, source.path)); }
    catch (error) { if (error.code === 'ENOENT') return false; throw error; }
    if (digest(bytes) !== source.sha256) throw Error('Pinned PDF digest mismatch: ' + source.legacyId);
  }
  return true;
}

async function publish(root, stage) {
  const destination = join(root, sourceInputDirectory), backup = destination + '.backup-' + randomUUID();
  let moved = false;
  try { await contained(root, sourceInputDirectory); await fs.rename(destination, backup); moved = true; }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  try { await fs.rename(stage, destination); }
  catch (error) { if (moved) await fs.rename(backup, destination); throw error; }
  if (moved) await fs.rm(backup, { recursive: true, force: true });
}

function validateReceipt(receipt, source) {
  if (receipt.source.id !== source.id || receipt.source.url !== source.url) throw Error('Foreign source acquisition receipt');
  if (new URL(receipt.finalUrl).protocol !== 'https:') throw Error('Official PDF redirect must use HTTPS');
  const bytes = receipt.bytes;
  if (!(bytes instanceof Uint8Array) || digest(bytes) !== source.sha256) throw Error('Pinned PDF digest mismatch: ' + source.legacyId);
  if (Buffer.from(bytes.subarray(0, 5)).toString() !== '%PDF-') throw Error('Source is not a PDF: ' + source.legacyId);
  return bytes;
}

/** Always fetches a fresh complete set; never reads a previous cache as input. */
export async function acquireSourceInputs({ root, sources, provider, signal = new AbortController().signal }) {
  checkAbort(signal);
  root = await fs.realpath(resolve(root));
  await fs.mkdir(join(root, '.pack-build'), { recursive: true });
  await contained(root, '.pack-build');
  const stage = await fs.mkdtemp(join(root, '.pack-build/source-pdfs.pending-'));
  try {
    for (const source of sources) {
      checkAbort(signal);
      const receipt = await provider.retrieve({ id: source.id, url: source.url }, signal);
      checkAbort(signal);
      const bytes = validateReceipt(receipt, source);
      await fs.writeFile(join(stage, basename(source.path)), bytes, { flag: 'wx' });
    }
    checkAbort(signal);
    await publish(root, stage);
    return { directory: join(root, sourceInputDirectory), sources: sources.length };
  } finally { await fs.rm(stage, { recursive: true, force: true }); }
}
