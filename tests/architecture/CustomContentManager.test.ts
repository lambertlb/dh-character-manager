import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();

function readSource(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

test('CustomContentManager uses the canonical enhancement owner with one composition-root implementation', () => {
  const source = readSource('src/app/managers/CustomContentManager.ts');
  const composition = readSource('src/app/createAppManagers.ts');
  const types = readSource('src/app/types.ts');
  const options = source.match(/interface CustomContentManagerOptions \{([\s\S]*?)\n\}/)?.[1] ?? '';

  assert.match(options, /enhancementManager: IEnhancementManager;/);
  assert.doesNotMatch(options, /enhancementManager\?:|derivedDataManager|EnhancementService/);
  assert.match(composition, /enhancementManager: derivedDataManager/);
  assert.equal(composition.match(/new DerivedDataManager\(/g)?.length, 1);
  assert.doesNotMatch(source, /\bEnhancementService\b/);
  assert.doesNotMatch(composition, /\bEnhancementService\b/);
  assert.doesNotMatch(types, /export interface EnhancementService\b|export type EnhancementService\b/);
});

test('CustomContentManager has no legacy scalar reads, contribution arithmetic, or direct ledger storage', () => {
  const source = readSource('src/app/managers/CustomContentManager.ts');

  assert.doesNotMatch(source, /\bIDerivedDataManager\b|\bDerivedDataTarget\b/);
  assert.doesNotMatch(source, /\bEnhancementAmount\b|\bEnhancementOperation\b/);
  assert.doesNotMatch(source, /get(?:Base|Derived)(?:Scalar)?Value|getScalarBreakdown/);
  assert.doesNotMatch(source, /normalizeContributionInput|createContributionsFromEnhancementRecords/);
  assert.doesNotMatch(source, /replaceDerivedData(?:Requests|Contributions|State)/);
  assert.doesNotMatch(source, /#(?:calculate|apply|resolve)(?:Scalar|Derived|Contribution)/);
  assert.doesNotMatch(source, /\.amount\.value\s*(?:[+\-*/]|=)|\boperation\s*===\s*['"](?:add|subtract|set)['"]/);
});

test('CustomContentManager enumerates generated scalar definitions without a duplicate target catalog or handwritten keys', () => {
  const source = readSource('src/app/managers/CustomContentManager.ts');

  assert.match(source, /CHARACTER_SINGLETON_SCALAR_DEFINITIONS\.map/);
  assert.match(source, /CharacterScalarDefinition\.tryFromKey/);
  assert.doesNotMatch(source, /['"](?:trait|combat|resource)\.[a-z0-9_.-]+['"]/);
  assert.doesNotMatch(source, /(?:ENHANCEMENT_TARGET|DERIVED_TARGET|TARGET_CATALOG|TARGET_OPTIONS)\s*=/);
  assert.match(source, /displayName: definition\.displayName/);
  assert.match(source, /category: definition\.category/);
});
