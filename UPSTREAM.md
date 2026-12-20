# Upstream: Gravlax

Avaroha is built on [Gravlax](https://github.com/gravlax7/gravlax) (MIT) and merges its
changes regularly. This file records where Avaroha differs, so each merge is quick.

## Base

| | Commit | Date |
|---|---|---|
| Rebuilt on (BASE) | `1a7bad26f5f86fa2ab666eef9a4929946da7e6f2` | 2026-12-17 |
| Adoption merge (ADOPTION) | `9fa69af056f8a8f4babd18c655d02237c5a6bb7b` | 2026-12-19 |
| Last upstream merge | `1a7bad26f5f86fa2ab666eef9a4929946da7e6f2` | 2026-12-19 |

The adoption merge joins Gravlax's history with Avaroha 1.x (`legacy/v1`, last release v1.1.1)
without changing Gravlax's files. CI never lints commits older than it (`LINT_FLOOR` in
`.github/workflows/ci.yml`).

## One-time setup in a new clone

```sh
git remote add upstream https://github.com/gravlax7/gravlax.git
git config remote.upstream.tagOpt --no-tags
git remote set-url --push upstream no-push-to-upstream
git config merge.ours.driver true
```

- `--no-tags` keeps Gravlax's `v0.x` tags out of this repo.
- The push URL makes an accidental push to Gravlax fail.
- The `ours` driver lets `.gitattributes` keep Avaroha's changelog and release manifest during merges.

## Merging upstream

```sh
git fetch upstream
git log --oneline main..upstream/main
git switch -c sync/upstream-$(date +%Y%m%d) main
git merge upstream/main
```

Then install dependencies, run `bun run typecheck`, `bun run test` and `bun run build`, push, and open a PR.

- **Merge with a merge commit or a fast-forward, never squash or rebase.** Squashing cuts Gravlax's history out, and the next merge conflicts everywhere.
- Expected conflicts and how to settle them:
  - `package.json` `version`, `release-please-config.json`: keep Avaroha's.
  - `CHANGELOG.md`, `.release-please-manifest.json`: kept automatically (`merge=ours` in `.gitattributes`).
  - Gravlax's default templates in `releaseDescription.ts`: keep the pointers to `avarohaTemplates.ts`, and port any change you want into that file.
  - Footer tests and other files in the ledger below: keep Avaroha's change, take the rest of Gravlax's.
- After merging, update "Last upstream merge" above and the ledger if a file changed hands.

## Releases

release-please runs on every push to `main` and opens a release pull request from the Conventional Commit messages. Merging it tags `vX.Y.Z`, builds the macOS, Windows and Linux installers into a draft release, and publishes it as "Avaroha vX.Y.Z" with the install notes on top.

The repository needs **Settings → Actions → General → Workflow permissions → Read and write** and **Allow GitHub Actions to create and approve pull requests**.

For the first release (2.0.0), `release-please-config.json` has `last-release-sha` (the adoption merge, so Gravlax's own history is left out of the changelog) and `release-as`. Remove both once 2.0.0 is published.

## Rules for Avaroha changes

- Put Avaroha-only code in its own files, and keep the hooks into shared files small.
- Keep Gravlax's internal names (`window.gravlax`, the `gravlax-spectral` scheme, function names, temp-file prefixes). Users never see them, and renaming them would conflict on every merge.
- Change only names users see, or names existing installs depend on (listed below).
- Add every Gravlax file you change to the ledger below, with the reason.

## Names kept from Avaroha 1.x (install compatibility)

| Name | Where | Why |
|---|---|---|
| `com.avaroha.app`, `Avaroha` | `electron-builder.yml` | Bundle ID and the settings folder (`…/Application Support/Avaroha`, `%APPDATA%\Avaroha`) |
| `avaroha` | `package.json` `name` | Electron app name in development; deb package name |
| `viseriondragon/avaroha` | `electron-builder.yml`, `updateCheck.ts` | Where 1.x installs look for updates |
| `.avaroha-upload.json`, `.avaroha-quarantine` | `workspace.ts`, `structure.ts` | Saved uploads and quarantined files from 1.x |
| `.avaroha-workspace` (content `Avaroha workspace`) | `workspace.ts` | Not from 1.x: the marker Gravlax writes into a custom workspace folder, named to match |

## Avaroha-only files

| File | What |
|---|---|
| `src/main/core/startup/preV2Backup.ts` | Copies a 1.x `config.json` to `config.pre-v2.json` once, before v2 rewrites it |
| `src/main/core/config/__tests__/avaroha1Config.test.ts` | A 1.x config loads, validates, saves and reloads without losing a setting |
| `src/renderer/src/assets/trackers/desigaane.png` | DesiGaane icon |
| `assets/avaroha.png` | README screenshot |
| `src/shared/upload/branding.ts` | The "Uploaded with Avaroha" credit line (logo + link) |
| `src/renderer/src/assets/avaroha-logo.png`, `src/renderer/src/assets/fonts/rozha-one.woff2`, `src/renderer/src/assets/fonts/OFL.txt` | Sidebar logo, the अवरोह wordmark font and its licence |
| `src/main/core/tools/trackers/desigaane.ts` | DesiGaane client: `token ` key prefix, 5 requests per 10 s, RED's release types |
| `src/main/core/tools/trackers/uploadRecovery.ts`, `src/main/core/tools/trackers/__tests__/uploadRecovery.test.ts` | Duplicate-safe uploads: hash lookup, one POST, recheck after an unclear result; retries keep the first piece length |
| `src/shared/upload/namingTokens.ts`, `src/shared/upload/__tests__/namingTokens.test.ts` | `{provider}`, `{bitDepth}`, `{sampleRate}`, `{bitDepthRate}`; transcode names swap `24Bit-96-kHz`-style tokens; empty fields close up inside `{…}` |
| `src/renderer/src/screens/upload/steps/ProviderPicker.tsx` | WEB provider picker on File checks |
| `src/main/core/tools/metadata/{appleMusic,qobuz}.ts`, `src/main/core/tools/metadata/__tests__/storeProviders.test.ts` | Apple Music (iTunes API) and Qobuz (web-player app ID + the user's token) metadata providers |
| `src/renderer/src/assets/providers/{apple-music,qobuz}.svg` | Their icons |
| `src/shared/upload/scans.ts`, `src/main/core/uploadflow/scans.ts`, `src/main/core/tools/upload/{scanFiles,scanHosting}.ts`, `src/renderer/src/screens/upload/steps/ScansSection.tsx`, tests `src/shared/upload/__tests__/scans.test.ts`, `src/main/core/uploadflow/__tests__/scans.test.ts`, `src/main/core/tools/upload/__tests__/scanFiles.test.ts` | CD scans: a `scans` folder plus hand-picked images, hosted at submit into `{{ scans }}` |
| `src/shared/upload/avarohaTemplates.ts` | Avaroha's default release and transcode templates |
| `src/main/core/tools/upload/coverFingerprint.ts`, `src/main/core/uploadflow/__tests__/coverFingerprint.test.ts` | Size and modification time of the cover file |
| Crosspost: `src/shared/types/crosspost.ts`, `src/shared/upload/crosspostReleaseTypes.ts`, `src/main/core/crosspost/{map,locate}.ts`, `src/main/services/crosspostService.ts`, `src/renderer/src/screens/crosspost/CrosspostScreen.tsx`, tests `src/main/core/crosspost/__tests__/{map,locate}.test.ts`, `src/shared/upload/__tests__/crosspostReleaseTypes.test.ts`, `src/main/services/__tests__/crosspostService.test.ts`, `src/main/core/tools/trackers/__tests__/downloadTorrent.test.ts` | Repost a release between trackers |
| `NOTICE`, `CLAUDE.md` (`@AGENTS.md`), `.gitattributes` | Credit to Gravlax; Claude Code reads AGENTS.md; `merge=ours` for the changelog and release manifest |

## Gravlax files changed by Avaroha

| File | Change | Why |
|---|---|---|
| `.github/workflows/ci.yml` | `LINT_FLOOR` and a `floor` helper in "Check commit messages" | Gravlax's pre-commitlint history and Avaroha 1.x commits would fail the lint |
| `.gitignore` | Block at the end: `.env`, `.env.*`, `.avaroha-wordmark.html` | Local secrets and scratch files from Avaroha 1.x |
| `src/shared/trackers.ts` | `desigaane` (DG) tracker ID | DesiGaane |
| `src/shared/types/config.ts`, `src/main/core/config/defaults.ts`, `src/shared/ipc.ts` | `appleMusic`, `qobuz` providers; DG in the config schema | Settings from 1.x |
| `src/main/core/config/store.ts` | DG and the three providers in `normalizeTrackers` / `normalizeMetadataProviders` | Without them a load drops these settings and the next save deletes them |
| `src/main/core/config/fields.ts` | DG and provider cases | Same fields as RED/OPS and Discogs |
| `src/main/core/config/validate.ts` | Qobuz token required when Qobuz is on | Same rule as 1.x |
| `src/shared/upload/naming.ts` | `FOLDER_KEYS` accepts `provider`, `bitDepth`, `sampleRate`, `bitDepthRate`; `renderReleaseFolder` renders them (and keeps `{format}` plain FLAC beside a bit-depth token); `FilesRenamePlanInput.provider`; `{…}` groups collapse empty fields; the two transcode projections try the token swap first; preview sample provider | 1.x folder templates use them |
| `src/main/core/tools/transcode/naming.ts` | Passes the target rate in Hz to `projectDownconvertFolderName` | `16Bit-44.1-kHz`, not `44` |
| `src/shared/types/upload.ts`, `src/main/core/uploadflow/{state,snapshot}.ts`, `src/shared/ipc.ts`, `src/main/ipc.ts`, `src/preload/index.ts`, `src/main/services/uploadSession.ts` | Optional `provider` in the draft and snapshot; `setProvider` | WEB provider picker |
| `src/main/services/{uploadSession,uploadSessionFileChanges}.ts`, `src/renderer/src/screens/upload/steps/TagsStep.tsx` | Pass `provider` to `buildFilesRenamePlan` | `{provider}` in folder names |
| `src/renderer/src/screens/upload/steps/FileChecksStep.tsx` | Shows `ProviderPicker` for WEB releases | WEB provider picker |
| `src/main/core/tools/metadata/providers.ts` | Registers Apple Music and Qobuz | Metadata providers from 1.x |
| `src/main/core/tools/metadata/bandcamp.ts` | `isOtherProviderHost` also excludes Apple, Tidal and Qobuz hosts (Tidal links are then unsupported) | Bandcamp claimed their `/album/<slug>` links |
| `src/shared/upload/albumDescription.ts` | `KNOWN_PROVIDERS` recognises Apple Music links | Source label in descriptions |
| `src/renderer/src/screens/SettingsPanels.tsx`, `src/shared/config/sections.ts` | Apple Music and Qobuz toggles and the Qobuz token field | Settings |
| `src/renderer/src/components/ProviderIcon.tsx`, `src/renderer/src/assets/providers/{musicbrainz,deezer,bandcamp}.{png→svg}` | Avaroha's SVG icon set for all seven providers (Gravlax's Discogs SVG kept) | One icon style |
| `src/main/core/tools/metadata/__tests__/discogs.test.ts` | Provider list includes the three new providers | Follows the registration |
| `src/renderer/src/screens/SettingsPanels.tsx` (`RELEASE_FOLDER_FIELDS`), `src/shared/config/sections.ts` | The four Avaroha folder fields in the field chips and help | They can be inserted like the others |
| `src/shared/upload/releaseDescription.ts` | `DEFAULT_RELEASE_TEMPLATE` / `DEFAULT_TRANSCODE_TEMPLATE` point at `avarohaTemplates.ts`; `scans` field and `scanCount` input; CD-with-scans sample; missing-`{{ scans }}` warning; prompt line | Avaroha's description layout and CD scans. On a merge that changes Gravlax's defaults, keep the pointers |
| `src/shared/types/upload.ts`, `src/main/core/uploadflow/{index,snapshot,upload}.ts`, `src/shared/ipc.ts`, `src/main/ipc.ts`, `src/preload/index.ts`, `src/main/services/uploadSession.ts` | Optional `scanPaths` in the draft and snapshot, `scanBbcode` in the report (a live field), `addScanFiles` / `removeScanFile` | CD scans |
| `src/main/core/uploadflow/uploadReport.ts` | Counts scans for CD reports; `scans` in `fingerprintUploadInputs`; `hostCoverImagesForSubmit` drops hosted covers whose file fingerprint changed and records it on new ones | Report rebuilds when hand-picked scans change; a replaced `cover.jpg` is hosted again |
| `src/shared/types/upload.ts` | `HostedCoverImage.fingerprint`, `SeedTask.destination` | Cover and seed reuse checks |
| `src/main/services/seedService.ts` | Copy and transfer tasks record their destination; a done one is reused only while it matches | A changed seeding folder or seedbox path re-copies instead of injecting a torrent with no files |
| `src/main/core/uploadflow/__tests__/{uploadReport,seedService}.test.ts` | `fingerprint` on hosted covers; destination-change cases | Follow the two fixes |
| `src/main/services/uploadSessionSubmit.ts` | `hostScansForSubmit` runs before the spectral early return | Scans are hosted once, even on a spectral retry |
| `src/renderer/src/screens/upload/steps/SpectralsStep.tsx` | Shows `ScansSection` for CDs; title "Spectrals/Scans" for CDs | CD scans |
| `src/main/core/tools/trackers/gazelle.ts` | `torrent(id)` and `downloadTorrent(id)` (rate-limited, health-gated, rejects pages that are not torrents) | Crosspost reads and downloads the source torrent |
| `src/main/services/seedService.ts` | `waitForTorrent` exported | Crosspost confirms qBittorrent took the torrent |
| `src/shared/ipc.ts`, `src/main/ipc.ts`, `src/main/index.ts`, `src/preload/index.ts`, `src/shared/__tests__/ipc.test.ts` | `crosspost:preview` / `crosspost:submit` and the `CrosspostService` | Crosspost |
| `src/renderer/src/App.tsx` | Crosspost screen and nav button | Crosspost |
| `src/renderer/src/screens/upload/steps/UploadStep.tsx` | `BbcodeDescriptionField` exported | Reused by the Crosspost screen |
| `src/shared/config/imageHosts.ts` and callers (`src/main/core/config/{validate,fields}.ts`, `src/shared/upload/validation.ts`, `src/main/core/uploadflow/uploadReport.ts`, `src/renderer/src/screens/SettingsPanels.tsx`) | `enabledImageHostOptions` / `isValidCoverImageHost` take the tracker; the Redacted host is offered to RED only | Decision D3 |
| `src/main/core/config/__tests__/config.test.ts`, `src/shared/config/__tests__/imageHosts.test.ts` | OPS and DG may not use the Redacted host | Decision D3 |
| `README.md` | Avaroha's README | Avaroha's features and install |
| `release-please-config.json`, `.release-please-manifest.json` | Avaroha's version line (1.1.1 → 2.0.0); no pre-1.0 bump flags | Avaroha's releases |
| `.github/workflows/release.yml` | Publish step names the release "Avaroha vX.Y.Z" and prepends the install notes | Same release page as 1.x |
| `assets/gravlax.gif` | Removed | Shows Gravlax branding |
| Tests that pin the default templates: `src/shared/upload/__tests__/releaseDescription.test.ts`, `src/main/core/tools/{upload,transcode}/__tests__/descriptions.test.ts`, `src/main/core/uploadflow/__tests__/uploadReport.test.ts` | Combined "More info" line, hidden transcode source | Follow the Avaroha defaults |
| `src/main/core/startup/tasks.ts` | `backup-pre-v2-config` task, first in the list | Runs before anything can rewrite the config |
| `src/main/core/appdata/workspace.ts`, `src/main/core/fileChecks/structure.ts` | `.avaroha-*` file names | See "Names kept" above |
| `src/renderer/src/components/TrackerIcon.tsx` | DG icon | DesiGaane |
| `src/main/core/tools/trackers/types.ts`, `src/main/core/tools/trackers/gazelle.ts` | `apiKeyPrefix` option; `UploadOutcomeUnclearError`, `ApiKeyRequiredError`; uploads POST once via `uploadPost`; unreadable bodies and upload results count as unclear | DG's `token <key>` header; Gravlax retried upload POSTs up to 5 times, which can create duplicates |
| `src/main/core/tools/trackers/orpheus.ts` | `ApiKeyRequiredError` for endpoints that need a token | Session-only OPS users upload without hash lookups instead of being blocked |
| `src/main/core/tools/trackers/factory.ts` | `upload` goes through `withUploadRecovery` | Covers every tracker and upload path |
| `src/main/core/tools/trackers/index.ts`, `src/main/core/tools/trackers/health.ts` | Tracker ID → factory map (`createTracker`), used by `createTrackers` and the Settings Test button | Gravlax's RED/OPS ternary would test DG as an OPS client |
| `src/main/services/uploadSubmit.ts` | Retries reuse the previous torrent's piece length | Same info hash, so the duplicate check still finds an earlier upload |
| `src/shared/upload/mixedAudio.ts` | DG gets RED's mixed-audio advice | DesiGaane |
| `src/renderer/src/screens/upload/steps/UploadStep.tsx`, `src/renderer/src/screens/upload/GroupSuggestions.tsx` | "Enable one in Settings → Trackers" | Not only Redacted and Orpheus |
| `electron-builder.yml` | `appId`, `productName`, `publish`; `extraResources` adds LICENSE and the Rozha One OFL | Install identity (see "Names kept"); licences ship with the app |
| `package.json`, `bun.lock` | `name`, `version`, `author`, `homepage`, `repository`, `bugs`; the lockfile's root name | Install identity; keep Avaroha's `version` on every merge |
| `LICENSE` | Second copyright line for viseriondragon | MIT, Gravlax's text otherwise unchanged |
| `resources/icon.{icns,ico,png}` | Avaroha icons | Branding |
| `src/renderer/src/assets/gravlax-logo.svg` | Removed | Replaced by the Avaroha logo |
| `src/main/services/updateCheck.ts` | Release repo `viseriondragon/avaroha` | 1.x and 2.x installs look here for updates |
| `src/main/core/tools/trackers/gazelle.ts`, `src/main/core/tools/metadata/musicbrainz.ts` | User agents `avaroha/<version>`; MusicBrainz contact is the project URL | Network identity |
| `src/shared/upload/releaseDescription.ts` | `gravlaxFooter()` returns the Avaroha credit line (no version); duplicate check `/\bavaroha\b/i`; prompt text | Avaroha 1.x footer, with Gravlax's on/off toggle |
| `src/renderer/src/App.tsx`, `src/renderer/src/theme/styles.css`, `src/renderer/index.html` | Logo + अवरोह wordmark (`font-display`, Rozha One `@font-face`); window title; update toast | Branding |
| User-visible "Gravlax" → "Avaroha": `src/shared/config/sections.ts`, `src/renderer/src/screens/{SettingsScreen,DescriptionTemplatePanel,DescriptionTemplateHelp}.tsx`, `src/renderer/src/screens/upload/steps/{MetadataStep,TagsStep}.tsx`, `src/shared/upload/{mixedAudio,albumDescription}.ts`, `src/shared/upload/fileChecks/mqa.ts`, `src/main/services/uploadSession.ts`, `src/main/core/appdata/workspace.ts`, `src/main/core/tools/transfer/sftp.ts`, `src/main/core/diagnosticLog.ts` | Strings only; code comments keep Gravlax | Users see Avaroha |
| `CHANGELOG.md` | Started fresh (`merge=ours`) | Gravlax's entries link to Gravlax PRs |
| `CONTRIBUTING.md`, `AGENTS.md` | Avaroha wording; AGENTS.md gains an "Avaroha on top of Gravlax" section | Same rules for people and agents |
| Tests that pin the footer or renamed strings: `src/shared/upload/__tests__/{releaseDescription,mixedAudio}.test.ts`, `src/main/core/tools/{upload,transcode}/__tests__/descriptions.test.ts`, `src/main/core/uploadflow/__tests__/uploadReport.test.ts`, `src/main/services/__tests__/{uploadSession,updateCheck,uploadSessionStaleness,workspaceConfigService}.test.ts`, `src/main/core/appdata/__tests__/workspace.test.ts`, `src/main/core/tools/metadata/__tests__/musicbrainz.test.ts` | Avaroha strings | Follow the branding changes |
| Tests that list every tracker or build a whole config: `src/shared/__tests__/{trackers,ipc}.test.ts`, `src/shared/config/__tests__/{imageHosts,trackers}.test.ts`, `src/main/core/appdata/__tests__/uploadStats.test.ts`, `src/main/core/tools/trackers/__tests__/{health,gazelle}.test.ts`, `src/shared/upload/__tests__/mixedAudio.test.ts` | DG rows and cases, provider fields | Follow the tracker and config changes |
| Tests that name the marker files: `src/main/core/appdata/__tests__/workspace.test.ts`, `src/main/services/__tests__/{workspaceConfigService,uploadSessionWorkspace}.test.ts`, `src/main/core/tools/files/__tests__/apply.integration.test.ts` | `.avaroha-*` names | Follow the marker names |

## Upstream work to watch

Unmerged Gravlax branches seen on 2026-12-19: `server-mode`, `vinyl-support`. Expect larger merges if they land.

## Not taken from Avaroha 1.x

The Tidal metadata provider (Tidal refuses the public web-player token since December 2026), the smoked-salmon importer (Gravlax removed it too), `soxPath.ts` (superseded by Gravlax's
stdin approach), the tracker-side BBCode preview, and 1.x's renamed internal names.
