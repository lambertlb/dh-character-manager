import type {PackModel} from '../contracts/model';
import type {CompilerCollection,CompilerCollectionRecord,CompilerInspection} from '../contracts/browser';

const collections = ['traits','classes','classFeatures','subclasses','externalRulesSections','ancestries',
  'communities','domains','cards','weapons','armors','conditions','items','transformations'] as const satisfies readonly CompilerCollection[];
export function createCompilerInspection():CompilerInspection {
  return Object.freeze({
    getCollections:(model:PackModel)=>Object.freeze(collections.map(collection=>Object.freeze({collection,count:model[collection].length}))),
    getRecords:(model:PackModel,collection:CompilerCollection)=>Object.freeze(model[collection].map(record=>Object.freeze({id:record.id,name:record.name}))),
    getRecord:(model:PackModel,collection:CompilerCollection,id:string)=>model[collection].find(record=>record.id===id)??null,
  });
}
