import { sha256Hex } from '../normalization/sourceDigest';
import type {InterpretedMetadataRecord,AdvancementMetadataPatch} from '../contracts/metadata';
import type {PackAdvancementSourceRecord,PackAdvancementTierSourceRecord,PackAdvancementOptionSourceRecord,PackAdvancementOptionKind} from '../contracts/records';
import {closed} from './metadataValidation';
const reviewedTierCaptionFingerprints = ["01260905bd55ff9949c7d6b20e3eb8450b0b3bffdb2a8e76c9dea09d0f707b08","155d69c81715c74152642435b1c209edd602e12573f7376071213bb3599de6c3"];
const kinds:readonly PackAdvancementOptionKind[]=['trait-bonus','hit-point-slot','stress-slot','experience-bonus','domain-card','evasion-bonus','subclass-upgrade','proficiency-increase','multiclass','level-update-and-domain-card'];
export function readAdvancementData(value:unknown,collection:string):AdvancementMetadataPatch {
 if(collection==='advancement.tiers'){const d=closed(value,['choice']),choice=closed(d.choice,['chooseCount','allowPreviousTierOptions']);if(choice.chooseCount!==2||typeof choice.allowPreviousTierOptions!=='boolean')throw new Error('Invalid tier choice');return {choice:{chooseCount:2,allowPreviousTierOptions:choice.allowPreviousTierOptions}};}
 const d=closed(value,['kind'],['maxCardLevel']);if(!kinds.some(k=>k===d.kind))throw new Error('Unsupported advancement kind');
 if(d.maxCardLevel!==undefined&&(typeof d.maxCardLevel!=='number'||![4,7].includes(d.maxCardLevel)))throw new Error('Invalid advancement card cap');
 return {kind:d.kind as PackAdvancementOptionKind,...(d.maxCardLevel===undefined?{}:{maxCardLevel:d.maxCardLevel as number})};
}
function same(a:unknown,b:unknown):boolean{return JSON.stringify(a)===JSON.stringify(b);}
function assertTierPatch(tier:PackAdvancementTierSourceRecord,patch:{readonly chooseCount:number;readonly allowPreviousTierOptions:boolean}):void {for(const key of ['chooseCount','allowPreviousTierOptions'] as const)if(tier.choice[key]!==undefined&&tier.choice[key]!==patch[key])throw new Error('Tier choice conflict');}
function tierChoice(row:InterpretedMetadataRecord,tier:PackAdvancementTierSourceRecord):PackAdvancementTierSourceRecord {
 if(row.target.parentIds.length||row.sourceBindings.length)throw new Error('Invalid tier containment/bindings');
 const encodedCaption = new TextEncoder().encode(JSON.stringify(['advancement-caption', tier.choice.caption]));
 const fingerprint = sha256Hex(encodedCaption);
 const index = reviewedTierCaptionFingerprints.indexOf(fingerprint);
 const patch = row.data.choice;
 if(index<0||!patch||patch.chooseCount!==2||patch.allowPreviousTierOptions!==(index===1))throw new Error('Tier caption/choice conflict');
 assertTierPatch(tier,patch);return {...tier,choice:{...tier.choice,...patch}};
}
function optionPatch(row:InterpretedMetadataRecord,tier:PackAdvancementTierSourceRecord,option:PackAdvancementOptionSourceRecord):PackAdvancementOptionSourceRecord {
 if(row.sourceBindings.length||row.data.kind!==option.id)throw new Error('Advancement kind/identity conflict');
 const cap=option.id==='domain-card'?({2:4,3:7} as Readonly<Record<number,number>>)[tier.tier]:undefined;
 if(row.data.maxCardLevel!==cap)throw new Error('Misrouted advancement card cap');
 const patch={kind:row.data.kind as PackAdvancementOptionKind,...(cap===undefined?{}:{maxCardLevel:cap})};
 for(const key of ['kind','maxCardLevel'] as const)if(option[key]!==undefined&&!same(option[key],patch[key]))throw new Error('Existing advancement conflict');return {...option,...patch};
}
function optionTier(row:InterpretedMetadataRecord,tier:PackAdvancementTierSourceRecord):PackAdvancementTierSourceRecord {
 if(row.target.parentIds.length!==1)throw new Error('Invalid advancement option containment');const matches=tier.choice.options.filter(o=>o.id===row.target.localId);if(matches.length!==1)throw new Error('Missing/ambiguous advancement option');return {...tier,choice:{...tier.choice,options:tier.choice.options.map(o=>o.id===row.target.localId?optionPatch(row,tier,o):o)}};
}
export function mergeAdvancement(row:InterpretedMetadataRecord,source:PackAdvancementSourceRecord|undefined):PackAdvancementSourceRecord|undefined {
 if(!row.target.collection.startsWith('advancement.'))return undefined;if(!source)throw new Error('Missing source advancement');
 const id=row.target.collection==='advancement.tiers'?row.target.localId:row.target.parentIds[0];const matches=source.tiers.filter(t=>'tier:'+t.tier===id);if(matches.length!==1)throw new Error('Missing/ambiguous advancement tier');
 return {tiers:source.tiers.map(tier=>'tier:'+tier.tier!==id?tier:row.target.collection==='advancement.tiers'?tierChoice(row,tier):optionTier(row,tier))};
}
