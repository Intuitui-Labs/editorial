# 04. Git-Based & Flat-File CMSs

> **Category:** Sovereign Git Editors & Static File Backends  
> **Ecosystem Context:** TinaCMS, Keystatic, EmDash CMS, Decap CMS, Front Matter CMS.

---

## 1. Landscape Overview

Git-based CMSs keep Markdown/MDX files directly inside the code repository. They provide visual web editing interfaces that commit directly to GitHub, GitLab, or local disk, ensuring zero database lock-in.

```
Visual Web Editor ──► Git Commit (Branch/PR) ──► Repository (.md/.mdx) ──► CI/CD Static Deploy
```

---

## 2. In-Depth Tool Analysis

### A. EmDash CMS
* **Architecture:**
  * Full-stack TypeScript CMS built natively on **Astro**, developed by Cloudflare team members.
  * Serverless architecture executing on **Cloudflare Workers**, **Cloudflare D1** (serverless SQL via Kysely), and **Cloudflare R2** (media storage).
  * **Sandboxed Worker Plugins:** Avoids traditional WordPress plugin vulnerabilities by executing third-party extensions in isolated Cloudflare Worker sandboxes (`workerd`) governed by strict capability manifests (e.g. `content:read`, `email:send`).
  * **Native MCP (Model Context Protocol) Server:** Built directly into the core CMS at `/_emdash/api/mcp`. Exposes ~60 native tools enabling autonomous AI agents (Claude, Codex, custom agents) to read documents, draft articles, upload assets, adjust taxonomies, and publish content programmatically.
  * WebAuthn passkey authentication.
* **Strengths:**
  * Modern architecture with zero legacy PHP cruft; native AI/agent accessibility via MCP; edge-native performance.
* **Limitations / Boundaries:**
  * Employs Cloudflare D1/Kysely rather than purely flat-file Git storage; tightly coupled to the Cloudflare serverless runtime and Astro ecosystem.
  * Does not provide an automated post-publish social syndication engine or multi-channel distribution state machine.

### B. TinaCMS
* **Architecture:**
  * Visual editing overlay for Git repositories.
  * Stores content as Markdown, MDX, or JSON in the repository. Operates an indexing layer (Tina Cloud or self-hosted backend) that ingests repository files, converts them into a queryable GraphQL AST database, and exposes typed queries (`postsConnection`).
  * Changes in the visual editor execute GraphQL mutations, which Tina serializes back into Markdown files and commits directly to a Git branch.
* **Strengths:**
  * Real-time visual side-by-side editing; schema-as-code (`tina/config.ts`); Git branch-based editorial staging.
* **Limitations / Boundaries:**
  * Requires a separate indexing infrastructure or TinaCloud subscription to serve GraphQL queries efficiently; high setup complexity.
  * Zero outbound social media syndication or Git provenance timeline extraction.

### C. Keystatic (by Thinkmill)
* **Architecture:**
  * Framework-agnostic local-first Git CMS designed for Next.js, Astro, and Remix.
  * Stores content directly as Markdown, MDX, **Markdoc**, JSON, or YAML inside the local repository. Content collections and singletons are defined purely in TypeScript (`keystatic.config.ts`).
* **Dual Operation Modes:**
  * *Local Mode:* Operates during development (`localhost:3000/keystatic`), writing directly to the host filesystem.
  * *GitHub Mode:* In production deployments (Vercel, Cloudflare, Netlify), authenticates via GitHub OAuth and writes commits directly via the GitHub REST API.
* **Strengths:**
  * **Zero database infrastructure cost:** 100% flat files in your repository; zero monthly cloud fees; clean TypeScript schema definitions.
* **Limitations / Boundaries:**
  * Purely an editing GUI for repository files.
  * Has no concept of distribution channels, reviewer gates for social posts, or UTM campaign tracking.

### D. Decap CMS (formerly Netlify CMS)
* **Architecture:**
  * Client-side single-page application loaded from a static `admin/index.html` file, configured via a monolithic `config.yml`.
  * Relies on Netlify Identity and Git-Gateway (or GitHub OAuth) to make client-side commits directly to GitHub via browser fetch requests.
* **Status:**
  * Mature, but largely in maintenance mode with slow feature evolution compared to Keystatic and TinaCMS.

---

## 3. Comparison with `@intuitui-labs/editorial`

| Dimension | `EmDash CMS` | `TinaCMS` | `Keystatic` | `@intuitui-labs/editorial` |
| :--- | :---: | :---: | :---: | :---: |
| **Primary Scope** | Serverless Astro CMS | Visual Git CMS | Local-first Git GUI | Headless Contract & Syndication Router |
| **Storage Engine** | Cloudflare D1 (SQL) / R2 | Git via GraphQL | Pure Git Flat Files | Pure Git Flat Files |
| **GUI Provided** | ✅ Full Admin Panel | ✅ Visual In-Page | ✅ Clean Admin Panel | ❌ Headless Controller (No GUI lock-in) |
| **AI / Agentic Interface** | ✅ Built-in MCP Server | ❌ | ❌ | ✅ CLI + Standard Schema + Domain Ports |
| **Social Distribution Ledger** | ❌ | ❌ | ❌ | ✅ Built-in Postiz/LinkedIn |
| **Git Provenance Extraction** | ❌ (DB dates) | ❌ | ❌ | ✅ Automated `git log --follow` |

### Synthesis:
Git-based CMSs like **Keystatic** or **TinaCMS** provide the **ideal visual writing GUI** for human editors. When paired with `@intuitui-labs/editorial`, human writers edit visually via Keystatic, and `@intuitui-labs/editorial` acts as the downstream build/CI/CD engine—validating frontmatter, stamping Git provenance, and dispatching approved posts to LinkedIn and Postiz.
