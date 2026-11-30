import { nativeTestModelPath } from '../../nativeSourceInputs.mjs';
import { nativeTestRoot } from '../../nativeSourceInputs.mjs';
import { join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNormalizedMarkdownReader } from '../../../src/compiler/reading/markdownReader';
import { createSourceRecordReconstructor } from '../../../src/compiler/reconstruction/recordReconstructor';
import { createInterpretedMetadataMerger } from '../../../src/compiler/merging/metadataMerger';
import type { SourceNormalizer } from '../../../src/compiler/normalization/types';
import { sourceDriver as driver,sourceId,routes,chunks,document,community,equipment,metadata,emptyMetadata } from '../../unit/compiler/reconstructionFixtures';
test('normalization boundary composes forward reader/reconstructor/merge without application state',async()=>{
 let calls=0;const normalizer:SourceNormalizer={async *normalize(input){assert.equal(input.sourceId,sourceId);calls++;yield*chunks(document(community+equipment),3);}};
 const reconstruct=createSourceRecordReconstructor(createNormalizedMarkdownReader(driver),driver,routes);
 const source=await reconstruct.reconstruct({sourceId,chunks:normalizer.normalize({sourceId,bytes:new Uint8Array()})});
 const merged=createInterpretedMetadataMerger(driver).merge({reconstruction:source,metadata:metadata()});
 assert.equal(calls,1);assert.equal(merged.records.length,3);assert.equal(merged.records[1].record.enhancements[0].sourceText,'A | pipe.');
 assert.deepEqual(createInterpretedMetadataMerger(driver).merge({reconstruction:source,metadata:emptyMetadata}).records,source.records);
 assert.deepEqual(structuredClone(merged.records),merged.records);assert.equal(JSON.stringify(merged.records).includes('pdfSha256'),false);
});
test('accepted source representative community and equipment records agree with existing canonical structural fields',async()=>{
 const markdown=readFileSync(join(nativeTestRoot(), '.pack-build/native-pack/legacy', sourceId + '.md'), 'utf8');const old=JSON.parse(readFileSync(nativeTestModelPath(),'utf8'));
 const prose=markdown.slice(markdown.indexOf('### HIGHBORNE\n'),markdown.indexOf('### LOREBORNE\n'));
 const weapons=markdown.split('\n').filter(line=>line.startsWith('| Broadsword |'))[0];const armor=markdown.split('\n').filter(line=>line.startsWith('| Gambeson Armor |'))[0];
 const body='## COMMUNITIES\n\n'+prose+'## EQUIPMENT\n\n### PRIMARY WEAPON TABLES\n\n#### TIER 1 (LEVEL 1)\n\n| Name | Trait | Range | Damage | Burden | Feature |\n| --- | --- | --- | --- | --- | --- |\n'+weapons+'\n\n### ARMOR TABLES\n\n#### TIER 1 (LEVEL 1)\n\n| Name | Base Thresholds | Base Score | Feature |\n| --- | --- | --- | --- |\n'+armor+'\n';
 const r=await createSourceRecordReconstructor(createNormalizedMarkdownReader(driver),driver,routes).reconstruct({sourceId,chunks:chunks(document(body),17)});
 assert.equal(r.records.length,3);
 for(const {collection,record} of r.records){const previous=structuredClone(old[collection].find((x)=>x.id===record.id));delete previous.enhancements;if(previous.feature)delete previous.feature.enhancements;assert.deepEqual(record,previous);}
});
test('prose catalog stream composes reconstruction, prompt source binding and fixed metadata without state activation',async()=>{
 const scope=['domains','ancestries','ancestries.features','transformations','transformations.features','transformations.questions','conditions','domainCards','domainCards.contentBlocks'];
 const body='## DOMAINS\n\n### ARCANA\n\nDescription. The Arcana domain can be accessed by the Druid and Sorcerer classes.\n\n## ANCESTRIES\n\n### NEWKIN\n\nDescription.\n\n#### ANCESTRY FEATURES\n\n##### First:\n\nFirst rule.\n\n##### Second:\n\nSecond rule.\n\n## TRANSFORMATIONS\n\n### NEWFORM\n\nDescription.\n\n#### TRANSFORMATION FEATURES\n\n##### First:\n\nFirst rule.\n\n##### Second:\n\nSecond rule.\n\n#### TRANSFORMATION QUESTIONS\n\n- Who changed you?\n\n## CORE MECHANICS\n\n### STANDARD CONDITIONS\n\n#### HIDDEN\n\nCondition rule.\n\n### TEMPORARY TAGS\n\n## APPENDIX\n\n### ARCANA DOMAIN\n\n#### NEW SPELL\n\nLevel 1 Arcana Spell\n\n##### Recall Cost:\n\n1 First card sentence.\n\nLast card sentence.\n';
 const normalizer:SourceNormalizer={async *normalize(){yield*chunks(document(body),11);}};
 const source=await createSourceRecordReconstructor(createNormalizedMarkdownReader(driver),driver,scope).reconstruct({sourceId,chunks:normalizer.normalize({sourceId,bytes:new Uint8Array()})});
 const m=metadata();m.records[0].recordSet='conditions';m.records[0].recordId='hidden';m.records[0].target={collection:'conditions',parentIds:[],localId:'hidden'};m.records[0].sourceBindings[0].source={sourceId,recordSet:'conditions',parentIds:[],localId:'hidden',part:'name'};m.records[0].sourceBindings[1].source={sourceId,recordSet:'transformations.questions',parentIds:['newform'],localId:'newform-question-who-changed-you',part:'prompt'};
 const out=createInterpretedMetadataMerger(driver).merge({reconstruction:source,metadata:m});assert.equal(out.records.length,5);const condition=out.records.find(x=>x.collection==='conditions')!.record;assert.equal(condition.enhancements?.[0].sourceText,'Who changed you?');assert.equal(out.records.find(x=>x.collection==='cards')!.record.text,'First card sentence. Last card sentence.');assert.deepEqual(structuredClone(out.records),out.records);assert.equal(source.records.find(x=>x.collection==='conditions')!.record.enhancements,undefined);
});
test('class source workflow composes scoped owner joins, complete charts and typed subset merge without enrichment',async()=>{
 const scope=['traits','domains','classes','classes.hopeFeature','classes.backgroundQuestions','classes.connectionQuestions','classes.features','classes.subclasses','classes.subclasses.stageCards'];
 let calls=0;const normalizer:SourceNormalizer={async *normalize(){calls++;yield*chunks(readFileSync(join(nativeTestRoot(), '.pack-build/native-pack/legacy', sourceId + '.md'), 'utf8'),4096);}};
 const source=await createSourceRecordReconstructor(createNormalizedMarkdownReader(driver),driver,scope).reconstruct({sourceId,chunks:normalizer.normalize({sourceId,bytes:new Uint8Array()})});
 assert.equal(calls,1);assert.equal(source.records.filter(r=>r.collection==='classes').length,13);assert.equal(source.records.filter(r=>r.collection==='subclasses').length,26);assert.equal(source.records.filter(r=>r.collection==='cards').length,78);
 const commune=source.records.find(r=>r.collection==='classFeatures'&&r.record.id==='witch-commune')!.record;assert.match(commune.text,/Roll Effect 1-3 You taste/u);assert.doesNotMatch(commune.text,/feel a 1-3/u);
 const moon=source.records.find(r=>r.collection==='cards'&&r.record.id==='subclass-moon-mastery-lunar-phases')!.record;assert.match(moon.text,/Roll Phase Effect 1 New/u);assert.match(moon.text,/Once per rest/u);
 const accepted=JSON.parse(readFileSync('tools/pack_metadata/srd-interpreted.json','utf8')).records.find(r=>r.recordId==='subclass-juggernaut-foundation-rugged-overwhelm');
 const merger=createInterpretedMetadataMerger(driver);
 const out=merger.merge({reconstruction:source,metadata:{...emptyMetadata,records:[accepted]}});const card=out.records.find(r=>r.collection==='cards'&&r.record.id===accepted.recordId)!.record;
 assert.equal(card.enhancements?.[0].duration?.kind,'persistent');assert.equal(card.enhancements?.[0].name,'Rugged');assert.equal(card.enhancements?.[0].sourceText,'Gain a permanent +3 bonus to your Severe damage threshold.');
 const cls=out.records.find(r=>r.collection==='classes'&&r.record.id==='brawler')!.record;assert.equal(Object.hasOwn(cls,'startingStressSlots'),false);assert.equal(Object.hasOwn(cls,'startingInventory'),false);
 assert.deepEqual(structuredClone(out.records),out.records);assert.deepEqual(merger.merge({reconstruction:source,metadata:emptyMetadata}).records,source.records);
});
test('rules item workflow coalesces sources and asserts reviewed inventory while keeping unsupported rows atomic',async()=>{
 const scope=['traits','domains','classes','classes.hopeFeature','classes.backgroundQuestions','classes.connectionQuestions','classes.features','classes.subclasses','classes.subclasses.stageCards','wheelchairWeapons','equipmentItems','starterGearItems','classItems','characterCreationStartingValues','characterCreationStartingEquipment'];
 const normalizer:SourceNormalizer={async *normalize(){yield*chunks(readFileSync(join(nativeTestRoot(), '.pack-build/native-pack/legacy', sourceId + '.md'), 'utf8'),4096);}};const source=await createSourceRecordReconstructor(createNormalizedMarkdownReader(driver),driver,scope).reconstruct({sourceId,chunks:normalizer.normalize({sourceId,bytes:new Uint8Array()})});
 assert.equal(source.records.filter(r=>r.collection==='items').length,269);assert.equal(source.records.filter(r=>r.collection==='weapons'&&r.record.doesNotOccupyWeaponSlot).length,12);assert.equal(source.records.find(r=>r.collection==='items'&&r.record.id==='minor-health-potion')!.record.carriesSpells,undefined);
 const accepted=JSON.parse(readFileSync('tools/pack_metadata/srd-interpreted.json','utf8'));const rows=accepted.records.filter(r=>(r.recordSet==='classes'&&r.recordId==='assassin')||(r.target.collection==='items'&&['torch','a-list-of-names-with-several-marked-off','acidpaste'].includes(r.recordId)));assert.equal(rows.length,4);
 const merger=createInterpretedMetadataMerger(driver);const out=merger.merge({reconstruction:source,metadata:{...emptyMetadata,records:rows}});const cls=out.records.find(r=>r.collection==='classes'&&r.record.id==='assassin')!.record;assert.equal(cls.startingStressSlots,6);assert.equal(cls.startingHope,2);assert.equal(cls.startingInventory?.take.length,4);assert.equal(cls.startingInventory?.choices[0].label,'Choose one potion');assert.equal(cls.startingInventory?.choices[1].label,'Choose one Assassin item');assert.equal(out.records.find(r=>r.collection==='items'&&r.record.id==='torch')!.record.text,'A torch included in the standard starting inventory.');assert.equal(out.records.find(r=>r.collection==='items'&&r.record.id==='acidpaste')!.record.maxStack,5);
 const mixed=accepted.records.find(r=>r.recordId==='minor-health-potion');const potionOut=merger.merge({reconstruction:source,metadata:{...emptyMetadata,records:[mixed]}});assert.equal(potionOut.records.find(r=>r.collection==='items'&&r.record.id==='minor-health-potion')!.record.enhancements?.length,1);const invalidMixed=structuredClone(mixed);invalidMixed.data.unapproved=true;assert.throws(()=>merger.merge({reconstruction:source,metadata:{...emptyMetadata,records:[invalidMixed]}}));assert.equal(source.records.find(r=>r.collection==='items'&&r.record.id==='minor-health-potion')!.record.itemType,undefined);assert.deepEqual(structuredClone(out.records),out.records);assert.equal(out.records.some(r=>r.collection==='items'&&r.record.id==='handful-of-gold'),false);
});
test('linked external stream composes source ownership, complete interpreted metadata and atomic mixed-row rejection',async()=>{
 const scope=['traits','domains','classes','classes.hopeFeature','classes.backgroundQuestions','classes.connectionQuestions','classes.features','classes.subclasses','classes.subclasses.stageCards','classes.externalSections','classes.externalSections.options','classes.externalSections.options.features','classes.externalSections.sections','classes.externalSections.setupFields','classes.externalSections.levelUpOptions'];
 let calls=0;const normalizer:SourceNormalizer={async *normalize(){calls++;yield*chunks(readFileSync(join(nativeTestRoot(), '.pack-build/native-pack/legacy', sourceId + '.md'), 'utf8'),4096);}};
 const source=await createSourceRecordReconstructor(createNormalizedMarkdownReader(driver),driver,scope).reconstruct({sourceId,chunks:normalizer.normalize({sourceId,bytes:new Uint8Array()})});
 const sections=source.records.filter(r=>r.collection==='externalRulesSections');assert.equal(calls,1);assert.equal(sections.length,3);const forms=sections.find(r=>r.record.id==='beastform-options')!.record;assert.equal(forms.options?.length,24);assert.equal(forms.options?.filter(x=>x.enhancements!==undefined).length,0);
 const accepted=JSON.parse(readFileSync('tools/pack_metadata/srd-interpreted.json','utf8'));const rows=accepted.records.filter(r=>r.recordSet.startsWith('classes.externalSections'));
 assert.equal(rows.length,43);const merger=createInterpretedMetadataMerger(driver);const before=JSON.stringify(source.records);const out=merger.merge({reconstruction:source,metadata:{...emptyMetadata,records:rows}});const beast=out.records.find(r=>r.collection==='externalRulesSections'&&r.record.id==='beastform-options')!.record;assert.deepEqual(beast.runtimeMode,{kind:'alternateForm',defaultLabel:'Beastform Options'});assert.equal(beast.options?.length,24);assert.equal(beast.options?.filter(x=>x.enhancements?.length).length,22);assert.equal(beast.options?.flatMap(x=>x.enhancements??[]).length,44);const companion=out.records.find(r=>r.collection==='externalRulesSections'&&r.record.id==='ranger-companion')!.record;assert.equal(companion.setupFields?.length,4);assert.ok(companion.setupFields?.every(f=>f.label&&f.helpText&&f.required));assert.equal(companion.levelUpOptions?.length,8);assert.equal(companion.kind,'subsystemSheet');assert.equal(companion.createsRuntimeProfile?.profileKind,'companion');assert.equal(companion.trainingAllowance?.bonuses.length,2);assert.equal(companion.experiences?.examples.length,20);assert.equal(Object.hasOwn(companion.createsRuntimeProfile!,'baseValues'),false);
 const invalid=structuredClone(rows);invalid.at(-1).data.unapproved=true;assert.throws(()=>merger.merge({reconstruction:source,metadata:{...emptyMetadata,records:invalid}}));assert.equal(JSON.stringify(source.records),before);
 assert.equal(forms.kind,undefined);assert.deepEqual(structuredClone(out.records),out.records);assert.equal(JSON.stringify(out.records).includes('sourceTrace'),false);
});
test('sheet stream workflow associates all source facts, merges advancement/focus atomically and preserves manual/deferred suppliers',async()=>{
 const {createSheetSourceReconstructor}=await import('../../../src/compiler/sheets/sheetSourceReconstructor');
 const sheetRoutes=['spellcastingFocusItems','classGuides','classGuides.suggestedBuild','classGuides.classAdvancement','classSheets','externalSectionSheets','sharedAdvancement','sharedAdvancement.options','sharedAdvancement.fixedBenefits'];
 const reader=createNormalizedMarkdownReader(driver);const rules=await createSourceRecordReconstructor(reader,driver,driver.parser.recordSets.map(r=>r.key).filter(k=>!sheetRoutes.includes(k))).reconstruct({sourceId,chunks:chunks(readFileSync(join(nativeTestRoot(), '.pack-build/native-pack/legacy', sourceId + '.md'), 'utf8'),4096)});
 const owner=createSheetSourceReconstructor(reader,driver,sheetRoutes);const sources=[];for(const source of driver.sources.filter(s=>s.role==='characterSheets'))sources.push(await owner.parse({sourceId:source.id,chunks:chunks(readFileSync(join(nativeTestRoot(), '.pack-build/native-pack/legacy', source.id + '.md'), 'utf8'),4096)}));
 const source=owner.associate({rules,sources});assert.equal(source.facts.classGuides.length,13);assert.equal(source.facts.tierContributors.length,39);assert.equal(source.facts.conditionalCarriers.length,2);assert.equal(source.facts.deferredEquipment.length,1);assert.equal(source.reconstruction.requestedRoutes.length,44);
 const accepted=JSON.parse(readFileSync('tools/pack_metadata/srd-interpreted.json','utf8'));const rows=accepted.records.filter(r=>['spellcastingFocusItems','sharedAdvancement','sharedAdvancement.options'].includes(r.recordSet));assert.equal(rows.length,32);
 const out=createInterpretedMetadataMerger(driver).merge({reconstruction:source.reconstruction,metadata:{...emptyMetadata,records:rows}});assert.equal(out.advancement?.tiers.flatMap(t=>t.choice.options).length,27);assert.ok(out.advancement?.tiers.every(t=>t.choice.chooseCount===2));assert.equal(out.records.find(r=>r.collection==='items'&&r.record.id==='bard-spellcasting-focus')!.record.carriesSpells,true);
 assert.deepEqual(owner.associate({rules:out,sources}).reconstruction,out);assert.deepEqual(structuredClone(out.records),out.records);assert.deepEqual(structuredClone(out.advancement),out.advancement);assert.deepEqual(source.reconstruction.records.filter(r=>r.collection==='classes').map(r=>r.record.startingInventory),out.records.filter(r=>r.collection==='classes').map(r=>r.record.startingInventory));assert.equal(out.records.find(r=>r.collection==='classes'&&r.record.id==='brawler')!.record.suggestedLoadout,undefined);
});
test('C8A forward source reconstruction and common request merge preserve persistent selected-Experience semantics',async()=>{
 const scope=['ancestries','ancestries.features'];const body='## ANCESTRIES\n\n### CLANK\n\nFixture ancestry.\n\n#### ANCESTRY FEATURES\n\n##### Purposeful Design:\n\nFixture benefit.\n\n##### Efficient:\n\nAnother fixture benefit.\n';
 const source=await createSourceRecordReconstructor(createNormalizedMarkdownReader(driver),driver,scope).reconstruct({sourceId,chunks:chunks(document(body),7)});
 const metadata=JSON.parse(readFileSync('tools/pack_metadata/srd-interpreted.json','utf8'));const row=structuredClone(metadata.records.find(r=>r.recordId==='clank-purposeful-design'));
 for(const binding of row.sourceBindings)if(binding.source)binding.source={sourceId,recordSet:'ancestries.features',parentIds:['clank'],localId:'clank-purposeful-design',part:binding.source.part==='name'?'name':'text'};
 const before=structuredClone(source.records);const beforeParts=JSON.stringify([...source.sourceParts]);const result=createInterpretedMetadataMerger(driver).merge({reconstruction:source,metadata:{...metadata,records:[row]}});
 const feature=result.records.find(r=>r.collection==='ancestries').record.features.find(f=>f.id==='clank-purposeful-design');const request=feature.enhancementRequestTemplates[0];
 assert.equal(request.prompt,'Choose one Experience to receive this bonus.');assert.equal(request.enhancement.duration.kind,'persistent');assert.equal(request.enhancement.profile.scope,'primary');assert.equal(request.enhancement.effects[0].scope,'selected_experience');assert.equal(request.sourceText,'Fixture benefit.');assert.deepEqual(source.records,before);assert.equal(JSON.stringify([...source.sourceParts]),beforeParts);assert.deepEqual(structuredClone(result.records),result.records);
});

test('forward captured owner composes synchronous interpreted merge and atomic asynchronous retained resolution', async () => {
  const { createRetainedMetadataResolver } = await import('../../../src/compiler/retained/retainedMetadataResolver');
  const { createSourceDigest } = await import('../../../src/compiler/normalization/sourceDigest');
  const scope = ['traits', 'domains', 'classes', 'classes.hopeFeature', 'classes.backgroundQuestions',
    'classes.connectionQuestions', 'classes.features', 'classes.subclasses', 'classes.subclasses.stageCards'];
  const source = await createSourceRecordReconstructor(createNormalizedMarkdownReader(driver), driver, scope).reconstruct({
    sourceId, chunks: chunks(readFileSync(join(nativeTestRoot(), '.pack-build/native-pack/legacy', sourceId + '.md'), 'utf8'), 4096),
  });
  const staged = createInterpretedMetadataMerger(driver).merge({ reconstruction: source, metadata: emptyMetadata });
  const prepared = JSON.parse(readFileSync('tools/pack_metadata/retained-prepared.json', 'utf8'));
  const inventory = JSON.parse(readFileSync('tools/pack_metadata/retained-release-inventory.json', 'utf8'));
  prepared.owners = prepared.owners.filter(owner => owner.target.localId === 'guardian-unstoppable');
  inventory.owners = inventory.owners.filter(owner => owner.target.localId === 'guardian-unstoppable');
  assert.equal(prepared.owners.length, 1);
  const before = JSON.stringify(staged.records), partsBefore = JSON.stringify([...staged.sourceParts]);
  const resolver = createRetainedMetadataResolver(driver, createSourceDigest(), inventory);
  const resolved = await resolver.resolve({ reconstruction: staged, metadata: prepared });
  const feature = resolved.records.find(entry => entry.collection === 'classFeatures' && entry.record.id === 'guardian-unstoppable');
  assert.equal(feature.record.runtimeActions[0].id, 'unstoppable');
  assert.equal(feature.record.runtimeActions[0].sourceText, staged.sourceParts.get(JSON.stringify(prepared.owners[0].source)).text);
  assert.deepEqual(structuredClone(resolved.records), resolved.records);
  assert.equal(JSON.stringify(staged.records), before);
  assert.equal(JSON.stringify([...staged.sourceParts]), partsBefore);
  const invalid = structuredClone(prepared);
  invalid.owners[0].sourceFingerprint = 'sha256:' + '0'.repeat(64);
  await assert.rejects(resolver.resolve({ reconstruction: staged, metadata: invalid }), /fingerprint/);
  assert.equal(JSON.stringify(staged.records), before);
});

test('C9 complete interpreted and retained workflow assembles a shareable root without another source read', async () => {
  const { createSheetSourceReconstructor } = await import('../../../src/compiler/sheets/sheetSourceReconstructor');
  const { createRetainedMetadataResolver } = await import('../../../src/compiler/retained/retainedMetadataResolver');
  const { createSourceDigest } = await import('../../../src/compiler/normalization/sourceDigest');
  const { readClassPackReadModel, readEquipmentViewCatalog } = await import('../../../src/app/packReadModels');
  const sheetRoutes = ['spellcastingFocusItems', 'classGuides', 'classGuides.suggestedBuild', 'classGuides.classAdvancement',
    'classSheets', 'externalSectionSheets', 'sharedAdvancement', 'sharedAdvancement.options', 'sharedAdvancement.fixedBenefits'];
  const reader = createNormalizedMarkdownReader(driver);
  const rules = await createSourceRecordReconstructor(reader, driver, driver.parser.recordSets.map(r => r.key).filter(key => !sheetRoutes.includes(key))).reconstruct({
    sourceId, chunks: chunks(readFileSync(join(nativeTestRoot(), '.pack-build/native-pack/legacy', sourceId + '.md'), 'utf8'), 4096),
  });
  const sheetOwner = createSheetSourceReconstructor(reader, driver, sheetRoutes), sources = [];
  for (const source of driver.sources.filter(source => source.role === 'characterSheets')) sources.push(await sheetOwner.parse({
    sourceId: source.id, chunks: chunks(readFileSync(join(nativeTestRoot(), '.pack-build/native-pack/legacy', source.id + '.md'), 'utf8'), 4096),
  }));
  const associated = sheetOwner.associate({ rules, sources });
  const metadata = JSON.parse(readFileSync('tools/pack_metadata/srd-interpreted.json', 'utf8'));
  assert.equal(metadata.records.length, 544);
  const merged = createInterpretedMetadataMerger(driver).merge({ reconstruction: associated.reconstruction, metadata });
  const retained = await createRetainedMetadataResolver(driver, createSourceDigest(),
    JSON.parse(readFileSync('tools/pack_metadata/retained-release-inventory.json', 'utf8'))).resolve({
    reconstruction: merged, metadata: JSON.parse(readFileSync('tools/pack_metadata/retained-prepared.json', 'utf8')),
  });
  const before = JSON.stringify(retained.records), factsBefore = JSON.stringify(associated.facts);
  const indexOnly = createSheetSourceReconstructor({ async *read() { throw Error('Index-only resolution must not read sources'); } }, driver, sheetRoutes);
  const resolved = indexOnly.resolveDeferredEquipment({ reconstruction: retained, sources, facts: associated.facts });
  assert.equal(resolved.reconstruction.records.length, 1074);
  assert.equal(resolved.facts.deferredEquipment.length, 0);
  assert.deepEqual(resolved.facts.conditionalCarriers, associated.facts.conditionalCarriers);
  const pack = Object.fromEntries([...new Set(resolved.reconstruction.records.map(r => r.collection))]
    .map(collection => [collection, resolved.reconstruction.records.filter(r => r.collection === collection).map(r => r.record)]));
  const brawler = readClassPackReadModel(pack).classes.find(cls => cls.id === 'brawler');
  assert.equal(brawler.baseValues['class.combo_die_size'], 4);
  assert.equal(brawler.advancementOptions.length, 3);
  assert.equal(brawler.features.find(feature => feature.id === 'brawler-i-am-the-weapon').equipmentGrants[0].equipmentId, 'brawlers-strike');
  const strike = readEquipmentViewCatalog(pack).primaryWeapons.find(weapon => weapon.id === 'brawlers-strike');
  assert.deepEqual(strike.attackTrait, { kind: 'any' });
  assert.deepEqual(strike.damage, { terms: [{ die: 'd8', dicePerProficiency: 1 }, { die: 'd6', dicePerProficiency: 1 }], modifier: 0, type: 'physical' });
  assert.equal(JSON.stringify(retained.records), before); assert.equal(JSON.stringify(associated.facts), factsBefore);
  assert.deepEqual(structuredClone(resolved.reconstruction.records), resolved.reconstruction.records);
  const { createPackModelAssembler } = await import('../../../src/compiler/assembly/packModelAssembler');
  const model = createPackModelAssembler(driver).assemble({ reconstruction: resolved.reconstruction, sheetFacts: resolved.facts,
    meta: { id: 'daggerheart-core', name: 'DaggerHeart Core', version: '2.0.0',
      description: 'Daggerheart rules and character options compiled from the pinned SRD and character guides.',
      compatibility: { minAppVersion: '0.1.0' } } });
  assert.deepEqual(structuredClone(model), model);
  assert.deepEqual(JSON.parse(JSON.stringify(model)), model);
  assert.equal(Object.values(model).filter(Array.isArray).reduce((count, records) => count + records.length, 0), 1074);
  for (const id of ['bard', 'wizard']) {
    const owner = model.classes.find(owner => owner.id === id)!;
    assert.deepEqual(owner.startingInventory.guidance, resolved.facts.conditionalCarriers.filter(fact => fact.classId === id).map(fact => fact.text));
    const source = resolved.reconstruction.records.find(row => row.collection === 'classes' && row.record.id === id)!;
    assert.equal(Object.hasOwn(source.record.startingInventory, 'guidance'), false);
  }
  assert.equal(Object.hasOwn(model, 'sourceParts'), false);
  assert.equal(JSON.stringify(retained.records), before);
});
