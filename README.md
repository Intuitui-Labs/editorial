<p align="center">
  <a href="https://www.npmjs.com/package/@intuitui-labs/editorial">
    <img src="https://img.shields.io/npm/v/@intuitui-labs/editorial.svg?style=flat-square&color=black" alt="npm version" />
  </a>
  <a href="https://github.com/Intuitui-Labs/editorial/actions/workflows/ci.yml">
    <img src="https://img.shields.io/github/actions/workflow/status/Intuitui-Labs/editorial/ci.yml?branch=main&style=flat-square" alt="build status" />
  </a>
  <a href="https://bundlephobia.com/package/@intuitui-labs/editorial">
    <img src="https://img.shields.io/bundlephobia/minzip/@intuitui-labs/editorial?style=flat-square&color=blue" alt="bundle size" />
  </a>
  <a href="https://github.com/Intuitui-Labs/editorial/blob/main/LICENSE">
    <img src="https://img.shields.io/npm/l/@intuitui-labs/editorial?style=flat-square&color=green" alt="license" />
  </a>
  <a href="https://standardschema.dev/">
    <img src="https://img.shields.io/badge/Standard--Schema-compliant-6366f1?style=flat-square" alt="standard schema" />
  </a>
  <a href="https://vitest.dev/">
    <img src="https://img.shields.io/badge/tested%20with-vitest%20v5-729B1B?style=flat-square" alt="vitest 5" />
  </a>
  <a href="https://www.npmjs.com/package/@intuitui-labs/editorial">
    <img src="https://img.shields.io/npm/types/@intuitui-labs/editorial?style=flat-square" alt="types" />
  </a>
</p>

# @intuitui-labs/editorial

> [!NOTE]
> **Repository Status: Stalled (2026-11-27)**  
> Active development on this repository is paused indefinitely because the primary maintainer is unavailable (bus factor).

> **Provider-neutral, headless editorial publishing contracts, multi-format ingestion (.md, .txt, .json), Git provenance, and distribution ledger.**

[![Version](https://img.shields.io/badge/version-0.1.0-blue.svg)](package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

---

## 1. What is this package?

`@intuitui-labs/editorial` is a **framework-agnostic headless editorial domain engine**. It is not tied to Astro, Next.js, or any single framework.

It provides:
1. **Multi-Format Content Ingestion**: Native parsing for **Markdown (`.md`)**, **MDX (`.mdx`)**, **Plain Text (`.txt`)**, **JSON bundles (`.json`)**, and **HTML**.
2. **Canonical Zod Schemas**: Pure validation for articles, authors, rights agreements, and distribution policies.
3. **Headless Distribution Controller**: Manages channel formatting (LinkedIn, Postiz, X/Meta, Medium, Substack), UTM parameters, excerpt truncation, and reviewer gates without UI framework lock-in.
4. **Git Provenance & Schema.org Metadata**: Automatically extracts first-commit (published) and latest-commit (modified) timestamps from Git across multiple frameworks (`src/pages`, `app/`, `pages/`, `src/routes`, `content/`).
5. **Syndication Ledger & Postiz Bridge**: Deduplicates outbound dispatches with deterministic idempotency keys (`evt-1:postiz:main`) and dispatches to Postiz, LinkedIn, or custom webhooks.
6. **Built-in Scaffolding CLI**: Generate schema-valid articles in `.md`, `.txt`, or `.json` with one command.

---

## 2. Framework-Agnostic Usage (Truly Headless)

### In Next.js (App Router / Server Components)

Validate Markdown, MDX, or Plain Text frontmatter using the canonical Zod schema:

```typescript
import { parseEditorialDocument } from '@intuitui-labs/editorial/schema';
import fs from 'fs';

export async function getArticle(slug: string) {
  const raw = fs.readFileSync(`content/journal/${slug}.md`, 'utf8');
  // Works seamlessly with .md, .txt, or .json
  const { frontmatter, body, format } = parseEditorialDocument(raw);
  return { frontmatter, body, format };
}
```

### In React / Svelte / Vue / Web Components (Headless Distribution UI)

Use the `DistributionController` to build custom social syndication panels:

```typescript
import { DistributionController } from '@intuitui-labs/editorial/controller';

const controller = new DistributionController({
  article: {
    title: 'The Future of Sovereign Publishing',
    summary: 'Moving beyond centralized, extractive distribution platforms.',
    url: 'https://example.com/journal/future-of-publishing',
    topics: ['technology', 'publishing'],
  },
  utmCampaign: 'journal-autumn-2026',
});

// Subscribe to reactive state updates (for React useState, Svelte rune, Vue ref):
controller.subscribe((state) => {
  console.log('Channel:', state.activeChannel);
  console.log('Post Text:', state.postText);
  console.log('Can Dispatch:', state.canDispatch); // requires isReviewed=true
});

// Reviewer signs off:
controller.setReviewed(true);

// Dispatch to Postiz or clipboard:
await controller.dispatch();
```

---

## 3. End-to-End Workflow: Visual Edit ➔ Git ➔ Social Pre-Flight

```
┌──────────────────────────────┐     ┌────────────────────────────┐     ┌───────────────────────────────┐
│ 1. Visual Edit (Keystatic)   │ ──► │ 2. Git Commit (Auto-Dates) │ ──► │ 3. Pre-Flight Review & Social │
│ • Notion-style rich editor   │     │ • git log --follow stamps  │     │ npx @intuitui-labs/editorial  │
│ • No raw YAML fighting       │     │   published & modified     │     │ review content/article.md     │
└──────────────────────────────┘     └────────────────────────────┘     └───────────────────────────────┘
```

### A. Generate Turnkey Keystatic Visual Editor
Generate a zero-database local Notion-style editor configuration:
```bash
npx @intuitui-labs/editorial keystatic
```
Run `@keystatic/core` locally to write and edit articles visually—saving directly to your repository's Markdown files.

### B. Pre-Flight Review & Social Post Preparation
Validate frontmatter, extract Git timestamps, generate Schema.org JSON-LD, and preview formatted LinkedIn & X posts with UTM links:
```bash
npx @intuitui-labs/editorial review content/journal/my-article.md
```

### C. Local CMS Daemon & Omni-Source Ingestion Pipeline

Instead of hand-crafting forms, spin up turnkey local file-editing CMS interfaces (Sveltia CMS / Decap CMS backend, Keystatic) or ingest directly from Obsidian vaults and Notion:

```bash
# Spin up local in-browser CMS daemon (zero Git token friction, local Git-gateway API)
npx @intuitui-labs/editorial cms serve --port 4242

# Ingest Notion page/database JSON payload into Standard Schema frontmatter
npx @intuitui-labs/editorial ingest notion --file payload.json --pub intuitui

# Ingest Obsidian note (with cycle-protected transclusion resolution & wikilink extraction)
npx @intuitui-labs/editorial ingest obsidian --file Note.md --vault ./vault

# Analyze Obsidian vault link graph and identify orphan notes
npx @intuitui-labs/editorial vault crawl --vault ./vault

# Generate presets for external CMS tools
npx @intuitui-labs/editorial connector frontmatter-cms
npx @intuitui-labs/editorial connector keystatic
npx @intuitui-labs/editorial connector sveltia
```

### D. Article Scaffolding CLI

Generate schema-compliant documents in any format:

```bash
# Markdown (.md)
npx @intuitui-labs/editorial new --title "Sovereign Systems" --format md

# Plain Text (.txt)
npx @intuitui-labs/editorial new --title "Field Note" --format txt

# JSON Bundle (.json)
npx @intuitui-labs/editorial new --title "API Story" --format json
```

---

## 4. Postiz & Social Media Distribution

```typescript
import { createPostizAdapter, dispatchArticlePublished, MemoryDistributionLedger } from '@intuitui-labs/editorial';

const postiz = createPostizAdapter({
  baseUrl: process.env.POSTIZ_API_URL || 'https://postiz.your-domain.com',
  apiKey: process.env.POSTIZ_API_KEY!,
  integrationIds: ['linkedin-id', 'twitter-id'],
});

const ledger = new MemoryDistributionLedger();

const deliveries = await dispatchArticlePublished({
  event: publishedEvent,
  article: { title: 'Title', text: 'Summary' },
  accountIds: { postiz: 'main' },
  ledger,
  adapters: { postiz },
  now: new Date().toISOString(),
});
```

## Documentation
- [Canonical Capability Manifest & Strategic Landscape Evaluation](docs/capability-manifest.md)
- [Saturated Publishing & CMS Landscape Evaluation (5 Sector Reports)](docs/landscape/README.md)
- [Testing Specifications & Evidence Protocol](docs/testing.md)
- [NPM Publishing Guide](docs/publishing.md)
- [Badges, Metrics & Quality Signals Landscape](docs/badges-and-metrics.md)
