import {recordPreparationReceipt} from '../../tools/preparation_receipts.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';

const {retainedPublicPreparationInputs,retainedPreparationOutputs,retainedPrivatePreparationInputs}=await import(pathToFileURL(resolve('tools/prepare_retained_metadata.mjs')).href);
const { runCompilerCompatibilityPreparation:runCompatibilityCommand, compilerCompatibilityDependencies,compatibilityPublicPreparationInputs,compatibilityPreparationOutputs } = await import(
  pathToFileURL(resolve('tools/prepare_compiler_compatibility.mjs')).href
);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const bytes = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');
const directory = 'tools/pack_metadata';
async function runCompilerCompatibilityPreparation(args){
 const root=args[args.indexOf('--root')+1];
 return runCompatibilityCommand(args.includes('--prepare')?[...args,'--authoring-inputs',join(root,'authoring'),'--reviewed-input-receipt',join(root,'reviewed-inputs.json')]:args);
}
async function receiptPair(root){
 const privateInputs=[...retainedPrivatePreparationInputs].sort().map(path=>({path,sha256:'a'.repeat(64)}));
 await recordPreparationReceipt({root,stage:'retained',inputs:retainedPublicPreparationInputs,outputs:retainedPreparationOutputs,privateInputs});
 await recordPreparationReceipt({root,stage:'compatibility',inputs:compatibilityPublicPreparationInputs,outputs:compatibilityPreparationOutputs,privateInputs});
}
async function fixture(t) {
  const root = await fs.mkdtemp(join(tmpdir(), 'compiler-compatibility-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const path of compilerCompatibilityDependencies) {
    await fs.mkdir(join(root, path, '..'), { recursive: true });
    await fs.writeFile(join(root, path), 'fixture dependency ' + path);
  }
  await fs.mkdir(join(root, directory), { recursive: true });
  await fs.writeFile(join(root, 'docs/srd-interpretation-manifest.json'), await fs.readFile('docs/srd-interpretation-manifest.json'));
  const format = await fs.readFile('docs/compiler-format-profiles.json');
  await fs.writeFile(join(root, 'docs/compiler-format-profiles.json'), format);
  const review = { schemaVersion: 1, driverSchemaVersion: 3, normalizationRulesVersion: 5,
    rulesVersion: '2.0', projectionVersion: 1, owners: [], worksheetRules: [], sheetTemplates: [] };
  const reviewBytes = bytes(review), interpretedBytes = bytes({ records: [] }), retainedBytes = bytes({ owners: [] });
  await fs.writeFile(join(root, directory, 'compiler-compatibility-review.json'), reviewBytes);
  await fs.writeFile(join(root, directory, 'srd-interpreted.json'), interpretedBytes);
  await fs.writeFile(join(root, directory, 'retained-prepared.json'), retainedBytes);
  const frames = [];
  for (const path of compilerCompatibilityDependencies) {
    const content = await fs.readFile(join(root, path));
    frames.push(Buffer.from(path + '\0' + content.length + '\0'), content);
  }
  const catalog = { ...review, interpreted: [], retained: [], preparation: {
    preparationVersion: 1, reviewSha256: hash(reviewBytes), interpretedSha256: hash(interpretedBytes),
    retainedPreparedSha256: hash(retainedBytes), formatPolicySha256: hash(format), implementationSha256: hash(Buffer.concat(frames)),
  } };
  await fs.writeFile(join(root, directory, 'compiler-format-compatibility.json'), bytes(catalog));
  await fs.writeFile(join(root,directory,'retained-release-inventory.json'),bytes({owners:[]}));
  await fs.writeFile(join(root,directory,'retained-display-bindings.json'),bytes({schemaVersion:1,owners:[]}));
  const proof=[];
  for(const path of retainedPrivatePreparationInputs){const content=path.endsWith('srd-interpretation-manifest.json')?await fs.readFile(join(root,path)):bytes(path.endsWith('runtime-actions.json')?{schemaVersion:1,records:[]}:{schemaVersion:1,sections:[]});await fs.mkdir(join(root,'authoring',path,'..'),{recursive:true});await fs.writeFile(join(root,'authoring',path),content);proof.push({path,sha256:hash(content),bytes:content.length});}
  await fs.writeFile(join(root,'reviewed-inputs.json'),bytes({sourceCommit:'original-synthetic-fixture',files:proof}));
  await fs.mkdir(join(root,'authoring/generated'),{recursive:true});
  await fs.writeFile(join(root,'authoring/generated/compiler-compatibility-review.json'),reviewBytes);
  await fs.rm(join(root,directory,'compiler-compatibility-review.json'));
  await receiptPair(root);
  return { root, catalog };
}

test('compatibility ordinary check uses only tracked policy without source files or artifact publication', async t => {
  const f = await fixture(t);
  const path = join(f.root, directory, 'compiler-format-compatibility.json');
  const before = await fs.readFile(path);
  await fs.rm(join(f.root,'authoring'),{recursive:true});
  await runCompilerCompatibilityPreparation(['--root', f.root, '--check']);
  assert.deepEqual(await fs.readFile(path), before);
  await assert.rejects(fs.access(join(f.root, '.pack-build/normalized')));
});
for (const path of ['docs/compiler-format-profiles.json', directory + '/compiler-format-compatibility.json',
  directory + '/srd-interpreted.json', directory + '/retained-prepared.json', 'src/compiler/merging/sourceCompatibility.ts']) {
  test('compatibility check rejects changed tracked bytes: ' + path, async t => {
    const f = await fixture(t);
    await fs.appendFile(join(f.root, path), '\n');
    await assert.rejects(runCompilerCompatibilityPreparation(['--root', f.root, '--check']), /stale|fresh|provenance/i);
  });
}

test('compatibility preparation requires explicit source-backed generation, never implicit ignored input', async t => {
  const f = await fixture(t);
  await assert.rejects(runCompilerCompatibilityPreparation(['--root', f.root]), /explicit|captures|prepare/i);
});

async function sourceBackedFixture(t, reviewMutation) {
  const f = await fixture(t);
  const driver = JSON.parse(await fs.readFile('docs/srd-interpretation-manifest.json', 'utf8'));
  await fs.writeFile(join(f.root, 'docs/srd-interpretation-manifest.json'), bytes(driver));
  const captures = join(f.root, 'captures'), evidence = join(f.root, 'review-input/batch-test');
  await fs.mkdir(captures, { recursive: true });
  await fs.mkdir(evidence, { recursive: true });
  const rules = driver.sources.find(source => source.role === 'rules');
  for (const source of driver.sources) {
    const body = source.role === 'rules' ? '## EQUIPMENT\n\n### PRIMARY WEAPON TABLES\n\n#### TIER 1\n\n'
      + '| Name | Trait | Range | Damage | Burden | Feature |\n| --- | --- | --- | --- | --- | --- |\n'
      + '| Training Sword | Finesse | Melee | d8 phy | One-Handed | Conditional: A conditional roll rule. |\n\n'
      : '## DAGGERHEART\n\n### CHARACTER SHEET\n\nStructural reference fixture ' + source.id + '\n\n';
    await fs.writeFile(join(captures, source.id + '.md'), '# ' + source.id + '\n> source: ' + source.id + '\n> role: ' + source.role
      + '\n> driver-rules: ' + driver.rulesVersion + '\n> format: 2\n> normalization: 5\n> sha256: ' + source.pdfSha256
      + '\n\n' + body + '> complete: 1\n');
  }
  await fs.writeFile(join(f.root, directory, 'srd-interpreted.json'), bytes({ schemaVersion: 2, driverSchemaVersion: 2, rulesVersion: driver.rulesVersion, records: [] }));
  const target = { collection: 'weapons', parentIds: [], localId: 'training-sword' };
  const reviewed = [
    { sourceId: rules.id, recordSet: 'weapons', recordId: 'training-sword', target },
    { sourceId: rules.id, recordSet: 'weapons.features', recordId: 'training-sword-1',
      target: { collection: 'weapons.features', parentIds: ['training-sword'], localId: 'training-sword-1' } },
  ].map(row => ({ ...row, status: 'no_interpreted_data', candidateData: null, candidateSourceBindings: [], issues: [], implementationRequirements: [] }));
  if (reviewMutation === 'ready') reviewed[1].status = 'ready';
  if (reviewMutation === 'uncleared') reviewed[1].implementationRequirements.push('An unresolved owner is required');
  await fs.writeFile(join(evidence, 'authoring-return.json'), bytes({ review: { records: reviewed } }));
  await fs.writeFile(join(evidence, 'source-evidence.json'), bytes({ records: reviewed.map(({ status, candidateData, candidateSourceBindings, issues, implementationRequirements, ...source }) => ({
    ...source, sourceSpanSha256: 'a'.repeat(64), rationale: 'Conditional roll behavior remains player-managed; no unconditional modifier is supplied.',
  })) }));
  const parts = { name: { sha256: hash('Conditional') }, text: { sha256: hash('A conditional roll rule.') } };
  await fs.writeFile(join(f.root, 'review-input/source-parts-hash-inventory.json'), bytes([
    { selector: { sourceId: rules.id, recordSet: 'weapons.features', parentIds: ['training-sword'], localId: 'training-sword-1' }, parts },
    { selector: { sourceId: rules.id, recordSet: 'weapons.features', parentIds: ['training-sword'], sourceOrder: 1 }, parts },
  ]));
  const provenance = { preparationVersion: 1, driverSchemaVersion: 2, normalizationRulesVersion: 5,
    runtimeActionsSha256: 'a'.repeat(64), advancedFormsSha256: 'a'.repeat(64), driverSha256: 'a'.repeat(64),
    displayPlanSha256: 'a'.repeat(64), implementationSha256: 'a'.repeat(64) };
  await fs.writeFile(join(f.root, directory, 'retained-prepared.json'), bytes({ schemaVersion: 1, preparation: provenance, owners: [] }));
  await fs.writeFile(join(f.root, directory, 'retained-release-inventory.json'), bytes({ schemaVersion: 1, rulesVersion: driver.rulesVersion,
    preparation: provenance, owners: [] }));
  await receiptPair(f.root);
  return { ...f, argv: ['--root', f.root, '--prepare', '--captures', captures, '--review-evidence', join(f.root, 'review-input')] };
}

for (const mutation of ['ready', 'uncleared']) {
  test('source-backed preparation rejects unresolved authored supplier/review: ' + mutation, async t => {
    const f = await sourceBackedFixture(t, mutation);
    const paths = [reviewPathFor(f.root), join(f.root, directory, 'compiler-format-compatibility.json')];
    const before = await Promise.all(paths.map(path => fs.readFile(path)));
    await assert.rejects(runCompilerCompatibilityPreparation(f.argv), /Unresolved negative interpretation review/i);
    assert.deepEqual(await Promise.all(paths.map(path => fs.readFile(path))), before);
  });
}
const reviewPathFor = root => join(root,'authoring/generated/compiler-compatibility-review.json');

test('source-backed preparation publishes a cleared exact negative review and deterministic source-free catalog', async t => {
  const f = await sourceBackedFixture(t);
  await runCompilerCompatibilityPreparation(f.argv);
  const review = JSON.parse(await fs.readFile(reviewPathFor(f.root), 'utf8'));
  assert.ok(review.owners.every(owner => owner.disposition === 'reviewed-manual'));
  assert.ok(review.owners.every(owner => owner.evidence.rationale.includes('accepted exact per-source negative interpretation')));
  const catalog = JSON.parse(await fs.readFile(join(f.root, directory, 'compiler-format-compatibility.json'), 'utf8'));
  assert.deepEqual(catalog.owners.map(owner => owner.evidence), review.owners.map(owner => ({ reviewRecordSha256: owner.evidence.reviewRecordSha256, sourceEvidenceSha256: owner.evidence.sourceEvidenceSha256 })));
  assert.equal(JSON.stringify(catalog).includes('Conditional roll behavior remains player-managed'), false);
  await runCompilerCompatibilityPreparation(['--root', f.root, '--check']);
});
for (const failedName of ['compiler-compatibility-review.json', 'compiler-format-compatibility.json']) {
  test('source-backed preparation restores both previous artifacts if publication fails: ' + failedName, async t => {
    const f = await sourceBackedFixture(t);
    const paths = [reviewPathFor(f.root), join(f.root, directory, 'compiler-format-compatibility.json')];
    const before = await Promise.all(paths.map(path => fs.readFile(path)));
    const rename = fs.rename;
    let failed = false;
    t.mock.method(fs, 'rename', async (from, to) => {
      if (!failed && to === (failedName==='compiler-compatibility-review.json'?reviewPathFor(f.root):join(f.root,directory,failedName))) { failed = true; throw Error('publication fault'); }
      return rename(from, to);
    });
    await assert.rejects(runCompilerCompatibilityPreparation(f.argv), /publication fault/);
    assert.equal(failed, true);
    assert.deepEqual(await Promise.all(paths.map(path => fs.readFile(path))), before);
    assert.equal((await fs.readdir(join(f.root, directory))).some(name => name.includes('.partial-')), false);
  });
}

test('compatibility public check rejects changed identity inputs without private originals or publication', async t => {
 const f=await fixture(t);
 const path=join(f.root,directory,'compiler-format-compatibility.json');
 const before=await fs.readFile(path);
 const manifestPath=join(f.root,'docs/srd-interpretation-manifest.json');
 const manifest=JSON.parse(await fs.readFile(manifestPath,'utf8'));
 manifest.identity.reviewedIds[0].name+=' Changed source wording.';
 await fs.writeFile(manifestPath,bytes(manifest));
 await assert.rejects(runCompilerCompatibilityPreparation(['--root',f.root,'--check']),/stale|fresh|receipt/i);
 assert.deepEqual(await fs.readFile(path),before);
});
