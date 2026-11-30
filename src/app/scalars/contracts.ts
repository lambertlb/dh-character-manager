import type { RecordCharacterScalarKey } from './CharacterScalarKey';
import type {
  RecordTargetDefinitionKey,
  StaticCharacterScalarKey,
  StaticScalarAddress,
} from './scalarDefinitions.generated';

export type {
  RecordCharacterScalarKey,
  RecordTargetDefinitionKey,
  StaticCharacterScalarKey,
  StaticScalarAddress,
};

export type CharacterScalarKey = StaticCharacterScalarKey | RecordCharacterScalarKey;

export type CharacterSingletonBaseValues = Readonly<{
  [Key in StaticScalarAddress]: number;
}>;

export type CharacterPlayBaseIndex = ReadonlyMap<CharacterScalarKey, number>;

export interface FixedEnhancementAmount {
  readonly kind: 'fixed';
  readonly value: number;
}

export interface DiceEnhancementAmount {
  readonly kind: 'dice';
  readonly count: number;
  readonly dieSize: 4 | 6 | 8 | 10 | 12 | 20;
}

export interface ScalarLookupEnhancementAmount {
  readonly kind: 'scalar_lookup';
  readonly target: StaticCharacterScalarKey;
}

export type AppliedEnhancementAmount = FixedEnhancementAmount;

export type EnhancementTemplateAmount =
  | FixedEnhancementAmount
  | DiceEnhancementAmount
  | ScalarLookupEnhancementAmount;

export type ScalarEnhancementOperation = 'add' | 'subtract' | 'set';

export interface SelectedScalarTemplateTarget {
  readonly kind: 'selected_target';
}

export type ScalarEnhancementTemplateTarget =
  | StaticCharacterScalarKey
  | RecordTargetDefinitionKey
  | SelectedScalarTemplateTarget;

interface ScalarEnhancementTemplateBase {
  readonly type: 'modifier';
  readonly target: ScalarEnhancementTemplateTarget;
}

export interface AddSubtractScalarEnhancementTemplate extends ScalarEnhancementTemplateBase {
  readonly operation: 'add' | 'subtract';
  readonly amount: EnhancementTemplateAmount;
}

export interface SetScalarEnhancementTemplate extends ScalarEnhancementTemplateBase {
  readonly operation: 'set';
  readonly amount: FixedEnhancementAmount;
}

export type ScalarEnhancementTemplate =
  | AddSubtractScalarEnhancementTemplate
  | SetScalarEnhancementTemplate;

export interface AppliedScalarContribution {
  readonly target: CharacterScalarKey;
  readonly operation: ScalarEnhancementOperation;
  readonly amount: AppliedEnhancementAmount;
}

export interface ScalarContributionBreakdown {
  readonly contributionId: string;
  readonly sourceKind: string;
  readonly sourceId: string;
  readonly operation: ScalarEnhancementOperation;
  readonly amount: AppliedEnhancementAmount;
}

export interface DerivedScalarBreakdown {
  readonly key: CharacterScalarKey;
  readonly profileId: string;
  readonly baseValue: number;
  readonly effectiveValue: number;
  readonly contributions: readonly ScalarContributionBreakdown[];
}

export type ResourceChangeTarget =
  | 'resource.current_hit_points'
  | 'resource.current_stress'
  | 'resource.current_armor_slots'
  | 'resource.hope';

export interface ResourceChangeTemplateEffect {
  readonly type: 'resource_change';
  readonly target: ResourceChangeTarget;
  readonly operation: 'add' | 'subtract';
  readonly amount: FixedEnhancementAmount | DiceEnhancementAmount;
}

export interface AllowanceTemplateEffect {
  readonly type: 'allowance';
  readonly capability: string;
  readonly count: number;
  readonly scope?: string;
}

export interface CapabilityTemplateEffect {
  readonly type: 'capability';
  readonly capability: string;
  readonly availability: 'enabled' | 'disabled';
}

export interface PlayerManagedRollRule {
  readonly type: 'roll_rule';
  readonly rule: string;
  readonly handling: 'player_managed';
}

export type NonScalarEnhancementTemplateEffect =
  | ResourceChangeTemplateEffect
  | AllowanceTemplateEffect
  | CapabilityTemplateEffect
  | PlayerManagedRollRule;
