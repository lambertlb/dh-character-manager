import type {
  EnhancementTemplateAmount,
  WeaponAttackTrait,
  WeaponDamage,
  ScalarEnhancementOperation,
} from './types.ts';
import { CharacterScalarDefinition } from './scalars/scalarDefinitions.generated.ts';
import {
  humanizeLabel,
  isRecord,
  readOptionalString,
} from './readModelParsing.ts';

type UnknownRecord = { [key: string]: unknown };

const RESOURCE_EFFECT_TARGET_LABELS: Record<string, string> = {
  'resource.current_armor_slots': 'Armor Slots',
  'resource.current_hit_points': 'Hit Points',
  'resource.current_stress': 'Stress',
  'resource.hope': 'Hope',
};

const RESOURCE_EFFECT_VERBS: Partial<Record<string, Partial<Record<ScalarEnhancementOperation, string>>>> = {
  'resource.current_hit_points': {
    add: 'restore',
    subtract: 'mark',
  },
  'resource.current_stress': {
    add: 'mark',
    subtract: 'clear',
  },
  'resource.current_armor_slots': {
    add: 'mark',
    subtract: 'clear',
  },
};

function formatEquipmentEffectTarget(value: string): string {
  return CharacterScalarDefinition.tryFromKey(value)?.displayName
    ?? RESOURCE_EFFECT_TARGET_LABELS[value]
    ?? humanizeLabel(value);
}

function formatEnhancementAmountMagnitude(amount: EnhancementTemplateAmount): string {
  return amount.kind === 'dice'
    ? `${amount.count}d${amount.dieSize}`
    : amount.kind === 'fixed' ? String(Math.abs(amount.value)) : formatEquipmentEffectTarget(amount.target);
}

function formatSignedEnhancementAmount(
  operation: ScalarEnhancementOperation,
  amount: EnhancementTemplateAmount,
): string {
  if (amount.kind === 'dice') {
    return `${operation === 'subtract' ? '-' : '+'}${amount.count}d${amount.dieSize}`;
  }

  if (amount.kind === 'scalar_lookup') {
    return `${operation === 'subtract' ? '-' : '+'}{${amount.target}}`;
  }
  const value = operation === 'subtract' ? -amount.value : amount.value;
  return operation === 'set' ? `set ${value}` : `${value >= 0 ? '+' : ''}${value}`;
}

function formatCanonicalEffectLine(
  target: string,
  operation: ScalarEnhancementOperation,
  amount: EnhancementTemplateAmount,
): string {
  const resourceVerb = RESOURCE_EFFECT_VERBS[target]?.[operation];

  if (resourceVerb) {
    return `${resourceVerb} ${formatEnhancementAmountMagnitude(amount)} ${formatEquipmentEffectTarget(target)}`;
  }

  return `${formatSignedEnhancementAmount(operation, amount)} ${formatEquipmentEffectTarget(target)}`;
}

function readLegacyModifierEffectLine(target: string, value: unknown): string | null {
  const legacyValue = typeof value === 'number' && Number.isFinite(value) ? value : null;
  return legacyValue !== null
    ? `${legacyValue >= 0 ? '+' : ''}${legacyValue} ${formatEquipmentEffectTarget(target)}`
    : null;
}

function readCanonicalEffectLine(effect: UnknownRecord): string | null {
  const target = readOptionalString(effect.target) ?? readOptionalString(effect.stat);
  const amount = readEnhancementAmount(effect.amount);

  if (!target) {
    return null;
  }

  if (amount) {
    const operation = effect.operation === 'subtract' || effect.operation === 'set'
      ? effect.operation
      : 'add';
    return formatCanonicalEffectLine(target, operation, amount);
  }

  return effect.type === 'modifier' ? readLegacyModifierEffectLine(target, effect.value) : null;
}

function readEnhancementAmount(value: unknown): EnhancementTemplateAmount | null {
  if (!isRecord(value)) {
    return null;
  }
  const readers: Partial<Record<string, () => EnhancementTemplateAmount | null>> = {
    fixed: () => readFixedEnhancementAmount(value),
    dice: () => readDiceEnhancementAmount(value),
    scalar_lookup: () => readScalarLookupEnhancementAmount(value),
  };
  return typeof value.kind === 'string' ? readers[value.kind]?.() ?? null : null;
}

function readFixedEnhancementAmount(value: UnknownRecord): EnhancementTemplateAmount | null {
  return typeof value.value === 'number' && Number.isFinite(value.value)
    ? { kind: 'fixed', value: value.value }
    : null;
}

function readDiceEnhancementAmount(value: UnknownRecord): EnhancementTemplateAmount | null {
  const validDieSizes = new Set([4, 6, 8, 10, 12, 20]);
  return typeof value.count === 'number' && validDieSizes.has(Number(value.dieSize))
    ? { kind: 'dice', count: value.count, dieSize: value.dieSize as 4 | 6 | 8 | 10 | 12 | 20 }
    : null;
}

function readScalarLookupEnhancementAmount(value: UnknownRecord): EnhancementTemplateAmount | null {
  if (typeof value.target !== 'string') {
    return null;
  }
  const definition = CharacterScalarDefinition.tryFromKey(value.target);
  return definition?.isSingleton() ? { kind: 'scalar_lookup', target: definition.key } : null;
}

function readEquipmentEnhancementEffectLine(effect: unknown): string[] {
  if (!isRecord(effect)) {
    return [];
  }

  if (effect.type === 'modifier' || effect.type === 'resource_change') {
    const line = readCanonicalEffectLine(effect);
    return line ? [line] : [];
  }

  const rule = readOptionalString(effect.rule);
  return rule ? [humanizeLabel(rule)] : [];
}

function readEquipmentEnhancementEffectLines(enhancement: UnknownRecord): string[] {
  return Array.isArray(enhancement.effects)
    ? enhancement.effects.flatMap(readEquipmentEnhancementEffectLine)
    : [];
}

function readEquipmentEnhancementSourceText(enhancement: UnknownRecord): string | null {
  return readOptionalString(enhancement.sourceText);
}

export function formatEquipmentEnhancementSummary(enhancement: UnknownRecord): string | null {
  const sourceText = readEquipmentEnhancementSourceText(enhancement);
  if (sourceText) {
    return sourceText;
  }

  const effectLines = readEquipmentEnhancementEffectLines(enhancement);
  return effectLines.length > 0 ? effectLines.join('; ') : null;
}

export function createEquipmentEnhancementDetailLines(enhancement: UnknownRecord): string[] {
  const summary = formatEquipmentEnhancementSummary(enhancement);
  return summary ? [summary] : [];
}

function readEquipmentDescription(record: UnknownRecord): string | null {
  return readOptionalString(record.description) ?? readOptionalString(record.text);
}

export function createEquipmentEnhancementRecordDetailLines(record: UnknownRecord): string[] {
  const enhancementDetailLines = Array.isArray(record.enhancements)
    ? record.enhancements.flatMap((enhancement): string[] => (
      isRecord(enhancement) ? createEquipmentEnhancementDetailLines(enhancement) : []
    ))
    : [];
  const description = readEquipmentDescription(record);

  return description && !enhancementDetailLines.includes(description)
    ? [description, ...enhancementDetailLines]
    : enhancementDetailLines;
}

export function formatWeaponAttackTrait(trait: WeaponAttackTrait): string {
  return trait.kind === 'fixed' ? humanizeLabel(trait.traitId) : humanizeLabel(trait.kind);
}

export function formatWeaponDamage(damage: WeaponDamage, proficiency?: number): string {
  const terms = damage.terms.map((term) => {
    const count = term.dicePerProficiency * (proficiency ?? 1);
    return `${count === 1 && proficiency === undefined ? '' : count}${term.die}`;
  }).join('+');
  return `${terms}${damage.modifier === 0 ? '' : `${damage.modifier > 0 ? '+' : ''}${damage.modifier}`}`;
}
