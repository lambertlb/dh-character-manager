import type {PackFeatureActionRecord,PackFeatureActionOptionRecord,FeatureActionEnhancement,FeatureActionOutcome,FeatureActionTargetInput} from '../types';
import {CharacterScalarDefinition} from '../scalars/scalarDefinitions.generated.ts';
import {isRecord} from '../readModelParsing';
import {projectFeatureEnhancementAmount,readFeatureEnhancementAmount,readEnhancementTemplateTarget} from './enhancementTemplateCodec';
const fields={action:['advancingDie','id','activationLabel','sourceText','usageLimit','recharge','effectExpiration','selectionCount','options'],advancingDie:['target','dieSizesByLevel'],dieSizeRow:['level','dieSize'],usage:['count'],recharge:['kind'],expiration:['kind'],option:['id','label','sourceText','targetInput','enhancements','outcomes'],enhancement:['id','name','sourceText','effects'],effect:['type','target','operation','amount'],amount:['kind','value','count','dieSize','target'],target:['kind'],targetInput:['kind','label','category','required'],outcome:['kind','operation','amount'],outcomeProfile:['kind','stateField','operation','amount'],outcomeResource:['kind','resource','operation','amount']} as const;
type Shape=keyof typeof fields;
function object(value:unknown,shape:Shape):Record<string,unknown>{if(!isRecord(value)||Object.keys(value).some(k=>!(fields[shape] as readonly string[]).includes(k)))throw new Error('Invalid/unknown action field');return value;}
function text(value:unknown,textMode?:'verbatim'):string {if(typeof value!=='string'||!value.trim())throw new Error('Required action string');return textMode==='verbatim'?value:value.trim();}
function integer(value:unknown):number {if(typeof value!=='number'||!Number.isInteger(value)||value<1)throw new Error('Invalid positive action count');return value;}
function member<const T extends string>(value:unknown,values:readonly T[]):T {const s=text(value);const match=values.find(v=>v===s);if(!match)throw new Error('Invalid action enum');return match;}
function exactMember<const T extends string>(value:unknown,values:readonly T[]):T {const match=values.find(v=>v===value);if(!match)throw new Error('Invalid exact action token');return match;}
function outcomeShape(value:unknown):Shape {return isRecord(value)&&value.kind==='adjust_profile_counter'?'outcomeProfile':'outcomeResource';}
function list<T>(value:unknown,read:(v:unknown)=>T):T[]{if(!Array.isArray(value))throw new Error('Required action array');return value.map(read);}

function scalarTarget(value:unknown):FeatureActionEnhancement['effects'][number]['target'] {const target=readEnhancementTemplateTarget(value);if(typeof target==='string'&&!CharacterScalarDefinition.tryFromKey(target)?.isSingleton())throw new Error('Action requires singleton target');return target;}
function effect(value:unknown):FeatureActionEnhancement['effects'][number]{const e=object(value,'effect');if(e.type!=='modifier')throw new Error('Invalid action effect type');return{type:'modifier',target:scalarTarget(e.target),operation:exactMember(e.operation,['add','subtract','set']),amount:actionAmount(e.amount)};}
function actionAmount(value: unknown): FeatureActionEnhancement['effects'][number]['amount'] {
  if (isRecord(value) && value.kind === 'spellcast_trait') {
    if (Object.keys(value).length !== 1) throw new Error('Invalid contextual action amount');
    return { kind: 'spellcast_trait' };
  }
  return readFeatureEnhancementAmount(value);
}

type ContextAction = Pick<PackFeatureActionRecord, 'selectionCount' | 'options'>;

export function hasSpellcastTraitAmount(action: ContextAction): boolean {
  return action.options.some((option) => option.enhancements.some((enhancement) =>
    enhancement.effects.some((effect) => effect.amount.kind === 'spellcast_trait')));
}

function assertContextOption(option: PackFeatureActionOptionRecord): void {
  if (option.targetInput || (option.outcomes?.length ?? 0) > 0) {
    throw new Error('Contextual action cannot contain target input or outcomes');
  }
  if (option.enhancements.length !== 1 || option.enhancements[0].effects.length !== 1) {
    throw new Error('Contextual action requires a single enhancement and effect');
  }
  assertContextEffect(option.enhancements[0].effects[0]);
}

function assertContextEffect(effect: FeatureActionEnhancement['effects'][number]): void {
  if (effect.operation !== 'set' || typeof effect.target !== 'string') {
    throw new Error('Contextual action requires a static set effect');
  }
  if (!CharacterScalarDefinition.tryFromKey(effect.target)?.isSingleton()) {
    throw new Error('Contextual action requires registered singleton target');
  }
}

export function assertSpellcastTraitAction(action: ContextAction): void {
  if (!hasSpellcastTraitAmount(action)) return;
  if (action.selectionCount !== 1 || action.options.length !== 1) {
    throw new Error('Contextual action requires one option and selection');
  }
  assertContextOption(action.options[0]);
}

function optionalDisplay(value:Record<string,unknown>,textMode?:'verbatim'):Pick<FeatureActionEnhancement,'name'|'sourceText'>{return{...(value.name===undefined?{}:{name:text(value.name,textMode)}),...(value.sourceText===undefined?{}:{sourceText:text(value.sourceText,textMode)})};}
function enhancement(value:unknown,textMode?:'verbatim'):FeatureActionEnhancement {const e=object(value,'enhancement'),effects=list(e.effects,effect);if(!effects.length)throw new Error('Empty action effects');return{id:text(e.id,textMode),...optionalDisplay(e,textMode),effects};}
function input(value:unknown,textMode?:'verbatim'):FeatureActionTargetInput {const v=object(value,'targetInput');if(v.kind!=='singleton_scalar'||v.required!==true)throw new Error('Invalid action input');return{kind:'singleton_scalar',label:text(v.label,textMode),category:text(v.category,textMode),required:true};}
function outcome(value:unknown):FeatureActionOutcome {const v=object(value,outcomeShape(value)),operation=exactMember(v.operation,['add','subtract']),amount=integer(v.amount);if(v.kind==='adjust_primary_resource'){if(v.stateField!==undefined)throw new Error('Unexpected profile counter');return{kind:v.kind,resource:exactMember(v.resource,['hope','stress']),operation,amount};}if(v.kind!=='adjust_profile_counter'||v.resource!==undefined)throw new Error('Invalid action outcome');return{kind:v.kind,stateField:exactMember(v.stateField,['hope','markedHitPoints','markedStress']),operation,amount};}
function option(value:unknown,textMode?:'verbatim'):PackFeatureActionOptionRecord {const o=object(value,'option');return{id:text(o.id,textMode),label:text(o.label,textMode),sourceText:text(o.sourceText,textMode),enhancements:list(o.enhancements,e=>enhancement(e,textMode)),...(o.targetInput===undefined?{}:{targetInput:input(o.targetInput,textMode)}),...(o.outcomes===undefined?{}:{outcomes:list(o.outcomes,outcome)})};}
function usage(value:Record<string,unknown>,textMode?:'verbatim'):Pick<PackFeatureActionRecord,'usageLimit'|'recharge'>{if(value.usageLimit===undefined&&value.recharge===undefined)return{};const count=integer(object(value.usageLimit,'usage').count),kind=(textMode?exactMember:member)(object(value.recharge,'recharge').kind,['short_rest','long_rest','next_rest']);return{usageLimit:{count},recharge:{kind}};}
function assertStrictTargetInput(option: PackFeatureActionOptionRecord): void {
  if (option.targetInput) {
    const category = option.targetInput.category;
    if (!CharacterScalarDefinition.singletonDefinitions.some(definition => definition.category === category)) {
      throw new Error('Action input requires a registered singleton category');
    }
    return;
  }
  const selectsTarget = option.enhancements.some(enhancement =>
    enhancement.effects.some(effect => typeof effect.target !== 'string' && effect.target.kind === 'selected_target'));
  if (selectsTarget) throw new Error('Action selected target requires a typed input');
}

function advancingDie(value: unknown): NonNullable<PackFeatureActionRecord['advancingDie']> {
  const v = object(value, 'advancingDie');
  if (v.target !== CharacterScalarDefinition.COMBAT_DAMAGE.key) throw new Error('Invalid advancing die target');
  const rows = list(v.dieSizesByLevel, raw => {
    const row = object(raw, 'dieSizeRow');
    const level = integer(row.level), dieSize = integer(row.dieSize);
    if (level > 10 || ![4, 6, 8, 10, 12, 20].includes(dieSize)) throw new Error('Invalid advancing die progression');
    return { level, dieSize };
  });
  if (!rows.length || rows[0].level !== 1 || rows.some((row, index) => index > 0 && (row.level <= rows[index - 1].level || row.dieSize <= rows[index - 1].dieSize))) {
    throw new Error('Invalid advancing die order');
  }
  return { target: CharacterScalarDefinition.COMBAT_DAMAGE.key, dieSizesByLevel: rows };
}

function assertAdvancingDieAction(action: PackFeatureActionRecord): void {
  if (!action.advancingDie) return;
  if (action.selectionCount !== 1 || action.options.length !== 1 || action.options[0].enhancements.length || action.options[0].outcomes?.length || action.options[0].targetInput) {
    throw new Error('Advancing die requires a single display-only option');
  }
}

export function readPackFeatureActionRecord(value:unknown,textMode?:'verbatim'):PackFeatureActionRecord {
 const v=object(value,'action'),options=list(v.options,o=>option(o,textMode)),selectionCount=integer(v.selectionCount);if(selectionCount>options.length)throw new Error('Action selection exceeds options');
 const action: PackFeatureActionRecord = {...(v.advancingDie === undefined ? {} : {advancingDie:advancingDie(v.advancingDie)}),id:text(v.id,textMode),activationLabel:text(v.activationLabel,textMode),sourceText:text(v.sourceText,textMode),...usage(v,textMode),effectExpiration:{kind:(textMode?exactMember:member)(object(v.effectExpiration,'expiration').kind,['manual','scene','next_rest','next_long_rest'])},selectionCount,options};
 assertSpellcastTraitAction(action);
 assertAdvancingDieAction(action);
 if (textMode === 'verbatim') options.forEach(assertStrictTargetInput);
 return action;
}
const children:Partial<Record<Shape,Readonly<Record<string,Shape>>>>={advancingDie:{dieSizesByLevel:'dieSizeRow'},action:{advancingDie:'advancingDie',usageLimit:'usage',recharge:'recharge',effectExpiration:'expiration',options:'option'},option:{targetInput:'targetInput',enhancements:'enhancement',outcomes:'outcome'},enhancement:{effects:'effect'},effect:{amount:'amount',target:'target'}};
function projectObject(value:Record<string,unknown>,shape:Shape):Record<string,unknown> {const result:Record<string,unknown>={};for(const key of fields[shape]){if(!Object.hasOwn(value,key))continue;const child=children[shape]?.[key];result[key]=child?project(value[key],child):value[key];}return result;}
function optionalProjection(value:Record<string,unknown>,shape:Shape):Record<string,unknown>{if(shape!=='enhancement')return value;for(const k of ['name','sourceText'])if(typeof value[k]!=='string'||!(value[k] as string).trim())delete value[k];return value;}
function project(value:unknown,shape:Shape):unknown {if(shape==='amount')return isRecord(value)&&value.kind==='spellcast_trait'?projectObject(value,'amount'):projectFeatureEnhancementAmount(value);if(Array.isArray(value))return value.map(v=>project(v,shape));if(!isRecord(value)||shape==='target')return value;const selected=shape==='outcome'?outcomeShape(value):shape;return optionalProjection(projectObject(value,selected),selected);}
/** Known-field projection only. The application adapter owns legacy defaults/tolerance. */
export function projectPackFeatureActionRecord(value:unknown):unknown {return project(value,'action');}
