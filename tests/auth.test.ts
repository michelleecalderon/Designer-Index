import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { createApiApp } from '../src/api-app.ts';
import { isAdminConfigured, isAdminUser } from '../src/middleware/auth.ts';

function fakeToken(
  overrides: Partial<DecodedIdToken> = {}
): DecodedIdToken {
  return {
    aud: 'test-project',
    auth_time: 0,
    exp: 9999999999,
    firebase: { identities: {}, sign_in_provider: 'google.com' },
    iat: 0,
    iss: 'https://securetoken.google.com/test-project',
    sub: overrides.uid ?? 'user-1',
    uid: 'user-1',
    email: 'user@example.com',
    email_verified: true,
    ...overrides,
  } as DecodedIdToken;
}

function withEnv(
  vars: { ADMIN_UID?: string; ADMIN_EMAIL?: string },
  fn: () => Promise<void> | void
) {
  const prevUid = process.env.ADMIN_UID;
  const prevEmail = process.env.ADMIN_EMAIL;

  if (vars.ADMIN_UID === undefined) delete process.env.ADMIN_UID;
  else process.env.ADMIN_UID = vars.ADMIN_UID;

  if (vars.ADMIN_EMAIL === undefined) delete process.env.ADMIN_EMAIL;
  else process.env.ADMIN_EMAIL = vars.ADMIN_EMAIL;

  const restore = () => {
    if (prevUid === undefined) delete process.env.ADMIN_UID;
    else process.env.ADMIN_UID = prevUid;

    if (prevEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = prevEmail;
  };

  try {
    const out = fn();
    if (out instanceof Promise) {
      return out.finally(restore);
    }
    restore();
    return out;
  } catch (err) {
    restore();
    throw err;
  }
}

describe('Admin authorization helpers', () => {
  it('fails closed when neither ADMIN_UID nor ADMIN_EMAIL is set', () => {
    withEnv({}, () => {
      assert.equal(isAdminConfigured(), false);
      assert.equal(isAdminUser(fakeToken()), false);
      assert.equal(
        isAdminUser(
          fakeToken({ email: 'calderonpedraza.lauramichelle@gmail.com' })
        ),
        false
      );
    });
  });

  it('authorizes strictly by ADMIN_UID when ADMIN_UID is configured', () => {
    withEnv(
      { ADMIN_UID: 'admin-uid-123', ADMIN_EMAIL: 'other@example.com' },
      () => {
        assert.equal(isAdminConfigured(), true);
        assert.equal(
          isAdminUser(
            fakeToken({ uid: 'admin-uid-123', email: 'any@example.com' })
          ),
          true
        );
        assert.equal(
          isAdminUser(
            fakeToken({ uid: 'wrong-uid', email: 'other@example.com' })
          ),
          false
        );
      }
    );
  });

  it('falls back to ADMIN_EMAIL only when email_verified is true', () => {
    withEnv({ ADMIN_EMAIL: 'Curator@Example.com' }, () => {
      assert.equal(isAdminConfigured(), true);
      assert.equal(
        isAdminUser(
          fakeToken({ email: 'curator@example.com', email_verified: true })
        ),
        true
      );
      assert.equal(
        isAdminUser(
          fakeToken({ email: 'curator@example.com', email_verified: false })
        ),
        false
      );
      assert.equal(
        isAdminUser(
          fakeToken({ email: 'intruder@example.com', email_verified: true })
        ),
        false
      );
    });
  });
});

describe('Admin authorization HTTP routes', () => {
  let server: http.Server;
  let baseUrl = '';

  const validPayload = {
    itemType: 'link',
    title: 'Phosphor Icons',
    description: 'Flexible icon family for interfaces.',
    category: 'Icons & Illustrations',
    pricing: 'Free',
    tags: ['icons'],
    url: 'https://phosphoricons.com',
    isPublic: true,
  };

  before(async () => {
    const app = createApiApp({
      verifyIdToken: async (token) => {
        if (token === 'admin-token') {
          return fakeToken({
            uid: 'uid-curator',
            email: 'curator@example.com',
            email_verified: true,
          });
        }
        if (token === 'visitor-token') {
          return fakeToken({
            uid: 'uid-visitor',
            email: 'visitor@example.com',
            email_verified: true,
          });
        }
        throw new Error('Invalid token');
      },
      getOrCreateUser: async (uid, email) => ({ id: 1, uid, email }),
      createResource: async (input) => ({ id: 99, ...input }),
      updateResource: async (id, input) => ({ id, ...input }),
      deleteResource: async (id) => ({ id }),
      bulkOperateResources: async (action) => ({
        affectedCount: action.ids.length,
        updatedItems:
          action.action === 'delete'
            ? []
            : action.ids.map((id) => ({ id, category: 'Design Tools' })),
        deletedIds: action.action === 'delete' ? action.ids : [],
      }),
      invalidatePublicSearchCache: async () => {},
      getPublicResources: async () => [],
      getAllResourcesForAdmin: async () => [],
    });

    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('rejects unauthenticated and invalid-token mutations with 401', async () => {
    await withEnv({ ADMIN_UID: 'uid-curator' }, async () => {
      const missingRes = await fetch(`${baseUrl}/api/resources`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validPayload),
      });
      assert.equal(missingRes.status, 401);

      const badTokenRes = await fetch(`${baseUrl}/api/resources`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer invalid-token',
        },
        body: JSON.stringify(validPayload),
      });
      assert.equal(badTokenRes.status, 401);
    });
  });

  it('fails closed with 403 when admin config is absent', async () => {
    await withEnv({}, async () => {
      const sessionRes = await fetch(`${baseUrl}/api/auth/session`, {
        headers: { Authorization: 'Bearer admin-token' },
      });
      assert.equal(sessionRes.status, 200);
      const sessionBody = (await sessionRes.json()) as {
        isAdmin: boolean;
        adminConfigured: boolean;
      };
      assert.equal(sessionBody.isAdmin, false);
      assert.equal(sessionBody.adminConfigured, false);

      const createRes = await fetch(`${baseUrl}/api/resources`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer admin-token',
        },
        body: JSON.stringify(validPayload),
      });
      assert.equal(createRes.status, 403);
    });
  });

  it('rejects non-admin accounts with 403 and allows ADMIN_UID', async () => {
    await withEnv({ ADMIN_UID: 'uid-curator' }, async () => {
      const deniedRes = await fetch(`${baseUrl}/api/resources/1`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer visitor-token' },
      });
      assert.equal(deniedRes.status, 403);

      const allowedRes = await fetch(`${baseUrl}/api/resources`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer admin-token',
        },
        body: JSON.stringify(validPayload),
      });
      assert.equal(allowedRes.status, 201);

      const sessionRes = await fetch(`${baseUrl}/api/auth/session`, {
        headers: { Authorization: 'Bearer admin-token' },
      });
      const sessionBody = (await sessionRes.json()) as {
        authenticated: boolean;
        isAdmin: boolean;
        adminConfigured: boolean;
        uid: string | null;
      };
      assert.equal(sessionBody.authenticated, true);
      assert.equal(sessionBody.isAdmin, true);
      assert.equal(sessionBody.adminConfigured, true);
      assert.equal(sessionBody.uid, 'uid-curator');

      const quickDeniedRes = await fetch(`${baseUrl}/api/resources/1/quick`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer visitor-token',
        },
        body: JSON.stringify({ isPublic: false }),
      });
      assert.equal(quickDeniedRes.status, 403);

      const quickAllowedRes = await fetch(`${baseUrl}/api/resources/1/quick`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer admin-token',
        },
        body: JSON.stringify({ isPublic: false }),
      });
      assert.equal(quickAllowedRes.status, 200);

      const bulkAnonRes = await fetch(`${baseUrl}/api/resources/bulk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', ids: [1, 2] }),
      });
      assert.equal(bulkAnonRes.status, 401);

      const bulkAllowedRes = await fetch(`${baseUrl}/api/resources/bulk`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer admin-token',
        },
        body: JSON.stringify({ action: 'delete', ids: [1, 2] }),
      });
      assert.equal(bulkAllowedRes.status, 200);
      const bulkBody = (await bulkAllowedRes.json()) as {
        affectedCount: number;
        deletedIds: number[];
      };
      assert.equal(bulkBody.affectedCount, 2);
      assert.deepEqual(bulkBody.deletedIds, [1, 2]);
    });
  });

  it('serves /api/health, iframe-safe security headers, and JSON 400 on malformed JSON', async () => {
    let dbHealthy = true;
    let classifyAllowed = true;
    const safeguardApp = createApiApp({
      verifyIdToken: async (token) => {
        if (token === 'admin-token') {
          return fakeToken({
            uid: 'uid-curator',
            email: 'curator@example.com',
            email_verified: true,
          });
        }
        throw new Error('Invalid token');
      },
      checkDatabaseHealth: async () => dbHealthy,
      checkAndRecordSearchRateLimit: async () => classifyAllowed,
      getPublicResources: async () => [],
      getAllResourcesForAdmin: async () => [],
      getExistingTagVocabulary: async () => [],
    });

    const safeguardServer = http.createServer(safeguardApp);
    await new Promise<void>((resolve) => {
      safeguardServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = safeguardServer.address() as { port: number };
    const url = `http://127.0.0.1:${addr.port}`;

    try {
      const okHealthRes = await fetch(`${url}/api/health`);
      assert.equal(okHealthRes.status, 200);
      assert.equal(
        okHealthRes.headers.get('x-content-type-options'),
        'nosniff'
      );
      assert.equal(okHealthRes.headers.get('x-powered-by'), null);
      assert.equal(okHealthRes.headers.get('x-frame-options'), null);
      assert.equal(
        okHealthRes.headers.get('cross-origin-opener-policy'),
        'same-origin-allow-popups'
      );
      const csp = okHealthRes.headers.get('content-security-policy') ?? '';
      assert.ok(csp.includes("object-src 'none'"));
      assert.ok(csp.includes("base-uri 'self'"));
      assert.ok(!csp.includes("frame-ancestors 'none'"));
      const okHealthBody = (await okHealthRes.json()) as {
        ok: boolean;
        db: string;
      };
      assert.equal(okHealthBody.ok, true);
      assert.equal(okHealthBody.db, 'ok');

      dbHealthy = false;
      const downHealthRes = await fetch(`${url}/api/health`);
      assert.equal(downHealthRes.status, 503);
      const downHealthBody = (await downHealthRes.json()) as {
        ok: boolean;
        db: string;
      };
      assert.equal(downHealthBody.ok, false);
      assert.equal(downHealthBody.db, 'unavailable');

      const malformedRes = await fetch(`${url}/api/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{not-valid-json',
      });
      assert.equal(malformedRes.status, 400);
      const malformedBody = (await malformedRes.json()) as { error: string };
      assert.equal(malformedBody.error, 'Invalid JSON request body.');

      await withEnv({ ADMIN_UID: 'uid-curator' }, async () => {
        classifyAllowed = false;
        const rateRes = await fetch(`${url}/api/classify`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer admin-token',
          },
          body: JSON.stringify({ input: 'https://example.com' }),
        });
        assert.equal(rateRes.status, 429);
        const rateBody = (await rateRes.json()) as { error: string };
        assert.ok(rateBody.error.toLowerCase().includes('too many'));
      });
    } finally {
      await new Promise<void>((resolve, reject) => {
        safeguardServer.close((err) => (err ? reject(err) : resolve()));
      });
    }
  });
});
