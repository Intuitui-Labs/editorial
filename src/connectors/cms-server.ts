import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { URL } from 'node:url';
import type { Socket } from 'node:net';
import type { PublicationProfile } from '../studio.js';
import { loadPublicationProfiles } from '../studio.js';
import { generateSveltiaCmsConfig, generateSveltiaCmsHtml } from './sveltia.js';
import { FileLockMutex } from '../ingestion.js';

export interface CmsLocalServerOptions {
  port?: number;
  host?: string;
  rootDir?: string;
  configFile?: string;
  publications?: PublicationProfile[];
}

export interface CmsLocalServerInstance {
  server: http.Server;
  port: number;
  host: string;
  url: string;
  close: () => Promise<void>;
}

/**
 * Validates that a requested file path resides strictly within the allowed root directory.
 * Prevents directory traversal attacks (e.g. ../../etc/passwd).
 */
export function assertSafePath(rootDir: string, requestedSubPath: string): string {
  const normalizedRoot = path.resolve(rootDir);
  const targetPath = path.resolve(normalizedRoot, requestedSubPath);

  if (!targetPath.startsWith(normalizedRoot + path.sep) && targetPath !== normalizedRoot) {
    throw new Error(`Security Violation: Path traversal outside root directory is forbidden.`);
  }

  return targetPath;
}

/**
 * Spins up a turnkey, zero-dependency local Decap / Sveltia CMS backend & UI server.
 * Enables writers to visually edit Markdown files across all configured publications
 * directly in their browser without requiring GitHub authentication or tokens.
 */
export async function startCmsLocalServer(options: CmsLocalServerOptions = {}): Promise<CmsLocalServerInstance> {
  const host = options.host || '127.0.0.1';
  const requestedPort = options.port !== undefined ? options.port : 4242;
  const rootDir = options.rootDir || process.cwd();

  const { profiles } = options.publications
    ? { profiles: options.publications }
    : loadPublicationProfiles({ rootDir, configFile: options.configFile });

  const mutex = new FileLockMutex();
  const openSockets = new Set<Socket>();

  const server = http.createServer(async (req, res) => {
    // Enable CORS for local headless integrations
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    try {
      const parsedUrl = new URL(req.url || '/', `http://${host}:${requestedPort}`);
      const pathname = parsedUrl.pathname;

      // 1. Serve Sveltia CMS Single-Page App
      if (pathname === '/' || pathname === '/index.html' || pathname === '/admin') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(generateSveltiaCmsHtml('Editorial Sovereign CMS'));
        return;
      }

      // 2. Serve Dynamic Sveltia/Decap config.yml with local_backend enabled
      if (pathname === '/config.yml' || pathname === '/admin/config.yml') {
        const configYaml = generateSveltiaCmsConfig(profiles, rootDir, {
          localBackend: true,
          backendName: 'git-gateway',
        });
        res.writeHead(200, { 'Content-Type': 'text/yaml; charset=utf-8' });
        res.end(configYaml);
        return;
      }

      // 3. Decap / Sveltia Local Backend API Handlers
      if (pathname.startsWith('/api/v1')) {
        const subPath = pathname.replace(/^\/api\/v1\/?/, '');

        // GET /api/v1 -> Health check
        if (!subPath || subPath === 'health') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'ready', version: '1.0.0', publications: profiles.map((p) => p.id) }));
          return;
        }

        // Match /api/v1/entries/:collection or /api/v1/entries/:collection/:slug
        const entriesMatch = subPath.match(/^entries\/([^/]+)(?:\/(.+))?$/);
        if (entriesMatch) {
          const collectionId = decodeURIComponent(entriesMatch[1]);
          const rawSlug = entriesMatch[2] ? decodeURIComponent(entriesMatch[2]) : null;

          const pub = profiles.find((p) => p.id === collectionId);
          if (!pub) {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: `Publication/Collection '${collectionId}' not found` }));
            return;
          }

          // GET /api/v1/entries/:collection -> List entries in collection
          if (req.method === 'GET' && !rawSlug) {
            const contentDir = path.resolve(pub.contentDir);
            if (!fs.existsSync(contentDir)) {
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify([]));
              return;
            }

            const files = fs.readdirSync(contentDir).filter((f) => f.endsWith('.md') || f.endsWith('.mdx'));
            const entries = files.map((filename) => {
              const fullPath = path.join(contentDir, filename);
              const slug = path.basename(filename, path.extname(filename));
              return {
                slug,
                path: filename,
                title: slug.replace(/[-_]/g, ' '),
              };
            });

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(entries));
            return;
          }

          // Single entry operations require safe path resolution
          if (rawSlug) {
            let targetFile: string;
            try {
              // Append .md if not present
              const fileCandidate = rawSlug.endsWith('.md') || rawSlug.endsWith('.mdx') ? rawSlug : `${rawSlug}.md`;
              targetFile = assertSafePath(pub.contentDir, fileCandidate);
            } catch (securityErr: any) {
              res.writeHead(403, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: securityErr.message }));
              return;
            }

            // GET single entry
            if (req.method === 'GET') {
              if (!fs.existsSync(targetFile)) {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: `Entry not found: ${rawSlug}` }));
                return;
              }

              const raw = fs.readFileSync(targetFile, 'utf8');
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ slug: rawSlug, path: path.basename(targetFile), raw }));
              return;
            }

            // POST / PUT update single entry
            if (req.method === 'POST' || req.method === 'PUT') {
              const body = await readRequestBody(req);
              let contentToWrite = '';
              try {
                const parsed = JSON.parse(body);
                contentToWrite = parsed.raw || parsed.content || body;
              } catch {
                contentToWrite = body;
              }

              await mutex.writeAtomic(targetFile, contentToWrite);

              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ success: true, path: targetFile, slug: rawSlug }));
              return;
            }

            // DELETE entry
            if (req.method === 'DELETE') {
              if (fs.existsSync(targetFile)) {
                await mutex.acquire(targetFile, async () => {
                  if (fs.existsSync(targetFile)) {
                    await fs.promises.unlink(targetFile);
                  }
                });
              }
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ success: true, deleted: rawSlug }));
              return;
            }
          }
        }
      }

      // Not Found
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
    } catch (err: any) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err?.message || 'Internal Server Error' }));
    }
  });

  // Track active socket connections for zombie-free teardown
  server.on('connection', (socket: Socket) => {
    openSockets.add(socket);
    socket.on('close', () => {
      openSockets.delete(socket);
    });
  });

  const actualPort = await new Promise<number>((resolve, reject) => {
    server.listen(requestedPort, host, () => {
      const addr = server.address();
      if (typeof addr === 'object' && addr !== null) {
        resolve(addr.port);
      } else {
        resolve(requestedPort);
      }
    });
    server.on('error', reject);
  });

  const url = `http://${host}:${actualPort}`;

  const close = async (): Promise<void> => {
    // Terminate all lingering sockets immediately
    for (const socket of openSockets) {
      socket.destroy();
    }
    openSockets.clear();

    await new Promise<void>((resolve, reject) => {
      server.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  };

  return {
    server,
    port: actualPort,
    host,
    url,
    close,
  };
}

function readRequestBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
