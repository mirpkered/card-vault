# Collect Everything! stabilization baseline — 2026-12-05

## Scope and result

This maintenance pass reconciles the application against `main` at `eb953da` and validates the current public release, private-sync health, public catalogs, and available recovery paths. It integrates the reviewed collection overview/image-recovery, Invincible checklist, and Final Fantasy MTG work into one release candidate, adds a repeatable artwork-reference audit, and adds a downloadable missing-item checklist to the existing collection view.

No private inventory writes, Worker configuration changes, ownership edits, or copyrighted image downloads were made. The private snapshot was accessed read-only for structural validation. Do not publish its revision identifier, item names, or ownership values.

## Release candidate changes

- A fresh application launch now opens the collection overview without selecting an individual card set. The current view remains in memory while navigating away and back in the same running app.
- A failed remote card image receives one cache-busted retry. Only a successfully loaded image is promoted to the stable offline cache.
- The service worker precaches the Invincible and MTG catalogs. Its first migration from the legacy `collect-everything-v9` cache activates after the new shell has been cached, retains viewed remote images, and removes only app-owned cache versions. Subsequent versions wait for the user’s update action. Private `/api/` responses bypass caching.
- The Invincible catalog contains 601 Season 1 and 608 Season 2 official checklist entries. The checklist does not supply verified individual card faces; placeholders remain in use.
- The Magic: The Gathering — Final Fantasy catalog contains individual paper-card printings only. It excludes sealed products and preserves the separate Square Enix Final Fantasy TCG collection. It has 1,392 printings across 17 checklist groups, of which 1,021 are required and 371 optional.
- **Download missing checklist** exports the required Missing entries in the selected collection/set view. Optional printings are excluded; Super Rare Games card #5 Holo is listed independently. Empty results do not create a file or alter collection state.
- The artwork audit command reports static image-reference coverage, duplicate IDs, local-path errors, repeated known hashes, and optional remote samples. It does not claim visual identity verification for every card.
- The Union Arena catalog updater now reports newly listed, removed, and renamed source products and stops before writing when the source changes unexpectedly.

## Collection and artwork audit

| Public catalog | Groups | Entries | Image references | Findings |
| --- | ---: | ---: | ---: | --- |
| Final Fantasy TCG | 34 | 4,422 | 4,422 | 184 direct Starter (`S`) cards across Opus groups; includes the verified Opus XVII, XXI, and XXVII assignments. |
| Magic: The Gathering — Final Fantasy | 17 | 1,392 | 1,392 printings plus 2,482 image variants | 1,021 required and 371 optional; paper printings only. Four FIN directory entries and one FCA directory entry remain unreconciled and are not fabricated. |
| Union Arena (English) | 52 | 5,804 required plus 1,151 optional parallel printings | 5,804 card records reference 6,955 unique images | The currently published English catalog remains unchanged when an upcoming product appears in the official source before its release date. |
| Naruto Kayou | 8 | 1,202 | 1,202 | Existing IDs and ownership were not changed. |
| Mario Sports Superstars | 1 | 90 | 90 | Official 001–090 numbering and 18 characters × five sports; six current source-file hashes changed while URLs and identities remained stable. No artwork bytes were committed. |
| Invincible Keepsake | 2 | 1,209 | 0 | 601 Season 1 and 608 Season 2 checklist rows; individual images are not supplied by the checklists. |
| Super Rare Games | 171 releases | 1,026 standard card definitions plus 171 Holo variants | Product/card-face art is not assigned from packaging photos | 167 Switch releases plus 4 Switch 2 releases. Every active release has Title Card and cards #1–#5; #5 has independent Holo eligibility. |

The artwork-reference audit reports no duplicate IDs or invalid/missing local paths in the six public JSON catalogs. A remote sample of two image URLs per catalog with artwork returned image content types for Final Fantasy TCG, Mario Sports Superstars, MTG, Naruto, and Union Arena. That is a sample, not exhaustive network verification or image-to-card visual review. Invincible correctly has no verified card-face URLs.

### Final Fantasy TCG Starter cards

The public catalog and importer keep direct printed `N-NNNS` cards in the numbered Opus checklist indicated by the printed prefix. There are 184 direct Starter entries. Opus XVII contains `17-131S`–`17-140S` (10); Opus XXI contains `21-125S`–`21-134S` (10); Opus XXVII contains `27-122S`–`27-129S` (8). The full per-set before/after table is in [the Starter reconciliation report](fftcg-starter-reconciliation.md). Catalog refreshes retain existing IDs and do not rewrite ownership.

### Super Rare Games workbook reconciliation

The original workbook is historical import evidence and was not edited. Three green title markers conflict with an individual card currently not marked Owned; those records remain actionable for physical confirmation and no card was automatically marked Owned. Three unmarked rows are retained as harmless historical differences; their row-level Missing values agree with the application. Thirteen later Switch releases (#152–#164) have no historical workbook row and are classified as catalog additions rather than discrepancies. The source workbook contains a title typo on the Duck Detective row; the canonical app title remains corrected. The combined Dark Deity #147 entry remains intact and flagged for review.

| Workbook entry | Finding | Action |
| --- | --- | --- |
| Human: Fall Flat · row 3 · green | Title Card is not marked Owned in the current card-level state. | Kept Missing; physical confirmation remains needed. |
| The Flame in the Flood · row 10 · green | Title Card is not marked Owned in the current card-level state. | Kept Missing; physical confirmation remains needed. |
| Dogworld · row 416 · green | Card #1 is not marked Owned in the current card-level state. | Kept Missing; physical confirmation remains needed. |
| Grapple Dogs: Cosmic Canines · row 1060 · unmarked | Card #4 has no workbook quantity and is Missing in the app. | Historical formatting difference; no ownership change. |
| Tiny Terry’s Turbo Trip · row 1067 · unmarked | Card #4 has no workbook quantity and is Missing in the app. | Historical formatting difference; no ownership change. |
| Duck Detective: The Ghost of Glamping · row 1074 · unmarked | Card #2 has no workbook quantity and is Missing in the app; workbook title has a typo. | Historical formatting difference; canonical title retained. |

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

The numbers and current card-pack listings were cross-checked against the [official Super Rare Games trading-cards collection](https://superraregames.com/collections/trading-cards). New catalog cards remain unchecked unless the private inventory already had an explicit matching ownership record.

The current canonical vault was checked read-only: 167 Switch and 4 Switch 2 active release sets were structurally complete, card IDs were unique, and ownership references resolved to catalog definitions. No ownership values were changed by these checks.

### New and announced products

The official Super Rare Games product feed currently verifies Switch card products through TC#164 and Switch 2 products through SW2 TC#04. Bundles and multi-pack listings are not separate sets. The on-demand parser uses individual card-pack listings and platform-aware IDs; gaps alone do not create releases. See [SRG catalog maintenance](srg-catalog.md).

Bandai’s official English source lists My Hero Academia UE25BT with a release date of December 11, 2026, after the December 5 audit cutoff. The Union Arena import therefore stops without changing the snapshot; this is a known upcoming source change, not a catalog import. See the [official UE25BT product page](https://www.unionarena-tcg.com/na/products/boosters/mha-1.php).

## Sync, data protection, and PWA

- The public Pages deployment at the baseline commit served HTTP 200 with versioned JS/CSS assets. The associated Pages and Worker deployment workflows completed successfully.
- The Worker health endpoint reported configured. The owner subsequently confirmed that private sync now works on the phone. The historical HTTP 503 root cause could not be established from accessible deployment evidence; this report does not attribute it to a specific configuration, code, or network failure.
- The canonical private vault was examined read-only. Its schema migration and recovery mechanisms remain in place; the snapshot’s structural check found no dangling ownership references. The last-confirmed inventory and backup archives were not changed.
- Existing tests cover failed downloads/uploads, 500–504 errors, malformed responses, conflicts, retry/backoff, explicit Missing reversals, offline edits, backup export, and persistence. No production synchronization write was used as a test.
- Browser-based service-worker tests cover the legacy cache migration, offline shell, versioned app cache, old image preservation, and API cache bypass. Physical iPhone standalone-mode testing is still required after the final release to confirm the installed app has advanced to the new build.

## Known catalog/data limits

- Three workbook marker conflicts still need the collector’s physical confirmation. A green release-level marker is not sufficient to change a card’s Owned value.
- Dark Deity #147 cannot be safely split between its two game identities without card-level mapping evidence.
- The exact image URLs are structurally present for the catalogs listed above, but comprehensive visual comparison of every remote image is not automated. Broken or changed sources outside the small remote sample may still need a later audit.
- Invincible’s official checklists do not contain individual card-face artwork.
- SNL DVDs remain a user-authored checklist, not a complete authoritative release database. This pass made no additions and did not reinterpret ownership from the pasted inventory notes.
- Union Arena UE25BT is upcoming at the audit cutoff and must be reviewed again after its release.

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

- PR [#16](https://github.com/mirpkered/card-vault/pull/16) merged to `main` as `144a349b927658c87aa94415145f938b7faf9b00`.
- The [GitHub Pages deployment](https://github.com/mirpkered/card-vault/actions/runs/47597119440) and the [manual Worker deployment](https://github.com/mirpkered/card-vault/actions/runs/47597181715) both completed successfully for that main commit.
- The Pages site and the Worker-hosted app both returned HTTP 200. Their service workers reported build `144a349b9276`; the Worker `/api/health` endpoint returned `ok: true, configured: true`.
- All six public card catalog endpoints returned HTTP 200 with the group and entry counts listed above. Production bundle inspection confirmed the missing-checklist workflow is present.
- The canonical private data repository head was read before and after release and remained unchanged. No inventory writes or production synchronization writes were performed during validation.
- The owner confirmed device synchronization is working again. The final Home Screen app build still needs physical iPhone confirmation; the browser-emulated overview at 390×844 fit the viewport without horizontal document overflow. No uninstall, site-data clearing, or inventory reset is required.
- The release validation completed: 166 Vitest, 8 Node, and 4 Python tests passed; typecheck, lint, Pages-targeted build, static artwork audit, and rate-limited image samples passed. GitHub did not report PR-specific CI checks for the branch, so local validations were run before merge.
