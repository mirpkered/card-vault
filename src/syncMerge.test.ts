import { describe, expect, it } from 'vitest';
import { emptyVault, initialVault, type VaultData } from './domain';
import { applyVaultMerge, isPristineVault, prepareVaultMerge, shouldSaveRecoveryBeforeRemoteRefresh } from './syncMerge';

function vault(): VaultData {
  const result = emptyVault();
  result.catalog.cards.push({ id: 'set:kayou-naruto-nrea02:01', setId: 'set:kayou-naruto-nrea02', number: '01', name: 'Card one' });
  return result;
}

describe('private sync merge review', () => {
  it('recognizes a fresh local vault as safe to populate from the private copy', () => {
    expect(isPristineVault(initialVault())).toBe(true);
    const changed = vault();
    expect(isPristineVault(changed)).toBe(false);
  });

  it('keeps records unique to either copy and reports same-ID changes', () => {
    const device = vault();
    const remote = vault();
    device.ownershipMigrationAcknowledgments = ['reviewed:device'];
    remote.ownershipMigrationAcknowledgments = ['reviewed:private'];
    device.catalog.cards[0] = { ...device.catalog.cards[0], name: 'Device name' };
    remote.catalog.cards.push({ id: 'set:kayou-naruto-nrea02:02', setId: 'set:kayou-naruto-nrea02', number: '02', name: 'Remote-only card' });
    device.catalog.ownership.push({ cardId: device.catalog.cards[0].id, owned: true, updatedAt: '2026-01-01T00:00:00.000Z' });

    const plan = prepareVaultMerge(device, remote);
    expect(plan.conflicts.map((item) => item.key)).toContain('cards:set:kayou-naruto-nrea02:01');
    expect(plan.deviceOnly).toBe(1);
    expect(plan.privateOnly).toBe(1);
    expect(plan.merged.catalog.cards.map((item) => item.id)).toEqual([
      'set:kayou-naruto-nrea02:01', 'set:kayou-naruto-nrea02:02',
    ]);
    expect(plan.merged.catalog.ownership).toHaveLength(1);
    expect(plan.merged.ownershipMigrationAcknowledgments).toEqual(['reviewed:private', 'reviewed:device']);
  });

  it('requires explicit choices and applies the reviewed device record', () => {
    const device = vault();
    const remote = vault();
    device.catalog.cards[0] = { ...device.catalog.cards[0], name: 'Device name' };
    remote.catalog.cards[0] = { ...remote.catalog.cards[0], name: 'Private name' };
    const plan = prepareVaultMerge(device, remote);

    expect(() => applyVaultMerge(plan, {})).toThrow('Choose a copy');
    const merged = applyVaultMerge(plan, { 'cards:set:kayou-naruto-nrea02:01': 'device' }, '2026-11-16T12:00:00.000Z');
    expect(merged.catalog.cards[0].name).toBe('Device name');
    expect(merged.updatedAt).toBe('2026-11-16T12:00:00.000Z');
  });

  it('keeps one shared ownership record per collectible during sync merge', () => {
    const device = vault();
    const remote = vault();
    device.catalog.ownership.push({ cardId: device.catalog.cards[0].id, owned: true, updatedAt: 'device' });
    remote.catalog.ownership.push({ cardId: remote.catalog.cards[0].id, owned: false, updatedAt: 'private' });
    const plan = prepareVaultMerge(device, remote);
    expect(plan.conflicts).toHaveLength(1);
    expect(plan.conflicts[0].collection).toBe('ownership');
    expect(plan.merged.catalog.ownership).toHaveLength(1);
  });

  it('flags competing Boolean ownership edits to the same collectible for review', () => {
    const device = vault();
    const remote = vault();
    const cardId = device.catalog.cards[0].id;
    device.catalog.ownership.push({ cardId, owned: true, updatedAt: 'device' });
    remote.catalog.ownership.push({ cardId, owned: false, updatedAt: 'private' });
    const plan = prepareVaultMerge(device, remote);
    expect(plan.conflicts).toHaveLength(1);
    expect(plan.conflicts[0].collection).toBe('ownership');
    const merged = applyVaultMerge(plan, { [plan.conflicts[0].key]: 'device' });
    expect(merged.catalog.ownership[0].owned).toBe(true);
  });

  it('detects conflicting SRG Holo edits without coupling them to regular ownership', () => {
    const device = vault(); const remote = vault();
    const cardId = device.catalog.cards[0].id;
    device.catalog.ownership.push({ cardId, owned: false, variantOwnership: { 'variant:super-rare-games:holo': true }, updatedAt: 'device' });
    remote.catalog.ownership.push({ cardId, owned: false, variantOwnership: { 'variant:super-rare-games:holo': false }, updatedAt: 'private' });
    const plan = prepareVaultMerge(device, remote);
    expect(plan.conflicts).toHaveLength(1);
    const merged = applyVaultMerge(plan, { [plan.conflicts[0].key]: 'device' });
    expect(merged.catalog.ownership[0]).toMatchObject({ owned: false, variantOwnership: { 'variant:super-rare-games:holo': true } });
  });

  it('three-way merges independent ownership edits made on separate devices', () => {
    const device = vault();
    const remote = vault();
    const first = device.catalog.cards[0].id;
    const second = `${first}:second`;
    device.catalog.cards.push({ id: second, setId: 'set:kayou-naruto-nrea02', number: '02', name: 'Card two' });
    remote.catalog.cards.push({ id: second, setId: 'set:kayou-naruto-nrea02', number: '02', name: 'Card two' });
    const base = [
      { cardId: first, owned: false, updatedAt: 'base' },
      { cardId: second, owned: false, updatedAt: 'base' },
    ];
    device.catalog.ownership = [{ cardId: first, owned: true, updatedAt: 'device' }, base[1]];
    remote.catalog.ownership = [base[0], { cardId: second, owned: true, updatedAt: 'private' }];

    const plan = prepareVaultMerge(device, remote, base);
    const merged = applyVaultMerge(plan, {});
    expect(plan.conflicts).toHaveLength(0);
    expect(merged.catalog.ownership).toEqual([
      { cardId: first, owned: true, updatedAt: 'device' },
      { cardId: second, owned: true, updatedAt: 'private' },
    ]);
  });

  it('preserves an explicit offline ownership removal and independently merges Holo state', () => {
    const device = vault();
    const remote = vault();
    const cardId = device.catalog.cards[0].id;
    const base = [{ cardId, owned: true, variantOwnership: { 'variant:super-rare-games:holo': false }, updatedAt: 'base' }];
    device.catalog.ownership = [{ cardId, owned: false, variantOwnership: { 'variant:super-rare-games:holo': true }, updatedAt: 'device' }];
    remote.catalog.ownership = [{ cardId, owned: true, variantOwnership: { 'variant:super-rare-games:holo': false }, updatedAt: 'private' }];

    const plan = prepareVaultMerge(device, remote, base);
    const merged = applyVaultMerge(plan, {});
    expect(plan.conflicts).toHaveLength(0);
    expect(merged.catalog.ownership[0]).toEqual({ cardId, owned: false, variantOwnership: { 'variant:super-rare-games:holo': true }, updatedAt: 'private' });
  });

  it('three-way merges a saved Normal/Foil finish independently from Owned and Holo', () => {
    const device = vault();
    const remote = vault();
    const cardId = device.catalog.cards[0].id;
    const base = [{ cardId, owned: true, ownedFinish: 'normal' as const, variantOwnership: { 'variant:super-rare-games:holo': false }, updatedAt: 'base' }];
    device.catalog.ownership = [{ cardId, owned: false, ownedFinish: 'normal', variantOwnership: { 'variant:super-rare-games:holo': true }, updatedAt: 'device' }];
    remote.catalog.ownership = [{ cardId, owned: true, ownedFinish: 'foil', variantOwnership: { 'variant:super-rare-games:holo': false }, updatedAt: 'private' }];

    const plan = prepareVaultMerge(device, remote, base);
    const merged = applyVaultMerge(plan, {});
    expect(plan.conflicts).toHaveLength(0);
    expect(merged.catalog.ownership[0]).toEqual({ cardId, owned: false, ownedFinish: 'foil', variantOwnership: { 'variant:super-rare-games:holo': true }, updatedAt: 'private' });
  });
});

describe('GitHub master refresh policy', () => {
  it('keeps a local recovery copy when a non-empty device catalog differs from GitHub', () => {
    const device = vault();
    const privateCopy = vault();
    privateCopy.catalog.cards[0] = { ...privateCopy.catalog.cards[0], name: 'GitHub name' };
    expect(shouldSaveRecoveryBeforeRemoteRefresh(device, privateCopy)).toBe(true);
  });

  it('does not create recovery copies for a new device or timestamp-only changes', () => {
    const privateCopy = vault();
    const timestampOnly = { ...privateCopy, updatedAt: '2030-01-01T00:00:00.000Z' };
    expect(shouldSaveRecoveryBeforeRemoteRefresh(initialVault(), privateCopy)).toBe(false);
    expect(shouldSaveRecoveryBeforeRemoteRefresh(privateCopy, timestampOnly)).toBe(false);
  });
});
