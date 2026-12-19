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
- `package.json` `version`: always keep Avaroha's.
- After merging, update "Last upstream merge" above.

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
| `.avaroha-upload.json`, `.avaroha-quarantine`, `.avaroha-workspace` | `workspace.ts`, `structure.ts` | Saved uploads and quarantined files from 1.x |

## Avaroha-only files

(Filled in as the layer is ported.)

## Gravlax files changed by Avaroha

| File | Change | Why |
|---|---|---|
| `.github/workflows/ci.yml` | `LINT_FLOOR` and a `floor` helper in "Check commit messages" | Gravlax's pre-commitlint history and Avaroha 1.x commits would fail the lint |
| `.gitignore` | Block at the end: `.env`, `.env.*`, `.avaroha-wordmark.html` | Local secrets and scratch files from Avaroha 1.x |

## Upstream work to watch

Unmerged Gravlax branches seen on 2026-12-19: `server-mode`, `vinyl-support`. Expect larger merges if they land.

## Not taken from Avaroha 1.x

The smoked-salmon importer (Gravlax removed it too), `soxPath.ts` (superseded by Gravlax's
stdin approach), the tracker-side BBCode preview, and 1.x's renamed internal names.
