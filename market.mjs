import { store } from './market-store.mjs';

const base = 'https://poe.ninja/poe1/api/economy/';
const categories = ['UniqueWeapon', 'UniqueArmour', 'UniqueAccessory', 'UniqueFlask', 'UniqueJewel', 'UniqueTincture'];
const categoryNames = ['Weapon', 'Armour', 'Accessory', 'Flask', 'Jewel', 'Tincture'];
const snapshotVersion = 8;
export const refreshInterval = 30 * 60_000;
const manualRefreshInterval = 15 * 60_000;
const jewelRefreshInterval = 60 * 60_000;
const pending = new Map();
const snapshotJobs = new Map();
const jewelJobs = new Map();
const userAgent = process.env.VALDO_USER_AGENT || 'PoEMapPriceChecker/0.2 (+https://github.com/Tezyrix/poe-valdo-trade-app)';
let queue = Promise.resolve();

function retryDelay(header) {
  if (!header) return 0;
  const seconds = Number(header);
  return Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now() || 0;
}

function responseCacheAge(response) {
  const maxAge = /(?:^|,)\s*(?:s-maxage|max-age)=(\d+)/i.exec(response.headers.get('cache-control') || '');
  return Number(maxAge?.[1] ?? 0) * 1000;
}

function upstream(path) {
  const saved = store.source(path);
  if (saved?.expires > Date.now()) return Promise.resolve(saved.data);
  if (pending.has(path)) return pending.get(path);
  const job = queue.then(async () => {
    if (store.pausedUntil() > Date.now()) throw new Error('poe.ninja requests temporarily paused');
    try {
      const headers = { 'User-Agent': userAgent };
      if (saved?.etag) headers['If-None-Match'] = saved.etag;
      const response = await fetch(new URL(path, base), { headers, signal: AbortSignal.timeout(12000) });
      if (!response.ok && !(response.status === 304 && saved)) {
        const minimum = [403, 429].includes(response.status) ? refreshInterval : 5 * 60_000;
        store.pause(Date.now() + Math.max(minimum, retryDelay(response.headers.get('retry-after'))));
        throw new Error('poe.ninja HTTP ' + response.status);
      }
      const data = response.status === 304 ? saved.data : await response.json();
      if (path === 'leagues' ? !Array.isArray(data) || !data.length : !Array.isArray(data.lines)) {
        throw new Error('Unexpected poe.ninja response format');
      }
      const minimumAge = path === 'leagues' ? refreshInterval : manualRefreshInterval;
      store.saveSource(path, data, response.headers.get('etag') ?? saved?.etag ?? null,
        Date.now() + Math.max(minimumAge, responseCacheAge(response)));
      return data;
    } catch (error) {
      store.pause(Date.now() + 5 * 60_000);
      throw error;
    }
  });
  queue = job.catch(() => {});
  const tracked = job.finally(() => pending.delete(path));
  pending.set(path, tracked);
  return tracked;
}

const modifierTexts = mods => (Array.isArray(mods) ? mods : [])
  .map(mod => typeof mod === 'string' ? mod : mod?.text)
  .filter(text => typeof text === 'string' && text.trim());
const itemKey = name => name.trim().toLowerCase();
const mapId = row => String(row.id ?? row.detailsId ?? row.name);
const overviewPath = (league, type) => 'stash/current/item/overview?' + new URLSearchParams({ league, type });

const requireUnidentifiedPrice = new Set(['forbidden flame', 'forbidden flesh', 'voices']);

function unidentifiedQuotes(rows) {
  const quotes = [];
  for (const row of rows) {
    if (row?.frame !== 3 || row.lowConfidence || !Number.isFinite(row.divine) || row.divine <= 0) continue;
    const match = typeof row.name === 'string' && row.name.trim().match(/^unidentified\s+(.+?)(?:\s+(\d+\+?))?$/i);
    if (!match) continue;
    quotes.push({ key: itemKey(match[1]), value: row.divine,
      itemLevel: match[2] ?? (row.itemLevel > 0 ? String(row.itemLevel) : null),
      observations: Number.isFinite(row.daily) ? row.daily : null });
  }
  // With no reward item level, prefer an unrestricted quote, then a conservative tier estimate.
  quotes.sort((a, b) => Number(Boolean(a.itemLevel)) - Number(Boolean(b.itemLevel)) ||
    a.value - b.value || (b.observations ?? 0) - (a.observations ?? 0));
  const references = new Map();
  for (const { key, ...quote } of quotes) if (!references.has(key)) references.set(key, quote);
  return [...references];
}

function unidentifiedJewelPrices(league) {
  const path = 'https://api.poe.watch/get?' + new URLSearchParams({ league, category: 'jewel', lowConfidence: 'false' });
  const saved = store.source(path);
  if (saved?.expires > Date.now()) return Promise.resolve(saved.data);
  if (jewelJobs.has(league)) return jewelJobs.get(league);
  const job = (async () => {
    let retryAfter = 0;
    try {
      const headers = { 'User-Agent': userAgent };
      if (saved?.etag) headers['If-None-Match'] = saved.etag;
      const response = await fetch(path, { headers, signal: AbortSignal.timeout(8000) });
      if (!response.ok && !(response.status === 304 && saved?.data.checkedAt)) {
        retryAfter = retryDelay(response.headers.get('retry-after'));
        throw new Error('poe.watch HTTP ' + response.status);
      }
      const checkedAt = new Date().toISOString();
      let data = { ...saved?.data, checkedAt };
      if (response.status !== 304) {
        const rows = await response.json();
        if (!Array.isArray(rows)) throw new Error('Unexpected poe.watch response format');
        data = { quotes: unidentifiedQuotes(rows), checkedAt };
      }
      store.saveSource(path, data, response.headers.get('etag') ?? saved?.etag ?? null,
        Date.now() + Math.max(jewelRefreshInterval, responseCacheAge(response)));
      return data;
    } catch {
      const data = saved?.data ?? { quotes: [], checkedAt: null };
      store.saveSource(path, data, saved?.etag ?? null, Date.now() + Math.max(jewelRefreshInterval, retryAfter));
      return data;
    }
  })().finally(() => jewelJobs.delete(league));
  jewelJobs.set(league, job);
  return job;
}

const gambleRewards = new Map([
  ["watcher's eye", 'Random aura modifiers'],
  ['sublime vision', 'Random aura modifier'],
  ['forbidden flame', 'Random Ascendancy notable'],
  ['forbidden flesh', 'Random Ascendancy notable'],
  ['the light of meaning', 'Random passive skill bonus'],
  ['megalomaniac', 'Random combination of cluster notables'],
  ['voices', 'Random number of small passive skills'],
  ['impossible escape', 'Random Keystone'],
  ['forbidden shako', 'Random support gems and gem levels'],
  ["replica dragonfang's flight", 'Random skill gem bonus'],
  ["precursor's emblem", 'Random charge modifiers'],
  ['thread of hope', 'Random ring size'],
  ['glorious vanity', 'Random Timeless Jewel seed and conqueror'],
  ['militant faith', 'Random Timeless Jewel seed and conqueror'],
  ['brutal restraint', 'Random Timeless Jewel seed and conqueror'],
  ['lethal pride', 'Random Timeless Jewel seed and conqueror'],
  ['elegant hubris', 'Random Timeless Jewel seed and conqueror'],
]);

const rollSensitiveRewards = new Map([
  ['mageblood', 'Number of flasks affected'],
  ["ventor's gamble", 'Quantity and resistance rolls'],
  ['the adorned', 'Increased effect roll'],
  ['ashes of the stars', 'Skill gem quality roll'],
  ["admiral's arrogance", 'Melee skill gem level roll'],
]);

function weekChange(row) {
  const spark = row.sparkLine;
  return spark?.data?.filter(Number.isFinite).length >= 2 && Number.isFinite(spark.totalChange)
    ? spark.totalChange : null;
}

function itemIcon(item) {
  const icon = item?.icon;
  return typeof icon === 'string' && icon.startsWith('https://web.poecdn.com/') ? icon : null;
}

function isUnidentified(item) {
  return item.identified === false || item.unidentified === true || /^(?:unidentified|unid)$/i.test(item.variant?.trim());
}

function isUncorrupted(item) {
  return item.corrupted === false || /^uncorrupted$/i.test(item.variant?.trim());
}

function itemReference(key, entries) {
  const priced = entries.filter(({ item }) =>
    !item.corrupted && !/^corrupted$/i.test(item.variant?.trim()) && item.itemClass === 3 &&
    !(item.links > 0) && Number.isFinite(item.divineValue) && item.divineValue > 0
  ).sort((a, b) => a.item.divineValue - b.item.divineValue || (b.item.listingCount ?? 0) - (a.item.listingCount ?? 0));
  const identified = priced.filter(({ item }) => !isUnidentified(item));
  // Lower Mageblood rolls without a corruption flag are a poor proxy for a rerollable belt.
  const comparable = key === 'mageblood'
    ? identified.filter(({ item }) => !item.variant?.trim() || /^(?:4 flasks|uncorrupted)$/i.test(item.variant.trim()))
    : identified;
  const options = [
    comparable.filter(({ item }) => isUncorrupted(item)),
    priced.filter(({ item }) => isUnidentified(item)),
    identified.filter(({ item }) => isUncorrupted(item)),
    comparable,
  ].find(group => group.length) ?? [];
  const reference = options[0];
  const metadata = reference && !isUnidentified(reference.item) ? reference
    : comparable[0] ?? identified[0] ?? entries.find(({ item }) => !isUnidentified(item)) ?? entries[0];
  return { options, metadata };
}

function rewardMetadata(key, entries = []) {
  const { options, metadata } = itemReference(key, entries);
  const reference = options[0]?.item;
  const variants = [...new Set(entries.map(({ item }) => item.variant?.trim()).filter(Boolean))];
  const gamble = gambleRewards.get(key);
  const roll = rollSensitiveRewards.get(key);
  return {
    value: reference?.divineValue ?? null,
    rewardType: metadata?.item.itemType || metadata?.category || null,
    rewardIcon: itemIcon(metadata?.item),
    rewardCategory: metadata?.category ?? null,
    rewardBase: metadata?.item.baseType ?? null,
    requiredLevel: metadata?.item.levelRequired || null,
    gamble: gamble ? 'Gamble' : roll || variants.length ? 'Roll-sensitive' : metadata ? 'Unflagged' : 'Unknown',
    gambleReason: gamble || roll || (variants.length ? 'Market data includes named variants' : null),
    variants,
    referenceVariant: reference?.variant || null,
    rewardPriceBasis: !reference ? null : isUnidentified(reference) ? 'Unidentified unique estimate'
      : isUncorrupted(reference) ? 'Uncorrupted unique estimate' : 'Regular unique estimate',
    priceHigh: options.length > 1 ? options.at(-1).item.divineValue : null,
    rewardListingCount: reference?.listingCount ?? null,
    rewardObservations: reference?.count ?? null,
    rewardWeek: weekChange(reference ?? {}),
  };
}

function indexItems(groups, lines, category) {
  for (const item of lines) {
    if (typeof item.name !== 'string' || !item.name.trim()) continue;
    const key = itemKey(item.name);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ item, category });
  }
}

function uniqueProfiles(groups) {
  return [...groups].map(([key, entries]) => {
    const { metadata: { item, category } } = itemReference(key, entries);
    const implicit = item.implicitModifiers ?? [];
    const explicit = item.explicitModifiers ?? [];
    const mutated = item.mutatedModifiers ?? [];
    return [key, {
      name: item.name, art: itemIcon(item), baseType: item.baseType || null,
      itemType: item.itemType || category, requiredLevel: item.levelRequired || null,
      variant: item.variant || null,
      implicit: modifierTexts(implicit.filter(mod => !mod?.optional)),
      explicit: modifierTexts(explicit.filter(mod => !mod?.optional)),
      mutated: modifierTexts(mutated.filter(mod => !mod?.optional)),
      optional: [...new Set(modifierTexts([...implicit, ...explicit, ...mutated].filter(mod => mod?.optional)))],
    }];
  });
}

function priceRewards(maps, groups) {
  const rewards = new Set(maps.map(map => itemKey(map.reward)).filter(Boolean));
  const metadata = new Map([...rewards].map(key => [key, rewardMetadata(key, groups.get(key))]));
  return maps.map(map => ({ ...map, ...metadata.get(itemKey(map.reward)) }));
}

export function rewardProfiles(league, maps) {
  const keys = new Set(maps.map(map => itemKey(map.reward)).filter(Boolean));
  return Object.fromEntries([...keys].flatMap(key => {
    const item = store.uniqueItem(league, key);
    return item ? [[key, item]] : [];
  }));
}

function mapModifierData(row) {
  const lines = [...modifierTexts(row.implicitModifiers), ...modifierTexts(row.explicitModifiers), ...modifierTexts(row.mutatedModifiers)];
  const rewardLine = lines.find(line => /^(?:reward\s*:\s*\S|(?:drops?|receives?)\s+(?:an?\s+)?foil(?:ed)?\s+\S)/i.test(line.trim()));
  const reward = rewardLine?.trim().replace(/^(?:reward\s*:\s*|(?:drops?|receives?)\s+(?:an?\s+)?)/i, '');
  return { mods: lines.filter(line => line !== rewardLine), reward };
}

async function collect(league) {
  const overview = async type => {
    const data = await upstream(overviewPath(league, type));
    if (!Array.isArray(data.lines)) throw new Error('Unexpected response format');
    return data.lines;
  };

  const rows = await overview('ValdoMap');
  const maps = rows.filter(row => typeof row.name === 'string').map(row => {
    const { mods, reward: announcedReward } = mapModifierData(row);
    const namedReward = row.name.match(/^(.*),\s+(.+?)\s*\(?(?:foiled?|foil unique)\)?$/i);
    const reward = [row.reward?.name, row.reward, namedReward?.[2], row.variant, announcedReward]
      .find(value => typeof value === 'string' && value.trim()) ?? '';
    return { id: mapId(row), name: namedReward?.[1] ?? row.name, mapIcon: itemIcon(row), value: null,
      reward: reward.trim().replace(/^foil(?:ed)?\s+/i, ''),
      rewardFinish: /^foil(?:ed)?\s+/i.test(reward.trim()) ? 'Foil' : null,
      cost: Number.isFinite(row.divineValue) && row.divineValue > 0 ? row.divineValue : null,
      mods, listingCount: row.listingCount ?? null,
      mapObservations: row.count ?? null, mapWeek: weekChange(row),
      mapTier: row.mapTier || null,
      chaosCost: Number.isFinite(row.chaosValue) && row.chaosValue > 0 ? row.chaosValue : null,
      detailsId: row.detailsId ?? null };
  });

  const groups = new Map();
  const categoriesFailed = [];
  if (maps.some(map => map.reward)) {
    for (const [index, category] of categories.entries()) {
      try {
        indexItems(groups, await overview(category), categoryNames[index]);
      } catch {
        categoriesFailed.push(category);
      }
    }
  }

  return {
    snapshot: {
      version: snapshotVersion,
      maps: priceRewards(maps, groups),
      categoriesFailed, fetchedAt: new Date(Date.now()).toISOString(),
    },
    profiles: uniqueProfiles(groups),
  };
}

function upgradeCatalog(league, snapshot) {
  const sourceRows = store.source(overviewPath(league, 'ValdoMap'))?.data.lines ?? [];
  const sourceById = new Map(sourceRows.map(row => [mapId(row), row]));
  const maps = snapshot.maps.map(map => {
    const source = sourceById.get(mapId(map));
    if (!source) return map;
    const { mods } = mapModifierData(source);
    return { ...map, mapIcon: itemIcon(source) ?? map.mapIcon ?? null, mods: mods.length ? mods : map.mods };
  });
  const upgraded = { ...snapshot, version: snapshotVersion, maps };
  if (snapshot.version >= 6) {
    store.saveSnapshot(league, upgraded, []);
    return upgraded;
  }

  const groups = new Map();
  for (const [index, type] of categories.entries()) {
    indexItems(groups, store.source(overviewPath(league, type))?.data.lines ?? [], categoryNames[index]);
  }
  const profiles = uniqueProfiles(groups);
  upgraded.maps = priceRewards(maps, groups);
  store.saveSnapshot(league, upgraded, profiles);
  return upgraded;
}

export function nextPriceCheck(league, snapshot) {
  return Math.max(
    Date.parse(snapshot.fetchedAt) + manualRefreshInterval,
    store.sourceExpiry(overviewPath(league, 'ValdoMap')),
    store.pausedUntil(),
  );
}

async function ninjaMarket(league, { manual = false } = {}) {
  let saved = store.snapshot(league);
  if (saved && saved.version < snapshotVersion) saved = upgradeCatalog(league, saved);
  if (snapshotJobs.has(league)) return snapshotJobs.get(league);
  if (saved?.version === snapshotVersion) {
    const due = manual
      ? nextPriceCheck(league, saved)
      : Math.max(nextPriceCheck(league, saved), Date.parse(saved.fetchedAt) + refreshInterval);
    if (due > Date.now()) {
      const paused = store.pausedUntil() > Date.now();
      return { ...saved, checked: false, stale: paused && (manual || Date.parse(saved.fetchedAt) + refreshInterval <= Date.now()) };
    }
  }
  const job = (async () => {
    try {
      const { snapshot, profiles } = await collect(league);
      if (snapshot.categoriesFailed.length) {
        if (saved) return { ...saved, stale: true };
        return snapshot;
      }
      store.saveSnapshot(league, snapshot, profiles);
      return { ...snapshot, checked: true };
    } catch (error) {
      if (saved) return { ...saved, stale: true };
      throw error;
    }
  })().finally(() => snapshotJobs.delete(league));
  snapshotJobs.set(league, job);
  return job;
}

export async function economy(league, options) {
  const market = await ninjaMarket(league, options);
  if (!market.maps.some(map => map.rewardCategory === 'Jewel' || requireUnidentifiedPrice.has(itemKey(map.reward)))) return market;
  const { quotes, checkedAt } = await unidentifiedJewelPrices(league);
  const references = new Map(quotes);
  const maps = market.maps.map(map => {
    if (map.rewardPriceBasis === 'Unidentified unique estimate') return map;
    const key = itemKey(map.reward);
    const quote = references.get(key);
    if (!quote && !requireUnidentifiedPrice.has(key)) return map;
    return { ...map,
      value: quote?.value ?? null,
      rewardPriceBasis: quote ? 'Unidentified jewel estimate · poe.watch' : 'Unidentified price unavailable',
      rewardPriceCheckedAt: quote ? checkedAt : null,
      referenceVariant: quote?.itemLevel ? 'Item level ' + quote.itemLevel : null,
      priceHigh: null,
      rewardListingCount: null,
      rewardObservations: quote?.observations ?? null,
      rewardWeek: null,
    };
  });
  return { ...market, maps };
}

export async function leagues() {
  try {
    return await upstream('leagues');
  } catch (error) {
    const saved = store.source('leagues');
    if (saved) return saved.data;
    throw error;
  }
}
