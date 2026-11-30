import test from 'node:test';
import assert from 'node:assert/strict';

import { createCharacterScalarKeyFactory } from '../../../src/app/scalars/CharacterScalarKey.ts';

const FIRST_UUID = '550e8400-e29b-41d4-a716-446655440000';
const SECOND_UUID = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';

function withPlatformCrypto<T>(crypto: Crypto, callback: () => T): T {
  const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: crypto });

  try {
    return callback();
  } finally {
    if (originalDescriptor) {
      Object.defineProperty(globalThis, 'crypto', originalDescriptor);
    } else {
      Reflect.deleteProperty(globalThis, 'crypto');
    }
  }
}

test('record scalar key factory creates and validates opaque Experience modifier keys', () => {
  const uuids = [FIRST_UUID, SECOND_UUID];
  const factory = createCharacterScalarKeyFactory(() => uuids.shift() ?? SECOND_UUID);

  const first = factory.createExperienceModifierKey();
  const second = factory.createExperienceModifierKey();

  assert.equal(first, `experience-modifier:${FIRST_UUID}`);
  assert.equal(second, `experience-modifier:${SECOND_UUID}`);
  assert.equal(factory.isRecordCharacterScalarKey(first), true);
  assert.equal(factory.isRecordCharacterScalarKey('experience.modifier'), false);
  assert.equal(factory.isRecordCharacterScalarKey(`experience-modifier:${FIRST_UUID.toUpperCase()}`), false);
  assert.equal(factory.requireRecordCharacterScalarKey(first), first);
  assert.throws(
    () => factory.requireRecordCharacterScalarKey('experience-modifier:not-a-uuid'),
    /invalid record character scalar key/i,
  );
});

test('record scalar key factory rejects duplicate generated or imported identities', () => {
  const factory = createCharacterScalarKeyFactory(() => FIRST_UUID);
  factory.createExperienceModifierKey();

  assert.throws(() => factory.createExperienceModifierKey(), /duplicate record character scalar key/i);
  assert.throws(
    () => factory.validateUniqueRecordCharacterScalarKeys([
      `experience-modifier:${FIRST_UUID}`,
      `experience-modifier:${FIRST_UUID}`,
    ]),
    /duplicate record character scalar key/i,
  );
  assert.deepEqual(
    factory.validateUniqueRecordCharacterScalarKeys([
      `experience-modifier:${FIRST_UUID}`,
      `experience-modifier:${SECOND_UUID}`,
    ]),
    [
      `experience-modifier:${FIRST_UUID}`,
      `experience-modifier:${SECOND_UUID}`,
    ],
  );
});

test('default record scalar key factory uses the platform UUID source', () => {
  const key = createCharacterScalarKeyFactory().createExperienceModifierKey();

  assert.match(key, /^experience-modifier:[0-9a-f-]{36}$/u);
});

test('default record scalar key factory preserves the platform randomUUID path when available', () => {
  let randomValueCalls = 0;
  const crypto = {
    randomUUID: () => FIRST_UUID,
    getRandomValues: (array: Uint8Array) => {
      randomValueCalls += 1;
      return array;
    },
  } as unknown as Crypto;

  const key = withPlatformCrypto(
    crypto,
    () => createCharacterScalarKeyFactory().createExperienceModifierKey(),
  );

  assert.equal(key, `experience-modifier:${FIRST_UUID}`);
  assert.equal(randomValueCalls, 0);
});

test('default record scalar key factory falls back to an RFC 4122 UUID v4 when randomUUID is unavailable', () => {
  let suppliedByteLength = 0;
  const crypto = {
    getRandomValues: (array: Uint8Array) => {
      suppliedByteLength = array.byteLength;
      array.set(Array.from({ length: 16 }, (_, index) => index));
      return array;
    },
  } as unknown as Crypto;

  const key = withPlatformCrypto(
    crypto,
    () => createCharacterScalarKeyFactory().createExperienceModifierKey(),
  );

  assert.equal(suppliedByteLength, 16);
  assert.equal(key, 'experience-modifier:00010203-0405-4607-8809-0a0b0c0d0e0f');
});
