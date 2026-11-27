import path from 'node:path';
import type { PublicationProfile } from '../studio.js';

export interface SveltiaCmsConfigOptions {
  backendName?: 'git-gateway' | 'github' | 'gitlab' | 'test-repo';
  localBackend?: boolean;
  mediaFolder?: string;
  publicFolder?: string;
}

/**
 * Generates a clean config.yml string for Sveltia CMS (and Decap CMS compatibility).
 * Sveltia CMS is a 100% client-side, zero-dependency Git-backed CMS SPA written in Svelte.
 */
export function generateSveltiaCmsConfig(
  publications: PublicationProfile[],
  workspaceRoot: string = process.cwd(),
  options: SveltiaCmsConfigOptions = {},
): string {
  const backendName = options.backendName || 'git-gateway';
  const localBackend = options.localBackend !== undefined ? options.localBackend : true;
  const mediaFolder = options.mediaFolder || 'public/images';
  const publicFolder = options.publicFolder || '/images';

  const lines: string[] = [
    `# Sveltia CMS / Decap CMS Configuration`,
    `# Generated automatically by @intuitui-labs/editorial`,
    `backend:`,
    `  name: ${backendName}`,
  ];

  if (localBackend) {
    lines.push(`local_backend: true`);
  }

  lines.push(`media_folder: "${mediaFolder}"`);
  lines.push(`public_folder: "${publicFolder}"`);
  lines.push(`collections:`);

  for (const pub of publications) {
    let relFolder = path.relative(workspaceRoot, pub.contentDir).replace(/\\/g, '/');
    if (relFolder.startsWith('./')) {
      relFolder = relFolder.slice(2);
    }

    lines.push(`  - name: "${pub.id}"`);
    lines.push(`    label: "${pub.name}"`);
    lines.push(`    folder: "${relFolder}"`);
    lines.push(`    create: true`);
    lines.push(`    slug: "{{slug}}"`);
    lines.push(`    fields:`);
    lines.push(`      - { label: "Article Title", name: "title", widget: "string" }`);
    lines.push(`      - { label: "Subtitle", name: "subtitle", widget: "string", required: false }`);
    lines.push(`      - { label: "Author", name: "author", widget: "string", default: "${pub.defaultAuthor || 'Editorial Desk'}" }`);
    lines.push(`      - { label: "Publish Date", name: "publishDate", widget: "datetime", date_format: "YYYY-MM-DD", time_format: false }`);
    lines.push(`      - { label: "Provenance Cadence", name: "cadence", widget: "select", options: ["living-document", "perennial", "diagnostic", "field-report", "archival"], default: "${pub.defaultCadence || 'living-document'}" }`);
    lines.push(`      - { label: "Language", name: "language", widget: "select", options: ["en", "si", "ta"], default: "${pub.defaultLanguage || 'en'}" }`);
    lines.push(`      - { label: "Topics", name: "topics", widget: "list" }`);
    lines.push(`      - { label: "Body", name: "body", widget: "markdown" }`);
  }

  return lines.join('\n') + '\n';
}

/**
 * Generates the turnkey, zero-dependency index.html for Sveltia CMS.
 * When served, it runs Sveltia CMS completely in-browser against local Git or GitHub.
 */
export function generateSveltiaCmsHtml(title: string = 'Editorial Studio'): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
    <!-- Sveltia CMS Single-File SPA from unpkg CDN -->
    <script src="https://unpkg.com/@sveltia/cms/dist/sveltia-cms.js" type="module"></script>
  </head>
  <body>
  </body>
</html>
`;
}
