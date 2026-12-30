import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendScanDurationRecord,
  clearScanDurationHistory,
  computeScanDurationSummary,
  exportScanDurationHistoryCsv,
  formatLiveStopwatch,
  formatScanDurationLabel,
  loadScanDurationHistory,
  MAX_SCAN_DURATION_HISTORY_RECORDS,
  SCAN_DURATION_HISTORY_STORAGE_KEY,
} from '../services/scanDurationHistory';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

test('formatLiveStopwatch formats sub-hour tenths and >= 1h durations cleanly', () => {
  assert.equal(formatLiveStopwatch(0), '00:00.0');
  assert.equal(formatLiveStopwatch(1450), '00:01.4');
  assert.equal(formatLiveStopwatch(65290), '01:05.2');
  assert.equal(formatLiveStopwatch(3661000), '01:01:01');
});

test('formatScanDurationLabel formats ms, seconds, and minutes in ko and en', () => {
  assert.equal(formatScanDurationLabel(420, 'ko'), '420ms');
  assert.equal(formatScanDurationLabel(1840, 'ko'), '1.84초');
  assert.equal(formatScanDurationLabel(1840, 'en'), '1.84s');
  assert.equal(formatScanDurationLabel(72500, 'ko'), '1분 12.5초');
  assert.equal(formatScanDurationLabel(72500, 'en'), '1m 12.5s');
});

test('appendScanDurationRecord persists, deduplicates, caps at max records, and clears cleanly', () => {
  const storage = createMemoryStorage();
  const baseStarted = 1700000000000;

  let records = appendScanDurationRecord(
    {
      startedAt: baseStarted,
      endedAt: baseStarted + 1850,
      durationMs: 1850,
      targetLabel: '192.168.0.1-254',
      activeCount: 24,
      scannedCount: 254,
      totalCount: 254,
      scanMode: 'fast',
      deepScan: false,
      status: 'completed',
    },
    storage
  );
  assert.equal(records.length, 1);
  assert.equal(records[0].durationMs, 1850);
  assert.equal(records[0].targetLabel, '192.168.0.1-254');

  // Re-appending same startedAt + targetLabel deduplicates
  records = appendScanDurationRecord(
    {
      startedAt: baseStarted,
      endedAt: baseStarted + 1850,
      durationMs: 1850,
      targetLabel: '192.168.0.1-254',
      activeCount: 24,
      scannedCount: 254,
      totalCount: 254,
      scanMode: 'fast',
      deepScan: false,
      status: 'completed',
    },
    storage
  );
  assert.equal(records.length, 1);

  // Append more than MAX_SCAN_DURATION_HISTORY_RECORDS
  for (let i = 1; i <= MAX_SCAN_DURATION_HISTORY_RECORDS + 5; i++) {
    records = appendScanDurationRecord(
      {
        startedAt: baseStarted + i * 10000,
        endedAt: baseStarted + i * 10000 + 1200 + i,
        durationMs: 1200 + i,
        targetLabel: `10.0.${i}.0/24`,
        activeCount: i % 10,
        scannedCount: 254,
        totalCount: 254,
        scanMode: 'standard',
        deepScan: true,
        status: i % 5 === 0 ? 'stopped' : 'completed',
      },
      storage
    );
  }

  assert.equal(records.length, MAX_SCAN_DURATION_HISTORY_RECORDS);
  assert.ok(storage.getItem(SCAN_DURATION_HISTORY_STORAGE_KEY));

  const reloaded = loadScanDurationHistory(storage);
  assert.equal(reloaded.length, MAX_SCAN_DURATION_HISTORY_RECORDS);
  assert.equal(reloaded[0].targetLabel, `10.0.${MAX_SCAN_DURATION_HISTORY_RECORDS + 5}.0/24`);

  const cleared = clearScanDurationHistory(storage);
  assert.equal(cleared.length, 0);
  assert.equal(loadScanDurationHistory(storage).length, 0);
});

test('computeScanDurationSummary and CSV export summarize recorded scan timings accurately', () => {
  const storage = createMemoryStorage();
  const base = 1700000000000;
  appendScanDurationRecord(
    {
      startedAt: base,
      endedAt: base + 1200,
      durationMs: 1200,
      targetLabel: '192.168.1.1-254',
      activeCount: 12,
      scannedCount: 254,
      totalCount: 254,
      scanMode: 'fast',
      deepScan: false,
      status: 'completed',
    },
    storage
  );
  const records = appendScanDurationRecord(
    {
      startedAt: base + 5000,
      endedAt: base + 7400,
      durationMs: 2400,
      targetLabel: '192.168.1.1-254',
      activeCount: 14,
      scannedCount: 254,
      totalCount: 254,
      scanMode: 'precision',
      deepScan: true,
      status: 'completed',
    },
    storage
  );

  const summary = computeScanDurationSummary(records);
  assert.equal(summary.count, 2);
  assert.equal(summary.latestDurationMs, 2400);
  assert.equal(summary.avgDurationMs, 1800);
  assert.equal(summary.fastestDurationMs, 1200);
  assert.equal(summary.slowestDurationMs, 2400);

  const csv = exportScanDurationHistoryCsv(records, 'ko');
  assert.ok(csv.includes('소요시간(ms)'));
  assert.ok(csv.includes('192.168.1.1-254'));
  assert.ok(csv.includes('2400'));
});
