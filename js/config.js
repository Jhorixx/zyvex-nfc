// LOCKED PRODUCTION DOMAIN
export const ZYVEX_DOMAIN = "https://zzyvex.netlify.app";
export const STORAGE_BUCKET = "zyvex-assets";

// ZYVEX PRIMARY SUPABASE CONFIG
export const PRIMARY_DB = {
  id: "db-primary",
  url: "https://rtkjonqeheqjkzsyqsur.supabase.co",
  anonKey: "sb_publishable_TfZUQ-7wreLv6Bl9nzfGTA_EqkFAXaE"
};

const SHARDS_STORAGE_KEY = "zyvex_db_shards_v1";
const ACTIVE_SHARD_STORAGE_KEY = "zyvex_active_shard_v1";
const CARD_MAP_STORAGE_KEY = "zyvex_card_shard_map_v1";

const clientCache = new Map();

export function isConfigured() {
  return Boolean(
    PRIMARY_DB.url &&
      PRIMARY_DB.url.startsWith("https://") &&
      PRIMARY_DB.anonKey
  );
}

export function getDbShards() {
  try {
    const saved = JSON.parse(localStorage.getItem(SHARDS_STORAGE_KEY) || "[]");
    const filtered = saved.filter((s) => s.id !== PRIMARY_DB.id);
    return [PRIMARY_DB, ...filtered];
  } catch {
    return [PRIMARY_DB];
  }
}

export function saveDbShard(shard) {
  const shards = getDbShards().filter((s) => s.id !== shard.id);
  shards.push(shard);
  localStorage.setItem(SHARDS_STORAGE_KEY, JSON.stringify(shards));
}

export function getActiveShardId() {
  return localStorage.getItem(ACTIVE_SHARD_STORAGE_KEY) || PRIMARY_DB.id;
}

export function setActiveShardId(shardId) {
  localStorage.setItem(ACTIVE_SHARD_STORAGE_KEY, shardId);
}

export function mapCardToShard(cardId, shardId) {
  try {
    const map = JSON.parse(localStorage.getItem(CARD_MAP_STORAGE_KEY) || "{}");
    map[cardId] = shardId;
    localStorage.setItem(CARD_MAP_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function getShardForCard(cardId) {
  const shards = getDbShards();
  try {
    const map = JSON.parse(localStorage.getItem(CARD_MAP_STORAGE_KEY) || "{}");
    const mappedId = map[cardId];
    if (mappedId) {
      return shards.find((s) => s.id === mappedId) || shards[0];
    }
  } catch {
    // Fallback
  }
  return shards.find((s) => s.id === getActiveShardId()) || shards[0];
}

export function getSupabaseClient(shardOrCardId = null) {
  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    throw new Error("Supabase client library failed to load.");
  }

  let shard = PRIMARY_DB;
  if (shardOrCardId && typeof shardOrCardId === "object") {
    shard = shardOrCardId;
  } else if (typeof shardOrCardId === "string" && shardOrCardId.startsWith("zv-")) {
    shard = getShardForCard(shardOrCardId);
  } else {
    shard = getDbShards().find((s) => s.id === (shardOrCardId || getActiveShardId())) || PRIMARY_DB;
  }

  const cacheKey = `${shard.url}::${shard.anonKey}`;
  if (!clientCache.has(cacheKey)) {
    clientCache.set(cacheKey, window.supabase.createClient(shard.url, shard.anonKey));
  }
  return clientCache.get(cacheKey);
}

export function generateCardId() {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return `zv-${code}`;
}

export function generateDefaultUsername(cardId) {
  return `user_${cardId.replace(/[^a-z0-9]/gi, "").toLowerCase()}`;
}

export function buildCardUrl(cardId) {
  return `${ZYVEX_DOMAIN}/?id=${encodeURIComponent(cardId.trim())}`;
}

export function getCardIdFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return (params.get("id") || params.get("u") || "").trim().toLowerCase();
}