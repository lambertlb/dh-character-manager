import type {EnhancementTemplateRecord,InspectedEnhancementTemplateRecord,InspectedEnhancementTemplateEffect,InspectedEnhancementTemplateDuration,EnhancementTemplateDuration,EnhancementProfileApplicability,EnhancementTemplateTrigger,InspectedEnhancementTarget,ScalarEnhancementTemplate,EnhancementTemplateAmount,CharacterTraitId,EquipmentWeaponDamageType} from '../types';
import {CharacterScalarDefinition} from '../scalars/scalarDefinitions.generated.ts';
import {isRecord} from '../managers/BaseManager';
import {parseWeaponDamageExpression,readWeaponDamageTerm} from '../readModelParsing';
const lifetimes=['permanent','until_short_rest','until_long_rest','until_removed','conditional','while_equipped','while_carried','until_next_rest'] as const;
const traits=['agility','strength','finesse','instinct','presence','knowledge'];
const legacyRules=['add_damage_die_discard_lowest','add_damage_die_on_max_result','upgrade_success_to_critical','disadvantage_on_targeting_rolls','advantage_on_targeting_rolls'] as const;
function object(value:unknown,required:readonly string[],optional:readonly string[]=[]):Record<string,unknown> {if(!isRecord(value)||required.some(k=>!(k in value))||Object.keys(value).some(k=>![...required,...optional].includes(k)))throw new Error('Invalid/missing enhancement field');return value;}
function text(value:unknown):string {if(typeof value!=='string'||!value.trim())throw new Error('Enhancement string is required');return value;}
function finite(value:unknown):number {if(typeof value!=='number'||!Number.isFinite(value))throw new Error('Enhancement amount must be finite');return value;}
function positive(value:unknown):number {const n=finite(value);if(!Number.isSafeInteger(n)||n<1)throw new Error('Enhancement count must be positive');return n;}
const amountFields={fixed:['kind','value'],dice:['kind','count','dieSize'],scalar_lookup:['kind','target']}as const;
function amountKeys(kind:unknown):readonly string[]{if(typeof kind!=='string'||!Object.hasOwn(amountFields,kind))throw new Error('Invalid amount kind');return amountFields[kind as keyof typeof amountFields];}
/** Legacy app readers project known variant fields; strict readers validate raw input. */
export function projectFeatureEnhancementAmount(value:unknown):unknown {if(!isRecord(value))return value;try{return Object.fromEntries(amountKeys(value.kind).filter(k=>Object.hasOwn(value,k)).map(k=>[k,value[k]]));}catch{return value;}}
export function readFeatureEnhancementAmount(value:unknown):EnhancementTemplateAmount {
 if(!isRecord(value))throw new Error('Invalid amount object');const a=object(value,amountKeys(value.kind));
 if(a.kind==='fixed'){return {kind:'fixed',value:finite(a.value)};}
 if(a.kind==='dice'){if(![4,6,8,10,12,20].includes(Number(a.dieSize))||typeof a.dieSize!=='number')throw new Error('Invalid enhancement dice');return {kind:'dice',count:featureCount(a.count),dieSize:a.dieSize as 4|6|8|10|12|20};}
 const definition=CharacterScalarDefinition.tryFromKey(text(a.target));if(a.kind!=='scalar_lookup'||!definition?.isSingleton())throw new Error('Invalid scalar lookup');return {kind:'scalar_lookup',target:definition.key};
}
function featureCount(value:unknown):number {const n=finite(value);if(!Number.isInteger(n)||n<1)throw new Error('Invalid positive feature dice count');return n;}
export function readEnhancementTemplateAmount(value:unknown):EnhancementTemplateAmount {const a=readFeatureEnhancementAmount(value);if(a.kind==='dice'&&!Number.isSafeInteger(a.count))throw new Error('Invalid safe enhancement dice count');return a;}
export function validateEnhancementTemplateAmount(value:unknown,_label:string):void {readEnhancementTemplateAmount(value);}
export function readEnhancementTemplateTarget(value:unknown):ScalarEnhancementTemplate['target'] {
 if(typeof value==='string'){const d=CharacterScalarDefinition.tryFromKey(value);if(d)return d.key;}
 const t=object(value,['kind']);if(t.kind!=='selected_target')throw new Error('Invalid scalar target');return {kind:'selected_target'};
}
function scalarWithAmount(value:unknown,readAmount:(v:unknown)=>EnhancementTemplateAmount):ScalarEnhancementTemplate {
 const e=object(value,['type','target','operation','amount']);const amount=readAmount(e.amount),key=readEnhancementTemplateTarget(e.target);
 if(e.type!=='modifier')throw new Error('Invalid enhancement effect type');if(e.operation==='set'){if(amount.kind!=='fixed')throw new Error('Set requires fixed amount');return {type:'modifier',target:key,operation:'set',amount};}
 if(e.operation!=='add'&&e.operation!=='subtract')throw new Error('Invalid scalar operation');return {type:'modifier',target:key,operation:e.operation,amount};
}
export function readScalarEnhancementTemplate(value:unknown):ScalarEnhancementTemplate {return scalarWithAmount(value,readEnhancementTemplateAmount);}
export function readFeatureScalarEnhancementTemplate(value:unknown):ScalarEnhancementTemplate {return scalarWithAmount(value,readFeatureEnhancementAmount);}
export function readEnhancementProfile(value:unknown):EnhancementProfileApplicability {
 const p=object(value,['scope'],['profileKind']);if(p.scope==='profileKind'){if(p.profileKind!=='companion'&&p.profileKind!=='reference')throw new Error('Invalid profile kind');return {scope:'profileKind',profileKind:p.profileKind};}
 if(!['primary','sourceProfile','all'].includes(text(p.scope))||p.profileKind!==undefined)throw new Error('Invalid profile scope');return {scope:p.scope as 'primary'|'sourceProfile'|'all'};
}
function duration(value:unknown,inspection:boolean):InspectedEnhancementTemplateDuration {
 const d=object(value,['kind']);if(inspection&&d.kind==='persistent')return {kind:'persistent'};const kind=d.kind==='persistent'?'permanent':d.kind;
 if(!lifetimes.some(k=>k===kind))throw new Error('Invalid enhancement duration');return {kind:kind as EnhancementTemplateDuration['kind']};
}
function trigger(value:unknown):EnhancementTemplateTrigger {const t=object(value,['timing','event']);return {timing:text(t.timing),event:text(t.event)};}
function inspectionTarget(value:unknown):InspectedEnhancementTarget {
 const t=object(value,['scope'],['range']);if(t.scope==='self'){object(t,['scope']);return {scope:'self'};}
 if(t.scope==='targets_in_range'&&t.range==='Melee')return {scope:'targets_in_range',range:'Melee'};
 if(t.scope!=='target'||t.range!==undefined&&!['Melee','Very Close'].includes(text(t.range)))throw new Error('Invalid enhancement target applicability');return {scope:'target',...(t.range===undefined?{}:{range:t.range as 'Melee'|'Very Close'})};
}
function scopedScalar(value:Record<string,unknown>):InspectedEnhancementTemplateEffect {
 object(value,['type','target','operation','amount'],['scope']);const {scope,...raw}=value;const effect=readScalarEnhancementTemplate(raw);if(scope===undefined)return effect;
 const accepted:Readonly<Record<string,readonly string[]>>={primary_weapon_attack:[CharacterScalarDefinition.COMBAT_DAMAGE.key,CharacterScalarDefinition.COMBAT_ATTACK_ROLL.key,CharacterScalarDefinition.COMBAT_PROFICIENCY.key],roll_total:[...traits.map(t=>'trait.'+t),CharacterScalarDefinition.COMBAT_SPELLCAST.key],selected_experience:['experience.modifier']};
 if(typeof effect.target!=='string'||!accepted[text(scope)]?.includes(effect.target))throw new Error('Invalid scoped scalar pairing');return {...effect,scope:scope as 'primary_weapon_attack'|'roll_total'|'selected_experience'};
}
function resource(value:Record<string,unknown>):InspectedEnhancementTemplateEffect {
 object(value,['type','target','operation','amount']);if(!['resource.current_hit_points','resource.current_stress','resource.current_armor_slots','resource.hope'].includes(text(value.target)))throw new Error('Invalid resource target');
 if(value.operation!=='add'&&value.operation!=='subtract')throw new Error('Invalid resource operation');const amount=readEnhancementTemplateAmount(value.amount);if(amount.kind==='scalar_lookup')throw new Error('Invalid resource amount');return {type:'resource_change',target:value.target as 'resource.current_hit_points'|'resource.current_stress'|'resource.current_armor_slots'|'resource.hope',operation:value.operation,amount};
}
function allowance(e:Record<string,unknown>):InspectedEnhancementTemplateEffect {object(e,['type','capability','count'],['scope']);return {type:'allowance',capability:text(e.capability),count:positive(e.count),...(e.scope===undefined?{}:{scope:text(e.scope)})};}
function capability(e:Record<string,unknown>):InspectedEnhancementTemplateEffect {object(e,['type','capability','availability']);if(e.availability!=='enabled'&&e.availability!=='disabled')throw new Error('Invalid capability');return {type:'capability',capability:text(e.capability),availability:e.availability};}
function rollRule(e:Record<string,unknown>):InspectedEnhancementTemplateEffect {object(e,['type','rule'],['handling']);const rule=text(e.rule);if(e.handling==='player_managed')return {type:'roll_rule',rule,handling:'player_managed'};if(e.handling!==undefined||!legacyRules.some(r=>r===rule))throw new Error('Invalid player-managed roll rule');return {type:'roll_rule',rule:rule as typeof legacyRules[number]};}
function alternate(e:Record<string,unknown>):InspectedEnhancementTemplateEffect {
 object(e,['type','traitId','range','damage']);const d=object(e.damage,['die'],['type']);const expression=text(d.die),parsed=parseWeaponDamageExpression(expression);
 if(!parsed||!Number.isSafeInteger(parsed.modifier)||parsed.terms.some(t=>!readWeaponDamageTerm(t)))throw new Error('Invalid alternate damage expression');
 if(!traits.includes(text(e.traitId))||!['Melee','Very Close','Close','Far','Very Far'].includes(text(e.range)))throw new Error('Invalid alternate weapon trait/range');
 if(d.type!==undefined&&!['physical','magic','physical-or-magic'].includes(text(d.type)))throw new Error('Invalid alternate damage type');return {type:'alternate_profile',traitId:e.traitId as CharacterTraitId,range:e.range as string,damage:{die:expression,...(d.type===undefined?{}:{type:d.type as EquipmentWeaponDamageType})}};
}
function cost(e:Record<string,unknown>):InspectedEnhancementTemplateEffect {object(e,['type','resource','amount']);if(e.resource!=='stress')throw new Error('Invalid resource cost');return {type:'resource_cost',resource:'stress',amount:positive(e.amount)};}
function extra(e:Record<string,unknown>):InspectedEnhancementTemplateEffect {object(e,['type','count','scope']);if(e.scope!=='within_weapon_range')throw new Error('Invalid extra target scope');return {type:'extra_target',count:positive(e.count),scope:'within_weapon_range'};}
function move(e:Record<string,unknown>):InspectedEnhancementTemplateEffect {object(e,['type','subject','toRange','forced']);if(e.forced!==true)throw new Error('Invalid forced movement');if(e.subject==='target'&&e.toRange==='Melee')return {type:'move',subject:'target',toRange:'Melee',forced:true};if(e.subject==='targets'&&e.toRange==='Close')return {type:'move',subject:'targets',toRange:'Close',forced:true};throw new Error('Invalid movement pair');}
const readers:Readonly<Record<string,(value:Record<string,unknown>)=>InspectedEnhancementTemplateEffect>>={modifier:scopedScalar,resource_change:resource,allowance,capability,roll_rule:rollRule,alternate_profile:alternate,resource_cost:cost,extra_target:extra,move};
function inspectedEffect(value:unknown):InspectedEnhancementTemplateEffect {const e=object(value,['type'],['target','operation','amount','scope','capability','count','availability','rule','handling','traitId','range','damage','resource','subject','toRange','forced']);const read=readers[text(e.type)];if(!read)throw new Error('Invalid enhancement effect type');return read(e);}
function metadata(r:Record<string,unknown>,textMode?:'verbatim'){return {id:textMode==='verbatim'?text(r.id):text(r.id).trim(),...(r.name===undefined?{}:{name:textMode==='verbatim'?text(r.name):text(r.name).trim()}),...(r.sourceText===undefined?{}:{sourceText:textMode==='verbatim'?text(r.sourceText):text(r.sourceText).trim()}),...(r.profile===undefined?{}:{profile:readEnhancementProfile(r.profile)})};}
function effects(value:unknown,read:(effect:unknown)=>InspectedEnhancementTemplateEffect):InspectedEnhancementTemplateEffect[] {if(!Array.isArray(value)||!value.length)throw new Error('Enhancement effects required');return value.map(read);}
function inspected(value:unknown,textMode?:'verbatim'):InspectedEnhancementTemplateRecord {const r=object(value,['id','effects'],['name','sourceText','duration','profile','trigger','target']);return {...metadata(r,textMode),effects:effects(r.effects,inspectedEffect),...(r.duration===undefined?{}:{duration:duration(r.duration,true)}),...(r.trigger===undefined?{}:{trigger:trigger(r.trigger)}),...(r.target===undefined?{}:{target:inspectionTarget(r.target)})};}
function executable(value:unknown):EnhancementTemplateRecord {const r=object(value,['id','effects','duration'],['name','sourceText','profile']);if(!Array.isArray(r.effects)||!r.effects.length)throw new Error('Enhancement effects required');return {...metadata(r),duration:duration(r.duration,false) as EnhancementTemplateDuration,effects:r.effects.map(readScalarEnhancementTemplate)};}
function batch<T extends {id:string}>(value:unknown,read:(raw:unknown)=>T):T[] {if(value===undefined||value===null)return [];if(!Array.isArray(value))throw new Error('Enhancement records must be array');const rows=value.map(read);if(new Set(rows.map(r=>r.id)).size!==rows.length)throw new Error('Duplicate enhancement record id');return rows;}
export function normalizeInspectedEnhancementTemplateRecords(value:unknown,textMode?:'verbatim'):InspectedEnhancementTemplateRecord[] {return batch(value,v=>inspected(v,textMode));}
export function normalizeExecutableEnhancementTemplateRecords(value:unknown):EnhancementTemplateRecord[]|undefined {const rows=batch(value,executable);return rows.length?rows:undefined;}
