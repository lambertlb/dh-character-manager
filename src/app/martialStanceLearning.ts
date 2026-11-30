import type {
  CharacterFeatureBuildChoice,
  CharacterFeatureBuildChoiceIdentity,
  CharacterStanceSelection,
  CharacterTraitId,
  LevelingStancePick,
  LevelingTierDefinition,
  ClassPackReadModelSubclass,
  StanceCatalog,
} from './types.ts';
import { CharacterScalarDefinition } from './scalars/scalarDefinitions.generated.ts';

export const FOUNDATION_STANCE_CHOICE_IDS = ['learn-stance-1', 'learn-stance-2'] as const;
export const PRIMARY_STANCE_GRANT_LEVEL = 1;
export const MARTIAL_FOCUS_MAXIMUM = 6;
export const MARTIAL_STANCE_SOURCE = { sourceKind: 'martial-stance', sourceId: 'active-martial-stance' } as const;

export function isMartialStanceTraitId(value: unknown): value is CharacterTraitId {
  return typeof value === 'string' && CharacterScalarDefinition.tryFromKey('trait.' + value)?.category === 'trait';
}

export function isFoundationStanceChoice(id: string): boolean {
  return FOUNDATION_STANCE_CHOICE_IDS.some(choiceId => choiceId === id);
}

export function findStanceFoundation(subclass: ClassPackReadModelSubclass): string | undefined {
  return subclass.features.find(feature => feature.kind === 'foundation')?.id;
}

export function getFoundationStanceIds(
  subclass: ClassPackReadModelSubclass,
  choices: readonly CharacterFeatureBuildChoice[],
  except?: CharacterFeatureBuildChoiceIdentity,
): string[] {
  const foundationId = findStanceFoundation(subclass);
  return choices.flatMap(choice => {
    if (choice.sourceKind !== 'subclass' || choice.sourceId !== subclass.id || choice.featureId !== foundationId) return [];
    if (!isFoundationStanceChoice(choice.buildChoiceId) || choice.buildChoiceId === except?.buildChoiceId) return [];
    return typeof choice.value === 'string' ? [choice.value] : [];
  });
}

export function getEligibleStances(
  catalog: StanceCatalog,
  tier: number,
  unavailable: readonly string[],
): StanceCatalog['stances'] {
  return catalog.stances.filter(stance => stance.tier <= tier && !unavailable.includes(stance.id));
}

export function readStancePicks(
  catalog: StanceCatalog,
  tiers: readonly LevelingTierDefinition[],
  earnedLevels: readonly number[],
  foundationIds: readonly string[],
  selections: readonly CharacterStanceSelection[],
): LevelingStancePick[] {
  const learned = new Set(foundationIds);
  const picks = earnedLevels.map(level => {
    const tier = tiers.find(row => level >= row.levelRange[0] && level <= row.levelRange[1])?.tier ?? 1;
    const selection = selections.find(entry => entry.level === level && entry.moduleId === catalog.moduleId);
    const available = getEligibleStances(catalog, tier, [...learned]);
    const stanceId = available.find(stance => stance.id === selection?.stanceId)?.id ?? null;
    if (stanceId) learned.add(stanceId);
    return { level, tier, stanceId };
  });
  return picks.map(({ level, tier, stanceId }) => ({
    level,
    stanceId,
    options: getEligibleStances(catalog, tier, [...learned].filter(id => id !== stanceId)),
  }));
}
