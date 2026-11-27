# 02. Social Media Schedulers & Distribution Engines

> **Category:** Multi-Network Social Distribution, Scheduling APIs & Outbound Gateways  
> **Ecosystem Context:** Moving content from internal publication to external public feeds (LinkedIn, X, Threads, Meta, Bluesky).

---

## 1. Landscape Overview

Social media schedulers provide unified API gateways to bypass the fragmented, rapidly changing OAuth APIs of social networks.

```
Author / CMS ──► Distribution Gateway ──► OAuth Hub ──► [LinkedIn, X, Threads, YouTube, Bluesky]
```

---

## 2. In-Depth Tool Analysis

### A. Postiz (by Gitroom) & `@postiz/node`
* **Architecture:**
  * Open-source, agentic social media management platform built on NestJS, Prisma, and Redis, with a Next.js frontend.
  * Programmatic REST endpoints at `/public/v1/posts`:
    - Supports `type: "now"`, `"schedule"`, or `"draft"`.
    - Accepts an array of target integration IDs and payload objects (`content`, `image`, platform-specific settings like Bluesky thread facets, X poll settings, LinkedIn visibility).
  * Official `@postiz/node` SDK and `n8n-nodes-postiz` community integration for automation.
* **Supported Networks:**
  * Connectors for 30+ networks: X (Twitter), LinkedIn, Reddit, Bluesky, Mastodon, Threads, YouTube, TikTok, Pinterest, and Instagram.
* **Strengths:**
  * 100% open-source, self-hostable (Docker/Railway); zero vendor lock-in; supports programmatic API keys and webhooks.
* **Limitations / Boundaries:**
  * Purely an outbound delivery channel.
  * Has zero awareness of repository files, Markdown frontmatter, or static site generators.
  * Does not calculate Git commit timestamps or generate Schema.org JSON-LD.
  * Does not natively manage pre-flight editorial review gates for source articles.

### B. Buffer
* **Architecture:**
  * Veteran SaaS scheduler with established REST API.
* **Strengths:**
  * Extremely reliable OAuth token refresh and stable uptime.
* **Limitations / Boundaries:**
  * Developer API access is heavily gated behind paid organizational plans, strict OAuth2 token lifetimes, and aggressive rate limits.
  * Proprietary, closed-source cloud SaaS; content must pass through Buffer's servers.
  * No integration with Git repositories or local Markdown workflows.

### C. Typefully
* **Architecture:**
  * Focused social writing and scheduling tool tailored specifically for X/Twitter threads and LinkedIn carousels.
* **Strengths:**
  * Exceptional writing UI for social copy; VHost analytics; AI rewrite suggestions.
* **Limitations / Boundaries:**
  * Closed SaaS; limited to microblogging platforms; cannot serve as a canonical publishing source for an independent website or blog.
  * Neither Buffer nor Typefully can inspect a Git repository, determine whether an article's Markdown source has been reviewed or committed, or verify canonical URL licensing before queueing a social blast.

---

## 3. Comparison with `@intuitui-labs/editorial`

| Dimension | `Postiz` (`@postiz/node`) | `Buffer` | `Typefully` | `@intuitui-labs/editorial` |
| :--- | :---: | :---: | :---: | :---: |
| **Primary Scope** | Social API execution | Social scheduling SaaS | Social draft & schedule | Editorial Contract & Syndication Router |
| **Open Source & Self-Hostable** | ✅ | ❌ | ❌ | ✅ Pure npm library |
| **Git & Markdown Awareness** | ❌ | ❌ | ❌ | ✅ Ingests .md/.txt/.json frontmatter |
| **Automated UTM Campaign Tags** | ⚠️ (Manual in post) | ⚠️ (Basic SaaS) | ⚠️ | ✅ Injected deterministically per channel |
| **Reviewer Sign-off Gate** | ❌ (Instant or date) | ❌ | ❌ | ✅ `isReviewed: true` programmatic gate |
| **Deterministic Idempotency Ledger** | ❌ (Client must manage) | ❌ | ❌ | ✅ `${eventId}:${channel}:${account}` |

### Synthesis:
`Postiz` is the **ideal execution adapter** for `@intuitui-labs/editorial`. Rather than competing with Postiz, `@intuitui-labs/editorial` includes [`createPostizAdapter`](../../src/distribution.ts), allowing developers to write articles in Git, enforce review sign-offs, and dispatch directly to Postiz with zero duplicate dispatches.
