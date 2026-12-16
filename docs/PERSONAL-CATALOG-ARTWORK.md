# Personal catalog artwork

For the owner-only sync-enabled Worker, place the validated reference document at
`catalog-artwork/personal-photo-references.v1.json` on the configured private
data repository branch. Do not put the document or any of its URLs in the public
app repository, static assets, or public Pages deployment.

The app reads the document only on a relevant collection screen and only after
sign-in. The Worker checks the configured owner's session and reads this one
file with its existing GitHub permissions. The response is not cached. Photo
references are kept in page memory, not stored in the vault, copied into exports,
or written to collections or ownership. Existing saved images take priority.
A missing or unreachable document leaves the original app behavior unchanged.
The old device-only pack still works for someone who already imported it.

For cards, only an exact base-printing ID is eligible; parallel-card IDs do not
inherit the base-card fallback. Alternate images are attempted after the saved
sources fail. The browser loads images directly from the source with no referrer;
the Worker does not proxy or republish the images.
