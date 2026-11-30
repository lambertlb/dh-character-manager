import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PORTRAIT_COMPRESSION_FAILED_MESSAGE,
  PORTRAIT_MAX_INPUT_BYTES,
  PORTRAIT_TOO_LARGE_MESSAGE,
  PORTRAIT_UNSUPPORTED_TYPE_MESSAGE,
  assertSupportedPortraitInput,
  createPortraitMetadata,
  isStoredPortraitDataUrl,
  readStoredPortraitMetadata,
  validatePortraitMetadata,
} from '../../src/app/notesPortrait.ts';

test('portrait input validation accepts supported image types and rejects unsupported or oversized files', () => {
  assert.doesNotThrow(() => assertSupportedPortraitInput({ type: 'IMAGE/PNG', size: 10 }));
  assert.throws(() => assertSupportedPortraitInput({ type: 'text/plain', size: 10 }), new RegExp(PORTRAIT_UNSUPPORTED_TYPE_MESSAGE));
  assert.throws(() => assertSupportedPortraitInput({ type: 'image/png', size: PORTRAIT_MAX_INPUT_BYTES + 1 }), new RegExp(PORTRAIT_TOO_LARGE_MESSAGE));
});

test('stored portrait reader requires canonical MIME and a closed metadata record', () => {
  const portrait = createPortraitMetadata('data:image/webp;base64,AA==');
  assert.deepEqual(readStoredPortraitMetadata(portrait), portrait);
  for (const malformed of [
    null,
    'portrait',
    { ...portrait, extra: true },
    { ...portrait, mimeType: 0 },
    { ...portrait, dataUrl: 0 },
    { ...portrait, updatedAt: 0 },
    { ...portrait, updatedAt: '' },
    { ...portrait, mimeType: 'IMAGE/WEBP' },
    { ...portrait, dataUrl: 'data:image/jpeg;base64,AA==' },
  ]) assert.equal(readStoredPortraitMetadata(malformed), null);
});

test('portrait metadata creation and validation enforce stored MIME and data-url agreement', () => {
  const portrait = createPortraitMetadata('data:image/webp;base64,AA==');
  assert.equal(portrait.mimeType, 'image/webp');
  assert.match(portrait.updatedAt, /^\d{4}-/);
  assert.deepEqual(validatePortraitMetadata({ ...portrait, mimeType: 'IMAGE/WEBP' }), portrait);
  assert.equal(isStoredPortraitDataUrl(portrait.dataUrl, 'image/webp'), true);
  assert.equal(isStoredPortraitDataUrl(portrait.dataUrl, 'image/jpeg'), false);
  assert.throws(() => createPortraitMetadata('invalid'), new RegExp(PORTRAIT_COMPRESSION_FAILED_MESSAGE));
  assert.throws(() => validatePortraitMetadata({ ...portrait, mimeType: 'image/png' }), new RegExp(PORTRAIT_UNSUPPORTED_TYPE_MESSAGE));
  assert.throws(() => validatePortraitMetadata({ ...portrait, dataUrl: 'data:image/jpeg;base64,AA==' }), new RegExp(PORTRAIT_COMPRESSION_FAILED_MESSAGE));
});

test('portrait metadata rejects stored payloads above the canonical size bound', () => {
  const dataUrl = `data:image/webp;base64,${'A'.repeat(300 * 1024)}`;
  assert.throws(() => validatePortraitMetadata({ mimeType: 'image/webp', dataUrl, updatedAt: 'now' }), new RegExp(PORTRAIT_TOO_LARGE_MESSAGE));
});
