import type {
  PackTraitRecord, PackDomainRecord, PackCommunityRecord, PackAncestryRecord, PackTransformationRecord,
  PackConditionRecord, PackItemRecord, PackClassFeatureRecord, PackDomainCardRecord, PackSubclassCardRecord,
  PackWeaponRecord, PackArmorRecord, PackAdvancementOptionKind,
} from '../contracts/records';
import type { PackClassRecord, PackCompleteSubclassRecord, PackAdvancementRecord } from '../contracts/model';
import type { DomainCardContentBlock, ClassPackAdvancementOption, CharacterTraitId } from '../../app/types';
import { normalizeInspectedEnhancementTemplateRecords, readScalarEnhancementTemplate } from '../../app/enhancements/enhancementTemplateCodec';
import { CharacterScalarDefinition } from '../../app/scalars/scalarDefinitions.generated.ts';
import { readModuleProfileBaseValues, readModuleValueCatalog, readModuleSubsystemChoice } from '../../app/enhancements/moduleStructureCodec';
import {
  modelObject as object, modelIdentity as id, modelString as text, modelNumber as finite,
  modelInteger as integer, modelBoolean as boolean, modelMember as member, modelArray as array,
  modelOptional as optional, modelStrings as strings, modelIds as ids, modelFeature, modelActionFields,
  modelAncestryFeature, modelInventory, modelEquipmentGrant, modelAttackTrait, modelDamage,
} from './modelNestedDecoder';

import { readStanceReference } from '../reconstruction/stanceReference';
import { readClassRuntimeResource, readSubclassRuntimeResource, readPatronDieProgression } from '../assembly/packModelCompleteness';

const enhancements = (value: unknown) => normalizeInspectedEnhancementTemplateRecords(array(value, item => item), 'verbatim');
const featureFields = ['enhancements', 'runtimeActions', 'buildChoices'];
export function modelTrait(value: unknown): PackTraitRecord {
  const v = object(value, ['id', 'name', 'description', 'quickUse']);
  return { id: id(v.id), name: id(v.name), description: text(v.description), quickUse: text(v.quickUse) };
}
export function modelDomain(value: unknown): PackDomainRecord {
  const v = object(value, ['id', 'name', 'description', 'classIds']);
  return { id: id(v.id), name: id(v.name), description: text(v.description), classIds: ids(v.classIds) };
}
export function modelCommunity(value: unknown): PackCommunityRecord {
  const v = object(value, ['id', 'name', 'description', 'feature']);
  const f = modelFeature(v.feature, true);
  return { id: id(v.id), name: id(v.name), description: text(v.description), feature: { ...f, id: id(object(v.feature, ['id', 'name', 'text'], ['enhancements']).id) } };
}
export function modelAncestry(value: unknown): PackAncestryRecord {
  const v = object(value, ['id', 'name', 'description', 'features']);
  return { id: id(v.id), name: id(v.name), description: text(v.description), features: array(v.features, modelAncestryFeature) };
}
function identifiedFeature(value: unknown) {
  const v = object(value, ['id', 'name', 'text'], ['enhancements']);
  return { ...modelFeature(v, true), id: id(v.id) };
}
export function modelTransformation(value: unknown): PackTransformationRecord {
  const v = object(value, ['id', 'name', 'text', 'features', 'questions']);
  return { id: id(v.id), name: id(v.name), text: text(v.text), features: array(v.features, identifiedFeature),
    questions: array(v.questions, raw => { const q = object(raw, ['id', 'prompt']); return { id: id(q.id), prompt: text(q.prompt) }; }) };
}
export function modelCondition(value: unknown): PackConditionRecord {
  const v = object(value, ['id', 'name', 'text'], ['enhancements']);
  return { id: id(v.id), name: id(v.name), text: text(v.text), ...optional(v, 'enhancements', enhancements) };
}
export function modelItem(value: unknown): PackItemRecord {
  const v = object(value, ['id', 'name', 'text', 'itemType'], ['classIds', 'starter', 'carriesSpells', 'maxStack', 'enhancements', 'runtimeActions']);
  return { id: id(v.id), name: id(v.name), text: text(v.text),
    itemType: member(v.itemType, ['consumable', 'loot', 'class-item', 'starter-gear', 'spellcasting-focus']),
    ...optional(v, 'classIds', ids), ...optional(v, 'starter', boolean), ...optional(v, 'carriesSpells', boolean),
    ...optional(v, 'maxStack', raw => integer(raw, 1)), ...optional(v, 'enhancements', enhancements), ...modelActionFields(v) };
}
export function modelClassFeature(value: unknown): PackClassFeatureRecord {
  const v = object(value, ['id', 'name', 'text', 'classId'], [...featureFields, 'equipmentGrants', 'playResource', 'patronDieByLevel']);
  assertClassRuntimeResource(v);
  return { id: id(v.id), name: id(v.name), text: text(v.text), classId: id(v.classId),
    ...optional(v, 'enhancements', enhancements), ...modelActionFields(v), ...optional(v, 'equipmentGrants', raw => array(raw, modelEquipmentGrant)),
    ...optional(v, 'playResource', raw => member(raw, ['favor', 'prayer-dice'] as const)),
    ...optional(v, 'patronDieByLevel', raw => readModelPatronDie(raw, text(v.text), id(v.id))) };
}

function readModelPatronDie(value: unknown, sourceText: string, ownerId: string) {
  const rows = array(value, raw => {
    const row = object(raw, ['level', 'dieSize']);
    return { level: integer(row.level, 1), dieSize: member(row.dieSize, [4, 6, 8, 10, 12, 20] as const) };
  });
  if (JSON.stringify(rows) !== JSON.stringify(readPatronDieProgression(sourceText, ownerId))) {
    throw new Error('Patron Die progression must match its authored rule.');
  }
  return rows;
}
function assertClassRuntimeResource(row: Record<string, unknown>): void {
  if (row.playResource !== undefined && row.playResource !== readClassRuntimeResource(text(row.text), id(row.id))) {
    throw new Error('Class runtime resource must agree with its authored rule.');
  }
}
function contentBlock(value: unknown): DomainCardContentBlock {
  const raw = object(value, ['kind'], ['text', 'leadIn', 'items']);
  if (raw.kind === 'text') {
    const v = object(raw, ['kind', 'text']);
    return { kind: 'text', text: text(v.text) };
  }
  const v = object(raw, ['kind', 'items'], ['leadIn']);
  member(v.kind, ['options']);
  return { kind: 'options', ...optional(v, 'leadIn', text), items: array(v.items, item => {
    const o = object(item, ['text'], ['name']);
    return { text: text(o.text), ...optional(o, 'name', text) };
  }) };
}
export function modelCard(value: unknown): PackDomainCardRecord | PackSubclassCardRecord {
  const v = object(value, ['id', 'name', 'text', 'cardType'], [...featureFields, 'domainId', 'level', 'cardKind', 'recallCost', 'contentBlocks', 'subclassId', 'playResource']);
  const base = { id: id(v.id), name: id(v.name), text: text(v.text), ...optional(v, 'enhancements', enhancements), ...modelActionFields(v) };
  if (v.cardType === 'subclass') {
    object(v, ['id', 'name', 'text', 'cardType', 'subclassId'], [...featureFields, 'playResource']);
    if (v.playResource !== undefined && v.playResource !== readSubclassRuntimeResource(text(v.text), id(v.id))) {
      throw new Error('Subclass resource must agree with its authored rule.');
    }
    return { ...base, cardType: 'subclass', subclassId: id(v.subclassId),
      ...optional(v, 'playResource', raw => member(raw, ['slayer-dice'] as const)) };
  }
  object(v, ['id', 'name', 'text', 'cardType', 'domainId', 'level', 'cardKind', 'recallCost'], [...featureFields, 'contentBlocks']);
  member(v.cardType, ['domain']);
  return { ...base, cardType: 'domain', domainId: id(v.domainId), level: integer(v.level, 1), recallCost: integer(v.recallCost),
    cardKind: member(v.cardKind, ['ability', 'spell', 'grimoire']), ...optional(v, 'contentBlocks', raw => array(raw, contentBlock)) };
}
export function modelWeapon(value: unknown): PackWeaponRecord {
  const v = object(value, ['id', 'name', 'slot', 'attackTrait', 'range', 'damage', 'features'], ['doesNotOccupyWeaponSlot', 'tier', 'burden', 'enhancements']);
  return { id: id(v.id), name: id(v.name), slot: member(v.slot, ['primary', 'secondary']), attackTrait: modelAttackTrait(v.attackTrait),
    range: id(v.range), damage: modelDamage(v.damage), features: array(v.features, raw => modelFeature(raw)),
    ...optional(v, 'doesNotOccupyWeaponSlot', raw => member(raw, [true])), ...optional(v, 'tier', raw => integer(raw, 1)),
    ...optional(v, 'burden', text), ...optional(v, 'enhancements', enhancements) };
}
export function modelArmor(value: unknown): PackArmorRecord {
  const v = object(value, ['id', 'name', 'tier', 'baseThresholds', 'armorScore', 'armorSlots', 'features'], ['enhancements']);
  const t = object(v.baseThresholds, ['minor', 'major', 'severe']);
  return { id: id(v.id), name: id(v.name), tier: integer(v.tier, 1), baseThresholds: { minor: finite(t.minor), major: finite(t.major), severe: finite(t.severe) },
    armorScore: integer(v.armorScore), armorSlots: integer(v.armorSlots), features: array(v.features, raw => modelFeature(raw)),
    ...optional(v, 'enhancements', enhancements) };
}
function hope(value: unknown) {
  const v = object(value, ['name', 'text'], ['id', ...featureFields]);
  return { name: id(v.name), text: text(v.text), ...optional(v, 'id', id), ...optional(v, 'enhancements', enhancements), ...modelActionFields(v) };
}
function suggestedTraits(value: unknown): Partial<Record<CharacterTraitId, number>> {
  const v = object(value, [], ['agility', 'strength', 'finesse', 'instinct', 'presence', 'knowledge']);
  return { ...optional(v, 'agility', finite), ...optional(v, 'strength', finite), ...optional(v, 'finesse', finite),
    ...optional(v, 'instinct', finite), ...optional(v, 'presence', finite), ...optional(v, 'knowledge', finite) };
}
function loadout(value: unknown) {
  const v = object(value, [], ['primaryWeaponId', 'secondaryWeaponId', 'armorId']);
  return { ...optional(v, 'primaryWeaponId', id), ...optional(v, 'secondaryWeaponId', id), ...optional(v, 'armorId', id) };
}
function question(value: unknown) {
  const v = object(value, ['id', 'text']);
  return { id: id(v.id), text: id(v.text) };
}
function classBaseValues(value: unknown) {
  const bases = readModuleProfileBaseValues(value);
  if (Object.keys(bases).some(key => CharacterScalarDefinition.fromKey(key).category !== 'class')) throw Error('Invalid class base scalar');
  return bases;
}
function classAdvancement(value: unknown): ClassPackAdvancementOption {
  const v = object(value, ['id', 'tier', 'name', 'text', 'maxSelections', 'choice']);
  return { id: id(v.id), tier: member(v.tier, [2, 3, 4]), name: id(v.name), text: text(v.text), maxSelections: member(v.maxSelections, [1]),
    choice: readModuleSubsystemChoice(v.choice, 'verbatim') };
}
export function modelClass(value: unknown): PackClassRecord {
  const v = object(value, ['id', 'name', 'domainIds', 'startingEvasion', 'startingHpSlots', 'classFeatureIds', 'subclassIds', 'overviewText', 'hopeFeature',
    'description', 'suggestedTraits', 'suggestedLoadout', 'startingStressSlots', 'startingHope', 'startingInventory', 'classItemChoices', 'backgroundQuestionPrompts', 'connectionQuestionPrompts'],
  ['baseValues', 'valueCatalogs', 'advancementOptions']);
  return { id: id(v.id), name: id(v.name), domainIds: ids(v.domainIds), startingEvasion: finite(v.startingEvasion), startingHpSlots: integer(v.startingHpSlots, 1),
    classFeatureIds: ids(v.classFeatureIds), subclassIds: ids(v.subclassIds), overviewText: text(v.overviewText), hopeFeature: hope(v.hopeFeature),
    description: text(v.description), suggestedTraits: suggestedTraits(v.suggestedTraits), suggestedLoadout: loadout(v.suggestedLoadout),
    startingStressSlots: integer(v.startingStressSlots, 1), startingHope: integer(v.startingHope), startingInventory: modelInventory(v.startingInventory),
    classItemChoices: ids(v.classItemChoices), backgroundQuestionPrompts: array(v.backgroundQuestionPrompts, question), connectionQuestionPrompts: array(v.connectionQuestionPrompts, question),
    ...optional(v, 'baseValues', classBaseValues), ...optional(v, 'valueCatalogs', raw => array(raw, item => readModuleValueCatalog(item, 'verbatim'))),
    ...optional(v, 'advancementOptions', raw => array(raw, classAdvancement)) };
}
export function modelSubclass(value: unknown): PackCompleteSubclassRecord {
  const v = object(value, ['id', 'name', 'classId', 'foundationCardId', 'upgradeCardIds', 'description', 'foundationFeatureText'], ['spellcastTraitId']);
  return { id: id(v.id), name: id(v.name), classId: id(v.classId), foundationCardId: id(v.foundationCardId), upgradeCardIds: ids(v.upgradeCardIds),
    description: text(v.description), foundationFeatureText: text(v.foundationFeatureText), ...optional(v, 'spellcastTraitId', id) };
}
function advancementOption(value: unknown) {
  const v = object(value, ['id', 'text', 'kind'], ['maxCardLevel', 'choice']);
  const kinds: readonly PackAdvancementOptionKind[] = ['trait-bonus', 'hit-point-slot', 'stress-slot', 'experience-bonus', 'domain-card', 'evasion-bonus', 'subclass-upgrade', 'proficiency-increase', 'multiclass', 'level-update-and-domain-card'];
  return { id: id(v.id), text: text(v.text), kind: member(v.kind, kinds), ...optional(v, 'maxCardLevel', raw => integer(raw, 1)),
    ...optional(v, 'choice', raw => readModuleSubsystemChoice(raw, 'verbatim')) };
}
export function modelAdvancement(value: unknown): PackAdvancementRecord {
  const v = object(value, ['tiers']);
  return { tiers: array(v.tiers, raw => {
    const t = object(raw, ['tier', 'levelRange', 'choice', 'fixedBenefits']);
    const range = array(t.levelRange, item => integer(item, 1));
    if (range.length !== 2 || range[1] < range[0]) throw Error('Invalid advancement range');
    const c = object(t.choice, ['caption', 'chooseCount', 'allowPreviousTierOptions', 'options']);
    const f = object(t.fixedBenefits, ['benefits']);
    return { tier: integer(t.tier, 1), levelRange: [range[0], range[1]], fixedBenefits: { benefits: strings(f.benefits) },
      choice: { caption: text(c.caption), chooseCount: integer(c.chooseCount, 1), allowPreviousTierOptions: boolean(c.allowPreviousTierOptions), options: array(c.options, advancementOption) } };
  }) };
}

// Module leaves remain in their canonical strict codec; this boundary owns only complete record envelopes.
import type { PackExternalSectionRecord, PackExternalOptionRecord, PackExternalSubsectionRecord,
  PackExternalSetupFieldRecord, PackExternalLevelUpOptionRecord } from '../contracts/model';
import { readModuleActivationMode, readModuleCapability, readModuleReminder, readModuleComposition, readModuleCounterPolicy } from '../../app/enhancements/moduleStructureCodec';
import { readModuleEnhancement, readModuleEnhancementRequest } from '../../app/enhancements/moduleEnhancementCodec';
import { readPackFeatureActionRecord } from '../../app/enhancements/featureActionCodec';
import { modelModuleFeature } from './modelNestedDecoder';

function externalSourceLink(value: unknown) {
  const v = object(value, ['sourceKind', 'sourceId', 'referenceText', 'externalSectionId']);
  return { sourceKind: member(v.sourceKind, ['classFeature', 'subclassFoundation', 'subclassCard']), sourceId: id(v.sourceId),
    referenceText: id(v.referenceText), externalSectionId: id(v.externalSectionId) };
}
function moduleAttack(value: unknown) {
  const v = object(value, ['range', 'trait', 'damage', 'damageType']);
  return { range: id(v.range), trait: id(v.trait), damage: id(v.damage), damageType: id(v.damageType) };
}
function fixedOption(v: Record<string, unknown>) {
  const bonus = object(v.traitBonus, ['trait', 'value']);
  return { traitBonus: { trait: id(bonus.trait), value: finite(bonus.value) }, evasionBonus: finite(v.evasionBonus),
    attack: moduleAttack(v.attack), enhancements: array(v.enhancements, raw => readModuleEnhancement(raw, 'verbatim')) };
}
function externalOption(value: unknown): PackExternalOptionRecord {
  const common = ['id', 'name', 'text', 'kind', 'tier', 'examples', 'features'];
  const raw = object(value, common, ['advantages', 'traitBonus', 'evasionBonus', 'attack', 'enhancements', 'composition']);
  const base = { id: id(raw.id), name: id(raw.name), text: text(raw.text), tier: integer(raw.tier, 1), examples: strings(raw.examples),
    features: array(raw.features, modelModuleFeature), ...optional(raw, 'advantages', strings) };
  if (raw.kind === 'evolved') {
    object(raw, [...common, 'composition'], ['advantages']);
    const composition = readModuleComposition(raw.composition);
    if (composition.kind !== 'evolved') throw Error('Wrong evolved composition');
    return { ...base, kind: 'evolved', composition };
  }
  return fixedOrHybridOption(raw, common, base);
}
function fixedOrHybridOption(raw: Record<string, unknown>, common: readonly string[], base: Pick<PackExternalOptionRecord, 'id' | 'name' | 'text' | 'tier' | 'examples' | 'features' | 'advantages'>): PackExternalOptionRecord {
  const stats = ['traitBonus', 'evasionBonus', 'attack', 'enhancements'];
  if (raw.kind === 'fixed') {
    object(raw, [...common, ...stats], ['advantages']);
    return { ...base, ...fixedOption(raw), kind: 'fixed' };
  }
  object(raw, [...common, ...stats, 'composition'], ['advantages']);
  member(raw.kind, ['hybrid']);
  const composition = readModuleComposition(raw.composition);
  if (composition.kind !== 'hybrid') throw Error('Wrong hybrid composition');
  return { ...base, ...fixedOption(raw), kind: 'hybrid', composition };
}
function subsection(value: unknown): PackExternalSubsectionRecord {
  const raw = object(value, ['id', 'name', 'text', 'kind'], ['step']);
  const base = { id: id(raw.id), name: id(raw.name), text: text(raw.text) };
  if (raw.kind === 'rules') { object(raw, ['id', 'name', 'text', 'kind']); return { ...base, kind: 'rules' }; }
  object(raw, ['id', 'name', 'text', 'kind', 'step']);
  member(raw.kind, ['setupStep']);
  return { ...base, kind: 'setupStep', step: integer(raw.step, 1) };
}
function setupField(value: unknown): PackExternalSetupFieldRecord {
  const v = object(value, ['id', 'label', 'helpText', 'required', 'inputKind'], ['options', 'semanticRole']);
  const base = { id: id(v.id), label: text(v.label), helpText: text(v.helpText), required: boolean(v.required),
    ...optional(v, 'semanticRole', raw => member(raw, ['identityName'])) };
  if (v.inputKind === 'select') return { ...base, inputKind: 'select', options: strings(v.options) };
  return { ...base, inputKind: member(v.inputKind, ['text', 'textarea']), ...optional(v, 'options', strings) };
}
function levelUpOption(value: unknown): PackExternalLevelUpOptionRecord {
  const v = object(value, ['id', 'name', 'text', 'maxSelections'], ['enhancements', 'enhancementRequestTemplates', 'choice', 'runtimeActions']);
  return { id: id(v.id), name: id(v.name), text: text(v.text), maxSelections: integer(v.maxSelections, 1),
    ...optional(v, 'enhancements', raw => array(raw, item => readModuleEnhancement(item, 'verbatim'))),
    ...optional(v, 'enhancementRequestTemplates', raw => array(raw, item => readModuleEnhancementRequest(item, 'verbatim'))),
    ...optional(v, 'choice', raw => readModuleSubsystemChoice(raw, 'verbatim')),
    ...optional(v, 'runtimeActions', raw => array(raw, item => readPackFeatureActionRecord(item, 'verbatim'))) };
}
function profile(value: unknown) {
  const v = object(value, ['profileKind', 'defaultLabel', 'baseValues']);
  return { profileKind: member(v.profileKind, ['companion', 'reference']), defaultLabel: id(v.defaultLabel), baseValues: readModuleProfileBaseValues(v.baseValues) };
}
function experiences(value: unknown) {
  const v = object(value, ['text', 'startingCount', 'startingModifier', 'newExperienceModifier', 'examples'], ['ruleSectionIds']);
  return { text: text(v.text), startingCount: integer(v.startingCount, 1), startingModifier: finite(v.startingModifier), newExperienceModifier: finite(v.newExperienceModifier),
    examples: strings(v.examples), ...optional(v, 'ruleSectionIds', ids) };
}
function companionAttack(value: unknown) {
  const v = object(value, ['text', 'damage', 'range', 'damageTypes', 'descriptionFieldId', 'damageTypeFieldId'], ['ruleSectionIds']);
  return { text: text(v.text), damage: id(v.damage), range: id(v.range), damageTypes: strings(v.damageTypes),
    descriptionFieldId: id(v.descriptionFieldId), damageTypeFieldId: id(v.damageTypeFieldId), ...optional(v, 'ruleSectionIds', ids) };
}
function stress(value: unknown) {
  const v = object(value, ['text', 'rules', 'recoveryRules', 'damageHandling']);
  return { text: text(v.text), rules: strings(v.rules), recoveryRules: strings(v.recoveryRules), damageHandling: id(v.damageHandling) };
}
function training(value: unknown) {
  const v = object(value, ['startingLevel', 'picksPerLevel', 'bonuses']);
  return { startingLevel: integer(v.startingLevel, 1), picksPerLevel: integer(v.picksPerLevel, 1), bonuses: array(v.bonuses, raw => {
    const b = object(raw, ['sourceKind', 'sourceId', 'count']);
    return { sourceKind: member(b.sourceKind, ['subclassCard']), sourceId: id(b.sourceId), count: integer(b.count, 1) };
  }) };
}
const CATALOG = ['runtimeMode', 'actionLabel', 'options', 'activationModes', 'runtimeCapabilities', 'runtimeReminders'];
const SUBSYSTEM = ['createsRuntimeProfile', 'sections', 'setupFields', 'levelUpOptions', 'setupGuidance', 'experiences', 'attack', 'stress', 'trainingAllowance', 'valueCatalogs', 'counterPolicies'];
function externalCatalog(v: Record<string, unknown>, base: Pick<PackExternalSectionRecord, 'id' | 'name' | 'text' | 'sourceLink'>): PackExternalSectionRecord {
  object(v, ['id', 'name', 'text', 'kind', 'sourceLink', ...CATALOG], ['choiceGuidance']);
  const mode = object(v.runtimeMode, ['kind', 'defaultLabel']);
  return { ...base, kind: 'optionCatalog', runtimeMode: { kind: member(mode.kind, ['alternateForm']), defaultLabel: id(mode.defaultLabel) },
    actionLabel: id(v.actionLabel), options: array(v.options, externalOption),
    activationModes: array(v.activationModes, raw => readModuleActivationMode(raw, 'verbatim')),
    runtimeCapabilities: array(v.runtimeCapabilities, raw => readModuleCapability(raw, 'verbatim')),
    runtimeReminders: array(v.runtimeReminders, raw => readModuleReminder(raw, 'verbatim')),
    ...optional(v, 'choiceGuidance', raw => { const g = object(raw, ['advantages']); return { advantages: text(g.advantages) }; }) };
}
function externalSubsystem(v: Record<string, unknown>, base: Pick<PackExternalSectionRecord, 'id' | 'name' | 'text' | 'sourceLink'>): PackExternalSectionRecord {
  object(v, ['id', 'name', 'text', 'kind', 'sourceLink', ...SUBSYSTEM]);
  const guidance = object(v.setupGuidance, ['text']);
  return { ...base, kind: 'subsystemSheet', createsRuntimeProfile: profile(v.createsRuntimeProfile), sections: array(v.sections, subsection),
    setupFields: array(v.setupFields, setupField), levelUpOptions: array(v.levelUpOptions, levelUpOption), setupGuidance: { text: text(guidance.text) },
    experiences: experiences(v.experiences), attack: companionAttack(v.attack), stress: stress(v.stress), trainingAllowance: training(v.trainingAllowance),
    valueCatalogs: array(v.valueCatalogs, raw => readModuleValueCatalog(raw, 'verbatim')),
    counterPolicies: array(v.counterPolicies, raw => readModuleCounterPolicy(raw, 'verbatim')) };
}
export function modelExternal(value: unknown): PackExternalSectionRecord {
  const v = object(value, ['id', 'name', 'text', 'kind', 'sourceLink'], [...CATALOG, ...SUBSYSTEM, 'choiceGuidance', 'stances', 'flowStateCardId']);
  const base = { id: id(v.id), name: id(v.name), text: text(v.text), sourceLink: externalSourceLink(v.sourceLink) };
  if (v.kind === 'optionCatalog') return externalCatalog(v, base);
  if (v.kind === 'subsystemSheet') return externalSubsystem(v, base);
  object(v, ['id', 'name', 'text', 'kind', 'sourceLink'], ['stances', 'flowStateCardId']);
  member(v.kind, ['rulesReference']);
  const stances = v.stances === undefined ? undefined : readModelStances(v.stances);
  const flowStateCardId = v.flowStateCardId === undefined ? undefined : id(v.flowStateCardId);
  assertStanceReference(base, stances, flowStateCardId);
  return { ...base, kind: 'rulesReference', ...(stances ? { stances } : {}), ...(flowStateCardId ? { flowStateCardId } : {}) };
}

function assertStanceReference(
  base: Pick<PackExternalSectionRecord, 'id' | 'text' | 'sourceLink'>,
  stances: ReturnType<typeof readModelStances> | undefined,
  flowStateCardId: string | undefined,
): void {
  if (!stances && !flowStateCardId) return;
  const expected = readStanceReference(base.id, base.text);
  const hasRuntime = flowStateCardId || stances?.some(stance => stance.runtime);
  const comparison = hasRuntime ? expected : expected?.map(({ runtime: _runtime, ...stance }) => stance);
  if (!stances || base.sourceLink.sourceKind !== 'subclassFoundation' || JSON.stringify(stances) !== JSON.stringify(comparison)) {
    throw new Error('Stance records must agree with their linked rules reference');
  }
}

function readModelStances(value: unknown) {
  return array(value, item => {
    const row = object(item, ['id', 'name', 'tier', 'text'], ['runtime']);
    return { id: id(row.id), name: id(row.name), tier: integer(row.tier), text: text(row.text),
      ...optional(row, 'runtime', readStanceRule) };
  });
}

function readStanceRule(value: unknown) {
  const row = object(value, ['kind'], ['effects']);
  const kind = member(row.kind, ['trait_damage', 'fixed'] as const);
  if (kind === 'fixed') return { kind, effects: array(row.effects, readScalarEnhancementTemplate) };
  object(row, ['kind']);
  return { kind };
}
