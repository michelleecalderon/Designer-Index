import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseSortOption, sortResources } from '../src/shared/sort.ts';

describe('Resource sorting helpers', () => {
  const sample = [
    {
      id: 1,
      title: 'Beta Tool',
      createdAt: '2026-01-10T10:00:00.000Z',
      updatedAt: '2026-01-10T10:00:00.000Z',
    },
    {
      id: 2,
      title: 'alpha kit',
      createdAt: '2026-02-01T10:00:00.000Z',
      updatedAt: '2026-02-05T10:00:00.000Z',
    },
    {
      id: 3,
      title: 'Gamma System',
      createdAt: '2026-01-20T10:00:00.000Z',
      updatedAt: '2026-03-01T10:00:00.000Z',
    },
  ];

  it('sorts by recently added (newest), oldest, and recently updated', () => {
    assert.deepEqual(
      sortResources(sample, 'newest').map((item) => item.id),
      [2, 3, 1]
    );
    assert.deepEqual(
      sortResources(sample, 'oldest').map((item) => item.id),
      [1, 3, 2]
    );
    assert.deepEqual(
      sortResources(sample, 'updated').map((item) => item.id),
      [3, 2, 1]
    );
  });

  it('sorts alphabetically A-Z and Z-A case-insensitively without mutating input', () => {
    const before = sample.map((item) => item.id);
    assert.deepEqual(
      sortResources(sample, 'title_asc').map((item) => item.id),
      [2, 1, 3]
    );
    assert.deepEqual(
      sortResources(sample, 'title_desc').map((item) => item.id),
      [3, 1, 2]
    );
    assert.deepEqual(
      sample.map((item) => item.id),
      before
    );
  });

  it('parses valid sort query params and falls back to newest', () => {
    assert.equal(parseSortOption('updated'), 'updated');
    assert.equal(parseSortOption('oldest'), 'oldest');
    assert.equal(parseSortOption('title_asc'), 'title_asc');
    assert.equal(parseSortOption('title_desc'), 'title_desc');
    assert.equal(parseSortOption('unknown'), 'newest');
    assert.equal(parseSortOption(null), 'newest');
  });
});
