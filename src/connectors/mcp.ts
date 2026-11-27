import fs from 'node:fs';
import path from 'node:path';
import { parseEditorialDocument } from '../validator.js';
import { computeArticleReview, ingestRawNotes, loadPublicationProfiles } from '../studio.js';

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: string;
    properties: Record<string, any>;
    required?: string[];
  };
}

/**
 * Returns the native Model Context Protocol (MCP) tool schemas for AI Copilot integration.
 * Enables Cursor, Antigravity, and Claude Desktop to interact directly with @intuitui-labs/editorial.
 */
export function getMcpToolDefinitions(): McpToolDefinition[] {
  return [
    {
      name: 'editorial_ingest_notes',
      description: 'Transforms rough notes, interview quotes, or voice transcripts into structured Standard Schema frontmatter and an organized markdown article outline.',
      inputSchema: {
        type: 'object',
        properties: {
          notes: {
            type: 'string',
            description: 'The raw, unstructured notes or outline.',
          },
          pub: {
            type: 'string',
            description: 'Target publication ID (e.g. "intuitui", "edlove", "gurudevi").',
          },
        },
        required: ['notes'],
      },
    },
    {
      name: 'editorial_validate',
      description: 'Validates an editorial markdown document or frontmatter against Standard Schema v1 contracts.',
      inputSchema: {
        type: 'object',
        properties: {
          content: {
            type: 'string',
            description: 'Full markdown string with frontmatter to validate.',
          },
        },
        required: ['content'],
      },
    },
    {
      name: 'editorial_review',
      description: 'Performs pre-flight review: computes Git history dates, Schema.org JSON-LD, and generates UTM-tagged social posts for LinkedIn and Postiz/X.',
      inputSchema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          body: { type: 'string' },
          frontmatter: { type: 'object' },
          filePath: { type: 'string', description: 'Optional path on disk to compute true git commit dates.' },
        },
        required: ['title', 'body'],
      },
    },
    {
      name: 'editorial_route_and_save',
      description: 'Routes a finished article to the target publication directory and atomically saves it as a clean .md file.',
      inputSchema: {
        type: 'object',
        properties: {
          pub: { type: 'string', description: 'Publication ID (e.g. "intuitui", "edlove", "gurudevi")' },
          title: { type: 'string' },
          filename: { type: 'string' },
          frontmatter: { type: 'object' },
          body: { type: 'string' },
        },
        required: ['pub', 'title', 'body'],
      },
    },
  ];
}

/**
 * Executes an MCP tool call programmatically.
 */
export async function executeMcpToolCall(
  toolName: string,
  args: Record<string, any>,
  rootDir: string = process.cwd(),
): Promise<any> {
  const { profiles } = loadPublicationProfiles({ rootDir });

  if (toolName === 'editorial_ingest_notes') {
    const pub = profiles.find((p) => p.id === args.pub) || profiles[0];
    const result = ingestRawNotes(args.notes, pub);
    return { success: true, ...result, publication: pub };
  }

  if (toolName === 'editorial_validate') {
    try {
      const doc = parseEditorialDocument(args.content);
      return { valid: true, frontmatter: doc.frontmatter, bodyLength: doc.body.length };
    } catch (err: any) {
      return { valid: false, error: err.message };
    }
  }

  if (toolName === 'editorial_review') {
    const review = computeArticleReview({
      title: args.title,
      frontmatter: args.frontmatter || {},
      body: args.body || '',
      filePath: args.filePath,
    });
    return { success: true, review };
  }

  if (toolName === 'editorial_route_and_save') {
    const pub = profiles.find((p) => p.id === args.pub) || profiles[0];
    if (!pub) {
      throw new Error(`Publication "${args.pub}" not found.`);
    }

    const title = args.title || 'Untitled';
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const filename = args.filename || `${slug || 'article'}.md`;
    const targetDir = path.resolve(pub.contentDir);
    const targetPath = path.join(targetDir, filename);

    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    const fm = args.frontmatter || {};
    fm.title = title;
    fm.author = fm.author || pub.defaultAuthor;
    fm.publication = pub.id;
    fm.cadence = fm.cadence || pub.defaultCadence || 'living-document';
    fm.language = fm.language || pub.defaultLanguage || 'en';
    fm.publishDate = fm.publishDate || new Date().toISOString().split('T')[0];
    fm.license = fm.license || pub.defaultLicense || 'CC BY-SA 4.0';

    const lines = ['---'];
    for (const [k, v] of Object.entries(fm)) {
      if (v === undefined || v === null) continue;
      if (Array.isArray(v)) {
        lines.push(`${k}: [${v.map((item) => JSON.stringify(item)).join(', ')}]`);
      } else {
        lines.push(`${k}: ${JSON.stringify(v)}`);
      }
    }
    lines.push('---', '', args.body || '');

    fs.writeFileSync(targetPath, lines.join('\n'), 'utf8');

    return {
      success: true,
      filename,
      savedPath: targetPath,
      publication: pub.id,
    };
  }

  throw new Error(`Unknown MCP tool: "${toolName}"`);
}
