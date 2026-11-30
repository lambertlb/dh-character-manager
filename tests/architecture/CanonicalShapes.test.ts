import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());

function readSource(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

function readDeclaration(source: string, name: string): string {
  return new RegExp(
    `export\\s+(?:interface|type)\\s+${name}\\b[\\s\\S]*?(?=\\nexport\\s+(?:interface|type|class|const|function)|$)`,
    'u',
  ).exec(source)?.[0] ?? '';
}

test('canonical persisted interfaces remain closed typed shapes', () => {
  const types = readSource('src/app/types.ts');
  const names = [
    'CharacterDocument',
    'CharacterBuildState',
    'ICharacterExperience',
    'CharacterEquipmentState',
    'PersistedDerivedDataRequest',
    'PersistedEnhancementContribution',
    'CharacterProfilePlayState',
    'CharacterProfileProgression',
    'CharacterAlternateFormCustomForm',
    'CharacterProfile',
    'CharacterPlayModuleState',
    'CharacterPlayActiveMode',
  ];

  for (const name of names) {
    const declaration = readDeclaration(types, name);
    assert.notEqual(declaration, '', `${name} should have one canonical declaration`);
    assert.doesNotMatch(
      declaration,
      /extends\s+Record<string,\s*unknown>|&\s*Record<string,\s*unknown>/u,
      `${name} must not accept arbitrary persisted fields`,
    );
  }
});

test('canonical runtime and enhancement shapes exclude superseded scalar storage', () => {
  const types = readSource('src/app/types.ts');
  const character = readSource('src/app/managers/CharacterManager.ts');
  const runtimeProfile = readDeclaration(types, 'CharacterProfile');
  const playState = readDeclaration(types, 'CharacterProfilePlayState');
  const contribution = readDeclaration(types, 'PersistedEnhancementContribution');

  assert.match(runtimeProfile, /\bbaseValues:\s*CharacterSingletonBaseValues/u);
  assert.doesNotMatch(runtimeProfile, /\bbase:\s*CharacterProfileBase\b/u);
  assert.doesNotMatch(playState, /\bmarkedArmorSlots\b/u);
  assert.match(contribution, /\btarget:\s*CharacterScalarKey/u);
  assert.match(contribution, /\boperation:\s*ScalarEnhancementOperation/u);
  assert.match(contribution, /\bamount:\s*AppliedEnhancementAmount/u);
  assert.doesNotMatch(contribution, /\bstat\??:|\bmode\??:|\bvalue\??:\s*number/u);
  assert.match(
    character,
    /PROFILE_KEYS\s*=\s*\[\s*'id',\s*'kind',\s*'label',\s*'sourceSectionId',\s*'baseValues',\s*'playState',\s*'progression',?\s*\]/u,
  );
  assert.match(
    character,
    /ALTERNATE_FORM_KEYS\s*=\s*\[\s*'id',\s*'templateId',\s*'composition',\s*'customization',\s*'portrait',?\s*\]/u,
  );
  assert.match(character, /\['kind', 'moduleId', 'savedAlternateFormId', 'activationModeId', 'inputSelections'\]/u);
  assert.match(character, /PLAY_STATE_KEYS\s*=\s*\['markedHitPoints',\s*'markedStress',\s*'hope',\s*'goldHandfuls'\]/u);
});

test('maximum capacities use scalar bases and the canonical contribution ledger without parallel persisted fields', () => {
  const shared = JSON.parse(readSource('shared/scalar-definitions.json')) as {
    definitions: Array<{ key: string; displayName: string; category: string; definitionKind: string }>;
  };
  const types = readSource('src/app/types.ts');
  const character = readSource('src/app/managers/CharacterManager.ts');
  const derived = readSource('src/app/managers/DerivedDataManager.ts');
  const document = readDeclaration(types, 'CharacterDocument');
  const runtimeProfile = readDeclaration(types, 'CharacterProfile');

  assert.deepEqual(
    shared.definitions
      .filter((entry) => ['resource.max_hope', 'resource.max_armor_slots'].includes(entry.key)),
    [
      {
        key: 'resource.max_hope',
        displayName: 'Max Hope Slots',
        category: 'resource',
        definitionKind: 'singleton',
      },
      {
        key: 'resource.max_armor_slots',
        displayName: 'Max Armor Slots',
        category: 'resource',
        definitionKind: 'singleton',
      },
    ],
  );
  assert.match(character, /CharacterScalarDefinition\.RESOURCE_MAX_HOPE/u);
  assert.match(derived, /entry\.target === key/u);
  assert.match(derived, /entry\.operation === 'add'/u);
  assert.match(derived, /entry\.operation === 'subtract'/u);
  assert.doesNotMatch(document, /\b(?:maxHope|maxArmorSlots|effectiveMaxHope|effectiveMaxArmorSlots)\b/u);
  assert.doesNotMatch(runtimeProfile, /\b(?:maxHope|maxArmorSlots|effectiveMaxHope|effectiveMaxArmorSlots)\b/u);
});

test('derived stats reject placeholder targets, source-specific totals, and non-owner index mutation', () => {
  const types = readSource('src/app/types.ts');
  const contribution = readDeclaration(types, 'PersistedEnhancementContribution');
  const derivedReadModel = readDeclaration(types, 'CharacterSheetDerivedValueReadModel');
  const forbiddenSourceTotals = /\b(?:equipment|leveling|manual|condition|custom)(?:Evasion|ArmorScore|Threshold|MaxHitPoints|MaxStress|MaxHope|MaxArmorSlots)\b/u;

  assert.match(contribution, /\btarget:\s*CharacterScalarKey/u);
  assert.doesNotMatch(contribution, /\btarget:\s*(?:ResourceChangeTarget|DerivedDataTargetDomain|string)/u);
  assert.doesNotMatch(derivedReadModel, forbiddenSourceTotals);

  for (const manager of [
    'ClassManager.ts',
    'CustomContentManager.ts',
    'EquipmentManager.ts',
    'ExperiencesManager.ts',
    'LevelingManager.ts',
    'EffectsManager.ts',
    'ClassFeatureManager.ts',
    'CharacterSheetManager.ts',
    'TraitsManager.ts',
  ]) {
    const source = readSource(`src/app/managers/${manager}`);
    assert.doesNotMatch(source, /\.(?:baseValues|effectiveValues|breakdowns)\s*(?:\[|\.set\(|=)/u);
    assert.doesNotMatch(source, forbiddenSourceTotals);
  }
});

test('feature managers do not declare manager-local enhancement command or contribution contracts', () => {
  const managerFiles = [
    'ClassManager.ts',
    'CustomContentManager.ts',
    'DomainCardsManager.ts',
    'EquipmentManager.ts',
    'ExperiencesManager.ts',
    'HeritageManager.ts',
    'LevelingManager.ts',
    'EffectsManager.ts',
    'ClassFeatureManager.ts',
    'RestManager.ts',
    'CharacterSheetManager.ts',
    'TraitsManager.ts',
  ];
  const localShapePattern =
    /\b(?:interface|type)\s+\w*(?:Enhancement|DerivedData)\w*(?:Request|Command|Event|Contribution)\w*\b/u;

  for (const file of managerFiles) {
    assert.doesNotMatch(
      readSource(`src/app/managers/${file}`),
      localShapePattern,
      `${file} should consume the canonical enhancement contracts`,
    );
  }
});

test('app events retain named payload interfaces and typed publisher commands', () => {
  const types = readSource('src/app/types.ts');
  const appEvents = readDeclaration(types, 'AppEvents');
  const publisher = readDeclaration(types, 'AppEventPublisher');

  assert.notEqual(appEvents, '');
  assert.notEqual(publisher, '');
  assert.doesNotMatch(appEvents, /Record<string,\s*unknown>/u);
  assert.doesNotMatch(publisher, /\bemit\b/u);
  for (const eventName of [
    'PackChangedEvent',
    'CharacterChangedEvent',
    'DerivedDataRequestsChangedEvent',
    'DerivedDataContributionsChangedEvent',
    'DerivedScalarValuesChangedEvent',
    'LevelingSelectionChangedEvent',
  ]) {
    assert.match(types, new RegExp(`export interface ${eventName}\\b`, 'u'));
    assert.match(appEvents, new RegExp(`:\\s*${eventName}\\b`, 'u'));
  }
});

test('views submit through domain managers instead of CharacterManager storage primitives', () => {
  const viewFiles = [
    'classView.ts',
    'customContentView.ts',
    'domainCardsView.ts',
    'equipmentView.ts',
    'experiencesView.ts',
    'heritageView.ts',
    'levelingView.ts',
    'characterSheetView.ts',
    'traitsView.ts',
  ];

  for (const file of viewFiles) {
    const source = readSource(`src/app/views/${file}`);
    assert.doesNotMatch(
      source,
      /managers\.characterManager\.replace[A-Z]\w*\(/u,
      `${file} must not call CharacterManager storage primitives`,
    );
    assert.doesNotMatch(
      source,
      /\.document\.(?:runtime|build|enhancements)\b/u,
      `${file} must not inspect persisted scalar-bearing slices`,
    );
  }
});
