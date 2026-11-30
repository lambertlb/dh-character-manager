import type { FeatureEquipmentMetadataPatch, InterpretedMetadataContext, InterpretedMetadataRecord } from '../contracts/metadata';
import type { RecordReconstructionResult, ReconstructedPackRecord, PackWeaponRecord } from '../contracts/records';
import type { CompilerRecordGrammar,SourceInterpretationDriver } from '../driver/SourceInterpretationDriver';
import { readWeaponAttackTrait, readWeaponDamage, readEquipmentGrant } from '../../app/readModelParsing';
import { closed, array, string } from './metadataValidation';
import { MetadataDisplayBindings } from './metadataBindings';
import { interpretedSourceOwner } from './metadataOwner';
import { sourcePartKey } from '../reconstruction/recordIdentity';
import { readBoundEnhancementTemplate } from './featureMetadata';

type EquipmentDefinition = NonNullable<FeatureEquipmentMetadataPatch['equipmentDefinition']>;
const patterns = [
  /^equipmentDefinition\.weapon\.name$/u,
  /^equipmentDefinition\.weapon\.features\[sourceOrder=[1-9][0-9]*\]\.(name|text)$/u,
  /^equipmentDefinition\.weapon\.enhancements\[id=[a-z0-9-]+\]\.(name|sourceText)$/u,
];
function validateBindings(row: InterpretedMetadataContext, r: RecordReconstructionResult, driver: CompilerRecordGrammar|SourceInterpretationDriver): void {
  if (row.recordSet !== 'classes.features'||('sources' in driver&&row.sourceId !== driver.parser.rulesSourceId)) throw new Error('Invalid feature equipment source');
  const source = interpretedSourceOwner(row, r, driver);
  for (const binding of row.sourceBindings) {
    if (!binding.source || sourcePartKey(binding.source) !== sourcePartKey(source)) throw new Error('Wrong feature equipment binding owner');
  }
}
function attackTrait(value: unknown) {
  const raw = closed(value, ['kind'], ['traitId']);
  if (raw.kind === 'fixed') closed(raw, ['kind', 'traitId']); else closed(raw, ['kind']);
  const parsed = readWeaponAttackTrait(raw);
  if (!parsed) throw new Error('Invalid feature weapon trait');
  return parsed;
}
function damage(value: unknown) {
  const raw = closed(value, ['terms', 'modifier', 'type']);
  for (const term of array(raw.terms)) closed(term, ['die', 'dicePerProficiency']);
  const parsed = readWeaponDamage(raw);
  if (!parsed) throw new Error('Invalid feature weapon damage');
  return parsed;
}
function weapon(value: unknown, bound: MetadataDisplayBindings): PackWeaponRecord {
  const raw = closed(value, ['id', 'slot', 'attackTrait', 'range', 'damage', 'features', 'enhancements']);
  if (raw.slot !== 'primary' || !['melee', 'very close', 'close', 'far', 'very far'].includes(string(raw.range))) throw new Error('Invalid feature weapon slot/range');
  const prefix = 'equipmentDefinition.weapon';
  const enhancements = array(raw.enhancements).map(value => readBoundEnhancementTemplate(value, bound, prefix + '.enhancements'));
  if (new Set(enhancements.map(e => e.id)).size !== enhancements.length) throw new Error('Duplicate feature weapon enhancement');
  return { id: string(raw.id), slot: 'primary', attackTrait: attackTrait(raw.attackTrait), range: string(raw.range), damage: damage(raw.damage),
    name: bound.text(prefix + '.name'), enhancements,
    features: array(raw.features).map((value, index) => {
      closed(value, []);
      const path = prefix + '.features[sourceOrder=' + (index + 1) + ']';
      return { name: bound.text(path + '.name'), text: bound.text(path + '.text') };
    }) };
}
function equipmentGrant(value: unknown, weaponId: string): EquipmentDefinition['equipmentGrant'] {
  const raw = closed(value, ['id', 'kind', 'equipmentId', 'condition', 'effectiveSlot']);
  closed(raw.condition, ['kind']);
  const grants = readEquipmentGrant(raw);
  if (grants.length !== 1 || grants[0].equipmentId !== weaponId) throw new Error('Invalid feature equipment grant/reference');
  return grants[0];
}
export function readFeatureEquipmentData(value: unknown, row: InterpretedMetadataContext, r: RecordReconstructionResult,
  driver: CompilerRecordGrammar|SourceInterpretationDriver): FeatureEquipmentMetadataPatch {
  const raw = closed(value, ['equipmentDefinition']), definition = closed(raw.equipmentDefinition, ['weapon', 'equipmentGrant']);
  validateBindings(row, r, driver);
  const bound = new MetadataDisplayBindings(row, r, driver, patterns), parsedWeapon = weapon(definition.weapon, bound);
  const grant = equipmentGrant(definition.equipmentGrant, parsedWeapon.id);
  bound.finish(); return { equipmentDefinition: { weapon: parsedWeapon, equipmentGrant: grant } };
}
export function mergeFeatureEquipment(row: InterpretedMetadataRecord, records: ReconstructedPackRecord[]): boolean {
  if (row.target.collection !== 'classFeatures' || row.data.equipmentDefinition === undefined) return false;
  const definition = row.data.equipmentDefinition;
  const matches = records.filter(entry => entry.collection === 'classFeatures' && entry.record.id === row.target.localId);
  if (matches.length !== 1 || matches[0].collection !== 'classFeatures') throw new Error('Missing/ambiguous equipment feature target');
  const entry = matches[0];
  if (entry.record.equipmentGrants !== undefined || records.some(entry => entry.collection === 'weapons' && entry.record.id === definition.weapon.id)) throw new Error('Feature equipment collision/claimed grant');
  records[records.indexOf(entry)] = { collection: 'classFeatures', record: { ...entry.record, equipmentGrants: [definition.equipmentGrant] } };
  records.push({ collection: 'weapons', record: definition.weapon });
  return true;
}
