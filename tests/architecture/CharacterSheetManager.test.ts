import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();

function readSource(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

test('CharacterSheetManager is a BaseManager composer over narrow public owner surfaces', () => {
  const source = readSource('src/app/managers/CharacterSheetManager.ts');
  const composition = readSource('src/app/createAppManagers.ts');

  assert.match(source, /class CharacterSheetManager extends BaseManager implements ICharacterSheetManager/);
  assert.match(source, /settingsManager: Pick<ISettingsManager/);
  assert.match(source, /traitsManager: Pick<ITraitsManager, 'getTraitBreakdown'>/);
  assert.match(source, /experiencesManager: Pick<[\s\S]*?'getExperienceModifierBreakdown'/);
  assert.match(
    source,
    /derivedDataManager: Pick<[\s\S]*?IDerivedDataManager,[\s\S]*?'getScalarBreakdown'[\s\S]*?'getScalarBreakdownExcludingSource'/,
  );
  assert.match(composition, /new CharacterSheetManager\(\{[\s\S]*?derivedDataManager/);
  assert.doesNotMatch(source, /\bICharacterManager\b|ICharacterBaseScalarSource/);
});

test('generic sheet scalars use generated definitions and exact-profile Derived reads', () => {
  const source = readSource('src/app/managers/CharacterSheetManager.ts');

  assert.match(source, /CharacterScalarDefinition\.COMBAT_EVASION/);
  assert.match(source, /CharacterScalarDefinition\.COMBAT_ARMOR_SCORE/);
  assert.match(source, /CharacterScalarDefinition\.COMBAT_PROFICIENCY/);
  assert.match(source, /CharacterScalarDefinition\.COMBAT_MAJOR_DAMAGE_THRESHOLD/);
  assert.match(source, /CharacterScalarDefinition\.COMBAT_SEVERE_DAMAGE_THRESHOLD/);
  assert.match(source, /CharacterScalarDefinition\.RESOURCE_MAX_HIT_POINTS/);
  assert.match(source, /CharacterScalarDefinition\.RESOURCE_MAX_STRESS/);
  assert.match(source, /CharacterScalarDefinition\.RESOURCE_MAX_HOPE/);
  assert.match(source, /CharacterScalarDefinition\.RESOURCE_MAX_ARMOR_SLOTS/);
  assert.match(source, /getScalarBreakdown\(\s*definition\.key,\s*profileId/);
  assert.match(source, /getScalarBreakdownExcludingSource\([\s\S]*?definition\.key,[\s\S]*?ALTERNATE_FORM_SOURCE,[\s\S]*?profileId/);
  assert.match(source, /#createReadModel\(PRIMARY_PROFILE_ID, null, true\)/);
  assert.doesNotMatch(source, /getDerivedScalarValue/);
  assert.doesNotMatch(source, /['"](?:trait|combat|resource)\.[a-z0-9_.-]+['"]/);
  assert.doesNotMatch(source, /DerivedDataTarget|getDerivedValue|TARGET_(?:MAP|LABELS|KEYS)/);
  assert.doesNotMatch(source, /tableMeta\.thresholds/);
  assert.match(source, /breakdownLines/);
});

test('domain breakdowns and current resources stay delegated to their owning interfaces', () => {
  const source = readSource('src/app/managers/CharacterSheetManager.ts');

  assert.match(source, /#traitsManager\.getTraitBreakdown\(traitId\)/);
  assert.match(source, /#experiencesManager\.getExperienceModifierBreakdown\(profileId, entry\.id\)/);
  assert.match(source, /#classFeatureManager\.getPrimaryProfilePlayState\(\)/);
  assert.match(source, /#equipmentManager\.getEquippedArmorSlotReadModel\(\)/);
  assert.match(source, /maximum:\s*armorSlots\?\.maximumSlots\s*\?\?\s*0/);
  assert.doesNotMatch(source, /markedArmorSlots|readArmorSlotMaximum|readArmorScoreBase/);
  assert.doesNotMatch(source, /contributions\.(?:filter|reduce)|levelingContributions|externalContributions/);
  assert.doesNotMatch(source, /\.amount\.value\s*(?:[+\-*/]|=)/);
});

test('CharacterSheet commands delegate primary intents without local caps, state, or workflow additions', () => {
  const source = readSource('src/app/managers/CharacterSheetManager.ts');

  assert.match(source, /updateProfileCounter\(\s*PRIMARY_PROFILE_ID,\s*counter,\s*value/);
  assert.match(source, /updateProfileGold\(\s*PRIMARY_PROFILE_ID,\s*value/);
  assert.match(source, /adjustProfileGold\(\s*PRIMARY_PROFILE_ID,\s*value/);
  assert.match(source, /updateProfileGoldHandfuls\(\s*PRIMARY_PROFILE_ID,\s*value/);
  assert.doesNotMatch(source, /maximums|Record<CharacterProfileCounterKey|#(?:state|cache|revision)\b/);
  assert.match(source, /#effectsManager\.getFeatureActionsReadModel\(owner\.profileId\)\.actions/);
  assert.doesNotMatch(source, /activateFeatureAction|endFeatureAction|recharge|spentUses|DiceResult|completeRest/);
});
