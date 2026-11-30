import { nativeTestRoot } from '../../nativeSourceInputs.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();

test('development command uses pinned local PDF and shared normalizer artifact', () => {
  const directory = mkdtempSync(join(tmpdir(), 'dhcm-normalize-'));
  try {
    const source = JSON.parse(readFileSync(join(root, 'docs/srd-interpretation-manifest.json'), 'utf8'));
    source.sources = source.sources.filter((entry) => entry.role === 'characterSheets').slice(0, 1);
    const driver = join(directory, 'driver.json');
    writeFileSync(driver, JSON.stringify(source));
    const output = join(directory, 'normalized');
    const run = spawnSync(process.execPath, ['--experimental-strip-types', 'tools/normalize_srd_sources.mjs', '--driver', driver, '--source-root', nativeTestRoot(), '--out', output],
      { cwd: root, encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    const markdownPath = join(output, `${source.sources[0].id}.md`);
    const artifact = readFileSync(markdownPath, 'utf8');
    assert.match(artifact, /^# daggerheart-core-character-sheets-2026-08-25\n> source:/u);
    assert.match(artifact, /> format: 2\n> normalization: 5\n> sha256: [a-f0-9]{64}/u);
    assert.match(artifact, /> complete: 22\n$/u);
    assert.deepEqual(readdirSync(output).sort(), [`${source.sources[0].id}.md`, 'report.json']);
    const report = JSON.parse(readFileSync(join(output, 'report.json'), 'utf8'));
    assert.equal(report[0].pages, 22);
    assert.ok(report[0].outputBytes > 0 && report[0].maxChunkBytes > 0);
    const badPdf = join(directory, 'bad.pdf');
    writeFileSync(badPdf, 'not a PDF');
    source.sources[0].developmentPath = badPdf;
    writeFileSync(driver, JSON.stringify(source));
    const failed = spawnSync(process.execPath, ['--experimental-strip-types', 'tools/normalize_srd_sources.mjs',
      '--driver', driver, '--source-root', nativeTestRoot(), '--out', output], { cwd: root, encoding: 'utf8' });
    assert.notEqual(failed.status, 0);
    assert.equal(readFileSync(markdownPath, 'utf8'), artifact);
    assert.equal(existsSync(`${markdownPath}.partial`), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
