import test from 'node:test';
import assert from 'node:assert/strict';
import type {PackModel} from '../../../src/compiler/contracts/model';
import {createCompilerInspection} from '../../../src/compiler/browser/compilerInspection';
const model:PackModel={meta:{id:'test',name:'Test',version:'1',description:'',compatibility:{minAppVersion:'1'}},traits:[{id:'strength',name:'Strength',description:'source'}],classes:[],classFeatures:[],subclasses:[],externalRulesSections:[],ancestries:[],communities:[],domains:[],cards:[],weapons:[],armors:[],conditions:[],items:[],transformations:[],advancement:{tiers:[]}};
function fixture(){
 return {inspection:createCompilerInspection()};
}
test('inspection queries all canonical collections and returns existing readonly record identities',()=>{
 const {inspection}=fixture();assert.equal(inspection.getCollections(model).length,14);
 assert.deepEqual(inspection.getRecords(model,'traits'),[{id:'strength',name:'Strength'}]);
 assert.equal(inspection.getRecord(model,'traits','strength'),model.traits[0]);assert.equal(inspection.getRecord(model,'traits','missing'),null);
});
test('inspection no longer exposes temporary old-pack comparison',()=>{assert.equal('compare'in fixture().inspection,false);});
