import type {ExternalRecords} from './externalRecords';
import type {CompilerRecordGrammar} from '../driver/SourceInterpretationDriver';
import type {NormalizedSourceBlock,CapturedSourceParts,SourcePartSelector} from '../contracts/source';
import type {PackClassSourceRecord,PackClassQuestionRecord,PackFeatureRecord,PackSubclassRecord,ReconstructedPackRecord} from '../contracts/records';
import {canonicalName,recordId,stageCardId,classPromptId,nameSlug} from './recordIdentity';
type Stage='foundation'|'specialization'|'mastery';
type Mode='stats'|'hope'|'features'|'choices'|'subclass'|'background'|'connection'|'external';
interface PendingName {name:string;body:string[];prefixOffsets?:number[];bodyLength?:number;heading?:Extract<NormalizedSourceBlock,{kind:'heading'}>;blocks?:NormalizedSourceBlock[]}
interface StageFrame {kind:Stage;names:string[];text:string[];source:string[]}
interface SubclassFrame {id:string;name:string;description:string[];trait:string|undefined;traitPending:boolean;source:string[];stage:StageFrame|null;cards:Map<Stage,string>;foundation:string}
interface ClassFrame {id:string;name:string;overview:string;domains:string[];evasion:number|undefined;hp:number|undefined;items:string[];source:string[];hope:PendingName|null;feature:PendingName|null;featureIds:string[];subclassNames:string[];subclassIds:string[];subclass:SubclassFrame|null;background:{text:string}[];connection:{text:string}[];mode:Mode}
function blockText(block:NormalizedSourceBlock):string {
 if (block.kind==='paragraph'||block.kind==='heading') return block.text;
 if (block.kind==='table-header') return block.columns.join(' ');
 if (block.kind==='table-row') return block.cells.join(' ');
 if (block.kind==='list-item') return (block.marker==='-'?'•':block.marker)+' '+block.text;return '';
}
function unorderedBlock(block:NormalizedSourceBlock):boolean{return block.kind==='list-item'&&block.marker==='-';}
function namedTitle(text:string):string|undefined {
 const match=/^([A-Z][A-Za-z'’]*(?:[ -](?:[A-Z][A-Za-z'’]*|a|an|and|at|by|for|from|in|of|the|to|with)| &){0,5})[:.]$/u.exec(text);
 if (!match || ['note','notes','tip'].includes(match[1].toLowerCase())) return undefined;return match[1];
}
function sourceStat(text:string,label:string,min:number):number|undefined {
 if (!text.startsWith(label)) return undefined;const match=new RegExp('^'+label+' - (\\d+)$','u').exec(text);
 const value=Number(match?.[1]);if (!match || !Number.isSafeInteger(value)||value<min) throw new Error('Invalid class '+label);return value;
}
function sameStat(prior:number|undefined,value:number):void {if(prior!==undefined&&prior!==value)throw new Error('Contradictory class starting stat');}
export class ClassRecords {
 readonly #items:(classId:string,className:string,names:readonly string[],text:string)=>void;readonly #driver:CompilerRecordGrammar;readonly #register:(record:ReconstructedPackRecord)=>void;readonly #capture:(selector:Omit<SourcePartSelector,'sourceId'>,parts:CapturedSourceParts)=>void;readonly #records:()=>readonly ReconstructedPackRecord[];
 readonly #external:ExternalRecords|null;readonly #local:boolean;
 #active=false;#allowStandalone=true;#seen=false;#class:ClassFrame|null=null;#candidate:PendingName|null=null;
 constructor(driver:CompilerRecordGrammar,register:(record:ReconstructedPackRecord)=>void,capture:(selector:Omit<SourcePartSelector,'sourceId'>,parts:CapturedSourceParts)=>void,records:()=>readonly ReconstructedPackRecord[],items:(classId:string,className:string,names:readonly string[],text:string)=>void,external:ExternalRecords|null=null,local=false) {this.#local=local;this.#external=external;this.#items=items;this.#driver=driver;this.#register=register;this.#capture=capture;this.#records=records;}
 region(active:boolean,allowStandalone=true):void {if(this.#active) this.finish();this.#active=active;this.#allowStandalone=allowStandalone;if(active)this.#seen=true;}
 accept(block:NormalizedSourceBlock):void {
 if(this.#prepareBlock(block))return;
 if (this.#acceptOwnerHeading(block)) return;
 const text=blockText(block);if (!text) return;
 if(this.#pendingClassBlock(block,text))return;
 const c=this.#class;if (!c) return;c.source.push(text);
 if(this.#externalBlock(block,c))return;
 if (block.kind==='heading') {this.#sectionHeading(text);return;}
 this.#prose(text,block.kind==='list-item',unorderedBlock(block));
 }
 #prepareBlock(block:NormalizedSourceBlock):boolean {
 if(block.kind==='complete'){this.finish();return true;}
 if(!this.#active){if(this.#local&&this.#allowStandalone)this.#standaloneExternal(block);return true;}
 if(this.#local&&!this.#class&&this.#external?.unboundActive){this.#external.accept(block);return true;}
 return false;
 }
 #pendingClassBlock(block:NormalizedSourceBlock,text:string):boolean {
 if(text.startsWith('DOMAINS - ')){this.#startClass(text);return true;}
 if(!this.#candidate)return false;if(this.#local&&this.#externalStart(block)){this.#openCandidateExternal(block);return true;}this.#candidateText(block);return true;
 }
 #externalStart(block:NormalizedSourceBlock):boolean {
 if(!this.#external||this.#external.unboundActive||block.kind!=='heading')return false;
 return /^TIER \d+$/u.test(block.text)||/^STEP \d+:/u.test(block.text)||(this.#class!==null&&block.level>=4&&!!this.#candidate?.body.length);
 }
 #openCandidateExternal(block:NormalizedSourceBlock):void {
 const candidate=this.#candidate!;this.#candidate=null;
 this.#external!.openUnbound(candidate.heading!,this.#class?.id,this.#class?.name);
 for(const pending of candidate.blocks??[])this.#external!.accept(pending,this.#class?.id);
 this.#external!.accept(block,this.#class?.id);if(this.#class)this.#class.mode='external';
 }
 #standaloneExternal(block:NormalizedSourceBlock):void {
 if(!this.#external)return;
 if(this.#external.unboundActive){this.#external.accept(block);return;}
 if(this.#candidate&&this.#externalStart(block)){this.#openCandidateExternal(block);return;}
 if(block.kind==='heading'&&block.level<=3){this.#candidate={name:canonicalName(block.text),body:[],heading:block,blocks:[]};return;}
 if(this.#candidate)this.#candidateText(block);
 }
 #externalBlock(block:NormalizedSourceBlock,c:ClassFrame):boolean {if(c.mode!=='external')return false;this.#external?.accept(block,c.id);return true;}
 #acceptOwnerHeading(block:NormalizedSourceBlock):boolean {if(block.kind!=='heading')return false;if(block.level!==3&&!this.#declaredSubclass(block.text))return false;this.#ownerHeading(block);return true;}
 #declaredSubclass(text:string):boolean {return this.#class?.subclassNames.some(name=>name.toUpperCase()===text.toUpperCase())??false;}
 #candidateText(block:NormalizedSourceBlock):void {const text=blockText(block);if (text.startsWith('STARTING EVASION')||text.startsWith('STARTING HIT POINTS')) throw new Error('Missing class DOMAINS boundary');this.#candidate!.body.push(text);this.#candidate!.blocks!.push(block);}
 #ownerHeading(block:Extract<NormalizedSourceBlock,{kind:'heading'}>):void {
 const c=this.#class;const text=block.text;
 if (c&&text===c.name.toUpperCase()+' SUBCLASSES') {this.#commitCandidate();this.#flushFeature();c.source.push(text);c.mode='choices';return;}
 if (c&&c.subclassNames.some(name=>name.toUpperCase()===text.toUpperCase())) {this.#commitCandidate();this.#startSubclass(text);return;}
 this.#commitCandidate();this.#flushFeature();if(c)this.#flushStage();
 if(c&&this.#external?.heading(block,c.id,c.name)){c.source.push(text);c.mode='external';return;}
 this.#candidate={name:canonicalName(text),body:[],heading:block,blocks:[]};
 }
 #commitCandidate():void {
 const pending=this.#candidate;if(!pending)return;this.#candidate=null;const c=this.#class;if(!c)return;
 c.source.push(pending.heading!.text,...pending.body);
 if(c.mode==='external'){this.#external?.accept(pending.heading!,c.id);for(const block of pending.blocks!)this.#external?.accept(block,c.id);}
 c.mode='external';
 }
 #startClass(domainsText:string):void {
 const candidate=this.#candidate;if (!candidate||!candidate.body.length) throw new Error('Missing class heading/overview');this.#candidate=null;this.#external?.end();this.#flushClass();
 const domainNames=domainsText.slice('DOMAINS - '.length).split(/\s*(?:&|\band\b)\s*/u);const domains=domainNames.map(name=>recordId(this.#driver,'domains',name));
 if (domains.length!==2||new Set(domains).size!==2) throw new Error('Invalid class domains');
 for (const id of domains) if (!this.#local&&!this.#records().some(r=>r.collection==='domains'&&r.record.id===id)) throw new Error('Unknown class domain');
 const name=candidate.name;this.#class={id:recordId(this.#driver,'classes',name),name,overview:candidate.body.join(' '),domains,evasion:undefined,hp:undefined,items:[],source:[...candidate.body,domainsText],hope:null,feature:null,featureIds:[],subclassNames:[],subclassIds:[],subclass:null,background:[],connection:[],mode:'stats'};
 }
 #sectionHeading(text:string):void {
 const c=this.#class!;const evasion=sourceStat(text,'STARTING EVASION',0);if(evasion!==undefined){sameStat(c.evasion,evasion);c.evasion=evasion;return;}
 const hp=sourceStat(text,'STARTING HIT POINTS',1);if(hp!==undefined){sameStat(c.hp,hp);c.hp=hp;return;}
 if (text===c.name.toUpperCase()+"'S HOPE FEATURE") {c.mode='hope';return;}
 if (/^CLASS FEATURES?$/u.test(text)) {c.mode='features';return;}
 if (this.#questionHeading(text)) return;
 if (c.mode==='subclass') {this.#subclassHeading(text);return;}
 if (c.mode==='hope'||c.mode==='features') this.#featureHeading(text);
 }
 #questionHeading(text:string):boolean {
 const c=this.#class!;
 const background=this.#driver.parser.recordSets.find(r=>r.key==='classes.backgroundQuestions')!.marker!;const connection=this.#driver.parser.recordSets.find(r=>r.key==='classes.connectionQuestions')!.marker!;
 if(text!==background&&text!==connection) return false;this.#flushSubclass();this.#flushFeature();c.mode=text===background?'background':'connection';return true;
 }
 #featureHeading(text:string):void {
 const c=this.#class!;const name=namedTitle(text);
 if (!name) {this.#appendFeature(text);return;}
 if(c.mode==='hope'){if(c.hope)throw new Error('Multiple Hope features');c.hope={name,body:[]};return;}
 this.#flushFeature();c.feature={name,body:[]};
 }
 #appendFeature(text:string,unordered=false):void {
 const c=this.#class!;const f=c.mode==='hope'?c.hope:c.feature;
 if(!f)throw new Error('Missing named class feature');
 if(unordered)(f.prefixOffsets??=[]).push(f.bodyLength??0);
 f.body.push(text);f.bodyLength=(f.bodyLength??0)+text.length+1;
 }
 #prose(text:string,listed:boolean,unordered:boolean):void {
 const c=this.#class!;
 const handlers:Record<Mode,()=>void>={stats:()=>this.#classItems(text),hope:()=>this.#featureProse(text,unordered),features:()=>this.#featureProse(text,unordered),choices:()=>this.#choices(text),subclass:()=>this.#subclassProse(text),background:()=>this.#prompt(c.background,text,listed),connection:()=>this.#prompt(c.connection,text,listed),external:()=>{}};handlers[c.mode]();
 }
 #classItems(text:string):void {if(!text.startsWith('CLASS ITEMS - '))return;const c=this.#class!;const names=text.slice('CLASS ITEMS - '.length).split(/\s+or\s+/u);c.items=names.map(name=>recordId(this.#driver,'classItems',name,c.name));this.#items(c.id,c.name,names,text);}
 #featureProse(text:string,unordered:boolean):void {
 const match=/^([^:]+):\s*(.+)$/u.exec(text);
 if(match&&namedTitle(match[1]+':')){this.#featureHeading(match[1]+':');this.#appendFeature(match[2]);return;}this.#appendFeature(text,unordered);
 }
 #choices(text:string):void {
 const match=/^Choose either the (.+?) subclass\.$/u.exec(text);if(!match)throw new Error('Missing source subclass choices');
 const c=this.#class!;c.subclassNames=match[1].split(/\s+or\s+/u);if(c.subclassNames.length<2)throw new Error('Incomplete source subclass choices');
 }
 #startSubclass(text:string):void {
 this.#flushSubclass();const c=this.#class!;const name=canonicalName(text);const id=recordId(this.#driver,'classes.subclasses',name,c.name,c.id);
 c.source.push(text);c.subclass={id,name,description:[],trait:undefined,traitPending:false,source:[],stage:null,cards:new Map(),foundation:''};c.mode='subclass';
 }
 #subclassHeading(text:string):void {
 const s=this.#class!.subclass;if(!s)throw new Error('Missing source subclass');s.source.push(text);
 if(text==='SPELLCAST TRAIT'){s.traitPending=true;return;}
 const match=/^(FOUNDATION|SPECIALIZATION|MASTERY) FEATURES?$/u.exec(text);if(match){this.#flushStage();s.stage={kind:match[1].toLowerCase() as Stage,names:[],text:[],source:[]};return;}
 if(!s.stage){s.description.push(text);return;}
 this.#stageHeading(text);
 }
 #stageHeading(text:string):void {
 const stage=this.#class!.subclass!.stage!;const name=namedTitle(text);stage.source.push(text);
 if(!name){stage.text.push(text);return;}if(stage.names.length)stage.text.push(text);stage.names.push(name);
 }
 #subclassProse(text:string):void {
 const s=this.#class!.subclass!;s.source.push(text);
 if(s.traitPending){const id=recordId(this.#driver,'traits',text);if(!this.#local&&!this.#records().some(r=>r.collection==='traits'&&r.record.id===id))throw new Error('Unknown Spellcast trait');s.trait=id;s.traitPending=false;return;}
 if(!s.stage){s.description.push(text);return;}
 const match=/^([^:.]+)([:.])\s*(.+)$/u.exec(text);if(match&&namedTitle(match[1]+match[2])){this.#stageHeading(match[1]+match[2]);s.stage.source.push(match[3]);s.stage.text.push(match[3]);return;}
 s.stage.source.push(text);s.stage.text.push(text);
 }
 #prompt(list:{text:string}[],text:string,listed:boolean):void {if(listed){list.push({text:text.replace(/^(?:•|\d+\.)\s/u,'')});return;}if(list.length)list.at(-1)!.text+=' '+text;}
 #flushFeature():void {
 const c=this.#class;const f=c?.feature;if(!c||!f)return;c.feature=null;const text=f.body.join(' ');if(!text)throw new Error('Empty class feature');const id=recordId(this.#driver,'classes.features',f.name,c.name,c.id);
 this.#external?.reference('classFeature',id,text,c.id);c.featureIds.push(id);this.#register({collection:'classFeatures',record:{id,classId:c.id,name:f.name,text}});this.#capture({recordSet:'classes.features',parentIds:[c.id],localId:id},{name:f.name,text,...(f.prefixOffsets?{unorderedListPrefixOffsets:f.prefixOffsets}:{})});
 }
 #flushStage():void {
 const c=this.#class!;const s=c.subclass;const stage=s?.stage;if(!s||!stage)return;s.stage=null;
 if(!stage.names.length||!stage.text.length)throw new Error('Missing named stage boundary');const name=stage.names.join(' & ');const text=stage.text.join(' ');const id=stageCardId(this.#driver,name,s.name,s.id,stage.kind);
 if(s.cards.has(stage.kind))throw new Error('Duplicate subclass stage');s.cards.set(stage.kind,id);if(stage.kind==='foundation')s.foundation=stage.source.join(' ');
 this.#stageReference(stage,s,id,text,c.id);
 this.#register({collection:'cards',record:{id,name,text,subclassId:s.id,cardType:'subclass'}});this.#capture({recordSet:'classes.subclasses.stageCards',parentIds:[c.id,s.id],localId:id},{name,text});
 }
 #stageReference(stage:StageFrame,s:SubclassFrame,id:string,text:string,classId:string):void {if(!this.#external)return;const foundation=stage.kind==='foundation';this.#external.reference(foundation?'subclassFoundation':'subclassCard',foundation?s.id:id,text,classId);}
 #flushSubclass():void {
 const c=this.#class;const s=c?.subclass;if(!c||!s)return;this.#flushStage();c.subclass=null;
 if(s.cards.size!==3||s.traitPending||!s.description.join(' ').startsWith('Play the '))throw new Error('Incomplete source subclass');
 const record:PackSubclassRecord={id:s.id,name:s.name,classId:c.id,foundationCardId:s.cards.get('foundation')!,upgradeCardIds:[s.cards.get('specialization')!,s.cards.get('mastery')!],description:s.description.join(' '),foundationFeatureText:s.foundation,...(s.trait?{spellcastTraitId:s.trait}:{})};c.subclassIds.push(s.id);this.#register({collection:'subclasses',record});this.#capture({recordSet:'classes.subclasses',parentIds:[c.id],localId:s.id},{name:s.name,text:s.source.join(' ')});
 }
 #questions(kind:'background'|'connection',values:readonly {text:string}[]):readonly PackClassQuestionRecord[] {
 const c=this.#class!;const route=kind==='background'?'classes.backgroundQuestions':'classes.connectionQuestions';return values.map((q,i)=>{const id=classPromptId(this.#driver,route,q.text,c.name,c.id,i+1);this.#capture({recordSet:route,parentIds:[c.id],localId:id},{name:q.text,text:q.text,prompt:q.text});return{id,text:q.text};});
 }
 #flushClass():void {
 const c=this.#class;if(!c)return;this.#flushFeature();this.#flushSubclass();
 this.#validateClass(c);
 const hopeFeature:PackFeatureRecord={name:c.hope!.name,text:c.hope!.body.join(' ')};const backgroundQuestionPrompts=this.#questions('background',c.background);const connectionQuestionPrompts=this.#questions('connection',c.connection);
 const record:PackClassSourceRecord={id:c.id,name:c.name,domainIds:c.domains,startingEvasion:c.evasion!,startingHpSlots:c.hp!,classFeatureIds:c.featureIds,subclassIds:c.subclassIds,overviewText:c.overview,hopeFeature,...(c.items.length?{classItemChoices:c.items}:{}),...(backgroundQuestionPrompts.length?{backgroundQuestionPrompts}:{}),...(connectionQuestionPrompts.length?{connectionQuestionPrompts}:{})};
 this.#register({collection:'classes',record});this.#capture({recordSet:'classes',parentIds:[],localId:c.id},{name:c.name,text:c.source.join(' ')});this.#capture({recordSet:'classes.hopeFeature',parentIds:[c.id],localId:recordId(this.#driver,'classes.hopeFeature',hopeFeature.name,c.name,c.id)},{name:hopeFeature.name,text:hopeFeature.text,...(c.hope!.prefixOffsets?{unorderedListPrefixOffsets:c.hope!.prefixOffsets}:{})});this.#class=null;
 }
 #validateClass(c:ClassFrame):void {
 if(c.evasion===undefined||c.hp===undefined||!c.hope?.body.length||!c.featureIds.length)throw new Error('Incomplete source class');
 const expected=c.subclassNames.map(name=>recordId(this.#driver,'classes.subclasses',name,c.name,c.id));if(JSON.stringify(expected)!==JSON.stringify(c.subclassIds))throw new Error('Unresolved source subclass choices');
 }
 #domainReferences():void {
 if(!this.#seen)return;const records=this.#records();const ids=new Set(records.filter(r=>r.collection==='classes').map(r=>r.record.id));
 for(const entry of records)if(entry.collection==='domains'&&entry.record.classIds.some(id=>!ids.has(id)))throw new Error('Unresolved domain class reference');
 }
 finish():void {this.#commitCandidate();this.#external?.end();this.#flushClass();if(!this.#local)this.#domainReferences();this.#external?.finish();}
}
