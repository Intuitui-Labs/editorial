# Saturated Publishing & CMS Landscape Evaluation

> **A Comprehensive Architectural Map of Modern Editorial Tools, Local Compilers, Social Schedulers, Headless CMSs, and Agentic Pipelines.**

---

## 1. The Landscape Matrix at a Glance

The modern editorial and publishing ecosystem spans five distinct architectural layers:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ 1. LOCAL COMPILERS      │ content-collections, velite, astro:content,       │
│                         │ fumadocs, next-contentlayer2                      │
├─────────────────────────┼───────────────────────────────────────────────────┤
│ 2. SOCIAL SCHEDULERS    │ Postiz (@postiz/node), Buffer, Typefully, Late    │
├─────────────────────────┼───────────────────────────────────────────────────┤
│ 3. HEADLESS CMS (DB)    │ Payload CMS 3.x, Strapi 5, Sanity, Contentful     │
├─────────────────────────┼───────────────────────────────────────────────────┤
│ 4. GIT / FLAT-FILE CMS  │ TinaCMS, Keystatic, EmDash CMS, Decap CMS         │
├─────────────────────────┼───────────────────────────────────────────────────┤
│ 5. AGENTIC EDITORIAL    │ Model Context Protocol (MCP), Generative UI,      │
│                         │ Claude / Codex autonomous publishers              │
└─────────────────────────────────────────────────────────────────────────────┘
                                  │
                                  ▼
      Where does @intuitui-labs/editorial fit?
      It is the **Unifying Hexagonal Contract & Syndication Router**.
```

---

## 2. Master Comparison Matrix

| Tool | Category | Storage | Schema Standard | Git Provenance | Social Syndication | Reviewer Gates | Hosting Cost |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **`@intuitui-labs/editorial`** | **Orchestrator** | **Git (.md/.json)** | **Standard Schema v1** | **✅ Automated** | **✅ Postiz/LinkedIn** | **✅ Yes** | **$0** |
| `content-collections` | Local Compiler | Local disk | Standard Schema v1 | ❌ | ❌ | ❌ | $0 |
| `velite` | Local Compiler | Local disk | Zod custom | ❌ | ❌ | ❌ | $0 |
| `astro:content` | Local Compiler | Local disk | Astro Zod | ❌ | ❌ | ❌ | $0 |
| `Postiz` | Social Gateway | PostgreSQL | REST API | ❌ | ✅ 30+ networks | ⚠️ Date only | Self-host / $ |
| `Buffer` | Social SaaS | Cloud DB | REST API | ❌ | ✅ Social APIs | ⚠️ Basic | $6–$120/mo |
| `Payload CMS 3.x` | Headless CMS | Postgres/SQLite | TypeScript AST | ❌ | ❌ (Custom code) | ✅ Workflows | $10–$50/mo |
| `Strapi 5` | Headless CMS | Postgres/MySQL | JSON Schemas | ❌ | ❌ (Custom code) | ✅ Workflows | $10–$50/mo |
| `Sanity Studio` | Cloud CMS | Cloud Lake | Sanity Schema | ❌ | ❌ (Custom code) | ✅ Workflows | $0–$199+/mo |
| `TinaCMS` | Git CMS | Git via GraphQL | Tina Schema | ❌ | ❌ | ⚠️ Branch PR | $0–$29/mo |
| `Keystatic` | Git CMS | Pure Git | TypeScript Schema | ❌ | ❌ | ⚠️ Branch PR | $0 |
| `EmDash CMS` | Astro CMS | Cloudflare D1 | TypeScript Schemas| ❌ | ❌ | ⚠️ Draft/Pub | Edge/Serverless |

---

## 3. Detailed Sector Reports

For deep architectural analyses, trade-offs, and integration patterns, see the sector documents:

1. [**01. Local Content Compilers & Schema Layer**](01-local-content-compilers.md) (`content-collections`, `velite`, `astro:content`, `fumadocs`)
2. [**02. Social Media Schedulers & APIs**](02-social-media-schedulers.md) (`Postiz`, `@postiz/node`, `Buffer`, `Typefully`)
3. [**03. Headless CMS Platforms**](03-headless-cms.md) (`Payload CMS 3.x`, `Strapi 5`, `Sanity Studio`, `Directus`, `Contentful`)
4. [**04. Git-Based & Flat-File CMSs**](04-git-based-and-flat-file-cms.md) (`TinaCMS`, `Keystatic`, `EmDash CMS`, `Decap CMS`)
5. [**05. Agentic Publishing & Autonomous Editorial Pipelines**](05-agentic-publishing-and-autonomous-editorial.md) (MCP Servers, Generative UI, Autonomous Schedulers)

---

## 4. Architectural Synthesis: Why `@intuitui-labs/editorial` is Not Redundant

The market is saturated with **visual editors** and **cloud databases**. 

However:
* If you write in Git (via Keystatic, Obsidian, or an AI agent), **no tool extracts Git commit history into verifiable provenance dates and Schema.org JSON-LD.**
* If you publish an article, **no tool formats channel-tailored social summaries (280-char X vs. LinkedIn) with automated UTM parameters and human reviewer gates without third-party SaaS fees.**
* If you use Standard Schema (Valibot or ArkType), **traditional static site CMSs force you into Zod lock-in.**

`@intuitui-labs/editorial` provides the **pure, zero-dependency hexagonal contract** that links these disparate layers together.
