import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();

test('CharacterManager owns only canonical baseValues and closed scalar reads', () => {
  const source = readFileSync(join(ROOT, 'src/app/managers/CharacterManager.ts'), 'utf8');

  assert.match(source, /CHARACTER_SINGLETON_SCALAR_DEFINITIONS/);
  assert.match(source, /getBaseScalarValue\(key: CharacterScalarKey/);
  assert.match(source, /#runtimeBaseIndexes/);
  assert.doesNotMatch(source, /enhancementAmounts|LEGACY_STAT_TARGETS|DerivedDataTarget/);
  assert.doesNotMatch(source, /getTraitState|getBaseTraitValue|getPrimaryRuntimeProfileBase|replaceTraitState/);
  assert.doesNotMatch(source, /normalizeLegacy|LegacyImport|\.base\.traits/);
});

test('complete reset stays class agnostic and obsolete CharacterManager normalizer contracts stay removed', () => {
  const source = readFileSync(join(ROOT, 'src/app/managers/CharacterManager.ts'), 'utf8');
  const types = readFileSync(join(ROOT, 'src/app/types.ts'), 'utf8');

  assert.match(source, /resetToNewCharacter\(\)/);
  assert.doesNotMatch(source, /resetCharacterForPrimaryClass|resetToNewCharacter\([^)]/);
  assert.doesNotMatch(types, /CharacterPersistedSliceNormalizerFactory|CharacterSliceDescriptor/);
  assert.doesNotMatch(types, /CharacterClassStateLegacyImport|CharacterEquipmentStateLegacyImport/);
});

test('general character consumers cannot read the enhancement ledger', () => {
  const types = readFileSync(join(ROOT, 'src/app/types.ts'), 'utf8');
  const characterManager = types.match(
    /export interface ICharacterManager \{([\s\S]*?)\n\}/,
  )?.[1] ?? '';
  const storageManager = types.match(
    /export interface ICharacterStorageManager extends ICharacterManager \{([\s\S]*?)\n\}/,
  )?.[1] ?? '';

  assert.notEqual(characterManager, '');
  assert.notEqual(storageManager, '');
  assert.doesNotMatch(characterManager, /getDerivedDataRequests|getDerivedDataContributions/);
  assert.match(storageManager, /getDerivedDataRequests\(\): DerivedDataRequest\[\]/);
  assert.match(storageManager, /getDerivedDataContributions\(\): EnhancementEntry\[\]/);
  assert.match(storageManager, /replaceDerivedDataState\(/);
});
