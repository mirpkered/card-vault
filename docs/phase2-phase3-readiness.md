# Phase 2 catalog verification and Phase 3 pricing baseline

This report covers public catalog and application behavior only. It intentionally excludes private ownership records, item-level states, private preferences, and personal valuations.

## Public catalog verification

Historical public catalog audit results (counts are catalog definitions, not user inventory):

| Collection | Verified public catalog baseline | Known evidence limits |
|---|---:|---|
| Final Fantasy TCG | 34 sets; 4,422 required cards | Starter cards were checked against printed Opus prefixes; further source reconciliation may identify exceptions. |
| Magic: The Gathering — Final Fantasy | 17 groups; 1,392 paper printings, including 1,021 required and 371 optional | Several source-directory counts remain unresolved; no speculative card records were added. |
| Union Arena English | 52 groups; 5,804 required cards and 1,151 optional parallels | Language and release status are limited to the verified English catalog. |
| Invincible Keepsake | 1,209 checklist entries across two seasons | No verified individual card-face artwork was available; placeholders remain. |
| Naruto Kayou | 8 supported sets; 1,203 catalog entries | Some numbering remains difficult to verify from public sources. |
| Mario Sports Superstars | 90 catalog entries, numbered 001–090 | The catalog references individual card images; visual correspondence has not been exhaustively verified. |
| Super Rare Games | 171 releases across Nintendo Switch and Switch 2; 1,024 standard entries and 171 Holo variants | Release-level catalog exceptions are documented in the public catalog rules. |

The SNL DVD catalog remains an evolving research catalog. It excludes complete television seasons, bootlegs, and packaging-only duplicates.

## Phase 2 acceptance

**PASS WITH DOCUMENTED LIMITATIONS.** Stable identifiers, ownership-safe catalog migration, required/optional classification, and the established Super Rare Games Holo model provide a safe baseline. Research limitations remain for some specialty catalogs, artwork attribution, and historical source counts; they do not require speculative entries or ownership changes.

## Phase 3 pricing baseline

The current pricing integration supports exact Scryfall printing identifiers for eligible Magic: The Gathering — Final Fantasy printings. Values are labeled daily price references, stored separately from the vault, and are not presented as completed-sale prices. Pricing coverage for other collections remains unavailable until a provider offers suitable exact matching and permitted use.

Pricing refreshes occur while the app is opened or foregrounded. No scheduled job runs while the app is closed.

## Privacy boundary

Public catalog reports describe catalog definitions and source coverage only. Do not include private ownership totals, individual item states, personal valuations, private repository contents, or authentication material in public reports.
