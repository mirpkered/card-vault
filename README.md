# Collect Everything!

Collect Everything! is a local-first, image-focused collection completion tracker for Cards, Media, and Misc collections. It is a standalone React + TypeScript + Vite Progressive Web App, optimized for iPhone portrait use while remaining functional on desktop. Kayou Naruto, Super Rare Games, Final Fantasy TCG, Magic: The Gathering — Final Fantasy, Union Arena, Mario Sports Superstars, and Keepsake Invincible card catalogs are included. An empty SNL DVDs media collection is created without inventing titles or artwork.

## Run locally

```sh
npm install
npm run dev
```

The app stores the versioned vault in the current browser's IndexedDB. No account is required. The service worker caches the application shell and a bounded number of remote images for offline use.

## Installed PWA updates

Production builds display a 12-character Git commit ID in **Local Settings**. The app checks for updates at startup, when it returns to the foreground, after connectivity returns, and hourly while visible. Automatic checks are throttled; the settings panel also provides **Check for updates**.

The service worker keeps a stable URL and receives the 12-character production build ID in its generated script contents. This is necessary because an older installed app can only request the service-worker URL it already knows. Each app shell cache is also versioned by that build ID. The first update migrates installations using the legacy `collect-everything-v9` cache: the new shell is cached, viewed remote images are copied into the new app-owned cache, and only Collect Everything caches are removed. This one-time migration activates without requiring the old app's update UI. Close and reopen the Home Screen app once so it loads the migrated shell. Later deployments wait for **Update now**; **Later** defers the reload. Applying an update is disabled while the local vault is saving or GitHub sync is checking/saving. IndexedDB and private inventory data are not part of service-worker cache cleanup.

The new shell and its hashed JavaScript/CSS bundles are precached together so a successfully installed build can launch offline. If the network is unavailable during an update check, the existing installed app remains usable and retries after reconnection.

## Use the app

- Choose Cards, Media, or Misc, then open a collection and set/list.
- Use **Manage sets** to include or hide releases. Hidden sets and their ownership remain saved; only tracked sets appear in navigation and progress.
- Use the image-first Gallery, compact List, or Checklist view. Search, filters, and ownership are independent of the selected view.
- Every collectible has one **Owned** checkbox. Checking it marks that definition Owned; clearing it marks it Missing. Changes save immediately.
- Super Rare Games card #5 also has an independent **Holo** checkbox. Owned is the regular card; Holo tracks the Holo version. Either, both, or neither may be checked. Every new SRG release automatically gets the Holo control on slot 5.
- SRG progress shows standard completion across the six regular cards, Holo-inclusive completion across seven collectible versions, and Holo progress.
- Normal/Foil controls on Final Fantasy TCG and Union Arena cards select artwork only. Their shared required card has one Owned status. Full Art or parallel print entries are separate optional collectibles and do not add to standard set completion.
- **Bulk ownership** applies to all items in the tracked sets of the selected collection. Marking items Missing asks for confirmation. Bulk actions change standard Owned status only and preserve any Holo value.
- Add a verified image URL or a user-provided image URL from the card detail view. A verified URL should be checked against the exact collectible first.

## Ownership and catalog schema

`src/domain.ts` defines the TypeScript model and validation. JSON backups use a versioned envelope: `schemaVersion`, `updatedAt`, and `catalog`, plus ownership and catalog migration archives, acknowledgments, and optional Super Rare Games workbook review decisions. Schema v10 migrates v9 vaults without changing existing Owned/Holo values; removed non-existent Title Card definitions are preserved in a recoverable catalog migration archive.

The catalog separates publishers, franchises, series, sets/lists, canonical collectible definitions, image variants and sources, and ownership. IDs are stable and namespaced, for example `publisher:kayou`, `set:kayou-naruto-nrea02`, and `set:kayou-naruto-nrea02:01`. A card number or title is never a global ID. Sets need not define rarity.

Canonical ownership is one record per collectible:

```json
{ "cardId": "set:example:001", "owned": true, "updatedAt": "..." }
```

An absent ownership record is Missing. Extra artwork variants do not create additional ownership states. The only current variant-ownership exception is SRG card #5, whose record may also contain:

```json
{ "variantOwnership": { "variant:super-rare-games:holo": true } }
```

The Holo key is valid only for card number 5 in a release set below either stable SRG platform collection. Eligibility depends on the Super Rare series ID, platform parent, release-set metadata, and numbered slot, not display names or array order. No other variant controls are exposed.

Standard progress counts unique required collectible definitions: Owned entries / required entries. Duplicates, artwork variants, or quantities do not affect completion. Optional Full Art entries remain collectible and searchable but are excluded from required set totals. Super Rare Games standard progress normally counts the Title Card and cards #1–#5 (6 total) per release. Nintendo Switch releases #001 Human: Fall Flat and #002 The Flame in the Flood are verified exceptions with no Title Card and therefore require five regular cards. Full completion adds the independent card #5 Holo (normally 7 total; 6 for those two exceptions); Holo progress is also shown separately. Switch and Switch 2 progress remain independent, with a combined parent total available.

**Permanent architecture rule:** future collections use the shared Boolean Owned model. Do not add Personal, duplicate, incoming, quantity, or version-specific ownership fields or controls without explicit approval. Future artwork variants select a representation, not extra ownership. A collection-specific owned variant must be explicitly modeled and validated like the SRG Holo exception, keyed by stable IDs.

## Migration and data preservation

`migrateVault` upgrades supported older schemas through v9. Before IndexedDB replaces an older active vault, it stores the exact pre-migration value once under `before-ownership-v8`; the converted vault also keeps the original ownership and acquisition rows in `ownershipMigrationBackups`. Repeating migration does not reset later edits, and the same source snapshot is not archived twice. Reviewed migration warnings can be acknowledged by stable warning ID; the acknowledgment syncs and appears in JSON backups while the original migration rows remain recoverable.

Migration rules:

- Legacy Personal 0 becomes Missing; Personal 1 or more becomes Owned.
- Incoming-only records remain Missing. Incoming never implies physical ownership.
- Duplicate-only records remain Missing because a duplicate count does not prove a base copy is present. They are flagged for review and the source rows remain recoverable in the JSON backup.
- Personal ownership plus Incoming becomes Owned.
- Explicit Holo ownership is preserved only for eligible SRG card #5 records. Duplicate quantities never imply Holo. Missing Holo data defaults to unchecked.
- Contradictory saved Holo values are reported; the last saved value is used while the original rows remain archived.

Invalid or conflicting records stop import/sync review rather than overwriting the vault. Retired fields may appear only in migration archives or while reading a legacy import; they are rejected from active v9 ownership data.

## Backup, restore, and CSV

- **JSON backup** exports the complete versioned catalog, Boolean ownership, SRG Holo ownership, and any migration archives. Restore validates schema and catalog identity, reports overlapping differences for review, and merges without deleting records.
- **CSV export** has one row per collectible and columns `card_id,set_id,card_number,name,owned,holo`. `holo` is populated only for eligible SRG card #5. Retired quantities are not exported.
- **CSV import** accepts the canonical Boolean format and older quantity-based CSV exports. Legacy rows are grouped by collectible ID; only Personal > 0 makes a collectible Owned. Incoming and duplicate-only rows do not. Old source rows are archived, ambiguous duplicate-only records are called out, and explicit Holo values remain independent. Imports update known catalog items only.
- New manual items and catalog-added definitions default to Missing, unless an explicit first-time ownership confirmation is part of that catalog import. Reapplying a catalog preserves existing Owned/Missing and Holo choices.
- Back up before moving browser profiles or clearing browser storage.

## Super Rare Games catalog

Super Rare Games has one parent collection with independent **Nintendo Switch** and **Nintendo Switch 2** platform sets. Existing Switch releases #001–#151 are reconciled to official release numbers and titles during the supported schema migration; new verified releases include Switch #152–#164 and Switch 2 #001–#004. New entries start Missing. Each release has cards #1–#5 and normally a Title Card; confirmed exceptions are Switch #001 Human: Fall Flat and Switch #002 The Flame in the Flood. Card #5 also supports independent Holo ownership. Games that share one official card release number remain separate game sets under that number, each with its own cards, ownership, and progress. The existing combined Dark Deity set remains flagged for review and is not split. See [docs/srg-catalog.md](docs/srg-catalog.md) for the legacy correction map and source details.

Use **Check for New Releases** to query public Shopify product feeds through the same-origin Worker API. Individual trading-card listings, including sold-out listings, can be previewed and added; game products, bundles, and multi-pack listings are excluded. Possible numbering gaps are review hints only and never generate records. **Add New Card Set** is the manual fallback. Catalog additions preserve existing set/card IDs and ownership, and new definitions default to Missing. The app stores the last successful check time locally and in sync snapshots. See [docs/srg-catalog.md](docs/srg-catalog.md) for schema, identity, source, and maintenance details.

Only official product source URLs and metadata are stored. Pack/product photography is not assigned to individual card records because it does not verify the exact card face; missing images use the existing placeholder. Official imagery remains copyrighted by its respective rights holders and should not be copied into this repository without permission.

## Tests and build

```sh
npm test
npm run typecheck
npm run lint
npm run build
```

`npm test` runs the Vitest suite, a Node service-worker lifecycle simulation (including the legacy v9 cache transition), and the Python importer tests for Super Rare workbook and Naruto package conversion. `npm run lint` checks the application, worker, and scripts with ESLint.

`npm run audit:artwork` checks public catalog image references, duplicate IDs, and local image paths; add `-- --remote --samples=2` to make a small, rate-limited image-response sample. See [the 2026-12-05 stabilization and reconciliation report](docs/stabilization-baseline-2026-12-05.md) for the audited catalog totals, known limits, and production baseline.

Before migrating an external backup, run `npm run audit:vault-migration -- path/to/backup.json`. It applies the migration in memory, validates the result, checks that unrelated Owned/Holo values remain identical, and prints aggregate counts only; it does not write to the supplied file.

See [the Phase 2 verification and Phase 3 pricing report](docs/phase2-phase3-readiness.md) for this release’s catalog gate and [market pricing notes](docs/market-pricing.md) for provider coverage and calculation limits.

## GitHub Pages and PWA

The `.github/workflows/deploy.yml` workflow builds and publishes the `main` branch to GitHub Pages. The Vite base path matches the stable `card-vault` repository URL. On iPhone, open the app in Safari and use **Share → Add to Home Screen**.

## Private GitHub sync

The app and `/api/*` are served from the Collect Everything Cloudflare Worker, following the Resale Tracker pattern. GitHub Device Flow is restricted to the configured owner and private data repository. Expiring GitHub tokens are encrypted in a secure, HTTP-only session cookie; tokens are not stored in this public repository. API paths bypass service-worker caching.

After the first private backup is explicitly approved, GitHub is the master copy. Connected devices load newer saves and send edits through the revision-checked sync API. A device copy is saved locally before a remote refresh replaces it. Sync conflicts are reviewed before choosing which same-ID record to keep. Older private snapshots are passed through the schema migration layer before they are used.

Sync status separates device offline, temporary service outage, expired authentication, configuration errors, revision conflicts, and malformed responses. A failed check or save leaves the local vault intact and does not advance the last-confirmed timestamp. Transient outages receive up to four bounded automatic retries, respect `Retry-After`, and retry again on app foreground or restored connectivity. If startup cannot reach the Worker before reading the existing GitHub session, Retry sync rechecks the service and session before reading the private copy.

The sync panel distinguishes three recovery sources: **Current device inventory** is saved to IndexedDB before download and includes pending edits; **Last confirmed GitHub copy** is the most recently read or confirmed private snapshot; **Previous device recovery copies** are separate snapshots saved before a remote refresh or conflict review. Same-record changes require an explicit choice. Different ownership edits are merged against a compact last-confirmed ownership checkpoint, including explicit Missing reversals and independent SRG Holo state. The checkpoint contains only ownership and revision metadata, not another copy of the full catalog. Backups contain schema, revision, and timestamp metadata, and exclude credentials.

The public Pages origin and the Worker origin have separate browser storage. Use a JSON backup to move a Pages-only vault into the Worker app. The app remains usable locally without GitHub authentication. Sync deployment is separate from the static Pages workflow; do not deploy Worker changes without authorization.

## Super Rare Games workbook import

The Python importer reads the `Switch Games` worksheet, requires the `Game`, `Card #`, `Personal`, and `Dupes` headers, checks each release has Title and cards 1–5, reads the green/yellow title formatting, and validates namespaced card IDs. Its schema-8 transfer package groups cards under the historical Nintendo Switch parent; importing it into the app migrates cards into separate per-game release sets while preserving the original card IDs and ownership. The workbook is not modified. Original quantity columns are stored only in the migration archive, while active ownership uses `Personal > 0` as Owned. Duplicate-only rows remain Missing and are reported for review.

The workbook is historical import evidence, not a competing ownership source. The comparison view separates actionable marker conflicts, unmarked rows retained for history, releases outside workbook coverage, and resolved conflicts. Only unresolved conflicts between a green/yellow marker and current card-level Owned values contribute to the warning count. A blank Personal cell remains Missing; a game-level green fill never marks a card Owned. Newly detected conflicts are remembered without changing ownership; if an Owned update later resolves one, it remains in the audit as resolved. Review and reopen decisions sync with the versioned vault, take precedence over automatic history records, and never delete the original migration backup.

```sh
python scripts/import_srg_workbook.py "/path/to/Super Rare Card Intentory.xlsx" private-data/card-vault-srg-import.json
```

`private-data/` is Git-ignored and excluded from production builds. In the app, use **Import** and select the generated JSON. The converter retains raw marker, row, and duplicate-only findings for the app's categorized audit; only an unresolved marker-versus-ownership conflict is shown as an actionable warning.

## Naruto catalog and inventory

The public Naruto catalog is built from NarutoDB's North American Kayou set list and eight set pages. `python scripts/build_naruto_catalog.py` validates expected set counts, rarity totals, IDs, numbers, names, and image hosts before writing `public/naruto-catalog.json`. The public file contains catalog metadata and remote image URLs, not ownership.

The Naruto update adds all eight sets and verified card definitions. The current snapshot contains 1,203 cards: the NRSA04 source list now includes the separately numbered `NRSA-PR-022` promo alongside its 186 numbered-set entries. This promo is sourced as NRSA04 by NarutoDB and cross-listed by specialist checklists; the catalog keeps its printed promo identity and rarity. NREA02 and NREA03 retain their visibility choices; other sets start hidden. New definitions are Missing. The provisional inventory converter validates the user-provided ZIP and emits a schema-8 transfer backup with Boolean ownership and a private legacy source archive; the app migrates it to the current schema on import:

```sh
python scripts/import_naruto_package.py "/path/to/card-vault-naruto-import-package.zip" private-data/card-vault-naruto-import.json
```

The source package can contain incoming quantities; they remain Missing and are preserved only in the migration archive. The converter does not verify provisional names, printed codes, rarities, or images.

## Final Fantasy TCG

The catalog includes all 34 release filters in the Square Enix [official Card Browser](https://fftcg.square-enix-games.com/na/card-browser), with 4,422 set-specific card definitions from 4,391 browser records plus 18 Starter cards missing from the browser response. Starter cards are assigned to numbered Opus sets by printed card-number prefix, including Opus 17, 21, and 27. Existing Opus 21 card IDs are retained during their move from the Dissidia product set into Beyond Destiny. Normal/Foil controls select artwork on one required collectible and share its Owned checkbox. Full Art entries are separate optional collectibles excluded from required progress. The catalog stores verified remote links, not downloaded image files. Only Memories of Life is tracked by default; use **Manage sets** to enable other releases. See [the Starter reconciliation report](docs/fftcg-starter-reconciliation.md) for before/after counts and source notes.

Refresh from the source with:

```sh
npm run catalog:fftcg
```

## Mario Sports Superstars amiibo cards

The catalog has 90 cards numbered 001–090, covering 18 characters across Soccer, Baseball, Tennis, Golf, and Horse Racing. The numbering and character/sport pairs are cross-checked against [amiibo life](https://amiibo.life/amiibo/mario-sports-superstars). Each card uses a stable namespaced ID and verified original image URL from its individual [Super Mario Wiki file page](https://www.mariowiki.com/Category:Mario_Sports_Superstars_images). The source labels the scans “Fair use scan.” Nintendo retains the artwork rights; public access is not an unrestricted redistribution license, so image bytes are not copied to this repository.

The initial catalog import can apply the previously confirmed all-owned state once. Existing ownership rows (including Missing) are preserved; once the collection has ownership initialized, subsequent catalog refreshes leave new entries Missing until explicitly checked.

## Union Arena English catalog

The catalog uses Bandai's English U.S./Canada [official Card Browser](https://www.unionarena-tcg.com/na/cardlist/?search=true), not Japanese or English Asia listings. The snapshot includes 52 products with card lists, 5,804 required definitions, and 1,151 optional parallel-art entries. Product sets start hidden. Normal/Foil choose artwork for the same required card and its single Owned checkbox. Parallel prints are separate optional collectible entries and remain excluded from set completion.

Refresh the source snapshot with:

```sh
npm run catalog:union-arena
```

## Invincible Keepsake trading cards

The catalog contains one definition for each row in Keepsake’s official [Season 1 checklist](https://docs.google.com/spreadsheets/d/1pM_9dfHehDdZ1g30NybcWQi05eywnrkm/edit) (601 entries) and [Season 2 checklist](https://docs.google.com/spreadsheets/d/1KapN8dGAxHhqDWiyQAnrRto-M2WKef6Z/edit) (608 entries). Base cards, inserts, autograph cards, relics, and other listed checklist entries are included once. Color/finish parallel columns are intentionally not separate collectibles. The two season sets are tracked by default and every new card begins Missing; applying the catalog never changes an existing Owned status.

The official checklist files do not provide verified individual card-face images. The app uses its missing-image placeholder instead of assigning representative product photos to card entries. Image URLs can be added in the card detail view only after confirming the image matches that exact card. No copyrighted artwork files are copied into this repository.

Regenerate the public, ownership-free catalog snapshot with:

```sh
npm run catalog:invincible
```

The importer reads only the number, name, and card-type columns from the two Keepsake sheets. It validates the current 601/608 row totals and stable identities, and stops without writing if the published checklist structure changes. The in-app review links both Keepsake product pages and checklists before adding the two sets.


## Magic: The Gathering — Final Fantasy

The scoped MTG catalog contains individual physical paper-card printings only; sealed products are never collectible entries. See [the catalog scope, sources, discrepancy notes, and refresh procedure](docs/mtg-final-fantasy-catalog.md). The reproducible Scryfall snapshot builder is `npm run catalog:mtg`; normal app use reads the static catalog and does not make live API requests.

## Market estimates and collection value

The initial pricing integration covers exact Scryfall printings in tracked Magic: The Gathering — Final Fantasy sets. Prices refresh automatically when the app starts, returns to the foreground, or reconnects after a day has elapsed, and can be refreshed manually. The current cache stays in that browser’s IndexedDB, separate from ownership, GitHub sync, and backups. The calculation and provider limits are documented in [market pricing and valuation](docs/market-pricing.md).
