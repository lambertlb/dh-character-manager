// Real corpus workflows opt in explicitly. Ordinary fixtures never read a source workspace.
export * from './testSupport.ts';
import {readFileSync} from 'node:fs';
import {nativeTestModelPath} from '../nativeSourceInputs.mjs';
import type {PackModel} from '../../src/compiler/contracts/model';
import {createManagers as createActorManagers,createPackFile} from './testSupport.ts';
let corpus: PackModel | undefined;
export function readSourcePack(): PackModel {
 corpus??=JSON.parse(readFileSync(nativeTestModelPath(),'utf8')) as PackModel;
 return structuredClone(corpus);
}
export function readRuntimePack(): Record<string,unknown> {return readSourcePack() as unknown as Record<string,unknown>;}
export function cloneRuntimePack(): Record<string,unknown> {return readRuntimePack();}
export function createRuntimePackFile(): File {return createPackFile(JSON.stringify(readSourcePack()));}
export function createManagers(){return createActorManagers(readRuntimePack);}
