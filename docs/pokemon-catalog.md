# Pokémon TCG catalog

The initial Pokémon catalog is limited to the English numbered checklists for these three requested expansions:

| Set | TCGdex ID | Numbered cards | English release date |
| --- | --- | ---: | --- |
| Base Set | `base1` | 102 | 1999-01-09 |
| Jungle | `base2` | 64 | 1999-06-16 |
| Fossil | `base3` | 62 | 1999-10-10 |

The 228 card definitions are keyed by set and printed collector number, for example `card:set:pokemon-tcg:base-set:001`. Each number is one collectible with the existing Boolean Owned control. New catalog definitions begin Missing; applying or refreshing the public catalog never marks a card Owned or changes existing ownership.

This checklist does not create separate ownership entries for First Edition stamps, Base Set shadowless/unlimited print runs, Jungle no-symbol errors, or other print-run/error variations. Those are outside the requested three numbered-set checklists and the app's current ownership model.

## Sources and maintenance

The reproducible builder is `npm run catalog:pokemon` (`scripts/import-pokemon-catalog.mjs`). It reads the English set lists and per-card records from the TCGdex REST API, validates the exact set IDs, release dates, official checklist totals, unique IDs, and continuous printed numbering, then writes `public/pokemon-catalog.json`. The source response cache is kept in the ignored `.catalog-cache/` directory; use `npm run catalog:pokemon -- --refresh` to fetch the source again. Ordinary app use reads the checked-in static snapshot and does not call TCGdex.

Checklist cross-checks:

* [Base Set numbered checklist](https://pktcg.app/series/base-set/)
* [Jungle numbered checklist](https://pktcg.app/series/jungle/)
* [Fossil numbered checklist](https://pktcg.app/series/fossil/)
* [TCGdex set API documentation](https://tcgdex.dev/rest/set)
* [TCGdex card API documentation](https://tcgdex.dev/rest/card)

TCGdex's card database repository identifies the database as MIT-licensed and not affiliated with Nintendo or The Pokémon Company. That database license does not grant rights to the underlying Pokémon card artwork. The app links to remote TCGdex-hosted card scans, copies no artwork into this repository, and does not claim redistribution rights. Images may be unavailable or changed at the source; the app's standard placeholder remains available.

TCGdex database notice (MIT License, Copyright (c) 2021 TCGdex):

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## Source scope limitations

The API's set/card metadata is community-maintained rather than an official Pokémon catalog feed. The printed set totals and card-number coverage are checked against separate checklist pages before an update is accepted. Rarity labels follow the API; they are descriptive metadata, not additional collectible identities. No prices are populated by this catalog.
