import {externalClassId} from './externalMetadata.ts';
import {readonlySourceParts} from '../reconstruction/sourcePartsLookup.ts';
import type {CompilerFormatDriver,CompilerSourceBinding} from '../driver/SourceInterpretationDriver.ts';
import type {CompilerDocumentFormat} from '../contracts/browser.ts';
import type {
 CanonicalTargetAddress,CompilerCompatibilityReview,SourceCompatibilityOwner,SourceCompatibilityDependency,
 SourceCompatibilityPart,SourceCompatibilitySupplier,SourceCompatibilityReviewEvidence,SheetCompatibilityRule,SheetTemplateCompatibility,
 SourceCompatibilityInput,RelativeSourcePartSelector,RelativeSourceBindingSelector,
} from '../contracts/metadata.ts';
import type {SourcePartSelector,SourceBindingSelector,SourceRecordContributor} from '../contracts/source.ts';
import type {RecordReconstructionResult,ReconstructedPackRecord} from '../contracts/records.ts';
import type {SourceDigest} from '../normalization/types.ts';
import {closed,array,string,strings,readSourcePartSelectorFields,readSourceBindingSelectorFields} from './metadataValidation.ts';
import {freezeData,sourceDiagnostic,sourcePartKey} from '../reconstruction/recordIdentity.ts';
import {stableStructuralEqual} from '../../app/managers/structuralEquality.ts';
import {canonicalSourceFingerprint,retainedPartFingerprint} from '../retained/retainedFingerprint.ts';

type RecordIndex=ReadonlyMap<string,readonly ReconstructedPackRecord[]>;
function recordKey(collection:string,id:string):string {return JSON.stringify([collection,id]);}
function aliasKey(selector:SourcePartSelector):string {return JSON.stringify([selector.sourceId,selector.recordSet]);}
function groupValues<T>(values:readonly T[],key:(value:T)=>string):Map<string,T[]> {
 const result=new Map<string,T[]>();
 for(const value of values){const id=key(value),group=result.get(id);if(group)group.push(value);else result.set(id,[value]);}
 return result;
}
/** Lookup data only, scoped to this invocation; never stores successful proofs or digests. */
class CompatibilityContext {
 readonly input:SourceCompatibilityInput;
 readonly selectorKeys=new Set<string>();
 readonly aliases=new Map<string,SourceRecordContributor[]>();
 readonly roots:RecordIndex;
 readonly contributors:ReadonlyMap<string,readonly SourceRecordContributor[]>;
 readonly bindings:ReadonlyMap<string,readonly CompilerSourceBinding[]>;
 readonly owners:ReadonlyMap<string,readonly SourceCompatibilityOwner[]>;
 readonly suppliers=new Map<string,readonly unknown[]>();
 constructor(input:SourceCompatibilityInput,owners:readonly SourceCompatibilityOwner[]=[],catalog?:unknown){
  this.input=input;
  this.roots=groupValues(input.sourceReconstruction.records,row=>recordKey(row.collection,row.record.id));
  this.contributors=groupValues(input.contributors,row=>compatibilityTargetKey(row.target));
  this.bindings=groupValues(input.bindings,row=>row.format);
  this.owners=groupValues(owners,row=>compatibilityTargetKey(row.target));
  this.indexSelectors();
  if(catalog!==undefined)this.indexSuppliers(catalog);
 }
 private indexSelectors():void {
  for(const contributor of this.input.contributors)for(const source of contributor.sources){
   this.selectorKeys.add(sourcePartKey(source));
   if(source.localId!==undefined||!source.recordSet.startsWith('classes.externalSections'))continue;
   const key=aliasKey(source),group=this.aliases.get(key);
   if(group)group.push(contributor);else this.aliases.set(key,[contributor]);
  }
 }
 private indexSuppliers(catalog:unknown):void {
  for(const kind of ['interpreted','retained']as const){
   const groups=groupValues(supplierRows(catalog,kind),row=>compatibilityTargetKey(supplierTarget(row)));
   for(const [key,rows]of groups)this.suppliers.set(kind+':'+key,rows);
  }
 }
}

export function compatibilityTargetKey(target:CanonicalTargetAddress):string {return JSON.stringify([target.collection,target.parentIds,target.localId]);}
function object(value:unknown,required:readonly string[],optional:readonly string[]=[]):Record<string,unknown> {
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Expected compatibility object');
 const prototype=Object.getPrototypeOf(value);
 if(prototype!==Object.prototype&&prototype!==null)throw Error('Expected plain compatibility object');
 if(required.some(key=>!Object.hasOwn(value,key)))throw Error('Missing compatibility field');
 return closed(value,required,optional);
}
function hash(value:unknown):string {
 const result=string(value);if(!/^[a-f0-9]{64}$/u.test(result))throw Error('Invalid compatibility digest');return result;
}
function target(value:unknown):CanonicalTargetAddress {
 const row=object(value,['collection','parentIds','localId']);return {collection:string(row.collection),parentIds:strings(row.parentIds),localId:string(row.localId)};
}
function format(value:unknown):CompilerDocumentFormat {
 if(value!=='daggerheart-rules-v2'&&value!=='daggerheart-character-sheets-v2')throw Error('Unknown compatibility format');return value;
}
function relativePart(value:unknown):RelativeSourcePartSelector {
 const row=object(value,['format','recordSet','parentIds'],['localId','sourceOrder']);const {format:kind,...rest}=row;
 return {format:format(kind),...readSourcePartSelectorFields(rest)};
}
function relativeBinding(value:unknown):RelativeSourceBindingSelector {
 const row=object(value,['format','recordSet','parentIds','part'],['localId','sourceOrder','slice']);const {format:kind,...rest}=row;
 return {format:format(kind),...readSourceBindingSelectorFields(rest)};
}
function part(value:unknown):SourceCompatibilityPart {
 const row=object(value,['source','recipe','sha256']);const source=relativeBinding(row.source);
 if(Object.hasOwn(source,'slice'))throw Error('Compatibility context must use whole parts, not slices');
 if(row.recipe!=='canonical'&&row.recipe!=='original-circle-list-prefixes')throw Error('Unknown compatibility recipe');
 if(row.recipe==='original-circle-list-prefixes'&&source.part!=='text')throw Error('Invalid structural prefix context');
 return {source,recipe:row.recipe,sha256:hash(row.sha256)};
}
function dependency(value:unknown):SourceCompatibilityDependency {
 const row=object(value,['target','definitionSha256','parts']);
 const parts=array(row.parts).map(part);if(!parts.length)throw Error('Missing operative compatibility context');
 return {target:target(row.target),definitionSha256:hash(row.definitionSha256),parts};
}
function supplier(value:unknown):SourceCompatibilitySupplier {
 const row=object(value,['kind','target','semanticSha256']);
 if(row.kind!=='interpreted'&&row.kind!=='retained'&&row.kind!=='delegated')throw Error('Unknown supplier kind');
 return {kind:row.kind,target:target(row.target),semanticSha256:hash(row.semanticSha256)};
}
function evidence(value:unknown):SourceCompatibilityReviewEvidence {
 const row=object(value,['reviewRecordSha256','sourceEvidenceSha256']);
 return {reviewRecordSha256:hash(row.reviewRecordSha256),sourceEvidenceSha256:hash(row.sourceEvidenceSha256)};
}
function owner(value:unknown):SourceCompatibilityOwner {
 const row=object(value,['target','source','disposition','definitionSha256','parts','dependencies','suppliers','evidence']);
 if(!['structural','reviewed-manual','supported','delegated'].includes(string(row.disposition)))throw Error('Unknown compatibility disposition');
 const disposition=row.disposition as SourceCompatibilityOwner['disposition'];
 const proof=array(row.suppliers).map(supplier);
 if((disposition==='supported'||disposition==='delegated')&&!proof.length)throw Error('Missing supported supplier proof');
 return {...dependency({target:row.target,definitionSha256:row.definitionSha256,parts:row.parts}),source:relativePart(row.source),disposition,
  dependencies:array(row.dependencies).map(dependency),suppliers:proof,evidence:evidence(row.evidence)};
}
function worksheet(value:unknown):SheetCompatibilityRule {
 const row=object(value,['owner','classId','format','rulesTextSha256','worksheetTextSha256','worksheetContextSha256','rulesContext']);
 if(row.format!=='daggerheart-character-sheets-v2')throw Error('Invalid worksheet compatibility format');
 return {owner:target(row.owner),classId:string(row.classId),format:row.format,rulesTextSha256:hash(row.rulesTextSha256),worksheetTextSha256:hash(row.worksheetTextSha256),worksheetContextSha256:hash(row.worksheetContextSha256),rulesContext:dependency(row.rulesContext)};
}
function sheetTemplate(value:unknown):SheetTemplateCompatibility {
 const row=object(value,['format','role','contextSha256','evidence']);
 if(row.format!=='daggerheart-character-sheets-v2'||row.role!=='genericTemplate')throw Error('Invalid structural sheet template policy');
 return {format:row.format,role:row.role,contextSha256:hash(row.contextSha256),evidence:evidence(row.evidence)};
}
function catalogObject(value:unknown):Record<string,unknown> {
 return object(value,['schemaVersion','driverSchemaVersion','normalizationRulesVersion','rulesVersion','projectionVersion','owners','worksheetRules','sheetTemplates','preparation','interpreted','retained']);
}
function checkPreparation(value:unknown):void {
 const row=object(value,['preparationVersion','reviewSha256','interpretedSha256','retainedPreparedSha256','formatPolicySha256','implementationSha256']);
 if(row.preparationVersion!==1)throw Error('Invalid compatibility preparation version');
 for(const field of ['reviewSha256','interpretedSha256','retainedPreparedSha256','formatPolicySha256','implementationSha256'])hash(row[field]);
}
function checkSupplierRows(value:unknown,kind:'interpreted'|'retained'):void {
 for(const item of array(value)){
  const row=kind==='interpreted'?object(item,['format','recordSet','recordId','target','data','sourceBindings']):object(item,['source','target','data','sourceBindings']);
  target(row.target);object(row.data,[],Object.keys(row.data&&typeof row.data==='object'?row.data:{}));
  if(kind==='interpreted'){format(row.format);string(row.recordSet);string(row.recordId);}else relativePart(row.source);
  for(const binding of array(row.sourceBindings))readRelativeDisplay(binding);
 }
}
export function readSourceCompatibilityCatalog(value:unknown,driver:CompilerFormatDriver):CompilerCompatibilityReview {
 const row=catalogObject(value);
 if(row.schemaVersion!==1||row.driverSchemaVersion!==3||row.normalizationRulesVersion!==5||row.projectionVersion!==1||row.rulesVersion!==driver.rulesVersion)throw Error('Invalid compatibility versions');
 checkPreparation(row.preparation);checkSupplierRows(row.interpreted,'interpreted');checkSupplierRows(row.retained,'retained');
 const review:CompilerCompatibilityReview={schemaVersion:1,driverSchemaVersion:3,normalizationRulesVersion:5,rulesVersion:driver.rulesVersion,projectionVersion:1,owners:array(row.owners).map(owner),worksheetRules:array(row.worksheetRules).map(worksheet),sheetTemplates:array(row.sheetTemplates).map(sheetTemplate)};
 validatePolicyFormats(review,driver);return freezeData(review);
}
function validatePolicyFormat(source:RelativeSourcePartSelector,driver:CompilerFormatDriver):void {
 const profile=driver.profiles.find(profile=>profile.id===source.format);
 if(!profile?.recordSets.some(route=>route.key===source.recordSet))throw Error('Compatibility route outside declared format');
}
function validateDependencyFormats(dependency:SourceCompatibilityDependency,driver:CompilerFormatDriver):void {
 for(const part of dependency.parts)validatePolicyFormat(part.source,driver);
}
function validatePolicyFormats(review:CompilerCompatibilityReview,driver:CompilerFormatDriver):void {
 for(const owner of review.owners){
  validatePolicyFormat(owner.source,driver);validateDependencyFormats(owner,driver);
  for(const dependency of owner.dependencies)validateDependencyFormats(dependency,driver);
 }
 for(const worksheet of review.worksheetRules)validateDependencyFormats(worksheet.rulesContext,driver);
}
function readRelativeDisplay(value:unknown):void {
 const row=object(value,['destination'],['source','reviewedLiteral']);string(row.destination);
 if(Object.hasOwn(row,'source')===Object.hasOwn(row,'reviewedLiteral'))throw Error('Ambiguous relative display binding');
 if(Object.hasOwn(row,'source')){relativeBinding(row.source);return;}
 const literal=object(row.reviewedLiteral,['value','basis']);string(literal.value);string(literal.basis);
}
export function compatibilityJson(value:unknown):string {
 return JSON.stringify(value,(_key,child)=>child&&typeof child==='object'&&!Array.isArray(child)?Object.fromEntries(Object.keys(child).sort().map(key=>[key,child[key]])):child);
}
export async function compatibilityHash(value:unknown,digest:SourceDigest):Promise<string> {
 return hash(await digest.sha256(new TextEncoder().encode(compatibilityJson(value))));
}
function root(reconstruction:RecordReconstructionResult,collection:string,id:string,index?:RecordIndex):ReconstructedPackRecord {
 const rows=index?index.get(recordKey(collection,id))??[]:reconstruction.records.filter(row=>row.collection===collection&&row.record.id===id);
 if(rows.length!==1)throw Error('Missing/ambiguous compatibility target');return rows[0];
}
export function compatibilityDefinition(reconstruction:RecordReconstructionResult,address:CanonicalTargetAddress):unknown {return sourceDefinition(reconstruction,address);}
function sourceDefinition(reconstruction:RecordReconstructionResult,address:CanonicalTargetAddress,index?:RecordIndex):unknown {
 validateContainment(address);
 if(!address.parentIds.length&&!address.collection.startsWith('advancement.'))return root(reconstruction,address.collection,address.localId,index).record;
 if(address.collection.startsWith('advancement.'))return advancementDefinition(reconstruction,address);
 const [collection,...path]=address.collection.split('.'),entry=root(reconstruction,collection,address.parentIds[0],index);
 return nestedDefinition(entry,address,path.join('.'));
}
function advancementDefinition(r:RecordReconstructionResult,a:CanonicalTargetAddress):unknown {
 const tier=r.advancement?.tiers.find(t=>'tier:'+t.tier===(a.parentIds[0]??a.localId));if(!tier)throw Error('Missing compatibility tier');
 if(a.collection==='advancement.tiers')return tier;
 const option=tier.choice.options.find(o=>o.id===a.localId);if(!option)throw Error('Missing compatibility advancement option');return option;
}
function classDefinition(record:Extract<ReconstructedPackRecord,{collection:'classes'}>['record'],a:CanonicalTargetAddress,path:string):unknown {
 switch(path){
 case 'hopeFeature':if(a.localId==='hopeFeature')return record.hopeFeature;break;
 case 'backgroundQuestionPrompts':return requireChild(record.backgroundQuestionPrompts??[],a.localId);
 case 'connectionQuestionPrompts':return requireChild(record.connectionQuestionPrompts??[],a.localId);
 }
 throw Error('Invalid class compatibility target');
}
function transformationDefinition(record:Extract<ReconstructedPackRecord,{collection:'transformations'}>['record'],a:CanonicalTargetAddress,path:string):unknown {
 if(path==='features')return requireChild(record.features,a.localId);
 if(path==='questions')return requireChild(record.questions??[],a.localId);
 throw Error('Invalid transformation compatibility target');
}
function communityDefinition(record:Extract<ReconstructedPackRecord,{collection:'communities'}>['record'],a:CanonicalTargetAddress,path:string):unknown {
 if(path!=='feature'||record.feature.id!==a.localId)throw Error('Invalid community compatibility target');return record.feature;
}
function nestedDefinition(entry:ReconstructedPackRecord,a:CanonicalTargetAddress,path:string):unknown {
 switch(entry.collection){
 case 'classes':return classDefinition(entry.record,a,path);
 case 'communities':return communityDefinition(entry.record,a,path);
 case 'ancestries':if(path==='features')return requireChild(entry.record.features,a.localId);break;
 case 'transformations':return transformationDefinition(entry.record,a,path);
 case 'externalRulesSections':return externalDefinition(entry.record,a,path);
 }
 throw Error('Unsupported compatibility target containment');
}
function requireChild<T extends {readonly id?:string}>(rows:readonly T[],id:string):T {
 const matches=rows.filter(row=>row.id===id);if(matches.length!==1)throw Error('Missing/ambiguous compatibility child');return matches[0];
}
function externalChildren(section:Extract<ReconstructedPackRecord,{collection:'externalRulesSections'}>['record'],path:string):readonly Pick<import('../contracts/records').PackExternalFeatureSourceRecord,'id'>[]|undefined {
 switch(path){
 case 'options':return section.options;
 case 'sections':return section.sections;
 case 'setupFields':return section.setupFields;
 case 'levelUpOptions':return section.levelUpOptions;
 }
}
function externalDefinition(section:Extract<ReconstructedPackRecord,{collection:'externalRulesSections'}>['record'],a:CanonicalTargetAddress,path:string):unknown {
 if(path==='options.features')return requireChild(requireChild(section.options??[],a.parentIds[1]).features??[],a.localId);
 const children=externalChildren(section,path);if(children)return requireChild(children,a.localId);
 throw Error('Unsupported external compatibility target');
}
export async function fingerprintSourceDefinition(r:RecordReconstructionResult,target:CanonicalTargetAddress,digest:SourceDigest):Promise<string> {
 return compatibilityHash(compatibilityDefinition(r,target),digest);
}
function sourceSelector(relative:RelativeSourcePartSelector,sourceId:string):SourcePartSelector {
 const {format:_,...rest}=relative;return {sourceId,...rest};
}
function sameSelector(a:SourcePartSelector,b:SourcePartSelector):boolean {return sourcePartKey(a)===sourcePartKey(b);}
function indexed(selector:SourcePartSelector,context:CompatibilityContext):boolean {
 if(context.selectorKeys.has(sourcePartKey(selector)))return true;
 const candidates=context.aliases.get(aliasKey(selector))??[];
 return candidates.some(entry=>entry.sources.some(source=>canonicalAlias(source,selector,context.input,entry.target,context.roots)));
}
function canonicalAlias(source:SourcePartSelector,selector:SourcePartSelector,input:SourceCompatibilityInput,address:CanonicalTargetAddress,index?:RecordIndex):boolean {
 if(!unboundExternalPair(source,selector))return false;
 if(source.recordSet!=='classes.externalSections'+address.collection.slice('externalRulesSections'.length))return false;
 if(selector.localId!==address.localId||compatibilityJson(selector.parentIds)!==compatibilityJson(sourceParents(address,selector.recordSet,input.sourceReconstruction,index)))return false;
 const parts=input.sourceReconstruction.sourceParts;
 return parts.has(sourcePartKey(source))&&parts.has(sourcePartKey(selector))&&stableStructuralEqual(parts.get(sourcePartKey(source)),parts.get(sourcePartKey(selector)));
}
export function bindRelativeSourceSelector(relative:RelativeSourcePartSelector,input:SourceCompatibilityInput):readonly SourcePartSelector[] {return bindSelector(relative,new CompatibilityContext(input));}
function bindSelector(relative:RelativeSourcePartSelector,context:CompatibilityContext):readonly SourcePartSelector[] {
 const matches=(context.bindings.get(relative.format)??[]).map(binding=>sourceSelector(relative,binding.sourceId))
  .filter(selector=>context.input.sourceReconstruction.sourceParts.has(sourcePartKey(selector))&&indexed(selector,context));
 if(!matches.length)throw Error('Missing indexed relative source');
 return matches.sort((a,b)=>a.sourceId.localeCompare(b.sourceId));
}
export async function fingerprintSourceContext(input:SourceCompatibilityInput,part:SourceCompatibilityPart,digest:SourceDigest):Promise<readonly string[]> {
 return fingerprintSelectors(input,part,digest,bindSelector(part.source,new CompatibilityContext(input)));
}
async function fingerprintSelectors(input:SourceCompatibilityInput,part:SourceCompatibilityPart,digest:SourceDigest,selectors:readonly SourcePartSelector[]):Promise<readonly string[]> {
 const hashes:string[]=[];
 for(const selector of selectors){
  input.signal?.throwIfAborted();const captured=input.sourceReconstruction.sourceParts.get(sourcePartKey(selector))!;
  const text=captured[part.source.part];if(text===undefined)throw Error('Missing compatibility source part');
  hashes.push(part.source.part==='text'?await retainedPartFingerprint(captured,part.recipe,digest):await canonicalSourceFingerprint(text,digest));
  input.signal?.throwIfAborted();
 }
 return hashes;
}
function failure(target:CanonicalTargetAddress,sourceId:string,message:string):never {throw sourceDiagnostic('unsupported-mechanics',message,sourceId,'interpreted',{owner:target});}
function structural(entry:ReconstructedPackRecord):boolean {
 return (entry.collection==='weapons'||entry.collection==='armors')&&entry.record.features.length===0&&entry.record.enhancements===undefined;
}
function applicable(source:SourcePartSelector,policy:SourceCompatibilityOwner,input:SourceCompatibilityInput,index?:RecordIndex):boolean {
 return [policy.source,...policy.parts.map(p=>p.source),...policy.dependencies.flatMap(d=>d.parts.map(p=>p.source))].some(relative=>{
  if(!input.bindings.some(b=>b.sourceId===source.sourceId&&b.format===relative.format))return false;
  const candidate=sourceSelector(relative,source.sourceId);return sameSelector(source,candidate)||canonicalAlias(source,candidate,input,policy.target,index);
 });
}
async function verifyDependency(context:CompatibilityContext,entry:SourceCompatibilityDependency,digest:SourceDigest):Promise<void> {
 if(await compatibilityHash(sourceDefinition(context.input.sourceReconstruction,entry.target,context.roots),digest)!==entry.definitionSha256)throw Error('Changed numeric/source definition context');
 for(const part of entry.parts)await verifyPartContext(context,entry.target,part,digest);
}
async function verifyPartContext(context:CompatibilityContext,address:CanonicalTargetAddress,part:SourceCompatibilityPart,digest:SourceDigest):Promise<void> {
 const selectors=bindSelector(part.source,context);
 const values=await fingerprintSelectors(context.input,part,digest,selectors);
 for(let index=0;index<values.length;index++)if(values[index]!==part.sha256)failure(address,selectors[index].sourceId,'Changed operative source context');
}
function supplierRows(catalog:unknown,kind:'interpreted'|'retained'):unknown[] {return array(catalogObject(catalog)[kind]);}
function supplierTarget(value:unknown):CanonicalTargetAddress {return target(object(value,['target'],Object.keys(value&&typeof value==='object'?value:{}).filter(k=>k!=='target')).target);}
async function verifyDelegation(proof:SourceCompatibilitySupplier,context:CompatibilityContext,policy:CompilerCompatibilityReview,catalog:unknown,digest:SourceDigest,seen:Set<string>):Promise<void> {
 const key=compatibilityTargetKey(proof.target);
 if(seen.has(key))throw Error('Cyclic delegated compatibility supplier');
 const owners=context.owners.get(key)??[];if(!owners.length)throw Error('Missing delegated supplier');
 if(await compatibilityHash(owners,digest)!==proof.semanticSha256)throw Error('Changed delegated supplier policy');
 for(const owner of owners)await verifyDelegatedOwner(owner,context,policy,catalog,digest,new Set([...seen,key]));
}
async function verifyDelegatedOwner(owner:SourceCompatibilityOwner,context:CompatibilityContext,policy:CompilerCompatibilityReview,catalog:unknown,digest:SourceDigest,seen:Set<string>):Promise<void> {
 if(!genericStructuralPolicy(context,owner))await verifyDependency(context,owner,digest);
 for(const dependency of owner.dependencies)await verifyDependency(context,dependency,digest);
 for(const child of owner.suppliers)await verifySupplier(child,context,policy,catalog,digest,seen);
}
async function verifySupplier(proof:SourceCompatibilitySupplier,context:CompatibilityContext,policy:CompilerCompatibilityReview,catalog:unknown,digest:SourceDigest,seen:Set<string>):Promise<void> {
 const key=compatibilityTargetKey(proof.target);sourceDefinition(context.input.sourceReconstruction,proof.target,context.roots);
 if(proof.kind==='delegated'){await verifyDelegation(proof,context,policy,catalog,digest,seen);return;}
 const rows=context.suppliers.get(proof.kind+':'+key)??[];
 if(rows.length!==1||await compatibilityHash(rows[0],digest)!==proof.semanticSha256)throw Error('Missing/changed semantic supplier');
}
function genericStructuralPolicy(context:CompatibilityContext,owner:SourceCompatibilityOwner):boolean {
 if(owner.disposition!=='structural'||owner.suppliers.length)return false;
 const entry=context.roots.get(recordKey(owner.target.collection,owner.target.localId))?.[0];
 return entry!==undefined&&structural(entry);
}
async function verifyOwner(context:CompatibilityContext,owner:SourceCompatibilityOwner,policy:CompilerCompatibilityReview,catalog:unknown,digest:SourceDigest):Promise<void> {
 if(!genericStructuralPolicy(context,owner))await verifyDependency(context,owner,digest);
 for(const dependency of owner.dependencies)await verifyDependency(context,dependency,digest);
 for(const supplier of owner.suppliers)await verifySupplier(supplier,context,policy,catalog,digest,new Set([compatibilityTargetKey(owner.target)]));
}
async function verifyOrigin(context:CompatibilityContext,policy:CompilerCompatibilityReview,catalog:unknown,digest:SourceDigest,address:CanonicalTargetAddress,source:SourcePartSelector):Promise<void> {
 const key=compatibilityTargetKey(address);
 const matches=context.owners.get(key)??[];
 if(!matches.length){verifyStructural(context,address,source);return;}
 try{for(const owner of matches)await verifyOwner(context,owner,policy,catalog,digest);}catch(error){rethrowOriginFailure(error,context.input,address,source.sourceId);}
}
function rethrowOriginFailure(error:unknown,input:SourceCompatibilityInput,address:CanonicalTargetAddress,sourceId:string):never {
 input.signal?.throwIfAborted();
 if(error instanceof Error&&'code' in error&&error.code==='unsupported-mechanics')throw error;
 failure(address,sourceId,error instanceof Error?error.message:String(error));
}
function verifyStructural(context:CompatibilityContext,address:CanonicalTargetAddress,source:SourcePartSelector):void {
 const entry=context.roots.get(recordKey(address.collection,address.localId))?.[0];
 if(entry&&structural(entry))return;
 failure(address,source.sourceId,'Unsupported operative source owner');
}
export async function validateSourceCompatibility(input:SourceCompatibilityInput,policy:CompilerCompatibilityReview,catalog:unknown,digest:SourceDigest):Promise<void> {
 input.signal?.throwIfAborted();const context=new CompatibilityContext(input,policy.owners,catalog);validateIndex(context);
 for(const contributor of input.contributors)for(const source of contributor.sources)await verifyOrigin(context,policy,catalog,digest,contributor.target,source);
 input.signal?.throwIfAborted();
}
export function bindRelativeSourceBinding(value:unknown,input:SourceCompatibilityInput):unknown {return bindSourceBinding(value,new CompatibilityContext(input));}
function bindSourceBinding(value:unknown,context:CompatibilityContext):unknown {
 readRelativeDisplay(value);const row=closed(value,['destination'],['source','reviewedLiteral']);
 if(row.source===undefined)return row;
 const relative=relativeBinding(row.source),selector=bindSelector(relative,context)[0];
 return {destination:row.destination,source:{...selector,part:relative.part,...(relative.slice?{slice:relative.slice}:{})}};
}
export function boundInterpretedRows(catalog:unknown,input:SourceCompatibilityInput):readonly unknown[] {
 const policyOwners=array(catalogObject(catalog).owners).map(owner);
 const context=new CompatibilityContext(input,policyOwners,catalog);
 const allowed=authorizedSuppliers(context,'interpreted');
 return supplierRows(catalog,'interpreted').filter(value=>allowed.has(compatibilityTargetKey(supplierTarget(value)))).map(value=>{
  const row=object(value,['format','recordSet','recordId','target','data','sourceBindings']);
  const source=bindSelector({format:format(row.format),recordSet:string(row.recordSet),parentIds:sourceParents(target(row.target),string(row.recordSet),input.sourceReconstruction,context.roots),localId:string(row.recordId)},context)[0];
  const {format:_,...rest}=row;return {...rest,sourceId:source.sourceId,sourceBindings:array(row.sourceBindings).map(b=>bindSourceBinding(b,context))};
 });
}
function sourceParents(address:CanonicalTargetAddress,route:string,r:RecordReconstructionResult,index?:RecordIndex):readonly string[] {
 if(route==='classes.features'){const entry=root(r,'classFeatures',address.localId,index);if(entry.collection==='classFeatures')return [entry.record.classId];}
 if(route==='classes.subclasses.stageCards')return stageParents(address,r,index);
 if(route.startsWith('classes.externalSections'))return externalParents(address,r,index);
 return address.parentIds;
}
function stageParents(address:CanonicalTargetAddress,r:RecordReconstructionResult,index?:RecordIndex):readonly string[] {
 const card=root(r,'cards',address.localId,index);if(card.collection!=='cards'||card.record.cardType!=='subclass')throw Error('Invalid compatibility stage owner');
 const subclass=root(r,'subclasses',card.record.subclassId,index);if(subclass.collection!=='subclasses')throw Error('Invalid compatibility subclass');
 return [subclass.record.classId,subclass.record.id];
}
function externalParents(address:CanonicalTargetAddress,r:RecordReconstructionResult,index?:RecordIndex):readonly string[] {
 const section=root(r,'externalRulesSections',address.parentIds[0]??address.localId,index);
 if(section.collection!=='externalRulesSections')throw Error('Invalid compatibility external owner');
 return [externalClassId(section.record,r.records),...address.parentIds];
}

function snapshotReconstruction(value:RecordReconstructionResult):RecordReconstructionResult {
 const parts=new Map([...value.sourceParts].map(([key,part])=>[key,freezeData(structuredClone(part))]));
 return Object.freeze({...value,records:freezeData(structuredClone(value.records)),sourceParts:readonlySourceParts(parts),requestedRoutes:Object.freeze([...value.requestedRoutes]),...(value.advancement?{advancement:freezeData(structuredClone(value.advancement))}:{})});
}
export function snapshotCompatibilityInput(input:SourceCompatibilityInput):SourceCompatibilityInput {
 const sourceReconstruction=snapshotReconstruction(input.sourceReconstruction);
 return Object.freeze({...input,sourceReconstruction,reconstruction:input.reconstruction===input.sourceReconstruction?sourceReconstruction:snapshotReconstruction(input.reconstruction),bindings:freezeData(structuredClone(input.bindings)),contributors:freezeData(structuredClone(input.contributors))});
}
function knownAliasKeys(context:CompatibilityContext):Set<string> {
 const input=context.input,keys=new Set(context.selectorKeys);
 for(const entry of input.contributors)for(const source of entry.sources){
  keys.add(sourcePartKey(source));
  if(source.localId===undefined&&source.recordSet.startsWith('classes.externalSections'))keys.add(sourcePartKey({sourceId:source.sourceId,recordSet:source.recordSet,parentIds:sourceParents(entry.target,source.recordSet,input.sourceReconstruction,context.roots),localId:entry.target.localId}));
 }
 return keys;
}
function validateRootCoverage(context:CompatibilityContext):void {
 const input=context.input;
 for(const entry of input.sourceReconstruction.records){
  const found=context.contributors.has(compatibilityTargetKey({collection:entry.collection,parentIds:[],localId:entry.record.id}));
  if(!found)failure({collection:entry.collection,parentIds:[],localId:entry.record.id},input.bindings[0]?.sourceId??'','Missing source contributor coverage');
 }
}
function validateContributorCoverage(input:SourceCompatibilityInput,ids:readonly string[]):void {
 for(const entry of input.contributors)for(const source of entry.sources){
  if(!ids.includes(source.sourceId)||!input.sourceReconstruction.sourceParts.has(sourcePartKey(source)))failure(entry.target,source.sourceId,'Invalid source contributor coverage');
 }
}
function validateIndex(context:CompatibilityContext):void {
 const input=context.input,ids=input.bindings.map(b=>b.sourceId);
 if(new Set(ids).size!==ids.length)throw Error('Ambiguous runtime source bindings');
 const keys=knownAliasKeys(context);validateRootCoverage(context);validateContributorCoverage(input,ids);
 for(const key of input.sourceReconstruction.sourceParts.keys())if(!keys.has(key))throw Error('Unindexed source part');
}
function authorizedSuppliers(context:CompatibilityContext,kind:'interpreted'|'retained'):Set<string> {
 const input=context.input;
 const result=new Set<string>(),seen=new Set<string>();
 const visit=(item:SourceCompatibilityOwner):void=>{
  const key=compatibilityJson([item.target,item.source]);if(seen.has(key))return;seen.add(key);
  for(const proof of item.suppliers){
   if(proof.kind===kind)result.add(compatibilityTargetKey(proof.target));
   if(proof.kind==='delegated')(context.owners.get(compatibilityTargetKey(proof.target))??[]).forEach(visit);
  }
 };
 for(const entry of input.contributors)for(const source of entry.sources)(context.owners.get(compatibilityTargetKey(entry.target))??[]).filter(owner=>applicable(source,owner,input,context.roots)).forEach(visit);
 return result;
}

function validateContainment(address:CanonicalTargetAddress):void {
 const counts:Readonly<Record<string,number>>={'classes.hopeFeature':1,'classes.backgroundQuestionPrompts':1,'classes.connectionQuestionPrompts':1,'communities.feature':1,'ancestries.features':1,'transformations.features':1,'transformations.questions':1,'externalRulesSections.options':1,'externalRulesSections.options.features':2,'externalRulesSections.sections':1,'externalRulesSections.setupFields':1,'externalRulesSections.levelUpOptions':1,'advancement.tiers.choice.options':1};
 if(address.parentIds.length!==(counts[address.collection]??0))throw Error('Invalid compatibility target containment');
}

function unboundExternalPair(source:SourcePartSelector,selector:SourcePartSelector):boolean {
 return source.recordSet.startsWith('classes.externalSections')&&source.sourceId===selector.sourceId&&source.recordSet===selector.recordSet&&source.localId===undefined;
}

/** Materialize only retained suppliers proven reachable from actual source owners. */
export function boundRetainedOwners(catalog: unknown, input: SourceCompatibilityInput): readonly unknown[] {
  const policyOwners = array(catalogObject(catalog).owners).map(owner);
  const context=new CompatibilityContext(input,policyOwners,catalog);
  const allowed = authorizedSuppliers(context, 'retained');
  return supplierRows(catalog, 'retained')
    .filter(value => allowed.has(compatibilityTargetKey(supplierTarget(value))))
    .map(value => {
      const row = object(value, ['target', 'source', 'sourceBindings', 'data']);
      const source = bindSelector(relativePart(row.source), context)[0];
      return { ...row, source, sourceBindings: array(row.sourceBindings).map(binding => bindSourceBinding(binding, context)) };
    });
}
