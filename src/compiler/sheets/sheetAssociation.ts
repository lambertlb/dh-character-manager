import type { ReviewedSheetIdentityMatcher } from '../contracts/sheets';
import {compatibilityTargetKey} from '../merging/sourceCompatibility.ts';
import type {CanonicalTargetAddress} from '../contracts/metadata';
import type {SourceRecordContributor} from '../contracts/source';
import type {WeaponAttackTrait} from '../../app/types';
import {CharacterScalarDefinition} from '../../app/scalars/scalarDefinitions.generated.ts';
import type {CompilerRecordGrammar,SourceInterpretationDriver} from '../driver/SourceInterpretationDriver';
import type {SheetAssociationInput,SheetAssociationResult,SheetSectionFact,SheetFieldFact,ResolvedSheetFacts,SheetSourceSpan,SheetTierSourceFact,SheetNamedGrantFact,SheetDeferredEquipmentResolutionInput,SheetDeferredEquipmentFact,SourceSheetAssociationInput} from '../contracts/sheets';
import type {PackClassSourceRecord,ReconstructedPackRecord,PackAdvancementSourceRecord,PackAdvancementTierSourceRecord,PackAdvancementOptionSourceRecord} from '../contracts/records';
import type {CapturedSourceParts,SourcePartSelector} from '../contracts/source';
import {freezeData,nameSlug,recordId,reviewedIdentityMatches,sourcePartKey,sourceDiagnostic} from '../reconstruction/recordIdentity';
const compact=(text:string)=>text.replace(/\s+/gu,' ').trim();
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
function assertEqual(a:unknown,b:unknown,label:string):void {if(!equal(a,b))throw new Error('Conflicting '+label);}

function replaceOne(text:string,from:string,to:string):string {if(text.split(from).length!==2)throw new Error('Ambiguous reviewed worksheet rule phrase');return text.replace(from,to);}
function uniqueSection(text:string,marker:string):readonly [string,string] {const parts=text.split(marker);if(parts.length!==2||!parts[0].trim()||!parts[1].trim())throw new Error('Invalid reviewed terminal rule section');return [parts[0],parts[1]];}
function terminalPrefix(text:string,kind:'tip'|'favor'):string {
 if(kind==='tip')return uniqueSection(text,' Tip:')[0];
 const [prefix,note]=uniqueSection(text,' Note: The maximum Favor');const [limit,examples]=uniqueSection(note,' SPHERE OF INFLUENCE EXAMPLES ');
 if(!/you can hold at one time is \d+\./u.test(limit)||!examples.trim())throw new Error('Invalid reviewed Favor terminal section');return prefix;
}
function tierLegend(text:string):readonly unknown[] {
 const start=text.search(/(?:• )?Levels? \d/u);if(start<0)throw new Error('Missing tier legend');const legend=text.slice(start);const pattern=/Levels? (\d+(?:-\d+)?) (?:→|is|are) Tier (\d+)/gu;
 const pairs=[...legend.matchAll(pattern)].map(m=>[m[1],m[2]]);if(legend.replace(pattern,'').replace(/[•\s]/gu,''))throw new Error('Unexpected tier legend content');return [text.slice(0,start).trim(),pairs];
}
const coreSheet='daggerheart-core-character-sheets-2026-08-25',hfSheet='daggerheart-hope-and-fear-character-sheets-2026-07-23';
const reviewedRules:Readonly<Record<string,{readonly sourceId:string;readonly compare:(source:string,sheet:string)=>boolean}>>={
 'druid::hopeFeature':{sourceId:coreSheet,compare:(source,sheet)=>replaceOne(source,'into a Beastform','into Beastform')===sheet},
 'druid-wildtouch':{sourceId:coreSheet,compare:(source,sheet)=>replaceOne(source,'campfire- at','campfire-at')===sheet},
 'guardian-unstoppable':{sourceId:coreSheet,compare:(source,sheet)=>replaceOne(terminalPrefix(source,'tip'),'your character sheet','this sheet')===sheet},
 'rogue-sneak-attack':{sourceId:coreSheet,compare:(source,sheet)=>equal(tierLegend(source),tierLegend(sheet))},
 'seraph-prayer-dice':{sourceId:coreSheet,compare:(source,sheet)=>replaceOne(source,'your character sheet','this sheet')===sheet},
 'warrior-attack-of-opportunity':{sourceId:coreSheet,compare:(source,sheet)=>source.startsWith('If ')&&'When '+source.slice(3)===sheet},
 'warlock-patron-s-pact':{sourceId:hfSheet,compare:(source,sheet)=>replaceOne(source,'on your character sheet','below')===sheet},
 'warlock-favor':{sourceId:hfSheet,compare:(source,sheet)=>terminalPrefix(source,'favor')===sheet}
};
function reviewedRuleMatches(id:string,sourceId:string,source:string,body:string):boolean {
 const recipe=reviewedRules[id];
 return recipe?.sourceId===sourceId&&recipe.compare(source,body);
}
type FactLists={[K in keyof ResolvedSheetFacts]:Array<ResolvedSheetFacts[K][number]>};
const defaultIdentityMatcher = Object.freeze<ReviewedSheetIdentityMatcher>({matches:(entry,route,parent,text)=>reviewedIdentityMatches(entry,route,parent,text,'clause')});
class Association {
 readonly contributors?:SourceSheetAssociationInput['contributors'];
 readonly capturedContributors:SourceRecordContributor[]=[];
 readonly authorizedRules:ReadonlySet<string>;
 readonly captureSections:boolean;
 readonly identityMatcher:ReviewedSheetIdentityMatcher;
 readonly externalSectionOrdinals=new Map<string,number>();
 readonly input:SheetAssociationInput;readonly driver:CompilerRecordGrammar;
 readonly records:ReconstructedPackRecord[];readonly parts:Map<string,CapturedSourceParts>;
 readonly facts:FactLists={classGuides:[],associations:[],sectionChecks:[],classAdvancementRows:[],deferredEquipment:[],conditionalCarriers:[],tierContributors:[]};
 readonly tiers=new Map<number,PackAdvancementTierSourceRecord>();readonly seenGuides=new Set<string>();
 constructor(input:SheetAssociationInput,driver:CompilerRecordGrammar,contributors?:SourceSheetAssociationInput['contributors'],authorizedRules:ReadonlySet<string>=new Set(),captureSections=false,identityMatcher:ReviewedSheetIdentityMatcher=defaultIdentityMatcher){this.identityMatcher=identityMatcher;this.captureSections=captureSections;this.authorizedRules=authorizedRules;this.contributors=contributors;this.input=input;this.driver=driver;this.records=[...structuredClone(input.rules.records)];this.parts=new Map(input.rules.sourceParts);}
 part(selector:SourcePartSelector,name:string,text:string,target:CanonicalTargetAddress):void {this.capturedContributors.push({target,sources:[selector]});const key=sourcePartKey(selector),current=this.parts.get(key);if(current)assertEqual(current,{name,text},'captured source part');else this.parts.set(key,{name,text});}
 sectionPart(route:string,section:SheetSectionFact,target:CanonicalTargetAddress):void {
 if(!this.captureSections)return;
 const selector=route==='externalSectionSheets'?this.externalSectionSelector(section,target):{sourceId:section.span.sourceId,recordSet:route,parentIds:[],localId:target.localId};
 this.part(selector,section.detectedName,section.text,target);
 }
 externalSectionSelector(section:SheetSectionFact,target:CanonicalTargetAddress):SourcePartSelector {
 const key=JSON.stringify([section.span.sourceId,target.localId]);
 const sourceOrder=(this.externalSectionOrdinals.get(key)??0)+1;this.externalSectionOrdinals.set(key,sourceOrder);
 return {sourceId:section.span.sourceId,recordSet:'externalSectionSheets',parentIds:[target.localId],sourceOrder};
 }

 named(collection:ReconstructedPackRecord['collection'],name:string):ReconstructedPackRecord {const found=this.records.filter(r=>r.collection===collection&&compact(r.record.name).toLowerCase()===compact(name).toLowerCase());if(found.length!==1)throw new Error('Missing/ambiguous '+collection+' reference: '+name);return found[0];}
 reviewed(route:string,parentName:string,text:string):string {const rows=this.driver.identity.reviewedIds.filter(r=>this.identityMatcher.matches(r,route,parentName,text));if(rows.length!==1)throw new Error('Missing/ambiguous reviewed clause identity: '+text);return rows[0].id;}
 section(section:SheetSectionFact):void {
 if(section.role==='classGuide'){this.guide(section);return;}
 const classes=this.records.filter(r=>r.collection==='classes'&&r.record.name.toLowerCase()===section.detectedName.toLowerCase());
 if(classes.length===1){const cls=classes[0];if(cls.collection!=='classes')throw new Error('Invalid class association');this.checkClass(cls.record,section.fields);this.sectionPart('classSheets',section,{collection:'classes',parentIds:[],localId:cls.record.id});this.facts.associations.push({role:'classSheet',classId:cls.record.id,span:section.span});return;}
 this.worksheet(section);
 }
 worksheet(section:SheetSectionFact):void {
 if(section.detectedName.toUpperCase()==='CHARACTER SHEET'){this.facts.associations.push({role:'genericTemplate',span:section.span});return;}
 const tokens=new Set(nameSlug(section.detectedName).split('-'));const external=this.records.filter(r=>r.collection==='externalRulesSections'&&nameSlug(r.record.name).split('-').filter(t=>t!=='options').every(t=>tokens.has(t)));
 if(external.length!==1)throw new Error('Missing/ambiguous worksheet association: '+section.detectedName);
 const record=external[0].record;this.sectionPart('externalSectionSheets',section,{collection:'externalRulesSections',parentIds:[],localId:record.id});this.facts.associations.push({role:'externalSection',sectionId:record.id,span:section.span});this.facts.sectionChecks.push({sectionId:record.id,text:section.text,span:section.span});
 }
 guide(section:Extract<SheetSectionFact,{role:'classGuide'}>):void {
 const item=this.named('classes',section.detectedName);if(item.collection!=='classes')throw new Error('Invalid class');const cls=item.record;
 if(this.seenGuides.has(cls.id))throw new Error('Duplicate class guide');this.seenGuides.add(cls.id);
 const intro=section.fields.find(f=>f.value.kind==='classIntro');if(!intro||intro.value.kind!=='classIntro')throw new Error('Missing class introduction');assertEqual(intro.value.className.toLowerCase(),cls.name.toLowerCase(),'guide introduction');
 const suggestedTraits=this.traits(section.fields);const suggestedLoadout=this.loadout(cls,section.fields,section.span);
 const patch={description:intro.value.description,suggestedTraits,...(suggestedLoadout?{suggestedLoadout}:{})};
 this.assertGuide(cls,patch);
 this.records[this.records.indexOf(item)]={collection:'classes',record:{...cls,...patch}};
 this.facts.classGuides.push({classId:cls.id,...patch,span:section.span});this.facts.associations.push({role:'classGuide',classId:cls.id,span:section.span});
 this.guideDetails(cls,section.fields);this.sectionPart('classGuides',section,{collection:'classes',parentIds:[],localId:cls.id});
 if(section.tiers.length!==3)throw new Error('Missing/duplicate guide tiers');for(const tier of section.tiers)this.advance(cls,tier);
 }
 assertGuide(cls:PackClassSourceRecord,patch:Pick<PackClassSourceRecord,'description'|'suggestedTraits'|'suggestedLoadout'>):void {for(const key of ['description','suggestedTraits','suggestedLoadout'] as const)if(cls[key]!==undefined&&patch[key]!==undefined)assertEqual(cls[key],patch[key],'existing guide field');}
 guideDetails(cls:PackClassSourceRecord,fields:readonly SheetFieldFact[]):void {this.inventory(cls,fields);for(const field of fields)if(field.value.kind==='spellCarrierExamples')this.carrier(cls,field);}
 traits(fields:readonly SheetFieldFact[]):NonNullable<PackClassSourceRecord['suggestedTraits']> {
 const values=fields.filter(f=>f.value.kind==='suggestedTraits');if(values.length!==1||values[0].value.kind!=='suggestedTraits')throw new Error('Missing/duplicate traits');
 return Object.fromEntries(values[0].value.values.map(v=>{const trait=this.named('traits',v.traitName);return [trait.record.id,v.value];}));
 }
 weaponSuggestion(cls:PackClassSourceRecord,value:Extract<SheetFieldFact['value'],{kind:'suggestedWeapon'}>,span:SheetSourceSpan):string|undefined {
 const matches=this.records.filter(r=>r.collection==='weapons'&&r.record.name.toLowerCase()===value.sourceName.toLowerCase());
 if(!matches.length&&cls.id==='brawler'&&value.sourceName==="Brawler's Strike"){this.facts.deferredEquipment.push({classId:cls.id,slot:value.slot,sourceName:value.sourceName,reason:'pendingCanonicalWeapon',span});return undefined;}
 const record=this.named('weapons',value.sourceName);if(record.collection!=='weapons')throw new Error('Invalid weapon');
 assertWeaponTrait(record.record.attackTrait,value.attackTrait,this.records);
 for(const key of ['range','damage'] as const)assertEqual(record.record[key],value[key],'weapon '+key);
 if(value.burden)assertEqual(record.record.burden,value.burden,'weapon burden');return record.record.id;
 }
 armorSuggestion(value:Extract<SheetFieldFact['value'],{kind:'suggestedArmor'}>):string {
 const record=this.named('armors',value.sourceName);if(record.collection!=='armors')throw new Error('Invalid armor');
 assertEqual({major:record.record.baseThresholds.major,severe:record.record.baseThresholds.severe},value.thresholds,'armor thresholds');assertEqual(record.record.armorScore,value.armorScore,'armor score');return record.record.id;
 }
 loadout(cls:PackClassSourceRecord,fields:readonly SheetFieldFact[],span:SheetSourceSpan):PackClassSourceRecord['suggestedLoadout'] {
 const out:{primaryWeaponId?:string;secondaryWeaponId?:string;armorId?:string}={};let pending=false;
 for(const field of fields){const value=field.value;if(value.kind==='suggestedWeapon'){if(out[value.slot])throw new Error('Duplicate weapon suggestion');const id=this.weaponSuggestion(cls,value,span);if(id)out[value.slot]=id;else pending=true;}
 else if(value.kind==='suggestedArmor'){if(out.armorId)throw new Error('Duplicate armor suggestion');out.armorId=this.armorSuggestion(value);}}
 return pending?undefined:out;
 }
 grant(grant:SheetNamedGrantFact,classItem=false){if(grant.kind==='gold')return grant;const name=classItem?grant.sourceName:grant.sourceName.replace(/^(?:a|an)\s+/iu,'');const id=recordId(this.driver,classItem?'classItems':'starterGearItems',name);if(!this.records.some(r=>r.collection==='items'&&r.record.id===id))throw new Error('Missing inventory item reference: '+id);return {kind:'item' as const,itemId:id,quantity:grant.quantity};}
 inventory(cls:PackClassSourceRecord,fields:readonly SheetFieldFact[]):void {
 if(!cls.startingInventory)throw new Error('Missing source inventory');for(const f of fields){const v=f.value;if(v.kind==='inventoryTake'){assertEqual(v.grants.map(g=>this.grant(g)),cls.startingInventory.take,'inventory take');continue;}if(v.kind!=='inventoryChoice')continue;
 const id=v.role==='potion'?'starter-potion':cls.id+'-class-item',choice=cls.startingInventory.choices.find(c=>c.id===id);if(!choice)throw new Error('Missing inventory choice');assertEqual(v.choose,choice.choose,'inventory count');assertEqual(v.options.map(g=>this.grant(g,v.role==='classItem')),choice.options,'inventory options');}
 }
 checkClass(cls:PackClassSourceRecord,fields:readonly SheetFieldFact[]):void {
 const seen=new Set<string>();
 for(const f of fields){const v=f.value;if(v.kind==='namedRule'){if(seen.has(v.name.toLowerCase()))throw new Error('Duplicate named worksheet rule');seen.add(v.name.toLowerCase());this.namedRule(cls,v.name,v.text,f.span.sourceId);continue;}if(v.kind==='startingEvasion')assertEqual(v.value,cls.startingEvasion,'starting Evasion');else if(v.kind==='domains')assertEqual(v.names.map(name=>this.named('domains',name).record.id).sort(),[...cls.domainIds].sort(),'domains');}
 }
 namedRule(cls:PackClassSourceRecord,name:string,text:string,sourceId:string):void {
 const owners=[cls.hopeFeature,...this.records.flatMap(e=>e.collection==='classFeatures'&&e.record.classId===cls.id?[e.record]:[])].filter(f=>f.name.toLowerCase()===name.toLowerCase());
 if(owners.length!==1)throw new Error('Missing/ambiguous named worksheet rule owner: '+name);
 const body=compact(text),source=compact(owners[0].text);if(body===source||this.authorizedRules.has(JSON.stringify([cls.id,name.toLowerCase(),text,sourceId])))return;const id=name.toLowerCase()===cls.hopeFeature.name.toLowerCase()?cls.id+'::hopeFeature':owners[0].id;if(this.contributors===undefined&&reviewedRuleMatches(id??'',sourceId,source,body))return;throw new Error('Conflicting named rule '+name);
 }
 carrier(cls:PackClassSourceRecord,field:SheetFieldFact):void {
 if(field.value.kind!=='spellCarrierExamples')return;const id=cls.id+'-spellcasting-focus',item={id,name:field.value.examples,classIds:[cls.id]};const previous=this.records.find(r=>r.collection==='items'&&r.record.id===id);
 if(previous){if(previous.collection!=='items')throw new Error('Invalid focus');assertEqual(previous.record.name,item.name,'focus name');assertEqual(previous.record.classIds,item.classIds,'focus class');}else this.records.push({collection:'items',record:item});
 this.part({sourceId:field.span.sourceId,recordSet:'spellcastingFocusItems',parentIds:[],localId:id},item.name,field.text,{collection:'items',parentIds:[],localId:id});
 const base=this.conditionSelector(cls.id);const source=this.parts.get(sourcePartKey(base));if(!source)throw new Error('Missing conditional inventory source');const text='If applicable, whichever class-specific item you selected to carry your spells';const start=source.text.indexOf(text);if(start<0||source.text.indexOf(text,start+1)>=0)throw new Error('Missing/ambiguous spell carrier condition');
 this.facts.conditionalCarriers.push({classId:cls.id,itemId:id,text:source.text.slice(start,start+text.length),selection:'playerChoice',disposition:'manual',conditionSource:{...base,part:'text',slice:{start,end:start+text.length}},span:field.span});
 }
 conditionSelector(classId:string):SourcePartSelector {
  if(this.contributors===undefined){
   if(!('rulesSourceId' in this.driver.parser)||typeof this.driver.parser.rulesSourceId!=='string')throw Error('Missing conditional inventory source');
   return {sourceId:this.driver.parser.rulesSourceId,recordSet:'characterCreationStartingEquipment',parentIds:[],localId:'rules::step-5'};
  }
  const owners=this.contributors.filter(c=>c.target.collection==='classes'&&c.target.localId===classId&&c.target.parentIds.length===0);
  if(owners.length!==1)throw Error('Missing/ambiguous condition contributor');
  const sources=owners[0].sources.filter(s=>s.recordSet==='characterCreationStartingEquipment');
  if(!sources.length)throw Error('Missing conditional inventory source');
  const ordered=[...sources].sort((a,b)=>sourcePartKey(a).localeCompare(sourcePartKey(b)));
  const texts=ordered.map(source=>this.conditionText(source));
  for(const text of texts)assertEqual(text,texts[0],'conditional source text');
  return ordered[0];
 }
 conditionText(source:SourcePartSelector):string {
  if(source.parentIds.length||source.localId!=='rules::step-5'||source.sourceOrder!==undefined)throw Error('Invalid conditional source selector');
  if(!this.driver.parser.recordSets.some(r=>r.key===source.recordSet))throw Error('Invalid conditional source route');
  const part=this.parts.get(sourcePartKey(source));if(!part)throw Error('Missing conditional source part');
  return part.text;
 }

 advance(cls:PackClassSourceRecord,tier:SheetTierSourceFact):void {
 const parent='tier:'+tier.tier,options:PackAdvancementOptionSourceRecord[]=[];
 for(const option of tier.options){const common=this.driver.identity.reviewedIds.some(r=>this.identityMatcher.matches(r,'sharedAdvancement.options','Tier '+tier.tier,option.text));if(common){const id=this.reviewed('sharedAdvancement.options','Tier '+tier.tier,option.text);options.push({id,text:option.text});this.part({sourceId:tier.span.sourceId,recordSet:'sharedAdvancement.options',parentIds:[parent],localId:id},id,option.text,{collection:'advancement.tiers.choice.options',parentIds:[parent],localId:id});}else this.classRow(cls,tier,option.text,option.span);}
 const result:PackAdvancementTierSourceRecord={tier:tier.tier,levelRange:tier.levelRange,choice:{caption:tier.caption.text,options},fixedBenefits:{benefits:tier.fixedBenefits.map(f=>f.text)}};const current=this.tiers.get(tier.tier);if(current)assertEqual(current,result,'shared guide advancement');else this.tiers.set(tier.tier,result);
 this.facts.tierContributors.push({classId:cls.id,tier:tier.tier,span:tier.span});this.part({sourceId:tier.span.sourceId,recordSet:'sharedAdvancement',parentIds:[],localId:parent},'Tier '+tier.tier,tier.caption.text,{collection:'advancement.tiers',parentIds:[],localId:parent});
 tier.fixedBenefits.forEach((f,i)=>this.part({sourceId:tier.span.sourceId,recordSet:'sharedAdvancement.fixedBenefits',parentIds:[parent],localId:parent+':'+(i+1)},parent+':'+(i+1),f.text,{collection:'advancement.tiers',parentIds:[],localId:parent}));
 }
 classRow(cls:PackClassSourceRecord,tier:SheetTierSourceFact,text:string,span:SheetSourceSpan):void {const id=this.reviewed('classGuides.classAdvancement',cls.name+' / Tier '+tier.tier,text);const colon=text.indexOf(':');this.facts.classAdvancementRows.push({classId:cls.id,tier:tier.tier,id,sourceLabel:colon<0?'':text.slice(0,colon),text,span});this.part({sourceId:span.sourceId,recordSet:'classGuides.classAdvancement',parentIds:[cls.id,'tier:'+tier.tier],localId:id},id,text,{collection:'classes',parentIds:[],localId:cls.id});}
 finish():SheetAssociationResult {
 const classes=this.records.filter(r=>r.collection==='classes');if(this.seenGuides.size!==classes.length)throw new Error('Missing class guide');let advancement:PackAdvancementSourceRecord={tiers:[...this.tiers.values()].sort((a,b)=>a.tier-b.tier)};
 if(this.input.rules.advancement)advancement=this.preserveAdvancement(advancement,structuredClone(this.input.rules.advancement));
 return freezeData({reconstruction:{...this.input.rules,records:this.records,sourceParts:this.parts,requestedRoutes:this.driver.parser.recordSets.map(r=>r.key),advancement},facts:this.facts});
 }
 preserveAdvancement(source:PackAdvancementSourceRecord,previous:PackAdvancementSourceRecord):PackAdvancementSourceRecord {
 assertEqual(source.tiers.length,previous.tiers.length,'advancement tiers');return {tiers:source.tiers.map(tier=>{const old=previous.tiers.find(t=>t.tier===tier.tier);if(!old)throw new Error('Missing prior tier');assertEqual(old.levelRange,tier.levelRange,'tier range');assertEqual(old.fixedBenefits,tier.fixedBenefits,'fixed benefits');assertEqual(old.choice.caption,tier.choice.caption,'caption');assertEqual(old.choice.options.map(o=>({id:o.id,text:o.text})),tier.choice.options,'option source');return old;})};
 }
}
function validateInput(input:SheetAssociationInput,driver:SourceInterpretationDriver):void {
 const expected=driver.sources.filter(s=>s.role==='characterSheets').map(s=>s.id);assertEqual([...input.sources.map(s=>s.sourceId)].sort(),[...expected].sort(),'sheet sources');
 const sheet=new Set(['spellcastingFocusItems','classGuides','classGuides.suggestedBuild','classGuides.classAdvancement','classSheets','externalSectionSheets','sharedAdvancement','sharedAdvancement.options','sharedAdvancement.fixedBenefits']);const rules=driver.parser.recordSets.map(r=>r.key).filter(k=>!sheet.has(k));for(const route of rules)if(!input.rules.requestedRoutes.includes(route))throw new Error('Missing rules dependency: '+route);
 const ids=new Set<string>();for(const entry of input.rules.records){const key=entry.collection+':'+entry.record.id;if(ids.has(key))throw new Error('Ambiguous duplicate canonical record');ids.add(key);}
}
export function associateSheets(input:SheetAssociationInput,driver:SourceInterpretationDriver):SheetAssociationResult {validateInput(input,driver);const association=new Association(input,driver);for(const source of input.sources)for(const section of source.sections)association.section(section);return association.finish();}

function assertWeaponTrait(actual:WeaponAttackTrait,source:WeaponAttackTrait,records:readonly ReconstructedPackRecord[]):void {
 if(source.kind==='fixed') {
  const definition=CharacterScalarDefinition.tryFromKey('trait.'+source.traitId);
  if(definition?.category!=='trait'||records.filter(r=>r.collection==='traits'&&r.record.id===source.traitId).length!==1)throw new Error('Missing/ambiguous registered guide trait');
  if(actual.kind==='any')return;
 }
 assertEqual(actual,source,'weapon attackTrait');
}
function pendingGuide(pending:SheetDeferredEquipmentFact,input:SheetDeferredEquipmentResolutionInput,driver:CompilerRecordGrammar):Extract<SheetSectionFact,{role:'classGuide'}> {
 const source=input.sources.filter(source=>source.sourceId===pending.span.sourceId);
 if(source.length!==1||('sources' in driver&&!legacySheetSource(driver,source[0].sourceId)))throw new Error('Missing/ambiguous pending source');
 const guides=source[0].sections.filter(section=>section.role==='classGuide'&&equal(section.span,pending.span));
 if(guides.length!==1||guides[0].role!=='classGuide')throw new Error('Missing/ambiguous pending source guide');
 const classes=input.reconstruction.records.filter(r=>r.collection==='classes'&&r.record.id===pending.classId);
 if(classes.length!==1||compact(classes[0].record.name).toLowerCase()!==compact(guides[0].detectedName).toLowerCase())throw new Error('Pending class/guide mismatch');
 validatePendingGuideFacts(pending,input);
 return guides[0];
}
function validatePendingGuideFacts(pending:SheetDeferredEquipmentFact,input:SheetDeferredEquipmentResolutionInput):void {
 const associations=input.facts.associations.filter(a=>a.role==='classGuide'&&a.classId===pending.classId);
 const facts=input.facts.classGuides.filter(g=>g.classId===pending.classId);
 if(associations.length!==1||facts.length!==1)throw new Error('Missing/ambiguous pending guide fact');
 if(!equal(associations[0].span,pending.span)||!equal(facts[0].span,pending.span))throw new Error('Pending guide span mismatch');
}
function assertPendingSuggestion(pending:SheetDeferredEquipmentFact,guide:Extract<SheetSectionFact,{role:'classGuide'}>):void {
 const matches=guide.fields.filter(f=>f.value.kind==='suggestedWeapon'&&f.value.slot===pending.slot);
 if(pending.reason!=='pendingCanonicalWeapon'||matches.length!==1||matches[0].value.kind!=='suggestedWeapon'
  ||matches[0].value.sourceName!==pending.sourceName)throw new Error('Inconsistent pending suggestion');
}
function deferredLoadouts(input:SheetDeferredEquipmentResolutionInput,driver:CompilerRecordGrammar,association:Association):Map<string,NonNullable<PackClassSourceRecord['suggestedLoadout']>> {
 const seen=new Set<string>(),loadouts=new Map<string,NonNullable<PackClassSourceRecord['suggestedLoadout']>>();
 for(const pending of input.facts.deferredEquipment) {
  const key=pending.classId+':'+pending.slot;if(seen.has(key))throw new Error('Duplicate pending equipment slot');seen.add(key);
  const guide=pendingGuide(pending,input,driver);assertPendingSuggestion(pending,guide);
  const cls=association.named('classes',guide.detectedName);if(cls.collection!=='classes')throw new Error('Invalid pending class');
  const loadout=association.loadout(cls.record,guide.fields,guide.span);
  if(!loadout||association.facts.deferredEquipment.length)throw new Error('Deferred equipment remains unresolved');
  association.assertGuide(cls.record,{suggestedLoadout:loadout});
  const fact=input.facts.classGuides.find(g=>g.classId===pending.classId)!;
  if(fact.suggestedLoadout!==undefined)assertEqual(fact.suggestedLoadout,loadout,'pending guide loadout');
  const prior=loadouts.get(pending.classId);if(prior)assertEqual(prior,loadout,'pending whole loadout');loadouts.set(pending.classId,loadout);
 }
 return loadouts;
}
export function resolveDeferredSheetEquipment(input:SheetDeferredEquipmentResolutionInput,driver:CompilerRecordGrammar):SheetAssociationResult {
 if(!input.facts.deferredEquipment.length)return Object.freeze({reconstruction:input.reconstruction,facts:input.facts});
 const association=new Association({rules:input.reconstruction,sources:input.sources},driver);
 const loadouts=deferredLoadouts(input,driver,association);
 const records=association.records.map(entry=>entry.collection==='classes'&&loadouts.has(entry.record.id)
  ?{collection:'classes' as const,record:{...entry.record,suggestedLoadout:loadouts.get(entry.record.id)}}:entry);
 const facts=structuredClone(input.facts);
 const classGuides=facts.classGuides.map(guide=>loadouts.has(guide.classId)?{...guide,suggestedLoadout:loadouts.get(guide.classId)}:guide);
 const reconstruction=Object.freeze({...input.reconstruction,records:freezeData(records),requestedRoutes:Object.freeze([...input.reconstruction.requestedRoutes]),
  ...(input.reconstruction.advancement===undefined?{}:{advancement:freezeData(structuredClone(input.reconstruction.advancement))})});
 return Object.freeze({reconstruction,facts:freezeData({...facts,classGuides,deferredEquipment:[]})});
}

function legacySheetSource(driver:CompilerRecordGrammar,sourceId:string):boolean {
 if(!('sources' in driver)||!Array.isArray(driver.sources))return false;
 return driver.sources.some(s=>s.id===sourceId&&s.role==='characterSheets');
}
function sheetSemantics(section:SheetSectionFact):string {return JSON.stringify(section,(key,value)=>key==='span'?undefined:value);}
function coalescedClassSection(association:Association,section:SheetSectionFact):boolean {
 if(section.role==='classGuide')return true;
 return association.records.some(entry=>entry.collection==='classes'&&entry.record.name.toLowerCase()===section.detectedName.toLowerCase());
}
function coalescedSection(association:Association,section:SheetSectionFact,seen:Map<string,string>):void {
 if(!coalescedClassSection(association,section)){association.section(section);return;}
 const key=section.role+':'+section.detectedName.toLowerCase(),semantics=sheetSemantics(section),previous=seen.get(key);
 if(previous===undefined){seen.set(key,semantics);association.section(section);return;}
 assertEqual(previous,semantics,'duplicate whole class guide');
 const validation=new Association(association.input,association.driver,association.contributors,association.authorizedRules,association.captureSections,association.identityMatcher);
 validation.section(section);
 for(const [key,parts]of validation.parts)association.parts.set(key,parts);
 association.capturedContributors.push(...validation.capturedContributors);
}
function sourceAssociation(input:SourceSheetAssociationInput,grammar:CompilerRecordGrammar,authorizedRules:ReadonlySet<string>,captureSections=false,identityMatcher?:ReviewedSheetIdentityMatcher):Association {
 const ids=new Set<string>();
 for(const entry of input.rules.records){const key=entry.collection+':'+entry.record.id;if(ids.has(key))throw Error('Ambiguous duplicate canonical record');ids.add(key);}
 const sources=new Set<string>(),seen=new Map<string,string>();const association=new Association(input,grammar,input.contributors,authorizedRules,captureSections,identityMatcher);
 for(const source of [...input.sources].sort((a,b)=>a.sourceId.localeCompare(b.sourceId))){
  if(sources.has(source.sourceId))throw Error('Duplicate sheet source');sources.add(source.sourceId);
  for(const section of source.sections)associateSourceSection(association,section,seen);
 }
 return association;
}

export function associateSourceSheets(input:SourceSheetAssociationInput,grammar:CompilerRecordGrammar,identityMatcher?:ReviewedSheetIdentityMatcher):SheetAssociationResult {
 return sourceAssociation(input,grammar,new Set(),false,identityMatcher).finish();
}

function mergeContributors(rows:readonly SourceRecordContributor[]):readonly SourceRecordContributor[] {
 const targets=new Map<string,SourceRecordContributor>();
 for(const row of rows){
  const key=compatibilityTargetKey(row.target),previous=targets.get(key);
  const sources=new Map((previous?.sources??[]).map(source=>[sourcePartKey(source),source]));
  for(const source of row.sources)sources.set(sourcePartKey(source),source);
  targets.set(key,{target:row.target,sources:[...sources.values()]});
 }
 return [...targets.values()];
}
export function associateCompatibleSourceSheets(input:SourceSheetAssociationInput,grammar:CompilerRecordGrammar,authorizedRules:ReadonlySet<string>,identityMatcher?:ReviewedSheetIdentityMatcher):import('../contracts/sheets').SourceSheetAssociationResult {
 const association=sourceAssociation(input,grammar,authorizedRules,true,identityMatcher);
 const result=association.finish();
 return Object.freeze({...result,contributors:freezeData(structuredClone(mergeContributors([...input.contributors,...association.capturedContributors])))});
}

function associateSourceSection(association:Association,section:SheetSectionFact,seen:Map<string,string>):void {
 try{coalescedSection(association,section,seen);}catch(error){throw sourceDiagnostic('invalid-content',error instanceof Error?error.message:String(error),section.span.sourceId,'associate');}
}
