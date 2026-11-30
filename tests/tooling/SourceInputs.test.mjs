import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { acquireSourceInputs, readMaintainerSources, verifySourceInputs } from '../../tools/source_inputs.mjs';
const bytes = Buffer.from('%PDF-1.7\nOriginal owned test bytes\n');
const sha = createHash('sha256').update(bytes).digest('hex');
const metadata = (edits = {}) => Buffer.from(JSON.stringify({ sources: [{ id: 'owned-source', developmentPath: '.pack-build/source-pdfs/owned.pdf', publisherPdfUrl: 'https://publisher.test/owned.pdf', pdfSha256: sha, ...edits }] }));
const sources = () => readMaintainerSources(metadata());
const provider = (body = bytes) => ({ async retrieve(source) { return { source, finalUrl: source.url, bytes: body }; } });

test('source acquisition uses reviewed manifest URL/hash and publishes only a complete verified input set', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dhcm-source-input-')); t.after(() => rm(root, { recursive: true, force: true }));
  assert.equal(await verifySourceInputs(root, sources()), false);
  const calls = [];
  await acquireSourceInputs({ root, sources: sources(), provider: { async retrieve(source, signal) { calls.push(source.url); signal.throwIfAborted(); return { source, finalUrl: source.url, bytes }; } } });
  assert.deepEqual(calls, ['https://publisher.test/owned.pdf']);
  assert.deepEqual(await readFile(join(root, sources()[0].path)), bytes);
  assert.equal(await verifySourceInputs(root, sources()), true);
});

test('hash mismatch, non-PDF and cancellation preserve earlier inputs and dispose owned partial work', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dhcm-source-input-')); t.after(() => rm(root, { recursive: true, force: true }));
  await acquireSourceInputs({ root, sources: sources(), provider: provider() });
  await assert.rejects(acquireSourceInputs({ root, sources: sources(), provider: provider(Buffer.from('%PDF-wrong')) }), /digest|hash/iu);
  const abort = new AbortController(), reason = { cancel: 'source' };
  await assert.rejects(acquireSourceInputs({ root, sources: sources(), signal: abort.signal, provider: { async retrieve(source) { abort.abort(reason); return { source, finalUrl: source.url, bytes }; } } }), error => error === reason);
  assert.deepEqual(await readFile(join(root, sources()[0].path)), bytes);
  assert.deepEqual(await readdir(join(root, '.pack-build')), ['source-pdfs']);
  const notPdf = Buffer.from('not a PDF'); const custom = readMaintainerSources(metadata({ pdfSha256: createHash('sha256').update(notPdf).digest('hex') }));
  await assert.rejects(acquireSourceInputs({ root, sources: custom, provider: provider(notPdf) }), /PDF/iu);
});

test('maintainer sources reject unsafe paths, URL protocols, missing pins and duplicate identities', () => {
  for (const developmentPath of ['/tmp/source.pdf', '../source.pdf', '.pack-build/source-pdfs/../source.pdf']) assert.throws(() => readMaintainerSources(metadata({ developmentPath })));
  for (const publisherPdfUrl of ['http://publisher.test/a.pdf', 'file:///tmp/a.pdf', 'https://user:pass@publisher.test/a.pdf', 'https://publisher.test/a.pdf#x']) assert.throws(() => readMaintainerSources(metadata({ publisherPdfUrl })));
  assert.throws(() => readMaintainerSources(metadata({ pdfSha256: '' })));
  const entry = JSON.parse(metadata()).sources[0]; assert.throws(() => readMaintainerSources(Buffer.from(JSON.stringify({ sources: [entry, entry] }))));
});

test('pre-aborted source acquisition performs no fetch and creates no source work', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dhcm-source-input-')); t.after(() => rm(root, { recursive: true, force: true }));
  const abort = new AbortController(), reason = { cancel: 'before' }; abort.abort(reason);
  await assert.rejects(acquireSourceInputs({ root, sources: sources(), signal: abort.signal, provider: { async retrieve() { throw Error('must not fetch'); } } }), error => error === reason);
  assert.deepEqual(await readdir(root), []);
});


test('source boundaries reject malformed identities, receipts, corrupt input and escaping links', async t => {
  for (const id of [null, '', '.', '..', 'a/b', 'a\\b']) assert.throws(() => readMaintainerSources(metadata({ id })));
  for (const raw of [{}, { sources: [] }]) assert.throws(() => readMaintainerSources(Buffer.from(JSON.stringify(raw))));
  assert.throws(() => readMaintainerSources(metadata({ developmentPath: null })));
  assert.throws(() => readMaintainerSources(metadata({ pdfSha256: null })));
  const entry = JSON.parse(metadata()).sources[0];
  assert.throws(() => readMaintainerSources(Buffer.from(JSON.stringify({ sources: [entry, { ...entry, id: 'different' }] }))));
  const root = await mkdtemp(join(tmpdir(), 'dhcm-source-input-')); t.after(() => rm(root, { recursive: true, force: true }));
  for (const edits of [{ source: { id: 'foreign', url: sources()[0].url } }, { source: { id: sources()[0].id, url: 'https://other.test/a.pdf' } }, { finalUrl: 'http://publisher.test/a.pdf' }, { bytes: 'not bytes' }]) {
    await assert.rejects(acquireSourceInputs({ root, sources: sources(), provider: { async retrieve(source) { return { source, finalUrl: source.url, bytes, ...edits }; } } }));
  }
  await acquireSourceInputs({ root, sources: sources(), provider: provider() });
  await writeFile(join(root, sources()[0].path), 'corrupted');
  await assert.rejects(verifySourceInputs(root, sources()), /digest/iu);
  await acquireSourceInputs({ root, sources: sources(), provider: provider() });
  assert.equal(await verifySourceInputs(root, sources()), true);
  const outside = await mkdtemp(join(tmpdir(), 'dhcm-source-outside-')); t.after(() => rm(outside, { recursive: true, force: true }));
  await writeFile(join(outside, 'owned.pdf'), bytes);
  await rm(join(root, '.pack-build/source-pdfs'), { recursive: true });
  await symlink(outside, join(root, '.pack-build/source-pdfs'));
  await assert.rejects(verifySourceInputs(root, sources()), /escapes/iu);
  await assert.rejects(acquireSourceInputs({ root, sources: sources(), provider: provider() }), /escapes/iu);
  await rm(join(root, '.pack-build'), { recursive: true });
  await symlink(outside, join(root, '.pack-build'));
  await assert.rejects(acquireSourceInputs({ root, sources: sources(), provider: provider() }), /escapes/iu);
});
