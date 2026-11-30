import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const APP_ROOT = join(ROOT, 'src/app');
const GENERATED_SCALARS = join(APP_ROOT, 'scalars/scalarDefinitions.generated.ts');

function listTypeScriptFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory()
      ? listTypeScriptFiles(path)
      : path.endsWith('.ts')
        ? [path]
        : [];
  });
}

function read(path: string): string {
  return readFileSync(path, 'utf8');
}

function applicationSources(excluded: readonly string[] = []): Array<{ path: string; source: string }> {
  const excludedPaths = new Set(excluded);
  return listTypeScriptFiles(APP_ROOT)
    .filter((path) => !excludedPaths.has(path))
    .map((path) => ({ path, source: read(path) }));
}

test('pending-unit catalog and superseded scalar artifacts are absent', () => {
  const suiteCatalog = read(join(ROOT, 'tests/suiteCatalog.mjs'));
  assert.doesNotMatch(suiteCatalog, /category:pending-unit/u);
  assert.equal(existsSync(join(APP_ROOT, 'enhancementAmounts.ts')), false);
});

test('application source contains no removed scalar contracts, getters, or compatibility paths', () => {
  const forbidden = [
    /\bDerivedDataTarget\b/u,
    /\bEnhancementOperation\b/u,
    /\benhancementAmounts\b/u,
    /\bgetDerivedValue\b/u,
    /\bLEGACY_STAT_TARGETS\b/u,
    /\blegacyContribution\b/u,
    /\bnormalizeLegacy\b/u,
  ];

  for (const { path, source } of applicationSources()) {
    for (const pattern of forbidden) {
      assert.doesNotMatch(source, pattern, `${relative(ROOT, path)} retains ${pattern}`);
    }
  }
});

test('static scalar addresses exist only in the generated application registry', () => {
  const shared = JSON.parse(read(join(ROOT, 'shared/scalar-definitions.json'))) as {
    definitions: Array<{ key: string; definitionKind: string }>;
  };
  const singletonKeys = shared.definitions
    .filter((entry) => entry.definitionKind === 'singleton')
    .map((entry) => entry.key);

  for (const { path, source } of applicationSources([GENERATED_SCALARS])) {
    for (const key of singletonKeys) {
      assert.equal(
        source.includes(`'${key}'`) || source.includes(`"${key}"`),
        false,
        `${relative(ROOT, path)} handwrites static scalar address ${key}`,
      );
    }
  }
});

test('baseValues access stays within scalar storage owners and the typed runtime-profile pack boundary', () => {
  const directReaders = applicationSources()
    .filter(({ source }) => /\.baseValues\b/u.test(source))
    .map(({ path }) => relative(ROOT, path))
    .sort();

  assert.deepEqual(directReaders, [
    'src/app/classFeatureModulePackReadModel.ts',
    'src/app/managers/CharacterManager.ts',
    'src/app/managers/ClassFeatureManager.ts',
    'src/app/managers/ClassManager.ts',
    'src/app/managers/DerivedDataManager.ts',
    'src/app/managers/characterDocumentCompatibility.ts',
    'src/app/packReadModels.ts',
  ]);
});

test('record scalar key generation remains centralized in CharacterScalarKeyFactory', () => {
  const randomUuidSources = applicationSources()
    .filter(({ source }) => /\brandomUUID\b|\bgetRandomValues\b/u.test(source))
    .map(({ path }) => relative(ROOT, path));

  assert.deepEqual(randomUuidSources, ['src/app/scalars/CharacterScalarKey.ts']);

  const experiencesManager = read(join(APP_ROOT, 'managers/ExperiencesManager.ts'));
  assert.match(experiencesManager, /scalarKeyFactory\.createExperienceModifierKey\(\)/u);
  assert.doesNotMatch(experiencesManager, /experience-modifier:|\brandomUUID\b|\bgetRandomValues\b/u);
});

test('Rest uses current-state and enhancement owners without restoring removed ownership', () => {
  const source = read(join(APP_ROOT, 'managers/RestManager.ts'));

  assert.match(source, /\bIEquipmentManager\b/u);
  assert.match(source, /\bIEnhancementManager\b/u);
  assert.doesNotMatch(source, /\bIDerivedDataManager\b/u);
  assert.doesNotMatch(source, /counter:\s*['"]markedArmorSlots['"]/u);
  assert.doesNotMatch(source, /updateProfileCounter\([^)]*markedArmorSlots/u);
});
