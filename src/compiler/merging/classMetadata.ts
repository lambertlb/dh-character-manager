import type { ClassInventoryMetadataPatch, InterpretedMetadataContext, InterpretedMetadataRecord } from '../contracts/metadata';
import type { PackClassSourceRecord, RecordReconstructionResult } from '../contracts/records';
import type { CompilerRecordGrammar,SourceInterpretationDriver } from '../driver/SourceInterpretationDriver';
import type { ClassPackAdvancementOption, ClassFeatureSubsystemValueCatalog } from '../../app/types';
import { CharacterScalarDefinition } from '../../app/scalars/scalarDefinitions.generated.ts';
import { readModuleProfileBaseValues, readModuleValueCatalog, readModuleSubsystemChoice } from '../../app/enhancements/moduleStructureCodec';
import { closed, array, string } from './metadataValidation';
import { MetadataDisplayBindings } from './metadataBindings';
import { readInventoryData, mergeInventory } from './itemMetadata';

const patterns = [
  /^valueCatalogs\[id=[a-z0-9-]+\]\.values\[sourceOrder=[1-9][0-9]*\]\.label$/u,
  /^advancementOptions\[id=[a-z0-9-]+\]\.(name|text|choice\.input\.label|choice\.options\[id=[a-z0-9-]+\]\.label)$/u,
];
function distinct<T>(values: readonly T[], key: (value: T) => string): void {
  if (new Set(values.map(key)).size !== values.length) throw new Error('Duplicate class progression identity');
}
function classBases(value: unknown) {
  const bases = readModuleProfileBaseValues(value);
  for (const key of Object.keys(bases)) {
    if (CharacterScalarDefinition.fromKey(key).category !== 'class') throw new Error('Invalid class scalar category');
  }
  return bases;
}
function catalog(value: unknown, bound: MetadataDisplayBindings): ClassFeatureSubsystemValueCatalog {
  const raw = closed(value, ['id', 'values']), id = string(raw.id);
  return readModuleValueCatalog({ id, values: array(raw.values).map((value, index) => ({
    ...closed(value, ['value']), label: bound.text('valueCatalogs[id=' + id + '].values[sourceOrder=' + (index + 1) + '].label'),
  })) });
}
function worksheetText(row: InterpretedMetadataContext, id: string, tier: number,
  reconstruction: RecordReconstructionResult, driver: CompilerRecordGrammar|SourceInterpretationDriver): void {
  const binding = row.sourceBindings.find(b => b.destination === 'advancementOptions[id=' + id + '].text');
  const source = binding?.source;
  if (!source || !validSheetSource(driver,source.sourceId)
    || source.recordSet !== 'classGuides.classAdvancement' || source.part !== 'text') throw new Error('Invalid class worksheet source');
  if (!reconstruction.requestedRoutes.includes(source.recordSet) || source.localId !== id
    || JSON.stringify(source.parentIds) !== JSON.stringify([row.recordId, 'tier:' + tier])) throw new Error('Wrong class/tier worksheet owner');
}
function advancement(value: unknown, row: InterpretedMetadataContext, bound: MetadataDisplayBindings,
  reconstruction: RecordReconstructionResult, driver: CompilerRecordGrammar|SourceInterpretationDriver): ClassPackAdvancementOption {
  const raw = closed(value, ['id', 'tier', 'maxSelections', 'choice']), id = string(raw.id);
  if (raw.maxSelections !== 1 || ![2, 3, 4].includes(Number(raw.tier)) || typeof raw.tier !== 'number') throw new Error('Invalid class advancement tier/maximum');
  const tier = raw.tier as 2 | 3 | 4, prefix = 'advancementOptions[id=' + id + ']';
  worksheetText(row, id, tier, reconstruction, driver);
  const choice = closed(raw.choice, ['input', 'options']);
  const input = closed(choice.input, ['kind', 'required']);
  return { id, tier, maxSelections: 1, name: bound.text(prefix + '.name'), text: bound.text(prefix + '.text'),
    choice: readModuleSubsystemChoice({ input: { ...input, label: bound.text(prefix + '.choice.input.label') },
      options: array(choice.options).map(value => {
        const option = closed(value, ['id', 'resolution']);
        return { ...option, label: bound.text(prefix + '.choice.options[id=' + string(option.id) + '].label') };
      }) }) };
}
function progressionReferences(data: ClassInventoryMetadataPatch): void {
  const catalogs = data.valueCatalogs ?? [], options = data.advancementOptions ?? [];
  if (!catalogs.length || !options.length) throw new Error('Empty class progression');
  distinct(catalogs, c => c.id); distinct(options, o => o.id); distinct(options, o => String(o.tier));
  for (const option of options) for (const choice of option.choice.options) validateProgressionChoice(choice.resolution, data);
}
function progressionBase(target: string, data: ClassInventoryMetadataPatch): number {
  const definition = CharacterScalarDefinition.fromKey(target);
  if (!definition.isSingleton() || definition.category !== 'class') throw new Error('Invalid class progression target');
  const base = Object.entries(data.baseValues ?? {}).find(([key]) => key === definition.key)?.[1];
  if (base === undefined) throw new Error('Missing class scalar base support');
  return base;
}
function validateProgressionChoice(resolution: ClassPackAdvancementOption['choice']['options'][number]['resolution'], data: ClassInventoryMetadataPatch): void {
  if (resolution.direction !== 1) throw new Error('Unsupported class progression direction');
  const base = progressionBase(resolution.target, data);
  const catalog = data.valueCatalogs?.find(c => c.id === resolution.catalogId);
  if (!catalog?.values.some(v => v.value === base)) throw new Error('Missing class catalog support');
}

export function readClassData(value: unknown, row: InterpretedMetadataContext, r: RecordReconstructionResult,
  driver: CompilerRecordGrammar|SourceInterpretationDriver): ClassInventoryMetadataPatch {
  const raw = closed(value, ['startingInventory'], ['baseValues', 'valueCatalogs', 'advancementOptions']);
  const inventory = { startingInventory: readInventoryData({ startingInventory: raw.startingInventory }) };
  const bindings = row.sourceBindings.filter(b => !b.destination.startsWith('startingInventory.'));
  for (const binding of bindings) {
    if (binding.source && !/^advancementOptions\[id=[a-z0-9-]+\]\.text$/u.test(binding.destination)) throw new Error('Class display requires exact reviewed literal');
  }
  const bound = new MetadataDisplayBindings({ ...row, sourceBindings: bindings }, r, driver, patterns);
  if (Object.keys(raw).length === 1) { bound.finish(); return inventory; }
  if (row.recordSet !== 'classes'||('sources' in driver&&row.sourceId !== driver.parser.rulesSourceId)) throw new Error('Invalid class progression source owner');
  closed(raw, ['startingInventory', 'baseValues', 'valueCatalogs', 'advancementOptions']);
  const data = { ...inventory, baseValues: classBases(raw.baseValues), valueCatalogs: array(raw.valueCatalogs).map(value => catalog(value, bound)),
    advancementOptions: array(raw.advancementOptions).map(value => advancement(value, row, bound, r, driver)) };
  progressionReferences(data); bound.finish(); return data;
}
function isClassRow(row:InterpretedMetadataRecord):row is Extract<InterpretedMetadataRecord,{target:{collection:'classes'}}>{return row.target.collection==='classes';}
export function mergeClass(row: InterpretedMetadataRecord,
  cls: PackClassSourceRecord, r: RecordReconstructionResult): PackClassSourceRecord {
  if(!isClassRow(row))throw new Error('Invalid class patch family');
  const inventoryRow = { ...row, sourceBindings: row.sourceBindings.filter(b => b.destination.startsWith('startingInventory.')) };
  const merged = mergeInventory(inventoryRow, cls, r), data = row.data;
  for (const key of ['baseValues', 'valueCatalogs', 'advancementOptions'] as const) {
    if (data[key] !== undefined && cls[key] !== undefined) throw new Error('Class progression already claimed');
  }
  return { ...merged, ...(data.baseValues === undefined ? {} : { baseValues: data.baseValues }),
    ...(data.valueCatalogs === undefined ? {} : { valueCatalogs: data.valueCatalogs }),
    ...(data.advancementOptions === undefined ? {} : { advancementOptions: data.advancementOptions }) };
}

function validSheetSource(driver:CompilerRecordGrammar|SourceInterpretationDriver,id:string):boolean {return !('sources' in driver)||driver.sources.some(s=>s.id===id&&s.role==='characterSheets');}
