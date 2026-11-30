import {beforeEach,afterEach} from 'node:test';
import {installWindow as installFixtureWindow} from '../../support/sourceTestSupport.ts';
let restoreFixtureWindow:()=>void;beforeEach(()=>{restoreFixtureWindow=installFixtureWindow().restore;});afterEach(()=>restoreFixtureWindow());
import {createFixtureManagers,acceptFixturePack} from '../../support/sourceCompiledPackFixture.ts';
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
} from '../../support/sourceTestSupport.ts';
import { createCharacterSheetMessage } from '../../../src/app/views/characterSheetView.ts';
import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import type { AppView } from '../../../src/app/types.ts';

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

test('runtime sheet read model is assembled from owner-backed manager surfaces', async () => {
  const managers = await createLoadedRuntimeManagers();
  const model = managers.characterSheetManager.getReadModel();

  assert.equal(model.identity.characterName, 'Vesper Vale');
  assert.equal(model.identity.heritage, 'Elf / Highborne');
  assert.equal(model.identity.className, 'Bard');
  assert.equal(model.identity.subclassName, 'Wordsmith');
  assert.equal(model.identity.level, 2);
  assert.deepEqual(
    model.defenses.evasion.breakdown,
    managers.derivedDataManager.getScalarBreakdown(CharacterScalarDefinition.COMBAT_EVASION.key),
  );
  assert.deepEqual(
    model.defenses.armorScore.breakdown,
    managers.derivedDataManager.getScalarBreakdown(CharacterScalarDefinition.COMBAT_ARMOR_SCORE.key),
  );
  assert.deepEqual(
    model.defenses.majorDamageThreshold.breakdown,
    managers.derivedDataManager.getScalarBreakdown(CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key),
  );
  assert.deepEqual(
    model.defenses.severeDamageThreshold.breakdown,
    managers.derivedDataManager.getScalarBreakdown(CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD.key),
  );
  assert.deepEqual(
    model.proficiency.breakdown,
    managers.derivedDataManager.getScalarBreakdown(CharacterScalarDefinition.COMBAT_PROFICIENCY.key),
  );
  assert.equal(model.traits.find((entry) => entry.id === 'agility')?.effectiveValue, 2);
  assert.deepEqual(
    model.traits.find((entry) => entry.id === 'presence')?.breakdown,
    managers.traitsManager.getTraitBreakdown('presence'),
  );
  assert.equal(model.resources.hitPoints.marked, 2);
  assert.equal(model.resources.stress.marked, 1);
  assert.equal(model.resources.hope.current, 3);
  assert.equal(model.resources.armorSlots.marked, 1);
  for (const [resource, definition] of [
    [model.resources.hitPoints, CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS],
    [model.resources.stress, CharacterScalarDefinition.RESOURCE_MAX_STRESS],
    [model.resources.hope, CharacterScalarDefinition.RESOURCE_MAX_HOPE],
    [model.resources.armorSlots, CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS],
  ] as const) {
    const breakdown = managers.derivedDataManager.getScalarBreakdown(definition.key);
    assert.equal(resource.maximum, breakdown.effectiveValue);
    assert.deepEqual(resource.maximumDetails.breakdown, breakdown);
    assert.equal(resource.maximumDetails.target, definition.key);
  }
  assert.deepEqual(model.resources.gold, {
    goldHandfuls: 0,
    handfuls: 0,
    bags: 0,
    chest: 0,
  });
  assert.equal(model.equipment.activeWeapons.map((entry) => entry.name).join(', '), 'Broadsword, Shortsword');
  assert.equal(model.equipment.activeArmor?.title, 'Chainmail Armor');
  assert.equal(model.equipment.inventory[0]?.entry?.title, 'Stride Potion');
  assert.equal(model.equipment.inventory[0]?.quantity, 2);
  assert.equal(model.experiences[0]?.entry.name, 'Court Musician');
  assert.equal(
    model.experiences[0]?.modifier.total,
    managers.experiencesManager.getExperienceModifierBreakdown('primary', model.experiences[0]?.entry.id).total,
  );
  assert.ok(model.features.classFeatures.some((entry) => entry.name === 'Rally'));
  assert.ok(model.features.hopeFeature?.name);
  assert.ok(model.features.subclassFeatures.length > 0);
});

test('runtime sheet subclass features contain only owned cards and refresh after upgrade rollback', async () => {
  const managers = await createLoadedRuntimeManagers();
  const tiers = managers.packManager.getLevelingPackReadModel().tiers;
  const tierThree = tiers.find((tier) => tier.tier === 3);
  const subclassUpgrade = tierThree?.options.find((option) => option.kind === 'subclass-upgrade');
  assert.ok(tierThree);
  assert.ok(subclassUpgrade);

  assert.deepEqual(
    managers.characterSheetManager.getReadModel().features.subclassFeatures.map((entry) => ({
      id: entry.id,
      name: entry.name,
      sourceKind: entry.sourceKind,
      sourceId: entry.sourceId,
      subclassSource: entry.subclassSource,
      sourceLabel: entry.sourceLabel,
    })),
    [{
      id: 'subclass-wordsmith-foundation-rousing-speech-heart-of-a-poet',
      name: 'Rousing Speech & Heart of a Poet',
      sourceKind: 'subclass',
      sourceId: 'wordsmith',
      subclassSource: 'primary',
      sourceLabel: 'Primary · Wordsmith',
    }],
  );

  managers.levelingManager.setLevel(5, tiers);
  managers.levelingManager.setOptionBoxSelected(
    tiers,
    tierThree,
    subclassUpgrade,
    'tier-3:subclass-upgrade:1',
    true,
  );
  assert.deepEqual(
    managers.characterSheetManager.getReadModel().features.subclassFeatures.map((entry) => entry.name),
    ['Rousing Speech & Heart of a Poet', 'Eloquent'],
  );

  managers.levelingManager.setOptionBoxSelected(
    tiers,
    tierThree,
    subclassUpgrade,
    'tier-3:subclass-upgrade:1',
    false,
  );
  assert.deepEqual(
    managers.characterSheetManager.getReadModel().features.subclassFeatures.map((entry) => entry.name),
    ['Rousing Speech & Heart of a Poet'],
  );
});

test('runtime sheet read model includes active non-slot weapons without consuming primary or secondary slots', async () => {
  const managers = await createLoadedRuntimeManagers();

  managers.equipmentManager.addWeaponToAvailable('light-frame-wheelchair');
  managers.equipmentManager.equipWeaponInPlay('light-frame-wheelchair');

  const model = managers.characterSheetManager.getReadModel();

  assert.deepEqual(
    model.equipment.activeWeapons.map((entry) => ({
      slot: entry.slot,
      title: entry.name,
    })),
    [
      { slot: 'primary', title: 'Broadsword' },
      { slot: 'secondary', title: 'Shortsword' },
      { slot: 'non-slot', title: 'Light-Frame Wheelchair' },
    ],
  );
  assert.equal(managers.equipmentManager.getEquipmentState().equipped.primaryWeaponId, 'broadsword');
  assert.equal(managers.equipmentManager.getEquipmentState().equipped.secondaryWeaponId, 'shortsword');
});

test('runtime sheet active weapon damage uses base proficiency one for a new level-one character', async () => {
  const managers = (await createFixtureManagers());

  await acceptFixturePack(managers.packManager, JSON.parse(await (createPackFile(JSON.stringify(readRuntimePack()))).text()));
  managers.settingsManager.createNewCharacter('Level One Damage');
  managers.equipmentManager.addWeaponToAvailable('broadsword');
  managers.equipmentManager.setEquippedPrimaryWeapon('broadsword');

  const model = managers.characterSheetManager.getReadModel();

  assert.equal(model.proficiency.value, 1);
  assert.equal(model.proficiency.breakdown.baseValue, 1);
  assert.deepEqual(
    managers.characterManager.getDerivedDataContributions()
      .filter((entry) => entry.target === 'combat.proficiency'),
    [],
  );
  assert.equal(
    model.equipment.activeWeapons.find((entry) => entry.id === 'broadsword')?.damageDisplay,
    '1d8 Physical',
  );
});

test('runtime sheet active weapon damage display uses derived proficiency without multiplying flat modifiers', async () => {
  const managers = await createLoadedRuntimeManagers(readRuntimePack());

  managers.equipmentManager.addWeaponToAvailable('battleaxe');
  managers.equipmentManager.addWeaponToAvailable('improved-shortsword');
  managers.equipmentManager.setEquippedPrimaryWeapon('broadsword');

  const levelTwoModel = managers.characterSheetManager.getReadModel();

  assert.equal(levelTwoModel.proficiency.value, 2);
  assert.equal(
    levelTwoModel.equipment.activeWeapons.find((entry) => entry.id === 'broadsword')?.damageDisplay,
    '2d8 Physical',
  );

  managers.derivedDataManager.addContribution({
    id: 'test:proficiency:+1',
    sourceKind: 'test',
    sourceId: 'runtime-sheet-active-weapon-damage',
    profileId: 'primary',
    target: CharacterScalarDefinition.COMBAT_PROFICIENCY.key,
    operation: 'add',
    amount: { kind: 'fixed', value: 1 },
    duration: 'permanent',
  });
  managers.equipmentManager.setEquippedSecondaryWeapon('improved-shortsword');

  const proficientModel = managers.characterSheetManager.getReadModel();

  assert.equal(proficientModel.proficiency.value, 3);
  assert.deepEqual(
    proficientModel.equipment.activeWeapons.map((entry) => ({
      id: entry.id,
      damageDisplay: entry.damageDisplay,
    })),
    [
      {
        id: 'broadsword',
        damageDisplay: '3d8 Physical',
      },
      {
        id: 'improved-shortsword',
        damageDisplay: '3d8+2 Physical',
      },
    ],
  );

  managers.equipmentManager.setEquippedPrimaryWeapon('battleaxe');

  assert.deepEqual(
    managers.characterSheetManager.getReadModel().equipment.activeWeapons.map((entry) => ({
      id: entry.id,
      damageDisplay: entry.damageDisplay,
    })),
    [{
      id: 'battleaxe',
      damageDisplay: '3d10+3 Physical',
    }],
  );
});

test('runtime sheet active weapon damage follows level-linked proficiency increases and rollback', async () => {
  const managers = await createLoadedRuntimeManagers(readRuntimePack());
  const tiers = managers.packManager.getLevelingPackReadModel().tiers;

  managers.equipmentManager.setEquippedPrimaryWeapon('broadsword');

  let model = managers.characterSheetManager.getReadModel();
  assert.equal(model.proficiency.value, 2);
  assert.equal(
    model.equipment.activeWeapons.find((entry) => entry.id === 'broadsword')?.damageDisplay,
    '2d8 Physical',
  );
  assert.deepEqual(
    managers.characterManager.getDerivedDataContributions()
      .filter((entry) => entry.target === 'combat.proficiency')
      .map((entry) => ({
        sourceKind: entry.sourceKind,
        sourceId: entry.sourceId,
        appliedAtLevel: entry.appliedAtLevel,
      })),
    [{
      sourceKind: 'leveling',
      sourceId: 'level:2:proficiency:+1',
      appliedAtLevel: 2,
    }],
  );

  managers.levelingManager.setLevel(1, tiers);

  model = managers.characterSheetManager.getReadModel();
  assert.equal(model.proficiency.value, 1);
  assert.deepEqual(
    managers.characterManager.getDerivedDataContributions()
      .filter((entry) => entry.target === 'combat.proficiency'),
    [],
  );
  assert.equal(
    model.equipment.activeWeapons.find((entry) => entry.id === 'broadsword')?.damageDisplay,
    '1d8 Physical',
  );
});

test('runtime sheet read model exposes selected gameplay feature reminders from owner-backed sources', async () => {
  const managers = await createLoadedRuntimeManagers();

  managers.domainCardsManager.acquireCard('domain-codex-book-of-ava');
  managers.domainCardsManager.acquireCard('domain-grace-inspirational-words');
  managers.domainCardsManager.moveCardToVault('domain-grace-inspirational-words');

  const model = managers.characterSheetManager.getReadModel();

  assert.deepEqual(
    model.features.heritageFeatures.map((entry) => ({
      sourceKind: entry.sourceKind,
      name: entry.name,
    })),
    [
      { sourceKind: 'ancestry', name: 'Quick Reactions' },
      { sourceKind: 'ancestry', name: 'Celestial Trance' },
      { sourceKind: 'community', name: 'Privilege' },
    ],
  );
  assert.ok(model.features.heritageFeatures.some((entry) => entry.text.includes('choose an additional downtime move')));
  assert.ok(model.features.heritageFeatures.some((entry) => entry.text.includes('consort with nobles')));

  const classAndSubclassFeatureNames = [
    ...model.features.classFeatures,
    ...model.features.subclassFeatures,
  ].map((entry) => `${entry.sourceKind}:${entry.name}`);

  assert.ok(classAndSubclassFeatureNames.includes('class:Rally'));
  assert.ok(classAndSubclassFeatureNames.includes('subclass:Rousing Speech & Heart of a Poet'));
  assert.equal(model.features.classFeatures.some((entry) => entry.text.includes('masters of captivation')), false);
});

test('Summary / Sheet view is thin and delegates runtime logic to owning runtime managers', async () => {
  const managers = await createLoadedRuntimeManagers();
  const runtimeViewSource = readSource('src/app/views/characterSheetView.ts');

  assert.match(runtimeViewSource, /manager\.getReadModel\(\)/);
  assert.match(runtimeViewSource, /equipmentManager\.getEquipmentPlayReadModel\(\)/);
  assert.doesNotMatch(runtimeViewSource, /managers\.characterManager|\.getPlayState\(|\.getEquipmentState\(/);

  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    assert.match((element as { textContent: string }).textContent, /Bard/);
    assert.match((element as { textContent: string }).textContent, /Vesper Vale/);
    assert.match((element as { textContent: string }).textContent, /Broadsword/);
  } finally {
    restore();
  }
});

test('runtime sheet does not expose editable name, pronouns, Notes / Background content, or dice controls', async () => {
  const managers = await createLoadedRuntimeManagers();
  managers.notesManager.setDescription('primary', 'Raised among court archivists.');
  managers.notesManager.setFreeform('primary', 'Ask GM about the sealed letter.');
  managers.notesManager.addSessionNote('primary', 'Met the old contact in Hush.');

  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const root = element as {
      textContent: string;
      children: unknown[];
    };
    const forbiddenEditableControls = findFakeElements(root as never, (entry) => (
      entry.tagName === 'input'
        && !entry.className.split(/\s+/).includes('runtime-sheet-gold-input')
    ));
    const textEditors = findFakeElements(root as never, (entry) => (
      entry.tagName === 'textarea'
        || entry.tagName === 'select'
        || entry.attributes.get('contenteditable') === 'true'
    ));
    const goldInputs = findFakeElements(root as never, (entry) => (
      entry.tagName === 'input'
        && entry.className.split(/\s+/).includes('runtime-sheet-gold-input')
    ));
    const forbiddenDiceButtons = findFakeElements(root as never, (entry) => (
      entry.tagName === 'button' && /\b(?:roll|attack|damage|dice)\b/i.test(entry.textContent)
    ));

    assert.equal(findFakeElement(root as never, (entry) => entry.dataset.field === 'characterName'), null);
    assert.equal(forbiddenEditableControls.length, 0);
    assert.equal(textEditors.length, 0);
    assert.equal(goldInputs.length, 3);
    assert.equal(forbiddenDiceButtons.length, 0);
    assert.doesNotMatch(root.textContent, /pronouns?/i);
    assert.doesNotMatch(root.textContent, /Raised among court archivists|sealed letter|old contact/i);
    assert.doesNotMatch(root.textContent, /Background Questions|Session Notes|Reminders \/ Scratchpad/i);
  } finally {
    restore();
  }
});
