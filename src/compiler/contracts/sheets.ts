import type {CharacterTraitId,StartingItemGrant,WeaponAttackTrait,WeaponDamage} from '../../app/types';
import type {ReadNormalizedSourceInput,SourceBindingSelector,SourceRecordContributor,SourceContributionInput} from './source';
import type {RecordReconstructionResult,PackClassSourceRecord,PackArmorRecord} from './records';
export interface SheetSourceSpan {readonly sourceId:string;readonly heading:string;readonly startLine:number;readonly endLineExclusive:number}
export type SheetNamedGrantFact = Readonly<Extract<StartingItemGrant,{kind:'gold'}>> | {readonly kind:'item';readonly sourceName:string;readonly quantity:number};
export type SheetFieldValue = {readonly kind:'text'}
 | {readonly kind:'classIntro';readonly className:string;readonly description:string}
 | {readonly kind:'suggestedTraits';readonly values:readonly {readonly traitName:string;readonly value:number}[]}
 | {readonly kind:'suggestedWeapon';readonly slot:'primaryWeaponId'|'secondaryWeaponId';readonly sourceName:string;readonly attackTrait:WeaponAttackTrait;readonly range:string;readonly damage:WeaponDamage;readonly burden?:string}
 | {readonly kind:'suggestedArmor';readonly sourceName:string;readonly thresholds:Readonly<Pick<PackArmorRecord['baseThresholds'],'major'|'severe'>>;readonly armorScore:number}
 | {readonly kind:'inventoryTake';readonly grants:readonly SheetNamedGrantFact[]}
 | {readonly kind:'inventoryChoice';readonly role:'potion'|'classItem';readonly choose:number;readonly options:readonly SheetNamedGrantFact[]}
 | {readonly kind:'spellCarrierExamples';readonly examples:string}
 | {readonly kind:'startingEvasion';readonly value:number}
 | {readonly kind:'domains';readonly names:readonly string[]}
 | {readonly kind:'namedRule';readonly name:string;readonly text:string};
export interface SheetFieldFact {readonly label:string;readonly text:string;readonly span:SheetSourceSpan;readonly value:SheetFieldValue}
export type SheetTextFact = Readonly<Omit<SheetFieldFact,'label'>>;
interface SheetSectionSourceBase {readonly detectedName:string;readonly text:string;readonly fields:readonly SheetFieldFact[];readonly span:SheetSourceSpan}
export interface SheetTierSourceFact {readonly tier:2|3|4;readonly levelRange:readonly [number,number];readonly fixedBenefits:readonly SheetTextFact[];readonly caption:SheetTextFact;readonly options:readonly SheetTextFact[];readonly span:SheetSourceSpan}
export type SheetSectionFact = (SheetSectionSourceBase & {readonly role:'classGuide';readonly tiers:readonly SheetTierSourceFact[]}) | (SheetSectionSourceBase & {readonly role:'worksheet'});
export interface SheetSourceFacts {readonly sourceId:string;readonly sections:readonly SheetSectionFact[]}
export type SheetClassGuideFact = Readonly<Pick<PackClassSourceRecord,'description'|'suggestedTraits'|'suggestedLoadout'>> & {readonly classId:string;readonly span:SheetSourceSpan;readonly description:string};
export type SheetAssociation = {readonly role:'classGuide'|'classSheet';readonly classId:string;readonly span:SheetSourceSpan} | {readonly role:'externalSection';readonly sectionId:string;readonly span:SheetSourceSpan} | {readonly role:'genericTemplate';readonly span:SheetSourceSpan};
export interface SheetSectionCheckFact {readonly sectionId:string;readonly text:string;readonly span:SheetSourceSpan}
export interface SheetClassAdvancementRowFact {readonly classId:string;readonly tier:2|3|4;readonly id:string;readonly sourceLabel:string;readonly text:string;readonly span:SheetSourceSpan}
export interface SheetDeferredEquipmentFact {readonly classId:string;readonly slot:'primaryWeaponId'|'secondaryWeaponId'|'armorId';readonly sourceName:string;readonly reason:'pendingCanonicalWeapon';readonly span:SheetSourceSpan}
export interface SheetConditionalCarrierFact {readonly classId:string;readonly itemId:string;readonly text:string;readonly selection:'playerChoice';readonly disposition:'manual';readonly conditionSource:SourceBindingSelector;readonly span:SheetSourceSpan}
export interface SheetTierContributorFact {readonly classId:string;readonly tier:2|3|4;readonly span:SheetSourceSpan}
export interface ResolvedSheetFacts {readonly classGuides:readonly SheetClassGuideFact[];readonly associations:readonly SheetAssociation[];readonly sectionChecks:readonly SheetSectionCheckFact[];readonly classAdvancementRows:readonly SheetClassAdvancementRowFact[];readonly deferredEquipment:readonly SheetDeferredEquipmentFact[];readonly conditionalCarriers:readonly SheetConditionalCarrierFact[];readonly tierContributors:readonly SheetTierContributorFact[]}
export interface SheetAssociationInput {readonly rules:RecordReconstructionResult;readonly sources:readonly SheetSourceFacts[]}
export interface SheetAssociationResult {readonly reconstruction:RecordReconstructionResult;readonly facts:ResolvedSheetFacts}
export interface SheetDeferredEquipmentResolutionInput {readonly reconstruction:RecordReconstructionResult;readonly sources:readonly SheetSourceFacts[];readonly facts:ResolvedSheetFacts}
export interface SheetSourceReconstructor {resolveDeferredEquipment(input:SheetDeferredEquipmentResolutionInput):SheetAssociationResult;parse(input:ReadNormalizedSourceInput):Promise<SheetSourceFacts>;associate(input:SheetAssociationInput):SheetAssociationResult}
export type SheetSuggestedTraitValues = Readonly<Partial<Record<CharacterTraitId,number>>>;

export interface SourceSheetAssociationInput extends SheetAssociationInput {readonly contributors:readonly SourceRecordContributor[]}
export interface SourceSheetReconstructor {parse(input:SourceContributionInput):Promise<SheetSourceFacts>;associate(input:SourceSheetAssociationInput):SheetAssociationResult;resolveDeferredEquipment(input:SheetDeferredEquipmentResolutionInput):SheetAssociationResult}

export interface SourceSheetAssociationResult extends SheetAssociationResult {readonly contributors:readonly SourceRecordContributor[]}
export interface CompatibleSourceSheetAssociationInput extends SourceSheetAssociationInput,
  Pick<import('./metadata').SourceCompatibilityInput, 'bindings' | 'signal'> {}
export interface CompatibleSourceSheetReconstructor extends Omit<SourceSheetReconstructor, 'associate'> {
  associate(input: CompatibleSourceSheetAssociationInput): Promise<SourceSheetAssociationResult>;
}

/** Trusted per-owner collaborator. Runtime composition uses the pinned default. */
export interface ReviewedSheetIdentityMatcher {
  matches(entry: import('../driver/SourceInterpretationDriver').DriverReviewedId, route: string, parentName: string, text: string): boolean;
}
export interface SheetSourceOwnerOptions {
  readonly reviewedIdentityMatcher?: ReviewedSheetIdentityMatcher;
}
