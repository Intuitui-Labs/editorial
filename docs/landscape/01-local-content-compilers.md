# 01. Local Content Compilers & Schema Layer

> **Category:** Build-Time Content Transformers & Static Schema Collectors  
> **Ecosystem Context:** Replaces legacy Contentlayer for Next.js, Astro, and Vite-based content sites.

---

## 1. Landscape Overview

Local content compilers transform raw filesystem files (`.md`, `.mdx`, `.json`, `.yaml`) into strongly-typed, in-memory or build-time JSON collections. They operate at the boundary between disk storage and frontend components, moving computation to watch/build time so frontend frameworks import typed data modules just like npm packages.

```
FileSystem (.md, .mdx) ──► Content Compiler (AST + Schema) ──► Type-Safe Data Layer ──► React / Astro / Svelte
```

---

## 2. In-Depth Tool Analysis

### A. `@content-collections/core`
* **Architecture:** 
  * Framework-agnostic compiler designed for Vite, Next.js, Remix, and Astro.
  * Watches content directories, parses frontmatter and markdown body, runs validation, and generates a typed virtual package (`.content-collections/generated`) containing JSON caches and TypeScript declarations.
* **Standard Schema (`~standard`) Integration:**
  * First-class native support for **Standard Schema (`~standard`) v1**.
  * Does not couple to Zod. Developers can use `zod`, `valibot`, `arktype`, or custom spec-compliant validation routines.
* **Compilation Model vs SSGs:**
  * Traditional SSGs (Hugo, Jekyll, 11ty) couple content ingestion directly with HTML templating. `@content-collections` strictly decouples compilation into a headless data pipeline: it outputs typed JavaScript modules that downstream frameworks import just like standard dependencies.
* **Strengths:**
  * Clean decoupled architecture; minimal runtime footprint; fast incremental rebuilds via build tool plugins (e.g. `@content-collections/vite`).
* **Limitations / Boundaries:**
  * Strictly an ingestion target for local frontends.
  * **Zero distribution capability:** Has no social syndication, no Postiz/LinkedIn dispatchers, and no concept of outbound platforms.
  * **Zero Git provenance:** Relies on manual frontmatter dates or OS file stats; does not trace `git log --follow`.

### B. `velite`
* **Architecture:**
  * Static content compiler tailored for TypeScript projects that turns Markdown, MDX, YAML, and JSON into type-safe JSON assets. It runs a daemon/CLI watcher generating `.velite/` containing typed collections.
* **Zod Coupling & Build-Time Transforms (`s.*` helpers):**
  * Velite is heavily coupled to Zod, extending it through the `s.*` schema helper library:
    - `s.markdown()`: Compiles Markdown to static HTML at build time.
    - `s.mdx()`: Compiles MDX body into an executable JavaScript bundle/code string with embedded AST plugins (remark/rehype).
    - `s.toc()`: Automatically extracts heading hierarchies into a nested Table of Contents data tree during schema validation.
    - `s.slug()`, `s.isodate()`, `s.image()`: Automatically validates and asset-hashes referenced images/files.
* **Strengths:**
  * Highly expressive single-file configuration (`velite.config.ts`); rich built-in transformations eliminating manual remark/rehype boilerplate.
* **Limitations / Boundaries:**
  * **Zod Lock-in:** Unlike `@content-collections`, it does not support Standard Schema or Valibot; users must use Zod.
  * Confined strictly to building site assets. Zero editorial review gates, zero legal rights tracking, zero social publishing.

### C. `astro:content` (Astro 5+ Content Layer)
* **Architecture:**
  * In Astro 5+, the legacy filesystem-bound Content Collections were refactored into the **Astro Content Layer**. Collections are configured in `src/content.config.ts` via pluggable `loader` functions.
* **Loaders & Build Output:**
  * Built-in `glob()` loader (from `astro/loaders`): Scans directories for `.md`, `.mdx`, `.json`, `.yaml`.
  * Built-in `file()` loader: Loads single structured datasets.
  * Custom Loaders: Asynchronous generator/sync functions that fetch data from remote APIs (WordPress, Strapi, Notion, GitHub releases), inject entries into an internal SQLite/key-value store, and validate them against standard Zod schemas.
  * Rendering: Decoupled via `import { render } from 'astro:content'`.
* **Strengths:**
  * Unifies local markdown files and remote APIs into a single type-safe querying interface (`getCollection`, `getEntry`); built-in caching and asset hashing.
* **Limitations / Boundaries:**
  * **Astro Framework Lock-in:** Cannot be embedded into an isolated Next.js, SvelteKit, or standalone Node.js CLI service without Astro's compiler.
  * Purely an ingestion engine for Astro sites; zero outbound social syndication.

### D. `fumadocs` & `next-contentlayer2`
* **Fumadocs:** High-performance documentation engine built on React Server Components (RSC). Provides `fumadocs-core` (headless search, page tree navigation, TOC extraction) and `fumadocs-mdx` (native MDX loader compiling MDX with gray-matter, remark, and rehype). Supports full-text search (FlexSearch / Orama) out of the box.
* **`next-contentlayer2`:** Community-maintained drop-in fork of the abandoned Contentlayer project. Generates a `.contentlayer` cache of typed JSON files. While functional in Next.js App Router, it suffers from heavy build memory footprints and architectural stagnation.
* **Limitations:** Documentation-focused; lacks editorial concepts like cross-publication rights, translation review states, and syndication channels.

---

## 3. Comparison with `@intuitui-labs/editorial`

| Dimension | `content-collections` | `velite` | `astro:content` (Astro 5) | `@intuitui-labs/editorial` |
| :--- | :---: | :---: | :---: | :---: |
| **Primary Scope** | Static frontend data | Static frontend data | Framework content layer | Full lifecycle (Ingest ➔ Provenance ➔ Distribute) |
| **Standard Schema v1** | ✅ Supported | ❌ (Zod only) | ❌ (Astro Zod only) | ✅ Supported (`resolveValidator` + Hexagonal Port) |
| **Framework Agnostic** | ✅ | ✅ | ❌ (Astro only) | ✅ Universal (Next.js, Astro, Svelte, CLI, Node) |
| **Git Provenance Extraction** | ❌ | ❌ | ❌ | ✅ Automated `git log --follow` |
| **Social Distribution Engine** | ❌ | ❌ | ❌ | ✅ Postiz, LinkedIn, Meta, Substack |
| **Reviewer Gate & Ledger** | ❌ | ❌ | ❌ | ✅ Idempotent Memory/Persistent Ledger |

### Synthesis:
Local content compilers are **ingestion targets**. `@intuitui-labs/editorial` can sit alongside or feed into them, providing the missing Git provenance, legal rights tracking, and omnichannel social syndication that static site compilers intentionally omit.
