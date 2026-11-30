import type {StartingItemGrant} from '../../app/types';
import type {PackItemSourceRecord,PackClassSourceRecord,PackStartingInventorySourceRecord,RecordReconstructionResult} from '../contracts/records';
import type {InterpretedMetadataRecord,InterpretedSourceBinding,ItemMetadataPatch} from '../contracts/metadata';
import {closed,string,strings,array} from './metadataValidation';
import {boundText,readReviewedLiteral} from './metadataBindings';
const itemTypes:readonly NonNullable<PackItemSourceRecord['itemType']>[]=['consumable','loot','class-item','starter-gear','spellcasting-focus'];
function positive(value:unknown):number {if(typeof value!=='number'||!Number.isSafeInteger(value)||value<1)throw new Error('Invalid positive item/inventory integer');return value;}
function boolean(value:unknown):boolean {if(typeof value!=='boolean')throw new Error('Invalid item boolean');return value;}
export function readItemData(value:unknown):ItemMetadataPatch {
 const data=closed(value,[],['itemType','classIds','starter','carriesSpells','maxStack']);if(!Object.keys(data).length)throw new Error('Empty item metadata');
 const out:ItemMetadataPatch={};
 return {...out,...itemClassification(data)};
}
function itemClassification(data:Record<string,unknown>):ItemMetadataPatch {
 const out:{-readonly[K in keyof ItemMetadataPatch]:ItemMetadataPatch[K]}={};
 if(data.itemType!==undefined){if(!itemTypes.some(type=>type===data.itemType))throw new Error('Invalid item type');out.itemType=data.itemType as PackItemSourceRecord['itemType'];}
 if(data.classIds!==undefined)out.classIds=strings(data.classIds);if(data.starter!==undefined)out.starter=boolean(data.starter);if(data.carriesSpells!==undefined)out.carriesSpells=boolean(data.carriesSpells);if(data.maxStack!==undefined)out.maxStack=positive(data.maxStack);return out;
}
function grant(value:unknown):StartingItemGrant {
 const g=closed(value,['kind'],['itemId','quantity','handfuls']);
 if(g.kind==='gold'){closed(value,['kind','handfuls']);return{kind:'gold',handfuls:positive(g.handfuls)};}
 if(g.kind!=='item')throw new Error('Invalid inventory grant kind');closed(value,['kind','itemId','quantity']);return{kind:'item',itemId:string(g.itemId),quantity:positive(g.quantity)};
}
export function readInventoryData(value:unknown):PackStartingInventorySourceRecord {
 const data=closed(value,['startingInventory']);const inv=closed(data.startingInventory,['take','choices']);
 return {take:array(inv.take).map(grant),choices:array(inv.choices).map(value=>{const c=closed(value,['id','choose','options']);return{id:string(c.id),choose:positive(c.choose),options:array(c.options).map(grant)};})};
}
function same(a:unknown,b:unknown):boolean {return JSON.stringify(a)===JSON.stringify(b);}
function sourceClassIds(id:string,r:RecordReconstructionResult):string[] {
 const focus=r.records.find(e=>e.collection==='items'&&e.record.id===id&&id.endsWith('-spellcasting-focus'));if(focus?.collection==='items'){const ids=focus.record.classIds??[];if(ids.length!==1||id!==ids[0]+'-spellcasting-focus'||!r.records.some(e=>e.collection==='classes'&&e.record.id===ids[0]))throw new Error('Invalid focus class association');return [...ids];}
 return r.records.filter(e=>e.collection==='classes'&&e.record.classItemChoices?.includes(id)).map(e=>e.record.id).sort();}
function assertFocusPatch(row:InterpretedMetadataRecord):void {
 const d=row.data;if(d.classIds?.length!==1)throw new Error('Incomplete focus class association');
 if(row.sourceBindings.map(b=>b.destination).sort().join('|')!=='name|text')throw new Error('Incomplete focus name/description bindings');
 if(d.itemType!=='spellcasting-focus'||d.starter!==true||d.carriesSpells!==true||d.maxStack!==undefined||d.enhancements!==undefined)throw new Error('Incomplete/unsupported focus metadata');
}
function assertItemPatch(row:InterpretedMetadataRecord,r:RecordReconstructionResult):void {
 if(row.recordSet==='spellcastingFocusItems')assertFocusPatch(row);
 if(row.data.runtimeActions!==undefined&&row.data.itemType!=='consumable')throw new Error('Item actions require consumable classification');
 const allowed:Readonly<Record<string,readonly string[]>>={classItems:['class-item'],starterGearItems:['starter-gear'],equipmentItems:['loot','consumable'],spellcastingFocusItems:['spellcasting-focus']};
 if(row.data.itemType!==undefined&&!allowed[row.recordSet]?.includes(row.data.itemType))throw new Error('Item type/source route conflict');
 if(row.data.classIds!==undefined&&!same([...row.data.classIds].sort(),sourceClassIds(row.recordId,r)))throw new Error('Item class association conflict');
}
function itemDescription(row:InterpretedMetadataRecord,b:InterpretedSourceBinding,_item:PackItemSourceRecord,r:RecordReconstructionResult):string {return readReviewedLiteral(b,row,r);}
function assertExistingPatch(item:PackItemSourceRecord,patch:InterpretedMetadataRecord['data']):void {
 for(const [key,value]of Object.entries(patch)){const prior=item[key as keyof PackItemSourceRecord];if(prior!==undefined&&!same(prior,value))throw new Error('Item metadata conflict');}
}
function boundItemDescription(row:InterpretedMetadataRecord,item:PackItemSourceRecord,r:RecordReconstructionResult):string|undefined {
 const bindings=row.sourceBindings.filter(b=>b.destination==='text');if(bindings.length>1)throw new Error('Duplicate item text binding');
 if(!bindings[0])return item.text;
 if(bindings[0].source){const proposed=boundText(bindings[0],r);if(row.recordSet!=='equipmentItems'||item.text!==proposed)throw new Error('Source item text is protected');return proposed;}
 const proposed=itemDescription(row,bindings[0],item,r);if(item.text!==undefined&&item.text!==proposed)throw new Error('Item description conflict');return proposed;
}
function assertItemName(row:InterpretedMetadataRecord,item:PackItemSourceRecord,r:RecordReconstructionResult):void {
 const names=row.sourceBindings.filter(b=>b.destination==='name');if(!names.length)return;
 if(row.recordSet!=='spellcastingFocusItems'||names.length!==1||!names[0].source||names[0].source.part!=='name'||boundText(names[0],r)!==item.name)throw new Error('Invalid focus source name assertion');
}
function assertItemEffectCollisions(row:InterpretedMetadataRecord,item:PackItemSourceRecord):void {
 if(row.data.enhancements!==undefined&&item.enhancements!==undefined)throw new Error('Item enhancement collision');
 if(row.data.runtimeActions!==undefined&&item.runtimeActions!==undefined)throw new Error('Item action collision');
}
function itemEffects(row:Extract<InterpretedMetadataRecord,{target:{collection:'items'}}> ,item:PackItemSourceRecord,r:RecordReconstructionResult):Pick<PackItemSourceRecord,'enhancements'|'runtimeActions'> {
 assertItemName(row,item,r);
 const other=row.sourceBindings.filter(b=>b.destination!=='text'&&b.destination!=='name');
 if(!row.data.enhancements&&!row.data.runtimeActions){if(other.length)throw new Error('Unsupported item binding');return{};}
 assertItemEffectCollisions(row,item);
 return{...(row.data.enhancements===undefined?{}:{enhancements:row.data.enhancements}),...(row.data.runtimeActions===undefined?{}:{runtimeActions:row.data.runtimeActions})};
}
function isItemRow(row:InterpretedMetadataRecord):row is Extract<InterpretedMetadataRecord,{target:{collection:'items'}}>{return row.target.collection==='items';}
export function mergeItem(row:InterpretedMetadataRecord,item:PackItemSourceRecord,r:RecordReconstructionResult):PackItemSourceRecord {
 if(!isItemRow(row))throw new Error('Invalid item metadata family');
 assertItemPatch(row,r);const {enhancements:_,runtimeActions:__,...patch}=row.data;if(patch.startingInventory!==undefined)throw new Error('Invalid item inventory field');assertExistingPatch(item,patch);
 const text=boundItemDescription(row,item,r);return {...item,...patch,...(text===undefined?{}:{text}),...itemEffects(row,item,r)};
}
function stripLabels(inv:PackStartingInventorySourceRecord):PackStartingInventorySourceRecord {return{take:inv.take,choices:inv.choices.map(({label:_,...choice})=>choice)};}
function inventoryReferences(inv:PackStartingInventorySourceRecord,r:RecordReconstructionResult):void {
 for(const grant of [...inv.take,...inv.choices.flatMap(c=>c.options)])if(grant.kind==='item'&&!r.records.some(e=>e.collection==='items'&&e.record.id===grant.itemId))throw new Error('Missing inventory item reference');
}
export function mergeInventory(row:InterpretedMetadataRecord,cls:PackClassSourceRecord,r:RecordReconstructionResult):PackClassSourceRecord {
 const inv=cls.startingInventory;const patch=row.data.startingInventory;if(!inv||!patch||!same(stripLabels(inv),patch))throw new Error('Starting inventory structure conflict');inventoryReferences(inv,r);
 const labels=new Map<string,string>();for(const b of row.sourceBindings){const m=/^startingInventory\.choices\[id=([^\]]+)\]\.label$/u.exec(b.destination);if(!m||labels.has(m[1])||!inv.choices.some(c=>c.id===m[1]))throw new Error('Invalid inventory label target');labels.set(m[1],readReviewedLiteral(b,row,r));}
 const choices=inv.choices.map(c=>{const label=labels.get(c.id);if(c.label!==undefined&&label!==undefined&&c.label!==label)throw new Error('Inventory label conflict');return label===undefined?c:{...c,label};});return{...cls,startingInventory:{...inv,choices}};
}
