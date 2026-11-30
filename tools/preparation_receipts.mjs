import fs from 'node:fs/promises';
import {resolve,join,relative,isAbsolute,dirname,sep} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';

const receiptPath='tools/pack_metadata/preparation-receipts.json';
const stages=['retained','compatibility'];
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
function closed(value,keys){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!keys.includes(key))||keys.some(key=>!Object.hasOwn(value,key)))throw Error('Invalid closed preparation receipt');
 return value;
}
function validPath(path){
 if(typeof path!=='string'||!path||isAbsolute(path)||path.includes('\\')||path.split('/').some(part=>!part||part==='.'||part==='..'))throw Error('Invalid preparation receipt path');
 return path;
}
function hashRow(value){
 const row=closed(value,['path','sha256']);validPath(row.path);
 if(typeof row.sha256!=='string'||!/^[a-f0-9]{64}$/u.test(row.sha256))throw Error('Invalid preparation receipt digest');
 return row;
}
function rows(value){
 if(!Array.isArray(value))throw Error('Invalid preparation receipt rows');
 const result=value.map(hashRow);
 if(new Set(result.map(row=>row.path)).size!==result.length)throw Error('Duplicate preparation receipt input');
 return result;
}
function stageRow(value){
 const row=closed(value,['privateInputs','publicInputs','artifacts']);
 const privateInputs=rows(row.privateInputs);
 if(!privateInputs.length)throw Error('Missing reviewed private input proof');
 return {privateInputs,publicInputs:rows(row.publicInputs),artifacts:rows(row.artifacts)};
}
function readReceipt(value){
 const row=closed(value,['schemaVersion','stages']);
 if(row.schemaVersion!==1||!row.stages||typeof row.stages!=='object'||Array.isArray(row.stages)||Object.keys(row.stages).some(key=>!stages.includes(key)))throw Error('Invalid preparation receipt stages');
 return {schemaVersion:1,stages:Object.fromEntries(Object.entries(row.stages).map(([key,value])=>[key,stageRow(value)]))};
}
async function existing(root){
 try{return readReceipt(JSON.parse(await fs.readFile(await contained(root,receiptPath),'utf8')));}
 catch(error){if(error.code==='ENOENT')return undefined;throw error;}
}
async function contained(root,path){
 validPath(path);const base=await fs.realpath(root),actual=await fs.realpath(resolve(base,path)),local=relative(base,actual);
 if(local==='..'||local.startsWith('..'+sep)||isAbsolute(local))throw Error('Preparation input escapes its owned root');
 return actual;
}
async function fingerprintFiles(root,paths){
 if(!Array.isArray(paths)||new Set(paths).size!==paths.length)throw Error('Invalid preparation input graph');
 return Promise.all([...paths].sort().map(async path=>({path:validPath(path),sha256:digest(await fs.readFile(await contained(root,path)))})));
}
function sameRows(actual,expected,label){
 if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error('Stale preparation '+label+' receipt');
}
/** Public checks require neither private source files nor an existing source cache. */
export async function checkPreparationReceipt({root,stage,inputs,outputs,privatePaths}){
 if(!stages.includes(stage))throw Error('Unknown preparation stage');
 const receipt=await existing(root),row=receipt?.stages[stage];
 if(!row)throw Error('Missing preparation receipt for '+stage);
 if(privatePaths&&JSON.stringify(row.privateInputs.map(item=>item.path))!==JSON.stringify([...privatePaths].sort()))throw Error('Wrong reviewed private input graph');
 sameRows(row.publicInputs,await fingerprintFiles(root,inputs),'public input');
 sameRows(row.artifacts,await fingerprintFiles(root,outputs),'artifact');
 return row;
}
/** Called only after explicit private source-backed preparation has succeeded. */
export async function recordPreparationReceipt({root,stage,inputs,outputs,privateInputs}){
 if(!stages.includes(stage))throw Error('Unknown preparation stage');
 const proof=rows(privateInputs);
 if(!proof.length)throw Error('Missing reviewed private preparation inputs');
 const next=await existing(root)??{schemaVersion:1,stages:{}};
 next.stages[stage]={privateInputs:proof,publicInputs:await fingerprintFiles(root,inputs),artifacts:await fingerprintFiles(root,outputs)};
 const path=join(root,receiptPath),pending=path+'.pending-'+randomUUID();
 await fs.mkdir(dirname(path),{recursive:true});
 await contained(root,'tools/pack_metadata');
 try{await fs.writeFile(pending,JSON.stringify(next,null,2)+'\n',{flag:'wx'});await fs.rename(pending,path);}
 finally{await fs.rm(pending,{force:true});}
}
/** An explicit reviewed digest list authorizes the private inputs; it never supplies their content. */
export async function verifyPrivatePreparationInputs({directory,reviewPath,paths}){
 if(!directory||!reviewPath)throw Error('Explicit authoring inputs and reviewed input receipt are required');
 const review=closed(JSON.parse(await fs.readFile(reviewPath,'utf8')),['sourceCommit','files']);
 if(typeof review.sourceCommit!=='string'||!review.sourceCommit||!Array.isArray(review.files))throw Error('Invalid reviewed private input receipt');
 const expected=review.files.map(value=>{
  const row=closed(value,['path','sha256','bytes']);
  hashRow({path:row.path,sha256:row.sha256});
  if(!Number.isSafeInteger(row.bytes)||row.bytes<0)throw Error('Invalid reviewed private input size');
  return row;
 });
 if(new Set(expected.map(row=>row.path)).size!==expected.length)throw Error('Duplicate private review input');
 const actual=await fingerprintFiles(directory,paths);
 for(const row of actual){const prior=expected.find(value=>value.path===row.path);if(!prior||prior.sha256!==row.sha256)throw Error('Changed or unreviewed private input digest: '+row.path);}
 return actual;
}
