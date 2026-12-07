import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { createApiApp } from '../src/api-app.ts';

function fakeToken(uid: string, email: string): DecodedIdToken {
  return {
    aud: 'test-project',
    auth_time: 0,
    exp: 9999999999,
    firebase: { identities: {}, sign_in_provider: 'google.com' },
    iat: 0,
    iss: 'https://securetoken.google.com/test-project',
    sub: uid,
    uid,
    email,
    email_verified: true,
  } as DecodedIdToken;
}

const SAMPLE_ITEMS = [
  {
    id: 1,
    itemType: 'link',
    title: 'Public Design Tool',
    description: 'Visible to everyone.',
    category: 'Design Tools',
    pricing: 'Free',
    tags: ['design'],
    url: 'https://example.com',
    repoUrl: null,
    content: null,
    meta: null,
    isPublic: true,
    usageCount: 0,
  },
  {
    id: 2,
    itemType: 'note',
    title: 'Private Client Draft',
    description: 'Must never appear to anonymous visitors.',
    category: 'Other',
    pricing: 'N/A',
    tags: ['internal'],
    url: null,
    repoUrl: null,
    content: 'Secret internal notes.',
    meta: null,
    isPublic: false,
    usageCount: 0,
  },
];

describe('Private-resource visibility isolation', () => {
  let server: http.Server;
  let baseUrl = '';
  let prevUid: string | undefined;
  let prevEmail: string | undefined;
  const searchScopeCalls: Array<{ includePrivate: boolean }> = [];
  let cacheWrites = 0;
  let usageRateLimited = false;

  before(async () => {
    prevUid = process.env.ADMIN_UID;
    prevEmail = process.env.ADMIN_EMAIL;
    process.env.ADMIN_UID = 'uid-curator';
    delete process.env.ADMIN_EMAIL;

    const app = createApiApp({
      verifyIdToken: async (token) => {
        if (token === 'admin-token') {
          return fakeToken('uid-curator', 'curator@example.com');
        }
        if (token === 'non-admin-token') {
          return fakeToken('uid-other', 'other@example.com');
        }
        throw new Error('Invalid token');
      },
      getPublicResources: async () =>
        SAMPLE_ITEMS.filter((item) => item.isPublic),
      getAllResourcesForAdmin: async () => SAMPLE_ITEMS,
      checkAndRecordSearchRateLimit: async (_ip, _max, _win, scope) =>
        scope === 'usage' ? !usageRateLimited : true,
      getCachedPublicSearch: async () => null,
      setCachedPublicSearch: async () => {
        cacheWrites += 1;
      },
      getAISearchCandidates: async (_query, includePrivate) => {
        searchScopeCalls.push({ includePrivate });
        return SAMPLE_ITEMS.filter((item) => includePrivate || item.isPublic);
      },
      searchResourcesWithAI: async (_query, catalog) => ({
        matchedIds: catalog.map((item) => item.id),
        summary: `Matched ${catalog.length} items.`,
      }),
      incrementResourceUsage: async (id, includePrivate) => {
        const target = SAMPLE_ITEMS.find(
          (item) => item.id === id && (includePrivate || item.isPublic)
        );
        if (!target) return null;
        target.usageCount += 1;
        return {
          id: target.id,
          usageCount: target.usageCount,
          lastUsedAt: '2026-12-04T22:10:00.000Z',
        };
      },
    });

    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (prevUid === undefined) delete process.env.ADMIN_UID;
    else process.env.ADMIN_UID = prevUid;
    if (prevEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = prevEmail;

    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('hides private entries from anonymous and non-admin GET /api/resources requests', async () => {
    const anonRes = await fetch(`${baseUrl}/api/resources`);
    assert.equal(anonRes.status, 200);
    const anonBody = (await anonRes.json()) as {
      items: Array<{ id: number; isPublic: boolean }>;
      isAdmin: boolean;
    };
    assert.equal(anonBody.isAdmin, false);
    assert.deepEqual(
      anonBody.items.map((item) => item.id),
      [1]
    );

    const nonAdminRes = await fetch(`${baseUrl}/api/resources`, {
      headers: { Authorization: 'Bearer non-admin-token' },
    });
    assert.equal(nonAdminRes.status, 200);
    const nonAdminBody = (await nonAdminRes.json()) as {
      items: Array<{ id: number; isPublic: boolean }>;
      isAdmin: boolean;
    };
    assert.equal(nonAdminBody.isAdmin, false);
    assert.deepEqual(
      nonAdminBody.items.map((item) => item.id),
      [1]
    );
  });

  it('returns private entries only to the verified admin on GET /api/resources', async () => {
    const adminRes = await fetch(`${baseUrl}/api/resources`, {
      headers: { Authorization: 'Bearer admin-token' },
    });
    assert.equal(adminRes.status, 200);
    const body = (await adminRes.json()) as {
      items: Array<{ id: number }>;
      isAdmin: boolean;
    };
    assert.equal(body.isAdmin, true);
    assert.deepEqual(
      body.items.map((item) => item.id),
      [1, 2]
    );
  });

  it('scopes AI search strictly to public items for visitors and bypasses public cache for admin', async () => {
    searchScopeCalls.length = 0;
    cacheWrites = 0;

    const publicSearchRes = await fetch(`${baseUrl}/api/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'notes' }),
    });
    assert.equal(publicSearchRes.status, 200);
    const publicSearchBody = (await publicSearchRes.json()) as {
      matchedIds: number[];
    };
    assert.deepEqual(publicSearchBody.matchedIds, [1]);
    assert.deepEqual(searchScopeCalls[0], { includePrivate: false });
    assert.equal(cacheWrites, 1);

    const adminSearchRes = await fetch(`${baseUrl}/api/search`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer admin-token',
      },
      body: JSON.stringify({ query: 'notes' }),
    });
    assert.equal(adminSearchRes.status, 200);
    const adminSearchBody = (await adminSearchRes.json()) as {
      matchedIds: number[];
    };
    assert.deepEqual(adminSearchBody.matchedIds, [1, 2]);
    assert.deepEqual(searchScopeCalls[1], { includePrivate: true });
    assert.equal(cacheWrites, 1);
  });

  it('tracks usage on public resources and blocks private usage increments for non-admins', async () => {
    const invalidRes = await fetch(`${baseUrl}/api/resources/not-a-number/use`, {
      method: 'POST',
    });
    assert.equal(invalidRes.status, 400);

    const publicUseRes = await fetch(`${baseUrl}/api/resources/1/use`, {
      method: 'POST',
    });
    assert.equal(publicUseRes.status, 200);
    const publicUseBody = (await publicUseRes.json()) as {
      id: number;
      usageCount: number;
      lastUsedAt: string | null;
    };
    assert.equal(publicUseBody.id, 1);
    assert.equal(publicUseBody.usageCount, 1);
    assert.ok(publicUseBody.lastUsedAt);

    const anonPrivateRes = await fetch(`${baseUrl}/api/resources/2/use`, {
      method: 'POST',
    });
    assert.equal(anonPrivateRes.status, 404);

    const nonAdminPrivateRes = await fetch(`${baseUrl}/api/resources/2/use`, {
      method: 'POST',
      headers: { Authorization: 'Bearer non-admin-token' },
    });
    assert.equal(nonAdminPrivateRes.status, 404);

    const adminPrivateRes = await fetch(`${baseUrl}/api/resources/2/use`, {
      method: 'POST',
      headers: { Authorization: 'Bearer admin-token' },
    });
    assert.equal(adminPrivateRes.status, 200);
    const adminPrivateBody = (await adminPrivateRes.json()) as {
      id: number;
      usageCount: number;
    };
    assert.equal(adminPrivateBody.id, 2);
    assert.equal(adminPrivateBody.usageCount, 1);

    usageRateLimited = true;
    const rateLimitedUseRes = await fetch(`${baseUrl}/api/resources/1/use`, {
      method: 'POST',
    });
    assert.equal(rateLimitedUseRes.status, 429);
    usageRateLimited = false;
  });
});
