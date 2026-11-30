import { offlineTestEnvironment } from './nativeSourceInputs.mjs';
import { spawnSync } from 'node:child_process';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { coverageTargets } from './suiteCatalog.mjs';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const coverageModuleNames = Object.keys(coverageTargets).map((name) => name.replace(/^module:/u, ''));
const COVERAGE_TOTALS_PATTERN = /all files\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)/u;
const NATIVE_COVERAGE_REPORT_PATTERN = /[ℹ#] start of coverage report[\s\S]*?[ℹ#] end of coverage report\n?/gu;
const TEST_TOTAL_PATTERN = /^[ℹ#] tests\s+(\d+)\s*$/mu;
const DEFAULT_THRESHOLDS = Object.freeze({ lines: 90, functions: 90, branches: 85 });

export function stripNativeCoverageReport(output) {
  return output.replace(NATIVE_COVERAGE_REPORT_PATTERN, '');
}

export function parseCoverageMetrics(output, sourceFiles) {
  const reportStart = output.search(/[ℹ#] start of coverage report/u);
  const reportEnd = output.search(/[ℹ#] end of coverage report/u);
  if (reportStart < 0 || reportEnd < reportStart) {
    return null;
  }
  const report = output.slice(reportStart, reportEnd);
  const reportedNames = report
    .split(/\r?\n/u)
    .filter((line) => line.includes('|'))
    .map((line) => line.split('|', 1)[0].replace(/^[ℹ#]\s*/u, '').trim());
  const expectedNames = sourceFiles.map((file) => basename(file));
  const everySourceReported = expectedNames.every((expectedName) => (
    reportedNames.filter((reportedName) => reportedName === expectedName).length
      >= expectedNames.filter((name) => name === expectedName).length
  ));
  const totals = COVERAGE_TOTALS_PATTERN.exec(report);
  if (!everySourceReported || !totals) {
    return null;
  }
  return {
    lines: totals[1],
    statements: totals[1],
    branches: totals[2],
    functions: totals[3],
  };
}

function tableCell(value) {
  return String(value).replaceAll('|', '\\|');
}

function metricCell(metrics, metric) {
  return metrics ? `${metrics[metric]}%` : 'unavailable';
}

function thresholdCell(result) {
  const thresholds = result.thresholds ?? DEFAULT_THRESHOLDS;
  return `${thresholds.lines}/${thresholds.lines}/${thresholds.functions}/${thresholds.branches}`;
}

export function formatCoverageReport(results) {
  const rows = results.map((result) => [
    result.moduleName,
    result.sourceFiles.join(', '),
    result.testFiles.join(', '),
    result.testCount ?? 'unavailable',
    metricCell(result.metrics, 'lines'),
    metricCell(result.metrics, 'statements'),
    metricCell(result.metrics, 'functions'),
    metricCell(result.metrics, 'branches'),
    thresholdCell(result),
    result.passed ? 'PASS' : 'FAIL',
  ]);
  const lines = [
    '',
    'Active module coverage report',
    '| Target | Production source file(s) | Isolated unit test file(s) | Tests | Lines | Statements | Functions | Branches | Required L/S/F/B | Result |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |',
    ...rows.map((row) => `| ${row.map(tableCell).join(' | ')} |`),
  ];
  const passedCount = results.filter((result) => result.passed).length;
  const allPassed = passedCount === results.length;
  lines.push(
    '',
    `Overall coverage gate: ${allPassed ? 'PASS' : 'FAIL'} (${passedCount}/${results.length} modules passed independently)`,
    'Default thresholds per module: lines 90%, statements 90% (native V8 executable-line metric), functions 90%, branches 85%. Any approved target-specific threshold is shown in the table.',
  );
  return `${lines.join('\n')}\n`;
}

function failUsage(message) {
  process.stderr.write(`${message}\n`);
  process.stderr.write('Usage: node tests/run-coverage.mjs --all\n');
  process.stderr.write('   or: node tests/run-coverage.mjs --module <ModuleName>\n');
  process.stderr.write(`Available coverage modules: ${coverageModuleNames.join(', ')}\n`);
  process.exit(2);
}

function resolveCoverageTarget(moduleName) {
  const suiteName = `module:${moduleName}`;
  const target = coverageTargets[suiteName];
  if (!target) {
    failUsage(`Unknown coverage module: ${moduleName}`);
  }
  return { moduleName, suiteName, target };
}

function readRequestedTargets(arguments_) {
  const [mode, moduleName, ...extras] = arguments_;
  if (mode === '--help') {
    process.stdout.write('Usage: npm run test:coverage\n');
    process.stdout.write('   or: npm run test:coverage:module -- <ModuleName>\n');
    process.stdout.write(`Available coverage modules: ${coverageModuleNames.join(', ')}\n`);
    process.exit(0);
  }
  if (mode === '--all') {
    if (moduleName !== undefined) {
      failUsage('The all-active coverage gate does not accept a module name.');
    }
    return Object.keys(coverageTargets).map((suiteName) => ({
      moduleName: suiteName.replace(/^module:/u, ''),
      suiteName,
      target: coverageTargets[suiteName],
    }));
  }
  if (mode === '--module') {
    if (!moduleName) {
      failUsage('Missing coverage module name.');
    }
    if (extras.length > 0) {
      failUsage('Focused coverage accepts exactly one module name.');
    }
    return [resolveCoverageTarget(moduleName)];
  }
  failUsage(`Unknown coverage mode: ${mode ?? '(missing)'}`);
}

function runCoverageTarget({ moduleName, target }) {
  const thresholds = { ...DEFAULT_THRESHOLDS, ...target.thresholds };
  const coverageArguments = target.sourceFiles.flatMap((file) => [
    `--test-coverage-include=${resolve(repositoryRoot, file)}`,
  ]);
  const testResult = spawnSync(
    process.execPath,
    [
      '--experimental-test-coverage',
      `--experimental-loader=${resolve(repositoryRoot, 'tests/tsExtensionLoader.mjs')}`,
      `--test-coverage-lines=${thresholds.lines}`,
      `--test-coverage-functions=${thresholds.functions}`,
      `--test-coverage-branches=${thresholds.branches}`,
      ...coverageArguments,
      '--test',
      '--test-concurrency=1',
      ...target.testFiles.map((file) => resolve(repositoryRoot, file)),
    ],
    { cwd: repositoryRoot, encoding: 'utf8', env: offlineTestEnvironment() },
  );

  const stdout = testResult.stdout ?? '';
  process.stdout.write(`\nRunning coverage module: ${moduleName}\n`);
  process.stdout.write(stripNativeCoverageReport(stdout));
  process.stderr.write(testResult.stderr ?? '');

  const testTotal = TEST_TOTAL_PATTERN.exec(stdout);
  const metrics = parseCoverageMetrics(stdout, target.sourceFiles);
  const passed = testResult.status === 0 && metrics !== null;
  if (!metrics) {
    process.stderr.write(`Coverage totals were not reported for ${moduleName}.\n`);
  }
  return {
    moduleName,
    sourceFiles: target.sourceFiles,
    testFiles: target.testFiles,
    testCount: testTotal ? Number(testTotal[1]) : null,
    metrics,
    thresholds,
    passed,
  };
}

function main() {
  const targets = readRequestedTargets(process.argv.slice(2));
  const results = targets.map((target) => runCoverageTarget(target));
  process.stdout.write(formatCoverageReport(results));
  process.exitCode = results.every((result) => result.passed) ? 0 : 1;
}

if (
  basename(process.argv[1] ?? '') === 'run-coverage.mjs'
  && resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)
) {
  main();
}
