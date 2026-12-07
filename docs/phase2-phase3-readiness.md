# Phase 2 final verification and Phase 3 pricing baseline

Verification date: 2026-12-06. This report is updated from repository and read-only production evidence; it is not a claim that every historical checklist or artwork URL has been visually reconciled card-by-card.

## Baseline and release history

- Starting `main`: `8ed4d4a33e375e0d8051b4fd09554fdcf4a7a62f`.
- The branch was created from that current `main`; a fresh fetch confirmed no newer `main` commit before implementation.
- The application had no open pull requests or issues at baseline. PRs #17, #16, #15, #14 and #2 are merged. PRs #13, #12 and #3 are closed without merge; their relevant catalog, overview, image-retry, and cache work is present in current `main` and was not duplicated.
- Production GitHub Pages responded HTTP 200 with the previous `main` assets. The private sync Worker health endpoint returned `ok: true, configured: true`. The owner recently confirmed that phone sync works. No reliable historical logs were available to attribute the previous HTTP 503 to one root cause.

## Phase 2 collection review

Counts below are catalog definitions, not ownership quantities. Public JSON snapshots contain no private ownership. User-created sets in the private vault are reported only as aggregate definition counts.

| Collection | Catalog baseline / verified status | Artwork and remaining limitation |
| --- | --- | --- |
| Final Fantasy TCG | 34 sets, 4,422 required definitions, including 184 direct numbered Starter (`S`) cards. Importer and set-prefix checks cover Opus I–XXX; Opus XVII 10, XXI 10, and XXVII 8 are verified. | 4,422/4,422 public records have image references. URLs are remote references; a small live sample is not visual verification of every card. |
| MTG — Final Fantasy | 17 groups, 1,392 paper printings: 1,021 required and 371 optional. The catalog remains card-only; no sealed product has an ownership entry. | 3,874/3,874 printing/variant image references. Four FIN directory records remain without verified printing identities; FCA’s directory is one higher than its 64-card official list. No speculative cards were added. |
| Union Arena English | 52 groups, 5,804 required cards and 1,151 optional parallels. An unreleased product in the official browser does not block unrelated imports or enter active completion. | All 5,804 card definitions have image references (6,955 unique URLs). Remote sampling succeeded; complete card-to-image visual comparison is not automated. |
| Invincible Keepsake | 2 season checklists, 601 + 608 = 1,209 entries. | Official checklists do not supply verified card-face images; all 1,209 use the explicit placeholder. No screenshots or substitute art are used. |
| Naruto Kayou | 8 North American sets. The private baseline contains 1,202 definitions. The published catalog now contains 1,203 after adding NarutoDB’s verified NRSA04 promo `NRSA-PR-022`; the in-app review/import step keeps new ownership Missing. | Published definitions have exact source image links. NarutoDB’s supported scope is not a complete official Kayou global checklist; unreconciled numbering outside its verified sets remains documented. |
| Mario Sports Superstars | One 90-card set, #001–#090; 18 characters × five sports. The read-only private audit confirmed the previously authorized collection initialization is already reflected; no Mario ownership change was made. | 90/90 exact image references. MarioWiki scan artwork remains copyright-restricted; no image bytes were committed. |
| Super Rare Games | Read-only private baseline: 171 releases (167 Switch, 4 Switch 2), 1,026 standard entries and 171 independent card #5 Holo eligibility records. The two confirmed no-Title-Card Switch releases reduce standard entries to 1,024 and Holo-inclusive entries to 1,195. | Product photos are not treated as exact card faces. Dark Deity #147 stays combined and flagged for review. |
| SNL DVDs | 5 collection/list groups and 54 user-catalog definitions (50 required, 4 optional) in the inspected vault. | This is still a working personal checklist, not a complete authoritative DVD database. No unverified releases or ownership assumptions were added. |
| Animal Crossing amiibo cards | 7 sets, 504 definitions. | User catalog remains distinct from other amiibo products; no new claims of completeness were made. |
| amiibo figures | 33 sets, 260 definitions (255 required, 5 optional). | Manufacturer/release coverage is not independently proven exhaustive in this pass. |
| Street Fighter 6 amiibo cards | 2 sets, 60 definitions. | Kept separate from figures. Catalog entries are unchanged. |
| Other amiibo items | One definition, including the cereal box item. | Owner’s specified item remains unowned unless already explicitly recorded. |
| LEGO Dimensions | One working set/list with 68 definitions. | No full manufacturer checklist audit was completed. |
| Skylanders | 7 sets with 603 definitions. | The owner’s all-toy scope is preserved; catalog completeness was not established against a comprehensive manufacturer database. |

The repeatable artwork audit reports zero duplicate public catalog IDs, broken local paths, or invalid references in the 6 published card catalogs. Its optional remote mode checked two references per catalog and returned image responses for the five catalogs that have artwork. This does not verify each image visually or establish redistribution permission. Public artwork is never copied by these catalog refreshes.

### Super Rare Games authorized changes

Schema v10 adds the confirmed platform-aware exceptions for Nintendo Switch #001 Human: Fall Flat and #002 The Flame in the Flood. Their nonexistent Title Card definitions and linked image/ownership rows are moved into a recoverable catalog migration backup; the active sets require cards #1–#5 (5 standard, 6 Holo-inclusive). Other eligible releases retain Title Card + #1–#5 (6 standard, 7 Holo-inclusive). Card #5’s Owned and Holo values remain independent. The catalog generator, discovery/manual forms, completion logic, checklist, validator, documentation, and tests read the per-release structure metadata.

The current private snapshot’s pre-write migration was verified in memory using `npm run audit:vault-migration -- <backup.json>`: schema 9→10, exactly two Title Card definitions archived, 2,240 other existing ownership records preserved byte-for-value at Owned/Holo state, and the migrated vault validates. The source file was not changed by this check.

The owner-authorized Dogworld Card #1 Owned value was already Missing in the canonical snapshot. Its existing workbook warning is changed from automatically noticed to reviewed, without changing its Owned state. The combined Dark Deity #147 record contains six existing collectible definitions; the authorized plan sets all six Owned values Missing and explicitly sets the eligible #5 Holo value Missing without splitting or renaming the set. These exact writes occur only after schema code is deployed, a current revision is re-fetched, a recoverable backup ref is created, and concurrent changes are ruled out.

### Other catalog corrections

- NarutoDB currently lists 1,203 card/image definitions across the supported North American catalog. `NRSA-PR-022` was added with its verified set assignment and image reference. Its new definition defaults Missing. The source file is a public catalog update; the user’s current private copy remains at 1,202 until the normal in-app catalog review is applied.
- Public Mario catalog source-file hashes changed for six individual scans, but image URLs, numbering, set assignments, and stable IDs did not change. No downloaded art was added.
- The documented FIN/FCA count differences remain unresolved because no authoritative, unique paper-card printing identities were established for the extra entries. They are not automatically imported. SNL/DVD, LEGO, Skylanders, amiibo figure, and specialty catalogs remain usable where cataloged, but complete external-history claims are not made.

### Phase 2 acceptance gate

**PASS WITH DOCUMENTED LIMITATIONS.** The main catalog identities remain stable, tests cover source validators and migration paths, price work is isolated from ownership, and unresolved entries that lack evidence are not auto-created. Specific non-blocking limits are the four FIN directory differences, one FCA directory difference, non-exhaustive SNL/specialty catalog research, and non-visual verification of most remote images. These do not justify inventing cards or risking ownership. No paid data access or new external account is required for Phase 3’s initial supported scope.

## Phase 3 implementation

### Initial supported provider

The first implementation covers only exact Scryfall printing IDs in tracked Magic: The Gathering — Final Fantasy sets. It batches at most 75 IDs per request, pauses at least 250 ms between requests, validates every returned printing identity, and caches integer USD minor units. It never sends the user’s Owned/Missing/Holo state or private vault data to the source. The local cache is a separate IndexedDB key and is excluded from sync, JSON backups, and CSV exports.

Prices refresh automatically on startup, foreground return, and connectivity recovery when the last successful refresh is at least 24 hours old; the UI also has a manual refresh control. A failed fetch keeps the previous price cache and does not affect startup, catalog state, or ownership. This is not a background scheduled task while the app is closed.

The card view shows exact-printing nonfoil/foil/etched estimates as separate values when supplied. Collection summary separates owned reference value, required missing cost, and optional missing estimates. Because the shared Owned checkbox does not record finish, the owned subtotal uses nonfoil when present and the first available finish otherwise. It is explicitly approximate and not finish-specific. Missing prices are excluded from sums, counted as unpriced, and never represented as `$0.00` unless the source returned an actual zero. No prices are fabricated for other collections.

### Provider boundaries

TCGCSV is not called by the browser: its own documentation says it is once daily, restricts direct user-facing fetches, and should be cached server-side. TCGplayer’s terms require written approval for an API purpose and restrict third-party-derived pricing and redistribution. PriceCharting requires paid API access and written commercial licensing to expose its data through an app used by others. No subscription, account, key, or commercial agreement was created. Other specialty price sources were not verified with exact printing matching and acceptable access terms, so those collections remain unsupported.

See [market pricing and valuation](market-pricing.md) for the source review and provider extension rules. Reassess the terms before any future Mirpworks commercial publication. No static price file is published and no new scheduled infrastructure is introduced.

## Validation and release

Focused pricing, storage, domain, and SRG tests: 74 passed. Full repository tests: 180 Vitest, 8 Node, and 4 Python tests passed; type checking passed. Final lint/build, production deployment, and the narrow authorized private write are recorded here after the release completes.

The actual iPhone Home Screen application cannot be physically verified in this environment. Browser responsive/standalone simulation can validate layout and service-worker flow but is not evidence that the owner’s device has advanced to the final production build.
