import {externalSection} from '../merging/externalMetadata';
import {interpretedSourceOwner} from '../merging/metadataOwner';
import type {RecordReconstructionResult,PackExternalSectionSourceRecord} from '../contracts/records';
import type {CapturedSourceParts} from '../contracts/source';
import {readRetainedReviewedLiteral,MetadataBindingConsumption} from '../merging/metadataBindings';
import type {
  RetainedDisplayPlanOwner, RetainedPreparationBytes, RetainedPreparationProvenance,
  RetainedPreparationResult, PreparedRetainedOwner, PreparedAction, PreparedActionOption,
  PreparedModuleTemplate, PreparedActivationMode, PreparedValueCatalog, PreparedTrainingChoice,
  PreparedOptionCatalogOwner, PreparedCompanionOwner, PreparedBeastOptionOwner, PreparedTrainingOwner,
} from '../contracts/retained';
import type { CanonicalTargetAddress, InterpretedSourceBinding } from '../contracts/metadata';
import type { CompilerRecordGrammar, SourceInterpretationDriver } from '../driver/SourceInterpretationDriver';
import type { SourceDigest } from '../normalization/types';
import type { ClassFeatureModuleEnhancementTemplate, PackFeatureActionOptionRecord } from '../../app/types';
import { closed, array, string, strings, readInterpretedSourceBinding } from '../merging/metadataValidation';
import { sourcePartKey } from '../reconstruction/recordIdentity';
import { readPackFeatureActionRecord } from '../../app/enhancements/featureActionCodec';
import { readModuleEnhancement } from '../../app/enhancements/moduleEnhancementCodec';
import {
  readModuleValueCatalog, readModuleSubsystemChoice,
  readModuleActivationMode, readModuleCapability, readModuleReminder,
  readModuleComposition, readModuleCounterPolicy, readModuleProfileBaseValues,
} from '../../app/enhancements/moduleStructureCodec';
import { stableStructuralEqual } from '../../app/managers/structuralEquality';

export function parseRetainedBytes(bytes: Uint8Array): unknown {
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}
export function retainedBytes(value: unknown): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(value, null, 2) + '\n');
}
function unique<T>(values: readonly T[], key: (value: T) => string): readonly T[] {
  if (new Set(values.map(key)).size !== values.length) throw new Error('Duplicate retained identity');
  return values;
}
function target(value: unknown): CanonicalTargetAddress {
  const entry = closed(value, ['collection', 'parentIds', 'localId']);
  return { collection: string(entry.collection), parentIds: strings(entry.parentIds), localId: string(entry.localId) };
}
function assertSourceRoute(source: RetainedDisplayPlanOwner['source'], address: CanonicalTargetAddress, driver: SourceInterpretationDriver): void {
  const route = driver.parser.recordSets.find(r => r.key === source.recordSet);
  const emitted = route && (typeof route.emits === 'string' ? [route.emits] : route.emits);
  if (source.sourceId !== driver.parser.rulesSourceId || !emitted?.includes(address.collection)) {
    throw new Error('Invalid retained source/route emits owner');
  }
}
export function readRetainedPlanOwner(value: unknown, driver: SourceInterpretationDriver): RetainedDisplayPlanOwner {
  const entry = closed(value, ['target', 'source', 'fingerprintRecipe', 'sourceBindings']);
  const owner = readSourceRetainedDisplayOwner({ target: entry.target, source: entry.source, sourceBindings: entry.sourceBindings }, driver);
  assertSourceRoute(owner.source, owner.target, driver);
  const recipe = entry.fingerprintRecipe;
  if (recipe !== 'canonical' && recipe !== 'original-circle-list-prefixes') throw new Error('Unsupported fingerprint recipe');
  validateRecipe(owner.target, owner.source, recipe);
  return { ...owner, fingerprintRecipe: recipe };
}

export function readSourceRetainedDisplayOwner(
  value: unknown, grammar: CompilerRecordGrammar,
): Pick<RetainedDisplayPlanOwner, 'target' | 'source' | 'sourceBindings'> {
  const entry = closed(value, ['target', 'source', 'sourceBindings'], ['data']);
  const address = target(entry.target);
  const selector = closed(entry.source, ['sourceId', 'recordSet', 'parentIds', 'localId']);
  const source = { sourceId: string(selector.sourceId), recordSet: string(selector.recordSet),
    parentIds: strings(selector.parentIds), localId: string(selector.localId) };
  const route = grammar.parser.recordSets.find(route => route.key === source.recordSet);
  const emitted = typeof route?.emits === 'string' ? [route.emits] : route?.emits;
  if (!emitted?.includes(address.collection)) throw new Error('Invalid retained source route');
  const sourceBindings = array(entry.sourceBindings).map(readInterpretedSourceBinding);
  unique(sourceBindings, binding => binding.destination);
  for (const binding of sourceBindings) if (binding.reviewedLiteral) readRetainedReviewedLiteral(binding, address);
  return { target: address, source, sourceBindings };
}

function validateRecipe(address: CanonicalTargetAddress, source: RetainedDisplayPlanOwner['source'], recipe: string): void {
  if (recipe === 'canonical') return;
  const original = ['guardian-unstoppable', 'ranger-ranger-s-focus'];
  if (address.collection !== 'classFeatures' || address.parentIds.length || !original.includes(address.localId)
    || source.recordSet !== 'classes.features' || source.localId !== address.localId) {
    throw new Error('Unsupported original-prefix owner');
  }
}
function readPlan(value: unknown, driver: SourceInterpretationDriver): readonly RetainedDisplayPlanOwner[] {
  const plan = closed(value, ['schemaVersion', 'owners']);
  if (plan.schemaVersion !== 1) throw new Error('Unsupported retained plan schema');
  return unique(array(plan.owners).map(owner => readRetainedPlanOwner(owner, driver)), owner => JSON.stringify(owner.target));
}

/** Consumed canonical destinations, never a property-path writer. */
class Displays {
  readonly values = new Map<string, string>();
  readonly #consumption: MetadataBindingConsumption;
  constructor(owner: RetainedDisplayPlanOwner) {
    this.#consumption = new MetadataBindingConsumption(owner.sourceBindings);
  }
  take(destination: string, value: unknown): void {
    this.#consumption.take(destination);
    this.values.set(destination, string(value));
  }
  finish(): void {
    this.#consumption.finish();
  }
}
function strippedOption(option: PackFeatureActionOptionRecord, prefix: string, displays: Displays): PreparedActionOption {
  displays.take(prefix + '.label', option.label);
  displays.take(prefix + '.sourceText', option.sourceText);
  const enhancements = option.enhancements.map(enhancement => {
    const path = prefix + '.enhancements[id=' + enhancement.id + ']';
    if (enhancement.name !== undefined) displays.take(path + '.name', enhancement.name);
    if (enhancement.sourceText !== undefined) displays.take(path + '.sourceText', enhancement.sourceText);
    const { name: _, sourceText: __, ...semantic } = enhancement;
    return semantic;
  });
  if (!option.targetInput) {
    const { label: _, sourceText: __, ...semantic } = option;
    return { ...semantic, enhancements };
  }
  displays.take(prefix + '.targetInput.label', option.targetInput.label);
  const { label: _, ...targetInput } = option.targetInput;
  const { label: __, sourceText: ___, ...semantic } = option;
  return { ...semantic, enhancements, targetInput };
}
function actions(value: unknown, displays: Displays): readonly PreparedAction[] {
  const parsed = array(value).map(value => readPackFeatureActionRecord(value));
  unique(parsed, action => action.id);
  return parsed.map(action => {
    const prefix = 'runtimeActions[id=' + action.id + ']';
    displays.take(prefix + '.activationLabel', action.activationLabel);
    displays.take(prefix + '.sourceText', action.sourceText);
    unique(action.options, option => option.id);
    const options = action.options.map(option => strippedOption(option, prefix + '.options[id=' + option.id + ']', displays));
    const { activationLabel: _, sourceText: __, ...semantic } = action;
    return { ...semantic, options };
  });
}
function moduleTemplate(value: ClassFeatureModuleEnhancementTemplate, prefix: string, displays: Displays): PreparedModuleTemplate {
  const parsed = readModuleEnhancement(value);
  displays.take(prefix + '.name', parsed.name);
  displays.take(prefix + '.sourceText', parsed.sourceText);
  const { name: _, sourceText: __, ...semantic } = parsed;
  return semantic;
}
function modes(value: unknown, displays: Displays): readonly PreparedActivationMode[] {
  return array(value).map(value => readModuleActivationMode(value)).map(mode => {
    const prefix = 'activationModes[id=' + mode.id + ']';
    displays.take(prefix + '.label', mode.label);
    const { label: _, input, ...semantic } = mode;
    if (!input) return semantic;
    displays.take(prefix + '.input.label', input.label);
    const { label: __, enhancements, ...sourceInput } = input;
    return { ...semantic, input: { ...sourceInput,
      enhancements: enhancements.map(e => moduleTemplate(e, prefix + '.input.enhancements[id=' + e.id + ']', displays)),
    } };
  });
}
function catalog(value: unknown, displays: Displays): PreparedValueCatalog {
  const parsed = readModuleValueCatalog(value);
  return { id: parsed.id, values: parsed.values.map((item, index) => {
    displays.take('valueCatalogs[id=' + parsed.id + '].values[sourceOrder=' + (index + 1) + '].label', item.label);
    return { value: item.value };
  }) };
}
function choice(value: unknown, displays: Displays): PreparedTrainingChoice {
  const parsed = readModuleSubsystemChoice(value);
  displays.take('choice.input.label', parsed.input.label);
  const { label: _, ...input } = parsed.input;
  return { input, options: parsed.options.map(option => {
    displays.take('choice.options[id=' + option.id + '].label', option.label);
    const { label: __, ...semantic } = option;
    return semantic;
  }) };
}

interface OriginalOwner {
  readonly target: CanonicalTargetAddress;
  readonly sourceFingerprint: string;
  readonly raw: Record<string, unknown>;
}
function originalRuntime(value: unknown): OriginalOwner[] {
  const root = closed(value, ['schemaVersion', 'records']);
  if (root.schemaVersion !== 1) throw new Error('Unsupported runtime schema');
  return array(root.records).map(raw => {
    const row = closed(raw, ['collection', 'recordId', 'sourceFingerprint', 'runtimeActions']);
    if (!['classFeatures', 'cards'].includes(string(row.collection))) throw new Error('Unsupported retained action owner');
    return { target: { collection: string(row.collection), parentIds: [], localId: string(row.recordId) },
      sourceFingerprint: fingerprint(row.sourceFingerprint), raw: { runtimeActions: row.runtimeActions } };
  });
}
function fingerprint(value: unknown): string {
  const hash = string(value);
  if (!/^sha256:[a-f0-9]{64}$/u.test(hash)) throw new Error('Invalid retained fingerprint');
  return hash;
}
function sectionOptions(section: Record<string, unknown>): OriginalOwner[] {
  const sectionId = string(section.sectionId);
  const collection = section.actionLabel !== undefined ? 'externalRulesSections.options' : 'externalRulesSections.levelUpOptions';
  return array(section.optionAugmentations).map(value => {
    const row = closed(value, ['optionId', 'sourceFingerprint'], ['composition', 'featureEnhancements', 'maxSelections', 'choice', 'runtimeActions']);
    const { optionId, sourceFingerprint, ...raw } = row;
    return { target: { collection, parentIds: [sectionId], localId: string(optionId) }, sourceFingerprint: fingerprint(sourceFingerprint), raw };
  });
}
function originalSections(value: unknown): OriginalOwner[] {
  const root = closed(value, ['schemaVersion', 'sections']);
  if (root.schemaVersion !== 1) throw new Error('Unsupported advanced forms schema');
  return array(root.sections).flatMap(value => {
    const section = closed(value, ['sectionId', 'sourceFingerprint', 'optionAugmentations'],
      ['actionLabel', 'activationModes', 'runtimeCapabilities', 'runtimeReminders', 'capabilityRuleSectionIds', 'profileBaseValues', 'valueCatalogs', 'counterPolicies']);
    const { sectionId, sourceFingerprint, optionAugmentations: _, ...raw } = section;
    return [{ target: { collection: 'externalRulesSections', parentIds: [], localId: string(sectionId) }, sourceFingerprint: fingerprint(sourceFingerprint), raw }, ...sectionOptions(section)];
  });
}
function rootData(raw: Record<string, unknown>, displays: Displays): PreparedOptionCatalogOwner['data'] | PreparedCompanionOwner['data'] {
  if (raw.actionLabel !== undefined) {
    const row = closed(raw, ['actionLabel', 'activationModes', 'runtimeCapabilities', 'runtimeReminders']);
    displays.take('actionLabel', row.actionLabel);
    return { kind: 'optionCatalog', activationModes: modes(row.activationModes, displays),
      runtimeCapabilities: array(row.runtimeCapabilities).map(value => readModuleCapability(value)), runtimeReminders: array(row.runtimeReminders).map(value => readModuleReminder(value)) };
  }
  const row = closed(raw, ['capabilityRuleSectionIds', 'profileBaseValues', 'valueCatalogs', 'counterPolicies']);
  const rules = closed(row.capabilityRuleSectionIds, ['experiences', 'attack']);
  return { kind: 'subsystemSheet', createsRuntimeProfile: { baseValues: readModuleProfileBaseValues(row.profileBaseValues) },
    experiences: { ruleSectionIds: strings(rules.experiences) }, attack: { ruleSectionIds: strings(rules.attack) },
    valueCatalogs: array(row.valueCatalogs).map(value => catalog(value, displays)), counterPolicies: array(row.counterPolicies).map(value => readModuleCounterPolicy(value)) };
}
function optionData(raw: Record<string, unknown>, displays: Displays): PreparedBeastOptionOwner['data'] {
  if (raw.composition !== undefined) {
    const row = closed(raw, ['composition']);
    return { composition: readModuleComposition(row.composition) };
  }
  const row = closed(raw, ['featureEnhancements']);
  return { features: array(row.featureEnhancements).map(value => {
    const feature = closed(value, ['featureId', 'enhancements']);
    const id = string(feature.featureId);
    const enhancements = array(feature.enhancements).map(value => readModuleEnhancement(value)).map(e => moduleTemplate(e, 'features[id=' + id + '].enhancements[id=' + e.id + ']', displays));
    return { id, enhancements };
  }) };
}
function trainingData(raw: Record<string, unknown>, displays: Displays): PreparedTrainingOwner['data'] {
  const row = closed(raw, ['maxSelections'], ['choice', 'runtimeActions']);
  if (typeof row.maxSelections !== 'number' || !Number.isInteger(row.maxSelections) || row.maxSelections < 1) throw new Error('Invalid training maximum');
  return { maxSelections: row.maxSelections, ...(row.choice === undefined ? {} : { choice: choice(row.choice, displays) }),
    ...(row.runtimeActions === undefined ? {} : { runtimeActions: actions(row.runtimeActions, displays) }) };
}
function projectOwner(original: OriginalOwner, owner: RetainedDisplayPlanOwner, displays: Displays): PreparedRetainedOwner {
  const base = { source: owner.source, sourceFingerprint: original.sourceFingerprint, sourceBindings: owner.sourceBindings };
  const address = owner.target;
  switch (address.collection) {
    case 'classFeatures': case 'cards':
      closed(original.raw, ['runtimeActions']);
      return { ...base, target: { ...address, collection: address.collection }, data: { runtimeActions: actions(original.raw.runtimeActions, displays) } };
    case 'externalRulesSections': {
      const data = rootData(original.raw, displays);
      if (data.kind === 'optionCatalog') return { ...base, target: { ...address, collection: address.collection }, data };
      return { ...base, target: { ...address, collection: address.collection }, data };
    }
    case 'externalRulesSections.options':
      return { ...base, target: { ...address, collection: address.collection }, data: optionData(original.raw, displays) };
    case 'externalRulesSections.levelUpOptions':
      return { ...base, target: { ...address, collection: address.collection }, data: trainingData(original.raw, displays) };
    default: throw new Error('Unsupported retained target collection');
  }
}
export interface RetainedProjection {
  readonly result: RetainedPreparationResult;
  readonly plan: readonly RetainedDisplayPlanOwner[];
  readonly displays: readonly ReadonlyMap<string, string>[];
}
async function provenance(input: RetainedPreparationBytes, digest: SourceDigest, implementationSha256: string): Promise<RetainedPreparationProvenance> {
  const hashes = await Promise.all([input.runtimeActionsBytes, input.advancedFormsBytes, input.driverBytes, input.displayPlanBytes].map(bytes => digest.sha256(bytes)));
  if (hashes.some(hash => typeof hash !== 'string' || !/^[a-f0-9]{64}$/u.test(hash))) throw new Error('Invalid retained input digest');
  return { preparationVersion: 1, driverSchemaVersion: 2, normalizationRulesVersion: 5,
    runtimeActionsSha256: hashes[0], advancedFormsSha256: hashes[1], driverSha256: hashes[2], displayPlanSha256: hashes[3], implementationSha256 };
}
function validateActivationReferences(data: PreparedOptionCatalogOwner['data']): void {
  unique(data.activationModes, mode => mode.id);
  unique(data.runtimeCapabilities, capability => capability.id);
  unique(data.runtimeReminders, reminder => reminder.id);
  for (const mode of data.activationModes) {
    if (mode.waivesModeId === undefined) continue;
    if (!data.activationModes.some(other => other.id === mode.waivesModeId && other.id !== mode.id)) {
      throw new Error('Invalid activation waiver reference');
    }
  }
}
export function validateRetainedRelationships(owners: readonly Pick<PreparedRetainedOwner, 'target' | 'data'>[]): void {
  for (const owner of owners) validatePreparedOwnerReferences(owner, owners);
}
function validatePreparedOwnerReferences(owner: Pick<PreparedRetainedOwner, 'target' | 'data'>, owners: readonly Pick<PreparedRetainedOwner, 'target' | 'data'>[]): void {
  const data = owner.data;
  if ('activationModes' in data) validateActivationReferences(data);
  if ('valueCatalogs' in data) {
    unique(data.valueCatalogs, value => value.id);
    unique(data.counterPolicies, value => value.id);
  }
  if ('choice' in data && data.choice) validateChoiceReference(data.choice, owner, owners);
  if ('features' in data) {
    unique(data.features, feature => feature.id);
    for (const feature of data.features) unique(feature.enhancements, enhancement => enhancement.id);
  }
}
function validateChoiceReference(choice: PreparedTrainingChoice, owner: Pick<PreparedRetainedOwner, 'target' | 'data'>, owners: readonly Pick<PreparedRetainedOwner, 'target' | 'data'>[]): void {
  const root = owners.find(candidate => candidate.target.collection === 'externalRulesSections'
    && candidate.target.localId === owner.target.parentIds[0]);
  if (!root || !('valueCatalogs' in root.data)) throw new Error('Missing training catalog owner');
  for (const option of choice.options) if (!root.data.valueCatalogs.some(catalog => catalog.id === option.resolution.catalogId)) {
    throw new Error('Missing training catalog reference');
  }
}
export async function projectRetainedMetadata(
  input: RetainedPreparationBytes, driver: SourceInterpretationDriver, digest: SourceDigest, implementationSha256: string,
): Promise<RetainedProjection> {
  if (!stableStructuralEqual(parseRetainedBytes(input.driverBytes), driver)) throw new Error('Mismatched retained driver bytes');
  const plan = readPlan(parseRetainedBytes(input.displayPlanBytes), driver);
  const originals = unique([...originalRuntime(parseRetainedBytes(input.runtimeActionsBytes)), ...originalSections(parseRetainedBytes(input.advancedFormsBytes))], row => JSON.stringify(row.target));
  if (plan.length !== originals.length) throw new Error('Incomplete retained owner plan');
  const displays: ReadonlyMap<string, string>[] = [];
  const owners = originals.map(original => {
    const owner = plan.find(row => stableStructuralEqual(row.target, original.target));
    if (!owner) throw new Error('Missing retained owner plan');
    const consumed = new Displays(owner);
    const result = projectOwner(original, owner, consumed);
    consumed.finish(); displays.push(consumed.values);
    return result;
  });
  validateRetainedRelationships(owners);
  const preparation = await provenance(input, digest, implementationSha256);
  return { result: { metadata: { schemaVersion: 1, preparation, owners },
    inventory: { schemaVersion: 1, rulesVersion: driver.rulesVersion, preparation,
      owners: owners.map(owner => {
        const recipe = plan.find(entry => stableStructuralEqual(entry.target, owner.target))!;
        return { target: owner.target, source: owner.source, fingerprintRecipe: recipe.fingerprintRecipe };
      }) } }, plan, displays };
}

export function validateRetainedDisplayOwner(
  binding: RetainedDisplayPlanOwner['sourceBindings'][number], owner: Pick<RetainedDisplayPlanOwner, 'target' | 'source' | 'sourceBindings'>,
  reconstruction: RecordReconstructionResult, driver: CompilerRecordGrammar,
): void {
  if (!binding.source) return;
  if (sourcePartKey(binding.source) === sourcePartKey(owner.source)) return;
  const selector = binding.source;
  if (owner.target.collection !== 'externalRulesSections' || selector.recordSet !== 'classes.hopeFeature'
    || selector.sourceId !== owner.source.sourceId || selector.parentIds.join() !== owner.source.parentIds.join()) {
    throw new Error('Invalid retained display source association');
  }
  const actual = interpretedSourceOwner({ sourceId: selector.sourceId, recordSet: selector.recordSet,
    recordId: selector.localId!, target: { collection: 'classes.hopeFeature', parentIds: selector.parentIds, localId: 'hopeFeature' }, sourceBindings: [] }, reconstruction, driver);
  if (sourcePartKey(actual) !== sourcePartKey(selector)) throw new Error('Invalid joint Hope owner');
}
function validateOptionTarget(section: PackExternalSectionSourceRecord, supplied: Pick<PreparedRetainedOwner, 'target' | 'data'>): void {
  const options = section.options?.filter(option => option.id === supplied.target.localId) ?? [];
  if (options.length !== 1) throw new Error('Missing/ambiguous retained option target');
  if (!('features' in supplied.data)) return;
  for (const feature of supplied.data.features) {
    if (options[0].features?.filter(actual => actual.id === feature.id).length !== 1) throw new Error('Missing retained feature target');
  }
}
function validateRuleReferences(section: PackExternalSectionSourceRecord, supplied: Pick<PreparedRetainedOwner, 'target' | 'data'>): void {
  const data = supplied.data;
  if (!('experiences' in data)) return;
  const ids = [...data.experiences.ruleSectionIds, ...data.attack.ruleSectionIds];
  if (ids.some(id => section.sections?.filter(rule => rule.id === id).length !== 1)) throw new Error('Missing retained rule section reference');
}
export function validateRetainedCanonicalTarget(
  owner: Pick<RetainedDisplayPlanOwner, 'target' | 'source' | 'sourceBindings'>, supplied: Pick<PreparedRetainedOwner, 'target' | 'data'>, reconstruction: RecordReconstructionResult,
): void {
  if (!owner.target.collection.startsWith('externalRulesSections')) return;
  const context = { sourceId: owner.source.sourceId, recordSet: owner.source.recordSet,
    recordId: owner.source.localId!, target: owner.target, sourceBindings: owner.sourceBindings };
  const section = externalSection(context, reconstruction.records);
  if ('kind' in supplied.data && supplied.data.kind !== section.kind) throw new Error('Retained section kind conflict');
  if (owner.target.collection === 'externalRulesSections.options') validateOptionTarget(section, supplied);
  if (owner.target.collection === 'externalRulesSections.levelUpOptions'
    && section.levelUpOptions?.filter(option => option.id === owner.target.localId).length !== 1) {
    throw new Error('Missing/ambiguous retained training target');
  }
  validateRuleReferences(section, supplied);
}

export function validateRetainedSourceOwner(
  owner: Pick<RetainedDisplayPlanOwner, 'target' | 'source' | 'sourceBindings'>, reconstruction: RecordReconstructionResult, driver: CompilerRecordGrammar,
): CapturedSourceParts {
  const context = { sourceId: owner.source.sourceId, recordSet: owner.source.recordSet,
    recordId: owner.source.localId!, target: owner.target, sourceBindings: owner.sourceBindings };
  const actual = interpretedSourceOwner(context, reconstruction, driver);
  if (sourcePartKey(actual) !== sourcePartKey(owner.source)) throw new Error('Mismatched retained owner association');
  const parts = reconstruction.sourceParts.get(sourcePartKey(owner.source));
  if (!parts) throw new Error('Missing retained captured source owner');
  return parts;
}
