import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();

test('HeritageManager owns structured heritage state and delegates all feature effects', () => {
  const source = readFileSync(join(ROOT, 'src/app/managers/HeritageManager.ts'), 'utf8');
  const types = readFileSync(join(ROOT, 'src/app/types.ts'), 'utf8');
  const heritageInterface = types.match(
    /export interface IHeritageManager \{([\s\S]*?)\n\}/,
  )?.[1] ?? '';

  assert.match(source, /enhancementManager: IEnhancementManager/);
  assert.match(source, /createContributionsFromEnhancementRecords/);
  assert.match(source, /createRequestsFromEnhancementRequestTemplates/);
  assert.match(source, /reconcileSourceContributions/);
  assert.match(source, /reconcileSourceRequests/);
  assert.match(source, /removeRequestsAndContributionsBySource/);
  assert.match(source, /const PRIMARY_PROFILE_ID = ['"]primary['"]/);
  assert.match(source, /profileId:\s*PRIMARY_PROFILE_ID/);
  assert.match(source, /replaceHeritageState/);
  assert.match(source, /replaceFeatureBuildChoices/);
  assert.doesNotMatch(source, /setBaseScalarValues|getBaseScalarValue|getDerivedScalarValue|getScalarBreakdown/);
  assert.doesNotMatch(source, /resource\.|combat\.|trait\./);
  assert.doesNotMatch(heritageInterface, /scalar|enhancement|contribution/i);
});

test('HeritageManager remains generic and contains no card-specific identities or local effective math', () => {
  const source = readFileSync(join(ROOT, 'src/app/managers/HeritageManager.ts'), 'utf8');

  assert.doesNotMatch(source, /giant|clank|human|simiah|highborne|purposeful|endurance|nimble/i);
  assert.doesNotMatch(source, /effectiveValue|reduce\(|operation\s*===|amount\.value/);
  assert.doesNotMatch(source, /LEGACY|compat|fallback/i);
});
