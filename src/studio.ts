import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { URL } from 'node:url';
import { parseEditorialDocument } from './validator.js';
import { getGitDates, generatePageStructuredData } from './page-metadata.js';
import { DistributionController } from './distribution-controller.js';

export interface PublicationProfile {
  id: string;
  name: string;
  contentDir: string;
  canonicalBaseUrl: string;
  defaultAuthor: string;
  defaultLanguage?: string;
  defaultCadence?: 'perennial' | 'living-document' | 'diagnostic' | 'field-report' | 'archival';
  defaultLicense?: string;
}

export interface EditorialStudioConfig {
  port?: number;
  host?: string;
  configFile?: string;
  publications?: PublicationProfile[];
  rootDir?: string;
}

export interface EditorialStudioInstance {
  server: http.Server;
  port: number;
  host: string;
  url: string;
  close: () => Promise<void>;
}

export interface CollaborativeDraft {
  id: string;
  pubId: string;
  title: string;
  subtitle?: string;
  author?: string;
  cadence?: string;
  language?: string;
  topics?: string[];
  body: string;
  updatedAt: string;
  source: 'human' | 'copilot';
  log: Array<{ timestamp: string; actor: 'human' | 'copilot'; action: string }>;
}

const DEFAULT_CONFIG_FILENAME = 'editorial.config.json';
let activeCollaborativeDraft: CollaborativeDraft | null = null;

export function findConfigFile(startDir: string = process.cwd()): string | null {
  let curr = path.resolve(startDir);
  while (true) {
    const candidate = path.join(curr, DEFAULT_CONFIG_FILENAME);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
    const parent = path.dirname(curr);
    if (parent === curr) break;
    curr = parent;
  }
  return null;
}

export function getDefaultPublications(rootDir: string = process.cwd()): PublicationProfile[] {
  const workspaceRoot = path.resolve(rootDir);
  const possibleIntuitui = path.join(workspaceRoot, 'intuitui-web', 'docs', 'posts');
  const possibleEdlove = path.join(workspaceRoot, 'EdLove-expo-57-gluestack-v5-rngh-v3', 'content', 'articles');
  const possibleGurudevi = path.join(workspaceRoot, 'gurudevi-attic', 'content');

  const profiles: PublicationProfile[] = [];

  profiles.push({
    id: 'intuitui',
    name: 'Intuitui Labs',
    contentDir: fs.existsSync(possibleIntuitui) ? possibleIntuitui : path.join(workspaceRoot, 'content', 'intuitui'),
    canonicalBaseUrl: 'https://intuituilabs.studio/docs/posts',
    defaultAuthor: 'Intuitui Labs Systems Team',
    defaultLanguage: 'en',
    defaultCadence: 'living-document',
    defaultLicense: 'CC BY-SA 4.0',
  });

  profiles.push({
    id: 'edlove',
    name: 'EdLove Foundation',
    contentDir: fs.existsSync(possibleEdlove) ? possibleEdlove : path.join(workspaceRoot, 'content', 'edlove'),
    canonicalBaseUrl: 'https://edlove.org/essays',
    defaultAuthor: 'EdLove Working Group',
    defaultLanguage: 'en',
    defaultCadence: 'living-document',
    defaultLicense: 'CC BY-SA 4.0',
  });

  profiles.push({
    id: 'gurudevi',
    name: 'Gurudevi Heritage',
    contentDir: fs.existsSync(possibleGurudevi) ? possibleGurudevi : path.join(workspaceRoot, 'content', 'gurudevi'),
    canonicalBaseUrl: 'https://gurudevi.org/dispatches',
    defaultAuthor: 'Gurudevi Archives',
    defaultLanguage: 'si',
    defaultCadence: 'perennial',
    defaultLicense: 'CC BY-NC 4.0',
  });

  return profiles;
}

export function loadPublicationProfiles(options: { rootDir?: string; configFile?: string }): {
  profiles: PublicationProfile[];
  configPath: string;
} {
  const rootDir = options.rootDir || process.cwd();
  const explicitOrFound = options.configFile || findConfigFile(rootDir);
  const configPath = explicitOrFound || path.join(rootDir, DEFAULT_CONFIG_FILENAME);

  if (fs.existsSync(configPath)) {
    try {
      const raw = fs.readFileSync(configPath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.publications) && parsed.publications.length > 0) {
        return { profiles: parsed.publications, configPath };
      }
    } catch {
      // Fallback
    }
  }

  const profiles = getDefaultPublications(rootDir);
  return { profiles, configPath };
}

export function savePublicationProfiles(configPath: string, profiles: PublicationProfile[]): void {
  const payload = {
    $schema: 'https://intuitui.org/schemas/editorial.config.json',
    version: '1.0',
    publications: profiles,
  };
  fs.writeFileSync(configPath, JSON.stringify(payload, null, 2), 'utf8');
}

/**
 * Intelligent Ingestion: Transforms messy notes, bullet points, or prompts into structured Standard Schema frontmatter + Markdown outline
 */
export function ingestRawNotes(rawNotes: string, publication?: PublicationProfile): {
  title: string;
  subtitle: string;
  topics: string[];
  cadence: 'perennial' | 'living-document' | 'diagnostic' | 'field-report' | 'archival';
  body: string;
} {
  const lines = rawNotes.split('\n').map((l) => l.trim()).filter(Boolean);
  
  // Extract or synthesize title
  let title = 'Untitled Editorial Dispatch';
  let firstLine = lines[0] || '';
  if (firstLine.startsWith('#')) {
    title = firstLine.replace(/^#+\s*/, '').trim();
    lines.shift();
  } else if (firstLine.length < 90 && !firstLine.includes(':')) {
    title = firstLine;
    lines.shift();
  }

  // Synthesize subtitle
  let subtitle = lines.find((l) => l.length > 20 && !l.startsWith('-') && !l.startsWith('*')) || '';
  if (!subtitle && lines.length > 0) {
    subtitle = lines[0].replace(/^[-*]\s*/, '');
  }
  if (subtitle.length > 160) {
    subtitle = subtitle.slice(0, 157) + '...';
  }

  // Detect topics from text content
  const lower = rawNotes.toLowerCase();
  const detectedTopics: string[] = [];
  const keywordMap: Record<string, string[]> = {
    education: ['education', 'schools', 'pedagogy', 'learning', 'teachers', 'students', 'edlove'],
    systems: ['systems', 'architecture', 'infrastructure', 'complexity', 'resilience', 'intuitui'],
    fieldwork: ['field', 'interviews', 'observation', 'ethnography', 'survey', 'ground truth'],
    policy: ['policy', 'reform', 'governance', 'sri lanka', 'colombo', 'civic', 'public'],
    publishing: ['editorial', 'publishing', 'markdown', 'syndication', 'provenance', 'git'],
    culture: ['culture', 'language', 'heritage', 'gurudevi', 'archives', 'history'],
  };

  for (const [topic, words] of Object.entries(keywordMap)) {
    if (words.some((w) => lower.includes(w))) {
      detectedTopics.push(topic);
    }
  }
  if (detectedTopics.length === 0) {
    detectedTopics.push('editorial', 'publishing');
  }

  // Determine cadence
  let cadence: 'perennial' | 'living-document' | 'diagnostic' | 'field-report' | 'archival' = 'living-document';
  if (lower.includes('field report') || lower.includes('on the ground') || lower.includes('dispatch')) {
    cadence = 'field-report';
  } else if (lower.includes('diagnostic') || lower.includes('empirical') || lower.includes('survey')) {
    cadence = 'diagnostic';
  } else if (lower.includes('foundational') || lower.includes('canon') || lower.includes('archive')) {
    cadence = 'perennial';
  }

  // Structure remaining notes into clean markdown sections
  const bodySections = [
    `# ${title}`,
    '',
    `> **Summary**: ${subtitle || 'A collaborative synthesis grounded in field practice.'}`,
    '',
    '## 1. Ground Realities & Core Observations',
    '',
  ];

  const bulletItems = lines.filter((l) => l.startsWith('-') || l.startsWith('*'));
  if (bulletItems.length > 0) {
    bulletItems.forEach((item) => bodySections.push(item));
  } else {
    lines.forEach((l) => bodySections.push(l, ''));
  }

  bodySections.push(
    '',
    '## 2. Structural & Practical Implications',
    '',
    'Key institutional and community dynamics observed during analysis.',
    '',
    '## 3. Strategic Recommendations & Next Steps',
    '',
    '- Establish verifiable, local-first feedback channels.',
    '- Maintain transparent provenance records across all iterations.',
    '',
  );

  return {
    title,
    subtitle,
    topics: detectedTopics,
    cadence: publication?.defaultCadence || cadence,
    body: bodySections.join('\n'),
  };
}

/**
 * Intelligent Prose Polish: Normalizes markdown syntax, removes filler, formats typography
 */
export function polishProse(body: string, options: { tone?: string } = {}): {
  polished: string;
  wordCount: number;
  readingTimeMinutes: number;
  changesSummary: string;
} {
  let polished = body;

  // Clean trailing spaces and multiple blank lines
  polished = polished.replace(/[ \t]+$/gm, '');
  polished = polished.replace(/\n{3,}/g, '\n\n');

  // Ensure quotes use proper blockquote formatting
  polished = polished.replace(/^["](.*?)["]$/gm, '> $1');

  // Normalize list bullets to '-'
  polished = polished.replace(/^[*]\s+/gm, '- ');

  // Compute metrics
  const words = polished.trim().split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const readingTimeMinutes = Math.max(1, Math.ceil(wordCount / 200));

  return {
    polished,
    wordCount,
    readingTimeMinutes,
    changesSummary: `Formatted typography, normalized lists, word count: ${wordCount} (~${readingTimeMinutes} min read).`,
  };
}

export function computeArticleReview(article: {
  title: string;
  frontmatter: Record<string, any>;
  body: string;
  filePath?: string;
  canonicalBaseUrl?: string;
}) {
  const fm = article.frontmatter || {};
  const workId = fm.workId || article.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const baseUrl = article.canonicalBaseUrl || 'https://example.com/journal';
  const canonicalUrl = fm.canonicalUrl || `${baseUrl.replace(/\/$/, '')}/${workId}`;

  let gitDates = { published: new Date().toISOString(), modified: new Date().toISOString() };
  if (article.filePath && fs.existsSync(article.filePath)) {
    gitDates = getGitDates(article.filePath, path.dirname(article.filePath));
  }

  const structuredData = generatePageStructuredData({
    title: article.title || fm.title || 'Untitled',
    description: fm.subtitle || fm.description || article.body.slice(0, 160).replace(/\n+/g, ' '),
    canonicalUrl,
    originPublication: fm.publication || 'editorial',
    author: fm.author || 'Editorial Desk',
    license: fm.license || 'CC BY-SA 4.0',
    datePublished: gitDates.published,
    dateModified: gitDates.modified,
    keywords: Array.isArray(fm.topics) ? fm.topics : (Array.isArray(fm.tags) ? fm.tags : ['publishing']),
  });

  const controller = new DistributionController({
    article: {
      title: article.title || fm.title || 'Untitled',
      summary: fm.subtitle || fm.description || article.body.slice(0, 200).replace(/\n+/g, ' '),
      url: canonicalUrl,
      topics: Array.isArray(fm.topics) ? fm.topics : (Array.isArray(fm.tags) ? fm.tags : ['editorial']),
    },
    utmCampaign: fm.distribution?.utmCampaign || fm.utmCampaign || `${workId}-launch`,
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
    title: article.title || fm.title,
    author: fm.author || 'Editorial Desk',
    workId,
    canonicalUrl,
    gitDates,
    structuredData,
    channels,
  };
}

export async function startEditorialStudio(config: EditorialStudioConfig = {}): Promise<EditorialStudioInstance> {
  const rootDir = config.rootDir || process.cwd();
  const host = config.host || '127.0.0.1';
  let port = config.port || 4200;

  const { profiles, configPath } = loadPublicationProfiles({
    rootDir,
    configFile: config.configFile,
  });

  let currentProfiles = config.publications && config.publications.length > 0 ? config.publications : profiles;

  for (const p of currentProfiles) {
    try {
      if (!fs.existsSync(p.contentDir)) {
        fs.mkdirSync(p.contentDir, { recursive: true });
      }
    } catch {
      // Ignore directory creation failures
    }
  }

  const server = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url || '/', `http://${host}:${port}`);
    const pathname = parsedUrl.pathname;

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    try {
      // API: GET /api/publications
      if (req.method === 'GET' && pathname === '/api/publications') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ publications: currentProfiles, configPath }));
        return;
      }

      // API: POST /api/publications
      if (req.method === 'POST' && pathname === '/api/publications') {
        const body = await parseJsonBody(req);
        if (Array.isArray(body.publications)) {
          currentProfiles = body.publications;
          savePublicationProfiles(configPath, currentProfiles);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true, publications: currentProfiles }));
          return;
        }
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Expected publications array' }));
        return;
      }

      // API: GET /api/draft (Collaborative Draft state)
      if (req.method === 'GET' && pathname === '/api/draft') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ draft: activeCollaborativeDraft }));
        return;
      }

      // API: POST /api/draft (Push collaborative update from Agent or Human)
      if (req.method === 'POST' && pathname === '/api/draft') {
        const payload = await parseJsonBody(req);
        const action = payload.action || 'Updated draft';
        const actor = payload.source || 'copilot';

        const existingLog = activeCollaborativeDraft?.log || [];
        activeCollaborativeDraft = {
          id: payload.id || activeCollaborativeDraft?.id || 'draft-' + Date.now(),
          pubId: payload.pubId || activeCollaborativeDraft?.pubId || currentProfiles[0]?.id || 'intuitui',
          title: payload.title || activeCollaborativeDraft?.title || 'Untitled Draft',
          subtitle: payload.subtitle ?? activeCollaborativeDraft?.subtitle,
          author: payload.author || activeCollaborativeDraft?.author,
          cadence: payload.cadence || activeCollaborativeDraft?.cadence || 'living-document',
          language: payload.language || activeCollaborativeDraft?.language || 'en',
          topics: payload.topics || activeCollaborativeDraft?.topics || [],
          body: payload.body || activeCollaborativeDraft?.body || '',
          updatedAt: new Date().toISOString(),
          source: actor,
          log: [
            ...existingLog,
            { timestamp: new Date().toISOString(), actor, action },
          ],
        };

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, draft: activeCollaborativeDraft }));
        return;
      }

      // API: POST /api/ingest (Transform rough notes into structured frontmatter + outline)
      if (req.method === 'POST' && pathname === '/api/ingest') {
        const payload = await parseJsonBody(req);
        const notes = payload.rawNotes || payload.notes || '';
        const pub = currentProfiles.find((p) => p.id === payload.pub) || currentProfiles[0];

        const ingested = ingestRawNotes(notes, pub);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          success: true,
          ...ingested,
          publication: pub,
        }));
        return;
      }

      // API: POST /api/polish (Polish prose and format typography)
      if (req.method === 'POST' && pathname === '/api/polish') {
        const payload = await parseJsonBody(req);
        const bodyText = payload.body || '';
        const result = polishProse(bodyText, { tone: payload.tone });

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, ...result }));
        return;
      }

      // API: GET /api/articles?pub=<id>
      if (req.method === 'GET' && pathname === '/api/articles') {
        const pubId = parsedUrl.searchParams.get('pub');
        const pub = currentProfiles.find((p) => p.id === pubId) || currentProfiles[0];
        if (!pub) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Publication not found' }));
          return;
        }

        const dir = path.resolve(pub.contentDir);
        if (!fs.existsSync(dir)) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ articles: [] }));
          return;
        }

        const entries = fs.readdirSync(dir, { withFileTypes: true });
        const articles = [];

        for (const entry of entries) {
          if (entry.isFile() && (entry.name.endsWith('.md') || entry.name.endsWith('.mdx'))) {
            try {
              const fullPath = path.join(dir, entry.name);
              const content = fs.readFileSync(fullPath, 'utf8');
              const doc = parseEditorialDocument(content);
              articles.push({
                filename: entry.name,
                title: doc.frontmatter.title || entry.name.replace(/\.mdx?$/, ''),
                subtitle: doc.frontmatter.subtitle || '',
                author: doc.frontmatter.author || pub.defaultAuthor,
                publishDate: doc.frontmatter.publishDate || '',
                cadence: doc.frontmatter.cadence || pub.defaultCadence || 'living-document',
                language: doc.frontmatter.language || pub.defaultLanguage || 'en',
              });
            } catch {
              articles.push({
                filename: entry.name,
                title: entry.name,
                subtitle: '',
                author: pub.defaultAuthor,
                publishDate: '',
                cadence: 'living-document',
                language: 'en',
              });
            }
          }
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ articles, publication: pub }));
        return;
      }

      // API: GET /api/article?pub=<id>&filename=<name>
      if (req.method === 'GET' && pathname === '/api/article') {
        const pubId = parsedUrl.searchParams.get('pub');
        const filename = parsedUrl.searchParams.get('filename');

        if (!filename) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'filename parameter required' }));
          return;
        }

        const pub = currentProfiles.find((p) => p.id === pubId) || currentProfiles[0];
        if (!pub) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Publication not found' }));
          return;
        }

        const baseDir = path.resolve(pub.contentDir);
        const targetPath = path.resolve(baseDir, filename);
        if (!targetPath.startsWith(baseDir) || targetPath.includes('\0')) {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Path traversal forbidden' }));
          return;
        }

        if (!fs.existsSync(targetPath)) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Article file not found' }));
          return;
        }

        const raw = fs.readFileSync(targetPath, 'utf8');
        const doc = parseEditorialDocument(raw);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          filename,
          frontmatter: doc.frontmatter,
          body: doc.body,
          raw,
          publication: pub,
        }));
        return;
      }

      // API: POST /api/article (Save Article)
      if (req.method === 'POST' && pathname === '/api/article') {
        const payload = await parseJsonBody(req);
        const pubId = payload.pub;
        let filename = (payload.filename || '').trim();

        const pub = currentProfiles.find((p) => p.id === pubId) || currentProfiles[0];
        if (!pub) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Publication not found' }));
          return;
        }

        if (!filename) {
          const title = payload.title || payload.frontmatter?.title || 'untitled';
          const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
          filename = `${slug || 'article'}.md`;
        }

        if (!filename.endsWith('.md') && !filename.endsWith('.mdx')) {
          filename += '.md';
        }

        const baseDir = path.resolve(pub.contentDir);
        const targetPath = path.resolve(baseDir, filename);
        if (!targetPath.startsWith(baseDir) || targetPath.includes('\0') || filename.includes('..') || path.isAbsolute(filename)) {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Path traversal forbidden' }));
          return;
        }

        const fm = payload.frontmatter || {};
        fm.title = payload.title || fm.title || 'Untitled';
        fm.workId = fm.workId || filename.replace(/\.mdx?$/, '');
        fm.author = fm.author || pub.defaultAuthor;
        fm.publication = pub.id;
        fm.language = fm.language || pub.defaultLanguage || 'en';
        fm.cadence = fm.cadence || pub.defaultCadence || 'living-document';
        fm.publishDate = fm.publishDate || new Date().toISOString().split('T')[0];
        fm.license = fm.license || pub.defaultLicense || 'CC BY-SA 4.0';

        const lines = ['---'];
        for (const [key, val] of Object.entries(fm)) {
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
        lines.push(payload.body || '');

        const fileContent = lines.join('\n');

        if (!fs.existsSync(baseDir)) {
          fs.mkdirSync(baseDir, { recursive: true });
        }

        fs.writeFileSync(targetPath, fileContent, 'utf8');

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          success: true,
          filename,
          path: targetPath,
          publication: pub.id,
        }));
        return;
      }

      // API: POST /api/review
      if (req.method === 'POST' && pathname === '/api/review') {
        const payload = await parseJsonBody(req);
        const review = computeArticleReview({
          title: payload.title,
          frontmatter: payload.frontmatter || {},
          body: payload.body || '',
          canonicalBaseUrl: payload.canonicalBaseUrl,
        });

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(review));
        return;
      }

      // Serve Single Page Application at /
      if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(getStudioAppHtml());
        return;
      }

      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Endpoint not found' }));
    } catch (err: any) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err?.message || 'Internal server error' }));
    }
  });

  return new Promise((resolve, reject) => {
    function tryListen(p: number) {
      server.once('error', (err: any) => {
        if (err.code === 'EADDRINUSE') {
          tryListen(p + 1);
        } else {
          reject(err);
        }
      });

      server.listen(p, host, () => {
        port = p;
        const url = `http://${host}:${port}`;
        resolve({
          server,
          port,
          host,
          url,
          close: () => new Promise<void>((resClose) => server.close(() => resClose())),
        });
      });
    }

    tryListen(port);
  });
}

function parseJsonBody(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 5 * 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

export function getStudioAppHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Editorial Studio | Sovereign Collaborative Workstation</title>
  <style>
    :root {
      --bg: #09090b;
      --surface: #18181b;
      --surface-border: #27272a;
      --text: #f4f4f5;
      --text-muted: #a1a1aa;
      --accent: #0284c7;
      --accent-hover: #0369a1;
      --accent-soft: rgba(2, 132, 199, 0.15);
      --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: var(--bg);
      color: var(--text);
      font-family: var(--font-sans);
      height: 100vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      font-size: 13px;
    }
    header {
      background: var(--surface);
      border-bottom: 1px solid var(--surface-border);
      padding: 10px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: 700;
      font-size: 14px;
      letter-spacing: -0.02em;
    }
    .brand span.badge {
      background: var(--accent-soft);
      color: #38bdf8;
      border: 1px solid rgba(56, 189, 248, 0.3);
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 11px;
      font-mono: var(--font-mono);
    }
    .pub-bar {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    select, input, textarea, button {
      font-family: inherit;
      font-size: 12px;
      color: inherit;
      background: #27272a;
      border: 1px solid #3f3f46;
      border-radius: 6px;
      padding: 6px 10px;
      outline: none;
    }
    select:focus, input:focus, textarea:focus {
      border-color: #38bdf8;
    }
    button {
      background: #27272a;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      transition: all 0.15s ease;
    }
    button:hover {
      background: #3f3f46;
    }
    button.btn-primary {
      background: var(--accent);
      border-color: var(--accent);
      color: white;
    }
    button.btn-primary:hover {
      background: var(--accent-hover);
    }
    button.btn-copilot {
      background: #4f46e5;
      border-color: #6366f1;
      color: white;
    }
    button.btn-copilot:hover {
      background: #4338ca;
    }
    .main-grid {
      display: grid;
      grid-template-columns: 240px 1fr 380px;
      flex: 1;
      overflow: hidden;
    }
    .sidebar {
      background: #121215;
      border-right: 1px solid var(--surface-border);
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .sidebar-header {
      padding: 12px;
      border-bottom: 1px solid var(--surface-border);
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .sidebar-title {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-muted);
    }
    .article-list {
      flex: 1;
      overflow-y: auto;
      list-style: none;
    }
    .article-item {
      padding: 10px 12px;
      border-bottom: 1px solid rgba(255,255,255,0.04);
      cursor: pointer;
      transition: background 0.1s;
    }
    .article-item:hover {
      background: #18181b;
    }
    .article-item.active {
      background: #27272a;
      border-left: 3px solid #38bdf8;
    }
    .article-item-title {
      font-weight: 600;
      color: #fafafa;
      line-height: 1.3;
      margin-bottom: 3px;
    }
    .article-item-meta {
      font-size: 11px;
      color: var(--text-muted);
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .editor-pane {
      display: flex;
      flex-direction: column;
      overflow: hidden;
      background: #09090b;
    }
    .frontmatter-bar {
      padding: 12px 16px;
      background: #141418;
      border-bottom: 1px solid var(--surface-border);
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .form-group {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .form-group.full {
      grid-column: 1 / -1;
    }
    .form-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--text-muted);
      display: flex;
      justify-content: space-between;
    }
    .toolbar {
      padding: 6px 12px;
      background: #18181b;
      border-bottom: 1px solid var(--surface-border);
      display: flex;
      gap: 4px;
      align-items: center;
    }
    .toolbar button {
      padding: 4px 8px;
      font-size: 11px;
      font-family: var(--font-mono);
      background: transparent;
      border: 1px solid transparent;
    }
    .toolbar button:hover {
      background: #27272a;
      border-color: #3f3f46;
    }
    .editor-body {
      flex: 1;
      width: 100%;
      padding: 16px;
      background: transparent;
      border: none;
      resize: none;
      font-family: var(--font-mono);
      font-size: 13px;
      line-height: 1.6;
      color: #fafafa;
      overflow-y: auto;
    }
    .preview-pane {
      background: #121215;
      border-left: 1px solid var(--surface-border);
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .tab-bar {
      display: flex;
      background: #18181b;
      border-bottom: 1px solid var(--surface-border);
    }
    .tab-btn {
      flex: 1;
      background: transparent;
      border: none;
      border-radius: 0;
      padding: 10px 4px;
      font-size: 11px;
      text-transform: uppercase;
      font-weight: 700;
      color: var(--text-muted);
      border-bottom: 2px solid transparent;
    }
    .tab-btn.active {
      color: #38bdf8;
      border-bottom-color: #38bdf8;
      background: rgba(56, 189, 248, 0.05);
    }
    .tab-content {
      flex: 1;
      overflow-y: auto;
      padding: 16px;
      display: none;
    }
    .tab-content.active {
      display: block;
    }
    /* Sleek Byline Component Preview */
    .byline-card {
      border-radius: 10px;
      border: 1px solid #27272a;
      background: #18181b;
      padding: 14px;
      font-size: 12px;
      line-height: 1.4;
    }
    .byline-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .byline-left {
      display: flex;
      align-items: center;
      gap: 6px;
      color: #a1a1aa;
    }
    .byline-author {
      font-weight: 600;
      color: #fafafa;
    }
    .byline-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: 9999px;
      border: 1px solid #3f3f46;
      background: #27272a;
      font-size: 11px;
      color: #d4d4d8;
    }
    .byline-footer {
      margin-top: 10px;
      padding-top: 10px;
      border-top: 1px solid #27272a;
      display: flex;
      justify-content: space-between;
      font-size: 11px;
      color: #71717a;
    }
    .social-box {
      margin-bottom: 16px;
      background: #18181b;
      border: 1px solid #27272a;
      border-radius: 8px;
      padding: 12px;
    }
    .social-box-header {
      display: flex;
      justify-content: space-between;
      font-weight: 700;
      font-size: 11px;
      text-transform: uppercase;
      color: #38bdf8;
      margin-bottom: 8px;
    }
    .social-text {
      white-space: pre-wrap;
      font-family: var(--font-mono);
      font-size: 11px;
      line-height: 1.5;
      color: #e4e4e7;
      background: #09090b;
      padding: 10px;
      border-radius: 6px;
      border: 1px solid #27272a;
    }
    .copilot-card {
      background: #18181b;
      border: 1px solid rgba(99, 102, 241, 0.3);
      border-radius: 8px;
      padding: 12px;
      margin-bottom: 14px;
    }
    .copilot-card-header {
      font-weight: 700;
      font-size: 11px;
      text-transform: uppercase;
      color: #818cf8;
      margin-bottom: 8px;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .notify {
      position: fixed;
      bottom: 20px;
      right: 20px;
      background: #0284c7;
      color: white;
      padding: 10px 16px;
      border-radius: 6px;
      font-weight: 600;
      box-shadow: 0 4px 12px rgba(0,0,0,0.4);
      display: none;
      z-index: 1000;
    }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <span>Editorial Studio</span>
      <span class="badge">Collaborative Human + AI</span>
    </div>
    <div class="pub-bar">
      <label for="pub-select" style="color:var(--text-muted);font-weight:600;">Publication:</label>
      <select id="pub-select"></select>
      <button id="btn-new" title="New Article">＋ New Article</button>
      <button class="btn-copilot" id="btn-copilot-tab">🤖 Copilot Ingest</button>
      <button id="btn-review">🔍 Review</button>
      <button class="btn-primary" id="btn-save">💾 Save to Pub</button>
    </div>
  </header>

  <div class="main-grid">
    <!-- Left Sidebar: Publication Articles -->
    <aside class="sidebar">
      <div class="sidebar-header">
        <span class="sidebar-title" id="pub-name-label">Articles</span>
        <span id="article-count" style="font-size:11px;color:var(--text-muted);">0</span>
      </div>
      <ul class="article-list" id="article-list"></ul>
    </aside>

    <!-- Center: Frontmatter & Editor -->
    <main class="editor-pane">
      <div class="frontmatter-bar">
        <div class="form-group full">
          <label class="form-label">Article Title</label>
          <input type="text" id="fm-title" placeholder="Enter article headline..." />
        </div>
        <div class="form-group full">
          <label class="form-label">Subtitle / Social Excerpt</label>
          <input type="text" id="fm-subtitle" placeholder="Short synopsis for RSS, cards, and previews..." />
        </div>
        <div class="form-group">
          <label class="form-label">Author Name</label>
          <input type="text" id="fm-author" placeholder="Editorial Desk" />
        </div>
        <div class="form-group">
          <label class="form-label">Filename / Work ID</label>
          <input type="text" id="fm-filename" placeholder="article-slug.md" />
        </div>
        <div class="form-group">
          <label class="form-label">Provenance Cadence</label>
          <select id="fm-cadence">
            <option value="living-document">🌱 Living Document</option>
            <option value="perennial">🏛️ Foundational Canon</option>
            <option value="diagnostic">📊 Empirical Diagnostic</option>
            <option value="field-report">🧭 Field Dispatch</option>
            <option value="archival">📜 Archival Record</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Language</label>
          <select id="fm-language">
            <option value="en">English (en)</option>
            <option value="si">Sinhala (si)</option>
            <option value="ta">Tamil (ta)</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Topics / Tags (comma separated)</label>
          <input type="text" id="fm-topics" placeholder="systems, publishing, education" />
        </div>
        <div class="form-group">
          <label class="form-label">Syndication Channels</label>
          <input type="text" id="fm-channels" value="linkedin, postiz, rss" />
        </div>
      </div>

      <div class="toolbar">
        <button type="button" onclick="insertSnippet('# ', '')">H1</button>
        <button type="button" onclick="insertSnippet('## ', '')">H2</button>
        <button type="button" onclick="insertSnippet('### ', '')">H3</button>
        <button type="button" onclick="insertSnippet('**', '**')">Bold</button>
        <button type="button" onclick="insertSnippet('*', '*')">Italic</button>
        <button type="button" onclick="insertSnippet('> ', '')">Quote</button>
        <button type="button" onclick="insertSnippet('\`\`\`typescript\\n', '\\n\`\`\`')">Code</button>
        <button type="button" onclick="insertSnippet('[', '](https://)')">Link</button>
        <button type="button" onclick="insertSnippet('- ', '')">Bullet</button>
        <div style="flex:1;"></div>
        <button type="button" class="btn-copilot" onclick="polishEditorProse()">✨ Polish Prose</button>
      </div>

      <textarea id="editor-body" class="editor-body" placeholder="Write markdown article content here..."></textarea>
    </main>

    <!-- Right: Live Preview, Copilot Ingestion & Syndication Tabs -->
    <aside class="preview-pane">
      <div class="tab-bar">
        <button class="tab-btn active" id="tab-btn-byline" onclick="switchTab('byline')">Provenance</button>
        <button class="tab-btn" id="tab-btn-copilot" onclick="switchTab('copilot')">🤖 Copilot</button>
        <button class="tab-btn" id="tab-btn-social" onclick="switchTab('social')">Social & UTM</button>
        <button class="tab-btn" id="tab-btn-jsonld" onclick="switchTab('jsonld')">Schema.org</button>
      </div>

      <!-- Tab 1: Live Provenance Byline -->
      <div id="tab-byline" class="tab-content active">
        <p style="font-size:11px;font-weight:700;color:var(--text-muted);text-transform:uppercase;margin-bottom:10px;">
          Live Byline Preview
        </p>
        <div class="byline-card">
          <div class="byline-row">
            <div class="byline-left">
              <span class="byline-author" id="prev-author">Editorial Desk</span>
              <span>•</span>
              <span id="prev-date">Today</span>
            </div>
            <div class="byline-pill" id="prev-pill">
              <span>🌱</span>
              <span id="prev-cadence-label">Living Doc</span>
            </div>
          </div>
          <div class="byline-footer">
            <span>License: <strong id="prev-license">CC BY-SA 4.0</strong></span>
            <span id="prev-canonical">Original Source ↗</span>
          </div>
        </div>

        <div style="margin-top:20px;border-top:1px solid #27272a;padding-top:14px;">
          <p style="font-size:11px;font-weight:700;color:var(--text-muted);text-transform:uppercase;margin-bottom:10px;">
            Target Repository
          </p>
          <div style="font-family:var(--font-mono);font-size:11px;background:#09090b;padding:8px;border-radius:6px;border:1px solid #27272a;word-break:break-all;">
            <div style="color:#71717a;margin-bottom:4px;">Target Directory:</div>
            <div id="prev-target-dir" style="color:#38bdf8;">-</div>
          </div>
        </div>
      </div>

      <!-- Tab 2: Copilot Ingestion & Collaborative Scratchpad -->
      <div id="tab-copilot" class="tab-content">
        <div class="copilot-card">
          <div class="copilot-card-header">
            <span>⚡ Ingestion: Rough Notes & Research</span>
          </div>
          <p style="font-size:11px;color:var(--text-muted);margin-bottom:8px;">
            Paste messy bullet points, research transcripts, or raw ideas below. Copilot will synthesize standard frontmatter, title, tags, and structured markdown sections.
          </p>
          <textarea id="copilot-notes" rows="6" style="width:100%;font-size:11px;line-height:1.4;margin-bottom:8px;" placeholder="• Interview with rural principals in Galle...&#10;• Need decentralized resource pooling&#10;• Proposing living framework for 2026..."></textarea>
          <div style="display:flex;gap:6px;">
            <button class="btn-copilot" style="flex:1;" onclick="ingestNotesIntoStudio()">⚡ Ingest & Structure</button>
          </div>
        </div>

        <div class="copilot-card">
          <div class="copilot-card-header">
            <span>Collaborative Action Log</span>
          </div>
          <div id="copilot-log" style="font-family:var(--font-mono);font-size:11px;color:#a1a1aa;max-height:160px;overflow-y:auto;line-height:1.4;">
            <div>[System] Studio initialized. Ready for collaboration.</div>
          </div>
        </div>
      </div>

      <!-- Tab 3: Social Media Drafts -->
      <div id="tab-social" class="tab-content">
        <div class="social-box">
          <div class="social-box-header">
            <span>LinkedIn Copy</span>
            <button onclick="copyText('social-linkedin')">Copy</button>
          </div>
          <div id="social-linkedin" class="social-text">Click "Review" to generate.</div>
        </div>

        <div class="social-box">
          <div class="social-box-header">
            <span>Postiz / Social Copy</span>
            <button onclick="copyText('social-postiz')">Copy</button>
          </div>
          <div id="social-postiz" class="social-text">Click "Review" to generate.</div>
        </div>
      </div>

      <!-- Tab 4: Schema.org JSON-LD -->
      <div id="tab-jsonld" class="tab-content">
        <div class="social-box">
          <div class="social-box-header">
            <span>JSON-LD (@type: WebPage)</span>
            <button onclick="copyText('jsonld-text')">Copy</button>
          </div>
          <pre id="jsonld-text" class="social-text" style="max-height:400px;overflow-y:auto;">Click "Review" to generate.</pre>
        </div>
      </div>
    </aside>
  </div>

  <div id="toast" class="notify"></div>

  <script>
    let publications = [];
    let currentPub = null;
    let currentFilename = '';

    const cadencePills = {
      'living-document': { icon: '🌱', label: 'Living Doc' },
      'perennial': { icon: '🏛️', label: 'Foundational' },
      'diagnostic': { icon: '📊', label: 'Diagnostic' },
      'field-report': { icon: '🧭', label: 'Dispatch' },
      'archival': { icon: '📜', label: 'Archival' },
    };

    async function init() {
      const res = await fetch('/api/publications');
      const data = await res.json();
      publications = data.publications || [];

      const select = document.getElementById('pub-select');
      select.innerHTML = '';
      publications.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.name;
        select.appendChild(opt);
      });

      select.addEventListener('change', () => {
        switchPublication(select.value);
      });

      if (publications.length > 0) {
        switchPublication(publications[0].id);
      }

      setupInputs();
      checkActiveDraft();
    }

    function setupInputs() {
      ['fm-title', 'fm-subtitle', 'fm-author', 'fm-cadence', 'fm-language', 'fm-topics', 'editor-body'].forEach(id => {
        document.getElementById(id).addEventListener('input', updatePreview);
      });

      document.getElementById('fm-title').addEventListener('input', (e) => {
        if (!currentFilename) {
          const slug = e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
          document.getElementById('fm-filename').value = slug ? slug + '.md' : '';
        }
      });

      document.getElementById('btn-new').onclick = newArticle;
      document.getElementById('btn-save').onclick = saveArticle;
      document.getElementById('btn-review').onclick = runReview;
      document.getElementById('btn-copilot-tab').onclick = () => switchTab('copilot');

      document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 's') {
          e.preventDefault();
          saveArticle();
        }
      });
    }

    async function checkActiveDraft() {
      try {
        const res = await fetch('/api/draft');
        if (res.ok) {
          const data = await res.json();
          if (data.draft) {
            logAction('copilot', 'Active draft staged from agent: ' + data.draft.title);
          }
        }
      } catch {}
    }

    async function switchPublication(pubId) {
      currentPub = publications.find(p => p.id === pubId) || publications[0];
      document.getElementById('pub-name-label').textContent = currentPub.name + ' Articles';
      document.getElementById('prev-target-dir').textContent = currentPub.contentDir;
      document.getElementById('fm-author').value = currentPub.defaultAuthor || '';
      document.getElementById('fm-cadence').value = currentPub.defaultCadence || 'living-document';
      document.getElementById('fm-language').value = currentPub.defaultLanguage || 'en';

      await loadArticles();
      newArticle();
    }

    async function loadArticles() {
      if (!currentPub) return;
      const res = await fetch('/api/articles?pub=' + currentPub.id);
      const data = await res.json();
      const list = document.getElementById('article-list');
      list.innerHTML = '';

      const articles = data.articles || [];
      document.getElementById('article-count').textContent = articles.length;

      articles.forEach(art => {
        const li = document.createElement('li');
        li.className = 'article-item' + (art.filename === currentFilename ? ' active' : '');
        li.innerHTML = \`
          <div class="article-item-title">\${art.title || art.filename}</div>
          <div class="article-item-meta">
            <span>\${art.filename}</span>
            <span>•</span>
            <span>\${art.cadence}</span>
          </div>
        \`;
        li.onclick = () => loadArticle(art.filename);
        list.appendChild(li);
      });
    }

    async function loadArticle(filename) {
      if (!currentPub) return;
      const res = await fetch('/api/article?pub=' + currentPub.id + '&filename=' + encodeURIComponent(filename));
      if (!res.ok) {
        showToast('Failed to load article');
        return;
      }
      const data = await res.json();
      currentFilename = filename;

      const fm = data.frontmatter || {};
      document.getElementById('fm-title').value = fm.title || '';
      document.getElementById('fm-subtitle').value = fm.subtitle || fm.description || '';
      document.getElementById('fm-author').value = fm.author || currentPub.defaultAuthor;
      document.getElementById('fm-filename').value = filename;
      document.getElementById('fm-cadence').value = fm.cadence || currentPub.defaultCadence || 'living-document';
      document.getElementById('fm-language').value = fm.language || currentPub.defaultLanguage || 'en';
      document.getElementById('fm-topics').value = Array.isArray(fm.topics) ? fm.topics.join(', ') : (Array.isArray(fm.tags) ? fm.tags.join(', ') : '');
      document.getElementById('editor-body').value = data.body || '';

      updatePreview();
      runReview();
      logAction('human', 'Opened ' + filename);

      document.querySelectorAll('.article-item').forEach(el => {
        if (el.textContent.includes(filename)) el.classList.add('active');
        else el.classList.remove('active');
      });
    }

    function newArticle() {
      currentFilename = '';
      document.getElementById('fm-title').value = '';
      document.getElementById('fm-subtitle').value = '';
      document.getElementById('fm-filename').value = '';
      document.getElementById('fm-author').value = currentPub ? currentPub.defaultAuthor : 'Editorial Desk';
      document.getElementById('fm-cadence').value = currentPub ? currentPub.defaultCadence || 'living-document' : 'living-document';
      document.getElementById('fm-topics').value = '';
      document.getElementById('editor-body').value = '# Welcome to the article\\n\\nStart drafting your content here or use Copilot Ingest.';
      updatePreview();
      document.querySelectorAll('.article-item').forEach(el => el.classList.remove('active'));
    }

    function updatePreview() {
      const author = document.getElementById('fm-author').value || 'Editorial Desk';
      const cadence = document.getElementById('fm-cadence').value || 'living-document';
      const pill = cadencePills[cadence] || cadencePills['living-document'];

      document.getElementById('prev-author').textContent = author;
      document.getElementById('prev-pill').querySelector('span:first-child').textContent = pill.icon;
      document.getElementById('prev-cadence-label').textContent = pill.label;
    }

    async function ingestNotesIntoStudio() {
      const rawNotes = document.getElementById('copilot-notes').value.trim();
      if (!rawNotes) {
        showToast('Please paste some rough notes or ideas first');
        return;
      }

      showToast('🤖 Structuring notes with Copilot...');
      const res = await fetch('/api/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawNotes, pub: currentPub ? currentPub.id : 'intuitui' }),
      });

      if (res.ok) {
        const data = await res.json();
        document.getElementById('fm-title').value = data.title;
        document.getElementById('fm-subtitle').value = data.subtitle;
        document.getElementById('fm-topics').value = (data.topics || []).join(', ');
        document.getElementById('fm-cadence').value = data.cadence;
        document.getElementById('editor-body').value = data.body;

        const slug = data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        document.getElementById('fm-filename').value = slug ? slug + '.md' : 'article.md';

        updatePreview();
        runReview();
        switchTab('byline');
        logAction('copilot', 'Ingested & structured notes into: ' + data.title);
        showToast('Draft structured! Review and polish prose.');
      }
    }

    async function polishEditorProse() {
      const body = document.getElementById('editor-body').value;
      if (!body) return;

      showToast('✨ Polishing prose...');
      const res = await fetch('/api/polish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body }),
      });

      if (res.ok) {
        const data = await res.json();
        document.getElementById('editor-body').value = data.polished;
        logAction('copilot', data.changesSummary);
        showToast(data.changesSummary);
      }
    }

    async function saveArticle() {
      if (!currentPub) return;
      const title = document.getElementById('fm-title').value.trim();
      const filename = document.getElementById('fm-filename').value.trim();
      const subtitle = document.getElementById('fm-subtitle').value.trim();
      const author = document.getElementById('fm-author').value.trim();
      const cadence = document.getElementById('fm-cadence').value;
      const language = document.getElementById('fm-language').value;
      const topics = document.getElementById('fm-topics').value.split(',').map(s => s.trim()).filter(Boolean);
      const body = document.getElementById('editor-body').value;

      if (!title) {
        showToast('Please provide an article title');
        return;
      }

      const payload = {
        pub: currentPub.id,
        filename,
        title,
        body,
        frontmatter: {
          title,
          subtitle,
          author,
          cadence,
          language,
          topics,
        }
      };

      const res = await fetch('/api/article', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (res.ok) {
        currentFilename = data.filename;
        showToast('Saved to ' + currentPub.name + ' (' + data.filename + ')');
        logAction('human', 'Saved article: ' + data.filename);
        await loadArticles();
      } else {
        showToast('Error saving: ' + (data.error || 'Unknown error'));
      }
    }

    async function runReview() {
      const title = document.getElementById('fm-title').value.trim();
      const subtitle = document.getElementById('fm-subtitle').value.trim();
      const author = document.getElementById('fm-author').value.trim();
      const cadence = document.getElementById('fm-cadence').value;
      const language = document.getElementById('fm-language').value;
      const topics = document.getElementById('fm-topics').value.split(',').map(s => s.trim()).filter(Boolean);
      const body = document.getElementById('editor-body').value;

      const payload = {
        title,
        canonicalBaseUrl: currentPub ? currentPub.canonicalBaseUrl : 'https://example.com/journal',
        body,
        frontmatter: {
          title,
          subtitle,
          author,
          cadence,
          language,
          topics,
        }
      };

      const res = await fetch('/api/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        const review = await res.json();
        if (review.channels && review.channels.linkedin) {
          document.getElementById('social-linkedin').textContent = review.channels.linkedin.text;
        }
        if (review.channels && review.channels.postiz) {
          document.getElementById('social-postiz').textContent = review.channels.postiz.text;
        }
        if (review.structuredData) {
          document.getElementById('jsonld-text').textContent = JSON.stringify(review.structuredData, null, 2);
        }
        showToast('Pre-Flight Review Updated');
      }
    }

    function switchTab(tabId) {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

      const btn = document.getElementById('tab-btn-' + tabId);
      if (btn) btn.classList.add('active');
      const content = document.getElementById('tab-' + tabId);
      if (content) content.classList.add('active');
    }

    function insertSnippet(before, after) {
      const textarea = document.getElementById('editor-body');
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const text = textarea.value;
      const selected = text.substring(start, end);
      textarea.value = text.substring(0, start) + before + selected + after + text.substring(end);
      textarea.focus();
      textarea.selectionStart = start + before.length;
      textarea.selectionEnd = end + before.length;
    }

    function logAction(actor, action) {
      const log = document.getElementById('copilot-log');
      const div = document.createElement('div');
      const time = new Date().toLocaleTimeString();
      div.textContent = \`[\${time}] [\${actor.toUpperCase()}] \${action}\`;
      log.prepend(div);
    }

    function copyText(elemId) {
      const text = document.getElementById(elemId).textContent;
      navigator.clipboard.writeText(text);
      showToast('Copied to clipboard!');
    }

    function showToast(msg) {
      const toast = document.getElementById('toast');
      toast.textContent = msg;
      toast.style.display = 'block';
      setTimeout(() => { toast.style.display = 'none'; }, 2500);
    }

    window.onload = init;
  </script>
</body>
</html>`;
}
