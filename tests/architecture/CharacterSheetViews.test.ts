import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function readSource(path: string): string {
  return readFileSync(path, 'utf8');
}

test('runtime views consume owner read models without scalar maps, arithmetic, or legacy effect contracts', () => {
  const source = readSource('src/app/views/characterSheetView.ts');
  const sharedPresentationSource = readSource('src/app/views/sheetPresentation.ts');

  assert.match(source, /manager\.getReadModel\(\)/);
  assert.match(source, /effectsManager\.getAvailableEffectsReadModel\(\)/);
  assert.match(source, /effectsManager\.getActiveEffectsSummaryReadModel\(\)/);
  assert.match(source, /enhancementManager\.getEnhancementTemplateCapabilities\(\)/);
  assert.doesNotMatch(source, /\bbaseValues\b|getBaseScalarValue|getDerivedScalarValue|getScalarBreakdown/);
  assert.doesNotMatch(source, /derivedDataManager|getContributionsBySource|contributions\.(?:filter|reduce)/);
  assert.doesNotMatch(source, /\bDerivedDataTarget\b|\bEnhancementAmount\b|\bEnhancementOperation\b/);
  assert.doesNotMatch(source, /activeArmor\?\.tableMeta\.thresholds|armor\.tableMeta\.thresholds/);
  assert.match(source, /maximumDetails/);
  assert.match(sharedPresentationSource, /model\.breakdownLines/);
});

test('runtime views use generated scalar metadata and never maintain handwritten scalar target catalogs', () => {
  const source = readSource('src/app/views/characterSheetView.ts');

  assert.match(source, /CharacterScalarDefinition\.tryFromKey/);
  assert.doesNotMatch(source, /RUNTIME_EFFECT_MANUAL_TARGET_CATEGORIES/);
  assert.doesNotMatch(source, /['"](?:trait|combat|resource)\.[a-z_]+['"]/);
});

test('runtime resource controls route counters and Armor Slots through their existing owners', () => {
  const source = readSource('src/app/views/characterSheetView.ts');

  assert.match(source, /characterSheetManager\.updatePrimaryProfileCounter/);
  assert.match(source, /equipmentManager\.markEquippedArmorSlot\(\)/);
  assert.match(source, /equipmentManager\.unmarkEquippedArmorSlot\(\)/);
  assert.match(source, /maximum: model\.maximum/);
  assert.doesNotMatch(source, /maximum:\s*6/);
  assert.doesNotMatch(source, /updateCounter\(['"]markedArmorSlots['"]/);
});

test('runtime feature controls stay generic and use only Effects owner read models and commands', () => {
  const source = readSource('src/app/views/characterSheetView.ts');

  assert.match(source, /effectsManager\.getFeatureActionsReadModel\(\)/);
  assert.match(source, /effectsManager\.activateFeatureAction\(/);
  assert.match(source, /effectsManager\.endFeatureAction\(/);
  assert.doesNotMatch(source, /CharacterScalarDefinition\.singletonDefinitions/);
  assert.doesNotMatch(source, /transcendence|elemental-origin|elemental-mastery/i);
  assert.doesNotMatch(source, /domainCardsManager\.getActiveSubclassCardDetails/);
});
