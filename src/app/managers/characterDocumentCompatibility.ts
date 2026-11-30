import {CharacterScalarDefinition} from '../scalars/scalarDefinitions.generated.ts';
import {isRecord} from './BaseManager';
const addedRollKeys=[CharacterScalarDefinition.COMBAT_ACTION_ROLL.key,CharacterScalarDefinition.COMBAT_REACTION_ROLL.key] as const;
function fillProfile(value:unknown):void {if(!isRecord(value)||!isRecord(value.baseValues))return;for(const key of addedRollKeys)if(!Object.hasOwn(value.baseValues,key))value.baseValues[key]=0;}
/** File/cache ingestion only. Validation and internal writes remain exact. */
export function normalizeAddedRollBases(value:unknown):unknown {
 if(!isRecord(value)||value.schemaVersion!==1||!isRecord(value.runtime)||!Array.isArray(value.runtime.profiles))return value;
 const copy=structuredClone(value);if(!isRecord(copy.runtime)||!Array.isArray(copy.runtime.profiles))return copy;
 for(const profile of copy.runtime.profiles)fillProfile(profile);
 return copy;
}
