import { config, fields, collection } from '@keystatic/core';

export default config({
  storage: {
    kind: 'local',
  },
  collections: {
    posts: collection({
      label: 'Editorial Posts',
      slugField: 'title',
      path: 'src/content/journal/*',
      entryLayout: 'content',
      format: { contentField: 'content' },
      schema: {
        title: fields.slug({ name: { label: 'Title' } }),
        subtitle: fields.text({ label: 'Subtitle / Excerpt', multiline: true }),
        author: fields.text({ label: 'Author', defaultValue: 'Editorial Desk' }),
        publishDate: fields.date({ label: 'Publish Date', defaultValue: { kind: 'today' } }),
        topics: fields.array(fields.text({ label: 'Topic' }), { label: 'Topics', itemLabel: props => props.value }),
        heroImage: fields.text({ label: 'Hero Image URL' }),
        canonicalUrl: fields.url({ label: 'Canonical URL' }),
        license: fields.text({ label: 'License', defaultValue: 'CC BY-SA 4.0' }),
        distribution: fields.object({
          channels: fields.multiselect({
            label: 'Distribution Channels',
            options: [
              { label: 'LinkedIn', value: 'linkedin' },
              { label: 'Postiz (X/Meta/Threads)', value: 'postiz' },
              { label: 'RSS Feed', value: 'rss' },
            ],
            defaultValue: ['rss', 'linkedin', 'postiz'],
          }),
          utmCampaign: fields.text({ label: 'UTM Campaign' }),
        }),
        content: fields.markdoc({ label: 'Content' }),
      },
    }),
  },
});
