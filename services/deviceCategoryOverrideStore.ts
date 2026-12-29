import { normalizeMacKey } from './deviceAliasManager';
import { getApiUrl } from './apiConfig';
import type { ConcreteDeviceCategoryFilterId } from './deviceCategoryFilterUtils';
import { isValidConcreteCategoryId } from './deviceCategoryFilterUtils';

export type DeviceCategoryOverrideMap = Record<string, ConcreteDeviceCategoryFilterId>;

export const CATEGORY_OVERRIDE_STORAGE_KEY = 'grid_ip_scanner_category_overrides_v1';
const PENDING_DELETED_CATEGORY_KEY = 'grid_ip_scanner_category_overrides_deleted_v1';

function loadPendingDeletedKeys(): Set<string> {
  if (typeof localStorage === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(PENDING_DELETED_CATEGORY_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((k): k is string => typeof k === 'string' && k.length > 0));
  } catch {
    return new Set();
  }
}

function savePendingDeletedKeys(keys: Set<string>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (keys.size === 0) {
      localStorage.removeItem(PENDING_DELETED_CATEGORY_KEY);
    } else {
      localStorage.setItem(PENDING_DELETED_CATEGORY_KEY, JSON.stringify(Array.from(keys)));
    }
  } catch {
    // ignore quota errors
  }
}

function sanitizeOverrideObject(raw: unknown): DeviceCategoryOverrideMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean: DeviceCategoryOverrideMap = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof k !== 'string' || typeof v !== 'string') continue;
    const key = k.trim();
    const val = v.trim();
    if (!key || key.length > 64 || /[\x00-\x1f\x7f]/.test(key)) continue;
    if (!isValidConcreteCategoryId(val)) continue;
    clean[key] = val;
  }
  return clean;
}

function pushCategoryOverridesToBackend(map: DeviceCategoryOverrideMap): void {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;
  const sentKeys = new Set(Object.keys(map));
  const deletedAtSend = loadPendingDeletedKeys();
  try {
    void fetch(getApiUrl('/api/category-overrides'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(map),
    })
      .then((res) => {
        if (res.ok) {
          const pendingDeleted = loadPendingDeletedKeys();
          let dirty = false;
          for (const delKey of Array.from(pendingDeleted)) {
            if (deletedAtSend.has(delKey) && !sentKeys.has(delKey)) {
              pendingDeleted.delete(delKey);
              dirty = true;
            }
          }
          if (dirty) {
            savePendingDeletedKeys(pendingDeleted);
          }
        }
      })
      .catch(() => {});
  } catch {
    // Ignore backend sync errors in browser-only / offline environments
  }
}

export function getStoredCategoryOverrides(): DeviceCategoryOverrideMap {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(CATEGORY_OVERRIDE_STORAGE_KEY);
    if (!raw) return {};
    return sanitizeOverrideObject(JSON.parse(raw));
  } catch {
    return {};
  }
}

function persistCategoryOverrides(map: DeviceCategoryOverrideMap): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(CATEGORY_OVERRIDE_STORAGE_KEY, JSON.stringify(map));
  } catch (err) {
    console.warn('Failed to persist device category overrides:', err);
  }
}

export function saveCategoryOverride(
  mac: string | undefined,
  ip: string | undefined,
  category: ConcreteDeviceCategoryFilterId
): DeviceCategoryOverrideMap {
  const next = { ...getStoredCategoryOverrides() };
  const key = normalizeMacKey(mac, ip);
  if (!key || !isValidConcreteCategoryId(category)) return next;
  next[key] = category;
  const pendingDeleted = loadPendingDeletedKeys();
  pendingDeleted.delete(key);
  // Clean up redundant IP-only fallback entry when saving under a real MAC key
  if (!key.startsWith('IP:') && ip && ip.trim()) {
    const ipKey = `IP:${ip.trim()}`;
    delete next[ipKey];
    pendingDeleted.add(ipKey);
  }
  savePendingDeletedKeys(pendingDeleted);
  persistCategoryOverrides(next);
  pushCategoryOverridesToBackend(next);
  return next;
}

export function removeCategoryOverride(
  mac: string | undefined,
  ip: string | undefined
): DeviceCategoryOverrideMap {
  const next = { ...getStoredCategoryOverrides() };
  const pendingDeleted = loadPendingDeletedKeys();
  const key = normalizeMacKey(mac, ip);
  let changed = false;
  if (key && key in next) {
    delete next[key];
    pendingDeleted.add(key);
    changed = true;
  }
  if (ip && ip.trim()) {
    const ipKey = `IP:${ip.trim()}`;
    if (ipKey in next) {
      delete next[ipKey];
      pendingDeleted.add(ipKey);
      changed = true;
    }
  }
  if (changed) {
    savePendingDeletedKeys(pendingDeleted);
    persistCategoryOverrides(next);
    pushCategoryOverridesToBackend(next);
  }
  return next;
}

export async function syncCategoryOverridesWithBackend(): Promise<DeviceCategoryOverrideMap> {
  if (typeof fetch !== 'function') return getStoredCategoryOverrides();
  try {
    const res = await fetch(getApiUrl('/api/category-overrides'), { cache: 'no-store' });
    if (!res.ok) return getStoredCategoryOverrides();
    const backendClean = sanitizeOverrideObject(await res.json());
    const local = getStoredCategoryOverrides();
    const pendingDeleted = loadPendingDeletedKeys();
    const merged: DeviceCategoryOverrideMap = { ...backendClean, ...local };

    let hasDeletedOnBackend = false;
    const stillOnBackend = new Set<string>();
    for (const delKey of pendingDeleted) {
      if (delKey in merged) {
        delete merged[delKey];
      }
      if (delKey in backendClean) {
        hasDeletedOnBackend = true;
        stillOnBackend.add(delKey);
      }
    }
    savePendingDeletedKeys(stillOnBackend);

    persistCategoryOverrides(merged);
    // Push local-only entries or pending deletions back so backend file stays up to date across clients
    const hasLocalOnly = Object.keys(local).some((k) => !(k in backendClean) || backendClean[k] !== local[k]);
    if (hasLocalOnly || hasDeletedOnBackend) {
      pushCategoryOverridesToBackend(merged);
    }
    return merged;
  } catch {
    return getStoredCategoryOverrides();
  }
}
