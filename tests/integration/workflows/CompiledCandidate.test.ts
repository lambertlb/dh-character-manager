import { nativeTestModelPath } from '../../nativeSourceInputs.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCompilerCandidateVerifier} from '../../../src/compiler/runtime/compilerCandidateVerifier';
import {createSourceDigest} from '../../../src/compiler/normalization/sourceDigest';
import {PackManager} from '../../../src/app/managers/PackManager';
import {CharacterManager} from '../../../src/app/managers/CharacterManager';
import {DerivedDataManager} from '../../../src/app/managers/DerivedDataManager';
import {ClassManager} from '../../../src/app/managers/ClassManager';
import {LevelingManager} from '../../../src/app/managers/LevelingManager';
import {ClassFeatureManager} from '../../../src/app/managers/ClassFeatureManager';
import {DomainCardsManager} from '../../../src/app/managers/DomainCardsManager';
import {EquipmentManager} from '../../../src/app/managers/EquipmentManager';
import {EffectsManager} from '../../../src/app/managers/EffectsManager';
import {HeritageManager} from '../../../src/app/managers/HeritageManager';
import {DiceResolutionManager} from '../../../src/app/managers/DiceResolutionManager';
import {createAppEventBus} from '../../../src/app/events/createAppEventBus';
import {CharacterScalarDefinition as Scalar} from '../../../src/app/scalars/scalarDefinitions.generated';
import {readStartingItemsPackReadModel} from '../../../src/app/packReadModels';
import {installWindow} from '../../support/testSupport';
import {compilerSourceDocuments,createCompilerSourceFixture} from '../../support/compilerSourceFixture';
const testRelease={schemaVersion:3 as const,policy:{schemaVersion:1 as const,sha256:'a'.repeat(64)}};
let actualCompilation:ReturnType<ReturnType<typeof createCompilerSourceFixture>['pipeline']['compile']>|undefined;
function actualSourceCandidate(){
  const fixture=createCompilerSourceFixture();
  actualCompilation??=fixture.pipeline.compile({selection:fixture.selection,signal:new AbortController().signal,onProgress(){}});
  return actualCompilation.then(result=>({...result,selection:fixture.selection}));
}

// Disposable test storage only. Initialization deliberately precedes every stateful owner.
async function candidateActors() {
  const model=JSON.parse(readFileSync(nativeTestModelPath(),'utf8'));
  const documents=compilerSourceDocuments(),selection={schemaVersion:1 as const,sources:documents.map(document=>document.source)};
  const input={candidate:model,selection,documents};
  const release=JSON.parse(readFileSync('tools/pack_metadata/compiler-release-authority.json','utf8'));
  const eventBus=createAppEventBus();
  // Actor workflows isolate replay only; source-admission evidence is in the real-source workflows below.
  const verifier=createCompilerCandidateVerifier({digest:createSourceDigest(),release,replay:{async replay(){return {model,documents};}}});
  const pack=new PackManager({eventBus,compiledVerifier:verifier});
  await pack.initialize();
  if (!pack.isPackLoaded()) assert.equal((await pack.acceptCompiledPack(input)).kind,'accepted');
  const character=new CharacterManager({eventBus});
  if (!character.isCharacterLoaded()) character.createNewCharacter('Disposable candidate',pack.getSnapshot().activePack!);
  const derived=new DerivedDataManager({eventBus,characterManager:character,baseScalarSource:character});
  const classes=new ClassManager({characterManager:character,enhancementManager:derived,packManager:pack});
  const cards=new DomainCardsManager({eventBus,characterManager:character,enhancementManager:derived,resolveActivePackData:()=>pack.getSnapshot().activePackData});
  const leveling=new LevelingManager({eventBus,characterManager:character,enhancementManager:derived,packManager:pack,resolveLevelingTiers:()=>pack.getLevelingPackReadModel().tiers});
  const features=new ClassFeatureManager({eventBus,characterManager:character,derivedDataManager:derived,enhancementManager:derived,levelingManager:leveling,
    resolveClassFeatureModules:()=>pack.getClassFeatureModulePackReadModel(character.getClassState(),cards.getOwnershipReadModel()).modules});
  const dice=new DiceResolutionManager();
  const equipment=new EquipmentManager({eventBus,characterManager:character,classManager:classes,derivedDataManager:derived,enhancementManager:derived,levelingManager:leveling,packManager:pack,classFeatureManager:features,diceResolutionManager:dice,resolveActivePackData:()=>pack.getSnapshot().activePackData});
  const heritage=new HeritageManager({eventBus,characterManager:character,enhancementManager:derived,resolveActivePackData:()=>pack.getSnapshot().activePackData});
  const effects=new EffectsManager({eventBus,packManager:pack,customContentManager:{getCustomEffects:()=>[]},characterManager:character,
    domainCardsManager:cards,domainActionSource:cards,spellcastTraitSource:classes,derivedDataManager:derived,enhancementManager:derived,levelingManager:leveling,classFeatureManager:features});
  return {model,input,pack,character,derived,classes,cards,leveling,features,equipment,heritage,effects,dice};
}

test('verified candidate acceptance and initialized restore preserve actor data and manual starting guidance',async()=>{
  const {localStorage,restore}=installWindow();
  try {
    const a=await candidateActors();
    assert.equal(a.pack.getSnapshot().activePack?.counts.armors,69);
    assert.equal(Object.values(a.pack.getSnapshot().activePack!.counts).reduce((x,y)=>x+y,0),1074);
    const active=a.pack.getSnapshot();const cache=localStorage.getItem('dhcm.active-pack-cache');
    assert.equal((await a.pack.acceptCompiledPack({...a.input,candidate:{...a.model,meta:{...a.model.meta,name:'tampered'}}})).kind,'rejected');
    assert.deepEqual(a.pack.getSnapshot(),active);assert.equal(localStorage.getItem('dhcm.active-pack-cache'),cache);
    a.classes.setPrimaryClass('bard');a.classes.setPrimarySubclass('troubadour');
    a.heritage.setPrimaryAncestry('earthkin');a.heritage.setCommunity('highborne');
    const before=a.character.getSnapshot().document;
    for(const id of ['bard','wizard']) {
      const items=readStartingItemsPackReadModel(a.pack.getSnapshot().activePackData,id);
      assert.ok(items.guidance?.length);assert.equal(items.take.some(row=>row.itemId===`${id}-spellcasting-focus`),false);
    }
    assert.deepEqual(a.character.getSnapshot().document,before);
    const selected=a.pack.getClassPackReadModel().classes.find(row=>row.id==='bard')!;
    assert.ok(selected.features.some(row=>row.kind==='hope'&&row.text.length));
    assert.ok(selected.subclasses.find(row=>row.id==='troubadour')!.features.some(row=>row.kind==='foundation'&&row.text.length));
    assert.equal(a.derived.getDerivedScalarValue(Scalar.COMBAT_ARMOR_SCORE.key),1);
    const again=await candidateActors();
    assert.equal(again.pack.getSnapshot().activePack?.source.kind,'compiled');
    assert.equal(again.character.getClassState().primary.classId,'bard');
    assert.equal(localStorage.getItem('dhcm.active-pack-cache'),cache);
  }finally{restore();}
});

test('candidate equipment exposes source armors and preserves scalar/manual/consumable ownership',async()=>{
  const {restore}=installWindow();
  try {
    const a=await candidateActors();a.classes.setPrimaryClass('guardian');a.classes.setPrimarySubclass('stalwart');
    a.leveling.setLevel(10,a.pack.getLevelingPackReadModel().tiers);
    // Source armors missing from the pre-cutover distribution, captured as independent identities.
    const recoveredArmorIds = [
      'elundrian-chain-armor', 'gilded-sunplate', 'harrowbone-armor',
      'irontree-breastplate-armor', 'rosewild-armor', 'runetan-floating-armor',
      'stormthread-habit', 'trollhide-cuirass', 'tyris-soft-armor', 'wyrdwood-splint-armor',
    ];
    for (const id of recoveredArmorIds) {
      assert.ok(a.model.armors.some((armor: { id: string }) => armor.id === id));
      a.equipment.addArmorToAvailable(id);
      assert.ok(a.equipment.getEquipmentPlayReadModel().armors.some(row => row.armorId === id));
    }
    a.equipment.addWeaponToAvailable('greatsword');const evasion=a.derived.getDerivedScalarValue(Scalar.COMBAT_EVASION.key);
    a.equipment.equipWeaponInPlay('greatsword');assert.equal(a.derived.getDerivedScalarValue(Scalar.COMBAT_EVASION.key),evasion-1);
    const great=a.model.weapons.find((row:{id:string})=>row.id==='greatsword');
    const plan=a.derived.inspectEnhancementTemplateRecords(great.enhancements);assert.equal(plan.scalarRecords.length,1);assert.equal(plan.inspectionOnlyRecords.length,1);
    for(const id of ['whip','gunblade']){
      const weapon=a.model.weapons.find((row:{id:string})=>row.id===id);
      assert.ok(a.derived.inspectEnhancementTemplateRecords(weapon.enhancements).inspectionOnlyRecords.length);
    }
    for(const id of ['growing-potion','shrinking-potion']){
      const item=a.model.items.find((row:{id:string})=>row.id===id);assert.ok(item,'actual source form potion exists');
      a.equipment.addItemToAvailable(id,1);const before=a.character.getSnapshot().document;
      assert.throws(()=>a.equipment.useItemInPlay(id),/player-managed/i);assert.deepEqual(a.character.getSnapshot().document,before);
    }
    a.equipment.addItemToAvailable('minor-health-potion',1);a.features.updateProfileCounter('primary','markedHitPoints',4);
    a.equipment.useItemInPlay('minor-health-potion');const request=a.dice.getPendingDiceResultRequest();assert.ok(request);
    a.equipment.completeItemUseDiceResult(request.id,2);assert.equal(a.features.getPrimaryProfilePlayState().markedHitPoints,2);
  }finally{restore();}
});

test('candidate Brawler grant, advancement source caps and class/module references remain owned',async()=>{
  const {restore}=installWindow();
  try {
    const a=await candidateActors();a.classes.setPrimaryClass('brawler');a.classes.setPrimarySubclass('juggernaut');
    assert.equal(a.equipment.getSelectedEquipmentSummary().primaryWeapon?.id,'brawlers-strike');
    const tiers=a.pack.getLevelingPackReadModel().tiers;
    assert.equal(tiers.find(row=>row.tier===3)!.options.find(row=>row.kind==='domain-card')!.maxCardLevel,7);
    assert.equal(tiers.find(row=>row.tier===4)!.options.find(row=>row.kind==='domain-card')!.maxCardLevel,undefined);
    a.leveling.setLevel(5,tiers);
    assert.equal(a.derived.getSnapshot().requests.filter(row=>row.sourceId==='level:5:tier-achievement:new-experience:1').length,1);
    const once=a.character.getSnapshot().document;
    a.leveling.setLevel(5,tiers);assert.deepEqual(a.character.getSnapshot().document,once);
    a.classes.setPrimaryClass('druid');a.classes.setPrimarySubclass('warden-of-renewal');
    const modules=a.pack.getClassFeatureModulePackReadModel(a.character.getClassState(),a.cards.getOwnershipReadModel()).modules;
    const forms=modules.find(row=>row.id==='beastform-options');assert.ok(forms);
    assert.equal(forms.options.length,24);
    const original=a.model.externalRulesSections.find((row:{id:string})=>row.id==='beastform-options');
    assert.equal(original.options.filter((row:{enhancements?:unknown[]})=>row.enhancements?.length).length,22);
    assert.equal(original.options.flatMap((row:{enhancements?:unknown[]})=>row.enhancements??[]).length,44);
    a.character.replaceClassState({primary:{slot:'primary',source:'base',classId:'druid',subclassId:'warden-of-renewal'},
      secondary:{slot:'secondary',source:'multiclass',enabled:true,classId:'ranger',subclassId:'beastbound'}});
    const both=a.pack.getClassFeatureModulePackReadModel(a.character.getClassState(),a.cards.getOwnershipReadModel()).modules;
    assert.ok(both.some(row=>row.id==='beastform-options'));assert.ok(both.some(row=>row.id==='ranger-companion'));
    const form=a.features.cloneAlternateFormTemplate('beastform-options',{templateId:'beastform-options:household-friend'});assert.ok(form);
    const evasion=a.derived.getDerivedScalarValue(Scalar.COMBAT_EVASION.key);
    a.features.saveAndTransformAlternateForm({moduleId:'beastform-options',form,activationModeId:'standard'});
    assert.equal(a.derived.getDerivedScalarValue(Scalar.COMBAT_EVASION.key),evasion+2);
    a.features.endAlternateForm('beastform-options');assert.equal(a.derived.getDerivedScalarValue(Scalar.COMBAT_EVASION.key),evasion);
    const setup=a.features.getSetupState('ranger-companion');assert.ok(setup);
    a.features.saveProfileSetupDraft({profileId:'ranger-companion',setupValues:Object.fromEntries(setup.setupFields.filter(field=>!field.readOnly).map(field=>[
      field.id,field.semanticRole==='identityName'?'Moss':field.options[0]??`Configured ${field.label}`,
    ])),scalarStepChoices:[]});
    a.leveling.setLevel(5,a.pack.getLevelingPackReadModel().tiers);
    a.leveling.setCompanionTrainingBoxSelected('ranger-companion:aware','companion-training:ranger-companion:aware:1',true);
    assert.equal(a.derived.getDerivedScalarValue(Scalar.COMBAT_EVASION.key,'ranger-companion'),12);
    assert.equal(a.features.getAttachedProfileReadModels().some(row=>row.profileId==='ranger-companion'),true);
    const companion=a.model.externalRulesSections.find((row:{id:string})=>row.id==='ranger-companion');
    assert.equal(companion.levelUpOptions.length,8);assert.equal(companion.valueCatalogs.length,2);assert.ok(companion.attack.damage);

  }finally{restore();}
});

test('candidate actual Aura resolves eligible selected traits into fixed snapshots and vault removal',async()=>{
  const {restore}=installWindow();
  try {
    const a=await candidateActors();a.classes.setPrimaryClass('bard');a.classes.setPrimarySubclass('troubadour');
    a.character.replaceClassState({primary:{slot:'primary',source:'base',classId:'bard',subclassId:'troubadour'},
      secondary:{slot:'secondary',source:'multiclass',enabled:true,classId:'wizard',subclassId:'school-of-knowledge'}});
    const id='domain-splendor-overwhelming-aura';a.character.replaceCardState({owned:[id],loadout:[id],vault:[]});
    a.character.setBaseScalarValues('primary',[{key:Scalar.TRAIT_PRESENCE.key,value:2},{key:Scalar.TRAIT_KNOWLEDGE.key,value:4}]);
    const action=a.effects.getFeatureActionsReadModel().actions.find(row=>row.sourceKind==='domain-card'&&row.sourceId===id);assert.ok(action);
    assert.equal(action.options.length,2);const option=action.options.find(row=>row.id.endsWith('"knowledge"]'));assert.ok(option);
    a.effects.activateFeatureAction({sourceKind:'domain-card',sourceId:id,actionId:action.actionId,profileId:'primary',selections:[{optionId:option.id}]});
    assert.equal(a.derived.getDerivedScalarValue(Scalar.TRAIT_PRESENCE.key),4);
    a.character.setBaseScalarValues('primary',[{key:Scalar.TRAIT_KNOWLEDGE.key,value:1}]);assert.equal(a.derived.getDerivedScalarValue(Scalar.TRAIT_PRESENCE.key),4);
    a.cards.moveCardToVault(id);a.effects.getFeatureActionsReadModel();
    assert.equal(a.derived.getDerivedScalarValue(Scalar.TRAIT_PRESENCE.key),2);
    assert.equal(a.character.getPlayState().featureActionActivations.some(row=>row.sourceId===id),false);
  }finally{restore();}
});

test('async application startup verifies compiled cache before stateful reconstruction and preserves saved choices',async()=>{
  const {createAppManagers}=await import('../../../src/app/createAppManagers');
  const {localStorage,restore}=installWindow();
  try {
    const writer=await candidateActors();writer.classes.setPrimaryClass('ranger');writer.classes.setPrimarySubclass('beastbound');
    const setup=writer.features.getSetupState('ranger-companion');assert.ok(setup);
    writer.features.saveProfileSetupDraft({profileId:'ranger-companion',setupValues:Object.fromEntries(setup.setupFields.filter(field=>!field.readOnly).map(field=>[
      field.id,field.semanticRole==='identityName'?'Moss':field.options[0]??'Companion description',
    ])),scalarStepChoices:[]});
    const choices=writer.character.getClassState();const profiles=writer.character.getPlayState().profiles;
    const before=localStorage.getItem('dhcm.character');assert.ok(before);
    const pending=createAppManagers();assert.equal(typeof pending.then,'function');
    assert.equal(localStorage.getItem('dhcm.character'),before);
    const restored=await pending;assert.equal(restored.packManager.isPackLoaded(),true);
    assert.deepEqual(restored.characterManager.getClassState(),choices);
    assert.deepEqual(restored.characterManager.getPlayState().profiles,profiles);
    restored.compilerCoordinator.dispose();
    const abort=new AbortController();abort.abort();
    await assert.rejects(createAppManagers({signal:abort.signal}),/abort/i);
    assert.deepEqual(restored.characterManager.getClassState(),choices);
  }finally{restore();}
});

for(const transport of ['http','file'] as const)test(`${transport} cross-window public handoff composes shared verifier and real PackManager with postcommit cancellation`,async()=>{
  const {createCompilerLaunchCoordinator}=await import('../../../src/compiler/browser/compilerLaunchCoordinator');
  const {createCompilerResultSender}=await import('../../../src/compiler/browser/compilerResultSender');
  const {localStorage,restore}=installWindow();
  const origin=transport==='file'?'null':'http://candidate.test';
  const pageUrl=transport==='file'?'file:///Users/test/saved%20application.html':origin+'/index.html';
  const targetOrigin=transport==='file'?'*':origin;
  const mainEvents=new EventTarget(),childEvents=new EventTarget();
  const tasks=new Map<number,()=>void>();let next=0,nonce=0,closed=0;
  const timers:import('../../../src/compiler/contracts/browser').CompilerHandoffHost['timers']={
    setTimeout:((callback:()=>void)=>{tasks.set(++next,callback);return next;}) as Window['setTimeout'],clearTimeout:timer=>{tasks.delete(timer);},
  };
  function deliver(events:EventTarget,source:unknown,data:unknown){
    const cloned=structuredClone(data);
    queueMicrotask(()=>{const event=new MessageEvent('message',{origin,data:cloned});Object.defineProperty(event,'source',{value:source});events.dispatchEvent(event);});
  }
  const mainHandle={closed:false,postMessage(data:unknown,target:string){assert.equal(target,targetOrigin);deliver(mainEvents,childHandle,data);},close(){throw Error('Sender must not close main');}};
  const childHandle={closed:false,postMessage(data:unknown,target:string){assert.equal(target,targetOrigin);deliver(childEvents,mainHandle,data);},close(){closed++;childHandle.closed=true;}};
  let sender:import('../../../src/compiler/contracts/browser').CompilerResultSender|undefined;
  let coordinator:import('../../../src/compiler/contracts/browser').CompilerLaunchCoordinator|undefined;
  try{
    const compiled=await actualSourceCandidate(),{model,documents,selection}=compiled;
    const source=documents.find(document=>document.format==='daggerheart-rules-v2')!;
    const srdReference={sourceId:source.source.id,markdown:source.markdown};
    const fixture=createCompilerSourceFixture();
    const bus=createAppEventBus(),pack=new PackManager({eventBus:bus,compiledVerifier:createCompilerCandidateVerifier({digest:createSourceDigest(),release:testRelease,replay:fixture.pipeline})});
    const submission={model,documents,selection,runId:'f'.repeat(32)};
    await pack.initialize();assert.equal((await pack.acceptCompiledPack({candidate:model,selection,documents})).kind,'accepted');
    const initial=pack.getSnapshot(),oldCache=localStorage.getItem('dhcm.active-pack-cache');
    const character=new CharacterManager({eventBus:bus});
    character.createNewCharacter('Saved file actor',pack.getSnapshot().activePack!);
    character.replaceClassState({primary:{slot:'primary',source:'base',classId:'ranger',subclassId:'beastbound'}});
    const savedCharacter=localStorage.getItem('dhcm.character');
    coordinator=createCompilerLaunchCoordinator({compilerUrl:pageUrl,packManager:pack,host:{origin,pageUrl,events:mainEvents as unknown as Window,timers,
      createRequestId:()=>String(++nonce).padStart(32,'0'),open:url=>{
        childHandle.closed=false;
        sender=createCompilerResultSender({host:{origin,pageUrl:url,events:childEvents as unknown as Window,timers},opener:mainHandle,requestId:new URL(url).searchParams.get('requestId')!});
        return childHandle;
      }}});
    coordinator.launch();await Promise.resolve();await Promise.resolve();
    assert.equal(await sender!.send({...submission,model:{...model,meta:{...model.meta,name:'tampered'}}}),'rejected');
    assert.deepEqual(pack.getSnapshot(),initial);assert.equal(localStorage.getItem('dhcm.active-pack-cache'),oldCache);assert.equal(closed,0);assert.equal(tasks.size,0);
    sender!.dispose();coordinator.launch();await Promise.resolve();await Promise.resolve();
    assert.equal(await sender!.send({...submission,documents:documents.map(document=>document===source?{...document,markdown:document.markdown.replace('Reliable: +1 to attack rolls','Reliable: +9 to attack rolls')}:document)}),'rejected');
    assert.deepEqual(pack.getSnapshot(),initial);assert.equal(localStorage.getItem('dhcm.active-pack-cache'),oldCache);assert.deepEqual(pack.getSrdMarkdownReference(srdReference.sourceId),srdReference);
    sender!.dispose();coordinator.launch();await Promise.resolve();await Promise.resolve();
    bus.on('pack:changed',state=>{if(state.activePack?.source.kind==='compiled')coordinator!.cancel();});
    assert.equal(await sender!.send(submission),'accepted');
    assert.equal(coordinator.getSnapshot().status,'accepted');assert.equal(pack.getSnapshot().activePack?.source.kind,'compiled');
    assert.equal(pack.getSnapshot().activePack?.counts.armors,69);assert.equal(closed,1);assert.equal(tasks.size,0);
    assert.equal(localStorage.getItem('dhcm.character'),savedCharacter);
    assert.equal(character.getClassState().primary.classId,'ranger');
    assert.equal(Object.isFrozen(pack.getSnapshot().activePackData?.classes),true);
    sender!.dispose();assert.deepEqual(pack.getSrdMarkdownReference(srdReference.sourceId),srdReference);
    const persisted=JSON.parse(localStorage.getItem('dhcm.active-pack-cache')!);
    assert.deepEqual(JSON.parse(persisted.compiled.modelJson),model);
    assert.equal(persisted.schemaVersion,2);
    assert.deepEqual(Object.keys(persisted).sort(),['activePack','cachedAt','compiled','importedFile','schemaVersion']);
  }finally{sender?.dispose();coordinator?.dispose();restore();}
});

test('production domain-action capability is wired directly for compiled acceptance and offline restore',async()=>{
  const {createAppManagers}=await import('../../../src/app/createAppManagers');
  const {restore}=installWindow();
  try{
    const owner=await createAppManagers();
    const compiled=await actualSourceCandidate();
    assert.equal((await owner.packManager.acceptCompiledPack({candidate:compiled.model,selection:compiled.selection,documents:compiled.documents})).kind,'accepted');
    owner.characterManager.createNewCharacter('Source-aware candidate',owner.packManager.getSnapshot().activePack!);
    owner.classManager.setPrimaryClass('bard');owner.classManager.setPrimarySubclass('troubadour');
    const id='domain-splendor-overwhelming-aura';owner.characterManager.replaceCardState({owned:[id],loadout:[id],vault:[]});
    assert.equal(owner.effectsManager.getFeatureActionsReadModel().actions.some(row=>row.sourceKind==='domain-card'),true);
    assert.equal((await owner.packManager.acceptCompiledPack({candidate:compiled.model,selection:compiled.selection,documents:compiled.documents})).kind,'accepted');
    const action=owner.effectsManager.getFeatureActionsReadModel().actions.find(row=>row.sourceKind==='domain-card'&&row.sourceId===id);assert.ok(action);
    owner.effectsManager.activateFeatureAction({sourceKind:'domain-card',sourceId:id,actionId:action.actionId,profileId:'primary',selections:[{optionId:action.options[0].id}]});
    const restored=await createAppManagers();
    assert.equal(restored.packManager.getSnapshot().activePack?.source.kind,'compiled');
    assert.ok(restored.effectsManager.getFeatureActionsReadModel().actions.some(row=>row.sourceId===id));
    assert.equal(restored.characterManager.getPlayState().featureActionActivations.some(row=>row.sourceId===id),true);
    owner.compilerCoordinator.dispose();restored.compilerCoordinator.dispose();
  }finally{restore();}
});

test('compiled verification failure during application startup cannot rewrite saved character profiles',async()=>{
  const {createAppManagers}=await import('../../../src/app/createAppManagers');
  const {localStorage,restore}=installWindow();
  try{
    const writer=await candidateActors();writer.classes.setPrimaryClass('ranger');writer.classes.setPrimarySubclass('beastbound');
    const setup=writer.features.getSetupState('ranger-companion');assert.ok(setup);
    writer.features.saveProfileSetupDraft({profileId:'ranger-companion',setupValues:Object.fromEntries(setup.setupFields.filter(field=>!field.readOnly).map(field=>[
      field.id,field.semanticRole==='identityName'?'Moss':field.options[0]??'Companion description',
    ])),scalarStepChoices:[]});
    const saved=localStorage.getItem('dhcm.character');assert.ok(saved);
    const cache=JSON.parse(localStorage.getItem('dhcm.active-pack-cache')!);const changed=JSON.parse(cache.compiled.modelJson);changed.meta.name='untrusted';cache.compiled.modelJson=JSON.stringify(changed);const badBytes=JSON.stringify(cache);localStorage.setItem('dhcm.active-pack-cache',badBytes);
    const attempts:boolean[]=[];
    for(let attempt=0;attempt<2;attempt++){
      const recovered=await createAppManagers();
      assert.equal(recovered.packManager.getSnapshot().status,'error');
      assert.equal(recovered.settingsManager.canEnterNewCharacterName(),false);
      assert.ok(recovered.settingsManager.getViewAccessState().enabledViewIds.includes('settings'));
      recovered.settingsManager.getPdfExportReadiness();
      attempts.push(localStorage.getItem('dhcm.character')===saved);
      recovered.compilerCoordinator.dispose();
      assert.equal(localStorage.getItem('dhcm.active-pack-cache'),badBytes);
    }
    assert.deepEqual(attempts,[true,true]);
  }finally{restore();}
});


test('ordinary no-pack startup cannot prune a previously saved Companion profile',async()=>{
  const {createAppManagers}=await import('../../../src/app/createAppManagers');
  const {localStorage,restore}=installWindow();
  try{
    const writer=await candidateActors();writer.classes.setPrimaryClass('ranger');writer.classes.setPrimarySubclass('beastbound');
    const setup=writer.features.getSetupState('ranger-companion');assert.ok(setup);
    writer.features.saveProfileSetupDraft({profileId:'ranger-companion',setupValues:Object.fromEntries(setup.setupFields.filter(field=>!field.readOnly).map(field=>[
      field.id,field.semanticRole==='identityName'?'Moss':field.options[0]??'Companion description',
    ])),scalarStepChoices:[]});
    const saved=localStorage.getItem('dhcm.character');assert.ok(saved);localStorage.removeItem('dhcm.active-pack-cache');
    const recovered=await createAppManagers();
    assert.equal(recovered.packManager.getSnapshot().status,'idle');
    assert.equal(localStorage.getItem('dhcm.character')===saved,true);
    const compiled=await actualSourceCandidate();assert.equal((await recovered.packManager.acceptCompiledPack({candidate:compiled.model,selection:compiled.selection,documents:compiled.documents})).kind,'accepted');
    assert.equal(recovered.packManager.isPackLoaded(),true);
    assert.deepEqual(recovered.characterManager.getClassState(),writer.character.getClassState());
    assert.equal(recovered.characterManager.getPlayState().profiles.some(row=>row.id==='ranger-companion'),true);
    recovered.compilerCoordinator.dispose();
  }finally{restore();}
});

test('native file handoff uses actual window security origin rather than browser-dependent Location origin',async()=>{
  const {createNativeCompilerHandoffHost}=await import('../../../src/compiler/browser/compilerNativeEnvironment');
  const {readCompilerHandoffEndpoint}=await import('../../../src/compiler/browser/compilerHandoffProtocol');
  const previous=Reflect.get(globalThis,'window');
  const pageUrl='file:///Users/test/saved%20application.html';
  try{
    Reflect.set(globalThis,'window',{origin:'null',location:{origin:'file://',href:pageUrl}});
    const file=createNativeCompilerHandoffHost();
    assert.equal(file.origin,'null');assert.equal(file.pageUrl,pageUrl);
    assert.deepEqual(readCompilerHandoffEndpoint(file),{targetOrigin:'*',eventOrigin:'null'});
    Reflect.set(globalThis,'window',{origin:'null',location:{origin:'https://app.test',href:'https://app.test/index.html'}});
    assert.equal(readCompilerHandoffEndpoint(createNativeCompilerHandoffHost()),null);
    Reflect.set(globalThis,'window',{location:{origin:'https://app.test',href:'https://app.test/index.html'}});
    assert.equal(createNativeCompilerHandoffHost().origin,'https://app.test');
  }finally{
    if(previous===undefined)Reflect.deleteProperty(globalThis,'window');else Reflect.set(globalThis,'window',previous);
  }
});


test('main reference event updates Settings without replacing inputs or reconciling actor state and reload needs explicit rebuild',async()=>{
  const {createAppManagers}=await import('../../../src/app/createAppManagers');
  const {createAppShell}=await import('../../../src/app/createAppShell');
  const {installFakeDocument,findFakeElement,FakeDomElement}=await import('../../support/fakeDom');
  const {localStorage,restore}=installWindow(),dom=installFakeDocument();
  const previousInput=Reflect.get(globalThis,'HTMLInputElement');Reflect.set(globalThis,'HTMLInputElement',FakeDomElement);
  let owner:Awaited<ReturnType<typeof createAppManagers>>|undefined;
  try{
    owner=await createAppManagers();
    const compiled=await actualSourceCandidate(),model=compiled.model;
    const source=compiled.documents.find(document=>document.format==='daggerheart-rules-v2')!;
    const reference={sourceId:source.source.id,markdown:source.markdown};
    const candidateInput={candidate:model,selection:compiled.selection,documents:compiled.documents};
    assert.equal((await owner.packManager.acceptCompiledPack(candidateInput)).kind,'accepted');
    owner.compilerCoordinator.dispose();owner=await createAppManagers();
    createAppShell(dom.body as unknown as HTMLElement,{managers:owner});
    const settingsTab=findFakeElement(dom.body,node=>node.tagName==='button'&&node.textContent==='Settings');assert.ok(settingsTab);settingsTab.click();
    const download=findFakeElement(dom.body,node=>node.textContent==='Export SRD help');
    assert.ok(download);assert.equal(download.disabled,true);
    const appHelp={fileName:'DH_APP_HELP.md',content:readFileSync('docs/DH_APP_HELP.md','utf8')};
    assert.deepEqual(owner.settingsManager.getAiHelpDownloads(),[appHelp]);
    const input=findFakeElement(dom.body,node=>node.tagName==='input'&&node.type==='text');assert.ok(input);input.value='preserved';
    const character=localStorage.getItem('dhcm.character'),cache=localStorage.getItem('dhcm.active-pack-cache');let packEvents=0;
    owner.eventBus.on('pack:changed',()=>packEvents++);
    const result=await owner.packManager.acceptCompiledPack(candidateInput);assert.equal(result.kind,'accepted');
    assert.equal(findFakeElement(dom.body,node=>node.textContent==='Export SRD help'),download);
    assert.equal(download.disabled,false);
    assert.equal(findFakeElement(dom.body,node=>node.tagName==='input'&&node.type==='text'),input);assert.equal(input.value,'preserved');
    const exported=owner.settingsManager.getSrdMarkdownDownload(reference.sourceId);
    assert.equal(exported?.fileName,'DH_SRD_2_2026_08_25.md');
    assert.ok(exported?.content===reference.markdown,'Download preserves the exact imported rules document');
    assert.deepEqual(owner.settingsManager.getAiHelpDownloads(),[
      appHelp,{fileName:'DH_SRD_HELP.md',content:reference.markdown},
    ]);
    assert.equal(packEvents,0);assert.equal(localStorage.getItem('dhcm.character'),character);assert.equal(localStorage.getItem('dhcm.active-pack-cache'),cache);
    const reopened=await createAppManagers();await reopened.packManager.initialize();
    assert.equal(reopened.settingsManager.getSrdMarkdownDownload(reference.sourceId),null);assert.deepEqual(reopened.settingsManager.getSnapshot().srdMarkdown.documents,[]);
    assert.deepEqual(reopened.settingsManager.getAiHelpDownloads(),[appHelp]);
    reopened.compilerCoordinator.dispose();
  }finally{owner?.compilerCoordinator.dispose();dom.restore();restore();if(previousInput===undefined)Reflect.deleteProperty(globalThis,'HTMLInputElement');else Reflect.set(globalThis,'HTMLInputElement',previousInput);}
});


test('legacy compiled snapshots migrate offline through strict decoding while preserving saved Companion state',async()=>{
 const {createAppManagers}=await import('../../../src/app/createAppManagers');
 const {localStorage,restore}=installWindow();const fetch=globalThis.fetch;
 try{
  const a=await candidateActors();a.classes.setPrimaryClass('ranger');a.classes.setPrimarySubclass('beastbound');
  const setup=a.features.getSetupState('ranger-companion');assert.ok(setup);
  a.features.saveProfileSetupDraft({profileId:'ranger-companion',setupValues:Object.fromEntries(setup.setupFields.filter(field=>!field.readOnly).map(field=>[
   field.id,field.semanticRole==='identityName'?'Moss':field.options[0]??'Companion description',
  ])),scalarStepChoices:[]});
  const saved=localStorage.getItem('dhcm.character'),summary=a.pack.getSnapshot().activePack;
  localStorage.setItem('dhcm.active-pack-cache',JSON.stringify({schemaVersion:1,activePack:summary,activePackData:a.model,importedFile:null,cachedAt:'legacy'}));
  let fetches=0;globalThis.fetch=async()=>{fetches++;throw Error('offline');};
  const restored=await createAppManagers();
  assert.equal(restored.packManager.isPackLoaded(),true);assert.equal(fetches,0);
  assert.equal(restored.classManager.getSnapshot().primary.classId,'ranger');
  assert.equal(localStorage.getItem('dhcm.character'),saved);
  const migrated=JSON.parse(localStorage.getItem('dhcm.active-pack-cache')!);
  assert.equal(migrated.schemaVersion,2);assert.deepEqual(migrated.compiled.origin,{kind:'legacy',priorIdentity:null});
  assert.deepEqual(JSON.parse(migrated.compiled.modelJson),a.model);
  assert.equal(Object.hasOwn(migrated,'activePackData'),false);
  const bytes=localStorage.getItem('dhcm.active-pack-cache');
  const again=await createAppManagers();assert.equal(again.packManager.isPackLoaded(),true);assert.equal(fetches,0);
  assert.equal(localStorage.getItem('dhcm.active-pack-cache'),bytes);assert.equal(localStorage.getItem('dhcm.character'),saved);
  restored.compilerCoordinator.dispose();again.compilerCoordinator.dispose();
 }finally{globalThis.fetch=fetch;restore();}
});

for(const kind of ['file','cloud'])test('cutover preserves actual saved Companion through two blocked '+kind+' cache starts and verified recovery',async()=>{
 const {createAppManagers}=await import('../../../src/app/createAppManagers');
 const {localStorage,restore}=installWindow();try{
  const writer=await candidateActors();writer.classes.setPrimaryClass('ranger');writer.classes.setPrimarySubclass('beastbound');
  const saved=localStorage.getItem('dhcm.character');assert.ok(saved);const choices=writer.character.getClassState(),profiles=writer.character.getPlayState().profiles;
  const summary=writer.pack.getSnapshot().activePack!;
  const bytes=JSON.stringify({schemaVersion:1,activePack:{...summary,source:{kind,label:'Prior local rules'}},activePackData:writer.model,importedFile:null,cachedAt:'old'});
  localStorage.setItem('dhcm.active-pack-cache',bytes);
  for(let i=0;i<2;i++){
   const graph=await createAppManagers();assert.equal(graph.packManager.isPackLoaded(),false);assert.equal(graph.packManager.getSnapshot().status,'error');assert.match(graph.packManager.getSnapshot().error??'',/Import rules/);
   assert.equal(localStorage.getItem('dhcm.active-pack-cache'),bytes);assert.equal(localStorage.getItem('dhcm.character'),saved);assert.deepEqual(graph.characterManager.getClassState(),choices);assert.deepEqual(graph.characterManager.getPlayState().profiles,profiles);graph.compilerCoordinator.dispose();
  }
  const graph=await createAppManagers(),compiled=await actualSourceCandidate();assert.equal((await graph.packManager.acceptCompiledPack({candidate:compiled.model,selection:compiled.selection,documents:compiled.documents})).kind,'accepted');
  assert.notEqual(localStorage.getItem('dhcm.active-pack-cache'),bytes);assert.deepEqual(graph.characterManager.getClassState(),choices);assert.deepEqual(graph.characterManager.getPlayState().profiles,profiles);graph.compilerCoordinator.dispose();
 }finally{restore();}
});

test('actual SRD conditions track and clear independently through character reload and JSON', async () => {
  const { createAppManagers } = await import('../../../src/app/createAppManagers');
  const { restore } = installWindow();
  let owner: Awaited<ReturnType<typeof createAppManagers>> | undefined;
  try {
    owner = await createAppManagers();
    const actual = await actualSourceCandidate();
    assert.equal((await owner.packManager.acceptCompiledPack({
      candidate: actual.model, selection: actual.selection, documents: actual.documents,
    })).kind, 'accepted');
    owner.settingsManager.createNewCharacter('Condition audit');
    const baseline = owner.derivedDataManager.getSnapshot().contributions;
    const conditions = owner.packManager.getEffectsPackReadModel().conditions;
    assert.deepEqual(conditions.map(row => row.id), ['hidden', 'restrained', 'vulnerable']);
    for (const condition of conditions) {
      const model = owner.effectsManager.applyConditionEffect(condition.id);
      assert.ok(model.rows.some(row => row.id === 'condition:' + condition.id && row.active));
    }
    assert.deepEqual(owner.derivedDataManager.getSnapshot().contributions, baseline);
    const read = (app: NonNullable<typeof owner>) => app.effectsManager.getActiveEffectsSummaryReadModel().rows
      .filter(row => row.type === 'condition')
      .map(row => [row.name, row.detailsText, row.targetProfileId, row.target]);
    const expected = conditions.map(row => [row.name, row.text, 'primary', null]);
    assert.deepEqual(read(owner), expected);
    const exported = owner.settingsManager.exportCurrentCharacter().content;

    owner.compilerCoordinator.dispose();
    owner = await createAppManagers();
    assert.deepEqual(read(owner), expected);
    owner.effectsManager.removeConditionEffect('restrained');
    assert.deepEqual(read(owner), expected.filter(row => row[0] !== 'Restrained'));
    await owner.settingsManager.importCharacterFromFile(new File([exported], 'character.json', { type: 'application/json' }));
    assert.deepEqual(read(owner), expected);
  } finally {
    owner?.compilerCoordinator.dispose();
    restore();
  }
});

test('actual SRD Martial Artist learns distinct stances through Class and Leveling after importing an older save', async () => {
  const { createAppManagers } = await import('../../../src/app/createAppManagers');
  const { createAppShell } = await import('../../../src/app/createAppShell');
  const { installFakeDocument, findFakeElement, FakeDomElement } = await import('../../support/fakeDom');
  const { restore } = installWindow();
  const dom = installFakeDocument();
  const previousInput = Reflect.get(globalThis, 'HTMLInputElement');
  Reflect.set(globalThis, 'HTMLInputElement', FakeDomElement);
  let owner: Awaited<ReturnType<typeof createAppManagers>> | undefined;
  try {
    owner = await createAppManagers();
    const actual = await actualSourceCandidate();
    const candidate = { candidate: actual.model, selection: actual.selection, documents: actual.documents };
    const reference = actual.model.externalRulesSections.find(section => section.id === 'martial-stances');
    assert.equal(reference?.kind, 'rulesReference');
    const sourceRules = (id: string) => reference.stances!.find(stance => stance.id === 'martial-stances:' + id)!.text;
    assert.equal((await owner.packManager.acceptCompiledPack(candidate)).kind, 'accepted');
    owner.settingsManager.createNewCharacter('Legacy Martial Artist');
    owner.classManager.setPrimaryClass('brawler');
    owner.classManager.setPrimarySubclass('martial-artist');
    owner.levelingManager.setLevel(2, owner.packManager.getLevelingPackReadModel().tiers);
    const legacy = owner.settingsManager.exportCurrentCharacter().content;
    assert.equal(JSON.parse(legacy).advancement.stanceSelections, undefined);
    assert.equal(JSON.parse(legacy).runtime.martialStance, undefined);
    await owner.settingsManager.importCharacterFromFile(new File([legacy], 'legacy.json'));
    assert.equal((await owner.packManager.acceptCompiledPack(candidate)).kind, 'accepted');
    createAppShell(dom.body as unknown as HTMLElement, { managers: owner });
    const find = (match: (node: InstanceType<typeof FakeDomElement>) => boolean) => findFakeElement(dom.body, match);
    assert.equal(find(node => node.dataset.viewId === 'class-features'), null);
    const open = (label: string) => find(node => node.tagName === 'button' && node.textContent === label)!.click();
    const select = (id: string) => find(node => node.tagName === 'select' && node.attributes.get('data-build-choice-id') === id)!;
    const pick = (control: InstanceType<typeof FakeDomElement>, value: string) => {
      assert.ok(control);
      control.value = value;
      control.dispatchEvent('change');
    };

    open('Class / Subclass');
    pick(select('learn-stance-1'), 'martial-stances:quick');
    assert.ok(!select('learn-stance-2').textContent.includes('Quick'));
    assert.ok(dom.body.textContent.includes(sourceRules('quick')));
    pick(select('learn-stance-1'), '');
    assert.ok(!dom.body.textContent.includes(sourceRules('quick')));
    pick(select('learn-stance-1'), 'martial-stances:quick');
    pick(select('learn-stance-2'), 'martial-stances:reliable');
    assert.ok(dom.body.textContent.includes(sourceRules('reliable')));
    open('Leveling');
    pick(find(node => node.attributes.get('aria-label') === 'Martial Stance learned at level 2')!, 'martial-stances:aggressive');
    assert.ok(dom.body.textContent.includes(sourceRules('aggressive')));
    const earned = owner.levelingManager.getLevelingViewModel().stancePicks;
    assert.equal(earned?.[0]?.stanceId, 'martial-stances:aggressive');
    const exported = owner.settingsManager.exportCurrentCharacter().content;

    owner.compilerCoordinator.dispose();
    owner = await createAppManagers();
    assert.deepEqual(owner.levelingManager.getLevelingViewModel().stancePicks, earned);
    assert.equal(owner.classManager.getFeatureBuildChoices().length, 2);
    createAppShell(dom.body as unknown as HTMLElement, { managers: owner });
    open('Class / Subclass');
    assert.ok(dom.body.textContent.includes(sourceRules('quick')));
    open('Leveling');
    assert.ok(dom.body.textContent.includes(sourceRules('aggressive')));
    await owner.settingsManager.importCharacterFromFile(new File([exported], 'trained.json'));
    assert.deepEqual(owner.levelingManager.getLevelingViewModel().stancePicks, earned);
  } finally {
    owner?.compilerCoordinator.dispose();
    dom.restore();
    restore();
    if (previousInput === undefined) Reflect.deleteProperty(globalThis, 'HTMLInputElement');
    else Reflect.set(globalThis, 'HTMLInputElement', previousInput);
  }
});

test('actual Martial Stance rules compose with Focus, rest, sourced Damage and character reload', async () => {
  const { createAppManagers } = await import('../../../src/app/createAppManagers');
  const { localStorage, restore } = installWindow();
  let app: Awaited<ReturnType<typeof createAppManagers>> | undefined;
  try {
    app = await createAppManagers();
    const actual = await actualSourceCandidate();
    const input = { candidate: actual.model, selection: actual.selection, documents: actual.documents };
    assert.equal((await app.packManager.acceptCompiledPack(input)).kind, 'accepted');
    app.settingsManager.createNewCharacter('Martial Artist');
    app.classManager.setPrimaryClass('brawler');
    app.classManager.setPrimarySubclass('martial-artist');
    const identity = { sourceKind: 'subclass' as const, sourceId: 'martial-artist',
      featureId: 'subclass-martial-artist-foundation-stance-fighter' };
    app.classManager.setFeatureBuildChoice({ ...identity, buildChoiceId: 'learn-stance-1', value: 'martial-stances:favored' });
    app.classManager.setFeatureBuildChoice({ ...identity, buildChoiceId: 'learn-stance-2', value: 'martial-stances:reliable' });
    app.traitsManager.setBaseTrait('strength', 2);
    app.traitsManager.setBaseTrait('instinct', 1);

    assert.equal(app.characterSheetManager.getPrimaryReadModel().martialStance?.focus, 3);
    const first = app.classFeatureManager.activateMartialStance({ stanceId: 'martial-stances:reliable', cost: 'focus' });
    assert.equal(first?.focus, 2);
    app.classFeatureManager.endMartialStance();
    const refocus = app.classFeatureManager.startRefocus();
    assert.equal(refocus.diceAmount.count, 1);
    assert.throws(() => app!.classFeatureManager.completeRefocus(refocus.id, 7));
    app.classFeatureManager.completeRefocus(refocus.id, 4);
    assert.equal(app.classFeatureManager.getMartialStanceReadModel()?.refocusAvailable, false);
    const active = app.classFeatureManager.activateMartialStance({ stanceId: 'martial-stances:favored', cost: 'focus' });
    assert.equal(active?.focus, 3);
    assert.equal(active?.activeTraitId, 'strength');
    const damage = app.characterSheetManager.getPrimaryReadModel().damageModifier;
    assert.equal(damage?.value, 2);
    assert.ok(damage?.breakdown.contributions.some(entry => entry.sourceKind === 'martial-stance'));
    assert.ok(damage?.breakdownLines.some(line => line.includes('+2 from Favored')));
    app.effectsManager.applyManualEffect({
      target: Scalar.COMBAT_DAMAGE.key, operation: 'add', amount: { kind: 'fixed', value: 3 }, duration: 'permanent',
    });
    assert.equal(app.characterSheetManager.getPrimaryReadModel().damageModifier?.value, 5);
    app.traitsManager.setBaseTrait('strength', 1);
    assert.equal(app.characterSheetManager.getPrimaryReadModel().damageModifier?.value, 4);
    app.traitsManager.setBaseTrait('strength', 2);
    const exported = app.settingsManager.exportCurrentCharacter().content;
    app.compilerCoordinator.dispose();
    localStorage.removeItem('dhcm.active-pack-cache');
    app = await createAppManagers();
    assert.equal(app.classFeatureManager.getMartialStanceReadModel(), null);
    assert.equal(app.characterManager.getPlayState().martialStance?.active?.stanceId, 'martial-stances:favored');
    assert.equal((await app.packManager.acceptCompiledPack(input)).kind, 'accepted');
    assert.equal(app.classFeatureManager.getMartialStanceReadModel()?.active?.id, 'martial-stances:favored');
    assert.equal(app.characterSheetManager.getPrimaryReadModel().damageModifier?.value, 5);
    app.classFeatureManager.endMartialStance();
    assert.equal(app.characterSheetManager.getPrimaryReadModel().damageModifier?.value, 3);
    app.traitsManager.setBaseTrait('agility', -1);
    app.classFeatureManager.activateMartialStance({ stanceId: 'martial-stances:favored', cost: 'focus', traitId: 'agility' });
    assert.equal(app.characterSheetManager.getPrimaryReadModel().damageModifier?.value, 2);
    app.classFeatureManager.activateMartialStance({ stanceId: 'martial-stances:reliable', cost: 'focus' });
    assert.equal(app.characterSheetManager.getPrimaryReadModel().damageModifier?.value, 3);
    await app.settingsManager.importCharacterFromFile(new File([exported], 'martial.json'));
    assert.equal(app.classFeatureManager.getMartialStanceReadModel()?.active?.id, 'martial-stances:favored');
    assert.equal(app.classFeatureManager.getMartialStanceReadModel()?.focus, 3);
    assert.equal(app.classFeatureManager.getMartialStanceReadModel()?.refocusAvailable, false);
    app.restManager.completeRest({ restKind: 'short' });
    assert.equal(app.classFeatureManager.getMartialStanceReadModel()?.refocusAvailable, true);
    assert.equal(app.classFeatureManager.getMartialStanceReadModel()?.focus, 3);
    const lastRefocus = app.classFeatureManager.startRefocus();
    app.classFeatureManager.completeRefocus(lastRefocus.id, 1);
    app.classFeatureManager.setFocus(0);
    app.compilerCoordinator.dispose();
    app = await createAppManagers();
    assert.equal(app.classFeatureManager.getMartialStanceReadModel()?.focus, 0);
    assert.equal(app.classFeatureManager.getMartialStanceReadModel()?.refocusAvailable, false);
    app.restManager.completeRest({ restKind: 'short' });
    assert.equal(app.classFeatureManager.getMartialStanceReadModel()?.focus, 0);
    assert.equal(app.classFeatureManager.getMartialStanceReadModel()?.refocusAvailable, true);
  } finally {
    app?.compilerCoordinator.dispose();
    restore();
  }
});

test('published Sheet controls exercise true Flow State, manual Focus, Refocus and both rests with actual rules', async () => {
  const { createAppManagers } = await import('../../../src/app/createAppManagers');
  const { createCharacterSheetMessage } = await import('../../../src/app/views/characterSheetView');
  const { APP_VIEWS } = await import('../../../src/app/views');
  const { installFakeDocument, findFakeElement, FakeDomElement } = await import('../../support/fakeDom');
  const { restore } = installWindow();
  const dom = installFakeDocument();
  let app: Awaited<ReturnType<typeof createAppManagers>> | undefined;
  try {
    app = await createAppManagers();
    const actual = await actualSourceCandidate();
    assert.equal((await app.packManager.acceptCompiledPack({
      candidate: actual.model, selection: actual.selection, documents: actual.documents,
    })).kind, 'accepted');
    const owner = app;
    const view = APP_VIEWS.find(row => row.id === 'summary-sheet')!;
    const sheet = () => createCharacterSheetMessage(view, owner) as unknown as InstanceType<typeof FakeDomElement>;
    type Element = InstanceType<typeof FakeDomElement>;
    const byLabel = (root: Element, label: string) => findFakeElement(root, node => node.attributes.get('aria-label') === label);
    const byAction = (root: Element, action: string) => findFakeElement(root, node => node.dataset.action === action);
    const click = (control: Element | null) => { assert.ok(control); control.click(); };
    const choose = (control: Element | null, value: string, event = 'change') => {
      assert.ok(control);
      control.value = value;
      control.dispatchEvent(event);
    };
    const runtime = () => owner.classFeatureManager.getMartialStanceReadModel();
    const counter = () => owner.classFeatureManager.getPrimaryProfilePlayState();
    const effect = (key: Parameters<typeof owner.derivedDataManager.getDerivedScalarValue>[0]) =>
      owner.derivedDataManager.getDerivedScalarValue(key, 'primary');

    owner.settingsManager.createNewCharacter('MS3 Flow State');
    owner.classManager.setPrimaryClass('brawler');
    assert.equal(byLabel(sheet(), 'Focus track'), null);
    owner.classManager.setPrimarySubclass('martial-artist');
    const foundation = { sourceKind: 'subclass' as const, sourceId: 'martial-artist',
      featureId: 'subclass-martial-artist-foundation-stance-fighter' };
    for (const [slot, id] of [[1, 'favored'], [2, 'reliable']] as const) {
      owner.classManager.setFeatureBuildChoice({ ...foundation, buildChoiceId: 'learn-stance-' + slot, value: 'martial-stances:' + id });
    }
    const tiers = owner.packManager.getLevelingPackReadModel().tiers;
    owner.levelingManager.setLevel(8, tiers);
    owner.levelingManager.setStancePick(2, 'martial-stances:anchored');
    for (const index of [3, 4]) {
      const tier = tiers.find(row => row.tier === index)!;
      owner.levelingManager.setOptionBoxSelected(tiers, tier, tier.options.find(row => row.kind === 'subclass-upgrade')!,
        'tier-' + index + ':subclass-upgrade:1', true);
    }
    const mastery = 'subclass-martial-artist-mastery-limit-breaker-flow-state';
    assert.ok(owner.domainCardsManager.getActiveSubclassCardDetails().some(card => card.id === mastery));
    assert.equal(runtime()?.canSwitchWithStress, false);
    owner.traitsManager.setBaseTrait('instinct', 2);
    const root = sheet();
    assert.equal(runtime()?.focus, 3);
    assert.equal(byLabel(root, 'Focus track')?.children.length, 6);
    for (let count = 3; count < 6; count++) click(byLabel(root, 'Increase Focus'));
    assert.equal(runtime()?.focus, 6);
    assert.equal(byLabel(root, 'Increase Focus')?.disabled, true);
    click(byLabel(root, 'Decrease Focus'));
    assert.equal(runtime()?.focus, 5);

    const refocus = (result: string) => {
      click(byAction(root, 'refocus'));
      assert.match(root.textContent, /2 six-sided dice/);
      choose(findFakeElement(root, node => node.dataset.field === 'runtime-dice-result'), result, 'input');
      click(byAction(root, 'dice-result-apply'));
      assert.equal(byAction(root, 'refocus')?.disabled, true);
    };
    const rest = (kind: 'short' | 'long') => {
      click(findFakeElement(root, node => node.attributes.get('role') === 'tab' && node.textContent === 'Rest'));
      const kindControl = findFakeElement(root, node => node.dataset.field === 'rest-kind:' + kind);
      assert.ok(kindControl);
      kindControl.checked = true;
      kindControl.dispatchEvent('change');
      for (const slot of owner.restManager.getReadModel().downtimeMoveSlots) {
        choose(findFakeElement(root, node => node.dataset.field === 'rest-move:' + slot.id), 'prepare');
        const prepare = findFakeElement(root, node => node.dataset.field === 'rest-prepare:' + slot.id + ':solo');
        assert.ok(prepare);
        prepare.checked = true;
        prepare.dispatchEvent('change');
      }
      click(byAction(root, 'rest-apply'));
      click(byAction(root, 'rest-confirm'));
      click(findFakeElement(root, node => node.attributes.get('role') === 'tab' && node.textContent === 'Sheet'));
      assert.equal(byAction(root, 'refocus')?.disabled, false);
    };
    click(byAction(root, 'refocus'));
    click(byAction(root, 'dice-result-cancel'));
    assert.equal(runtime()?.focus, 5);
    refocus('4');
    assert.equal(runtime()?.focus, 4);
    rest('short');
    assert.equal(runtime()?.focus, 4);
    refocus('1');
    rest('long');
    assert.equal(runtime()?.focus, 1);
    refocus('1');

    const thresholdKey = Scalar.COMBAT_MAJOR_DAMAGE_THRESHOLD.key;
    const attackKey = Scalar.COMBAT_ATTACK_ROLL.key;
    const thresholdBefore = effect(thresholdKey);
    const attackBefore = effect(attackKey);
    const selectStance = (id: string) => choose(byLabel(root, 'Known stance'), 'martial-stances:' + id);
    click(byAction(root, 'open-martial-stances'));
    selectStance('anchored');
    click(byAction(root, 'apply-martial-stance'));
    assert.equal(runtime()?.focus, 0);
    assert.ok(byLabel(root, 'Focus track'));
    assert.equal(effect(thresholdKey), thresholdBefore + 2);
    assert.equal(runtime()?.canSwitchWithStress, true);

    const maxStress = effect(Scalar.RESOURCE_MAX_STRESS.key);
    owner.classFeatureManager.updateProfileCounter('primary', 'markedStress', maxStress);
    click(byAction(root, 'open-martial-stances'));
    selectStance('reliable');
    choose(byLabel(root, 'Stance cost'), 'stress');
    click(byAction(root, 'apply-martial-stance'));
    assert.match(root.textContent, /Focus or Stress cost for this stance is unavailable/);
    assert.equal(runtime()?.active?.id, 'martial-stances:anchored');
    assert.equal(runtime()?.focus, 0);
    assert.equal(counter().markedStress, maxStress);
    assert.equal(effect(thresholdKey), thresholdBefore + 2);
    click(byAction(root, 'cancel-martial-stance'));

    owner.classFeatureManager.updateProfileCounter('primary', 'markedStress', maxStress - 1);
    click(byAction(root, 'open-martial-stances'));
    selectStance('reliable');
    choose(byLabel(root, 'Stance cost'), 'stress');
    click(byAction(root, 'apply-martial-stance'));
    assert.equal(runtime()?.active?.id, 'martial-stances:reliable');
    assert.equal(runtime()?.focus, 0);
    assert.equal(counter().markedStress, maxStress);
    assert.equal(effect(thresholdKey), thresholdBefore);
    assert.equal(effect(attackKey), attackBefore + 1);
    click(byAction(root, 'open-martial-stances'));
    click(byAction(root, 'end-martial-stance'));
    assert.equal(runtime()?.active, null);
    assert.equal(effect(attackKey), attackBefore);
    assert.equal(byAction(root, 'open-martial-stances')?.disabled, true);
    owner.classManager.setPrimaryClass('guardian');
    assert.equal(byLabel(sheet(), 'Focus track'), null);
    assert.equal(runtime(), null);
  } finally {
    app?.compilerCoordinator.dispose();
    dom.restore();
    restore();
  }
});

test('Warlock Favor uses actual selected class rules, shared Sheet controls and completed downtime choices', async () => {
  const { createAppManagers } = await import('../../../src/app/createAppManagers');
  const { createCharacterSheetMessage } = await import('../../../src/app/views/characterSheetView');
  const { APP_VIEWS } = await import('../../../src/app/views');
  const { installFakeDocument, findFakeElement, FakeDomElement } = await import('../../support/fakeDom');
  const { localStorage, restore } = installWindow();
  const dom = installFakeDocument();
  let app: Awaited<ReturnType<typeof createAppManagers>> | undefined;
  try {
    app = await createAppManagers();
    const actual = await actualSourceCandidate();
    const input = { candidate: actual.model, selection: actual.selection, documents: actual.documents };
    assert.equal((await app.packManager.acceptCompiledPack(input)).kind, 'accepted');
    const owner = app;
    owner.settingsManager.createNewCharacter('Favor workflow');
    owner.classManager.setPrimaryClass('warlock');
    assert.deepEqual(owner.classFeatureManager.getFavorReadModel(), { current: 3, maximum: 6, tributeGain: null, patronDieSize: 6 });
    assert.ok(!owner.restManager.getReadModel().moves.short.some(move => move.id === 'pay-tribute'));
    owner.classManager.setPrimarySubclass('pact-of-the-endless');
    owner.traitsManager.setBaseTrait('presence', 2);
    const root = createCharacterSheetMessage(APP_VIEWS.find(view => view.id === 'summary-sheet')!, owner) as unknown as InstanceType<typeof FakeDomElement>;
    const levels = owner.packManager.getLevelingPackReadModel().tiers;
    assert.match(root.textContent, /Spend 1 Favor to add 1d6/u);
    owner.levelingManager.setLevel(5, levels);
    assert.equal(owner.classFeatureManager.getFavorReadModel()?.patronDieSize, 8);
    const changed = createCharacterSheetMessage(APP_VIEWS.find(view => view.id === 'summary-sheet')!, owner);
    assert.match(changed.textContent, /Spend 1 Favor to add 1d8/u);
    owner.levelingManager.setLevel(4, levels);
    assert.equal(owner.classFeatureManager.getFavorReadModel()?.patronDieSize, 6);

    type Element = InstanceType<typeof FakeDomElement>;
    const find = (match: (node: Element) => boolean) => findFakeElement(root, match);
    const click = (control: Element | null) => { assert.ok(control); control.click(); };
    const choose = (control: Element | null, value: string) => {
      assert.ok(control); control.value = value; control.dispatchEvent('change');
    };
    const action = (id: string) => find(node => node.dataset.action === id);
    click(find(node => node.attributes.get('aria-label') === 'Increase Favor'));
    assert.equal(owner.classFeatureManager.getFavorReadModel()?.current, 4);
    const perform = (kind: 'short' | 'long', moves: string[], cancel = false) => {
      click(find(node => node.attributes.get('role') === 'tab' && node.textContent === 'Rest'));
      const control = find(node => node.dataset.field === 'rest-kind:' + kind);
      assert.ok(control); control.checked = true; control.dispatchEvent('change');
      for (const [index, slot] of owner.restManager.getReadModel().downtimeMoveSlots.entries()) {
        choose(find(node => node.dataset.field === 'rest-move:' + slot.id), moves[index]!);
      }
      click(action('rest-apply'));
      click(action(cancel ? 'rest-cancel-confirmation' : 'rest-confirm'));
    };
    perform('short', ['pay-tribute', 'pay-tribute'], true);
    assert.equal(owner.classFeatureManager.getFavorReadModel()?.current, 4);
    perform('short', ['pay-tribute', 'tend-to-wounds']);
    assert.ok(owner.diceResolutionManager.getPendingDiceResultRequest());
    assert.equal(owner.classFeatureManager.getFavorReadModel()?.current, 4);
    click(action('dice-result-cancel'));
    assert.equal(owner.classFeatureManager.getFavorReadModel()?.current, 4);
    perform('short', ['pay-tribute', 'pay-tribute']);
    assert.equal(owner.classFeatureManager.getFavorReadModel()?.current, 6);
    owner.classFeatureManager.setFavor(0);
    perform('long', ['pay-tribute', 'pay-tribute']);
    assert.equal(owner.classFeatureManager.getFavorReadModel()?.current, 4);
    owner.classFeatureManager.setFavor(0);
    const exported = owner.settingsManager.exportCurrentCharacter().content;
    owner.compilerCoordinator.dispose();
    localStorage.removeItem('dhcm.active-pack-cache');
    app = await createAppManagers();
    assert.equal(app.classFeatureManager.getFavorReadModel(), null);
    assert.equal(app.characterManager.getPlayState().favor?.balance, 0);
    assert.equal((await app.packManager.acceptCompiledPack(input)).kind, 'accepted');
    assert.equal(app.classFeatureManager.getFavorReadModel()?.current, 0);
    await app.settingsManager.importCharacterFromFile(new File([exported], 'favor.json'));
    assert.equal(app.classFeatureManager.getFavorReadModel()?.current, 0);
    app.restManager.completeRest({ restKind: 'short' });
    assert.equal(app.classFeatureManager.getFavorReadModel()?.current, 0);
    app.traitsManager.setBaseTrait('presence', -1);
    assert.equal(app.classFeatureManager.getFavorReadModel()?.tributeGain, 0);
    app.restManager.completeRest({ restKind: 'long', completedMoves: [{ restKind: 'long', moveId: 'pay-tribute' }] });
    assert.equal(app.classFeatureManager.getFavorReadModel()?.current, 0);
  } finally {
    app?.compilerCoordinator.dispose();
    dom.restore();
    restore();
  }
});

test('standard Conditions controls update Sheet and active summary and restore after reload', async () => {
  const { createAppManagers } = await import('../../../src/app/createAppManagers');
  const { createCharacterSheetMessage } = await import('../../../src/app/views/characterSheetView');
  const { APP_VIEWS } = await import('../../../src/app/views');
  const { installFakeDocument, findFakeElement, FakeDomElement } = await import('../../support/fakeDom');
  const { restore } = installWindow();
  const dom = installFakeDocument();
  let app: Awaited<ReturnType<typeof createAppManagers>> | undefined;
  try {
    app = await createAppManagers();
    const actual = await actualSourceCandidate();
    assert.equal((await app.packManager.acceptCompiledPack({ candidate: actual.model, selection: actual.selection, documents: actual.documents })).kind, 'accepted');
    app.settingsManager.createNewCharacter('Conditions workflow');
    const view = APP_VIEWS.find(row => row.id === 'summary-sheet')!;
    type Element = InstanceType<typeof FakeDomElement>;
    const render = (selectedLowerTab: 'effects' | 'sheet') => createCharacterSheetMessage(view, app!, { selectedLowerTab }) as unknown as Element;
    let root = render('effects');
    const toggle = (id: string, checked: boolean) => {
      const input = findFakeElement(root, node => node.dataset.field === `effect:condition:${id}:active`);
      assert.ok(input); input.checked = checked; input.dispatchEvent('change');
    };
    for (const id of ['hidden', 'vulnerable', 'restrained']) {
      toggle(id, true);
      assert.ok(app.effectsManager.getActiveEffectsSummaryReadModel().rows.some(row => row.activeId === `condition:${id}`));
    }
    const sheet = render('sheet');
    for (const name of ['Hidden', 'Vulnerable', 'Restrained']) assert.match(sheet.textContent, new RegExp(`${name} - `));
    assert.ok(findFakeElement(root, node => node.dataset.activeEffectRowId?.startsWith('condition:hidden:') === true));
    app.compilerCoordinator.dispose();
    app = await createAppManagers();
    assert.equal(app.packManager.isPackLoaded(), true);
    root = render('effects');
    for (const id of ['hidden', 'vulnerable', 'restrained']) {
      assert.equal(findFakeElement(root, node => node.dataset.field === `effect:condition:${id}:active`)?.checked, true);
      toggle(id, false);
    }
    assert.equal(app.effectsManager.getActiveEffectsSummaryReadModel().rows.some(row => row.type === 'condition'), false);
    for (const name of ['Hidden', 'Vulnerable', 'Restrained']) assert.doesNotMatch(render('sheet').textContent, new RegExp(`${name} - `));
    app.compilerCoordinator.dispose();
    app = await createAppManagers();
    for (const id of ['hidden', 'vulnerable', 'restrained']) assert.equal(app.effectsManager.getAvailableEffectsReadModel().rows.find(row => row.id === `condition:${id}`)?.active, false);
  } finally { app?.compilerCoordinator.dispose(); dom.restore(); restore(); }
});

test('Prayer Dice manual count survives normal rests, reload and Settings JSON roundtrip with legacy empty', async () => {
  const { createAppManagers } = await import('../../../src/app/createAppManagers');
  const { restore, localStorage } = installWindow();
  let app: Awaited<ReturnType<typeof createAppManagers>> | undefined;
  try {
    app = await createAppManagers();
    const actual = await actualSourceCandidate();
    const input = { candidate: actual.model, selection: actual.selection, documents: actual.documents };
    assert.equal((await app.packManager.acceptCompiledPack(input)).kind, 'accepted');
    app.settingsManager.createNewCharacter('Prayer Dice workflow');
    assert.equal(app.classFeatureManager.getPrayerDiceReadModel(), null);
    app.classManager.setPrimaryClass('seraph');
    const featureId = app.classManager.getPrayerDiceSource()!.featureId;
    assert.deepEqual(app.characterSheetManager.getPrimaryReadModel().prayerDice, { featureId, current: 0, maximum: 0 });
    const subclass = app.packManager.getClassPackReadModel().classes.find(entry => entry.id === 'seraph')!.subclasses[0]!;
    app.classManager.setPrimarySubclass(subclass.id);
    const trait = app.classManager.getPrayerDiceSource()?.spellcastTraitId;
    assert.ok(trait);
    app.traitsManager.setBaseTrait(trait, 0);
    assert.deepEqual(app.characterSheetManager.getPrimaryReadModel().prayerDice, { featureId, current: 0, maximum: 0 });
    app.traitsManager.setBaseTrait(trait, 6);
    assert.deepEqual(app.classFeatureManager.getPrayerDiceReadModel(), { featureId, current: 0, maximum: 6 });
    app.classFeatureManager.setPrayerDiceCount(9);
    for (const restKind of ['short', 'long'] as const) {
      app.restManager.completeRest({ restKind });
      assert.equal(app.classFeatureManager.getPrayerDiceReadModel()?.current, 6);
    }
    const exported = app.settingsManager.exportCurrentCharacter().content;
    app.compilerCoordinator.dispose(); app = await createAppManagers();
    assert.equal(app.classFeatureManager.getPrayerDiceReadModel()?.current, 6);
    app.classFeatureManager.setPrayerDiceCount(0);
    await app.settingsManager.importCharacterFromFile(new File([exported], 'prayer.json'));
    assert.equal(app.characterSheetManager.getPrimaryReadModel().prayerDice?.current, 6);
    app.traitsManager.setBaseTrait(trait, 2);
    assert.deepEqual(app.classFeatureManager.getPrayerDiceReadModel(), { featureId, current: 2, maximum: 2 });
    assert.equal(app.characterManager.getPlayState().prayerDice?.count, 6);
    app.classFeatureManager.setPrayerDiceCount(2);
    assert.equal(app.characterManager.getPlayState().prayerDice?.count, 2);
    app.traitsManager.setBaseTrait(trait, 6);
    assert.deepEqual(app.classFeatureManager.getPrayerDiceReadModel(), { featureId, current: 2, maximum: 6 });
    const legacy = JSON.parse(exported); delete legacy.runtime.prayerDice;
    await app.settingsManager.importCharacterFromFile(new File([JSON.stringify(legacy)], 'legacy.json'));
    assert.deepEqual(app.classFeatureManager.getPrayerDiceReadModel(), { featureId, current: 0, maximum: 6 });
    app.classFeatureManager.setPrayerDiceCount(2);
    app.compilerCoordinator.dispose(); localStorage.removeItem('dhcm.active-pack-cache');
    app = await createAppManagers();
    assert.equal(app.classFeatureManager.getPrayerDiceReadModel(), null);
    assert.equal(app.characterManager.getPlayState().prayerDice?.count, 2);
    assert.equal((await app.packManager.acceptCompiledPack(input)).kind, 'accepted');
    assert.equal(app.classFeatureManager.getPrayerDiceReadModel()?.current, 2);
  } finally { app?.compilerCoordinator.dispose(); restore(); }
});

test('Slayer Dice uses actual active foundation ownership and survives rests, reload and Settings JSON', async () => {
  const { createAppManagers } = await import('../../../src/app/createAppManagers');
  const { restore, localStorage } = installWindow();
  let app: Awaited<ReturnType<typeof createAppManagers>> | undefined;
  try {
    app = await createAppManagers(); const actual = await actualSourceCandidate();
    const input = { candidate: actual.model, selection: actual.selection, documents: actual.documents };
    assert.equal((await app.packManager.acceptCompiledPack(input)).kind, 'accepted');
    app.settingsManager.createNewCharacter('Slayer Dice workflow');
    app.classManager.setPrimaryClass('warrior');
    app.classManager.setPrimarySubclass('call-of-the-brave');
    assert.equal(app.classFeatureManager.getSlayerDiceReadModel(), null);
    app.classManager.setPrimarySubclass('call-of-the-slayer');
    assert.ok(app.domainCardsManager.getActiveSubclassCardDetails().some(card => card.id === 'subclass-call-of-the-slayer-foundation-slayer'));
    const maximum = app.derivedDataManager.getDerivedScalarValue(Scalar.COMBAT_PROFICIENCY.key, 'primary');
    assert.ok(maximum > 0);
    assert.deepEqual(app.characterSheetManager.getPrimaryReadModel().slayerDice, { current: 0, maximum });
    const before = app.classFeatureManager.getPrimaryProfilePlayState();
    app.classFeatureManager.setSlayerDiceCount(25);
    assert.deepEqual(app.classFeatureManager.getPrimaryProfilePlayState(), before);
    for (const restKind of ['short', 'long'] as const) {
      app.restManager.completeRest({ restKind });
      assert.equal(app.classFeatureManager.getSlayerDiceReadModel()?.current, maximum);
    }
    const exported = app.settingsManager.exportCurrentCharacter().content;
    app.compilerCoordinator.dispose(); app = await createAppManagers();
    assert.equal(app.classFeatureManager.getSlayerDiceReadModel()?.current, maximum);
    app.classFeatureManager.setSlayerDiceCount(0);
    await app.settingsManager.importCharacterFromFile(new File([exported], 'slayer.json'));
    assert.equal(app.characterSheetManager.getPrimaryReadModel().slayerDice?.current, maximum);
    const oversized = JSON.parse(exported); oversized.runtime.slayerDice.count = 25;
    await app.settingsManager.importCharacterFromFile(new File([JSON.stringify(oversized)], 'oversized.json'));
    assert.equal(app.characterManager.getPlayState().slayerDice?.count, 25);
    assert.deepEqual(app.classFeatureManager.getSlayerDiceReadModel(), { current: maximum, maximum });
    app.compilerCoordinator.dispose(); app = await createAppManagers();
    assert.equal(app.characterManager.getPlayState().slayerDice?.count, 25);
    assert.deepEqual(app.classFeatureManager.getSlayerDiceReadModel(), { current: maximum, maximum });
    app.classFeatureManager.setSlayerDiceCount(2);
    assert.equal(app.characterManager.getPlayState().slayerDice?.count, maximum);
    const legacy = JSON.parse(exported); delete legacy.runtime.slayerDice;
    await app.settingsManager.importCharacterFromFile(new File([JSON.stringify(legacy)], 'legacy.json'));
    assert.deepEqual(app.classFeatureManager.getSlayerDiceReadModel(), { current: 0, maximum });
    app.classFeatureManager.setSlayerDiceCount(2);
    app.compilerCoordinator.dispose(); localStorage.removeItem('dhcm.active-pack-cache');
    app = await createAppManagers();
    assert.equal(app.classFeatureManager.getSlayerDiceReadModel(), null);
    assert.equal(app.characterManager.getPlayState().slayerDice?.count, maximum);
    assert.equal((await app.packManager.acceptCompiledPack(input)).kind, 'accepted');
    assert.equal(app.classFeatureManager.getSlayerDiceReadModel()?.current, maximum);
  } finally { app?.compilerCoordinator.dispose(); restore(); }
});

test('actual Unstoppable die composes damage, advancing, legacy saves and real rest lifecycle', async () => {
  const { createAppManagers } = await import('../../../src/app/createAppManagers');
  const { restore, localStorage } = installWindow();
  let app: Awaited<ReturnType<typeof createAppManagers>> | undefined;
  try {
    app = await createAppManagers(); const actual = await actualSourceCandidate();
    const input = { candidate: actual.model, selection: actual.selection, documents: actual.documents };
    assert.equal((await app.packManager.acceptCompiledPack(input)).kind, 'accepted');
    app.settingsManager.createNewCharacter('Unstoppable Guardian'); app.classManager.setPrimaryClass('guardian');
    app.equipmentManager.addAndEquipCatalogEntry('battleaxe');
    const read = () => app!.effectsManager.getFeatureActionsReadModel().actions.find(row => row.actionId === 'unstoppable')!;
    const identity = { sourceKind: read().sourceKind, sourceId: read().sourceId, actionId: read().actionId, profileId: read().profileId };
    const activate = () => app!.effectsManager.activateFeatureAction({ ...identity, selections: [{ optionId: read().options[0]!.id }] });
    const baseline = app.characterSheetManager.getPrimaryReadModel();
    app.effectsManager.applyManualEffect({ target: Scalar.COMBAT_DAMAGE.key, operation: 'add', amount: { kind: 'fixed', value: -2 }, duration: 'permanent' });
    activate();
    assert.deepEqual(read().activeDie, { face: 1, maximum: 4 });
    assert.equal(app.characterSheetManager.getPrimaryReadModel().damageModifier?.value, -1);
    assert.notEqual(app.characterSheetManager.getPrimaryReadModel().equipment.activeWeapons[0]?.damageDisplay, baseline.equipment.activeWeapons[0]?.damageDisplay);
    assert.ok(app.characterSheetManager.getPrimaryReadModel().damageModifier?.breakdownLines.some(line => line.includes('Unstoppable')));
    app.effectsManager.advanceFeatureActionDie(identity);
    assert.equal(app.characterSheetManager.getPrimaryReadModel().damageModifier?.value, 0);
    const backup = app.settingsManager.exportCurrentCharacter().content;
    app.compilerCoordinator.dispose(); app = await createAppManagers();
    assert.deepEqual(read().activeDie, { face: 2, maximum: 4 });
    const tiers = app.packManager.getLevelingPackReadModel().tiers;
    app.levelingManager.setLevel(5, tiers);
    assert.deepEqual(read().activeDie, { face: 2, maximum: 6 });
    for (let n = 0; n < 3; n++) app.effectsManager.advanceFeatureActionDie(identity);
    assert.equal(read().activeDie?.face, 5);
    app.levelingManager.setLevel(4, tiers);
    assert.equal(read().activeDie, undefined);
    assert.equal(read().spentUses, 1);
    assert.equal(app.characterSheetManager.getPrimaryReadModel().damageModifier?.value, -2);
    await app.settingsManager.importCharacterFromFile(new File([backup], 'guardian.json'));
    assert.deepEqual(read().activeDie, { face: 2, maximum: 4 });
    const legacy = JSON.parse(backup); delete legacy.runtime.featureActionActivations[0].dieFace;
    await app.settingsManager.importCharacterFromFile(new File([JSON.stringify(legacy)], 'legacy-guardian.json'));
    assert.deepEqual(read().activeDie, { face: 1, maximum: 4 });
    assert.equal(app.characterSheetManager.getPrimaryReadModel().damageModifier?.value, -1);
    const writes = app.characterManager.exportCurrentCharacter().content;
    read(); read(); assert.equal(app.characterManager.exportCurrentCharacter().content, writes);
    app.restManager.completeRest({ restKind: 'short' });
    assert.equal(read().activeDie, undefined); assert.equal(read().remainingUses, 0);
    assert.equal(app.characterSheetManager.getPrimaryReadModel().damageModifier?.value, -2);
    app.restManager.completeRest({ restKind: 'long' }); assert.equal(read().remainingUses, 1);
    activate(); app.compilerCoordinator.dispose(); localStorage.removeItem('dhcm.active-pack-cache'); app = await createAppManagers();
    assert.equal(app.characterManager.getPlayState().featureActionActivations[0]?.dieFace, 1);
    assert.equal((await app.packManager.acceptCompiledPack(input)).kind, 'accepted');
    assert.deepEqual(read().activeDie, { face: 1, maximum: 4 });
    app.effectsManager.endFeatureAction(identity);
    assert.equal(app.characterSheetManager.getPrimaryReadModel().damageModifier?.value, -2);
  } finally { app?.compilerCoordinator.dispose(); restore(); }
});

test('Unstoppable rest write faults preserve cache, face and damage before reload and successful retry', async () => {
  const { createAppManagers } = await import('../../../src/app/createAppManagers');
  const { restore, localStorage } = installWindow(); let app: Awaited<ReturnType<typeof createAppManagers>> | undefined;
  try {
    app = await createAppManagers(); const actual = await actualSourceCandidate();
    await app.packManager.acceptCompiledPack({ candidate: actual.model, selection: actual.selection, documents: actual.documents });
    for (const mode of ['api-short', 'storage-short', 'storage-long']) {
      app.settingsManager.createNewCharacter(mode); app.classManager.setPrimaryClass('guardian');
      const read = () => app!.effectsManager.getFeatureActionsReadModel().actions.find(row => row.actionId === 'unstoppable')!;
      const identity = { sourceKind: read().sourceKind, sourceId: read().sourceId, actionId: read().actionId, profileId: read().profileId };
      app.effectsManager.activateFeatureAction({ ...identity, selections: [{ optionId: 'unstoppable' }] }); app.effectsManager.advanceFeatureActionDie(identity);
      const legacy = JSON.parse(app.settingsManager.exportCurrentCharacter().content);
      for (const row of legacy.enhancements.contributions) if (row.sourceKind === 'runtime-feature-action') row.duration = 'until_short_rest';
      await app.settingsManager.importCharacterFromFile(new File([JSON.stringify(legacy)], 'legacy-die.json'));
      assert.equal(app.enhancementManager.getSnapshot().contributions.find(row => row.sourceKind === 'runtime-feature-action')?.duration, 'until_removed');
      const replace = app.characterManager.replacePlayState.bind(app.characterManager), setItem = localStorage.setItem.bind(localStorage);
      let faulted = false; const fail = () => { faulted = true; throw new Error('Injected rest save failure'); };
      if (mode === 'api-short') app.characterManager.replacePlayState = state => {
        if (!faulted && state.featureActionActivations.length === 0) fail(); return replace(state);
      };
      else localStorage.setItem = (key, value) => {
        if (!faulted && key === 'dhcm.character' && !JSON.parse(value).document.runtime.featureActionActivations.length) fail(); setItem(key, value);
      };
      const restKind = mode.endsWith('long') ? 'long' : 'short';
      try { assert.throws(() => app!.restManager.completeRest({ restKind }), /Injected rest save failure/); }
      finally { app.characterManager.replacePlayState = replace; localStorage.setItem = setItem; }
      assert.ok(faulted);
      assert.deepEqual(read().activeDie, { face: 2, maximum: 4 }); assert.equal(read().remainingUses, 0);
      assert.equal(app.characterSheetManager.getPrimaryReadModel().damageModifier?.value, 2);
      app.compilerCoordinator.dispose(); app = await createAppManagers();
      assert.deepEqual(read().activeDie, { face: 2, maximum: 4 }); assert.equal(read().remainingUses, 0);
      assert.equal(app.characterSheetManager.getPrimaryReadModel().damageModifier?.value, 2);
      app.restManager.completeRest({ restKind });
      assert.equal(read().activeDie, undefined); assert.equal(read().remainingUses, restKind === 'long' ? 1 : 0);
      assert.equal(app.characterSheetManager.getPrimaryReadModel().damageModifier?.value, undefined);
    }
  } finally { app?.compilerCoordinator.dispose(); restore(); }
});

test('starting gold and source-linked advancement survive normal backup and reload then rollback exactly', async () => {
  const { createAppManagers } = await import('../../../src/app/createAppManagers');
  const { restore } = installWindow();
  let app: Awaited<ReturnType<typeof createAppManagers>> | undefined;
  try {
    app = await createAppManagers();
    const actual = await actualSourceCandidate();
    assert.equal((await app.packManager.acceptCompiledPack({ candidate: actual.model, selection: actual.selection, documents: actual.documents })).kind, 'accepted');
    app.settingsManager.createNewCharacter('Starting inventory and advancement backup');
    app.classManager.setPrimaryClass('bard');
    app.classManager.setPrimarySubclass('troubadour');
    app.equipmentManager.addPrimaryClassStartingItems('bard');
    assert.equal(app.classFeatureManager.getPrimaryProfilePlayState().goldHandfuls, 1);
    assert.equal(app.equipmentManager.getEquipmentState().availableItems.some(entry => entry.itemId === 'handful-of-gold'), false);
    const tiers = app.packManager.getLevelingPackReadModel().tiers;
    const tier = tiers.find(entry => entry.tier === 2)!;
    const stress = tier.options.find(entry => entry.kind === 'stress-slot')!;
    const trait = tier.options.find(entry => entry.kind === 'trait-bonus')!;
    assert.ok(stress); assert.ok(trait);
    app.levelingManager.setLevel(2, tiers);
    const stressBox = `tier-2:${stress.id}:1`, traitBox = `tier-2:${trait.id}:1`;
    const selectedStress = app.levelingManager.setOptionBoxSelected(tiers, tier, stress, stressBox, true);
    assert.deepEqual(selectedStress.tierStates['2']?.optionStates[stress.id]?.selectedBoxIds, [stressBox]);
    const selectedTrait = app.levelingManager.setOptionBoxSelected(tiers, tier, trait, traitBox, true);
    assert.deepEqual(selectedTrait.tierStates['2']?.optionStates[trait.id]?.selectedBoxIds, [traitBox]);
    const before = JSON.parse(JSON.stringify(app.characterManager.getSnapshot().document!.enhancements));
    assert.ok(before.contributions.some((entry: { sourceKind: string; boxId?: string }) => entry.sourceKind === 'advancement' && entry.boxId === stressBox));
    assert.ok(before.requests.some((entry: { sourceKind: string; boxId?: string }) => entry.sourceKind === 'advancement' && entry.boxId === traitBox));
    const backup = app.settingsManager.exportCurrentCharacter().content;
    app.compilerCoordinator.dispose(); app = await createAppManagers();
    assert.deepEqual(JSON.parse(JSON.stringify(app.characterManager.getSnapshot().document!.enhancements)), before);
    assert.equal(app.classFeatureManager.getPrimaryProfilePlayState().goldHandfuls, 1);
    app.levelingManager.setLevel(1, tiers);
    await app.settingsManager.importCharacterFromFile(new File([backup], 'advancement-backup.json'));
    assert.deepEqual(JSON.parse(JSON.stringify(app.characterManager.getSnapshot().document!.enhancements)), before);
    assert.equal(app.classFeatureManager.getPrimaryProfilePlayState().goldHandfuls, 1);
    app.levelingManager.setLevel(1, tiers);
    const rolledBack = app.characterManager.getSnapshot().document!.enhancements;
    assert.equal(rolledBack.requests.some(entry => entry.sourceKind === 'advancement' && entry.boxId === traitBox), false);
    assert.equal(rolledBack.contributions.some(entry => entry.sourceKind === 'advancement' && entry.boxId === stressBox), false);
    assert.equal(app.classFeatureManager.getPrimaryProfilePlayState().goldHandfuls, 1);
  } finally { app?.compilerCoordinator.dispose(); restore(); }
});

test('level two Bard armor thresholds add full level once and retain only applicable source modifiers', async () => {
  const { createAppManagers } = await import('../../../src/app/createAppManagers');
  const { installFakeDocument, findFakeElements } = await import('../../support/fakeDom');
  const { createCharacterSheetMessage, createCharacterSheetPrintTarget } = await import('../../../src/app/views/characterSheetView');
  const { APP_VIEWS } = await import('../../../src/app/views');
  const { restore } = installWindow();
  const { restore: restoreDocument } = installFakeDocument();
  let app: Awaited<ReturnType<typeof createAppManagers>> | undefined;
  try {
    app = await createAppManagers();
    const actual = await actualSourceCandidate();
    assert.equal((await app.packManager.acceptCompiledPack({ candidate: actual.model, selection: actual.selection, documents: actual.documents })).kind, 'accepted');
    app.settingsManager.createNewCharacter('Bard threshold regression');
    app.classManager.setPrimaryClass('bard'); app.classManager.setPrimarySubclass('troubadour');
    app.heritageManager.setPrimaryAncestry('faerie');
    const tiers = app.packManager.getLevelingPackReadModel().tiers;
    app.levelingManager.setLevel(2, tiers);
    app.equipmentManager.addArmorToAvailable('improved-gambeson-armor', 'equip-if-empty');
    assert.equal(app.equipmentManager.getSelectedEquipmentSummary().armor?.id, 'improved-gambeson-armor');
    const defenses = () => app!.characterSheetManager.getPrimaryReadModel().defenses;
    assert.equal(defenses().majorDamageThreshold.value, 9);
    assert.equal(defenses().severeDamageThreshold.value, 18);
    assert.equal(defenses().majorDamageThreshold.breakdown.contributions.filter(entry => entry.sourceId === 'level:1:damage-threshold:+1').length, 1);
    assert.equal(defenses().severeDamageThreshold.breakdown.effectiveValue, 18);
    const screen = createCharacterSheetMessage(APP_VIEWS.find(view => view.id === 'summary-sheet')!, app);
    const print = createCharacterSheetPrintTarget(app);
    for (const surface of [screen, print]) {
      assert.equal(findFakeElements(surface as never, entry => entry.attributes.get('aria-label') === 'Major Threshold: 9').length, 1);
      assert.equal(findFakeElements(surface as never, entry => entry.attributes.get('aria-label') === 'Severe Threshold: 18').length, 1);
    }
    app.heritageManager.setPrimaryAncestry('earthkin');
    assert.equal(defenses().majorDamageThreshold.value, 10);
    assert.equal(defenses().severeDamageThreshold.value, 19);
    app.heritageManager.setPrimaryAncestry('faerie');
    assert.equal(defenses().majorDamageThreshold.value, 9);
    assert.equal(defenses().severeDamageThreshold.value, 18);
    app.levelingManager.setLevel(3, tiers);
    assert.equal(defenses().majorDamageThreshold.value, 10);
    assert.equal(defenses().severeDamageThreshold.value, 19);
    app.levelingManager.setLevel(2, tiers);
    app.equipmentManager.addArmorToAvailable('gambeson-armor');
    app.equipmentManager.setEquippedArmor('gambeson-armor');
    assert.equal(defenses().majorDamageThreshold.value, 7);
    assert.equal(defenses().severeDamageThreshold.value, 13);
    app.equipmentManager.setEquippedArmor('improved-gambeson-armor');
    const backup = app.settingsManager.exportCurrentCharacter().content;
    app.compilerCoordinator.dispose(); app = await createAppManagers();
    assert.equal(defenses().severeDamageThreshold.value, 18);
    const legacy = JSON.parse(backup);
    legacy.enhancements.contributions = legacy.enhancements.contributions.filter((entry: { sourceId: string }) => entry.sourceId !== 'level:1:damage-threshold:+1');
    await app.settingsManager.importCharacterFromFile(new File([JSON.stringify(legacy)], 'legacy-thresholds.json'));
    assert.equal(defenses().majorDamageThreshold.value, 9);
    assert.equal(defenses().severeDamageThreshold.value, 18);
  } finally { app?.compilerCoordinator.dispose(); restoreDocument(); restore(); }
});
