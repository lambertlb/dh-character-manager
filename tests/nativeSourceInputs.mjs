import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readMaintainerSources, verifySourceInputs } from '../tools/source_inputs.mjs';

const envKey = 'DHCM_NATIVE_TEST_ROOT';
const consumers = new Set([
  'tests/integration/workflows/BuildCompletionVerification.test.ts',
  'tests/integration/workflows/CapacityEffectsVerification.test.ts',
  'tests/integration/workflows/SourceRecognition.test.ts',
  'tests/integration/workflows/CompositionPersistence.test.ts',
  'tests/integration/workflows/SourceCatalogProjection.test.ts',
  'tests/integration/workflows/CharacterSheetContract.test.ts',
  'tests/integration/workflows/CurrentWorkflows.test.ts',
  'tests/integration/workflows/ManagerBehavior.test.ts',
  'tests/integration/persistence/StateAndPersistence.test.ts',
  'tests/integration/workflows/CompilerBrowser.test.ts',
  'tests/integration/workflows/CompiledCandidate.test.ts',
  'tests/integration/workflows/RecordReconstruction.test.ts',
  'tests/integration/workflows/SourceNormalization.test.mjs',
  'tests/integration/workflows/PdfjsExtractor.test.ts',
  'tests/tooling/NativePack.test.mjs',
]);
export function offlineTestEnvironment(environment = process.env) {
  const result = { ...environment };
  delete result[envKey];
  return result;
}
export function nativeTestRoot() {
  const value = process.env[envKey];
  if (!value || !isAbsolute(value)) throw Error('Actual-source tests require a fresh run workspace; use npm run test:integration or npm run test:pack');
  return value;
}
export function nativeTestModelPath() {
  return join(nativeTestRoot(), '.pack-build/native-pack/model.json');
}
export function testPdfPath(legacyId) {
  const sources = readMaintainerSources(readFileSync('docs/srd-interpretation-manifest.json'));
  const source = sources.find(source => source.legacyId === legacyId);
  if (!source) throw Error('Unknown test source identity');
  return join(nativeTestRoot(), source.path);
}
/** Ordinary invocations always download fresh. An explicit root is only for nested owned-input tests. */
export async function prepareNativeTestRun(root, files, providedRoot) {
  if (!files.some(file => consumers.has(file))) return { env: offlineTestEnvironment(), async dispose() {} };
  const { acquireNativePackSources, ensureNativePackFixtures } = await import(pathToFileURL(join(root, 'tools/native_pack.mjs')).href);
  const owned = providedRoot === undefined;
  const workRoot = owned ? await mkdtemp(join(tmpdir(), 'dhcm-source-run-')) : await realpath(providedRoot);
  try {
    if (owned) await acquireNativePackSources({ root, workRoot });
    else {
      const sources = readMaintainerSources(readFileSync(join(root, 'docs/srd-interpretation-manifest.json')));
      if (!await verifySourceInputs(workRoot, sources)) throw Error('Nested test inputs are incomplete');
    }
    await ensureNativePackFixtures({ root, workRoot });
    return { env: { ...offlineTestEnvironment(), [envKey]: workRoot }, workRoot,
      async dispose() { if (owned) await rm(workRoot, { recursive: true, force: true }); } };
  } catch (error) { if (owned) await rm(workRoot, { recursive: true, force: true }); throw error; }
}
