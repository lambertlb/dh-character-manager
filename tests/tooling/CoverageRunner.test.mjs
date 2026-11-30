import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { relative, resolve } from 'node:path';

import {
  formatCoverageReport,
  parseCoverageMetrics,
  stripNativeCoverageReport,
} from '../run-coverage.mjs';
import {
  activeIntegrationTestFiles,
  activeUnitTestFiles,
  coverageTargets,
  historicalTestFiles,
  productionModuleExclusions,
  testSuites,
} from '../suiteCatalog.mjs';

const ROOT = process.cwd();
const RUNNER = resolve(ROOT, 'tests/run-coverage.mjs');

function walkFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name);
    return entry.isDirectory() ? walkFiles(path) : [path];
  });
}

function repositoryPath(path) {
  return relative(ROOT, path).replaceAll('\\', '/');
}

function assertUnique(files, label) {
  assert.equal(new Set(files).size, files.length, `${label} must not register a file more than once`);
}

test('production module inventory has one coverage target or one narrowly documented exclusion', () => {
  const productionFiles = walkFiles(resolve(ROOT, 'src'))
    .map(repositoryPath)
    .filter((file) => file.endsWith('.ts'))
    .sort();
  const coveredFiles = Object.values(coverageTargets).flatMap((target) => target.sourceFiles).sort();
  const excludedFiles = Object.values(productionModuleExclusions).flat().sort();

  assertUnique(coveredFiles, 'coverage inventory');
  assertUnique(excludedFiles, 'production exclusions');
  assert.deepEqual([...coveredFiles, ...excludedFiles].sort(), productionFiles);
  assert.equal(coveredFiles.length, 125);
  assert.equal(excludedFiles.length, 16);
});

test('test discovery accounts for every test file exactly once and keeps historical evidence inactive', () => {
  const diskFiles = walkFiles(resolve(ROOT, 'tests'))
    .map(repositoryPath)
    .filter((file) => /\.test\.(?:ts|mjs)$/u.test(file))
    .sort();
  const activeFiles = [...activeUnitTestFiles, ...activeIntegrationTestFiles];
  const catalogFiles = [...activeFiles, ...historicalTestFiles];

  assertUnique(activeUnitTestFiles, 'unit discovery');
  assertUnique(activeIntegrationTestFiles, 'integration discovery');
  assertUnique(historicalTestFiles, 'historical inventory');
  assertUnique(catalogFiles, 'complete test inventory');
  assert.deepEqual([...catalogFiles].sort(), diskFiles);
  assert.deepEqual(testSuites['category:unit'], activeUnitTestFiles);
  assert.deepEqual(testSuites['category:integration'], activeIntegrationTestFiles);
  assert.ok(activeUnitTestFiles.length > 0, 'unit suite must not be empty');
  assert.ok(activeIntegrationTestFiles.length > 0, 'integration suite must not be empty');
  assert.equal(activeFiles.some((file) => historicalTestFiles.includes(file)), false);
});

test('active files contain runnable tests without skip, todo, or pending directives', () => {
  for (const file of [...activeUnitTestFiles, ...activeIntegrationTestFiles]) {
    const source = readFileSync(resolve(ROOT, file), 'utf8');
    assert.match(source, /\b(?:test|it)\s*\(/u, `${file} must contain at least one runnable test`);
    assert.doesNotMatch(source, /\b(?:test|it|describe)\.(?:skip|todo)\s*\(/u, `${file} must not skip tests`);
    assert.doesNotMatch(source, /\b(?:skip|todo)\s*:\s*true\b/u, `${file} must not mark tests pending`);
  }
});

test('every coverage target is reachable through its focused module filter and active unit discovery', () => {
  for (const [moduleName, target] of Object.entries(coverageTargets)) {
    assert.ok(testSuites[moduleName]?.length > 0, `${moduleName} must have a reachable module filter`);
    for (const testFile of target.testFiles) {
      assert.ok(activeUnitTestFiles.includes(testFile), `${testFile} must be in npm test`);
      const sharedCallerOwner = moduleName === 'module:InterpretedMetadataMerger'
        ? {
            'tests/unit/compiler/retainedMetadataResolver.test.ts': 'module:RetainedMetadataResolver',
            'tests/unit/compiler/sheetSourceReconstructor.test.ts': 'module:SheetSourceReconstructor',
          }[testFile]
        : undefined;
      const owningModule = sharedCallerOwner ?? moduleName;
      assert.ok(testSuites[owningModule].includes(testFile), `${testFile} must be reachable through ${owningModule}`);
    }
  }
});

test('active coverage catalog has one canonical target per production module', () => {
  assert.ok(coverageTargets['module:CharacterScalarKey']);
  assert.ok(coverageTargets['module:CharacterManager']);

  const sourceOwners = new Map();
  for (const [moduleName, target] of Object.entries(coverageTargets)) {
    assert.match(moduleName, /^module:[A-Za-z][A-Za-z0-9]*$/u);
    assert.ok(target.sourceFiles.length > 0, `${moduleName} should include production source files`);
    assert.ok(target.testFiles.length > 0, `${moduleName} should include isolated unit tests`);
    for (const sourceFile of target.sourceFiles) {
      assert.equal(sourceOwners.get(sourceFile), undefined, `${sourceFile} should have one coverage owner`);
      sourceOwners.set(sourceFile, moduleName);
    }
  }

  assert.ok(testSuites['module:ScalarContracts']);
  assert.ok(testSuites['module:scalarDefinitions']);
  assert.equal(coverageTargets['module:ScalarContracts'], undefined);
});

test('focused coverage mode requires one known module name', () => {
  const missing = spawnSync(process.execPath, [RUNNER, '--module'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /Missing coverage module name/);

  const unknown = spawnSync(process.execPath, [RUNNER, '--module', 'UnknownManager'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /Unknown coverage module: UnknownManager/);
  for (const moduleName of Object.keys(coverageTargets)) {
    assert.match(unknown.stderr, new RegExp(moduleName.replace(/^module:/u, ''), 'u'));
  }
});

test('coverage help lists both command forms and canonical modules', () => {
  const help = spawnSync(process.execPath, [RUNNER, '--help'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /npm run test:coverage\n/);
  assert.match(help.stdout, /npm run test:coverage:module -- <ModuleName>/);
  for (const moduleName of Object.keys(coverageTargets)) {
    assert.match(help.stdout, new RegExp(moduleName.replace(/^module:/u, ''), 'u'));
  }
});

test('coverage output replaces ambiguous native totals with one complete module report', () => {
  for (const prefix of ['ℹ', '#']) {
    const nativeOutput = [
      `${prefix} tests 3`,
      `${prefix} start of coverage report`,
      `${prefix} all files | 100.00 | 100.00 | 100.00 |`,
      `${prefix} end of coverage report`,
      'diagnostic after report',
      '',
    ].join('\n');
    assert.equal(
      stripNativeCoverageReport(nativeOutput),
      `${prefix} tests 3\ndiagnostic after report\n`,
    );
    assert.equal(parseCoverageMetrics(nativeOutput, ['src/app/scalars/CharacterScalarKey.ts']), null);

    const representedSourceOutput = nativeOutput.replace(
      `${prefix} all files | 100.00 | 100.00 | 100.00 |`,
      [
        `${prefix}    CharacterScalarKey.ts | 100.00 | 100.00 | 100.00 |`,
        `${prefix} all files | 100.00 | 100.00 | 100.00 |`,
      ].join('\n'),
    );
    assert.deepEqual(
      parseCoverageMetrics(representedSourceOutput, ['src/app/scalars/CharacterScalarKey.ts']),
      { lines: '100.00', statements: '100.00', branches: '100.00', functions: '100.00' },
    );
  }

  const report = formatCoverageReport([
    {
      moduleName: 'CharacterScalarKey',
      sourceFiles: ['src/app/scalars/CharacterScalarKey.ts'],
      testFiles: ['tests/unit/scalars/CharacterScalarKey.test.ts'],
      testCount: 3,
      metrics: { lines: '100.00', statements: '100.00', functions: '100.00', branches: '100.00' },
      passed: true,
    },
    {
      moduleName: 'CharacterManager',
      sourceFiles: ['src/app/managers/CharacterManager.ts'],
      testFiles: ['tests/unit/managers/CharacterManager.test.ts'],
      testCount: 24,
      metrics: { lines: '99.11', statements: '99.11', functions: '100.00', branches: '93.75' },
      passed: false,
    },
  ]);
  assert.match(report, /Active module coverage report/);
  assert.match(report, /CharacterScalarKey \| src\/app\/scalars\/CharacterScalarKey\.ts \| tests\/unit\/scalars\/CharacterScalarKey\.test\.ts \| 3 \| 100\.00%/);
  assert.match(report, /CharacterManager \| src\/app\/managers\/CharacterManager\.ts \| tests\/unit\/managers\/CharacterManager\.test\.ts \| 24 \| 99\.11%/);
  assert.match(report, /CharacterScalarKey.*PASS/);
  assert.match(report, /CharacterManager.*FAIL/);
  assert.match(report, /Overall coverage gate: FAIL \(1\/2 modules passed independently\)/);
  assert.doesNotMatch(report, /all files/u);
});

test('npm scripts distinguish the active gate from focused module coverage', () => {
  const packageJson = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));
  assert.equal(packageJson.scripts['test:coverage'], 'node tests/run-coverage.mjs --all');
  assert.equal(packageJson.scripts['test:coverage:module'], 'node tests/run-coverage.mjs --module');
});

test('offline unit and coverage environments discard inherited native workspace tokens without mutation', async () => {
  const { offlineTestEnvironment } = await import('../nativeSourceInputs.mjs');
  const inherited = { DHCM_NATIVE_TEST_ROOT: '/untrusted/previous-run', OTHER_TEST_SETTING: 'kept' };
  assert.deepEqual(offlineTestEnvironment(inherited), { OTHER_TEST_SETTING: 'kept' });
  assert.equal(inherited.DHCM_NATIVE_TEST_ROOT, '/untrusted/previous-run');
});
