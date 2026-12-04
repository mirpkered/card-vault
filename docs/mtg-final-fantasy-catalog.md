# Magic: The Gathering — Final Fantasy catalog

This catalog is a scoped Magic collection for the Final Fantasy crossover. It does not import unrelated Magic sets. Catalog definitions and Scryfall printing IDs are public static data; personal Owned status, hidden-set choices, and user image URLs remain in the local vault and private sync data.

## Imported scope

The generated snapshot is `public/mtg-final-fantasy-catalog.json`. It contains 1,392 unique printing definitions across 17 collection sets: 1,021 required checklist entries and 371 optional printings. The main FIN set is enabled initially; all supplementary sets start hidden and can be enabled in **Manage sets**.

| Individual card checklist | Required cards | Optional cards | Initial visibility |
| --- | ---: | ---: | --- |
| Final Fantasy (FIN) | 309 | 285 | Visible |
| Final Fantasy Commander (FIC) | 400 | 86 | Hidden |
| Final Fantasy: Through the Ages (FCA) | 64 | 0 | Hidden |
| Final Fantasy Promos (PFIN) | 94 | 0 | Hidden |
| Final Fantasy Regional Promos (RFIN) | 2 | 0 | Hidden; Japanese |
| FIN Asia WPN Promo Tokens (WFIN) | 3 | 0 | Hidden |
| Final Fantasy Tokens (TFIN) | 37 | 0 | Hidden |
| Final Fantasy Commander Tokens (TFIC) | 11 | 0 | Hidden |
| Final Fantasy Art Series (AFIN) | 53 | 0 | Hidden |
| Final Fantasy Scene Box art cards (AFIC) | 24 | 0 | Hidden |
| Final Fantasy media-insert promos (PMEI) | 3 | 0 | Hidden |
| Final Fantasy tournament promos (PPRO) | 2 | 0 | Hidden |
| Final Fantasy WPN event promos (PW25) | 3 | 0 | Hidden |
| Secret Lair Game Over | 5 | 0 | Hidden |
| Secret Lair Grimoire | 5 | 0 | Hidden |
| Secret Lair Weapons | 5 | 0 | Hidden |
| Secret Lair bundle bonus | 1 | 0 | Hidden |

Every collectible entry is one individual physical card printing returned by Scryfall with `games` containing `paper`; sealed boxes, bundles, decks, kits, and other products never receive entries, ownership controls, or completion credit. The groups above are navigation and card-checklist containers whose totals count their individual card entries only. Product names such as Starter Kit, Chocobo Bundle, Game Edition, or Secret Lair drop are source metadata attached to the relevant card printings.

Optional FIN and FIC entries include alternate printings, treatments, product exclusives, and serialized printings. They can be tracked separately but do not make the standard set checklist harder to complete. The 12 FIN #552–563 Starter Kit printings are tagged as Starter Kit distribution sources; verified Chocobo Bundle card and land printings are tagged to that product. The Game Edition promo is tagged separately from other PMEI records. The separate SLD groups are card checklists for the three documented Final Fantasy drops and the verified Gilded Lotus bonus card. Targeted PMEI, PPRO, and PW25 imports contain only identified individual Final Fantasy cards; sealed products are not imported.

No physical ownership has been inferred. New MTG collectibles have no ownership row, which means Missing. A normal/foil control selects the printing image only and never creates another ownership state. Special artwork with a distinct Scryfall printing ID is a separate optional collectible. Double-faced printings keep one ownership record and expose front/back image choices in detail view. Serialized printings represent one catalog definition, not one definition per serial number.

## Source and discrepancies

Scryfall API data supplies printing identities, collector numbers, rarity, type line, colors, finishes, treatments, artist, language, release date, and image references. Wizards of the Coast [collecting guide](https://magic.wizards.com/en/news/feature/collecting-final-fantasy), [official card list](https://media.wizards.com/2025/downloads/card-sets/FIN_Cardlist_06042025.pdf), [Starter Kit deck lists](https://magic.wizards.com/en/news/announcements/final-fantasy-starter-kit-decklists), [event promo guide](https://magic.wizards.com/en/news/feature/where-to-play-final-fantasy), and [Secret Lair announcement](https://magic.wizards.com/en/news/announcements/secret-lair-x-final-fantasy) are used to check product boundaries, release associations, and standard checklist sizes. Source links are recorded in the snapshot and on set/card metadata.

The collecting guide also documents later products: Scene Boxes, Chocobo Bundle, and the FINAL FANTASY VII Commander Deck — Game Edition. The booster in the January 2026 FINAL FANTASY VII REMAKE INTERGRADE physical edition is an ordinary booster with no unique printing identity, so it does not create separate card records. Product associations use official collector-number ranges and promo metadata; the ten Chocobo track lands and twenty bundle card treatments are represented as optional printings already within FIN/FIC rather than duplicated under a second ownership identity.

The builder retains two unresolved source-count differences for review:

- FIN: Scryfall’s set directory reports 598; its English printing search returned 593. A separate query found one verified Japanese-only FIN #551e Traveling Chocobo printing, so 594 FIN records are cataloged. Four records from the directory count are still unreconciled and are not fabricated.
- FCA: Scryfall’s set directory reports 65, while its English printing search and Wizards’ published checklist count are both 64. The extra directory count is not added without a verified card identity.

Image links are available for all 1,392 records (100%). Adventure cards use Scryfall’s shared card-level image when face-specific URIs are absent; double-faced printings with separate face images retain both. No images are downloaded or committed. Scryfall and Wizards retain their respective artwork rights; these hosted image links are for reference inside the personal collection tool and do not grant redistribution rights.

## Catalog generation and updates

Run:

```sh
npm run catalog:mtg
```

The script queries Scryfall’s structured API, follows paginated searches, sends a descriptive User-Agent, spaces requests by at least 700 ms, retries transient failures, and excludes any record whose Scryfall `games` list does not include `paper`. The runtime catalog validator also requires a Scryfall printing UUID, collector number, and paper-game metadata, so a sealed product cannot enter through the catalog import path. It writes deterministic output to the static public snapshot, then reports record additions, removals, and metadata changes. If a source refresh removes an existing printing, generation stops without replacing the snapshot. Review the source change before intentionally allowing removals.

The app fetches the static snapshot for preview; it does not make browser requests to Scryfall. A person must review and apply catalog updates in the app. Catalog application is idempotent, adds no ownership rows, preserves existing Owned values, hidden/archived choices, and user-provided images, and never deletes catalog records. Source corrections can update canonical metadata without changing ownership.

When adding future products:

1. Confirm the product and checklist from Wizards’ official pages.
2. Identify its Scryfall set code or use a tightly scoped Scryfall search for a documented promo group.
3. Add a builder rule for the verified individual physical card printings distributed in the product. Store the sealed product name only as source metadata; never create a product entry. Do not infer cards from collector-number gaps.
4. Mark optional releases/printings optional, supply a visible `bonusLabel`, and keep separate product progress where it is a separate checklist.
5. Regenerate the snapshot, inspect the diff and audit, then add or update tests before merging.

Do not add language-complete copies by default. Add a language-exclusive printing only when a specific printing or artwork is verified and useful as its own collectible. Never import the full Secret Lair catalog or generic promo sets.

## App integration

MTG uses the existing shared `CardDefinition`, `CardSet`, `CardVariant`, and Boolean ownership model. The stable identity is `card:mtg-final-fantasy:<Scryfall UUID>`; the collector number remains a string so alphabetic suffixes are preserved. The series is separate from Square Enix’s Final Fantasy TCG series.

Set progress excludes cards with `countsTowardSetCompletion: false`. The set selector navigates among visible sets; the existing All/Owned/Missing filters, gallery/list/checklist views, and search are shared. MTG adds set selection plus facets for rarity, color identity, treatment, associated Final Fantasy game, and product association. A master printing count includes hidden sets and optional records; it is explicitly a printing count, not finish-complete or language-complete progress.

## Validation

`src/mtgCatalog.test.ts` checks set and printing totals, stable Scryfall identities, source discrepancies, normal/foil image variants, double-faced references, natural collector-number ordering, combined filters, optional completion, idempotent import, Missing defaults, and preservation of unrelated ownership, MTG ownership, visibility, and user images. Run the full repository suite with the commands documented in the root README.
