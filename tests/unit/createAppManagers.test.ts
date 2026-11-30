import {createAppManagers} from '../../src/app/createAppManagers.ts';
import {createFixtureManagers,acceptFixturePack} from '../support/compiledPackFixture.ts';
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createRuntimePackFile,
  installWindow,
} from '../support/testSupport.ts';
import type { CharacterDocument } from '../../src/app/types.ts';

test('async composition preserves headless memory-only startup and rejects a pre-aborted initialization',async()=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'window');Reflect.deleteProperty(globalThis,'window');
  try{
    const managers=await createAppManagers();assert.equal(managers.packManager.isPackLoaded(),false);assert.equal(managers.compilerCoordinator.getSnapshot().status,'idle');managers.compilerCoordinator.dispose();
    const abort=new AbortController();abort.abort();await assert.rejects(createAppManagers({signal:abort.signal}),/abort/i);
  }finally{if(previous)Object.defineProperty(globalThis,'window',previous);}
});

test('async composition accepts a live signal and binds the current native page without launching automatically',async()=>{
  const {restore}=installWindow();
  try{
    Object.assign(window,{location:{origin:'http://localhost',href:'http://localhost/current.html'}});
    const managers=await createAppManagers({signal:new AbortController().signal});
    assert.equal(managers.compilerCoordinator.getSnapshot().status,'idle');assert.equal(managers.packManager.isPackLoaded(),false);managers.compilerCoordinator.dispose();
  }finally{restore();}
});

test('original synthetic cached pack restores character and owner wiring without publisher inputs', async () => {
 const {localStorage,restore}=installWindow();
 try {
  const initial=await createFixtureManagers();
  await acceptFixturePack(initial.packManager);
  initial.settingsManager.createNewCharacter('Original Fixture');
  initial.classManager.setPrimaryClass('bard');
  initial.classManager.setPrimarySubclass('troubadour');
  initial.heritageManager.setTransformation('ghost');
  const original=initial.characterManager.getSnapshot().document;
  assert.ok(localStorage.getItem('dhcm.character'));
  const restored=await createAppManagers();
  assert.equal(restored.characterManager.getClassState().primary.classId,'bard');
  assert.equal(restored.heritageManager.getSelectedTransformationId(),'ghost');
  assert.equal(restored.characterManager.getSnapshot().document?.metadata.id,original?.metadata.id);
  assert.equal(restored.characterSheetManager.getReadModel().identity.characterName,'Original Fixture');
  assert.ok(restored.equipmentManager.getItemCatalog().length>0);
  assert.ok(restored.traitsManager.getClassSuggestedTraits());
  assert.deepEqual(restored.packManager.getClassFeatureModulePackReadModel(restored.characterManager.getClassState(),restored.domainCardsManager.getOwnershipReadModel()).modules,[]);
  assert.equal(restored.classFeatureManager.getSlayerDiceReadModel(),null);
  assert.equal(restored.classFeatureManager.getPrayerDiceReadModel(),null);
  assert.equal(restored.classFeatureManager.getFavorReadModel(),null);
 } finally {restore();}
});
