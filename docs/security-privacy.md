# Security and privacy development standards

Collect Everything! keeps public catalog data separate from private collection state. These rules apply to application code, autonomous development tasks, pull requests, documentation, tests, pricing, and deployment.

## Data boundaries

- Public repositories and builds may contain verified catalog definitions, public source references, synthetic tests, and general technical documentation.
- Private ownership, Holo state, preferences, sync revisions, recovery archives, and personal valuations belong only in the authorized local or private repository storage.
- Public catalog generation must never read a real inventory as an input. Catalog refreshes and price requests must not transmit ownership fields.
- Never put private inventory exports, canonical snapshots, or live credentials in source control, public issues, pull requests, logs, workflow artifacts, or public build output.
- Keep private repository identifiers and account-specific configuration out of public source whenever runtime configuration can provide them safely.

## Development workspace and temporary data

- Use separate public and private working directories. Do not clone a private inventory repository inside the public source tree.
- Test migrations and sync behavior with synthetic fixtures. Do not copy live inventories into tests.
- Access only the minimum private data needed for an authorized change. Keep it in a controlled, ignored location and never print record contents.
- Before cleanup, resolve each intended path, confirm it is inside the task-owned temporary area, reject symlinks/junctions, and verify a legitimate recovery copy exists.
- Delete only explicitly named task artifacts. Never clear a broad temp directory or remove authoritative inventory/backup data.
- Verify cleanup after ordinary filesystem deletion. Do not describe normal deletion as forensic erasure.
- If environment policy blocks cleanup, stop; report the exact path and provide narrow, safe user instructions. Do not bypass the restriction.

## Credentials and authentication

- Store secrets in GitHub Actions Secrets, Cloudflare Worker Secrets, or an approved local credential store. Do not store secrets in Wrangler vars, `.dev.vars.example`, or browser assets.
- `.env`, `.dev.vars`, key files, and private snapshots are ignored by Git. Only blank or placeholder examples may be committed.
- Use least-privilege repository and deployment permissions. Never print tokens, session cookies, authorization headers, or secret values.
- Removing a credential from current source is not sufficient if it was exposed in history. Revoke and replace a credential only when exposure is confirmed, then verify affected service access.

## Privacy checks and deployment

Run `npm run privacy:check` before commits. `npm run privacy:staged` scans the Git index; optionally install the local hook with `git config core.hooksPath scripts/git-hooks`. Undo with `git config --unset core.hooksPath`.

CI runs privacy checks on pull requests and the main branch. Deployment workflows scan both source and generated public assets. The scanner checks common credential patterns, sensitive artifact paths, public source maps, and JSON-shaped vault snapshots. It is a defense-in-depth check, not a guarantee that all private prose or every credential type can be identified.

A deploy is not complete until the expected build is live and read-only health checks pass. Private API responses must use `Cache-Control: no-store`, and service workers must bypass sync API requests. Never verify deployment by changing live ownership.

## Public reporting standard

- Report catalog counts and test results, not private inventory totals.
- Describe ownership preservation without item names, statuses, values, or identifying hashes.
- Use synthetic examples for data models, migrations, sync, and valuation.
- Keep detailed incident evidence in an authorized restricted location; do not create a new public incident report containing exposed details.
- Review PR descriptions, issue comments, workflow artifacts, generated docs, and build output as well as current source files.
- State what was not inspected or could not be verified. Do not claim an independent penetration test, security certification, or legal privacy compliance review.

## Incident response

1. Stop publication or deployment of any active exposure.
2. Preserve legitimate recovery data and identify affected commits, files, artifacts, and public references without copying sensitive values into diagnostics.
3. Revoke exposed credentials immediately where applicable; do not rotate unaffected credentials speculatively.
4. Remove current public copies and safely prepare targeted history remediation. Force-pushing or rewriting protected history requires explicit owner authorization.
5. Add a regression check for the exposure class using synthetic data.
6. Verify the sanitized application and deployment, and document external clone/cache limitations.

## Future Mirpworks development

Any future publisher or multi-user release requires a separate security review of account isolation, authentication, synchronization, backups, retention, valuation privacy, logging, incident handling, and a privacy policy. This repository has not received independent security certification or legal compliance assessment.
