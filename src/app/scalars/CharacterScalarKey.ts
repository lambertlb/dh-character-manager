declare const RECORD_CHARACTER_SCALAR_KEY: unique symbol;

export type RecordCharacterScalarKey = string & {
  readonly [RECORD_CHARACTER_SCALAR_KEY]: 'RecordCharacterScalarKey';
};

export interface ICharacterScalarKeyFactory {
  createExperienceModifierKey(): RecordCharacterScalarKey;
  isRecordCharacterScalarKey(value: unknown): value is RecordCharacterScalarKey;
  requireRecordCharacterScalarKey(value: unknown): RecordCharacterScalarKey;
  validateUniqueRecordCharacterScalarKeys(values: readonly unknown[]): readonly RecordCharacterScalarKey[];
}

const EXPERIENCE_MODIFIER_KEY_PATTERN =
  /^experience-modifier:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

function createRandomUuidV4(cryptoSource: Pick<Crypto, 'getRandomValues'>): string {
  const bytes = cryptoSource.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hexadecimal = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0'));

  return [
    hexadecimal.slice(0, 4).join(''),
    hexadecimal.slice(4, 6).join(''),
    hexadecimal.slice(6, 8).join(''),
    hexadecimal.slice(8, 10).join(''),
    hexadecimal.slice(10).join(''),
  ].join('-');
}

function createPlatformUuid(): string {
  const cryptoSource = globalThis.crypto;
  if (typeof cryptoSource?.randomUUID === 'function') {
    return cryptoSource.randomUUID();
  }
  if (typeof cryptoSource?.getRandomValues !== 'function') {
    throw new Error('A cryptographic random source is required to create an Experience modifier key.');
  }
  return createRandomUuidV4(cryptoSource);
}

class CharacterScalarKeyFactory implements ICharacterScalarKeyFactory {
  readonly #randomUUID: () => string;
  readonly #generatedKeys = new Set<RecordCharacterScalarKey>();

  constructor(randomUUID: () => string) {
    this.#randomUUID = randomUUID;
  }

  createExperienceModifierKey(): RecordCharacterScalarKey {
    const key = this.requireRecordCharacterScalarKey(`experience-modifier:${this.#randomUUID()}`);
    if (this.#generatedKeys.has(key)) {
      throw new Error(`Duplicate record character scalar key: ${key}`);
    }
    this.#generatedKeys.add(key);
    return key;
  }

  isRecordCharacterScalarKey(value: unknown): value is RecordCharacterScalarKey {
    return typeof value === 'string' && EXPERIENCE_MODIFIER_KEY_PATTERN.test(value);
  }

  requireRecordCharacterScalarKey(value: unknown): RecordCharacterScalarKey {
    if (!this.isRecordCharacterScalarKey(value)) {
      throw new Error('Invalid record character scalar key');
    }
    return value;
  }

  validateUniqueRecordCharacterScalarKeys(values: readonly unknown[]): readonly RecordCharacterScalarKey[] {
    const keys = values.map((value) => this.requireRecordCharacterScalarKey(value));
    if (new Set(keys).size !== keys.length) {
      throw new Error('Duplicate record character scalar key');
    }
    return Object.freeze(keys);
  }
}

export function createCharacterScalarKeyFactory(
  randomUUID: () => string = createPlatformUuid,
): ICharacterScalarKeyFactory {
  return new CharacterScalarKeyFactory(randomUUID);
}

export const characterScalarKeyFactory: ICharacterScalarKeyFactory = createCharacterScalarKeyFactory();
