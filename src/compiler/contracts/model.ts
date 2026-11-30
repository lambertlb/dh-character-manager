import type { DeepReadonly, ClassFeatureModuleComposition, ClassFeatureModuleProfileMetadata, ScalarEnhancementTemplate } from '../../app/types';
import type {
  PackClassSourceRecord, PackStartingInventoryRecord, PackItemRecord, PackSubclassRecord,
  PackExternalSectionSourceRecord, PackExternalOptionSourceRecord, PackExternalSubsectionSourceRecord,
  PackExternalSetupFieldSourceRecord, PackExternalLevelUpOptionSourceRecord,
  PackAdvancementSourceRecord, PackAdvancementTierSourceRecord, PackAdvancementOptionSourceRecord,
  PackTraitRecord, PackClassFeatureRecord, PackAncestryRecord, PackCommunityRecord, PackDomainRecord,
  PackDomainCardRecord, PackSubclassCardRecord, PackWeaponRecord, PackArmorRecord, PackConditionRecord,
  PackTransformationRecord, RecordReconstructionResult,
} from './records';
import type { ResolvedSheetFacts } from './sheets';

export interface PackModelMeta {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly compatibility: { readonly minAppVersion: string };
}
type ClassRequiredFields = 'description' | 'suggestedTraits' | 'suggestedLoadout' | 'startingStressSlots'
  | 'startingHope' | 'classItemChoices' | 'backgroundQuestionPrompts' | 'connectionQuestionPrompts';
export type PackClassRecord = Omit<PackClassSourceRecord, ClassRequiredFields | 'startingInventory'>
  & Required<Pick<PackClassSourceRecord, ClassRequiredFields>>
  & { readonly startingInventory: PackStartingInventoryRecord };
export type PackCompleteSubclassRecord = PackSubclassRecord
  & Required<Pick<PackSubclassRecord, 'description' | 'foundationFeatureText'>>;

type ExternalBase = Pick<PackExternalSectionSourceRecord, 'id' | 'name' | 'text' | 'sourceLink'>;
type OptionBase = Pick<PackExternalOptionSourceRecord, 'id' | 'name' | 'text' | 'advantages'>
  & Required<Pick<PackExternalOptionSourceRecord, 'tier' | 'examples' | 'features'>>;
type FixedOptionStats = Required<Pick<PackExternalOptionSourceRecord, 'traitBonus' | 'evasionBonus' | 'attack' | 'enhancements'>>;
export type PackExternalOptionRecord = (OptionBase & FixedOptionStats & { readonly kind: 'fixed' })
  | (OptionBase & { readonly kind: 'evolved'; readonly composition: DeepReadonly<Extract<ClassFeatureModuleComposition, { kind: 'evolved' }>> })
  | (OptionBase & FixedOptionStats & { readonly kind: 'hybrid'; readonly composition: DeepReadonly<Extract<ClassFeatureModuleComposition, { kind: 'hybrid' }>> });
export type PackExternalSubsectionRecord = Omit<PackExternalSubsectionSourceRecord, 'kind' | 'step'>
  & ({ readonly kind: 'rules' } | { readonly kind: 'setupStep'; readonly step: number });
export type PackExternalSetupFieldRecord = Omit<PackExternalSetupFieldSourceRecord, 'inputKind' | 'label' | 'helpText' | 'required' | 'options'>
  & Required<Pick<PackExternalSetupFieldSourceRecord, 'label' | 'helpText' | 'required'>>
  & ({ readonly inputKind: 'select'; readonly options: readonly string[] }
    | { readonly inputKind: 'text' | 'textarea'; readonly options?: readonly string[] });
export type PackExternalLevelUpOptionRecord = PackExternalLevelUpOptionSourceRecord
  & Required<Pick<PackExternalLevelUpOptionSourceRecord, 'maxSelections'>>;
export type PackOptionCatalogRecord = ExternalBase & { readonly kind: 'optionCatalog'; readonly options: readonly PackExternalOptionRecord[] }
  & Required<Pick<PackExternalSectionSourceRecord, 'runtimeMode' | 'actionLabel' | 'activationModes' | 'runtimeCapabilities' | 'runtimeReminders'>>
  & Pick<PackExternalSectionSourceRecord, 'choiceGuidance'>;
export type PackSubsystemSheetRecord = ExternalBase & { readonly kind: 'subsystemSheet';
  readonly createsRuntimeProfile: DeepReadonly<ClassFeatureModuleProfileMetadata>;
  readonly sections: readonly PackExternalSubsectionRecord[];
  readonly setupFields: readonly PackExternalSetupFieldRecord[];
  readonly levelUpOptions: readonly PackExternalLevelUpOptionRecord[];
} & Required<Pick<PackExternalSectionSourceRecord,
  'setupGuidance' | 'experiences' | 'attack' | 'stress' | 'trainingAllowance' | 'valueCatalogs' | 'counterPolicies'>>;
export interface PackStanceRecord {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  readonly tier: number;
  readonly runtime?: PackStanceRuntimeRule;
}
export type PackStanceRuntimeRule =
  | { readonly kind: 'trait_damage' }
  | { readonly kind: 'fixed'; readonly effects: readonly ScalarEnhancementTemplate[] };
export type PackExternalSectionRecord = (ExternalBase & { readonly kind: 'rulesReference';
  readonly stances?: readonly PackStanceRecord[]; readonly flowStateCardId?: string })
  | PackOptionCatalogRecord | PackSubsystemSheetRecord;
export type PackAdvancementOptionRecord = PackAdvancementOptionSourceRecord
  & Required<Pick<PackAdvancementOptionSourceRecord, 'kind'>>;
export type PackAdvancementTierRecord = Omit<PackAdvancementTierSourceRecord, 'choice'> & {
  readonly choice: Omit<PackAdvancementTierSourceRecord['choice'], 'options'>
    & Required<Pick<PackAdvancementTierSourceRecord['choice'], 'chooseCount' | 'allowPreviousTierOptions'>>
    & { readonly options: readonly PackAdvancementOptionRecord[] };
};
export type PackAdvancementRecord = Omit<PackAdvancementSourceRecord, 'tiers'> & { readonly tiers: readonly PackAdvancementTierRecord[] };

export type PackModel = DeepReadonly<{
  meta: PackModelMeta;
  traits: PackTraitRecord[];
  classes: PackClassRecord[];
  classFeatures: PackClassFeatureRecord[];
  subclasses: PackCompleteSubclassRecord[];
  externalRulesSections: PackExternalSectionRecord[];
  ancestries: PackAncestryRecord[];
  communities: PackCommunityRecord[];
  domains: PackDomainRecord[];
  cards: (PackDomainCardRecord | PackSubclassCardRecord)[];
  weapons: PackWeaponRecord[];
  armors: PackArmorRecord[];
  conditions: PackConditionRecord[];
  items: PackItemRecord[];
  transformations: PackTransformationRecord[];
  advancement: PackAdvancementRecord;
}>;
export interface PackModelAssemblyInput {
  readonly reconstruction: RecordReconstructionResult;
  readonly sheetFacts: ResolvedSheetFacts;
  readonly meta: PackModelMeta;
}
export interface PackModelAssembler {
  assemble(input: PackModelAssemblyInput): PackModel;
}

export interface SourcePackModelAssemblyInput extends PackModelAssemblyInput {
  readonly bindings:readonly import('../driver/SourceInterpretationDriver').CompilerSourceBinding[];
  readonly contributors:readonly import('./source').SourceRecordContributor[];
}
export interface SourcePackModelAssembler {assemble(input:SourcePackModelAssemblyInput):PackModel}
