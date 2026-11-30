import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const project = process.cwd();
const tool = join(project, 'tools/stage_distribution.mjs');
const html = '<!doctype html><html><head><style>body{margin:0}</style></head><body><script>globalThis.app=true</script></body></html>';
const previous = {
  'daggerheart.html': 'previous release',
  'daggerheart-core.pack.json': '{"meta":{"id":"previous"}}',
  'assets/previous.js': 'previous asset',
};

function fixture(t, source?: string) {
  const root = mkdtempSync(join(tmpdir(), 'dhcm-distribution-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'dist', 'assets'), { recursive: true });
  for (const [path, bytes] of Object.entries(previous)) writeFileSync(join(root, 'dist', path), bytes);
  if (source !== undefined) {
    mkdirSync(join(root, '.pack-build', 'app'), { recursive: true });
    writeFileSync(join(root, '.pack-build', 'app', 'index.html'), source);
  }
  return root;
}

function stage(root: string, nodeOptions: readonly string[] = []) {
  return spawnSync(process.execPath, [...nodeOptions, tool, root], { cwd: project, encoding: 'utf8' });
}

function assertPriorRelease(root: string) {
  assert.deepEqual(readdirSync(join(root, 'dist')).sort(), ['assets', 'daggerheart-core.pack.json', 'daggerheart.html']);
  for (const [path, bytes] of Object.entries(previous)) assert.equal(readFileSync(join(root, 'dist', path), 'utf8'), bytes);
}

test('distribution stages only byte-identical single HTML and removes obsolete output', t => {
  const root = fixture(t, html);
  const result = stage(root);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readdirSync(join(root, 'dist')), ['dh-character-manager.html']);
  assert.equal(readFileSync(join(root, 'dist', 'dh-character-manager.html'), 'utf8'), html);
  assert.match(result.stdout, /release_artifact: dh-character-manager\.html/);
});

test('missing HTML reports the missing artifact and preserves all previous bytes', t => {
  const root = fixture(t);
  const result = stage(root);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Missing single-file app artifact/);
  assertPriorRelease(root);
});

for (const [name, source, diagnostic] of [
  ['fragment', '<style>body{margin:0}</style><script>globalThis.app=true</script>', /complete HTML document/i],
  ['truncated', html.replace('</body></html>', ''), /complete HTML document/i],
  ['missing inline CSS', html.replace('<style>body{margin:0}</style>', ''), /inline JavaScript and CSS/i],
  ['commented script', html.replace('<script>globalThis.app=true</script>', '<!--<script>globalThis.app=true</script>-->'), /inline JavaScript and CSS/i],
  ['unclosed script', html.replace('</body>', '<script src="./main.js"></body>'), /complete HTML document/i],
  ['external script', html.replace('<script>', '<script src="./main.js">'), /external JavaScript or CSS/i],
  ['external stylesheet', html.replace('</head>', '<link rel=stylesheet href=./main.css></head>'), /external JavaScript or CSS/i],
] as const) {
  test('distribution rejects ' + name + ' and preserves all previous bytes', t => {
    const root = fixture(t, source);
    const result = stage(root);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, diagnostic);
    assertPriorRelease(root);
  });
}

test('failed publication restores every previous release file', t => {
  const root = fixture(t, html);
  const fault = join(root, 'rename-fault.mjs');
  writeFileSync(fault, `import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { basename } from 'node:path';
const rename = fs.rename;
fs.rename = async (source, target) => {
  if (basename(source).startsWith('.dist.pending-') && basename(target) === 'dist') throw Error('publication test failure');
  return rename(source, target);
};
syncBuiltinESMExports();
`);
  const result = stage(root, ['--import', pathToFileURL(fault).href]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /publication test failure/);
  assertPriorRelease(root);
  assert.equal(readdirSync(root).some(name => name.startsWith('.dist.')), false);
});
