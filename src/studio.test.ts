import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  startEditorialStudio,
  computeArticleReview,
  loadPublicationProfiles,
  savePublicationProfiles,
  type PublicationProfile,
  type EditorialStudioInstance,
} from './studio.js';

describe('Sovereign Multi-Publication Editorial Studio', () => {
  let tmpDir: string;
  let pubDir1: string;
  let pubDir2: string;
  let configPath: string;
  let studio: EditorialStudioInstance;
  let studioPort: number;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'editorial-studio-test-'));
    pubDir1 = path.join(tmpDir, 'intuitui-content');
    pubDir2 = path.join(tmpDir, 'edlove-content');
    configPath = path.join(tmpDir, 'editorial.config.json');

    fs.mkdirSync(pubDir1, { recursive: true });
    fs.mkdirSync(pubDir2, { recursive: true });

    const profiles: PublicationProfile[] = [
      {
        id: 'intuitui-test',
        name: 'Intuitui Labs Test',
        contentDir: pubDir1,
        canonicalBaseUrl: 'https://intuituilabs.studio/journal',
        defaultAuthor: 'Intuitui Systems',
        defaultLanguage: 'en',
        defaultCadence: 'living-document',
      },
      {
        id: 'edlove-test',
        name: 'EdLove Test',
        contentDir: pubDir2,
        canonicalBaseUrl: 'https://edlove.org/essays',
        defaultAuthor: 'EdLove Working Group',
        defaultLanguage: 'en',
        defaultCadence: 'perennial',
      },
    ];

    savePublicationProfiles(configPath, profiles);

    // Boot studio on dynamic port
    studioPort = 4250 + Math.floor(Math.random() * 500);
    studio = await startEditorialStudio({
      port: studioPort,
      configFile: configPath,
      publications: profiles,
      rootDir: tmpDir,
    });
  });

  afterAll(async () => {
    if (studio) {
      await studio.close();
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error on Windows
    }
  });

  it('serves the studio web app at / with zero external framework dependencies', async () => {
    const res = await fetch(`http://127.0.0.1:${studio.port}/`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('Editorial Studio');
    expect(html).toContain('Collaborative Human + AI');
  });

  it('lists configured publication profiles at /api/publications', async () => {
    const res = await fetch(`http://127.0.0.1:${studio.port}/api/publications`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.publications).toHaveLength(2);
    expect(data.publications[0].id).toBe('intuitui-test');
    expect(data.publications[1].id).toBe('edlove-test');
  });

  it('saves an article to the specified publication and keeps publications isolated', async () => {
    // 1. Save to Intuitui
    const saveRes1 = await fetch(`http://127.0.0.1:${studio.port}/api/article`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pub: 'intuitui-test',
        filename: 'systems-thinking.md',
        title: 'Systems Thinking in Sri Lanka',
        body: '## Ground Realities\n\nDirect observation of field workflows.',
        frontmatter: {
          subtitle: 'An introduction to systems sensemaking.',
          cadence: 'diagnostic',
          topics: ['systems', 'field-research'],
        },
      }),
    });
    expect(saveRes1.status).toBe(200);
    const saveJson1 = await saveRes1.json();
    expect(saveJson1.success).toBe(true);
    expect(saveJson1.filename).toBe('systems-thinking.md');

    // 2. Verify file was written to pubDir1 and NOT to pubDir2
    expect(fs.existsSync(path.join(pubDir1, 'systems-thinking.md'))).toBe(true);
    expect(fs.existsSync(path.join(pubDir2, 'systems-thinking.md'))).toBe(false);

    // 3. Query /api/articles for intuitui-test
    const listRes1 = await fetch(`http://127.0.0.1:${studio.port}/api/articles?pub=intuitui-test`);
    const listData1 = await listRes1.json();
    expect(listData1.articles).toHaveLength(1);
    expect(listData1.articles[0].filename).toBe('systems-thinking.md');
    expect(listData1.articles[0].title).toBe('Systems Thinking in Sri Lanka');

    // 4. Query /api/articles for edlove-test (must be empty)
    const listRes2 = await fetch(`http://127.0.0.1:${studio.port}/api/articles?pub=edlove-test`);
    const listData2 = await listRes2.json();
    expect(listData2.articles).toHaveLength(0);
  });

  it('reads and parses saved articles via /api/article', async () => {
    const res = await fetch(`http://127.0.0.1:${studio.port}/api/article?pub=intuitui-test&filename=systems-thinking.md`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.frontmatter.title).toBe('Systems Thinking in Sri Lanka');
    expect(data.frontmatter.publication).toBe('intuitui-test');
    expect(data.frontmatter.cadence).toBe('diagnostic');
    expect(data.body).toContain('## Ground Realities');
  });

  it('hostile red-team: rejects path traversal attempts with 403 Forbidden', async () => {
    // Malicious directory traversal in GET
    const badGet = await fetch(`http://127.0.0.1:${studio.port}/api/article?pub=intuitui-test&filename=../../package.json`);
    expect(badGet.status).toBe(403);

    // Malicious directory traversal in POST
    const badPost = await fetch(`http://127.0.0.1:${studio.port}/api/article`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pub: 'intuitui-test',
        filename: '../hostile-breach.md',
        title: 'Exploit Attempt',
        body: 'Malicious payload',
      }),
    });
    expect(badPost.status).toBe(403);
    expect(fs.existsSync(path.join(tmpDir, 'hostile-breach.md'))).toBe(false);
  });

  it('computes on-demand pre-flight review via /api/review with UTM syndication copy', async () => {
    const res = await fetch(`http://127.0.0.1:${studio.port}/api/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Universal Sovereign Architecture',
        canonicalBaseUrl: 'https://gurudevi.org/dispatches',
        frontmatter: {
          subtitle: 'A guide to independent publishing without platform locks.',
          author: 'Gurudevi Archives',
          topics: ['sovereignty', 'editorial'],
        },
        body: 'Here is the full article text for review.',
      }),
    });
    expect(res.status).toBe(200);
    const review = await res.json();
    expect(review.structuredData['@type']).toBe('WebPage');
    expect(review.channels.linkedin.text).toContain('Universal Sovereign Architecture');
    expect(review.channels.linkedin.text).toContain('utm_source=linkedin');
    expect(review.channels.postiz.text).toContain('utm_source=postiz');
  });

  it('ingests messy rough notes into structured frontmatter & outline via /api/ingest', async () => {
    const rawNotes = `# Reimagining Rural Education Logistics
- Survey of 40 schools across Southern Province
- Disconnected textbook delivery routes
- Teacher training needs continuous living documentation
Need decentralized digital resource centers for 2026.`;

    const res = await fetch(`http://127.0.0.1:${studio.port}/api/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawNotes, pub: 'edlove-test' }),
    });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.title).toBe('Reimagining Rural Education Logistics');
    expect(data.topics).toContain('education');
    expect(data.body).toContain('## 1. Ground Realities & Core Observations');
    expect(data.body).toContain('Survey of 40 schools');
  });

  it('polishes markdown formatting and typography via /api/polish', async () => {
    const unpolished = `
# Title With Extra Blank Lines



* Bullet one
* Bullet two  

"Direct quote from community leader"
`;
    const res = await fetch(`http://127.0.0.1:${studio.port}/api/polish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: unpolished }),
    });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.polished).toContain('- Bullet one');
    expect(data.polished).toContain('> Direct quote from community leader');
    expect(data.wordCount).toBeGreaterThan(5);
  });

  it('coordinates live collaborative draft state between human and copilot via /api/draft', async () => {
    // 1. Copilot pushes structured draft
    const pushRes = await fetch(`http://127.0.0.1:${studio.port}/api/draft`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pubId: 'intuitui-test',
        title: 'Collaborative Systems Dispatch',
        body: 'Initial sketch researched by agent.',
        source: 'copilot',
        action: 'Agent generated initial outline',
      }),
    });
    expect(pushRes.status).toBe(200);

    // 2. Query draft
    const getRes = await fetch(`http://127.0.0.1:${studio.port}/api/draft`);
    const getData = await getRes.json();
    expect(getData.draft.title).toBe('Collaborative Systems Dispatch');
    expect(getData.draft.source).toBe('copilot');
    expect(getData.draft.log).toHaveLength(1);
    expect(getData.draft.log[0].action).toBe('Agent generated initial outline');
  });
});
