import type {
  AlternateFormCustomFormInput,
  AlternateFormTemplateCloneInput,
  CharacterAlternateFormCompositionSelection,
  CharacterAlternateFormFeatureSelection,
  CharacterAlternateFormCustomForm,
  CharacterAlternateFormCustomization,
} from './types.ts';
import { readStoredPortraitMetadata } from './notesPortrait.ts';
import { stableStructuralEqual } from './managers/structuralEquality.ts';
import { CharacterScalarDefinition } from './scalars/scalarDefinitions.generated.ts';

const FORM_KEYS = ['templateId', 'composition', 'customization'] as const;
const COMPOSITION_KEYS = ['componentTemplateIds', 'advantageIds', 'featureSelections'] as const;
const CUSTOMIZATION_KEYS = ['name', 'appearance', 'notes', 'attackDescription'] as const;

function cloneData<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function hasExactKeys(record: Record<string, unknown>, keys: readonly string[]): boolean {
  const allowed = new Set(keys);
  return Object.keys(record).every((key) => allowed.has(key))
    && keys.every((key) => key in record);
}

function normalizeText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function normalizeOptionalText(value: unknown): string | undefined | null {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') return null;
  return value.trim() || undefined;
}

function readUniqueIds(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const ids = value.map(normalizeText);
  if (ids.some((id) => !id)) return null;
  const normalized = ids as string[];
  return new Set(normalized).size === normalized.length ? normalized : null;
}

function readFeatureSelections(value: unknown): CharacterAlternateFormFeatureSelection[] | null {
  if (!Array.isArray(value)) return null;
  const selections = value.flatMap((entry) => {
    if (!isRecord(entry) || !hasExactKeys(entry, ['componentTemplateId', 'featureId'])) return [];
    const componentTemplateId = normalizeText(entry.componentTemplateId);
    const featureId = normalizeText(entry.featureId);
    return componentTemplateId && featureId ? [{ componentTemplateId, featureId }] : [];
  });
  if (selections.length !== value.length) return null;
  const identities = selections.map((entry) => `${entry.componentTemplateId}\u0000${entry.featureId}`);
  return new Set(identities).size === identities.length ? selections : null;
}

function readComposition(value: unknown): CharacterAlternateFormCompositionSelection | null | false {
  if (value === null) return null;
  if (!isRecord(value) || !hasExactKeys(value, COMPOSITION_KEYS)) return false;
  const componentTemplateIds = readUniqueIds(value.componentTemplateIds);
  const advantageIds = readUniqueIds(value.advantageIds);
  const featureSelections = readFeatureSelections(value.featureSelections);
  return componentTemplateIds && advantageIds && featureSelections
    ? { componentTemplateIds, advantageIds, featureSelections }
    : false;
}

function hasCompositionSelections(
  componentTemplateIds: string[],
  advantageIds: string[],
  featureSelections: CharacterAlternateFormFeatureSelection[],
): boolean {
  return componentTemplateIds.length + advantageIds.length + featureSelections.length > 0;
}

function readCustomization(value: unknown): CharacterAlternateFormCustomization | null {
  if (!isRecord(value) || Object.keys(value).some((key) => !CUSTOMIZATION_KEYS.includes(key as never))) return null;
  const fields = {
    name: normalizeOptionalText(value.name),
    appearance: normalizeOptionalText(value.appearance),
    notes: normalizeOptionalText(value.notes),
    attackDescription: normalizeOptionalText(value.attackDescription),
  };
  if (Object.values(fields).some((entry) => entry === null)) return null;
  return Object.fromEntries(
    Object.entries(fields).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
}

export function normalizeAlternateFormCustomFormInput(input: unknown): AlternateFormCustomFormInput | null {
  if (!isRecord(input) || !hasExactKeys(input, FORM_KEYS)) return null;
  const templateId = normalizeText(input.templateId);
  const composition = readComposition(input.composition);
  const customization = readCustomization(input.customization);
  return templateId && composition !== false && customization
    ? cloneData({ templateId, composition, customization })
    : null;
}

export function isStoredAlternateFormCustomFormValid(
  form: unknown,
): form is CharacterAlternateFormCustomForm {
  if (!isRecord(form)) return false;
  const { id, portrait, ...input } = form;
  if ('portrait' in form && !readStoredPortraitMetadata(portrait)) return false;
  const normalized = normalizeAlternateFormCustomFormInput(input);
  return Boolean(normalizeText(id) && normalized && stableStructuralEqual(normalized, input));
}

export function createCustomFormFromTemplateSelection(
  input: AlternateFormTemplateCloneInput,
): AlternateFormCustomFormInput | null {
  if (!isRecord(input)) return null;
  const allowed = new Set(['templateId', 'componentTemplateIds', 'advantageIds', 'featureSelections']);
  if (Object.keys(input).some((key) => !allowed.has(key))) return null;
  return createCustomFormFromValidatedTemplateSelection(input);
}

function createCustomFormFromValidatedTemplateSelection(
  input: AlternateFormTemplateCloneInput,
): AlternateFormCustomFormInput | null {
  const templateId = normalizeText(input.templateId);
  const componentTemplateIds = readUniqueIds(input.componentTemplateIds ?? []);
  const advantageIds = readUniqueIds(input.advantageIds ?? []);
  const featureSelections = readFeatureSelections(input.featureSelections ?? []);
  if (!templateId || !componentTemplateIds || !advantageIds || !featureSelections) return null;
  return {
    templateId,
    composition: hasCompositionSelections(componentTemplateIds, advantageIds, featureSelections)
      ? { componentTemplateIds, advantageIds, featureSelections }
      : null,
    customization: {},
  };
}

export function resolveAlternateFormScalarDefinition(value: string) {
  const byKey = CharacterScalarDefinition.tryFromKey(value);
  if (byKey?.isSingleton()) return byKey;
  const normalized = value.trim().toLocaleLowerCase();
  return CharacterScalarDefinition.singletonDefinitions.find((definition) => (
    definition.displayName.toLocaleLowerCase() === normalized
  ));
}
