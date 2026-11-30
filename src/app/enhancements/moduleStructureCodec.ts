import type {
  CharacterSingletonBaseValues,
  ClassFeatureSubsystemValueCatalog,
  ClassFeatureSubsystemChoice,
  ClassFeatureModuleActivationMode,
  ClassFeatureModuleCapability,
  ClassFeatureModuleReminder,
  ClassFeatureModuleComposition,
  ClassFeatureSubsystemCounterPolicy,
} from '../types';
import { CharacterScalarDefinition } from '../scalars/scalarDefinitions.generated.ts';
import { isRecord, readValueCatalog, readSubsystemChoice } from '../readModelParsing';
import {
  readModuleEnhancement,
  projectModuleEnhancement,
} from './moduleEnhancementCodec';

const fields = {
  catalog: ['id', 'values'],
  catalogValue: ['value', 'label'],
  choice: ['input', 'options'],
  choiceInput: ['kind', 'label', 'required'],
  choiceOption: ['id', 'label', 'resolution'],
  resolution: ['kind', 'target', 'catalogId', 'direction'],
  mode: ['id', 'label', 'source', 'costs', 'waivesModeId', 'input'],
  source: ['sourceKind', 'sourceId'],
  cost: ['resource', 'operation', 'amount'],
  input: ['id', 'kind', 'label', 'category', 'required', 'enhancements'],
  capability: ['id', 'state'],
  reminder: ['id', 'runtimeModeKind', 'sourceKind', 'sourceId'],
  evolved: ['kind', 'eligibleSourceTiers', 'sourceOptionCount', 'retainsSourceOption',
    'damageBonus', 'sourceTraitBonus', 'evasionBonus', 'damageDieSteps'],
  hybrid: ['kind', 'eligibleSourceTiers', 'sourceOptionCount', 'advantageCount',
    'featureCount', 'additionalActivationCosts'],
  counter: ['id', 'stateField', 'maximumKey', 'markOnDamage', 'unavailableWhenFull', 'recoveries'],
  recovery: ['trigger', 'amount'],
  fixed: ['kind', 'value'],
  matching: ['kind'],
} as const;
type Shape = keyof typeof fields;
const sourceKinds = ['classFeature', 'subclassFoundation', 'subclassCard', 'classHopeFeature'] as const;
const states = ['unavailable', 'hidden', 'retained'] as const;
const stateFields = ['markedHitPoints', 'markedStress', 'hope'] as const;
const triggers = ['long_rest_start', 'primary_downtime_stress_cleared'] as const;

function object(value: unknown, shape: Shape): Record<string, unknown> {
  if (!isRecord(value) || Array.isArray(value)) throw new Error('Expected module structure object');
  if (Object.keys(value).some(key => !(fields[shape] as readonly string[]).includes(key))) {
    throw new Error('Unknown module structure field');
  }
  return value;
}
function text(value: unknown, textMode?: 'verbatim'): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Required module structure string');
  return textMode === 'verbatim' ? value : value.trim();
}
function member<const T extends string>(value: unknown, values: readonly T[]): T {
  const found = values.find(item => item === value);
  if (!found) throw new Error('Invalid module structure enum');
  return found;
}
function finite(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('Expected finite module number');
  return value;
}
function positive(value: unknown): number {
  const number = finite(value);
  if (number <= 0) throw new Error('Expected positive module number');
  return number;
}
function count(value: unknown): number {
  const number = positive(value);
  if (!Number.isInteger(number)) throw new Error('Expected module integer');
  return number;
}
function array<T>(value: unknown, read: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new Error('Expected module array');
  return value.map(read);
}
function nonempty<T>(value: unknown, read: (item: unknown) => T): T[] {
  const result = array(value, read);
  if (!result.length) throw new Error('Empty module array');
  return result;
}
function singleton(value: unknown) {
  const definition = typeof value === 'string' ? CharacterScalarDefinition.tryFromKey(value) : undefined;
  if (!definition?.isSingleton()) throw new Error('Expected registered singleton');
  return definition.key;
}

export function readModuleProfileBaseValues(value: unknown): Partial<CharacterSingletonBaseValues> {
  if (!isRecord(value) || Array.isArray(value)) throw new Error('Expected module base values');
  const result: Record<string, number> = {};
  for (const [key, number] of Object.entries(value)) result[singleton(key)] = finite(number);
  return result;
}
function activationCost(value: unknown): ClassFeatureModuleActivationMode['costs'][number] {
  const entry = object(value, 'cost');
  const amount = count(entry.amount);
  if (entry.resource === 'stress' && entry.operation === 'mark') return { resource: 'stress', operation: 'mark', amount };
  if (entry.resource === 'hope' && entry.operation === 'spend') return { resource: 'hope', operation: 'spend', amount };
  throw new Error('Invalid activation resource/operation');
}
function activationSource(value: unknown, textMode?: 'verbatim'): ClassFeatureModuleActivationMode['source'] {
  const entry = object(value, 'source');
  return { sourceKind: member(entry.sourceKind, sourceKinds), sourceId: text(entry.sourceId, textMode) };
}
function activationInput(value: unknown, textMode?: 'verbatim'): NonNullable<ClassFeatureModuleActivationMode['input']> {
  const entry = object(value, 'input');
  if (entry.kind !== 'singleton_scalar' || entry.required !== true) throw new Error('Invalid activation input');
  return {
    id: text(entry.id, textMode), kind: 'singleton_scalar', label: text(entry.label, textMode),
    category: text(entry.category, textMode), required: true,
    enhancements: nonempty(entry.enhancements, value => readModuleEnhancement(value, textMode)),
  };
}
export function readModuleActivationMode(value: unknown, textMode?: 'verbatim'): ClassFeatureModuleActivationMode {
  const entry = object(value, 'mode');
  return {
    id: text(entry.id, textMode), label: text(entry.label, textMode), source: activationSource(entry.source, textMode),
    costs: nonempty(entry.costs, activationCost),
    ...(entry.waivesModeId === undefined ? {} : { waivesModeId: text(entry.waivesModeId, textMode) }),
    ...(entry.input === undefined ? {} : { input: activationInput(entry.input, textMode) }),
  };
}
export function readModuleCapability(value: unknown, textMode?: 'verbatim'): ClassFeatureModuleCapability {
  const entry = object(value, 'capability');
  return { id: text(entry.id, textMode), state: member(entry.state, states) };
}
export function readModuleReminder(value: unknown, textMode?: 'verbatim'): ClassFeatureModuleReminder {
  const entry = object(value, 'reminder');
  return {
    id: text(entry.id, textMode), runtimeModeKind: member(entry.runtimeModeKind, ['alternateForm']),
    sourceKind: member(entry.sourceKind, sourceKinds), sourceId: text(entry.sourceId, textMode),
  };
}
function compositionHeader(entry: Record<string, unknown>) {
  return { eligibleSourceTiers: nonempty(entry.eligibleSourceTiers, count), sourceOptionCount: count(entry.sourceOptionCount) };
}
function evolved(value: unknown): ClassFeatureModuleComposition {
  const entry = object(value, 'evolved');
  const header = compositionHeader(entry);
  if (header.sourceOptionCount !== 1 || entry.retainsSourceOption !== true) throw new Error('Invalid evolved source');
  return {
    kind: 'evolved', eligibleSourceTiers: header.eligibleSourceTiers, sourceOptionCount: 1,
    retainsSourceOption: true, damageBonus: finite(entry.damageBonus),
    sourceTraitBonus: finite(entry.sourceTraitBonus), evasionBonus: finite(entry.evasionBonus),
    ...(entry.damageDieSteps === undefined ? {} : { damageDieSteps: count(entry.damageDieSteps) }),
  };
}
export function readModuleComposition(value: unknown): ClassFeatureModuleComposition {
  if (!isRecord(value)) throw new Error('Expected composition');
  if (value.kind === 'evolved') return evolved(value);
  if (value.kind !== 'hybrid') throw new Error('Invalid composition kind');
  const entry = object(value, 'hybrid');
  return {
    kind: 'hybrid', ...compositionHeader(entry), advantageCount: count(entry.advantageCount),
    featureCount: count(entry.featureCount), additionalActivationCosts: array(entry.additionalActivationCosts, activationCost),
  };
}
function counterIdentity(entry: Record<string, unknown>, textMode?: 'verbatim'): Pick<ClassFeatureSubsystemCounterPolicy, 'id' | 'maximumKey'> {
  return { id: text(entry.id, textMode), maximumKey: singleton(entry.maximumKey) };
}
function recovery(value: unknown): ClassFeatureSubsystemCounterPolicy['recoveries'][number] {
  const entry = object(value, 'recovery');
  const trigger = member(entry.trigger, triggers);
  if (!isRecord(entry.amount)) throw new Error('Invalid counter amount');
  if (entry.amount.kind === 'matching_amount') {
    object(entry.amount, 'matching');
    return { trigger, amount: { kind: 'matching_amount' } };
  }
  const amount = object(entry.amount, 'fixed');
  if (amount.kind !== 'fixed') throw new Error('Invalid counter amount kind');
  return { trigger, amount: { kind: 'fixed', value: positive(amount.value) } };
}
export function readModuleCounterPolicy(value: unknown, textMode?: 'verbatim'): ClassFeatureSubsystemCounterPolicy {
  const entry = object(value, 'counter');
  const identity = counterIdentity(entry, textMode);
  const stateField = member(entry.stateField, stateFields);
  const recoveries = array(entry.recoveries, recovery);
  if (entry.unavailableWhenFull !== undefined && typeof entry.unavailableWhenFull !== 'boolean') {
    throw new Error('Invalid counter availability');
  }
  return {
    ...identity, stateField, recoveries,
    ...(entry.markOnDamage === undefined ? {} : { markOnDamage: positive(entry.markOnDamage) }),
    ...(entry.unavailableWhenFull === undefined ? {} : { unavailableWhenFull: entry.unavailableWhenFull }),
  };
}

function project(value: unknown, shape: Shape, trims: readonly string[] = []): unknown {
  if (!isRecord(value)) return value;
  return Object.fromEntries(fields[shape].filter(key => value[key] !== undefined).map(key => {
    const field = value[key];
    return [key, trims.includes(key) && typeof field === 'string' ? field.trim() : field];
  }));
}
function mapIfArray(value: unknown, projectItem: (item: unknown) => unknown): unknown {
  return Array.isArray(value) ? value.map(projectItem) : value;
}
function projectInput(value: unknown): unknown {
  const input = project(value, 'input', ['id', 'label', 'category']);
  if (!isRecord(input)) return input;
  return { ...input, enhancements: mapIfArray(input.enhancements, projectModuleEnhancement) };
}
function projectSource(value: unknown): unknown { return project(value, 'source', ['sourceKind', 'sourceId']); }
function projectCost(value: unknown): unknown { return project(value, 'cost'); }
export function projectModuleActivationMode(value: unknown): unknown {
  const entry = project(value, 'mode', ['id', 'label', 'waivesModeId']);
  if (!isRecord(entry)) return entry;
  if (typeof entry.waivesModeId !== 'string' || !entry.waivesModeId) delete entry.waivesModeId;
  return {
    ...entry, source: projectSource(entry.source), costs: mapIfArray(entry.costs, projectCost),
    ...(entry.input === undefined ? {} : { input: projectInput(entry.input) }),
  };
}
export function projectModuleCapability(value: unknown): unknown { return project(value, 'capability', ['id', 'state']); }
export function projectModuleReminder(value: unknown): unknown { return project(value, 'reminder', ['id', 'runtimeModeKind', 'sourceKind', 'sourceId']); }
export function projectModuleComposition(value: unknown): unknown {
  if (!isRecord(value)) return value;
  if (value.kind === 'evolved') return project(value, 'evolved');
  if (value.kind !== 'hybrid') return value;
  const entry = project(value, 'hybrid');
  if (!isRecord(entry)) return entry;
  return { ...entry, additionalActivationCosts: mapIfArray(entry.additionalActivationCosts === undefined ? [] : entry.additionalActivationCosts, projectCost) };
}
function projectRecovery(value: unknown): unknown {
  if (!isRecord(value) || !isRecord(value.amount)) return value;
  const entry = project(value, 'recovery');
  if (!isRecord(entry)) return entry;
  const amount = project(value.amount, value.amount.kind === 'matching_amount' ? 'matching' : 'fixed');
  return { ...entry, trigger: String(value.trigger), amount };
}
function positiveOptional(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}
export function projectModuleCounterPolicy(value: unknown): unknown {
  if (!isRecord(value) || !Array.isArray(value.recoveries)) return value;
  const projected = project(value, 'counter', ['id']);
  if (!isRecord(projected)) return projected;
  try { counterIdentity(projected); } catch { return projected; }
  const stateField = String(value.stateField);
  if (!stateFields.some(field => field === stateField)) return { ...projected, stateField };
  const { markOnDamage: ignoredMark, unavailableWhenFull: ignoredAvailability, ...rest } = projected;
  const mark = positiveOptional(value.markOnDamage);
  return {
    ...rest, stateField, recoveries: value.recoveries.map(projectRecovery),
    ...(mark === undefined ? {} : { markOnDamage: mark }),
    ...(typeof value.unavailableWhenFull === 'boolean' ? { unavailableWhenFull: value.unavailableWhenFull } : {}),
  };
}

function distinct<T>(values: readonly T[], key: (value: T) => string): void {
  if (new Set(values.map(key)).size !== values.length) throw new Error('Duplicate module identity');
}
export function readModuleValueCatalog(value: unknown, textMode?: 'verbatim'): ClassFeatureSubsystemValueCatalog {
  const entry = object(value, 'catalog');
  array(entry.values, item => object(item, 'catalogValue'));
  const parsed = readValueCatalog(entry);
  if (!parsed) throw new Error('Invalid module catalog');
  distinct(parsed.values, item => String(item.value));
  if (textMode !== 'verbatim') return parsed;
  return { id: text(entry.id, textMode), values: array(entry.values, raw => {
    const item = object(raw, 'catalogValue');
    return { value: finite(item.value), label: text(item.label, textMode) };
  }) };
}
export function readModuleSubsystemChoice(value: unknown, textMode?: 'verbatim'): ClassFeatureSubsystemChoice {
  const entry = object(value, 'choice');
  object(entry.input, 'choiceInput');
  array(entry.options, raw => {
    const option = object(raw, 'choiceOption');
    object(option.resolution, 'resolution');
    return option;
  });
  const parsed = readSubsystemChoice(entry);
  if (!parsed) throw new Error('Invalid module choice');
  distinct(parsed.options, option => option.id);
  if (textMode !== 'verbatim') return parsed;
  const input = object(entry.input, 'choiceInput');
  if (input.kind !== 'choice' || input.required !== true) throw Error('Invalid strict choice input');
  return { input: { kind: 'choice', required: true, label: text(input.label, textMode) },
    options: array(entry.options, raw => verbatimChoiceOption(raw)) };
}
function verbatimChoiceOption(value: unknown): ClassFeatureSubsystemChoice['options'][number] {
  const option = object(value, 'choiceOption'), resolution = object(option.resolution, 'resolution');
  if (resolution.kind !== 'scalar_step') throw Error('Invalid strict choice resolution');
  const direction = resolution.direction;
  if (direction !== -1 && direction !== 1) throw Error('Invalid strict choice direction');
  return { id: text(option.id, 'verbatim'), label: text(option.label, 'verbatim'), resolution: {
    kind: 'scalar_step', target: singleton(resolution.target), catalogId: text(resolution.catalogId, 'verbatim'), direction,
  } };
}
