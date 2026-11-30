import test from 'node:test';
import assert from 'node:assert/strict';
import { createNormalizedMarkdownReader } from '../../../src/compiler/reading/markdownReader.ts';
import { driver,sourceId,header,chunks,document,community,equipment } from './reconstructionFixtures.ts';
const read = async(text:string,width=7)=>Array.fromAsync(createNormalizedMarkdownReader(driver).read({sourceId,chunks:chunks(text,width)}));
test('reader decodes prose, headings, table cells once across every chunk boundary',async()=>{
 const a=await read(document(community+equipment),1);assert.equal(a[0].kind,'header');assert.equal(a.at(-1)?.kind,'complete');
 assert.ok(a.some(b=>b.kind==='paragraph'&&b.text==='A literal | pipe and 😀.'));
 const rows=a.filter(b=>b.kind==='table-row');assert.equal(rows.length,2);assert.equal(rows[0].cells[5],'Reliable: A | pipe.');
 assert.deepEqual(a,await read(document(community+equipment),10000));
});
test('reader preserves empty cells, list nesting and publisher diagnostic-looking literals',async()=>{
 const a=await read(document('## CONTENT\n\n- literal @pages\n  - pages: source\n\n| A | B |\n| --- | --- |\n| x | |\n'));
 assert.deepEqual(a.filter(x=>x.kind==='list-item').map(x=>[x.depth,x.text]),[[0,'literal @pages'],[1,'pages: source']]);
 assert.deepEqual(a.find(x=>x.kind==='table-row')?.cells,['x','']);
});
test('reader rejects unknown source before consuming input',async()=>{let pulled=false;const stream={async *[Symbol.asyncIterator](){pulled=true;yield header;}};await assert.rejects(async()=>Array.fromAsync(createNormalizedMarkdownReader(driver).read({sourceId:'missing',chunks:stream})),/source/i);assert.equal(pulled,false);});
for(const [name,text] of [['format',document('').replace('> format: 2','> format: 1')],['rules',document('').replace('> normalization: 5','> normalization: 3')],['role',document('').replace('> role: rules','> role: characterSheets')],['identity',document('').replace('> source: '+sourceId,'> source: other')],['hash',document('').replace('a'.repeat(64),'bad')],['missing completion',header],['zero pages',header+'> complete: 0\n'],['duplicate completion',document('')+'> complete: 1\n'],['trailing content',document('')+'text\n'],['malformed row',document('| A | B |\n| --- | --- |\n| x |\n')]] as const) test('reader rejects '+name,async()=>{await assert.rejects(read(text));});
test('reader propagates failure and closes upstream after cancellation without reading whole document',async()=>{let closed=false,pulls=0;const source={async *[Symbol.asyncIterator](){try{yield header;for(let i=0;i<500;i++){pulls++;yield '## Next\n';}}finally{closed=true;}}};const it=createNormalizedMarkdownReader(driver).read({sourceId,chunks:source})[Symbol.asyncIterator]();await it.next();await it.return?.();assert.equal(closed,true);assert.equal(pulls,0);await assert.rejects(async()=>Array.fromAsync(createNormalizedMarkdownReader(driver).read({sourceId,chunks:{async *[Symbol.asyncIterator](){throw Error('upstream failure');}}})),/upstream failure/);});
test('reader bounds malformed header before requesting further chunks',async()=>{let pulls=0;const stream={async *[Symbol.asyncIterator](){for(let i=0;i<20;i++){pulls++;yield '# wrong\n';}}};await assert.rejects(async()=>Array.fromAsync(createNormalizedMarkdownReader(driver).read({sourceId,chunks:stream})),/header/i);assert.equal(pulls,8);});
test('reader rejects missing/escaped closing table delimiter instead of truncating cell text',async()=>{for(const row of ['| x | z','| x | z\\|']) await assert.rejects(read(document('| A | B |\n| --- | --- |\n'+row+'\n')),/table/i);const a=await read(document('| A | B |\n| --- | --- |\n| x | z\\| |\n'));assert.deepEqual(a.find(b=>b.kind==='table-row')?.cells,['x','z|']);});
test('reader rejects the prior algorithm version after rules5 input synchronization',async()=>{await assert.rejects(read(document('').replace('normalization: 5','normalization: 4')),/header|version/i);});
test('reader distinguishes adjacent same-width tables after blank boundaries without inventing header rows',async()=>{const a=await read(document('| ROLL | Loot | description |\n| --- | --- | --- |\n| 1 | First | First rule. |\n\n| ROLL | LOOT | description |\n| --- | --- | --- |\n| 2 | Second | Second rule. |\n'));assert.equal(a.filter(b=>b.kind==='table-header').length,2);assert.deepEqual(a.filter(b=>b.kind==='table-row').map(b=>b.cells),[['1','First','First rule.'],['2','Second','Second rule.']]);});
test('reader checks optional configured pin without weakening no-pin headers',async()=>{
 const pinned={...driver,sources:driver.sources.map(source=>({...source,pdfSha256:'b'.repeat(64)}))};
 await assert.rejects(async()=>Array.fromAsync(createNormalizedMarkdownReader(pinned).read({sourceId,chunks:chunks(document(''))})),/pin/i);
});

test('reader validates bound format3 identity/profile/observed digest without known source membership',async()=>{
 const {readFileSync}=await import('node:fs');const profiles=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
 const binding={sourceId:'unfamiliar',format:'daggerheart-rules-v2' as const,pdfSha256:'b'.repeat(64)};
 const text='# unfamiliar\n> source: unfamiliar\n> role: rules\n> driver-rules: 2.0\n> format: 3\n> normalization: 5\n> sha256: '+binding.pdfSha256+'\n> source-format: '+binding.format+'\n\n## EQUIPMENT\n\n> complete: 1\n';
 const reader=createNormalizedMarkdownReader(profiles);
 const value=await Array.fromAsync(reader.read({sourceId:binding.sourceId,binding,chunks:chunks(text)}));assert.equal(value[0].kind,'header');assert.equal(value.at(-1)?.kind,'complete');
 for(const candidate of [text.replace('format: 3','format: 2'),text.replace(binding.pdfSha256,'c'.repeat(64)),text.replace('source-format: '+binding.format,'source-format: unknown'),text.replace('role: rules','role: characterSheets'),text.replace('> complete: 1','')]){
  await assert.rejects(async()=>Array.fromAsync(reader.read({sourceId:binding.sourceId,binding,chunks:chunks(candidate)})));
 }
 await assert.rejects(async()=>Array.fromAsync(reader.read({sourceId:'other',binding,chunks:chunks(text)})));
 await assert.rejects(async()=>Array.fromAsync(reader.read({sourceId:binding.sourceId,chunks:chunks(text)})));
});
test('legacy reader refuses contradictory optional runtime binding before consuming chunks',async()=>{
 let pulls=0;
 await assert.rejects(async()=>Array.fromAsync(createNormalizedMarkdownReader(driver).read({sourceId,binding:{sourceId:'other',format:'daggerheart-rules-v2',pdfSha256:'a'.repeat(64)},chunks:{async *[Symbol.asyncIterator](){pulls++;yield document('');}}})));
 assert.equal(pulls,0);
});

test('bound and legacy readers privately snapshot mutable source and binding scalars before pulling chunks',async()=>{
 const {readFileSync}=await import('node:fs');const profiles=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
 for(const legacy of [false,true]){
  const id=legacy?sourceId:'runtime';const binding={sourceId:id,format:'daggerheart-rules-v2' as const,pdfSha256:'a'.repeat(64)};
  const text=legacy?document('## EQUIPMENT\n\n'):('# runtime\n> source: runtime\n> role: rules\n> driver-rules: 2.0\n> format: 3\n> normalization: 5\n> sha256: '+binding.pdfSha256+'\n> source-format: '+binding.format+'\n\n## EQUIPMENT\n\n> complete: 1\n');
  const input={sourceId:id,binding,chunks:{async *[Symbol.asyncIterator](){yield text.slice(0,20);input.sourceId='mutated';binding.sourceId='mutated';binding.pdfSha256='b'.repeat(64);yield text.slice(20);}}};
  const reader=legacy?createNormalizedMarkdownReader(driver):createNormalizedMarkdownReader(profiles);
  const values=await Array.fromAsync(reader.read(input));assert.ok(values.every(block=>block.sourceId===id));assert.equal(Object.isFrozen(binding),false);
 }
});

test('bound reader requires primitive observed digest rather than coercing an object into typed header data',async()=>{
 const {readFileSync}=await import('node:fs');const profiles=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
 const hash='a'.repeat(64),sourceId='runtime';
 const text='# runtime\n> source: runtime\n> role: rules\n> driver-rules: 2.0\n> format: 3\n> normalization: 5\n> sha256: '+hash+'\n> source-format: daggerheart-rules-v2\n\n> complete: 1\n';
 await assert.rejects(async()=>Array.fromAsync(createNormalizedMarkdownReader(profiles).read({sourceId,binding:{sourceId,format:'daggerheart-rules-v2',pdfSha256:{toString:()=>hash}} as any,chunks:chunks(text)})));
});

test('C3A2 bound reader preserves custom cancellation reason and emits typed source diagnostics',async()=>{
 const {readFileSync}=await import('node:fs');
 const profiles=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
 const reader=createNormalizedMarkdownReader(profiles),binding={sourceId:'runtime',format:'daggerheart-rules-v2' as const,pdfSha256:'a'.repeat(64)};
 const abort=new AbortController(),reason={cancel:'reader'};let closed=false;
 const input={sourceId:'runtime',binding,signal:abort.signal,chunks:{async *[Symbol.asyncIterator](){try{abort.abort(reason);yield 'invalid';}finally{closed=true;}}}};
 await assert.rejects(async()=>Array.fromAsync(reader.read(input)),error=>error===reason);assert.equal(closed,true);
 await assert.rejects(async()=>Array.fromAsync(reader.read({sourceId:'runtime',binding,chunks:chunks('invalid')})),(error:any)=>error.code==='invalid-content'&&error.sourceId==='runtime'&&error.stage==='normalize');
});
