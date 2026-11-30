import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();

test('DerivedDataManager enumerates scalar profiles only through the privileged base-index boundary', () => {
  const source = readFileSync(join(ROOT, 'src/app/managers/DerivedDataManager.ts'), 'utf8');

  assert.match(source, /baseScalarSource: ICharacterBaseScalarSource/);
  assert.match(source, /getBaseScalarProfilesSnapshot\(\)/);
  assert.doesNotMatch(source, /CharacterManager['"]/);
  assert.doesNotMatch(source, /CHARACTER_SINGLETON_SCALAR_DEFINITIONS|ENHANCEMENT_TARGET|DERIVED_TARGET/);
  assert.doesNotMatch(source, /document\.runtime\.profiles|getPlayState\(|getBaseScalarValue\(/);
  assert.doesNotMatch(source, /enhancementAmounts|resolveActivePackData/);
});

test('applied scalar routing is exact-profile and avoids source provenance inference', () => {
  const source = readFileSync(join(ROOT, 'src/app/managers/DerivedDataManager.ts'), 'utf8');
  const types = readFileSync(join(ROOT, 'src/app/types.ts'), 'utf8');

  assert.match(source, /entry\.profileId === profile\.profileId/);
  assert.match(source, /sourceProfile templates must be resolved to an exact profileId/);
  assert.doesNotMatch(source, /profileKind\s*===\s*entry|sourceId\s*===\s*profile/);
  assert.match(types, /interface PersistedEnhancementContribution[\s\S]*?profileId: string/);
  assert.match(types, /interface PersistedDerivedDataRequest[\s\S]*?profileId: string/);
  assert.doesNotMatch(types, /interface PersistedEnhancementContribution[\s\S]*?profile\?: Record<string, unknown>/);
});

test('derived-value notifications are narrow outputs and cannot feed back into derivation', () => {
  const source = readFileSync(join(ROOT, 'src/app/managers/DerivedDataManager.ts'), 'utf8');
  const eventBus = readFileSync(join(ROOT, 'src/app/events/createAppEventBus.ts'), 'utf8');

  assert.match(source, /publishDerivedScalarValuesChanged\(\{ revision: this\.#revision, changedKeys \}\)/);
  assert.match(source, /\.on\('character:changed'/);
  assert.doesNotMatch(source, /\.on\('derived-data:values-changed'/);
  assert.doesNotMatch(source, /setTimeout|queueMicrotask|requestAnimationFrame/);
  assert.match(eventBus, /publishDerivedScalarValuesChanged:[\s\S]*emit\('derived-data:values-changed'/);
});

test('one concrete owner exposes segregated derived, enhancement, and hydration interfaces', () => {
  const source = readFileSync(join(ROOT, 'src/app/managers/DerivedDataManager.ts'), 'utf8');
  const types = readFileSync(join(ROOT, 'src/app/types.ts'), 'utf8');
  const composition = readFileSync(join(ROOT, 'src/app/createAppManagers.ts'), 'utf8');
  const derivedInterface = types.match(/export interface IDerivedDataManager \{([\s\S]*?)\n\}/)?.[1] ?? '';
  const enhancementInterface = types.match(/export interface IEnhancementManager \{([\s\S]*?)\n\}/)?.[1] ?? '';

  assert.match(source, /implements\s+[\s\S]*IDerivedDataManager,[\s\S]*IEnhancementManager,[\s\S]*IDerivedDataStorageManager/);
  assert.match(derivedInterface, /getDerivedScalarValue|getScalarBreakdown|getSnapshots/);
  assert.doesNotMatch(derivedInterface, /addContribution|addRequest|replaceAll|getPendingRequests/);
  assert.match(enhancementInterface, /addContribution|addRequest|getPendingRequests|reconcileSourceContributions/);
  assert.doesNotMatch(enhancementInterface, /getDerivedScalarValue|getScalarBreakdown|getSnapshots/);
  assert.match(types, /interface IDerivedDataStorageManager extends IEnhancementManager/);
  assert.match(composition, /enhancementManager: derivedDataManager/);
  assert.equal(composition.match(/new DerivedDataManager\(/g)?.length, 1);
});

test('enhancement persistence reads stay on the privileged character storage boundary', () => {
  const source = readFileSync(join(ROOT, 'src/app/managers/DerivedDataManager.ts'), 'utf8');

  assert.match(source, /type DerivedDataCharacterStorage = Pick<\s*ICharacterStorageManager,/);
  assert.match(source, /\| 'getDerivedDataRequests'/);
  assert.match(source, /\| 'getDerivedDataContributions'/);
  assert.match(source, /\| 'replaceDerivedDataState'/);
  assert.doesNotMatch(source, /ICharacterManager/);
});
