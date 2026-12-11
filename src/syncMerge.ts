import { initialVault, type Catalog, type Ownership, type OwnershipFinish, type VaultData } from './domain';

export type MergeChoice = 'device' | 'private';
export type MergeConflict = {
  key: string;
  collection: keyof Catalog;
  id: string;
  deviceRecord: Record<string, unknown>;
  privateRecord: Record<string, unknown>;
};
export type VaultMergePlan = {
  merged: VaultData;
  conflicts: MergeConflict[];
  deviceOnly: number;
  privateOnly: number;
};

type SyncRecord = Record<string, unknown> & { id?: string; cardId?: string };
const collections: (keyof Catalog)[] = ['publishers', 'franchises', 'series', 'sets', 'cards', 'variants', 'ownership'];

function keyOf(collection: keyof Catalog, row: SyncRecord): string {
  return String(collection === 'ownership' ? row.cardId : row.id);
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, item]) => [key, canonicalize(item)]));
}

function same(left: unknown, right: unknown): boolean {
  return JSON.stringify(canonicalize(left)) === JSON.stringify(canonicalize(right));
}

function ownershipState(row: SyncRecord | undefined, key: string): boolean {
  if (!row) return false;
  if (key === 'owned') return row.owned === true;
  const variants = row.variantOwnership;
  return !!variants && typeof variants === 'object' && (variants as Record<string, unknown>)[key] === true;
}

function mergeBoolean(base: boolean, device: boolean, privateCopy: boolean): boolean {
  if (device === privateCopy) return device;
  if (device === base) return privateCopy;
  return device;
}

function mergeValue<T>(base: T | undefined, device: T | undefined, privateCopy: T | undefined): T | undefined {
  if (Object.is(device, privateCopy)) return device;
  if (Object.is(device, base)) return privateCopy;
  return device;
}

function mergeOwnershipRows(deviceRows: SyncRecord[], privateRows: SyncRecord[], baseRows: Ownership[]): SyncRecord[] {
  const deviceById = new Map(deviceRows.map((row) => [keyOf('ownership', row), row]));
  const privateById = new Map(privateRows.map((row) => [keyOf('ownership', row), row]));
  const baseById = new Map(baseRows.map((row) => [row.cardId, row as unknown as SyncRecord]));
  const ids = [...new Set([...deviceById.keys(), ...privateById.keys()])];
  return ids.map((id) => {
    const device = deviceById.get(id);
    const privateCopy = privateById.get(id);
    const base = baseById.get(id);
    const result = { ...(device ?? privateCopy ?? {}), cardId: id } as SyncRecord;
    result.owned = mergeBoolean(ownershipState(base, 'owned'), ownershipState(device, 'owned'), ownershipState(privateCopy, 'owned'));
    const ownedFinish = mergeValue<OwnershipFinish>(base?.ownedFinish as OwnershipFinish | undefined, device?.ownedFinish as OwnershipFinish | undefined, privateCopy?.ownedFinish as OwnershipFinish | undefined);
    if (ownedFinish) result.ownedFinish = ownedFinish;
    else delete result.ownedFinish;
    const keys = new Set<string>();
    for (const row of [base, device, privateCopy]) {
      const variants = row?.variantOwnership;
      if (variants && typeof variants === 'object') for (const key of Object.keys(variants)) keys.add(key);
    }
    const variantOwnership: Record<string, boolean> = {};
    for (const key of keys) {
      variantOwnership[key] = mergeBoolean(ownershipState(base, key), ownershipState(device, key), ownershipState(privateCopy, key));
    }
    if (keys.size) result.variantOwnership = variantOwnership;
    else delete result.variantOwnership;
    const timestamps = [device?.updatedAt, privateCopy?.updatedAt].filter((value): value is string => typeof value === 'string').sort();
    if (timestamps.length) result.updatedAt = timestamps[timestamps.length - 1];
    return result;
  });
}

export function vaultsEqual(left: VaultData, right: VaultData): boolean {
  if (left === right) return true;
  // Every application-owned edit advances updatedAt. This safe rejection avoids
  // canonicalizing and stringifying the entire catalog on ordinary edits. Keep
  // the structural fallback for equal timestamps, imports, and legacy data.
  if (left.schemaVersion !== right.schemaVersion || left.updatedAt !== right.updatedAt) return false;
  return same(left, right);
}

export function isPristineVault(value: VaultData): boolean {
  return same(value.catalog, initialVault().catalog) && value.ownershipMigrationAcknowledgments.length === 0 && !value.srgCatalogLastCheckedAt;
}

export function shouldSaveRecoveryBeforeRemoteRefresh(device: VaultData, privateCopy: VaultData): boolean {
  return !isPristineVault(device) && (!same(device.catalog, privateCopy.catalog)
    || !same(device.ownershipMigrationAcknowledgments, privateCopy.ownershipMigrationAcknowledgments)
    || device.srgCatalogLastCheckedAt !== privateCopy.srgCatalogLastCheckedAt);
}

/**
 * Builds a non-destructive union. Records present on only one side are kept;
 * changed records with the same stable identity need an explicit choice.
 */
export function prepareVaultMerge(device: VaultData, privateCopy: VaultData, baseOwnership?: Ownership[]): VaultMergePlan {
  const merged = { ...privateCopy, catalog: { ...privateCopy.catalog } } as VaultData;
  merged.ownershipMigrationBackups = [...privateCopy.ownershipMigrationBackups];
  merged.ownershipMigrationAcknowledgments = [...new Set([...(privateCopy.ownershipMigrationAcknowledgments ?? []), ...(device.ownershipMigrationAcknowledgments ?? [])])];
  const checkTimes = [device.srgCatalogLastCheckedAt, privateCopy.srgCatalogLastCheckedAt].filter((value): value is string => !!value).sort();
  merged.srgCatalogLastCheckedAt = checkTimes.at(-1);
  const catalog = merged.catalog as unknown as Record<keyof Catalog, SyncRecord[]>;
  const conflicts: MergeConflict[] = [];
  let deviceOnly = 0;
  let privateOnly = 0;

  for (const collection of collections) {
    const localRows = (device.catalog[collection] as unknown as SyncRecord[]) ?? [];
    const privateRows = (privateCopy.catalog[collection] as unknown as SyncRecord[]) ?? [];
    if (collection === 'ownership' && baseOwnership) {
      catalog[collection] = mergeOwnershipRows(localRows, privateRows, baseOwnership);
      const localIds = new Set(localRows.map((row) => keyOf(collection, row)));
      const privateIds = new Set(privateRows.map((row) => keyOf(collection, row)));
      deviceOnly += [...localIds].filter((id) => !privateIds.has(id)).length;
      privateOnly += [...privateIds].filter((id) => !localIds.has(id)).length;
      continue;
    }
    const localByKey = new Map(localRows.map((row) => [keyOf(collection, row), row]));
    const privateByKey = new Map(privateRows.map((row) => [keyOf(collection, row), row]));
    const order = [...localRows.map((row) => keyOf(collection, row)), ...privateRows.map((row) => keyOf(collection, row)).filter((key) => !localByKey.has(key))];
    const result: SyncRecord[] = [];

    for (const id of order) {
      const localRow = localByKey.get(id);
      const privateRow = privateByKey.get(id);
      if (localRow && privateRow) {
        if (!same(localRow, privateRow)) conflicts.push({ key: `${collection}:${id}`, collection, id, deviceRecord: localRow, privateRecord: privateRow });
        result.push(privateRow);
      } else if (localRow) {
        result.push(localRow);
        deviceOnly++;
      } else if (privateRow) {
        result.push(privateRow);
        privateOnly++;
      }
    }
    catalog[collection] = result;
  }
  const deviceBackups = new Map(device.ownershipMigrationBackups.map((backup) => [backup.id, backup]));
  for (const backup of merged.ownershipMigrationBackups) deviceBackups.set(backup.id, backup);
  merged.ownershipMigrationBackups = [...deviceBackups.values()];
  return { merged, conflicts, deviceOnly, privateOnly };
}

export function applyVaultMerge(plan: VaultMergePlan, choices: Record<string, MergeChoice>, updatedAt = new Date().toISOString()): VaultData {
  const merged = JSON.parse(JSON.stringify(plan.merged)) as VaultData;
  const catalog = merged.catalog as unknown as Record<keyof Catalog, SyncRecord[]>;
  const unresolved = plan.conflicts.filter((conflict) => !choices[conflict.key]);
  if (unresolved.length) throw new Error(`Choose a copy for all ${unresolved.length} changed record${unresolved.length === 1 ? '' : 's'} before merging.`);

  for (const conflict of plan.conflicts) {
    const rows = catalog[conflict.collection];
    const index = rows.findIndex((row) => keyOf(conflict.collection, row) === conflict.id);
    if (index < 0) throw new Error(`Could not find ${conflict.collection} record ${conflict.id} in the merge preview.`);
    rows[index] = choices[conflict.key] === 'device' ? conflict.deviceRecord : conflict.privateRecord;
  }
  merged.updatedAt = updatedAt;
  return merged;
}
