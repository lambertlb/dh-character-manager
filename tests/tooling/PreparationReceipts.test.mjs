import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {checkPreparationReceipt,recordPreparationReceipt,verifyPrivatePreparationInputs} from '../../tools/preparation_receipts.mjs';

const digest=value=>createHash('sha256').update(value).digest('hex');
async function fixture(t){
 const root=await fs.mkdtemp(join(tmpdir(),'preparation-receipts-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 await fs.mkdir(join(root,'tools/pack_metadata'),{recursive:true});
 await fs.mkdir(join(root,'private'),{recursive:true});
 await fs.writeFile(join(root,'input.txt'),'Original synthetic input.');
 await fs.writeFile(join(root,'prepared.json'),'{"original":"synthetic output"}');
 await fs.writeFile(join(root,'private','original.txt'),'Private original synthetic input.');
 const reviewPath=join(root,'private','review.json');
 await fs.writeFile(reviewPath,JSON.stringify({sourceCommit:'synthetic-reviewed-input',files:[{path:'original.txt',sha256:digest('Private original synthetic input.'),bytes:33}]}));
 const privateInputs=await verifyPrivatePreparationInputs({directory:join(root,'private'),reviewPath,paths:['original.txt']});
 const options={root,stage:'retained',inputs:['input.txt'],outputs:['prepared.json'],privatePaths:['original.txt']};
 return {...options,privateInputs,privateDirectory:join(root,'private'),reviewPath};
}
test('source-free checks verify exact public inputs and artifacts without private originals or writes',async t=>{
 const f=await fixture(t);await recordPreparationReceipt(f);
 const receipt=join(f.root,'tools/pack_metadata/preparation-receipts.json'),before=await fs.readFile(receipt);
 await fs.rm(f.privateDirectory,{recursive:true});
 await checkPreparationReceipt(f);assert.deepEqual(await fs.readFile(receipt),before);
 assert.equal(before.includes('Private original synthetic input.'),false);
});
for(const change of ['missing-receipt','public-input','artifact','missing-stage','unknown-field','missing-input-row','bad-private-hash','wrong-private-graph'])test('receipts fail closed without publication: '+change,async t=>{
 const f=await fixture(t);await recordPreparationReceipt(f);const path=join(f.root,'tools/pack_metadata/preparation-receipts.json');
 if(change==='missing-receipt')await fs.rm(path);
 else if(change==='public-input')await fs.appendFile(join(f.root,'input.txt'),' Changed.');
 else if(change==='artifact')await fs.appendFile(join(f.root,'prepared.json'),' Changed.');
 else {const value=JSON.parse(await fs.readFile(path));if(change==='missing-stage')delete value.stages.retained;if(change==='unknown-field')value.extra=true;if(change==='missing-input-row')value.stages.retained.publicInputs=[];if(change==='bad-private-hash')value.stages.retained.privateInputs[0].sha256='bad';if(change==='wrong-private-graph')value.stages.retained.privateInputs[0].path='another.txt';await fs.writeFile(path,JSON.stringify(value));}
 const before=await fs.readFile(path).catch(()=>null);await assert.rejects(checkPreparationReceipt(f));assert.deepEqual(await fs.readFile(path).catch(()=>null),before);
});
test('private preparation rejects missing or changed reviewed originals and unsafe paths',async t=>{
 const f=await fixture(t);await fs.appendFile(join(f.privateDirectory,'original.txt'),' Changed.');
 await assert.rejects(verifyPrivatePreparationInputs({directory:f.privateDirectory,reviewPath:f.reviewPath,paths:['original.txt']}),/review|digest|changed/i);
 await assert.rejects(verifyPrivatePreparationInputs({directory:f.privateDirectory,reviewPath:f.reviewPath,paths:['../input.txt']}));
});

for(const change of ['unknown-stage','empty-private-proof','duplicate-private-proof','invalid-json','wrong-version','unknown-stage-row'])test('public receipt rejects malformed declaration without replacing prior bytes: '+change,async t=>{
 const f=await fixture(t);await recordPreparationReceipt(f);
 const path=join(f.root,'tools/pack_metadata/preparation-receipts.json');
 if(change==='invalid-json')await fs.writeFile(path,'not JSON');
 if(change==='wrong-version'||change==='unknown-stage-row'){const value=JSON.parse(await fs.readFile(path));if(change==='wrong-version')value.schemaVersion=2;else value.stages.future=value.stages.retained;await fs.writeFile(path,JSON.stringify(value));}
 const before=await fs.readFile(path);
 if(change==='unknown-stage'){await assert.rejects(checkPreparationReceipt({...f,stage:'future'}));await assert.rejects(recordPreparationReceipt({...f,stage:'future'}));}
 else if(change==='empty-private-proof')await assert.rejects(recordPreparationReceipt({...f,privateInputs:[]}));
 else if(change==='duplicate-private-proof')await assert.rejects(recordPreparationReceipt({...f,privateInputs:[...f.privateInputs,...f.privateInputs]}));
 else await assert.rejects(checkPreparationReceipt(f));
 assert.deepEqual(await fs.readFile(path),before);
});
for(const change of ['missing-directory','missing-review','empty-commit','duplicate-reviewed-row','bad-size','unknown-review-field'])test('private review authorization rejects malformed evidence: '+change,async t=>{
 const f=await fixture(t),review=JSON.parse(await fs.readFile(f.reviewPath));
 if(change==='empty-commit')review.sourceCommit='';
 if(change==='duplicate-reviewed-row')review.files.push(review.files[0]);
 if(change==='bad-size')review.files[0].bytes=-1;
 if(change==='unknown-review-field')review.extra=true;
 await fs.writeFile(f.reviewPath,JSON.stringify(review));
 await assert.rejects(verifyPrivatePreparationInputs({directory:change==='missing-directory'?undefined:f.privateDirectory,reviewPath:change==='missing-review'?undefined:f.reviewPath,paths:['original.txt']}));
});
test('failed receipt rename preserves prior receipt and cleans only its owned pending file',async t=>{
 const f=await fixture(t);await recordPreparationReceipt(f);
 const path=join(f.root,'tools/pack_metadata/preparation-receipts.json'),before=await fs.readFile(path);
 t.mock.method(fs,'rename',async()=>{throw Error('receipt publication fault');});
 await assert.rejects(recordPreparationReceipt(f),/receipt publication fault/);
 assert.deepEqual(await fs.readFile(path),before);
 assert.equal((await fs.readdir(join(f.root,'tools/pack_metadata'))).some(name=>name.includes('.pending-')),false);
});
