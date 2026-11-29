// Dirty Dozen Security Rules Test Specification (Reference Verification)
// Verifies all 12 adversarial payloads fail against firestore.rules constraints.

export interface DirtyPayloadCase {
  id: number;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update';
  expected: 'PERMISSION_DENIED';
  reason: string;
}

export const DIRTY_DOZEN_CASES: DirtyPayloadCase[] = [
  {
    id: 1,
    name: 'Unauthenticated list ritase',
    path: '/users/user_a/ritase',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    reason: 'request.auth == null fails isSignedIn()',
  },
  {
    id: 2,
    name: 'Unverified email vendor create',
    path: '/users/user_a/vendors/vnd_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'email_verified == false fails isSignedIn()',
  },
  {
    id: 3,
    name: 'Cross-tenant read',
    path: '/users/user_a/ritase/rit_1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    reason: 'request.auth.uid != userId fails isOwner(userId)',
  },
  {
    id: 4,
    name: 'Identity spoofing ownerId on create',
    path: '/users/user_a/vendors/vnd_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'incoming().ownerId != request.auth.uid',
  },
  {
    id: 5,
    name: 'OwnerId mutation on update',
    path: '/users/user_a/ritase/rit_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'affectedKeys().hasOnly(...) excludes ownerId and ownerId == existing().ownerId',
  },
  {
    id: 6,
    name: 'Ghost field injection on update',
    path: '/users/user_a/ritase/rit_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidRitase() checks keys().hasOnly(...) and affectedKeys().hasOnly(...)',
  },
  {
    id: 7,
    name: 'Server timestamp forgery on create',
    path: '/users/user_a/ritase/rit_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'incoming().serverCreatedAt == request.time fails with forged timestamp',
  },
  {
    id: 8,
    name: 'Immutable serverCreatedAt mutation',
    path: '/users/user_a/vendors/vnd_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'incoming().serverCreatedAt == existing().serverCreatedAt',
  },
  {
    id: 9,
    name: 'ID poisoning with invalid characters',
    path: '/users/user_a/ritase/bad$id',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidId(ritaseId) regex rejects $',
  },
  {
    id: 10,
    name: 'Oversized photo payload > 600KB',
    path: '/users/user_a/ritasePhotos/photo_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'dataUrl.size() <= 600000 blocks oversized payloads',
  },
  {
    id: 11,
    name: 'Negative numeric corruption on weights',
    path: '/users/user_a/ritase/rit_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidRitase() enforces non-negative numbers',
  },
  {
    id: 12,
    name: 'Orphaned SJ photo for nonexistent ritase',
    path: '/users/user_a/ritasePhotos/photo_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'exists(.../ritase/$(incoming().ritaseId)) blocks orphaned photos',
  },
];
