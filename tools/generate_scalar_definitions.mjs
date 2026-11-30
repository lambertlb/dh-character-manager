import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_INPUT = resolve(REPOSITORY_ROOT, 'shared/scalar-definitions.json');
const DEFAULT_OUTPUT = resolve(REPOSITORY_ROOT, 'src/app/scalars/scalarDefinitions.generated.ts');
const DEFINITION_FIELDS = ['category', 'definitionKind', 'displayName', 'key'];
const DEFINITION_KINDS = new Set(['singleton', 'record_target']);
const KEY_PATTERN = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/u;
const CATEGORY_PATTERN = /^[a-z][a-z0-9_]*$/u;

function fail(message) {
  throw new Error(message);
}

function parseArguments(arguments_) {
  const options = {
    check: false,
    input: DEFAULT_INPUT,
    output: DEFAULT_OUTPUT,
  };
  for (let index = 0; index < arguments_.length; index += 1) {
    const argument = arguments_[index];
    if (argument === '--check') {
      options.check = true;
      continue;
    }
    if (argument === '--input' || argument === '--output') {
      const value = arguments_[index + 1];
      if (!value) {
        fail(`${argument} requires a path`);
      }
      options[argument.slice(2)] = resolve(value);
      index += 1;
      continue;
    }
    fail(`unsupported argument: ${argument}`);
  }
  return options;
}

function requireObject(value, path) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    fail(`${path} must be an object`);
  }
  return value;
}

function requireExactFields(value, expected, path) {
  const fields = Object.keys(value).sort();
  if (fields.join('\0') !== [...expected].sort().join('\0')) {
    fail(`${path} must contain exactly: ${[...expected].sort().join(', ')}`);
  }
}

function requireString(value, path) {
  if (typeof value !== 'string' || value.length === 0) {
    fail(`${path} must be a non-empty string`);
  }
  if (value.trim() !== value) {
    fail(`${path} must not have surrounding whitespace`);
  }
  return value;
}

function validateDefinitions(payload) {
  const root = requireObject(payload, 'root');
  requireExactFields(root, ['definitions'], 'root');
  if (!Array.isArray(root.definitions) || root.definitions.length === 0) {
    fail('definitions must be a non-empty array');
  }

  const keys = new Set();
  const identifiers = new Set();
  return root.definitions.map((value, index) => {
    const path = `definitions[${index}]`;
    const definition = requireObject(value, path);
    requireExactFields(definition, DEFINITION_FIELDS, path);
    const key = requireString(definition.key, `${path}.key`);
    const displayName = requireString(definition.displayName, `${path}.displayName`);
    const category = requireString(definition.category, `${path}.category`);
    const definitionKind = requireString(definition.definitionKind, `${path}.definitionKind`);
    if (!KEY_PATTERN.test(key)) {
      fail(`${path}.key must be a dotted lowercase canonical key`);
    }
    if (!CATEGORY_PATTERN.test(category)) {
      fail(`${path}.category must be lowercase snake_case`);
    }
    if (!DEFINITION_KINDS.has(definitionKind)) {
      fail(`${path}.definitionKind must be singleton or record_target`);
    }
    if (keys.has(key)) {
      fail(`duplicate scalar definition key '${key}'`);
    }
    const identifier = identifierFor(key);
    if (identifiers.has(identifier)) {
      fail(`duplicate generated identifier '${identifier}'`);
    }
    keys.add(key);
    identifiers.add(identifier);
    return { key, displayName, category, definitionKind };
  });
}

function identifierFor(key) {
  return key.replaceAll(/[^A-Za-z0-9]+/gu, '_').toUpperCase();
}

function quoted(value) {
  return JSON.stringify(value);
}

function renderDefinitions(definitions) {
  const singletonAddresses = definitions
    .filter((definition) => definition.definitionKind === 'singleton')
    .map((definition) => `  | ${quoted(definition.key)}`)
    .join('\n');
  const recordAddresses = definitions
    .filter((definition) => definition.definitionKind === 'record_target')
    .map((definition) => `  | ${quoted(definition.key)}`)
    .join('\n');
  const instances = definitions.map((definition) => {
    const identifier = identifierFor(definition.key);
    return [
      `  static readonly ${identifier} = Object.freeze(`,
      `    new CharacterScalarDefinition(${quoted(definition.key)}, ${quoted(definition.displayName)}, ${quoted(definition.category)}, ${quoted(definition.definitionKind)}),`,
      `  ) as CharacterScalarDefinition<${quoted(definition.definitionKind)}>;`,
    ].join('\n');
  }).join('\n\n');
  const allIdentifiers = definitions.map((definition) => `    CharacterScalarDefinition.${identifierFor(definition.key)},`).join('\n');
  const singletonIdentifiers = definitions
    .filter((definition) => definition.definitionKind === 'singleton')
    .map((definition) => `    CharacterScalarDefinition.${identifierFor(definition.key)},`)
    .join('\n');
  const recordIdentifiers = definitions
    .filter((definition) => definition.definitionKind === 'record_target')
    .map((definition) => `    CharacterScalarDefinition.${identifierFor(definition.key)},`)
    .join('\n');

  return `// Generated by tools/generate_scalar_definitions.mjs from shared/scalar-definitions.json.
// DO NOT EDIT. Run npm run generate:scalars.

export type ScalarDefinitionKind = 'singleton' | 'record_target';

export type StaticScalarAddress =
${singletonAddresses};

export type RecordTargetDefinitionAddress =
${recordAddresses};

declare const STATIC_CHARACTER_SCALAR_KEY: unique symbol;
declare const RECORD_TARGET_DEFINITION_KEY: unique symbol;

export type StaticCharacterScalarKey = StaticScalarAddress & {
  readonly [STATIC_CHARACTER_SCALAR_KEY]: 'StaticCharacterScalarKey';
};

export type RecordTargetDefinitionKey = RecordTargetDefinitionAddress & {
  readonly [RECORD_TARGET_DEFINITION_KEY]: 'RecordTargetDefinitionKey';
};

type ScalarDefinitionKey<Kind extends ScalarDefinitionKind> =
  Kind extends 'singleton' ? StaticCharacterScalarKey : RecordTargetDefinitionKey;

export type AnyCharacterScalarDefinition =
  | CharacterScalarDefinition<'singleton'>
  | CharacterScalarDefinition<'record_target'>;

export class CharacterScalarDefinition<Kind extends ScalarDefinitionKind = ScalarDefinitionKind> {
  readonly key: ScalarDefinitionKey<Kind>;
  readonly displayName: string;
  readonly category: string;
  readonly definitionKind: Kind;

  private constructor(key: string, displayName: string, category: string, definitionKind: Kind) {
    this.key = key as ScalarDefinitionKey<Kind>;
    this.displayName = displayName;
    this.category = category;
    this.definitionKind = definitionKind;
  }

${instances}

  static readonly all: readonly AnyCharacterScalarDefinition[] = Object.freeze([
${allIdentifiers}
  ]);

  static readonly singletonDefinitions: readonly CharacterScalarDefinition<'singleton'>[] = Object.freeze([
${singletonIdentifiers}
  ]);

  static readonly recordTargetDefinitions: readonly CharacterScalarDefinition<'record_target'>[] = Object.freeze([
${recordIdentifiers}
  ]);

  static readonly #byKey: ReadonlyMap<string, AnyCharacterScalarDefinition> = new Map(
    CharacterScalarDefinition.all.map((definition) => [definition.key, definition]),
  );

  static tryFromKey(key: string): AnyCharacterScalarDefinition | undefined {
    return CharacterScalarDefinition.#byKey.get(key);
  }

  static fromKey(key: string): AnyCharacterScalarDefinition {
    const definition = CharacterScalarDefinition.tryFromKey(key);
    if (!definition) {
      throw new Error(\`Unknown scalar definition key: \${key}\`);
    }
    return definition;
  }

  isSingleton(): this is CharacterScalarDefinition<'singleton'> {
    return this.definitionKind === 'singleton';
  }

  isRecordTarget(): this is CharacterScalarDefinition<'record_target'> {
    return this.definitionKind === 'record_target';
  }
}

export const CHARACTER_SCALAR_DEFINITIONS = CharacterScalarDefinition.all;
export const CHARACTER_SINGLETON_SCALAR_DEFINITIONS = CharacterScalarDefinition.singletonDefinitions;
export const CHARACTER_RECORD_TARGET_DEFINITIONS = CharacterScalarDefinition.recordTargetDefinitions;
`;
}

function main() {
  const options = parseArguments(process.argv.slice(2));
  const payload = JSON.parse(readFileSync(options.input, 'utf8'));
  const generated = renderDefinitions(validateDefinitions(payload));
  if (options.check) {
    const current = readFileSync(options.output, 'utf8');
    if (current !== generated) {
      fail(`${options.output} is stale; run npm run generate:scalars`);
    }
    return;
  }
  mkdirSync(dirname(options.output), { recursive: true });
  writeFileSync(options.output, generated);
}

try {
  main();
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
