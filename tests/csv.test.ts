import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { createApiApp } from '../src/api-app.ts';
import {
  parseCsvImportRows,
  serializeResourcesToCsv,
  type CsvResourceRecord,
} from '../src/shared/csv.ts';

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

describe('CSV backup serialization and parsing', () => {
  it('round-trips full directory metadata, tags, pricing, private visibility, and multiline/formula-safe cells', () => {
    const sampleRecords: CsvResourceRecord[] = [
      {
        id: 1,
        itemType: 'link',
        title: 'Glass Tabs Component',
        description: 'Frosted, responsive tab switcher with smooth "liquid" transitions.',
        category: 'UI Inspiration',
        pricing: 'Free',
        tags: ['ui', 'web', 'layout'],
        url: 'https://21st.dev/tabs',
        repoUrl: 'https://github.com/21st-dev/glass-tabs',
        content: 'export function Tabs() {\n  return <div />; \n}',
        meta: { kind: 'component', framework: 'React, Tailwind' },
        isPublic: true,
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T11:00:00.000Z',
      },
      {
        id: 2,
        itemType: 'prompt',
        title: '=Formula Check Prompt',
        description: '- Evaluate hierarchy and spacing.',
        category: 'Prompts',
        pricing: 'N/A',
        tags: ['ui', 'audit'],
        url: null,
        repoUrl: null,
        content: '- Check contrast\n- Check alignment',
        meta: null,
        isPublic: false,
        createdAt: '2026-12-01T12:00:00.000Z',
        updatedAt: '2026-12-01T12:00:00.000Z',
      },
      {
        id: 3,
        itemType: 'note',
        title: 'Oceanic Deep Palette',
        description: 'Calm teal and slate swatches.',
        category: 'Color Palettes',
        pricing: 'Freemium',
        tags: ['color', 'web'],
        url: 'https://coolors.co/oceanic',
        repoUrl: null,
        content: null,
        meta: { kind: 'palette', colors: ['#001021', '#034748', '#1481BA'] },
        isPublic: true,
      },
    ];

    const csv = serializeResourcesToCsv(sampleRecords);
    assert.ok(csv.startsWith('\uFEFFid,itemType,title,'));
    // Spreadsheet formula characters are neutralized in raw CSV text
    assert.ok(csv.includes("'=Formula Check Prompt"));
    assert.ok(csv.includes("'- Evaluate hierarchy and spacing."));

    const parsed = parseCsvImportRows(csv);
    assert.equal(parsed.totalRows, 3);
    assert.equal(parsed.errors.length, 0);
    assert.equal(parsed.validRows.length, 3);

    const [first, second, third] = parsed.validRows;
    assert.equal(first.id, 1);
    assert.equal(first.payload.url, 'https://21st.dev/tabs');
    assert.equal(first.payload.repoUrl, 'https://github.com/21st-dev/glass-tabs');
    assert.deepEqual(first.payload.tags, ['ui', 'web', 'layout']);
    assert.deepEqual(first.payload.meta, {
      kind: 'component',
      framework: 'React, Tailwind',
    });

    assert.equal(second.id, 2);
    assert.equal(second.payload.title, '=Formula Check Prompt');
    assert.equal(second.payload.description, '- Evaluate hierarchy and spacing.');
    assert.equal(second.payload.content, '- Check contrast\n- Check alignment');
    assert.equal(second.payload.pricing, 'N/A');
    assert.equal(second.payload.isPublic, false);

    assert.equal(third.id, 3);
    assert.equal(third.payload.pricing, 'Freemium');
    assert.deepEqual(third.payload.meta, {
      kind: 'palette',
      colors: ['#001021', '#034748', '#1481BA'],
    });
  });

  it('keeps valid rows and reports row-level errors for malformed CSV entries', () => {
    const csv = [
      'itemType,title,description,category,pricing,tags,url,meta,isPublic',
      'link,Good Entry,Valid link resource.,Design Tools,Free,"ui, tools",https://example.com,,true',
      'link,Bad Url,Unsafe scheme.,Design Tools,Free,ui,javascript:alert(1),,true',
      'note,Bad Meta,Broken JSON metadata.,Fonts,N/A,type,,"{not-json",false',
      'link,Bad Price,Unknown pricing tier.,AI Tools,Enterprise,ai,https://ai.example.com,,true',
    ].join('\r\n');

    const parsed = parseCsvImportRows(csv);
    assert.equal(parsed.totalRows, 4);
    assert.equal(parsed.validRows.length, 1);
    assert.equal(parsed.validRows[0].payload.title, 'Good Entry');
    assert.equal(parsed.errors.length, 3);
    assert.deepEqual(
      parsed.errors.map((e) => e.row),
      [3, 4, 5]
    );
  });
});

describe('CSV backup HTTP endpoints', () => {
  let server: http.Server;
  let baseUrl = '';
  let prevUid: string | undefined;
  let cacheInvalidations = 0;

  let store: CsvResourceRecord[] = [];
  let nextId = 10;

  before(async () => {
    prevUid = process.env.ADMIN_UID;
    process.env.ADMIN_UID = 'uid-curator';

    store = [
      {
        id: 1,
        itemType: 'link',
        title: 'Figma',
        description: 'Collaborative UI design tool.',
        category: 'Design Tools',
        pricing: 'Freemium',
        tags: ['ui', 'design'],
        url: 'https://figma.com',
        repoUrl: null,
        content: null,
        meta: null,
        isPublic: true,
      },
      {
        id: 2,
        itemType: 'note',
        title: 'Private Palette Draft',
        description: 'Internal warm paper swatches.',
        category: 'Color Palettes',
        pricing: 'N/A',
        tags: ['color'],
        url: null,
        repoUrl: null,
        content: null,
        meta: { kind: 'palette', colors: ['#F7F4EE', '#1F1B16'] },
        isPublic: false,
      },
    ];

    const app = createApiApp({
      verifyIdToken: async (token) => {
        if (token === 'admin-token') {
          return fakeToken('uid-curator', 'curator@example.com');
        }
        if (token === 'visitor-token') {
          return fakeToken('uid-visitor', 'visitor@example.com');
        }
        throw new Error('Invalid token');
      },
      getOrCreateUser: async (uid, email) => ({ id: 1, uid, email }),
      getAllResourcesForAdmin: async () => store,
      createResource: async (input) => {
        const created: CsvResourceRecord = {
          id: ++nextId,
          ...input,
        };
        store.push(created);
        return created;
      },
      updateResource: async (id, input) => {
        const idx = store.findIndex((item) => item.id === id);
        if (idx === -1) return null;
        store[idx] = { ...store[idx], ...input };
        return store[idx];
      },
      invalidatePublicSearchCache: async () => {
        cacheInvalidations += 1;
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
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('restricts CSV export and import strictly to verified admins', async () => {
    const anonExport = await fetch(`${baseUrl}/api/resources/export`);
    assert.equal(anonExport.status, 401);

    const visitorExport = await fetch(`${baseUrl}/api/resources/export`, {
      headers: { Authorization: 'Bearer visitor-token' },
    });
    assert.equal(visitorExport.status, 403);

    const visitorImport = await fetch(`${baseUrl}/api/resources/import`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer visitor-token',
      },
      body: JSON.stringify({
        csv: 'itemType,title,description,category\nnote,Hi,Test,Other',
      }),
    });
    assert.equal(visitorImport.status, 403);
  });

  it('exports full public + private catalog and upserts + reports errors on import', async () => {
    const exportRes = await fetch(`${baseUrl}/api/resources/export`, {
      headers: { Authorization: 'Bearer admin-token' },
    });
    assert.equal(exportRes.status, 200);
    assert.match(exportRes.headers.get('content-type') ?? '', /^text\/csv/i);
    assert.match(
      exportRes.headers.get('content-disposition') ?? '',
      /curated-index-backup-\d{4}-\d{2}-\d{2}\.csv/
    );
    const csvText = await exportRes.text();
    assert.ok(csvText.includes('Figma'));
    assert.ok(csvText.includes('Private Palette Draft'));
    assert.ok(csvText.includes('#F7F4EE'));

    cacheInvalidations = 0;
    const importCsv = [
      'id,itemType,title,description,category,pricing,tags,url,meta,isPublic',
      '1,link,Figma,Updated description for Figma.,Design Tools,Paid,"ui, design, prototype",https://figma.com,,true',
      ',repo,Motion Primitives,Animated React primitives.,UI Inspiration,Free,"animation, react",https://github.com/ibelick/motion-primitives,,true',
      ',link,Broken Row,Missing https.,Design Tools,Free,ui,ftp://bad-url,,true',
    ].join('\r\n');

    const importRes = await fetch(`${baseUrl}/api/resources/import`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer admin-token',
      },
      body: JSON.stringify({ csv: importCsv }),
    });
    assert.equal(importRes.status, 200);
    const summary = (await importRes.json()) as {
      totalRows: number;
      created: number;
      updated: number;
      skipped: number;
      errors: Array<{ row: number; error: string }>;
    };

    assert.equal(summary.totalRows, 3);
    assert.equal(summary.updated, 1);
    assert.equal(summary.created, 1);
    assert.equal(summary.skipped, 1);
    assert.equal(summary.errors[0].row, 4);
    assert.equal(cacheInvalidations, 1);

    const updatedFigma = store.find((item) => item.id === 1);
    assert.equal(updatedFigma?.pricing, 'Paid');
    assert.equal(updatedFigma?.description, 'Updated description for Figma.');
    assert.equal(store.length, 3);
  });
});
