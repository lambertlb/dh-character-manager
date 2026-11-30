import {readSourceCompatibilityCatalog,validateSourceCompatibility,boundInterpretedRows,snapshotCompatibilityInput} from './sourceCompatibility.ts';
import {recordGrammar} from '../reconstruction/recordIdentity.ts';
import {validatedFormatDriver} from '../normalization/formatDetector.ts';
import {mergeClass} from './classMetadata';
import {mergeFeatureEquipment} from './featureEquipmentMetadata';
import {mergeAdvancement} from './advancementMetadata';
import {mergeExternal} from './externalMetadata';
import {mergeItem} from './itemMetadata';
import type { CompilerFormatDriver,CompilerRecordGrammar,SourceInterpretationDriver } from '../driver/SourceInterpretationDriver';
import type { RecordReconstructionResult,ReconstructedPackRecord,PackFeatureRecord,PackAdvancementSourceRecord } from '../contracts/records';
import type { CanonicalTargetAddress,InterpretedMetadataMerger,MergeInterpretedMetadataInput,InterpretedMetadataRecord,CommonFeatureMetadataPatch,SourceCompatibilityOptions,SourceCompatibilityInput,SourceInterpretedMetadataMerger } from '../contracts/metadata';
import { interpretedSourceOwner } from './metadataOwner';
import { readInterpretedMetadata,readInterpretedMetadataRecord } from './metadataValidation';
import { freezeData,sourcePartKey } from '../reconstruction/recordIdentity';
function targetKey(target:CanonicalTargetAddress):string { return JSON.stringify([target.collection,target.parentIds,target.localId]); }
type EnhancementDestination = {-readonly [Key in keyof CommonFeatureMetadataPatch]:CommonFeatureMetadataPatch[Key]};
function targets(records:readonly ReconstructedPackRecord[]):Map<string,EnhancementDestination> {
  const out=new Map<string,EnhancementDestination>();const canonical=new Set<string>();
  function add(address:CanonicalTargetAddress,record:EnhancementDestination):void {
    const key=targetKey(address);if (out.has(key)) throw new Error('Ambiguous canonical target');out.set(key,record);
  }
  for (const entry of records) {
    const address={collection:entry.collection,parentIds:[],localId:entry.record.id};const key=targetKey(address);
    if (canonical.has(key)) throw new Error('Ambiguous canonical target');canonical.add(key);
    if (entry.collection==='communities') add({collection:'communities.feature',parentIds:[entry.record.id],localId:entry.record.feature.id},entry.record.feature);
    else addDestinations(entry,add,address);
  }
  return out;
}
function addDestinations(entry:ReconstructedPackRecord,add:(address:CanonicalTargetAddress,record:EnhancementDestination)=>void,address:CanonicalTargetAddress):void {
  if (entry.collection==='ancestries' || entry.collection==='transformations') {entry.record.features.forEach(feature=>add({collection:entry.collection+'.features',parentIds:[entry.record.id],localId:feature.id},feature));return;}
  if (entry.collection==='classes') {add({collection:'classes.hopeFeature',parentIds:[entry.record.id],localId:'hopeFeature'},entry.record.hopeFeature);return;}
  switch(entry.collection){case 'weapons':case 'armors':case 'conditions':case 'cards':case 'classFeatures':add(address,entry.record);}
}
function applyFeaturePatch(target:EnhancementDestination,patch:CommonFeatureMetadataPatch):void {
 for(const key of ['enhancements','runtimeActions','buildChoices','enhancementRequestTemplates']as const)if(target[key]!==undefined&&patch[key]!==undefined)throw new Error('Existing metadata conflict/collision');
 if(patch.enhancements!==undefined)target.enhancements=patch.enhancements;
 if(patch.runtimeActions!==undefined)target.runtimeActions=patch.runtimeActions;
 if(patch.buildChoices!==undefined)target.buildChoices=patch.buildChoices;
 if(patch.enhancementRequestTemplates!==undefined)target.enhancementRequestTemplates=patch.enhancementRequestTemplates;
}
type CommonRow=Exclude<InterpretedMetadataRecord,{target:{collection:`externalRulesSections${string}`|'items'|'classes'|`advancement.${string}`}}>;
function isCommonRow(row:InterpretedMetadataRecord):row is CommonRow{return !row.target.collection.startsWith('externalRulesSections')&&!row.target.collection.startsWith('advancement.')&&row.target.collection!=='items'&&row.target.collection!=='classes';}
function mergedResult(source:RecordReconstructionResult,records:ReconstructedPackRecord[],advancement:PackAdvancementSourceRecord|undefined):RecordReconstructionResult {return Object.freeze({...source,records:freezeData(records),...(advancement?{advancement:freezeData(advancement)}:{})});}
class MetadataMerger {
  readonly #driver:CompilerRecordGrammar;
  constructor(driver:CompilerRecordGrammar) {this.#driver=driver;}
  #requireSourceOwner(row:InterpretedMetadataRecord,reconstruction:RecordReconstructionResult):void {
    if (!reconstruction.requestedRoutes.includes(row.recordSet)) throw new Error('Metadata route outside requested reconstruction scope');
    const selector=interpretedSourceOwner(row,reconstruction,this.#driver);
    if (!reconstruction.sourceParts.has(sourcePartKey(selector))) throw new Error('Missing captured interpreted source owner');
  }

  #applyPatch(row:InterpretedMetadataRecord,r:RecordReconstructionResult,records:ReconstructedPackRecord[]):boolean {
    if(row.target.collection!=='items'&&row.target.collection!=='classes')return false;
    if(row.target.parentIds.length)throw new Error('Invalid item/class target containment');
    const matches=records.map((entry,index)=>({entry,index})).filter(v=>v.entry.collection===row.target.collection&&v.entry.record.id===row.target.localId);
    if(matches.length!==1)throw new Error('Missing/ambiguous item/class target');const {entry,index}=matches[0];
    if(entry.collection==='items')records[index]={collection:'items',record:mergeItem(row,entry.record,r)};
    if(entry.collection==='classes'&&row.target.collection==='classes')records[index]={collection:'classes',record:mergeClass(row,entry.record,r)};return true;
  }

  apply(rows:readonly InterpretedMetadataRecord[],reconstruction:RecordReconstructionResult):RecordReconstructionResult {
    const input={reconstruction};const records=structuredClone([...input.reconstruction.records]);
    let advancement=structuredClone(input.reconstruction.advancement);
    const index=targets(records);const seen=new Set<string>();
    for (const row of rows) {
      this.#requireSourceOwner(row,input.reconstruction);
      const key=targetKey(row.target);if (seen.has(key)) throw new Error('Duplicate interpreted target');seen.add(key);
      const mergedAdvancement=mergeAdvancement(row,advancement);if(mergedAdvancement){advancement=mergedAdvancement;continue;}
      if(mergeExternal(row,input.reconstruction,records))continue;
      if(mergeFeatureEquipment(row,records))continue;
      if(this.#applyPatch(row,input.reconstruction,records))continue;
      const target=index.get(key);if (!target) throw new Error('Unmatched interpreted target');
      if(!isCommonRow(row))throw new Error('Invalid common metadata family');applyFeaturePatch(target,row.data);

    }
    return mergedResult(input.reconstruction,records,advancement);
  }
}
export function createInterpretedMetadataMerger(driver:CompilerFormatDriver,options:SourceCompatibilityOptions):SourceInterpretedMetadataMerger;
export function createInterpretedMetadataMerger(driver:SourceInterpretationDriver):InterpretedMetadataMerger;
export function createInterpretedMetadataMerger(driver:SourceInterpretationDriver|CompilerFormatDriver,options?:SourceCompatibilityOptions):InterpretedMetadataMerger|SourceInterpretedMetadataMerger {
 if(driver.schemaVersion===3){if(!options)throw Error('Missing source compatibility configuration');return sourceMerger(driver,options);}
 const owner=new MetadataMerger(driver);
 return Object.freeze({merge(input:MergeInterpretedMetadataInput){const metadata=readInterpretedMetadata(input.metadata,driver,input.reconstruction);return owner.apply(metadata.records,input.reconstruction);}});
}
function sourceMerger(driver:CompilerFormatDriver,options:SourceCompatibilityOptions):SourceInterpretedMetadataMerger {
 const configured=validatedFormatDriver(driver),digest=options.digest;
 const policy=readSourceCompatibilityCatalog(options.catalog,configured),catalog=structuredClone(options.catalog);
 const grammar={...recordGrammar(configured,'rules'),parser:{...recordGrammar(configured,'rules').parser,recordSets:configured.profiles.flatMap(p=>p.recordSets)}};
 const owner=new MetadataMerger(grammar);
 return Object.freeze({async merge(input:SourceCompatibilityInput){
  input=snapshotCompatibilityInput(input);
  await validateSourceCompatibility(input,policy,catalog,digest);
  const rows=boundInterpretedRows(catalog,input).map(value=>readInterpretedMetadataRecord(value,input.reconstruction,grammar,input.bindings.map(b=>b.sourceId)));
  input.signal?.throwIfAborted();return owner.apply(rows,input.reconstruction);
 }});
}
