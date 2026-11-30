import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

import { resolveSuiteName, testSuites } from './suiteCatalog.mjs';
import { prepareNativeTestRun } from './nativeSourceInputs.mjs';
import { buildTestBundles, createNodeTestArguments } from './testRunnerSupport.mjs';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const requestedName = process.argv[2] ?? 'all';

if (requestedName === '--list') {
  process.stdout.write(`${Object.keys(testSuites).sort().join('\n')}\n`);
  process.exit(0);
}

const suiteName = resolveSuiteName(requestedName);
if (!suiteName) {
  process.stderr.write(`Unknown test suite: ${requestedName}\nRun with --list to see available suites.\n`);
  process.exit(2);
}

const sourceFiles = testSuites[suiteName];
async function run() {
  const inputFlag = process.argv.indexOf('--source-work-root');
  const providedRoot = inputFlag < 0 ? undefined : process.argv[inputFlag + 1];
  if (inputFlag >= 0 && !providedRoot) throw Error('Missing owned source workspace');
  const inputs = await prepareNativeTestRun(repositoryRoot, sourceFiles, providedRoot);
  try {
    const buildResult = buildTestBundles({ repositoryRoot, suiteName, sourceFiles });
    if (buildResult.status !== 0) return buildResult.status;
    return spawnSync(process.execPath, createNodeTestArguments(buildResult.bundleFiles),
      { cwd: repositoryRoot, encoding: 'utf8', stdio: 'inherit', env: inputs.env }).status ?? 1;
  } finally { await inputs.dispose(); }
}
try { process.exitCode = await run(); }
catch (error) { console.error(error); process.exitCode = 1; }
