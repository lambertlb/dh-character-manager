import { createSyntheticPack } from './syntheticPack.ts';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAppManagers} from '../../src/app/createAppManagers.ts';
import type {IPackManager} from '../../src/app/types.ts';
import type {PackModel} from '../../src/compiler/contracts/model.ts';

// Actor/composition fixtures fake ONLY the public replay collaborator. These tests
// make no source-derivation claim; fresh validation and persisted decoding are real.
const fixtures=new WeakMap<IPackManager,{model:PackModel}>();
export function readCompiledFixture():PackModel {
 return createSyntheticPack();
}
export async function createFixtureManagers(options:{signal?:AbortSignal;model?:PackModel}={}) {
 const {model,...managerOptions}=options;
 const state={model:model??readCompiledFixture()};
 const managers=await createAppManagers({...managerOptions,compilationReplay:{async replay(input){input.signal.throwIfAborted();return {model:state.model,documents:input.documents};}}});
 fixtures.set(managers.packManager,state);
 return managers;
}
export async function acceptFixturePack(owner:IPackManager,model?:unknown):Promise<void> {
 const state=fixtures.get(owner);assert.ok(state,'Fixture graph must inject replay explicitly');
 // This test-data assertion does not authorize admission: the real Verifier closes
 // candidate and replay output and the real Pack owner commits only verified data.
 model=model===undefined?state.model:model;
 state.model=model as PackModel;
 const source={id:'1'.repeat(32),url:'https://example.test/actor-fixture.pdf'};
 const documents=[{source,finalUrl:source.url,format:'daggerheart-rules-v2',pdfSha256:'a'.repeat(64),markdown:'# Actor fixture — no source-proof claim\n'}];
 const result=await owner.acceptCompiledPack({candidate:model,selection:{schemaVersion:1,sources:[source]},documents});
 assert.equal(result.kind,'accepted',JSON.stringify(result));
}
