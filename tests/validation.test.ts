import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  normalizeHexColors,
  sanitizeFontFamily,
  sanitizeResourceMeta,
  validateResourcePayload,
} from '../src/shared/validation.ts';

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
});
