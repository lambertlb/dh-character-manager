import {readSourcePack} from './sourceTestSupport.ts';
import {createFixtureManagers as createActors,acceptFixturePack} from './compiledPackFixture.ts';
export {acceptFixturePack};
export function readCompiledFixture(){return readSourcePack();}
export function createFixtureManagers(options:{signal?:AbortSignal}={}){return createActors({...options,model:readSourcePack()});}
