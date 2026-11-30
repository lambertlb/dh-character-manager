# Test Suite Organization

The current runner bundles each cataloged source file independently and runs
up to four files concurrently. This keeps `import.meta.url` fixture behavior
stable, isolates module state by file, and avoids serializing unrelated suites.

## Running suites

- `npm test` runs the active strict isolated-unit gate. Isolated units are
  promoted into this gate module-by-module as their refactor phases complete.
- `npm run test:integration` runs the composed manager and workflow suite. The runner
  prepares verified native fixtures when a selected source suite needs them.
- `npm run test:all` runs the active unit and integration suites together.
- `npm run test:module -- CharacterManager` runs the cataloged tests relevant
  to one production module. `npm run test:module -- --list` lists every module
  filter.
- `npm run test:coverage` runs every active refactored production module as a
  separate native V8 coverage process. Each module must independently reach at
  least 90% line, statement, and function coverage and 85% branch coverage;
  percentages are never merged across modules. The command replaces V8's
  repeated `all files` rows with one module-keyed report showing each target's
  production source, isolated test file, test count, metrics, and result.
- `npm run test:coverage:module -- CharacterManager` runs the same gate for one
  explicitly named active production module. Missing or unknown names fail and
  list the available coverage modules.
- `npm run test:suite -- category:architecture` runs one organized category.
  Available categories are `architecture`, `contract`, `distribution`,
  `integration`, and `unit`.
- `npm run test:pack` fetches the three publisher PDFs into temporary storage,
  verifies their pinned hashes, and checks the model, normalized body digests,
  independent replay, native tool, and distribution CLI.

Module filters are intentionally inclusive where legacy files exercise several
owners through composed application managers. This preserves the original
requirements while giving every current production manager, read model, and
view module a stable focused command. Later refactor phases may narrow those
inclusive mappings as tests move behind smaller public contracts.

## Pack and compiler checks

Native pack checks compile fresh publisher inputs with the production pipeline,
verify independent replay and the reviewed canonical-model digest and collection counts, and exercise the
native tool and single-file staging. Actual-source suites fetch verified inputs
into disposable storage. Isolated owner tests use original synthetic fixtures or public owner
fakes. Actual corpus workflows use explicit source loaders; shared offline
fixtures never select data based on an inherited source workspace. Workflow tests that activate fixture packs use the same verifier and
PackManager acceptance boundary as the app, with an injected replay owner where
source derivation is outside the test's scope.

Keep run logs and temporary audit evidence in ignored local output such as
`.pack-build/`. Keep reusable fixtures and test cases alongside their suites.

## Later refactor concerns

- `ManagerBehavior.test.ts`, `StateAndPersistence.test.ts`, and the manager
  files at legacy `unit/` paths intentionally retain
  broad composition helpers and concrete-manager setup. Their requirements are
  valid, but their setup is coupled to several concrete implementations and
  should become smaller public-interface or workflow fixtures as the owning
  modules are refactored.
- Architecture tests intentionally inspect source text and directory layout.
  They are coupled by design and should change only with an accepted boundary
  decision.
- Presentation suites retain the existing DOM and markup assertions. Subjective
  visual assertions should be reconsidered under the permanent-test guidance,
  but none were weakened or removed during this organizational phase.
