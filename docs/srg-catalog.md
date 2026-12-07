# Super Rare Games catalog

This document describes how Collect Everything! stores and updates Super Rare Games trading card releases.

## Catalog hierarchy and IDs

The series ID is `series:srg-switch`. It contains two platform collections:

| Platform | Parent set ID | Release-number source |
| --- | --- | --- |
| Nintendo Switch | `set:srg-switch:nintendo-switch-releases` | Official `TC#` number |
| Nintendo Switch 2 | `set:srg-switch:nintendo-switch-2` | Official `SW2 TC#` number |

Each game is a release set below exactly one platform parent. Release IDs include platform, official release number, and a normalized game-title slug, for example `set:srg-switch:nintendo-switch:tc-152:out-of-sight`. Switch #001 and Switch 2 #001 therefore cannot collide. Two games that share an official number have separate set IDs and card IDs but retain the same displayed number. The UI formats numbered titles as `#001 - Game Title` and sorts numerically; ties use the game-title order represented in the official combined product name.

[Historical private-derived details removed; see current project documentation.]

## Card structure and completion

Every release uses catalog metadata declaring:

```json
{
  "titleCard": true,
  "numberedCards": ["1", "2", "3", "4", "5"],
  "holoNumbers": ["5"]
}
```

[Historical private-derived details removed; see current project documentation.]

[Historical private-derived details removed; see current project documentation.]

## Official source and on-demand updates

The `src/srgCatalogManifest.ts` manifest contains official product names, numbers, release dates, and direct product URLs for the initial releases. Source verification date: 2026-11-30. It seeds new installs and is merged idempotently into older supported snapshots during migration. The legacy reconciliation file records the earlier official number/title/source URL for each existing release; source URLs point to official SRG product pages, with official trading-card listings used where a multi-game pack establishes a shared card number.

The on-demand updater calls `fetchSrgOfficialCatalog` in the browser and reads Super Rare Games' public Shopify all-products feed directly:

* `https://superraregames.com/collections/all/products.json?limit=250`

[Historical private-derived details removed; see current project documentation.]

[Historical private-derived details removed; see current project documentation.]

As of 2026-11-30, official product pages confirmed Switch #152–#164 and Switch 2 #001–#004. Current official collection listings contained no verified later numbered card products. The parser will reveal later listings on a subsequent check without a client release. Numbering gaps and product title conflicts remain review tasks, never implicit changes.

## Historical workbook reconciliation

[Historical private-derived details removed; see current project documentation.]

The comparison groups by stable release-set ID, not display title or array position. It classifies results as:

[Historical private-derived details removed; see current project documentation.]

The collector can open each affected card, use its existing Owned control, and separately mark the historical conflict reviewed. Marking a discrepancy reviewed changes only its audit decision. It never changes Owned or Holo. The first time an actionable conflict is detected, an automatic `noticed` audit record is saved so an ownership correction can move it into resolved history. Explicit review or reopen actions always take precedence over automatic observations when devices synchronize. These records are stored as optional `srgWorkbookReviewDecisions`, included in JSON backups and synchronization; merge retains the latest explicit `updatedAt` decision by stable discrepancy ID. Reopening a decision restores the warning when the marker still conflicts. The original ownership migration archive remains untouched.

[Historical private-derived details removed; see current project documentation.]

## Shared-number products and unresolved records

[Historical private-derived details removed; see current project documentation.]

## Reviewed migration warnings

Warnings are derived from immutable migration backup records and use a stable ID based on warning type and card ID. The user can navigate to and inspect the collectible, then acknowledge the warning. Acknowledgments are kept in `ownershipMigrationAcknowledgments`, included in JSON backup/restore, and unioned during supported sync merges. Acknowledgment changes no ownership and does not delete the migration backup. Only unresolved warnings appear in the dashboard.

## Images and rights

[Historical private-derived details removed; see current project documentation.]

## Validation when changing the catalog

[Historical private-derived details removed; see current project documentation.]