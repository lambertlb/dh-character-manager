# Rules Compiler Design

## Scope and ownership

The browser and Node.js pack tool share one TypeScript compiler. It converts source PDFs into a validated in-memory rules model. The application accepts only independently verified candidates and restores compatible saved models without fetching sources at startup. Runtime character state, resource spending, effect application, and player decisions belong to application owners, not to the compiler or its views.

This document is the compiler design authority. Application contracts and runtime state are described in [Application Design](app-ui-architecture.md#data-model) and [owner and interface boundaries](app-ui-architecture.md#owner-and-interface-boundaries). Development rules are in [Project Guide](project-guide.md#core-guidelines) and [coding notes](project-guide.md#project-coding-notes). Reviewed metadata authoring is in [SRD maintenance](srd-maintenance.md#enhancement-authoring-contract).

The compiler preserves source text, canonical IDs, references, order, and typed mechanics. Neither the old compiled model nor a list of known entity names is a runtime admission allowlist. A format match alone does not authorize unknown mechanics. Unsupported operative rules require review or an explicit table-managed disposition.

## High-level pipeline

1. Acquire each configured web document through the source-provider port.
2. Detect a supported format and normalize PDF content into compiler-friendly Markdown.
3. Reconstruct source records and sheet facts, retaining exact source parts and provenance.
4. Aggregate equivalent source contributions and associate guides and worksheets with canonical owners.
5. Validate compatibility and merge reviewed interpreted and retained semantic metadata using captured source bindings.
6. Assemble the complete canonical model and close all identity and reference relationships.
7. Independently replay fresh bound documents before application acceptance. Strictly decode compatible saved models on restore.

[Compiler contracts](../src/compiler/contracts/browser.ts), [pipeline](../src/compiler/runtime/packCompilationPipeline.ts), and [replay kernel](../src/compiler/runtime/compilationReplay.ts) define the public boundary. Replay has no acquisition dependency and uses the same reconstruction, association, metadata, and assembly owners. Cancellation propagates the original abort reason and cannot publish partial output.

## SRD interpretation manifest design

The reviewed [public source manifest](srd-interpretation-manifest.json) declares source definitions, parser regions, record routes, closed locator names, identity conventions, and source-copy selectors. [Driver types](../src/compiler/driver/SourceInterpretationDriver.ts) define its structure. [Format profiles](compiler-format-profiles.json) supply source-free recognition grammar for browser imports. Publisher release version, driver schema, normalized Markdown format, normalization rules, and metadata schema are distinct version axes.

Configuration supplies source URLs, exact headings, markers, table headers, routes, and ID conventions. Code owns extraction, reconstruction, continuation, association, deduplication, and validation. Reviewed metadata supplies interpreted mechanics. Do not turn the driver into an inventory of permitted features or use it to duplicate compiler algorithms.

### Maintainer inputs and fresh test acquisition

The maintainer manifest pins the official SRD, Core sheet package, and Hope & Fear sheet package URLs and SHA-256 values. `npm run prepare:sources` downloads them to ignored `.pack-build/source-pdfs/` for authoring. No publisher PDFs are tracked. [Source acquisition](../tools/source_inputs.mjs) checks identity, canonical HTTPS source URLs, redirects, PDF header, and pinned digest before publishing a complete input set. A failed or cancelled acquisition cleans its owned partial work and preserves the previous verified inputs. Path containment checks reject escapes through symlinks.

[Native tooling](../tools/native_pack.mjs) separates trusted program/catalog root from optional input/output `workRoot`. It verifies local authoring inputs before reuse. Actual-source integration and pack gates instead acquire a fresh official set into private per-run scratch and dispose it afterward. Nested tool tests copy only that run-owned set. No test depends on an existing maintainer source cache. Unit and coverage gates require no PDFs or network. Network and digest failures fail actual-source gates.

`npm run test:pack` checks full canonical-model equality, normalized body digests, and independent replay, then native/distribution behavior. `npm run build` verifies the corpus and stages one HTML release. `npm run normalize:srd:dev` writes authoring Markdown from verified local inputs. These developer artifacts are separate from application source-list settings and saved-model trust.

## Web source list and format detection

The [source configuration](#source-configuration-contract) defines source
selection, format detection, candidate acceptance, and saved-model trust.

### User workflow

- **Settings → Import rules** opens the saved source list. **Import sources**
  fetches every configured URL, then compiles and verifies the result.
  **Add**, **Edit**, and **Remove** change the web source list.
- Application launch uses a validated handoff with sender, origin, nonce, and
  lifecycle checks. A successful import activates automatically and closes the
  compiler window after committed success. Failed or cancelled imports
  preserve the last usable rules. If the browser leaves the window open after
  success, the app gives manual-close guidance.
- Direct launch provides developer inspection and test snapshot download.
  It checks source formats and compiles without activating app rules.
- Source list persistence stores web addresses. Publisher bytes and normalized
  Markdown remain transient. Recognition depends on supported document formats.
  Default source names and digests do not determine whether a user source is valid.

### Recognition, validation and failure

Detect each document's supported format from information obtained from its URL,
filename and content. Names containing terms such as SRD or character sheet are
clues; content must confirm the required structure and fields. No user-selected
format is required. Reject unsupported, ambiguous, malformed or inconsistent
documents rather than guessing, silently skipping sections, or accepting a name
alone. Format compatibility does not promise support for arbitrary new mechanics.

If any configured source fails, reject the entire attempted build. Conflicting
definitions across sources also reject the build, with the conflicting records
and sources identified. Do not silently prefer list order, last source wins, or
partial output. Equivalent complete semantic definitions unify; unequal definitions reject. There is no source-order override workflow.
Failure or cancellation preserves the last successful candidate, active pack,
matching in-memory Markdown and usable cached model.

Distinguish URL/configuration errors, download/network/browser cross-origin
failures, unsupported or ambiguous format, invalid content, and content conflicts.
Show the responsible source and actionable reason. A valid web address can still
be inaccessible to the browser; do not mislabel that as a parsing failure or add
a proxy service or local-PDF fallback without a new scope decision.

### Source configuration contract

[Browser contracts](../src/compiler/contracts/browser.ts) define the schema 1
`CompilerSourceConfiguration` and stable `CompilerWebSource` IDs. The session
owns Add, Edit, Remove, start, and cancellation. Editing retains an ID.
Re-adding a removed URL creates a new one. Record IDs remain independent of
source IDs, URLs, and source order.

Accept absolute HTTP or HTTPS URLs, with path and query preserved. Reject
credentials, fragments, duplicate canonical URLs, and unknown edit/remove IDs
before mutation. Apply the same rules to redirects. Fetch omits credentials
and observes the run's abort signal.

A missing storage key seeds editable defaults. A saved empty list stays empty
and cannot start a compile. Malformed or unknown-schema storage is recoverable
and remains intact until explicitly replaced. Unavailable storage permits
in-memory editing with a persistence warning. Store URLs and IDs separately
from the model cache. While compiling or awaiting acceptance, lock edits and
process an immutable selection. Reopening the editor reads current settings.

### Bound documents and aggregation

`CompilerSourceDocument` contains the configured source, observed final URL,
detected format, observed PDF digest, and normalized Markdown. Supported
profiles define source-free grammar. Normalization extracts each document
once, using bounded page and continuation geometry. Bound Markdown readers
verify the format, provenance header, and completeness against the current
binding. Filename and response naming hints help recognition. Content must
confirm the format. Observed URLs and digests record provenance.

Reconstruct local contributions before aggregating them. Each source supplies
supported records, typed facts, or sheet structure. Run whole-model
completeness, sheet association, and reference checks after aggregation.
Retain every contributor and meaningful child order. Equivalent complete
records unify. Unequal definitions reject with canonical target and source
context. Match references from multiple documents against canonical identities,
and require a rules contribution and all required facts for the included model.

### Mechanical compatibility

The tracked compatibility review and catalog in
[`tools/pack_metadata/`](../tools/pack_metadata/) record contextual
dispositions and semantic suppliers. Relative selectors carry format and
route/parent/part context. They resolve to the actual source during compilation.
Treat supported structural records, explicitly reviewed table-managed mechanics,
and interpreted, retained, or delegated supplier matches as distinct cases.
Previously unseen records may compile when their fields are fully structural.
Unknown operative mechanics and missing or ambiguous context reject.

Fingerprint operative source parts, the typed pre-enrichment definition
(including numeric fields), and relevant dependencies. Every coalesced origin
must qualify before selecting display bindings. Worksheet copy authorization
requires exact worksheet and class/feature context. The catalog holds reviewed
selectors, fingerprints, and semantic data. Preparation may read maintainer
captures. The ordinary freshness checks use tracked inputs. The checker
establishes policy consistency. Publisher authenticity is a separate concern.

Build selector, contributor, and supplier indexes per validation invocation.
Preserve every matched origin and its exact owner context. Fresh inputs must
be checked through the owning merge and retained-metadata paths, including
during independent replay.

### Browser recognition without bundled rules prose

The browser delivery contract requires publisher-authored rules prose displayed
by the app or exported as SRD Markdown to come from the user's imported PDFs.
The runtime parser and metadata may contain document structure, short
descriptive labels, stable identifiers, contextual fingerprints, and typed
mechanical data. A copied rule sentence cannot serve as a recognition constant,
an identity key, a fallback display value, or bundled review evidence.

Recognize document formats and select records by structure and scoped identity.
When a selected mechanic depends on exact wording, verify the normalized
operative source part using the existing contextual fingerprint approach.
Keep target, parent, and source-part context in the binding. A mismatch,
missing required field, or ambiguous match rejects the import with source and
record context before publishing any changes. This keeps support for new
documents that follow the accepted formats and preserves the previous usable
pack on failure.

Maintainer preparation can inspect source captures and quoted review evidence.
Emit only the closed runtime fields that the compiler and verifier consume.
Keep quoted evidence out of release inputs bundled for the browser. Inspect
the exact standalone HTML, including inlined scripts and data, for copied
recognition passages and quoted evidence. Verify full canonical pack equality
and independent replay from fresh publisher downloads and run the Settings
import workflow against that build. Audit public source fixtures separately.

Martial Stances recognition binds the reviewed `martial-stances` reference to an
exact contextual fingerprint of its whitespace-normalized imported text. Runtime
modifiers use scoped stance identities. Flow State additionally requires the
linked subclass upgrade card and its reviewed full-card fingerprint. Revised
wording in these reviewed records requires maintainer review before acceptance.
Other structurally valid references remain available as reference-only content.
These bindings use record identities, not PDF filenames or source IDs. Resource counters,
Patron Die progression, and the advancing Unstoppable Die use the same scoped
owner identity and exact full-source fingerprint policy. An operative change on
a reviewed owner fails instead of silently removing its automation.

Sentence-bearing reviewed identity keys are emitted as contextual `nameSha256`
values in the runtime format profiles. `nameMatch` preserves the existing
normalization mode: ordinary names compare case-insensitively with exact spacing,
while worksheet clauses compare case-sensitively after whitespace compaction.
Compatibility preparation checks these fingerprints against the private authoring
manifest before serializing the browser catalog. Canonical IDs remain unchanged.

The browser compatibility catalog contains only `reviewRecordSha256` and
`sourceEvidenceSha256` in each evidence object. Review rationale remains in the
maintainer review file. Runtime decoding rejects extra evidence fields.
Delegated supplier proofs hash the closed runtime owner projection, including
its provenance hashes, rather than maintainer rationale.

### Fresh acceptance and saved-model trust

`PackCompilationPipeline.compile` owns fetching and normalization. Its
`replay` port processes bound normalized documents through the same
reconstruction, aggregation, metadata, and assembly kernel. Both return
`PackCompilationResult { model, documents }`. Transport leaves candidate,
selection, and documents unknown until `CompilerCandidateVerifier` checks
the closed envelopes, exact selection membership, and content. Independent
replay derives a canonical model for comparison, with array order preserved.
The parent commits the derived typed result through `PackManager`.

The verifier's strict decoder checks the full model, references, and nested
variants for saved restore. Snapshot schema 2 records policy identity,
web or legacy origin, canonical model JSON, and a model checksum. Web origin
lists configured and observed URLs, formats, and PDF/Markdown digests. Legacy
origin records any genuinely available prior identity. The outer schema 2
cache contains the snapshot, summary, timestamp, and `importedFile: null`.
Policy identity comes from trusted compiler and compatible semantic inputs.
The checksum detects corruption. Schema 1 compiled caches migrate offline
through the same owning validation. Legacy file/cloud caches and malformed or
incompatible caches preserve stored bytes and characters and show **Import
rules** guidance. Startup does not fetch sources or reconcile against missing
rules.

Verify before persistence and check cancellation and generation immediately
before committing. After a successful storage write, record coherent state
before running observers. Before-commit failure preserves the previous pack,
cache, and matching references. A cancellation or observer fault after commit
cannot undo success. Accepting the same model can attach fresh references
without rewriting the model cache or reconciling characters.

### Reference lifetime and session handoff

`PackManager` keeps accepted SRD Markdown documents in memory with the active
model. Summary data contains document identities and display names. Settings
exports each available rules document as `DH_SRD_HELP.md` or a numbered
addition. Reload restores rules and clears the Markdown. Release intermediate
PDF, geometry, and sheet text promptly once verification is complete.

The application handoff validates window, request ID, nonce, and origin.
HTTP requests and saved-file requests use their respective origin and path
checks. Invalid application connections remain recovery errors. The session
owns automatic submission of the current run through the composed sender.
The view renders state and invokes commands. The schema 3 result carries
the immutable selection, candidate, documents, and a fresh run ID. Acknowledgment
identifies the run after the parent verifies, persists, and commits.
Duplicate results are idempotent, stale runs cannot publish, and a lost
acknowledgment reports unconfirmed. Denied closure after success displays
manual-close guidance. Direct compiler launch provides inspection and test
snapshot download.

Diagnostics carry stage and source provenance, including the canonical owner
and conflicting contributors where available. Report configuration, acquisition,
format, content, mechanics, verification, persistence, and connection failures
at their owning boundaries. A browser fetch failure can have either a network
or cross-origin cause. Source rows become **Read** after local parsing. Global
checks and application acceptance have separate progress.

## Delivery and separate compiler page

One HTML contains two independently loadable modes: the character application and `?mode=compiler`. Select mode before constructing character managers. Browser runtime bundles compiler code, reviewed metadata, driver/profiles, and the PDF.js worker. Source PDFs and normalized publisher text are acquired at runtime. No compiler server, runtime AI service, API key, or metadata download is required.

Settings opens compiler mode through the [launch coordinator](../src/compiler/browser/compilerLaunchCoordinator.ts). [Handoff protocol](../src/compiler/browser/compilerHandoffProtocol.ts), [result sender](../src/compiler/browser/compilerResultSender.ts), and [session owner](../src/compiler/runtime/compilerSession.ts) own connection, immutable run identity, result submission, acknowledgment, cancellation, and retry. Page heaps are separate: `postMessage` transports structured-cloneable model and bound documents, never owner instances, callbacks, character state, geometry, or parser indexes.

HTTP/HTTPS and direct saved-file launch have their own origin/path checks. File launch still fetches web sources and uses the validated same-file opener route. A blocked popup, cancelled import, closed compiler, failed verification, or failed storage write preserves usable prior rules. Application-launched Cancel follows the existing cancel handoff and closes the popup with manual-close fallback. Direct `?mode=compiler` launch retains its developer inspection and cancellation semantics without a Settings opener. Development and single-file builds use the same main application entry and output; there is no separate compiler HTML build.

## Planned in-memory SRD reference and download

`PackManager` owns exact normalized SRD Markdown alongside the accepted model, outside `PackModel` and character JSON. Capture it from the same normalization pass, including source content outside pack scope. Do not re-extract PDFs or reconstruct prose from the model. Only accepted matching documents replace references. Closing the compiler leaves the application's in-memory copy available.

Settings offers independent **Export App Help** and **Export SRD help** controls. App Help is bundled Markdown and works without rules. SRD help requires current in-memory references and saves unmodified Markdown as `DH_SRD_HELP.md`, then numbered files for additional documents using separate user gestures where needed. Reload restores the rules model but not source Markdown. Settings directs the player to reimport when a cached model has no references. No automatic filesystem retention, reference import, or LLM transmission is implied.

## Normalization and one traversal per consumer

### Normalized source contract

The [extraction and normalization ports](../src/compiler/normalization/types.ts) isolate PDF.js from reconstruction. The [PDF.js adapter](../src/compiler/normalization/pdfjsExtractor.ts) yields sequential one-based pages, including empty pages, without application-level page prefetching. [Normalization](../src/compiler/normalization/normalizeSource.ts) streams completed Markdown blocks. The bound browser port adds detected format and observed-document provenance. Neither port owns application storage or events.

Hash PDF bytes before giving them to an adapter that may transfer their buffer. Callers needing the bytes later arrange ownership explicitly. Extraction releases pages/documents in `finally`; normalization closes the upstream iterator on completion, error, or consumer cancellation. Backpressure flows through both iterators. The working layout set is the current page, pending paragraph/list/table-row state per active flow, and small heading/header context. Completed geometry must not accumulate. PDF bytes, library internals, compiler records, and intentional retained Markdown are separate memory costs.

### Markdown format 2 and normalization rules 5

Format version `2` defines serialization. Normalization rules version `5` defines reconstruction and reviewed text repairs. A reconstruction/repair change requires a rules-version review; a grammar change requires a format-version review. Neither version is the driver schema or publisher release version.

Reconstruction assigns geometrically contiguous inline runs to their leading column before sorting, preserving adjacent font fragments and damage dice. Real gutters and baseline changes terminate runs. Selected sheet bands and centered guide introductions use the reviewed driver cues. Neighboring prose remains outside tables, wrapped header labels are retained, headings inside cells do not terminate tables, and continuation yields to a new source section. Negative numeric signs remain source values, not list markers.

[Reviewed repairs](../src/compiler/normalization/repairs.ts) cover Unicode, glyph, whitespace, and exact source corrections. Private-use digit glyphs `U+E53F` and `U+E541`–`U+E549` represent 0–9, and `U+F0E0` represents an arrow. Preserve unknown glyphs and report ambiguity. Never substitute source-specific wording to conceal ordering defects.

Known source-fidelity limits remain explicit: an Aquatic Predator comma visible in print is absent from upstream extracted text. Outside the pack's equipment-table region, campaign appendix boundaries join `Primary Magic Weapons` to Firework Launcher and Feasts prose to Baking Tray Breastplate. Those boundary defects require correction/review before expanding structured parsing of that content. Retaining all words in exported Markdown does not certify their boundaries.

Use UTF-8, LF line endings, and a final newline. The document starts with a
source-ID title and these fixed-order metadata lines, followed by a blank line:

```markdown
# daggerheart-srd-2.0
> source: daggerheart-srd-2.0
> role: rules
> driver-rules: 2.0
> format: 2
> normalization: 5
> sha256: <SHA-256 of input PDF bytes>
```

The source ID/role and driver rules version come from the supplied driver. The
hash records input identity for development review; it does not introduce a
runtime network comparison. After the last content block, emit `> complete: <page-count>` on its own line. Empty pages count in that total. A failed or
abandoned stream has no completion line and is not a completed authoring artifact.
The writer publishes the development file only after successful completion.

The body uses only the following constructs. Fixed document-header/trailer metadata
uses reserved blockquotes; publisher quotations are ordinary escaped source text.
No raw HTML, code blocks, inline links, images, or decorative emphasis are emitted.

| Construct | Serialization and meaning |
| --- | --- |
| Heading | `##` through `######`, one space and source heading text. H2 is a major rules section or sheet class/external-section owner; H3 is a rules record/topic or sheet panel; H4 is a subsection/stage/tier; H5 is a named feature/entry; H6 is a further nested source heading. Missing intermediate levels are permitted. Preserve source spelling and labels, including a feature's colon. Do not manufacture feature headings from mechanics keywords. |
| Paragraph | One physical line per completed paragraph, then a blank line. Soft visual wraps become spaces. Preserve paragraph boundaries rather than joining all prose under a heading. |
| List item | `- ` or the source ordered number followed by `. `; continuation paragraphs are indented two spaces. Nested items gain two spaces per level. Preserve item boundaries, order, checklist wording, and nesting. A hyphen bullet requires following whitespace; a leading minus attached to a numeric value is source content. Checklist boxes are layout, not invented option semantics. |
| Simple table | Leading/trailing pipes; one header row, one `---` separator row, then one physical line per completed row. Original column labels and column order are retained. Only original source columns are emitted. Empty cells stay empty. |
| Rich panel | Source heading followed by source field labels, paragraphs, and lists. Use this for parallel tier/checklist panels and cells with meaningful paragraphs or nested lists; do not flatten them into a table or add HTML breaks. |
Heading paths supply parent context; physical page boundaries do not reset it.
Rows emit when complete rather than waiting for the entire table. Generated page
provenance blocks and columns are not part of format 2.

Escape literal source backslashes first, then Markdown punctuation with a
backslash: backticks, asterisks, underscores, brackets, angle brackets, pipes,
`#`, `>`, and a line-leading list marker/dot when it would become syntax.
A table delimiter is an unescaped pipe. Decode escapes once after identifying
block/cell boundaries. Literal source strings such as `@pages` or `pages:` have no special body meaning;
there is no reserved source column or page-reference block. Escaped publisher
quotations cannot impersonate fixed document metadata. Delimiter escapes do not alter source
values; the accepted repairs and soft-wrap spacing are the only prose changes.

Heading recognition uses the existing source markers, layout hierarchy, and
font evidence. Driver top-level headings establish rules regions. Source-named
features and panels use the levels above without assigning IDs. Ordinary source
headings outside pack scope are preserved by relative hierarchy; unclear
hierarchy remains a paragraph with source context and a development review finding,
not discarded content. A paragraph with an explicit `Name: body` remains valid
input to named-entry locators; splitting a source-named heading from its body
must preserve the same label and prose. Consumers accept both structural forms.

### Reconstruction, continuation, and page noise

The shared normalizer owns these rules. Consumers never recover columns from
spaces or infer PDF layout from Markdown. Existing driver marker/header fields
supply source cues; generic layout algorithms also preserve content outside
pack scope. If a
verified source needs a new cue, extend the generic driver vocabulary explicitly
before relying on it, rather than adding a hidden per-feature exception.

| Existing rule/evidence | Shared normalizer responsibility |
| --- | --- |
| Section discovery and named owner/feature markers | Maintain heading context; distinguish a real body heading from contents entries and repeated running headings. Use the first body role heading, excluding front matter by layout/context rather than deleting all later matching source text. |
| Two-column prose | Order each prose column top-to-bottom, left before right; a column boundary alone does not end a paragraph. On mixed prose/table pages, use page-local bands: full-width headings/prose and table boundaries separate the bands, and prose columns within each band remain independent. Keep parallel panels and neighboring table/prose regions separate rather than interleaving their lines. |
| Equipment/loot headers and column bounds | Match source column cues and reconstruct vertically wrapped labels, retaining their full source wording; assign positioned fragments to those cells. A neighboring prose column is outside the table, and cell labels such as `Tier 1:` do not start a document heading. Preserve tier, slot, table kind, and source caption as headings/context. Soft wraps append to their cell with one space. Emit a row once the next row/context boundary establishes completion. |
| Sheet association and tier grids | Preserve class/external-section labels and guide lead-in text. Read each tier panel as its own labeled block, in source column order, including fixed-benefit paragraphs and each checklist option. Both consumers use labels and text, never sheet x coordinates. |
| Page noise | Remove only identified running headers/footers and printed page-number furniture using position plus repeated/source-template evidence. Preserve unknown text. Record excluded furniture counts and empty pages in a compact authoring report, not a duplicate source document. |
| Text repairs | Apply the existing reviewed repairs before block reconstruction. Preserve unknown named glyph tokens and report ambiguity; do not introduce general word fusion or semantic corrections. |

Unique publisher, legal, and attribution notices remain source content. When
a notice repeats as page furniture, retain it once with source identity outside
the panel flow rather than mixing it into feature/option text or deleting every
occurrence. This introduces no pack field or interpreted mechanic.

A pending paragraph continues across a column/page only when the next body
fragment is in the same active prose flow and its indentation/style/boundary
cues identify continuation. A new heading, list marker, panel, table, or clear
paragraph gap closes it. Sentence punctuation alone is not a boundary rule.
Carry pending list-item paragraphs under the same rules. Emit the pending block
when a boundary is known and add every contributing page to its reference.

Keep one pending table row per active table flow and its column definition
across a page boundary.
A compatible repeated header is skipped, retaining context; column bounds are
re-established from that page's header or confirmed template alignment, rather
than blindly reusing absolute coordinates. Continuation fragments without a
new-row start append to the corresponding pending cells. A new-row start
closes the previous row. A changed tier/table/caption/section closes that table
and starts the new context. A partial first row whose remaining cells occur on
the next page can remain pending; it must become complete under the table's
structural row rules before emission. Do not silently drop fragments, invent
missing values, or use a known weapon/item name as the row discriminator.

At end of source, flush a structurally complete pending block/row. An incomplete
row or ambiguous flow reports source/page/context and rejects completed output
until reviewed; a source failure does not produce the completion marker. Layout reconstruction is structure, not mechanics interpretation.

### Forward reading and shared record lookup

A small block reader consumes lines/chunks in order, recognizes metadata,
headings, paragraphs, lists, table headers/rows, and decodes source text once.
It holds the current heading path and table definition. A table produces one
row event at a time, not a buffered whole-table object. A chunk may end mid-line;
the reader keeps only that partial line plus the current block. This reader is a compiler boundary, not an application manager.

Dispatch each block to applicable driver routes using source role, active
region, parent context, and marker/header predicates. `recordSets` array order
establishes route precedence/dependencies, not 44 independent document scans.
Register parent records as encountered and defer reference joins until the
relevant records exist. The closed locator equivalents are specified in
[locator execution order](#locator-execution-order).
`rulesLayout` is a compatibility source selector for rules table blocks in
this same Markdown, not a second input representation. A nested route receives
its parent's blocks; it does not reread the document.

AI uses the same source/heading/table/panel context and driver identities to
enumerate all in-scope records and analyze mechanics. Neither consumer uses an
old pack item list as an allowlist. Normalization emits no pack IDs. Both derive
scoped IDs from the driver's identity rules after structural enumeration.

During that traversal, the compiler captures the canonical source parts needed
by records and bindings (`name`, `text`, `description`, `label`, `prompt`,
`sourceText`). Index these by source ID, record-set key, ordered parent IDs, and
local ID or one-based source order. AI emits those same selectors in existing
`sourceBindings`; bindings do not depend on page references.
Resolve bindings against captured parts, not by reopening the PDF or scanning
Markdown per binding. This preserves the authoring schema and pack shapes.
Only required copied parts/records are retained by compilation; no extra full
Markdown copy or positioned-source index is required.

## Executable driver contract

### Locator execution order

The [Markdown format 2 contract](#markdown-format-2-and-normalization-rules-5)
defines the maintainer representation for shared record lookup. The bound
browser representation additionally verifies the profile and document provenance.

1. Normalize each PDF once with the shared page-stream owner. It reconstructs
   prose, tables, and sheet panels before releasing geometry, emitting one
   Markdown document/stream without generated page markers. Resolvers differ
   only in how bytes arrive. Preserve content outside driver pack scope too.
2. Read Markdown blocks once in source order. Exact body `topLevelHeadings`
   establish rules regions through the next recognized role heading. Contents
   and running headings are distinguished during normalization; a mention in
   prose does not start a region. `wholeDocument` makes all rules blocks
   available to its matching routes. `equipmentTables` starts at the standalone
   `PRIMARY WEAPON TABLES` heading and ends before `RUNNING AN ADVENTURE`.
3. Dispatch blocks to applicable `recordSets` by source, region, parent context,
   and locator markers/headers. Array order defines dependencies and precedence,
   **not separate full-source scans**. `rules` means rules-document blocks;
   `rulesLayout` selects table blocks in that same document, with their heading
   context; `sheets` means both sheet packages in source order; `rulesAndSheets`
   combines registered contributions from those streams. Nested routes consume
   their parent's blocks. Locator names select closed routines with existing
   marker/header arguments; unknown names are errors. Source-fact keys and
   `emits` destinations retain their existing meanings and canonical paths.
   `sheetAssociation` remains an intermediate association. For interpreted
   fields, capture the source span/parts and target association; reviewed AI
   metadata supplies the canonical value, rather than compiler prose analysis.
4. Assign shared scoped IDs as records are structurally enumerated. Retain
   required source parts keyed by source ID, record set, parent IDs, and local
   ID/source order for existing `sourceBindings`. Resolve later associations
   from these records/indexes without rereading Markdown. Aggregate duplicates
   only when complete semantic contributions agree; associate sheet guides and
   external sheets by canonical class/section ID. Apply source-bound structural
   defaults and reviewed metadata, then resolve references. Validation
   rejects ambiguous bindings, conflicting contributions, and changed accepted
   IDs. The compiler does not recreate AI-authored mechanics from prose patterns.

### Closed locator equivalents on Markdown

Locator names choose a finite set of routines. Unknown names reject. Source role, active region, heading path, parent record, table headers, and marker arguments determine routing. Locators return source spans/parts and order; they never require downstream PDF coordinates. `rulesLayout` means table blocks in the same normalized rules document, not a second representation. Historical `Page` locator names refer to associated sheet content, not retained page objects.

The optional `parser.sheetLayouts` supplies exact page-heading and ordered panel/tier cues to normalization. Layout selection requires a unique match. Missing complete groups retain ordinary reconstruction; partial, duplicate, reversed, overlapping, or ambiguous groups reject. Normalization owns panel boundaries and continuation, while consumers use labeled blocks. See [sheet layout](../src/compiler/normalization/sheetLayout.ts), [page layout](../src/compiler/normalization/pageLayout.ts), and [prose flow](../src/compiler/normalization/proseFlow.ts) for the coordinate tolerances and guards.

| Locator(s) | Markdown selector and boundary |
| --- | --- |
| `traitEntries`, `upperHeadingWithAccessSentence` | Source named heading/entry and associated body; trait labels and domain access sentences retain their source wording. Bound by the next peer heading/entry in the active region. |
| `upperHeadingBeforeDomainsLine`, `upperHeadingBeforePlayTheLine`, `upperHeadingBeforeAncestryFeatures`, `upperHeadingBeforeCommunityFeature`, `upperHeadingBeforeTransformationFeatures` | Uppercase owner heading followed by the route's existing `DOMAINS -`, play-the, or feature marker, within its parent/region. End at the next owner. Marker headings and `GRANTING TRANSFORMATIONS` are not owners. |
| `namedEntriesBetweenClassFeatureAndSubclassHeadings`, `capitalizedNameColon`, `capitalizedNameColonBeforeQuestions`, `namedFeatureWithinOption` | Source named feature headings retaining the colon, or capitalized `Name: body` paragraphs. Bound by the next feature/peer owner or route's questions/subclass marker. Preserve full body paragraphs/lists. |
| `stageFeatureHeadings`, `classHopeFeatureSpan` | Source stage/hope marker heading and named feature/body within the owning subclass/class; stop at next peer stage/marker/owner. |
| `bulletsAfterHeading`, `classQuestionBullets`, `stepHeadingBullets`, `startingInventoryNamedItems`, `characterStartingValueSentences` | Ordered paragraph/list blocks in the existing marker-bounded span. Reconstructed wraps are already joined; item punctuation and source order remain available. Universal starting values use explicit sentences, not inferred defaults. |
| `upperHeadingsBetweenMarkers`, `trailingReferencedUpperHeading` | Peer source headings within the bounded region, or trailing external-section heading associated through the source reference marker. Capture body until next peer boundary. |
| `levelMetadataUnderDomainHeading`, `cardBodyBlocks` | Domain heading establishes section context; each card’s explicit Level/domain/type metadata determines its domain association, including cards appearing after another domain heading because of source reading order. Resolve that declared domain to the extracted domain identity and reject unknown/conflicting declarations. Source card name, level/recall metadata, and subsequent ordered paragraphs/lists continue up to the next card. No card mechanics interpretation. |
| `weaponTableRows`, `wheelchairTableRows`, `armorTableRows`, `lootTableRows`, `namedEquipmentFeatureClauses` | Match the driver header cues against source labels, case-insensitively, including a retained wrapped prefix (`Thresholds` matches `Base Thresholds`, `Score` matches `Base Score`); use context headings (tier/slot/kind/caption); consume decoded cells row-by-row, including wrapped text. Child clauses split source `Name: body` text in the feature cell; source order remains their authoring key. All emitted columns belong to source content. |
| `asAClassGuidePage`, `classNameHeadingPage`, `referenceNameTokensPage` | Guide lead-in `As a/an <class>,`, exact class/external-section labels and reference tokens within source-labeled panels. Carry association into their child blocks; ambiguous association is a review finding. The historical `Page` names do not require positioned page objects. |
| `classItemsChoiceRows`, `guideSpellCarrierExamples`, `suggestedTraitAndLoadoutFields` | Existing source marker/field-label spans, source alternatives/examples and labeled equipment/trait values, inside class or associated guide context. Resolve equipment names against captured records. |
| `classSpecificTierRows`, `tierAndChecklistMarkers`, `tierChecklistOptionRows`, `tierFixedBenefitRows` | Separate labeled tier panels; read fixed-benefit paragraphs, checklist instruction, and each ordered option list item under its tier/class association. No x-coordinate or three-column reconstruction in either consumer. AI supplies option/benefit semantics. |
| `externalOptionHeadingOrRow`, `externalSubsectionHeading`, `externalSetupFieldLine`, `externalLevelUpChoiceRow` | Source tier/category/subsection/setup headings, labeled fields, and level-up lists within external-section context; preserve names, stat/attack text, and ordered features. Interpret subsystem values only in reviewed metadata. |

Additional bounded source cues:

| Locator(s) | Concrete span and boundary |
| --- | --- |
| `stepHeadingBullets`, `startingInventoryNamedItems` | In the rules document, find standalone `STEP 5` followed by `Choose Your Starting Equipment.`; end before `STEP 6`. Within the `Add the following items to the Inventory fields` bullets, retain the take list, potion either/or, class item selection, and spell-carrier condition. Split named starter items at list punctuation after reconstructing wrapped lines. Do not infer gold as an item: its canonical grant is the reviewed exception. |
| `characterStartingValueSentences` | Rules `STEP 4` through before `STEP 5`: extract the universal Stress/Hope starting sentences, associating them with every class. Class Evasion/HP values remain bound to each class/sheet field; no default class value is invented. |
| `classHopeFeatureSpan` | Inside each `CLASSES` owner block, match `<CLASS NAME>'S HOPE FEATURE`; capture the following named/body line(s) until `CLASS FEATURES` or next recognized class subsection. |
| `classQuestionBullets` | Inside each class block, match standalone `BACKGROUND QUESTIONS` or `CONNECTIONS`, skip their instructional lead-in, and take ordered `•` question bullets until the next class subsection/owner. Wrapped lines remain part of the same question. |
| `classItemsChoiceRows` | Inside each class block, match `CLASS ITEMS -`; split its alternatives at the source `or` delimiter while retaining a full item name and parent class. This supplies class item records and `classItemChoices` references. |
| `guideSpellCarrierExamples` | In an associated guide page, after `THEN DECIDE WHAT YOU CARRY` / `YOUR SPELLS IN:`, capture the following examples before `SUGGESTED TRAITS` or next guide heading; create the class-scoped spellcasting-focus item from that source, not from a fixed class-name list. |
| `suggestedTraitAndLoadoutFields` | In the same guide, read the `SUGGESTED TRAITS`, `SUGGESTED PRIMARY WEAPON`, `SUGGESTED SECONDARY WEAPON`, and armor lines until the next guide heading; resolve named equipment to canonical IDs. |
| `classSpecificTierRows` | On an associated class guide/sheet, index `TIER 2`, `TIER 3`, `TIER 4` advancement blocks and their option lines. Keep the source class, tier, text, and order. Join with a matching class feature rule (for example, Combo Die's source base); AI interprets base, die catalog, and canonical advancement options. No `Combo Die` name dispatch in the compiler. |
| `tierChecklistOptionRows`, `tierFixedBenefitRows` | In each sheet package's tier grid, read the separately normalized tier panels. Under each `Choose two options...` checklist, capture one option per aligned row; capture the fixed benefit paragraph above it separately. Join packages on tier and normalized row meaning, rejecting conflicting duplicates. IDs are local to tier. |
| `externalOptionHeadingOrRow`, `namedFeatureWithinOption` | Within an external section, read normalized tier/category headings and rows. `BEASTFORM OPTIONS` currently uses `TIER N`, uppercase creature-category headings, a following example/stat/attack line, and named `Feature:` clauses until the next category/tier. The closed pattern applies to matching future option catalogs; unmatched layouts are review findings. |
| `externalSubsectionHeading`, `externalSetupFieldLine`, `externalLevelUpChoiceRow` | Within an external section, detect `STEP <number>:` setup headings and their body, other uppercase subsection headings, and bullets under `LEVELING UP ...`. `RANGER COMPANION` is the present subsystem; preserve option order and source text, while AI supplies profile, stress, counter, choice, and benefit semantics. |
| `cardBodyBlocks` | Within an appendix domain-card body after its level/recall heading, split the ordered lead-in, paragraph, and bullet/list blocks until the next card heading. Keep prose intact; do not interpret mechanics in this structural step. |
| `namedEquipmentFeatureClauses` | Within a decoded Markdown weapon/armor table row (including joined continuation), separate one or more `Feature Name: body` clauses. Each child has parent row and source order; the canonical child has no ID, so the locator's ordinal is only an authoring key. |

Source parts use decoded canonical source values. Name assembly is route-specific, not a global title-case transform. Stage-card names join ordered feature names with ` & `; card text preserves subsequent feature headings and ordered bodies. Source bindings measure UTF-16 spans of the assembled part. Equipment parts bind the Name and Feature cells, including the distinct wheelchair-weapon route. Mixed Ancestry's numbered instructions and reviewed title/ID corrections remain explicit source-bound specializations in [class reconstruction](../src/compiler/reconstruction/classRecords.ts), [prose reconstruction](../src/compiler/reconstruction/proseRecords.ts), and [driver identity declarations](srd-interpretation-manifest.json). Changed or ambiguous source boundaries reject rather than borrowing another feature's text.

### Stable identities and references

`slug(name)` lowercases ASCII text, replaces each run outside `a-z0-9` with
one hyphen, and trims edge hyphens. The record set's named `idRule` then
applies the accepted prefix or composition. `nameSlug` uses the slug directly.
`parentNameSlug` is `<parent-id>-<feature-name-slug>`; `classNameSlug` resolves
a guide/sheet to an existing class ID. `parentQuestionPromptSlug` is
`<transformation-id>-question-<full-prompt-slug>`. `domainCard` is
`domain-<domain-slug>-<card-name-slug>`. `subclassStageCard` is
`subclass-<subclass-slug>-<stage>-<stage-feature-names-slug>`; deriving the
last part requires the stage-content parser. `tierNumber` uses the sheet tier
number. For `tierLocalOption`, authoring review chooses the accepted kind and
local ID, and records the complete decoded compact clause in the maintainer
`identity.reviewedIds` under `sharedAdvancement.options` and `Tier <N>`.
Runtime profiles carry the corresponding scoped fingerprint.
The compiler resolves that exact clause identity; it does not classify mechanics
from prose. Class-specific advancement
clauses use `classGuides.classAdvancement` with parent name
`<source class name> / Tier <N>` and the reviewed class-tier-label ID.
Unknown or ambiguous clauses require review; do not use ordinal, substring,
keyword or old-pack fallback. A named-label decoder may retain source label
text without creating a new owner or mechanic. `normalizedItemName` applies only to captured
starter-gear inventory names: remove one leading indefinite article `a` or `an`,
case-insensitively, for identity only, then apply the reviewed quantity/unit
normalization and slug rule. Preserve the original source display text and
binding span. Class items use `nameSlug`, retaining their source articles and
existing canonical IDs and inventory references. For example, `A list of names
with several marked off` remains `a-list-of-names-with-several-marked-off`.
Do not strip articles from arbitrary feature or loot-table names, or remove
`the`. `classSpellcastingFocus` uses the
associated class ID. No new exception may be inferred without review. ID
collision or multiple source matches fail
release validation rather than silently renaming a record.

Canonical joins use the target collection/path, ordered ancestor identities,
and local ID. The source ID is provenance, not part of the canonical join.
Shared advancement `trait-bonus` in tiers 2 and 3 are distinct targets even
though their local IDs repeat. External options, action options, and catalogs
likewise live under parent identities. A singleton without a canonical child
ID uses a stable parent+slot locator for authoring, then merges into that field
without adding a pack ID. `identity.rules` spells out class questions,
class-specific tier options, spellcasting-focus items, and source-order text
rows. Collisions or ambiguous parent matches block release review; there is
no global-ID fallback.

## Source Manifest And Multi-Document Authority

### Source configuration and aggregation

Each document reconstructs independently before aggregate resolution. Equivalent complete records unify by canonical collection, ancestor identity, and local ID. Unequal definitions reject with all contributor contexts. Source identity is provenance, not a canonical relationship key. Preserve every coalesced origin for compatibility qualification and source-copy authorization. Extensions can reference aggregate records only after all definitions are available.

### Typed 2026 sheet-fact boundary

The [sheet contracts](../src/compiler/contracts/sheets.ts) use normalized
source IDs, headings, and line spans. Sheet parsing produces typed sections
and fields. Association resolves each detected class or external section
against the rules aggregate and produces one canonical advancement projection.

- Class guides may supply their description, suggested traits, and suggested
  loadout. Suggested equipment resolves to canonical records. Repeated rules
  facts are consistency checks.
- Equivalent common tier advancement facts unify. Class-specific advancement
  rows remain associated with their class and tier. The Brawler Combo Die
  advancement comes from its Hope & Fear guide.
- The Brawler guide's Brawler's Strike suggestion resolves to its canonical
  conditional weapon before the loadout is emitted.
- The Martial Stances sheet checks the SRD-owned external section. The SRD
  record carries the stance IDs, names, tiers, and rules, and character choices
  reference those IDs.
- Missing or ambiguous associations, duplicate guide ownership, incompatible
  advancement facts, and unequal rules assertions fail with source provenance.
  Sheet matching uses canonical identities derived from sources.

Reviewed Beastform and Companion metadata is validated against emitted source
text. Sheet corrections and repeated statistics, such as the Warrior Longsword
suggestion, are checked against canonical records before emission.

## Canonical pack contract

[PackModel](../src/compiler/contracts/model.ts), [record contracts](../src/compiler/contracts/records.ts), and the [strict root decoder](../src/compiler/runtime/modelRootDecoder.ts) are the exact shape authority. Do not maintain a second illustrative JSON schema in documentation. The complete model contains `meta`, `advancement`, `traits`, `classes`, `classFeatures`, `subclasses`, `externalRulesSections`, `ancestries`, `communities`, `domains`, `cards`, `weapons`, `armors`, `conditions`, `items`, and `transformations`.

Canonical master collections define entities once. Relationships use stable IDs: classes reference domains, features, subclasses, suggested equipment, and item choices; cards reference domains or subclasses; external sections link to their actual class-feature/foundation/card source. No relationship depends on a display label. Child IDs are scoped by their owning collection/parent. Different collections may legitimately reuse an ID. No view or compiler stage may fabricate character-instance IDs in pack data.

### Top-level section responsibilities

| Collection | Responsibility |
| --- | --- |
| `meta` | Reviewed release identity, description, and application compatibility. |
| `advancement` | Shared tier benefits and bounded choices derived from repeated guides. |
| `traits`, `domains` | Canonical trait definitions and class/domain access relationships. |
| `classes`, `classFeatures`, `subclasses` | Source prose, starting values/inventory, class questions, Hope features, class/subclass relationships, selected Spellcast traits, and typed feature metadata. |
| `cards` | Domain-card and subclass-stage variants with explicit owner and source text. |
| `ancestries`, `communities`, `transformations` | Independent canonical feature groups, narrative prompts, and approved optional metadata. Transformation selection is not an ancestry, subclass, or alternate form. |
| `weapons`, `armors`, `items` | Canonical equipment facts and source-backed grants/effects. Damage uses structured terms; equipped state and quantities belong to characters. |
| `conditions` | Source-defined conditions and approved descriptive or mechanical data. Activation belongs to runtime owners. |
| `externalRulesSections` | Source-linked option catalogs, subsystem sheets, or rules references with full fallback text and approved typed structure. |

### Completeness and reference integrity

[Assembly](../src/compiler/assembly/packModelAssembler.ts), [completeness checks](../src/compiler/assembly/packModelCompleteness.ts), and [reference checks](../src/compiler/assembly/packModelReferences.ts) close the complete-model boundary. Requested routes must exactly match configured routes as a set. Finite release record counts are regression evidence, never runtime allowlists. Optional child routes may be empty. No deferred equipment or unresolved class/sheet ownership may survive assembly.

- Class/domain relationships reciprocate. Features, subclasses, stage cards, item choices, and equipment grants resolve to matching owners and kinds.
- Every class has its required guide/sheet association, complete starting fields, suggested loadout, and source-backed universal values. External sections have their required worksheet association.
- Subclass Spellcast resolves to an existing trait. No default trait is invented. Domain/subclass cards use the appropriate discriminant and foreign key.
- Shared advancement option IDs are tier-local. Catalogs, choices, options, and enhancements are owner-local. Effective action identities must not collide under the source identity that EffectsManager will use.
- External source links, activation-mode/reminder links, waiver links, composition tiers, setup roles, training sources, and local catalogs resolve within the appropriate owner/class context.
- Profile-scoped effects require their declared profile supplier. Missing applicability means primary, never all profiles.
- References never create entity definitions. Do not assemble later collections before their canonical dependencies exist or silently infer missing grants.

### Starting inventory and equipment

Starting inventory retains source-backed take lists, choices, quantities, gold outcomes, class-item restrictions, and conditional guidance. A spell-carrier requirement is guidance tied to its class/focus item, not an automatic grant or placeholder item. Suggested loadout resolves canonical weapon/armor IDs. Gold remains a grant rather than a fabricated item.

Brawler's Strike is canonical equipment supplied by a typed `no_active_weapons` grant, not a display-name exception. Attack traits use fixed/any/spellcast variants. Damage has structured per-Proficiency die terms and a fixed modifier. Class Combo Die advancement uses class `baseValues`, `valueCatalogs`, and existing `scalar_step` choices. Catalog labels provide die formatting. The compiler creates neither a Brawler-only advancement operation nor character-owned equipment state.

## Feature build metadata shape

The source record contracts and [application pack types](../src/app/types.ts) define the closed variants. Fields remain optional where the feature has no relevant behavior. Separate three purposes:

- `buildChoices[]`: durable build answers such as an element or chosen number.
- `enhancements[]`: typed numeric templates that become ordinary applied scalar contributions.
- `enhancementRequestTemplates[]`: choices whose target must be resolved by the owning runtime manager, such as a character-owned Experience.

A character-instance Experience scalar key is not authored in the pack. The Experiences owner resolves the selected record and creates its normal contribution. Runtime legality, derived values, resource state, event timing, migrations, and effect execution remain application responsibilities.

### Shared enhancement/modifier contract

Use canonical `target`, `operation`, and typed `amount`, preserving exact supporting `sourceText`. Shared scalar definitions come from [one language-neutral catalog](../shared/scalar-definitions.json), not a second handwritten compiler catalog. Compiler validation recognizes registered targets and kinds. Application owners define legal operations, base values, target eligibility, formatting, and execution.

Fixed amounts contain an integer. Dice templates contain positive count and a supported die size. Generic operations are add, subtract, and fixed-only set. Mixed fixed/dice expressions become distinct effects rather than opaque arithmetic. Unknown keys, unsupported variants, invalid ranges, and ambiguous timing/targets reject. Sustained dice templates resolve through the shared result-entry workflow into fixed applied contributions. Event-scoped rolls remain player-managed unless an explicitly approved typed contract exists.

### Activation-time scalar lookup templates

A validated lookup references a canonical scalar target and is resolved once from one pre-activation derived snapshot. Applied persisted contributions contain only fixed values. Lookups are not live formulas, arbitrary expressions, or permission to parse prose in views. Dynamic read policies explicitly approved for feature resources remain separate owner-backed contracts.

### Sustained runtime-action metadata

Actions carry stable source-scoped identity, activation label, authoritative text, exact selection count, options, expiration, and optional paired usage-limit/recharge policy. Option text is preserved even when its mechanics remain table-managed. `manual`, `scene`, `next_rest`, and `next_long_rest` expiration are distinct from usage recharge. A usage phrase never implies duration. Scene end is player signaled through **End Effect**; ordinary rest expiration remains owner managed.

Options reuse canonical enhancement templates and, when needed, a typed `singleton_scalar` target input. Required input and selected-target enhancements must agree. No fabricated enhancement identity may feed presentation and later reach the ledger. Preserve full composite action choices; a separately activatable supported option can be emitted independently only when the source and reviewed policy authorize that boundary.

The approved advancing-die variant is source-derived through [advancing-action extraction](../src/compiler/reconstruction/advancingActionDie.ts) and strictly decoded with the action schema. Admission requires the narrow one-option/no-ordinary-enhancement shape so advancing cannot discard unrelated option contributions. Runtime EffectsManager owns face, source-batched damage contribution, expiration, and recharge. Character saves may retain an optional face; missing old active faces reconcile to the initial face only when usable current rules establish eligibility. Physical reduction and condition immunity remain table-managed. See [runtime state contracts](app-ui-architecture.md#data-model).

### External rules sections

An external section links its full text to its actual class feature, subclass foundation, or card through `sourceLink`. It is one of `optionCatalog`, `subsystemSheet`, or `rulesReference`. Preserve unknown linked reference text without inventing an automation module. Supported operative structures still require compatibility review; a reference fallback must not silently bypass unsupported-mechanics rejection.

Option catalogs preserve tier, examples, advantages, attacks, scalar fields, and approved fixed/evolved/hybrid composition. Runtime mode data carries action label, activation methods/costs, capability restrictions, and source-linked reminders. Alternate forms act on the primary profile through their owner. A subsystem sheet may define an independently tracked companion profile, setup fields, rules sections, training choices, counters, attacks, and value catalogs. Do not infer a Companion module from an arbitrary rules reference.

Structured Martial Stances remain a rules-reference catalog with stable IDs, tier, exact text, and approved runtime policies. Setup and advancement store IDs. Flow State links to its actual source card. Eligibility and runtime Focus/stance behavior belong to existing application owners. A reference-only stance is not permission to invent scalar effects.

Compiler-owned `playResource` markers identify approved feature resources (Favor, Prayer Dice, Slayer Dice), including subclass-card ownership where applicable. Patron-die level policy is typed source-backed metadata. The application derives eligibility and capacity through the exact active feature/subclass and canonical scalar owners, not names or prose. Manual counters do not imply automatic rolling, gains, spending, or table outcomes.

### Profile-aware enhancements

Applicability distinguishes `primary`, `sourceProfile`, `profileKind`, and explicitly declared `all`. Omitted metadata means primary. Companion training may target its source profile, while a source clause granting Hope to the character explicitly targets primary. Beastform options modify primary and expose their attack/presentation data through the runtime-module owner. Never broaden profile scope because a feature was found inside a companion or form section.

## Feature metadata derivation strategy

Deterministic source reconstruction and reviewed semantic interpretation are separate. Compiler routines select reviewed mechanics through source roles, structural context, scoped record identities, and exact operative fingerprints. An identity or display name alone must not grant a mechanic. Interpreted fields are supplied through validated metadata and exact bindings; the compiler does not recreate AI decisions by scanning prose.

New structure requires review of source, owner, closed schema, compatibility, and actual consumers. Preserve authoritative prose. Unknown operative mechanics, ambiguous source relationships, changed fingerprints, or missing suppliers fail rather than creating guessed enhancements. Explicitly reviewed table-managed mechanics are a disposition, not a claim of automation.

Existing adopted mechanics remain supported. New general automatic-extraction scope is limited to clear self/owned-profile sustained scalar behavior with rest-governed lifecycle. This does not imply new automation for external targets, one-roll effects, situational triggers, permanent changes, or every numbered sentence. Individually approved resource and advancing-die contracts are bounded exceptions with their own owners, not a general scripting language. Elemental Dominion's cross-card mixed-mode behavior remains deferred.

## Compatibility metadata and source review

### AI authoring boundary

AI assistance is a maintainer authoring process. It proposes schema-bounded semantics from the same normalized source, shared identities, parent context, and captured parts used by deterministic reconstruction. It does not run during user import. Review and commit accepted runtime metadata. The HTML bundles the [closed runtime projection](#browser-recognition-without-bundled-rules-prose). Do not duplicate publisher prose in semantic inputs, fabricate source excerpts, or treat an AI confidence score as validation.

The [enhancement contract](srd-maintenance.md#enhancement-authoring-contract) and [reusable prompt](srd-maintenance.md#reusable-enhancement-authoring-prompt) define the authoring boundary. Maintenance must distinguish structural records, interpreted mechanics, retained suppliers, delegated mechanics, and explicitly accepted table-managed rules. Coverage counts and representative examples do not prove exhaustive mechanics support.

### Source bindings and fingerprints

Bindings address actual source parts by format, route, ordered parent context, local identity/order, and destination. Copied display data resolves exact decoded source parts or UTF-16 slices. No arbitrary property-path setter, substring search, per-binding PDF reopening, or invented fallback text is allowed. Canonical joins exclude transient source IDs while preserving contributor provenance. Each origin must qualify before its text can supply a merged owner.

Fingerprint source-operative parts, pre-enrichment typed values, relevant dependencies, and required worksheet/class context. Changed operative text or ambiguous binding invalidates the supplier. Contextual fingerprints and review prove compatibility with the accepted policy, not publisher authenticity. Runtime records that match structural grammar can be new; unseen operative rules still need an approved disposition.

### Retained metadata preparation and runtime resolution

[Retained contracts](../src/compiler/contracts/retained.ts) define semantic-only prepared metadata, trusted release inventory, source bindings, and finite fingerprint recipes. [Preparation](../src/compiler/retained/retainedMetadataPreparer.ts) requires reconstruction and proves current source displays, fingerprints, semantic payload, and owner relationships before publishing prepared metadata and inventory. Originals and review captures are maintainer evidence, not runtime dependencies.

The isolated/private `RetainedMetadataPreparer.check` accepts raw authoring bytes and compares both artifacts against its deterministic closed projection. It validates semantic leaves, binding tuples, provenance, owner inventory, and canonical serialization. Ordinary CLI `check:retained` instead verifies the public preparation receipt and closed artifact pair without opening private originals. It does not claim to verify current source slices without source. Full prepare and every runtime resolve perform that proof.

[Runtime resolution](../src/compiler/retained/retainedMetadataResolver.ts) validates the separately trusted inventory, exact requested owners, prepared closed variants, pin recipes, source/class relationships, and all bindings before applying a private clone. Reject embedded display leaves, unused bindings, invalid spans, wrong literal tuples, missing/extra owners, invalid canonical data, and collisions. Reuse canonical action/module/amount readers rather than a second mechanics grammar. Failure publishes no partial merge. Missing optional outcomes remain absent.

### Release identity and freshness

`prepare:retained`, `prepare:compatibility`, and `prepare:compiler` produce reviewed artifacts in dependency order. Raw authoring identities, action/form prose and detailed review output are private maintainer data. Explicit preparation requires a private input directory and independently reviewed input digest list. Public `preparation-receipts.json` binds the exact public preparation inputs and generated artifacts, records the private input hashes, and is itself bound by compiler authority. Ordinary checks open no private originals and never refresh receipts. See [tool invocations](../tools/README.md) for paths and stage order. Their `check:*` counterparts are source-free build prerequisites. Compatibility preparation verifies complete model materialization and source review. Compiler authority separates semantic policy identity from physical provenance. Trusted finite input graphs frame exact paths and bytes, include implementation/dependency inputs, exclude their own outputs, and reject stale artifacts. No recursive runtime scan, timestamp, machine path, or self-hash substitutes for this policy.

Paired preparation outputs are validated in memory and staged before publication. Ordinary write/rename failure restores prior bytes/existence and reports rollback failure with the original error. This is process-level compensation, not multi-file power-loss atomicity. Freshness checks reject inconsistent pairs. Native fixture generations likewise verify inputs and outputs before reuse and dispose only invocation-owned work.

### Maintenance responsibility and procedure

Review source/configuration changes before accepting new metadata. Refresh normalized captures from verified official bytes, compare source structure and identities, author only approved semantics, regenerate dependency-ordered metadata, and run source-free freshness plus fresh actual-source proof. Changes to layout, source clauses, shared scalar vocabulary, decoder, or dependency graph require the corresponding fidelity/compatibility review. Use [SRD maintenance](srd-maintenance.md) for the executable procedure and interpretation input locations.

## Source-free regression evidence

`tests/fixtures/compiler-model-baseline.json` pins the reviewed canonical model
encoding SHA-256, total record count, and collection counts. The hash-only source
body fixture pins normalized document bodies. Native verification compiles fresh
verified official PDFs, checks these receipts, and independently replays their
normalized documents through the production kernel. A mismatch fails before
publishing a replacement generation. It never reconstructs expected prose from
an old full-pack export.

Offline unit fixtures contain original synthetic text and only the typed facts
and identities their scenarios need. Real corpus projection and pinned-wording
checks run in fresh-source integration suites. Explicit source fixture loaders
read only the run-owned verified output. Inherited environment variables cannot
switch offline fixtures to a maintainer cache. The sheet owner accepts a trusted
per-instance reviewed-identity matcher collaborator for isolated owner tests.
Production composition uses the pinned default and retains closed profile
validation and independent replay admission.

## Deferred Transformation mechanics

Transformations are already canonical selectable/persisted feature groups with source text. This section preserves proposals, not approved executable contracts. No row authorizes new runtime fields, owners, automatic triggers, or mechanical completeness. Existing explicitly emitted generic metadata remains governed by its accepted contracts.

### Deferred feature inventory

| Compiled feature ID | Mechanical interpretation | Existing support and remaining design |
| --- | --- | --- |
| `demigod-gifted` | Add 1 to action, reaction, and damage rolls. | The current pack emits three fixed enhancements on the primary profile. The shared action, reaction, and damage targets preserve their distinct scopes. |
| `demigod-weight-of-divinity` | After a failed roll, choose to mark Stress or give the GM Fear. | Reviewed: player-managed rules text; no enhancement metadata, runtime action, or additional character state. Use existing manual Stress controls; the GM manages Fear. |
| `ghost-unfinished-business` | Record a purpose agreed with the GM; fulfillment ends the character's life. | This is a narrative agreement and player/GM decision. Preserve prose; decide whether an optional character note is useful. No automatic completion detection. |
| `ghost-ephemeral` | Physical resistance, double magic damage received, and an optional momentary passage through an object costing 2 Stress. | Scalar bonuses do not express incoming-damage rules. Define damage modifiers; reuse the resource owner for the cost. Passage has no sustained scalar effect and needs no form profile. |
| `reanimated-corpse` | HP recovery during a rest requires access to recently deceased remains. | Requires a rest-recovery eligibility decision confirmed by the player. It does not prohibit non-rest healing. Narrative explanation remains player supplied. |
| `reanimated-won-t-stay-dead` | A failed Risk It All may become a success by permanently marking one HP; use the Hope Die value for recovery. Permanently marking the last HP ends the character's life. | Requires explicit death-move handling and permanent HP marking semantics. Reducing maximum HP is not assumed equivalent. Reuse existing death/recovery behavior where applicable after checking its contracts. |
| `shapeshifter-change-shape` | During a rest, spend a downtime move to replace ancestry and describe the change. | Existing ancestry selection is a foundation, but runtime replacement and downtime accounting need design. Reconcile ancestry-owned effects through their existing owners. This does not create an alternate profile. |
| `shapeshifter-only-skin-deep` | Benefit from exactly one feature of the chosen ancestry; choose it on ancestry selection, or change it using a downtime move. | Requires feature eligibility/selection within the current ancestry. Do not enable all ancestry enhancements merely because an ancestry is selected. Mixed Ancestry interaction must be resolved from applicable source rules before implementing. |
| `vampire-fangs` | Choose a trait for each Melee attack; damage is one d6 per Proficiency, physical. | The structured attack/damage contract can represent the attack. Decide how a feature-provided attack is available alongside normal equipment without inventing a slot or replacing the equipped weapon. |
| `vampire-feed` | After successful Fangs against a creature that can bleed, optionally mark Stress and gain tokens equal to target HP marked, capped at 6. Spend one before an action roll for a d20 Fear Die. Lose one on a long rest. At zero tokens, action and reaction rolls have disadvantage. | Needs a feature-owned resource definition/state, conditional roll modifiers, and a one-roll Fear Die override. The player supplies target eligibility and HP marked. Initial token count is not stated; do not infer it. Reuse the established feature-resource owner where an explicitly approved extension is appropriate. |
| `werewolf-wolf-form` | After marking at least one HP, optionally mark Stress to activate. Each attack and damage roll gains 1d10. Rolling with Hope while active costs Stress. End on Rampage or any rest. | Existing runtime actions can track activation and next-rest expiration. They cannot fully represent these event-scoped dice modifiers or trigger consequences. Roll the bonus for each applicable roll; never store one activation-time d10 as a fixed sustained bonus. |
| `werewolf-howling-rampage` | Marking the last Stress while Wolf Form is active triggers tier d20 physical damage to all creatures within Very Close, then ends Wolf Form. | Needs a link to the active mode, a tier-scaled damage expression, and mode termination. The player resolves targets; no encounter ownership is assumed. Ordinary Stress adjustment must remain possible even if no roll workflow is open. |

### Reviewed direction: Gifted

Gifted emits permanent fixed additions of +1 to the registered singleton targets
`combat.action_roll`, `combat.reaction_roll`, and `combat.damage` on the primary
profile while the feature is selected. Action and reaction bases are zero.
A future roll consumer must count the action bonus once when an attack is also
an action roll. Roll automation and new display controls remain outside this
contract.

### Reviewed decision: Weight of Divinity

Keep this rule player-managed: the player marks Stress through the existing resource control or gives the GM Fear after recognizing a failed roll. No new runtime action, modifier, automatic failure detection, or state is required.

### Remaining design boundaries

Resolve roll categories/dice overrides, feature resource initialization/lifecycle, source-linked action/mode costs, ancestry-feature selection, incoming damage/recovery/death exceptions, and feature-provided attack availability individually. Reuse existing resource, Rest, Effects, enhancement, and ancestry owners where their contracts fit. Permanent HP marking is not assumed equivalent to reducing maximum HP. A form name does not imply an alternate profile. Narrative facts and target eligibility come from the player/GM.

Every proposed feature needs a reviewed disposition: structured mechanics, narrative only, or accepted player-managed guidance. Preserve source descriptions/questions and stable IDs. Do not invent a universal scripting/event engine or claim support merely because the text or an activation highlight is present.
