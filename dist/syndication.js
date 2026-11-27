const allowedSyndicationTransitions = {
    draft: ['draft', 'pending_editorial_review', 'withdrawn'],
    pending_editorial_review: ['pending_editorial_review', 'rights_approved', 'approved', 'rejected', 'withdrawn'],
    rights_approved: ['rights_approved', 'approved', 'rejected', 'withdrawn'],
    approved: ['approved', 'withdrawn'],
    rejected: ['rejected', 'pending_editorial_review'],
    withdrawn: ['withdrawn', 'draft'],
};
export function canTransitionSyndication(from, to) {
    return allowedSyndicationTransitions[from].includes(to);
}
/**
 * In-memory registry for cross-syndicated articles with review gating.
 */
export const sharedSyndicationManifests = [];
export function registerSyndicationManifest(manifest) {
    const existingIdx = sharedSyndicationManifests.findIndex((m) => m.workId === manifest.workId);
    if (existingIdx !== -1) {
        sharedSyndicationManifests[existingIdx] = manifest;
    }
    else {
        sharedSyndicationManifests.push(manifest);
    }
}
export function clearSyndicationManifests() {
    sharedSyndicationManifests.length = 0;
}
export function getSyndicationManifest(workId) {
    return sharedSyndicationManifests.find((m) => m.workId === workId);
}
//# sourceMappingURL=syndication.js.map