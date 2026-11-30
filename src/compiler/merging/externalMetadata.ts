import type {DeepReadonly} from '../../app/types';
import type {CompilerRecordGrammar}from'../driver/SourceInterpretationDriver';
import {readBoundModuleFields,moduleDisplayPatterns}from'./featureMetadata';
import {readCompanionData,assertCompanionReferences}from'./companionMetadata';
import type {RecordReconstructionResult,ReconstructedPackRecord,PackExternalSectionSourceRecord,PackExternalSetupFieldSourceRecord,PackExternalOptionSourceRecord} from '../contracts/records';
import type {InterpretedMetadataRecord,InterpretedMetadataContext,ExternalMetadataPatch} from '../contracts/metadata';
import {closed,string,strings} from './metadataValidation';
import {MetadataDisplayBindings,boundText,readReviewedLiteral} from './metadataBindings';
import {sourcePartKey} from '../reconstruction/recordIdentity';
const root='externalRulesSections';
type ExternalRow<C extends string>=Extract<InterpretedMetadataRecord,{target:{collection:C}}>;
function isExternalRow<C extends string>(row:InterpretedMetadataRecord,collection:C):row is ExternalRow<C>{return row.target.collection===collection;}
function member<const T extends string>(value:unknown,values:readonly T[]):T {const text=string(value);const match=values.find(v=>v===text);if(!match)throw new Error('Unsupported external kind/input');return match;}
export function readExternalData(value:unknown,row:InterpretedMetadataContext,r:RecordReconstructionResult,driver:CompilerRecordGrammar):ExternalMetadataPatch {
 const collection=row.target.collection;
 if(collection===root)return sectionData(value,row,r,driver);
 if(collection===root+'.options')return optionData(value,row,r,driver);
 if(collection===root+'.levelUpOptions'){const b=externalDisplays(row,r,driver),d=readBoundModuleFields(value,b);if(!Object.keys(d).length)throw new Error('Empty training metadata');b.finish();return d;}
 if(collection===root+'.sections')return subsectionData(value);
 if(collection===root+'.setupFields')return fieldData(value);
 throw new Error('Unsupported external target fields');
}
function externalDisplayPatterns(){return[...moduleDisplayPatterns,/^(runtimeMode|createsRuntimeProfile)\.defaultLabel$/u,/^(setupGuidance|experiences|attack|stress)\.text$/u,/^(traitBonus\.trait|attack\.(range|trait|damage))$/u,/^(experiences\.examples|stress\.(rules|recoveryRules))\[sourceOrder=[1-9][0-9]*\]$/u];}
function externalDisplays(row:InterpretedMetadataContext,r:RecordReconstructionResult,driver:CompilerRecordGrammar):MetadataDisplayBindings{return new MetadataDisplayBindings(row,r,driver,externalDisplayPatterns());}
function sectionData(value:unknown,row:InterpretedMetadataContext,r:RecordReconstructionResult,driver:CompilerRecordGrammar):ExternalMetadataPatch {
 const b=externalDisplays(row,r,driver);const v=closed(value,['kind'],['runtimeMode','createsRuntimeProfile','setupGuidance','experiences','attack','stress','trainingAllowance']);
 if(v.createsRuntimeProfile!==undefined){const result=readCompanionData(value,b);b.finish();return result;}
 const d=closed(value,['kind'],['runtimeMode']),kind=member(d.kind,['optionCatalog','subsystemSheet','rulesReference']);if(d.runtimeMode===undefined){b.finish();return{kind};}
 if(kind!=='optionCatalog')throw new Error('Runtime mode requires option catalog kind');const mode=closed(d.runtimeMode,['kind']);if(mode.kind!=='alternateForm')throw new Error('Unsupported external runtime mode');
 const result={kind,runtimeMode:{kind:'alternateForm' as const,defaultLabel:b.text('runtimeMode.defaultLabel')}};b.finish();return result;
}
function optionData(value:unknown,row:InterpretedMetadataContext,r:RecordReconstructionResult,driver:CompilerRecordGrammar):ExternalMetadataPatch {
 const d=closed(value,['kind'],['traitBonus','evasionBonus','attack','enhancements']),kind=member(d.kind,['fixed','evolved','hybrid']),b=externalDisplays(row,r,driver);
 const result={kind,...optionStats(d,b),...readBoundModuleFields(d.enhancements===undefined?{}:{enhancements:d.enhancements},b)};b.finish();return result;
}
function optionStats(d:Record<string,unknown>,b:MetadataDisplayBindings):Pick<PackExternalOptionSourceRecord,'traitBonus'|'evasionBonus'|'attack'> {
 if(d.traitBonus===undefined&&d.evasionBonus===undefined&&d.attack===undefined)return{};
 const trait=closed(d.traitBonus,['value']),attack=closed(d.attack,['damageType']);if(attack.damageType!=='physical')throw new Error('Invalid Beastform damage type');if(!Number.isInteger(trait.value)||!Number.isInteger(d.evasionBonus))throw new Error('Invalid option numeric stat');
 return{traitBonus:{value:Number(trait.value),trait:b.text('traitBonus.trait')},evasionBonus:Number(d.evasionBonus),attack:{damageType:'physical',range:b.text('attack.range'),trait:b.text('attack.trait'),damage:b.text('attack.damage')}};
}
function subsectionData(value:unknown):ExternalMetadataPatch {
 const d=closed(value,['kind'],['step']);const kind=member(d.kind,['setupStep','rules']);
 if(kind==='rules'){if(d.step!==undefined)throw new Error('Rules subsection forbids step');return{kind};}
 if(!Number.isSafeInteger(d.step)||Number(d.step)<1)throw new Error('Invalid setup step');return{kind,step:Number(d.step)};
}
function fieldData(value:unknown):ExternalMetadataPatch {
 const d=closed(value,['inputKind','required','options'],['semanticRole']);const inputKind=member(d.inputKind,['text','textarea','select']);const options=strings(d.options);
 if(typeof d.required!=='boolean'||new Set(options).size!==options.length)throw new Error('Invalid setup field options/required');if(inputKind==='select'&&!options.length)throw new Error('Empty select options');
 if(d.semanticRole!==undefined&&d.semanticRole!=='identityName')throw new Error('Unsupported setup field role');
 return{inputKind,required:d.required,options,...(d.semanticRole?{semanticRole:'identityName'}:{})};
}
export function externalSection(row:Pick<InterpretedMetadataContext,'target'>,records:readonly ReconstructedPackRecord[]):PackExternalSectionSourceRecord {
 const parents=row.target.parentIds;const id=row.target.collection===root?row.target.localId:parents[0];const matches=records.filter(r=>r.collection===root&&r.record.id===id);
 if(matches.length!==1||matches[0].collection!==root)throw new Error('Missing/ambiguous external section');
 if(parents.length!==(row.target.collection===root?0:row.target.collection===root+'.options.features'?2:1))throw new Error('Invalid external containment');return matches[0].record;
}
export function externalClassId(section:DeepReadonly<PackExternalSectionSourceRecord>,records:readonly DeepReadonly<ReconstructedPackRecord>[]):string {
 const link=section.sourceLink;validateSourceLink(section);
 const collection=link.sourceKind==='classFeature'?'classFeatures':link.sourceKind==='subclassFoundation'?'subclasses':'cards';const owners=records.filter(r=>r.collection===collection&&r.record.id===link.sourceId);
 if(owners.length!==1)throw new Error('Missing/ambiguous external link owner');const owner=owners[0];requireReference(owner,link.referenceText);
 if(owner.collection==='classFeatures'||owner.collection==='subclasses')return requireClass(owner.record.classId,records);
 if(owner.collection!=='cards'||owner.record.cardType!=='subclass')throw new Error('Invalid external linked card');return cardClass(owner.record.subclassId,records);
}
function validateSourceLink(section:DeepReadonly<PackExternalSectionSourceRecord>):void {
 const link=section.sourceLink;if(!['classFeature','subclassFoundation','subclassCard'].includes(link.sourceKind))throw new Error('Invalid external source link kind');if(link.externalSectionId!==section.id)throw new Error('Invalid external source link');
}
function requireReference(owner:DeepReadonly<ReconstructedPackRecord>,reference:string):void {
 if(!reference.trim())throw new Error('Missing external reference');
 const text=owner.collection==='subclasses'?owner.record.foundationFeatureText:('text' in owner.record?owner.record.text:undefined);
 if(!text?.includes(reference))throw new Error('External reference absent from declared source owner');
}
function cardClass(subclassId:string,records:readonly DeepReadonly<ReconstructedPackRecord>[]):string {const subs=records.filter(r=>r.collection==='subclasses'&&r.record.id===subclassId);if(subs.length!==1||subs[0].collection!=='subclasses')throw new Error('Invalid external card subclass');return requireClass(subs[0].record.classId,records);
}
function requireClass(id:string,records:readonly DeepReadonly<ReconstructedPackRecord>[]):string {if(records.filter(r=>r.collection==='classes'&&r.record.id===id).length!==1)throw new Error('Missing/ambiguous external class');return id;}
function assertExisting(record:object,patch:object):void {for(const [key,value]of Object.entries(patch)){const prior=Reflect.get(record,key);if(prior!==undefined&&JSON.stringify(prior)!==JSON.stringify(value))throw new Error('External metadata conflict');}}
function rootPatch(row:ExternalRow<'externalRulesSections'>,s:PackExternalSectionSourceRecord,r:RecordReconstructionResult):PackExternalSectionSourceRecord {
 const d=row.data;const patch={kind:d.kind,...(d.runtimeMode===undefined?{}:{runtimeMode:d.runtimeMode}),...(d.createsRuntimeProfile===undefined?{}:{createsRuntimeProfile:d.createsRuntimeProfile}),...(d.setupGuidance===undefined?{}:{setupGuidance:d.setupGuidance}),...(d.experiences===undefined?{}:{experiences:d.experiences}),...(d.attack===undefined?{}:{attack:d.attack}),...(d.stress===undefined?{}:{stress:d.stress}),...(d.trainingAllowance===undefined?{}:{trainingAllowance:d.trainingAllowance})};
 if(patch.runtimeMode)validateModeLabel(row,s,r);assertCompanionReferences(patch,s,r,externalClassId(s,r.records));assertExisting(s,patch);return{...s,...patch};
}
function validateModeLabel(row:InterpretedMetadataRecord,s:PackExternalSectionSourceRecord,r:RecordReconstructionResult):void {
 const binding=row.sourceBindings[0];if(row.sourceBindings.length!==1||binding.destination!=='runtimeMode.defaultLabel'||!binding.source||binding.source.part!=='name')throw new Error('Missing external mode label binding');
 const label=boundText(binding,r),expected={sourceId:row.sourceId,recordSet:row.recordSet,parentIds:[externalClassId(s,r.records)],localId:s.id};if(sourcePartKey(binding.source)!==sourcePartKey(expected)||binding.source.slice||label!==s.name)throw new Error('Wrong external label source');
}
function childPatch(row:InterpretedMetadataRecord,s:PackExternalSectionSourceRecord,r:RecordReconstructionResult):PackExternalSectionSourceRecord {
 const id=row.target.localId;
 if(row.target.collection===root+'.setupFields'){const fields=s.setupFields??[];if(fields.filter(x=>x.id===id).length!==1)throw new Error('Missing/ambiguous setup field');return{...s,setupFields:fields.map(x=>x.id===id?mergeField(row,x,r):x)};}
 if(isExternalRow(row,'externalRulesSections.options'))return optionPatch(row,s);
 if(isExternalRow(row,'externalRulesSections.levelUpOptions'))return trainingPatch(row,s);
 if(row.sourceBindings.length)throw new Error('Unexpected external child binding');return subsectionPatch(row,s);
}
function optionPatch(row:ExternalRow<'externalRulesSections.options'>,s:PackExternalSectionSourceRecord):PackExternalSectionSourceRecord {const id=row.target.localId,options=s.options??[];if(options.filter(x=>x.id===id).length!==1)throw new Error('Missing/ambiguous option');const d=row.data,patch={kind:d.kind,...(d.traitBonus===undefined?{}:{traitBonus:d.traitBonus}),...(d.evasionBonus===undefined?{}:{evasionBonus:d.evasionBonus}),...(d.attack===undefined?{}:{attack:d.attack}),...(d.enhancements===undefined?{}:{enhancements:d.enhancements})};return{...s,options:options.map(x=>{if(x.id!==id)return x;assertExisting(x,patch);return{...x,...patch};})};}
function trainingPatch(row:ExternalRow<'externalRulesSections.levelUpOptions'>,s:PackExternalSectionSourceRecord):PackExternalSectionSourceRecord {const id=row.target.localId,options=s.levelUpOptions??[];if(options.filter(x=>x.id===id).length!==1)throw new Error('Missing/ambiguous training');const d=row.data,patch={...(d.enhancements===undefined?{}:{enhancements:d.enhancements}),...(d.enhancementRequestTemplates===undefined?{}:{enhancementRequestTemplates:d.enhancementRequestTemplates})};return{...s,levelUpOptions:options.map(x=>{if(x.id!==id)return x;assertExisting(x,patch);return{...x,...patch};})};}
function subsectionPatch(row:InterpretedMetadataRecord,s:PackExternalSectionSourceRecord):PackExternalSectionSourceRecord {
 const id=row.target.localId;
 const sections=s.sections??[];if(sections.filter(x=>x.id===id).length!==1)throw new Error('Missing/ambiguous subsection');return{...s,sections:sections.map(x=>{if(x.id!==id)return x;if(row.data.kind==='rules'&&x.step!==undefined)throw new Error('Source setup step cannot become rules');if(row.data.kind==='setupStep'&&x.step!==row.data.step)throw new Error('Setup step source conflict');const patch={kind:row.data.kind as 'setupStep'|'rules',...(row.data.step?{step:row.data.step}:{})};assertExisting(x,patch);return{...x,...patch};})};
}
function fieldSource(row:InterpretedMetadataRecord,r:RecordReconstructionResult):string {
 const parents=[externalClassId(externalSection(row,r.records),r.records),...row.target.parentIds];const parts=r.sourceParts.get(sourcePartKey({sourceId:row.sourceId,recordSet:row.recordSet,parentIds:parents,localId:row.recordId}));if(!parts)throw new Error('Missing source setup cue');
 validateFieldRole(row,parts.name);
 if(row.data.inputKind==='select')validateSelect(row,parts.text);return parts.text;
}
function validateFieldRole(row:InterpretedMetadataRecord,name:string):void {
 if(row.data.semanticRole&&!row.target.localId.endsWith(':value'))throw new Error('Wrong source name role');
 if(row.target.localId==='attack:damageType'&&row.data.inputKind!=='select')throw new Error('Damage type input requires select');
 if(row.target.localId!=='attack:damageType'&&row.data.inputKind!=='text')throw new Error('Source setup role requires text input');
 if(row.data.semanticRole&&!/give (?:them|it) a name/iu.test(name))throw new Error('Wrong source name role');
}
function validateSelect(row:InterpretedMetadataRecord,text:string):void {if(row.data.options?.join(',')!=='physical,magic'||!/physical or magic/iu.test(text))throw new Error('Wrong source physical/magic choices');}
function fieldCaptions(row:InterpretedMetadataRecord,r:RecordReconstructionResult):{label:string;helpText:string} {
 if(row.sourceBindings.length!==2)throw new Error('Missing reviewed setup display');const bound=new Map<string,string>();
 for(const b of row.sourceBindings){if(!['label','helpText'].includes(b.destination)||bound.has(b.destination))throw new Error('Invalid setup caption destination');bound.set(b.destination,readReviewedLiteral(b,row,r));}
 return{label:bound.get('label')!,helpText:bound.get('helpText')!};
}
function mergeField(row:InterpretedMetadataRecord,field:PackExternalSetupFieldSourceRecord,r:RecordReconstructionResult):PackExternalSetupFieldSourceRecord {
 fieldSource(row,r);const patch={inputKind:row.data.inputKind,required:row.data.required,options:row.data.options,...(row.data.semanticRole?{semanticRole:row.data.semanticRole}:{}),...fieldCaptions(row,r)};assertExisting(field,patch);return{...field,...patch};
}
export function mergeExternal(row:InterpretedMetadataRecord,r:RecordReconstructionResult,records:ReconstructedPackRecord[]):boolean {
 if(!row.target.collection.startsWith(root))return false;const s=externalSection(row,records);externalClassId(s,records);const record=isExternalRow(row,'externalRulesSections')?rootPatch(row,s,r):childPatch(row,s,r);const index=records.findIndex(e=>e.collection===root&&e.record.id===s.id);records[index]={collection:root,record};return true;
}
