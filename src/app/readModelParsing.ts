import { CharacterScalarDefinition } from './scalars/scalarDefinitions.generated.ts';
import type { EquipmentGrant, CharacterTraitId, WeaponAttackTrait, WeaponDamage, ClassFeatureSubsystemChoice, ClassFeatureSubsystemValueCatalog } from './types.ts';
export function humanizeLabel(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[:/_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((entry): entry is string => typeof entry === 'string');
}

export function readLevelRange(value: unknown): [number, number] | null {
  if (!Array.isArray(value) || value.length !== 2) {
    return null;
  }

  const [start, end] = value;

  if (typeof start !== 'number' || typeof end !== 'number') {
    return null;
  }

  return [start, end];
}

export function normalizeChoiceCaption(caption: string): string {
  return caption
    .replace(/\bChoose two options\b/i, 'Choose options')
    .replace(/\bChoose Two Options\b/g, 'Choose Options');
}

export function readOptionalString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

export function readNamedLookup(
  value: unknown,
  idKey: string = 'id',
  nameKey: string = 'name',
): Map<string, string> {
  if (!Array.isArray(value)) {
    return new Map<string, string>();
  }

  const lookup = new Map<string, string>();

  for (const entry of value) {
    if (!isRecord(entry)) {
      continue;
    }

    const id = readOptionalString(entry[idKey]);
    const name = readOptionalString(entry[nameKey]);

    if (id && name) {
      lookup.set(id, name);
    }
  }

  return lookup;
}

export function joinNamedIds(ids: string[], lookup: Map<string, string>): string[] {
  return ids.map((id) => lookup.get(id) ?? id);
}

export function formatSignedValue(value: number): string {
  return value >= 0 ? `+${value}` : String(value);
}

export function readWeaponAttackTrait(value: unknown): WeaponAttackTrait | undefined {
  if (!isRecord(value)) return undefined;
  if (value.kind === 'any' || value.kind === 'spellcast') return { kind: value.kind };
  if (value.kind !== 'fixed' || typeof value.traitId !== 'string') return undefined;
  const traits: readonly string[] = ['agility', 'strength', 'finesse', 'instinct', 'presence', 'knowledge'];
  return traits.includes(value.traitId) ? { kind: 'fixed', traitId: value.traitId as CharacterTraitId } : undefined;
}

export function readWeaponDamageTerm(value: unknown): WeaponDamage['terms'][number] | undefined {
  if (!isRecord(value) || typeof value.die !== 'string') return undefined;
  if (!['d4', 'd6', 'd8', 'd10', 'd12', 'd20'].includes(value.die)) return undefined;
  if (typeof value.dicePerProficiency !== 'number' || !Number.isInteger(value.dicePerProficiency) || value.dicePerProficiency < 1) return undefined;
  return { die: value.die, dicePerProficiency: value.dicePerProficiency };
}

/** Syntax only; callers validate canonical term semantics and their actual type. */
export function parseWeaponDamageExpression(value:unknown):Pick<WeaponDamage,'terms'|'modifier'>|undefined {
 if(typeof value!=='string')return undefined;
 const match=/^(\d*d(?:4|6|8|10|12|20)(?:\+\d*d(?:4|6|8|10|12|20))*)([+-]\d+)?$/.exec(value.trim());if(!match)return undefined;
 return {terms:match[1].split('+').map(term=>{const [count,size]=term.split('d');return {die:'d'+size,dicePerProficiency:count===''?1:Number(count)};}),modifier:Number(match[2]??0)};
}

export function readWeaponDamage(value: unknown): WeaponDamage | undefined {
  if (!isRecord(value) || !Array.isArray(value.terms) || value.terms.length === 0) return undefined;
  if (!Number.isInteger(value.modifier)) return undefined;
  if (typeof value.type !== 'string' || !['physical', 'magic', 'physical-or-magic'].includes(value.type)) return undefined;
  const terms = value.terms.map(readWeaponDamageTerm);
  if (terms.some((term) => !term)) return undefined;
  return { terms: terms as WeaponDamage['terms'], modifier: value.modifier as number, type: value.type as WeaponDamage['type'] };
}

export function readSubsystemChoice(value: unknown): ClassFeatureSubsystemChoice | null {
  if (!isRecord(value) || !isRecord(value.input) || value.input.kind !== 'choice'
    || value.input.required !== true || !Array.isArray(value.options)) return null;
  const label = readOptionalString(value.input.label);
  if (!label) return null;
  const options = value.options.flatMap(readSubsystemChoiceOption);
  return options.length === value.options.length
    ? { input: { kind: 'choice', label, required: true }, options }
    : null;
}

function readSubsystemChoiceOption(value: unknown): ClassFeatureSubsystemChoice['options'] {
  if (!isRecord(value)) return [];
  const id = readOptionalString(value.id);
  const label = readOptionalString(value.label);
  const resolution = readScalarStepResolution(value.resolution);
  return id && label && resolution ? [{ id, label, resolution }] : [];
}

function readScalarStepResolution(
  value: unknown,
): ClassFeatureSubsystemChoice['options'][number]['resolution'] | null {
  if (!isRecord(value) || value.kind !== 'scalar_step') return null;
  const catalogId = readOptionalString(value.catalogId);
  const definition = typeof value.target === 'string'
    ? CharacterScalarDefinition.tryFromKey(value.target) : undefined;
  const direction = value.direction;
  if (!catalogId || !definition?.isSingleton()) return null;
  if (direction !== -1 && direction !== 1) return null;
  return { kind: 'scalar_step', target: definition.key, catalogId, direction };
}

export function readValueCatalog(value: unknown): ClassFeatureSubsystemValueCatalog | null {
  if (!isRecord(value) || !Array.isArray(value.values)) return null;
  const id = readOptionalString(value.id);
  const values = value.values.flatMap((entry): ClassFeatureSubsystemValueCatalog['values'] => {
    if (!isRecord(entry)) return [];
    const label = readOptionalString(entry.label);
    return label && typeof entry.value === 'number' && Number.isFinite(entry.value)
      ? [{ value: entry.value, label }] : [];
  });
  return id && values.length === value.values.length ? { id, values } : null;
}

export function readEquipmentGrant(value: unknown): EquipmentGrant[] {
  if (!isRecord(value)) return [];
  const id = readOptionalString(value.id);
  const equipmentId = readOptionalString(value.equipmentId);
  if (!id || !equipmentId || value.kind !== 'weapon' || value.effectiveSlot !== 'primary') return [];
  if (!isRecord(value.condition) || value.condition.kind !== 'no_active_weapons') return [];
  return [{ id, equipmentId, kind: 'weapon', condition: { kind: 'no_active_weapons' }, effectiveSlot: 'primary' }];
}
