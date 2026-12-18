import { usePersonalCatalogArtwork } from '../usePersonalCatalogArtwork';
import { clearPersonalSkylandersPhotos, loadPersonalSkylandersPhotos, photoKey, photoPackMaxBytes, savePersonalSkylandersPhotos } from '../personalSkylandersPhotos';
import { getSuperchargersFlatCategoryItems, groupSkylandersItemTypes, skylandersDisplayContext, withSuperchargersChecklist } from '../skylandersSuperchargers';
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties, type ReactNode } from 'react';
import { Archive, ArrowUpFromLine, BookOpen, Check, ChevronDown, CircleHelp, Cloud, Download, ExternalLink, Grid2X2, Home, ImagePlus, List, Plus, RefreshCw, Search, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, Upload, X } from 'lucide-react';
import { APP_BUILD_ID, applyAvailableUpdate, canApplyAppUpdate, checkForAppUpdate, dismissAvailableUpdate, useAppUpdateSnapshot } from '../appUpdates';
import { addSrgRelease, buildMissingChecklist, cardStatus, compareSrgWorkbook, completion, decodeHtmlAmpersands, filterCards, findConflicts, formatSrgReleaseLabel, getCardsInSet, getTrackedCards, indexOwnership, initialVault, isHoloOwned, isSrgHoloEligible, mergeSrgWorkbookReviewDecisions, migrateVault, migrationWarningId, MTG_COLORLESS_FILTER_VALUE, parseCsv, recordSrgWorkbookObservations, setOwnedForCards, sortCardsByNumber, sortSrgCards, sortSrgReleaseSets, SRG_DEFAULT_CARD_STRUCTURE, SRG_HOLO_VARIANT_ID, SRG_PLATFORM_SET_IDS, SRG_SERIES_ID, SRG_SWITCH2_SET_ID, srgCardStructureForRelease, superRareFullCompletion, unresolvedMigrationWarnings, updateSrgWorkbookReview, validateInventoryRows, type CardDefinition, type CardSet, type CardVariant, type CollectionCategory, type ImageSource, type MigrationWarning, type Ownership, type OwnershipFinish, type OwnershipMigrationBackup, type Series, type SrgPlatformId, type SrgWorkbookAuditEntry, type SrgWorkbookComparison, type SrgWorkbookReviewStatus, type VaultData } from '../domain';
import { loadPricingCache, loadVault, savePricingCache, saveVault } from '../storage';
import { cachePricingResults, computePricingSummary, emptyPricingCache, fetchScryfallPrices, formatUsdMinor, parsePricingCache, pricingNeedsRefresh, scryfallCardsForPricing, type PricingCache, type PrintingPrice } from '../pricing';
import { applyNarutoCatalogUpdate, parseNarutoCatalogUpdate, planNarutoCatalogUpdate, sortNarutoCards, type NarutoCatalogUpdate } from '../narutoCatalog';
import { applyFinalFantasyCatalogUpdate, parseFinalFantasyCatalogUpdate, planFinalFantasyCatalogUpdate, sortFinalFantasySets, type FinalFantasyCatalogUpdate } from '../finalFantasyCatalog';
import { applyUnionArenaCatalogUpdate, parseUnionArenaCatalogUpdate, planUnionArenaCatalogUpdate, type UnionArenaCatalogUpdate } from '../unionArenaCatalog';
import { applyMarioSportsCatalogUpdate, parseMarioSportsCatalogUpdate, planMarioSportsCatalogUpdate, type MarioSportsCatalogUpdate } from '../marioSportsCatalog';
import { applyInvincibleCatalogUpdate, parseInvincibleCatalogUpdate, planInvincibleCatalogUpdate, INVINCIBLE_SERIES_ID, type InvincibleCatalogUpdate } from '../invincibleCatalog';
import { applyMtgCatalogUpdate, MTG_FINAL_FANTASY_SERIES_ID, parseMtgCatalogUpdate, planMtgCatalogUpdate, type MtgCatalogUpdate } from '../mtgCatalog';
import { applyPokemonCatalogUpdate, parsePokemonCatalogUpdate, planPokemonCatalogUpdate, type PokemonCatalogUpdate } from '../pokemonCatalog';
import { addVerifiedSrgDiscoveryItem, fetchSrgOfficialCatalog, planSrgDiscovery, srgCatalogGapWarnings, validateSrgDiscoveryResult, type SrgDiscoveryPlanItem, type SrgDiscoveryResult, type SrgDiscoveredRelease } from '../srgCatalog';
import { useCloudSync } from '../useCloudSync';
import { SyncPanel } from './SyncPanel';
import './sync.css';

type View = 'gallery' | 'list' | 'checklist';
type Filter = 'all' | 'owned' | 'missing';
const categories: { id: CollectionCategory; label: string }[] = [{ id: 'cards', label: 'Cards' }, { id: 'media', label: 'Media' }, { id: 'misc', label: 'Misc' }];
const EMPTY_PRICING_CACHE = emptyPricingCache();

function collectibleDisplayName(card: CardDefinition): string {
  const itemName = card.character && card.sport
    ? `${decodeHtmlAmpersands(card.character)} · ${decodeHtmlAmpersands(card.sport)}`
    : decodeHtmlAmpersands(card.releaseName || card.name || card.number);
  return card.bonusLabel ? `${itemName} · ${decodeHtmlAmpersands(card.bonusLabel)}` : itemName;
}

function imageSourceCandidates(sources: ImageSource[]): string[] {
  const userSources = sources.filter((source) => source.source === 'user-provided');
  const verifiedSources = sources.filter((source) => source.source !== 'user-provided');
  return [...new Set([...userSources, ...verifiedSources].map((source) => source.url).filter(Boolean))];
}

export default function App() {
  const [vault, setVault] = useState<VaultData>(initialVault);
  const [personalSkylandersPhotos, setPersonalSkylandersPhotos] = useState(loadPersonalSkylandersPhotos);
  const [photoPackMessage, setPhotoPackMessage] = useState('');
  const [ready, setReady] = useState(false);
  const [savingVault, setSavingVault] = useState(false);
  const [pricingCache, setPricingCache] = useState<PricingCache>(emptyPricingCache);
  const [pricingLoaded, setPricingLoaded] = useState(false);
  const [pricingRefreshing, setPricingRefreshing] = useState(false);
  const [pricingError, setPricingError] = useState('');
  const pendingVaultSaves = useRef(0);
  const pricingCacheRef = useRef<PricingCache>(emptyPricingCache());
  const pricingRefreshInFlight = useRef(false);
  // Start on the collection overview after a fresh launch. Selection stays in
  // component state, so returning to this still-running app/tab keeps context.
  const [setId, setSetId] = useState('');
  const [selectedCollectionId, setSelectedCollectionId] = useState('');
  const [releaseSetId, setReleaseSetId] = useState('');
  const [activeCategory, setActiveCategory] = useState<CollectionCategory>('cards');
  const [view, setView] = useState<View>('gallery');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<CardDefinition | null>(null);
  const [selectedVersionId, setSelectedVersionId] = useState<string | undefined>();
  const [modal, setModal] = useState<'add-card' | 'add-set' | 'add-srg-release' | 'srg-discovery' | 'migration-warning' | 'add-collection' | 'manage-sets' | 'bulk-ownership' | 'help' | 'sync' | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [manageSetsSearch, setManageSetsSearch] = useState('');
  const [manageSetsExpanded, setManageSetsExpanded] = useState<Set<string>>(() => new Set());
  const [manageSetsSearchCollapsed, setManageSetsSearchCollapsed] = useState<Set<string>>(() => new Set());
  const [narutoCatalogUpdate, setNarutoCatalogUpdate] = useState<NarutoCatalogUpdate | null>(null);
  const [showNarutoUpdateReview, setShowNarutoUpdateReview] = useState(false);
  const [finalFantasyCatalogUpdate, setFinalFantasyCatalogUpdate] = useState<FinalFantasyCatalogUpdate | null>(null);
  const [showFinalFantasyUpdateReview, setShowFinalFantasyUpdateReview] = useState(false);
  const [unionArenaCatalogUpdate, setUnionArenaCatalogUpdate] = useState<UnionArenaCatalogUpdate | null>(null);
  const [showUnionArenaUpdateReview, setShowUnionArenaUpdateReview] = useState(false);
  const [marioSportsCatalogUpdate, setMarioSportsCatalogUpdate] = useState<MarioSportsCatalogUpdate | null>(null);
  const [showMarioSportsUpdateReview, setShowMarioSportsUpdateReview] = useState(false);
  const [invincibleCatalogUpdate, setInvincibleCatalogUpdate] = useState<InvincibleCatalogUpdate | null>(null);
  const [showInvincibleUpdateReview, setShowInvincibleUpdateReview] = useState(false);
  const [mtgCatalogUpdate, setMtgCatalogUpdate] = useState<MtgCatalogUpdate | null>(null);
  const [showMtgUpdateReview, setShowMtgUpdateReview] = useState(false);
  const [pokemonCatalogUpdate, setPokemonCatalogUpdate] = useState<PokemonCatalogUpdate | null>(null);
  const [showPokemonUpdateReview, setShowPokemonUpdateReview] = useState(false);
  const [characterFilter, setCharacterFilter] = useState('');
  const [sportFilter, setSportFilter] = useState('');
  const [holoFilter, setHoloFilter] = useState<'all' | 'owned' | 'missing'>('all');
  const [mtgRarityFilter, setMtgRarityFilter] = useState('');
  const [mtgColorFilter, setMtgColorFilter] = useState('');
  const [mtgTreatmentFilter, setMtgTreatmentFilter] = useState('');
  const [mtgGameFilter, setMtgGameFilter] = useState('');
  const [mtgProductFilter, setMtgProductFilter] = useState('');
  const [warningToDismiss, setWarningToDismiss] = useState<MigrationWarning | null>(null);
  const [srgDiscovery, setSrgDiscovery] = useState<SrgDiscoveryResult | null>(null);
  const [srgDiscoveryLoading, setSrgDiscoveryLoading] = useState(false);
  const [srgDiscoveryError, setSrgDiscoveryError] = useState('');
  const cloudSync = useCloudSync(vault, setVault, ready);
  const appUpdate = useAppUpdateSnapshot();
  const updateBlocked = !canApplyAppUpdate(ready, savingVault, cloudSync.updateInProgress);

  useEffect(() => { loadVault().then((data) => { setVault(data); setReady(true); }).catch((e: Error) => { setError(`Could not open local vault: ${e.message}`); setReady(true); }); }, []);
  useEffect(() => {
    let active = true;
    loadPricingCache().then((value) => {
      if (!active) return;
      const cache = parsePricingCache(value);
      pricingCacheRef.current = cache;
      setPricingCache(cache);
      setPricingLoaded(true);
    }).catch(() => {
      if (!active) return;
      setPricingError('Saved price cache could not be opened. Collection ownership is unaffected.');
      setPricingLoaded(true);
    });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!ready) return;
    pendingVaultSaves.current += 1;
    setSavingVault(true);
    void saveVault(vault)
      .catch((e: Error) => setError(`Save failed: ${e.message}`))
      .finally(() => {
        pendingVaultSaves.current = Math.max(0, pendingVaultSaves.current - 1);
        setSavingVault(pendingVaultSaves.current > 0);
      });
  }, [vault, ready]);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    fetch(import.meta.env.BASE_URL + 'naruto-catalog.json')
      .then((response) => { if (!response.ok) throw new Error('Catalog update is unavailable.'); return response.json(); })
      .then((value: unknown) => { if (active) setNarutoCatalogUpdate(parseNarutoCatalogUpdate(value)); })
      .catch(() => { /* Local collection use continues if the update file is unavailable. */ });
    return () => { active = false; };
  }, [ready]);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    fetch(import.meta.env.BASE_URL + 'mario-sports-superstars-catalog.json')
      .then((response) => { if (!response.ok) throw new Error('Catalog update is unavailable.'); return response.json(); })
      .then((value: unknown) => { if (active) setMarioSportsCatalogUpdate(parseMarioSportsCatalogUpdate(value)); })
      .catch(() => { /* Local collection use continues if the update file is unavailable. */ });
    return () => { active = false; };
  }, [ready]);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    fetch(import.meta.env.BASE_URL + 'union-arena-catalog.json')
      .then((response) => { if (!response.ok) throw new Error('Catalog update is unavailable.'); return response.json(); })
      .then((value: unknown) => { if (active) setUnionArenaCatalogUpdate(parseUnionArenaCatalogUpdate(value)); })
      .catch(() => { /* Local collection use continues if the update file is unavailable. */ });
    return () => { active = false; };
  }, [ready]);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    fetch(import.meta.env.BASE_URL + 'fftcg-catalog.json')
      .then((response) => { if (!response.ok) throw new Error('Catalog update is unavailable.'); return response.json(); })
      .then((value: unknown) => { if (active) setFinalFantasyCatalogUpdate(parseFinalFantasyCatalogUpdate(value)); })
      .catch(() => { /* Local collection use continues if the update file is unavailable. */ });
    return () => { active = false; };
  }, [ready]);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    fetch(import.meta.env.BASE_URL + 'invincible-catalog.json')
      .then((response) => { if (!response.ok) throw new Error('Catalog update is unavailable.'); return response.json(); })
      .then((value: unknown) => { if (active) setInvincibleCatalogUpdate(parseInvincibleCatalogUpdate(value)); })
      .catch(() => { /* Local collection use continues if the catalog file is unavailable. */ });
    return () => { active = false; };
  }, [ready]);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    fetch(import.meta.env.BASE_URL + 'mtg-final-fantasy-catalog.json')
      .then((response) => { if (!response.ok) throw new Error('Catalog update is unavailable.'); return response.json(); })
      .then((value: unknown) => { if (active) setMtgCatalogUpdate(parseMtgCatalogUpdate(value)); })
      .catch(() => { /* Local collection use continues if the update file is unavailable. */ });
    return () => { active = false; };
  }, [ready]);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    fetch(import.meta.env.BASE_URL + 'pokemon-catalog.json')
      .then((response) => { if (!response.ok) throw new Error('Catalog update is unavailable.'); return response.json(); })
      .then((value: unknown) => { if (active) setPokemonCatalogUpdate(parsePokemonCatalogUpdate(value)); })
      .catch(() => { /* Local collection use continues if the catalog file is unavailable. */ });
    return () => { active = false; };
  }, [ready]);
  useEffect(() => { if (!notice) return; const timer = window.setTimeout(() => setNotice(''), 3600); return () => window.clearTimeout(timer); }, [notice]);

  const refreshPricing = useCallback(async (manual = false) => {
    if (!ready || !pricingLoaded || pricingRefreshInFlight.current || !navigator.onLine) return;
    const cardsToPrice = scryfallCardsForPricing(vault.catalog);
    if (!cardsToPrice.length) return;
    const currentCache = pricingCacheRef.current;
    const cardIds = new Set(currentCache.prices.map((price) => price.cardId));
    const missingCache = cardsToPrice.some((card) => !cardIds.has(card.id));
    if (!manual && !pricingNeedsRefresh(currentCache) && !missingCache) return;
    if (!manual && currentCache.lastAttemptAt && Date.now() - Date.parse(currentCache.lastAttemptAt) < 60 * 60 * 1000) return;
    pricingRefreshInFlight.current = true;
    setPricingRefreshing(true);
    setPricingError('');
    const attemptedAt = new Date().toISOString();
    try {
      const newPrices = await fetchScryfallPrices(cardsToPrice);
      const refreshedAt = new Date().toISOString();
      const nextCache = cachePricingResults(pricingCacheRef.current, newPrices, refreshedAt, true);
      await savePricingCache(nextCache);
      pricingCacheRef.current = nextCache;
      setPricingCache(nextCache);
    } catch (cause) {
      const failedCache = cachePricingResults(pricingCacheRef.current, [], attemptedAt, false);
      try {
        await savePricingCache(failedCache);
        pricingCacheRef.current = failedCache;
        setPricingCache(failedCache);
      } catch { /* Price-cache storage is optional and never participates in vault writes. */ }
      setPricingError(cause instanceof Error ? cause.message : 'Pricing is temporarily unavailable.');
    } finally {
      pricingRefreshInFlight.current = false;
      setPricingRefreshing(false);
    }
  }, [ready, pricingLoaded, vault.catalog]);

  useEffect(() => {
    if (!ready || !pricingLoaded) return;
    const refreshIfDue = () => { if (document.visibilityState === 'visible') void refreshPricing(false); };
    refreshIfDue();
    window.addEventListener('online', refreshIfDue);
    document.addEventListener('visibilitychange', refreshIfDue);
    return () => {
      window.removeEventListener('online', refreshIfDue);
      document.removeEventListener('visibilitychange', refreshIfDue);
    };
  }, [ready, pricingLoaded, refreshPricing]);

  const seriesMap = new Map(vault.catalog.series.map((x) => [x.id, x]));
  const seriesCategory = (seriesId: string) => seriesMap.get(seriesId)?.category ?? 'cards';
  const categorySeries = vault.catalog.series.filter((series) => seriesCategory(series.id) === activeCategory);
  const visibleSets = vault.catalog.sets.filter((set) => !set.archived);
  const navigationSets = visibleSets.filter((set) => !set.parentSetId && set.setKind !== 'release');
  const trackedNavigationSets = navigationSets.filter((set) => set.tracked);
  const fftcgSetPrefixes = useMemo(() => {
    const fftcgSetIds = new Set(vault.catalog.sets.filter((set) => set.seriesId === 'series:final-fantasy-tcg').map((set) => set.id));
    const countsBySet = new Map<string, Map<string, number>>();
    for (const card of vault.catalog.cards) {
      if (!fftcgSetIds.has(card.setId) || card.countsTowardSetCompletion === false) continue;
      const prefix = card.number.match(/^([A-Za-z]+-|\d+-)/)?.[1];
      if (!prefix) continue;
      const counts = countsBySet.get(card.setId) ?? new Map<string, number>();
      counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
      countsBySet.set(card.setId, counts);
    }
    const prefixes = new Map<string, string>();
    for (const [id, counts] of countsBySet) {
      const ranked = [...counts.entries()].sort((left, right) => right[1] - left[1]);
      if (ranked[0] && ranked[0][1] > (ranked[1]?.[1] ?? 0)) prefixes.set(id, ranked[0][0]);
    }
    return prefixes;
  }, [vault.catalog.cards, vault.catalog.sets]);
  const displaySetName = (set: CardSet) => {
    const prefix = set.seriesId === 'series:final-fantasy-tcg' ? fftcgSetPrefixes.get(set.id) : undefined;
    if (set.seriesId === SRG_SERIES_ID && set.setKind === 'release') return formatSrgReleaseLabel(set);
    const name = decodeHtmlAmpersands(set.name);
    return prefix ? `${prefix} · ${name}` : name;
  };
  const trackedCards = getTrackedCards(vault.catalog);
  const categoryTrackedSets = trackedNavigationSets.filter((set) => categorySeries.some((series) => series.id === set.seriesId));
  const selectedSet = navigationSets.find((x) => x.id === setId && seriesCategory(x.seriesId) === activeCategory);
  const selectedSeries = selectedSet ? seriesMap.get(selectedSet.seriesId) : seriesMap.get(selectedCollectionId);
  const selectedSkylanders = activeCategory === 'misc' && selectedSeries?.name.trim().toLowerCase() === 'skylanders';
  const skylandersCategories = selectedSkylanders && selectedSet
    ? visibleSets.filter((set) => set.tracked && set.seriesId === selectedSet.seriesId && set.parentSetId === selectedSet.id)
    : [];
  const selectedReleaseSet = selectedSkylanders
    ? skylandersCategories.find((set) => set.id === releaseSetId)
    : visibleSets.find((set) => set.id === releaseSetId && set.parentSetId === selectedSet?.id && set.setKind === 'release');
  const skylandersGameId = selectedSkylanders ? selectedSet?.id : undefined;
  useEffect(() => {
    // Let initial private sync settle before adding the checklist to this device.
    if (!ready || !skylandersGameId || cloudSync.updateInProgress || cloudSync.mergeReview) return;
    setVault((current) => withSuperchargersChecklist(current, skylandersGameId));
  }, [ready, vault.catalog, skylandersGameId, cloudSync.updateInProgress, cloudSync.mergeReview]);
  const bulkCollectionCards = selectedSeries ? trackedCards.filter((card) => vault.catalog.sets.find((set) => set.id === card.setId)?.seriesId === selectedSeries.id) : [];
  useEffect(() => { setCharacterFilter(''); setSportFilter(''); setHoloFilter('all'); setMtgRarityFilter(''); setMtgColorFilter(''); setMtgTreatmentFilter(''); setMtgGameFilter(''); setMtgProductFilter(''); }, [selectedSet?.id]);
  const cards = useMemo(() => {
    const inSet = selectedReleaseSet
      ? (selectedSkylanders ? [...getCardsInSet(vault.catalog, selectedReleaseSet.id, true), ...getSuperchargersFlatCategoryItems(vault.catalog, selectedReleaseSet.parentSetId ?? '', selectedReleaseSet.id)] : vault.catalog.cards.filter((card) => card.setId === selectedReleaseSet.id))
      : selectedSet ? getCardsInSet(vault.catalog, selectedSet.id, true) : trackedCards;
    return selectedSeries?.id === SRG_SERIES_ID ? sortSrgCards(inSet, vault.catalog.sets)
      : selectedSeries?.id === 'series:kayou-naruto' ? sortNarutoCards(inSet, selectedSet?.rarityScheme)
      : selectedSeries?.id === 'series:final-fantasy-tcg' || selectedSeries?.id === 'series:amiibo:mario-sports-superstars' || selectedSeries?.id === INVINCIBLE_SERIES_ID || selectedSeries?.id === MTG_FINAL_FANTASY_SERIES_ID ? sortCardsByNumber(inSet) : inSet;
  }, [vault.catalog, selectedSet, selectedReleaseSet, selectedSeries, selectedSkylanders, trackedCards]);
  const characterOptions = useMemo(() => [...new Set(cards.map((card) => card.character).filter((value): value is string => !!value))].sort(), [cards]);
  const sportOptions = useMemo(() => [...new Set(cards.map((card) => card.sport).filter((value): value is string => !!value))].sort(), [cards]);
  const showMarioSportsFacets = selectedSeries?.id === 'series:amiibo:mario-sports-superstars';
  const showMtgFacets = selectedSeries?.id === MTG_FINAL_FANTASY_SERIES_ID;
  const mtgRarityOptions = useMemo(() => [...new Set(cards.map((card) => card.rarity).filter((value): value is string => !!value))].sort(), [cards]);
  const mtgColorOptions = useMemo(() => [...new Set(cards.map((card) => {
    const colorIdentity = (card.mtg?.colorIdentity ?? []).join('');
    return colorIdentity || MTG_COLORLESS_FILTER_VALUE;
  }))].sort((left, right) => left.localeCompare(right)), [cards]);
  const mtgTreatmentOptions = useMemo(() => [...new Set(cards.flatMap((card) => card.mtg?.treatments ?? []))].sort(), [cards]);
  const mtgGameOptions = useMemo(() => [...new Set(cards.flatMap((card) => card.mtg?.associatedGames ?? []))].sort(), [cards]);
  const mtgProductOptions = useMemo(() => [...new Set(cards.flatMap((card) => card.mtg?.productAssociations ?? []))].sort(), [cards]);
  const ownershipLookup = useMemo(() => indexOwnership(vault.catalog.ownership), [vault.catalog.ownership]);
  const byId = useMemo(() => { const result = new Map<string, Ownership[]>(); for (const item of vault.catalog.ownership) { const entries = result.get(item.cardId); if (entries) entries.push(item); else result.set(item.cardId, [item]); } return result; }, [vault.catalog.ownership]);
  const inventoryForCard = (cardId: string) => byId.get(cardId) ?? [];
  const visibleCards = useMemo(() => filterCards(cards, vault.catalog.ownership, filter, query, {
    ...(showMarioSportsFacets && characterFilter ? { character: characterFilter } : {}),
    ...(showMarioSportsFacets && sportFilter ? { sport: sportFilter } : {}),
    ...(selectedSeries?.id === SRG_SERIES_ID && holoFilter !== 'all' ? { holo: holoFilter } : {}),
    ...(showMtgFacets && (mtgRarityFilter || mtgColorFilter || mtgTreatmentFilter || mtgGameFilter || mtgProductFilter) ? { mtg: {
      ...(mtgRarityFilter ? { rarity: mtgRarityFilter } : {}),
      ...(mtgColorFilter ? { colorIdentity: mtgColorFilter } : {}),
      ...(mtgTreatmentFilter ? { treatment: mtgTreatmentFilter } : {}),
      ...(mtgGameFilter ? { associatedGame: mtgGameFilter } : {}),
      ...(mtgProductFilter ? { productAssociation: mtgProductFilter } : {}),
    } } : {}),
  }, vault.catalog.sets, ownershipLookup), [cards, filter, query, vault.catalog.ownership, ownershipLookup, vault.catalog.sets, showMarioSportsFacets, characterFilter, sportFilter, selectedSeries?.id, holoFilter, showMtgFacets, mtgRarityFilter, mtgColorFilter, mtgTreatmentFilter, mtgGameFilter, mtgProductFilter]);
  const skylandersContext = useMemo(() => selectedSet
    ? skylandersDisplayContext(selectedSeries, selectedSet, cards) : null, [selectedSeries, selectedSet, cards]);
  const skylandersTypeGroups = useMemo(() => skylandersContext?.show
    ? groupSkylandersItemTypes(visibleCards, skylandersContext.superchargers, vault.catalog.sets)
    : null, [skylandersContext, visibleCards, vault.catalog.sets]);
  const personalArtwork = usePersonalCatalogArtwork(cloudSync.login,
    !!skylandersContext?.superchargers || selectedSeries?.id === 'series:union-arena-tcg');
  const getPersonalCatalogPhoto = (card: CardDefinition) => {
    if (!skylandersContext?.superchargers) return undefined;
    const key = photoKey(card.name);
    const legacyKey = key === 'snowbritestormbladeemployeeedition' ? 'snowbritestormblade' : key;
    return personalSkylandersPhotos.get(key) ?? personalSkylandersPhotos.get(legacyKey)
      ?? personalArtwork?.superchargers.get(key) ?? personalArtwork?.superchargers.get(legacyKey);
  };
  const getPersonalCardFallback = (card: CardDefinition) => personalArtwork?.unionArena.get(card.id);
  const progress = completion(cards, vault.catalog.ownership);
  const srgFullProgress = selectedSeries?.id === SRG_SERIES_ID ? superRareFullCompletion(cards, vault.catalog.ownership, vault.catalog.sets) : null;
  const mtgSeriesCards = showMtgFacets ? vault.catalog.cards.filter((card) => vault.catalog.sets.find((set) => set.id === card.setId)?.seriesId === MTG_FINAL_FANTASY_SERIES_ID) : [];
  const mtgMasterOwned = mtgSeriesCards.filter((card) => cardStatus(card.id, vault.catalog.ownership) === 'owned').length;
  const mtgOptionalTotal = mtgSeriesCards.filter((card) => card.countsTowardSetCompletion === false).length;
  const mtgOptionalOwned = mtgSeriesCards.filter((card) => card.countsTowardSetCompletion === false && cardStatus(card.id, vault.catalog.ownership) === 'owned').length;
  const allProgress = completion(trackedCards, vault.catalog.ownership);
  const mtgTrackedCards = trackedCards.filter((card) => vault.catalog.sets.find((set) => set.id === card.setId)?.seriesId === MTG_FINAL_FANTASY_SERIES_ID);
  const pricingByCardId = useMemo(() => new Map(pricingCache.prices.map((price) => [price.cardId, price])), [pricingCache.prices]);
  const mtgPricingSummary = useMemo(() => computePricingSummary(vault.catalog, pricingCache, MTG_FINAL_FANTASY_SERIES_ID), [vault.catalog, pricingCache]);
  const currentItemLabel = activeCategory === 'cards' ? 'card' : activeCategory === 'media' ? 'DVD' : 'item';
  const itemPlural = activeCategory === 'cards' ? 'cards' : activeCategory === 'media' ? 'DVDs' : 'items';
  const [reviewImport, setReviewImport] = useState(false);
  const categoryManagerSets = visibleSets.filter((set) => seriesCategory(set.seriesId) === activeCategory);
  const managerSearchTerm = manageSetsSearch.trim().toLowerCase();
  const managerMatchingSets = categoryManagerSets.filter((set) => !managerSearchTerm || `${seriesMap.get(set.seriesId)?.name ?? ''} ${displaySetName(set)}`.toLowerCase().includes(managerSearchTerm));
  const categorySetById = new Map(categoryManagerSets.map((set) => [set.id, set]));
  const managerSearchExpandedKeys = new Set<string>();
  if (managerSearchTerm) {
    for (const matchedSet of managerMatchingSets) {
      managerSearchExpandedKeys.add(`series:${matchedSet.seriesId}`);
      let parent = matchedSet.parentSetId ? categorySetById.get(matchedSet.parentSetId) : undefined;
      while (parent) {
        managerSearchExpandedKeys.add(`set:${parent.seriesId}:${parent.id}`);
        parent = parent.parentSetId ? categorySetById.get(parent.parentSetId) : undefined;
      }
    }
  }
  const setManagerRowIds = new Set(managerMatchingSets.map((set) => set.id));
  for (const matchedSet of managerMatchingSets) {
    let parent = matchedSet.parentSetId ? categorySetById.get(matchedSet.parentSetId) : undefined;
    while (parent) {
      setManagerRowIds.add(parent.id);
      parent = parent.parentSetId ? categorySetById.get(parent.parentSetId) : undefined;
    }
  }
  const setManagerRows = categoryManagerSets.filter((set) => setManagerRowIds.has(set.id));
  const setManagerSeries = categorySeries.filter((series) => setManagerRows.some((set) => set.seriesId === series.id));
  const addSetSeries = categorySeries.filter((series) => series.id !== SRG_SERIES_ID);
  const addSetDefaultSeriesId = addSetSeries.some((series) => series.id === selectedSeries?.id) ? selectedSeries!.id : addSetSeries[0]?.id ?? '';
  const narutoUpdatePlan = useMemo(() => narutoCatalogUpdate ? planNarutoCatalogUpdate(vault, narutoCatalogUpdate) : null, [vault, narutoCatalogUpdate]);
  const finalFantasyUpdatePlan = useMemo(() => finalFantasyCatalogUpdate ? planFinalFantasyCatalogUpdate(vault, finalFantasyCatalogUpdate) : null, [vault, finalFantasyCatalogUpdate]);
  const unionArenaUpdatePlan = useMemo(() => unionArenaCatalogUpdate ? planUnionArenaCatalogUpdate(vault, unionArenaCatalogUpdate) : null, [vault, unionArenaCatalogUpdate]);
  const marioSportsUpdatePlan = useMemo(() => marioSportsCatalogUpdate ? planMarioSportsCatalogUpdate(vault, marioSportsCatalogUpdate) : null, [vault, marioSportsCatalogUpdate]);
  const invincibleUpdatePlan = useMemo(() => invincibleCatalogUpdate ? planInvincibleCatalogUpdate(vault, invincibleCatalogUpdate) : null, [vault, invincibleCatalogUpdate]);
  const mtgUpdatePlan = useMemo(() => mtgCatalogUpdate ? planMtgCatalogUpdate(vault, mtgCatalogUpdate) : null, [vault, mtgCatalogUpdate]);
  const pokemonUpdatePlan = useMemo(() => pokemonCatalogUpdate ? planPokemonCatalogUpdate(vault, pokemonCatalogUpdate) : null, [vault, pokemonCatalogUpdate]);
  const srgWorkbookComparison = compareSrgWorkbook(vault.catalog, vault.catalog.ownership, vault.srgWorkbookReviewDecisions ?? []);
  const migrationWarnings = unresolvedMigrationWarnings(vault);
  const srgDiscoveryPlan: SrgDiscoveryPlanItem[] = srgDiscovery ? planSrgDiscovery(vault, srgDiscovery) : [];

  function updateAppNow() {
    if (!updateBlocked) applyAvailableUpdate();
  }

  function reloadUpdatedApp() {
    if (!updateBlocked) window.location.reload();
  }

  useEffect(() => {
    if (ready) setVault((previous) => recordSrgWorkbookObservations(previous, srgWorkbookComparison.actionableDiscrepancies));
  }, [ready, srgWorkbookComparison.actionableDiscrepancies]);

  function updateSetTracking(id: string, tracked: boolean) {
    const target = vault.catalog.sets.find((set) => set.id === id);
    if (!target) return;
    setVault((prev) => ({ ...prev, updatedAt: new Date().toISOString(), catalog: { ...prev.catalog, sets: prev.catalog.sets.map((set) => set.id === id ? { ...set, tracked } : set) } }));
    if (tracked && !trackedNavigationSets.some((set) => set.seriesId === target.seriesId) && !target.parentSetId) {
      setActiveCategory(seriesCategory(target.seriesId));
      setSetId(id);
      setReleaseSetId('');
    } else if (!tracked && setId === id && !target.parentSetId) {
      const nextSet = navigationSets.find((set) => set.seriesId === target.seriesId && set.id !== id && set.tracked);
      setSetId(nextSet?.id ?? '');
      if (!nextSet) setSelectedCollectionId(target.seriesId);
      setReleaseSetId('');
    } else if (!tracked && releaseSetId === id) {
      setReleaseSetId('');
    }
  }

  function selectCategory(category: CollectionCategory) {
    setActiveCategory(category);
    setSelectedCollectionId('');
    setReleaseSetId('');
    setManageSetsSearchCollapsed(new Set());
    const firstSet = trackedNavigationSets.find((set) => seriesCategory(set.seriesId) === category);
    setSetId(firstSet?.id ?? '');
  }

  function openCollection(seriesId: string) {
    const seriesSets = navigationSets.filter((set) => set.seriesId === seriesId);
    const trackedSet = seriesSets.find((set) => set.tracked);
    setActiveCategory(seriesCategory(seriesId));
    setSelectedCollectionId(seriesId);
    setReleaseSetId('');
    if (trackedSet) {
      setSetId(trackedSet.id);
      setModal(null);
    } else if (seriesSets.length) {
      setSetId('');
      setModal(null);
    } else {
      setSetId('');
      setModal('add-set');
    }
  }

  function updateManageSetsSearch(value: string) {
    setManageSetsSearch(value);
    setManageSetsSearchCollapsed(new Set());
  }

  function isManageSectionExpanded(key: string) {
    return manageSetsExpanded.has(key) || (managerSearchExpandedKeys.has(key) && !manageSetsSearchCollapsed.has(key));
  }

  function toggleManageSection(key: string) {
    if (managerSearchExpandedKeys.has(key)) {
      const isExpanded = manageSetsExpanded.has(key) || !manageSetsSearchCollapsed.has(key);
      if (isExpanded) {
        setManageSetsSearchCollapsed((current) => new Set([...current, key]));
      } else {
        setManageSetsSearchCollapsed((current) => {
          const next = new Set(current);
          next.delete(key);
          return next;
        });
      }
      return;
    }
    setManageSetsExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function renderManageSet(series: Series, set: CardSet, seriesRows: CardSet[], depth = 0): ReactNode {
    const children = seriesRows.filter((candidate) => candidate.parentSetId === set.id);
    const descendantSetIds = new Set([set.id]);
    let foundChild = true;
    while (foundChild) {
      foundChild = false;
      for (const candidate of seriesRows) {
        if (candidate.parentSetId && descendantSetIds.has(candidate.parentSetId) && !descendantSetIds.has(candidate.id)) {
          descendantSetIds.add(candidate.id);
          foundChild = true;
        }
      }
    }
    const setCards = [...new Map(vault.catalog.cards.filter((card) => descendantSetIds.has(card.setId)).map((card) => [card.id, card])).values()];
    const requiredCardCount = setCards.filter((card) => card.countsTowardSetCompletion !== false).length;
    const bonusCardCount = setCards.length - requiredCardCount;
    const setProgress = completion(setCards, vault.catalog.ownership);
    const setLabel = `${series.name} ${displaySetName(set)}`;
    const sectionKey = `set:${series.id}:${set.id}`;
    const sectionId = `manage-set-${`${series.id}-${set.id}`.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
    const expanded = isManageSectionExpanded(sectionKey);

    return <section className={`set-manager-set${set.parentSetId ? ' nested' : ''}`} key={set.id} style={{ '--set-depth': depth } as CSSProperties}>
      <button className="set-manager-set-heading" type="button" aria-expanded={expanded} aria-controls={expanded ? sectionId : undefined} aria-label={`${expanded ? 'Collapse' : 'Expand'} ${setLabel}`} onClick={() => toggleManageSection(sectionKey)}>
        <span className="set-manager-set-copy"><strong>{displaySetName(set)}</strong><small>{requiredCardCount} required{bonusCardCount ? ` · ${bonusCardCount} bonus` : ''} · {setProgress.owned} owned</small></span>
        <ChevronDown size={15} aria-hidden="true" className="set-manager-chevron"/>
      </button>
      {expanded && <div className="set-manager-children" id={sectionId}>
        <label className="set-manager-row set-manager-set-row">
          <span className="set-manager-set-copy"><strong>Include in collection</strong></span>
          <span className="set-manager-switch-control">
            <span className="set-switch">
              <input type="checkbox" role="switch" aria-label={`Track ${setLabel}`} checked={!!set.tracked} onChange={(event) => updateSetTracking(set.id, event.target.checked)}/>
              <i aria-hidden="true"/>
            </span>
          </span>
        </label>
        {children.map((child) => renderManageSet(series, child, seriesRows, depth + 1))}
      </div>}
    </section>;
  }

  function updateOwnership(card: CardDefinition, field: 'owned' | 'holo', value: boolean) {
    setVault((prev) => {
      if (field === 'holo' && !isSrgHoloEligible(card, prev.catalog.sets)) return prev;
      const found = prev.catalog.ownership.find((item) => item.cardId === card.id);
      const variantOwnership = { ...(found?.variantOwnership ?? {}) };
      if (field === 'holo') variantOwnership[SRG_HOLO_VARIANT_ID] = value;
      const record: Ownership = {
        cardId: card.id,
        owned: field === 'owned' ? value : found?.owned ?? false,
        ...(found?.ownedFinish || (field === 'owned' && value) ? { ownedFinish: found?.ownedFinish ?? 'normal' } : {}),
        ...(Object.keys(variantOwnership).length ? { variantOwnership } : {}),
        updatedAt: new Date().toISOString(),
      };
      const ownership = [...prev.catalog.ownership.filter((item) => item.cardId !== card.id), record];
      return { ...prev, updatedAt: new Date().toISOString(), catalog: { ...prev.catalog, ownership } };
    });
  }
  function updateOwnedFinish(card: CardDefinition, finish: OwnershipFinish) {
    setVault((prev) => {
      const found = prev.catalog.ownership.find((item) => item.cardId === card.id);
      const record: Ownership = {
        cardId: card.id,
        owned: found?.owned ?? false,
        ownedFinish: finish,
        ...(found?.variantOwnership ? { variantOwnership: found.variantOwnership } : {}),
        updatedAt: new Date().toISOString(),
      };
      const ownership = [...prev.catalog.ownership.filter((item) => item.cardId !== card.id), record];
      return { ...prev, updatedAt: new Date().toISOString(), catalog: { ...prev.catalog, ownership } };
    });
  }
  function applyCollectionOwnership(owned: boolean) {
    if (!selectedSeries || !bulkCollectionCards.length) return;
    const missingCount = bulkCollectionCards.filter((card) => vault.catalog.ownership.find((item) => item.cardId === card.id)?.owned).length;
    if (!owned && missingCount > 0 && !window.confirm(`Mark ${missingCount} owned item(s) in ${selectedSeries.name} as Missing? Separate Holo status will not change.`)) return;
    const seriesId = selectedSeries.id;
    setVault((prev) => {
      const targetCards = getTrackedCards(prev.catalog).filter((card) => prev.catalog.sets.find((set) => set.id === card.setId)?.seriesId === seriesId);
      return { ...prev, updatedAt: new Date().toISOString(), catalog: { ...prev.catalog, ownership: setOwnedForCards(prev.catalog.ownership, targetCards, owned) } };
    });
    setModal(null);
    setNotice(owned ? `Marked ${bulkCollectionCards.length} items as Owned.` : `Marked ${bulkCollectionCards.length} items as Missing.`);
  }
  function addCard(event: ChangeEvent<HTMLFormElement>) {
    event.preventDefault(); const data = new FormData(event.currentTarget);
    const name = String(data.get('name') ?? '').trim();
    const category = selectedSeries?.category ?? 'cards';
    const enteredNumber = String(data.get('number') ?? '').trim();
    const number = enteredNumber || (category === 'cards' ? '' : slugify(name));
    const destinationSet = (selectedSkylanders ? selectedReleaseSet : undefined) ?? selectedSet;
    if (!destinationSet || !number || !name) return;
    if (destinationSet.expectedCardCount !== undefined && vault.catalog.cards.filter((card) => card.setId === destinationSet.id && card.countsTowardSetCompletion !== false).length >= destinationSet.expectedCardCount) { setError(`This set already has its expected ${destinationSet.expectedCardCount} required card slots.`); return; }
    const id = `${destinationSet.id}:${number}`;
    if (vault.catalog.cards.some((card) => card.id === id)) { setError(`${category === 'cards' ? 'Card' : 'Item'} ID ${id} already exists. Use a distinct identifier for this entry.`); return; }
    const card: CardDefinition = { id, setId: destinationSet.id, number, name, ...(category === 'cards' ? { rarity: String(data.get('rarity') ?? '').trim() || undefined } : { category: category === 'media' ? 'DVD' : 'Item' }) };
    setVault((prev) => ({ ...prev, updatedAt: new Date().toISOString(), catalog: { ...prev.catalog, cards: [...prev.catalog.cards, card] } })); setModal(null); setNotice(`${category === 'cards' ? 'Card' : 'Item'} added to your catalog.`);
  }
  function addCollection(event: ChangeEvent<HTMLFormElement>) {
    event.preventDefault(); const data = new FormData(event.currentTarget);
    const name = String(data.get('name') ?? '').trim(); const firstSet = String(data.get('firstSet') ?? '').trim();
    const category = String(data.get('category') ?? activeCategory) as CollectionCategory;
    if (!name || !firstSet || !categories.some((item) => item.id === category)) return;
    const slug = slugify(name); const setSlug = slugify(firstSet);
    if (!slug || !setSlug) { setError('Use a collection name and a set or list name with letters or numbers.'); return; }
    const seriesId = `series:${category}:${slug}`; const id = `set:${category}:${slug}:${setSlug}`;
    if (vault.catalog.series.some((item) => item.id === seriesId)) { setError(`A ${categoryLabel(category).toLowerCase()} collection with that name already exists.`); return; }
    const series = { id: seriesId, name, category };
    const set: CardSet = { id, seriesId, name: firstSet, tracked: true };
    setVault((prev) => ({ ...prev, updatedAt: new Date().toISOString(), catalog: { ...prev.catalog, series: [...prev.catalog.series, series], sets: [...prev.catalog.sets, set] } }));
    setActiveCategory(category); setSetId(id); setModal(null); setNotice(`${name} added to ${categoryLabel(category)}.`);
  }
  function addSet(event: ChangeEvent<HTMLFormElement>) {
    event.preventDefault(); const data = new FormData(event.currentTarget); const name = String(data.get('name') ?? '').trim(); const seriesId = String(data.get('seriesId') ?? '');
    if (!name || !seriesId) return;
    const slug = slugify(name);
    if (!slug) { setError('Use a release, set, or list name with letters or numbers.'); return; }
    const releaseNumber = String(data.get('releaseNumber') ?? '').trim() || undefined;
    if (seriesId === SRG_SERIES_ID) {
      setError('Use Add New Card Set so the platform and official release number are recorded.');
      return;
    }
    const id = `set:${seriesId.replace(/^series:/, '')}:${slug}`;
    if (vault.catalog.sets.some((item) => item.id === id)) { setError('A set with that name already exists in this series.'); return; }
    const set: CardSet = { id, seriesId, name, releaseNumber, tracked: true };
    setVault((prev) => ({ ...prev, updatedAt: new Date().toISOString(), catalog: { ...prev.catalog, sets: [...prev.catalog.sets, set] } })); setActiveCategory(seriesCategory(seriesId)); setSetId(id); setModal(null); setNotice('Set or list created.');
  }
  function addSrgManualRelease(event: ChangeEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const platformId = String(data.get('platformId') ?? '') as SrgPlatformId;
    const releaseNumber = String(data.get('releaseNumber') ?? '').trim();
    const gameTitle = String(data.get('gameTitle') ?? '').trim();
    const releaseDate = String(data.get('releaseDate') ?? '').trim() || undefined;
    const sourceUrl = String(data.get('sourceUrl') ?? '').trim() || undefined;
    if ((platformId !== 'nintendo-switch' && platformId !== 'nintendo-switch-2') || !releaseNumber || !gameTitle) { setError('Choose a platform and enter a release number and game title.'); return; }
    if (sourceUrl) {
      try { const parsed = new URL(sourceUrl); if (parsed.protocol !== 'https:' || parsed.hostname !== 'superraregames.com' || !parsed.pathname.startsWith('/products/')) throw new Error(); }
      catch { setError('Use an official Super Rare Games product URL, or leave the source URL blank.'); return; }
    }
    const result = addSrgRelease(vault.catalog, { platformId, releaseNumber, gameTitle, ...(releaseDate ? { releaseDate } : {}), ...(sourceUrl ? { sourceUrl } : {}), sourceVerification: 'manual', tracked: true });
    if (result.conflict) { setError(result.conflict); return; }
    if (!result.addedSet && result.cardsAdded === 0) { setError('That release is already in this platform collection.'); return; }
    setVault((prev) => ({ ...prev, updatedAt: new Date().toISOString(), catalog: result.catalog }));
    const parentSetId = SRG_PLATFORM_SET_IDS[platformId];
    setActiveCategory('cards'); setSetId(parentSetId); setReleaseSetId(result.set.id); setModal(null);
    setNotice(`${formatSrgReleaseLabel(result.set)} added with ${result.set.cardStructure?.titleCard ? 'Title Card and ' : ''}cards 1–5, and Holo tracking for card 5.`);
  }
  async function checkForSrgReleases() {
    setSrgDiscoveryLoading(true); setSrgDiscoveryError(''); setSrgDiscovery(null); setModal('srg-discovery');
    try {
      const body: unknown = await fetchSrgOfficialCatalog();
      if (!validateSrgDiscoveryResult(body)) throw new Error('The official catalog returned an unrecognized response. Your collection was not changed.');
      setSrgDiscovery(body);
      setVault((prev) => ({ ...prev, updatedAt: new Date().toISOString(), srgCatalogLastCheckedAt: body.checkedAt }));
    } catch (cause) {
      setSrgDiscoveryError(cause instanceof Error ? cause.message : 'Could not check the Super Rare Games catalog.');
    } finally { setSrgDiscoveryLoading(false); }
  }
  function applySrgDiscoveredRelease(release: SrgDiscoveredRelease, existingSetId?: string) {
    const result = addVerifiedSrgDiscoveryItem(vault.catalog, release, existingSetId);
    if (result.conflict || !result.set) { setSrgDiscoveryError(result.conflict ?? 'This release could not be added.'); return; }
    setVault((prev) => ({ ...prev, updatedAt: new Date().toISOString(), srgCatalogLastCheckedAt: srgDiscovery?.checkedAt ?? prev.srgCatalogLastCheckedAt, catalog: result.catalog }));
    setActiveCategory('cards'); setSetId(SRG_PLATFORM_SET_IDS[release.platformId]); setReleaseSetId(result.set.id);
    setNotice(`${formatSrgReleaseLabel(result.set)} is in the collection as Missing.`);
    setSrgDiscoveryError('');
  }
  function applyAllVerifiedSrgReleases() {
    const releases = srgDiscoveryPlan.filter((item) => item.state === 'new').map((item) => item.release);
    if (!releases.length) return;
    let nextCatalog = vault.catalog;
    let firstAdded: { release: SrgDiscoveredRelease; set: CardSet } | undefined;
    for (const release of releases) {
      const result = addVerifiedSrgDiscoveryItem(nextCatalog, release);
      if (result.conflict || !result.set) { setSrgDiscoveryError(result.conflict ?? 'A release could not be added. No proposed releases were saved.'); return; }
      nextCatalog = result.catalog;
      firstAdded ??= { release, set: result.set };
    }
    setVault((prev) => ({ ...prev, updatedAt: new Date().toISOString(), srgCatalogLastCheckedAt: srgDiscovery?.checkedAt ?? prev.srgCatalogLastCheckedAt, catalog: nextCatalog }));
    if (firstAdded) { setActiveCategory('cards'); setSetId(SRG_PLATFORM_SET_IDS[firstAdded.release.platformId]); setReleaseSetId(firstAdded.set.id); }
    setNotice(`Added ${releases.length} verified Super Rare Games card sets as Missing.`);
    setSrgDiscoveryError('');
  }
  function reviewMigrationWarning(warning: MigrationWarning) {
    const card = vault.catalog.cards.find((item) => item.id === warning.cardId);
    const set = card ? vault.catalog.sets.find((item) => item.id === card.setId) : undefined;
    if (card && set) {
      const root = set.parentSetId ? vault.catalog.sets.find((item) => item.id === set.parentSetId) : set;
      setActiveCategory(seriesCategory(set.seriesId));
      setSetId(root?.id ?? set.id);
      setReleaseSetId(set.parentSetId ? set.id : '');
      setFilter('all'); setQuery(''); setSelected(card);
    }
    setModal(null);
  }
  function openSrgWorkbookCard(cardId: string) {
    const card = vault.catalog.cards.find((item) => item.id === cardId);
    const set = card ? vault.catalog.sets.find((item) => item.id === card.setId) : undefined;
    if (!card || !set) { setError('This card is no longer available in the catalog.'); return; }
    setActiveCategory('cards');
    setSetId(set.parentSetId ?? set.id);
    setReleaseSetId(set.parentSetId ? set.id : '');
    setFilter('all'); setQuery(''); setSelectedVersionId(undefined); setSelected(card); setReviewImport(false);
  }
  function setSrgWorkbookReview(entry: SrgWorkbookAuditEntry, status: SrgWorkbookReviewStatus) {
    setVault((prev) => updateSrgWorkbookReview(prev, entry, status, new Date().toISOString()));
  }
  function confirmDismissMigrationWarning() {
    if (!warningToDismiss) return;
    const warningId = migrationWarningId(warningToDismiss.type, warningToDismiss.cardId);
    setVault((prev) => ({ ...prev, updatedAt: new Date().toISOString(), ownershipMigrationAcknowledgments: [...new Set([...prev.ownershipMigrationAcknowledgments, warningId])] }));
    setWarningToDismiss(null); setModal(null);
  }
  function addImage(card: CardDefinition, url: string, kind: 'verified-remote' | 'user-provided', requestedVariantId?: string) {
    const variantId = requestedVariantId ?? `${card.id}:standard`;
    const source = { url, source: kind, ...(kind === 'verified-remote' ? { verifiedAt: new Date().toISOString() } : {}) } as const;
    setVault((prev) => {
      const current = prev.catalog.variants.find((variant) => variant.id === variantId);
      const variant: CardVariant = current
        ? { ...current, imageUrls: current.imageUrls.some((image) => image.url === url) ? current.imageUrls : [...current.imageUrls, source] }
        : { id: variantId, cardId: card.id, name: 'Standard', imageUrls: [source] };
      return { ...prev, updatedAt: new Date().toISOString(), catalog: { ...prev.catalog, variants: [...prev.catalog.variants.filter((item) => item.id !== variantId), variant] } };
    });
  }
  function exportJson() { download('collect-everything-backup.json', JSON.stringify(vault, null, 2), 'application/json'); }
  function exportMissingChecklist() {
    const checklist = buildMissingChecklist(cards, vault.catalog.sets, vault.catalog.ownership);
    if (!checklist) {
      setNotice(`No missing required items in ${selectedReleaseSet?.name ?? selectedSet?.name ?? selectedSeries?.name ?? 'this selection'}.`);
      return;
    }
    const scope = (selectedReleaseSet?.name ?? selectedSet?.name ?? selectedSeries?.name ?? 'collection')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    download(`${scope}-missing-checklist.txt`, checklist, 'text/plain;charset=utf-8');
    setNotice('Missing checklist downloaded. Optional printings are excluded; Super Rare Games Holo is listed separately.');
  }
  function exportCsv() {
    const rows: (string | number | boolean)[][] = [['card_id', 'set_id', 'card_number', 'name', 'owned', 'owned_finish', 'holo']];
    for (const card of vault.catalog.cards) {
      const item = vault.catalog.ownership.find((ownership) => ownership.cardId === card.id);
      const hasHolo = isSrgHoloEligible(card, vault.catalog.sets);
      rows.push([card.id, card.setId, card.number, decodeHtmlAmpersands(card.name), item?.owned ?? false, item?.ownedFinish ?? '', hasHolo ? isHoloOwned(card.id, vault.catalog.ownership) : '']);
    }
    download('collect-everything-ownership.csv', rows.map((row) => row.map(csvCell).join(',')).join('\n'), 'text/csv');
  }
  async function importPersonalPhotoPack(file?: File) {
    if (!file) return;
    try {
      if (file.size > photoPackMaxBytes) throw new Error('This photo pack is too large.');
      const next = savePersonalSkylandersPhotos(await file.text());
      setPersonalSkylandersPhotos(next);
      setPhotoPackMessage(`${next.size} photo references loaded on this device.`);
    } catch (error) {
      setPhotoPackMessage(`Photo pack not changed: ${error instanceof Error ? error.message : 'Could not read the file.'}`);
    }
  }

  function removePersonalPhotoPack() {
    try {
      clearPersonalSkylandersPhotos();
      setPersonalSkylandersPhotos(new Map());
      setPhotoPackMessage('Local photo pack removed from this device.');
    } catch { setPhotoPackMessage('Could not remove this photo pack.'); }
  }

  async function importFile(file?: File) {
    if (!file) return;
    try {
      if (file.name.toLowerCase().endsWith('.csv')) {
        const parsed = parseCsv(await file.text()); if (parsed.errors.length) throw new Error(parsed.errors.join(' '));
        const checked = validateInventoryRows(parsed.rows, vault.catalog.cards, vault.catalog.variants, vault.catalog.sets); if (checked.errors.length) throw new Error(checked.errors.join(' '));
        if (checked.ambiguousDuplicateOnlyCardIds.length && !window.confirm(`This legacy CSV has ${checked.ambiguousDuplicateOnlyCardIds.length} card(s) with duplicate quantity but no Personal quantity. Those cards will remain Missing, as required by the ownership migration rule. Their old quantity rows will be kept in the JSON backup for recovery. Continue?`)) return;
        const effectiveUpdates = checked.updates.map((next) => {
          const current = vault.catalog.ownership.find((item) => item.cardId === next.cardId);
          const variantOwnership = { ...(current?.variantOwnership ?? {}), ...(next.variantOwnership ?? {}) };
          return { ...next, ...(next.ownedFinish ? {} : current?.ownedFinish ? { ownedFinish: current.ownedFinish } : {}), ...(Object.keys(variantOwnership).length ? { variantOwnership } : {}) };
        });
        const changed = effectiveUpdates.filter((next) => { const current = vault.catalog.ownership.find((item) => item.cardId === next.cardId); return !current || current.owned !== next.owned || current.ownedFinish !== next.ownedFinish || JSON.stringify(current.variantOwnership ?? {}) !== JSON.stringify(next.variantOwnership ?? {}); });
        if (changed.length && !window.confirm(`This CSV changes ownership for ${changed.length} item${changed.length === 1 ? '' : 's'}. Apply those changes? Other items will be kept.`)) return;
        const proposed = new Map(vault.catalog.ownership.map((item) => [item.cardId, item])); effectiveUpdates.forEach((item) => proposed.set(item.cardId, item));
        const migrationBackup: OwnershipMigrationBackup | null = checked.legacyRecords.length ? {
          id: `ownership-migration:csv:${Date.now()}`,
          sourceSchemaVersion: 7,
          migratedAt: new Date().toISOString(),
          ownershipRecords: checked.legacyRecords,
          acquisitionRecords: [],
          ambiguousDuplicateOnlyCardIds: checked.ambiguousDuplicateOnlyCardIds,
          conflictingHoloCardIds: [],
        } : null;
        setVault((prev) => ({ ...prev, updatedAt: new Date().toISOString(), catalog: { ...prev.catalog, ownership: [...proposed.values()] }, ownershipMigrationBackups: migrationBackup ? [...prev.ownershipMigrationBackups, migrationBackup] : prev.ownershipMigrationBackups }));
        setNotice(`Imported ownership for ${parsed.rows.length} item rows.`);
      } else {
    const incoming = migrateVault(JSON.parse(await file.text()));
        const conflicts = findConflicts(vault, incoming);
        let restored: VaultData;
        if (conflicts.length) {
          const restore = window.confirm(`This backup has ${conflicts.length} records that differ from this app. Restore it while keeping this app’s current catalog definitions? Set tracking and archived status will come from the backup; Owned status will use the newer saved change; backup-only records and saved images will be added. Continue?`);
          if (!restore) return;
          restored = restoreBackupIntoCurrentCatalog(vault, incoming);
        } else {
          const merge = window.confirm(`Restore ${incoming.catalog.cards.length} cards and merge non-conflicting records with your current vault? No records will be deleted.`);
          if (!merge) return;
          restored = mergeVault(vault, incoming);
        }
        setVault(restored);
        const preferredSet = restored.catalog.sets.find((item) => item.seriesId === SRG_SERIES_ID && !item.archived && item.tracked) ?? restored.catalog.sets.find((item) => !item.archived && item.tracked) ?? restored.catalog.sets.find((item) => !item.archived);
        if (preferredSet) { setActiveCategory(seriesCategory(preferredSet.seriesId)); setSetId(preferredSet.id); }
        setNotice(conflicts.length
          ? 'Backup restored using this app’s current catalog. Owned status, set tracking, custom records, and saved images were carried forward.'
          : `Backup restored with ${incoming.catalog.cards.length} card definitions across ${incoming.catalog.sets.length} sets.`);
      }
      setError('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Import failed.'); }
  }

  function applyNarutoUpdate() {
    if (!narutoCatalogUpdate || !narutoUpdatePlan?.hasChanges || narutoUpdatePlan.conflicts.length) return;
    try {
      setVault(applyNarutoCatalogUpdate(vault, narutoCatalogUpdate));
      setShowNarutoUpdateReview(false);
      setNotice('Naruto Kayou catalog added. Your ownership status was kept.');
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Naruto catalog update failed.');
    }
  }

  function applyPokemonUpdate() {
    if (!pokemonCatalogUpdate || !pokemonUpdatePlan?.hasChanges || pokemonUpdatePlan.conflicts.length) return;
    try {
      setVault(applyPokemonCatalogUpdate(vault, pokemonCatalogUpdate));
      setActiveCategory('cards');
      setSetId(pokemonCatalogUpdate.sets.find((set) => set.trackedByDefault)?.id ?? '');
      setReleaseSetId('');
      setShowPokemonUpdateReview(false);
      setNotice(`Added ${pokemonCatalogUpdate.cards.length.toLocaleString()} Pokémon TCG cards across ${pokemonCatalogUpdate.sets.length} sets. All start Missing.`);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Pokémon catalog update failed.');
    }
  }

  function applyFinalFantasyUpdate() {
    if (!finalFantasyCatalogUpdate || !finalFantasyUpdatePlan?.hasChanges || finalFantasyUpdatePlan.conflicts.length) return;
    try {
      setVault(applyFinalFantasyCatalogUpdate(vault, finalFantasyCatalogUpdate));
      setActiveCategory('cards');
      setSetId(finalFantasyCatalogUpdate.sets.find((set) => set.trackedByDefault)?.id ?? '');
      setShowFinalFantasyUpdateReview(false);
      setNotice(`Added ${finalFantasyCatalogUpdate.sets.length} Final Fantasy TCG sets, ${finalFantasyCatalogUpdate.cards.length.toLocaleString()} card definitions, and Normal/Foil image versions. Existing ownership was kept.`);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Final Fantasy catalog update failed.');
    }
  }

  function applyUnionArenaUpdate() {
    if (!unionArenaCatalogUpdate || !unionArenaUpdatePlan?.hasChanges || unionArenaUpdatePlan.conflicts.length) return;
    try {
      setVault(applyUnionArenaCatalogUpdate(vault, unionArenaCatalogUpdate));
      setShowUnionArenaUpdateReview(false);
      setNotice(`Added ${unionArenaCatalogUpdate.sets.length} English Union Arena products. All sets start turned off; no ownership was added.`);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Union Arena catalog update failed.');
    }
  }

  function applyMarioSportsUpdate() {
    if (!marioSportsCatalogUpdate || !marioSportsUpdatePlan?.hasChanges || marioSportsUpdatePlan.conflicts.length) return;
    try {
      setVault(applyMarioSportsCatalogUpdate(vault, marioSportsCatalogUpdate));
      setActiveCategory('cards');
      setSetId(marioSportsCatalogUpdate.set.id);
      setShowMarioSportsUpdateReview(false);
      setNotice('Mario Sports Superstars added with your confirmed ownership choices.');
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Mario Sports Superstars catalog update failed.');
    }
  }

  function applyInvincibleUpdate() {
    if (!invincibleCatalogUpdate || !invincibleUpdatePlan?.hasChanges || invincibleUpdatePlan.conflicts.length) return;
    try {
      setVault(applyInvincibleCatalogUpdate(vault, invincibleCatalogUpdate));
      setActiveCategory('cards');
      const firstSeason = invincibleCatalogUpdate.sets.find((set) => set.trackedByDefault);
      if (firstSeason) setSetId(firstSeason.id);
      setReleaseSetId('');
      setShowInvincibleUpdateReview(false);
      setNotice(`Added ${invincibleCatalogUpdate.cards.length.toLocaleString()} Invincible checklist cards across ${invincibleCatalogUpdate.sets.length} seasons. All are Missing.`);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Invincible catalog update failed.');
    }
  }

  function applyMtgUpdate() {
    if (!mtgCatalogUpdate || !mtgUpdatePlan?.hasChanges || mtgUpdatePlan.conflicts.length) return;
    try {
      setVault(applyMtgCatalogUpdate(vault, mtgCatalogUpdate));
      setActiveCategory('cards');
      setSetId(mtgCatalogUpdate.sets.find((set) => set.id === 'set:mtg-final-fantasy:fin')?.id ?? '');
      setShowMtgUpdateReview(false);
      setNotice(`Added ${mtgCatalogUpdate.cards.length.toLocaleString()} Magic: The Gathering — Final Fantasy printing definitions. All new cards start Missing; existing ownership was kept.`);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Magic: The Gathering — Final Fantasy catalog update failed.');
    }
  }

  const goHome = () => { setSetId(''); setSelectedCollectionId(''); setReleaseSetId(''); setSelected(null); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const activeName = selectedSet ? `${selectedSeries?.name ?? 'Collection'} ${displaySetName(selectedReleaseSet ?? selectedSet)}` : selectedSeries?.name ?? categoryLabel(activeCategory);

  if (!ready) return <div className="app-shell app-loading" aria-busy="true">
    <main className="main-content"><header className="topbar" aria-label="Primary navigation"><div className="mobile-brand"><img src={`${import.meta.env.BASE_URL}collect-wordmark.svg`} alt="Collect!"/></div><span className="crumb">COLLECTIONS <span>/</span> <b>LOCAL VAULT</b></span></header>
      <section className="local-vault-loading" role={error ? 'alert' : 'status'}><ShieldCheck size={22}/><div><strong>{error ? 'Your local vault could not be opened.' : 'Opening your local vault…'}</strong><p>{error || 'Collection controls will appear after this device’s saved data is ready.'}</p>{error && <button className="button outline" type="button" onClick={() => window.location.reload()}>Retry opening vault</button>}</div></section>
    </main>
  </div>;

  const renderCollectionTile = (card: CardDefinition) => <CardTile key={card.id} card={card} personalCatalogPhoto={getPersonalCatalogPhoto(card)} personalCardFallback={getPersonalCardFallback(card)} inventory={inventoryForCard(card.id)} variants={vault.catalog.variants.filter((v) => v.cardId === card.id)} sets={vault.catalog.sets} view={view} itemLabel={currentItemLabel} price={pricingByCardId.get(card.id)} priceCache={pricingCache} onOpen={(variantId) => { setSelected(card); setSelectedVersionId(variantId); }} onOwnershipChange={updateOwnership} onFinishChange={updateOwnedFinish}/>;

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><img className="brand-wordmark" src={`${import.meta.env.BASE_URL}collect-wordmark.svg`} alt="Collect!"/><small>EVERYTHING, COLLECTED.</small></div>
      <button className="nav-item active"><Grid2X2 size={18} /> Overview</button>
      <div className="sidebar-label">YOUR COLLECTIONS <button aria-label="Add a collection" className="icon-button small" onClick={() => setModal('add-collection')}><Plus size={15} /></button></div>
      {vault.catalog.series.map((series) => { const seriesCards = trackedCards.filter((card) => vault.catalog.sets.find((set) => set.id === card.setId)?.seriesId === series.id); const done = completion(seriesCards, vault.catalog.ownership); const kind = seriesCategory(series.id); return <button className={`collection-nav ${series.id === selectedSeries?.id ? 'chosen' : ''}`} key={series.id} onClick={() => openCollection(series.id)}><span className={`collection-dot ${kind === 'cards' ? 'lime' : kind === 'media' ? 'blue' : 'purple'}`}></span><span>{series.name}<small>{categoryLabel(kind)}</small></span><span className="nav-count">{done.owned}/{done.total}</span></button>; })}
      <div className="sidebar-foot"><div className="local-badge"><span className="pulse"></span>{cloudSync.status === 'synced' ? 'Synced vault' : 'Local vault'} <span>●</span></div><p>{cloudSync.status === 'synced' ? 'Private backup is connected.' : 'Your collection stays on this device.'}</p><button className="nav-item" onClick={() => setModal('help')}><CircleHelp size={17} /> How it works</button></div>
    </aside>

    <main className="main-content">
      <header className="topbar" aria-label="Primary navigation"><div className="crumb">COLLECTIONS <span>/</span> <b>{activeName.toUpperCase()}</b></div><div className="mobile-brand"><img src={`${import.meta.env.BASE_URL}collect-wordmark.svg`} alt="Collect!"/></div><div className="top-actions"><button className="topbar-icon-button" onClick={() => setModal('help')} aria-label="Settings"><Settings2 size={16}/></button><button className="topbar-icon-button" onClick={goHome} aria-label="Home"><Home size={16}/></button><label className="topbar-icon-button" htmlFor="vault-import-file" aria-label="Import backup or CSV" title="Import backup or CSV"><Upload size={16}/></label><span className="account-id" title={cloudSync.login ? `GitHub account ${cloudSync.login}` : 'Local profile'}>{cloudSync.login || 'Local'}</span><button className={`sync-trigger ${cloudSync.status}`} onClick={() => setModal('sync')} aria-label={`Private sync: ${syncButtonLabel(cloudSync.status)}`}><Cloud size={15}/><span>{syncButtonLabel(cloudSync.status)}</span></button><button className="avatar" aria-label={cloudSync.login ? `GitHub account ${cloudSync.login}` : 'Local profile'}>{cloudSync.login ? cloudSync.login.slice(0, 1).toUpperCase() : 'V'}</button></div></header>
      <input id="vault-import-file" className="file-picker-input" type="file" accept=".json,.csv,application/json,text/csv" onChange={(e) => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ''; void importFile(file); }}/>
      <div className="content-wrap">
        {ready && migrationWarnings.length > 0 && <section className="ownership-migration-notice" aria-label="Ownership migration warnings"><div><strong>{migrationWarnings.length} older ownership item{migrationWarnings.length === 1 ? '' : 's'} need review.</strong><p>Review each item and acknowledge it. Dismissing a warning never changes ownership; original migration records remain in your JSON backup.</p><div className="migration-warning-list">{migrationWarnings.map((warning) => <article key={warning.id}><div><b>{warning.seriesName} · {warning.setName}</b><strong>{warning.cardName}{warning.cardNumber ? ` · ${warning.cardNumber}` : ''}</strong><small>{warning.explanation}</small></div><div className="migration-warning-actions"><button className="button subtle" onClick={() => reviewMigrationWarning(warning)}>Review item</button><button className="button outline" onClick={() => { setWarningToDismiss(warning); setModal('migration-warning'); }}>Confirm &amp; Dismiss</button></div></article>)}</div></div><button className="button outline migration-backup" onClick={exportJson}><Download size={14}/> Download backup</button></section>}
        {ready && narutoUpdatePlan && (narutoUpdatePlan.hasChanges || narutoUpdatePlan.conflicts.length > 0) && <section className="catalog-update-banner" aria-label="Naruto catalog update available"><div><strong>Naruto Kayou catalog is ready</strong><p>{narutoCatalogUpdate?.sets.length} sets · {narutoCatalogUpdate?.cards.length.toLocaleString()} card definitions · verified names and image links</p></div><button className="button primary" onClick={() => setShowNarutoUpdateReview(true)}>{narutoUpdatePlan.conflicts.length ? 'Review conflict' : 'Review update'}</button></section>}
        {ready && pokemonUpdatePlan && (pokemonUpdatePlan.hasChanges || pokemonUpdatePlan.conflicts.length > 0) && <section className="catalog-update-banner" aria-label="Pokémon TCG catalog update available"><div><strong>Pokémon TCG cards are ready</strong><p>{pokemonCatalogUpdate?.sets.length} English sets · {pokemonCatalogUpdate?.cards.length.toLocaleString()} numbered cards · {pokemonUpdatePlan.imagesToAdd} image links to add</p></div><button className="button primary" onClick={() => setShowPokemonUpdateReview(true)}>{pokemonUpdatePlan.conflicts.length ? 'Review conflict' : 'Review catalog'}</button></section>}
        {ready && finalFantasyUpdatePlan && (finalFantasyUpdatePlan.hasChanges || finalFantasyUpdatePlan.conflicts.length > 0) && <section className="catalog-update-banner" aria-label="Final Fantasy TCG catalog update available"><div><strong>Final Fantasy TCG catalog is ready</strong><p>{finalFantasyCatalogUpdate?.sets.length} sets · {finalFantasyCatalogUpdate?.cards.length.toLocaleString()} card definitions · Normal, Foil, and sourced Full Art versions</p></div><button className="button primary" onClick={() => setShowFinalFantasyUpdateReview(true)}>{finalFantasyUpdatePlan.conflicts.length ? 'Review conflict' : 'Review update'}</button></section>}
        {ready && unionArenaUpdatePlan && (unionArenaUpdatePlan.hasChanges || unionArenaUpdatePlan.conflicts.length > 0) && <section className="catalog-update-banner" aria-label="Union Arena catalog update available"><div><strong>Union Arena English catalog is ready</strong><p>{unionArenaCatalogUpdate?.sets.length} products · {unionArenaCatalogUpdate?.cards.length.toLocaleString()} required cards · {unionArenaUpdatePlan.optionalCardsToAdd.toLocaleString()} optional parallel prints</p></div><button className="button primary" onClick={() => setShowUnionArenaUpdateReview(true)}>{unionArenaUpdatePlan.conflicts.length ? 'Review conflict' : 'Review update'}</button></section>}
        {ready && marioSportsUpdatePlan && (marioSportsUpdatePlan.hasChanges || marioSportsUpdatePlan.conflicts.length > 0) && <section className="catalog-update-banner" aria-label="Mario Sports Superstars collection ready"><div><strong>Mario Sports Superstars is ready</strong><p>90 amiibo cards · {marioSportsUpdatePlan.ownershipToMarkOwned} catalog entries to mark owned · five sports</p></div><button className="button primary" onClick={() => setShowMarioSportsUpdateReview(true)}>{marioSportsUpdatePlan.conflicts.length ? 'Review conflict' : 'Review collection'}</button></section>}
        {ready && invincibleUpdatePlan && (invincibleUpdatePlan.hasChanges || invincibleUpdatePlan.conflicts.length > 0) && <section className="catalog-update-banner" aria-label="Invincible card catalog available"><div><strong>Invincible trading cards are ready</strong><p>{invincibleCatalogUpdate?.sets.map((set) => `${set.name}: ${set.cardCount}`).join(' · ')} · {invincibleCatalogUpdate?.cards.length.toLocaleString()} checklist entries · parallel variants excluded</p></div><button className="button primary" onClick={() => setShowInvincibleUpdateReview(true)}>{invincibleUpdatePlan.conflicts.length ? 'Review conflict' : 'Review catalog'}</button></section>}
        {ready && mtgUpdatePlan && (mtgUpdatePlan.hasChanges || mtgUpdatePlan.conflicts.length > 0) && <section className="catalog-update-banner" aria-label="Magic Final Fantasy catalog update available"><div><strong>Magic: The Gathering — Final Fantasy catalog is ready</strong><p>{mtgCatalogUpdate?.sets.length} card lists · {mtgCatalogUpdate?.cards.length.toLocaleString()} individual printings · {mtgCatalogUpdate?.imageCoverage.withImage.toLocaleString()} image links</p></div><button className="button primary" onClick={() => setShowMtgUpdateReview(true)}>{mtgUpdatePlan.conflicts.length ? 'Review conflict' : 'Review update'}</button></section>}
        <section className="welcome-row"><div><div className="eyebrow"><Sparkles size={14} /> YOUR COLLECTION, IN FOCUS</div><h1>Good to see you.<br/><span>Let’s make some room.</span></h1><p className="lede">A considered home for everything you collect.</p></div><div className="progress-orbit" aria-label={`${allProgress.owned} of ${allProgress.total} collectible items owned`}><div><strong>{allProgress.percent}<small>%</small></strong><span>COMPLETE</span></div><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="51"/><circle className="orbit-progress" cx="60" cy="60" r="51" style={{ strokeDashoffset: 320 - 320 * allProgress.percent / 100 }}/></svg></div></section>

        <section className="category-picker" aria-label="Choose a collection category"><div className="eyebrow">START WITH A TYPE</div><div className="category-choice" role="group" aria-label="Collection category">{categories.map((category) => <button key={category.id} aria-pressed={activeCategory === category.id} className={activeCategory === category.id ? 'active' : ''} onClick={() => selectCategory(category.id)}>{category.label}</button>)}</div></section>

        <section className="summary-grid" aria-label="Collection summary"><Metric label="UNIQUE ITEMS" value={allProgress.total.toString().padStart(2, '0')} detail="in tracked sets" icon={<BookOpen size={17}/>} /><Metric label="IN YOUR VAULT" value={allProgress.owned.toString().padStart(2, '0')} detail="unique required items owned" icon={<Check size={17}/>} /><Metric label="STILL CHASING" value={trackedCards.filter((c) => c.countsTowardSetCompletion !== false && cardStatus(c.id, vault.catalog.ownership) === 'missing').length.toString().padStart(2, '0')} detail="required items not yet collected" icon={<ImagePlus size={17}/>} /></section>

        {activeCategory === 'cards' && <MarketPricingPanel summary={mtgPricingSummary} cache={pricingCache} refreshing={pricingRefreshing} error={pricingError} supportedItems={mtgTrackedCards.length} onRefresh={() => void refreshPricing(true)}/>}

        <section className="collection-section">
          <div className="section-heading"><div><div className="eyebrow">THE ARCHIVE</div><h2>Your collections <span className="heading-count">{categorySeries.length.toString().padStart(2, '0')}</span></h2></div><div className="heading-actions"><button className="button outline" onClick={() => { setManageSetsSearch(''); setModal('manage-sets'); }}>Manage sets</button><button className="button outline" onClick={() => setModal('add-collection')}><Plus size={16}/> Add collection</button></div></div>
           {categorySeries.length ? <div className="collection-list">{categorySeries.map((series, index) => {
              const allSets = navigationSets.filter((s) => s.seriesId === series.id); const sets = allSets.filter((s) => s.tracked); const seriesCards = trackedCards.filter((c) => vault.catalog.sets.find((set) => set.id === c.setId)?.seriesId === series.id); const done = completion(seriesCards, vault.catalog.ownership); const kind = seriesCategory(series.id); const accent = kind === 'cards' ? (index === 0 ? 'cover-naruto' : 'cover-blue') : kind === 'media' ? 'cover-blue' : 'cover-purple'; const releaseCount = visibleSets.filter((s) => allSets.some((root) => root.id === s.parentSetId)).length; const setSummary = series.id === SRG_SERIES_ID ? `${sets.length} platforms · ${releaseCount} releases` : sets.length ? `${sets.length} tracked · ${allSets.length} available` : `${allSets.length} sets available · none tracked`;
              return <button className={`collection-row ${accent}`} key={series.id} onClick={() => openCollection(series.id)}>
                <span className={`collection-row-dot ${kind}`} aria-hidden="true"/>
                <span className="collection-row-copy"><span className="cover-tag">{categoryLabel(kind).toUpperCase()}</span><strong>{series.name}</strong><small className="cover-sub">{setSummary}</small></span>
                <span className="collection-row-progress"><strong>{done.owned} / {done.total}</strong><small>{done.total ? `${itemsLabel(kind).toUpperCase()} · ${done.percent}%` : 'READY TO TRACK'}</small><span className="mini-progress"><i style={{ width: `${done.percent}%` }}/></span></span>
                <span className="cover-arrow" aria-hidden="true">↗</span>
              </button>;
          })}</div> : <div className="empty-state category-empty"><div className="empty-art"><Archive size={27}/><span>✦</span></div><h3>No {categoryLabel(activeCategory).toLowerCase()} collections yet</h3><p>Start a collection here, or choose another category.</p><button className="button primary" onClick={() => setModal('add-collection')}><Plus size={16}/> Add a {categoryLabel(activeCategory).toLowerCase()} collection</button></div>}
        </section>

        {selectedSeries && !selectedSet ? <section className="cards-section"><div className="empty-state"><div className="empty-art"><Archive size={27}/><span>✦</span></div><h3>No sets are tracked for {selectedSeries.name}</h3><p>{navigationSets.filter((set) => set.seriesId === selectedSeries.id).length} available sets are kept in your vault. Choose which ones to show in your collection.</p><button className="button primary" onClick={() => { setManageSetsSearch(selectedSeries.name); setManageSetsSearchCollapsed(new Set()); setModal('manage-sets'); }}>Choose sets to track</button></div></section> : selectedSet ? <section className="cards-section">
          <div className="section-heading cards-heading"><div><div className="eyebrow">{categoryLabel(activeCategory).toUpperCase()} CATALOG</div><h2>{displaySetName(selectedReleaseSet ?? selectedSet)} <span className="heading-count">{cards.length.toString().padStart(2, '0')}</span></h2></div><div className="heading-actions">{selectedSeries && trackedNavigationSets.filter((set) => set.seriesId === selectedSeries.id).length > 1 && <label className="set-picker-label"><span>{selectedSeries.id === SRG_SERIES_ID ? 'PLATFORM' : selectedSkylanders ? 'GAME' : 'SET'}</span><select aria-label={selectedSeries.id === SRG_SERIES_ID ? 'Select platform' : selectedSkylanders ? 'Select Skylanders game' : 'Select set'} value={selectedSet.id} onChange={(e) => { setSetId(e.target.value); setReleaseSetId(''); }} >{(selectedSeries.id === 'series:final-fantasy-tcg' ? sortFinalFantasySets(trackedNavigationSets.filter((set) => set.seriesId === selectedSeries.id)) : trackedNavigationSets.filter((set) => set.seriesId === selectedSeries.id)).map((set) => <option key={set.id} value={set.id}>{displaySetName(set)}</option>)}</select></label>}{selectedSeries?.id === SRG_SERIES_ID && <label className="set-picker-label release-picker-label"><span>RELEASE</span><select aria-label="Select Super Rare Games release" value={selectedReleaseSet?.id ?? ''} onChange={(e) => setReleaseSetId(e.target.value)}><option value="">All releases</option>{sortSrgReleaseSets(visibleSets.filter((set) => set.parentSetId === selectedSet.id && set.setKind === 'release' && set.tracked)).map((set) => <option key={set.id} value={set.id}>{displaySetName(set)}</option>)}</select></label>}{skylandersCategories.length > 0 && <label className="set-picker-label release-picker-label"><span>CATEGORY</span><select aria-label="Select Skylanders category" value={selectedReleaseSet?.id ?? ""} onChange={(e) => setReleaseSetId(e.target.value)}><option value="">All categories</option>{skylandersCategories.map((set) => <option key={set.id} value={set.id}>{displaySetName(set)}</option>)}</select></label>}{selectedSeries?.id === SRG_SERIES_ID && <><button className="button outline" onClick={() => void checkForSrgReleases()} disabled={srgDiscoveryLoading}><RefreshCw size={15} className={srgDiscoveryLoading ? 'spin' : ''}/> Check for New Releases</button><button className="button outline" onClick={() => { setError(''); setModal('add-srg-release'); }}><Plus size={16}/> Add New Card Set</button></>}{selectedSeries && selectedSeries.id !== SRG_SERIES_ID && <button className="button outline" onClick={() => setModal('add-set')}><Plus size={16}/> Add set or list</button>}{selectedSeries?.id !== SRG_SERIES_ID && <button className="button primary" onClick={() => setModal('add-card')}><Plus size={16}/> Add {currentItemLabel}</button>}</div></div>
          <div className="toolbar"><div className="search-box"><Search size={16}/><input aria-label={`Search ${itemPlural}`} placeholder={activeCategory === 'cards' ? 'Find a card, number, rarity…' : `Find a ${currentItemLabel}, title, or ID…`} value={query} onChange={(e) => setQuery(e.target.value)}/>{query && <button aria-label="Clear search" onClick={() => setQuery('')}><X size={14}/></button>}</div><div className="tool-right"><button className={`button subtle ${showFilters ? 'selected' : ''}`} onClick={() => setShowFilters(!showFilters)}><SlidersHorizontal size={15}/> Filters {(filter !== 'all' || characterFilter || sportFilter || holoFilter !== 'all' || mtgRarityFilter || mtgColorFilter || mtgTreatmentFilter || mtgGameFilter || mtgProductFilter) && <i className="filter-dot"/>}</button><div className="view-switch" aria-label={`${categoryLabel(activeCategory)} view`}>{(['gallery', 'list', 'checklist'] as View[]).map((v) => <button key={v} className={view === v ? 'active' : ''} aria-label={`${v} view`} aria-pressed={view === v} onClick={() => setView(v)}>{v === 'gallery' ? <Grid2X2 size={15}/> : v === 'list' ? <List size={16}/> : <Check size={16}/>}</button>)}</div></div></div>
          {selectedSeries && bulkCollectionCards.length > 0 && <div className="bulk-ownership-action"><div className="bulk-ownership-buttons"><button className="button outline" onClick={() => setModal('bulk-ownership')}>Bulk ownership</button><button className="button outline" onClick={exportMissingChecklist} aria-label="Download missing checklist"><Download size={14}/> Missing checklist</button></div><span>Across {bulkCollectionCards.length} items in tracked {selectedSeries.name} sets</span></div>}
          {showFilters && <div className="filter-row"><span>SHOW</span>{(['all', 'owned', 'missing'] as Filter[]).map((value) => <button key={value} className={`filter-chip ${filter === value ? 'active' : ''}`} onClick={() => setFilter(value)}>{value[0].toUpperCase() + value.slice(1)}</button>)}{selectedSeries?.id === SRG_SERIES_ID && <label className="taxonomy-filter">HOLO<select aria-label="Filter Holo variants" value={holoFilter} onChange={(event) => setHoloFilter(event.target.value as typeof holoFilter)}><option value="all">All Holo status</option><option value="owned">Holo owned</option><option value="missing">Holo missing</option></select></label>}{showMarioSportsFacets && <><label className="taxonomy-filter">CHARACTER<select aria-label="Filter by character" value={characterFilter} onChange={(event) => setCharacterFilter(event.target.value)}><option value="">All characters</option>{characterOptions.map((character) => <option key={character} value={character}>{character}</option>)}</select></label><label className="taxonomy-filter">SPORT<select aria-label="Filter by sport" value={sportFilter} onChange={(event) => setSportFilter(event.target.value)}><option value="">All sports</option>{sportOptions.map((sport) => <option key={sport} value={sport}>{sport}</option>)}</select></label></>}{showMtgFacets && <><label className="taxonomy-filter">RARITY<select aria-label="Filter by rarity" value={mtgRarityFilter} onChange={(event) => setMtgRarityFilter(event.target.value)}><option value="">All rarities</option>{mtgRarityOptions.map((rarity) => <option key={rarity} value={rarity}>{rarity}</option>)}</select></label><label className="taxonomy-filter">COLOR<select aria-label="Filter by color identity" value={mtgColorFilter} onChange={(event) => setMtgColorFilter(event.target.value)}><option value="">All colors</option>{mtgColorOptions.map((color) => <option key={color} value={color}>{color === MTG_COLORLESS_FILTER_VALUE ? 'Colorless' : color}</option>)}</select></label><label className="taxonomy-filter">TREATMENT<select aria-label="Filter by artwork treatment" value={mtgTreatmentFilter} onChange={(event) => setMtgTreatmentFilter(event.target.value)}><option value="">All treatments</option>{mtgTreatmentOptions.map((treatment) => <option key={treatment} value={treatment}>{treatment}</option>)}</select></label><label className="taxonomy-filter">FINAL FANTASY GAME<select aria-label="Filter by Final Fantasy game" value={mtgGameFilter} onChange={(event) => setMtgGameFilter(event.target.value)}><option value="">All games</option>{mtgGameOptions.map((game) => <option key={game} value={game}>{game}</option>)}</select></label><label className="taxonomy-filter">PRODUCT<select aria-label="Filter by promotional or supplemental product" value={mtgProductFilter} onChange={(event) => setMtgProductFilter(event.target.value)}><option value="">All products</option>{mtgProductOptions.map((product) => <option key={product} value={product}>{product}</option>)}</select></label></>}</div>}
          {selectedSeries?.id === SRG_SERIES_ID && <div className={`source-review ${srgWorkbookComparison.actionableDiscrepancies.length ? 'has-actionable' : 'reconciled'}`} role={srgWorkbookComparison.actionableDiscrepancies.length ? 'alert' : 'status'}><span><b>{srgWorkbookComparison.actionableDiscrepancies.length ? 'Workbook review' : 'Workbook reconciled'}</b>{srgWorkbookComparison.actionableDiscrepancies.length ? `${srgWorkbookComparison.actionableDiscrepancies.length} ownership ${srgWorkbookComparison.actionableDiscrepancies.length === 1 ? 'discrepancy' : 'discrepancies'} need review` : `No unresolved ownership discrepancies · ${srgWorkbookComparison.historicalDifferences.length} historical differences · ${srgWorkbookComparison.catalogAdditions.length} catalog additions`}</span><button onClick={() => setReviewImport(true)}>{srgWorkbookComparison.actionableDiscrepancies.length ? 'Review' : 'View audit'}</button></div>}
          <div className="result-line"><span>{visibleCards.length} {visibleCards.length === 1 ? currentItemLabel : itemPlural} <span>· {filter === 'all' ? 'all items' : filter}</span></span><span>{progress.owned} of {progress.total} owned{srgFullProgress ? ` · full ${srgFullProgress.owned}/${srgFullProgress.total} · Holo ${srgFullProgress.holoOwned}/${srgFullProgress.holoTotal}` : ''}</span></div>
          {showMtgFacets && <div className="mtg-progress-note"><span>Master printings, all sets: {mtgMasterOwned}/{mtgSeriesCards.length}</span><span>Optional printings: {mtgOptionalOwned}/{mtgOptionalTotal}</span><small>Master total includes hidden sets and optional alternate printings.</small></div>}
          {visibleCards.length ? <div className={`card-grid ${view}-view`}>{skylandersTypeGroups ? skylandersTypeGroups.flatMap(({ label, items }) => [
            <h3 className="skylanders-type-divider" key={'skylanders-type:' + items[0].id}><span>{label}</span><small>{items.length} {items.length === 1 ? 'item' : 'items'}</small></h3>,
            ...items.map(renderCollectionTile),
          ]) : visibleCards.map(renderCollectionTile)}</div> : <div className="empty-state"><div className="empty-art"><Archive size={27}/><span>✦</span></div><h3>{cards.length ? 'Nothing in this view yet' : `Your ${activeCategory === 'media' ? 'DVD' : activeCategory === 'cards' ? 'card' : 'item'} collection is ready`}</h3><p>{cards.length ? 'Try another filter or search term.' : `Add ${itemPlural} one by one, or import a validated ownership file to get started.`}</p>{cards.length === 0 && <button className="button primary" onClick={() => setModal('add-card')}><Plus size={16}/> Add your first {currentItemLabel}</button>}</div>}
        </section> : categorySeries.length ? <section className="cards-section"><div className="empty-state"><div className="empty-art"><Archive size={27}/><span>✦</span></div><h3>{categoryTrackedSets.length ? 'Choose a collection to get started' : 'No sets are currently tracked'}</h3><p>{categoryTrackedSets.length ? `Choose a collection in ${categoryLabel(activeCategory)} to view its sets.` : 'Turn a set on in Manage sets. Hidden sets keep their cards and ownership states.'}</p><button className="button primary" onClick={() => categorySeries.some((series) => vault.catalog.sets.some((set) => set.seriesId === series.id)) ? setModal('manage-sets') : setModal('add-collection')}>{categorySeries.some((series) => vault.catalog.sets.some((set) => set.seriesId === series.id)) ? 'Choose sets to track' : 'Add collection'}</button></div></section> : null}

        <section className="local-panel"><div className="panel-icon"><ShieldCheck size={19}/></div><div><strong>Your vault stays yours.</strong><p>Saved locally and ready offline. Connect a private backup when you want it on another browser.</p></div><div className="panel-actions"><button onClick={() => setModal('sync')}><Cloud size={15}/> Sync</button><button onClick={exportJson}><Download size={15}/> Backup</button><button onClick={exportCsv}><ArrowUpFromLine size={15}/> CSV</button><label className="panel-import" htmlFor="vault-import-file"><Upload size={15}/> Import</label></div></section>
        <footer>COLLECT EVERYTHING <span>·</span> VERSION 0.1</footer>
      </div>
    </main>
    {appUpdate.status === 'available' && !appUpdate.noticeDismissed && <aside className="app-update-banner" role="region" aria-label="Application update"><div><strong>An update is available.</strong>{updateBlocked && <small>Waiting for collection saves and sync to finish.</small>}</div><div className="app-update-actions"><button className="button primary" disabled={updateBlocked} onClick={updateAppNow}>Update now</button><button className="button subtle" onClick={dismissAvailableUpdate}>Later</button></div></aside>}
    {appUpdate.status === 'refresh-required' && <aside className="app-update-banner" role="region" aria-label="App reload required"><div><strong>A newer app build is already active.</strong>{updateBlocked && <small>Waiting for collection saves and sync to finish.</small>}</div><div className="app-update-actions"><button className="button primary" disabled={updateBlocked} onClick={reloadUpdatedApp}>Reload app</button></div></aside>}
    {notice && <div className="toast success"><Check size={16}/>{notice}</div>}
    {error && <div className="toast error"><X size={16}/><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError('')}><X size={14}/></button></div>}
    {modal && modal !== 'srg-discovery' && modal !== 'add-srg-release' && modal !== 'migration-warning' && <Modal title={modal === 'add-card' ? `Add a ${currentItemLabel}` : modal === 'add-set' ? 'Add a set or list' : modal === 'add-collection' ? 'Start a collection' : modal === 'manage-sets' ? 'Manage sets' : modal === 'bulk-ownership' ? `Bulk ownership · ${selectedSeries?.name ?? 'collection'}` : modal === 'sync' ? 'Private sync' : 'A little about your vault'} onClose={() => setModal(null)}>{modal === 'sync' ? <SyncPanel sync={cloudSync}/> : modal === 'bulk-ownership' ? <div className="form-stack"><p>Change Owned status for {bulkCollectionCards.length} items across the tracked sets in this collection. Holo status is kept unchanged.</p><button className="button primary full" onClick={() => applyCollectionOwnership(true)}>Mark collection Owned</button><button className="button outline full" onClick={() => applyCollectionOwnership(false)}>Mark collection Missing</button></div> : modal === 'manage-sets' ? <div className="set-management"><p>Choose which sets you want to see and include in progress totals. Turning a set off keeps its cards and ownership states in your vault.</p><div className="manage-category-picker" role="group" aria-label="Manage Sets category">{categories.map((category) => <button key={category.id} type="button" aria-pressed={activeCategory === category.id} className={activeCategory === category.id ? 'active' : ''} onClick={() => selectCategory(category.id)}>{category.label}</button>)}</div><div className="set-search"><Search size={15}/><input type="search" aria-label="Search sets" placeholder="Find a collection or set" value={manageSetsSearch} onChange={(e) => updateManageSetsSearch(e.target.value)}/></div>{setManagerSeries.length ? <div className="set-manager-groups">{setManagerSeries.map((series) => { const seriesRows = setManagerRows.filter((set) => set.seriesId === series.id); const allSeriesSets = categoryManagerSets.filter((set) => set.seriesId === series.id); const groupKey = 'series:' + series.id; const groupId = 'manage-series-' + series.id.replace(/[^a-zA-Z0-9_-]/g, '-'); const expanded = isManageSectionExpanded(groupKey); const rootSets = seriesRows.filter((set) => !set.parentSetId || !seriesRows.some((candidate) => candidate.id === set.parentSetId)); return <section className="set-manager-group" key={series.id}><button className="set-manager-group-heading" type="button" aria-expanded={expanded} aria-controls={expanded ? groupId : undefined} aria-label={(expanded ? 'Collapse ' : 'Expand ') + series.name} onClick={() => toggleManageSection(groupKey)}><span className="set-manager-group-copy"><strong>{series.name}</strong><small>{allSeriesSets.filter((set) => set.tracked).length} of {allSeriesSets.length} on</small></span><ChevronDown size={16} aria-hidden="true" className="set-manager-chevron"/></button>{expanded && <div className="set-manager-group-content" id={groupId}>{rootSets.map((set) => renderManageSet(series, set, seriesRows))}</div>}</section>; })}</div> : <div className="set-manager-empty"><p>{categoryManagerSets.length ? 'No ' + categoryLabel(activeCategory).toLowerCase() + ' sets match your search.' : 'No ' + categoryLabel(activeCategory).toLowerCase() + ' sets yet.'}</p>{!categoryManagerSets.length && <button type="button" className="button outline" onClick={() => setModal('add-collection')}><Plus size={14}/> Add a {categoryLabel(activeCategory).toLowerCase()} collection</button>}</div>}<div className="set-management-actions">{activeCategory === 'cards' && categorySeries.some((series) => series.id === SRG_SERIES_ID) && <button type="button" className="button outline" onClick={() => { setError(''); setModal('add-srg-release'); }}><Plus size={14}/> Add New Card Set</button>}{addSetSeries.length > 0 && <button type="button" className="button outline" onClick={() => { setError(''); setModal('add-set'); }}><Plus size={14}/> Add set or list</button>}<button type="button" className="button primary" onClick={() => setModal('add-collection')}><Plus size={14}/> Add collection</button></div></div> : modal === 'add-card' ? <form onSubmit={addCard} className="form-stack"><p>{activeCategory === 'cards' ? 'Card IDs are namespaced to this set, so the same number can exist in another collection.' : `Each ${currentItemLabel} gets a stable ID within its collection. Leave the identifier blank to use the title.`}</p><label>Collection list<select value={selectedSet?.id ?? ''} onChange={(e) => { setSetId(e.target.value); setReleaseSetId(''); }}>{trackedNavigationSets.filter((s) => seriesCategory(s.seriesId) === activeCategory && s.seriesId !== SRG_SERIES_ID).map((s) => <option value={s.id} key={s.id}>{seriesMap.get(s.seriesId)?.name} · {displaySetName(s)}</option>)}</select></label><div className="form-row"><label>{activeCategory === 'cards' ? 'Card number' : 'Identifier'}<input name="number" placeholder={activeCategory === 'cards' ? 'e.g. 01' : 'Optional'} required={activeCategory === 'cards'}/></label>{activeCategory === 'cards' && <label>Rarity <span className="optional">OPTIONAL</span><input name="rarity" placeholder="Leave blank if none"/></label>}</div><label>{activeCategory === 'cards' ? 'Card name' : activeCategory === 'media' ? 'DVD title or season' : 'Item name'}<input name="name" placeholder={activeCategory === 'cards' ? 'Name on the card' : activeCategory === 'media' ? 'Enter the title shown on the DVD' : 'Name this item'} required/></label><button className="button primary full"><Plus size={16}/> Add {currentItemLabel}</button></form> : modal === 'add-collection' ? <form onSubmit={addCollection} className="form-stack"><p>Choose where this collection belongs. You can add more sets or lists later.</p><label>Category<select name="category" value={activeCategory} onChange={(e) => setActiveCategory(e.target.value as CollectionCategory)}>{categories.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}</select></label><label>Collection name<input name="name" placeholder="e.g. My collection" required/></label><label>First set or list<input name="firstSet" placeholder={activeCategory === 'cards' ? 'e.g. Base set' : activeCategory === 'media' ? 'e.g. DVD collection' : 'e.g. Items'} required/></label><button className="button primary full"><Plus size={16}/> Create collection</button></form> : modal === 'add-set' ? <form onSubmit={addSet} className="form-stack"><p>Create a set or list within an existing collection.</p><label>Collection<select name="seriesId" required defaultValue={addSetDefaultSeriesId}>{addSetSeries.map((s) => <option value={s.id} key={s.id}>{s.name}</option>)}</select></label><label>Set or list name<input name="name" placeholder="Set name, season, or list" required/></label><label>Release number <span className="optional">OPTIONAL</span><input name="releaseNumber" placeholder="Optional"/></label><button className="button primary full"><Plus size={16}/> Add set or list</button></form> : <div className="help-copy"><section className="app-update-settings" aria-label="Application update settings"><div className="app-build-id"><span>APP BUILD</span><code>{APP_BUILD_ID}</code></div><p aria-live="polite">{appUpdate.message}</p><div className="app-update-actions"><button type="button" className="button outline" disabled={appUpdate.status === "checking"} onClick={() => void checkForAppUpdate(true)}>Check for updates</button>{appUpdate.status === "available" && <button type="button" className="button primary" disabled={updateBlocked} onClick={updateAppNow}>Update now</button>}{appUpdate.status === "refresh-required" && <button type="button" className="button primary" disabled={updateBlocked} onClick={reloadUpdatedApp}>Reload app</button>}</div>{(appUpdate.status === "available" || appUpdate.status === "refresh-required") && updateBlocked && <small>Update waits until local saves and private sync finish.</small>}</section><p><b>Local-first.</b> Your collections and Owned status are stored in this browser’s IndexedDB. They work offline after the first load.</p><p><b>Move your data.</b> JSON includes the versioned catalog. Ownership CSV uses namespaced item IDs and can only update known records.</p><p><b>Private sync.</b> GitHub is the master copy. Connected devices load newer saves automatically, and edits made here save back to the private repository. A previous device copy is kept on that device before replacement.</p><p><b>Images.</b> Add verified remote image URLs or user-provided images. Remote images are cached after viewing.</p><section aria-label="Personal SuperChargers photos"><p><b>Personal SuperChargers photos.</b> Photos load automatically in this app when signed in. Existing photos take priority, and ownership is unchanged. A local pack is optional on devices that are not signed in.</p>{!cloudSync.login && <><label className="button outline" htmlFor="personal-photo-pack">Load SuperChargers photo pack</label><input id="personal-photo-pack" aria-label="Load SuperChargers photo pack" className="file-picker-input" type="file" accept=".json,application/json" onChange={(e) => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ''; void importPersonalPhotoPack(file); }}/>{personalSkylandersPhotos.size > 0 && <button className="button subtle" type="button" onClick={removePersonalPhotoPack}>Remove photo pack from this device</button>}{photoPackMessage && <p role="status">{photoPackMessage}</p>}</>}</section></div>}</Modal>}
    {modal === 'migration-warning' && warningToDismiss && <Modal title="Confirm migration warning" onClose={() => { setModal(null); setWarningToDismiss(null); }}><div className="report-copy migration-confirm"><p><b>{warningToDismiss.seriesName} · {warningToDismiss.setName}</b><br/>{warningToDismiss.cardName}{warningToDismiss.cardNumber ? ` · ${warningToDismiss.cardNumber}` : ''}</p><p>{warningToDismiss.type === 'duplicate-only' && cardStatus(warningToDismiss.cardId, vault.catalog.ownership) === 'missing' ? 'This item has been reviewed and confirmed as missing. Dismissing this warning will not change your collection or remove the original migration backup.' : 'Dismissing this warning will not change your collection or remove the original migration backup.'}</p><p>Current status: <strong>{cardStatus(warningToDismiss.cardId, vault.catalog.ownership) === 'owned' ? 'Owned' : 'Missing'}</strong></p><div className="catalog-update-actions"><button className="button subtle" onClick={() => { setModal(null); setWarningToDismiss(null); }}>Cancel</button><button className="button primary" onClick={confirmDismissMigrationWarning}>Confirm &amp; Dismiss</button></div><p className="report-foot">The original migration record remains in your JSON backup. Dismissing this notice does not change ownership.</p></div></Modal>}
    {modal === 'add-srg-release' && <Modal title="Add New Card Set" onClose={() => setModal(null)}><form onSubmit={addSrgManualRelease} className="form-stack"><p>Enter an official release number and game title. New cards start Missing. The catalog applies verified release structure automatically: Nintendo Switch #001 and #002 have cards 1–5 only; other releases include a Title Card and cards {SRG_DEFAULT_CARD_STRUCTURE.numberedCards.join(', ')}. Card #5 has an independent Holo checkbox.</p><label>Platform<select name="platformId" defaultValue={selectedSet?.id === SRG_SWITCH2_SET_ID ? 'nintendo-switch-2' : 'nintendo-switch'}><option value="nintendo-switch">Nintendo Switch</option><option value="nintendo-switch-2">Nintendo Switch 2</option></select></label><label>Release number<input name="releaseNumber" placeholder="e.g. 152 or 004" required/></label><label>Game title<input name="gameTitle" placeholder="Official game title" required/></label><label>Release date <span className="optional">OPTIONAL</span><input type="date" name="releaseDate"/></label><label>Official source URL <span className="optional">OPTIONAL</span><input type="url" name="sourceUrl" placeholder="https://superraregames.com/products/..."/></label><button className="button primary full"><Plus size={16}/> Add New Card Set</button></form></Modal>}
    {modal === 'srg-discovery' && <Modal title="Check for New Releases" onClose={() => { setModal(null); setSrgDiscoveryError(''); }}><div className="report-copy srg-discovery-review"><p>Checks the public Super Rare Games product catalog directly. Sold-out individual card products are included. Bundles and multi-packs are excluded.</p>{vault.srgCatalogLastCheckedAt && <p className="report-foot">Last successful catalog check: {new Date(vault.srgCatalogLastCheckedAt).toLocaleString()}.</p>}{srgDiscoveryLoading && <p className="discovery-status"><RefreshCw size={15} className="spin"/> Checking official product feeds…</p>}{srgDiscoveryError && <div className="sync-error" role="alert">{srgDiscoveryError}</div>}{srgDiscovery && <><p className="report-foot">Checked {new Date(srgDiscovery.checkedAt).toLocaleString()}. Your collection changes only if you add a release.</p>{srgDiscovery.warnings.map((warning) => <div className="sync-warning" key={warning}>{warning}</div>)}{(['nintendo-switch', 'nintendo-switch-2'] as SrgPlatformId[]).map((platformId) => {
        const items = srgDiscoveryPlan.filter((item) => item.release.platformId === platformId && item.state !== 'already-present');
        const newCount = items.filter((item) => item.state === 'new').length;
        const title = platformId === 'nintendo-switch' ? 'Nintendo Switch' : 'Nintendo Switch 2';
        return <section className="srg-platform-results" key={platformId}><h3>{title}<small>New releases found: {newCount}</small></h3>{items.length ? <div className="srg-release-results">{items.map((item) => <article className="srg-release-result" key={`${item.release.platformId}:${item.release.releaseNumber}:${item.release.gameTitle}`}><div><strong>{formatSrgReleaseLabel({ name: item.release.gameTitle, releaseNumber: item.release.releaseNumber })}</strong><small>{item.release.verificationStatus === 'verified' ? 'Verified official listing' : 'Verification needs review'} · {item.release.releaseState === 'released' ? 'Released' : item.release.releaseState === 'announced' ? 'Announced' : 'Release date unavailable'}{item.release.releaseDate ? ` · ${item.release.releaseDate}` : ''} · {srgCardStructureForRelease(item.release.platformId, item.release.releaseNumber).titleCard ? 'Title Card + ' : ''}cards 1–5 · Holo #5</small><a href={item.release.sourceUrl} target="_blank" rel="noreferrer">Official product page <ExternalLink size={12}/></a>{item.state === 'review' && <small className="release-review-reason">Review: {item.reason}</small>}</div>{item.state === 'new' ? <button className="button primary" onClick={() => applySrgDiscoveredRelease(item.release)}>Add</button> : item.state === 'correction' ? <button className="button outline" onClick={() => applySrgDiscoveredRelease(item.release, item.existingSetId)}>Update details</button> : <span className="release-review-badge">{item.state === 'review' ? 'Review' : 'Added'}</span>}</article>)}</div> : <p>No missing verified releases found.</p>}</section>;
      })}{srgCatalogGapWarnings(vault.catalog, srgDiscovery.releases).map((warning) => <div className="sync-warning" key={warning}>{warning}</div>)}<div className="catalog-update-actions"><button className="button subtle" onClick={() => setModal(null)}>Cancel</button><button className="button primary" disabled={!srgDiscoveryPlan.some((item) => item.state === 'new')} onClick={applyAllVerifiedSrgReleases}>Add All Verified Releases</button></div></>}</div></Modal>}
    {showNarutoUpdateReview && narutoCatalogUpdate && narutoUpdatePlan && <Modal title="Naruto Kayou sets" onClose={() => setShowNarutoUpdateReview(false)}><div className="report-copy"><p>This update includes all {narutoCatalogUpdate.sets.length} North American Kayou Naruto sets listed by NarutoDB: {narutoCatalogUpdate.sets.map((set) => set.displayName + ' (' + set.cardCount + ')').join(' · ')} — {narutoCatalogUpdate.cards.length.toLocaleString()} unique cards in total.</p><ul><li>{narutoUpdatePlan.setsToAdd} sets and {narutoUpdatePlan.cardsToAdd} new card definitions will be added.</li><li>{narutoUpdatePlan.namesToFill} blank names and {narutoUpdatePlan.numbersToUpdate} provisional numbers will be filled from the catalog.</li><li>{narutoUpdatePlan.imagesToAdd.toLocaleString()} verified NarutoDB image links will be added.</li>{narutoUpdatePlan.expectedCardCountUpdates.length > 0 && <li>Verified expected card counts will be updated for {narutoUpdatePlan.expectedCardCountUpdates.length} set(s): {narutoUpdatePlan.expectedCardCountUpdates.map((change) => change.code + ' (' + (change.current ?? 'unset') + ' → ' + change.catalog + ')').join(', ')}. Existing local cards and ownership are preserved.</li>}<li>NREA02 and NREA03 keep their current visibility. The other six sets start turned off; turn on the ones you want in Manage sets.</li></ul><p>Applying adds catalog definitions only; new cards start with no ownership. Your ownership choices, custom names, and personal images are kept. Images remain hosted by NarutoDB and are cached by this app after viewing.</p>{narutoUpdatePlan.conflicts.length > 0 && <div className="sync-error" role="alert">This update is paused because some current records need review: {narutoUpdatePlan.conflicts.join(' ')}</div>}<p className="report-foot"><a href="https://narutodb.com/kayou/sets" target="_blank" rel="noreferrer">NarutoDB North American set list</a></p><div className="catalog-update-actions"><button className="button subtle" onClick={() => setShowNarutoUpdateReview(false)}>Not now</button><button className="button primary" disabled={!narutoUpdatePlan.hasChanges || narutoUpdatePlan.conflicts.length > 0} onClick={applyNarutoUpdate}>Add Naruto sets</button></div></div></Modal>}
    {showPokemonUpdateReview && pokemonCatalogUpdate && pokemonUpdatePlan && <Modal title="Pokémon TCG · Base Set, Jungle & Fossil" onClose={() => setShowPokemonUpdateReview(false)}><div className="report-copy"><p>This adds the English numbered checklists for {pokemonCatalogUpdate.sets.map((set) => `${set.name} (${set.cardCount})`).join(' · ')}: {pokemonCatalogUpdate.cards.length.toLocaleString()} individual card entries.</p><ul><li>{pokemonUpdatePlan.setsToAdd} sets, {pokemonUpdatePlan.cardsToAdd} card definitions, and {pokemonUpdatePlan.imagesToAdd} remote image links will be added. {pokemonCatalogUpdate.cards.filter((card) => !card.imageUrl).length} entries use the existing image placeholder.</li><li>New cards start Missing. Existing ownership, names, images, and set visibility are preserved; the import does not mark any card Owned.</li><li>Each printed checklist number is one collectible. First Edition, shadowless, later print-run, and error variations are not separate ownership entries.</li><li>Image scans remain remotely hosted by TCGdex and are not copied into this repository. The database’s MIT license does not grant rights to Pokémon artwork.</li></ul>{pokemonUpdatePlan.conflicts.length > 0 && <div className="sync-error" role="alert">This update is paused for review: {pokemonUpdatePlan.conflicts.join(' ')}</div>}<p className="report-foot"><a href="https://tcgdex.dev/rest" target="_blank" rel="noreferrer">TCGdex API documentation</a> · <a href="https://pktcg.app/series/base-set/" target="_blank" rel="noreferrer">Base Set list</a> · <a href="https://pktcg.app/series/jungle/" target="_blank" rel="noreferrer">Jungle list</a> · <a href="https://pktcg.app/series/fossil/" target="_blank" rel="noreferrer">Fossil list</a></p><div className="catalog-update-actions"><button className="button subtle" onClick={() => setShowPokemonUpdateReview(false)}>Not now</button><button className="button primary" disabled={!pokemonUpdatePlan.hasChanges || pokemonUpdatePlan.conflicts.length > 0} onClick={applyPokemonUpdate}>Add Pokémon sets</button></div></div></Modal>}
    {showFinalFantasyUpdateReview && finalFantasyCatalogUpdate && finalFantasyUpdatePlan && <Modal title="Final Fantasy TCG sets" onClose={() => setShowFinalFantasyUpdateReview(false)}><div className="report-copy"><p>This update includes every release shown in Square Enix’s official Card Browser: {finalFantasyCatalogUpdate.sets.length} sets with {finalFantasyCatalogUpdate.cards.length.toLocaleString()} set-specific card definitions.</p><ul><li>{finalFantasyUpdatePlan.setsToAdd} sets and {finalFantasyUpdatePlan.cardsToAdd} base or optional Full Art card entries will be added.</li>{finalFantasyUpdatePlan.cardDetailsToFill > 0 && <li>{finalFantasyUpdatePlan.cardDetailsToFill} existing definitions have official names or rarities to fill in.</li>}<li>{finalFantasyUpdatePlan.variantRecordsToAdd.toLocaleString()} Normal, Foil, Full Art, or Special version records will be added, with {finalFantasyUpdatePlan.imagesToAdd.toLocaleString()} official image links.</li><li>Normal and Foil choose the displayed reference image and save the selected owned finish on the same record; the card retains one Owned checkbox. Full Art appears as a separate optional card entry and does not count toward set completion.</li><li>Only Memories of Life will be turned on initially. Use Manage sets to turn other releases on when you want to chase them.</li></ul><p>No ownership is added. Existing Owned status, set visibility choices, and personal images are preserved. When the official source has no separate Foil image, the Foil version uses the Normal image and identifies the finish as unshown.</p>{finalFantasyUpdatePlan.conflicts.length > 0 && <div className="sync-error" role="alert">This import is paused because some current records need review: {finalFantasyUpdatePlan.conflicts.join(' ')}</div>}<p className="report-foot"><a href={finalFantasyCatalogUpdate.browserUrl} target="_blank" rel="noreferrer">Square Enix official Card Browser</a></p><div className="catalog-update-actions"><button className="button subtle" onClick={() => setShowFinalFantasyUpdateReview(false)}>Not now</button><button className="button primary" disabled={!finalFantasyUpdatePlan.hasChanges || finalFantasyUpdatePlan.conflicts.length > 0} onClick={applyFinalFantasyUpdate}>Add all releases</button></div></div></Modal>}
    {showUnionArenaUpdateReview && unionArenaCatalogUpdate && unionArenaUpdatePlan && <Modal title="Union Arena English sets" onClose={() => setShowUnionArenaUpdateReview(false)}><div className="report-copy"><p>This catalog uses Bandai’s English (U.S./Canada) Card Browser: {unionArenaCatalogUpdate.sets.length} products with {unionArenaCatalogUpdate.cards.length.toLocaleString()} required card numbers and {unionArenaCatalogUpdate.sourceCardCount.toLocaleString()} source card-list rows.</p><ul><li>{unionArenaUpdatePlan.setsToAdd} products and {unionArenaUpdatePlan.cardsToAdd.toLocaleString()} required or optional card entries will be added.</li><li>{unionArenaUpdatePlan.variantsToAdd.toLocaleString()} Normal, Foil, and Full Art image versions will be added, with {unionArenaUpdatePlan.imagesToAdd.toLocaleString()} verified links to Bandai-hosted card images.</li><li>Normal and Foil save the selected owned finish on the same record while retaining one Owned checkbox. The Foil button uses the official card image and notes when the foil finish is not shown.</li><li>Official parallel prints are separate optional Full Art entries, each with one Owned checkbox, and do not count toward set completion. If a product lists only a parallel print for a card number, it stays as that product’s required card.</li><li>Every Union Arena product set will start turned off. Turn on only the ones you want in Manage sets.</li></ul><p>No ownership is added and no image files are copied into the app. Your existing collections and visibility choices are preserved.</p>{unionArenaUpdatePlan.conflicts.length > 0 && <div className="sync-error" role="alert">This import is paused because some current records need review: {unionArenaUpdatePlan.conflicts.join(' ')}</div>}<p className="report-foot"><a href={unionArenaCatalogUpdate.browserUrl} target="_blank" rel="noreferrer">Bandai English Card Browser</a></p><div className="catalog-update-actions"><button className="button subtle" onClick={() => setShowUnionArenaUpdateReview(false)}>Not now</button><button className="button primary" disabled={!unionArenaUpdatePlan.hasChanges || unionArenaUpdatePlan.conflicts.length > 0} onClick={applyUnionArenaUpdate}>Add all sets</button></div></div></Modal>}
    {reviewImport && <Modal title="Workbook comparison" onClose={() => setReviewImport(false)}><SrgWorkbookComparisonView comparison={srgWorkbookComparison} onOpenCard={openSrgWorkbookCard} onReview={(entry) => setSrgWorkbookReview(entry, 'reviewed')} onReopen={(entry) => setSrgWorkbookReview(entry, 'reopened')}/></Modal>}
    {showMarioSportsUpdateReview && marioSportsCatalogUpdate && marioSportsUpdatePlan && <Modal title="Mario Sports Superstars amiibo cards" onClose={() => setShowMarioSportsUpdateReview(false)}><div className="report-copy"><p>This catalog has all 90 officially numbered cards, covering 18 characters and five sports. It is Nintendo amiibo card merchandise released in 2017 for Nintendo 3DS.</p><ul><li>{marioSportsUpdatePlan.cardsToAdd} card definitions and {marioSportsUpdatePlan.imagesToAdd} verified original image links will be added.</li><li>{marioSportsUpdatePlan.ownershipToMarkOwned} cards without an ownership record will be marked Owned, based on your earlier confirmation. Existing Owned or Missing choices are kept.</li><li>Every image links to its MarioWiki file page and original scan. MarioWiki labels the scans “Fair use scan”; image files are not copied into this public repository.</li><li>Repeat imports preserve existing ownership, custom names, user images, and set visibility.</li></ul>{marioSportsUpdatePlan.conflicts.length > 0 && <div className="sync-error" role="alert">This update is paused for review: {marioSportsUpdatePlan.conflicts.join(' ')}</div>}<p className="report-foot"><a href={marioSportsCatalogUpdate.numberingSourceUrl} target="_blank" rel="noreferrer">Card numbering · amiibo life</a> · <a href={marioSportsCatalogUpdate.categoryUrl} target="_blank" rel="noreferrer">Card image source · Super Mario Wiki</a></p><div className="catalog-update-actions"><button className="button subtle" onClick={() => setShowMarioSportsUpdateReview(false)}>Not now</button><button className="button primary" disabled={!marioSportsUpdatePlan.hasChanges || marioSportsUpdatePlan.conflicts.length > 0} onClick={applyMarioSportsUpdate}>Add all 90 as owned</button></div></div></Modal>}
    {showInvincibleUpdateReview && invincibleCatalogUpdate && invincibleUpdatePlan && <Modal title="Invincible trading cards" onClose={() => setShowInvincibleUpdateReview(false)}><div className="report-copy"><p>This catalog uses the official Keepsake checklists: 601 Season 1 entries and 608 Season 2 entries.</p><ul><li>{invincibleUpdatePlan.setsToAdd} seasons and {invincibleUpdatePlan.cardsToAdd.toLocaleString()} checklist card entries will be added.</li><li>Each checklist row is one collectible, including the listed base cards, inserts, autographs, and relics. Parallel color/finish columns are excluded as separate collectibles.</li><li>All newly added cards start Missing. Existing Owned status, user-added images, and set visibility are kept on repeat imports.</li><li>No individual card-face images were available in the official checklist files. The app placeholder is used; product photography is not substituted for exact card art.</li></ul>{invincibleUpdatePlan.conflicts.length > 0 && <div className="sync-error" role="alert">This update is paused for review: {invincibleUpdatePlan.conflicts.join(' ')}</div>}<p className="report-foot">{invincibleCatalogUpdate.sets.map((set) => <span key={set.id}><a href={set.productUrl} target="_blank" rel="noreferrer">Official {set.name} product page</a> · <a href={set.checklistUrl} target="_blank" rel="noreferrer">checklist</a> · </span>)}</p><div className="catalog-update-actions"><button className="button subtle" onClick={() => setShowInvincibleUpdateReview(false)}>Not now</button><button className="button primary" disabled={!invincibleUpdatePlan.hasChanges || invincibleUpdatePlan.conflicts.length > 0} onClick={applyInvincibleUpdate}>Add both seasons</button></div></div></Modal>}
    {showMtgUpdateReview && mtgCatalogUpdate && mtgUpdatePlan && <Modal title="Magic: The Gathering — Final Fantasy" onClose={() => setShowMtgUpdateReview(false)}><div className="report-copy"><p>This catalog contains {mtgCatalogUpdate.sets.length} card-checklist groupings with {mtgCatalogUpdate.cards.length.toLocaleString()} unique physical paper-card printings. FIN is enabled initially; supplemental card checklists remain available in Manage sets. Sealed boxes, bundles, and decks are never collection entries: product names appear only as source metadata on eligible cards.</p><ul><li>{mtgUpdatePlan.setsToAdd} checklist groups, {mtgUpdatePlan.cardsToAdd.toLocaleString()} individual card printings, and {mtgUpdatePlan.variantsToAdd.toLocaleString()} normal/foil image selectors will be added.</li><li>Standard completion counts: FIN {mtgCatalogUpdate.sets.find((set) => set.mtgSetCode === 'FIN')?.expectedCardCount}; Commander {mtgCatalogUpdate.sets.find((set) => set.mtgSetCode === 'FIC')?.expectedCardCount}; Through the Ages {mtgCatalogUpdate.sets.find((set) => set.mtgSetCode === 'FCA')?.expectedCardCount}. Each set’s remaining printings are optional.</li><li>Promo, token, art-card, regional, media-insert, tournament, WPN event, and three Secret Lair card checklists have separate progress.</li><li>{mtgCatalogUpdate.imageCoverage.withImage.toLocaleString()} of {mtgCatalogUpdate.imageCoverage.total.toLocaleString()} printing records have Scryfall image links. Images stay remotely hosted; double-faced cards expose both faces in card detail.</li><li>Normal/Foil selectors save the selected owned finish and share one Owned checkbox. The selected finish is used for owned pricing when the corresponding reference exists. All imported collectibles start Missing; existing ownership, visibility, and user images are preserved.</li><li>English is the default. Verified Japanese-only black Chocobo and Regional Promo printings are marked as Japanese and remain separate optional printings where applicable.</li></ul><p className="report-foot">Source counts needing review: {mtgCatalogUpdate.audit.filter((item) => item.sourceCountDiscrepancy && !item.sourceCountDiscrepancy.startsWith('Scoped import:')).map((item) => `${item.code} (${item.sourceCountDiscrepancy})`).join(' · ') || 'none'}</p>{mtgUpdatePlan.conflicts.length > 0 && <div className="sync-error" role="alert">This catalog update is paused for review: {mtgUpdatePlan.conflicts.join(' ')}</div>}<p className="report-foot"><a href="https://magic.wizards.com/en/news/feature/collecting-final-fantasy" target="_blank" rel="noreferrer">Wizards collecting guide</a> · <a href="https://scryfall.com/docs/api" target="_blank" rel="noreferrer">Scryfall API</a></p><div className="catalog-update-actions"><button className="button subtle" onClick={() => setShowMtgUpdateReview(false)}>Not now</button><button className="button primary" disabled={!mtgUpdatePlan.hasChanges || mtgUpdatePlan.conflicts.length > 0} onClick={applyMtgUpdate}>Add Final Fantasy MTG catalog</button></div></div></Modal>}
    {selected && <CardDetail key={selected.id} card={selected} personalCatalogPhoto={getPersonalCatalogPhoto(selected)} personalCardFallback={getPersonalCardFallback(selected)} inventory={inventoryForCard(selected.id)} variants={vault.catalog.variants.filter((v) => v.cardId === selected.id)} sets={vault.catalog.sets} price={pricingByCardId.get(selected.id)} priceCache={pricingCache} initialVariantId={selectedVersionId} itemLabel={currentItemLabel} onClose={() => setSelected(null)} onOwnershipChange={updateOwnership} onFinishChange={updateOwnedFinish} onImage={addImage}/>}
  </div>;
}

function syncButtonLabel(status: ReturnType<typeof useCloudSync>['status']) {
  if (status === 'synced') return 'Synced';
  if (status === 'syncing') return 'Syncing';
  if (status === 'needs-initial-upload') return 'Start backup';
  if (status === 'sync-conflict') return 'Review copies';
  if (status === 'device-offline' || status === 'service-unavailable' || status === 'authentication-required' || status === 'configuration-error' || status === 'failed') return 'Retry sync';
  if (status === 'checking') return 'Checking';
  if (status === 'signed-out') return 'Connect sync';
  return 'On this device';
}

function Metric({ label, value, detail, icon }: { label: string; value: string; detail: string; icon: React.ReactNode }) { return <div className="metric"><div className="metric-top"><span>{label}</span><i>{icon}</i></div><strong>{value}</strong><small>{detail}</small></div>; }
export function MarketPricingPanel({ summary, cache, refreshing, error, supportedItems, onRefresh }: { summary: ReturnType<typeof computePricingSummary>; cache: PricingCache; refreshing: boolean; error: string; supportedItems: number; onRefresh: () => void }) {
  const timestamp = cache.lastSuccessfulRefreshAt;
  const stale = !!timestamp && Date.now() - Date.parse(timestamp) >= 24 * 60 * 60 * 1000;
  const sourceStatus = refreshing ? 'Updating daily price references…' : !navigator.onLine ? 'Offline · saved references remain available' : error ? 'The source could not be reached · saved references remain available' : timestamp ? `${stale ? 'Stale reference · ' : 'Updated '}${new Date(timestamp).toLocaleString()}` : supportedItems ? 'No price references cached yet' : 'Add the Magic: The Gathering — Final Fantasy catalog to enable price references';
  const value = (amount: number, priced: number, eligible: number) => priced ? formatUsdMinor(amount) : eligible ? 'Unavailable' : '—';
  return <section className="market-pricing-panel" aria-label="Collection price references">
    <div className="market-pricing-heading"><div><div className="eyebrow">REFERENCE VALUES · USD</div><h2>Daily price references <span>Magic: The Gathering — Final Fantasy</span></h2></div><button className="button outline" onClick={onRefresh} disabled={refreshing || !supportedItems}><RefreshCw size={14} className={refreshing ? 'spin' : ''}/>{refreshing ? 'Updating' : 'Refresh prices'}</button></div>
    <div className="market-pricing-values"><div><small>Owned reference total</small><strong>{value(summary.ownedValueMinor, summary.ownedPriced, summary.ownedEligible)}</strong><span>{summary.ownedPriced} of {summary.ownedEligible} owned printings priced</span></div><div><small>Required missing reference cost</small><strong>{value(summary.requiredMissingCostMinor, summary.requiredMissingPriced, summary.requiredMissingEligible)}</strong><span>{summary.requiredMissingPriced} of {summary.requiredMissingEligible} missing printings priced</span></div><div className="market-optional"><small>Optional missing reference cost</small><strong>{value(summary.optionalMissingCostMinor, summary.optionalMissingPriced, summary.optionalMissingEligible)}</strong><span>{summary.optionalMissingPriced} of {summary.optionalMissingEligible} priced</span></div></div>
    <p className={`market-pricing-status ${error ? 'has-error' : ''}`} aria-live="polite">{error || sourceStatus}</p>
    <details className="market-pricing-notes"><summary>About these references</summary><p>Scryfall’s daily USD price fields are shown as references; condition and transaction/listing basis are unspecified. When a finish is saved, the owned subtotal uses that finish’s reference; older records without a saved finish use nonfoil where available and otherwise the first available finish. Missing required estimates exclude optional printings; those are shown separately. Prices are kept in this browser’s local cache and are not sent to GitHub or included in backups. Other collections do not yet have a verified pricing source.</p></details>
  </section>;
}

function CardPriceLine({ card, price, cache, detailed = false }: { card: CardDefinition; price?: PrintingPrice; cache: PricingCache; detailed?: boolean }) {
  if (!card.mtg) return null;
  const stale = !!cache.lastSuccessfulRefreshAt && Date.now() - Date.parse(cache.lastSuccessfulRefreshAt) >= 24 * 60 * 60 * 1000;
  const amounts = price?.amountByFinishMinor;
  const unavailable = !price || price.status !== 'available' || !amounts || !Object.keys(amounts).length;
  if (unavailable) return <div className={`card-price ${detailed ? 'card-price-detail' : ''}`}><span>{price?.status === 'not-found' || price?.status === 'unavailable' ? 'Price unavailable' : 'Price not loaded'}</span>{detailed && <a href={card.mtg.sourceUrl} target="_blank" rel="noreferrer">Scryfall printing page <ExternalLink size={12}/></a>}</div>;
  const values = [
    amounts.nonfoil !== undefined ? `Nonfoil ${formatUsdMinor(amounts.nonfoil)}` : '',
    amounts.foil !== undefined ? `Foil ${formatUsdMinor(amounts.foil)}` : '',
    amounts.etched !== undefined ? `Etched ${formatUsdMinor(amounts.etched)}` : '',
  ].filter(Boolean);
  return <div className={`card-price ${detailed ? 'card-price-detail' : ''}`}><span>{values.join(' · ')}{stale ? ' · stale' : ''}</span>{detailed && <><small>Scryfall daily price reference · condition and transaction basis unspecified · retrieved {price.fetchedAt ? new Date(price.fetchedAt).toLocaleString() : 'unknown'}</small><a href={card.mtg.sourceUrl} target="_blank" rel="noreferrer">Open source <ExternalLink size={12}/></a></>}</div>;
}
type OwnershipChange = (card: CardDefinition, field: 'owned' | 'holo', checked: boolean) => void;
type FinishChange = (card: CardDefinition, finish: OwnershipFinish) => void;
function OwnershipControls({ card, inventory, sets, onChange }: { card: CardDefinition; inventory: Ownership[]; sets: CardSet[]; onChange: OwnershipChange }) {
  const record = inventory.find((item) => item.cardId === card.id);
  const control = (label: 'Owned' | 'Holo', checked: boolean, field: 'owned' | 'holo') => <label className="ownership-option" key={field}><input type="checkbox" aria-label={label} checked={checked} onChange={(event) => onChange(card, field, event.target.checked)} onClick={(event) => event.stopPropagation()}/><span>{label}</span></label>;
  return <div className="ownership-controls" role="group" aria-label={`${card.name || card.number} ownership`}>
    {control('Owned', record?.owned ?? false, 'owned')}
    {isSrgHoloEligible(card, sets) && control('Holo', isHoloOwned(card.id, inventory), 'holo')}
  </div>;
}
export function CardTile({ card, personalCatalogPhoto, personalCardFallback, inventory, variants, sets, view, itemLabel, price, priceCache = EMPTY_PRICING_CACHE, onOpen, onOwnershipChange, onFinishChange = () => {} }: { card: CardDefinition; personalCatalogPhoto?: string; personalCardFallback?: string; inventory: Ownership[]; variants: CardVariant[]; sets: CardSet[]; view: View; itemLabel: string; price?: PrintingPrice; priceCache?: PricingCache; onOpen: (variantId?: string) => void; onOwnershipChange: OwnershipChange; onFinishChange?: FinishChange }) {
  const treatmentVariants = variants.filter((variant) => variant.treatment);
  const finishVariants = treatmentVariants.filter((variant) => variant.treatment === 'normal' || variant.treatment === 'foil');
  const imageTreatmentVariants = treatmentVariants.filter((variant) => variant.treatment !== 'normal' && variant.treatment !== 'foil');
  const normalVariant = treatmentVariants.find((variant) => variant.treatment === 'normal');
  const record = inventory.find((item) => item.cardId === card.id);
  const savedFinishVariant = treatmentVariants.find((variant) => variant.treatment === record?.ownedFinish);
  const savedFinishVariantId = savedFinishVariant?.id;
  const initialVariant = savedFinishVariant ?? normalVariant ?? treatmentVariants[0];
  const [selectedVariantId, setSelectedVariantId] = useState(initialVariant?.id ?? '');
  const [selectedOwnedFinish, setSelectedOwnedFinish] = useState<OwnershipFinish | undefined>(record?.ownedFinish);
  const selectedVariant = treatmentVariants.find((variant) => variant.id === selectedVariantId) ?? normalVariant ?? treatmentVariants[0];
  useEffect(() => {
    setSelectedOwnedFinish(record?.ownedFinish);
    if (savedFinishVariantId) setSelectedVariantId(savedFinishVariantId);
  }, [record?.ownedFinish, savedFinishVariantId]);
  function chooseVariant(variant: CardVariant) {
    setSelectedVariantId(variant.id);
    if (variant.treatment === 'normal' || variant.treatment === 'foil') {
      setSelectedOwnedFinish(variant.treatment);
      onFinishChange(card, variant.treatment);
    }
  }
  const treatmentSources = selectedVariant?.imageUrls ?? [];
  const sources = selectedVariant ? [...treatmentSources, ...variants.filter((variant) => !variant.treatment).flatMap((variant) => variant.imageUrls)] : variants.flatMap((variant) => variant.imageUrls);
  const imageCandidates = imageSourceCandidates(sources);
  if (personalCatalogPhoto && !imageCandidates.includes(personalCatalogPhoto)) imageCandidates.push(personalCatalogPhoto);
  if (personalCardFallback && !imageCandidates.includes(personalCardFallback)) imageCandidates.push(personalCardFallback);
  const image = imageCandidates[0];
  const physicallyOwned = inventory.some((item) => item.owned);
  const displayName = collectibleDisplayName(card);
  // Some official image hosts, including Bandai's, reject cross-site images when a Referer is sent.
  return <article className={`card-tile ${view === 'list' ? 'tile-list' : ''} ${view === 'checklist' ? 'tile-check' : ''} ${physicallyOwned ? 'has-owned' : ''}`}>
    <button className="card-image" onClick={() => onOpen(selectedVariant?.id)} aria-label={`Open ${itemLabel}: ${displayName}${selectedVariant ? `, showing ${selectedVariant.name}` : ''}`}>{image ? <CollectibleImage key={imageCandidates.join('\n')} sources={imageCandidates} alt={`${displayName}${selectedVariant ? ` · ${selectedVariant.name}` : ''}`} loading="lazy" fallbackLabel="IMAGE UNAVAILABLE"/> : <span className="placeholder"><span className="placeholder-mark">✳</span><small>IMAGE NOT ADDED</small></span>}</button>
    <div className="tile-info">
      <div className="tile-title-line"><button className="tile-title" onClick={() => onOpen(selectedVariant?.id)}>{displayName}</button>{card.number && <span className="tile-number" title={`Number ${card.number}`} aria-label={`Number ${card.number}`}>{card.number}</span>}</div>
      <span>{card.sport ? decodeHtmlAmpersands(card.sport) : card.releaseName ? decodeHtmlAmpersands(card.name) : card.rarity || card.category || 'No rarity'}</span>
      {card.countsTowardSetCompletion === false && <small className="tile-variant-note">Optional · not counted toward set completion</small>}
      <CardPriceLine card={card} price={price} cache={priceCache}/>
      {view !== 'checklist' && finishVariants.length > 0 && <div className="tile-versions" role="group" aria-label={`${displayName} owned finish`}>{finishVariants.map((variant) => <button key={variant.id} className={variant.treatment === (selectedOwnedFinish ?? 'normal') ? 'active' : ''} aria-pressed={variant.treatment === (selectedOwnedFinish ?? 'normal')} aria-label={`Set owned finish to ${variant.name}`} onClick={() => chooseVariant(variant)}>{variant.name}</button>)}</div>}
      {view !== 'checklist' && imageTreatmentVariants.length > 0 && <div className="tile-versions" role="group" aria-label={`${displayName} image version`}>{imageTreatmentVariants.map((variant) => <button key={variant.id} className={variant.id === selectedVariant?.id ? 'active' : ''} aria-pressed={variant.id === selectedVariant?.id} aria-label={`Show ${variant.name} image`} onClick={() => chooseVariant(variant)}>{variant.name}</button>)}</div>}
      {(record?.ownedFinish || selectedOwnedFinish === 'foil') && view !== 'checklist' && <small className="tile-variant-note">Selected finish: {selectedOwnedFinish === 'foil' ? 'Foil' : 'Normal'}</small>}
      {record?.owned && !record.ownedFinish && finishVariants.length > 0 && view !== 'checklist' && <small className="tile-variant-note">Finish not recorded · Normal is selected by default; choose Foil if applicable.</small>}
      {selectedVariant?.imageNote && view !== 'checklist' && <small className="tile-variant-note" title={selectedVariant.imageNote}>Foil finish not pictured</small>}
    </div>
    <OwnershipControls card={card} inventory={inventory} sets={sets} onChange={onOwnershipChange}/>
  </article>;
}
function CardDetail({ card, personalCatalogPhoto, personalCardFallback, inventory, variants, sets, initialVariantId, itemLabel, price, priceCache, onClose, onOwnershipChange, onFinishChange, onImage }: { card: CardDefinition; personalCatalogPhoto?: string; personalCardFallback?: string; inventory: Ownership[]; variants: CardVariant[]; sets: CardSet[]; initialVariantId?: string; itemLabel: string; price?: PrintingPrice; priceCache: PricingCache; onClose: () => void; onOwnershipChange: OwnershipChange; onFinishChange: FinishChange; onImage: (c: CardDefinition, url: string, kind: 'verified-remote' | 'user-provided', variantId?: string) => void }) {
  const treatmentVariants = variants.filter((variant) => variant.treatment);
  const finishVariants = treatmentVariants.filter((variant) => variant.treatment === 'normal' || variant.treatment === 'foil');
  const imageTreatmentVariants = treatmentVariants.filter((variant) => variant.treatment !== 'normal' && variant.treatment !== 'foil');
  const normalVariant = treatmentVariants.find((variant) => variant.treatment === 'normal');
  const record = inventory.find((item) => item.cardId === card.id);
  const savedFinishVariant = treatmentVariants.find((variant) => variant.treatment === record?.ownedFinish);
  const [selectedVariantId, setSelectedVariantId] = useState(initialVariantId ?? savedFinishVariant?.id ?? normalVariant?.id ?? treatmentVariants[0]?.id ?? '');
  const [selectedOwnedFinish, setSelectedOwnedFinish] = useState<OwnershipFinish | undefined>(record?.ownedFinish);
  const [selectedFace, setSelectedFace] = useState<'front' | 'back'>('front');
  const [url, setUrl] = useState(''); const [kind, setKind] = useState<'verified-remote' | 'user-provided'>('user-provided');
  const selectedVariant = treatmentVariants.find((variant) => variant.id === selectedVariantId) ?? normalVariant ?? treatmentVariants[0];
  useEffect(() => { setSelectedOwnedFinish(record?.ownedFinish); }, [record?.ownedFinish]);
  function chooseVariant(variant: CardVariant) {
    setSelectedVariantId(variant.id);
    if (variant.treatment === 'normal' || variant.treatment === 'foil') {
      setSelectedOwnedFinish(variant.treatment);
      onFinishChange(card, variant.treatment);
    }
  }
  const imageVariants = selectedVariant ? [selectedVariant, ...variants.filter((variant) => variant !== selectedVariant && !variant.treatment)] : variants;
  const sources = imageVariants.flatMap((variant) => variant.imageUrls);
  const faceSources = sources.filter((source) => !source.face || source.face === selectedFace);
  const imageCandidates = imageSourceCandidates(faceSources);
  if (selectedFace === 'front' && personalCatalogPhoto && !imageCandidates.includes(personalCatalogPhoto)) imageCandidates.push(personalCatalogPhoto);
  if (selectedFace === 'front' && personalCardFallback && !imageCandidates.includes(personalCardFallback)) imageCandidates.push(personalCardFallback);
  const image = imageCandidates[0];
  const hasBackFace = !!card.mtg?.backImageUrl;
  const faceName = card.mtg?.faceNames?.[selectedFace === 'front' ? 0 : 1];
  const displayName = collectibleDisplayName(card);
  const imageLabel = itemLabel === 'DVD' ? 'DVD cover' : itemLabel === 'card' ? 'Card image' : 'Item image';
  return <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><section className="detail-modal" role="dialog" aria-modal="true" aria-labelledby="detail-title"><button className="modal-close" aria-label={`Close ${itemLabel} detail`} onClick={onClose}><X size={18}/></button><div className="detail-image">{image ? <CollectibleImage key={imageCandidates.join('\n')} sources={imageCandidates} alt={`${displayName}${selectedVariant ? ` · ${selectedVariant.name}` : ''}${faceName ? ` · ${faceName}` : ''}`} fallbackLabel="IMAGE UNAVAILABLE"/> : <div className="placeholder"><span className="placeholder-mark">✳</span><small>NO IMAGE YET</small></div>}{hasBackFace && <div className="detail-face-picker" role="group" aria-label="Card face">{(['front', 'back'] as const).map((face) => <button key={face} className={selectedFace === face ? 'active' : ''} aria-pressed={selectedFace === face} onClick={() => setSelectedFace(face)}>{face === 'front' ? 'Front' : 'Back'}</button>)}</div>}</div><div className="detail-content"><div className="eyebrow">{itemLabel.toUpperCase()} DETAIL · {card.number}</div><h2 id="detail-title">{displayName}</h2><p className="detail-rarity">{card.countsTowardSetCompletion === false ? 'Optional · not counted toward set completion' : card.releaseName ? `${card.name} · ${card.number}` : card.rarity || card.category || 'No details assigned'} <span>·</span> {card.id}</p>{card.mtg?.canonicalName && card.mtg.canonicalName !== card.name && <p className="detail-rarity">Magic card: {card.mtg.canonicalName}</p>}{finishVariants.length > 0 && <div className="variant-picker" role="group" aria-label={`${displayName} owned finish`}>{finishVariants.map((variant) => <button key={variant.id} className={variant.treatment === (selectedOwnedFinish ?? 'normal') ? 'active' : ''} aria-pressed={variant.treatment === (selectedOwnedFinish ?? 'normal')} aria-label={`Set owned finish to ${variant.name}`} onClick={() => chooseVariant(variant)}>{variant.name}</button>)}</div>}{imageTreatmentVariants.length > 0 && <div className="variant-picker" role="group" aria-label={`${displayName} image version`}>{imageTreatmentVariants.map((variant) => <button key={variant.id} className={variant.id === selectedVariant?.id ? 'active' : ''} aria-pressed={variant.id === selectedVariant?.id} aria-label={`Show ${variant.name} image`} onClick={() => chooseVariant(variant)}>{variant.name}</button>)}</div>}{selectedOwnedFinish && <p className="variant-note">Selected finish: {selectedOwnedFinish === 'foil' ? 'Foil' : 'Normal'}</p>}{record?.owned && !selectedOwnedFinish && finishVariants.length > 0 && <p className="variant-note">Finish not recorded · Normal is selected by default; choose Foil if applicable.</p>}{selectedVariant?.imageNote && <p className="variant-note">{selectedVariant.imageNote}</p>}<OwnershipControls card={card} inventory={inventory} sets={sets} onChange={onOwnershipChange}/>{card.sourceNote && <p className="detail-rarity">Source note: {card.sourceNote}</p>}{card.mtg && <p className="detail-rarity">{card.mtg.setName} ({card.mtg.setCode}) · {card.mtg.language.toUpperCase()} · {card.mtg.typeLine ?? 'Magic card'}{card.mtg.artist ? ` · ${card.mtg.artist}` : ''}</p>}<CardPriceLine card={card} price={price} cache={priceCache} detailed/><div className="image-editor"><strong>{selectedVariant ? `${selectedVariant.name} ${imageLabel.toLowerCase()}` : imageLabel}</strong><p>Only add a verified URL when you’ve confirmed it shows this exact item.</p><div className="image-add-row"><input aria-label="Image URL" type="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)}/><select aria-label="Image source" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}><option value="user-provided">My image</option><option value="verified-remote">Verified URL</option></select><button className="button primary" disabled={!url} onClick={() => { onImage(card, url, kind, selectedVariant?.id); setUrl(''); }}>Save</button></div></div></div></section></div>;
}

function retryableRemoteImageUrl(source: string) {
  try {
    const retry = new URL(source, document.baseURI);
    if (retry.origin === window.location.origin) return undefined;
    retry.searchParams.set('__ce_image_retry', `${Date.now()}-${Math.random().toString(36).slice(2)}`);
    return retry.href;
  } catch { return undefined; }
}

function CollectibleImage({ sources, alt, loading, fallbackLabel }: { sources: string[]; alt: string; loading?: 'eager' | 'lazy'; fallbackLabel: string }) {
  const [sourceIndex, setSourceIndex] = useState(0);
  const [retrySrc, setRetrySrc] = useState('');
  const [failed, setFailed] = useState(false);
  const activeSource = sources[sourceIndex];
  const activeSrc = retrySrc || activeSource;
  if (failed) return <span className="placeholder" role="img" aria-label={`${fallbackLabel}: ${alt}`}><span className="placeholder-mark">✳</span><small>{fallbackLabel}</small></span>;
  if (!activeSource) return <span className="placeholder" role="img" aria-label={`${fallbackLabel}: ${alt}`}><span className="placeholder-mark">✳</span><small>{fallbackLabel}</small></span>;
  return <img src={activeSrc} alt={alt} loading={loading} referrerPolicy="no-referrer" onError={() => {
    if (!retrySrc) {
      const retry = retryableRemoteImageUrl(activeSource);
      if (retry) { setRetrySrc(retry); return; }
    }
    if (sourceIndex + 1 < sources.length) {
      setSourceIndex((index) => index + 1);
      setRetrySrc('');
    } else setFailed(true);
  }} onLoad={() => {
    if (retrySrc) navigator.serviceWorker?.controller?.postMessage({ type: 'REMOTE_IMAGE_LOADED', sourceUrl: activeSource, retryUrl: retrySrc });
  }}/>;
}
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const htmlOverflow = document.documentElement.style.overflow;
    const bodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = htmlOverflow;
      document.body.style.overflow = bodyOverflow;
    };
  }, []);

  return <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><section className="form-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-heading"><h2 id="modal-title">{title}</h2><button className="modal-close" aria-label="Close dialog" onClick={onClose}><X size={18}/></button></div>{children}</section></div>;
}

function SrgWorkbookComparisonView({ comparison, onOpenCard, onReview, onReopen }: {
  comparison: SrgWorkbookComparison;
  onOpenCard: (cardId: string) => void;
  onReview: (entry: SrgWorkbookAuditEntry) => void;
  onReopen: (entry: SrgWorkbookAuditEntry) => void;
}) {
  const slotLabel = (card: CardDefinition) => card.slot === 'title' || card.number.toLowerCase() === 'title' ? 'Title Card' : `Card #${card.number}`;
  const platformLabel = (platformId?: SrgPlatformId) => platformId === 'nintendo-switch-2' ? 'Nintendo Switch 2' : 'Nintendo Switch';
  return <div className="report-copy srg-workbook-comparison">
    <p>Workbook colors are historical completion markers. Card-level Owned status is the current collection record. A green marker never changes ownership, and “not marked Owned” does not confirm physical absence.</p>

    <section className="workbook-audit-section" aria-labelledby="workbook-actionable-title">
      <h3 id="workbook-actionable-title">Actionable discrepancies <span>{comparison.actionableDiscrepancies.length}</span></h3>
      {comparison.actionableDiscrepancies.length ? comparison.actionableDiscrepancies.map((entry) => {
        const affectedCards = entry.missingCards.length ? entry.missingCards : entry.requiredCards;
        return <article className="workbook-finding actionable" key={entry.id}>
          <header><strong>{entry.name}</strong><span>{entry.indicator === 'complete' ? 'Green marker' : 'Yellow marker'} · workbook row {entry.sourceRow}</span></header>
          <p>{entry.missingCards.length ? `${entry.missingCards.length} card${entry.missingCards.length === 1 ? '' : 's'} not marked Owned in the current vault.` : `The workbook is marked incomplete, but all ${entry.requiredCards.length} standard cards are marked Owned in the current vault.`} Review the card status below; this comparison does not establish physical absence.</p>
          <div className="workbook-card-links">{affectedCards.map((card) => <div className="workbook-card-link" key={card.id}><span>{slotLabel(card)} · {entry.missingCards.includes(card) ? 'not marked Owned' : 'Owned'}</span><button className="button subtle" onClick={() => onOpenCard(card.id)}>Open card</button></div>)}</div>
          <button className="button outline workbook-review-action" onClick={() => onReview(entry)}>Mark reviewed</button>
          <small>Reviewing only dismisses this workbook comparison. Owned and Holo remain unchanged.</small>
        </article>;
      }) : <p>No unresolved ownership discrepancies.</p>}
    </section>

    <details className="workbook-audit-group">
      <summary>Historical workbook differences <span>{comparison.historicalDifferences.length}</span></summary>
      <div>{comparison.historicalDifferences.length ? comparison.historicalDifferences.map((entry) => <article className="workbook-audit-row" key={entry.id}>
        <strong>{entry.name}</strong><span>Row {entry.sourceRow} · no green or yellow marker</span>
        {entry.missingCards.length > 0 && <small>{entry.missingCards.map(slotLabel).join(', ')} currently {entry.missingCards.length === 1 ? 'is' : 'are'} not marked Owned. This row has no color marker, so it is shown here as historical information rather than a marker conflict.</small>}
      </article>) : <p>None.</p>}</div>
    </details>

    <details className="workbook-audit-group">
      <summary>Catalog additions outside workbook coverage <span>{comparison.catalogAdditions.length}</span></summary>
      <div>{comparison.catalogAdditions.length ? comparison.catalogAdditions.map((entry) => <article className="workbook-audit-row" key={entry.id}>
        <strong>{platformLabel(entry.platformId)} · {formatSrgReleaseLabel({ name: entry.name, releaseNumber: entry.releaseNumber })}</strong>
        <span>{entry.requiredCards.length} standard cards · no historical workbook row</span>
      </article>) : <p>None.</p>}</div>
    </details>

    <details className="workbook-audit-group" open={comparison.resolvedDiscrepancies.length > 0}>
      <summary>Resolved discrepancies <span>{comparison.resolvedDiscrepancies.length}</span></summary>
      <div>{comparison.resolvedDiscrepancies.length ? comparison.resolvedDiscrepancies.map((entry) => {
        const reviewedCards = entry.reviewDecision?.reviewedCardIds.map((id) => entry.requiredCards.find((card) => card.id === id)).filter((card): card is CardDefinition => !!card) ?? [];
        const resolutionLabel = entry.reviewDecision?.status === 'noticed' && !entry.mismatch
          ? 'resolved after ownership update'
          : entry.reviewDecision?.reviewedAt ? `reviewed ${new Date(entry.reviewDecision.reviewedAt).toLocaleDateString()}` : 'reviewed';
        return <article className="workbook-audit-row resolved" key={entry.id}>
          <strong>{entry.name}</strong><span>Row {entry.sourceRow} · {entry.indicator === 'complete' ? 'green' : 'yellow'} marker · {resolutionLabel}</span>
          {entry.reviewDecision?.status === 'reviewed' && entry.mismatch && <small>Still not marked Owned: {entry.missingCards.map(slotLabel).join(', ')}.</small>}
          {!entry.mismatch && <small>{entry.reviewDecision?.status === 'noticed' ? 'Resolved after the Owned checkboxes were updated to match the historical marker.' : 'The marker currently agrees with the Owned checkboxes, or this reviewed record is no longer in the catalog.'}</small>}
          {reviewedCards.length > 0 && <div className="workbook-card-links">{reviewedCards.map((card) => <div className="workbook-card-link" key={card.id}><span>{slotLabel(card)}</span><button className="button subtle" onClick={() => onOpenCard(card.id)}>Open card</button></div>)}</div>}
          <button className="button subtle workbook-review-action" onClick={() => entry.reviewDecision?.status === 'reviewed' ? onReopen(entry) : onReview(entry)}>{entry.reviewDecision?.status === 'reviewed' ? 'Reopen discrepancy' : 'Mark reviewed'}</button>
        </article>;
      }) : <p>No discrepancies have been reviewed yet.</p>}</div>
    </details>
    <p className="report-foot">Original worksheet: Switch Games. Workbook and its original formatting remain unchanged.</p>
  </div>;
}

function download(name: string, value: string, mime: string) {
  const url = URL.createObjectURL(new Blob([value], { type: mime }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.style.display = 'none';
  document.body.append(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function csvCell(value: string | number | boolean) { const text = String(value); return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text; }
function categoryLabel(category: CollectionCategory) { return categories.find((item) => item.id === category)?.label ?? 'Cards'; }
function itemsLabel(category: CollectionCategory) { return category === 'cards' ? 'cards' : category === 'media' ? 'DVDs' : 'items'; }
function slugify(value: string) { return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
function restoreBackupIntoCurrentCatalog(current: VaultData, backup: VaultData): VaultData {
  const mergeById = <T extends { id: string }>(fresh: T[], saved: T[]) => [...fresh, ...saved.filter((item) => !fresh.some((existing) => existing.id === item.id))];
  const savedSets = new Map(backup.catalog.sets.map((set) => [set.id, set]));
  const sets = current.catalog.sets.map((set) => {
    const saved = savedSets.get(set.id);
    if (!saved) return set;
    const { archived: _currentArchived, ...currentFields } = set;
    return { ...currentFields, tracked: saved.tracked, ...(saved.archived ? { archived: true } : {}) };
  });
  const savedVariants = new Map(backup.catalog.variants.map((variant) => [variant.id, variant]));
  const variants = current.catalog.variants.map((variant) => {
    const saved = savedVariants.get(variant.id);
    if (!saved) return variant;
    const imageKeys = new Set(variant.imageUrls.map((image) => JSON.stringify([image.url, image.face ?? ''])));
    const imageUrls = [...variant.imageUrls, ...saved.imageUrls.filter((image) => {
      const key = JSON.stringify([image.url, image.face ?? '']);
      if (imageKeys.has(key)) return false;
      imageKeys.add(key);
      return true;
    })];
    return { ...variant, imageUrls };
  });
  const ownership = new Map(current.catalog.ownership.map((item) => [item.cardId, item]));
  backup.catalog.ownership.forEach((saved) => {
    const existing = ownership.get(saved.cardId);
    if (!existing || Date.parse(saved.updatedAt) > Date.parse(existing.updatedAt)) ownership.set(saved.cardId, saved);
  });
  return {
    ...current,
    schemaVersion: current.schemaVersion,
    updatedAt: new Date().toISOString(),
    ownershipMigrationBackups: mergeById(current.ownershipMigrationBackups, backup.ownershipMigrationBackups),
    catalogMigrationBackups: mergeById(current.catalogMigrationBackups, backup.catalogMigrationBackups),
    ownershipMigrationAcknowledgments: [...new Set([...current.ownershipMigrationAcknowledgments, ...backup.ownershipMigrationAcknowledgments])],
    srgWorkbookReviewDecisions: mergeSrgWorkbookReviewDecisions(current.srgWorkbookReviewDecisions ?? [], backup.srgWorkbookReviewDecisions ?? []),
    srgCatalogLastCheckedAt: [current.srgCatalogLastCheckedAt, backup.srgCatalogLastCheckedAt].filter((value): value is string => !!value).sort().at(-1),
    catalog: {
      publishers: mergeById(current.catalog.publishers, backup.catalog.publishers),
      franchises: mergeById(current.catalog.franchises, backup.catalog.franchises),
      series: mergeById(current.catalog.series, backup.catalog.series),
      sets: mergeById(sets, backup.catalog.sets),
      cards: mergeById(current.catalog.cards, backup.catalog.cards),
      variants: mergeById(variants, backup.catalog.variants),
      ownership: [...ownership.values()],
    },
  };
}

function mergeVault(local: VaultData, remote: VaultData): VaultData {
  const mergeById = <T extends { id: string }>(a: T[], b: T[]) => [...a, ...b.filter((y) => !a.some((x) => x.id === y.id))];
  const ownership = [...local.catalog.ownership]; for (const incoming of remote.catalog.ownership) if (!ownership.some((x) => x.cardId === incoming.cardId)) ownership.push(incoming);
  const ownershipMigrationBackups = mergeById(local.ownershipMigrationBackups, remote.ownershipMigrationBackups);
  const catalogMigrationBackups = mergeById(local.catalogMigrationBackups, remote.catalogMigrationBackups);
  return { schemaVersion: local.schemaVersion, updatedAt: new Date().toISOString(), ownershipMigrationBackups, catalogMigrationBackups, ownershipMigrationAcknowledgments: [...new Set([...local.ownershipMigrationAcknowledgments, ...remote.ownershipMigrationAcknowledgments])], srgWorkbookReviewDecisions: mergeSrgWorkbookReviewDecisions(local.srgWorkbookReviewDecisions ?? [], remote.srgWorkbookReviewDecisions ?? []), srgCatalogLastCheckedAt: [local.srgCatalogLastCheckedAt, remote.srgCatalogLastCheckedAt].filter((value): value is string => !!value).sort().at(-1), catalog: { publishers: mergeById(local.catalog.publishers, remote.catalog.publishers), franchises: mergeById(local.catalog.franchises, remote.catalog.franchises), series: mergeById(local.catalog.series, remote.catalog.series), sets: mergeById(local.catalog.sets, remote.catalog.sets), cards: mergeById(local.catalog.cards, remote.catalog.cards), variants: mergeById(local.catalog.variants, remote.catalog.variants), ownership } };
}
