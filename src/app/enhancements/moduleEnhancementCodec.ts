import type {ClassFeatureModuleEnhancementTemplate,ClassFeatureModuleEnhancementRequestTemplate,ClassFeatureModuleEnhancementEffect} from '../types';
import {isRecord}from'../readModelParsing';
import {projectFeatureEnhancementAmount,readFeatureScalarEnhancementTemplate,readEnhancementProfile}from'./enhancementTemplateCodec';
const fields={enhancement:['id','name','sourceText','duration','profile','effects'],request:['id','name','sourceText','prompt','input','enhancement'],input:['kind','label','required','category']}as const;
type Shape=keyof typeof fields;
function object(value:unknown,shape:Shape):Record<string,unknown>{if(!isRecord(value)||Object.keys(value).some(k=>!(fields[shape]as readonly string[]).includes(k)))throw new Error('Invalid module field');return value;}
function text(value:unknown,textMode?:'verbatim'):string {if(typeof value!=='string'||!value.trim())throw new Error('Required module string');return textMode==='verbatim'?value:value.trim();}
function displays(v:Record<string,unknown>,textMode?:'verbatim'){return{...(v.name===undefined?{}:{name:text(v.name,textMode)}),...(v.sourceText===undefined?{}:{sourceText:text(v.sourceText,textMode)})};}
function effect(value:unknown,textMode?:'verbatim'):ClassFeatureModuleEnhancementEffect {if(!isRecord(value))throw new Error('Invalid module effect');const {scope,...raw}=value;const parsed=readFeatureScalarEnhancementTemplate(raw);return{...parsed,...(scope===undefined?{}:{scope:text(scope,textMode)})};}
export function readModuleEnhancement(value:unknown,textMode?:'verbatim'):ClassFeatureModuleEnhancementTemplate {const v=object(value,'enhancement');if(!isRecord(v.duration)||Object.keys(v.duration).join()!=='kind'||v.duration.kind!=='persistent')throw new Error('Module duration must stay persistent');if(!Array.isArray(v.effects)||!v.effects.length)throw new Error('Module effects required');return{id:text(v.id,textMode),...displays(v,textMode),duration:{kind:'persistent'},profile:readEnhancementProfile(v.profile),effects:v.effects.map(e=>effect(e,textMode))};}
export function readModuleEnhancementRequest(value:unknown,textMode?:'verbatim'):ClassFeatureModuleEnhancementRequestTemplate {const v=object(value,'request'),i=object(v.input,'input');if(i.required!==true||!['experience','singleton_scalar'].includes(text(i.kind,textMode)))throw new Error('Invalid module request input');const kind=text(i.kind,textMode) as 'experience'|'singleton_scalar';if(kind==='singleton_scalar'&&i.category===undefined)throw new Error('Scalar category required');return{id:text(v.id,textMode),...displays(v,textMode),prompt:text(v.prompt,textMode),input:{kind,label:text(i.label,textMode),required:true,...(i.category===undefined?{}:{category:text(i.category,textMode)})},enhancement:readModuleEnhancement(v.enhancement,textMode)};}

const childFields={duration:['kind'],profile:['scope','profileKind'],effect:['type','target','operation','amount','scope'],amount:['kind','value','count','dieSize','target'],target:['kind']} as const;
const childShapes={enhancement:{duration:'duration',profile:'profile',effects:'effect'},request:{input:'input',enhancement:'enhancement'},effect:{target:'target',amount:'amount'}} as const;
type ProjectionShape=Shape|keyof typeof childFields;
function knownFields(shape:ProjectionShape):readonly string[] {return shape in fields?fields[shape as Shape]:childFields[shape as keyof typeof childFields];}
function childShape(shape:ProjectionShape,key:string):ProjectionShape|undefined {const children:Readonly<Partial<Record<ProjectionShape,Readonly<Record<string,ProjectionShape>>>>>=childShapes;return children[shape]?.[key];}
function projectObject(value:Record<string,unknown>,shape:ProjectionShape):Record<string,unknown>{const result:Record<string,unknown>={};for(const key of knownFields(shape)){if(!Object.hasOwn(value,key))continue;const child=childShape(shape,key);result[key]=child?project(value[key],child):value[key];}return result;}
function optionalStrings(value:Record<string,unknown>,keys:readonly string[]):void {for(const key of keys)if(typeof value[key]!=='string'||!(value[key] as string).trim())delete value[key];}
function compatibility(value:Record<string,unknown>,shape:ProjectionShape):Record<string,unknown>{
 if(shape==='profile'){if(value.scope!=='profileKind')delete value.profileKind;else if(typeof value.profileKind==='string')value.profileKind=value.profileKind.trim();}
 if(shape==='input'&&typeof value.kind==='string')value.kind=value.kind.trim();
 if(shape==='effect'){if(typeof value.operation==='string')value.operation=value.operation.trim();optionalStrings(value,['scope']);}
 optionalStrings(value,shape==='input'?['category']:['name','sourceText']);return value;
}

function project(value:unknown,shape:ProjectionShape):unknown {if(shape==='amount')return projectFeatureEnhancementAmount(value);if(Array.isArray(value))return value.map(v=>project(v,shape));if(!isRecord(value))return value;return compatibility(projectObject(value,shape),shape);}
export function projectModuleEnhancement(value:unknown):unknown{return project(value,'enhancement');}
export function projectModuleEnhancementRequest(value:unknown):unknown{return project(value,'request');}
