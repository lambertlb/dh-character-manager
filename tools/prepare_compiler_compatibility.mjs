import {checkPreparationReceipt,recordPreparationReceipt,verifyPrivatePreparationInputs} from './preparation_receipts.mjs';
import fs from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { retainedPreparationDependencies,retainedPublicPreparationInputs,retainedPreparationOutputs,retainedPrivatePreparationInputs } from './prepare_retained_metadata.mjs';

export const compilerCompatibilityDependencies = Object.freeze([...new Set([
  ...retainedPreparationDependencies, 'tools/prepare_compiler_compatibility.mjs', 'package.json',
])].sort());
const directory = 'tools/pack_metadata';
const reviewPath = directory + '/compiler-compatibility-review.json';
const catalogPath = directory + '/compiler-format-compatibility.json';
export const compatibilityPublicPreparationInputs=[...new Set([...compilerCompatibilityDependencies,...retainedPublicPreparationInputs,...retainedPreparationOutputs])].sort();
export const compatibilityPreparationOutputs=[catalogPath];
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const serialized = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');
let bundled;
async function compilerTool() {
  if (!bundled) bundled = bundleTool();
  return bundled;
}
async function bundleTool() {
  const { build } = await import('vite');
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const output = join(root, '.pack-build/compatibility-tool');
  await build({ configFile: false, logLevel: 'error', build: {
    target: 'node22', outDir: output, emptyOutDir: false, minify: false,
    lib: { entry: fileURLToPath(import.meta.url), formats: ['es'], fileName: () => 'compatibility-runner.mjs' },
    rollupOptions: { external: id => id === 'vite' || id.startsWith('node:'), output: { inlineDynamicImports: true } },
  } });
  return import(pathToFileURL(join(output, 'compatibility-runner.mjs')).href);
}
function argumentsFor(argv) {
  const value = name => { const index = argv.indexOf(name); return index < 0 ? undefined : argv[index + 1]; };
  const root = resolve(value('--root') ?? process.cwd());
  const check = argv.includes('--check');
  if (!check && (!argv.includes('--prepare') || !value('--captures') || !value('--review-evidence'))) {
    throw Error('Explicit --prepare --captures PATH --review-evidence PATH is required');
  }
  return { root, check, captures: value('--captures'), evidence: value('--review-evidence'), authoringInputs:value('--authoring-inputs')?resolve(root,value('--authoring-inputs')):undefined, reviewedInputReceipt:value('--reviewed-input-receipt')?resolve(root,value('--reviewed-input-receipt')):undefined };
}
async function read(root, path) {
  const bytes = await fs.readFile(join(root, path));
  return { bytes, value: JSON.parse(bytes.toString('utf8')) };
}
async function implementationHash(root) {
  const frames = [];
  for (const path of compilerCompatibilityDependencies) {
    const bytes = await fs.readFile(join(root, path));
    frames.push(Buffer.from(path + '\0' + bytes.length + '\0'), bytes);
  }
  return sha256(Buffer.concat(frames));
}
function formatForRoute(profiles, route) {
  const matches = profiles.profiles.filter(profile => profile.recordSets.some(entry => entry.key === route));
  if (matches.length !== 1) throw Error('Missing/ambiguous semantic format route: ' + route);
  return matches[0].id;
}
function relativeSelector(selector, profiles) {
  const { sourceId, ...fields } = selector;
  if (typeof sourceId !== 'string') throw Error('Missing semantic source provenance');
  return { format: formatForRoute(profiles, fields.recordSet), ...fields };
}
function relativeBindings(bindings, profiles) {
  return bindings.map(binding => binding.source
    ? { ...binding, source: relativeSelector(binding.source, profiles) } : binding);
}
function interpretedRows(metadata, profiles) {
  return metadata.records.map(row => {
    const { sourceId, ...fields } = row;
    if (typeof sourceId !== 'string') throw Error('Missing interpreted source provenance');
    return { ...fields, format: formatForRoute(profiles, row.recordSet), sourceBindings: relativeBindings(row.sourceBindings, profiles) };
  });
}
function retainedRows(metadata, profiles) {
  return metadata.owners.map(owner => {
    const { sourceFingerprint, ...fields } = owner;
    if (!/^sha256:[a-f0-9]{64}$/u.test(sourceFingerprint)) throw Error('Missing retained source provenance');
    return { ...fields, source: relativeSelector(owner.source, profiles), sourceBindings: relativeBindings(owner.sourceBindings, profiles) };
  });
}
function runtimeOwnerProjection(row) {
  return { ...row, evidence: {
    reviewRecordSha256: row.evidence.reviewRecordSha256,
    sourceEvidenceSha256: row.evidence.sourceEvidenceSha256,
  } };
}
function runtimeReviewProjection(review) {
  return { ...review, owners: review.owners.map(runtimeOwnerProjection), sheetTemplates: review.sheetTemplates.map(runtimeOwnerProjection) };
}
async function verifyRuntimeIdentities(root, profiles, authoringInputs) {
  const { value: manifest } = await read(authoringInputs, 'docs/srd-interpretation-manifest.json');
  const { reviewedIdentityFingerprint } = await import('../src/compiler/reconstruction/recordIdentity.ts');
  const reviewedIds = manifest.identity.reviewedIds.map(row => {
    if (row.name === undefined) return row;
    if (!/[.!?]/u.test(row.name) && row.name.split(/\s+/u).length < 8) return row;
    const { name, ...fields } = row;
    const nameMatch = ['sharedAdvancement.options', 'classGuides.classAdvancement'].includes(row.recordSet) ? 'clause' : 'name';
    return { ...fields, nameSha256: reviewedIdentityFingerprint(row.recordSet, row.parentName, name, nameMatch), nameMatch };
  });
  if (!serialized(profiles.identity).equals(serialized({ ...manifest.identity, reviewedIds }))) throw Error('Stale runtime reviewed identity projection');
}
async function preparedCatalog(root, reviewed, authoringInputs) {
  const [review, interpreted, retained, profiles] = await Promise.all([
    reviewed ? Promise.resolve({ value: reviewed, bytes: serialized(reviewed) }) : read(root, reviewPath), read(root, directory + '/srd-interpreted.json'),
    read(root, directory + '/retained-prepared.json'), read(root, 'docs/compiler-format-profiles.json'),
  ]);
  await verifyRuntimeIdentities(root, profiles.value, authoringInputs);
  const catalog = { ...runtimeReviewProjection(review.value), interpreted: interpretedRows(interpreted.value, profiles.value),
    retained: retainedRows(retained.value, profiles.value), preparation: {
      preparationVersion: 1, reviewSha256: sha256(review.bytes), interpretedSha256: sha256(interpreted.bytes),
      retainedPreparedSha256: sha256(retained.bytes), formatPolicySha256: sha256(profiles.bytes), implementationSha256: await implementationHash(root),
    } };
  const { readSourceCompatibilityCatalog } = await import('../src/compiler/merging/sourceCompatibility.ts');
  readSourceCompatibilityCatalog(catalog, profiles.value);
  return { catalog, profiles: profiles.value };
}

/** Maintainer tooling. Ordinary check reads only tracked policy; generation verifies explicit captures. */
export async function runCompilerCompatibilityPreparation(argv = []) {
  if (!argv.includes('--bundled')) return (await compilerTool()).runCompilerCompatibilityPreparation([...argv, '--bundled']);
  const options = argumentsFor(argv);
  if (options.check) {
    await checkPreparationReceipt({root:options.root,stage:'compatibility',inputs:compatibilityPublicPreparationInputs,outputs:compatibilityPreparationOutputs,privatePaths:retainedPrivatePreparationInputs});
    const { readSourceCompatibilityCatalog }=await import('../src/compiler/merging/sourceCompatibility.ts');
    readSourceCompatibilityCatalog((await read(options.root,catalogPath)).value,(await read(options.root,'docs/compiler-format-profiles.json')).value);
    return;
  }
  const privateInputs=await verifyPrivatePreparationInputs({directory:options.authoringInputs,reviewPath:options.reviewedInputReceipt,paths:retainedPrivatePreparationInputs});
  await checkPreparationReceipt({root:options.root,stage:'retained',inputs:retainedPublicPreparationInputs,outputs:retainedPreparationOutputs,privatePaths:retainedPrivatePreparationInputs});
  const captured = await captureSources(options);
  const reviewed = await prepareReviewedPolicy(options,captured);
  const { catalog, profiles } = await preparedCatalog(options.root, reviewed, options.authoringInputs);
  await verifyCapturedPolicy(options, catalog, profiles, captured);
  const privateReviewPath=join(options.authoringInputs,'generated/compiler-compatibility-review.json');
  await fs.mkdir(dirname(privateReviewPath),{recursive:true});
  await publishReviewedPair([privateReviewPath, join(options.root, catalogPath)],
    [serialized(reviewed), serialized(catalog)]);
  await recordPreparationReceipt({root:options.root,stage:'compatibility',inputs:compatibilityPublicPreparationInputs,outputs:compatibilityPreparationOutputs,privateInputs});
  console.log('Published verified source-free compatibility review/catalog:', reviewed.owners.length,
    'policies;', reviewed.worksheetRules.length, 'worksheet pairs;', reviewed.sheetTemplates.length, 'structural template contexts');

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
async function publishReviewedPair(paths, contents) {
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

const sheetRoutes = ['spellcastingFocusItems', 'classGuides', 'classGuides.suggestedBuild', 'classGuides.classAdvancement',
  'classSheets', 'externalSectionSheets', 'sharedAdvancement', 'sharedAdvancement.options', 'sharedAdvancement.fixedBenefits'];
async function sourceOwners() {
  const modules = await Promise.all([
    import('../src/compiler/reading/markdownReader.ts'), import('../src/compiler/reconstruction/recordReconstructor.ts'),
    import('../src/compiler/sheets/sheetSourceReconstructor.ts'), import('../src/compiler/merging/sourceCompatibility.ts'),
    import('../src/compiler/merging/metadataMerger.ts'), import('../src/compiler/retained/retainedMetadataResolver.ts'),
    import('../src/compiler/normalization/sourceDigest.ts'), import('../src/compiler/reconstruction/recordIdentity.ts'),
    import('../src/compiler/retained/retainedFingerprint.ts'), import('../src/compiler/merging/metadataOwner.ts'),
    import('../src/compiler/reconstruction/recordIdentity.ts'),
  ]);
  return Object.assign({}, ...modules);
}
async function capturedInput(directory, configured, profiles) {
  const markdown = await fs.readFile(join(resolve(directory), configured.id + '.md'), 'utf8');
  const format = profiles.profiles.find(profile => profile.role === configured.role)?.id;
  if (!format || !configured.pdfSha256) throw Error('Missing reviewed capture binding');
  return { sourceId: configured.id, binding: { sourceId: configured.id, format, pdfSha256: configured.pdfSha256 },
    chunks: (async function* () { for (let index = 0; index < markdown.length; index += 4096) yield markdown.slice(index, index + 4096); })() };
}
async function captureSources(options) {
  const api = await sourceOwners();
  const digest = api.createSourceDigest();
  const { value: driver } = await read(options.authoringInputs, 'docs/srd-interpretation-manifest.json');
  const { value: profiles } = await read(options.root, 'docs/compiler-format-profiles.json');
  const baseReader = api.createNormalizedMarkdownReader(driver);
  const recent = [];
  const reader = { async *read(input) { for await (const block of baseReader.read(input)) { recent.push({ kind: block.kind, text: block.text, line: block.line }); if (recent.length > 12) recent.shift(); yield block; } } };
  const rulesOwner = api.createSourceRecordReconstructor(reader, profiles,
    profiles.profiles.find(profile => profile.role === 'rules').recordSets.map(route => route.key));
  const configured = driver.sources.find(source => source.role === 'rules');
  let contribution;
  try { contribution = await rulesOwner.reconstructContribution(await capturedInput(options.captures, configured, profiles)); }
  catch (error) { console.error('Capture boundary context:', recent); throw error; }
  let aggregate;
  try { aggregate = rulesOwner.aggregate({ contributions: [contribution] }); }
  catch (error) { console.error('Captured external owners:', contribution.facts.externalDefinitions.map(fact => [fact.definition.name, fact.sourceClassName]), contribution.facts.externalReferences); throw error; }
  const legacySheet = api.createSheetSourceReconstructor(reader, driver, sheetRoutes);
  const sources = [], bindings = [contribution.binding];
  for (const configured of driver.sources.filter(source => source.role === 'characterSheets')) {
    const input = await capturedInput(options.captures, configured, profiles);
    bindings.push(input.binding);
    sources.push(await legacySheet.parse(input));
  }
  // Existing reviewed legacy association authorizes precisely the previously accepted copy variants.
  const legacy = legacySheet.associate({ rules: aggregate.reconstruction, sources });
  const worksheetRules = await capturedWorksheetRules(api, aggregate, sources, profiles, digest);
  const sheetTemplates = await capturedTemplates(api, sources, digest);
  const header = { schemaVersion: 1, driverSchemaVersion: 3, normalizationRulesVersion: 5,
    rulesVersion: profiles.rulesVersion, projectionVersion: 1, owners: [], worksheetRules, sheetTemplates };
  const zero = '0'.repeat(64);
  const initial = { ...runtimeReviewProjection(header), interpreted: [], retained: [], preparation: { preparationVersion: 1,
    reviewSha256: zero, interpretedSha256: zero, retainedPreparedSha256: zero, formatPolicySha256: zero, implementationSha256: zero } };
  const sheet = api.createSheetSourceReconstructor(reader, profiles, sheetRoutes, { catalog: initial, digest });
  const associated = await sheet.associate({ rules: aggregate.reconstruction, sources, contributors: aggregate.contributors, bindings });
  const context = { sourceReconstruction: associated.reconstruction, reconstruction: associated.reconstruction,
    contributors: associated.contributors, bindings };
  await assertCapturedDefinitions(api, associated.reconstruction, legacy.reconstruction, digest);
  const legacyMetadata = (await read(options.root, directory + '/srd-interpreted.json')).value;
  const legacyInterpreted = api.createInterpretedMetadataMerger(driver).merge({ reconstruction: associated.reconstruction, metadata: legacyMetadata });
  const originalRetained = (await read(options.root, directory + '/retained-prepared.json')).value;
  const inventory = (await read(options.root, directory + '/retained-release-inventory.json')).value;
  const legacyResult = await api.createRetainedMetadataResolver(driver, digest, inventory).resolve({ reconstruction: legacyInterpreted, metadata: originalRetained });
  const legacyResolved = legacySheet.resolveDeferredEquipment({ reconstruction: legacyResult, sources, facts: associated.facts });
  const proof = join(options.root, '.pack-build/compiler-cleanup/c3/b');
  await fs.mkdir(proof, { recursive: true });
  await fs.writeFile(join(proof, 'captured-context.json'), serialized({ ...context,
    sourceReconstruction: { ...context.sourceReconstruction, sourceParts: [...context.sourceReconstruction.sourceParts] },
    reconstruction: undefined, sources, facts: associated.facts, worksheetRules, sheetTemplates }));
  console.log('Reviewed capture composition:', associated.reconstruction.records.length, 'records,',
    associated.reconstruction.sourceParts.size, 'parts,', associated.contributors.length, 'receiving owners,', worksheetRules.length, 'worksheet pairs');
  return { root: options.root, authoringDriver:driver, api, digest, context, sources, facts: associated.facts, worksheetRules, sheetTemplates, originalRetained, legacyResult, legacyResolved };
}
function namedWorksheetOwner(reconstruction, classId, name) {
  const cls = reconstruction.records.find(entry => entry.collection === 'classes' && entry.record.id === classId).record;
  const matches = [];
  if (cls.hopeFeature.name.toLowerCase() === name.toLowerCase()) matches.push({
    target: { collection: 'classes.hopeFeature', parentIds: [classId], localId: 'hopeFeature' }, text: cls.hopeFeature.text });
  for (const entry of reconstruction.records) if (entry.collection === 'classFeatures'
    && entry.record.classId === classId && entry.record.name.toLowerCase() === name.toLowerCase()) {
    matches.push({ target: { collection: 'classFeatures', parentIds: [], localId: entry.record.id }, text: entry.record.text });
  }
  if (matches.length !== 1) throw Error('Missing/ambiguous reviewed worksheet owner');
  return matches[0];
}
async function capturedWorksheetRules(api, aggregate, sources, profiles, digest) {
  const result = [];
  const compact = text => text.replace(/\s+/gu, ' ').trim();
  for (const source of sources) for (const section of source.sections) {
    const cls = aggregate.reconstruction.records.find(entry => entry.collection === 'classes'
      && entry.record.name.toLowerCase() === section.detectedName.toLowerCase());
    if (!cls) continue;
    for (const field of section.fields) {
      if (field.value.kind !== 'namedRule') continue;
      const owner = namedWorksheetOwner(aggregate.reconstruction, cls.record.id, field.value.name);
      if (compact(owner.text) === compact(field.value.text)) continue;
      result.push(await capturedWorksheetRule(api, aggregate, owner, cls.record.id, section, field, profiles, digest));
    }
  }
  return result;
}
async function capturedWorksheetRule(api, aggregate, owner, classId, section, field, profiles, digest) {
  const entry = aggregate.contributors.find(entry => api.compatibilityTargetKey(entry.target) === api.compatibilityTargetKey(owner.target));
  if (!entry) throw Error('Missing reviewed worksheet rules provenance');
  const parts = [];
  for (const source of entry.sources) {
    const captured = aggregate.reconstruction.sourceParts.get(api.sourcePartKey(source));
    if (!captured) throw Error('Missing actual worksheet rule part');
    parts.push({ source: { ...relativeSelector(source, profiles), part: 'text' }, recipe: 'canonical',
      sha256: await api.canonicalSourceFingerprint(captured.text, digest) });
  }
  const canonicalHash = text => api.canonicalSourceFingerprint(text, digest);
  return { owner: owner.target, classId, format: 'daggerheart-character-sheets-v2',
    rulesTextSha256: await canonicalHash(owner.text), worksheetTextSha256: await canonicalHash(field.value.text),
    worksheetContextSha256: await api.fingerprintWorksheetContext(section, digest),
    rulesContext: { target: owner.target, definitionSha256: await api.fingerprintSourceDefinition(aggregate.reconstruction, owner.target, digest), parts } };
}
async function capturedTemplates(api, sources, digest) {
  const review = { basis: 'Architect-approved additional source-backed shared template review, November1',
    role: 'genericTemplate', decision: 'Structural blank-form/reference template, including standard level/threshold, HP-severity and Hope reminders. Creates no actor record or metadata patch; existing rules and managers retain mechanical ownership.' };
  const result = [];
  for (const source of sources) for (const section of source.sections) {
    if (section.detectedName.toUpperCase() !== 'CHARACTER SHEET') continue;
    const contextSha256 = await api.fingerprintWorksheetContext(section, digest);
    result.push({ format: 'daggerheart-character-sheets-v2', role: 'genericTemplate', contextSha256,
      evidence: { reviewRecordSha256: sha256(serialized(review)),
        sourceEvidenceSha256: sha256(serialized({ sourceId: source.sourceId, span: section.span, contextSha256 })),
        rationale: review.decision } });
  }
  return result;
}
async function assertCapturedDefinitions(api, actual, legacy, digest) {
  if (actual.records.length !== legacy.records.length) throw Error('Source-free capture changed reviewed record count');
  const prior = new Map(legacy.records.map(entry => [entry.collection + ':' + entry.record.id, entry.record]));
  for (const entry of actual.records) {
    const expected = prior.get(entry.collection + ':' + entry.record.id);
    if (!expected || await api.compatibilityHash(entry.record, digest) !== await api.compatibilityHash(expected, digest)) {
      throw Error('Source-free capture changed reviewed definition: ' + entry.collection + ':' + entry.record.id);
    }
  }
}
function reviewIdentity(row) {
  return JSON.stringify([row.sourceId, row.recordSet, row.recordId, row.target]);
}
async function canonicalBatchEvidence(path, name) {
  const evidence = await optionalJson(join(path, 'source-evidence.json'));
  if (!evidence) return [];
  const authored = JSON.parse(await fs.readFile(join(path, 'authoring-return.json'), 'utf8'));
  const rows = new Map(authored.review.records.map(row => [reviewIdentity(row), row]));
  return evidence.records.map(source => {
    const reviewed = rows.get(reviewIdentity(source));
    if (!reviewed || !source.rationale?.trim()) throw Error('Missing exact paired source review: ' + reviewIdentity(source));
    return { source, reviewed, path: name, rationale: source.rationale,
      evidenceHash: sha256(serialized(source)), reviewHash: sha256(serialized(reviewed)) };
  });
}
async function contributorBatchEvidence(path, name) {
  const supplied = await optionalJson(join(path, 'source-contributors.json'));
  return (supplied?.records ?? []).map(source => {
    if (!source.rationale?.trim() || !Array.isArray(source.suppliedBy)) throw Error('Missing explicit contributor disposition');
    return { source, path: name, rationale: source.rationale, evidenceHash: sha256(serialized(source)),
      reviewHash: sha256(serialized({ source: source.source, suppliedBy: source.suppliedBy, rationale: source.rationale })) };
  });
}
async function readPairedEvidence(directory) {
  const records = [], contributors = [];
  for (const name of (await fs.readdir(directory)).filter(name => name.startsWith('batch-')).sort()) {
    const path = join(directory, name);
    records.push(...await canonicalBatchEvidence(path, name));
    contributors.push(...await contributorBatchEvidence(path, name));
  }
  return { records, contributors };
}
async function optionalJson(path) {
  try { return JSON.parse(await fs.readFile(path, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
}
function sourceRows(captured) {
  const { api, context } = captured;
  const rows = [];
  for (const entry of context.contributors) for (const source of entry.sources) rows.push({ target: entry.target, source });
  return rows;
}
function canonicalSource(row, captured, profiles) {
  if (row.source.localId !== undefined || !row.source.recordSet.startsWith('classes.externalSections')) return row.source;
  const grammar = captured.api.recordGrammar(profiles, 'rules');
  return captured.api.interpretedSourceOwner({ sourceId: row.source.sourceId, recordSet: row.source.recordSet,
    recordId: row.target.localId, target: row.target, sourceBindings: [] }, captured.context.sourceReconstruction, grammar);
}
function matchingSources(selector, rows, key) {
  return rows.filter(row => key(row.source) === key(selector));
}
function historicalOrdinal(row, inventory) {
  const alias = inventory.find(entry => entry.selector.sourceId === row.sourceId && entry.selector.recordSet === row.recordSet
    && entry.selector.localId === row.recordId);
  if (!alias) return;
  return inventory.find(entry => entry.selector.sourceId === alias.selector.sourceId && entry.selector.recordSet === alias.selector.recordSet
    && entry.selector.sourceOrder !== undefined && JSON.stringify(entry.selector.parentIds) === JSON.stringify(alias.selector.parentIds)
    && JSON.stringify(entry.parts) === JSON.stringify(alias.parts))?.selector;
}
function evidenceTargets(item, rows, inventory, captured) {
  const key = captured.api.sourcePartKey;
  if (item.source.source) {
    const direct = matchingSources(item.source.source, rows, key);
    if (direct.length) return direct;
    const supplied = item.source.suppliedBy ?? [];
    return rows.filter(row => row.source.sourceId === item.source.source.sourceId && supplied.some(target =>
      target.collection === row.target.collection && target.localId === row.target.localId
      && JSON.stringify(target.parentIds ?? []) === JSON.stringify(row.target.parentIds)));
  }
  const source = item.source;
  const direct = rows.filter(row => row.source.sourceId === source.sourceId && row.source.recordSet === source.recordSet
    && row.source.localId === source.recordId);
  if (direct.length) return direct;
  const ordinal = historicalOrdinal(source, inventory);
  if (ordinal) return matchingSources(ordinal, rows, key);
  const sameTarget = rows.filter(row => row.source.sourceId === source.sourceId && row.source.recordSet === source.recordSet
    && captured.api.compatibilityTargetKey(row.target) === captured.api.compatibilityTargetKey(source.target));
  if (sameTarget.length) return sameTarget;
  return historicalAssociation(item, rows, inventory, captured);
}
function fungrilAssociation(item, rows, inventory, captured) {
  const source = item.source;
  if (source.recordSet === 'ancestries.features' && source.recordId === 'fungril-fungril-network') {
    const old = inventory.find(entry => entry.selector.recordSet === source.recordSet && entry.selector.localId === source.recordId);
    const matches = rows.filter(row => row.source.recordSet === source.recordSet && row.source.sourceId === source.sourceId
      && row.source.parentIds.length === 1 && row.source.parentIds[0] === 'fungril').filter(row => {
      const actual = captured.context.sourceReconstruction.sourceParts.get(captured.api.sourcePartKey(row.source));
      return actual && sha256(Buffer.from(actual.name)) === old?.parts.name.sha256
        && sha256(Buffer.from(actual.text)) === old?.parts.text.sha256;
    });
    if (matches.length === 1) item.association = 'Explicit maintainer historical Fungril identity association: same parent/route and exact whole name/text SHA; original evidence preserved.';
    return matches.length === 1 ? matches : [];
  }
  return [];
}
function historicalAssociation(item, rows, inventory, captured) {
  if (item.source.recordSet === 'ancestries.features') return fungrilAssociation(item, rows, inventory, captured);
  return reanimatedAssociation(item, rows, captured);
}
function reanimatedAssociation(item, rows, captured) {
  const source = item.source;
  const oldQuestion = 'reanimated-question-a-fragment-of-memory-from-your-first-life-haunts-you-what-is-the-memory-and-why-do-you-think-it-s-important';
  const currentQuestion = 'reanimated-question-afragment-of-memory-from-your-first-life-haunts-you-what-is-the-memory-and-why-do-you-think-it-s-important';
  if (source.recordSet !== 'transformations.questions' || source.recordId !== oldQuestion) return [];
  const reviewed = captured.profiles.identity.reviewedIds.filter(entry => entry.recordSet === source.recordSet
    && entry.parentName === 'Reanimated' && entry.id === currentQuestion
    && captured.authoringDriver.identity.reviewedIds.some(original=>original.id===currentQuestion&&original.name!==undefined&&captured.api.reviewedIdentityMatches(entry,source.recordSet,'Reanimated',original.name)));
  if (reviewed.length !== 1) return [];
  const matches = rows.filter(row => row.source.sourceId === source.sourceId && row.source.recordSet === source.recordSet
    && row.source.parentIds.length === 1 && row.source.parentIds[0] === 'reanimated' && row.source.localId === currentQuestion);
  if (matches.length === 1) item.association = 'Explicit maintainer Reanimated narrative-question identity association: exact current reviewed manifest/profile identity and source definition equal accepted legacy; original review hashes preserved.';
  return matches.length === 1 ? matches : [];
}
function validHistoricalSpan(block) {
  if (!block) return false;
  return /^[a-f0-9]{64}$/u.test(block.sourceSpanSha256)
    && Number.isSafeInteger(block.lines?.start) && Number.isSafeInteger(block.lines?.endExclusive)
    && block.lines.start > 0 && block.lines.endExclusive > block.lines.start;
}
function historicalCardBlock(definition, ordinal, target, captured, item) {
  if (target.collection !== 'cards' || !Number.isSafeInteger(ordinal) || ordinal < 1) return false;
  const sourceId = item.source.source.sourceId;
  const inventory = captured.historicalInventory;
  const root = inventory.find(entry => entry.selector.sourceId === sourceId && entry.selector.recordSet === 'domainCards'
    && entry.selector.localId === target.localId && !entry.selector.parentIds.length);
  const block = captured.historicalContributors.find(entry => entry.source.sourceId === sourceId && entry.source.recordSet === 'domainCards.contentBlocks'
    && entry.source.parentIds.length === 1 && entry.source.parentIds[0] === target.localId && entry.source.sourceOrder === ordinal
    && entry.source.localId === target.localId + ':' + ordinal);
  if (!root || !validHistoricalSpan(block) || sha256(Buffer.from(definition.text)) !== root.parts.text.sha256) return false;
  item.representationProofs ??= [];
  item.representationProofs.push({ target, ordinal, historicalRootTextSha256: root.parts.text.sha256,
    historicalContributor: block.source, historicalSpan: block.lines, historicalSpanSha256: block.sourceSpanSha256, proof: 'Producer-only historical conceptual body block is preserved in the exact complete ordered canonical card text; no optional persisted contentBlocks field is invented.' });
  return true;
}
function structuralCardBlock(definition, ordinal, target, captured, item) {
  const contributor = captured.context.contributors.find(entry => captured.api.compatibilityTargetKey(entry.target)
    === captured.api.compatibilityTargetKey(target));
  const selector = contributor?.sources.find(source => source.recordSet === 'domainCards.contentBlocks'
    && source.sourceId === item.source.source.sourceId && source.parentIds[0] === target.localId && source.sourceOrder === ordinal);
  if (definition.contentBlocks?.[ordinal - 1] !== undefined && selector
    && captured.context.sourceReconstruction.sourceParts.has(captured.api.sourcePartKey(selector))) return true;
  return historicalCardBlock(definition, ordinal, target, captured, item);
}
function suppliedField(definition, field, target, captured, item) {
  const special = {
    sheetAssociation: () => captured.facts.associations.some(association => association.role === 'externalSection'
      && association.sectionId === target.localId && association.span.sourceId === item.source.source.sourceId),
    'fixedBenefits.benefits': () => Array.isArray(definition.fixedBenefits?.benefits),
    'baseValues.class.combo_die_size': () => typeof definition.baseValues?.['class.combo_die_size'] === 'number',
  };
  if (Object.hasOwn(special, field)) return special[field]();
  const block = /^contentBlocks\[sourceOrder=([1-9][0-9]*)\]$/u.exec(field);
  if (block) return structuralCardBlock(definition, Number(block[1]), target, captured, item);
  const entry = /^(valueCatalogs|advancementOptions)\[id=([^\]]+)\]$/u.exec(field);
  if (entry) return definition[entry[1]]?.some(value => value.id === entry[2]);
  return suppliedPlainField(definition, field, target, captured);
}
function suppliedPlainField(definition, field, target, captured) {
  const plain = ['text', 'startingStressSlots', 'startingHope', 'startingInventory', 'classItemChoices', 'suggestedTraits',
    'suggestedLoadout', 'backgroundQuestionPrompts', 'connectionQuestionPrompts', 'advancementOptions',
    'startingEvasion', 'startingHpSlots', 'classFeatureIds', 'hopeFeature'];
  if (!plain.includes(field)) throw Error('Unresolved suppliedBy field policy: ' + field);
  if (definition[field] !== undefined) return true;
  return field === 'advancementOptions' && target.collection === 'classes'
    && !captured.facts.classAdvancementRows.some(row => row.classId === target.localId);
}
function proveSuppliedBy(item, captured) {
  if (!item.source.source) return [];
  if (!item.source.suppliedBy.length) throw Error('Unresolved suppliedBy without actual owner');
  return item.source.suppliedBy.map(supplied => {
    const target = { collection: supplied.collection, parentIds: supplied.parentIds ?? [], localId: supplied.localId };
    const definition = captured.api.compatibilityDefinition(captured.legacyResolved.reconstruction, target);
    if (!Array.isArray(supplied.fields) || !supplied.fields.length
      || !supplied.fields.every(field => suppliedField(definition, field, target, captured, item))) throw Error('Unresolved suppliedBy field/owner: ' + JSON.stringify(supplied));
    return { target, fields: supplied.fields, supplier: supplied.supplier, proof: 'Actual typed legacy/current owner fields or explicit source-fact optional absence; no fabricated field/default.' };
  });
}
function associatePairedEvidence(paired, rows, inventory, captured) {
  const byTarget = new Map(), unmatched = [];
  for (const item of [...paired.records, ...paired.contributors]) {
    item.suppliedProofs = proveSuppliedBy(item, captured);
    const matches = evidenceTargets(item, rows, inventory, captured);
    if (!matches.length) { unmatched.push({ path: item.path, route: item.source.recordSet ?? item.source.source?.recordSet,
      id: item.source.recordId ?? item.source.source?.localId, rationale: item.rationale }); continue; }
    for (const match of matches) {
      const key = captured.api.compatibilityTargetKey(match.target);
      if (!byTarget.has(key)) byTarget.set(key, []);
      byTarget.get(key).push(item);
    }
  }
  return { byTarget, unmatched };
}
async function prepareReviewedPolicy(options, captured) {
  const profiles = (await read(options.root, 'docs/compiler-format-profiles.json')).value;
  const paired = await readPairedEvidence(resolve(options.evidence));
  const inventory = JSON.parse(await fs.readFile(join(resolve(options.evidence), 'source-parts-hash-inventory.json'), 'utf8'));
  captured.historicalInventory = inventory;
  captured.historicalContributors = paired.contributors.map(item => item.source);
  captured.profiles = profiles;
  const rows = sourceRows(captured).map(row => ({ ...row, source: canonicalSource(row, captured, profiles) }));
  const { byTarget, unmatched } = associatePairedEvidence(paired, rows, inventory, captured);
  const proof = join(options.root, '.pack-build/compiler-cleanup/c3/b');
  await fs.writeFile(join(proof, 'review-source-mapping.json'), serialized({ pairedCanonical: paired.records.length,
    contributors: paired.contributors.length, receivingTargets: byTarget.size, unmatched }));
  if (unmatched.length) throw Error('Unresolved reviewed source ownership: ' + unmatched.length + '; see review-source-mapping.json');
  const interpreted = interpretedRows((await read(options.root, directory + '/srd-interpreted.json')).value, profiles);
  const retained = retainedRows((await read(options.root, directory + '/retained-prepared.json')).value, profiles);
  const owners = await reviewedOwners(rows, byTarget, interpreted, retained, captured, profiles);
  return { schemaVersion: 1, driverSchemaVersion: 3, normalizationRulesVersion: 5, rulesVersion: profiles.rulesVersion,
    projectionVersion: 1, owners, worksheetRules: captured.worksheetRules, sheetTemplates: captured.sheetTemplates };
}
function uniqueEvidence(values) {
  return [...new Map(values.map(item => [item.path + ':' + item.reviewHash + ':' + item.evidenceHash, item])).values()];
}
async function contextGroup(target, sources, captured, profiles) {
  const { api, context, digest } = captured;
  const parts = new Map();
  for (const source of sources) {
    const actual = context.sourceReconstruction.sourceParts.get(api.sourcePartKey(source));
    if (!actual) throw Error('Missing reviewed canonical source alias');
    const selector = { ...relativeSelector(source, profiles), part: 'text' };
    const part = { source: selector, recipe: 'canonical', sha256: await api.canonicalSourceFingerprint(actual.text, digest) };
    const key = api.compatibilityJson(selector), previous = parts.get(key);
    if (previous && previous.sha256 !== part.sha256) throw Error('Conflicting coalesced reviewed source bodies');
    parts.set(key, part);
  }
  return { target, definitionSha256: await api.fingerprintSourceDefinition(context.sourceReconstruction, target, digest), parts: [...parts.values()] };
}
function bindingSelector(binding) {
  if (!binding.source) return;
  const { part: _, slice: __, ...selector } = binding.source;
  return selector;
}
function actualSourceTargets(rows, captured) {
  const result = new Map();
  for (const row of rows) {
    const key = captured.api.sourcePartKey(row.source);
    if (!result.has(key)) result.set(key, new Set());
    result.get(key).add(captured.api.compatibilityTargetKey(row.target));
  }
  return result;
}
function semanticSources(data) {
  const sources = (data.activationModes ?? []).map(mode => mode.source);
  sources.push(...(data.runtimeReminders ?? []));
  return sources;
}
function canonicalReference(source) {
  const collection = { classFeature: 'classFeatures', subclassFoundation: 'subclasses', subclassCard: 'cards' }[source.sourceKind];
  if (collection) return { collection, parentIds: [], localId: source.sourceId };
  if (source.sourceKind === 'classHopeFeature') return { collection: 'classes.hopeFeature', parentIds: [source.sourceId], localId: 'hopeFeature' };
  throw Error('Unknown operative semantic source reference');
}
function bindingTargets(binding, sourceTargets, captured) {
  const relative = bindingSelector(binding);
  if (!relative) return [];
  const cache = captured.bindingTargetsCache ??= new Map();
  const cacheKey = captured.api.compatibilityJson(relative);
  if (cache.has(cacheKey)) return cache.get(cacheKey);
  const keys = new Set();
  for (const selector of captured.api.bindRelativeSourceSelector(relative, captured.context)) {
    const targets = sourceTargets.get(captured.api.sourcePartKey(selector));
    if (!targets?.size) throw Error('Missing actual binding receiving owner');
    for (const key of targets) keys.add(key);
  }
  if (!keys.size) throw Error('Missing actual relative binding context');
  const result = [...keys]; cache.set(cacheKey, result);
  return result;
}
function supplierDependencies(raw, groups, sourceTargets, captured) {
  const keys = new Set();
  for (const binding of raw.sourceBindings) {
    for (const key of bindingTargets(binding, sourceTargets, captured)) keys.add(key);
  }
  for (const source of semanticSources(raw.data)) keys.add(captured.api.compatibilityTargetKey(canonicalReference(source)));
  return [...keys].map(key => {
    const group = groups.get(key);
    if (!group) throw Error('Missing actual operative dependency: ' + key);
    return group;
  });
}
function inlineChildren(group, groups, captured) {
  const definition = captured.api.compatibilityDefinition(captured.context.sourceReconstruction, group.target);
  const fields = ['features', 'questions', 'hopeFeature', 'backgroundQuestionPrompts', 'connectionQuestionPrompts',
    'options', 'sections', 'setupFields', 'levelUpOptions'];
  const values = fields.flatMap(field => Array.isArray(definition[field]) ? definition[field] : definition[field] ? [definition[field]] : []);
  return [...groups.values()].filter(candidate => candidate !== group && candidate.target.parentIds[0] === group.target.localId
    && candidate.target.collection.startsWith(group.target.collection + '.')).filter(candidate => {
    const actual = captured.api.compatibilityDefinition(captured.context.sourceReconstruction, candidate.target);
    return values.some(value => captured.api.compatibilityJson(value) === captured.api.compatibilityJson(actual));
  });
}
function reviewedCarrier(target, definition, evidence) {
  const leaf = ['cards', 'classFeatures', 'classes.hopeFeature', 'ancestries.features', 'communities.feature',
    'transformations.features', 'externalRulesSections.options.features'];
  if (leaf.includes(target.collection) && typeof definition.text === 'string' && definition.text.trim()) {
    return 'Exact paired review of complete canonical ' + target.collection + '.text mechanic carrier; source-specific rationale below explains its retained player/GM-managed behavior. No automatic contribution is inferred.';
  }
  if ((target.collection === 'weapons' || target.collection === 'armors') && definition.features?.length) {
    const reviewedFeatures = evidence.filter(item => item.source.recordSet === target.collection + '.features');
    if (reviewedFeatures.length < definition.features.length) throw Error('Incomplete individual equipment-clause review');
    return 'Each named equipment feature has its own paired source review; complete conditional/roll/recipient clauses remain in canonical features[].text, never promoted to unconditional effects.';
  }
  return;
}
function emptyReviewArray(value) { return Array.isArray(value) && value.length === 0; }
function clearedNegativeReview(item) {
  const review = item.reviewed;
  return review.status === 'no_interpreted_data' && review.candidateData === null && review.preservedInput == null
    && emptyReviewArray(review.candidateSourceBindings) && emptyReviewArray(review.issues)
    && emptyReviewArray(review.implementationRequirements) && Boolean(item.rationale.trim());
}
function adoptNegativeInterpretation(group, evidence) {
  const canonical = evidence.filter(item => item.reviewed !== undefined);
  if (!canonical.length) throw Error('Unresolved negative interpretation review: no canonical source decision');
  for (const item of canonical) if (!clearedNegativeReview(item)) {
    throw Error('Unresolved negative interpretation review: ' + reviewIdentity(item.reviewed));
  }
  return 'Adopted the accepted exact per-source negative interpretation/prose-preservation decision, after actual direct/parent/delegated supplier resolution and complete context proof; not a fresh semantic reading or an absence-of-metadata default.';
}
function preservedSupplier(item, captured, groups) {
  const preserved = item.reviewed?.preservedInput;
  if (!preserved) return;
  if (!['tools/pack_metadata/runtime-actions.json', 'tools/pack_metadata/advanced-forms.json'].includes(preserved.inputPath)) throw Error('Unresolved preserved supplier path');
  const matches = captured.originalRetained.owners.filter(owner => owner.target.localId === preserved.ownerRecordId
    && owner.sourceFingerprint === preserved.sourceFingerprint);
  if (matches.length !== 1) throw Error('Unresolved preserved supplier identity/fingerprint');
  const key = captured.api.compatibilityTargetKey(matches[0].target);
  if (!groups.has(key)) throw Error('Missing actual preserved receiving owner');
  return key;
}
function explicitDisposition(group, evidence, captured) {
  const definition = captured.api.compatibilityDefinition(captured.context.sourceReconstruction, group.target);
  const structural = ['traits', 'domains', 'subclasses', 'classes.backgroundQuestionPrompts', 'classes.connectionQuestionPrompts'];
  if (structural.includes(group.target.collection)) return { disposition: 'structural', proof: 'Existing grammar owns complete typed identity/relationship/prompt fields; no independent effect is inferred.' };
  if (['ancestries', 'communities', 'transformations'].includes(group.target.collection)) return { disposition: 'structural', proof: 'Typed source container; complete child definitions are embedded in this fingerprint, and each child receiving owner is independently reviewed.' };
  if ((group.target.collection === 'weapons' || group.target.collection === 'armors') && definition.features.length === 0) {
    return { disposition: 'structural', proof: 'Supported featureless numeric equipment grammar; no mechanic carrier or supplier, so structural identity remains generic.' };
  }
  const carrier = reviewedCarrier(group.target, definition, evidence);
  if (carrier) return { disposition: 'reviewed-manual', proof: adoptNegativeInterpretation(group, evidence) + ' ' + carrier };
  throw Error('Unresolved actual field/owner responsibility: ' + captured.api.compatibilityTargetKey(group.target));
}
function reviewedSourceGroups(rows, api) {
  const groups = new Map();
  for (const row of rows) {
    const key = api.compatibilityTargetKey(row.target);
    if (!groups.has(key)) groups.set(key, { target: row.target, sources: new Map() });
    groups.get(key).sources.set(api.sourcePartKey(row.source), row.source);
  }
  return groups;
}
async function hydrateReviewedGroups(groups, evidenceByTarget, raw, sourceTargets, captured, profiles) {
  const { api } = captured;
  for (const [key, group] of groups) {
    group.context = await contextGroup(group.target, [...group.sources.values()], captured, profiles);
    group.evidence = uniqueEvidence(evidenceByTarget.get(key) ?? []);
    if (!group.evidence.length) throw Error('No explicit reviewed disposition for receiving owner ' + key);
    group.suppliers = raw.filter(row => api.compatibilityTargetKey(row.value.target) === key);
    group.dependencies = new Set();
    for (const row of group.suppliers) for (const dependency of supplierDependencies(row.value, groups, sourceTargets, captured)) {
      if (dependency !== group) group.dependencies.add(api.compatibilityTargetKey(dependency.target));
    }
    const definition = api.compatibilityDefinition(captured.context.sourceReconstruction, group.target);
    if (definition.sourceLink) group.dependencies.add(api.compatibilityTargetKey(canonicalReference(definition.sourceLink)));
  }
}
function preservedDelegates(group, groups, captured, key) {
  const delegates = new Set();
  for (const item of group.evidence) {
    const supplier = preservedSupplier(item, captured, groups);
    if (supplier && supplier !== key) delegates.add(supplier);
  }
  return delegates;
}
function linkReviewedDelegates(groups, raw, captured) {
  const { api } = captured;
  for (const [key, group] of groups) {
    group.delegates = preservedDelegates(group, groups, captured, key);
    for (const row of raw) {
      const ownerKey = api.compatibilityTargetKey(row.value.target);
      if (ownerKey === key || !groups.has(ownerKey)) continue;
      if (row.bindingTargets.has(key) && ['classes.hopeFeature', 'classFeatures', 'cards', 'externalRulesSections.options.features'].includes(group.target.collection)) group.delegates.add(ownerKey);
    }
    group.contained = inlineChildren(group, groups, captured).map(child => api.compatibilityTargetKey(child.target));
  }
}
async function reviewedOwners(rows, evidenceByTarget, interpreted, retained, captured, profiles) {
  const { api, digest } = captured;
  const groups = reviewedSourceGroups(rows, api);
  const sourceTargets = actualSourceTargets(rows, captured);
  const raw = [['interpreted', interpreted], ['retained', retained]].flatMap(([kind, values]) => values.map(value => ({ kind, value,
    bindingTargets: new Set(value.sourceBindings.flatMap(binding => bindingTargets(binding, sourceTargets, captured))) })));
  await hydrateReviewedGroups(groups, evidenceByTarget, raw, sourceTargets, captured, profiles);
  linkReviewedDelegates(groups, raw, captured);
  const cache = new Map(), unresolved = [];
  async function policies(key, stack = new Set()) {
    if (cache.has(key)) return cache.get(key);
    if (stack.has(key)) throw Error('Cyclic reviewed supplier ownership: ' + key);
    const group = groups.get(key), next = new Set([...stack, key]);
    const suppliers = [];
    for (const row of group.suppliers) suppliers.push({ kind: row.kind, target: row.value.target,
      semanticSha256: await api.compatibilityHash(row.value, digest) });
    for (const delegated of group.delegates) suppliers.push({ kind: 'delegated', target: groups.get(delegated).target,
      semanticSha256: await api.compatibilityHash((await policies(delegated, next)).map(runtimeOwnerProjection), digest) });
    let decision;
    if (group.suppliers.length) decision = { disposition: 'supported', proof: 'Exact current semantic supplier rows and their actual source-bound dependency closure.' };
    else if (group.delegates.size) decision = { disposition: 'delegated', proof: 'Exact mechanical source binding delegates to the actual verified receiving-owner policy; no duplicate patch.' };
    else {
      try { decision = explicitDisposition(group, group.evidence, captured); }
      catch (error) { unresolved.push({ target: group.target, rationale: group.evidence.map(item => item.rationale), issue: error.message }); return []; }
    }
    const dependencyKeys = [...group.dependencies].filter(dependency => dependency !== key && !group.contained.includes(dependency));
    const dependencies = dependencyKeys.map(dependency => {
      if (!groups.has(dependency)) throw Error('Missing operative dependency owner: ' + dependency);
      return groups.get(dependency).context;
    });
    const rationale = decision.proof + ' ' + [...new Set(group.evidence.flatMap(item => [item.rationale, ...(item.association ? [item.association] : [])]))].join(' ');
    const evidence = { reviewRecordSha256: sha256(serialized(group.evidence.map(item => item.reviewHash).sort())),
      sourceEvidenceSha256: sha256(serialized(group.evidence.map(item => item.evidenceHash).sort())), rationale };
    const sources = new Map([...group.sources.values()].map(source => [api.compatibilityJson(relativeSelector(source, profiles)), source]));
    const result = [...sources.values()].map(source => ({ ...group.context, source: relativeSelector(source, profiles),
      disposition: decision.disposition, dependencies, suppliers, evidence }));
    cache.set(key, result);
    return result;
  }
  const owners = [];
  for (const key of [...groups.keys()].sort()) owners.push(...await policies(key));
  const draft = { status: unresolved.length ? 'classification incomplete; no publication' : 'classified; actual materialization still pending',
    owners, unresolved, containment: [...groups.values()].filter(group => group.contained.length).map(group => ({ target: group.target,
      containedTargets: group.contained.map(key => groups.get(key).target), proof: 'Full child objects occur unchanged in the complete premerge parent definition hash.' })) };
  const path = join(captured.root, '.pack-build/compiler-cleanup/c3/b/review-draft.json');
  draft.reviewDecisions = [...groups.values()].map(group => ({ target: group.target, sourceDecisions: group.evidence.map(item => ({
    suppliedProofs: item.suppliedProofs, representationProofs: item.representationProofs, review: item.reviewed, suppliedBy: item.source.suppliedBy, rationale: item.rationale,
    originalReviewSha256: item.reviewHash, originalEvidenceSha256: item.evidenceHash, association: item.association })) }));
  await fs.writeFile(path, serialized(draft));
  if (unresolved.length) throw Error('Unresolved reviewed disposition groups: ' + unresolved.length + '; ' + unresolved[0].issue + '; see review-draft.json');
  return owners;
}
async function verifyCapturedPolicy(options, catalog, profiles, captured) {
  const { api, digest, context } = captured;
  const interpreted = await api.createInterpretedMetadataMerger(profiles, { catalog, digest }).merge(context);
  const result = await api.createRetainedMetadataResolver(profiles, { catalog, digest }).resolve({ ...context, reconstruction: interpreted });
  await assertCapturedDefinitions(api, result, captured.legacyResult, digest);
  console.log('Verified compatibility materialization:', result.records.length, 'records; full legacy semantic equality; original retained inventory verified');
  return result;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCompilerCompatibilityPreparation(process.argv.slice(2)).catch(error => { console.error(error); process.exitCode = 1; });
}
