import type {CompilerRecordGrammar} from '../driver/SourceInterpretationDriver';
import type {NormalizedSourceBlock,CapturedSourceParts,SourcePartSelector} from '../contracts/source';
import type {PackItemSourceRecord,ReconstructedPackRecord,PackStartingInventorySourceRecord,RecordSourceFacts} from '../contracts/records';
import type {StartingItemGrant} from '../../app/types';
import {recordId} from './recordIdentity';
import {wheelchairRecord} from './equipmentRecords';
function sourceText(b:NormalizedSourceBlock):string {if(b.kind==='paragraph'||b.kind==='heading')return b.text;if(b.kind==='list-item')return '• '+b.text;return '';}
function itemName(text:string):string {return text[0].toUpperCase()+text.slice(1);}
function starterDisplay(text:string):string {
 const plain=text.replace(/^(?:a|an)\s+/iu,'');const known:Readonly<Record<string,string>>={'torch':'Torch','50 feet of rope':'50 Feet of Rope','basic supplies':'Basic Supplies'};
 return known[plain.toLowerCase()]??itemName(plain);
}
export function gold(text:string):StartingItemGrant|null {
 const m=/^(a|an|\d+) handfuls? of gold$/iu.exec(text);if(!m)return null;const handfuls=/^\d+$/u.test(m[1])?Number(m[1]):1;
 if(!Number.isSafeInteger(handfuls)||handfuls<1)throw new Error('Invalid starting gold quantity');return{kind:'gold',handfuls};
}
function explicitValue(text:string,pattern:RegExp,label:string):number|undefined {
 const match=pattern.exec(text);if(!match)return undefined;const value=Number(match[1]);if(!Number.isSafeInteger(value)||value<0)throw new Error('Invalid starting '+label);return value;
}
export class SourceItems {
 readonly #driver:CompilerRecordGrammar;readonly #routes:readonly string[];readonly #register:(r:ReconstructedPackRecord)=>void;readonly #capture:(s:Omit<SourcePartSelector,'sourceId'>,p:CapturedSourceParts)=>void;
 readonly #items=new Map<string,PackItemSourceRecord>();readonly #starterPotions=new Set<string>();readonly #seenSteps=new Set<string>();
 #step:4|5|null=null;#stepText:string[]=[];#stress:number|undefined;#hope:number|undefined;#table:'equipmentItems'|'wheelchairWeapons'|null=null;
 #creationClosed=false;#inventoryActive=false;#equipmentTitle=false;#take:StartingItemGrant[]=[];#potions:string[]=[];#classChoice=false;
 constructor(driver:CompilerRecordGrammar,routes:readonly string[],register:(r:ReconstructedPackRecord)=>void,capture:(s:Omit<SourcePartSelector,'sourceId'>,p:CapturedSourceParts)=>void){this.#driver=driver;this.#routes=routes;this.#register=register;this.#capture=capture;}
 classItems(classId:string,className:string,names:readonly string[],text:string):void {
 if(!this.#routes.includes('classItems'))return;
 for(const raw of names){const id=recordId(this.#driver,'classItems',raw,className,classId);this.#item({id,name:itemName(raw)});this.#capture({recordSet:'classItems',parentIds:[],localId:id},{name:itemName(raw),text});}
 }
 accept(block:NormalizedSourceBlock,equipment:boolean):void {
 if(block.kind==='heading'){this.#acceptHeading(block);return;}
 if(block.kind==='table-header'){this.#table=equipment?this.#matchTable(block.columns):null;return;}
 if(block.kind==='table-row'){this.#row(block.cells);return;}
 this.#acceptContent(block);
 }
 #acceptHeading(block:Extract<NormalizedSourceBlock,{kind:'heading'}>):void {
 this.#table=null;
 if(block.level===2){this.#creationClosed=true;if(this.#step)throw new Error('Incomplete core starting source boundary');}
 this.#heading(block.text);
 }
 #acceptContent(block:NormalizedSourceBlock):void {
 const text=sourceText(block);if(!text||!this.#step)return;this.#stepText.push(text);
 if(this.#step===4)this.#values(text);else this.#equipment(text,block.kind==='list-item');
 }

 #matchTable(columns:readonly string[]): 'equipmentItems'|'wheelchairWeapons'|null {
 for(const key of ['wheelchairWeapons','equipmentItems']as const){if(!this.#routes.includes(key))continue;const route=this.#driver.parser.recordSets.find(r=>r.key===key)!;const labels=route.headers??route.header!.split(/\s+/u);if(labels.length===columns.length&&labels.every((v,i)=>v.toLowerCase()===columns[i].toLowerCase()))return key;}return null;
 }
 #selectedStep(text:string):4|5|null {
 if(this.#creationClosed)return null;
 if(this.#routes.includes('characterCreationStartingValues')&&text===this.#route('characterCreationStartingValues').startMarker)return 4;
 if(this.#routes.includes('characterCreationStartingEquipment')&&text===this.#route('characterCreationStartingEquipment').marker)return 5;return null;
 }
 #heading(text:string):void {
 const end=this.#step===4?this.#route('characterCreationStartingValues').endMarker:this.#route('starterGearItems').endMarker;if(this.#step&&text===end)this.#flushStep();
 const selected=this.#selectedStep(text);
 if(selected){if(this.#seenSteps.has(text))return;this.#seenSteps.add(text);this.#step=selected;this.#stepText=[];return;}
 if(this.#step)this.#stepText.push(text);
 }
 #values(text:string):void {
 const stress=explicitValue(text,/Every PC starts with (\S+) Stress slots\./u,'Stress');const hope=explicitValue(text,/Each PC starts with (\S+) Hope[;.]/u,'Hope');
 if(stress!==undefined){if(this.#stress!==undefined)throw new Error('Ambiguous/conflicting starting Stress');this.#stress=stress;}
 if(hope!==undefined){if(this.#hope!==undefined)throw new Error('Ambiguous/conflicting starting Hope');this.#hope=hope;}
 }
 #equipment(text:string,listed:boolean):void {
 if(text.startsWith(this.#route('characterCreationStartingEquipment').heading!)){this.#equipmentTitle=true;return;}
 if(text.startsWith(this.#route('starterGearItems').startMarker!)){this.#inventoryActive=true;return;}if(!listed||!this.#inventoryActive)return;
 const body=text.slice(2);if(!this.#take.length){this.#takeList(body);return;}
 if(body.startsWith('EITHER ')){this.#potionChoices(body);return;}this.#inventoryInstruction(body);
 }
 #inventoryInstruction(body:string):void {
 if(body.startsWith('One of the class-specific items')){if(this.#classChoice)throw new Error('Duplicate inventory class choice');this.#classChoice=true;return;}
 if(body.startsWith('If applicable, whichever class-specific item')||body.startsWith('Any other GM-approved items'))return;throw new Error('Unsupported unconditional starting inventory clause');
 }
 #route(key:string){return this.#driver.parser.recordSets.find(r=>r.key===key)!;}
 #takeList(text:string):void {
 const clause=text.split(' (')[0];const names=clause.split(/,\s*(?:and\s+)?|\s+and\s+/u);
 for(const raw of names){const grant=gold(raw);if(grant){this.#take.push(grant);continue;}const id=recordId(this.#driver,'starterGearItems',raw);this.#item({id,name:starterDisplay(raw)});this.#take.push({kind:'item',itemId:id,quantity:1});this.#capture({recordSet:'starterGearItems',parentIds:[],localId:id},{name:raw,text:clause});}
 }
 #potionChoices(text:string):void {
 if(this.#potions.length)throw new Error('Duplicate starting potion choices');const choices=text.replace(/^EITHER /u,'').split(/\s+OR\s+/u);if(choices.length!==2)throw new Error('Invalid starting potion alternatives');
 this.#potions=choices.map(v=>recordId(this.#driver,'equipmentItems',v.split(' (')[0].replace(/^(?:a|an) /iu,'')));this.#potions.forEach(id=>this.#starterPotions.add(id));
 }
 #row(cells:readonly string[]):void {
 if(this.#table==='wheelchairWeapons'){const record=wheelchairRecord(cells,this.#driver);this.#register({collection:'weapons',record});this.#capture({recordSet:this.#table,parentIds:[],localId:record.id},{name:record.name,text:cells[6]});return;}
 if(this.#table!=='equipmentItems')return;if(cells.length!==3||!cells[1]||!cells[2])throw new Error('Invalid item table row');
 const id=recordId(this.#driver,'equipmentItems',cells[1]);this.#item({id,name:cells[1],text:cells[2]});this.#capture({recordSet:this.#table,parentIds:[],localId:id},{name:cells[1],text:cells[2]});
 }
 #item(item:PackItemSourceRecord):void {if(!item.id)throw new Error('Empty item identity');const prior=this.#items.get(item.id);if(prior&&JSON.stringify(prior)!==JSON.stringify(item))throw new Error('Conflicting item source definition');this.#items.set(item.id,item);}
 #flushStep():void {
 if(this.#step===4)this.#requireValues();
 if(this.#step===5)this.#requireInventory();
 const step=this.#step!;this.#capture({recordSet:step===4?'characterCreationStartingValues':'characterCreationStartingEquipment',parentIds:[],localId:'rules::step-'+step},{name:'STEP '+step,text:this.#stepText.join(' ')});this.#step=null;
 }
 #requireValues():void {if(this.#stress===undefined||this.#hope===undefined)throw new Error('Missing explicit starting Stress/Hope values');}
 #requireInventory():void {if(!this.#equipmentTitle||!this.#take.length||!this.#potions.length||!this.#classChoice)throw new Error('Incomplete starting inventory');}
 #inventory(classId:string,itemIds:readonly string[]):PackStartingInventorySourceRecord {
 const item=(itemId:string):StartingItemGrant=>{if(!this.#items.has(itemId))throw new Error('Unresolved starting item reference');return{kind:'item',itemId,quantity:1};};
 return{take:this.#take,choices:[{id:'starter-potion',choose:1,options:this.#potions.map(item)},{id:classId+'-class-item',choose:1,options:itemIds.map(item)}]};
 }
 finish(records:readonly ReconstructedPackRecord[],local=false):readonly ReconstructedPackRecord[] {
 if(this.#step)this.#flushStep();if(!local)this.#requireRequestedSteps();const enriched=local?[...records]:records.map(r=>this.#enrichClass(r));
 for(const [id,item]of this.#items)enriched.push({collection:'items',record:this.#starterPotions.has(id)?{...item,starter:true}:item});return enriched;
 }
 facts(sourceId:string):RecordSourceFacts {
 const source=(step:4|5)=>({sourceId,recordSet:step===4?'characterCreationStartingValues':'characterCreationStartingEquipment',parentIds:[],localId:'rules::step-'+step});
 return {startingValues:this.#stress!==undefined&&this.#hope!==undefined?[{source:source(4),values:{startingStressSlots:this.#stress,startingHope:this.#hope}}]:[],
 startingInventory:this.#take.length?[{source:source(5),take:this.#take,potionItemIds:this.#potions,includeClassItemChoice:true}]:[],externalReferences:[],externalDefinitions:[]};
 }
 #requireRequestedSteps():void {for(const [route,step]of [['characterCreationStartingValues','STEP 4'],['characterCreationStartingEquipment','STEP 5']])if(this.#routes.includes(route)&&!this.#seenSteps.has(step==='STEP 4'?this.#route('characterCreationStartingValues').startMarker!:this.#route('characterCreationStartingEquipment').marker!))throw new Error('Missing requested starting source');}
 #enrichClass(entry:ReconstructedPackRecord):ReconstructedPackRecord {
 if(entry.collection!=='classes')return entry;let record=entry.record;
 if(this.#routes.includes('characterCreationStartingValues'))record={...record,startingStressSlots:this.#stress!,startingHope:this.#hope!};
 if(this.#routes.includes('characterCreationStartingEquipment'))record={...record,startingInventory:this.#inventory(record.id,record.classItemChoices??[])};return{collection:'classes',record};
 }
}
