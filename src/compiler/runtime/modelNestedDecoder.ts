import { readAdvancingActionDie } from '../reconstruction/advancingActionDie';
import type {
  PackFeatureRecord, PackActionFeatureRecord, PackAncestryFeatureRecord, PackBuildChoiceRecord,
  PackStartingInventoryRecord, PackExternalFeatureSourceRecord,
} from '../contracts/records';
import type { EquipmentGrant, WeaponAttackTrait, WeaponDamage, StartingItemGrant, CharacterTraitId } from '../../app/types';
import { normalizeInspectedEnhancementTemplateRecords } from '../../app/enhancements/enhancementTemplateCodec';
import { readPackFeatureActionRecord } from '../../app/enhancements/featureActionCodec';
import { readModuleEnhancement, readModuleEnhancementRequest } from '../../app/enhancements/moduleEnhancementCodec';
import { readWeaponDamageTerm } from '../../app/readModelParsing';

/** Import-boundary primitives; every returned field has been checked, never projected away. */
export function modelObject(value: unknown, required: readonly string[], optional: readonly string[] = []): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Expected model object');
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) throw Error('Expected plain model object');
  const keys = Reflect.ownKeys(value);
  if (keys.some(key => typeof key !== 'string' || ![...required, ...optional].includes(key))) throw Error('Unknown model field');
  if (required.some(key => !Object.hasOwn(value, key))) throw Error('Missing model field');
  return value as Record<string, unknown>;
}
export function modelString(value: unknown): string {
  if (typeof value !== 'string') throw Error('Expected model string');
  return value;
}
export function modelIdentity(value: unknown): string {
  const text = modelString(value);
  if (!text.trim()) throw Error('Expected nonempty model string');
  return text;
}
export function modelNumber(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw Error('Expected finite model number');
  return value;
}
export function modelInteger(value: unknown, minimum = 0): number {
  const number = modelNumber(value);
  if (!Number.isInteger(number) || number < minimum) throw Error('Expected model integer');
  return number;
}
export function modelBoolean(value: unknown): boolean {
  if (typeof value !== 'boolean') throw Error('Expected model boolean');
  return value;
}
export function modelMember<const T extends string | number | boolean>(value: unknown, members: readonly T[]): T {
  const found = members.find(member => member === value);
  if (found === undefined) throw Error('Invalid model variant');
  return found;
}
export function modelArray<T>(value: unknown, read: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) throw Error('Expected model array');
  if (Array.from({length:value.length},(_,index)=>index).some(index=>!Object.hasOwn(value,index))) throw Error('Sparse model array');
  return value.map(read);
}
export function modelOptional<K extends string, T>(value: Record<string, unknown>, key: K, read: (item: unknown) => T): Partial<Record<K, T>> {
  if (!Object.hasOwn(value, key)) return {};
  return { [key]: read(value[key]) } as Record<K, T>;
}
export const modelStrings = (value: unknown): string[] => modelArray(value, modelString);
export const modelIds = (value: unknown): string[] => modelArray(value, modelIdentity);
export const modelTrait = (value: unknown): CharacterTraitId => modelMember(value, ['agility', 'strength', 'finesse', 'instinct', 'presence', 'knowledge']);

export function modelFeature(value: unknown, requiredId = false): PackFeatureRecord {
  const v = modelObject(value, ['name', 'text', ...(requiredId ? ['id'] : [])], ['id', 'enhancements']);
  return { name: modelIdentity(v.name), text: modelString(v.text),
    ...modelOptional(v, 'id', modelIdentity),
    ...modelOptional(v, 'enhancements', raw => normalizeInspectedEnhancementTemplateRecords(modelArray(raw, item => item), 'verbatim')) };
}
export function modelActionFields(v: Record<string, unknown>): Pick<PackActionFeatureRecord, 'runtimeActions' | 'buildChoices'> {
  return { ...modelOptional(v, 'runtimeActions', raw => modelArray(raw, item => {
      const action = readPackFeatureActionRecord(item, 'verbatim');
      if (action.advancingDie && JSON.stringify(action.advancingDie) !== JSON.stringify(readAdvancingActionDie(action.sourceText, modelIdentity(v.id) + ':' + action.id))) throw Error('Advancing die must match its authored rule');
      return action;
    })),
    ...modelOptional(v, 'buildChoices', raw => modelArray(raw, modelBuildChoice)) };
}
export function modelAncestryFeature(value: unknown): PackAncestryFeatureRecord {
  const v = modelObject(value, ['id', 'name', 'text'], ['enhancements', 'enhancementRequestTemplates']);
  return { ...modelFeature({ id: v.id, name: v.name, text: v.text, ...modelOptional(v, 'enhancements', raw => raw) }, true),
    id: modelIdentity(v.id), ...modelOptional(v, 'enhancementRequestTemplates', raw => modelArray(raw, item => readModuleEnhancementRequest(item, 'verbatim'))) };
}
export function modelModuleFeature(value: unknown): PackExternalFeatureSourceRecord {
  const v = modelObject(value, ['id', 'name', 'text'], ['enhancements']);
  return { id: modelIdentity(v.id), name: modelIdentity(v.name), text: modelString(v.text),
    ...modelOptional(v, 'enhancements', raw => modelArray(raw, item => readModuleEnhancement(item, 'verbatim'))) };
}
function buildBase(v: Record<string, unknown>) {
  const id = modelIdentity(v.id);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(id)) throw Error('Invalid build choice ID');
  return { id, label: modelIdentity(v.label), sourceText: modelString(v.sourceText), required: modelBoolean(v.required) };
}
function buildOption(value: unknown) {
  const v = modelObject(value, ['id', 'label', 'value']);
  const id = modelIdentity(v.id);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(id)) throw Error('Invalid build option ID');
  return { id, label: modelIdentity(v.label), value: modelIdentity(v.value) };
}
export function modelBuildChoice(value: unknown): PackBuildChoiceRecord {
  const raw = modelObject(value, ['id', 'label', 'kind', 'sourceText', 'required'], ['min', 'max', 'step', 'options']);
  if (raw.kind === 'single_select') {
    const v = modelObject(raw, ['id', 'label', 'kind', 'sourceText', 'required', 'options']);
    const options = modelArray(v.options, buildOption);
    if (!options.length) throw Error('Empty build options');
    return { ...buildBase(v), kind: 'single_select', options };
  }
  const v = modelObject(raw, ['id', 'label', 'kind', 'sourceText', 'required', 'min', 'max', 'step']);
  modelMember(v.kind, ['number']);
  const min = modelNumber(v.min), max = modelNumber(v.max), step = modelInteger(v.step, 1);
  if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) throw Error('Invalid numeric build bounds');
  return { ...buildBase(v), kind: 'number', min, max, step };
}
export function modelGrant(value: unknown): StartingItemGrant {
  const raw = modelObject(value, ['kind'], ['itemId', 'quantity', 'handfuls']);
  if (raw.kind === 'item') {
    const v = modelObject(raw, ['kind', 'itemId', 'quantity']);
    return { kind: 'item', itemId: modelIdentity(v.itemId), quantity: modelInteger(v.quantity, 1) };
  }
  const v = modelObject(raw, ['kind', 'handfuls']);
  modelMember(v.kind, ['gold']);
  return { kind: 'gold', handfuls: modelInteger(v.handfuls, 1) };
}
export function modelInventory(value: unknown): PackStartingInventoryRecord {
  const v = modelObject(value, ['take', 'choices'], ['guidance']);
  return { take: modelArray(v.take, modelGrant), choices: modelArray(v.choices, raw => {
    const c = modelObject(raw, ['id', 'choose', 'options', 'label']);
    const options = modelArray(c.options, modelGrant), choose = modelInteger(c.choose, 1);
    if (choose > options.length) throw Error('Inventory selection exceeds options');
    return { id: modelIdentity(c.id), label: modelString(c.label), choose, options };
  }), ...modelOptional(v, 'guidance', modelStrings) };
}
export function modelEquipmentGrant(value: unknown): EquipmentGrant {
  const v = modelObject(value, ['id', 'kind', 'equipmentId', 'condition', 'effectiveSlot']);
  const condition = modelObject(v.condition, ['kind']);
  return { id: modelIdentity(v.id), kind: modelMember(v.kind, ['weapon']), equipmentId: modelIdentity(v.equipmentId),
    effectiveSlot: modelMember(v.effectiveSlot, ['primary']), condition: { kind: modelMember(condition.kind, ['no_active_weapons']) } };
}
export function modelAttackTrait(value: unknown): WeaponAttackTrait {
  const raw = modelObject(value, ['kind'], ['traitId']);
  if (raw.kind === 'fixed') {
    const v = modelObject(raw, ['kind', 'traitId']);
    return { kind: 'fixed', traitId: modelTrait(v.traitId) };
  }
  const v = modelObject(raw, ['kind']);
  return { kind: modelMember(v.kind, ['any', 'spellcast']) };
}
export function modelDamage(value: unknown): WeaponDamage {
  const v = modelObject(value, ['terms', 'modifier', 'type']);
  const terms = modelArray(v.terms, raw => {
    const term = modelObject(raw, ['die', 'dicePerProficiency']);
    const parsed = readWeaponDamageTerm(term);
    if (!parsed) throw Error('Invalid weapon damage term');
    return { die: modelIdentity(term.die), dicePerProficiency: parsed.dicePerProficiency };
  });
  return { terms, modifier: modelNumber(v.modifier), type: modelMember(v.type, ['physical', 'magic', 'physical-or-magic']) };
}
