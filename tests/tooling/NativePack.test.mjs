import { nativeTestRoot, nativeTestModelPath } from '../nativeSourceInputs.mjs';
import { readMaintainerSources } from '../../tools/source_inputs.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,cp,readFile,writeFile,mkdir,readdir,rm,symlink} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';

const project=process.cwd();
const tool=join(project,'tools/native_pack.mjs');
function cli(root,...args){return spawnSync(process.execPath,[tool,'--root',root,'--work-root',root===project?nativeTestRoot():root,...args],{cwd:project,encoding:'utf8'});}
async function fixture(){
 const root=await mkdtemp(join(tmpdir(),'dhcm-native-pack-'));
 for(const path of ['src','tools/pack_metadata','docs/compiler-format-profiles.json','docs/srd-interpretation-manifest.json','tests/fixtures/compiler-model-baseline.json','tests/fixtures/compiler-source-bodies.json','package.json','package-lock.json','tools/native_pack.mjs','tools/source_inputs.mjs']){
  await mkdir(join(root,path,'..'),{recursive:true});await cp(join(project,path),join(root,path),{recursive:true});
 }
 for(const source of readMaintainerSources(await readFile(join(project,'docs/srd-interpretation-manifest.json')))){
  await mkdir(join(root,source.path,'..'),{recursive:true});await cp(join(nativeTestRoot(),source.path),join(root,source.path));
 }
 return root;
}
function parsed(run){assert.equal(run.status,0,run.stderr||run.stdout);return JSON.parse(run.stdout.slice(run.stdout.indexOf('{')));}

async function importFixtureTool(root) {
 await symlink(join(project,'node_modules'),join(root,'node_modules'),'dir');
 return import(pathToFileURL(join(root,'tools/native_pack.mjs')).href);
}

test('concurrent native validations dispose their temporary bundles after success and rejection',async t=>{
 const root=await fixture();
 t.after(()=>rm(root,{recursive:true,force:true}));
 const {validateNativePack}=await importFixtureTool(root);
 const output=join(root,'.pack-build');
 await mkdir(output,{recursive:true});
 await writeFile(join(output,'keep.txt'),'other build evidence');
 const malformed=join(root,'malformed.json');
 await writeFile(malformed,'{"meta":{}}');
 const canonical=nativeTestModelPath();
 for(let run=0;run<2;run++){
  const outcomes=await Promise.allSettled([
   validateNativePack(root,canonical),
   validateNativePack(root,malformed),
  ]);
  assert.deepEqual(outcomes[0],{status:'fulfilled',value:{valid:true}});
  assert.equal(outcomes[1].status,'rejected');
  assert.match(outcomes[1].reason.message,/Malformed canonical pack/);
 }
 assert.deepEqual((await readdir(output)).sort(),['keep.txt','source-pdfs']);
});

test('native gate uses fresh owned source inputs without project caches, reuses closed fresh output and proves full canonical source equality',async()=>{
 const root=await fixture();try{
  const first=parsed(cli(root,'--prepare-fixtures'));assert.equal(first.reused,false);
  const manifest=await readFile(join(root,'.pack-build/native-pack/manifest.json'),'utf8');
  const next=parsed(cli(root,'--prepare-fixtures'));assert.equal(next.reused,true);assert.equal(await readFile(join(root,'.pack-build/native-pack/manifest.json'),'utf8'),manifest);
  const check=parsed(cli(root,'--check'));assert.equal(check.records,1074);assert.equal(check.modelEqual,true);assert.equal(check.bodyDigestsEqual,true);assert.equal(check.independentReplay,true);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('native public exports preserve pre-aborted custom cancellation without creating outputs',async()=>{
 const {ensureNativePackFixtures,checkNativePack}=await import(pathToFileURL(tool).href);
 const abort=new AbortController(),reason={kind:'maintainer-cancel'};abort.abort(reason);
 await assert.rejects(ensureNativePackFixtures({root:project,signal:abort.signal}),error=>error===reason);
 await assert.rejects(checkNativePack({root:project,signal:abort.signal}),error=>error===reason);
});

test('native strict validation reuses the canonical decoder and rejects malformed closed model input',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'dhcm-native-validate-'));try{
  parsed(cli(project,'--validate',nativeTestModelPath()));
  const path=join(directory,'bad.json');await writeFile(path,'{"meta":{}}');const failed=cli(project,'--validate',path);assert.notEqual(failed.status,0);assert.match(failed.stderr,/malformed|invalid/i);
 }finally{await rm(directory,{recursive:true,force:true});}
});

test('native generation repairs corrupt or closed-path-invalid manifests without trusting manifest paths',async()=>{
 const root=await fixture();try{
  parsed(cli(root,'--prepare-fixtures'));
  const directory=join(root,'.pack-build/native-pack'),sentinel=join(root,'outside.txt');await writeFile(sentinel,'untouched');
  const original=JSON.parse(await readFile(join(directory,'manifest.json'),'utf8'));
  const bad={...original,outputs:[...original.outputs,{path:'../../outside.txt',sha256:'0'.repeat(64)}]};
  await writeFile(join(directory,'manifest.json'),JSON.stringify(bad));assert.equal(parsed(cli(root,'--prepare-fixtures')).reused,false);assert.equal(await readFile(sentinel,'utf8'),'untouched');
  await writeFile(join(directory,'documents.json'),'corrupt');assert.equal(parsed(cli(root,'--prepare-fixtures')).reused,false);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('native failed stale-input regeneration preserves every previously published output byte',async()=>{
 const root=await fixture();try{
  parsed(cli(root,'--prepare-fixtures'));
  const directory=join(root,'.pack-build/native-pack'),manifest=await readFile(join(directory,'manifest.json'),'utf8'),documents=await readFile(join(directory,'documents.json'),'utf8'),model=await readFile(join(directory,'model.json'),'utf8');
  await writeFile(join(root,'.pack-build/source-pdfs/Daggerheart-SRD-2.0-2026-08-25.pdf'),'not a PDF');
  const failed=cli(root,'--prepare-fixtures');assert.notEqual(failed.status,0);
  assert.equal(await readFile(join(directory,'manifest.json'),'utf8'),manifest);assert.equal(await readFile(join(directory,'documents.json'),'utf8'),documents);assert.equal(await readFile(join(directory,'model.json'),'utf8'),model);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('native fixture acquisition uses current maintainer source metadata, never duplicated URL defaults',async()=>{
 const root=await fixture();try{
  const path=join(root,'docs/srd-interpretation-manifest.json'),driver=JSON.parse(await readFile(path,'utf8'));
  driver.sources[0].publisherPdfUrl='https://maintainer.test/changed-rules.pdf';await writeFile(path,JSON.stringify(driver));
  parsed(cli(root,'--prepare-fixtures'));
  const documents=JSON.parse(await readFile(join(root,'.pack-build/native-pack/documents.json'),'utf8'));
  assert.equal(documents[0].source.url,driver.sources[0].publisherPdfUrl);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('duplicate maintainer legacy projection identities reject before publishing ambiguous output paths',async()=>{
 const root=await fixture();try{
  const path=join(root,'docs/srd-interpretation-manifest.json'),driver=JSON.parse(await readFile(path,'utf8'));
  driver.sources[1].id=driver.sources[0].id;await writeFile(path,JSON.stringify(driver));
  const failed=cli(root,'--prepare-fixtures');assert.notEqual(failed.status,0);assert.match(failed.stderr,/duplicate|projection|identity/i);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('actual-source test runner prepares owned fixtures on a clean checkout while isolated units never require PDFs',async()=>{
 const root=await fixture();try{
  await cp(join(project,'tests'),join(root,'tests'),{recursive:true});
  await symlink(join(project,'node_modules'),join(root,'node_modules'),'dir');
  const env={...process.env};delete env.NODE_TEST_CONTEXT;
  const run=spawnSync(process.execPath,[join(root,'tests/run-tests.mjs'),'integration:record-reconstruction','--source-work-root',root],{cwd:root,encoding:'utf8',env});
  assert.equal(run.status,0,[run.stderr,run.stdout].join('\n'));
  assert.ok(JSON.parse(await readFile(join(root,'.pack-build/native-pack/manifest.json'),'utf8')).outputs.length>0);
  await rm(join(root,'.pack-build/native-pack'),{recursive:true});await rm(join(root,'.pack-build/source-pdfs/Daggerheart-SRD-2.0-2026-08-25.pdf'));
  const unit=spawnSync(process.execPath,[join(root,'tests/run-tests.mjs'),'module:CompilerInspection'],{cwd:root,encoding:'utf8',env});assert.equal(unit.status,0,unit.stderr||unit.stdout);
  await assert.rejects(readFile(join(root,'.pack-build/native-pack/manifest.json')),/ENOENT/);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('native pending public invocation preserves custom cancellation reason without publishing a generation',async()=>{
 const {ensureNativePackFixtures}=await import(pathToFileURL(tool).href);
 const root=await fixture();try{
  const abort=new AbortController(),reason={kind:'cancel-pending-fixture'};
  const pending=ensureNativePackFixtures({root,signal:abort.signal});abort.abort(reason);
  await assert.rejects(pending,error=>error===reason);await assert.rejects(readFile(join(root,'.pack-build/native-pack/manifest.json')),/ENOENT/);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('native check propagates cancellation at the verification boundary and preserves its prepared generation',async t=>{
 const root=await fixture();try{
  const prepared=parsed(cli(root,'--prepare-fixtures'));
  const {checkNativePack}=await importFixtureTool(root);
  const {default:fs}=await import('node:fs/promises');
  const modelPath=join(prepared.directory,'model.json'),manifestPath=join(prepared.directory,'manifest.json');
  const original=fs.readFile,prior=await original(manifestPath,'utf8');
  const abort=new AbortController(),reason={kind:'cancel-corpus-verification'};
  t.mock.method(fs,'readFile',async(path,options)=>{
   const bytes=await original(path,options);
   if(path===modelPath&&options==='utf8')abort.abort(reason);
   return bytes;
  });
  await assert.rejects(checkNativePack({root,signal:abort.signal}),error=>error===reason);
  assert.equal(await original(manifestPath,'utf8'),prior);
  assert.deepEqual((await readdir(join(root,'.pack-build'))).sort(),['native-pack','source-pdfs']);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('scalar generator rejects duplicate keys, unknown kinds and open definitions without replacing prior output', async () => {
 const root=await mkdtemp(join(tmpdir(),'dhcm-scalar-validation-'));
 try {
  const input=join(root,'input.json'),output=join(root,'output.ts'),previous='// prior definition output\n';
  const definition={key:'test.scalar',category:'test',displayName:'Test',definitionKind:'singleton'};
  await writeFile(output,previous);
  for(const [definitions,diagnostic] of [
   [[definition,{...definition}],/duplicate scalar definition key/i],
   [[{...definition,definitionKind:'unknown'}],/definitionKind must be/i],
   [[{...definition,extra:true}],/must contain exactly/i],
   [[{...definition,displayName:''}],/non-empty string/i],
  ]){
   await writeFile(input,JSON.stringify({definitions}));
   const result=spawnSync(process.execPath,[join(project,'tools/generate_scalar_definitions.mjs'),'--input',input,'--output',output],{cwd:project,encoding:'utf8'});
   assert.notEqual(result.status,0);
   assert.match(result.stderr,diagnostic);
   assert.equal(await readFile(output,'utf8'),previous);
  }
 } finally {
  await rm(root,{recursive:true,force:true});
 }
});

test('native full-source proof requires only reviewed digest and counts, not a tracked publisher model',async()=>{
 const root=await fixture();try{
  await assert.rejects(readFile(join(root,'tests/fixtures/compiled-core.pack.json')));
  const result=parsed(cli(root,'--check'));
  assert.equal(result.records,1074);assert.equal(result.modelEqual,true);assert.equal(result.independentReplay,true);
 }finally{await rm(root,{recursive:true,force:true});}
});
