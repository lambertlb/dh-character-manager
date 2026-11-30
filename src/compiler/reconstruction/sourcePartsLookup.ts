import type { CapturedSourceParts } from '../contracts/source';
/** Compiler-only readonly lookup; completed record transport excludes it. */
export function readonlySourceParts(input:ReadonlyMap<string,CapturedSourceParts>):ReadonlyMap<string,CapturedSourceParts> {
  const map=new Map(input);
  const lookup:ReadonlyMap<string,CapturedSourceParts>={
    get size(){return map.size;},get:(key)=>map.get(key),has:(key)=>map.has(key),
    keys:()=>map.keys(),values:()=>map.values(),entries:()=>map.entries(),
    [Symbol.iterator]:()=>map[Symbol.iterator](),
    forEach:(callback,thisArg)=>map.forEach((value,key)=>callback.call(thisArg,value,key,lookup)),
  };
  return Object.freeze(lookup);
}
