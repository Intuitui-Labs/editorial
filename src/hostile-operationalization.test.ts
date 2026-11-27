import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { DistributionController } from './distribution-controller.js';
import { parseEditorialDocument, defaultArticleValidator } from './validator.js';
import { getGitDates } from './page-metadata.js';
import {
  createArticlePublishedEvent,
  createDelivery,
  MemoryDistributionLedger,
} from './domain.js';
import { dispatchArticlePublished } from './distribution.js';
import { assertSafePath, startCmsLocalServer } from './connectors/cms-server.js';
import { resolveVaultTransclusions, normalizeObsidianDocument } from './connectors/obsidian.js';
import { normalizeNotionDocument, convertNotionBlocksToMarkdown } from './connectors/notion.js';
import { FileLockMutex, IngestionPipeline } from './ingestion.js';

describe('Hostile Operationalization & Adversarial Attack Vectors', { tags: ['hostile', 'boundary'] }, () => {
  // Vector 1: Zombie Event Listeners & Resource Leaks
  it('Hostile Vector 1: Eliminates all listeners and halts notifications on destroy()', () => {
    const controller = new DistributionController({
      article: {
        title: 'Hostile Security Teardown',
        url: 'https://example.com/hostile',
      },
    });

    const mockListener = vi.fn();
    controller.subscribe(mockListener);
    expect(mockListener).toHaveBeenCalledTimes(1); // Initial invocation

    // Teardown
    controller.destroy();

    // Trigger state changes after destroy
    controller.setReviewed(true);
    controller.setPostText('New post text after teardown');

    // Listener MUST NOT be called again after destroy()
    expect(mockListener).toHaveBeenCalledTimes(1);
    expect(controller.getState().isReviewed).toBe(true);
  });

  // Vector 2: Adversarial Frontmatter: Prototype Pollution & Comments Defense
  it('Hostile Vector 2: Rejects prototype pollution attempts and ignores comments with colons', () => {
    const adversarialYaml = `---
title: "Adversarial Payload"
# comment: this is not a property
__proto__: { "polluted": true }
constructor: { "polluted": true }
publishDate: "2026-10-24"
---
Malicious payload content`;

    const doc = parseEditorialDocument(adversarialYaml, { validator: defaultArticleValidator });
    expect(doc.frontmatter.title).toBe('Adversarial Payload');
    expect((doc.frontmatter as any)['# comment']).toBeUndefined();
    expect(({} as any).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty('polluted')).toBe(false);
  });

  // Vector 3: Concurrency Race Condition in DistributionController.dispatch()
  it('Hostile Vector 3: Prevents double-dispatch execution when dispatch() is invoked concurrently', async () => {
    let callCount = 0;
    const slowDispatcher = vi.fn(async () => {
      callCount++;
      await new Promise((r) => setTimeout(r, 50));
      return { status: 'success', externalUrl: 'https://linkedin.com/post/123' };
    });

    const controller = new DistributionController({
      article: {
        title: 'Race Condition Test',
        url: 'https://example.com/race',
      },
      onDispatch: slowDispatcher,
    });

    controller.setReviewed(true);
    expect(controller.getState().canDispatch).toBe(true);

    // Fire 5 dispatches concurrently in parallel
    const dispatches = await Promise.allSettled([
      controller.dispatch(),
      controller.dispatch(),
      controller.dispatch(),
      controller.dispatch(),
      controller.dispatch(),
    ]);

    // Exactly 1 must have executed, others must have returned false or rejected
    expect(callCount).toBe(1);
    const fulfilled = dispatches.filter((d) => d.status === 'fulfilled' && (d as any).value !== false);
    expect(fulfilled.length).toBe(1);
  });

  // Vector 4: Edge Runtime Survivability (Simulating Non-Node Environments)
  it('Hostile Vector 4: Gracefully degrades when git or child_process is unavailable without crashing', () => {
    expect(() => {
      const dates = getGitDates('non-existent/deeply/nested/file.md', 'invalid-cwd-path');
      expect(dates).toHaveProperty('published');
      expect(dates).toHaveProperty('modified');
      expect(typeof dates.published).toBe('string');
      expect(typeof dates.modified).toBe('string');
    }).not.toThrow();
  });

  // Vector 5: Re-entrant Retry Recovery on Transient Failure
  it('Hostile Vector 5: Restores isDispatching flag if onDispatch rejects with error', async () => {
    const failingDispatcher = vi.fn().mockRejectedValue(new Error('Hostile Network Abort (ECONNRESET)'));

    const controller = new DistributionController({
      article: {
        title: 'Network Failure Test',
        url: 'https://example.com/fail',
      },
      onDispatch: failingDispatcher,
    });

    controller.setReviewed(true);

    await expect(controller.dispatch()).rejects.toThrow('Hostile Network Abort (ECONNRESET)');

    expect(controller.getState().isDispatching).toBe(false);
    expect(controller.getState().lastError).toBe('Hostile Network Abort (ECONNRESET)');
    expect(controller.getState().canDispatch).toBe(true);
  });

  // Vector 6: Path Traversal Exploit Defense in Local CMS Server
  it('Hostile Vector 6: Traversal escape attempts are rejected with 403 Forbidden', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-security-test-'));
    const safeContentDir = path.join(tempDir, 'content');
    fs.mkdirSync(safeContentDir, { recursive: true });

    // Assert assertSafePath directly throws on traversal
    expect(() => assertSafePath(safeContentDir, '../../secret.txt')).toThrow(/Security Violation/);

    const cms = await startCmsLocalServer({
      port: 0,
      rootDir: tempDir,
      publications: [
        {
          id: 'testpub',
          name: 'Test Publication',
          contentDir: safeContentDir,
          canonicalBaseUrl: 'https://example.com',
          defaultAuthor: 'Tester',
        },
      ],
    });

    try {
      // Test HTTP path traversal attempt
      const res = await new Promise<{ statusCode: number; data: string }>((resolve, reject) => {
        const req = http.get(
          `${cms.url}/api/v1/entries/testpub/..%2F..%2Fsecret.md`,
          (r) => {
            let data = '';
            r.on('data', (c) => (data += c));
            r.on('end', () => resolve({ statusCode: r.statusCode || 500, data }));
          },
        );
        req.on('error', reject);
      });

      expect(res.statusCode).toBe(403);
      expect(JSON.parse(res.data).error).toMatch(/Security Violation/);
    } finally {
      await cms.close();
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  // Vector 7: Cyclic Wikilink & Transclusion Recursion Defense
  it('Hostile Vector 7: Circular transclusions (A -> B -> A) do not blow the call stack', () => {
    const tempVault = fs.mkdtempSync(path.join(os.tmpdir(), 'obsidian-cycle-test-'));

    try {
      const fileA = path.join(tempVault, 'Alpha.md');
      const fileB = path.join(tempVault, 'Beta.md');

      // Alpha includes Beta, Beta includes Alpha
      fs.writeFileSync(fileA, '# Alpha\n\n![[Beta]]\n', 'utf8');
      fs.writeFileSync(fileB, '# Beta\n\n![[Alpha]]\n', 'utf8');

      const rawAlpha = fs.readFileSync(fileA, 'utf8');

      // Calling resolution must not crash or infinite-recurse
      expect(() => {
        const resolved = resolveVaultTransclusions(rawAlpha, tempVault, new Set(['alpha']));
        expect(resolved).toContain('Circular transclusion detected and blocked: `[[Alpha]]`');
        expect(resolved).toContain('# Beta');
      }).not.toThrow();
    } finally {
      fs.rmSync(tempVault, { recursive: true, force: true });
    }
  });

  // Vector 8: Concurrent Dual-Writer Atomic Staging & Concurrency Mutex
  it('Hostile Vector 8: Rapid parallel writes do not corrupt or truncate files', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'concurrency-mutex-test-'));
    const testFile = path.join(tempDir, 'target-article.md');
    const mutex = new FileLockMutex();

    try {
      const payloadCounts = 10;
      const writes = Array.from({ length: payloadCounts }, (_, i) => {
        const content = `---
title: "Article Revision ${i}"
publishDate: "2026-10-25"
---
Revision ${i} Body Content. Repeated string: ${'A'.repeat(5000)}
`;
        return mutex.writeAtomic(testFile, content);
      });

      await Promise.all(writes);

      // Verify file is fully intact, readable, and parses cleanly
      const finalRaw = fs.readFileSync(testFile, 'utf8');
      expect(finalRaw.length).toBeGreaterThan(5000);
      const parsed = parseEditorialDocument(finalRaw, { validator: defaultArticleValidator });
      expect(parsed.frontmatter.title).toMatch(/Article Revision \d+/);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  // Vector 9: Clean CMS Daemon Teardown Without Zombie Ports
  it('Hostile Vector 9: Server destroys active sockets and immediately releases port on close()', async () => {
    const cms = await startCmsLocalServer({ port: 0 });
    const port = cms.port;
    expect(cms.server.listening).toBe(true);

    // Make a request and verify server responds
    const res = await new Promise<number>((resolve, reject) => {
      http.get(`${cms.url}/api/v1/health`, (r) => {
        resolve(r.statusCode || 0);
      }).on('error', reject);
    });
    expect(res).toBe(200);

    // Teardown
    await cms.close();
    expect(cms.server.listening).toBe(false);

    // Attempting to connect to released port must fail immediately with ECONNREFUSED
    await expect(
      new Promise((_, reject) => {
        const req = http.get(`http://127.0.0.1:${port}/api/v1/health`);
        req.on('error', reject);
      }),
    ).rejects.toThrow();
  });

  // Vector 10: Notion Block AST & Property Parsing Resilience Against Malformed Data
  it('Hostile Vector 10: Ingests malformed / rich-text-polluted Notion JSON without crashing', () => {
    const adversarialNotionPayload = {
      id: 'abc-123',
      properties: {
        Name: {
          type: 'title',
          title: [
            {
              type: 'text',
              plain_text: 'Adversarial Notion Article',
              annotations: { bold: true, italic: true },
            },
          ],
        },
        Author: {
          type: 'people',
          people: [{ name: 'Dr. Jane Doe' }],
        },
        Cadence: {
          type: 'select',
          select: { name: 'field-report' },
        },
        Tags: {
          type: 'multi_select',
          multi_select: [{ name: 'Resilience' }, { name: 'Systems' }],
        },
        '# MalformedComment': {
          invalid: true,
        },
      },
      blocks: [
        {
          type: 'callout',
          callout: {
            rich_text: [{ plain_text: 'Critical field note' }],
            icon: { emoji: '⚠️' },
          },
        },
        {
          type: 'code',
          code: {
            rich_text: [{ plain_text: 'console.log("hello");' }],
            language: 'typescript',
          },
        },
      ],
    };

    const ingested = normalizeNotionDocument(adversarialNotionPayload);
    expect(ingested.title).toBe('***Adversarial Notion Article***');
    expect(ingested.author).toBe('Dr. Jane Doe');
    expect(ingested.cadence).toBe('field-report');
    expect(ingested.topics).toEqual(['resilience', 'systems']);
    expect(ingested.body).toContain('> [!NOTE]\n> ⚠️ Critical field note');
    expect(ingested.body).toContain('```typescript\nconsole.log("hello");\n```');
  });
});
