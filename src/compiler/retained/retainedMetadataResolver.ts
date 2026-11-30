import { validatedFormatDriver } from '../normalization/formatDetector.ts';
import { recordGrammar } from '../reconstruction/recordIdentity.ts';
import { readSourceCompatibilityCatalog, validateSourceCompatibility, snapshotCompatibilityInput, boundRetainedOwners } from '../merging/sourceCompatibility.ts';
import type {
  RetainedMetadataResolver, RetainedReleaseInventory, RetainedPreparationProvenance,
  RetainedDisplayPlanOwner, RetainedReleaseOwner, ResolvedRetainedOwner,
  ResolvedRuntimeActionsOwner, ResolvedOptionCatalogOwner, ResolvedCompanionOwner,
  ResolvedBeastOptionOwner, ResolvedTrainingOwner, ResolveRetainedMetadataInput, SourceRetainedMetadataResolver, RetainedApplicationOwner,
} from '../contracts/retained';
import type {CanonicalTargetAddress, SourceCompatibilityOptions, SourceCompatibilityInput} from '../contracts/metadata';
import type { CompilerRecordGrammar, CompilerFormatDriver, SourceInterpretationDriver } from '../driver/SourceInterpretationDriver';
import type { SourceDigest } from '../normalization/types';
import type {
  RecordReconstructionResult, ReconstructedPackRecord, PackExternalSectionSourceRecord,
} from '../contracts/records';
import type { PackFeatureActionRecord, ClassFeatureModuleEnhancementTemplate, ClassFeatureModuleActivationMode } from '../../app/types';
import { closed, array, string } from '../merging/metadataValidation';
import { MetadataDisplayBindings } from '../merging/metadataBindings';
import { moduleDisplayPatterns } from '../merging/featureMetadata';
import { externalClassId, externalSection } from '../merging/externalMetadata';
import { freezeData } from '../reconstruction/recordIdentity';
import { stableStructuralEqual } from '../../app/managers/structuralEquality';
import { readPackFeatureActionRecord } from '../../app/enhancements/featureActionCodec';
import { readModuleEnhancement } from '../../app/enhancements/moduleEnhancementCodec';
import {
  readModuleValueCatalog, readModuleSubsystemChoice,
  readModuleActivationMode, readModuleCapability, readModuleReminder, readModuleComposition,
  readModuleCounterPolicy, readModuleProfileBaseValues,
} from '../../app/enhancements/moduleStructureCodec';
import {
  readRetainedPlanOwner, readSourceRetainedDisplayOwner,
  validateRetainedRelationships, validateRetainedSourceOwner, validateRetainedCanonicalTarget,
  validateRetainedDisplayOwner,
} from './retainedMetadataValidation';
import { retainedFingerprint } from './retainedFingerprint';

const collections = ['classFeatures', 'cards', 'externalRulesSections',
  'externalRulesSections.options', 'externalRulesSections.levelUpOptions'];
const selector = String.raw`\[id=[^\]\[=]+\]`;
const displayPatterns = [
  ...moduleDisplayPatterns,
  /^actionLabel$/u,
  new RegExp('^activationModes' + selector + String.raw`\.(label|input\.(label|enhancements${selector}\.(name|sourceText)))$`, 'u'),
  new RegExp('^features' + selector + String.raw`\.enhancements${selector}\.(name|sourceText)$`, 'u'),
  new RegExp('^valueCatalogs' + selector + String.raw`\.values\[sourceOrder=[1-9][0-9]*\]\.label$`, 'u'),
  new RegExp(String.raw`^choice\.(input\.label|options${selector}\.label)$`, 'u'),
];
function hash(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/u.test(value)) throw new Error('Invalid retained provenance digest');
  return value;
}
function provenance(value: unknown): RetainedPreparationProvenance {
  const entry = closed(value, ['preparationVersion', 'driverSchemaVersion', 'normalizationRulesVersion',
    'runtimeActionsSha256', 'advancedFormsSha256', 'driverSha256', 'displayPlanSha256', 'implementationSha256']);
  if (entry.preparationVersion !== 1 || entry.driverSchemaVersion !== 2 || entry.normalizationRulesVersion !== 5) {
    throw new Error('Unsupported retained preparation version');
  }
  return { preparationVersion: 1, driverSchemaVersion: 2, normalizationRulesVersion: 5,
    runtimeActionsSha256: hash(entry.runtimeActionsSha256), advancedFormsSha256: hash(entry.advancedFormsSha256),
    driverSha256: hash(entry.driverSha256), displayPlanSha256: hash(entry.displayPlanSha256), implementationSha256: hash(entry.implementationSha256) };
}
function unique<T>(values: readonly T[], key: (value: T) => string): void {
  if (new Set(values.map(key)).size !== values.length) throw new Error('Duplicate retained identity');
}
function identity(owner: RetainedReleaseOwner): string {
  return JSON.stringify({ target: owner.target, source: owner.source });
}
function trustedOwner(value: unknown, driver: SourceInterpretationDriver): RetainedReleaseOwner {
  const raw = closed(value, ['target', 'source', 'fingerprintRecipe']);
  const { sourceBindings: _, ...owner } = readRetainedPlanOwner({ ...raw, sourceBindings: [] }, driver);
  if (!collections.includes(owner.target.collection)) throw new Error('Unsupported retained inventory collection');
  return owner;
}
function readInventory(value: unknown, driver: SourceInterpretationDriver): RetainedReleaseInventory {
  const raw = closed(value, ['schemaVersion', 'rulesVersion', 'preparation', 'owners']);
  if (raw.schemaVersion !== 1 || raw.rulesVersion !== driver.rulesVersion) throw new Error('Invalid trusted retained inventory version');
  const owners = array(raw.owners).map(owner => trustedOwner(owner, driver));
  unique(owners, identity);
  unique(owners, owner => JSON.stringify(owner.target));
  return { schemaVersion: 1, rulesVersion: driver.rulesVersion, preparation: provenance(raw.preparation), owners };
}
function context(owner: Pick<RetainedDisplayPlanOwner, 'target' | 'source' | 'sourceBindings'>) {
  return { sourceId: owner.source.sourceId, recordSet: owner.source.recordSet, recordId: owner.source.localId!,
    target: owner.target, sourceBindings: owner.sourceBindings };
}
function bindings(owner: Pick<RetainedDisplayPlanOwner, 'target' | 'source' | 'sourceBindings'>, reconstruction: RecordReconstructionResult, driver: CompilerRecordGrammar): MetadataDisplayBindings {
  for (const binding of owner.sourceBindings) validateRetainedDisplayOwner(binding, owner, reconstruction, driver);
  return new MetadataDisplayBindings(context(owner), reconstruction, driver, displayPatterns);
}
function hasDisplay(owner: Pick<RetainedDisplayPlanOwner, 'target' | 'source' | 'sourceBindings'>, destination: string): boolean {
  return owner.sourceBindings.some(binding => binding.destination === destination);
}
function optionalDisplays(raw: Record<string, unknown>, prefix: string, owner: Pick<RetainedDisplayPlanOwner, 'target' | 'source' | 'sourceBindings'>, bound: MetadataDisplayBindings) {
  return { ...raw,
    ...(hasDisplay(owner, prefix + '.name') ? { name: bound.text(prefix + '.name') } : {}),
    ...(hasDisplay(owner, prefix + '.sourceText') ? { sourceText: bound.text(prefix + '.sourceText') } : {}),
  };
}
function actionEnhancement(value: unknown, prefix: string, owner: Pick<RetainedDisplayPlanOwner, 'target' | 'source' | 'sourceBindings'>, bound: MetadataDisplayBindings) {
  const raw = closed(value, ['id', 'effects']);
  return optionalDisplays(raw, prefix + '.enhancements[id=' + string(raw.id) + ']', owner, bound);
}
function actionInput(value: unknown, prefix: string, bound: MetadataDisplayBindings) {
  const raw = closed(value, ['kind', 'category', 'required']);
  return { ...raw, label: bound.text(prefix + '.targetInput.label') };
}
function actionOption(value: unknown, prefix: string, owner: Pick<RetainedDisplayPlanOwner, 'target' | 'source' | 'sourceBindings'>, bound: MetadataDisplayBindings) {
  const raw = closed(value, ['id', 'enhancements'], ['targetInput', 'outcomes']);
  const path = prefix + '.options[id=' + string(raw.id) + ']';
  return { ...raw, label: bound.text(path + '.label'), sourceText: bound.text(path + '.sourceText'),
    enhancements: array(raw.enhancements).map(value => actionEnhancement(value, path, owner, bound)),
    ...(raw.targetInput === undefined ? {} : { targetInput: actionInput(raw.targetInput, path, bound) }),
  };
}
function action(value: unknown, owner: Pick<RetainedDisplayPlanOwner, 'target' | 'source' | 'sourceBindings'>, bound: MetadataDisplayBindings): PackFeatureActionRecord {
  const raw = closed(value, ['id', 'selectionCount', 'effectExpiration', 'options'], ['usageLimit', 'recharge']);
  const prefix = 'runtimeActions[id=' + string(raw.id) + ']';
  const parsed = readPackFeatureActionRecord({ ...raw, activationLabel: bound.text(prefix + '.activationLabel'),
    sourceText: bound.text(prefix + '.sourceText'), options: array(raw.options).map(value => actionOption(value, prefix, owner, bound)) });
  unique(parsed.options, option => option.id);
  for (const option of parsed.options) unique(option.enhancements, enhancement => enhancement.id);
  return parsed;
}
function actions(value: unknown, owner: Pick<RetainedDisplayPlanOwner, 'target' | 'source' | 'sourceBindings'>, bound: MetadataDisplayBindings): readonly PackFeatureActionRecord[] {
  const parsed = array(value).map(value => action(value, owner, bound));
  unique(parsed, action => action.id);
  return parsed;
}
function template(value: unknown, prefix: string, bound: MetadataDisplayBindings): ClassFeatureModuleEnhancementTemplate {
  const raw = closed(value, ['id', 'duration', 'profile', 'effects']);
  const path = prefix + '[id=' + string(raw.id) + ']';
  return readModuleEnhancement({ ...raw, name: bound.text(path + '.name'), sourceText: bound.text(path + '.sourceText') });
}
function modeInput(value: unknown, prefix: string, bound: MetadataDisplayBindings) {
  const raw = closed(value, ['id', 'kind', 'category', 'required', 'enhancements']);
  return { ...raw, label: bound.text(prefix + '.input.label'),
    enhancements: array(raw.enhancements).map(value => template(value, prefix + '.input.enhancements', bound)) };
}
function activationMode(value: unknown, bound: MetadataDisplayBindings) {
  const raw = closed(value, ['id', 'source', 'costs'], ['waivesModeId', 'input']);
  const prefix = 'activationModes[id=' + string(raw.id) + ']';
  return readModuleActivationMode({ ...raw, label: bound.text(prefix + '.label'),
    ...(raw.input === undefined ? {} : { input: modeInput(raw.input, prefix, bound) }) });
}
function optionCatalog(value: unknown, bound: MetadataDisplayBindings): ResolvedOptionCatalogOwner['data'] {
  const raw = closed(value, ['kind', 'activationModes', 'runtimeCapabilities', 'runtimeReminders']);
  return { kind: 'optionCatalog', actionLabel: bound.text('actionLabel'),
    activationModes: array(raw.activationModes).map(value => activationMode(value, bound)),
    runtimeCapabilities: array(raw.runtimeCapabilities).map(value => readModuleCapability(value)),
    runtimeReminders: array(raw.runtimeReminders).map(value => readModuleReminder(value)) };
}
function catalog(value: unknown, bound: MetadataDisplayBindings) {
  const raw = closed(value, ['id', 'values']);
  const prefix = 'valueCatalogs[id=' + string(raw.id) + ']';
  const values = array(raw.values).map((value, index) => ({ ...closed(value, ['value']),
    label: bound.text(prefix + '.values[sourceOrder=' + (index + 1) + '].label') }));
  return readModuleValueCatalog({ ...raw, values });
}
function capabilityRules(value: unknown): { readonly ruleSectionIds: readonly string[] } {
  const raw = closed(value, ['ruleSectionIds']);
  return { ruleSectionIds: array(raw.ruleSectionIds).map(string) };
}
function companion(value: unknown, bound: MetadataDisplayBindings): ResolvedCompanionOwner['data'] {
  const raw = closed(value, ['kind', 'createsRuntimeProfile', 'experiences', 'attack', 'valueCatalogs', 'counterPolicies']);
  const profile = closed(raw.createsRuntimeProfile, ['baseValues']);
  return { kind: 'subsystemSheet', createsRuntimeProfile: { baseValues: readModuleProfileBaseValues(profile.baseValues) },
    experiences: capabilityRules(raw.experiences), attack: capabilityRules(raw.attack),
    valueCatalogs: array(raw.valueCatalogs).map(value => catalog(value, bound)),
    counterPolicies: array(raw.counterPolicies).map(value => readModuleCounterPolicy(value)) };
}
function beast(value: unknown, bound: MetadataDisplayBindings): ResolvedBeastOptionOwner['data'] {
  const raw = closed(value, [], ['composition', 'features']);
  if (raw.composition !== undefined) {
    closed(raw, ['composition']);
    return { composition: readModuleComposition(raw.composition) };
  }
  closed(raw, ['features']);
  return { features: array(raw.features).map(value => {
    const feature = closed(value, ['id', 'enhancements']);
    const id = string(feature.id), prefix = 'features[id=' + id + '].enhancements';
    return { id, enhancements: array(feature.enhancements).map(value => template(value, prefix, bound)) };
  }) };
}
function trainingChoice(value: unknown, bound: MetadataDisplayBindings) {
  const raw = closed(value, ['input', 'options']);
  const input = closed(raw.input, ['kind', 'required']);
  const options = array(raw.options).map(value => {
    const option = closed(value, ['id', 'resolution']);
    return { ...option, label: bound.text('choice.options[id=' + string(option.id) + '].label') };
  });
  return readModuleSubsystemChoice({ input: { ...input, label: bound.text('choice.input.label') }, options });
}
function training(value: unknown, owner: Pick<RetainedDisplayPlanOwner, 'target' | 'source' | 'sourceBindings'>, bound: MetadataDisplayBindings): ResolvedTrainingOwner['data'] {
  const raw = closed(value, ['maxSelections'], ['choice', 'runtimeActions']);
  if (typeof raw.maxSelections !== 'number' || !Number.isInteger(raw.maxSelections) || raw.maxSelections < 1) throw new Error('Invalid retained training maximum');
  return { maxSelections: raw.maxSelections,
    ...(raw.choice === undefined ? {} : { choice: trainingChoice(raw.choice, bound) }),
    ...(raw.runtimeActions === undefined ? {} : { runtimeActions: actions(raw.runtimeActions, owner, bound) }) };
}
function materializeData(value: Record<string, unknown>, owner: Pick<RetainedDisplayPlanOwner, 'target' | 'source' | 'sourceBindings'>, bound: MetadataDisplayBindings): RetainedApplicationOwner {
  const target = owner.target;
  switch (target.collection) {
    case 'classFeatures': case 'cards': {
      const raw = closed(value.data, ['runtimeActions']);
      return { target: { ...target, collection: target.collection }, data: { runtimeActions: actions(raw.runtimeActions, owner, bound) } };
    }
    case 'externalRulesSections': {
      const raw = closed(value.data, ['kind'], ['activationModes', 'runtimeCapabilities', 'runtimeReminders',
        'createsRuntimeProfile', 'experiences', 'attack', 'valueCatalogs', 'counterPolicies']);
      if (raw.kind === 'optionCatalog') return { target: { ...target, collection: target.collection }, data: optionCatalog(raw, bound) };
      if (raw.kind === 'subsystemSheet') return { target: { ...target, collection: target.collection }, data: companion(raw, bound) };
      throw new Error('Unsupported retained section kind');
    }
    case 'externalRulesSections.options':
      return { target: { ...target, collection: target.collection }, data: beast(value.data, bound) };
    case 'externalRulesSections.levelUpOptions':
      return { target: { ...target, collection: target.collection }, data: training(value.data, owner, bound) };
    default: throw new Error('Unsupported retained collection');
  }
}
function materialize(value: Record<string, unknown>, owner: RetainedDisplayPlanOwner, bound: MetadataDisplayBindings): ResolvedRetainedOwner {
  const sourceFingerprint = string(value.sourceFingerprint);
  if (!/^sha256:[a-f0-9]{64}$/u.test(sourceFingerprint)) throw new Error('Invalid original retained fingerprint');
  return { ...materializeData(value, owner, bound), source: owner.source, sourceFingerprint, sourceBindings: owner.sourceBindings };
}

function preparedOwner(value: unknown, inventory: RetainedReleaseInventory, driver: SourceInterpretationDriver,
  reconstruction: RecordReconstructionResult): ResolvedRetainedOwner {
  const raw = closed(value, ['target', 'source', 'sourceFingerprint', 'sourceBindings', 'data']);
  const expected = inventory.owners.find(owner => stableStructuralEqual(owner.target, raw.target) && stableStructuralEqual(owner.source, raw.source));
  if (!expected) throw new Error('Unknown retained owner outside trusted inventory');
  const owner = readRetainedPlanOwner({ target: raw.target, source: raw.source, fingerprintRecipe: expected.fingerprintRecipe, sourceBindings: raw.sourceBindings }, driver);
  if (!reconstruction.requestedRoutes.includes(owner.source.recordSet)) throw new Error('Missing requested retained source route');
  validateRetainedSourceOwner(owner, reconstruction, driver);
  const bound = bindings(owner, reconstruction, driver);
  const result = materialize(raw, owner, bound);
  bound.finish();
  validateRetainedCanonicalTarget(owner, result, reconstruction);
  return result;
}
function referencedRecord(collection: ReconstructedPackRecord['collection'], id: string,
  reconstruction: RecordReconstructionResult): ReconstructedPackRecord {
  const matches = reconstruction.records.filter(entry => entry.collection === collection && entry.record.id === id);
  if (matches.length !== 1) throw new Error('Missing/ambiguous retained source reference');
  return matches[0];
}
function referenceClass(source: ClassFeatureModuleActivationMode['source'], reconstruction: RecordReconstructionResult): string {
  if (source.sourceKind === 'classHopeFeature') {
    const owner = referencedRecord('classes', source.sourceId, reconstruction);
    if (owner.collection !== 'classes' || !owner.record.hopeFeature) throw new Error('Missing retained Hope source owner');
    return owner.record.id;
  }
  const collection = source.sourceKind === 'classFeature' ? 'classFeatures'
    : source.sourceKind === 'subclassFoundation' ? 'subclasses' : 'cards';
  const owner = referencedRecord(collection, source.sourceId, reconstruction);
  if (owner.collection === 'classFeatures' || owner.collection === 'subclasses') return owner.record.classId;
  return referenceCardClass(owner, reconstruction);
}
function referenceCardClass(owner: ReconstructedPackRecord, reconstruction: RecordReconstructionResult): string {
  if (owner.collection !== 'cards' || owner.record.cardType !== 'subclass') throw new Error('Invalid retained source card');
  const subclass = referencedRecord('subclasses', owner.record.subclassId, reconstruction);
  if (subclass.collection !== 'subclasses') throw new Error('Invalid retained source subclass');
  return subclass.record.classId;
}

function validateModeSources(owner: RetainedApplicationOwner, reconstruction: RecordReconstructionResult): void {
  if (!('activationModes' in owner.data)) return;
  const section = externalSection(owner, reconstruction.records);
  const classId = externalClassId(section, reconstruction.records);
  const sources = [...owner.data.activationModes.map(mode => mode.source), ...owner.data.runtimeReminders];
  for (const source of sources) {
    if (referenceClass(source, reconstruction) !== classId) throw new Error('Retained source reference belongs to another class');
  }
}
function preparedOwners(value: unknown, inventory: RetainedReleaseInventory, driver: SourceInterpretationDriver,
  reconstruction: RecordReconstructionResult): readonly ResolvedRetainedOwner[] {
  const raw = closed(value, ['schemaVersion', 'preparation', 'owners']);
  if (raw.schemaVersion !== 1 || !stableStructuralEqual(provenance(raw.preparation), inventory.preparation)) {
    throw new Error('Invalid retained candidate schema/provenance');
  }
  const rows = array(raw.owners);
  if (rows.length !== inventory.owners.length) throw new Error('Incomplete retained owner inventory');
  const owners = rows.map(value => preparedOwner(value, inventory, driver, reconstruction));
  unique(owners, owner => JSON.stringify(owner.target));
  validateRetainedRelationships(owners);
  for (const owner of owners) validateModeSources(owner, reconstruction);
  return owners;
}
function unclaimed(value: unknown, field: string): void {
  if (value !== undefined) throw new Error('Retained field already claimed: ' + field);
}
function append<T extends { readonly id: string }>(prior: readonly T[] | undefined, additions: readonly T[]): readonly T[] {
  const current = prior ?? [];
  unique([...current, ...additions], value => value.id);
  return [...current, ...additions];
}
function runtimeRecord(target: CanonicalTargetAddress, data: ResolvedRuntimeActionsOwner['data'], records: readonly ReconstructedPackRecord[]): ReconstructedPackRecord {
  const matches = records.filter(entry => entry.collection === target.collection && entry.record.id === target.localId);
  if (matches.length !== 1) throw new Error('Missing/ambiguous runtime action target');
  const entry = matches[0];
  if (entry.collection === 'classFeatures') return { collection: 'classFeatures', record: { ...entry.record, runtimeActions: append(entry.record.runtimeActions, data.runtimeActions) } };
  if (entry.collection === 'cards') return { collection: 'cards', record: { ...entry.record, runtimeActions: append(entry.record.runtimeActions, data.runtimeActions) } };
  throw new Error('Invalid runtime action collection');
}
function optionCatalogPatch(section: PackExternalSectionSourceRecord, data: ResolvedOptionCatalogOwner['data']): PackExternalSectionSourceRecord {
  if (section.kind !== 'optionCatalog' || section.runtimeMode?.kind !== 'alternateForm') throw new Error('Missing interpreted option catalog mode');
  unclaimed(section.actionLabel, 'actionLabel'); unclaimed(section.activationModes, 'activationModes');
  unclaimed(section.runtimeCapabilities, 'runtimeCapabilities'); unclaimed(section.runtimeReminders, 'runtimeReminders');
  return { ...section, actionLabel: data.actionLabel, activationModes: data.activationModes,
    runtimeCapabilities: data.runtimeCapabilities, runtimeReminders: data.runtimeReminders };
}
function companionPatch(section: PackExternalSectionSourceRecord, data: ResolvedCompanionOwner['data']): PackExternalSectionSourceRecord {
  if (section.kind !== 'subsystemSheet' || !section.createsRuntimeProfile || !section.experiences || !section.attack) throw new Error('Missing interpreted Companion capabilities');
  const prior = section.createsRuntimeProfile.baseValues ?? {};
  if (Object.keys(data.createsRuntimeProfile.baseValues).some(key => Object.hasOwn(prior, key))) throw new Error('Retained profile base already claimed');
  unclaimed(section.experiences.ruleSectionIds, 'experiences.ruleSectionIds'); unclaimed(section.attack.ruleSectionIds, 'attack.ruleSectionIds');
  unclaimed(section.valueCatalogs, 'valueCatalogs'); unclaimed(section.counterPolicies, 'counterPolicies');
  return { ...section, createsRuntimeProfile: { ...section.createsRuntimeProfile, baseValues: { ...prior, ...data.createsRuntimeProfile.baseValues } },
    experiences: { ...section.experiences, ruleSectionIds: data.experiences.ruleSectionIds },
    attack: { ...section.attack, ruleSectionIds: data.attack.ruleSectionIds },
    valueCatalogs: data.valueCatalogs, counterPolicies: data.counterPolicies };
}
function beastPatch(section: PackExternalSectionSourceRecord, localId: string, data: ResolvedBeastOptionOwner['data']): PackExternalSectionSourceRecord {
  const options = section.options?.map(option => {
    if (option.id !== localId) return option;
    if ('composition' in data) {
      unclaimed(option.composition, 'composition');
      if (option.kind !== data.composition.kind) throw new Error('Retained composition kind conflict');
      return { ...option, composition: data.composition };
    }
    const features = (option.features ?? []).map(feature => {
      const supplied = data.features.find(value => value.id === feature.id);
      return supplied ? { ...feature, enhancements: append(feature.enhancements, supplied.enhancements) } : feature;
    });
    return { ...option, features };
  });
  return { ...section, options };
}
function trainingPatch(section: PackExternalSectionSourceRecord, localId: string, data: ResolvedTrainingOwner['data']): PackExternalSectionSourceRecord {
  const levelUpOptions = section.levelUpOptions?.map(option => {
    if (option.id !== localId) return option;
    unclaimed(option.maxSelections, 'maxSelections');
    if (data.choice !== undefined) unclaimed(option.choice, 'choice');
    return { ...option, maxSelections: data.maxSelections,
      ...(data.choice === undefined ? {} : { choice: data.choice }),
      ...(data.runtimeActions === undefined ? {} : { runtimeActions: append(option.runtimeActions, data.runtimeActions) }) };
  });
  return { ...section, levelUpOptions };
}
function sectionRecord(owner: RetainedApplicationOwner, records: readonly ReconstructedPackRecord[]): ReconstructedPackRecord {
  const section = externalSection(owner, records);
  const data = owner.data;
  if ('kind' in data) return { collection: 'externalRulesSections', record: data.kind === 'optionCatalog' ? optionCatalogPatch(section, data) : companionPatch(section, data) };
  if ('maxSelections' in data) return { collection: 'externalRulesSections', record: trainingPatch(section, owner.target.localId, data) };
  if ('composition' in data || 'features' in data) return { collection: 'externalRulesSections', record: beastPatch(section, owner.target.localId, data) };
  throw new Error('Invalid retained section patch');
}
function recordPatch(owner: RetainedApplicationOwner, records: readonly ReconstructedPackRecord[]): ReconstructedPackRecord {
  if (!('kind' in owner.data) && !('maxSelections' in owner.data) && !('composition' in owner.data) && !('features' in owner.data)) {
    return runtimeRecord(owner.target, owner.data, records);
  }
  return sectionRecord(owner, records);
}
async function verifyPins(owners: readonly ResolvedRetainedOwner[], inventory: RetainedReleaseInventory,
  reconstruction: RecordReconstructionResult, driver: SourceInterpretationDriver, digest: SourceDigest): Promise<void> {
  for (const owner of owners) {
    const trusted = inventory.owners.find(expected => stableStructuralEqual(expected.target, owner.target))!;
    const plan = { ...trusted, sourceBindings: owner.sourceBindings };
    const parts = validateRetainedSourceOwner(plan, reconstruction, driver);
    if (await retainedFingerprint(parts, trusted, digest) !== owner.sourceFingerprint) throw new Error('Retained source fingerprint mismatch');
  }
}
function apply(owners: readonly RetainedApplicationOwner[], reconstruction: RecordReconstructionResult): RecordReconstructionResult {
  // Preflight all collisions against the unchanged staged input before cloning/application.
  for (const owner of owners) recordPatch(owner, reconstruction.records);
  let records = structuredClone(reconstruction.records);
  for (const owner of owners) {
    const patch = recordPatch(owner, records);
    records = records.map(entry => entry.collection === patch.collection && entry.record.id === patch.record.id ? patch : entry);
  }
  return Object.freeze({ ...reconstruction, records: freezeData(records), requestedRoutes: Object.freeze([...reconstruction.requestedRoutes]),
    ...(reconstruction.advancement === undefined ? {} : { advancement: freezeData(structuredClone(reconstruction.advancement)) }) });
}

export function createRetainedMetadataResolver(driver: CompilerFormatDriver, options: SourceCompatibilityOptions): SourceRetainedMetadataResolver;
export function createRetainedMetadataResolver(driver: SourceInterpretationDriver, digest: SourceDigest, inventory: RetainedReleaseInventory): RetainedMetadataResolver;
export function createRetainedMetadataResolver(
  driver: SourceInterpretationDriver | CompilerFormatDriver,
  dependency: SourceDigest | SourceCompatibilityOptions,
  inventory?: RetainedReleaseInventory,
): RetainedMetadataResolver | SourceRetainedMetadataResolver {
  if (driver.schemaVersion === 3) {
    if (!('catalog' in dependency)) throw new Error('Missing source compatibility configuration');
    return sourceResolver(driver, dependency);
  }
  if (!('sha256' in dependency) || !inventory) throw new Error('Missing retained release inventory');
  const digest = dependency;
  const configured = freezeData(structuredClone(driver));
  const trusted = freezeData(readInventory(inventory, configured));
  return Object.freeze({ async resolve(input: ResolveRetainedMetadataInput): Promise<RecordReconstructionResult> {
    const owners = preparedOwners(input.metadata, trusted, configured, input.reconstruction);
    await verifyPins(owners, trusted, input.reconstruction, configured, digest);
    return apply(owners, input.reconstruction);
  } });
}

function sourceResolver(driver: CompilerFormatDriver, options: SourceCompatibilityOptions): SourceRetainedMetadataResolver {
  const configured = validatedFormatDriver(driver);
  const digest = options.digest;
  const policy = readSourceCompatibilityCatalog(options.catalog, configured);
  const catalog = structuredClone(options.catalog);
  const grammar = { ...recordGrammar(configured, 'rules'), parser: {
    ...recordGrammar(configured, 'rules').parser, recordSets: configured.profiles.flatMap(profile => profile.recordSets),
  } };
  return Object.freeze({ async resolve(input: SourceCompatibilityInput) {
    input = snapshotCompatibilityInput(input);
    await validateSourceCompatibility(input, policy, catalog, digest);
    const owners = boundRetainedOwners(catalog, input).map(value => sourceOwner(value, input.reconstruction, grammar));
    validateRetainedRelationships(owners);
    for (const owner of owners) validateModeSources(owner, input.reconstruction);
    input.signal?.throwIfAborted();
    return apply(owners, input.reconstruction);
  } });
}

function sourceOwner(value: unknown, reconstruction: RecordReconstructionResult, grammar: CompilerRecordGrammar): RetainedApplicationOwner {
  const raw = closed(value, ['target', 'source', 'sourceBindings', 'data']);
  const owner = readSourceRetainedDisplayOwner(raw, grammar);
  validateRetainedSourceOwner(owner, reconstruction, grammar);
  const bound = bindings(owner, reconstruction, grammar);
  const result = materializeData(raw, owner, bound);
  bound.finish();
  validateRetainedCanonicalTarget(owner, result, reconstruction);
  return result;
}
