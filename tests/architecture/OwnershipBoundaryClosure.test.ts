import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { test, assert, PROJECT_ROOT } from '../support/testSupport.ts';

function readSource(path: string): string {
  return readFileSync(join(PROJECT_ROOT, path), 'utf8');
}

test('A1 workflows use segregated owners and delegate canonical ledger record construction', () => {
  const selectedFiles = [
    'ClassManager.ts',
    'DomainCardsManager.ts',
    'TraitsManager.ts',
    'ExperiencesManager.ts',
    'LevelingManager.ts',
    'EquipmentManager.ts',
    'ClassFeatureManager.ts',
    'RestManager.ts',
    'SettingsManager.ts',
  ];
  const selected = selectedFiles.map((file) => readSource(`src/app/managers/${file}`)).join('\n');

  assert.doesNotMatch(selected, /IDerivedDataManager\s*&\s*IEnhancementManager|IEnhancementManager\s*&\s*IDerivedDataManager/u);
  assert.doesNotMatch(selected, /resolveRequestWithContributions/u);
  assert.doesNotMatch(selected, /const\s+\w+\s*:\s*PersistedEnhancementContribution\s*=|as\s+PersistedEnhancementContribution\s*;/u);
  assert.doesNotMatch(selected, /replaceDerivedData(?:Requests|Contributions|State)\s*\(/u);
  assert.doesNotMatch(selected, /localStorage\.|\.dispatchEvent\s*\(|\.emit\s*\(/u);
  assert.doesNotMatch(readSource('src/app/managers/LevelingManager.ts'), /status:\s*'pending'/u);
  assert.match(selected, /createContributionsFromEnhancementRecords/u);
  assert.match(selected, /resolveRequestWithSelections/u);
  assert.match(readSource('src/app/managers/LevelingManager.ts'), /createRequestFromDefinition/u);
});

test('A1 progression consumers use Leveling tier ownership without threshold copies', () => {
  const managerDirectory = join(PROJECT_ROOT, 'src', 'app', 'managers');
  const consumers = readdirSync(managerDirectory)
    .filter((file) => file.endsWith('Manager.ts') && file !== 'LevelingManager.ts')
    .map((file) => readFileSync(join(managerDirectory, file), 'utf8'))
    .join('\n');

  assert.doesNotMatch(consumers, /\blevel\s*(?:>=|>|<=|<)\s*(?:2|5|8)\b/u);
  for (const file of ['EquipmentManager.ts', 'RestManager.ts', 'ClassFeatureManager.ts', 'TraitsManager.ts']) {
    assert.match(readSource(`src/app/managers/${file}`), /getCurrentTier/u);
  }
});

test('A1 views render owner Leveling, composition, export-readiness, and Experience validation facts', () => {
  const leveling = readSource('src/app/views/levelingView.ts');
  const alternateForm = readSource('src/app/views/alternateFormView.ts');
  const settings = readSource('src/app/views/settingsView.ts');
  const experiences = readSource('src/app/views/experiencesView.ts');

  assert.doesNotMatch(leveling, /getLevelingPackReadModel|isCanonicalMulticlass|selectionCost/u);
  assert.doesNotMatch(alternateForm, /readCompositionChoices|isTemplateSelectionComplete/u);
  assert.match(alternateForm, /configuration\.groups|configuration\.canApply/u);
  assert.match(settings, /getPdfExportReadiness/u);
  assert.doesNotMatch(settings, /getAlternateFormReadModel/u);
  assert.match(experiences, /validateExperienceInput/u);
  assert.doesNotMatch(experiences, /MAX_EXPERIENCE|capacity\s*[<>=]/u);
});

test('A1 Companion setup and training consume typed pack facts without prose dispatch', () => {
  const runtime = readSource('src/app/managers/ClassFeatureManager.ts');
  const leveling = readSource('src/app/managers/LevelingManager.ts');
  const translator = readSource('src/app/classFeatureModulePackReadModel.ts');

  assert.match(runtime, /module\.setupFields/u);
  assert.match(leveling, /trainingAllowance/u);
  assert.match(translator, /setupFields|trainingAllowance/u);
  assert.doesNotMatch(
    `${runtime}\n${leveling}`,
    /\.text\.match\(|new RegExp|Advanced Training|Expert Training|Ranger Companion|Companion Experience|what kind of animal|give them a name/iu,
  );
});
