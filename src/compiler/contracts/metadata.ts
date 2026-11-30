import type { EquipmentGrant,InspectedEnhancementTemplateRecord,PackFeatureActionRecord } from '../../app/types';
import type { PackWeaponRecord,PackClassSourceRecord,RecordReconstructionResult,PackItemSourceRecord,PackStartingInventorySourceRecord,PackExternalSectionSourceRecord,PackExternalOptionSourceRecord,PackExternalSubsectionSourceRecord,PackExternalSetupFieldSourceRecord,PackExternalLevelUpOptionSourceRecord,PackAdvancementOptionKind,PackBuildChoiceRecord,PackEnhancementRequestRecord } from './records';
import type { SourceBindingSelector } from './source';
export interface CanonicalTargetAddress { readonly collection: string; readonly parentIds: readonly string[]; readonly localId: string }
export type InterpretedSourceBinding = {readonly destination:string;readonly source:SourceBindingSelector;readonly reviewedLiteral?:never}
 | {readonly destination:string;readonly reviewedLiteral:{readonly value:string;readonly basis:string};readonly source?:never};
export type ExternalRootMetadataPatch=Pick<PackExternalSectionSourceRecord,'kind'|'runtimeMode'|'createsRuntimeProfile'|'setupGuidance'|'experiences'|'attack'|'stress'|'trainingAllowance'>;
export type ExternalOptionMetadataPatch=Pick<PackExternalOptionSourceRecord,'kind'|'traitBonus'|'evasionBonus'|'attack'|'enhancements'>;
export type ExternalSubsectionMetadataPatch=Pick<PackExternalSubsectionSourceRecord,'kind'|'step'>;
export type ExternalSetupMetadataPatch=Pick<PackExternalSetupFieldSourceRecord,'inputKind'|'required'|'options'|'semanticRole'>;
export type ExternalLevelUpMetadataPatch=Pick<PackExternalLevelUpOptionSourceRecord,'enhancements'|'enhancementRequestTemplates'>;
export type ExternalMetadataPatch=ExternalRootMetadataPatch|ExternalOptionMetadataPatch|ExternalSubsectionMetadataPatch|ExternalSetupMetadataPatch|ExternalLevelUpMetadataPatch;
export interface CommonFeatureMetadataPatch {readonly enhancements?:readonly InspectedEnhancementTemplateRecord[];readonly runtimeActions?:readonly PackFeatureActionRecord[];readonly buildChoices?:readonly PackBuildChoiceRecord[];readonly enhancementRequestTemplates?:readonly PackEnhancementRequestRecord[]}
export type EnhancementMetadataPatch=Pick<CommonFeatureMetadataPatch,'enhancements'>;
export type AncestryFeatureMetadataPatch=Pick<CommonFeatureMetadataPatch,'enhancements'|'enhancementRequestTemplates'>;
export type ActionFeatureMetadataPatch=Pick<CommonFeatureMetadataPatch,'enhancements'|'runtimeActions'|'buildChoices'>;
export type HopeFeatureMetadataPatch=Pick<CommonFeatureMetadataPatch,'enhancements'|'runtimeActions'>;
export type ItemMetadataPatch=Pick<PackItemSourceRecord,'itemType'|'classIds'|'starter'|'carriesSpells'|'maxStack'|'enhancements'|'runtimeActions'>;
export interface ClassInventoryMetadataPatch extends Pick<PackClassSourceRecord,'baseValues'|'valueCatalogs'|'advancementOptions'> {readonly startingInventory:PackStartingInventorySourceRecord}
export interface FeatureEquipmentMetadataPatch extends ActionFeatureMetadataPatch {readonly equipmentDefinition?:{readonly weapon:PackWeaponRecord;readonly equipmentGrant:Readonly<EquipmentGrant>}}
export interface AdvancementMetadataPatch {readonly kind?:PackAdvancementOptionKind;readonly maxCardLevel?:number;readonly choice?:{readonly chooseCount:number;readonly allowPreviousTierOptions:boolean}}
type MetadataPatch=EnhancementMetadataPatch|AncestryFeatureMetadataPatch|ActionFeatureMetadataPatch|HopeFeatureMetadataPatch|ItemMetadataPatch|FeatureEquipmentMetadataPatch|ClassInventoryMetadataPatch|AdvancementMetadataPatch|ExternalMetadataPatch;
type UnionKeys<T>=T extends unknown?keyof T:never;
type ClosedPatch<P>=P&{readonly [Key in Exclude<UnionKeys<MetadataPatch>,keyof P>]?:never};
export interface InterpretedMetadataContext {readonly sourceId:string;readonly recordSet:string;readonly recordId:string;readonly target:CanonicalTargetAddress;readonly sourceBindings:readonly InterpretedSourceBinding[]}
type MetadataRow<Collection extends string,Patch>=Omit<InterpretedMetadataContext,'target'>&{readonly target:CanonicalTargetAddress&{readonly collection:Collection};readonly data:ClosedPatch<Patch>};
/** Named canonical patches keep unrelated collection fields unrepresentable. */
export type InterpretedMetadataRecord=
 MetadataRow<'weapons'|'armors'|'conditions'|'communities.feature'|'transformations.features',EnhancementMetadataPatch>
 |MetadataRow<'ancestries.features',AncestryFeatureMetadataPatch>
 |MetadataRow<'cards',ActionFeatureMetadataPatch>
 |MetadataRow<'classFeatures',FeatureEquipmentMetadataPatch>
 |MetadataRow<'classes.hopeFeature',HopeFeatureMetadataPatch>
 |MetadataRow<'items',ItemMetadataPatch>
 |MetadataRow<'classes',ClassInventoryMetadataPatch>
 |MetadataRow<'advancement.tiers'|'advancement.tiers.choice.options',AdvancementMetadataPatch>
 |MetadataRow<'externalRulesSections',ExternalRootMetadataPatch>
 |MetadataRow<'externalRulesSections.options',ExternalOptionMetadataPatch>
 |MetadataRow<'externalRulesSections.sections',ExternalSubsectionMetadataPatch>
 |MetadataRow<'externalRulesSections.setupFields',ExternalSetupMetadataPatch>
 |MetadataRow<'externalRulesSections.levelUpOptions',ExternalLevelUpMetadataPatch>;

export interface InterpretedMetadata {
  readonly schemaVersion: 2; readonly driverSchemaVersion: 2; readonly rulesVersion: string;
  readonly records: readonly InterpretedMetadataRecord[];
}
export interface MergeInterpretedMetadataInput { readonly reconstruction: RecordReconstructionResult; readonly metadata: unknown }
export interface InterpretedMetadataMerger { merge(input: MergeInterpretedMetadataInput): RecordReconstructionResult }

export type RelativeSourcePartSelector=Omit<import('./source').SourcePartSelector,'sourceId'>&{readonly format:import('./browser').CompilerDocumentFormat};
export type RelativeSourceBindingSelector=Omit<SourceBindingSelector,'sourceId'>&{readonly format:import('./browser').CompilerDocumentFormat};
export type RelativeInterpretedSourceBinding={readonly destination:string;readonly source:RelativeSourceBindingSelector;readonly reviewedLiteral?:never}|Extract<InterpretedSourceBinding,{reviewedLiteral:unknown}>;
type RelativeMetadataRow<Row>=Row extends InterpretedMetadataRecord?Omit<Row,'sourceId'|'sourceBindings'>&{readonly format:import('./browser').CompilerDocumentFormat;readonly sourceBindings:readonly RelativeInterpretedSourceBinding[]}:never;
export type RelativeInterpretedMetadataRecord=RelativeMetadataRow<InterpretedMetadataRecord>;
export interface SourceCompatibilityPart {readonly source:RelativeSourceBindingSelector;readonly recipe:import('./retained').RetainedFingerprintRecipe;readonly sha256:string}
export interface SourceCompatibilityDependency {readonly target:CanonicalTargetAddress;readonly definitionSha256:string;readonly parts:readonly SourceCompatibilityPart[]}
export type SourceCompatibilitySupplier={readonly kind:'interpreted'|'retained'|'delegated';readonly target:CanonicalTargetAddress;readonly semanticSha256:string};
export interface SourceCompatibilityReviewEvidence {readonly reviewRecordSha256:string;readonly sourceEvidenceSha256:string}
export interface SourceCompatibilityOwner extends SourceCompatibilityDependency {
 readonly source:RelativeSourcePartSelector;readonly disposition:'structural'|'reviewed-manual'|'supported'|'delegated';
 readonly dependencies:readonly SourceCompatibilityDependency[];readonly suppliers:readonly SourceCompatibilitySupplier[];readonly evidence:SourceCompatibilityReviewEvidence;
}
export interface SheetCompatibilityRule {readonly owner:CanonicalTargetAddress;readonly classId:string;readonly format:'daggerheart-character-sheets-v2';readonly rulesTextSha256:string;readonly worksheetTextSha256:string;readonly worksheetContextSha256:string;readonly rulesContext:SourceCompatibilityDependency}
export interface SheetTemplateCompatibility {readonly format:'daggerheart-character-sheets-v2';readonly role:'genericTemplate';readonly contextSha256:string;readonly evidence:SourceCompatibilityReviewEvidence}
export interface CompilerCompatibilityReview {readonly schemaVersion:1;readonly driverSchemaVersion:3;readonly normalizationRulesVersion:5;readonly rulesVersion:string;readonly projectionVersion:1;readonly owners:readonly SourceCompatibilityOwner[];readonly worksheetRules:readonly SheetCompatibilityRule[];readonly sheetTemplates:readonly SheetTemplateCompatibility[]}
export interface CompilerCompatibilityProvenance {readonly preparationVersion:1;readonly reviewSha256:string;readonly interpretedSha256:string;readonly retainedPreparedSha256:string;readonly formatPolicySha256:string;readonly implementationSha256:string}
export interface CompilerFormatCompatibility extends CompilerCompatibilityReview {readonly preparation:CompilerCompatibilityProvenance;readonly interpreted:readonly RelativeInterpretedMetadataRecord[];readonly retained:readonly import('./retained').RelativePreparedRetainedOwner[]}
export interface SourceCompatibilityInput {readonly sourceReconstruction:RecordReconstructionResult;readonly reconstruction:RecordReconstructionResult;readonly bindings:readonly import('../driver/SourceInterpretationDriver').CompilerSourceBinding[];readonly contributors:readonly import('./source').SourceRecordContributor[];readonly signal?:AbortSignal}
export interface SourceCompatibilityOptions {readonly catalog:unknown;readonly digest:import('../normalization/types').SourceDigest}
export interface SourceInterpretedMetadataMerger {merge(input:SourceCompatibilityInput):Promise<RecordReconstructionResult>}
