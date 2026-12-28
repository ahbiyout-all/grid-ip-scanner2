import { DeviceAlias } from '../types';
import { getApiUrl } from './apiConfig';

const STORAGE_KEY = 'grid_ip_scanner_aliases_v1';
const PENDING_DELETED_KEY = 'grid_ip_scanner_aliases_deleted_v1';

const loadPendingDeletedAliases = (): Set<string> => {
  try {
    const raw = localStorage.getItem(PENDING_DELETED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((k): k is string => typeof k === 'string' && k.length > 0));
  } catch {
    return new Set();
  }
};

const savePendingDeletedAliases = (keys: Set<string>): void => {
  try {
    if (keys.size === 0) {
      localStorage.removeItem(PENDING_DELETED_KEY);
    } else {
      localStorage.setItem(PENDING_DELETED_KEY, JSON.stringify(Array.from(keys)));
    }
  } catch {
    // ignore quota errors
  }
};

const pushAliasesToBackend = (all: Record<string, DeviceAlias>): void => {
  const sentKeys = new Set(Object.keys(all));
  const deletedAtSend = loadPendingDeletedAliases();
  try {
    void fetch(getApiUrl('/api/aliases'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(all)
    })
      .then((res) => {
        if (res.ok) {
          const pendingDeleted = loadPendingDeletedAliases();
          let dirty = false;
          for (const delKey of Array.from(pendingDeleted)) {
            if (deletedAtSend.has(delKey) && !sentKeys.has(delKey)) {
              pendingDeleted.delete(delKey);
              dirty = true;
            }
          }
          if (dirty) {
            savePendingDeletedAliases(pendingDeleted);
          }
        }
      })
      .catch(() => {});
  } catch (_) {}
};

export const normalizeMacKey = (mac?: string, ip?: string): string => {
  if (mac && mac.trim() && mac.trim().toLowerCase() !== 'unknown') {
    return mac.trim().toUpperCase().replace(/[:-]/g, ':');
  }
  if (ip && ip.trim()) {
    return `IP:${ip.trim()}`;
  }
  return '';
};

export const getStoredAliases = (): Record<string, DeviceAlias> => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw);
    }
  } catch (e) {
    console.warn('Failed to parse stored aliases:', e);
  }
  return {};
};

export const saveDeviceAlias = (alias: DeviceAlias): void => {
  try {
    const all = getStoredAliases();
    const pendingDeleted = loadPendingDeletedAliases();
    const key = normalizeMacKey(alias.mac, alias.ip);
    if (!key) return;

    if (!alias.nickname && !alias.notes) {
      delete all[key];
      pendingDeleted.add(key);
    } else {
      all[key] = {
        ...alias,
        mac: key.startsWith('IP:') ? (alias.mac || '') : key,
        updatedAt: new Date().toISOString()
      };
      pendingDeleted.delete(key);
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    savePendingDeletedAliases(pendingDeleted);

    // Async sync to Go backend if available
    pushAliasesToBackend(all);
  } catch (e) {
    console.error('Failed to save alias:', e);
  }
};

export const removeDeviceAlias = (mac?: string, ip?: string): void => {
  try {
    const all = getStoredAliases();
    const key = normalizeMacKey(mac, ip);
    if (!key || !all[key]) return;

    delete all[key];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));

    const pendingDeleted = loadPendingDeletedAliases();
    pendingDeleted.add(key);
    savePendingDeletedAliases(pendingDeleted);

    pushAliasesToBackend(all);
  } catch (e) {
    console.error('Failed to remove alias:', e);
  }
};

export const getDeviceAlias = (mac?: string, ip?: string): DeviceAlias | undefined => {
  const all = getStoredAliases();
  const key = normalizeMacKey(mac, ip);
  if (key && all[key]) return all[key];

  // Try fallback by IP if MAC key was not found
  if (ip) {
    const ipKey = `IP:${ip.trim()}`;
    if (all[ipKey]) return all[ipKey];
  }
  return undefined;
};

export const syncAliasesWithBackend = async (): Promise<Record<string, DeviceAlias>> => {
  try {
    const res = await fetch(getApiUrl('/api/aliases'));
    if (res.ok) {
      const backendAliases: Record<string, DeviceAlias> = await res.json();
      if (backendAliases && typeof backendAliases === 'object') {
        const local = getStoredAliases();
        const pendingDeleted = loadPendingDeletedAliases();
        const merged: Record<string, DeviceAlias> = { ...backendAliases, ...local };

        let hasDeletedOnBackend = false;
        const stillOnBackend = new Set<string>();
        for (const delKey of pendingDeleted) {
          if (delKey in merged) {
            delete merged[delKey];
          }
          if (delKey in backendAliases) {
            hasDeletedOnBackend = true;
            stillOnBackend.add(delKey);
          }
        }
        savePendingDeletedAliases(stillOnBackend);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));

        const hasLocalOnly = Object.keys(local).some(
          (k) => !(k in backendAliases) || JSON.stringify(backendAliases[k]) !== JSON.stringify(local[k])
        );
        if (hasLocalOnly || hasDeletedOnBackend) {
          pushAliasesToBackend(merged);
        }
        return merged;
      }
    }
  } catch (_) {}
  return getStoredAliases();
};
