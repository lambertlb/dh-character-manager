import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { allAppTestFiles } from '../tests/suiteCatalog.mjs';
import {
  buildTestBundles,
  createNodeTestArguments,
  TEST_FILE_CONCURRENCY,
} from '../tests/testRunnerSupport.mjs';

const slowTestThresholdMs = Number.parseFloat(process.env.DHCM_SLOW_TEST_MS ?? '2000');
const longGapThresholdMs = Number.parseFloat(process.env.DHCM_LONG_TEST_GAP_MS ?? '2500');
const managerOperationThresholdMs = Number.parseFloat(process.env.DHCM_MANAGER_OPERATION_MS ?? '250');
const managerOperationCount = Number.parseInt(process.env.DHCM_MANAGER_OPERATION_COUNT ?? '100', 10);

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function runBuild() {
  const result = buildTestBundles({
    repositoryRoot,
    suiteName: 'timing-all',
    sourceFiles: allAppTestFiles,
  });
  if (result.status !== 0) {
    process.exit(result.status);
  }
  return result.bundleFiles;
}

function parseTestResultLine(line) {
  if (!line.endsWith('ms)')) {
    return null;
  }

  const match = /^.{1,2} (.+) \((\d+(?:\.\d+)?)ms\)$/u.exec(line.trim());
  if (!match) {
    return null;
  }

  return {
    name: match[1],
    durationMs: Number.parseFloat(match[2]),
  };
}

async function runTimedTests(bundleFiles) {
  const slowTests = [];
  const longGaps = [];
  let previousResultAt = null;
  let bufferedOutput = '';

  const child = spawn(
    process.execPath,
    createNodeTestArguments(bundleFiles),
    { cwd: repositoryRoot, stdio: ['ignore', 'pipe', 'inherit'] },
  );

  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    process.stdout.write(chunk);
    bufferedOutput += chunk;

    const lines = bufferedOutput.split(/\r?\n/);
    bufferedOutput = lines.pop() ?? '';

    for (const line of lines) {
      const result = parseTestResultLine(line);
      if (!result) {
        continue;
      }

      const now = performance.now();
      if (previousResultAt !== null) {
        const gapMs = now - previousResultAt;
        if (gapMs > longGapThresholdMs) {
          longGaps.push({
            before: result.name,
            gapMs,
          });
        }
      }
      previousResultAt = now;

      if (result.durationMs > slowTestThresholdMs) {
        slowTests.push(result);
      }
    }
  });

  const exitCode = await new Promise((resolve) => {
    child.on('close', (code) => resolve(code ?? 1));
  });

  return {
    exitCode,
    slowTests,
    longGaps,
  };
}

function printDiagnostics({ slowTests, longGaps }) {
  console.log('');
  console.log('Phase 12 timing thresholds:');
  console.log(`- Test-file concurrency: ${TEST_FILE_CONCURRENCY}`);
  console.log(`- Slow unit test: <= ${slowTestThresholdMs}ms per test`);
  console.log(`- Long inter-test gap: <= ${longGapThresholdMs}ms between completed tests`);
  console.log(`- Manager no-op operation benchmark: ${managerOperationCount} operations <= ${managerOperationThresholdMs}ms`);

  if (slowTests.length === 0) {
    console.log('- Slow tests: none above threshold');
  } else {
    console.log('- Slow tests above threshold:');
    for (const test of slowTests) {
      console.log(`  ${test.durationMs.toFixed(2)}ms ${test.name}`);
    }
  }

  if (longGaps.length === 0) {
    console.log('- Long inter-test gaps: none above threshold');
  } else {
    console.log('- Long inter-test gaps above threshold:');
    for (const gap of longGaps) {
      console.log(`  ${gap.gapMs.toFixed(2)}ms before ${gap.before}`);
    }
  }
}

const bundleFiles = runBuild();
const result = await runTimedTests(bundleFiles);
printDiagnostics(result);

if (result.exitCode !== 0 || result.slowTests.length > 0 || result.longGaps.length > 0) {
  process.exit(result.exitCode === 0 ? 1 : result.exitCode);
}
