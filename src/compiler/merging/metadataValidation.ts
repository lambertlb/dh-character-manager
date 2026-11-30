import {readClassData} from './classMetadata';
import {readFeatureEquipmentData} from './featureEquipmentMetadata';
import {readCommonFeatureData}from'./featureMetadata';
import type {RecordReconstructionResult}from'../contracts/records';
import {readAdvancementData} from './advancementMetadata';
import {readExternalData} from './externalMetadata';
import {readItemData} from './itemMetadata';
import { isRecord } from '../../app/readModelParsing';
import type { InspectedEnhancementTemplateRecord,ScalarEnhancementTemplate,EnhancementTemplateDurationKind } from '../../app/types';
import type { CompilerRecordGrammar,SourceInterpretationDriver } from '../driver/SourceInterpretationDriver';
import type { SourceBindingSelector } from '../contracts/source';
import type { CanonicalTargetAddress,InterpretedMetadata,InterpretedMetadataRecord,InterpretedMetadataContext,InterpretedSourceBinding } from '../contracts/metadata';
export function closed(value:unknown,required:readonly string[],optional:readonly string[]=[]):Record<string,unknown> {
  if (!isRecord(value)) throw new Error('Expected metadata object');
  if (required.some(key=>!(key in value)) || Object.keys(value).some(key=>![...required,...optional].includes(key))) throw new Error('Unsupported/missing metadata field');
  return value;
}
export function string(value:unknown):string { if (typeof value!=='string' || !value.trim()) throw new Error('Expected nonempty metadata string');return value; }
export function array(value:unknown):unknown[] { if (!Array.isArray(value)) throw new Error('Expected metadata array');return value; }
export function strings(value:unknown):string[] { return array(value).map(string); }
function target(value:unknown):CanonicalTargetAddress {
  const t=closed(value,['collection','parentIds','localId']);return {collection:string(t.collection),parentIds:strings(t.parentIds),localId:string(t.localId)};
}
export function readSourcePartSelectorFields(value:unknown):Omit<import('../contracts/source').SourcePartSelector,'sourceId'> {
 const s=closed(value,['recordSet','parentIds'],['localId','sourceOrder']);
 if((s.localId===undefined)===(s.sourceOrder===undefined))throw Error('Ambiguous source selector');
 return {recordSet:string(s.recordSet),parentIds:strings(s.parentIds),...(s.localId!==undefined?{localId:string(s.localId)}:{sourceOrder:ordinal(s.sourceOrder)})};
}
export function readSourceBindingSelectorFields(value:unknown):Omit<SourceBindingSelector,'sourceId'> {
 const s=closed(value,['recordSet','parentIds','part'],['localId','sourceOrder','slice']);
 const {part,slice,...selector}=s;
 if(!['name','text','description','prompt'].includes(string(part)))throw Error('Unsupported source part');
 const out={...readSourcePartSelectorFields(selector),part:part as SourceBindingSelector['part']};
 if(slice===undefined)return out;
 const bounds=closed(slice,['start','end']);
 if(!Number.isInteger(bounds.start)||!Number.isInteger(bounds.end))throw Error('Invalid source slice');
 return {...out,slice:{start:bounds.start as number,end:bounds.end as number}};
}
function source(value:unknown):SourceBindingSelector {
 const s=closed(value,['sourceId','recordSet','parentIds','part'],['localId','sourceOrder','slice']);
 const {sourceId,...fields}=s;
 return {sourceId:string(sourceId),...readSourceBindingSelectorFields(fields)};
}
function ordinal(value:unknown):number {if (!Number.isInteger(value) || Number(value)<1) throw new Error('Invalid source order');return Number(value);}
export function readInterpretedSourceBinding(value:unknown):InterpretedSourceBinding {
 const b=closed(value,['destination'],['source','reviewedLiteral']);if((b.source===undefined)===(b.reviewedLiteral===undefined))throw new Error('Ambiguous metadata binding');
 if(b.source!==undefined)return {destination:string(b.destination),source:source(b.source)};
 const literal=closed(b.reviewedLiteral,['value','basis']);return{destination:string(b.destination),reviewedLiteral:{value:string(literal.value),basis:string(literal.basis)}};
}
function itemData(value:unknown,row:InterpretedMetadataContext,r:RecordReconstructionResult,driver:CompilerRecordGrammar|SourceInterpretationDriver):InterpretedMetadataRecord['data'] {
 const d=closed(value,[],['itemType','classIds','starter','carriesSpells','maxStack','enhancements','runtimeActions']);const {enhancements,runtimeActions,...classification}=d;const item=readItemData(classification);
 if(enhancements===undefined&&runtimeActions===undefined)return item;
 const feature=readCommonFeatureData({...(enhancements===undefined?{}:{enhancements}),...(runtimeActions===undefined?{}:{runtimeActions})},row,r,driver);return{...item,...(feature.enhancements===undefined?{}:{enhancements:feature.enhancements}),...(feature.runtimeActions===undefined?{}:{runtimeActions:feature.runtimeActions})};
}
function recordData(value:unknown,row:InterpretedMetadataContext,r:RecordReconstructionResult,driver:CompilerRecordGrammar|SourceInterpretationDriver):InterpretedMetadataRecord['data'] {
 const collection=row.target.collection;
 if(collection.startsWith('advancement.'))return readAdvancementData(value,collection);
 if(collection.startsWith('externalRulesSections'))return readExternalData(value,row,r,driver);
 if(collection==='items')return itemData(value,row,r,driver);if(collection==='classes')return readClassData(value,row,r,driver);
 if(collection==='classFeatures'&&isRecord(value)&&value.equipmentDefinition!==undefined)return readFeatureEquipmentData(value,row,r,driver);
 return commonData(value,row,r,driver);
}
function commonData(value:unknown,row:InterpretedMetadataContext,r:RecordReconstructionResult,driver:CompilerRecordGrammar|SourceInterpretationDriver):InterpretedMetadataRecord['data'] {
 const f=readCommonFeatureData(value,row,r,driver),enhancements=f.enhancements;
 if(row.target.collection==='ancestries.features')return{enhancements,enhancementRequestTemplates:f.enhancementRequestTemplates};
 if(row.target.collection==='cards'||row.target.collection==='classFeatures')return{enhancements,runtimeActions:f.runtimeActions,buildChoices:f.buildChoices};
 if(row.target.collection==='classes.hopeFeature')return{enhancements,runtimeActions:f.runtimeActions};
 return{enhancements};
}
export function readInterpretedMetadataRecord(value:unknown,r:RecordReconstructionResult,driver:CompilerRecordGrammar|SourceInterpretationDriver,sourceIds:readonly string[]):InterpretedMetadataRecord {
 const v=closed(value,['sourceId','recordSet','recordId','target','data','sourceBindings']);
 const row:InterpretedMetadataContext={sourceId:string(v.sourceId),recordSet:string(v.recordSet),recordId:string(v.recordId),target:target(v.target),sourceBindings:array(v.sourceBindings).map(readInterpretedSourceBinding)};
 if(!sourceIds.includes(row.sourceId))throw Error('Unknown metadata source');
 validateProvenance(row,driver);
 // The closed collection-specific reader validates this correlation at the JSON boundary.
 return{...row,data:recordData(v.data,row,r,driver)} as InterpretedMetadataRecord;
}

export function readInterpretedMetadata(value:unknown,driver:SourceInterpretationDriver,reconstruction:RecordReconstructionResult):InterpretedMetadata {
  const m=closed(value,['schemaVersion','driverSchemaVersion','rulesVersion','records']);
  if (m.schemaVersion!==2 || m.driverSchemaVersion!==driver.schemaVersion || m.rulesVersion!==driver.rulesVersion) throw new Error('Invalid interpreted metadata versions');
  const records=array(m.records).map(v=>readInterpretedMetadataRecord(v,reconstruction,driver,driver.sources.map(s=>s.id)));records.forEach(row=>validateProvenance(row,driver));
  return {schemaVersion:2,driverSchemaVersion:2,rulesVersion:driver.rulesVersion,records};
}

function validateProvenance(row:InterpretedMetadataContext,driver:CompilerRecordGrammar):void {
  if (!['weapons','armors','communities.feature','ancestries.features','transformations.features','conditions','cards','classFeatures','classes.hopeFeature','classes','items','externalRulesSections','externalRulesSections.options','externalRulesSections.sections','externalRulesSections.setupFields','externalRulesSections.levelUpOptions','advancement.tiers','advancement.tiers.choice.options'].includes(row.target.collection)) throw new Error('Unsupported interpreted target fields');
  const route=driver.parser.recordSets.find(route=>route.key===row.recordSet);
  if (!route) throw new Error('Unknown metadata route');
  const emits=Array.isArray(route.emits)?route.emits:[route.emits];
  if (!emits.includes(row.target.collection)&&!(row.recordSet==='sharedAdvancement'&&row.target.collection==='advancement.tiers')) throw new Error('Metadata target does not match route emits');
}
