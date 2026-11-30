import {beforeEach,afterEach} from 'node:test';
import {installWindow as installFixtureWindow} from '../support/testSupport.ts';
let restoreFixtureWindow:()=>void;beforeEach(()=>{restoreFixtureWindow=installFixtureWindow().restore;});afterEach(()=>restoreFixtureWindow());
import {createFixtureManagers,acceptFixturePack} from '../support/compiledPackFixture.ts';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import {
  test,
  assert,

  createPackFile,
  readRuntimePack,
  installFakeDocument,
  findFakeElement,
  findFakeElements,
  PROJECT_ROOT,
} from '../support/testSupport.ts';
import { createCharacterSheetMessage } from '../../src/app/views/characterSheetView.ts';
import { CharacterScalarDefinition } from '../../src/app/scalars/scalarDefinitions.generated.ts';
import type { AppView } from '../../src/app/types.ts';

type SourceFile = {
  path: string;
  source: string;
};

const RUNTIME_VIEW: AppView = {
  id: 'summary-sheet',
  label: 'Summary / Sheet',
  title: 'Summary / Sheet',
  description: 'Show the assembled character sheet and play-focused summary.',
};

const SOURCE_ROOT = join(PROJECT_ROOT, 'src', 'app');

function readSource(path: string): string {
  return readFileSync(join(PROJECT_ROOT, path), 'utf8');
}

function readAppSources(directory = SOURCE_ROOT): SourceFile[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolutePath = join(directory, entry.name);

    if (entry.isDirectory()) {
      return readAppSources(absolutePath);
    }

    if (!entry.isFile() || !entry.name.endsWith('.ts')) {
      return [];
    }

    return [{
      path: relative(PROJECT_ROOT, absolutePath),
      source: readFileSync(absolutePath, 'utf8'),
    }];
  });
}

function declaration(source: string, name: string): string {
  return new RegExp(`export\\s+(?:interface|type)\\s+${name}\\b[\\s\\S]*?(?=\\nexport\\s+(?:interface|type)|\\n$)`)
    .exec(source)?.[0] ?? '';
}

async function createLoadedRuntimeManagers(pack = readRuntimePack()) {
  const managers = (await createFixtureManagers());

  await acceptFixturePack(managers.packManager, JSON.parse(await (createPackFile(JSON.stringify(pack))).text()));
  managers.settingsManager.createNewCharacter('Vesper Vale');

  managers.classManager.setPrimaryClass('bard');
  managers.classManager.setPrimarySubclass('wordsmith');
  managers.heritageManager.setPrimaryAncestry('elf');
  managers.heritageManager.setCommunity('highborne');
  managers.levelingManager.setLevel(2, managers.packManager.getLevelingPackReadModel().tiers);
  managers.traitsManager.setBaseTrait('agility', 2);
  managers.traitsManager.setBaseTrait('presence', 1);
  managers.classFeatureManager.updateProfileCounter('primary', 'markedHitPoints', 2);
  managers.classFeatureManager.updateProfileCounter('primary', 'markedStress', 1);
  managers.classFeatureManager.updateProfileCounter('primary', 'hope', 3);
  managers.equipmentManager.addWeaponToAvailable('broadsword');
  managers.equipmentManager.addWeaponToAvailable('shortsword');
  managers.equipmentManager.addArmorToAvailable('chainmail-armor');
  managers.equipmentManager.setEquippedPrimaryWeapon('broadsword');
  managers.equipmentManager.setEquippedSecondaryWeapon('shortsword');
  managers.equipmentManager.setEquippedArmor('chainmail-armor');
  managers.equipmentManager.markEquippedArmorSlot();
  managers.equipmentManager.addItemToAvailable('stride-potion', 2);
  managers.experiencesManager.createExperience({ profileId: 'primary', name: 'Court Musician' });

  return managers;
}

test('runtime sheet manager exposes a typed read model and is wired through app managers', () => {
  const typesSource = readSource('src/app/types.ts');
  const characterSheetManager = declaration(typesSource, 'ICharacterSheetManager');
  const characterSheetReadModel = declaration(typesSource, 'CharacterSheetReadModel');
  const characterSheetWeaponReadModel = declaration(typesSource, 'CharacterSheetWeaponReadModel');
  const appManagers = declaration(typesSource, 'AppManagers');

  assert.match(characterSheetManager, /getReadModel\(\): CharacterSheetReadModel/);
  assert.match(characterSheetWeaponReadModel, /slot: 'primary' \| 'secondary' \| 'non-slot'/);
  assert.match(characterSheetWeaponReadModel, /damageDisplay: string/);
  assert.match(characterSheetReadModel, /identity: CharacterSheetIdentityReadModel/);
  assert.match(characterSheetReadModel, /defenses: CharacterSheetDefenseReadModel/);
  assert.match(characterSheetReadModel, /equipment: CharacterSheetEquipmentReadModel/);
  assert.match(characterSheetReadModel, /features: CharacterSheetFeatureReadModel/);
  assert.doesNotMatch(characterSheetReadModel, /references: CharacterSheetReferenceReadModel/);
  assert.match(appManagers, /characterSheetManager: ICharacterSheetManager/);
});

test('runtime sheet does not construct ad hoc persisted runtime data shapes', () => {
  const runtimeSources = readAppSources().filter((file) => (
    file.path === 'src/app/managers/CharacterSheetManager.ts'
      || file.path === 'src/app/views/characterSheetView.ts'
  ));
  const illegalMatches = runtimeSources.flatMap((file) => (
    file.source.match(/(?:replacePlayState|document\.runtime|\bruntime:\s*\{|\bprofiles:\s*\[|\bplayState:\s*\{|\bprogression:\s*\{)/g) ?? []
  ).map((match) => `${file.path}: ${match}`));

  assert.deepEqual(illegalMatches, [], 'runtime sheet should not construct or replace persisted runtime/profile shapes');
});

test("Summary / Sheet source delegates to the existing runtime owners", () => {
 const source=readSource("src/app/views/characterSheetView.ts");
 assert.match(source,/manager\.getReadModel\(\)/);
 assert.match(source,/equipmentManager\.getEquipmentPlayReadModel\(\)/);
 assert.doesNotMatch(source,/managers\.characterManager|\.getPlayState\(|\.getEquipmentState\(/);
});
