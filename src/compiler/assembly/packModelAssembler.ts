import type { CompilerFormatDriver, SourceInterpretationDriver } from '../driver/SourceInterpretationDriver';
import type { PackModelAssembler, PackModelAssemblyInput, PackModel, PackModelMeta, SourcePackModelAssemblyInput, SourcePackModelAssembler } from '../contracts/model';
import type { RecordReconstructionResult } from '../contracts/records';
import type { SourceBindingSelector } from '../contracts/source';
import type { SheetConditionalCarrierFact } from '../contracts/sheets';
import { completeClass, completeClassFeature, completeCard, completeItem, completeSubclass, completeExternal, completeAdvancement } from './packModelCompleteness';
import { validateModelReferences } from './packModelReferences';
import { boundText } from '../merging/metadataBindings';
import {sourcePartKey} from '../reconstruction/recordIdentity.ts';
import { readStanceFlowStateCardId } from '../reconstruction/stanceReference';

function freezePrivate<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach((child) => freezePrivate(child));
    Object.freeze(value);
  }
  return value;
}
function requireMetaString(value: string, label: string): void {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`Missing meta ${label}`);
}
function validateMeta(meta: PackModelMeta): void {
  requireMetaString(meta.id, 'id'); requireMetaString(meta.name, 'name'); requireMetaString(meta.version, 'version');
  requireMetaString(meta.compatibility.minAppVersion, 'minAppVersion');
  if (typeof meta.description !== 'string') throw new Error('Missing meta description');
}
function validateScope(reconstruction: RecordReconstructionResult, expected: ReadonlySet<string>): void {
  const actual = new Set(reconstruction.requestedRoutes);
  if (actual.size !== reconstruction.requestedRoutes.length) throw new Error('Duplicate requested route');
  if (actual.size !== expected.size) throw new Error('Incomplete requested route scope');
  for (const route of actual) if (!expected.has(route)) throw new Error(`Unknown requested route: ${route}`);
}
function rootRecords(input: RecordReconstructionResult, meta: PackModelMeta): PackModel {
  const rows = input.records;
  return { meta,
    traits: rows.flatMap((row) => row.collection === 'traits' ? [row.record] : []),
    classes: rows.flatMap((row) => row.collection === 'classes' ? [completeClass(row.record)] : []),
    classFeatures: rows.flatMap((row) => row.collection === 'classFeatures' ? [completeClassFeature(row.record)] : []),
    subclasses: rows.flatMap((row) => row.collection === 'subclasses' ? [completeSubclass(row.record)] : []),
    externalRulesSections: rows.flatMap((row) => {
      if (row.collection !== 'externalRulesSections') return [];
      const section = completeExternal(row.record);
      if (section.kind !== 'rulesReference' || !section.stances) return [section];
      const flowStateCardId = readStanceFlowStateCardId(section.sourceLink.sourceId, rows);
      return [flowStateCardId ? { ...section, flowStateCardId } : section];
    }),
    ancestries: rows.flatMap((row) => row.collection === 'ancestries' ? [row.record] : []),
    communities: rows.flatMap((row) => row.collection === 'communities' ? [row.record] : []),
    domains: rows.flatMap((row) => row.collection === 'domains' ? [row.record] : []),
    cards: rows.flatMap((row) => row.collection === 'cards' ? [completeCard(row.record)] : []),
    weapons: rows.flatMap((row) => row.collection === 'weapons' ? [row.record] : []),
    armors: rows.flatMap((row) => row.collection === 'armors' ? [row.record] : []),
    conditions: rows.flatMap((row) => row.collection === 'conditions' ? [row.record] : []),
    items: rows.flatMap((row) => row.collection === 'items' ? [completeItem(row.record)] : []),
    transformations: rows.flatMap((row) => row.collection === 'transformations' ? [row.record] : []),
    advancement: completeAdvancement(input.advancement),
  };
}
function validateCarrierSelector(selector: SourceBindingSelector, driver: SourceInterpretationDriver): void {
  if (selector.sourceId !== driver.parser.rulesSourceId || selector.recordSet !== 'characterCreationStartingEquipment') {
    throw new Error('Wrong carrier condition source');
  }
  if (selector.localId !== 'rules::step-5' || selector.parentIds.length || selector.part !== 'text') {
    throw new Error('Wrong carrier condition owner');
  }
}
function carrierText(fact: SheetConditionalCarrierFact, input: PackModelAssemblyInput, driver: SourceInterpretationDriver): string {
  if (fact.selection !== 'playerChoice' || fact.disposition !== 'manual') throw new Error('Invalid manual carrier disposition');
  validateCarrierSelector(fact.conditionSource, driver);
  const text = boundText({ destination: 'startingInventory.guidance', source: fact.conditionSource }, input.reconstruction);
  if (text !== fact.text || !text.trim()) throw new Error('Manual carrier source text conflict');
  return text;
}
function checkCarrierOwner(fact: SheetConditionalCarrierFact, model: PackModel, input: PackModelAssemblyInput): void {
  const owners = model.classes.filter((owner) => owner.id === fact.classId);
  const items = model.items.filter((item) => item.id === fact.itemId);
  if (owners.length !== 1 || items.length !== 1) throw new Error('Missing/ambiguous carrier owner');
  const item = items[0];
  if (item.itemType !== 'spellcasting-focus' || item.carriesSpells !== true) throw new Error('Invalid carrier focus item');
  if (!item.classIds?.includes(fact.classId)) throw new Error('Foreign carrier class item');
  const guide = input.sheetFacts.classGuides.filter((entry) => entry.classId === fact.classId);
  if (guide.length !== 1 || guide[0].span.sourceId !== fact.span.sourceId) throw new Error('Foreign carrier sheet owner');
}
function requireCarrierCoverage(model: PackModel, input: PackModelAssemblyInput): void {
  for (const item of model.items) {
    if (item.itemType !== 'spellcasting-focus' || item.carriesSpells !== true) continue;
    if (!input.sheetFacts.conditionalCarriers.some((fact) => fact.itemId === item.id)) throw new Error('Missing manual carrier source guidance');
  }
}
function addGuidance(model: PackModel, input: PackModelAssemblyInput, readCarrier:(fact:SheetConditionalCarrierFact)=>string): PackModel {
  const guidance = new Map<string, string[]>();
  for (const fact of input.sheetFacts.conditionalCarriers) {
    checkCarrierOwner(fact, model, input);
    const text = readCarrier(fact);
    const prior = guidance.get(fact.classId) ?? [];
    if (!prior.includes(text)) prior.push(text);
    guidance.set(fact.classId, prior);
  }
  requireCarrierCoverage(model, input);
  return { ...model, classes: model.classes.map((owner) => {
    const expected = guidance.get(owner.id);
    const prior = owner.startingInventory.guidance;
    if (prior !== undefined && JSON.stringify(prior) !== JSON.stringify(expected ?? [])) throw new Error('Conflicting inventory guidance');
    if (!expected) return owner;
    return { ...owner, startingInventory: { ...owner.startingInventory, guidance: expected } };
  }) };
}

function sourceProfile(sourceId:string,input:SourcePackModelAssemblyInput,driver:CompilerFormatDriver) {
  const bindings=input.bindings.filter(value=>value.sourceId===sourceId);
  if(bindings.length!==1)throw Error('Missing/ambiguous carrier source binding');
  const profile=driver.profiles.find(value=>value.id===bindings[0].format);
  if(!profile)throw Error('Unknown carrier source format');
  return profile;
}
function sourceConditionAddress(selector:SourceBindingSelector):void {
  if(selector.recordSet!=='characterCreationStartingEquipment'||selector.localId!=='rules::step-5')throw Error('Wrong carrier source owner');
  if(selector.parentIds.length||selector.sourceOrder!==undefined||selector.part!=='text')throw Error('Invalid carrier condition selector');
}
function sourceCondition(selector:SourceBindingSelector,input:SourcePackModelAssemblyInput,driver:CompilerFormatDriver):string {
  sourceConditionAddress(selector);
  const profile=sourceProfile(selector.sourceId,input,driver);
  if(profile.role!=='rules'||!profile.recordSets.some(route=>route.key===selector.recordSet))throw Error('Wrong carrier source format/route');
  const parts=input.reconstruction.sourceParts.get(sourcePartKey(selector));
  if(!parts)throw Error('Missing carrier condition source part');
  return parts.text;
}
function carrierClassSources(fact:SheetConditionalCarrierFact,input:SourcePackModelAssemblyInput) {
  const owners=input.contributors.filter(value=>value.target.collection==='classes'&&value.target.localId===fact.classId&&value.target.parentIds.length===0);
  if(owners.length!==1)throw Error('Missing/ambiguous carrier class contributor');
  const sources=owners[0].sources.filter(value=>value.recordSet==='characterCreationStartingEquipment');
  if(!sources.some(value=>sourcePartKey(value)===sourcePartKey(fact.conditionSource)))throw Error('Foreign carrier class source');
  return sources;
}
function sourceCarrierText(fact:SheetConditionalCarrierFact,input:SourcePackModelAssemblyInput,driver:CompilerFormatDriver):string {
  if(fact.selection!=='playerChoice'||fact.disposition!=='manual')throw Error('Invalid manual carrier disposition');
  const sources=carrierClassSources(fact,input);
  const whole=sourceCondition(fact.conditionSource,input,driver);
  for(const source of sources){
    if(sourceCondition({...source,part:'text'},input,driver)!==whole)throw Error('Conflicting coalesced carrier source');
  }
  if(sourceProfile(fact.span.sourceId,input,driver).role!=='characterSheets')throw Error('Wrong carrier sheet binding');
  const text=boundText({destination:'startingInventory.guidance',source:fact.conditionSource},input.reconstruction);
  if(text!==fact.text||!text.trim())throw Error('Manual carrier source text conflict');
  return text;
}
export function createPackModelAssembler(driver:CompilerFormatDriver):SourcePackModelAssembler;
export function createPackModelAssembler(driver:SourceInterpretationDriver):PackModelAssembler;
export function createPackModelAssembler(driver:SourceInterpretationDriver|CompilerFormatDriver):PackModelAssembler|SourcePackModelAssembler {
  const configuration=freezePrivate(structuredClone(driver));
  const routes=configuration.schemaVersion===3?configuration.profiles.flatMap(profile=>profile.recordSets):configuration.parser.recordSets;
  const expected=new Set(routes.map(route=>route.key));
  if(expected.size!==routes.length)throw Error('Duplicate configured route');
  return {assemble(input:PackModelAssemblyInput|SourcePackModelAssemblyInput){
    validateScope(input.reconstruction,expected);validateMeta(input.meta);
    const reconstruction={...input.reconstruction,records:structuredClone(input.reconstruction.records),
      ...(input.reconstruction.advancement===undefined?{}:{advancement:structuredClone(input.reconstruction.advancement)})};
    function readCarrier(fact:SheetConditionalCarrierFact):string {
      if(configuration.schemaVersion===2)return carrierText(fact,input,configuration);
      if(!('bindings' in input)||!('contributors' in input))throw Error('Missing source assembly context');
      return sourceCarrierText(fact,input,configuration);
    }
    const model=addGuidance(rootRecords(reconstruction,structuredClone(input.meta)),input,readCarrier);
    validateModelReferences(model,input.sheetFacts,reconstruction);
    return freezePrivate(model);
  }};
}
