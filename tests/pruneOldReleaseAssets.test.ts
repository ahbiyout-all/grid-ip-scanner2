import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  selectReleasesForAssetPrune,
  parsePositiveInt,
  parseNonNegativeInt,
} = require('../scripts/prune-old-release-assets.js') as {
  selectReleasesForAssetPrune: (
    releases: Array<{
      id: number;
      tag_name: string;
      draft?: boolean;
      published_at?: string;
      created_at?: string;
    }>,
    options?: {
      keepCount?: number;
      keepPrevious?: number;
      currentTag?: string;
    }
  ) => {
    kept: Array<{ id: number; tag_name: string }>;
    pruned: Array<{ id: number; tag_name: string }>;
  };
  parsePositiveInt: (val: unknown, fallback: number) => number;
  parseNonNegativeInt: (val: unknown, fallback: number) => number;
};

const sampleReleases = [
  { id: 106, tag_name: 'v2.10.10', draft: false, published_at: '2026-12-16T10:00:00Z' },
  { id: 105, tag_name: 'v2.10.9', draft: false, published_at: '2026-12-15T10:00:00Z' },
  { id: 104, tag_name: 'v2.10.8', draft: false, published_at: '2026-12-14T10:00:00Z' },
  { id: 103, tag_name: 'v2.10.7', draft: false, published_at: '2026-12-13T10:00:00Z' },
  { id: 102, tag_name: 'v2.10.6', draft: false, published_at: '2026-12-12T10:00:00Z' },
  { id: 101, tag_name: 'v2.10.5', draft: false, published_at: '2026-12-11T10:00:00Z' },
];

test('selectReleasesForAssetPrune preserves current release plus 3 previous versions by default', () => {
  const { kept, pruned } = selectReleasesForAssetPrune(sampleReleases, {
    currentTag: 'v2.10.10',
  });

  assert.deepEqual(
    kept.map((r) => r.tag_name),
    ['v2.10.10', 'v2.10.9', 'v2.10.8', 'v2.10.7']
  );
  assert.deepEqual(
    pruned.map((r) => r.tag_name),
    ['v2.10.6', 'v2.10.5']
  );
});

test('selectReleasesForAssetPrune enforces keepPrevious=3 even if keepCount=3 is passed', () => {
  const { kept, pruned } = selectReleasesForAssetPrune(sampleReleases, {
    keepCount: 3,
    keepPrevious: 3,
    currentTag: 'v2.10.10',
  });

  assert.deepEqual(
    kept.map((r) => r.tag_name),
    ['v2.10.10', 'v2.10.9', 'v2.10.8', 'v2.10.7']
  );
  assert.deepEqual(
    pruned.map((r) => r.tag_name),
    ['v2.10.6', 'v2.10.5']
  );
});

test('selectReleasesForAssetPrune excludes draft releases and keeps latest 4 when currentTag is omitted', () => {
  const withDrafts = [
    { id: 200, tag_name: 'v2.10.11-draft', draft: true, published_at: '2026-12-17T10:00:00Z' },
    ...sampleReleases,
  ];
  const { kept, pruned } = selectReleasesForAssetPrune(withDrafts);

  assert.deepEqual(
    kept.map((r) => r.tag_name),
    ['v2.10.10', 'v2.10.9', 'v2.10.8', 'v2.10.7']
  );
  assert.deepEqual(
    pruned.map((r) => r.tag_name),
    ['v2.10.6', 'v2.10.5']
  );
});

test('selectReleasesForAssetPrune keeps currentTag plus 3 newest other releases when re-publishing an older tag', () => {
  const { kept, pruned } = selectReleasesForAssetPrune(sampleReleases, {
    keepCount: 4,
    keepPrevious: 3,
    currentTag: 'v2.10.8',
  });

  assert.deepEqual(
    kept.map((r) => r.tag_name),
    ['v2.10.10', 'v2.10.9', 'v2.10.8', 'v2.10.7']
  );
  assert.deepEqual(
    pruned.map((r) => r.tag_name),
    ['v2.10.6', 'v2.10.5']
  );
});

test('selectReleasesForAssetPrune prunes nothing when there are 4 or fewer published releases', () => {
  const { kept, pruned } = selectReleasesForAssetPrune(sampleReleases.slice(0, 4), {
    keepCount: 4,
    keepPrevious: 3,
    currentTag: 'v2.10.10',
  });

  assert.equal(kept.length, 4);
  assert.equal(pruned.length, 0);
});

test('integer parsers handle positive and non-negative thresholds', () => {
  assert.equal(parsePositiveInt('4', 3), 4);
  assert.equal(parsePositiveInt('0', 4), 4);
  assert.equal(parseNonNegativeInt('0', 3), 0);
  assert.equal(parseNonNegativeInt('-1', 3), 3);
});
