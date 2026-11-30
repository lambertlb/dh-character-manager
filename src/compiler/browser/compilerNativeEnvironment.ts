import type {CompilerHandoffHost} from '../contracts/browser';
import {createCompilerRequestId} from './compilerHandoffProtocol';

export function createNativeCompilerHandoffHost():CompilerHandoffHost {
  const native=typeof window==='undefined'?undefined:window;
  return {
    origin:native&&Reflect.has(native,'origin')?native.origin:native?.location?.origin??'null',
    pageUrl:native?.location?.href??'',
    events:{
      addEventListener:(...args:Parameters<Window['addEventListener']>)=>native?.addEventListener?.(...args),
      removeEventListener:(...args:Parameters<Window['removeEventListener']>)=>native?.removeEventListener?.(...args),
    },
    timers:{
      setTimeout:(...args:Parameters<Window['setTimeout']>)=>{
        if(!native?.setTimeout)throw Error('Browser timers are unavailable.');
        return native.setTimeout(...args);
      },
      clearTimeout:timer=>native?.clearTimeout?.(timer),
    },
    open:url=>native?.open?.(url,'_blank')??null,
    createRequestId:()=>{
      if(!native?.crypto)throw Error('Native browser randomness is unavailable.');
      return createCompilerRequestId(native.crypto);
    },
  };
}
