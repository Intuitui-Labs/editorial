# 05. Agentic Publishing & Autonomous Editorial Pipelines

> **Category:** AI Agent Workflows, MCP Servers, Generative UI & Autonomous Syndication  
> **Ecosystem Context:** Transitioning from manual CMS data entry to autonomous, agentic editorial systems.

---

## 1. The Paradigm Shift: From Human GUI to Autonomous Agent

Traditional CMS design was built around human clicks: form fields, WYSIWYG toolbars, and "Save as Draft" buttons.

In an **Agentic Publishing Architecture**, content creation, research, fact-checking, translation, and syndication are executed collaboratively by AI coding agents and human reviewers.

```
[Agent Draft Generation]
         │
         ▼
[Automated Gate: Schema + Rights + Provenance Validation]
         │
         ▼ (Pass)
[Git Commit & Branch Staging / PR Creation]
         │
         ▼ (Human / CI Merge)
[Static Build & Canonical Deployment]
         │
         ▼
[Deterministic Distribution Ledger & Social Dispatch (Postiz / Webhooks)]
```

---

## 2. Core Building Blocks of Agentic Editorial

### A. Model Context Protocol (MCP) in Editorial
* **What it is:** The open standard allowing LLMs to securely interface with external tools, databases, and filesystem resources.
* **Modern Examples:**
  * **EmDash CMS MCP Server:** Exposes ~60 tools directly at `/_emdash/api/mcp` for LLMs to query articles, modify tags, and upload media directly via natural language in Claude Desktop or IDEs.
  * **Workspace MCP Servers:** Agents can inspect repository ASTs, run unit tests, and query live database states before writing an article.

### B. Generative UI & Interactive Semantic Canvases
* Plain static Markdown is elevated into an interactive presentation surface:
  * **Admonitions & Callouts:** Syntactically validated callout containers (`> [!NOTE]`, `> [!TIP]`, `> [!WARNING]`, `> [!TLDR]`) parsed into semantic HTML/React nodes.
  * **Dynamic Entity Chips:** `[[speaker:dr-hans-wijayasuriya]]` rendering interactive biography popovers.
  * **Living Diagrams & Charts:** Mermaid.js, SVG statecharts, or Vega-Lite specs compiled at build time into interactive SVG graphics with zero client runtime overhead.
  * **Sidecar Interactive Views:** Embedding deep links (`sidecar://`) or isolated WebAssembly / Mol* 3D viewers that open side-by-side interactive panels while reading technical or scientific content.

### C. The 4 Stages of an End-to-End Autonomous Pipeline
1. **Draft Generation:** Agent compiles Markdown/JSON incorporating metadata (`workId`, author, license, topics, distribution channels).
2. **Review Gating:** 
   * Schema conformance check (Standard Schema v1).
   * Rights Agreement validation (verifying permitted publications and licensing terms).
   * Provenance timestamp grounding (extracting Git commit ancestry).
3. **Repository Persistence:** Agent commits the validated artifact to Git (or creates a Pull Request for human review).
4. **Idempotent Social Syndication:** Upon release/merge, an automated controller generates platform-tailored messages, applies character caps, stamps UTM tracking parameters, and dispatches via a deterministic idempotency ledger (`${eventId}:${channel}:${accountId}`) to prevent duplicate broadcasts.

---

## 3. How `@intuitui-labs/editorial` Powers Agentic Workflows

`@intuitui-labs/editorial` was engineered to be the ideal runtime for agentic publishing:

1. **CLI Scaffolding for Agents:**
   ```bash
   npx @intuitui-labs/editorial new --title "Autonomous Systems" --format md
   ```
2. **Headless State Machine (`DistributionController`):**
   * Can be driven programmatically by an AI agent or bound to any web UI.
   * Tracks character limits (280 for X, full for LinkedIn), manages UTM campaigns, and prevents unauthorized dispatches.
3. **Idempotency Keys (`${eventId}:${channel}:${accountId}`):**
   * Guaranteed safe execution for autonomous agents that run on background cron schedules or retry loops.
4. **Git Provenance Extraction:**
   * When an agent commits a file, `@intuitui-labs/editorial` reads Git metadata to automatically timestamp the article, requiring zero manual date management.
