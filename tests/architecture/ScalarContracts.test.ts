import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const GENERATOR = join(ROOT, 'tools/generate_scalar_definitions.mjs');
const GENERATED = join(ROOT, 'src/app/scalars/scalarDefinitions.generated.ts');

function runGenerator(...arguments_: string[]) {
  return spawnSync(process.execPath, [GENERATOR, ...arguments_], {
    cwd: ROOT,
    encoding: 'utf8',
  });
}

test('scalar definition generator is deterministic and checked output cannot become stale', () => {
  const first = runGenerator('--check');
  const second = runGenerator('--check');

  assert.equal(first.status, 0, first.stderr || first.stdout);
  assert.equal(second.status, 0, second.stderr || second.stdout);
  assert.equal(readFileSync(GENERATED, 'utf8').includes('DO NOT EDIT'), true);

  const directory = mkdtempSync(join(tmpdir(), 'dhcm-stale-scalar-generator-'));
  const staleOutput = join(directory, 'scalarDefinitions.generated.ts');
  writeFileSync(staleOutput, '// stale generated artifact\n');

  try {
    const stale = runGenerator('--check', '--output', staleOutput);
    assert.notEqual(stale.status, 0);
    assert.match(stale.stderr || stale.stdout, /stale/i);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('scalar definition generator rejects duplicate and invalid shared definitions', () => {
  const directory = mkdtempSync(join(tmpdir(), 'dhcm-scalar-generator-'));
  const output = join(directory, 'generated.ts');
  const cases = [
    {
      name: 'duplicate',
      definitions: [
        { key: 'trait.agility', displayName: 'Agility', category: 'trait', definitionKind: 'singleton' },
        { key: 'trait.agility', displayName: 'Again', category: 'trait', definitionKind: 'singleton' },
      ],
      expected: /duplicate scalar definition key/i,
    },
    {
      name: 'invalid',
      definitions: [
        { key: 'Trait Agility', displayName: 'Agility', category: 'trait', definitionKind: 'singleton' },
      ],
      expected: /dotted lowercase canonical key/i,
    },
    {
      name: 'identifier-collision',
      definitions: [
        { key: 'trait.a_b', displayName: 'First', category: 'trait', definitionKind: 'singleton' },
        { key: 'trait_a.b', displayName: 'Second', category: 'trait', definitionKind: 'singleton' },
      ],
      expected: /duplicate generated identifier/i,
    },
  ];

  try {
    for (const fixture of cases) {
      const input = join(directory, `${fixture.name}.json`);
      writeFileSync(input, JSON.stringify({ definitions: fixture.definitions }));
      const result = runGenerator('--input', input, '--output', output);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr || result.stdout, fixture.expected);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('shared scalar contracts remove legacy catalogs and stat-specific read APIs', () => {
  const types = readFileSync(join(ROOT, 'src/app/types.ts'), 'utf8');

  assert.doesNotMatch(types, /export type DerivedDataTarget\b/);
  assert.doesNotMatch(types, /export type EnhancementAmount\b/);
  assert.doesNotMatch(types, /export interface EnhancementService\b/);
  assert.doesNotMatch(types, /export interface CharacterProfileBase\b/);
  assert.doesNotMatch(types, /export interface DerivedValueSnapshot\b/);
  assert.doesNotMatch(types, /\bgetBaseTraitValue\(/);
  assert.doesNotMatch(types, /\bgetContributionsForTarget\(/);
  assert.doesNotMatch(types, /\bgetContributionsForStat\(/);
  assert.doesNotMatch(types, /\bgetEffectiveValue\(/);
  assert.doesNotMatch(types, /\bgetDerivedValue\(/);
  assert.equal(existsSync(join(ROOT, 'src/app/enhancementAmounts.ts')), false);
});

test('generated registry survives production tree shaking without a runtime JSON dependency', () => {
  const directory = mkdtempSync(join(tmpdir(), 'dhcm-scalar-bundle-'));
  const entry = join(directory, 'entry.ts');
  const bundle = join(directory, 'bundle.mjs');
  writeFileSync(entry, `
    import { CHARACTER_SCALAR_DEFINITIONS } from '${GENERATED}';
    console.log(JSON.stringify(CHARACTER_SCALAR_DEFINITIONS.map((definition) => definition.key)));
  `);

  try {
    const build = spawnSync(
      './node_modules/.bin/esbuild',
      [entry, '--bundle', '--platform=browser', '--format=esm', '--tree-shaking=true', `--outfile=${bundle}`],
      { cwd: ROOT, encoding: 'utf8' },
    );
    assert.equal(build.status, 0, build.stderr || build.stdout);
    const source = readFileSync(bundle, 'utf8');
    assert.match(source, /trait\.agility/);
    assert.match(source, /experience\.modifier/);
    assert.doesNotMatch(source, /scalar-definitions\.json|\bfetch\s*\(/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('standalone HTML embeds the complete generated registry without a definition-file fetch', () => {
  const directory = mkdtempSync(join(ROOT, '.tmp-scalar-standalone-'));
  const output = join(directory, 'dist');
  writeFileSync(join(directory, 'index.html'), '<main id="app"></main><script type="module" src="/main.ts"></script>');
  writeFileSync(join(directory, 'main.ts'), `
    import { CHARACTER_SCALAR_DEFINITIONS } from '${GENERATED}';
    document.querySelector('#app').textContent = CHARACTER_SCALAR_DEFINITIONS
      .map((definition) => definition.key)
      .join(',');
  `);

  try {
    const build = spawnSync(
      './node_modules/.bin/vite',
      [
        'build',
        directory,
        '--config',
        join(ROOT, 'vite.config.ts'),
        '--mode',
        'singlefile',
        '--outDir',
        output,
        '--emptyOutDir',
      ],
      { cwd: ROOT, encoding: 'utf8' },
    );
    assert.equal(build.status, 0, build.stderr || build.stdout);
    const html = readFileSync(join(output, 'index.html'), 'utf8');
    assert.match(html, /trait\.agility/);
    assert.match(html, /resource\.max_armor_slots/);
    assert.match(html, /experience\.modifier/);
    assert.doesNotMatch(html, /scalar-definitions\.json/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
