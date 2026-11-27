import type { ContentKind, Language, Publication, SubmissionStatus } from './domain';

export type SyndicationReviewStatus =
  | 'draft'
  | 'pending_editorial_review'
  | 'rights_approved'
  | 'approved'
  | 'rejected'
  | 'withdrawn';

export interface SharedJournalMetadata {
  title: string;
  subtitle: string;
  workId: string;
  contentKind: ContentKind;
  originPublication: Publication;
  authorId?: string;
  author: string;
  scribe: string;
  scribeNote?: string;
  language: Language;
  topics: ReadonlyArray<string>;
  publishDate: string; // ISO date string
  updatedDate?: string;
  readingTime?: number;
  heroImage?: string;
  canonicalUrl: string;
  license: string;
  source?: string;
  rightsAgreementId?: string;
}

export interface SharedSyndicationManifest {
  workId: string;
  slug: string;
  canonicalUrl: string;
  originPublication: Publication;
  syndicatedTo: ReadonlyArray<Publication>;
  pedagogicalTakeaways: Partial<Record<Publication, string>>;
  status: SyndicationReviewStatus;
  requestedBy?: string;
  approvedBy?: string;
  approvalNote?: string;
  updatedAt?: string;
}

const allowedSyndicationTransitions: Record<SyndicationReviewStatus, ReadonlyArray<SyndicationReviewStatus>> = {
  draft: ['draft', 'pending_editorial_review', 'withdrawn'],
  pending_editorial_review: ['pending_editorial_review', 'rights_approved', 'approved', 'rejected', 'withdrawn'],
  rights_approved: ['rights_approved', 'approved', 'rejected', 'withdrawn'],
  approved: ['approved', 'withdrawn'],
  rejected: ['rejected', 'pending_editorial_review'],
  withdrawn: ['withdrawn', 'draft'],
};

export function canTransitionSyndication(
  from: SyndicationReviewStatus,
  to: SyndicationReviewStatus,
): boolean {
  return allowedSyndicationTransitions[from].includes(to);
}

/**
 * In-memory registry for cross-syndicated articles with review gating.
 */
export const sharedSyndicationManifests: SharedSyndicationManifest[] = [];

export function registerSyndicationManifest(manifest: SharedSyndicationManifest): void {
  const existingIdx = sharedSyndicationManifests.findIndex((m) => m.workId === manifest.workId);
  if (existingIdx !== -1) {
    sharedSyndicationManifests[existingIdx] = manifest;
  } else {
    sharedSyndicationManifests.push(manifest);
  }
}

export function clearSyndicationManifests(): void {
  sharedSyndicationManifests.length = 0;
}

export function getSyndicationManifest(workId: string): SharedSyndicationManifest | undefined {
  return sharedSyndicationManifests.find((m) => m.workId === workId);
}
