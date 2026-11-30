import {externalSection,externalClassId} from './externalMetadata';
import type {CompilerRecordGrammar} from '../driver/SourceInterpretationDriver';
import type {InterpretedMetadataContext} from '../contracts/metadata';
import type {RecordReconstructionResult,ReconstructedPackRecord} from '../contracts/records';
import type {SourcePartSelector} from '../contracts/source';
import {recordId} from '../reconstruction/recordIdentity';
function uniqueRecord(reconstruction:RecordReconstructionResult,collection:ReconstructedPackRecord['collection'],id:string):ReconstructedPackRecord {
 const matches=reconstruction.records.filter(entry=>entry.collection===collection&&entry.record.id===id);if(matches.length!==1)throw new Error('Missing/ambiguous canonical source owner');return matches[0];
}
function classFeatureParents(row:InterpretedMetadataContext,reconstruction:RecordReconstructionResult):readonly string[] {
 const entry=uniqueRecord(reconstruction,'classFeatures',row.target.localId);
 if(entry.collection!=='classFeatures'||row.target.parentIds.length)throw new Error('Invalid class feature owner');uniqueRecord(reconstruction,'classes',entry.record.classId);return[entry.record.classId];
}
function stageParents(row:InterpretedMetadataContext,reconstruction:RecordReconstructionResult):readonly string[] {
 const entry=uniqueRecord(reconstruction,'cards',row.target.localId);
 if(entry.collection!=='cards'||entry.record.cardType!=='subclass'||row.target.parentIds.length)throw new Error('Invalid subclass card owner');
 const subclass=uniqueRecord(reconstruction,'subclasses',entry.record.subclassId);if(subclass.collection!=='subclasses')throw new Error('Invalid subclass owner');uniqueRecord(reconstruction,'classes',subclass.record.classId);return[subclass.record.classId,subclass.record.id];
}
function hopeOwner(row:InterpretedMetadataContext,reconstruction:RecordReconstructionResult,driver:CompilerRecordGrammar):SourcePartSelector {
 if(row.target.parentIds.length!==1||row.target.localId!=='hopeFeature')throw new Error('Invalid Hope singleton target');
 const entry=uniqueRecord(reconstruction,'classes',row.target.parentIds[0]);if(entry.collection!=='classes')throw new Error('Invalid Hope class owner');
 const localId=recordId(driver,'classes.hopeFeature',entry.record.hopeFeature.name,entry.record.name,entry.record.id);if(row.recordId!==localId)throw new Error('Invalid Hope source owner identity');return{sourceId:row.sourceId,recordSet:row.recordSet,parentIds:[entry.record.id],localId};
}
export function interpretedSourceOwner(row:InterpretedMetadataContext,reconstruction:RecordReconstructionResult,driver:CompilerRecordGrammar):SourcePartSelector {
 if(row.recordSet==='classes.hopeFeature')return hopeOwner(row,reconstruction,driver);
 if(row.recordId!==row.target.localId)throw new Error('Interpreted record owner does not match target');
 if(row.recordSet.startsWith('classes.externalSections')){const section=externalSection(row,reconstruction.records);const classId=externalClassId(section,reconstruction.records);return{sourceId:row.sourceId,recordSet:row.recordSet,parentIds:[classId,...(row.target.collection==='externalRulesSections'?[]:row.target.parentIds)],localId:row.recordId};}
 const mappings:Readonly<Record<string,()=>readonly string[]>>={'classes.features':()=>classFeatureParents(row,reconstruction),'classes.subclasses.stageCards':()=>stageParents(row,reconstruction)};
 const parentIds=mappings[row.recordSet]?.()??row.target.parentIds;return{sourceId:row.sourceId,recordSet:row.recordSet,parentIds,localId:row.recordId};
}
