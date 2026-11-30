import type {CompilerRecordGrammar} from '../driver/SourceInterpretationDriver';
import type {NormalizedSourceBlock,CapturedSourceParts,SourcePartSelector} from '../contracts/source';
import type {ExternalDefinitionSourceRecord,ExternalOptionDefinition,ExternalFeatureDefinition,ExternalDefinitionSourceFact,ExternalDefinitionSourceParts,ExternalOptionSourceParts,ExternalReferenceSourceFact,RecordSourceFacts,PackExternalSourceLink,PackExternalSectionSourceRecord,PackExternalOptionSourceRecord,PackExternalFeatureSourceRecord,PackExternalSubsectionSourceRecord,PackExternalSetupFieldSourceRecord,ReconstructedPackRecord} from '../contracts/records';
import type {ClassFeatureModuleSourceKind} from '../../app/types';
import {recordId,nameSlug} from './recordIdentity';
const root='classes.externalSections';
interface Reference {classId:string;kind:ClassFeatureModuleSourceKind;id:string;name:string;text:string;used:boolean}
interface NamedFrame {name:string;body:string[]}
type ParsedFeature=ExternalFeatureDefinition&{readonly id?:string};
type ParsedOption=Omit<ExternalOptionDefinition,'features'>&{readonly id?:string;readonly features:readonly ParsedFeature[]};
type MutableParts={-readonly [Key in keyof ExternalDefinitionSourceParts]:ExternalDefinitionSourceParts[Key] extends readonly(infer Entry)[]?Entry[]:never};
interface OptionFrame {name:string;id?:string;tier:number;lines:string[];examples:string[];advantages:string[];features:ParsedFeature[];featureSources:SourcePartSelector[];feature:NamedFrame|null;advantage:boolean}
interface SectionFrame {classId?:string;className?:string;record:ExternalDefinitionSourceRecord&Partial<Pick<PackExternalSectionSourceRecord,'id'|'sourceLink'>>;parts:MutableParts;lines:string[];tier:number;option:OptionFrame|null;candidate:string|null;options:ParsedOption[];subsection:{id:string;name:string;step?:number;lines:string[]}|null;sections:PackExternalSubsectionSourceRecord[];fields:PackExternalSetupFieldSourceRecord[];training:NamedFrame|null;trainingOptions:ParsedFeature[];leveling:boolean;rules:boolean;pendingHeading:string|null}
function title(text:string):string {return text.replace(/\p{L}+/gu,word=>word[0].toUpperCase()+word.slice(1).toLowerCase());}
function compact(text:string):string{return text.replace(/\s+/gu,' ').trim();}
function plain(block:NormalizedSourceBlock):string {
 if(block.kind==='heading'||block.kind==='paragraph')return block.text;
 if(block.kind==='list-item')return(block.marker==='-'?'•':block.marker)+' '+block.text;
 if(block.kind==='table-header')return block.columns.join(' ');if(block.kind==='table-row')return block.cells.join(' ');return '';
}
function referenceName(text:string):string{return compact(text).replace(/\s+(?:options|list|sheet)$/iu,'').toLowerCase();}
function unboundFeature(feature:ParsedFeature):ExternalFeatureDefinition {const {id:_,...value}=feature;return value;}
function unboundOption(option:ParsedOption):ExternalOptionDefinition {const {id:_,...value}=option;return {...value,features:option.features.map(unboundFeature)};}
function boundFeature(feature:ParsedFeature):PackExternalFeatureSourceRecord {if(!feature.id)throw Error('Missing bound feature ID');return {...feature,id:feature.id};}
function boundOption(option:ParsedOption):PackExternalOptionSourceRecord {if(!option.id)throw Error('Missing bound option ID');return {...option,id:option.id,features:option.features.map(boundFeature)};}
export class ExternalRecords {
 readonly #driver:CompilerRecordGrammar;readonly #register:(record:ReconstructedPackRecord)=>void;readonly #capture:(selector:Omit<SourcePartSelector,'sourceId'>,parts:CapturedSourceParts)=>void;readonly #records:()=>readonly ReconstructedPackRecord[];
 readonly #local:boolean;readonly #sourceId:string;readonly #definitions:ExternalDefinitionSourceFact[]=[];#sourceOrder=0;
 readonly #references:Reference[]=[];#frame:SectionFrame|null=null;
 constructor(driver:CompilerRecordGrammar,register:(record:ReconstructedPackRecord)=>void,capture:(selector:Omit<SourcePartSelector,'sourceId'>,parts:CapturedSourceParts)=>void,records:()=>readonly ReconstructedPackRecord[],sourceId:string,local=false){this.#sourceId=sourceId;this.#local=local;this.#driver=driver;this.#register=register;this.#capture=capture;this.#records=records;}
 reference(kind:ClassFeatureModuleSourceKind,id:string,text:string,classId:string):void {
 const patterns=[/from the ([A-Z][A-Za-z'’ -]+?) list\b/gu,/\b([A-Z][A-Za-z'’]*(?: (?:[A-Z][A-Za-z'’]*|of|the|and))*) options\b/gu,/Take the ([A-Z][A-Za-z'’ -]+?) sheet\b/gu];
 for(const pattern of patterns)for(const match of text.matchAll(pattern)){const next={classId,kind,id,name:match[1],text:match[0],used:false};if(!this.#references.some(r=>r.classId===classId&&r.kind===kind&&r.id===id&&r.text===next.text))this.#references.push(next);}
 }
 heading(block:Extract<NormalizedSourceBlock,{kind:'heading'}>,classId:string,className:string):boolean {
 const refs=this.#references.filter(r=>r.classId===classId&&referenceName(r.name)===referenceName(block.text));if(!refs.length)return false;
 if(refs.length!==1||refs[0].used)throw new Error('Ambiguous external reference');if(this.#local){this.openUnbound(block,classId,className);return true;}this.end();const ref=refs[0];ref.used=true;
 const name=title(block.text);const id=recordId(this.#driver,root,name,className,classId);
 const sourceLink:PackExternalSourceLink={sourceKind:ref.kind,sourceId:ref.id,referenceText:ref.text,externalSectionId:id};
 this.#frame={classId,className,parts:{options:[],levelUpOptions:[],sections:[],setupFields:[]},record:{id,name,text:'',sourceLink},lines:[block.text],tier:0,option:null,candidate:null,options:[],subsection:null,sections:[],fields:[],training:null,trainingOptions:[],leveling:false,rules:false,pendingHeading:null};return true;
 }
 accept(block:NormalizedSourceBlock,classId?:string):void {
 const f=this.#frame;if(!f||f.classId!==classId)return;const text=plain(block);if(!text)return;f.lines.push(text);
 if(block.kind==='heading'){this.#headingText(block);return;}
 this.#flushPendingHeading();if(this.#optionParagraph(text))return;
 if(f.option){this.#optionBody(text);return;}
 if(this.#guidance(block))return;this.#subsystemBody(block,text);
 }
 #headingText(block:Extract<NormalizedSourceBlock,{kind:'heading'}>):void {
 const f=this.#frame!;const tier=/^TIER (\d+)$/u.exec(block.text);if(tier){this.#flushOption();f.tier=Number(tier[1]);return;}
 if(f.tier){this.#optionHeading(block.text);return;}
 if(block.level===3){this.#wrappedHeading(block.text);return;}
 const step=/^STEP (\d+):\s*(.+)$/u.exec(block.text);if(step){this.#flushSubsection();f.subsection={id:'step-'+step[1],name:title(step[2]),step:Number(step[1]),lines:[block.text]};return;}
 if(f.rules&&block.level===4){this.#flushSubsection();f.subsection={id:'rules-'+nameSlug(block.text),name:title(block.text),lines:[]};return;}
 if(f.subsection)f.subsection.lines.push(block.text);
 }
 #wrappedHeading(text:string):void {
 const f=this.#frame!;if(f.pendingHeading){f.pendingHeading+=' '+text;return;}
 this.#flushSubsection();this.#flushTraining();f.leveling=false;f.pendingHeading=text;
 }
 #flushPendingHeading():void {
 const f=this.#frame!;const text=f.pendingHeading;if(!text)return;f.pendingHeading=null;
 if(text.startsWith(this.#driver.parser.recordSets.find(r=>r.key===root+'.levelUpOptions')!.headingPattern!)){f.leveling=true;return;}
 f.rules=true;f.subsection={id:'rules-'+nameSlug(text),name:title(text),lines:[]};
 }
 #optionHeading(text:string):void {
 const f=this.#frame!;
 if(text==='Gain advantage on:'){if(!f.option)throw new Error('Missing external option');this.#flushFeature();f.option.advantage=true;f.option.lines.push(text);return;}
 if(/^[^:]+:$/u.test(text)&&f.option){this.#flushFeature();f.option.advantage=false;f.option.feature={name:text.slice(0,-1),body:[]};f.option.lines.push(text);return;}
 this.#flushOption();if(f.candidate)throw new Error('Missing option examples');f.candidate=text;
 }
 #optionParagraph(text:string):boolean {
 const f=this.#frame!;if(!f.candidate)return false;const examples=/^\(([^)]+)\)\s*(.*)$/u.exec(text);if(!examples){if(f.options.length)throw new Error('Missing external option examples');f.candidate=null;return true;}
 const name=title(f.candidate);const id=f.record.id?recordId(this.#driver,root+'.options',name,f.record.name,f.record.id):undefined;
 f.option={name,id,tier:f.tier,lines:[f.candidate,text],examples:examples[1].split(',').map(x=>x.replace(/\betc\.?$/iu,'').trim()).filter(Boolean),advantages:[],features:[],featureSources:[],feature:null,advantage:false};f.candidate=null;if(examples[2])this.#optionBody(examples[2],false);return true;
 }
 #optionBody(text:string,append=true):void {
 const o=this.#frame!.option!;if(append)o.lines.push(text);const named=/^([A-Z][A-Za-z'’ -]+):\s*(.+)$/u.exec(text);
 if(named){this.#flushFeature();o.advantage=false;o.feature={name:named[1],body:[named[2]]};return;}
 if(o.advantage){o.advantages.push(...text.split(',').map(x=>x.trim()).filter(Boolean));return;}if(o.feature)o.feature.body.push(text);
 }
 #flushFeature():void {
 const f=this.#frame!;const o=f.option;const feature=o?.feature;if(!o||!feature)return;o.feature=null;if(!feature.body.length)throw new Error('Empty external feature');
 const id=o.id?recordId(this.#driver,root+'.options.features',feature.name,o.name,o.id):undefined;const item={...(id?{id}:{}),name:feature.name,text:feature.body.join(' ')};o.features.push(item);o.featureSources.push(this.#captureChild('.options.features',id,o.id?[o.id]:[],item));
 }
 #flushOption():void {
 const f=this.#frame!;if(!f.option)return;this.#flushFeature();const o=f.option;f.option=null;
 if(o.lines.length<3)throw new Error('Empty external option');if(f.options.some(x=>x.name===o.name))throw new Error('Duplicate external option');
 const record={...(o.id?{id:o.id}:{}),name:o.name,text:o.lines.join('\n'),tier:o.tier,examples:o.examples,...(o.advantages.length?{advantages:o.advantages}:{}),features:o.features};f.options.push(record);const source=this.#captureChild('.options',o.id,[],{name:o.name,text:compact(record.text)});f.parts.options.push({source,features:o.featureSources});
 }
 #guidance(block:NormalizedSourceBlock):boolean {
 const f=this.#frame!;if(f.tier||block.kind!=='list-item')return false;const match=/^Advantages:\s*(.+)$/u.exec(block.text);if(!match)return false;if(f.record.choiceGuidance)throw new Error('Duplicate advantages guidance');f.record={...f.record,choiceGuidance:{advantages:match[1]}};return true;
 }
 #subsystemBody(block:NormalizedSourceBlock,text:string):void {
 const f=this.#frame!;if(f.leveling){this.#trainingBody(block,text);return;}if(f.subsection)f.subsection.lines.push(text);
 }
 #trainingBody(block:NormalizedSourceBlock,text:string):void {
 const f=this.#frame!;if(block.kind!=='list-item'){if(f.training)f.training.body.push(text);return;}
 this.#flushTraining();const match=/^([^:]+):\s*(.+)$/u.exec(block.text);if(!match)throw new Error('Missing named training option');f.training={name:match[1],body:[match[2]]};
 }
 #flushTraining():void {
 const f=this.#frame!;const t=f.training;if(!t)return;f.training=null;const id=f.record.id?recordId(this.#driver,root+'.levelUpOptions',t.name,f.record.name,f.record.id):undefined;if(f.trainingOptions.some(x=>x.name===t.name))throw new Error('Duplicate training option');const item={...(id?{id}:{}),name:t.name,text:t.body.join(' ')};f.trainingOptions.push(item);f.parts.levelUpOptions.push(this.#captureChild('.levelUpOptions',id,[],item));
 }
 #flushSubsection():void {
 const f=this.#frame!;const s=f.subsection;if(!s)return;f.subsection=null;const text=s.lines.join('\n');if(f.sections.some(x=>x.id===s.id))throw new Error('Duplicate external subsection');
 const item={id:s.id,name:s.name,text,...(s.step?{step:s.step}:{})};f.sections.push(item);f.parts.sections.push(this.#captureChild('.sections',s.id,[],{name:s.name,text:compact(text)}));if(s.step)this.#setupFields(s.step,text);
 }
 #setupFields(step:number,text:string):void {
 const cues:[string,RegExp][]=[['step-'+step+':type',/what kind of (?:animal|companion|creature|entity)/iu],['step-'+step+':value',/(?:give (?:them|it) a name)/iu],['attack:description',/(?:describe[^.]*standard attack)/iu],['attack:damageType',/choose whether[^.]*physical or magic damage/iu]];
 const f=this.#frame!;for(const [id,pattern]of cues){const match=pattern.exec(text);if(!match)continue;if(f.fields.some(x=>x.id===id))throw new Error('Duplicate setup field');f.fields.push({id});f.parts.setupFields.push(this.#captureChild('.setupFields',id,[],{name:match[0],text:compact(text)}));}
 }
 #captureChild(suffix:string,id:string|undefined,parents:readonly string[],parts:CapturedSourceParts):SourcePartSelector {
 const f=this.#frame!;
 if(this.#local){const source={sourceId:this.#sourceId,recordSet:root+suffix,parentIds:[],sourceOrder:++this.#sourceOrder};this.#capture(source,parts);return source;}
 if(!id||!f.classId||!f.record.id)throw Error('Missing external source identity');
 const source={sourceId:this.#sourceId,recordSet:root+suffix,parentIds:[f.classId,f.record.id,...parents],localId:id};this.#capture(source,parts);return source;
 }
 end():void {
 const f=this.#frame;if(!f)return;
 this.#flushPendingHeading();this.#flushOption();this.#flushSubsection();this.#flushTraining();if(f.candidate)throw Error('Missing external option body');
 if(this.#local)this.#finishUnbound(f);else this.#finishBound(f);
 this.#frame=null;
 }
 #requireUnboundBody(f:SectionFrame):void {if(!f.options.length&&!f.sections.length&&!f.trainingOptions.length&&f.lines.length<3)throw Error('Incomplete external definition');}
 #finishUnbound(f:SectionFrame):void {
 this.#requireUnboundBody(f);const body={...f.record,text:f.lines.join('\n')};
  const definition:ExternalDefinitionSourceRecord={...body,...(f.options.length?{options:f.options.map(unboundOption)}:{}),...(f.sections.length?{sections:f.sections}:{}),...(f.fields.length?{setupFields:f.fields}:{}),...(f.trainingOptions.length?{levelUpOptions:f.trainingOptions.map(unboundFeature)}:{})};
  const source=this.#captureChild('',undefined,[],{name:definition.name,text:compact(definition.text)});
  this.#definitions.push({source,...(f.className?{sourceClassName:f.className}:{}),definition,parts:f.parts});
 }
 #finishBound(f:SectionFrame):void {
 const body={...f.record,text:f.lines.join('\n')};
  if(!f.record.id||!f.record.sourceLink)throw Error('Missing bound external owner');
  const {options:ignoredOptions,levelUpOptions:ignoredTraining,...base}=body;
  const record:PackExternalSectionSourceRecord={...base,id:f.record.id,sourceLink:f.record.sourceLink,...(f.options.length?{options:f.options.map(boundOption)}:{}),...(f.sections.length?{sections:f.sections}:{}),...(f.fields.length?{setupFields:f.fields}:{}),...(f.trainingOptions.length?{levelUpOptions:f.trainingOptions.map(boundFeature)}:{})};
  this.#register({collection:'externalRulesSections',record});this.#capture({recordSet:root,parentIds:[f.classId!],localId:record.id},{name:record.name,text:compact(record.text)});
 }
 finish():void {this.end();if(this.#local)return;if(this.#references.some(r=>!r.used))throw new Error('Unresolved external reference: '+this.#references.filter(r=>!r.used).map(r=>r.name+' ['+r.id+']').join(', '));this.#validateLinks();}
 openUnbound(block:Extract<NormalizedSourceBlock,{kind:'heading'}>,classId?:string,className?:string):void {
 this.end();this.#frame={classId,className,record:{name:title(block.text),text:''},parts:{options:[],levelUpOptions:[],sections:[],setupFields:[]},lines:[block.text],tier:0,option:null,candidate:null,options:[],subsection:null,sections:[],fields:[],training:null,trainingOptions:[],leveling:false,rules:false,pendingHeading:null};
 }
 get unboundActive():boolean {return this.#local&&this.#frame!==null;}
 facts():Pick<RecordSourceFacts,'externalReferences'|'externalDefinitions'> {
 return {externalDefinitions:this.#definitions,externalReferences:this.#references.map(ref=>this.#referenceFact(ref))};
 }
 #referenceFact(ref:Reference):ExternalReferenceSourceFact {
 const stage=this.#records().find(r=>r.collection==='cards'&&r.record.id===ref.id);
 const recordSet=ref.kind==='classFeature'?'classes.features':ref.kind==='subclassFoundation'?'classes.subclasses':'classes.subclasses.stageCards';
 const parentIds=stage?.collection==='cards'&&stage.record.cardType==='subclass'?[ref.classId,stage.record.subclassId]:[ref.classId];
 return {source:{sourceId:this.#sourceId,recordSet,parentIds,localId:ref.id},classId:ref.classId,sourceKind:ref.kind,sourceId:ref.id,referenceText:ref.text,referencedName:ref.name};
 }
 #validateLinks():void {
 const records=this.#records();for(const ref of this.#references)this.#validateOwner(ref,records);
 }
 #ownerCollection(kind:ClassFeatureModuleSourceKind):'classFeatures'|'subclasses'|'cards' {if(kind==='classFeature')return'classFeatures';return kind==='subclassFoundation'?'subclasses':'cards';}
 #validateOwner(ref:Reference,records:readonly ReconstructedPackRecord[]):void {
 const collection=this.#ownerCollection(ref.kind);const owners=records.filter(r=>r.collection===collection&&r.record.id===ref.id);if(owners.length!==1)throw new Error('Missing/ambiguous external source link');const owner=owners[0];
 if(owner.collection==='classFeatures'||owner.collection==='subclasses'){if(owner.record.classId!==ref.classId)throw new Error('Conflicting external source class');return;}
 this.#validateCardOwner(owner,ref.classId,records);
 }
 #validateCardOwner(owner:ReconstructedPackRecord,classId:string,records:readonly ReconstructedPackRecord[]):void {
 if(owner.collection!=='cards'||owner.record.cardType!=='subclass')throw new Error('Invalid external card owner');const subclassId=owner.record.subclassId;const subs=records.filter(r=>r.collection==='subclasses'&&r.record.id===subclassId);if(subs.length!==1||subs[0].collection!=='subclasses'||subs[0].record.classId!==classId)throw new Error('Conflicting external subclass association');
 }
}
