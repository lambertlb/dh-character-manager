import { assertSourceTextFingerprint } from '../normalization/sourceDigest';
import type {
  PackClassRecord, PackCompleteSubclassRecord, PackExternalSectionRecord, PackExternalOptionRecord,
  PackExternalSubsectionRecord, PackExternalSetupFieldRecord, PackAdvancementRecord, PackOptionCatalogRecord,
  PackSubsystemSheetRecord,
} from '../contracts/model';
import type {
  PackDomainCardRecord, PackSubclassCardRecord,
  PackClassSourceRecord, PackClassFeatureRecord, PackItemSourceRecord, PackItemRecord, PackSubclassRecord,
  PackExternalSectionSourceRecord, PackExternalOptionSourceRecord, PackExternalSubsectionSourceRecord,
  PackExternalSetupFieldSourceRecord, PackAdvancementSourceRecord,
} from '../contracts/records';

import { readAdvancingActionDie } from '../reconstruction/advancingActionDie';
import { readStanceReference } from '../reconstruction/stanceReference';

export function readClassRuntimeResource(text: string, ownerId: string): PackClassFeatureRecord['playResource'] {
  if (ownerId === 'warlock-favor') {
    assertSourceTextFingerprint(ownerId, text, '061085d6855c4636d85006dd5b81fb18c9eb0b60adbf85029f92bd66efd95fbd');
    return 'favor';
  }
  if (ownerId === 'seraph-prayer-dice') {
    assertSourceTextFingerprint(ownerId, text, '2c616f193321a8b88e536ddb29ed334d2271000d5b2d1419c499ef26e8ee32b8');
    return 'prayer-dice';
  }
  return undefined;
}

export function readSubclassRuntimeResource(text: string, ownerId: string): PackSubclassCardRecord['playResource'] {
  if (ownerId !== 'subclass-call-of-the-slayer-foundation-slayer') return;
  assertSourceTextFingerprint(ownerId, text, '59db450eff3bd46bae599a60581599ac67cbd5eb3079c285859ba93866a839c0');
  return 'slayer-dice';
}

export function completeCard(source: PackDomainCardRecord | PackSubclassCardRecord): PackDomainCardRecord | PackSubclassCardRecord {
  if (source.cardType !== 'subclass') return source;
  const playResource = readSubclassRuntimeResource(source.text, source.id);
  return { ...source, ...(playResource ? { playResource } : {}) };
}

export function completeClassFeature(source: PackClassFeatureRecord): PackClassFeatureRecord {
  const playResource = readClassRuntimeResource(source.text, source.id);
  const patronDieByLevel = readPatronDieProgression(source.text, source.id);
  const runtimeActions = source.runtimeActions?.map(action => {
    const advancingDie = readAdvancingActionDie(action.sourceText, source.id + ':' + action.id);
    return { ...action, ...(advancingDie ? { advancingDie } : {}) };
  });
  return { ...source, ...(runtimeActions ? { runtimeActions } : {}), ...(playResource ? { playResource } : {}), ...(patronDieByLevel ? { patronDieByLevel } : {}) };
}

export function readPatronDieProgression(text: string, ownerId: string): PackClassFeatureRecord['patronDieByLevel'] {
  if (ownerId !== 'warlock-patron-s-pact') return;
  assertSourceTextFingerprint(ownerId, text, '48ed7f8cd218e129a3127fb0144b5119e95d2365de8633ee53a1837e6011f857');
  return [{ level: 1, dieSize: 6 }, { level: 5, dieSize: 8 }];
}

function required<T>(value: T | undefined, field: string): T {
  if (value === undefined || value === null) throw new Error(`Missing complete field: ${field}`);
  return value;
}
function forbid(value: object, fields: readonly string[]): void {
  for (const field of fields) {
    if (Reflect.get(value, field) !== undefined) throw new Error(`Inapplicable complete field: ${field}`);
  }
}

export function completeClass(source: PackClassSourceRecord): PackClassRecord {
  const inventory = required(source.startingInventory, 'startingInventory');
  return { ...source,
    description: required(source.description, 'description'),
    suggestedTraits: required(source.suggestedTraits, 'suggestedTraits'),
    suggestedLoadout: required(source.suggestedLoadout, 'suggestedLoadout'),
    startingStressSlots: required(source.startingStressSlots, 'startingStressSlots'),
    startingHope: required(source.startingHope, 'startingHope'),
    classItemChoices: required(source.classItemChoices, 'classItemChoices'),
    backgroundQuestionPrompts: required(source.backgroundQuestionPrompts, 'backgroundQuestionPrompts'),
    connectionQuestionPrompts: required(source.connectionQuestionPrompts, 'connectionQuestionPrompts'),
    startingInventory: { ...inventory, choices: inventory.choices.map((choice) => ({ ...choice,
      label: required(choice.label, 'startingInventory choice label') })) },
  };
}
export function completeItem(source: PackItemSourceRecord): PackItemRecord {
  return { ...source, itemType: required(source.itemType, 'itemType'), text: required(source.text, 'text') };
}
export function completeSubclass(source: PackSubclassRecord): PackCompleteSubclassRecord {
  return { ...source, description: required(source.description, 'subclass description'),
    foundationFeatureText: required(source.foundationFeatureText, 'foundationFeatureText') };
}

function optionBase(source: PackExternalOptionSourceRecord) {
  return { id: source.id, name: source.name, text: source.text,
    tier: required(source.tier, 'option tier'), examples: required(source.examples, 'option examples'),
    features: required(source.features, 'option features'),
    ...(source.advantages === undefined ? {} : { advantages: source.advantages }) };
}
function fixedStats(source: PackExternalOptionSourceRecord) {
  return { traitBonus: required(source.traitBonus, 'traitBonus'), evasionBonus: required(source.evasionBonus, 'evasionBonus'),
    attack: required(source.attack, 'option attack'), enhancements: required(source.enhancements, 'option enhancements') };
}
function completeOption(source: PackExternalOptionSourceRecord): PackExternalOptionRecord {
  const base = optionBase(source);
  if (source.kind === 'fixed') {
    forbid(source, ['composition']);
    return { ...base, ...fixedStats(source), kind: 'fixed' };
  }
  if (source.kind === 'evolved') {
    forbid(source, ['traitBonus', 'evasionBonus', 'attack', 'enhancements']);
    const composition = required(source.composition, 'evolved composition');
    if (composition.kind !== 'evolved') throw new Error('Option composition kind mismatch');
    return { ...base, kind: 'evolved', composition };
  }
  return completeHybrid(source);
}
function completeHybrid(source: PackExternalOptionSourceRecord): PackExternalOptionRecord {
  if (source.kind !== 'hybrid') throw new Error('Missing complete option kind');
  const composition = required(source.composition, 'hybrid composition');
  if (composition.kind !== 'hybrid') throw new Error('Option composition kind mismatch');
  return { ...optionBase(source), ...fixedStats(source), kind: 'hybrid', composition };
}
function completeSection(source: PackExternalSubsectionSourceRecord): PackExternalSubsectionRecord {
  if (source.kind === 'rules') {
    forbid(source, ['step']);
    return { id: source.id, name: source.name, text: source.text, kind: 'rules' };
  }
  if (source.kind !== 'setupStep') throw new Error('Missing complete subsection kind');
  return { ...source, kind: 'setupStep', step: required(source.step, 'setup step') };
}
function completeSetup(source: PackExternalSetupFieldSourceRecord): PackExternalSetupFieldRecord {
  const base = { ...source, label: required(source.label, 'setup label'), helpText: required(source.helpText, 'setup helpText'),
    required: required(source.required, 'setup required') };
  if (source.inputKind === 'select') return { ...base, inputKind: 'select', options: required(source.options, 'select options') };
  if (source.inputKind !== 'text' && source.inputKind !== 'textarea') throw new Error('Missing complete setup inputKind');
  return { ...base, inputKind: source.inputKind };
}
function externalBase(source: PackExternalSectionSourceRecord) {
  return { id: source.id, name: source.name, text: source.text, sourceLink: source.sourceLink };
}
const CATALOG_FIELDS = ['runtimeMode', 'actionLabel', 'options', 'activationModes', 'runtimeCapabilities', 'runtimeReminders', 'choiceGuidance'];
const SUBSYSTEM_FIELDS = ['createsRuntimeProfile', 'sections', 'setupFields', 'levelUpOptions', 'setupGuidance', 'experiences',
  'attack', 'stress', 'trainingAllowance', 'valueCatalogs', 'counterPolicies'];
function completeCatalog(source: PackExternalSectionSourceRecord): PackOptionCatalogRecord {
  forbid(source, SUBSYSTEM_FIELDS);
  return { ...externalBase(source), kind: 'optionCatalog',
    runtimeMode: required(source.runtimeMode, 'runtimeMode'), actionLabel: required(source.actionLabel, 'actionLabel'),
    options: required(source.options, 'options').map(completeOption),
    activationModes: required(source.activationModes, 'activationModes'),
    runtimeCapabilities: required(source.runtimeCapabilities, 'runtimeCapabilities'),
    runtimeReminders: required(source.runtimeReminders, 'runtimeReminders'),
    ...(source.choiceGuidance === undefined ? {} : { choiceGuidance: source.choiceGuidance }),
  };
}
function completeSubsystem(source: PackExternalSectionSourceRecord): PackSubsystemSheetRecord {
  forbid(source, CATALOG_FIELDS);
  const profile = required(source.createsRuntimeProfile, 'createsRuntimeProfile');
  return { ...externalBase(source), kind: 'subsystemSheet',
    createsRuntimeProfile: { ...profile, baseValues: required(profile.baseValues, 'profile baseValues') },
    sections: required(source.sections, 'sections').map(completeSection),
    setupFields: required(source.setupFields, 'setupFields').map(completeSetup),
    levelUpOptions: required(source.levelUpOptions, 'levelUpOptions').map((option) => ({ ...option,
      maxSelections: required(option.maxSelections, 'maxSelections') })),
    setupGuidance: required(source.setupGuidance, 'setupGuidance'), experiences: required(source.experiences, 'experiences'),
    attack: required(source.attack, 'attack'), stress: required(source.stress, 'stress'),
    trainingAllowance: required(source.trainingAllowance, 'trainingAllowance'),
    valueCatalogs: required(source.valueCatalogs, 'valueCatalogs'), counterPolicies: required(source.counterPolicies, 'counterPolicies'),
  };
}
export function completeExternal(source: PackExternalSectionSourceRecord): PackExternalSectionRecord {
  if (source.kind === 'optionCatalog') return completeCatalog(source);
  if (source.kind === 'subsystemSheet') return completeSubsystem(source);
  if (source.kind !== 'rulesReference') throw new Error('Missing complete external kind');
  forbid(source, [...CATALOG_FIELDS, ...SUBSYSTEM_FIELDS]);
  const stances = source.sourceLink.sourceKind === 'subclassFoundation'
    ? readStanceReference(source.id, source.text)
    : undefined;
  return { ...externalBase(source), kind: 'rulesReference', ...(stances ? { stances } : {}) };
}
export function completeAdvancement(source: PackAdvancementSourceRecord | undefined): PackAdvancementRecord {
  return { tiers: required(source, 'advancement').tiers.map((tier) => ({ ...tier, choice: { ...tier.choice,
    chooseCount: required(tier.choice.chooseCount, 'chooseCount'),
    allowPreviousTierOptions: required(tier.choice.allowPreviousTierOptions, 'allowPreviousTierOptions'),
    options: tier.choice.options.map((option) => ({ ...option, kind: required(option.kind, 'advancement option kind') })),
  } })) };
}
