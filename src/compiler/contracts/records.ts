import type {SourcePartSelector} from './source';
import type { InspectedEnhancementTemplateRecord, WeaponAttackTrait, WeaponDamage, DomainCardContentBlock, StartingItemGrant,PatronDieLevel,CharacterTraitId,LevelingTierOptionDefinition } from '../../app/types';
import type {ClassFeatureModuleSourceLink,ClassFeatureModeMetadata,ClassFeatureModuleAttack,ClassFeatureModuleEnhancementTemplate,ClassFeatureModuleComposition,ClassFeatureModuleEnhancementRequestTemplate,ClassFeatureSubsystemChoice,ClassFeatureModuleProfileMetadata,ClassFeatureOptionCatalogModule,ClassFeatureSubsystemSheetModule,ClassFeatureModuleOption} from '../../app/types';
import type {EquipmentGrant,ClassPackReadModelClass,ClassPackAdvancementOption,DeepReadonly,PackFeatureActionRecord,ClassPackReadModelBuildChoice} from '../../app/types';
import type { CapturedSourceParts } from './source';

/** Canonical in-memory fields, shared by compiler reconstruction/merge/assembly. */
export interface PackFeatureRecord {
  readonly id?: string;
  readonly name: string;
  readonly text: string;
  readonly enhancements?: readonly InspectedEnhancementTemplateRecord[];
}
export type PackBuildChoiceRecord = DeepReadonly<ClassPackReadModelBuildChoice>;
export type PackEnhancementRequestRecord = DeepReadonly<ClassFeatureModuleEnhancementRequestTemplate>;
export type PackModuleEnhancementRecord = DeepReadonly<ClassFeatureModuleEnhancementTemplate>;
export interface PackActionFeatureRecord extends PackFeatureRecord {readonly runtimeActions?:readonly PackFeatureActionRecord[];readonly buildChoices?:readonly PackBuildChoiceRecord[]}
export interface PackAncestryFeatureRecord extends PackFeatureRecord {readonly id:string;readonly enhancementRequestTemplates?:readonly PackEnhancementRequestRecord[]}
export interface PackCommunityRecord {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly feature: PackFeatureRecord & { readonly id: string };
}
export interface PackWeaponRecord {
  readonly id: string;
  readonly name: string;
  readonly slot: 'primary' | 'secondary';
  readonly doesNotOccupyWeaponSlot?: true;
  readonly tier?: number;
  readonly attackTrait: WeaponAttackTrait;
  readonly range: string;
  readonly burden?: string;
  readonly damage: WeaponDamage;
  readonly features: readonly PackFeatureRecord[];
  readonly enhancements?: readonly InspectedEnhancementTemplateRecord[];
}
export interface PackArmorRecord {
  readonly id: string;
  readonly name: string;
  readonly tier: number;
  readonly baseThresholds: { readonly minor: number; readonly major: number; readonly severe: number };
  readonly armorScore: number;
  readonly armorSlots: number;
  readonly features: readonly PackFeatureRecord[];
  readonly enhancements?: readonly InspectedEnhancementTemplateRecord[];
}
export interface PackTraitRecord { readonly id:string;readonly name:string;readonly description:string;readonly quickUse:string }
export interface PackDomainRecord { readonly id:string;readonly name:string;readonly description:string;readonly classIds:readonly string[] }
export interface PackAncestryRecord { readonly id:string;readonly name:string;readonly description:string;readonly features:readonly PackAncestryFeatureRecord[] }
export interface PackTransformationQuestionRecord { readonly id:string;readonly prompt:string }
export interface PackTransformationRecord { readonly id:string;readonly name:string;readonly text:string;readonly features:readonly (PackFeatureRecord & {readonly id:string})[];readonly questions:readonly PackTransformationQuestionRecord[] }
export interface PackConditionRecord { readonly id:string;readonly name:string;readonly text:string;readonly enhancements?:readonly InspectedEnhancementTemplateRecord[] }
type ReadonlyContentBlock = DomainCardContentBlock extends infer Block ? Block extends {kind:'options';items:infer Items} ? Readonly<Omit<Block,'items'>> & {readonly items:Items extends readonly (infer Item)[] ? readonly Readonly<Item>[] : never} : Readonly<Block> : never;
export interface PackDomainCardRecord { readonly id:string;readonly name:string;readonly text:string;readonly cardType:'domain';readonly domainId:string;readonly level:number;readonly cardKind:'ability'|'spell'|'grimoire';readonly recallCost:number;readonly runtimeActions?:readonly PackFeatureActionRecord[];readonly buildChoices?:readonly PackBuildChoiceRecord[];readonly contentBlocks?:readonly ReadonlyContentBlock[];readonly enhancements?:readonly InspectedEnhancementTemplateRecord[] }
export interface PackClassQuestionRecord {readonly id:string;readonly text:string}
export interface PackItemSourceRecord {
 readonly id:string;readonly name:string;readonly text?:string;
 readonly itemType?:'consumable'|'loot'|'class-item'|'starter-gear'|'spellcasting-focus';
 readonly classIds?:readonly string[];readonly starter?:boolean;readonly carriesSpells?:boolean;readonly maxStack?:number;
 readonly enhancements?:readonly InspectedEnhancementTemplateRecord[];
 readonly runtimeActions?:readonly PackFeatureActionRecord[];
}
export interface PackItemRecord extends PackItemSourceRecord {readonly itemType:NonNullable<PackItemSourceRecord['itemType']>;readonly text:string}
export interface PackStartingInventoryChoiceSourceRecord {readonly id:string;readonly choose:number;readonly options:readonly Readonly<StartingItemGrant>[];readonly label?:string}
export interface PackStartingInventorySourceRecord {readonly guidance?:readonly string[];readonly take:readonly Readonly<StartingItemGrant>[];readonly choices:readonly PackStartingInventoryChoiceSourceRecord[]}
export interface PackStartingInventoryChoiceRecord extends PackStartingInventoryChoiceSourceRecord {readonly label:string}
export interface PackStartingInventoryRecord extends PackStartingInventorySourceRecord {readonly choices:readonly PackStartingInventoryChoiceRecord[]}
export interface PackClassSourceRecord {
 readonly baseValues?:DeepReadonly<ClassPackReadModelClass['baseValues']>;readonly valueCatalogs?:DeepReadonly<ClassPackReadModelClass['valueCatalogs']>;readonly advancementOptions?:DeepReadonly<ClassPackAdvancementOption[]>;
 readonly description?:string;readonly suggestedTraits?:Readonly<Partial<Record<CharacterTraitId,number>>>;readonly suggestedLoadout?:{readonly primaryWeaponId?:string;readonly secondaryWeaponId?:string;readonly armorId?:string};
 readonly id:string;readonly name:string;readonly domainIds:readonly string[];readonly startingEvasion:number;readonly startingHpSlots:number;
 readonly classFeatureIds:readonly string[];readonly subclassIds:readonly string[];readonly overviewText:string;readonly hopeFeature:PackActionFeatureRecord;
 readonly startingStressSlots?:number;readonly startingHope?:number;readonly startingInventory?:PackStartingInventorySourceRecord;
 readonly classItemChoices?:readonly string[];readonly backgroundQuestionPrompts?:readonly PackClassQuestionRecord[];readonly connectionQuestionPrompts?:readonly PackClassQuestionRecord[];
}
export interface PackClassFeatureRecord extends PackActionFeatureRecord {readonly id:string;readonly classId:string;readonly equipmentGrants?:DeepReadonly<EquipmentGrant[]>;readonly playResource?:'favor'|'prayer-dice';readonly patronDieByLevel?:DeepReadonly<PatronDieLevel[]>}
export interface PackSubclassRecord {readonly id:string;readonly name:string;readonly classId:string;readonly foundationCardId:string;readonly upgradeCardIds:readonly string[];readonly description?:string;readonly foundationFeatureText?:string;readonly spellcastTraitId?:string}
export interface PackSubclassCardRecord {readonly playResource?:'slayer-dice';readonly id:string;readonly name:string;readonly text:string;readonly subclassId:string;readonly cardType:'subclass';readonly runtimeActions?:readonly PackFeatureActionRecord[];readonly buildChoices?:readonly PackBuildChoiceRecord[];readonly enhancements?:readonly InspectedEnhancementTemplateRecord[]}

export type PackExternalSourceLink = Readonly<ClassFeatureModuleSourceLink>;
export interface PackExternalFeatureSourceRecord {readonly id:string;readonly name:string;readonly text:string;readonly enhancements?:DeepReadonly<ClassFeatureModuleEnhancementTemplate[]>}
export interface PackExternalOptionSourceRecord extends PackExternalFeatureSourceRecord {
 readonly tier?:number;readonly examples?:readonly string[];readonly advantages?:readonly string[];readonly features?:readonly PackExternalFeatureSourceRecord[];
 readonly kind?:'fixed'|'evolved'|'hybrid';readonly traitBonus?:DeepReadonly<ClassFeatureModuleOption['traitBonus']>;readonly evasionBonus?:number;readonly attack?:DeepReadonly<ClassFeatureModuleOption['attack']>;readonly composition?:DeepReadonly<ClassFeatureModuleComposition>;
}
export interface PackExternalLevelUpOptionSourceRecord extends PackExternalFeatureSourceRecord {readonly maxSelections?:number;readonly enhancementRequestTemplates?:DeepReadonly<ClassFeatureModuleEnhancementRequestTemplate[]>;readonly choice?:DeepReadonly<ClassFeatureSubsystemChoice>;readonly runtimeActions?:readonly PackFeatureActionRecord[]}
export interface PackExternalSubsectionSourceRecord {readonly id:string;readonly name:string;readonly text:string;readonly kind?:'setupStep'|'rules';readonly step?:number}
export interface PackExternalSetupFieldSourceRecord {readonly id:string;readonly label?:string;readonly helpText?:string;readonly inputKind?:'text'|'textarea'|'select';readonly required?:boolean;readonly options?:readonly string[];readonly semanticRole?:'identityName'}
export type PackRuntimeProfileSourceRecord=DeepReadonly<Pick<ClassFeatureModuleProfileMetadata,'profileKind'|'defaultLabel'>> & {readonly baseValues?:DeepReadonly<ClassFeatureModuleProfileMetadata['baseValues']>};
export type PackCompanionExperiencesSourceRecord=DeepReadonly<Omit<NonNullable<ClassFeatureSubsystemSheetModule['experiences']>,'ruleSectionIds'>> & {readonly ruleSectionIds?:readonly string[]};
export type PackCompanionAttackSourceRecord=DeepReadonly<Omit<NonNullable<ClassFeatureSubsystemSheetModule['attack']>,'ruleSectionIds'>> & {readonly ruleSectionIds?:readonly string[]};
export interface PackExternalSectionSourceRecord {
 readonly id:string;readonly name:string;readonly text:string;readonly sourceLink:PackExternalSourceLink;readonly kind?:'optionCatalog'|'subsystemSheet'|'rulesReference';readonly runtimeMode?:Readonly<ClassFeatureModeMetadata>;
 readonly createsRuntimeProfile?:PackRuntimeProfileSourceRecord;readonly actionLabel?:ClassFeatureOptionCatalogModule['actionLabel'];readonly activationModes?:DeepReadonly<ClassFeatureOptionCatalogModule['activationModes']>;readonly runtimeCapabilities?:DeepReadonly<ClassFeatureOptionCatalogModule['runtimeCapabilities']>;readonly runtimeReminders?:DeepReadonly<ClassFeatureOptionCatalogModule['runtimeReminders']>;
 readonly valueCatalogs?:DeepReadonly<ClassFeatureSubsystemSheetModule['valueCatalogs']>;readonly counterPolicies?:DeepReadonly<ClassFeatureSubsystemSheetModule['counterPolicies']>;readonly trainingAllowance?:DeepReadonly<NonNullable<ClassFeatureSubsystemSheetModule['trainingAllowance']>>;readonly stress?:DeepReadonly<NonNullable<ClassFeatureSubsystemSheetModule['stress']>>;readonly setupGuidance?:DeepReadonly<NonNullable<ClassFeatureSubsystemSheetModule['setupGuidance']>>;readonly experiences?:PackCompanionExperiencesSourceRecord;readonly attack?:PackCompanionAttackSourceRecord;
 readonly options?:readonly PackExternalOptionSourceRecord[];readonly sections?:readonly PackExternalSubsectionSourceRecord[];readonly setupFields?:readonly PackExternalSetupFieldSourceRecord[];readonly levelUpOptions?:readonly PackExternalLevelUpOptionSourceRecord[];readonly choiceGuidance?:{readonly advantages:string};
}
export type ReconstructedPackRecord = { readonly collection: 'communities'; readonly record: PackCommunityRecord }
  | { readonly collection: 'weapons'; readonly record: PackWeaponRecord }
  | { readonly collection: 'armors'; readonly record: PackArmorRecord }
  | { readonly collection:'traits';readonly record:PackTraitRecord }
  | { readonly collection:'domains';readonly record:PackDomainRecord }
  | { readonly collection:'ancestries';readonly record:PackAncestryRecord }
  | { readonly collection:'transformations';readonly record:PackTransformationRecord }
  | { readonly collection:'conditions';readonly record:PackConditionRecord }
  | { readonly collection:'cards';readonly record:PackDomainCardRecord|PackSubclassCardRecord }
  | {readonly collection:'classes';readonly record:PackClassSourceRecord}
  | {readonly collection:'classFeatures';readonly record:PackClassFeatureRecord}
  | {readonly collection:'subclasses';readonly record:PackSubclassRecord}
  | {readonly collection:'items';readonly record:PackItemSourceRecord}
  | {readonly collection:'externalRulesSections';readonly record:PackExternalSectionSourceRecord};
export type PackAdvancementOptionKind = 'trait-bonus'|'hit-point-slot'|'stress-slot'|'experience-bonus'|'domain-card'|'evasion-bonus'|'subclass-upgrade'|'proficiency-increase'|'multiclass'|'level-update-and-domain-card';
export type PackAdvancementOptionSourceRecord = Readonly<Pick<LevelingTierOptionDefinition,'id'|'text'>> & Partial<DeepReadonly<Pick<LevelingTierOptionDefinition,'maxCardLevel'|'choice'>>> & {readonly kind?:PackAdvancementOptionKind};
export interface PackAdvancementTierSourceRecord {readonly tier:number;readonly levelRange:readonly [number,number];readonly choice:{readonly caption:string;readonly chooseCount?:number;readonly allowPreviousTierOptions?:boolean;readonly options:readonly PackAdvancementOptionSourceRecord[]};readonly fixedBenefits:{readonly benefits:readonly string[]}}
export interface PackAdvancementSourceRecord {readonly tiers:readonly PackAdvancementTierSourceRecord[]}
export interface RecordReconstructionResult {
  readonly advancement?:PackAdvancementSourceRecord;
  readonly requestedRoutes: readonly string[];
  readonly records: readonly ReconstructedPackRecord[];
  readonly sourceParts: ReadonlyMap<string, CapturedSourceParts>;
}

export interface StartingValuesSourceFact {readonly source:SourcePartSelector;readonly values:Required<Pick<PackClassSourceRecord,'startingStressSlots'|'startingHope'>>}
export interface StartingInventorySourceFact {readonly source:SourcePartSelector;readonly take:PackStartingInventorySourceRecord['take'];readonly potionItemIds:readonly string[];readonly includeClassItemChoice:true}
export interface ExternalReferenceSourceFact {readonly source:SourcePartSelector;readonly classId:string;readonly sourceKind:ClassFeatureModuleSourceLink['sourceKind'];readonly sourceId:ClassFeatureModuleSourceLink['sourceId'];readonly referenceText:ClassFeatureModuleSourceLink['referenceText'];readonly referencedName:string}
export type ExternalFeatureDefinition=Omit<PackExternalFeatureSourceRecord,'id'>;
export type ExternalOptionDefinition=Omit<PackExternalOptionSourceRecord,'id'|'features'>&{readonly features?:readonly ExternalFeatureDefinition[]};
export type ExternalDefinitionSourceRecord=Omit<PackExternalSectionSourceRecord,'id'|'sourceLink'|'options'|'levelUpOptions'>&{readonly options?:readonly ExternalOptionDefinition[];readonly levelUpOptions?:readonly Omit<PackExternalLevelUpOptionSourceRecord,'id'>[]};
export interface ExternalOptionSourceParts {readonly source:SourcePartSelector;readonly features:readonly SourcePartSelector[]}
export interface ExternalDefinitionSourceParts {readonly options:readonly ExternalOptionSourceParts[];readonly levelUpOptions:readonly SourcePartSelector[];readonly sections:readonly SourcePartSelector[];readonly setupFields:readonly SourcePartSelector[]}
export interface ExternalDefinitionSourceFact {readonly source:SourcePartSelector;readonly sourceClassName?:string;readonly definition:ExternalDefinitionSourceRecord;readonly parts:ExternalDefinitionSourceParts}
export interface RecordSourceFacts {readonly startingValues:readonly StartingValuesSourceFact[];readonly startingInventory:readonly StartingInventorySourceFact[];readonly externalReferences:readonly ExternalReferenceSourceFact[];readonly externalDefinitions:readonly ExternalDefinitionSourceFact[]}
