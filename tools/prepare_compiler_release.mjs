import fs from 'node:fs/promises';
import {resolve,join,dirname,relative,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const directories=['src/compiler','src/app/enhancements','src/app/scalars'];
const fixed=['src/main.ts','src/app/createAppManagers.ts','src/app/createAppShell.ts','src/app/managers/SettingsManager.ts','src/app/views/settingsView.ts','src/app/types.ts','src/app/readModelParsing.ts','src/app/packReadModels.ts',
  'src/app/classFeatureModulePackReadModel.ts','src/app/equipmentEnhancementDisplay.ts',
  'src/app/managers/PackManager.ts','src/app/events/createAppEventBus.ts','src/app/managers/BaseManager.ts','src/app/managers/structuralEquality.ts',
  'shared/scalar-definitions.json','package.json','package-lock.json','vite.config.ts','tsconfig.json',
  'tools/prepare_compiler_release.mjs','tools/pack_metadata/preparation-receipts.json','tools/pack_metadata/compiler-format-compatibility.json','docs/compiler-format-profiles.json','tools/pack_metadata/compiler-release-meta.json'];
const authorityPath='tools/pack_metadata/compiler-release-authority.json';
let bundled;
async function compilerTool(){
  if(!bundled)bundled=bundleTool();
  return bundled;
}
async function bundleTool(){
  const {build}=await import('vite');
  const directory=resolve(dirname(fileURLToPath(import.meta.url)),'../.pack-build/compiler-release-tool');
  await build({configFile:false,logLevel:'error',build:{target:'node22',outDir:directory,emptyOutDir:false,minify:false,
    lib:{entry:fileURLToPath(import.meta.url),formats:['es'],fileName:()=> 'compiler-release-runner.mjs'},
    rollupOptions:{external:id=>id==='vite'||id.startsWith('node:')||id.startsWith('pdfjs-dist/'),output:{inlineDynamicImports:true}}}});
  return import(pathToFileURL(join(directory,'compiler-release-runner.mjs')).href);
}
async function contained(root,path){
  const actual=await fs.realpath(join(root,path));
  const base=await fs.realpath(root);
  if(actual!==base&&!actual.startsWith(base+sep))throw new Error('Release policy symlink escapes project: '+path);
  return actual;
}
function policyFile(name){
  return /\.tsx?$/u.test(name);
}
async function walk(root,path,active=new Set()){
  const actual=await contained(root,path);
  if(active.has(actual))throw new Error('Release policy directory cycle');
  const next=new Set(active);next.add(actual);
  const result=[];
  for(const entry of await fs.readdir(join(root,path),{withFileTypes:true})){
    const name=path+'/'+entry.name;
    if(entry.isDirectory()) { result.push(...await walk(root,name,next)); continue; }
    if(entry.isFile()) { if(policyFile(name))result.push(name); continue; }
    if(/\.(pdf|md)$/iu.test(name))continue;
    await contained(root,name);
    const info=await fs.stat(join(root,name));
    if(info.isDirectory())result.push(...await walk(root,name,next));
    else if(policyFile(name))result.push(name);
  }
  return result;
}
async function policyPaths(root){
  const groups=await Promise.all(directories.map(path=>walk(root,path)));
  const paths=[...new Set([...groups.flat(),...fixed])].sort();
  for(const path of paths)await contained(root,path);
  return paths;
}
async function json(root,path){return JSON.parse(await fs.readFile(join(root,path),'utf8'));}
function runtimeCompatibility(catalog){
  const fields=['schemaVersion','driverSchemaVersion','normalizationRulesVersion','rulesVersion','projectionVersion',
    'owners','worksheetRules','sheetTemplates','interpreted','retained'];
  if(!catalog||catalog.schemaVersion!==1||fields.some(key=>!Object.hasOwn(catalog,key)))throw Error('Invalid compiler policy compatibility data');
  return Object.fromEntries(fields.map(key=>[key,catalog[key]]));
}
async function runtimeBytes(root,path){
  if(path==='tools/pack_metadata/compiler-format-compatibility.json')return new TextEncoder().encode(JSON.stringify(runtimeCompatibility(await json(root,path))));
  return fs.readFile(join(root,path));
}
async function provenance(root,digest){
  const {normalizationRulesVersion}=await import('../src/compiler/normalization/repairs.ts');
  const profiles=await json(root,'docs/compiler-format-profiles.json');
  assert.equal(profiles.schemaVersion,3,'Invalid compiler profile schema');
  assert.equal(typeof profiles.rulesVersion,'string','Invalid compiler rules version');
  const paths=await policyPaths(root),files=[];
  for(const path of paths)files.push({path,sha256:await digest.sha256(await runtimeBytes(root,path))});
  return {sourceFormatVersion:3,normalizationRulesVersion:Number(normalizationRulesVersion),driverSchemaVersion:3,rulesVersion:profiles.rulesVersion,
    releaseMetaSha256:await digest.sha256(await fs.readFile(join(root,'tools/pack_metadata/compiler-release-meta.json'))),files};
}
async function compilerPolicy(current,digest){
  return {schemaVersion:1,sha256:await digest.sha256(new TextEncoder().encode(JSON.stringify(current)))};
}
async function check(root,current,digest){
  const authority=await json(root,authorityPath);
  assert.deepEqual(Object.keys(authority),['schemaVersion','policy','provenance']);
  assert.equal(authority.schemaVersion,3);
  assert.deepEqual(authority.provenance,current,'Compiler source-independent policy is stale; regenerate tracked authority');
  assert.deepEqual(authority.policy,await compilerPolicy(current,digest),'Compiler policy identity is stale');
}
async function publish(root,value){
  const path=join(root,authorityPath),temporary=path+'.partial-'+process.pid;
  try{
    await fs.writeFile(temporary,JSON.stringify(value,null,2)+'\n');
    await fs.rename(temporary,path);
  }finally{await fs.rm(temporary,{force:true}).catch(()=>undefined);}
}
/** Source-free tracked compiler policy preparation; no source/model output is an admission authority. */
export async function runCompilerPreparation(argv=[]){
  if(!argv.includes('--bundled'))return (await compilerTool()).runCompilerPreparation([...argv,'--bundled']);
  const index=argv.indexOf('--root');
  const root=index<0?process.cwd():resolve(argv[index+1]);
  const {createSourceDigest}=await import('../src/compiler/normalization/sourceDigest.ts');
  const digest=createSourceDigest();
  const current=await provenance(root,digest);
  if(argv.includes('--check'))return check(root,current,digest);
  await publish(root,{schemaVersion:3,policy:await compilerPolicy(current,digest),provenance:current});
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  runCompilerPreparation(process.argv.slice(2)).catch(error=>{console.error(error);process.exitCode=1;});
}
