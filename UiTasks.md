# Version 1 release checklist

Follow the [Project Guide](docs/project-guide.md) and the
[Licensing and Release Requirements](docs/licensing-compliance.md). Keep test
logs and temporary audit evidence out of source control.

## RC3B — Refactor the compiler to remove bundled publisher rules text

- [x] Refactor Martial Stance recognition first. Identify records by headings,
  field structure, short labels, and stable identities. Use contextual
  fingerprints where a mechanic depends on exact wording. Read display text
  from the imported PDFs. Follow the
  [browser recognition contract](docs/pack-compiler-architecture.md#browser-recognition-without-bundled-rules-prose).
- [x] Apply the verified approach to the rest of the compiler. Replace audited
  publisher prose used as recognition strings or identity keys, and remove
  quoted catalog evidence from the browser bundle.
- [x] Verify the pilot and the complete refactor against fresh publisher
  downloads. Compare the full canonical pack and independent replay to the
  reviewed baseline. Verify that changed operative wording, missing required
  fields, and ambiguous matches reject the import with useful context and
  preserve the previous usable pack.
- [x] Audit the exact single-file build and its inlined JavaScript and data for
  copied recognition passages and quoted evidence. Verify Settings import,
  with displayed rules and SRD Markdown coming from the imported documents.

## RC3C — Remove publisher material from public source fixtures

- [x] Inventory the full compiled rules fixture, test cases, and maintainer
  inputs for publisher prose, worksheet copies, and other material that
  belongs in the private working copy. Replace public unit-test fixtures
  with original, synthetic data that preserves the same coverage.
- [x] Preserve the full-pack regression checks using fresh verified publisher
  downloads in run-owned temporary storage. Keep reviewed hashes and counts
  as the regression baseline for the canonical model, source bodies, and
  independent replay. Verify that unit tests and coverage run offline and
  that actual-source tests never use a maintainer cache.

## RC3D — Adopt neutral public branding

- [x] Agree on a neutral app and repository name. Apply it consistently to
  the app and browser titles, public repository and package metadata, README,
  release filename, and help branding. Use Daggerheart only where needed for
  descriptive compatibility, source identification, or attribution. Verify
  that branding changes preserve existing character and source identities.

The app name is **DH Character Manager**, the package and planned public
repository slug is `dh-character-manager`, and the staged release filename
is `dh-character-manager.html`. The GitHub repository change belongs to RC4.

## RC3E — Keep help and instructions original

- [x] Review the bundled app guide and other public documentation for copied
  publisher prose. Describe app controls and workflows in original wording
  and link to the official rules where needed. Verify that publisher rules
  and SRD Markdown are generated locally from the official PDFs fetched by
  the user and that exported SRD help retains its source attribution.

## RC3F — Audit the proposed public file set

- [x] Inspect the exact candidate HTML and proposed clean-history source
  snapshot for copied prose, publisher PDFs or assets, bundled rule packs,
  and test or maintainer evidence. Inventory the game-specific selectors,
  fingerprints, mechanical data, and descriptive references that remain.
  Verify that import and SRD export happen locally and that the candidate can
  be built and tested without access to private fixtures.
- [x] Review the findings against the
  [release requirements](docs/licensing-compliance.md#required-release-evidence)
  for the audited release scope.

The audit used a clean source export that omitted the older tracked
`dist/daggerheart.html`. The rebuilt candidate contains the compiler, original
App Help, source URLs and identifiers, recognition selectors and fingerprints,
typed mechanical data, and software notices. The PDFs, full compiled rules
fixture, private authoring files, and generated SRD Markdown were outside the
candidate. The audit found two legacy advancement captions and six fallback
trait descriptions derived from publisher wording.

## RC3G — Remove remaining embedded rule wording

- [x] Replace exact advancement caption text in compiler recognition with
  structural checks or contextual fingerprints. Preserve imported caption
  display and rejection of unsupported wording where it affects automation.
- [x] Rewrite the six no-pack trait fallback descriptions in original wording.
  Preserve the trait names, IDs, and display of descriptions from imported rules.
- [x] Rebuild and re-audit the exact HTML and proposed public source set.
  Confirm full-pack equality and reassess the remaining distribution requirements.

The follow-up found none of the eight audited strings in the rebuilt HTML or
current source set. Fresh imports reproduce the reviewed pack. The proposed
release distributes the application and original App Help. Users generate
their rules pack and SRD Markdown locally. Compatibility metadata and stable
game-specific identifiers remain in the distribution.

## RC4 — Verify and publish the clean snapshot

- [x] After RC3B through RC3G are resolved, rebuild the standalone HTML from
  the final release source. Verify the content audit and software notices in
  that exact file and record the source commit and HTML SHA-256.
- [x] Prepare the final clean-history snapshot and verify it against the
  [release checklist](docs/licensing-compliance.md#required-release-evidence).
- [x] Obtain explicit authorization before replacing the GitHub repository or
  changing its visibility. Publish the verified snapshot under the agreed
  repository name.
- [x] Confirm the hosted HTML matches the verified build and finish the iPad
  import, reload, and export checks if they remain open.

The local `dh-character-manager.html` candidate was rebuilt from source commit
`9d13ad795de632a27fc8a531699ae0c19850df65`. Its SHA-256 is
`d3bc5f22659648205a8031889652550c533dc7987c2bec0623c4f1cf0a8fec0a`.
The exact-file content and software-notice audit passed. Browser checks covered
rules import, reload, and help export. All 23 pack tests passed.

Published the clean-history snapshot as `4c208a6` in the public
[dh-character-manager repository](https://github.com/lambertlb/dh-character-manager).
The [GitHub Pages build](https://lambertlb.github.io/dh-character-manager/dist/dh-character-manager.html)
matched the verified HTML byte for byte. The project owner confirmed that rules
import, persistence after reload, and SRD Help export worked on iPad.
