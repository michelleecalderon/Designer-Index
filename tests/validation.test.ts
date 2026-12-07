import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  normalizeFontStylesheetUrl,
  normalizeHexColors,
  sanitizeFontFamily,
  sanitizeResourceMeta,
  validateBulkResourceAction,
  validateQuickResourcePatch,
  validateResourcePayload,
} from '../src/shared/validation.ts';
import { resolveResourceCornerSlots } from '../src/utils/url.ts';

describe('Payload validation and normalization', () => {
  it('rejects non-http(s) URLs and missing required fields by itemType', () => {
    const jsScheme = validateResourcePayload({
      itemType: 'link',
      title: 'Bad Link',
      description: 'Unsafe script protocol.',
      category: 'Design Tools',
      pricing: 'Free',
      url: 'javascript:alert(1)',
    });
    assert.equal(jsScheme.ok, false);

    const missingLinkUrl = validateResourcePayload({
      itemType: 'link',
      title: 'Missing URL',
      description: 'Needs a URL.',
      category: 'Design Tools',
      pricing: 'Free',
    });
    assert.equal(missingLinkUrl.ok, false);

    const missingRepoUrl = validateResourcePayload({
      itemType: 'repo',
      title: 'Missing Repo',
      description: 'Needs a repository URL.',
      category: 'AI Tools',
      pricing: 'Free',
    });
    assert.equal(missingRepoUrl.ok, false);

    const missingPromptContent = validateResourcePayload({
      itemType: 'prompt',
      title: 'Empty Prompt',
      description: 'Needs prompt text.',
      category: 'Prompts',
      pricing: 'N/A',
      content: '   ',
    });
    assert.equal(missingPromptContent.ok, false);
  });

  it('normalizes dual-link skills, standalone repos, and canonical tag limits', () => {
    const dualLinkSkill = validateResourcePayload({
      itemType: 'link',
      title: 'Frontend Design Skill',
      description: 'Website docs plus accompanying GitHub repository.',
      category: 'AI Tools',
      pricing: 'Free',
      tags: 'ai-tools, layout-tips, UI, design, extra',
      url: 'https://example.com/skill',
      repoUrl: 'https://github.com/acme/skill-repo',
      isPublic: false,
    });

    assert.equal(dualLinkSkill.ok, true);
    if (dualLinkSkill.ok) {
      assert.equal(dualLinkSkill.data.url, 'https://example.com/skill');
      assert.equal(
        dualLinkSkill.data.repoUrl,
        'https://github.com/acme/skill-repo'
      );
      assert.equal(dualLinkSkill.data.isPublic, false);
      assert.ok(dualLinkSkill.data.tags.length <= 4);
    }

    const repoFromUrlField = validateResourcePayload({
      itemType: 'repo',
      title: 'UI Primitives',
      description: 'Accessible headless UI primitives.',
      category: 'Design Tools',
      pricing: 'Free',
      url: 'https://github.com/acme/ui-primitives',
    });

    assert.equal(repoFromUrlField.ok, true);
    if (repoFromUrlField.ok) {
      assert.equal(repoFromUrlField.data.url, null);
      assert.equal(
        repoFromUrlField.data.repoUrl,
        'https://github.com/acme/ui-primitives'
      );
    }
  });

  it('validates and sanitizes color palettes, font pairings, and UI components', () => {
    assert.deepEqual(normalizeHexColors('#f7f4ee, 1f1b16, #abc, invalid, #ABC'), [
      '#F7F4EE',
      '#1F1B16',
      '#AABBCC',
    ]);

    assert.equal(
      sanitizeResourceMeta({ kind: 'palette', colors: ['#111111'] }),
      null
    );

    const validPalette = sanitizeResourceMeta({
      kind: 'palette',
      colors: ['#f7f4ee', '#1f1b16'],
    });
    assert.deepEqual(validPalette, {
      kind: 'palette',
      colors: ['#F7F4EE', '#1F1B16'],
    });

    assert.equal(
      sanitizeFontFamily('Plus Jakarta Sans<script>'),
      'Plus Jakarta Sansscript'
    );
    const validFonts = sanitizeResourceMeta({
      kind: 'font_pairing',
      headingFont: 'Playfair Display',
      bodyFont: 'DM Sans',
      aesthetic: 'Editorial',
    });
    assert.deepEqual(validFonts, {
      kind: 'font_pairing',
      headingFont: 'Playfair Display',
      bodyFont: 'DM Sans',
      aesthetic: 'Editorial',
    });

    const emptyComponent = validateResourcePayload({
      itemType: 'note',
      title: 'Empty Glass Button',
      description: 'Reusable glass button.',
      category: 'UI Inspiration',
      pricing: 'N/A',
      meta: { kind: 'component', framework: 'Tailwind' },
    });
    assert.equal(emptyComponent.ok, false);

    const validComponent = validateResourcePayload({
      itemType: 'note',
      title: 'Liquid Glass Button',
      description: 'Reusable glass button.',
      category: 'UI Inspiration',
      pricing: 'N/A',
      content: '<button className="backdrop-blur">Action</button>',
      meta: { kind: 'component', framework: 'Tailwind' },
    });
    assert.equal(validComponent.ok, true);
  });

  it('enforces maximum field length bounds on URL, content, title, and description', () => {
    const oversizedUrl = `https://example.com/${'a'.repeat(2050)}`;
    const badUrl = validateResourcePayload({
      itemType: 'link',
      title: 'Oversized URL',
      description: 'Checks URL length safeguard.',
      category: 'Design Tools',
      pricing: 'Free',
      url: oversizedUrl,
    });
    assert.equal(badUrl.ok, false);

    const oversizedRepoUrl = `https://github.com/acme/${'r'.repeat(2050)}`;
    const badRepoUrl = validateResourcePayload({
      itemType: 'repo',
      title: 'Oversized Repo URL',
      description: 'Checks repo URL length safeguard.',
      category: 'AI Tools',
      pricing: 'Free',
      repoUrl: oversizedRepoUrl,
    });
    assert.equal(badRepoUrl.ok, false);

    const oversizedContent = 'x'.repeat(20_001);
    const badContent = validateResourcePayload({
      itemType: 'prompt',
      title: 'Oversized Prompt',
      description: 'Checks content length safeguard.',
      category: 'Prompts',
      pricing: 'N/A',
      content: oversizedContent,
    });
    assert.equal(badContent.ok, false);

    const badTitle = validateResourcePayload({
      itemType: 'note',
      title: 'T'.repeat(161),
      description: 'Checks title length safeguard.',
      category: 'Other',
      pricing: 'N/A',
    });
    assert.equal(badTitle.ok, false);

    const badDescription = validateResourcePayload({
      itemType: 'note',
      title: 'Valid Title',
      description: 'D'.repeat(1001),
      category: 'Other',
      pricing: 'N/A',
    });
    assert.equal(badDescription.ok, false);
  });

  it('normalizes Adobe Fonts kit IDs and rejects unapproved or non-HTTPS font stylesheets', () => {
    assert.equal(
      normalizeFontStylesheetUrl('abc1def', 'adobe'),
      'https://use.typekit.net/abc1def.css'
    );
    assert.equal(
      normalizeFontStylesheetUrl('https://use.typekit.net/xyz9abc.css', 'adobe'),
      'https://use.typekit.net/xyz9abc.css'
    );
    assert.equal(
      normalizeFontStylesheetUrl('https://api.fontshare.com/v2/css?f[]=satoshi@400', 'fontshare'),
      'https://api.fontshare.com/v2/css?f[]=satoshi@400'
    );
    assert.equal(
      normalizeFontStylesheetUrl('http://use.typekit.net/abc1def.css', 'adobe'),
      null
    );
    assert.equal(
      normalizeFontStylesheetUrl('javascript:alert(1)', 'custom'),
      null
    );
    assert.equal(
      normalizeFontStylesheetUrl('https://evil.example.com/font.css', 'custom'),
      null
    );

    const adobeMeta = sanitizeResourceMeta({
      kind: 'font_pairing',
      source: 'adobe',
      stylesheetUrl: 'klt4mnp',
      headingFont: 'futura-pt',
      bodyFont: 'source-sans-3',
      aesthetic: 'Geometric Swiss',
    });
    assert.deepEqual(adobeMeta, {
      kind: 'font_pairing',
      source: 'adobe',
      stylesheetUrl: 'https://use.typekit.net/klt4mnp.css',
      headingFont: 'futura-pt',
      bodyFont: 'source-sans-3',
      aesthetic: 'Geometric Swiss',
    });
  });

  it('validates quick inline resource patches and bulk actions cleanly', () => {
    const validQuick = validateQuickResourcePatch({
      isPublic: false,
      category: 'Fonts',
      pricing: 'Freemium',
      resetUsage: true,
    });
    assert.equal(validQuick.ok, true);
    if (validQuick.ok) {
      assert.deepEqual(validQuick.data, {
        isPublic: false,
        category: 'Fonts',
        pricing: 'Freemium',
        usageCount: 0,
        lastUsedAt: null,
      });
    }

    assert.equal(validateQuickResourcePatch({}).ok, false);
    assert.equal(
      validateQuickResourcePatch({ category: 'Invalid Category' }).ok,
      false
    );
    assert.equal(validateQuickResourcePatch({ isPublic: 'yes' }).ok, false);

    const validBulk = validateBulkResourceAction({
      action: 'set_category',
      ids: [1, 2, 2, 3],
      category: 'Design Tools',
    });
    assert.equal(validBulk.ok, true);
    if (validBulk.ok) {
      assert.deepEqual(validBulk.data, {
        action: 'set_category',
        ids: [1, 2, 3],
        category: 'Design Tools',
      });
    }

    assert.equal(
      validateBulkResourceAction({ action: 'delete', ids: [] }).ok,
      false
    );
    assert.equal(
      validateBulkResourceAction({ action: 'delete', ids: [-1] }).ok,
      false
    );
    assert.equal(
      validateBulkResourceAction({ action: 'drop_table', ids: [1] }).ok,
      false
    );
  });

  it('promotes standalone GitHub links to repo and deduplicates identical url/repoUrl', () => {
    const githubSubmittedAsLink = validateResourcePayload({
      itemType: 'link',
      title: 'HyperFrames',
      description: 'Programmatic video composition engine.',
      category: 'Design Tools',
      pricing: 'Free',
      url: 'https://github.com/heygen-com/hyperframes',
    });
    assert.equal(githubSubmittedAsLink.ok, true);
    if (githubSubmittedAsLink.ok) {
      assert.equal(githubSubmittedAsLink.data.itemType, 'repo');
      assert.equal(githubSubmittedAsLink.data.url, null);
      assert.equal(
        githubSubmittedAsLink.data.repoUrl,
        'https://github.com/heygen-com/hyperframes'
      );
    }

    const duplicateRepoPair = validateResourcePayload({
      itemType: 'repo',
      title: 'video-use',
      description: 'Open-source video agent toolkit.',
      category: 'Design Tools',
      pricing: 'Free',
      url: 'https://www.github.com/browser-use/video-use/',
      repoUrl: 'https://github.com/browser-use/video-use',
    });
    assert.equal(duplicateRepoPair.ok, true);
    if (duplicateRepoPair.ok) {
      assert.equal(duplicateRepoPair.data.itemType, 'repo');
      assert.equal(duplicateRepoPair.data.url, null);
      assert.equal(
        duplicateRepoPair.data.repoUrl,
        'https://github.com/browser-use/video-use'
      );
    }
  });

  it('resolves unified top-left and top-right corner icon slots for every resource type', () => {
    const standardSite = resolveResourceCornerSlots({
      itemType: 'link',
      url: 'https://stripe.com',
      repoUrl: null,
      meta: null,
    });
    assert.deepEqual(standardSite.left, {
      kind: 'favicon',
      href: 'https://stripe.com/',
    });
    assert.equal(standardSite.rightRepoHref, null);
    assert.equal(standardSite.rightFaviconHref, null);

    const dualLinkTool = resolveResourceCornerSlots({
      itemType: 'link',
      url: 'https://impeccable.style/',
      repoUrl: 'https://github.com/pbakaus/impeccable',
      meta: null,
    });
    assert.deepEqual(dualLinkTool.left, {
      kind: 'favicon',
      href: 'https://impeccable.style/',
    });
    assert.equal(
      dualLinkTool.rightRepoHref,
      'https://github.com/pbakaus/impeccable'
    );
    assert.equal(dualLinkTool.rightFaviconHref, null);

    const repoOnly = resolveResourceCornerSlots({
      itemType: 'repo',
      url: null,
      repoUrl: 'https://github.com/aider-ai/aider',
      meta: null,
    });
    assert.deepEqual(repoOnly.left, {
      kind: 'repo',
      href: 'https://github.com/aider-ai/aider',
    });
    assert.equal(repoOnly.rightRepoHref, null);
    assert.equal(repoOnly.rightFaviconHref, null);
    assert.equal(repoOnly.isRepoOnly, true);

    const fontWithReferenceSite = resolveResourceCornerSlots({
      itemType: 'note',
      url: 'https://fonts.google.com/share?family=Inter',
      repoUrl: null,
      meta: {
        kind: 'font_pairing',
        headingFont: 'Instrument Serif',
        bodyFont: 'DM Sans',
      },
    });
    assert.deepEqual(fontWithReferenceSite.left, {
      kind: 'type',
      typeKind: 'font_pairing',
    });
    assert.equal(
      fontWithReferenceSite.rightFaviconHref,
      'https://fonts.google.com/share?family=Inter'
    );
    assert.equal(fontWithReferenceSite.rightRepoHref, null);

    const promptOnly = resolveResourceCornerSlots({
      itemType: 'prompt',
      url: null,
      repoUrl: null,
      meta: null,
    });
    assert.deepEqual(promptOnly.left, {
      kind: 'type',
      typeKind: 'prompt',
    });
    assert.equal(promptOnly.rightFaviconHref, null);
    assert.equal(promptOnly.rightRepoHref, null);
  });
});
