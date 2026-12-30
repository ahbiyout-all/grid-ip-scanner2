import test from 'node:test';
import assert from 'node:assert/strict';
import { computeSubnetPingSummary } from '../services/pingSummaryStats';
import type { ScanResult } from '../types';

test('computeSubnetPingSummary handles empty subnet results gracefully', () => {
  const summary = computeSubnetPingSummary({});
  assert.equal(summary.total, 0);
  assert.equal(summary.active, 0);
  assert.equal(summary.inactive, 0);
  assert.equal(summary.scanning, 0);
  assert.equal(summary.idle, 0);
  assert.equal(summary.probed, 0);
  assert.equal(summary.activePercentOfTotal, 0);
  assert.equal(summary.inactivePercentOfTotal, 0);
  assert.equal(summary.activePercentOfProbed, 0);
  assert.equal(summary.inactivePercentOfProbed, 0);
  assert.equal(summary.measuredLatencyCount, 0);
  assert.equal(summary.minLatencyMs, null);
  assert.equal(summary.avgLatencyMs, null);
  assert.equal(summary.maxLatencyMs, null);
});

test('computeSubnetPingSummary counts active vs inactive hosts and RTT latency buckets', () => {
  const results: Record<string, ScanResult> = {
    '192.168.1.1': {
      ip: '192.168.1.1',
      status: 'active',
      device: { ip: '192.168.1.1', latency: 2 },
    },
    '192.168.1.2': {
      ip: '192.168.1.2',
      status: 'active',
      device: { ip: '192.168.1.2', latency: 25 },
    },
    '192.168.1.3': {
      ip: '192.168.1.3',
      status: 'active',
      device: { ip: '192.168.1.3', latency: 72 },
    },
    '192.168.1.4': {
      ip: '192.168.1.4',
      status: 'active',
      device: { ip: '192.168.1.4' }, // unmeasured latency
    },
    '192.168.1.5': {
      ip: '192.168.1.5',
      status: 'inactive',
    },
    '192.168.1.6': {
      ip: '192.168.1.6',
      status: 'inactive',
    },
    '192.168.1.7': {
      ip: '192.168.1.7',
      status: 'error',
    },
    '192.168.1.8': {
      ip: '192.168.1.8',
      status: 'scanning',
    },
    '192.168.1.9': {
      ip: '192.168.1.9',
      status: 'idle',
    },
    '192.168.1.10': {
      ip: '192.168.1.10',
      status: 'idle',
    },
  };

  const summary = computeSubnetPingSummary(results);

  assert.equal(summary.total, 10);
  assert.equal(summary.active, 4);
  assert.equal(summary.inactive, 3);
  assert.equal(summary.scanning, 1);
  assert.equal(summary.idle, 2);
  assert.equal(summary.probed, 7);

  assert.equal(summary.activePercentOfTotal, 40);
  assert.equal(summary.inactivePercentOfTotal, 30);
  assert.equal(summary.activePercentOfProbed, 57.1);
  assert.equal(summary.inactivePercentOfProbed, 42.9);

  assert.equal(summary.measuredLatencyCount, 3);
  assert.equal(summary.minLatencyMs, 2);
  assert.equal(summary.avgLatencyMs, 33);
  assert.equal(summary.maxLatencyMs, 72);

  assert.deepEqual(summary.latencyBuckets, {
    fast: 1,
    normal: 1,
    elevated: 1,
    unmeasured: 1,
  });
});

test('computeSubnetPingSummary handles 0ms latency and ignores invalid negative or NaN values', () => {
  const results: Record<string, ScanResult> = {
    '10.0.0.1': {
      ip: '10.0.0.1',
      status: 'active',
      device: { ip: '10.0.0.1', latency: 0 },
    },
    '10.0.0.2': {
      ip: '10.0.0.2',
      status: 'active',
      device: { ip: '10.0.0.2', latency: -5 },
    },
    '10.0.0.3': {
      ip: '10.0.0.3',
      status: 'active',
      device: { ip: '10.0.0.3', latency: Number.NaN },
    },
  };

  const summary = computeSubnetPingSummary(results);
  assert.equal(summary.measuredLatencyCount, 1);
  assert.equal(summary.minLatencyMs, 0);
  assert.equal(summary.avgLatencyMs, 0);
  assert.equal(summary.maxLatencyMs, 0);
  assert.deepEqual(summary.latencyBuckets, {
    fast: 1,
    normal: 0,
    elevated: 0,
    unmeasured: 2,
  });
});
