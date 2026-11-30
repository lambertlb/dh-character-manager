import type { WeaponAttackTrait,WeaponDamage,CharacterTraitId } from '../../app/types';
import type { PackFeatureRecord,PackWeaponRecord,PackArmorRecord } from '../contracts/records';
import type { CompilerRecordGrammar } from '../driver/SourceInterpretationDriver';
import { recordId } from './recordIdentity';
const traits:readonly string[]=['agility','strength','finesse','instinct','presence','knowledge'];
const damageTypes:Readonly<Record<string,WeaponDamage['type']>>={phy:'physical',mag:'magic','phy or mag':'physical-or-magic','phy/mag':'physical-or-magic'};
export function attackTrait(text:string):WeaponAttackTrait {
  const value=text.toLowerCase(); if (value==='spellcast') return {kind:'spellcast'};
  if (!traits.includes(value)) throw new Error(`Invalid weapon trait: ${text}`);
  return {kind:'fixed',traitId:value as CharacterTraitId};
}
export function damage(text:string):WeaponDamage {
  const match=/^(d\d+(?:\s*\+\s*d\d+)*)([+-]\d+)? (phy or mag|phy\/mag|phy|mag)$/u.exec(text);
  if (!match) throw new Error(`Invalid weapon damage: ${text}`);
  const dice=match[1].split(/\s*\+\s*/u);
  if (dice.some(die=>!['d4','d6','d8','d10','d12','d20'].includes(die))) throw new Error('Invalid weapon damage die');
  return {terms:dice.map(die=>({die,dicePerProficiency:1})),modifier:Number(match[2] ?? 0),type:damageTypes[match[3]]};
}
export function equipmentFeatures(text:string):PackFeatureRecord[] {
  if (text==='-') return [];
  const colon=text.indexOf(':'); if (colon<1) throw new Error('Missing named equipment feature');
  return [{name:text.slice(0,colon).trim(),text:text.slice(colon+1).trim()}];
}
function requireTier(tier:number):void { if (![1,2,3,4].includes(tier)) throw new Error('Missing/invalid equipment tier'); }
export function weaponRecord(cells:readonly string[],tier:number,slot:'primary'|'secondary'|null,driver:CompilerRecordGrammar,route='weapons'):PackWeaponRecord {
  requireTier(tier); if (cells.length!==6 || !slot) throw new Error('Invalid weapon context/row');
  const [name,trait,range,rawDamage,burden,feature]=cells;
  if (!['Melee','Very Close','Close','Far','Very Far'].includes(range) || !['One-Handed','Two-Handed'].includes(burden)) throw new Error('Invalid weapon range/burden');
  return {id:recordId(driver,route,name),name,slot,tier,attackTrait:attackTrait(trait),range:range.toLowerCase(),burden:burden.toLowerCase(),damage:damage(rawDamage),features:equipmentFeatures(feature)};
}
export function armorRecord(cells:readonly string[],tier:number,driver:CompilerRecordGrammar):PackArmorRecord {
  requireTier(tier); if (cells.length!==4) throw new Error('Invalid armor row');
  const [name,thresholds,score,feature]=cells;const values=/^(\d+)\s*\/\s*(\d+)$/u.exec(thresholds);const armorScore=Number(score);
  if (!values || !/^\d+$/u.test(score)) throw new Error('Invalid armor thresholds/score');
  return {id:recordId(driver,'armors',name),name,tier,baseThresholds:{minor:0,major:Number(values[1]),severe:Number(values[2])},armorScore,armorSlots:armorScore,features:equipmentFeatures(feature)};
}

export function wheelchairRecord(cells:readonly string[],driver:CompilerRecordGrammar):PackWeaponRecord {
 if(cells.length!==7||!/^[1-4]$/u.test(cells[1]))throw new Error('Invalid wheelchair row/tier');
 return {...weaponRecord([cells[0],...cells.slice(2)],Number(cells[1]),'primary',driver,'wheelchairWeapons'),doesNotOccupyWeaponSlot:true};
}
