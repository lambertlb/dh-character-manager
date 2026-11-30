import type {NormalizedMarkdownReader,ReadNormalizedSourceInput,NormalizedSourceBlock} from '../contracts/source';
import type {SheetSourceFacts,SheetSectionFact,SheetFieldFact,SheetFieldValue,SheetSourceSpan,SheetTierSourceFact,SheetTextFact} from '../contracts/sheets';
import {freezeData} from '../reconstruction/recordIdentity';
import {attackTrait,damage} from '../reconstruction/equipmentRecords';
import {gold} from '../reconstruction/sourceItems';
type TextBlock=Extract<NormalizedSourceBlock,{text:string}>;
const textValue={kind:'text'} as const;
const clean=(s:string)=>s.replace(/:$/u,'').trim().toUpperCase();
function span(blocks:readonly TextBlock[],heading:string):SheetSourceSpan {return {sourceId:blocks[0].sourceId,heading,startLine:blocks[0].line,endLineExclusive:blocks.at(-1)!.line+1};}
function namedGrant(text:string){const name=text.trim(),quantity=gold(name);if(quantity?.kind==='gold')return quantity;return {kind:'item' as const,sourceName:name,quantity:1};}
function traits(text:string):SheetFieldValue {
 const parts=text.split(',').map(part=>{const m=/^\s*([+-]?\d+)\s+(\w+)\s*$/u.exec(part);if(!m)throw new Error('Invalid suggested traits');return {traitName:m[2],value:Number(m[1])};});
 if(parts.length!==6||new Set(parts.map(p=>p.traitName.toLowerCase())).size!==6)throw new Error('Invalid unique suggested traits');return {kind:'suggestedTraits',values:parts};
}
function weapon(text:string,label:string):SheetFieldValue {
 const parts=text.split(/\s+-\s+/u);const m=/^(\w+)\s+(Melee|Very Close|Close|Far|Very Far)$/iu.exec(parts[1]??'');
 if(parts.length<3||parts.length>4||!m)throw new Error('Invalid suggested weapon fields');
 return {kind:'suggestedWeapon',slot:label.includes('SECONDARY')?'secondaryWeaponId':'primaryWeaponId',sourceName:parts[0],attackTrait:attackTrait(m[1]),range:m[2].toLowerCase(),damage:damage(parts[2]),...(parts[3]?{burden:parts[3].toLowerCase()}: {})};
}
function armor(text:string):SheetFieldValue {const m=/^(.+)\s+-\s+Thresholds\s+(\d+)\s*\/\s*(\d+)\s+-\s+Score\s+(\d+)$/iu.exec(text);if(!m)throw new Error('Invalid suggested armor');return {kind:'suggestedArmor',sourceName:m[1],thresholds:{major:Number(m[2]),severe:Number(m[3])},armorScore:Number(m[4])};}
function inventory(label:string,text:string):SheetFieldValue {
 if(label==='TAKE')return {kind:'inventoryTake',grants:text.split(/,\s*(?:and\s+)?|\s+and\s+/u).filter(Boolean).map(namedGrant)};
 return {kind:'inventoryChoice',role:label==='AND EITHER'?'classItem':'potion',choose:1,options:text.split(/\s+OR\s+/u).map(namedGrant)};
}
function decode(label:string,text:string):SheetFieldValue {
 if(label==='SUGGESTED TRAITS')return traits(text);
 if(/^SUGGESTED (?:PRIMARY|SECONDARY) WEAPON$/u.test(label))return weapon(text,label);
 if(label==='SUGGESTED ARMOR')return armor(text);
 if(['TAKE','THEN CHOOSE BETWEEN','AND EITHER'].includes(label))return inventory(label,text);
 if(label==='YOUR SPELLS IN')return {kind:'spellCarrierExamples',examples:text};return textValue;
}
function field(blocks:readonly TextBlock[],label:string):SheetFieldFact {
 const text=blocks.slice(1).filter(b=>b.kind!=='heading').map(b=>b.text).join(' ');return {label,text,span:span(blocks,label),value:decode(clean(label),text)};
}
function textFact(block:TextBlock,text=block.text):SheetTextFact{return {text,span:span([block],text),value:textValue};}
class TierFrame {
 readonly fixed:SheetTextFact[]=[];readonly options:SheetTextFact[]=[];caption:SheetTextFact|undefined;
 accept(block:TextBlock):void {
 if(block.kind==='list-item'){this.options.push(textFact(block));return;}
 if(block.text.startsWith('Choose two options from the list below')){if(this.caption)throw new Error('Duplicate tier caption');this.caption=textFact(block);return;}
 if(this.caption)throw new Error('Unexpected tier body: '+block.text);this.fixed.push(textFact(block));
 }
 named(block:TextBlock,next:TextBlock|undefined):void {if(clean(block.text)!=='MULTICLASS'||next?.kind!=='paragraph')throw new Error('Unknown/missing named tier entry');this.options.push({text:block.text+' '+next.text,span:span([block,next],block.text),value:textValue});}
}
function tier(blocks:readonly TextBlock[]):SheetTierSourceFact {
 const m=/^Tier ([234]):\s*LEVELS\s*(\d+)[-–](\d+)$/iu.exec(blocks[0].text);if(!m)throw new Error('Invalid sheet tier heading');
 const frame=new TierFrame();let end=blocks.length;
 for(let i=1;i<blocks.length;i++){const b=blocks[i];if(clean(b.text)==='NAME'){end=i;break;}if(b.kind==='heading'){frame.named(b,blocks[++i]);continue;}frame.accept(b);}
 if(!frame.caption||!frame.fixed.length||!frame.options.length)throw new Error('Incomplete advancement panel');
 return {tier:Number(m[1]) as 2|3|4,levelRange:[Number(m[2]),Number(m[3])],fixedBenefits:frame.fixed,caption:frame.caption,options:frame.options,span:span(blocks.slice(0,end),blocks[0].text)};
}
const fieldNames=['SUGGESTED TRAITS','SUGGESTED PRIMARY WEAPON','SUGGESTED SECONDARY WEAPON','SUGGESTED ARMOR','TAKE','THEN CHOOSE BETWEEN','AND EITHER','YOUR SPELLS IN'];
class GuideFields {
 readonly out:SheetFieldFact[]=[];readonly seen=new Set<string>();carrier=false;
 accept(blocks:readonly TextBlock[]):void {
 const label=clean(blocks[0].text);if(this.seen.has(label))throw new Error('Duplicate guide field supplier');this.seen.add(label);const parsed=field(blocks,blocks[0].text);
 this.out.push(label==='YOUR SPELLS IN'&&!this.carrier?{...parsed,value:textValue}:parsed);
 }
}
function guideFields(blocks:readonly TextBlock[]):SheetFieldFact[] {
 const frame=new GuideFields();for(let i=1;i<blocks.length;i++){const b=blocks[i];if(b.kind!=='heading')continue;const label=clean(b.text);if(label==='THEN DECIDE WHAT YOU CARRY')frame.carrier=true;
 if(!fieldNames.includes(label))continue;let end=i+1;while(end<blocks.length&&blocks[end].kind!=='heading')end++;frame.accept(blocks.slice(i,end));i=end-1;}return frame.out;
}
function intro(blocks:readonly TextBlock[]):SheetFieldFact {
 const start=blocks.findIndex(b=>/^As an?\s+/iu.test(b.text));if(start<0)throw new Error('Guide missing class introduction');let end=start+1;while(end<blocks.length&&blocks[end].kind!=='heading')end++;
 const selected=blocks.slice(start,end),description=selected.map(b=>b.text).join(' ');const m=/^As an? (.+?),/iu.exec(description);if(!m)throw new Error('Invalid class introduction');return {label:'classIntro',text:description,span:span(selected,'classIntro'),value:{kind:'classIntro',className:m[1],description}};
}
function headerField(b:TextBlock,previous:TextBlock|undefined,evasion:boolean):SheetFieldValue|undefined {
 const start=/^Start at (\d+)$/iu.exec(b.text);if(evasion&&start)return {kind:'startingEvasion',value:Number(start[1])};
 if(clean(previous?.text??'')==='HERITAGE'&&/^[a-z]+ & [a-z]+$/iu.test(b.text))return {kind:'domains',names:b.text.split(/\s*&\s*/u)};return undefined;
}
const furniture=new Set(['EXPERIENCE','GOLD','PRONOUNS','SUBCLASS','LEVEL','KNOWLEDGE','INSTINCT','FINESSE','PRESENCE','RECALL','HANDFULS','BAGS','CHEST','CLASS FEATURE','ACTIVE WEAPONS',"PATRON'S NAME",'SPHERE OF INFLUENCE']);
function ruleEnd(blocks:readonly TextBlock[],start:number):number {let end=start+1;const first=blocks[start];if(first.kind!=='heading')throw new Error('Missing named rule heading');while(end<blocks.length){const b=blocks[end];if(furniture.has(clean(b.text)))break;if(b.kind==='heading'&&b.level<=first.level)break;end++;}return end;}
function ruleField(blocks:readonly TextBlock[]):SheetFieldFact {
 const block=blocks[0],body=blocks.slice(1).filter(b=>!/^d\d+(?:\s+d\d+)*$/u.test(b.text)).map(b=>b.kind==='list-item'?'• '+b.text:b.text.replace(/\s+pronouns$/iu,'')).join(' ');if(!body)throw new Error('Missing named worksheet rule body: '+block.text);return {label:block.text,text:body,span:span(blocks,block.text),value:{kind:'namedRule',name:block.text.replace(/:$/u,''),text:body}};
}
function ruleCandidate(block:TextBlock,feature:boolean,hope:boolean):boolean {if(block.kind!=='heading'||furniture.has(clean(block.text)))return false;return feature||hope&&block.text.endsWith(':');}
function namedRules(blocks:readonly TextBlock[]):SheetFieldFact[] {
 const out:SheetFieldFact[]=[];let feature=false,hope=false;
 for(let i=1;i<blocks.length;i++){const block=blocks[i],label=clean(block.text);if(['PRONOUNS','EXPERIENCE','ACTIVE WEAPONS'].includes(label)){feature=false;hope=false;}if(label==='HOPE')hope=true;if(label==='CLASS FEATURE'){feature=true;hope=false;continue;}
 if(!ruleCandidate(block,feature,hope))continue;
 const end=ruleEnd(blocks,i);out.push(ruleField(blocks.slice(i,end)));i=end-1;}return out;
}
function worksheetFields(blocks:readonly TextBlock[]):SheetFieldFact[] {
 const out:SheetFieldFact[]=[];let evasion=false;
 for(let i=0;i<blocks.length;i++){const b=blocks[i];if(clean(b.text)==='DAMAGE & HEALTH')break;
 if(clean(b.text)==='EVASION')evasion=true;const value=headerField(b,blocks[i-1],evasion);
 if(value){out.push({label:value.kind,text:b.text,span:span([b],value.kind),value});if(value.kind==='startingEvasion')evasion=false;}}
 return [...out,...namedRules(blocks)];
}
function worksheetName(blocks:readonly TextBlock[]):string {
 const template=blocks.find(b=>clean(b.text)==='CHARACTER SHEET');if(template)return template.text;
 if(blocks.some(b=>clean(b.text)==='CLASS FEATURE'))return blocks[0].text;
 return blocks.slice(0,2).map(b=>b.text).join(' ');
}
function section(blocks:readonly TextBlock[]):SheetSectionFact {
 const base={detectedName:blocks[0].text,text:blocks.map(b=>b.text).join('\n\n'),span:span(blocks,blocks[0].text)};
 if(!blocks.some(b=>b.text.toLowerCase()==='character guide'))return {...base,detectedName:worksheetName(blocks),role:'worksheet',fields:worksheetFields(blocks)};
 const starts=blocks.flatMap((b,i)=>b.kind==='heading'&&/^Tier [234]:/iu.test(b.text)?[i]:[]);
 return {...base,role:'classGuide',fields:[intro(blocks),...guideFields(blocks.slice(0,starts[0]??blocks.length))],tiers:starts.map((start,i)=>tier(blocks.slice(start,starts[i+1]??blocks.length)))};
}
function asText(block:NormalizedSourceBlock):TextBlock|undefined {
 if('text' in block)return block;if(block.kind==='table-header')return {kind:'paragraph',sourceId:block.sourceId,line:block.line,text:block.columns.join(' ')};
 if(block.kind==='table-row')return {kind:'paragraph',sourceId:block.sourceId,line:block.line,text:block.cells.join(' ')};return undefined;
}
class SourceFrame {
 readonly sections:SheetSectionFact[]=[];current:TextBlock[]=[];complete=false;
 accept(block:NormalizedSourceBlock):void {
 if(block.kind==='complete'){this.complete=true;return;}const text=asText(block);if(!text)return;
 if(this.boundary(text)){this.flush();this.current.push(text);return;}if(this.current.length)this.current.push(text);
 }
 boundary(block:TextBlock):boolean {return block.kind==='heading'&&block.level===2&&!/^TIER [1-4]$/iu.test(block.text);}
 flush():void {if(this.current.length)this.sections.push(section(this.current));this.current=[];}
}
function sheetStreamHeader(block:NormalizedSourceBlock,input:ReadNormalizedSourceInput,seen:boolean):boolean {
 if(block.kind!=='header'){if(!seen)throw Error('Missing sheet header');return seen;}
 if(seen||block.role!=='characterSheets'||block.pdfSha256!==input.binding?.pdfSha256)throw Error('Invalid bound sheet header');
 return true;
}
export async function parseSheetSource(reader:NormalizedMarkdownReader,input:ReadNormalizedSourceInput):Promise<SheetSourceFacts> {
 input={...input};input.signal?.throwIfAborted();
 const frame=new SourceFrame();let header=false;
 for await(const block of reader.read(input)){
  input.signal?.throwIfAborted();
  validateSheetBlock(block,input,frame.complete);
  if(input.binding)header=sheetStreamHeader(block,input,header);
  frame.accept(block);
 }
 input.signal?.throwIfAborted();
 if(!frame.complete)throw Error('Incomplete sheet source');frame.flush();
 if(input.binding&&!frame.sections.length)throw Error('Empty sheet source');
 return freezeData({sourceId:input.sourceId,sections:frame.sections});
}

function validateSheetBlock(block:NormalizedSourceBlock,input:ReadNormalizedSourceInput,complete:boolean):void {if(block.sourceId!==input.sourceId||complete)throw Error('Wrong sheet source block/completion');}
