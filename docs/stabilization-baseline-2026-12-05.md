# Collect Everything! stabilization baseline — 2026-12-05

This document records public application and catalog status only. Private ownership totals, item-level states, and private inventory data are intentionally excluded.

## Scope and result

The stabilization work focused on ownership-safe schema migration, private sync recovery, installed PWA updates, collection navigation, catalog validation, and a local pricing cache separated from the vault.

## Public catalog and artwork audit

| Collection | Catalog status | Artwork status |
|---|---|---|
| Final Fantasy TCG | Numbered Opus catalog with Starter card prefix checks | Remote references audited structurally; exact visual matches require source review. |
| MTG — Final Fantasy | Paper card printing catalog with required and optional printings | Scryfall references; no sealed products are checklist entries. |
| Union Arena English | Released English catalog with required cards and optional parallels | Individual image references are checked; missing references use the app placeholder. |
| Invincible Keepsake | Two season checklists | No verified individual card-face art; placeholders are intentional. |
| Naruto Kayou | Supported North American Kayou sets | Remote references are checked structurally; source numbering limitations are documented. |
| Mario Sports Superstars | Official 90-card checklist structure | Individual image references are present; exhaustive visual verification remains limited. |
| Super Rare Games | Platform-specific releases and independent card #5 Holo tracking | Official and user-provided sources follow catalog provenance rules. |
| SNL DVDs | Personal working catalog of compilation and special DVDs | Artwork is retained only where a reliable reference exists. |

## Reliability and data protection

The app stores the vault locally, validates imported snapshots, preserves pending sync changes on failures, uses revision checks for remote writes, and keeps private sync responses out of service-worker caches. Public catalogs are generated independently of user inventory.

The public Pages origin is local-only for private synchronization. The Worker origin hosts the synchronization-enabled app and API.

## Known limitations

Some specialty catalogs require additional source reconciliation. A functioning image URL does not prove exact card correspondence or redistribution permission. Pricing currently covers only exact supported Scryfall printings. No independent security certification or legal privacy assessment has been performed.

## Repeatable validation

Run `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run audit:artwork`, and `npm run privacy:check`. For a deployment build, run `npm run privacy:check -- --include-build` after the production build.
