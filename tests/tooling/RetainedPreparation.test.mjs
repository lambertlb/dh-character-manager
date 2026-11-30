import {createHash} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
// Load the real Node CLI; the test bundler must not bundle Vite's optional native dependencies.
const { runRetainedPreparation:runRetainedCommand, retainedPreparationDependencies } = await import(
  pathToFileURL(resolve('tools/prepare_retained_metadata.mjs')).href
);

const privatePaths=['docs/srd-interpretation-manifest.json','tools/pack_metadata/runtime-actions.json','tools/pack_metadata/advanced-forms.json'];
async function reviewedArguments(root){
 return ['--authoring-inputs',join(root,'authoring'),'--reviewed-input-receipt',join(root,'reviewed-inputs.json')];
}
async function runRetainedPreparation(args){
 const root=args[args.indexOf('--root')+1];
 return runRetainedCommand(args.includes('--check')?args:[...args,...await reviewedArguments(root)]);
}
async function fixture(t) {
  const root = await fs.mkdtemp(join(tmpdir(), 'retained-pair-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const name of retainedPreparationDependencies) {
    const path = join(root, name);
    await fs.mkdir(join(path, '..'), { recursive: true });
    await fs.writeFile(path, 'fixture implementation ' + name);
  }
  const driver = JSON.parse(await fs.readFile('docs/srd-interpretation-manifest.json', 'utf8'));
  // These synthetic Markdown fixtures have fixture hashes, not release PDF bytes.
  driver.sources = driver.sources.map(({pdfSha256: _pin,...source}) => source);
  const dir = join(root, 'tools/pack_metadata');
  await fs.mkdir(dir, { recursive: true });
  await fs.mkdir(join(root, 'docs'), { recursive: true });
  await fs.mkdir(join(root, '.pack-build/normalized'), { recursive: true });
  await fs.writeFile(join(root, 'docs/srd-interpretation-manifest.json'), JSON.stringify(driver));
  const files = {
    'runtime-actions.json': { schemaVersion: 1, records: [] },
    'advanced-forms.json': { schemaVersion: 1, sections: [] },
    'retained-display-bindings.json': { schemaVersion: 1, owners: [] },
    'srd-interpreted.json': { schemaVersion: 2, driverSchemaVersion: 2, rulesVersion: driver.rulesVersion, records: [] },
  };
  for (const [name, value] of Object.entries(files)) await fs.writeFile(join(dir, name), JSON.stringify(value));
  for (const source of driver.sources) {
    const text = '# ' + source.id + '\n> source: ' + source.id + '\n> role: ' + source.role
      + '\n> driver-rules: ' + driver.rulesVersion + '\n> format: 2\n> normalization: 5\n> sha256: '
      + 'a'.repeat(64) + '\n\n' + (source.role === 'rules' ? [
        '### STEP 4', 'Every PC starts with 6 Stress slots. Each PC starts with 2 Hope.',
        '### STEP 5', 'Choose Your Starting Equipment.', 'Add the following items to the Inventory fields',
        '- a torch', '- EITHER a Red Potion OR a Blue Potion', '- One of the class-specific items', '### STEP 6',
      ].join('\n\n') + '\n\n' : '') + '> complete: 1\n';
    await fs.writeFile(join(root, '.pack-build/normalized', source.id + '.md'), text);
  }
  const paths = [join(dir, 'retained-prepared.json'), join(dir, 'retained-release-inventory.json')];
  await fs.writeFile(paths[0], 'previous metadata');
  await fs.writeFile(paths[1], 'previous inventory');
  const filesProof=[];
  for(const path of privatePaths){const bytes=await fs.readFile(join(root,path));await fs.mkdir(join(root,'authoring',path,'..'),{recursive:true});await fs.writeFile(join(root,'authoring',path),bytes);filesProof.push({path,sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length});}
  await fs.writeFile(join(root,'reviewed-inputs.json'),JSON.stringify({sourceCommit:'original-synthetic-fixture',files:filesProof}));
  for(const name of ['runtime-actions.json','advanced-forms.json'])await fs.rm(join(dir,name));
  return { root, dir, paths };
}

test('retained CLI publishes both validated byte strings and cleans staging files', async t => {
  const { root, dir, paths } = await fixture(t);
  await runRetainedPreparation(['--root', root]);
  const output = await Promise.all(paths.map(async path => JSON.parse(await fs.readFile(path, 'utf8'))));
  assert.deepEqual(output.map(value => value.owners), [[], []]);
  assert.equal((await fs.readdir(dir)).some(name => name.includes('.partial-')), false);
});

for (const failedRename of [1, 2]) {
  test('retained CLI restores both previous artifacts after publish rename failure ' + failedRename, async t => {
    const { root, paths } = await fixture(t);
    const original = fs.rename;
    let calls = 0;
    t.mock.method(fs, 'rename', async (...args) => {
      if (++calls === failedRename) throw new Error('publish failed');
      return original(...args);
    });
    await assert.rejects(runRetainedPreparation(['--root', root]), /publish failed/);
    assert.deepEqual(await Promise.all(paths.map(path => fs.readFile(path, 'utf8'))), ['previous metadata', 'previous inventory']);
  });
}

test('retained CLI second staging-write failure preserves both prior artifacts', async t => {
  const { root, paths } = await fixture(t);
  const original = fs.writeFile;
  let calls = 0;
  t.mock.method(fs, 'writeFile', async (...args) => {
    if (String(args[0]).includes('.partial-') && ++calls === 2) throw new Error('stage failed');
    return original(...args);
  });
  await assert.rejects(runRetainedPreparation(['--root', root]), /stage failed/);
  assert.equal(calls, 2, 'The second actual staging write must reject');
  assert.equal(await fs.readFile(paths[0], 'utf8'), 'previous metadata');
  assert.equal(await fs.readFile(paths[1], 'utf8'), 'previous inventory');
});

test('retained CLI removes newly published file when it was absent before failure', async t => {
  const { root, paths } = await fixture(t);
  await fs.rm(paths[0]);
  const original = fs.rename;
  let calls = 0;
  t.mock.method(fs, 'rename', async (...args) => {
    if (++calls === 2) throw new Error('second publish failed');
    return original(...args);
  });
  await assert.rejects(runRetainedPreparation(['--root', root]), /second publish failed/);
  await assert.rejects(fs.readFile(paths[0]), { code: 'ENOENT' });
  assert.equal(await fs.readFile(paths[1], 'utf8'), 'previous inventory');
});

test('retained CLI reports original publication and rollback failure together', async t => {
  const { root, paths } = await fixture(t);
  const original = fs.rename;
  let calls = 0;
  t.mock.method(fs, 'rename', async (...args) => {
    if (++calls >= 2) throw new Error(calls === 2 ? 'publish failed' : 'rollback failed');
    return original(...args);
  });
  await assert.rejects(runRetainedPreparation(['--root', root]), /publish failed.*rollback failed/s);
});


test('retained CLI source-free check opens no normalized source and publishes no artifacts', async t => {
  const { root } = await fixture(t);
  await runRetainedPreparation(['--root', root]);
  await fs.rm(join(root, '.pack-build/normalized'), { recursive: true });
  await fs.rm(join(root,'authoring'),{recursive:true});
  t.mock.method(fs, 'writeFile', async () => { throw new Error('Unexpected artifact write'); });
  await runRetainedPreparation(['--root', root, '--check']);
});

test('retained CLI proof-write failure leaves both previous artifacts intact', async t => {
  const { root, paths } = await fixture(t);
  const original = fs.writeFile;
  t.mock.method(fs, 'writeFile', async (path, ...args) => {
    if (String(path).endsWith('checkpoint8c1-preparation-proof.json')) throw new Error('proof failed');
    return original(path, ...args);
  });
  await assert.rejects(runRetainedPreparation(['--root', root]), /proof failed/);
  assert.equal(await fs.readFile(paths[0], 'utf8'), 'previous metadata');
  assert.equal(await fs.readFile(paths[1], 'utf8'), 'previous inventory');
});

test('retained CLI cleanup failure preserves original publication error in the diagnostic', async t => {
  const { root } = await fixture(t);
  const rename = fs.rename;
  const remove = fs.rm;
  let calls = 0;
  t.mock.method(fs, 'rename', async (...args) => {
    if (++calls === 2) throw new Error('publish failed');
    return rename(...args);
  });
  t.mock.method(fs, 'rm', async (path, ...args) => {
    if (String(path).includes('.partial-')) throw new Error('cleanup failed');
    return remove(path, ...args);
  });
  await assert.rejects(runRetainedPreparation(['--root', root]), /publish failed.*cleanup failed/s);
});

test('retained CLI does not silently defer unrelated records sharing a Brawler ID', async t => {
  const { root } = await fixture(t);
  const path = join(root, 'tools/pack_metadata/srd-interpreted.json');
  const metadata = JSON.parse(await fs.readFile(path, 'utf8'));
  metadata.records.push({ recordId: 'brawler', sourceId: 'wrong', recordSet: 'equipmentItems',
    target: { collection: 'items', parentIds: [], localId: 'brawler' }, data: { enhancements: [] }, sourceBindings: [] });
  await fs.writeFile(path, JSON.stringify(metadata));
  await assert.rejects(runRetainedPreparation(['--root', root]));
});

test('retained CLI freshness includes the consumed shared Markdown contract leaf',async t=>{
  const {root}=await fixture(t);
  assert.ok(retainedPreparationDependencies.includes('src/compiler/normalization/markdown.ts'));
  await runRetainedPreparation(['--root',root]);
  await runRetainedPreparation(['--root',root,'--check']);
  await fs.appendFile(join(root,'src/compiler/normalization/markdown.ts'),' changed');
  await assert.rejects(runRetainedPreparation(['--root',root,'--check']),/stale|provenance|fresh/i);
});

test('retained source-free freshness includes format detector and profile policy dependencies',async t=>{
 for(const path of ['src/compiler/normalization/formatDetector.ts','docs/compiler-format-profiles.json','src/compiler/reconstruction/sourceAggregation.ts','src/compiler/merging/sourceCompatibility.ts']){
  assert.ok(retainedPreparationDependencies.includes(path),path);
  const {root}=await fixture(t);await runRetainedPreparation(['--root',root]);
  await runRetainedPreparation(['--root',root,'--check']);await fs.appendFile(join(root,path),' changed');
  await assert.rejects(runRetainedPreparation(['--root',root,'--check']),/stale|provenance|fresh/i);
 }
});

test('retained preparation accepts an explicit owned capture directory while its default remains unchanged',async t=>{
 const {root,paths}=await fixture(t),captures=join(root,'custom-captures');
 await fs.rename(join(root,'.pack-build/normalized'),captures);
 await assert.rejects(runRetainedPreparation(['--root',root]),/ENOENT|normalized/);
 await runRetainedPreparation(['--root',root,'--captures','custom-captures']);
 assert.deepEqual((await Promise.all(paths.map(async path=>JSON.parse(await fs.readFile(path,'utf8'))))).map(value=>value.owners),[[],[]]);
});

test('retained preparation rejects a missing explicit captures value instead of silently selecting another path',async t=>{
 const {root}=await fixture(t);
 await assert.rejects(runRetainedPreparation(['--root',root,'--captures']),/captures.*value|capture.*directory/i);
});

test('retained preparation requires explicit independently reviewed private inputs',async t=>{
 const {root}=await fixture(t);
 await assert.rejects(runRetainedCommand(['--root',root]),/Explicit authoring inputs/i);
});
