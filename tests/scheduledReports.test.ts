import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PDF_EXCEL_REPORT_PRESET,
  resolveScheduledReportScope,
  saveSchedule,
  getSchedules,
} from '../commercial/frontend/services/schedulerService';
import { buildReportFilename } from '../services/reportBasicService';
import type { PreparedReportDataset } from '../services/reportBasicService';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mock = {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    get length() {
      return store.size;
    },
  };
  const previous = (globalThis as { localStorage?: Storage }).localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    value: mock,
    configurable: true,
    writable: true,
  });
  return () => {
    if (previous === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      Object.defineProperty(globalThis, 'localStorage', {
        value: previous,
        configurable: true,
        writable: true,
      });
    }
  };
}

test('PDF_EXCEL_REPORT_PRESET contains pdf and xlsx', () => {
  assert.deepEqual(PDF_EXCEL_REPORT_PRESET, ['pdf', 'xlsx']);
});

test('resolveScheduledReportScope respects explicit scope and diff gating', () => {
  assert.equal(
    resolveScheduledReportScope({
      configuredScope: 'audit',
      hasChanges: true,
      hasBaseline: true,
      diffEnabled: true,
    }),
    'audit'
  );

  assert.equal(
    resolveScheduledReportScope({
      configuredScope: 'summary',
      hasChanges: false,
      hasBaseline: false,
      diffEnabled: false,
    }),
    'summary'
  );

  assert.equal(
    resolveScheduledReportScope({
      configuredScope: 'diff',
      hasChanges: true,
      hasBaseline: true,
      diffEnabled: true,
    }),
    'diff'
  );

  assert.equal(
    resolveScheduledReportScope({
      configuredScope: 'diff',
      hasChanges: true,
      hasBaseline: false,
      diffEnabled: true,
    }),
    'active'
  );

  assert.equal(
    resolveScheduledReportScope({
      configuredScope: 'diff',
      hasChanges: true,
      hasBaseline: true,
      diffEnabled: false,
    }),
    'active'
  );

  assert.equal(
    resolveScheduledReportScope({
      hasChanges: true,
      hasBaseline: true,
      diffEnabled: true,
    }),
    'diff'
  );

  assert.equal(
    resolveScheduledReportScope({
      hasChanges: false,
      hasBaseline: true,
      diffEnabled: true,
    }),
    'active'
  );
});

test('saveSchedule defaults to PDF + XLSX and persists autoExportScope across updates', () => {
  const restore = installMemoryLocalStorage();
  try {
    const createdDefault = saveSchedule({
      name: 'Nightly Scan',
      subnet: '192.168.1',
      intervalType: 'daily',
      autoExportEnabled: true,
    });
    assert.deepEqual(createdDefault.autoExportFormats, ['pdf', 'xlsx']);
    assert.equal(createdDefault.autoExportScope, 'active');

    const createdCustom = saveSchedule({
      name: 'Audit Sweep',
      subnet: '10.0.0',
      intervalType: 'weekly',
      autoExportEnabled: true,
      autoExportFormats: ['pdf', 'xlsx'],
      autoExportScope: 'audit',
      autoDownloadFile: true,
    });
    assert.equal(createdCustom.autoExportScope, 'audit');
    assert.equal(createdCustom.autoDownloadFile, true);

    const updatedWithoutScope = saveSchedule({
      id: createdCustom.id,
      name: 'Audit Sweep Renamed',
      subnet: '10.0.0',
    });
    assert.equal(updatedWithoutScope.autoExportScope, 'audit');
    assert.deepEqual(updatedWithoutScope.autoExportFormats, ['pdf', 'xlsx']);
    assert.equal(updatedWithoutScope.autoDownloadFile, true);

    const stored = getSchedules().find((s) => s.id === createdCustom.id);
    assert.ok(stored);
    assert.equal(stored.name, 'Audit Sweep Renamed');
    assert.equal(stored.autoExportScope, 'audit');
  } finally {
    restore();
  }
});

test('buildReportFilename produces expected pdf and xlsx extensions', () => {
  const mockDataset = {
    subnet: '192.168.10',
    scope: 'audit',
    generatedDateStr: '2026-12-22',
    license: { tier: 'pro' },
  } as unknown as PreparedReportDataset;

  const pdfName = buildReportFilename(mockDataset, 'pdf');
  const xlsxName = buildReportFilename(mockDataset, 'xlsx');

  assert.match(pdfName, /\.pdf$/i);
  assert.match(xlsxName, /\.xlsx$/i);
  assert.match(pdfName, /192_168_10/);
  assert.match(xlsxName, /192_168_10/);
});
