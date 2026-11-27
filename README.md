# Collect Everything

Collect Everything is a local-first, image-focused collection manager for Cards, Media, and Misc collections. It runs as a standalone React + TypeScript + Vite PWA, is designed for iPhone portrait use, and remains usable on desktop. Kayou Naruto, Super Rare Games, Final Fantasy TCG, Union Arena, and Mario Sports Superstars catalogs are included. An empty **SNL DVDs** media collection is created without inventing titles, images, or quantities; add DVD titles as you reconcile your collection.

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

The `.github/workflows/deploy.yml` workflow builds and publishes the `main` branch to GitHub Pages. The repository URL remains `card-vault` for stability; its Vite base path matches that URL. The shared private-sync app is served from [the Collect Everything Cloudflare Worker](https://collect-everything-private-sync.mirpkered.workers.dev/); use that address when signing in or opening the same collection on another browser.

On iPhone, open the app in Safari and use **Share → Add to Home Screen**. The Pages address remains local-only: browser storage is isolated by site, and this public repository never receives catalog quantities or access tokens. Private sync runs from the separate Cloudflare Worker address described below.

## Synchronization and security

The sync foundation serves the Vite app and `/api/*` from one Cloudflare Worker origin, following the Resale Tracker pattern. The Worker signs the user in with GitHub Device Flow, pins access to one configured private data repository, encrypts expiring GitHub tokens inside an `HttpOnly`, `Secure` session cookie, and writes versioned vault snapshots. Access tokens are never sent to app JavaScript or stored in this public repository. The service worker bypasses API paths so it cannot cache a private response.

After you explicitly create the first private backup, GitHub is the master copy. Edits made in the app save to GitHub after a short pause. A connected device loads the latest GitHub snapshot on sign-in, when it returns to the foreground, and about once a minute while open. If a device copy differs, the previous local copy is saved in IndexedDB as a recovery point before the GitHub copy replaces it; the user can download that recovery copy from Private sync. Every write checks the snapshot revision and advances the branch without force. If another device saves first, the newer GitHub revision is loaded instead of merging stale device data. GitHub commits retain prior snapshots under `backups/` and in repository history.

### Private sync status

The sync app is deployed on [collect-everything-private-sync.mirpkered.workers.dev](https://collect-everything-private-sync.mirpkered.workers.dev/), and its health endpoint currently reports it is configured. The GitHub App **Collect Everything Private Sync** uses Device Flow and expiring user tokens, with **Contents: Read and write** plus required **Metadata: Read**, and is installed only on the private [`collect-everything-data` repository](https://github.com/mirpkered/collect-everything-data). The Worker holds its client secret and session encryption key; these values must stay out of the public repository.

To deploy a future Worker update, push the code and manually run **Deploy private sync app** in GitHub Actions. The workflow reads `CLOUDFLARE_API_TOKEN` from GitHub Actions secrets and runs the build before deployment. That token is scoped to the Collect Everything Worker only.

Sign in at the Worker URL from each browser. If the private repository has no snapshot yet, the app will offer **Save first private backup** after you review the local vault. On iPhone, open the Worker URL in Safari and use **Share → Add to Home Screen**.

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

[Historical private-derived details removed; see current project documentation.]

To validate and refresh the static catalog file from the official card browser, run:

```sh
npm run catalog:fftcg
```

The importer reads the official filter list and complete card-browser response, verifies the expected release names, validates per-set totals and image hosts, then writes `public/fftcg-catalog.json`. It stops without writing if the official set list or response structure changes. Source reference: [Square Enix card browser](https://fftcg.square-enix-games.com/na/card-browser).

## Mario Sports Superstars amiibo cards

[Historical private-derived details removed; see current project documentation.]

Each card includes its character, sport, official number, a stable set-namespaced ID, and a verified original image URL. The source scans are from [Super Mario Wiki’s image category](https://www.mariowiki.com/Category:Mario_Sports_Superstars_images), and each URL has an individual file page for attribution. All 90 pages label the scans **Fair use scan**. Nintendo retains the underlying rights; public accessibility is not a redistribution license. Therefore, this repository stores links and image metadata only. It does not contain copied card artwork. The app uses its existing bounded browser cache for remote images viewed by the user.

[Historical private-derived details removed; see current project documentation.]

To refresh the machine-readable manifest, `npm run catalog:mario-sports-superstars` reads the MarioWiki category and MediaWiki image metadata, cross-checks each official card number against amiibo life, then fetches each original image URL sequentially with a descriptive user agent and a short pause. It verifies the response MIME type, image signature, source dimensions and license label, and unique SHA-256 hashes before writing `public/mario-sports-superstars-catalog.json`. It does not save image bytes. The manifest stores card-to-file-page mappings, original URLs, image sizes and hashes, source URLs, and the fair-use notice.

## Union Arena English catalog

The catalog uses the English (U.S./Canada) product filters in Bandai's [official Card Browser](https://www.unionarena-tcg.com/na/cardlist/?search=true), not the English Asia or Japanese listings. As of the catalog snapshot, it includes all 52 product filters that have card lists: 5,804 required card-number definitions and 1,151 additional parallel-art entries. This includes starter and advanced decks, booster releases, promotion cards, and release-event cards. Unreleased products without a card list are not guessed or added.

[Historical private-derived details removed; see current project documentation.]

Open the **Union Arena English catalog is ready** banner and choose **Add all sets** to add the catalog, then turn on only the products you want in **Manage sets**. The catalog stores card names and exact remote image URLs from Bandai; image files are not downloaded or committed. Card images load from Bandai's host and use the app's normal bounded offline image cache.

To re-check the official product filters and generate the static catalog file, run:

```sh
npm run catalog:union-arena
```

The importer validates the full current product-filter list and every returned card row, stops if Bandai changes the product list or response shape, and writes `public/union-arena-catalog.json`. The set catalog currently has 52 product filters and must be reviewed when Bandai adds or removes a product. Bandai's website carries a notice that its images, text, and data may not be reproduced without permission; this project keeps image files off-repository and references the official hosted URLs.

## Validate

```sh
npm test
npm run typecheck
npm run build
```
