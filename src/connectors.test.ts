import { describe, it, expect } from 'vitest';
import {
  generateFrontMatterCmsConfig,
  normalizeObsidianDocument,
  serializeObsidianArticle,
  generateKeystaticConfigForPublications,
  generateSveltiaCmsConfig,
  generateSveltiaCmsHtml,
  getMcpToolDefinitions,
  executeMcpToolCall,
} from './connectors/index.js';
import type { PublicationProfile } from './studio.js';

describe('Editorial Connectors & Adapters', () => {
  const samplePublications: PublicationProfile[] = [
    {
      id: 'intuitui',
      name: 'Intuitui Labs',
      contentDir: 'c:/projects/intuitui-web/docs/posts',
      canonicalBaseUrl: 'https://intuituilabs.studio/docs/posts',
      defaultAuthor: 'Intuitui Labs Systems Team',
      defaultLanguage: 'en',
      defaultCadence: 'living-document',
      defaultLicense: 'CC BY-SA 4.0',
    },
    {
      id: 'edlove',
      name: 'EdLove Foundation',
      contentDir: 'c:/projects/edlove/content',
      canonicalBaseUrl: 'https://edlove.org/essays',
      defaultAuthor: 'EdLove Working Group',
      defaultLanguage: 'en',
      defaultCadence: 'perennial',
      defaultLicense: 'CC BY-SA 4.0',
    },
  ];

  it('generates valid Front Matter CMS configuration for VS Code & Cursor', () => {
    const config = generateFrontMatterCmsConfig(samplePublications, 'c:/projects');
    expect(config.$schema).toBe('https://frontmatter.codes/config/schema.json');
    expect(config['frontMatter.content.pageFolders']).toHaveLength(2);
    expect(config['frontMatter.content.pageFolders'][0].title).toBe('Intuitui Labs');

    const contentType = config['frontMatter.taxonomy.contentTypes'][0];
    expect(contentType.name).toBe('EditorialArticle');

    const fieldNames = contentType.fields.map((f) => f.name);
    expect(fieldNames).toContain('title');
    expect(fieldNames).toContain('author');
    expect(fieldNames).toContain('cadence');
    expect(fieldNames).toContain('publication');
    expect(fieldNames).toContain('language');
    expect(fieldNames).toContain('distribution');
  });

  it('normalizes Obsidian vault documents with wikilinks and hashtags', () => {
    const rawObsidian = `---
title: "Civic Architecture in Sri Lanka"
author: "Field Researcher"
---
# Observed Realities

We surveyed the local community around [[CivicCenter|Colombo Civic Center]] and observed dynamic shifts.
#systems/governance #education

Further documentation in [[EducationPolicy]].
`;

    const normalized = normalizeObsidianDocument(rawObsidian, samplePublications[0]);
    expect(normalized.frontmatter.title).toBe('Civic Architecture in Sri Lanka');
    expect(normalized.frontmatter.author).toBe('Field Researcher');
    expect(normalized.frontmatter.publication).toBe('intuitui');
    expect(normalized.sourceWikilinks).toEqual(['CivicCenter', 'EducationPolicy']);
    expect(normalized.body).toContain('[Colombo Civic Center](/civiccenter)');
    expect(normalized.body).toContain('[EducationPolicy](/educationpolicy)');
    expect(normalized.frontmatter.topics).toContain('systems/governance');
    expect(normalized.frontmatter.topics).toContain('education');

    const serialized = serializeObsidianArticle(normalized);
    expect(serialized).toContain('title: "Civic Architecture in Sri Lanka"');
    expect(serialized).toContain('topics: ["systems/governance", "education"]');
  });

  it('generates Keystatic configuration mapped across all publications', () => {
    const configCode = generateKeystaticConfigForPublications(samplePublications);
    expect(configCode).toContain("import { config, fields, collection } from '@keystatic/core'");
    expect(configCode).toContain("'intuitui': collection({");
    expect(configCode).toContain("'edlove': collection({");
    expect(configCode).toContain("label: 'Intuitui Labs Articles'");
    expect(configCode).toContain("label: 'EdLove Foundation Articles'");
  });

  it('generates turnkey Sveltia CMS configuration and single-page application', () => {
    const yamlConfig = generateSveltiaCmsConfig(samplePublications, 'c:/projects');
    expect(yamlConfig).toContain('backend:');
    expect(yamlConfig).toContain('local_backend: true');
    expect(yamlConfig).toContain('name: "intuitui"');
    expect(yamlConfig).toContain('name: "edlove"');
    expect(yamlConfig).toContain('label: "Intuitui Labs"');
    expect(yamlConfig).toContain('label: "EdLove Foundation"');
    expect(yamlConfig).toContain('name: "cadence"');

    const html = generateSveltiaCmsHtml('Editorial Workspace');
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('@sveltia/cms/dist/sveltia-cms.js');
    expect(html).toContain('Editorial Workspace');
  });

  it('exposes Model Context Protocol (MCP) tool schemas and executes calls', async () => {
    const tools = getMcpToolDefinitions();
    const toolNames = tools.map((t) => t.name);
    expect(toolNames).toContain('editorial_ingest_notes');
    expect(toolNames).toContain('editorial_validate');
    expect(toolNames).toContain('editorial_review');
    expect(toolNames).toContain('editorial_route_and_save');

    // 1. Ingest tool execution
    const ingestResult = await executeMcpToolCall('editorial_ingest_notes', {
      notes: '- Observed 20 classrooms\n- Need modular curriculum\nSri Lanka Education 2026',
      pub: 'edlove',
    });
    expect(ingestResult.success).toBe(true);
    expect(ingestResult.topics).toContain('education');

    // 2. Validate tool execution
    const validResult = await executeMcpToolCall('editorial_validate', {
      content: '---\ntitle: "Test Doc"\npublishDate: "2026-10-25"\n---\nHello world',
    });
    expect(validResult.valid).toBe(true);

    // 3. Review tool execution
    const reviewResult = await executeMcpToolCall('editorial_review', {
      title: 'Decoupled Systems Dispatch',
      body: 'Full body content here.',
    });
    expect(reviewResult.success).toBe(true);
    expect(reviewResult.review.structuredData['@type']).toBe('WebPage');
  });
});
