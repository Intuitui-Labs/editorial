import fs from 'node:fs';
import path from 'node:path';
import type { PublicationProfile } from './studio.js';
import { defaultArticleValidator, parseEditorialDocument } from './validator.js';

export interface IngestionResult {
  title: string;
  subtitle?: string;
  workId: string;
  author: string;
  publication: string;
  cadence: 'perennial' | 'living-document' | 'diagnostic' | 'field-report' | 'archival';
  language: string;
  topics: string[];
  publishDate: string;
  canonicalUrl?: string;
  license: string;
  body: string;
  assets?: Array<{ originalPath: string; targetFilename: string; buffer?: Buffer }>;
  metadata?: Record<string, unknown>;
}

export interface IIngestionSource<TRaw = unknown> {
  readonly id: string;
  readonly name: string;
  canIngest(input: unknown): input is TRaw;
  normalize(raw: TRaw, publication?: PublicationProfile): Promise<IngestionResult> | IngestionResult;
}

/**
 * FileLockMutex:
 * Ensures sequential, atomic file operations to prevent dual-writer race conditions
 * between CLI tools, local CMS GUIs, and background watchers.
 */
export class FileLockMutex {
  private activeLocks: Map<string, Promise<void>> = new Map();

  /**
   * Acquires a lock for the specified file path, executes the worker, and releases the lock.
   */
  async acquire<T>(filePath: string, fn: () => Promise<T>): Promise<T> {
    const normalized = path.resolve(filePath);
    const existingLock = this.activeLocks.get(normalized) || Promise.resolve();

    let releaseLock: () => void = () => {};
    const newLock = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });

    this.activeLocks.set(normalized, existingLock.then(() => newLock));

    try {
      await existingLock;
      return await fn();
    } finally {
      releaseLock();
      if (this.activeLocks.get(normalized) === newLock) {
        this.activeLocks.delete(normalized);
      }
    }
  }

  /**
   * Atomically writes data to disk by writing to a temporary file first and renaming it.
   */
  async writeAtomic(targetPath: string, content: string | Buffer): Promise<void> {
    return this.acquire(targetPath, async () => {
      const fullPath = path.resolve(targetPath);
      const dir = path.dirname(fullPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      const tempPath = `${fullPath}.tmp.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
      try {
        await fs.promises.writeFile(tempPath, content, 'utf8');
        await fs.promises.rename(tempPath, fullPath);
      } catch (err) {
        if (fs.existsSync(tempPath)) {
          try {
            await fs.promises.unlink(tempPath);
          } catch {
            // Ignore cleanup failure
          }
        }
        throw err;
      }
    });
  }
}

/**
 * Serializes an IngestionResult into standard Markdown with YAML frontmatter
 */
export function serializeEditorialDocument(result: IngestionResult): string {
  const lines = ['---'];
  lines.push(`title: ${JSON.stringify(result.title)}`);
  if (result.subtitle) {
    lines.push(`subtitle: ${JSON.stringify(result.subtitle)}`);
  }
  lines.push(`workId: ${JSON.stringify(result.workId)}`);
  lines.push(`author: ${JSON.stringify(result.author)}`);
  lines.push(`publication: ${JSON.stringify(result.publication)}`);
  lines.push(`cadence: ${JSON.stringify(result.cadence)}`);
  lines.push(`language: ${JSON.stringify(result.language)}`);
  lines.push(`topics: [${result.topics.map((t) => JSON.stringify(t)).join(', ')}]`);
  lines.push(`publishDate: ${JSON.stringify(result.publishDate)}`);
  if (result.canonicalUrl) {
    lines.push(`canonicalUrl: ${JSON.stringify(result.canonicalUrl)}`);
  }
  lines.push(`license: ${JSON.stringify(result.license)}`);
  lines.push('---');
  lines.push('');
  lines.push(result.body.trim());
  lines.push('');

  return lines.join('\n');
}

/**
 * Hexagonal Ingestion Pipeline
 */
export class IngestionPipeline {
  private sources: Map<string, IIngestionSource<any>> = new Map();
  private mutex: FileLockMutex;

  constructor(mutex: FileLockMutex = new FileLockMutex()) {
    this.mutex = mutex;
  }

  registerSource(source: IIngestionSource<any>): void {
    this.sources.set(source.id, source);
  }

  getSource(id: string): IIngestionSource<any> | undefined {
    return this.sources.get(id);
  }

  async ingest<T>(sourceId: string, input: T, publication?: PublicationProfile): Promise<IngestionResult> {
    const source = this.sources.get(sourceId);
    if (!source) {
      throw new Error(`Ingestion source '${sourceId}' is not registered in the pipeline.`);
    }

    if (!source.canIngest(input)) {
      throw new Error(`Input payload failed type validation for ingestion source '${sourceId}'.`);
    }

    const result = await source.normalize(input, publication);

    // Validate frontmatter contracts through Standard Schema validator
    const serialized = serializeEditorialDocument(result);
    parseEditorialDocument(serialized, { validator: defaultArticleValidator });

    return result;
  }

  /**
   * Persists an IngestionResult into the target publication directory atomically
   */
  async persistToPublication(
    result: IngestionResult,
    publication: PublicationProfile,
    customFilename?: string,
  ): Promise<string> {
    const filename = customFilename || `${result.workId}.md`;
    const targetPath = path.join(path.resolve(publication.contentDir), filename);
    const content = serializeEditorialDocument(result);

    await this.mutex.writeAtomic(targetPath, content);
    return targetPath;
  }
}
