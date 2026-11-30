import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();

function readSource(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

test('build completion uses one shared provider contract and collision-safe owner requirement ids', () => {
  const types = readSource('src/app/types.ts');
  const base = readSource('src/app/managers/BaseManager.ts');

  assert.match(types, /export interface IBuildCompletionProvider\s*{[\s\S]*missingRequirementIds: readonly BuildCompletionRequirementId\[\];[\s\S]*hasMissingInformation: boolean;/);
  assert.match(types, /export type BuildCompletionRequirementId\s*=/);
  assert.match(base, /implements IBuildCompletionProvider/);
  assert.match(base, /get hasMissingInformation\(\): boolean\s*{[\s\S]*this\.missingRequirementIds\.length > 0/);
  assert.equal((types.match(/export interface IBuildCompletionProvider\b/g) ?? []).length, 1);
});

test('build-view owners expose completion polymorphically and composition only groups interface providers', () => {
  const types = readSource('src/app/types.ts');
  const composition = readSource('src/app/createAppManagers.ts');
  const providerInterfaces = [
    'INotesManager', 'ICustomContentManager', 'IClassManager', 'IClassFeatureManager',
    'IHeritageManager', 'ITraitsManager', 'IEquipmentManager', 'IDomainCardsManager',
    'ExperiencesManager', 'ILevelingManager', 'ISettingsManager',
  ];

  for (const name of providerInterfaces) {
    assert.match(types, new RegExp(`export interface ${name} extends IBuildCompletionProvider`));
  }
  assert.match(composition, /const buildCompletionProviders: BuildCompletionProviderMap/);
  assert.match(composition, /'class-subclass': \[classManager, classFeatureManager\]/);
  assert.doesNotMatch(composition, /new BuildCompletionManager|class BuildCompletionManager/);
  assert.equal(existsSync(join(ROOT, 'src/app/managers/BuildCompletionManager.ts')), false);
});

test('completion remains derived at owners and does not become view validation, navigation gating, or persisted state', () => {
  const navigation = readSource('src/app/shell/navigation.ts');
  const shell = readSource('src/app/createAppShell.ts');
  const types = readSource('src/app/types.ts');
  const views = [
    'classView.ts', 'heritageView.ts', 'traitsView.ts', 'equipmentView.ts',
    'experiencesView.ts', 'domainCardsView.ts', 'levelingView.ts',
  ].map((file) => readSource(`src/app/views/${file}`)).join('\n');
  const characterDocument = /export interface CharacterDocument\s*{[\s\S]*?\n}/.exec(types)?.[0] ?? '';

  assert.doesNotMatch(navigation, /missingRequirementIds/);
  assert.match(navigation, /hasMissingInformation/);
  assert.match(shell, /buildCompletionProviders/);
  assert.doesNotMatch(shell, /(?:class|heritage|traits|equipment|experiences|domainCards|leveling)Manager\.hasMissingInformation/);
  assert.doesNotMatch(views, /hasMissingInformation|missingRequirementIds/);
  assert.doesNotMatch(characterDocument, /completion|missingRequirement/i);
});

test('every typed build requirement maps to an existing build-view target without Runtime mapping', () => {
  const types = readSource('src/app/types.ts');
  const requirementBlock = types.match(/export type BuildCompletionRequirementId =([\s\S]*?);/u)?.[1] ?? '';
  const requirementIds = [...requirementBlock.matchAll(/'([^']+)'/gu)].map((match) => match[1]);
  const buildViews = [
    'classView.ts', 'heritageView.ts', 'traitsView.ts', 'equipmentView.ts',
    'experiencesView.ts', 'domainCardsView.ts', 'levelingView.ts',
  ].map((file) => readSource(`src/app/views/${file}`)).join('\n');

  assert.ok(requirementIds.length > 0);
  for (const requirementId of requirementIds) {
    assert.match(buildViews, new RegExp(requirementId.replaceAll('.', '\\.'), 'u'));
  }
  assert.doesNotMatch(readSource('src/app/views/characterSheetView.ts'), /buildCompletionRequirementIds/);
});

test('Equipment completion represents required starting choices but not optional Runtime loadout', () => {
  const types = readSource('src/app/types.ts');
  const manager = readSource('src/app/managers/EquipmentManager.ts');
  const view = readSource('src/app/views/equipmentView.ts');

  assert.match(types, /'equipment\.starting-items'/u);
  assert.match(manager, /missing\.push\('equipment\.starting-items'\)/u);
  assert.match(view, /markBuildCompletionTarget\([^;]*'equipment\.starting-items'/su);
  assert.doesNotMatch(types, /'equipment\.(?:primary-weapon|armor)'/u);
  assert.doesNotMatch(manager, /missing\.push\('equipment\.(?:primary-weapon|armor)'\)/u);
  assert.doesNotMatch(view, /markBuildCompletionTarget\([^;]*'equipment\.(?:primary-weapon|armor)'/su);
});

test('Leveling completion owns only advancement budget and actionable companion training', () => {
  const types = readSource('src/app/types.ts');
  const manager = readSource('src/app/managers/LevelingManager.ts');
  const view = readSource('src/app/views/levelingView.ts');

  assert.match(types, /'leveling\.advancement-budget'/u);
  assert.match(types, /'leveling\.companion-training'/u);
  assert.doesNotMatch(types, /'leveling\.destination-workflows'/u);
  assert.match(manager, /missing\.push\('leveling\.advancement-budget'\)/u);
  assert.doesNotMatch(manager, /missing\.push\('leveling\.destination-workflows'\)/u);
  assert.match(view, /markBuildCompletionTarget\([^;]*'leveling\.advancement-budget'/su);
  assert.match(view, /markBuildCompletionTarget\([^;]*'leveling\.companion-training'/su);
});

test('build completion providers stay with their actionable tab except the shared Class setup view', () => {
  const composition = readSource('src/app/createAppManagers.ts');
  const levelingView = readSource('src/app/views/levelingView.ts');
  const experiencesView = readSource('src/app/views/experiencesView.ts');
  const domainCardsView = readSource('src/app/views/domainCardsView.ts');

  assert.match(composition, /'class-subclass': \[classManager, classFeatureManager\]/u);
  assert.match(composition, /leveling: \[levelingManager\]/u);
  assert.match(composition, /experiences: \[experiencesManager\]/u);
  assert.match(composition, /'domains-cards': \[domainCardsManager\]/u);
  assert.doesNotMatch(levelingView, /experiences\.|domains-cards\./u);
  assert.match(experiencesView, /'experiences\.pending-grants'/u);
  assert.match(domainCardsView, /'domains-cards\.pending-grants'/u);
});
