import retainedDisplayPlan from '../../../tools/pack_metadata/retained-display-bindings.json' with {type:'json'};
import {stableStructuralEqual} from '../../app/managers/structuralEquality';
import type {CanonicalTargetAddress} from '../contracts/metadata';
import type {CompilerRecordGrammar}from'../driver/SourceInterpretationDriver';
import {interpretedSourceOwner}from'./metadataOwner';
import type { RecordReconstructionResult } from '../contracts/records';
import type { InterpretedSourceBinding,InterpretedMetadataContext } from '../contracts/metadata';
import { sourcePartKey } from '../reconstruction/recordIdentity';
export function boundText(binding:InterpretedSourceBinding,reconstruction:RecordReconstructionResult):string {
  if(!binding.source)throw new Error('Unsupported enhancement literal binding');
  const selector=binding.source;const parts=reconstruction.sourceParts.get(sourcePartKey(selector));const text=parts?.[selector.part];
  if (text===undefined) throw new Error('Missing captured source part');
  if (!selector.slice) return text;
  const {start,end}=selector.slice;
  if (start<0 || end<=start || end>text.length) throw new Error('Invalid source slice bounds');
  return text.slice(start,end);
}

function ownerName(row:InterpretedMetadataContext,r:RecordReconstructionResult,driver:CompilerRecordGrammar):string {const parts=r.sourceParts.get(sourcePartKey(interpretedSourceOwner(row,r,driver)));if(!parts)throw new Error('Missing source display owner');return parts.name;}
// Closed reviewed display compatibility, never a source-record enumeration catalog.
const activationOwners:Readonly<Record<string,string>>={
 'domainCards/domain-splendor-overwhelming-aura':'overwhelming-aura',
 'classes.subclasses.stageCards/subclass-elemental-origin-mastery-transcendence':'transcendence',
 'classes.subclasses.stageCards/subclass-warden-of-the-elements-foundation-elemental-incarnation':'elemental-incarnation',
 'classes.hopeFeature/rogue::hopeFeature':'rogue-s-dodge','classes.hopeFeature/warrior::hopeFeature':'no-mercy',
 'equipmentItems/growing-potion':'growing-potion','equipmentItems/shrinking-potion':'shrinking-potion'};
function elementOwner(row:InterpretedMetadataContext):boolean {return row.recordSet==='classes.subclasses.stageCards'&&row.target.collection==='cards'&&row.recordId==='subclass-elemental-origin-foundation-elementalist'&&row.target.localId===row.recordId&&row.target.parentIds.length===0;}
function activationCaption(path:string,row:InterpretedMetadataContext,name:string):string|undefined {const action=activationOwners[row.recordSet+'/'+row.recordId];if(!action||path!=='runtimeActions[id='+action+'].activationLabel')return undefined;return'Activate '+name;}
function elementCaption(path:string,row:InterpretedMetadataContext):string|undefined {if(!elementOwner(row))return undefined;const m=/^buildChoices\[id=element\]\.options\[id=(air|earth|fire|lightning|water)\]\.label$/u.exec(path);return m?m[1][0].toUpperCase()+m[1].slice(1):undefined;}
function companionExperienceCaption(path:string,row:InterpretedMetadataContext):string|undefined {if(row.recordSet!=='classes.externalSections.levelUpOptions'||row.target.collection!=='externalRulesSections.levelUpOptions'||row.recordId!=='ranger-companion:intelligent'||row.target.localId!==row.recordId||row.target.parentIds.join()!=='ranger-companion')return undefined;const prefix='enhancementRequestTemplates[id=intelligent-experience-bonus]';if(path===prefix+'.prompt')return'Choose one Companion Experience to receive this bonus.';if(path===prefix+'.input.label')return'Companion Experience';return undefined;}
function experienceCaption(path:string,row:InterpretedMetadataContext):string|undefined {if(row.recordSet==='classes.externalSections.levelUpOptions')return companionExperienceCaption(path,row);if(row.recordSet!=='ancestries.features'||row.recordId!=='clank-purposeful-design'||row.target.parentIds.join()!=='clank')return undefined;const root='enhancementRequestTemplates[id=purposeful-design-experience-bonus]';if(path===root+'.prompt')return'Choose one Experience to receive this bonus.';if(path===root+'.input.label')return'Experience';return undefined;}
function traitCaption(path:string,row:InterpretedMetadataContext):string|undefined {if(row.recordSet!=='classes.subclasses.stageCards'||row.recordId!=='subclass-elemental-origin-mastery-transcendence')return undefined;return path==='runtimeActions[id=transcendence].options[id=character-trait].targetInput.label'?'Character trait':undefined;}
const starterDescriptions:Readonly<Record<string,string>>={torch:'A torch included in the standard starting inventory.','rope-50-feet':'Fifty feet of rope included in the standard starting inventory.','basic-supplies':'Basic supplies included in the standard starting inventory.'};
const companionDisplays:Readonly<Record<string,readonly [string,string]>>={'step-1:type':['Companion type','Describe what kind of companion travels with the character.'],'step-1:value':['Name Your Companion',"Enter the companion's name."],'attack:description':['Attack description','Describe how the companion makes its standard attack.'],'attack:damageType':['Damage type','Choose whether the standard attack deals physical or magic damage.']};
function className(id:string,r:RecordReconstructionResult):string|undefined {const records=r.records.filter(e=>e.collection==='classes'&&e.record.id===id);return records.length===1?records[0].record.name:undefined;}
function classItemCaption(row:InterpretedMetadataContext,r:RecordReconstructionResult):string|undefined {if(row.recordSet!=='classItems'||row.target.collection!=='items')return undefined;const classes=r.records.filter(e=>e.collection==='classes'&&e.record.classItemChoices?.includes(row.recordId));return classes.length===1?'Class item option for the '+classes[0].record.name+'.':undefined;}
function focusCaption(row:InterpretedMetadataContext,r:RecordReconstructionResult):string|undefined {if(row.recordSet!=='spellcastingFocusItems'||row.target.collection!=='items')return undefined;const items=r.records.filter(e=>e.collection==='items'&&e.record.id===row.recordId);if(items.length!==1||items[0].collection!=='items'||items[0].record.classIds?.length!==1)return undefined;const id=items[0].record.classIds[0],name=className(id,r);return name&&row.recordId===id+'-spellcasting-focus'?'Suggested item types the '+name+' can use to carry their spells.':undefined;}
function inventoryCaption(path:string,row:InterpretedMetadataContext,r:RecordReconstructionResult):string|undefined {if(row.recordSet!=='classes'||row.target.collection!=='classes')return undefined;const name=className(row.recordId,r);if(!name)return undefined;if(path==='startingInventory.choices[id=starter-potion].label')return'Choose one potion';return path==='startingInventory.choices[id='+row.recordId+'-class-item].label'?'Choose one '+name+' item':undefined;}
function companionCaption(path:string,row:InterpretedMetadataContext):string|undefined {if(row.recordSet!=='classes.externalSections.setupFields'||row.target.collection!=='externalRulesSections.setupFields')return undefined;const pair=companionDisplays[row.target.localId];return path==='label'?pair?.[0]:path==='helpText'?pair?.[1]:undefined;}
function formStatOwner(row:InterpretedMetadataContext):boolean {return row.recordSet==='classes.externalSections.options'&&row.target.collection==='externalRulesSections.options'&&row.target.parentIds.join()==='beastform-options'&&row.recordId===row.target.localId;}
function formStatCaption(path:string,row:InterpretedMetadataContext,r:RecordReconstructionResult):string|undefined {if(!formStatOwner(row))return undefined;const m=/^enhancements\[id=(beastform-options-[a-z-]+)-(agility|strength|finesse|instinct|presence|knowledge|evasion)\]\.name$/u.exec(path);if(!m||m[1]!==row.recordId.replace(':','-'))return undefined;const option=formOption(row,r);return option?option.name+' '+m[2][0].toUpperCase()+m[2].slice(1):undefined;}
function formOption(row:InterpretedMetadataContext,r:RecordReconstructionResult){const roots=r.records.filter(x=>x.collection==='externalRulesSections'&&x.record.id==='beastform-options');if(roots.length!==1||roots[0].collection!=='externalRulesSections')return undefined;const options=roots[0].record.options?.filter(x=>x.id===row.recordId);return options?.length===1?options[0]:undefined;}
function progressionOwner(row:InterpretedMetadataContext):boolean {
 return row.recordSet==='classes'&&row.target.collection==='classes'&&row.target.parentIds.length===0&&row.recordId==='brawler'&&row.target.localId===row.recordId;
}
function progressionCaption(path:string,row:InterpretedMetadataContext):string|undefined {
 if(!progressionOwner(row))return undefined;
 const catalog=/^valueCatalogs\[id=combo-die-size\]\.values\[sourceOrder=([1-4])\]\.label$/u.exec(path);
 if(catalog)return ['d4','d6','d8','d10'][Number(catalog[1])-1];
 const option=/^advancementOptions\[id=brawler-tier-[234]-combo-die-step\]\.(name|choice\.input\.label|choice\.options\[id=combo-die\]\.label)$/u.exec(path);
 if(!option)return undefined;
 return option[1]==='name'?'Increase Combo Die':option[1]==='choice.input.label'?'Increase':'Combo Die';
}
type LiteralPolicy=(path:string,row:InterpretedMetadataContext,r:RecordReconstructionResult,driver?:CompilerRecordGrammar)=>string|undefined;
const literalPolicies:Readonly<Record<string,LiteralPolicy>>={
 'combo-die-progression-catalog':(p,row)=>p.startsWith('valueCatalogs[')?progressionCaption(p,row):undefined,
 'retained-progression-display-labels':(p,row)=>p.startsWith('advancementOptions[')?progressionCaption(p,row):undefined,
 'retained-form-stat-contribution-display':formStatCaption,
 'retained-item-effect-display':(p,r)=>r.recordSet==='equipmentItems'&&r.target.collection==='items'&&p==='enhancements[id='+r.recordId+'-effect].name'?'Effect':undefined,
 'retained-runtime-action-activation-label':(p,row,r,driver)=>driver?activationCaption(p,row,ownerName(row,r,driver)):undefined,
 'retained-element-choice-display':(p,row)=>elementOwner(row)&&p==='buildChoices[id=element].label'?'Choose an element':undefined,
 'retained-element-choice-option-display':elementCaption,
 'retained-trait-target-display':traitCaption,
 'retained-experience-request-display-labels':experienceCaption,
 'retained-class-item-description':(p,row,r)=>p==='text'?classItemCaption(row,r):undefined,
 'retained-starter-item-descriptions':(p,row)=>p==='text'&&row.recordSet==='starterGearItems'&&row.target.collection==='items'?starterDescriptions[row.recordId]:undefined,
 'retained-spell-carrier-description':(p,row,r)=>p==='text'?focusCaption(row,r):undefined,
 'retained-starting-inventory-display':inventoryCaption,
 'retained-companion-setup-display':companionCaption};
/** Exact reviewed tuple data shares the existing literal-policy boundary. */
export function readRetainedReviewedLiteral(binding:InterpretedSourceBinding,target:CanonicalTargetAddress):string {
 const owner=retainedDisplayPlan.owners.find(entry=>stableStructuralEqual(entry.target,target));
 const match=owner?.sourceBindings.find(entry=>entry.destination===binding.destination&&'reviewedLiteral' in entry);
 if(!binding.reviewedLiteral||!match||!stableStructuralEqual(match.reviewedLiteral,binding.reviewedLiteral))throw new Error('Invalid retained reviewed literal tuple');
 return binding.reviewedLiteral.value;
}
function retainedLiteralFallback(binding:InterpretedSourceBinding,target:CanonicalTargetAddress):string|undefined {
 try{return readRetainedReviewedLiteral(binding,target);}catch{return undefined;}
}
export function readReviewedLiteral(binding:InterpretedSourceBinding,row:InterpretedMetadataContext,r:RecordReconstructionResult,driver?:CompilerRecordGrammar):string {const literal=binding.reviewedLiteral;if(!literal)throw new Error('Missing reviewed literal');const expected=literalPolicies[literal.basis]?.(binding.destination,row,r,driver)??retainedLiteralFallback(binding,row.target);if(expected===undefined||literal.value!==expected)throw new Error('Invalid reviewed literal owner/value');return literal.value;}

/** One consumed binding index shared by materialization and semantic stripping. */
export class MetadataBindingConsumption {
 readonly #values=new Map<string,InterpretedSourceBinding>();
 readonly #used=new Set<string>();
 constructor(bindings:readonly InterpretedSourceBinding[]){
  for(const binding of bindings){
   if(this.#values.has(binding.destination))throw new Error('Duplicate common binding destination');
   this.#values.set(binding.destination,binding);
  }
 }
 take(destination:string):InterpretedSourceBinding {
  const binding=this.#values.get(destination);
  if(!binding||this.#used.has(destination))throw new Error('Missing/duplicate common display binding');
  this.#used.add(destination);return binding;
 }
 destinations():readonly string[]{return [...this.#values.keys()];}
 finish():void{if(this.#used.size!==this.#values.size)throw new Error('Unused common display binding');}
}

export class MetadataDisplayBindings {
 readonly #row:InterpretedMetadataContext;readonly #r:RecordReconstructionResult;readonly #driver:CompilerRecordGrammar;
 readonly #patterns:readonly RegExp[];readonly #consumption:MetadataBindingConsumption;
 constructor(row:InterpretedMetadataContext,r:RecordReconstructionResult,driver:CompilerRecordGrammar,patterns:readonly RegExp[],skipItemText=false){
  this.#patterns=patterns;this.#row=row;this.#r=r;this.#driver=driver;
  const bindings=row.sourceBindings.filter(b=>!(skipItemText&&(b.destination==='name'||b.destination==='text')));
  for(const binding of bindings)this.#destination(binding.destination);
  this.#consumption=new MetadataBindingConsumption(bindings);
 }
 text(destination:string):string {
  const path=this.#destination(destination),b=this.#consumption.take(path);
  const text=b.source?boundText(b,this.#r):readReviewedLiteral(b,this.#row,this.#r,this.#driver);
  if(!text.trim())throw new Error('Empty common display');return text;
 }
 #destination(path:string):string {if(!this.#patterns.some(p=>p.test(path)))throw new Error('Unknown display binding destination');return path;}
 array(prefix:string):string[] {
  const found=this.#consumption.destinations().filter(p=>p.startsWith(prefix+'[sourceOrder='));
  if(!found.length)throw new Error('Missing bound display array');
  return found.map((_,i)=>this.text(prefix+'[sourceOrder='+(i+1)+']'));
 }
 finish():void {
  this.#consumption.finish();
  if(this.#row.target.collection!=='items'&&this.#row.sourceBindings.some(b=>b.destination==='name'||b.destination==='text'))throw new Error('Protected structural display binding');
 }
}
