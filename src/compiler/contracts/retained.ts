import type {
  DeepReadonly, PackFeatureActionRecord, PackFeatureActionOptionRecord,
  FeatureActionEnhancement, ClassFeatureModuleEnhancementTemplate,
  ClassFeatureModuleActivationMode, ClassFeatureModuleCapability,
  ClassFeatureModuleReminder, ClassFeatureModuleComposition,
  ClassFeatureModuleProfileMetadata, ClassFeatureSubsystemValueCatalog,
  ClassFeatureSubsystemChoice, ClassFeatureSubsystemCounterPolicy, ClassFeatureOptionCatalogModule,
} from '../../app/types';
import type { CanonicalTargetAddress, InterpretedSourceBinding } from './metadata';
import type { SourcePartSelector } from './source';
import type { RecordReconstructionResult } from './records';

export interface RetainedOwnerIdentity {
  readonly target: CanonicalTargetAddress;
  readonly source: SourcePartSelector;
}
export type RetainedFingerprintRecipe = 'canonical' | 'original-circle-list-prefixes';
export interface RetainedReleaseOwner extends RetainedOwnerIdentity {
  readonly fingerprintRecipe: RetainedFingerprintRecipe;
}
export interface RetainedPreparationProvenance {
  readonly preparationVersion: 1;
  readonly driverSchemaVersion: 2;
  readonly normalizationRulesVersion: 5;
  readonly runtimeActionsSha256: string;
  readonly advancedFormsSha256: string;
  readonly driverSha256: string;
  readonly displayPlanSha256: string;
  readonly implementationSha256: string;
}
export interface RetainedReleaseInventory {
  readonly schemaVersion: 1;
  readonly rulesVersion: string;
  readonly owners: readonly RetainedReleaseOwner[];
  readonly preparation: RetainedPreparationProvenance;
}
export interface RetainedDisplayPlanOwner extends RetainedReleaseOwner {
  readonly sourceBindings: readonly InterpretedSourceBinding[];
}
export interface RetainedDisplayPlan {
  readonly schemaVersion: 1;
  readonly owners: readonly RetainedDisplayPlanOwner[];
}
export type PreparedActionEnhancement = DeepReadonly<Omit<FeatureActionEnhancement, 'name' | 'sourceText'>>;
export type PreparedActionTargetInput = DeepReadonly<Omit<NonNullable<PackFeatureActionOptionRecord['targetInput']>, 'label'>>;
export type PreparedActionOption = Omit<PackFeatureActionOptionRecord, 'label' | 'sourceText' | 'enhancements' | 'targetInput'> & {
  readonly enhancements: readonly PreparedActionEnhancement[];
  readonly targetInput?: PreparedActionTargetInput;
};
export type PreparedAction = Omit<PackFeatureActionRecord, 'activationLabel' | 'sourceText' | 'options'> & {
  readonly options: readonly PreparedActionOption[];
};
export type PreparedModuleTemplate = DeepReadonly<Omit<ClassFeatureModuleEnhancementTemplate, 'name' | 'sourceText'>>;
export type PreparedActivationInput = DeepReadonly<Omit<NonNullable<ClassFeatureModuleActivationMode['input']>, 'label' | 'enhancements'>> & {
  readonly enhancements: readonly PreparedModuleTemplate[];
};
export type PreparedActivationMode = DeepReadonly<Omit<ClassFeatureModuleActivationMode, 'label' | 'input'>> & {
  readonly input?: PreparedActivationInput;
};
export type PreparedValueCatalog = Readonly<Pick<ClassFeatureSubsystemValueCatalog, 'id'>> & {
  readonly values: readonly Readonly<Pick<ClassFeatureSubsystemValueCatalog['values'][number], 'value'>>[];
};
export type PreparedTrainingChoice = DeepReadonly<Omit<ClassFeatureSubsystemChoice, 'input' | 'options'>> & {
  readonly input: DeepReadonly<Omit<ClassFeatureSubsystemChoice['input'], 'label'>>;
  readonly options: readonly DeepReadonly<Omit<ClassFeatureSubsystemChoice['options'][number], 'label'>>[];
};
interface PreparedOwnerBase extends RetainedOwnerIdentity {
  readonly sourceFingerprint: string;
  readonly sourceBindings: readonly InterpretedSourceBinding[];
}
type Owner<Collection extends string, Data> = Omit<PreparedOwnerBase, 'target'> & {
  readonly target: CanonicalTargetAddress & { readonly collection: Collection };
  readonly data: Data;
};
export type PreparedRuntimeActionsOwner = Owner<'classFeatures' | 'cards', { readonly runtimeActions: readonly PreparedAction[] }>;
export type PreparedOptionCatalogOwner = Owner<'externalRulesSections', {
  readonly kind: 'optionCatalog';
  readonly activationModes: readonly PreparedActivationMode[];
  readonly runtimeCapabilities: DeepReadonly<ClassFeatureModuleCapability[]>;
  readonly runtimeReminders: DeepReadonly<ClassFeatureModuleReminder[]>;
}>;
export type PreparedCompanionOwner = Owner<'externalRulesSections', {
  readonly kind: 'subsystemSheet';
  readonly createsRuntimeProfile: { readonly baseValues: DeepReadonly<ClassFeatureModuleProfileMetadata['baseValues']> };
  readonly experiences: { readonly ruleSectionIds: readonly string[] };
  readonly attack: { readonly ruleSectionIds: readonly string[] };
  readonly valueCatalogs: readonly PreparedValueCatalog[];
  readonly counterPolicies: DeepReadonly<ClassFeatureSubsystemCounterPolicy[]>;
}>;
export interface PreparedFeatureEnhancements {
  readonly id: string;
  readonly enhancements: readonly PreparedModuleTemplate[];
}
export type PreparedBeastOptionOwner = Owner<'externalRulesSections.options',
  { readonly composition: DeepReadonly<ClassFeatureModuleComposition> } | { readonly features: readonly PreparedFeatureEnhancements[] }>;
export type PreparedTrainingOwner = Owner<'externalRulesSections.levelUpOptions', {
  readonly maxSelections: number;
  readonly choice?: PreparedTrainingChoice;
  readonly runtimeActions?: readonly PreparedAction[];
}>;
export type PreparedRetainedOwner = PreparedRuntimeActionsOwner | PreparedOptionCatalogOwner |
  PreparedCompanionOwner | PreparedBeastOptionOwner | PreparedTrainingOwner;
export interface PreparedRetainedMetadata {
  readonly schemaVersion: 1;
  readonly preparation: RetainedPreparationProvenance;
  readonly owners: readonly PreparedRetainedOwner[];
}
export interface PrepareRetainedMetadataInput {
  readonly runtimeActionsBytes: Uint8Array;
  readonly advancedFormsBytes: Uint8Array;
  readonly driverBytes: Uint8Array;
  readonly displayPlanBytes: Uint8Array;
  readonly reconstruction: RecordReconstructionResult;
}
export type RetainedPreparationBytes = Omit<PrepareRetainedMetadataInput, 'reconstruction'>;
export interface CheckRetainedMetadataInput extends RetainedPreparationBytes {
  readonly preparedMetadataBytes: Uint8Array;
  readonly releaseInventoryBytes: Uint8Array;
}
export interface RetainedPreparationResult {
  readonly metadata: PreparedRetainedMetadata;
  readonly inventory: RetainedReleaseInventory;
}
export interface RetainedMetadataPreparer {
  prepare(input: PrepareRetainedMetadataInput): Promise<RetainedPreparationResult>;
  check(input: CheckRetainedMetadataInput): Promise<void>;
}


/** Canonical validate-then-apply import patches; not complete runtime modules. */
type ResolvedOwner<Prepared extends PreparedRetainedOwner, Data> = Omit<Prepared, 'data'> & { readonly data: DeepReadonly<Data> };
export type ResolvedRuntimeActionsOwner = ResolvedOwner<PreparedRuntimeActionsOwner, {
  readonly runtimeActions: readonly PackFeatureActionRecord[];
}>;
export type ResolvedOptionCatalogOwner = ResolvedOwner<PreparedOptionCatalogOwner,
  Pick<ClassFeatureOptionCatalogModule, 'actionLabel' | 'activationModes' | 'runtimeCapabilities' | 'runtimeReminders'> & { readonly kind: 'optionCatalog' }>;
export type ResolvedCompanionOwner = ResolvedOwner<PreparedCompanionOwner,
  Omit<PreparedCompanionOwner['data'], 'valueCatalogs'> & { readonly valueCatalogs: readonly ClassFeatureSubsystemValueCatalog[] }>;
export type ResolvedBeastOptionOwner = ResolvedOwner<PreparedBeastOptionOwner,
  { readonly composition: ClassFeatureModuleComposition } | {
    readonly features: readonly (Omit<PreparedFeatureEnhancements, 'enhancements'> & { readonly enhancements: readonly ClassFeatureModuleEnhancementTemplate[] })[];
  }>;
export type ResolvedTrainingOwner = ResolvedOwner<PreparedTrainingOwner,
  Omit<PreparedTrainingOwner['data'], 'choice' | 'runtimeActions'> & {
    readonly choice?: ClassFeatureSubsystemChoice;
    readonly runtimeActions?: readonly PackFeatureActionRecord[];
  }>;
export type ResolvedRetainedOwner = ResolvedRuntimeActionsOwner | ResolvedOptionCatalogOwner |
  ResolvedCompanionOwner | ResolvedBeastOptionOwner | ResolvedTrainingOwner;
export interface ResolveRetainedMetadataInput {
  readonly reconstruction: RecordReconstructionResult;
  readonly metadata: unknown;
}
export interface RetainedMetadataResolver {
  resolve(input: ResolveRetainedMetadataInput): Promise<RecordReconstructionResult>;
}

type RelativePreparedOwner<Owner>=Owner extends PreparedRetainedOwner?Omit<Owner,'source'|'sourceFingerprint'|'sourceBindings'>&{readonly source:import('./metadata').RelativeSourcePartSelector;readonly sourceBindings:readonly import('./metadata').RelativeInterpretedSourceBinding[]}:never;
export type RelativePreparedRetainedOwner=RelativePreparedOwner<PreparedRetainedOwner>;
export interface SourceRetainedMetadataResolver {resolve(input:import('./metadata').SourceCompatibilityInput):Promise<RecordReconstructionResult>}
export type RetainedApplicationOwner=ResolvedRetainedOwner extends infer Owner?Owner extends ResolvedRetainedOwner?Pick<Owner,'target'|'data'>:never:never;
