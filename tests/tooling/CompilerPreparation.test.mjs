import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const {runCompilerPreparation}=await import(pathToFileURL(resolve('tools/prepare_compiler_release.mjs')).href);
const fixed=['src/main.ts','src/app/createAppManagers.ts','src/app/createAppShell.ts','src/app/managers/SettingsManager.ts','src/app/views/settingsView.ts','src/app/types.ts','src/app/readModelParsing.ts','src/app/packReadModels.ts','src/app/classFeatureModulePackReadModel.ts','src/app/equipmentEnhancementDisplay.ts','src/app/managers/PackManager.ts','src/app/events/createAppEventBus.ts','src/app/managers/BaseManager.ts','src/app/managers/structuralEquality.ts','shared/scalar-definitions.json','package.json','package-lock.json','vite.config.ts','tsconfig.json','tools/prepare_compiler_release.mjs','tools/pack_metadata/preparation-receipts.json','tools/pack_metadata/compiler-format-compatibility.json','docs/compiler-format-profiles.json','tools/pack_metadata/compiler-release-meta.json'];
const catalog={schemaVersion:1,driverSchemaVersion:3,normalizationRulesVersion:5,rulesVersion:'2.0',projectionVersion:1,owners:[],worksheetRules:[],sheetTemplates:[],interpreted:[],retained:[],preparation:{historical:'not-runtime'}};
async function fixture(){
 const root=await fs.mkdtemp(join(tmpdir(),'compiler-policy-'));
 for(const path of [...fixed,'src/compiler/fixture.ts','src/app/enhancements/fixture.ts','src/app/scalars/fixture.ts']){
  await fs.mkdir(join(root,path,'..'),{recursive:true});await fs.writeFile(join(root,path),'fixture');
 }
 await fs.writeFile(join(root,'docs/compiler-format-profiles.json'),JSON.stringify({schemaVersion:3,rulesVersion:'2.0',profiles:[]}));
 await fs.writeFile(join(root,'tools/pack_metadata/compiler-format-compatibility.json'),JSON.stringify(catalog));
 return {root,path:join(root,'tools/pack_metadata/compiler-release-authority.json')};
}
test('source-free preparation publishes only authority3 policy/provenance without any PDF/model/reference authority',async()=>{
 const {root,path}=await fixture();
 try{
  await runCompilerPreparation(['--root',root]);
  const authority=JSON.parse(await fs.readFile(path,'utf8'));
  assert.deepEqual(Object.keys(authority),['schemaVersion','policy','provenance']);assert.equal(authority.schemaVersion,3);
  assert.match(authority.policy.sha256,/^[a-f0-9]{64}$/u);
  assert.equal(authority.provenance.sourceFormatVersion,3);assert.equal(authority.provenance.driverSchemaVersion,3);
  assert.equal('sourcePins'in authority.provenance,false);
  assert.equal(authority.provenance.files.some(file=>/srd-interpretation-manifest|retained-prepared|retained-release-inventory|retained-display-bindings|compiler-compatibility-review|prepare_compiler_compatibility|styles/.test(file.path)),false);
  await runCompilerPreparation(['--root',root,'--check']);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('tracked source-free check rejects changed/new semantic program inputs and never publishes',async()=>{
 const {root,path}=await fixture();
 try{
  await runCompilerPreparation(['--root',root]);const before=await fs.readFile(path);
  await fs.writeFile(join(root,'src/compiler/fixture.ts'),'changed');
  await assert.rejects(runCompilerPreparation(['--root',root,'--check']),/stale|fresh/i);assert.deepEqual(await fs.readFile(path),before);
  await fs.writeFile(join(root,'src/compiler/fixture.ts'),'fixture');
  await fs.writeFile(join(root,'src/compiler/new.ts'),'new');
  await assert.rejects(runCompilerPreparation(['--root',root,'--check']),/stale|fresh/i);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('policy and provenance exclude physical evidence and preparation-only changes but include exact runtime compatibility semantics',async()=>{
 const {root,path}=await fixture();
 try{
  await runCompilerPreparation(['--root',root]);const before=await fs.readFile(path);
  for(const file of ['docs/srd-interpretation-manifest.json','tools/pack_metadata/retained-prepared.json','src/styles/compiler.css']){
   await fs.mkdir(join(root,file,'..'),{recursive:true});await fs.writeFile(join(root,file),'not a runtime source');
  }
  await fs.writeFile(join(root,'tools/pack_metadata/compiler-format-compatibility.json'),JSON.stringify({...catalog,preparation:{changed:true}}));
  await runCompilerPreparation(['--root',root,'--check']);await runCompilerPreparation(['--root',root]);assert.deepEqual(await fs.readFile(path),before);
  await fs.writeFile(join(root,'tools/pack_metadata/compiler-format-compatibility.json'),JSON.stringify({...catalog,retained:[{data:{sourceId:'semantic-id-preserved'}}]}));
  await assert.rejects(runCompilerPreparation(['--root',root,'--check']),/stale|fresh/i);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('unknown authority schema/extra expected hashes and claimed paths cannot authorize check',async()=>{
 const {root,path}=await fixture();
 try{
  await runCompilerPreparation(['--root',root]);const authority=JSON.parse(await fs.readFile(path,'utf8'));
  for(const changed of [{...authority,schemaVersion:2},{...authority,modelSha256:'a'.repeat(64)},{...authority,policy:{schemaVersion:1,sha256:'a'.repeat(64)}},
    {...authority,provenance:{...authority.provenance,files:[{path:'../../outside.pdf',sha256:'a'.repeat(64)}]}}]){
   await fs.writeFile(path,JSON.stringify(changed));const before=await fs.readFile(path);
   await assert.rejects(runCompilerPreparation(['--root',root,'--check']));assert.deepEqual(await fs.readFile(path),before);
  }
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('preparation and check reject escaping symlinks without replacing authority',async()=>{
 const {root,path}=await fixture();
 try{
  await runCompilerPreparation(['--root',root]);const before=await fs.readFile(path);
  await fs.symlink(tmpdir(),join(root,'src/compiler/outside'));
  for(const args of [[],['--check']])await assert.rejects(runCompilerPreparation(['--root',root,...args]),/symlink|escapes/i);
  assert.deepEqual(await fs.readFile(path),before);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('ordinary authority staging error preserves previous bytes and cleans temporary sibling',async t=>{
 const {root,path}=await fixture();
 try{
  await runCompilerPreparation(['--root',root]);const before=await fs.readFile(path),rename=fs.rename;
  t.mock.method(fs,'rename',async(from,to)=>{if(to===path)throw Error('publication fault');return rename(from,to);});
  await assert.rejects(runCompilerPreparation(['--root',root]),/publication fault/);assert.deepEqual(await fs.readFile(path),before);
  assert.equal((await fs.readdir(join(root,'tools/pack_metadata'))).some(name=>name.includes('.partial-')),false);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});


test('authority includes the integrated bootstrap without reviving retired standalone entry files', async () => {
 const {root,path}=await fixture();
 try {
  await fs.writeFile(join(root,'src/compiler-main.ts'),'retired standalone fixture');
  await runCompilerPreparation(['--root',root]);
  const authority=JSON.parse(await fs.readFile(path,'utf8'));
  assert.equal(authority.provenance.files.some(file=>file.path==='src/main.ts'),true);
  assert.equal(authority.provenance.files.some(file=>file.path==='src/compiler-main.ts'),false);
 } finally {await fs.rm(root,{recursive:true,force:true});}
});
