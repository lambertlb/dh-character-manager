import {stableStructuralEqual} from './structuralEquality';
import type { PackModel } from '../../compiler/contracts/model';
import type { CompilerCandidateVerifier, CompilerCandidateVerificationResult,CompilerFreshCandidateVerificationResult,CompilerSavedSnapshot,CompilerSavedSnapshotDecodeResult,SrdMarkdownReference } from '../../compiler/contracts/browser';
import type {
  AppEventBus,
  SrdMarkdownReferenceSummary,
  AcceptCompiledPackInput,
  CompiledPackAcceptanceResult,
  CardsPackReadModel,
  CharacterClassState,
  ClassFeatureModulePackReadModel,
  ClassPackReadModel,
  CustomContentPackReadModel,
  DomainCardsOwnershipReadModel,
  EquipmentPackReadModel,
  EnhancementProvenanceReadModel,
  ExperiencesPackReadModel,
  HeritagePackReadModel,
  LevelingPackReadModel,
  PackState,
  PackSummary,
  ClassFeatureProfileSetupPackReadModel,
  EffectsPackReadModel,
  PersistedEnhancementContribution,
  TraitsPackReadModel,
} from '../types';
import { readClassFeatureModulePackReadModel } from '../classFeatureModulePackReadModel';
import {
  readCardsPackReadModel,
  readClassPackReadModel,
  readCustomContentPackReadModel,
  readEquipmentPackReadModel,
  readExperiencesPackReadModel,
  readHeritagePackReadModel,
  readLevelingPackReadModel,
  readClassFeatureProfileSetupPackReadModel,
  readEffectsPackReadModel,
  readEnhancementProvenancePackReadModel,
  readTraitsPackReadModel,
} from '../packReadModels';

import { BaseManager } from './BaseManager';

interface PackManagerOptions {
  compiledVerifier?:CompilerCandidateVerifier;
  eventBus: AppEventBus;
}

interface StoredPackCache {
  schemaVersion: 1;
  activePack: PackSummary;
  activePackData: Record<string, unknown>;
  importedFile: null;
  cachedAt: string;
}

interface StoredCompiledPackCache {
  schemaVersion:2;
  activePack:PackSummary;
  compiled:unknown;
  importedFile:null;
  cachedAt:string;
}
type StoredAnyPackCache = StoredPackCache | StoredCompiledPackCache;

const PACK_STORAGE_KEY = 'dhcm.active-pack-cache';

/**
 * PackManager owns loading and exposing reference pack data for the app.
 *
 * Responsibilities for this first scaffold:
 * - track pack loading status and lightweight metadata
 * - provide a single app-facing surface for future pack load/refresh actions
 * - publish pack lifecycle events when its canonical state changes
 *
 * Explicitly out of scope here:
 * - actual pack fetch/parsing logic
 * - view-specific formatting for Settings or other screens
 * - rule decisions that belong to character or slice managers
 */
export class PackManager extends BaseManager {
  readonly #eventBus: AppEventBus;
  #state: PackState;
  readonly #compiledVerifier:CompilerCandidateVerifier|undefined;
  #pendingCompiled:StoredAnyPackCache|undefined;
  #initialization:Promise<void>|undefined;
  #generation=0;
  #operation:number|undefined;
  #compiledMarker:string|undefined;
  #compiledData:PackState['activePackData']=null;
  #srdReferences:readonly SrdMarkdownReference[]=[];
  #srdSummaries:readonly SrdMarkdownReferenceSummary[]=[];
  #srdReferenceData:PackState['activePackData']=null;
  #restoreController:AbortController|undefined;

  constructor({ eventBus,compiledVerifier }: PackManagerOptions) {
    super();
    this.#eventBus = eventBus;
    this.#compiledVerifier=compiledVerifier;
    this.#state = {
      status: 'idle',
      activePack: null,
      activePackData: null,
      importedFile: null,
      error: null,
      message: null,
    };

    this.#restoreCachedPack();
  }

  initialize():Promise<void> {
    if (this.#initialization) return this.#initialization;
    const pending=this.#pendingCompiled;
    this.#pendingCompiled=undefined;
    this.#initialization=pending ? this.#initializeCompiled(pending) : Promise.resolve();
    return this.#initialization;
  }

  async acceptCompiledPack(input:AcceptCompiledPackInput):Promise<CompiledPackAcceptanceResult> {
    input={...input};
    if (input.signal?.aborted) return {kind:'cancelled'};
    const unavailable=this.#acceptanceUnavailable();
    if (unavailable) return unavailable;
    const token=++this.#generation;
    this.#operation=token;
    try {
      return await this.#verifyCompiled(input,token);
    } catch (error) {
      if (this.#cancelled(token,input.signal)) return {kind:'cancelled'};
      return {kind:'rejected',reason:'verification-unavailable',message:error instanceof Error ? error.message : 'Unable to verify the imported candidate.'};
    } finally {
      if (this.#operation===token) this.#operation=undefined;
    }
  }

  async #verifyCompiled(input:AcceptCompiledPackInput,token:number):Promise<CompiledPackAcceptanceResult> {
    const result=await this.#compiledVerifier!.verify({candidate:input.candidate,selection:input.selection,documents:input.documents},input.signal);
    if(this.#cancelled(token,input.signal))return {kind:'cancelled'};
    if(result.kind==='cancelled')return result;
    if(result.kind==='rejected')return {kind:'rejected',reason:result.reason,message:result.error?.message??'The imported candidate could not be independently derived from its sources.'};
    return this.#commitCompiled(result,token,input.signal);
  }
  getSrdMarkdownReference(sourceId:string):SrdMarkdownReference|null {return this.#srdReferences.find(reference=>reference.sourceId===sourceId)??null;}
  getSrdMarkdownState(){return Object.freeze({documents:this.#srdSummaries});}

  #replaceSrdReferences(references:readonly SrdMarkdownReference[],summaries:readonly SrdMarkdownReferenceSummary[],data:PackState['activePackData']):boolean {
    const changed=!stableStructuralEqual(this.#srdReferences,references)||!stableStructuralEqual(this.#srdSummaries,summaries);
    this.#srdReferences=Object.freeze(references.map(reference=>Object.freeze({...reference})));
    this.#srdSummaries=Object.freeze(summaries.map(summary=>Object.freeze({...summary})));
    this.#srdReferenceData=references.length?data:null;
    return changed;
  }
  #notifySrdReference():void {
    try{this.#eventBus.publishSrdMarkdownChanged(this.getSrdMarkdownState());}catch{/* Observation cannot reverse committed reference state. */}
  }
  #attachSrdReferences(references:readonly SrdMarkdownReference[],summaries:readonly SrdMarkdownReferenceSummary[]):void {
    if(this.#replaceSrdReferences(references,summaries,this.#state.activePackData))this.#notifySrdReference();
  }
  #invalidateSrdReference():void {
    if(!this.#srdReferences.length)return;
    if(this.#state.activePackData===this.#srdReferenceData)return;
    this.#replaceSrdReferences([],[],null);this.#notifySrdReference();
  }

  #cancelled(token:number,signal?:AbortSignal):boolean {
    return !this.#current(token) || signal?.aborted===true;
  }

  #acceptanceUnavailable():CompiledPackAcceptanceResult|undefined {
    if (this.#operation!==undefined || this.#pendingCompiled) {
      return {kind:'rejected',reason:'busy',message:'Wait for the current pack operation to finish.'};
    }
    if (!this.#compiledVerifier) return {kind:'rejected',reason:'verification-unavailable',message:'Imported pack verification is not configured.'};
    return undefined;
  }

  #current(token:number):boolean { return this.#generation===token; }

  #compiledSummary(model:PackModel):PackSummary {
    const summary=this.#createPackSummary({...model},'Imported web sources');
    return {...summary,source:{kind:'compiled',label:'Imported web sources'}};
  }

  #publishCompiled(model:PackModel,summary:PackSummary,modelJson:string,message:string,references:readonly SrdMarkdownReference[]=[],summaries:readonly SrdMarkdownReferenceSummary[]=[]):void {
    const data=Object.freeze({...model});
    const referenceChanged=this.#replaceSrdReferences(references,summaries,data);
    this.#compiledMarker=modelJson;
    this.#compiledData=data;
    this.#setCompiledStatus('ready',{
      activePack:summary,activePackData:data,importedFile:null,error:null,message,
    });
    if(referenceChanged)this.#notifySrdReference();
  }

  #isCurrentCompiled(model:PackModel,modelJson:string):boolean {
    if(this.#state.activePack?.source.kind!=='compiled'||this.#state.activePackData!==this.#compiledData)return false;
    return this.#compiledMarker===modelJson||stableStructuralEqual(this.#compiledData,model);
  }

  #referenceSummaries(result:Extract<CompilerFreshCandidateVerificationResult,{kind:'verified'}>):readonly SrdMarkdownReferenceSummary[] {
    return result.references.map(reference=>{
      const sources=result.origin.sources.filter(source=>source.id===reference.sourceId);
      if(sources.length!==1)throw Error('Missing/ambiguous verified reference source');
      return {sourceId:reference.sourceId,name:sources[0].url};
    });
  }
  async #commitCompiled(result:Extract<CompilerFreshCandidateVerificationResult,{kind:'verified'}>,token:number,signal?:AbortSignal):Promise<CompiledPackAcceptanceResult> {
    const {model,modelJson}=result;
    const references=result.references.map(reference=>({...reference})),summaries=this.#referenceSummaries(result);
    const activePack=this.#state.activePack;
    if(activePack&&this.#isCurrentCompiled(model,modelJson)){
      this.#attachSrdReferences(references,summaries);
      return {kind:'accepted',pack:activePack,changed:false};
    }
    const encoded=await this.#compiledVerifier!.encodeSnapshot(model,result.origin,signal);
    if(this.#cancelled(token,signal)||encoded.kind==='cancelled')return {kind:'cancelled'};
    const summary=this.#compiledSummary(model);
    const failure=this.#storeCompiledSnapshot(summary,encoded.snapshot);
    if(failure)return failure;
    this.#publishCompiled(model,summary,modelJson,`Accepted "${summary.name}" from imported web sources.`,references,summaries);
    return {kind:'accepted',pack:summary,changed:true};
  }

  #storeCompiledSnapshot(summary:PackSummary,snapshot:CompilerSavedSnapshot):Extract<CompiledPackAcceptanceResult,{kind:'rejected'}>|undefined {
    try { this.#persistCompiledSnapshot(summary,snapshot); }
    catch(error) { return {kind:'rejected',reason:'persistence',message:error instanceof Error?error.message:'Unable to cache the imported pack.'}; }
    return undefined;
  }

  async #initializeCompiled(cache:StoredAnyPackCache):Promise<void> {
    const token=++this.#generation;
    this.#operation=token;
    const controller=new AbortController();
    this.#restoreController=controller;
    try {
      if (!this.#compiledVerifier) {
        this.#restoreError('Imported pack verification is not configured. Reopen with a matching application release.');
        return;
      }
      const result=cache.schemaVersion===2
        ? await this.#compiledVerifier.decodeSnapshot(cache.compiled,controller.signal)
        : await this.#compiledVerifier.decode(JSON.stringify(cache.activePackData),controller.signal);
      if (!this.#current(token)) return;
      await this.#finishCompiledRestore(result,cache,token,controller.signal);
    } catch (error) {
      if (this.#current(token)) this.#restoreError(error instanceof Error ? error.message : 'Unable to verify the cached imported pack.');
    } finally {
      if (this.#operation===token) this.#operation=undefined;
      if (this.#restoreController===controller) this.#restoreController=undefined;
    }
  }

  async #finishCompiledRestore(result:CompilerCandidateVerificationResult|CompilerSavedSnapshotDecodeResult,cache:StoredAnyPackCache,token:number,signal:AbortSignal):Promise<void> {
    if (result.kind==='cancelled') {
      this.#restoreError('Cached imported pack verification was cancelled. Reopen to retry.');
      return;
    }
    if (result.kind!=='verified') {
      this.#restoreError('Cached imported pack could not be validated. Choose Import rules to recover.');
      return;
    }
    if(cache.schemaVersion===1) {
      const encoded=await this.#compiledVerifier!.encodeSnapshot(result.model,{kind:'legacy',priorIdentity:null},signal);
      if(this.#cancelled(token,signal)||encoded.kind==='cancelled')return;
      this.#persistCompiledSnapshot(this.#compiledSummary(result.model),encoded.snapshot);
    }
    this.#publishCompiled(result.model,this.#compiledSummary(result.model),result.modelJson,'Restored the validated imported pack from local cache.');
  }

  #setCompiledStatus(status:PackState['status'],details:Partial<PackState>):void {
    // Notification faults cannot reverse the already committed compiled state.
    try { this.#setStatus(status,details); } catch { /* Observation cannot reverse committed state. */ }
  }

  #restoreError(message:string):void {
    this.#setCompiledStatus('error',{activePack:null,activePackData:null,importedFile:null,error:message,message:null});
  }

  getSnapshot(): PackState {
    return {
      ...this.#state,
    };
  }

  isPackLoaded(): boolean {
    return this.#state.activePack !== null && this.#state.status !== 'loading' && this.#state.status !== 'error';
  }

  getClassPackReadModel(): ClassPackReadModel {
    return readClassPackReadModel(this.#state.activePackData);
  }

  getHeritagePackReadModel(): HeritagePackReadModel {
    return readHeritagePackReadModel(this.#state.activePackData);
  }

  getTraitsPackReadModel(): TraitsPackReadModel {
    return readTraitsPackReadModel(this.#state.activePackData);
  }

  getLevelingPackReadModel(): LevelingPackReadModel {
    return readLevelingPackReadModel(this.#state.activePackData);
  }

  getEquipmentPackReadModel(): EquipmentPackReadModel {
    return readEquipmentPackReadModel(this.#state.activePackData, {
      primaryWeapons: [],
      secondaryWeapons: [],
      armors: [],
      items: [],
      suggested: [],
    });
  }

  getCardsPackReadModel(): CardsPackReadModel {
    return readCardsPackReadModel();
  }

  getClassFeatureProfileSetupPackReadModel(): ClassFeatureProfileSetupPackReadModel {
    return readClassFeatureProfileSetupPackReadModel();
  }

  getCustomContentPackReadModel(): CustomContentPackReadModel {
    return readCustomContentPackReadModel(this.getEquipmentPackReadModel());
  }

  getExperiencesPackReadModel(): ExperiencesPackReadModel {
    return readExperiencesPackReadModel();
  }

  getEffectsPackReadModel(): EffectsPackReadModel {
    return readEffectsPackReadModel(this.#state.activePackData);
  }

  getEnhancementProvenanceReadModel(
    contribution: PersistedEnhancementContribution,
  ): EnhancementProvenanceReadModel | null {
    return readEnhancementProvenancePackReadModel(this.#state.activePackData, contribution);
  }

  getClassFeatureModulePackReadModel(
    classState: CharacterClassState,
    cardOwnership: DomainCardsOwnershipReadModel,
  ): ClassFeatureModulePackReadModel {
    return readClassFeatureModulePackReadModel(this.#state.activePackData, classState, cardOwnership);
  }

  #setStatus(status: PackState['status'], details: Partial<PackState> = {}): void {
    this.#state = {
      ...this.#state,
      ...details,
      status,
    };

    if(this.#state.activePackData!==this.#compiledData||this.#state.activePack?.source.kind!=='compiled')this.#compiledMarker=undefined;
    this.#invalidateSrdReference();
    this.#eventBus.publishPackChanged(this.getSnapshot());
  }

  #createPackSummary(record: Record<string, unknown>, fileName: string): PackSummary {
    const meta = this.#readMeta(record.meta);
    const counts = this.#collectEntityCounts(record);

    return {
      id: meta.id,
      name: meta.name,
      version: meta.version,
      description: meta.description,
      source: {
        kind: 'compiled',
        label: fileName,
      },
      counts,
    };
  }

  #restoreCachedPack():void {
    let cache:StoredAnyPackCache|null;
    try{cache=this.readJsonCache(PACK_STORAGE_KEY,value=>this.#readCacheForRestore(value),{onInvalidCache:'throw'});}
    catch(error){this.#restoreError(error instanceof Error?error.message:'Unable to read saved rules');return;}
    if(!cache)return;
    this.#pendingCompiled=cache;
    this.#state={...this.#state,status:'loading',message:'Verifying the cached imported pack.'};
  }

  #readCacheForRestore(value:unknown):StoredAnyPackCache|null {
    try{return this.#readStoredPackCache(value);}
    catch(error){this.#restoreError(error instanceof Error?error.message:'Unrecognized saved rules. Choose Import rules to recover.');return null;}
  }

  #persistCompiledSnapshot(activePack:PackSummary,compiled:CompilerSavedSnapshot):void {
    this.persistJsonCache(PACK_STORAGE_KEY,{schemaVersion:2,activePack,compiled,importedFile:null,cachedAt:new Date().toISOString()},{requireStorage:true});
  }

  #readStoredPackCache(value:unknown):StoredAnyPackCache {
    const record=this.#readPackRecord(value);
    const summary=this.#readPackRecord(record.activePack),source=this.#readPackRecord(summary.source);
    if(source.kind==='file'||source.kind==='cloud')throw Error('Saved file or cloud packs are no longer active rules. Choose Import rules; your saved character and cache are preserved.');
    return record.schemaVersion===1?this.#readLegacyPackCache(record):this.#readCompiledCache(record);
  }

  #readCompiledCache(value:Record<string,unknown>):StoredCompiledPackCache {
    const keys=['schemaVersion','activePack','compiled','importedFile','cachedAt'];
    if(Reflect.ownKeys(value).length!==keys.length||!keys.every(key=>Object.hasOwn(value,key)))throw Error('Malformed imported cache');
    if(value.schemaVersion!==2||value.importedFile!==null)throw Error('Unsupported imported cache schema');
    const activePack=this.#readPackSummary(value.activePack);
    if(activePack.source.kind!=='compiled')throw Error('Invalid imported cache source');
    return {schemaVersion:2,activePack,compiled:value.compiled,importedFile:null,
      cachedAt:this.readStoredCacheTimestamp(value.cachedAt,'Invalid imported cache timestamp')};
  }

  #readLegacyPackCache(value:unknown):StoredPackCache {
    const record=this.#readPackRecord(value);
    if(record.importedFile!=null)throw Error('Invalid prior compiled cache file marker. Choose Import rules.');
    return {schemaVersion:this.readStoredCacheSchemaVersion(record.schemaVersion,1,'Unsupported saved rules schema. Choose Import rules.'),
      activePack:this.#readPackSummary(record.activePack),activePackData:this.#readPackRecord(record.activePackData),importedFile:null,
      cachedAt:this.readStoredCacheTimestamp(record.cachedAt,'Invalid saved rules timestamp. Choose Import rules.')};
  }

  #readPackSummary(value: unknown): PackSummary {
    if (!value || typeof value !== 'object') {
      throw new Error('Cached pack summary must be an object.');
    }

    const record = value as Record<string, unknown>;
    const source = record.source;

    if (!source || typeof source !== 'object') {
      throw new Error('Cached pack summary is missing a valid source.');
    }

    const sourceRecord = source as Record<string, unknown>;
    const sourceKind = sourceRecord.kind;

    if (sourceKind !== 'compiled') {
      throw new Error('Cached pack summary has an unsupported source kind.');
    }

    return {
      id: this.#readString(record.id, 'activePack.id'),
      name: this.#readString(record.name, 'activePack.name'),
      version: this.#readString(record.version, 'activePack.version'),
      description: typeof record.description === 'string'
        ? record.description
        : 'No description provided.',
      source: {
        kind: sourceKind,
        label: this.#readString(sourceRecord.label, 'activePack.source.label'),
      },
      counts: this.#readCounts(record.counts),
    };
  }

  #readCounts(value: unknown): Record<string, number> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('Pack counts must be an object.');
    }

    const counts: Record<string, number> = {};

    for (const [key, count] of Object.entries(value as Record<string, unknown>)) {
      if (typeof count !== 'number' || !Number.isFinite(count)) {
        throw new Error(`Pack count for "${key}" must be a finite number.`);
      }

      counts[key] = count;
    }

    return counts;
  }

  #readPackRecord(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('Pack file must contain a JSON object at the top level.');
    }

    return value as Record<string, unknown>;
  }

  #readMeta(value: unknown): Omit<PackSummary, 'source' | 'counts'> {
    if (!value || typeof value !== 'object') {
      throw new Error('Pack file is missing a valid "meta" object.');
    }

    const record = value as Record<string, unknown>;

    return {
      id: this.#readString(record.id, 'meta.id'),
      name: this.#readString(record.name, 'meta.name'),
      version: this.#readString(record.version, 'meta.version'),
      description: typeof record.description === 'string'
        ? record.description
        : 'No description provided.',
    };
  }

  #collectEntityCounts(record: Record<string, unknown>): Record<string, number> {
    const counts: Record<string, number> = {};

    for (const [key, value] of Object.entries(record)) {
      if (Array.isArray(value)) {
        counts[key] = value.length;
      }
    }

    return counts;
  }

  #readString(value: unknown, fieldName: string): string {
    if (typeof value !== 'string' || value.trim() === '') {
      throw new Error(`Pack file is missing a valid "${fieldName}" string.`);
    }

    return value;
  }

}
