# Daggerheart Content Licensing Compliance

This document records the project’s current compliance interpretation and
release gates for Daggerheart source material. It is an engineering/product
control, not legal advice. Before every public release, verify the current terms
at the official sources because Darrington Press may amend the license.

Authoritative sources reviewed on 2026-11-30:

- [Darrington Press Community Gaming License page](https://darringtonpress.com/license/)
- [Darrington Press Community Gaming License 2.0](https://darringtonpress.com/wp-content/uploads/2026/08/DPCGL_2.0_AUG_26_2026.pdf)
- [Official Daggerheart SRD page](https://www.daggerheart.com/srd/)

## Current project position

- The current default rules input is Daggerheart SRD 2.0. The source driver
  also records the two character sheet and guide PDFs used by the maintainer
  build. The [current driver](srd-interpretation-manifest.json) records the
  source URLs and versions. Public release requires the evidence listed below.
- End users fetch the source PDFs directly from the publisher. Current
  application builds recognize supported records through structure, scoped
  identities, and contextual fingerprints. Displayed rules and exported SRD
  Markdown come from the imported documents.
- Full publisher-model test fixtures and prose-bearing authoring originals are
  excluded from the proposed public source set. Unit tests use original
  synthetic text. Fresh-source regression checks use reviewed model/body
  hashes and counts. Review existing release artifacts and the proposed public
  source set separately before distribution.
- The [browser recognition contract](pack-compiler-architecture.md#browser-recognition-without-bundled-rules-prose)
  requires source prose to come from the imported documents. Verify this
  boundary in the exact release HTML and public source snapshot.
- The public release contains the application, compiler, compatibility
  metadata, and original App Help. The rules pack and SRD Markdown are
  generated locally from user-imported publisher PDFs.
- Making the project free does not make a public release private. A free GitHub,
  website, or broadly distributed tester release is still public Sharing.
- Private, noncommercial use among friends, family, or a personal gaming group
  is excluded from Sharing by the current DPCGL.

## Public Game Content boundary

The compiler and product may use only content identified by Darrington Press as
Public Game Content. Do not extract or distribute:

- core-rulebook text that is not included in the SRD
- official artwork, illustrations, graphics, maps, trade dress, or logos except
  where the license expressly requires or authorizes a supplied logo
- Critical Role storylines, characters, settings, or other published material
  not designated as Public Game Content
- Campaign Frame content beyond the specific uses allowed by the current
  license
- playtest material as release content unless separately permitted by the
  current license

App Help explains the application in original workflow wording. The separate
SRD export preserves imported rules Markdown. Keep the two sources of text
clear to the reader and do not introduce prohibited core-rulebook material.

## Help provenance and attribution

### Original application guide

`DH_APP_HELP.md` describes controls, saving, importing, and other app workflows.
Its credits identify the independent product, state non-endorsement, and link
readers to the official SRD and license. Game terms and interface labels do not
make this guide an official rules publication. Review its actual content and
presentation as part of the release checks below.

### Imported publisher reference

`DH_SRD_HELP.md` and any numbered companions contain the Markdown retained from
the user's successful PDF import. Preserve that document's source/version
information and publisher copyright and license passages in the download. The
Settings export passes through the retained Markdown bytes. It does not author
a new rules manual or generate a replacement legal notice. Verify the exported
content against the imported document, including its notices, before release.

### Future authored rules Help

A future combined or derivative rules manual would need a separately reviewed,
clearly discoverable attribution section in the document itself. The applicable
requirements include:

- the exact SRD name and version used
- the required copyright notice for the applicable Public Game Content
- attribution identifying Darrington Press as the creator of that material
- a link to the official SRD source
- a statement that the Public Game Content is used under the DPCGL and a link
  to the current license
- a modification statement explaining any summarizing, reorganization,
  transformation, or supplementation and whether previous modifications are known
- an independent/non-endorsed product statement
- the license version or review date used when producing the release

Such an authoring feature would require validated legal metadata and rejection
of incomplete attribution before publication. It is separate from the current
original app guide and source-preserving SRD download. Attribution shown only
in the application shell would not accompany a downloaded document.

Commercial distribution is outside current scope. Before monetization,
advertising-supported distribution, paid access, or commercial publication,
re-review the license and implement its additional logo, cover, and attribution
requirements.

## Daggerheart name and product presentation

`Daggerheart` is a protected Name Mark. It may be used descriptively in the
document, including explanations of Daggerheart rules, but the current DPCGL
restricts its use in work titles, chapter titles, and front-cover branding. It
also requires `Compatible` adjacent to the Name Mark in marketing and
descriptive compatibility text.

For a future authored rules Help document:

- use a neutral document title such as `Rules Reference and Character Manager
  Guide`
- name the two major sections `Rules Reference` and `Using the Character
  Manager`
- use an introductory compatibility statement such as `This independent guide
  is Daggerheart™ Compatible`, subject to final attribution review
- identify the game and SRD descriptively in body text only with the approved
  compatibility/attribution presentation; do not assume the Name Mark can be
  repeated as branding merely because the surrounding content discusses it
- use a neutral release filename such as `character-manager-help.md`
- do not use official branding, trade dress, or logos unless separately allowed
  or required

The accepted local product title is `DH Character Manager`. Its original guide
is titled `DH Character Manager Help` and retains the approved `DH_APP_HELP.md`
filename. The separately imported reference uses `DH_SRD_HELP.md` and numbered
companions. These implementation choices do not establish release permission.
The application, guide, repository presentation, and exported content remain
subject to the release review below.

## Required release evidence

Before a public tester or production release:

1. Re-read the current official DPCGL and SRD page and record the review date.
2. Confirm the selected SRD version remains Public Game Content.
3. Check the original App Help credits, preservation of publisher notices in
   imported SRD Markdown, and any applicable authored-Help attribution or
   modification disclosures separately.
4. Audit document, section, application, browser, repository, download, and
   generated-artifact names for Name Mark compliance.
5. Verify that the exact release HTML and public source snapshot exclude
   publisher PDFs, copied publisher rules prose, compiled rules packs, generated
   SRD Markdown, and private fixtures. Verify that rules and SRD Markdown come
   from the user's import.

Failure of any applicable release check blocks public distribution. It does not
block private development or private noncommercial personal-group testing.
