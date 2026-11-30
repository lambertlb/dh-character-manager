import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();

function readSource(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

test('EffectsManager separates effective snapshot reads from canonical enhancement writes', () => {
  const source = readSource('src/app/managers/EffectsManager.ts');
  const composition = readSource('src/app/createAppManagers.ts');

  assert.match(source, /class EffectsManager extends BaseManager implements IEffectsManager/);
  assert.match(source, /Pick<\s*IEnhancementManager,/);
  assert.match(source, /enhancementManager: EffectsEnhancementBoundary/);
  assert.match(composition, /new EffectsManager\(\{[\s\S]*?enhancementManager: derivedDataManager/);
  assert.match(source, /Pick<\s*IDerivedDataManager,[\s\S]*?'getSnapshot'/);
  assert.doesNotMatch(source, /\bDerivedDataTarget\b|getBaseScalarValue/);
});

test('EffectsManager targets generated scalar definitions without a handwritten scalar catalog', () => {
  const source = readSource('src/app/managers/EffectsManager.ts');

  assert.match(source, /CharacterScalarDefinition\.TRAIT_AGILITY/);
  assert.match(source, /CharacterScalarDefinition\.COMBAT_EVASION/);
  assert.match(source, /CharacterScalarDefinition\.RESOURCE_MAX_HIT_POINTS/);
  assert.match(source, /CharacterScalarDefinition\.tryFromKey/);
  assert.doesNotMatch(source, /['"](?:trait|combat|resource)\.[a-z0-9_.-]+['"]/);
  assert.doesNotMatch(source, /TARGET_LABELS|MANUAL_EFFECT_TARGETS|MANUAL_EFFECT_TARGET_SET/);
});

test('manual damage-threshold intent remains one policy with an atomic canonical target pair', () => {
  const source = readSource('src/app/managers/EffectsManager.ts');

  assert.equal(source.match(/manual:combat\.damage_threshold_bonus/g)?.length, 1);
  assert.match(source, /COMBAT_MAJOR_DAMAGE_THRESHOLD\.key,[\s\S]*COMBAT_SEVERE_DAMAGE_THRESHOLD\.key/);
  assert.doesNotMatch(source, /CharacterScalarDefinition\.COMBAT_DAMAGE_THRESHOLD_BONUS/);
});

test('runtime feature actions keep minimal option identity in Effects and mechanical state in the enhancement ledger', () => {
  const source = readSource('src/app/managers/EffectsManager.ts');
  const types = readSource('src/app/types.ts');
  const activationShape = types.match(
    /export interface CharacterFeatureActionActivation \{([\s\S]*?)\n\}/,
  )?.[1] ?? '';

  assert.doesNotMatch(source, /FeatureActionManager|DiceResultRequest/);
  assert.match(source, /getContributionsBySource/);
  assert.match(types, /featureActionActivations: CharacterFeatureActionActivation\[\]/);
  assert.match(types, /featureActionUses: CharacterFeatureActionUse\[\]/);
  assert.match(types, /selectedOptionIds: string\[\]/);
  assert.doesNotMatch(activationShape, /target|contributionId|amount|duration|recharge/);
  assert.doesNotMatch(source, /replaceDerivedData(?:Requests|Contributions|State)/);
});

test('feature actions contain no card-specific dispatch and rest notification creates no Rest-to-Effects dependency', () => {
  const effects = readSource('src/app/managers/EffectsManager.ts');
  const rest = readSource('src/app/managers/RestManager.ts');

  assert.doesNotMatch(effects, /Transcendence|Elemental|Sorcerer|Rogue|Warden/);
  assert.doesNotMatch(effects, /Creature Comfort|Armored|Bonded|Vicious|Companion/);
  assert.match(effects, /Pick<ILevelingManager, 'getSelectedSubsystemRuntimeActionSources'>/);
  assert.match(effects, /Pick<IClassFeatureManager,[\s\S]*?'updateProfileCounter'/);
  assert.doesNotMatch(effects, /new LevelingManager|new ClassFeatureManager|mark_primary_armor_slot/);
  assert.doesNotMatch(effects, /(?:air|earth|fire|water)['"]/i);
  assert.match(rest, /publishRestCompleted/);
  assert.doesNotMatch(rest, /IEffectsManager|EffectsManager/);
});
