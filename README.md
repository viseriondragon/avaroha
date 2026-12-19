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

> **Avaroha** is a fork of [Gravlax](https://github.com/gravlax7/gravlax) by gravlax7.
>
> It adds **DesiGaane (DG)** as a third Gazelle tracker and a **Crosspost** mode for reposting a release between RED, OPS, and DG, inspired by [RedCurry](https://gitlab.com/_mclovin/redcurry/).
>
> All credit for the original application belongs to the upstream Gravlax project. See [NOTICE](NOTICE).

![Avaroha demo](assets/avaroha-demo.gif)

## Quick Start

1. Download and open Avaroha from the [latest release](https://github.com/viseriondragon/avaroha/releases/latest).
2. Install the required command-line tools listed below. Put them on your `PATH`, or set their paths in **Settings → Tools**.
3. Open **Settings** and configure your folders, at least one tracker, and an image host.
4. Open **Healthchecks** and fix any items marked as missing or failing.
5. Choose a release folder from the start screen and work through the seven steps.

## Supported Services

| Type                   | Supported services                     |
| ---------------------- | -------------------------------------- |
| **Image hosts**        | ImgBB, Catbox, Redacted Image Host     |
| **Metadata providers** | MusicBrainz, Deezer, Bandcamp, Discogs, Apple Music, Tidal, Qobuz |
| **Torrent clients**    | qBittorrent                            |

> **Note:** Only **ImgBB** and **Catbox** can be used for spectral uploads.

Feel free to request support for additional image hosts, metadata providers, or torrent clients.

## Import Settings from smoked-salmon

If you use **smoked-salmon**, open **Settings → Import**, choose its `config.toml`, review the suggested changes, select the ones you want, and save the settings.

The usual configuration locations are:

* **macOS:** `~/Library/Application Support/smoked-salmon/config.toml`
* **Linux:** `~/.config/smoked-salmon/config.toml`

Avaroha can also read `rclone.conf` when your smoked-salmon configuration uses rclone.

The importer shows every change before applying it, allowing you to keep or skip each setting individually.

### Import limitations

The importer maps only the settings Avaroha has an equivalent for, and lists everything it skips. The main limitations:

* **Tracker addresses are never included.** Site URLs and announce URLs are not stored in a smoked-salmon config, so an imported tracker stays **disabled** until you add its site URL and announce URL by hand.
* **Trackers:** only **RED** and **OPS** import. Other trackers (such as DIC) are skipped, and **DesiGaane** must be configured manually.
* **Image hosts:** only **ImgBB** and **Catbox** import. **ptpimg**, **ptscreens**, and **oeimg** are unsupported — and because smoked-salmon defaults to ptpimg, a default config imports no image host.
* **Metadata:** **Discogs** and **Qobuz** tokens import; **Tidal** and **Apple Music** are enabled automatically (they need no token); **Beatport** is not supported.
* **Seedbox:** only **qBittorrent** clients and **SFTP** rclone remotes import; other torrent clients and non-SFTP remotes are skipped.
* **smoked-salmon-only behavior has no equivalent** and is skipped, including its search, description, web-interface, request, and most formatting options.

## Required External Tools

Install the following tools and make sure Avaroha can find them:

| Tool                                   | Supported version                      | Used for                          |
| -------------------------------------- | -------------------------------------- | --------------------------------- |
| **SoX**                                | SoX 14.4.2 or a current SoX_ng release | Spectrals and FLAC downconversion |
| **FLAC tools** (`flac` and `metaflac`) | 1.5.0 or newer                         | FLAC checks, decoding, and tags   |
| **LAME**                               | 3.100 or newer                         | MP3 encoding                      |

Avaroha requires **FLAC 1.5.0** because its safe tag and cover-art workflow uses `metaflac` features added in that release.

**FLAC 1.3.1 is not supported.**

Other older SoX and LAME releases may work, but they are not part of the officially supported set.

Leave a tool path blank in **Settings → Tools** to let Avaroha search your `PATH` and common installation locations.

**Healthchecks** displays the executable path and version it finds. If a tool is too old, update it or select a newer executable in **Settings → Tools**.

### Windows

[Scoop](https://scoop.sh) is recommended for installing the required command-line tools on Windows.

Open a regular PowerShell window and run:

```powershell
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
Invoke-RestMethod -Uri https://get.scoop.sh | Invoke-Expression
scoop install sox flac lame
```

Restart Avaroha after installing the tools.

If Avaroha cannot find a tool, check that its installation folder is on `PATH`, or manually set the executable path in **Settings → Tools**.

### macOS

[Homebrew](https://brew.sh) is recommended for installing the required tools.

If Homebrew is not installed, open Terminal and run:

```sh
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

Then install the required tools:

```sh
brew install sox flac lame
```

You may need to restart Avaroha after installation.

If necessary, manually set the executable paths in **Settings → Tools**.

### Linux

On **Debian** or **Ubuntu**, install the tools with:

```sh
sudo apt update
sudo apt install sox libsox-fmt-all flac lame
```

On **Arch Linux**, use:

```sh
sudo pacman -S sox flac lame
```

Some older Linux distributions package FLAC 1.4 or earlier.

Check your installed version with:

```sh
flac --version
```

If the reported version is below **1.5.0**, install a current package from your distribution or directly from the [FLAC project](https://xiph.org/flac/download.html).

## Important Settings

### Directories

Set **Source** to the folder containing releases before upload.

Set **Torrents** if you want Avaroha to keep generated `.torrent` files.

Set **Seeding** when you seed releases using a local torrent client.

### Trackers

Site URLs and announce URLs are **not included in Avaroha's source code**. They must be configured manually in **Settings**.

For each tracker you use:

* Enable the tracker.
* Enter its site URL.
* Enter its announce URL.
* Add your API key.
* Add your session cookie.

Both the **API key** and **session cookie** are required for Avaroha to work properly.

### Image Hosts

Enable at least one supported image host and add its API key where required.

You can independently select:

* The image host used for spectrals.
* The image host used for each tracker.

Enabling Redacted also makes the **Redacted Image Host** available for that tracker's cover artwork.

> **Important:** The Redacted Image Host cannot be used for spectral uploads.

### Torrent Client

Configure this section if you want Avaroha to seed releases through the **qBittorrent Web UI**.

### Seedbox

Enable this only if you want Avaroha to transfer release folders to a seedbox over **SFTP** before adding the torrent.

### Metadata Providers

The following metadata providers are enabled by default:

* MusicBrainz
* Deezer
* Bandcamp
* Apple Music
* Tidal

**Apple Music** and **Tidal** need no configuration.

To search **Discogs**, enable it and provide a personal access token. Direct Discogs release URLs can still be used while Discogs search is disabled.

To search **Qobuz**, enable it and provide your Qobuz user auth token.

## Healthchecks

Run **Healthchecks** after changing your configuration.

Avaroha is ready when Healthchecks confirms that:

* The required external tools are available.
* At least one compatible image host is available.
* Every enabled tracker is available and configured correctly.

## AI Disclaimer

Parts of Avaroha's code and documentation were created with the help of **Claude Code**.

The maintainers review and test these contributions, but they may still contain errors. Please report any issues you find.

## Development

[![Node.js](https://img.shields.io/badge/Node.js-24-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Bun](https://img.shields.io/badge/Bun-required-000000?logo=bun&logoColor=white)](https://bun.sh/)

This repository targets **Node.js 24** for local development tools and CI.

[Bun](https://bun.sh/) runs the project scripts, so Bun must also be installed.

```bash
bun install
bun run dev
```

### Test

Run the test suite and TypeScript checks with:

```bash
bun run test
bun run typecheck
```

### Package

Build all configured targets:

```bash
bun run dist
```

Build individual platforms:

```bash
bun run dist:mac
bun run dist:linux
bun run dist:win
```