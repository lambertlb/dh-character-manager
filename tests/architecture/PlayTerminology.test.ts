import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const APP_ROOT = join(ROOT, 'src', 'app');

function listTypeScriptFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? listTypeScriptFiles(path) : extname(path) === '.ts' ? [path] : [];
  });
}

test('public application terminology and source filenames use canonical play-domain names', () => {
  const files = listTypeScriptFiles(APP_ROOT).filter((path) => !path.endsWith('.generated.ts'));
  const runtimeFiles = files
    .map((path) => relative(APP_ROOT, path))
    .filter((path) => /runtime/iu.test(path));
  assert.deepEqual(runtimeFiles, [], `Application filenames must not use Runtime: ${runtimeFiles.join(', ')}`);

  const forbiddenExports = files.flatMap((path) => {
    const source = readFileSync(path, 'utf8');
    return Array.from(
      source.matchAll(
        /^export\s+(?:declare\s+)?(?:interface|type|class|const|function)\s+([A-Za-z0-9_]*runtime[A-Za-z0-9_]*)/gimu,
      ),
      (match) => `${relative(APP_ROOT, path)}:${match[1]}`,
    );
  });
  assert.deepEqual(
    forbiddenExports,
    [],
    `Public application identifiers must not use Runtime: ${forbiddenExports.join(', ')}`,
  );

  const publicContract = readFileSync(join(APP_ROOT, 'types.ts'), 'utf8');
  const allowedSchemaOrPersistenceIdentifiers = new Set([
    'runtime',
    'runtimeActions',
    'runtimeCapabilities',
    'runtimeMode',
    'runtimeModeKind',
    'runtimeReminders',
    'getSelectedSubsystemRuntimeActionSources',
  ]);
  const forbiddenPublicMethods = Array.from(
    publicContract.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\b/gu),
    (match) => match[1],
  ).filter((identifier) => (
    /runtime/iu.test(identifier) && !allowedSchemaOrPersistenceIdentifiers.has(identifier)
  ));
  assert.deepEqual(
    forbiddenPublicMethods,
    [],
    `Public application methods must not use Runtime: ${forbiddenPublicMethods.join(', ')}`,
  );

  const forbiddenConstructorOptions = files.flatMap((path) => {
    const source = readFileSync(path, 'utf8');
    return Array.from(source.matchAll(/^interface\s+[A-Za-z0-9_]+Options\s*\{([\s\S]*?)^\}/gmu))
      .flatMap((interfaceMatch) => Array.from(
        interfaceMatch[1].matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\b/gu),
        (identifierMatch) => `${relative(APP_ROOT, path)}:${identifierMatch[1]}`,
      ).filter((identifier) => (
        /runtime/iu.test(identifier)
        && !identifier.endsWith(':getSelectedSubsystemRuntimeActionSources')
      )));
  });
  assert.deepEqual(
    forbiddenConstructorOptions,
    [],
    `Constructor-facing option identifiers must not use Runtime: ${forbiddenConstructorOptions.join(', ')}`,
  );

  const allowedLiteralValues = [
    'runtime',
    'runtime-dice-result',
    'runtime-feature-action',
    'runtime-mode',
    'runtime-mode:alternateForm:attack',
    'runtime-profile.primary-class-setup',
    'runtime-profile.secondary-class-setup',
    'runtime-rest:completed',
  ] as const;
  assert.deepEqual([...allowedLiteralValues].sort(), allowedLiteralValues, 'Runtime literal allowlist stays explicit and sorted');
  const allowedLiterals = new Set<string>(allowedLiteralValues);
  const isStyleTokenLiteral = (value: string) => value
    .replace(/\$\{[^}]+\}/gu, 'value')
    .trim()
    .split(/\s+/u).every((token) => (
    token === 'is-selected' || token === 'value' || /^[a-z0-9]+(?:-[a-z0-9]+)+(?::[a-z0-9-]*)?$/u.test(token)
  ));
  const isApprovedCompilerImport = (path: string, line: string, value: string): boolean => (
    relative(APP_ROOT, path) === 'createAppManagers.ts'
    && (
      (/^\s*import\s+\{\s*createCompilerCandidateVerifier\s*\}\s+from\s+/u.test(line)
        && value === '../compiler/runtime/compilerCandidateVerifier')
      || (/^\s*import\s+\{\s*createPackCompilationPipeline\s*\}\s+from\s+/u.test(line)
        && value === '../compiler/runtime/packCompilationPipeline.ts')
    )
  );
  const forbiddenVisibleText = files.flatMap((path) => readFileSync(path, 'utf8').split('\n').flatMap((line, index) => (
    Array.from(line.matchAll(/(['"`])([^'"`]*\bruntime\b[^'"`]*)\1/giu), (match) => match[2])
      .filter((value) => (
        !value.includes('&&') && !allowedLiterals.has(value) && !isStyleTokenLiteral(value)
        && !isApprovedCompilerImport(path, line, value)
      ))
      .map(() => `${relative(APP_ROOT, path)}:${index + 1}`)
  )));
  assert.deepEqual(
    forbiddenVisibleText,
    [],
    `Human-readable application string literals must not use Runtime: ${forbiddenVisibleText.join(', ')}`,
  );
});

test('class-feature and equipment constructor options use their exact canonical owner terms', () => {
  const classFeatures = readFileSync(join(APP_ROOT, 'managers', 'ClassFeatureManager.ts'), 'utf8');
  const equipment = readFileSync(join(APP_ROOT, 'managers', 'EquipmentManager.ts'), 'utf8');

  assert.match(classFeatures, /resolveClassFeatureModules\?:/u);
  assert.doesNotMatch(classFeatures, /resolveRuntimeModules/u);
  assert.match(equipment, /resolveEquipmentPlayEquipLocks\?:/u);
  assert.doesNotMatch(equipment, /resolveRuntimeEquipLocks/u);
});

test('class and equipment views use canonical user-facing Sheet terminology', () => {
  const classView = readFileSync(join(APP_ROOT, 'views', 'classView.ts'), 'utf8');
  const equipmentView = readFileSync(join(APP_ROOT, 'views', 'equipmentView.ts'), 'utf8');

  assert.match(classView, /Class Feature Reference/u);
  assert.doesNotMatch(classView, /Class Runtime Reference/u);
  assert.match(equipmentView, /Summary \/ Sheet later/u);
  assert.doesNotMatch(equipmentView, /Summary \/ Runtime later/u);
});

test('equipment play action fields and reasons use canonical play terminology', () => {
  const publicContract = readFileSync(join(APP_ROOT, 'types.ts'), 'utf8');
  const equipment = readFileSync(join(APP_ROOT, 'managers', 'EquipmentManager.ts'), 'utf8');

  assert.match(publicContract, /playOnly: true/u);
  assert.doesNotMatch(publicContract, /runtimeOnly/u);
  assert.match(equipment, /using it during play/u);
  assert.doesNotMatch(equipment, /using it at runtime/u);
});
