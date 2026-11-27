import type { PublicationProfile } from '../studio.js';
import type { IngestionResult } from '../ingestion.js';

export interface NotionRichTextItem {
  type?: 'text' | 'mention' | 'equation';
  text?: { content: string; link?: { url: string } | null };
  plain_text?: string;
  annotations?: {
    bold?: boolean;
    italic?: boolean;
    strikethrough?: boolean;
    underline?: boolean;
    code?: boolean;
    color?: string;
  };
  href?: string | null;
}

export interface NotionBlock {
  id?: string;
  type: string;
  has_children?: boolean;
  children?: NotionBlock[];
  [key: string]: any;
}

/**
 * Renders an array of Notion rich text items into markdown with proper formatting
 */
export function renderNotionRichText(items?: NotionRichTextItem[]): string {
  if (!items || !Array.isArray(items) || items.length === 0) return '';

  return items
    .map((item) => {
      let text = item.plain_text || item.text?.content || '';
      if (!text) return '';

      const ann = item.annotations;
      if (ann?.code) text = `\`${text}\``;
      if (ann?.bold) text = `**${text}**`;
      if (ann?.italic) text = `*${text}*`;
      if (ann?.strikethrough) text = `~~${text}~~`;

      const linkUrl = item.href || item.text?.link?.url;
      if (linkUrl) {
        text = `[${text}](${linkUrl})`;
      }

      return text;
    })
    .join('');
}

/**
 * Converts a tree of Notion blocks into standard Markdown
 */
export function convertNotionBlocksToMarkdown(blocks: NotionBlock[], indentLevel: number = 0): string {
  if (!blocks || !Array.isArray(blocks)) return '';

  const lines: string[] = [];
  const indent = '  '.repeat(indentLevel);

  for (const block of blocks) {
    const type = block.type;
    const data = block[type] || {};

    switch (type) {
      case 'paragraph': {
        const text = renderNotionRichText(data.rich_text);
        lines.push(`${indent}${text}\n`);
        break;
      }
      case 'heading_1': {
        const text = renderNotionRichText(data.rich_text);
        lines.push(`\n# ${text}\n`);
        break;
      }
      case 'heading_2': {
        const text = renderNotionRichText(data.rich_text);
        lines.push(`\n## ${text}\n`);
        break;
      }
      case 'heading_3': {
        const text = renderNotionRichText(data.rich_text);
        lines.push(`\n### ${text}\n`);
        break;
      }
      case 'bulleted_list_item': {
        const text = renderNotionRichText(data.rich_text);
        lines.push(`${indent}- ${text}`);
        if (block.children && block.children.length > 0) {
          lines.push(convertNotionBlocksToMarkdown(block.children, indentLevel + 1));
        }
        break;
      }
      case 'numbered_list_item': {
        const text = renderNotionRichText(data.rich_text);
        lines.push(`${indent}1. ${text}`);
        if (block.children && block.children.length > 0) {
          lines.push(convertNotionBlocksToMarkdown(block.children, indentLevel + 1));
        }
        break;
      }
      case 'to_do': {
        const text = renderNotionRichText(data.rich_text);
        const checked = data.checked ? 'x' : ' ';
        lines.push(`${indent}- [${checked}] ${text}`);
        break;
      }
      case 'toggle': {
        const text = renderNotionRichText(data.rich_text);
        lines.push(`\n<details>\n<summary>${text}</summary>\n`);
        if (block.children && block.children.length > 0) {
          lines.push(convertNotionBlocksToMarkdown(block.children, indentLevel));
        }
        lines.push(`</details>\n`);
        break;
      }
      case 'quote': {
        const text = renderNotionRichText(data.rich_text);
        lines.push(`\n> ${text}\n`);
        break;
      }
      case 'callout': {
        const text = renderNotionRichText(data.rich_text);
        const icon = data.icon?.emoji ? `${data.icon.emoji} ` : '';
        lines.push(`\n> [!NOTE]\n> ${icon}${text}\n`);
        break;
      }
      case 'code': {
        const text = renderNotionRichText(data.rich_text);
        const lang = data.language || '';
        lines.push(`\n\`\`\`${lang}\n${text}\n\`\`\`\n`);
        break;
      }
      case 'divider': {
        lines.push('\n---\n');
        break;
      }
      case 'image': {
        const url = data.file?.url || data.external?.url || '';
        const caption = renderNotionRichText(data.caption) || 'Image';
        if (url) {
          lines.push(`\n![${caption}](${url})\n`);
        }
        break;
      }
      default: {
        // Fallback: render any rich_text if available
        if (data.rich_text) {
          const text = renderNotionRichText(data.rich_text);
          if (text) lines.push(`${indent}${text}\n`);
        }
        break;
      }
    }
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Extracts and maps Notion page database properties to Standard Schema editorial frontmatter
 */
export function parseNotionProperties(
  properties?: Record<string, any>,
  defaultPub?: PublicationProfile,
): {
  title: string;
  subtitle?: string;
  author: string;
  cadence: 'perennial' | 'living-document' | 'diagnostic' | 'field-report' | 'archival';
  language: string;
  topics: string[];
  publishDate: string;
  canonicalUrl?: string;
  license: string;
  metadata: Record<string, any>;
} {
  const props = properties || {};

  // Extract Title (Notion property with type 'title' or name 'Name'/'Title')
  let title = 'Untitled Notion Dispatch';
  for (const [key, val] of Object.entries(props)) {
    if (val?.type === 'title' && Array.isArray(val.title)) {
      const parsed = renderNotionRichText(val.title);
      if (parsed) {
        title = parsed;
        break;
      }
    }
    if ((key.toLowerCase() === 'name' || key.toLowerCase() === 'title') && Array.isArray(val?.title)) {
      const parsed = renderNotionRichText(val.title);
      if (parsed) {
        title = parsed;
        break;
      }
    }
  }

  // Extract Subtitle / Excerpt
  let subtitle: string | undefined;
  for (const [key, val] of Object.entries(props)) {
    if (key.toLowerCase().includes('subtitle') || key.toLowerCase().includes('excerpt') || key.toLowerCase().includes('summary')) {
      if (val?.type === 'rich_text' && Array.isArray(val.rich_text)) {
        subtitle = renderNotionRichText(val.rich_text);
      }
    }
  }

  // Extract Author
  let author = defaultPub?.defaultAuthor || 'Editorial Desk';
  for (const [key, val] of Object.entries(props)) {
    if (key.toLowerCase() === 'author' || key.toLowerCase() === 'writer') {
      if (val?.type === 'people' && Array.isArray(val.people) && val.people.length > 0) {
        author = val.people.map((p: any) => p.name || p.id).join(', ');
      } else if (val?.type === 'rich_text' && Array.isArray(val.rich_text)) {
        const text = renderNotionRichText(val.rich_text);
        if (text) author = text;
      } else if (val?.type === 'select' && val.select?.name) {
        author = val.select.name;
      }
    }
  }

  // Extract Topics / Tags
  const topics: string[] = [];
  for (const [key, val] of Object.entries(props)) {
    if (key.toLowerCase() === 'topics' || key.toLowerCase() === 'tags') {
      if (val?.type === 'multi_select' && Array.isArray(val.multi_select)) {
        for (const item of val.multi_select) {
          if (item?.name) topics.push(item.name.toLowerCase());
        }
      }
    }
  }
  if (topics.length === 0) {
    topics.push('editorial');
  }

  // Extract Cadence
  let cadence: 'perennial' | 'living-document' | 'diagnostic' | 'field-report' | 'archival' =
    defaultPub?.defaultCadence || 'living-document';
  for (const [key, val] of Object.entries(props)) {
    if (key.toLowerCase() === 'cadence') {
      const valName = val?.select?.name?.toLowerCase();
      if (valName && ['perennial', 'living-document', 'diagnostic', 'field-report', 'archival'].includes(valName)) {
        cadence = valName as any;
      }
    }
  }

  // Extract Language
  let language = defaultPub?.defaultLanguage || 'en';
  for (const [key, val] of Object.entries(props)) {
    if (key.toLowerCase() === 'language' || key.toLowerCase() === 'lang') {
      const langVal = val?.select?.name?.toLowerCase() || (val?.rich_text ? renderNotionRichText(val.rich_text) : '');
      if (langVal) language = langVal;
    }
  }

  // Extract Publish Date
  let publishDate = new Date().toISOString().split('T')[0];
  for (const [key, val] of Object.entries(props)) {
    if (key.toLowerCase().includes('date') || key.toLowerCase() === 'published') {
      if (val?.type === 'date' && val.date?.start) {
        publishDate = val.date.start.split('T')[0];
      }
    }
  }

  // Extract Canonical URL
  let canonicalUrl: string | undefined;
  for (const [key, val] of Object.entries(props)) {
    if (key.toLowerCase().includes('canonical') || key.toLowerCase() === 'url') {
      if (val?.type === 'url' && val.url) {
        canonicalUrl = val.url;
      }
    }
  }

  return {
    title,
    subtitle,
    author,
    cadence,
    language,
    topics,
    publishDate,
    canonicalUrl,
    license: defaultPub?.defaultLicense || 'CC BY-SA 4.0',
    metadata: props,
  };
}

/**
 * Ingests a complete Notion Page payload (with properties and blocks) into a normalized IngestionResult
 */
export function normalizeNotionDocument(
  pagePayload: { id?: string; properties?: Record<string, any>; blocks?: NotionBlock[] },
  defaultPub?: PublicationProfile,
): IngestionResult {
  const parsedProps = parseNotionProperties(pagePayload.properties, defaultPub);
  const body = pagePayload.blocks ? convertNotionBlocksToMarkdown(pagePayload.blocks) : '';

  const workId = parsedProps.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || (pagePayload.id ? pagePayload.id.replace(/-/g, '') : 'notion-dispatch');

  return {
    title: parsedProps.title,
    subtitle: parsedProps.subtitle,
    workId,
    author: parsedProps.author,
    publication: defaultPub?.id || 'editorial',
    cadence: parsedProps.cadence,
    language: parsedProps.language,
    topics: parsedProps.topics,
    publishDate: parsedProps.publishDate,
    canonicalUrl: parsedProps.canonicalUrl,
    license: parsedProps.license,
    body,
    metadata: {
      notionId: pagePayload.id,
      ...parsedProps.metadata,
    },
  };
}
