import type { PackModel, PackModelMeta } from '../contracts/model';
import { modelObject, modelIdentity, modelString, modelArray } from './modelNestedDecoder';
import {
  modelTrait, modelDomain, modelCommunity, modelAncestry, modelTransformation, modelCondition,
  modelItem, modelClassFeature, modelCard, modelWeapon, modelArmor, modelClass, modelSubclass, modelAdvancement, modelExternal,
} from './modelRecordDecoder';
import { validateCanonicalModelReferences } from '../assembly/packModelReferences';

function meta(value: unknown): PackModelMeta {
  const v = modelObject(value, ['id', 'name', 'version', 'description', 'compatibility']);
  const compatibility = modelObject(v.compatibility, ['minAppVersion']);
  return { id: modelIdentity(v.id), name: modelIdentity(v.name), version: modelIdentity(v.version), description: modelString(v.description),
    compatibility: { minAppVersion: modelIdentity(compatibility.minAppVersion) } };
}
export function decodeCanonicalModel(value: unknown): PackModel {
  const v = modelObject(value, ['meta', 'traits', 'classes', 'classFeatures', 'subclasses', 'externalRulesSections', 'ancestries', 'communities',
    'domains', 'cards', 'weapons', 'armors', 'conditions', 'items', 'transformations', 'advancement']);
  const model: PackModel = { meta: meta(v.meta), traits: modelArray(v.traits, modelTrait), classes: modelArray(v.classes, modelClass),
    classFeatures: modelArray(v.classFeatures, modelClassFeature), subclasses: modelArray(v.subclasses, modelSubclass),
    externalRulesSections: modelArray(v.externalRulesSections, modelExternal), ancestries: modelArray(v.ancestries, modelAncestry),
    communities: modelArray(v.communities, modelCommunity), domains: modelArray(v.domains, modelDomain), cards: modelArray(v.cards, modelCard),
    weapons: modelArray(v.weapons, modelWeapon), armors: modelArray(v.armors, modelArmor), conditions: modelArray(v.conditions, modelCondition),
    items: modelArray(v.items, modelItem), transformations: modelArray(v.transformations, modelTransformation), advancement: modelAdvancement(v.advancement) };
  validateCanonicalModelReferences(model);
  return model;
}
