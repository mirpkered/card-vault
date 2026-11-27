# Collect Everything

Collect Everything is a local-first, image-focused collection manager for Cards, Media, and Misc collections. It runs as a standalone React + TypeScript + Vite PWA, is designed for iPhone portrait use, and remains usable on desktop. Kayou Naruto, Super Rare Games, Final Fantasy TCG, Union Arena, and Mario Sports Superstars catalogs are included. An empty **SNL DVDs** media collection is created without inventing titles, images, or quantities; add DVD titles as you reconcile your collection.

## Run locally

```sh
npm install
npm run dev
```

The app persists its vault in IndexedDB in the current browser. No account is required. The service worker caches the application shell and a bounded number of remote images for offline use.

## Use the app

- Choose Cards, Media, or Misc from the archive categories, then open a collection and set/list.
- Use **Manage sets** to turn releases on or off. Hidden sets and their inventory remain saved; only tracked sets appear in navigation and collection progress.
- Add cards, DVD titles, or other collectible items and track physically owned and duplicate quantities.
- The Gallery, List, and Checklist controls change presentation only. Search and status filters remain active across view changes.
- Completion counts unique item definitions that have at least one physically owned copy. Extra copies affect duplicate status and quantity, not completion.
- The Naruto Kayou catalog includes all eight North American sets listed by NarutoDB, with verified card names, catalog codes, and remote thumbnails. Review and apply the catalog update inside the app; your quantities and user-added images are preserved.
- Card details also accept user-provided image URLs. A URL marked “Verified” is stored with a timestamp; verify that it is the exact card before selecting that option.
- Super Rare Games uses one shared **Nintendo Switch releases** set. Each game stays identifiable with its own six card slots (Title, 1–5), separate Personal and Dupes quantities, and its original workbook completion marker for review.

## Data model

Data is stored as a versioned JSON envelope (`schemaVersion`, `updatedAt`, `catalog`). Catalog entity IDs are stable namespaced strings, such as `publisher:kayou`, `set:kayou-naruto-nrea02`, and `set:kayou-naruto-nrea02:01`. Series are assigned a Cards, Media, or Misc category; a series may be independent of a publisher or franchise. The schema keeps publishers, franchises, series, sets/lists, canonical collectible definitions, variants and image sources, ownership, and acquisition records distinct. Ownership uses Personal and Dupes quantities with an optional `variantId` for version-specific inventory. The legacy `incoming` field remains in the schema only to preserve older backups; it is no longer displayed or editable. An optional `duplicatesKnown: false` marks an unreported duplicate quantity; it is shown as unknown instead of zero. Each active set has a `tracked` flag, which controls whether it appears in navigation and progress without removing catalog or inventory records. Super Rare release names and workbook markers live on the six individual card definitions in the shared set. When older per-game sets are migrated, they remain archived in backup data while their card IDs, quantities, images, and acquisitions are retained. Final Fantasy Full Art printings are separate bonus card entries linked to their base card; they remain searchable and inventory-trackable but are excluded from required set completion. Completion counts unique required definitions with a physically owned copy in tracked sets, even when more than one version is owned. Cards may use rarity tiers, while media and misc items do not require rarity. Series may also store a release year, platform, and collection type; card definitions may store character and sport metadata. Migrations upgrade schema v0–v6 to v7 and ensure the blank SNL DVD collection if it is not present. Item identity uses the full namespaced ID, never a printed number or title alone.

`src/domain.ts` documents the TypeScript schema and validation rules. Schema migrations are centralized in `migrateVault`; increment `CURRENT_SCHEMA_VERSION` and add a migration before changing persisted structures. The shared `cards` JSON collection remains the current storage name for all catalog items to preserve existing backup compatibility; section/category metadata identifies the item type.

## Backup and import

- **JSON backup** includes the whole versioned catalog. Restore validates the schema, warns on conflicting overlapping records, and merges only non-conflicting IDs after confirmation. It never deletes records.
- **CSV export** contains `card_id,set_id,card_number,name,variant_id,personal,duplicates,duplicates_known`. Final Fantasy exports one row per trackable card version.
- **CSV import** requires `card_id,personal` and accepts optional `variant_id`, `duplicates`, and `duplicates_known` columns. It also reads the legacy `incoming` column from older exports. Older CSV rows without `variant_id` are treated as Normal for Final Fantasy cards. It accepts only known card and version IDs with non-negative whole quantities, and rejects malformed rows and duplicate card/version rows. It does not create card definitions.
- Keep a backup before moving browser profiles or devices. Clearing browser storage can remove the only local copy.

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

GitHub Pages and the Worker are different browser origins, so move existing Pages IndexedDB data with a JSON backup. Data is not sent to the private repository until you explicitly save the first backup. The app and Worker are configured for one owner and a single private JSON snapshot; this is not a multi-user or real-time collaboration service. The Worker accepts the current vault schema and migrates supported older snapshots before saving them.

## Import the Super Rare Games workbook

The importer reads the `Switch Games` sheet, requires its `Game`, `Card #`, `Personal`, and `Dupes` headers, checks every release for exactly six slots (Title and 1–5), validates quantities and namespaced IDs, and reads the literal green/yellow title fills. All games are imported into the single **Nintendo Switch releases** set; each title and its marker stay attached to its six card definitions. It preserves unmarked titles and unlabelled card notes without guessing at release numbers, rarities, or image URLs. It never saves changes to the source workbook.

Run the converter with Python 3, using the workbook path and a local-only output path:

```sh
python scripts/import_srg_workbook.py "/path/to/Super Rare Card Intentory.xlsx" private-data/card-vault-srg-import.json
```

The generated backup contains personal inventory data. `private-data/` is ignored by Git and is not part of the production build. In Collect Everything, use **Import** and select that JSON to merge the catalog into this browser’s IndexedDB. Conflicting local records stop the restore for review; unmatched records are retained. The converter reports marker mismatches and unmarked release titles, and the app preserves these source states for review. Card notes in the workbook are preserved verbatim as source notes.

## Naruto catalog and provisional inventory

The Naruto catalog is built from NarutoDB's [North American Kayou set list](https://narutodb.com/kayou/sets) and its eight full set pages: NRSA01 Heaven Scroll (159), NRSA02 Chapter Jin (172), NRSA03 Chapter Jin 3 (187), NREA01 Earth Scroll (132), NREA02 Earth Scroll 2 (133), NRCCNA Ninja Age (110), NRSA04 Chapter Jin 4 (186), and NREA03 Earth Scroll 3 (123). `python scripts/build_naruto_catalog.py` validates all set counts, rarity totals, unique namespaced IDs and card codes, promo labels, names, image hosts, and optional alignment with the local provisional inventory JSON before writing `public/naruto-catalog.json`. The checked-in public file contains catalog metadata and remote image URLs only; it never contains personal quantities.

The in-app Naruto review adds 1,202 unique card definitions and verified remote image links. NREA02 and NREA03 keep their current visibility choices; the other six sets start hidden and can be enabled individually under **Manage sets**. New catalog entries start without ownership. Applying the update fills verified names and printed codes where the imported checklist has provisional values, while preserving all existing card IDs, Personal and Dupes quantities, custom names, and user image variants. NarutoDB continues to host the thumbnails, which the app caches after viewing.

The inventory converter reads the JSON and CSV members of the user-supplied ZIP, checks every card ID, status, quantity, rarity position, set total, and CSV/JSON match, then writes a schema-v2 backup under `private-data/` for the app's **Import** control:

```sh
python scripts/import_naruto_package.py "/path/to/card-vault-naruto-import-package.zip" private-data/card-vault-naruto-import.json
```

The generated inventory backup stays local and contains personal data. `private-data/` is ignored by Git and excluded from the production build. The app keeps imported ownership quantities separate from the public catalog definitions and image links.

## Final Fantasy TCG catalog

The catalog is built from all 34 release filters currently shown in the [Square Enix official Card Browser](https://fftcg.square-enix-games.com/na/card-browser). The checked-in JSON contains 4,404 set-specific definitions from 4,391 browser records, including the same printed code in separate sets when Square Enix assigns it to multiple releases. IDs include the release namespace. The import includes official names, rarity values when provided, and exact remote image URLs; image files are not downloaded or copied into this repository. Eight entries lack an English name or rarity in the browser and remain identified by their official card codes.

Each base definition has separately trackable **Normal** and **Foil** versions. When Square Enix provides a separate full-art image, **Full Art** appears as its own optional card entry linked to the base card. It has separate Personal and Dupes quantities, stays visible in the set, and does not add to required set completion. Owning Normal or Foil satisfies the base card; owning Full Art alone does not. Other identified printings such as Special and Noir remain separately trackable versions. When Square Enix does not provide a foil-specific image, the Foil version uses the Normal image and clearly notes that the finish cannot be seen there. Existing unversioned quantities are associated with Normal on the first update without changing their counts. Dashboard progress counts each required card once.

On the app, review the **Final Fantasy TCG catalog is ready** banner and select **Add all releases**. The operation adds the Square Enix publisher, Final Fantasy franchise, Final Fantasy TCG series, sets, base card definitions, optional Full Art entries, trackable versions, and official image links. Normal and Foil stay as version buttons on the base card. A Full Art entry has its own quantity controls and is labeled optional. Only Memories of Life is tracked by default; use **Manage sets** to turn on other releases when you want to chase them. Turning a set off does not delete cards or ownership. The import contains no personal quantities and preserves existing quantities, explicit set visibility choices, and user-provided images. Existing overlapping records that no longer match the source pause the update for review.

To validate and refresh the static catalog file from the official card browser, run:

```sh
npm run catalog:fftcg
```

The importer reads the official filter list and complete card-browser response, verifies the expected release names, validates per-set totals and image hosts, then writes `public/fftcg-catalog.json`. It stops without writing if the official set list or response structure changes. Source reference: [Square Enix card browser](https://fftcg.square-enix-games.com/na/card-browser).

## Mario Sports Superstars amiibo cards

The catalog contains the 90 Mario Sports Superstars amiibo cards, numbered 001–090. The order and character/sport pairs are cross-checked against [amiibo life](https://amiibo.life/amiibo/mario-sports-superstars); the cards cover 18 characters and Soccer, Baseball, Tennis, Golf, and Horse Racing. The collection metadata identifies Nintendo as publisher, 2017 as release year, Nintendo 3DS as platform, and Nintendo amiibo cards as the collection type. The set starts tracked.

Each card includes its character, sport, official number, a stable set-namespaced ID, and a verified original image URL. The source scans are from [Super Mario Wiki’s image category](https://www.mariowiki.com/Category:Mario_Sports_Superstars_images), and each URL has an individual file page for attribution. All 90 pages label the scans **Fair use scan**. Nintendo retains the underlying rights; public accessibility is not a redistribution license. Therefore, this repository stores links and image metadata only. It does not contain copied card artwork. The app uses its existing bounded browser cache for remote images viewed by the user.

The app presents a review banner. Selecting **Add all 90 as owned** adds the collection and exact image links, seeds Personal = 1 only for cards that have no ownership row, and leaves the duplicate quantity marked unknown. If the earlier 90-card checklist is already present, the importer reconciles its stable card IDs in place and does not add a duplicate set. Reapplying the catalog preserves any existing zero or edited quantities, user images, card names, and set visibility. Character and sport filters combine with the existing status and search filters, regardless of gallery/list/checklist view.

To refresh the machine-readable manifest, `npm run catalog:mario-sports-superstars` reads the MarioWiki category and MediaWiki image metadata, cross-checks each official card number against amiibo life, then fetches each original image URL sequentially with a descriptive user agent and a short pause. It verifies the response MIME type, image signature, source dimensions and license label, and unique SHA-256 hashes before writing `public/mario-sports-superstars-catalog.json`. It does not save image bytes. The manifest stores card-to-file-page mappings, original URLs, image sizes and hashes, source URLs, and the fair-use notice.

## Union Arena English catalog

The catalog uses the English (U.S./Canada) product filters in Bandai's [official Card Browser](https://www.unionarena-tcg.com/na/cardlist/?search=true), not the English Asia or Japanese listings. As of the catalog snapshot, it includes all 52 product filters that have card lists: 5,804 required card-number definitions and 1,151 additional parallel-art entries. This includes starter and advanced decks, booster releases, promotion cards, and release-event cards. Unreleased products without a card list are not guessed or added.

Each required card has separate **Normal** and **Foil** quantities. The official list does not provide foil-specific images, so the Foil control uses the exact listed card image and says the finish is not shown. Bandai's parallel-print rows are represented as optional **Full Art · P1/P2…** entries with separate ownership quantities, excluded from set completion. When a product lists only a parallel print for a card number, that print stays the required entry; extra parallel prints remain optional. All product sets start turned off, and the update adds no ownership quantities.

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
