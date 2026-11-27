# 03. Headless CMS Platforms

> **Category:** Decoupled Database-Backed Content Hubs & API Platforms  
> **Ecosystem Context:** Traditional backend API providers (Payload CMS, Strapi, Sanity, Directus, Contentful).

---

## 1. Landscape Overview

Headless CMSs decouple the content database and editorial management UI from the presentation frontend. They serve structured content over REST or GraphQL APIs to websites, mobile apps, and digital signage.

```
Editor GUI ──► Headless CMS (Database + Auth + Webhooks) ──► JSON API ──► Next.js / Astro Frontend
```

---

## 2. In-Depth Tool Analysis

### A. Payload CMS (v3.x)
* **Architecture:**
  * Completely re-engineered for **Next.js App Router**. Executes as native Next.js route handlers and React Server Components inside the project (`app/(payload)/admin`).
  * Database-agnostic via adapters powered by **Drizzle ORM** (`@payloadcms/db-postgres`, `@payloadcms/db-sqlite`) and Mongoose (`@payloadcms/db-mongodb`).
* **Comparison to Git:**
  * Payload stores documents as relational or document rows. While it supports draft/publish versions and localization in database tables, it does not record content as Git commits. Version diffs exist inside database snapshots rather than standard Git trees.
* **Strengths:**
  * Code-first TypeScript schema configuration; seamless Local API (direct database queries inside Server Components without HTTP fetch overhead); visual block editor (Lexical-based); zero separate backend server required.
* **Limitations / Boundaries:**
  * **Database-bound:** Content resides in SQL/NoSQL databases, not in a Git repository.
  * Does not have Git commit-hash provenance.
  * Social distribution (e.g. posting to LinkedIn/X upon publish) must be custom-coded using `afterChange` collection hooks.

### B. Strapi (v5.x)
* **Architecture:**
  * Node.js-based headless CMS with a plugin-driven architecture.
* **Document Service API & Draft/Publish Rework:**
  * Strapi 5 retired the legacy Entity Service API in favor of the **Document Service API** (`strapi.documents(uid)`):
    - Stable `documentId` that unifies drafts, published versions, and internationalization locales under a single logical identifier.
    - Native lifecycle operations: `publish()`, `unpublish()`, `discardDraft()`.
    - Advanced query filters like `publicationFilter: 'modified'` to detect uncommitted drafts.
* **Strengths:**
  * Large plugin marketplace; granular role-based access control (RBAC); internationalization (i18n).
* **Limitations / Boundaries:**
  * Requires a running long-term Node.js server.
  * Content is not version-controlled in Git. Database migrations are required when schema changes.
  * Heavy overhead for simple blog or event websites.

### C. Sanity Studio & Contentful
* **Sanity Studio:**
  * Client-side React SPA querying the proprietary **Sanity Content Lake**. Content is queried via **GROQ** (Graph-Relational Object Queries) and GraphQL. Content bodies are stored as **Portable Text** (JSON AST of blocks, marks, and spans).
* **Contentful:**
  * Pioneer SaaS headless CMS. Exposes REST and GraphQL APIs with structured Rich Text JSON ASTs.
* **Lock-in & Pricing Realities:**
  * Both platforms enforce per-seat monthly billing, monthly API request caps, and storage thresholds that escalate steeply at enterprise tiers.
  * Data lives in closed cloud databases. Exporting content back to Markdown/MDX requires custom scrapers that transform AST blocks back into Markdown syntax.
  * Commits, branches, and offline-first developer workflows are not supported.

### D. Directus
* **Architecture:**
  * Dynamic data engine and API wrapper layered directly over an existing SQL database (PostgreSQL, MySQL, SQLite, MariaDB, CockroachDB, Oracle).
* **Mechanism:**
  * Dynamically reflects the database schema in real time, generating REST endpoints, GraphQL queries, and an admin UI without an intermediate ORM model.
* **Strengths:**
  * Zero database lock-in (if you remove Directus, your raw SQL database remains intact); excellent for general relational data administration.
* **Limitations / Boundaries:**
  * Not designed as an editorial publication system; lacks native Markdown frontmatter workflows, canonical licensing models, and social syndication ledgers.

---

## 3. Comparison with `@intuitui-labs/editorial`

| Dimension | `Payload CMS 3.x` | `Strapi 5` | `Sanity Studio` | `@intuitui-labs/editorial` |
| :--- | :---: | :---: | :---: | :---: |
| **Storage Medium** | PostgreSQL / SQLite | PostgreSQL / MySQL | Cloud Document Lake | Git Repository (.md, .txt, .json) |
| **Hosting Cost** | $10–$50/mo (VPS) | $10–$50/mo (VPS) | $0–$199+/mo SaaS | **$0** (Runs at build time / CI) |
| **Offline-First / Sovereign** | ❌ Requires DB | ❌ Requires DB | ❌ Cloud-only | ✅ Works fully offline in Git |
| **Git Provenance (`git log`)** | ❌ (DB timestamps) | ❌ (DB timestamps) | ❌ (Cloud history) | ✅ Automated commit tracking |
| **Out-of-the-Box Social Syndication** | ❌ (Custom code) | ❌ (Custom code) | ❌ (Custom code) | ✅ Built-in Postiz/LinkedIn |
| **Standard Schema (`~standard`)** | ❌ Custom schema | ❌ Custom schema | ❌ Custom schema | ✅ Standard Schema v1 |

### Synthesis:
Headless CMSs are designed for enterprise marketing teams requiring complex database relationships and multi-user web dashboards. `@intuitui-labs/editorial` targets **sovereign, Git-first editorial pipelines** where content is versioned in code, reviewed via PRs or CLI, and distributed across the web and social networks without monthly database fees.
