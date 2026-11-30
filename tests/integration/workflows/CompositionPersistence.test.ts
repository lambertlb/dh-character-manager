import {createAppManagers} from '../../../src/app/createAppManagers.ts';
import {createFixtureManagers,acceptFixturePack} from '../../support/sourceCompiledPackFixture.ts';
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createRuntimePackFile,
  installWindow,
} from '../../support/sourceTestSupport.ts';
import type { CharacterDocument } from '../../../src/app/types.ts';

test('bootstrap reconciles a cached eligible character against the cached current pack', { concurrency: false }, async () => {
  const { localStorage, restore } = installWindow();
  try {
    const initial = (await createFixtureManagers());
    const packFile = createRuntimePackFile();
    Object.assign(packFile, { size: 603_341, lastModified: 1_786_400_000_000 });
    await acceptFixturePack(initial.packManager, JSON.parse(await (packFile).text()));
    const activePack = initial.packManager.getSnapshot().activePack;
    assert.ok(activePack);
    initial.characterManager.createNewCharacter('Cached Druid', activePack);
    initial.classManager.setPrimaryClass('druid');
    initial.heritageManager.setTransformation('ghost');

    const stored = JSON.parse(localStorage.getItem('dhcm.character') ?? '{}') as {
      document: CharacterDocument;
    };
    stored.document.runtime.moduleStates = [];
    stored.document.runtime.activeModes = [];
    localStorage.setItem('dhcm.character', JSON.stringify(stored));

    const restored = (await createAppManagers());

    assert.equal(restored.packManager.getSnapshot().activePack?.id, 'daggerheart-core');
    assert.equal(restored.characterManager.getClassState().primary.classId, 'druid');
    assert.equal(restored.heritageManager.getSelectedTransformationId(), 'ghost');
    assert.deepEqual(
      restored.packManager.getClassFeatureModulePackReadModel(
        restored.characterManager.getClassState(),
        restored.domainCardsManager.getOwnershipReadModel(),
      ).modules.map((module) => module.id),
      ['beastform-options'],
    );
    assert.deepEqual(
      restored.characterManager.getPlayState().profiles.map((profile) => profile.id),
      ['primary'],
    );
    assert.deepEqual(
      restored.characterManager.getPlayState().moduleStates.map((module) => module.id),
      ['beastform-options'],
    );
    assert.equal(
      restored.characterSheetManager.getReadModel().alternateForm?.workflow.actionLabel,
      'Beast Form',
    );
    assert.ok(restored.equipmentManager.getItemCatalog().length > 0);
    assert.ok(restored.traitsManager.getClassSuggestedTraits());
    assert.ok(Array.isArray(restored.heritageManager.missingRequirementIds));
    assert.equal(restored.classFeatureManager.getSlayerDiceReadModel(), null);
    restored.classManager.setPrimaryClass('warrior');
    restored.classManager.setPrimarySubclass('call-of-the-slayer');
    assert.deepEqual(restored.classFeatureManager.getSlayerDiceReadModel(), { current: 0, maximum: 1 });
    restored.classFeatureManager.setSlayerDiceCount(9);
    assert.deepEqual(restored.characterSheetManager.getReadModel().slayerDice, { current: 1, maximum: 1 });
  } finally {
    restore();
  }
});
