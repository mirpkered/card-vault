# Super Rare Games catalog

This document describes how Collect Everything! stores and updates Super Rare Games trading card releases.

## Catalog hierarchy and IDs

The series ID is `series:srg-switch`. It contains two platform collections:

| Platform | Parent set ID | Release-number source |
| --- | --- | --- |
| Nintendo Switch | `set:srg-switch:nintendo-switch-releases` | Official `TC#` number |
| Nintendo Switch 2 | `set:srg-switch:nintendo-switch-2` | Official `SW2 TC#` number |

Each game is a release set below exactly one platform parent. Release IDs include platform, official release number, and a normalized game-title slug, for example `set:srg-switch:nintendo-switch:tc-152-out-of-sight`. Switch #001 and Switch 2 #001 therefore cannot collide. Two games that share an official number have separate set IDs and card IDs but retain the same displayed number. The UI formats numbered titles as `#001 - Game Title` and sorts numerically; ties use the game-title order represented in the official combined product name.

Migrated workbook card IDs are retained even when their old aggregate set is replaced by per-game child sets. Archived source rows, tracked state, ownership, Holo values, source markers, image variants, and image URLs are retained. `src/srgLegacyReleaseCorrections.ts` reconciles the 154 legacy release names against Super Rare Games' official Switch release catalog and trading-card pages. It assigns official numbers #001–#151 and applies verified title corrections without changing card IDs or ownership. The legacy games that share one card release number remain separate sets under #052, #093, and #112. For products with separate official numbers such as #107/108, each game keeps its own number. The combined Dark Deity record remains one #147 set with `sourceVerification: "review"`; no ownership is split or inferred. A legacy source title without a verified mapping stays in place and is flagged for review rather than guessed.

## Card structure and completion

Every Switch and Switch 2 release uses catalog metadata declaring:

```json
{
  "titleCard": true,
  "numberedCards": ["1", "2", "3", "4", "5"],
  "holoNumbers": ["5"]
}
```

The Title Card and cards #1–#5 each have their own regular `Owned` value. Card #5 additionally permits an independent `Holo` value. The Title Card is one of the six required standard cards. Standard completion is owned regular definitions / 6; Holo progress is owned Holo variants / 1; Holo-inclusive completion counts all seven collectible versions. These measures are independent per release and platform. A release excluded from tracking or marked archived does not contribute to active progress.

The generator, manual form, discovery import, validator, and tests all use this structure. New definitions have no ownership row and therefore start Missing. Idempotent re-imports do not reset ownership.

## Official source and on-demand updates

The `src/srgCatalogManifest.ts` manifest contains official product names, numbers, release dates, and direct product URLs for the initial releases. Source verification date: 2026-11-30. It seeds new installs and is merged idempotently into older supported snapshots during migration. The legacy reconciliation file records the earlier official number/title/source URL for each existing release; source URLs point to official SRG product pages, with official trading-card listings used where a multi-game pack establishes a shared card number.

The on-demand updater calls `fetchSrgOfficialCatalog` in the browser and reads Super Rare Games' public Shopify all-products feed directly:

* `https://superraregames.com/collections/all/products.json?limit=250`

The official feed currently allows anonymous cross-origin browser reads, so this request sends no credentials, cookies, or vault data. The dedicated trading-card and Switch 2 collections can lag newly listed releases, so discovery uses the broader structured product feed and filters it to individual card-product title formats. Shopify's public feed sometimes omits `Link` pagination headers; the browser advances through full 250-item pages with the `page` query parameter and stops at the first shorter page, with a four-page safety limit. HTTP 429 and server errors are retried up to twice, respecting `Retry-After` up to five seconds. Duplicate product records are deduplicated by product identity. The parser accepts individual `TC#` and `SW2 TC#` trading-card listings, including sold-out listings. It ignores regular game products, bundles (`MTC`), and products that do not match an individual card-pack title. Known single-game titles containing ampersands are allowed; unrecognized multi-game/shared-number syntax and conflicting product pages are presented for review rather than silently imported. Failed requests do not write to the catalog. A same-origin Worker route remains available for server-side diagnostics, but Cloudflare egress currently receives intermittent HTTP 429 responses; the app does not depend on that route.

The UI compares discovered release identities against existing platform/game sets and allows individual additions, catalog-detail updates, or adding all verified new releases. New entries default Missing. Potential number gaps are warnings only; the application never infers a release or creates cards solely from a gap. `srgCatalogLastCheckedAt` is stored in the versioned vault and follows backup/restore and private synchronization.

As of 2026-11-30, official product pages confirmed Switch #152–#164 and Switch 2 #001–#004. Current official collection listings contained no verified later numbered card products. The parser will reveal later listings on a subsequent check without a client release. Numbering gaps and product title conflicts remain review tasks, never implicit changes.

## Shared-number products and unresolved records

If one official product represents multiple games, each game is a separate set with its official number. The parser currently recognizes the verified shared products for Wargroove 1 + 2, Happy Game/Pilgrims, Monster Camp/Monster Roadtrip, and Dark Deity 1 & 2. Existing Switch #147 Dark Deity data is one combined six-card set; its two new per-game mappings are flagged for review instead of splitting or duplicating user-owned card records. Resolve that manually only after the individual card identities can be mapped without ambiguity.

## Reviewed migration warnings

Warnings are derived from immutable migration backup records and use a stable ID based on warning type and card ID. The user can navigate to and inspect the collectible, then acknowledge the warning. Acknowledgments are kept in `ownershipMigrationAcknowledgments`, included in schema-v9 JSON backup/restore, and unioned during supported sync merges. Acknowledgment changes no ownership and does not delete the migration backup. Only unresolved warnings appear in the dashboard.

## Images and rights

Every imported release retains an official product URL. Product/pack photography is not assigned to the Title Card or numbered-card definitions because a pack listing image cannot verify an exact card face or which slot it represents. These entries use the normal missing-image placeholder until an exact image is verified. Do not scrape, bulk-download, or redistribute card art without permission from the relevant rights holder. User-provided images remain supported by the existing image model.

## Validation when changing the catalog

Run `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build`. The SRG tests cover platform-aware identity, six-card generation including the Title Card, independent Holo state, idempotent insertion, historical ownership preservation, shared release numbers, discovery parsing, duplicate-product review, numbering-gap hints, migration warning acknowledgment, and source URL validation. Worker tests cover feed success, cache behavior, and failure handling.
