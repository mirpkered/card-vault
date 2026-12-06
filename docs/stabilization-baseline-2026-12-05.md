# Collect Everything! stabilization baseline — 2026-12-05

## Scope and result

[Historical private-derived details removed; see current project documentation.]

[Historical private-derived details removed; see current project documentation.]

## Release candidate changes

[Historical private-derived details removed; see current project documentation.]

## Collection and artwork audit

[Historical private-derived details removed; see current project documentation.]

[Historical private-derived details removed; see current project documentation.]

### Final Fantasy TCG Starter cards

[Historical private-derived details removed; see current project documentation.]

### Super Rare Games workbook reconciliation

[Historical private-derived details removed; see current project documentation.]

[Historical private-derived details removed; see current project documentation.]

The following Switch releases are verified catalog additions outside the workbook’s 154-game coverage, not workbook discrepancies:

| SRG number | Release |
| --- | --- |
| #152 | Out of Sight |
| #153 | Savant - Ascent REMIX |
| #154 | Toree & Friends Collection |
| #155 | Home Safety Hotline |
| #156 | Bloodshed |
| #157 | Platypus Reclayed |
| #158 | Chained Echoes Complete Edition |
| #159 | Sticky Business |
| #160 | Little Misfortune |
| #161 | The Golden Idol Saga |
| #162 | Escape from Ever After |
| #163 | Wax Heads |
| #164 | KILL KNIGHT |

[Historical private-derived details removed; see current project documentation.]

[Historical private-derived details removed; see current project documentation.]

### New and announced products

The official Super Rare Games product feed currently verifies Switch card products through TC#164 and Switch 2 products through SW2 TC#04. Bundles and multi-pack listings are not separate sets. The on-demand parser uses individual card-pack listings and platform-aware IDs; gaps alone do not create releases. See [SRG catalog maintenance](srg-catalog.md).

Bandai’s official English source lists My Hero Academia UE25BT with a release date of December 11, 2026, after the December 5 audit cutoff. The Union Arena import therefore stops without changing the snapshot; this is a known upcoming source change, not a catalog import. See the [official UE25BT product page](https://www.unionarena-tcg.com/na/products/boosters/mha-1.php).

## Sync, data protection, and PWA

[Historical private-derived details removed; see current project documentation.]

## Known catalog/data limits

[Historical private-derived details removed; see current project documentation.]

## Repeatable validation

```sh
npm test
npm run typecheck
npm run lint
npm run build
npm run audit:artwork
```

For a small source sample check, run `npm run audit:artwork -- --remote --samples=2`. A temporary HTTP/server failure is reported as inconclusive and must not be treated as proof that a catalog URL is permanently invalid. Catalog builders remain source-specific and must be reviewed before accepting additions or removals.

Public image URLs are references, not redistribution permission. Rights remain with the publishers and artists; no remote card images were copied into the public repository during this pass.

## Release and production verification

[Historical private-derived details removed; see current project documentation.]