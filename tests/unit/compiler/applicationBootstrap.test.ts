import test from 'node:test';
import assert from 'node:assert/strict';
import {createApplicationBootstrap} from '../../../src/compiler/browser/applicationBootstrap';
import type {ApplicationBootstrapOptions} from '../../../src/compiler/contracts/browser';
function fixture(query='',override:Partial<ApplicationBootstrapOptions>={}) {
  const host=new EventTarget();const calls:string[]=[];const errors:string[]=[];
  const bootstrap=createApplicationBootstrap({url:'http://localhost/app.html'+query,
    host:host as unknown as ApplicationBootstrapOptions['host'],
    async startMain(signal){assert.equal(signal.aborted,false);calls.push('main');return ()=>calls.push('cleanup');},
    async startCompiler(id,signal){assert.equal(signal.aborted,false);calls.push('compiler:'+id);return ()=>calls.push('cleanup');},
    showError:message=>errors.push(message),...override});
  return {bootstrap,calls,errors,host};
}

test('bootstrap selects exactly one role before construction and starts idempotently',async()=>{
  for(const [query,role] of [['','main'],['?mode=compiler','compiler:null'],['?mode=compiler&requestId='+ 'a'.repeat(32),'compiler:'+ 'a'.repeat(32)]]){
    const f=fixture(query);await Promise.all([f.bootstrap.start(),f.bootstrap.start()]);assert.deepEqual(f.calls,[role]);
    f.host.dispatchEvent(new Event('pagehide'));f.bootstrap.dispose();assert.deepEqual(f.calls,[role,'cleanup']);
  }
});

test('bootstrap rejects invalid or duplicate mode/request selectors without constructing either role',async()=>{
  for(const query of ['?mode=other','?mode=','?mode=compiler&mode=compiler','?requestId='+ 'a'.repeat(32),
    '?mode=compiler&requestId=bad','?mode=compiler&requestId='+ 'a'.repeat(32)+'&requestId='+ 'b'.repeat(32)]){
    const f=fixture(query);await f.bootstrap.start();assert.deepEqual(f.calls,[]);assert.equal(f.errors.length,1);f.bootstrap.dispose();
  }
});

test('bootstrap disposal aborts pending initialization, cleans eventual ownership once and suppresses stale errors',async()=>{
  let finish!:(cleanup:()=>void)=>void;let signal:AbortSignal|undefined;let cleanups=0;
  const f=fixture('',{startMain:next=>{signal=next;return new Promise(done=>{finish=done;});}});
  const pending=f.bootstrap.start();f.bootstrap.dispose();assert.equal(signal?.aborted,true);
  finish(()=>{cleanups++;});await pending;f.bootstrap.dispose();assert.equal(cleanups,1);assert.deepEqual(f.errors,[]);
  const disposed=fixture();disposed.bootstrap.dispose();await disposed.bootstrap.start();assert.deepEqual(disposed.calls,[]);
});

test('bootstrap reports current initialization failure but ignores a disposed late rejection',async()=>{
  const failed=fixture('',{async startMain(){throw Error('startup failed');}});await failed.bootstrap.start();assert.deepEqual(failed.errors,['startup failed']);failed.bootstrap.dispose();
  let fail!:(reason:Error)=>void;
  const late=fixture('',{startMain:()=>new Promise((_done,reject)=>{fail=reject;})});const pending=late.bootstrap.start();late.bootstrap.dispose();fail(Error('late'));await pending;assert.deepEqual(late.errors,[]);
});

test('bootstrap reentrant start during selected factory construction reuses the same pending initialization',async()=>{
  let constructions=0;let bootstrap:ReturnType<typeof createApplicationBootstrap>;
  const f=fixture('',{async startMain(){constructions++;void bootstrap.start();return ()=>{};}});
  bootstrap=f.bootstrap;
  await bootstrap.start();assert.equal(constructions,1);bootstrap.dispose();
});
