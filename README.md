# Collect Everything

Collect Everything is a local-first, image-focused collection manager for Cards, Media, and Misc collections. It runs as a standalone React + TypeScript + Vite PWA, is designed for iPhone portrait use, and remains usable on desktop. Kayou Naruto and Super Rare Games card collections are included. An empty **SNL DVDs** media collection is created without inventing titles, images, or quantities; add DVD titles as you reconcile your collection.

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

`src/domain.ts` documents the TypeScript schema and validation rules. Schema migrations are centralized in `migrateVault`; increment `CURRENT_SCHEMA_VERSION` and add a migration before changing persisted structures. The shared `cards` JSON collection remains the current storage name for all catalog items to preserve existing backup compatibility; section/category metadata identifies the item type.

## Backup and import

[Historical private-derived details removed; see current project documentation.]

## GitHub Pages

The `.github/workflows/deploy.yml` workflow builds and publishes the `main` branch to GitHub Pages. The live app is [Collect Everything](https://mirpkered.github.io/card-vault/). The Pages build was verified after deployment. The repository URL remains `card-vault` for stability; its Vite base path matches that URL.

On iPhone, open the app in Safari and use **Share → Add to Home Screen**. The Pages address remains local-only: browser storage is isolated by site, and this public repository never receives catalog quantities or access tokens. Private sync runs from the separate Cloudflare Worker address described below.

## Synchronization and security

The sync foundation serves the Vite app and `/api/*` from one Cloudflare Worker origin, following the Resale Tracker pattern. The Worker signs the user in with GitHub Device Flow, pins access to one configured private data repository, encrypts expiring GitHub tokens inside an `HttpOnly`, `Secure` session cookie, and writes versioned vault snapshots. Access tokens are never sent to app JavaScript or stored in this public repository. The service worker bypasses API paths so it cannot cache a private response.

After you explicitly create the first private backup, subsequent edits sync automatically after a short pause. GitHub commits keep the previous snapshot under `backups/` and in repository history. Every write checks the current snapshot revision and advances the branch without force; if another device saves first, the local changes stay in IndexedDB and the app opens a record-by-record review. Records that exist on only one side are retained. No record is silently deleted or overwritten during merge.

### Remaining account setup

The sync app is deployed on [collect-everything-private-sync.mirpkered.workers.dev](https://collect-everything-private-sync.mirpkered.workers.dev/). Private sign-in is not active until the GitHub App client secret and session encryption key are added. The GitHub App **Collect Everything Private Sync** is enabled for Device Flow and expiring user tokens, with **Contents: Read and write** plus required **Metadata: Read**, and is installed only on the private [`collect-everything-data` repository](https://github.com/mirpkered/collect-everything-data). The data repository is still empty; no collection data has been uploaded.

To activate sync:

1. The app code is deployed. For future code changes, use the manual **Deploy private sync app** GitHub Actions workflow. It reads `CLOUDFLARE_API_TOKEN` from GitHub Actions secrets and only runs when manually started. The token is named **Collect Everything Worker Deploy**, set to **Individual Workers → Editor** for `collect-everything-private-sync` only, and expires after one year; it cannot edit the Resale Tracker Worker. The Cloudflare account ID is in `worker/wrangler.jsonc`.
2. In GitHub App **Collect Everything Private Sync → Credentials**, create a client secret. Add `GITHUB_APP_CLIENT_SECRET` and `SESSION_ENCRYPTION_KEY` as Worker secrets in Cloudflare under **Workers & Pages → collect-everything-private-sync → Settings → Variables and Secrets**. The non-secret Client ID is already configured in `worker/wrangler.jsonc`. Generate a 32-byte encryption key locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`. Enter secret values directly into Cloudflare; never put them in GitHub Pages, chat, or a committed `.dev.vars` file. `worker/.dev.vars` is ignored by Git for local development; use `worker/.dev.vars.example` as the local template.
3. Open the Worker URL, sign in, import a JSON backup from the Pages browser if needed, then choose **Save first private backup**. Other browsers can sign in at that Worker URL and load the shared vault. If you install it on iPhone, add the Worker URL to the Home Screen and sign in inside the installed app.

[Historical private-derived details removed; see current project documentation.]

## Import the Super Rare Games workbook

[Historical private-derived details removed; see current project documentation.]

Run the converter with Python 3, using the workbook path and a local-only output path:

```sh
python scripts/import_srg_workbook.py "/path/to/Super Rare Card Intentory.xlsx" private-data/card-vault-srg-import.json
```

[Historical private-derived details removed; see current project documentation.]

## Naruto catalog and provisional inventory

[Historical private-derived details removed; see current project documentation.]

[Historical private-derived details removed; see current project documentation.]

The inventory converter reads the JSON and CSV members of the user-supplied ZIP, checks every card ID, status, quantity, rarity position, set total, and CSV/JSON match, then writes a schema-v2 backup under `private-data/` for the app's **Import** control:

```sh
python scripts/import_naruto_package.py "/path/to/card-vault-naruto-import-package.zip" private-data/card-vault-naruto-import.json
```

[Historical private-derived details removed; see current project documentation.]

## Final Fantasy TCG catalog

[Historical private-derived details removed; see current project documentation.]

[Historical private-derived details removed; see current project documentation.]

To refresh the catalog file from the official card browser, run:

```sh
npm run catalog:fftcg:memories-of-life
```

The importer filters the official browser to Memories of Life's 118 standard records, validates the per-rarity counts, namespaced identities, and official image hosts, then writes `public/fftcg-memories-of-life.json`. It stops without writing if the source structure or expected counts change. Source references: [Square Enix card browser](https://fftcg.square-enix-games.com/na/card-browser) and [Memories of Life product announcement](https://fftcg.square-enix-games.com/na/news/new-product-information-memories-of-life-booster-set).

## Validate

```sh
npm test
npm run typecheck
npm run build
```
