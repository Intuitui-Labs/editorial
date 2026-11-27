import { z } from 'zod';
import type {
  ContentKind,
  DistributionChannel,
  EditorialStatus,
  Language,
  Publication,
  SubmissionStatus,
  TranslationStatus,
} from './domain.js';
import {
  type SchemaValidator,
  type StandardSchemaV1,
  type ValidationResult,
  resolveValidator,
  defaultArticleValidator,
} from './validator.js';

export * from './validator.js';

export const publicationSchema = z.string().min(1, 'Publication cannot be empty');

export const languageSchema = z.string().min(2, 'Language code must be at least 2 characters').default('en');

export const contentKindSchema = z.enum([
  'original',
  'curated',
  'licensed',
  'guest',
  'translation',
]);

export const editorialStatusSchema = z.enum([
  'draft',
  'submitted',
  'in_review',
  'rights_review',
  'approved',
  'scheduled',
  'published',
  'withdrawn',
]);

export const submissionStatusSchema = z.enum([
  'submitted',
  'in_review',
  'rights_review',
  'approved',
  'rejected',
  'withdrawn',
]);

export const translationStatusSchema = z.enum([
  'not_applicable',
  'draft',
  'in_review',
  'approved',
]);

export const distributionChannelSchema = z.enum([
  'linkedin',
  'medium',
  'substack',
  'meta',
  'postiz',
  'rss',
]);

export const distributionPolicySchema = z.object({
  channels: z.array(distributionChannelSchema).default(['rss']),
  excerptOnly: z.array(distributionChannelSchema).default([]),
  utmCampaign: z.string().default('editorial'),
  permittedChannels: z.array(distributionChannelSchema).optional(),
});

export const articleFrontmatterSchema = z.object({
  title: z.string().min(1, 'Title cannot be empty'),
  subtitle: z.string().optional(),
  workId: z.string().min(1, 'Work ID is required'),
  contentKind: contentKindSchema.default('original'),
  authorId: z.string().optional(),
  author: z.string().default('Editorial Desk'),
  scribe: z.string().optional(),
  scribeNote: z.string().optional(),
  language: languageSchema.default('en'),
  topics: z.array(z.string()).default([]),
  publishDate: z.coerce.date(),
  updatedDate: z.coerce.date().optional(),
  readingTime: z.number().optional(),
  heroImage: z.string().optional(),
  canonicalUrl: z.string().url().optional(),
  license: z.string().default('CC BY-SA 4.0'),
  source: z.string().url().optional(),
  rightsAgreementId: z.string().optional(),
  translationOf: z.string().optional(),
  translationStatus: translationStatusSchema.default('not_applicable'),
  distribution: distributionPolicySchema.default({
    channels: ['rss'],
    excerptOnly: [],
    utmCampaign: 'editorial',
  }),
  draft: z.boolean().default(false),
});

export const authorFrontmatterSchema = z.object({
  displayName: z.string().min(1, 'Display name is required'),
  biography: z.string().default(''),
  email: z.string().email().optional(),
  websiteUrl: z.string().url().optional(),
  socialLinks: z.record(z.string(), z.string()).default({}),
  attributionName: z.string().optional(),
  draft: z.boolean().default(false),
});

export type ArticleFrontmatter = z.infer<typeof articleFrontmatterSchema>;
export type AuthorFrontmatter = z.infer<typeof authorFrontmatterSchema>;
export type DistributionPolicyConfig = z.infer<typeof distributionPolicySchema>;

import {
  type ParseOptions as CoreParseOptions,
  type ParsedEditorialDocument as CoreParsedEditorialDocument,
  type SupportedContentFormat,
  parseEditorialDocument as parseCore,
} from './validator.js';

export type { SupportedContentFormat };

export interface ParseOptions<T = ArticleFrontmatter> extends CoreParseOptions<T> {}
export interface ParsedEditorialDocument<T = ArticleFrontmatter> extends CoreParsedEditorialDocument<T> {}

/**
 * Headless multi-format document parser with Zod articleFrontmatterSchema adapter.
 * Adapts the hexagonal core parser from validator.ts with Zod defaults.
 */
export function parseEditorialDocument<T = ArticleFrontmatter>(
  rawContent: string,
  options?: ParseOptions<T> | SupportedContentFormat
): ParsedEditorialDocument<T> {
  const opts: ParseOptions<T> = typeof options === 'string' ? { hintFormat: options } : options || {};
  return parseCore<T>(rawContent, {
    ...opts,
    validator: opts.validator || (articleFrontmatterSchema as unknown as SchemaValidator<T>),
  }) as ParsedEditorialDocument<T>;
}
