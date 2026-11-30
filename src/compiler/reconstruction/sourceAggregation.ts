import type {CompilerRecordGrammar} from '../driver/SourceInterpretationDriver';
import type {CanonicalTargetAddress} from '../contracts/metadata';
import type {SourceAggregationInput,SourceAggregationResult,SourceRecordContribution,SourcePartSelector,SourceRecordContributor,CapturedSourceParts} from '../contracts/source';
import type {ReconstructedPackRecord,RecordSourceFacts,StartingValuesSourceFact,StartingInventorySourceFact,ExternalDefinitionSourceFact,ExternalReferenceSourceFact,PackExternalSectionSourceRecord,PackExternalOptionSourceRecord} from '../contracts/records';
import {freezeData,sourceDiagnostic,sourcePartKey,recordId} from './recordIdentity';
import {readonlySourceParts} from './sourcePartsLookup';
import {stableStructuralEqual} from '../../app/managers/structuralEquality';

function invalid(sourceId:string,message:string):never {throw sourceDiagnostic('invalid-content',message,sourceId,'associate');}
function target(entry:ReconstructedPackRecord):CanonicalTargetAddress {return {collection:entry.collection,parentIds:[],localId:entry.record.id};}
function key(target:CanonicalTargetAddress):string {return JSON.stringify([target.collection,target.parentIds,target.localId]);}
function conflict(owner:CanonicalTargetAddress,sources:readonly string[]):never {
 const ids=[...new Set(sources)].sort();
 throw sourceDiagnostic('content-conflict','Conflicting source definition: '+owner.collection+'/'+owner.localId,ids[0],'associate',{owner,conflictingSourceIds:ids});
}
function validateIndex(contribution:SourceRecordContribution):void {
 const {binding,reconstruction,partSelectors}=contribution;
 if(binding.format!=='daggerheart-rules-v2'||!binding.sourceId||!/^[a-f0-9]{64}$/u.test(binding.pdfSha256))invalid(binding.sourceId,'Invalid contribution binding');
 const keys=new Set<string>();
 for(const selector of partSelectors){
  const id=sourcePartKey(selector);
  if(selector.sourceId!==binding.sourceId||keys.has(id)||!reconstruction.sourceParts.has(id))invalid(binding.sourceId,'Invalid source selector index');
  keys.add(id);
 }
 if(keys.size!==reconstruction.sourceParts.size)invalid(binding.sourceId,'Unindexed source parts');
}
function factSources(facts:RecordSourceFacts):readonly SourcePartSelector[] {
 return [...facts.startingValues,...facts.startingInventory,...facts.externalReferences,...facts.externalDefinitions].map(fact=>fact.source);
}
function validateFactIndex(contribution:SourceRecordContribution):void {
 const keys=new Set(contribution.partSelectors.map(sourcePartKey));
 for(const source of factSources(contribution.facts))if(!keys.has(sourcePartKey(source)))invalid(contribution.binding.sourceId,'Unindexed source fact');
}
function receivingRecord(selector:SourcePartSelector,records:readonly ReconstructedPackRecord[]):ReconstructedPackRecord|undefined {
 const direct:Readonly<Record<string,ReconstructedPackRecord['collection']>>={traits:'traits',domains:'domains',classes:'classes','classes.features':'classFeatures','classes.subclasses':'subclasses','classes.subclasses.stageCards':'cards',communities:'communities',ancestries:'ancestries',transformations:'transformations',conditions:'conditions',domainCards:'cards',weapons:'weapons',wheelchairWeapons:'weapons',armors:'armors',equipmentItems:'items',starterGearItems:'items',classItems:'items','classes.externalSections':'externalRulesSections'};
 const parent:Readonly<Record<string,ReconstructedPackRecord['collection']>>={'weapons.features':'weapons','armors.features':'armors','communities.features':'communities','ancestries.features':'ancestries','transformations.features':'transformations','transformations.questions':'transformations','classes.hopeFeature':'classes','classes.backgroundQuestions':'classes','classes.connectionQuestions':'classes','domainCards.contentBlocks':'cards'};
 const collection=direct[selector.recordSet]??parent[selector.recordSet];
 const id=direct[selector.recordSet]?selector.localId:selector.parentIds[0];
 if(!collection||!id)return;
 return records.find(entry=>entry.collection===collection&&entry.record.id===id);
}
function classNestedOwner(selector:SourcePartSelector,record:Extract<ReconstructedPackRecord,{collection:'classes'}>):CanonicalTargetAddress|undefined {
 const parents=[record.record.id];
 if(selector.recordSet==='classes.hopeFeature')return {collection:'classes.hopeFeature',parentIds:parents,localId:'hopeFeature'};
 const background=selector.recordSet==='classes.backgroundQuestions';
 const question=(background?record.record.backgroundQuestionPrompts:record.record.connectionQuestionPrompts)?.find(item=>item.id===selector.localId);
 return question?{collection:background?'classes.backgroundQuestionPrompts':'classes.connectionQuestionPrompts',parentIds:parents,localId:question.id}:undefined;
}
function nestedOwner(selector:SourcePartSelector,record:ReconstructedPackRecord):CanonicalTargetAddress {
 const parents=[record.record.id];
 if(record.collection==='classes')return classNestedOwner(selector,record)??target(record);
 if(record.collection==='ancestries'||record.collection==='transformations'){
  const feature=record.record.features.find(item=>item.id===selector.localId);
  if(feature)return {collection:record.collection+'.features',parentIds:parents,localId:feature.id};
 }
 if(record.collection==='communities'&&selector.recordSet==='communities.features')return {collection:'communities.feature',parentIds:parents,localId:record.record.feature.id};
 return target(record);
}
function ownerFor(selector:SourcePartSelector,records:readonly ReconstructedPackRecord[]):CanonicalTargetAddress|undefined {
 const receiver=receivingRecord(selector,records);return receiver?nestedOwner(selector,receiver):undefined;
}
function addContributor(map:Map<string,SourceRecordContributor>,owner:CanonicalTargetAddress,source:SourcePartSelector):void {
 const id=key(owner),previous=map.get(id);
 if(previous?.sources.some(item=>sourcePartKey(item)===sourcePartKey(source)))return;
 map.set(id,{target:owner,sources:[...(previous?.sources??[]),structuredClone(source)].sort((a,b)=>sourcePartKey(a).localeCompare(sourcePartKey(b)))});
}
function uniqueFact<T extends {readonly source:SourcePartSelector}>(facts:readonly T[],value:(fact:T)=>unknown,owner:CanonicalTargetAddress):T|undefined {
 const first=[...facts].sort((a,b)=>sourcePartKey(a.source).localeCompare(sourcePartKey(b.source)))[0];if(!first)return;
 if(facts.some(fact=>!stableStructuralEqual(value(fact),value(first))))conflict(owner,facts.map(fact=>fact.source.sourceId));
 return first;
}
function requireRecord(records:readonly ReconstructedPackRecord[],collection:ReconstructedPackRecord['collection'],id:string,sourceId:string):ReconstructedPackRecord {
 const matches=records.filter(entry=>entry.collection===collection&&entry.record.id===id);
 if(matches.length!==1)invalid(sourceId,'Unresolved '+collection+' reference: '+id);
 return matches[0];
}
function classReferences(entry:Extract<ReconstructedPackRecord,{collection:'classes'}>,records:readonly ReconstructedPackRecord[],sourceId:string):void {
 entry.record.domainIds.forEach(id=>requireRecord(records,'domains',id,sourceId));
 entry.record.subclassIds.forEach(id=>requireRecord(records,'subclasses',id,sourceId));
 entry.record.classFeatureIds.forEach(id=>requireRecord(records,'classFeatures',id,sourceId));
}
function recordReferences(entry:ReconstructedPackRecord,records:readonly ReconstructedPackRecord[],sourceId:string):void {
 switch(entry.collection){
 case 'classes':classReferences(entry,records,sourceId);return;
 case 'domains':entry.record.classIds.forEach(id=>requireRecord(records,'classes',id,sourceId));return;
 case 'classFeatures':requireRecord(records,'classes',entry.record.classId,sourceId);return;
 case 'subclasses':requireRecord(records,'classes',entry.record.classId,sourceId);if(entry.record.spellcastTraitId)requireRecord(records,'traits',entry.record.spellcastTraitId,sourceId);return;
 case 'cards':if(entry.record.cardType==='domain')requireRecord(records,'domains',entry.record.domainId,sourceId);return;
 }
}
function validateReferences(records:readonly ReconstructedPackRecord[],provenance:ReadonlyMap<string,SourceRecordContributor>):void {records.forEach(entry=>recordReferences(entry,records,provenance.get(key(target(entry)))?.sources[0]?.sourceId??''));}
function enrichedClass(entry:Extract<ReconstructedPackRecord,{collection:'classes'}>,records:readonly ReconstructedPackRecord[],values:StartingValuesSourceFact,inventory:StartingInventorySourceFact,provenance:Map<string,SourceRecordContributor>):ReconstructedPackRecord {
 const item=(itemId:string)=>{requireRecord(records,'items',itemId,inventory.source.sourceId);return {kind:'item' as const,itemId,quantity:1};};
 const startingInventory={take:inventory.take,choices:[{id:'starter-potion',choose:1,options:inventory.potionItemIds.map(item)},{id:entry.record.id+'-class-item',choose:1,options:(entry.record.classItemChoices??[]).map(item)}]};
 for(const field of ['startingStressSlots','startingHope'] as const)if(entry.record[field]!==undefined&&entry.record[field]!==values.values[field])conflict(target(entry),[values.source.sourceId,inventory.source.sourceId]);
 if(entry.record.startingInventory&&!stableStructuralEqual(entry.record.startingInventory,startingInventory))conflict(target(entry),[inventory.source.sourceId]);
 addContributor(provenance,target(entry),values.source);addContributor(provenance,target(entry),inventory.source);
 return {...entry,record:{...entry.record,...values.values,startingInventory}};
}
function requireStarting(records:readonly ReconstructedPackRecord[],values:StartingValuesSourceFact|undefined,inventory:StartingInventorySourceFact|undefined,provenance:Map<string,SourceRecordContributor>):void {
 const first=records.find(entry=>entry.collection==='classes');
 if(first&&(!values||!inventory))invalid(provenance.get(key(target(first)))?.sources[0]?.sourceId??'','Missing global starting source facts');
}
function allStartingProvenance(records:readonly ReconstructedPackRecord[],values:readonly StartingValuesSourceFact[],inventories:readonly StartingInventorySourceFact[],provenance:Map<string,SourceRecordContributor>):void {
 for(const entry of records)if(entry.collection==='classes')for(const fact of [...values,...inventories])addContributor(provenance,target(entry),fact.source);
}
function applyStarting(records:readonly ReconstructedPackRecord[],values:StartingValuesSourceFact|undefined,inventory:StartingInventorySourceFact|undefined,provenance:Map<string,SourceRecordContributor>):readonly ReconstructedPackRecord[] {
 requireStarting(records,values,inventory,provenance);
 if(!values||!inventory)return records;
 const sourceId=inventory.source.sourceId;
 const item=(itemId:string)=>{requireRecord(records,'items',itemId,sourceId);return {kind:'item' as const,itemId,quantity:1};};
 for(const grant of inventory.take)if(grant.kind==='item')requireRecord(records,'items',grant.itemId,sourceId);
 inventory.potionItemIds.forEach(item);
 return records.map(entry=>{
  if(entry.collection==='items'&&inventory.potionItemIds.includes(entry.record.id))return {...entry,record:{...entry.record,starter:true}};
  return entry.collection==='classes'?enrichedClass(entry,records,values,inventory,provenance):entry;
 });
}
function mergeContribution(contribution:SourceRecordContribution,grammar:CompilerRecordGrammar,records:Map<string,ReconstructedPackRecord>,parts:Map<string,CapturedSourceParts>,provenance:Map<string,SourceRecordContributor>):void {
 for(const entry of contribution.reconstruction.records){
  const owner=target(entry),id=key(owner),prior=records.get(id);
  if(prior&&!stableStructuralEqual(prior,entry))conflict(owner,[...(provenance.get(id)?.sources.map(source=>source.sourceId)??[]),contribution.binding.sourceId]);
  records.set(id,structuredClone(entry));
 }
 for(const selector of contribution.partSelectors){
  const id=sourcePartKey(selector);parts.set(id,structuredClone(contribution.reconstruction.sourceParts.get(id)!));
  const owner=ownerFor(selector,contribution.reconstruction.records);if(owner)addContributor(provenance,owner,structuredClone(selector));
 }
}


function externalName(value:string):string {return value.replace(/\s+(?:options|list|sheet)$/iu,'').replace(/\s+/gu,' ').trim().toLowerCase();}
function externalClass(ref:ExternalReferenceSourceFact,records:readonly ReconstructedPackRecord[]):Extract<ReconstructedPackRecord,{collection:'classes'}> {
 const owner=requireRecord(records,'classes',ref.classId,ref.source.sourceId);
 if(owner.collection!=='classes')invalid(ref.source.sourceId,'Invalid external class');
 if(ref.sourceKind==='classFeature'){
  const feature=requireRecord(records,'classFeatures',ref.sourceId,ref.source.sourceId);
  if(feature.collection!=='classFeatures'||feature.record.classId!==ref.classId)invalid(ref.source.sourceId,'External feature/class mismatch');
 }else validateExternalSubclass(ref,records);
 return owner;
}
function validateExternalSubclass(ref:ExternalReferenceSourceFact,records:readonly ReconstructedPackRecord[]):void {
 let subclassId=ref.sourceId;
 if(ref.sourceKind==='subclassCard'){
  const card=requireRecord(records,'cards',ref.sourceId,ref.source.sourceId);
  if(card.collection!=='cards'||card.record.cardType!=='subclass')invalid(ref.source.sourceId,'Invalid external subclass card');
  subclassId=card.record.subclassId;
 }
 const subclass=requireRecord(records,'subclasses',subclassId,ref.source.sourceId);
 if(subclass.collection!=='subclasses'||subclass.record.classId!==ref.classId)invalid(ref.source.sourceId,'External subclass/class mismatch');
}
function definitionSelectors(fact:ExternalDefinitionSourceFact):readonly SourcePartSelector[] {
 return [fact.source,...fact.parts.options.flatMap(option=>[...option.features,option.source]),...fact.parts.sections,...fact.parts.setupFields,...fact.parts.levelUpOptions];
}
function length(value:readonly unknown[]|undefined):number {return value?.length??0;}
function definitionCardinality(fact:ExternalDefinitionSourceFact):void {
 const data=fact.definition,p=fact.parts;
 const sizes=[[length(data.options),p.options.length],[length(data.sections),p.sections.length],[length(data.setupFields),p.setupFields.length],[length(data.levelUpOptions),p.levelUpOptions.length]];
 if(sizes.some(([a,b])=>a!==b))invalid(fact.source.sourceId,'External selector cardinality mismatch');
 for(const [index,option]of p.options.entries())if(length(data.options?.[index].features)!==option.features.length)invalid(fact.source.sourceId,'External feature selector cardinality mismatch');
}
function validateExternalSelector(selector:SourcePartSelector,sourceId:string,parts:ReadonlyMap<string,CapturedSourceParts>,used:Set<string>):void {
 const key=sourcePartKey(selector);
 if(selector.sourceId!==sourceId||selector.localId!==undefined||selector.parentIds.length||!Number.isSafeInteger(selector.sourceOrder)||(selector.sourceOrder??0)<1||!parts.has(key)||used.has(key))invalid(sourceId,'Invalid or aliased unbound external selector');
 used.add(key);
}
function validateDefinitionParts(fact:ExternalDefinitionSourceFact,parts:ReadonlyMap<string,CapturedSourceParts>,used:Set<string>):void {
 definitionCardinality(fact);validateChildOrder(fact);
 definitionSelectors(fact).forEach(selector=>validateExternalSelector(selector,fact.source.sourceId,parts,used));
 const root=parts.get(sourcePartKey(fact.source))!;
 if(root.name!==fact.definition.name||root.text!==fact.definition.text.replace(/\s+/gu,' ').trim())invalid(fact.source.sourceId,'External source body mismatch');
}
function externalOption(option:NonNullable<ExternalDefinitionSourceFact['definition']['options']>[number],root:string,rootName:string,grammar:CompilerRecordGrammar):PackExternalOptionSourceRecord {
 const id=recordId(grammar,'classes.externalSections.options',option.name,rootName,root);
 const {features,...base}=option;
 return {...base,id,...(features?{features:features.map(feature=>({...feature,id:recordId(grammar,'classes.externalSections.options.features',feature.name,option.name,id)}))}:{})};
}
function externalRecord(fact:ExternalDefinitionSourceFact,ref:ExternalReferenceSourceFact,records:readonly ReconstructedPackRecord[],grammar:CompilerRecordGrammar):PackExternalSectionSourceRecord {
 const owner=externalClass(ref,records),data=fact.definition;
 if(fact.sourceClassName&&fact.sourceClassName.toLowerCase()!==owner.record.name.toLowerCase())invalid(fact.source.sourceId,'External explicit class mismatch');
 const id=recordId(grammar,'classes.externalSections',data.name,owner.record.name,owner.record.id);
 const {options,levelUpOptions,...base}=data;
 return {...base,id,sourceLink:{externalSectionId:id,sourceKind:ref.sourceKind,sourceId:ref.sourceId,referenceText:ref.referenceText},
  ...(options?{options:options.map(option=>externalOption(option,id,data.name,grammar))}:{}),
  ...(levelUpOptions?{levelUpOptions:levelUpOptions.map(option=>({...option,id:recordId(grammar,'classes.externalSections.levelUpOptions',option.name,data.name,id)}))}:{})};
}
function aliasExternalPart(source:SourcePartSelector,suffix:string,parents:readonly string[],localId:string,owner:CanonicalTargetAddress,parts:Map<string,CapturedSourceParts>,provenance:Map<string,SourceRecordContributor>):void {
 if(source.recordSet!=='classes.externalSections'+suffix)invalid(source.sourceId,'External source route mismatch');
 const captured=parts.get(sourcePartKey(source));if(!captured)invalid(source.sourceId,'Missing external source part');
 const alias={sourceId:source.sourceId,recordSet:source.recordSet,parentIds:parents,localId};
 const previous=parts.get(sourcePartKey(alias));if(previous&&!stableStructuralEqual(previous,captured))conflict(owner,[source.sourceId]);
 parts.set(sourcePartKey(alias),structuredClone(captured));addContributor(provenance,owner,source);
}
function bindExternalParts(record:PackExternalSectionSourceRecord,fact:ExternalDefinitionSourceFact,ref:ExternalReferenceSourceFact,parts:Map<string,CapturedSourceParts>,provenance:Map<string,SourceRecordContributor>):void {
 const root=record.id,classId=ref.classId;
 aliasExternalPart(fact.source,'',[classId],root,{collection:'externalRulesSections',parentIds:[],localId:root},parts,provenance);
 for(const [index,option]of (record.options??[]).entries()){
  const sources=fact.parts.options[index];
  aliasExternalPart(sources.source,'.options',[classId,root],option.id,{collection:'externalRulesSections.options',parentIds:[root],localId:option.id},parts,provenance);
  for(const [i,feature]of (option.features??[]).entries())aliasExternalPart(sources.features[i],'.options.features',[classId,root,option.id],feature.id,{collection:'externalRulesSections.options.features',parentIds:[root,option.id],localId:feature.id},parts,provenance);
 }
 bindExternalLocalParts(record.sections??[],fact.parts.sections,'.sections',root,classId,parts,provenance);
 bindExternalLocalParts(record.setupFields??[],fact.parts.setupFields,'.setupFields',root,classId,parts,provenance);
 bindExternalLocalParts(record.levelUpOptions??[],fact.parts.levelUpOptions,'.levelUpOptions',root,classId,parts,provenance);
}
function bindExternalLocalParts(records:readonly {readonly id:string}[],sources:readonly SourcePartSelector[],suffix:string,root:string,classId:string,parts:Map<string,CapturedSourceParts>,provenance:Map<string,SourceRecordContributor>):void {
 records.forEach((record,index)=>aliasExternalPart(sources[index],suffix,[classId,root],record.id,{collection:'externalRulesSections'+suffix,parentIds:[root],localId:record.id},parts,provenance));
}
function putRecord(entry:ReconstructedPackRecord,sourceId:string,records:Map<string,ReconstructedPackRecord>,provenance:Map<string,SourceRecordContributor>):void {
 const owner=target(entry),previous=records.get(key(owner));
 if(previous&&!stableStructuralEqual(previous,entry))conflict(owner,[...(provenance.get(key(owner))?.sources.map(s=>s.sourceId)??[]),sourceId]);
 records.set(key(owner),entry);
}
function matchesDefinition(definition:ExternalDefinitionSourceFact,ref:ExternalReferenceSourceFact,records:readonly ReconstructedPackRecord[]):boolean {
 if(externalName(ref.referencedName)!==externalName(definition.definition.name))return false;
 if(!definition.sourceClassName)return true;
 return externalClass(ref,records).record.name.toLowerCase()===definition.sourceClassName.toLowerCase();
}
function validateSelectorOrder(sources:readonly SourcePartSelector[],sourceId:string):void {
 for(let i=1;i<sources.length;i++)if(sources[i].sourceOrder!<=sources[i-1].sourceOrder!)invalid(sourceId,'Invalid external source order');
}
function validateChildOrder(fact:ExternalDefinitionSourceFact):void {
 const p=fact.parts;
 for(const group of [p.options.map(o=>o.source),p.sections,p.setupFields,p.levelUpOptions,...p.options.map(o=>o.features)])validateSelectorOrder(group,fact.source.sourceId);
}
function resolveDefinition(definition:ExternalDefinitionSourceFact,references:readonly ExternalReferenceSourceFact[],grammar:CompilerRecordGrammar,records:Map<string,ReconstructedPackRecord>,parts:Map<string,CapturedSourceParts>,provenance:Map<string,SourceRecordContributor>,used:Set<string>):readonly ExternalReferenceSourceFact[] {
 validateDefinitionParts(definition,parts,used);
 const candidates=references.filter(ref=>matchesDefinition(definition,ref,[...records.values()]));
 const associations=new Map(candidates.map(ref=>[JSON.stringify([ref.classId,ref.sourceKind,ref.sourceId,ref.referenceText]),ref]));
 if(associations.size!==1)invalid(definition.source.sourceId,'Missing or ambiguous external definition reference');
 const ref=[...associations.values()][0],record=externalRecord(definition,ref,[...records.values()],grammar);
 putRecord({collection:'externalRulesSections',record},definition.source.sourceId,records,provenance);
 bindExternalParts(record,definition,ref,parts,provenance);return candidates;
}
function validateExternalOrphans(contributions:readonly SourceRecordContribution[],used:Set<string>):void {
 for(const contribution of contributions)for(const selector of contribution.partSelectors)if(selector.recordSet.startsWith('classes.externalSections')&&selector.sourceOrder!==undefined&&!used.has(sourcePartKey(selector)))invalid(selector.sourceId,'Orphan external source part');
}
function resolveExternal(contributions:readonly SourceRecordContribution[],grammar:CompilerRecordGrammar,records:Map<string,ReconstructedPackRecord>,parts:Map<string,CapturedSourceParts>,provenance:Map<string,SourceRecordContributor>):void {
 const definitions=contributions.flatMap(c=>c.facts.externalDefinitions),references=contributions.flatMap(c=>c.facts.externalReferences),used=new Set<string>(),matched=new Set<ExternalReferenceSourceFact>();
 for(const definition of definitions)resolveDefinition(definition,references,grammar,records,parts,provenance,used).forEach(ref=>matched.add(ref));
 for(const ref of references)if(!matched.has(ref))invalid(ref.source.sourceId,'Unresolved external reference: '+ref.referencedName);
 validateExternalOrphans(contributions,used);
}
export function aggregateSources(input:SourceAggregationInput,grammar:CompilerRecordGrammar):SourceAggregationResult {
 const records=new Map<string,ReconstructedPackRecord>(),parts=new Map<string,CapturedSourceParts>(),provenance=new Map<string,SourceRecordContributor>();
 const sourceIds=new Map<string,string>();const requested=new Set<string>();
 const values:StartingValuesSourceFact[]=[],inventories:StartingInventorySourceFact[]=[];
 for(const contribution of input.contributions){
  validateIndex(contribution);validateFactIndex(contribution);
  if(sourceIds.has(contribution.binding.sourceId))invalid(contribution.binding.sourceId,'Duplicate contribution source ID');
  sourceIds.set(contribution.binding.sourceId,contribution.binding.pdfSha256);
  contribution.reconstruction.requestedRoutes.forEach(route=>requested.add(route));
  values.push(...contribution.facts.startingValues);inventories.push(...contribution.facts.startingInventory);
  mergeContribution(contribution,grammar,records,parts,provenance);
 }
 resolveExternal(input.contributions,grammar,records,parts,provenance);
 const value=uniqueFact(values,fact=>fact.values,{collection:'classes',parentIds:[],localId:'startingValues'});
 const inventory=uniqueFact(inventories,({source:_,...fact})=>fact,{collection:'classes',parentIds:[],localId:'startingInventory'});
 const enriched=applyStarting([...records.values()],value,inventory,provenance);
 allStartingProvenance(enriched,values,inventories,provenance);
 validateReferences(enriched,provenance);
 const result=[...enriched].sort((a,b)=>a.collection.localeCompare(b.collection)||a.record.id.localeCompare(b.record.id));
 return Object.freeze({reconstruction:Object.freeze({records:freezeData(structuredClone(result)),sourceParts:readonlySourceParts(new Map([...parts].map(([k,v])=>[k,freezeData(v)]))),requestedRoutes:Object.freeze([...requested].sort())}),contributors:freezeData([...provenance.values()].sort((a,b)=>key(a.target).localeCompare(key(b.target))))});
}
