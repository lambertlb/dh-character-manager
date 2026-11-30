# Internal tools

Use Node.js and `npm ci` to install the repository's development dependencies.

- `npm run test:pack` freshly downloads the three pinned official PDFs into a private per-run scratch directory, compiles them through the production normalizer and pipeline, checks independent replay and the complete reviewed model, and runs the native tool and staging tests.
- `npm run prepare:sources` downloads and verifies the reviewed official PDFs into ignored `.pack-build/source-pdfs/` for local authoring. No publisher PDFs are tracked.
- `node tools/native_pack.mjs --prepare-fixtures` prepares the ignored fixture generation under `.pack-build/native-pack`. Its manifest checks current inputs and generated outputs before reusing the generation.
- `npm run validate:pack -- /path/to/model.json` runs the canonical strict decoder against an explicit model file.
- `npm run build` verifies the native corpus, builds the application, and publishes the local release as `dist/dh-character-manager.html`.
- `npm run normalize:srd:dev` writes source captures for metadata authoring.

Use `npm run dev` for the main application. Developer compiler inspection uses
the same app URL with `?mode=compiler`. `npm run build:app:single` builds the
single HTML under `.pack-build/app/index.html`, with both main and compiler
modes. Settings → Import rules opens that integrated compiler mode and accepts
successful results automatically. Direct query-mode launch remains available
without an application opener for inspection and test snapshots.

Unit and coverage suites require no PDFs or network. Actual-source integration and pack suites acquire a fresh verified source set once per run and remove their scratch directory afterward. They never read a pre-existing maintainer cache. Nested tool tests reuse only copies from that run-owned set. Network or digest failures fail the actual-source gate.

The native tool accepts `--work-root PATH` to separate input/output scratch from the trusted program root. The test runner’s explicit `--source-work-root PATH` is for nested tests with already acquired, verified run-owned inputs.

The existing driver supplies maintainer input locations. Compiler format profiles
and the reviewed compatibility catalog supply the production recognition and
interpretation policy. The expected fixture and body digests serve regression
tests.

Private authoring files are not distributed with this repository. Keep the
reviewed originals in a private directory with these relative paths:

- `docs/srd-interpretation-manifest.json` (the original authoring identities)
- `tools/pack_metadata/runtime-actions.json`
- `tools/pack_metadata/advanced-forms.json`

Supply an independently reviewed input receipt containing `sourceCommit` and
`files`, whose entries contain `path`, `sha256`, and byte count `bytes`. Verify
that list against the reviewed private originals. Do not create a new acceptance
baseline merely because current bytes changed.

Prepare retained data, compatibility, and compiler authority in order:

```sh
npm run prepare:retained -- --authoring-inputs /absolute/path/to/private-originals --reviewed-input-receipt /absolute/path/to/reviewed-inputs.json
npm run prepare:compatibility -- --review-evidence /absolute/path/to/reviewed-evidence --authoring-inputs /absolute/path/to/private-originals --reviewed-input-receipt /absolute/path/to/reviewed-inputs.json
npm run prepare:compiler
```

Retained preparation defaults captures to `.pack-build/normalized`; pass
`--captures` to select another reviewed capture directory. The compatibility
script has the same capture default. For alternate captures use the direct tool:

```sh
node tools/prepare_compiler_compatibility.mjs --prepare --captures /absolute/path/to/captures --review-evidence /absolute/path/to/reviewed-evidence --authoring-inputs /absolute/path/to/private-originals --reviewed-input-receipt /absolute/path/to/reviewed-inputs.json
```

Preparation verifies private input digests and performs source-backed validation.
The detailed generated review is saved under `generated/` in the private
originals directory. Public `preparation-receipts.json` records only input and
artifact hashes. It is bound by compiler authority. An incomplete preparation
sequence fails the public checks. No check command regenerates receipts.

Ordinary `check:retained`, `check:compatibility`, and `check:compiler` work from a
clean public checkout without private authoring files, source captures, or a PDF
cache. They verify the complete public input graphs, prepared artifact bytes,
and closed runtime policy. Native source verification additionally compares the
reviewed canonical-model SHA-256 and per-collection counts, normalized body
digests, and independent replay. No full publisher model fixture is committed.

See the [release maintenance prompt](../docs/srd-maintenance.md#release-maintenance)
for source changes and metadata review.
