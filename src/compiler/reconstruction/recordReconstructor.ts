import {aggregateSources} from './sourceAggregation';
import {SourceItems} from './sourceItems';
import {validatedFormatDriver} from '../normalization/formatDetector';
import type {CompilerFormatDriver,CompilerRecordGrammar} from '../driver/SourceInterpretationDriver';
import type {BoundNormalizedMarkdownReader,SourceContributionReconstructor,SourceContributionInput,SourceRecordContribution,SourceAggregationInput,SourceAggregationResult} from '../contracts/source';
import type { SourceInterpretationDriver } from '../driver/SourceInterpretationDriver';
import type { CapturedSourceParts,SourcePartSelector,NormalizedSourceBlock,NormalizedMarkdownReader,ReadNormalizedSourceInput,SourceRecordReconstructor } from '../contracts/source';
import type { ReconstructedPackRecord,RecordReconstructionResult } from '../contracts/records';
import { canonicalName,recordId,sourcePartKey,freezeData,recordGrammar,sourceDiagnostic } from './recordIdentity';
import { readonlySourceParts } from './sourcePartsLookup';
import { weaponRecord,armorRecord } from './equipmentRecords';
import { ProseRecords } from './proseRecords';
import {ExternalRecords} from './externalRecords';
import { ClassRecords } from './classRecords';
const pairs=[['communities','communities.features'],['weapons','weapons.features'],['armors','armors.features'],['ancestries','ancestries.features'],['transformations','transformations.features','transformations.questions'],['domainCards','domainCards.contentBlocks'],['classes','classes.hopeFeature','classes.backgroundQuestions','classes.connectionQuestions','classes.features','classes.subclasses','classes.subclasses.stageCards']] as const;
const routeDefinitions:Readonly<Record<string,{locator:string;idRule:string;emits:string|readonly string[]}>>={
  'classes.externalSections':{"locator":"trailingReferencedUpperHeading","idRule":"nameSlug","emits":"externalRulesSections"},
  'classes.externalSections.options':{"locator":"externalOptionHeadingOrRow","idRule":"parentLocalOption","emits":"externalRulesSections.options"},
  'classes.externalSections.options.features':{"locator":"namedFeatureWithinOption","idRule":"parentLocalFeature","emits":"externalRulesSections.options.features"},
  'classes.externalSections.sections':{"locator":"externalSubsectionHeading","idRule":"parentLocalSection","emits":"externalRulesSections.sections"},
  'classes.externalSections.setupFields':{"locator":"externalSetupFieldLine","idRule":"parentLocalField","emits":"externalRulesSections.setupFields"},
  'classes.externalSections.levelUpOptions':{"locator":"externalLevelUpChoiceRow","idRule":"parentLocalOption","emits":"externalRulesSections.levelUpOptions"},
  classes:{locator:'upperHeadingBeforeDomainsLine',idRule:'nameSlug',emits:'classes'},
  'classes.hopeFeature':{locator:'classHopeFeatureSpan',idRule:'parentSingleton',emits:'classes.hopeFeature'},
  'classes.backgroundQuestions':{locator:'classQuestionBullets',idRule:'parentKindOrdinal',emits:'classes.backgroundQuestionPrompts'},
  'classes.connectionQuestions':{locator:'classQuestionBullets',idRule:'parentKindOrdinal',emits:'classes.connectionQuestionPrompts'},
  'classes.features':{locator:'namedEntriesBetweenClassFeatureAndSubclassHeadings',idRule:'parentNameSlug',emits:'classFeatures'},
  'classes.subclasses':{locator:'upperHeadingBeforePlayTheLine',idRule:'nameSlug',emits:'subclasses'},
  'classes.subclasses.stageCards':{locator:'stageFeatureHeadings',idRule:'subclassStageCard',emits:'cards'},
  traits:{locator:'traitEntries',idRule:'nameSlug',emits:'traits'},
  domains:{locator:'upperHeadingWithAccessSentence',idRule:'nameSlug',emits:'domains'},
  ancestries:{locator:'upperHeadingBeforeAncestryFeatures',idRule:'nameSlug',emits:'ancestries'},
  'ancestries.features':{locator:'capitalizedNameColon',idRule:'parentNameSlug',emits:'ancestries.features'},
  transformations:{locator:'upperHeadingBeforeTransformationFeatures',idRule:'nameSlug',emits:'transformations'},
  'transformations.features':{locator:'capitalizedNameColonBeforeQuestions',idRule:'parentNameSlug',emits:'transformations.features'},
  'transformations.questions':{locator:'bulletsAfterHeading',idRule:'parentQuestionPromptSlug',emits:'transformations.questions'},
  conditions:{locator:'upperHeadingsBetweenMarkers',idRule:'nameSlug',emits:'conditions'},
  domainCards:{locator:'levelMetadataUnderDomainHeading',idRule:'domainCard',emits:'cards'},
  'domainCards.contentBlocks':{locator:'cardBodyBlocks',idRule:'parentOrdinal',emits:'cards.contentBlocks'},
  wheelchairWeapons:{locator:'wheelchairTableRows',idRule:'nameSlug',emits:'weapons'},
  equipmentItems:{locator:'lootTableRows',idRule:'nameSlug',emits:'items'},
  starterGearItems:{locator:'startingInventoryNamedItems',idRule:'normalizedItemName',emits:'items'},
  classItems:{locator:'classItemsChoiceRows',idRule:'nameSlug',emits:'items'},
  characterCreationStartingValues:{locator:'characterStartingValueSentences',idRule:'sourceScopedSingleton',emits:['classes.startingStressSlots','classes.startingHope']},
  characterCreationStartingEquipment:{locator:'stepHeadingBullets',idRule:'sourceScopedSingleton',emits:'classes.startingInventory'},
  communities:{locator:'upperHeadingBeforeCommunityFeature',idRule:'nameSlug',emits:'communities'},
  'communities.features':{locator:'capitalizedNameColon',idRule:'parentNameSlug',emits:'communities.feature'},
  weapons:{locator:'weaponTableRows',idRule:'nameSlug',emits:'weapons'},
  'weapons.features':{locator:'namedEquipmentFeatureClauses',idRule:'parentOrdinal',emits:'weapons.features'},
  armors:{locator:'armorTableRows',idRule:'nameSlug',emits:'armors'},
  'armors.features':{locator:'namedEquipmentFeatureClauses',idRule:'parentOrdinal',emits:'armors.features'},
};
function checkRoute(driver:CompilerRecordGrammar,key:string):void {
  const expected=routeDefinitions[key];const configured=driver.parser.recordSets.filter(route=>route.key===key);
  if (!expected || configured.length!==1) throw new Error('Unsupported/ambiguous driver route');
  const route=configured[0];
  if (['locator','idRule','emits'].some(field=>JSON.stringify(route[field as keyof typeof expected])!==JSON.stringify(expected[field as keyof typeof expected]))) throw new Error('Misconfigured driver route');
  checkMarkers(key,route);checkExternalCues(key,route);
}
function checkMarkers(key:string,route:CompilerRecordGrammar['parser']['recordSets'][number]):void {
  const required:Readonly<Record<string,readonly ('marker'|'heading'|'startMarker'|'endMarker')[]>>={characterCreationStartingEquipment:['marker','heading'],characterCreationStartingValues:['startMarker','endMarker'],starterGearItems:['startMarker','endMarker'],classItems:['marker'],communities:['marker'],transformations:['marker'],'transformations.questions':['heading'],'transformations.features':['endMarker'],conditions:['startMarker','endMarker'],'classes.backgroundQuestions':['marker'],'classes.connectionQuestions':['marker']};
  for (const field of required[key] ?? []) if (!route[field]?.trim()) throw new Error('Missing driver structural marker');
  if (key==='ancestries' && !route.markers?.length) throw new Error('Missing ancestry markers');
}

function checkExternalCues(key:string,route:CompilerRecordGrammar['parser']['recordSets'][number]):void {
 const cues:Readonly<Record<string,readonly [string,string]>>={'classes.externalSections.options':['tierPattern','TIER <number>'],'classes.externalSections.setupFields':['stepPattern','STEP <number>:'],'classes.externalSections.levelUpOptions':['headingPattern','LEVELING UP']};
 const cue=cues[key];if(cue&&route[cue[0] as 'tierPattern']!==cue[1])throw new Error('Unsupported external structural cue');
}
function checkScope(driver:CompilerRecordGrammar,routes:readonly string[]):void {
  if (routes.length===0 || new Set(routes).size!==routes.length) throw new Error('Invalid route scope');
  routes.forEach(route=>checkRoute(driver,route));
  checkItemDependencies(driver,routes);
  for (const group of pairs) if (group.some(route=>routes.includes(route)) && !group.every(route=>routes.includes(route))) throw new Error('Missing route dependency');
  if (routes.includes('classes')) checkClassDependencies(driver,routes);
  checkExternalDependencies(routes);
  if (routes.includes('domainCards') && !routes.includes('domains')) throw new Error('Missing domain catalog dependency');
}
function checkExternalDependencies(routes:readonly string[]):void {
 const external=Object.keys(routeDefinitions).filter(key=>key.startsWith('classes.externalSections'));
 if(!external.some(key=>routes.includes(key)))return;
 if(!external.every(key=>routes.includes(key))||!routes.includes('classes'))throw new Error('Missing external route dependency');
}
function checkItemDependencies(driver:CompilerRecordGrammar,routes:readonly string[]):void {
 const dependencies:Readonly<Record<string,readonly string[]>>={classItems:['classes'],characterCreationStartingValues:['classes'],characterCreationStartingEquipment:['classes','classItems','starterGearItems','equipmentItems'],starterGearItems:['characterCreationStartingEquipment']};
 for(const key of routes)if(dependencies[key]?.some(route=>!routes.includes(route)))throw new Error('Missing item/starting dependency');
 checkItemTableHeaders(driver,routes);
}
function checkItemTableHeaders(driver:CompilerRecordGrammar,routes:readonly string[]):void {
 for(const [key,labels]of [['wheelchairWeapons',['Name','Tier','Trait','Range','Damage','Burden','Feature']],['equipmentItems',['ROLL','Loot','description']]]as const){if(!routes.includes(key))continue;const r=driver.parser.recordSets.find(r=>r.key===key)!;const actual=r.headers??r.header?.split(/\s+/u);if(JSON.stringify(actual?.map(x=>x.toLowerCase()))!==JSON.stringify(labels.map(x=>x.toLowerCase())))throw new Error('Invalid item table header contract');}
}
function checkClassDependencies(driver:CompilerRecordGrammar,routes:readonly string[]):void {
 if (!['domains','traits'].every(route=>routes.includes(route))) throw new Error('Missing class relationship dependencies');
 const items=driver.parser.recordSets.filter(route=>route.key==='classItems');
 if (items.length!==1 || items[0].locator!=='classItemsChoiceRows' || items[0].idRule!=='nameSlug' || items[0].emits!=='items' || items[0].marker!=='CLASS ITEMS') throw new Error('Invalid class-item reference contract');
}
function matchesHeaderCue(column:string,label:string):boolean {
  const aliases:Readonly<Record<string,string>>={thresholds:'base thresholds',score:'base score'};
  const cue=label.toLowerCase();const value=column.toLowerCase();return value===cue || value===aliases[cue];
}
interface PendingCommunity { readonly name:string; readonly id:string; description:string[]; sourceText:string[]; featureName:string; featureText:string[]; marked:boolean }
class ReconstructionFlow {
  readonly #external:ExternalRecords|null;readonly #local:boolean;readonly #driver:CompilerRecordGrammar;readonly #sourceId:string;readonly #routes:readonly string[];readonly #proseRecords:ProseRecords;readonly #classRecords:ClassRecords;readonly #sourceItems:SourceItems;
  readonly selectors:SourcePartSelector[]=[];
  readonly records=new Map<string,ReconstructedPackRecord>();readonly parts=new Map<string,CapturedSourceParts>();
  #region='';#coreClosed=false;readonly #seenRegions=new Set<string>();#tier=0;#slot:'primary'|'secondary'|null=null;#table:'weapons'|'armors'|null=null;#community:PendingCommunity|null=null;
  constructor(driver:CompilerRecordGrammar,sourceId:string,routes:readonly string[],local=false) {this.#local=local;this.#driver=driver;this.#sourceId=sourceId;this.#routes=routes;this.#sourceItems=new SourceItems(driver,routes,entry=>this.#register(entry),(selector,parts)=>this.#capture(selector,parts));const external=routes.includes('classes.externalSections')?new ExternalRecords(driver,entry=>this.#register(entry,true),(selector,parts)=>this.#capture(selector,parts),()=>[...this.records.values()],sourceId,local):null;this.#external=external;this.#classRecords=new ClassRecords(driver,entry=>this.#register(entry,true),(selector,parts)=>this.#capture(selector,parts),()=>[...this.records.values()],(id,name,choices,text)=>this.#sourceItems.classItems(id,name,choices,text),external,local);this.#proseRecords=new ProseRecords(driver,routes,entry=>this.#register(entry,true),(selector,parts)=>this.#capture(selector,parts),local);}
  accept(block:NormalizedSourceBlock):void {
    const handlers={heading:()=>this.#heading(block as Extract<NormalizedSourceBlock,{kind:'heading'}>),paragraph:()=>this.#prose((block as Extract<NormalizedSourceBlock,{kind:'paragraph'}>).text), 'list-item':()=>this.#prose(this.#listText(block as Extract<NormalizedSourceBlock,{kind:'list-item'}>)), 'table-header':()=>this.#header((block as Extract<NormalizedSourceBlock,{kind:'table-header'}>).columns), 'table-row':()=>this.#row((block as Extract<NormalizedSourceBlock,{kind:'table-row'}>).cells),complete:()=>this.#flushCommunity(),header:()=>{}};
    handlers[block.kind]();
    this.#sourceItems.accept(block,this.#region===this.#driver.parser.topLevelHeadings.equipment);
    if (block.kind!=='heading' || block.level!==2) {this.#proseRecords.accept(block);this.#classRecords.accept(block);}
  }
  completedRecords():readonly ReconstructedPackRecord[] {return freezeData(this.#sourceItems.finish([...this.records.values()],this.#local));}
  sourceFacts(){return {...this.#sourceItems.facts(this.#sourceId),...(this.#external?.facts()??{externalReferences:[],externalDefinitions:[]})};}
  #listText(block:Extract<NormalizedSourceBlock,{kind:'list-item'}>):string {return (block.marker==='-'?'•':block.marker)+' '+block.text;}
  #heading(block:Extract<NormalizedSourceBlock,{kind:'heading'}>):void {
    this.#table=null;
    if (block.level===2) {this.#majorHeading(block.text);return;}
    if (this.#region===this.#driver.parser.topLevelHeadings.communities) {this.#communityHeading(block);return;}
    this.#equipmentHeading(block.text);
  }
  #majorHeading(text:string):void {
    this.#flushCommunity();this.#region=this.#selectRegion(text.toUpperCase());this.#tier=0;this.#slot=null;this.#proseRecords.region(this.#region);this.#classRecords.region(this.#routes.includes('classes')&&this.#region===this.#driver.parser.topLevelHeadings.classes,this.#seenRegions.size===0);
  }
  #selectRegion(text:string):string {
    const headings=this.#driver.parser.topLevelHeadings;
    if (text===headings.runningAdventure) {this.#coreClosed=true;return '';}
    if (text===headings.appendix) {this.#coreClosed=true;return this.#firstRegion(text);}
    if (this.#coreClosed) return '';
    if (!['domains','classes','ancestries','transformations','coreMechanics','communities','equipment'].some(role=>headings[role]===text)) return '';
    return this.#firstRegion(text);
  }
  #firstRegion(text:string):string {if(this.#local&&this.#seenRegions.has(text))throw Error('Repeated complete document region');if (this.#seenRegions.has(text)) return '';this.#seenRegions.add(text);return text;}

  #communityHeading(block:Extract<NormalizedSourceBlock,{kind:'heading'}>):void {
    if (!this.#routes.includes('communities')) return;
    if (block.level===3) {this.#flushCommunity();this.#community={name:canonicalName(block.text),id:recordId(this.#driver,'communities',block.text),description:[],sourceText:[],featureName:'',featureText:[],marked:false};return;}
    if (!this.#community) return;
    this.#community.sourceText.push(block.text);
    if (block.text.toUpperCase()===this.#driver.parser.recordSets.find(route=>route.key==='communities')?.marker?.toUpperCase()) {this.#community.marked=true;return;}
    if (this.#community.marked) this.#featureHeading(block.text);
  }
  #featureHeading(text:string):void {
    const pending=this.#community!;
    if (pending.featureName) pending.featureText.push(text);
    else pending.featureName=text.replace(/:$/u,'');
  }
  #prose(text:string):void {
    const pending=this.#community;if (!pending) return;
    pending.sourceText.push(text);
    if (pending.marked && !pending.featureName) {
      const match=/^([^:]+): (.+)$/u.exec(text);if (!match) throw new Error('Missing named community feature');
      pending.featureName=match[1];pending.featureText.push(match[2]);return;
    }
    (pending.marked?pending.featureText:pending.description).push(text);
  }
  #equipmentHeading(text:string):void {
    if (this.#region!==this.#driver.parser.topLevelHeadings.equipment) return;
    const tier=/^TIER ([1-4])(?:\b|$)/u.exec(text);if (tier) this.#tier=Number(tier[1]);
    if (text.includes('PRIMARY WEAPON TABLES')) this.#slot='primary';
    if (text.includes('SECONDARY WEAPON TABLES')) this.#slot='secondary';
  }
  #header(columns:readonly string[]):void {
    this.#table=null;if (this.#region!==this.#driver.parser.topLevelHeadings.equipment) return;
    for (const route of ['weapons','armors'] as const) {
      const configured=this.#driver.parser.recordSets.find(r=>r.key===route)?.headers;
      if (this.#routes.includes(route) && configured?.length===columns.length && configured.every((label,i)=>matchesHeaderCue(columns[i],label))) this.#table=route;
    }
  }
  #row(cells:readonly string[]):void {
    if (!this.#table) return;
    const record=this.#table==='weapons'?weaponRecord(cells,this.#tier,this.#slot,this.#driver):armorRecord(cells,this.#tier,this.#driver);
    const entry={collection:this.#table,record} as ReconstructedPackRecord;this.#register(entry,true);
    this.#capture({recordSet:this.#table,parentIds:[],localId:record.id},{name:record.name,text:cells.at(-1) ?? ''});
    record.features.forEach((feature,i)=>this.#capture({recordSet:this.#table+'.features',parentIds:[record.id],sourceOrder:i+1},{name:feature.name,text:feature.text}));
  }
  #register(entry:ReconstructedPackRecord,complete=false):void {
    const key=entry.collection+':'+entry.record.id;const prior=this.records.get(key);
    if(prior&&complete&&this.#local)throw Error('Repeated complete source definition: '+key);
    if (prior && JSON.stringify(prior)!==JSON.stringify(entry)) throw new Error(`Conflicting canonical identity: ${key}`);
    this.records.set(key,freezeData(entry));
  }
  #capture(selector:Omit<SourcePartSelector,'sourceId'>,parts:CapturedSourceParts):void {
    const captured={...selector,sourceId:this.#sourceId};const key=sourcePartKey(captured);if(!this.parts.has(key))this.selectors.push(captured);const prior=this.parts.get(key);
    if (prior && JSON.stringify(prior)!==JSON.stringify(parts)) throw new Error('Conflicting source identity');
    this.parts.set(key,freezeData(parts));
  }
  #flushCommunity():void {
    const p=this.#community;if (!p) return;
    if (!p.marked || !p.featureName || !p.featureText.length) throw new Error('Incomplete community feature');
    const text=p.featureText.join(' ');const description=p.description.join(' ');const feature={id:recordId(this.#driver,'communities.features',p.featureName,p.name,p.id),name:p.featureName,text};
    this.#register({collection:'communities',record:{id:p.id,name:p.name,description,feature}},true);
    this.#capture({recordSet:'communities',parentIds:[],localId:p.id},{name:p.name,text:p.sourceText.join(' '),description});
    this.#capture({recordSet:'communities.features',parentIds:[p.id],localId:feature.id},{name:feature.name,text});this.#community=null;
  }
}
class RecordReconstructor implements SourceRecordReconstructor {
  readonly #reader:NormalizedMarkdownReader;readonly #driver:SourceInterpretationDriver;readonly #routes:readonly string[];
  constructor(reader:NormalizedMarkdownReader,driver:SourceInterpretationDriver,routes:readonly string[]) {this.#reader=reader;this.#driver=driver;this.#routes=Object.freeze([...routes]);}
  async reconstruct(input:ReadNormalizedSourceInput):Promise<RecordReconstructionResult> {
    if (input.sourceId!==this.#driver.parser.rulesSourceId) throw new Error('Unsupported reconstruction source');
    const flow=new ReconstructionFlow(this.#driver,input.sourceId,this.#routes);let completed=false;
    for await (const block of this.#reader.read(input)) {flow.accept(block);completed=block.kind==='complete';}
    if (!completed) throw new Error('Incomplete reconstruction source');
    return Object.freeze({requestedRoutes:this.#routes,records:flow.completedRecords(),sourceParts:readonlySourceParts(flow.parts)});
  }
}

function contributionHeader(block:NormalizedSourceBlock,input:SourceContributionInput,seen:boolean):boolean {
 if(block.kind!=='header'){if(!seen)throw Error('Missing contribution header');return seen;}
 if(seen||block.role!=='rules'||block.pdfSha256!==input.binding.pdfSha256)throw Error('Invalid contribution header');
 return true;
}
async function consumeContribution(reader:BoundNormalizedMarkdownReader,input:SourceContributionInput,flow:ReconstructionFlow):Promise<void> {
 input.signal?.throwIfAborted();
 let header=false,complete=false;
 for await(const block of reader.read(input)){
  input.signal?.throwIfAborted();
  if(block.sourceId!==input.sourceId||complete)throw Error('Invalid contribution stream identity/completion');
  header=contributionHeader(block,input,header);flow.accept(block);complete=block.kind==='complete';
 }
 input.signal?.throwIfAborted();
 if(!complete)throw Error('Incomplete contribution stream');
}
function contributionBinding(input:SourceContributionInput):void {
 if(input.binding.sourceId!==input.sourceId||input.binding.format!=='daggerheart-rules-v2'||!/^[a-f0-9]{64}$/u.test(input.binding.pdfSha256))throw Error('Invalid contribution binding');
}
class ContributionReconstructor implements SourceContributionReconstructor {
 readonly #reader:BoundNormalizedMarkdownReader;readonly #grammar:CompilerRecordGrammar;readonly #routes:readonly string[];
 constructor(reader:BoundNormalizedMarkdownReader,grammar:CompilerRecordGrammar,routes:readonly string[]){this.#reader=reader;this.#grammar=grammar;this.#routes=[...routes];}
 async reconstructContribution(input:SourceContributionInput):Promise<SourceRecordContribution>{
  input={...input,binding:{...input.binding}};const sourceId=input.sourceId;
  try{
   contributionBinding(input);
   const flow=new ReconstructionFlow(this.#grammar,sourceId,this.#routes,true);
   await consumeContribution(this.#reader,input,flow);
   const records=flow.completedRecords(),facts=flow.sourceFacts();
   if(!records.length&&Object.values(facts).every(entries=>!entries.length))throw Error('Empty source contribution');
   return freezeData({binding:input.binding,reconstruction:{requestedRoutes:this.#routes,records,sourceParts:readonlySourceParts(flow.parts)},observedRoutes:[...new Set(flow.selectors.map(s=>s.recordSet))],facts,partSelectors:flow.selectors});
  }catch(error){input.signal?.throwIfAborted();if(error instanceof Error&&error.name==='AbortError')throw error;throw sourceDiagnostic('invalid-content',error instanceof Error?error.message:String(error),sourceId,'normalize');}
 }
 aggregate(input:SourceAggregationInput):SourceAggregationResult {return aggregateSources(input,this.#grammar);}

}
export function createSourceRecordReconstructor(reader:BoundNormalizedMarkdownReader,driver:CompilerFormatDriver,routes:readonly string[]):SourceContributionReconstructor;
export function createSourceRecordReconstructor(reader:NormalizedMarkdownReader,driver:SourceInterpretationDriver,routes:readonly string[]):SourceRecordReconstructor;
export function createSourceRecordReconstructor(reader:NormalizedMarkdownReader,driver:SourceInterpretationDriver|CompilerFormatDriver,routes:readonly string[]):SourceRecordReconstructor|SourceContributionReconstructor {
 if(driver.schemaVersion===3){const grammar=recordGrammar(validatedFormatDriver(driver),'rules');checkScope(grammar,routes);return new ContributionReconstructor(reader,grammar,routes);}
 checkScope(driver,routes);return new RecordReconstructor(reader,driver,routes);
}
