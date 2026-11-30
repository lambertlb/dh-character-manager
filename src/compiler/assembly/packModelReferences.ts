import type { PackModel, PackExternalSectionRecord, PackSubsystemSheetRecord } from '../contracts/model';
import type { ResolvedSheetFacts } from '../contracts/sheets';
import type { PackActionFeatureRecord, PackFeatureRecord, PackAncestryFeatureRecord, PackClassFeatureRecord, PackExternalFeatureSourceRecord, PackExternalLevelUpOptionSourceRecord, PackRuntimeProfileSourceRecord } from '../contracts/records';
import type { RecordReconstructionResult, ReconstructedPackRecord } from '../contracts/records';
import type { PackFeatureActionRecord, ClassFeatureModuleActivationSourceKind, ClassFeatureSubsystemChoice,
  ClassFeatureSubsystemValueCatalog, ClassFeatureModuleEnhancementTemplate, DeepReadonly } from '../../app/types';
import { CharacterScalarDefinition } from '../../app/scalars/scalarDefinitions.generated.ts';
import { externalClassId } from '../merging/externalMetadata';
import { assertCompanionRecordReferences } from '../merging/companionMetadata';
import { readStanceFlowStateCardId } from '../reconstruction/stanceReference';

type CollectionKey = Exclude<keyof PackModel, 'meta' | 'advancement'>;
type ModelIndexes = { readonly [K in CollectionKey]: ReadonlyMap<string, PackModel[K][number]> };
function index<T extends { readonly id: string }>(values: readonly T[], label: string): ReadonlyMap<string, T> {
  const result = new Map<string, T>();
  for (const value of values) {
    if (!value.id?.trim()) throw new Error(`Missing ${label} identity`);
    if (result.has(value.id)) throw new Error(`Duplicate ${label} identity: ${value.id}`);
    result.set(value.id, value);
  }
  return result;
}
function reference<T>(values: ReadonlyMap<string, T>, id: string, label: string): T {
  const value = values.get(id);
  if (value === undefined) throw new Error(`Missing ${label} reference: ${id}`);
  return value;
}
function matching(actual: string, expected: string, label: string): void {
  if (actual !== expected) throw new Error(`Foreign ${label} owner`);
}
function indexes(model: PackModel): ModelIndexes {
  return { traits: index(model.traits, 'traits'), classes: index(model.classes, 'classes'),
    classFeatures: index(model.classFeatures, 'classFeatures'), subclasses: index(model.subclasses, 'subclasses'),
    externalRulesSections: index(model.externalRulesSections, 'externalRulesSections'),
    ancestries: index(model.ancestries, 'ancestries'), communities: index(model.communities, 'communities'),
    domains: index(model.domains, 'domains'), cards: index(model.cards, 'cards'), weapons: index(model.weapons, 'weapons'),
    armors: index(model.armors, 'armors'), conditions: index(model.conditions, 'conditions'),
    items: index(model.items, 'items'), transformations: index(model.transformations, 'transformations') };
}
function classRelations(owner: PackModel['classes'][number], ids: ModelIndexes): void {
  for (const id of owner.domainIds) {
    if (!reference(ids.domains, id, 'domain').classIds.includes(owner.id)) throw new Error('Nonreciprocal domain owner');
  }
  for (const id of owner.classFeatureIds) matching(reference(ids.classFeatures, id, 'class feature').classId, owner.id, 'class feature');
  for (const id of owner.subclassIds) matching(reference(ids.subclasses, id, 'subclass').classId, owner.id, 'subclass');
  for (const id of owner.classItemChoices) itemForClass(id, owner.id, ids);
  index(owner.advancementOptions ?? [], 'class advancement option');
  inventoryRelations(owner, ids);
  loadoutRelations(owner, ids);
  validateCatalogChoices(owner.valueCatalogs, owner.advancementOptions?.map((option) => option.choice));
}
function itemForClass(id: string, classId: string, ids: ModelIndexes): void {
  const item = reference(ids.items, id, 'item');
  if (item.classIds && !item.classIds.includes(classId)) throw new Error('Foreign class item owner');
}
function inventoryRelations(owner: PackModel['classes'][number], ids: ModelIndexes): void {
  index(owner.startingInventory.choices, 'inventory choice');
  const grants = [...owner.startingInventory.take, ...owner.startingInventory.choices.flatMap((choice) => choice.options)];
  for (const grant of grants) if (grant.kind === 'item') itemForClass(grant.itemId, owner.id, ids);
}
function loadoutRelations(owner: PackModel['classes'][number], ids: ModelIndexes): void {
  const loadout = owner.suggestedLoadout;
  if (loadout.primaryWeaponId) matching(reference(ids.weapons, loadout.primaryWeaponId, 'primary weapon').slot, 'primary', 'primary weapon slot');
  if (loadout.secondaryWeaponId) matching(reference(ids.weapons, loadout.secondaryWeaponId, 'secondary weapon').slot, 'secondary', 'secondary weapon slot');
  if (loadout.armorId) reference(ids.armors, loadout.armorId, 'armor');
}
function subclassRelations(model: PackModel, ids: ModelIndexes): void {
  for (const sub of model.subclasses) {
    const owner = reference(ids.classes, sub.classId, 'class');
    if (!owner.subclassIds.includes(sub.id)) throw new Error('Nonreciprocal subclass owner');
    for (const id of [sub.foundationCardId, ...sub.upgradeCardIds]) {
      const card = reference(ids.cards, id, 'subclass card');
      if (card.cardType !== 'subclass') throw new Error('Wrong subclass card kind');
      matching(card.subclassId, sub.id, 'subclass card');
    }
    if (sub.spellcastTraitId) reference(ids.traits, sub.spellcastTraitId, 'Spellcast trait');
  }
}
function reverseDomains(model: PackModel, ids: ModelIndexes): void {
  for (const domain of model.domains) for (const classId of domain.classIds) {
    if (!reference(ids.classes, classId, 'domain class').domainIds.includes(domain.id)) throw new Error('Nonreciprocal class domain');
  }
}
function reverseFeatures(model: PackModel, ids: ModelIndexes): void {
  for (const feature of model.classFeatures) {
    const owner = reference(ids.classes, feature.classId, 'feature class');
    if (!owner.classFeatureIds.includes(feature.id)) throw new Error('Nonreciprocal class feature');
    for (const grant of feature.equipmentGrants ?? []) reference(ids.weapons, grant.equipmentId, 'equipment grant');
  }
}
function reverseRelations(model: PackModel, ids: ModelIndexes): void {
  reverseDomains(model, ids); reverseFeatures(model, ids);
  for (const item of model.items) for (const id of item.classIds ?? []) reference(ids.classes, id, 'item class');
}
function cardRelations(model: PackModel, ids: ModelIndexes): void {
  for (const card of model.cards) {
    if (card.cardType === 'domain') reference(ids.domains, card.domainId, 'card domain');
    else {
      const sub = reference(ids.subclasses, card.subclassId, 'card subclass');
      if (![sub.foundationCardId, ...sub.upgradeCardIds].includes(card.id)) throw new Error('Nonreciprocal subclass card');
    }
    actions(card.runtimeActions);
  }
}
function actions(values: readonly PackFeatureActionRecord[] | undefined): void {
  if (!values) return;
  index(values, 'action');
  for (const action of values) {
    index(action.options, 'action option');
    for (const option of action.options) index(option.enhancements, 'action enhancement');
  }
}
function runtimeIdentities(model: PackModel): void {
  const classActions = model.classes.flatMap((owner) => [
    ...(owner.hopeFeature.runtimeActions ?? []).map((action) => `${owner.id}\0${action.id}`),
    ...model.classFeatures.filter((feature) => feature.classId === owner.id)
      .flatMap((feature) => (feature.runtimeActions ?? []).map((action) => `${owner.id}\0${action.id}`)),
  ]);
  const subclassActions = model.cards.flatMap((card) => card.cardType === 'subclass'
    ? (card.runtimeActions ?? []).map((action) => `${card.subclassId}\0${action.id}`) : []);
  for (const values of [classActions, subclassActions]) {
    if (new Set(values).size !== values.length) throw new Error('Duplicate effective runtime action identity');
  }
}
type NamedFields = DeepReadonly<Pick<PackActionFeatureRecord, 'enhancements' | 'buildChoices' | 'runtimeActions'>>
  & DeepReadonly<Pick<PackAncestryFeatureRecord, 'enhancementRequestTemplates'>>
  & DeepReadonly<Pick<PackClassFeatureRecord, 'equipmentGrants'>>;
function namedFields(owner: NamedFields): void {
  index(owner.enhancements ?? [], 'enhancement');
  index(owner.enhancementRequestTemplates ?? [], 'enhancement request');
  index(owner.equipmentGrants ?? [], 'equipment grant');
  index(owner.buildChoices ?? [], 'build choice');
  for (const choice of owner.buildChoices ?? []) {
    if (choice.kind === 'single_select') index(choice.options, 'build choice option');
  }
  actions(owner.runtimeActions);
}
function requireProfileSupplier(templates: readonly DeepReadonly<ClassFeatureModuleEnhancementTemplate>[] | undefined,
  profile: PackRuntimeProfileSourceRecord | undefined): void {
  for (const template of templates ?? []) {
    if (template.profile?.scope === 'sourceProfile' && !profile) throw new Error('Missing section source profile supplier');
  }
}
function moduleNamedFields(owner: PackExternalFeatureSourceRecord | PackExternalLevelUpOptionSourceRecord, profile?: PackRuntimeProfileSourceRecord): void {
  index(owner.enhancements ?? [], 'module enhancement');
  requireProfileSupplier(owner.enhancements, profile);
  if ('enhancementRequestTemplates' in owner) {
    index(owner.enhancementRequestTemplates ?? [], 'module request');
    requireProfileSupplier(owner.enhancementRequestTemplates?.map((request) => request.enhancement), profile);
  }
  if ('runtimeActions' in owner) actions(owner.runtimeActions);
}
function inlineFeatures(features: readonly DeepReadonly<PackFeatureRecord>[]): void {
  index(features.filter((feature): feature is DeepReadonly<PackFeatureRecord> & { readonly id: string } => feature.id !== undefined), 'inline feature');
  features.forEach(namedFields);
}
function namedChildren(model: PackModel): void {
  for (const ancestry of model.ancestries) {
    index(ancestry.features, 'ancestry feature');
    ancestry.features.forEach(namedFields);
  }
  for (const transformation of model.transformations) {
    index(transformation.features, 'transformation feature'); index(transformation.questions, 'transformation question');
    transformation.features.forEach(namedFields);
  }
  for (const owner of model.classes) {
    index(owner.backgroundQuestionPrompts, 'background question'); index(owner.connectionQuestionPrompts, 'connection question');
    namedFields(owner.hopeFeature);
  }
  model.classFeatures.forEach(namedFields); model.items.forEach(namedFields); model.cards.forEach(namedFields);
  model.conditions.forEach(namedFields);
  for (const community of model.communities) namedFields(community.feature);
  for (const weapon of model.weapons) { namedFields(weapon); inlineFeatures(weapon.features); }
  for (const armor of model.armors) { namedFields(armor); inlineFeatures(armor.features); }
}
function advancementRelations(model:PackModel):void {
  index(model.advancement.tiers.map(tier=>({id:String(tier.tier)})),'tier');
  for(const tier of model.advancement.tiers) {
    index(tier.choice.options,'tier option');
    if(tier.choice.options.some(option=>option.choice!==undefined))throw Error('Unsupported root advancement choice catalogue scope');
  }
}
function validateCatalogChoices(catalogs: readonly DeepReadonly<ClassFeatureSubsystemValueCatalog>[] | undefined,
  choices: readonly (DeepReadonly<ClassFeatureSubsystemChoice> | undefined)[] | undefined): void {
  const catalogIndex = index(catalogs ?? [], 'value catalog');
  for (const choice of choices ?? []) {
    if (!choice) continue;
    index(choice.options, 'scalar choice option');
    for (const option of choice.options) {
      reference(catalogIndex, option.resolution.catalogId, 'choice catalog');
      if (!CharacterScalarDefinition.tryFromKey(option.resolution.target)?.isSingleton()) throw new Error('Missing choice scalar target');
    }
  }
}
function sourceClass(kind: ClassFeatureModuleActivationSourceKind, id: string, ids: ModelIndexes): string {
  if (kind === 'classHopeFeature') return reference(ids.classes, id, 'Hope class').id;
  if (kind === 'classFeature') return reference(ids.classFeatures, id, 'activation class feature').classId;
  if (kind === 'subclassFoundation') return reference(ids.subclasses, id, 'activation subclass').classId;
  const card = reference(ids.cards, id, 'activation card');
  if (card.cardType !== 'subclass') throw new Error('Wrong activation card kind');
  return reference(ids.subclasses, card.subclassId, 'activation card subclass').classId;
}
function catalogRelations(section: Extract<PackExternalSectionRecord, { kind: 'optionCatalog' }>, ids: ModelIndexes, classId: string): void {
  const modes = index(section.activationModes, 'activation mode');
  index(section.options, 'external option'); index(section.runtimeCapabilities, 'capability'); index(section.runtimeReminders, 'reminder');
  for (const mode of section.activationModes) {
    matching(sourceClass(mode.source.sourceKind, mode.source.sourceId, ids), classId, 'activation source');
    if (mode.waivesModeId) reference(modes, mode.waivesModeId, 'waived mode');
    if (mode.input) {
      index(mode.input.enhancements, 'mode input enhancement');
      requireProfileSupplier(mode.input.enhancements, undefined);
    }
  }
  for (const reminder of section.runtimeReminders) matching(sourceClass(reminder.sourceKind, reminder.sourceId, ids), classId, 'reminder');
  const tiers = new Set(section.options.filter((option) => option.kind === 'fixed').map((option) => option.tier));
  for (const option of section.options) {
    index(option.features, 'external feature');
    moduleNamedFields(option); option.features.forEach((feature) => moduleNamedFields(feature));
    if (option.kind !== 'fixed') for (const tier of option.composition.eligibleSourceTiers) {
      if (!tiers.has(tier)) throw new Error('Missing composition source tier');
    }
  }
}
function setupAttackRoles(section: PackSubsystemSheetRecord): void {
  const fields = index(section.setupFields, 'setup field');
  const description = reference(fields, section.attack.descriptionFieldId, 'attack description');
  const damage = reference(fields, section.attack.damageTypeFieldId, 'attack damage type');
  if (description.inputKind !== 'text' && description.inputKind !== 'textarea') throw new Error('Invalid attack description input type');
  if (damage.inputKind !== 'select') throw new Error('Invalid damage type input role');
  if (description.semanticRole || damage.semanticRole) throw new Error('Invalid attack identity role');
  for (const type of section.attack.damageTypes) {
    if (!damage.options.includes(type)) throw new Error('Missing damage type option');
  }
}
function subsystemRelations(section: PackSubsystemSheetRecord, ids: ModelIndexes, classId: string,
  records: readonly DeepReadonly<ReconstructedPackRecord>[]): void {
  const sections = index(section.sections, 'subsection');
  setupAttackRoles(section); index(section.levelUpOptions, 'training option'); index(section.counterPolicies, 'counter policy');
  assertCompanionRecordReferences({ kind: 'subsystemSheet', attack: section.attack, trainingAllowance: section.trainingAllowance },
    section, records, classId);
  for (const id of [...(section.attack.ruleSectionIds ?? []), ...(section.experiences.ruleSectionIds ?? [])]) reference(sections, id, 'rule section');
  validateCatalogChoices(section.valueCatalogs, section.levelUpOptions.map((option) => option.choice));
  for (const counter of section.counterPolicies) {
    if (!CharacterScalarDefinition.tryFromKey(counter.maximumKey)?.isSingleton()) throw new Error('Missing counter scalar maximum');
  }
  for (const option of section.levelUpOptions) moduleNamedFields(option, section.createsRuntimeProfile);
  reference(ids.classes, classId, 'subsystem class');
}
function externalRelations(model: PackModel, ids: ModelIndexes, records: readonly DeepReadonly<ReconstructedPackRecord>[]): void {
  for (const section of model.externalRulesSections) {
    const classId = externalClassId(section, records);
    if (section.kind === 'optionCatalog') catalogRelations(section, ids, classId);
    if (section.kind === 'subsystemSheet') subsystemRelations(section, ids, classId, records);
    if (section.kind === 'rulesReference' && section.flowStateCardId
      && section.flowStateCardId !== readStanceFlowStateCardId(section.sourceLink.sourceId, records)) {
      throw new Error('Flow State must match the linked subclass upgrade.');
    }
  }
}
function associations(model: PackModel, facts: ResolvedSheetFacts): void {
  if (facts.deferredEquipment.length) throw new Error('Unresolved deferred equipment');
  for (const owner of model.classes) {
    if (facts.classGuides.filter((guide) => guide.classId === owner.id).length !== 1) throw new Error('Missing/ambiguous class guide');
    for (const role of ['classGuide', 'classSheet']) {
      if (facts.associations.filter((fact) => fact.role === role && 'classId' in fact && fact.classId === owner.id).length !== 1) {
        throw new Error(`Missing/ambiguous ${role} association`);
      }
    }
  }
  for (const section of model.externalRulesSections) {
    if (!facts.associations.some((fact) => fact.role === 'externalSection' && fact.sectionId === section.id)) throw new Error('Missing external worksheet association');
  }
}
/** Actual canonical records only: source maps/facts are deliberately not fabricated for cached models. */
function canonicalRecords(model: PackModel): DeepReadonly<ReconstructedPackRecord>[] {
  // The canonical external-link/Companion owner rules address exactly these four families.
  return [
    ...model.classes.map(record => ({collection:'classes' as const,record})),
    ...model.classFeatures.map(record => ({collection:'classFeatures' as const,record})),
    ...model.subclasses.map(record => ({collection:'subclasses' as const,record})),
    ...model.cards.map(record => ({collection:'cards' as const,record})),
  ];
}
export function validateCanonicalModelReferences(model: PackModel): void {
  const ids = indexes(model);
  for (const owner of model.classes) classRelations(owner, ids);
  subclassRelations(model, ids); reverseRelations(model, ids); cardRelations(model, ids);
  namedChildren(model); advancementRelations(model); runtimeIdentities(model); externalRelations(model, ids, canonicalRecords(model));
}
export function validateModelReferences(model: PackModel, facts: ResolvedSheetFacts, _reconstruction: RecordReconstructionResult): void {
  validateCanonicalModelReferences(model);
  associations(model, facts);
}
