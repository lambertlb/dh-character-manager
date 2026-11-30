import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

export const TEST_FILE_CONCURRENCY = 4;

function safeFileStem(suiteName, file, index) {
  const suiteStem = suiteName.replaceAll(/[^A-Za-z0-9_-]/g, '-');
  const sourceStem = basename(file).replaceAll(/[^A-Za-z0-9_-]/g, '-');
  return `${suiteStem}-${String(index + 1).padStart(2, '0')}-${sourceStem}`;
}

export function buildTestBundles({ repositoryRoot, suiteName, sourceFiles }) {
  const temporaryDirectory = resolve(repositoryRoot, '.tmp-tests');
  mkdirSync(temporaryDirectory, { recursive: true });

  const entryFiles = sourceFiles.map((file, index) => {
    const entryFile = resolve(temporaryDirectory, `${safeFileStem(suiteName, file, index)}.test.ts`);
    writeFileSync(entryFile, `import ${JSON.stringify(resolve(repositoryRoot, file))};\n`);
    return entryFile;
  });

  const result = spawnSync(
    resolve(repositoryRoot, 'node_modules/.bin/esbuild'),
    [
      ...entryFiles,
      '--bundle',
      '--platform=node',
      '--format=esm',
      '--loader:.md=text',
      '--out-extension:.js=.mjs',
      `--outdir=${temporaryDirectory}`,
    ],
    { cwd: repositoryRoot, encoding: 'utf8', stdio: 'inherit' },
  );

  if (result.status !== 0) {
    return { status: result.status ?? 1, bundleFiles: [] };
  }

  return {
    status: 0,
    bundleFiles: entryFiles.map((entryFile) => entryFile.replace(/\.ts$/u, '.mjs')),
  };
}

export function createNodeTestArguments(bundleFiles) {
  return [
    '--test',
    `--test-concurrency=${TEST_FILE_CONCURRENCY}`,
    ...bundleFiles,
  ];
}
