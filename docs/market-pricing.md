# Pricing references and collection valuation

## Current coverage

Pricing is separate from the catalog, private ownership, and sync snapshot. The initial provider integration supports tracked Magic: The Gathering — Final Fantasy printings that have an exact Scryfall printing UUID. It requests only those public printing IDs; it never sends Owned/Missing states, collection contents, an account ID, or other vault data to Scryfall.

The app requests prices in batches of up to 75 exact printing IDs, with at least 250 ms between batches. A browser refresh is attempted when the app starts, returns to the foreground, or regains connectivity if the last successful refresh is at least 24 hours old. A manual **Refresh prices** action is also available. This is a device-triggered daily refresh, not a scheduled job while the app is closed. Failed refreshes retain the previous cache and do not affect catalog or ownership data.

Price snapshots are stored in a separate IndexedDB record on each device. They are not part of the synced vault, JSON backup, ownership CSV, or private GitHub repository. Each device refreshes its own price cache. No price history is currently kept.

## Price meaning and calculations

Scryfall describes its price fields as daily price information. The app displays them as **daily price references in USD**; the source does not specify condition or transaction/listing basis in those fields. They are informational references, not a valuation guarantee or completed-sale report. The card detail links to the exact Scryfall printing page and shows the retrieval time. Price fields for nonfoil, foil, and etched finishes stay separate; an unavailable finish is never filled from a different finish. Cached records use `daily-reference` and preserve the exact provider identity.

The shared Owned checkbox does not identify the finish physically held. For the owned subtotal, the app uses a printing’s nonfoil reference when available, then the first available finish. This convention is disclosed in the interface and can differ from the value of a collector’s actual finish. The required completion estimate sums priced, tracked, required Missing printings. Optional Missing printings are shown separately and do not raise standard completion. Unavailable references are excluded from sums and counted as unpriced; they are never shown as `$0.00` unless the source actually returned zero.

The valuation is limited to the tracked sets. It uses integer cents, unique internal collectible IDs, and exact Scryfall printing IDs. It does not estimate sealed products, card lots, shipping, grading, or sale fees. The current optional-printing total is not a recommendation to acquire those items.

## Provider review and exclusions

Provider review date: 2026-12-06.

| Collection | Current decision | Reason |
| --- | --- | --- |
| MTG — Final Fantasy | Enabled: Scryfall exact-printing API | Public structured printing IDs and price fields are available without sending ownership information. Requests are bounded below Scryfall’s stated 10 requests/second limit and batch exact IDs. Scryfall warns against redundant/retrying traffic and recommends bulk data for large lookups; this app prices only the tracked Final Fantasy printings. |
| Final Fantasy TCG | Not enabled | TCGCSV documents once-daily data and asks applications to cache it server-side rather than call it from a user-facing browser. Its data is described as sourced from TCGplayer endpoints. TCGplayer’s terms require prior written approval for an API purpose and restrict obtaining TCGplayer pricing through third-party automated sources and redistributing it. |
| Union Arena English | Not enabled | Same TCGCSV/TCGplayer access and redistribution constraints; no separate permitted free price source with verified exact English printing/parallel mapping was established. |
| Mario Sports Superstars, Naruto Kayou, Invincible Keepsake, Super Rare Games, SNL DVDs, amiibo/LEGO/Skylanders | Not enabled | No free, reliable source with sufficiently exact item/variant mapping and suitable use rights was verified for this implementation. The checklist remains fully usable. |

PriceCharting was not integrated: its API requires a paid subscription and its documentation says making data available in an application used by others requires a commercial license and express written permission. TCGCSV is not called from the browser. No provider account, paid plan, or commercial agreement was created.

The source policies informing these choices are the [Scryfall API access guidance](https://scryfall.com/docs/faqs/i-m-having-trouble-accessing-the-scryfall-api-or-i-m-blocked-17), [Scryfall card price-field definition](https://github.com/scryfall/api-types/blob/main/src/objects/Card/CardFields.ts), [TCGCSV usage documentation](https://tcgcsv.com/docs), [TCGplayer API terms](https://help.tcgplayer.com/hc/en-us/articles/360061115874-TCGplayer-API-Terms-Conditions), and [PriceCharting API documentation](https://www.pricecharting.com/api-documentation). Recheck terms before adding a provider or making the app a Mirpworks commercial release.

## Extending provider coverage

Before adding a source, verify its current access method, rate limits, update cadence, price type, currency, condition basis, variant identifiers, attribution, caching and redistribution terms. A public or third-party endpoint is not proof that its upstream data may be repackaged. Do not scrape a marketplace behind access controls or substitute a price by card name alone.

Keep provider IDs separate from internal collectible IDs. Require an exact printing/product identifier or a documented deterministic mapping that includes set, collector number, language, and finish/treatment. Do not fill a foil or parallel value with the standard-card price. Unknown matches remain unavailable for review. Any new provider must have isolated caching and must never be able to overwrite ownership or block startup, offline use, sync, or backup/restore.

## Validation

Run `npx vitest run src/pricing.test.ts src/storage.test.ts src/ui/MarketPricing.test.tsx`. The tests cover exact printing matching, finish separation, integer currency, partial/unavailable prices, daily refresh eligibility, preservation after failed provider responses, tracked-set scope, UI zero/unavailable states, and separation of the pricing cache from vault persistence.

The pricing snapshot contains no copyrighted card images and no owner-specific data. Scryfall and the relevant rights holders retain card data and artwork rights; a live source URL is not a license to redistribute its artwork.
