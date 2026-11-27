import type { PublicationProfile } from '../studio.js';

/**
 * Keystatic Connector:
 * Generates type-safe Keystatic collection definitions for projects that want a local React-based visual CMS.
 */
export function generateKeystaticConfigForPublications(publications: PublicationProfile[]): string {
  const collectionsBlocks = publications
    .map((pub) => {
      return `    '${pub.id}': collection({
      label: '${pub.name} Articles',
      slugField: 'title',
      path: '${pub.contentDir.replace(/\\/g, '/')}/\*',
      entryLayout: 'content',
      format: { contentField: 'content' },
      schema: {
        title: fields.slug({ name: { label: 'Title' } }),
        subtitle: fields.text({ label: 'Subtitle / Excerpt', multiline: true }),
        author: fields.text({ label: 'Author', defaultValue: '${pub.defaultAuthor}' }),
        publishDate: fields.date({ label: 'Publish Date', defaultValue: { kind: 'today' } }),
        cadence: fields.select({
          label: 'Provenance Cadence',
          options: [
            { label: 'Living Document', value: 'living-document' },
            { label: 'Foundational Canon', value: 'perennial' },
            { label: 'Empirical Diagnostic', value: 'diagnostic' },
            { label: 'Field Dispatch', value: 'field-report' },
            { label: 'Archival Record', value: 'archival' },
          ],
          defaultValue: '${pub.defaultCadence || 'living-document'}',
        }),
        language: fields.select({
          label: 'Language',
          options: [
            { label: 'English (en)', value: 'en' },
            { label: 'Sinhala (si)', value: 'si' },
            { label: 'Tamil (ta)', value: 'ta' },
          ],
          defaultValue: '${pub.defaultLanguage || 'en'}',
        }),
        topics: fields.array(fields.text({ label: 'Topic' }), { label: 'Topics', itemLabel: props => props.value }),
        canonicalUrl: fields.url({ label: 'Canonical URL' }),
        license: fields.text({ label: 'License', defaultValue: '${pub.defaultLicense || 'CC BY-SA 4.0'}' }),
        distribution: fields.object({
          channels: fields.multiselect({
            label: 'Distribution Channels',
            options: [
              { label: 'LinkedIn', value: 'linkedin' },
              { label: 'Postiz (X / Threads)', value: 'postiz' },
              { label: 'RSS Feed', value: 'rss' },
            ],
            defaultValue: ['rss', 'linkedin', 'postiz'],
          }),
          utmCampaign: fields.text({ label: 'UTM Campaign' }),
        }),
        content: fields.markdoc({ label: 'Content' }),
      },
    }),`;
    })
    .join('\n\n');

  return `import { config, fields, collection } from '@keystatic/core';

export default config({
  storage: {
    kind: 'local',
  },
  collections: {
${collectionsBlocks}
  },
});
`;
}
