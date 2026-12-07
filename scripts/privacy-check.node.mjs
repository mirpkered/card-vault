import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectJsonArtifact, inspectPath, inspectStaticArtifact, inspectText, inspectWorkerConfig, isPrivateVaultSnapshot } from './privacy-check.mjs';

test('the privacy scanner accepts public catalog data without ownership state', () => {
  const catalog = { cards: [{ id: 'sample:001', name: 'Sample card' }], sets: [{ id: 'sample:set' }] };
  assert.deepEqual(inspectJsonArtifact('public/sample-catalog.json', JSON.stringify(catalog)), []);
  assert.equal(isPrivateVaultSnapshot(catalog), false);
});

test('the privacy scanner detects a synthetic complete vault snapshot in public assets', () => {
  const snapshot = {
    schemaVersion: 1,
    catalog: { cards: [{ id: 'synthetic:001' }], sets: [{ id: 'synthetic:set' }], ownership: [{ cardId: 'synthetic:001', owned: true }] },
  };
  assert.equal(isPrivateVaultSnapshot(snapshot), true);
  assert.deepEqual(inspectJsonArtifact('dist/vault.json', JSON.stringify(snapshot)), ['private-vault-snapshot']);
  assert.deepEqual(inspectStaticArtifact('dist/assets/app.js', JSON.stringify({ schemaVersion: 1, updatedAt: 'synthetic', catalog: { publishers: [] } })), ['serialized-vault-signature']);
});

test('the credential scanner detects synthetic tokens and never returns their values', () => {
  const syntheticToken = 'ghp_' + 'A'.repeat(40);
  const findings = inspectText('const sample = "' + syntheticToken + '";');
  assert.deepEqual(findings, ['github-token']);
  assert.equal(JSON.stringify(findings).includes(syntheticToken), false);
});

test('the credential scanner allows blank or clearly synthetic local examples', () => {
  assert.deepEqual(inspectText('SESSION_ENCRYPTION_KEY=""\nGITHUB_APP_CLIENT_SECRET="synthetic-placeholder-value"'), []);
});

test('sensitive paths are rejected while documented examples remain allowed', () => {
  assert.ok(inspectPath('private-data/vault.json').includes('private-artifact-path'));
  assert.ok(inspectPath('worker/.dev.vars').includes('local-environment-file'));
  assert.deepEqual(inspectPath('worker/.dev.vars.example'), []);
  assert.ok(inspectPath('dist/assets/app.js.map').includes('public-source-map'));
  assert.ok(inspectPath('public/collect-everything.v10.json').includes('private-snapshot-filename'));
  assert.ok(inspectPath('dist/private-export.zip').includes('public-archive-or-database'));
});

test('public Wrangler configuration rejects account-specific sync settings', () => {
  assert.deepEqual(inspectWorkerConfig('worker/wrangler.jsonc', JSON.stringify({ vars: { GITHUB_REPO_NAME: 'synthetic' } })), ['account-specific-worker-config']);
  assert.deepEqual(inspectWorkerConfig('worker/wrangler.jsonc', JSON.stringify({ name: 'sample-worker' })), []);
});

test('a catalog-shaped object is not treated as a private snapshot without ownership records', () => {
  const catalog = { catalog: { cards: [], sets: [] } };
  assert.equal(isPrivateVaultSnapshot(catalog), false);
});
