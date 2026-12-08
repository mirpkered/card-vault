# FFTCG Starter Card Reconciliation

This catalog snapshot includes numbered Opus Starter cards whose printed code matches `N-NNNS`, even when the official Card Browser assigns them to a starter or supplemental product instead of their printed Opus set.

## Verified changes

The importer now checks Square Enix's official Card Browser and official Starter product pages. The official product pages identify all ten Opus 17 cards and all eight Opus 27 cards. Opus 21's ten direct Starter codes were present in the browser data but filed under the Dissidia product. They are now assigned to Beyond Destiny by the `21-` prefix. Their prior card IDs remain unchanged.

| Opus set | Before | After |
| --- | ---: | ---: |
| Opus I | 30 | 30 |
| Opus II | 0 | 0 |
| Opus III | 6 | 6 |
| Opus IV | 0 | 0 |
| Opus V | 18 | 18 |
| Opus VI | 0 | 0 |
| Opus VII | 8 | 8 |
| Opus VIII | 12 | 12 |
| Opus IX | 0 | 0 |
| Opus X | 10 | 10 |
| Opus XI | 10 | 10 |
| Opus XII | 0 | 0 |
| Opus XIII | 10 | 10 |
| Opus XIV | 0 | 0 |
| Crystal Dominion (XV) | 10 | 10 |
| Emissaries of Light (XVI) | 10 | 10 |
| Rebellion's Call (XVII) | 0 | 10 |
| Resurgence of Power (XVIII) | 10 | 10 |
| From Nightmares (XIX) | 10 | 10 |
| Dawn of Heroes (XX) | 0 | 0 |
| Beyond Destiny (XXI) | 0 | 10 |
| Hidden Hope (XXII) | 0 | 0 |
| Hidden Trials (XXIII) | 0 | 0 |
| Hidden Legends (XXIV) | 0 | 0 |
| Tears of the Planet (XXV) | 0 | 0 |
| Gunslinger in the Abyss (XXVI) | 0 | 0 |
| Journey of Discovery (XXVII) | 0 | 8 |
| Dreamlike Oceans (XXVIII) | 0 | 0 |
| Blissful Eternity (XXIX) | 0 | 0 |
| Memories of Life (XXX) | 12 | 12 |

Counts above use direct printed Starter codes (`N-NNNS`), not merely rarity `S`. The Dissidia product set's ten `21-125S`–`21-134S` records move to Beyond Destiny with the same IDs. Other compound legacy codes that contain an old card reference remain in Legacy Collection and are not treated as direct Opus Starter entries. No other set identities or ownership values change.

The catalog now contains 4,422 set-specific card definitions (up from 4,404) and 184 direct Opus Starter cards (up from 166). The 18 net new base records are `17-131S`–`17-140S` and `27-122S`–`27-129S`. Starter rarity `S` is included in each set's rarity totals and required completion count.

## Additional artwork

| Opus | Card codes | Treatment | Collectible behavior |
| --- | --- | --- | --- |
| XVII | 17-132S, 17-133S, 17-136S, 17-139S, 17-140S | Full Art | Separate optional entries; excluded from standard set completion |
| XXI | 21-134S | Full Art | Existing entry retained and moved with its base card |
| XXVII | 27-123S, 27-124S | Full Art | Separate optional entries; excluded from standard set completion |

No additional Starter Special printing was verified. Normal/Foil remains one collectible and one Owned checkbox; the selected Normal or Foil finish is saved as metadata on that ownership record. Where Square Enix does not provide a distinct foil image, the existing image fallback note remains; it does not assert a separate ownership record. No unverified art treatment is added.

## Sources and image handling

The importer uses Square Enix's [official Card Browser](https://fftcg.square-enix-games.com/na/card-browser), [Opus 17 / Golbez vs. Cecil announcement](https://fftcg.square-enix-games.com/en/news/new-booster-and-starter-sets-rebellion-s-call-and-golbez-vs-cecil), [Starter Set 2025 announcement](https://fftcg.square-enix-games.com/en/news/new-product-information-starter-set-2025-vol-1-vol-2), and [official Japanese Starter catalog](https://www.square-enix-shop.com/jp/ff-tcg/products/starter.html). The latter provides original large card-image links for the Opus 27 cards. The Opus 17 Full Art identification was cross-checked against the card listing at [My Card Wizard](https://www.mycardwizard.com/card-lists/final-fantasy/rebellion-s-call) and official Square Enix image files with the `FL` artwork suffix.

The application continues to use verified remote artwork URLs; this change does not copy copyrighted card images into the repository. Source pages are retained on Starter card definitions. The URLs point to Square Enix's card CDN and store site; artwork remains subject to Square Enix's rights and site terms.

## Import and ownership safety

Run `npm run catalog:fftcg` to regenerate the versioned static catalog. The script fails before writing if an official source is unavailable, a newly discovered card lacks a verified English name or usable image, or the official set filter changes unexpectedly. Starter destinations are derived from the card number prefix. Sequential future `Opus XXXI`-style sets are recognized automatically when the official set filter adds them in order; the source list and starter product pages should still be reviewed when Square Enix announces a new release, especially if a card is missing from both the browser response and the linked Starter product pages.

The update layer retains existing `21-` card IDs and moves their `setId` and Full Art bonus entry together. It leaves the ownership array untouched. Newly imported cards and optional Full Art entries have no ownership record, so they start Missing. Normal/Foil remains one saved finish on the shared ownership record rather than a second ownership record. The catalog refresh does not touch the separate Magic: The Gathering collection.

The production site serves a new build after merge. Its service-worker update lifecycle is already versioned by the build ID; a deployed build can be checked in Local Settings. This repository-only validation cannot simulate an actual iPhone Home Screen install, so the deployed PWA must still update through its existing service-worker flow on-device.
