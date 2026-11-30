import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();

test('ClassFeatureManager uses canonical profile, derived-capacity, and equipment boundaries', () => {
  const source = readFileSync(join(ROOT, 'src/app/managers/ClassFeatureManager.ts'), 'utf8');
  const types = readFileSync(join(ROOT, 'src/app/types.ts'), 'utf8');
  const runtimeInterface = types.match(
    /export interface IClassFeatureManager \{([\s\S]*?)\n\}/,
  )?.[1] ?? '';

  assert.match(source, /derivedDataManager: IDerivedDataManager/);
  assert.match(source, /CharacterScalarDefinition\.RESOURCE_MAX_HIT_POINTS\.key/);
  assert.match(source, /CharacterScalarDefinition\.RESOURCE_MAX_STRESS\.key/);
  assert.match(source, /CharacterScalarDefinition\.RESOURCE_MAX_HOPE\.key/);
  assert.match(source, /getDerivedScalarValue\([^,]+,\s*profileId\)/);
  assert.match(source, /replacePlayState/);
  assert.doesNotMatch(source, /markedArmorSlots|availableArmor|armorSlotsMaximum/);
  assert.doesNotMatch(source, /readEquipmentViewCatalog|readClassPackReadModel/);
  assert.doesNotMatch(source, /\.base\b|getDerivedValue|getEffectiveValue/);
  assert.doesNotMatch(source, /profile:\$\{|beastform|ranger-companion|beastbound/i);
  assert.doesNotMatch(runtimeInterface, /maximum\?: number/);
});

test('ClassFeatureManager keeps one canonical baseValues representation', () => {
  const source = readFileSync(join(ROOT, 'src/app/managers/ClassFeatureManager.ts'), 'utf8');

  assert.match(source, /CHARACTER_SINGLETON_SCALAR_DEFINITIONS/);
  assert.match(source, /module\.profile\?\.baseValues/);
  assert.doesNotMatch(source, /getBaseScalarValue\(definition\.key,\s*'primary'\)/);
  assert.doesNotMatch(source, /traits:\s*\{\}|combat:\s*\{\}|resources:\s*\{\}/);
  assert.doesNotMatch(source, /LEGACY|legacy|compat/i);
});
