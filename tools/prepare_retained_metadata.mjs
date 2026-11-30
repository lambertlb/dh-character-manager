import {checkPreparationReceipt,recordPreparationReceipt,verifyPrivatePreparationInputs} from './preparation_receipts.mjs';
import fs from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const groups = [
  ['tools', ['prepare_retained_metadata.mjs']],
  ['src/compiler/retained', ['retainedMetadataPreparer.ts', 'retainedMetadataValidation.ts', 'retainedFingerprint.ts', 'retainedMetadataResolver.ts']],
  ['src/compiler/normalization', ['sourceDigest.ts', 'types.ts', 'normalizeSource.ts', 'formatDetector.ts', 'repairs.ts', 'markdown.ts']],
  ['src/compiler/contracts', ['retained.ts', 'source.ts', 'records.ts', 'metadata.ts', 'sheets.ts']],
  ['src/compiler/driver', ['SourceInterpretationDriver.ts']],
  ['src/compiler/reading', ['markdownReader.ts', 'markdownSyntax.ts']],
  ['src/compiler/reconstruction', ['recordReconstructor.ts', 'sourceAggregation.ts', 'recordIdentity.ts', 'sourcePartsLookup.ts', 'equipmentRecords.ts', 'proseRecords.ts', 'cardContent.ts', 'classRecords.ts', 'sourceItems.ts', 'externalRecords.ts']],
  ['src/compiler/sheets', ['sheetSourceReconstructor.ts', 'sheetParsing.ts', 'sheetAssociation.ts']],
  ['src/compiler/merging', ['metadataMerger.ts', 'metadataValidation.ts', 'metadataBindings.ts', 'metadataOwner.ts', 'itemMetadata.ts', 'externalMetadata.ts', 'advancementMetadata.ts', 'featureMetadata.ts', 'companionMetadata.ts', 'classMetadata.ts', 'featureEquipmentMetadata.ts', 'sourceCompatibility.ts']],
  ['src/app/enhancements', ['enhancementTemplateCodec.ts', 'moduleEnhancementCodec.ts', 'featureActionCodec.ts', 'moduleStructureCodec.ts']],
  ['src/app', ['readModelParsing.ts', 'types.ts', 'classFeatureModulePackReadModel.ts']],
  ['src/app/managers', ['BaseManager.ts', 'structuralEquality.ts']],
  ['src/app/scalars', ['contracts.ts', 'scalarDefinitions.generated.ts']],
  ['shared', ['scalar-definitions.json']],
  ['docs', ['compiler-format-profiles.json']],
];
export const retainedPreparationDependencies = Object.freeze([
  ...groups.flatMap(([dir, files]) => files.map(file => dir + '/' + file)), 'package-lock.json', 'tools/preparation_receipts.mjs',
]);
const metadataDirectory = 'tools/pack_metadata';
const outputNames = ['retained-prepared.json', 'retained-release-inventory.json'];
export const retainedPrivatePreparationInputs = ['docs/srd-interpretation-manifest.json','tools/pack_metadata/runtime-actions.json','tools/pack_metadata/advanced-forms.json'];
export const retainedPublicPreparationInputs = [...new Set([...retainedPreparationDependencies,'docs/srd-interpretation-manifest.json','tools/pack_metadata/srd-interpreted.json','tools/pack_metadata/retained-display-bindings.json'])].sort();
export const retainedPreparationOutputs = outputNames.map(name => 'tools/pack_metadata/' + name);

const sheetRoutes = ['spellcastingFocusItems', 'classGuides', 'classGuides.suggestedBuild',
  'classGuides.classAdvancement', 'classSheets', 'externalSectionSheets', 'sharedAdvancement',
  'sharedAdvancement.options', 'sharedAdvancement.fixedBenefits'];
let bundledTool;

async function compilerTool() {
  if (!bundledTool) bundledTool = bundleTool();
  return bundledTool;
}
async function bundleTool() {
  const { build } = await import('vite');
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const directory = join(root, '.pack-build/retained-tool');
  await build({ configFile: false, logLevel: 'error', build: {
    target: 'node22', outDir: directory, emptyOutDir: false, minify: false,
    lib: { entry: fileURLToPath(import.meta.url), formats: ['es'], fileName: () => 'retained-preparation-runner.mjs' },
    rollupOptions: { external: id => id === 'vite' || id.startsWith('node:'), output: { inlineDynamicImports: true } },
  } });
  return import(pathToFileURL(join(directory, 'retained-preparation-runner.mjs')).href);
}
async function owners() {
  const [digest, preparer, reader, reconstructor, sheets, merger, resolver] = await Promise.all([
    import('../src/compiler/normalization/sourceDigest.ts'),
    import('../src/compiler/retained/retainedMetadataPreparer.ts'),
    import('../src/compiler/reading/markdownReader.ts'),
    import('../src/compiler/reconstruction/recordReconstructor.ts'),
    import('../src/compiler/sheets/sheetSourceReconstructor.ts'),
    import('../src/compiler/merging/metadataMerger.ts'),
    import('../src/compiler/retained/retainedMetadataResolver.ts'),
  ]);
  return { ...digest, ...preparer, ...reader, ...reconstructor, ...sheets, ...merger, ...resolver };
}
async function implementationHash(root, digest) {
  const encoder = new TextEncoder();
  const frames = [];
  for (const name of retainedPreparationDependencies) {
    const bytes = await fs.readFile(join(root, name));
    frames.push(encoder.encode(name + '\0' + bytes.length + '\0'), bytes);
  }
  const data = new Uint8Array(frames.reduce((size, frame) => size + frame.length, 0));
  let offset = 0;
  for (const frame of frames) { data.set(frame, offset); offset += frame.length; }
  return digest.sha256(data);
}
async function previous(path) {
  try { return await fs.readFile(path); }
  catch (error) { if (error.code === 'ENOENT') return undefined; throw error; }
}
async function restore(path, bytes, temporary) {
  if (bytes === undefined) { await fs.rm(path, { force: true }); return; }
  await fs.writeFile(temporary, bytes);
  await fs.rename(temporary, path);
}
async function rollback(paths, prior, staged, published) {
  const errors = [];
  for (const index of [...published].reverse()) {
    try { await restore(paths[index], prior[index], staged[index]); }
    catch (error) { errors.push(error); }
  }
  return errors;
}
async function cleanup(staged) {
  const results = await Promise.allSettled(staged.map(path => fs.rm(path, { force: true })));
  return results.filter(result => result.status === 'rejected').map(result => result.reason);
}
async function publish(paths, contents) {
  const prior = await Promise.all(paths.map(previous));
  const suffix = '.partial-' + process.pid + '-' + Date.now();
  const staged = paths.map(path => path + suffix);
  const published = [];
  const errors = [];
  try {
    for (const [index, path] of staged.entries()) await fs.writeFile(path, contents[index], { flag: 'wx' });
    for (const [index, path] of paths.entries()) {
      await fs.rename(staged[index], path);
      published.push(index);
    }
  } catch (original) {
    errors.push(original, ...await rollback(paths, prior, staged, published));
  }
  const cleaning = await cleanup(staged);
  if (!errors.length && cleaning.length) errors.push(...await rollback(paths, prior, staged, published));
  errors.push(...cleaning);
  if (errors.length) throw new Error(errors.map(error => error.message).join('; '), { cause: errors[0] });
}
function argumentsFor(argv) {
  const rootIndex = argv.indexOf('--root');
  const root=rootIndex<0?process.cwd():resolve(argv[rootIndex+1]);
  const index=argv.indexOf('--captures'),value=argv[index+1];
  if(index>=0&&(!value||value.startsWith('--')))throw Error('Missing captures directory value');
  const flag=name=>{const i=argv.indexOf(name);if(i<0)return undefined;if(!argv[i+1]||argv[i+1].startsWith('--'))throw Error('Missing '+name+' value');return resolve(root,argv[i+1]);};
  return {root,captures:index<0?join(root,'.pack-build/normalized'):resolve(root,value),check:argv.includes('--check'),authoringInputs:flag('--authoring-inputs'),reviewedInputReceipt:flag('--reviewed-input-receipt')};
}
function serialized(value) { return Buffer.from(JSON.stringify(value, null, 2) + '\n'); }
async function readInputs(root, authoringInputs) {
  const names = ['runtime-actions.json', 'advanced-forms.json', 'retained-display-bindings.json'];
  const [runtimeActionsBytes, advancedFormsBytes, displayPlanBytes] = await Promise.all(names.map(name => fs.readFile(join(name === 'retained-display-bindings.json' ? root : authoringInputs, metadataDirectory, name))));
  return { runtimeActionsBytes, advancedFormsBytes, displayPlanBytes,
    driverBytes: await fs.readFile(join(authoringInputs, 'docs/srd-interpretation-manifest.json')) };
}
async function sourceInput(captures, sourceId) {
  const bytes = await fs.readFile(join(captures, sourceId + '.md'));
  async function* chunks() {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    for (let index = 0; index < text.length; index += 4096) yield text.slice(index, index + 4096);
  }
  return { input: { sourceId, chunks: chunks() }, bytes };
}
async function reconstruct(root, driver, api, digest, captures) {
  const reader = api.createNormalizedMarkdownReader(driver);
  const rulesOwner = api.createSourceRecordReconstructor(reader, driver,
    driver.parser.recordSets.map(route => route.key).filter(key => !sheetRoutes.includes(key)));
  const sheetOwner = api.createSheetSourceReconstructor(reader, driver, sheetRoutes);
  const hashes = {};
  const source = await sourceInput(captures, driver.parser.rulesSourceId);
  hashes[source.input.sourceId] = await digest.sha256(source.bytes);
  const rules = await rulesOwner.reconstruct(source.input);
  const sources = [];
  for (const configured of driver.sources.filter(entry => entry.role === 'characterSheets')) {
    const source = await sourceInput(captures, configured.id);
    hashes[configured.id] = await digest.sha256(source.bytes);
    sources.push(await sheetOwner.parse(source.input));
  }
  const associated = sheetOwner.associate({ rules, sources });
  const metadata = JSON.parse(await fs.readFile(join(root, metadataDirectory, 'srd-interpreted.json'), 'utf8'));
  const reconstruction = api.createInterpretedMetadataMerger(driver).merge({ reconstruction: associated.reconstruction, metadata });
  return { reconstruction, source: associated.reconstruction, hashes };
}

/** Public development CLI: compiler owners are composed here, never in application state. */
export async function runRetainedPreparation(argv = []) {
  if (!argv.includes('--bundled')) return (await compilerTool()).runRetainedPreparation([...argv, '--bundled']);
  const { root, captures,check,authoringInputs,reviewedInputReceipt } = argumentsFor(argv);
  const paths = retainedPreparationOutputs.map(path => join(root,path));
  if (check) {
    await checkPreparationReceipt({root,stage:'retained',inputs:retainedPublicPreparationInputs,outputs:retainedPreparationOutputs,privatePaths:retainedPrivatePreparationInputs});
    const [metadata,inventory] = await Promise.all(paths.map(async path => JSON.parse(await fs.readFile(path,'utf8'))));
    if (metadata.schemaVersion !== 1 || inventory.schemaVersion !== 1 || !Array.isArray(metadata.owners)
      || JSON.stringify(metadata.preparation) !== JSON.stringify(inventory.preparation)) throw Error('Invalid closed retained artifact pair');
    const api=await owners(),driver=JSON.parse(await fs.readFile(join(root,'docs/srd-interpretation-manifest.json'),'utf8'));
    api.createRetainedMetadataResolver(driver,api.createSourceDigest(),inventory);
    return;
  }
  const privateInputs=await verifyPrivatePreparationInputs({directory:authoringInputs,reviewPath:reviewedInputReceipt,paths:retainedPrivatePreparationInputs});
  const api = await owners();
  const digest = api.createSourceDigest();
  const input = await readInputs(root,authoringInputs);
  const driver = JSON.parse(new TextDecoder().decode(input.driverBytes));
  const preparer = api.createRetainedMetadataPreparer(driver, digest, await implementationHash(root, digest));
  const generated = await reconstruct(root, driver, api, digest,captures);
  const result = await preparer.prepare({ ...input, reconstruction: generated.reconstruction });
  const proofDirectory = join(root, '.pack-build/phase10');
  await fs.mkdir(proofDirectory, { recursive: true });
  await fs.writeFile(join(proofDirectory, 'checkpoint8c1-preparation-proof.json'), serialized({
    status: 'passed', sourceHashes: generated.hashes, ownerCount: result.metadata.owners.length,
    displayCount: result.metadata.owners.reduce((count, owner) => count + owner.sourceBindings.length, 0),
    pinsVerified: result.metadata.owners.map(owner => ({ target: owner.target, fingerprint: owner.sourceFingerprint })),
  }));
  await fs.writeFile(join(proofDirectory, 'checkpoint8c1-source-records.json'), serialized(generated.source.records));
  await fs.writeFile(join(proofDirectory, 'checkpoint8c1-source-parts.json'), serialized([...generated.source.sourceParts]));
  await publish(paths, [serialized(result.metadata), serialized(result.inventory)]);
  await recordPreparationReceipt({root,stage:'retained',inputs:retainedPublicPreparationInputs,outputs:retainedPreparationOutputs,privateInputs});
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runRetainedPreparation(process.argv.slice(2)).catch(error => { console.error(error); process.exitCode = 1; });
}
