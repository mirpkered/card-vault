# Collect Everything! — Canonical Product Roadmap

**Last reconciled:** 2026-12-08
**Canonical repository:** [mirpkered/card-vault](https://github.com/mirpkered/card-vault)
**Production:** [GitHub Pages](https://mirpkered.github.io/card-vault/) · [sync-enabled app](https://collect-everything-private-sync.mirpkered.workers.dev/)
**Product status:** Personal application in active development. A future Mirpworks release is possible, but is not authorized by this roadmap.

This document is the canonical product direction and progress record. Roadmap items describe plans, not implementation authorization. Future phases require their own implementation assignment. This document intentionally contains no private ownership totals, item-level states, personal values, credentials, or sensitive incident details.

## Product vision

Collect Everything! is intended to grow from a personal collection tracker into a flexible, modular collection management platform. The product goal is: **Collect. Track. Value.**

Collectors should be able to track owned and missing items, measure completion, view reliable price references and completion costs, activate verified catalogs, import lists, create custom collections, request catalogs, keep control of their data, and use the core tracker without mandatory subscriptions or advertising.

A possible public Mirpworks application is a long-term direction only. Development should serve the owner's actual collecting needs and preserve future compatibility without implying a launch commitment.

## Permanent product principles

- **Simple ownership:** one Owned Boolean; unchecked means not marked Owned. Where Normal/Foil choices exist, one selected owned finish is stored as metadata on that same ownership record, without a second finish checkbox. Incoming, Duplicate, and numeric quantity tracking remain retired. Super Rare Games card #5 retains independent Owned and Holo controls.
- **User-controlled data:** support local-only use, portable exports and recoverable backups. Optional user-controlled sync remains the proposed direction; centralized Mirpworks inventory storage is not required for an initial public release.
- **Catalog independence:** public catalog updates, artwork and pricing must not overwrite ownership.
- **Accuracy:** never invent collectibles, variants, prices, ownership, or artwork. Represent uncertainty and unavailable data honestly.
- **Mobile-first use:** keep shopping, browsing and ownership updates practical on phones.
- **Privacy and security:** public assets must never contain private inventory, personal valuation, credentials, or private sync data.
- **Responsible sourcing:** public availability does not grant redistribution or commercial-use rights.
- **Accessible core:** useful collection tracking should not require a subscription, advertising, or an unnecessary account. Any monetization requires a separate owner decision.

## Current status

| Area | Status | Current evidence and next gate |
|---|---|---|
| Phase 1 — stabilization | **SUBSTANTIALLY COMPLETE** | Ownership, navigation, offline behavior, recovery and catalog safeguards are in place. Reopen only for a verified regression. |
| Phase 2 — catalogs and source verification | **PASS WITH DOCUMENTED LIMITATIONS** | Current public catalog snapshots and source metadata were checked for this update. Specialty source and artwork limits remain documented below. |
| Phase 3A — initial pricing | **PARTIALLY COMPLETE — DEPLOYED** | Daily Scryfall price references for eligible MTG — Final Fantasy printings; limited to this provider and collection. |
| Phase 3S — security and privacy closeout | **CONDITIONAL HOLD** | Public safeguards and current deployment are in place. External Support remediation and local cleanup verification remain pending; do not resume ordinary feature work until controllable security work is closed. |
| Post-stabilization maintenance | **ONGOING** | PRs #21–#25, #27 and #28 are merged. Latest main is `e45d07cf1ee56e6b0c4b48dc8ccc8cfc3ce3099b`; on 2026-12-08 both application origins served the deployed app and Pokémon catalog (3 sets, 228 cards). PR #26 remains open; its privacy-and-regression check passes, but it is not merged or deployed. |
| Phases 3B–12 | **PLANNED / FUTURE** | These are proposals. No implementation is authorized by this roadmap update. |

At reconciliation on 2026-12-08, GitHub showed PR #26 open and no open issues. PRs #18–#25, #27 and #28 are merged. Earlier PRs #3, #12, and #13 closed without merging; work is considered delivered only where it is present in current main through later consolidated changes.

## Phase 1 — Application stabilization and reconciliation

**Status: SUBSTANTIALLY COMPLETE.**

Completed milestones include the Boolean Owned model; retirement of Incoming, Duplicate and quantity controls; independent Super Rare Games Holo tracking; Cards/Media separation; collapsible hierarchical Manage Sets; collection overview and missing-item checklist; image placeholders and recovery behavior; offline catalog loading; safer imports, backups and sync recovery; PWA update handling; and expanded regression/privacy checks.

**Limitations:** physical-device validation remains ongoing. Sync and update behavior should continue to be monitored. Reopen this phase only to address an evidenced regression or reliability issue.

## Phase 2 — Catalog completion and source verification

**Status: PASS WITH DOCUMENTED LIMITATIONS.** Stable identifiers, ownership-safe catalog updates and required/optional classification provide a usable baseline. The following public catalog totals were reconciled against the current repository's machine-readable snapshots and source manifests on 2026-12-07. They count catalog definitions, never user ownership.

| Collection | Current public catalog reference | Remaining limitation |
|---|---:|---|
| Final Fantasy TCG | 34 sets; 4,422 cards | Continue checking official browser omissions and Starter assignments as new Opus releases appear. |
| Magic: The Gathering — Final Fantasy | 17 groups; 1,392 paper printing definitions (1,021 required; 371 optional) | Four FIN and one FCA source discrepancies remain unresolved; keep sealed products out of the checklist. |
| Union Arena English | 52 products; 5,804 required cards and 1,151 optional parallels (6,955 total entries) | Coverage is the verified English U.S./Canada catalog; upcoming products must remain outside active completion. |
| Invincible Keepsake | 2 season checklists; 1,209 entries | Individual card-face artwork is not verified; placeholders remain preferable to substitutes. |
| Naruto Kayou | 8 supported sets; 1,203 definitions | Some numbering and source claims remain difficult to independently verify. |
| Mario Sports Superstars | 90 cards | Individual image references exist; visual card-to-image correspondence is not exhaustively audited. |
| Super Rare Games | 171 release identities; 1,024 standard entries and 171 Holo variants (1,195 total collectibles) | Switch #001 and #002 intentionally omit Title Cards. Older release identities are represented by public correction metadata; discovery seeds cover additions. |
| Saturday Night Live DVDs | Working catalog; no public static total recorded | Research is incomplete. Exclude full seasons, bootlegs and packaging-only duplicates. |

The combined historical reference is approximately **16,466 card and variant entries**, excluding SNL DVDs and personal/custom collections. It is a catalog count, not an ownership statistic. Super Rare Games release structure uses five standard numbered cards for Switch #001 and #002, six standard cards for other applicable releases, and one separate Holo collectible for each eligible release.

Completed work includes FFTCG Starter reconciliation, the paper-only MTG Final Fantasy catalog, two Invincible seasons, Switch/Switch 2 Super Rare Games catalogs, Union Arena English catalog verification, Naruto catalog updates, and the 90-card Mario Sports Superstars catalog. Catalog and artwork-source procedures are documented in the collection-specific references below.

**Remaining limitations:** some MTG FIN/FCA discrepancies; unavailable verified Invincible card-face art; unresolved Dark Deity #147 mapping; incomplete SNL DVD research; Naruto source limitations; and non-exhaustive visual artwork correspondence checks. These do not justify speculative entries or unsafe ownership changes and do not independently block unrelated safe work after the security gate.

## Phase 3A — Initial market pricing and valuation

**Status: PARTIALLY COMPLETE — DEPLOYED.**

The app stores separate, device-local price snapshots for eligible MTG — Final Fantasy printings matched by exact Scryfall printing ID. Supported values are labeled daily price references in USD, not completed-sale values or guaranteed market values. Finish references are kept separate where supplied; amounts use integer minor units. The interface includes freshness, unavailable-price handling, partial owned-value estimates and required missing-item estimates. Refresh is attempted while the app is active and can be requested manually; no scheduled refresh runs while it is closed. Price data is not part of the synced vault or ownership backup.

**Limitations:** coverage is partial and MTG-only; other collections have no enabled source. The shared Owned checkbox does not establish which finish a collector physically owns, so the current subtotal convention is disclosed. No price history exists. Provider terms and exact variant matching remain release gates.

See [market pricing](market-pricing.md) for provider decisions, calculation limits and source requirements.

## Phase 3S — Security, privacy and data isolation

**Status: CONDITIONAL HOLD — FINAL ACCEPTANCE NOT YET ESTABLISHED.**

Merged work includes sanitized current public reporting, public source/build privacy checks, synthetic regression coverage, tighter Worker deployment permissions, restored branch protections, and synchronization error/retry improvements. On 2026-12-07 the current production build and read-only sync health endpoint were verified; the owner subsequently confirmed that the updated Home Screen app and reviewed sync-conflict flow were working. This does not constitute an independent security certification or complete device security test.

External GitHub Support remediation of historical hosted references remains pending. Local security cleanup has not been verified complete because the environment blocked the narrowly scoped removal operation; recovery information and legitimate backups must remain protected. Do not claim that all external caches, forks, clones, or archives have been erased. Ordinary feature development remains paused until the remaining controllable closeout items are resolved and the security acceptance verdict is updated.

Every future phase must run privacy and credential checks, use synthetic inventories, preserve public/private boundaries, avoid ownership writes during production verification, validate generated public assets, and use sanitized public reporting. The project has not received an independent penetration test, security certification, or legal privacy assessment.

## Post-stabilization maintenance record

- **PR #18 — Verify Phase 2 and add market pricing foundation:** merged; established the documented Phase 2 baseline and initial Scryfall pricing.
- **PR #19 — Remove private vault details from public readiness report:** merged; current public reports use sanitized catalog/technical information.
- **PR #20 — Label Scryfall data as daily price references:** merged; clarified price semantics.
- **PR #21 — Add public data privacy safeguards:** merged; added repeatable privacy and artifact checks.
- **PR #22 — Fix Worker deployment workflow permissions:** merged; narrowed deployment workflow permissions.
- **PR #23 — Fix catalog update and display issues:** merged; corrected verified catalog/display behavior and improved authentication diagnostics.
- **PR #24 — Keep reviewed sync merges retryable:** merged and production verified; clears a stale review after the reviewed merge is saved locally, avoids object-key-order false conflicts, and shows differing fields in conflict details.
- **PR #25 — Canonical product roadmap:** merged; established this roadmap.
- **PR #26 — Improve ownership responsiveness and persistent navigation:** open and not deployed; its `privacy-and-regression` check passed. Synthetic profiling identified repeated linear ownership lookups during catalog filtering, unnecessary card-row rerenders and repeated derived calculations. The proposed implementation indexes ownership once per snapshot, memoizes card rows and derived totals, coalesces queued IndexedDB snapshots, avoids unnecessary full-snapshot equality serialization, and preserves edits made during an in-flight upload for a subsequent sync. It also adds persistent Home, Return to top, sync and account controls with iOS safe-area CSS. Synthetic measurements on 2026-12-07: 5,800-card owned filtering improved from a 369.51 ms baseline median to a 1.43 ms warmed median; 16,466 synthetic entries filtered in 8.56 ms, with a 3.34 MB serialized test snapshot prepared in 23.14 ms. In JSDOM, 50 rapid taps on a 1,500-card set had a 48.62 ms p95 DOM event-to-checked-state response and all 50 changes were present in IndexedDB 75.11 ms after the taps. These are synthetic Node/JSDOM measurements, not physical iPhone paint/input or production network timings. They do not establish real-world sync latency or explain repeated attempts; physical iPhone verification also remains pending.
- **PR #27 — Sort Naruto cards by set rarity:** merged and deployed.
- **PR #28 — Add Pokémon Base, Jungle, and Fossil catalogs:** merged and deployed; the two production origins served the 3-set, 228-card catalog on 2026-12-08. Adding the catalog to a personal vault remains an explicit in-app review action.
- **Owner-reported sync latency and retry investigation — PLANNED, gated by Phase 3S closeout.** On 2026-12-08 the owner reported that synchronization takes a long time and commonly needs multiple attempts. The cause is not yet established, and PR #26 must not be assumed to resolve it. Investigate client-side preparation/serialization, payload size, Worker request stages, GitHub API calls and rate limits, authentication, conflict detection, retry/backoff behavior, and duplicate or overlapping requests. Establish stage timings, request counts, payload-size bands, and success/retry distributions using synthetic inventories and redacted diagnostics; do not log inventory contents or perform live ownership writes for measurement. Compare a safe read-only production health observation with synthetic end-to-end tests. Propose changes only after locating the measured bottleneck. Acceptance should include fewer attempts under normal conditions, accurate status, bounded retries, no overlapping redundant syncs, and preservation of local pending additions and removals through timeouts, restarts, conflicts, and retries.

These entries track maintenance between major phases; they do not authorize broader work.

# Future development roadmap

All phases below are planned or future. Each needs a separate implementation assignment, applicable validation, and explicit deployment authorization through the repository workflow.

## Phase 3B — Pricing expansion and valuation completion

**Status: PLANNED — SECURITY ACCEPTANCE REQUIRED.** Expand reliable, permitted pricing coverage. Prioritize research for FFTCG and Union Arena only when sources allow exact card/variant matching and permissible use; evaluate Mario Sports Superstars and specialty collections afterward. Complete transparent owned value, required and optional completion cost, variant prices, collection summaries, price sorting, priced missing lists, visibility settings and permitted cached/offline references.

Requirements: no invented prices, unauthorized scraping, paid provider without approval, unavailable-as-zero display, name-only matching, misleading aggregation, ownership transmission, or unauthorized redistribution. Distinguish provider price types and condition basis; unavailable or ambiguous matches stay unavailable. Verify current provider terms before each integration. Historical prices and background refresh are optional and require permission, cost, privacy and reliability review.

## Phase 4 — Modular catalog architecture

**Status: PLANNED — NEW PRODUCT DIRECTION.** Separate the collection engine from catalog definitions. Investigate a versioned, data-only module format for publishers, categories, releases, hierarchy, stable collectible IDs, numbers, variants, required/optional completion, sources, artwork and provider mappings. Modules must not execute code or access private data. Validate schema, URLs, size, duplicate/colliding IDs and compatibility. Module upgrades require an ownership-preserving diff, safe rollback, selective activation and no destructive migration. The final module schema is not approved.

## Phase 5 — Universal import, export and custom collections

**Status: PLANNED — NEW PRODUCT DIRECTION.** Extend guided imports for CSV, JSON, TSV, spreadsheets, plain text, pasted data and native modules. The wizard should map fields, preview records, identify duplicates/errors and distinguish new catalogs, existing inventory, ownership-only import, custom catalog update and shareable module. Support incomplete lists. Allow custom collectible types beyond cards and media. Preserve portability and stable identities; never silently replace a collection. A shareable catalog must not contain personal ownership unless separately and deliberately exported as an inventory backup.

## Phase 6 — Advanced collector utilities

**Status: PLANNED.** Evaluate barcode/UPC lookup, quicker ownership entry, safe bulk actions, search, shopping lists, collection statistics, recently acquired/completed items, near-completion views, price-aware sorting and accessibility. Build on shared ownership and stable catalog IDs; guard bulk edits against accidental collection-wide changes. Do not begin substantial barcode scanning before catalog and import foundations are suitable.

## Phase 7 — Autonomous catalog and pricing maintenance

**Status: PLANNED.** Build reusable source, catalog, artwork, price-provider, privacy, dependency and production-health checks. Report verified new releases separately from announced, uncertain or conflicting findings. Stage unverified changes instead of publishing them automatically. Any automatic publication must be separately authorized and preserve ownership. No new scheduled task or external recurring service is authorized by this roadmap.

## Phase 8 — Independent GitHub accounts and user-controlled storage

**Status: PLANNED — PROPOSED PUBLIC RELEASE ARCHITECTURE.** Evaluate local-only use and optional GitHub-connected storage in each user's own private repository. Assess GitHub App authentication, repository-scoped permissions, onboarding, token/session handling, account isolation, rate limits, recovery, conflict handling, disconnect/export, privacy obligations and operating costs. Test with independent synthetic users before any public beta. Do not add public accounts or multi-user architecture now; this is a proposal, not a finalized design.

## Phase 9 — Mirpworks catalog library and community requests

**Status: PLANNED — NEW PRODUCT DIRECTION.** Consider a discoverable catalog library with category/search/filter, coverage, source, version, pricing and activation information. Clearly distinguish official, user-created, third-party imported and unverified community modules. Explore catalog requests and moderated contributions only with source review, validation, privacy safeguards and a clear non-guarantee of implementation. Do not automatically publish community submissions.

## Phase 10 — Mirpworks branding, licensing and release preparation

**Status: FUTURE.** A possible official release would need a separate product identity, branding, onboarding, documentation, support, privacy/terms review, accessibility review, security review, catalog/artwork/pricing rights review, source attribution, operational cost assessment, portability and incident-response procedures. Existing data sources and images are not presumed suitable for public or commercial redistribution.

## Phase 11 — Public beta

**Status: FUTURE.** Only after authorization and material security/data-integrity issues are resolved, evaluate onboarding, local-only mode, independent GitHub sync, modules, imports, ownership preservation, offline operation, mobile usability, pricing transparency, backup, export, updates and support with independent test inventories. Do not launch a beta with known material security or data-integrity defects.

## Phase 12 — Official Mirpworks release

**Status: FUTURE — NOT AUTHORIZED.** A release would require stable functionality, reliable ownership, user isolation, appropriate rights and provider permissions, local-only and optional-sync validation, catalog/module and import/export maturity, usable onboarding, documentation, security readiness, sustainable operations and successful beta feedback. No release date is set. This roadmap is not permission to launch.

## Cross-phase acceptance requirements

Every implementation must preserve ownership, stable IDs, catalog functions, Holo independence, public/private isolation, sync integrity, import/export and backup compatibility, offline behavior and mobile usability. Applicable delivery checks include automated regression tests, typecheck, lint, production build, privacy and credential scanning, public artifact scan, catalog integrity, ownership compatibility, deployment verification and read-only production checks. Never mutate live ownership to demonstrate health. Reports must state what was tested and what remains unverified.

## Roadmap status definitions and maintenance

- **COMPLETE:** acceptance criteria verified; implementation is merged and deployed where deployment applies.
- **SUBSTANTIALLY COMPLETE:** core objective is in place with non-blocking ongoing verification.
- **PASS WITH DOCUMENTED LIMITATIONS:** acceptance gate passed with explicit residual evidence limits.
- **PARTIALLY COMPLETE:** useful implementation is present, but planned coverage or verification remains.
- **IN PROGRESS:** authorized implementation is actively underway.
- **CONDITIONAL HOLD:** work is gated on a named prerequisite or closeout item.
- **PLANNED:** future proposal requiring a separate assignment.
- **FUTURE:** longer-term possibility; not currently scheduled.
- **BLOCKED:** material technical or access blocker prevents safe progress.

Following major assignments, reconcile statuses against main, CI, production and documented evidence. Distinguish implemented, tested, merged, deployed, production verified and physical-device verified. Do not mark a phase complete just because code was committed.

## Immediate priority

1. Complete Phase 3S security acceptance with evidence, including external Support follow-up and verification of local cleanup. Keep the current privacy safeguards and legitimate backups intact.
2. After the security gate, investigate the owner-reported slow and retry-prone synchronization. Reconcile the findings with PR #26 before proposing or implementing changes; preserve local-first behavior and conflict safety.
3. Re-run the Phase 2 acceptance check against current public catalog snapshots and retain documented source/artwork limitations.
4. After sync reliability has been measured and addressed as warranted, resume Phase 3B pricing expansion. Do not jump ahead to modular catalogs, universal imports, multi-user accounts or a public catalog library.

## Project references

- [README and current application behavior](../README.md)
- [Security and privacy development standards](security-privacy.md)
- [Phase 2 and Phase 3 readiness report](phase2-phase3-readiness.md)
- [Pricing source and calculation limits](market-pricing.md)
- [Super Rare Games catalog rules](srg-catalog.md)
- [FFTCG Starter reconciliation](fftcg-starter-reconciliation.md)
- [MTG — Final Fantasy catalog notes](mtg-final-fantasy-catalog.md)
- [Stabilization baseline](stabilization-baseline-2026-12-05.md)
