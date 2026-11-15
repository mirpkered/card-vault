# Card Vault

Card Vault is a local-first, image-focused trading card collection tracker. This v0.1 foundation is a standalone React + TypeScript + Vite PWA. It is designed for iPhone portrait use and remains usable on desktop.

## Run locally

```sh
npm install
npm run dev
```

The app persists its vault in IndexedDB in the current browser. No account is required. The service worker caches the application shell and a bounded number of remote images for offline use.

## Use the app

[Historical private-derived details removed; see current project documentation.]

## Data model

[Historical private-derived details removed; see current project documentation.]

`src/domain.ts` documents the TypeScript schema and validation rules. Schema migrations are centralized in `migrateVault`; increment `CURRENT_SCHEMA_VERSION` and add a migration before changing persisted structures.

## Backup and import

[Historical private-derived details removed; see current project documentation.]

## GitHub Pages

The `.github/workflows/deploy.yml` workflow builds and publishes the `main` branch to GitHub Pages. The live app is [Card Vault](https://mirpkered.github.io/card-vault/). The Pages build was verified after deployment. Its Vite base path is set for a repository named `card-vault`; change `base` in `vite.config.ts` and the workflow setting if the repository name differs.

On iPhone, open the app in Safari and use **Share → Add to Home Screen**. Use **Import** in the app to load a JSON backup from Files. Catalog and inventory data stay in that browser’s IndexedDB and are not uploaded to the public repository. Private GitHub synchronization is not connected.

## Synchronization and security

Manual private GitHub data-repository synchronization is not connected in v0.1. No token is requested or stored in this public application. A future sync implementation needs a token-safe backend or user-side GitHub OAuth/device flow, remote snapshot versioning, and a review UI that shows record-level differences before applying a merge. Until then use JSON backup/restore to move data, and review reported conflicts in the two backup files before deciding which values to keep.

## Import the Super Rare Games workbook

[Historical private-derived details removed; see current project documentation.]

Run the converter with Python 3, using the workbook path and a local-only output path:

```sh
python scripts/import_srg_workbook.py "/path/to/Super Rare Card Intentory.xlsx" private-data/card-vault-srg-import.json
```

[Historical private-derived details removed; see current project documentation.]

The three Kayou source inventory notes were not part of the provided files, so the NREA02/NREA03 sets remain empty. No canonical Naruto cards or quantities have been added.

## Validate

```sh
npm test
npm run typecheck
npm run build
```
