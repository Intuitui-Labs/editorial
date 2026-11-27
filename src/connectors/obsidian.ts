import fs from 'node:fs';
import path from 'node:path';
import { parseEditorialDocument } from '../validator.js';
import type { PublicationProfile } from '../studio.js';
import type { IIngestionSource, IngestionResult } from '../ingestion.js';

export interface NormalizedObsidianArticle {
  frontmatter: Record<string, any>;
  body: string;
  sourceWikilinks: string[];
  sourceTags: string[];
  filePath?: string;
}

export interface ObsidianVaultAnalysis {
  articles: NormalizedObsidianArticle[];
  linkGraph: Record<string, string[]>;
  orphanNotes: string[];
}

/**
 * Resolves Obsidian transclusions (![[TargetNote]] or ![[TargetNote#Heading]])
 * with strict cyclic recursion prevention and depth bounds.
 */
export function resolveVaultTransclusions(
  rawMarkdown: string,
  vaultDir: string,
  visitedNotes: Set<string> = new Set(),
  depth: number = 0,
): string {
  // Guard 1: Hard recursion depth ceiling to protect call stack
  if (depth > 5) {
    return '> [!WARNING]\n> Transclusion depth limit exceeded (> 5 levels).\n';
  }

  // Regex matching ![[NoteName]] or ![[NoteName#Heading]]
  const transclusionRegex = /!\[\[([^\]|#]+)(?:#([^\]|]+))?(?:\|([^\]]+))?\]\]/g;

  return rawMarkdown.replace(transclusionRegex, (fullMatch, noteName, section, _alias) => {
    const cleanNoteName = noteName.trim();
    const normalizedKey = cleanNoteName.toLowerCase();

    // Guard 2: Cycle detection
    if (visitedNotes.has(normalizedKey)) {
      return `> [!CAUTION]\n> Circular transclusion detected and blocked: \`[[${cleanNoteName}]]\`\n`;
    }

    // Try finding the note in vault
    const possiblePaths = [
      path.join(vaultDir, `${cleanNoteName}.md`),
      path.join(vaultDir, cleanNoteName),
    ];

    let foundPath: string | null = null;
    for (const p of possiblePaths) {
      if (fs.existsSync(p) && fs.statSync(p).isFile()) {
        foundPath = p;
        break;
      }
    }

    // If not found at root, do a quick scan if needed
    if (!foundPath && fs.existsSync(vaultDir)) {
      try {
        const files = fs.readdirSync(vaultDir, { recursive: true });
        for (const f of files) {
          const str = String(f);
          if (str.endsWith(`${cleanNoteName}.md`) || str === cleanNoteName) {
            const p = path.join(vaultDir, str);
            if (fs.existsSync(p) && fs.statSync(p).isFile()) {
              foundPath = p;
              break;
            }
          }
        }
      } catch {
        // Fallback
      }
    }

    if (!foundPath) {
      return `> [!NOTE]\n> Transclusion target not found: \`[[${cleanNoteName}]]\`\n`;
    }

    const noteContent = fs.readFileSync(foundPath, 'utf8');
    // Strip YAML frontmatter from transcluded note
    const bodyOnly = noteContent.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');

    // Track recursion visited set
    const nextVisited = new Set(visitedNotes);
    nextVisited.add(normalizedKey);

    return resolveVaultTransclusions(bodyOnly.trim(), vaultDir, nextVisited, depth + 1);
  });
}

/**
 * Obsidian Vault Connector:
 * Ingests and normalizes local Obsidian markdown files into canonical editorial documents.
 * Extracts wikilinks, normalizes Obsidian tags (#topic/subtopic) into standard arrays,
 * and ensures frontmatter conforms to Standard Schema v1 contracts.
 */
export function normalizeObsidianDocument(
  rawMarkdown: string,
  defaultPub?: PublicationProfile,
  options: { vaultDir?: string; filePath?: string } = {},
): NormalizedObsidianArticle {
  let content = rawMarkdown;

  // Resolve transclusions if vaultDir is supplied
  if (options.vaultDir) {
    const rootName = options.filePath ? path.basename(options.filePath, '.md').toLowerCase() : 'root';
    content = resolveVaultTransclusions(content, options.vaultDir, new Set([rootName]));
  }

  // Use flexible validator for Obsidian notes which may be in-progress drafts without publishDate
  const doc = parseEditorialDocument<Record<string, any>>(content, {
    validator: (raw: unknown) => {
      const data = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, any>;
      return {
        ...data,
        publishDate: data.publishDate || new Date().toISOString().split('T')[0],
      };
    },
  });

  // Extract Obsidian Wikilinks: [[Target]] or [[Target|Alias]]
  const wikilinkRegex = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;
  const sourceWikilinks: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = wikilinkRegex.exec(doc.body)) !== null) {
    sourceWikilinks.push(match[1].trim());
  }

  // Convert wikilinks to clean standard markdown links for web consumption
  const cleanBody = doc.body.replace(wikilinkRegex, (_full, target, alias) => {
    const text = alias || target;
    return `[${text}](/${target.toLowerCase().replace(/[^a-z0-9]+/g, '-')})`;
  });

  // Extract inline hashtags (e.g. #systems/resilience, #education)
  const hashtagRegex = /(?:^|\s)#([a-zA-Z0-9_\-/]+)/g;
  const inlineTags: string[] = [];
  while ((match = hashtagRegex.exec(cleanBody)) !== null) {
    inlineTags.push(match[1].toLowerCase());
  }

  const existingTopics = Array.isArray(doc.frontmatter.topics)
    ? doc.frontmatter.topics
    : (Array.isArray(doc.frontmatter.tags) ? doc.frontmatter.tags : []);

  const combinedTopics = Array.from(new Set([...existingTopics, ...inlineTags]));

  const normalizedFm: Record<string, any> = {
    ...doc.frontmatter,
    title: doc.frontmatter.title || 'Untitled Obsidian Dispatch',
    author: doc.frontmatter.author || defaultPub?.defaultAuthor || 'Editorial Desk',
    publication: doc.frontmatter.publication || defaultPub?.id || 'editorial',
    cadence: doc.frontmatter.cadence || defaultPub?.defaultCadence || 'living-document',
    language: doc.frontmatter.language || defaultPub?.defaultLanguage || 'en',
    topics: combinedTopics.length > 0 ? combinedTopics : ['editorial'],
    license: doc.frontmatter.license || defaultPub?.defaultLicense || 'CC BY-SA 4.0',
  };

  return {
    frontmatter: normalizedFm,
    body: cleanBody.trim(),
    sourceWikilinks,
    sourceTags: inlineTags,
    filePath: options.filePath,
  };
}

/**
 * Crawls an entire Obsidian vault directory, normalizing articles, building the link graph,
 * and identifying orphan notes.
 */
export function crawlObsidianVault(
  vaultDir: string,
  defaultPub?: PublicationProfile,
): ObsidianVaultAnalysis {
  const fullVaultDir = path.resolve(vaultDir);
  if (!fs.existsSync(fullVaultDir)) {
    throw new Error(`Obsidian vault directory not found: ${vaultDir}`);
  }

  const articles: NormalizedObsidianArticle[] = [];
  const linkGraph: Record<string, string[]> = {};
  const inboundCount: Record<string, number> = {};

  const entries = fs.readdirSync(fullVaultDir, { recursive: true });
  for (const entry of entries) {
    const relPath = String(entry);
    if (!relPath.endsWith('.md')) continue;

    const filePath = path.join(fullVaultDir, relPath);
    if (!fs.statSync(filePath).isFile()) continue;

    const raw = fs.readFileSync(filePath, 'utf8');
    const normalized = normalizeObsidianDocument(raw, defaultPub, { vaultDir: fullVaultDir, filePath });
    articles.push(normalized);

    const noteSlug = path.basename(relPath, '.md').toLowerCase();
    linkGraph[noteSlug] = normalized.sourceWikilinks.map((l) => l.toLowerCase());

    if (!inboundCount[noteSlug]) inboundCount[noteSlug] = 0;
    for (const link of normalized.sourceWikilinks) {
      const targetSlug = link.toLowerCase();
      inboundCount[targetSlug] = (inboundCount[targetSlug] || 0) + 1;
    }
  }

  const orphanNotes: string[] = [];
  for (const [slug, count] of Object.entries(inboundCount)) {
    if (count === 0 && linkGraph[slug]) {
      orphanNotes.push(slug);
    }
  }

  return {
    articles,
    linkGraph,
    orphanNotes,
  };
}

/**
 * Serializes normalized Obsidian article into clean frontmatter + markdown string
 */
export function serializeObsidianArticle(article: NormalizedObsidianArticle): string {
  const lines = ['---'];
  for (const [key, val] of Object.entries(article.frontmatter)) {
    if (val === undefined || val === null) continue;
    if (Array.isArray(val)) {
      lines.push(`${key}: [${val.map((v) => JSON.stringify(v)).join(', ')}]`);
    } else if (typeof val === 'object') {
      lines.push(`${key}:`);
      for (const [subK, subV] of Object.entries(val)) {
        if (Array.isArray(subV)) {
          lines.push(`  ${subK}: [${subV.map((v) => JSON.stringify(v)).join(', ')}]`);
        } else {
          lines.push(`  ${subK}: ${JSON.stringify(subV)}`);
        }
      }
    } else {
      lines.push(`${key}: ${JSON.stringify(val)}`);
    }
  }
  lines.push('---');
  lines.push('');
  lines.push(article.body);
  return lines.join('\n');
}

/**
 * Obsidian Ingestion Source Adapter for IngestionPipeline
 */
export class ObsidianIngestionSource implements IIngestionSource<{ content: string; filePath?: string; vaultDir?: string }> {
  readonly id = 'obsidian';
  readonly name = 'Obsidian Vault Connector';

  canIngest(input: unknown): input is { content: string; filePath?: string; vaultDir?: string } {
    return typeof input === 'object' && input !== null && 'content' in input && typeof (input as any).content === 'string';
  }

  normalize(input: { content: string; filePath?: string; vaultDir?: string }, publication?: PublicationProfile): IngestionResult {
    const normalized = normalizeObsidianDocument(input.content, publication, {
      vaultDir: input.vaultDir,
      filePath: input.filePath,
    });

    const workId = normalized.frontmatter.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'obsidian-dispatch';

    return {
      title: normalized.frontmatter.title,
      subtitle: normalized.frontmatter.subtitle,
      workId,
      author: normalized.frontmatter.author,
      publication: publication?.id || 'editorial',
      cadence: normalized.frontmatter.cadence,
      language: normalized.frontmatter.language,
      topics: normalized.frontmatter.topics,
      publishDate: normalized.frontmatter.publishDate,
      canonicalUrl: normalized.frontmatter.canonicalUrl,
      license: normalized.frontmatter.license,
      body: normalized.body,
      metadata: {
        sourceWikilinks: normalized.sourceWikilinks,
        sourceTags: normalized.sourceTags,
        sourceFile: input.filePath,
      },
    };
  }
}
