import type { CompilerRecordGrammar } from '../driver/SourceInterpretationDriver';
import type { CapturedSourceParts,NormalizedSourceBlock,SourcePartSelector } from '../contracts/source';
import type { ReconstructedPackRecord,PackFeatureRecord,PackDomainCardRecord,PackTransformationQuestionRecord } from '../contracts/records';
import {canonicalName,recordId,nameSlug} from './recordIdentity';
import {cardContent} from './cardContent';
type Heading=Extract<NormalizedSourceBlock,{kind:'heading'}>;
type Family='domains'|'ancestries'|'transformations'|'conditions';
type MutableFeature={-readonly [Key in keyof PackFeatureRecord]:PackFeatureRecord[Key]} & {id:string};
type MutableQuestion={-readonly [Key in keyof PackTransformationQuestionRecord]:PackTransformationQuestionRecord[Key]};
interface PendingProse { name:string;id:string;description:string[];body:string[];marked:boolean;features:MutableFeature[];questions:MutableQuestion[];questionMode:boolean }
interface PendingCard { titles:string[];domainId:string;level:number;cardKind:PackDomainCardRecord['cardKind'];recallCost:number|undefined;recallPending:boolean;body:string[] }
function textOf(block:NormalizedSourceBlock):string {
  if (block.kind==='list-item') return (/^\d+\.$/u.test(block.marker)?block.marker:'•')+' '+block.text;
  if (block.kind==='heading' || block.kind==='paragraph') return block.text;
  return '';
}
function cardName(titles:readonly string[]):string {const raw=titles.join(' ');return raw==='--FOREST SPRITES'?'-- Forest Sprites':canonicalName(raw);}
function cardInteger(text:string,label:string,min:number,max:number):number {
  const value=Number(text);if (!/^\d+$/u.test(text) || !Number.isSafeInteger(value) || value<min || value>max) throw new Error('Invalid '+label+' value');return value;
}
function appendCardBody(body:string[],text:string,paragraph:boolean):void {
  const prior=body.at(-1);
  if (paragraph && prior && /^[A-Z][A-Za-z'’]+(?:[ -][A-Z][A-Za-z'’]+){0,4}:$/u.test(prior)) body[body.length-1]+=' '+text;
  else body.push(text);
}
export class ProseRecords {
  readonly #driver:CompilerRecordGrammar;readonly #routes:readonly string[];
  readonly #register:(record:ReconstructedPackRecord)=>void;
  readonly #capture:(selector:Omit<SourcePartSelector,'sourceId'>,parts:CapturedSourceParts)=>void;
  readonly #domains=new Map<string,string>();readonly #local:boolean;
  #family:Family|null=null;#pending:PendingProse|null=null;#traits=false;#traitsSeen=false;#conditions=false;
  #appendix=false;#titles:string[]=[];#card:PendingCard|null=null;
  constructor(driver:CompilerRecordGrammar,routes:readonly string[],register:(record:ReconstructedPackRecord)=>void,capture:(selector:Omit<SourcePartSelector,'sourceId'>,parts:CapturedSourceParts)=>void,local=false) {this.#local=local;this.#driver=driver;this.#routes=routes;this.#register=register;this.#capture=capture;}
  region(region:string):void {this.finish();this.#family=this.#asFamily(region);this.#appendix=region===this.#driver.parser.topLevelHeadings.appendix;this.#conditions=false;this.#traits=false;}
  #asFamily(region:string):Family|null {
    const headings=this.#driver.parser.topLevelHeadings;
    for (const family of ['domains','ancestries','transformations'] as const) if (headings[family]===region && this.#routes.includes(family)) return family;
    if (headings.coreMechanics===region && this.#routes.includes('conditions')) return 'conditions';return null;
  }
  accept(block:NormalizedSourceBlock):void {
    if (block.kind==='heading') {this.#heading(block);return;}
    if (block.kind==='complete') {this.finish();return;}
    if (this.#traits) {this.#trait(block);return;}
    if (this.#appendix && this.#routes.includes('domainCards')) {this.#cardText(block);return;}
    const text=textOf(block);if (!text || !this.#pending) return;
    this.#prose(text,block.kind==='list-item');
  }
  #heading(block:Heading):void {
    if (this.#traitHeading(block.text)) return;
    if (this.#appendix && this.#routes.includes('domainCards')) {this.#cardHeading(block);return;}
    if (!this.#family) return;
    if (this.#family==='conditions') {this.#conditionHeading(block);return;}
    if (block.level===3) {this.#flush();this.#start(block.text);return;}
    this.#innerHeading(block.text);
  }
  #traitHeading(text:string):boolean {
    if (!this.#routes.includes('traits')) return false;
    if (text==='STEP 3' && !this.#traitsSeen) {this.#traits=true;this.#traitsSeen=true;return true;}
    if (text==='STEP 4') {this.#traits=false;return true;}return false;
  }
  #trait(block:NormalizedSourceBlock):void {
    if (block.kind!=='list-item') return;
    const match=/^([A-Za-z]+)\s*\((.*?)\)\s*(.+)$/u.exec(block.text);if (!match) throw new Error('Invalid trait entry');
    const [,name,quickUse,body]=match;const id=recordId(this.#driver,'traits',name);
    const description=quickUse+' '+body;this.#register({collection:'traits',record:{id,name,quickUse,description}});
    this.#capture({recordSet:'traits',parentIds:[],localId:id},{name,text:description,description});
  }
  #start(raw:string):void {const name=canonicalName(raw);const family=this.#family!;this.#pending={name,id:recordId(this.#driver,family,name),description:[],body:[],marked:false,features:[],questions:[],questionMode:false};}
  #marker(text:string):boolean {
    const route=this.#driver.parser.recordSets.find(r=>r.key===this.#family);
    return text===route?.marker || Boolean(route?.markers?.includes(text));
  }
  #innerHeading(text:string):void {
    const p=this.#pending;if (!p) return;
    p.body.push(text);
    if (this.#marker(text)) {p.marked=true;return;}
    if (text===this.#driver.parser.recordSets.find(r=>r.key==='transformations.questions')?.heading) {p.questionMode=true;return;}
    if (p.marked && !p.questionMode) this.#featureTitle(text);else p.description.push(text);
  }
  #featureTitle(text:string):void {
    if (!text.endsWith(':')) {this.#appendFeature(text);return;}
    const name=text.slice(0,-1);const p=this.#pending!;
    if (['note','notes','tip'].includes(name.toLowerCase())) {this.#appendFeature(text);return;}
    p.features.push({id:recordId(this.#driver,this.#family+'.features',name,p.name,p.id),name,text:''});
  }
  #appendFeature(text:string):void {const f=this.#pending!.features.at(-1);if (!f) throw new Error('Missing named feature');f.text=(f.text?' '+f.text+' ': '')+text;f.text=f.text.trim();}
  #prose(text:string,listed:boolean):void {
    const p=this.#pending!;p.body.push(text);
    if (this.#family==='domains' || this.#family==='conditions') {p.description.push(text);return;}
    if (p.questionMode) {this.#question(text,listed);return;}
    if (p.name==='Mixed Ancestry') {this.#mixed(text);return;}
    if (!p.marked) {p.description.push(text);return;}
    this.#featureProse(text);
  }
  #featureProse(text:string):void {
    const match=/^([A-Z][A-Za-z'’]+(?:[ -](?:[A-Z][A-Za-z'’]*|of|the|and|a|to)){0,5}):\s*(.+)$/u.exec(text);
    if (match && !['note','notes','tip'].includes(match[1].toLowerCase())) {this.#featureTitle(match[1]+':');this.#appendFeature(match[2]);return;}
    this.#appendFeature(text);
  }
  #question(text:string,listed:boolean):void {
    const p=this.#pending!;const prompt=listed?text.slice(2):text;
    if (!listed) {const q=p.questions.at(-1);if (!q) throw new Error('Missing question bullet');q.prompt+=' '+prompt;return;}
    p.questions.push({id:recordId(this.#driver,'transformations.questions',prompt,p.name,p.id),prompt});
  }
  #mixed(text:string):void {
    const p=this.#pending!;const match=/^[12]\.\s*(Determine Ancestry Combination|Choose Ancestry Features)\s+(.+)$/u.exec(text);
    if (!match) {this.#mixedContinuation(text);return;}
    const [,name,body]=match;if (p.features.some(f=>f.name===name)) throw new Error('Duplicate Mixed instruction');
    p.features.push({id:recordId(this.#driver,'ancestries.features',name,p.name,p.id),name,text:body});
  }
  #mixedContinuation(text:string):void {
    const p=this.#pending!;
    if (p.features.length) {this.#appendFeature(text);return;}
    const intro='If you decide that your character is a descendant of multiple ancestries and you want to mechanically represent that in the game, use the steps below:';
    if (text!==intro) p.description.push(text);
  }
  #conditionHeading(block:Heading):void {
    const route=this.#driver.parser.recordSets.find(r=>r.key==='conditions')!;
    if (block.text===route.startMarker) {this.#conditions=true;return;}
    if (block.text===route.endMarker) {this.#flush();this.#conditions=false;return;}
    if (this.#conditions && block.level===4 && block.text===block.text.toUpperCase()) {this.#flush();this.#start(block.text);}
  }
  #flush():void {
    const p=this.#pending;if (!p) return;this.#pending=null;
    if (this.#family==='domains') {this.#domain(p);return;}
    if (this.#family==='conditions') {this.#condition(p);return;}
    if (!p.marked && p.name!=='Mixed Ancestry') return;
    this.#heritage(p);
  }
  #domain(p:PendingProse):void {
    const text=p.description.join(' ');const access=/The\s+([A-Za-z]+)\s+domain can be accessed by the\s+(.+?)\s+classes?\.?$/iu.exec(text);if (!access) return;
    if (nameSlug(access[1])!==nameSlug(p.name)) throw new Error('Conflicting domain access');
    const classIds=access[2].split(/\s*(?:,|&|\band\b)\s*/u).filter(Boolean).map(name=>recordId(this.#driver,'classes',name));const description=text.slice(0,access.index).trim();
    this.#domains.set(p.id,p.name);this.#register({collection:'domains',record:{id:p.id,name:p.name,description,classIds}});
    this.#capture({recordSet:'domains',parentIds:[],localId:p.id},{name:p.name,text,description});
  }
  #condition(p:PendingProse):void {const text=p.description.join(' ');if (!text) throw new Error('Empty condition');this.#register({collection:'conditions',record:{id:p.id,name:p.name,text}});this.#capture({recordSet:'conditions',parentIds:[],localId:p.id},{name:p.name,text});}
  #heritage(p:PendingProse):void {
    if (p.features.length!==2 || p.features.some(f=>!f.text)) throw new Error('Incomplete heritage features');
    p.questions.forEach(q=>{q.id=recordId(this.#driver,'transformations.questions',q.prompt,p.name,p.id);});
    const description=p.description.join(' ');const family=this.#family as 'ancestries'|'transformations';
    if (family==='ancestries') this.#register({collection:family,record:{id:p.id,name:p.name,description,features:p.features}});
    else this.#register({collection:family,record:{id:p.id,name:p.name,text:description,features:p.features,questions:p.questions}});
    this.#capture({recordSet:family,parentIds:[],localId:p.id},{name:p.name,text:p.body.join(' '),description});
    p.features.forEach(f=>this.#capture({recordSet:family+'.features',parentIds:[p.id],localId:f.id},{name:f.name,text:f.text}));
    p.questions.forEach(q=>this.#capture({recordSet:'transformations.questions',parentIds:[p.id],localId:q.id},{name:q.prompt,text:q.prompt,prompt:q.prompt}));
  }
  #cardHeading(block:Heading):void {
    if (block.text.endsWith(' DOMAIN')) {this.#flushCard();this.#titles=[];return;}
    if (block.text==='Recall Cost:') {if (!this.#card) throw new Error('Recall without card');this.#card.recallPending=true;return;}
    if (block.level===4) {this.#flushCard();this.#titles.push(block.text);return;}
    if (this.#card) this.#card.body.push(block.text);
  }
  #cardText(block:NormalizedSourceBlock):void {
    const text=textOf(block);if (!text) return;
    if (text.startsWith('Level ')) {this.#metadata(text);return;}
    const c=this.#card;if (!c) return;
    if (c.recallPending) {this.#recall(text);return;}
    appendCardBody(c.body,text,block.kind==='paragraph');
  }
  #recall(text:string):void {
    const match=/^(\d+)(?:\s+(.*))?$/u.exec(text);if (!match) throw new Error('Invalid recall value');
    const c=this.#card!;c.recallCost=cardInteger(match[1],'recall',0,Number.MAX_SAFE_INTEGER);c.recallPending=false;if (match[2]) c.body.push(match[2]);
  }
  #metadata(text:string):void {
    const match=/^Level\s+(\d+)\s+([A-Za-z]+)\s+(Ability|Spell|Grimoire)(?:\s+Recall Cost:\s*(\d+))?(?:\s+(.*))?$/u.exec(text);if (!match || !this.#titles.length) throw new Error('Invalid card metadata/title');
    const [,level,domain,kind,recall,body]=match;const domainId=recordId(this.#driver,'domains',domain);
    if (!this.#local&&!this.#domains.has(domainId)) throw new Error('Unknown card domain');
    if(this.#local&&!this.#domains.has(domainId))this.#domains.set(domainId,canonicalName(domain));
    this.#card={titles:this.#titles,domainId,level:cardInteger(level,'level',1,10),cardKind:kind.toLowerCase() as PendingCard['cardKind'],recallCost:recall===undefined?undefined:cardInteger(recall,'recall',0,Number.MAX_SAFE_INTEGER),recallPending:false,body:body?[body]:[]};this.#titles=[];
  }
  #flushCard():void {
    const c=this.#card;if (!c) return;this.#card=null;
    if (c.recallCost===undefined || !c.body.length) throw new Error('Incomplete card');
    const name=cardName(c.titles);const id=recordId(this.#driver,'domainCards',name,this.#domains.get(c.domainId),c.domainId);const text=c.body.join(' ');const contentBlocks=cardContent(c.body);
    this.#register({collection:'cards',record:{id,name,text,cardType:'domain',domainId:c.domainId,level:c.level,cardKind:c.cardKind,recallCost:c.recallCost,...(contentBlocks?{contentBlocks}: {})}});
    this.#capture({recordSet:'domainCards',parentIds:[],localId:id},{name,text});
    contentBlocks?.forEach((b,i)=>this.#capture({recordSet:'domainCards.contentBlocks',parentIds:[id],sourceOrder:i+1},{name:'',text:b.kind==='text'?b.text:[b.leadIn,...b.items.map(item=>item.text)].filter(Boolean).join(' ')}));
  }
  finish():void {this.#flush();this.#flushCard();}
}
