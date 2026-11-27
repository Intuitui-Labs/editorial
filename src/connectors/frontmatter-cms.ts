import path from 'node:path';
import type { PublicationProfile } from '../studio.js';

export interface FrontMatterCmsField {
  title: string;
  name: string;
  type: string;
  required?: boolean;
  options?: string[];
  default?: any;
  singleSelect?: boolean;
  fields?: FrontMatterCmsField[];
}

export interface FrontMatterCmsContentType {
  name: string;
  pageBundle?: boolean;
  fields: FrontMatterCmsField[];
}

export interface FrontMatterCmsFolder {
  title: string;
  path: string;
}

export interface FrontMatterCmsConfig {
  $schema: string;
  'frontMatter.content.pageFolders': FrontMatterCmsFolder[];
  'frontMatter.taxonomy.contentTypes': FrontMatterCmsContentType[];
}

/**
 * Generates turnkey frontmatter.json configuration for the Front Matter CMS VS Code & Cursor extension.
 * This allows writers to edit articles with visual sidebars, dropdowns, and date pickers directly inside their IDE.
 */
export function generateFrontMatterCmsConfig(
  publications: PublicationProfile[],
  workspaceRoot: string = process.cwd(),
): FrontMatterCmsConfig {
  const folders: FrontMatterCmsFolder[] = publications.map((pub) => {
    // Relative path from workspace root
    let relPath = path.relative(workspaceRoot, pub.contentDir).replace(/\\/g, '/');
    if (!relPath.startsWith('.')) {
      relPath = `./${relPath}`;
    }
    return {
      title: pub.name,
      path: relPath,
    };
  });

  const pubOptions = publications.map((p) => p.id);
  const authorOptions = Array.from(new Set(publications.map((p) => p.defaultAuthor)));

  const contentType: FrontMatterCmsContentType = {
    name: 'EditorialArticle',
    pageBundle: false,
    fields: [
      {
        title: 'Article Title',
        name: 'title',
        type: 'string',
        required: true,
      },
      {
        title: 'Subtitle / Excerpt',
        name: 'subtitle',
        type: 'string',
      },
      {
        title: 'Author',
        name: 'author',
        type: 'choice',
        options: authorOptions.length > 0 ? authorOptions : ['Editorial Desk'],
        default: authorOptions[0] || 'Editorial Desk',
      },
      {
        title: 'Publication',
        name: 'publication',
        type: 'choice',
        options: pubOptions.length > 0 ? pubOptions : ['intuitui', 'edlove', 'gurudevi'],
        default: pubOptions[0] || 'intuitui',
      },
      {
        title: 'Provenance Cadence',
        name: 'cadence',
        type: 'choice',
        options: ['living-document', 'perennial', 'diagnostic', 'field-report', 'archival'],
        default: 'living-document',
      },
      {
        title: 'Language',
        name: 'language',
        type: 'choice',
        options: ['en', 'si', 'ta'],
        default: 'en',
      },
      {
        title: 'Topics & Tags',
        name: 'topics',
        type: 'tags',
      },
      {
        title: 'Publish Date',
        name: 'publishDate',
        type: 'datetime',
      },
      {
        title: 'Content License',
        name: 'license',
        type: 'string',
        default: 'CC BY-SA 4.0',
      },
      {
        title: 'Canonical URL',
        name: 'canonicalUrl',
        type: 'string',
      },
      {
        title: 'Syndication Channels',
        name: 'distribution',
        type: 'fields',
        fields: [
          {
            title: 'Channels',
            name: 'channels',
            type: 'choice',
            options: ['linkedin', 'postiz', 'rss'],
            singleSelect: false,
            default: ['linkedin', 'postiz', 'rss'],
          },
          {
            title: 'UTM Campaign',
            name: 'utmCampaign',
            type: 'string',
          },
        ],
      },
    ],
  };

  return {
    $schema: 'https://frontmatter.codes/config/schema.json',
    'frontMatter.content.pageFolders': folders,
    'frontMatter.taxonomy.contentTypes': [contentType],
  };
}
