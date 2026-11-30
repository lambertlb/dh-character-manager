import { createHash } from 'node:crypto';
import {readFileSync} from 'node:fs';
import {reviewedSheetRules} from './sheetRuleFixtures';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createSheetSourceReconstructor as createSheetOwner} from '../../../src/compiler/sheets/sheetSourceReconstructor';
import {driver,syntheticAdvancementText} from './reconstructionFixtures';
import {sourcePartKey,reviewedIdentityMatches} from '../../../src/compiler/reconstruction/recordIdentity';
import type {NormalizedMarkdownReader,NormalizedSourceBlock} from '../../../src/compiler/contracts/source';
function createSheetSourceReconstructor(reader:any,configured:any,routes:any,options?:any){return configured.schemaVersion===3?createSheetOwner(reader,configured,routes,{...options,reviewedIdentityMatcher:originalIdentityMatcher}):createSheetOwner(reader,configured,routes);}
const originalIdentityMatcher={matches:(entry:any,route:string,parent:string,text:string)=>entry.recordSet===route&&entry.parentName.toLowerCase()===parent.toLowerCase()&&driver.identity.reviewedIds.some(row=>row.id===entry.id&&reviewedIdentityMatches(row,route,parent,text,'clause'))};
const sources=driver.sources.filter(s=>s.role==='characterSheets').map(s=>s.id);
const sheetRoutes=['spellcastingFocusItems','classGuides','classGuides.suggestedBuild','classGuides.classAdvancement','classSheets','externalSectionSheets','sharedAdvancement','sharedAdvancement.options','sharedAdvancement.fixedBenefits'];
const b=(kind:string,text='',level=4)=>({kind,text,level,line:1,sourceId:sources[0]})as NormalizedSourceBlock;
const h=(text:string,level=4)=>b('heading',text,level),p=(text:string)=>b('paragraph',text),li=(text:string)=>({...b('list-item',text),marker:'-',depth:0});
const optionTexts=(tier:number)=>['trait-bonus','hit-point-slot','stress-slot','experience-bonus','domain-card','evasion-bonus',...(tier===2?[]:['subclass-upgrade','proficiency-increase','multiclass']),'level-update-and-domain-card'].map(syntheticAdvancementText);
const tiers=[2,3,4].flatMap(tier=>[h(`Tier ${tier}: LEVELS ${tier===2?'2-4':tier===3?'5-7':'8-10'}`),p(`At level ${tier===2?2:tier===3?5:8}, use an original fixture tier benefit.`),p(tier===2?'Choose two options from the list below: original fixture choices.':'Choose two options from the list below: original choices or the previous tier.'),...optionTexts(tier).map(li)]);
const guide=[h('NEWCLASS',2),p('Character guide'),p('As a newclass, you have a complete source description.'),h('SUGGESTED TRAITS'),p('+2 Agility, -1 Strength, +1 Finesse, 0 Instinct, 0 Presence, +1 Knowledge'),h('SUGGESTED PRIMARY WEAPON'),p('New Sword - Finesse Melee - d8 phy - One-Handed'),h('SUGGESTED ARMOR'),p('New Armor - Thresholds 5/11 - Score 3'),h('INVENTORY'),h('TAKE:',5),p('a torch, 50 feet of rope, basic supplies, and a handful of gold'),h('THEN CHOOSE BETWEEN:',5),p('a Minor Health Potion OR a Minor Stamina Potion'),h('AND EITHER:',5),p('a book OR a key'),...tiers];
function fakeReader(blocks:readonly NormalizedSourceBlock[]):NormalizedMarkdownReader{return{async *read(input){let line=1;yield {kind:'header',sourceId:input.sourceId,line:line++,role:'characterSheets',rulesVersion:driver.rulesVersion,pdfSha256:input.binding?.pdfSha256??'x'};for(const block of blocks)yield{...block,sourceId:input.sourceId,line:line++};yield{kind:'complete',sourceId:input.sourceId,line,pageCount:1};}};}
const factory=(blocks=guide,d=driver,rs=sheetRoutes)=>createSheetSourceReconstructor(fakeReader(blocks),d,rs);
const parse=(blocks=guide,id=sources[0],d=driver)=>factory(blocks,d).parse({sourceId:id,chunks:(async function*(){})()});
function rules(){return{requestedRoutes:driver.parser.recordSets.map(r=>r.key).filter(k=>!sheetRoutes.includes(k)),records:[{collection:'classes',record:{id:'newclass',name:'Newclass',domainIds:['arcana','blade'],classItemChoices:['a-book','a-key'],hopeFeature:{name:'Hope Gift',text:'Source Hope.'},classFeatureIds:['newclass-feature'],subclassIds:[],startingEvasion:10,startingHpSlots:6,overviewText:'Overview.',startingInventory:{take:[{kind:'item',itemId:'torch',quantity:1},{kind:'item',itemId:'rope-50-feet',quantity:1},{kind:'item',itemId:'basic-supplies',quantity:1},{kind:'gold',handfuls:1}],choices:[{id:'starter-potion',choose:1,options:[{kind:'item',itemId:'minor-health-potion',quantity:1},{kind:'item',itemId:'minor-stamina-potion',quantity:1}]},{id:'newclass-class-item',choose:1,options:[{kind:'item',itemId:'a-book',quantity:1},{kind:'item',itemId:'a-key',quantity:1}]}]}}},...['agility','strength','finesse','instinct','presence','knowledge'].map(id=>({collection:'traits',record:{id,name:id,description:'',quickUse:''}})),{collection:'weapons',record:{id:'new-sword',name:'New Sword',slot:'primary',tier:1,range:'melee',attackTrait:{kind:'fixed',traitId:'finesse'},burden:'one-handed',damage:{terms:[{die:'d8',dicePerProficiency:1}],modifier:0,type:'physical'},features:[]}},{collection:'armors',record:{id:'new-armor',name:'New Armor',tier:1,baseThresholds:{minor:0,major:5,severe:11},armorScore:3,armorSlots:3,features:[]}},...['torch','rope-50-feet','basic-supplies','minor-health-potion','minor-stamina-potion','a-book','a-key'].map(id=>({collection:'items',record:{id,name:id}}))],sourceParts:new Map([[sourcePartKey({sourceId:driver.parser.rulesSourceId,recordSet:'characterCreationStartingEquipment',parentIds:[],localId:'rules::step-5'}),{name:'Step 5',text:'If applicable, whichever class-specific item you selected to carry your spells'}]])};}
async function associated(blocks=guide,d=driver){const source=await parse(blocks,sources[0],d);const generic=await parse([h('DAGGERHEART',2),h('CHARACTER SHEET')],sources[1],d);return factory(blocks,d).associate({rules:rules(),sources:[generic,source]});}
test('C6 parse decodes source fields/tiers once into readonly facts with actual line spans and no physical pages',async()=>{const out=await parse();assert.equal(out.sections.length,1);const section=out.sections[0];assert.equal(section.role,'classGuide');assert.equal(section.detectedName,'NEWCLASS');assert.equal(section.tiers.length,3);assert.equal(section.tiers[0].options.length,7);assert.ok(section.span.startLine<section.span.endLineExclusive);assert.equal(Reflect.has(section.span,'page'),false);assert.ok(Object.isFrozen(out));assert.deepEqual(structuredClone(out),out);});
test('C6 association enriches only guide fields, preserves prior source records and common advancement identities',async()=>{const out=await associated();const cls=out.reconstruction.records.find(r=>r.collection==='classes').record;assert.equal(cls.description,'As a newclass, you have a complete source description.');assert.equal(cls.suggestedTraits.agility,2);assert.deepEqual(cls.suggestedLoadout,{primaryWeaponId:'new-sword',armorId:'new-armor'});assert.equal(cls.startingEvasion,10);assert.equal(out.facts.classGuides.length,1);assert.equal(out.facts.tierContributors.length,3);assert.equal(out.reconstruction.advancement.tiers[0].choice.options[0].id,'trait-bonus');assert.equal(out.reconstruction.advancement.tiers[0].choice.options[0].kind,undefined);assert.equal(out.reconstruction.advancement.tiers[2].fixedBenefits.benefits.length,1);assert.deepEqual(structuredClone(out.reconstruction.records),out.reconstruction.records);});
test('C6 factory/source/dependency/incomplete/error boundaries reject through public owner',async()=>{assert.throws(()=>factory(guide,driver,sheetRoutes.slice(1)),/route|depend|scope/i);await assert.rejects(parse(guide,driver.parser.rulesSourceId),/source/i);await assert.rejects(createSheetSourceReconstructor({async *read(){throw Error('upstream');}},driver,sheetRoutes).parse({sourceId:sources[0],chunks:(async function*(){})()}),/upstream/);await assert.rejects(createSheetSourceReconstructor({async *read(){yield h('NEWCLASS',2);}},driver,sheetRoutes).parse({sourceId:sources[0],chunks:(async function*(){})()}),/complete/i);});
test('C6 association rejects missing/duplicate guides/sources and ambiguous or conflicting equipment',async()=>{const a=await parse(),g=await parse([h('DAGGERHEART',2),h('CHARACTER SHEET')],sources[1]);for(const list of [[a],[a,a],[a,{...a,sourceId:sources[1]}]])assert.throws(()=>factory().associate({rules:rules(),sources:list}),/source|guide|duplicate/i);await assert.rejects(associated(guide.map(b=>b.kind==='paragraph'&&b.text.startsWith('New Sword')?p('Absent Sword - Finesse Melee - d8 phy - One-Handed'):b)),/weapon|equipment|reference/i);await assert.rejects(associated(guide.map(b=>b.kind==='paragraph'&&b.text.startsWith('New Sword')?p('New Sword - Finesse Close - d8 phy - One-Handed'):b)),/range|stat|conflict/i);const r=rules();r.records.push(structuredClone(r.records.find(x=>x.collection==='weapons')));assert.throws(()=>factory().associate({rules:r,sources:[a,g]}),/ambiguous|duplicate/i);});
test('C6 exact reviewed advancement clause identity rejects missing/ambiguous/new meanings instead of heuristic fallback',async()=>{const d={...driver,identity:{...driver.identity,reviewedIds:driver.identity.reviewedIds.filter(r=>!(r.recordSet==='sharedAdvancement.options'&&r.parentName==='Tier 2'&&r.id==='trait-bonus'))}};await assert.rejects(associated(guide,d),/identity|review|clause/i);await assert.rejects(associated(guide.map(b=>b.kind==='list-item'&&b.text===syntheticAdvancementText('hit-point-slot')?li('An invented invalid fixture improvement.'):b)),/identity|review|clause/i);});
test('C6 associate is an immutable no-op after semantic merge and retains focus flags/advancement kinds',async()=>{const blocks=guide.flatMap(b=>b.kind==='heading'&&b.text==='Tier 2: LEVELS 2-4'?[h('THEN DECIDE WHAT YOU CARRY'),h('YOUR SPELLS IN:',5),p('a book, tokens, etc.'),b]:[b]);const first=await associated(blocks);const r=structuredClone({...first.reconstruction,sourceParts:undefined});r.sourceParts=first.reconstruction.sourceParts;const item=r.records.find(x=>x.collection==='items'&&x.record.id==='newclass-spellcasting-focus').record;Object.assign(item,{itemType:'spellcasting-focus',text:'Reviewed description.',starter:true,carriesSpells:true});r.advancement.tiers[0].choice.chooseCount=2;r.advancement.tiers[0].choice.allowPreviousTierOptions=false;r.advancement.tiers[0].choice.options[0].kind='trait-bonus';const parsed=[await parse(blocks),await parse([h('DAGGERHEART',2),h('CHARACTER SHEET')],sources[1])];const before=structuredClone(r.records);const out=factory(blocks).associate({rules:r,sources:parsed});assert.deepEqual(out.reconstruction.records,before);assert.deepEqual(out.reconstruction.advancement,r.advancement);assert.deepEqual(r.records,before);assert.equal(out.facts.conditionalCarriers[0].selection,'playerChoice');assert.equal(out.facts.conditionalCarriers[0].itemId,'newclass-spellcasting-focus');});

test('C6 factory rejects changed driver route grammar, ownership and cue declarations',()=>{for(const [key,field,value] of [['spellcastingFocusItems','startMarker','OTHER'],['spellcastingFocusItems','endMarker','OTHER'],['sharedAdvancement','checklistMarker','OTHER'],['sharedAdvancement.options','tierMarkers',['Tier 9']],['classGuides','locator','other'],['classSheets','emits','classes'],['classGuides.suggestedBuild','parent','classes'],['classGuides.classAdvancement','idRule','nameSlug']]){const d=structuredClone(driver);Object.assign(d.parser.recordSets.find(r=>r.key===key),{[field]:value});assert.throws(()=>factory(guide,d),/driver|route|cue|configuration/i);}});
test('C6 composed tier source spans include heading and worksheet semantic fields require their header context',async()=>{const changed=guide.flatMap(b=>b.kind==='list-item'&&b.text.startsWith('Multiclass:')?[h('Multiclass:',5),p(b.text.slice('Multiclass: '.length))]:[b]);const parsed=await parse(changed);const option=parsed.sections[0].tiers[1].options.find(o=>o.text.startsWith('Multiclass:'));assert.equal(option.span.startLine,changed.findIndex(b=>b.kind==='heading'&&b.text==='Multiclass:')+2);const sheet=await parse([h('NEWCLASS',2),p('heritage'),p('arcana & blade'),p('evasion'),p('armor'),p('Start at 10'),h('DAMAGE & HEALTH'),p('Start at 90'),p('arcana & dread')]);const fields=sheet.sections[0].fields;assert.deepEqual(fields.map(f=>f.value.kind),['domains','startingEvasion']);assert.equal(fields[1].value.value,10);});
test('C6 contextual named worksheet rules compare complete source bodies against their owning class',async()=>{const source=await parse(),generic=await parse([h('DAGGERHEART',2),h('CHARACTER SHEET')],sources[1]);const sheet=[h('NEWCLASS',2),p('heritage'),p('arcana & blade'),p('evasion'),p('Start at 10'),h('DAMAGE & HEALTH'),h('STRESS'),p('hope'),p('Spend a Hope to use an experience or help an ally.'),h('Hope Gift:',5),p('Source Hope.'),p('experience'),p('gold'),p('class feature'),h('Source Feature'),p('Complete feature.'),p('pronouns')];const ws=await parse(sheet);assert.deepEqual(ws.sections[0].fields.filter(f=>f.value.kind==='namedRule').map(f=>f.value),[{kind:'namedRule',name:'Hope Gift',text:'Source Hope.'},{kind:'namedRule',name:'Source Feature',text:'Complete feature.'}]);const r=rules();r.records.push({collection:'domains',record:{id:'arcana',name:'Arcana',description:'',classIds:['newclass']}},{collection:'domains',record:{id:'blade',name:'Blade',description:'',classIds:['newclass']}},{collection:'classFeatures',record:{id:'newclass-feature',classId:'newclass',name:'Source Feature',text:'Complete feature.'}});const input={rules:r,sources:[{...source,sections:[ws.sections[0],...source.sections]},generic]};assert.doesNotThrow(()=>factory().associate(input));for(const text of ['Incorrect Hope.','Complete feature. Extra.']){const changed=structuredClone(input);const fields=changed.sources[0].sections[0].fields;fields.find(f=>f.value.kind==='namedRule').value.text=text;assert.throws(()=>factory().associate(changed),/rule|conflict/i);}const duplicate=structuredClone(input);duplicate.sources[0].sections[0].fields.push(duplicate.sources[0].sections[0].fields.find(f=>f.value.kind==='namedRule'));assert.throws(()=>factory().associate(duplicate),/duplicate/i);});
test('C6 nested rule headings remain in the named owner and blank worksheet fields remain furniture',async()=>{const out=await parse([h('NEWCLASS',2),p('class feature'),h('Source Feature'),p('Lead rule.'),h('While active, you gain these benefits:',5),li('Benefit one.'),h("PATRON'S NAME"),h('SPHERE OF INFLUENCE'),h('Other Feature'),p('Second rule.'),p('pronouns')]);assert.deepEqual(out.sections[0].fields.filter(f=>f.value.kind==='namedRule').map(f=>f.value),[{kind:'namedRule',name:'Source Feature',text:'Lead rule. While active, you gain these benefits: • Benefit one.'},{kind:'namedRule',name:'Other Feature',text:'Second rule.'}]);});
test('C6 named rules preserve table cells and exclude contextual display tracks/terminal field furniture',async()=>{const out=await parse([h('NEWCLASS',2),p('class feature'),h('First Rule'),p('Source body.'),p('d4'),p('d6'),p('d8 d10'),h('Second Rule'),p('Tier information pronouns'),h('Third Rule'),p('Chart follows.'),{kind:'table-header',columns:['Roll','Effect'],sourceId:sources[0],line:1},{kind:'table-row',cells:['1-3','First result.'],sourceId:sources[0],line:1},p('pronouns')]);const rows=out.sections[0].fields.filter(f=>f.value.kind==='namedRule');assert.deepEqual(rows.map(f=>f.value.text),['Source body.','Tier information','Chart follows. Roll Effect 1-3 First result.']);assert.match(out.sections[0].text,/d8 d10/u);assert.match(out.sections[0].text,/pronouns/u);});

for(const example of reviewedSheetRules)test('C6 reviewed worksheet variant '+example.ownerId+' preserves both bodies and rejects changed mechanics',async()=>{
 const r=rules(),cls=r.records.find(e=>e.collection==='classes').record;const className=example.classId[0].toUpperCase()+example.classId.slice(1);cls.id=example.classId;cls.name=className;cls.startingInventory.choices[1].id=cls.id+'-class-item';
 if(example.ownerId.endsWith('::hopeFeature'))cls.hopeFeature={name:example.name,text:example.srd};else r.records.push({collection:'classFeatures',record:{id:example.ownerId,classId:cls.id,name:example.name,text:example.srd}});
 const guideBlocks=guide.map(b=>b.kind==='heading'&&b.text==='NEWCLASS'?h(className,2):b.kind==='paragraph'&&b.text.startsWith('As a newclass,')?p('As a '+className.toLowerCase()+', you have a complete source description.'):b);
 const own=await parse(guideBlocks,example.sourceId);const worksheet=await parse([h(className,2),p('class feature'),h(example.name),p(example.sheet),p('pronouns')],example.sourceId);const other=await parse([h('DAGGERHEART',2),h('CHARACTER SHEET')],sources.find(s=>s!==example.sourceId));
 const input={rules:r,sources:[{...own,sections:[worksheet.sections[0],...own.sections]},other]};assert.doesNotThrow(()=>factory().associate(input));assert.equal(input.sources[0].sections[0].fields[0].value.text,example.sheet);
 if(['guardian-unstoppable','warlock-favor'].includes(example.ownerId)){const structural=structuredClone(input);const canonical=structural.rules.records.find(r=>r.collection==='classFeatures'&&r.record.id===example.ownerId).record;canonical.text=example.ownerId==='guardian-unstoppable'?example.srd.split(' Tip:')[0]+' Tip: An illustrative example.':example.srd.split(' SPHERE OF INFLUENCE EXAMPLES')[0]+' SPHERE OF INFLUENCE EXAMPLES An illustrative example.';assert.doesNotThrow(()=>factory().associate(structural));const marker=example.ownerId==='guardian-unstoppable'?' Tip:':' SPHERE OF INFLUENCE EXAMPLES';for(const bad of [example.srd.replace(marker,' MALFORMED:'),example.srd.slice(0,example.srd.indexOf(marker))+marker,example.srd+marker+' duplicate']){const invalid=structuredClone(input);invalid.rules.records.find(r=>r.collection==='classFeatures'&&r.record.id===example.ownerId).record.text=bad;assert.throws(()=>factory().associate(invalid),/rule|terminal|section/i);}}

 const changed=structuredClone(input);changed.sources[0].sections[0].fields[0].value.text+=' Gain 99 Hope.';assert.throws(()=>factory().associate(changed),/rule|conflict|legend/i);
});
test('C6 factory rejects extra ignored source/marker declarations on selected routes',()=>{for(const [key,field,value]of [['classGuides.suggestedBuild','source','rules'],['classSheets','marker','unconsumed']]){const d=structuredClone(driver);Object.assign(d.parser.recordSets.find(r=>r.key===key),{[field]:value});assert.throws(()=>factory(guide,d),/driver|route/i);}});
test('C6 parse rejects malformed selected source fields and preserves upstream abort failure',async()=>{for(const [before,after]of [['+2 Agility, -1 Strength, +1 Finesse, 0 Instinct, 0 Presence, +1 Knowledge','+2 Agility, -1 Strength'],['New Armor - Thresholds 5/11 - Score 3','New Armor - mystery'],['New Sword - Finesse Melee - d8 phy - One-Handed','New Sword - Unknown Melee - d8 phy - One-Handed']])await assert.rejects(parse(guide.map(b=>b.kind==='paragraph'&&b.text===before?p(after):b)));const abort=new Error('cancelled source');await assert.rejects(createSheetSourceReconstructor({async *read(){yield h('NEWCLASS',2);throw abort;}},driver,sheetRoutes).parse({sourceId:sources[0],chunks:(async function*(){})()}),e=>e===abort);});
test('C6 collection-scoped IDs remain legal and pending Brawler suggestion resolves by index-only reassociation',async()=>{const r=rules(),cls=r.records.find(e=>e.collection==='classes').record;cls.id='brawler';cls.name='Brawler';cls.startingInventory.choices[1].id='brawler-class-item';r.records=r.records.filter(e=>e.collection!=='weapons');r.records.push({collection:'domains',record:{id:'brawler',name:'Independent Domain',description:'',classIds:[]}});const blocks=guide.map(b=>b.kind==='heading'&&b.text==='NEWCLASS'?h('BRAWLER',2):b.kind==='paragraph'&&b.text.startsWith('As a newclass,')?p('As a brawler, you have a complete source description.'):b.kind==='paragraph'&&b.text.startsWith('New Sword')?p("Brawler's Strike - Finesse Melee - d8 phy - One-Handed"):b);const sourcesParsed=[await parse(blocks),await parse([h('DAGGERHEART',2),h('CHARACTER SHEET')],sources[1])];const first=factory().associate({rules:r,sources:sourcesParsed});assert.equal(first.facts.deferredEquipment.length,1);assert.equal(first.reconstruction.records.find(e=>e.collection==='classes').record.suggestedLoadout,undefined);const enriched=structuredClone(first.reconstruction);enriched.records.push({...rules().records.find(e=>e.collection==='weapons'),record:{...rules().records.find(e=>e.collection==='weapons').record,id:'brawler-strike',name:"Brawler's Strike"}});const second=factory().associate({rules:enriched,sources:sourcesParsed});assert.equal(second.facts.deferredEquipment.length,0);assert.deepEqual(second.reconstruction.records.find(e=>e.collection==='classes').record.suggestedLoadout,{primaryWeaponId:'brawler-strike',armorId:'new-armor'});});
test('C6 guide fields reject duplicate suppliers and focus examples require the declared carrier panel',async()=>{await assert.rejects(parse(guide.flatMap(b=>b.kind==='heading'&&b.text==='INVENTORY'?[h('SUGGESTED TRAITS'),p('+2 Agility, -1 Strength, +1 Finesse, 0 Instinct, 0 Presence, +1 Knowledge'),b]:[b])),/duplicate|field/i);const parsed=await parse(guide.flatMap(b=>b.kind==='heading'&&b.text==='Tier 2: LEVELS 2-4'?[h('YOUR SPELLS IN:',5),p('Unselected examples.'),b]:[b]));assert.equal(parsed.sections[0].fields.some(f=>f.value.kind==='spellCarrierExamples'),false);});
test('C6 class-tier exceptions use exact owner-bound reviewed identity and captured text without executable fields',async()=>{const clause='A source-specific advancement clause.';const blocks=guide.flatMap(b=>b.kind==='heading'&&b.text==='Tier 3: LEVELS 5-7'?[li(clause),b]:[b]);const d=structuredClone(driver);d.identity.reviewedIds.push({recordSet:'classGuides.classAdvancement',parentName:'Newclass / Tier 2',name:clause,id:'newclass-tier-2-reviewed'});const result=await associated(blocks,d);assert.equal(result.facts.classAdvancementRows[0].id,'newclass-tier-2-reviewed');assert.equal(result.reconstruction.sourceParts.get(sourcePartKey({sourceId:sources[0],recordSet:'classGuides.classAdvancement',parentIds:['newclass','tier:2'],localId:'newclass-tier-2-reviewed'})).text,clause);assert.equal(result.reconstruction.records.find(r=>r.collection==='classes').record.advancementOptions,undefined);const wrong=structuredClone(d);wrong.identity.reviewedIds.at(-1).parentName='Otherclass / Tier 2';await assert.rejects(associated(blocks,wrong),/identity|clause/i);});
test('C6 missing rules dependencies and conflicting prior guide/advancement values reject without writes',async()=>{const source=await parse(),generic=await parse([h('DAGGERHEART',2),h('CHARACTER SHEET')],sources[1]);const r=rules();r.requestedRoutes=[];assert.throws(()=>factory().associate({rules:r,sources:[source,generic]}),/depend/i);const first=await associated();for(const edit of [(r:any)=>r.records.find(x=>x.collection==='classes').record.description='Wrong summary',(r:any)=>r.advancement.tiers[0].choice.options[0].text='Wrong clause']){const bad=structuredClone(first.reconstruction);edit(bad);const snapshot=structuredClone(bad);assert.throws(()=>factory().associate({rules:bad,sources:[source,generic]}),/conflict/i);assert.deepEqual(bad,snapshot);}});
test('C6 parse consumes injected reader once and propagates its closure without starting other sources',async()=>{let calls=0,closed=false;const reader:NormalizedMarkdownReader={async *read(input){calls++;try{yield*fakeReader(guide).read(input);}finally{closed=true;}}};const out=await createSheetSourceReconstructor(reader,driver,sheetRoutes).parse({sourceId:sources[0],chunks:(async function*(){})()});assert.equal(calls,1);assert.equal(closed,true);assert.equal(out.sourceId,sources[0]);});
test('C6 repeated Evasion/domain and equipment-stat mismatches reject through typed association',async()=>{const guideSource=await parse(),generic=await parse([h('DAGGERHEART',2),h('CHARACTER SHEET')],sources[1]);for(const field of [{label:'startingEvasion',text:'Start at 9',value:{kind:'startingEvasion',value:9}},{label:'domains',text:'Arcana & Dread',value:{kind:'domains',names:['Arcana','Dread']}}]){const r=rules();r.records.push({collection:'domains',record:{id:'arcana',name:'Arcana',description:'',classIds:[]}},{collection:'domains',record:{id:'dread',name:'Dread',description:'',classIds:[]}});const worksheet={role:'worksheet',detectedName:'NEWCLASS',text:field.text,span:guideSource.sections[0].span,fields:[{...field,span:guideSource.sections[0].span}]};assert.throws(()=>factory().associate({rules:r,sources:[{...guideSource,sections:[worksheet,...guideSource.sections]},generic]}),/conflict/i);}for(const edit of [(r:any)=>r.records.find(e=>e.collection==='weapons').record.damage.terms[0].die='d6',(r:any)=>r.records.find(e=>e.collection==='armors').record.armorScore=2]){const r=rules();edit(r);assert.throws(()=>factory().associate({rules:r,sources:[guideSource,generic]}),/conflict/i);}});

function deferredFixture() {
  const r = rules();
  const span = { sourceId: sources[0], heading: 'NEWCLASS', startLine: 1, endLineExclusive: 20 };
  const weapon = r.records.find(entry => entry.collection === 'weapons');
  weapon.record.attackTrait = { kind: 'any' }; delete weapon.record.burden; delete weapon.record.tier;
  r.records[0].record.baseValues = { 'class.combo_die_size': 4 };
  r.advancement = { tiers: [{ tier: 2, preserved: true }] };
  const fields = [
    { label: 'Weapon', text: 'Source weapon', span, value: { kind: 'suggestedWeapon', slot: 'primaryWeaponId', sourceName: 'New Sword', attackTrait: { kind: 'fixed', traitId: 'finesse' }, range: 'melee', damage: structuredClone(weapon.record.damage) } },
    { label: 'Armor', text: 'Source armor', span, value: { kind: 'suggestedArmor', sourceName: 'New Armor', thresholds: { major: 5, severe: 11 }, armorScore: 3 } },
  ];
  const facts = { classGuides: [{ classId: 'newclass', description: 'Guide source.', span }], associations: [{ role: 'classGuide', classId: 'newclass', span }],
    sectionChecks: [], classAdvancementRows: [], deferredEquipment: [{ classId: 'newclass', slot: 'primaryWeaponId', sourceName: 'New Sword', reason: 'pendingCanonicalWeapon', span }], conditionalCarriers: [], tierContributors: [] };
  const sourceFacts = sources.map(sourceId => ({ sourceId, sections: sourceId === sources[0] ? [{ role: 'classGuide', detectedName: 'NEWCLASS', text: 'Whole source unchanged.', fields, tiers: [], span }] : [] }));
  let reads = 0;
  const owner = createSheetSourceReconstructor({ async *read() { reads++; throw Error('Must not parse'); } }, driver, sheetRoutes);
  return { owner, r, facts, sourceFacts, fields, get reads() { return reads; } };
}

test('C8D deferred equipment resolves the whole loadout by indexes, preserves metadata and is repeatable no-op', () => {
  const f = deferredFixture(), before = structuredClone(f.r.records), factsBefore = structuredClone(f.facts);
  const out = f.owner.resolveDeferredEquipment({ reconstruction: f.r, sources: f.sourceFacts, facts: f.facts });
  assert.deepEqual(out.reconstruction.records[0].record.suggestedLoadout, { primaryWeaponId: 'new-sword', armorId: 'new-armor' });
  assert.deepEqual(out.facts.classGuides[0].suggestedLoadout, out.reconstruction.records[0].record.suggestedLoadout);
  assert.deepEqual(out.reconstruction.records[0].record.baseValues, { 'class.combo_die_size': 4 });
  assert.deepEqual(out.reconstruction.advancement, f.r.advancement); assert.equal(out.reconstruction.sourceParts, f.r.sourceParts);
  assert.equal(out.facts.deferredEquipment.length, 0); assert.equal(f.reads, 0);
  assert.deepEqual(f.owner.resolveDeferredEquipment({ reconstruction: out.reconstruction, sources: f.sourceFacts, facts: out.facts }), out);
  assert.deepEqual(f.r.records, before); assert.deepEqual(f.facts, factsBefore);
});
for (const mutation of ['missingWeapon', 'missingArmor', 'fixedMismatch', 'unknownTrait', 'wrongDamage', 'duplicateSlot', 'wrongSource', 'wrongName', 'missingGuide', 'conflictingLoadout']) {
  test('C8D deferred resolution rejects ' + mutation + ' without publication or reading', () => {
    const f = deferredFixture();
    if (mutation === 'missingWeapon') f.r.records = f.r.records.filter(entry => entry.collection !== 'weapons');
    if (mutation === 'missingArmor') f.r.records = f.r.records.filter(entry => entry.collection !== 'armors');
    if (mutation === 'fixedMismatch') f.r.records.find(entry => entry.collection === 'weapons').record.attackTrait = { kind: 'fixed', traitId: 'agility' };
    if (mutation === 'unknownTrait') f.fields[0].value.attackTrait.traitId = 'unknown';
    if (mutation === 'wrongDamage') f.fields[0].value.damage.modifier = 10;
    if (mutation === 'duplicateSlot') f.facts.deferredEquipment.push(structuredClone(f.facts.deferredEquipment[0]));
    if (mutation === 'wrongSource') f.facts.deferredEquipment[0].span = { ...f.facts.deferredEquipment[0].span, sourceId: 'wrong' };
    if (mutation === 'wrongName') f.facts.deferredEquipment[0].sourceName = 'Other';
    if (mutation === 'missingGuide') f.facts.classGuides = [];
    if (mutation === 'conflictingLoadout') f.r.records[0].record.suggestedLoadout = { primaryWeaponId: 'other' };
    const before = structuredClone(f.r.records);
    assert.throws(() => f.owner.resolveDeferredEquipment({ reconstruction: f.r, sources: f.sourceFacts, facts: f.facts }));
    assert.deepEqual(f.r.records, before); assert.equal(f.reads, 0);
  });
}

test('C8D deferred success isolates immutable output without freezing caller records or fact children', () => {
  const f = deferredFixture();
  const out = f.owner.resolveDeferredEquipment({ reconstruction: f.r, sources: f.sourceFacts, facts: f.facts });
  assert.equal(Object.isFrozen(f.r.records[0].record), false);
  assert.equal(Object.isFrozen(f.r.records.find(entry => entry.collection === 'traits').record), false);
  assert.equal(Object.isFrozen(f.facts.associations[0]), false);
  assert.equal(Object.isFrozen(f.r.advancement), false);
  assert.equal(Object.isFrozen(f.r.requestedRoutes), false);
  assert.equal(Object.isFrozen(f.r.sourceParts), false);
  assert.equal(Object.isFrozen(f.facts.conditionalCarriers), false);
  assert.equal(Object.isFrozen(out.reconstruction.records[0].record), true);
  f.r.records.find(entry => entry.collection === 'traits').record.name = 'Changed caller';
  assert.notEqual(out.reconstruction.records.find(entry => entry.collection === 'traits').record.name, 'Changed caller');
});
for (const property of ['classGuides', 'associations']) {
  test('C8D deferred resolution rejects same-class ' + property + ' with different span', () => {
    const f = deferredFixture();
    f.facts[property].unshift({ ...structuredClone(f.facts[property][0]), span: { ...f.facts[property][0].span, startLine: 999 } });
    assert.throws(() => f.owner.resolveDeferredEquipment({ reconstruction: f.r, sources: f.sourceFacts, facts: f.facts }), /ambiguous|duplicate/i);
  });
}

test('C8D pending facts may assert an already computed equal loadout without erasing other facts', () => {
  const f = deferredFixture();
  const expected = { primaryWeaponId: 'new-sword', armorId: 'new-armor' };
  f.r.records[0].record.suggestedLoadout = structuredClone(expected);
  f.facts.classGuides[0].suggestedLoadout = structuredClone(expected);
  const out = f.owner.resolveDeferredEquipment({ reconstruction: f.r, sources: f.sourceFacts, facts: f.facts });
  assert.deepEqual(out.reconstruction.records[0].record.suggestedLoadout, expected);
  assert.deepEqual(out.facts.deferredEquipment, []);
  assert.equal(f.reads, 0);
});

test('C3A2 source-free sheets associate runtime sources using actual class contributors', async () => {
  const format = JSON.parse(readFileSync('docs/compiler-format-profiles.json', 'utf8'));
  const owner = createSheetSourceReconstructor(fakeReader([...guide.slice(0,-tiers.length),h('THEN DECIDE WHAT YOU CARRY'),h('YOUR SPELLS IN:'),p('A book or a key.'),...tiers]), format, sheetRoutes);
  const parsed = await owner.parse({sourceId: 'runtime-sheet', binding: {sourceId: 'runtime-sheet', format: 'daggerheart-character-sheets-v2', pdfSha256: 'a'.repeat(64)}, chunks: (async function*(){})()});
  const input = rules();
  const selector = {sourceId:'runtime-rules',recordSet:'characterCreationStartingEquipment',parentIds:[],localId:'rules::step-5'};
  input.sourceParts = new Map([[sourcePartKey(selector), {name:'Step 5',text:'If applicable, whichever class-specific item you selected to carry your spells'}]]);
  const result = owner.associate({rules: input, sources: [parsed], contributors:[{target:{collection:'classes',parentIds:[],localId:'newclass'},sources:[selector]}]});
  assert.equal(result.facts.conditionalCarriers[0].conditionSource.sourceId, 'runtime-rules');
  assert.equal(result.facts.classGuides[0].classId, 'newclass');
  assert.throws(() => owner.associate({rules:input,sources:[parsed],contributors:[]}), /condition|contributor/i);
  const absent = {...selector,sourceId:'absent'};
  assert.throws(() => owner.associate({rules:input,sources:[parsed],contributors:[{target:{collection:'classes',parentIds:[],localId:'newclass'},sources:[absent]}]}), /source|condition/i);
  const second = {...selector,sourceId:'other-rules'};
  input.sourceParts.set(sourcePartKey(second), {name:'Step 5',text:'Different condition.'});
  assert.throws(() => owner.associate({rules:input,sources:[parsed],contributors:[{target:{collection:'classes',parentIds:[],localId:'newclass'},sources:[selector,second]}]}), /condition|conflict/i);
});

for(const issue of ['binding','role','complete','empty','aborted'] as const)test('C3A2 bound Sheet parsing rejects '+issue,async()=>{
 const format=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
 const binding={sourceId:'runtime',format:'daggerheart-character-sheets-v2' as const,pdfSha256:'a'.repeat(64)};
 const abort=new AbortController(),reason={cancel:'sheets'};let closed=false;
 const reader={async *read(input:any){try{
  if(issue==='aborted')abort.abort(reason);
  yield {kind:'header',sourceId:input.sourceId,line:1,role:issue==='role'?'rules':'characterSheets',rulesVersion:'2.0',pdfSha256:binding.pdfSha256};
  if(issue!=='empty')yield {kind:'heading',level:2,text:'CHARACTER SHEET',sourceId:input.sourceId,line:2};
  if(issue!=='complete')yield {kind:'complete',sourceId:input.sourceId,line:3,pageCount:1};
 }finally{closed=true;}}};
 const owner=createSheetSourceReconstructor(reader,format,sheetRoutes);
 const input={sourceId:'runtime',binding:issue==='binding'?{...binding,sourceId:'wrong'}:binding,signal:abort.signal,chunks:(async function*(){})()};
 await assert.rejects(owner.parse(input),e=>issue==='aborted'?e===reason:(e as any).code==='invalid-content');
 if(issue!=='binding')assert.equal(closed,true);
});

test('C3A2 duplicate equal guides validate both sources, coalesce facts stably and preserve captured parts',async()=>{
 const format=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
 const owner=createSheetSourceReconstructor(fakeReader(guide),format,sheetRoutes);
 const parse=(id:string)=>owner.parse({sourceId:id,binding:{sourceId:id,format:'daggerheart-character-sheets-v2',pdfSha256:'a'.repeat(64)},chunks:(async function*(){})()});
 const a=await parse('a'),z=await parse('z');
 const input={rules:rules(),sources:[z,a],contributors:[]};
 const result=owner.associate(input);
 assert.equal(result.facts.classGuides.length,1);assert.equal(result.facts.classGuides[0].span.sourceId,'a');
 assert.ok([...result.reconstruction.sourceParts.keys()].some(k=>k.includes('"sourceId":"z"')));
 assert.deepEqual(result,owner.associate({...input,sources:[a,z]}));
 const changed=structuredClone(z);changed.sections[0].fields[0].value.description='Conflicting description.';
 assert.throws(()=>owner.associate({...input,sources:[a,changed]}),/conflict/i);
});

test('C3A2 Sheet factory validates complete source-free route and cue policy',()=>{
 const format=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
 assert.throws(()=>createSheetSourceReconstructor(fakeReader([]),format,['bogus']),/route/i);
 format.profiles.find((p:any)=>p.role==='characterSheets').recordSets[0].startMarker='Wrong marker';
 assert.throws(()=>createSheetSourceReconstructor(fakeReader([]),format,sheetRoutes),/profile|grammar|driver/i);
});

test('C3A2 source-free association rejects historical copy exemptions and preserves private prior advancement',async()=>{
 const format=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
 const example=reviewedSheetRules[0],r=rules(),cls=r.records[0].record;
 cls.id=example.classId;cls.name='Druid';cls.hopeFeature={name:example.name,text:example.srd};cls.startingInventory.choices[1].id='druid-class-item';
 const span={sourceId:example.sourceId,heading:'Druid',startLine:1,endLineExclusive:5};
 const worksheet={role:'worksheet',detectedName:'Druid',text:example.sheet,span,fields:[{label:example.name,text:example.sheet,span,value:{kind:'namedRule',name:example.name,text:example.sheet}}]};
 const owner=createSheetSourceReconstructor(fakeReader(guide),format,sheetRoutes);
 assert.throws(()=>owner.associate({rules:r,sources:[{sourceId:example.sourceId,sections:[worksheet]}],contributors:[]}),/Conflicting named rule/);
 const parsed=await owner.parse({sourceId:'runtime',binding:{sourceId:'runtime',format:'daggerheart-character-sheets-v2',pdfSha256:'a'.repeat(64)},chunks:(async function*(){})()});
 const first=owner.associate({rules:rules(),sources:[parsed],contributors:[]});
 const original=rules();original.advancement=structuredClone(first.reconstruction.advancement);
 owner.associate({rules:original,sources:[parsed],contributors:[]});
 assert.equal(Object.isFrozen(original.advancement.tiers[0].choice.options),false);
});

test('C3A2 source-free deferred equipment uses actual runtime spans without source catalog or reparsing',()=>{
 const f=deferredFixture(),format=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
 const source=f.sourceFacts[0];source.sourceId='arbitrary-sheet';
 const span={...f.facts.deferredEquipment[0].span,sourceId:source.sourceId};
 source.sections[0].span=span;for(const field of source.sections[0].fields)field.span=span;
 f.facts.classGuides[0].span=span;f.facts.associations[0].span=span;f.facts.deferredEquipment[0].span=span;
 let reads=0;const owner=createSheetSourceReconstructor({async *read(){reads++;throw Error('No reparsing');}},format,sheetRoutes);
 const result=owner.resolveDeferredEquipment({reconstruction:f.r,sources:[source],facts:f.facts});
 assert.deepEqual(result.reconstruction.records[0].record.suggestedLoadout,{primaryWeaponId:'new-sword',armorId:'new-armor'});
 assert.equal(reads,0);assert.equal(result.reconstruction.sourceParts,f.r.sourceParts);
});

async function compatibleSheetFixture() {
  const { createHash } = await import('node:crypto');
  const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
  const hash = value => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(canonical(value))).digest('hex');
  const digest = { async sha256(bytes: Uint8Array) { return createHash('sha256').update(bytes).digest('hex'); } };
  const format = JSON.parse(readFileSync('docs/compiler-format-profiles.json', 'utf8'));
  const sourceId = 'runtime-sheet';
  const binding = { sourceId, format: 'daggerheart-character-sheets-v2', pdfSha256: 'b'.repeat(64) };
  const parsed = await createSheetSourceReconstructor(fakeReader(guide), format, sheetRoutes).parse({
    sourceId, binding, chunks: (async function* () {})(),
  });
  const span = { sourceId, heading: 'Newclass', startLine: 300, endLineExclusive: 310 };
  const text = 'Approved worksheet wording.';
  const worksheet = { role: 'worksheet', detectedName: 'Newclass', text, span,
    fields: [{ label: 'Hope Gift', text, span, value: { kind: 'namedRule', name: 'Hope Gift', text } }] };
  const context = JSON.parse(JSON.stringify(worksheet, (key, value) => key === 'span' ? undefined : value));
  const inputRules = rules();
  const selector = { sourceId: 'runtime-rules', recordSet: 'classes.hopeFeature', parentIds: ['newclass'], localId: 'hopeFeature' };
  inputRules.sourceParts.set(sourcePartKey(selector), { name: 'Hope Gift', text: 'Source Hope.' });
  const target = { collection: 'classes.hopeFeature', parentIds: ['newclass'], localId: 'hopeFeature' };
  const catalog = { schemaVersion: 1, driverSchemaVersion: 3, normalizationRulesVersion: 5, rulesVersion: format.rulesVersion,
    projectionVersion: 1, owners: [], interpreted: [], retained: [],
    sheetTemplates: [], worksheetRules: [{ owner: target, classId: 'newclass', format: binding.format,
      rulesTextSha256: hash('Source Hope.'), worksheetTextSha256: hash(text), worksheetContextSha256: hash(context),
      rulesContext: { target, definitionSha256: hash(inputRules.records[0].record.hopeFeature),
        parts: [{ source: { format: 'daggerheart-rules-v2', recordSet: selector.recordSet, parentIds: selector.parentIds,
          localId: selector.localId, part: 'text' }, recipe: 'canonical', sha256: hash('Source Hope.') }] } }],
    preparation: { preparationVersion: 1, reviewSha256: 'a'.repeat(64), interpretedSha256: 'a'.repeat(64),
      retainedPreparedSha256: 'a'.repeat(64), formatPolicySha256: 'a'.repeat(64), implementationSha256: 'a'.repeat(64) } };
  const input = { rules: inputRules, sources: [{ ...parsed, sections: [...parsed.sections, worksheet] }],
    contributors: [{ target, sources: [selector] }],
    bindings: [{ sourceId: 'runtime-rules', format: 'daggerheart-rules-v2', pdfSha256: 'a'.repeat(64) }, binding] };
  return { format, catalog, input, digest, hash };
}

test('compatible Sheet authenticates exact whole worksheet pair and indexes generated parts at canonical owners', async () => {
  const f = await compatibleSheetFixture();
  const owner = createSheetSourceReconstructor(fakeReader([]), f.format, sheetRoutes, { catalog: f.catalog, digest: f.digest });
  const output = await owner.associate(f.input);
  assert.equal(output.reconstruction.records[0].record.hopeFeature.text, 'Source Hope.');
  for (const [key] of output.reconstruction.sourceParts) {
    if (f.input.rules.sourceParts.has(key)) continue;
    assert.ok(output.contributors.some(entry => entry.sources.some(source => sourcePartKey(source) === key)));
  }
  assert.ok(output.contributors.some(entry => entry.target.collection === 'advancement.tiers.choice.options'));
  assert.equal(Object.isFrozen(f.input.rules.records[0].record), false);
});

for (const mutation of ['wording', 'worksheet-context', 'numeric-definition', 'missing-rules-origin']) {
  test('compatible Sheet rejects unreviewed ' + mutation + ' without changing caller data', async () => {
    const f = await compatibleSheetFixture();
    const worksheet = f.input.sources[0].sections.at(-1);
    if (mutation === 'wording') worksheet.fields[0].value.text = 'Different rule.';
    if (mutation === 'worksheet-context') worksheet.fields.push({ ...worksheet.fields[0], value: { kind: 'text' } });
    if (mutation === 'numeric-definition') f.input.rules.records[0].record.hopeFeature.extraMechanicalField = 2;
    if (mutation === 'missing-rules-origin') f.input.contributors = [];
    const before = structuredClone(f.input.rules.records);
    await assert.rejects(async () => createSheetSourceReconstructor(fakeReader([]), f.format, sheetRoutes,
      { catalog: f.catalog, digest: f.digest }).associate(f.input));
    assert.deepEqual(f.input.rules.records, before);
  });
}

for (const mutation of ['empty-context', 'wrong-origin', 'wrong-sheet-source']) {
  test('compatible Sheet rejects invalid policy/source association ' + mutation, async () => {
    const f = await compatibleSheetFixture();
    if (mutation === 'empty-context') f.catalog.worksheetRules[0].rulesContext.parts = [];
    if (mutation === 'wrong-origin') f.input.bindings[1].format = 'daggerheart-rules-v2';
    if (mutation === 'wrong-sheet-source') f.input.sources[0].sourceId = 'unbound-sheet';
    await assert.rejects(async () => createSheetSourceReconstructor(fakeReader([]), f.format, sheetRoutes,
      { catalog: f.catalog, digest: f.digest }).associate(f.input));
  });
}

test('compatible Sheet validates and coalesces equal complete class worksheets from every source', async () => {
  const f = await compatibleSheetFixture();
  const second = structuredClone(f.input.sources[0].sections.at(-1));
  second.span.sourceId = 'second-sheet';
  for (const field of second.fields) field.span.sourceId = 'second-sheet';
  f.input.sources.push({ sourceId: 'second-sheet', sections: [second] });
  f.input.bindings.push({ sourceId: 'second-sheet', format: 'daggerheart-character-sheets-v2', pdfSha256: 'c'.repeat(64) });
  const output = await createSheetSourceReconstructor(fakeReader([]), f.format, sheetRoutes,
    { catalog: f.catalog, digest: f.digest }).associate(f.input);
  assert.equal(output.facts.associations.filter(association => association.role === 'classSheet').length, 1);
  assert.equal(f.input.sources.length, 2);
});

test('compatible Sheet rejects conflicting complete worksheets even when their named rule bodies agree', async () => {
  const f = await compatibleSheetFixture();
  f.catalog.worksheetRules = [];
  const original = f.input.sources[0].sections.at(-1);
  original.fields[0].value.text = 'Source Hope.';
  const second = structuredClone(original);
  second.span.sourceId = 'second-sheet';
  for (const field of second.fields) field.span.sourceId = 'second-sheet';
  second.text += ' Different complete worksheet context.';
  f.input.sources.push({ sourceId: 'second-sheet', sections: [second] });
  f.input.bindings.push({ sourceId: 'second-sheet', format: 'daggerheart-character-sheets-v2', pdfSha256: 'c'.repeat(64) });
  await assert.rejects(async () => createSheetSourceReconstructor(fakeReader([]), f.format, sheetRoutes,
    { catalog: f.catalog, digest: f.digest }).associate(f.input));
});

test('compatible Sheet captures whole guide and class worksheet bodies on their actual receiving class', async () => {
  const f = await compatibleSheetFixture();
  const output = await createSheetSourceReconstructor(fakeReader([]), f.format, sheetRoutes,
    { catalog: f.catalog, digest: f.digest }).associate(f.input);
  for (const [route, section] of [['classGuides', f.input.sources[0].sections[0]], ['classSheets', f.input.sources[0].sections[1]]]) {
    const selector = { sourceId: section.span.sourceId, recordSet: route, parentIds: [], localId: 'newclass' };
    assert.equal(output.reconstruction.sourceParts.get(sourcePartKey(selector))?.text, section.text);
    assert.ok(output.contributors.some(entry => entry.target.collection === 'classes' && entry.target.localId === 'newclass'
      && entry.sources.some(source => sourcePartKey(source) === sourcePartKey(selector))));
  }
});

for (const change of ['missing-policy', 'changed-context', 'matching-policy']) {
  test('compatible Sheet proves ownerless generic template context: ' + change, async () => {
    const f = await compatibleSheetFixture();
    const span = { sourceId: 'runtime-sheet', heading: 'CHARACTER SHEET', startLine: 400, endLineExclusive: 410 };
    const section = { role: 'worksheet', detectedName: 'CHARACTER SHEET', text: 'Reviewed structural template labels.',
      span, fields: [{ label: 'Resource', text: 'Resource labels', span, value: { kind: 'text' } }] };
    const context = JSON.parse(JSON.stringify(section, (key, value) => key === 'span' ? undefined : value));
    if (change !== 'missing-policy') f.catalog.sheetTemplates.push({ format: 'daggerheart-character-sheets-v2', role: 'genericTemplate',
      contextSha256: f.hash(context), evidence: { reviewRecordSha256: 'a'.repeat(64), sourceEvidenceSha256: 'b'.repeat(64) } });
    if (change === 'changed-context') section.text += ' Unknown operative instruction.';
    f.input.sources[0].sections.push(section);
    const run = () => createSheetSourceReconstructor(fakeReader([]), f.format, sheetRoutes,
      { catalog: f.catalog, digest: f.digest }).associate(f.input);
    if (change === 'matching-policy') {
      const output = await run();
      assert.equal(output.facts.associations.filter(association => association.role === 'genericTemplate').length, 1);
      assert.equal(output.reconstruction.records.length, f.input.rules.records.length);
    } else await assert.rejects(async () => run(), error => error.code === 'unsupported-mechanics' && error.sourceId === 'runtime-sheet' && error.owner === undefined);
  });
}

test('compatible Sheet preserves ordered whole external worksheet sections sharing one actual receiver', async () => {
  const f = await compatibleSheetFixture();
  f.input.rules.records.push({ collection: 'externalRulesSections', record: { id: 'forms', name: 'New Shapes', text: 'Source forms.',
    sourceLink: { sourceKind: 'classFeature', sourceId: 'newclass-feature', referenceText: 'New Shapes', externalSectionId: 'forms' } } });
  for (let index = 0; index < 2; index++) f.input.sources[0].sections.push({ role: 'worksheet', detectedName: 'New Shapes',
    text: 'Complete worksheet part ' + (index + 1), fields: [],
    span: { sourceId: 'runtime-sheet', heading: 'New Shapes', startLine: 500 + index * 20, endLineExclusive: 515 + index * 20 } });
  const output = await createSheetSourceReconstructor(fakeReader([]), f.format, sheetRoutes,
    { catalog: f.catalog, digest: f.digest }).associate(f.input);
  for (let index = 0; index < 2; index++) {
    const selector = { sourceId: 'runtime-sheet', recordSet: 'externalSectionSheets', parentIds: ['forms'], sourceOrder: index + 1 };
    assert.equal(output.reconstruction.sourceParts.get(sourcePartKey(selector))?.text, 'Complete worksheet part ' + (index + 1));
    assert.ok(output.contributors.some(entry => entry.target.collection === 'externalRulesSections' && entry.target.localId === 'forms'
      && entry.sources.some(source => sourcePartKey(source) === sourcePartKey(selector))));
  }
});

test('compatible Sheet merges every actual source selector into one canonical contributor per receiving target', async () => {
  const f = await compatibleSheetFixture();
  const output = await createSheetSourceReconstructor(fakeReader([]), f.format, sheetRoutes,
    { catalog: f.catalog, digest: f.digest }).associate(f.input);
  const targetKey = target => JSON.stringify([target.collection, target.parentIds, target.localId]);
  assert.equal(new Set(output.contributors.map(entry => targetKey(entry.target))).size, output.contributors.length);
  const cls = output.contributors.find(entry => entry.target.collection === 'classes' && entry.target.localId === 'newclass');
  assert.ok(cls.sources.some(source => source.recordSet === 'classSheets'));
  assert.ok(cls.sources.some(source => source.recordSet === 'classGuides'));
  for (const original of f.input.contributors) for (const source of original.sources) {
    assert.ok(output.contributors.find(entry => targetKey(entry.target) === targetKey(original.target)).sources
      .some(candidate => sourcePartKey(candidate) === sourcePartKey(source)));
  }
  for (const entry of output.contributors) assert.equal(new Set(entry.sources.map(sourcePartKey)).size, entry.sources.length);
});

test('hashed reviewed worksheet clauses retain exact common option identities and reject changed clauses', async () => {
  const d = structuredClone(driver) as any;
  d.identity.reviewedIds = d.identity.reviewedIds.map(({ name, ...row }: any) => name === undefined ? row : ({ ...row, nameMatch: 'clause', nameSha256: createHash('sha256').update(JSON.stringify([row.recordSet, row.parentName.toLowerCase(), name.replace(/\s+/gu, ' ').trim()])).digest('hex') }));
  const output = await associated(guide, d);
  assert.equal(output.reconstruction.advancement!.tiers[0].choice.options[0].id, 'trait-bonus');
  await assert.rejects(associated(guide.map(row => row.kind === 'list-item' && row.text === optionTexts(2)[0] ? { ...row, text: 'Changed operative worksheet instruction.' } : row), d), /reviewed clause identity/i);
});

test('per-owner reviewed identity collaborator preserves pinned default and profile validation',async()=>{
 const format=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
 const binding={sourceId:'original-sheet',format:'daggerheart-character-sheets-v2' as const,pdfSha256:'a'.repeat(64)};
 const owner=createSheetOwner(fakeReader(guide),format,sheetRoutes);
 const source=await owner.parse({sourceId:binding.sourceId,binding,chunks:(async function*(){})()});
 const input={rules:rules(),sources:[source],contributors:[],bindings:[binding]};
 const before=structuredClone(input);
 assert.throws(()=>owner.associate(input),/reviewed clause identity/);
 const original=createSheetOwner(fakeReader(guide),format,sheetRoutes,{reviewedIdentityMatcher:originalIdentityMatcher});
 assert.equal(original.associate(input).reconstruction.advancement?.tiers[0].choice.options[0].id,'trait-bonus');
 const ambiguous=createSheetOwner(fakeReader(guide),format,sheetRoutes,{reviewedIdentityMatcher:{matches:entry=>entry.recordSet==='sharedAdvancement.options'}});
 assert.throws(()=>ambiguous.associate(input),/ambiguous/i);
 assert.deepEqual(input,before);
 assert.throws(()=>createSheetOwner(fakeReader(guide),{...format,profiles:[]},sheetRoutes,{reviewedIdentityMatcher:originalIdentityMatcher}),/Unsupported format/i);
});
