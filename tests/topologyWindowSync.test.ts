import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDetachedTopologyWindowUrl,
  compactTopologySyncResults,
  deserializeConflictsMap,
  serializeConflictsMap,
} from '../services/topologyWindowSync';
import type { ScanResult } from '../types';
import type { ConflictInfo } from '../services/conflictDetector';

test('buildDetachedTopologyWindowUrl constructs detached window query URL cleanly', () => {
  assert.equal(buildDetachedTopologyWindowUrl(''), '?window=topology');
  assert.equal(
    buildDetachedTopologyWindowUrl('http://127.0.0.1:3000/?lang=ko'),
    'http://127.0.0.1:3000/?lang=ko&window=topology'
  );
  assert.equal(
    buildDetachedTopologyWindowUrl('https://example.com/scanner?window=other&theme=dark'),
    'https://example.com/scanner?window=topology&theme=dark'
  );
  assert.equal(buildDetachedTopologyWindowUrl('/app?theme=gray'), '/app?theme=gray&window=topology');
});

test('compactTopologySyncResults keeps active, conflict, and selected IPs only', () => {
  const results: Record<string, ScanResult> = {
    '192.168.1.1': { ip: '192.168.1.1', status: 'active', device: { ip: '192.168.1.1' } },
    '192.168.1.2': { ip: '192.168.1.2', status: 'inactive' },
    '192.168.1.3': { ip: '192.168.1.3', status: 'idle', isConflict: true },
    '192.168.1.4': { ip: '192.168.1.4', status: 'idle' },
  };

  const compacted = compactTopologySyncResults(results, '192.168.1.4');
  assert.deepEqual(Object.keys(compacted).sort(), [
    '192.168.1.1',
    '192.168.1.3',
    '192.168.1.4',
  ]);
});

test('serializeConflictsMap and deserializeConflictsMap roundtrip conflict entries', () => {
  const map = new Map<string, ConflictInfo>();
  map.set('192.168.1.50', {
    ip: '192.168.1.50',
    macs: ['00:11:22:33:44:55', 'AA:BB:CC:DD:EE:FF'],
    severity: 'critical',
    kind: 'real_conflict',
    reason: 'Duplicate MAC responses',
  });

  const entries = serializeConflictsMap(map);
  const restored = deserializeConflictsMap(entries);
  assert.equal(restored.size, 1);
  assert.equal(restored.get('192.168.1.50')?.kind, 'real_conflict');
});
