#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import type { SupportedContentFormat } from './schema.js';
import { parseEditorialDocument } from './schema.js';
import { getGitDates, generatePageStructuredData } from './page-metadata.js';
import { DistributionController } from './distribution-controller.js';
import { createPostizAdapter } from './distribution.js';
import { startEditorialStudio, ingestRawNotes, loadPublicationProfiles } from './studio.js';
import {
  generateFrontMatterCmsConfig,
  generateKeystaticConfigForPublications,
  generateSveltiaCmsConfig,
  generateSveltiaCmsHtml,
  getMcpToolDefinitions,
  startCmsLocalServer,
  normalizeNotionDocument,
  normalizeObsidianDocument,
  crawlObsidianVault,
} from './connectors/index.js';
import { FileLockMutex, IngestionPipeline, serializeEditorialDocument } from './ingestion.js';

export interface ScaffoldOptions {
  publication?: string;
  title: string;
  slug?: string;
  author?: string;
  authorId?: string;
  language?: string;
  topics?: string[];
  contentKind?: 'original' | 'curated' | 'licensed' | 'guest' | 'translation';
  format?: SupportedContentFormat;
  outDir?: string;
}

export function scaffoldArticleDocument(options: ScaffoldOptions): { filename: string; content: string } {
  const slug = options.slug || options.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const author = options.author || 'Editorial Desk';
  const authorId = options.authorId || author.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const pub = options.publication || 'default';
  const lang = options.language || 'en';
  const topics = options.topics && options.topics.length > 0 ? options.topics : ['education', 'publishing'];
  const kind = options.contentKind || 'original';
  const format = options.format || 'markdown';
  const dateStr = new Date().toISOString().split('T')[0];

  if (format === 'json') {
    const jsonPayload = {
      title: options.title,
      subtitle: 'Enter summary here.',
      workId: slug,
      contentKind: kind,
      authorId,
      author,
      language: lang,
      topics,
      publishDate: dateStr,
      readingTime: 4,
      license: 'CC BY-SA 4.0',
      draft: true,
      distribution: {
        channels: ['rss', 'linkedin', 'postiz'],
        excerptOnly: ['linkedin', 'meta'],
        utmCampaign: `${slug}-launch`,
      },
      body: `# ${options.title}\n\nWrite article content here...`,
    };
    return {
      filename: `${slug}.json`,
      content: JSON.stringify(jsonPayload, null, 2) + '\n',
    };
  }

  if (format === 'text') {
    const textContent = [
      options.title,
      `WorkId: ${slug}`,
      `Author: ${author}`,
      `Language: ${lang}`,
      `Date: ${dateStr}`,
      '---',
      `Summary: Enter summary here.`,
      '',
      'Write plain text article content here...',
      '',
    ].join('\n');
    return {
      filename: `${slug}.txt`,
      content: textContent,
    };
  }

  const ext = format === 'mdx' ? 'mdx' : 'md';
  const frontmatter = [
    '---',
    `title: "${options.title}"`,
    `subtitle: "Enter summary here."`,
    `workId: "${slug}"`,
    `contentKind: "${kind}"`,
    `authorId: "${authorId}"`,
    `author: "${author}"`,
    `language: "${lang}"`,
    `topics: [${topics.join(', ')}]`,
    `publishDate: ${dateStr}`,
    `readingTime: 4`,
    `license: "CC BY-SA 4.0"`,
    `draft: true`,
    'distribution:',
    '  channels: [rss, linkedin, postiz]',
    '  excerptOnly: [linkedin, meta]',
    `  utmCampaign: "${slug}-launch"`,
    '---',
    '',
    `# ${options.title}`,
    '',
    'Write article content here...',
    '',
  ].join('\n');

  return {
    filename: `${slug}.${ext}`,
    content: frontmatter,
  };
}

export function reviewArticleFile(filePath: string): {
  title: string;
  author: string;
  workId: string;
  gitDates: { published: string; modified: string };
  structuredData: Record<string, any>;
  channels: Record<string, { text: string; charCount: number; maxChars?: number }>;
} {
  const fullPath = path.resolve(filePath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`File not found: ${filePath}`);
  }

  const raw = fs.readFileSync(fullPath, 'utf8');
  const doc = parseEditorialDocument(raw);
  const gitDates = getGitDates(filePath, path.dirname(fullPath));

  const canonicalUrl = doc.frontmatter.canonicalUrl || `https://example.com/journal/${doc.frontmatter.workId}`;
  const structuredData = generatePageStructuredData({
    title: doc.frontmatter.title,
    description: doc.frontmatter.subtitle || doc.body.slice(0, 160).replace(/\n+/g, ' '),
    canonicalUrl,
    originPublication: 'editorial',
    author: doc.frontmatter.author,
    license: doc.frontmatter.license,
    datePublished: gitDates.published,
    dateModified: gitDates.modified,
    keywords: doc.frontmatter.topics,
  });

  const controller = new DistributionController({
    article: {
      title: doc.frontmatter.title,
      summary: doc.frontmatter.subtitle || doc.body.slice(0, 200).replace(/\n+/g, ' '),
      url: canonicalUrl,
      topics: doc.frontmatter.topics,
    },
    utmCampaign: doc.frontmatter.distribution?.utmCampaign || doc.frontmatter.workId,
  });

  const channels: Record<string, { text: string; charCount: number; maxChars?: number }> = {};
  for (const ch of ['linkedin', 'postiz', 'meta'] as const) {
    controller.setChannel(ch);
    const state = controller.getState();
    channels[ch] = {
      text: state.postText,
      charCount: state.charCount,
      maxChars: state.maxChars,
    };
  }

  return {
    title: doc.frontmatter.title,
    author: doc.frontmatter.author,
    workId: doc.frontmatter.workId,
    gitDates,
    structuredData,
    channels,
  };
}

export function getKeystaticTemplate(): string {
  return `import { config, fields, collection } from '@keystatic/core';

export default config({
  storage: {
    kind: 'local',
  },
  collections: {
    posts: collection({
      label: 'Editorial Posts',
      slugField: 'title',
      path: 'src/content/journal/*',
      entryLayout: 'content',
      format: { contentField: 'content' },
      schema: {
        title: fields.slug({ name: { label: 'Title' } }),
        subtitle: fields.text({ label: 'Subtitle / Excerpt', multiline: true }),
        author: fields.text({ label: 'Author', defaultValue: 'Editorial Desk' }),
        publishDate: fields.date({ label: 'Publish Date', defaultValue: { kind: 'today' } }),
        topics: fields.array(fields.text({ label: 'Topic' }), { label: 'Topics', itemLabel: props => props.value }),
        heroImage: fields.text({ label: 'Hero Image URL' }),
        canonicalUrl: fields.url({ label: 'Canonical URL' }),
        license: fields.text({ label: 'License', defaultValue: 'CC BY-SA 4.0' }),
        distribution: fields.object({
          channels: fields.multiselect({
            label: 'Distribution Channels',
            options: [
              { label: 'LinkedIn', value: 'linkedin' },
              { label: 'Postiz (X/Meta/Threads)', value: 'postiz' },
              { label: 'RSS Feed', value: 'rss' },
            ],
            defaultValue: ['rss', 'linkedin', 'postiz'],
          }),
          utmCampaign: fields.text({ label: 'UTM Campaign' }),
        }),
        content: fields.markdoc({ label: 'Content' }),
      },
    }),
  },
});
`;
}

if (process.argv[1]?.match(/editorial(\.js)?$|cli\.(js|ts)$/)) {
  const args = process.argv.slice(2);
  const command = args[0];

  if (command === '--help' || command === '-h' || args.includes('--help') || args.includes('-h')) {
    console.log('Commands:');
    console.log('  npx @intuitui-labs/editorial cms [serve|dev] [--port 4242]');
    console.log('  npx @intuitui-labs/editorial ingest notion --file <path.json> [--pub <pub>]');
    console.log('  npx @intuitui-labs/editorial ingest obsidian --file <path.md> [--vault <dir>]');
    console.log('  npx @intuitui-labs/editorial ingest --pub <pub> --notes "..." [--title "..."]');
    console.log('  npx @intuitui-labs/editorial vault crawl --vault <dir>');
    console.log('  npx @intuitui-labs/editorial connector frontmatter-cms [--out frontmatter.json]');
    console.log('  npx @intuitui-labs/editorial connector keystatic [--out keystatic.config.ts]');
    console.log('  npx @intuitui-labs/editorial connector sveltia [--out admin]');
    console.log('  npx @intuitui-labs/editorial connector mcp');
    console.log('  npx @intuitui-labs/editorial studio [--port 4200]');
    console.log('  npx @intuitui-labs/editorial new --title "Article Title" [--format md|txt|json]');
    console.log('  npx @intuitui-labs/editorial review <path/to/article.md>');
    process.exit(0);
  }

  if (command === 'cms') {
    const sub = args[1] || 'serve';
    const portIndex = args.indexOf('--port');
    const port = portIndex !== -1 ? parseInt(args[portIndex + 1], 10) : 4242;

    try {
      const cmsInstance = await startCmsLocalServer({ port });
      const { profiles } = loadPublicationProfiles({});
      console.log('\n======================================================');
      console.log('   @intuitui-labs/editorial - Sovereign CMS Daemon');
      console.log('======================================================');
      console.log(`  Local File-Editing CMS: ${cmsInstance.url}`);
      console.log(`  Local Backend API:      ${cmsInstance.url}/api/v1`);
      console.log(`  Active Publications:    ${profiles.map((p) => p.name).join(', ')}`);
      console.log('  Edit articles visually in any browser without Git tokens.');
      console.log('  Press Ctrl+C to terminate.\n');
    } catch (err: any) {
      console.error(`Failed to launch Sovereign CMS: ${err?.message}`);
      process.exit(1);
    }
  } else if (command === 'vault') {
    const sub = args[1];
    if (sub === 'crawl') {
      const vaultIndex = args.indexOf('--vault');
      const vaultDir = vaultIndex !== -1 ? args[vaultIndex + 1] : process.cwd();
      try {
        const { profiles } = loadPublicationProfiles({});
        const analysis = crawlObsidianVault(vaultDir, profiles[0]);
        console.log('\n======================================================');
        console.log('   @intuitui-labs/editorial - Obsidian Vault Analysis');
        console.log('======================================================');
        console.log(`  Vault Directory:  ${path.resolve(vaultDir)}`);
        console.log(`  Articles Found:   ${analysis.articles.length}`);
        console.log(`  Orphan Notes:     ${analysis.orphanNotes.length} (${analysis.orphanNotes.join(', ') || 'none'})`);
        console.log('======================================================\n');
      } catch (err: any) {
        console.error(`Vault crawl failed: ${err?.message}`);
        process.exit(1);
      }
    }
  } else if (command === 'connector') {
    const sub = args[1];
    const { profiles } = loadPublicationProfiles({});

    if (sub === 'frontmatter-cms') {
      const outIndex = args.indexOf('--out');
      const targetFile = outIndex !== -1 ? args[outIndex + 1] : 'frontmatter.json';
      const configObj = generateFrontMatterCmsConfig(profiles, process.cwd());
      fs.writeFileSync(targetFile, JSON.stringify(configObj, null, 2), 'utf8');
      console.log('\n======================================================');
      console.log('   @intuitui-labs/editorial - Front Matter CMS Preset');
      console.log('======================================================');
      console.log(`  Generated Front Matter CMS config: ${targetFile}`);
      console.log('  Writers can now open VS Code / Cursor and edit visually via Front Matter CMS extension.\n');
    } else if (sub === 'keystatic') {
      const outIndex = args.indexOf('--out');
      const targetFile = outIndex !== -1 ? args[outIndex + 1] : 'keystatic.config.ts';
      const configStr = generateKeystaticConfigForPublications(profiles);
      fs.writeFileSync(targetFile, configStr, 'utf8');
      console.log(`Successfully generated Keystatic multi-publication config: ${targetFile}`);
    } else if (sub === 'sveltia') {
      const outIndex = args.indexOf('--out');
      const targetDir = outIndex !== -1 ? args[outIndex + 1] : 'admin';
      const configStr = generateSveltiaCmsConfig(profiles, process.cwd());
      const htmlStr = generateSveltiaCmsHtml('Editorial Studio');
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      fs.writeFileSync(path.join(targetDir, 'config.yml'), configStr, 'utf8');
      fs.writeFileSync(path.join(targetDir, 'index.html'), htmlStr, 'utf8');
      console.log('\n======================================================');
      console.log('   @intuitui-labs/editorial - Sveltia CMS Preset');
      console.log('======================================================');
      console.log(`  Generated Sveltia CMS in directory: ${targetDir}/`);
      console.log(`  - Config: ${path.join(targetDir, 'config.yml')}`);
      console.log(`  - Single-Page App: ${path.join(targetDir, 'index.html')}`);
      console.log('  Serve this directory with any static server to edit visually.\n');
    } else if (sub === 'mcp') {
      const tools = getMcpToolDefinitions();
      console.log(JSON.stringify(tools, null, 2));
    } else {
      console.log('Available connectors:');
      console.log('  npx @intuitui-labs/editorial connector frontmatter-cms [--out frontmatter.json]');
      console.log('  npx @intuitui-labs/editorial connector sveltia [--out admin]');
      console.log('  npx @intuitui-labs/editorial connector keystatic [--out keystatic.config.ts]');
      console.log('  npx @intuitui-labs/editorial connector mcp');
    }
  } else if (command === 'studio') {
    const portIndex = args.indexOf('--port');
    const port = portIndex !== -1 ? parseInt(args[portIndex + 1], 10) : 4200;
    try {
      const instance = await startEditorialStudio({ port });
      console.log('\n======================================================');
      console.log('   @intuitui-labs/editorial - Sovereign Studio');
      console.log('======================================================');
      console.log(`  Studio running at: ${instance.url}`);
      console.log('  Manage, write, and syndicate across all publications.\n');
    } catch (err: any) {
      console.error(`Failed to launch Editorial Studio: ${err?.message}`);
      process.exit(1);
    }
  } else if (command === 'ingest') {
    const sub = args[1];

    if (sub === 'notion') {
      const fileIndex = args.indexOf('--file');
      const pubIndex = args.indexOf('--pub');
      const outIndex = args.indexOf('--out');

      if (fileIndex === -1 || !fs.existsSync(args[fileIndex + 1])) {
        console.error('Usage: npx @intuitui-labs/editorial ingest notion --file <payload.json> [--pub <pub>]');
        process.exit(1);
      }

      const { profiles } = loadPublicationProfiles({});
      const pubId = pubIndex !== -1 ? args[pubIndex + 1] : 'intuitui';
      const pub = profiles.find((p) => p.id === pubId) || profiles[0];

      const rawJson = JSON.parse(fs.readFileSync(args[fileIndex + 1], 'utf8'));
      const normalized = normalizeNotionDocument(rawJson, pub);

      const targetDir = outIndex !== -1 ? args[outIndex + 1] : pub.contentDir;
      const targetPath = path.join(path.resolve(targetDir), `${normalized.workId}.md`);
      const serialized = serializeEditorialDocument(normalized);

      const mutex = new FileLockMutex();
      await mutex.writeAtomic(targetPath, serialized);

      console.log(`\n📄 Ingested Notion Document:`);
      console.log(`   Title: ${normalized.title}`);
      console.log(`   Author: ${normalized.author}`);
      console.log(`   Saved: ${targetPath}\n`);
    } else if (sub === 'obsidian') {
      const fileIndex = args.indexOf('--file');
      const vaultIndex = args.indexOf('--vault');
      const pubIndex = args.indexOf('--pub');
      const outIndex = args.indexOf('--out');

      if (fileIndex === -1 || !fs.existsSync(args[fileIndex + 1])) {
        console.error('Usage: npx @intuitui-labs/editorial ingest obsidian --file <note.md> [--vault <dir>] [--pub <pub>]');
        process.exit(1);
      }

      const { profiles } = loadPublicationProfiles({});
      const pubId = pubIndex !== -1 ? args[pubIndex + 1] : 'intuitui';
      const pub = profiles.find((p) => p.id === pubId) || profiles[0];

      const rawMd = fs.readFileSync(args[fileIndex + 1], 'utf8');
      const vaultDir = vaultIndex !== -1 ? args[vaultIndex + 1] : path.dirname(args[fileIndex + 1]);
      const normalized = normalizeObsidianDocument(rawMd, pub, { vaultDir, filePath: args[fileIndex + 1] });

      const targetDir = outIndex !== -1 ? args[outIndex + 1] : pub.contentDir;
      const slug = normalized.frontmatter.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'obsidian-dispatch';
      const targetPath = path.join(path.resolve(targetDir), `${slug}.md`);

      const serialized = serializeEditorialDocument({
        title: normalized.frontmatter.title,
        subtitle: normalized.frontmatter.subtitle,
        workId: slug,
        author: normalized.frontmatter.author,
        publication: pub.id,
        cadence: normalized.frontmatter.cadence,
        language: normalized.frontmatter.language,
        topics: normalized.frontmatter.topics,
        publishDate: normalized.frontmatter.publishDate,
        license: normalized.frontmatter.license,
        body: normalized.body,
      });

      const mutex = new FileLockMutex();
      await mutex.writeAtomic(targetPath, serialized);

      console.log(`\n💎 Ingested Obsidian Note:`);
      console.log(`   Title:     ${normalized.frontmatter.title}`);
      console.log(`   Wikilinks: ${normalized.sourceWikilinks.join(', ') || 'none'}`);
      console.log(`   Saved:     ${targetPath}\n`);
    } else {
      // Legacy raw notes ingestion
      const pubIndex = args.indexOf('--pub');
      const titleIndex = args.indexOf('--title');
      const notesIndex = args.indexOf('--notes');
      const fileIndex = args.indexOf('--file');
      const outIndex = args.indexOf('--out');

      let rawNotes = notesIndex !== -1 ? args[notesIndex + 1] : '';
      if (fileIndex !== -1 && fs.existsSync(args[fileIndex + 1])) {
        rawNotes = fs.readFileSync(args[fileIndex + 1], 'utf8');
      }
      const pubId = pubIndex !== -1 ? args[pubIndex + 1] : 'intuitui';
      const explicitTitle = titleIndex !== -1 ? args[titleIndex + 1] : undefined;

      const { profiles } = loadPublicationProfiles({});
      const pub = profiles.find((p) => p.id === pubId) || profiles[0];

      const ingested = ingestRawNotes(rawNotes, pub);
      const finalTitle = explicitTitle || ingested.title;
      const slug = finalTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const filename = `${slug || 'article'}.md`;
      const targetDir = outIndex !== -1 ? args[outIndex + 1] : (pub?.contentDir || process.cwd());
      const fullPath = path.join(path.resolve(targetDir), filename);

      const content = `---
title: ${JSON.stringify(finalTitle)}
subtitle: ${JSON.stringify(ingested.subtitle)}
author: ${JSON.stringify(pub?.defaultAuthor || 'Editorial Desk')}
publication: ${JSON.stringify(pub?.id || 'editorial')}
cadence: ${JSON.stringify(ingested.cadence)}
language: ${JSON.stringify(pub?.defaultLanguage || 'en')}
topics: [${ingested.topics.map((t) => JSON.stringify(t)).join(', ')}]
publishDate: ${JSON.stringify(new Date().toISOString().split('T')[0])}
license: ${JSON.stringify(pub?.defaultLicense || 'CC BY-SA 4.0')}
---

${ingested.body}
`;

      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      fs.writeFileSync(fullPath, content, 'utf8');
      console.log(`\n🤖 Successfully ingested and structured collaborative draft:`);
      console.log(`   Title:   ${finalTitle}`);
      console.log(`   Pub:     ${pub?.name} (${pub?.id})`);
      console.log(`   File:    ${fullPath}\n`);
    }
  } else if (command === 'review') {
    const filePath = args[1];
    if (!filePath) {
      console.error('Usage: npx @intuitui-labs/editorial review <path-to-article.md>');
      process.exit(1);
    }

    try {
      const review = reviewArticleFile(filePath);
      console.log('\n======================================================');
      console.log('   @intuitui-labs/editorial - Pre-Flight Review');
      console.log('======================================================');
      console.log(`Title:       ${review.title}`);
      console.log(`Author:      ${review.author}`);
      console.log(`Work ID:     ${review.workId}`);
      console.log(`Published:   ${review.gitDates.published} (from Git history)`);
      console.log(`Modified:    ${review.gitDates.modified} (from Git history)`);
      console.log(`Schema.org:  JSON-LD valid (@type: ${review.structuredData['@type']})`);
      console.log('------------------------------------------------------');
      console.log(`[LinkedIn] (${review.channels.linkedin.charCount} chars):`);
      console.log(review.channels.linkedin.text);
      console.log('------------------------------------------------------');
      console.log(`[Postiz / Social] (${review.channels.postiz.charCount} chars):`);
      console.log(review.channels.postiz.text);
      console.log('======================================================\n');
    } catch (err: any) {
      console.error(`Review failed: ${err?.message}`);
      process.exit(1);
    }
  } else if (command === 'keystatic') {
    const outIndex = args.indexOf('--out');
    const targetFile = outIndex !== -1 ? args[outIndex + 1] : 'keystatic.config.ts';
    fs.writeFileSync(targetFile, getKeystaticTemplate(), 'utf8');
    console.log(`Successfully generated Keystatic configuration: ${targetFile}`);
  } else {
    // Default to 'new' or scaffold
    const titleIndex = args.indexOf('--title');
    const title = titleIndex !== -1 ? args[titleIndex + 1] : (args[0] === 'new' ? args[1] : args[0]);

    if (!title || title.startsWith('--')) {
      console.log('Commands:');
      console.log('  npx @intuitui-labs/editorial cms [serve|dev] [--port 4242]');
      console.log('  npx @intuitui-labs/editorial new --title "Article Title" [--format md|txt|json]');
      console.log('  npx @intuitui-labs/editorial review <path/to/article.md>');
      console.log('  npx @intuitui-labs/editorial keystatic [--out keystatic.config.ts]');
      process.exit(1);
    }

    const slugIndex = args.indexOf('--slug');
    const pubIndex = args.indexOf('--pub');
    const langIndex = args.indexOf('--lang');
    const formatIndex = args.indexOf('--format');
    const outIndex = args.indexOf('--out');

    const slug = slugIndex !== -1 ? args[slugIndex + 1] : undefined;
    const publication = pubIndex !== -1 ? args[pubIndex + 1] : undefined;
    const language = langIndex !== -1 ? args[langIndex + 1] : 'en';
    const format = (formatIndex !== -1 ? args[formatIndex + 1] : 'markdown') as any;
    const targetDir = outIndex !== -1 ? args[outIndex + 1] : process.cwd();

    const { filename, content } = scaffoldArticleDocument({
      title,
      slug,
      publication,
      language,
      format,
    });

    const fullPath = path.join(targetDir, filename);
    fs.writeFileSync(fullPath, content, 'utf8');
    console.log(`Successfully scaffolded editorial document: ${fullPath}`);
  }
}
