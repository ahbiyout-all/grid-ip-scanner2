import { Point2D } from './topologyLayoutEngine';

export const TOPOLOGY_LAYOUT_STORAGE_KEY = 'grid_topology_custom_layouts_v1';
const MAX_STORED_SCOPES = 40;

export interface PersistedTopologyLayouts {
  version: 1;
  positionsByLayoutKey: Record<string, Record<string, Point2D>>;
  collapsedParentsByScope: Record<string, string[]>;
  collapsedClustersByScope: Record<string, string[]>;
  updatedAtByLayoutKey: Record<string, number>;
}

const EMPTY_STATE: PersistedTopologyLayouts = {
  version: 1,
  positionsByLayoutKey: {},
  collapsedParentsByScope: {},
  collapsedClustersByScope: {},
  updatedAtByLayoutKey: {},
};

function sanitizePointMap(raw: unknown): Record<string, Point2D> {
  if (!raw || typeof raw !== 'object') return {};
  const clean: Record<string, Point2D> = {};
  for (const [k, v] of Object.entries(raw as Record<string, any>)) {
    if (
      k &&
      v &&
      typeof v === 'object' &&
      typeof v.x === 'number' &&
      typeof v.y === 'number' &&
      Number.isFinite(v.x) &&
      Number.isFinite(v.y)
    ) {
      clean[k] = { x: Math.round(v.x * 10) / 10, y: Math.round(v.y * 10) / 10 };
    }
  }
  return clean;
}

function sanitizeStringArrayMap(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object') return {};
  const clean: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(raw as Record<string, any>)) {
    if (k && Array.isArray(v)) {
      clean[k] = v.filter((item): item is string => typeof item === 'string' && item.length > 0);
    }
  }
  return clean;
}

export function loadPersistedTopologyLayouts(): PersistedTopologyLayouts {
  if (typeof window === 'undefined') return { ...EMPTY_STATE };
  try {
    const raw = window.localStorage.getItem(TOPOLOGY_LAYOUT_STORAGE_KEY);
    if (!raw) return { ...EMPTY_STATE };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...EMPTY_STATE };

    const positionsByLayoutKey: Record<string, Record<string, Point2D>> = {};
    if (parsed.positionsByLayoutKey && typeof parsed.positionsByLayoutKey === 'object') {
      for (const [lk, mapVal] of Object.entries(parsed.positionsByLayoutKey)) {
        const sanitized = sanitizePointMap(mapVal);
        if (Object.keys(sanitized).length > 0) {
          positionsByLayoutKey[lk] = sanitized;
        }
      }
    }

    const updatedAtByLayoutKey: Record<string, number> = {};
    if (parsed.updatedAtByLayoutKey && typeof parsed.updatedAtByLayoutKey === 'object') {
      for (const [lk, ts] of Object.entries(parsed.updatedAtByLayoutKey)) {
        if (typeof ts === 'number' && Number.isFinite(ts)) {
          updatedAtByLayoutKey[lk] = ts;
        }
      }
    }

    return {
      version: 1,
      positionsByLayoutKey,
      collapsedParentsByScope: sanitizeStringArrayMap(parsed.collapsedParentsByScope),
      collapsedClustersByScope: sanitizeStringArrayMap(parsed.collapsedClustersByScope),
      updatedAtByLayoutKey,
    };
  } catch {
    return { ...EMPTY_STATE };
  }
}

export function savePersistedTopologyLayouts(state: PersistedTopologyLayouts): PersistedTopologyLayouts {
  const keys = Object.keys(state.positionsByLayoutKey);
  let nextState = state;

  if (keys.length > MAX_STORED_SCOPES) {
    const sorted = [...keys].sort(
      (a, b) => (state.updatedAtByLayoutKey[b] || 0) - (state.updatedAtByLayoutKey[a] || 0)
    );
    const keepSet = new Set(sorted.slice(0, MAX_STORED_SCOPES));
    const prunedPositions: Record<string, Record<string, Point2D>> = {};
    const prunedUpdated: Record<string, number> = {};
    keepSet.forEach((k) => {
      prunedPositions[k] = state.positionsByLayoutKey[k];
      if (state.updatedAtByLayoutKey[k]) {
        prunedUpdated[k] = state.updatedAtByLayoutKey[k];
      }
    });
    nextState = {
      ...state,
      positionsByLayoutKey: prunedPositions,
      updatedAtByLayoutKey: prunedUpdated,
    };
  }

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(TOPOLOGY_LAYOUT_STORAGE_KEY, JSON.stringify(nextState));
    } catch {
      // Ignore storage quota restrictions safely
    }
  }
  return nextState;
}
