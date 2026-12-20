<p align="center">
  <img src="resources/icon.png" alt="Avaroha" width="128" height="128">
</p>

<h1 align="center">Avaroha</h1>

<p align="center">
  Prepare, check, transcode, upload, and seed music releases for RED, OPS, and DesiGaane.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-24-339933?logo=node.js&logoColor=white">
  <img src="https://img.shields.io/badge/Bun-runtime-000000?logo=bun&logoColor=white">
  <img src="https://img.shields.io/badge/macOS-supported-000000?logo=apple&logoColor=white">
  <img src="https://img.shields.io/badge/Windows-supported-0078D4?logo=windows&logoColor=white">
  <img src="https://img.shields.io/badge/Linux-supported-FCC624?logo=linux&logoColor=black">
</p>

Avaroha prepares music releases for **RED**, **OPS**, and **DesiGaane**. It guides each release through file checks, spectrals, metadata, tags, transcodes, upload, and seeding.

> **Avaroha** is built on [Gravlax](https://github.com/gravlax7/gravlax) by gravlax7 (MIT) and follows its changes.
>
> It adds **DesiGaane (DG)** as a third tracker, a **Crosspost** mode for reposting a release between RED, OPS, and DG (inspired by [RedCurry](https://gitlab.com/_mclovin/redcurry/)), the Apple Music, Tidal, and Qobuz metadata providers, CD scans, and provider and bit-depth tokens for folder names.
>
> Credit for the application belongs to the Gravlax project. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

## Quick Start

1. Download and open Avaroha from the [latest release](https://github.com/viseriondragon/avaroha/releases/latest).
2. Install the required command-line tools listed below. Put them on your `PATH`, or set their paths in **Settings → Tools**.
3. Open **Settings** and configure your folders, at least one tracker, and an image host. Use the **Test** buttons to check each connection.
4. Open **Healthchecks** and fix any items marked as missing or failing.
5. Choose a release folder from the start screen and work through the seven steps.

### Upgrading from Avaroha 1.x

Install 2.x over 1.x. Your settings and unfinished uploads are kept. On the first start, Avaroha saves a copy of your old settings as `config.pre-v2.json` next to `config.json`.

The smoked-salmon settings importer has been removed.

## Supported Services

| Type                   | Supported services |
| ---------------------- | ------------------ |
| **Trackers**           | Redacted (RED), Orpheus (OPS), DesiGaane (DG) |
| **Image hosts**        | Ra (thesungod), ImgBB, Catbox, PTScreens, Redacted Image Host |
| **Metadata providers** | MusicBrainz, Deezer, Bandcamp, Discogs, Apple Music, Tidal, Qobuz |
| **Torrent clients**    | qBittorrent |

> **Note:** Only **ImgBB**, **Catbox**, and **PTScreens** can host spectrals and CD scans. The **Redacted Image Host** can host covers for RED uploads only.

> **Tidal and Qobuz** have no public API. Avaroha uses the credentials of their own web players, so either may stop working without notice. Qobuz also needs the auth token of your own Qobuz account. Tidal currently refuses the web-player credentials, so it is off by default.

Feel free to request support for additional image hosts, metadata providers, or torrent clients.

## Crosspost

**Crosspost** reposts a release that is already on one tracker to another:

1. Pick the source and target trackers and paste the source torrent link or ID.
2. Review the release. Avaroha looks for a matching group on the target and preselects it when the title and year match.
3. Edit the release type and description if needed, then upload.

Avaroha uploads the source torrent with the target's announce URL and source flag, so the files are exactly the source torrent's. A credit line naming the original uploader is added above the description. If qBittorrent already seeds the source torrent, Avaroha can add the new one next to it.

## Required External Tools

Install these tools and make sure Avaroha can find them:

| Tool | Supported version | Used for |
| --- | --- | --- |
| SoX | SoX 14.4.2 or a current SoX_ng release | Spectrals and FLAC downconversion |
| FLAC tools (`flac` and `metaflac`, installed together) | 1.5.0 or newer | FLAC checks, decoding, and tags |
| LAME | 3.100 or newer | MP3 encoding |

Avaroha requires FLAC 1.5.0 because its tag and cover-art workflow uses `metaflac` features added in that release. Other older SoX and LAME releases may work, but they are not part of the supported set.

Leave a tool path blank in **Settings → Tools** to let Avaroha search your `PATH` and common install locations. Healthchecks show the executable path and version it found.

### Windows

[Scoop](https://scoop.sh) is recommended. Open a regular PowerShell window and run:

```powershell
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
Invoke-RestMethod -Uri https://get.scoop.sh | Invoke-Expression
scoop install sox flac lame
```

Restart Avaroha after installing the tools.

### macOS

[Homebrew](https://brew.sh) is recommended:

```sh
brew install sox flac lame
```

### Linux

On Debian or Ubuntu:

```sh
sudo apt update
sudo apt install sox libsox-fmt-all flac lame
```

On Arch Linux:

```sh
sudo pacman -S sox flac lame
```

Run `flac --version` afterwards. If it reports a version below **1.5.0**, install a current package from your distribution or from the [FLAC project](https://xiph.org/flac/download.html).

## Important Settings

### Directories

Set **Source** to the folder containing releases before upload, **Torrents** to keep the `.torrent` files Avaroha creates, and **Seeding** when you seed with a local torrent client.

Avaroha works on a copy of each release in its workspace folder. You can move the workspace to a new or empty folder of your choice.

### Trackers

Site and announce addresses are **not included in Avaroha's source code**. Enter them in **Settings → Trackers**, with your **API key** and **session cookie**. Both are required. Use **Test** to check them.

### Image Hosts

Enable at least one image host and add its API key where needed. Pick the host for spectrals and the cover host for each tracker. With RED set up, the Redacted Image Host becomes available for RED covers.

### Torrent Client

Set this up to seed through the **qBittorrent Web UI**.

### Seedbox

Turn this on to send release folders to a seedbox over **SFTP** before adding the torrent. Avaroha can sign in with an SSH agent, a password, or a private key. The seedbox must already be in your `~/.ssh/known_hosts` file; connect once with `ssh` to add it.

### Metadata Providers

MusicBrainz, Deezer, Bandcamp, and Apple Music are on by default and need no setup. To search **Discogs**, enable it and add a personal access token; direct Discogs links work without it. To search **Qobuz**, enable it and add your Qobuz auth token.

### Folder Names

The release folder template can use, among others:

| Field | Example |
| --- | --- |
| `{provider}` | Apple Music (picked on the File checks step for WEB releases) |
| `{bitDepth}`, `{sampleRate}` | 24, 96 |
| `{bitDepthRate}` | 24Bit-96-kHz |

Empty fields inside `{…}` groups close up, so `{{{label}, {provider}, {bitDepthRate}, {source}}}` never leaves `, ,` behind. Transcodes swap `24Bit-96-kHz` for the new bit depth and rate, or for the MP3 bitrate.

### Descriptions

The album, release, and transcode descriptions come from editable templates in **Settings → Description templates**, with a preview. CD scans, from a `scans` folder in the release or added on the Spectrals step, fill `{{ scans }}`. The "Uploaded with Avaroha" footer can be turned off there.

## Healthchecks

Run **Healthchecks** after changing your configuration. Avaroha is ready when the required tools, at least one image host, and every enabled tracker are available.

## AI Disclaimer

Parts of Avaroha's code and documentation were created with the help of **Claude Code**. The maintainers review and test these contributions, but they may still contain errors. Please report any issues you find.

## Development

This repository targets **Node.js 24**, and [Bun](https://bun.sh/) runs the project scripts. See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request, and [UPSTREAM.md](UPSTREAM.md) before changing a file that came from Gravlax.

```bash
bun install
bun run dev
```

To create a small synthetic FLAC release in `testfiles/` for manual testing:

```bash
bun run fixture:tagging
```

### Test

```bash
bun run test
bun run typecheck
```

### Commits and Releases

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/); a hook checks them. Releases are prepared by release-please from those messages: merging its release pull request tags the version and builds the installers.

### Package

```bash
bun run dist       # all configured targets
bun run dist:mac
bun run dist:linux
bun run dist:win
```
