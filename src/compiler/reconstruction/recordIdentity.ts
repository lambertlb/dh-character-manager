import { sha256Hex } from '../normalization/sourceDigest.ts';
import type {CompilationFailure,CompilationStage} from '../contracts/browser';
import type {CompilerFormatDriver,CompilerRecordGrammar,SourceRole,DriverReviewedId} from '../driver/SourceInterpretationDriver';
import type { SourcePartSelector } from '../contracts/source';
export function sourcePartKey(selector:SourcePartSelector):string {
  const key:{sourceId:string;recordSet:string;parentIds:readonly string[];localId?:string;sourceOrder?:number}={sourceId:selector.sourceId,recordSet:selector.recordSet,parentIds:selector.parentIds};
  if (selector.localId !== undefined) key.localId=selector.localId;
  if (selector.sourceOrder !== undefined) key.sourceOrder=selector.sourceOrder;
  return JSON.stringify(key);
}
export function nameSlug(name:string):string { return name.toLowerCase().replace(/[^a-z0-9]+/gu,'-').replace(/^-|-$/gu,''); }
export function canonicalName(name:string):string { return name.split(/\s+/u).map(word=>word[0].toUpperCase()+word.slice(1).toLowerCase()).join(' '); }
export function recordId(driver:CompilerRecordGrammar,route:string,name:string,parentName='',parentId?:string):string {
  const reviewed=reviewedId(driver,route,name,parentName);if (reviewed) return reviewed;
  const rule=driver.parser.recordSets.find(record=>record.key===route)?.idRule;
  if (rule==='parentSingleton' && parentId) return parentId+'::'+route.split('.').at(-1);
  return ordinaryId(rule,name,parentId);
}
export function reviewedIdentityFingerprint(route: string, parentName: string, name: string, mode: 'name' | 'clause'): string {
 const normalized = mode === 'name' ? name.toLowerCase() : name.replace(/\s+/gu, ' ').trim();
 return sha256Hex(new TextEncoder().encode(JSON.stringify([route, parentName.toLowerCase(), normalized])));
}
export function reviewedIdentityMatches(entry: DriverReviewedId, route: string, parentName: string, name: string, mode: 'name' | 'clause' = 'name'): boolean {
 if (entry.recordSet !== route || entry.parentName.toLowerCase() !== parentName.toLowerCase()) return false;
 if (entry.name === undefined) return entry.nameMatch === mode && entry.nameSha256 === reviewedIdentityFingerprint(route, parentName, name, mode);
 return mode === 'name' ? entry.name.toLowerCase() === name.toLowerCase()
  : entry.name.replace(/\s+/gu, ' ').trim() === name.replace(/\s+/gu, ' ').trim();
}
function reviewedId(driver:CompilerRecordGrammar,route:string,name:string,parentName:string):string|undefined {
 const matches=driver.identity.reviewedIds.filter(id=>reviewedIdentityMatches(id,route,parentName,name));
 if (matches.length>1) throw new Error('Ambiguous reviewed identity');return matches[0]?.id;
}
export function stageCardId(driver:CompilerRecordGrammar,name:string,parentName:string,parentId:string,stage:'foundation'|'specialization'|'mastery'):string {
 return reviewedId(driver,'classes.subclasses.stageCards',name,parentName) ?? 'subclass-'+parentId+'-'+stage+'-'+nameSlug(name);
}
export function classPromptId(driver:CompilerRecordGrammar,route:string,text:string,parentName:string,parentId:string,order:number):string {
 const kind=route==='classes.backgroundQuestions'?'background':'connection';return reviewedId(driver,route,text,parentName) ?? parentId+'-'+kind+'-question-'+order;
}
function normalizedItemName(name:string):string {
 const text=name.replace(/^(?:a|an)\s+/iu,'');const quantity=/^(\d+)\s+(feet)\s+of\s+(.+)$/iu.exec(text);
 return quantity?nameSlug(quantity[3]+' '+quantity[1]+' '+quantity[2]):nameSlug(text);
}
function ordinaryId(rule:string|undefined,name:string,parentId:string|undefined):string {
  if (rule==='nameSlug') return nameSlug(name);
  if (rule==='normalizedItemName') return normalizedItemName(name);
  if (rule==='parentLocalFeature') return nameSlug(name);
  if (rule==='parentLocalOption'&&parentId) return parentId+':'+nameSlug(name);
  if (!parentId) throw new Error('Missing identity parent');
  const prefixes:Readonly<Record<string,string>>={parentNameSlug:parentId,parentQuestionPromptSlug:parentId+'-question',domainCard:'domain-'+parentId};
  if (!rule || !prefixes[rule]) throw new Error('Unsupported/missing identity rule');return prefixes[rule]+'-'+nameSlug(name);
}

export function freezeData<T>(value:T):T {
  if (value && typeof value==='object') { for (const entry of Object.values(value)) freezeData(entry); Object.freeze(value); }
  return value;
}

export function recordGrammar(driver:CompilerFormatDriver,role:SourceRole):CompilerRecordGrammar {
 const profile=driver.profiles.find(profile=>profile.role===role);
 if(!profile)throw Error('Missing format profile');
 return {rulesVersion:driver.rulesVersion,identity:driver.identity,parser:{topLevelHeadings:profile.topLevelHeadings,recordSets:profile.recordSets,sheetLayouts:profile.sheetLayouts}};
}

export function sourceDiagnostic(code:CompilationFailure['code'],message:string,sourceId:string,stage:CompilationStage,details:Pick<CompilationFailure,'owner'|'conflictingSourceIds'>={}):Error&CompilationFailure {
 return Object.assign(new Error(message),{code,stage,sourceId,...details});
}

function validFailureCode(value:unknown):value is CompilationFailure['code'] {
  return typeof value === 'string' && ['configuration','verification','persistence','connection','source-unavailable','compile','release-mismatch','unsupported-format','ambiguous-format','invalid-content','content-conflict','unsupported-mechanics'].includes(value);
}
function failureText(value:object):Pick<CompilationFailure,'message'|'sourceId'>|undefined {
  if (!('message' in value) || typeof value.message !== 'string') return;
  if ('sourceId' in value) {
    if (typeof value.sourceId !== 'string') return;
    return {message:value.message,sourceId:value.sourceId};
  }
  return {message:value.message};
}
function strings(value:unknown):value is string[] {return Array.isArray(value)&&value.every(item=>typeof item==='string');}
function failureOwner(value:unknown):CompilationFailure['owner'] {
 if(!value||typeof value!=='object')return;
 const collection:unknown=Reflect.get(value,'collection'),localId:unknown=Reflect.get(value,'localId'),parentIds:unknown=Reflect.get(value,'parentIds');
 if(typeof collection!=='string'||typeof localId!=='string'||!strings(parentIds))return;
 return {collection,localId,parentIds:[...parentIds]};
}
function failureDetails(value:object):Pick<CompilationFailure,'owner'|'conflictingSourceIds'>|undefined {
 const details:Pick<CompilationFailure,'owner'|'conflictingSourceIds'>={};
 if('owner'in value){const owner=failureOwner(value.owner);if(!owner)return;Object.assign(details,{owner});}
 if('conflictingSourceIds'in value){if(!strings(value.conflictingSourceIds))return;Object.assign(details,{conflictingSourceIds:[...value.conflictingSourceIds]});}
 return details;
}
export function readCompilationFailure(value:unknown):CompilationFailure|undefined {
  if (!value || typeof value !== 'object') return;
  if (!('code' in value) || !validFailureCode(value.code)) return;
  if (!('stage' in value) || !validStage(value.stage)) return;
  const text = failureText(value);
  if (!text) return;
  const details=failureDetails(value);if(!details)return;
  return {code:value.code,stage:value.stage,...text,...details};
}
function validStage(value:unknown):value is CompilationStage {
  return typeof value === 'string' && ['cache','retrieve','normalize','parse','associate','interpreted','retained','deferred','assemble','complete'].includes(value);
}
