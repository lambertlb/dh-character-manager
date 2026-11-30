import {CharacterScalarDefinition} from '../scalars/scalarDefinitions.generated.ts';
import type {EnhancementEffectPlan,InspectedEnhancementTemplateRecord,InspectedEnhancementTemplateEffect,EnhancementTemplateRecord,ScalarEnhancementTemplate,ResourceChangeTemplateEffect,ItemUseEnhancementTemplateRecord,EnhancementEffectPlanEntry} from '../types';
function scalar(effect:InspectedEnhancementTemplateEffect):effect is ScalarEnhancementTemplate {return effect.type==='modifier'&&effect.scope===undefined&&typeof effect.target==='string'&&CharacterScalarDefinition.tryFromKey(effect.target)?.isSingleton()===true;}
function itemEffect(effect:InspectedEnhancementTemplateEffect):effect is ScalarEnhancementTemplate|ResourceChangeTemplateEffect {return scalar(effect)||effect.type==='resource_change';}
function entry<E extends InspectedEnhancementTemplateEffect>(record:InspectedEnhancementTemplateRecord,effect:E):EnhancementEffectPlanEntry<E> {return {templateId:record.id,effect,...(record.duration?{duration:record.duration}:{}),...(record.trigger?{trigger:record.trigger}:{}),...(record.profile?{profile:record.profile}:{}),...(record.target?{target:record.target}:{})};}
function labels(record:InspectedEnhancementTemplateRecord){return {id:record.id,...(record.name?{name:record.name}:{}),...(record.sourceText?{sourceText:record.sourceText}:{})};}
function plainScalar(record:InspectedEnhancementTemplateRecord):boolean {return !record.target&&!record.trigger&&record.duration!==undefined&&record.duration.kind!=='persistent'&&record.effects.every(scalar);}
function primary(record:InspectedEnhancementTemplateRecord):boolean {return record.profile===undefined||record.profile.scope==='primary';}
function itemTrigger(record:InspectedEnhancementTemplateRecord):boolean {return record.trigger===undefined||record.trigger.timing==='on_use'&&record.trigger.event==='item_use';}
function itemLifetime(record:InspectedEnhancementTemplateRecord):boolean {
 const kind=record.duration?.kind;if(kind===undefined)return record.effects.every(e=>e.type==='resource_change');
 if(['persistent','while_equipped','while_carried'].includes(kind))return false;return kind==='until_next_rest'||record.trigger?.timing==='on_use';
}
function usableItem(record:InspectedEnhancementTemplateRecord):boolean {return !record.target&&primary(record)&&itemTrigger(record)&&itemLifetime(record)&&record.effects.every(itemEffect);}
function scalarRecord(record:InspectedEnhancementTemplateRecord):EnhancementTemplateRecord {
 if(!record.duration||record.duration.kind==='persistent')throw new Error('Executable scalar duration required');return {...labels(record),duration:record.duration,effects:record.effects.filter(scalar),...(record.profile?{profile:record.profile}:{})};
}
function itemRecord(record:InspectedEnhancementTemplateRecord):ItemUseEnhancementTemplateRecord {
 const duration=record.duration;if(duration?.kind==='persistent')throw new Error('Persistent is not an item-use duration');
 return {...labels(record),effects:record.effects.filter(itemEffect),...(duration?{duration}:{}),...(record.profile?{profile:{scope:'primary' as const}}:{}),...(record.trigger?{trigger:{timing:'on_use' as const,event:'item_use' as const}}:{})};
}
function describeManual(plan:EnhancementEffectPlan,record:InspectedEnhancementTemplateRecord):void {
 plan.inspectionOnlyRecords.push(record);for(const effect of record.effects){if(effect.type==='capability')plan.capabilities.push(entry(record,effect));if(effect.type==='roll_rule')plan.playerManagedRules.push(entry(record,effect));}
}
function ownedAllowances(plan:EnhancementEffectPlan,record:InspectedEnhancementTemplateRecord):boolean {
 if(record.target||record.trigger||!primary(record)||!record.effects.every(e=>e.type==='allowance'))return false;
 for(const effect of record.effects)if(effect.type==='allowance')plan.allowances.push(entry(record,effect));return true;
}
function classify(plan:EnhancementEffectPlan,record:InspectedEnhancementTemplateRecord):void {
 if(ownedAllowances(plan,record))return;
 const passive=plainScalar(record),item=usableItem(record);if(passive)plan.scalarRecords.push(scalarRecord(record));
 if(item){plan.itemUseRecords.push(itemRecord(record));for(const effect of record.effects)if(effect.type==='resource_change')plan.resourceChanges.push(entry(record,effect));}
 if(!passive&&!item)describeManual(plan,record);
}
export function createEnhancementEffectPlan(records:readonly InspectedEnhancementTemplateRecord[]):EnhancementEffectPlan {
 const plan:EnhancementEffectPlan={records:structuredClone([...records]),scalarRecords:[],resourceChanges:[],allowances:[],capabilities:[],playerManagedRules:[],inspectionOnlyRecords:[],itemUseRecords:[]};
 for(const record of plan.records)classify(plan,record);return structuredClone(plan);
}
