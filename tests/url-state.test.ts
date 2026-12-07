import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  parseDirectoryUrlState,
  serializeDirectoryUrlState,
} from '../src/shared/url-state.ts';

describe('Directory URL query synchronization', () => {
  it('parses valid filter, search, sort, tag, and view query parameters', () => {
    const parsed = parseDirectoryUrlState(
      '?q=glass+ui&category=UI+Inspiration&type=link&pricing=Free&tag=Shaders&sort=most_used&view=table'
    );
    assert.deepEqual(parsed, {
      searchQuery: 'glass ui',
      selectedCategory: 'UI Inspiration',
      typeFilter: 'link',
      pricingFilter: 'Free',
      selectedTag: 'shaders',
      sortBy: 'most_used',
      viewMode: 'table',
    });
  });

  it('sanitizes invalid categories, types, pricing, and views back to safe defaults', () => {
    const parsed = parseDirectoryUrlState(
      '?category=<script>&type=unknown&pricing=Lifetime&sort=bad&view=kanban'
    );
    assert.deepEqual(parsed, {
      searchQuery: '',
      selectedCategory: 'All',
      typeFilter: 'all',
      pricingFilter: 'All',
      selectedTag: null,
      sortBy: 'newest',
      viewMode: 'grid',
    });
  });

  it('clears pricing when type is prompt or note and omits defaults on serialize', () => {
    const parsed = parseDirectoryUrlState('?type=prompt&pricing=Paid');
    assert.equal(parsed.pricingFilter, 'All');

    assert.equal(
      serializeDirectoryUrlState({
        searchQuery: '',
        selectedCategory: 'All',
        typeFilter: 'all',
        pricingFilter: 'All',
        selectedTag: null,
        sortBy: 'newest',
        viewMode: 'grid',
      }),
      ''
    );

    assert.equal(
      serializeDirectoryUrlState({
        searchQuery: 'aurora',
        selectedCategory: 'Design Tools',
        typeFilter: 'repo',
        pricingFilter: 'Free',
        selectedTag: 'motion',
        sortBy: 'most_used',
        viewMode: 'index',
      }),
      '?q=aurora&category=Design+Tools&type=repo&pricing=Free&tag=motion&sort=most_used&view=index'
    );
  });
});
