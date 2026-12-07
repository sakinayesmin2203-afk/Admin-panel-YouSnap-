import {
  QueryDocumentSnapshot,
  DocumentData,
  Firestore,
  doc,
  deleteDoc,
  getDoc,
  getDocs,
  updateDoc,
  collection,
  addDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { auth } from './firebase';
import { sanitizeHttpsUrl } from './security';

export type MediaSourceCollection = 'posts' | 'reels' | 'stories' | 'videos' | 'live_uploads';

export const MEDIA_COLLECTIONS: MediaSourceCollection[] = [
  'posts',
  'reels',
  'stories',
  'videos',
  'live_uploads',
];

export function toMillis(val: any): number {
  if (!val) return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (val instanceof Date) {
    const ms = val.getTime();
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof val?.toMillis === 'function') return val.toMillis();
  if (typeof val?.toDate === 'function') return val.toDate().getTime();
  if (typeof val?.seconds === 'number') return val.seconds * 1000;
  if (typeof val?._seconds === 'number') return val._seconds * 1000;
  return 0;
}

export function formatSafeDateLabel(val: any): string {
  if (!val) return '';
  if (typeof val === 'string') return val.trim();
  const ms = toMillis(val);
  if (!ms) return '';
  try {
    return new Date(ms).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function toSafeText(val: any, fallback = ''): string {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  const dateLabel = formatSafeDateLabel(val);
  if (dateLabel) return dateLabel;
  if (typeof val === 'object') {
    if (typeof val.text === 'string') return val.text;
    if (typeof val.label === 'string') return val.label;
    if (typeof val.name === 'string') return val.name;
    if (typeof val.value === 'string' || typeof val.value === 'number') return String(val.value);
    if (typeof val.amount === 'number' || typeof val.amount === 'string') return String(val.amount);
  }
  return fallback;
}

export function formatTimeLabel(val: any): string {
  const ms = toMillis(val);
  if (!ms) return 'Recently';
  return new Date(ms).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function isVideoUrl(url: string): boolean {
  if (!url) return false;
  const clean = url.split('?')[0].toLowerCase();
  return /\.(mp4|mov|webm|mkv|avi|m4v|3gp)$/.test(clean);
}

export function normalizeUserDoc(docSnap: QueryDocumentSnapshot<DocumentData> | { id: string; data: () => DocumentData }) {
  const data = typeof docSnap.data === 'function' ? docSnap.data() : {};
  const docId = docSnap.id;
  const providerEmail = Array.isArray(data.providerData)
    ? data.providerData.find((p: any) => typeof p?.email === 'string' && p.email.trim())?.email
    : '';
  const providerPhoto = Array.isArray(data.providerData)
    ? data.providerData.find((p: any) => typeof p?.photoURL === 'string' && p.photoURL.trim())?.photoURL
    : '';
  const providerName = Array.isArray(data.providerData)
    ? data.providerData.find((p: any) => typeof p?.displayName === 'string' && p.displayName.trim())?.displayName
    : '';

  const email = String(
    data.email ||
    data.userEmail ||
    data.user_email ||
    data.gmail ||
    data.googleEmail ||
    data.google_email ||
    data.emailAddress ||
    data.email_address ||
    data.authEmail ||
    data.contactEmail ||
    data.mail ||
    providerEmail ||
    ''
  ).trim();

  const displayName = String(
    data.name ||
    data.displayName ||
    data.fullName ||
    data.full_name ||
    data.userName ||
    data.googleName ||
    providerName ||
    (email ? email.split('@')[0] : '') ||
    'Unnamed User'
  ).trim();

  const username = String(
    data.username ||
    data.userHandle ||
    data.handle ||
    displayName.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') ||
    'user'
  );

  const photoURL = sanitizeHttpsUrl(
    data.profilePic ||
    data.photoURL ||
    data.photoUrl ||
    data.avatar ||
    data.avatarUrl ||
    data.picture ||
    data.googlePhotoUrl ||
    providerPhoto ||
    ''
  );
  const followers = Number(data.followersCount ?? data.followers ?? 0);
  const following = Number(data.followingCount ?? data.following ?? 0);
  const postCount = Number(data.postCount ?? data.uploads ?? data.totalVideos ?? 0);
  const photoUploadsCount = Number(data.photoUploadsCount ?? 0);
  const storiesUploadedCount = Number(data.storiesUploadedCount ?? 0);
  const videoViewsCount = Number(data.videoViewsCount ?? 0);
  const rawMonetizationString =
    typeof data.monetizationStatus === 'string' && data.monetizationStatus.trim()
      ? data.monetizationStatus.trim()
      : typeof data.monetization === 'string' && data.monetization.trim()
      ? data.monetization.trim()
      : '';
  const rawMonetizationLower = rawMonetizationString.toLowerCase();
  const isExplicitlyMonetized = data.isMonetized === true || data.monetizationApproved === true;
  const isExplicitlyNotMonetized = data.isMonetized === false || data.monetizationApproved === false;
  const isPendingStatusText =
    rawMonetizationLower === 'pending' ||
    rawMonetizationLower === 'applied' ||
    rawMonetizationLower === 'requested' ||
    rawMonetizationLower === 'submitted' ||
    rawMonetizationLower === 'in_review' ||
    rawMonetizationLower === 'in review' ||
    rawMonetizationLower === 'under_review' ||
    rawMonetizationLower === 'under review' ||
    rawMonetizationLower === 'waiting';
  const isRejectedStatusText =
    rawMonetizationLower === 'rejected' ||
    rawMonetizationLower === 'revoked' ||
    rawMonetizationLower === 'declined' ||
    rawMonetizationLower === 'denied';
  const isApprovedStatusText =
    rawMonetizationLower === 'approved' ||
    rawMonetizationLower === 'monetized';

  const monetizationStatus = isExplicitlyMonetized
    ? 'Approved'
    : data.monetizationRejected === true || isRejectedStatusText
    ? 'Rejected'
    : data.monetizationApplied === true || data.monetizationRequested === true || isPendingStatusText
    ? 'Pending'
    : !isExplicitlyNotMonetized && isApprovedStatusText
    ? 'Approved'
    : 'Not Applied';

  const rawStatusLower = toSafeText(data.status || data.accountStatus, '').trim().toLowerCase();
  const normalizedUserStatus =
    data.isBanned === true || rawStatusLower === 'banned'
      ? 'Banned'
      : data.isSuspended === true || rawStatusLower === 'suspended' || data.isRestricted === true
      ? 'Suspended'
      : !rawStatusLower || rawStatusLower === 'active' || rawStatusLower === 'online' || rawStatusLower === 'offline' || rawStatusLower === 'verified'
      ? 'Active'
      : toSafeText(data.status || data.accountStatus, 'Active') || 'Active';

  const createdAtMs =
    toMillis(data.lastLoginAt) ||
    toMillis(data.lastSeenAt) ||
    toMillis(data.updatedAt) ||
    toMillis(data.createdAt) ||
    toMillis(data.created_at) ||
    toMillis(data.joinedAt) ||
    0;

  const safeJoinedDate =
    formatSafeDateLabel(data.joinedDate) ||
    formatSafeDateLabel(data.joinedAt) ||
    formatSafeDateLabel(data.createdAt) ||
    formatSafeDateLabel(data.created_at);

  const safeTotalEarnings =
    typeof data.totalEarnings === 'number'
      ? `₹${data.totalEarnings}`
      : typeof data.earnings === 'number'
      ? `₹${data.earnings}`
      : toSafeText(data.totalEarnings || data.earnings, '₹0') || '₹0';

  const safeBio = toSafeText(data.bio, '');
  const safeSuspendReason = toSafeText(
    data.suspendReason || data.suspensionReason || data.banReason || data.restrictionReason,
    ''
  );
  const safeBanReason = toSafeText(data.banReason, '');

  return {
    ...data,
    // Always preserve the Firestore document ID (avoid being overwritten by numeric `data.id`)
    id: String(docId),
    docId: String(docId),
    uid: toSafeText(data.uid, String(docId)) || String(docId),
    appNumericId: data.id !== undefined && data.id !== docId ? String(data.id) : undefined,
    displayName,
    name: displayName,
    username,
    email,
    photoURL,
    avatar: photoURL,
    bio: safeBio,
    joinedDate: safeJoinedDate,
    status: normalizedUserStatus,
    followers: Number.isFinite(followers) ? followers : 0,
    followersCount: Number.isFinite(followers) ? followers : 0,
    followingCount: Number.isFinite(following) ? following : 0,
    postCount: Number.isFinite(postCount) ? postCount : 0,
    photoUploadsCount: Number.isFinite(photoUploadsCount) ? photoUploadsCount : 0,
    storiesUploadedCount: Number.isFinite(storiesUploadedCount) ? storiesUploadedCount : 0,
    videoViewsCount: Number.isFinite(videoViewsCount) ? videoViewsCount : 0,
    uploads: Number.isFinite(postCount) ? postCount : 0,
    monetizationStatus,
    monetization: monetizationStatus,
    totalEarnings: safeTotalEarnings,
    suspendReason: safeSuspendReason,
    banReason: safeBanReason,
    createdAtMs,
    isDeleted: isUserDeleted(data),
  };
}

export function isUserRestricted(user: any): boolean {
  if (!user) return false;
  const st = String(user.status || user.accountStatus || '').trim().toLowerCase();
  return Boolean(
    user.isBanned === true ||
    user.isSuspended === true ||
    user.isRestricted === true ||
    st === 'banned' ||
    st === 'suspended'
  );
}

export function getUserMonetizationApplicationStatus(
  user: any
): 'Pending' | 'Approved' | 'Rejected' | null {
  if (!user) return null;

  const isExplicitlyMonetized = user.isMonetized === true || user.monetizationApproved === true;
  const isExplicitlyNotMonetized = user.isMonetized === false || user.monetizationApproved === false;

  if (isExplicitlyMonetized) return 'Approved';

  const raw = (
    typeof user.monetizationStatus === 'string' && user.monetizationStatus.trim()
      ? user.monetizationStatus
      : typeof user.monetization === 'string'
      ? user.monetization
      : ''
  )
    .trim()
    .toLowerCase();

  if (
    raw === 'rejected' ||
    raw === 'revoked' ||
    raw === 'declined' ||
    raw === 'denied' ||
    user.monetizationRejected === true
  ) {
    return 'Rejected';
  }

  if (
    raw === 'pending' ||
    raw === 'applied' ||
    raw === 'requested' ||
    raw === 'submitted' ||
    raw === 'in_review' ||
    raw === 'in review' ||
    raw === 'under_review' ||
    raw === 'under review' ||
    raw === 'waiting' ||
    user.monetizationApplied === true ||
    user.monetizationRequested === true
  ) {
    return 'Pending';
  }

  if (!isExplicitlyNotMonetized && (raw === 'approved' || raw === 'monetized')) {
    return 'Approved';
  }

  return null;
}

const NON_APPLIED_MONETIZATION_STATUSES = new Set([
  'not applied',
  'not_applied',
  'notapplied',
  'none',
  'unapplied',
  'eligible',
  'ineligible',
  'locked',
  'disabled',
  'inactive',
  'draft',
  'false',
  'null',
  'undefined',
]);

export function normalizeMonetizationRequestRecord(
  req: any,
  matchedUser?: any
): { status: 'Pending' | 'Approved' | 'Rejected' } | null {
  if (!req || isRecordDeleted(req)) return null;

  const rawStatus =
    typeof req.status === 'string'
      ? req.status.trim().toLowerCase()
      : typeof req.monetizationStatus === 'string'
      ? req.monetizationStatus.trim().toLowerCase()
      : '';

  if (rawStatus && NON_APPLIED_MONETIZATION_STATUSES.has(rawStatus)) {
    return null;
  }

  const hasExplicitPendingStatus =
    rawStatus === 'pending' ||
    rawStatus === 'applied' ||
    rawStatus === 'requested' ||
    rawStatus === 'submitted' ||
    rawStatus === 'in_review' ||
    rawStatus === 'in review' ||
    rawStatus === 'under_review' ||
    rawStatus === 'under review' ||
    rawStatus === 'waiting';

  const hasExplicitRejectedStatus =
    rawStatus === 'rejected' ||
    rawStatus === 'revoked' ||
    rawStatus === 'declined' ||
    rawStatus === 'denied';

  const hasExplicitApprovedStatus =
    rawStatus === 'approved' ||
    rawStatus === 'monetized';

  const hasGenericActiveStatus =
    rawStatus === 'active' ||
    rawStatus === 'enabled';

  const explicitlyNotApplied =
    req.applied === false ||
    req.monetizationApplied === false ||
    req.hasApplied === false;

  const userIsExplicitlyMonetized =
    req.isMonetized === true ||
    req.monetizationApproved === true ||
    matchedUser?.isMonetized === true ||
    matchedUser?.monetizationApproved === true;

  const userIsExplicitlyNotMonetized =
    req.isMonetized === false ||
    (matchedUser ? matchedUser.isMonetized === false && matchedUser.monetizationApproved !== true : false);

  if (hasExplicitRejectedStatus) {
    return { status: 'Rejected' };
  }

  if (userIsExplicitlyMonetized && (hasExplicitApprovedStatus || hasGenericActiveStatus || !rawStatus)) {
    return { status: 'Approved' };
  }

  if (hasExplicitApprovedStatus && !userIsExplicitlyNotMonetized) {
    return { status: 'Approved' };
  }

  // Never auto-approve a generic "Active" / "Enabled" status unless user is actually monetized
  if (hasGenericActiveStatus && !userIsExplicitlyMonetized) {
    if (
      req.applied === true ||
      req.monetizationApplied === true ||
      req.monetizationRequested === true ||
      matchedUser?.monetizationApplied === true ||
      matchedUser?.monetizationRequested === true
    ) {
      return { status: 'Pending' };
    }
    return null;
  }

  if (explicitlyNotApplied) {
    return null;
  }

  if (hasExplicitPendingStatus || req.applied === true || req.monetizationApplied === true || req.monetizationRequested === true) {
    return { status: 'Pending' };
  }

  // If status was mistakenly set to "Approved" while user doc is explicitly not monetized,
  // only show as Pending if they actually applied; otherwise hide un-applied signup accounts.
  if (hasExplicitApprovedStatus && userIsExplicitlyNotMonetized) {
    if (
      req.applied === true ||
      req.monetizationApplied === true ||
      req.monetizationRequested === true ||
      matchedUser?.monetizationApplied === true ||
      matchedUser?.monetizationRequested === true
    ) {
      return { status: 'Pending' };
    }
    return null;
  }

  // Empty status field on /monetization_requests: only treat as Pending if there is real application metadata
  if (!rawStatus) {
    const hasAppSignal = Boolean(
      req.appliedAt ||
      req.requestedAt ||
      req.submittedAt ||
      req.upiId ||
      req.upi ||
      req.bankAccount ||
      req.accountNumber ||
      req.payoutDetails ||
      req.paymentDetails ||
      matchedUser?.monetizationApplied === true ||
      matchedUser?.monetizationRequested === true
    );
    return hasAppSignal ? { status: 'Pending' } : null;
  }

  return null;
}

export function normalizeMediaDoc(
  docSnap: QueryDocumentSnapshot<DocumentData> | { id: string; data: () => DocumentData },
  sourceCollection: MediaSourceCollection
) {
  const data = typeof docSnap.data === 'function' ? docSnap.data() : {};
  const docId = docSnap.id;

  const rawVideoUrl =
    data.videoURL ||
    data.videoUrl ||
    data.reelUrl ||
    data.reelURL ||
    data.storyVideoUrl ||
    '';

  const rawImageUrl =
    data.imageUrl ||
    data.imageURL ||
    data.photoUrl ||
    data.photoURL ||
    data.postUrl ||
    data.postURL ||
    data.thumbnailURL ||
    data.thumbnailUrl ||
    data.thumbnail ||
    data.thumbUrl ||
    data.coverUrl ||
    '';

  const rawGenericMedia =
    data.mediaUrl ||
    data.mediaURL ||
    data.fileUrl ||
    data.fileURL ||
    data.url ||
    data.contentUrl ||
    data.storageUrl ||
    '';

  const primaryMediaUrl = rawVideoUrl || rawGenericMedia || rawImageUrl || '';
  const explicitType = String(data.type || data.mediaType || data.contentType || '').toLowerCase();

  let mediaKind: 'Video' | 'Photo' = 'Photo';
  if (
    explicitType.includes('video') ||
    explicitType.includes('reel') ||
    sourceCollection === 'reels' ||
    sourceCollection === 'videos' ||
    Boolean(rawVideoUrl) ||
    isVideoUrl(primaryMediaUrl)
  ) {
    mediaKind = 'Video';
  }
  if (explicitType === 'photo' || explicitType === 'image') {
    mediaKind = 'Photo';
  }

  const videoURL = sanitizeHttpsUrl(
    mediaKind === 'Video' ? (rawVideoUrl || rawGenericMedia || primaryMediaUrl) : ''
  );
  const thumbnailURL = sanitizeHttpsUrl(
    data.thumbnailURL ||
    data.thumbnailUrl ||
    data.thumbnail ||
    data.thumbUrl ||
    data.coverUrl ||
    rawImageUrl ||
    (mediaKind === 'Photo' ? primaryMediaUrl : '')
  );

  const caption =
    data.caption ||
    data.title ||
    data.description ||
    data.text ||
    (sourceCollection === 'stories' ? 'YouSnap Story' : sourceCollection === 'reels' ? 'YouSnap Reel' : 'YouSnap Post');

  const userId = String(
    data.userId ??
    data.uid ??
    data.uploaderId ??
    data.authorId ??
    data.creatorId ??
    data.ownerId ??
    data.user_id ??
    data.author_id ??
    data.creator_id ??
    data.uploader_id ??
    data.postedBy ??
    ''
  );

  const views = Number(data.views ?? data.viewsCount ?? data.viewCount ?? 0);
  const likes = Number(
    data.likesCount ??
    data.likeCount ??
    (Array.isArray(data.likes) ? data.likes.length : data.likes) ??
    (Array.isArray(data.likedBy) ? data.likedBy.length : 0) ??
    0
  );
  const comments = Number(
    data.commentsCount ??
    data.commentCount ??
    (Array.isArray(data.comments) ? data.comments.length : data.comments) ??
    0
  );
  const shares = Number(data.sharesCount ?? data.shares ?? 0);

  const createdAtMs =
    toMillis(data.createdAt) ||
    toMillis(data.timestamp) ||
    toMillis(data.uploadedAt) ||
    toMillis(data.created_at) ||
    0;

  const sourceLabel =
    sourceCollection === 'posts'
      ? 'Post'
      : sourceCollection === 'reels'
      ? 'Reel'
      : sourceCollection === 'stories'
      ? 'Story'
      : sourceCollection === 'live_uploads'
      ? 'Live Upload'
      : 'Video';

  const isDeleted = isMediaDeleted(data);

  const rawMediaStatus = String(data.status || '').trim().toLowerCase();
  const isMediaBanned = Boolean(data.isBanned === true || rawMediaStatus === 'banned');
  const isMediaSuspended = Boolean(data.isSuspended === true || rawMediaStatus === 'suspended');
  const isMediaBlockedFlag = Boolean(
    data.isBlocked === true ||
    data.isRestricted === true ||
    rawMediaStatus === 'blocked' ||
    isMediaBanned ||
    isMediaSuspended
  );
  const normalizedMediaStatus = isMediaBanned
    ? 'Banned'
    : isMediaSuspended
    ? 'Suspended'
    : isMediaBlockedFlag
    ? 'Blocked'
    : data.status || 'Active';

  return {
    ...data,
    id: docId,
    docId,
    mediaKey: `${sourceCollection}:${docId}`,
    sourceCollection,
    sourceLabel,
    videoId: data.videoId || data.postId || data.reelId || data.storyId || data.uploadId || docId,
    userId,
    caption,
    title: caption,
    mediaKind,
    type: mediaKind,
    videoURL,
    thumbnailURL,
    thumbnail: thumbnailURL,
    mediaUrl: primaryMediaUrl,
    uploader: data.uploader || data.userName || data.authorName || data.name || '',
    username: data.username || data.userHandle || data.authorUsername || '',
    avatar: data.avatar || data.userAvatar || data.authorAvatar || data.profilePic || '',
    category: data.category || sourceLabel,
    duration: data.duration || (mediaKind === 'Video' ? 'Video' : 'Photo'),
    views,
    likes,
    comments,
    shares,
    status: normalizedMediaStatus,
    isBlocked: isMediaBlockedFlag,
    isBanned: isMediaBanned,
    isSuspended: isMediaSuspended,
    isRestricted: isMediaBlockedFlag,
    blockReason:
      data.banReason ||
      data.suspensionReason ||
      data.suspendReason ||
      data.blockReason ||
      data.restrictionReason ||
      data.reason ||
      '',
    isDeleted,
    isViralBoosted: Boolean(data.isViralBoosted),
    createdAtMs,
    timeLabel: formatTimeLabel(data.createdAt || data.timestamp || data.uploadedAt || data.created_at),
  };
}

function isTruthyTimestampOrFlag(val: any): boolean {
  if (!val) return false;
  if (typeof val === 'string') {
    const clean = val.trim().toLowerCase();
    return Boolean(clean && clean !== 'null' && clean !== 'undefined' && clean !== 'false');
  }
  return true;
}

export function isRecordDeleted(data: any): boolean {
  if (!data || typeof data !== 'object') return false;
  const st = String(data.status || data.accountStatus || data.state || data.visibility || '')
    .trim()
    .toLowerCase();

  return Boolean(
    data.isDeleted === true ||
    data.is_deleted === true ||
    data.deleted === true ||
    data.softDeleted === true ||
    data.soft_deleted === true ||
    data.deletedByUser === true ||
    data.userDeleted === true ||
    data.isRemoved === true ||
    data.is_removed === true ||
    data.removed === true ||
    data.removedByUser === true ||
    data.isArchived === true ||
    data.is_archived === true ||
    data.archived === true ||
    data.isHidden === true ||
    data.is_hidden === true ||
    data.hidden === true ||
    data.isTrashed === true ||
    data.trashed === true ||
    data.isExpired === true ||
    data.expired === true ||
    data.isActive === false ||
    data.is_active === false ||
    data.active === false ||
    data.isVisible === false ||
    data.is_visible === false ||
    data.visible === false ||
    data.isPublished === false ||
    data.is_published === false ||
    data.published === false ||
    isTruthyTimestampOrFlag(data.deletedAt) ||
    isTruthyTimestampOrFlag(data.deleted_at) ||
    isTruthyTimestampOrFlag(data.deletedBy) ||
    isTruthyTimestampOrFlag(data.deleted_by) ||
    isTruthyTimestampOrFlag(data.removedAt) ||
    isTruthyTimestampOrFlag(data.removed_at) ||
    isTruthyTimestampOrFlag(data.removedBy) ||
    isTruthyTimestampOrFlag(data.removed_by) ||
    isTruthyTimestampOrFlag(data.archivedAt) ||
    isTruthyTimestampOrFlag(data.archived_at) ||
    st === 'deleted' ||
    st === 'deleted_by_user' ||
    st === 'user_deleted' ||
    st === 'removed' ||
    st === 'archived' ||
    st === 'hidden' ||
    st === 'inactive' ||
    st === 'trash' ||
    st === 'trashed' ||
    st === 'unpublished' ||
    st === 'expired' ||
    st === 'purged'
  );
}

export function isUserDeleted(data: any): boolean {
  if (!data || typeof data !== 'object') return false;
  const st = String(data.status || data.accountStatus || data.state || '')
    .trim()
    .toLowerCase();

  return Boolean(
    data.isDeleted === true ||
    data.is_deleted === true ||
    data.deleted === true ||
    data.softDeleted === true ||
    data.soft_deleted === true ||
    data.deletedByUser === true ||
    data.userDeleted === true ||
    data.isRemoved === true ||
    data.is_removed === true ||
    data.removed === true ||
    data.removedByUser === true ||
    data.isArchived === true ||
    data.is_archived === true ||
    data.archived === true ||
    data.isTrashed === true ||
    data.trashed === true ||
    isTruthyTimestampOrFlag(data.deletedAt) ||
    isTruthyTimestampOrFlag(data.deleted_at) ||
    isTruthyTimestampOrFlag(data.deletedBy) ||
    isTruthyTimestampOrFlag(data.deleted_by) ||
    isTruthyTimestampOrFlag(data.removedAt) ||
    isTruthyTimestampOrFlag(data.removed_at) ||
    isTruthyTimestampOrFlag(data.removedBy) ||
    isTruthyTimestampOrFlag(data.removed_by) ||
    st === 'deleted' ||
    st === 'deleted_by_user' ||
    st === 'user_deleted' ||
    st === 'removed' ||
    st === 'trashed' ||
    st === 'purged'
  );
}

export function isMediaDeleted(data: any): boolean {
  return isRecordDeleted(data);
}

export function collectDeletedUserKeys(docs: Array<{ id: string; data: () => DocumentData }>): Set<string> {
  const keys = new Set<string>();
  docs.forEach((docSnap) => {
    const data = typeof docSnap.data === 'function' ? docSnap.data() : {};
    if (isUserDeleted(data)) {
      if (docSnap.id) keys.add(String(docSnap.id));
      if (data.uid) keys.add(String(data.uid));
      if (data.id !== undefined && data.id !== null) keys.add(String(data.id));
      if (data.username) keys.add(String(data.username).toLowerCase());
    }
  });
  return keys;
}

export function isMediaOwnedByDeletedUser(media: any, deletedUserKeys: Set<string>): boolean {
  if (!media || deletedUserKeys.size === 0) return false;
  const ownerIds = [
    media.userId,
    media.uid,
    media.uploaderId,
    media.authorId,
    media.creatorId,
    media.ownerId,
    media.postedBy,
  ]
    .filter(Boolean)
    .map(String);
  if (ownerIds.some((id) => deletedUserKeys.has(id))) return true;
  if (media.username && deletedUserKeys.has(String(media.username).toLowerCase())) return true;
  return false;
}

export function isMediaRestricted(item: any): boolean {
  if (!item) return false;
  const st = String(item.status || '').trim().toLowerCase();
  return Boolean(
    item.isBlocked === true ||
    item.isBanned === true ||
    item.isSuspended === true ||
    item.isRestricted === true ||
    st === 'blocked' ||
    st === 'banned' ||
    st === 'suspended'
  );
}

export function buildUsersLookupMap(users: any[]): Record<string, any> {
  const map: Record<string, any> = {};
  users.forEach((u) => {
    if (u.id) map[u.id] = u;
    if (u.docId) map[u.docId] = u;
    if (u.uid) map[u.uid] = u;
    if (u.appNumericId) map[u.appNumericId] = u;
    if (u.username) map[u.username] = u;
    if (u.email) map[u.email] = u;
  });
  return map;
}

export function doesMediaBelongToUser(media: any, user: any): boolean {
  if (!media || !user) return false;
  const userIds = new Set(
    [user.id, user.docId, user.uid, user.appNumericId]
      .filter(Boolean)
      .map((v) => String(v))
  );
  const mediaOwnerIds = [
    media.userId,
    media.uid,
    media.uploaderId,
    media.authorId,
    media.creatorId,
    media.ownerId,
    media.postedBy,
  ]
    .filter(Boolean)
    .map((v) => String(v));

  if (mediaOwnerIds.some((id) => userIds.has(id))) {
    return true;
  }
  if (user.username && media.username && String(user.username).toLowerCase() === String(media.username).toLowerCase()) {
    return true;
  }
  return false;
}

function normalizeMediaUrlKey(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  return trimmed.split('?')[0].split('#')[0].trim();
}

export function extractSupabaseObjectKeys(item: any): string[] {
  if (!item || typeof item !== 'object') return [];
  const candidateFields = [
    item.imageUrl,
    item.imageURL,
    item.mediaUrl,
    item.mediaURL,
    item.videoUrl,
    item.videoURL,
    item.thumbnailUrl,
    item.thumbnailURL,
    item.photoUrl,
    item.photoURL,
    item.reelUrl,
    item.reelURL,
    item.storyVideoUrl,
    item.postUrl,
    item.postURL,
    item.fileUrl,
    item.fileURL,
    item.thumbUrl,
    item.coverUrl,
    item.url,
    item.contentUrl,
    item.storageUrl,
    item.storagePath,
    item.objectKey,
    item.filePath,
  ];

  const keys = new Set<string>();
  for (const raw of candidateFields) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const bucketMarkerMatch = trimmed.match(/\/yousnap\/(.+)$/i);
    if (!bucketMarkerMatch?.[1]) continue;

    let objectKey = bucketMarkerMatch[1].split('?')[0].split('#')[0].trim();
    try {
      objectKey = decodeURIComponent(objectKey);
    } catch {
      // Keep raw string if not URI-encoded
    }

    objectKey = objectKey.replace(/^\/+/, '').trim();
    if (!objectKey || objectKey.includes('..') || objectKey.includes('\\')) continue;
    keys.add(objectKey);
  }

  return Array.from(keys);
}

const COLLECTION_DEDUPE_PRIORITY: Record<string, number> = {
  posts: 1,
  reels: 2,
  stories: 3,
  videos: 4,
  live_uploads: 5,
};

export function deduplicateMediaItems<T extends Record<string, any>>(items: T[]): T[] {
  const ordered = [...items].sort((a, b) => {
    const pa = COLLECTION_DEDUPE_PRIORITY[String(a.sourceCollection || '')] ?? 99;
    const pb = COLLECTION_DEDUPE_PRIORITY[String(b.sourceCollection || '')] ?? 99;
    return pa - pb;
  });

  const result: T[] = [];
  const seenExactKeys = new Set<string>();
  const reelOrVideoIndexById = new Map<string, number>();
  const reelOrVideoIndexByUrl = new Map<string, number>();

  for (const item of ordered) {
    const col = String(item.sourceCollection || 'videos');
    const docId = String(item.docId || item.id || '');
    const exactKey = `${col}:${docId}`;
    if (seenExactKeys.has(exactKey)) continue;
    seenExactKeys.add(exactKey);

    const isReelOrVideo = col === 'reels' || col === 'videos';
    const candidateIds = [docId, item.videoId, item.reelId]
      .filter(Boolean)
      .map((v) => String(v));
    const candidateUrls = [
      normalizeMediaUrlKey(item.videoURL),
      normalizeMediaUrlKey(item.videoUrl),
      normalizeMediaUrlKey(item.mediaUrl),
      normalizeMediaUrlKey(item.mediaURL),
      normalizeMediaUrlKey(item.imageUrl),
      normalizeMediaUrlKey(item.imageURL),
    ].filter(Boolean);

    if (isReelOrVideo) {
      let existingIdx: number | undefined;
      for (const idVal of candidateIds) {
        if (reelOrVideoIndexById.has(idVal)) {
          existingIdx = reelOrVideoIndexById.get(idVal);
          break;
        }
      }
      if (existingIdx === undefined) {
        for (const urlVal of candidateUrls) {
          if (reelOrVideoIndexByUrl.has(urlVal)) {
            existingIdx = reelOrVideoIndexByUrl.get(urlVal);
            break;
          }
        }
      }

      if (existingIdx !== undefined) {
        const existingItem: any = result[existingIdx];
        const prevMatches = Array.isArray(existingItem.matchingDocs)
          ? existingItem.matchingDocs
          : [{ col: existingItem.sourceCollection || 'reels', docId: existingItem.docId }];
        const mergedMatches = [...prevMatches];
        if (!mergedMatches.some((m: any) => m.col === col && m.docId === docId)) {
          mergedMatches.push({ col, docId });
        }
        const mergedStorageKeys = Array.from(
          new Set([
            ...extractSupabaseObjectKeys(existingItem),
            ...extractSupabaseObjectKeys(item),
          ])
        );
        result[existingIdx] = {
          ...existingItem,
          matchingDocs: mergedMatches,
          extraStorageKeys: mergedStorageKeys,
        };
        continue;
      }
    }

    const nextIdx = result.length;
    const baseEntry: any = {
      ...item,
      matchingDocs: [{ col, docId }],
      extraStorageKeys: extractSupabaseObjectKeys(item),
    };
    result.push(baseEntry);

    if (isReelOrVideo) {
      candidateIds.forEach((idVal) => {
        if (!reelOrVideoIndexById.has(idVal)) reelOrVideoIndexById.set(idVal, nextIdx);
      });
      candidateUrls.forEach((urlVal) => {
        if (!reelOrVideoIndexByUrl.has(urlVal)) reelOrVideoIndexByUrl.set(urlVal, nextIdx);
      });
    }
  }

  return result;
}

async function deleteSupabaseObjects(keys: string[]): Promise<void> {
  if (keys.length === 0) return;

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Admin session missing — sign in again to delete files from Supabase Storage.');
  }

  const idToken = await currentUser.getIdToken();
  let response: Response;
  try {
    response = await fetch('/api/storage/delete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        bucket: 'YouSnap',
        keys,
      }),
    });
  } catch (networkErr: any) {
    throw new Error(
      `Could not reach storage delete endpoint (/api/storage/delete): ${networkErr?.message || 'Network error'}`
    );
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(
      `Storage delete endpoint unavailable (HTTP ${response.status}). Ensure the server backend and Supabase credentials are active.`
    );
  }

  const payload = (await response.json().catch(() => ({}))) as { error?: string; deletedKeys?: string[] };
  if (!response.ok) {
    throw new Error(payload.error || `Supabase Storage delete failed (HTTP ${response.status}).`);
  }
}

export async function deleteMediaFromFirestore(
  db: Firestore,
  item: any
): Promise<{
  col: string;
  docId: string;
  deletedDocs: Array<{ col: string; docId: string }>;
  deletedStorageKeys: string[];
}> {
  const col = item?.sourceCollection || 'videos';
  const docId = item?.docId || item?.id || item?.videoId || item?.uploadId;
  if (!docId) {
    throw new Error('Missing document ID for media deletion');
  }

  // 1. Collect all matching Firestore docs (primary + deduplicated reels/videos siblings) & Supabase keys
  const targetDocsMap = new Map<string, { col: string; docId: string }>();
  const addTarget = (c: string, id: string) => {
    if (c && id) targetDocsMap.set(`${c}:${id}`, { col: c, docId: id });
  };
  addTarget(col, String(docId));

  if (Array.isArray(item?.matchingDocs)) {
    item.matchingDocs.forEach((m: any) => {
      if (m?.col && m?.docId) addTarget(String(m.col), String(m.docId));
    });
  }

  const collectedStorageKeys = new Set<string>([
    ...extractSupabaseObjectKeys(item),
    ...(Array.isArray(item?.extraStorageKeys) ? item.extraStorageKeys : []),
  ]);

  // Ensure any matching sibling document between /reels and /videos is also found & deleted
  if (col === 'reels' || col === 'videos') {
    const siblingCol = col === 'reels' ? 'videos' : 'reels';
    const itemUrls = new Set(
      [
        normalizeMediaUrlKey(item?.videoURL),
        normalizeMediaUrlKey(item?.videoUrl),
        normalizeMediaUrlKey(item?.mediaUrl),
        normalizeMediaUrlKey(item?.mediaURL),
        normalizeMediaUrlKey(item?.imageUrl),
        normalizeMediaUrlKey(item?.imageURL),
        normalizeMediaUrlKey(item?.thumbnailURL),
        normalizeMediaUrlKey(item?.thumbnailUrl),
      ].filter(Boolean)
    );

    try {
      const siblingDirect = await getDoc(doc(db, siblingCol, String(docId)));
      if (siblingDirect.exists()) {
        addTarget(siblingCol, siblingDirect.id);
        extractSupabaseObjectKeys(siblingDirect.data()).forEach((k) => collectedStorageKeys.add(k));
      }
    } catch {
      // Ignore if sibling collection rules prevent read
    }

    if (itemUrls.size > 0 || item?.videoId) {
      try {
        const siblingSnap = await getDocs(collection(db, siblingCol));
        siblingSnap.docs.forEach((d) => {
          const sData = d.data() || {};
          const matchesId = d.id === String(docId) || (item?.videoId && sData.videoId === item.videoId);
          const siblingUrls = [
            normalizeMediaUrlKey(sData.videoURL),
            normalizeMediaUrlKey(sData.videoUrl),
            normalizeMediaUrlKey(sData.mediaUrl),
            normalizeMediaUrlKey(sData.mediaURL),
            normalizeMediaUrlKey(sData.imageUrl),
            normalizeMediaUrlKey(sData.imageURL),
            normalizeMediaUrlKey(sData.thumbnailURL),
            normalizeMediaUrlKey(sData.thumbnailUrl),
          ].filter(Boolean);
          const matchesUrl = siblingUrls.some((u) => itemUrls.has(u));

          if (matchesId || matchesUrl) {
            addTarget(siblingCol, d.id);
            extractSupabaseObjectKeys(sData).forEach((k) => collectedStorageKeys.add(k));
          }
        });
      } catch {
        // Ignore if sibling collection rules prevent read
      }
    }
  }

  // 2. Delete all matching Firestore documents
  const deletedDocs: Array<{ col: string; docId: string }> = [];
  for (const target of targetDocsMap.values()) {
    try {
      await deleteDoc(doc(db, target.col, target.docId));
      deletedDocs.push(target);
    } catch (firestoreErr: any) {
      throw new Error(
        `Firestore delete failed (${target.col}/${target.docId}): ${
          firestoreErr?.message || 'Permission denied — check Firestore Rules.'
        }`
      );
    }
  }

  // 3. Delete associated files from Supabase Storage (YouSnap bucket)
  const storageKeys = Array.from(collectedStorageKeys);
  if (storageKeys.length > 0) {
    try {
      await deleteSupabaseObjects(storageKeys);
    } catch (storageErr: any) {
      throw new Error(
        `Deleted from Firestore, but Supabase Storage (YouSnap) delete failed: ${
          storageErr?.message || 'Unknown storage error'
        }`
      );
    }
  }

  // 4. Safely decrement uploader counters on /users/{uid} if present
  const ownerId = item?.userId || item?.uid || item?.uploaderId || item?.authorId || item?.ownerId;
  if (ownerId) {
    try {
      const userRef = doc(db, 'users', String(ownerId));
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        const uData = userSnap.data() || {};
        const updates: Record<string, any> = {};
        if (col === 'stories' && typeof uData.storiesUploadedCount === 'number' && uData.storiesUploadedCount > 0) {
          updates.storiesUploadedCount = uData.storiesUploadedCount - 1;
        }
        if (col === 'posts' || col === 'reels' || col === 'videos') {
          if (typeof uData.postCount === 'number' && uData.postCount > 0) {
            updates.postCount = uData.postCount - 1;
          }
          if (item?.mediaKind === 'Photo' && typeof uData.photoUploadsCount === 'number' && uData.photoUploadsCount > 0) {
            updates.photoUploadsCount = uData.photoUploadsCount - 1;
          }
        }
        if (Object.keys(updates).length > 0) {
          await updateDoc(userRef, updates).catch(() => {});
        }
      }
    } catch {
      // ignore optional counter sync errors
    }

    // 5. Optional notification to uploader (only if /notifications rule allows admin write)
    try {
      await addDoc(collection(db, 'notifications'), {
        userId: String(ownerId),
        title: 'Content Removed by Admin',
        message: `Your ${item?.sourceLabel || 'media'} "${item?.caption || item?.title || docId}" was removed by Admin.`,
        createdAt: serverTimestamp(),
        read: false,
        type: 'content_removed',
      });
    } catch {
      // ignore if notifications rules are not enabled
    }
  }

  return { col, docId: String(docId), deletedDocs, deletedStorageKeys: storageKeys };
}

// Restrict (Suspend / Ban) a specific Photo or Video in Firestore.
// IMPORTANT: Updates ONLY the media document & optional uploader notification; NEVER creates a Report entry.
export async function restrictMediaInFirestore(
  db: Firestore,
  item: any,
  action: 'Suspend' | 'Ban',
  reason: string
): Promise<{ col: string; docId: string; statusValue: 'Suspended' | 'Banned' }> {
  const col = item?.sourceCollection || 'videos';
  const docId = item?.docId || item?.id || item?.videoId || item?.uploadId;
  if (!docId) {
    throw new Error('Missing document ID for media restriction');
  }

  const isBan = action === 'Ban';
  const statusValue: 'Suspended' | 'Banned' = isBan ? 'Banned' : 'Suspended';
  const cleanReason = reason.trim() || 'Community guidelines violation';

  await updateDoc(doc(db, col, docId), {
    status: statusValue,
    isBlocked: true,
    isRestricted: true,
    isBanned: isBan,
    isSuspended: !isBan,
    blockReason: cleanReason,
    restrictionReason: cleanReason,
    banReason: isBan ? cleanReason : null,
    suspensionReason: !isBan ? cleanReason : null,
    suspendReason: !isBan ? cleanReason : null,
    restrictedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const ownerId = item?.userId || item?.uid || item?.uploaderId || item?.authorId;
  if (ownerId) {
    try {
      await addDoc(collection(db, 'notifications'), {
        userId: String(ownerId),
        title: isBan ? 'Media Banned by Admin' : 'Media Suspended by Admin',
        message: `Your ${item?.sourceLabel || 'media'} "${item?.caption || item?.title || docId}" has been ${statusValue.toLowerCase()}. Reason: ${cleanReason}`,
        reason: cleanReason,
        createdAt: serverTimestamp(),
        read: false,
        type: isBan ? 'media_banned' : 'media_suspended',
      });
    } catch {
      // ignore if notifications rules are not enabled
    }
  }

  return { col, docId, statusValue };
}

// Identify genuine user-submitted reports coming from the App (and strictly exclude any Admin ban/suspend entries)
export function isAppReportDoc(raw: any, collectionName: 'reports' | 'support_tickets' = 'reports'): boolean {
  if (!raw) return false;

  // Strictly exclude anything triggered by Admin moderation actions
  if (
    raw.source === 'admin' ||
    raw.createdBy === 'admin' ||
    raw.isAdminAction === true ||
    raw.adminRestriction === true
  ) {
    return false;
  }

  const cat = String(raw.category || raw.type || '').trim().toLowerCase();
  const subj = String(raw.subject || raw.title || '').trim().toLowerCase();

  // Exclude admin account restriction or suspension appeals
  if (
    cat.includes('appeal') ||
    cat.includes('recovery') ||
    cat.includes('restore') ||
    cat.includes('admin moderation') ||
    cat.includes('account restriction') ||
    subj.includes('appeal')
  ) {
    return false;
  }

  if (collectionName === 'reports') {
    return true;
  }

  // Inside /support_tickets, match only user-submitted reports
  const hasReportCategory =
    cat.includes('report') ||
    cat.includes('violation') ||
    cat.includes('abuse') ||
    cat.includes('flag');

  const hasReportedTarget = Boolean(
    raw.reportedMediaId ||
    raw.reportedPostId ||
    raw.reportedVideoId ||
    raw.reportedReelId ||
    raw.reportedStoryId ||
    raw.reportedContentId ||
    raw.targetMediaId ||
    raw.postId ||
    raw.reelId ||
    raw.videoId ||
    raw.reportedUserId
  );

  return hasReportCategory || hasReportedTarget;
}

export function normalizeAppReport(
  docSnap: QueryDocumentSnapshot<DocumentData> | { id: string; data: () => DocumentData },
  sourceCollection: 'reports' | 'support_tickets'
) {
  const data = typeof docSnap.data === 'function' ? docSnap.data() : {};
  const docId = docSnap.id;

  const reporterId = String(
    data.reporterUserId ||
    data.reporterId ||
    data.reportedBy ||
    data.userId ||
    data.uid ||
    data.senderId ||
    ''
  );

  const reportedUserId = String(
    data.reportedUserId ||
    data.targetUserId ||
    data.creatorId ||
    data.ownerId ||
    data.uploaderId ||
    data.accusedUserId ||
    ''
  );

  const reportedMediaId = String(
    data.reportedMediaId ||
    data.reportedPostId ||
    data.reportedVideoId ||
    data.reportedReelId ||
    data.reportedStoryId ||
    data.reportedContentId ||
    data.targetMediaId ||
    data.contentId ||
    data.mediaId ||
    data.postId ||
    data.reelId ||
    data.videoId ||
    data.storyId ||
    ''
  );

  const reportedCollectionRaw = String(
    data.reportedCollection ||
    data.targetCollection ||
    data.mediaCollection ||
    data.contentType ||
    data.mediaType ||
    (data.reportedReelId || data.reelId
      ? 'reels'
      : data.reportedStoryId || data.storyId
      ? 'stories'
      : data.reportedPostId || data.postId
      ? 'posts'
      : data.reportedVideoId || data.videoId
      ? 'videos'
      : '')
  ).toLowerCase();

  const reportReason = String(
    data.reason ||
    data.reportReason ||
    data.customReason ||
    data.message ||
    data.description ||
    data.details ||
    data.comment ||
    data.violationReason ||
    ''
  ).trim();

  const reportCategory = String(
    data.reportCategory ||
    data.violationType ||
    data.issueType ||
    data.subject ||
    (data.category && data.category !== 'Reports & Violations' ? data.category : '') ||
    'User Report'
  );

  const rawStatus = String(data.status || 'Pending').trim().toLowerCase();
  const status: 'Pending' | 'Resolved' =
    rawStatus === 'resolved' ||
    rawStatus === 'reviewed' ||
    rawStatus === 'closed' ||
    rawStatus === 'dismissed' ||
    rawStatus === 'action_taken'
      ? 'Resolved'
      : 'Pending';

  const createdAtMs =
    toMillis(data.createdAt) ||
    toMillis(data.timestamp) ||
    toMillis(data.reportedAt) ||
    toMillis(data.created_at) ||
    0;

  return {
    ...data,
    id: docId,
    docId,
    reportKey: `${sourceCollection}:${docId}`,
    sourceCollection,
    reporterId,
    reportedUserId,
    reportedMediaId,
    reportedCollectionRaw,
    reportReason,
    reportCategory,
    status,
    createdAtMs,
    timeLabel: formatTimeLabel(data.createdAt || data.timestamp || data.reportedAt || data.created_at),
  };
}
