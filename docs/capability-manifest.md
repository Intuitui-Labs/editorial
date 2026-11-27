# Canonical Capability Manifest & Strategic Landscape Evaluation

> **Package:** `@intuitui-labs/editorial`  
> **Classification:** Headless Editorial Publishing Contract, Git Provenance Engine & Omnichannel Syndication Router.  
> **Status:** Standardized & Generalized (0.1.2)

---

## 1. Executive Summary & Purpose

### What is `@intuitui-labs/editorial`?
`@intuitui-labs/editorial` is **not a monolithic CMS**, nor is it a visual drag-and-drop website builder. It is a **framework-agnostic, headless editorial domain engine** designed to bridge the gap between authoring surfaces (Obsidian, Notion, Markdown, AI coding agents) and multi-destination publishing targets (Astro, Next.js, LinkedIn, Postiz, X, Substack, RSS).

It codifies:
1. **Editorial Publishing Contracts**: Standardized validation for documents, metadata, rights, and taxonomies.
2. **Git-Native Provenance**: Deriving immutable publication and modification lifecycles from repository history.
3. **Idempotent Social Syndication**: A stateful dispatch engine with reviewer approval gates and duplicate prevention.
4. **Search Engine & Schema.org Semantics**: Structured JSON-LD metadata for modern search indexing.

```
┌────────────────────────────────────────────────────────┐
│               1. AUTHORING SURFACES                    │
│   Obsidian  •  Notion  •  AI Agents  •  TinaCMS / Git  │
└───────────────────────────┬────────────────────────────┘
                            │ (Markdown / Plaintext / JSON)
                            ▼
┌────────────────────────────────────────────────────────┐
│           2. @intuitui-labs/editorial                  │
│  • Multi-Format Parser & Standard Schema Validation    │
│  • Git Commit Provenance (Published / Modified Dates)  │
│  • Rights & Licensing Agreement Enforcement            │
│  • Distribution Controller (Review Gate + UTM Tags)    │
│  • Idempotency Ledger (evt:channel:account)            │
└───────────────┬────────────────────────┬───────────────┘
                │                        │
                ▼                        ▼
┌───────────────────────────────┐ ┌──────────────────────┐
│     3. WEB / PRESENTATION     │ │ 4. SOCIAL & SYNDIC   │
│  Astro / Next.js / SvelteKit  │ │ LinkedIn API         │
│  Schema.org JSON-LD           │ │ Postiz (Meta, X)     │
│  Provenance Colophon & Banner │ │ Substack / Medium    │
└───────────────────────────────┘ └──────────────────────┘
```

---

## 2. The 6 Canonical Capabilities

| Capability | Module | Problem Solved |
| :--- | :--- | :--- |
| **1. Multi-Format Ingestion** | [`schema.ts`](../src/schema.ts), [`validator.ts`](../src/validator.ts) | Parses `.md`, `.mdx`, `.txt`, `.json`, and `.html`. Works with Zod, Standard Schema (`~standard`), or zero-dependency fallback validators. |
| **2. Git Provenance Engine** | [`page-metadata.ts`](../src/page-metadata.ts) | Automatically extracts true first-commit (`published`) and latest-commit (`modified`) dates via `git log --follow`. Eliminates manual date management and database drift. |
| **3. Schema.org SEO Contracts** | [`page-metadata.ts`](../src/page-metadata.ts) | Deterministically generates Google-compliant JSON-LD (`@type: 'WebPage'`, author, datePublished, dateModified, license, canonicalUrl). |
| **4. Omnichannel Distribution Controller** | [`distribution-controller.ts`](../src/distribution-controller.ts), [`distribution.ts`](../src/distribution.ts) | Manages channel formatting (e.g. 280-char microblogging limits vs. full text), automated UTM injection, reviewer sign-off gate (`isReviewed: true`), and live dispatch to Postiz/LinkedIn. |
| **5. Idempotent Syndication Ledger** | [`domain.ts`](../src/domain.ts), [`distribution.ts`](../src/distribution.ts) | Enforces deterministic idempotency keys (`${eventId}:${channel}:${accountId}`) to prevent duplicate social broadcasts across multiple retries or redeployments. |
| **6. Headless Provenance Presentation** | [`provenance.ts`](../src/provenance.ts), [`ProvenanceBanner.astro`](../components/ProvenanceBanner.astro), [`ProvenanceColophon.astro`](../components/ProvenanceColophon.astro) | Framework-agnostic slot model for author attribution, reading time, license badges, and editorial cadences (`perennial`, `living-document`, `diagnostic`, `field-report`). |

---

## 3. Landscape Evaluation: Why Not Just Use Existing Tools?

Is `@intuitui-labs/editorial` doing critical orchestration, or is it redundant in a saturated CMS market?

### A. Why Not Direct Obsidian?
* **The Reality**: Obsidian is an outstanding local-first markdown editor.
* **The Gap**: Obsidian has no built-in knowledge of your web production environment. 
  * It lacks deterministic schema validation (preventing malformed frontmatter from breaking production builds).
  * Community sync plugins lack multi-destination social dispatching, reviewer sign-off gates, and idempotency protection.
* **The Synergy**: Obsidian is the **ideal input surface**. You write in Obsidian; `@intuitui-labs/editorial` validates the resulting file on commit, extracts Git provenance, and orchestrates distribution.

### B. Why Not Direct Notion?
* **The Reality**: Notion is widely used for collaborative team drafting.
* **The Gap**: 
  * Notion stores content in proprietary AST blocks, not standard Markdown.
  * Exporting from Notion into CMSs often leaves mangled HTML artifacts (e.g. `data-line="2"` and raw block wrapper tags visible on sites like `cbaforum.lk`).
  * Notion provides zero native Git provenance, has API rate limits, and does not provide sovereign, offline-first data ownership.
* **The Synergy**: Use Notion for human brainstorming; export to Markdown and let `@intuitui-labs/editorial` normalize, validate, and syndicate.

### C. Why Not WordPress? (The `cbaforum.lk` Case Study)
* **The Reality**: WordPress powers ~40% of the web and has thousands of plugins.
* **The Pitfalls**:
  * Heavy server-side PHP execution, fragile plugin updates, and slow Largest Contentful Paint (LCP).
  * Content authors paste from Notion or VS Code into Elementor, leading to dirty DOM trees, broken typography, and zero version-controlled pull requests.
  * Multi-channel social sharing requires complex third-party SaaS integrations that charge monthly fees and lack reviewer sign-off controls.
* **The Synergy**: With `@intuitui-labs/editorial`, static frameworks (Astro/Next.js) provide sub-second load times and zero hosting vulnerabilities, while the editorial package manages distribution.

### D. Why Not Headless CMSs (Sanity, Strapi, Contentful)?
* **The Reality**: These platforms offer excellent visual web dashboards.
* **The Pitfalls**:
  * Vendor lock-in, recurring monthly per-seat subscription fees, and database maintenance.
  * **None of them natively provide Git-commit-based provenance or built-in Postiz/LinkedIn syndication with idempotency keys.** Developers still have to write and maintain custom webhook glue.
  * Incompatible with pure offline-first agentic coding workflows where AI agents manipulate files directly via Git.

---

## 4. Competitive Matrix

| Capability | Monolithic CMS (WordPress / Ghost) | Headless Cloud CMS (Sanity / Contentful) | Direct Obsidian / Notion | `@intuitui-labs/editorial` |
| :--- | :---: | :---: | :---: | :---: |
| **Sovereign Git Storage (Zero Database)** | ❌ | ❌ | ⚠️ (Obsidian only) | ✅ Native Git |
| **Zero Hosting / Server Cost** | ❌ ($10-$50/mo) | ❌ ($0-$199/mo) | ✅ Local | ✅ $0 (Static/Edge) |
| **Git Commit Timestamp Provenance** | ❌ (DB timestamps) | ❌ (DB timestamps) | ❌ | ✅ Automated `git log` |
| **Agentic / AI Developer Compatibility** | ❌ (GUI dependent) | ⚠️ (API only) | ⚠️ (File only) | ✅ CLI + Schema + File |
| **Idempotent Multi-Channel Syndication** | ⚠️ (Fragile plugins) | ❌ (Custom code) | ❌ | ✅ Built-in Ledger |
| **Reviewer Embargo Gates** | ⚠️ (Draft/Publish) | ✅ Workflows | ❌ | ✅ Headless Controller |
| **Multi-Lingual Schema (si, ta, en, etc.)** | ⚠️ (Complex plugins) | ⚠️ (Paid add-on) | ❌ | ✅ First-class Schema |
| **Standard Schema (`~standard`) Compliant**| ❌ | ❌ | ❌ | ✅ Validated |

---

## 5. Strategic Conclusion: Orchestration, Not Redundancy

The landscape is indeed saturated with **editors** (Notion, Obsidian, Lexical) and **databases** (Sanity, Supabase, Strapi). 

However, **there is a severe absence of lightweight, sovereign editorial contracts that bridge Git repositories to the modern multi-channel social web.**

`@intuitui-labs/editorial` occupies this exact niche:
1. **Neutrality**: Authors can write in Obsidian, Notion, or Markdown.
2. **Sovereignty**: No recurring CMS subscription or proprietary database lock-in. Content lives safely in Git.
3. **Orchestration**: One reviewed commit automatically updates the static site, injects Schema.org JSON-LD, formats custom excerpts for LinkedIn and X, and pushes to Postiz with idempotent delivery guarantees.
