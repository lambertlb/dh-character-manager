# DH Character Manager

DH Character Manager is a Daggerheart™ Compatible browser app for creating
characters, advancing them, and playing from a digital sheet.

## Get started

[Open DH Character Manager in your browser](https://lambertlb.github.io/dh-character-manager/dist/dh-character-manager.html).

On first use, go to **Settings → Import rules** to load the rules from the
official sources. Use **Export App Help** in Settings to save `DH_APP_HELP.md`.
Upload that file to your favorite AI assistant and ask it to guide you through
creating a character, leveling up, or using the sheet during play.

## What it does

- Guides character creation, including class, ancestry, community, equipment,
  and ability choices.
- Supports character editing and level advancement.
- Displays character information and tracks temporary effects during play.
- Imports and exports character files so players can keep their own copies.
- Keeps rules data separate from character data, using stable references rather
  than hardcoding individual game options into the interface.

## Local data and browser use

Character logic and storage run in the browser. The application requires no
account system or backend service. Character files provide portable saves,
while browser storage allows work to resume between sessions.

Open the release at `dist/dh-character-manager.html` in a browser or serve it with static
web hosting. Use **Import rules** to compile the Daggerheart SRD and character
sheet sources. The browser saves verified rules for later sessions.

For a local build, install dependencies with `npm ci` and run `npm run build`.
The first native build downloads the three official PDFs and verifies their pinned hashes before compiling the corpus and staging the single HTML file. Authoring PDFs live in ignored `.pack-build/source-pdfs/`; private authoring originals remain outside the public source set. Native regression checks use reviewed model/body hashes, collection counts, and fresh independent replay.

`npm test` and `npm run test:coverage` need no PDFs or network. `npm run test:integration` and `npm run test:pack` fetch a fresh verified source set for each run and remove its private scratch directory afterward. They require network access and never depend on a pre-existing source cache.

## Rebuild SRD metadata

Open this repository in an AI development agent such as Codex. Update the source
URLs in [the driver](docs/srd-interpretation-manifest.json) for a new release,
then enter:

```text
Follow the release maintenance prompt in docs/srd-maintenance.md to rebuild SRD metadata using the source locations in the driver. Save candidate metadata and review findings for approval.
```

The prompt directs the agent to normalize the PDFs and invoke the saved
metadata-authoring prompt. This is a development process; users need no AI
access. Accepted metadata is bundled into the single application HTML.

## Project documentation

- [Application architecture](docs/app-ui-architecture.md)
- [Rules compiler design](docs/pack-compiler-architecture.md)
- [SRD maintenance](docs/srd-maintenance.md)
- [Project guide and roadmap](docs/project-guide.md)
- [Licensing and release requirements](docs/licensing-compliance.md)
- [Player help](docs/DH_APP_HELP.md)

See [internal tools](tools/README.md) for build commands and [UiTasks.md](UiTasks.md)
for active work.

## Licensing

The repository ships the app, compiler, compatibility metadata, and original
App Help. Publisher PDFs, compiled rules packs, and generated SRD Markdown are
excluded from the repository. Your browser fetches the official PDFs when you
import rules and generates the rules pack and SRD Help locally.

The project's original code is available under the [MIT License](LICENSE).
Daggerheart rules and other publisher material remain subject to their
applicable terms. See [Licensing and Release Requirements](docs/licensing-compliance.md)
for the project's Daggerheart content and attribution requirements. The
[app entry point](index.html) contains the bundled software notices, which
are carried into the single-file build.
